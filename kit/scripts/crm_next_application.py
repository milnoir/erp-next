"""{{PROJECT_NAME}}: the application module of the local CRM Next preview (scripts/preview-crm-next.py).

The preview runs this file in its own namespace after loading the generic modules' fixtures, so it can call
application(), configure(), register_action(), register_fixture(), register_route(), register_records() and read the
stores (see the preview's docstring). Everything here is synthetic: no network, WordPress or customer data.
KICKOFF: add the project's own pages, record kinds and fixtures here as the project grows.
"""
import re
from datetime import date, timedelta

NAME = """{{PROJECT_NAME}}"""
# The browser tab's icon, as includes/App/Shell.php gives it in WordPress (TAB_ICON, a bundle file; '' keeps the empty
# icon). The public ERP Next demo packs no PHP file, so it has none.
SHELL_FILE = ROOT / 'includes/App/Shell.php'
TAB_ICON = SHELL_FILE.is_file() and re.search(r"private const TAB_ICON = '([^']*)';", SHELL_FILE.read_text(encoding='utf-8'))
TAB_ICON = TAB_ICON[1] if TAB_ICON else ''
# Page titles, as includes/App/Shell.php gives them in WordPress (TITLES; other pages: their key in words).
TITLES = {'home': 'Accueil', 'profile': 'Mon profil', 'calendar': 'Mon calendrier', 'tasks': 'Tâches', 'task-types': 'Types de tâches',
          'users': 'Utilisateurs', 'roles': 'Rôles', 'menu-builder': 'Menus', 'dashboard': 'Tableaux de bord'}

# The « Créer » menu and the phone country codes, as includes/App/Modules.php gives them in WordPress.
CREATION_TYPES = {**({'contact': {'label': 'Contact', 'icon': 'fa-address-card'}} if 'contacts' in MODULE_FIXTURES else {}),
                  **({'task': {'label': 'Tâche', 'icon': 'fa-list-check'}} if TASK_FIXTURE else {})}

application(
    brand={**APPLICATION['brand'], 'title': NAME + ' · Aperçu local · Données fictives', 'name': NAME, 'team': NAME,
           'teamInitial': NAME[:1].upper(), 'icon': TAB_ICON},
    title=lambda page, query: TITLES.get(page, page.replace('-', ' ').title()),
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
