"""Synthetic contacts for the contacts module's own « Contacts » page and record (#1117, ERP Next phase 6).

Shapes follow CrmNextContacts (operations config, list, counts, read, save, create, trash and restore of
crm_next_contacts); the real server checks every write. Writes run under the preview's record presence (claims and
revisions). In-memory only: no account, message or WordPress write.
"""
from copy import deepcopy
from datetime import date, timedelta
import hashlib
import json
import re


def t(text, values=None, context=''):
    """CrmNextLocale::t(): the preview swaps in the served language (#1047); alone, the French source text."""
    return re.sub(r'\{(\w+)\}', lambda match: str(values[match[1]]) if match[1] in values else match[0], text) if values else text


FIRST_ID = 970001
# Defaults another application replaces with its own statuses (hook contacts.statuses).
STATUSES = [('new', 'Nouveau', '#586a78'), ('active', 'Actif', '#17613d'), ('inactive', 'Inactif', '#80500d')]
FIELDS = ('first_name', 'last_name', 'gender', 'birthday', 'city', 'address', 'notes', 'status')
LIMITS = {'first_name': 80, 'last_name': 80, 'city': 80, 'address': 200, 'notes': 5000}
# (first name, last name, gender, birthday, city, status, e-mail, phone, notes, trashed)
PEOPLE = [('Amina', 'Exemple', 'F', '1988-04-12', 'Lyon', 'active', 'amina@example.test', '612345678', 'Préfère être appelée le matin.', False),
          ('Youssef', 'Exemple', 'M', '', 'Casablanca', 'new', 'youssef@example.test', '', '', False),
          ('Claire', 'Démo', 'F', '1992-09-30', 'Paris', 'active', '', '698765432', '', False),
          ('Karim', 'Test', 'M', '1979-01-05', 'Marseille', 'inactive', 'karim@example.test', '', 'Ancien client.', False),
          ('Sofia', 'Fictive', '', '', '', 'new', 'sofia@example.test', '611112222', '', False),
          ('Nadia', 'Exemple', 'F', '', 'Rabat', 'active', 'nadia@example.test', '', '', False),
          ('Hugo', 'Démo', 'M', '', 'Nantes', 'new', '', '', '', True)]
IDS = list(range(FIRST_ID, FIRST_ID + len(PEOPLE)))


def catalogue():
    """The sample contacts another module can link to, (id, name); the trashed ones left out."""
    return [(identifier, person[0] + ' ' + person[1]) for identifier, person in zip(IDS, PEOPLE) if not person[-1]]


def statuses():
    return [{'value': value, 'label': t(label), 'color': color} for value, label, color in STATUSES]


def label(status):
    return next((row['label'] for row in statuses() if row['value'] == status), status)


def seed_contacts(stores):
    if 'CONTACTS_MODULE' in stores:
        return
    contacts = {}
    for index, (first, last, gender, birthday, city, status, email, phone, notes, trashed) in enumerate(PEOPLE):
        identifier = FIRST_ID + index
        contacts[identifier] = {'id': identifier, 'first_name': first, 'last_name': last, 'gender': gender, 'birthday': birthday, 'city': city,
                                'address': '', 'notes': notes, 'status': status, 'trashed': trashed,
                                'created': (date.today() - timedelta(days=3 * index + 1)).isoformat(),
                                'contact_phones': [{'id': 'phone-1', 'label': 'Mobile', 'country_code': '+33', 'number': phone, 'whatsapp': True}] if phone else [],
                                'contact_emails': [{'id': 'email-1', 'label': '', 'email': email, 'primary': True}] if email else []}
    stores['CONTACTS_MODULE'] = contacts
    stores['CONTACTS_MODULE_REQUESTS'] = {}
    stores['CONTACTS_MODULE_NEXT'] = {'value': FIRST_ID + 100}


def version(contact):
    """ContactChannels::version(): the channels as they were read."""
    body = {'phones': contact['contact_phones'], 'emails': contact['contact_emails']}
    return hashlib.sha256(json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')).hexdigest()


def selected(contact):
    phone = next((row for row in contact['contact_phones'] if row.get('whatsapp')), None)
    email = next((row for row in contact['contact_emails'] if row.get('primary')), None)
    return {'email': email['email'] if email else '', 'phone': phone['number'] if phone else '', 'country_code': phone['country_code'] if phone else '',
            'formatted_phone': phone['country_code'] + phone['number'] if phone else ''}


def name(contact):
    return (contact['first_name'] + ' ' + contact['last_name']).strip()


def row(contact):
    """CrmNextContacts::row()."""
    chosen = selected(contact)
    return {'id': contact['id'], 'full_name': name(contact), 'first_name': contact['first_name'], 'last_name': contact['last_name'],
            'status': contact['status'], 'status_label': label(contact['status']), 'phone': chosen['formatted_phone'], 'email': chosen['email'],
            'city': contact['city'], 'created': contact['created']}


def present(contact):
    """CrmNextContacts::present()."""
    chosen = selected(contact)
    result = {'id': contact['id'], **{field: contact[field] for field in FIELDS}}
    result.update({'status_label': label(contact['status']), 'trashed': contact['trashed'], 'created': contact['created'],
                   'email': chosen['email'], 'phone': chosen['phone'], 'country_code': chosen['country_code'],
                   'contact_phones': deepcopy(contact['contact_phones']), 'contact_emails': deepcopy(contact['contact_emails']),
                   'channels_version': version(contact)})
    return result


def values(value):
    """A column filter's values: a text (one per comma or line), {values: []}, {value} or a list."""
    if isinstance(value, dict):
        value = value.get('values', value.get('value', ''))
    items = value if isinstance(value, list) else re.split(r'[\n,]+', str(value or ''))
    return [str(item).strip() for item in items if str(item).strip()][:10]


def listing(params, stores):
    trash = params.get('trash') not in (None, '', '0')
    rows = [contact for contact in stores['CONTACTS_MODULE'].values() if contact['trashed'] == trash]
    total = len(rows)
    search = str(params.get('search', '')).strip().lower()
    if search:
        rows = [contact for contact in rows if search in ' '.join([name(contact), selected(contact)['email'], selected(contact)['formatted_phone'], contact['city']]).lower()]
    if params.get('status'):
        rows = [contact for contact in rows if contact['status'] == params['status']]
    try:
        filters = json.loads(params.get('filters') or '{}')
    except ValueError:
        filters = {}
    texts = {'full_name': name, 'email': lambda contact: selected(contact)['email'], 'phone': lambda contact: selected(contact)['formatted_phone'],
             'city': lambda contact: contact['city']}
    for column, value in (filters.items() if isinstance(filters, dict) else []):
        wanted = values(value)
        if not wanted:
            continue
        if column == 'status':
            rows = [contact for contact in rows if contact['status'] in wanted]
        elif column == 'id':
            rows = [contact for contact in rows if str(contact['id']) in wanted]
        elif column in texts:
            rows = [contact for contact in rows if any(text.lower() in texts[column](contact).lower() for text in wanted)]
    order, descending = params.get('order', ''), params.get('dir', '').lower() != 'asc'
    keys = {'id': lambda contact: contact['id'], 'full_name': lambda contact: name(contact).lower(), 'status': lambda contact: contact['status'],
            'city': lambda contact: contact['city'].lower()}
    rows.sort(key=keys.get(order, lambda contact: (contact['created'], contact['id'])), reverse=descending)
    start, length = max(0, int(params.get('start') or 0)), max(1, min(100, int(params.get('length') or 20)))
    return {'rows': [row(contact) for contact in rows[start:start + length]], 'total': total, 'filtered': len(rows)}


def counts(stores):
    live = [contact for contact in stores['CONTACTS_MODULE'].values() if not contact['trashed']]
    result = {'all': len(live), 'trash': sum(contact['trashed'] for contact in stores['CONTACTS_MODULE'].values())}
    result.update({value: sum(contact['status'] == value for contact in live) for value, _, _ in STATUSES})
    return {'counts': result}


def fields(patch, error):
    """CrmNextContacts::fields()."""
    result = {}
    for field in FIELDS:
        if field not in patch:
            continue
        if not isinstance(patch[field], str):
            raise error('Champ invalide.', 422)
        value = patch[field].strip()
        if field in LIMITS and len(value) > LIMITS[field]:
            raise error('Texte trop long : ' + str(LIMITS[field]) + ' caractères au plus.', 422)
        if field == 'first_name' and not value:
            raise error('Le prénom est obligatoire.', 422)
        if field == 'gender' and value not in ('', 'M', 'F'):
            raise error('Genre invalide.', 422)
        if field == 'birthday' and value:
            try:
                valid = date.fromisoformat(value).isoformat() == value and '1900-01-01' <= value <= date.today().isoformat()
            except ValueError:
                valid = False
            if not valid:
                raise error('Date de naissance invalide.', 422)
        if field == 'status' and value not in [status for status, _, _ in STATUSES]:
            raise error('Statut inconnu.', 422)
        result[field] = value
    return result


def channels(phones, emails, error):
    """ContactChannels::validate(), in short: listed rows, one selected per list, valid values."""
    if not isinstance(phones, list) or not isinstance(emails, list):
        raise error('Les listes de coordonnées sont incomplètes.', 422)
    for rows, flag in ((phones, 'whatsapp'), (emails, 'primary')):
        if rows and sum(bool(row.get(flag)) for row in rows if isinstance(row, dict)) != 1:
            raise error('Choisissez un seul numéro WhatsApp.' if flag == 'whatsapp' else 'Choisissez une seule adresse e-mail principale.', 422)
    clean_phones = []
    for row in phones:
        number = re.sub(r'[\s()-]+', '', str(row.get('number', '')))
        number = number[1:] if len(number) == 10 and number.startswith('0') else number
        if not re.fullmatch(r'\+[1-9]\d{0,3}', str(row.get('country_code', ''))) or not re.fullmatch(r'\d{9}', number):
            raise error('Saisissez un indicatif et un numéro de téléphone valides.', 422)
        clean_phones.append({'id': str(row.get('id', '')), 'label': str(row.get('label', '')).strip(), 'country_code': row['country_code'], 'number': number,
                             'whatsapp': bool(row.get('whatsapp'))})
    clean_emails = []
    for row in emails:
        email = str(row.get('email', '')).strip().lower()
        if not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
            raise error('Adresse e-mail invalide.', 422)
        clean_emails.append({'id': str(row.get('id', '')), 'label': str(row.get('label', '')).strip(), 'email': email, 'primary': bool(row.get('primary'))})
    return clean_phones, clean_emails


def contact_of(params, stores, error):
    contact = stores['CONTACTS_MODULE'].get(int(params.get('id') or 0))
    if not contact:
        raise error('Contact introuvable.', 404)
    return contact


def handle_contacts(params, stores):
    """(data, revisions): the payload the preview server wraps in the WordPress success envelope, and the revisions
    header of a read or a write."""
    seed_contacts(stores)
    error = stores.get('PreviewError', ValueError)
    operation = params.get('operation', 'config')
    if operation == 'config':
        return {'statuses': statuses(), 'canCreate': True}, None
    if operation == 'list':
        return listing(params, stores), None
    if operation == 'counts':
        return counts(stores), None
    if operation == 'read':
        contact = contact_of(params, stores, error)
        return {'contact': present(contact)}, {str(contact['id']): stores['REVISIONS'][contact['id']]}
    if operation == 'create':
        try:
            payload = json.loads(params.get('payload', ''))
        except ValueError:
            payload = None
        key = str(params.get('request_key', ''))
        if not isinstance(payload, dict) or not re.fullmatch(r'[A-Za-z0-9_-]{8,80}', key):
            raise error('Requête invalide.', 422)
        known = stores['CONTACTS_MODULE_REQUESTS'].get(key)
        if known:
            return {'id': known, 'contact': present(stores['CONTACTS_MODULE'][known])}, None
        values = fields({'first_name': str(payload.get('first_name', '')), 'last_name': str(payload.get('last_name', ''))}, error)
        phone, email = str(payload.get('phone', '')).strip(), str(payload.get('email', '')).strip()
        phones, emails = channels([{'id': 'phone-1', 'label': '', 'country_code': str(payload.get('country_code', '')), 'number': phone, 'whatsapp': True}] if phone else [],
                                  [{'id': 'email-1', 'label': '', 'email': email, 'primary': True}] if email else [], error)
        identifier = stores['CONTACTS_MODULE_NEXT']['value']
        stores['CONTACTS_MODULE_NEXT']['value'] += 1
        stores['CONTACTS_MODULE'][identifier] = {'id': identifier, **{field: '' for field in FIELDS}, **values, 'status': STATUSES[0][0], 'trashed': False,
                                                 'created': date.today().isoformat(), 'contact_phones': phones, 'contact_emails': emails}
        stores['CONTACTS_MODULE_REQUESTS'][key] = identifier
        stores['REVISIONS'][identifier] = 1
        return {'id': identifier, 'contact': present(stores['CONTACTS_MODULE'][identifier])}, None
    if operation in ('save', 'trash', 'restore'):
        contact = contact_of(params, stores, error)
        stores['verify_claims_or_free'](params, [contact['id']])
        if operation == 'save':
            if contact['trashed']:
                raise error('Ce contact est dans la corbeille. Restaurez-le pour le modifier.', 409)
            try:
                patch = json.loads(params.get('patch', ''))
            except ValueError:
                patch = None
            if not isinstance(patch, dict):
                raise error('Requête invalide.', 422)
            values = fields(patch, error)
            if 'contact_phones' in patch or 'contact_emails' in patch:
                if patch.get('channels_version') != version(contact):
                    raise error('Les coordonnées ont changé. Relisez le contact.', 409)
                contact['contact_phones'], contact['contact_emails'] = channels(patch.get('contact_phones'), patch.get('contact_emails'), error)
            contact.update(values)
        else:
            contact['trashed'] = operation == 'trash'
        return {'contact': present(contact)}, stores['touch']([contact['id']])
    raise error('Action inconnue.', 422)
