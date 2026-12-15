import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('travel_promotion_fixture', 'scripts/crm_next_travel_promotion_fixtures.py')


class Handler:
    def __init__(self):
        self.sent = []

    def send_json(self, data, status=200, success=True):
        self.sent.append((data, status, success))


def form(**values):
    base = {'promotion_name': 'Test — Nouveau', 'promotion_code': 'test-nouveau', 'promotion_type': 'percent', 'promotion_value': '10',
            'promotion_scope': 'both', 'promotion_start_date': '', 'promotion_end_date': '', 'promotion_usage_limit': '0', 'promotion_active': '1'}
    return {**base, **values}


def ask(preview, **params):
    handler = Handler()
    module.handle(handler, {'action': 'triplan_travel_promotions', **params}, preview)
    return handler.sent[0]


class TravelPromotionFixtureTest(unittest.TestCase):
    def test_the_list_has_one_code_per_state_in_the_server_order(self):
        data, status, success = ask({}, operation='list')
        self.assertEqual((status, success), (200, True))
        self.assertEqual([row['state'] for row in data['records']], ['active', 'active', 'active', 'scheduled', 'inactive', 'expired', 'archived'])
        self.assertEqual(data['stats'], {'total': 7, 'active': 3, 'scheduled': 1, 'used': 76})
        self.assertEqual(sorted(data['scopes']), ['activity', 'both', 'group_trip'])
        self.assertTrue(all(len(row['version']) == 20 for row in data['records']))

    def test_a_new_code_follows_the_classic_validation(self):
        preview = {}
        record, status, _ = ask(preview, operation='save', **form(promotion_code='test-été 27'))
        self.assertEqual(status, 200)
        self.assertEqual((record['record']['id'], record['record']['code'], record['record']['state']), (7108, 'TEST-ETE27', 'active'))
        for values, code in ((form(promotion_code='TEST-ETE26'), 'duplicate'), (form(promotion_value='120'), 'percent'),
                             (form(promotion_start_date='2027-02-01', promotion_end_date='2027-01-01'), 'dates'), (form(promotion_name=''), 'invalid')):
            data, status, success = ask(preview, operation='save', **values)
            self.assertEqual((status, success, data['code'], data['message']), (422, False, code, module.MESSAGES[code]))

    def test_a_change_or_an_archive_with_an_older_version_is_refused(self):
        preview = {}
        first = next(row for row in ask(preview, operation='list')[0]['records'] if row['id'] == 7101)
        saved, status, _ = ask(preview, operation='save', id='7101', version=first['version'], **form(promotion_name='Test — Offre été', promotion_code='TEST-ETE26'))
        self.assertEqual((status, saved['record']['name'], saved['record']['usage_count']), (200, 'Test — Offre été', 12))
        self.assertNotEqual(saved['record']['version'], first['version'])
        data, status, _ = ask(preview, operation='archive', id='7101', version=first['version'])
        self.assertEqual((status, data['code']), (409, 'conflict'))
        archived, status, _ = ask(preview, operation='archive', id='7101', version=saved['record']['version'])
        self.assertEqual((status, archived['record']['state'], archived['record']['active']), (200, 'archived', False))
        self.assertEqual(ask(preview, operation='archive', id='9999', version='x')[1], 404)

    def test_only_its_own_action_is_answered(self):
        handler = Handler()
        self.assertFalse(module.handle(handler, {'action': 'triplan_loyalty_register'}, {}))
        self.assertEqual(handler.sent, [])
        self.assertEqual(ask({}, operation='delete')[1], 400)


if __name__ == '__main__':
    unittest.main()
