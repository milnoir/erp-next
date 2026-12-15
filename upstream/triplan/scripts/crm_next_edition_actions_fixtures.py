"""In-memory edition cancellation, duplication, team evaluation resend and rooming (#642) for the loopback CRM Next preview.
Synthetic data only; no network, WhatsApp or WordPress writes.

Shapes follow EditionCancellation::handle (preview, cancel) and CreationAjax (triplan_creation_source, then triplan_create_object
with duplicate_source). The real server locks the edition, checks the version, sets « Plan annulé » on each linked lead and moves
the confirmed ones to « En cours »; ObjectDuplication copies the saved edition with a new date, and CreationService keeps a durable
receipt per request key. TeamEvaluationResend previews the members of an ended edition (signed for ten minutes), then sends one
member at a time and answers a replay of the same preview with the stored attempt. AdminAjaxHandler::get/save_edition_rooming
clean the rooms the same way on read and on save, and answer the confirmed travellers' name, age and sex.
"""
from copy import deepcopy
from datetime import date
import hashlib
import json
import re
import uuid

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


# (user id, name, phone, exclusion reason); the excluded member has already answered.
TEAM = [(8001, 'Test — Salma', '212600000001', ''), (8003, 'Test — Nadia', '212600000003', ''),
        (8002, 'Test — Karim', '212600000002', 'Évaluation déjà remplie')]


def _sign(payload):
    return hashlib.sha256(('test-local:' + payload).encode()).hexdigest()


def _resend(handler, params, state):
    error = state['PreviewError']
    if params.get('operation') == 'preview':
        row = _source(state, int(params.get('edition_id') or 0), 'Édition introuvable.')
        if row['lifecycle_status'] != 'ended':
            raise error('Le message peut être renvoyé uniquement pour une édition terminée.', 422)
        items = [{'user_id': user, 'name': name, 'phone': phone, 'evaluation_id': 0} for user, name, phone, reason in TEAM if not reason]
        excluded = [{'user_id': user, 'name': name, 'phone': phone, 'evaluation_id': 0, 'reason': reason} for user, name, phone, reason in TEAM if reason]
        payload = json.dumps({'operation': str(uuid.uuid4()), 'edition_id': row['id'], 'items': items})
        handler.send_json({'edition': _label(row), 'template': 'evaluation_equipe', 'items': items, 'excluded': excluded,
                           'payload': payload, 'signature': _sign(payload)})
        return
    if params.get('operation') != 'send':
        raise error('Action invalide.', 422)
    _post(handler, state)
    payload = params.get('payload', '')
    if params.get('signature') != _sign(payload):
        raise error('Aperçu invalide. Rouvrez l’action.', 403)
    plan, member = json.loads(payload), int(params.get('user_id') or 0)
    if member not in [item['user_id'] for item in plan['items']]:
        raise error('Destinataire absent de l’aperçu.', 403)
    attempts = state['EVALUATION_RESENDS']
    attempts.setdefault((plan['operation'], member), {'phase': 'accepted', 'message': 'Accepté par WhatsApp.'})
    handler.send_json(attempts[(plan['operation'], member)])


ROOM_PALETTE = ['#dbeafe', '#dcfce7', '#fef3c7', '#fae8ff', '#fee2e2', '#cffafe', '#ede9fe', '#fce7f3']


def _confirmed(state, record_id):
    return [row['id'] for row in state['LEADS'] if row.get('whatsapp_edition_id') == record_id and row.get('item_type') == 'group_trip'
            and row.get('status') == 'confirmed' and row.get('post_status') != 'trash']


def _number(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def _clean_rooms(state, record_id, rooms):
    """sanitize_edition_rooming_rooms: 1 to 50 places, unique ids, confirmed travellers only, each once and within the places."""
    confirmed, used, assigned, clean = set(_confirmed(state, record_id)), set(), set(), []
    for index, room in enumerate(rooms if isinstance(rooms, list) else []):
        capacity = min(_number(room.get('capacity')), 50) if isinstance(room, dict) else 0
        if capacity <= 0:
            continue
        room_id = re.sub(r'[^a-z0-9_-]', '', str(room.get('id', '')).lower()) or f'room_{index + 1}_{uuid.uuid4().hex[:8]}'
        while room_id in used:
            room_id += '_x'
        used.add(room_id)
        leads = []
        for lead in map(_number, room.get('lead_ids') or []):
            if lead <= 0 or lead not in confirmed or lead in assigned:
                continue
            if len(leads) >= capacity:
                break
            leads.append(lead)
            assigned.add(lead)
        color = str(room.get('color', ''))
        clean.append({'id': room_id, 'title': str(room.get('title', '')).strip() or f'Chambre {len(clean) + 1}', 'capacity': capacity,
                      'color': color if re.fullmatch(r'#[0-9a-fA-F]{6}', color) else ROOM_PALETTE[len(clean) % len(ROOM_PALETTE)],
                      'position': _number(room['position']) if 'position' in room else len(clean), 'lead_ids': leads})
    return clean


def _rooming(state, record_id):
    rooms = state['EDITION_ROOMING'][record_id] = _clean_rooms(state, record_id, state['EDITION_ROOMING'].get(record_id, []))
    confirmed, assigned, people = _confirmed(state, record_id), [lead for room in rooms for lead in room['lead_ids']], {row['id']: row for row in state['LEADS']}
    return {'rooming': {'rooms': rooms, 'confirmed_lead_ids': confirmed, 'assigned_lead_ids': assigned,
                        'unassigned_lead_ids': [lead for lead in confirmed if lead not in assigned],
                        'dispatching_from_placement': bool(state.get('EDITION_ROOMS', {}).get(record_id))},
            'leads': [{'id': lead, 'first_name': people[lead]['first_name'], 'last_name': people[lead]['last_name'],
                       'age': people[lead]['age'], 'sex': people[lead]['sex']} for lead in confirmed]}


def handle(handler, params, state):
    action, error = params.get('action'), state['PreviewError']
    if action == 'triplan_team_evaluation_resend':
        _resend(handler, params, state)
        return True
    if action in ('get_edition_rooming', 'save_edition_rooming'):
        record_id = _number(params.get('edition_id'))
        if record_id not in state['EDITIONS']:
            raise error('Edition introuvable', 404)
        state.setdefault('EDITION_ROOMING', {})
        if action == 'get_edition_rooming':
            handler.send_json(_rooming(state, record_id))
            return True
        _post(handler, state)
        state['verify_claims'](params, [record_id])
        state['EDITION_ROOMING'][record_id] = _clean_rooms(state, record_id, json.loads(params.get('rooms') or '[]'))
        handler.send_json({'message': 'Rooming sauvegarde', **_rooming(state, record_id)}, revisions=state['touch']([record_id]))
        return True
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
