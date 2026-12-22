"""« Coûts & publicités » (#651) for the loopback CRM Next preview. Synthetic data only; no network, Meta or WordPress.

Shapes follow the production actions: AdminAjaxHandler dashboard_cpl, dashboard_ad_rate_get/save,
dashboard_ad_spend_list/save/delete, dashboard_meta_ads_sync (AdSpendStore, AdSpendExchangeRate, MetaAdsSync),
CampaignReturns dashboard_marketing_returns and CampaignProducts triplan_campaign_products (#1601). The figures are plausible, not the production formulas: the preview only
exercises the page.
"""
from datetime import date, timedelta
import hashlib
import json
import re

PLATFORMS = {'meta': 'Meta Ads', 'google': 'Google Ads', 'tiktok': 'TikTok Ads', 'instagram': 'Instagram', 'other': 'Autre'}
LEADS = {'test_ramadan': 12, 'test_search': 3, 'test_meta_api': 8}
META_BOOKINGS = {'test_ramadan': None, 'test_meta_api': 11}  # None: a day of the period was never read from Meta (#1534)
PRODUCTS = {'destination:101': 'Test — Toubkal', 'destination:102': 'Test — Merzouga', 'activite:201': 'Test — Canyoning', 'product:301': 'Test — Gourde'}
FAMILIES = {'youvip': 'YouVIP', 'team_building': 'Business'}
NAMED = {'test_ramadan': 'destination:101'}  # the campaign whose name gives its destination
ASKED = {101: .5, 102: .25}  # share of each campaign's leads that asked for the destination
ACTIONS = {'triplan_campaign_products', 'dashboard_cpl', 'dashboard_ad_rate_get', 'dashboard_ad_rate_save', 'dashboard_ad_spend_list', 'dashboard_ad_spend_save',
           'dashboard_ad_spend_delete', 'dashboard_meta_ads_sync', 'dashboard_marketing_returns'}
STATE = {}


def reset(today=None):
    today = today or date.today()
    STATE.update(today=today, next_id=4, choices={}, history={(today.replace(day=1) - timedelta(days=30)).isoformat(): {'rate': 10.0, 'initial_rate': 9.8},
                                                  today.replace(day=1).isoformat(): {'rate': 10.2}},
                 rows=[
                     {'id': 1, 'platform': 'meta', 'campaign': 'test_ramadan', 'spend_date': (today - timedelta(days=3)).isoformat(), 'amount': 1200.0, 'currency': 'MAD', 'note': 'Test local', 'source': 'manual'},
                     {'id': 2, 'platform': 'google', 'campaign': 'test_search', 'spend_date': (today - timedelta(days=10)).isoformat(), 'amount': 450.5, 'currency': 'MAD', 'note': '', 'source': 'manual'},
                     {'id': 3, 'platform': 'meta', 'campaign': 'test_meta_api', 'spend_date': (today - timedelta(days=1)).isoformat(), 'amount': 80.0, 'currency': 'USD', 'note': 'Meta API', 'source': 'api'},
                 ])


def _rate_on(day):
    past = [key for key in sorted(STATE['history']) if key <= day]
    if past:
        return STATE['history'][past[-1]]['rate']
    first = min(STATE['history'], default=None)
    return STATE['history'][first].get('initial_rate') or STATE['history'][first]['rate'] if first else None


def settings():
    today = STATE['today'].isoformat()
    current = None
    for key in sorted(STATE['history']):
        if key <= today:
            current = {'effective_date': key, 'rate': STATE['history'][key]['rate']}
    history = [{'effective_date': key, 'rate': value['rate'], 'initial_rate': value.get('initial_rate')} for key, value in sorted(STATE['history'].items(), reverse=True)]
    return {'today': today, 'current': current, 'history': history,
            'version': hashlib.sha256(json.dumps(STATE['history'], sort_keys=True).encode()).hexdigest()}


def _row(row):
    rate = _rate_on(row['spend_date']) if row['currency'] == 'USD' else None
    return {**row, 'platform_label': PLATFORMS.get(row['platform'], row['platform']), 'utm_source': '',
            'reporting_amount': round(row['amount'] * rate, 2) if rate else row['amount'],
            'reporting_currency': 'MAD' if rate or row['currency'] == 'MAD' else row['currency'], 'usd_mad_rate': rate}


def _rows(start=None, end=None):
    return [_row(row) for row in sorted(STATE['rows'], key=lambda item: (item['spend_date'], item['id']), reverse=True)
            if (not start or row['spend_date'] >= start) and (not end or row['spend_date'] <= end)]


def _unit(spend, count):
    return round(spend / count, 2) if count else None


def _iso(value):
    return value if isinstance(value, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) else None


def arrival(campaign, leads):
    choice = STATE['choices'].get(campaign, '')
    source = 'manual' if choice else 'name' if campaign in NAMED else ''
    values = [] if choice == 'none' else choice.split(',') if choice else [NAMED[campaign]] if source else []
    products = [{'type': value.split(':')[0], 'id': int(value.split(':')[1]) if ':' in value else 0, 'title': {**PRODUCTS, **FAMILIES}[value], 'label': {**PRODUCTS, **FAMILIES}[value]} for value in values]
    own = [item['id'] for item in products if item['type'] == 'destination']
    asked = {key: int(leads * share) for key, share in ASKED.items()}
    asked[0] = leads - sum(asked.values())
    return {'on_ad': leads - leads // 3, 'later': leads // 3, 'products': products, 'product_source': source, 'needs_product': not source,
            'destination_id': own[0] if own else 0, 'destination_ids': own, 'destination': ', '.join(item['label'] for item in products if item['type'] == 'destination'),
            'same_destination': sum(asked.get(key, 0) for key in own) if own else None,
            'destinations': [{'id': key, 'title': PRODUCTS.get('destination:%d' % key, 'Sans destination'), 'label': PRODUCTS.get('destination:%d' % key, 'Sans destination'), 'leads': count} for key, count in asked.items() if count]}


def products(params, error):
    campaign = params.get('campaign', '')
    if not any(row['campaign'] == campaign and row['platform'] == params.get('platform') for row in STATE['rows']):
        raise error('Campagne introuvable dans les dépenses. Rechargez la page.', 400)
    current = STATE['choices'].get(campaign, '')
    if params.get('operation') != 'save':
        groups = [{'type': kind, 'label': label, 'items': [{'value': value, 'label': title} for value, title in PRODUCTS.items() if value.startswith(kind + ':')]}
                  for kind, label in (('destination', 'Voyages de groupe'), ('activite', 'Activités'), ('product', 'Boutique'))]
        return {'groups': groups, 'families': [{'value': value, 'label': label} for value, label in FAMILIES.items()], 'choice': current}
    choice = params.get('choice', '')
    if choice not in ('', 'none') and any(value not in {**PRODUCTS, **FAMILIES} for value in choice.split(',')):
        raise error('Un des produits choisis n’existe plus. Rouvrez la liste.', 400)
    if params.get('expected', '') != current:
        raise error('Ce choix a été modifié entre-temps. Vérifiez-le puis enregistrez de nouveau.', 409)
    STATE['choices'][campaign] = choice
    return {'choice': choice}


def block(start, end):
    """The Marketing dashboard's « Campagnes » block (Dashboards::block, kind campaigns)."""
    if not STATE:
        reset()
    figures = cpl(_iso(start), _iso(end))
    return {'rows': figures['campaigns'], 'currency': 'MAD', 'meta_updated': figures['meta_updated'], 'can_associate': True, 'range': {'start': start, 'end': end}}


def cpl(start, end):
    rows = _rows(start, end)
    spend = round(sum(row['reporting_amount'] for row in rows), 2)
    campaigns, platforms = {}, {}
    for row in rows:
        entry = campaigns.setdefault(row['campaign'], {'platform': row['platform'], 'platform_label': row['platform_label'], 'campaign': row['campaign'], 'spend': 0.0, 'leads': LEADS.get(row['campaign'], 0),
                                                        'bookings': (LEADS.get(row['campaign'], 0) + 1) // 2, 'meta_bookings': META_BOOKINGS.get(row['campaign']), 'cpl_low_sample': 0 < LEADS.get(row['campaign'], 0) < 5})
        entry['spend'] += row['reporting_amount']
        platform = platforms.setdefault(row['platform'], {'platform': row['platform'], 'label': row['platform_label'], 'spend': 0.0, 'leads': 0})
        platform['spend'] += row['reporting_amount']
    for entry in campaigns.values():
        entry.update(campaign_id='', **arrival(entry['campaign'], entry['leads']))
        platforms[entry['platform']]['leads'] += entry['leads']
    money = lambda item: {**item, 'spend': round(item['spend'], 2), 'currency': 'MAD', 'spend_by_currency': {'MAD': round(item['spend'], 2)}, 'cpl': _unit(item['spend'], item['leads'])}
    leads = sum(entry['leads'] for entry in campaigns.values())
    visitors, purchases, clients = (900, 6, 4) if rows else (0, 0, 0)
    return {'currency': 'MAD', 'overall': {'spend': spend, 'currency': 'MAD', 'spend_by_currency': {'MAD': spend} if rows else {}, 'leads': leads, 'cpl': _unit(spend, leads),
                                           'visitors': visitors, 'cpv': _unit(spend, visitors), 'purchases': purchases, 'cpp': _unit(spend, purchases),
                                           'clients': clients, 'cost_per_client': _unit(spend, clients),
                                           'traffic': {'message': 'Test local : visiteurs fictifs.'}},
            'platforms': [money(item) for item in platforms.values()], 'campaigns': [money(item) for item in campaigns.values()],
            'meta_updated': 'Meta : mis à jour à 15:02 · dépense du jour partielle' if rows else ''}


def returns(start, end, destination):
    today = STATE['today']
    end = end or today.isoformat()
    start = start or (date.fromisoformat(end) - timedelta(days=89)).isoformat()
    figures = cpl(start, end)
    factor = 0.5 if destination else 1
    funnel = lambda visitors, leads, paid, received: {'visitors': int(visitors * factor), 'views': int(visitors * factor * .6), 'clicks': int(visitors * factor * .08),
                                                       'leads': int(leads * factor), 'paid': int(paid * factor), 'received': received * factor}
    campaigns = []
    for row in figures['campaigns']:
        entry = {**funnel(300, row['leads'], max(1, row['leads'] // 4), 2500.0 * max(1, row['leads'] // 4)), 'key': 'campaign:' + row['campaign'], 'campaign': row['campaign'],
                 'platform_label': row['platform_label'], 'spend': row['spend'], 'currency': 'MAD', 'spend_by_currency': row['spend_by_currency']}
        entry.update(cpl=_unit(entry['spend'], entry['leads']), cost_per_paid=_unit(entry['spend'], entry['paid']), roas=round(entry['received'] / entry['spend'], 2) if entry['spend'] else None,
                     paid_rate=round(entry['paid'] / entry['leads'], 3) if entry['leads'] else None, median_hours=0.6)
        campaigns.append(entry)
    spend = figures['overall']['spend']
    ads = {**funnel(900, 25, 6, 15000.0), 'spend': spend, 'currency': 'MAD', 'spend_by_currency': figures['overall']['spend_by_currency']}
    ads.update(cpl=_unit(spend, ads['leads']), cost_per_paid=_unit(spend, ads['paid']), roas=round(ads['received'] / spend, 2) if spend else None,
               paid_rate=round(ads['paid'] / ads['leads'], 3) if ads['leads'] else None, median_hours=0.6)
    channels = [{**funnel(1200, 30, 9, 22500.0), 'key': 'organic', 'label': 'Recherche naturelle', 'paid_rate': 0.3, 'median_hours': 30},
                {**funnel(400, 10, 2, 5000.0), 'key': 'direct', 'label': 'Accès direct', 'paid_rate': 0.2, 'median_hours': 72}]
    overall = {**funnel(2500, 65, 17, 42500.0), 'paid_rate': 0.26, 'median_hours': 5}
    return {'start': start, 'end': end, 'currency': 'MAD', 'provisional': end >= (today - timedelta(days=30)).isoformat(),
            'web': {'status': 'ready', 'measured_from': {'views': (today - timedelta(days=40)).isoformat(), 'clicks': (today - timedelta(days=20)).isoformat()}},
            'ledger_other_currencies': 0, 'overall': overall, 'ads': ads, 'channels': channels, 'campaigns': campaigns}


def handle(handler, params, state):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    if not STATE:
        reset()
    error = state['PreviewError']
    if action == 'triplan_campaign_products':
        handler.send_json(products(params, error))
    elif action == 'dashboard_cpl':
        handler.send_json(cpl(_iso(params.get('start')), _iso(params.get('end'))))
    elif action == 'dashboard_marketing_returns':
        handler.send_json(returns(_iso(params.get('start')), _iso(params.get('end')), int(params.get('destination') or 0)))
    elif action == 'dashboard_ad_rate_get':
        handler.send_json(settings())
    elif action == 'dashboard_ad_rate_save':
        text = str(params.get('rate', '')).strip().replace(',', '.')
        if not re.fullmatch(r'\d{1,5}(?:\.\d{1,4})?', text) or not 0 < float(text) <= 10000:
            raise error('Saisissez un coût supérieur à 0, avec 4 décimales maximum.', 400)
        if params.get('version') != settings()['version']:
            handler.send_json({'message': 'Le coût a été modifié depuis l’ouverture. Vérifiez la valeur actualisée puis réessayez.', 'settings': settings()}, 409, False)
            return True
        STATE['history'][STATE['today'].isoformat()] = {'rate': float(text)}
        handler.send_json(settings())
    elif action == 'dashboard_ad_spend_list':
        handler.send_json({'rows': _rows()[:200], 'platforms': PLATFORMS})
    elif action == 'dashboard_ad_spend_save':
        try:
            amount = float(params.get('amount', ''))
        except ValueError:
            amount = -1
        payload = {'platform': params.get('platform', ''), 'campaign': str(params.get('campaign', ''))[:191], 'spend_date': _iso(params.get('spend_date')),
                   'amount': round(amount, 2), 'currency': 'MAD', 'note': str(params.get('note', ''))[:255], 'source': 'manual'}
        if payload['platform'] not in PLATFORMS or not payload['spend_date'] or amount < 0:
            raise error('Donnees invalides (plateforme, date et montant requis).', 400)
        identifier = int(params.get('id') or 0)
        if identifier:
            row = next((item for item in STATE['rows'] if item['id'] == identifier and item['source'] == 'manual'), None)
            if not row:
                raise error('Donnees invalides (plateforme, date et montant requis).', 400)
            row.update(payload)
        else:
            identifier = STATE['next_id']
            STATE['next_id'] += 1
            STATE['rows'].append({'id': identifier, **payload})
        handler.send_json({'id': identifier})
    elif action == 'dashboard_ad_spend_delete':
        identifier = int(params.get('id') or 0)
        if not any(item['id'] == identifier for item in STATE['rows']):
            raise error('Suppression impossible.', 400)
        STATE['rows'] = [item for item in STATE['rows'] if item['id'] != identifier]
        handler.send_json(None)
    else:  # dashboard_meta_ads_sync: one synthetic Meta row for yesterday, replaced on each run.
        day = (STATE['today'] - timedelta(days=1)).isoformat()
        STATE['rows'] = [item for item in STATE['rows'] if not (item['source'] == 'api' and item['spend_date'] == day)]
        STATE['rows'].append({'id': STATE['next_id'], 'platform': 'meta', 'campaign': 'test_meta_api', 'spend_date': day, 'amount': 80.0, 'currency': 'USD', 'note': 'Meta API', 'source': 'api'})
        STATE['next_id'] += 1
        start = (STATE['today'] - timedelta(days=30)).isoformat()
        handler.send_json({'ok': True, 'message': '1 ligne(s) synchronisee(s) du %s au %s.' % (start, STATE['today'].isoformat()), 'rows': 1})
    return True


def page_config():
    """TriplanNextConfig.adCosts on the costs page (Shell::config): administrator rights and the destinations."""
    return {'canEdit': True, 'destinations': [{'value': 101, 'label': 'Test — Toubkal'}, {'value': 102, 'label': 'Test — Merzouga'}]}
