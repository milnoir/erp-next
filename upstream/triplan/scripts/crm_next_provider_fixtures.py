"""In-memory provider directory fixtures (#645) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow CrmNextProviders::listing(), ::read(), ::save() and ::create(); the real server builds them from Models\\Prestataire
and writes through PrestataireWorkspace.
"""
import hashlib
import json
import re
from copy import deepcopy

# Models\Prestataire::types() labels.
TYPES = [('hebergement', 'Hébergement'), ('transport', 'Transport'), ('activite', 'Activités'), ('restaurant', 'Restauration'), ('guide', 'Guides')]
LABELS = dict(TYPES)
COMPANY = {'enabled': False, 'legalName': '', 'ice': '', 'address': '', 'rib': '', 'bank': '', 'rc': '', 'taxId': '', 'cnss': ''}
PRICING = {'type': 'fixed', 'perPerson': False, 'fixed': None, 'default': None, 'approximate': None, 'maxCapacity': None,
           'capacities': [], 'conditions': [], 'products': [], 'capacityPrices': []}


def _record(record_id, name, kind, **extra):
    row = {'id': record_id, 'name': name, 'type': kind, 'status': 'publish', 'active': True, 'city': 'Test — Marrakech',
           'email': f'prestataire-{record_id}@example.test', 'phone': '+212 600 000 ' + str(record_id)[-3:], 'invoice': False, 'notes': '',
           'score': {'value': None, 'editions': 0, 'responses': 0}, 'commentsCount': 0, 'contacts': [], 'convention': '', 'files': [],
           'applicability': {'mode': 'all', 'targets': [], 'exclusions': []}, 'pricing': deepcopy(PRICING), 'company': deepcopy(COMPANY)}
    for key, value in extra.items():
        row[key] = {**row[key], **value} if key in ('pricing', 'company') else value
    return row


def _product(target, name, group):
    return {'id': target, 'name': name, 'group': group}


# PrestataireApplicability::catalog(): the products a provider can apply to.
CATALOG = [_product('destination:10', 'Test — Agafay', 'Destinations'), _product('destination:11', 'Test — Merzouga', 'Destinations'),
           _product('destination:12', 'Test — Essaouira', 'Destinations'), _product('activity:4001', 'Test — Parapente', 'Activités'),
           _product('teambuilding', 'Team building', 'Autre')]
TARGET = re.compile(r'^(?:teambuilding|(?:destination|activity):[1-9][0-9]*)$')
AMOUNT = re.compile(r'^\d{1,9}(?:\.\d{1,2})?$')


def _known(target):
    return next((dict(row) for row in CATALOG if row['id'] == target), _product(target, f'Produit indisponible ({target})', 'Produits archivés'))


def _raw_amount(value):
    # PrestatairePricing::amount(): '' when unset, no trailing zeros for whole amounts, two decimals otherwise.
    if value is None or value == '':
        return ''
    value = float(value)
    return str(int(value)) if value.is_integer() else f'{value:.2f}'


def _edit(item):
    """The stored rules and prices as CrmNextProviders::read() hands them to the classic editors."""
    rules, pricing = item['applicability'], item['pricing']
    return {'applicability': {'mode': rules['mode'], 'targets': [row['id'] for row in rules['targets']], 'exclusions': [row['id'] for row in rules['exclusions']]},
            'pricing': {'type': pricing['type'], 'perPerson': pricing['perPerson'], 'fixed': _raw_amount(pricing['fixed']), 'default': _raw_amount(pricing['default']),
                        'approximate': _raw_amount(pricing['approximate']), 'maxCapacity': '' if pricing['maxCapacity'] in (None, '') else int(pricing['maxCapacity']),
                        'capacities': list(pricing['capacities']), 'conditions': [{'condition': row['condition'], 'price': _raw_amount(row['price'])} for row in pricing['conditions']],
                        'products': {row['id']: _raw_amount(row['price']) for row in pricing['products']},
                        'capacityPrices': {row['id']: {str(cell['capacity']): _raw_amount(cell['price']) for cell in row['prices']} for row in pricing['capacityPrices']},
                        'destinationDefaults': {}}}


def seed(state):
    if 'PROVIDER_RECORDS' in state:
        return
    agafay, sahara = _product('destination:10', 'Test — Agafay', 'Destinations'), _product('destination:11', 'Test — Merzouga', 'Destinations')
    parapente = _product('activity:4001', 'Test — Parapente', 'Activités')
    records = {
        8101: _record(8101, 'Test — Atlas Transport', 'transport', city='Test — Marrakech', invoice=True, commentsCount=2,
                      score={'value': 8.4, 'editions': 5, 'responses': 31},
                      contacts=[{'id': 3201, 'role': 'Chauffeur', 'name': 'Test — Hassan Chauffeur', 'email': 'contact-3201@example.test', 'phone': '+212600003201',
                                 'driverScore': {'value': 9.1, 'editions': 4, 'responses': 22}}],
                      convention='<p>Test — Paiement à 30 jours. <strong>Annulation gratuite</strong> jusqu’à J-7.</p>',
                      files=[{'id': 9101, 'name': 'Test — Convention 2027.pdf', 'size': 248000, 'url': '/wp-admin/admin-post.php?action=triplan_prestataire_file&id=9101'}],
                      applicability={'mode': 'selected', 'targets': [agafay, sahara, parapente], 'exclusions': []},
                      pricing={'type': 'product', 'capacities': [17, 20, 30],
                               'capacityPrices': [{**agafay, 'prices': [{'capacity': 17, 'price': 5100.0}, {'capacity': 20, 'price': 5600.0}, {'capacity': 30, 'price': None}]},
                                                  {**sahara, 'prices': [{'capacity': 30, 'price': 9800.0}]}]},
                      company={'enabled': True, 'legalName': 'Test Atlas Transport SARL', 'ice': '000000000000001', 'address': 'Test — 12 rue fictive\nMarrakech',
                               'rib': '000 000 0000000000000000 00', 'bank': 'Test Banque', 'rc': '12345', 'taxId': '67890', 'cnss': '1112223'}),
        8102: _record(8102, 'Test — Riad Agafay', 'hebergement', city='Test — Agafay', notes='<p>Test — Ancienne note : préférer les chambres du patio.</p>',
                      applicability={'mode': 'all', 'targets': [], 'exclusions': [parapente]},
                      pricing={'type': 'conditional', 'perPerson': True, 'default': 450.0, 'approximate': 500.0, 'maxCapacity': 40,
                               'conditions': [{'condition': 'Test — Week-end et jours fériés', 'price': 520.0}, {'condition': 'Test — Groupe de plus de 30 personnes', 'price': 0.0}]}),
        8103: _record(8103, 'Test — Guide Toubkal', 'guide', city='Test — Imlil', active=False,
                      contacts=[{'id': 3202, 'role': 'Guide', 'name': 'Test — Nadia Guide', 'email': 'contact-3202@example.test', 'phone': '+212600003202',
                                 'driverScore': {'value': None, 'editions': 0, 'responses': 0}}],
                      applicability={'mode': 'selected', 'targets': [], 'exclusions': []}, pricing={'type': 'fixed', 'fixed': 900.0}),
        8104: _record(8104, 'Test — Table du Souk', 'restaurant', city='Test — Fès', email='', phone='',
                      pricing={'type': 'product', 'perPerson': True, 'products': [{**agafay, 'price': 180.0}, {**_product('destination:99', 'Produit indisponible (destination:99)', 'Destinations'), 'price': None}]}),
        8105: _record(8105, 'Test — Quad Évasion', 'activite', city='Test — Agafay', invoice=True, commentsCount=1, score={'value': 6.5, 'editions': 1, 'responses': 4}),
    }
    for record_id in records:
        if record_id in state['REVISIONS']:
            raise RuntimeError('Test local : identifiant de prestataire déjà utilisé.')
        state['REVISIONS'][record_id] = 1
    state['PROVIDER_RECORDS'] = records
    # Room map of the riad (#1164): two buildings, floors and a room at the top level, as RoomMap::read() returns them.
    nodes = [(8500, 0, 'group', 'Test — Bâtiment Patio', 'Test — Accès par la cour, clé à la réception.', 0),
             (8501, 8500, 'group', 'Test — Rez-de-chaussée', '', 0)]
    nodes += [(8502 + index, 8501, 'room', f'Test — Chambre {index + 1}', 'Test — Accessible en fauteuil.' if index == 0 else '', places)
              for index, places in enumerate([2, 2, 3, 4])]
    nodes += [(8506, 8500, 'group', 'Test — Étage 1', '', 0)]
    nodes += [(8507 + index, 8506, 'room', f'Test — Chambre {101 + index}', '', places) for index, places in enumerate([2, 2, 2])]
    nodes += [(8510, 0, 'group', 'Test — Bivouac', '', 0), (8511, 8510, 'room', 'Test — Tente berbère 1', '', 6), (8512, 8510, 'room', 'Test — Tente berbère 2', '', 6),
              (8513, 0, 'room', 'Test — Suite familiale', 'Test — Deux lits doubles et un lit d’appoint.', 5)]
    state['ROOM_NODES'] = {8102: [{'id': node[0], 'parent': node[1], 'kind': node[2], 'title': node[3], 'description': node[4], 'places': node[5], 'comments': 0} for node in nodes]}
    state['ROOM_NEXT_ID'] = 8600
    # Rooms are comment objects of the preview's shared thread store.
    for node in nodes:
        state['REVISIONS'].setdefault(node[0], 1)


def _rooms(state, record_id):
    nodes = deepcopy(state['ROOM_NODES'].get(record_id, []))
    shape = [[node['id'], node['parent'], node['kind'], node['title'], node['description'], node['places']] for node in nodes]
    rooms = [node for node in nodes if node['kind'] == 'room']
    return {'version': hashlib.sha256(json.dumps(shape, ensure_ascii=False).encode()).hexdigest(), 'nodes': nodes,
            'rooms': len(rooms), 'places': sum(node['places'] for node in rooms)}


def _save_rooms(state, record_id, value):
    """RoomMap::save(): the whole tree, parents first, under its own version; new nodes get ids."""
    error = state['PreviewError']
    if not isinstance(value, dict) or not isinstance(value.get('nodes'), list) or not isinstance(value.get('version'), str):
        raise error('Plan des chambres invalide.', 422)
    if value['version'] != _rooms(state, record_id)['version']:
        raise error('Le plan des chambres a été modifié. Relisez-le avant d’enregistrer.', 409)
    if len(value['nodes']) > 600:
        raise error('Un plan compte au plus 600 groupes et chambres.', 422)
    known = {str(node['id']): node for node in state['ROOM_NODES'].get(record_id, [])}
    ids, depth, saved = {'0': 0}, {'0': 0}, []
    for raw in value['nodes']:
        key = str(raw.get('id', '')) if isinstance(raw, dict) else ''
        parent = str(raw.get('parent', '0')) if isinstance(raw, dict) else ''
        if key in ids or parent not in ids or not (key in known or re.fullmatch(r'new-[a-z0-9]{1,24}', key)):
            raise error('Plan des chambres invalide.', 422)
        if parent != '0' and next(node for node in saved if node['id'] == ids[parent])['kind'] != 'group':
            raise error('Une chambre ne peut pas en contenir une autre.', 422)
        if depth[parent] >= 6:
            raise error('Un plan compte au plus 6 niveaux.', 422)
        title, kind = ' '.join(str(raw.get('title', '')).split()), raw.get('kind')
        if kind not in ('group', 'room') or not title or len(title) > 80:
            raise error('Donnez à chaque groupe et chaque chambre un nom de 1 à 80 caractères.', 422)
        places = raw.get('places') if kind == 'room' else 0
        if kind == 'room' and (not isinstance(places, int) or isinstance(places, bool) or not 1 <= places <= 50):
            raise error('Une chambre compte de 1 à 50 places.', 422)
        if key not in known:
            state['ROOM_NEXT_ID'] += 1
            state['REVISIONS'].setdefault(state['ROOM_NEXT_ID'], 1)
        ids[key] = known[key]['id'] if key in known else state['ROOM_NEXT_ID']
        depth[key] = depth[parent] + 1
        saved.append({'id': ids[key], 'parent': ids[parent], 'kind': kind, 'title': title, 'description': str(raw.get('description', '')).strip()[:1000],
                      'places': places, 'comments': known[key]['comments'] if key in known else 0})
    state['ROOM_NODES'][record_id] = saved


def _plain(html):
    import re
    return ' '.join(re.sub(r'<[^>]+>', ' ', html or '').split())


def _choices(state):
    records = state['PROVIDER_RECORDS'].values()
    return {'types': [{'value': value, 'label': label} for value, label in TYPES],
            'places': sorted({item['city'] for item in records if item['city']}),
            'roles': sorted({contact['role'] for item in records for contact in item['contacts'] if contact['role']})}


def row(state, record_id):
    records = state['PROVIDER_RECORDS']
    if record_id not in records or records[record_id]['status'] != 'publish':
        raise state['PreviewError']('Prestataire introuvable.', 404)
    item = deepcopy(records[record_id])
    item['typeLabel'] = LABELS.get(item['type'], 'Type à préciser')
    item['edit'] = _edit(item)
    if item['type'] == 'hebergement':
        item['rooms'] = _rooms(state, record_id)
    item.update({'canManage': True, 'canEdit': True, 'canTrash': True, 'choices': _choices(state),
                 'version': f'test-provider-{record_id}-{state["REVISIONS"][record_id]}', 'revisions': {str(record_id): state['REVISIONS'][record_id]}})
    return item


def collection(state):
    rows = []
    for record_id in sorted(state['PROVIDER_RECORDS'], key=lambda key: state['PROVIDER_RECORDS'][key]['name']):
        item = state['PROVIDER_RECORDS'][record_id]
        if item['status'] != 'publish':
            continue
        rows.append({'id': record_id, 'name': item['name'], 'type': item['type'], 'type_label': LABELS.get(item['type'], 'Type à préciser'),
                     'city': item['city'], 'phone': item['phone'], 'email': item['email'], 'invoice': item['invoice'],
                     'convention_text': _plain(item['convention'])[:300], 'files': [file['name'] for file in item['files']],
                     'contacts': [{'id': contact['id'], 'name': contact['name']} for contact in item['contacts']],
                     'comments_count': item['commentsCount'], 'score': item['score']['value'], 'active': item['active'], 'can_edit': True, 'readable': True})
    return {'rows': rows, 'total': len(rows), 'types': [{'value': value, 'label': label} for value, label in TYPES]}


SECTIONS = {'identity': {'name', 'type', 'city', 'phone', 'email'}, 'applicability': {'applicability'}, 'pricing': {'pricing', 'company', 'invoice'},
            'convention': {'convention', 'file_ids'}, 'contacts': {'contacts'}, 'rooms': {'rooms'}}


def _amount(state, value):
    value = str(value if value is not None else '').replace(',', '.').strip()
    if value == '':
        return None
    if not AMOUNT.match(value):
        raise state['PreviewError']('Saisissez un montant positif ou nul, avec deux décimales maximum.', 422)
    return float(value)


def _capacity(state, value):
    if isinstance(value, bool) or not re.fullmatch(r'[1-9][0-9]{0,5}', str(value)):
        raise state['PreviewError']('La capacité doit être un nombre entier entre 1 et 999 999.', 422)
    return int(value)


def _rules(state, value):
    """PrestataireApplicability::normalize, stored in the display shape of the fixture."""
    if not isinstance(value, dict) or value.get('mode') not in ('all', 'selected'):
        raise state['PreviewError']('Applicabilité invalide.', 422)
    result = {'mode': value['mode']}
    for key in ('targets', 'exclusions'):
        items = value.get(key) or []
        if not isinstance(items, list) or any(not isinstance(item, str) or not TARGET.match(item) for item in items):
            raise state['PreviewError']('Produit invalide.', 422)
        result[key] = [_known(item) for item in sorted(set(items))]
    return result


def _pricing(state, value, current):
    """PrestatairePricing::normalize: destination defaults stay server-side, an absent maximum capacity is kept."""
    error = state['PreviewError']
    if not isinstance(value, dict) or value.get('type') not in ('fixed', 'product', 'conditional'):
        raise error('Choisissez une formule de prix.', 422)
    if not isinstance(value.get('perPerson', False), bool):
        raise error('Unité de prix invalide.', 422)
    maximum = value['maxCapacity'] if 'maxCapacity' in value else current['maxCapacity']
    result = {'type': value['type'], 'perPerson': value.get('perPerson', False), 'fixed': _amount(state, value.get('fixed')), 'default': _amount(state, value.get('default')),
              'approximate': _amount(state, value.get('approximate')), 'maxCapacity': None if maximum in (None, '') else _capacity(state, maximum),
              'capacities': sorted({_capacity(state, item) for item in value.get('capacities') or []}), 'conditions': [], 'products': [], 'capacityPrices': []}
    for target, amount in sorted((value.get('products') or {}).items()):
        if not TARGET.match(target):
            raise error('Produit tarifaire invalide.', 422)
        result['products'].append({**_known(target), 'price': _amount(state, amount)})
    for target, prices in sorted((value.get('capacityPrices') or {}).items()):
        if not target.startswith('destination:') or not TARGET.match(target) or not isinstance(prices, dict):
            raise error('Tarifs par capacité invalides.', 422)
        cells = sorted(({'capacity': _capacity(state, capacity), 'price': _amount(state, price)} for capacity, price in prices.items()), key=lambda cell: cell['capacity'])
        result['capacityPrices'].append({**_known(target), 'prices': cells})
    for row in value.get('conditions') or []:
        condition, price = str(row.get('condition', '')).strip(), _amount(state, row.get('price'))
        if not condition or price is None:
            if result['type'] != 'conditional':
                continue
            raise error('Renseignez la condition et son prix, ou retirez la ligne.', 422)
        result['conditions'].append({'condition': condition, 'price': price})
    return result


def _company(state, value):
    if not isinstance(value, dict) or not isinstance(value.get('enabled', False), bool):
        raise state['PreviewError']('Coordonnées entreprise invalides.', 422)
    result = {'enabled': value.get('enabled', False)}
    for key in ('legalName', 'ice', 'address', 'rib', 'bank', 'rc', 'taxId', 'cnss'):
        text = value.get(key, '')
        if not isinstance(text, str) or len(text) > (1000 if key == 'address' else 200):
            raise state['PreviewError']('Coordonnée entreprise trop longue.', 422)
        result[key] = text.strip()
    return result


def _contact(state, contact_id):
    person = state['CONTACTS'].get(contact_id)
    if not person:
        raise state['PreviewError']('Un contact lié est indisponible. Retirez-le ou sélectionnez un autre contact.', 422)
    name = ' '.join(part for part in (person.get('first_name', ''), person.get('last_name', '')) if part)
    return {'id': contact_id, 'name': name, 'email': person.get('email', ''), 'phone': person.get('phone', ''),
            'driverScore': {'value': None, 'editions': 0, 'responses': 0}}


def _identity(state, item, values):
    """PrestataireWorkspace::validate for the identity fields, plus the CRM Next phone rule."""
    error = state['PreviewError']
    name = ' '.join(str(values.get('name', item['name'])).split())
    if not name or len(name) > 200:
        raise error('Le nom du prestataire est obligatoire (200 caractères maximum).', 422)
    kind = str(values.get('type', item['type']))
    if kind not in LABELS and kind != item['type']:
        raise error('Choisissez un type de prestation.', 422)
    city = ' '.join(str(values.get('city', item['city'])).split())
    if len(city) > 150:
        raise error('Le lieu est limité à 150 caractères.', 422)
    city = next((place for place in _choices(state)['places'] if place.lower() == city.lower()), city)
    email = str(values.get('email', item['email'])).strip()
    if email and not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        raise error('Saisissez une adresse e-mail valide.', 422)
    phone = str(values.get('phone', item['phone'])).strip()
    if phone and phone != item['phone'] and not re.fullmatch(r'\+[1-9]\d{6,14}', phone):
        raise error('Saisissez le numéro avec son indicatif (7 à 15 chiffres).', 422)
    return {'name': name, 'type': kind, 'city': city, 'email': email, 'phone': phone}


def create(state, payload, record_id):
    """CrmNextProviders::create: the classic required fields, then a dossier with the default rules and prices."""
    seed(state)
    values = {key: str(payload.get(key, '')) for key in ('name', 'type', 'city')}
    if values['type'] not in LABELS:
        raise state['PreviewError']('Choisissez un type de prestation.', 422)
    blank = _record(record_id, '', values['type'], city='', email='', phone='')
    blank.update(_identity(state, blank, values))
    state['PROVIDER_RECORDS'][record_id] = blank
    state['REVISIONS'][record_id] = 1
    return record_id


def _save(handler, params, state):
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    record_id = int(params.get('id') or 0)
    item = state['PROVIDER_RECORDS'].get(record_id)
    if not item or item['status'] != 'publish':
        raise error('Prestataire introuvable.', 404)
    section, files = params.get('section', ''), params.get('__files') or []
    try:
        patch = json.loads(params.get('patch', ''))
    except ValueError:
        patch = None
    if not isinstance(patch, dict):
        raise error('Modification incomplète.', 422)
    if section not in SECTIONS:
        raise error('Section inconnue.', 422)
    if not patch and not files:
        raise error('Aucune modification à enregistrer.', 422)
    if files and section != 'convention':
        raise error('Les pièces jointes se déposent dans la convention.', 422)
    if set(patch) - SECTIONS[section]:
        raise error('Modification hors de cette section.', 422)
    state['verify_claims'](params, [record_id])
    # The room map has its own version, as on the server.
    if section != 'rooms' and params.get('version') != row(state, record_id)['version']:
        raise error('La fiche a été modifiée. Rechargez la dernière version avant d’enregistrer.', 409)
    if section == 'rooms':
        if item['type'] != 'hebergement':
            raise error('Seul un hébergement a un plan des chambres.', 422)
        _save_rooms(state, record_id, patch['rooms'])
    elif section == 'identity':
        item.update(_identity(state, item, patch))
    elif section == 'applicability':
        item['applicability'] = _rules(state, patch['applicability'])
    elif section == 'pricing':
        if 'invoice' in patch and not isinstance(patch['invoice'], bool):
            raise error('Valeur invalide.', 422)
        pricing = _pricing(state, patch['pricing'], item['pricing']) if 'pricing' in patch else item['pricing']
        company = _company(state, patch['company']) if 'company' in patch else item['company']
        item.update({'pricing': pricing, 'company': company, 'invoice': patch.get('invoice', item['invoice'])})
    elif section == 'convention':
        kept = item['files']
        if 'file_ids' in patch:
            ids = patch['file_ids']
            if not isinstance(ids, list) or set(ids) - {file['id'] for file in kept}:
                raise error('Pièce jointe étrangère à cette convention.', 422)
            kept = [file for file in kept if file['id'] in ids]
        if len(kept) + len(files) > 10 or any(not file['size'] or file['size'] > 10485760 for file in files):
            raise error('Une convention peut contenir au maximum 10 fichiers.', 422)
        next_id = max([file['id'] for item_ in state['PROVIDER_RECORDS'].values() for file in item_['files']] + [9100]) + 1
        added = [{'id': next_id + index, 'name': file['name'], 'size': file['size'], 'url': '/wp-admin/admin-post.php?action=triplan_prestataire_file&id=' + str(next_id + index)} for index, file in enumerate(files)]
        item['files'] = kept + added
        if 'convention' in patch:
            item['convention'] = str(patch['convention'])
    else:
        links = patch['contacts']
        if not isinstance(links, list) or len(links) > 100:
            raise error('Liste de contacts invalide.', 422)
        contacts, seen, known = [], set(), {contact['id']: contact for contact in item['contacts']}
        for link in links:
            contact_id, role = int(link.get('contact_id') or 0), ' '.join(str(link.get('title', '')).split())
            if contact_id in seen:
                raise error('Un contact ne peut être lié qu’une seule fois.', 422)
            if not role or len(role) > 150:
                raise error('Précisez le rôle de chaque contact (150 caractères maximum).', 422)
            seen.add(contact_id)
            contacts.append({**(known.get(contact_id) or _contact(state, contact_id)), 'role': role})
        item['contacts'] = contacts
    revisions = state['touch']([record_id])
    handler.send_json({'provider': row(state, record_id)}, revisions=revisions)


def _search(state, term):
    term = ' '.join(term.lower().split())
    if len(term) < 2:
        return []
    rows = []
    for contact_id, person in state['CONTACTS'].items():
        haystack = ' '.join(str(person.get(key, '')) for key in ('first_name', 'last_name', 'email', 'phone')).lower()
        if term in haystack:
            contact = _contact(state, contact_id)
            rows.append({'contact_id': contact_id, 'name': contact['name'], 'email': contact['email'], 'phone': contact['phone']})
    return rows[:20]


def handle(handler, params, state):
    action = params.get('action')
    if action not in {'triplan_next_provider_collection', 'triplan_next_provider', 'delete_prestataire', 'prestataire_search_contacts', 'triplan_prestataire_comments', 'triplan_prestataire_applicability', 'triplan_room_comments'}:
        return False
    seed(state)
    # The linked contacts are the synthetic prestataire contacts (3201, 3202): they open as contact records.
    state['CONTACTS_FIXTURE'].seed(state)
    error = state['PreviewError']
    if action == 'triplan_next_provider_collection':
        if params.get('operation', 'list') != 'list':
            raise error('Action inconnue.', 422)
        handler.send_json(collection(state))
        return True
    if action == 'triplan_next_provider':
        operation = params.get('operation', 'read')
        if operation == 'save':
            _save(handler, params, state)
            return True
        if operation != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json({'provider': row(state, int(params.get('id') or 0))})
        return True
    if action == 'triplan_prestataire_applicability':
        if params.get('operation', 'catalog') != 'catalog':
            raise error('Modification invalide.', 400)
        handler.send_json({'rows': deepcopy(CATALOG)})
        return True
    if action == 'prestataire_search_contacts':
        handler.send_json({'contacts': _search(state, params.get('q', ''))})
        return True
    if action == 'triplan_room_comments':
        # One group or room of a room map (#1164), over the preview's shared comment store.
        room_id = int(params.get('object_id') or 0)
        if not any(node['id'] == room_id for nodes in state['ROOM_NODES'].values() for node in nodes):
            raise error('Cette chambre est indisponible.', 404)
        handler.api({**params, 'action': 'triplan_contact_comments', 'object_id': str(room_id)})
        return True
    if action == 'triplan_prestataire_comments':
        # The classic thread contract (id, text) over the preview's shared comment store.
        record_id = int(params.get('id') or 0)
        row(state, record_id)
        handler.api({**params, 'action': 'triplan_contact_comments', 'object_id': str(record_id), 'html': params.get('text', '')})
        return True
    # delete_prestataire: the classic trash, guarded by the record lease as on the server.
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    record_id = int(params.get('id') or 0)
    item = state['PROVIDER_RECORDS'].get(record_id)
    if not item or item['status'] != 'publish':
        raise error('Prestataire introuvable', 404)
    state['verify_claims'](params, [record_id])
    item['status'] = 'trash'
    handler.send_json({'message': 'Prestataire placé dans la corbeille.', 'id': record_id}, revisions=state['touch']([record_id]))
    return True
