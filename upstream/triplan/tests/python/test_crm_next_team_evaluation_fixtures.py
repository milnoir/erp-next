import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('team_evaluation_fixture', Path(__file__).resolve().parents[2] / 'scripts/crm_next_team_evaluation_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def answers(providers, drivers=()):
    return {'answers': {'team_score': '8'}, 'providers': {str(pid): {'provider_score': '7'} for pid in providers},
            'drivers': {key: {'driver_score': '6'} for key in drivers}, 'blacklist': {'enabled': False, 'lead_ids': [], 'reason': ''}}


class TeamEvaluationFixturesTest(unittest.TestCase):
    def setUp(self):
        self.state = {'PreviewError': PreviewError}
        module.seed(self.state)

    def test_read_accepts_a_personal_link_value_and_hides_answered_forms(self):
        form = module.form(self.state, '7701-' + 'a' * 32)
        self.assertEqual((7701, 'pending', 2, 1, 3), (form['id'], form['state'], len(form['providers']), len(form['drivers']), len(form['participants'])))
        done = module.form(self.state, '7702')
        self.assertEqual(('submitted', [], [], []), (done['state'], done['form']['questions'], done['providers'], done['participants']))
        with self.assertRaises(PreviewError) as refused:
            module.form(self.state, '9999')
        self.assertEqual(403, refused.exception.status)
        self.assertTrue(module.form(self.state, '', preview=True)['preview'])

    def test_submit_checks_ratings_and_blacklist_then_freezes(self):
        payload = answers([8101, 8102], ['8101_5101'])
        payload['providers']['8102'] = {}
        with self.assertRaises(PreviewError) as missing:
            module.submit(self.state, 7701, payload)
        self.assertEqual(422, missing.exception.status)
        payload = answers([8101, 8102], ['8101_5101'])
        payload['blacklist'] = {'enabled': True, 'lead_ids': [], 'reason': 'Test'}
        with self.assertRaises(PreviewError):
            module.submit(self.state, 7701, payload)
        payload['blacklist']['lead_ids'] = [1002]
        self.assertEqual('submitted', module.submit(self.state, 7701, payload)['state'])
        self.assertEqual('submitted', module.submit(self.state, 7701, {})['state'])

    def test_a_changed_provider_list_is_refused_once_then_shown(self):
        with self.assertRaises(PreviewError) as changed:
            module.submit(self.state, 7703, answers([8101]))
        self.assertEqual(409, changed.exception.status)
        self.assertEqual([8101, 8103], [row['id'] for row in module.form(self.state, '7703')['providers']])
        self.assertEqual('submitted', module.submit(self.state, 7703, answers([8101, 8103]))['state'])



class Handler:
    def __init__(self, command='POST'):
        self.command, self.sent = command, []

    def send_json(self, data):
        self.sent.append(data)


class TeamEvaluationOfficeFixturesTest(unittest.TestCase):
    """The office list (#648) answers like TeamEvaluations::request() list, moderate and delete."""

    def setUp(self):
        self.state = {'PreviewError': PreviewError}

    def call(self, operation, command='POST', **params):
        handler = Handler(command)
        self.assertTrue(module.handle(handler, {'action': 'triplan_team_evaluations', 'operation': operation, **params}, self.state))
        return handler.sent[0]

    def row(self, identifier):
        return next(row for row in self.call('list', 'GET')['rows'] if row['id'] == identifier)

    def test_list_presents_every_evaluation_newest_first_for_administrators(self):
        payload = self.call('list', 'GET')
        self.assertTrue(payload['can_moderate'])
        self.assertEqual([7715, 7714, 7713, 7712, 7711], [row['id'] for row in payload['rows']])
        pending, answered = self.row(7711), self.row(7713)
        self.assertEqual(('pending', 3006, 8001, 'accepted'), (pending['state'], pending['edition_id'], pending['user_id'], pending['messages']['first']['phase']))
        self.assertEqual(('submitted', '9', 8, 9), (answered['state'], answered['answers']['team_score'], answered['scores']['8101'], answered['driver_scores']['8101_5101']))
        self.assertIn({'name': 'retired', 'label': 'Question retirée', 'type': 'text', 'scope': 'general', 'enabled': False}, answered['form']['questions'])

    def test_moderate_checks_state_version_and_targets_then_answers_the_new_version(self):
        row = self.row(7713)
        with self.assertRaises(PreviewError) as stale:
            self.call('moderate', id='7713', payload=json.dumps({'ignored': True, 'version': 'old'}))
        self.assertEqual(409, stale.exception.status)
        with self.assertRaises(PreviewError) as pending:
            self.call('moderate', id='7711', payload=json.dumps({'version': self.row(7711)['version']}))
        self.assertEqual(409, pending.exception.status)
        with self.assertRaises(PreviewError) as invalid:
            self.call('moderate', id='7713', payload=json.dumps({'ignored_providers': [9999], 'version': row['version']}))
        self.assertEqual(422, invalid.exception.status)
        saved = self.call('moderate', id='7713', payload=json.dumps({'ignored': False, 'ignored_providers': [8102], 'ignored_drivers': ['8101_5101'], 'version': row['version']}))
        self.assertEqual(([8102], ['8101_5101']), (saved['ignored_providers'], saved['ignored_drivers']))
        self.assertNotEqual(row['version'], saved['version'])
        with self.assertRaises(PreviewError) as get:
            self.call('moderate', 'GET', id='7713', payload=json.dumps({'version': saved['version']}))
        self.assertEqual(405, get.exception.status)

    def test_delete_checks_the_version_hides_the_row_and_answers_a_repeat(self):
        row = self.row(7712)
        with self.assertRaises(PreviewError) as stale:
            self.call('delete', id='7712', payload=json.dumps({'version': 'old'}))
        self.assertEqual(409, stale.exception.status)
        self.assertEqual({'deleted': True}, self.call('delete', id='7712', payload=json.dumps({'version': row['version']})))
        self.assertNotIn(7712, [item['id'] for item in self.call('list', 'GET')['rows']])
        self.assertEqual({'deleted': True}, self.call('delete', id='7712', payload=json.dumps({'version': row['version']})))


if __name__ == '__main__':
    unittest.main()
