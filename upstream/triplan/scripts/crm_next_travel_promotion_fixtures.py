"""« Codes promo » (#653) for the loopback CRM Next preview: triplan_travel_promotions (TravelPromotionRequests).

Synthetic travel codes, one per state, kept in the preview's state so that a code created, changed or archived stays
so until the preview restarts. Validation follows TravelPromotionAdmin::validateInput with the classic messages; each
code carries a version, and a change or an archive sent with an older one answers 409, as on the server.
"""
import datetime
import hashlib
import json
import re
import unicodedata

SCOPES = {'both': 'Voyages de groupe et activités', 'group_trip': 'Voyages de groupe uniquement', 'activity': 'Activités uniquement'}
MESSAGES = {
    'duplicate': 'Ce code existe déjà. Choisissez un code unique.',
    'percent': 'Une remise en pourcentage ne peut pas dépasser 100 %.',
    'dates': 'La date de fin doit être postérieure ou égale à la date de début.',
    'invalid': 'Complétez les champs obligatoires avec des valeurs valides.',
}
VERSIONED = ('name', 'code', 'type', 'value', 'scope', 'start_date', 'end_date', 'usage_limit', 'first_order_only', 'card_only', 'active', 'archived')
RANK = {'active': 0, 'scheduled': 1, 'inactive': 2, 'expired': 3, 'archived': 4}


def _day(offset):
    return (datetime.date.today() + datetime.timedelta(days=offset)).isoformat()


def seed(state):
    if 'TRAVEL_PROMOTIONS' in state:
        return state['TRAVEL_PROMOTIONS']
    base = {'start_date': '', 'end_date': '', 'usage_limit': 0, 'usage_count': 0, 'first_order_only': False, 'card_only': False,
            'active': True, 'archived': False, 'legacy': False, 'scope': 'both', 'type': 'percent'}
    rows = [
        {'id': 7101, 'name': 'Test — Offre été voyages', 'code': 'TEST-ETE26', 'value': 10, 'end_date': _day(60), 'usage_limit': 50, 'usage_count': 12},
        {'id': 7102, 'name': 'Test — Activités week-end', 'code': 'TEST-WEEKEND', 'type': 'flat', 'value': 150, 'scope': 'activity', 'card_only': True, 'usage_count': 4},
        {'id': 7103, 'name': 'Test — Bienvenue', 'code': 'TEST-BIENVENUE', 'value': 5, 'first_order_only': True, 'scope': 'group_trip', 'usage_count': 31, 'legacy': True},
        {'id': 7104, 'name': 'Test — Rentrée', 'code': 'TEST-RENTREE', 'value': 15, 'start_date': _day(20), 'end_date': _day(50)},
        {'id': 7105, 'name': 'Test — Printemps', 'code': 'TEST-PRINTEMPS', 'value': 12.5, 'start_date': _day(-120), 'end_date': _day(-60), 'usage_limit': 20, 'usage_count': 20},
        {'id': 7106, 'name': 'Test — Partenaire en pause', 'code': 'TEST-PAUSE', 'type': 'flat', 'value': 200, 'active': False},
        {'id': 7107, 'name': 'Test — Ancienne campagne', 'code': 'TEST-ARCHIVE', 'value': 20, 'active': False, 'archived': True, 'usage_count': 9},
    ]
    state['TRAVEL_PROMOTIONS'] = {row['id']: {**base, **row} for row in rows}
    return state['TRAVEL_PROMOTIONS']


def _state(row):
    today = datetime.date.today().isoformat()
    if row['archived']:
        return 'archived'
    if not row['active']:
        return 'inactive'
    if row['start_date'] and row['start_date'] > today:
        return 'scheduled'
    if row['end_date'] and row['end_date'] < today:
        return 'expired'
    return 'active'


def version(row):
    return hashlib.sha256(json.dumps([row.get(key) for key in VERSIONED], ensure_ascii=False).encode('utf-8')).hexdigest()[:20]


def present(row):
    return {**{key: value for key, value in row.items()}, 'value': float(row['value']), 'state': _state(row), 'version': version(row)}


def listing(state):
    records = sorted((present(row) for row in seed(state).values()), key=lambda row: (RANK[row['state']], row['name'].lower()))
    stats = {'total': len(records), 'active': sum(row['state'] == 'active' for row in records),
             'scheduled': sum(row['state'] == 'scheduled' for row in records), 'used': sum(row['usage_count'] for row in records)}
    return {'records': records, 'stats': stats, 'scopes': SCOPES, 'loyalty': True}


class Refused(Exception):
    def __init__(self, code, status=422, message=None):
        super().__init__(message or MESSAGES.get(code, MESSAGES['invalid']))
        self.code, self.status = code, status


def _date(value):
    value = str(value or '').strip()
    if not value:
        return ''
    try:
        return datetime.date.fromisoformat(value).isoformat() if re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) else None
    except ValueError:
        return None


def validate(params, rows, own=0):
    """TravelPromotionAdmin::validateInput, with its error codes."""
    name = str(params.get('promotion_name', '')).strip()
    code = re.sub(r'[^A-Z0-9_-]+', '', unicodedata.normalize('NFD', str(params.get('promotion_code', ''))).encode('ascii', 'ignore').decode().upper())
    kind = params.get('promotion_type', 'percent')
    scope = params.get('promotion_scope', 'both')
    try:
        value = round(float(str(params.get('promotion_value', '')).replace(',', '.')), 2)
    except ValueError:
        value = None
    start, end = _date(params.get('promotion_start_date')), _date(params.get('promotion_end_date'))
    limit = str(params.get('promotion_usage_limit', '0'))
    if not name or not code or len(name) > 200 or value is None or value <= 0 or kind not in ('flat', 'percent') or scope not in SCOPES:
        raise Refused('invalid')
    if kind == 'percent' and value > 100:
        raise Refused('percent')
    if start is None or end is None or (start and end and start > end):
        raise Refused('dates')
    if any(row['code'] == code and row['id'] != own for row in rows.values()):
        raise Refused('duplicate')
    if limit and (not limit.isdigit() or len(limit) > 9):
        raise Refused('invalid')
    flag = lambda key: bool(params.get(key))
    return {'name': name, 'code': code, 'type': kind, 'value': value, 'scope': scope, 'start_date': start, 'end_date': end, 'usage_limit': int(limit or 0),
            'first_order_only': flag('promotion_first_order_only'), 'card_only': flag('promotion_card_only'), 'active': flag('promotion_active'), 'archived': False}


def _guarded(rows, params):
    row = rows.get(int(params.get('id') or 0))
    if not row:
        raise Refused('missing', 404, 'Ce code promo n’existe plus ou appartient à un autre module.')
    if params.get('version') != version(row):
        raise Refused('conflict', 409, 'Ce code promo a changé depuis son ouverture. Actualisez-le avant de réessayer.')
    return row


def save(state, params):
    rows = seed(state)
    if not int(params.get('id') or 0):
        values = validate(params, rows)
        identifier = max(rows) + 1
        rows[identifier] = {'id': identifier, 'usage_count': 0, 'legacy': False, **values}
        return present(rows[identifier])
    row = _guarded(rows, params)
    row.update(validate(params, rows, row['id']), legacy=False)
    return present(row)


def archive(state, params):
    row = _guarded(seed(state), params)
    row.update(active=False, archived=True)
    return present(row)


def handle(handler, params, state):
    if params.get('action') != 'triplan_travel_promotions':
        return False
    operation = params.get('operation', 'list')
    try:
        if operation == 'list':
            handler.send_json(listing(state))
        elif operation in ('save', 'archive'):
            handler.send_json({'record': (save if operation == 'save' else archive)(state, params)})
        else:
            handler.send_json({'message': 'Action inconnue.'}, status=400, success=False)
    except Refused as error:
        handler.send_json({'message': str(error), 'code': error.code}, status=error.status, success=False)
    return True
