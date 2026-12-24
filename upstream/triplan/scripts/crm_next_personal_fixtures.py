"""Synthetic personal-page data: no accounts, messages or WordPress writes.

« Mon calendrier » follows the module's contract, an application's dated sessions; the samples are neutral (#1303). An
application replaces them with configure() in the preview (Triplan's: scripts/crm_next_triplan_samples.py).
"""
from copy import deepcopy
from datetime import date, timedelta
import time


SESSIONS = [(4, 'Atelier — démonstration', '#147c8b'), (13, 'Séminaire — démonstration', '#3960b0'), (23, 'Formation — démonstration', '#8c5b36')]  # (day, title, colour)
OPTIONS = [{'label': 'Site', 'values': ['Casablanca', 'Rabat']}]
DETAILS = {'Responsables': 'Sara Exemple', 'Salle': 'Salle exemple · Confirmée · 24 places', 'Matériel': 'Projecteur exemple · Confirmé'}
PARTICIPANT = {'dispatching_text': 'Groupe exemple', 'client_note': 'Personne fictive.'}


def seed_personal(stores):
    stores.setdefault('PERSONAL_PROFILE', {
        'id': 900001, 'firstName': 'Sara', 'lastName': 'Exemple', 'login': 'sara.demo',
        'name': 'Sara Exemple', 'passwordNonce': 'preview-password-nonce', 'whatsappReady': True,
        'phoneCountries': [{'code': '+212', 'country': 'Maroc'}, {'code': '+33', 'country': 'France'}, {'code': '+39', 'country': 'Italie'}],
        'channels': {'email': {'value': 'sara@example.test', 'verified': True, 'pending': {}},
                     'phone': {'value': '+212600000001', 'verified': True, 'pending': {}}},
    })
    if 'PERSONAL_EDITIONS' not in stores:
        today = date.today().replace(day=1)
        stores['PERSONAL_EDITIONS'] = {910001 + index: {
            'id': 910001 + index, 'title': title, 'short_title': title,
            'start': (today + timedelta(days=offset)).isoformat(), 'end': (today + timedelta(days=offset+3)).isoformat(),
            'status': 'available', 'status_label': 'En vente', 'color': color,
            'places': 24, 'reservations': 18, 'confirmed': 16, 'new': 2, 'not_paid': 3,
            'available': 8, 'available_insite': 6, 'price': 1200, 'advance_override': 500,
            'singleSupplement': 300, 'featured': index == 0, 'effective_payment_methods': ['online', 'bank_transfer'],
            'customOptions': deepcopy(OPTIONS), 'guids': 'Sara Exemple',
            'notes': 'Données fictives du calendrier personnel.',
            'readOnlyDetails': dict(DETAILS),
            'canReadParticipants': True,
        } for index, (offset, title, color) in enumerate(SESSIONS)}


def handle_personal(params, stores):
    """Return a data payload; preview server wraps the WordPress success envelope."""
    seed_personal(stores)
    error = stores.get('PreviewError', ValueError)
    if any(key in params for key in ('user_id', 'user', 'scope')):
        raise error('Cette page est réservée à votre compte.', 422)
    action, operation = params.get('action', 'triplan_next_personal'), params.get('operation', '')
    profile = stores['PERSONAL_PROFILE']
    if action == 'triplan_next_personal':
        if operation == 'profile':
            return deepcopy(profile)
        if operation == 'calendar':
            start, end = date.fromisoformat(params['start']), date.fromisoformat(params['end'])
            if end < start:
                raise error('Période invalide.', 422)
            return {'rows': [deepcopy(row) for row in stores['PERSONAL_EDITIONS'].values() if start <= date.fromisoformat(row['start']) <= end]}
        if operation in ('edition', 'participants'):
            row = stores['PERSONAL_EDITIONS'].get(int(params.get('id', 0)))
            if not row:
                raise error('Édition indisponible ou affectation retirée.', 403)
            if operation == 'edition':
                return deepcopy(row)
            return {'rows': [{'id': 920001, 'first_name': 'Amina', 'last_name': 'Exemple', 'phone': '+212600000002', 'email': 'amina@example.test', 'status': 'Confirmé', 'payment_status': 'Payé', 'departure': 'Rabat', 'single_status': 'Non demandée', 'custom_options': [], **PARTICIPANT}]}
        if operation == 'locale':
            # Interface language (#1047): the preview offers the locales that have dictionaries.
            if params.get('locale') not in stores['preview_locales']():
                raise error('Langue indisponible.', 422)
            stores['LOCALE_CHOICE']['value'] = params['locale']
            return {'locale': params['locale']}
        if operation == 'password':
            raise error('Démonstration locale : aucun mot de passe réel n’est modifié.', 422)
    if action in ('crm_profile_request', 'crm_profile_cancel', 'crm_profile_confirm_phone'):
        channel = params.get('channel', 'phone')
        if channel not in ('email', 'phone'):
            raise error('Coordonnée invalide.', 422)
        record = profile['channels'][channel]
        if action == 'crm_profile_cancel':
            record['pending'] = {}
        elif action == 'crm_profile_request':
            record['pending'] = {'value': params.get('value', ''), 'state': 'sent', 'expires': int(time.time())+600}
            if channel == 'phone':
                record['pending'].update(challenge='preview-phone-proof', resend_at=int(time.time())+60, attempts_remaining=5)
        else:
            if params.get('challenge') != 'preview-phone-proof' or params.get('code') != '123456':
                raise error('Code de démonstration : 123456.', 422)
            record.update(value=record['pending']['value'], verified=True, pending={})
        return {'message': 'Démonstration locale enregistrée. Aucun message externe envoyé.'}
    raise error('Action personnelle inconnue.', 422)
