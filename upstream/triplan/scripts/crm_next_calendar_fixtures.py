"""Synthetic events for the calendar module's « Agenda » page (#1116, ERP Next phase 6).

Shapes follow CrmNextCalendar (operations config, range, event, save and delete of crm_next_calendar); the real server
validates every save. In-memory only: no account, message or WordPress write.
"""
from copy import deepcopy
from datetime import date, datetime, timedelta
import hashlib
import json
import re


def t(text, values=None, context=''):
    """CrmNextLocale::t(): the preview swaps in the served language (#1047); alone, the French source text."""
    return re.sub(r'\{(\w+)\}', lambda match: str(values[match[1]]) if match[1] in values else match[0], text) if values else text


USER = 999999  # The preview's signed-in user (TriplanNextConfig.user).
EVENTS = 'events'
COLOR = '#3960b0'
MAX_DAYS = 62
# Defaults another application replaces with configure('calendar', ...).
MEMBERS = [{'id': USER, 'name': 'Test Agent'}, {'id': 81001, 'name': 'Sara Exemple'}, {'id': 81002, 'name': 'Youssef Exemple'}]
CAN_MANAGE = False  # True: the user changes everyone's events (an administrator); False: only their own.
SOURCES = []  # Further sources after the events: {key, label, color, icon, items(start, after, filters) → [item]}.


def seed_events(stores):
    if 'CALENDAR_EVENTS' in stores:
        return
    today = date.today()

    def timed(days, clock, minutes):
        start = datetime.combine(today + timedelta(days=days), datetime.strptime(clock, '%H:%M').time())
        return start.strftime('%Y-%m-%dT%H:%M'), (start + timedelta(minutes=minutes)).strftime('%Y-%m-%dT%H:%M'), False

    def whole(days, length):
        return (today + timedelta(days=days)).isoformat(), (today + timedelta(days=days + length)).isoformat(), True

    rows = [('Réunion d’équipe', timed(0, '10:00', 60), 'Salle de réunion', 'Ordre du jour fictif.', [USER, 81001], USER),
            ('Point fournisseur', timed(2, '14:30', 45), '', '', [USER, 81002], 81002),
            ('Salon professionnel — démonstration', whole(6, 3), 'Casablanca', '', [81001], 81001),
            ('Formation produit', timed(13, '09:00', 180), 'En ligne', 'Support de démonstration.', [], USER),
            ('Inventaire', whole(-3, 1), '', '', [], USER)]
    stores['CALENDAR_EVENTS'] = {}
    for index, (title, (start, end, all_day), location, notes, attendees, author) in enumerate(rows):
        identifier = 960001 + index
        stores['CALENDAR_EVENTS'][identifier] = {'id': identifier, 'title': title, 'start': start, 'end': end, 'allDay': all_day,
                                                 'location': location, 'notes': notes, 'attendees': attendees, 'author': author}
    stores['CALENDAR_REQUESTS'] = {}
    stores['CALENDAR_NEXT'] = {'value': 960101}


def moment(value, all_day):
    """CalendarEvents::epoch(): « Y-m-d » for a whole day, « Y-m-dTH:i » otherwise; None when it is not one."""
    try:
        return datetime.strptime(str(value), '%Y-%m-%d' if all_day else '%Y-%m-%dT%H:%M')
    except ValueError:
        return None


def version(event):
    body = {key: event[key] for key in ('id', 'title', 'start', 'end', 'allDay', 'location', 'notes', 'attendees', 'author')}
    return hashlib.sha256(json.dumps(body, ensure_ascii=False, separators=(',', ':')).encode('utf-8')).hexdigest()


def can_edit(event):
    return CAN_MANAGE or event['author'] == USER


def name(identifier):
    return next((member['name'] for member in MEMBERS if member['id'] == identifier), '#' + str(identifier))


def present(event):
    person = lambda identifier: {'id': identifier, 'name': name(identifier)}
    return {'id': event['id'], 'title': event['title'], 'start': event['start'], 'end': event['end'], 'allDay': event['allDay'],
            'location': event['location'], 'notes': event['notes'], 'attendees': [person(value) for value in event['attendees']],
            'author': person(event['author']), 'canEdit': can_edit(event), 'version': version(event)}


def sources():
    return [{'key': EVENTS, 'label': 'Événements', 'color': COLOR, 'icon': 'calendar-day'}] + [source for source in SOURCES if source.get('key') != EVENTS]


def config():
    return {'sources': [{'key': source['key'], 'label': t(source['label']), 'color': source.get('color') or COLOR, 'icon': source.get('icon') or 'calendar'}
                        for source in sources()],
            'members': deepcopy(MEMBERS), 'userId': USER, 'today': date.today().isoformat()}


def item(source, row):
    """CrmNextCalendar::item(): a source's row as the page draws it."""
    all_day = bool(row.get('allDay'))
    start, end = str(row.get('start', '')), str(row.get('end', '') or '')
    if not str(row.get('title', '')).strip() or moment(start, all_day) is None:
        return None
    if end and (moment(end, all_day) is None or moment(end, all_day) <= moment(start, all_day)):
        end = ''
    url = str(row.get('url', ''))
    return {'id': f'{source}:{row["id"]}', 'source': source, 'event': 0, 'title': str(row['title']).strip(), 'start': start, 'end': end,
            'allDay': all_day, 'url': url if re.fullmatch(r'[a-z0-9][a-z0-9-]*(?:\?[^\s#<>"]*)?', url, re.I) else '',
            'color': row['color'] if re.fullmatch(r'#[0-9a-f]{6}', str(row.get('color', '')), re.I) else '',
            'details': [[str(label), str(value)] for label, value in list(row.get('details', []))[:8] if str(value) != ''], 'editable': False}


def read_range(params, stores, error):
    first, last = moment(params.get('start'), True), moment(params.get('end'), True)
    if first is None or last is None or last < first:
        raise error('Période invalide.', 422)
    after = last + timedelta(days=1)
    if after - first > timedelta(days=MAX_DAYS):
        raise error('Période trop longue.', 422)
    mine = params.get('scope') == 'mine'
    keys = [key for key in str(params.get('sources', '')).split(',') if key]
    items = []
    for source in sources():
        if keys and source['key'] not in keys:
            continue
        if source['key'] == EVENTS:
            for event in stores['CALENDAR_EVENTS'].values():
                if moment(event['start'], event['allDay']) < after and moment(event['end'], event['allDay']) > first and \
                        (not mine or event['author'] == USER or USER in event['attendees']):
                    items.append({'id': f'{EVENTS}:{event["id"]}', 'source': EVENTS, 'event': event['id'], 'title': event['title'],
                                  'start': event['start'], 'end': event['end'], 'allDay': event['allDay'], 'url': '', 'color': '',
                                  'details': [], 'editable': can_edit(event)})
            continue
        for row in source['items'](first.date().isoformat(), after.date().isoformat(), {'scope': 'mine' if mine else 'team', 'user': USER}):
            entry = item(source['key'], row)
            if entry:
                items.append(entry)
    items.sort(key=lambda entry: (entry['start'], entry['title']))
    return {'items': items, 'failed': []}


def fields(payload, error):
    """CalendarEvents::fields()."""
    title = str(payload.get('title', '')).strip()
    if not title or len(title) > 200:
        raise error('Titre obligatoire (200 caractères au plus).', 422)
    all_day = bool(payload.get('allDay'))
    start, end = str(payload.get('start', '')), str(payload.get('end', ''))
    first, last = moment(start, all_day), moment(end, all_day)
    if first is None or last is None:
        raise error('Dates invalides.', 422)
    if last <= first:
        raise error('La fin doit suivre le début.', 422)
    if last - first > timedelta(days=366):
        raise error('Un événement dure une année au plus.', 422)
    location, notes = str(payload.get('location', '')).strip(), str(payload.get('notes', '')).strip()
    if len(location) > 200:
        raise error('Lieu trop long (200 caractères au plus).', 422)
    if len(notes) > 5000:
        raise error('Notes trop longues (5 000 caractères au plus).', 422)
    allowed, attendees = {member['id'] for member in MEMBERS}, []
    for value in payload.get('attendees', []) or []:
        if not re.fullmatch(r'-?\d+', str(value)) or int(value) not in allowed:
            raise error('Participant inconnu.', 422)
        if int(value) not in attendees:
            attendees.append(int(value))
    if len(attendees) > 50:
        raise error('50 participants au plus.', 422)
    return {'title': title, 'start': start, 'end': end, 'allDay': all_day, 'location': location, 'notes': notes, 'attendees': attendees}


def current(params, stores, error):
    event = stores['CALENDAR_EVENTS'].get(int(params.get('id') or 0))
    if not event:
        raise error('Événement introuvable ou supprimé.', 404)
    if not can_edit(event):
        raise error('Seul l’auteur ou un administrateur modifie cet événement.', 403)
    if params.get('version', '') != version(event):
        raise error('Cet événement a changé entre-temps. Relisez-le avant de réessayer.', 409)
    return event


def handle_calendar(params, stores):
    """Return a data payload; the preview server wraps the WordPress success envelope."""
    seed_events(stores)
    error = stores.get('PreviewError', ValueError)
    operation = params.get('operation', 'config')
    if operation == 'config':
        return config()
    if operation == 'range':
        return read_range(params, stores, error)
    if operation == 'event':
        event = stores['CALENDAR_EVENTS'].get(int(params.get('id') or 0))
        if not event:
            raise error('Événement introuvable ou supprimé.', 404)
        return present(event)
    if operation == 'save':
        try:
            payload = json.loads(params.get('payload', ''))
        except ValueError:
            payload = None
        if not isinstance(payload, dict):
            raise error('Requête invalide.', 422)
        values = fields(payload, error)
        identifier = int(params.get('id') or 0)
        if identifier > 0:
            event = current(params, stores, error)
            event.update(values)
            return present(event)
        key = str(params.get('request_key', ''))
        if not re.fullmatch(r'[A-Za-z0-9_-]{8,80}', key):
            raise error('Clé de requête invalide.', 422)
        known = stores['CALENDAR_REQUESTS'].get(key)
        if known:
            if known not in stores['CALENDAR_EVENTS']:
                raise error('Cet événement a été supprimé.', 409)
            return present(stores['CALENDAR_EVENTS'][known])
        identifier = stores['CALENDAR_NEXT']['value']
        stores['CALENDAR_NEXT']['value'] += 1
        stores['CALENDAR_EVENTS'][identifier] = dict(values, id=identifier, author=USER)
        stores['CALENDAR_REQUESTS'][key] = identifier
        return present(stores['CALENDAR_EVENTS'][identifier])
    if operation == 'delete':
        event = current(params, stores, error)
        del stores['CALENDAR_EVENTS'][event['id']]
        return {'deleted': event['id']}
    raise error('Action inconnue.', 422)
