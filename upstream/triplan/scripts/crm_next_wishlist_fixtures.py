"""In-memory customer favourites (#923) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow CrmNextWishlists::listing() and ::change(); the real server reads CustomerWishlists::overview().
The preview never removes a favourite: like the CRM, it only records or withdraws a removal request.
"""
import unicodedata

STAGES = [('all', 'Tous'), ('never', 'Jamais voyagé'), ('travelled', 'A voyagé ou va voyager'), ('removed', 'Retirés')]
TRIPS = {'current_trip': 'En voyage', 'confirmed': 'Confirmé', 'past_trip': 'Voyage passé'}
NOTICES = {'ask': 'Demande envoyée : le client la voit dans « Mes favoris ».', 'cancel': 'Demande annulée.',
           'unchanged': 'Rien n’a changé : une demande existe déjà ou la destination n’est plus en favori.'}


def _row(user_id, contact_id, name, destination_id, trip=None, request=None, removed=False):
    return {'user_id': user_id, 'contact_id': contact_id, 'name': name, 'destination_id': destination_id, 'trip': trip,
            'request': request, 'removed': removed}


def seed(state):
    if 'WISHLIST_ROWS' in state:
        return
    # Contacts 2001-2004 and leads 1001-1002 are the preview's synthetic records, so the buttons open real tabs.
    state['WISHLIST_ROWS'] = [
        _row(7001, 2001, 'Test Contact 01', 9001, trip={'lead_id': 1001, 'status': 'current_trip', 'count': 1},
             request={'status': 'pending', 'source': 'trip', 'at': '02/12/2026'}),
        _row(7001, 2001, 'Test Contact 01', 9002),
        _row(7002, 2002, 'Test Contact 02', 9001, trip={'lead_id': 1002, 'status': 'confirmed', 'count': 2},
             request={'status': 'kept', 'source': 'team', 'at': '01/12/2026'}),
        _row(7003, 0, '', 9002),
        _row(7004, 2004, 'Test Contact 04', 9003, request={'status': 'removed', 'source': 'team', 'at': '30/11/2026'}, removed=True),
    ]


def _fold(value):
    return ''.join(char for char in unicodedata.normalize('NFD', value) if unicodedata.category(char) != 'Mn').lower()


def _stage(item):
    return 'removed' if item['removed'] else 'travelled' if item['trip'] else 'never'


def _request_label(request):
    if not request:
        return ''
    if request['status'] == 'pending':
        who = 'automatique, voyage en cours' if request['source'] == 'trip' else 'Test'
        return f"Demandé le {request['at']} ({who})"
    return ('Retiré' if request['status'] == 'removed' else 'Gardé') + f" par le client le {request['at']}"


def _public(state, item):
    destination = state['DESTINATIONS'][item['destination_id']]
    contact = state['CONTACTS'].get(item['contact_id']) or {}
    trip, request = item['trip'], item['request']
    action = '' if item['removed'] else 'cancel' if request and request['status'] == 'pending' else 'reask' if request else 'ask'
    return {'id': f"{item['user_id']}-{item['destination_id']}", 'user_id': item['user_id'], 'contact_id': item['contact_id'],
            'destination_id': item['destination_id'], 'client': item['name'] or f"Compte #{item['user_id']}",
            'phone': contact.get('phone', ''), 'email': contact.get('email', f"compte-{item['user_id']}@example.test"),
            'destination': destination['name'], 'stage': _stage(item),
            'trip': {'lead_id': trip['lead_id'], 'status': trip['status'], 'count': trip['count'],
                     'label': TRIPS[trip['status']] + (f" ×{trip['count']}" if trip['count'] > 1 else '')} if trip else None,
            'request': {'status': request['status'], 'source': request['source'], 'label': _request_label(request)} if request else None,
            'action': action}


def listing(state, stage, destination_id, search, start=0, length=0):
    rows = [_public(state, item) for item in state['WISHLIST_ROWS']]
    counts = {key: 0 for key, _label in STAGES}
    for row in rows:
        counts[row['stage']] += 1
        if row['stage'] != 'removed':
            counts['all'] += 1
    stage = stage if stage in counts else 'all'
    words = _fold(search).split()

    def keep(row):
        if (row['stage'] == 'removed') if stage == 'all' else (row['stage'] != stage):
            return False
        if destination_id and row['destination_id'] != destination_id:
            return False
        haystack = _fold(' '.join([row['client'], row['phone'], row['email'], row['destination']]))
        return all(word in haystack for word in words)

    matches = [row for row in rows if keep(row)]
    destinations = {}
    for row in rows:
        if row['stage'] != 'removed':
            entry = destinations.setdefault(row['destination_id'], {'id': row['destination_id'], 'title': row['destination'], 'count': 0})
            entry['count'] += 1
    return {'data': matches[start:start + length] if length else matches[start:], 'recordsTotal': counts[stage], 'recordsFiltered': len(matches),
            'stage': stage, 'stages': [{'value': key, 'label': label, 'count': counts[key]} for key, label in STAGES],
            'destinations': sorted(destinations.values(), key=lambda entry: (-entry['count'], _fold(entry['title']))), 'empty': not rows}


def change(state, user_id, destination_id, operation):
    item = next((row for row in state['WISHLIST_ROWS'] if row['user_id'] == user_id and row['destination_id'] == destination_id), None)
    if not item:
        raise state['PreviewError']('Favori introuvable.', 404)
    pending = bool(item['request'] and item['request']['status'] == 'pending')
    if operation == 'ask' and not item['removed'] and not pending:
        item['request'] = {'status': 'pending', 'source': 'team', 'at': '03/12/2026'}
        return {'done': True, 'change': 'ask', 'message': NOTICES['ask']}
    if operation == 'cancel' and pending:
        item['request'] = None
        return {'done': True, 'change': 'cancel', 'message': NOTICES['cancel']}
    return {'done': False, 'change': operation, 'message': NOTICES['unchanged']}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_wishlists':
        return False
    seed(state)
    error = state['PreviewError']
    operation = params.get('operation', 'list')
    if operation == 'list':
        try:
            destination_id, start, length = (int(params.get(key) or 0) for key in ('destination', 'start', 'length'))
        except ValueError as exception:
            raise error('Demande invalide.', 422) from exception
        handler.send_json(listing(state, params.get('stage', 'all'), destination_id, params.get('search', ''), max(0, start), max(0, min(500, length))))
        return True
    if operation not in ('ask', 'cancel'):
        raise error('Action inconnue.', 422)
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    user_id, destination_id = int(params.get('user_id') or 0), int(params.get('destination_id') or 0)
    if user_id <= 0 or destination_id <= 0:
        raise error('Demande invalide.', 422)
    handler.send_json(change(state, user_id, destination_id, operation))
    return True
