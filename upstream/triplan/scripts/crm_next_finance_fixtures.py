"""In-memory « Finance » (#662) for the loopback CRM Next preview. Synthetic data only; nothing is saved on a server.

Shapes follow CrmFinanceConfig: exportForJs() gives TriplanNextConfig.finance (methods and targets keyed by slug, each
{slug, label, icon, enabled, order, aliases}, sorted by order then label), and the classic save_crm_finance_config
(POST finance=<JSON>) stores the sanitized rows, then answers {message, config}. As there, every default row comes back
after a save (merged under its stored values), {} resets to the defaults, and a payload that is not JSON answers 400
« Payload invalide ». A label containing « #echec » answers 500 (an uncertain save) and « #refus » 403, to show the
errors. ?preview=lecture opens the page as a person who may not save.
"""
import copy
import json
import re
import unicodedata

FALLBACK_ICON = 'fa-circle-question'
# The defaults' shape and rules come from CrmFinanceConfig::defaults(); the people's targets use synthetic names.
DEFAULTS = {
    'methods': [('online', 'En ligne', 'fa-credit-card', 10, ['card', 'carte']), ('cash', 'Especes', 'fa-money-bill-wave', 20, ['cod', 'especes']),
                ('transfer', 'Virement', 'fa-building-columns', 30, ['wire', 'virement']), ('check', 'Cheque', 'fa-money-check-dollar', 40, ['cheque']),
                ('other', 'Autre', 'fa-wallet', 50, ['autre'])],
    'targets': [('triplan', 'Triplan', 'fa-building', 10, []), ('associe_a', 'Associé A', 'fa-user', 20, []), ('associe_b', 'Associé B', 'fa-user', 30, []),
                ('reliquat', 'Reliquat team', 'fa-people-group', 40, ['reliquat team'])],
}
# What the preview starts with: « Chèque » turned off and one added target.
STORED = {'methods': {'check': {'slug': 'check', 'label': 'Chèque', 'icon': 'fa-money-check-dollar', 'enabled': 0, 'order': 40}},
          'targets': {'caisse': {'slug': 'caisse', 'label': 'Caisse agence', 'icon': 'fa-cash-register', 'enabled': 1, 'order': 50}}}


def sanitize_key(value):
    return re.sub(r'[^a-z0-9_\-]', '', str(value).lower())


def sanitize_text(value):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', str(value))).strip()


def sanitize_title(value):
    plain = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode('ascii').lower()
    return re.sub(r'[^a-z0-9]+', '-', plain).strip('-')


def humanize(value):
    return ' '.join(word.capitalize() for word in re.sub(r'[_-]', ' ', value).split())


def php_int(value):
    if isinstance(value, bool):
        return int(value)
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return 0


def normalize_bool(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return int(value) == 1
    return str(value).strip().lower() in {'1', 'true', 'yes', 'on'}


def aliases_of(value):
    if isinstance(value, str):
        value = re.split(r'\r\n|\r|\n|,', value)
    if not isinstance(value, list):
        return []
    result = []
    for alias in (sanitize_text(item) for item in value):
        if alias and alias not in result:
            result.append(alias)
    return result


def pick(row, fallback, key, default):
    value = row.get(key)
    return value if value is not None else fallback.get(key, default)


def sanitize_row(row, fallback):
    """CrmFinanceConfig::sanitizeRow()."""
    slug = sanitize_key(pick(row, fallback, 'slug', ''))
    label = sanitize_text(pick(row, fallback, 'label', ''))
    icon = sanitize_text(pick(row, fallback, 'icon', FALLBACK_ICON))
    enabled = normalize_bool(row['enabled']) if 'enabled' in row else bool(fallback.get('enabled'))
    order = php_int(row['order']) if 'order' in row else php_int(fallback.get('order', 0))
    aliases = aliases_of(row['aliases'] if 'aliases' in row else fallback.get('aliases', []))
    if not slug and label:
        slug = sanitize_title(label)
    return {'slug': slug, 'label': label or humanize(slug), 'icon': icon or FALLBACK_ICON, 'enabled': enabled, 'order': max(0, order), 'aliases': aliases}


def ordered(rows):
    return dict(sorted(rows.items(), key=lambda item: (item[1]['order'], item[1]['label'])))


def defaults(key):
    return {slug: sanitize_row({'slug': slug, 'label': label, 'icon': icon, 'enabled': True, 'order': order, 'aliases': aliases}, {})
            for slug, label, icon, order, aliases in DEFAULTS[key]}


def items(rows):
    return rows.items() if isinstance(rows, dict) else enumerate(rows) if isinstance(rows, list) else []


def sanitize_payload(payload):
    """CrmFinanceConfig::sanitizePayload(): each stored row over its default (same slug key), keyed by its own slug."""
    result = {}
    for key in ('methods', 'targets'):
        base, rows = defaults(key), {}
        for slug, row in items(payload.get(key, {}) if isinstance(payload, dict) else {}):
            if not isinstance(row, dict):
                continue
            clean = sanitize_row(row, base.get(sanitize_key(slug), {}))
            if clean['slug']:
                rows[clean['slug']] = clean
        result[key] = ordered(rows)
    return result


def export(state):
    """CrmFinanceConfig::getAll(): every default (with its stored values), then the added rows."""
    seed(state)
    stored, config = state['finance_store'], {}
    for key in ('methods', 'targets'):
        merged = {}
        for slug, row in defaults(key).items():
            override = stored.get(key, {}).get(slug)
            merged[slug] = sanitize_row({**row, **(override if isinstance(override, dict) else {})}, row)
        for slug, row in stored.get(key, {}).items():
            if slug in merged or not isinstance(row, dict):
                continue
            clean = sanitize_row(row, {})
            if clean['slug']:
                merged[clean['slug']] = clean
        config[key] = ordered(merged)
    return copy.deepcopy(config)


def seed(state):
    if 'finance_store' not in state:
        state['finance_store'] = sanitize_payload(copy.deepcopy(STORED))


def page_config(state, query):
    """Shell::config() on the finance page: the rows (finance) and whether this person saves (financeEditor)."""
    return {'finance': export(state), 'financeEditor': {'canEdit': query.get('preview') != 'lecture'}}


def handle(handler, params, state):
    if params.get('action') != 'save_crm_finance_config':
        return False
    seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    raw = params.get('finance', '{}')
    try:
        decoded = json.loads(raw)
    except ValueError:
        decoded = None
    if not isinstance(decoded, (dict, list)):
        raise error('Payload invalide', 400)
    if '#refus' in raw:
        raise error('Acces refuse', 403)
    if '#echec' in raw:
        raise error('Enregistrement interrompu (test local).', 500)
    state['finance_store'] = sanitize_payload(decoded)
    handler.send_json({'message': 'Configuration finance sauvegardee', 'config': export(state)})
    return True
