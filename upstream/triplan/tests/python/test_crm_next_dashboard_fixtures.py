"""Synthetic dashboard contracts; no real CRM requests or writes."""
import importlib.util
import json
from pathlib import Path
import unittest


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[2] / 'scripts' / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class DashboardFixturesTest(unittest.TestCase):
    def setUp(self):
        self.preview = load('dashboard_preview', 'preview-crm-next.py')
        self.fixture = self.preview.DASHBOARD_FIXTURE  # With Triplan's four pages (crm_next_triplan_dashboards.py).
        self.stores = vars(self.preview)
        self.stores['DASHBOARD_TODAY'] = '2026-11-23'

    def call(self, page='overview', operation='context', **values):
        return self.fixture.handle_dashboards({'page': page, 'operation': operation, **values}, self.stores)

    def save(self, page, patch, **values):
        current = self.call(page)
        return self.call(page, 'save_preferences', user_id='999999', version=current['version'], patch=json.dumps(patch), **values)

    def test_all_four_pages_have_canonical_definitions_and_load_every_block(self):
        for page, count in [('overview', 4), ('lead', 11), ('sales', 4), ('marketing', 7)]:
            context = self.call(page)
            self.assertEqual(len(context['definitions']), count)
            self.assertEqual(context['userId'], 999999)
            self.assertEqual(context['today'], '2026-11-23')
            self.assertEqual(context['defaults'], context['preferences'])
            self.assertEqual(context['destinations'][0]['value'], 9001)
            for definition in context['definitions']:
                payload = self.call(page, 'block', block=definition['id'], filters=json.dumps(definition['defaults']))
                self.assertEqual(payload['kind'], definition['kind'])
                self.assertIn('synthétiques', payload['notices'][0])
                if 'chart' in payload:
                    for series in payload['chart']['datasets']:
                        self.assertEqual(len(series['data']), len(payload['chart']['labels']))
        self.assertNotIn('DASHBOARD_PREFERENCES', self.stores)

    def test_pipeline_uses_actual_counts_map_and_status_catalog_not_invented_metrics(self):
        payload = self.call('sales', 'block', block='sales_product_statuses', filters='{}')
        self.assertEqual(payload['groups'], [])
        self.assertEqual(payload['rows'][0]['type'], 'group_trip')
        self.assertGreater(payload['rows'][0]['counts']['new'], 0)
        self.assertEqual(set(payload['rows'][0]['counts']), {row['key'] for row in payload['statuses']})
        self.assertEqual(payload['rows'][0]['total'], sum(payload['rows'][0]['counts'].values()))

    def test_upcoming_projection_keeps_actual_fixture_ids_and_occupancy(self):
        payload = self.call('overview', 'block', block='ov_upcoming_fill', filters='{}')
        row = next(row for row in payload['rows'] if row['id'] == 3001)
        self.assertEqual(row['objective'], 24)
        self.assertEqual(row['filled'], 18)
        self.assertEqual(row['fill_rate'], 75)
        self.assertNotIn('url', row)
        self.assertFalse(any(row['id'] == 3007 for row in payload['rows']))

    def test_upcoming_period_destinations_and_more_list(self):
        # #1100: optional period (empty by default), destinations, short list then « Voir plus ».
        definition = next(row for row in self.call()['definitions'] if row['id'] == 'ov_upcoming_fill')
        self.assertEqual((definition['controls'], definition['defaults'], definition['options']['range']),
                         (['range', 'destinations'], {'start': '', 'end': '', 'destinations': []}, {'min': '2026-11-23'}))
        ids = lambda rows: [row['id'] for row in rows]
        december = self.call('overview', 'block', block='ov_upcoming_fill', filters=json.dumps({'start': '2026-12-31', 'end': '2026-12-01'}))
        self.assertEqual((ids(december['rows']), december['more'], december['range']), ([3008, 3009, 3010], [], {'start': '2026-12-01', 'end': '2026-12-31'}))
        one = self.call('overview', 'block', block='ov_upcoming_fill', filters=json.dumps({'destinations': [9001]}))
        self.assertEqual(ids(one['rows']), [3001, 3004, 3010])
        with self.assertRaises(self.preview.PreviewError):
            self.call('overview', 'block', block='ov_upcoming_fill', filters=json.dumps({'start': '2026-12-01', 'end': ''}))
        base = self.stores['EDITIONS'][3008]
        for index in range(12):  # later departures beyond J+10: the short list stops at ten
            self.stores['EDITIONS'][4000 + index] = {**base, 'id': 4000 + index, 'date': f'2027-01-{index + 10:02d}'}
        payload = self.call('overview', 'block', block='ov_upcoming_fill', filters='{}')
        self.assertEqual((len(payload['rows']), len(payload['more']), payload['total']), (10, 10, 20))
        self.assertEqual(ids(payload['more'])[-1], 4011)

    def test_filter_validation_matches_strict_numbers_and_normalizes_dates(self):
        for block, patch in [('leads_loyalty_rate', {'year': '2026'}), ('leads_trend', {'destinations': ['9001']}), ('leads_trend', {'start': 'bad'}), ('leads_sex', {'audience': 'unknown'})]:
            with self.subTest(block=block), self.assertRaises(self.preview.PreviewError) as caught:
                self.call('lead', 'block', block=block, filters=json.dumps(patch))
            self.assertEqual(caught.exception.status, 422)
        result = self.save('lead', {'filters': {'leads_trend': {'start': '2026-11-20', 'end': '2026-11-01', 'destinations': [9002, 9001, 9002]}}})
        self.assertEqual(result['preferences']['filters']['leads_trend']['start'], '2026-11-01')
        self.assertEqual(result['preferences']['filters']['leads_trend']['destinations'], [9001, 9002])

    def test_quarter_width_layout_order_and_filters_persist_without_changing_other_page(self):
        initial = self.call('overview'); other = self.call('sales')
        saved = self.save('overview', {'layout': [{'id': 'ov_upcoming_fill', 'cols': 3, 'rows': 7}], 'filters': {'ov_leads_trend': {'granularity': 'week'}}})
        self.assertNotEqual(saved['version'], initial['version'])
        self.assertEqual(len(saved['preferences']['layout']), 4)
        self.assertEqual(saved['preferences']['layout'][0], {'id': 'ov_upcoming_fill', 'cols': 3, 'rows': 7})
        self.assertEqual(self.call('overview')['preferences'], saved['preferences'])
        self.assertEqual(self.call('sales'), other)

    def test_stale_account_invalid_layout_and_partial_failure_do_not_write(self):
        initial = self.call('overview')
        self.save('overview', {'layout': []})
        current = self.call('overview')
        for extra, status in [({'version': initial['version']}, 409), ({'user_id': '7'}, 403), ({'patch': json.dumps({'layout': [{'id': 'ov_acquisition', 'cols': 2, 'rows': 9}]})}, 422), ({'patch': json.dumps({'layout': [], 'filters': {'missing': {}}})}, 422)]:
            args = {'user_id': '999999', 'version': current['version'], 'patch': json.dumps({'layout': []}), **extra}
            with self.subTest(extra=extra), self.assertRaises(self.preview.PreviewError) as caught:
                self.call('overview', 'save_preferences', **args)
            self.assertEqual(caught.exception.status, status)
            self.assertEqual(self.call('overview'), current)

    def test_mobile_layout_is_separate_and_invalid_combined_save_is_atomic(self):
        initial = self.call('overview')
        self.assertTrue(all(row['cols'] == 12 for row in initial['preferences']['mobileLayout']))
        mobile = list(reversed(initial['preferences']['mobileLayout']))
        mobile[0]['rows'] = 17
        saved = self.save('overview', {'mobileLayout': mobile})
        self.assertEqual(saved['preferences']['mobileLayout'], mobile)
        self.assertEqual(saved['preferences']['layout'], initial['preferences']['layout'])
        current = self.call('overview')
        for invalid in (None, [{'id': 'ov_acquisition', 'cols': 12, 'rows': 25}], [{'id': 'another_page', 'cols': 12, 'rows': 6}]):
            with self.subTest(invalid=invalid), self.assertRaises(self.preview.PreviewError):
                self.save('overview', {'layout': [], 'mobileLayout': invalid})
            self.assertEqual(self.call('overview'), current)

    def test_performance_blocks_send_the_shape_of_their_tiles(self):
        for page, identifier in (('overview', 'ov_acquisition'), ('sales', 'sales_nps_week')):
            with self.subTest(page=page):
                shape = next(row for row in self.call(page)['definitions'] if row['id'] == identifier)['skeleton']['tiles']
                groups = self.call(page, 'block', block=identifier, filters='{}')['groups']
                self.assertEqual(shape, [sum(bool(metric.get('lead')) for metric in group['metrics']) for group in groups])

    def test_filters_change_synthetic_counts_and_absent_ratios_stay_null(self):
        all_rows = self.call('lead', 'block', block='leads_sex', filters='{}')
        clients = self.call('lead', 'block', block='leads_sex', filters='{"audience":"clients"}')
        self.assertGreater(sum(all_rows['chart']['datasets'][0]['data']), sum(clients['chart']['datasets'][0]['data']))
        empty = self.call('sales', 'block', block='sales_nps_week', filters='{"start":"2024-01-01","end":"2024-01-02"}')
        self.assertIsNone(next(metric for group in empty['groups'] for metric in group['metrics'] if metric['key'] == 'paid_conversion')['value'])


if __name__ == '__main__':
    unittest.main()
