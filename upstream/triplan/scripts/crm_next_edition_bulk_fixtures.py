"""Synthetic edition bulk actions for the local CRM Next preview (#640).

Shapes follow Services\\EditionBulkActions: a preview (1 to 200 editions) returns one row per edition,
or per team member for the evaluation, with a signed payload for each ready row; execute applies one
row. Nothing here sends a WhatsApp message or reaches WordPress: the team evaluation only records a
synthetic receipt, and replaying a row returns that receipt. Fixed cases: every edition has two team
members, « Test — Karim » has already answered; past and cancelled editions are ignored for sale
changes; the first write for edition 3008 answers 503 once so « Reprendre » can be checked.
"""
import hashlib
import hmac
import json
import time

SECRET = b'test-local-edition-bulk'
ACTIONS = {'publish', 'unpublish', 'evaluation', 'on_sale', 'off_sale'}
MEMBERS = [(8001, 'Test — Salma', ''), (8002, 'Test — Karim', 'Évaluation déjà remplie.')]
SENT = {}
INTERRUPT_ONCE = {3008}


def seal(job):
    payload = json.dumps({**job, 'expires': int(time.time()) + 900}, sort_keys=True)
    return {'payload': payload, 'signature': hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()}


def sale_status(row):
    return None if row['is_past'] or row['lifecycle_status'] in ('canceled', 'current') else row['sale_status']


def preview(params, env):
    error, action = env['PreviewError'], params.get('bulk_action', '')
    if action not in ACTIONS:
        raise error('Test local : action non raccordée.', 422)
    try:
        ids = json.loads(params.get('edition_ids', ''))
    except ValueError:
        raise error('Sélection invalide.', 422)
    if not isinstance(ids, list) or not ids or len(ids) > 200 or any(not str(value).isdigit() or int(value) < 1 for value in ids):
        raise error('Sélectionnez de 1 à 200 éditions.', 422)
    rows = []
    for record_id in dict.fromkeys(int(value) for value in ids):
        if record_id not in env['EDITIONS']:
            rows.append({'id': record_id, 'label': f'#{record_id}', 'state': 'skipped', 'message': 'Édition indisponible.'})
            continue
        row = env['edition_row'](record_id)
        label, job = f"{row['short_title']} · {row['start']}", {'action': action, 'id': record_id}
        if row['post_status'] == 'trash':
            rows.append({'id': record_id, 'label': label, 'state': 'skipped', 'message': 'Édition déjà dans la corbeille.'})
            continue
        if action == 'evaluation':
            for user_id, name, reason in MEMBERS:
                if reason or (record_id, user_id) in SENT:
                    rows.append({'id': record_id, 'label': label, 'recipient': name, 'state': 'skipped', 'message': reason or 'Évaluation déjà envoyée.'})
                else:
                    rows.append({'id': record_id, 'label': label, 'recipient': name, 'state': 'ready', 'message': 'Évaluation à envoyer', **seal({**job, 'user': user_id})})
            continue
        reason = ''
        if action in ('publish', 'unpublish'):
            if row['teamPlanning']['published'] == (action == 'publish'):
                reason = 'Planning déjà publié.' if action == 'publish' else 'Planning déjà en brouillon.'
            job['version'] = row['teamPlanning']['version']
        else:
            sale = sale_status(row)
            if sale is None:
                reason = 'Édition passée, en cours ou annulée : vente non modifiable.'
            elif sale == ('available' if action == 'on_sale' else 'unavailable'):
                reason = 'Déjà en vente.' if action == 'on_sale' else 'Déjà hors vente.'
            job['version'] = env['REVISIONS'][record_id]
        rows.append({'id': record_id, 'label': label, 'state': 'skipped', 'message': reason} if reason
                    else {'id': record_id, 'label': label, 'state': 'ready', 'message': 'Prête', **seal(job)})
    return {'rows': rows, 'action': action}


def execute(params, env):
    error, payload = env['PreviewError'], params.get('payload', '')
    if not hmac.compare_digest(hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest(), params.get('signature', '')):
        raise error('Aperçu invalide.', 403)
    job = json.loads(payload)
    if job['expires'] < time.time():
        raise error('Aperçu expiré. Relancez l’action.', 409)
    record_id, action = int(job['id']), job['action']
    if record_id in INTERRUPT_ONCE:
        INTERRUPT_ONCE.discard(record_id)
        raise error('Test local : connexion interrompue (simulée).', 503)
    if action == 'evaluation':
        key = (record_id, int(job['user']))
        SENT.setdefault(key, {'id': record_id, 'phase': 'accepted', 'message': 'Test — envoi simulé, aucun message.'})
        return SENT[key], {}
    row = env['EDITIONS'][record_id]
    if row['post_status'] != 'publish':
        raise error('Édition indisponible.', 409)
    if action in ('publish', 'unpublish'):
        if row['teamPlanning']['published'] != (action == 'publish'):
            if job['version'] != env['edition_row'](record_id)['teamPlanning']['version']:
                raise error('Édition modifiée. Relancez l’action.', 409)
            row['teamPlanning']['published'] = action == 'publish'
    else:
        value = 'available' if action == 'on_sale' else 'unavailable'
        if sale_status(row) != value:
            if job['version'] != env['REVISIONS'][record_id]:
                raise error('Édition modifiée. Relancez l’action.', 409)
            row['sale_status'] = value
    return {'id': record_id, 'phase': 'done', 'message': 'Mise à jour.'}, env['touch']([record_id])


def handle(handler, params, env):
    if params.get('action') != 'triplan_editions_bulk':
        return False
    operation = params.get('operation')
    if operation == 'preview':
        handler.send_json(preview(params, env))
    elif operation == 'execute':
        result, revisions = execute(params, env)
        handler.send_json(result, revisions=revisions or None)
    else:
        raise env['PreviewError']('Action invalide.', 422)
    return True
