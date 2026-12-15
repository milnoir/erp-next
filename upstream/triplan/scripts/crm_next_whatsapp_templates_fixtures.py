"""In-memory WhatsApp templates (#966) for the loopback CRM Next preview. Synthetic data only; no Meta call, no network.

Shapes follow WhatsAppTemplates::listing(). « Synchroniser » alternates between a refused token (as staging had on
2026-12-11) and a successful read, so both states of the connection line can be checked. Part 2: the preview runs in
simulated mode, as staging does; creating, changing and deleting keep the change here, with a few of Meta's rules
(name, order of variables, examples) so the editor's errors can be checked. #967: carousels too, with one sample per card.
#969: the month's costs, the « Coûts » dialog (Meta's figures refused on odd months, as with staging's token), the rates
form (a rate above 10 is refused), the number's quality and limit, and two alerts.
"""
import json
import re

TEMPLATES = [
    ('evaluation_request', 'fr', 'UTILITY', 'APPROVED', 'GREEN', '', '', 'Bonjour {{1}}, merci d’avoir voyagé avec Triplan. Votre avis compte : notez votre séjour {{2}} en une minute.', True, 'Évaluation après voyage'),
    ('promo_ete_2027', 'fr', 'MARKETING', 'APPROVED', 'YELLOW', '', '', 'Bonjour {{1}} ☀️\nNos départs d’été sont ouverts : Merzouga, Chefchaouen et Essaouira dès 1 490 MAD.\nRépondez STOP pour ne plus recevoir nos offres.', False, ''),
    ('rappel_paiement', 'fr', 'UTILITY', 'PAUSED', 'RED', '', 'Votre modèle est en pause pendant 3 heures : trop de personnes l’ont bloqué.', 'Bonjour {{1}}, il reste {{2}} MAD à régler pour votre voyage {{3}} avant le {{4}}.', True, 'Rappel de paiement'),
    ('offre_ramadan', 'ar', 'MARKETING', 'REJECTED', 'UNKNOWN', 'INVALID_FORMAT', '', 'مرحبا {{1}}، عروض رمضان متوفرة الآن.', False, ''),
    ('confirmation_reservation', 'fr', 'UTILITY', 'PENDING', '', '', '', 'Votre réservation {{1}} est confirmée pour le {{2}}. À bientôt !', False, ''),
    ('code_connexion', 'en_US', 'AUTHENTICATION', 'APPROVED', 'GREEN', '', '', '{{1}} is your verification code.', False, ''),
    ('carrousel_destinations', 'fr', 'MARKETING', 'APPROVED', 'GREEN', '', '', 'Bonjour {{1}}, découvrez nos destinations du moment.', False, ''),
    ('relance_devis', 'fr', 'MARKETING', 'APPROVED', 'GREEN', '', '', 'Bonjour {{1}}, votre devis pour {{2}} est toujours disponible. Souhaitez-vous réserver ?', False, ''),
]


def seed(state):
    if 'WA_TEMPLATES' in state:
        return
    rows = []
    for index, (name, language, category, status, quality, reason, detail, body, declared, label) in enumerate(TEMPLATES, start=1):
        rows.append({'id': str(880000 + index), 'name': name, 'language': language, 'category': category, 'status': status, 'quality': quality,
                     'reason': reason, 'detail': detail, 'parameter_format': 'POSITIONAL',
                     'header': {'format': 'IMAGE', 'text': ''} if name == 'promo_ete_2027' else {'format': 'TEXT', 'text': 'Triplan'} if name == 'relance_devis' else None,
                     'body': body, 'footer': 'Triplan · voyages au Maroc' if category == 'MARKETING' else '',
                     'buttons': [{'type': 'URL', 'text': 'Voir les départs', 'url': 'https://triplan.ma/{{1}}'}, {'type': 'QUICK_REPLY', 'text': 'STOP'}] if name == 'promo_ete_2027' else [],
                     'cards': 3 if name == 'carrousel_destinations' else 0, 'declared': declared, 'declared_label': label,
                     'carousel': {'cards': [{'media': 'IMAGE', 'body': 'Départ {{1}}, dès {{2}} MAD.', 'examples': [place, price],
                                             'buttons': [{'type': 'URL', 'text': 'Réserver', 'url': 'https://triplan.ma/voyage/{{1}}', 'example': 'https://triplan.ma/voyage/' + place.lower()}]}
                                            for place, price in (('Merzouga', '1490'), ('Chefchaouen', '990'), ('Essaouira', '1190'))]} if name == 'carrousel_destinations' else None})
    state['WA_TEMPLATES'] = sorted(rows, key=lambda row: (row['name'], row['language']))
    state['WA_SYNCED'] = None
    state['WA_CONNECTION'] = {'ok': False, 'problem': '', 'message': '', 'checked': False}
    state['WA_SYNCS'] = 0


FIELDS = [('edition_group_token', 'Groupe d’édition · jeton'), ('edition_group_url', 'Groupe d’édition · lien'), ('edition_group_code', 'Groupe d’édition · code'),
          ('driver_first_name_prestataire', 'Chauffeur et prestataire'), ('driver_phone', 'Téléphone du chauffeur'), ('driver_first_name', 'Prénom du chauffeur'),
          ('provider_name', 'Prestataire'), ('first_name', 'Prénom du client'), ('edition', 'Édition'), ('points', 'Points'), ('lead_id', 'Numéro du lead'),
          ('evaluation_id', 'Numéro d’évaluation'), ('evaluation_url', 'Lien d’évaluation'), ('literal', 'Texte fixe')]
EXAMPLES = {'first_name': 'Salma', 'edition': '15/03 Merzouga', 'points': '120', 'lead_id': '4512', 'evaluation_id': '812-a1b2c3', 'evaluation_url': 'https://triplan.ma/evaluation/812-a1b2c3',
            'driver_first_name': 'Youssef', 'driver_phone': '+212600000000', 'driver_first_name_prestataire': 'Youssef · Atlas Transport', 'provider_name': 'Atlas Transport',
            'edition_group_token': 'a1b2c3', 'edition_group_url': 'https://chat.whatsapp.com/AbCdEf123', 'edition_group_code': 'AbCdEf123'}
EDITOR = {'fields': [{'key': key, 'label': label, 'example': EXAMPLES.get(key, '')} for key, label in FIELDS],
          'languages': {'fr': 'Français', 'ar': 'Arabe', 'en': 'Anglais', 'en_US': 'Anglais (US)'},
          'categories': {'MARKETING': 'Marketing', 'UTILITY': 'Utilitaire', 'AUTHENTICATION': 'Authentification'},
          'headers': {'TEXT': 'Texte', 'IMAGE': 'Image', 'VIDEO': 'Vidéo', 'DOCUMENT': 'Document'},
          'buttons': {'QUICK_REPLY': 'Réponse rapide', 'URL': 'Lien', 'PHONE_NUMBER': 'Appel', 'COPY_CODE': 'Copier le code', 'OPT_OUT': 'Désinscription du marketing'},
          'limits': {'name': 512, 'header': 60, 'body': 1024, 'footer': 60, 'button': 25, 'buttons': 10, 'url_buttons': 2, 'phone_buttons': 1, 'copy_buttons': 1, 'url': 2000,
                     'code': 15, 'example': 200, 'expiry': 90, 'cards_min': 2, 'cards': 10, 'card_body': 160, 'card_buttons': 2},
          'formats': {'MESSAGE': 'Message', 'CAROUSEL': 'Carrousel'}, 'card_media': {'IMAGE': 'Image', 'VIDEO': 'Vidéo'},
          'card_buttons': {'QUICK_REPLY': 'Réponse rapide', 'URL': 'Lien', 'PHONE_NUMBER': 'Appel'}, 'upload_max': 64 * 1024 * 1024,
          'opt_out': 'Arrêter les promotions', 'samples': {'IMAGE': {'types': ['image/jpeg', 'image/png'], 'megabytes': 5}, 'VIDEO': {'types': ['video/mp4'], 'megabytes': 16},
                                                         'DOCUMENT': {'types': ['application/pdf'], 'megabytes': 16}}}
VARIABLE = re.compile(r'\{\{\s*(\d+)\s*\}\}')


def editable(row):
    if row['status'] in ('REJECTED', 'PAUSED'):
        return True, ('Refusé' if row['status'] == 'REJECTED' else 'En pause') + ' : modifiable librement.'
    if row['status'] in ('PENDING', 'IN_APPEAL'):
        return False, 'Meta examine ce modèle : il se modifie après sa décision.'
    if row['status'] != 'APPROVED':
        return False, 'Désactivé par Meta : créez un nouveau modèle.'
    if row.get('_edited'):
        return False, 'Meta limite les modifications d’un modèle approuvé : 1 par 24 h et 10 par 30 jours.'
    return True, 'Approuvé : modifiable 1 fois par 24 h et 10 fois par 30 jours (0 sur 30 jours).'


def shown(row):
    ok, note = editable(row)
    own = row.get('_crm', {})
    return {key: value for key, value in row.items() if not key.startswith('_')} | {'crm': {
        'created': bool(own), 'label': own.get('label', ''), 'simulated': bool(own), 'library': 'skipped' if own and row['status'] == 'APPROVED' else '',
        'library_note': 'Mode simulé : le modèle n’existe pas chez Meta, il n’entre pas dans la bibliothèque du CRM.' if own and row['status'] == 'APPROVED' else '',
        'editable': ok, 'edit_note': note, 'next_edit': {'iso': '2026-12-12T09:30:00+00:00', 'label': '12/12/2026 10:30'} if row.get('_edited') else None,
        'deletable': not row['declared'], 'delete_note': 'Utilisé par le CRM : retirez-le d’abord de la bibliothèque (Configuration › WhatsApp › Modèles).' if row['declared'] else ''}}


MONTHS = [('2026-12', 'Décembre 2026'), ('2026-11', 'Novembre 2026'), ('2026-10', 'Octobre 2026'), ('2026-09', 'Septembre 2026'),
          ('2026-08', 'Août 2026'), ('2026-07', 'Juillet 2026')]
CATEGORIES = {'marketing': 'Marketing', 'utility': 'Utilitaire', 'authentication': 'Authentification', 'service': 'Service'}
MARKETS = {'212': 'Maroc', 'other': 'Autres pays'}


def pricing(state):
    rates = state.setdefault('WA_RATES', {'currency': 'USD', 'verified': False, 'periods': [{'from': '2026-10', 'label': 'Octobre 2026', 'free_service': 1000,
        'rates': {'212': {'marketing': 0.041, 'utility': 0.023, 'authentication': 0.023, 'service': 0.023}, 'other': {key: None for key in CATEGORIES}}}]})
    return {'currency': rates['currency'], 'periods': rates['periods'], 'seeded': not rates['verified'], 'verified': rates['verified'],
            'verified_at': '14/12/2026' if rates['verified'] else '', 'verified_by': 'Équipe QA' if rates['verified'] else '', 'can_edit': True,
            'categories': CATEGORIES, 'markets': MARKETS, 'currencies': {'USD': '$ US', 'EUR': '€', 'MAD': 'MAD'},
            'starts': [{'value': '2027-03', 'label': 'Mars 2027'}, {'value': '2027-02', 'label': 'Février 2027'}, {'value': '2027-01', 'label': 'Janvier 2027'}]
                      + [{'value': value, 'label': label} for value, label in MONTHS]}


def report(state, month):
    """December has campaigns, ads and the free service quota passed; earlier months less."""
    scale = {'2026-12': 1, '2026-11': 0.6, '2026-10': 0.3}.get(month, 0)
    rate = lambda category: next((period for period in reversed(state['WA_RATES']['periods']) if period['from'] <= month), {'rates': {}})['rates'].get('212', {}).get(category)
    marketing, utility, service = round(380 * scale), round(240 * scale), round(1120 * scale)
    billed_service = max(0, service - 1000)
    cost = lambda count, category: round(count * (rate(category) or 0), 4)
    categories = [{'key': 'marketing', 'label': 'Marketing', 'delivered': marketing, 'free': 12 if scale == 1 else 0, 'billed': marketing - (12 if scale == 1 else 0),
                   'cost': cost(marketing - (12 if scale == 1 else 0) - (4 if scale == 1 else 0), 'marketing'), 'unpriced': 4 if scale == 1 else 0},
                  {'key': 'utility', 'label': 'Utilitaire', 'delivered': utility, 'free': 0, 'billed': utility, 'cost': cost(utility, 'utility'), 'unpriced': 0},
                  {'key': 'authentication', 'label': 'Authentification', 'delivered': 0, 'free': 0, 'billed': 0, 'cost': 0.0, 'unpriced': 0},
                  {'key': 'service', 'label': 'Service', 'delivered': service, 'free': service - billed_service, 'billed': billed_service, 'cost': cost(billed_service, 'service'), 'unpriced': 0}]
    total = round(sum(row['cost'] for row in categories), 4)
    campaigns = [{'id': 7, 'label': 'Promo été 2027', 'delivered': marketing - 40, 'billed': marketing - 52, 'cost': categories[0]['cost'] - cost(40, 'marketing'), 'unpriced': 4 if scale == 1 else 0},
                 {'id': 0, 'label': 'Hors campagne', 'delivered': utility + service + 40, 'billed': utility + billed_service + 40, 'cost': round(total - categories[0]['cost'] + cost(40, 'marketing'), 4), 'unpriced': 0}] if scale else []
    return {'month': month, 'currency': state['WA_RATES']['currency'], 'period': '2026-10', 'verified': state['WA_RATES']['verified'], 'total': total,
            'delivered': marketing + utility + service, 'billed': sum(row['billed'] for row in categories), 'unpriced': categories[0]['unpriced'],
            'categories': [row for row in categories if row['delivered'] or row['key'] != 'authentication'], 'campaigns': campaigns,
            'service': {'used': service, 'quota': 1000, 'billed': billed_service}, 'pending': {'messages': 9 if scale == 1 else 0, 'max': 0.369 if scale == 1 else 0.0},
            'failed': 3 if scale == 1 else 0, 'entries': 12 if scale == 1 else 0}


def costs_view(state, month):
    month = month if any(value == month for value, _ in MONTHS) else '2026-12'
    pricing(state)
    current = report(state, month)
    meta = {'ok': True, 'currency': 'USD', 'total': round(current['total'] * 1.04, 2), 'read_at': '14/12/2026 10:00',
            'categories': [{'key': row['key'], 'label': row['label'], 'volume': row['delivered'], 'billed': row['billed'], 'cost': round(row['cost'] * 1.04, 2)} for row in current['categories']]} \
        if month != '2026-11' else {'ok': False, 'message': 'Meta refuse le jeton WhatsApp : « Error validating access token ». Enregistrez un nouveau jeton dans Clés API › WhatsApp Cloud API.'}
    history = [{'month': value, 'label': label, **{key: report(state, value)[source] for key, source in (('delivered', 'delivered'), ('billed', 'billed'), ('total', 'total'), ('unpriced', 'unpriced'))}}
               for value, label in reversed(MONTHS)]
    ads = {'total': 2, 'numbers': True, 'rows': [
        {'at': '12/12/2026 18:40', 'until': '19/12/2026 18:40', 'source': 'Publicité', 'headline': 'Merzouga en mars : 3 jours dès 1 490 MAD', 'phone': '+212 6 00 00 00 41', 'conversation': '/CRM/inbox?conversation=41'},
        {'at': '09/12/2026 11:05', 'until': '16/12/2026 11:05', 'source': 'Publication', 'headline': '', 'phone': '+212 6 00 00 00 42', 'conversation': ''}]} if month == '2026-12' else {'total': 0, 'numbers': True, 'rows': []}
    return {'month': month, 'label': dict(MONTHS)[month], 'months': [{'value': value, 'label': label} for value, label in MONTHS], 'report': current,
            'history': history, 'ads': ads, 'meta': meta, 'pricing': pricing(state)}


def save_rates(state, params):
    try:
        data = json.loads(params.get('pricing') or '')
    except ValueError:
        raise state['PreviewError']('Tarifs illisibles. Réessayez.', 422)
    rates = {}
    for market in MARKETS:
        rates[market] = {}
        for key in CATEGORIES:
            raw = str((data.get('rates') or {}).get(market, {}).get(key, '')).strip().replace(',', '.')
            if raw == '':
                rates[market][key] = None
                continue
            try:
                value = float(raw)
            except ValueError:
                raise state['PreviewError']('Un tarif doit être un nombre, par exemple 0,041.', 422)
            if not 0 <= value <= 10:
                raise state['PreviewError']('Un tarif doit être un nombre entre 0 et 10.', 422)
            rates[market][key] = value
    start = str(data.get('from', ''))
    label = next((item['label'] for item in pricing(state)['starts'] if item['value'] == start), start)
    free = str(data.get('free_service', '')).strip()
    periods = [period for period in state['WA_RATES']['periods'] if period['from'] != start] + [{'from': start, 'label': label, 'free_service': int(free) if free.isdigit() else None, 'rates': rates}]
    state['WA_RATES'].update({'currency': data.get('currency') if data.get('currency') in ('USD', 'EUR', 'MAD') else 'USD', 'verified': True,
                              'periods': sorted(periods, key=lambda period: period['from'])})


def listing(state):
    pricing(state)
    december = report(state, '2026-12')
    return {'templates': [shown(row) for row in state['WA_TEMPLATES']] if state['WA_SYNCED'] else [], 'connection': state['WA_CONNECTION'],
            'synced_at': state['WA_SYNCED'], 'checked_at': state['WA_SYNCED'], 'stale': state['WA_SYNCS'] == 0,
            'can_manage': True, 'simulated': True, 'editor': EDITOR,
            'costs': {'month': '2026-12', 'label': 'Décembre 2026', 'currency': december['currency'], 'total': december['total'], 'unpriced': december['unpriced'],
                      'service': december['service'], 'verified': december['verified'], 'entries': december['entries']},
            'quality': {'phone': {'configured': True, 'number': '+212 5 22 00 00 00', 'name': 'Triplan', 'quality': 'YELLOW', 'quality_label': 'Moyenne', 'status': 'CONNECTED',
                                  'flagged': False, 'limit': 'TIER_2K', 'limit_label': '2 000 personnes / 24 h', 'read_at': '14/12/2026 10:00', 'problem': '', 'message': ''},
                        'alerts': [{'kind': 'template_paused', 'text': 'Meta a mis en pause le modèle « rappel_paiement » (fr). Votre modèle est en pause pendant 3 heures.', 'at': '13/12/2026 16:20'},
                                   {'kind': 'number_quality', 'text': 'La qualité du numéro WhatsApp +212 5 22 00 00 00 passe de « Élevée » à « Moyenne ».', 'at': '12/12/2026 09:05'}]}}


def find(state, params):
    row = next((row for row in state['WA_TEMPLATES'] if row['id'] == params.get('id')), None)
    if row is None:
        raise state['PreviewError']('Modèle introuvable. Synchronisez la liste.', 422)
    return row


def draft_of(row):
    if row.get('_crm'):
        return row['_crm']['draft']
    variables = [{'slot': 'body', 'number': int(number), 'index': 0, 'source': '', 'value': '', 'example': ''} for number in sorted(set(VARIABLE.findall(row['body'])), key=int)]
    cards = (row.get('carousel') or {}).get('cards') or []
    carousel = {'media': cards[0]['media'], 'count': len(cards), 'body': cards[0]['body'],
                'buttons': [{'type': button['type'], 'text': button['text'], 'url': button.get('url', ''), 'phone': ''} for button in cards[0]['buttons']],
                'cards': [{'examples': {'body': card['examples'], 'buttons': [button.get('example', '') for button in card['buttons']]}} for card in cards]} if cards else None
    return {'name': row['name'], 'language': row['language'], 'category': row['category'], 'label': row['declared_label'], 'format': 'CAROUSEL' if carousel else 'MESSAGE', 'carousel': carousel,
            'header': row['header'] or {'format': '', 'text': ''}, 'body': row['body'], 'footer': row['footer'],
            'buttons': [{'type': button['type'], 'text': button.get('text', ''), 'url': button.get('url', ''), 'phone': '', 'example': ''} for button in row['buttons']],
            'variables': variables, 'auth': {'security': False, 'expiry': 0, 'button': ''}}


def checked(params, state, fixed=None):
    """A few of TemplateDraft's rules, enough to see the editor's errors."""
    error = state['PreviewError']
    try:
        draft = json.loads(params.get('template', ''))
    except ValueError:
        raise error('Modèle illisible. Réessayez.', 422)
    if fixed:
        draft.update({key: fixed[key] for key in ('name', 'language', 'category')})
    if not re.fullmatch(r'[a-z0-9_]*[a-z][a-z0-9_]*', draft.get('name', '')):
        raise error('Nom : minuscules sans accents, chiffres et tirets bas (ex. promo_ete_2027).', 422)
    if draft.get('category') == 'AUTHENTICATION':
        return draft
    if draft.get('format') == 'CAROUSEL':
        carousel = draft.get('carousel') or {}
        if fixed and fixed.get('cards'):
            carousel['count'] = fixed['cards']
        if draft.get('category') != 'MARKETING':
            raise error('Meta n’accepte les carrousels que dans les modèles marketing.', 422)
        if not 2 <= int(carousel.get('count') or 0) <= 10:
            raise error('Un carrousel compte de 2 à 10 cartes.', 422)
        if not 1 <= len(carousel.get('buttons') or []) <= 2:
            raise error('Chaque carte a 1 ou 2 boutons.', 422)
        if re.match(r'^\s*\{\{', carousel.get('body', '')) or re.search(r'\}\}\s*$', carousel.get('body', '')):
            raise error('Meta refuse un texte de carte qui commence ou finit par une variable : ajoutez du texte avant ou après.', 422)
        for index, card in enumerate((carousel.get('cards') or [])[:int(carousel['count'])]):
            examples = card.get('examples', {})
            if any(not value.strip() for value in examples.get('body', [])) or any(button.get('type') == 'URL' and VARIABLE.search(button.get('url', '')) and not link.strip()
                                                                                for button, link in zip(carousel['buttons'], examples.get('buttons', []))):
                raise error('Complétez les exemples de la carte ' + str(index + 1) + '.', 422)
        if len(params.get('__files') or []) < int(carousel['count']):
            raise error('Joignez un exemple de la carte ' + str(len(params.get('__files') or []) + 1) + '. Meta le demande pour valider le modèle.', 422)
    body = draft.get('body', '').strip()
    if not body:
        raise error('Le message est obligatoire.', 422)
    numbers = sorted(int(number) for number in VARIABLE.findall(body))
    if numbers != list(range(1, len(numbers) + 1)):
        raise error('Les variables du message se suivent à partir de {{1}} : {{1}}, {{2}}, {{3}}…', 422)
    if re.match(r'^\s*\{\{', body) or re.search(r'\}\}\s*$', body):
        raise error('Meta refuse un message qui commence ou finit par une variable : ajoutez du texte avant ou après.', 422)
    for variable in draft.get('variables', []):
        if not variable.get('source') or not variable.get('example', '').strip():
            raise error('Choisissez la donnée CRM et l’exemple de la variable {{' + str(variable.get('number')) + '}}.', 422)
    media = draft.get('format') != 'CAROUSEL' and draft.get('header', {}).get('format') in ('IMAGE', 'VIDEO', 'DOCUMENT')
    if media and not params.get('__files'):
        raise error('Joignez un exemple d’en-tête. Meta le demande pour valider le modèle.', 422)
    return draft


def row_of(draft, template_id, declared=False, label=''):
    auth = draft.get('category') == 'AUTHENTICATION'
    buttons = [{'type': 'QUICK_REPLY' if button['type'] == 'OPT_OUT' else button['type'], 'text': 'Arrêter les promotions' if button['type'] == 'OPT_OUT' else button.get('text') or 'Copier le code promo',
                **({'url': button['url']} if button.get('url') else {})} for button in sorted(draft.get('buttons', []), key=lambda button: button['type'] not in ('QUICK_REPLY', 'OPT_OUT'))]
    header = draft.get('header') or {}
    carousel = draft.get('carousel') if draft.get('format') == 'CAROUSEL' else None
    cards = [{'media': carousel['media'], 'body': carousel.get('body', ''), 'examples': card['examples'].get('body', []),
              'buttons': [{'type': button['type'], 'text': button['text'], **({'url': button['url']} if button.get('url') else {})} for button in carousel['buttons']]}
             for card in carousel['cards'][:int(carousel['count'])]] if carousel else []
    if carousel:
        buttons, header = [], {}
    return {'id': template_id, 'name': draft['name'], 'language': draft['language'], 'category': draft['category'], 'status': 'PENDING', 'quality': '', 'reason': '', 'detail': '',
            'parameter_format': 'POSITIONAL', 'header': {'format': header['format'], 'text': header.get('text', '')} if header.get('format') else None,
            'body': '{{1}} est votre code de vérification.' if auth else draft['body'].replace('\r\n', '\n'), 'footer': '' if auth else draft.get('footer', ''),
            'buttons': [{'type': 'OTP', 'text': draft.get('auth', {}).get('button') or 'Copier le code'}] if auth else buttons, 'cards': len(cards),
            'carousel': {'cards': cards} if cards else None,
            'declared': declared, 'declared_label': label, '_crm': {'label': draft.get('label', ''), 'draft': draft}}


def handle(handler, params, state):
    if params.get('action') != 'triplan_marketing_whatsapp_templates':
        return False
    seed(state)
    operation = params.get('operation', 'list')
    if operation == 'list':
        handler.send_json(listing(state))
        return True
    if operation == 'costs':
        handler.send_json(costs_view(state, params.get('month', '')))
        return True
    if operation == 'pricing' and handler.command == 'POST':
        save_rates(state, params)
        handler.send_json(costs_view(state, params.get('month', '')) | {'message': 'Tarifs enregistrés.'})
        return True
    if operation == 'draft':
        row = find(state, params)
        ok, note = editable(row)
        handler.send_json({'draft': draft_of(row), 'media': (row['header'] or {}).get('format', '') if (row['header'] or {}).get('format') != 'TEXT' else '',
                           'editable': ok, 'edit_note': note, 'next_edit': None})
        return True
    if operation in ('create', 'edit', 'delete') and handler.command == 'POST':
        if operation == 'create':
            draft = checked(params, state)
            if any(row['name'] == draft['name'] and row['language'] == draft['language'] for row in state['WA_TEMPLATES']):
                raise state['PreviewError']('Un modèle porte déjà ce nom dans cette langue.', 422)
            state['WA_NEXT_ID'] = state.get('WA_NEXT_ID', 990000) + 1
            state['WA_TEMPLATES'] = sorted(state['WA_TEMPLATES'] + [row_of(draft, str(state['WA_NEXT_ID']))], key=lambda row: (row['name'], row['language']))
            message = 'Modèle enregistré en mode simulé : rien n’est envoyé à Meta. La prochaine synchronisation simule son approbation.'
        elif operation == 'edit':
            row = find(state, params)
            if not editable(row)[0]:
                raise state['PreviewError'](editable(row)[1], 422)
            draft = checked(params, state, row)
            if row['cards']:
                draft['carousel']['media'] = row['carousel']['cards'][0]['media']
            fresh = row_of(draft, row['id'], row['declared'], row['declared_label'])
            fresh.update({'quality': row['quality'], '_edited': row['status'] == 'APPROVED'})
            if not row.get('_crm'):
                fresh.pop('_crm')
            state['WA_TEMPLATES'] = [fresh if item['id'] == row['id'] else item for item in state['WA_TEMPLATES']]
            message = 'Modification enregistrée en mode simulé : rien n’est envoyé à Meta.'
        else:
            row = find(state, params)
            if row['declared']:
                raise state['PreviewError']('Ce modèle est utilisé par le CRM : retirez-le d’abord de la bibliothèque (Configuration › WhatsApp › Modèles).', 422)
            state['WA_TEMPLATES'] = [item for item in state['WA_TEMPLATES'] if item['id'] != row['id']]
            message = 'Modèle supprimé du CRM en mode simulé : rien n’est envoyé à Meta.'
        handler.send_json(listing(state) | {'message': message})
        return True
    if operation != 'sync' or handler.command != 'POST':
        raise state['PreviewError']('Action inconnue.', 422)
    state['WA_SYNCS'] += 1
    # Meta's review, simulated: what waits is approved.
    for row in state['WA_TEMPLATES']:
        if row.get('_crm') and row['status'] == 'PENDING':
            row['status'] = 'APPROVED'

    if state['WA_SYNCS'] % 2:
        state['WA_SYNCED'] = {'iso': '2026-12-11T09:30:00+00:00', 'label': '11/12/2026 10:30'}
        state['WA_CONNECTION'] = {'ok': True, 'problem': '', 'message': '', 'token_type': 'SYSTEM_USER', 'expires_at': 0, 'manage': True, 'send': True,
                                  'account_source': 'setting', 'checked': True}
    else:
        state['WA_CONNECTION'] = {'ok': False, 'problem': 'token_invalid', 'checked': True, 'token_type': '', 'expires_at': 0, 'manage': False, 'send': False, 'account_source': 'setting',
                                  'message': 'Meta refuse le jeton WhatsApp : « Error validating access token: The session has been invalidated because the user changed their password ». '
                                             'Enregistrez un nouveau jeton dans Clés API › WhatsApp Cloud API, de préférence celui d’un utilisateur système, qui n’expire pas. '
                                             'Les envois WhatsApp utilisent le même jeton.'}
    handler.send_json(listing(state))
    return True
