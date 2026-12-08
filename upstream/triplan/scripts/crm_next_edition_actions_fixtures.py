"""In-memory edition cancellation and duplication (#642) for the loopback CRM Next preview. Synthetic data only; no network or WordPress writes.

Shapes follow EditionCancellation::handle (preview, cancel) and CreationAjax (triplan_creation_source, then triplan_create_object
with duplicate_source). The real server locks the edition, checks the version, sets « Plan annulé » on each linked lead and moves
the confirmed ones to « En cours »; ObjectDuplication copies the saved edition with a new date, and CreationService keeps a durable
receipt per request key.
"""
from copy import deepcopy
from datetime import date
import json

CANCEL_MESSAGE = 'Édition annulée. Les réservations confirmées sont en cours de réorientation.'


def _label(row):
    return f"{row['short_title']} · {date.fromisoformat(row['start']).strftime('%d/%m/%Y')}"


def _source(state, record_id, missing):
    row = state['EDITIONS'].get(record_id)
    if not row or row['post_status'] not in ('publish', 'draft', 'private', 'pending'):
        raise state['PreviewError'](missing, 404 if missing.startswith('Édition') else 422)
    return row


def _preview(state, record_id):
    row = _source(state, record_id, 'Édition introuvable ou supprimée.')
    canceled = row['lifecycle_status'] == 'canceled'
    return {'id': record_id, 'edition': _label(row), 'canceled': canceled, 'completed': canceled,
            'leads': row['reservations'], 'confirmed': row['confirmed'], 'version': f"test-cancel-{record_id}-{state['REVISIONS'][record_id]}"}


def _post(handler, state):
    if handler.command != 'POST':
        raise state['PreviewError']('Test local : utiliser POST pour les modifications fictives.', 405)


def handle(handler, params, state):
    action, error = params.get('action'), state['PreviewError']
    if action == 'triplan_cancel_edition':
        record_id = int(params.get('id') or 0)
        if params.get('operation') == 'preview':
            handler.send_json(_preview(state, record_id))
            return True
        if params.get('operation') != 'cancel':
            raise error('Opération inconnue.', 422)
        _post(handler, state)
        if params.get('confirmed') != '1':
            raise error('Confirmez l’annulation.', 422)
        preview = _preview(state, record_id)
        if not preview['canceled'] and params.get('version') != preview['version']:
            raise error('L’édition ou ses réservations ont changé. Rouvrez l’action pour vérifier.', 409)
        row = state['EDITIONS'][record_id]
        moved = row['confirmed']
        row.update(lifecycle_status='canceled', sale_status=None, confirmed=0)
        state['REVISIONS'][record_id] += 1
        handler.send_json({**_preview(state, record_id), 'moved': moved, 'message': CANCEL_MESSAGE},
                          revisions={str(record_id): state['REVISIONS'][record_id]})
        return True
    if action == 'triplan_creation_source' and params.get('type') == 'edition':
        row = _source(state, int(params.get('source') or 0), 'La fiche à dupliquer est introuvable ou indisponible.')
        handler.send_json({'id': row['id'], 'title': _label(row), 'short_title': '', 'date': row['start'], 'featured': bool(row['featured'])})
        return True
    if action != 'triplan_create_object' or params.get('type') != 'edition':
        return False
    payload = json.loads(params.get('payload') or '{}')
    if 'duplicate_source' not in payload:
        return False
    _post(handler, state)
    request_id = params.get('request_id', '')
    if not 20 <= len(request_id) <= 80:
        raise error('Identifiant de création invalide.', 422)
    signature, receipts = json.dumps(payload, sort_keys=True), state['EDITION_CREATIONS']
    if request_id in receipts:
        previous, result = receipts[request_id]
        if signature != previous:
            raise error('Cette demande a déjà été envoyée. Vérifiez sa création avant de recommencer.', 409)
        handler.send_json(result)
        return True
    source = _source(state, int(payload.get('duplicate_source') or 0), 'La fiche à dupliquer est introuvable ou indisponible.')
    try:
        start = date.fromisoformat(str(payload.get('date', '')))
    except ValueError:
        raise error('Choisissez une date de départ valide.', 422)
    if str(start) == source['start']:
        raise error('Choisissez une date différente de celle de l’édition originale.', 422)
    # ObjectDuplication keeps the saved setup and status (a cancelled edition stays cancelled) but not the bookings,
    # the field data or the featured flag.
    record_id, row = max(state['EDITIONS']) + 1, deepcopy(source)
    canceled = source['lifecycle_status'] == 'canceled'
    row.update(id=record_id, start=str(start), date=str(start), end=str(start + (date.fromisoformat(source['end']) - date.fromisoformat(source['start']))),
               featured=False, reservations=0, confirmed=0, available=row['places'], available_insite=row['places'], newCount=0, notPaid=0,
               is_past=False, lifecycle_status='canceled' if canceled else 'upcoming', sale_status=None if canceled else source['sale_status'] or 'unavailable')
    row['whatsapp_group'] = {**row['whatsapp_group'], 'link': ''}
    state['EDITIONS'][record_id], state['REVISIONS'][record_id] = row, 1
    result = {'type': 'edition', 'id': record_id, 'ids': [record_id], 'url': f'/CRM/editions?edition_id={record_id}',
              'message': 'Fiche enregistrée.', 'duplicated_from': source['id']}
    receipts[request_id] = (signature, result)
    handler.send_json(result)
    return True
