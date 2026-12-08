"""In-memory client duplicates (#638) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow ClientContactDuplicateRecovery::ajax (dry, review, presence, release, apply, history, restore_preview,
restore, bookings). The real server matches names with ContactDuplicateMatcher, reserves a pair for 3 minutes with
ContactReviewReservations, merges in one transaction and archives each action in ContactDuplicateHistory.
"""
import copy
import hashlib
import json
import time
import uuid

FIELDS = [('first_name', 'Prénom'), ('last_name', 'Nom'), ('email', 'Email'), ('status', 'Statut'), ('phone', 'Téléphone'),
          ('country_code', 'Pays / indicatif'), ('gender', 'Genre'), ('birthday', 'Date de naissance'), ('cin', 'CIN'), ('city', 'Ville'),
          ('address', 'Adresse'), ('zip_code', 'Code postal'), ('utm_src', 'Source UTM'), ('notes', 'Notes'), ('inside_notes', 'Notes internes'),
          ('blacklist', 'Blacklist'), ('blacklist_reason', 'Raison blacklist')]
SNAPSHOT = [key for key, _ in FIELDS] + ['id', 'email_not_owner', 'linked_user_id']
LEASE = 180
ME = {'id': 999999, 'name': 'Test Agent'}
COLLEAGUE = {'id': 8002, 'name': 'Test Collègue'}
LEGACY = 'Ancienne fusion : les affectations des réservations et les relations avant fusion n’ont pas été archivées. Une restauration automatique complète est impossible.'


def person(contact_id, first, last, email, phone, trips=1, bookings=2, **extra):
    return {'id': contact_id, 'first_name': first, 'last_name': last, 'email': email, 'phone': phone, 'country_code': '+212', 'status': 'client',
            'gender': '', 'birthday': '', 'cin': '', 'city': 'Test Ville', 'address': '', 'zip_code': '', 'utm_src': '', 'notes': '', 'inside_notes': '',
            'blacklist': False, 'blacklist_reason': '', 'email_not_owner': False, 'linked_user_id': 0, 'trip_count': trips, 'reservation_count': bookings, **extra}


def match(level, names=False, swapped=False, first=None, last=None, email=None, phone=False):
    return {'level': level, 'names': names, 'swapped': swapped, 'email': email is not None, 'phone': phone,
            'first_distance': first, 'last_distance': last, 'email_distance': email}


def at(offset=0):
    return time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime(1796600000 + offset))


def seed(state):
    if 'CLIENT_DUPLICATES' in state:
        return
    people = [
        person(3001, 'Test Sara', 'Alami', 'test.sara@example.test', '+212 600-000101', 2, 3, city='Casablanca'),
        person(3002, 'Test Sarah', 'Alami', 'test.sara@example.test', '+212 600-000102', 1, 1, city='Rabat', birthday='12/03/1990'),
        person(3003, 'Test Sara', 'Alamy', 'test.s.alamy@example.test', '', 1, 1),
        person(3004, 'Test Youssef', 'Benali', 'test.youssef@example.test', '+212 600-000104', 1, 2),
        person(3005, 'Benali', 'Test Youssef', 'test.ybenali@example.test', '+212 600-000104', 1, 1, blacklist=True, blacklist_reason='Test — retards répétés.'),
        person(3006, 'Test Nadia', 'Karimi', 'test.nadia@example.test', '+212 600-000106', 1, 1),
        person(3007, 'Test Nadia', '', 'test.nadia.k@example.test', '', 1, 1),
        person(3008, 'Test Omar', 'Tazi', 'test.omar@example.test', '+212 600-000108', 3, 4),
        person(3009, 'Test Omar', 'Tazi', 'test.omar.tazi@example.test', '+212 600-000109', 1, 1),
    ]
    pairs = [(3001, 3002, match('high', names=True, first=1, last=0, email=0)), (3001, 3003, match('medium', names=True, first=0, last=1)),
             (3004, 3005, match('high', swapped=True, phone=True)), (3006, 3007, match('low', first=0)),
             (3008, 3009, match('medium', names=True, first=0, last=0))]
    # More rows than one page of the list.
    for index in range(24):
        kept, other = 3100 + 2 * index, 3101 + 2 * index
        people.append(person(kept, 'Test Client', f'Pagination {index:02d}', f'test.page{index}@example.test', ''))
        people.append(person(other, 'Test Cliente', f'Pagination {index:02d}', f'test.page{index}b@example.test', ''))
        pairs.append((kept, other, match('low' if index % 2 else 'medium', names=True, first=1, last=0)))
    far = int(time.time()) + 10 ** 7
    colleague = {'user': COLLEAGUE['id'], 'name': COLLEAGUE['name'], 'tab': 'colleague', 'token': 'colleague', 'expires': far}
    old = [person(3201, 'Test Leila', 'Fassi', 'test.leila@example.test', '+212 600-000201'), person(3202, 'Test Leïla', 'Fassi', 'test.leila@example.test', '')]
    merged = [person(3203, 'Test Hamza', 'Idrissi', 'test.hamza@example.test', ''), person(3204, 'Test Hamza', 'Idrisi', 'test.h.idrissi@example.test', '')]
    history = [
        {'id': 2, 'at': at(-3600), 'actor': COLLEAGUE, 'decision': 'ignore', 'origin': 'contact', 'before': [snapshot(old[0], True), snapshot(old[1], True)],
         'choices': {}, 'result': {'decision': 'ignore', 'contact_id': 3201, 'duplicate_id': 3202, 'removed_contact_id': 0, 'email_not_owner_id': 3202},
         'restored': None, 'legacy': False, 'pair': [3201, 3202]},
        {'id': 1, 'at': at(-86400), 'actor': COLLEAGUE, 'decision': 'merge', 'origin': 'dry', 'before': [snapshot(merged[0]), snapshot(merged[1])],
         'choices': {'last_name': 'target', 'email': 'source'}, 'result': {'decision': 'merge', 'contact_id': 3203, 'duplicate_id': 3204, 'removed_contact_id': 3204, 'email_not_owner_id': 0},
         'restored': None, 'legacy': True, 'pair': [3203, 3204]},
    ]
    state['CLIENT_DUPLICATES'] = {'contacts': {item['id']: item for item in people}, 'pairs': pairs, 'ignored': {frozenset((3201, 3202))}, 'trash': {},
                                  'leases': {3008: dict(colleague), 3009: dict(colleague)}, 'receipts': {}, 'history': history, 'revision': 1}


def snapshot(contact, archived=False):
    result = {key: copy.deepcopy(contact.get(key)) for key in SNAPSHOT}
    if archived:
        result['reservations'] = bookings(contact)
    return result


def bookings(contact):
    return [{'id': contact['id'] * 10 + index, 'destination': f'Test Destination {index + 1}', 'date': f'1{index}/0{index + 1}/2026',
             'accompagnateurs': ['Test Guide'] if index % 2 == 0 else []} for index in range(contact['reservation_count'])]


def public(contact):
    return {key: contact[key] for key in ('id', 'trip_count', 'reservation_count', 'first_name', 'last_name', 'email', 'phone', 'email_not_owner')}


def sign(plan):
    return 'test-signature-' + hashlib.sha256(plan.encode('utf-8')).hexdigest()[:16]


def status(data, tab):
    now = time.time()
    return [{'contact_id': contact_id, 'name': lease['name'], 'mine': lease['user'] == ME['id'] and lease['tab'] == tab, 'expires': lease['expires']}
            for contact_id, lease in sorted(data['leases'].items()) if lease['expires'] > now]


def integer(params, key, error):
    value = str(params.get(key, ''))
    if not value.isdigit() or len(value) > 10:
        raise error('Paramètre invalide.')
    return int(value)


def dry(data, params, tab, error):
    distance = integer(params, 'distance', error)
    if distance > 3:
        raise error('Distance invalide.')
    test_email = params.get('test_email', '1') == '1'
    pairs = []
    for target, source, found in data['pairs']:
        if target not in data['contacts'] or source not in data['contacts'] or frozenset((target, source)) in data['ignored']:
            continue
        if max([value for value in (found['first_distance'], found['last_distance']) if value is not None] or [1]) > distance:
            continue
        if not test_email:
            # Names only: both names must match, and no email or phone raises the level.
            if not (found['names'] or found['swapped']):
                continue
            found = {**found, 'level': 'medium', 'email': False, 'phone': False, 'email_distance': None}
        pairs.append({'target': target, 'source': source, 'match': found})
    listed = sorted({contact_id for pair in pairs for contact_id in (pair['target'], pair['source'])})
    return {'clients': len(data['contacts']) + 120, 'distance': distance, 'test_email': test_email, 'contacts': [public(data['contacts'][contact_id]) for contact_id in listed],
            'pairs': pairs, 'revision': data['revision'], 'reservations': status(data, tab)}


def review(data, params, tab, error):
    target, source = integer(params, 'target', error), integer(params, 'source', error)
    if target == source or target not in data['contacts'] or source not in data['contacts']:
        raise error('Un contact n’est plus client ou a déjà été fusionné. Relancez le DRY.')
    if frozenset((target, source)) in data['ignored']:
        raise error('Cette paire est déjà ignorée. Relancez le DRY.')
    now = time.time()
    for contact_id in (target, source):
        lease = data['leases'].get(contact_id)
        if lease and lease['expires'] > now and not (lease['user'] == ME['id'] and lease['tab'] == tab):
            raise error('Ce contact est en cours de traitement par ' + lease['name'] + '.', 409, 'reservation_lost')
    # One comparison per tab: a new claim replaces this tab's previous one.
    for contact_id in [key for key, lease in data['leases'].items() if lease['user'] == ME['id'] and lease['tab'] == tab]:
        del data['leases'][contact_id]
    token, expires = uuid.uuid4().hex, int(now) + LEASE
    for contact_id in (target, source):
        data['leases'][contact_id] = {'user': ME['id'], 'name': ME['name'], 'tab': tab, 'token': token, 'expires': expires}
    a, b = data['contacts'][target], data['contacts'][source]
    plan = json.dumps({'target': target, 'source': source, 'tab': tab, 'token': token, 'before': [snapshot(a), snapshot(b)]}, ensure_ascii=False, sort_keys=True)
    counts = lambda contact: {'trip_count': contact['trip_count'], 'reservation_count': contact['reservation_count']}
    return {'plan': plan, 'signature': sign(plan), 'same_email': a['email'] != '' and a['email'].lower() == b['email'].lower(),
            'target': {**snapshot(a), **counts(a)}, 'source': {**snapshot(b), **counts(b)},
            'fields': [{'key': key, 'label': label, 'boolean': key == 'blacklist'} for key, label in FIELDS],
            'reservation_expires': expires, 'server_now': int(now), 'reservations': status(data, tab)}


def validated(params, tab, error):
    plan_json = str(params.get('plan', ''))
    if not plan_json or params.get('signature') != sign(plan_json):
        raise error('Vérification expirée ou invalide. Ouvrez à nouveau la paire.')
    plan = json.loads(plan_json)
    if plan.get('tab') != tab:
        raise error('Cette vérification appartient à un autre onglet.')
    return plan_json, plan


def owned(data, plan):
    now = time.time()
    return all((lease := data['leases'].get(contact_id)) and lease['token'] == plan['token'] and lease['expires'] > now for contact_id in (plan['target'], plan['source']))


def release(data, plan):
    for contact_id in (plan['target'], plan['source']):
        if data['leases'].get(contact_id, {}).get('token') == plan['token']:
            del data['leases'][contact_id]


def apply(data, params, tab, error):
    if params.get('confirmed') != '1':
        raise error('Vérifiez la paire avant d’enregistrer.')
    plan_json, plan = validated(params, tab, error)
    decision = params.get('decision', '')
    if decision not in ('merge', 'ignore'):
        raise error('Choisissez Fusionner ou Ignorer.')
    choices = json.loads(params.get('choices') or '{}')
    if not isinstance(choices, dict) or any(key not in dict(FIELDS) or side not in ('target', 'source') for key, side in choices.items()):
        raise error('Choix de champs invalide.')
    if decision == 'ignore':
        choices = {}
    target, source = plan['target'], plan['source']
    not_owner = integer(params, 'email_not_owner_id', error) if params.get('email_not_owner_id') else 0
    if not_owner and (decision != 'ignore' or not_owner not in (target, source)):
        raise error('Cet indicateur concerne uniquement un contact de la paire ignorée avec un email identique.')
    key = hashlib.sha256(plan_json.encode('utf-8')).hexdigest()
    request = hashlib.sha256(json.dumps([decision, sorted(choices.items()), not_owner]).encode('utf-8')).hexdigest()
    receipt = data['receipts'].get(key)
    if receipt:
        if receipt['request'] != request:
            raise error('Cette paire a déjà été traitée avec un autre choix. Relancez le DRY.')
        return {**receipt['result'], 'replayed': True}
    if not owned(data, plan):
        raise error('Votre réservation a expiré. Ouvrez à nouveau la paire.', 409, 'reservation_lost')
    if target not in data['contacts'] or source not in data['contacts'] or [snapshot(data['contacts'][target]), snapshot(data['contacts'][source])] != plan['before']:
        raise error('Un contact a changé depuis votre vérification. Ouvrez à nouveau la paire avant d’enregistrer.')
    a, b = data['contacts'][target], data['contacts'][source]
    before, undo = [snapshot(a, True), snapshot(b, True)], [copy.deepcopy(a), copy.deepcopy(b)]
    if decision == 'merge':
        for field, side in choices.items():
            if side == 'source':
                a[field] = b[field]
        a['trip_count'] += b['trip_count']
        a['reservation_count'] += b['reservation_count']
        data['trash'][source] = data['contacts'].pop(source)
    else:
        data['ignored'].add(frozenset((target, source)))
        if not_owner:
            data['contacts'][not_owner]['email_not_owner'] = True
    release(data, plan)
    data['revision'] += 1
    result = {'decision': decision, 'contact_id': target, 'duplicate_id': source, 'removed_contact_id': source if decision == 'merge' else 0, 'email_not_owner_id': not_owner}
    data['history'].insert(0, {'id': max([event['id'] for event in data['history']] or [0]) + 1, 'at': at(int(time.time()) - 1796600000), 'actor': ME,
                               'decision': decision, 'origin': 'dry', 'before': before, 'choices': choices, 'result': {**result, 'moved_lead_ids': list(range(b['reservation_count'])) if decision == 'merge' else []},
                               'restored': None, 'legacy': False, 'pair': [target, source], 'undo': undo})
    data['receipts'][key] = {'request': request, 'result': result}
    return {**result, 'replayed': False}


def availability(event):
    if event.get('restored'):
        return {'available': False, 'reason': 'Action déjà restaurée.'}
    if event.get('legacy'):
        return {'available': False, 'reason': LEGACY}
    return {'available': True, 'reason': ''}


def history(data, params, error):
    decision, search = params.get('decision', ''), str(params.get('search', '')).strip().lower()
    if decision not in ('', 'merge', 'ignore') or len(search) > 200:
        raise error('Filtres d’historique invalides.')
    page = integer(params, 'page', error) if params.get('page') else 1
    rows = [event for event in data['history'] if (not decision or event['decision'] == decision)
            and (not search or search in json.dumps([event['before'], event['actor']['name']], ensure_ascii=False).lower())]
    pages = (len(rows) + 19) // 20
    page = min(max(page, 1), max(1, pages))
    items = [{key: value for key, value in event.items() if key not in ('legacy', 'pair', 'undo')} | {'restore': availability(event)} for event in rows[(page - 1) * 20:page * 20]]
    return {'items': items, 'total': len(rows), 'page': page, 'pages': pages}


def restore(data, params, confirmed, error):
    event_id = integer(params, 'history_id', error)
    event = next((item for item in data['history'] if item['id'] == event_id), None)
    if not event:
        raise error('Action introuvable.')
    if event.get('restored'):
        return {'restored': event['restored'], 'replayed': True}
    state = availability(event)
    if not state['available']:
        raise error(state['reason'])
    target, source = event['pair']
    merge = event['decision'] == 'merge'
    preview = {'decision': event['decision'], 'contact_ids': [target, source], 'moved_reservations': len(event['result'].get('moved_lead_ids', [])),
               'message': 'Les deux fiches seront séparées et les réservations déplacées retrouveront leur contact d’origine. Les valeurs modifiées par cette fusion seront rétablies.'
               if merge else 'Cette paire pourra à nouveau être proposée comme doublon. Le signalement de non-propriété de l’email enregistré avec cette action sera retiré.'}
    if not confirmed:
        return preview
    if params.get('confirmed') != '1':
        raise error('Confirmez la restauration de cette action.')
    if merge:
        data['trash'].pop(source, None)
        data['contacts'][target], data['contacts'][source] = copy.deepcopy(event['undo'][0]), copy.deepcopy(event['undo'][1])
    else:
        data['ignored'].discard(frozenset((target, source)))
        marked = event['result'].get('email_not_owner_id')
        if marked in data['contacts']:
            data['contacts'][marked]['email_not_owner'] = False
    event['restored'] = {'at': at(int(time.time()) - 1796600000), 'actor': ME}
    data['revision'] += 1
    return {**preview, 'restored': event['restored'], 'replayed': False}


def handle(handler, params, state):
    if params.get('action') != 'data_recovery_client_duplicates':
        return False
    seed(state)
    error, data, mode, tab = state['PreviewError'], state['CLIENT_DUPLICATES'], params.get('mode', ''), str(params.get('tab_id', ''))
    if mode not in ('dry', 'history', 'bookings', 'restore_preview') and handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    if mode in ('dry', 'review', 'presence', 'release') and (len(tab) != 32 or not all(char in '0123456789abcdef' for char in tab)):
        raise error('Onglet de vérification invalide.')
    if mode == 'dry':
        result = dry(data, params, tab, error)
    elif mode == 'review':
        result = review(data, params, tab, error)
    elif mode == 'presence':
        result = {'reservations': status(data, tab), 'revision': data['revision'], 'reservation_valid': None, 'reservation_expires': None, 'server_now': int(time.time()), 'message': ''}
        if params.get('plan'):
            _, plan = validated(params, tab, error)
            if owned(data, plan):
                expires = int(time.time()) + LEASE
                for contact_id in (plan['target'], plan['source']):
                    data['leases'][contact_id]['expires'] = expires
                result.update({'reservation_valid': True, 'reservation_expires': expires, 'reservations': status(data, tab)})
            else:
                result.update({'reservation_valid': False, 'message': 'La réservation de cette paire a expiré ou a été reprise. Fermez puis rouvrez la comparaison.'})
    elif mode == 'release':
        _, plan = validated(params, tab, error)
        release(data, plan)
        result = {'released': True}
    elif mode == 'apply':
        result = apply(data, params, tab, error)
    elif mode == 'history':
        result = history(data, params, error)
    elif mode in ('restore_preview', 'restore'):
        result = restore(data, params, mode == 'restore', error)
    elif mode == 'bookings':
        contact = data['contacts'].get(integer(params, 'contact', error))
        if not contact:
            raise error('Contact indisponible. Actualisez la liste.')
        result = {'items': bookings(contact)}
    else:
        raise error('Action inconnue.')
    handler.send_json(result)
    return True
