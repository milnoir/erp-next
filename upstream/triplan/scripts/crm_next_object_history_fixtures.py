"""In-memory « Historique des fiches » (#668) for the loopback CRM Next preview. Synthetic data only.

Shapes follow the classic triplan_object_history operations the page calls unchanged (HistoryAdmin::handle):
- list (HistoryStore::recent): object_type, object_id, actor_id, event_action (« lifecycle » and the receipts of
  trashed / untrashed included), cursor; 30 rows a page, newest first. Its ids come back as strings, as wpdb gives them;
- detail: version_id, compare_id (two versions of the same record only), the decorated changes (label, before_display,
  after_display), record_state (publish, trash, deleted), concurrent, has_before / has_after;
- preview (HistoryRestore::preview): the fingerprint of the current record and each difference with restorable and its
  reason (the application's RestorePolicy wording);
- restore: POST only, the fingerprint again, restorable paths only, and RecordPresence: refused while somebody else
  holds the record (the page sends no claim, as the classic one). A restore appends a « restored » version.
The record panel's own operations (record_list, record_version, and preview / restore with object_id) stay in
crm_next_application.synthetic_record_history. Records: two leads, a contact, an edition in the trash, a deleted
destination and a background job receipt. They live only here; restoring does not change the Leads page's fixtures.
"""
import copy
import hashlib
import json
from datetime import datetime, timedelta

ACTOR, ACTOR_NAME = 999999, 'Test Agent'
COLLEAGUE, COLLEAGUE_NAME = 999998, 'Test Collègue'
LABELS = {'post:post_title': 'Titre', 'post:post_content': 'Contenu', 'post:post_status': 'État WordPress',
          'meta:lead_inside_notes': 'Note interne', 'meta:lead_status': 'Statut', 'meta:lead_payment_status': 'Statut de paiement',
          'meta:lead_city': 'Ville', 'meta:contact_notes': 'Notes', 'meta:contact_city': 'Ville', 'meta:edition_notes': 'Notes',
          'meta:edition_places': 'Places', 'meta:destination_short_title': 'Titre court'}
SIMPLE = {'lead': {'meta:lead_inside_notes', 'meta:lead_city'}, 'contact': {'meta:contact_notes', 'meta:contact_city'},
          'edition': {'meta:edition_notes'}, 'destination': {'post:post_title', 'post:post_content', 'meta:destination_short_title'}}
LIFECYCLE = {'trashed', 'untrashed', 'deleted', 'restored', 'trash_receipt', 'restore_receipt'}
TYPES = {'lead': 'Lead', 'contact': 'Contact', 'edition': 'Édition', 'destination': 'Destination', 'evaluation': 'Évaluation', 'activite': 'Activité'}


def page_config():
    """Shell::objectHistory(): the type filter's choices and the capture failure flag."""
    return {'objectHistory': {'types': dict(TYPES), 'captureError': False}}


def reason(kind, path):
    """The application's restore policy (History::restoreReason), for the fixture's fields."""
    if path == 'post:post_title' and kind in ('lead', 'contact'):
        return 'Identité liée : utilisez l’éditeur de la fiche.'
    if path in SIMPLE.get(kind, ()):
        return ''
    if not path.startswith('meta:'):
        return 'Statut, relation ou identité : utilisez l’éditeur métier.'
    return 'Champ métier protégé : utilisez l’éditeur de la fiche.'


def seed(state):
    if 'object_history' in state:
        return state['object_history']
    lead = {'post:post_title': 'Test — Contact 01 · Atlas', 'post:post_status': 'publish', 'meta:lead_inside_notes': 'Test — rappeler après 18 h.',
            'meta:lead_status': 'confirmed', 'meta:lead_payment_status': 'paid', 'meta:lead_city': 'Test — Rabat'}
    other = {'post:post_title': 'Test — Contact 02 · Côte Atlantique', 'post:post_status': 'publish', 'meta:lead_inside_notes': '',
             'meta:lead_status': 'pending', 'meta:lead_payment_status': 'unpaid', 'meta:lead_city': 'Test — Fès'}
    contact = {'post:post_title': 'Test — Contact 01', 'post:post_status': 'publish', 'meta:contact_notes': 'Test — préfère WhatsApp.',
               'meta:contact_city': 'Test — Rabat'}
    edition = {'post:post_title': 'Test — Atlas · 24/11/2026', 'post:post_status': 'trash', 'meta:edition_notes': 'Test — bus de 30 places.',
               'meta:edition_places': '30'}
    destination = {'post:post_title': 'Test — Désert', 'post:post_status': 'publish', 'post:post_content': 'Test — trois jours dans le désert.',
                   'meta:destination_short_title': 'Désert'}
    records = {('lead', 1001): {'state': 'publish', 'fields': copy.deepcopy(lead)},
               ('lead', 1002): {'state': 'publish', 'fields': copy.deepcopy(other)},
               ('contact', 2001): {'state': 'publish', 'fields': copy.deepcopy(contact)},
               ('edition', 3099): {'state': 'trash', 'fields': copy.deepcopy(edition)},
               ('destination', 9099): {'state': 'deleted', 'fields': None}}
    versions = []

    def add(kind, record_id, title, action, before, after, step, actor=(ACTOR, ACTOR_NAME), source='ajax:save_lead', restored_from=0):
        versions.append({'id': 7001 + len(versions), 'object_id': record_id, 'object_type': kind, 'object_title': title, 'action': action,
                         'actor_id': actor[0], 'actor_name': actor[1], 'source': source, 'request_id': f'test-{len(versions)}',
                         'created_at': (datetime(2026, 12, 1, 8) + timedelta(hours=step * 3)).strftime('%Y-%m-%d %H:%M:%S'),
                         'restored_from': restored_from, 'before': copy.deepcopy(before), 'after': copy.deepcopy(after)})

    # Lead 1001: created, then thirty notes and city changes (to page the list), a simultaneous change, a status change.
    state_lead = {**lead, 'meta:lead_inside_notes': '', 'meta:lead_status': 'new', 'meta:lead_payment_status': 'unpaid', 'meta:lead_city': ''}
    add('lead', 1001, lead['post:post_title'], 'created', None, state_lead, 0, source='website')
    for number in range(1, 31):
        after = {**state_lead, 'meta:lead_inside_notes': f'Test — note de suivi {number}.'}
        if number % 7 == 0:
            after['meta:lead_city'] = 'Test — Rabat' if number % 14 == 0 else 'Test — Salé'
        add('lead', 1001, lead['post:post_title'], 'concurrent' if number == 12 else 'updated', state_lead, after, number,
            actor=(COLLEAGUE, COLLEAGUE_NAME) if number % 5 == 0 else (ACTOR, ACTOR_NAME))
        state_lead = after
    add('lead', 1001, lead['post:post_title'], 'updated', state_lead, {**state_lead, 'meta:lead_status': 'confirmed', 'meta:lead_payment_status': 'paid'}, 31, source='crm:lead-trash-job:1')
    state_lead = {**state_lead, 'meta:lead_status': 'confirmed', 'meta:lead_payment_status': 'paid'}
    add('lead', 1001, lead['post:post_title'], 'updated', state_lead, {**lead}, 32)
    # Lead 1002: trashed then restored from the trash, with the background job's receipt.
    add('lead', 1002, other['post:post_title'], 'trashed', other, {**other, 'post:post_status': 'trash'}, 40, source='crm:lead-trash-job:2')
    add('lead', 1002, other['post:post_title'], 'trash_receipt', None, None, 41, source='crm:job-receipt')
    add('lead', 1002, other['post:post_title'], 'untrashed', {**other, 'post:post_status': 'trash'}, other, 42, actor=(COLLEAGUE, COLLEAGUE_NAME), source='wp-admin')
    # Contact 2001: notes edited twice.
    add('contact', 2001, contact['post:post_title'], 'updated', {**contact, 'meta:contact_notes': ''},
        {**contact, 'meta:contact_notes': 'Test — préfère les appels.'}, 50, source='ajax:save_contact')
    add('contact', 2001, contact['post:post_title'], 'updated', {**contact, 'meta:contact_notes': 'Test — préfère les appels.'}, contact, 51, source='ajax:save_contact')
    # Edition 3099: notes edited, then put in the trash (no field restore while it is there).
    add('edition', 3099, edition['post:post_title'], 'updated', {**edition, 'post:post_status': 'publish', 'meta:edition_notes': ''},
        {**edition, 'post:post_status': 'publish'}, 55, source='ajax:triplan_next_edition')
    add('edition', 3099, edition['post:post_title'], 'trashed', {**edition, 'post:post_status': 'publish'}, edition, 56, source='ajax:triplan_editions_bulk')
    # Destination 9099: deleted for good; its history stays readable.
    add('destination', 9099, destination['post:post_title'], 'updated', {**destination, 'meta:destination_short_title': ''}, destination, 57, source='wp-admin')
    add('destination', 9099, destination['post:post_title'], 'deleted', destination, None, 58, source='cli')
    state['object_history'] = {'records': records, 'versions': versions}
    return state['object_history']


def snapshot_hash(record):
    return hashlib.sha256(json.dumps(record, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def display(value):
    return 'Non renseigné' if value is None else '(vide)' if value == '' else str(value)


def diff(before, after):
    left, right = before or {}, after or {}
    return {key: {'before': left.get(key), 'after': right.get(key)}
            for key in sorted(set(left) | set(right)) if left.get(key) != right.get(key)}


def decorate(changes):
    return {path: {'label': LABELS.get(path, path.split(':', 1)[1]), 'before_display': display(change['before']),
                   'after_display': display(change['after']), **{key: change[key] for key in ('restorable', 'reason') if key in change}}
            for path, change in changes.items()}


def version(store, error, value):
    try:
        wanted = int(value or 0)
    except (TypeError, ValueError):
        wanted = 0
    row = next((item for item in store['versions'] if item['id'] == wanted), None)
    if not row:
        raise error('Version introuvable.', 400)
    return row


def listing(store, params, error):
    action = str(params.get('event_action') or '')
    if action and action not in ('lifecycle', 'created', 'updated', 'concurrent', 'trashed', 'untrashed', 'deleted', 'restored'):
        raise error('Filtre d’action invalide.', 400)
    number = lambda key: int(params.get(key) or 0) if str(params.get(key) or '0').isdigit() else 0
    rows = sorted(store['versions'], key=lambda item: -item['id'])
    if number('object_id'):
        rows = [row for row in rows if row['object_id'] == number('object_id')]
    if number('actor_id'):
        rows = [row for row in rows if row['actor_id'] == number('actor_id')]
    if params.get('object_type'):
        rows = [row for row in rows if row['object_type'] == params['object_type']]
    if action == 'lifecycle':
        rows = [row for row in rows if row['action'] in LIFECYCLE]
    elif action in ('trashed', 'untrashed'):
        rows = [row for row in rows if row['action'] in (action, {'trashed': 'trash_receipt', 'untrashed': 'restore_receipt'}[action])]
    elif action:
        rows = [row for row in rows if row['action'] == action]
    if number('cursor'):
        rows = [row for row in rows if row['id'] < number('cursor')]
    page = rows[:30]
    # wpdb returns every column as a string.
    items = [{**{key: str(row[key]) for key in ('id', 'object_id', 'actor_id', 'restored_from')},
              **{key: row[key] for key in ('object_type', 'object_title', 'action', 'actor_name', 'source', 'request_id', 'created_at')},
              'changed_count': len(diff(row['before'], row['after']))} for row in page]
    return {'items': items, 'cursor': page[-1]['id'] if len(rows) > 30 else None}


def detail(store, params, error):
    row = version(store, error, params.get('version_id'))
    before, after = row['before'], row['after']
    if str(params.get('compare_id') or '0') not in ('', '0'):
        other = version(store, error, params.get('compare_id'))
        if other['object_id'] != row['object_id'] or other['object_type'] != row['object_type']:
            raise error('Choisissez deux versions de la même fiche.', 400)
        before = other['after']
    record = store['records'][(row['object_type'], row['object_id'])]
    restorable = record['state'] not in ('deleted', 'trash')
    return {'id': row['id'], 'object_id': row['object_id'], 'record_state': record['state'], 'action': row['action'],
            'actor_id': row['actor_id'], 'actor_name': row['actor_name'], 'source': row['source'], 'created_at': row['created_at'],
            'object_type': row['object_type'], 'object_title': row['object_title'], 'concurrent': row['action'] == 'concurrent',
            'changes': decorate(diff(before, after)) or [], 'has_before': restorable and row['before'] is not None,
            'has_after': restorable and row['after'] is not None}


def changes_for(row, record, side, error):
    target = row[side]
    if target is None:
        raise error('Cette version ne contient pas de fiche restaurable.', 400)
    if record['fields'] is None:
        raise error('Fiche supprimée définitivement. Consultation de l’historique uniquement.', 400)
    changes = diff(record['fields'], target)
    for path, change in changes.items():
        change['reason'] = reason(row['object_type'], path)
        change['restorable'] = change['reason'] == ''
    return changes


def preview(store, params, error):
    row = version(store, error, params.get('version_id'))
    side = params.get('side')
    if side not in ('before', 'after'):
        raise error('Cette version ne contient pas de fiche restaurable.', 400)
    record = store['records'][(row['object_type'], row['object_id'])]
    changes = changes_for(row, record, side, error)
    return {'version_id': row['id'], 'side': side, 'object_id': row['object_id'], 'fingerprint': snapshot_hash(record['fields']),
            'changes': decorate(changes) or []}


def restore(store, params, state):
    error = state['PreviewError']
    row = version(store, error, params.get('version_id'))
    side = params.get('side')
    if side not in ('before', 'after'):
        raise error('Cette version ne contient pas de fiche restaurable.', 400)
    try:
        paths = json.loads(params.get('paths') or '[]')
    except ValueError:
        raise error('Sélection invalide.', 400)
    if not isinstance(paths, list) or not paths or len(paths) > 200 or any(not isinstance(path, str) for path in paths):
        raise error('Sélectionnez les champs à restaurer.', 400)
    record = store['records'][(row['object_type'], row['object_id'])]
    # RecordPresence::guard: a write without a claim passes only while nobody else holds the record.
    if row['object_id'] in state['REVISIONS']:
        state['verify_claims_or_free'](params, [row['object_id']])
    changes = changes_for(row, record, side, error)
    if params.get('fingerprint') != snapshot_hash(record['fields']):
        raise error('La fiche a changé depuis l’aperçu. Rechargez la comparaison.', 409)
    paths = list(dict.fromkeys(paths))
    if any(path not in changes or not changes[path]['restorable'] for path in paths):
        raise error('La sélection contient un champ non restaurable.', 400)
    before = copy.deepcopy(record['fields'])
    for path in paths:
        if changes[path]['after'] is None:
            record['fields'].pop(path, None)
        else:
            record['fields'][path] = changes[path]['after']
    new_id = max(item['id'] for item in store['versions']) + 1
    store['versions'].append({'id': new_id, 'object_id': row['object_id'], 'object_type': row['object_type'],
                              'object_title': record['fields'].get('post:post_title', row['object_title']), 'action': 'restored',
                              'actor_id': ACTOR, 'actor_name': ACTOR_NAME, 'source': 'crm:restore:' + side, 'request_id': f'test-restore-{new_id}',
                              'created_at': '2026-12-15 11:30:00', 'restored_from': row['id'], 'before': before, 'after': copy.deepcopy(record['fields'])})
    if row['object_id'] in state['REVISIONS']:
        state['touch']([row['object_id']])
    return {'version_id': new_id, 'object_id': row['object_id'], 'restored_fields': len(paths)}


def page_operation(params):
    """The page's operations; the record panel's carry its record (record_list, record_version, preview / restore with object_id)."""
    operation = params.get('operation') or 'list'
    return operation in ('list', 'detail') or (operation in ('preview', 'restore') and not params.get('object_id'))


def handle(handler, params, state):
    if params.get('action') != 'triplan_object_history' or not page_operation(params):
        return False
    store, error = seed(state), state['PreviewError']
    operation = params.get('operation') or 'list'
    if operation == 'restore':
        if handler.command != 'POST':
            raise error('Test local : utiliser POST pour restaurer les données fictives.', 405)
        revisions = None
        with state['STATE_LOCK']:
            result = restore(store, params, state)
            if result['object_id'] in state['REVISIONS']:
                revisions = {str(result['object_id']): state['REVISIONS'][result['object_id']]}
        handler.send_json(result, revisions=revisions)
        return True
    handler.send_json({'list': listing, 'detail': detail, 'preview': preview}[operation](store, params, error))
    return True
