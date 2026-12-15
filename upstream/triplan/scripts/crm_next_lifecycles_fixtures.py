"""In-memory « Cycles de vie et workflows » (#664) for the loopback CRM Next preview. Synthetic data only.

Shapes follow CrmNextLifecycles (triplan_next_lifecycles: read) and the classic triplan_journey operations the page uses
(JourneyPage): save (draft or publication, revision checked as JourneyStore::save: a stale revision answers 409),
simulate (WorkflowEngine::simulate on one of the leads below), history (fifty runs at a time, newest first, by lead)
and cancel (only a queued or waiting run). The save repeats the main WorkflowDefinition rules: 1 to 30 statuses,
built-in statuses kept, custom ones named custom_<type>_…, a status used by leads (or « new ») stays active on
publication, four advance states, the automatic transitions need the confirmed / current / past statuses; workflows
have one trigger, no loop and no connection to the trigger, and an active one is wholly connected with an action on
publication. A label containing « #echec » makes the save fail (500). Group trips have 60 runs, to show « Charger les
précédentes ». Simulation leads: 4101 (group trip, confirmed, advance unpaid), 4102 (group trip, new, no email) and
5203 (activity, finished, evaluation done).
"""
import copy
import json
import re
import time

TYPES = [('group_trip', 'Voyages de groupe'), ('activity', 'Activités'), ('youvip', 'YouVIP'), ('product', 'Produits'),
         ('team_building', 'Team Building'), ('team', 'Équipe terrain')]
EXPERIENCES = ('group_trip', 'activity', 'youvip')
EVENTS = {'lead_created': 'Lead créé', 'status_changed': 'Statut modifié', 'payment_recorded': 'Paiement enregistré', 'refund_recorded': 'Remboursement enregistré',
          'evaluation_completed': 'Évaluation reçue', 'whatsapp_succeeded': 'WhatsApp envoyé avec succès', 'manual': 'Action manuelle depuis le lead'}
CONDITIONS = {'status': 'Statut du lead', 'payment_status': 'Statut du paiement', 'evaluation_status': 'Évaluation', 'has_email': 'Email disponible',
              'has_phone': 'Téléphone disponible', 'blacklisted': 'Contact blacklisté', 'from_status': 'Ancien statut (événement)', 'to_status': 'Nouveau statut (événement)'}
ACTIONS = {'set_status': 'Changer le statut', 'add_note': 'Ajouter une note commerciale', 'open_evaluation': 'Ouvrir l’évaluation', 'send_email': 'Envoyer un email',
           'send_whatsapp': 'Envoyer une évaluation WhatsApp'}
EMAILS = {'booking_customer': 'Réservation / commande', 'payment_received_customer': 'Paiement reçu', 'evaluation_request': 'Demande d’évaluation'}
NATIVE = [('lead_notification', 'Notification de nouveau lead'), ('sheets_creation', 'Création de la ligne Google Sheets'), ('tracking_lead', 'Conversion publicitaire Lead'),
          ('tracking_purchase', 'Conversion publicitaire Purchase'), ('email_booking', 'Emails de réservation / commande'), ('email_payment', 'Emails de paiement'),
          ('email_refund', 'Emails de remboursement'), ('email_hold', 'Email après expiration de réservation'), ('lifecycle_start', 'Passage automatique en cours'),
          ('lifecycle_end', 'Passage automatique en terminé'), ('evaluation', 'Ouverture automatique de l’évaluation'), ('email_evaluation', 'Email d’évaluation'),
          ('whatsapp_evaluation', 'Premier WhatsApp d’évaluation'), ('whatsapp_reminder', 'Dernier rappel WhatsApp')]
STATUSES = [('new', 'Non traités'), ('pending', 'En cours'), ('no_answer', 'Pas de réponse'), ('confirmed', 'Confirmés'), ('canceled', 'Annulé'),
            ('current_trip', 'Voyage en cours'), ('past_trip', 'Voyage terminé')]
PAYMENT = [('paid', 'Payé'), ('unpaid', 'En attente'), ('refunded', 'Remboursé'), ('pending_validation', 'Paiement à valider')]
COUNTS = {'group_trip': {'new': 42, 'pending': 18, 'no_answer': 7, 'confirmed': 63, 'canceled': 12, 'current_trip': 9, 'past_trip': 311},
          'activity': {'new': 6, 'confirmed': 14, 'past_trip': 58}, 'product': {'new': 3, 'delivered': 11}}
NOW = 1797256800  # 2026-12-14 10:00 UTC, fixed so the preview reads the same every time.
LEADS = {4101: {'type': 'group_trip', 'status': 'confirmed', 'payment_status': 'unpaid', 'evaluation_status': '', 'has_email': 'yes', 'has_phone': 'yes', 'blacklisted': 'no'},
         4102: {'type': 'group_trip', 'status': 'new', 'payment_status': 'unpaid', 'evaluation_status': '', 'has_email': 'no', 'has_phone': 'yes', 'blacklisted': 'no'},
         5203: {'type': 'activity', 'status': 'past_trip', 'payment_status': 'paid', 'evaluation_status': 'done', 'has_email': 'yes', 'has_phone': 'yes', 'blacklisted': 'no'}}


def _native(kind):
    keys = [key for key, _label in NATIVE]
    if kind != 'group_trip':
        keys.remove('email_hold')
    if kind not in EXPERIENCES:
        keys = [key for key in keys if key not in ('lifecycle_start', 'lifecycle_end', 'evaluation', 'email_evaluation', 'whatsapp_evaluation', 'whatsapp_reminder')]
    return keys


def defaults(kind):
    states = [(slug, label) for slug, label in STATUSES]
    if kind == 'activity':
        states[5], states[6] = ('current_trip', 'Activité en cours'), ('past_trip', 'Activité terminée')
    if kind == 'product':
        states.insert(2, ('delivered', 'Livrés'))
    return {'states': [{'slug': slug, 'label': label, 'enabled': True, 'show_in_filters': True, 'show_in_editor': slug not in ('current_trip', 'past_trip'),
                        'show_in_pipeline': True, 'order': index} for index, (slug, label) in enumerate(states)],
            'payment_states': [{'slug': slug, 'label': label, 'order': index} for index, (slug, label) in enumerate(PAYMENT)],
            'native': {key: True for key in _native(kind)}, 'workflows': []}


def _flow():
    return {'id': 'wf_relance_paiement', 'name': 'Relance du paiement', 'enabled': True, 'statuses': ['confirmed'], 'cancel_on_status_change': True, 'nodes': [
        {'id': 'start', 'kind': 'trigger', 'data': {'event': 'status_changed'}, 'next': {'next': 'wait'}, 'x': 40, 'y': 100},
        {'id': 'wait', 'kind': 'delay', 'data': {'minutes': 1440}, 'next': {'next': 'paid'}, 'x': 360, 'y': 100},
        {'id': 'paid', 'kind': 'condition', 'data': {'field': 'payment_status', 'operator': 'not_equals', 'value': 'paid'}, 'next': {'yes': 'note'}, 'x': 680, 'y': 100},
        {'id': 'note', 'kind': 'action', 'data': {'action': 'add_note', 'value': 'Relancer le client pour l’avance.'}, 'next': {}, 'x': 1000, 'y': 60}]}


def _runs():
    runs, statuses = [], ['completed', 'completed', 'waiting', 'completed', 'canceled', 'queued', 'needs_review', 'completed']
    for index in range(60):
        status = statuses[index % len(statuses)]
        created = NOW - (60 - index) * 5400
        trace = [{'message': 'Déclencheur : statut modifié (pending → confirmed).'}, {'message': 'Attente de 1 440 minutes.'}]
        if status == 'completed':
            trace += [{'message': 'Condition vérifiée : paiement différent de « Payé ».'}, {'message': 'Note commerciale ajoutée.'}]
        runs.append({'id': 900 + index, 'type': 'group_trip', 'lead_id': 4100 + index % 9, 'name': 'Relance du paiement', 'status': status,
                     'due_at': created + 86400 if status == 'waiting' else 0, 'created_at': created, 'actor': 0 if index % 4 else 3,
                     'event': EVENTS['status_changed'], 'trace': trace,
                     'message': 'Contact sans email : étape ignorée.' if status == 'needs_review' else ('Arrêté par un administrateur #3' if status == 'canceled' else '')})
    runs.append({'id': 1200, 'type': 'activity', 'lead_id': 5203, 'name': 'Merci après l’activité', 'status': 'completed', 'due_at': 0, 'created_at': NOW - 7200, 'actor': 0,
                 'event': EVENTS['evaluation_completed'], 'trace': [{'message': 'Note commerciale ajoutée.'}], 'message': ''})
    return runs


def seed(state):
    if 'lifecycles' in state:
        return
    stored = {}
    trip = defaults('group_trip')
    trip['native']['email_hold'] = False
    trip['workflows'] = [_flow()]
    draft = copy.deepcopy(trip)
    draft['states'][2]['label'] = 'Sans réponse'
    stored['group_trip'] = {'revision': 4, 'published_at': NOW - 3 * 86400, 'published_by': 3, 'published': trip, 'draft': draft}
    state['lifecycles'] = {'stored': stored, 'runs': _runs()}


def get(state, kind):
    row = state['lifecycles']['stored'].get(kind) or {}
    published = copy.deepcopy(row.get('published') or defaults(kind))
    draft = copy.deepcopy(row.get('draft') or published)
    return {'revision': row.get('revision', 0), 'published_at': row.get('published_at', 0), 'published_by': row.get('published_by', 0), 'published': published, 'draft': draft}


def payload(state, kind):
    kind = kind if kind in dict(TYPES) else 'group_trip'
    catalog = {'events': dict(EVENTS), 'conditions': dict(CONDITIONS), 'actions': dict(ACTIONS), 'emails': dict(EMAILS)}
    if kind not in EXPERIENCES:
        catalog['emails'].pop('evaluation_request')
        catalog['actions'].pop('send_whatsapp')
    labels = dict(NATIVE)
    return {'canEdit': True, 'staging': True, 'type': kind, 'types': [{'key': key, 'label': label} for key, label in TYPES], 'journey': get(state, kind),
            'catalog': catalog, 'native': [{'key': key, 'label': labels[key]} for key in _native(kind)], 'counts': dict(COUNTS.get(kind, {})),
            'links': {'emails': '/CRM/emails', 'whatsapp': '/CRM/whatsapp', 'evaluationForms': '/CRM/evaluation-forms?type=' + kind, 'finance': '/CRM/finance'}}


def _text(value, limit, error, empty=False):
    if not isinstance(value, str):
        raise error('Texte invalide.', 422)
    value = value.strip()
    if (not empty and not value) or len(value) > limit:
        raise error('Un texte est vide ou trop long.', 422)
    return value


def validate(kind, document, publish, error):
    base = defaults(kind)
    rows = document.get('states')
    if not isinstance(rows, list) or not 1 <= len(rows) <= 30:
        raise error('Conservez entre 1 et 30 statuts.', 422)
    known, seen, states, counts = {row['slug'] for row in base['states']}, set(), [], COUNTS.get(kind, {})
    for row in rows:
        slug = row.get('slug') if isinstance(row, dict) else None
        if not isinstance(slug, str) or slug in seen or (slug not in known and not re.fullmatch(r'custom_' + re.escape(kind) + r'_[a-z0-9_]{1,35}', slug)):
            raise error('Identifiant de statut invalide ou dupliqué.', 422)
        seen.add(slug)
        if publish and not row.get('enabled') and (slug == 'new' or counts.get(slug)):
            raise error('Un statut utilisé par des leads ne peut pas être désactivé : ' + slug, 422)
        states.append({'slug': slug, 'label': _text(row.get('label', ''), 100, error), 'enabled': bool(row.get('enabled')), 'show_in_filters': bool(row.get('show_in_filters')),
                       'show_in_editor': bool(row.get('show_in_editor')), 'show_in_pipeline': bool(row.get('show_in_pipeline')), 'order': int(row.get('order') or 0)})
    missing = known - seen
    if missing:
        raise error('Ce statut doit être conservé : ' + sorted(missing)[0], 422)
    payments = document.get('payment_states', base['payment_states'])
    if not isinstance(payments, list) or sorted(row.get('slug') for row in payments if isinstance(row, dict)) != sorted(slug for slug, _label in PAYMENT):
        raise error('Conservez les quatre états de l’avance.', 422)
    payments = sorted(({'slug': row['slug'], 'label': _text(row.get('label', ''), 100, error), 'order': int(row.get('order') or 0)} for row in payments), key=lambda row: row['order'])
    for index, row in enumerate(payments):
        row['order'] = index
    given = document.get('native') if isinstance(document.get('native'), dict) else {}
    native = {key: given.get(key, True) is not False for key in _native(kind)}
    enabled = {row['slug'] for row in states if row['enabled']}
    if publish and (native.get('lifecycle_start') or native.get('lifecycle_end')) and not {'confirmed', 'current_trip', 'past_trip'} <= enabled:
        raise error('Les transitions automatiques nécessitent les statuts confirmé, en cours et terminé.', 422)
    if any('#echec' in row['label'] for row in states):
        raise error('Opération indisponible. Rechargez puis réessayez.', 500)
    flows = document.get('workflows', [])
    if not isinstance(flows, list) or len(flows) > 20:
        raise error('Maximum 20 workflows par type.', 422)
    for flow in flows:
        _check_flow(flow, publish, error)
    clean = {'states': states, 'payment_states': payments, 'native': native, 'workflows': copy.deepcopy(flows)}
    if 'native_layout' in document:
        clean['native_layout'] = copy.deepcopy(document['native_layout'])
    return clean


def _check_flow(flow, publish, error):
    nodes = flow.get('nodes') if isinstance(flow, dict) else None
    if not isinstance(flow, dict) or not re.fullmatch(r'wf_[a-z0-9_]{1,48}', str(flow.get('id', ''))):
        raise error('Identifiant de workflow invalide ou dupliqué.', 422)
    if not isinstance(nodes, list) or not 1 <= len(nodes) <= 40:
        raise error('Chaque workflow doit contenir entre 1 et 40 étapes.', 422)
    by_id = {node.get('id'): node for node in nodes if isinstance(node, dict)}
    triggers = [node['id'] for node in by_id.values() if node.get('kind') == 'trigger']
    if len(triggers) != 1:
        raise error('Chaque workflow doit avoir exactement un déclencheur.', 422)
    for node in by_id.values():
        if node.get('kind') == 'delay' and not 1 <= int(node.get('data', {}).get('minutes') or 0) <= 43200:
            raise error('Durée ou ordre hors limites.', 422)
        if node.get('kind') == 'action' and node.get('data', {}).get('action') == 'add_note':
            _text(node['data'].get('value', ''), 2000, error)

    def visit(node_id, active, seen):
        if node_id not in by_id:
            raise error('Une connexion vise une étape absente.', 422)
        if node_id in active:
            raise error('Les boucles ne sont pas autorisées dans un workflow.', 422)
        if node_id in seen:
            return
        active.add(node_id)
        for target in (by_id[node_id].get('next') or {}).values():
            if target == triggers[0]:
                raise error('Le déclencheur ne peut pas recevoir de connexion.', 422)
            visit(target, active, seen)
        active.discard(node_id)
        seen.add(node_id)
    for node_id in by_id:
        visit(node_id, set(), set())
    reached = set()
    visit(triggers[0], set(), reached)
    if publish and flow.get('enabled'):
        if len(reached) != len(by_id):
            raise error('Reliez toutes les étapes au déclencheur avant de publier.', 422)
        if not any(node.get('kind') == 'action' for node in by_id.values()):
            raise error('Ajoutez au moins une action.', 422)


def _label(node):
    data = node.get('data') or {}
    if node['kind'] == 'trigger':
        return EVENTS.get(data.get('event'), '')
    if node['kind'] == 'condition':
        return CONDITIONS.get(data.get('field'), '') + ' ' + ('=' if data.get('operator') == 'equals' else '≠') + ' ' + str(data.get('value', ''))
    if node['kind'] == 'delay':
        return 'Attendre ' + str(data.get('minutes')) + ' min'
    return ACTIONS.get(data.get('action'), '') + ' · ' + str(data.get('value', ''))


def simulate(flow, lead_id):
    """WorkflowEngine::simulate: walks the workflow from its trigger on the lead's current values, without effect."""
    context = dict(LEADS[lead_id])
    nodes = {node['id']: node for node in flow['nodes']}
    if flow.get('statuses') and context['status'] not in flow['statuses']:
        return {'eligible': False, 'trace': [], 'message': 'Le statut actuel ne permet pas le démarrage.'}
    entry, trace, minutes = next(node['id'] for node in flow['nodes'] if node['kind'] == 'trigger'), [], 0
    for _step in range(40):
        if not entry:
            break
        node, port = nodes[entry], 'next'
        data, message = node.get('data') or {}, _label(node)
        if node['kind'] == 'condition':
            matched = (str(context.get(data.get('field'), '')) == str(data.get('value', ''))) == (data.get('operator') == 'equals')
            port = 'yes' if matched else 'no'
            message += ' → ' + ('Oui' if matched else 'Non')
        if node['kind'] == 'delay':
            minutes += int(data.get('minutes') or 0)
        if node['kind'] == 'action':
            action, blocked = data.get('action'), ''
            if action in ('send_email', 'send_whatsapp') and context['blacklisted'] == 'yes':
                blocked = 'Contact blacklisté'
            elif action == 'send_email' and context['has_email'] != 'yes':
                blocked = 'Email manquant'
            elif action == 'send_whatsapp' and context['has_phone'] != 'yes':
                blocked = 'Téléphone manquant'
            elif (action in ('open_evaluation', 'send_whatsapp') or (action == 'send_email' and data.get('value') == 'evaluation_request')) and context['evaluation_status'] == 'done':
                blocked = 'Évaluation déjà remplie'
            if blocked:
                message += ' · ignoré : ' + blocked
            elif action == 'set_status':
                context['status'] = data.get('value')
            elif action == 'open_evaluation':
                context['evaluation_status'] = 'pending'
        trace.append({'node': entry, 'message': message, 'minutes': minutes})
        entry = (node.get('next') or {}).get(port, '')
    return {'eligible': True, 'trace': trace, 'message': 'Simulation uniquement. Aucun envoi ni modification. Les conditions seront revérifiées au moment de chaque étape.'}


def journey(handler, params, state, error):
    operation = params.get('operation', '')
    kind = params.get('type', '')
    if kind not in dict(TYPES):
        raise error('Type de lead invalide.', 422)
    store = state['lifecycles']
    if operation == 'save':
        if handler.command != 'POST':
            raise error('Opération inconnue.', 422)
        try:
            document = json.loads(params.get('document') or '')
        except ValueError:
            raise error('Document invalide.', 422)
        if not isinstance(document, dict):
            raise error('Document invalide.', 422)
        old = get(state, kind)
        if str(old['revision']) != str(params.get('revision', '')):
            raise error('Une autre personne a modifié ce parcours. Rechargez la page.', 409)
        publish = params.get('publish') == '1'
        clean = validate(kind, document, publish, error)
        row = store['stored'].get(kind) or {}
        row = {'revision': old['revision'] + 1, 'draft': clean, 'published': row.get('published'), 'published_at': old['published_at'], 'published_by': old['published_by']}
        if publish:
            row.update(published=copy.deepcopy(clean), published_at=int(time.time()), published_by=3)
        store['stored'][kind] = row
        handler.send_json({'journey': get(state, kind)})
        return
    if operation == 'simulate':
        try:
            document = json.loads(params.get('document') or '')
        except ValueError:
            raise error('Document invalide.', 422)
        if not isinstance(document, dict):
            raise error('Document invalide.', 422)
        clean = validate(kind, document, True, error)
        lead = int(params.get('lead_id') or 0) if str(params.get('lead_id') or '').isdigit() else 0
        if LEADS.get(lead, {}).get('type') != kind:
            raise error('Choisissez un lead de ce type.', 422)
        flow = next((flow for flow in clean['workflows'] if flow.get('id') == params.get('workflow_id')), None)
        if not flow:
            raise error('Workflow introuvable.', 422)
        handler.send_json(simulate(flow, lead))
        return
    if operation == 'history':
        lead, before = str(params.get('lead_id') or ''), int(params.get('before') or 0)
        runs = [run for run in store['runs'] if run['type'] == kind and (not lead or str(run['lead_id']) == lead) and (not before or run['id'] < before)]
        runs = sorted(runs, key=lambda run: run['id'], reverse=True)[:50]
        handler.send_json({'runs': [{key: value for key, value in run.items() if key != 'type'} for run in copy.deepcopy(runs)]})
        return
    if operation == 'cancel':
        if handler.command != 'POST':
            raise error('Opération inconnue.', 422)
        run = next((run for run in store['runs'] if str(run['id']) == str(params.get('run_id')) and run['type'] == kind), None)
        if not run or run['status'] not in ('queued', 'waiting'):
            raise error('Cette exécution ne peut plus être arrêtée.', 422)
        run.update(status='canceled', message='Arrêté par un administrateur #3')
        handler.send_json({'message': 'Exécution arrêtée. Les actions déjà effectuées sont conservées.'})
        return
    raise error('Opération inconnue.', 422)


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_lifecycles', 'triplan_journey'):
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_next_lifecycles':
        if (params.get('operation') or 'read') != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(payload(state, params.get('type', '')))
        return True
    journey(handler, params, state, error)
    return True
