"""In-memory WhatsApp journal (#658) for the loopback CRM Next preview. Synthetic data only; no network, Meta or
WordPress writes.

Shapes follow the classic whatsapp_logs_datatable (WhatsAppLogRecovery::table), whatsapp_departure_calendar, the
operations of whatsapp_log_recovery (import, select, preview, start, jobs) and Shell::whatsapp() for the page's filter
choices. The preview never reads an uploaded workbook: an Excel filter keeps the leads of three messages, as if the file
listed them. Resends send nothing: each « jobs » call moves a queued lead one step towards its result. « Modèles »
follows manage_whatsapp_templates (WhatsAppTemplateCatalog), triplan_driver_sharing_settings (DriverSharing) and
triplan_edition_groups (EditionGroups\\ManualSettings); « Test d’envoi » follows test_evaluation_whatsapp and only
writes a crm_test line in the journal. Nothing reaches Meta.
"""
import hashlib
import hmac
import json
import re
import time
import uuid

SITE = 'staging.triplan.ma'
STATUSES = ['delivered', 'read', 'sent', 'failed', 'unknown', 'accepted', 'queued', 'scheduled', 'skipped']
TYPES = ['evaluation', 'evaluation_reminder', 'template_test', 'hello_world']
SOURCES = ['scheduled_action', 'evaluation_reminder', 'whatsapp_log_resend', 'crm_test']
DESTINATIONS = {7101: 'Désert de Merzouga', 7102: 'Chefchaouen & Akchour', 7103: 'Toubkal en 2 jours'}
EDITIONS = {8101: ('Merzouga · 14 nov.', '2026-11-14', 7101), 8102: ('Chefchaouen · 21 nov.', '2026-11-21', 7102),
            8103: ('Toubkal · 28 nov.', '2026-11-28', 7103), 8104: ('Merzouga · 5 déc.', '2026-12-05', 7101)}
FIRST_NAMES = ['Salma', 'Youssef', 'Inès', 'Mehdi', 'Kenza', 'Omar', 'Lina', 'Hamza']
EXCEL = {}  # token -> {'filename', 'ids'}: the preview's 2-hour Excel filters.
SECRET = b'crm-next-preview'  # Signs the resend previews, as wp_salt('auth') does.
MAX_LOGS, MAX_ITEMS = 20000, 2000


def seed(state):
    if 'WHATSAPP_LOGS' in state:
        return
    rows = []
    for index in range(1, 37):
        status = STATUSES[index % len(STATUSES)]
        message_type = TYPES[index % len(TYPES)] if index % 5 else 'evaluation'
        edition_id = list(EDITIONS)[index % len(EDITIONS)]
        edition_label, _, destination_id = EDITIONS[edition_id]
        lead_id = 5000 + (index % 18)
        failed = status == 'failed'
        rows.append({'id': 61000 + index, 'created_at': f'2026-12-{(index % 10) + 1:02d} {(index % 12) + 8:02d}:{(index * 7) % 60:02d}:00',
                     'lead_id': lead_id, 'lead_label': f'{FIRST_NAMES[lead_id % len(FIRST_NAMES)]} Test', 'item_type': 'group_trip',
                     'destination_id': destination_id, 'destination_label': DESTINATIONS[destination_id], 'edition_id': edition_id, 'edition_label': edition_label,
                     'site_host': SITE if index % 9 else 'www.triplan.ma', 'status': status, 'message_type': message_type,
                     'trigger_source': SOURCES[index % len(SOURCES)], 'attempt': str(1 + index % 3),
                     'error_message': '(#131026) Message undeliverable' if failed else ('Statut non confirmé par Meta' if status == 'unknown' else ''),
                     'recipient_phone': f'2126000{lead_id:05d}', 'template_name': 'evaluation_reminder_fr' if 'reminder' in message_type else 'evaluation_request_fr',
                     'scheduled_at': f'2026-12-{(index % 10) + 1:02d} 10:00:00', 'provider_message_id': f'wamid.TEST{index:04d}' if not failed else '',
                     'response_json': json.dumps({'error': {'code': 131026, 'message': 'Message undeliverable'}} if failed else {'messages': [{'id': f'wamid.TEST{index:04d}'}]}),
                     'action_id': str(4400 + index) if message_type.startswith('evaluation') else '0', 'correlation_key': f'evaluation:{lead_id}:{index}',
                     'evaluation': 'done' if index % 4 == 0 else ('unavailable' if index % 11 == 0 else 'pending')})
    state['WHATSAPP_LOGS'] = rows


def facets(state):
    seed(state)
    logs = state['WHATSAPP_LOGS']
    values = lambda key: {row[key]: row[key] for row in logs if row[key]}
    return {'sites': values('site_host'), 'destinations': {str(row['destination_id']): f"{row['destination_label']} (#{row['destination_id']})" for row in logs if row['destination_id']},
            'editions': {str(row['edition_id']): f"{row['edition_label']} (#{row['edition_id']})" for row in logs if row['edition_id']}, 'statuses': values('status'),
            'types': values('message_type'), 'sources': values('trigger_source')}


def page_config(state, query):
    """Shell::whatsapp(): the filter choices, each edition's departure day, the address's Excel filter and the library."""
    token, excel = query.get('wa_excel', ''), None
    filter_ = EXCEL.get(token) if token else None
    if filter_:
        excel = {'token': token, 'label': f"{filter_['filename']} · {len(filter_['ids'])} IDs uniques"}
    return {'facets': facets(state), 'departureDates': {str(key): value[1] for key, value in EDITIONS.items()}, 'excel': excel,
            'library': library_payload(state), 'sources': CRM_DATA,
            'groups': {'approved': _group_approved(state), 'inviteUrl': f'https://{SITE}/?tp_wa_invite={{{{1}}}}'},
            'test': {'configured': True, 'simulator': True}}


def _masked(phone):
    digits = re.sub(r'\D+', '', phone)
    return '*' * max(4, len(digits) - 4) + digits[-4:] if digits else ''


def _decode(raw):
    try:
        return json.loads(raw)
    except ValueError:
        return {'values': [value for value in re.split(r'[,;\n]+', raw) if value]}


def _filters(params, error):
    """WhatsAppLogRecovery::filters(): one JSON value per column; a period has a start and an end."""
    columns = {}
    for key, raw in params.items():
        if not key.startswith('col_filter_') or not raw:
            continue
        column, decoded = key.removeprefix('col_filter_'), _decode(raw)
        if column in ('created_at', 'departure_date'):
            bounds = {bound: str(decoded.get(bound) or '') for bound in ('start', 'end')} if isinstance(decoded, dict) else None
            if bounds is None or any(value and not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value) for value in bounds.values()):
                raise error('Période invalide.', 400)
            if bounds['start'] and bounds['end'] and bounds['start'] > bounds['end']:
                raise error('La fin de période précède le début.', 400)
            columns[column] = bounds
        else:
            values = decoded.get('values', [decoded.get('value', '')]) if isinstance(decoded, dict) else []
            columns[column] = [str(value) for value in values if str(value)]
    return columns


def _row(row):
    projected = dict(row)
    # A test send (« Test d’envoi ») has no lead and no edition: the journal shows « — » for them.
    lead = row['site_host'] == SITE and row['lead_id']
    projected['contact_phone'] = '+212 6 00 ' + str(row['lead_id'])[-4:] if lead else ''
    projected['departure_date'] = EDITIONS[row['edition_id']][1] if row['site_host'] == SITE and row['edition_id'] in EDITIONS else ''
    projected['lead_url'] = f"/CRM/leads?lead_id={row['lead_id']}&tab=groupTrip" if row['lead_id'] else ''
    projected['recipient_phone'] = _masked(row['recipient_phone'])
    return projected


def _matches(row, columns, search, lead_ids):
    if lead_ids is not None and row['lead_id'] not in lead_ids:
        return False
    if search and search.lower() not in ' '.join(str(row[key]) for key in ('lead_label', 'lead_id', 'error_message', 'contact_phone')).lower():
        return False
    for column, wanted in columns.items():
        if column in ('created_at', 'departure_date'):
            day = row[column][:10]
            if not day or (wanted['start'] and day < wanted['start']) or (wanted['end'] and day > wanted['end']):
                return False
        elif column == 'lead':
            if not any(value.lstrip('#') == str(row['lead_id']) or value.lower() in row['lead_label'].lower() for value in wanted):
                return False
        elif column == 'contact_phone':
            digits = lambda value: re.sub(r'\D+', '', value)
            if not any(digits(value) and digits(value) in digits(row[column]) for value in wanted):
                return False
        elif column == 'error_message':
            if not any(value.lower() in row[column].lower() for value in wanted):
                return False
        elif wanted and str(row.get(column, '')) not in wanted:
            return False
    return True


def table(state, params, error):
    seed(state)
    try:
        start, length = max(0, int(params.get('start') or 0)), max(1, min(500, int(params.get('length') or 25)))
    except ValueError as exception:
        raise error('Demande invalide.', 400) from exception
    lead_ids = None
    if params.get('wa_excel'):
        filter_ = EXCEL.get(params['wa_excel'])
        if not filter_:
            raise error('Filtre Excel expiré ou indisponible pour ce compte. Importez le fichier à nouveau.', 400)
        lead_ids = set(filter_['ids'])
    columns = _filters(params, error)
    rows = [_row(row) for row in state['WHATSAPP_LOGS']]
    matched = [row for row in rows if _matches(row, columns, params.get('search', ''), lead_ids)]
    order = params.get('order_col') if params.get('order_col') in ('id', 'created_at', 'status', 'site_host', 'message_type', 'trigger_source', 'attempt', 'error_message') else 'created_at'
    matched.sort(key=lambda row: (str(row[order]), row['id']), reverse=params.get('order_dir') != 'ASC')
    return {'draw': int(params.get('draw') or 0), 'recordsTotal': len(rows), 'recordsFiltered': len(matched), 'data': matched[start:start + length]}


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('whatsapp_logs_datatable', 'whatsapp_departure_calendar', 'whatsapp_log_recovery', *LIBRARY_ACTIONS):
        return False
    seed(state)
    error = state['PreviewError']
    if handler.command != 'POST':
        raise error('Action indisponible.', 405)
    if action in LIBRARY_ACTIONS:
        handler.send_json(LIBRARY_ACTIONS[action](state, params, error))
        return True
    if action == 'whatsapp_logs_datatable':
        handler.send_json(table(state, params, error))
        return True
    if action == 'whatsapp_departure_calendar':
        start, end = params.get('calendar_start', ''), params.get('calendar_end', '')
        if not (re.fullmatch(r'\d{4}-\d{2}-\d{2}', start) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', end)) or start > end:
            raise error('Période de calendrier invalide.', 400)
        rows = table(state, {**params, 'start': '0', 'length': '500'}, error)['data']
        days = {}
        for row in rows:
            if row['departure_date'] and start <= row['departure_date'] <= end:
                days.setdefault(row['departure_date'], set()).add(row['lead_id'])
        handler.send_json({'dates': {day: len(leads) for day, leads in sorted(days.items())}})
        return True
    op = params.get('op')
    if op in ('select', 'preview', 'start', 'jobs'):
        handler.send_json(RECOVERY[op](state, params, error))
        return True
    if op != 'import':
        raise error('Action inconnue.', 400)
    files = params.get('__files') or []
    if len(files) != 1 or not files[0]['name'].lower().endswith('.xlsx') or files[0]['size'] > 5242880:
        raise error('Choisissez un fichier Excel .xlsx de 5 Mo maximum.', 400)
    ids = sorted({row['lead_id'] for row in state['WHATSAPP_LOGS'][:3]})
    token = str(uuid.uuid4())
    EXCEL[token] = {'filename': files[0]['name'], 'ids': ids}
    handler.send_json({'token': token, 'count': len(ids), 'duplicates': 1, 'ignored': 0})
    return True


def _select(state, params, error):
    """WhatsAppLogRecovery::select: every message of the journal's filters (« Tout sélectionner »)."""
    try:
        filters = json.loads(params.get('filters') or '{}')
    except ValueError:
        filters = {}
    filters = {key: str(value) for key, value in (filters if isinstance(filters, dict) else {}).items()}
    rows = table(state, {**filters, 'start': '0', 'length': '500'}, error)
    if rows['recordsFiltered'] > MAX_LOGS:
        raise error('Plus de 20 000 journaux correspondent. Affinez les filtres avant de tout sélectionner.', 400)
    matched = table(state, {**filters, 'start': '0', 'length': str(max(1, rows['recordsFiltered']))}, error)['data'] if rows['recordsFiltered'] > 500 else rows['data']
    return {'ids': [row['id'] for row in matched], 'total': len(matched)}


def _eligibility(row):
    """The classic inspection, simplified: evaluation first messages of this site, to a valid phone."""
    if row['message_type'] != 'evaluation' or re.search('test|simulat', row['trigger_source'], re.I):
        return 'Message de test ou autre type : aucune relance client'
    if row['site_host'] != SITE:
        return 'Message d’un autre site'
    if row['lead_id'] % 7 == 0:
        return 'Téléphone incohérent ou invalide : corrigez la fiche avant la relance'
    return ''


def _preview(state, params, error):
    try:
        ids = json.loads(params.get('ids') or '[]')
    except ValueError:
        ids = []
    if not isinstance(ids, list) or not ids or len(ids) > MAX_LOGS:
        raise error('Sélectionnez 1 à 20 000 journaux.', 400)
    if any(not re.fullmatch(r'[1-9][0-9]{0,14}', str(value)) for value in ids):
        raise error('ID de journal invalide.', 400)
    logs = {row['id']: row for row in state['WHATSAPP_LOGS']}
    items, excluded = {}, []
    for log_id in sorted({int(value) for value in ids}, reverse=True):
        row = logs.get(log_id)
        reason = _eligibility(row) if row else 'Journal introuvable'
        lead_id = row['lead_id'] if row else 0
        if not reason and lead_id in items:
            reason = 'Ce lead est déjà inclus : un seul message sera renvoyé'
        if reason:
            excluded.append({'log_id': log_id, 'lead_id': lead_id, 'reason': reason})
            continue
        items[lead_id] = {'lead_id': lead_id, 'name': row['lead_label'], 'recipient': row['recipient_phone'], 'edition_id': row['edition_id'],
                          'ended_at': 0, 'source_log_id': log_id, 'previous_status': row['status']}
    if len(items) > MAX_ITEMS:
        raise error('Plus de 2 000 destinataires éligibles. Affinez les filtres pour relancer par groupe.', 400)
    payload = json.dumps({'run_id': uuid.uuid4().hex if items else '', 'owner': 1, 'site': f'https://{SITE}/', 'expires': int(time.time()) + 600,
                          'items': list(items.values())}, ensure_ascii=False)
    return {'items': list(items.values()), 'excluded': excluded, 'payload': payload,
            'signature': hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest()}


def _start(state, params, error):
    """LeadPhoneEvaluationJobs::start: one job per request ID; the same confirmation again finds it."""
    payload, request_id = params.get('payload', ''), params.get('request_id', '')
    if not re.fullmatch(r'[a-zA-Z0-9-]{16,64}', request_id) or not hmac.compare_digest(
            hmac.new(SECRET, payload.encode(), hashlib.sha256).hexdigest(), params.get('signature', '')):
        raise error('Prévisualisation invalide. Vérifiez à nouveau la sélection.', 400)
    preview = json.loads(payload)
    jobs = state.setdefault('WHATSAPP_JOBS', [])
    job_id = f"1-{request_id}"
    for job in jobs:
        if job['id'] == job_id:
            if job['payload'] != payload:
                raise error('Cet identifiant correspond à une autre sélection.', 400)
            return _read(job)
    if preview['expires'] < time.time() or not preview['items']:
        raise error('Sélection vide ou expirée. Vérifiez à nouveau les destinataires.', 400)
    if any(job['run_id'] == preview['run_id'] for job in jobs):
        raise error('Ce renvoi est déjà confirmé. Ouvrez une nouvelle prévisualisation pour renvoyer à nouveau.', 400)
    job = {'id': job_id, 'run_id': preview['run_id'], 'payload': payload,
           'items': [{'lead_id': item['lead_id'], 'state': 'queued', 'log_id': 0, 'detail': 'En attente'} for item in preview['items']]}
    jobs.insert(0, job)
    return _read(job)


def _read(job):
    items = [dict(item) for item in job['items']]
    pending = sum(item['state'] in ('queued', 'processing') for item in items)
    return {'id': job['id'], 'total': len(items), 'pending': pending, 'finished': pending == 0, 'items': items}


def _jobs(state, params, error):
    """WhatsAppLogRecovery::jobs: the account's last ten jobs. Each read moves every running lead one step."""
    for job in state.get('WHATSAPP_JOBS', []):
        for item in job['items']:
            if item['state'] == 'queued':
                item.update(state='processing', detail='Envoi en cours')
            elif item['state'] == 'processing':
                failed = item['lead_id'] % 5 == 0
                item.update(state='failed' if failed else 'sent', detail='(#131026) Message undeliverable' if failed else 'Message accepté par Meta',
                            log_id=62000 + item['lead_id'])
    return {'jobs': [_read(job) for job in state.get('WHATSAPP_JOBS', [])[:10]]}


RECOVERY = {'select': _select, 'preview': _preview, 'start': _start, 'jobs': _jobs}


# ---------- « Modèles »: the CRM template library (WhatsAppTemplateCatalog) and the usages chosen on this page ----------
CRM_DATA = {'edition_group_token': 'Jeton du lien suivi Triplan (suffixe du bouton URL)', 'edition_group_url': 'Lien complet du groupe WhatsApp',
           'edition_group_code': 'Code d’invitation du groupe (suffixe du bouton URL)', 'driver_first_name_prestataire': 'Chauffeur et prestataire',
           'driver_phone': 'Téléphone du chauffeur', 'driver_first_name': 'Prénom du chauffeur', 'provider_name': 'Nom du prestataire', 'first_name': 'Prénom',
           'edition': 'Édition équipe (titre court DD/MM)', 'points': 'Points fidélité', 'lead_id': 'ID du lead (suffixe du lien)',
           'evaluation_id': 'ID et clé du lien personnel d’évaluation équipe (suffixe du lien)', 'evaluation_url': 'Lien complet d’évaluation',
           'otp': 'Code OTP généré', 'literal': 'Texte fixe'}
GROUP_SOURCES = {'first_name', 'edition', 'edition_group_token', 'edition_group_url', 'literal'}


def _template(name, label, body_format, parameter_format, mapping):
    return {'name': name, 'language': 'fr', 'label': label, 'body_format': body_format, 'parameter_format': parameter_format, 'mapping': mapping}


def _library(state):
    if 'WHATSAPP_LIBRARY' not in state:
        body = lambda variable, source, **extra: {'component': 'body', 'variable': variable, 'source': source, **extra}
        button = lambda source: {'component': 'button', 'index': '0', 'variable': '1', 'source': source}
        templates = [
            _template('evaluation_request_fr', 'Demande d’évaluation', 'points', 'named', [body('first_name', 'first_name'), body('points', 'points'), button('lead_id')]),
            _template('evaluation_reminder_fr', 'Rappel d’évaluation', 'no_points', 'named', [body('first_name', 'first_name'), button('lead_id')]),
            _template('phone_otp', 'Code de vérification', 'otp', 'positional', [body('1', 'otp'), button('otp')]),
            _template('driver_contact', 'Coordonnées du chauffeur', 'custom', 'positional', [body('1', 'driver_first_name_prestataire'), body('2', 'driver_phone')]),
            _template('group_invite', 'Invitation au groupe', 'no_points', 'positional', [body('1', 'first_name'), body('2', 'edition'), button('edition_group_token')]),
            _template('promo_test', '', 'custom', 'positional', [body('1', 'literal', value='Bonjour')]),
        ]
        state['WHATSAPP_LIBRARY'] = {'templates': {f"{row['name']}|{row['language']}": row for row in templates}, 'profile_phone': 'phone_otp|fr'}
        state['WHATSAPP_USAGES'] = {'first': 'evaluation_request_fr|fr', 'reminder': 'evaluation_reminder_fr|fr',
                                    'workflows': {'activity': {'first': 'evaluation_request_fr|fr', 'reminder': ''}, 'youvip': {'first': '', 'reminder': ''}},
                                    'driver_sharing': 'driver_contact|fr', 'customer_template': 'group_invite|fr', 'customer_approved': True}
    return state['WHATSAPP_LIBRARY']


def _revision(library):
    return hashlib.sha256(json.dumps(library, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def library_payload(state):
    """WhatsAppTemplateCatalog::payload(): the evaluation choices, the library, its revision and the usages set here."""
    library, usages = _library(state), state['WHATSAPP_USAGES']
    return {'first': usages['first'], 'reminder': usages['reminder'], 'workflows': usages['workflows'], **json.loads(json.dumps(library)),
            'revision': _revision(library), 'driver_sharing': usages['driver_sharing'], 'edition_groups': usages['customer_template']}


def _used(state, key):
    usages, library = state['WHATSAPP_USAGES'], _library(state)
    steps = [usages['first'], usages['reminder'], usages['driver_sharing'], usages['customer_template'], library['profile_phone']]
    steps += [step for workflow in usages['workflows'].values() for step in workflow.values()]
    return key in steps


def _group_template(state):
    template = _library(state)['templates'].get(state['WHATSAPP_USAGES']['customer_template'])
    if not template or any(row['source'] not in GROUP_SOURCES for row in template['mapping']):
        return None
    return template if any(row['component'] == 'button' and row['source'] in ('edition_group_token', 'edition_group_url') for row in template['mapping']) else None


def _group_approved(state):
    _library(state)
    return bool(_group_template(state)) and state['WHATSAPP_USAGES']['customer_approved']


def _normalize(params, error):
    """WhatsAppTemplateCatalog::normalize, for the preview: the same refusals, the same messages."""
    name, language, label = params.get('name', '').strip(), params.get('language', '').strip(), params.get('label', '').strip()
    if not re.fullmatch(r'[a-z0-9_]{1,512}', name) or not re.fullmatch(r'[a-z]{2,3}(_[A-Z]{2})?', language):
        raise error('Vérifiez le nom exact du modèle et sa langue (fr, en_US…).', 400)
    try:
        mapping = json.loads(params.get('mapping') or '[]')
    except ValueError:
        mapping = None
    if not isinstance(mapping, list):
        raise error('Correspondance des variables invalide.', 400)
    if len(mapping) > 30:
        raise error('30 variables maximum par modèle.', 400)
    mode = params.get('parameter_format') or 'positional'
    sources = {row.get('source') for row in mapping if isinstance(row, dict)}
    body_format = 'otp' if 'otp' in sources else 'points' if 'points' in sources else 'no_points' if sources & {'first_name', 'edition', 'lead_id', 'evaluation_id', 'evaluation_url'} else 'custom'
    if len(label) > 100 or mode not in ('named', 'positional'):
        raise error('Libellé ou format du modèle invalide.', 400)
    clean, seen, positions = [], set(), []
    for row in mapping:
        if not isinstance(row, dict) or any(not isinstance(value, (str, int)) for value in row.values()):
            raise error('Variable invalide.', 400)
        component, variable, source, index = row.get('component', ''), str(row.get('variable', '')).strip(), str(row.get('source', '')), str(row.get('index', '0'))
        if component not in ('header', 'body', 'button') or source not in CRM_DATA:
            raise error('Composant ou donnée CRM inconnu.', 400)
        if component == 'body' and mode == 'named':
            if not re.fullmatch(r'[a-z][a-z0-9_]{0,59}', variable):
                raise error('Utilisez le nom de variable Meta, sans accolades.', 400)
        elif not re.fullmatch(r'[1-9][0-9]?', variable) or (component != 'body' and variable != '1'):
            raise error('Indiquez le numéro de variable : 1, 2… (1 pour un en-tête ou bouton).', 400)
        if component == 'button' and not re.fullmatch(r'[0-9]', index):
            raise error('Index du bouton : de 0 à 9.', 400)
        slot = component + (index if component == 'button' else '') + ':' + variable
        if slot in seen:
            raise error('Une variable ne peut être associée qu’une fois.', 400)
        seen.add(slot)
        entry = {'component': component, 'variable': variable, 'source': source, **({'index': index} if component == 'button' else {})}
        if source == 'literal':
            entry['value'] = str(row.get('value', '')).strip()
            if not entry['value'] or len(entry['value']) > 1024:
                raise error('Le texte fixe doit contenir entre 1 et 1024 caractères.', 400)
        if component == 'body' and mode == 'positional':
            positions.append(int(variable))
        clean.append(entry)
    if sorted(positions) != list(range(1, len(positions) + 1)):
        raise error('Les variables numérotées du corps doivent se suivre à partir de 1.', 400)
    if body_format == 'otp' and (mode != 'positional' or len(clean) != 2 or not {'body:1', 'button0:1'} <= seen):
        raise error('OTP : associez le code au corps {{1}} et au bouton Copier le code 0.', 400)
    return {'name': name, 'language': language, 'label': label, 'body_format': body_format, 'parameter_format': mode, 'mapping': clean}


def _manage(state, params, error):
    library, operation, key = _library(state), params.get('operation', ''), params.get('key', '')
    if 'revision' in params and params['revision'] != _revision(library):
        raise error('La bibliothèque a changé. Actualisez la page avant d’enregistrer.', 409)
    templates = library['templates']
    if operation in ('add', 'edit'):
        if operation == 'edit' and not key:
            raise error('Modèle à modifier manquant.', 400)
        template = _normalize(params, error)
        previous = templates.get(key, {}).get('body_format', '')
        if previous in ('points', 'no_points') and template['body_format'] in ('no_points', 'custom'):
            template['body_format'] = previous
        new_key = f"{template['name']}|{template['language']}"
        if key and (key not in templates or key != new_key):
            raise error('Le nom et la langue d’un modèle existant ne changent pas. Ajoutez un autre modèle.', 400)
        if not key and new_key in templates:
            raise error('Ce modèle et cette langue sont déjà dans la bibliothèque.', 400)
        if key and _used(state, key) and template['body_format'] != templates[key]['body_format']:
            raise error('Réaffectez les automatisations avant de changer l’usage de ce modèle.', 400)
        templates[new_key] = template
        message = 'Modèle et variables enregistrés dans le CRM.'
    elif operation == 'delete':
        if key not in templates:
            raise error('Modèle introuvable. Actualisez la bibliothèque.', 400)
        if _used(state, key):
            raise error('Ce modèle est utilisé par une automatisation. Réaffectez-la avant de le supprimer.', 400)
        del templates[key]
        message = 'Modèle retiré de la bibliothèque CRM.'
    elif operation == 'assign_phone':
        if key and templates.get(key, {}).get('body_format') != 'otp':
            raise error('Choisissez un modèle de vérification OTP disponible.', 400)
        library['profile_phone'] = key
        message = 'Modèle de vérification du téléphone enregistré.'
    else:
        raise error('Action inconnue.', 400)
    return {'message': message, 'settings': library_payload(state)}


def _driver(state, params, error):
    """DriverSharing::settings: a template with the driver and provider and the driver's phone, or none."""
    key = params.get('template', '')
    template = _library(state)['templates'].get(key)
    if key and (not template or not {'driver_first_name_prestataire', 'driver_phone'} <= {row['source'] for row in template['mapping']}):
        raise error('Le modèle doit contenir les données Chauffeur et prestataire et Téléphone du chauffeur.', 422)
    state['WHATSAPP_USAGES']['driver_sharing'] = key
    return {'template': key}


def _groups(state, params, error):
    """EditionGroups\\Admin::request, operation save (ManualSettings::save)."""
    if params.get('operation', 'status') != 'save':
        raise error('GREEN-API est suspendu. Gérez le lien et les invitations depuis la fiche édition.', 400)
    key = params.get('customer_template', '')
    template = _library(state)['templates'].get(key)
    if key and not template:
        raise error('Choisissez un modèle disponible dans la bibliothèque.', 400)
    if template:
        if any(row['source'] not in GROUP_SOURCES for row in template['mapping']):
            raise error('Ce modèle contient une variable incompatible avec les invitations.', 400)
        if not any(row['component'] == 'button' and row['source'] in ('edition_group_token', 'edition_group_url') for row in template['mapping']):
            raise error('Associez le bouton du modèle au lien suivi ou au jeton d’invitation Triplan.', 400)
    approved = bool(template) and bool(params.get('customer_approved'))
    state['WHATSAPP_USAGES'].update(customer_template=key, customer_approved=approved)
    return {'settings': {'customer_template': key, 'customer_fingerprint': 'preview' if approved else ''}, 'rows': [], 'enabled': False,
            'rollout': {'label': 'Groupes créés manuellement · invitations sur action CRM'}}


def _normalize_phone(phone):
    """MetaWhatsAppClient::normalizePhone: digits, no 00 prefix, a Moroccan 0… number with 212."""
    digits = re.sub(r'\D+', '', phone)
    digits = digits[2:] if digits.startswith('00') else digits
    return '212' + digits[1:] if len(digits) == 10 and digits.startswith('0') else digits


def _test_send(state, params, error):
    """AdminAjaxHandler::test_evaluation_whatsapp, hello_world and template modes: the same refusals; nothing is sent."""
    mode, phone = params.get('test_mode', 'evaluation'), _normalize_phone(params.get('recipient_phone', ''))
    if mode not in ('hello_world', 'evaluation', 'evaluation_reminder', 'template'):
        raise error('Mode de test WhatsApp invalide', 400)
    if not 8 <= len(phone) <= 15:
        raise error('Renseignez un numero de test valide avec indicatif pays.', 400)
    if mode not in ('hello_world', 'template'):
        raise error('Lead ID invalide', 400)
    name, message = 'hello_world', 'Message hello_world accepte par Meta.'
    if mode == 'template':
        try:
            values = json.loads(params.get('test_variables') or '{}')
        except ValueError:
            values = None
        if not isinstance(values, dict):
            raise error('Valeurs de test invalides.', 400)
        template = _library(state)['templates'].get(params.get('template_key', ''))
        if not template:
            raise error('Choisissez un modèle disponible.', 400)
        if any(source not in CRM_DATA or not isinstance(value, str) or len(value) > 1024 for source, value in values.items()):
            raise error('Valeur de test invalide.', 400)
        if template['body_format'] == 'otp' and not re.fullmatch(r'[0-9]{6}', values.get('otp', '')):
            raise error('Le code de test doit contenir six chiffres.', 400)
        if phone.endswith('0000'):  # A number Meta refuses, to see the classic error label.
            raise error('Meta a refuse le message: (#131026) Message undeliverable', 502)
        name, message = template['name'], 'Message de test accepté par Meta.'
    logs = state['WHATSAPP_LOGS']
    log_id = max(row['id'] for row in logs) + 1
    provider_id = f'wamid.TEST{log_id}'
    logs.insert(0, {**logs[0], 'id': log_id, 'created_at': '2026-12-11 12:00:00', 'lead_id': 0, 'lead_label': '', 'destination_id': 0, 'destination_label': '',
                    'edition_id': 0, 'edition_label': '', 'site_host': SITE, 'status': 'accepted', 'message_type': 'template_test', 'trigger_source': 'crm_test',
                    'attempt': '1', 'error_message': '', 'recipient_phone': phone, 'template_name': name, 'provider_message_id': provider_id,
                    'response_json': json.dumps({'messages': [{'id': provider_id}]}), 'action_id': '0', 'correlation_key': '', 'evaluation': 'unavailable'})
    return {'message': message, 'provider_message_id': provider_id, 'recipient_phone': phone}


LIBRARY_ACTIONS = {'manage_whatsapp_templates': _manage, 'triplan_driver_sharing_settings': _driver, 'triplan_edition_groups': _groups,
                   'test_evaluation_whatsapp': _test_send}
