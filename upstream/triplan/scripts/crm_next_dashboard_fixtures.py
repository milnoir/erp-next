"""Loopback-only dashboard examples matching CrmNextDashboards JSON contracts.

All analytics below are synthetic. This module performs no network, WordPress,
customer, financial or filesystem writes. Preferences live in the preview store.
"""
from collections import Counter
from copy import deepcopy
from datetime import date, timedelta
from hashlib import sha256
import json


PAGES = ('overview', 'lead', 'sales', 'marketing')
# TriplanNextConfig.dashboards, as CrmNextDashboards::config() builds it from Triplan's registration (#1095).
CONFIG = {'pages': [{'key': key, 'page': page, 'label': label} for key, page, label in (
    ('overview', 'dashboard', 'Vue d’ensemble'), ('lead', 'dashboard-lead', 'Leads'),
    ('sales', 'dashboard-sales', 'Ventes'), ('marketing', 'dashboard-marketing', 'Marketing'))],
    'context': ['destinations', 'years']}
TREND = ['range', 'destinations', 'granularity', 'type']
POPULATION = ['range', 'audience']
CAMPAIGNS = None  # callable(start, end): the rows of an application's « campaigns » block, set by that application (#1601).
UPCOMING = ['range', 'destinations']  # #1100: optional departure period, destinations
DEFINITIONS = {
    'overview': [
        ('ov_acquisition', 'Performance', 'performance', 12, 9, ['range']),
        ('ov_evaluation_rate', 'Taux d’évaluation', 'metrics', 3, 6, ['range']),
        ('ov_leads_trend', 'Leads reçus vs départ', 'chart', 9, 9, TREND),
        ('ov_upcoming_fill', 'Remplissage des éditions à venir', 'upcoming', 12, 10, UPCOMING)],
    'lead': [
        ('leads_received', 'Leads reçus / au départ', 'metrics', 4, 6, ['range']),
        ('leads_returning_rate', 'Taux d’anciens clients', 'metrics', 4, 6, POPULATION),
        ('leads_loyalty_rate', 'Taux de fidélité', 'metrics', 4, 6, ['year']),
        ('leads_trend', 'Leads reçus vs départ', 'chart', 8, 9, TREND),
        ('leads_age', 'Âge des leads', 'chart', 4, 9, POPULATION + ['sex']),
        ('leads_accumulated', 'Leads reçus (accumulés)', 'chart', 12, 9, ['range', 'destinations', 'granularity', 'metric', 'type']),
        ('leads_sex', 'Genre des leads', 'chart', 4, 9, POPULATION),
        ('leads_firsthike', 'Première randonnée', 'chart', 4, 9, POPULATION),
        ('leads_payment', 'Moyen de paiement', 'chart', 4, 9, POPULATION),
        ('leads_explicit_source', 'Source explicite', 'chart', 6, 9, POPULATION),
        ('leads_utm_source', 'Source UTM', 'chart', 6, 9, POPULATION)],
    'sales': [
        ('sales_nps_week', 'Performance commerciale', 'performance', 12, 8, ['range']),
        ('sales_product_statuses', 'Pipeline commercial', 'pipeline', 5, 10, []),
        ('sales_upcoming_fill', 'Remplissage des éditions à venir', 'upcoming', 7, 10, UPCOMING),
        ('sales_cancelation_reasons', 'Raisons d’annulation', 'chart', 12, 9, ['range', 'date_basis'])],
    'marketing': [
        ('mkt_overview', 'Performance', 'performance', 12, 9, ['range']),
        ('leads_trend', 'Leads reçus vs départ', 'chart', 8, 9, TREND),
        ('mkt_comparison', 'Comparaison N-1', 'chart', 4, 9, ['period', 'axis', 'month', 'quarter', 'metric', 'type']),
        ('mkt_upcoming_fill', 'Remplissage des éditions à venir', 'upcoming', 12, 10, UPCOMING),
        ('mkt_utm_source', 'Source UTM', 'chart', 6, 9, ['range']),
        ('mkt_explicit_source', 'Source explicite', 'chart', 6, 9, ['range'])],
}
OPTIONS = {
    'audience': {'all': 'Tous les leads', 'clients': 'Clients'},
    'sex': {'': 'Tous', 'm': 'Hommes', 'f': 'Femmes'},
    'granularity': {'auto': 'Auto', 'hour': 'Heures', 'day': 'Jours', 'week': 'Semaines', 'month': 'Mois', 'quarter': 'Trimestres', 'year': 'Années'},
    'type': {'line': 'Courbe', 'bar': 'Histogramme'},
    'metric': {'accumulated': 'Accumulé', 'average': 'Moyenne'},
    'date_basis': {'received': 'Reçus', 'departure': 'Au départ'},
    'period': {'year': 'Année', 'month': 'Mois', 'quarter': 'Trimestre'},
    'axis': {'month': 'Mois', 'quarter': 'Trimestres'},
    'month': {index: name for index, name in enumerate(['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'], 1)},
    'quarter': {index: 'T' + str(index) for index in range(1, 5)},
}


def _today(stores):
    return date.fromisoformat(stores.get('DASHBOARD_TODAY', date.today().isoformat()))


def definitions(page, stores):
    today = _today(stores)
    result = []
    for identifier, title, kind, cols, rows, controls in DEFINITIONS[page]:
        defaults, choices = {}, {}
        for control in controls:
            if control == 'range':
                defaults.update(start=today.replace(day=1).isoformat(), end=today.isoformat())
            elif control == 'destinations':
                defaults[control] = []
            elif control in {'year', 'month', 'quarter'}:
                defaults[control] = {'year': today.year, 'month': today.month, 'quarter': (today.month - 1) // 3 + 1}[control]
                if control in OPTIONS:
                    choices[control] = deepcopy(OPTIONS[control])
            else:
                choices[control] = deepcopy(OPTIONS[control])
                defaults[control] = next(iter(OPTIONS[control]))
        if kind == 'upcoming':
            defaults.update(start='', end='')
            choices['range'] = {'min': today.isoformat()}
        if identifier == 'leads_accumulated':
            choices['granularity'] = {'hour': 'Heures', 'day': 'Jours'}
            defaults['granularity'] = 'day'
        if identifier == 'mkt_comparison':
            choices['metric'] = {'received': 'Leads reçus', 'departure': 'Leads au départ', 'cpl': 'Coût par lead',
                                 'fill_rate': 'Taux de remplissage', 'fill_lead_score': 'Score de remplissage',
                                 'cost_per_filled_place': 'Coût / place remplie'}
            defaults['metric'] = 'received'
        definition = dict(id=identifier, title=title, kind=kind, cols=cols, rows=rows, controls=list(controls), defaults=defaults, options=choices)
        if identifier in {'ov_acquisition', 'mkt_overview'}:  # « Détails » → the costs page (#651), as Dashboards::definitions().
            definition['link'] = {'page': 'dashboard-marketing-costs', 'label': 'Détails', 'title': 'Détails des coûts publicitaires'}
        result.append(definition)
    return result


def _definition(page, identifier, stores):
    result = next((row for row in definitions(page, stores) if row['id'] == identifier), None)
    if not result:
        raise stores['PreviewError']('Test local : bloc inconnu.', 422)
    return result


def _filters(page, identifier, values, stores):
    definition = _definition(page, identifier, stores)
    result = deepcopy(definition['defaults'])
    if not isinstance(values, dict) or set(values) - set(result):
        raise stores['PreviewError']('Test local : filtres invalides.', 422)
    for key, value in values.items():
        valid = True
        if key in {'start', 'end'}:
            try:
                valid = (value == '' and definition['defaults'][key] == '') or (isinstance(value, str) and date.fromisoformat(value).isoformat() == value)
            except (ValueError, TypeError):
                valid = False
        elif key == 'destinations':
            valid = isinstance(value, list) and len(value) <= 500 and all(type(item) is int and item > 0 for item in value)
            if valid:
                value = sorted(set(value))
        elif key in {'year', 'month', 'quarter'}:
            low, high = {'year': (2024, _today(stores).year), 'month': (1, 12), 'quarter': (1, 4)}[key]
            valid = type(value) is int and low <= value <= high
        else:
            valid = isinstance(value, str) and value in definition['options'].get(key, {})
        if not valid:
            raise stores['PreviewError']('Test local : valeur de filtre invalide.', 422)
        result[key] = value
    if 'start' in result and (result['start'] == '') != (result['end'] == ''):
        raise stores['PreviewError']('Test local : période invalide.', 422)
    if result.get('start', '') > result.get('end', ''):
        result['start'], result['end'] = result['end'], result['start']
    return result


def _defaults(page, stores):
    rows = definitions(page, stores)
    return {'layout': [{key: row[key] for key in ('id', 'cols', 'rows')} for row in rows],
            'mobileLayout': [{'id': row['id'], 'cols': 12, 'rows': row['rows']} for row in rows],
            'filters': {row['id']: deepcopy(row['defaults']) for row in rows}}


def _version(page, stores):
    raw = stores.get('DASHBOARD_PREFERENCES', {}).get(page)
    return 'test-dashboard-' + sha256(json.dumps([999999, page, raw], sort_keys=True).encode()).hexdigest()


def context(page, stores):
    defaults = _defaults(page, stores)
    return {'page': page, 'today': _today(stores).isoformat(), 'timezone': 'Africa/Casablanca', 'userId': 999999,
            'definitions': definitions(page, stores), 'defaults': defaults,
            'preferences': deepcopy(stores.get('DASHBOARD_PREFERENCES', {}).get(page, defaults)),
            'version': _version(page, stores), 'years': list(range(_today(stores).year, 2023, -1)),
            'destinations': [{'value': int(identifier), 'label': row.get('shortTitle', row.get('name', 'Test — Destination'))}
                             for identifier, row in stores.get('DESTINATIONS', {}).items()]}


def _metric(key, label, value, fmt='number', currency=None, detail=''):
    return dict(key=key, label=label, value=value, format=fmt, currency=currency, detail=detail)


def _leads(filters, stores, basis='received'):
    rows = [row for row in stores.get('LEADS', []) if row.get('post_status') == 'publish']
    if filters.get('audience') == 'clients':
        rows = [row for row in rows if row.get('paid')]
    if filters.get('sex'):
        rows = [row for row in rows if row.get('sex', '').lower() == filters['sex']]
    if filters.get('destinations'):
        editions = stores.get('EDITIONS', {})
        rows = [row for row in rows if editions.get(row.get('whatsapp_edition_id'), {}).get('destination_id') in filters['destinations']]
    key = 'date_key' if basis == 'departure' else 'reservation_date_key'
    return [row for row in rows if filters.get('start', '') <= row.get(key, '') <= filters.get('end', '9999-12-31')]


def block(page, identifier, filters, stores):
    definition = _definition(page, identifier, stores)
    filters = _filters(page, identifier, filters, stores)
    rows = _leads(filters, stores, filters.get('date_basis', 'received'))
    result = {'kind': definition['kind'], 'metrics': [], 'groups': [], 'notices': ['Données synthétiques — aperçu local.']}
    received, departed = len(rows), len(_leads(filters, stores, 'departure'))
    paid = sum(bool(row.get('paid')) for row in rows)
    if definition['kind'] == 'performance':
        sales = [_metric('paid_received', 'Leads payés', paid), _metric('paid_conversion', 'Taux de conversion', round(paid / received * 100, 1) if received else None, 'percent'),
                 _metric('departures', 'Leads au départ', departed), _metric('paid_departures', 'Clients au départ', sum(bool(row.get('paid')) for row in _leads(filters, stores, 'departure')))]
        departing = [row for row in stores.get('EDITIONS', {}).values() if filters.get('start', '') <= row.get('date', '') <= filters.get('end', '9999-12-31')
                     and row.get('lifecycle_status') != 'canceled' and row.get('places', 0) > 0]
        places, clients = sum(row['places'] for row in departing), sum(row.get('reservations', 0) for row in departing)
        sales.append(_metric('fill_rate', 'Taux de remplissage', round(clients / places * 100, 1) if places else None, 'percent', None, f'{clients} clients / {places} places' if places else ''))
        if page == 'sales':
            result['metrics'] = [_metric('received', 'Leads reçus', received), *sales, _metric('csat', 'CSAT', 92.5 if received else None, 'percent')]
        else:
            result['groups'] = [{'key': 'acquisition', 'title': 'Acquisition', 'metrics': [_metric('visitors', 'Visiteurs', 2400), _metric('received', 'Leads reçus', received), _metric('conversion', 'Taux de conversion', received / 24, 'percent')]},
                                {'key': 'sales', 'title': 'Ventes', 'metrics': sales},
                                {'key': 'budget', 'title': 'Budget', 'metrics': [_metric('spend', 'Dépense totale', 1800, 'money', 'MAD'), _metric('cpv', 'Coût par visiteur', .75, 'money', 'MAD'), _metric('cpl', 'Coût par lead reçu', round(1800 / received, 2) if received else None, 'money', 'MAD'), _metric('cost_per_client', 'Coût par client', round(1800 / paid, 2) if paid else None, 'money', 'MAD')]}]
    elif definition['kind'] == 'campaigns':
        result.update(CAMPAIGNS(filters['start'], filters['end']))
    elif definition['kind'] == 'upcoming':
        # Same rule as LeadAnalyticsStore::getUpcomingEditionFillRates (#1100): short list, then « Voir plus ».
        today = _today(stores); window_end = (today + timedelta(days=10)).isoformat()
        first, last = max(filters['start'] or today.isoformat(), today.isoformat()), filters['end'] or '9999-12-31'
        matching = sorted((row for row in stores.get('EDITIONS', {}).values()
                           if first <= row.get('date', '') <= last and row.get('lifecycle_status') != 'canceled' and row.get('places', 0) > 0
                           and (not filters['destinations'] or row.get('destination_id') in filters['destinations'])),
                          key=lambda row: (row['date'], row['title'], row['id']))
        shown = min(10, len(matching))
        if not filters['start']:
            shown = max([shown] + [index + 1 for index, row in enumerate(matching) if row['date'] <= window_end])
        items = []
        for row in matching:
            objective, occupied = row.get('places', 0), row.get('reservations', 0)
            items.append({'id': row['id'], 'title': row['title'], 'date': row['date'], 'date_label': row['date'],
                                   'objective': objective, 'occupied': occupied, 'filled': min(objective, occupied),
                                   'empty_places': max(0, objective - occupied), 'fill_rate': round(occupied / objective * 100, 1) if objective else 0,
                                   'count_label': f'{occupied} / {objective}', 'overfilled': occupied > objective})
        result.update(rows=items[:shown], more=items[shown:], total=len(items),
                      range={'start': first, 'end': filters['end'] or None if filters['start'] else window_end})
    elif definition['kind'] == 'pipeline':
        result['statuses'] = [{'key': key, 'label': label, 'short': label} for key, label in [('new', 'Nouveaux'), ('no_answer', 'Sans réponse'), ('pending', 'En cours'), ('confirmed_payment_pending', 'Paiement en attente')]]
        result['rows'] = []
        for kind, label in [('group_trip', 'Voyages de groupe'), ('activity', 'Activités')]:
            counts = {status['key']: 0 for status in result['statuses']}
            for row in rows:
                if row.get('item_type') != kind:
                    continue
                key = 'confirmed_payment_pending' if row['status'] == 'confirmed' and not row.get('paid') else row['status']
                if key in counts:
                    counts[key] += 1
            result['rows'].append({'type': kind, 'label': label, 'total': sum(counts.values()), 'counts': counts})
    elif definition['kind'] == 'metrics':
        if identifier == 'leads_received':
            result['metrics'] = [_metric('received', 'Leads reçus', received), _metric('departures', 'Leads au départ', departed)]
        else:
            value = 75 if identifier == 'ov_evaluation_rate' else 34.5
            result['metrics'] = [_metric('rate', definition['title'], value if rows else None, 'percent', detail='Exemple local')]
    else:
        chart = {'type': filters.get('type', 'bar'), 'labels': [], 'datasets': [], 'horizontal': False, 'format': 'number', 'currency': None}
        if identifier in {'leads_trend', 'ov_leads_trend', 'leads_accumulated'}:
            received_counts = Counter(row['reservation_date_key'] for row in rows)
            departure_counts = Counter(row['date_key'] for row in _leads(filters, stores, 'departure'))
            labels = sorted(set(received_counts) | set(departure_counts))
            values = [received_counts[label] for label in labels]
            if identifier == 'leads_accumulated' and filters['metric'] == 'accumulated':
                values = [sum(values[:index + 1]) for index in range(len(values))]
            chart['labels'] = labels
            chart['datasets'] = [{'label': 'Leads reçus', 'data': values}]
            if identifier != 'leads_accumulated':
                chart['datasets'].append({'label': 'Leads au départ', 'data': [departure_counts[label] for label in labels]})
        elif identifier == 'mkt_comparison':
            chart['labels'] = ['T1', 'T2', 'T3', 'T4'] if filters['axis'] == 'quarter' else list(OPTIONS['month'].values())
            current = [30 + index * 7 for index in range(len(chart['labels']))]
            chart['datasets'] = [{'label': str(_today(stores).year), 'data': current}, {'label': str(_today(stores).year - 1), 'data': [None if index == 0 else value - 12 for index, value in enumerate(current)]}]
            chart['format'] = 'money' if filters['metric'] in {'cpl', 'cost_per_filled_place'} else 'percent' if filters['metric'] == 'fill_rate' else 'number'
            chart['currency'] = 'MAD' if chart['format'] == 'money' else None
        else:
            if identifier == 'leads_age':
                counts = Counter(f'{row["age"] // 10 * 10}–{row["age"] // 10 * 10 + 9}' for row in rows)
            elif identifier == 'leads_sex':
                counts = Counter('Femmes' if row.get('sex') == 'F' else 'Hommes' for row in rows); chart['type'] = 'doughnut'
            elif identifier == 'leads_firsthike':
                counts = Counter('Oui' if index % 3 else 'Non' for index, _ in enumerate(rows)); chart['type'] = 'doughnut'
            elif identifier == 'leads_payment':
                counts = Counter(['En ligne', 'Virement', 'Espèces'][index % 3] for index, row in enumerate(rows) if row.get('paid')); chart['type'] = 'doughnut'
            else:
                labels = ['Test — Indisponibilité', 'Test — Changement de programme'] if identifier == 'sales_cancelation_reasons' else ['Test — Instagram', 'Test — Direct', 'Test — Recommandation']
                counts = Counter(labels[index % len(labels)] for index, _ in enumerate(rows)); chart['horizontal'] = True
            chart['labels'] = list(counts)
            chart['datasets'] = [{'label': definition['title'], 'data': list(counts.values())}]
        result['chart'] = chart
    return result


def handle_dashboards(params, stores):
    """Return response data; the loopback runner handles nonce/envelope/errors."""
    page, operation = params.get('page', ''), params.get('operation', 'context')
    if page not in PAGES:
        raise stores['PreviewError']('Test local : tableau de bord inconnu.', 422)
    if operation == 'context':
        return context(page, stores)
    try:
        values = json.loads(params.get('filters' if operation == 'block' else 'patch', '{}'))
    except (TypeError, ValueError):
        raise stores['PreviewError']('Test local : JSON invalide.', 422)
    if operation == 'block':
        return block(page, params.get('block', ''), values, stores)
    if operation != 'save_preferences':
        raise stores['PreviewError']('Test local : action inconnue.', 422)
    if str(params.get('user_id')) != '999999':
        raise stores['PreviewError']('Test local : compte actif différent.', 403)
    if params.get('version') != _version(page, stores):
        raise stores['PreviewError']('Test local : préférences modifiées, relisez la configuration.', 409)
    if not isinstance(values, dict) or not values or set(values) - {'layout', 'mobileLayout', 'filters'} or len(json.dumps(values).encode()) > 65536:
        raise stores['PreviewError']('Test local : préférences invalides.', 422)
    result = deepcopy(context(page, stores)['preferences'])
    for layout_key in ('layout', 'mobileLayout'):
        if layout_key not in values:
            continue
        known = {row['id']: row for row in _defaults(page, stores)['layout']}; seen = set(); layout = values[layout_key]
        if not isinstance(layout, list):
            raise stores['PreviewError']('Test local : disposition invalide.', 422)
        for row in layout:
            if not isinstance(row, dict) or set(row) != {'id', 'cols', 'rows'} or row['id'] not in known or row['id'] in seen or type(row['cols']) is not int or not 3 <= row['cols'] <= 12 or type(row['rows']) is not int or not 6 <= row['rows'] <= 24:
                raise stores['PreviewError']('Test local : disposition invalide.', 422)
            seen.add(row['id'])
        result[layout_key] = deepcopy(layout) + [row for key, row in known.items() if key not in seen]
    if 'filters' in values:
        if not isinstance(values['filters'], dict):
            raise stores['PreviewError']('Test local : filtres invalides.', 422)
        for identifier, filters in values['filters'].items():
            result['filters'][identifier] = _filters(page, identifier, filters, stores)
    stores.setdefault('DASHBOARD_PREFERENCES', {})[page] = result
    return {'preferences': deepcopy(result), 'version': _version(page, stores)}
