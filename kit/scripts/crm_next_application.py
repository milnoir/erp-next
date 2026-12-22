"""{{PROJECT_NAME}}: the application module of the local CRM Next preview (scripts/preview-crm-next.py).

The preview runs this file in its own namespace after loading the generic modules' fixtures, so it can call
application(), configure(), register_action(), register_fixture(), register_route(), register_records() and read the
stores (see the preview's docstring). Everything here is synthetic: no network, WordPress or customer data.
KICKOFF: add the project's own pages, record kinds and fixtures here as the project grows.
"""
from datetime import date, timedelta
import re

NAME = """{{PROJECT_NAME}}"""
# Page titles, as includes/App/Shell.php gives them in WordPress (TITLES; other pages: their key in words).
TITLES = {'home': 'Accueil', 'profile': 'Mon profil', 'calendar': 'Mon calendrier', 'tasks': 'Tâches', 'task-types': 'Types de tâches',
          'users': 'Utilisateurs', 'roles': 'Rôles', 'menu-builder': 'Menus', 'dashboard': 'Tableaux de bord'}

# The « Créer » menu and the phone country codes, as includes/App/Modules.php gives them in WordPress.
CREATION_TYPES = {**({'contact': {'label': 'Contact', 'icon': 'fa-address-card'}} if 'contacts' in MODULE_FIXTURES else {}),
                  **({'task': {'label': 'Tâche', 'icon': 'fa-list-check'}} if TASK_FIXTURE else {})}

# A submenu needs an id, unique in the menu, for the account to keep it open from page to page (#1535). The preview's
# neutral menu gives none, so its groups get the starter's section keys (includes/App/Navigation.php; the menus module
# names « configuration » « settings »).
SUBMENU_IDS = {'Tableaux de bord': 'dashboards', 'Relations': 'relations', 'Organisation': 'organisation', 'Configuration': 'settings'}


def navigation():
    """The preview's neutral menu, with an id on each submenu."""
    menu = default_navigation()
    for item in menu['desktop']:
        if item['type'] == 'submenu':
            item['id'] = SUBMENU_IDS.get(item['title']) or re.sub(r'[^a-z0-9]+', '-', item['title'].lower()).strip('-')[:80]
    return menu


application(
    brand={**APPLICATION['brand'], 'title': NAME + ' · Aperçu local · Données fictives', 'name': NAME, 'team': NAME,
           'teamInitial': NAME[:1].upper()},
    title=lambda page, query: TITLES.get(page, page.replace('-', ' ').title()),
    navigation=navigation,
    phone_countries=[{'code': '+33', 'country': 'France', 'label': 'France (+33)'}, {'code': '+212', 'country': 'Maroc', 'label': 'Maroc (+212)'}],
    config=lambda query: {'creationTypes': creation_types(preview_i18n(query)['locale'])},
)


def creation_types(locale):
    """The kinds of the « Créer » menu, their labels in the page's language (CrmNextLocale::t() in WordPress)."""
    entries = {} if locale == 'fr' else locale_entries(locale)
    return {kind: {**value, 'label': entries.get(value['label']) or value['label']} for kind, value in CREATION_TYPES.items()}


def neutral_dashboard_block(page, identifier, filters, stores):
    """The example dashboard's blocks: synthetic counts per day, the same on every run."""
    definition = DASHBOARD_FIXTURE._definition(page, identifier, stores)
    filters = DASHBOARD_FIXTURE._filters(page, identifier, filters, stores)
    first, last = date.fromisoformat(filters['start']), date.fromisoformat(filters['end'])
    days = [first + timedelta(days=offset) for offset in range((last - first).days + 1)][-92:]
    created = [day.toordinal() * 7 % 11 + 2 for day in days]
    closed = [max(0, value - day.toordinal() % 4) for day, value in zip(days, created)]
    result = {'kind': definition['kind'], 'metrics': [], 'groups': [], 'notices': ['Données fictives — aperçu local.']}
    metric = DASHBOARD_FIXTURE._metric
    if identifier == 'activity':
        result['metrics'] = [metric('created', 'Créés', sum(created)), metric('closed', 'Terminés', sum(closed)),
                             metric('rate', 'Taux de clôture', round(sum(closed) / sum(created) * 100, 1) if created else None, 'percent')]
    else:
        result['chart'] = {'type': filters.get('type', 'line'), 'labels': [day.isoformat() for day in days], 'horizontal': False,
                           'datasets': [{'label': 'Créés', 'data': created}, {'label': 'Terminés', 'data': closed}],
                           'format': 'number', 'currency': None}
    return result


# The dashboards module's fixture holds Triplan's example indicators; this one dashboard replaces them. Same page,
# key and blocks as the example in includes/App/Modules.php.
if 'dashboards' in MODULE_FIXTURES:
    configure('dashboards', PAGES=('overview',),
              CONFIG={'pages': [{'key': 'overview', 'page': 'dashboard', 'label': 'Vue d’ensemble'}], 'context': []},
              DEFINITIONS={'overview': [('activity', 'Activité', 'metrics', 4, 6, ['range']),
                                        ('trend', 'Créés et terminés', 'chart', 8, 9, ['range', 'type'])]},
              block=neutral_dashboard_block)
