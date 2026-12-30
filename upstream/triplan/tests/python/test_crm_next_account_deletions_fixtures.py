import importlib.util
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('account_deletions_fixture', ROOT / 'scripts/crm_next_account_deletions_fixtures.py')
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


class AccountDeletionsFixturesTest(unittest.TestCase):
    """The preview's « Suppressions de compte » (#1751) answers with the shapes of DeletionOffice over invented customers."""

    def setUp(self):
        self.state = {'PreviewError': PreviewError, 'LEADS': [{'id': 1000 + number, 'contact_id': 2000 + number} for number in range(40)],
                      'EDITIONS': {3001: {'id': 3001}}, 'EDITION_PROVIDERS': {3001: [{'id': 8101}, {'id': 8102}]}}

    def call(self, operation, **params):
        handler = Handler()
        self.assertTrue(module.handle(handler, {'action': 'triplan_next_account_deletions', 'operation': operation, **{key: str(value) for key, value in params.items()}}, self.state))
        return handler.sent[0]

    def refused(self, operation, **params):
        with self.assertRaises(PreviewError) as refused:
            self.call(operation, **params)
        return refused.exception.status

    def test_every_situation_is_on_the_list_and_the_details_only_in_the_record(self):
        board = self.call('board')
        office = (ROOT / 'includes/Website/Account/Deletion/DeletionOffice.php').read_text()
        self.assertEqual({row['label'] for row in board['rows']} | {'unreadable'}, set(re.findall(r"'label' => '(\w+)'", office)))
        self.assertEqual({row['view'] for row in board['rows']}, {'todo', 'waiting', 'done'})
        self.assertFalse(any(set(module.DETAILS) & set(row) for row in board['rows']))
        record = self.call('read', deletion_id=1)
        self.assertLessEqual({*module.DETAILS, *module.ORDER, 'stopped', 'admin', 'now', 'label', 'view'}, set(record))

    def test_a_deletion_restarts_once(self):
        self.assertEqual(self.call('restart', deletion_id=2)['label'], 'running')
        self.assertEqual(self.refused('restart', deletion_id=2), 409)
        self.assertEqual(self.refused('restart', deletion_id=1), 409)

    def test_the_review_ends_when_each_line_was_judged(self):
        record = self.call('read', deletion_id=4)
        conversation = next(item for item in record['review'] if item['what'] == 'conversation')
        for item in record['review'][:2]:
            record = self.call('seen', deletion_id=4, what=item['what'], item=item['id'])
        self.assertEqual((record['seen'], record['count']), (2, 3))
        record = self.call('delete_conversation', deletion_id=4, item=conversation['id'], last=conversation['message'])
        self.assertEqual((record['label'], record['view'], record['review'][2]['seen']['deleted']), ('done', 'done', True))

    def test_what_does_not_exist_is_refused(self):
        self.assertEqual((self.refused('read', deletion_id=999), self.refused('seen', deletion_id=4, what='look_alike', item=1), self.refused('erase', deletion_id=4)), (404, 409, 422))
        self.assertFalse(module.handle(Handler(), {'action': 'another_action'}, self.state))


if __name__ == '__main__':
    unittest.main()
