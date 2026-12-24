"""Synthetic waiting lists and automatic alerts (#989) for the loopback CRM Next preview. No message leaves.

Shapes follow WaitlistPage::listing(): the registrations by date with what each person was told, the alerts' switch and
templates, and the history. The state lives for the server's run, so the switch, the follow-up and the undo can be tried.
"""
from datetime import datetime

PREVIEW = ('Bonjour Samira, vous nous avez demandé de vous prévenir pour Tidghine : des places sont disponibles. Départ : vendredi 16 janvier (2 places libres).\n\n'
           'Les places ne sont pas retenues : la première personne qui réserve l’obtient.')
TEMPLATES = [{'id': 'w1', 'name': 'liste_attente_place', 'language': 'fr', 'preview': PREVIEW}, {'id': 'w2', 'name': 'liste_attente_courte', 'language': 'fr', 'preview': 'Bonjour Samira, Tidghine : vendredi 16 janvier (2 places libres).'}]
OTHERS = [{'id': 'x1', 'name': 'triplan_prochains_departs_carrousel', 'language': 'fr', 'reason': 'Un carrousel ne convient pas à cette alerte.'},
          {'id': 'x2', 'name': 'hello_world', 'language': 'en_US', 'reason': 'Le message doit avoir trois variables : le prénom, le voyage et la date.'}]


def chan(label, tone, reason=''):
    return {'label': label, 'tone': tone, 'reason': reason}


def person(rid, name, phone, people, at, email='', source=''):
    return {'id': rid, 'name': name, 'phone': phone, 'email': email, 'people': people, 'at': at, 'source': source, 'state': 'waiting', 'contacted': '', 'alert': None}


def alert(aid, row, at, destination, kind, details, whatsapp, email=None, result=None):
    return {'id': aid, 'registration_id': row['id'], 'at': at, 'kind': kind, 'name': row['name'], 'phone': row['phone'], 'destination': destination,
            'details': details, 'whatsapp': whatsapp, 'email': email, 'result': result}


def seed(state):
    if 'WAITLIST' in state:
        return state['WAITLIST']
    full = [person(1, 'Salma', '+212600000001', 2, '20/12/2026 18:04', 'salma@example.test', 'instagram / paid / hiver'), person(2, 'Yassine', '+212600000002', 1, '21/12/2026 09:12'),
            person(3, 'Nour El Houda Benabdellah', '+33600000003', 4, '21/12/2026 22:47', 'nour.elhouda.benabdellah@example.test')]
    opened = [person(4, 'Mehdi', '+212600000004', 2, '18/12/2026 11:30', 'mehdi@example.test'), person(5, 'Aya', '+212600000005', 1, '19/12/2026 16:20')]
    later = [person(6, 'Omar', '+212600000006', 3, '15/12/2026 08:15')]
    history = [
        alert(12, opened[0], '23/12/2026 14:05', 'Tidghine', 'Place libérée', 'vendredi 16 janvier (2 places libres)', chan('Lu', 'good'), chan('Remis', 'good'), {'lead_id': 5001, 'seated': True, 'label': 'Réservé'}),
        alert(11, opened[1], '23/12/2026 14:05', 'Tidghine', 'Place libérée', 'vendredi 16 janvier (2 places libres)', chan('Échec', 'bad', 'Ce numéro n’a pas WhatsApp.')),
        alert(10, person(9, 'Karim', '+212600000009', 1, ''), '22/12/2026 03:40', 'Merzouga', 'Nouvelle date', 'samedi 6 février et samedi 13 février', chan('Non envoyé', 'off', 'Désabonnement'), chan('Non envoyé', 'off', 'Désabonnement')),
    ]
    for index in range(9, 0, -1):
        history.append(alert(index, person(20 + index, 'Client ' + str(index), '+21260000001' + str(index), 1, ''), '20/12/2026 10:0' + str(index), 'Akchour', 'Place libérée', 'dimanche 20 décembre (1 place libre)',
                             chan('Envoyé', 'wait') if index % 2 else chan('Lu', 'good'), None, {'lead_id': 5002, 'seated': False, 'label': 'Demande en cours'} if index == 4 else None))
    for row, told in zip(opened, history):
        row.update(state='told', alert=told)
    state['WAITLIST'] = {
        'dates': [{'key': '7-41', 'edition_id': 41, 'destination_id': 7, 'destination': 'Tidghine', 'label': '9 janvier 2027', 'state': 'full', 'remaining': 0, 'rows': full},
                  {'key': '7-42', 'edition_id': 42, 'destination_id': 7, 'destination': 'Tidghine', 'label': '16 janvier 2027', 'state': 'open', 'remaining': 2, 'rows': opened},
                  {'key': '8-0', 'edition_id': 0, 'destination_id': 8, 'destination': 'Merzouga', 'label': 'Prochaine date', 'state': 'next', 'remaining': 0, 'rows': later}],
        'removed': {}, 'history': history, 'alerts': {'enabled': False, 'since': '', 'by': '', 'template': '', 'problem': '', 'checked': '', 'can_manage': True}}
    return state['WAITLIST']


def history(data, before=0):
    rows = [row for row in data['history'] if not before or row['id'] < before]
    return {'total': len(data['history']), 'more': len(rows) > 8, 'rows': rows[:8]}


def alerts(data):
    return {**data['alerts'], 'templates': TEMPLATES, 'others': OTHERS}


def listing(data):
    dates, destinations = [], {}
    for entry in data['dates']:
        if not entry['rows']:
            continue
        waiting = sum(1 for row in entry['rows'] if row['state'] == 'waiting')
        people = sum(row['people'] for row in entry['rows'])
        dates.append({**entry, 'people': people, 'waiting': waiting})
        total = destinations.setdefault(entry['destination_id'], {'id': entry['destination_id'], 'title': entry['destination'], 'registrations': 0, 'people': 0, 'waiting': 0})
        for key, value in (('registrations', len(entry['rows'])), ('people', people), ('waiting', waiting)):
            total[key] += value
    return {'total': sum(len(entry['rows']) for entry in dates), 'dates': dates, 'alerts': alerts(data), 'destinations': list(destinations.values()), 'can_open_editions': True, 'history': history(data)}


def handle(handler, params, state):
    if params.get('action') != 'triplan_waitlist':
        return False
    data, operation = seed(state), params.get('operation', 'list')
    now = datetime.now().strftime('%d/%m/%Y %H:%M')
    if operation == 'list':
        handler.send_json(listing(data))
    elif operation == 'history':
        handler.send_json(history(data, int(params.get('before') or 0)))
    elif operation == 'configure':
        enabled, before = params.get('enabled') == '1', data['alerts']['enabled']
        if enabled and not params.get('template'):
            raise state['PreviewError']('Choisissez un modèle WhatsApp approuvé.', 422)
        data['alerts'].update(enabled=enabled, template=params.get('template') or '', by='Aperçu', since=data['alerts']['since'] if enabled == before else now if enabled else '', checked=now if enabled else '')
        handler.send_json({'alerts': alerts(data), 'message': 'Modèle enregistré.' if enabled == before else 'Alerte automatique activée.' if enabled else 'Alerte automatique désactivée.'})
    elif operation == 'update':
        rid, change = int(params.get('registration_id') or 0), params.get('change')
        if change == 'restore' and rid in data['removed']:
            entry, row = data['removed'].pop(rid)
            entry['rows'].append(row)
            entry['rows'].sort(key=lambda item: item['id'])
        else:
            found = next(((entry, row) for entry in data['dates'] for row in entry['rows'] if row['id'] == rid), None)
            if not found or change not in ('contacted', 'uncontacted', 'remove'):
                raise state['PreviewError']('Cette inscription n’a pas changé. Rechargez la page.', 422)
            entry, row = found
            if change == 'remove':
                entry['rows'].remove(row)
                data['removed'][rid] = found
            else:
                row.update(contacted='Contacté le ' + now[:5] + ' (Aperçu)' if change == 'contacted' else '', state='contacted' if change == 'contacted' else 'told' if row['alert'] else 'waiting')
        handler.send_json({'message': {'contacted': 'Marqué contacté.', 'uncontacted': 'Suivi annulé.', 'remove': 'Inscription retirée.', 'restore': 'Inscription remise.'}[change], **listing(data)})
    else:
        raise state['PreviewError']('Action inconnue.', 422)
    return True
