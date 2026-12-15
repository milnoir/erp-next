import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('my_evaluation_fixture', 'scripts/crm_next_my_evaluation_fixtures.py')


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Handler:
    def __init__(self):
        self.sent = []

    def send_json(self, data):
        self.sent.append(data)


class MyEvaluationFixturesTest(unittest.TestCase):
    """The preview answers like MyEvaluations::request(): anonymous list and detail by opaque key (#649)."""

    def call(self, **params):
        handler = Handler()
        self.assertTrue(module.handle(handler, {'action': 'triplan_my_evaluations', **params}, {'PreviewError': PreviewError}))
        return handler.sent[0]

    def test_other_actions_are_not_handled(self):
        self.assertFalse(module.handle(Handler(), {'action': 'triplan_team_evaluations'}, {'PreviewError': PreviewError}))

    def test_list_returns_the_anonymous_projection_newest_departure_first(self):
        rows = self.call(operation='list')['rows']
        self.assertEqual(['2026-12-06', '2026-12-06', '2026-11-15', '2025-03-02'], [row['date_key'] for row in rows])
        keys = {'key', 'trip', 'date', 'date_key', 'source_label', 'item_type_label', 'accompagnateurs', 'ignored', 'kpi_status', 'answers'}
        for row in rows:
            self.assertEqual(keys, set(row))
            self.assertRegex(row['key'], r'^[a-f0-9]{64}$')
        self.assertEqual((True, 'Ignorée'), (rows[1]['ignored'], rows[1]['kpi_status']))
        self.assertEqual('Legacy', rows[3]['source_label'])
        transport = next(answer for answer in rows[0]['answers'] if answer['key'] == 'score_transport')
        self.assertEqual((True, ''), (transport['not_applicable'], transport['value']))
        self.assertRegex(rows[0]['answers'][-1]['key'], r'^question_[a-f0-9]{64}$')

    def test_detail_answers_the_row_of_a_key_and_refuses_others(self):
        first = self.call(operation='list')['rows'][2]
        self.assertEqual(first, self.call(operation='detail', key=first['key']))
        with self.assertRaises(PreviewError) as missing:
            self.call(operation='detail', key='f' * 64)
        self.assertEqual((404, 'Évaluation indisponible.'), (missing.exception.status, str(missing.exception)))
        for params in ({'operation': 'detail', 'key': '4242'}, {'operation': 'save'}):
            with self.assertRaises(PreviewError) as invalid:
                self.call(**params)
            self.assertEqual(400, invalid.exception.status)


if __name__ == '__main__':
    unittest.main()
