"""In-memory « Options Triplan » (#663) for the loopback CRM Next preview. Synthetic data only.

Shapes follow CrmNextTriplanOptions (triplan_next_triplan_options: read) and what the page saves through: the classic
triplan_wa_group_message (message, checked as InvitationMessage::validate) and the four classic forms. WordPress posts
those to admin-post.php; the preview server answers only admin-ajax.php and needs its nonce, so the read gives that
address and adds `nonce` to each form's hidden fields. Each form then answers like its handler: nothing saved and a bare
error page for a wrong nonce or an invalid single supplement, else the whole form saved (a field left out is deleted,
a blank value brings its default back) and a redirect to the return address with the handler's flag
(booking_advance_saved=1, booking_advance_error=invalid for a missing advance, site_variables_saved=1,
booking_terms_saved=1, legal_notice_saved=1).
"""
import copy
import re

PAGE = '/CRM/triplan-options'
METHODS = ('online', 'transfer')
MODES = ('instant', 'manual_followup')
BANK_DEFAULTS = {'bank_name': 'Banque fictive', 'account_holder': 'Triplan Test SARL', 'rib': '000111222333444555666777', 'iban': 'MA00000111222333444555666777',
                 'reference_prefix': 'TS'}
MESSAGE_VARIABLES = [
    ('current_user_first_name', 'Prénom de la personne qui copie le message'), ('edition_name', 'Titre WhatsApp de la destination, ou son nom'),
    ('edition_date', 'Date de départ (ex. 16 octobre 2026)'), ('lead_first_name', 'Prénom du voyageur'), ('group_link', 'Lien d’invitation du groupe, obligatoire'),
]
DEFAULT_MESSAGE = ('Bonjour {lead_first_name}, c’est {current_user_first_name} de Triplan.\n\nBienvenue pour {edition_name} du {edition_date} !\n\n'
                   'Rejoignez le groupe WhatsApp :\n{group_link}')
VARIABLES = [
    ('company_name', 'Raison sociale', 'Société', 'Triplan Test SARL', False), ('company_ice', 'ICE', 'Société', '000000000000001', False),
    ('company_rc', 'RC', 'Société', '000000 – Ville fictive', False), ('company_if', 'IF', 'Société', '00000001', False), ('company_tp', 'TP', 'Société', '00000002', False),
    ('company_address', 'Adresse', 'Contact', '1, rue de l’Exemple, Ville fictive', True), ('company_phone', 'Téléphone', 'Contact', '+212 6 00 00 00 00', False),
    ('company_email', 'Email', 'Contact', 'contact@example.test', False),
    ('director_name', 'Directeur de publication', 'Direction', 'Personne Fictive', False), ('director_role', 'Qualité du directeur', 'Direction', 'gérant de la société de test', False),
    ('host_name', "Nom de l'hébergeur", 'Hébergement', 'Hébergeur fictif', False), ('host_address', "Adresse de l'hébergeur", 'Hébergement', '2, avenue du Test, Ville fictive', True),
    ('host_website', "Site web de l'hébergeur", 'Hébergement', 'hebergeur.example.test', False),
]
DEFAULT_TERMS = ('<h3>1. Objet</h3><p>Conditions générales de vente <strong>fictives</strong> du test local.</p>'
                 '<h3>2. Paiement</h3><ul><li>Acompte requis pour confirmer.</li><li>Solde le jour du départ.</li></ul>')
DEFAULT_LEGAL = ('<h3>Éditeur du site</h3><p><strong>{{company_name}}</strong><br>{{company_address}}</p><p>ICE : {{company_ice}}<br>Email : {{company_email}}</p>'
                 '<h3>Hébergement</h3><p>{{host_name}}, {{host_address}}</p>')
FORMS = {'triplan_save_booking_advance_options': 'booking_advance_saved', 'triplan_save_site_variables': 'site_variables_saved',
         'triplan_save_booking_terms': 'booking_terms_saved', 'triplan_save_legal_notice': 'legal_notice_saved'}
ACTIONS = ('triplan_next_triplan_options', 'triplan_wa_group_message', *FORMS)


def seed(state):
    if 'triplan_options' in state:
        return
    state['triplan_options'] = {'message': DEFAULT_MESSAGE, 'methods': ['online', 'transfer'], 'mode': 'instant', 'single': '350', 'avance': '500', 'avance_international': '',
                                'bank': {'bank_name': 'Banque fictive du Test'}, 'variables': {}, 'terms': '', 'legal': ''}


def _form(state, action):
    # The admin-ajax address and its nonce stand in for admin-post.php in the preview (see the module docstring).
    return {'canEdit': True, 'url': '/wp-admin/admin-ajax.php', 'fields': {'_wpnonce': 'preview-' + action, 'action': action, 'redirect_to': PAGE, 'nonce': state['NONCE']},
            'saved': FORMS[action], 'error': 'booking_advance_error' if action == 'triplan_save_booking_advance_options' else ''}


def payload(state):
    saved = state['triplan_options']
    groups = []
    for key, label, group, default, multiline in VARIABLES:
        if not groups or groups[-1]['label'] != group:
            groups.append({'label': group, 'fields': []})
        value = saved['variables'].get(key, '')
        groups[-1]['fields'].append({'key': key, 'label': label, 'multiline': multiline, 'value': value if value.strip() else default})
    bank = {key: (saved['bank'].get(key, '').strip() or default) for key, default in BANK_DEFAULTS.items()}
    return copy.deepcopy({
        'links': {'editions': '/CRM/editions', 'destinations': '/CRM/destination'},
        'whatsapp': {'canEdit': True, 'message': saved['message'], 'variables': [{'key': key, 'label': label} for key, label in MESSAGE_VARIABLES]},
        'payment': {**_form(state, 'triplan_save_booking_advance_options'), 'methods': saved['methods'], 'transferMode': saved['mode'], 'singleSupplement': saved['single'],
                    'avance': saved['avance'], 'avanceInternational': saved['avance_international'], 'bank': bank},
        'variables': {**_form(state, 'triplan_save_site_variables'), 'groups': groups},
        'terms': {**_form(state, 'triplan_save_booking_terms'), 'content': saved['terms'] or DEFAULT_TERMS},
        'legal': {**_form(state, 'triplan_save_legal_notice'), 'content': saved['legal'] or DEFAULT_LEGAL},
    })


def validate_message(message, error):
    message = message.strip()
    if not message or len(message) > 4000 or '{group_link}' not in message:
        raise error('Le message doit contenir {group_link} et ne pas dépasser 4 000 caractères.', 422)
    known = [key for key, _label in MESSAGE_VARIABLES]
    for name in re.findall(r'\{([^{}]+)\}', message):
        if name not in known:
            raise error('Variable inconnue : {' + name + '}.', 422)
    return message


def redirect(handler, location):
    handler.send_response(302)
    handler.send_header('Location', location)
    handler.send_header('Content-Length', '0')
    handler.end_headers()


def die(handler, status, message):
    """wp_die(): a bare HTML page, nothing saved."""
    body = ('<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Erreur</title><p>' + message + '</p><p><a href="' + PAGE + '">Retour</a></p></html>').encode('utf-8')
    handler.send_response(status)
    handler.send_header('Content-Type', 'text/html; charset=utf-8')
    handler.send_header('Content-Length', str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def _number(value):
    value = value.strip()
    try:
        number = float(value)
    except ValueError:
        return None
    return number if number == number and number not in (float('inf'), float('-inf')) else None


def _amount(value):
    """SingleRoomSupplement::amount(): blank is unset, else a number of at least 0."""
    if value.strip() == '':
        return ''
    number = _number(value)
    if number is None or number < 0:
        raise ValueError('Le supplément chambre single doit être un montant positif ou nul.')
    return format(round(number, 2), 'g')


def save_form(handler, params, state):
    action = params['action']
    saved = state['triplan_options']
    if params.get('_wpnonce') != 'preview-' + action:
        die(handler, 403, 'Le lien que vous avez suivi a expiré.')
        return
    target = params.get('redirect_to') or PAGE
    if not target.startswith('/') or target.startswith('//'):
        target = PAGE
    flag = FORMS[action] + '=1'
    if action == 'triplan_save_booking_advance_options':
        try:
            single = _amount(params.get('group_trip_single_supplement', '')) if 'group_trip_single_supplement' in params else None
        except ValueError as problem:
            die(handler, 500, str(problem))
            return
        national = _number(params.get('avance', ''))
        if national is None:
            redirect(handler, target + ('&' if '?' in target else '?') + 'booking_advance_error=invalid')
            return
        international = _number(params.get('avance_international', ''))
        saved['avance'] = str(max(0, round(national)))
        saved['avance_international'] = '' if international is None else str(max(0, round(international)))
        if single is not None:
            saved['single'] = single
        saved['bank'] = {key: params.get('bank_transfer[' + key + ']', '').strip() for key in BANK_DEFAULTS}
        # payment_methods[0], payment_methods[1]… (or payment_methods[]) as PHP reads them into one array.
        sent = [value for key, value in params.items() if key.startswith('payment_methods[')]
        saved['methods'] = [method for method in METHODS if method in sent]
        saved['mode'] = params.get('bank_transfer_mode') if params.get('bank_transfer_mode') in MODES else 'instant'
    elif action == 'triplan_save_site_variables':
        # Like SiteVariables::handleSave(): only the keys posted are kept.
        saved['variables'] = {key: params['vars[' + key + ']'].strip() for key, *_rest in VARIABLES if 'vars[' + key + ']' in params}
    elif action == 'triplan_save_booking_terms':
        saved['terms'] = params.get('triplan_booking_terms_cgv', '')
    else:
        saved['legal'] = params.get('triplan_legal_notice', '')
    redirect(handler, target + ('&' if '?' in target else '?') + flag)


def handle(handler, params, state):
    action = params.get('action')
    if action not in ACTIONS:
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_next_triplan_options':
        if (params.get('operation') or 'read') != 'read':
            raise error('Action inconnue.', 422)
        handler.send_json(payload(state))
        return True
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    if action == 'triplan_wa_group_message':
        message = validate_message(params.get('message', ''), error)
        state['triplan_options']['message'] = message
        handler.send_json({'message': message})
        return True
    save_form(handler, params, state)
    return True
