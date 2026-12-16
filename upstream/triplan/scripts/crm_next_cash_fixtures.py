"""In-memory « RH › Caisses » (#1373) for the loopback CRM Next preview. Synthetic data only: fictitious people, trips
and amounts.

Shapes follow CashOffice through triplan_next_cash (list, read, history, trips, advance, confirm, limit). Balances
are summed from synthetic ledger lines here only to keep the preview consistent; the PHP service and its PHPUnit
tests own the rules. « Salma Test » is above the limit, « Youssef Test » holds only a trip balance, « Inès Test »
has no movement, and two hand-ins wait for the signed-in administrator.
"""
import time

PEOPLE = {9201: ('Salma Test', True), 9202: ('Omar Test', True), 9203: ('Inès Test', True), 9204: ('Youssef Test', True), 9205: ('Admin Test', False)}
TRIPS = {7301: ('Test — Merzouga', '2027-01-12', [9201, 9202]), 7302: ('Test — Chefchaouen', '2027-02-03', [9202, 9204])}
TYPES = ('avance', 'encaissement', 'depense', 'remise', 'transfert')


def line(movement, kind, user, amount, at, status='confirme', trip=0, edition=0, other=0, label='', note='', reason=''):
    return {'id': movement, 'kind': kind, 'user': user, 'amount': float(amount), 'status': status, 'trip': trip, 'edition': edition or trip,
            'other': other, 'label': label, 'note': note, 'at': at, 'reason': reason, 'confirmer': user if status == 'attente' and amount > 0 else other}


def seed(state):
    if 'cash' not in state:
        state['cash'] = {'limit': 10000.0, 'lines': [
            line('t-s1', 'avance', 9201, 2000, '2026-12-01T09:00:00+01:00', edition=7301, other=9205, note='Pour Merzouga'),
            line('t-s2', 'encaissement', 9201, 9000, '2026-12-03T18:20:00+01:00', edition=7301, label='Client Test A'),
            line('t-s3', 'depense', 9201, -500, '2026-12-04T12:10:00+01:00', edition=7301, label='Minibus (test)'),
            line('t-s4', 'depense', 9201, -400, '2026-12-04T13:00:00+01:00', status='annule', edition=7301, label='Taxi (test)', reason='Doublon'),
            line('t-o1', 'avance', 9202, 1500, '2026-12-05T09:00:00+01:00', other=9205),
            line('t-o2', 'remise', 9202, -800, '2026-12-14T17:45:00+01:00', status='attente', other=9205, note='Fin du voyage'),
            line('t-o3', 'avance', 9202, 600, '2026-12-15T08:30:00+01:00', status='attente', edition=7302, other=9205),
            line('t-y1', 'encaissement', 9204, 300, '2026-12-10T11:00:00+01:00', trip=7302, label='Client Test B'),
            line('t-s5', 'remise', 9201, -1000, '2026-12-15T10:05:00+01:00', status='attente', other=9205),
        ], 'seen': set()}
    return state['cash']


def balance(store, user):
    rows = [row for row in store['lines'] if row['user'] == user]
    pot = [row for row in rows if row['trip'] == 0]
    trips = {}
    for row in rows:
        if row['trip'] and row['status'] == 'confirme':
            trips[row['trip']] = trips.get(row['trip'], 0) + row['amount']
    return {'solde': round(sum(row['amount'] for row in pot if row['status'] == 'confirme'), 2),
            'en_attente': {'entrant': round(sum(row['amount'] for row in pot if row['status'] == 'attente' and row['amount'] > 0), 2),
                           'sortant': round(sum(-row['amount'] for row in pot if row['status'] == 'attente' and row['amount'] < 0), 2)},
            'voyages': [{'edition_id': trip, 'nom': TRIPS[trip][0], 'solde': round(total, 2)} for trip, total in sorted(trips.items()) if abs(total) >= 0.005]}


def view(row):
    other = row['other']
    return {'id': row['id'], 'source': 'terrain' if row['kind'] in ('encaissement', 'depense') else 'caisse', 'type': row['kind'], 'montant': row['amount'],
            'statut': row['status'], 'caisse': 'voyage' if row['trip'] else 'personnelle', 'voyage': row['edition'] or None,
            'voyage_nom': TRIPS[row['edition']][0] if row['edition'] else None, 'avec': {'id': other, 'nom': PEOPLE[other][0]} if other else None,
            'libelle': row['label'] or None, 'note': row['note'] or None, 'recorded_at': row['at'], 'confirme_at': row['at'] if row['status'] == 'confirme' else None,
            'raison_annulation': row['reason'] or None}


def history(store, user, offset, size=30):
    rows = sorted((row for row in store['lines'] if row['user'] == user), key=lambda row: row['at'], reverse=True)
    page = rows[offset:offset + size]
    return {'mouvements': [view(row) for row in page], 'suivant': offset + size if len(rows) > offset + size else None}


def pending_for(store, user):
    return [{'id': row['id'], 'type': row['kind'], 'montant': abs(row['amount']), 'de': {'id': row['other'] if row['kind'] == 'avance' else row['user'],
             'nom': PEOPLE[row['other'] if row['kind'] == 'avance' else row['user']][0]}, 'voyage': row['edition'] or None,
             'voyage_nom': TRIPS[row['edition']][0] if row['edition'] else None, 'note': row['note'] or None, 'recorded_at': row['at']}
            for row in store['lines'] if row['status'] == 'attente' and row['confirmer'] == user]


def above(store, amount):
    return store['limit'] > 0 and amount > store['limit']


def record(store, user):
    figures = balance(store, user)
    name, guide = PEOPLE[user]
    return {'kind': 'cash', 'id': user, 'name': name, 'accompagnateur': guide, **figures, 'au_dessus': above(store, figures['solde']), 'limite': store['limit'],
            'a_confirmer': pending_for(store, user), 'historique': history(store, user, 0), 'version': str(hash(repr(sorted((row['id'], row['status']) for row in store['lines'])))),
            'detailsLoaded': True}


def context(store):
    rows = []
    for user, (name, guide) in PEOPLE.items():
        figures = balance(store, user)
        if not guide and not figures['solde'] and not figures['voyages']:
            continue
        rows.append({'id': user, 'name': name, 'accompagnateur': guide, 'solde': figures['solde'], 'entrant': figures['en_attente']['entrant'],
                     'sortant': figures['en_attente']['sortant'], 'voyages': len(figures['voyages']), 'voyages_total': round(sum(trip['solde'] for trip in figures['voyages']), 2),
                     'au_dessus': above(store, figures['solde'])})
    rows.sort(key=lambda row: (-row['solde'], row['name']))
    return {'rows': rows, 'limite': store['limit'], 'canEditLimit': True, 'pending': [item for item in pending_for(store, 9205) if item['type'] == 'remise']}


def amount_of(value):
    text = str(value or '').replace(' ', '').replace(',', '.')
    try:
        number = round(float(text), 2)
    except ValueError:
        return None
    return number if 0 < number <= 1000000 and text.replace('.', '', 1).isdigit() else None


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_cash':
        return False
    store, error, operation = seed(state), state['PreviewError'], params.get('operation')
    if operation == 'list':
        handler.send_json(context(store))
        return True
    user = int(params.get('user_id') or 0)
    if operation in ('read', 'history', 'trips') and user not in PEOPLE:
        raise error('Personne introuvable.', 404)
    if operation == 'read':
        handler.send_json(record(store, user))
        return True
    if operation == 'history':
        handler.send_json(history(store, user, int(params.get('offset') or 0)))
        return True
    if operation == 'trips':
        handler.send_json({'voyages': [{'id': trip, 'nom': name, 'depart': day} for trip, (name, day, team) in TRIPS.items() if user in team]})
        return True
    if handler.command != 'POST' or operation not in ('advance', 'confirm', 'limit'):
        raise error('Opération inconnue.', 422)
    if operation == 'limit':
        value = str(params.get('limit') or '').replace(' ', '').replace(',', '.') or '0'
        try:
            limit = round(float(value), 2)
        except ValueError:
            raise error('Plafond invalide : un montant en MAD, 0 pour aucun plafond.', 422)
        if limit < 0 or limit > 1000000:
            raise error('Plafond invalide : un montant en MAD, 0 pour aucun plafond.', 422)
        store['limit'] = limit
        handler.send_json({'limite': limit, 'taches': sum(1 for row in context(store)['rows'] if row['au_dessus'])})
        return True
    uuid = params.get('uuid') or ''
    if operation == 'advance':
        if user not in PEOPLE or not PEOPLE[user][1]:
            raise error('Choisissez un accompagnateur actif.', 422)
        value = amount_of(params.get('amount'))
        if value is None:
            raise error('Montant invalide : de 0,01 à 1 000 000 MAD.', 422)
        known = next((row for row in store['lines'] if row['id'] == uuid), None)
        if not known:
            edition = int(params.get('edition_id') or 0)
            store['lines'].append(line(uuid, 'avance', user, value, time.strftime('%Y-%m-%dT%H:%M:%S+01:00'), status='attente', edition=edition, other=9205, note=params.get('note') or ''))
        movement = view(next(row for row in store['lines'] if row['id'] == uuid))
        handler.send_json({'result': 'duplicate' if known else 'accepted', 'movement': movement, 'record': record(store, user)})
        return True
    target = next((row for row in store['lines'] if row['id'] == params.get('movement') and row['kind'] == 'remise'), None)
    if not target:
        raise error('Mouvement introuvable.', 422)
    result = 'duplicate' if target['status'] == 'confirme' else 'accepted'
    target['status'] = 'confirme'
    handler.send_json({'result': result, 'movement': view(target), 'pending': [item for item in pending_for(store, 9205) if item['type'] == 'remise']})
    return True
