"""In-memory « Clés API & intégrations » (#666 part 1) for the loopback CRM Next preview. Synthetic data only.

Shapes follow CrmNextApiKeys (triplan_next_api_keys: read, save) and the classic triplan_test_payzone_connection. The
registry is the classic one (providers, sections, labels, notes, patterns); values are fakes: some keys have a CRM value,
some only a secrets.php fallback, some nothing. A secret's value is never sent. Saving applies ApiKeysAdmin::apply's
rules: identifiers checked before anything is written (Google client ID, GA4, GTM, Payzone address: staging accepts
only the sandbox), blank secrets kept, « Effacer » back to the fallback, named Meta keys (revision, name, account,
token; one primary key), the Meta sync frequency, the audiences (off outside production, as here), the Google
reviews settings and the selection of the chosen level. « Enregistrer et tester » counts the reviews when a key is
configured. The Payzone test connects when the caller and its secret are saved.
"""
import copy
import json
import re
import secrets

SANDBOX = 'https://payment-sandbox.payzone.ma'
UI = {
    'Google': ('fa-brands fa-google', 'Connexion au site, services Cloud, mesure d’audience et avis clients.'),
    'Meta': ('fa-brands fa-meta', 'Pixel, Conversions API, Marketing API et WhatsApp Cloud API.'),
    'Microsoft Clarity': ('fa-solid fa-arrow-pointer', 'Lecture des sessions, défilement et clics frustrés pour « Comportement des visiteurs ».'),
    'TikTok': ('fa-brands fa-tiktok', 'Pixel publicitaire et transmission serveur des événements.'),
    'Firebase': ('fa-solid fa-fire', 'Notifications push via Firebase Cloud Messaging.'),
    'Payzone': ('fa-solid fa-credit-card', 'Checkout et configuration des remboursements par API.'),
}
DESCRIPTIONS = {
    'Google|Authentification Google': 'Identifiants OAuth Web propres à l’environnement de staging.',
    'Google|Google Cloud': 'Clés et points d’accès utilisés par Maps, Places et Google Sheets.',
    'Google|Google Analytics': 'Mesure des visites sur les pages publiques, hors sessions CRM.',
    'Meta|Pixel & Conversions API': 'Mesure navigateur et envoi serveur des conversions.',
    'Meta|Marketing API': 'Synchronisation des dépenses publicitaires et du coût par lead.',
    'Meta|WhatsApp Cloud API': 'Envoi des messages et validation sécurisée du webhook Meta.',
}
CONTEXTS = {'Meta|WhatsApp Cloud API': 'webhook', 'Google|Google Analytics': 'analytics', 'Meta|Marketing API': 'meta-ads', 'Payzone|Remboursements': 'payzone'}
# (provider, key, label, section, flags, extra): flags s = secret, e = editable.
REGISTRY = [
    ('GREEN-API', 'GREEN_API_URL', 'apiUrl', '', 'e', {'placeholder': 'https://7103.api.greenapi.com', 'note': 'URL de l’instance GREEN-API, sans chemin. Administration des groupes uniquement.'}),
    ('GREEN-API', 'GREEN_API_INSTANCE_ID', 'idInstance', '', 'e', {}),
    ('GREEN-API', 'GREEN_API_TOKEN', 'apiTokenInstance', '', 'se', {'note': 'Secret conservé côté serveur. Les invitations individuelles utilisent l’expéditeur Meta existant.'}),
    ('Google', 'TRIPLAN_GOOGLE_CLIENT_ID', 'Client ID OAuth Web', 'Authentification Google', 'e',
     {'pattern': r'[A-Za-z0-9._-]+\.apps\.googleusercontent\.com', 'title': 'Utilisez l’identifiant OAuth Web terminé par .apps.googleusercontent.com.', 'placeholder': '123456789-abc.apps.googleusercontent.com'}),
    ('Google', 'TRIPLAN_GOOGLE_CLIENT_SECRET', 'Client secret OAuth Web', 'Authentification Google', 'se', {}),
    ('Google', 'GOOGLE_MAPS_API_KEY', 'Clé API Google Maps', 'Google Cloud', 'e', {'note': 'Maps, Places et la recherche d’adresses.'}),
    ('Google', 'GOOGLE_SHEETS_ENDPOINT', 'Point d’accès Google Sheets', 'Google Cloud', 'e', {}),
    ('Google', 'GOOGLE_ANALYTICS_MEASUREMENT_ID', 'ID de mesure GA4', 'Google Analytics', 'e',
     {'pattern': '[Gg]-[A-Za-z0-9]+', 'title': 'Utilisez un ID de mesure GA4 au format G-XXXXXXXXXX.', 'placeholder': 'G-XXXXXXXXXX'}),
    ('Google', 'GOOGLE_ANALYTICS_API_SECRET', 'Secret API Measurement Protocol', 'Google Analytics', 'se', {}),
    ('Google', 'GOOGLE_TAG_MANAGER_CONTAINER_ID', 'ID de conteneur GTM', 'Google Tag Manager', 'e',
     {'pattern': '[Gg][Tt][Mm]-[A-Za-z0-9]+', 'title': 'Utilisez un ID de conteneur au format GTM-XXXXXXX.', 'placeholder': 'GTM-XXXXXXX',
      'note': 'Chargé sur le site public après « Accepter » sur le bandeau cookies, jamais pour l’équipe ni dans le CRM. Vide : GTM désactivé.'}),
    ('Microsoft Clarity', 'CLARITY_DATA_EXPORT_TOKEN', 'Jeton API Data Export', 'Data Export', 'se',
     {'note': 'Clarity → Paramètres → Data Export → Générer un jeton (administrateur du projet). Lecture seule, 10 appels par jour.'}),
    ('Meta', 'META_PIXEL_ID', 'Pixel ID', 'Pixel & Conversions API', 'e', {}),
    ('Meta', 'META_CAPI_DATASET_ID', 'Dataset ID', 'Pixel & Conversions API', 'e', {}),
    ('Meta', 'META_CAPI_ACCESS_TOKEN', 'Jeton Conversions API', 'Pixel & Conversions API', 'se', {}),
    ('Meta', 'META_TEST_EVENT_CODE', 'Code d’événement de test', 'Pixel & Conversions API', 'e', {}),
    ('Meta', 'META_AD_ACCOUNT_ID', 'Compte publicitaire', 'Marketing API', 'e', {}),
    ('Meta', 'META_ADS_ACCESS_TOKEN', 'Jeton Marketing API', 'Marketing API', 'se', {}),
    ('Meta', 'META_WHATSAPP_PHONE_NUMBER_ID', 'Phone number ID', 'WhatsApp Cloud API', 'e', {}),
    ('Meta', 'META_WHATSAPP_ACCESS_TOKEN', 'Jeton WhatsApp', 'WhatsApp Cloud API', 'se', {}),
    ('Meta', 'META_WHATSAPP_VERIFY_TOKEN', 'Verify token', 'WhatsApp Cloud API', 'se', {}),
    ('Meta', 'META_WHATSAPP_VERIFICATION_TEMPLATE', 'Modèle de vérification du téléphone', 'WhatsApp Cloud API', '', {}),
    ('TikTok', 'TIKTOK_PIXEL_ID', 'Pixel ID', 'Mesure & Events API', 'e', {}),
    ('TikTok', 'TIKTOK_ACCESS_TOKEN', 'Access Token', 'Mesure & Events API', 'se', {}),
    ('Amazon SES', 'SES_SMTP_USERNAME', 'Identifiant SMTP', 'Envoi des emails', 'e', {'note': 'Identifiant SMTP SES (pas la clé d’accès AWS). Réglages dans Marketing › Réglages marketing.'}),
    ('Amazon SES', 'SES_SMTP_PASSWORD', 'Mot de passe SMTP', 'Envoi des emails', 'se', {'note': 'Conservé côté serveur et jamais renvoyé au navigateur.'}),
    ('Firebase', 'FCM_PROJECT_ID', 'Project ID', 'Cloud Messaging (FCM)', 'e', {}),
    ('Firebase', 'FCM_SERVICE_ACCOUNT_PATH', 'Chemin du compte de service', 'Cloud Messaging (FCM)', '', {'note': 'Fichier JSON sur le serveur — géré dans secrets.php.'}),
    ('Payzone', 'PAYZONE_MERCHANT', 'Merchant', 'Paiement', '', {}),
    ('Payzone', 'PAYZONE_SECRET_KEY', 'Secret Key', 'Paiement', 's', {}),
    ('Payzone', 'PAYZONE_URL', 'URL', 'Paiement', '', {}),
    ('Payzone', 'PAYZONE_API_URL', 'URL API', 'Remboursements', 'e', {'placeholder': SANDBOX, 'note': 'Sandbox par défaut. Sur staging, seule https://payment-sandbox.payzone.ma est autorisée.'}),
    ('Payzone', 'PAYZONE_API_CALLER', 'Caller Name', 'Remboursements', 'e', {'note': 'Identifiant API fourni par Payzone pour ce compte marchand et cet environnement.'}),
    ('Payzone', 'PAYZONE_API_SECRET', 'Caller Password / secret HMAC', 'Remboursements', 'se', {'note': 'Secret API distinct de la Secret Key du checkout et de la Notification Key.'}),
]
OPTIONS = {'TRIPLAN_GOOGLE_CLIENT_ID': '900000000001-preview.apps.googleusercontent.com', 'GOOGLE_ANALYTICS_MEASUREMENT_ID': 'G-PREVIEW01',
           'META_PIXEL_ID': '100000000000001', 'META_WHATSAPP_VERIFY_TOKEN': 'fictif-verify', 'TIKTOK_PIXEL_ID': 'CPREVIEW0001',
           'PAYZONE_API_URL': SANDBOX, 'PAYZONE_API_CALLER': 'triplan-preview', 'SES_SMTP_USERNAME': 'AKIAPREVIEW'}
FALLBACKS = {'GOOGLE_MAPS_API_KEY': 'AIzaPreviewFallbackKey', 'TRIPLAN_GOOGLE_CLIENT_SECRET': 'fictif', 'META_CAPI_ACCESS_TOKEN': 'fictif',
             'META_WHATSAPP_ACCESS_TOKEN': 'fictif', 'META_WHATSAPP_VERIFICATION_TEMPLATE': 'triplan_verification', 'PAYZONE_MERCHANT': 'PREVIEW-MERCHANT',
             'PAYZONE_SECRET_KEY': 'fictif', 'PAYZONE_URL': 'https://payment-sandbox.payzone.ma/pwthree/launch', 'FCM_SERVICE_ACCOUNT_PATH': '/srv/secrets/fcm-preview.json',
             'META_PIXEL_ID': '100000000000000', 'SES_SMTP_PASSWORD': 'fictif'}
SECRET_OPTIONS = {'PAYZONE_API_SECRET', 'GREEN_API_TOKEN'}
AUTHORS = ['Salma B.', 'Youssef A.', 'Imane K.', 'Hamza R.', 'Nadia E.', 'Omar T.', 'Sara M.', 'Mehdi L.', 'Khadija O.', 'Anas Z.', 'Lina F.', 'Reda C.']
TEXTS = ['Organisation impeccable du début à la fin, guide attentif et groupe très sympathique.', 'Un week-end magique dans le désert, je recommande vivement !',
         'Très bon rapport qualité-prix, transport confortable et programme respecté.', 'Accompagnateurs aux petits soins, ambiance familiale.',
         'Deuxième voyage avec Triplan et toujours aussi satisfaite.', '']
DESTINATIONS = [(101, 'Merzouga & désert'), (102, 'Chefchaouen'), (103, 'Imlil & Toubkal'), (104, 'Dakhla'), (105, 'Essaouira')]
ACTIVITIES = [(201, 'Quad à Agafay'), (202, 'Rafting Bin El Ouidane'), (203, 'Parapente Aglou')]


def seed(state):
    if 'api_keys' in state:
        return
    state['api_keys'] = {
        'options': dict(OPTIONS), 'secrets': set(SECRET_OPTIONS),
        'meta': {'revision': 'rev-1', 'primary': 'main', 'profiles': {
            'main': {'id': 'main', 'label': 'Compte principal', 'account_id': 'act_100200300', 'token': 'fictif'},
            'events': {'id': 'events', 'label': 'Événements entreprise', 'account_id': 'act_400500600', 'token': 'fictif'}}},
        'frequency': 'daily', 'audiences': False,
        'reviews': {'api_key': '', 'place_id': '', 'language': '', 'region': '', 'frequency': 'weekly',
                    'layers': {'site': ['rv-1', 'rv-3', 'rv-4'], 'destination:101': ['rv-2']}},
    }


def _flags(entry):
    return 's' in entry[4], 'e' in entry[4]


def _source(store, key, editable):
    option, fallback = store['options'].get(key, ''), FALLBACKS.get(key, '')
    if key in store['secrets']:
        option = 'set'
    if editable and option:
        return 'option'
    if fallback:
        return 'secrets'
    return 'option' if option else 'none'


def _field(store, entry):
    _provider, key, label, _section, _flags_text, extra = entry
    secret, editable = _flags(entry)
    option = 'set' if key in store['secrets'] else store['options'].get(key, '')
    fallback = FALLBACKS.get(key, '')
    source = _source(store, key, editable)
    field = {'key': key, 'label': label, 'secret': secret, 'editable': editable, 'source': source, 'note': extra.get('note', ''),
             'pattern': extra.get('pattern', ''), 'title': extra.get('title', ''), 'upper': key in ('GOOGLE_ANALYTICS_MEASUREMENT_ID', 'GOOGLE_TAG_MANAGER_CONTAINER_ID'),
             'hasOption': bool(option), 'hasFallback': bool(fallback)}
    if secret:
        return field
    field['value'] = store['options'].get(key, '') if editable else fallback
    field['placeholder'] = fallback if source == 'secrets' else extra.get('placeholder', '')
    return field


def _reviews(store):
    items = [{'key': 'rv-%d' % (index + 1), 'author': author, 'rating': 5 if index % 4 else 4, 'excerpt': TEXTS[index % len(TEXTS)] or 'Avis publié sur Google.',
              'relative': 'il y a %d semaines' % (index + 1)} for index, author in enumerate(AUTHORS)]
    reviews = store['reviews']
    has_key = bool(reviews['api_key'].strip() or FALLBACKS.get('GOOGLE_MAPS_API_KEY'))
    return {'apiKey': reviews['api_key'], 'placeId': reviews['place_id'], 'defaultPlaceId': 'ChIJPreviewDefaultPlace', 'language': reviews['language'], 'region': reviews['region'],
            'frequency': reviews['frequency'], 'frequencies': [{'key': 'daily', 'label': 'Quotidienne'}, {'key': 'weekly', 'label': 'Hebdomadaire'}, {'key': 'monthly', 'label': 'Tous les 30 jours'}],
            'nextRun': '15 décembre 2026 - 03:00' if has_key else '',
            'status': {'connected': True, 'hasKey': has_key, 'count': len(items), 'rating': 4.9, 'total': 1284, 'lastFetch': '8 décembre 2026 - 03:00'},
            'items': items, 'layers': copy.deepcopy(reviews['layers']),
            'destinations': [{'id': key, 'title': title} for key, title in DESTINATIONS], 'activities': [{'id': key, 'title': title} for key, title in ACTIVITIES]}


def payload(state):
    store = state['api_keys']
    providers, order = [], []
    for entry in REGISTRY:
        if entry[0] not in order:
            order.append(entry[0])
    for name in order:
        entries = [entry for entry in REGISTRY if entry[0] == name]
        sections = []
        for entry in entries:
            section = entry[3] or 'Configuration'
            if section not in [item['name'] for item in sections]:
                context = CONTEXTS.get(name+'|'+section, '')
                sections.append({'name': section, 'description': DESCRIPTIONS.get(name+'|'+section, ''), 'context': context, 'fields': []})
            current = next(item for item in sections if item['name'] == section)
            if current['context'] != 'meta-ads':
                current['fields'].append(_field(store, entry))
        icon, description = UI.get(name, ('fa-solid fa-plug', 'Configuration du service connecté.'))
        providers.append({'name': name, 'icon': icon, 'description': description, 'count': len(entries), 'sections': sections})
    meta = store['meta']
    keys = [{'id': key, 'label': profile['label'], 'account_id': profile['account_id'], 'primary': key == meta['primary'], 'configured': bool(profile['token'] and profile['account_id'])}
            for key, profile in meta['profiles'].items()]
    return {'canEdit': True, 'providers': providers, 'webhookUrl': 'https://staging.triplan.ma/wp-json/triplan/v1/whatsapp/webhook',
            'links': {'ga4Loader': '/CRM/ga4-loader', 'metaLoader': '/CRM/meta-campaign-loader'},
            'metaAds': {'frequency': store['frequency'], 'frequencies': [{'key': 'hourly', 'label': 'Toutes les heures'}, {'key': 'daily', 'label': 'Quotidienne'}, {'key': 'weekly', 'label': 'Hebdomadaire'}, {'key': 'monthly', 'label': 'Tous les 30 jours'}],
                        'nextRun': '15 décembre 2026 - 02:00' if meta['primary'] else '', 'revision': meta['revision'], 'keys': keys},
            'audiences': {'enabled': store['audiences'], 'production': False, 'scheduled': False, 'nextRun': '',
                          'last': {'at': '2 décembre 2026 - 04:00', 'ok': True, 'message': '', 'counts': {'past_travellers': 1840, 'booked_customers': 312}}},
            'reviews': _reviews(store), 'payzone': {'nonce': state['NONCE']}}  # The preview checks one nonce for every request.


class Refused(Exception):
    """A 422 answer carrying the field to fix, as CrmNextApiKeys sends it."""
    def __init__(self, code, field, message):
        super().__init__(message)
        self.data = {'message': message, 'code': code, 'field': field}


def _save_meta(store, rows, primary, revision, error):
    meta = store['meta']
    if meta['revision'] != revision:
        raise error('La liste des clés a changé. Actualisez la page avant de réessayer.', 422)
    profiles = {}
    for key, row in rows.items():
        if not isinstance(row, dict) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', str(key)):
            raise error('Clé Meta invalide.', 422)
        if row.get('remove'):
            continue
        label, account, token = str(row.get('label', '')).strip(), str(row.get('account_id', '')).strip(), str(row.get('token', '')).strip()
        if not label and not account and not token and key not in meta['profiles']:
            continue
        match = re.fullmatch(r'(?:act_)?([0-9]{1,32})', account)
        token = token or meta['profiles'].get(key, {}).get('token', '')
        if not label or len(label) > 120 or not match or not token:
            raise error('Chaque clé doit avoir un nom, un compte publicitaire valide et un jeton. Un jeton vide conserve la valeur enregistrée.', 422)
        profiles[key] = {'id': key, 'label': label, 'account_id': 'act_'+match.group(1), 'token': token}
    if profiles and primary not in profiles:
        raise error('Sélectionnez une seule clé principale parmi les clés conservées.', 422)
    return {'revision': 'rev-'+secrets.token_hex(4), 'primary': primary if profiles else '', 'profiles': profiles}


def _save(state, params, error):
    store = state['api_keys']
    try:
        form = json.loads(params.get('payload') or '')
    except ValueError:
        form = None
    if not isinstance(form, dict):
        raise error('Formulaire invalide. Actualisez la page puis réessayez.', 422)
    values, clears = form.get('keys') or {}, form.get('keys_clear') or {}
    def refuse(code, field, message):
        raise Refused(code, field, message)
    client = str(values.get('TRIPLAN_GOOGLE_CLIENT_ID', '')).strip()
    if client and not re.fullmatch(r'[A-Za-z0-9._-]+\.apps\.googleusercontent\.com', client):
        refuse('invalid_google_client_id', 'TRIPLAN_GOOGLE_CLIENT_ID', 'Le Client ID Google est invalide. Utilisez l’identifiant OAuth Web terminé par .apps.googleusercontent.com.')
    ga4 = str(values.get('GOOGLE_ANALYTICS_MEASUREMENT_ID', '')).strip().upper()
    if ga4 and not re.fullmatch(r'G-[A-Z0-9]+', ga4):
        refuse('invalid_ga4_measurement_id', 'GOOGLE_ANALYTICS_MEASUREMENT_ID', 'L’ID Google Analytics est invalide. Utilisez le format GA4 G-XXXXXXXXXX.')
    gtm = str(values.get('GOOGLE_TAG_MANAGER_CONTAINER_ID', '')).strip().upper()
    if gtm and not re.fullmatch(r'GTM-[A-Z0-9]+', gtm):
        refuse('invalid_gtm_container_id', 'GOOGLE_TAG_MANAGER_CONTAINER_ID', 'L’ID Google Tag Manager est invalide. Utilisez le format GTM-XXXXXXX.')
    url = str(values.get('PAYZONE_API_URL', '')).strip().rstrip('/')
    if url and url != SANDBOX:
        refuse('invalid_payzone_api_url', 'PAYZONE_API_URL', 'Adresse API Payzone invalide. Sur staging, utilisez https://payment-sandbox.payzone.ma.')
    if url:
        values['PAYZONE_API_URL'] = url
    if 'meta_keys_revision' in form:
        try:
            meta = _save_meta(store, form.get('meta_profiles') or {}, str(form.get('meta_primary', '')), str(form.get('meta_keys_revision', '')), error)
        except Exception as failure:  # PreviewError: the same answer as ApiKeysAdmin's invalid_meta_keys.
            refuse('invalid_meta_keys', 'meta', getattr(failure, 'message', None) or (failure.args[0] if failure.args else 'Vérifiez les clés Meta.'))
        store['meta'] = meta
    for entry in REGISTRY:
        key = entry[1]
        secret, editable = _flags(entry)
        if not editable or key in ('META_AD_ACCOUNT_ID', 'META_ADS_ACCESS_TOKEN'):
            continue
        if secret and clears.get(key):
            store['secrets'].discard(key)
            continue
        if key not in values:
            continue
        value = str(values[key]).strip()
        if key in ('GOOGLE_ANALYTICS_MEASUREMENT_ID', 'GOOGLE_TAG_MANAGER_CONTAINER_ID'):
            value = value.upper()
        if secret:
            if value:
                store['secrets'].add(key)
            continue
        if value:
            store['options'][key] = value
        else:
            store['options'].pop(key, None)
    reviews = store['reviews']
    for name, field in (('google_api_key', 'api_key'), ('google_place_id', 'place_id'), ('google_language', 'language'), ('google_region', 'region')):
        reviews[field] = str(form.get(name, '')).strip()
    reviews['frequency'] = form.get('google_reviews_frequency') if form.get('google_reviews_frequency') in ('daily', 'weekly', 'monthly') else 'weekly'
    if 'google_review_scope' in form:
        chosen = [str(key) for key in form.get('google_review_keys') or [] if str(key)]
        if chosen:
            reviews['layers'][str(form['google_review_scope'])] = chosen
        else:
            reviews['layers'].pop(str(form['google_review_scope']), None)
    store['frequency'] = form.get('meta_ads_frequency') if form.get('meta_ads_frequency') in ('hourly', 'daily', 'weekly', 'monthly') else 'daily'
    store['audiences'] = bool(form.get('meta_audiences_enabled'))
    tested = None
    if form.get('tp_google_action') == 'test':
        tested = len(AUTHORS) if (reviews['api_key'] or FALLBACKS.get('GOOGLE_MAPS_API_KEY')) else 0
    return {'tested': tested, 'state': payload(state)}


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_api_keys', 'triplan_test_payzone_connection'):
        return False
    seed(state)
    error = state['PreviewError']
    if action == 'triplan_test_payzone_connection':
        if handler.command != 'POST':
            raise error('Action inconnue.', 422)
        store = state['api_keys']
        if store['options'].get('PAYZONE_API_CALLER') and 'PAYZONE_API_SECRET' in store['secrets']:
            handler.send_json({'connected': True, 'environment': 'Sandbox', 'message': 'Connexion Payzone Sandbox confirmée. Authentification valide.'})
        else:
            handler.send_json({'connected': False, 'environment': 'Sandbox', 'message': 'Configurez les remboursements dans Configuration > Clés API > Payzone.'})
        return True
    operation = params.get('operation') or 'read'
    if operation == 'read':
        handler.send_json(payload(state))
        return True
    if operation != 'save' or handler.command != 'POST':
        raise error('Action inconnue.', 422)
    try:
        handler.send_json(_save(state, params, error))
    except Refused as refused:
        handler.send_json(refused.data, 422, False)
    return True
