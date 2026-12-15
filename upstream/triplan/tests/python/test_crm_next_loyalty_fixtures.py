import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('loyalty_fixture', 'scripts/crm_next_loyalty_fixtures.py')


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Handler:
    def __init__(self):
        self.sent = []

    def send_json(self, data, status=200, success=True):
        self.sent.append((data, status, success))


def person(contact_id, first, last):
    return {'id': contact_id, 'first_name': first, 'last_name': last, 'email': 'test.%d@example.test' % contact_id, 'reward_points': 0,
            'contact_phones': [{'id': 'phone-%d' % contact_id, 'phone': '+212600000000'}],
            'contact_emails': [{'id': 'email-%d' % contact_id, 'email': 'test.%d@example.test' % contact_id}]}


def state():
    touched = []
    return {'CONTACTS': {2001: person(2001, 'Test', 'Contact 01'), 2005: person(2005, 'Test', 'Contact 05')}, 'REVISIONS': {}, 'LEADS': [],
            'NONCE': 'preview-nonce', 'PreviewError': PreviewError, 'touch': touched.extend, 'TOUCHED': touched}


class LoyaltyRegisterFixtureTest(unittest.TestCase):
    def test_register_reads_the_contact_card_wallets_in_the_server_shape(self):
        data = module.register(state())
        self.assertEqual([row['id'] for row in data['activity']], [1, 2, 3, 4, 5, 6])
        self.assertEqual([(row['contact_id'], row['type_label'], row['points']) for row in data['activity']],
                         [(2001, 'Dépense', -10000), (2001, 'Gain', 9000), (2901, 'Gain', 120), (2903, 'Gain', 40), (2001, 'Dépense', -5000), (2001, 'Gain', 18400)])
        first = data['activity'][0]
        self.assertEqual({key: first[key] for key in ('contact_name', 'type', 'source', 'reference', 'reason', 'remaining', 'expiry', 'cancel')},
                         {'contact_name': 'Test Contact 01', 'type': 'spent', 'source': 'Échange de points', 'reference': 'Coupon #9101', 'reason': '',
                          'remaining': None, 'expiry': '', 'cancel': {'coupon_id': 9101}})
        self.assertEqual((data['activity'][1]['remaining'], data['activity'][4]['cancel']), (9000, None))
        self.assertEqual([(row['rank'], row['contact_id'], row['balance']) for row in data['contacts']], [(1, 2001, 12400), (2, 2901, 120), (3, 2903, 40)])
        self.assertEqual(data['contacts'][0]['schedule'], [{'date': '2027-03-02 09:00:00', 'points': 18400}, {'date': '2028-11-20 11:05:00', 'points': 9000}])
        # The preview accepts its own nonce only.
        self.assertEqual((data['can_cancel'], data['nonce']), (True, 'preview-nonce'))

    def test_a_cancellation_from_the_page_shows_in_the_register(self):
        preview = state()
        module.register(preview)
        handler = Handler()
        module.EXTRAS.loyalty(handler, {'operation': 'cancel_unlock', 'coupon_id': '9101', 'reason': 'Test — erreur', 'view': 'data'}, preview, 2001)
        data = module.register(preview)
        refund = next(row for row in data['activity'] if row['type'] == 'refund')
        self.assertEqual((refund['type_label'], refund['points'], refund['reason'], refund['reference'], refund['cancel']), ('Restitution', 10000, 'Test — erreur', '', None))
        self.assertIsNone(next(row for row in data['activity'] if row['reference'] == 'Coupon #9101')['cancel'])
        self.assertEqual(data['contacts'][0]['balance'], 22400)
        module.EXTRAS.loyalty(handler, {'operation': 'cancel_points', 'event_id': 'lot:c', 'reason': 'Test — doublon', 'view': 'data'}, preview, 2001)
        data = module.register(preview)
        cancellation = next(row for row in data['activity'] if row['type_label'] == 'Annulation')
        self.assertEqual((cancellation['points'], cancellation['reason'], cancellation['cancel']), (-9000, 'Test — doublon', None))
        self.assertEqual(next(row for row in data['activity'] if row['points'] == 9000)['remaining'], 0)

    def test_only_the_register_action_is_answered(self):
        handler = Handler()
        self.assertFalse(module.handle(handler, {'action': 'tp_loyalty_manage'}, state()))
        self.assertTrue(module.handle(handler, {'action': 'triplan_loyalty_register'}, state()))
        self.assertEqual(sorted(handler.sent[0][0]), ['activity', 'can_cancel', 'contacts', 'nonce'])


if __name__ == '__main__':
    unittest.main()
