"""The local menu fixture behaves like CrmMenus for the live editor preview (#660)."""
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('menu_fixtures', Path(__file__).resolve().parents[2] / 'scripts/crm_next_menu_fixtures.py')
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class MenuFixtureTest(unittest.TestCase):
    def setUp(self):
        self.stores = {'PreviewError': PreviewError}

    def call(self, **params):
        return fixtures.handle_menus(params, self.stores)

    def test_list_returns_library_and_optional_catalogue(self):
        plain = self.call(action='crm_menus_list')
        self.assertNotIn('catalogue', plain)
        self.assertEqual(['legacy-administrator', 'menu-sales', 'menu-spare'], [menu['id'] for menu in plain['menus']])
        full = self.call(action='crm_menus_list', catalogue='1')
        self.assertIn('fa-solid fa-list-check', full['catalogue']['icons'])
        self.assertTrue(all(page['url'].startswith('/CRM/') for page in full['catalogue']['pages']))

    def test_save_checks_revision_and_names_then_delete_protects_used_menus(self):
        with self.assertRaises(PreviewError) as stale:
            self.call(action='crm_menus_save', revision='0', menu=json.dumps({'id': 'menu-spare', 'name': 'Réserve', 'surfaces': {}}))
        self.assertEqual(409, stale.exception.status)
        saved = self.call(action='crm_menus_save', revision='1', menu=json.dumps({'id': '', 'name': 'Terrain', 'surfaces': {'header': [], 'desktop': [], 'mobile': []}}))
        self.assertEqual(2, saved['revision'])
        self.assertIn(saved['saved_id'], [menu['id'] for menu in saved['menus']])
        with self.assertRaises(PreviewError):
            self.call(action='crm_menus_save', revision='2', menu=json.dumps({'id': '', 'name': 'terrain', 'surfaces': {}}))
        for protected in ('legacy-administrator', 'menu-sales'):
            with self.assertRaises(PreviewError):
                self.call(action='crm_menus_delete', revision='2', id=protected)
        after = self.call(action='crm_menus_delete', revision='2', id='menu-spare')
        self.assertNotIn('menu-spare', [menu['id'] for menu in after['menus']])

    def test_system_labels_follow_the_served_language_and_save_back_as_defaults(self):
        # #1047: the preview swaps in its CrmNextLocale::t(); the system menu's translated name saved unchanged stays French.
        english = {'Administrateur': 'Administrator', 'Créer : {label}': 'Create: {label}', 'Tâche': 'Task', 'Se déconnecter': 'Sign out'}
        original = fixtures.t
        fixtures.t = lambda text, values=None, context='': original(english.get(text, text), values)
        try:
            listed = self.call(action='crm_menus_list', catalogue='1')
            admin = listed['menus'][0]
            self.assertEqual(('Administrator', [{'id': 'administrator', 'name': 'Administrator'}]), (admin['name'], admin['roles']))
            self.assertEqual(['Create: Task', 'Sign out'], [row['label'] for row in listed['catalogue']['actions'] if row['value'] in ('create:task', 'logout')])
            saved = self.call(action='crm_menus_save', revision='1', menu=json.dumps({'id': admin['id'], 'name': 'Administrator', 'surfaces': admin['surfaces']}))
            self.assertEqual(('Administrator', 'Administrateur'), (saved['menus'][0]['name'], self.stores['MENU_LIBRARY']['menus'][0]['name']))
        finally:
            fixtures.t = original


if __name__ == '__main__':
    unittest.main()
