#!/usr/bin/env python3
"""ERP Next demo: the real CRM Next interface with synthetic data and no brand identity.

It runs Triplan's own preview server (mirrored in upstream/triplan/ by `npm run sync`) and only
changes presentation on the way out:
  - a neutral palette and mark instead of Triplan's colours and logo;
  - navigation limited to ERP Next's generic modules;
  - demo wording for the workspace, user and environment.
Components, layout and behavior are CRM Next's own; the mirrored files are never modified.
Local only (127.0.0.1); every change lives in memory and is lost when the server stops.

    python demo/serve.py [--port 5190]
"""
import argparse
import colorsys
from copy import deepcopy
from html import escape
import io
import importlib.util
import json
import re
import sys
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

DEMO = Path(__file__).resolve().parent
ROOT = DEMO.parent
PREVIEW = ROOT / 'upstream' / 'triplan' / 'scripts' / 'preview-crm-next.py'
BUNDLE = ROOT / 'upstream' / 'triplan' / 'assets' / 'crm-next'
HOME = '/CRM/tasks'

sys.dont_write_bytecode = True  # keep the mirror byte-identical to Triplan (no __pycache__ in it)
if not PREVIEW.is_file():
    sys.exit('The CRM Next mirror is missing: run "npm run sync" first.')
spec = importlib.util.spec_from_file_location('crm_next_preview', PREVIEW)
preview = importlib.util.module_from_spec(spec)
spec.loader.exec_module(preview)


def link(title, page, icon, query=None):
    item = {'type': 'url', 'title': title, 'page': page, 'href': '/CRM/' + page, 'icon': 'fa-solid fa-' + icon,
            'query': query or {}, 'show_title': True}
    if query:
        item['href'] += '?' + '&'.join(f'{key}={value}' for key, value in query.items())
    return item


def action(title, target, icon, show_title=True):
    return {'type': 'action', 'title': title, 'target': target, 'icon': 'fa-solid fa-' + icon, 'show_title': show_title}


def submenu(title, icon, children, show_title=True):
    return {'type': 'submenu', 'title': title, 'icon': 'fa-solid fa-' + icon, 'children': children, 'show_title': show_title}


# Only ERP Next's generic modules (see modules.json); Triplan's business pages stay out of the menu.
NAVIGATION = {
    'desktop': [
        submenu('Tableau de bord', 'chart-column', [link('Vue d’ensemble', 'dashboard', 'chart-line')]),
        submenu('Travail', 'list-check', [link('Tâches', 'tasks', 'list-check'), link('Types de tâches', 'task-types', 'sliders')]),
        submenu('Contacts', 'id-card', [
            link('Particuliers', 'crm-contacts', 'user', {'segment': 'particulier'}),
            link('Entreprises', 'crm-contacts', 'building', {'segment': 'entreprise'}),
        ]),
        submenu('Configuration', 'gear', [link('Utilisateurs', 'users', 'users'), link('Menus', 'menu-builder', 'bars')]),
        submenu('Mon espace', 'user', [link('Mon profil', 'profile', 'user'), link('Mon calendrier', 'calendar', 'calendar-days')]),
    ],
    'header': [action('Créer', 'create', 'plus'), action('Menu', 'toggle-nav', 'bars', False)],
    'mobile': [
        dict(link('Tâches', 'tasks', 'list-check'), show_title=False),
        action('Menu', 'toggle-nav', 'bars', False),
        submenu('Créer', 'plus', [action('Tâche', 'create:task', 'list-check'), action('Contact', 'create:contact', 'address-book')], False),
        dict(link('Tableau de bord', 'dashboard', 'chart-line'), show_title=False),
        dict(link('Mon calendrier', 'calendar', 'calendar-days'), show_title=False),
    ],
}
CREATION_TYPES = ('task', 'contact')
ENVIRONMENT = 'DÉMO · Données fictives'
# Same person as the profile page's fixture, so the header, account menu and profile agree.
USER = {'name': 'Sara Exemple', 'initials': 'SE', 'roleLabel': 'Démonstration'}
TITLES = {'tasks': 'Tâches', 'task-types': 'Types de tâches', 'dashboard': 'Tableau de bord', 'users': 'Utilisateurs',
          'roles': 'Rôles', 'menu-builder': 'Menus', 'profile': 'Mon profil', 'calendar': 'Mon calendrier'}

# Literal markup swaps: (pattern, replacement). A pattern that stops matching is reported, never fatal.
MARKUP = [
    (r'<a href="\./" class="brand" aria-label="Triplan, accueil du CRM">', f'<a href="{HOME}" class="brand" aria-label="ERP Next, accueil">'),
    (r'<span class="brand-name">[^<]*</span>', '<span class="brand-name">ERP Next</span>'),
    (r'<span class="team-logo">[^<]*</span><span>[^<]*<small>[^<]*</small></span>',
     '<span class="team-logo">D</span><span>Espace de démonstration<small>Données fictives</small></span>'),
    (r'<title>[^<]*</title>', '<title>ERP Next · Démo</title>'),
    (r'TEST LOCAL · Données fictives', ENVIRONMENT),
    (r'Test Agent', USER['name']),
    (r'(<span class="avatar[^"]*">)TA(</span>)', r'\g<1>' + USER['initials'] + r'\g<2>'),
]
LOCAL_HOST = re.compile(r'(localhost|127\.0\.0\.1)(:\d{1,5})?')
CONFIG = re.compile(r'(window\.TriplanNextConfig=)(\{.*?\})(;try\{)', re.S)
PAGE_TITLE = re.compile(r'(<h1 class="page-title">)[^<]*(</h1>)')
warned = set()


def warn(message):
    if message not in warned:
        warned.add(message)
        print('demo: ' + message, file=sys.stderr, flush=True)


def demo_config(config, origin=None):
    if origin:  # CRM Next only follows links on the page's own origin (localhost and 127.0.0.1 differ)
        config['baseUrl'] = origin + '/CRM/'
    config['navigation'] = NAVIGATION
    config['environment'] = ENVIRONMENT
    config['logoutUrl'] = HOME
    config['user'] = {**config.get('user', {}), **USER}
    for target in config.get('finance', {}).get('targets', []):
        target['label'] = 'Société'
    config['creationTypes'] = {key: value for key, value in config.get('creationTypes', {}).items() if key in CREATION_TYPES}
    route = config.get('route', {})
    if route.get('page') in TITLES:
        route['title'] = TITLES[route['page']] + ' · Démo'
    elif isinstance(route.get('title'), str):
        route['title'] = re.sub(r'(Test local|TEST LOCAL)', 'Démo', route['title'])
    return config


def demo_document(html, origin=None):
    match = CONFIG.search(html)
    if match:
        config = json.loads(match.group(2))
        old_title = config.get('route', {}).get('title')
        config = demo_config(config, origin)
        payload = json.dumps(config, ensure_ascii=False).replace('</', '<\\/')
        html = html[:match.start(2)] + payload + html[match.end(2):]
        if old_title:  # the page heading rendered into the markup
            html = html.replace('>' + old_title + '<', '>' + config['route']['title'] + '<')
        title = config.get('route', {}).get('title')
        if isinstance(title, str):  # the bundle's heading says « Leads » until app.js writes the title
            html, count = PAGE_TITLE.subn(lambda match: match.group(1) + escape(title) + match.group(2), html, count=1)
            if not count:
                warn(f'markup pattern no longer matches: {PAGE_TITLE.pattern}')
    else:
        warn('the page configuration was not found; navigation and wording stay as in Triplan')
    for pattern, replacement in MARKUP:
        html, count = re.subn(pattern, replacement, html)
        if not count:
            warn(f'markup pattern no longer matches: {pattern}')
    return html.replace('</head>', '<link rel="stylesheet" href="/__demo__/neutral.css">\n</head>', 1)


# Hard-coded teal and navy (Triplan's brand family) become the neutral grey of the same lightness.
HEX = re.compile(r'#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b')
RGB = re.compile(r'rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})')


def is_teal(r, g, b):
    """Triplan's teal accents, and its dark navy (sidebar, avatars). Lighter semantic blues stay."""
    hue, light, saturation = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return (0.45 <= hue <= 0.56 and saturation > 0.25) or (0.55 <= hue <= 0.61 and light < 0.4 and saturation > 0.2)


def grey(r, g, b):
    _, light, _ = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return round(light * 255)


def neutralize(text):
    def hex_swap(match):
        value = match.group(1)
        full = ''.join(c * 2 for c in value) if len(value) == 3 else value
        r, g, b = (int(full[i:i + 2], 16) for i in (0, 2, 4))
        return '#' + f'{grey(r, g, b):02x}' * 3 if is_teal(r, g, b) else match.group(0)

    def rgb_swap(match):
        r, g, b = (int(match.group(i)) for i in (1, 2, 3))
        if max(r, g, b) > 255 or not is_teal(r, g, b):
            return match.group(0)
        value = str(grey(r, g, b))
        text, start = match.group(0), match.start(0)
        for i in (3, 2, 1):  # right to left keeps the earlier offsets valid
            text = text[:match.start(i) - start] + value + text[match.end(i) - start:]
        return text

    for old, new in SCRIPT_TEXT:
        text = text.replace(old, new)
    return RGB.sub(rgb_swap, HEX.sub(hex_swap, text))


# Brand text hard-coded in shared scripts (phase 2 moves it to configuration in Triplan).
SCRIPT_TEXT = [('<span class="menu-canvas-brand">triplan.</span>', '<span class="menu-canvas-brand">ERP Next</span>')]


def demo_menus():
    """The menu editor's saved menus and page catalogue, limited to the demo's modules (in memory only)."""
    menus = preview.MENU_FIXTURE
    item = menus.item
    tasks = item('tasks', 'Tâches', 'list-check', target='/CRM/tasks')
    create = item('create', 'Créer', 'plus', 'action', 'create')
    toggle = item('navigation', 'Menu', 'bars', 'action', 'toggle-nav', show=False)
    contacts = item('contacts', 'Contacts', 'id-card', 'submenu', children=[
        item('b2c', 'Particuliers', 'user', target='/CRM/crm-contacts?segment=particulier'),
        item('b2b', 'Entreprises', 'building', target='/CRM/crm-contacts?segment=entreprise')])
    surfaces = {
        'administrator': {'header': [create, toggle], 'desktop': [
            item('dashboards', 'Tableau de bord', 'chart-column', 'submenu', children=[item('overview', 'Vue d’ensemble', 'chart-line', target='/CRM/dashboard')]),
            item('work', 'Travail', 'list-check', 'submenu', children=[tasks, item('task-types', 'Types de tâches', 'sliders', target='/CRM/task-types')]),
            contacts,
            item('settings', 'Configuration', 'gear', 'submenu', children=[
                item('users', 'Utilisateurs', 'users', target='/CRM/users'), item('menu-builder', 'Menus', 'bars-staggered', target='/CRM/menu-builder')])],
            'mobile': [tasks, item('calendar', 'Calendrier', 'calendar-days', target='/CRM/calendar'),
                       item('create', 'Créer', 'plus', 'action', 'create', show=False), toggle]},
        'team': {'header': [create], 'desktop': [tasks, contacts], 'mobile': [tasks]}}
    library = menus.library()
    for menu in library['menus']:
        menu['surfaces'] = deepcopy(surfaces['administrator'] if menu['id'] == menus.ADMIN else surfaces['team'] if menu['surfaces']['desktop'] else menu['surfaces'])
        menu['duplicate_surfaces'] = deepcopy(menu['surfaces'])
        menu['creator'] = USER['name']
    preview.MENU_LIBRARY = library  # the fixture keeps its store in the preview module's globals

    original = menus.catalogue

    def catalogue():
        result = original()
        result['pages'] = [{'title': title, 'url': url} for title, url in (
            ('Tableau de bord', '/CRM/dashboard'), ('Tâches', '/CRM/tasks'), ('Types de tâches', '/CRM/task-types'),
            ('Particuliers', '/CRM/crm-contacts?segment=particulier'), ('Entreprises', '/CRM/crm-contacts?segment=entreprise'),
            ('Utilisateurs', '/CRM/users'), ('Menus', '/CRM/menu-builder'), ('Mon profil', '/CRM/profile'), ('Mon calendrier', '/CRM/calendar'))]
        result['actions'] = [action for action in result['actions'] if action['value'] != 'create:lead'] + [
            {'value': 'create:task', 'label': 'Créer : Tâche', 'icon': 'fa-solid fa-list-check'},
            {'value': 'create:contact', 'label': 'Créer : Contact', 'icon': 'fa-solid fa-address-book'}]
        return result
    menus.catalogue = catalogue


try:
    demo_menus()
except (AttributeError, KeyError, TypeError) as error:
    warn(f'the menu fixture changed shape ({error!r}); the menu editor shows Triplan\'s sample menus')


class Capture:
    """Stands in for the handler so the preview's own page builder can run unchanged."""

    def __init__(self, server, headers=None):
        self.server = server
        self.headers = headers
        self.wfile = io.BytesIO()

    # The page builder asks the handler for its own loopback origin (Triplan #1017).
    base_url = preview.Handler.base_url

    def send_response(self, *args):
        pass

    def send_header(self, *args):
        pass

    def end_headers(self):
        pass


class DemoHandler(preview.Handler):
    def end_headers(self):
        self.send_header('X-ERP-Next-Demo', 'synthetic-data-only')
        super().end_headers()

    def send_json(self, data, *args, **kwargs):
        # The fixtures call the signed-in user "Test Agent"; the demo shows the same person everywhere.
        data = json.loads(json.dumps(data, ensure_ascii=False).replace('Test Agent', USER['name']))
        super().send_json(data, *args, **kwargs)

    def send_bytes(self, payload, content_type):
        self.send_response(200)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/', '/index.html', '/CRM', '/CRM/', '/CRM/home'):
            self.send_response(302)
            self.send_header('Location', HOME)
            self.end_headers()
            return
        if path == '/__demo__/neutral.css':
            self.send_bytes((DEMO / 'neutral.css').read_bytes(), 'text/css; charset=utf-8')
            return
        if path.startswith('/assets/crm-next/') and path.endswith(('.css', '.js')):
            target = (BUNDLE / unquote(path[len('/assets/crm-next/'):])).resolve()
            if target.is_relative_to(BUNDLE.resolve()) and target.is_file() and 'tinymce' not in target.parts:
                kind = 'text/css' if path.endswith('.css') else 'text/javascript'
                self.send_bytes(neutralize(target.read_text(encoding='utf-8')).encode('utf-8'), kind + '; charset=utf-8')
                return
        super().do_GET()

    def document(self, parsed):
        capture = Capture(self.server, self.headers)
        preview.Handler.document(capture, parsed)
        host = self.headers.get('Host', '')
        origin = 'http://' + host if LOCAL_HOST.fullmatch(host) else None
        html = demo_document(capture.wfile.getvalue().decode('utf-8'), origin)
        self.send_bytes(html.encode('utf-8'), 'text/html; charset=utf-8')


def main():
    parser = argparse.ArgumentParser(description='ERP Next demo (synthetic data, local only).')
    parser.add_argument('--port', type=int, default=5190)
    args = parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1', args.port), DemoHandler) as server:
        server.record_delay_ms = 0
        print(f'ERP Next demo: http://127.0.0.1:{args.port}/ (synthetic data, nothing is saved)', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
