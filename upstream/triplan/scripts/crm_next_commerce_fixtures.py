"""« Boutique » (#654) for the loopback CRM Next preview: the dashboard, the stock adjustment, the product editor
(triplan_commerce_product_get, _save, _archive), the promotion editor (triplan_commerce_discount_get, _save, _archive)
and the settings (triplan_commerce_settings_save).

Synthetic products and movements in the shapes of CommerceAdminAjax, kept in the preview's state so that a change
stays until the preview restarts. The indicators follow CommerceAdminAjax::metrics; an adjustment follows
InventoryService::adjustOperation (increase, decrease down to zero, set) and its idempotency key: the same request_key
answers the first movement again. A product carries the version of its editable fields: a save sent with another
answers 409, a new product's request_key creates it once, and a save that leaves the stock as read records no
movement. A promotion carries its version and a new one its request_key the same way (part 3); an archived promotion
saved as active is no longer archived. Turning native commerce on answers 409 with the migration's report while the
migration is not ready, as CommerceAdminAjax::settings_save. The preview checks its nonce before any fixture, as the
server checks the page's.
"""
import datetime
import hashlib
import json
import re

ACTIONS = {'triplan_commerce_dashboard', 'triplan_commerce_stock_adjust', 'triplan_commerce_product_get', 'triplan_commerce_product_save', 'triplan_commerce_product_archive',
           'triplan_commerce_discount_get', 'triplan_commerce_discount_save', 'triplan_commerce_discount_archive', 'triplan_commerce_settings_save'}
# CommerceAdminAjax::VERSIONED: what the product editor changes.
VERSIONED = ('title', 'slug', 'short_description', 'description', 'category_id', 'type', 'sku', 'regular_price', 'sale_price', 'sale_start', 'sale_end',
             'manage_stock', 'stock_quantity', 'stock_status', 'low_stock_threshold', 'status', 'visibility', 'featured', 'featured_image_id', 'gallery_image_ids')
# CommerceAdminAjax::DISCOUNT_VERSIONED: what the promotion editor changes (not the usage count).
DISCOUNT_VERSIONED = ('name', 'code', 'type', 'value', 'scope', 'product_ids', 'category_ids', 'starts_at', 'ends_at', 'minimum_amount', 'usage_limit', 'active', 'stackable', 'status')
SETTINGS = ('public_catalog_enabled', 'native_cart_enabled')
CATEGORIES = {'41': 'Accessoires', '42': 'Équipement'}


def _discount(identifier, name, code='', type='percent', value=10.0, scope='all', products=(), categories=(), starts='', ends='', minimum='', limit=0, used=0, active=True, stackable=False, status=''):
    return {'id': identifier, 'name': name, 'code': code, 'type': type, 'value': value, 'scope': scope, 'product_ids': list(products), 'category_ids': list(categories), 'starts_at': starts, 'ends_at': ends,
            'minimum_amount': minimum, 'usage_limit': limit, 'usage_count': used, 'active': active, 'stackable': stackable, 'status': status}


def _product(identifier, title, sku, price, stock=None, threshold=5, status='publish', sale=None, category=('41', 'Accessoires')):
    managed = stock is not None
    return {'id': identifier, 'title': title, 'slug': '', 'short_description': '', 'description': '', 'category_id': category[0], 'category_name': category[1],
            'type': 'simple', 'sku': sku, 'regular_price': price, 'sale_price': sale, 'current_price': sale if sale is not None else price, 'sale_start': '', 'sale_end': '',
            'manage_stock': managed, 'stock_quantity': stock or 0, 'reserved_stock': 0, 'available_stock': stock or 0,
            'stock_status': 'outofstock' if managed and stock <= 0 else 'instock', 'low_stock_threshold': threshold, 'status': status, 'visibility': 'visible',
            'featured': False, 'featured_image_id': 0, 'image_url': '', 'gallery_image_ids': [], 'gallery_images': []}


def seed(state):
    if 'COMMERCE' in state:
        return state['COMMERCE']
    now = datetime.datetime.now().replace(microsecond=0)
    at = lambda days, hours=0: (now - datetime.timedelta(days=days, hours=hours)).strftime('%Y-%m-%d %H:%M:%S')
    products = [
        _product(9101, 'Test — Gourde isotherme', 'TEST-GOURDE', 149.0, stock=3),
        _product(9102, 'Test — Casquette Triplan', 'TEST-CASQ', 120.0, stock=0),
        _product(9103, 'Test — Sac à dos 30 L', 'TEST-SAC30', 590.0, stock=24, sale=490.0, category=('42', 'Équipement')),
        _product(9104, 'Test — Carte cadeau', '', 500.0),
        _product(9105, 'Test — T-shirt randonnée', 'TEST-TSHIRT', 199.5, stock=6, threshold=8, category=('42', 'Équipement')),
        _product(9106, 'Test — Ancien bonnet', 'TEST-BONNET', 90.0, stock=2, status='archived'),
    ]
    movements = [
        {'id': 8, 'product_id': 9103, 'delta': 20, 'balance': 24, 'operation': 'adjustment', 'reason': 'supplier_delivery: Carton du fournisseur reçu', 'author': 'Test Admin', 'created_at': at(1, 2)},
        {'id': 7, 'product_id': 9101, 'delta': -1, 'balance': 3, 'operation': 'reservation', 'reason': 'order_reserved', 'author': 'Système', 'created_at': at(2)},
        {'id': 6, 'product_id': 9102, 'delta': -2, 'balance': 0, 'operation': 'adjustment', 'reason': 'damaged: Visière abîmée', 'author': 'Test Admin', 'created_at': at(3)},
        {'id': 5, 'product_id': 9105, 'delta': 1, 'balance': 6, 'operation': 'adjustment', 'reason': 'customer_return', 'author': 'Test Commerciale', 'created_at': at(5)},
        {'id': 4, 'product_id': 9101, 'delta': -2, 'balance': 4, 'operation': 'adjustment', 'reason': 'manual_correction: Inventaire du mois', 'author': 'Test Admin', 'created_at': at(8)},
        {'id': 3, 'product_id': 9105, 'delta': 5, 'balance': 5, 'operation': 'adjustment', 'reason': 'Ancien motif libre', 'author': 'Test Admin', 'created_at': at(12)},
    ]
    later = lambda days: (now + datetime.timedelta(days=days)).strftime('%Y-%m-%d %H:%M:%S')
    discounts = [
        _discount(9201, 'Test — Été', 'TESTETE', value=10.0, limit=50, used=3),
        _discount(9202, 'Test — Rentrée', 'TESTRENTREE', type='fixed', value=50.0, scope='products', products=(9103, 9105), starts=later(10), ends=later(40), minimum='300'),
        _discount(9203, 'Test — Accessoires', '', value=15.0, scope='categories', categories=(41,), active=False, stackable=True),
        _discount(9204, 'Test — Printemps', 'TESTPRINTEMPS', value=20.0, ends=at(30), used=12),
        _discount(9205, 'Test — Ancienne remise', 'TESTANCIENNE', value=5.0, active=False, status='archived'),
    ]
    settings = {'native_commerce_enabled': False, 'woocommerce_available': False, 'runtime_enabled': False, 'migration_ready': False, 'migration_readiness': {},
                'public_catalog_enabled': False, 'native_cart_enabled': False, 'shop_coming_soon': True, 'default_low_stock_threshold': 5}
    state['COMMERCE'] = {'products': {row['id']: row for row in products}, 'movements': movements, 'keys': {}, 'next': 9,
                         'discounts': {row['id']: row for row in discounts}, 'settings': settings}
    return state['COMMERCE']


def _metrics(products):
    tracked = [row for row in products if row['manage_stock']]
    return {'revenue': 12450.5, 'orders': 18, 'products': sum(row['status'] == 'publish' for row in products),
            'stock_value': round(sum(row['current_price'] * max(0, row['available_stock']) for row in products), 2),
            'low_stock': sum(row['manage_stock'] and row['available_stock'] <= row['low_stock_threshold'] for row in products),
            'out_of_stock': sum(row['stock_status'] == 'outofstock' or (row['manage_stock'] and row['available_stock'] <= 0) for row in products),
            'stock': {'available': sum(row['available_stock'] for row in tracked), 'reserved': 0, 'tracked': len(tracked)}}


def _fingerprint(record, keys):
    fields = json.dumps({key: record[key] for key in keys}, ensure_ascii=False, separators=(',', ':'))
    return hashlib.sha256(fields.encode('utf-8')).hexdigest()[:20]


def _versioned(product):
    return {**product, 'version': _fingerprint(product, VERSIONED)}


def _discount_versioned(discount):
    return {**discount, 'version': _fingerprint(discount, DISCOUNT_VERSIONED)}


def dashboard(state):
    shop = seed(state)
    products = [_versioned(row) for row in sorted(shop['products'].values(), key=lambda row: row['title'].lower())]
    names = {row['id']: row for row in products}
    movements = [{**row, 'product_name': names[row['product_id']]['title'], 'sku': names[row['product_id']]['sku']} for row in shop['movements']]
    discounts = [_discount_versioned(row) for row in sorted(shop['discounts'].values(), key=lambda row: row['name'].lower())]
    return {'metrics': _metrics(products), 'products': products, 'movements': movements, 'discounts': discounts,
            'settings': dict(shop['settings']), 'categories': [{'id': 41, 'name': 'Accessoires'}, {'id': 42, 'name': 'Équipement'}]}


class Refused(Exception):
    def __init__(self, message, status, code='', extra=None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.extra = extra or {}


def adjust(state, params):
    """CommerceAdminAjax::stock_adjust and InventoryService::adjustOperation, with their messages."""
    shop = seed(state)
    product = shop['products'].get(int(params.get('product_id') or 0))
    if not product:
        raise Refused('Produit introuvable.', 404)
    operation = str(params.get('operation') or 'set')
    if operation not in ('increase', 'decrease', 'set'):
        raise Refused('Operation de stock invalide.', 422)
    quantity = max(0, int(params.get('quantity') or 0))
    key = (product['id'], str(params.get('request_key') or ''))
    if key[1] and key in shop['keys']:
        return {'success': True, 'duplicate': True, 'managed': True, 'stock_item_id': product['id'], 'movement_id': shop['keys'][key]['id'], 'balance': shop['keys'][key]['balance']}
    old = product['available_stock'] if product['manage_stock'] else 0
    new = old + quantity if operation == 'increase' else max(0, old - quantity) if operation == 'decrease' else quantity
    product.update(manage_stock=True, stock_quantity=new, available_stock=new, stock_status='instock' if new > 0 else 'outofstock')
    note = str(params.get('note') or '').strip()
    reason = str(params.get('reason') or 'manual_correction') + (': ' + note if note else '')
    movement = {'id': shop['next'], 'product_id': product['id'], 'delta': new - old, 'balance': new, 'operation': 'adjustment', 'reason': reason, 'author': 'Test Admin',
                'created_at': datetime.datetime.now().replace(microsecond=0).strftime('%Y-%m-%d %H:%M:%S')}
    shop['next'] += 1
    shop['movements'].insert(0, movement)
    if key[1]:
        shop['keys'][key] = movement
    return {'success': True, 'duplicate': False, 'managed': True, 'stock_item_id': product['id'], 'movement_id': movement['id'], 'balance': new}


def _record(shop, product, delta, balance, reason):
    shop['movements'].insert(0, {'id': shop['next'], 'product_id': product['id'], 'delta': delta, 'balance': balance, 'operation': 'adjustment', 'reason': reason,
                                 'author': 'Test Admin', 'created_at': datetime.datetime.now().replace(microsecond=0).strftime('%Y-%m-%d %H:%M:%S')})
    shop['next'] += 1


def _found(shop, params):
    product = shop['products'].get(int(params.get('product_id') or params.get('id') or 0))
    if not product:
        raise Refused('Produit introuvable.', 404)
    return product


def save(state, params):
    """CommerceAdminAjax::product_save with CRM Next's version and request_key (#654, part 2), with its messages."""
    shop = seed(state)
    sent = json.loads(params.get('product') or '{}')
    identifier = int(params.get('id') or sent.get('id') or 0)
    title = str(sent.get('title') or '').strip()
    if not title:
        raise Refused('Le nom du produit est obligatoire.', 422)
    current = shop['products'].get(identifier) if identifier > 0 else None
    if identifier > 0 and not current:
        raise Refused('Produit introuvable.', 404)
    if current and params.get('version') and params['version'] != _versioned(current)['version']:
        raise Refused('Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.', 409, 'conflict')
    key = (str(params.get('request_key') or '').lower(), 'creation')
    if not current and key[0] and key in shop['keys']:
        return {'product': _versioned(shop['products'][shop['keys'][key]]), 'duplicate': True}
    sku = str(sent.get('sku') or '').strip()
    if sku and any(row['sku'] == sku and row['id'] != identifier for row in shop['products'].values()):
        raise Refused('Ce SKU est deja utilise par un autre produit.', 409)
    if sent.get('regular_price') in (None, ''):
        raise Refused('Le prix regulier est obligatoire.', 422)
    regular, sale = float(sent['regular_price']), None if sent.get('sale_price') in (None, '') else float(sent['sale_price'])
    if sale is not None and sale >= regular:
        raise Refused('Le prix promotionnel doit etre inferieur au prix regulier.', 422)
    if not current:
        identifier = max([9100, *shop['products']]) + 1
        current = _product(identifier, title, sku, regular)
        shop['products'][identifier] = current
        if key[0]:
            shop['keys'][key] = identifier
    category = str(sent.get('category_id') or '')
    manage = bool(sent.get('manage_stock'))
    quantity = max(0, int(sent.get('stock_quantity') or 0)) if manage else 0
    same = manage == current['manage_stock'] and (quantity == current['stock_quantity'] if manage else (sent.get('stock_status') == 'outofstock') == (current['stock_status'] == 'outofstock'))
    old = current['stock_quantity'] if current['manage_stock'] else 0
    current.update(title=title, slug=str(sent.get('slug') or '').strip(), short_description=str(sent.get('short_description') or ''), description=str(sent.get('description') or ''),
                   category_id=category if category in CATEGORIES else '', category_name=CATEGORIES.get(category, 'Sans categorie'), sku=sku, regular_price=regular, sale_price=sale,
                   current_price=sale if sale is not None else regular, sale_start=str(sent.get('sale_start') or '').replace('T', ' '), sale_end=str(sent.get('sale_end') or '').replace('T', ' '),
                   low_stock_threshold=max(0, int(sent.get('low_stock_threshold') or 0)), status='publish' if sent.get('status') == 'publish' else 'draft',
                   visibility=sent.get('visibility') if sent.get('visibility') in ('visible', 'catalog', 'search', 'hidden') else 'visible', featured=bool(sent.get('featured')),
                   featured_image_id=int(sent.get('featured_image_id') or 0), gallery_image_ids=[int(value) for value in sent.get('gallery_image_ids') or []])
    # A versioned save that leaves the stock as read does not write it; the classic save always sets it.
    if not (params.get('version') and same):
        status = 'instock' if (quantity > 0 if manage else sent.get('stock_status') != 'outofstock') else 'outofstock'
        current.update(manage_stock=manage, stock_quantity=quantity, available_stock=quantity, stock_status=status)
        _record(shop, current, quantity - old, quantity, 'product_editor_save' if manage else 'product_editor_disable_tracking')
    return {'product': _versioned(current)}


def archive(state, params):
    """CommerceAdminAjax::product_archive: private, hidden and disabled."""
    product = _found(seed(state), params)
    product.update(status='archived', visibility='hidden')
    return {'product_id': product['id']}


def _found_discount(shop, params):
    discount = shop['discounts'].get(int(params.get('discount_id') or params.get('id') or 0))
    if not discount:
        raise Refused('Promotion introuvable.', 404)
    return discount


def _amount(value):
    try:
        return None if value in (None, '') else round(float(value), 2)
    except (TypeError, ValueError):
        return None


def save_discount(state, params):
    """CommerceAdminAjax::discount_save with CRM Next's version and request_key (#654, part 3), with its messages."""
    shop = seed(state)
    sent = json.loads(params.get('discount') or '{}')
    identifier = int(sent.get('id') or params.get('id') or 0)
    current = shop['discounts'].get(identifier) if identifier > 0 else None
    if identifier > 0 and not current:
        raise Refused('Promotion introuvable.', 404)
    if current and params.get('version') and params['version'] != _discount_versioned(current)['version']:
        raise Refused('Cette promotion a changé depuis son ouverture. Actualisez-la avant de réessayer.', 409, 'conflict')
    key = (str(params.get('request_key') or '').lower(), 'discount')
    if not current and key[0] and key in shop['keys']:
        return {'discount': _discount_versioned(shop['discounts'][shop['keys'][key]]), 'duplicate': True}
    name, kind, value = str(sent.get('name') or '').strip(), str(sent.get('type') or 'percent'), _amount(sent.get('value'))
    if not name or kind not in ('percent', 'fixed', 'flat') or value is None:
        raise Refused('Le nom, le type et la valeur de la promotion sont obligatoires.', 422)
    kind = 'percent' if kind == 'percent' else 'fixed'
    if kind == 'percent' and value > 100:
        raise Refused('Une remise en pourcentage ne peut pas depasser 100 %.', 422)
    code = re.sub(r'[^A-Z0-9_-]+', '', str(sent.get('code') or '').upper())
    if code and any(row['code'] == code and row['id'] != identifier for row in shop['discounts'].values()):
        raise Refused('Ce code promotionnel existe deja.', 409)
    scope = sent.get('scope') if sent.get('scope') in ('all', 'products', 'categories') else 'all'
    products = [int(item) for item in sent.get('product_ids') or [] if int(item) > 0] if scope == 'products' else []
    categories = [int(item) for item in sent.get('category_ids') or [] if int(item) > 0] if scope == 'categories' else []
    if scope == 'products' and not products:
        raise Refused('Selectionnez au moins un produit pour cette promotion.', 422)
    if scope == 'categories' and not categories:
        raise Refused('Selectionnez au moins une categorie pour cette promotion.', 422)
    if not current:
        identifier = max([9200, *shop['discounts']]) + 1
        current = _discount(identifier, name)
        shop['discounts'][identifier] = current
        if key[0]:
            shop['keys'][key] = identifier
    stamp = lambda text: str(text or '').replace('T', ' ') + (':00' if re.fullmatch(r'\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}', str(text or '')) else '')
    minimum = _amount(sent.get('minimum_amount'))
    current.update(name=name, code=code, type=kind, value=value, scope=scope, product_ids=products, category_ids=categories, starts_at=stamp(sent.get('starts_at')), ends_at=stamp(sent.get('ends_at')),
                   minimum_amount='' if minimum is None else '%.2f' % minimum, usage_limit=max(0, int(sent.get('usage_limit') or 0)), active=bool(sent.get('active')), stackable=bool(sent.get('stackable')))
    if current['active']:
        current['status'] = ''
    return {'discount': _discount_versioned(current)}


def save_settings(state, params):
    """CommerceAdminAjax::settings_save: turning native commerce on needs a migration ready; a running shop is not checked again (#1915)."""
    shop = seed(state)
    sent = json.loads(params.get('settings') or '{}')
    settings = shop['settings']
    native = bool(sent.get('native_commerce_enabled'))
    migration = None
    if native and not (settings['native_commerce_enabled'] and settings['migration_ready']):
        migration = {'batches': 1, 'complete': settings['migration_ready'], 'failed': [], 'next_cursor': 0,
                     'readiness': {'ready': settings['migration_ready'], 'items_pending': 0 if settings['migration_ready'] else 2, 'conflicting_fields': 0 if settings['migration_ready'] else 1}}
        if not settings['migration_ready']:
            raise Refused('La migration commerce doit etre complete et sans conflit avant l activation.', 409, extra={'migration': migration})
    settings['native_commerce_enabled'] = native
    for name in SETTINGS:
        settings[name] = bool(sent.get(name))
    if 'shop_coming_soon' in sent:
        settings['shop_coming_soon'] = bool(sent['shop_coming_soon'])
    settings['default_low_stock_threshold'] = max(0, int(sent.get('default_low_stock_threshold') if sent.get('default_low_stock_threshold') is not None else 5))
    return {'settings': dict(settings), 'migration': migration}


def handle(handler, params, state):
    if params.get('action') not in ACTIONS:
        return False
    try:
        action = params['action']
        if action == 'triplan_commerce_dashboard':
            handler.send_json(dashboard(state))
        elif action == 'triplan_commerce_product_get':
            handler.send_json({'product': _versioned(_found(seed(state), params))})
        elif action == 'triplan_commerce_product_save':
            handler.send_json(save(state, params))
        elif action == 'triplan_commerce_product_archive':
            handler.send_json(archive(state, params))
        elif action == 'triplan_commerce_discount_get':
            handler.send_json({'discount': _discount_versioned(_found_discount(seed(state), params))})
        elif action == 'triplan_commerce_discount_save':
            handler.send_json(save_discount(state, params))
        elif action == 'triplan_commerce_discount_archive':
            discount = _found_discount(seed(state), params)
            discount.update(active=False, status='archived')
            handler.send_json({'discount_id': discount['id']})
        elif action == 'triplan_commerce_settings_save':
            handler.send_json(save_settings(state, params))
        else:
            handler.send_json({'movement': adjust(state, params)})
    except Refused as error:
        handler.send_json({'message': str(error), **({'code': error.code} if error.code else {}), **error.extra}, status=error.status, success=False)
    return True


def page_config(nonce):
    """TriplanNextConfig.commerce on the Boutique page (Shell::commerce): the page's nonce and the tabs allowed."""
    return {'nonce': nonce, 'tabs': ['overview', 'catalog', 'stock', 'discounts', 'settings']}
