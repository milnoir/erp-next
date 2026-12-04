"""Synthetic contact collections for the local CRM Next preview (#636).

Serves get_contacts (datatable_mode), get_contacts_pipeline_counts and get_contact_city_options for the
three segments from the preview's CONTACTS, plus a few B2B and provider contacts added here. Shapes follow
Models\\Contact::build_table_item and ContactClientStats (client_stats=1). Nothing reaches WordPress;
contacts created in the preview appear in their segment until it restarts.
"""
import json
from copy import deepcopy
from datetime import datetime

ACTIONS = {'get_contacts', 'get_contacts_pipeline_counts', 'get_contact_city_options'}
SEGMENTS = ('particulier', 'entreprise', 'prestataire')
EXTRA = [  # id, first, last, types, status, city, company, position, points, verified, consent, trashed
    (3101, 'Test — Amal', 'Bennani', ['entreprise'], 'client', 'Test — Casablanca', 'Test — Atlas Conseil', 'Responsable RH', 1200, True, True, False),
    (3102, 'Test — Karim', 'Alaoui', ['entreprise'], 'interested', 'Test — Rabat', 'Test — Nord Logistique', 'Directeur', 0, True, False, False),
    (3103, 'Test — Sara', 'Tazi', ['entreprise', 'particulier'], '', 'Test — Marrakech', 'Test — Studio Sud', '', 300, False, True, False),
    (3104, 'Test — Youssef', 'Idrissi', ['entreprise'], 'new', 'Test — Casablanca', 'Test — Ancien client', 'Gérant', 0, False, False, True),
    (3201, 'Test — Hassan', 'Chauffeur', ['prestataire'], 'client', 'Test — Fès', '', '', 0, True, False, False),
    (3202, 'Test — Nadia', 'Guide', ['prestataire'], 'new', 'Test — Chefchaouen', '', '', 0, False, False, False),
]
REWARD_BUCKETS = {'0': (0, 0), '1-500': (1, 500), '500-5000': (501, 5000), '5000-10000': (5001, 10000), '10000+': (10001, None)}
BOOKING_BUCKETS = {'0': (0, 0), '1': (1, 1), '2-5': (2, 5), '5-10': (6, 10), '10+': (11, None)}
TRIP_STATUSES = {'confirmed', 'current_trip', 'past_trip'}
TRASHED = set()
SEEDED = []


def seed(env):
    if SEEDED:
        return
    template = next(iter(env['CONTACTS'].values()))
    for (contact_id, first, last, types, status, city, company, position, points, verified, consent, trashed) in EXTRA:
        person = deepcopy(template)
        person.update(id=contact_id, first_name=first, last_name=last, email=f'contact-{contact_id}@example.test', phone=f'+2126{contact_id:08d}',
                      phone_national=f'6{contact_id:08d}', contact_types=types, status=status or 'new', status_label='', city=city, company=company,
                      position=position, reward_points=points, email_verified=verified, marketing_consent=consent, lead_count=0)
        person['contact_phones'] = [{'id': f'phone-{contact_id}', 'label': '', 'country_code': '+212', 'number': person['phone_national'], 'whatsapp': True}]
        person['contact_emails'] = [{'id': f'email-{contact_id}', 'label': '', 'email': person['email'], 'primary': True}]
        env['CONTACTS'][contact_id] = person
        env['REVISIONS'][contact_id] = 1
        if trashed:
            TRASHED.add(contact_id)
    # A few existing B2C contacts carry the communication flags and a verified email.
    for index, person in enumerate(list(env['CONTACTS'].values())[:6]):
        person['marketing_consent'] = index % 2 == 0
    SEEDED.append(True)


def segments_of(person):
    types = [value for value in person.get('contact_types') or [] if value in SEGMENTS]
    return types or ['particulier']


def ymd(value):
    for pattern in ('%Y-%m-%d', '%d/%m/%Y'):
        try:
            return datetime.strptime(str(value)[:10], pattern).date()
        except ValueError:
            continue
    return None


def row(person, env, b2c):
    leads = [lead for lead in env['LEADS'] if lead['contact_id'] == person['id']]
    dates = sorted((ymd(lead.get('reservation_date')) for lead in leads), key=lambda value: value or datetime.min.date(), reverse=True)
    last = dates[0] if dates and dates[0] else None
    result = {'id': person['id'], 'post_status': 'trash' if person['id'] in TRASHED else 'publish', 'status': person.get('status') or 'new',
              'first_name': person['first_name'], 'last_name': person['last_name'], 'email': person.get('email', ''), 'phone': person.get('phone', ''),
              'city': person.get('city', ''), 'lead_count': len(leads), 'last_lead_date': last.strftime('%d/%m/%Y') if last else '',
              'reward_points': int(person.get('reward_points') or 0), 'email_verified': bool(person.get('email_verified')),
              'marketing_consent': bool(person.get('marketing_consent')), 'contact_types': segments_of(person),
              'company': person.get('company', ''), 'position': person.get('position', ''), '_last': last}
    if b2c:
        trips = [lead for lead in leads if lead['status'] in TRIP_STATUSES]
        count = len(trips)
        status = 'client_fidele' if count >= 2 else 'client' if count else 'prospect'
        birthday = ymd(person.get('birthday'))
        result.update(booking_count=len(leads), trip_count=count, revenue=round(1290.0 * count, 2), client_status=status,
                      client_status_label={'prospect': 'Prospect', 'client': 'Client', 'client_fidele': 'Client fidèle'}[status],
                      full_name=(person['first_name'] + ' ' + person['last_name']).strip(), gender=person.get('gender', ''),
                      birthday=birthday.isoformat() if birthday else '', age=person.get('age'), source='Test — instagram')
    return result


def column_filter(raw):
    raw = str(raw or '').strip()
    if raw.startswith('{'):
        value = json.loads(raw)
        return [str(item).strip() for item in value.get('values') or ([value['value']] if value.get('value') else []) if str(item).strip()], str(value.get('start') or ''), str(value.get('end') or '')
    return [item.strip() for item in raw.split(',') if item.strip()], '', ''


def in_buckets(number, values, buckets):
    known = [buckets[value] for value in values if value in buckets]
    return not known or any(low <= number and (high is None or number <= high) for low, high in known)


def matches(item, params, b2c):
    if (params.get('status') == 'trash') != (item['post_status'] == 'trash'):
        return False
    if not b2c and params.get('status') not in ('', None, 'trash') and item['status'] not in params['status'].split(','):
        return False
    if b2c and params.get('client_status') and item['client_status'] not in params['client_status'].split(','):
        return False
    for flag in ('email_verified', 'marketing_consent'):
        if params.get(flag) and not item[flag]:
            return False
    search = str(params.get('search') or '').lower()
    if search and search not in ' '.join(str(item[key]) for key in ('first_name', 'last_name', 'email', 'phone', 'city')).lower():
        return False
    for key, raw in params.items():
        if not key.startswith('col_filter_') or not raw:
            continue
        name, (values, start, end) = key[len('col_filter_'):], column_filter(raw)
        if name in ('status', 'client_status', 'city') and values and str(item.get(name, '')) not in values:
            return False
        if name in ('id', 'phone', 'email', 'company') and values and not any(value.lower() in str(item.get(name, '')).lower() for value in values):
            return False
        if name == 'full_name' and values and not any(all(part in (item['first_name'] + ' ' + item['last_name']).lower() for part in value.lower().split()) for value in values):
            return False
        if name == 'reward_points' and not in_buckets(item['reward_points'], values, REWARD_BUCKETS):
            return False
        if name in ('lead_count', 'booking_count') and not in_buckets(item.get(name, 0), values, BOOKING_BUCKETS):
            return False
        if name == 'last_lead_date' and (start or end):
            if not item['_last'] or (start and item['_last'].isoformat() < start) or (end and item['_last'].isoformat() > end):
                return False
    return True


def contacts(env, segment, b2c):
    return [row(person, env, b2c) for person in env['CONTACTS'].values() if segment in segments_of(person)]


def handle(handler, params, env):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    seed(env)
    segment = params.get('contact_type') if params.get('contact_type') in SEGMENTS else 'particulier'
    b2c = segment == 'particulier' and params.get('client_stats') == '1'
    if action == 'get_contact_city_options':
        handler.send_json({'cities': sorted({person.get('city', '') for person in env['CONTACTS'].values() if person.get('city')})})
        return True
    items = contacts(env, segment, b2c)
    if action == 'get_contacts_pipeline_counts':
        live = [item for item in items if item['post_status'] == 'publish']
        counts = {'all': len(live), 'trash': len(items) - len(live), 'email_verified': sum(item['email_verified'] for item in live),
                  'marketing_consent': sum(item['marketing_consent'] for item in live)}
        for status in (('prospect', 'client', 'client_fidele') if b2c else ('new', 'interested', 'client')):
            counts[status] = sum(item['client_status' if b2c else 'status'] == status for item in live)
        handler.send_json({'counts': counts})
        return True
    total = sum(item['post_status'] == ('trash' if params.get('status') == 'trash' else 'publish') for item in items)
    found = [item for item in items if matches(item, params, b2c)]
    order, reverse = params.get('order_col') or '', str(params.get('order_dir') or '').lower() != 'asc'
    if order in ('id', 'reward_points', 'lead_count', 'booking_count', 'trip_count', 'revenue', 'city', 'email', 'phone'):
        found.sort(key=lambda item: item.get(order) or (0 if order not in ('city', 'email', 'phone') else ''), reverse=reverse)
    elif order == 'full_name':
        found.sort(key=lambda item: item['last_name'].lower(), reverse=reverse)
    elif order == 'last_lead_date':
        found.sort(key=lambda item: item['_last'] or datetime.min.date(), reverse=reverse)
    elif order == 'client_status' and b2c:
        found.sort(key=lambda item: min(item['trip_count'], 2), reverse=reverse)
    else:
        found.sort(key=lambda item: item['id'], reverse=True)
    start, length = max(0, int(params.get('start') or 0)), int(params.get('length') or 20)
    page = [{key: value for key, value in item.items() if key != '_last'} for item in found[start:start + (length if length > 0 else 20)]]
    handler.send_json({'draw': int(params.get('draw') or 0), 'recordsTotal': total, 'recordsFiltered': len(found), 'data': page})
    return True
