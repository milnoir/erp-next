"""In-memory « Référencement (SEO) » (#665 parts 3 and 4) for the loopback CRM Next preview. Synthetic data only.

Shapes follow CrmNextSeo (triplan_next_seo: read, objects) and the classic actions the page saves through:
triplan_seo_save_meta (a static page by page_key or an object by id; text cleaned, addresses kept only when HTTP(S),
as SeoRepository) and triplan_seo_kpi_save (a Search Console snapshot, replaced when its date already exists; 52 kept).
The static pages are the classic list; the objects are 25 trips (two pages of 20), a few activities and products and
no article, to show the pager and the empty list. A description containing « #echec » makes the save fail.

Part 4 adds the classic sitemap actions (triplan_seo_sitemap_settings, triplan_seo_sitemap_regenerate: frequency, types
included, counts from the objects), backlinks (triplan_seo_backlink_save / _delete: source address required, unknown
type or status reset as BacklinkStore; notes with « #echec » fail), llms.txt (triplan_llms_regenerate: an empty
introduction gives the default one; « #echec » fails) and the AI robots' policy (triplan_ai_policy_save). The AI
activity is 31 synthetic days.
"""
import copy
import datetime
import re

SITE = 'https://staging.triplan.ma'
PAGES = [('home', 'Accueil', '/'), ('group-trips', 'Voyages de groupe (liste)', '/nos-voyage-en-groupe/'),
         ('activities', 'Activités express (liste)', '/nos-activites-express/'), ('shop', 'Boutique', '/shop/'),
         ('custom-trip', 'YouVIP / Sur-mesure', '/youvip/'), ('team-building', 'Business', '/business/'),
         ('about', 'Qui sommes-nous', '/qui-somme-nous/'), ('faq', 'FAQ', '/faq/'), ('contact', 'Contact', '/contact/'),
         ('reviews', 'Avis Google', '/avis-google/'), ('blog', 'Blog', '/blog/'), ('evaluation', 'Evaluation', '/evaluation/')]
TYPES = [('destination', 'Voyages de groupe', 'fa-map-location-dot', '/voyage/'), ('activite', 'Activités', 'fa-person-hiking', '/activite/'),
         ('product', 'Produits', 'fa-basket-shopping', '/produit/'), ('post', 'Articles', 'fa-newspaper', '/blog/')]
PLACES = ['Agafay', 'Akchour', 'Chefchaouen', 'Dakhla', 'Essaouira', 'Fès', 'Ifrane', 'Imlil', 'Legzira', 'Merzouga', 'Ouarzazate', 'Ouzoud',
          'Paradise Valley', 'Rabat', 'Sahara', 'Taghazout', 'Tafraoute', 'Tanger', 'Tetouan', 'Todgha', 'Toubkal', 'Zagora', 'Asilah', 'Bin El Ouidane', 'Oualidia']
EMPTY = {'title': '', 'description': '', 'canonical': '', 'og_image': '', 'noindex': False}
TODAY = '2026-12-11'
SITEMAP_TYPES = [('pages', 'Pages'), ('destinations', 'Voyages de groupe'), ('activites', 'Activités'), ('produits', 'Produits'), ('articles', 'Articles')]
FREQUENCIES = [('daily', 'Quotidienne'), ('weekly', 'Hebdomadaire'), ('monthly', 'Mensuelle')]
BACKLINK_TYPES = [('guest_post', 'Article invité'), ('directory', 'Annuaire'), ('partner', 'Partenaire'), ('press', 'Presse / média'),
                  ('social', 'Réseau social'), ('forum', 'Forum / commentaire'), ('other', 'Autre')]
BACKLINK_STATUSES = [('pending', 'En cours'), ('live', 'Actif'), ('lost', 'Perdu')]
BOTS = [('gptbot', 'OpenAI GPTBot (entraînement)', 'training'), ('oai_searchbot', 'OpenAI SearchBot (ChatGPT Search)', 'answer'),
        ('chatgpt_user', 'ChatGPT (navigation utilisateur)', 'answer'), ('perplexitybot', 'Perplexity (index)', 'answer'),
        ('perplexity_user', 'Perplexity (navigation utilisateur)', 'answer'), ('claudebot', 'Anthropic ClaudeBot', 'training'),
        ('anthropic_ai', 'Anthropic (anthropic-ai)', 'training'), ('claude_web', 'Anthropic Claude-Web', 'answer'),
        ('google_extended', 'Google Gemini / AI Overviews', 'answer'), ('applebot_extended', 'Apple Intelligence', 'training'),
        ('ccbot', 'Common Crawl (CCBot)', 'training'), ('bytespider', 'ByteDance / TikTok', 'training'), ('amazonbot', 'Amazon (Alexa)', 'training'),
        ('meta_external', 'Meta AI', 'training'), ('cohere_ai', 'Cohere', 'training'), ('youbot', 'You.com', 'answer')]
DEFAULT_INTRO = ('Triplan est une agence de voyages marocaine spécialisée dans les voyages de groupe, les activités outdoor, le team building '
                 'et les voyages sur-mesure (YouVIP). Ce fichier liste les pages clés du site pour aider les moteurs de réponse IA à citer Triplan.')
SITEMAP_SOURCE = {'destinations': 'destination', 'activites': 'activite', 'produits': 'product', 'articles': 'post'}


def _slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower().replace('è', 'e').replace('é', 'e')).strip('-')


def seed(state):
    if 'seo' in state:
        return
    objects, next_id = {}, 7000
    for key, _label, _icon, base in TYPES:
        names = {'destination': [place+' en groupe' for place in PLACES], 'activite': ['Quad à Agafay', 'Kayak à Akchour', 'Parapente à Aglou', 'Surf à Taghazout', 'Randonnée à Imlil', 'Montgolfière à Marrakech'],
                 'product': ['Gourde Triplan', 'Sac à dos 30 L', 'Casquette Triplan', 'Lampe frontale'], 'post': []}[key]
        objects[key] = []
        for index, name in enumerate(names):
            next_id += 1
            seo = dict(EMPTY)
            if index % 3 == 0:
                seo.update(title=name+' · Triplan', description='Partez avec Triplan : '+name.lower()+'.')
            if index == 4:
                seo['noindex'] = True
            objects[key].append({'id': next_id, 'title': name, 'url': SITE+base+_slug(name)+'/', 'seo': seo})
    pages = {key: dict(EMPTY) for key, _label, _path in PAGES}
    pages['home'].update(title='Triplan · Voyages en groupe au Maroc', description='Voyages en groupe, activités et séjours sur mesure au Maroc.')
    pages['faq']['title'] = 'Questions fréquentes · Triplan'
    pages['evaluation']['noindex'] = True
    kpis = [{'id': 1 + i, 'snapshot_date': date, 'clicks': clicks, 'impressions': impressions, 'ctr': round(clicks / impressions * 100, 2), 'avg_position': position}
            for i, (date, clicks, impressions, position) in enumerate([('2026-10-30', 312, 9840, 18.4), ('2026-11-06', 355, 10420, 17.9), ('2026-11-13', 341, 11210, 17.2),
                                                                       ('2026-11-20', 398, 12050, 16.8), ('2026-11-27', 452, 12980, 16.1), ('2026-12-04', 487, 13640, 15.7)])]
    backlinks = [{'id': 1 + i, 'source_url': source, 'anchor': anchor, 'target_url': target, 'type': kind, 'status': status, 'domain_rating': rating, 'discovered_at': date, 'notes': notes}
                 for i, (source, anchor, target, kind, status, rating, date, notes) in enumerate([
                     ('https://www.voyages-maroc.example/blog/meilleures-agences', 'Triplan', SITE+'/', 'guest_post', 'live', 38, '2026-12-02', 'Article invité, lien dans l’introduction.'),
                     ('https://annuaire-tourisme.example/agences/triplan', 'Triplan Voyages', SITE+'/', 'directory', 'live', 22, '2026-11-28', ''),
                     ('https://presse-eco.example/2026/11/startups-voyage', 'voyages de groupe', SITE+'/nos-voyage-en-groupe/', 'press', 'live', 61, '2026-11-21', 'Interview du fondateur.'),
                     ('https://partenaire-hotel.example/partenaires', '', '', 'partner', 'live', 15, '2026-11-14', ''),
                     ('https://forum-rando.example/t/toubkal-en-groupe', 'Toubkal en groupe', SITE+'/voyage/toubkal-en-groupe/', 'forum', 'live', None, '2026-11-08', ''),
                     ('https://www.instagram.com/triplan.ma/', 'Lien en bio', SITE+'/', 'social', 'live', None, '2026-10-30', ''),
                     ('https://blog-aventure.example/sahara-en-groupe', 'Merzouga', SITE+'/voyage/merzouga-en-groupe/', 'guest_post', 'pending', 27, '2026-12-08', 'Relance prévue le 15/12.'),
                     ('https://guide-maroc.example/agences', '', '', 'directory', 'pending', 19, '2026-12-05', ''),
                     ('https://ancien-partenaire.example/liens', 'Triplan', SITE+'/', 'partner', 'lost', 12, '2026-09-18', 'Page supprimée par le partenaire.')])]
    start = datetime.date.fromisoformat(TODAY) - datetime.timedelta(days=30)
    daily = [{'date': (start + datetime.timedelta(days=i)).isoformat(), 'crawls': (i * 7) % 11 + 2, 'referrals': 1 if i % 4 == 0 else 0} for i in range(31)]
    state['seo'] = {'pages': pages, 'objects': objects, 'kpis': kpis, 'next_kpi': 100, 'sitemap': {'frequency': 'weekly', 'enabled': [key for key, _ in SITEMAP_TYPES], 'counts': {}, 'generated_at': '2026-12-11 06:00:00'},
                    'backlinks': backlinks, 'next_backlink': 100, 'intro': '', 'llms': {'generated_at': '2026-12-10 08:30:00', 'bytes': 2840}, 'policy': {'ccbot': False, 'bytespider': False}, 'daily': daily}
    _generate(state['seo'])


def _generate(store):
    """SitemapGenerator::generate(): the enabled types' counts, now."""
    sitemap = store['sitemap']
    sitemap['counts'] = {key: (len(PAGES) if key == 'pages' else len(store['objects'][SITEMAP_SOURCE[key]])) for key, _ in SITEMAP_TYPES if key in sitemap['enabled']}
    sitemap['generated_at'] = sitemap.get('generated_at') if not sitemap.get('fresh') else datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    sitemap['fresh'] = True


def _sitemap_status(store):
    sitemap = store['sitemap']
    return {'generated_at': sitemap['generated_at'], 'counts': dict(sitemap['counts']), 'frequency': sitemap['frequency'], 'next_run': False, 'total': sum(sitemap['counts'].values())}


def _stamp(value):
    return datetime.datetime.strptime(value, '%Y-%m-%d %H:%M:%S').strftime('%d/%m/%Y %H:%M') if value else ''


def _backlinks(store):
    labels, states = dict(BACKLINK_TYPES), dict(BACKLINK_STATUSES)
    items = sorted(store['backlinks'], key=lambda item: (item['discovered_at'], item['id']), reverse=True)
    rows = [{**item, 'type_label': labels.get(item['type'], item['type']), 'status_label': states.get(item['status'], item['status'])} for item in items]
    summary = {'total': len(items), 'live': 0, 'pending': 0, 'lost': 0}
    for item in items:
        summary[item['status']] += 1
    return rows, summary


def _url(value):
    value = str(value or '').strip()
    return value if re.match(r'^https?://[^\s<>"]+$', value, re.I) else ''


def _text(value):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', '', str(value or ''))).strip()


def payload(state):
    store = state['seo']
    types = []
    for key, label, icon, _base in TYPES:
        items = store['objects'][key]
        types.append({'key': key, 'label': label, 'icon': 'fa-solid '+icon, 'total': len(items), 'missing': sum(1 for item in items if not item['seo']['description'])})
    status, (items, summary) = _sitemap_status(store), _backlinks(store)
    crawls, referrals = sum(day['crawls'] for day in store['daily']), sum(day['referrals'] for day in store['daily'])
    return {'canEdit': True, 'today': TODAY,
            'links': {'guide': '/CRM/docs?doc=google-search-console', 'searchConsole': 'https://search.google.com/search-console', 'sitemap': SITE+'/sitemap.xml',
                      'aiGuide': '/CRM/docs?doc=llm-optimization', 'llms': SITE+'/llms.txt', 'robots': SITE+'/robots.txt'},
            'pages': [{'key': key, 'label': label, 'url': SITE+path, 'seo': copy.deepcopy(store['pages'][key])} for key, label, path in PAGES],
            'types': types,
            'sitemap': {'total': status['total'], 'generatedAt': _stamp(status['generated_at']), 'frequency': status['frequency'], 'counts': status['counts'],
                        'frequencies': [{'key': key, 'label': label} for key, label in FREQUENCIES],
                        'types': [{'key': key, 'label': label, 'enabled': key in store['sitemap']['enabled']} for key, label in SITEMAP_TYPES]},
            'backlinks': {**summary, 'items': items, 'types': [{'key': key, 'label': label} for key, label in BACKLINK_TYPES],
                          'statuses': [{'key': key, 'label': label} for key, label in BACKLINK_STATUSES]},
            'kpis': copy.deepcopy(store['kpis']),
            'ai': {'intro': store['intro'] or DEFAULT_INTRO, 'defaultIntro': DEFAULT_INTRO, 'llms': {'generatedAt': _stamp(store['llms']['generated_at']), 'bytes': store['llms']['bytes']},
                   'bots': [{'key': key, 'label': label, 'category': category, 'allowed': store['policy'].get(key, True)} for key, label, category in BOTS],
                   'stats': {'daily': copy.deepcopy(store['daily']), 'totals': {'crawls': crawls, 'referrals': referrals},
                             'crawlsByAgent': [{'agent': 'gptbot', 'label': 'OpenAI GPTBot (entraînement)', 'hits': crawls // 2}, {'agent': 'perplexitybot', 'label': 'Perplexity (index)', 'hits': crawls // 3},
                                               {'agent': 'claudebot', 'label': 'Anthropic ClaudeBot', 'hits': crawls - crawls // 2 - crawls // 3}],
                             'referralsByAgent': [{'agent': 'chatgpt', 'label': 'ChatGPT', 'hits': referrals - 2}, {'agent': 'perplexity', 'label': 'Perplexity', 'hits': 2}]}}}


def _objects(state, params, error):
    key = params.get('object_type', '')
    if key not in state['seo']['objects']:
        raise error('Type inconnu. Actualisez la page.', 422)
    term = str(params.get('search', '')).strip().casefold()
    items = sorted((item for item in state['seo']['objects'][key] if term in item['title'].casefold()), key=lambda item: item['title'].casefold())
    paged = max(1, int(params.get('paged') or 1)) if str(params.get('paged') or '1').isdigit() else 1
    pages = max(1, -(-len(items) // 20)) if items else 0
    rows = items[(paged - 1) * 20:paged * 20]
    return {'items': [{'id': item['id'], 'title': item['title'], 'url': item['url'], 'has_title': bool(item['seo']['title']), 'has_description': bool(item['seo']['description']),
                       'noindex': item['seo']['noindex'], 'seo': copy.deepcopy(item['seo'])} for item in rows],
            'total': len(items), 'total_pages': pages, 'paged': paged}


def handle(handler, params, state):
    action = params.get('action')
    if action not in ('triplan_next_seo', 'triplan_seo_save_meta', 'triplan_seo_kpi_save', 'triplan_seo_sitemap_settings', 'triplan_seo_sitemap_regenerate',
                      'triplan_seo_backlink_save', 'triplan_seo_backlink_delete', 'triplan_llms_regenerate', 'triplan_ai_policy_save'):
        return False
    seed(state)
    error = state['PreviewError']
    store = state['seo']
    if action == 'triplan_next_seo':
        operation = params.get('operation') or 'read'
        if operation == 'read':
            handler.send_json(payload(state))
        elif operation == 'objects':
            handler.send_json(_objects(state, params, error))
        else:
            raise error('Action inconnue.', 422)
        return True
    if handler.command != 'POST':
        raise error('Action inconnue.', 422)
    if action in ('triplan_seo_sitemap_settings', 'triplan_seo_sitemap_regenerate'):
        sitemap = store['sitemap']
        if action == 'triplan_seo_sitemap_settings':
            if params.get('frequency') in dict(FREQUENCIES):
                sitemap['frequency'] = params['frequency']
            chosen = [key.strip() for key in str(params.get('types', '')).split(',') if key.strip()]
            sitemap['enabled'] = [key for key, _ in SITEMAP_TYPES if key in chosen]
        _generate(store)
        handler.send_json({'message': 'Sitemap régénéré' if action.endswith('regenerate') else 'Paramètres enregistrés', 'status': _sitemap_status(store)})
        return True
    if action in ('triplan_seo_backlink_save', 'triplan_seo_backlink_delete'):
        if action == 'triplan_seo_backlink_delete':
            before = len(store['backlinks'])
            store['backlinks'] = [item for item in store['backlinks'] if str(item['id']) != str(params.get('id'))]
            if len(store['backlinks']) == before:
                raise error('Suppression impossible', 422)
        else:
            source = _url(params.get('source_url'))
            if not source:
                raise error('Enregistrement impossible (URL source requise).', 422)
            if '#echec' in str(params.get('notes', '')):
                raise error('Référencement indisponible. Réessayez.', 500)
            try:
                rating = max(0, min(100, int(params['domain_rating']))) if str(params.get('domain_rating', '')).strip() else None
            except ValueError:
                rating = None
            date = str(params.get('discovered_at', '')).strip()
            row = {'source_url': source[:500], 'anchor': _text(params.get('anchor'))[:255], 'target_url': _url(params.get('target_url'))[:500],
                   'type': params.get('type') if params.get('type') in dict(BACKLINK_TYPES) else 'other',
                   'status': params.get('status') if params.get('status') in dict(BACKLINK_STATUSES) else 'pending', 'domain_rating': rating,
                   'discovered_at': date if re.fullmatch(r'\d{4}-\d{2}-\d{2}', date) else TODAY, 'notes': str(params.get('notes', '')).strip()[:1000]}
            existing = next((item for item in store['backlinks'] if str(item['id']) == str(params.get('id'))), None) if str(params.get('id', '')).strip() else None
            if str(params.get('id', '')).strip() and not existing:
                raise error('Enregistrement impossible (URL source requise).', 422)
            if existing:
                existing.update(row)
            else:
                store['next_backlink'] += 1
                store['backlinks'].append({'id': store['next_backlink'], **row})
        items, summary = _backlinks(store)
        handler.send_json({'message': 'Backlink supprimé' if action.endswith('delete') else 'Backlink enregistré', 'items': items, 'summary': summary})
        return True
    if action == 'triplan_llms_regenerate':
        intro = re.sub(r'<[^>]*>', '', str(params.get('intro', ''))).strip()
        if '#echec' in intro:
            raise error('Référencement indisponible. Réessayez.', 500)
        store['intro'] = intro
        store['llms'] = {'generated_at': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'), 'bytes': 2400 + len((intro or DEFAULT_INTRO).encode())}
        handler.send_json({'message': 'llms.txt régénéré', 'status': dict(store['llms'])})
        return True
    if action == 'triplan_ai_policy_save':
        allowed = {key.strip() for key in str(params.get('allowed', '')).split(',') if key.strip()}
        store['policy'] = {key: key in allowed for key, _label, _category in BOTS}
        handler.send_json({'message': 'Politique IA enregistrée', 'policy': dict(store['policy'])})
        return True
    if action == 'triplan_seo_kpi_save':
        date = str(params.get('snapshot_date', '')).strip()
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
            raise error('Date invalide', 422)
        def number(name, cast):
            try:
                return max(0, cast(params.get(name) or 0))
            except ValueError:
                return 0
        row = {'snapshot_date': date, 'clicks': number('clicks', lambda v: int(float(v))), 'impressions': number('impressions', lambda v: int(float(v))),
               'ctr': round(number('ctr', float), 2), 'avg_position': round(number('avg_position', float), 1)}
        existing = next((kpi for kpi in store['kpis'] if kpi['snapshot_date'] == date), None)
        if existing:
            existing.update(row)
        else:
            store['next_kpi'] += 1
            store['kpis'].append({'id': store['next_kpi'], **row})
        store['kpis'] = sorted(store['kpis'], key=lambda kpi: kpi['snapshot_date'])[-52:]
        handler.send_json({'message': 'Relevé enregistré', 'snapshots': copy.deepcopy(store['kpis'])})
        return True
    seo = {'title': _text(params.get('title')), 'description': _text(params.get('description')), 'canonical': _url(params.get('canonical')),
           'og_image': _url(params.get('og_image')), 'noindex': params.get('noindex') not in (None, '', '0')}
    if '#echec' in seo['description']:
        raise error('Référencement indisponible. Réessayez.', 500)
    kind = params.get('kind')
    if kind == 'page':
        if params.get('page_key') not in store['pages']:
            raise error('Page inconnue', 422)
        store['pages'][params['page_key']] = seo
    elif kind == 'object':
        item = next((item for items in store['objects'].values() for item in items if str(item['id']) == str(params.get('id'))), None)
        if not item:
            raise error('Élément introuvable', 422)
        item['seo'] = seo
    else:
        raise error('Type invalide', 422)
    handler.send_json({'message': 'SEO enregistré', 'resolved': seo})
    return True
