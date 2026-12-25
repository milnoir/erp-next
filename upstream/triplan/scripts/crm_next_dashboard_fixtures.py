"""Loopback-only dashboard examples matching CrmNextDashboards JSON contracts.

All analytics below are synthetic. This module performs no network, WordPress,
customer, financial or filesystem writes. Preferences live in the preview store.

The sample dashboard is neutral (#1303). An application replaces PAGES, CONFIG, DEFINITIONS, OPTIONS, LISTS and block()
with configure() in the preview (Triplan's four pages: scripts/crm_next_triplan_dashboards.py).
"""
from copy import deepcopy
from datetime import date, timedelta
from hashlib import sha256
import json


PAGES = ('overview',)
# TriplanNextConfig.dashboards, as CrmNextDashboards::config() builds it from the application's registration (#1095).
CONFIG = {'pages': [{'key': 'overview', 'page': 'dashboard', 'label': 'Vue d’ensemble'}], 'context': []}
# Page → its blocks: (id, title, kind, columns, rows, controls), then optionally what the definition adds to its
# defaults, its options, its link and the shape of its tiles while it loads: {'defaults': {…}, 'options': {…}, 'link': {…}, 'skeleton': {…}}.
DEFINITIONS = {'overview': [
    ('activity', 'Activité', 'metrics', 4, 6, ['range']),
    ('trend', 'Créés et terminés', 'chart', 8, 9, ['range', 'type']),
    ('statuses', 'Répartition par statut', 'chart', 4, 9, ['range'])]}
LISTS = {}  # Lists of records the application's context adds, each also a filter by id: name → callable(stores) giving [{'value', 'label'}].
# Choices of the module's controls; an application adds its own.
OPTIONS = {
    'granularity': {'auto': 'Auto', 'hour': 'Heures', 'day': 'Jours', 'week': 'Semaines', 'month': 'Mois', 'quarter': 'Trimestres', 'year': 'Années'},
    'type': {'line': 'Courbe', 'bar': 'Histogramme'},
    'metric': {'accumulated': 'Accumulé', 'average': 'Moyenne'},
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
    for identifier, title, kind, cols, rows, controls, *extra in DEFINITIONS[page]:
        defaults, choices, extra = {}, {}, extra[0] if extra else {}
        for control in controls:
            if control == 'range':
                defaults.update(start=today.replace(day=1).isoformat(), end=today.isoformat())
            elif control in LISTS:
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
        defaults.update(extra.get('defaults', {}))
        choices.update(deepcopy(extra.get('options', {})))
        definition = dict(id=identifier, title=title, kind=kind, cols=cols, rows=rows, controls=list(controls), defaults=defaults, options=choices)
        for hint in ('link', 'skeleton'):
            if hint in extra:
                definition[hint] = deepcopy(extra[hint])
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
        elif key in LISTS:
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
            **{name: rows(stores) for name, rows in LISTS.items()}}


def _metric(key, label, value, fmt='number', currency=None, detail=''):
    return dict(key=key, label=label, value=value, format=fmt, currency=currency, detail=detail)


def block(page, identifier, filters, stores):
    """The sample blocks: synthetic counts per day, the same on every run."""
    definition = _definition(page, identifier, stores)
    filters = _filters(page, identifier, filters, stores)
    first, last = date.fromisoformat(filters['start']), date.fromisoformat(filters['end'])
    days = [first + timedelta(days=offset) for offset in range((last - first).days + 1)][-92:]
    created = [day.toordinal() * 7 % 11 + 2 for day in days]
    closed = [value - day.toordinal() % 3 for day, value in zip(days, created)]
    result = {'kind': definition['kind'], 'metrics': [], 'groups': [], 'notices': ['Données synthétiques — aperçu local.']}
    if definition['kind'] == 'metrics':
        result['metrics'] = [_metric('created', 'Créés', sum(created)), _metric('closed', 'Terminés', sum(closed)),
                             _metric('rate', 'Taux de clôture', round(sum(closed) / sum(created) * 100, 1), 'percent')]
        return result
    chart = {'type': filters.get('type', 'doughnut'), 'labels': [day.isoformat() for day in days], 'horizontal': False, 'format': 'number', 'currency': None,
             'datasets': [{'label': 'Créés', 'data': created}, {'label': 'Terminés', 'data': closed}]}
    if identifier == 'statuses':
        remaining = sum(created) - sum(closed)
        chart.update(labels=['Terminés', 'En cours', 'Nouveaux'], datasets=[{'label': definition['title'], 'data': [sum(closed), remaining // 2, remaining - remaining // 2]}])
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
