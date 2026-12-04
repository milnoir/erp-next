"""Synthetic bulk lead actions for the local CRM Next preview (#630).

Shapes follow change_lead_status, change_lead_paied, resend_lead_email/whatsapp,
recover_google_sheet_rows and LeadTrashJobs. Nothing here sends a message or reaches
Google or WordPress; state lasts until the preview restarts.
Fixed outcomes for manual checks: lead 1013 is never eligible for a message and its
Google Sheets row cannot be recovered; lead 1014 answers messages with a server error.
"""
import json

ACTIONS = {'change_lead_status', 'change_lead_paied', 'resend_lead_email', 'resend_lead_whatsapp',
           'recover_google_sheet_rows', 'get_google_sheet_recovery_progress',
           'queue_lead_trash_job', 'process_lead_trash_job', 'get_lead_trash_job'}
INELIGIBLE, FAILING = 1013, 1014
JOBS, DELIVERIES = {}, set()


def handle_bulk(handler, params, env):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    error, leads = env['PreviewError'], {row['id']: row for row in env['LEADS']}

    def lead():
        row = leads.get(env['object_id'](params.get('lead_id')))
        if not row:
            raise error('Test local : lead absent.', 404)
        return row

    def writable(ids):
        # As RecordPresence: a held record needs this page's claim; a free one needs none.
        claims = json.loads(params.get('_crm_presence') or '{}')
        for record_id in ids:
            claim = claims.get(str(record_id)) or {}
            state = env['public_presence'](record_id, claim.get('token', ''))
            if claim.get('token') and (not state['owned'] or claim.get('revision') != state['revision']):
                raise error('Test local : la fiche a changé depuis son ouverture.', 409, 'record_presence_conflict')
            if not claim.get('token') and state['owner_id']:
                raise error('Test local : cette fiche est en cours de modification.', 409, 'record_presence_conflict')

    def family(row):
        if params.get('action_scope') != 'group' or row['item_type'] != 'group_trip':
            return [row]
        root = row['family']['root_id']
        return [other for other in env['LEADS'] if other['family']['root_id'] == root and other['post_status'] != 'trash']

    if action == 'change_lead_status':
        row, status = lead(), params.get('status', '')
        if status not in env['STATUSES'] + ['delivered']:
            raise error('Statut invalide.')
        reason = params.get('cancelation_reason', '').strip()
        if params.get('require_cancelation_reason') == '1' and status == 'canceled' and not reason:
            raise error('Choisissez un motif d’annulation.')
        targets = family(row)
        writable([item['id'] for item in targets])
        for item in targets:
            item['status'] = status
            if status == 'canceled':
                item['cancelation_reason'] = reason
        revisions = env['touch']([item['id'] for item in targets])
        handler.send_json({'message': 'Status changed', 'affected_lead_ids': [item['id'] for item in targets]}, revisions=revisions)
    elif action == 'change_lead_paied':
        row = lead()
        writable([row['id']])
        status = params.get('payment_status') if params.get('payment_status') in {'paid', 'unpaid', 'refunded'} else 'unpaid'
        row['payment_status'], row['paid'] = status, status == 'paid'
        handler.send_json({'message': 'Paied changed to ' + status, 'payment_email_handoff': {'accepted': False, 'state': 'test_local'}},
                          revisions=env['touch']([row['id']]))
    elif action in {'resend_lead_email', 'resend_lead_whatsapp'}:
        row, channel = lead(), action.rsplit('_', 1)[1]
        key = params.get(channel + '_action', '')
        if row['id'] == FAILING:
            raise error('Test local : erreur serveur simulée.', 500, '')
        if row['id'] == INELIGIBLE or row['post_status'] == 'trash':
            raise error('Test local : message non disponible pour ce lead.', 400, 'action_unavailable')
        effective = row['family']['root_id'] if key in {'booking_customer', 'payment_received_customer'} else row['id']
        delivery = (params.get('bulk_batch_id', ''), effective, key)
        deduplicated = delivery in DELIVERIES
        DELIVERIES.add(delivery)
        handler.send_json({'message': 'TEST LOCAL — aucun message envoyé.', 'queued': channel == 'email', 'outbox_id': 7000 + effective if channel == 'email' else 0,
                           'deduplicated': deduplicated, 'effective_lead_id': effective, 'requested_lead_id': row['id']})
    elif action == 'recover_google_sheet_rows':
        ids = json.loads(params.get('lead_ids') or '[]')
        if not isinstance(ids, list) or not 0 < len(ids) <= 200:
            raise error('Sélectionnez entre 1 et 200 leads.', 400, 'invalid_recovery_batch')
        results = [{'lead_id': int(value), 'success': False, 'code': 'test_local', 'message': 'Test local : ligne introuvable dans la feuille.'}
                   if int(value) == INELIGIBLE else {'lead_id': int(value), 'success': True, 'operation': 'recovered', 'formulas_preserved': 2}
                   for value in ids]
        handler.send_json({'results': results})
    elif action == 'get_google_sheet_recovery_progress':
        handler.send_json({'progress': None})
    elif action == 'queue_lead_trash_job':
        token, operation = params.get('job_id', ''), params.get('operation')
        ids = [int(value) for value in json.loads(params.get('lead_ids') or '[]')]
        if operation not in {'trash', 'restore'} or not ids or len(token) != 32:
            raise error('Sélection ou action invalide.', 400, 'invalid_job')
        if params.get('action_scope') == 'group':
            roots = {leads[value]['family']['root_id'] for value in ids if value in leads and leads[value]['family']['root_id'] == value}
            ids = sorted(set(ids) | {row['id'] for row in env['LEADS'] if row['family']['root_id'] in roots})
        JOBS.setdefault(token, {'operation': operation, 'ids': ids, 'results': []})
        handler.send_json(snapshot(token))
    else:
        token = params.get('job_id', '')
        if token not in JOBS:
            raise error('Ce suivi n’est plus disponible.', 404, 'job_missing')
        job = JOBS[token]
        if action == 'process_lead_trash_job':
            # Two leads per turn so the bar's progress is visible.
            for record_id in [value for value in job['ids'] if value not in {item['id'] for item in job['results']}][:2]:
                row = leads.get(record_id)
                row['post_status'] = 'trash' if job['operation'] == 'trash' else 'publish'
                env['touch']([record_id])
                job['results'].append({'id': record_id, 'success': True})
        handler.send_json(snapshot(token))
    return True


def snapshot(token):
    job = JOBS[token]
    results = [{'id': str(item['id']), 'success': True, 'response': {'data': {'local_success': True, 'lead_id': item['id'], 'operation': job['operation']}}}
               for item in job['results']]
    return {'job_id': token, 'operation': job['operation'], 'ids': [str(value) for value in job['ids']], 'total': len(job['ids']),
            'crm_completed': len(results), 'crm_success': len(results), 'crm_finished': len(results) == len(job['ids']),
            'results': results, 'sheets': {'confirmed': 0, 'pending': len(results), 'failed': 0, 'superseded': 0}, 'queue_scheduled': True}
