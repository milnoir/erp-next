"""Synthetic contact duplicates and loyalty wallets (#637) for the loopback CRM Next preview. No network or WordPress writes.

Shapes follow get_single_contact_tables (Contact::getLiveDuplicateItems: buildDuplicateCandidateItem plus
match_score) and the merge_contact_duplicate / unlink_contact_duplicate answers. RecordPresence guards both
contacts, so a write without a claim passes only while nobody holds the contact.
Fixed cases for manual checks: contact 2001 has two possible duplicates, 2901 (four fields in conflict) and
2902 (none); contact 2005 has one, 2903 (three fields in conflict). Merging 2005 into 2903 moves lead 1005.
Wallets follow LoyaltyAdmin::contactData (tp_loyalty_manage with view=data). Contact 2001 holds 12 400 points,
an available coupon, a used one and a journal; the others start from their reward points. The preview user is
an administrator, so manual points and cancellations are shown.
"""
import json
import re
import time
import uuid

REWARDS = {5000: 'Parapente', 10000: '1000 Dhs', 15000: 'Tour de ciel', 20000: '2500 Dhs', 30000: '4000 Dhs'}
NOW = '2026-12-07 10:30:00'

FIELDS = ('first_name', 'last_name', 'email', 'status', 'phone', 'country_code', 'gender', 'birthday', 'cin', 'city', 'address',
          'zip_code', 'utm_src', 'notes', 'inside_notes', 'blacklist', 'blacklist_reason')
ACTIONS = {'merge_contact_duplicate', 'unlink_contact_duplicate', 'tp_loyalty_manage'}


def seed(state):
    if 'CONTACT_DUPLICATES' in state:
        return
    contacts = state['CONTACTS']
    extra = {
        2901: {**contacts[2001], 'email': 'test.contact01@example.test', 'phone': '+212611000001', 'city': 'Test — Casablanca',
               'status': 'new', 'status_label': 'Nouveau', 'reward_points': 120, 'notes': '', 'cin': '', 'created_at': '18/11/2026'},
        2902: {**contacts[2001], 'email': 'CONTACT-01@example.test', 'city': '', 'address': '', 'zip_code': '', 'cin': '', 'notes': '',
               'birthday': '', 'reward_points': 0, 'created_at': '25/11/2026'},
        2903: {**contacts[2005], 'first_name': 'Teste', 'gender': 'Femme', 'birthday': '16/04/1995', 'reward_points': 40,
               'inside_notes': 'Test — appel du 12/11.', 'created_at': '12/11/2026'},
    }
    for contact_id, person in extra.items():
        contacts[contact_id] = {**json.loads(json.dumps(person)), 'id': contact_id, 'lead_count': 0}
        for kind in ('contact_phones', 'contact_emails'):
            contacts[contact_id][kind] = [{**row, 'id': row['id'].replace(str(person['id']), str(contact_id))} for row in contacts[contact_id][kind]]
        contacts[contact_id]['contact_emails'][0]['email'] = contacts[contact_id]['email']
        state['REVISIONS'][contact_id] = 1
    pairs = {(2001, 2901): 96.4, (2001, 2902): 88.0, (2005, 2903): 82.5}
    state['CONTACT_DUPLICATES'] = {}
    for (left, right), match in pairs.items():
        state['CONTACT_DUPLICATES'].setdefault(left, {})[right] = match
        state['CONTACT_DUPLICATES'].setdefault(right, {})[left] = match


def candidate(state, contact_id, match):
    person = state['CONTACTS'][contact_id]
    leads = [row for row in state['LEADS'] if row['contact_id'] == contact_id and row.get('post_status') != 'trash']
    return {'id': contact_id, 'post_status': 'publish', 'status': person.get('status', 'new'), 'status_label': person.get('status_label', 'Nouveau'),
            **{key: person.get(key, '') for key in FIELDS if key not in ('status', 'blacklist')},
            'blacklist': bool(person.get('blacklist')), 'lead_count': len(leads), 'last_lead_date': leads[0]['reservation_date'] if leads else '',
            'reward_points': int(person.get('reward_points') or 0), 'email_verified': bool(person.get('email_verified')),
            'email_not_owner': bool(person.get('email_not_owner')), 'marketing_consent': bool(person.get('marketing_consent')),
            'contact_type': 'particulier', 'contact_types': person.get('contact_types', ['particulier']), 'company': '', 'position': '', 'match_score': match}


def duplicates(state, contact_id):
    seed(state)
    found = state['CONTACT_DUPLICATES'].get(contact_id, {})
    rows = [candidate(state, other, match) for other, match in found.items() if other in state['CONTACTS']]
    return sorted(rows, key=lambda row: (-row['match_score'], -row['lead_count']))


def account(state, contact_id):
    wallets = state.setdefault('CONTACT_WALLETS', {})
    if contact_id not in wallets:
        points = int(state['CONTACTS'][contact_id].get('reward_points') or 0)
        if contact_id == 2001:
            wallets[contact_id] = {'balance': 12400, 'requests': set(), 'next': 3, 'coupons': [
                {'id': 9101, 'label': '1000 Dhs', 'cost': 10000, 'target': 0, 'available': True, 'auto_use': True, 'expiry': '15/06/2027', 'used': False, 'reversed': False},
                {'id': 9102, 'label': 'Parapente', 'cost': 5000, 'target': 1, 'available': False, 'auto_use': False, 'expiry': '01/10/2026', 'used': True, 'reversed': False}],
                'events': [
                {'key': 'lot:a', 'created_at': '2025-03-02 09:00:00', 'source': 'Réservation', 'points': 18400, 'reference': 'Réservation #1001', 'expiry': '2027-03-02 09:00:00', 'cancel': {'event_id': 'lot:a'}},
                {'key': 'move:b', 'created_at': '2025-09-14 16:20:00', 'source': 'Échange de points', 'points': -5000, 'reference': 'Coupon #9102', 'expiry': '', 'cancel': None},
                {'key': 'lot:c', 'created_at': '2026-11-20 11:05:00', 'source': 'Ajout manuel', 'points': 9000, 'reference': 'Administrateur #1', 'expiry': '2028-11-20 11:05:00', 'cancel': {'event_id': 'lot:c'}},
                {'key': 'move:d', 'created_at': '2026-11-21 08:45:00', 'source': 'Échange de points', 'points': -10000, 'reference': 'Coupon #9101', 'expiry': '', 'cancel': {'coupon_id': 9101}}]}
        else:
            wallets[contact_id] = {'balance': points, 'requests': set(), 'next': 1, 'coupons': [], 'events': [
                {'key': 'lot:start', 'created_at': '2026-11-15 10:00:00', 'source': 'Test local', 'points': points, 'reference': '', 'expiry': '2028-11-15 10:00:00', 'cancel': {'event_id': 'lot:start'}}] if points else []}
    return wallets[contact_id]


def wallet(state, contact_id, nonce='preview'):
    """The LoyaltyAdmin::contactData shape for an administrator."""
    if contact_id not in state['CONTACTS']:
        return None
    data = account(state, contact_id)
    coupons = [{'id': row['id'], 'label': row['label'], 'scope': 'Activité offerte' if row['target'] else 'Voyages de groupe',
                'available': row['available'], 'auto_use': row['auto_use'], 'expiry': row['expiry'],
                'can_cancel': not row['used'] and not row['reversed']} for row in data['coupons']]
    events = [{'id': index + 1, **{key: row[key] for key in ('created_at', 'source', 'points', 'reference', 'expiry', 'cancel')}}
              for index, row in enumerate(data['events'])]
    return {'contact_id': contact_id, 'read_at': time.time(), 'nonce': nonce, 'balance': data['balance'], 'can_add_points': True, 'can_cancel': True,
            'offers': [{'cost': cost, 'label': label} for cost, label in REWARDS.items() if cost <= data['balance']],
            'coupons': coupons, 'events': events}


def loyalty(handler, params, state, contact_id):
    """tp_loyalty_manage contact operations, as LoyaltyAdmin::handle; the server owns the balance."""
    error = state['PreviewError']
    data, operation = account(state, contact_id), params.get('operation')
    coupon_id = int(params.get('coupon_id') or 0)
    coupon = next((row for row in data['coupons'] if row['id'] == coupon_id), None)
    if coupon_id and not coupon:
        raise error('Coupon du contact introuvable.', 422)
    reason = str(params.get('reason') or '').strip()[:300]
    if operation == 'add_points':
        raw = str(params.get('points') or '')
        if not re.fullmatch(r'[1-9][0-9]{0,9}', raw):
            raise error('Saisissez un nombre entier de points positif.', 422)
        request = str(params.get('request_id') or '')
        if not request or request not in data['requests']:
            data['requests'].add(request)
            key = 'lot:' + uuid.uuid4().hex[:8]
            data['balance'] += int(raw)
            data['events'].append({'key': key, 'created_at': NOW, 'source': 'Ajout manuel', 'points': int(raw), 'reference': 'Administrateur #1',
                                   'expiry': '2028-12-07 10:30:00', 'cancel': {'event_id': key}})
    elif operation == 'unlock':
        cost = int(params.get('offer') or 0)
        if cost not in REWARDS or cost > data['balance']:
            raise error('Solde de points insuffisant.', 422)
        new_id = 9200 + data['next']
        data['next'] += 1
        data['balance'] -= cost
        data['coupons'].append({'id': new_id, 'label': REWARDS[cost], 'cost': cost, 'target': 1 if cost in (5000, 15000) else 0, 'available': True,
                                'auto_use': False, 'expiry': '07/12/2027', 'used': False, 'reversed': False})
        data['events'].append({'key': 'move:' + str(new_id), 'created_at': NOW, 'source': 'Échange de points', 'points': -cost,
                               'reference': 'Coupon #' + str(new_id), 'expiry': '', 'cancel': {'coupon_id': new_id}})
    elif operation == 'auto':
        if not coupon or not coupon['available']:
            raise error('Ce coupon n’est plus disponible.', 422)
        coupon['auto_use'] = params.get('enabled') == '1'
    elif operation == 'cancel_unlock':
        if not coupon or coupon['used'] or coupon['reversed'] or not reason:
            raise error('Ce déblocage ne peut pas être annulé.', 422)
        coupon.update(available=False, reversed=True, auto_use=False)
        data['balance'] += coupon['cost']
        for row in data['events']:
            if (row['cancel'] or {}).get('coupon_id') == coupon['id']:
                row['cancel'] = None
        data['events'].append({'key': 'move:r' + str(coupon['id']), 'created_at': NOW, 'source': 'Annulation du coupon', 'points': coupon['cost'],
                               'reference': reason, 'expiry': '', 'cancel': None})
    elif operation == 'cancel_points':
        event = next((row for row in data['events'] if (row['cancel'] or {}).get('event_id') == params.get('event_id')), None)
        if not event or not reason:
            raise error('Cette transaction ne peut pas être annulée.', 422)
        if event['points'] > data['balance']:
            raise error('Ces points ont déjà été utilisés.', 422)
        event['cancel'] = None
        data['balance'] -= event['points']
        data['events'].append({'key': 'move:c' + event['key'], 'created_at': NOW, 'source': 'Annulation de transaction', 'points': -event['points'],
                               'reference': reason, 'expiry': '', 'cancel': None})
    elif operation != 'refresh':
        raise error('Action inconnue.', 422)
    state['CONTACTS'][contact_id]['reward_points'] = data['balance']
    if operation != 'refresh':
        state['touch']([contact_id])
    answer = {'lead_html': '', 'message': 'Fidélité mise à jour.', 'contact_html': '', 'balance': data['balance'], 'lead_id': 0}
    if params.get('view') == 'data':
        answer['contact'] = wallet(state, contact_id, params.get('nonce') or 'preview')
    handler.send_json(answer)
    return True


def forget(state, left, right):
    for one, other in ((left, right), (right, left)):
        state['CONTACT_DUPLICATES'].get(one, {}).pop(other, None)


def filled(key, value):
    return bool(value) if key == 'blacklist' else str(value or '').strip() != ''


def handle(handler, params, state):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    if action == 'tp_loyalty_manage':
        contact_id = int(params.get('contact_id') or 0) if str(params.get('contact_id') or '').isdigit() else 0
        if contact_id not in state['CONTACTS']:
            raise error('Accès refusé.', 403)
        return loyalty(handler, params, state, contact_id)
    try:
        target, source = int(params.get('contact_id') or 0), int(params.get('duplicate_id') or 0)
    except ValueError:
        target = source = 0
    if target <= 0 or source <= 0 or target == source:
        raise error('Contacts invalides', 400)
    if target not in state['CONTACTS'] or source not in state['CONTACTS']:
        raise error('Contact introuvable', 404)
    state['verify_claims_or_free'](params, [target, source])
    if action == 'unlink_contact_duplicate':
        forget(state, target, source)
        state['touch']([target, source])
        handler.send_json({'message': 'La paire sera ignoree par la detection de doublons', 'contact_id': target, 'duplicate_id': source})
        return True
    try:
        choices = json.loads(params.get('choices') or '{}')
    except ValueError:
        choices = {}
    person, other = state['CONTACTS'][target], state['CONTACTS'][source]
    for key in FIELDS:
        if filled(key, other.get(key)) and (choices.get(key) == 'source' or not filled(key, person.get(key))):
            person[key] = other[key]
            if key == 'status':
                person['status_label'] = other.get('status_label', '')
            if key == 'email':
                person['contact_emails'][0]['email'] = other[key]
    person['reward_points'] = int(person.get('reward_points') or 0) + int(other.get('reward_points') or 0)
    moved = [row['id'] for row in state['LEADS'] if row['contact_id'] == source]
    for row in state['LEADS']:
        if row['contact_id'] == source:
            row['contact_id'] = target
    for third in list(state['CONTACT_DUPLICATES'].get(source, {})):
        forget(state, source, third)
    del state['CONTACTS'][source]
    state['touch']([target, source, *moved])
    handler.send_json({'message': 'Contacts fusionnes', 'contact': candidate(state, target, 0), 'contact_id': target, 'removed_contact_id': source})
    return True
