"""Synthetic lead record extras for the local CRM Next preview (#632).

Shapes follow get_single_lead (related_product_lead_id/count, loyalty), EditionGroups\\Panels
(triplan_wa_group_read/action/sales) and LoyaltyAdmin (tp_loyalty_manage apply). Nothing here
sends a message or reaches WordPress; state lasts until the preview restarts.
Fixed cases for manual checks: lead 1001 has two activated coupons and a ready WhatsApp group;
lead 1002 already used a coupon; lead 1003 has one coupon; lead 1004's group link is missing.
Group readiness and version come from the edition fixture (#639) so both panels agree; a write
without a lease passes only while nobody holds the lead, as RecordPresence does.
"""
import json

ACTIONS = {'triplan_wa_group_read', 'triplan_wa_group_action', 'triplan_wa_group_sales', 'tp_loyalty_manage'}
SALES = [{'id': 5, 'name': 'Test — Nadia'}, {'id': 6, 'name': 'Test — Omar'}]
COUPONS = {1001: [{'id': 77, 'label': '100 Dhs'}, {'id': 78, 'label': '250 Dhs'}], 1003: [{'id': 79, 'label': '100 Dhs'}], 1101: [{'id': 80, 'label': 'Parapente'}]}
APPLIED = {1002: {'label': '100 Dhs', 'redeemed_at': '2026-11-20 14:05:00', 'gross': 1290.0, 'discount': 100.0, 'total': 1190.0,
                  'points': {'before': 1290, 'after': 1190}}}
GROUPS = {}


def loyalty(row, nonce):
    if row['item_type'] not in ('group_trip', 'activity'):
        return None
    applied = APPLIED.get(row['id'])
    coupons = [] if applied else COUPONS.get(row['id'], [])
    return {'contact_id': row['contact_id'], 'nonce': nonce, 'applied': applied, 'coupons': coupons, 'can_apply': bool(coupons)}


def decorate(result, row, env):
    """Adds the #632 payload keys to a synthetic get_single_lead detail."""
    order = next((other for other in env['LEADS'] if other['item_type'] == 'product' and other.get('related_trip_lead_id') == row['id']), None)
    result['related_product_lead_id'] = order['id'] if order else 0
    result['related_product_count'] = len(order['product_lines']) if order else 0
    result['loyalty'] = loyalty(row, env['NONCE'])
    return result


def state(lead_id):
    return GROUPS.setdefault(lead_id, {'membership': '', 'invited': False, 'sales': 0})


def read(row, env=None):
    group = env['EDITION_WA_FIXTURE'].group(row['whatsapp_edition_id'], env) if env and 'EDITION_WA_FIXTURE' in env else None
    current, ready = state(row['id']), row['id'] != 1004 and (group['ready'] if group else True)
    paid = row['payment_status'] == 'paid'
    joined, absent = current['membership'] == 'joined', current['membership'] == 'absent'
    label = ('Présence confirmée manuellement' if joined else 'À relancer · absence signalée' if absent
             else 'Invitation en cours' if current['invited'] else 'À inviter') if ready else 'Lien du groupe à renseigner'
    reason = ('Enregistrez d’abord le lien du groupe.' if not ready else 'Lead confirmé et payé et édition active requis.' if not paid
              else 'Une invitation est déjà en cours.' if current['invited'] else 'Lien déjà cliqué ou présence confirmée.' if joined else '')
    resolved = current['sales'] or 5
    return {'manual_mode': True, 'kind': 'lead', 'id': row['id'], 'edition_id': row['whatsapp_edition_id'],
            'status': {'manual_mode': True, 'state': current['membership'] or ('queued' if current['invited'] else 'missing'), 'label': label,
                       'ok': joined, 'joined': joined, 'clicked': False, 'pending': current['invited'] and not joined,
                       'awaiting_group': not ready, 'error': '', 'confirmed_at': 1795180800 if joined else 0, 'waiting_for_payment': not paid},
            'sales': {'value': current['sales'], 'id': resolved, 'name': next(user['name'] for user in SALES if user['id'] == resolved),
                      'choices': SALES, 'inherited': current['sales'] == 0, 'can_manage': True, 'reason': ''},
            'invitation': {'can_send': reason == '', 'token': f'test-token-{row["id"]}', 'label': 'Renvoyer le lien' if current['invited'] else 'Envoyer le lien',
                           'reason': reason, 'warning': 'Ce message sera envoyé uniquement au numéro de ce lead.'},
            'group_version': ((group['version'] if group else 'test-v1') if ready else ''), 'can_confirm': ready and paid, 'can_retry': False, 'can_copy': ready and paid}


def handle(handler, params, env):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    if action == 'tp_loyalty_manage' and params.get('operation') != 'apply':
        return False  # Contact wallet operations (#637): crm_next_contact_extras_fixtures.
    error = env['PreviewError']
    lead_id = env['object_id'](params.get('lead_id') if action == 'tp_loyalty_manage' else params.get('record_id'))
    row = next((item for item in env['LEADS'] if item['id'] == lead_id), None)
    if not row:
        raise error('Test local : lead absent.', 404)
    if action == 'tp_loyalty_manage':
        coupon = next((item for item in COUPONS.get(lead_id, []) if str(item['id']) == params.get('coupon_id')), None)
        if not coupon or lead_id in APPLIED or str(row['contact_id']) != params.get('contact_id'):
            raise error('Activez un coupon éligible appartenant à ce voyageur.', 422)
        gross = 1290.0
        discount = 100.0 if coupon['label'] == '100 Dhs' else 250.0
        APPLIED[lead_id] = {'label': coupon['label'], 'redeemed_at': '2026-12-02 10:30:00', 'gross': gross, 'discount': discount,
                            'total': gross - discount, 'points': None}
        env['touch']([lead_id])
        handler.send_json({'lead_html': '', 'contact_html': '', 'message': 'Fidélité mise à jour.', 'balance': 0, 'lead_id': lead_id})
        return True
    if row['item_type'] != 'group_trip':
        raise error('Ce lead n’est pas un voyage de groupe.', 422)
    if action == 'triplan_wa_group_read':
        if params.get('operation') == 'copy':
            if not read(row, env)['can_copy']:
                raise error('Le lead doit avoir un paiement confirmé et une édition active.', 422)
            handler.send_json({'message': f'Bonjour {row["first_name"]}, voici le lien du groupe WhatsApp de ton voyage : https://example.test/groupe-test'})
            return True
        handler.send_json(read(row, env))
        return True
    env.get('verify_claims_or_free', env['verify_claims'])(params, [lead_id])
    current, view = state(lead_id), read(row, env)
    if action == 'triplan_wa_group_sales':
        if int(params.get('expected') or 0) != current['sales']:
            raise error('L’affectation a changé. Actualisez la fiche.', 409)
        current['sales'] = int(params.get('user_id') or 0)
        env['touch']([lead_id])
    elif params.get('operation') == 'invite_customer':
        if not view['invitation']['can_send'] or params.get('expected') != view['invitation']['token']:
            raise error(view['invitation']['reason'] or 'Invitation déjà traitée.', 422)
        current['invited'] = True
    elif params.get('operation') in ('joined', 'absent'):
        if not view['can_confirm'] or params.get('expected') != view['group_version']:
            raise error('Lead confirmé et payé requis.', 422)
        current['membership'] = params['operation']
    else:
        raise error('Choisissez une invitation ou une confirmation de présence.', 422)
    handler.send_json(read(row, env))
    return True
