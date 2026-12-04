"""Disposable loopback booking-form fixtures. No WordPress, network or public writes.

This representative field catalogue models the live four-layer JSON contract;
staging alone uses DestinationFormFields and the real website field renderer.
"""
from copy import deepcopy
from hashlib import sha256
from html import escape
import json
import re

TYPES = {'common': 'Commun', 'group_trip': 'GroupTrip', 'activities': 'Activities',
         'youvip': 'YouVIP', 'teambuilding': 'Business', 'product': 'Product'}
FIELD_TYPES = ['text', 'textarea', 'email', 'tel', 'date', 'number', 'select', 'radio', 'checkbox', 'hidden', 'switch', 'url']
BOOLEANS = ['enabled', 'visible', 'hidden', 'required', 'required_secondary', 'hide_secondary']
SINGLE = {'required': False, 'required_secondary': False, 'default': '0', 'type': 'switch', 'payload': 'traveler'}
SOURCES = {'': 'Toujours visible', 'field': 'Selon un champ', 'taxonomy': 'Selon une catégorie'}
OPERATORS = {'equals': 'Est égal à', 'not_equals': 'Est différent de', 'contains': 'Contient',
             'not_contains': 'Ne contient pas', 'filled': 'Est renseigné', 'empty': 'Est vide',
             'is_true': 'Est vrai', 'is_false': 'Est faux'}
TARGETS = {'destination_hike': 'Randonnée', 'destination_international': 'International'}


def base_fields():
    fields = []
    for index, (key, label, kind, width) in enumerate([
        ('first_name', 'Prénom', 'text', 50), ('last_name', 'Nom', 'text', 50),
        ('birthday', 'Date de naissance', 'date', 50), ('city', 'Ville', 'text', 50),
        ('email', 'Email', 'email', 50), ('phone', 'Téléphone', 'tel', 50),
        ('departure', 'Lieu de départ', 'select', 50), ('notes', 'Note', 'textarea', 100),
        ('single', 'Chambre single', 'switch', 100), ('gender', 'Civilité', 'radio', 100),
        ('cin', 'CIN / Passeport', 'text', 50)]):
        fields.append({'key': key, 'label': label, 'type': kind, 'enabled': index < 8,
                       'visible': True, 'hidden': False, 'required': key in {'first_name', 'last_name', 'birthday'},
                       'required_secondary': key in {'first_name', 'last_name'}, 'hide_secondary': key in {'email', 'phone'},
                       'payload': 'traveler', 'desktop_width': width, 'mobile_width': 100, 'order': (index + 1) * 10,
                       'placeholder': '', 'help': '', 'default': '0' if key == 'single' else '',
                       'source': '', 'autocomplete': '', 'pattern': '', 'choices': ['M.', 'Mme.'] if key == 'gender' else [],
                       'condition_source': '', 'condition_target': '', 'condition_operator': '', 'condition_value': ''})
    return fields


def properties():
    result = {key: {'type': 'string', 'maxLength': 2000} for key in
              ['label', 'placeholder', 'help', 'default', 'source', 'autocomplete', 'pattern', 'condition_target', 'condition_value']}
    result.update({key: {'type': 'boolean'} for key in BOOLEANS})
    result.update({'type': {'type': 'enum', 'choices': FIELD_TYPES}, 'payload': {'type': 'enum', 'choices': ['traveler', 'form', 'request']},
                   'desktop_width': {'type': 'integer', 'min': 10, 'max': 100}, 'mobile_width': {'type': 'integer', 'min': 10, 'max': 100, 'allowEmpty': True},
                   'order': {'type': 'integer', 'min': 1, 'max': 1000}, 'choices': {'type': 'array', 'maxItems': 200, 'itemMaxLength': 200},
                   'condition_source': {'type': 'enum', 'choices': list(SOURCES)}, 'condition_operator': {'type': 'enum', 'choices': ['', *OPERATORS]}})
    result['condition_target']['maxLength'] = 200
    return result


def _key(scope, kind, record_id):
    return f'{scope}:{kind}:{record_id}'


def _apply(fields, overrides):
    for field in fields:
        field.update(deepcopy(overrides.get(field['key'], {})))
        if field['key'] == 'single':
            field.update(SINGLE)
    return sorted(fields, key=lambda field: field['order'])


def _state(scope, kind, record_id, stores):
    error = stores['PreviewError']
    if scope not in {'global', 'product', 'destination', 'edition'} or kind not in TYPES:
        raise error('Test local : contexte de formulaire invalide.', 422)
    if scope in {'global', 'product'}:
        if record_id or (scope == 'global') != (kind == 'common'):
            raise error('Test local : niveau de formulaire invalide.', 422)
    elif kind != 'group_trip' or record_id not in stores['DESTINATIONS' if scope == 'destination' else 'EDITIONS']:
        raise error('Test local : fiche de formulaire absente.', 404)
    destination_id = record_id if scope == 'destination' else stores['EDITIONS'][record_id]['destination_id'] if scope == 'edition' else 0
    layers = stores.setdefault('BOOKING_FORM_LAYERS', {})
    chain = [_key('global', 'common', 0)]
    if scope != 'global':
        chain.append(_key('product', kind, 0))
    if scope in {'destination', 'edition'}:
        chain.append(_key('destination', kind, destination_id))
    if scope == 'edition':
        chain.append(_key('edition', kind, record_id))
    parent_fields = base_fields()
    for layer in chain[:-1]:
        _apply(parent_fields, layers.get(layer, {}))
    local = deepcopy(layers.get(chain[-1], {}))
    effective = _apply(deepcopy(parent_fields), local)
    version = 'test-form-' + sha256(json.dumps([chain, [layers.get(layer, {}) for layer in chain], parent_fields, effective], sort_keys=True).encode()).hexdigest()
    return {'key': chain[-1], 'destinationId': destination_id, 'local': local, 'fields': effective, 'parentFields': parent_fields, 'version': version}


def context(scope, kind, record_id, stores):
    state = _state(scope, kind, record_id, stores)
    parent = None
    if scope == 'product':
        parent = {'scope': 'global', 'productType': 'common', 'id': 0, 'label': 'Global'}
    elif scope == 'destination':
        parent = {'scope': 'product', 'productType': 'group_trip', 'id': 0, 'label': TYPES['group_trip']}
    elif scope == 'edition':
        parent = {'scope': 'destination', 'productType': 'group_trip', 'id': state['destinationId'], 'label': stores['DESTINATIONS'][state['destinationId']]['name']}
    parents = {field['key']: field for field in state['parentFields']}
    fields = [{**field, 'parent': parents[field['key']], 'overrides': state['local'].get(field['key'], {}),
               'allowedTypes': ['switch'] if field['key'] == 'single' else FIELD_TYPES,
               'constraints': SINGLE if field['key'] == 'single' else {}} for field in state['fields']]
    label = stores['DESTINATIONS'][record_id]['name'] if scope == 'destination' else stores['EDITIONS'][record_id]['title'] if scope == 'edition' else 'Global' if scope == 'global' else TYPES[kind]
    return {'scope': scope, 'productType': kind, 'id': record_id, 'destinationId': state['destinationId'], 'label': label,
            'parent': parent, 'version': state['version'], 'canEdit': stores.get('BOOKING_FORM_CAN_EDIT', True), 'fields': fields,
            'properties': properties(), 'types': [{'value': value, 'label': name} for value, name in TYPES.items()],
            'conditionSources': SOURCES, 'conditionOperators': OPERATORS, 'conditionTargets': TARGETS,
            'revisions': {str(record_id): stores['REVISIONS'][record_id]} if record_id else {}}


def _patch(state, patch, stores, reset=False):
    error, schema = stores['PreviewError'], properties()
    if not isinstance(patch, dict) or len(json.dumps(patch).encode()) > 131072:
        raise error('Test local : modifications du formulaire invalides.', 422)
    local = {} if reset else deepcopy(state['local'])
    keys = {field['key'] for field in state['fields']}
    for key, values in patch.items():
        if key not in keys or values is not None and (not isinstance(values, dict) or set(values) - set(schema)):
            raise error('Test local : champ ou propriété inconnue.', 422)
        if values is None:
            local.pop(key, None)
            continue
        current = local.setdefault(key, {})
        for name, value in values.items():
            if value is None:
                current.pop(name, None)
                if name == 'desktop_width':
                    current.pop('width', None)
                continue
            spec = schema[name]
            valid = False
            if spec['type'] == 'boolean':
                valid = isinstance(value, bool)
            elif spec['type'] == 'integer':
                valid = value == '' and spec.get('allowEmpty') or type(value) is int and spec['min'] <= value <= spec['max']
            elif spec['type'] == 'enum':
                valid = isinstance(value, str) and value in (['switch'] if key == 'single' and name == 'type' else spec['choices'])
            elif spec['type'] == 'array':
                valid = isinstance(value, list) and len(value) <= spec['maxItems'] and all(isinstance(item, str) and item.strip() and len(item.encode()) <= 200 for item in value) and len(set(value)) == len(value)
            else:
                valid = isinstance(value, str) and len(value.encode()) <= spec['maxLength']
            if not valid or key == 'single' and name in SINGLE and value != SINGLE[name]:
                raise error('Test local : propriété du formulaire invalide.', 422)
            current[name] = re.sub(r'<[^>]*>', '', value).strip() if isinstance(value, str) else deepcopy(value)
            if name == 'desktop_width':
                current['width'] = 'full' if value >= 90 else 'third' if value <= 38 else 'half'
        if not current:
            local.pop(key, None)
    fields = {field['key']: field for field in _apply(deepcopy(state['parentFields']), local)}
    for key, field in fields.items():
        source, target = field['condition_source'], field['condition_target']
        if source == 'field' and (target == key or target not in fields) or source == 'taxonomy' and (target not in TARGETS or field['condition_operator'] not in {'is_true', 'is_false', 'equals', 'not_equals'}):
            raise error('Test local : condition invalide.', 422)
        seen, cursor = set(), key
        while cursor in fields:
            if cursor in seen:
                raise error('Test local : les conditions forment une boucle.', 422)
            seen.add(cursor)
            if fields[cursor]['condition_source'] != 'field':
                break
            cursor = fields[cursor]['condition_target']
    return local


def preview_document(fields, title, departures=()):
    sections = []
    for index, heading in enumerate(['Voyageur principal', 'Voyageur secondaire']):
        controls = []
        for field in fields:
            if not field['enabled'] or not field['visible'] or field['hidden'] or field['type'] == 'hidden' or index and field['hide_secondary']:
                continue
            key, kind = field['key'], field['type']
            attrs = f'data-tp-reservation-field="{escape(key)}" name="preview[{index}][{escape(key)}]"'
            if field['required_secondary' if index else 'required']:
                attrs += ' required'
            if field['placeholder']:
                attrs += ' placeholder="' + escape(field['placeholder']) + '"'
            default = field['default']
            choices = list(departures) if key == 'departure' else field['choices']
            if kind == 'select':
                control = '<select ' + attrs + '><option value="">Choisir</option>' + ''.join('<option' + (' selected' if value == default else '') + '>' + escape(value) + '</option>' for value in choices) + '</select>'
            elif kind == 'textarea':
                control = '<textarea ' + attrs + '>' + escape(default) + '</textarea>'
            elif kind == 'radio':
                control = ''.join('<span><input type="radio" ' + attrs + ' value="' + escape(value) + '"' + (' checked' if value == default else '') + '>' + escape(value) + '</span>' for value in choices)
            else:
                html_kind = 'checkbox' if kind == 'switch' else kind
                control = f'<input type="{escape(html_kind)}" {attrs}' + (' value="' + escape(default) + '"' if default and kind not in {'checkbox', 'switch'} else '') + (' checked' if kind in {'checkbox', 'switch'} and default in {'1', 'true'} else '') + '>'
            condition = ''
            if field['condition_source']:
                rule = {name: field['condition_' + name] for name in ['source', 'target', 'operator', 'value']}
                condition = ' data-tp-condition-rule="' + escape(json.dumps(rule)) + '"'
            width, mobile = field['desktop_width'], field['mobile_width'] or field['desktop_width']
            controls.append(f'<label data-tp-reservation-field-wrap{condition} style="--tp-field-desktop-width:{width}%;--tp-field-mobile-width:{mobile}%"><span>{escape(field["label"])}</span>{control}' + ('<small>' + escape(field['help']) + '</small>' if field['help'] else '') + '</label>')
        sections.append(f'<section class="tp-destination-reservation__form-card"><h2>{heading}</h2><p>TEST LOCAL · Voyageur {index + 1} sur 2 pour {escape(title)}</p><form data-tp-reservation-panel data-traveler-index="{index}" novalidate autocomplete="off">' + ''.join(controls) + '</form></section>')
    css = '*{box-sizing:border-box}html,body{min-height:0!important;height:auto!important;margin:0!important;padding:0!important;overflow:hidden}body{font:15px system-ui;color:#243746;background:#fff}section{padding:24px}h2{margin:0 0 8px}p{color:#546b7b}form{display:flex;flex-wrap:wrap;gap:12px}label{display:grid;gap:6px;min-width:0;flex:0 0 calc(var(--tp-field-flow-width,var(--tp-field-desktop-width,50%)) - var(--tp-field-gap-offset,6px))}input,select,textarea{width:100%;min-width:0;font:inherit;padding:10px;border:1px solid #ccd5dc;border-radius:8px}input[type=checkbox],input[type=radio]{width:auto}@media(max-width:767px){section{padding:16px 14px}label{flex-basis:calc(var(--tp-field-flow-width,var(--tp-field-mobile-width,100%)) - var(--tp-field-gap-offset,0px))}}'
    return {'html': '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'none\'; connect-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'"><style>' + css + '</style></head><body><main data-tp-reservation-preview data-people="2">' + ''.join(sections) + '</main></body></html>'}


def preview_destination(record_id, stores):
    row = stores['DESTINATIONS'][record_id]
    return preview_document(context('destination', 'group_trip', record_id, stores)['fields'], row['name'], row['departures'])


def handle_booking_form(handler, params, stores):
    if params.get('action') != 'triplan_next_booking_form':
        return False
    error = stores['PreviewError']
    scope, kind, record_id = params.get('scope'), params.get('product_type'), int(params.get('id') or 0)
    state = _state(scope, kind, record_id, stores)
    operation = params.get('operation')
    if operation == 'context':
        result = context(scope, kind, record_id, stores)
    else:
        if operation not in {'preview', 'save', 'reset'}:
            raise error('Test local : action de formulaire inconnue.', 422)
        if params.get('version') != state['version']:
            raise error('Test local : le formulaire ou son parent a changé. Relisez la configuration.', 409)
        patch = json.loads(params.get('patch') or '{}')
        local = _patch(state, patch, stores, reset=operation == 'reset')
        if operation == 'preview':
            row = stores['DESTINATIONS'].get(state['destinationId'], {})
            result = preview_document(_apply(deepcopy(state['parentFields']), local), row.get('name', 'Formulaire fictif'), row.get('departures', []))
        else:
            if handler.command != 'POST':
                raise error('Test local : utiliser POST pour les modifications fictives.', 405)
            if not stores.get('BOOKING_FORM_CAN_EDIT', True):
                raise error('Test local : formulaire en consultation uniquement.', 403)
            if record_id:
                stores['verify_claims'](params, [record_id])
            if local != state['local']:
                stores['BOOKING_FORM_LAYERS'][state['key']] = local
                if record_id:
                    stores['touch']([record_id])
            result = context(scope, kind, record_id, stores)
    handler.send_json(result)
    return True
