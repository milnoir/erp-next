from datetime import date
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('ad_cost_fixture', 'scripts/crm_next_ad_cost_fixtures.py')


class PreviewError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Handler:
    def __init__(self):
        self.sent = []

    def send_json(self, data, status=200, success=True):
        self.sent.append((data, status, success))


class AdCostFixturesTest(unittest.TestCase):
    """The preview answers the costs page's production actions with synthetic figures (#651)."""

    def setUp(self):
        module.reset(date(2026, 12, 9))

    def call(self, action, **params):
        handler = Handler()
        self.assertTrue(module.handle(handler, {'action': action, **params}, {'PreviewError': PreviewError}))
        return handler.sent[0]

    def test_other_actions_are_not_handled(self):
        self.assertFalse(module.handle(Handler(), {'action': 'triplan_dashboard_block'}, {'PreviewError': PreviewError}))

    def test_cpl_converts_dollar_spend_with_the_rate_of_its_day(self):
        data, status, success = self.call('dashboard_cpl', start='2026-12-01', end='2026-12-09')
        self.assertEqual((200, True), (status, success))
        # 1 200 MAD + 500 USD × 10,2 (80, and the 420 of the campaigns of #1602); the Google row of 29 November is outside the period.
        self.assertEqual(6300.0, data['overall']['spend'])
        self.assertEqual(['meta'], [row['platform'] for row in data['platforms']])
        self.assertEqual(20, data['overall']['leads'])
        # #1534: bookings, Meta's (None when a day was never read) and when Meta was last read.
        self.assertEqual([(4, 11, False), (6, None, False)], sorted((row['bookings'], row['meta_bookings'], row['cpl_low_sample']) for row in data['campaigns'] if row['leads']))
        self.assertIn('mis à jour à 15:02', data['meta_updated'])
        rows = self.call('dashboard_ad_spend_list')[0]['rows']
        meta = next(row for row in rows if row['source'] == 'api')
        self.assertEqual((816.0, 'MAD', 10.2), (meta['reporting_amount'], meta['reporting_currency'], meta['usd_mad_rate']))

    def test_rate_save_needs_the_current_version(self):
        settings = self.call('dashboard_ad_rate_get')[0]
        self.assertEqual({'effective_date': '2026-12-01', 'rate': 10.2}, settings['current'])
        conflict, status, success = self.call('dashboard_ad_rate_save', rate='10,5', version='stale')
        self.assertEqual((409, False), (status, success))
        self.assertEqual(settings['version'], conflict['settings']['version'])
        saved = self.call('dashboard_ad_rate_save', rate='10,5', version=settings['version'])[0]
        self.assertEqual({'effective_date': '2026-12-09', 'rate': 10.5}, saved['current'])
        with self.assertRaises(PreviewError):
            self.call('dashboard_ad_rate_save', rate='0', version=saved['version'])

    def test_campaign_products_follow_the_choice_then_the_name(self):
        campaign = lambda name: next(row for row in self.call('dashboard_cpl', start='2026-11-01', end='2026-12-09')[0]['campaigns'] if row['campaign'] == name)
        self.assertEqual((False, 'name', 6), tuple(campaign('test_ramadan')[key] for key in ('needs_product', 'product_source', 'same_destination')))
        self.assertTrue(campaign('test_search')['needs_product'])
        chosen = dict(platform='google', campaign='test_search', campaign_id='')
        self.assertEqual('', self.call('triplan_campaign_products', operation='options', **chosen)[0]['choice'])
        self.call('triplan_campaign_products', operation='save', choice='none', expected='', **chosen)
        self.assertEqual((False, 'manual', None), tuple(campaign('test_search')[key] for key in ('needs_product', 'product_source', 'same_destination')))
        for expected, choice in (('', 'youvip'), ('none', 'destination:999')):
            with self.assertRaises(PreviewError):
                self.call('triplan_campaign_products', operation='save', choice=choice, expected=expected, **chosen)
        self.call('triplan_campaign_products', operation='save', choice='', expected='none', **chosen)
        self.assertTrue(campaign('test_search')['needs_product'])

    def test_manual_spend_is_saved_in_mad_edited_and_deleted(self):
        identifier = self.call('dashboard_ad_spend_save', platform='google', campaign='test_local', spend_date='2026-12-08', amount='99.5', note='Test', currency='USD')[0]['id']
        row = next(row for row in self.call('dashboard_ad_spend_list')[0]['rows'] if row['id'] == identifier)
        self.assertEqual(('MAD', 'manual', 99.5), (row['currency'], row['source'], row['amount']))
        self.call('dashboard_ad_spend_save', id=str(identifier), platform='meta', campaign='test_local', spend_date='2026-12-08', amount='120', note='')
        row = next(row for row in self.call('dashboard_ad_spend_list')[0]['rows'] if row['id'] == identifier)
        self.assertEqual(('meta', 120.0), (row['platform'], row['amount']))
        with self.assertRaises(PreviewError):
            self.call('dashboard_ad_spend_save', platform='', spend_date='2026-12-08', amount='1')
        self.call('dashboard_ad_spend_delete', id=str(identifier))
        self.assertNotIn(identifier, [row['id'] for row in self.call('dashboard_ad_spend_list')[0]['rows']])

    def test_meta_sync_replaces_yesterday_and_returns_read_a_destination(self):
        before = [row for row in self.call('dashboard_ad_spend_list')[0]['rows'] if row['source'] == 'api']
        self.assertTrue(self.call('dashboard_meta_ads_sync')[0]['ok'])
        after = [row for row in self.call('dashboard_ad_spend_list')[0]['rows'] if row['source'] == 'api']
        self.assertEqual(len(before), len(after))
        self.assertNotEqual(before[0]['id'], after[0]['id'])
        everything = self.call('dashboard_marketing_returns', start='2026-09-11', end='2026-12-09', destination='0')[0]
        one = self.call('dashboard_marketing_returns', start='2026-09-11', end='2026-12-09', destination='101')[0]
        self.assertTrue(everything['provisional'])
        self.assertEqual(everything['overall']['leads'] // 2, one['overall']['leads'])
        self.assertEqual({'canEdit': True, 'destinations': [{'value': 101, 'label': 'Test — Toubkal'}, {'value': 102, 'label': 'Test — Merzouga'}]}, module.page_config())

    def test_meta_campaigns_can_be_paused_and_given_another_budget(self):
        """The dialog of #1602: each pretend campaign has its own case, and Meta is never reached."""
        campaigns = self.call('dashboard_cpl', start='2026-12-01', end='2026-12-09')[0]['campaigns']
        ids = {row['campaign']: row['campaign_id'] for row in campaigns}
        self.assertEqual('', ids['test_sans_identifiant'])
        states, status, success = self.call('triplan_campaign_controls', operation='states', ids=','.join(filter(None, ids.values())))
        self.assertEqual((200, True, True, True), (status, success, states['can_manage'], states['simulated']))
        self.assertEqual({'daily', 'adsets', 'lifetime'}, {state['budget'] for state in states['campaigns']})
        self.assertNotIn(ids['test_absente'], [state['id'] for state in states['campaigns']])

        def act(campaign, operation, **fields):
            shown = self.call('triplan_campaign_controls', operation='read', campaign_id=ids[campaign])[0]['state']
            return self.call('triplan_campaign_controls', operation=operation, campaign_id=ids[campaign], **{'expected': shown['version'], **fields})

        data, status, _ = act('test_ramadan', 'budget', amount='60,50')
        self.assertEqual((200, 6050, '4000', '6050', 'done'), (status, data['state']['amount'], data['history'][0]['old'], data['history'][0]['new'], data['history'][0]['outcome']))
        self.assertEqual((400, 6050), (lambda answer: (answer[1], answer[0]['state']['amount']))(act('test_ramadan', 'budget', amount='100,01')))
        self.assertEqual(409, act('test_ramadan', 'pause', expected='ACTIVE|daily|4000')[1])
        self.assertEqual('PAUSED', act('test_ramadan', 'pause')[0]['state']['status'])
        for campaign, expected in {'test_refus': 'ACTIVE', 'test_sans_reponse': 'ACTIVE', 'test_illisible': None}.items():
            data, status, _ = act(campaign, 'pause')
            self.assertEqual((422, expected), (status, data['state'] and data['state']['status']), campaign)


if __name__ == '__main__':
    unittest.main()
