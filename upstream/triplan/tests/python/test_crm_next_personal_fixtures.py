import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('personal_fixture', Path(__file__).resolve().parents[2] / 'scripts/crm_next_personal_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class PersonalFixturesTest(unittest.TestCase):
    def test_profile_copy_and_foreign_scope(self):
        store = {}
        profile = module.handle_personal({'operation': 'profile'}, store)
        profile['channels']['email']['value'] = 'changed@example.test'
        self.assertEqual('sara@example.test', store['PERSONAL_PROFILE']['channels']['email']['value'])
        with self.assertRaises(ValueError):
            module.handle_personal({'operation': 'profile', 'user_id': 5}, store)

    def test_calendar_and_proof_remain_synthetic(self):
        store = {}
        module.seed_personal(store)
        edition = next(iter(store['PERSONAL_EDITIONS'].values()))
        result = module.handle_personal({'operation': 'calendar', 'start': edition['start'], 'end': edition['start']}, store)
        self.assertEqual([edition['id']], [row['id'] for row in result['rows']])
        module.handle_personal({'action': 'crm_profile_request', 'channel': 'phone', 'value': '+212600000003'}, store)
        module.handle_personal({'action': 'crm_profile_confirm_phone', 'channel': 'phone', 'challenge': 'preview-phone-proof', 'code': '123456'}, store)
        self.assertEqual('+212600000003', store['PERSONAL_PROFILE']['channels']['phone']['value'])
        with self.assertRaises(ValueError):
            module.handle_personal({'operation': 'password', 'password': 'never-written'}, store)

if __name__ == '__main__':
    unittest.main()
