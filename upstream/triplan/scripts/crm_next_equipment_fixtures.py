"""In-memory equipment (#1587) for the loopback CRM Next preview: « RH › Matériel », « Mon matériel » and the « Matériel »
card of an employee file. Synthetic data only: fictitious people, objects, serial numbers and prices.

Shapes follow Equipment through triplan_next_equipment. The rules are kept only loosely: this preview checks the interface,
the PHPUnit tests check the rules. The signed-in preview user is « Admin Test » (9105), administrator.
"""
import json
from datetime import date, timedelta

ME = 9105
PEOPLE = {9101: 'Salma Test', 9102: 'Karim Test', 9103: 'Nadia Test', 9104: 'Omar Test', 9105: 'Admin Test', 9107: 'Lina Test'}
STATES = {'service': 'En service', 'panne': 'En panne', 'perdu': 'Perdu', 'retire': 'Retiré'}
HELD = {'a_confirmer': 'À confirmer', 'en_retard': 'En retard', 'remis': 'Remis', 'bureau': 'Au bureau'}
PHOTO = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 160 120%22%3E%3Crect width=%22160%22 height=%22120%22 fill=%22%23415369%22/%3E%3Crect x=%2262%22 y=%2224%22 width=%2236%22 height=%2272%22 rx=%226%22 fill=%22%23e8efff%22/%3E%3C/svg%3E'


def day(offset):
    return (date.today() + timedelta(offset)).isoformat()


def seed(state):
    if 'equipment' not in state:
        def item(item_id, kind, serial, **extra):
            return {'id': item_id, 'type': kind, 'number': 1, 'brand': '', 'serial': serial, 'note': '', 'photo': '', 'bought_on': '', 'price': None, 'state': 'service', 'holder': 0, 'due': '',
                    'offer': None, 'version': 1, 'uuid': '', 'history': [('ajoute', ME, 0, '')], **extra}
        state['equipment'] = {'next': 40, 'items': [
            item(31, 'Enceinte Bluetooth', 'TEST-BT-01', brand='Marque Test', holder=9101, due=day(-3), history=[('ajoute', ME, 0, ''), ('remis', 9103, 9101, ''), ('recu', 9101, 0, '')]),
            item(32, 'Enceinte Bluetooth', 'TEST-BT-02', number=2, brand='Marque Test', offer=(9102, 9103, day(12)), history=[('ajoute', ME, 0, ''), ('remis', 9103, 9102, '')]),
            item(33, 'Talkie', 'TEST-TW-01', brand='Radio Test', holder=ME, photo=PHOTO, bought_on='2026-03-02', price=450.0, note='Chargeur dans la pochette <test>', history=[('ajoute', ME, 0, ''), ('pris', ME, 0, '')]),
            item(34, 'Talkie', 'TEST-TW-02', number=2, brand='Radio Test', holder=9101, offer=(ME, 9101, ''), history=[('ajoute', ME, 0, ''), ('remis', 9103, 9101, ''), ('recu', 9101, 0, ''), ('passe', 9101, ME, '')]),
            item(35, 'Talkie', '', number=3, state='panne', holder=9104, history=[('ajoute', ME, 0, ''), ('remis', ME, 9104, ''), ('recu', 9104, 0, ''), ('panne', ME, 9104, 'Ne s’allume plus')]),
            item(36, 'Talkie', '', number=4, state='perdu', history=[('ajoute', ME, 0, ''), ('remis', ME, 9102, ''), ('recu', 9102, 0, ''), ('perdu', ME, 9102, 'Oublié au bivouac')]),
            item(37, 'Sac étanche avec un nom de type assez long', '', brand='Marque Test', holder=9102),
            item(38, 'Sac étanche avec un nom de type assez long', '', number=2),
            item(39, 'Vidéoprojecteur', 'TEST-VP-01', state='retire', history=[('ajoute', ME, 0, ''), ('retire', ME, 0, 'Remplacé')])]}
    return state['equipment']


def person(user):
    return {'id': user, 'name': PEOPLE[user]}


def label(item):
    return f"{item['type']} {item['number']:02d}"


def facts(item):
    late = bool(item['holder'] and item['due'] and item['due'] < day(0))
    status = item['state'] if item['state'] != 'service' else 'a_confirmer' if item['offer'] else 'en_retard' if late else 'remis' if item['holder'] else 'bureau'
    to, by, due = item['offer'] or (0, 0, '')
    return {**{key: item[key] for key in ('id', 'type', 'number', 'brand', 'serial', 'state', 'due')}, 'label': label(item), 'status': status, 'status_label': HELD.get(status) or STATES[status], 'late': late,
            'offer': {'to': person(to), 'by': person(by), 'due': due} if to else None}


def card(item):
    holds = item['holder'] == ME
    return {**facts(item), 'note': item['note'], 'photo': item['photo'], 'version': str(item['version']), 'can': {'confirm': bool(item['offer'] and item['offer'][0] == ME), 'pass': holds and item['state'] == 'service' and not item['offer'],
            'cancel': bool(holds and item['offer'] and item['offer'][1] == ME)}}


def record(item, history=True):
    service, holder, last = item['state'] == 'service', item['holder'], next((row[2] for row in reversed(item['history']) if row[0] == 'perdu'), 0)
    return {'kind': 'equipment', **facts(item), 'note': item['note'], 'photo': item['photo'], 'holder': {**person(holder), 'closed': False} if holder else None,
            'last': person(last) if item['state'] == 'perdu' and last else None, 'version': str(item['version']), 'purchase': {'date': item['bought_on'], 'price': item['price']},
            'can': {'offer': service and not item['offer'], 'cancel': bool(item['offer']), 'return': holder > 0, 'due': holder > 0, 'panne': service, 'perdu': item['state'] in ('service', 'panne'), 'retire': item['state'] != 'retire' and not holder, 'service': not service},
            **({'history': [{'at': '2026-12-15T09:30:00+00:00', 'by': PEOPLE[by], 'action': action, 'person': PEOPLE.get(who, ''), 'detail': detail} for action, by, who, detail in reversed(item['history'])]} if history else {})}


def mine(store):
    return {'to_confirm': [card(item) for item in store['items'] if item['offer'] and item['offer'][0] == ME], 'held': [card(item) for item in store['items'] if item['holder'] == ME], 'today': day(0),
            'people': [person(user) for user in PEOPLE if user != ME]}


def held_labels(state, user):
    """EmployeeExits::present(): what a leaving person still has."""
    return [label(item) for item in seed(state)['items'] if item['holder'] == user]


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_equipment':
        return False
    store, error, operation = seed(state), state['PreviewError'], params.get('operation')
    if operation == 'board':
        items = sorted(store['items'], key=lambda item: (item['type'], item['number']))
        handler.send_json({'rows': [record(item, False) for item in items], 'people': [person(user) for user in PEOPLE], 'types': sorted({item['type'] for item in items}), 'today': day(0), 'administrator': True})
        return True
    if operation == 'mine':
        handler.send_json(mine(store))
        return True
    if operation == 'person':
        user = int(params.get('user_id') or 0)
        handler.send_json({'user_id': user, 'items': [facts(item) for item in store['items'] if item['holder'] == user]})
        return True
    values = json.loads(params.get('values') or '{}')

    def details(current=None):
        if not values.get('type'):
            raise error('Indiquez le type d’objet.', 422)
        same = [item for item in store['items'] if item['type'].lower() == values['type'].lower() and item is not current]
        number = int(values['number']) if values.get('number') else current['number'] if current and current['type'] == values['type'] else max([item['number'] for item in same], default=0) + 1
        if any(item['number'] == number for item in same):
            raise error(f"{values['type']} {number:02d} existe déjà.", 409)
        return {**{key: values.get(key, '') for key in ('brand', 'serial', 'note', 'bought_on')}, 'type': values['type'], 'number': number, 'price': float(values['price'].replace(',', '.')) if values.get('price') else None}

    if operation == 'create':
        known = next((item for item in store['items'] if item['uuid'] == params.get('uuid')), None)
        if not known:
            store['next'] += 1
            known = {'id': store['next'], 'photo': '', 'state': 'service', 'holder': 0, 'due': '', 'offer': None, 'version': 1, 'uuid': params.get('uuid'), 'history': [('ajoute', ME, 0, '')], **details()}
            store['items'].append(known)
        handler.send_json(record(known))
        return True
    item = next((row for row in store['items'] if row['id'] == int(params.get('equipment_id') or 0)), None)
    if not item:
        raise error('Objet introuvable.', 404)
    if operation == 'read':
        handler.send_json(record(item))
        return True
    if params.get('version') != str(item['version']):
        raise error('Cet objet a changé entre-temps (Nadia Test). Vérifiez avant de réessayer.', 409)
    to, due, reason = int(params.get('to') or 0), params.get('due') or '', params.get('reason') or ''
    holder, offer = item['holder'], item['offer'] or (0, 0, '')
    free = {'offer': None}
    changes = {
        'edit': lambda: (details(item), 'modifie', 0, ''),
        'offer': lambda: ({'holder': ME, 'due': due}, 'pris', holder, '') if to == ME else ({'offer': (to, ME, due)}, 'remis', to, ''),
        'cancel_offer': lambda: (free, 'annule', offer[0], ''), 'return': lambda: ({**free, 'holder': 0, 'due': ''}, 'retour', holder, ''),
        'due': lambda: ({'due': due}, 'date', 0, '/'.join(reversed(due.split('-'))) or 'sans date'),
        'state': lambda: ({**free, 'state': params['state'], **({'holder': 0, 'due': ''} if params['state'] == 'perdu' else {})}, params['state'], holder, reason),
        'photo': lambda: ({'photo': PHOTO}, 'photo', 0, ''), 'remove_photo': lambda: ({'photo': ''}, 'photo', 0, ''),
        'confirm': lambda: ({**free, 'holder': ME, 'due': offer[2]}, 'recu', holder, ''), 'decline': lambda: (free, 'non_recu', 0, ''),
        'pass': lambda: ({'offer': (to, ME, item['due'])}, 'passe', to, ''), 'cancel_pass': lambda: (free, 'annule', offer[0], ''),
    }
    if operation not in changes:
        raise error('Opération inconnue.', 422)
    change, action, who, detail = changes[operation]()
    item.update(change, version=item['version'] + 1, history=item['history'] + [(action, ME, who, detail)])
    handler.send_json(mine(store) if operation in ('confirm', 'decline', 'pass', 'cancel_pass') else record(item))
    return True
