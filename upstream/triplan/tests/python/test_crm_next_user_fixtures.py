import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('user_fixtures', Path(__file__).resolve().parents[2] / 'scripts/crm_next_user_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status):
        super().__init__(message)
        self.status = status


class UsersFixturesTest(unittest.TestCase):
    def setUp(self):
        self.stores = {'PreviewError': PreviewError}

    def call(self, operation, kind='user', identifier='81002', **patch):
        return module.handle_users({'operation': operation, 'kind': kind, 'id': identifier,
                                    'patch': json.dumps(patch)}, self.stores)

    def test_complete_context_has_only_synthetic_contacts_and_independent_role_counts(self):
        context = self.call('context')
        self.assertEqual(28, len(context['users']))
        self.assertTrue(all(user['email'].endswith('@example.test') for user in context['users']))
        photo = next(role for role in context['role_rows'] if role['id'] == 'crm_photo')
        self.assertEqual(0, photo['users_count'])
        self.assertTrue(photo['can_delete'])

    def test_built_in_role_names_follow_the_served_language_until_renamed(self):
        # #1047: the preview swaps in its CrmNextLocale::t(); a built-in role's translated name saved unchanged stays French.
        english = {'Administrateur': 'Administrator', 'Nouveau rôle': 'New role'}
        original, module.t = module.t, lambda text, values=None, context='': english.get(text, text)
        try:
            context = self.call('context')
            self.assertEqual('Administrator', context['roles']['administrator'])
            self.assertEqual('Administrator', next(role for role in context['role_rows'] if role['id'] == 'administrator')['name'])
            self.assertEqual('New role', self.call('read', 'role', 'new')['name'])
            row = self.call('read', 'role', 'administrator')
            saved = self.call('save', 'role', 'administrator', version=row['version'], section='identity', values={'name': 'Administrator'})
            self.assertEqual(('Administrator', 'Administrateur'), (saved['name'], self.stores['NEXT_ROLES']['administrator']['name']))
            renamed = self.call('save', 'role', 'administrator', version=saved['version'], section='identity', values={'name': 'Direction'})
            self.assertEqual(('Direction', 'Direction'), (renamed['name'], self.stores['NEXT_ROLES']['administrator']['name']))
        finally:
            module.t = original

    def test_partial_identity_write_and_stale_version_are_isolated(self):
        row = self.call('read')
        new = self.call('save', version=row['version'], section='identity', values={'first_name': 'Synthetic'})
        self.assertNotEqual(row['version'], new['version'])
        self.assertEqual(row['roles'], new['roles'])
        with self.assertRaises(PreviewError) as result:
            self.call('save', version=row['version'], section='identity', values={'first_name': 'Old'})
        self.assertEqual(409, result.exception.status)

    def test_administrator_and_self_access_remain_protected(self):
        row = self.call('read', 'role', 'administrator')
        with self.assertRaises(PreviewError):
            self.call('save', 'role', 'administrator', version=row['version'], section='actions', values={'action_permissions': {'contact.trash': False}})
        self_user = self.call('read', identifier='81001')
        with self.assertRaises(PreviewError):
            self.call('archive', identifier='81001', version=self_user['version'])

    def test_creation_and_invitation_are_in_memory_and_marked_simulated(self):
        row = self.call('read', 'role', 'new')
        new = self.call('save', 'role', 'new', version=row['version'], section='identity', values={'name': 'Test Local'})
        self.assertFalse(new['access']['allowed'])
        self.assertNotEqual('new', new['id'])
        invitation = module.handle_users({'action': 'crm_invite_user', 'email': 'invited@example.test', 'role': 'commercial'}, self.stores)
        self.assertIn('Aucun email envoyé', invitation['message'])
        self.assertEqual('invited@example.test', invitation['user']['email'])


if __name__ == '__main__':
    unittest.main()
