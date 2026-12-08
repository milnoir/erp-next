"""In-memory destination trash, restore and duplication (#644) for the loopback CRM Next preview.
Synthetic data only; no WordPress write.

Shapes follow CatalogueDeletion (crm_trash_catalogue), CrmNextDestinations::restore (the record lease, the version and the
status recorded when the destination was trashed) and CreationAjax (triplan_creation_source, then triplan_create_object with
duplicate_source), where ObjectDuplication needs a new title and short title and CreationService keeps one receipt per key.
"""
from copy import deepcopy
import json


def _post(handler, state):
    if handler.command != 'POST':
        raise state['PreviewError']('Test local : utiliser POST pour les modifications fictives.', 405)


def handle(handler, params, state):
    action, error, rows = params.get('action'), state['PreviewError'], state['DESTINATIONS']
    if action == 'crm_trash_catalogue' and params.get('kind') == 'destination':
        _post(handler, state)
        record_id = int(params.get('id') or 0)
        state['verify_claims'](params, [record_id])
        row = rows.get(record_id)
        if not row:
            raise error('Suppression non autorisée pour cette fiche.', 403)
        if row['status'] != 'trash':
            row.update(trashStatus=row['status'], status='trash', canEdit=False)
            state['touch']([record_id])
        handler.send_json({'message': 'Fiche déplacée dans la corbeille.'})
        return True
    if action == 'triplan_next_destination' and params.get('operation') == 'restore':
        _post(handler, state)
        record_id = int(params.get('id') or 0)
        row = state['destination_row'](record_id)
        state['verify_claims'](params, [record_id])
        if row['status'] != 'trash':
            raise error('Cette destination est déjà restaurée.', 409, 'record_presence_conflict')
        if params.get('version') != row['version']:
            raise error('La destination a changé. Relisez-la avant de réessayer.', 409, 'record_presence_conflict')
        if row.get('trashStatus') not in ('publish', 'private', 'draft'):
            raise error('Le statut avant suppression est indisponible. La restauration n’a pas été effectuée.', 409, 'record_presence_conflict')
        rows[record_id].update(status=row['trashStatus'], trashStatus='', canEdit=True)
        revisions = state['touch']([record_id])
        handler.send_json({'destination': state['destination_row'](record_id)}, revisions=revisions)
        return True
    if action == 'triplan_creation_source' and params.get('type') == 'destination':
        row = rows.get(int(params.get('source') or 0))
        if not row or row['status'] not in ('publish', 'draft', 'private', 'pending'):
            raise error('La fiche à dupliquer est introuvable ou indisponible.', 422)
        handler.send_json({'id': row['id'], 'title': row['name'], 'short_title': row['shortTitle'], 'date': '', 'featured': False})
        return True
    if action != 'triplan_create_object' or params.get('type') != 'destination':
        return False
    payload = json.loads(params.get('payload') or '{}')
    if 'duplicate_source' not in payload:
        return False
    _post(handler, state)
    request_id = params.get('request_id', '')
    if not 20 <= len(request_id) <= 80:
        raise error('Identifiant de création invalide.', 422)
    receipts = state.setdefault('DESTINATION_CREATIONS', {})
    signature = json.dumps(payload, sort_keys=True)
    if request_id in receipts:
        previous, result = receipts[request_id]
        if signature != previous:
            raise error('Cette demande a déjà été envoyée. Vérifiez sa création avant de recommencer.', 409)
        handler.send_json(result)
        return True
    source = rows.get(int(payload.get('duplicate_source') or 0))
    if not source or source['status'] not in ('publish', 'draft', 'private', 'pending'):
        raise error('La fiche à dupliquer est introuvable ou indisponible.', 422)
    for key, original, label in (('title', source['name'], ''), ('short_title', source['shortTitle'], ' court')):
        value = str(payload.get(key) or '').strip()
        if not value or len(value) > 200:
            raise error(f'Renseignez un nouveau titre{label} (200 caractères maximum).', 422)
        if value == original.strip():
            raise error(f'Le nouveau titre{label} doit être différent de l’original.', 422)
    # ObjectDuplication keeps the saved configuration and the status; the editions stay on the original.
    record_id = max(rows) + 1
    rows[record_id] = {**deepcopy(source), 'id': record_id, 'name': payload['title'].strip(), 'shortTitle': payload['short_title'].strip(),
                       'slug': 'test-local-destination-' + str(record_id), 'trashStatus': ''}
    state['REVISIONS'][record_id] = 1
    result = {'id': record_id, 'type': 'destination', 'message': 'Destination créée.', 'duplicated_from': source['id']}
    receipts[request_id] = (signature, result)
    handler.send_json(result)
    return True
