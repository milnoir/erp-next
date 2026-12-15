import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


module = load('commerce_fixture', 'scripts/crm_next_commerce_fixtures.py')


class Handler:
    def __init__(self):
        self.sent = []

    def send_json(self, data, status=200, success=True):
        self.sent.append((data, status, success))


def ask(preview, action, **params):
    handler = Handler()
    handled = module.handle(handler, {'action': action, **params}, preview)
    return handled, handler.sent[0] if handler.sent else None


class CommerceFixtureTest(unittest.TestCase):
    """« Boutique » (#654) in the loopback preview: CommerceAdminAjax's dashboard and stock adjustment shapes."""

    def test_the_dashboard_has_every_tab_in_the_server_shapes(self):
        handled, (data, status, success) = ask({}, 'triplan_commerce_dashboard')
        self.assertTrue(handled)
        self.assertEqual((status, success), (200, True))
        self.assertEqual(set(data), {'metrics', 'products', 'movements', 'discounts', 'settings', 'categories'})
        self.assertTrue(all(row['title'].startswith('Test — ') for row in data['products']))
        # CommerceAdminAjax::metrics: archived products still count in low stock; untracked ones never do.
        self.assertEqual({key: data['metrics'][key] for key in ('products', 'low_stock', 'out_of_stock')}, {'products': 5, 'low_stock': 4, 'out_of_stock': 1})
        self.assertEqual(data['metrics']['stock'], {'available': 35, 'reserved': 0, 'tracked': 5})
        self.assertEqual([row['id'] for row in data['movements']][:2], [8, 7])
        self.assertEqual(data['movements'][0]['product_name'], 'Test — Sac à dos 30 L')

    def test_an_adjustment_follows_the_operation_and_its_key_records_it_once(self):
        preview = {}
        _, (first, _, _) = ask(preview, 'triplan_commerce_stock_adjust', product_id='9101', operation='decrease', quantity='5', reason='damaged', note='Test', request_key='k-1')
        _, (again, _, _) = ask(preview, 'triplan_commerce_stock_adjust', product_id='9101', operation='decrease', quantity='5', reason='damaged', note='Test', request_key='k-1')
        self.assertEqual((first['movement']['balance'], first['movement']['duplicate']), (0, False))
        self.assertEqual((again['movement']['movement_id'], again['movement']['duplicate']), (first['movement']['movement_id'], True))
        movement = module.dashboard(preview)['movements'][0]
        self.assertEqual((movement['delta'], movement['reason']), (-3, 'damaged: Test'))
        # An untracked product becomes tracked; « set » is the level given.
        _, (tracked, _, _) = ask(preview, 'triplan_commerce_stock_adjust', product_id='9104', operation='set', quantity='7', reason='manual_correction')
        self.assertEqual(tracked['movement']['balance'], 7)
        self.assertTrue(preview['COMMERCE']['products'][9104]['manage_stock'])

    def test_the_classic_refusals(self):
        _, (data, status, success) = ask({}, 'triplan_commerce_stock_adjust', product_id='1', operation='set', quantity='1')
        self.assertEqual((data, status, success), ({'message': 'Produit introuvable.'}, 404, False))
        _, (data, status, _) = ask({}, 'triplan_commerce_stock_adjust', product_id='9101', operation='double', quantity='1')
        self.assertEqual((data['message'], status), ('Operation de stock invalide.', 422))

    def test_a_product_change_needs_the_version_read_and_an_unchanged_stock_records_no_movement(self):
        preview = {}
        _, (read, _, _) = ask(preview, 'triplan_commerce_product_get', product_id='9101')
        product = read['product']
        self.assertEqual(len(product['version']), 20)
        sent = {**{key: product[key] for key in module.VERSIONED}, 'id': 9101, 'title': 'Test — Gourde 75 cl'}
        movements = len(module.dashboard(preview)['movements'])
        _, (saved, status, _) = ask(preview, 'triplan_commerce_product_save', id='9101', product=json.dumps(sent), version=product['version'])
        self.assertEqual((status, saved['product']['title']), (200, 'Test — Gourde 75 cl'))
        self.assertNotEqual(saved['product']['version'], product['version'])
        self.assertEqual(len(module.dashboard(preview)['movements']), movements)
        # The version read before that change is refused.
        _, (data, status, success) = ask(preview, 'triplan_commerce_product_save', id='9101', product=json.dumps(sent), version=product['version'])
        self.assertEqual((data, status, success), ({'message': 'Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.', 'code': 'conflict'}, 409, False))
        # A changed stock is written with its movement.
        _, (saved, _, _) = ask(preview, 'triplan_commerce_product_save', id='9101', product=json.dumps({**sent, 'stock_quantity': 9}), version=saved['product']['version'])
        self.assertEqual((saved['product']['available_stock'], module.dashboard(preview)['movements'][0]['delta']), (9, 6))

    def test_a_new_product_is_created_once_per_key_then_archived(self):
        preview = {}
        sent = {'id': None, 'title': 'Test — Gourde', 'slug': '', 'short_description': '', 'description': '', 'category_id': '41', 'type': 'simple', 'sku': 'TEST-NEW',
                'regular_price': 150, 'sale_price': None, 'sale_start': None, 'sale_end': None, 'manage_stock': False, 'stock_quantity': None, 'stock_status': 'instock',
                'low_stock_threshold': 5, 'status': 'draft', 'visibility': 'hidden', 'featured': False, 'featured_image_id': None, 'gallery_image_ids': []}
        _, (first, _, _) = ask(preview, 'triplan_commerce_product_save', id='0', product=json.dumps(sent), request_key='ABC-123-456-789-0000')
        _, (again, _, _) = ask(preview, 'triplan_commerce_product_save', id='0', product=json.dumps(sent), request_key='abc-123-456-789-0000')
        self.assertNotIn('duplicate', first)
        self.assertEqual((again['product']['id'], again['duplicate']), (first['product']['id'], True))
        self.assertEqual(first['product']['category_name'], 'Accessoires')
        _, (data, status, _) = ask(preview, 'triplan_commerce_product_save', id='0', product=json.dumps({**sent, 'sale_price': 150}), request_key='other-key-0000000000')
        self.assertEqual((data['message'], status), ('Ce SKU est deja utilise par un autre produit.', 409))
        _, (data, status, _) = ask(preview, 'triplan_commerce_product_save', id='0', product=json.dumps({**sent, 'sku': '', 'sale_price': 150}), request_key='other-key-0000000000')
        self.assertEqual((data['message'], status), ('Le prix promotionnel doit etre inferieur au prix regulier.', 422))
        _, (data, _, _) = ask(preview, 'triplan_commerce_product_archive', product_id=str(first['product']['id']))
        self.assertEqual(data, {'product_id': first['product']['id']})
        _, (read, _, _) = ask(preview, 'triplan_commerce_product_get', product_id=str(first['product']['id']))
        self.assertEqual((read['product']['status'], read['product']['visibility']), ('archived', 'hidden'))
        self.assertEqual(ask(preview, 'triplan_commerce_product_get', product_id='1')[1], ({'message': 'Produit introuvable.'}, 404, False))

    def test_a_promotion_is_saved_with_its_version_and_a_new_one_once_with_its_key(self):
        preview = {}
        _, (data, _, _) = ask(preview, 'triplan_commerce_dashboard')
        self.assertEqual(sorted(row['name'] for row in data['discounts']), ['Test — Accessoires', 'Test — Ancienne remise', 'Test — Printemps', 'Test — Rentrée', 'Test — Été'])
        summer = next(row for row in data['discounts'] if row['code'] == 'TESTETE')
        self.assertRegex(summer['version'], r'^[a-f0-9]{20}$')
        sent = {key: summer[key] for key in ('name', 'code', 'type', 'value', 'scope', 'product_ids', 'category_ids', 'starts_at', 'ends_at', 'minimum_amount', 'usage_limit', 'active', 'stackable')}
        _, (saved, status, _) = ask(preview, 'triplan_commerce_discount_save', id=str(summer['id']), version=summer['version'], discount=json.dumps({**sent, 'id': summer['id'], 'value': 12, 'starts_at': '2026-07-01T08:30'}))
        self.assertEqual((status, saved['discount']['value'], saved['discount']['starts_at']), (200, 12.0, '2026-07-01 08:30:00'))
        self.assertNotEqual(saved['discount']['version'], summer['version'])
        _, (data, status, _) = ask(preview, 'triplan_commerce_discount_save', id=str(summer['id']), version=summer['version'], discount=json.dumps({**sent, 'id': summer['id']}))
        self.assertEqual((data, status), ({'message': 'Cette promotion a changé depuis son ouverture. Actualisez-la avant de réessayer.', 'code': 'conflict'}, 409))
        new = {**sent, 'name': 'Test — Nouvelle', 'code': 'test-nouvelle', 'id': None}
        _, (first, _, _) = ask(preview, 'triplan_commerce_discount_save', id='0', discount=json.dumps(new), request_key='key-0000000000000001')
        _, (retry, _, _) = ask(preview, 'triplan_commerce_discount_save', id='0', discount=json.dumps(new), request_key='KEY-0000000000000001')
        self.assertEqual((first['discount']['code'], retry['discount']['id'], retry['duplicate']), ('TEST-NOUVELLE', first['discount']['id'], True))
        _, (data, status, _) = ask(preview, 'triplan_commerce_discount_save', id='0', discount=json.dumps(new), request_key='key-0000000000000002')
        self.assertEqual((data['message'], status), ('Ce code promotionnel existe deja.', 409))
        _, (data, status, _) = ask(preview, 'triplan_commerce_discount_save', id='0', discount=json.dumps({**new, 'code': '', 'value': 150}))
        self.assertEqual((data['message'], status), ('Une remise en pourcentage ne peut pas depasser 100 %.', 422))
        _, (data, status, _) = ask(preview, 'triplan_commerce_discount_save', id='0', discount=json.dumps({**new, 'code': '', 'scope': 'categories', 'category_ids': []}))
        self.assertEqual((data['message'], status), ('Selectionnez au moins une categorie pour cette promotion.', 422))
        # Archived, then saved as active: no longer archived.
        _, (data, _, _) = ask(preview, 'triplan_commerce_discount_archive', discount_id=str(first['discount']['id']))
        _, (read, _, _) = ask(preview, 'triplan_commerce_discount_get', discount_id=str(first['discount']['id']))
        self.assertEqual((read['discount']['status'], read['discount']['active']), ('archived', False))
        _, (saved, _, _) = ask(preview, 'triplan_commerce_discount_save', id=str(first['discount']['id']), version=read['discount']['version'], discount=json.dumps({**new, 'id': first['discount']['id'], 'active': True}))
        self.assertEqual((saved['discount']['status'], saved['discount']['active']), ('', True))
        self.assertEqual(ask(preview, 'triplan_commerce_discount_get', discount_id='1')[1], ({'message': 'Promotion introuvable.'}, 404, False))

    def test_the_settings_need_a_migration_ready_to_turn_native_commerce_on(self):
        preview = {}
        settings = {'native_commerce_enabled': True, 'shop_coming_soon': False, 'public_catalog_enabled': True, 'native_cart_enabled': True, 'default_low_stock_threshold': 3}
        _, (data, status, success) = ask(preview, 'triplan_commerce_settings_save', settings=json.dumps(settings))
        self.assertEqual((status, success, data['message']), (409, False, 'La migration commerce doit etre complete et sans conflit avant l activation.'))
        self.assertEqual(data['migration']['readiness'], {'ready': False, 'items_pending': 2, 'conflicting_fields': 1})
        _, (dashboard, _, _) = ask(preview, 'triplan_commerce_dashboard')
        self.assertEqual((dashboard['settings']['native_commerce_enabled'], dashboard['settings']['shop_coming_soon']), (False, True))
        _, (data, status, _) = ask(preview, 'triplan_commerce_settings_save', settings=json.dumps({**settings, 'native_commerce_enabled': False}))
        self.assertEqual((status, data['migration']), (200, None))
        self.assertEqual({key: data['settings'][key] for key in settings}, {**settings, 'native_commerce_enabled': False})
        # Only an explicit value changes the pause.
        _, (data, _, _) = ask(preview, 'triplan_commerce_settings_save', settings=json.dumps({'default_low_stock_threshold': 4}))
        self.assertEqual((data['settings']['shop_coming_soon'], data['settings']['default_low_stock_threshold']), (False, 4))

    def test_other_actions_are_left_to_the_preview_and_the_page_gets_its_nonce(self):
        self.assertEqual(ask({}, 'triplan_commerce_order_save'), (False, None))
        self.assertEqual(module.page_config('n'), {'nonce': 'n', 'tabs': ['overview', 'catalog', 'stock', 'discounts', 'settings']})


if __name__ == '__main__':
    unittest.main()
