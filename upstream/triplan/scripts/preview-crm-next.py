"""Local-only CRM Next preview using explicitly synthetic API-shaped test data.

Run: python scripts/preview-crm-next.py --port 5182 [--bundle DIR] [--app FILE|none]
This server binds to loopback only and never contacts WordPress. Edits affect only
synthetic in-memory fixtures and disappear when this preview process restarts.
The shipped frontend files are served unchanged; bootstrap injection is local.

Portable (#1096): this file previews the CRM Next core and its generic modules for any application. It serves
the bundle given with --bundle (default assets/crm-next), loads the fixtures of the modules whose files are in
that bundle, then executes the application module (--app; by default crm_next_application.py next to this file,
which is Triplan's) in this namespace. An application registers its pages, navigation, configuration, fixtures
and actions with application(), register_fixture(), register_action(), register_route(), register_records(),
register_upload() and configure(). --app none, or no application module, gives the built-in neutral
application: the generic modules alone. See docs/crm-next-core.md#portable-tooling.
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
import os
import re
from html import escape
from pathlib import Path
from threading import RLock
from time import monotonic, sleep
from urllib.parse import parse_qs, unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = Path(__file__).resolve().parent
PARSER = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
PARSER.add_argument('--port', type=int, default=5182)
PARSER.add_argument('--record-delay-ms', type=int, default=0, help='Synthetic record latency for skeleton checks (0–5000 ms).')
PARSER.add_argument('--bundle', help='CRM Next bundle folder to serve (default: assets/crm-next of this checkout).')
PARSER.add_argument('--app', help="Application module run in the preview's namespace (default: crm_next_application.py next to this "
                                  "file, when present); 'none' for the built-in neutral application.")
ARGS = PARSER.parse_args() if __name__ == '__main__' else None
# Imported (tests), the same choices come from CRM_NEXT_PREVIEW_BUNDLE and CRM_NEXT_PREVIEW_APP.
BUNDLE_OPTION = ARGS.bundle if ARGS else os.environ.get('CRM_NEXT_PREVIEW_BUNDLE')
APP_OPTION = ARGS.app if ARGS else os.environ.get('CRM_NEXT_PREVIEW_APP')
BUNDLE = Path(BUNDLE_OPTION).resolve() if BUNDLE_OPTION else ROOT / 'assets/crm-next'


def fixture_module(name):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


NONCE = 'LOCAL-SYNTHETIC-TEST-ONLY'
STATE_LOCK = RLock()
REVISIONS = {}  # Record id → revision (presence, claims); the application and its records add theirs.
LEASES = {}
COMMENTS = {}
COMMENT_REQUESTS = {}
WORKSPACE_SECTIONS = {}
TAB_GROUPS = {}  # Groups of open tabs (#1677): id => {name, color, order, tabs: [keys]}
TABLE_PREFS = {}  # CRM Next table layouts saved to the fictitious account until the preview restarts.
# Interface language (#1047). Without ?locale= the preview is Triplan: French only. ?locale=en simulates an
# application offering French and English; a choice saved in « Mon profil » wins until the preview restarts.
LOCALE_CHOICE = {}
# CrmNextLocale's defaults; the application sets its own (Triplan: MAD and the Moroccan holidays).
I18N_SETTINGS = {'intl': {'fr': 'fr-FR', 'en': 'en-GB'}, 'currency': 'EUR', 'money': {'fr': '{amount} {currency}', 'en': '{currency} {amount}'}, 'holidays': []}


def preview_locales():
    folder = BUNDLE / 'i18n'  # A bundle without translations is French only.
    return ['fr'] + sorted(path.name for path in (folder.iterdir() if folder.is_dir() else []) if path.is_dir() and path.name != 'fr')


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


# Workspace sections each record kind may save; register_records() adds them.
WORKSPACE_SECTION_NAMES = {}
# The core's reserved kind for the navigation menu (#1535), as CrmNextWorkspacePreferences: only true states are kept.
NAVIGATION_STATE = re.compile(r'minimized|open\.[A-Za-z0-9_-]{1,80}~{0,9}')
TTL = 90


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
    if operation in PRESENCE_READS:
        return PRESENCE_READS[operation](record_id, token)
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


def workspace_preferences(params):
    if params.get('operation', 'read') == 'read':
        return {'sections': deepcopy(WORKSPACE_SECTIONS)}
    if params.get('operation') != 'save' or str(params.get('user_id')) != '999999':
        raise PreviewError('Test local : compte ou opération de préférences invalide.', 403)
    patch = json.loads(params.get('patch', 'null'))
    if not isinstance(patch, dict) or not patch or len(params['patch']) > 8192:
        raise PreviewError('Test local : préférences invalides.', 422)
    groups = patch.pop('tabs', {})
    if not isinstance(groups, dict) or any(not re.fullmatch(r'g[a-z0-9]{4,20}', key) or not (group is None or isinstance(group, dict)) for key, group in groups.items()):
        raise PreviewError('Test local : groupe d’onglets invalide.', 422)
    for kind, sections in patch.items():
        known = NAVIGATION_STATE.fullmatch if kind == 'navigation' else WORKSPACE_SECTION_NAMES.get(kind, set()).__contains__
        if not isinstance(sections, dict) or not sections or any(not known(name) or type(value) is not bool for name, value in sections.items()):
            raise PreviewError('Test local : section ou état de préférence invalide.', 422)
    for key, group in groups.items():
        TAB_GROUPS.pop(key, None)
        if group and group.get('tabs'):
            TAB_GROUPS[key] = group
    for kind, sections in patch.items():
        WORKSPACE_SECTIONS.setdefault(kind, {}).update(sections)
    WORKSPACE_SECTIONS['navigation'] = {name: True for name, value in WORKSPACE_SECTIONS.get('navigation', {}).items() if value}
    if not WORKSPACE_SECTIONS['navigation']:
        del WORKSPACE_SECTIONS['navigation']
    return {'sections': deepcopy(WORKSPACE_SECTIONS)}


# Registries (#1096). The generic modules below and the application module fill them.
APPLICATION_KEYS = {'home', 'pipeline', 'logout_url', 'pages', 'title', 'navigation', 'brand', 'phone_countries', 'config', 'config_order', 'page_config'}
FIXTURES = []        # Ordered deciders: fixture(handler, params, state) answers and returns True, or returns False.
ACTIONS = {}         # Exact action name → (handler(handler, params), post rule).
ROUTES = []          # GET routes tried before the API, the CRM pages and the bundle: route(handler, parsed) → True if served.
UPLOADS = set()      # (action, operation) pairs that accept multipart files.
COMMENT_TARGETS = {}  # Comment action → target(params, state): the record (or key) the thread belongs to.
PRESENCE_READS = {}  # Extra presence operations: operation → read(record_id, token).
RECORD_READS = set()  # Record reads that --record-delay-ms slows (skeleton checks).
POST_ONLY = 'Test local : utiliser POST pour les modifications fictives.'


def register_fixture(fixture):
    """Add an ordered decider: fixture(handler, params, state) answers a request and returns True, or returns False."""
    FIXTURES.append(fixture)
    return fixture


def register_action(names, handle, post=False):
    """Answer exact action names with handle(handler, params). post: True, or rule(params), when a GET must fail."""
    for name in ((names,) if isinstance(names, str) else names):
        ACTIONS[name] = (handle, post)
    return handle


def register_route(route):
    """Add a GET route, route(handler, parsed) → True when it served the request."""
    ROUTES.append(route)
    return route


def register_upload(action, operation):
    """Let one action operation receive multipart files (their names and sizes only)."""
    UPLOADS.add((action, operation))


def record_target(params, state):
    return object_id(params.get('lead_id') or params.get('object_id'))


def register_records(ids=(), sections=None, comments=(), comment_target=None, presence=None, reads=()):
    """Records an application or module tracks: revision ids (presence and claims), saved workspace sections per
    kind, comment actions (comment_target names the thread; default: the record id), extra presence read
    operations and the record reads --record-delay-ms slows."""
    for record_id in ids:
        REVISIONS.setdefault(record_id, 1)
    for kind, names in (sections or {}).items():
        WORKSPACE_SECTION_NAMES.setdefault(kind, set()).update(names)
    for action in comments:
        COMMENT_TARGETS[action] = comment_target or record_target
        ACTIONS[action] = (comments_action, False)
    PRESENCE_READS.update(presence or {})
    RECORD_READS.update(reads)


def application(**values):
    """Set the application's pages, navigation, titles, brand and configuration (see APPLICATION)."""
    unknown = set(values) - APPLICATION_KEYS
    if unknown:
        raise ValueError('Unknown application setting: ' + ', '.join(sorted(unknown)))
    APPLICATION.update(values)


def configure(module, **values):
    """Replace a generic module fixture's neutral defaults, e.g. configure('tasks', ROLES={...})."""
    fixture = MODULE_FIXTURES.get(module)
    if fixture is None:
        raise ValueError(f'Module {module} is not in this bundle')
    for name, value in values.items():
        if not hasattr(fixture, name):
            raise AttributeError(f'The {module} fixture has no default {name}')
        setattr(fixture, name, value)


def not_connected(handler):
    handler.send_json({'message': 'Test local : action non raccordée, aucune modification effectuée.'}, 405, False)


def send_bytes(handler, mime, payload):
    handler.send_response(200)
    handler.send_header('Content-Type', mime)
    handler.send_header('Content-Length', str(len(payload)))
    handler.end_headers()
    handler.wfile.write(payload)


def comments_action(handler, params):
    """Comment threads of any registered record (core comments)."""
    action = params.get('action')
    target = COMMENT_TARGETS[action](params, globals())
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
        handler.send_json({'comment': COMMENT_REQUESTS[key], 'count': len([row for row in rows if not row['deleted']])})
    elif operation in {'delete', 'restore'}:
        row = next((item for item in rows if item['id'] == int(params.get('comment_id', 0))), None)
        if not row:
            raise PreviewError('Test local : commentaire absent.', 404)
        row.update(deleted=operation == 'delete', can_delete=operation == 'restore', can_restore=operation == 'delete')
        handler.send_json({'comment': row, 'count': len([item for item in rows if not item['deleted']])})
    else:
        handler.send_json({'rows': rows, 'context_rows': [], 'count': len([row for row in rows if not row['deleted']]), 'before': 0, 'has_more': False})
    return


def table_preferences_action(handler, params):
    """Table layouts of the fictitious account (core tables)."""
    patch = json.loads(params.get('patch', 'null'))
    if handler.command != 'POST' or params.get('operation') != 'save' or str(params.get('user_id')) != '999999' or not isinstance(patch, dict) or not patch:
        raise PreviewError('Test local : préférences de tableau invalides.', 422)
    for key, value in patch.items():
        if value is None:
            TABLE_PREFS.pop(key, None)
        else:
            TABLE_PREFS[key] = value
    handler.send_json({'saved': True})


register_action('triplan_next_table_preferences', table_preferences_action)
register_action('triplan_next_workspace_preferences', lambda handler, params: handler.send_json(workspace_preferences(params)),
                post=lambda params: params.get('operation') == 'save')
register_action('triplan_record_presence', lambda handler, params: handler.send_json(presence(params)), post=True)


@register_route
def qa_resize_route(handler, parsed):
    if parsed.path != '/__qa__/crm-next-resize':
        return False
    page = ROOT / 'tests/browser/crm-next-resize.html'
    if not page.is_file():
        handler.send_error(404)
        return True
    send_bytes(handler, 'text/html; charset=utf-8', page.read_bytes())
    return True


def bundle_modules():
    """Modules of core-manifest.json whose files are in the bundle: an application copies the ones it chose."""
    manifest = BUNDLE / 'core-manifest.json'
    if not manifest.is_file():
        return []
    modules = json.loads(manifest.read_text(encoding='utf-8')).get('modules', {})
    return [name for name, spec in modules.items() if any((BUNDLE / file).exists() for file in spec.get('files', []))]


# Generic module fixtures, loaded only when the module is in the bundle. Their defaults are neutral synthetic data
# (#1303); an application replaces them with its own examples through configure().
MODULES = bundle_modules()
MODULE_FIXTURE_FILES = {'tasks': 'crm_next_task_fixtures', 'users': 'crm_next_user_fixtures', 'menus': 'crm_next_menu_fixtures',
                        'personal-pages': 'crm_next_personal_fixtures', 'dashboards': 'crm_next_dashboard_fixtures',
                        'media': 'crm_next_media_fixtures', 'calendar': 'crm_next_calendar_fixtures', 'contacts': 'crm_next_contacts_module_fixtures'}
MODULE_FIXTURES = {module: fixture_module(name) for module, name in MODULE_FIXTURE_FILES.items() if module in MODULES}
TASK_FIXTURE = MODULE_FIXTURES.get('tasks')
USER_FIXTURE = MODULE_FIXTURES.get('users')
MENU_FIXTURE = MODULE_FIXTURES.get('menus')
PERSONAL_FIXTURE = MODULE_FIXTURES.get('personal-pages')
DASHBOARD_FIXTURE = MODULE_FIXTURES.get('dashboards')
MEDIA_FIXTURE = MODULE_FIXTURES.get('media')
CALENDAR_FIXTURE = MODULE_FIXTURES.get('calendar')
CONTACTS_FIXTURE = MODULE_FIXTURES.get('contacts')
for fixture in (TASK_FIXTURE, USER_FIXTURE, MENU_FIXTURE, CALENDAR_FIXTURE, CONTACTS_FIXTURE):
    if fixture:
        fixture.t = server_t  # Their built-in server labels follow the served language; alone they stay French.
if TASK_FIXTURE and CONTACTS_FIXTURE:  # Tasks link to the contacts module's own samples, never to an unknown contact (#1303).
    configure('tasks', RELATION_TYPES={'contact': 'Contact', **TASK_FIXTURE.RELATION_TYPES}, CATALOGUE={'contact': CONTACTS_FIXTURE.catalogue()})
# Pages each generic module adds to the neutral application, (title, page, icon), and the default menu's groups. The
# titles are French; the dictionaries translate them (#1302, checked by crm-next-i18n.test.js).
PREVIEW_PAGES = json.loads((SCRIPTS / 'crm-next-preview-pages.json').read_text(encoding='utf-8'))
MODULE_PAGES = {module: [tuple(page) for page in spec['pages']] for module, spec in PREVIEW_PAGES['modules'].items()}
MODULE_HIDDEN_PAGES = {module: [tuple(page) for page in spec['hidden']] for module, spec in PREVIEW_PAGES['modules'].items() if 'hidden' in spec}
PAGE_TITLES = {page: title for title, page, _ in [PREVIEW_PAGES['home'], *(row for pages in (MODULE_PAGES, MODULE_HIDDEN_PAGES) for rows in pages.values() for row in rows)]}

if TASK_FIXTURE:
    register_action(('get_crm_user_tasks', 'retry_crm_user_task', 'triplan_assignment_inbox'),
                    lambda handler, params: handler.send_json(TASK_FIXTURE.handle_tasks(params, globals())))
    register_action('triplan_assignments', lambda handler, params: handler.send_json(TASK_FIXTURE.handle_assignments(params, globals())),
                    post=lambda params: params.get('operation') not in {'config', 'list', 'read', 'history'})
    register_records(sections={'task': {'mission', 'description', 'specs', 'relations', 'capacity', 'status', 'history', 'comments'},
                               'task-type': {'identity', 'fields', 'objects', 'title', 'automation', 'preview'}},
                     comments=('triplan_task_comments',), comment_target=lambda params, state: TASK_FIXTURE.comment_target(params, state))
if MENU_FIXTURE:
    register_action(('crm_menus_list', 'crm_menus_save', 'crm_menus_delete'),
                    lambda handler, params: handler.send_json(MENU_FIXTURE.handle_menus(params, globals())))
if USER_FIXTURE:
    register_action(('triplan_next_users', 'crm_invite_user', 'crm_menus_conflicts', 'crm_menus_resolve'),
                    lambda handler, params: handler.send_json(USER_FIXTURE.handle_users(params, globals())))
if PERSONAL_FIXTURE:
    register_action(('triplan_next_personal', 'crm_profile_request', 'crm_profile_cancel', 'crm_profile_confirm_phone'),
                    lambda handler, params: handler.send_json(PERSONAL_FIXTURE.handle_personal(params, globals())))
if DASHBOARD_FIXTURE:
    register_action('triplan_next_dashboards', lambda handler, params: handler.send_json(DASHBOARD_FIXTURE.handle_dashboards(params, globals())))
if MEDIA_FIXTURE:
    register_action('triplan_next_media', lambda handler, params: handler.send_json(MEDIA_FIXTURE.handle_media(params)))

    @register_route
    def media_route(handler, parsed):
        media = MEDIA_FIXTURE.media_image(parsed.path)
        if not media:
            return False
        send_bytes(handler, *media)
        return True
if CALENDAR_FIXTURE:
    register_action('crm_next_calendar', lambda handler, params: handler.send_json(CALENDAR_FIXTURE.handle_calendar(params, globals())),
                    post=lambda params: params.get('operation') in {'save', 'delete'})
    if TASK_FIXTURE:
        # TaskCalendar (hook calendar.sources): the tasks module's source in the agenda.
        CALENDAR_FIXTURE.SOURCES.append(dict(TASK_FIXTURE.CALENDAR_SOURCE,
                                             items=lambda start, end, filters: TASK_FIXTURE.calendar_items(start, end, filters, globals())))
if CONTACTS_FIXTURE:
    def contacts_action(handler, params):
        data, revisions = CONTACTS_FIXTURE.handle_contacts(params, globals())
        handler.send_json(data, revisions=revisions)

    register_action('crm_next_contacts', contacts_action, post=lambda params: params.get('operation') in {'save', 'create', 'trash', 'restore'})
    register_records(ids=CONTACTS_FIXTURE.IDS)
if 'rich-editor' in MODULES:
    register_action('triplan_rich_members', lambda handler, params: handler.send_json({'members': []}))


def nav_link(title, page, icon, query=None):
    suffix = '?tab=' + query if query else ''
    return {'type': 'url', 'title': title, 'page': page, 'href': '/CRM/' + page + suffix, 'icon': 'fa-solid fa-' + icon,
            'query': {'tab': query} if query else {}, 'show_title': True}


def nav_action(title, target, icon, show_title=True):
    return {'type': 'action', 'title': title, 'target': target, 'icon': 'fa-solid fa-' + icon, 'show_title': show_title}


def default_navigation():
    """The neutral application's menu, in the served language: one entry per page of the generic modules in the bundle."""
    desktop = []
    for group in PREVIEW_PAGES['groups']:
        children = [nav_link(server_t(title), page, icon) for module in group['modules'] if module in MODULES for title, page, icon in MODULE_PAGES[module]]
        if children:
            desktop.append({'type': 'submenu', 'id': group['id'], 'title': server_t(group['title']), 'icon': 'fa-solid fa-' + group['icon'], 'children': children})
    menu = nav_action(server_t('Menu'), 'toggle-nav', 'bars', False)
    return {'desktop': desktop, 'header': [menu], 'mobile': [dict(menu)]}


# The built-in neutral application; an application module replaces any key with application().
APPLICATION = {
    'home': 'home', 'pipeline': '', 'logout_url': '/CRM/',
    'pages': ['home'] + [page for module in MODULES for _, page, _ in MODULE_PAGES.get(module, []) + MODULE_HIDDEN_PAGES.get(module, [])],
    'title': lambda page, query: PAGE_TITLES.get(page, page),  # French; document() translates it with the dictionaries.
    'navigation': default_navigation,
    # CrmNext::brand() defaults; the preview keeps its own title.
    'brand': {'title': 'CRM Next · TEST LOCAL · Données fictives', 'name': 'CRM Next', 'homeLabel': 'Accueil du CRM', 'team': 'CRM Next',
              'teamInitial': 'C', 'space': '', 'icon': ''},  # icon: the bundle file of the browser tab's icon (#1584).
    'phone_countries': [{'code': '+212', 'country': 'Maroc', 'label': 'Maroc (+212)'}, {'code': '+33', 'country': 'France', 'label': 'France (+33)'}],
    'config': lambda query: {'creationTypes': []},  # Extra configuration keys of the application.
    'config_order': None,  # Optional key order of the configuration.
    'page_config': lambda page, query: {},  # Extra configuration keys of one page only.
}
BRAND_TOKENS = {'title': 'TRIPLAN_NEXT_BRAND_TITLE', 'name': 'TRIPLAN_NEXT_BRAND_NAME', 'homeLabel': 'TRIPLAN_NEXT_BRAND_HOME_LABEL',
                'team': 'TRIPLAN_NEXT_BRAND_TEAM', 'teamInitial': 'TRIPLAN_NEXT_BRAND_TEAM_INITIAL', 'space': 'TRIPLAN_NEXT_BRAND_SPACE'}


class PreviewServer(ThreadingHTTPServer):
    """One page asks for every bundle file at once: socketserver's queue of 5 waiting connections refuses some of them."""
    request_queue_size = 128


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
            if files and (params.get('action'), params.get('operation')) not in UPLOADS:
                self.send_json({'message': 'Test local : téléversement de fichier non raccordé.'}, 422, False)
                return
            if files:
                params['__files'] = files
        else:
            params = {key: values[-1] for key, values in parse_qs(body.decode('utf-8'), keep_blank_values=True).items()}
        self.api(params)

    def do_GET(self):
        parsed = urlsplit(self.path)
        for route in ROUTES:
            if route(self, parsed):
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
        page = parsed.path.removeprefix('/CRM/').strip('/') or APPLICATION['home']
        i18n = preview_i18n(query)
        SERVED_LOCALE['value'] = i18n['locale']  # Before the title and the menu, which are in the page's language (#1302).
        config = {'ajaxUrl': '/wp-admin/admin-ajax.php', 'nonce': NONCE, 'presenceNonce': NONCE, 'richNonce': NONCE, 'historyNonce': NONCE, 'canViewRevisions': True, 'canManageRecords': True, 'baseUrl': self.base_url(),
                  'logoutUrl': APPLICATION['logout_url'], 'route': {'page': page, 'pipeline': query.get('tab', APPLICATION['pipeline']), 'query': query,
                                                                   'title': server_t(APPLICATION['title'](page, query))},
                  'user': {'id': 999999, 'name': 'Test Agent', 'initials': 'TA', 'roleLabel': 'Agent de test'}, 'account': {'profileUrl': '/CRM/profile', 'calendarUrl': '/CRM/calendar'}, 'prefs': deepcopy(TABLE_PREFS),
                  'taskCenter': TASK_FIXTURE is not None,
                  'allowedPages': list(APPLICATION['pages']), 'environment': 'TEST LOCAL · Données fictives', 'navigation': APPLICATION['navigation'](), 'workspaceSections': deepcopy(WORKSPACE_SECTIONS),
                  'tabGroups': {key: {**group, 'tabs': [{'key': tab, 'name': ''} for tab in group['tabs']]} for key, group in TAB_GROUPS.items()},
                  'phoneCountries': deepcopy(APPLICATION['phone_countries']),
                  'i18n': i18n}
        if DASHBOARD_FIXTURE is not None:  # TriplanNextConfig.dashboards, added by the dashboards module (#1095).
            config['dashboards'] = deepcopy(DASHBOARD_FIXTURE.CONFIG)
        config.update(APPLICATION['config'](query))
        config.update(APPLICATION['page_config'](page, query))
        order = APPLICATION['config_order']
        if order:
            config = {key: config[key] for key in sorted(config, key=lambda key: order.index(key) if key in order else len(order))}
        bootstrap = '<base href="/assets/crm-next/"><script>window.CrmNextConfig=window.TriplanNextConfig=' + json.dumps(config, ensure_ascii=False) + ';try{document.documentElement.dataset.theme=localStorage.getItem("triplan-next-theme")=="dark"?"dark":"light";}catch{}</script>'
        html = shell_texts((BUNDLE / 'index.html').read_text(encoding='utf-8'), config['i18n']['locale'])
        tokens = {'TRIPLAN_NEXT_BOOTSTRAP': bootstrap, 'TRIPLAN_NEXT_USER_NAME': 'Test Agent',
                  'TRIPLAN_NEXT_USER_INITIALS': 'TA', 'TRIPLAN_NEXT_ENVIRONMENT': config['environment'],
                  'TRIPLAN_NEXT_PAGE_TITLE': config['route']['title']}
        # Shell brand (#1017): the application's brand, CrmNext::brand() defaults otherwise.
        tokens.update({token: APPLICATION['brand'][key] for key, token in BRAND_TOKENS.items()})
        for token, value in tokens.items():
            html = html.replace('<!--' + token + '-->', value)
        if APPLICATION['brand'].get('icon'):  # CrmNext::iconLink(): in place of the shell's empty icon.
            html = html.replace('<link rel="icon" href="data:,">', f'<link rel="icon" href="/assets/crm-next/{APPLICATION["brand"]["icon"]}">')

        locale = config['i18n']['locale']
        html = html.replace('<html lang="fr">', f'<html lang="{locale}">').replace('<!--CRM_NEXT_I18N-->', dictionary_scripts(locale))
        payload = html.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def api(self, params):
        if params.get('action') in RECORD_READS:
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
        for fixture in FIXTURES:
            if fixture(self, params, globals()):
                return
        handle, post = ACTIONS.get(params.get('action'), (None, False))
        if handle is None:
            not_connected(self)
            return
        if (post(params) if callable(post) else post) and self.command != 'POST':
            raise PreviewError(POST_ONLY, 405)
        handle(self, params)


def load_application(path):
    """Run an application module in this namespace: it reads and extends the stores and registries above."""
    path = Path(path).resolve()
    exec(compile(path.read_text(encoding='utf-8'), str(path), 'exec'), globals())


APP_FILE = (None if APP_OPTION == 'none' else Path(APP_OPTION) if APP_OPTION
            else SCRIPTS / 'crm_next_application.py' if (SCRIPTS / 'crm_next_application.py').is_file() else None)
if APP_FILE:
    load_application(APP_FILE)


if __name__ == '__main__':
    if not 0 <= ARGS.record_delay_ms <= 5000:
        PARSER.error('--record-delay-ms must be between 0 and 5000')
    with PreviewServer(('127.0.0.1', ARGS.port), Handler) as server:
        server.record_delay_ms = ARGS.record_delay_ms
        print(f'CRM Next TEST ONLY: http://127.0.0.1:{ARGS.port}/CRM/{APPLICATION["home"]}/ — synthetic in-memory data; no WordPress access.', flush=True)
        server.serve_forever()
