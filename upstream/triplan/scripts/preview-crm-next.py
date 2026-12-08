"""Local-only CRM Next preview using explicitly synthetic API-shaped test data.

Run: python scripts/preview-crm-next.py --port 5182
This server binds to loopback only and never contacts WordPress. Edits affect only
synthetic in-memory fixtures and disappear when this preview process restarts.
The shipped frontend files are served unchanged; bootstrap injection is local.
"""
import argparse
import hashlib
import importlib.util
from email.parser import BytesParser
from email.policy import default as email_policy
from copy import deepcopy
from datetime import date, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import re
from html import escape
from pathlib import Path
from threading import RLock
from time import monotonic, sleep
from urllib.parse import parse_qs, unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
BUNDLE = ROOT / 'assets/crm-next'
def fixture_module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / 'scripts' / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

CREATION_FIXTURE = fixture_module('crm_next_creation_fixtures')
MEDIA_FIXTURE = fixture_module('crm_next_media_fixtures')
BOOKING_FORM_FIXTURE = fixture_module('crm_next_booking_form_fixtures')
DASHBOARD_FIXTURE = fixture_module('crm_next_dashboard_fixtures')
EVALUATION_FIXTURE = fixture_module('crm_next_evaluation_fixtures')
USER_FIXTURE = fixture_module('crm_next_user_fixtures')
PERSONAL_FIXTURE = fixture_module('crm_next_personal_fixtures')
MENU_FIXTURE = fixture_module('crm_next_menu_fixtures')
TASK_FIXTURE = fixture_module('crm_next_task_fixtures')
BULK_FIXTURE = fixture_module('crm_next_bulk_fixtures')
LEAD_EXTRAS_FIXTURE = fixture_module('crm_next_lead_extras_fixtures')
EDITION_WA_FIXTURE = fixture_module('crm_next_edition_whatsapp_fixtures')
EDITION_BULK_FIXTURE = fixture_module('crm_next_edition_bulk_fixtures')
EDITION_ACTIONS_FIXTURE = fixture_module('crm_next_edition_actions_fixtures')
CONTACTS_FIXTURE = fixture_module('crm_next_contacts_fixtures')
TRANSPORT_GRID_FIXTURE = fixture_module('crm_next_transport_grid_fixtures')
ACTIVITY_FIXTURE = fixture_module('crm_next_activity_fixtures')
PROVIDER_FIXTURE = fixture_module('crm_next_provider_fixtures')
WISHLIST_FIXTURE = fixture_module('crm_next_wishlist_fixtures')
NEWSLETTER_FIXTURE = fixture_module('crm_next_newsletter_fixtures')
BLACKLIST_FIXTURE = fixture_module('crm_next_blacklist_fixtures')
CLIENT_DUPLICATES_FIXTURE = fixture_module('crm_next_client_duplicates_fixtures')
CONTACT_EXTRAS_FIXTURE = fixture_module('crm_next_contact_extras_fixtures')
TEAM_EVALUATION_FIXTURE = fixture_module('crm_next_team_evaluation_fixtures')
NONCE = 'LOCAL-SYNTHETIC-TEST-ONLY'
STATUSES = ['new', 'pending', 'no_answer', 'confirmed', 'current_trip', 'past_trip', 'canceled']
PAYMENTS = ['unpaid', 'paid', 'pending_validation', 'refunded']
TRIPS = ['Test — Atlas', 'Test — Côte Atlantique', 'Test — Circuit du Nord']
# Activity bookings (#626): synthetic activities with options, one option, and none.
ACTIVITIES = {4001: ('Test — Parapente', ['Tandem', 'Solo']), 4002: ('Test — Surf', ['Initiation']), 4003: ('Test — Quad', [])}


def make_leads():
    rows = []
    for index in range(67):
        lead_id = 1001 + index
        family = index < 3
        status = STATUSES[index % len(STATUSES)]
        payment = PAYMENTS[index % len(PAYMENTS)]
        rows.append({
            'id': lead_id, 'contact_id': 2001 + index, 'item_type': 'group_trip',
            'first_name': 'Test', 'last_name': f'Contact {index + 1:02}',
            'age': 24 + index % 30, 'gender': 'Femme' if index % 2 else 'Homme',
            'sex': 'F' if index % 2 else 'M', 'short_title': TRIPS[index % len(TRIPS)],
            'date': f'{20 + index % 9}/11/2026', 'date_key': f'2026-11-{20 + index % 9}',
            'reservation_date': f'{1 + index % 15:02}/11/2026',
            'reservation_date_key': f'2026-11-{1 + index % 15:02}', 'reservation_time': '10:30',
            'status': status, 'payment_status': payment, 'paid': payment == 'paid',
            'post_status': 'trash' if index >= 64 else 'publish',
            'departure': ['Test — Rabat', 'Test — Casablanca'][index % 2],
            'single_status': ['not_requested', 'requested', 'confirmed'][index % 3],
            'email': f'contact-{index + 1:02}@example.test', 'phone': '+212600000000',
            'blacklist': index == 10, 'blacklist_reason': 'Test — motif synthétique' if index == 10 else '',
            'cancelation_reason': '',
            'whatsapp_edition_id': 3001 + index % 3,
            'manual_seat_block': {'active': index == 1, 'can_block': payment == 'unpaid', 'cycle': 'test-cycle-1'},
            'family': {'root_id': 1001 if family else lead_id, 'size': 3 if family else 1,
                       'root_available': True, 'primary_name': 'Test Contact 01' if family else ''},
            'related_root_id': 1001 if family else lead_id,
            'sales_note': 'Test — note interne fictive pour vérifier le rendu.' if index == 0 else '',
        })
    for index, (activity_id, option) in enumerate([(4001, 'Tandem'), (4002, 'Initiation'), (4003, ''), (4001, 'Solo')]):
        lead_id = 1101 + index
        rows.append({**deepcopy(rows[4 + index]), 'id': lead_id, 'contact_id': 2101 + index, 'item_type': 'activity',
                     'last_name': f'Activité {index + 1:02}', 'email': f'activite-{index + 1:02}@example.test',
                     'short_title': ACTIVITIES[activity_id][0], 'activity_id': activity_id, 'option': option,
                     'item_link': f'/activite/test-{activity_id}/', 'date': f'0{5 + index}/12/2026', 'date_key': f'2026-12-0{5 + index}',
                     'departure': 'Test — Marrakech', 'single_status': None, 'whatsapp_edition_id': 0, 'post_status': 'publish',
                     'blacklist': False, 'blacklist_reason': '', 'sales_note': '',
                     'manual_seat_block': {'active': False, 'can_block': False, 'cycle': 'test-cycle-1'},
                     'family': {'root_id': lead_id, 'size': 1, 'root_available': True, 'primary_name': ''}, 'related_root_id': lead_id})
    # Shop orders (#627): server-priced lines, a delivery place and, for one, the trip it came from.
    for index, lines in enumerate([[(5001, 'Test — Gourde', 2, 150.0), (5002, 'Test — Casquette', 1, 120.0)], [(5003, 'Test — Sac à dos', 1, 450.0)]]):
        lead_id = 1201 + index
        product_lines = [{'product_id': pid, 'title': title, 'url': f'/produit/test-{pid}/', 'image': '', 'quantity': quantity,
                          'unit_price': price, 'total': quantity * price} for pid, title, quantity, price in lines]
        rows.append({**deepcopy(rows[8 + index]), 'id': lead_id, 'contact_id': 2201 + index, 'item_type': 'product',
                     'last_name': f'Commande {index + 1:02}', 'email': f'commande-{index + 1:02}@example.test', 'short_title': '',
                     'product_lines': product_lines, 'products_total': sum(line['total'] for line in product_lines),
                     'count': sum(line['quantity'] for line in product_lines), 'ca': sum(line['total'] for line in product_lines),
                     'city': 'Test — Rabat', 'adress': 'Test — 12 rue fictive', 'related_trip_lead_id': 1001 if index == 0 else 0,
                     'status': ['new', 'delivered'][index], 'whatsapp_edition_id': 0, 'single_status': None, 'post_status': 'publish',
                     'blacklist': False, 'blacklist_reason': '', 'sales_note': '',
                     'manual_seat_block': {'active': False, 'can_block': False, 'cycle': 'test-cycle-1'},
                     'family': {'root_id': lead_id, 'size': 1, 'root_available': True, 'primary_name': ''}, 'related_root_id': lead_id})
    # Business requests (#629): organisation, request message and the four editable request fields.
    for index, (organisation, activity, people, duration, start) in enumerate([('Test — Société Atlas', 'Team building', '25', '1 journée', '2027-05-12'),
                                                                               ('Test — Agence Nord', 'Séminaire', '60', '2 jours', '2027-06-03')]):
        lead_id = 1401 + index
        rows.append({**deepcopy(rows[16 + index]), 'id': lead_id, 'contact_id': 2401 + index, 'item_type': 'team_building',
                     'last_name': f'Business {index + 1:02}', 'email': f'business-{index + 1:02}@example.test', 'short_title': '',
                     'organisation': organisation, 'activity_type_choices': ['Team building', 'Séminaire', 'Soirée d’entreprise'],
                     'additional_values': {'activity_type': activity, 'people': people, 'duration': duration, 'date_start': start,
                                           'client_note': f'Test — objectif fictif de l’événement {index + 1}.'},
                     'sales_note': 'Test — ancienne note interne fictive.' if index == 0 else '',
                     'whatsapp_edition_id': 0, 'single_status': None, 'status': 'new', 'post_status': 'publish',
                     'blacklist': False, 'blacklist_reason': '', 'manual_seat_block': {'active': False, 'can_block': False, 'cycle': 'test-cycle-1'},
                     'family': {'root_id': lead_id, 'size': 1, 'root_available': True, 'primary_name': ''}, 'related_root_id': lead_id})
    # YouVIP requests (#628): a wished destination, dates and group, edited as lead data.
    for index, (city, start, end, group, people, trip_type) in enumerate([('Test — Ouzoud', '2027-03-10', '2027-03-14', 'Un groupe d’amis', '4', 'Nature'),
                                                                         ('Test — Dakhla', '2027-04-02', '2027-04-06', 'En couple', '2', 'Autre')]):
        lead_id = 1301 + index
        rows.append({**deepcopy(rows[12 + index]), 'id': lead_id, 'contact_id': 2301 + index, 'item_type': 'youvip',
                     'last_name': f'YouVIP {index + 1:02}', 'email': f'youvip-{index + 1:02}@example.test', 'short_title': '',
                     'trip_type': trip_type, 'subject': f'Test — séjour sur mesure fictif {index + 1}', 'city': city, 'departure': city,
                     'additional_values': {'city': city, 'date_start': start, 'date_end': end, 'for': group, 'people': people},
                     'date': '/'.join(reversed(start.split('-'))), 'date_key': start, 'whatsapp_edition_id': 0, 'single_status': None,
                     'status': 'new', 'post_status': 'publish', 'blacklist': False, 'blacklist_reason': '', 'sales_note': '',
                     'manual_seat_block': {'active': False, 'can_block': False, 'cycle': 'test-cycle-1'},
                     'family': {'root_id': lead_id, 'size': 1, 'root_available': True, 'primary_name': ''}, 'related_root_id': lead_id})
    return rows


LEADS = make_leads()
STATE_LOCK = RLock()
REVISIONS = {value: 1 for row in LEADS for value in (row['id'], row['contact_id'])}
ACTIVITY_FIXTURE.seed(globals())  # The activity catalogue (#643) reuses the lead booking activities.
PROVIDER_FIXTURE.seed(globals())  # Provider directory (#645), linked to the synthetic prestataire contacts.
EVALUATION_FIXTURE.seed_evaluations(globals())
LEASES = {}
COMMENTS = {}
COMMENT_REQUESTS = {}
PAYMENT_REQUESTS = {}
WORKSPACE_SECTIONS = {}
TABLE_PREFS = {}  # CRM Next table layouts saved to the fictitious account until the preview restarts.
# Interface language (#1047). Without ?locale= the preview is Triplan: French only. ?locale=en simulates an
# application offering French and English; a choice saved in « Mon profil » wins until the preview restarts.
LOCALE_CHOICE = {}
I18N_SETTINGS = {'intl': {'fr': 'fr-FR', 'en': 'en-GB'}, 'currency': 'MAD', 'money': {'fr': '{amount} {currency}', 'en': '{currency} {amount}'}, 'holidays': ['morocco']}


def preview_locales():
    return ['fr'] + sorted(path.name for path in (BUNDLE / 'i18n').iterdir() if path.is_dir() and path.name != 'fr')


def preview_i18n(query):
    available = preview_locales()
    asked = query.get('locale') if query.get('locale') in available else None
    chosen = LOCALE_CHOICE.get('value')
    locales = available if asked or chosen else ['fr']
    return {'locale': chosen or asked or 'fr', 'locales': locales, **deepcopy(I18N_SETTINGS)}


SHELL_USER_NAME = '<!--TRIPLAN_NEXT_USER_NAME-->'


def locale_entries(locale):
    """CrmNextLocale::dictionary(): every dictionary file of the locale merged, French source text → translation."""
    entries = {}
    for path in ([] if locale == 'fr' else sorted((BUNDLE / 'i18n' / locale).glob('*.js'))):
        match = re.match(r"\A\s*(?:/\*.*?\*/\s*)?CrmNextI18n\.add\('([a-z]{2})',\s*(\{.*\})\);\s*\Z", path.read_text(encoding='utf-8'), re.S)
        if match and match.group(1) == locale:
            entries = {**json.loads(match.group(2)), **entries}
    return entries


# The language of the last page served. The preview's API answers translate server labels in it, as
# CrmNextLocale::t() does with the signed-in user's language.
SERVED_LOCALE = {'value': 'fr'}


def server_t(text, values=None, context=''):
    """CrmNextLocale::t() for the preview's API answers (#1047): same dictionaries, same {name} placeholders."""
    locale = SERVED_LOCALE['value']
    found = None if locale == 'fr' else locale_entries(locale).get(context + '\u0004' + text if context else text)
    result = found if isinstance(found, str) and found else text
    return re.sub(r'\{(\w+)\}', lambda match: str(values[match[1]]) if match[1] in values else match[0], result) if values else result


for fixture in (TASK_FIXTURE, USER_FIXTURE, MENU_FIXTURE):
    fixture.t = server_t  # Their built-in server labels follow the served language; alone they stay French.


def shell_texts(html, locale):
    """The shell's static texts in the locale, as CrmNextLocale::shell() translates them (#1047)."""
    entries = locale_entries(locale)
    if not entries:
        return html

    def translate(text):
        found = entries.get(text.replace(SHELL_USER_NAME, '{name}'))
        return found.replace('{name}', SHELL_USER_NAME) if isinstance(found, str) and found else None

    html = re.sub(r'\b(aria-label|title|placeholder|alt)="([^"]+)"', lambda m: f'{m[1]}="{translate(m[2])}"' if translate(m[2]) else m[0], html)
    return re.sub(r'>([ \t\r\n]*)([^<>]*?[^<> \t\r\n])([ \t\r\n]*)<', lambda m: f'>{m[1]}{translate(m[2])}{m[3]}<' if translate(m[2]) else m[0], html)


def dictionary_scripts(locale):
    if locale == 'fr':
        return ''
    return ''.join(f'<script defer src="i18n/{locale}/{path.name}"></script>' for path in sorted((BUNDLE / 'i18n' / locale).glob('*.js')))
WORKSPACE_SECTION_NAMES = {
    'lead': {'reservation', 'payments', 'notes', 'messages', 'additional', 'contact', 'comments', 'metadata'},
    'contact': {'identity', 'channels', 'overview', 'notes', 'segment', 'history', 'comments'},
    'edition': {'details', 'pricing', 'team', 'transport', 'hebergement', 'guide', 'communication', 'notes', 'travelers', 'comments'},
    'destination': {'identity', 'offer', 'classification', 'logistics', 'content', 'program', 'lists', 'faq', 'providers', 'editions', 'form'},
    'activity': {'identity', 'offer', 'options', 'content', 'program', 'faq', 'seo', 'providers'},
    'provider': {'identity', 'applicability', 'pricing', 'convention', 'contacts', 'comments'},
    'evaluation': {'context', 'scores', 'answers', 'comments'},
    'task': {'mission', 'description', 'specs', 'relations', 'capacity', 'status', 'history', 'comments'},
    'task-type': {'identity', 'fields', 'objects', 'title', 'automation', 'preview'},
}
TTL = 90

# Explicit synthetic Editions fixtures. These stores never leave this process.
EDITION_ROLES = ('accompagnateur', 'accompagnateurReperage', 'contentCreators')
EDITION_RESOURCES = {'transport': 'transports', 'hebergement': 'hebergements', 'guide': 'guides'}
EDITION_FIELDS = ('places', 'price', 'advance', 'singleSupplement', 'notes', 'status', 'team', *EDITION_RESOURCES)
EDITION_PEOPLE = [
    {'id': 8001, 'name': 'Test — Accompagnatrice Atlas', 'roles': ['accompagnateur', 'content_creator'], 'status': 'team'},
    {'id': 8002, 'name': 'Test — Accompagnateur Côte', 'roles': ['accompagnateur'], 'status': 'team'},
    {'id': 8003, 'name': 'Test — Créatrice de contenu', 'roles': ['content_creator'], 'status': 'team'},
]
EDITION_PROVIDERS = {
    'transport': [{'id': 8101, 'name': 'Test — Transport Atlas', 'capacities': [8, 17, 24, 30], 'defaultCapacity': 24, 'cost': 2200}],
    'hebergement': [{'id': 8201, 'name': 'Test — Hébergement Atlas', 'defaultCapacity': 24, 'maxCapacity': 30, 'cost': 250}],
    'guide': [{'id': 8301, 'name': 'Test — Guide Atlas', 'cost': 450}],
}
for resource, providers in EDITION_PROVIDERS.items():
    for provider in providers:
        provider.update(pricing={'amount': provider['cost'], 'perPerson': resource == 'hebergement', 'version': 'test-price-1'},
                        score={'value': 4.5}, defaultProvider=True, drivers=[])
        provider['capacityQuotes'] = {str(capacity): deepcopy(provider['pricing']) for capacity in provider.get('capacities', [])}
# Transport drivers by provider; a driver created from an edition (#641) is added here.
PROVIDER_DRIVERS = {8101: [{'contact_id': 8401, 'name': 'Test — Chauffeur Atlas', 'driver_score': {'value': 8.5}}]}


def make_editions():
    rows = {}
    dates = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-24', '2026-11-24',
             '2026-11-02', '2026-11-05', '2026-12-12', '2026-12-18', '2026-12-25']
    for index, start in enumerate(dates):
        record_id = 3001 + index
        past = index in (5, 6)
        row = {'id': record_id, 'destination_id': 9001 + index % 3, 'short_title': TRIPS[index % 3],
               'title': TRIPS[index % 3], 'start': start, 'end': str(date.fromisoformat(start) + timedelta(days=2)),
               'date': start, 'places': 24, 'reservations': 18 if index < 3 else 0,
               'confirmed': 12 if index < 3 else 0, 'available': 6 if index < 3 else 24,
               'available_insite': 4 if index < 3 else 24, 'newCount': 3 if index < 3 else 0, 'notPaid': 6 if index < 3 else 0,
               'lifecycle_status': 'canceled' if index == 6 else 'ended' if past else 'upcoming',
               'sale_status': None if past else 'unavailable' if index == 4 else 'available',
               'is_past': past, 'post_status': 'publish', 'color': ['#1b98a2', '#c96c31', '#7561b4'][index % 3],
               'price': 850, 'differentPrice': False, 'destinationPrice': 850,
               'advanceOverride': '', 'destinationAdvance': 350, 'singleSupplement': '', 'singleSupplementInherited': {'amount': 200},
               'featured': index == 0, 'notes': 'Test — note organisateur synthétique.' if index == 0 else '',
               'payment_config_mode': 'inherit', 'payment_methods': [], 'bank_transfer_mode': 'instant',
               'effective_payment_methods': ['online', 'transfer'], 'effective_bank_transfer_mode': 'instant',
               'teamAssignments': {role: [8001] if role == 'accompagnateur' and index == 0 else [] for role in EDITION_ROLES},
               'teamPlanning': {'visible': True, 'canManage': True, 'published': False},
               'transports': [], 'hebergements': [], 'guides': [],
               'tableLabels': {'people': {str(person['id']): person['name'] for person in EDITION_PEOPLE},
                               'providers': {str(provider['id']): provider['name'] for values in EDITION_PROVIDERS.values() for provider in values}},
               'customOptions': [{'slug': 'room_type', 'label': 'Chambre', 'values': ['Double', 'Triple'],
                                  'inheritedValues': ['Double', 'Triple'], 'overridden': False}],
               'whatsapp_group': {'link': 'https://chat.whatsapp.com/TestLocalOnly3001' if index == 0 else '', 'label': 'Test — Groupe voyageurs', 'state': 'manual', 'can_edit': True}}
        if index == 0:
            row['transports'] = [{'ID': 8101, 'name': 'Test — Transport Atlas', 'capacity': 24, 'cost': 2200,
                                  'status': 'En cours', 'organizerNote': 'Test — rendez-vous à 07:00.', 'teamIds': [8001],
                                  'driverId': 8401, 'shareDriver': False, 'perPerson': False}]
        rows[record_id] = row
    return rows


EDITIONS = make_editions()
REVISIONS.update({record_id: 1 for record_id in EDITIONS})
EDITION_CREATIONS = {}

# Destination records are synthetic and intentionally labelled as local tests.
DESTINATION_SECTIONS = {
    'identity': {'name', 'shortTitle', 'weekendTitle', 'color', 'accommodation', 'pension', 'video', 'imageId', 'weekendImageId', 'imageCrop', 'weekendImageCrop'},
    'photos': {'imageId', 'weekendImageId', 'imageCrop', 'weekendImageCrop'},
    'content': {'description', 'shortDescription', 'notes'},
    'logistics': {'departures', 'activities'},
    'lists': {'highlights', 'included', 'excluded', 'checklist', 'goodToKnow'},
    'program': {'days'}, 'faq': {'qna'}, 'classification': {'categoryId', 'levelId', 'tagIds'},
    'offer': {'price', 'duration', 'advanceOverride', 'singleOverride', 'departureTime', 'paymentConfig'},
    'publication': {'status'},
}
DESTINATION_LISTS = {'departures', 'activities', 'highlights', 'included', 'excluded', 'checklist', 'goodToKnow'}
DESTINATION_CATALOGUE = {'version': 1, 'canManage': True,
    'departures': [{'value': value, 'label': value} for value in ['Test — Rabat', 'Test — Casablanca', 'Test — Fès']],
    'activities': [{'value': 'Test — Randonnée', 'label': 'Test — Randonnée'}],
    'taxonomies': {'destination_cat': [{'id': 1, 'label': 'Test — Nature'}, {'id': 2, 'label': 'Test — Culture'}],
                   'niveau': [{'id': 3, 'label': 'Test — Facile'}, {'id': 4, 'label': 'Test — Sportif'}],
                   'destination_tag': [{'id': 5, 'label': 'Test — Randonnée'}, {'id': 6, 'label': 'Test — Week-end'}]},
    'faq': [{'id': 'test-faq-1', 'question': 'Test — Quels documents ?', 'answer': '<p>Test — Une pièce d’identité.</p>'}]}
DESTINATIONS = {
    9001 + index: {
        'id': 9001 + index, 'name': title, 'shortTitle': title, 'weekendTitle': title + ' · week-end',
        'slug': 'test-local-destination-' + str(index + 1), 'status': 'publish',
        'color': ['#1b98a2', '#c96c31', '#7561b4'][index], 'accommodation': 'Test — Auberge',
        'pension': 'Test — Demi-pension', 'video': '',
        'price': 850, 'advance': 350, 'advanceOverride': None, 'advanceInherited': 350, 'duration': 2, 'departureTime': '07:00',
        'singleSupplement': {'amount': 200, 'source': 'global', 'available': True}, 'singleOverride': '', 'singleInherited': 200,
        'payment': {'methods': ['online', 'transfer'], 'bank_transfer_mode': 'instant'},
        'paymentOverride': {'mode': 'inherit', 'methods': [], 'bank_transfer_mode': 'instant'},
        'paymentInherited': {'methods': ['online', 'transfer'], 'bank_transfer_mode': 'instant'},
        'image': deepcopy(MEDIA_FIXTURE.ITEMS[7001 + index]), 'weekendImage': None,
        'imageCrop': None, 'weekendImageCrop': None, 'whatsappImage': None, 'whatsappTitle': title,
        'description': '<p>Test local — description de la destination, sans donnée réelle.</p>',
        'shortDescription': '<p>Test local — séjour de deux jours.</p>',
        'notes': '<p>Test local — note interne synthétique.</p>',
        'departures': ['Test — Rabat', 'Test — Casablanca'], 'activities': ['Test — Randonnée'],
        'highlights': ['Test — Panorama', 'Test — Balade guidée'], 'included': ['Test — Transport'],
        'excluded': ['Test — Déjeuner libre'], 'checklist': ['Test — Chaussures de marche'], 'goodToKnow': ['Test — Voyager léger'],
        'categoryId': 1, 'levelId': 3, 'tagIds': [5],
        'days': [{'title': 'Test — Jour 1', 'segments': [{'activity': '<p>Test — Accueil et promenade.</p>', 'images': []}]},
                 {'title': 'Test — Jour 2', 'segments': [{'activity': '<p>Test — Retour.</p>', 'images': []}]}],
        'qna': [{'question': 'Test — Quel équipement ?', 'answer': '<p>Test — Prévoir des chaussures adaptées.</p>'}],
        'customOptions': [{'label': 'Test — Chambre', 'options': ['Double', 'Triple']}],
        'classifications': [{'label': 'Catégories', 'values': ['Test — Nature']}, {'label': 'Niveau', 'values': ['Test — Facile']}, {'label': 'Étiquettes', 'values': []}],
        'providers': [{'id': 8101, 'name': 'Test — Transport Atlas', 'group': 'Transport', 'mode': 'all', 'checked': True, 'active': True}],
        'form': {'overridden': False, 'fields': {'first_name': {'label': 'Prénom', 'type': 'text', 'enabled': True, 'required': True},
                                              'notes': {'label': 'Note', 'type': 'textarea', 'enabled': True, 'required': False}}},
        'canManage': True, 'canEdit': True,
    } for index, title in enumerate(TRIPS)
}
REVISIONS.update({record_id: 1 for record_id in DESTINATIONS})


def destination_row(record_id):
    record_id = int(record_id)
    if record_id not in DESTINATIONS:
        raise PreviewError('Test local : destination absente.', 404)
    row = deepcopy(DESTINATIONS[record_id])
    form = BOOKING_FORM_FIXTURE.context('destination', 'group_trip', record_id, globals())
    row['form'] = {'overridden': any(field['overrides'] for field in form['fields']),
                   'fields': {field['key']: {key: value for key, value in field.items()
                                           if key not in {'parent', 'overrides', 'allowedTypes', 'constraints'}} for field in form['fields']}}
    row['version'] = f'test-destination-{record_id}-{REVISIONS[record_id]}'
    row['revisions'] = {str(record_id): REVISIONS[record_id]}
    related = [item for item in EDITIONS.values() if item['destination_id'] == record_id and item['post_status'] != 'trash']
    row['editionCounts'] = {'all': len(related),
                            'future': sum(item['lifecycle_status'] == 'upcoming' for item in related),
                            'onSale': sum(item['post_status'] == 'publish' and item['sale_status'] == 'available' for item in related)}
    row['canPublish'] = row['canEdit'] and row['status'] in ('publish', 'private', 'draft')
    for day in row['days']:
        for segment in day['segments']:
            segment['images'] = [deepcopy(MEDIA_FIXTURE.ITEMS[int(image['id'] if isinstance(image, dict) else image)]) for image in segment['images']]
    for question in row['qna']:
        shared = next((item for item in DESTINATION_CATALOGUE['faq'] if item['id'] == question.get('globalId')), None)
        if shared:
            question.update({'question': shared['question'], 'answer': shared['answer']})
    row['classifications'] = [{'label': label, 'values': [item['label'] for item in DESTINATION_CATALOGUE['taxonomies'][kind]
        if item['id'] in (row[key] if key == 'tagIds' else [row[key]])]} for key, kind, label in
        [('categoryId', 'destination_cat', 'Catégorie'), ('levelId', 'niveau', 'Niveau'), ('tagIds', 'destination_tag', 'Étiquettes')]]
    row['editions'] = [{'id': item['id'], 'date': item['start'], 'available': item['available'], 'price': item['price']}
                       for item in EDITIONS.values() if item['destination_id'] == record_id
                       and item['post_status'] == 'publish' and item['sale_status'] == 'available' and item['available'] > 0]
    return row


def destination_collection():
    rows = []
    for record_id in sorted(DESTINATIONS):
        item = destination_row(record_id)
        if item['status'] not in {'publish', 'draft', 'private'}:
            continue
        rows.append({'id': record_id, 'title': item['name'], 'short_title': item['shortTitle'],
                     'post_status': item['status'], 'status_label': item['status'], 'is_public': item['status'] == 'publish',
                     'editions_sale': item['editionCounts']['onSale'], 'editions_total': item['editionCounts']['all'],
                     'scope': 'National', 'hike': 'Rando', 'types': item['classifications'][0]['values'],
                     'price': item['price'], 'duration': item['duration'], 'accomodation': item['accommodation'],
                     'can_edit': True, 'can_change_visibility': True, 'can_delete': True,
                     'preview_url': '/?triplan_next_destination_preview=' + str(record_id) + '&_wpnonce=test-only',
                     'public_url': '/destination/' + item['slug'] + '/'})
    return {'rows': rows, 'total': len(rows), 'canCreate': True}


def destination_operation(params):
    record_id = int(params['id'])
    row = destination_row(record_id)
    if params.get('operation', 'read') == 'read':
        return row
    if params.get('operation') != 'save':
        raise PreviewError('Test local : action de destination non raccordée.', 405)
    if not row['canEdit']:
        raise PreviewError('Test local : destination en consultation.', 403)
    verify_claims(params, [record_id])
    if params.get('version') != row['version']:
        raise PreviewError('Test local : destination modifiée.', 409, 'record_presence_conflict')
    section, patch = params.get('section'), json.loads(params.get('patch', '{}'))
    if section not in DESTINATION_SECTIONS or not isinstance(patch, dict) or not patch or not set(patch).issubset(DESTINATION_SECTIONS[section]):
        raise PreviewError('Test local : champs de destination non autorisés.', 422)
    if len(json.dumps(patch).encode('utf-8')) > 262144:
        raise PreviewError('Test local : contenu trop volumineux.', 422)
    for key, value in patch.items():
        if key in {'imageCrop', 'weekendImageCrop'}:
            if value is None:
                continue
            if not isinstance(value, dict) or not {'attachmentId', 'x', 'y', 'zoom'}.issubset(value) or set(value) - {'attachmentId', 'x', 'y', 'zoom', 'tablet', 'mobile'} or not isinstance(value['attachmentId'], int) or isinstance(value['attachmentId'], bool) or value['attachmentId'] < 1:
                raise PreviewError('Test local : cadrage invalide.', 422)
            frames = [value]
            for device in ['tablet', 'mobile']:
                if device not in value:
                    continue
                if not isinstance(value[device], dict) or set(value[device]) != {'x', 'y', 'zoom'}:
                    raise PreviewError('Test local : cadrage par appareil invalide.', 422)
                frames.append(value[device])
            for frame in frames:
                for coordinate, low, high in [('x', 0, 100), ('y', 0, 100), ('zoom', 1, 4)]:
                    number = frame[coordinate]
                    if isinstance(number, bool) or not isinstance(number, (int, float)) or not math.isfinite(number) or not low <= number <= high:
                        raise PreviewError('Test local : cadrage invalide.', 422)
                    frame[coordinate] = round(number, 3)
            continue
        if key == 'status':
            if not row['canPublish'] or value not in ('publish', 'private'):
                raise PreviewError('Test local : visibilité invalide.', 422)
            continue
        if key in {'imageId', 'weekendImageId', 'categoryId', 'levelId'}:
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                raise PreviewError('Test local : référence invalide.', 422)
            if key in {'imageId', 'weekendImageId'} and value and value not in MEDIA_FIXTURE.ITEMS:
                raise PreviewError('Test local : image publique absente.', 422)
            continue
        if key == 'tagIds':
            if not isinstance(value, list) or any(not isinstance(item, int) or item < 1 for item in value):
                raise PreviewError('Test local : étiquettes invalides.', 422)
            continue
        if key in {'price', 'duration', 'advanceOverride', 'singleOverride'}:
            if key in {'advanceOverride', 'singleOverride'} and value is None:
                continue
            patch[key] = edition_amount(value, required=True, integer=key in {'duration', 'advanceOverride'})
            if key == 'duration' and not 1 <= patch[key] <= 365:
                raise PreviewError('Test local : durée invalide.', 422)
            continue
        if key == 'paymentConfig':
            if not isinstance(value, dict) or value.get('mode') not in {'inherit', 'override'} or not value.get('methods') or set(value['methods']) - {'online', 'transfer'} or value.get('bank_transfer_mode') not in {'instant', 'manual_followup'}:
                raise PreviewError('Test local : paiement invalide.', 422)
            continue
        if key == 'days':
            if not isinstance(value, list) or len(value) > 60:
                raise PreviewError('Test local : programme invalide.', 422)
            for day in value:
                if not isinstance(day, dict) or not isinstance(day.get('title'), str) or not isinstance(day.get('segments'), list):
                    raise PreviewError('Test local : jour invalide.', 422)
                for segment in day['segments']:
                    if not isinstance(segment.get('activity'), str) or not isinstance(segment.get('images'), list) or any(not isinstance(image, int) or image not in MEDIA_FIXTURE.ITEMS for image in segment['images']):
                        raise PreviewError('Test local : étape invalide.', 422)
            continue
        if key == 'qna':
            if not isinstance(value, list) or len(value) > 100 or any(not isinstance(item.get('question'), str) or not isinstance(item.get('answer'), str) for item in value):
                raise PreviewError('Test local : FAQ invalide.', 422)
            for question in value:
                if question.get('globalId') and not any(item['id'] == question['globalId'] for item in DESTINATION_CATALOGUE['faq']):
                    raise PreviewError('Test local : question globale absente.', 422)
            continue
        if key in DESTINATION_LISTS:
            if not isinstance(value, list) or len(value) > 200 or any(not isinstance(item, str) or len(item) > 500 for item in value):
                raise PreviewError('Test local : liste invalide.', 422)
        elif not isinstance(value, str) or (key not in DESTINATION_SECTIONS['content'] and len(value) > 500):
            raise PreviewError('Test local : valeur invalide.', 422)
        elif key == 'name' and not value.strip():
            raise PreviewError('Test local : titre obligatoire.', 422)
        elif key == 'color' and not re.fullmatch(r'#[a-fA-F0-9]{6}', value):
            raise PreviewError('Test local : couleur invalide.', 422)
        elif key == 'video' and value and (urlsplit(value).scheme not in ('https', 'http') or not urlsplit(value).netloc):
            raise PreviewError('Test local : vidéo invalide.', 422)
    for image_key, image_field, crop_key in [('imageId', 'image', 'imageCrop'), ('weekendImageId', 'weekendImage', 'weekendImageCrop')]:
        stored = (row[image_field] or {}).get('id', 0)
        effective = patch.get(image_key, stored)
        if image_key in patch and effective != stored and crop_key not in patch:
            patch[crop_key] = None
        if patch.get(crop_key) and (patch[crop_key]['attachmentId'] != effective or effective not in MEDIA_FIXTURE.ITEMS):
            raise PreviewError('Test local : ce cadrage ne correspond pas à la photo sélectionnée.', 422)
    saved = deepcopy(DESTINATIONS[record_id])
    saved.update(deepcopy(patch))
    if 'advanceOverride' in patch:
        saved['advance'] = patch['advanceOverride'] if patch['advanceOverride'] is not None else saved['advanceInherited']
    if 'singleOverride' in patch:
        saved['singleSupplement'] = {'amount': patch['singleOverride'] if patch['singleOverride'] is not None else saved['singleInherited'], 'available': True, 'source': 'destination' if patch['singleOverride'] is not None else 'global'}
    if 'paymentConfig' in patch:
        saved['paymentOverride'] = deepcopy(patch['paymentConfig'])
        saved['payment'] = deepcopy(patch['paymentConfig'] if patch['paymentConfig']['mode'] == 'override' else saved['paymentInherited'])
    for key, field in [('imageId', 'image'), ('weekendImageId', 'weekendImage')]:
        if key in patch:
            saved[field] = deepcopy(MEDIA_FIXTURE.ITEMS[patch[key]]) if patch[key] else None
    DESTINATIONS[record_id] = saved
    touch([record_id])
    return destination_row(record_id)


def destination_catalogue_usage(kind, key):
    items = []
    for record_id, row in DESTINATIONS.items():
        if kind in {'departures', 'activities'}:
            used = key in row[kind]
        elif kind == 'faq':
            used = any(item.get('globalId') == key for item in row['qna'])
        else:
            field = {'destination_cat': 'categoryId', 'niveau': 'levelId', 'destination_tag': 'tagIds'}.get(kind)
            if not field:
                raise PreviewError('Test local : catalogue inconnu.', 422)
            used = int(key or 0) in (row[field] if field == 'tagIds' else [row[field]])
        if used:
            items.append({'id': record_id, 'title': row['name']})
    return {'count': len(items), 'items': items[:20]}


def destination_catalogue_operation(params):
    record_id = int(params['id'])
    destination_row(record_id)
    operation = params['operation']
    if operation == 'catalogue':
        return {'catalogue': deepcopy(DESTINATION_CATALOGUE)}
    if operation == 'catalogue_usage':
        return destination_catalogue_usage(params.get('kind'), params.get('key', ''))
    verify_claims(params, [record_id])
    value = json.loads(params.get('input', '{}'))
    if str(value.get('version')) != str(DESTINATION_CATALOGUE['version']):
        raise PreviewError('Test local : catalogue modifié, relisez les choix.', 409)
    kind, action, key = value.get('kind'), value.get('operation'), str(value.get('key', ''))
    if kind in {'departures', 'activities', 'faq'}:
        entries = DESTINATION_CATALOGUE[kind]
    elif kind in DESTINATION_CATALOGUE['taxonomies']:
        entries = DESTINATION_CATALOGUE['taxonomies'][kind]
    else:
        raise PreviewError('Test local : catalogue inconnu.', 422)
    property_name = 'value' if kind in {'departures', 'activities'} else 'id'
    current = next((item for item in entries if str(item[property_name]) == key), None)
    usage = destination_catalogue_usage(kind, key) if key else {'count': 0, 'items': []}
    if action not in {'create', 'update', 'delete'} or action != 'create' and current is None:
        raise PreviewError('Test local : choix absent ou action invalide.', 422)
    if action == 'delete':
        if usage['count']:
            raise PreviewError('Test local : retirez d’abord ce choix des destinations liées.', 409)
        entries.remove(current)
    else:
        if kind == 'faq':
            if not isinstance(value.get('question'), str) or not value['question'].strip() or not isinstance(value.get('answer'), str):
                raise PreviewError('Test local : question invalide.', 422)
            payload = {'question': value['question'].strip(), 'answer': value['answer']}
        else:
            if not isinstance(value.get('label'), str) or not value['label'].strip():
                raise PreviewError('Test local : libellé obligatoire.', 422)
            payload = {'label': value['label'].strip()}
        if action == 'create':
            new_id = (max((int(item['id']) for items in DESTINATION_CATALOGUE['taxonomies'].values() for item in items), default=0) + 1
                      if kind in DESTINATION_CATALOGUE['taxonomies'] else 'test-choice-' + str(DESTINATION_CATALOGUE['version']))
            entries.append({property_name: new_id, **payload})
        else:
            current.update(payload)
    DESTINATION_CATALOGUE['version'] += 1
    revisions = touch(sorted({record_id, *(item['id'] for item in usage['items'])}))
    return {'catalogue': {**deepcopy(DESTINATION_CATALOGUE), 'usages': usage, 'revisions': revisions}, 'revisions': revisions}


def destination_preview(record_id):
    return BOOKING_FORM_FIXTURE.preview_destination(record_id, globals())


def destination_photos_preview(record_id):
    """Public card CSS with explicit fixture content; no remote asset or API access."""
    row = destination_row(record_id)
    documents = {}
    for variant, filename, parent_class in [('normal', 'group-trips-list', 'tp-group-trips-list'), ('weekend', 'weekend-trips', 'tp-weekend-trips')]:
        styles = ['assets/css/public/triplan-fonts.css', 'assets/css/public/triplan-design-system.css',
                  'assets/css/public/website/containers/product-carousel.css',
                  'assets/css/public/website/containers/group-trips-list.css',
                  'assets/css/public/website/containers/weekend-trips.css',
                  'assets/css/public/website/triplan-public-refined.css']
        css = '\n'.join((ROOT / stylesheet).read_text(encoding='utf-8') for stylesheet in styles)
        css = css.replace('../../fonts/', '/__test_public_fonts__/')
        custom = variant == 'weekend' and bool(row['weekendImage'])
        item = row['weekendImage'] if custom else row['image']
        crop = row['weekendImageCrop'] if custom else row['imageCrop']
        style = ''
        if crop and item and crop['attachmentId'] == item['id']:
            style = f'object-position:{crop["x"]}% {crop["y"]}%;transform-origin:{crop["x"]}% {crop["y"]}%;scale:{crop["zoom"]};'
            if 'mobile' in crop or 'tablet' in crop:
                style = ''.join(f'--tp-crop-{device}-position:{frame["x"]}% {frame["y"]}%;--tp-crop-{device}-scale:{frame["zoom"]};' for device, frame in [('base', crop), ('tablet', crop.get('tablet', crop)), ('mobile', crop.get('mobile', crop))])
                style += 'object-position:var(--tp-crop-position,var(--tp-crop-base-position));transform-origin:var(--tp-crop-position,var(--tp-crop-base-position));scale:var(--tp-crop-scale,var(--tp-crop-base-scale));'
        image = f'<img data-tp-destination-crop src="{escape(item["url"], quote=True)}" alt="Image de test locale" style="{escape(style, quote=True)}">' if item else ''
        title = escape(row['weekendTitle'] if variant == 'weekend' else row['shortTitle'])
        price = escape(str(row['price'])) + ' MAD'
        if variant == 'normal':
            card = f'<article class="tp-group-trip-list-card tp-gt-card"><div class="tp-gt-card__media">{image}</div><div class="tp-gt-card__body"><div class="tp-gt-card__tags"><span class="tp-gt-card__pill">TEST LOCAL · {row["duration"]} jours</span></div><h3 class="tp-gt-card__title">{title}</h3><div class="tp-gt-card__meta">{escape(row["accommodation"])}</div><div class="tp-gt-card__footer"><span class="tp-gt-card__price"><strong>{price}</strong></span></div></div></article>'
        else:
            card = f'<article class="tp-weekend-card"><div class="tp-weekend-card__image">{image}</div><div class="tp-weekend-card__overlay"></div><div class="tp-weekend-card__content"><p class="tp-weekend-card__date">TEST LOCAL · Dates fictives</p><h3 class="tp-weekend-card__title">{title}</h3><span class="tp-weekend-card__duration">{row["duration"]} jours</span><span class="tp-weekend-card__footer"><span class="tp-weekend-card__price"><strong>{price}</strong></span></span></div></article>'
        if variant == 'normal':
            card = '<div class="tp-group-trips-list__inner"><div class="tp-gt-section__grid">' + card + '</div></div>'
        else:
            card = '<div class="tp-weekend-trips__inner"><div class="tp-weekend-trips__viewport"><ul class="tp-weekend-trips__track" role="list"><li class="tp-weekend-trips__slide">' + card + '</li></ul></div></div>'
        # Public weekend CSS repeats its class with !important. An inline reset
        # keeps this isolated wrapper outside that page-section spacing cascade.
        documents[variant] = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'none\'; connect-src \'none\'; img-src \'self\' data:; font-src \'self\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'"><style>' + css + '</style><style>html{scrollbar-gutter:stable}html,body{min-height:0!important;height:auto!important;margin:0!important;padding:0!important;overflow:hidden;background:transparent}.tp-weekend-trips__track{justify-content:center;padding:0!important;margin:0!important}.tp-weekend-trips__viewport{overflow:visible}*,*::before,*::after{animation:none!important;transition:none!important}</style></head><body class="tp-website-page"><main inert class="' + parent_class + '" style="margin:0!important;padding:0!important;background:transparent!important">' + card + '</main></body></html>'
    return documents


def edition_row(record_id):
    record_id = int(record_id)
    if record_id not in EDITIONS:
        raise PreviewError('Test local : édition absente.', 404)
    row = deepcopy(EDITIONS[record_id])
    if not row['differentPrice']:
        row['price'] = row['destinationPrice']
    row.update(deepcopy(row['teamAssignments']))
    row['teamPlanning']['version'] = f'test-planning-{record_id}-{REVISIONS[record_id]}'
    return row


def edition_context(record_id, field):
    row = edition_row(record_id)
    if field not in EDITION_FIELDS:
        raise PreviewError('Test local : champ d’édition non raccordé.')
    source = {'advance': 'advanceOverride', 'status': 'sale_status', 'team': 'teamAssignments', **EDITION_RESOURCES}.get(field, field)
    value = deepcopy(row[source])
    options = deepcopy(EDITION_PROVIDERS.get(field, []))
    if field == 'team':
        options = deepcopy(EDITION_PEOPLE)
        for person in options:
            person['busy'] = [{'id': other['id'], 'label': other['short_title']} for other in EDITIONS.values()
                              if other['id'] != row['id'] and other['post_status'] != 'trash' and other['start'] < row['end'] and other['end'] > row['start']
                              and any(person['id'] in ids for ids in other['teamAssignments'].values())]
    return {'id': row['id'], 'field': field, 'value': value, 'options': options,
            'inherited': {'price': 850, 'advance': 350, 'singleSupplement': 200}.get(field),
            'version': f'test-cell-{row["id"]}-{field}-{REVISIONS[row["id"]]}',
            'teamOptions': [deepcopy(person) for person in EDITION_PEOPLE if any(person['id'] in ids for ids in row['teamAssignments'].values())],
            'editions': [row]}


def edition_amount(value, required=False, integer=False):
    if value == '' and not required:
        return ''
    from decimal import Decimal, InvalidOperation
    try:
        amount = Decimal(str(value))
    except InvalidOperation:
        raise PreviewError('Test local : montant invalide.')
    if not amount.is_finite() or amount < 0 or amount > 999999999 or (integer and amount != int(amount)):
        raise PreviewError('Test local : montant ou quantité invalide.')
    return int(amount) if integer else float(amount)


def save_edition_cell(params):
    record_id, field = int(params['id']), params['field']
    context = edition_context(record_id, field)
    payload = json.loads(params.get('input', '{}'))
    row = deepcopy(EDITIONS[record_id])
    affected = [record_id]
    if row['post_status'] == 'trash':
        raise PreviewError('Test local : restaurez cette édition.', 409)
    if payload.get('version') != context['version']:
        raise PreviewError('Test local : cette cellule a changé.', 409, 'edition_conflict')
    if field == 'team':
        person = next((item for item in context['options'] if item['id'] == payload.get('user')), None)
        role, operation = payload.get('role'), payload.get('action')
        if not person or role not in EDITION_ROLES or operation not in ('add', 'remove') or ('content_creator' if role == 'contentCreators' else 'accompagnateur') not in person['roles']:
            raise PreviewError('Test local : membre ou rôle invalide.')
        if operation == 'add':
            affected += [item['id'] for item in person['busy']]
            if person['busy'] and (not payload.get('confirmed') or set(payload.get('editionIds', [])) != set(affected[1:])):
                raise PreviewError('Test local : confirmez les éditions concernées.', 409)
        verify_claims(params, affected)
        for team_role, ids in row['teamAssignments'].items():
            if operation == 'add' or team_role == role:
                row['teamAssignments'][team_role] = [value for value in ids if value != person['id']]
        if operation == 'add':
            row['teamAssignments'][role].append(person['id'])
        for other_id in affected[1:]:
            for team_role, ids in EDITIONS[other_id]['teamAssignments'].items():
                EDITIONS[other_id]['teamAssignments'][team_role] = [value for value in ids if value != person['id']]
    else:
        verify_claims(params, affected)
        if field in EDITION_RESOURCES:
            links = row[EDITION_RESOURCES[field]]
            operation, index = payload.get('action'), payload.get('index')
            if operation in ('remove', 'update') and (not isinstance(index, int) or index < 0 or index >= len(links)):
                raise PreviewError('Test local : lien absent.', 409)
            if operation == 'remove':
                links.pop(index)
            elif operation in ('add', 'update'):
                provider_id = payload.get('provider', links[index]['ID'] if operation == 'update' else None)
                provider = next((item for item in EDITION_PROVIDERS[field] if item['id'] == int(provider_id or 0)), None)
                status = payload.get('status', 'Non traité')
                if not provider or status not in ('Non traité', 'En cours', 'Traité'):
                    raise PreviewError('Test local : prestataire ou statut invalide.')
                link = {'ID': provider['id'], 'name': provider['name'], 'cost': edition_amount(payload.get('cost', '')),
                        'status': status, 'organizerNote': str(payload.get('organizerNote', ''))[:10000],
                        'teamIds': payload.get('teamIds', []), 'driverId': int(payload.get('driverId') or 0),
                        'shareDriver': payload.get('shareDriver') is True, 'dispatchingSent': payload.get('dispatchingSent') is True,
                        'perPerson': payload.get('perPerson', field == 'hebergement') is True}
                if field != 'guide':
                    link['capacity'] = edition_amount(payload.get('capacity'), required=True, integer=True)
                if operation == 'add':
                    links.append(link)
                else:
                    links[index] = link
                # Domain preference switches alter only these synthetic provider fixtures.
                if payload.get('saveDefaultCapacity'):
                    provider['defaultCapacity'] = link.get('capacity')
                if payload.get('updateMaxCapacity'):
                    provider['maxCapacity'] = link.get('capacity')
                if payload.get('updatePricing'):
                    provider['cost'] = link['cost']
                    provider['pricing'] = {'amount': link['cost'], 'perPerson': link['perPerson'], 'version': f'test-price-{REVISIONS[record_id] + 1}'}
                    if field == 'transport':
                        provider['capacityQuotes'][str(link['capacity'])] = deepcopy(provider['pricing'])
                if 'defaultProvider' in payload:
                    provider['defaultProvider'] = payload['defaultProvider'] is True
            else:
                raise PreviewError('Test local : action prestataire invalide.')
        elif field == 'status':
            if payload.get('value') not in ('available', 'unavailable') or row['is_past']:
                raise PreviewError('Test local : statut invalide.')
            if payload['value'] == 'available' and not payload.get('confirmed'):
                raise PreviewError('Test local : confirmez la mise en vente.')
            row['sale_status'] = payload['value']
        elif field == 'notes':
            row['notes'] = str(payload.get('value', ''))[:10000]
        else:
            value = edition_amount(payload.get('value'), required=field == 'places', integer=field in ('places', 'advance'))
            if field == 'places' and value < row['reservations']:
                raise PreviewError('Test local : objectif inférieur aux réservations.')
            row[{'advance': 'advanceOverride'}.get(field, field)] = value
            if field == 'price':
                row['differentPrice'] = value != ''
            if field == 'places':
                row['available'] = value - row['reservations']
                row['available_insite'] = max(0, row['available'] - 2)
    EDITIONS[record_id] = row
    revisions = touch(affected)
    return {'editions': [edition_row(value) for value in affected], 'context': edition_context(record_id, field), 'revisions': revisions}


def edition_settings(record_id):
    row = edition_row(record_id)
    affected = [item for item in EDITIONS.values() if item['id'] != record_id and item['featured']]
    pricing = {}
    for name, source, inherited in [('price', 'price', row['destinationPrice']), ('advance', 'advanceOverride', row['destinationAdvance']),
                                    ('singleSupplement', 'singleSupplement', row['singleSupplementInherited']['amount'])]:
        overridden = row['differentPrice'] if name == 'price' else row[source] not in ('', None)
        pricing[name] = {'override': overridden, 'value': row[source] if overridden else None, 'inherited': inherited}
    inherited_payment = {'methods': ['online', 'transfer'], 'bank_transfer_mode': 'instant', 'source': 'destination',
                         'online_enabled': True, 'transfer_enabled': True}
    effective_payment = deepcopy(inherited_payment)
    if row['payment_config_mode'] == 'override':
        effective_payment = {'methods': deepcopy(row['payment_methods']), 'bank_transfer_mode': row['bank_transfer_mode'],
                             'source': 'edition', 'online_enabled': 'online' in row['payment_methods'],
                             'transfer_enabled': 'transfer' in row['payment_methods']}
    return {**{key: deepcopy(row[key]) for key in ('featured', 'payment_config_mode', 'payment_methods', 'bank_transfer_mode', 'customOptions')},
            'paymentInherited': inherited_payment, 'paymentEffective': effective_payment,
            'pricing': pricing, 'affectedIds': [item['id'] for item in affected],
            'affectedEditions': [{'id': item['id'], 'title': item['short_title'], 'date': item['start']} for item in affected],
            'version': f'test-settings-{record_id}-{REVISIONS[record_id]}'}


def edition_operation(params):
    record_id, operation = int(params['id']), params.get('operation')
    row = edition_row(record_id)
    if operation == 'settings_context':
        return edition_settings(record_id)
    if operation == 'trash_context':
        return {'id': record_id, 'trashed': row['post_status'] == 'trash', 'version': f'test-trash-{record_id}-{REVISIONS[record_id]}'}
    affected = [record_id]
    if operation == 'settings_save':
        context, payload = edition_settings(record_id), json.loads(params.get('input', '{}'))
        if payload.get('version') != context['version']:
            raise PreviewError('Test local : paramètres modifiés.', 409)
        if payload.get('featured'):
            affected += context['affectedIds']
        verify_claims(params, affected)
        if 'pricing' in payload:
            pricing = payload['pricing']
            if not isinstance(pricing, dict) or not pricing or set(pricing) - {'price', 'advance', 'singleSupplement'}:
                raise PreviewError('Test local : paramètres de prix invalides.', 422)
            for field, value in pricing.items():
                if not isinstance(value, dict) or set(value) != {'override', 'value'} or type(value['override']) is not bool:
                    raise PreviewError('Test local : montant incomplet.', 422)
                if value['override']:
                    amount = edition_amount(value['value'], required=True, integer=field == 'advance')
                    if field != 'advance':
                        from decimal import Decimal, ROUND_HALF_UP
                        amount = float(Decimal(str(amount)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))
                else:
                    if value['value'] is not None:
                        raise PreviewError('Test local : héritage de prix invalide.', 422)
                    amount = ''
                row[{'advance': 'advanceOverride'}.get(field, field)] = amount
                if field == 'price':
                    row['differentPrice'] = value['override']
        if payload.get('payment_config_mode', row['payment_config_mode']) not in ('inherit', 'override') or payload.get('bank_transfer_mode', row['bank_transfer_mode']) not in ('instant', 'manual_followup'):
            raise PreviewError('Test local : mode de paiement invalide.')
        for key in ('featured', 'payment_config_mode', 'payment_methods', 'bank_transfer_mode'):
            if key in payload:
                row[key] = payload[key]
        if 'custom_option_values' in payload:
            for option in row['customOptions']:
                if option['slug'] in payload['custom_option_values']:
                    values = payload['custom_option_values'][option['slug']]
                    option.update(values=values if values else option['inheritedValues'], overridden=bool(values))
        row['effective_payment_methods'] = row['payment_methods'] if row['payment_config_mode'] == 'override' else ['online', 'transfer']
        row['effective_bank_transfer_mode'] = row['bank_transfer_mode'] if row['payment_config_mode'] == 'override' else 'instant'
        for other_id in affected[1:]:
            EDITIONS[other_id]['featured'] = False
    elif operation == 'planning':
        verify_claims(params, affected)
        if params.get('version') != row['teamPlanning']['version']:
            raise PreviewError('Test local : planning modifié.', 409)
        row['teamPlanning']['published'] = params.get('published') == '1'
    elif operation in ('trash', 'restore'):
        verify_claims(params, affected)
        if params.get('version') != f'test-trash-{record_id}-{REVISIONS[record_id]}':
            raise PreviewError('Test local : édition modifiée.', 409)
        row['post_status'] = 'trash' if operation == 'trash' else 'publish'
    else:
        raise PreviewError('Test local : action d’édition non raccordée.', 405)
    EDITIONS[record_id] = row
    revisions = touch(affected)
    return {'editions': [edition_row(value) for value in affected], 'context': edition_settings(record_id), 'revisions': revisions,
            'teamPlanning': edition_row(record_id)['teamPlanning']}


def detail(row):
    result = deepcopy(row)
    person = CONTACTS[row['contact_id']]
    paid = 500 if row['payment_status'] == 'paid' else 0
    result.update({
        'status': {'slug': row['status'], 'name': row['status']},
        'unformatted_date': row['date_key'], 'edition': row.get('activity_id') or row['whatsapp_edition_id'],
        'option': row.get('option', ''), 'item_link': row.get('item_link', ''),
        'inside_notes': row['sales_note'], 'notes': 'Test — préférence client fictive.',
        'date_and_time': row['reservation_date'] + ' 10:30:00',
        'payment': {'payment_status': row['payment_status'], 'net_amount': paid, 'transactions': [{
            'id': row['id'] + 5000, 'amount': paid, 'currency': 'MAD', 'payment_method': 'transfer',
            'target_account': 'triplan', 'status': 'confirmed', 'created_at': '2026-11-15 10:30:00',
            'transaction_ref': 'TEST-ONLY-TRANSACTION', 'executer': 'Test Agent',
        }] if paid else []},
        'related_records': [deepcopy(other) for other in LEADS
                            if other['family']['root_id'] == row['family']['root_id'] and other['id'] != row['id']],
        'related_email_logs': [{'id': 1, 'subject': 'Test — confirmation fictive',
                                'created_at': '2026-11-15 10:30:00', 'status_label': 'Envoyé',
                                'source_label': 'Test local'}],
        'whatsapp_history': {'total': 1, 'rows': [{'id': 2, 'template_name': 'Test — rappel fictif',
                                                'created_at': '2026-11-16 10:30:00',
                                                'status': 'delivered', 'trigger_source': 'Test local'}]},
        'lead_data': {'contact_id': row['contact_id'], 'table': deepcopy(row),
                      'values': {**{key: person.get(key, '') for key in ('first_name', 'last_name', 'email', 'phone', 'gender', 'birthday', 'cin', 'city')},
                                 'client_note': person.get('notes', ''), 'explicit_source': 'Test local',
                                 **row.get('additional_values', {})},
                      'metadata': [{'key': 'source', 'label': 'Source', 'value': 'Test local uniquement'}],
                      'is_hike_destination': True, 'activity_type_choices': row.get('activity_type_choices', [])},
        'evaluation_status_label': 'Non demandée',
        # Representative projected actions for read-only menu/keyboard checks.
        # This local server deliberately does not implement message delivery.
        'available_email_actions': [] if row['post_status'] == 'trash' else [
            {'key': 'booking_customer', 'label': 'Test — E-mail de réservation'},
            {'key': 'payment_received_customer', 'label': 'Test — E-mail de paiement reçu'},
        ],
        'available_whatsapp_actions': [] if row['post_status'] == 'trash' else [
            {'key': 'evaluation_request', 'label': 'Test — WhatsApp d’évaluation'},
        ],
    })
    if row['id'] in {1002, 1006}:
        for transaction in result['payment']['transactions']:
            transaction.update({'provider': 'payzone', 'payment_method': 'online',
                                'payment_method_label': 'Carte bancaire',
                                'transaction_ref': 'TEST-LOCAL-PAYZONE-CHARGE'})
    if 'synthetic_transactions' in row:
        result['payment']['transactions'] = deepcopy(row['synthetic_transactions'])
        result['payment']['net_amount'] = float(sum(item['amount'] for item in row['synthetic_transactions']))
    return LEAD_EXTRAS_FIXTURE.decorate(result, row, globals())


def payzone_snapshot(row):
    """Read-only visual fixture; no provider request or refund write is implemented."""
    context = {'lead_id': row['id'], 'charges': [], 'enabled': True,
               'has_related_leads': False, 'configuration_error': ''}
    if row['id'] in {1002, 1006}:
        travelers = [item for item in LEADS if item['id'] in {1002, 1006}]
        context['has_related_leads'] = True
        context['charges'] = [{
            'id': 'TEST-LOCAL-PAYZONE-CHARGE', 'currency': 'MAD', 'blocked': False,
            'duplicate_capture': False,
            'requests': [{'status': 'declined', 'amount': 100,
                          'message': 'TEST LOCAL — exemple refusé, aucun remboursement réel.'}],
            'leads': [{'lead_id': item['id'], 'name': item['first_name'] + ' ' + item['last_name'],
                       'available': detail(item)['payment']['net_amount'],
                       'selectable': detail(item)['payment']['net_amount'] > 0,
                       'current': item['id'] == row['id']} for item in travelers],
        }]
    return {'context': context, 'payment': detail(row)['payment'], 'lead': {'id': row['id']}}


def list_response(params):
    rows = [row for row in deepcopy(LEADS) if row['item_type'] == params.get('lead_type', 'group_trip')]
    status = params.get('status', '')
    rows = [row for row in rows if (row['post_status'] == 'trash') == (status == 'trash')]
    total = len(rows)
    if status and status != 'trash':
        rows = [row for row in rows if row['status'] in status.split(',')]
    payment = params.get('payment_status', '')
    if payment:
        rows = [row for row in rows if row['payment_status'] in payment.split(',')]
    search = params.get('search', '').casefold()
    if search:
        rows = [row for row in rows if search in ' '.join(str(value) for value in row.values()).casefold()]
    aliases = {'full_name': 'last_name', 'paid': 'payment_status', 'date': 'date_key', 'reservation_date': 'reservation_date_key'}
    for name, raw in params.items():
        if not name.startswith('col_filter_') or not raw:
            continue
        key = name[len('col_filter_'):]
        key = aliases.get(key, key)
        try:
            criteria = json.loads(raw)
        except (TypeError, json.JSONDecodeError):
            criteria = {'values': [raw], 'type': 'text'}
        if not isinstance(criteria, dict):
            criteria = {'values': [str(criteria)], 'type': 'text'}
        if criteria.get('type') == 'date-range':
            low, high = criteria.get('start', ''), criteria.get('end', '')
            rows = [row for row in rows if (not low or str(row.get(key, '')) >= low)
                    and (not high or str(row.get(key, '')) <= high)]
        else:
            values = [str(value).casefold() for value in criteria.get('values', [criteria.get('value', '')]) if value != '']
            if values:
                if criteria.get('type') in {'multi-select', 'select'}:
                    rows = [row for row in rows if str(row.get(key, '')).casefold() in values]
                else:
                    rows = [row for row in rows if any(value in str(row.get(key, '')).casefold() for value in values)]
    sort_key = aliases.get(params.get('order_col'), params.get('order_col', 'id'))
    rows.sort(key=lambda row: row.get(sort_key, ''), reverse=params.get('order_dir', 'DESC') == 'DESC')
    start, length = max(0, int(params.get('start', 0))), min(200, max(1, int(params.get('length', 20))))
    return {'draw': int(params.get('draw', 1)), 'recordsTotal': total, 'recordsFiltered': len(rows), 'data': rows[start:start + length]}


def contact(row):
    return {'id': row['contact_id'], 'first_name': row['first_name'], 'last_name': row['last_name'],
            'email': row['email'], 'phone': row['phone'], 'phone_national': '600000000', 'phone_country_code': '+212',
            'gender': row['gender'], 'age': row['age'], 'birthday': '15/04/1995', 'city': 'Test — Rabat',
            'address': 'Test — adresse fictive', 'status': 'client', 'status_label': 'Client',
            'reward_points': 75, 'lead_count': 1, 'marketing_consent': False, 'email_verified': True,
            'blacklist': row['blacklist'], 'contact_types': ['particulier'], 'notes': 'Test — contact fictif.',
            'blacklist_reason': row['blacklist_reason'], 'inside_notes': '', 'cin': 'TEST0001', 'zip_code': '10000',
            'company': '', 'position': '',
            'created_at': '01/11/2026'}


CONTACTS = {row['contact_id']: contact(row) for row in LEADS}
for person in CONTACTS.values():
    person['contact_phones'] = [{'id': f"phone-{person['id']}-personal", 'label': 'Test — Personnel', 'country_code': '+212', 'number': '600000000', 'whatsapp': True}]
    person['contact_emails'] = [{'id': f"email-{person['id']}-personal", 'label': 'Test — Personnel', 'email': person['email'], 'primary': True}]
    person['linked_user_id'] = 500000 + person['id']
    person['user_email'] = f"login-{person['id']}@example.test"
for contact_id in (2001, 2002):
    CONTACTS[contact_id]['contact_phones'].append({'id': f'phone-{contact_id}-work', 'label': 'Test — Travail', 'country_code': '+33', 'number': str(612300000 + contact_id), 'whatsapp': False})
    CONTACTS[contact_id]['contact_emails'].append({'id': f'email-{contact_id}-work', 'label': 'Test — Travail', 'email': f'work-{contact_id}@example.test', 'primary': False})
HISTORY_RESTORES = {}


def contact_projection(person):
    """Mirror the server's read-only reconciliation of legacy scalar edits."""
    result = deepcopy(person)
    for kind, flag in (('phones', 'whatsapp'), ('emails', 'primary')):
        rows = result['contact_' + kind]
        selected = person.get('phone', '') if kind == 'phones' else person.get('email', '').lower()
        for row in rows:
            value = row['country_code'] + row['number'] if kind == 'phones' else row['email'].lower()
            row[flag] = bool(selected and value == selected)
        if selected and not any(row[flag] for row in rows):
            row = {'id': 'legacy-' + kind + '-' + hashlib.sha256(selected.encode()).hexdigest()[:20], 'label': '', flag: True}
            row.update({'country_code': person['phone_country_code'], 'number': person['phone_national']} if kind == 'phones' else {'email': person['email']})
            rows.append(row)
    state = [person.get(key) for key in ('contact_phones', 'contact_emails', 'phone', 'phone_national', 'phone_country_code', 'email')]
    result['channels_version'] = hashlib.sha256(json.dumps(state, sort_keys=True).encode()).hexdigest()
    return result


def validate_channels(params, person):
    if not any(key in params for key in ('contact_phones', 'contact_emails')):
        return None
    if params.get('channels_version') != contact_projection(person)['channels_version']:
        raise PreviewError('Test local : les coordonnées ont changé. Relisez le contact.', 409)
    codes = {'+212', '+33', '+34', '+32', '+41', '+44', '+49', '+39', '+31', '+1', '+971', '+966', '+974', '+216', '+213', '+222', '+221'}
    clean = {}
    for kind, flag in (('phones', 'whatsapp'), ('emails', 'primary')):
        try:
            rows = json.loads(params.get('contact_' + kind, 'null'))
        except (TypeError, ValueError):
            rows = None
        if not isinstance(rows, list) or len(rows) > 20:
            raise PreviewError('Test local : listes de coordonnées invalides.', 422)
        ids, values, selected, normalized = set(), set(), 0, []
        required = {'id', 'label', 'country_code', 'number', 'whatsapp'} if kind == 'phones' else {'id', 'label', 'email', 'primary'}
        for item in rows:
            if not isinstance(item, dict) or set(item) != required or not isinstance(item['id'], str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}', item['id']) or item['id'] in ids or not isinstance(item['label'], str) or len(item['label']) > 80 or type(item[flag]) is not bool:
                raise PreviewError('Test local : coordonnée invalide.', 422)
            row = deepcopy(item)
            if kind == 'phones':
                if not isinstance(row['number'], str) or row['country_code'] not in codes:
                    raise PreviewError('Test local : téléphone invalide.', 422)
                number = re.sub(r'[\s()-]', '', row['number'])
                if not re.fullmatch(r'[0-9]{9,10}', number):
                    raise PreviewError('Test local : téléphone invalide.', 422)
                row['number'] = number[1:] if len(number) == 10 and number.startswith('0') else number
                value = row['country_code'] + row['number']
            else:
                if not isinstance(row['email'], str) or len(row['email']) > 254 or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', row['email'].strip()):
                    raise PreviewError('Test local : email invalide.', 422)
                row['email'] = value = row['email'].strip().lower()
            if value in values:
                raise PreviewError('Test local : coordonnée en double.', 422)
            ids.add(row['id']); values.add(value); selected += int(row[flag]); normalized.append(row)
        if rows and selected != 1:
            raise PreviewError('Test local : choisissez une seule coordonnée principale.', 422)
        clean['contact_' + kind] = normalized
    return clean


def synthetic_record_history(params):
    """Exercise revision reads/restores solely against synthetic in-memory fixtures."""
    target = object_id(params.get('object_id'))
    kind = params.get('object_type')
    valid = target in CONTACTS if kind == 'contact' else kind == 'lead' and any(row['id'] == target for row in LEADS)
    if not valid:
        raise PreviewError('Test local : type de fiche invalide.')
    current = CONTACTS[target] if kind == 'contact' else next(row for row in LEADS if row['id'] == target)
    note_key = 'notes' if kind == 'contact' else 'sales_note'
    note_path = 'meta:contact_notes' if kind == 'contact' else 'meta:lead_inside_notes'
    protected_path = 'meta:contact_status' if kind == 'contact' else 'meta:lead_payment_status'
    versions = [{'id': target * 100 + number, 'object_id': target, 'object_type': kind,
                 'object_title': f'Test — fiche {target}', 'actor_id': 999999, 'actor_name': 'Test Agent',
                 'source': 'ajax:save_' + kind, 'created_at': f'2026-11-17 10:{number:02}:00',
                 'action': 'concurrent' if number == 32 else 'updated', 'changed_count': 2,
                 '_note': f'Test — note de la révision {number}.'} for number in range(35, 0, -1)]
    versions = list(reversed(HISTORY_RESTORES.get((kind, target), []))) + versions
    for index, row in enumerate(versions):
        row['is_current'] = index == 0
    public = lambda row: {key: value for key, value in row.items() if not key.startswith('_')}
    operation = params.get('operation')
    if operation == 'record_list':
        cursor = int(params.get('cursor') or 0)
        selected = [row for row in versions if not cursor or row['id'] < cursor]
        page = selected[:30]
        return {'items': [public(row) for row in page], 'cursor': page[-1]['id'] if len(selected) > 30 else None}
    version = next((row for row in versions if row['id'] == int(params.get('version_id', 0))), None)
    if not version:
        raise PreviewError('Test local : version absente.', 404)
    if operation == 'record_version':
        return {**public(version), 'title': version['object_title'], 'deleted': False, 'can_restore': current.get('post_status') != 'trash',
                'concurrent': version['action'] == 'concurrent',
                'fields': [
                    {'key': note_path, 'paths': [note_path], 'section': 'Notes', 'label': 'Note',
                     'value': version['_note'], 'previous_value': 'Test — note précédente.',
                     'current_value': current.get(note_key, ''), 'changed': True,
                     'different': current.get(note_key, '') != version['_note']},
                    {'key': protected_path, 'paths': [protected_path], 'section': 'Statut', 'label': 'Statut protégé',
                     'value': 'Test — statut historique', 'previous_value': 'Test — statut précédent',
                     'current_value': str(current.get('payment_status' if kind == 'lead' else 'status', '')),
                     'changed': True, 'different': True}]}
    if operation not in {'preview', 'restore'} or params.get('side') != 'after':
        raise PreviewError('Test local : opération historique non prise en charge.', 405)
    fingerprint = hashlib.sha256(json.dumps([current, REVISIONS[target]], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    changes = {protected_path: {'label': 'Statut protégé', 'before_display': str(current.get('status', '')),
                               'after_display': 'Test — statut historique', 'restorable': False,
                               'reason': 'Champ métier protégé : utilisez l’éditeur de la fiche.'}}
    if current.get(note_key, '') != version['_note']:
        changes[note_path] = {'label': 'Note', 'before_display': current.get(note_key, ''),
                              'after_display': version['_note'], 'restorable': True, 'reason': ''}
    if operation == 'preview':
        return {'version_id': version['id'], 'object_id': target, 'side': 'after', 'fingerprint': fingerprint, 'changes': changes}
    verify_claims(params, [target])
    if current.get('post_status') == 'trash':
        raise PreviewError('Test local : fiche dans la corbeille.', 409)
    if params.get('fingerprint') != fingerprint:
        raise PreviewError('Test local : la fiche a changé depuis l’aperçu.', 409)
    paths = json.loads(params.get('paths', '[]'))
    if not isinstance(paths, list) or paths != [note_path] or note_path not in changes:
        raise PreviewError('Test local : champ non restaurable.')
    current[note_key] = version['_note']
    restored = {**version, 'id': max(row['id'] for row in versions) + 1, 'action': 'restored',
                'source': 'crm:restore:after', 'restored_from': version['id'], 'created_at': '2026-11-17 11:30:00'}
    HISTORY_RESTORES.setdefault((kind, target), []).append(restored)
    touch([target])
    return {'version_id': restored['id'], 'object_id': target, 'restored_fields': 1}


class PreviewError(Exception):
    def __init__(self, message, status=400, code='LOCAL_PREVIEW_ERROR'):
        super().__init__(message)
        self.status, self.code = status, code


def object_id(value):
    try:
        result = int(value)
    except (TypeError, ValueError):
        raise PreviewError('Test local : identifiant invalide.')
    if result not in REVISIONS:
        raise PreviewError('Test local : fiche absente.', 404)
    return result


def public_presence(record_id, token):
    lease = LEASES.get(record_id)
    if lease and lease['expires'] <= monotonic():
        LEASES.pop(record_id, None)
        lease = None
    return {'id': record_id, 'revision': REVISIONS[record_id], 'owner_id': 999999 if lease else 0,
            'owner_name': 'Test Agent' if lease else '', 'initials': 'TA' if lease else '',
            'owned': bool(lease and lease['token'] == token),
            'expires_in': max(0, int(lease['expires'] - monotonic())) if lease else 0}


def presence(params):
    operation, token = params.get('operation'), params.get('token', '')
    if not token or len(token) > 200:
        raise PreviewError('Test local : jeton de session invalide.')
    if operation == 'poll':
        ids = [object_id(value) for value in json.loads(params.get('ids', '[]'))]
        renew = [object_id(value) for value in json.loads(params.get('renew', '[]'))]
        for record_id in renew:
            if public_presence(record_id, token)['owned']:
                LEASES[record_id]['expires'] = monotonic() + TTL
        return {'records': {str(record_id): public_presence(record_id, token) for record_id in ids}, 'cursor': sum(REVISIONS.values()), 'ttl': TTL}
    record_id = object_id(params.get('object_id'))
    if operation == 'edition':
        return {'edition': edition_row(record_id), 'revision': REVISIONS[record_id], 'record': public_presence(record_id, token)}
    row = public_presence(record_id, token)
    if operation == 'takeover' or operation == 'acquire' and (not row['owner_id'] or row['owned']):
        LEASES[record_id] = {'token': token, 'expires': monotonic() + TTL}
    elif operation == 'release' and row['owned']:
        LEASES.pop(record_id, None)
    elif operation not in {'acquire', 'release'}:
        raise PreviewError('Test local : action de collaboration invalide.')
    return {'record': public_presence(record_id, token)}


def verify_claims(params, ids):
    claims = json.loads(params.get('_crm_presence', '{}'))
    for record_id in ids:
        claim = claims.get(str(record_id), {})
        if not public_presence(record_id, claim.get('token', ''))['owned'] or claim.get('revision') != REVISIONS[record_id]:
            raise PreviewError('Test local : la fiche a changé ou la modification appartient à un autre onglet.', 409, 'record_presence_conflict')


def verify_claims_or_free(params, ids):
    """RecordPresence: a write without a claim passes only while nobody holds the record."""
    claims = json.loads(params.get('_crm_presence', '{}'))
    for record_id in ids:
        if claims.get(str(record_id), {}).get('token'):
            verify_claims(params, [record_id])
        elif LEASES.get(record_id, {}).get('expires', 0) > monotonic():
            raise PreviewError('Cette fiche est en cours de modification. Ouvrez-la pour demander la main.', 409, 'record_presence_conflict')


def touch(ids):
    for record_id in ids:
        REVISIONS[record_id] += 1
    return {str(record_id): REVISIONS[record_id] for record_id in ids}


def save_lead(params):
    lead_id = object_id(params.get('lead_id'))
    row = next((item for item in LEADS if item['id'] == lead_id), None)
    if not row:
        raise PreviewError('Test local : lead absent.', 404)
    ids = [lead_id, row['contact_id']]
    verify_claims(params, ids)
    status, payment = params.get('status', row['status']), params.get('payment_status', row['payment_status'])
    if (status not in STATUSES and not (status == 'delivered' and row['item_type'] == 'product')) or payment not in PAYMENTS:
        raise PreviewError('Test local : statut invalide.')
    booking = None
    if row['item_type'] == 'activity' and 'activity' in params:
        # Mirrors ActivityLeadBooking: a known activity, a real date and one of its options.
        activity_id = int(params.get('activity')) if str(params.get('activity', '')).isdigit() else 0
        if activity_id not in ACTIVITIES:
            raise PreviewError('Choisissez une activité publiée.', 422)
        option, options = params.get('option', ''), ACTIVITIES[activity_id][1]
        kept = activity_id == row['activity_id'] and option == row['option']
        if not kept and (option not in options if options else option != ''):
            raise PreviewError('Choisissez une option de cette activité.' if options else 'Cette activité n’a pas d’option.', 422)
        try:
            if len(params.get('activity_date', '')) != 10:
                raise ValueError
            date.fromisoformat(params.get('activity_date', ''))
        except ValueError:
            raise PreviewError('Choisissez une date valide pour l’activité.', 422)
        booking = {'activity_id': activity_id, 'option': option, 'short_title': ACTIVITIES[activity_id][0],
                   'date_key': params['activity_date'], 'item_link': f'/activite/test-{activity_id}/'}
    changes = json.loads(params.get('lead_data_changes', '{}'))
    if not isinstance(changes, dict):
        raise PreviewError('Test local : données complémentaires invalides.')
    if row['item_type'] == 'youvip' and ('date_start' in changes or 'date_end' in changes):
        # Mirrors LeadPanelData::prepare: the return follows the departure.
        current = row.get('additional_values', {})
        start, end = changes.get('date_start', current.get('date_start', '')), changes.get('date_end', current.get('date_end', ''))
        if start and end and end < start:
            raise PreviewError('La date de retour doit suivre la date de départ.', 422)
    for source, target in {'short_title': 'short_title', 'date': 'date_key', 'depart': 'departure', 'notes': 'sales_note',
                           'single_status': 'single_status', 'reason': 'cancelation_reason', 'blacklist_reason': 'blacklist_reason'}.items():
        if source in params:
            row[target] = params[source]
    if params.get('edition_id'):
        row['whatsapp_edition_id'] = int(params['edition_id'])
    if booking:
        row.update(booking)
    row['date'] = '/'.join(reversed(row['date_key'].split('-')))
    row['status'], row['payment_status'], row['paid'] = status, payment, payment == 'paid'
    row['blacklist'] = params.get('blacklist') == '1'
    person = CONTACTS[row['contact_id']]
    person['blacklist'], person['blacklist_reason'] = row['blacklist'], row['blacklist_reason']
    row.setdefault('additional_values', {}).update(changes)
    for key, value in changes.items():
        if key in person:
            person[key] = value
        if key in row:
            row[key] = value
    return {'message': 'Test local — modifications fictives enregistrées en mémoire.'}, touch(ids)


def save_contact(params):
    contact_id = object_id(params.get('contact_id'))
    verify_claims(params, [contact_id])
    person = deepcopy(CONTACTS[contact_id])
    channels = validate_channels(params, person)
    previous_email = person['email']
    contact_types = json.loads(params['contact_types']) if 'contact_types' in params else person['contact_types']
    if not isinstance(contact_types, list):
        raise PreviewError('Test local : types de contact invalides.')
    for key in ('first_name', 'last_name', 'email', 'notes', 'inside_notes', 'city', 'cin', 'birthday', 'zip_code', 'company', 'position', 'status', 'blacklist_reason'):
        if key in params:
            person[key] = params[key]
    if 'adress' in params:
        person['address'] = params['adress']
    for key in ('blacklist', 'marketing_consent', 'email_verified'):
        if key in params:
            person[key] = params[key] == '1'
    if 'contact_types' in params:
        person['contact_types'] = contact_types
    if 'gender' in params:
        person['gender'] = params['gender']
    if 'phone' in params:
        person['phone_national'], person['phone_country_code'] = params['phone'], params.get('country_code', '+212')
        person['phone'] = person['phone_country_code'] + person['phone_national']
    if channels is not None:
        person.update(channels)
        phone = next((item for item in channels['contact_phones'] if item['whatsapp']), {})
        email = next((item for item in channels['contact_emails'] if item['primary']), {})
        person.update(phone_national=phone.get('number', ''), phone_country_code=phone.get('country_code', ''),
                      phone=phone.get('country_code', '') + phone.get('number', ''), email=email.get('email', ''))
        if person['email'].lower() != previous_email.lower():
            person['email_verified'] = False
            person.pop('email_not_owner', None)
    CONTACTS[contact_id] = person
    for row in LEADS:
        if row['contact_id'] == contact_id:
            for key in ('first_name', 'last_name', 'email', 'phone', 'blacklist', 'blacklist_reason'):
                row[key] = person.get(key, '')
            row['sex'] = person.get('gender', '')
    return {'contact': contact_projection(person), 'message': 'Test local — contact fictif enregistré en mémoire.'}, touch([contact_id])


def lead_contact_operation(params):
    lead_id = object_id(params.get('lead_id'))
    row = next((item for item in LEADS if item['id'] == lead_id), None)
    if not row or row['post_status'] == 'trash':
        raise PreviewError('Test local : lead indisponible.', 404)
    if params.get('operation') == 'search':
        query = params.get('query', '').strip().lower()
        matches = [person for person in CONTACTS.values() if len(query) >= 2 and query in ' '.join(str(person.get(key, '')) for key in ('first_name', 'last_name', 'email', 'phone')).lower()]
        start = max(0, int(params.get('page', 1)) - 1) * 20
        items = []
        for person in matches[start:start + 20]:
            identity = {key: person.get(key, '') for key in ('first_name', 'last_name', 'email', 'gender', 'birthday', 'cin', 'zip_code')}
            identity.update(phone=person['phone_national'], country_code=person['phone_country_code'], adress=person['address'], contact_city=person['city'])
            if re.fullmatch(r'\d{2}/\d{2}/\d{4}', identity['birthday']):
                day, month, year = identity['birthday'].split('/'); identity['birthday'] = f'{year}-{month}-{day}'
            items.append({'id': person['id'], 'label': person['first_name'] + ' ' + person['last_name'], 'identity': identity})
        return {'items': items, 'more': len(matches) > start + 20}, None
    if params.get('operation') != 'save':
        raise PreviewError('Test local : opération inconnue.', 422)
    target = object_id(params.get('contact_id'))
    previous = row['contact_id']
    if target not in CONTACTS:
        raise PreviewError('Test local : contact absent.', 404)
    ids = sorted({lead_id, previous, target})
    verify_claims(params, ids)
    if str(previous) != str(params.get('expected_contact_id')):
        raise PreviewError('Test local : le contact lié a changé. Relisez le lead.', 409)
    row['contact_id'] = target
    for key in ('first_name', 'last_name', 'email', 'phone', 'blacklist', 'blacklist_reason'):
        row[key] = CONTACTS[target].get(key, '')
    row['sex'] = CONTACTS[target].get('gender', '')
    for contact_id in {previous, target}:
        CONTACTS[contact_id]['lead_count'] = sum(item['contact_id'] == contact_id for item in LEADS)
    revisions = touch(ids)
    return {'lead_id': lead_id, 'contact_id': target, 'previous_contact_id': previous, 'revisions': revisions}, revisions


def workspace_preferences(params):
    if params.get('operation', 'read') == 'read':
        return {'sections': deepcopy(WORKSPACE_SECTIONS)}
    if params.get('operation') != 'save' or str(params.get('user_id')) != '999999':
        raise PreviewError('Test local : compte ou opération de préférences invalide.', 403)
    patch = json.loads(params.get('patch', 'null'))
    if not isinstance(patch, dict) or not patch or len(params['patch']) > 8192:
        raise PreviewError('Test local : préférences invalides.', 422)
    for kind, sections in patch.items():
        if kind not in WORKSPACE_SECTION_NAMES or not isinstance(sections, dict) or not sections or any(name not in WORKSPACE_SECTION_NAMES[kind] or type(value) is not bool for name, value in sections.items()):
            raise PreviewError('Test local : section ou état de préférence invalide.', 422)
    for kind, sections in patch.items():
        WORKSPACE_SECTIONS.setdefault(kind, {}).update(sections)
    return {'sections': deepcopy(WORKSPACE_SECTIONS)}


def navigation():
    def link(title, page, icon, query=None):
        suffix = '?tab=' + query if query else ''
        return {'type': 'url', 'title': title, 'page': page, 'href': '/CRM/' + page + suffix, 'icon': 'fa-solid fa-' + icon,
                'query': {'tab': query} if query else {}, 'show_title': True}
    def action(title, target, icon, show_title=True):
        return {'type': 'action', 'title': title, 'target': target, 'icon': 'fa-solid fa-' + icon, 'show_title': show_title}
    return {'desktop': [
        {'type': 'submenu', 'title': 'Tableaux de bord', 'icon': 'fa-solid fa-chart-column', 'children': [
            link('Vue d’ensemble', 'dashboard', 'chart-line'), link('Leads', 'dashboard-lead', 'chart-pie'), link('Sales', 'dashboard-sales', 'chart-line'),
            link('Marketing', 'dashboard-marketing', 'bullhorn'), link('Évaluations','evaluations','star')]},
        {'type': 'submenu', 'title': 'Relation client', 'icon': 'fa-solid fa-users', 'children': [
            {'type': 'submenu', 'title': 'Leads', 'icon': 'fa-solid fa-address-book', 'children': [
                link('Voyages de groupe', 'leads', 'plane', 'groupTrip'), link('Activités', 'leads', 'mountain', 'activity'),
                link('Newsletter', 'leads', 'envelope', 'cold')]},
            link('Favoris clients', 'wishlists', 'heart'),
            link('Demandes de blacklist', 'blacklist-requests', 'user-shield'),
            link('Doublons clients', 'client-duplicates', 'user-group'),
            # Contact collections per segment (#636).
            {'type': 'submenu', 'title': 'Contacts', 'icon': 'fa-solid fa-id-card', 'children': [
                {'type': 'url', 'title': title, 'page': 'crm-contacts', 'href': '/CRM/crm-contacts?segment=' + segment, 'icon': 'fa-solid fa-' + icon,
                 'query': {'segment': segment}, 'show_title': True}
                for title, segment, icon in (('Particuliers (B2C)', 'particulier', 'user'), ('Entreprises (B2B)', 'entreprise', 'building'), ('Contacts prestataires', 'prestataire', 'address-card'))]}]},
        {'type': 'submenu', 'title': 'Organisation', 'icon': 'fa-solid fa-calendar-days', 'children': [
            link('Éditions', 'editions', 'calendar-days'), link('Prestataires', 'prestataires', 'bus')]},
        {'type': 'submenu', 'title': 'Catalogue', 'icon': 'fa-solid fa-compass', 'children': [
            link('Destinations', 'destination', 'location-dot'), link('Activités', 'activities', 'person-hiking'), link('Formulaires de réservation', 'destination-form', 'list-check')]},
        {'type':'submenu','title':'Configuration','icon':'fa-solid fa-gear','children':[link('Tâches','tasks','list-check'),link('Types de tâches','task-types','sliders'),link('Utilisateurs','users','users'),link('Menus','menu-builder','bars'),link('Mon profil','profile','user'),link('Mon calendrier','calendar','calendar-days')]},
    ],
    # Saved header and mobile surfaces shaped like the staging administrator menu (#623).
    'header': [action('Créer', 'create', 'plus'), action('Menu', 'toggle-nav', 'bars', False)],
    'mobile': [dict(link('Calendrier', 'editions', 'calendar-days'), show_title=False), action('Menu', 'toggle-nav', 'bars', False),
               {'type': 'submenu', 'title': 'Créer', 'icon': 'fa-solid fa-plus', 'show_title': False, 'children': [action('Lead', 'create:lead', 'address-book'), action('Contact', 'create:contact', 'id-card')]},
               {'type': 'submenu', 'title': 'Leads', 'icon': 'fa-solid fa-address-book', 'show_title': False, 'children': [link('Voyages de groupe', 'leads', 'plane', 'groupTrip'), link('Activités', 'leads', 'mountain', 'activity'),
                link('Newsletter', 'leads', 'envelope', 'cold')]},
               {'type': 'submenu', 'title': 'Tableaux de bord', 'icon': 'fa-solid fa-chart-column', 'show_title': False, 'children': [link('Vue d’ensemble', 'dashboard', 'chart-line')]},
               dict(link('Évaluations', 'evaluations', 'star'), show_title=False)],
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BUNDLE), **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Triplan-Preview', 'synthetic-test-data-only')
        super().end_headers()

    def send_json(self, data, status=200, success=True, revisions=None):
        payload = json.dumps({'success': success, 'data': data}, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        if revisions is not None:
            self.send_header('X-Triplan-Record-Revisions', json.dumps(revisions))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        if urlsplit(self.path).path != '/wp-admin/admin-ajax.php':
            self.send_json({'message': 'Test local : écriture interdite.'}, 405, False)
            return
        length = int(self.headers.get('Content-Length', '0'))
        if length < 0 or length > 1048576:
            self.send_json({'message': 'Test local : requête trop volumineuse.'}, 413, False)
            return
        body = self.rfile.read(length)
        content_type = self.headers.get('Content-Type', '')
        if content_type.startswith('multipart/form-data'):
            message = BytesParser(policy=email_policy).parsebytes(('Content-Type: ' + content_type + '\r\nMIME-Version: 1.0\r\n\r\n').encode('ascii') + body)
            if not message.is_multipart():
                self.send_json({'message': 'Test local : formulaire invalide.'}, 400, False)
                return
            params, files = {}, []
            for part in message.iter_parts():
                if part.get_filename() is not None:
                    files.append({'name': part.get_filename(), 'size': len(part.get_payload(decode=True) or b'')})
                    continue
                name = part.get_param('name', header='content-disposition')
                if name:
                    params[name] = (part.get_payload(decode=True) or b'').decode('utf-8')
            if files and (params.get('action'), params.get('operation')) != ('triplan_next_provider', 'save'):
                self.send_json({'message': 'Test local : téléversement de fichier non raccordé.'}, 422, False)
                return
            if files:
                params['__files'] = files
        else:
            params = {key: values[-1] for key, values in parse_qs(body.decode('utf-8'), keep_blank_values=True).items()}
        self.api(params)

    def do_GET(self):
        parsed = urlsplit(self.path)
        if parsed.path.startswith('/__test_public_fonts__/'):
            font_root = (ROOT / 'assets/fonts').resolve()
            target = (font_root / unquote(parsed.path.removeprefix('/__test_public_fonts__/'))).resolve()
            if target.parent != font_root or target.suffix != '.woff2' or not target.is_file():
                self.send_error(404)
                return
            payload = target.read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'font/woff2')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        media = MEDIA_FIXTURE.media_image(parsed.path)
        if media:
            mime, payload = media
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if parsed.path == '/__qa__/crm-next-resize':
            payload = (ROOT / 'tests/browser/crm-next-resize.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        if parsed.path == '/wp-admin/admin-ajax.php':
            self.api({key: values[-1] for key, values in parse_qs(parsed.query).items()})
            return
        if parsed.path == '/' or parsed.path.startswith('/CRM/'):
            self.document(parsed)
            return
        if parsed.path.startswith('/assets/crm-next/'):
            relative = unquote(parsed.path[len('/assets/crm-next/'):])
            target = (BUNDLE / relative).resolve()
            if not target.is_relative_to(BUNDLE.resolve()) or not target.is_file():
                self.send_error(404)
                return
            self.path = '/' + relative
            super().do_GET()
            return
        self.send_error(404)

    def base_url(self):
        # The page's own loopback origin, so saved links pass safeHref() at localhost too (#1017).
        host = (self.headers.get('Host') or '') if self.headers else ''
        if not re.fullmatch(r'(?:127\.0\.0\.1|localhost):\d{1,5}', host):
            host = f'127.0.0.1:{self.server.server_port}'
        return f'http://{host}/CRM/'

    def document(self, parsed):
        query = {key: values[-1] for key, values in parse_qs(parsed.query).items()}
        page = parsed.path.removeprefix('/CRM/').strip('/') or 'leads'
        titles = {'home': 'Accueil', 'leads': 'Leads · Test local', 'editions': 'Éditions · Test local', 'activities': 'Activités · Test local', 'contacts': 'Contacts · Test local',
                  'wishlists': 'Favoris clients · Test local', 'blacklist-requests': 'Demandes de blacklist · Test local', 'client-duplicates': 'Doublons clients · Test local', 'tasks': 'Tâches · Test local', 'task-types': 'Types de tâches · Test local', 'team-evaluation': 'Évaluation équipe', 'crm-contacts': {'entreprise': 'Contacts B2B', 'prestataire': 'Contacts prestataires'}.get(query.get('segment'), 'Contacts B2C')}
        config = {'ajaxUrl': '/wp-admin/admin-ajax.php', 'nonce': NONCE, 'presenceNonce': NONCE, 'richNonce': NONCE, 'historyNonce': NONCE, 'canViewRevisions': True, 'canManageRecords': True, 'finance': {'methods': [{'slug': 'cash', 'label': 'Espèces', 'enabled': True}, {'slug': 'transfer', 'label': 'Virement', 'enabled': True}], 'targets': [{'slug': 'triplan', 'label': 'Triplan', 'enabled': True}]}, 'baseUrl': self.base_url(),
                  'logoutUrl': '/CRM/leads', 'route': {'page': page, 'pipeline': query.get('tab', 'groupTrip'), 'query': query,
                                                     'title': titles.get(page, 'Test local · ' + page)},
                  'user': {'id': 999999, 'name': 'Test Agent', 'initials': 'TA', 'roleLabel': 'Agent de test'}, 'account': {'profileUrl': '/CRM/profile', 'calendarUrl': '/CRM/calendar'}, 'prefs': deepcopy(TABLE_PREFS),
                  # Bulk actions (#630): the route pipeline's filter statuses and cancellation reasons.
                  'bulkStatuses': [{'slug': slug, 'label': label} for slug, label in ([('new', 'Non traités'), ('pending', 'En cours'), ('delivered', 'Livrés'), ('no_answer', 'Pas de réponse'), ('confirmed', 'Confirmés non payés'), ('canceled', 'Annulé')] if query.get('tab') == 'products' else [('new', 'Non traités'), ('pending', 'En cours'), ('no_answer', 'Pas de réponse'), ('confirmed', 'Confirmés non payés'), ('canceled', 'Annulé'), ('current_trip', 'Voyage en cours'), ('past_trip', 'Voyage terminé')])],
                  'cancelationReasons': ['Disponibilité', 'Prix', 'Programme', 'Faux lead'],
                  'taskCenter': True, 'leadStatuses': {'product': {
                      'editor': [{'slug': slug, 'label': label, 'order': order} for order, (slug, label) in enumerate([('new', 'Non traités'), ('pending', 'En cours'), ('delivered', 'Livrés'), ('no_answer', 'Pas de réponse'), ('confirmed', 'Confirmés non payés'), ('canceled', 'Annulé')])],
                      'filters': [{'slug': slug, 'label': label, 'order': order} for order, (slug, label) in enumerate([('new', 'Non traités'), ('pending', 'En cours'), ('delivered', 'Livrés'), ('no_answer', 'Pas de réponse'), ('confirmed', 'Confirmés non payés'), ('canceled', 'Annulé'), ('current_trip', 'Voyage en cours'), ('past_trip', 'Voyage terminé')])]}},
                  'allowedPages': ['home','menu-builder','tasks','task-types','prestataires','wishlists','blacklist-requests','client-duplicates','users','roles','profile','calendar','leads','editions','destination','activities','destination-form','dashboard','dashboard-lead','dashboard-sales','dashboard-marketing','evaluations'], 'environment': 'TEST LOCAL · Données fictives', 'navigation': navigation(), 'workspaceSections': deepcopy(WORKSPACE_SECTIONS),
                  'canEditEditions': True, 'canDeleteEditions': True, 'canCreateEditions': True,
                  'creationTypes': CREATION_FIXTURE.creation_types(),
                  'phoneCountries': [{'code': '+212', 'country': 'Maroc', 'label': 'Maroc (+212)'}, {'code': '+33', 'country': 'France', 'label': 'France (+33)'}],
                  'i18n': preview_i18n(query)}
        bootstrap = '<base href="/assets/crm-next/"><script>window.TriplanNextConfig=' + json.dumps(config, ensure_ascii=False) + ';try{document.documentElement.dataset.theme=localStorage.getItem("triplan-next-theme")=="dark"?"dark":"light";}catch{}</script>'
        SERVED_LOCALE['value'] = config['i18n']['locale']
        html = shell_texts((BUNDLE / 'index.html').read_text(encoding='utf-8'), config['i18n']['locale'])
        for token, value in {'TRIPLAN_NEXT_BOOTSTRAP': bootstrap, 'TRIPLAN_NEXT_USER_NAME': 'Test Agent',
                             'TRIPLAN_NEXT_USER_INITIALS': 'TA', 'TRIPLAN_NEXT_ENVIRONMENT': config['environment'],
                             'TRIPLAN_NEXT_PAGE_TITLE': config['route']['title'],
                             # Shell brand (#1017): CrmNext::brand() defaults; the preview keeps its own title.
                             'TRIPLAN_NEXT_BRAND_TITLE': 'CRM Next · TEST LOCAL · Données fictives', 'TRIPLAN_NEXT_BRAND_NAME': 'triplan.',
                             'TRIPLAN_NEXT_BRAND_HOME_LABEL': 'Triplan, accueil du CRM', 'TRIPLAN_NEXT_BRAND_TEAM': 'Triplan Team',
                             'TRIPLAN_NEXT_BRAND_TEAM_INITIAL': 'T', 'TRIPLAN_NEXT_BRAND_SPACE': 'Espace commercial'}.items():
            html = html.replace('<!--' + token + '-->', value)
        locale = config['i18n']['locale']
        html = html.replace('<html lang="fr">', f'<html lang="{locale}">').replace('<!--CRM_NEXT_I18N-->', dictionary_scripts(locale))
        payload = html.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def api(self, params):
        if params.get('action') in {'get_single_lead', 'get_single_contact'}:
            sleep(getattr(self.server, 'record_delay_ms', 0) / 1000)
        with STATE_LOCK:
            try:
                self.dispatch_api(params)
            except PreviewError as error:
                self.send_json({'message': str(error), 'code': error.code}, error.status, False)
            except (ValueError, TypeError, KeyError) as error:
                self.send_json({'message': 'Test local : requête invalide.', 'code': 'LOCAL_PREVIEW_INVALID'}, 400, False)

    def dispatch_api(self, params):
        if params.get('nonce') != NONCE:
            self.send_json({'message': 'Test local : nonce invalide.'}, 403, False)
            return
        action = params.get('action')
        if CREATION_FIXTURE.handle_creation(self, params, globals()):
            return
        if BOOKING_FORM_FIXTURE.handle_booking_form(self, params, globals()):
            return
        if BULK_FIXTURE.handle_bulk(self, params, globals()):
            return
        if EDITION_WA_FIXTURE.handle(self, params, globals()):
            return
        if params.get('action') == 'triplan_editions_bulk' and self.command != 'POST':
            raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
        if EDITION_BULK_FIXTURE.handle(self, params, globals()):
            return
        if EDITION_ACTIONS_FIXTURE.handle(self, params, globals()):
            return
        if LEAD_EXTRAS_FIXTURE.handle(self, params, globals()):
            return
        if CONTACTS_FIXTURE.handle(self, params, globals()):
            return
        if TRANSPORT_GRID_FIXTURE.handle(self, params, globals()):
            return
        if ACTIVITY_FIXTURE.handle(self, params, globals()):
            return
        if PROVIDER_FIXTURE.handle(self, params, globals()):
            return
        if WISHLIST_FIXTURE.handle(self, params, globals()):
            return
        if NEWSLETTER_FIXTURE.handle(self, params, globals()):
            return
        if BLACKLIST_FIXTURE.handle(self, params, globals()):
            return
        if CLIENT_DUPLICATES_FIXTURE.handle(self, params, globals()):
            return
        if CONTACT_EXTRAS_FIXTURE.handle(self, params, globals()):
            return
        if TEAM_EVALUATION_FIXTURE.handle(self, params, globals()):
            return
        if action in {'get_crm_user_tasks','retry_crm_user_task','triplan_assignment_inbox'}:
            self.send_json(TASK_FIXTURE.handle_tasks(params,globals()))
            return
        if action == 'triplan_assignments':
            if params.get('operation') not in {'config', 'list', 'read', 'history'} and self.command != 'POST':
                raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
            self.send_json(TASK_FIXTURE.handle_assignments(params,globals()))
            return
        if action in {'crm_menus_list','crm_menus_save','crm_menus_delete'}:
            self.send_json(MENU_FIXTURE.handle_menus(params,globals()))
            return
        if action in {'triplan_next_users','crm_invite_user','crm_menus_conflicts','crm_menus_resolve'}:
            self.send_json(USER_FIXTURE.handle_users(params,globals()))
            return
        if action in {'triplan_next_personal','crm_profile_request','crm_profile_cancel','crm_profile_confirm_phone'}:
            self.send_json(PERSONAL_FIXTURE.handle_personal(params,globals()))
            return
        if action == 'triplan_next_dashboards':
            self.send_json(DASHBOARD_FIXTURE.handle_dashboards(params, globals()))
            return
        if action == 'triplan_next_evaluations':
            self.send_json(EVALUATION_FIXTURE.handle_evaluations(params, globals()))
            return
        if action == 'triplan_next_media':
            self.send_json(MEDIA_FIXTURE.handle_media(params))
            return
        if action == 'triplan_next_table_preferences':
            patch = json.loads(params.get('patch', 'null'))
            if self.command != 'POST' or params.get('operation') != 'save' or str(params.get('user_id')) != '999999' or not isinstance(patch, dict) or not patch:
                raise PreviewError('Test local : préférences de tableau invalides.', 422)
            for key, value in patch.items():
                if value is None:
                    TABLE_PREFS.pop(key, None)
                else:
                    TABLE_PREFS[key] = value
            self.send_json({'saved': True})
            return
        if action in {'triplan_next_lead_contact', 'triplan_next_workspace_preferences'}:
            if params.get('operation') == 'save' and self.command != 'POST':
                raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
            if action == 'triplan_next_lead_contact':
                result, revisions = lead_contact_operation(params)
                self.send_json(result, revisions=revisions)
            else:
                self.send_json(workspace_preferences(params))
            return
        if action in {'triplan_edition_table', 'triplan_next_edition', 'triplan_wa_group_action', 'triplan_wa_group_organiser', 'triplan_wa_group_sales', 'triplan_create_object'} and self.command != 'POST':
            raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
        if action == 'triplan_next_destination_collection':
            if params.get('operation', 'list') != 'list':
                raise PreviewError('Test local : cette liste est en lecture seule.', 422)
            self.send_json(destination_collection())
            return
        if action == 'triplan_next_destination':
            if params.get('operation') in {'save', 'catalogue_mutate'} and self.command != 'POST':
                raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
            if params.get('operation') == 'preview':
                self.send_json(destination_preview(int(params['id'])))
            elif params.get('operation') == 'photos_preview':
                self.send_json(destination_photos_preview(int(params['id'])))
            elif params.get('operation', '').startswith('catalogue'):
                result = destination_catalogue_operation(params)
                self.send_json(result, revisions=result.get('revisions'))
            else:
                result = destination_operation(params)
                self.send_json({'destination': result}, revisions=result['revisions'])
            return
        if action in {'triplan_edition_table_context', 'triplan_edition_table'}:
            operation = params.get('operation', 'read')
            if action == 'triplan_edition_table_context' and operation == 'preload':
                ids = json.loads(params.get('input', '{}')).get('ids', [])
                result = {'contexts': [edition_context(record_id, field) for record_id in ids for field in EDITION_FIELDS]}
            elif action == 'triplan_edition_table' and operation == 'save':
                result = save_edition_cell(params)
            elif operation == 'read':
                result = edition_context(int(params['id']), params['field'])
            else:
                raise PreviewError('Test local : opération non raccordée.', 405)
            self.send_json(result, revisions=result.get('revisions'))
            return
        if action == 'triplan_next_edition':
            result = edition_operation(params)
            self.send_json(result, revisions=result.get('revisions'))
            return
        if action == 'get_leads_for_edition':
            record_id = int(params['edition_id'])
            edition_row(record_id)
            self.send_json({'leads': [{'id': row['id'], 'full_name': row['first_name'] + ' ' + row['last_name']} for row in LEADS
                                      if row['whatsapp_edition_id'] == record_id and row['post_status'] != 'trash']})
            return
        if action == 'triplan_provider_drivers':
            self.send_json({'drivers': deepcopy(PROVIDER_DRIVERS.get(int(params.get('provider_id') or 0), []))})
            return
        if action == 'triplan_creation_lookup' and params.get('type') == 'edition':
            query = params.get('search', '').casefold()
            self.send_json({'items': [{'id': 9001 + index, 'label': title} for index, title in enumerate(TRIPS) if query in title.casefold()], 'more': False})
            return
        if action == 'triplan_create_object' and params.get('type') == 'edition':
            request_id = params.get('request_id', '')
            if not 20 <= len(request_id) <= 80:
                raise PreviewError('Test local : clé de création invalide.')
            payload = json.loads(params.get('payload', '{}'))
            signature = json.dumps(payload, sort_keys=True)
            if request_id in EDITION_CREATIONS:
                previous, result = EDITION_CREATIONS[request_id]
                if signature != previous:
                    raise PreviewError('Test local : clé déjà utilisée avec une autre édition.', 409)
            else:
                destination = int(payload.get('destination', 0))
                if destination not in (9001, 9002, 9003):
                    raise PreviewError('Test local : destination invalide.')
                start = date.fromisoformat(payload.get('date', ''))
                places = edition_amount(payload.get('places'), required=True, integer=True)
                price = edition_amount(payload.get('price'), required=True)
                record_id = max(EDITIONS) + 1
                row = deepcopy(EDITIONS[3002])
                row.update(id=record_id, destination_id=destination, short_title=TRIPS[destination - 9001], title=TRIPS[destination - 9001],
                           start=str(start), date=str(start), end=str(start + timedelta(days=2)), featured=False, notes='',
                           places=places, price=price, differentPrice=True,
                           reservations=0, confirmed=0, available=places, available_insite=places, newCount=0, notPaid=0)
                EDITIONS[record_id], REVISIONS[record_id] = row, 1
                result = {'id': record_id, 'type': 'edition', 'label': row['short_title'], 'edition': edition_row(record_id)}
                EDITION_CREATIONS[request_id] = (signature, result)
            self.send_json(result)
            return
        if action == 'triplan_object_history':
            writing = params.get('operation') == 'restore'
            if writing and self.command != 'POST':
                raise PreviewError('Test local : utiliser POST pour restaurer les données fictives.', 405)
            result = synthetic_record_history(params)
            self.send_json(result, revisions={str(result['object_id']): REVISIONS[result['object_id']]} if writing else None)
            return
        if action in {'triplan_business_comments', 'triplan_contact_comments', 'triplan_edition_comments', 'triplan_task_comments'}:
            target = TASK_FIXTURE.comment_target(params, globals()) if action == 'triplan_task_comments' else object_id(params.get('lead_id') or params.get('object_id'))
            rows = COMMENTS.setdefault(target, [])
            operation = params.get('operation', 'list')
            if operation == 'create':
                key = (target, params.get('request_key'))
                if not key[1]:
                    raise PreviewError('Test local : clé requise.')
                if key not in COMMENT_REQUESTS:
                    import re
                    html = params.get('html', '')
                    text = re.sub('<[^>]*>', '', html)
                    if not text.strip():
                        raise PreviewError('Test local : commentaire vide.')
                    row = {'id': sum(len(items) for items in COMMENTS.values()) + 1, 'author': 'Test Agent', 'created_at': '2026-11-17 10:30:00', 'created_label': '17 nov. 2026', 'text': text, 'can_delete': True, 'can_restore': False, 'deleted': False, 'reply_to': int(params.get('reply_to', 0)), 'root_id': 0}
                    parent = next((item for item in rows if item['id'] == row['reply_to']), None)
                    row['root_id'] = (parent['root_id'] or parent['id']) if parent else row['id']
                    rows.append(row)
                    COMMENT_REQUESTS[key] = row
                self.send_json({'comment': COMMENT_REQUESTS[key], 'count': len([row for row in rows if not row['deleted']])})
            elif operation in {'delete', 'restore'}:
                row = next((item for item in rows if item['id'] == int(params.get('comment_id', 0))), None)
                if not row:
                    raise PreviewError('Test local : commentaire absent.', 404)
                row.update(deleted=operation == 'delete', can_delete=operation == 'restore', can_restore=operation == 'delete')
                self.send_json({'comment': row, 'count': len([item for item in rows if not item['deleted']])})
            else:
                self.send_json({'rows': rows, 'context_rows': [], 'count': len([row for row in rows if not row['deleted']]), 'before': 0, 'has_more': False})
            return
        if action == 'triplan_rich_members':
            self.send_json({'members': []})
            return
        if action in {'triplan_record_presence', 'save_lead', 'save_contact', 'set_manual_seat_block'} and self.command != 'POST':
            raise PreviewError('Test local : utiliser POST pour les modifications fictives.', 405)
        if action == 'triplan_record_presence':
            self.send_json(presence(params))
            return
        if action in {'save_lead', 'save_contact'}:
            data, revisions = (save_lead if action == 'save_lead' else save_contact)(params)
            self.send_json(data, revisions=revisions)
            return
        if action == 'set_manual_seat_block':
            lead_id = object_id(params.get('lead_id'))
            row = next(item for item in LEADS if item['id'] == lead_id)
            verify_claims(params, [lead_id])
            if params.get('cycle') != row['manual_seat_block']['cycle']:
                raise PreviewError('Test local : cycle de réservation expiré.', 409)
            row['manual_seat_block']['active'] = params.get('blocked') == '1'
            self.send_json({'message': 'Test local — blocage fictif enregistré.', 'email_sent': False}, revisions=touch([lead_id]))
            return
        if action in {'get_lead_transactions', 'get_lead_payzone_refunds', 'record_lead_payment_transaction'}:
            lead_id = object_id(params.get('lead_id'))
            row = next(item for item in LEADS if item['id'] == lead_id)
            if action == 'record_lead_payment_transaction':
                from decimal import Decimal, InvalidOperation
                request_key = params.get('request_id', '')
                key = (lead_id, request_key)
                if not request_key:
                    raise PreviewError('Test local : clé de paiement requise.')
                if key not in PAYMENT_REQUESTS:
                    verify_claims(params, [lead_id])
                    try:
                        amount = Decimal(params.get('amount', ''))
                    except InvalidOperation:
                        raise PreviewError('Test local : montant invalide.')
                    if not amount.is_finite() or amount <= 0 or amount.as_tuple().exponent < -2:
                        raise PreviewError('Test local : montant invalide.')
                    if params.get('payment_method') not in {'cash', 'transfer'} or params.get('target_account') != 'triplan':
                        raise PreviewError('Test local : méthode ou destination invalide.')
                    rows = row.setdefault('synthetic_transactions', detail(row)['payment']['transactions'])
                    signed = -float(amount) if params.get('direction') == 'out' else float(amount)
                    rows.append({'id': 9000 + len(rows), 'amount': signed, 'currency': 'MAD', 'direction': params.get('direction'), 'payment_method': params.get('payment_method'), 'target_account': 'triplan', 'status': 'recorded', 'created_at': '2026-11-17 10:30:00', 'executer': 'Test Agent', 'provider': 'crm_manual', 'note': params.get('note', ''), 'transaction_ref': f'crm-manual:{lead_id}:{request_key}', 'can_delete': False})
                    row['payment_status'] = 'paid' if sum(item['amount'] for item in rows) > 0 else 'refunded'
                    revisions = touch([lead_id])
                    PAYMENT_REQUESTS[key] = {'transaction_id': rows[-1]['id'], 'payment': detail(row)['payment'], 'lead': {'id': lead_id}, 'affected_lead_ids': [lead_id], 'message': 'TEST LOCAL — écriture fictive enregistrée, aucun paiement réel.'}
                else:
                    revisions = {str(lead_id): REVISIONS[lead_id]}
                self.send_json(PAYMENT_REQUESTS[key], revisions=revisions)
            elif action == 'get_lead_transactions':
                self.send_json({'lead_id': lead_id, 'transactions': detail(row)['payment']['transactions']})
            else:
                self.send_json(payzone_snapshot(row))
            return
        if action == 'get_short_titles':
            self.send_json({'short_titles': TRIPS})
            return
        if action == 'get_destination_departs':
            self.send_json({'departs': ['Test — Rabat', 'Test — Casablanca']})
            return
        if action == 'get_edition_dates':
            title = params.get('short_title', '')
            index = TRIPS.index(title) if title in TRIPS else -1
            dates = [] if index < 0 else [{'edition_id': 3001 + index, 'date': f'2026-11-{24 + index}', 'formated': f'{24 + index}/11/2026', 'places': 6, 'status': 'available', 'is_current': False},
                                         {'edition_id': 3011 + index, 'date': f'2026-12-{12 + index}', 'formated': f'{12 + index}/12/2026', 'places': 3, 'status': 'available', 'is_current': False}]
            if index >= 0 and params.get('only_available') == 'false':
                dates.append({'edition_id': 3021 + index, 'date': '2026-12-25', 'formated': '25/12/2026', 'places': 0, 'status': 'full', 'is_current': False})
            if params.get('current_edition_id') and params.get('current_date'):
                current = {'edition_id': int(params['current_edition_id']), 'date': params['current_date'], 'formated': params['current_date'], 'places': 6, 'status': 'available', 'is_current': True}
                dates = [item for item in dates if item['edition_id'] != current['edition_id']]
                dates.insert(0, current)
            self.send_json({'dates': dates})
            return
        if action == 'get_activities_express':
            self.send_json({'activities': [{'id': key, 'title': value[0]} for key, value in ACTIVITIES.items()]})
            return
        if action == 'get_activity_options':
            self.send_json({'options': ACTIVITIES.get(int(params.get('activity_id') or 0), ('', []))[1]})
            return
        if action == 'get_leads':
            if params.get('pipeline_counts'):
                matrix = {}
                for row in LEADS:
                    if row['post_status'] == 'trash' or row['item_type'] != params.get('lead_type', 'group_trip'):
                        continue
                    for key in ('', row['status']):
                        bucket = matrix.setdefault(key, {})
                        bucket[row['payment_status']] = bucket.get(row['payment_status'], 0) + 1
                self.send_json({'matrix': matrix, 'trash': 3})
            else:
                self.send_json(list_response(params))
        elif action in {'get_single_lead', 'get_single_contact', 'get_single_contact_tables'}:
            key = 'id' if action == 'get_single_lead' else 'contact_id'
            value = params.get('lead_id' if key == 'id' else 'contact_id', '')
            row = next((item for item in LEADS if str(item[key]) == value), None)
            if key == 'contact_id' and int(value or 0) in CONTACTS:
                row = row or {'contact_id': int(value)}
            if not row:
                self.send_json({'message': 'Test local : fiche absente.'}, 404, False)
            elif action == 'get_single_lead':
                self.send_json({'lead': detail(row)}, revisions={str(row['id']): REVISIONS[row['id']], str(row['contact_id']): REVISIONS[row['contact_id']]})
            elif action == 'get_single_contact':
                self.send_json({'contact': contact_projection(CONTACTS[row['contact_id']])}, revisions={str(row['contact_id']): REVISIONS[row['contact_id']]})
            else:
                history = [{'id': item['id'], 'designation': item['short_title'], 'date': item['reservation_date'], 'lead_type': item['item_type'],
                            'status': item['status'], 'amount': 500 if item['payment_status'] == 'paid' else 0}
                           for item in LEADS if item['contact_id'] == row['contact_id']]
                duplicates = CONTACT_EXTRAS_FIXTURE.duplicates(globals(), row['contact_id'])
                tables = {'leads': history, 'duplicates': duplicates, 'duplicates_count': len(duplicates), 'last_lead_date': history[0]['date'] if history else '', 'lead_count': len(history),
                          'reward_log': [{'points': 75, 'source': 'Test local', 'created_at': '2026-11-15', 'remaining': 75}]}
                # CRM Next asks for the loyalty wallet as data (#637); the classic panel HTML stays out of the preview.
                if params.get('loyalty_view') == 'data':
                    tables['loyalty'] = CONTACT_EXTRAS_FIXTURE.wallet(globals(), row['contact_id'], NONCE)
                self.send_json(tables)
        elif action in {'get_future_editions', 'get_editions_by_date_range'}:
            rows = [edition_row(record_id) for record_id in EDITIONS]
            if action == 'get_editions_by_date_range':
                rows = [row for row in rows if row['start'] >= params.get('start_date', '') and row['start'] <= params.get('end_date', '9999-12-31')]
            else:
                rows = [row for row in rows if not row['is_past']]
            self.send_json(rows)
        else:
            self.send_json({'message': 'Test local : action non raccordée, aucune modification effectuée.'}, 405, False)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=5182)
    parser.add_argument('--record-delay-ms', type=int, default=0, help='Synthetic record latency for skeleton checks (0–5000 ms).')
    args = parser.parse_args()
    if not 0 <= args.record_delay_ms <= 5000:
        parser.error('--record-delay-ms must be between 0 and 5000')
    with ThreadingHTTPServer(('127.0.0.1', args.port), Handler) as server:
        server.record_delay_ms = args.record_delay_ms
        print(f'CRM Next TEST ONLY: http://127.0.0.1:{args.port}/CRM/leads/ — synthetic in-memory data; no WordPress access.', flush=True)
        server.serve_forever()
