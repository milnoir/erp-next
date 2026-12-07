"""In-memory blacklist requests (#634) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow TeamBlacklistRequests::request() (list, decide, delete) and ::present(); the real server reads
submitted team evaluations and blacklists the contacts in one transaction.
"""

CHANGED = 'Cette demande a déjà changé. Actualisez la liste.'


def seed(state):
    if 'BLACKLIST_REQUESTS' in state:
        return
    leads, editions = state['LEADS'], list(state['EDITIONS'].values())
    rows = []
    for index in range(9):
        people = [leads[40 + index], *([leads[50 + index]] if index % 3 == 0 else [])]
        status = 'pending' if index < 5 else 'approved' if index < 7 else 'rejected'
        edition = editions[index % len(editions)]
        rows.append({'id': 7101 + index, 'revision': 1, 'status': status,
                     'participants': [{'lead_id': lead['id'], 'contact_id': lead['contact_id'], 'name': f"{lead['first_name']} {lead['last_name']}"} for lead in people],
                     'reason': 'Test — comportement signalé par l’accompagnateur.' if index % 2 else 'Test — retards répétés au départ.\nTest — consignes non respectées.',
                     'edition_id': edition['id'], 'edition': edition['short_title'] + ' · ' + edition['start'],
                     'requester_id': 8001, 'requester': 'Test Accompagnateur', 'requested_at': 1764000000 + index * 3600,
                     'reviewer_id': 0 if status == 'pending' else 999999, 'reviewer': '' if status == 'pending' else 'Test Agent',
                     'reviewed_at': 0 if status == 'pending' else 1764100000, 'deleted': False})
    state['BLACKLIST_REQUESTS'] = rows


def present(row):
    return {'id': row['id'], 'version': f"test-blacklist-{row['id']}-{row['revision']}", 'names': ', '.join(item['name'] for item in row['participants']),
            **{key: row[key] for key in ('status', 'participants', 'reason', 'edition_id', 'edition', 'requester_id', 'requester', 'requested_at', 'reviewer_id', 'reviewer', 'reviewed_at')}}


def find(state, params):
    try:
        request_id = int(params.get('id') or 0)
    except ValueError:
        request_id = 0
    row = next((item for item in state['BLACKLIST_REQUESTS'] if item['id'] == request_id and not item['deleted']), None)
    if not row:
        raise state['PreviewError']('Demande introuvable.', 404)
    return row


def decide(state, params):
    row, decision = find(state, params), params.get('decision', '')
    if decision not in ('approved', 'rejected'):
        raise state['PreviewError']('Décision invalide.', 422)
    if row['status'] == decision:
        return present(row)
    if row['status'] != 'pending' or params.get('version') != present(row)['version']:
        raise state['PreviewError'](CHANGED, 409)
    row.update({'status': decision, 'revision': row['revision'] + 1, 'reviewer_id': 999999, 'reviewer': 'Test Agent', 'reviewed_at': 1764200000})
    if decision == 'approved':
        for item in row['participants']:
            contact = state['CONTACTS'].get(item['contact_id'])
            if contact:
                contact.update({'blacklist': True, 'blacklist_reason': row['reason']})
                state['REVISIONS'][item['contact_id']] = state['REVISIONS'].get(item['contact_id'], 1) + 1
    return present(row)


def handle(handler, params, state):
    if params.get('action') != 'triplan_blacklist_requests':
        return False
    seed(state)
    error, operation = state['PreviewError'], params.get('operation', 'list')
    if operation == 'list':
        handler.send_json({'rows': [present(row) for row in sorted(state['BLACKLIST_REQUESTS'], key=lambda item: item['id'], reverse=True) if not row['deleted']],
                           'can_review': True, 'can_delete': True})
        return True
    if operation not in ('decide', 'delete'):
        raise error('Action invalide.', 422)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    if operation == 'decide':
        handler.send_json(decide(state, params))
        return True
    row = find(state, params)
    if params.get('version') != present(row)['version']:
        raise error('Cette demande a changé. Actualisez la liste.', 409)
    row['deleted'] = True
    handler.send_json({'deleted': True})
    return True
