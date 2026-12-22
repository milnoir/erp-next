"""In-memory leave (#1377) for the loopback CRM Next preview: « Mes congés », « RH › Congés » and the « Congés » card.
Synthetic data only: fictitious people, dates and numbers (« 77 » days a year is deliberately not a real rule).

Shapes follow Leaves, LeaveBalances and LeaveSettings through triplan_next_leave. The rules are kept only loosely (one
fixed holiday, no part years): this preview checks the interface, the PHPUnit tests check the rules. The signed-in preview
user is « Admin Test » (9105), administrator and office colleague.
"""
import copy
import hashlib
import json
from datetime import date, timedelta

ME = 9105
KINDS = {'paye': 'Congé payé', 'maladie': 'Congé maladie', 'special': 'Congé spécial', 'sans_solde': 'Congé sans solde'}
STATUSES = {'en_attente': 'En attente', 'approuve': 'Approuvé', 'refuse': 'Refusé', 'retire': 'Retiré', 'annule': 'Annulé'}
PEOPLE = {9102: 'Karim Test', 9103: 'Nadia Test', 9105: 'Admin Test', 9107: 'Lina Test'}
# A Freelance contract starts from 0 paid days (#1568).
FREELANCE = (9107,)
WEEKDAYS = {'1': 'Lundi', '2': 'Mardi', '3': 'Mercredi', '4': 'Jeudi', '5': 'Vendredi', '6': 'Samedi', '7': 'Dimanche'}


def seed(state):
    if 'leave' not in state:
        year = date.today().year
        leave = lambda number, user, kind, start, end, status, **extra: {'id': number, 'user': user, 'kind': kind, 'from': f'{year}-{start}', 'from_half': 'am', 'to': f'{year}-{end}', 'to_half': 'pm',
            'event': '', 'event_days': None, 'granted': None, 'reason': '', 'status': status, 'cancellation': '', 'certificate': None, 'uuid': '', 'version': 1, 'history': [('demande', user)], **extra}
        state['leave'] = {'next': 20, 'settings': {'allowance': 77.0, 'weekdays': [1, 2, 3, 4, 5], 'events': [{'id': 'a' * 12, 'label': 'Mariage (test)', 'days': 7.0}]},
            'people': {9103: {'weekdays': [1, 2, 3, 4, 5, 6], 'allowance': 3.0}}, 'leaves': [
                leave(11, 9103, 'paye', '11-09', '11-13', 'en_attente', to_half='am', reason='Voyage en famille <test>'),
                leave(12, 9102, 'special', '10-05', '10-07', 'en_attente', event='Mariage (test)', event_days=7.0),
                leave(13, 9102, 'paye', '08-03', '08-07', 'approuve', cancellation='demandee', history=[('demande', 9102), ('approuve', ME), ('annulation_demandee', 9102)]),
                leave(14, 9103, 'maladie', '02-10', '02-11', 'approuve', history=[('demande', 9103), ('approuve', ME)]),
                leave(15, ME, 'paye', '09-14', '09-15', 'en_attente', from_half='pm'),
                leave(16, ME, 'maladie', '03-02', '03-02', 'approuve', history=[('demande', ME), ('approuve', 9102)]),
                leave(17, ME, 'paye', '06-01', '06-05', 'refuse', history=[('demande', ME), ('refuse', 9102)])]}
    return state['leave']


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode('utf-8')).hexdigest()


def own(store, user):
    return {**{'weekdays': [], 'allowance': None, 'start': None, 'years': {}}, **store['people'].get(user, {})}


def counted(store, row):
    weekdays = own(store, row['user'])['weekdays'] or store['settings']['weekdays']
    day, last, total = date.fromisoformat(row['from']), date.fromisoformat(row['to']), 0.0
    while day <= last:
        if day.isoweekday() in weekdays and day.strftime('%m-%d') != '11-18':
            total += 1 - (0.5 if day.isoformat() == row['from'] and row['from_half'] == 'pm' else 0) - (0.5 if day.isoformat() == row['to'] and row['to_half'] == 'am' else 0)
        day += timedelta(1)
    return total


def balance(store, user, year):
    saved = own(store, user)
    paid = lambda status: sum(counted(store, row) for row in store['leaves'] if row['user'] == user and row['kind'] == 'paye' and row['status'] == status and row['from'].startswith(str(year)))
    general = saved['allowance'] if saved['allowance'] is not None else 0.0 if user in FREELANCE else store['settings']['allowance']
    manual, carry = saved['years'].get(year, {}).get('allowance'), saved['years'].get(year, {}).get('carry')
    start = saved['start'] if saved['start'] and saved['start']['date'].startswith(str(year)) else None
    allowance = manual if manual is not None else general
    granted = start['days'] if start else (None if allowance is None else allowance + (carry or 0))
    used = paid('approuve')
    return {'year': year, 'allowance': {'days': allowance, 'full': general, 'months': 12, 'source': 'manual' if manual is not None else 'own' if saved['allowance'] is not None else 'freelance' if user in FREELANCE else 'general'}, 'carry': None if start else carry, 'carry_chosen': None if start else carry, 'start': start,
            'granted': granted, 'used': used, 'pending': paid('en_attente'), 'balance': None if granted is None else granted - used}


def over(store, row):
    if row['kind'] != 'paye' or row['status'] != 'en_attente':
        return []
    year = int(row['from'][:4])
    now = balance(store, row['user'], year)
    if now['balance'] is None:
        return []
    days = counted(store, row)
    pending = now['pending'] - (days if row['id'] else 0)
    left = {'year': year, 'days': days, 'balance': now['balance'], 'pending': pending, 'after': now['balance'] - pending - days}
    return [left] if left['after'] < 0 or not row['id'] else []


def view(store, row):
    mine, live = row['user'] == ME, row['status'] in ('en_attente', 'approuve')
    waiting, approved, asked = row['status'] == 'en_attente', row['status'] == 'approuve', row['cancellation'] == 'demandee'
    certificate = None if row['kind'] != 'maladie' else ({'added': row['certificate'][1], 'name': row['certificate'][0], 'url': '#certificat'} if row['certificate'] else False)
    return {**{key: row[key] for key in ('id', 'from', 'from_half', 'to', 'to_half', 'kind', 'event', 'event_days', 'granted', 'reason', 'status', 'cancellation')}, 'user': {'id': row['user'], 'name': PEOPLE[row['user']]},
            'kind_label': KINDS[row['kind']], 'status_label': STATUSES[row['status']], 'days': counted(store, row), 'certificate': certificate, 'over': [year for year in over(store, row) if year['after'] < 0],
            'history': [{'at': '2026-01-15T09:30:00+00:00', 'by': PEOPLE[by], 'action': action, 'detail': ''} for action, by in row['history']], 'version': str(row['version']),
            'can': {'decide': waiting and not mine, 'withdraw': waiting and mine, 'ask_cancel': approved and mine and not asked, 'answer_cancel': approved and not mine and asked, 'change': approved and not mine,
                    'certificate': live and row['kind'] == 'maladie'}}


def agenda(start, end, filters, state):
    """Hr::absences(): the approved leaves that meet [start, end), without the kind or the reason."""
    rows = [row for row in seed(state)['leaves'] if row['status'] == 'approuve' and row['from'] < end and row['to'] >= start and (filters.get('scope') != 'mine' or row['user'] == ME)]
    return [{'id': row['id'], 'title': 'Absent · ' + PEOPLE[row['user']], 'allDay': True, 'start': row['from'], 'end': (date.fromisoformat(row['to']) + timedelta(1)).isoformat(),
             'url': f"{'my-leave' if row['user'] == ME else 'leave'}?leave_id={row['id']}&annee={row['from'][:4]}", 'details': []} for row in rows]


def person(store, user):
    saved, now = own(store, user), date.today().year
    years = []
    for year in (now - 1, now, now + 1):
        left = balance(store, user, year - 1)['balance'] or 0
        years.append({**balance(store, user, year), 'carry_open': year == now + 1 and not saved['start'], 'carry_range': [min(0, left), max(0, left)]})
    return {'user_id': user, 'office': user in PEOPLE, 'weekdays': saved['weekdays'], 'general_weekdays': store['settings']['weekdays'], 'allowance': saved['allowance'], 'general_allowance': store['settings']['allowance'], 'freelance': user in FREELANCE,
            'start': saved['start'], 'years': years, 'updated_label': '', 'canEdit': user != 9106, 'version': digest([saved['weekdays'], saved['allowance'], saved['start'], sorted(saved['years'].items())])}


def handle(handler, params, state):
    if params.get('action') != 'triplan_next_leave':
        return False
    store, error, operation = seed(state), state['PreviewError'], params.get('operation')
    year, user = int(params.get('year') or date.today().year), int(params.get('user_id') or ME)
    values = json.loads(params.get('values') or '{}')
    form = {'today': date.today().isoformat(), 'kinds': KINDS, 'events': store['settings']['events'], 'weekdays': WEEKDAYS, 'year': year}
    listed = lambda rows: [view(store, row) for row in rows if row['from'].startswith(str(year))]

    def amount(value, label):
        text = str(value or '').strip().replace(',', '.')
        if text == '':
            return None
        try:
            number = float(text)
        except ValueError:
            number = 0.1
        if number * 2 % 1:
            raise error(label + ' : indiquez un nombre de jours, par demi-journée (exemple : 2,5).', 422)
        return number

    if operation == 'mine':
        handler.send_json({**form, 'balance': balance(store, ME, year), 'ready': True, 'leaves': listed(row for row in store['leaves'] if row['user'] == ME)})
    elif operation == 'board':
        handler.send_json({**form, 'to_answer': [view(store, row) for row in store['leaves'] if row['status'] == 'en_attente' or row['cancellation'] == 'demandee'], 'leaves': listed(store['leaves']), 'me': ME,
                           'people': [{'id': key, 'name': name, 'ready': True, 'balance': balance(store, key, year), 'carry_due': year > date.today().year and key == 9102} for key, name in PEOPLE.items()],
                           'settings': {**store['settings'], 'version': digest(store['settings'])}})
    elif operation == 'person':
        handler.send_json(person(store, user))
    elif operation in ('preview', 'create'):
        event = next((row for row in store['settings']['events'] if row['id'] == values.get('event')), None)
        row = {'id': 0, 'user': user, 'event': event['label'] if event else '', 'event_days': event['days'] if event else None, 'granted': None, 'reason': values.get('reason', ''), 'status': 'en_attente', 'cancellation': '',
               'certificate': None, 'version': 1, 'history': [('demande' if user == ME else 'saisi', ME)], **{key: values[key] for key in ('kind', 'from', 'from_half', 'to', 'to_half')}}
        clash = next((other for other in store['leaves'] if other['user'] == user and other['status'] in ('en_attente', 'approuve') and other['from'] <= row['to'] and other['to'] >= row['from']), None)
        if operation == 'preview':
            left, holiday = over(store, row), row['from'][:4] + '-11-18'
            handler.send_json({'days': counted(store, row), 'weekdays': store['settings']['weekdays'], 'holidays': [{'date': holiday, 'name': 'Fête de l’Indépendance', 'provisional': False}] if row['from'] <= holiday <= row['to'] else [],
                               'over': [item for item in left if item['after'] < 0], 'balances': left, 'clash': {'from': clash['from'], 'to': clash['to']} if clash else None})
            return True
        if clash:
            raise error('Un congé existe déjà à ces dates.', 409)
        store['next'] += 1
        row.update({'id': store['next']}, **({} if user == ME else {'status': 'approuve', 'granted': amount(values.get('granted'), 'Jours accordés')}))
        store['leaves'].append(row)
        handler.send_json(view(store, row))
    elif operation == 'settings':
        if params.get('version') != digest(store['settings']):
            raise error('Ces réglages ont changé entre-temps. Rechargez la page avant de réessayer.', 409)
        store['settings'] = {'allowance': amount(values['allowance'], 'Jours par an'), 'weekdays': values['weekdays'], 'events': [{'id': row['id'] or digest(row)[:12], 'label': row['label'], 'days': amount(row['days'], row['label'])} for row in values['events']]}
        handler.send_json({**store['settings'], 'version': digest(store['settings'])})
    elif operation in ('save_person', 'save_allowance', 'save_carry'):
        if params.get('version') != person(store, user)['version']:
            raise error('Ces réglages ont changé entre-temps. Rechargez la fiche avant de réessayer.', 409)
        saved = copy.deepcopy(own(store, user))
        if operation == 'save_person':
            days = amount(values['start_days'], 'Solde de départ')
            saved.update({'weekdays': values['weekdays'], 'allowance': amount(values['allowance'], 'Jours par an'), 'start': None if days is None else {'date': values['start_date'] or date.today().isoformat(), 'days': days}})
        else:
            saved['years'].setdefault(year, {})['carry' if operation == 'save_carry' else 'allowance'] = amount(params.get('days'), 'Jours')
        store['people'][user] = saved
        handler.send_json(person(store, user))
    else:
        row = next((item for item in store['leaves'] if item['id'] == int(params.get('leave_id') or 0)), None)
        if not row:
            raise error('Congé introuvable.', 404)
        if params.get('version') != str(row['version']):
            raise error('Ce congé a changé entre-temps. Relisez-le avant de réessayer.', 409)
        change = {'approve': {'status': 'approuve', 'granted': amount(params.get('granted'), 'Jours accordés')}, 'refuse': {'status': 'refuse'}, 'withdraw': {'status': 'retire'}, 'ask_cancel': {'cancellation': 'demandee'},
                  'accept_cancel': {'status': 'annule', 'cancellation': ''}, 'refuse_cancel': {'cancellation': 'refusee'}, 'cancel': {'status': 'annule', 'cancellation': ''}, 'shorten': values,
                  'certificate': {'certificate': ('certificat-test.pdf', date.today().isoformat())}}.get(operation)
        if change is None:
            raise error('Opération inconnue.', 422)
        action = {'approve': 'approuve', 'refuse': 'refuse', 'withdraw': 'retire', 'ask_cancel': 'annulation_demandee', 'accept_cancel': 'annule', 'refuse_cancel': 'annulation_refusee', 'cancel': 'annule', 'shorten': 'raccourci', 'certificate': 'certificat'}[operation]
        row.update(change, version=row['version'] + 1, history=row['history'] + [(action, ME)])
        handler.send_json(view(store, row))
    return True
