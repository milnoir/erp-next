"""Promote the approved local UI into the isolated staging frontend.

The workshop is the visual reference. Runtime adapters (app.js, live-data.js and
edition-data.js) are deliberately never overwritten after their first creation.
No legacy theme, shell, record controller or stylesheet is loaded at runtime.

Any CRM Next application (#1096) runs the core checks without Triplan's prototypes/ or classic files:
    python scripts/build-crm-next.py --check-core [--bundle DIR]
Triplan runs `--check` (the core checks, then its own) or no option (build, then check).
The asset version is not written here: the renderer computes it from the deployed files (#1271).
"""
from pathlib import Path
import argparse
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
    'tabs.js', 'tab-groups.js', 'table-reorder.js', 'shell.js', 'layout.js',
    'collection-table.js', 'workspace.js', 'record-actions.js',
    'live-data.js', 'record-editor.js', 'vendor/rich-editor.js', 'vendor/mention-cards.js', 'live-rich-editor.js', 'comments.js', 'payments.js', 'workspace-actions.js', 'account-menu.js', 'app.js',
}
ENTRY_SCRIPTS.update({'responsive-workspace.js', 'format.js', 'assets.js', 'row-context-menu.js', 'menu-nav.js', 'task-center.js'})
OWNED.update({'assets.js','layout.js'})
OWNED.update({'tabs.js', 'tab-groups.js', 'tabs-extra.css', 'format.js', 'presentation.css', 'lead-details.js'})
OWNED.update({'edition-bulk-actions.js', 'edition-data.js', 'edition-editor.js', 'edition-page.js', 'edition-settings.js', 'edition-record-actions.js', 'edition-whatsapp-group.js', 'editions.js', 'editions-workspace.css'})
OWNED.update({'edition-calendar.css', 'destination-data.js', 'destinations.js', 'destinations-workspace.css'})
OWNED.update({'workspace-preferences.js','accordion.css','contact-channels.js','contact-channels.css'})
ENTRY_SCRIPTS.update({'workspace-preferences.js','contact-channels.js'})
OWNED.update({'confirmation.js','confirmation.css','create-wizards.js','create-wizards.css','media-library.js','media-library.css','destination-editor.js','destination-catalogues.js'})
ENTRY_SCRIPTS.update({'vendor/confirmations.js','confirmation.js','create-wizards.js','media-library.js'})
RUNTIME_SHARED.add('vendor/rich-editor.js')
OWNED.update({'destination-preview.js','destination-preview.css','destination-photos.js','destination-photos.css','media-crop.js','media-crop.css'})
# « Bibliothèque vidéos » (#1851).
OWNED.add('destination-videos.js')
OWNED.update({'device-preview.js','booking-form-builder.js','booking-forms-page.js','booking-forms.css','destination-page.js','destination-page.css'})
OWNED.update({'dashboards.js','dashboards.css','dashboard-charts.js','dashboard-transport.js','evaluation-data.js','evaluations.js','evaluations-page.js','evaluations.css'})
OWNED.update({'contacts-page.js','contacts.css'})
OWNED.update({'user-phone.css','row-context-menu.js','user-data.js','user-phone.js','users.js','users-page.js','users.css','personal-pages.js','personal-pages.css','profile-avatar.js'})
OWNED.update({'menu-data.js','menu-editor.js','menu-editor.css','menu-nav.js','task-center.js','task-center.css'})
# Actions on the selected leads (#630).
OWNED.add('lead-bulk-actions.js')
ENTRY_SCRIPTS.add('lead-bulk-actions.js')
# Lead record coupon and WhatsApp group (#632).
OWNED.update({'lead-coupon.js', 'lead-whatsapp-group.js'})
ENTRY_SCRIPTS.update({'lead-coupon.js', 'lead-whatsapp-group.js'})
# « Même expérience que » on a YouVIP or Business request (#1442).
OWNED.add('lead-trip-link.js')
ENTRY_SCRIPTS.add('lead-trip-link.js')
# Link or unlink two leads (#1697).
OWNED.add('lead-links.js')
ENTRY_SCRIPTS.add('lead-links.js')
OWNED.add('record-actions.js')  # Runtime section accordions are not prototype actions.
# Activity catalogue and record (#643), loaded on demand.
OWNED.update({'activity-data.js', 'activities.js', 'activity-editor.js', 'activity-page.js', 'activities-workspace.css'})
# Field app « Terrain » (#830), loaded on its own page only.
OWNED.update({'field-sync.js', 'field-app.js', 'field-app.css'})
# Edition « Programme terrain » (#832), « Encaissements terrain » (#833) and « Activités terrain » (#834) blocks, loaded with the edition scripts.
OWNED.update({'edition-field-programme.js', 'edition-field-payments.js', 'edition-field-activities.js', 'edition-field-expenses.js', 'edition-field-calls.js', 'edition-field-bilan.js'})
# Edition « Rooming » (#642), loaded with the edition scripts.
OWNED.add('edition-rooming.js')
# Edition « Chambres » (#1165): the rooms chosen in each hébergement's plan, loaded with the edition scripts.
OWNED.add('edition-rooms.js')
OWNED.add('edition-placement.js')
RUNTIME_SHARED.update({'vendor/edition-editor.js', 'vendor/provider-link.js', 'vendor/table-framework.js'})
# Prestataires « Tarifs transport » (#871): page adapter over the shared grid engine.
OWNED.update({'prestataires-page.js', 'prestataires.css'})
# Provider directory and record (#645), loaded on the Prestataires page.
OWNED.update({'provider-data.js', 'providers.js', 'provider-page.js', 'providers-workspace.css', 'provider-editor.js'})
OWNED.update({'room-map.js', 'room-map.css'})
# « Favoris clients » (#923), loaded on its own page.
OWNED.update({'wishlist-page.js', 'wishlists.css'})
# « Newsletter » (#633), loaded on /CRM/leads?tab=cold.
OWNED.update({'newsletter-page.js', 'newsletter.css'})
# Contact record duplicates (#637): merge and dissociation.
OWNED.update({'contact-duplicates.js', 'contact-loyalty.js', 'contact-extras.css'})
ENTRY_SCRIPTS.update({'contact-duplicates.js', 'contact-loyalty.js'})
# Contact record consent register (#960), read-only.
OWNED.add('contact-consent.js')
ENTRY_SCRIPTS.add('contact-consent.js')
# Message journal (#962): a message's steps, and the contact record's « Messages ».
OWNED.update({'message-timeline.js', 'contact-messages.js'})
ENTRY_SCRIPTS.update({'message-timeline.js', 'contact-messages.js'})
# Contact identity register (#961): the contact record's shared addresses and who receives their messages.
OWNED.add('contact-identities.js')
ENTRY_SCRIPTS.add('contact-identities.js')
# « Demandes de blacklist » (#634), loaded on its own page.
OWNED.update({'blacklist-requests-page.js', 'blacklist-requests.css'})
# « Doublons clients » (#638), loaded on its own page.
OWNED.update({'client-duplicates-page.js', 'client-duplicates.css'})
# Team evaluation form (#647), loaded on its own page only.
OWNED.update({'team-evaluation.js', 'team-evaluation.css'})
# « Évaluations équipe » (#648): the office list and records, loaded on their own page only.
OWNED.update({'team-evaluations-data.js', 'team-evaluations.js', 'team-evaluations-page.js', 'team-evaluations.css'})
# « Mes évaluations » (#649): the accompagnateur's anonymous customer evaluations.
OWNED.update({'my-evaluations-data.js', 'my-evaluations.js', 'my-evaluations-page.js', 'my-evaluations.css'})
# « Coûts & publicités » (#651): the production costs page, loaded on its own page only.
OWNED.update({'ad-costs-data.js', 'ad-costs-page.js', 'ad-costs.css', 'ad-costs-campaigns.js', 'ad-costs-campaigns.css'})
# The campaign table also draws the Marketing dashboard's « Campagnes » block (#1238), so it loads with the shell.
ENTRY_SCRIPTS.add('ad-costs-campaigns.js')
# Status, budget and the three actions of a Meta campaign in that table (#1602).
OWNED.add('ad-costs-campaign-actions.js')
ENTRY_SCRIPTS.add('ad-costs-campaign-actions.js')
# The Marketing dashboard's « Délai entre le premier contact et la réservation » block (#1588).
OWNED.add('first-contact-block.js')
ENTRY_SCRIPTS.add('first-contact-block.js')
# « Fidélité » (#652): the loyalty register, loaded on its own page only.
OWNED.update({'loyalty-data.js', 'loyalty-page.js', 'loyalty-page.css'})
# « Codes promo » (#653): the travel promotion codes and their record, loaded on their own page only.
OWNED.update({'travel-promotions-data.js', 'travel-promotions.js', 'travel-promotions-page.js', 'travel-promotions.css'})
# « Boutique » (#654): the classic shop tabs, the product and promotion records, loaded on their own page only.
OWNED.update({'commerce-data.js', 'commerce-product.js', 'commerce-discount.js', 'commerce-page.js', 'commerce.css'})
# « Emails » (#657): the classic email centre.
OWNED.update({'emails-page.js', 'emails-templates.js', 'emails-layouts.js', 'emails.css'})
# « WhatsApp » (#658): the classic WhatsApp page, loaded on its own page only.
OWNED.update({'whatsapp-page.js', 'whatsapp.css'})
# « Contenu du site » (#665): the classic website content editor, loaded on its own page only.
OWNED.update({'website-content-page.js', 'website-content.css'})
# « Référencement (SEO) » (#665 part 3): the classic SEO overview and pages, loaded on their own page only.
OWNED.update({'seo-page.js', 'seo.css'})
# « Google Analytics 4 » and « Chargeur de campagnes Meta » (#666 part 2): the classic loaders, loaded on their own pages only.
OWNED.update({'ga4-loader-page.js', 'meta-loader-page.js', 'analytics-loaders.css'})
# « Simulateur de tracking » (#667): the classic tracking map and simulation, loaded on its own page only.
OWNED.update({'tracking-simulator-page.js', 'tracking-simulator.css'})
# « Tâches planifiées » (#668): the classic scheduled-jobs audit, loaded on its own page only.
OWNED.update({'cron-audit-page.js', 'cron-audit.css'})
# « RH › Employés » (#1368): the private employee files, loaded on their own page only.
OWNED.update({'employees-data.js', 'employees.js', 'employees-page.js', 'employees.css'})
# « RH › Caisses » (#1373): the accompagnateurs' cash, loaded on its own page only.
OWNED.update({'cash-data.js', 'cash.js', 'cash-page.js', 'cash.css'})
# « RH › Paie des voyages » (#1371): each trip's accompagnateur pay and the pay settings, loaded on their own page only.
OWNED.update({'trip-pay-page.js', 'trip-pay.css'})
# « RH › Relevés de paie » and « Ma paie » (#1372): the monthly statements and the person's own, loaded on their pages only.
OWNED.update({'pay-statements-page.js', 'pay-statements.css', 'my-pay-page.js'})
# Leave (#1377): « Mes congés », « RH › Congés » and the « Congés » card of an employee file, loaded there only.
OWNED.update({'leave.js', 'leave.css', 'my-leave-page.js', 'leave-page.js', 'leave-card.js'})
# Equipment (#1587): « RH › Matériel », « Mon matériel » and the « Matériel » card of an employee file, loaded there only.
OWNED.update({'equipment.js', 'equipment-record.js', 'equipment-page.js', 'my-equipment-page.js', 'equipment.css'})
# « Suppressions de compte » (#1751): the customers who delete their account, loaded on its own page only.
OWNED.update({'account-deletions.js', 'account-deletions-record.js', 'account-deletions-page.js', 'account-deletions.css'})
# « RH › Paie des salariés » (#1375): the salaried payroll and its settings, loaded on their own page only.
OWNED.update({'payroll-page.js', 'payroll-settings.js', 'payroll.css'})
# Accompagnateur experience (#1431): the « Expérience » card of a member's record and « Mon expérience », loaded there only.
OWNED.update({'experience.js', 'experience.css'})
# « Mes disponibilités » and « Disponibilités » (#1432): accompagnateur availability, loaded on its two pages only;
# « Demandes en attente » (#1434) only on the organisers' views.
OWNED.update({'availability-page.js', 'availability-requests.js', 'availability.css'})
# The organisers' month grid of availability (#1433), on « Disponibilités » without ?user_id=.
OWNED.update({'availability-grid.js', 'availability-grid.css'})
# « Formulaires d’évaluation » (#650): the classic evaluation forms configuration, loaded on its own page only.
OWNED.update({'evaluation-forms-page.js', 'evaluation-forms.css'})
# « Cycles de vie et workflows » (#664): the classic lifecycle and workflow manager, loaded on its own page only.
OWNED.update({'lifecycles-page.js', 'lifecycles.css'})
# « Notifications push » (#659): the classic push subscriptions and devices page, loaded on its own page only.
OWNED.update({'push-settings-page.js', 'push-settings.css'})
# « Clés API & intégrations » (#666): the classic API keys page, loaded on its own page only.
OWNED.update({'api-keys-page.js', 'api-keys.css'})
# « Docs » (#668): the classic guides list and guides, loaded on their own page only.
OWNED.update({'docs-page.js', 'docs.css'})
# « Sources explicites » (#635) and « Migrations & corrections techniques » (#668): the classic DRY / Recovery pages, loaded
# on their own pages only, with client-duplicates.css (#638) for the shared DRY page primitives.
OWNED.update({'explicit-sources-page.js', 'data-recovery-page.js', 'data-recovery-evaluations.js', 'data-recovery.css'})
# « Options Triplan » (#663): the classic options page, loaded on its own page only.
OWNED.update({'triplan-options-page.js', 'triplan-options.css'})
# « Finance » (#662): the classic payment methods and targets editor, loaded on its own page only.
OWNED.update({'finance-page.js', 'finance.css'})
# « Historique des fiches » (#668): the classic record history, loaded on its own page only.
OWNED.update({'object-history-page.js', 'object-history.css'})
# « Marketing › Réglages » (#959), loaded on its own page only.
OWNED.update({'marketing-settings.js', 'marketing-settings.css'})
# « Marketing › Audiences » (#963), loaded on its own page only.
OWNED.update({'audiences-page.js', 'audiences.css'})
# « Marketing › Campagnes » (#968), loaded on its own page only.
OWNED.update({'campaigns-page.js', 'campaigns.css', 'fill-departures.js', 'fill-departures.css', 'journeys.js', 'journeys.css'})
# « Marketing › Modèles WhatsApp » (#966), loaded on its own page only.
OWNED.update({'whatsapp-templates-page.js', 'whatsapp-templates.css'})
# « Marketing › Boîte de réception » (#977), loaded on its own page only.
OWNED.update({'inbox-page.js', 'inbox.css'})
# « Listes d’attente » (#989), loaded on its own page only.
OWNED.update({'waitlist-page.js', 'waitlist.css'})
# « Marketing › Emails marketing » (#972), loaded on its own page only.
OWNED.update({'email-reputation-page.js', 'email-reputation.css'})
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
# Record lifecycle (#1094): the core workspace, the generic modules' kinds and pages, then Triplan's app.js.
# index.html is the neutral core shell (shell.html) with the modules' lines and Triplan's parts below (compose_shell()).
OWNED.update({'shell.html', 'workspace-host.js', 'task-host.js', 'user-host.js', 'personal-host.js', 'dashboard-host.js', 'menu-host.js'})
ENTRY_SCRIPTS.update({'workspace-host.js', 'task-host.js', 'user-host.js', 'personal-host.js', 'dashboard-host.js', 'menu-host.js'})
# Calendar module (#1116): the « Agenda » page, its data and its English dictionary.
OWNED.update({'calendar-host.js', 'calendar-data.js', 'calendar-page.js', 'calendar-page.css'})
ENTRY_SCRIPTS.add('calendar-host.js')
# Contacts module (#1117): the channel card is the module's; Triplan's lead « Contact lié » picker wraps it.
OWNED.add('lead-contact-link.js')
ENTRY_SCRIPTS.add('lead-contact-link.js')
# Contacts module (#1117): the contact kind and « Contacts » page (contact-host.js), its data and record; Triplan
# describes its B2C, B2B and provider lists in contact-segments.js, loaded right before contacts-page.js.
OWNED.update({'contact-host.js', 'contact-data.js', 'contact-record.js', 'contact-segments.js'})
ENTRY_SCRIPTS.add('contact-host.js')
# Compatibility module legacy-names (#1187): the earlier Triplan*/Prototype* names of the core globals, for Triplan's
# code and the modules that still read them; loaded right after the dictionaries, before hooks.js.
OWNED.add('legacy-names.js')
ENTRY_SCRIPTS.add('legacy-names.js')
# Record types (#1187 part 5): Triplan's description of its record kinds for the core's registries,
# loaded right after create-wizards.js.
OWNED.add('record-types.js')
ENTRY_SCRIPTS.add('record-types.js')
# Core files generated from a source (text()) that take the neutral names by a rename at build time; the others are
# edited in place (docs/crm-next-core.md, « Neutral names »). Keys are text()'s file names.
NEUTRAL_COPIES = {'table-reorder.js', 'segments.js', 'motion.js', 'export-formats.js', 'export-worker.js'}  # segments.js: also vendor/


def neutral_names():
    """Earlier name -> neutral name, from the table of the compatibility module legacy-names."""
    path = TARGET / 'legacy-names.js'
    return {old: neutral for neutral, old in re.findall(r"(CrmNext\w+): '(\w+)'", path.read_text(encoding='utf-8'))} if path.is_file() else {}


# Triplan's own styles and scripts, each list loaded right after a line of the shell with the modules' lines in place
# (compose_project()). A module's lines and their place are in core-manifest.json (#1304).
SHELL_AFTER = {
    'styles.css': ['triplan.css', 'ad-costs-campaigns.css'],
    'contact-channels.css': ['payments-modal.css'],
    'presentation.css': ['contact-extras.css'],
    'records.js': ['lead-details.js'],
    'collection-table.js': ['workspace.js'],
    'record-actions.js': ['live-data.js'],
    'contact-channels.js': ['lead-contact-link.js'],
    'comments.js': ['payments.js'],
    'create-wizards.js': ['record-types.js'],
    'task-center.js': ['lead-coupon.js', 'lead-whatsapp-group.js', 'lead-trip-link.js', 'lead-links.js', 'contact-duplicates.js', 'contact-loyalty.js', 'contact-consent.js', 'contact-identities.js', 'message-timeline.js', 'contact-messages.js', 'lead-bulk-actions.js'],
    # The application's entry: after the generic modules' kinds and pages, app.js last (docs/crm-next-core.md).
    'menu-host.js': ['ad-costs-campaign-actions.js', 'ad-costs-campaigns.js', 'first-contact-block.js', 'app.js'],
}
# Triplan's static shell: its menu, heading, leads collection and region labels in place of the neutral ones.
SHELL_REPLACE = [
    ('<a class="skip-link" href="#workspace">Aller au contenu</a>', '<a class="skip-link" href="#lead-list">Aller aux leads</a>'),
    ('<nav class="expanded-nav" aria-label="Menu CRM">\n      </nav>', '''<nav class="expanded-nav" aria-label="Menu CRM">
        <div class="nav-section">Espace de travail</div>
        <details class="nav-group dashboard-nav-group"><summary><i class="fa-solid fa-house" aria-hidden="true"></i>Tableaux de bord<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children"><button class="nav-item" data-dashboard="leads">Leads</button><button class="nav-item" data-dashboard="sales">Sales</button><button class="nav-item" data-dashboard="marketing">Marketing</button></div></details>
        <button class="nav-item" data-preview-page="Mes tâches"><i class="fa-solid fa-list-check" aria-hidden="true"></i>Mes tâches<span class="nav-count">4</span></button>
        <details class="nav-group" open><summary><i class="fa-solid fa-users" aria-hidden="true"></i>Relation client<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children">
          <details class="nav-group" open><summary><i class="fa-solid fa-address-book" aria-hidden="true"></i>Leads<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div id="pipelines" class="nav-children"></div></details>
          <button class="nav-item" data-preview-page="Contacts"><i class="fa-solid fa-id-card" aria-hidden="true"></i>Contacts</button>
        </div></details>
        <details class="nav-group"><summary><i class="fa-solid fa-calendar-days" aria-hidden="true"></i>Organisation<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children"><button class="nav-item" data-preview-page="Éditions">Éditions</button><button class="nav-item" data-preview-page="Planning équipe">Planning équipe</button><button class="nav-item" data-preview-page="Prestataires">Prestataires</button></div></details>
        <details class="nav-group"><summary><i class="fa-solid fa-compass" aria-hidden="true"></i>Catalogue<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children"><button class="nav-item" data-preview-page="Destinations">Destinations</button><button class="nav-item" data-preview-page="Activités">Activités</button><button class="nav-item" data-preview-page="Produits">Produits</button></div></details>
        <div class="nav-section">Gestion</div>
        <details class="nav-group"><summary><i class="fa-solid fa-chart-line" aria-hidden="true"></i>Marketing<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children"><button class="nav-item" data-preview-page="Campagnes">Campagnes</button><button class="nav-item" data-preview-page="Communications">Communications</button></div></details>
        <details class="nav-group"><summary><i class="fa-solid fa-sliders" aria-hidden="true"></i>Configuration<i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children"><button class="nav-item" data-preview-page="Menus">Menus</button><button class="nav-item" data-preview-page="Utilisateurs et rôles">Utilisateurs et rôles</button></div></details>
      </nav>'''),
    ('<nav class="rail-nav" aria-label="Raccourcis CRM" hidden>\n      </nav>', '''<nav class="rail-nav" aria-label="Raccourcis CRM" hidden>
        <button class="rail-button" data-dashboard-rail aria-label="Tableaux de bord" title="Tableaux de bord" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-house" aria-hidden="true"></i></button>
        <button class="rail-button" data-preview-page="Mes tâches" aria-label="Mes tâches" title="Mes tâches"><i class="fa-solid fa-list-check" aria-hidden="true"></i></button>
        <span class="rail-divider"></span>
        <button class="rail-button" data-rail="0" aria-label="Relation client" title="Relation client" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-address-book" aria-hidden="true"></i></button>
        <button class="rail-button" data-rail="1" aria-label="Organisation" title="Organisation" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-calendar-days" aria-hidden="true"></i></button>
        <button class="rail-button" data-rail="2" aria-label="Catalogue" title="Catalogue" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-compass" aria-hidden="true"></i></button>
        <span class="rail-divider"></span>
        <button class="rail-button" data-rail="3" aria-label="Marketing" title="Marketing" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></button>
        <button class="rail-button" data-rail="4" aria-label="Configuration" title="Configuration" aria-expanded="false" aria-controls="rail-menu"><i class="fa-solid fa-sliders" aria-hidden="true"></i></button>
      </nav>'''),
    ('<h1 class="page-title"></h1>', '<h1 class="page-title">Leads</h1>'),
    ('<div class="header-actions"><button class="button primary global-create"', '<div class="header-actions"><button class="icon-button header-task" data-preview-page="Mes tâches" aria-label="Mes tâches, 4 à suivre" title="Mes tâches"><i class="fa-solid fa-list-check" aria-hidden="true"></i><span class="notification-dot" aria-hidden="true"></span></button><button class="button primary global-create"'),
    ('aria-label="Contenu" hidden></main>', 'aria-label="Tableaux de bord" hidden></main>'),
    ('<section class="list-pane" aria-label="Liste des fiches">\n    </section>', '''<section class="list-pane" aria-label="Liste des leads">
      <div class="collection-page" data-collection-page="leads">
      <header class="list-header">
        <div class="list-controls">
        <div class="filters">
          <div id="pipeline-filters" class="crm-pipe-bar" data-lead-pipeline="sample"></div>
        </div>
        <button id="list-filter-button" class="list-filter-button" data-action="list-filters" aria-label="Filtres personnalisés"><i class="fa-solid fa-filter" aria-hidden="true"></i><span>Filtres</span><span class="filter-count" hidden></span></button>
        <div id="table-tools" class="table-tools" hidden></div>
        <div class="pane-actions"><button class="pane-expand" data-action="view" aria-label="Afficher la liste en grand" title="Agrandir la liste"><i class="fa-solid fa-expand" aria-hidden="true"></i><span>Agrandir</span></button></div>
        </div>
        <div hidden><input id="search" type="search" aria-label="Rechercher un lead"><select id="status-filter" data-skip-choice></select><select id="payment-filter" data-skip-choice></select><select id="trip-filter" data-skip-choice multiple></select></div>
        <button class="text-button clear-filters" id="clear-filters" hidden>Effacer les filtres</button>
      </header>
      <div class="selection-bar" id="selection-bar" hidden><span role="status"></span><button id="open-selection" type="button">Ouvrir</button><button id="clear-selection" type="button">Effacer</button></div>
      <div class="data-block">
      <div id="lead-list" class="lead-list" tabindex="-1"></div>
      <div id="table-region" class="table-region" hidden><div id="sample-datatable"></div></div>
      </div>
      <div id="table-pagination" hidden></div>
      <footer id="list-pagination" class="list-pagination"><span id="result-count"></span><label><span class="sr-only">Lignes par page</span><select id="list-page-size" aria-label="Lignes par page"><option selected>20</option><option>50</option><option>100</option><option>200</option></select></label><div class="list-pager"><button class="icon-button" data-list-page="previous" aria-label="Page précédente"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button><span id="list-page-range" aria-live="polite"></span><button class="icon-button" data-list-page="next" aria-label="Page suivante"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button></div></footer>
      </div>
      ''' + ''.join(f'<div class="collection-page" data-collection-page="{page}" id="{region}" hidden></div>' for page, region in [
        ('editions', 'editions-page'), ('destinations', 'destinations-page'), ('activities', 'activities-page'), ('prestataires', 'providers-page'),
        ('evaluations', 'evaluations-page'), ('contacts', 'contacts-page'), ('wishlists', 'wishlists-page'), ('newsletter', 'newsletter-page'),
        ('blacklist-requests', 'blacklist-requests-page'), ('users', 'users-page'), ('tasks', 'tasks-page'), ('task-types', 'task-types-page')]) + '''
    </section>'''),
    ('aria-label="Largeur de la liste des fiches"', 'aria-label="Largeur de la liste des leads"'),
    ('<main class="workspace" id="workspace" aria-label="Fiche">', '<main class="workspace" id="workspace" aria-label="Fiche lead">'),
    ('<nav class="mobile-dock" aria-label="Navigation mobile" hidden>\n  </nav>', '''<nav class="mobile-dock" aria-label="Navigation mobile" hidden>
    <button data-action="about" aria-label="Mon compte"><i class="fa-solid fa-circle-user" aria-hidden="true"></i></button>
    <button data-mobile-page="editions" aria-label="Calendrier"><i class="fa-solid fa-calendar-days" aria-hidden="true"></i></button>
    <button class="mobile-create" data-action="create" aria-label="Créer"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
    <button data-mobile-page="leads" aria-label="Leads"><i class="fa-solid fa-phone" aria-hidden="true"></i></button>
    <button data-action="toggle-nav" aria-label="Plus"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>
  </nav>'''),
]


# A shell line another file can follow: a style, a deferred script, or a token on its own line.
SHELL_LINE = re.compile(r'\s*(?:<link (?:id="\w+" )?rel="stylesheet" href="([^"]+)">|<script defer src="([^"]+)"></script>|(<!--\w+-->))')


def shell_line(name):
    return f'  <link rel="stylesheet" href="{name}">' if name.endswith('.css') else f'  <script defer src="{name}"></script>'


def add_shell_lines(shell, places):
    """The shell with files loaded right after the line each place names (a file it loads, or a token)."""
    lines, found = [], dict.fromkeys(places, 0)
    for line in shell.split('\n'):
        lines.append(line)
        match = SHELL_LINE.fullmatch(line)
        name = match and next(filter(None, match.groups()))
        if name in places:
            found[name] += 1
            lines += map(shell_line, places[name])
    return '\n'.join(lines), [f'The shell has {count} lines for {name}, expected one: no place for {", ".join(places[name])}'
                              for name, count in found.items() if count != 1]


def module_places(manifest, modules):
    """The files a shell loads for these modules, by the line of shell.html they follow (core-manifest.json)."""
    places, problems, order = {}, [], manifest.get('shellOrder', [])
    placed = [module for module in manifest['modules'] if module in modules and manifest['modules'][module].get('shell')]
    problems += [f'core-manifest.json: module {module} has shell lines and is missing from shellOrder' for module in placed if module not in order]
    for module in sorted(set(placed) & set(order), key=order.index):
        spec = manifest['modules'][module]
        for line, names in spec['shell'].items():
            problems += [f'core-manifest.json: the shell of module {module} loads {name}, which is not one of its files' for name in names if name not in spec['files']]
            places.setdefault(line, []).extend(names)
    return places, problems


def compose_project(shell, manifest, modules, after=None, replace=()):
    """A project's shell (#1304) from shell.html and core-manifest.json alone: the chosen modules' lines, then the
    project's own files, each after a line of that result, and its parts in place of the neutral ones."""
    places, problems = module_places(manifest, modules)
    shell, missing = add_shell_lines(shell, places)
    problems += missing
    _, owner = core_groups(manifest)
    for name in (name for names in (after or {}).values() for name in names):
        if owner(name) != 'triplan':
            place = 'shell.html' if owner(name) == 'core' else f'the shell of module {owner(name)} in core-manifest.json'
            problems.append(f"{name} has no place in the project's own lines: declare it in {place}")
    shell, missing = add_shell_lines(shell, after or {})
    problems += missing
    for neutral, own in replace:
        if shell.count(neutral) != 1:
            problems.append(f'shell.html: expected one {neutral.splitlines()[0]!r}')
        shell = shell.replace(neutral, own, 1)
    return shell, problems


def compose_shell(shell, manifest):
    """Triplan's index.html: every module, and Triplan's parts."""
    return compose_project(shell, manifest, manifest['modules'], SHELL_AFTER, SHELL_REPLACE)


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
    # Destination PDF export (#644): the classic generator and its stylesheet, loaded on first export.
    'assets/js/admin/destination-expo.js': 'vendor/destination-pdf.js',
    'assets/css/admin/destination-expo.css': 'vendor/destination-expo.css',
    'assets/argon/js/plugins/chartjs.min.js': 'vendor/chartjs.min.js',
    'assets/js/vendor/table-export/jszip-3.10.2.min.js': 'vendor/table-export/jszip-3.10.2.min.js',
    # The ticket scanner's QR reader (#1284), downloaded by the field app with the trips.
    'assets/js/vendor/jsqr/jsQR-1.4.0.js': 'vendor/jsqr.js',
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
    if name.endswith('.css') and name != 'destination-expo.css':
        # The staging CRM uses the public website's Inter; legacy sources keep Lato.
        result = re.sub(r"'Lato'|\bLato\b", 'Inter', result)
    if name == 'destination-expo.css':
        # The destination PDF keeps the classic Lato (#644), from the plugin's own font files instead of Google Fonts.
        # The generator copies this stylesheet into its capture frame, so the frame and the page both have it.
        result = ''.join(f"@font-face {{ font-family:Lato; src:url('../../fonts/lato-{weight}.ttf') format('truetype'); font-style:normal; font-weight:{weight}; font-display:swap; }}\n"
                         for weight in (400, 700, 900)) + result
    if name == 'edition-editor.js':
        result = result.replace("const styles=['editions-table-editor','confirmations']", "const styles=['edition-editor','confirmations']")
        result = result.replace("'/crm/assets/js/admin/'+src+'.js'", "'vendor/'+src.replace('editions/','').replace('table-editor','edition-editor')+'.js'")
        result = result.replace("'/crm/assets/css/admin/'+name+'.css'", "'vendor/'+name+'.css'")
    if name == 'export-worker.js':
        result = result.replace('../../vendor/table-export/', 'table-export/')
        result = re.sub(r"('table-export/[^']+\.js')", r'\1 + self.location.search', result)
    if name == 'rich-editor.js':
        result = result.replace("ajaxUrl:'/prototype/rich',nonce:'local-fixtures'", "ajaxUrl:window.CrmNextConfig?.ajaxUrl,nonce:window.CrmNextConfig?.richNonce||''")
        result = result.replace("script.src = config().tinyBase + '/tinymce.min.js'", "script.src = config().tinyScript || config().tinyBase + '/tinymce.min.js'")
        result = result.replace("return {plugins:'lists", "return {cache_suffix:config().cacheSuffix || '', plugins:'lists")
    if name == 'dashboard-charts.js':
        result = result.replace("script.src='vendor/chartjs.min.js'", "script.src=window.CrmNextAssets?.url('vendor/chartjs.min.js')||'vendor/chartjs.min.js'")
    if name == 'task-fields.js':
        # CRM Next dropdown styling and calendar (tasks.js), not the classic CDN date picker.
        result = result.replace("el('div','task-create-choice')", "el('div','task-create-choice choice-control')")
        result = result.replace('window.TriplanCreationDatePicker.mount(', 'window.CrmNextTaskDatePicker.mount(')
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
    if name in NEUTRAL_COPIES:
        # Neutral names (#1187): these generated core copies name the globals by their CrmNext* names; their sources
        # keep the earlier ones. The pairs come from the compatibility module legacy-names.
        names = neutral_names()
        result = re.sub(r'\b(?:' + '|'.join(names) + r')\b', lambda match: names[match.group(0)], result) if names else result
    return result


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8', newline='\n')


def build():
    TARGET.mkdir(parents=True, exist_ok=True)
    for source in SOURCE.glob('*'):
        if not source.is_file() or source.suffix not in {'.js', '.css'}:
            continue
        # The workshop's dashboard aliases (dashboard-layout.js, dashboard-motion.js) stay in the workshop: CRM Next's
        # dashboards read the shared objects by their neutral names (#1298).
        if source.name.startswith('verify') or source.name in {'dashboard-data.js', 'dashboard-layout.js', 'dashboard-motion.js'}:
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
    # The generated shell (#1094): the core shell with the modules' lines and Triplan's parts. The workshop's
    # index.html stays the visual reference; shell.html carries the runtime regions, tokens and core load order.
    manifest = json.loads((TARGET / 'core-manifest.json').read_text(encoding='utf-8'))
    html, problems = compose_shell((TARGET / 'shell.html').read_text(encoding='utf-8'), manifest)
    if problems:
        raise SystemExit('\n'.join(problems))
    write(TARGET / 'index.html', html)
    write(TARGET / 'bundle-manifest.json', json.dumps({'reference': 'prototypes/crm-leads', 'runtimeOwned': sorted(OWNED | RUNTIME_SHARED), 'dependencies': SHARED}, ensure_ascii=False, indent=2) + '\n')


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


def present_modules(manifest):
    """Modules whose files are in the bundle: an application copies the core and only the modules it chose (#1096)."""
    return {module for module, spec in manifest['modules'].items() if any((TARGET / name).exists() for name in spec['files'])}


def core_isolation(manifest):
    """Core files reach only the core; a module reaches the core, itself and the modules it uses (#1017)."""
    problems = []
    owners, owner = core_groups(manifest)
    present = present_modules(manifest)
    for name, group in owners.items():
        if (group == 'core' or group in present) and not (TARGET / name).exists():
            problems.append(f'core-manifest.json lists a missing file: {name}')
    allowed = {'core': {'core'}}
    for module, spec in manifest['modules'].items():
        allowed[module] = {'core', module, *spec.get('uses', [])}
        for used in spec.get('uses', []):
            if used not in manifest['modules']:
                problems.append(f'Module {module} uses an unknown module: {used}')
            elif module in present and used not in present:
                problems.append(f'Module {module} uses {used}, which is not in the bundle')
    scripts = sorted(path.relative_to(TARGET).as_posix() for path in list(TARGET.glob('*.js')) + list((TARGET / 'vendor').glob('*.js')))
    texts = {rel: (TARGET / rel).read_text(encoding='utf-8', errors='replace') for rel in scripts}
    defined = {}
    for rel, text in texts.items():
        for match in GLOBAL_DEFINITION.finditer(text):
            defined.setdefault(match.group(1) or match.group(2), set()).add(owner(rel))
    foreign = {name: groups for name, groups in defined.items() if len(name) > 5 and name not in manifest.get('ignoredGlobals', [])}
    # The compatibility module lists the names of other modules' globals in its table without using them (#1298).
    compatibility = (manifest.get('legacyNames') or {}).get('module')
    for rel, text in texts.items():
        group = owner(rel)
        if group == 'triplan':
            continue
        reachable = allowed[group]
        for number, line in enumerate(text.splitlines(), 1):
            for word in set(re.findall(r'[A-Za-z_]\w{5,}', line)):
                groups = foreign.get(word)
                if groups and not groups & reachable and group != compatibility:
                    problems.append(f'{rel}:{number}: {group} file references {word}, defined by {"/".join(sorted(groups))} code')
            for name in FILE_REFERENCE.findall(line):
                target = name if (TARGET / name).is_file() else None
                if target and owner(target) not in reachable:
                    problems.append(f'{rel}:{number}: {group} file loads {name} ({owner(target)})')
    provider = (manifest.get('legacyNames') or {}).get('module')
    # The compatibility module is Triplan's (#1298): no other module lists it in its uses, and the legacy-name ratchet
    # below keeps every module script free of earlier names, so an application built from the generic modules never
    # copies it.
    for group, spec in sorted(manifest['modules'].items()):
        if provider and group != provider and provider in spec.get('uses', []):
            problems.append(f'core-manifest.json: module {group} lists {provider} in its uses; the compatibility module is '
                            f'Triplan\'s. Use the CrmNext* names (docs/crm-next-core.md, « Neutral names »).')
    vocabulary = manifest.get('vocabulary')
    if vocabulary:
        pattern = re.compile(vocabulary['pattern'], re.I)
        for name, recorded in sorted(vocabulary['counts'].items()):
            count = len(pattern.findall((TARGET / name).read_text(encoding='utf-8', errors='replace')))
            if count > recorded:
                problems.append(f'{name}: {count} Triplan words, the ratchet allows {recorded}. Move the Triplan part to a Triplan file or a hook (docs/crm-next-core.md).')
            elif count < recorded:
                print(f'Core vocabulary ratchet: {name} now has {count} Triplan words; lower its count in core-manifest.json to {count}.')
    legacy = manifest.get('legacyNames')
    if legacy:
        # Every core script and every script of a module in the bundle, listed or not: one that is not listed may name
        # no earlier global (#1187, modules since #1298). The compatibility module itself is the exception.
        pattern = re.compile(legacy['pattern'])
        for name, group in sorted(owners.items()):
            if not (group == 'core' or group in present) or group == legacy.get('module') or not name.endswith('.js') or not (TARGET / name).exists():
                continue
            count, recorded = len(pattern.findall((TARGET / name).read_text(encoding='utf-8', errors='replace'))), legacy['counts'].get(name, 0)
            if count > recorded:
                problems.append(f'{name}: {count} earlier global names (Triplan*, Prototype*), the ratchet allows {recorded}. Use the CrmNext* name (docs/crm-next-core.md, « Neutral names »).')
            elif count < recorded:
                print(f'Legacy-name ratchet: {name} now has {count} earlier global names; lower its count in core-manifest.json to {count}.')
    own = manifest.get('ownRequests')
    if own:
        # Every core and module script, listed or not: one that is not listed may send no request itself (#1187).
        pattern, ignored = re.compile(own['pattern']), own.get('ignore', [])
        for name, group in sorted(owners.items()):
            if not name.endswith('.js') or not (group == 'core' or group in present) or not (TARGET / name).exists():
                continue
            if any(name == item or (item.endswith('/') and name.startswith(item)) for item in ignored):
                continue
            count, recorded = len(pattern.findall((TARGET / name).read_text(encoding='utf-8', errors='replace'))), own['counts'].get(name, 0)
            if count > recorded:
                problems.append(f'{name}: {count} requests sent without CrmNextTransport, the ratchet allows {recorded}. Use CrmNextTransport.read() (docs/crm-next-core.md, « Requests »).')
            elif count < recorded:
                print(f'Core request ratchet: {name} now sends {count} requests itself; lower its count in core-manifest.json to {count}.')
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


# Hooks (#1297): every hook a core or module file reads is in the table « Hooks (#1297) » of docs/crm-next-core.md,
# which applications copy. A file reads a hook with CrmNextHooks.get('name') or 'prefix:' + value, or through a helper
# that only forwards its argument (vendor/table-core.js, vendor/table-chrome.js).
HOOK_DOC = ROOT / 'docs/crm-next-core.md'
HOOK_READ = re.compile(r"CrmNextHooks\??\.get\(\s*(?:(['\"])([^'\"]*)\1\s*(\+)?|(\w*))")
HOOK_HELPER = re.compile(r"function\s+(\w+)\s*\(\s*(\w+)\s*\)\s*\{\s*return\s+window\.CrmNextHooks\??\.get\(\s*\2\s*\)"
                         r"|(?:const|let|var)\s+(\w+)\s*=\s*\(?\s*(\w+)\s*\)?\s*=>\s*window\.CrmNextHooks\??\.get\(\s*\4\s*\)")


def hook_reference(document):
    """The hook names of the table « Hooks (#1297) »; a name ending in <…> stands for every name with its prefix."""
    match = re.search(r'^### Hooks \(#1297\)\n(.*?)(?=^#)', document + '\n#', re.S | re.M)
    if not match:
        return None
    return {name for row in re.findall(r'^\|([^|\n]*)\|', match.group(1), re.M) for name in re.findall(r'`([^`]+)`', row)}


def hook_reference_problems(manifest, document):
    """Hooks read by the core or a module in the bundle but missing from the reference, or read by a computed name."""
    reference = hook_reference(document)
    if reference is None:
        return ['docs/crm-next-core.md has no « Hooks (#1297) » table: every hook the core reads is described there']
    prefixes = {name.split('<', 1)[0] for name in reference if '<' in name}
    covered = lambda name, dynamic: name in prefixes if dynamic else name in reference or any(
        name.startswith(prefix) and name != prefix for prefix in prefixes)
    present = present_modules(manifest)
    files = list(manifest['core']) + [name for module in sorted(present) for name in manifest['modules'][module]['files']]
    problems = []
    for rel in files:
        path = TARGET / rel
        if not rel.endswith('.js') or rel == 'hooks.js' or not path.is_file():
            continue
        source = path.read_text(encoding='utf-8')
        helpers = HOOK_HELPER.findall(source)
        reads, computed = [], 0
        for match in HOOK_READ.finditer(source):
            if match.group(1):
                reads.append((match.group(2), bool(match.group(3))))
            else:
                computed += 1
        for helper in {first or third for first, _, third, _ in helpers}:
            for match in re.finditer(r'(?<!function )\b' + helper + r"\(\s*(?:(['\"])([^'\"]*)\1\s*(\+)?)?", source):
                if match.group(1):
                    reads.append((match.group(2), bool(match.group(3))))
                elif not re.match(r'\w+\s*\)\s*\{', source[match.end():]):
                    computed += 1
        if computed > len(helpers):
            problems.append(f"{rel}: reads a hook through a computed name; name it with a string "
                            "(docs/crm-next-core.md, « Hooks »)")
        for name, dynamic in sorted(set(reads)):
            if not covered(name, dynamic):
                shown = name + '<…>' if dynamic else name
                problems.append(f"{rel}: reads the hook {shown}, missing from « Hooks (#1297) » in docs/crm-next-core.md")
    return problems


def shell_problems(manifest):
    """shell.html is a core file: it loads only core files, and index.html is exactly it with the modules' lines and
    Triplan's parts."""
    shell = (TARGET / 'shell.html').read_text(encoding='utf-8')
    composed, problems = compose_shell(shell, manifest)
    if composed != (TARGET / 'index.html').read_text(encoding='utf-8'):
        problems.append("index.html is not shell.html with the modules' lines and Triplan's parts: rebuild the CRM next bundle")
    _, owner = core_groups(manifest)
    for name in re.findall(r'(?:src|href)="([^"?#]+)', shell):
        if not name.startswith(('data:', '#', 'http', './')) and owner(name) != 'core':
            problems.append(f"shell.html loads {name} ({owner(name)}); declare a module's file in its shell in core-manifest.json, "
                            "Triplan's in its parts in build-crm-next.py")
    return problems


def module_shell_problems(manifest):
    """Every module's shell lines have their place in shell.html, whatever modules the bundle holds (#1304)."""
    places, problems = module_places(manifest, manifest['modules'])
    return problems + add_shell_lines((TARGET / 'shell.html').read_text(encoding='utf-8'), places)[1]


# Module files no script names: the dictionaries (the renderer inlines them) and the holiday datasets (holidays.js
# loads those the settings name). rich-editor.js is the workshop's fixture bridge: CRM Next never loads it.
LOADED_OTHERWISE = re.compile(r'i18n/|holidays/|rich-editor\.js$|.*/$')


def unplaced_problems(manifest):
    """A module's file is in its shell or loaded on demand by a script that names it; otherwise nothing loads it (#1304)."""
    named = {}
    for path in list(TARGET.glob('*.js')) + list((TARGET / 'vendor').glob('*.js')):
        for name in FILE_REFERENCE.findall(path.read_text(encoding='utf-8', errors='replace')):
            named.setdefault(name, set()).add(path.relative_to(TARGET).as_posix())
    problems = []
    for module, spec in manifest['modules'].items():
        placed = {name for names in spec.get('shell', {}).values() for name in names}
        for name in spec['files']:
            if name not in placed and not LOADED_OTHERWISE.match(name) and not named.get(name, set()) - {name}:
                problems.append(f'core-manifest.json: {name} of module {module} has no declared place: add it to the '
                                "module's shell, under the line of shell.html it follows, or load it on demand from a script")
    return problems


def core_problems():
    """Checks of any CRM Next application's bundle (#1096): the shell's tokens and assets, bundled URLs,
    dictionaries and the core boundary. Triplan's own checks follow in triplan_problems()."""
    problems = []
    html = (TARGET / 'index.html').read_text(encoding='utf-8')
    if html.count('<!--TRIPLAN_NEXT_BOOTSTRAP-->') != 1:
        problems.append('Missing or duplicated bootstrap token')
    first = html.find('<script defer src=')
    if html.count(I18N_TOKEN) != 1 or first != html.find('<script defer src="i18n.js">') or not first < html.find(I18N_TOKEN) < html.find('<script defer src="hooks.js">'):
        problems.append('i18n.js must be the first script, followed once by the dictionary token ' + I18N_TOKEN)
    problems += dictionary_problems()
    entry_scripts = re.findall(r'<script defer src="([^"]+)"', html)
    if len(entry_scripts) != len(set(entry_scripts)):
        problems.append('Duplicate entry script')
    for name in re.findall(r'(?:src|href)="([^"?#]+)', html):
        if name.startswith(('data:', '#', 'http')) or name in {'./'}:
            continue
        if not (TARGET / name).is_file():
            problems.append(f'Missing entry asset: {name}')
    for path in list(TARGET.glob('*.js')) + list(TARGET.glob('*.css')) + list((TARGET/'vendor').glob('*.js')) + [TARGET / 'index.html']:
        content = path.read_text(encoding='utf-8')
        if '/crm/assets/' in content or '/vendor/' in content or '/assets/fullcalendar/' in content or '/assets/tinymce' in content:
            problems.append(f'Unbundled runtime URL: {path.name}')
    worker = (TARGET / 'vendor/export-worker.js').read_text(encoding='utf-8')
    for name in re.findall(r"['\"]([^'\"]+\.js)['\"]", worker):
        if not (TARGET / 'vendor' / name).is_file():
            problems.append(f'Missing export worker dependency: {name}')
    manifest = json.loads((TARGET / 'core-manifest.json').read_text(encoding='utf-8'))
    problems += core_isolation(manifest)
    if (TARGET / 'shell.html').is_file():  # core_isolation() reports it missing.
        problems += module_shell_problems(manifest)
    problems += hook_reference_problems(manifest, HOOK_DOC.read_text(encoding='utf-8') if HOOK_DOC.is_file() else '')
    return problems


def triplan_problems():
    """Triplan's own bundle checks: its brand tokens, entry scripts, classic dependencies and adapters."""
    problems = []
    html = (TARGET / 'index.html').read_text(encoding='utf-8')
    for brand_text, token in BRAND_TEXT:
        if token not in html or brand_text in html:
            problems.append(f'Brand text must come from the renderer token {token}')
    entry_scripts = set(re.findall(r'<script defer src="([^"]+)"', html))
    if entry_scripts != ENTRY_SCRIPTS:
        problems.append(f'Unexpected entry scripts: {sorted(entry_scripts ^ ENTRY_SCRIPTS)}')
    for name in SHARED.values():
        if not (TARGET / name).is_file():
            problems.append(f'Missing runtime dependency: {name}')
    for forbidden in ['dashboard-data.js', 'leads-ui/', 'crm-ui-evolution.css', 'bootstrap', 'argon.min.css']:
        if forbidden in html:
            problems.append(f'Forbidden entry dependency: {forbidden}')
    fields = (TARGET / 'vendor/task-fields.js').read_text(encoding='utf-8')
    if 'TriplanCreationDatePicker' in fields or 'task-create-choice choice-control' not in fields:
        problems.append('Task form adapter no longer matches assets/js/admin/assignments/fields.js')
    edition = (TARGET / 'edition-data.js').read_text(encoding='utf-8')
    if 'window.fetch=' in edition or 'local-fixtures' in edition:
        problems.append('Fixture network interception is forbidden')
    manifest = json.loads((TARGET / 'core-manifest.json').read_text(encoding='utf-8'))
    problems += shell_problems(manifest) + unplaced_problems(manifest)
    return problems


def check(core_only=False):
    problems = core_problems() + ([] if core_only else triplan_problems())
    if problems:
        raise SystemExit('\n'.join(dict.fromkeys(problems)))
    print('CRM next core checks: passed' if core_only else 'CRM next bundle isolation: passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--check', action='store_true', help='Validate without rewriting the bundle (core and Triplan checks)')
    parser.add_argument('--check-core', action='store_true', help='Run only the checks of any CRM Next application')
    parser.add_argument('--bundle', help='Bundle folder for --check-core (default assets/crm-next)')
    args = parser.parse_args()
    if args.bundle:
        if not args.check_core or args.check:
            parser.error('--bundle goes with --check-core')
        TARGET = Path(args.bundle).resolve()
    if args.check_core:
        check(core_only=True)
    else:
        if not args.check:
            build()
        check()
