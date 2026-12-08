"""Promote the approved local UI into the isolated staging frontend.

The workshop is the visual reference. Runtime adapters (app.js, live-data.js and
edition-data.js) are deliberately never overwritten after their first creation.
No legacy theme, shell, record controller or stylesheet is loaded at runtime.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re
import shutil

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'prototypes/crm-leads'
TARGET = ROOT / 'assets/crm-next'
OWNED = {'app.js', 'live-data.js', 'edition-data.js', 'workspace.js', 'collection-table.js', 'shell.js', 'styles.css', 'record-editor.js', 'controls.js', 'payments.js', 'comments.js', 'live-rich-editor.js', 'workspace-actions.js', 'account-menu.js'}
OWNED.update({'responsive-workspace.js', 'responsive-workspace.css', 'comments.css', 'payments-modal.css', 'controls-extra.css', 'actions.css'})
# The staging dropdown has an in-place loading API absent from the legacy caller.
RUNTIME_SHARED = {'vendor/reservation-dropdown.js', 'vendor/export.js'}
ENTRY_SCRIPTS = {
    'vendor/jquery.js', 'vendor/moment.js', 'vendor/daterangepicker.js',
    'vendor/reservation-dropdown.js', 'vendor/pipeline-dropdown.js', 'vendor/contact-phone.js',
    'calendar.js', 'controls.js', 'vendor/motion.js', 'ui.js',
    'vendor/segments.js', 'segments.js', 'records.js', 'lead-details.js',
    'tabs.js', 'table-reorder.js', 'shell.js', 'layout.js',
    'collection-table.js', 'workspace.js', 'record-actions.js',
    'live-data.js', 'record-editor.js', 'vendor/rich-editor.js', 'vendor/mention-cards.js', 'live-rich-editor.js', 'comments.js', 'payments.js', 'workspace-actions.js', 'account-menu.js', 'app.js',
}
ENTRY_SCRIPTS.update({'responsive-workspace.js', 'format.js', 'assets.js', 'row-context-menu.js', 'menu-nav.js', 'task-center.js'})
OWNED.update({'assets.js','layout.js'})
OWNED.update({'tabs.js', 'tabs-extra.css', 'format.js', 'presentation.css', 'lead-details.js'})
OWNED.update({'edition-bulk-actions.js', 'edition-data.js', 'edition-editor.js', 'edition-page.js', 'edition-settings.js', 'edition-record-actions.js', 'edition-whatsapp-group.js', 'editions.js', 'editions-workspace.css'})
OWNED.update({'edition-calendar.css', 'destination-data.js', 'destinations.js', 'destinations-workspace.css'})
OWNED.update({'workspace-preferences.js','accordion.css','contact-channels.js','contact-channels.css'})
ENTRY_SCRIPTS.update({'workspace-preferences.js','contact-channels.js'})
OWNED.update({'confirmation.js','confirmation.css','create-wizards.js','create-wizards.css','media-library.js','media-library.css','destination-editor.js','destination-catalogues.js'})
ENTRY_SCRIPTS.update({'vendor/confirmations.js','confirmation.js','create-wizards.js','media-library.js'})
RUNTIME_SHARED.add('vendor/rich-editor.js')
OWNED.update({'destination-preview.js','destination-preview.css','destination-photos.js','destination-photos.css','media-crop.js','media-crop.css'})
OWNED.update({'device-preview.js','booking-form-builder.js','booking-forms-page.js','booking-forms.css','destination-page.js','destination-page.css'})
OWNED.update({'dashboards.js','dashboards.css','dashboard-charts.js','dashboard-live-data.js','evaluation-data.js','evaluations.js','evaluations-page.js','evaluations.css'})
OWNED.update({'contacts-page.js','contacts.css'})
OWNED.update({'user-phone.css','row-context-menu.js','user-data.js','user-phone.js','users.js','users-page.js','users.css','personal-pages.js','personal-pages.css','profile-avatar.js'})
OWNED.update({'menu-data.js','menu-editor.js','menu-editor.css','menu-nav.js','task-center.js','task-center.css'})
# Actions on the selected leads (#630).
OWNED.add('lead-bulk-actions.js')
ENTRY_SCRIPTS.add('lead-bulk-actions.js')
# Lead record coupon and WhatsApp group (#632).
OWNED.update({'lead-coupon.js', 'lead-whatsapp-group.js'})
ENTRY_SCRIPTS.update({'lead-coupon.js', 'lead-whatsapp-group.js'})
OWNED.add('record-actions.js')  # Runtime section accordions are not prototype actions.
# Activity catalogue and record (#643), loaded on demand.
OWNED.update({'activity-data.js', 'activities.js', 'activity-editor.js', 'activity-page.js', 'activities-workspace.css'})
# Field app « Terrain » (#830), loaded on its own page only.
OWNED.update({'field-sync.js', 'field-app.js', 'field-app.css'})
# Edition « Programme terrain » (#832), « Encaissements terrain » (#833) and « Activités terrain » (#834) blocks, loaded with the edition scripts.
OWNED.update({'edition-field-programme.js', 'edition-field-payments.js', 'edition-field-activities.js', 'edition-field-expenses.js', 'edition-field-calls.js', 'edition-field-bilan.js'})
RUNTIME_SHARED.update({'vendor/edition-editor.js', 'vendor/provider-link.js', 'vendor/table-framework.js'})
# Prestataires « Tarifs transport » (#871): page adapter over the shared grid engine.
OWNED.update({'prestataires-page.js', 'prestataires.css'})
# Provider directory and record (#645), loaded on the Prestataires page.
OWNED.update({'provider-data.js', 'providers.js', 'provider-page.js', 'providers-workspace.css', 'provider-editor.js'})
# « Favoris clients » (#923), loaded on its own page.
OWNED.update({'wishlist-page.js', 'wishlists.css'})
# « Newsletter » (#633), loaded on /CRM/leads?tab=cold.
OWNED.update({'newsletter-page.js', 'newsletter.css'})
# Contact record duplicates (#637): merge and dissociation.
OWNED.update({'contact-duplicates.js', 'contact-loyalty.js', 'contact-extras.css'})
ENTRY_SCRIPTS.update({'contact-duplicates.js', 'contact-loyalty.js'})
# « Demandes de blacklist » (#634), loaded on its own page.
OWNED.update({'blacklist-requests-page.js', 'blacklist-requests.css'})
# « Doublons clients » (#638), loaded on its own page.
OWNED.update({'client-duplicates-page.js', 'client-duplicates.css'})
# Team evaluation form (#647), loaded on its own page only.
OWNED.update({'team-evaluation.js', 'team-evaluation.css'})
# Task list and record (#655), loaded on the tasks page only.
OWNED.update({'task-data.js', 'task-page.js', 'tasks.js', 'tasks.css'})
# Task creation (#655): the composer in the shared creation dialog, loaded with the task scripts.
OWNED.add('task-create.js')
# Task types (#656): the catalogue list and its records, loaded on the task types page only.
OWNED.update({'task-types.js', 'task-type-editor.js', 'task-types-page.js'})
# Shared core split (#1017): hooks and transport load first; records.js keeps only shared helpers.
OWNED.update({'hooks.js', 'transport.js', 'records.js', 'host.js'})
# Interface language (#1047): i18n.js loads first; the renderer puts the locale's dictionaries
# (i18n/<locale>/*.js, never generated) at the token right after it.
OWNED.add('i18n.js')
# Core files whose texts go through CrmNextI18n.t() (#1047); the prototype and classic copies stay French.
OWNED.update({'ui.js', 'calendar.js'})
RUNTIME_SHARED.update({'vendor/table-core.js', 'vendor/table-chrome.js', 'vendor/table-range-filters.js', 'vendor/date-range-presets.js',
                       'vendor/pipeline-dropdown.js', 'vendor/contact-phone.js', 'vendor/confirmations.js', 'vendor/dashboard-motion.js'})
RUNTIME_SHARED.update({'vendor/mention-cards.js'})  # rich-editor (#1047)
OWNED.add('rich-editor.js')  # rich-editor (#1047): the prototype copy stays French
RUNTIME_SHARED.update({'vendor/dashboard-layout.js'})  # dashboards (#1047)
RUNTIME_SHARED.update({'vendor/task-fields.js', 'vendor/task-titles.js'})  # tasks (#1047)
ENTRY_SCRIPTS.add('i18n.js')
I18N_TOKEN = '<!--CRM_NEXT_I18N-->'
DICTIONARY = re.compile(r"\A\s*(?:/\*.*?\*/\s*)?CrmNextI18n\.add\('([a-z]{2})',\s*(\{.*\})\);\s*\Z", re.S)
# Shell brand (#1017): application text in the generated shell, replaced by renderer tokens.
BRAND_TEXT = [
    ('<title>Triplan CRM · Staging</title>', '<title><!--TRIPLAN_NEXT_BRAND_TITLE--></title>'),
    ('aria-label="Triplan, accueil du CRM"', 'aria-label="<!--TRIPLAN_NEXT_BRAND_HOME_LABEL-->"'),
    ('<span class="brand-name">triplan.</span>', '<span class="brand-name"><!--TRIPLAN_NEXT_BRAND_NAME--></span>'),
    ('<span class="team-logo">T</span><span>Triplan Team<small>Espace commercial</small></span>',
     '<span class="team-logo"><!--TRIPLAN_NEXT_BRAND_TEAM_INITIAL--></span><span><!--TRIPLAN_NEXT_BRAND_TEAM--><small><!--TRIPLAN_NEXT_BRAND_SPACE--></small></span>'),
    ('<!--TRIPLAN_NEXT_USER_NAME--><small>Espace commercial</small>', '<!--TRIPLAN_NEXT_USER_NAME--><small><!--TRIPLAN_NEXT_BRAND_SPACE--></small>'),
]
# Triplan rules of styles.css live in triplan.css, linked right after it so the cascade order is unchanged.
OWNED.add('triplan.css')
# The shared core boundary (core-manifest.json) is checked by check() and tests/jest/crm-next-core.test.js.
OWNED.add('core-manifest.json')
ENTRY_SCRIPTS.update({'hooks.js', 'transport.js', 'host.js'})
SHARED = {
    'assets/css/admin/datatable-chrome.css': 'vendor/table-chrome.css',
    'assets/css/admin/pipeline-dropdown.css': 'vendor/pipeline-dropdown.css',
    'assets/css/admin/crm-rich-editor.css': 'vendor/rich-editor.css',
    'assets/css/admin/crm-rich-content.css': 'vendor/rich-content.css',
    'assets/css/admin/editions-table-editor.css': 'vendor/edition-editor.css',
    'assets/css/admin/confirmations.css': 'vendor/confirmations.css',
    'assets/js/admin/ui/motion.js': 'vendor/motion.js',
    'assets/js/admin/ui/segments.js': 'vendor/segments.js',
    'assets/js/admin/ui/dashboard-layout.js': 'vendor/dashboard-layout.js',
    'assets/js/admin/ui/dashboard-motion.js': 'vendor/dashboard-motion.js',
    'assets/js/admin/leads/reservation-dropdown.js': 'vendor/reservation-dropdown.js',
    'assets/js/admin/datatable/pipeline-dropdown.js': 'vendor/pipeline-dropdown.js',
    'assets/js/admin/booking-terms-editor.js': 'vendor/rich-editor.js',
    'assets/js/admin/crm-mention-cards.js': 'vendor/mention-cards.js',
    'assets/js/admin/contacts/contact-phone.js': 'vendor/contact-phone.js',
    'assets/js/admin/date-range-presets.js': 'vendor/date-range-presets.js',
    'assets/js/admin/table-range-filters.js': 'vendor/table-range-filters.js',
    'assets/argon/js/plugins/datatables.js': 'vendor/datatables.js',
    'assets/js/admin/index.js': 'vendor/table-core.js',
    'assets/js/admin/datatable/export.js': 'vendor/export.js',
    # Task editing (#655): the classic type form, loaded with the task scripts.
    'assets/js/admin/assignments/fields.js': 'vendor/task-fields.js',
    'assets/js/admin/assignments/titles.js': 'vendor/task-titles.js',
    'assets/js/admin/datatable/export-worker.js': 'vendor/export-worker.js',
    'assets/js/admin/datatable/export-formats.js': 'vendor/export-formats.js',
    'assets/js/admin/datatable/chrome.js': 'vendor/table-chrome.js',
    'assets/js/admin/datatable/framework.js': 'vendor/table-framework.js',
    'assets/js/admin/confirmations.js': 'vendor/confirmations.js',
    'assets/js/admin/editions/provider-link.js': 'vendor/provider-link.js',
    'assets/js/admin/editions/table-editor.js': 'vendor/edition-editor.js',
    'assets/js/admin/prestataires/transport-prices.js': 'vendor/transport-prices.js',
    'assets/js/admin/prestataires/pricing.js': 'vendor/prestataire-pricing.js',
    'assets/js/admin/prestataire-applicability.js': 'vendor/prestataire-applicability.js',
    'assets/css/admin/prestataires-workspace.css': 'vendor/prestataires-workspace.css',
    'assets/css/admin/prestataire-applicability.css': 'vendor/prestataire-applicability.css',
    'assets/argon/js/plugins/chartjs.min.js': 'vendor/chartjs.min.js',
    'assets/js/vendor/table-export/jszip-3.10.2.min.js': 'vendor/table-export/jszip-3.10.2.min.js',
    'assets/js/vendor/table-export/pdfmake-0.3.12.min.js': 'vendor/table-export/pdfmake-0.3.12.min.js',
    'assets/js/vendor/table-export/pdfmake-0.3.12-fonts.js': 'vendor/table-export/pdfmake-0.3.12-fonts.js',
    'node_modules/jquery/dist/jquery.min.js': 'vendor/jquery.js',
    'node_modules/moment/min/moment.min.js': 'vendor/moment.js',
    'node_modules/daterangepicker/daterangepicker.js': 'vendor/daterangepicker.js',
    'node_modules/daterangepicker/daterangepicker.css': 'vendor/daterangepicker.css',
}


def text(source, name):
    result = source
    for original, bundled in sorted(SHARED.items(), key=lambda item: -len(item[0])):
        result = result.replace('/crm/' + original, bundled)
        result = result.replace("'" + original + "'", "'" + bundled + "'")
    result = result.replace("script.src='/crm/'+path", "script.src=path")
    result = result.replace('"/vendor/', '"vendor/').replace("'/vendor/", "'vendor/")
    result = result.replace("'/assets/fullcalendar/", "'assets/fullcalendar/")
    result = result.replace("'/assets/tinymce'", "'assets/tinymce'")
    result = result.replace('triplan-prototype-', 'triplan-next-')
    if name.endswith('.css'):
        # The staging CRM uses the public website's Inter; legacy sources keep Lato.
        result = re.sub(r"'Lato'|\bLato\b", 'Inter', result)
    if name == 'edition-editor.js':
        result = result.replace("const styles=['editions-table-editor','confirmations']", "const styles=['edition-editor','confirmations']")
        result = result.replace("'/crm/assets/js/admin/'+src+'.js'", "'vendor/'+src.replace('editions/','').replace('table-editor','edition-editor')+'.js'")
        result = result.replace("'/crm/assets/css/admin/'+name+'.css'", "'vendor/'+name+'.css'")
    if name == 'export-worker.js':
        result = result.replace('../../vendor/table-export/', 'table-export/')
        result = re.sub(r"('table-export/[^']+\.js')", r'\1 + self.location.search', result)
    if name == 'rich-editor.js':
        result = result.replace("ajaxUrl:'/prototype/rich',nonce:'local-fixtures'", "ajaxUrl:window.TriplanNextConfig?.ajaxUrl,nonce:window.TriplanNextConfig?.richNonce||''")
        result = result.replace("script.src = config().tinyBase + '/tinymce.min.js'", "script.src = config().tinyScript || config().tinyBase + '/tinymce.min.js'")
        result = result.replace("return {plugins:'lists", "return {cache_suffix:config().cacheSuffix || '', plugins:'lists")
    if name == 'dashboard-charts.js':
        result = result.replace("script.src='vendor/chartjs.min.js'", "script.src=window.TriplanNextAssets?.url('vendor/chartjs.min.js')||'vendor/chartjs.min.js'")
    if name == 'task-fields.js':
        # CRM Next dropdown styling and calendar (tasks.js), not the classic CDN date picker.
        result = result.replace("el('div','task-create-choice')", "el('div','task-create-choice choice-control')")
        result = result.replace('window.TriplanCreationDatePicker.mount(', 'window.TriplanNextDatePicker.mount(')
    if name == 'dashboard-motion.js':
        result = result.replace("decimals=match[1].includes(',')?1:0", "decimals=match[1].split(',')[1]?.length||0")
        result = result.replace('{maximumFractionDigits:decimals}', '{minimumFractionDigits:decimals,maximumFractionDigits:decimals}')
    if name == 'ui.js':
        result = result.replace("block('Fidélité','payments')", "block('Vue d’ensemble','payments')")
        result = result.replace("destinationWorkspace:()=>workspace('destination')", "destinationWorkspace:()=>workspace('destination'),evaluationWorkspace:()=>workspace('evaluation')")
        result = result.replace("const content=kind==='edition'?", "const content=kind==='evaluation'?block('Contexte','form')+block('Notes','form')+block('Réponses','notes'):kind==='edition'?")
        # Activity record loading state (#643): its own sections, not the destination ones.
        result = result.replace("evaluationWorkspace:()=>workspace('evaluation')", "activityWorkspace:()=>workspace('activity'),evaluationWorkspace:()=>workspace('evaluation')")
        result = result.replace("block('Programme','notes')+block('Réservation','form'):", "block('Programme','notes')+block('Réservation','form'):kind==='activity'?block('Identité','form')+block('Tarification','form')+block('Options','payments')+block('Contenu','notes'):")
        # Provider record loading state (#645).
        result = result.replace("activityWorkspace:()=>workspace('activity'),", "activityWorkspace:()=>workspace('activity'),providerWorkspace:()=>workspace('provider'),")
        result = result.replace("kind==='activity'?block('Identité','form')", "kind==='provider'?block('Informations générales','form')+block('Applicabilité','form')+block('Tarifs et facturation','payments')+block('Contacts liés','notes'):kind==='activity'?block('Identité','form')")
    if name == 'tabs.js':
        result = result.replace("event.target.closest('[data-lead]')", "event.target.closest('[data-open-key],[data-lead]')")
        result = result.replace('host.querySelector(`[data-tab-id="${id}"] [data-lead]`)?.focus()', 'host.querySelector(`[data-tab-id="${id}"]`)?.querySelector("[data-open-key],[data-lead]")?.focus()')
    if name == 'dashboard-layout.js':
        result = result.replace("const minimum=width<600?", "const minimum=width<700&&['ov_acquisition','mkt_overview'].includes(item.id)?19:width<600?")
        result = result.replace("old.card.querySelector('h2').textContent", "old.card.getAttribute('aria-label') || old.card.querySelector('h2,h3,summary')?.textContent || 'Bloc'")
        result = result.replace("card.querySelector('h2').textContent", "card.getAttribute('aria-label') || card.querySelector('h2,h3,summary')?.textContent || 'Bloc'")
        result = result.replace('root.parentElement.getBoundingClientRect()', "(root.closest('.record-scroll') || root.parentElement).getBoundingClientRect()")
        result = result.replace('root.parentElement.scrollTop', "(root.closest('.record-scroll') || root.parentElement).scrollTop")
    return result


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8', newline='\n')


def bundle_version():
    """Hash once at build time, including dependencies loaded by editors/workers."""
    digest = hashlib.sha256()
    for path in sorted(TARGET.rglob('*'), key=lambda item: item.relative_to(TARGET).as_posix()):
        if path.is_file() and path.name != 'bundle-manifest.json':
            digest.update(path.relative_to(TARGET).as_posix().encode() + b'\0')
            content = path.read_bytes()
            if path.suffix in {'.js', '.css', '.html', '.json', '.svg', '.txt', '.md', '.map'}:
                content = content.replace(b'\r\n', b'\n')
            digest.update(content + b'\0')
    return digest.hexdigest()[:20]


def build():
    TARGET.mkdir(parents=True, exist_ok=True)
    for source in SOURCE.glob('*'):
        if not source.is_file() or source.suffix not in {'.js', '.css'}:
            continue
        if source.name.startswith('verify') or source.name == 'dashboard-data.js':
            continue
        destination = TARGET / source.name
        if source.name == 'edition-data.js' or (source.name in OWNED and destination.exists()):
            continue
        write(destination, text(source.read_text(encoding='utf-8'), source.name))
    shutil.copytree(SOURCE / 'assets', TARGET / 'assets', dirs_exist_ok=True)
    for source, name in SHARED.items():
        if name in RUNTIME_SHARED and (TARGET / name).exists():
            continue
        path = ROOT / source
        if not path.is_file():
            raise SystemExit(f'Missing locked dependency: {source}')
        write(TARGET / name, text(path.read_text(encoding='utf-8'), Path(name).name))
    html = text((SOURCE / 'index.html').read_text(encoding='utf-8'), 'index.html')
    html = html.replace('<head>', '<head>\n  <!--TRIPLAN_NEXT_BOOTSTRAP-->')
    html = html.replace('<link id="theme" rel="stylesheet" href="styles.css">', '<link id="theme" rel="stylesheet" href="styles.css">\n  <link rel="stylesheet" href="triplan.css">\n  <link rel="stylesheet" href="controls-extra.css">\n  <link rel="stylesheet" href="actions.css">\n  <link rel="stylesheet" href="responsive-workspace.css">\n  <link rel="stylesheet" href="comments.css">\n  <link rel="stylesheet" href="accordion.css">\n  <link rel="stylesheet" href="confirmation.css">\n  <link rel="stylesheet" href="create-wizards.css">\n  <link rel="stylesheet" href="media-library.css">\n  <link rel="stylesheet" href="contact-channels.css">\n  <link rel="stylesheet" href="payments-modal.css">\n  <link rel="stylesheet" href="tabs-extra.css">\n  <link rel="stylesheet" href="presentation.css">')
    html = html.replace('<title>Triplan · Atelier CRM</title>', '<title>Triplan CRM · Staging</title>')
    html = re.sub(r"<script>var currentUser = 'prototype';.*?</script>", '<script>var currentUser = String(window.TriplanNextConfig.user.id); var currentUserPrefs = window.TriplanNextConfig.prefs || {}; try { currentUserPrefs = Object.assign(JSON.parse(sessionStorage.getItem("triplan-next-table-"+currentUser) || "null") || {}, currentUserPrefs); } catch {}</script>', html)
    html = html.replace('  <script defer src="dashboard-data.js"></script>\n', '')
    html = html.replace('  <script defer src="app.js">', '  <script defer src="live-data.js"></script>\n  <script defer src="record-editor.js"></script>\n  <script defer src="contact-channels.js"></script>\n  <script defer src="vendor/mention-cards.js"></script>\n  <script defer src="live-rich-editor.js"></script>\n  <script defer src="comments.js"></script>\n  <script defer src="payments.js"></script>\n  <script defer src="workspace-actions.js"></script>\n  <script defer src="account-menu.js"></script>\n  <script defer src="app.js">')
    html = re.sub(r'  <script defer src="([^"]+)"></script>\n', lambda match: match.group(0) if match.group(1) in ENTRY_SCRIPTS else '', html)
    html = html.replace('  <script defer src="ui.js">', '  <script defer src="format.js"></script>\n  <script defer src="ui.js">')
    html = html.replace('  <script defer src="vendor/jquery.js">', '  <script defer src="hooks.js"></script>\n  <script defer src="transport.js"></script>\n  <script defer src="host.js"></script>\n  <script defer src="assets.js"></script>\n  <script defer src="vendor/jquery.js">')
    html = html.replace('  <script defer src="hooks.js">', '  <script defer src="i18n.js"></script>\n  ' + I18N_TOKEN + '\n  <script defer src="hooks.js">', 1)
    html = html.replace('  <script defer src="app.js">', '  <script defer src="workspace-preferences.js"></script>\n  <script defer src="responsive-workspace.js"></script>\n  <script defer src="vendor/confirmations.js"></script>\n  <script defer src="confirmation.js"></script>\n  <script defer src="create-wizards.js"></script>\n  <script defer src="media-library.js"></script>\n  <script defer src="app.js">')
    html = html.replace('id="app"', 'id="app" data-layout-pending')
    html = html.replace('</head>', '<style>#app[data-layout-pending] #split-layout{visibility:hidden}</style></head>')
    html = html.replace('  <script defer src="app.js">', '  <script defer src="row-context-menu.js"></script>\n  <script defer src="app.js">')
    # Saved header and mobile menus (#623): the dock stays hidden until menu-nav.js renders the role's slots.
    html = html.replace('  <script defer src="app.js">', '  <script defer src="menu-nav.js"></script>\n  <script defer src="app.js">')
    # « Mes tâches » and the task-notification bell (#624).
    html = html.replace('  <script defer src="app.js">', '  <script defer src="task-center.js"></script>\n  <script defer src="app.js">')
    html = html.replace('  <link rel="stylesheet" href="presentation.css">', '  <link rel="stylesheet" href="presentation.css">\n  <link rel="stylesheet" href="task-center.css">')
    # Lead record coupon and WhatsApp group blocks (#632).
    html = html.replace('  <script defer src="app.js">', '  <script defer src="lead-coupon.js"></script>\n  <script defer src="lead-whatsapp-group.js"></script>\n  <script defer src="app.js">')
    # Contact record duplicates (#637).
    html = html.replace('  <script defer src="app.js">', '  <script defer src="contact-duplicates.js"></script>\n  <script defer src="contact-loyalty.js"></script>\n  <script defer src="app.js">')
    html = html.replace('  <link rel="stylesheet" href="presentation.css">', '  <link rel="stylesheet" href="presentation.css">\n  <link rel="stylesheet" href="contact-extras.css">')
    # Status, payment, messages, trash and Google Sheets actions on the selected leads (#630).
    html = html.replace('  <script defer src="app.js">', '  <script defer src="lead-bulk-actions.js"></script>\n  <script defer src="app.js">')
    html = html.replace('<nav class="mobile-dock" aria-label="Navigation mobile">', '<nav class="mobile-dock" aria-label="Navigation mobile" hidden>')
    html = html.replace('<div class="collection-page" data-collection-page="editions" id="editions-page" hidden></div>', '<div class="collection-page" data-collection-page="editions" id="editions-page" hidden></div><div class="collection-page" data-collection-page="destinations" id="destinations-page" hidden></div><div class="collection-page" data-collection-page="activities" id="activities-page" hidden></div><div class="collection-page" data-collection-page="prestataires" id="providers-page" hidden></div><div class="collection-page" data-collection-page="evaluations" id="evaluations-page" hidden></div><div class="collection-page" data-collection-page="contacts" id="contacts-page" hidden></div><div class="collection-page" data-collection-page="wishlists" id="wishlists-page" hidden></div><div class="collection-page" data-collection-page="newsletter" id="newsletter-page" hidden></div><div class="collection-page" data-collection-page="blacklist-requests" id="blacklist-requests-page" hidden></div><div class="collection-page" data-collection-page="users" id="users-page" hidden></div><div class="collection-page" data-collection-page="tasks" id="tasks-page" hidden></div><div class="collection-page" data-collection-page="task-types" id="task-types-page" hidden></div>')
    html = html.replace('Prototype local', 'Staging · Nouvelle interface').replace('Triplan, accueil du prototype', 'Triplan, accueil du CRM')
    html = html.replace('Nora Saïdi', '<!--TRIPLAN_NEXT_USER_NAME-->').replace('>NS<', '><!--TRIPLAN_NEXT_USER_INITIALS--><')
    html = html.replace('Staging · Nouvelle interface', '<!--TRIPLAN_NEXT_ENVIRONMENT-->')
    # Brand (#1017): the renderer fills these tokens from CrmNext::brand(), the preview from its own copy.
    for brand_text, token in BRAND_TEXT:
        html = html.replace(brand_text, token)
    write(TARGET / 'index.html', html)
    write(TARGET / 'bundle-manifest.json', json.dumps({'reference': 'prototypes/crm-leads', 'assetVersion': bundle_version(), 'runtimeOwned': sorted(OWNED | RUNTIME_SHARED), 'dependencies': SHARED}, ensure_ascii=False, indent=2) + '\n')


CORE_MANIFEST = TARGET / 'core-manifest.json'
GLOBAL_DEFINITION = re.compile(r'\b(?:window|globalThis|self)(?:\.([A-Za-z_]\w*)|\[\s*[\'"]([A-Za-z_]\w*)[\'"]\s*\])\s*(?:=(?!=)|\|\|=|\?\?=)')
FILE_REFERENCE = re.compile(r'[\'"`]((?:[\w.-]+/)*[\w.-]+\.(?:js|css))[\'"`?]')


def core_groups(manifest):
    """Owner of each bundle path: 'core', a module name, or 'triplan' (everything not listed)."""
    owners = {name: 'core' for name in manifest['core']}
    for module, spec in manifest['modules'].items():
        owners.update({name: module for name in spec['files']})

    def owner(rel):
        if rel in owners:
            return owners[rel]
        return next((group for name, group in owners.items() if name.endswith('/') and rel.startswith(name)), 'triplan')
    return owners, owner


def core_isolation(manifest):
    """Core files reach only the core; a module reaches the core, itself and the modules it uses (#1017)."""
    problems = []
    owners, owner = core_groups(manifest)
    for name in owners:
        if not (TARGET / name).exists():
            problems.append(f'core-manifest.json lists a missing file: {name}')
    allowed = {'core': {'core'}}
    for module, spec in manifest['modules'].items():
        allowed[module] = {'core', module, *spec.get('uses', [])}
        for used in spec.get('uses', []):
            if used not in manifest['modules']:
                problems.append(f'Module {module} uses an unknown module: {used}')
    scripts = sorted(path.relative_to(TARGET).as_posix() for path in list(TARGET.glob('*.js')) + list((TARGET / 'vendor').glob('*.js')))
    texts = {rel: (TARGET / rel).read_text(encoding='utf-8', errors='replace') for rel in scripts}
    defined = {}
    for rel, text in texts.items():
        for match in GLOBAL_DEFINITION.finditer(text):
            defined.setdefault(match.group(1) or match.group(2), set()).add(owner(rel))
    foreign = {name: groups for name, groups in defined.items() if len(name) > 5 and name not in manifest.get('ignoredGlobals', [])}
    for rel, text in texts.items():
        group = owner(rel)
        if group == 'triplan':
            continue
        reachable = allowed[group]
        for number, line in enumerate(text.splitlines(), 1):
            for word in set(re.findall(r'[A-Za-z_]\w{5,}', line)):
                groups = foreign.get(word)
                if groups and not groups & reachable:
                    problems.append(f'{rel}:{number}: {group} file references {word}, defined by {"/".join(sorted(groups))} code')
            for name in FILE_REFERENCE.findall(line):
                target = name if (TARGET / name).is_file() else None
                if target and owner(target) not in reachable:
                    problems.append(f'{rel}:{number}: {group} file loads {name} ({owner(target)})')
    vocabulary = manifest.get('vocabulary')
    if vocabulary:
        pattern = re.compile(vocabulary['pattern'], re.I)
        for name, recorded in sorted(vocabulary['counts'].items()):
            count = len(pattern.findall((TARGET / name).read_text(encoding='utf-8', errors='replace')))
            if count > recorded:
                problems.append(f'{name}: {count} Triplan words, the ratchet allows {recorded}. Move the Triplan part to a Triplan file or a hook (docs/crm-next-core.md).')
            elif count < recorded:
                print(f'Core vocabulary ratchet: {name} now has {count} Triplan words; lower its count in core-manifest.json to {count}.')
    return problems


def dictionary_problems():
    """Dictionaries (#1047): strict JSON for their folder's locale, no duplicate key, same placeholders, no markup."""
    problems = []
    for path in sorted((TARGET / 'i18n').glob('*/*.js')):
        rel, locale = path.relative_to(TARGET).as_posix(), path.parent.name
        match = DICTIONARY.match(path.read_text(encoding='utf-8'))
        if not match or match.group(1) != locale:
            problems.append(f"{rel}: expected one CrmNextI18n.add('{locale}', {{...}}) call around a JSON object")
            continue

        def pairs(items, rel=rel):
            keys = [key for key, _ in items]
            problems.extend(f'{rel}: duplicate entry {key!r}' for key in sorted({key for key in keys if keys.count(key) > 1}))
            return dict(items)
        try:
            entries = json.loads(match.group(2), object_pairs_hook=pairs)
        except ValueError as error:
            problems.append(f'{rel}: invalid JSON ({error})')
            continue
        for source, translated in entries.items():
            if not isinstance(translated, str) or not translated.strip():
                problems.append(f'{rel}: empty translation for {source!r}')
            elif sorted(re.findall(r'\{\w+\}', source)) != sorted(re.findall(r'\{\w+\}', translated)):
                problems.append(f'{rel}: placeholders differ for {source!r}')
            elif any(translated.count(char) > source.count(char) for char in '<>&"'):
                problems.append(f'{rel}: the translation of {source!r} adds markup characters')
    return problems


def check():
    problems = []
    shell = (TARGET / 'index.html').read_text(encoding='utf-8')
    for brand_text, token in BRAND_TEXT:
        if token not in shell or brand_text in shell:
            problems.append(f'Brand text must come from the renderer token {token}')
    manifest = json.loads((TARGET / 'bundle-manifest.json').read_text(encoding='utf-8'))
    if manifest.get('assetVersion') != bundle_version():
        problems.append('Stale asset version: rebuild the CRM next bundle')
    html = (TARGET / 'index.html').read_text(encoding='utf-8')
    if html.count('<!--TRIPLAN_NEXT_BOOTSTRAP-->') != 1:
        problems.append('Missing or duplicated bootstrap token')
    first = html.find('<script defer src=')
    if html.count(I18N_TOKEN) != 1 or first != html.find('<script defer src="i18n.js">') or not first < html.find(I18N_TOKEN) < html.find('<script defer src="hooks.js">'):
        problems.append('i18n.js must be the first script, followed once by the dictionary token ' + I18N_TOKEN)
    problems += dictionary_problems()
    entry_scripts = set(re.findall(r'<script defer src="([^"]+)"', html))
    if len(re.findall(r'<script defer src="([^"]+)"', html)) != len(entry_scripts):
        problems.append('Duplicate entry script')
    if entry_scripts != ENTRY_SCRIPTS:
        problems.append(f'Unexpected entry scripts: {sorted(entry_scripts ^ ENTRY_SCRIPTS)}')
    for name in re.findall(r'(?:src|href)="([^"?#]+)', html):
        if name.startswith(('data:', '#', 'http')) or name in {'./'}:
            continue
        if not (TARGET / name).is_file():
            problems.append(f'Missing entry asset: {name}')
    for path in list(TARGET.glob('*.js')) + list(TARGET.glob('*.css')) + list((TARGET/'vendor').glob('*.js')) + [TARGET / 'index.html']:
        content = path.read_text(encoding='utf-8')
        if '/crm/assets/' in content or '/vendor/' in content or '/assets/fullcalendar/' in content or '/assets/tinymce' in content:
            problems.append(f'Unbundled runtime URL: {path.name}')
    for name in SHARED.values():
        if not (TARGET / name).is_file():
            problems.append(f'Missing runtime dependency: {name}')
    worker = (TARGET / 'vendor/export-worker.js').read_text(encoding='utf-8')
    for name in re.findall(r"['\"]([^'\"]+\.js)['\"]", worker):
        if not (TARGET / 'vendor' / name).is_file():
            problems.append(f'Missing export worker dependency: {name}')
    for forbidden in ['dashboard-data.js', 'leads-ui/', 'crm-ui-evolution.css', 'bootstrap', 'argon.min.css']:
        if forbidden in html:
            problems.append(f'Forbidden entry dependency: {forbidden}')
    fields = (TARGET / 'vendor/task-fields.js').read_text(encoding='utf-8')
    if 'TriplanCreationDatePicker' in fields or 'task-create-choice choice-control' not in fields:
        problems.append('Task form adapter no longer matches assets/js/admin/assignments/fields.js')
    edition = (TARGET / 'edition-data.js').read_text(encoding='utf-8')
    if 'window.fetch=' in edition or 'local-fixtures' in edition:
        problems.append('Fixture network interception is forbidden')
    problems += core_isolation(json.loads(CORE_MANIFEST.read_text(encoding='utf-8')))
    if problems:
        raise SystemExit('\n'.join(problems))
    print('CRM next bundle isolation: passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Validate without rewriting the bundle')
    args = parser.parse_args()
    if not args.check:
        build()
    check()
