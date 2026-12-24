"""Portable CRM Next preview (#1096): the generic preview serves any application's bundle and application module.

Another CRM Next application copies this suite with scripts/preview-crm-next.py and the generic module fixtures;
it does not need Triplan's application module (scripts/crm_next_application.py).
"""
import importlib.util
import json
import os
import re
import socket
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts/preview-crm-next.py'
SHELL = ('<!doctype html><html lang="fr"><head><!--TRIPLAN_NEXT_BOOTSTRAP--><title><!--TRIPLAN_NEXT_PAGE_TITLE--></title><link rel="icon" href="data:,">'
         '<!--CRM_NEXT_I18N--></head><body><a aria-label="<!--TRIPLAN_NEXT_BRAND_HOME_LABEL-->"><!--TRIPLAN_NEXT_BRAND_NAME--></a></body></html>')
APP = '''
ACME = {'hits': 0}


def acme_fixture(handler, params, state):
    if params.get('action') != 'acme_fixture':
        return False
    state['ACME']['hits'] += 1
    handler.send_json({'hits': state['ACME']['hits']})
    return True


register_fixture(acme_fixture)
register_action('acme_save', lambda handler, params: handler.send_json({'saved': params.get('value')}), post=True)
register_records(ids=(501,), sections={'acme': {'main'}}, comments=('acme_comments',), reads=('acme_read',))
register_route(lambda handler, parsed: parsed.path == '/acme/health' and (send_bytes(handler, 'text/plain', b'ok') or True))
application(home='acme', pages=['home', 'acme'], title=lambda page, query: 'Acme · ' + page, brand={**APPLICATION['brand'], 'name': 'Acme', 'icon': 'assets/acme.png'},
            config=lambda query: {'acmeFlag': True}, config_order=['acmeFlag', 'ajaxUrl'])
configure('tasks', ROLES={'manager': 'Manager'})
'''


def load(app='none', bundle=None):
    """Import the preview with an application module ('none': the neutral one) and, optionally, another bundle."""
    saved = {key: os.environ.get(key) for key in ('CRM_NEXT_PREVIEW_APP', 'CRM_NEXT_PREVIEW_BUNDLE')}
    os.environ['CRM_NEXT_PREVIEW_APP'] = str(app)
    if bundle:
        os.environ['CRM_NEXT_PREVIEW_BUNDLE'] = str(bundle)
    else:
        os.environ.pop('CRM_NEXT_PREVIEW_BUNDLE', None)
    try:
        spec = importlib.util.spec_from_file_location('crm_next_preview_portable', SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def bundle_with_tasks(folder):
    """A bundle holding the tasks module only; the manifest also lists users, which the application left out."""
    folder = Path(folder)
    (folder / 'core-manifest.json').write_text(json.dumps({'core': ['index.html'], 'modules': {
        'tasks': {'files': ['tasks.js'], 'uses': []}, 'users': {'files': ['users.js'], 'uses': []}}}), encoding='utf-8')
    (folder / 'tasks.js').write_text('window.Tasks = {};\n', encoding='utf-8')
    (folder / 'index.html').write_text(SHELL, encoding='utf-8')
    return folder


class Server:
    def __init__(self, preview):
        self.nonce = preview.NONCE
        quiet = type('QuietHandler', (preview.Handler,), {'log_message': lambda *args: None})
        self.server = preview.PreviewServer(('127.0.0.1', 0), quiet)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def request(self, path, data=None):
        url = f'http://127.0.0.1:{self.server.server_port}{path}'
        body = urllib.parse.urlencode(data).encode() if data is not None else None
        try:
            with urllib.request.urlopen(url, data=body, timeout=10) as response:
                return response.status, response.read().decode('utf-8')
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode('utf-8')

    def api(self, post=False, **values):
        values = {'nonce': self.nonce, **values}
        if post:
            status, body = self.request('/wp-admin/admin-ajax.php', values)
        else:
            status, body = self.request('/wp-admin/admin-ajax.php?' + urllib.parse.urlencode(values))
        return status, json.loads(body)

    def page(self, path):
        status, html = self.request(path)
        config = json.loads(re.search(r'window\.TriplanNextConfig=(.*?);try\{', html, re.S).group(1))
        return status, html, config

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class PortablePreviewTest(unittest.TestCase):
    def serve(self, preview):
        server = Server(preview)
        self.addCleanup(server.close)
        return server

    def test_the_neutral_application_serves_the_generic_modules_of_the_bundle(self):
        preview = load()
        server = self.serve(preview)
        status, html, config = server.page('/CRM/')
        self.assertEqual(status, 200)
        self.assertEqual(config['route']['page'], 'home')
        self.assertEqual(config['allowedPages'][0], 'home')
        self.assertNotIn('<!--TRIPLAN_NEXT_', html)
        self.assertNotIn('finance', config)
        expected = [page for module in preview.MODULES for _, page, _ in preview.MODULE_PAGES.get(module, [])]
        shown = [child['page'] for group in config['navigation']['desktop'] for child in group['children']]
        self.assertEqual(sorted(shown), sorted(expected))
        ids = [group.get('id') for group in config['navigation']['desktop']]
        self.assertTrue(all(ids) and len(ids) == len(set(ids)), ids)  # A submenu is remembered by its id (#1535).
        self.assertTrue(set(expected) <= set(config['allowedPages']))
        # Application actions are not connected; core rules still apply.
        self.assertEqual(server.api(action='get_leads')[0], 405)
        self.assertEqual(server.api(action='get_leads', nonce='wrong')[0], 403)
        status, answer = server.api(action='triplan_record_presence', operation='acquire', token='t', object_id='1')
        self.assertEqual((status, answer['data']['message']), (405, preview.POST_ONLY))
        if preview.TASK_FIXTURE:
            self.assertTrue(server.api(action='triplan_assignments', operation='config')[1]['success'])
        if preview.TASK_FIXTURE and preview.CALENDAR_FIXTURE:
            # The tasks module's source in the agenda (#1116); the application adds none.
            sources = server.api(action='crm_next_calendar', operation='config')[1]['data']['sources']
            self.assertEqual(['events', 'tasks'], [source['key'] for source in sources])

    def test_page_titles_and_the_default_menu_follow_the_language(self):
        """#1302: French is the source; ?locale=en translates every title and menu group with the bundle's dictionaries."""
        preview = load()
        server = self.serve(preview)
        pages = preview.APPLICATION['pages']
        self.assertEqual({'home', *preview.PAGE_TITLES} & set(pages), set(pages))  # Every page has a title.
        menu = lambda config: [title for group in config['navigation']['desktop'] for title in [group['title'], *(child['title'] for child in group['children'])]]
        # English first: the title and the menu are built before anything else sets the served language.
        english = {page: server.page(f'/CRM/{page}?locale=en')[2] for page in pages}
        french = {page: server.page(f'/CRM/{page}')[2] for page in pages}
        entries = preview.locale_entries('en')
        for page in pages:
            with self.subTest(page=page):
                self.assertEqual(french[page]['route']['title'], preview.PAGE_TITLES[page])
                self.assertEqual(english[page]['route']['title'], entries[preview.PAGE_TITLES[page]])
        texts = menu(french['home'])
        self.assertTrue(texts)
        self.assertEqual(menu(english['home']), [entries[text] for text in texts])
        self.assertEqual(('Accueil', 'Home'), (french['home']['route']['title'], english['home']['route']['title']))

    def test_the_title_an_application_gives_is_translated_when_a_dictionary_has_it(self):
        with tempfile.TemporaryDirectory() as folder:
            app = Path(folder) / 'titles.py'
            app.write_text("application(title=lambda page, query: {'home': 'Accueil'}.get(page, 'Acme · ' + page))\n", encoding='utf-8')
            server = self.serve(load(app=app))
            self.assertEqual('Home', server.page('/CRM/home?locale=en')[2]['route']['title'])
            self.assertEqual('Acme · tasks', server.page('/CRM/tasks?locale=en')[2]['route']['title'])
            self.assertEqual('Accueil', server.page('/CRM/home')[2]['route']['title'])

    def test_the_generic_samples_speak_of_no_application(self):
        """#1303: no lead, trip edition or other Triplan word in what the neutral preview shows."""
        preview = load()
        server = self.serve(preview)
        month = date.today().replace(day=1)
        period = {'start': month.isoformat(), 'end': (month + timedelta(days=41)).isoformat()}
        answers = {'page': server.page('/CRM/')[2]}

        def ask(name, **params):
            status, answer = server.api(**params)
            self.assertEqual((status, answer['success']), (200, True), (name, answer))
            answers[name] = answer['data']
            return answer['data']
        if preview.TASK_FIXTURE:
            ask('task config', action='triplan_assignments', operation='config')
            for row in ask('tasks', action='triplan_assignments', operation='list', payload='{"scope": "all", "length": 200}')['rows']:
                ask(f'task {row["id"]}', action='triplan_assignments', operation='read', id=row['id'])
            for kind in preview.TASK_FIXTURE.RELATION_TYPES:
                ask('lookup ' + kind, post=True, action='triplan_assignments', operation='lookup', payload=json.dumps({'type': kind}))
            for tab in ('current', 'history'):
                rows = ask('background ' + tab, action='get_crm_user_tasks', tab=tab)['tasks']
                # The task centre labels these « Leads » and « Lead # »: an application's records only.
                self.assertFalse([row for row in rows if row['lead_ids'] or row['failed_ids'] or any(key.isdigit() for key in row['errors'])])
            ask('inbox', action='triplan_assignment_inbox')
        if preview.USER_FIXTURE:
            ask('users', action='triplan_next_users', operation='context')
        if preview.MENU_FIXTURE:
            ask('menus', action='crm_menus_list', catalogue='1')
            answers['menus']['catalogue'].pop('icons')  # Font Awesome's own search words.
        if preview.CALENDAR_FIXTURE:
            ask('calendar config', action='crm_next_calendar', operation='config')
            ask('calendar', action='crm_next_calendar', operation='range', scope='team', **period)
        if preview.PERSONAL_FIXTURE:
            ask('profile', action='triplan_next_personal', operation='profile')
            for row in ask('sessions', action='triplan_next_personal', operation='calendar', **period)['rows']:
                ask(f'participants {row["id"]}', action='triplan_next_personal', operation='participants', id=row['id'])
        if preview.CONTACTS_FIXTURE:
            ask('contacts', action='crm_next_contacts', operation='list')
        if preview.DASHBOARD_FIXTURE:
            for page in preview.DASHBOARD_FIXTURE.PAGES:
                for block in ask('dashboard ' + page, action='triplan_next_dashboards', page=page, operation='context')['definitions']:
                    data = ask('block ' + block['id'], action='triplan_next_dashboards', page=page, operation='block', block=block['id'], filters=json.dumps(block['defaults']))
                    self.assertTrue(data['metrics'] or all(len(series['data']) == len(data['chart']['labels']) for series in data['chart']['datasets']))

        def texts(value, path):
            if isinstance(value, dict):
                return [text for key, item in value.items() for text in texts(item, f'{path}.{key}')]
            if isinstance(value, list):
                return [text for index, item in enumerate(value) for text in texts(item, f'{path}[{index}]')]
            return [(path, value)] if isinstance(value, str) else []
        words = re.compile(r'\b(leads?|[ée]ditions?|voyag\w*|trips?|randonn\w*|accompagnat\w*|rooming|triplan)\b', re.I)
        self.assertEqual([], [(path, text) for path, text in texts(answers, '') if words.search(text)])

    def test_every_sample_notification_and_linked_contact_opens(self):
        """#1303: a notification opens a task that exists, and a task's contact is one of the contacts module's samples."""
        preview = load()
        if not preview.TASK_FIXTURE:
            self.skipTest('No tasks module in this bundle.')
        server = self.serve(preview)
        read = lambda identifier: server.api(action='triplan_assignments', operation='read', id=identifier)
        rows = server.api(action='triplan_assignment_inbox')[1]['data']['rows']
        self.assertTrue(rows)
        for row in rows:
            status, answer = read(re.fullmatch(r'/CRM/tasks\?task_id=(\d+)', row['url'])[1])
            self.assertEqual(status, 200, row)
            self.assertIn(answer['data']['task']['title'], row['message'])
        tasks = server.api(action='triplan_assignments', operation='list', payload='{"scope": "all", "length": 200}')[1]['data']['rows']
        contacts = [link['key'] for task in tasks for link in read(task['id'])[1]['data']['task']['relations'] if link['type'] == 'contact']
        self.assertEqual(bool(preview.CONTACTS_FIXTURE), bool(contacts))
        for key in contacts:
            self.assertEqual(200, server.api(action='crm_next_contacts', operation='read', id=key)[0], key)

    def test_the_server_lets_a_burst_of_requests_wait(self):
        """#1303: a page asks for its files at once; the standard queue of 5 waiting connections refused some of them."""
        preview = load()
        quiet = type('QuietHandler', (preview.Handler,), {'log_message': lambda *args: None})
        server = preview.PreviewServer(('127.0.0.1', 0), quiet)
        self.addCleanup(server.server_close)
        # Nothing accepts yet: every connection has to fit in the queue.
        clients = []
        self.addCleanup(lambda: [client.close() for client in clients])
        for _ in range(60):
            clients.append(socket.create_connection(server.server_address, timeout=5))
            clients[-1].sendall(b'GET /assets/crm-next/core-manifest.json HTTP/1.0\r\n\r\n')
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        self.assertEqual({b'HTTP/1.0 200 OK'}, {client.makefile('rb').readline().strip() for client in clients})
        self.assertGreaterEqual(server.request_queue_size, 100)
        self.assertIn('with PreviewServer(', SCRIPT.read_text(encoding='utf-8'))  # The command serves with it too.

    def test_a_bundle_with_one_module_loads_only_that_module(self):
        with tempfile.TemporaryDirectory() as folder:
            preview = load(bundle=bundle_with_tasks(folder))
            server = self.serve(preview)
            self.assertEqual(preview.MODULES, ['tasks'])
            self.assertIsNotNone(preview.TASK_FIXTURE)
            self.assertIsNone(preview.USER_FIXTURE)
            status, html, config = server.page('/CRM/tasks')
            self.assertEqual(config['allowedPages'], ['home', 'tasks', 'task-types'])
            self.assertIn('>CRM Next</a>', html)
            self.assertIn('<link rel="icon" href="data:,">', html)
            self.assertEqual(server.api(action='triplan_next_users', operation='list')[0], 405)
            self.assertTrue(server.api(action='triplan_assignments', operation='config')[1]['success'])
            self.assertEqual(server.request('/assets/crm-next/tasks.js')[0], 200)
            self.assertEqual(server.request('/assets/crm-next/users.js')[0], 404)

    def test_an_application_module_registers_its_pages_records_and_actions(self):
        with tempfile.TemporaryDirectory() as folder:
            app = Path(folder) / 'acme_application.py'
            app.write_text(APP, encoding='utf-8')
            preview = load(app=app, bundle=bundle_with_tasks(Path(folder)))
            server = self.serve(preview)
            status, html, config = server.page('/CRM/')
            self.assertEqual(config['route'], {'page': 'acme', 'pipeline': '', 'query': {}, 'title': 'Acme · acme'})
            self.assertEqual(list(config)[:2], ['acmeFlag', 'ajaxUrl'])
            self.assertIn('>Acme</a>', html)
            self.assertIn('<link rel="icon" href="/assets/crm-next/assets/acme.png">', html)
            self.assertNotIn('data:,', html)
            self.assertEqual(server.api(action='acme_fixture')[1]['data'], {'hits': 1})
            self.assertEqual(server.api(action='acme_save', value='x')[0], 405)
            self.assertEqual(server.api(post=True, action='acme_save', value='x')[1]['data'], {'saved': 'x'})
            # Comments, presence and workspace sections of the application's records.
            comment = server.api(post=True, action='acme_comments', operation='create', object_id='501', request_key='k', html='<p>Bonjour</p>')
            self.assertEqual(comment[1]['data']['comment']['text'], 'Bonjour')
            self.assertEqual(server.api(action='acme_comments', object_id='501')[1]['data']['count'], 1)
            presence = server.api(post=True, action='triplan_record_presence', operation='acquire', token='t', object_id='501')
            self.assertTrue(presence[1]['data']['record']['owned'])
            saved = server.api(post=True, action='triplan_next_workspace_preferences', operation='save', user_id='999999', patch='{"acme": {"main": true}}')
            self.assertEqual(saved[1]['data']['sections']['acme'], {'main': True})
            refused = server.api(post=True, action='triplan_next_workspace_preferences', operation='save', user_id='999999', patch='{"acme": {"other": true}}')
            self.assertEqual(refused[0], 422)
            # The navigation menu's state is the core's own (#1535): no registration, only true states are kept.
            menu = lambda patch: server.api(post=True, action='triplan_next_workspace_preferences', operation='save', user_id='999999', patch=json.dumps({'navigation': patch}))
            self.assertEqual(menu({'minimized': True, 'open.docs': True})[1]['data']['sections']['navigation'], {'minimized': True, 'open.docs': True})
            self.assertEqual(server.page('/CRM/')[2]['workspaceSections']['navigation'], {'minimized': True, 'open.docs': True})
            self.assertNotIn('navigation', menu({'minimized': False, 'open.docs': False})[1]['data']['sections'])
            self.assertEqual(menu({'other': True})[0], 422)
            # The groups of open tabs are the core's own too (#1677): keys in, keys and names out, null removes one.
            tabs = lambda patch: server.api(post=True, action='triplan_next_workspace_preferences', operation='save', user_id='999999', patch=json.dumps({'tabs': patch}))[0]
            group = {'name': 'Équipe', 'color': 'amber', 'order': 0, 'tabs': ['501', 'task:4']}
            self.assertEqual(tabs({'gteam': group}), 200)
            self.assertEqual(server.page('/CRM/')[2]['tabGroups'], {'gteam': {**group, 'tabs': [{'key': '501', 'name': ''}, {'key': 'task:4', 'name': ''}]}})
            self.assertEqual(tabs({'bad id': group}), 422)
            self.assertEqual(tabs({'gteam': None}), 200)
            self.assertEqual(server.page('/CRM/')[2]['tabGroups'], {})
            self.assertEqual(server.request('/acme/health'), (200, 'ok'))
            self.assertIn('acme_read', preview.RECORD_READS)
            self.assertEqual(preview.TASK_FIXTURE.ROLES, {'manager': 'Manager'})
            with self.assertRaises(ValueError):
                preview.application(colour='red')
            with self.assertRaises(AttributeError):
                preview.configure('tasks', NO_SUCH_DEFAULT=1)
            with self.assertRaises(ValueError):
                preview.configure('users', ROLES={})


if __name__ == '__main__':
    unittest.main()
