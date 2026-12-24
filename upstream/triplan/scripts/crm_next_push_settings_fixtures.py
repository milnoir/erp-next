"""In-memory « Notifications push » (#659) for the loopback CRM Next preview. Synthetic data only; nothing is sent.

Shapes follow CrmNextPushSettings (triplan_next_push_settings: read) and the classic actions the page saves through:
triplan_set_user_subscriptions (user_id and subscribed_types[]: the allowed types, written to every device of the
user), triplan_remove_device (device_id) and triplan_send_test_push (device_id; an unknown device answers 404 like the
classic action). Nadia's phone has the staff app (#1638): its test push names user_id and phone. A device whose name contains « #echec » makes the test push fail, to show the error.
"""
import copy

TYPES = [('group_trip', 'Voyage de groupe'), ('activity', 'Activité Express'), ('product', 'Produit'), ('youvip', 'YouVIP'), ('team_building', 'Team Building')]
ALL = [key for key, _label in TYPES]
USERS = [
    (11, 'Amina Berrada', 'amina.berrada@example.test', ['Administrateur']),
    (12, 'Karim El Idrissi', 'karim.elidrissi@example.test', ['Commercial']),
    (13, 'Leïla Chraibi', 'leila.chraibi@example.test', ['Commercial']),
    (14, 'Mehdi Tazi', 'mehdi.tazi@example.test', ['Organisateur']),
    (15, 'Nadia Ouazzani', 'nadia.ouazzani@example.test', ['Commercial']),
    (16, 'Youssef Benali', 'youssef.benali@example.test', ['Organisateur']),
]
DEVICES = [
    (501, 11, 'Pixel 8 d’Amina', 'android', True, ALL, '2026-12-13 18:42:00'),
    (502, 11, 'iPad bureau', 'ios', False, ['group_trip'], '2026-10-02 09:15:00'),
    (503, 12, 'iPhone 15', 'ios', True, ['group_trip', 'activity', 'youvip'], '2026-12-12 08:03:00'),
    (504, 13, 'Galaxy A54', 'android', True, ['group_trip', 'team_building'], '2026-12-10 21:30:00'),
    (505, 13, '', 'android', True, ['product'], '2026-11-28 12:00:00'),
    (506, 14, 'Téléphone de test #echec', 'android', True, [], '2026-12-01 10:20:00'),
]
APP_PHONE = {'id': '0123456789abcdef', 'app': True, 'name': 'Téléphone Android', 'platform': 'android', 'active': True, 'updatedAt': '24/12/2026 10:00'}


def _stamp(value):
    date, time = value.split(' ')
    year, month, day = date.split('-')
    return day + '/' + month + '/' + year + ' ' + time[:5]


def seed(state):
    if 'push_settings' in state:
        return
    state['push_settings'] = {'choices': {user[0]: list(ALL) for user in USERS}, 'devices': [{'id': device_id, 'user_id': user_id, 'name': name, 'platform': platform, 'active': active, 'types': list(types), 'updated_at': updated}
                                          for device_id, user_id, name, platform, active, types, updated in DEVICES]}


def payload(state):
    devices = state['push_settings']['devices']
    users = []
    for user_id, name, email, roles in USERS:
        own = sorted((device for device in devices if device['user_id'] == user_id), key=lambda device: device['updated_at'], reverse=True)
        union = {key for device in own for key in device['types']}
        chosen = state['push_settings']['choices'][user_id]
        app = [dict(APP_PHONE, types=list(chosen))] if user_id == 15 else []
        users.append({'id': user_id, 'name': name, 'email': email, 'roles': list(roles), 'subscribed': [key for key in ALL if key in (union if own else chosen)],
                      'devices': app + [{'id': device['id'], 'name': device['name'], 'platform': device['platform'], 'active': device['active'],
                                   'types': list(device['types']), 'updatedAt': _stamp(device['updated_at'])} for device in own]})
    return {'canEdit': True, 'types': [{'key': key, 'label': label} for key, label in TYPES], 'users': copy.deepcopy(users)}


def _device(state, params, error):
    try:
        device_id = int(params.get('device_id') or 0)
    except ValueError:
        device_id = 0
    if device_id <= 0:
        raise error('Appareil invalide.', 400)
    return next((device for device in state['push_settings']['devices'] if device['id'] == device_id), None), device_id


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_push_settings', 'triplan_set_user_subscriptions', 'triplan_remove_device', 'triplan_send_test_push'):
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_next_push_settings':
        if (params.get('operation') or 'read') != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(payload(state))
        return True
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    if action == 'triplan_set_user_subscriptions':
        try:
            user_id = int(params.get('user_id') or 0)
        except ValueError:
            user_id = 0
        if user_id <= 0:
            raise error('Utilisateur invalide.', 400)
        # subscribed_types[0], subscribed_types[1]… as PHP reads them into one array; unknown types are dropped.
        sent = [value for key, value in sorted(params.items()) if key.startswith('subscribed_types[')]
        types = [key for key in ALL if key in sent]
        rows = [device for device in state['push_settings']['devices'] if device['user_id'] == user_id]
        for device in rows:
            device['types'] = list(types)
        state['push_settings']['choices'][user_id] = list(types)
        handler.send_json({'subscribed_types': types, 'updated_rows': len(rows)})
        return True
    if action == 'triplan_send_test_push' and params.get('phone') == APP_PHONE['id']:
        handler.send_json({'sent': True})
        return True
    device, device_id = _device(state, params, error)
    if action == 'triplan_remove_device':
        state['push_settings']['devices'] = [entry for entry in state['push_settings']['devices'] if entry['id'] != device_id]
        handler.send_json({'deleted': 1 if device else 0})
        return True
    if not device:
        raise error('Appareil introuvable.', 404)
    if '#echec' in device['name']:
        raise error('Envoi impossible : le service de notifications ne répond pas (test local).', 500)
    handler.send_json({'sent': True})
    return True
