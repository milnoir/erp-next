"""In-memory « Contenu du site » (#665) for the loopback CRM Next preview. Synthetic data only; no WordPress writes.

Shapes follow CrmNextWebsiteContent (triplan_next_website_content: read, save, reset) over a small part of the classic
catalog (WebsiteContentEditor): pages in their groups, blocks, text, textarea, url, icon, video and image fields, the
header and footer texts shared with the homepage and a section link. The rich editors (part 2) come with their data:
the desktop menu with its suggested pages, « À propos » cards (values, team with a portrait and a group) and Business
activities with images, and the B2B logos (one missing from this environment). Saving keeps only registered fields and
merges them, as WebsiteContent::store, checks the menu and cards as the server does (an invalid menu is refused) and
replaces the logos when b2b_logos_present is sent; « Réinitialiser » forgets the page's saved copy, not the logos.
Images upload as the classic triplan_upload_website_image, logos as triplan_upload_b2b_logo (2 Mo); both point at the
preview's test media. A text containing « #echec » makes the save fail, to show the error path.
"""
import json
import re

INVALID_MENU = 'Menu invalide. Chaque élément doit avoir un libellé et un lien valide (20 éléments maximum).'
SITE = 'https://staging.triplan.ma'
# The preview accepts its one synthetic nonce on every action (preview-crm-next.py); the image nonce is that one here.
NONCE = 'LOCAL-SYNTHETIC-TEST-ONLY'


def _f(key, label, default='', kind='text', page=None):
    return {'key': key, 'label': label, 'type': kind, 'default': default, 'page': page}


def _s(key, label, description, fields, links=()):
    return {'key': key, 'label': label, 'description': description, 'fields': fields, 'links': [{'label': a, 'url': b} for a, b in links]}


MENU_PAGES = [('/', 'Accueil'), ('/nos-voyage-en-groupe/', 'Voyages en groupe'), ('/nos-activites-express/', 'Activités Express'),
              ('/business/', 'Business'), ('/youvip/', 'Voyages sur mesure'), ('/blog/', 'Blog'), ('/qui-somme-nous/', 'À propos'), ('/contact/', 'Contact'), ('/faq/', 'FAQ')]
MENU = [{'label': label, 'href': href, 'new_tab': href == '/business/'} for href, label in MENU_PAGES[:7]]
ICON = {'key': 'icon', 'label': 'Icône Font Awesome', 'type': 'icon'}
SCHEMAS = {
    'values_cards': [{'key': 'title', 'label': 'Titre', 'type': 'text'}, {'key': 'text', 'label': 'Description', 'type': 'textarea'}, ICON],
    'team_cards': [{'key': 'name', 'label': 'Prénom / nom', 'type': 'text'}, {'key': 'role', 'label': 'Fonction', 'type': 'text'},
                   {'key': 'group', 'label': 'Groupe', 'type': 'select', 'options': [{'value': 'leadership', 'label': 'Direction'},
                    {'value': 'support', 'label': 'Préparation et support'}, {'value': 'field', 'label': 'Terrain'}]},
                   {'key': 'mission', 'label': 'Mission', 'type': 'textarea'}, {'key': 'image', 'label': 'Portrait', 'type': 'image'},
                   {'key': 'alt', 'label': 'Description du portrait (nom et fonction si vide)', 'type': 'text'}, ICON],
    'activity_cards': [{'key': 'image', 'label': 'Image', 'type': 'image'}, {'key': 'title', 'label': 'Titre de l’activité', 'type': 'text'},
                       {'key': 'description', 'label': 'Description de l’activité', 'type': 'textarea'}],
}
CARDS = {
    'values_cards': [{'title': 'Authenticité', 'text': 'Des voyages vrais, loin des circuits tout faits.', 'icon': 'fa-solid fa-heart'},
                     {'title': 'Sécurité', 'text': 'Chaque départ est encadré de A à Z.', 'icon': 'fa-solid fa-shield-halved'}],
    'team_cards': [{'name': 'Salma Test', 'role': 'Directrice', 'group': 'leadership', 'mission': 'Fixe le cap des voyages.', 'image': '1', 'alt': '', 'icon': 'fa-solid fa-compass'},
                   {'name': 'Yassine Test', 'role': 'Guide', 'group': 'field', 'mission': '', 'image': '', 'alt': '', 'icon': ''}],
    'activity_cards': [{'image': '2', 'title': 'Vol en parapente', 'description': 'Prendre de la hauteur ensemble.'},
                       {'image': '3', 'title': 'Balade en kayak', 'description': 'Avancer au même rythme.'}],
}
LOGOS = [{'value': '4', 'title': 'Client Alpha', 'description': 'Séminaire annuel'}, {'value': '5', 'title': 'Client Beta', 'description': ''},
         {'value': SITE+'/wp-content/uploads/logo-absent.png', 'title': 'Ancien logo', 'description': 'Fichier absent de cet environnement'}]
HEADER = [_f('nav_home', 'Accueil', 'Accueil', page='header'), _f('nav_group_trips', 'Voyages', 'Voyages', page='header'),
          _f('action_faq', 'FAQ', 'FAQ', page='header')]
FOOTER = [_f('tagline', 'Slogan', 'Voyager ensemble, autrement.', page='footer'),
          _f('description', 'Description', 'Triplan organise des voyages de groupe au Maroc et à l’étranger.', 'textarea', page='footer')]
CATALOG = [
    {'key': 'home_v5', 'label': 'Accueil', 'group': 'Pages du site', 'icon': 'fa-solid fa-house', 'preview': '/', 'logos': 'business',
     'description': 'Textes et images de l’accueil, regroupés dans l’ordre des blocs affichés.',
     'sections': [
         _s('meta', 'Titre de l’onglet', 'Titre de la page affiché dans le navigateur.', [_f('page_title', 'Titre de l’onglet', 'Triplan · Voyages de groupe')]),
         _s('navigation', 'En-tête et navigation partagés', 'Ces textes sont communs à toutes les pages du site.', HEADER,
            [('Personnaliser le menu sur ordinateur', '/CRM/website-content?page_tab=header')]),
         _s('hero', 'Bannière d’accueil', 'Titre, accroche, bouton principal et images sur ordinateur et mobile.', [
             _f('hero_title_part_1', 'Titre · première partie', 'Voyagez en groupe'), _f('hero_title_part_2', 'Titre · seconde partie', 'sans rien organiser'),
             _f('hero_lead', 'Accroche', 'Des départs chaque semaine, encadrés de A à Z.', 'textarea'), _f('hero_cta', 'Bouton principal', 'Voir les voyages'),
             _f('hero_image_desktop', 'Image sur ordinateur', '0', 'image'), _f('hero_image_mobile', 'Image sur mobile', '', 'image')]),
         _s('business', 'Entreprises et team building', 'Présentation du bloc Business.', [
             _f('business_title', 'Titre', 'Vos équipes, ailleurs'), _f('business_video', 'Vidéo', '', 'video'), _f('business_url', 'Lien du bouton', '/team-building/', 'url')]),
         _s('footer', 'Pied de page partagé', 'Ces textes sont communs à toutes les pages du site.', FOOTER,
            [('Modifier les coordonnées et informations de l’agence', SITE+'/CRM/triplan-options')])]},
    {'key': 'group_trips', 'label': 'Voyages en groupe', 'group': 'Pages du site', 'icon': 'fa-solid fa-route', 'preview': '/nos-voyage-en-groupe/', 'logos': '',
     'description': 'Présentation du catalogue de voyages. Les programmes, dates et tarifs se modifient dans leurs fiches.',
     'sections': [
         _s('meta', 'Titre de l’onglet', 'Titre de la page affiché dans le navigateur.', [_f('page_title', 'Titre de l’onglet', 'Voyages en groupe · Triplan')]),
         _s('hero', 'Présentation du catalogue', 'Textes en haut de la page Voyages.', [
             _f('hero_eyebrow', 'Surtitre', 'Départs garantis'), _f('hero_title', 'Titre', 'Nos voyages en groupe'), _f('hero_subtitle', 'Sous-titre', 'Choisissez votre prochaine aventure.', 'textarea')]),
         _s('empty', 'Aucun résultat', 'Message affiché quand la recherche ou les filtres ne renvoient aucun résultat.', [
             _f('empty_title', 'Titre', 'Aucun voyage trouvé'), _f('empty_text', 'Texte', 'Essayez d’autres dates.', 'textarea')])]},
    {'key': 'about', 'label': 'À propos', 'group': 'Pages du site', 'icon': 'fa-solid fa-circle-info', 'preview': '/a-propos/', 'logos': '',
     'description': 'Tous les textes, images, valeurs, profils et engagements, dans l’ordre de la page.',
     'sections': [
         _s('values', 'Nos valeurs', 'Cartes des valeurs.', [_f('values_title', 'Titre', 'Ce qui nous anime'), _f('values_cards', 'Valeurs', '', 'about_collection')]),
         _s('team', 'Équipe', 'Profils et groupes de l’équipe.', [_f('team_leadership_icon', 'Icône', 'fa-solid fa-compass', 'icon'), _f('team_cards', 'Profils', '', 'about_collection')]),
         _s('cta', 'Invitation à voyager', 'Titre de l’appel à l’action en fin de page.', [_f('cta_title', 'Titre', 'Prêt à partir ?'), _f('cta_url', 'Lien du bouton', '/nos-voyage-en-groupe/', 'url')])]},
    {'key': 'team_building', 'label': 'Business', 'group': 'Pages du site', 'icon': 'fa-solid fa-briefcase', 'preview': '/team-building/', 'logos': 'references',
     'description': 'Page Business et logos clients partagés avec l’accueil.',
     'sections': [
         _s('activities', 'Activités', 'Formats proposés aux entreprises.', [_f('activity_cards', 'Activités', '', 'business_activities')]),
         _s('references', 'Références', 'Titre du bloc « Ils nous font confiance ».', [_f('references_title', 'Titre', 'Ils nous font confiance')])]},
    {'key': 'destination', 'label': 'Voyage : fiche et réservation', 'group': 'Fiches et réservation', 'icon': 'fa-solid fa-map-location-dot', 'preview': '/voyage/exemple/', 'logos': '',
     'description': 'Libellés communs aux voyages, à la réservation et aux confirmations. Les montants sont calculés automatiquement.',
     'sections': [
         _s('booking', 'Formulaire de réservation', 'Titres affichés avant le paiement.', [_f('booking_title', 'Titre', 'Réserver ma place'), _f('form_title', 'Titre du formulaire', 'Vos informations')]),
         _s('payment', 'Paiement · montants et actions', 'Libellés du récapitulatif et des boutons.', [_f('payment_step', 'Étape', 'Paiement'), _f('payment_due', 'Montant dû', 'À payer maintenant')])]},
    {'key': 'header', 'label': 'Navigation du site', 'group': 'Éléments communs', 'icon': 'fa-solid fa-bars', 'preview': '/', 'logos': '',
     'description': 'Liens et boutons de navigation affichés sur toutes les pages du site.',
     'sections': [
         _s('desktop', 'Menu sur ordinateur', 'Ajoutez, modifiez et réordonnez les liens du menu principal.', [_f('desktop_menu', 'Éléments du menu', '', 'header_navigation')]),
         _s('nav', 'Libellés d’origine', 'Libellés utilisés avant personnalisation du menu.', HEADER[:2]),
         _s('actions', 'Accès rapides', 'Boutons FAQ, favoris, panier et compte.', HEADER[2:])]},
    {'key': 'footer', 'label': 'Pied de page', 'group': 'Éléments communs', 'icon': 'fa-solid fa-grip-lines', 'preview': '/', 'logos': '',
     'description': 'Newsletter, coordonnées de présentation et liens affichés en bas du site.',
     'sections': [_s('brand', 'Présentation de Triplan', 'Slogan et courte description.', FOOTER)]},
]
# Registered fields by storage page, as WebsiteContent::sanitizePosted reads them.
FIELDS = {}
for _page in CATALOG:
    for _section in _page['sections']:
        for _field in _section['fields']:
            FIELDS.setdefault(_field['page'] or _page['key'], {})[_field['key']] = _field


def seed(state):
    state.setdefault('website_content', {'saved': {}, 'next_image': 900, 'logos': [dict(logo) for logo in LOGOS]})


def _image_url(value):
    if re.fullmatch(r'\d+', value or ''):
        return f'/__test_media__/{int(value) % 6}.jpg'
    return value if re.match(r'^https?://', value or '') else ''


def _menu(value):
    """HeaderNavigation::sanitize: the whole menu or nothing; [] removes every link."""
    try:
        items = json.loads(value)
    except (TypeError, ValueError):
        return None
    if not isinstance(items, list) or len(items) > 20:
        return None
    clean = []
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get('label'), str) or not isinstance(item.get('href'), str):
            return None
        label, href = re.sub(r'<[^>]*>', '', item['label']).strip(), item['href'].strip()
        valid = bool(re.match(r'^(?:/(?!/)|#[^#])', href)) or bool(re.match(r'^https?://[^/\s@]+', href, re.I))
        if not label or len(label) > 80 or not valid or re.search(r'[\s\x00-\x1f\x7f\\]', href) or item.get('new_tab', False) not in (True, False, 1, 0, '1', '0'):
            return None
        clean.append({'label': label, 'href': href, 'new_tab': item.get('new_tab') in (True, 1, '1')})
    return json.dumps(clean, ensure_ascii=False)


def _cards(key, value):
    """AboutContent::sanitizeCollection / BusinessActivities::sanitize: every card cleaned field by field."""
    try:
        items = json.loads(value)
    except (TypeError, ValueError):
        return None
    if not isinstance(items, list) or any(not isinstance(item, dict) for item in items):
        return None
    clean = []
    for item in items:
        row = {}
        for field in SCHEMAS[key]:
            text = str(item.get(field['key'], '')).strip()
            if field['type'] == 'select':
                text = text if text in {option['value'] for option in field['options']} else 'support'
            elif field['type'] in ('image', 'icon', 'textarea'):
                text = _clean(field['type'], text)
            else:
                text = _clean('text', text)
            row[field['key']] = text
        clean.append(row)
    return json.dumps(clean, ensure_ascii=False)


def _rich(field, value):
    if field['type'] == 'header_navigation':
        menu = _menu(value) if value else None
        return {'items': json.loads(menu) if menu else MENU, 'max': 20}
    cards = _cards(field['key'], value) if value else None
    items = json.loads(cards) if cards else CARDS[field['key']]
    images = [{item['key']: _image_url(card.get(item['key'], '')) for item in SCHEMAS[field['key']] if item['type'] == 'image'} for card in items]
    return {'kind': 'business' if field['type'] == 'business_activities' else 'about', 'schema': SCHEMAS[field['key']], 'items': items, 'images': images}


def payload(state):
    saved = state['website_content']['saved']
    pages = []
    for page in CATALOG:
        sections = []
        for section in page['sections']:
            fields = []
            for field in section['fields']:
                storage = field['page'] or page['key']
                value = saved.get(storage, {}).get(field['key'], field['default'])
                row = {'key': field['key'], 'page': storage, 'label': field['label'], 'type': field['type'], 'value': value}
                if field['type'] == 'image':
                    row['url'] = _image_url(value)
                if field['type'] in RICH:
                    row.update(_rich(field, value))
                fields.append(row)
            sections.append({'key': section['key'], 'label': section['label'], 'description': section['description'], 'links': section['links'], 'fields': fields})
        pages.append({'key': page['key'], 'label': page['label'], 'group': page['group'], 'icon': page['icon'], 'description': page['description'],
                      'preview': SITE+page['preview'], 'logos': page['logos'], 'sections': sections})
    logos = [{'value': logo['value'], 'url': _image_url(logo['value']), 'title': logo['title'], 'description': logo['description'],
              'available': bool(re.fullmatch(r'\d+', logo['value']))} for logo in state['website_content']['logos']]
    return {'pages': pages, 'site': SITE+'/', 'canEdit': True, 'imageNonce': NONCE, 'imageMax': 8388608,
            'menuPages': [{'href': href, 'label': label} for href, label in MENU_PAGES],
            'logos': {'items': logos, 'limit': 24, 'nonce': NONCE, 'max': 2097152}}


RICH = ('header_navigation', 'about_collection', 'business_activities')


def _clean(kind, value):
    value = str(value)
    if kind == 'textarea':
        return re.sub(r'<[^>]*>', '', value).strip()
    if kind == 'url':
        value = value.strip()
        return value if re.match(r'^(?:https?://|mailto:|tel:|/(?!/)|#)', value, re.I) else ''
    if kind == 'icon':
        return value.strip() if re.fullmatch(r'fa-(?:solid|regular|brands) fa-[a-z0-9-]+', value.strip()) else ''
    if kind == 'image':
        value = value.strip()
        return value if re.fullmatch(r'\d+', value) or re.match(r'^https?://', value, re.I) else ''
    if kind == 'video':
        value = value.strip()
        return value if value == '' or re.match(r'^https://\S+\.(?:mp4|webm)(?:\?\S*)?$', value, re.I) else ''
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', value)).strip()


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_website_content', 'triplan_upload_website_image', 'triplan_upload_b2b_logo'):
        return False
    seed(state)
    error = state['PreviewError']
    store = state['website_content']
    if action == 'triplan_upload_b2b_logo':
        if handler.command != 'POST' or params.get('nonce') != NONCE:
            raise error('Session expirée. Actualisez la page.', 403)
        files = params.get('__files') or []
        if len(files) != 1:
            raise error('Aucun fichier valide reçu.', 400)
        if files[0]['size'] <= 0 or files[0]['size'] > 2097152:
            raise error('Le fichier doit peser moins de 2 Mo.', 400)
        if not re.search(r'\.(?:png|jpe?g|webp)$', files[0]['name'], re.I):
            raise error('Format non accepté. Utilisez un fichier PNG, JPG ou WebP.', 415)
        store['next_image'] += 1
        title = re.sub(r'\.[^.]+$', '', files[0]['name']) or 'Logo client'
        handler.send_json({'id': store['next_image'], 'url': _image_url(str(store['next_image'])), 'title': title, 'alt': '', 'description': ''})
        return True
    if action == 'triplan_upload_website_image':
        if handler.command != 'POST' or params.get('nonce') != NONCE:
            raise error('Session expirée. Actualisez la page.', 403)
        files = params.get('__files') or []
        if len(files) != 1:
            raise error('Aucun fichier valide reçu.', 400)
        if files[0]['size'] <= 0 or files[0]['size'] > 8388608:
            raise error('L’image doit peser moins de 8 Mo.', 400)
        if not re.search(r'\.(?:png|jpe?g|webp)$', files[0]['name'], re.I):
            raise error('Format non accepté. Utilisez une image PNG, JPG ou WebP.', 415)
        store['next_image'] += 1
        handler.send_json({'id': store['next_image'], 'url': _image_url(str(store['next_image'])), 'alt': ''})
        return True
    operation = params.get('operation') or 'read'
    if operation == 'read':
        handler.send_json(payload(state))
        return True
    if handler.command != 'POST' or operation not in ('save', 'reset'):
        raise error('Action inconnue.', 422)
    if operation == 'reset':
        page = params.get('page', '')
        if page not in {item['key'] for item in CATALOG}:
            raise error('Page inconnue. Actualisez la page.', 422)
        store['saved'].pop(page, None)
        handler.send_json({'message': 'Cette page utilise de nouveau les textes par défaut.', **payload(state)})
        return True
    posted = {}
    for name, value in params.items():
        match = re.fullmatch(r'content\[([a-z0-9_]+)\]\[([a-z0-9_]+)\]', name)
        if match:
            posted.setdefault(match.group(1), {})[match.group(2)] = value
    if any('#echec' in str(value) for values in posted.values() for value in values.values()):
        raise error('Contenu du site indisponible. Réessayez.', 500)
    if 'desktop_menu' in posted.get('header', {}) and _menu(posted['header']['desktop_menu']) is None:
        raise error(INVALID_MENU, 422)
    for page, values in posted.items():
        for key, value in values.items():
            field = FIELDS.get(page, {}).get(key)
            if not field:
                continue
            if field['type'] == 'header_navigation':
                store['saved'].setdefault(page, {})[key] = _menu(value)
            elif field['type'] in RICH:
                # An invalid collection is left out of the save, as the server does.
                cards = _cards(key, value)
                if cards is not None:
                    store['saved'].setdefault(page, {})[key] = cards
            else:
                store['saved'].setdefault(page, {})[key] = _clean(field['type'], value)
    if 'b2b_logos_present' in params:
        rows = {}
        for name, value in params.items():
            match = re.fullmatch(r'b2b_logos\[(\d+)\]\[(value|title|description)\]', name)
            if match:
                rows.setdefault(int(match.group(1)), {})[match.group(2)] = str(value)
        logos, seen = [], set()
        for index in sorted(rows):
            row = rows[index]
            value = row.get('value', '').strip()
            if not (re.fullmatch(r'\d+', value) or re.match(r'^https?://', value)) or value in seen:
                continue
            seen.add(value)
            logos.append({'value': value, 'title': _clean('text', row.get('title', ''))[:120], 'description': _clean('textarea', row.get('description', ''))[:400]})
        store['logos'] = logos[:24]
    handler.send_json({'message': 'Le contenu du site a été enregistré et le cache public a été purgé.', **payload(state)})
    return True
