import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('equipment_fixture', ROOT / 'scripts/crm_next_equipment_fixtures.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Handler:
    command = 'POST'

    def __init__(self):
        self.sent = []

    def send_json(self, data):
        self.sent.append(data)


class EquipmentFixturesTest(unittest.TestCase):
    """The preview's equipment (#1587) answers with the shapes of Equipment over synthetic objects."""

    def setUp(self):
        self.state = {'PreviewError': PreviewError}

    def call(self, operation, **params):
        handler = Handler()
        self.assertTrue(module.handle(handler, {'action': 'triplan_next_equipment', 'operation': operation, **{key: str(value) for key, value in params.items()}}, self.state))
        return handler.sent[0]

    def test_every_state_is_on_the_board_and_the_history_only_on_the_record(self):
        board = self.call('board')
        self.assertEqual({row['status'] for row in board['rows']}, {'bureau', 'remis', 'a_confirmer', 'en_retard', 'panne', 'perdu', 'retire'})
        self.assertFalse(any('history' in row for row in board['rows']))
        self.assertEqual(self.call('read', equipment_id=31)['history'][0]['action'], 'recu')

    def test_an_object_changes_hands_only_when_it_is_confirmed(self):
        waiting = self.call('mine')['to_confirm'][0]
        self.assertEqual(self.call('read', equipment_id=waiting['id'])['holder']['id'], 9101)
        mine = self.call('confirm', equipment_id=waiting['id'], version=waiting['version'])
        self.assertEqual((mine['to_confirm'], self.call('read', equipment_id=waiting['id'])['holder']['id']), ([], 9105))
        with self.assertRaises(PreviewError) as refused:
            self.call('confirm', equipment_id=waiting['id'], version=waiting['version'])
        self.assertEqual(refused.exception.status, 409)

    def test_a_new_object_takes_the_next_number_and_a_repeated_uuid_adds_nothing(self):
        values = '{"type": "Talkie", "number": "", "price": "12,5"}'
        added = self.call('create', uuid='u-1', values=values)
        self.assertEqual((added['label'], added['purchase']['price'], self.call('create', uuid='u-1', values=values)['id']), ('Talkie 05', 12.5, added['id']))

    def test_the_card_and_a_departure_name_what_the_person_holds(self):
        self.assertEqual([row['label'] for row in self.call('person', user_id=9101)['items']], module.held_labels(self.state, 9101))


if __name__ == '__main__':
    unittest.main()
