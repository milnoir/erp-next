"""{{PROJECT_NAME}}: the application module of the local CRM Next preview (scripts/preview-crm-next.py).

The preview runs this file in its own namespace after loading the generic modules' fixtures, so it can call
application(), configure(), register_action(), register_fixture(), register_route(), register_records() and read the
stores (see the preview's docstring). Everything here is synthetic: no network, WordPress or customer data.
KICKOFF: add the project's own pages, record kinds and fixtures here as the project grows.
"""
from datetime import date, timedelta

NAME = """{{PROJECT_NAME}}"""
# Page titles, as includes/App/Shell.php gives them in WordPress (TITLES; other pages: their key in words).
TITLES = {'home': 'Accueil', 'profile': 'Mon profil', 'calendar': 'Mon calendrier', 'tasks': 'Tâches', 'task-types': 'Types de tâches',
          'users': 'Utilisateurs', 'roles': 'Rôles', 'menu-builder': 'Menus', 'dashboard': 'Tableaux de bord'}

application(
    brand={**APPLICATION['brand'], 'title': NAME + ' · Aperçu local · Données fictives', 'name': NAME, 'team': NAME,
           'teamInitial': NAME[:1].upper()},
    title=lambda page, query: TITLES.get(page, page.replace('-', ' ').title()),
)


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
