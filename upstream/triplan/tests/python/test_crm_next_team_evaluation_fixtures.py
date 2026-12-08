import importlib.util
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


if __name__ == '__main__':
    unittest.main()
