"""In-memory email outbox (#657) for the loopback CRM Next preview. Synthetic data only; no network, mail or WordPress writes.

Shapes follow CrmNextEmails::listing() and ::system(), and the classic triplan_email_outbox_retry,
triplan_email_outbox_cancel and triplan_email_message_body answers; the real server reads EmailOutboxStore.
« Modèles » (part 2) follows CrmNextEmails::catalogue(), ::group(), ::save(), ::saveLayer(), ::resetLayer() and ::test():
a few classic templates, one of them layered (Commun, product, zone, destination, activity). A test sends nothing.
« Mise en page » (part 3) follows CrmNextEmails::layoutsView(), ::saveLayout(), ::createLayout() and ::deleteLayout().
"""
import hashlib
import json
import re

STATUSES = {'queued': ('En file', 'info'), 'retrying': ('Nouvelle tentative', 'warning'), 'sent': ('Envoyé', 'success'),
            'dead': ('Échec définitif', 'danger'), 'canceled': ('Annulé', 'muted')}
SOURCES = {'automation': 'Automatique', 'crm_manual': 'Renvoi CRM', 'payzone_callback': 'Paiement Payzone', 'cron': 'Relance programmée'}
TEMPLATES = ['booking_customer', 'payment_confirmation', 'payment_reminder', 'trip_reminder']
LIVE = ('queued', 'retrying')


def seed(state):
    if 'EMAIL_OUTBOX' in state:
        return
    statuses = ['sent', 'sent', 'sent', 'queued', 'retrying', 'dead', 'canceled']
    sources = list(SOURCES)
    rows = []
    for index in range(1, 41):
        status = statuses[index % len(statuses)]
        attempts = {'sent': 1, 'queued': 0, 'retrying': 2, 'dead': 5, 'canceled': 0}[status]
        rows.append({'id': 9000 + index, 'correlation': f'local-{index:04d}', 'status': status, 'recipient': f'client{index:02d}@example.test',
                     'subject': f'Votre réservation n°{3000 + index}', 'source': sources[index % len(sources)], 'template': TEMPLATES[index % len(TEMPLATES)],
                     'leadId': 3000 + index if index % 5 else 0, 'attempts': attempts, 'error': 'Échec de wp_mail' if status in ('dead', 'retrying') else '',
                     'updatedAt': f'2026-12-{(index % 10) + 1:02d} {(index % 23):02d}:{(index * 7) % 60:02d}:00', 'createdAt': f'2026-12-{(index % 10) + 1:02d} 08:00:00'})
    state['EMAIL_OUTBOX'] = sorted(rows, key=lambda row: (row['updatedAt'], row['id']), reverse=True)
    state['EMAIL_SYSTEM'] = True


def _label(value):
    day, time = value.split(' ')
    year, month, number = day.split('-')
    return f'{number}/{month}/{year} {time[:5]}'


def _row(row):
    label, tone = STATUSES[row['status']]
    return {'id': row['id'], 'correlation': row['correlation'], 'status': row['status'], 'statusLabel': label, 'tone': tone,
            'recipient': row['recipient'], 'subject': row['subject'], 'source': row['source'], 'sourceLabel': SOURCES[row['source']],
            'template': row['template'], 'leadId': row['leadId'], 'attempts': f"{row['attempts']} / 5", 'error': row['error'],
            'updatedAt': row['updatedAt'], 'updatedLabel': _label(row['updatedAt']), 'live': row['status'] in LIVE}


def listing(state, params, start=0, length=25):
    text = {key: str(params.get(key, ''))[:254] for key in ('status', 'search', 'source', 'template', 'lead', 'from', 'to')}

    def keep(row, with_status=True):
        if with_status and text['status'] in STATUSES and row['status'] != text['status']:
            return False
        if text['search'] and text['search'].lower() not in row['recipient']:
            return False
        if text['source'] and row['source'] != text['source'] or text['template'] and row['template'] != text['template']:
            return False
        if text['lead'].isdigit() and row['leadId'] != int(text['lead']):
            return False
        day = row['updatedAt'][:10]
        return not (text['from'] and day < text['from']) and not (text['to'] and day > text['to'])

    matches = [row for row in state['EMAIL_OUTBOX'] if keep(row)]
    counted = [row for row in state['EMAIL_OUTBOX'] if keep(row, False)]
    length = max(1, min(200, length))
    page = matches[(max(0, start) // length) * length:][:length]
    summary = {'total': len(counted), **{status: sum(1 for row in counted if row['status'] == status) for status in STATUSES}}
    return {'data': [_row(row) for row in page], 'recordsTotal': len(matches), 'recordsFiltered': len(matches), 'summary': summary,
            'sources': [{'value': key, 'label': SOURCES[key]} for key in sorted({row['source'] for row in state['EMAIL_OUTBOX']})],
            'templates': sorted({row['template'] for row in state['EMAIL_OUTBOX']}), 'enabled': state['EMAIL_SYSTEM']}


def detail(row):
    attempts = [{'attempt_no': number, 'status_label': 'Échec' if row['error'] else 'Envoyé',
                 'tone': 'danger' if row['error'] else 'success', 'error': row['error'], 'created_at': _label(row['updatedAt'])} for number in range(1, row['attempts'] + 1)]
    body = (f"<h1 style=\"font-size:20px\">Bonjour,</h1><p>Votre réservation n°{row['id'] - 6000} est bien enregistrée.</p>"
            '<p><a href="https://staging.triplan.ma/">Voir mon espace</a></p><p>Message fictif du test local.</p>')
    return {'body_html': body, 'attempts': attempts,
            'meta': {'recipient_email': row['recipient'], 'status_label': STATUSES[row['status']][0], 'source_label': SOURCES[row['source']],
                     'attempts_label': f"{row['attempts']} / 5", 'created_at': _label(row['createdAt']), 'updated_at': _label(row['updatedAt']), 'last_error': row['error']}}


# ---------- « Modèles » (part 2) ----------
PRODUCTS = [('group_trip', 'Voyage de groupe'), ('activity', 'Activité'), ('product', 'Produit'), ('youvip', 'YouVIP'), ('team_building', 'Business')]
MARKETS = [('national', 'National'), ('international', 'International')]
DESTINATIONS = [('41', 'Merzouga', 'national'), ('42', 'Istanbul', 'international'), ('43', 'Chefchaouen', 'national')]
ACTIVITIES = [('71', 'Quad à Agafay'), ('72', 'Surf à Taghazout')]
TOKENS = ['first_name', 'last_name', 'lead_id', 'trip_title', 'amount_paid', 'balance_due', 'content']
SAMPLE = {'first_name': 'Salma', 'last_name': 'Bennani', 'lead_id': '3042', 'trip_title': 'Merzouga — Désert', 'amount_paid': '1 500,00 MAD', 'balance_due': '2 300,00 MAD'}
CATALOGUE = {
    'client': [('reservations', 'Réservations', [('booking', 'Réservation')]), ('payments', 'Paiements', [('payment', 'Paiement')]),
               ('account', 'Compte et sécurité', [('customer_welcome', 'Bienvenue client')])],
    'team': [('reservations', 'Réservations', [('booking', 'Réservation')])],
}
GROUPS = {('client', 'booking'): ['booking_customer'], ('client', 'payment'): ['payment_received_customer', 'payment_step_reminder'],
          ('client', 'customer_welcome'): ['customer_welcome'], ('team', 'booking'): ['booking_team']}
LAYERED = ('booking_customer', 'payment_received_customer')


def _template(key, name, summary, audience, subject, body, manual=True, cases=(), sections=None, recipient=''):
    return {'event_key': key, 'name': name, 'summary': summary, 'audience': audience, 'enabled': True, 'allow_manual_send': manual, 'layout_key': 'global_default',
            'recipient_override': recipient, 'subject_template': subject, 'body_template': body, 'sections': dict(sections or {}),
            'cases': [{'key': k, 'label': l} for k, l in cases], 'case_contents': {}}


def seed_templates(state):
    if 'EMAIL_TEMPLATES' in state:
        return
    rows = [
        _template('booking_customer', 'Confirmation de réservation client', 'Un seul modèle client pour tous les parcours de réservation.', 'client',
                  'Votre réservation n°{lead_id} est confirmée', '<p>Bonjour {first_name},</p><p>Votre réservation pour <strong>{trip_title}</strong> est confirmée.</p>'),
        _template('payment_received_customer', 'Confirmation de paiement client', 'Confirme au client la bonne réception d’un paiement.', 'client',
                  'Paiement reçu — {trip_title}', '<p>Bonjour {first_name},</p><p>Nous avons bien reçu {amount_paid}. Reste à payer : {balance_due}.</p>'),
        _template('payment_step_reminder', 'Relance de paiement en attente', 'Relance le client qui a quitté le tunnel au paiement.', 'client',
                  'Finalisez votre réservation', '<p>Bonjour {first_name}, votre place vous attend encore.</p>', manual=False, cases=[('group_trip', 'Voyage de groupe')]),
        _template('customer_welcome', 'Bienvenue client', 'Bienvenue après l’activation du compte.', 'client', 'Bienvenue chez Triplan, {first_name}',
                  '<p>Bienvenue {first_name} !</p>', cases=[('activation_email', 'Activation email'), ('inscription_google', 'Inscription Google')],
                  sections={'bonus': '<p>Ajoutez votre téléphone pour recevoir un bonus.</p>'}),
        _template('booking_team', 'Notification de réservation équipe', 'Copie interne envoyée à l’équipe commerciale.', 'team',
                  'Nouvelle réservation n°{lead_id}', '<p>{first_name} {last_name} vient de réserver {trip_title}.</p>', cases=[('group_trip', 'Voyage de groupe'), ('activity', 'Activité')],
                  recipient='equipe@example.test'),
    ]
    state['EMAIL_TEMPLATES'] = {row['event_key']: row for row in rows}
    seed_layouts(state)
    # (event, scope_type, scope_key) -> {field: value}; one product level is already customized.
    state['EMAIL_LAYERS'] = {('booking_customer', 'product', 'activity'): {'subject_template': 'Votre activité n°{lead_id} est réservée'}}


def _chain(scope_type, scope_key):
    """The classic inheritance path: Commun, product, zone, destination (or Commun, Activité, activity)."""
    chain = [('common', 'common', 'Commun')]
    if scope_type == 'product':
        chain.append(('product', scope_key, dict(PRODUCTS).get(scope_key, scope_key)))
    elif scope_type == 'market':
        chain += [('product', 'group_trip', 'Voyage de groupe'), ('market', scope_key, dict(MARKETS).get(scope_key, scope_key))]
    elif scope_type == 'destination':
        found = next((d for d in DESTINATIONS if d[0] == scope_key), None)
        chain += [('product', 'group_trip', 'Voyage de groupe'), ('market', found[2], dict(MARKETS)[found[2]]), ('destination', scope_key, found[1])]
    elif scope_type == 'activity':
        chain += [('product', 'activity', 'Activité'), ('activity', scope_key, dict(ACTIVITIES).get(scope_key, scope_key))]
    return chain


def _valid_scope(scope_type, scope_key):
    return {'product': dict(PRODUCTS), 'market': dict(MARKETS), 'destination': {d[0]: d for d in DESTINATIONS}, 'activity': dict(ACTIVITIES)}.get(scope_type, {}).get(scope_key) is not None


def _resolve(state, key, chain):
    row, values = state['EMAIL_TEMPLATES'][key], {}
    for field in ('subject_template', 'body_template', 'layout_key'):
        values[field] = row[field]
        for scope_type, scope_key, _ in chain[1:-1]:
            values[field] = state['EMAIL_LAYERS'].get((key, scope_type, scope_key), {}).get(field, values[field])
    return values


def _render(text):
    return re.sub(r'\{([a-z_]+)\}', lambda match: SAMPLE.get(match.group(1), match.group(0)), text)


def _editor(state, key, scope_type, scope_key):
    row = state['EMAIL_TEMPLATES'][key]
    layered = key in LAYERED and row['audience'] == 'client'
    if not layered or scope_type == 'common' or not _valid_scope(scope_type, scope_key):
        scope_type, scope_key = 'common', 'common'
    chain = _chain(scope_type, scope_key)
    parent = _resolve(state, key, chain)
    local = state['EMAIL_LAYERS'].get((key, scope_type, scope_key), {}) if scope_type != 'common' else {}
    effective = {field: local.get(field, parent[field]) for field in parent} if scope_type != 'common' else {f: row[f] for f in parent}
    child = scope_type != 'common'
    customized = {(t, k) for (event, t, k) in state['EMAIL_LAYERS'] if event == key}
    tokens = ['{{content}}' if name == 'content' else '{' + name + '}' for name in TOKENS]
    version_source = ['layer', local] if child else [row[f] for f in ('subject_template', 'body_template', 'sections', 'case_contents', 'layout_key', 'recipient_override', 'enabled', 'allow_manual_send')]
    wrapper = state['EMAIL_LAYOUTS'].get(effective['layout_key'], state['EMAIL_LAYOUTS']['global_default'])['html']
    body = _render(wrapper.replace('{{content}}', effective['body_template']))
    return {'eventKey': key, 'name': row['name'], 'summary': row['summary'], 'audience': row['audience'], 'enabled': row['enabled'], 'allowManual': row['allow_manual_send'],
            'layoutKey': effective['layout_key'], 'recipient': row['recipient_override'], 'subject': effective['subject_template'], 'body': effective['body_template'],
            'sections': [] if child else [{'key': k, 'html': v} for k, v in row['sections'].items()],
            'cases': [dict(case, placeholders=[] if child else tokens) for case in row['cases']], 'caseContents': {} if child else row['case_contents'],
            'placeholders': tokens, 'preview': {'subject': _render(effective['subject_template']), 'body': body},
            'version': hashlib.md5(json.dumps(version_source, sort_keys=True).encode()).hexdigest(),
            'layer': None if not layered else {
                'isRoot': not child, 'scopeType': scope_type, 'scopeKey': scope_key, 'hasLocal': bool(local), 'canReset': bool(local), 'parentLabel': chain[-2][2] if child else '',
                'breadcrumbs': [{'label': label, 'type': t, 'key': k} for t, k, label in chain],
                'products': [{'key': k, 'label': l, 'customized': ('product', k) in customized} for k, l in PRODUCTS],
                'markets': [{'key': k, 'label': l, 'customized': ('market', k) in customized} for k, l in MARKETS],
                'destinations': [{'key': k, 'label': l, 'customized': ('destination', k) in customized} for k, l, _ in DESTINATIONS],
                'activities': [{'key': k, 'label': l, 'customized': ('activity', k) in customized} for k, l in ACTIVITIES],
                'customized': len(customized), 'fields': {'subject': 'subject_template' in local, 'body': 'body_template' in local, 'layout': 'layout_key' in local}}}


def _group(state, audience, group, scope_type, scope_key):
    keys = [g for _, _, groups in CATALOGUE[audience] for g, _ in groups]
    group = group if group in keys else keys[0]
    label = next(l for _, _, groups in CATALOGUE[audience] for g, l in groups if g == group)
    return {'audience': audience, 'group': {'key': group, 'label': label, 'description': 'Emails envoyés aux clients.' if audience == 'client' else 'Emails envoyés à l’équipe.'},
            'layouts': _layout_choices(state), 'editors': [_editor(state, key, scope_type, scope_key) for key in GROUPS[(audience, group)]]}


def templates(state, params, handler, error):
    seed_templates(state)
    operation = params.get('operation')
    audience = 'team' if params.get('audience') == 'team' else 'client'
    scope_type, scope_key = params.get('scope_type') or 'common', params.get('scope_key') or 'common'
    if operation in ('templates', 'template'):
        data = _group(state, audience, params.get('group', ''), scope_type, scope_key)
        if operation == 'templates':
            data['categories'] = [{'key': k, 'label': l, 'groups': [{'key': g, 'label': gl, 'count': len(GROUPS[(audience, g)])} for g, gl in groups]} for k, l, groups in CATALOGUE[audience]]
        handler.send_json(data)
        return
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    key = params.get('event_key', '')
    if key not in state['EMAIL_TEMPLATES']:
        raise error('Modèle introuvable.', 404)
    row = state['EMAIL_TEMPLATES'][key]
    if operation == 'test':
        recipient = params.get('recipient', '').strip()
        if not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', recipient):
            raise error('Adresse email invalide.', 422)
        if not row['allow_manual_send']:
            raise error('Ce modèle n’autorise pas l’envoi manuel.', 422)
        handler.send_json({'message': f'Test envoyé à {recipient}.'})
        return
    conflict = 'Ce modèle a changé depuis son ouverture. Rechargez-le avant d’enregistrer.'
    layout = params.get('layout_key', '')
    if operation == 'save':
        if params.get('version') != _editor(state, key, 'common', 'common')['version']:
            raise error(conflict, 409)
        if layout not in state['EMAIL_LAYOUTS']:
            raise error('Mise en page introuvable.', 422)
        if params.get('enabled') not in ('0', '1') or params.get('allow_manual_send') not in ('0', '1'):
            raise error('Choix invalide pour « Modèle actif ».', 422)
        sections = {match.group(1): v for k, v in params.items() if (match := re.fullmatch(r'sections\[([a-z0-9_]+)\]', k))}
        cases = {match.group(1): v for k, v in params.items() if (match := re.fullmatch(r'case_contents\[([a-z0-9_]+)\]', k))}
        row.update(subject_template=params.get('subject_template', ''), body_template=params.get('body_template', ''), layout_key=layout,
                   enabled=params['enabled'] == '1', allow_manual_send=params['allow_manual_send'] == '1')
        if sections:
            row['sections'] = sections
        if cases:
            row['case_contents'] = cases
        if 'recipient_override' in params:
            row['recipient_override'] = params['recipient_override']
        handler.send_json({'message': 'Modèle enregistré.', 'editor': _editor(state, key, 'common', 'common')})
        return
    if operation not in ('save_layer', 'reset_layer'):
        raise error('Action inconnue.', 422)
    scope_type, scope_key = params.get('scope_type', ''), params.get('scope_key', '')
    if key not in LAYERED or not _valid_scope(scope_type, scope_key):
        raise error('Niveau de personnalisation invalide.', 422)
    if params.get('version') != _editor(state, key, scope_type, scope_key)['version']:
        raise error(conflict, 409)
    slot = (key, scope_type, scope_key)
    if operation == 'reset_layer':
        state['EMAIL_LAYERS'].pop(slot, None)
        message = 'Personnalisation effacée : ce niveau reprend le contenu hérité.'
    else:
        if layout not in state['EMAIL_LAYOUTS']:
            raise error('Mise en page introuvable.', 422)
        parent = _resolve(state, key, _chain(scope_type, scope_key))
        posted = {'subject_template': params.get('subject_template', ''), 'body_template': params.get('body_template', ''), 'layout_key': layout}
        local = {field: value for field, value in posted.items() if value != parent[field]}
        if local:
            state['EMAIL_LAYERS'][slot] = local
            message = 'Personnalisation enregistrée.'
        else:
            state['EMAIL_LAYERS'].pop(slot, None)
            message = 'Aucune différence avec le niveau parent : ce niveau reprend le contenu hérité.'
    handler.send_json({'message': message, 'editor': _editor(state, key, scope_type, scope_key)})


# ---------- « Mise en page » (part 3) ----------
LAYOUT_CONFLICT = 'Cette mise en page a changé depuis son ouverture. Rechargez-la avant de continuer.'
LAYOUT_SAMPLE = '<p>Bonjour {first_name},</p><p>Ceci est un apercu du contenu principal.</p>'


def _envelope(colour, label):
    return (f'<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden"><div style="padding:18px 24px;background:{colour};color:#fff;font-weight:700">Triplan · {label}</div>'
            '<div style="padding:24px">{{content}}</div><div style="padding:14px 24px;color:#64748b;font-size:12px">Triplan — Rabat · {lead_id}</div></div>')


def seed_layouts(state):
    if 'EMAIL_LAYOUTS' in state:
        return
    state['EMAIL_LAYOUTS'] = {
        'global_default': {'key': 'global_default', 'name': 'Layout global', 'description': 'Enveloppe de tous les emails sans autre choix.', 'html': _envelope('#0f3d5c', 'Voyages'), 'enabled': True},
        'business': {'key': 'business', 'name': 'Business', 'description': '', 'html': _envelope('#3b2f63', 'Business'), 'enabled': True},
    }
    state['EMAIL_LAYOUT_SEQ'] = 0


def _ordered_layouts(state):
    return sorted(state['EMAIL_LAYOUTS'].values(), key=lambda row: (row['key'] != 'global_default', row['name'].lower()))


def _layout_choices(state):
    return [{'key': row['key'], 'name': row['name']} for row in _ordered_layouts(state)]


def _layout_version(row):
    return hashlib.md5(json.dumps([row['name'], row['description'], row['html'], row['enabled']]).encode()).hexdigest()


def _layout_usage(state, key):
    usage = [row['name'] for row in state['EMAIL_TEMPLATES'].values() if row['layout_key'] == key]
    for (event, scope_type, scope_key), local in state['EMAIL_LAYERS'].items():
        if local.get('layout_key') == key:
            usage.append(f"{state['EMAIL_TEMPLATES'][event]['name']} · {scope_type} / {scope_key}")
    return usage


def _layouts_view(state, key):
    rows = _ordered_layouts(state)
    key = key if key in state['EMAIL_LAYOUTS'] else rows[0]['key']
    row = state['EMAIL_LAYOUTS'][key]
    names = ['content'] + [name for name in dict.fromkeys(re.findall(r'\{([a-z_]+)\}', row['html'])) if name != 'content']
    return {'layouts': [{'key': item['key'], 'name': item['name'], 'enabled': item['enabled'], 'isDefault': item['key'] == 'global_default'} for item in rows],
            'layout': {'key': key, 'name': row['name'], 'description': row['description'], 'html': row['html'], 'enabled': row['enabled'], 'isDefault': key == 'global_default',
                       'usage': _layout_usage(state, key), 'placeholders': ['{{content}}' if name == 'content' else '{' + name + '}' for name in names],
                       'preview': _render(row['html'].replace('{{content}}', LAYOUT_SAMPLE)), 'version': _layout_version(row)}}


def layouts(state, params, handler, error):
    seed_templates(state)
    operation = params.get('operation')
    if operation == 'layouts':
        handler.send_json(_layouts_view(state, params.get('layout', '')))
        return
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    name = params.get('name', '').strip()
    if operation == 'create_layout':
        source = params.get('source_key', '')
        if not name:
            raise error('Indiquez un nom pour la mise en page.', 422)
        if source and source not in state['EMAIL_LAYOUTS']:
            raise error('Mise en page de départ introuvable.', 422)
        state['EMAIL_LAYOUT_SEQ'] += 1
        key = 'layout_' + hashlib.md5(str(state['EMAIL_LAYOUT_SEQ']).encode()).hexdigest()[:16]
        state['EMAIL_LAYOUTS'][key] = {'key': key, 'name': name, 'description': '', 'html': state['EMAIL_LAYOUTS'][source]['html'] if source else '{{content}}', 'enabled': True}
        handler.send_json({'message': 'Mise en page créée. Associez-la à vos emails dans « Modèles ».', **_layouts_view(state, key)})
        return
    key = params.get('layout_key', '')
    if key not in state['EMAIL_LAYOUTS']:
        raise error('Mise en page introuvable.', 404)
    row = state['EMAIL_LAYOUTS'][key]
    if operation == 'save_layout':
        html = params.get('html_wrapper', '')
        if not name:
            raise error('Indiquez un nom pour la mise en page.', 422)
        if '{{content}}' not in html:
            raise error('Gardez {{content}} dans l’enveloppe HTML : le contenu de chaque email s’y insère.', 422)
        if params.get('enabled') not in ('0', '1'):
            raise error('Choix invalide pour « Mise en page active ».', 422)
        if params.get('version') != _layout_version(row):
            raise error(LAYOUT_CONFLICT, 409)
        row.update(name=name, description=params.get('description', '').strip(), html=html, enabled=params['enabled'] == '1')
        handler.send_json({'message': 'Mise en page enregistrée.', **_layouts_view(state, key)})
        return
    if operation != 'delete_layout':
        raise error('Action inconnue.', 422)
    if params.get('version') != _layout_version(row):
        raise error(LAYOUT_CONFLICT, 409)
    if key == 'global_default':
        raise error('La mise en page par défaut est conservée comme référence. Vous pouvez la modifier.', 422)
    if _layout_usage(state, key):
        raise error('Cette mise en page est utilisée. Choisissez une autre mise en page dans les modèles concernés avant de la supprimer.', 422)
    del state['EMAIL_LAYOUTS'][key]
    handler.send_json({'message': 'Mise en page supprimée.', **_layouts_view(state, 'global_default')})


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_emails', 'triplan_email_outbox_retry', 'triplan_email_outbox_cancel', 'triplan_email_message_body'):
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_next_emails':
        operation = params.get('operation', 'list')
        if operation == 'list':
            try:
                start, length = int(params.get('start') or 0), int(params.get('length') or 25)
            except ValueError as exception:
                raise error('Demande invalide.', 422) from exception
            handler.send_json(listing(state, params, start, length))
            return True
        if operation in ('templates', 'template', 'save', 'save_layer', 'reset_layer', 'test'):
            templates(state, params, handler, error)
            return True
        if operation in ('layouts', 'save_layout', 'create_layout', 'delete_layout'):
            layouts(state, params, handler, error)
            return True
        if operation != 'system' or handler.command != 'POST':
            raise error('Action inconnue.', 422)
        if params.get('enabled') not in ('0', '1'):
            raise error('Choix des envois invalide.', 422)
        state['EMAIL_SYSTEM'] = params['enabled'] == '1'
        handler.send_json({'enabled': state['EMAIL_SYSTEM'], 'message': 'Envois actifs : les emails automatiques partent de nouveau.' if state['EMAIL_SYSTEM']
                           else 'Envois suspendus : aucun email automatique ne part jusqu’à leur réactivation.'})
        return True
    try:
        message_id = int(params.get('id') or 0)
    except ValueError:
        message_id = 0
    row = next((item for item in state['EMAIL_OUTBOX'] if item['id'] == message_id), None)
    if not row:
        raise error('Message introuvable', 404)
    if action == 'triplan_email_message_body':
        handler.send_json(detail(row))
        return True
    if handler.command != 'POST':
        raise error('Test local : utiliser POST pour les modifications fictives.', 405)
    if action == 'triplan_email_outbox_cancel':
        if row['status'] not in LIVE:
            raise error('Cet envoi ne peut plus être annulé.', 409)
        row['status'] = 'canceled'
        handler.send_json({'message': 'Envoi annulé.'})
        return True
    # As EmailDeliveryService::resendMessage(): requeued, then sent at once (no mail leaves the preview).
    row.update(status='sent', attempts=1, error='')
    handler.send_json({'sent': True, 'status': 'sent', 'message': 'Email renvoyé avec succès.'})
    return True
