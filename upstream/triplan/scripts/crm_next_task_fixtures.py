"""Synthetic background tasks and task notifications for the local CRM Next preview (#624).

Shapes follow TaskCenter::present() and TaskModule::inboxAjax(); nothing here reaches WordPress.
In-memory only: a retry or « marquer comme lue » lasts until the preview restarts.
"""
from copy import deepcopy
from datetime import datetime, timezone
import json
import re
import time

ACTIVE = {'queued', 'running', 'retrying'}


def t(text, values=None, context=''):
    """CrmNextLocale::t(): the preview swaps in the served language (#1047); alone, the French source text."""
    return text


def task(identifier, category, status, title, ids, done, **extra):
    now = int(time.time())
    row = {'id': identifier, 'category': category, 'status': status, 'title': title,
           'created_at': now - identifier * 600, 'updated_at': now - identifier * 60,
           'total': max(1, len(ids)), 'completed': done, 'lead_ids': ids, 'failed_ids': [], 'errors': {},
           'previous_errors': {}, 'parameters': {}, 'provider_status': '', 'next_run': 0, 'attempts': 0,
           'delivery_attempts': 0, 'can_retry': False, 'retry_version': 0, 'retry_reason': ''}
    row.update(extra)
    return row


def tasks():
    return [
        task(1, 'sheets', 'running', 'Actualisation des lignes', [5101, 5102, 5103, 5104], 2, parameters={'batch': '2/4'}),
        task(2, 'whatsapp', 'failed', 'Envoi de message', [5201, 5202], 1, failed_ids=[5202],
             errors={'5202': 'Numéro WhatsApp invalide (test local).'}, parameters={'template': 'rappel_depart', 'language': 'fr'},
             provider_status='failed', can_retry=True),
        task(3, 'email', 'completed', 'Envoi de message', [5301], 1, provider_status='delivered'),
        task(4, 'crm', 'queued', 'Mise à la corbeille', [5401, 5402, 5403], 0),
    ]


def notifications():
    now = int(time.time())
    return [{'id': index, 'message': message, 'created_at': now - index * 900, 'url': '/CRM/tasks?task_id=' + str(index)}
            for index, message in enumerate(['Nouvelle tâche : rappeler la famille Test (test local)',
                                             'Tâche mise à jour : préparer le rooming de l’édition Test',
                                             'Nouvelle tâche : vérifier le paiement N° 9001 (test local)'], start=1)]


def handle_tasks(params, stores):
    store = stores.setdefault('TASK_STORE', {'tasks': tasks(), 'notifications': notifications()})
    error = stores['PreviewError']
    action = params.get('action')
    if action == 'get_crm_user_tasks':
        tab = 'history' if params.get('tab') == 'history' else 'current'
        category = params.get('category') or ''
        rows = [row for row in store['tasks'] if (row['status'] in ACTIVE) == (tab == 'current') and (not category or row['category'] == category)]
        try:
            visible = {int(value) for value in json.loads(params.get('visible_ids') or '[]')}
        except (ValueError, TypeError):
            visible = set()
        counts = {'current': sum(row['status'] in ACTIVE for row in store['tasks']),
                  'history': sum(row['status'] not in ACTIVE for row in store['tasks'])}
        return {'tasks': deepcopy(sorted(rows, key=lambda row: -row['id'])), 'counts': counts,
                'updates': deepcopy([row for row in store['tasks'] if row['id'] in visible]), 'next_cursor': None}
    if action == 'retry_crm_user_task':
        row = next((row for row in store['tasks'] if str(row['id']) == params.get('task_id')), None)
        if not row or not row['can_retry'] or str(row['retry_version']) != params.get('version'):
            raise error('Cette relance a déjà été enregistrée. Actualisez le suivi.', 409)
        row.update(status='retrying', can_retry=False, attempts=row['attempts'] + 1, retry_version=row['attempts'] + 1,
                   previous_errors=row['errors'], errors={})
        return {'task': deepcopy(row)}
    if action == 'triplan_assignment_inbox':
        if params.get('operation') == 'read':
            store['notifications'] = [row for row in store['notifications'] if str(row['id']) != params.get('id')]
        return {'rows': deepcopy(store['notifications']), 'has_more': False, 'before': store['notifications'][-1]['id'] if store['notifications'] else 0}
    raise error('Test local : action de tâche inconnue.', 400)


# Team tasks (#655): the classic triplan_assignments contract (TaskModule::ajax), synthetic « Test — » records only.
USER = 999999
STATUSES = {'new': 'Nouvelle', 'in_progress': 'En cours', 'blocked': 'Bloquée', 'needs_review': 'À valider', 'canceled': 'Annulée', 'completed': 'Terminée'}
PRIORITIES = {'low': 'Basse', 'normal': 'Normale', 'high': 'Haute', 'urgent': 'Urgente'}
TERMINAL = {'completed', 'canceled'}
ALLOWED = {'new': ['in_progress', 'blocked', 'canceled'], 'in_progress': ['blocked', 'needs_review', 'completed', 'canceled'],
           'blocked': ['in_progress', 'canceled'], 'needs_review': ['in_progress', 'completed', 'canceled'],
           'completed': ['in_progress'], 'canceled': ['in_progress']}
RELATION_TYPES = {'lead': 'Lead', 'edition': 'Édition', 'destination': 'Destination', 'contact': 'Contact', 'activite': 'Activité',
                  'prestataire': 'Prestataire', 'product': 'Produit', 'page': 'Page WordPress', 'crm_page': 'Page CRM',
                  'website_page': 'Page du site', 'website': 'Site web'}
MEMBERS = [{'id': USER, 'name': 'Test Agent', 'roles': ['Agent'], 'can_validate_capacity': False},
           {'id': 8001, 'name': 'Test — Responsable', 'roles': ['Administrateur'], 'can_validate_capacity': True},
           {'id': 8002, 'name': 'Test — Organisatrice', 'roles': ['Organisateur'], 'can_validate_capacity': True}]
FIELD_KINDS = {'text': 'Texte court', 'textarea': 'Texte long', 'number': 'Nombre', 'select': 'Choix unique', 'multiselect': 'Choix multiples',
               'checkbox': 'Case à cocher', 'date': 'Date', 'object': 'Objet lié', 'repeater': 'Groupe répétable'}
TYPE_ICONS = {'fa-list-check': 'Liste', 'fa-users': 'Équipe', 'fa-code': 'Code', 'fa-bug': 'Bug', 'fa-bullhorn': 'Communication', 'fa-calendar': 'Calendrier',
              'fa-phone': 'Appel', 'fa-map-location-dot': 'Destination', 'fa-clipboard-check': 'Contrôle', 'fa-file-lines': 'Document', 'fa-lightbulb': 'Idée',
              'fa-flag': 'Objectif', 'fa-gear': 'Configuration', 'fa-star': 'Étoile', 'fa-briefcase': 'Mission', 'fa-globe': 'Site web'}
BASE = {'version': 1, 'active': True, 'allow_objects': True, 'object_types': [], 'fields': [], 'title_rule': {'enabled': False, 'template': ''}, 'automation': {'kind': 'standard'}}
CAPACITY = dict(BASE, id='capacity_increase', title='Augmenter la capacité', icon='fa-users', color='#2563eb', object_types=['edition'],
                fields=[{'id': 'editions', 'label': 'Éditions concernées', 'kind': 'repeater', 'required': True, 'fields': [
                    {'id': 'edition', 'label': 'Édition à venir', 'kind': 'object', 'required': True, 'object_type': 'edition', 'upcoming': True},
                    {'id': 'capacity', 'label': 'Capacité totale souhaitée', 'kind': 'number', 'required': True, 'min': 1, 'max': 100000, 'integer': True}]}],
                automation={'kind': 'capacity_increase', 'repeater': 'editions', 'edition': 'edition', 'capacity': 'capacity'})
QUALITY = dict(BASE, id='quality_check', title='Contrôle qualité', icon='fa-clipboard-check', color='#0f766e', object_types=['edition', 'prestataire'], version=2,
               title_rule={'enabled': True, 'template': '{{type}} · {{field:scope}}'},
               fields=[{'id': 'scope', 'label': 'Périmètre', 'kind': 'select', 'required': True, 'options': [{'value': 'trip', 'label': 'Voyage'}, {'value': 'provider', 'label': 'Prestataire'}]},
                       {'id': 'provider', 'label': 'Prestataire contrôlé', 'kind': 'object', 'object_type': 'prestataire', 'visible_when': {'field': 'scope', 'value': 'provider'}},
                       {'id': 'notes', 'label': 'Points à vérifier', 'kind': 'textarea'},
                       {'id': 'checks', 'label': 'Contrôles', 'kind': 'repeater', 'fields': [{'id': 'point', 'label': 'Point', 'kind': 'text'}, {'id': 'done', 'label': 'Vérifié', 'kind': 'checkbox'}]}])
TYPES = {'general': dict(BASE, id='general', title='Tâche générale', icon='fa-list-check', color='#64748b'), 'capacity_increase': CAPACITY,
         'development': dict(BASE, id='development', title='Modification CRM / site', icon='fa-code', color='#7c3aed', object_types=['crm_page', 'website_page'], fields=[
             {'id': 'kind', 'label': 'Type de demande', 'kind': 'select', 'required': True, 'options': [{'value': 'bug', 'label': 'Bug'}, {'value': 'change', 'label': 'Changement'}]},
             {'id': 'context', 'label': 'Contexte', 'kind': 'select', 'required': True, 'options': [{'value': 'crm', 'label': 'CRM'}, {'value': 'website', 'label': 'Site web'}]},
             {'id': 'crm_pages', 'label': 'Pages concernées', 'kind': 'object', 'required': True, 'multiple': True, 'object_type': 'crm_page', 'visible_when': {'field': 'context', 'value': 'crm'}},
             {'id': 'website_pages', 'label': 'Pages concernées', 'kind': 'object', 'required': True, 'multiple': True, 'object_type': 'website_page', 'visible_when': {'field': 'context', 'value': 'website'}}]),
         'quality_check': QUALITY,
         # An archived custom type: kept in the catalogue, no longer offered at creation.
         'custom_0a1b2c3d4e5f': dict(BASE, id='custom_0a1b2c3d4e5f', title='Test — Ancien suivi', icon='fa-phone', color='#b45309', active=False, version=3, allow_objects=False,
                                     fields=[{'id': 'calls', 'label': 'Appels passés', 'kind': 'number', 'min': 0, 'max': 20, 'integer': True, 'help': 'Nombre d’appels à ce jour.'},
                                             {'id': 'channels', 'label': 'Canaux', 'kind': 'multiselect', 'options': [{'value': 'phone', 'label': 'Téléphone'}, {'value': 'mail', 'label': 'Email'}]},
                                             {'id': 'due', 'label': 'Date de relance', 'kind': 'date'}])}
PAGES = [{'key': 'organisation.editions', 'label': 'Éditions', 'url': '/CRM/editions'}, {'key': 'crm.leads', 'label': 'Leads', 'url': '/CRM/leads'}]
# Picker catalogue (TaskCatalogue::lookup) of fictitious records; labels arrive decoded, as html_entity_decode() leaves them.
CATALOGUE = {'lead': [(1001, 'Lead Test N° 1001'), (1002, 'Lead Test N° 1002'), (1003, 'Lead Test N° 1003')],
             'contact': [(2001, 'Contact Test'), (2002, 'Contact Test Deux')],
             'edition': [(3001, 'Test — Atlas'), (3002, 'Test — Côte Atlantique'), (3003, 'Test — Désert & Oasis')],
             'destination': [(4001, 'Test — Marrakech')], 'activite': [(5001, 'Test — Quad')], 'product': [(6001, 'Test — Sac de voyage')],
             'prestataire': [(8101, 'Test — Transport Atlas'), (8102, 'Test — Riad Test')]}
CAPACITIES = {3001: 24, 3002: 17, 3003: 20}
RESOLVED = {'applied', 'unavailable', 'canceled'}
# TaskTypes::workflows() (hook tasks.workflows): the application's automated task types. Triplan's preview sets
# ['capacity_increase']; without it the capacity type, its tasks and its roles setting are absent, as on a server.
WORKFLOWS = []
# CrmRoles::manageable(): the roles an administrator can allow to ask for capacity (option triplan_task_capacity_creators).
ROLES = {'administrator': 'Administrateur', 'organisateur': 'Organisateur', 'commercial': 'Commercial', 'content_creator': 'Créateur de contenu'}
REASONED = {'blocked', 'canceled', 'completed'}
ITEM_LABELS = {'confirm_item': 'Appels consignés', 'apply_item': 'Capacité appliquée', 'close_item': 'Capacité indisponible'}
URLS = {'lead': '/CRM/lead?lead_id=', 'contact': '/CRM/contacts?contact_id=', 'edition': '/CRM/edition?edition_id=', 'destination': '/CRM/destinations?destination_id=',
        'activite': '/CRM/activities?activity_id=', 'prestataire': '/CRM/prestataires?provider_id='}
WEBSITE_PAGES = [('https://triplan.test/', 'Accueil', 'Pages principales'), ('https://triplan.test/destinations/', 'Destinations', 'Pages principales'),
                 ('https://triplan.test/conditions-generales/', 'Conditions générales', 'Informations pratiques')]


class Refused(Exception):
    """A refusal of the service: nothing was saved."""
    def __init__(self, message, status=422):
        super().__init__(message)
        self.status = status


def link(kind, key, label, url=''):
    return {'type': kind, 'key': str(key), 'label': label, 'url': url}


def assignment(identifier, title, kind='general', status='new', priority='normal', due=0, **extra):
    now = int(time.time())
    row = {'id': identifier, 'title': title, 'type': kind, 'status': status, 'priority': priority, 'due_at': now + due * 86400 if due else 0,
           'created_at': now - identifier % 100 * 7200, 'updated_at': now - identifier % 100 * 900, 'owner_id': 8001, 'creator_id': 8001,
           'reviewer_id': 0, 'assignee_ids': [USER], 'watcher_ids': [], 'instructions': '', 'relations': [], 'items': [], 'status_reason': '',
           'outcome': '', 'version': 1, 'workflow_version': 1}
    row.update(extra)
    if kind in {'capacity_increase', 'quality_check'}:
        row.setdefault('type_definition', deepcopy(TYPES[kind]))
        row.setdefault('custom_values', {})
        row.setdefault('extra_relations', [])
    return row


def assignments():
    edition = '/CRM/edition?edition_id='
    now = int(time.time())
    rows = [
        assignment(9101, 'Test — Rappeler la famille Test', priority='high', due=-2, status='in_progress',
                   instructions='<p>Confirmer les horaires de départ et <strong>envoyer le récapitulatif</strong>.</p><ul><li>Point de rendez-vous</li><li>Liste des bagages</li></ul>',
                   relations=[link('lead', 1001, 'Lead Test N° 1001', '/CRM/lead?lead_id=1001'), link('contact', 2001, 'Contact Test', '/CRM/contacts?contact_id=2001')]),
        assignment(9102, 'Test — Augmenter la capacité de deux éditions', 'capacity_increase', 'in_progress', due=5, assignee_ids=[8002], watcher_ids=[USER],
                   relations=[link('edition', 3001, 'Test — Atlas', edition + '3001'), link('edition', 3002, 'Test — Côte Atlantique', edition + '3002')],
                   custom_values={'editions': [{'edition': {'type': 'edition', 'key': '3001'}, 'capacity': 30}, {'edition': {'type': 'edition', 'key': '3002'}, 'capacity': 24}]},
                   items=[{'edition_id': 3001, 'capacity_at_request': 24, 'requested_capacity': 30, 'status': 'ready', 'confirmed_capacity': 30, 'applied_capacity': 0, 'reason': '',
                           'confirmations': [{'provider_id': 8101, 'contact': 'Accueil Test', 'capacity': 30, 'called_at': now - 3600, 'note': 'Car de 30 places disponible.'}]},
                          {'edition_id': 3002, 'capacity_at_request': 17, 'requested_capacity': 24, 'status': 'pending', 'confirmed_capacity': 0, 'applied_capacity': 0, 'reason': '', 'confirmations': []}]),
        assignment(9103, 'Test — Corriger l’affichage du calendrier', 'development', 'needs_review', 'urgent', due=1, reviewer_id=USER, assignee_ids=[8002],
                   development={'kind': 'bug', 'context': 'crm'}, instructions='<p>Le mois suivant ne s’affiche pas (test local).</p>',
                   relations=[link('crm_page', 'organisation.editions', 'Éditions', '/CRM/editions')]),
        assignment(9104, 'Test — Contrôle qualité du transport', 'quality_check', 'blocked', 'urgent', due=-1, owner_id=8002, assignee_ids=[8002], watcher_ids=[USER],
                   status_reason='En attente du retour du prestataire.',
                   relations=[link('edition', 3001, 'Test — Atlas', edition + '3001'), link('prestataire', 8101, 'Test — Transport Atlas', '/CRM/prestataires?provider_id=8101')],
                   creator_id=USER, extra_relations=[{'type': 'edition', 'key': '3001', 'label': 'Test — Atlas'}],
                   custom_values={'scope': 'provider', 'provider': {'type': 'prestataire', 'key': '8101'}, 'notes': 'Ceintures\nClimatisation',
                                  'checks': [{'point': 'Assurance', 'done': True}, {'point': 'Contrôle technique', 'done': False}]}),
        assignment(9105, 'Test — Préparer le rooming', status='completed', priority='low', status_reason='Rooming envoyé à l’hôtel.'),
        assignment(9106, 'Test — Tâche d’une autre équipe', status='canceled', assignee_ids=[8002], status_reason='Doublon.'),
        # Tasks the account requested: the record can be edited (#655 part 2).
        assignment(9107, 'Test — Préparer la réunion d’équipe', priority='normal', due=3, creator_id=USER, owner_id=USER, assignee_ids=[USER, 8002], watcher_ids=[8001],
                   reviewer_id=8001, instructions='<p>Préparer l’ordre du jour et <em>réserver la salle</em>.</p>',
                   relations=[link('lead', 1002, 'Lead Test N° 1002', '/CRM/lead?lead_id=1002'), link('crm_page', 'crm.leads', 'Leads', '/CRM/leads')]),
        assignment(9108, 'Test — Ouvrir des places sur l’édition Atlas', 'capacity_increase', due=6, creator_id=USER, assignee_ids=[8001],
                   relations=[link('edition', 3001, 'Test — Atlas', edition + '3001')],
                   custom_values={'editions': [{'edition': {'key': '3001', 'label': 'Test — Atlas'}, 'capacity': 30}]},
                   items=[{'edition_id': 3001, 'capacity_at_request': 24, 'requested_capacity': 30, 'status': 'pending', 'confirmed_capacity': 0, 'applied_capacity': 0, 'reason': '', 'confirmations': []}]),
        # An older capacity task without a type form: the account requested it and works on it as an organiser (#655 part 3).
        legacy(assignment(9109, 'Test — Renforcer les départs de printemps', 'capacity_increase', 'in_progress', due=4, creator_id=USER, assignee_ids=[USER, 8001],
                          relations=[link('edition', 3001, 'Test — Atlas', edition + '3001'), link('edition', 3002, 'Test — Côte Atlantique', edition + '3002')],
                          items=[{'edition_id': 3001, 'capacity_at_request': 24, 'requested_capacity': 28, 'status': 'ready', 'confirmed_capacity': 28, 'applied_capacity': 0,
                                  'reason': '', 'edition_version': version(24),
                                  'confirmations': [{'provider_id': 8101, 'contact': 'Accueil Test', 'capacity': 28, 'called_at': now - 7200, 'note': 'Deux minibus de 14 places.'}]},
                                 {'edition_id': 3002, 'capacity_at_request': 17, 'requested_capacity': 22, 'status': 'pending', 'confirmed_capacity': 0, 'applied_capacity': 0,
                                  'reason': '', 'confirmations': []}])),
    ]
    rows += [assignment(9110 + index, f'Test — Tâche courante n° {index + 1}', status=['new', 'in_progress', 'blocked'][index % 3],
                        priority=['low', 'normal', 'high'][index % 3], due=index - 3 if index % 4 else 0,
                        status_reason='Attente d’une réponse.' if index % 3 == 2 else '') for index in range(24)]
    return {row['id']: row for row in rows}


def legacy(task):
    """A task created before task types: no form, its editions are listed directly."""
    for key in ('type_definition', 'custom_values', 'extra_relations'):
        task.pop(key, None)
    return task


def version(capacity):
    """CapacityWorkflow::edition() hashes the edition's snapshot; the preview's only changing field is its capacity."""
    return 'test-' + str(capacity)


def labelled(fields, values, links):
    keyed = {link['type'] + ':' + link['key']: link for link in links}
    values = deepcopy(values)
    for field in fields:
        if field['id'] not in values:
            continue
        if field['kind'] == 'repeater':
            values[field['id']] = [labelled(field['fields'], row, links) for row in values[field['id']]]
        if field['kind'] == 'object':
            rows = values[field['id']] if field.get('multiple') else [values[field['id']]]
            for row in rows:
                row['label'] = keyed.get(field['object_type'] + ':' + str(row['key']), {}).get('label', 'Objet inaccessible')
    return values


def present(task, detail=True):
    """TaskService::present() for the fictitious account."""
    task = deepcopy(task)
    names = {row['id']: row['name'] for row in MEMBERS}
    task['workflow'] = task.get('type_definition', {}).get('automation', {}).get('kind') or ('capacity_increase' if task['type'] == 'capacity_increase' else 'standard')
    task['assignees'] = [{'id': value, 'name': names.get(value, 'Ancien membre')} for value in task['assignee_ids']]
    task['overdue'] = bool(task['due_at']) and task['due_at'] < time.time() and task['status'] not in TERMINAL
    task['permissions'] = {'manage': USER in {task['owner_id'], task['creator_id']}, 'work': USER in task['assignee_ids'], 'review': task['reviewer_id'] == USER, 'validate': validator(task)}
    task['progress'] = {'resolved': sum(item['status'] in {'applied', 'unavailable', 'canceled'} for item in task['items']), 'total': len(task['items'])}
    if not detail:
        return {key: task[key] for key in ('id', 'title', 'type', 'status', 'priority', 'due_at', 'updated_at', 'assignees', 'owner_id', 'creator_id', 'reviewer_id', 'overdue', 'outcome', 'progress', 'version')}
    if 'type_definition' in task:
        task['custom_values'] = labelled(task['type_definition']['fields'], task['custom_values'], task['relations'])
    labels = {str(key): label for key, label in CATALOGUE['edition']} | {link['key']: link['label'] for link in task['relations'] if link['type'] == 'edition'}
    for item in task['items']:
        item['label'] = labels.get(str(item['edition_id']), 'Édition Test')
    return task


def validator(task):
    """CapacityWorkflow::validator(): the preview account acts as an organiser with edition access on the tasks it is assigned."""
    return USER in task['assignee_ids']


def edition_context(capacities, identifier):
    """CapacityWorkflow::edition(): an upcoming edition's capacity and version."""
    identifier = int(identifier or 0)
    if identifier not in capacities:
        raise Refused('Édition inaccessible.', 403)
    return {'id': identifier, 'label': dict(CATALOGUE['edition'])[identifier], 'capacity': capacities[identifier], 'version': version(capacities[identifier])}


def confirmations(rows):
    """CapacityWorkflow::confirmations(): 1 to 20 calls, each to an accessible provider, dated in the past."""
    if not isinstance(rows, list) or not rows or len(rows) > 20:
        raise Refused('Renseignez entre 1 et 20 confirmations de prestataires.')
    result, providers = [], dict(CATALOGUE['prestataire'])
    for row in rows:
        provider = int(row.get('provider_id') or 0)
        if provider not in providers:
            raise Refused('Prestataire inaccessible.', 403)
        contact, note = str(row.get('contact') or '').strip()[:180], str(row.get('note') or '').strip()[:2000]
        if not contact or not note:
            raise Refused('Indiquez le contact appelé et les conditions confirmées.')
        try:
            called = int(datetime.strptime(str(row.get('called_at') or ''), '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc).timestamp())
        except ValueError:
            called = 0
        if not called or called > time.time() + 60:
            raise Refused('Indiquez la date réelle de l’appel.')
        result.append({'provider_id': provider, 'contact': contact, 'capacity': int(row.get('capacity') or 0), 'called_at': called, 'note': note})
    return result


def item_action(task, operation, payload, capacities):
    """TaskService::mutate() for one edition request: returns the event's payload."""
    if workflow(task) != 'capacity_increase' or not validator(task):
        raise Refused('Seul un organisateur assigné ou un administrateur peut traiter cette demande.', 403)
    if task['status'] not in {'new', 'in_progress', 'blocked'}:
        raise Refused('La tâche est clôturée.', 409)
    edition = int(payload.get('edition_id') or 0)
    item = next((row for row in task['items'] if row['edition_id'] == edition), None)
    if not item:
        raise Refused('Édition absente de cette tâche.')
    if item['status'] in RESOLVED:
        raise Refused('Cette demande est déjà clôturée.', 409)
    event = {'edition_id': edition}
    if operation == 'close_item':
        reason = str(payload.get('reason') or '').strip()
        if not reason:
            raise Refused('Précisez pourquoi la capacité ne peut pas être augmentée.')
        item.update(reason=reason, status='unavailable')
        event['reason'] = reason
    else:
        context = edition_context(capacities, edition)
        if operation == 'confirm_item':
            if payload.get('attested') is not True:
                raise Refused('Confirmez que les prestataires permettent cette capacité totale.')
            if payload.get('edition_version') != context['version']:
                raise Refused('L’édition a changé. Actualisez son contexte avant de confirmer.', 409)
            confirmed = int(payload.get('confirmed_capacity') or 0)
            if confirmed <= context['capacity']:
                raise Refused('La capacité confirmée doit dépasser la capacité actuelle.')
            item.update(confirmations=confirmations(payload.get('confirmations')), confirmed_capacity=confirmed, edition_version=context['version'], status='ready')
            event['confirmed_capacity'] = confirmed
        else:
            if item['status'] != 'ready' or not item['confirmations']:
                raise Refused('Enregistrez les confirmations des prestataires avant de valider.')
            if item.get('edition_version') != context['version']:
                raise Refused('L’édition a changé depuis les appels. Vérifiez et enregistrez de nouveau les confirmations.', 409)
            if item['confirmed_capacity'] <= context['capacity']:
                raise Refused('La capacité actuelle ne permet plus cette augmentation.', 409)
            capacities[edition] = item['confirmed_capacity']
            item.update(status='applied', applied_capacity=item['confirmed_capacity'])
            event.update(before=context['capacity'], after=item['confirmed_capacity'])
    if all(row['status'] in RESOLVED for row in task['items']):
        applied = [row for row in task['items'] if row['status'] == 'applied']
        fulfilled = len(applied) == len(task['items']) and all(row['applied_capacity'] >= row['requested_capacity'] for row in applied)
        task.update(status='completed', outcome='fulfilled' if fulfilled else 'partial' if applied else 'unavailable', status_reason='Toutes les demandes d’édition ont été traitées.')
    else:
        task['status'] = 'in_progress'
    task.update(version=task['version'] + 1, updated_at=int(time.time()))
    return event


def member(task):
    return USER in {task['owner_id'], task['creator_id'], task['reviewer_id'], *task['assignee_ids'], *task['watcher_ids']}


def transition(task, status, reason):
    """TaskPolicy::transition() for the fictitious account: returns (message, status) when refused."""
    source, manager, reviewer = task['status'], USER in {task['owner_id'], task['creator_id']}, task['reviewer_id'] == USER
    capacity = task.get('type_definition', {}).get('automation', {}).get('kind') == 'capacity_increase' or task['type'] == 'capacity_increase'
    if status not in STATUSES:
        return 'Statut inconnu.', 422
    if status == source:
        return 'Choisissez un autre statut.', 409
    if status not in ALLOWED[source]:
        return 'Cette transition n’est pas disponible.', 409
    if not manager and USER not in task['assignee_ids'] and not (reviewer and source == 'needs_review' and status in {'completed', 'in_progress'}):
        return 'Vous ne pouvez pas modifier ce statut.', 403
    if (status == 'canceled' or source in TERMINAL) and not manager:
        return 'Seul le responsable ou le demandeur peut clôturer ou rouvrir la tâche.', 403
    if (status in {'blocked', 'canceled'} or source in TERMINAL or (source, status) == ('needs_review', 'in_progress')) and not reason.strip():
        return 'Précisez la raison.', 422
    if status == 'needs_review' and (not task['reviewer_id'] or capacity):
        return 'Cette tâche ne prévoit pas de validation par un relecteur.', 422
    if status == 'completed':
        if capacity and any(item['status'] not in {'applied', 'unavailable', 'canceled'} for item in task['items']):
            return 'Traitez chaque édition avant de terminer la tâche.', 409
        if not capacity and task['reviewer_id'] and (source != 'needs_review' or not reviewer):
            return 'Le relecteur désigné doit valider le travail soumis.', 403
        if not reason.strip():
            return 'Décrivez le résultat obtenu.', 422
    task.update(status=status, status_reason=reason.strip(), version=task['version'] + 1, updated_at=int(time.time()))
    return None


def workflow(task):
    return task.get('type_definition', {}).get('automation', {}).get('kind') or ('capacity_increase' if task['type'] == 'capacity_increase' else 'standard')


def object_types(definition):
    return (definition.get('object_types') or list(RELATION_TYPES)) if definition.get('allow_objects') else []


def lookup(payload, capacities=CAPACITIES):
    """TaskCatalogue::lookup(): 30 rows a page, by title or by ID."""
    kind, search, page = str(payload.get('type') or ''), str(payload.get('search') or '').strip().casefold(), max(1, int(payload.get('page') or 1))
    if kind == 'crm_page':
        rows = [{'id': row['key'], 'label': row['label']} for row in PAGES]
    elif kind == 'website':
        rows = [{'id': 'https://triplan.test/', 'label': 'Site Triplan'}]
    elif kind == 'website_page':
        rows = [{'id': url, 'label': label, 'group': group} for url, label, group in WEBSITE_PAGES]
    elif kind == 'upcoming_edition':
        rows = [{'id': key, 'label': label, 'group': 'Semaine test', 'description': f'{capacities[key]} places actuellement', 'capacity': capacities[key]} for key, label in CATALOGUE['edition']]
    elif kind in CATALOGUE:
        rows = [{'id': key, 'label': label} for key, label in CATALOGUE[kind]]
    else:
        raise Refused('Type d’objet inconnu.')
    if search:
        rows = [row for row in rows if (str(row['id']) == search if search.isdigit() else search in row['label'].casefold())]
    return {'rows': rows[(page - 1) * 30:page * 30], 'more': len(rows) > page * 30}


def reference(kind, key, label=''):
    """A new link, checked as TaskService::relations() does; None when it is not allowed."""
    if kind == 'crm_page':
        page = next((row for row in PAGES if row['key'] == key), None)
        return link(kind, key, page['label'], page['url']) if page else None
    if kind in {'website', 'website_page'}:
        return link(kind, key, label or key, key) if key.startswith(('https://', 'http://')) and len(key) <= 191 else None
    name = dict(CATALOGUE.get(kind, [])).get(int(key)) if key.isdigit() else None
    return link(kind, key, name, URLS[kind] + key if kind in URLS else '') if name else None


def relations(values, previous):
    if not isinstance(values, list) or len(values) > 50:
        raise Refused('Ajoutez au maximum 50 objets liés.')
    old, result = {row['type'] + ':' + row['key']: row for row in previous}, {}
    for row in values:
        kind, key = str(row.get('type') or ''), str(row.get('key') or '')
        found = old.get(kind + ':' + key) or reference(kind, key, str(row.get('label') or '')[:180])
        if not found:
            raise Refused('Objet lié inaccessible.', 403)
        result[kind + ':' + key] = found
    return list(result.values())


def answers(fields, data, definition, refs):
    """TaskFields::values(): visible answers only, with the type's required fields and bounds."""
    if not isinstance(data, dict) or set(data) - {field['id'] for field in fields}:
        raise Refused('Le formulaire contient des champs inconnus.')
    out = {}
    for field in fields:
        value, kind, condition = data.get(field['id']), field['kind'], field.get('visible_when')
        if (kind == 'object' and field['object_type'] not in object_types(definition)) or (condition and out.get(condition['field']) != condition['value']):
            continue
        empty = value is None or value == '' or value == []
        if field.get('required') and (empty or (kind == 'checkbox' and value is not True)):
            raise Refused('Complétez « ' + field['label'] + ' ».')
        if empty:
            continue
        if kind in {'text', 'textarea'}:
            value = str(value).strip()[:500 if kind == 'text' else 10000]
        elif kind == 'number':
            try:
                number = float(value)
            except (TypeError, ValueError):
                raise Refused('Nombre invalide : ' + field['label'] + '.')
            if (field.get('integer') and number != int(number)) or number < field.get('min', -1e12) or number > field.get('max', 1e12):
                raise Refused('Nombre invalide : ' + field['label'] + '.')
            value = int(number) if number == int(number) else number
        elif kind in {'select', 'multiselect'}:
            options = {option['value'] for option in field['options']}
            if not set([value] if kind == 'select' else value) <= options:
                raise Refused('Choix invalide : ' + field['label'] + '.')
        elif kind == 'checkbox' and not isinstance(value, bool):
            raise Refused('Case à cocher invalide.')
        elif kind == 'date':
            try:
                datetime.strptime(value, '%Y-%m-%d')
            except (TypeError, ValueError):
                raise Refused('Date invalide : ' + field['label'] + '.')
        elif kind == 'object':
            clean = []
            for row in (value if field.get('multiple') else [value]):
                ref = {'type': field['object_type'], 'key': str(row.get('key') or ''), 'label': str(row.get('label') or '')[:180]}
                refs.append(ref)
                clean.append({'key': ref['key'], 'label': ref['label']})
            value = clean if field.get('multiple') else clean[0]
        elif kind == 'repeater':
            value = [answers(field['fields'], row, definition, refs) for row in value]
        out[field['id']] = value
    return out


def save(task, payload, capacities=CAPACITIES):
    """TaskService::fields(): the whole task is replaced, as the classic form sends it."""
    definition, capacity = task.get('type_definition'), workflow(task) == 'capacity_increase'
    links, requests = payload.get('relations') or [], payload.get('items') or []
    if definition:
        refs = []
        custom = answers(definition['fields'], payload.get('custom_values', task.get('custom_values', {})), definition, refs)
        extra = payload.get('extra_relations', task.get('extra_relations', []))
        if not isinstance(extra, list) or len(extra) > 50 or any(not isinstance(row, dict) or row.get('type') not in object_types(definition) for row in extra):
            raise Refused('Ce type de tâche n’accepte pas cet objet lié.')
        extra = [{'type': row['type'], 'key': str(row.get('key') or ''), 'label': str(row.get('label') or '')[:180]} for row in extra]
        links = refs + extra
        if capacity:
            auto = definition['automation']
            requests = [{'edition_id': (row.get(auto['edition']) or {}).get('key') or 0, 'requested_capacity': row.get(auto['capacity']) or 0} for row in custom.get(auto['repeater'], [])]
            if not requests:
                raise Refused('Ajoutez au moins une édition pour cette automatisation.')
    title = str(payload.get('title') or '').strip()[:180]
    if not title:
        raise Refused('Donnez un titre à la tâche.')
    if payload.get('priority') not in PRIORITIES:
        raise Refused('Priorité inconnue.')
    deadline = str(payload.get('deadline') or '')
    try:
        due = int(datetime.strptime(deadline, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc).timestamp()) if deadline else 0
    except ValueError:
        raise Refused('Échéance invalide.')
    team, people = {row['id'] for row in MEMBERS}, {}
    for field in ('assignee_ids', 'watcher_ids'):
        values = payload.get(field) or []
        if not isinstance(values, list) or len(values) > 30:
            raise Refused('Choisissez au maximum 30 membres.')
        people[field] = list(dict.fromkeys(int(value) for value in values))
        if set(people[field]) - team:
            raise Refused('Choisissez un membre actif ayant accès aux tâches.')
    owner, reviewer = int(payload.get('owner_id') or 0), int(payload.get('reviewer_id') or 0)
    if owner not in people['assignee_ids']:
        raise Refused('Le responsable doit faire partie des assignés.')
    if reviewer and reviewer not in team:
        raise Refused('Choisissez un membre actif ayant accès aux tâches.')
    if capacity and reviewer:
        raise Refused('L’organisateur valide directement cette tâche.')
    if capacity and not {8001, 8002} & set(people['assignee_ids']):
        raise Refused('Assignez au moins un organisateur ou administrateur ayant accès aux éditions.')
    linked = relations(links, task['relations'])
    if task['type'] == 'development' and not definition and task.get('development'):
        page = 'crm_page' if task['development']['context'] == 'crm' else 'website_page'
        if not linked or any(row['type'] != page for row in linked):
            raise Refused('Choisissez au moins une page dans le contexte sélectionné.')
    items = task['items']
    if capacity:
        old, new = {item['edition_id']: item for item in task['items']}, {}
        for request in requests:
            edition, requested = int(request.get('edition_id') or 0), int(request.get('requested_capacity') or 0)
            if edition in new:
                raise Refused('Chaque édition ne peut apparaître qu’une fois.')
            if edition in old:
                if requested != old[edition]['requested_capacity']:
                    raise Refused('Une demande enregistrée ne peut pas être réécrite. Créez une nouvelle demande.')
                new[edition] = old[edition]
            elif edition not in capacities:
                raise Refused('Édition inaccessible.', 403)
            elif requested <= capacities[edition]:
                raise Refused('La capacité demandée doit dépasser la capacité actuelle.')
            else:
                new[edition] = {'edition_id': edition, 'capacity_at_request': capacities[edition], 'requested_capacity': requested, 'status': 'pending',
                                'confirmed_capacity': 0, 'applied_capacity': 0, 'reason': '', 'confirmations': []}
        if set(old) - set(new):
            raise Refused('Conservez les éditions enregistrées ; marquez une demande indisponible pour la clôturer.')
        items = list(new.values())
    if definition:
        task.update(custom_values=custom, extra_relations=extra)
    task.update(title=title, instructions=str(payload.get('instructions') or ''), priority=payload['priority'], due_at=due, owner_id=owner, reviewer_id=reviewer,
                relations=linked, items=items, version=task['version'] + 1, updated_at=int(time.time()), **people)


def assignment_store(stores):
    known = {'standard', *WORKFLOWS}
    return stores.setdefault('ASSIGNMENT_STORE', {'tasks': {key: row for key, row in assignments().items() if workflow(row) in known}, 'events': [], 'receipts': set(), 'capacities': dict(CAPACITIES),
                                                  'creates': {}, 'capacity_creators': ['organisateur'], 'type_receipts': {},
                                                  'types': {key: deepcopy(row) for key, row in TYPES.items() if row['automation']['kind'] in known}})


def initial_statuses(kind, types=TYPES):
    """TaskPolicy::initialStatuses(): a capacity request cannot start completed or submitted for review."""
    if types[kind]['automation']['kind'] == 'capacity_increase':
        return {key: value for key, value in STATUSES.items() if key in {'new', 'in_progress', 'blocked', 'canceled'}}
    return dict(STATUSES)


def labels(values, context=''):
    """CrmNextLocale::labels(): a built-in list in the user's language."""
    return {key: t(value, context=context) for key, value in values.items()}


def shown_types(types):
    """TaskTypes::shown(): a built-in type keeps its title in the user's language until it is renamed."""
    types = deepcopy(types)
    for key, value in types.items():
        if key in TYPES and value['title'] == TYPES[key]['title']:
            value['title'] = t(value['title'])
    return types


def configuration(store):
    """TaskModule::config() for the preview account, an administrator: every active type can be created.

    Built-in lists and unchanged default names arrive in the user's language (#1047); keys stay the stored values.
    """
    types = shown_types(store['types'])
    return {'statuses': labels(STATUSES, 'tâche'), 'types': {key: value['title'] for key, value in types.items()}, 'type_definitions': types,
            'field_kinds': labels(FIELD_KINDS), 'type_icons': labels(TYPE_ICONS, 'icône'), 'priorities': labels(PRIORITIES),
            'members': [dict(member, roles=[t(role) for role in member['roles']]) for member in MEMBERS],
            'initial_statuses': {key: labels(initial_statuses(key, types), 'tâche') for key in types}, 'relation_types': RELATION_TYPES,
            'create_types': [key for key, value in types.items() if value['active']], 'pages': PAGES, 'admin': True, 'roles': labels(ROLES),
            'workflows': list(WORKFLOWS), **({'capacity_creators': list(store['capacity_creators'])} if 'capacity_increase' in WORKFLOWS else {})}


# TaskCalendar::boot(): the tasks module's source in the calendar module's agenda (#1116, hook calendar.sources).
CALENDAR_SOURCE = {'key': 'tasks', 'label': 'Tâches', 'color': '#b45309', 'icon': 'list-check'}


def calendar_items(start, end, filters, stores):
    """TaskCalendar::items(): the tasks due in [start, end) (« Y-m-d »), canceled ones aside, at their due time.

    The preview account is an administrator: the team view reads every task, « Les miens » the account's own.
    """
    first, after = (datetime.fromisoformat(value).timestamp() for value in (start, end))
    due = sorted((task for task in assignment_store(stores)['tasks'].values() if first <= task['due_at'] < after and task['status'] != 'canceled'
                  and (filters.get('scope') != 'mine' or member(task))), key=lambda task: (task['due_at'], task['id']))[:500]
    statuses, priorities = labels(STATUSES, 'tâche'), labels(PRIORITIES)
    return [{'id': task['id'], 'title': task['title'], 'allDay': False, 'start': datetime.fromtimestamp(task['due_at']).strftime('%Y-%m-%dT%H:%M'),
             'url': f'tasks?task_id={task["id"]}', 'details': [[t('Statut'), statuses.get(task['status'], task['status'])],
                                                               [t('Priorité'), priorities.get(task['priority'], task['priority'])]]} for task in due]


def create(payload, store):
    """TaskService::create(): the type's form snapshot, the whole-task fields, then the initial state."""
    kind, types = str(payload.get('type') or 'general'), store['types']
    if kind not in types or not types[kind]['active']:
        raise Refused('Vous ne pouvez pas créer ce type de tâche.', 403)
    definition = types[kind]
    if int(payload.get('type_version') or 0) != definition['version']:
        raise Refused('Ce type de tâche a changé. Fermez puis rouvrez la création pour charger ses nouveaux champs.', 409)
    status, reason = str(payload.get('status') or 'new'), str(payload.get('status_reason') or '').strip()
    if status not in initial_statuses(kind, types):
        raise Refused('Statut initial indisponible pour ce type de tâche.')
    if status in REASONED and not reason:
        raise Refused('Précisez la raison ou le résultat.')
    task = assignment(max(store['tasks']) + 1, '', kind, creator_id=USER, owner_id=0, assignee_ids=[], version=0,
                      type_definition=deepcopy(definition), custom_values={}, extra_relations=[])
    save(task, payload, store['capacities'])
    if status == 'needs_review' and not task['reviewer_id']:
        raise Refused('Choisissez un relecteur.')
    task.update(status=status, status_reason=reason if status in REASONED else '', created_at=int(time.time()))
    return task


def text(value, limit):
    """TaskService::text(): a trimmed scalar within its limit."""
    if isinstance(value, (dict, list)) or value is None:
        raise Refused('Texte invalide.')
    value = str(value).strip()
    if len(value) > limit:
        raise Refused('Le texte est trop long.')
    return value


def field_id(value):
    if not isinstance(value, str) or not re.fullmatch(r'[a-z][a-z0-9_]{0,39}', value) or value in ('constructor', 'prototype', '__proto__'):
        raise Refused('Identifiant de champ invalide.')
    return value


def number(value):
    if isinstance(value, bool):
        raise Refused('Limite numérique invalide.')
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        raise Refused('Limite numérique invalide.')
    if parsed != parsed or abs(parsed) > 1e12:
        raise Refused('Limite numérique invalide.')
    return value if isinstance(value, (int, float)) else (int(parsed) if parsed.is_integer() else parsed)


def schema(rows, depth=0, count=None):
    """TaskFields::schema(): bounded, declarative forms with stable identifiers."""
    count = [0] if count is None else count
    if not isinstance(rows, list) or len(rows) > 30:
        raise Refused('Ajoutez au maximum 30 champs.')
    out, seen = [], {}
    for row in rows:
        count[0] += 1
        if not isinstance(row, dict) or count[0] > 60:
            raise Refused('Le formulaire contient trop de champs.')
        identifier, kind, label = field_id(row.get('id')), row.get('kind', ''), text(row.get('label', ''), 120)
        if identifier in seen or kind not in FIELD_KINDS or not label or (depth and kind == 'repeater'):
            raise Refused('Vérifiez le nom, le type et les doublons des champs.')
        field = {'id': identifier, 'kind': kind, 'label': label, 'required': row.get('required') is True, 'help': text(row.get('help', ''), 500)}
        condition = row.get('visible_when')
        if condition:
            source = seen.get(condition.get('field', '')) if isinstance(condition, dict) else None
            if not source or source['kind'] != 'select' or condition.get('value') not in [choice['value'] for choice in source['options']]:
                raise Refused('La condition doit utiliser un choix unique situé avant ce champ.')
            field['visible_when'] = {'field': source['id'], 'value': condition['value']}
        if kind in ('select', 'multiselect'):
            choices, options = row.get('options') or [], {}
            if not isinstance(choices, list) or not choices or len(choices) > 100:
                raise Refused('Ajoutez entre 1 et 100 choix.')
            for choice in choices:
                choice = choice if isinstance(choice, dict) else {}
                value, caption = field_id(choice.get('value')), text(choice.get('label', ''), 120)
                if not caption or value in options:
                    raise Refused('Chaque choix doit avoir un nom et une valeur unique.')
                options[value] = {'value': value, 'label': caption}
            field['options'] = list(options.values())
        if kind == 'number':
            for bound in ('min', 'max'):
                if row.get(bound) not in (None, ''):
                    field[bound] = number(row[bound])
            if 'min' in field and 'max' in field and field['min'] > field['max']:
                raise Refused('Le minimum doit précéder le maximum.')
            field['integer'] = row.get('integer') is True
        if kind == 'object':
            if row.get('object_type') not in RELATION_TYPES:
                raise Refused('Choisissez le type d’objet du champ.')
            field.update(object_type=row['object_type'], multiple=row.get('multiple') is True, upcoming=row.get('upcoming') is True)
        if kind == 'repeater':
            field['fields'] = schema(row.get('fields') or [], depth + 1, count)
        out.append(field)
        seen[identifier] = field
    return out


def title_variables(definition):
    """TaskTitles::variables(): the tokens a title rule may use."""
    out, kinds = {'type': 'Type de tâche'}, object_types(definition)
    if definition.get('allow_objects'):
        out['objects'] = 'Tous les objets liés'
        out.update({'objects:' + kind: RELATION_TYPES[kind] for kind in kinds})

    def walk(fields, prefix='', label=''):
        for field in fields:
            path, caption = prefix + field['id'], label + field['label']
            if field['kind'] == 'repeater':
                walk(field['fields'], path + '.', caption + ' · ')
            elif field['kind'] != 'object' or field['object_type'] in kinds:
                out['field:' + path] = caption
    walk(definition['fields'])
    return out


def title_rule(value, definition):
    """TaskTitles::rule(): plain-text templates whose tokens all exist."""
    if not isinstance(value, dict):
        raise Refused('Règle de titre invalide.')
    rule = {'enabled': value.get('enabled') is True, 'template': text(value.get('template', ''), 500)}
    if not rule['enabled']:
        return rule
    if not rule['template']:
        raise Refused('Définissez la structure du titre automatique.')
    variables, pattern = title_variables(definition), r'\{\{\s*([^{}]+?)\s*\}\}'
    if any(token.strip() not in variables for token in re.findall(pattern, rule['template'])):
        raise Refused('Une variable du titre n’existe plus. Modifiez la structure ou désactivez le titre automatique.')
    remaining = re.sub(pattern, '', rule['template'])
    if '{{' in remaining or '}}' in remaining:
        raise Refused('Vérifiez les variables du titre automatique.')
    return rule


def save_type(payload, key, raw, store):
    """TaskTypes::save(): expected version, a last-request receipt per type, then every rule of the classic builder.

    `quality_check` is a preview-only type: the identifier check also accepts the types already in the catalogue.
    """
    if not re.fullmatch(r'[a-zA-Z0-9-]{16,80}', key):
        raise Refused('Identifiant de requête invalide.')
    identifier, types = str(payload.get('id') or ''), store['types']
    if identifier not in types and not re.fullmatch(r'(general|capacity_increase|development|custom_[a-f0-9]{12})', identifier):
        raise Refused('Identifiant de type invalide.')
    old, receipt = types.get(identifier), store['type_receipts'].get(identifier)
    if receipt and receipt['key'] == key:
        if receipt['payload'] != raw:
            raise Refused('Cette requête a déjà un autre contenu.', 409)
        return deepcopy(old)
    if int(payload.get('version') or 0) != int((old or {}).get('version') or 0):
        raise Refused('Ce type a changé. Rechargez sa configuration avant de réessayer.', 409)
    if not old and len(types) >= 100:
        raise Refused('Le catalogue contient déjà 100 types.')
    title = text(payload.get('title', ''), 100)
    if identifier in TYPES and title == t(TYPES[identifier]['title']):
        title = TYPES[identifier]['title']  # A built-in type's translated title sent back unchanged keeps its default (#1047).
    if not title:
        raise Refused('Nommez ce type de tâche.')
    icon, color = str(payload.get('icon') or ''), str(payload.get('color') or '')
    if icon not in TYPE_ICONS or not re.fullmatch(r'#[a-fA-F0-9]{6}', color):
        raise Refused('Choisissez une icône et une couleur valides.')
    objects = payload.get('object_types', [])
    if not isinstance(objects, list) or any(not isinstance(value, str) for value in objects) or set(objects) - set(RELATION_TYPES):
        raise Refused('Type d’objet inconnu.')
    definition = {'id': identifier, 'version': int((old or {}).get('version') or 0) + 1, 'title': title, 'icon': icon, 'color': color.lower(),
                  'active': payload.get('active', True) is True, 'allow_objects': payload.get('allow_objects', True) is True,
                  'object_types': list(dict.fromkeys(objects))}
    definition['fields'] = schema(payload.get('fields', []))
    definition['title_rule'] = title_rule(payload.get('title_rule', {'enabled': False, 'template': ''}), definition)
    automation = payload.get('automation', {'kind': 'standard'})
    if not isinstance(automation, dict) or automation.get('kind') not in ('standard', *WORKFLOWS):
        raise Refused('Automatisation inconnue.')
    definition['automation'] = {'kind': automation['kind']}
    if automation['kind'] == 'capacity_increase':
        repeater = {field['id']: field for field in definition['fields']}.get(automation.get('repeater', ''), {})
        children = {field['id']: field for field in repeater.get('fields', [])}
        edition, capacity = children.get(automation.get('edition', ''), {}), children.get(automation.get('capacity', ''), {})
        if (repeater.get('kind') != 'repeater' or edition.get('kind') != 'object' or edition.get('object_type') != 'edition' or edition.get('multiple')
                or capacity.get('kind') != 'number' or 'edition' not in object_types(definition)
                or any('visible_when' in field for field in (repeater, edition, capacity))):
            raise Refused('Associez un groupe répétable, son édition et sa capacité, ou choisissez « Aucune automatisation ».')
        definition['automation'].update(repeater=repeater['id'], edition=edition['id'], capacity=capacity['id'])
    types[identifier] = definition
    store['type_receipts'][identifier] = {'key': key, 'payload': raw}
    return deepcopy(definition)


def handle_assignments(params, stores):
    store, error = assignment_store(stores), stores['PreviewError']
    operation = params.get('operation')
    try:
        payload = json.loads(params.get('payload') or '{}')
    except ValueError:
        raise error('Test local : données invalides.', 422)
    if operation == 'lookup':
        try:
            return lookup(payload, store['capacities'])
        except Refused as refused:
            raise error(str(refused), refused.status)
    if operation == 'config':
        return configuration(store)
    if operation == 'settings' and 'capacity_increase' in WORKFLOWS:
        roles = payload.get('capacity_creators')
        if not isinstance(roles, list) or any(not isinstance(role, str) for role in roles) or set(roles) - set(ROLES):
            raise error('Rôle inconnu.', 422)
        store['capacity_creators'] = list(dict.fromkeys(roles))
        return configuration(store)
    if operation == 'type_save':
        try:
            save_type(payload, params.get('request_key') or '', params.get('payload') or '{}', store)
        except Refused as refused:
            raise error(str(refused), refused.status)
        return configuration(store)
    if operation == 'create':
        # TaskService::create() is idempotent per request key: the same key and content return the saved task.
        key, raw = params.get('request_key') or '', params.get('payload') or '{}'
        if not re.fullmatch(r'[a-zA-Z0-9-]{16,80}', key):
            raise error('Identifiant de requête invalide.', 422)
        receipt = store['creates'].get(key)
        if receipt:
            if receipt['payload'] != raw:
                raise error('Cette création a déjà été enregistrée avec un autre contenu.', 409)
            return {'task': present(store['tasks'][receipt['id']])}
        try:
            task = create(payload, store)
        except Refused as refused:
            raise error(str(refused), refused.status)
        store['tasks'][task['id']] = task
        store['creates'][key] = {'id': task['id'], 'payload': raw}
        store['events'].append({'id': len(store['events']) + 1, 'task_id': task['id'], 'actor_id': USER, 'event_type': 'created',
                                'payload': {'title': task['title'], 'status': task['status']}, 'created_at': int(time.time()), 'label': 'Tâche créée', 'actor_name': 'Test Agent'})
        return {'task': present(task)}
    if operation == 'list':
        now = time.time()
        rows = [row for row in store['tasks'].values() if (payload.get('scope') != 'mine' or member(row))
                and (not payload.get('type') or row['type'] == payload['type']) and (not payload.get('priority') or row['priority'] == payload['priority'])
                and (not payload.get('search') or str(payload['search']).casefold() in row['title'].casefold())
                and (not payload.get('overdue') or (row['due_at'] and row['due_at'] < now and row['status'] not in TERMINAL))]
        counts = {}
        for row in rows:
            counts[row['status']] = counts.get(row['status'], 0) + 1
        if payload.get('status'):
            rows = [row for row in rows if row['status'] == payload['status']]
        sort = payload.get('sort') if payload.get('sort') in {'id', 'title', 'updated_at', 'due_at', 'status', 'type', 'priority'} else 'updated_at'
        rows.sort(key=lambda row: -row['id'])
        rows.sort(key=lambda row: row[sort], reverse=payload.get('direction') != 'asc')
        size = int(params.get('length') or payload.get('length') or 20)
        size = size if size in {20, 50, 100, 200} else 20
        start = max(0, int(params.get('start') or payload.get('start') or 0))
        page = [present(row, False) for row in rows[start:start + size]]
        return {'rows': page, 'total': len(rows), 'counts': counts, 'data': page, 'recordsFiltered': len(rows), 'recordsTotal': len(rows)}
    task = store['tasks'].get(int(params.get('id') or 0))
    if not task:
        raise error('Tâche introuvable.', 404)
    if operation == 'read':
        return {'task': present(task)}
    if operation == 'history':
        before = int(payload.get('before') or 0) or 10 ** 9
        rows = [row for row in reversed(store['events']) if row['task_id'] == task['id'] and row['id'] < before][:50]
        if len(rows) < 50 and not any(row['event_type'] == 'created' for row in rows):
            rows.append({'id': 0, 'task_id': task['id'], 'actor_id': 8001, 'event_type': 'created', 'payload': {'title': task['title'], 'status': 'new'},
                         'created_at': task['created_at'], 'label': 'Tâche créée', 'actor_name': 'Test — Responsable'})
        return {'rows': deepcopy(rows)}
    if operation == 'transition':
        key = params.get('request_key') or ''
        if not key:
            raise error('Test local : clé requise.', 422)
        if (task['id'], key) in store['receipts']:
            return {'task': present(task)}
        if int(params.get('version') or 0) != task['version']:
            raise error('La tâche a changé. Rechargez-la avant de réessayer ; votre brouillon est conservé.', 409)
        source = task['status']
        refused = transition(task, str(payload.get('status') or ''), str(payload.get('reason') or ''))
        if refused:
            raise error(*refused)
        store['receipts'].add((task['id'], key))
        store['events'].append({'id': len(store['events']) + 1, 'task_id': task['id'], 'actor_id': USER, 'event_type': 'transition',
                                'payload': {'from': source, 'to': task['status'], 'reason': task['status_reason']},
                                'created_at': int(time.time()), 'label': 'Statut modifié', 'actor_name': 'Test Agent'})
        return {'task': present(task)}
    if operation == 'save':
        key = params.get('request_key') or ''
        if not key:
            raise error('Test local : clé requise.', 422)
        if (task['id'], key) in store['receipts']:
            return {'task': present(task)}
        if int(params.get('version') or 0) != task['version']:
            raise error('La tâche a changé. Rechargez-la avant de réessayer ; votre brouillon est conservé.', 409)
        if USER not in {task['owner_id'], task['creator_id']}:
            raise error('Modification réservée au responsable ou au demandeur.', 403)
        if task['status'] in TERMINAL:
            raise error('Rouvrez la tâche avant de la modifier.', 409)
        if task['status'] == 'needs_review':
            raise error('Reprenez le travail avant de modifier la demande soumise.', 409)
        try:
            save(task, payload, store['capacities'])
        except Refused as refused:
            raise error(str(refused), refused.status)
        store['receipts'].add((task['id'], key))
        store['events'].append({'id': len(store['events']) + 1, 'task_id': task['id'], 'actor_id': USER, 'event_type': 'save', 'payload': {},
                                'created_at': int(time.time()), 'label': 'Mission modifiée', 'actor_name': 'Test Agent'})
        return {'task': present(task)}
    if operation == 'edition':
        try:
            if not validator(task):
                raise Refused('Accès refusé.', 403)
            return edition_context(store['capacities'], payload.get('edition_id'))
        except Refused as refused:
            raise error(str(refused), refused.status)
    if operation in ITEM_LABELS:
        key = params.get('request_key') or ''
        if not key:
            raise error('Test local : clé requise.', 422)
        if (task['id'], key) in store['receipts']:
            return {'task': present(task)}
        if int(params.get('version') or 0) != task['version']:
            raise error('La tâche a changé. Rechargez-la avant de réessayer ; votre brouillon est conservé.', 409)
        try:
            event = item_action(task, operation, payload, store['capacities'])
        except Refused as refused:
            raise error(str(refused), refused.status)
        store['receipts'].add((task['id'], key))
        store['events'].append({'id': len(store['events']) + 1, 'task_id': task['id'], 'actor_id': USER, 'event_type': operation, 'payload': event,
                                'created_at': int(time.time()), 'label': ITEM_LABELS[operation], 'actor_name': 'Test Agent'})
        return {'task': present(task)}
    raise error('Test local : opération indisponible dans cette étape.', 422)


def comment_target(params, stores):
    """Task comments share the preview's comment store under a task: key."""
    try:
        identifier = int(params.get('object_id') or 0)
    except ValueError:
        identifier = 0
    if identifier not in assignment_store(stores)['tasks']:
        raise stores['PreviewError']('Tâche introuvable.', 404)
    return 'task:' + str(identifier)
