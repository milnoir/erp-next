"""Local preview behavior only; these fixtures never contact a real CRM."""
import importlib.util
import json
from pathlib import Path
import unittest


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class EvaluationFixturesTest(unittest.TestCase):
    def setUp(self):
        self.fixture = load('evaluation_fixture', 'crm_next_evaluation_fixtures.py')
        self.preview = load('evaluation_preview', 'preview-crm-next.py')
        self.stores = vars(self.preview)
        self.stores.pop('EVALUATIONS', None)
        self.stores['EVALUATION_TODAY'] = '2026-11-23'
        self.fixture.seed_evaluations(self.stores)

    def call(self, operation, **values):
        return self.fixture.handle_evaluations({'operation': operation, **values}, self.stores)

    def save(self, answers=None, ignored=False, **values):
        row = self.call('read', id=120001)
        self.preview.presence({'operation': 'acquire', 'object_id': '120001', 'token': 'test-evaluation-lease-token'})
        return self.call('save', id=120001, patch=json.dumps({'answers': answers or {}, 'ignored': ignored, 'version': values.get('version', row['version'])}),
                         _crm_presence=json.dumps({'120001': {'token': 'test-evaluation-lease-token', 'revision': self.stores['REVISIONS'][120001]}}))

    def test_seed_registers_records_and_shared_presence_without_touching_other_fixtures(self):
        self.assertEqual(len(self.stores['EVALUATIONS']), 28)
        self.assertEqual(self.stores['REVISIONS'][120001], 1)
        self.assertIn(1001, self.stores['REVISIONS'])
        rows = self.call('list', length='20')
        self.assertEqual((rows['total'], rows['filtered'], len(rows['rows'])), (28, 28, 20))
        self.assertTrue(all(row['full_name'].startswith('Test ') for row in rows['rows']))
        self.fixture.seed_evaluations(self.stores)
        self.assertEqual(self.stores['REVISIONS'][120001], 1)

    def test_table_pagination_search_and_status_filter(self):
        first = self.call('list', start='0', length='20')
        second = self.call('list', start='20', length='20')
        self.assertFalse({row['id'] for row in first['rows']}.intersection(row['id'] for row in second['rows']))
        self.assertEqual(len(second['rows']), 8)
        self.assertEqual(self.call('list', search='missing-test')['filtered'], 0)
        ignored = self.call('list', col_filter_kpi_status=json.dumps({'type': 'multi-select', 'values': ['Ignorée']}))
        self.assertEqual(ignored['filtered'], 1)
        self.assertTrue(ignored['rows'][0]['ignored'])
        self.assertEqual(self.call('list', search='test voyageur 01')['rows'][0]['id'], 120001)

    def test_read_contains_snapshot_skip_and_real_version_shape(self):
        row = self.call('read', id='120001')
        self.assertEqual(row['revisions'], {'120001': 1})
        food = next(field for field in row['survey_answers'] if field['name'] == 'score_food')
        self.assertEqual(food['value'], '')
        self.assertTrue(food['not_applicable'])
        self.assertTrue(food['allow_not_applicable'])
        with self.assertRaises(self.preview.PreviewError):
            self.call('read', id='999')

    def test_atomic_save_preserves_other_answers_updates_revision_and_na(self):
        before = self.call('read', id=120001)
        saved = self.save({'score_food': '9', 'notes_procedure': 'Test revised comment'})
        self.assertEqual(saved['score_food'], '9')
        self.assertEqual(saved['notes_procedure'], 'Test revised comment')
        self.assertEqual(saved['score_globale'], before['score_globale'])
        self.assertEqual(saved['revisions'], {'120001': 2})
        skipped = self.save({'score_food': None})
        self.assertTrue(next(field for field in skipped['survey_answers'] if field['name'] == 'score_food')['not_applicable'])
        self.assertEqual(skipped['score_food'], '')

    def test_invalid_answers_and_stale_claims_do_not_partially_save(self):
        before = self.call('read', id=120001)
        with self.assertRaises(self.preview.PreviewError):
            self.save({'notes_procedure': 'must not persist', 'score_food': '11'})
        self.assertEqual(self.call('read', id=120001), before)
        self.save({'score_food': '8'})
        with self.assertRaises(self.preview.PreviewError):
            self.save({'score_food': '7'}, version=before['version'])
        self.assertEqual(self.call('read', id=120001)['score_food'], '8')
        self.preview.presence({'operation': 'release', 'object_id': '120001', 'token': 'test-evaluation-lease-token'})
        current = self.call('read', id=120001)
        with self.assertRaises(self.preview.PreviewError):
            self.call('save', id=120001, patch=json.dumps({'answers': {}, 'ignored': True, 'version': current['version']}), _crm_presence='{}')

    def test_report_catalog_filters_empty_intersection_and_ignored_moderation(self):
        report = self.call('report', include_catalog='1')
        self.assertEqual(len(report['catalog']), 3)
        self.assertEqual(len(report['questions']), 7)
        food = next(item for item in report['questions'] if item['id'] == 'score_food')
        self.assertGreater(food['not_applicable_count'], 0)
        self.assertLess(food['total'], report['evaluations_count'])
        self.assertEqual(self.call('report', destination='99999')['evaluations_count'], 0)
        self.assertIsNone(self.call('report', source='legacy')['completion_rate'])
        before = report['evaluations_count']
        self.save(ignored=True)
        self.assertEqual(self.call('report')['evaluations_count'], before - 1)
        self.assertEqual(self.call('list')['total'], 28)

    def test_options_guides_and_annual_have_real_contract_shapes(self):
        options = self.call('options')
        self.assertEqual(len(options['destinations']), 3)
        self.assertTrue(all(set(row) == {'value', 'label'} for row in options['accompagnateurs']))
        report = self.call('report', guides='1', include_catalog='1')
        self.assertEqual(len(report['guides']), 2)
        self.assertEqual(report['current_period'], {'year': '2026', 'month': '11'})
        for row in report['guides']:
            self.assertEqual(sum(row['scores'].values()), row['total'])
            self.assertEqual(len(row['scores']), 10)
            self.assertGreaterEqual(row['confidence_score'], 0)
            self.assertLessEqual(row['confidence_score'], row['overall'])
        annual = self.call('annual')
        self.assertEqual(annual['year'], 2026)
        self.assertEqual(len(annual['rates']), 12)
        self.assertIsNone(annual['rates'][0])
        self.assertGreater(annual['rates'][10], 0)


if __name__ == '__main__':
    unittest.main()
