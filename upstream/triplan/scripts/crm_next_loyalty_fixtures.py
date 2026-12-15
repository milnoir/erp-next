"""« Fidélité » (#652) for the loopback CRM Next preview: triplan_loyalty_register (LoyaltyRegister::build).

The register reads the same synthetic wallets as the contact card (crm_next_contact_extras_fixtures, #637), so a
cancellation made from the page (tp_loyalty_manage, handled there) shows in both. Synthetic data only; the figures are
plausible, not the production statement (LoyaltyReport::statement).
"""
import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location('crm_next_contact_extras_for_loyalty', Path(__file__).with_name('crm_next_contact_extras_fixtures.py'))
EXTRAS = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(EXTRAS)

TYPES = {'earned': 'Gain', 'spent': 'Dépense', 'refund': 'Restitution', 'historical': 'Dépense historique', 'adjustment': 'Recalcul'}
NONCE = 'preview-loyalty'


def _name(contact):
    return ' '.join(part for part in (contact.get('first_name'), contact.get('last_name')) if part) or 'Contact'


def _row(contact_id, contact, event):
    key, points = event['key'], int(event['points'])
    cancels = key[len('move:c'):] if key.startswith('move:c') else ''
    kind = 'earned' if key.startswith('lot:') else 'refund' if event['source'] == 'Annulation du coupon' else 'spent'
    return {'contact_id': contact_id, 'contact_name': _name(contact), 'created_at': event['created_at'], 'type': kind,
            'type_label': 'Annulation' if cancels else TYPES[kind], 'points': points, 'source': event['source'],
            'reference': event['reference'] if not cancels and event['source'] != 'Annulation du coupon' else '',
            'reason': event['reference'] if cancels or event['source'] == 'Annulation du coupon' else '',
            'remaining': points if kind == 'earned' and event.get('cancel') else (0 if kind == 'earned' else None),
            'expiry': event.get('expiry') or '', 'cancel': event.get('cancel')}


def register(state):
    EXTRAS.seed(state)
    contacts = state['CONTACTS']
    wallets = {contact_id: EXTRAS.account(state, contact_id) for contact_id in sorted(contacts)
               if contact_id == 2001 or int(contacts[contact_id].get('reward_points') or 0) > 0}
    activity = [_row(contact_id, contacts[contact_id], event) for contact_id, wallet in wallets.items() for event in wallet['events']]
    activity.sort(key=lambda row: (row['created_at'], -row['contact_id']), reverse=True)
    for index, row in enumerate(activity):
        row['id'] = index + 1
    ranking = sorted(((contact_id, wallet) for contact_id, wallet in wallets.items() if wallet['events']), key=lambda item: (-item[1]['balance'], item[0]))
    contacts_rows = [{'rank': rank + 1, 'contact_id': contact_id, 'contact_name': _name(contacts[contact_id]), 'balance': wallet['balance'],
                      'schedule': [{'date': event['expiry'], 'points': int(event['points'])} for event in sorted(wallet['events'], key=lambda item: item['expiry'])
                                   if event['key'].startswith('lot:') and event.get('cancel') and event['expiry']]}
                     for rank, (contact_id, wallet) in enumerate(ranking)]
    # The loyalty nonce of LoyaltyRegister::request; the preview accepts its own nonce only.
    return {'activity': activity, 'contacts': contacts_rows, 'can_cancel': True, 'nonce': state.get('NONCE', NONCE)}


def handle(handler, params, state):
    if params.get('action') != 'triplan_loyalty_register':
        return False
    handler.send_json(register(state))
    return True
