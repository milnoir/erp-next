"""Synthetic edition WhatsApp groups for the local CRM Next preview (#639).

Shapes follow EditionGroups\\Panels::read for an edition in the manual workflow (19 Nov 2026):
status, organiser, sales owner, overview (link, customer counts and people) and the call journal
(CallHistory::page, five rows per page here so paging can be checked). Nothing here sends a message
or reaches WordPress: an invitation only marks the synthetic lead as invited. Per-lead writes
(record_id = lead) stay in crm_next_lead_extras_fixtures, which reads group() below so both views agree.
Fixed cases: edition 3001 has a saved link and a seven-row journal; 3002 and 3003 have no link.
"""

ACTIONS = {'triplan_wa_group_read', 'triplan_wa_group_action', 'triplan_wa_group_organiser', 'triplan_wa_group_sales'}
ORGANISERS = [{'id': 3, 'name': 'Test — Salma'}, {'id': 4, 'name': 'Test — Karim'}]
PAGE = 5
GROUPS = {}
RESULTS = ['done', 'queued', 'done', 'review', 'done', 'done', 'done']


def state(edition_id, env):
    if edition_id not in GROUPS:
        journal = [{'id': 100 + index, 'created_at': f'0{1 + index % 9}/11/2026 10:{index:02}:00', 'operation': ['save_link', 'invite_customer'][index % 2],
                    'state': RESULTS[index], 'actor': 'Test — Salma', 'http_code': 200 if index % 2 else 0, 'duration_ms': 180 + index if index % 2 else 0,
                    'detail': 'Test — appel synthétique local.'} for index in range(7)] if edition_id == 3001 else []
        GROUPS[edition_id] = {'version': 1, 'organiser': 3, 'sales': 0, 'campaign': False, 'journal': journal}
    return GROUPS[edition_id]


def group(edition_id, env):
    """Readiness and version shared with the per-lead fixtures."""
    if edition_id not in env['EDITIONS']:
        return {'ready': False, 'version': ''}
    link = env['EDITIONS'][edition_id]['whatsapp_group']['link']
    return {'ready': bool(link), 'version': f'test-whatsapp-{edition_id}-v{state(edition_id, env)["version"]}' if link else ''}


def recipients(edition_id, env):
    return [row for row in env['LEADS'] if row['whatsapp_edition_id'] == edition_id and row['post_status'] == 'publish'
            and row['item_type'] == 'group_trip' and row['payment_status'] == 'paid']


def person(row, ready, index, env):
    extras = env['LEAD_EXTRAS_FIXTURE']
    current, view = extras.state(row['id']), extras.read(row, env)
    joined, absent = current['membership'] == 'joined', current['membership'] == 'absent'
    clicked = ready and index == 0
    handled = joined or (clicked and not absent)
    label = ('Présence confirmée manuellement' if joined else 'À relancer · absence signalée' if absent else 'Lien cliqué · adhésion présumée' if clicked
             else 'Invité · aucun clic suivi' if current['invited'] else 'À inviter') if ready else 'Lien du groupe à renseigner'
    return {'manual_mode': True, 'id': row['id'], 'name': row['first_name'] + ' ' + row['last_name'],
            'url': f'/CRM/leads?tab=groupTrip&lead_id={row["id"]}', 'state': current['membership'] or ('clicked' if clicked else 'accepted' if current['invited'] else 'missing'),
            'label': label, 'ok': handled, 'joined': joined, 'clicked': clicked, 'pending': False, 'awaiting_group': not ready, 'error': '',
            'invite_state': 'accepted' if current['invited'] else 'missing', 'clicked_at': 1795000000 if clicked else 0,
            'confirmed_at': 1795180800 if joined else 0, 'can_confirm': ready, 'invitation': view['invitation']}


def read(edition_id, env):
    row, current, link_state = env['edition_row'](edition_id), state(edition_id, env), group(edition_id, env)
    ready, active = link_state['ready'], not row['is_past'] and row['lifecycle_status'] != 'canceled'
    people = [person(lead, ready, index, env) for index, lead in enumerate(recipients(edition_id, env))]
    counts = {'total': len(people), 'accepted': sum(p['invite_state'] == 'accepted' for p in people), 'pending': 0, 'errors': 0,
              'clicked': sum(p['clicked'] for p in people), 'confirmed': sum(p['joined'] for p in people), 'follow_up': sum(not p['ok'] for p in people)}
    sales = env['LEAD_EXTRAS_FIXTURE'].SALES
    resolved = current['sales'] or sales[0]['id']
    organiser = next((user for user in ORGANISERS if user['id'] == current['organiser']), None)
    return {'manual_mode': True, 'kind': 'edition', 'id': edition_id,
            'status': {'manual_mode': True, 'state': 'ready' if ready else 'missing', 'ok': ready, 'pending': False, 'error': '',
                       'label': 'Lien du groupe enregistré' if ready else 'Lien du groupe à renseigner', 'group_id': link_state['version'],
                       'name': '', 'confirmed_at': 0, 'scheduled_at': 0},
            'organiser': {'id': current['organiser'], 'name': organiser['name'] if organiser else 'À définir', 'choices': ORGANISERS, 'can_manage': True},
            'sales': {'value': current['sales'], 'id': resolved, 'name': next(user['name'] for user in sales if user['id'] == resolved),
                      'choices': sales, 'inherited': current['sales'] == 0, 'can_manage': True, 'reason': ''},
            'overview': {'manual_mode': True, 'active': active, 'ready': ready, 'link': row['whatsapp_group']['link'], 'version': link_state['version'],
                         'pending': False, 'token': f'test-audience-{edition_id}-{link_state["version"]}-{counts["accepted"]}',
                         'late_invitations': {'started': current['campaign'], 'enabled': current['campaign'] and active},
                         'customer': {'counts': counts, 'phones': len(people), 'approved': True, 'people': people}},
            'can_manage_leads': True, 'can_link': True, 'can_retry': False, 'logs': page(current['journal'], 0)}


def page(journal, before):
    rows = [row for row in sorted(journal, key=lambda item: -item['id']) if not before or row['id'] < before]
    shown = rows[:PAGE]
    return {'rows': shown, 'has_more': len(rows) > PAGE, 'before': shown[-1]['id'] if shown else 0}


def log(current, operation, detail):
    current['journal'].append({'id': max([row['id'] for row in current['journal']] or [100]) + 1, 'created_at': '02/12/2026 12:00:00', 'operation': operation,
                               'state': 'done', 'actor': 'Test — Salma', 'http_code': 0, 'duration_ms': 0, 'detail': detail})


def handle(handler, params, env):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    try:
        edition_id = int(params.get('record_id') or 0)
    except ValueError:
        return False
    if edition_id not in env['EDITIONS']:
        return False
    error, current = env['PreviewError'], state(edition_id, env)
    if action == 'triplan_wa_group_read':
        result = read(edition_id, env)
        if params.get('before'):
            result['logs'] = page(current['journal'], int(params['before']))
        handler.send_json(result)
        return True
    env['verify_claims'](params, [edition_id])
    view = read(edition_id, env)
    if action == 'triplan_wa_group_organiser':
        if int(params.get('expected') or 0) != current['organiser']:
            raise error('L’organisateur a changé. Actualisez la fiche.', 409)
        if int(params.get('organiser_id') or 0) not in [user['id'] for user in ORGANISERS]:
            raise error('Organisateur invalide.', 422)
        current['organiser'] = int(params['organiser_id'])
    elif action == 'triplan_wa_group_sales':
        if int(params.get('expected') or 0) != current['sales']:
            raise error('L’affectation a changé. Actualisez la fiche.', 409)
        current['sales'] = int(params.get('user_id') or 0)
    elif params.get('operation') == 'save_link':
        if params.get('expected') != view['overview']['version']:
            raise error('Test local : lien modifié.', 409)
        link = params.get('link', '')
        if link and not link.startswith('https://chat.whatsapp.com/'):
            raise error('Test local : lien WhatsApp invalide.')
        env['EDITIONS'][edition_id]['whatsapp_group']['link'] = link
        current['version'] += 1
        log(current, 'save_link', 'Test — lien enregistré localement.' if link else 'Test — lien retiré localement.')
    elif params.get('operation') == 'invite_customer':
        overview = view['overview']
        if not (overview['ready'] and overview['active'] and overview['customer']['phones']) or params.get('expected') != overview['token']:
            raise error('La liste des destinataires a changé. Actualisez la fiche.', 409)
        for person_row in overview['customer']['people']:
            if person_row['invitation']['can_send']:
                env['LEAD_EXTRAS_FIXTURE'].state(person_row['id'])['invited'] = True
        current['campaign'] = True
        log(current, 'invite_customer', 'Test — invitations simulées, aucun message envoyé.')
    elif params.get('operation') == 'invite_team':
        raise error('Invitez l’équipe et attribuez ses droits directement dans WhatsApp.', 422)
    else:
        raise error('GREEN-API est suspendu. Actualisez la fiche pour utiliser les invitations manuelles.', 422)
    revisions = env['touch']([edition_id])
    handler.send_json(read(edition_id, env), revisions=revisions)
    return True
