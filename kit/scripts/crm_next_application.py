"""{{PROJECT_NAME}}: the application module of the local CRM Next preview (scripts/preview-crm-next.py).

The preview runs this file in its own namespace after loading the generic modules' fixtures, so it can call
application(), configure(), register_action(), register_fixture(), register_route(), register_records() and read the
stores (see the preview's docstring). Everything here is synthetic: no network, WordPress or customer data.
KICKOFF: add the project's own pages, record kinds and fixtures here as the project grows.
"""
import re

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
    # Labels in the page's language, as CrmNextLocale::t() gives them in WordPress.
    config=lambda query: {'creationTypes': {kind: {**value, 'label': server_t(value['label'])} for kind, value in CREATION_TYPES.items()}},
)

# The example dashboard of includes/App/Modules.php: these two blocks of the preview's own sample, with its figures. The rate
# is a part of a whole, so its hint `share` draws a bar, with its detail under it. Both are 9 rows high, as in
# Modules.php: « Activité » needs them for its bar, or it would grow once its figures arrive and push the chart below.
if DASHBOARD_FIXTURE:
    sample_dashboard_block = DASHBOARD_FIXTURE.block

    def dashboard_block(page, identifier, filters, stores):
        payload = sample_dashboard_block(page, identifier, filters, stores)
        figures = {item['key']: item for item in payload['metrics']}
        if 'rate' in figures:
            figures['rate'].update(share=True, detail=f"{figures['closed']['value']} / {figures['created']['value']}")
        return payload

    configure('dashboards', DEFINITIONS={'overview': [(*block[:4], 9, *block[5:]) for block in DASHBOARD_FIXTURE.DEFINITIONS['overview']
                                                      if block[0] in ('activity', 'trend')]}, block=dashboard_block)
