"""In-memory creation fixtures for the loopback CRM Next preview. No network or WordPress writes."""
from copy import deepcopy
from datetime import date, timedelta
import hashlib
import json
import re


KINDS = {'group_trip': 'Voyages de groupe', 'activity': 'Activités', 'product': 'Produits', 'youvip': 'YouVIP', 'team_building': 'Business'}


def creation_types():
    return {key: {'label': label, 'icon': icon} for key, label, icon in (
        ('task', 'Tâche', 'fa-list-check'), ('lead', 'Lead', 'fa-user-plus'), ('contact', 'Contact', 'fa-address-book'),
        ('edition', 'Édition', 'fa-calendar-plus'), ('destination', 'Destination', 'fa-location-dot'), ('activity', 'Activité', 'fa-person-hiking'), ('provider', 'Prestataire', 'fa-handshake'))}


def _identity(person):
    return {**{key: person.get(key, '') for key in ('first_name', 'last_name', 'email', 'birthday', 'gender')},
            'phone': person.get('phone_national', ''), 'country_code': person.get('phone_country_code', '+212')}


def _contact_row(person):
    return {'id': person['id'], 'label': f"{person['first_name']} {person['last_name']}", 'identity': _identity(person)}


def _lookup(kind, params, state):
    lookup = params.get('kind')
    if kind == 'edition' and lookup == 'calendar':
        parent = int(params.get('parent') or 0)
        days = sorted({row['date'] for row in state['EDITIONS'].values() if row['destination_id'] == parent and row['post_status'] != 'trash'})
        return {'first_date': days[0] if days else '', 'existing_dates': days}
    if kind == 'lead' and lookup == 'contact':
        items = [_contact_row(person) for person in state['CONTACTS'].values()]
    elif kind == 'edition' and lookup == 'destination':
        items = [{'id': row['id'], 'label': row['shortTitle'] or row['name']} for row in state['DESTINATIONS'].values() if row['status'] != 'trash']
    else:
        raise state['PreviewError']('Test local : recherche inconnue.', 422)
    query = params.get('search', '').casefold()
    items = [row for row in items if query in json.dumps(row, ensure_ascii=False).casefold()]
    items.sort(key=lambda row: (row['label'], row['id']))
    start = (max(1, int(params.get('page') or 1)) - 1) * 30
    return {'items': items[start:start + 30], 'more': len(items) > start + 30}


def _create(kind, payload, state):
    error = state['PreviewError']
    used = set(state['REVISIONS']) | set(state['CONTACTS']) | set(state['DESTINATIONS']) | set(state['EDITIONS'])
    next_id = max(used, default=10000) + 1
    if kind == 'provider':
        # « Créer un prestataire » (#645), as CrmNextProviders::create.
        return [state['PROVIDER_FIXTURE'].create(state, payload, next_id)], None
    if kind == 'activity':
        # New or duplicated activity (#643), as CreationService and ObjectDuplication.
        state['ACTIVITY_FIXTURE'].create(state, payload, next_id)
        return [next_id], None
    if kind == 'contact':
        if any(not str(payload.get(key, '')).strip() for key in ('first_name', 'last_name', 'email')) or '@' not in str(payload.get('email', '')):
            raise error('Test local : prénom, nom et email requis.', 422)
        # A driver from an edition's transport (#641) is always a new contact, as EditionProviderAssignments::createDriver.
        driver = int(payload.get('driver_provider_id') or 0)
        if driver:
            if driver not in {row['id'] for row in state['EDITION_PROVIDERS']['transport']}:
                raise error('Choisissez un prestataire de transport.', 422)
            if 'prestataire' not in payload.get('contact_types', []):
                raise error('Conservez le type Prestataire pour ce chauffeur.', 422)
            if not str(payload.get('phone', '')).strip():
                raise error('Le téléphone du chauffeur est obligatoire.', 422)
        for person in ([] if driver else state['CONTACTS'].values()):
            if all(str(person[key]).strip().casefold() == str(payload[key]).strip().casefold() for key in ('first_name', 'last_name', 'email')):
                return [person['id']], _contact_row(person)
        person = deepcopy(next(iter(state['CONTACTS'].values())))
        number = re.sub(r'[\s()-]+', '', payload.get('phone', ''))
        if number and not re.fullmatch(r'\d{9,10}', number):
            raise error('Test local : téléphone invalide.', 422)
        person.update(id=next_id, first_name=payload['first_name'], last_name=payload['last_name'], email=payload['email'],
                      phone_national=number, phone_country_code=payload.get('country_code', '+212'),
                      phone=(payload.get('country_code', '+212') + number) if number else '', gender=payload.get('gender', ''), birthday=payload.get('birthday', ''),
                      contact_types=payload.get('contact_types', ['particulier']), status='new', status_label='Nouveau', lead_count=0, reward_points=0,
                      blacklist=False, blacklist_reason='', notes='', inside_notes='', address='', city='', zip_code='', cin='',
                      linked_user_id=0, user_email='', email_verified=False, marketing_consent=False, company='', position='', age=None)
        person['contact_phones'] = [{'id': f'phone-{next_id}', 'label': '', 'country_code': person['phone_country_code'], 'number': number, 'whatsapp': True}] if number else []
        person['contact_emails'] = [{'id': f'email-{next_id}', 'label': '', 'email': payload['email'], 'primary': True}]
        state['CONTACTS'][next_id] = person
        state['REVISIONS'][next_id] = 1
        if driver:
            state['PROVIDER_DRIVERS'].setdefault(driver, []).append({'contact_id': next_id, 'name': payload['first_name'] + ' ' + payload['last_name']})
        return [next_id], _contact_row(person)
    if kind == 'destination':
        title = str(payload.get('title', '')).strip()
        if not title:
            raise error('Test local : titre requis.', 422)
        row = deepcopy(next(iter(state['DESTINATIONS'].values())))
        row.update(id=next_id, name=title, shortTitle=title, weekendTitle='', slug=f'test-created-{next_id}', status='draft',
                   price=None, duration=None, description='', shortDescription='', notes='', accommodation='', pension='', video='',
                   image=None, weekendImage=None, whatsappImage=None, categoryId=0, levelId=0)
        for key in ('departures', 'activities', 'highlights', 'included', 'excluded', 'checklist', 'goodToKnow', 'days', 'qna', 'tagIds', 'providers', 'editions'):
            row[key] = []
        state['DESTINATIONS'][next_id] = row
        state['REVISIONS'][next_id] = 1
        return [next_id], None
    if kind == 'lead':
        pipeline = payload.get('kind')
        multi = payload.get('mode') == 'multi'
        travelers = payload.get('travelers', [])
        ids = [int(row.get('contact_id') or 0) for row in travelers]
        if pipeline not in KINDS or (multi and pipeline not in ('group_trip', 'activity')) or not (2 <= len(ids) <= 35 if multi else len(ids) == 1) or len(set(ids)) != len(ids) or any(value not in state['CONTACTS'] for value in ids):
            raise error('Test local : voyageurs invalides.', 422)
        status = payload.get('status', 'new')
        if status not in state['STATUSES']:
            raise error('Test local : statut invalide.', 422)
        created = []
        for index, contact_id in enumerate(ids):
            person = state['CONTACTS'][contact_id]
            lead_id = next_id + index
            row = deepcopy(state['LEADS'][0])
            row.update(id=lead_id, contact_id=contact_id, item_type=pipeline, first_name=person['first_name'], last_name=person['last_name'],
                       email=person['email'], phone=person['phone'], gender=person['gender'], sex=person['gender'], age=person['age'],
                       short_title='', date='', date_key='', status=status, payment_status='unpaid', paid=False, post_status='publish',
                       departure='', single_status='not_requested', blacklist=False, blacklist_reason='', cancelation_reason='',
                       whatsapp_edition_id=0, manual_seat_block={'active': False, 'can_block': False, 'cycle': ''}, sales_note='',
                       reservation_date=date.today().strftime('%d/%m/%Y'), reservation_date_key=date.today().isoformat(),
                       family={'root_id': next_id, 'size': len(ids), 'root_available': True, 'primary_name': ''}, related_root_id=next_id,
                       _initialized_only=True)
            state['LEADS'].append(row)
            state['REVISIONS'][lead_id] = 1
            person['lead_count'] += 1
            created.append(lead_id)
        return created, None
    destination = int(payload.get('destination') or 0)
    if destination not in state['DESTINATIONS']:
        raise error('Test local : destination requise.', 422)
    price = str(payload.get('price', ''))
    places = str(payload.get('places', '0'))
    if not re.fullmatch(r'\d+(?:\.\d{1,2})?', price) or not places.isdigit():
        raise error('Test local : objectif et prix requis.', 422)
    if payload.get('mode') == 'multi':
        try:
            first, last = date.fromisoformat(payload.get('start_date', '')), date.fromisoformat(payload.get('end_date', ''))
        except ValueError:
            raise error('Test local : période invalide.', 422)
        if last < first or (last - first).days > 3653:
            raise error('Test local : période invalide.', 422)
        weekly = {(first + timedelta(days=offset)).isoformat() for offset in range(0, (last - first).days + 1, 7)}
        days = list(dict.fromkeys(payload.get('dates', [])))
        if not days or any(day not in weekly for day in days):
            raise error('Test local : dates invalides.', 422)
        existing = {row['date'] for row in state['EDITIONS'].values() if row['destination_id'] == destination and row['post_status'] != 'trash'}
        days = [day for day in days if day not in existing]
    else:
        try:
            days = [date.fromisoformat(payload.get('date', '')).isoformat()]
        except ValueError:
            raise error('Test local : date requise.', 422)
    if not days:
        raise error('Test local : ces départs existent déjà.', 422)
    created = []
    for index, day in enumerate(sorted(days)):
        record_id = next_id + index
        row = deepcopy(next(iter(state['EDITIONS'].values())))
        row.update(id=record_id, destination_id=destination, title=state['DESTINATIONS'][destination]['name'], short_title=state['DESTINATIONS'][destination]['shortTitle'],
                   start=day, date=day, end=(date.fromisoformat(day) + timedelta(days=2)).isoformat(), places=int(places), price=float(price), differentPrice=True,
                   available=int(places), available_insite=int(places), reservations=0, confirmed=0, newCount=0, notPaid=0, sale_status='unavailable', lifecycle_status='upcoming',
                   is_past=day < date.today().isoformat(), featured=False, post_status='publish', notes='', transports=[], hebergements=[], guides=[],
                   teamAssignments={role: [] for role in state['EDITION_ROLES']})
        state['EDITIONS'][record_id] = row
        state['REVISIONS'][record_id] = 1
        created.append(record_id)
    return created, None


def handle_creation(handler, params, state):
    if params.get('action') != 'triplan_next_creation':
        return False
    kind, operation = params.get('type'), params.get('operation')
    if kind not in creation_types():
        raise state['PreviewError']('Test local : création inconnue.', 403)
    if operation == 'config' and kind == 'provider':
        state['PROVIDER_FIXTURE'].seed(state)
        result = {'providerTypes': [{'value': value, 'label': label} for value, label in state['PROVIDER_FIXTURE'].TYPES],
                  'places': state['PROVIDER_FIXTURE']._choices(state)['places']}
    elif operation == 'config':
        labels = {'new': 'Non traité', 'pending': 'En cours', 'no_answer': 'Pas de réponse', 'confirmed': 'Confirmé',
                  'current_trip': 'Voyage en cours', 'past_trip': 'Voyage terminé', 'canceled': 'Annulé'}
        statuses = [{'value': value, 'label': labels[value]} for value in state['STATUSES']]
        result = {'kinds': [{'value': value, 'label': label, 'statuses': statuses, 'multi': value in ('group_trip', 'activity')} for value, label in KINDS.items()],
                  'contactTypes': [{'value': 'particulier', 'label': 'B2C'}, {'value': 'entreprise', 'label': 'B2B'}, {'value': 'prestataire', 'label': 'Prestataire'}], 'canCreateContact': True}
    elif operation == 'lookup':
        result = _lookup(kind, params, state)
    elif operation == 'create':
        if handler.command != 'POST':
            raise state['PreviewError']('Test local : POST requis.', 405)
        token = params.get('request_id', '')
        if not re.fullmatch(r'[A-Za-z0-9-]{20,80}', token):
            raise state['PreviewError']('Test local : identifiant de demande invalide.', 422)
        payload = json.loads(params.get('payload', '{}'))
        signature = hashlib.sha256(json.dumps([kind, payload], sort_keys=True).encode()).hexdigest()
        receipts = state.setdefault('NEXT_CREATION_RECEIPTS', {})
        if token in receipts:
            previous, result = receipts[token]
            if signature != previous:
                raise state['PreviewError']('Test local : demande déjà utilisée.', 409)
        else:
            ids, contact = _create(kind, payload, state)
            result = {'type': kind, 'id': ids[0], 'ids': ids, 'message': 'Test local — fiche créée.', 'url': f'/CRM/{kind}?id={ids[0]}'}
            if contact:
                result['contact'] = contact
            if kind == 'contact' and payload.get('driver_provider_id'):
                result['drivers'] = deepcopy(state['PROVIDER_DRIVERS'][int(payload['driver_provider_id'])])
            receipts[token] = signature, deepcopy(result)
    else:
        raise state['PreviewError']('Test local : opération inconnue.', 422)
    handler.send_json(result)
    return True
