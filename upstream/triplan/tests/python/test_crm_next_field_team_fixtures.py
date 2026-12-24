import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('field_team_fixture', 'scripts/crm_next_field_team_fixtures.py')
users = load('user_fixture_for_field_team', 'scripts/crm_next_user_fixtures.py')
for name, value in load('triplan_samples_for_field_team', 'scripts/crm_next_triplan_samples.py').users(users).items():
    setattr(users, name, value)  # Triplan's roles, as crm_next_application.py gives them to the preview.


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Handler:
    def __init__(self, command='POST'):
        self.command, self.sent = command, []

    def send_json(self, data):
        self.sent.append(data)


class FieldTeamFixturesTest(unittest.TestCase):
    """The accompagnateurs directory (#646) answers like FieldTeamDirectory over the synthetic staff."""

    def setUp(self):
        self.state = {'PreviewError': PreviewError, 'USER_FIXTURE': users,
                      'APPLICATION': {'phone_countries': [{'code': '+212', 'country': 'Maroc', 'label': 'Maroc (+212)'}]}}

    def call(self, command='POST', **params):
        handler = Handler(command)
        self.assertTrue(module.handle(handler, {'action': 'triplan_field_team', **params}, self.state))
        return handler.sent[0]

    def test_other_actions_are_left_to_other_fixtures(self):
        self.assertFalse(module.handle(Handler(), {'action': 'triplan_next_users'}, self.state))

    def test_list_holds_the_field_roles_only_with_read_only_identity(self):
        payload = self.call('GET', operation='list')
        self.assertEqual(['accompagnateur', 'content_creator'], list(payload['roles']))
        self.assertTrue(payload['users'])
        for row in payload['users']:
            self.assertTrue(set(row['roles']) <= set(module.ROLES) and row['roles'])
            self.assertEqual((True, False, False), (row['identity_readonly'], row['can_reset_password'], row['can_change_password']))
        self.assertEqual(len(payload['users']), sum(row['users_count'] for row in payload['role_rows']))

    def test_save_checks_the_version_and_keeps_other_roles(self):
        row = self.call('GET', operation='list')['users'][0]
        stored = self.state['NEXT_USERS'][str(row['id'])]
        stored['roles'].append('customer')
        with self.assertRaises(PreviewError) as stale:
            self.call(operation='save', user_id=str(row['id']), roles='["content_creator"]', status='freelance', version=row['version'])
        self.assertEqual(409, stale.exception.status)
        fresh = next(item for item in self.call('GET', operation='list')['users'] if item['id'] == row['id'])
        with self.assertRaises(PreviewError) as invalid:
            self.call(operation='save', user_id=str(row['id']), roles='["administrator"]', status='team', version=fresh['version'])
        self.assertEqual(422, invalid.exception.status)
        self.call(operation='save', user_id=str(row['id']), roles=json.dumps(['content_creator', 'accompagnateur']), status='freelance', version=fresh['version'])
        self.assertEqual((['customer', 'accompagnateur', 'content_creator'], 'freelance'), (stored['roles'], stored['status']))
        with self.assertRaises(PreviewError) as get:
            self.call('GET', operation='save', user_id=str(row['id']), roles='["accompagnateur"]', status='team', version='x')
        self.assertEqual(405, get.exception.status)

    def test_staff_with_another_role_stays_read_only(self):
        self.call('GET', operation='list')
        stored = next(row for row in self.state['NEXT_USERS'].values() if 'accompagnateur' in row['roles'])
        stored['roles'].append('commercial')
        row = next(item for item in self.call('GET', operation='list')['users'] if item['id'] == stored['id'])
        self.assertFalse(row['can_edit'])
        with self.assertRaises(PreviewError) as refused:
            self.call(operation='save', user_id=str(row['id']), roles='["accompagnateur"]', status='team', version=row['version'])
        self.assertEqual(403, refused.exception.status)

    def test_create_needs_names_and_a_new_email_and_defaults_to_accompagnateur_team(self):
        with self.assertRaises(PreviewError) as missing:
            self.call(operation='create', first_name='Test', last_name='', email='nouveau@example.test')
        self.assertEqual(422, missing.exception.status)
        created = self.call(operation='create', first_name='Test', last_name='Nouveau', email='nouveau@example.test')
        row = self.state['NEXT_USERS'][str(created['id'])]
        self.assertEqual((['accompagnateur'], 'team', 'Non enregistrée'), (row['roles'], row['status'], row['last_login_label']))
        self.assertIn(created['id'], [item['id'] for item in self.call('GET', operation='list')['users']])
        with self.assertRaises(PreviewError) as duplicate:
            self.call(operation='create', first_name='Test', last_name='Doublon', email='NOUVEAU@example.test')
        self.assertEqual(422, duplicate.exception.status)


if __name__ == '__main__':
    unittest.main()
