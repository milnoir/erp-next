# Contacts module: the list, record and request (v2) — #1117 part 2 — 2026-12-08

- ERP Next phase 6, part 4 of 4. Branch `feature/1117-crm-next-contacts-list-20261208` from `develop`; PR to
  `develop` only.
- The `contacts` module gets its own « Contacts » page, record and request for an application without contacts:
  `CrmNext\Modules\Contacts\CrmNextContacts` (`crm_next_contacts`, post type `crm_next_contact`, hook
  `contacts.statuses`) and `contact-host.js`, `contact-data.js`, `contact-record.js`; the list `contacts-page.js`
  moves to the module and Triplan's columns to `contact-segments.js` (hook `contactsPage`). Triplan does not boot it
  and replaces its kind and page; its contacts pages are unchanged. Application duties: see
  [crm-next-core.md](crm-next-core.md) (contacts module).
- Shared card fixes (Triplan too): the first click in an open channel editor is no longer lost to a record
  re-render; the phone pattern is valid under the `v` flag. Preview: module fixtures `contacts`; golden scenario
  `contacts-module` (generic capture only).
- Next: the ERP Next sync of phase 6, in an ERP Next session with the owner's OK.

# Team evaluations in the new CRM (v2) — #648 — 2026-12-08

- Issue #648 (`v2 — 2027`, Parité v2): « Évaluations équipe » list and record in CRM Next. Branch
  `feature/648-crm-next-team-evaluations-20261208` from `develop`; PR to `develop` only. One part, no PHP change.
- List (Toutes / En attente / Remplies), record (answers, scores, moderation with the version), copy link, delete,
  and « Rappel WhatsApp » through the edition's resend limited to one member. See
  [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#crm-next-list-and-record-v2-staging--648) and the
  [release note](releases/2026-12-08-crm-next-team-evaluations.md).
- Staging checks read real evaluations only: no moderation or deletion of a real one, and the WhatsApp preview is
  closed with « Retour », never sent.

# Contacts module: the channels engine and card (v2) — #1117 part 1 — 2026-12-08

- ERP Next phase 6, part 3 of 4. Branch `feature/1117-crm-next-contact-channels-20261208` from part 2; PR to
  `develop` only.
- New generic module `contacts`: `CrmNext\Modules\Contacts\ContactChannels` (hooks `contacts.*`) and the card
  `contact-channels.js` (`CrmNextContactChannels`, English dictionary). Triplan's values are
  `TriplanCRM\CrmNextApp\Contacts`; the old class name is an alias; `lead-contact-link.js` keeps the lead's picker.
  Triplan's behaviour and captures are unchanged. See [crm-next-core.md](crm-next-core.md) and
  [CONTACT-CHANNELS.md](CONTACT-CHANNELS.md).
- Next: part 4, the generic contacts list, record and endpoint.

# Agenda sources: tasks and « Mes éditions » (v2) — #1116 part 2 — 2026-12-08

- ERP Next phase 6, part 2 of 4. Branch `feature/1116-crm-next-calendar-sources-20261208` from `develop`; PR to
  `develop` only.
- The `tasks` module adds « Tâches » to « Agenda » (`TaskCalendar`, `TaskStore::due()`): tasks due in the period,
  canceled ones aside, linked to `tasks?task_id=`. Triplan adds « Mes éditions » (`Personal::agendaItems()`): the
  account's assigned editions, linked to `calendar?edition_id=`. Both are read-only. See
  [crm-next-core.md](crm-next-core.md) (calendar module paragraph).
- Preview: the generic preview bridges the task fixture into the agenda when both modules are in the bundle;
  Triplan's preview adds its personal editions. The golden `agenda` capture is re-recorded.
- Next: parts 3 and 4, the contacts module (#1117).

# Marketing preferences page, one-click unsubscribe and newsletter double opt-in, part 2 (v2) — #960 — 2026-12-08

- Branch `feature/960-marketing-preferences-20261208` from `develop`; PR to `develop` only.
- Public page `/mes-preferences/`, opened by a personal link (`PreferenceLinks::url()`): the key moves to a cookie and
  leaves the address bar. The person chooses email and WhatsApp, the topics, or unsubscribes from everything.
  Its WhatsApp box is the first WhatsApp consent.
- The same link accepts RFC 8058 one-click unsubscribe posts; the email headers stay with #974.
- Newsletter signups are double opt-in: `pending` until the button of the confirmation email page is clicked.
  « En attente » shows in both newsletter lists.
- See [MARKETING.md](MARKETING.md#personal-link-and--mes-préférences--part-2).

# Accompagnateurs directory in the new CRM (v2) — #646 — 2026-12-08

- Issue #646 (`v2 — 2027`, Parité v2): the accompagnateurs and content creators directory in CRM Next. Branch
  `feature/646-crm-next-field-team-20261208` from `develop`; PR to `develop` only. One part.
- The users module gains a directory mode (hook `usersDirectory`, see [crm-next-core.md](crm-next-core.md)); Triplan's
  `field-team-data.js` serves it from the unchanged `triplan_field_team`. See
  [ACCOMPAGNATEURS.md](ACCOMPAGNATEURS.md#new-crm-crm-next-v2-646) and the
  [release note](releases/2026-12-08-crm-next-accompagnateurs.md).
- Staging checks change roles or status only on a test member created for the check (« Test — »), put back to Former
  afterwards. Real members are only read.

# Calendar module in the CRM Next core (v2) — #1116 — 2026-12-08

- ERP Next phase 6, part 1 of 4 (owner approved the design in the chat, 2026-12-08). Branch
  `feature/1116-crm-next-calendar-module-20261208` from `develop`; PR to `develop` only.
- New generic module `calendar`: the « Agenda » page (route `agenda`), its own events (post type
  `crm_next_event`, author or administrator edits over a version) and the request `crm_next_calendar`. Other
  modules add read-only items through the PHP hook `calendar.sources`. See
  [crm-next-core.md](crm-next-core.md) (module paragraph and hook row) and the protocol.
- Triplan: `organisation.agenda`, administrators only, no menu entry (owner's default); the classic route file
  `public/pages/agenda.php` answers 404. FullCalendar moved from the personal-pages module to the core manifest.
- Next: part 2, the tasks source and Triplan's « Mes éditions » source; parts 3 and 4, the contacts module (#1117).

# Marketing consent and suppression list, part 1 (v2) — #960 — 2026-12-08

- Branch `feature/960-marketing-consent-20261208` from `develop`; PR to `develop` only. Part 1 is the register
  and the rules. Part 2 is the « Mes préférences » page, one-click unsubscribe and newsletter double opt-in.
- `TriplanCRM\Marketing\Consent\MarketingConsent`:
  - consent per channel (email, WhatsApp) and topic, with source and proof;
  - the shared suppression list: unsubscribe, blacklist, hard bounce, complaint, WhatsApp 131050;
  - `check()` and `recordTouch()` for every marketing sender, and the weekly cap (`MarketingGate`, default 2).
- Fed by the booking forms (returning customers' ticks were lost until now), the newsletter, the contact record's
  switch, SES events and the Meta webhook. A one-time backfill copies existing consents, email only.
- `EmailRouting` refuses a marketing email to anyone without consent. The contact record has a card
  « Consentements marketing »; Réglages marketing has the card « Plafond de sollicitations ». See
  [MARKETING.md](MARKETING.md#consent-and-suppression-list-960).
- Finding for the owner: no form names WhatsApp, so no one has a WhatsApp marketing consent yet.

# Destination PDF export accepts AVIF photos — 2026-12-08

- Found during the #644 staging check: a destination with an `.avif` photo could not be exported (502 from
  `triplan_destination_pdf_images`, then « Impossible de generer le PDF »), in production too: 4 of 50 destinations,
  one published. Branch `hotfix/destination-pdf-avif-20261208` from `main`, then the same fix on `develop`.
  `DestinationPdfImages::dataUrl()` accepts `image/avif`, still detected from the bytes (host PHP 8.3).
  [Release note](releases/2026-12-08-destination-pdf-avif.md).

# Destination actions in the new CRM (v2) — #644 — 2026-12-08

- Issue #644 (`v2 — 2027`, Parité v2): restore, duplicate, PDF export, provider applicability and bulk visibility
  for destinations in CRM Next. Branch `feature/644-crm-next-destination-actions-20261208` from `develop`; PR to
  `develop` only. The card stays « En cours » until the last part.
- Part 1, restore, duplicate and bulk visibility: « Dupliquer » and « Restaurer » in the record's « Autres actions »,
  the « Corbeille » filter and « Visibilité » in the list selection. New `operation=restore` in `CrmNextDestinations`
  (lease, version, the status recorded at trash time) and role action key `destination.restore`. Duplicate uses the
  unchanged `triplan_create_object`; bulk visibility saves each destination's publication under its lease. See
  [CRM-NEXT-DESTINATION-ACTIONS.md](CRM-NEXT-DESTINATION-ACTIONS.md) and the
  [release note](releases/2026-12-08-crm-next-destination-actions.md).
- Part 2, PDF export (branch `feature/644-crm-next-destination-pdf-20261208`): « Exporter PDF » in « Autres actions »
  runs the classic generator (`destination-expo.js`, copied to `vendor/destination-pdf.js`) on the classic markup from
  `operation=pdf`. `DestinationPdfImages::allowed()` is the shared rule. See the
  [release note](releases/2026-12-08-crm-next-destination-pdf.md).
- Part 3, provider applicability (branch `feature/644-crm-next-destination-providers-20261208`): a list button in the
  « Prestataires » section writes each box on the provider through the unchanged `triplan_prestataire_applicability`.
  The activity list became the shared `product-providers.js`; `canEditProviders` (`PrestataireWorkspace::allowed()`)
  gates both records. See the [release note](releases/2026-12-08-crm-next-destination-providers.md).
- Staging checks use test destinations only (« Test — » or a copy made for the check), trashed afterwards. An
  applicability check ticks then unticks a box, leaving the provider's rule as it was.
- After part 3 the card moves to « Sur staging ».

# Email delivery through Amazon SES, slice 1 (v2) — #971 — 2026-12-08

- Owner decision in chat (2026-12-08): « our system + Amazon SES ». Triplan keeps campaigns, lists, consents
  and tracking. SES only delivers, behind a switchable provider. Branch `feature/971-ses-delivery-20261208` from
  `develop`; PR to `develop` only.
- `TriplanCRM\Messaging\Email\EmailRouting` routes every `wp_mail()`:
  - the site's server by default (no change until configured), or Amazon SES over SMTP;
  - two streams (automatic, marketing) with their own senders and configuration sets;
  - a fallback to the site's server for automatic messages only;
  - marketing refused at the pipe when the module is off, stopped, or without SES;
  - health lines on the card.
- Card « Service d’envoi des emails » in Réglages marketing, for administrators. See
  [MARKETING.md](MARKETING.md#email-delivery-service-971).
- Owner's part: the AWS account, SES production access for production, the DNS for #972, and the CNDP check.
  Staging stays in the SES sandbox.
- Slice 1 on staging (PRs #1108, #1112). Slice 2 (owner's « yes, build part 2 »), branch
  `feature/971-ses-events-20261208`:
  - SES events through SNS: `SesEventsWebhook` at `admin-post.php?action=triplan_ses_events`, with a signed topic
    only.
  - The table `wp_triplan_email_events`.
  - The outbox correlation id as an SES tag (internal header, removed before sending).
  - The lead's Messages card shows « Remis », « Ouvert », « Cliqué », « Rebond » or « Plainte ».
  - The card shows the SNS topic and 30-day counts.
  - See [MARKETING.md](MARKETING.md#delivery-events-971-part-2). Suppression after bounces and complaints stays with #974.

# CRM Next record lifecycle in the shared core (v2) — #1094 — 2026-12-08

- ERP Next phase 5 (owner's decision 2026-12-08). Branch `feature/1094-crm-next-lifecycle-core-20261208` from
  `develop`; PR to `develop` only. Runs next to #1095 (dashboards) and #1096 (portable checks).
- The lifecycle moved from `app.js` to the core `workspace-host.js` (`CrmNextWorkspace`): tabs and chrome,
  open/close/render/save, module mounting, guarded actions, the row context menu, navigation, the create menu,
  the home and pending pages and click delegation. `CrmNextHost` gained `lifecycle`, `defaultKind`, `pageSpec`
  and `start()`. Triplan's kinds and pages stay in `app.js` as registrations.
- Each generic module registers its kinds and pages in its own entry file: `task-host.js`, `user-host.js`,
  `personal-host.js`, `dashboard-host.js`, `menu-host.js`. The page registry carries the list label, pane width and
  the route keys that open a tab, so an unlisted page no longer reads « Liste des leads ».
- `shell.html` is the neutral core shell; `scripts/build-crm-next.py` composes Triplan's `index.html` from it.
  Triplan's shell texts left the core English dictionary (Triplan is French only, #1047).
- Contract and minimal example: [crm-next-core.md](crm-next-core.md#application-contract-1094); test
  `tests/jest/crm-next-generic-app.test.js` opens a task, a user and a role without any Triplan file.

# CRM Next portable checks, tests and preview (v2, ERP Next phase 5) — #1096 — 2026-12-08

- Started by the ERP Next session; owner approved the design on 8 December 2026. Branch
  `feature/1096-crm-next-portable-20261208` from `develop`; one PR to `develop` only. Siblings #1094 (record
  lifecycle, neutral core shell) and #1095 (dashboards PHP module) run in parallel.
- Another CRM Next application copies the files of `tests/crm-next-portable.json` and runs the build and PHP
  checks, Jest, Python, PHPUnit (`crm-next` suite) and the generic preview on its own tree; see
  [crm-next-core.md, Portable tooling](crm-next-core.md#portable-tooling) and the
  [release note](releases/2026-12-08-crm-next-portable-tooling.md).
- Triplan's preview data and actions are now `scripts/crm_next_application.py`; edit Triplan fixtures there.
- `python scripts/crm-next-portable-tree.py [--modules tasks]` proves the list on a tree without Triplan files.

# « Remplissage des éditions à venir »: Voir plus, filters, titles — #1100 — 2026-12-08

- Issue #1100 (`v1`). Requested in chat: « Voir plus » with every on-sale upcoming edition in a scrolling list,
  departure-period and destination filters, and the title display fix. Choice in chat: production first
  (`hotfix/1100-upcoming-fill-filters-20261208` from `main`, PR to `main`), then a port to `develop` that also
  brings the features to the CRM Next block.
- Titles in production showed `&#038;` (texturized `get_the_title()` written as text), were centered by the
  widget body and cut at ~230 px. [Release note](releases/2026-12-08-upcoming-fill-filters.md).
- Port `port/1100-upcoming-fill-filters-develop-20261208`: the CRM Next blocks get an optional period
  (empty defaults, calendar from today), destinations (sales included), and `more`/`total` behind « Voir plus ».
  See [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md).

# Marketing section, rights, switch and emergency stop (v2) — #959 — 2026-12-08

- First task of the Marketing epic #957 (owner's choice in chat). Branch `feature/959-marketing-section-20261208`
  from `develop`; PR to `develop` only.
- « Marketing » section in `CrmMenu` with six pages (`marketing.<page>`): Campagnes, Audiences, Modèles WhatsApp,
  Emails marketing, Boîte de réception and Réglages marketing. It is reserved for administrators until a role's menu shows these pages.
  `CrmNextApp\Marketing` adds the group to menus without changing saved menus.
- « Marketing » rights in the role action catalogue: prepare, approve, send, templates, settings.
- `TriplanCRM\Marketing\MarketingGate`: module switch (off by default) and emergency stop. The Réglages page uses
  the AJAX action `triplan_marketing_settings`. Every future sender follows the
  [sender contract](MARKETING.md#contract-for-every-marketing-sender).
- Email service for #971: the owner asked about building our own. Answer given in chat: keep campaigns, lists,
  consents and tracking in Triplan, and deliver through a switchable provider (Amazon SES recommended).
  Decided 2026-12-08: Amazon SES (see the #971 entry).

# CRM Next dashboards module in the shared core (v2) — #1095 — 2026-12-08

- ERP Next phase 5 (owner's approval 2026-12-08). Branch `feature/1095-crm-next-dashboards-module-20261208` from
  `develop`; PR to `develop` only. Runs next to #1094 (record lifecycle) and #1096 (portable checks).
- The generic half of the dashboards backend is the PHP module `includes/CrmNext/Modules/Dashboards/` (hooks
  `dashboards.pages`, `dashboards.definitions`, `dashboards.filters`, `dashboards.context`, `dashboards.block`);
  Triplan's pages and indicators are `TriplanCRM\CrmNextApp\Dashboards`. The request code moved from Triplan's
  `dashboard-live-data.js` to the module's `dashboard-transport.js`; pages come from `TriplanNextConfig.dashboards`.
  Action, nonce and stored names unchanged. See [crm-next-core.md](crm-next-core.md#php-hooks) and
  [CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md#code-ownership-1095).
- Left in the front-end module: `dashboards.js` names the `destinations` and `year` controls and the
  `edition/?edition_id=` link of upcoming rows.

# Edition record actions in the new CRM (v2) — #642 — 2026-12-07

- Issue #642 (`v2 — 2027`, Parité v2): cancellation and réorientation, duplication, rooming and the team evaluation
  resend, from the CRM Next edition record. Branch `feature/642-edition-actions-20261207` from `develop`; PR to
  `develop` only.
- Part 1, cancellation and duplication: « Annuler l’édition » and « Dupliquer » in the record's « Autres actions », over
  the unchanged `triplan_cancel_edition` and `triplan_create_object` requests. No PHP change. Core
  `create-wizards.js` gains two generic adapter options. See
  [CRM-NEXT-EDITION-ACTIONS.md](CRM-NEXT-EDITION-ACTIONS.md) and the
  [release note](releases/2026-12-07-crm-next-edition-cancel-duplicate.md).
- Part 1 on staging (PR #1087): test trip 208269's cancellation preview was read and closed with « Retour », without
  any change. Its copy 208324 (10 March 2027) was cancelled, then moved to the trash. The original was unchanged and
  no message was sent.
- Part 2, team evaluation resend (8 December 2026): « Renvoyer l’évaluation équipe » in « Autres actions » for an
  ended, published edition, over the unchanged `triplan_team_evaluation_resend` preview and per-member sends.
  - `TeamEvaluationResend::request()` now answers 409 instead of a 500 when the team planning is not published.
  - The record's focus returns to « Autres actions » after the record actions.
  - Never send WhatsApp on staging: check the preview and close it.
  - Production fixed the same day by hotfix #1093 (PHP fix only, deployed 0d5d035).
  - See the [release note](releases/2026-12-08-crm-next-edition-team-evaluation-resend.md).
- Part 3, rooming board (8 December 2026): the « Rooming » section of a group trip's edition record, loaded on
  demand, over the unchanged `get_edition_rooming` / `save_edition_rooming`. Both answers gain a `leads` key (name,
  age, sex). Saves go through the edition lease, one at a time. On staging, check only a test edition: a save writes
  the room fields of every lead of the edition. See the
  [release note](releases/2026-12-08-crm-next-edition-rooming.md).

# Field mode v2 in « Terrain » (v2) — 2026-12-08

- Owner change list in chat (8 December 2026), web first, then the mobile app. Branch
  `feature/field-mode-v2-20261208` from `develop`; PR to `develop` only. Decisions in chat: the trip is paid
  first, then the activities; an activity's buy price is a cost in « Dépenses »; hotel and guide get « Déjà
  payé »; the welcome message stays per destination.
- Thinner header, icon-only tabs, swiped traveller rows, one toast with « Annuler », optimistic totals,
  programme and activities per destination, payment split and transfers, step-by-step expenses. See
  [field-module.md](field-module.md#field-mode-v2-2026-12-08-staging-only), the
  [release note](releases/2026-12-08-field-mode-v2.md) and shared-context branch
  `docs/field-mode-v2-20261208` (mobile acknowledgment pending). Test trip on staging: edition 208269.
- On staging since PR #1107 (8 December), checked with real data (money in a rolled-back transaction, screens
  at four widths). Follow-ups: an age under 1 (a booking-form default) is no longer shown; the field module
  writes its repeaters and groups by ACF key, so a destination's own `activites` field read earlier in a
  request can no longer turn a traveller's first activity into junk.
- Owner follow-up in chat (8 December), branch `feature/field-activity-providers-contacts-20261208`: an activity
  of a destination can name the provider who runs it (called in « Appels prestataires », paid in « Dépenses »
  under its name); a button above the bills button calls the edition's organiser; « Contacts importants »
  (police, gendarmerie, emergencies) common to every trip (Réglages → Module Terrain) and per destination
  (« Terrain »), shown at the end of the Programme tab. On staging since PR #1124, checked with real data in a
  rolled-back transaction and at four widths. No provider has the « Activités » type yet: the owner creates them.
- Owner request (8 December), branch `feature/terrain-menu-builder-20261208`: « Terrain » is a page of the menu
  builder instead of a link added to every accompagnateur's and administrator's menu at render time. A one-time
  migration puts it where it was (Administrateur and Accompagnateur menus); the builder then moves or removes it.

# Field mode for a trip in « Terrain » (v2) — #1056–#1063 — 2026-12-07

- Owner request in chat (#1056, epic #829), web first, then the mobile app. Branch
  `feature/1056-field-mode-20261207` from `develop`; PR to `develop` only. Decisions in chat: « Abandon » is a
  field mark only, the kit is a common list plus destination items, activities count in what a traveller owes,
  the closure confirms one line per provider.
- An assigned trip opens full screen with its own header, five tabs (Préparation, Présences, Programme,
  Activités, Paiements), a floating expenses button and « Clôturer ». See
  [field-module.md](field-module.md#field-mode-for-a-trip--mode-terrain--10561063-2026-12-07-staging-only), the
  [release note](releases/2026-12-07-field-mode.md) and shared-context PR milnoir/triplan-shared-context#27
  (mobile acknowledgment pending). Test trip on staging: edition 208269 (fictitious leads, do not trash them
  from the CRM).

# Fill rate leaves out editions never on sale — 2026-12-07 (#1073)

- User report in chat: the dashboards' « Taux de remplissage » (#792) counted editions that were never put
  on sale. Branch `hotfix/1073-fill-rate-on-sale-20261207` from `main`; PR to `main`, then port to `develop`
  (CRM Next reads the same `performanceFill`).
- Rule confirmed in chat: an edition counts if its `edition_status` is available, current or ended, or if it
  has at least one confirmed paid client. Production on 7 December: December 47.3 % → 49.3 % (215 / 436),
  January 2027 6.1 % → 7.6 % (33 / 436), February–March 418 → 114 places; October and November unchanged
  (the 2 October Imsouane & Essaouira edition has no status but 19 clients and keeps counting).

# Client duplicates in the new CRM (v2) — #638 — 2026-12-07

- Issue #638 (`v2 — 2027`, Parité v2). Branch `feature/638-client-duplicates-20261207` from `develop`; PR to
  `develop` only.
- `/CRM/client-duplicates` in CRM Next offers the classic DRY / Recovery page:
  - the analysis (distance, email and phone, levels);
  - the comparison with its 3-minute pair reservation;
  - merge or ignore, with the email non-owner marker and retry receipts;
  - the history and its restoration.
- It runs over the unchanged `data_recovery_client_duplicates` endpoint. The only PHP change is the page's fixed
  French title in `CrmNext::config()`. See
  [CRM-NEXT-CLIENT-DUPLICATES.md](CRM-NEXT-CLIENT-DUPLICATES.md) and the
  [release note](releases/2026-12-07-crm-next-client-duplicates.md).
- PR #1070 merged and on staging on 7 December.
  - The staging check exercised merge, ignore and both restorations on « Test » contacts.
  - It found a row showing a stale fallback duplicate after a restoration. Fixed on branch
    `fix/638-client-duplicates-candidate-20261207`.

# CRM Next interface language (ERP Next phase 3, #1047) — 2026-12-07

- Branch `feature/1047-crm-next-i18n-20261207` from `develop` (v2, staging only). Design approved by the owner
  on 2026-12-07; it and the phase 4 coordination are in the ERP Next session's shared notes.
- Owner decisions: Triplan offers French only (no visible change to any Triplan page); en-GB formats for English;
  stored labels still equal to their built-in French default are shown translated; build-regenerated copies
  (classic `vendor/*`, prototype `ui.js`/`calendar.js`) become CRM Next–owned when translated.
- PR 1 (foundation): `i18n.js` (`CrmNextI18n.t/tn/number/money`), dictionaries `i18n/<locale>/*.js`, the
  `<!--CRM_NEXT_I18N-->` shell token, `CrmNextLocale` (filter `crm_next_i18n`, user meta `_crm_next_locale`),
  « Langue » row in « Mon profil » when several languages are offered, preview `?locale=en`, golden `--locale`
  (PR #1058).
- PR 2 (shell and presentation core): the shell's static texts translated by `CrmNextLocale::shell()` and the
  preview; `i18n/en/core.js`; texts of `shell.js`, `layout.js`, `menu-nav.js`, `account-menu.js`, `tabs.js`,
  `host.js`, `transport.js`, `calendar.js`, `controls.js`, `confirmation.js`, `device-preview.js`,
  `row-context-menu.js`, `records.js`, `responsive-workspace.js`, `workspace-preferences.js` and `ui.js` (now
  CRM Next–owned with `calendar.js`) (PR #1065).
- PR 3 (records and creation): texts of `collection-table.js`, `record-editor.js`, `workspace-actions.js` and
  `create-wizards.js` in `i18n/en/core.js`.
- PR 4 (tables): texts of the CRM Next copies of `vendor/table-core.js`, `table-chrome.js`, `table-range-filters.js`,
  `date-range-presets.js`, `export.js`, `reservation-dropdown.js`, `pipeline-dropdown.js`, `contact-phone.js` and
  `confirmations.js` (now CRM Next copies); the « Lignes par page » selectors of 13 pages use `t()`; modules may
  use core entries.
- PR 5 (formats): month and day names of the date pickers, `format.js` and the calendar skeleton from the
  dictionary; `fr-FR` numbers and dates of the core, tasks, users and dashboards follow `CrmNextI18n`
  (`vendor/dashboard-motion.js` becomes a CRM Next copy).
- PR 6 (holidays): core engine `holidays.js` (`CrmNextHolidays`) and dataset `holidays/morocco.js` (names in
  French and English), chosen by the `crm_next_i18n` key `holidays` (default `morocco`); the `holidays` hook and
  `vendor/morocco-holidays.js` are gone from CRM Next; the classic CRM file is unchanged.
- PR 7 (modules): texts of tasks, task types, rich editor, comments, media, dashboards, personal pages, users and
  menus, with one dictionary per module part (`i18n/en/tasks.js`, `task-types.js`, `rich-editor.js`,
  `comments.js`, `media.js`, `dashboards.js`, `personal-pages.js`, `users.js`, `menus.js`); `vendor/mention-cards.js`,
  `dashboard-layout.js`, `task-fields.js`, `task-titles.js` and the prototype copy `rich-editor.js` become CRM
  Next–owned. Jest now checks that a text in several dictionaries reads the same.
- PR 8 (server labels, after phase 4): built-in task statuses, priorities, field kinds and icons, menu actions and
  fixed server texts through `CrmNextLocale::t()`/`labels()`; built-in role names, task type titles, the system
  menu name and the core home label through `CrmNextLocale::shown()` (translated while unchanged) and `stored()`
  (the unchanged translation saves as the French default). The Jest coverage test reads the modules' PHP folders;
  the preview fixtures follow the served language. Server messages stay French (possible follow-up).

# CRM Next PHP core split (ERP Next phase 4) — #1048 — 2026-12-07

- Issue #1048 (`v2 — 2027`). Split approved by the owner on 7 December (namespace `CrmNext\` in
  `includes/CrmNext/`, alias files at old class paths, `triplan_*` wire and storage names unchanged, PHP
  registries, phase 2's isolation bar). Small PRs to `develop` only; no behaviour change.
- Step 1 (`feature/1048-crm-next-php-core-foundation-20261207`): autoload root, `includes/CrmNext/manifest.json`,
  `scripts/check-crm-next-php.js` + `tests/jest/crm-next-php-core.test.js`, the contract
  [crm-next-protocol.md](crm-next-protocol.md) and the staging probe `tests/browser/crm-next-php-parity/`.
  No class moves. Next: access, presence and preferences, history, comments and rich editor, media, tasks,
  users, menus, personal pages, renderer and sign-in (after phase 3, #1047, on `CrmNext.php`).
- Step 2 (`feature/1048-crm-next-php-access-20261207`): `Permissions`, `UserAccessStatus`, `CrmRoles`,
  `CrmAccess`, `CrmAjaxAccess` and `CrmNextActionAccess` move to `includes/CrmNext/Core/Access/` (old files are
  `class_alias` lines). Triplan's rules (built-in roles, page and AJAX module map, lead tabs, record action
  kinds) move unchanged to `includes/CrmNextApp/` and reach the core through `CrmNext\Core\Hooks`
  (table in [crm-next-core.md](crm-next-core.md#php-hooks)). `CrmAccess::leadTab()` is now
  `TriplanCRM\CrmNextApp\Access::leadTab()` (6 callers updated). The checker's identifier rule was too lenient
  (prose `{…}` in the contract matched everything); fixed with a regression test.
- Step 3 (`feature/1048-crm-next-php-presence-20261207`): `RecordPresence`, `PresenceStore` and the table and
  workspace preferences move to `includes/CrmNext/Core/{Presence,Preferences}/`; the datatable column-filter
  sanitizer becomes `CrmNext\Core\Preferences\ColumnFilters` (`AdminAjaxHandler` delegates). Triplan's guarded
  actions, record roles, related leads, target rules, `evaluation`/`edition` reads, booking payment poll,
  sections and table keys move unchanged to `includes/CrmNextApp/{Presence,Preferences}.php`; the classic
  presence assets are `TriplanCRM\CrmNextApp\Presence::assets()`. `CrmNext\Core\App` gives `available()` and
  `log()` (Triplan's `[Triplan]` prefix).
- Step 4a (`feature/1048-crm-next-php-schema-20261207`): `AcfSchemaRegistry` moves to
  `includes/CrmNext/Core/Schema/`; Triplan's ACF export path and code-declared groups move verbatim to
  `TriplanCRM\CrmNextApp\Schema::groups()` (hook `schema.groups`).
- Step 4b (`feature/1048-crm-next-php-history-20261207`): `ObjectSnapshot`, `HistoryStore`, `HistoryRecorder`,
  `HistoryRestore`, `RestorePolicy`, `HistoryAdmin` and `RecordRevision` move to `includes/CrmNext/Core/History/`.
  Triplan's record types, lead context, payment filter, retired payment versions, restore policy, display
  rules, labels and edition rows move unchanged to `includes/CrmNextApp/History.php` (hooks `records.types`,
  `history.*`); the classic history assets are `TriplanCRM\CrmNextApp\History::assets()` and the lead job
  receipts `TriplanCRM\History\LeadJobReceipts::import()`. `App::name()` replaces the log prefix hook.
- Step 5 (`feature/1048-crm-next-php-comments-20261207`): `CrmRichContent`, `CrmRichMedia` and the new
  `RichEndpoints` form the `rich-editor` module, `ObjectComments` and `CrmCommentThreads` the `comments` module
  (`includes/CrmNext/Modules/`). Triplan's image scopes move unchanged to `TriplanCRM\CrmNextApp\Rich`; the
  private directory comes from hook `storage.private_directory`; the comment adapters and the classic
  `CrmRichEditor` field and assets stay Triplan's. `tests/phpunit/core-namespace-stubs.php` keeps moved classes
  on their old namespace's test stubs.
- Step 6 (`feature/1048-crm-next-php-media-20261207`): `CrmNextMedia` and `CrmNextDrive` form the `media` module;
  `CrmNext\Core\Lock` keeps the `tp_create_` lock names (`CreationService::locked()` delegates). Triplan's public
  post types, scope types, organiser upload role, programme image fields and website settings images move unchanged
  to `TriplanCRM\CrmNextApp\Media`.
- Step 7 (`feature/1048-crm-next-php-tasks-20261207`): the task services and the job log form the `tasks` module.
  The capacity workflow becomes `CapacityWorkflow` (interface `TaskWorkflow`, hook `tasks.workflows`); Triplan's
  default types, relation types, record paths and permissions, CRM pages, development-type check and job sources
  (`TaskSources`) are registered by `TriplanCRM\CrmNextApp\Tasks`. Callers of `TaskCenter::recordCrm()`,
  `recordSheetRefresh()` and `finishRecovery()` (lead trash jobs, Sheet refresh, recovery) now call `TaskSources`
  (name only).
- Steps 8–9 (`feature/1048-crm-next-php-users-20261207`): `menus` (`CrmMenus`) and `users` (`CrmUsers`,
  `CrmNextUsers`, `CrmUserIdentity`, the invitation) modules. Triplan's menu parts are registered by
  `TriplanCRM\CrmNextApp\Menus`, its role edition team colours and phones by `TriplanCRM\CrmNextApp\Users`; the
  classic role form `crm_save_role` is `TriplanCRM\Services\CrmRoleRequest`.
- Step 10 (`feature/1048-crm-next-php-personal-20261207`): `personal-pages` (`CrmNextPersonal`, `CrmProfile`, `CrmAvatar`)
  and the password service `CrmPassword` (module `users`). Triplan's phone verification and personal calendar are
  registered by `TriplanCRM\CrmNextApp\Personal` (the language operation went back to the module in step 11); its
  reset email is `TriplanCRM\Services\TeamPasswordEmail`.
- Step 11 (`feature/1048-crm-next-php-shell-20261207`): the renderer `CrmNext\Core\Renderer\CrmNext` (views in
  `includes/CrmNext/Core/Renderer/Views/`, formerly `admin/views/crm-next*.php`) and the sign-in
  `CrmNext\Core\Auth\CrmLoginFlow` with `GoogleIdentityVerifier`. The password and email confirmation pages are the
  users and personal-pages modules' (`CrmPassword::page()`, `CrmProfile::verifyPage()`). Triplan's parts are
  `TriplanCRM\CrmNextApp\Shell`. `CrmNextLocale` is now `CrmNext\Core\I18n\CrmNextLocale` (after phase 3's #1078 and
  #1080); Triplan's dirhams and Moroccan holidays are the hook `i18n.defaults`. `docs/DEVELOPMENT-WORKFLOW.md` (shared with `main`) still names `admin/views/crm-next*`.
- Status (8 December): every step is on staging (#1050, #1071, #1072, #1077, #1081, #1083, #1084, #1088). The
  read-only probe (83 reads and pages) and the sign-in pages (guest and signed in) were identical before and after
  each deploy, apart from the documented key order inside `TriplanNextConfig.route`. What stays Triplan's and the
  ratchet's remaining words: [crm-next-core.md](crm-next-core.md#not-yet-in-the-core). Open: the shared
  `docs/DEVELOPMENT-WORKFLOW.md` v2 path list (needs `includes/CrmNext/` and `includes/CrmNextApp/`, on `main`
  and `develop`); `TaskService::edition` in two CRM Next JS comments (`task-data.js`, `tasks.js`).

# Hike difficulty in the new CRM (v2) — #1051 — 2026-12-07

- Issue #1051 (`v2 — 2027`, Parité v2, follow-up of #1041 / #1044 / #1045). Branch
  `feature/1051-crm-next-hike-difficulty-20261207` from `develop`; PR to `develop` only.
- The CRM Next destination Classement block edits Effort, Technicité and Risque for hike trips through the
  existing `HikeDifficulty` service, like the classic editor. See « Per-trip difficulty values » in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#per-trip-difficulty-values-1041-2026-12-07).

# Floating glass mobile dock in the new CRM (v2) — #1053 — 2026-12-07

- Issue #1053 (`v2 — 2027`). Branch `feature/1053-crm-next-glass-dock-20261207` from `develop`;
  PR to `develop` only. ERP Next takes the same dock through its Triplan sync and `shell.css`.
- Below 768 px the CRM Next dock floats over the page with a blurred, translucent background; the
  page scrolls under it and every scroller ends with `--dock-space`. Lists scroll as one page with
  the pager at the end; calendars keep their fixed grid. See
  [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md) (« Glass dock »).

# Contact loyalty wallet in the new CRM (v2), part 2 — #637 — 2026-12-07

- Branch `feature/637-crm-next-contact-loyalty-20261207` from `develop`; PR to `develop` only. Completes #637.
- The CRM Next contact record gets the « Fidélité » card with every possibility of the classic contact
  panel: balance, unlock, automatic use, used coupons, journal (search and sort), and for administrators the
  manual points and the cancellations with a reason. The write paths are unchanged; `loyalty_view=data` and
  `view=data` only return the wallet as data (`LoyaltyAdmin::contactData()`). See
  [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md#loyalty-wallet-637) and the
  [release note](releases/2026-12-07-crm-next-contact-loyalty.md).
- PR #1052 merged and on staging on 7 December. The staging check found a stale wallet after a write (a slow
  history read answering late) and a reversed unlock still offered for cancellation; both fixed in PR #1055 (branch
  `fix/637-loyalty-stale-wallet-20261207`).

# Contact duplicates in the new CRM (v2), part 1 — #637 — 2026-12-07

- Issue #637 (`v2 — 2027`, Parité v2). Branch `feature/637-crm-next-contact-duplicates-loyalty-20261207` from
  `develop`; PR to `develop` only (PR #1046, merged and on staging on 7 December).
- The CRM Next contact record lists the possible duplicates and offers the classic field-by-field merge
  and the dissociation, over the unchanged `merge_contact_duplicate` / `unlink_contact_duplicate`. Both
  contacts' leases are honoured. See [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md#possible-duplicates-637)
  and the [release note](releases/2026-12-07-crm-next-contact-duplicates.md).

# Hike difficulty values per trip in the CRM — 2026-12-07 (#1041)

- Request from Mohammed Boujnah (#1041), « Build per-trip values » confirmed in chat. Branch
  `hotfix/1041-rando-difficulty-20261207` from `main`; PR to `main`, then port to `develop`.
- The public difficulty card ignored the ACF « Rando attributes » fields and derived its three values from
  `niveau`. `HikeDifficulty` now reads `effort` / `technicite` / `risque` and falls back to the `niveau` table
  per empty field; the classic CRM destination editor (Classement) edits them for hike trips.
- Production data (7 December): all 22 hike trips already stored values from WordPress admin; 20 differed from
  what the card showed, 10 of them published. Decision in chat: keep today's display. The 10 published trips
  were aligned to the values shown (backup `domains/private-backups/1041-rando-difficulty-triplan.ma-20261207-162957.json`;
  staging rehearsal first); private trips keep their WordPress values.
- Port to `develop`: branch `port/1041-rando-difficulty-develop-20261207` (PR #1045, deployed b45c986). Staging
  renders destinations through CRM Next, so there only the public card change is visible. Checks: cards unchanged
  after the deploy; the real editor payload replayed through `saveAjax` changed `effort` and the public card, then
  restored. Classic editor checked at 375/768/1024/1440 in a harness rendered on staging.
- CRM Next (v2) has its own destination editor; adding the fields there is the parity task #1051.

# Field app: « Valider le bilan » task for the organiser — #1032 — 2026-12-04

- Issue #1032 (`v2 — 2027`, follow-up of #837). Branch `feature/1032-bilan-task-20261204` from `develop`;
  PR to `develop` only.
- A bilan submitted from « Terrain » gives the edition's assigned organiser (only) one « Valider le bilan »
  task in « Tâches » and the CRM bell; a resubmission notifies again on the same task; validating or closing
  the bilan completes it. Checked on staging on 7 December (trip 87949, PR #1039). See
  [field-module.md](field-module.md#bilan-task-for-the-organiser--valider-le-bilan--1032-2026-12-04-staging-only)
  and the [release note](releases/2026-12-04-field-bilan-task.md).

# Blacklist requests in the new CRM (v2) — #634 — 2026-12-04

- Issue #634 (`v2 — 2027`, Parité v2). Branch `feature/634-crm-next-blacklist-requests-20261204` from
  `develop`; PR to `develop` only.
- CRM Next `/CRM/blacklist-requests` lists the team blacklist requests with the classic status views,
  filters, « Approuver » / « Rejeter » and admin deletion, over the unchanged `triplan_blacklist_requests`
  endpoint. « Approuver » now asks for a confirmation. See [BLACKLIST-REQUESTS.md](BLACKLIST-REQUESTS.md) and
  the [release note](releases/2026-12-04-crm-next-blacklist-requests.md).

# Newsletter in the new CRM (v2) — #633 — 2026-12-04

- Issue #633 (`v2 — 2027`, Parité v2). Branch `feature/633-crm-next-newsletter-20261204` from `develop`;
  PR to `develop` only.
- CRM Next `/CRM/leads?tab=cold` lists the newsletter sign-ups with the classic filters (statut, source,
  e-mail, dates), « Exporter les abonnés » (the classic CSV) and « Désinscrire », through the staging-only
  `triplan_next_newsletter` bridge over `ColdLeadAdmin` and `ColdLeadStore`. See the
  [release note](releases/2026-12-04-crm-next-newsletter.md).

# CRM home page in the new CRM (v2) — #625 — 2026-12-04

- Issue #625 (`v2 — 2027`, Parité v2). Branch `feature/625-crm-next-home-20261204` from `develop`;
  PR to `develop` only.
- CRM Next `/CRM/home` shows the classic welcome with Mon profil and Mon calendrier, and the classic
  « Vous n’avez pas accès à ce module. » after a refused page (`access_denied`). See
  [CRM-NEXT-PERSONAL.md](CRM-NEXT-PERSONAL.md#home-page-625) and the
  [release note](releases/2026-12-04-crm-next-home.md).

# Field app: bilan and submission to the office — #837 — 2026-12-04

- Issue #837 (`v2 — 2027`, epic #829, last sub-task). Branch `feature/837-field-bilan-20261204` from
  `develop`; PR to `develop` only. Touches money: totals stay server-computed (`FieldBilan`, the same formulas
  as `recomputeEditionTotals`); checked on staging with real data on 4 December (edition 93309, PR #1030).
- « Terrain » shows « Bilan du voyage » (entrées, dépenses by category, difference, reste à encaisser, alerts)
  and submits it once every entry is sent; the CRM Next edition record adds « Bilan terrain », where
  administrators and organisateurs validate, then close the trip. See
  [field-module.md](field-module.md#bilan-and-submission-to-the-office--bilan-du-voyage--837-2026-12-04-staging-only)
  and the [release note](releases/2026-12-04-field-bilan.md).
- The web CRM bell lists task notifications only: `edition_soumise` reaches the office through the mobile app.

# Task types in the new CRM (v2), parts 1 and 2 — #656 — 2026-12-04

- Issue #656 (`v2 — 2027`, Parité v2). Part 2 branch `feature/656-crm-next-task-type-editor-20261204` from
  `develop`; PR to `develop` only.
- CRM Next: `/CRM/task-types` lists the task types (archived included) and opens each one in a tab, from the
  unchanged `triplan_assignments` `config`. Part 2 edits each section (identity and archiving, fields,
  linked objects, automatic title, automation) and adds « Nouveau type », saving the whole type through the
  unchanged `type_save`. See [CRM-TASKS.md](CRM-TASKS.md#task-types-in-the-new-crm-v2-staging--656) and the
  release notes for [part 1](releases/2026-12-04-crm-next-task-types.md) and
  [part 2](releases/2026-12-04-crm-next-task-type-editor.md).
- The Tasks toolbar links to the types page for administrators (the staging menu does not list it), and the
  types page links back.
- On staging, do not save real task types: a custom type cannot be deleted, only archived.

# Attribution cookies set again by the server — 2026-12-04

- Owner request in chat, after the « Source probable » change (#1019). Branch
  `hotfix/attribution-cookies-server-set-20261204` from `main`; PR to `main`, then port to `develop`.
- Safari caps cookies written by `attribution.js` at 7 days (24 hours after an ad click). The visit beacon now
  sends the names written on the page (`keep`, by keepalive `fetch` on those pages) and
  `AttributionCookies` sets the same values again in the `triplan_track_visit` answer, with the same lifetimes
  (30 days, 90 for the first touch). Lead creation, the stored lead fields and `_fbc` are unchanged.

# CRM Next shared core split — #1017 — 2026-12-04

- Issue #1017 (`v2 — 2027`, ERP Next phase 2): split CRM Next's shared front-end core from Triplan code
  without any behavior or visual change, so ERP Next can copy the core byte for byte. One small PR to
  `develop` per step (branches `feature/1017-crm-next-*-20261204`); owner approved the plan in chat.
- Parity oracle (#1022): `tests/browser/crm-next-golden/`, 66 captures of every page and key record state;
  `python tests/browser/crm-next-golden/capture.py --baseline origin/develop` must report no difference.
- Step 2: `hooks.js` (`CrmNextHooks`) and `transport.js` (`CrmNextTransport`) load first; core files read
  hooks instead of Triplan globals. Table in `assets/crm-next/README.md` « Shared core and hooks ».
- Steps 3–4: `host.js` (`CrmNextHost`): record kinds, pages (`page`/`start`) and shared services; `app.js`
  registers Triplan's kinds and pages. Step 6: Triplan rules in `triplan.css` after `styles.css`. Step 7:
  shell brand from `CrmNext::brand()` (`triplan_crm_next_brand` filter) through `TRIPLAN_NEXT_BRAND_*`.
- Step 8: `assets/crm-next/core-manifest.json` is the boundary; `build-crm-next.py --check` and
  `tests/jest/crm-next-core.test.js` enforce it, with a vocabulary ratchet. See
  [crm-next-core.md](crm-next-core.md) (rules, API, what is not yet in the core).
- New CRM Next files are Triplan unless listed in the manifest. A core file that needs Triplan behaviour
  reads a hook or a host registry; a Triplan-only style goes to `triplan.css`.

# Task creation and capacity-creator setting in the new CRM (v2), part 4 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-create-20261204` from
  `develop`; PR to `develop` only.
- CRM Next: « Créer une tâche » in the task toolbar and « Tâche » in the header « Créer » menu, with the
  classic composer's fields and checks, posted to the unchanged `triplan_assignments` `create`; and the
  administrators' « Demandes de capacité » setting over the unchanged `settings` operation. The only PHP
  change lists `task` in `CrmNextCreation::types()`. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-create.md).
- On staging, create only « Test — » tasks and trash them afterwards; restore the capacity-creator roles if
  a check changes them.

# « Source probable » uses only automatic data — 2026-12-04

- Owner request in chat: the UTM source chart must not use the declared source; each lead's source must come from
  what was recorded automatically. Branch `hotfix/probable-source-automatic-20261204` from `main`; PR to `main`,
  then port to `develop`.
- `LeadProbableSource`: the « X (déclarée) » step and the form's « premier voyage » answer are gone. « Client
  existant » now means the lead's contact has a published lead received on an earlier day (`LeadAnalyticsStore`
  reads it in one grouped query). Leads with nothing else become « Direct » (arrival recorded with no link or
  referrer) or « Non identifié » (no arrival recorded). Dashboard notes and docs updated. Stored lead fields, the
  Google Sheet and the « Source déclarée » chart are unchanged.
- Capture itself was already automatic (`attribution.js` cookies read at lead creation). Most leads that lacked a
  source were booked on 1 December before landing recording went live; the rest arrived with no link and no
  referrer.

# Capacity requests in the new CRM (v2), part 3 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-capacity-20261204` from
  `develop`; PR to `develop` only.
- CRM Next capacity tasks: « Consigner les appels », « Valider et appliquer » and « Indisponible » on each
  open request for an assigned organiser or an administrator, and « Ajouter une édition » on older tasks
  without a type form, through the unchanged classic `edition`, `confirm_item`, `apply_item`, `close_item`
  and `save` operations. See [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-capacity.md).
- « Valider et appliquer » changes a real edition's capacity and notifies the sales users: on staging,
  check it only on a « Test — » edition, or not at all; never on a real one.
- Next part of #655: task creation (composer) and the capacity-creator setting.

# Cookie notice fades away on a click elsewhere — 2026-12-04

- Owner request in chat, after the notice-only banner (#1008). Branch `hotfix/cookie-notice-click-outside-20261204`
  from `main`; PR to `main`, then port to `develop`.
- `cookie-consent.js`: a click anywhere on the page outside the notice acts like « J’ai compris »: the notice fades
  away (existing 180 ms exit, none with reduced motion) and `tp_consent=granted` is stored. Clicks in the notice, in
  its popup or on a « Voir les cookies » trigger do not count. The page's own click still happens normally.

# Booking consent « J’accepte Tous » no longer opens the cookie popup — 2026-12-04

- Found while checking the notice-only cookie banner on staging. Branch `hotfix/booking-consent-accept-all-click-20261204` from `main`; PR to `main`, then port to `develop`.
- With the booking form's consent box open, its « J’accepte Tous » label carried `data-tp-consent-open`, the
  attribute of the cookie popup trigger, so a click on it opened the cookie popup and the box stayed open. The
  box's labels now use `data-tp-booking-consent-closed` / `data-tp-booking-consent-open` (`booking-consent.js`,
  `booking-consent.css`, `ActivityPage.php`). Consent inputs, validation and posted fields are unchanged.

# Cookie banner: notice only — 2026-12-04

- Owner decision in chat (tracking accuracy follow-up, sub-task of #688): send every visitor's data to GA4,
  Clarity, Meta and TikTok; the banner only informs. Production PR #1008 (`hotfix/cookie-notice-only-20261204`);
  this is its port to `develop`. The owner was told the legal exposure (EU visitors under GDPR, Google's
  EEA consent policy, Moroccan law 09-08) and chose this version over an opt-out banner.
- `cookie-consent.js`: Google consent is declared granted on every page before gtag/GTM; `TriplanConsent.onGrant()`
  runs its callback at once, so GA4, GTM/Clarity, the Meta pixel, `_fbc` and `ttclid` start on the first page.
  The banner and its popup offer only « J’ai compris » (remembered 180 days in `tp_consent=granted`); an old
  `denied` shows the notice again. `BrowserEventRelay` no longer checks `tp_consent`. The GA4 server purchase
  skip reason is now `no_ga_client_id`. Privacy policy section 7 and the « Voir les cookies » button say the same.
- Develop only (#706): « Fiches consultées » (`triplan_viewed`, `LeadJourney`) are kept for every visitor except staff.
- GA4, pixel and Clarity figures of 26 November – 3 December cover only visitors who accepted. The dashboard's
  joined visitor series (#711) stays on until the owner reviews the new GA4 figures.

# Field app: calls before the trip « Appels avant le départ » — #836 — 2026-12-04

- Issue #836 (`v2 — 2027`, epic #829), after #835; closes the open point of #511. Branch
  `feature/836-field-preparation-20261204` from `develop`; PR to `develop` only.
- « Terrain »: an « Appels avant le départ » card (first before the departure date) opens `?vue=appels`: the
  providers (one row per provider and role, contact, line prices, map and call) and the clients (call,
  WhatsApp), each ticked « appelé » without network. Clients stay `check_call` on the lead; a provider is the new
  `check_appel` event, kept per provider and role in the edition repeater `prestataires_appels` (`FieldCalls`).
- #511, by the user's choice: transport lines show « Reste à payer au chauffeur : X MAD » or « Déjà réglé »
  from the server. The driver-sharing message is unchanged.
- Office: a read-only « Appels avant le départ » block on the CRM Next edition (`operation=field_calls`).
  Packet `prestataires` add `prestataire_id`, `deja_paye`, `reste_a_payer`; shared-context `03` updated
  (mobile to acknowledge). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-04-field-calls.md).
- Checked before merge: PHPUnit on the host (new `FieldCallsTest`; Creation, Field and transport tests), all
  Jest suites, Python build tests and `build-crm-next.py --check`. Staging check done after PR #1004 (release
  note). It found that a phone's office-change baseline saved before #836 hid the new amount left to pay;
  PR #1006 moves the baseline when a download has nothing to report; checked on staging.

# Task form « Texte long » and rich editor start (production hotfix port) — 2026-12-04

- Port of the production hotfix PR #1002 (`hotfix/task-form-rich-editor-20261204` from `main`). `fields.js` was
  already fixed here by #655 part 2. This port brings the classic `TriplanRichEditor.getContent()` fix: it reads the
  editing surface until TinyMCE has initialised, as CRM Next's runtime-owned `vendor/rich-editor.js` already does.
  [Release note](releases/2026-12-04-task-form-rich-editor-hotfix.md).

# False « Cette fiche a changé » after a save in CRM Next — #1000 — 2026-12-04

- Issue #1000 (`v2 — 2027`). Branch `feature/1000-stale-poll-revision-20261204` from `develop`; PR to `develop` only.
- Seen on staging (edition 99658, transport block): after a successful save, the next save from the same open
  record was sometimes refused until a reload or « Prendre la main ». A presence poll sent just before a save
  and answered after it put back the older revision in `record-editor.js` `accept()`; `checkOwnership()` then
  marked the record `stale`. The server stayed consistent.
- Fix: a lease keeps the highest revision it has seen (server revisions only grow). A change by another user
  raises the revision and is still detected.
- Second cause, from the staging history table: transport and Objectif saves send one guarded write each, but a
  transport save sets `_triplan_driver_sharing_pending` and the driver-sharing job clears it 2–50 s later, which
  raised the edition revision again. The heartbeat refresh heals that only when the page is visible and no
  editor is open. That internal marker no longer publishes a change (`RecordPresence`). Contract in
  [RECORD-PRESENCE.md](RECORD-PRESENCE.md) and [DESIGN-CRM.md](DESIGN-CRM.md).
- Reproduced on staging before the fix: a heartbeat poll held until after an Objectif save (revision 95 → 96)
  left the record on « Cette fiche a changé ».
- Checked: Jest (359 suites, 3 423 tests) with two new tests (late poll after a save; another user's change
  after it), a PHPUnit test for the internal markers (run by CI), `build-crm-next.py` and `--check`.
- Staging after the merge (PR #1001, QA account, edition 99658). The same held-poll test (answer 96 released
  after a save to 97) left the record editable. Three Objectif saves in a row went through. A second tab that
  took over and saved was detected: the first tab refused its save and kept the draft with « Reprendre ». Two
  transport saves in a row went through, and the job's marker clear 63 s after the first no longer raised the
  revision (101 → 102, then unchanged). Objectif and the transport note are back to their starting values
  (19, empty).

# Editing tasks in the new CRM (v2), part 2 — #655 — 2026-12-04

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-task-editing-20261204` from
  `develop`; PR to `develop` only.
- CRM Next task record: the owner or requester edits Mission, Description, the type form's answers and
  linked objects, section by section, through the unchanged classic `save` and `lookup` operations.
  The type form reuses the classic `fields.js`, copied by the build to `vendor/task-fields.js`. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-04-crm-next-task-editing.md).
- Two fixes: the shared task form stopped at any « Texte long » field (production still has this bug
  on the classic page), and the CRM Next description editor saved '' when used before TinyMCE had
  started (the classic booking-terms editor has the same race in production).
- Next parts of #655: the capacity actions, creation and the capacity-creator setting.

# Transport: already paid and left to pay — #511 — 2026-12-04

- Issue #511 (`v2 — 2027`). Branch `feature/511-transport-paid-20261204` from `develop`; PR to `develop` only.
- A transport line takes « Déjà payé » (`edition_transport_paid`). The server computes what is left to pay
  (`TransportBalance`: flat cost − paid; nothing for a per-person or empty cost). Shown in the shared transport
  link editor (classic table and the CRM Next record's own copy) and on the link chip once something is paid.
  Duplication does not copy the amount. Shared context `02` updated. Details in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-already-paid-and-left-to-pay--511--2026-12-04) and the
  [release note](releases/2026-12-04-transport-paid.md).
- On staging since PR #997, checked with the QA account on edition 99658: what is left, the settled case and
  clearing the amount, at 375–1440 px (see the release note).
- Decided by the user: the accompagnateur learns the amount from the field app's provider list (#836). The
  driver-sharing message is unchanged.
- Seen during the check, not caused by #511: the CRM Next record sometimes refused a later save with
  « Cette fiche a changé » until a reload. Fixed by #1000 (PR #1001).

# Field app expenses with receipts « Dépenses » — #835 — 2026-12-03

- Issue #835 (`v2 — 2027`, epic #829), after #834. Branch `feature/835-field-expenses-20261203` from `develop`;
  PR to `develop` only. The accompagnateur notes an expense (category, label, amount, optional provider, receipt
  photo, note), sees the amount spent per category against the budget, and cancels one with a reason. Receipts
  are reduced on the phone, held in the page and sent once the expense is accepted (private attachments).
  Server checks in `FieldExpenses`; `total_charges` unchanged. Office « Dépenses terrain » block with receipts
  and the budget edited in place (`operation=field_expenses` / `field_budget_save`). Packet adds `charges` and
  `edition.total_charges`; shared-context `02`/`03` updated (mobile to acknowledge: `charge` now needs
  `categorie`). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-03-field-expenses.md).
- Checked before merge: CRM Next Jest (78 suites, 1 055 tests), Python build tests, `build-crm-next.py --check`,
  field PHPUnit on the host (79 tests); staging data read-only: no expense, budget or `charge` event exists yet
  (928 editions), so existing money is unchanged.
- Staging after the merge (PR #955, QA account, edition 77205): the budget was set in the office. Expenses were
  noted with receipts, online and offline, and one was cancelled with a reason. Receipts are private and reduced
  (1600 px). `total_charges`, the office and the packet are equal (450 MAD). The office block shows the receipts.
  No overflow at 375, 768, 1024 or 1440 px. Details in the release note.

# Tasks in the new CRM (v2), part 1 — #655 — 2026-12-03

- Issue #655 (`v2 — 2027`, Parité v2). Branch `feature/655-crm-next-tasks-20261203` from `develop`;
  PR to `develop` only.
- `/CRM/tasks` in CRM Next: the classic list (view, status counts, type, priority, overdue, search,
  sort, pages, export) and the task record in tabs (mission, description, type answers, linked
  objects, capacity requests, status change with reason, history, comments). Uses the unchanged
  `triplan_assignments` and `triplan_task_comments` endpoints. See
  [CRM-TASKS.md](CRM-TASKS.md#new-crm-interface-v2-staging--655) and the
  [release note](releases/2026-12-03-crm-next-tasks.md).
- Staging check found two display issues, fixed in a follow-up PR: edition titles shown with their HTML
  codes (`&#8211;`), and a blank wide table when « Mes tâches » is empty. The status form also stacks
  when its block is narrow.
- Next parts of #655: editing, the capacity actions, creation and the capacity-creator setting.

# Meta pixel: automatic events turned off — 2026-12-03

- Found in the 26 November – 2 December accuracy check (CRM vs Meta vs GA4, sub-task of #688). Branch
  `hotfix/meta-pixel-no-auto-events-20261203` from `main`; PR to `main`, then port to `develop`.
- The pixel had Meta's automatic (« inferred ») events on: it guessed `InitiateCheckout` and `CompleteRegistration`
  from button clicks, without our event id. Meta's browser `InitiateCheckout` was about twice GA4's `begin_checkout`
  on 1–2 December, and only 38 % carried our id. `meta-pixel.js` now calls `fbq('set','autoConfig',false,pixelId)`
  before `init`; our own events are unchanged. Meta's automatic `SubscribedButtonClick` reports stop too.
- Same check: leads 115 = Meta Lead 115, payments 83 = Meta Purchase 83, Meta spend 758.30 USD equal in the CRM,
  GA4 `generate_lead` and `purchase` equal the CRM leads and payments that carry a GA4 id.

# WP-CLI scripts refuse web requests — 2026-12-03

- Defense in depth behind the plugin root `.htaccess` below. Branch `hotfix/wp-cli-scripts-cli-guard-20261203`
  from `main`; PR to `main`, then port to `develop`.
- `acf-migration-report.php`, `audit-lead-contact-identity.php`, `backfill-contact-fields.php`,
  `backfill-legacy-lead-payments.php` and `rebuild-lead-analytics.php` now answer 403 and stop before loading
  WordPress unless `PHP_SAPI` is `cli`. `recover-group-trip-end-20261019.php` already stopped without `WP_CLI`.
  `wp eval-file` and `php` use and their arguments are unchanged. Rule in
  [TECHNICAL.md](TECHNICAL.md#web-access-to-the-plugin-folder).
- `develop` only: the v2 include `crm-next-booking-form-checks.php` gets the same guard; the other `crm-next-*`
  audits already stop first thing without `WP_CLI` and refuse to run inside the web root.
- Checked on the host (PHP 8.3): `php -l` clean; each script run as a CGI request answers `Status: 403` with an
  empty body; `wp eval-file backfill-contact-fields.php dry-run` on staging still runs (16,228 contacts, read-only).

# Flaky « Tarifs transport » Jest test fixed — 2026-12-03

- Branch `fix/jest-prestataires-flake-20261203` from `develop`; PR to `develop` only. Test-only change.
- `crm-next-prestataires.test.js` « search and the cell menu (#870) » failed in the full local CRM Next run
  (`npx jest tests/jest/crm-next`) but passed alone and in CI. The test's filter change starts the debounced
  (400 ms) layout save `triplan_next_table_preferences`/`save`; on a loaded run that request landed after the
  applicability request, so `calls.at(-1)` was the preference save. Not a code race: the two requests are
  independent and both are intended.
- The test now checks the last `triplan_transport_price_grid` request (same operation and input assertions).
  Full CRM Next run passed three times in a row; the file passes alone.

# Plugin internal files no longer served over the web — 2026-12-03

- Follow-up of the customer-data fix below. Branch `hotfix/deny-plugin-internal-files-20261203` from `main`; PR to
  `main`, then port to `develop`.
- The whole plugin folder was web-served: docs, `AGENTS.md`, Composer files and `vendor/` metadata, tests, scripts,
  the FTP sync state (full file list) and server leftovers answered 200. The WP-CLI scripts under `scripts/wp-cli/`
  load WordPress without a CLI guard, so a web request could have run a payment backfill or an analytics rebuild.
- A root `.htaccess` now allows only static web files under `assets/` and the five PHP entry points reached by URL
  (Payzone launch and callback, menu logout, two token-guarded cron adapters); everything else answers 403. Rules
  and how to add an entry point in [TECHNICAL.md](TECHNICAL.md#web-access-to-the-plugin-folder).
- Census: code search of every plugin URL and direct PHP entry point, plugin URLs stored in the production database
  (only the logout menu link), 19 public pages fetched logged out on production and staging (104–107 plugin URLs
  including CSS `url()` targets) and the CRM login pages on production, staging and `team.triplan.ma`. Staging, rule written over SSH first: 44 internal paths answer 403
  via `staging.triplan.ma` and `triplan.ma/staging/`; the public pages, the 188 CRM Next bundle files, 9 CRM pages
  and the editions calendar signed in as the QA account load with no 403. Payment entry points still reach PHP.
- `deploy-staging.yml` now also uploads the root `.htaccess` to staging (exact diff approved by the user in chat).

# Team evaluation form in the new CRM (v2) — #647 — 2026-12-03

- Issue #647 (`v2 — 2027`, Parité v2). Branch `feature/647-team-evaluation-form-20261203` from `develop`;
  PR to `develop` only, never `main`.
- CRM Next form at `/CRM/team-evaluation` for the assigned member of a published, ended edition: the
  classic questions, providers, drivers, blacklist request and messages, read through the staging-only
  bridge `triplan_next_team_evaluation`, sent through the unchanged classic submit. The recipient's own
  personal link in their CRM session opens it; other link visits keep the classic form. Contract in
  [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#crm-next-form-v2-staging--647), notes in the
  [release note](releases/2026-12-03-crm-next-team-evaluation.md).
- The full CRM Next Jest run has one failure that predates this branch (same result on `develop`):
  `crm-next-prestataires.test.js` « search and the cell menu (#870) », which passes alone.

# Field app activities « Activités » — #834 — 2026-12-03

- Issue #834 (`v2 — 2027`, epic #829), after #833. Branch `feature/834-field-activities-20261203` from
  `develop`; PR to `develop` only. The accompagnateur notes one activity (name, price per client, optional
  provider) for several clients at once and cancels it with a reason, for all of them or one client; the
  client sheet lists that client's activities. Server checks in `FieldActivities`; office read-only
  « Activités terrain » block (`operation=field_activities`). The price changes no total and no reste dû.
  Packet adds `participants[].activites` and `edition.activites_proposees`; shared-context `02`/`03` updated
  (mobile to acknowledge). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-03-field-activities.md).
- Checked before merge: CRM Next Jest (76 suites, 1 033 tests), Python build tests, `build-crm-next.py
  --check`, field PHPUnit on the host (72 tests).
- Merged as PR #943, then checked on staging (edition 77205, QA account): entries for several clients, offline
  entry and cancellations, one client's cancellation, office block, stored rows, money unchanged, four widths.
  Follow-up: the office blocks (activities and #833 payments) sorted client names case-sensitively; fixed in
  PR #947. Second follow-up, asked by the owner: each new field screen moves keyboard focus to its title
  (`fix/834-field-view-focus-20261203`).

# Customer data files no longer served over the web — 2026-12-03

- Found during #706: `includes/Classes/payloads/leads.json` and `leadsActivities.json` (old Google Sheet exports of
  trip and activity requests, with customer contact and payment details) were downloadable from the public plugin
  URL on production and staging. Branch `hotfix/block-payload-json-20261203` from `main`; PR to `main`, then port
  to `develop`.
- `includes/Classes/payloads/.htaccess` refuses every web request to the folder (403); PHP still reads the files.
  `leads.json` is removed: only commented-out code referred to it. `leadsActivities.json` stays for the
  administrator data-recovery import `handle_activity_leads`.
- Both files remain in the Git history of this private repository.

# Lost record session in Activités (v2) — #643 follow-up — 2026-12-03

- Branch `fix/643-crm-next-activity-session-20261203` from `develop`; PR to `develop` only. An open
  Activités section now keeps its draft, locks and shows the session's reason with « Relire » when the
  record session is lost (lease taken or expired, connection or read failure), as Prestataires does
  since PR #935. Before, its save did nothing and showed nothing. Contract in
  [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md#editing).
- Checked: CRM Next Jest (1024 tests), and the local preview: lease taken from a second tab, message
  shown with the draft kept, « Relire » after the lease expired, then the save went through.

# Lead record: origin of the request and pages viewed — #706 — 2026-12-03

- Issue #706 (v2 — 2027, sub-task of #688), scope set 3 December 2026 under decision D3. Branch
  `feature/706-lead-journey-20261203` from `develop`; staging only.
- The new CRM lead record gains « Origine de la demande »: readable channel, campaign, landing page, referring
  site, device and time since the first visit (already recorded without cookies), for every lead reader.
- « Fiches consultées »: destinations and activities viewed before the request, kept in the `triplan_viewed`
  cookie only after cookie consent, stored on the lead as `lead_viewed_pages` only while consent is granted.
  The consent banner and privacy page mention it. No mobile contract change. Contract in
  [CRM-NEXT-LEAD-RECORD-EXTRAS.md](CRM-NEXT-LEAD-RECORD-EXTRAS.md#origin-of-the-request-706).

# Field app cash « Encaissements » — #833 — 2026-12-03

- Issue #833 (`v2 — 2027`, epic #829), after #832. Branch `feature/833-field-payments-20261203` from
  `develop`; PR to `develop` only. Owner decision in chat (2026-12-03): the reste dû counts trip payments
  only; `activite` and `extra` stay in the entrées. Field app « Reste à encaisser » list and client sheet
  (paid, reste dû, « Nouvel encaissement », cancellation with a reason) through the outbox; server checks in
  `FieldPayments`; office read-only « Encaissements terrain » block in the edition record
  (`operation=field_payments`). Field cash is not written into the lead's office payment. Shared-context
  `01`–`04` updated (mobile to acknowledge the packet `encaissements` and the new refusal codes). Details in
  [field-module.md](field-module.md) and the [release note](releases/2026-12-03-field-payments.md).
- Checked before merge: CRM Next Jest (72 suites), PHPUnit on the host, and a read-only run of the new money
  code on all 924 staging editions (0 differences in paid, reste dû and entrées).
- Checked on staging (PR #928, test edition 77205): activity paid without lowering the reste dû, trip payment
  to 0, both cancelled (one offline), office block and stored rows, 375/768/1024/1440 px. Follow-up fixes
  #934 (field app scroll when opened directly) and #936 (phone bar, cancel form in view). Next in the epic:
  #834.

# Visit counter counts each visit under its arrival source — #700 — 2026-12-03

- Issue #700 (v1, sub-task of #688), decision D5 of 3 December 2026: keep the first-party visit beacon and fix its
  source. Branch `hotfix/700-visit-source-20261203` from `main`; PR to `main`, then port to `develop`.
- `visit-beacon.js` reports the visit's source instead of the page address: the campaign link's `utm_source`
  (or `utm_src`), else the other site the visit came from (read from `attribution.js`), else « direct ». Pages
  inside the visit, payment returns and direct returns keep it through the `tpv_src` cookie (30 minutes after the
  last view). The server stores sources in lower case. Totals are unchanged; before the fix 49–67 % of production
  views (25–45 % of visitors) were « direct » because only the landing page carried the campaign link.
- Server cost measured: about 0.6–0.8 s per beacon on production, the same for a REST route, so the time is
  WordPress loading itself; the endpoint is unchanged.

# Customer favourites in the new CRM (v2) — #923 — 2026-12-03

- Issue #923 (`v2 — 2027`, sub-issue of #621), v2 parity of #913. Branch
  `feature/923-crm-next-wishlists-20261203` from `develop`; PR to `develop` only, never `main`.
- CRM Next « Favoris clients » at `/CRM/wishlists`: the classic rows, columns and buttons, an « Étape »
  dropdown with counts and a « Destination » dropdown, served by the staging-only bridge
  `triplan_next_wishlists` over `CustomerWishlists` (buttons through the shared `change()`). Contract in
  [CUSTOMER-WISHLISTS.md](CUSTOMER-WISHLISTS.md#crm-next-view-v2-staging--923), notes in the
  [release note](releases/2026-12-03-crm-next-wishlists.md).

# Date under the destination budget in the transport grid — #916 — 2026-12-03

- Issue #916 (v1), asked by the owner in chat after #900. Branch `hotfix/916-transport-grid-budget-date-20261203`
  from `main`; PR to `main`, then port to `develop` with the CRM Next copy of the grid rebuilt.
- « Tarifs transport »: each budget of the « Budget destination » line shows the date it was set, like the rates
  (#877), from the destination's object history. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).

# Customer favourites in the CRM — #913 — 2026-12-03

- Issue #913 (v1), asked by the owner in chat. Branch `hotfix/913-wishlist-removal-requests-20261203`
  from `main`; PR to `main`, then port to `develop`.
- CRM page « Favoris clients » (`/CRM/wishlists`, group-trip leads access): destination favourites of
  customer accounts in two groups, « Jamais voyagé » and « A voyagé ou va voyager » (confirmed, current
  or past trip lead). « Demander le retrait » never removes anything: the customer answers « Retirer » or
  « Garder » in « Mes favoris ». A lead becoming `current_trip` asks automatically, once per lead. No
  message is sent. Contract in [CUSTOMER-WISHLISTS.md](CUSTOMER-WISHLISTS.md).
- Checked: PHPUnit on the host (PHP 8.3), related Jest suites, and a read-only run on production data
  (189 published favourites, 12 already travelled or confirmed, 195 ms).
- On `develop` CRM Next shows the page through its own view since #923 (below).

# Field app programme and consignes — #832 — 2026-12-03

- Issue #832 (`v2 — 2027`, epic #829), after #831. Branch `feature/832-field-programme-20261203` from
  `develop`; PR to `develop` only. Office « Programme terrain » block in the edition record (steps by day,
  consignes, what the field ticked, inline editor through the edition lease); field app « Étape en cours »
  with its consignes, Maps and the next step; `consigne` events through the outbox. Steps and consignes
  keep server ids; ticks live in `consignes_suivi`, apart from the programme. Shared-context `02`/`03`
  updated (mobile to acknowledge the packet `programme` fields and the `consigne` event). Details in
  [field-module.md](field-module.md) and the [release note](releases/2026-12-03-field-programme.md).
- Checked on staging (test edition 77205, then cleaned): office entry, step under way, offline tick seen
  by the office, office save after a field tick, focus after save, 375/768/1024/1440 px. Follow-up fixes
  #914, #915, #917, #922. Next in the epic: #833 (encaissements par client).

# Provider applicability and pricing in the new CRM (v2) — #645 part 2b — 2026-12-03

- PR #933 (`88f7863`): Applicabilité and Tarifs et facturation editors. They mount the classic dossier's
  own editors (copied to the bundle unchanged) and save through `PrestataireWorkspace::save()` with the
  classic validation. No new field. Capacities now read and edit under Tarifs. Contract in
  [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md#editing--part-2b).
- PR #935 (`755f26a`): an open section says why it cannot save when the record session is lost, with
  « Relire ». After Applicabilité is saved, Tarifs follows the saved rules. Both were found by the
  staging check. Then the read view shows cents (« 350,50 MAD »).
- Checked on staging: all 51 real providers read-only, and a write round trip on the test provider
  #208206 (trashed). [Release note](releases/2026-12-03-crm-next-provider-pricing.md).
- #645 part 2 is complete. The same silent save in Activités is fixed by the #643 follow-up above.

# Provider editing in the new CRM (v2) — #645 part 2a — 2026-12-03

- Branch `feature/645-crm-next-provider-editor-20261203` from `develop`; PR to `develop` only. Record
  editors for Informations générales, Convention (rich text and attachments) and Contacts liés, the team
  comments thread on the classic endpoint, and « Créer un prestataire » (directory « + » and the global
  menu). Every write goes through the classic `PrestataireWorkspace::save()` under the record lease and
  the dossier fingerprint; no new field and no change to money. Contract in
  [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md#editing--part-2a).
- PR #925 (`8b2cbda`), then PR #927 (`ea4402a`): a refused save (422) keeps the draft and the record
  editable, also for Destinations and Activités.
- Checked: CRM Next Jest, Python 78, PHPUnit on the host (387 tests), the local preview at
  375/768/1024/1440 px, and staging on the test provider #208202 (created, edited, commented, trashed).
  [Release note](releases/2026-12-03-crm-next-provider-editing.md).
- Next: part 2b, above.

# Provider directory in the new CRM (v2) — #645 part 1 — 2026-12-03

- Branch `feature/645-crm-next-providers-20261203` from `develop`; PR to `develop` only. `/CRM/prestataires`
  « Prestataires » view: the directory (classic columns, type filter, compact list on phones) and a
  read-only record of every saved provider field, the `provider_id` deep link and trash through the
  existing `delete_prestataire` with lease claims (new `provider.trash` policy, allowed by default; it
  also governs the classic delete on staging). Contract in [CRM-NEXT-PROVIDERS.md](CRM-NEXT-PROVIDERS.md).
- Checked: Python and CRM Next Jest suites, PHPUnit on the host, the local preview at 375/768/1024/1440 px,
  and a read-only staging check of all 51 providers. PRs #910 and #912 (a transporteur's activity
  prices, narrow price tables); see the [release note](releases/2026-12-03-crm-next-providers.md).
- Next: part 2a above.

# Probable lead source in the dashboards — #902 — 2026-12-03

- Issue #902 (v1, sub-task of #688), filed and started at the user's request after the « direct » investigation.
  Branch `hotfix/902-probable-source-20261203` from `main`; PR to `main`, then port to `develop`.
- The « Source UTM » charts of the leads and marketing dashboards become « Source probable »: campaign link, else arrival
  channel, else « Client existant », else the declared source. Same leads and total; `lead_utm_source` unchanged.
  Rule and figures in [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#probable-source--902).
- On `develop`, CRM Next's « Source probable » dashboard cards use the same rule.

# Destination budget line in the transport grid — #900 — 2026-12-03

- Issue #900 (v1), asked by the owner in chat after #890. Branch `hotfix/900-transport-grid-budget-row-20261203`
  from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport »: a pinned « Budget destination » line leads the transporteur axis and shows each
  destination's budget per capacity. Administrators edit it inline (server compare-and-swap, destination lease
  and lock, `operation=budget`); other roles read it. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).

# Destination transport budget in the new CRM (v2) — #899 — 2026-12-03

- Issue #899 (`v2 — 2027`, sub-issue of #621), v2 parity of #890 next to #871. Branch
  `feature/899-crm-next-destination-transport-budget-20261203` from `develop`; PR to `develop` only, never `main`.
- The CRM Next destination record › Prestataires shows the « Budget transport par véhicule » and its pen
  « Modifier le budget transport » edits one amount per capacity (empty = no budget), saved through the
  `providers` section with the usual claim, version, readback and rollback. Backend unchanged
  (`DestinationTransportBudget`). Contract in
  [CRM-DESTINATION-AUTHORING.md](CRM-DESTINATION-AUTHORING.md#workspace-and-edit-boundaries).

# Activity editor in the new CRM (v2) — #643 part 2 — 2026-12-02

- Branch `feature/643-crm-next-activity-editor-20261202` from `develop`; PR to `develop` only. Every
  activity section on `/CRM/activities` is now editable: identity (choices with « Autre… », images),
  pricing mode and default price, options, content lists, programme, FAQ, SEO (administrators) and
  provider applicability (immediate per-provider writes through the existing endpoint). Saves follow
  the destination contract: lease claims, version, verified writes and rollback; amounts are read back.
  Contract in [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md#editing).
- Checked: Python and CRM Next Jest suites, the local preview at 375/768/1024/1440 px; PHPUnit in CI;
  money saves on staging with real ACF data (test copy, then trashed). PR #896; see the
  [release note](releases/2026-12-02-crm-next-activity-editor.md).

# Transport price colours and destination budget — #890 — 2026-12-02

- Issue #890 (v1), asked by the owner in chat after #877. Branch `hotfix/890-transport-grid-budget-20261202`
  from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport »: per destination and capacity, the lowest of several rates is green and a rate above the
  destination budget is red. The budget is set per capacity in the destination editor › Prestataires and stored in
  the `destination_transport_budget` post meta (display only). Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3, grid and related suites), full Jest, and the local harness at
  375/768/1024/1440 px (grid and destination budget block).

# Team evaluation by link — #889 — 2026-12-02

- Issue #889 (v1), asked by the user in chat. Branch `hotfix/889-team-evaluation-link-20261202` from `main`;
  PR to `main`, then port to `develop`.
- The team evaluation no longer requires a CRM login: each WhatsApp link carries a signed personal key
  (`evaluation_id=ID-KEY`), and without a session the form renders alone. The approved Meta template is
  unchanged. Contract in [TEAM-EVALUATIONS.md](TEAM-EVALUATIONS.md#forms-access-and-review).

# Field app departure check-in — #831 — 2026-12-02

- Issue #831 (`v2 — 2027`, epic #829), after #830. Branch `feature/831-field-checkins-20261202` from
  `develop`; PR to `develop` only. « Présences au départ » in « Terrain »: one-tap `check_depart` through
  the outbox, grouped by departure point, team apart, undo, search, call and WhatsApp; the office sees
  arrivals in the edition's « Voyageurs » block. The event engine now refuses traveller events outside
  the trip (`voyageur_hors_voyage`). Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-02-field-checkins.md). Next in the epic: #832.

# Activities catalogue in the new CRM (v2) — #643 — 2026-12-02

- Branch `feature/643-crm-next-activities-20261202` from `develop`; part 1 of 2. `/CRM/activities` on staging
  gets the classic catalogue columns, a record showing every saved activity field (read-only), creation,
  « Dupliquer » through the existing `ObjectDuplication` and trash through `crm_trash_catalogue` with lease
  claims (new action key `activity.trash`). Part 2 adds the section editors (pricing, options, applicability).
  Contract in [CRM-NEXT-ACTIVITIES.md](CRM-NEXT-ACTIVITIES.md).
- Checked: Python and CRM Next Jest suites, the local preview at 375/768/1024/1440 px; PHPUnit in CI.
- On staging since 2 Dec (PR #881, `a7b51d5`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-activities-catalogue.md). Part 2 (editors) still to do.

# Public 404 page — #880 — 2026-12-02

- Issue #880 (v1), asked by the user in chat. Branch `hotfix/880-public-404-page-20261202` from `main`;
  PR to `main`, ported to `develop` for the staging check.
- Every public not-found response (WordPress 404, missing destination/activity/product/article, unknown
  website page or account section) renders the V5 `not-found.php` page with a 404 status, through
  `triplan_render_website_not_found()`. Rules in
  [pages/not-found.md](../design-system/triplan-public-website/pages/not-found.md).

# Meta customer lists — #707 — 2026-12-02

- Issue #707 (v1, sub-issue of #688). Branch `hotfix/707-meta-audiences-20261202` from `main`; PR to `main`,
  then port to `develop`.
- `MetaCustomerAudiences` replaces daily two customer-list audiences in the primary Meta ad account,
  « Triplan CRM — Anciens voyageurs » (lookalike source) and « Triplan CRM — Clients inscrits » (exclusion),
  consenting contacts only, hashed. Off by default: Clés API → Meta → Marketing API → « Audiences clients ».
  Contract in [META-MARKETING.md](META-MARKETING.md#crm-customer-lists-in-meta-707).
- Checked: PHPUnit on the host (PHP 8.3) and a read-only run on production data (1,168 and 107 people).

# Transport price grid in CRM Next — #871 — 2026-12-02

- Issue #871 (`v2 — 2027`, sub-issue of #621), v2 parity of #865. Branch
  `feature/871-crm-next-transport-price-grid-20261202` from `develop`; PR to `develop` only, never `main`.
- CRM Next `/CRM/prestataires` gets two views: « Prestataires » (placeholder until #645) and
  « Tarifs transport », the #865 grid on the same engine (bundled as `vendor/transport-prices.js`) and the
  same AJAX contract, including the #870 search and cell menu, the #877 rate dates, the #890 colours
  and the #900 Budget line (CRM Next tints and legend; budgets also editable in the CRM Next destination record, #899).
  Layout saved as `nextTransportPriceGrid` in the CRM Next table preferences.
  Contract in [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid-in-crm-next--871--2026-12-02).

# Transport price dates — #877 — 2026-12-02

- Issue #877 (v1), asked by the owner in chat after #870. Branch `hotfix/877-transport-grid-price-dates-20261202`
  from `main`; PR to `main`, then port to `develop`.
- Each « Tarifs transport » rate shows, small under the amount, the date it got its current value, read from the
  object history of `prestataire_pricing` (no new field). Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, a read-only run on production data (45 of 45 rates dated,
  15 Oct to 2 Dec), and the local harness at 375/768/1024/1440 px.

# Transport price grid search and applicability — #870 — 2026-12-02

- Issue #870 (v1), asked by the owner in chat after #865. Branch
  `hotfix/870-transport-grid-search-applicability-20261202` from `main`; PR to `main`, then port to `develop`.
- « Tarifs transport » gets a search (magnifier; each word filters the rows or columns it matches) and a cell
  menu (right click, Menu key, long press, or a click on a hatched cell) that makes the transporteur applicable
  or not to the destination, with the dossier rule. New `operation=applicability` on
  `triplan_transport_price_grid`. Contract in [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, an applicability write on real staging data (restored),
  and the local harness at 375/768/1024/1440 px.
- In production since 2 Dec (PR #874, `1b1b5bc`); ported to `develop` by a separate PR.

# Interest signals — #705 — 2026-12-02

- Issue #705 (v1, sub-issue of #688). Branch `hotfix/705-interest-signals-20261202` from `main`; PR to
  `main`, then port to `develop`.
- `interest-signals.js` sends GA4 `search` / `search_no_results` (trip finder, FAQ), `list_filter`,
  `select_content` (sections, programme days, FAQ answers, gallery), `share`, `add_to_wishlist` and
  `app_install`, after cookie consent and never for staff; nothing personal in search terms.
  Pilotage → Comportement des visiteurs lists searches without a result and the most opened content.
  Contract in [GA4-MARKETING.md](GA4-MARKETING.md#interest-signals-2026-12-02-705).

# Transport price grid — #865 — 2026-12-02

- Issue #865 (v1), asked by the owner in chat. Branch `hotfix/865-transport-price-pivot-20261202` from
  `main`; PR to `main`, then port to `develop`.
- Prestataires gets a « Tarifs transport » tab: a transporteur × destination × capacité grid (two
  dimensions in the table, the third in a list, chosen in a configuration menu) over the existing
  `capacityPrices`, with edition-style cell editing. Contract in
  [PRESTATAIRES.md](PRESTATAIRES.md#transport-price-grid--865--2026-12-02).
- Checked: PHPUnit on the host (PHP 8.3), full Jest, read path on real staging data, and a local harness
  with that data at 375/768/1024/1440 px (staging shows CRM Next, not this classic page).
- In production since 2 Dec (PR #868, `3c11096`); ported to `develop` by PR #869.

# Create a driver from an edition in the new CRM (v2) — #641 — 2026-12-02

- Branch `feature/641-crm-next-edition-driver-create-20261202` from `develop`. In a CRM Next transport link, the
  + next to « Chauffeur » opens the new contact wizard as « Créer un chauffeur » (Prestataire fixed, phone
  required). The existing `CreationService` creates the contact and links it as Chauffeur in one transaction;
  the driver is selected in the unsaved link. No PHP change. Contract in [PRESTATAIRES.md](PRESTATAIRES.md).
- On staging since 2 Dec (PR #866, `e616011`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-driver-create.md).

# CRM Next selection bar touch targets (v2) — 2026-12-02

- Follow-up of #640, asked by the owner in chat. Branch `fix/crm-next-selection-clear-target-20261202` (staging only).
- On phones and touch screens the selection bars' icon-only « Effacer la sélection » was 18 px wide and the report's
  close button 26 px high. `presentation.css` now gives every bar button and report button at least 44 × 44 px
  (editions, leads, contacts, destinations, evaluations, users). Desktop with a mouse keeps its density.

# Edition bulk actions in the new CRM (v2) — #640 — 2026-12-02

- Branch `feature/640-crm-next-edition-bulk-actions-20261202` from `develop`. The Editions selection bar gets the
  classic tools: publish or draft the team schedule, on/off sale and the team evaluation by WhatsApp, through the
  existing `triplan_editions_bulk` preview and signed writes (200 editions max), plus trash/restore. A lost answer
  can be resumed from the same preview. Guide: [CRM-NEXT-EDITION-BULK-ACTIONS.md](CRM-NEXT-EDITION-BULK-ACTIONS.md).
- On staging since 2 Dec (PR #860, `ab1e87b`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-bulk-actions.md).

# Edition WhatsApp group in the new CRM (v2) — #639 — 2026-12-02

- Branch `feature/639-crm-next-edition-whatsapp-group-20261202` from `develop`. The CRM Next edition record gets the
  classic panel's « Groupe WhatsApp » section through the same endpoints: link (dialog, with the replace/remove
  confirmation), organiser, sales owner, customer invitations, follow-up, per-traveler invite/confirm/absent/copy and
  the call journal. Team invitations stay manual in WhatsApp, as in production.
  Guide: [CRM-NEXT-EDITION-WHATSAPP.md](CRM-NEXT-EDITION-WHATSAPP.md).
- On staging since 2 Dec (PR #853, `b514c88`); verified read-only, see the
  [release note](releases/2026-12-02-crm-next-edition-whatsapp-group.md).

# Waiting-list follow-ups — #844, #845, #846 — 2026-12-02

- Issues #844, #845, #846 (v1), filed after #704. One branch `hotfix/844-846-waitlist-followups-20261202`
  from `main`, one commit per issue; PR to `main`, then port to `develop`.
- #844: CRM « Listes d’attente » rows can be marked « contacté » or removed (hidden, kept, undo offered).
- #845: a destination with no open date offers « Me prévenir quand une date ouvre » (edition 0), listed in
  the CRM as « Prochaine date ».
- #846: a stored sign-up sends GA4 `waitlist_signup` and Meta `WaitlistSignup` (+ server copy), after
  cookie consent only, nothing personal; not a GA4 key event, not a Meta Lead.

# CRM Next table layouts saved to the account — 2026-12-02

- Follow-up of #636, asked by the owner in chat. Branch `fix/crm-next-table-prefs-20261202` (v2, staging only).
- Before: CRM Next replaced the table preference transport with the tab's sessionStorage, so column choices,
  widths, sort, filters, pins, page size and zoom were lost with the tab. Posting them to `set_user_prefs` was not
  an option: it replaces the whole legacy `_admin_prefs` and would erase the classic CRM's layouts.
- Now: `CrmNextTablePreferences` stores them in `_crm_next_table_prefs_v1` through validated patches
  (`triplan_next_table_preferences`), and `TriplanNextConfig.prefs` loads them. Contract in
  [DESIGN-CRM.md](DESIGN-CRM.md).
- On staging since 2 Dec (PR #847, `a95774a`). Checked as `claude-staging-qa`: a page size saved in one tab
  opens in a fresh tab and beats an older tab's copy; only `_crm_next_table_prefs_v1` is written, `_admin_prefs`
  stays untouched.

# Field app « Terrain » foundation — #830 — 2026-12-02

- Epic #829 « Application terrain » (v2 — 2027, staging only) with sub-tasks #830–#837. Owner decisions
  (2 December 2026): web first inside the new CRM, offline mobile app later on the same API; check-in at
  departure only for now; expense categories Hébergement, Restauration, Transport, Pourboires, Activités,
  Autre; the web keeps unsent entries when the network drops.
- #830 branch `feature/830-field-app-foundation-20261202` from `develop`: `/CRM/terrain` page,
  `field-sync.js` outbox over the existing `triplan/v1` field API, « Terrain » menu link for
  accompagnateurs and administrators. Details in [field-module.md](field-module.md) and the
  [release note](releases/2026-12-02-field-app-foundation.md). Next: #831 check-ins.

# B2B and provider contacts in the new CRM — #636 — 2026-12-02

- Branch `feature/636-crm-next-contacts-list` (v2, staging only). `contacts-page.js` now serves the three
  segments (`crm-contacts?segment=…`): B2C keeps the computed client status (#518); B2B and providers keep the
  manual pipeline, as in production.
- Added for parity with the classic pages: Ville, Société, Réservations buckets and Dernière réservation
  filters, Email vérifié / Consentement marketing dropdown with counts, « Créer » with the segment preselected,
  per-segment navigation and titles. `CrmNext::contactSegment()` resolves record links without a segment.
- Fix shared with the classic pages on staging: the « Nouveau » filter now lists contacts without a status term,
  like its count. Guide: [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md).
- Table layouts were then kept only for the browser tab (all CRM Next collections); fixed the same day, see
  « CRM Next table layouts saved to the account » above.
- On staging since 2 Dec (PR #840, `a06f24f`); verified, see the
  [release note](releases/2026-12-02-crm-next-contacts-segments.md). Staging has no B2B contacts.

# Waiting list on full dates — #704 — 2026-12-02

- Issue #704 (v1). Branch `hotfix/704-waitlist-20261202` from `main`; PR to `main`, then port to `develop`
  (where the classic CRM page shows the new-CRM placeholder).
- « Me prévenir si une place se libère » under each sold-out date of a destination page: first name, WhatsApp
  phone, optional e-mail, people, explicit consent; stored by `EditionWaitlist` (one row per date and phone),
  no seat held, no lead, no automatic message. CRM: Gestion des leads → « Listes d’attente » (per destination
  and per date), access of the group-trip leads pipeline. Details in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#waiting-list-on-full-dates--2026-12-02-704).

# Campaign link builder — #698 — 2026-12-02

- Issue #698, moved from `v2 — 2027` to v1 by the owner (2 December 2026) so the team can use it in
  production now. Branch `hotfix/698-campaign-links-20261202` from `main`; PR to `main`, then port to
  `develop` (where the classic page shows the new-CRM placeholder).
- Pilotage → « Liens de campagne » (`/CRM/campaign-links`, marketing-dashboard access): page, source and
  medium from lists, free campaign, copy. `LeadChannel` keeps the new `social-media` medium unpaid even with a
  campaign. Conventions in [META-MARKETING.md](META-MARKETING.md#hand-made-campaign-links-698).

# Campaign funnel and returns — #699 — 2026-12-02

- Issue #699 (v1, sub-issue of #688). Branch `hotfix/699-campaign-returns-20261202` from production `main`;
  PR to `main`, then port to `develop`.
- Owner decisions (1 December 2026): current CRM now; a seat counts as paid when its advance is paid; the
  main indicator is the advertising cost per paid traveller.
- « Rentabilité des campagnes » block on Coûts & publicités: per campaign and channel, requests, paid
  travellers, ledger net received, cost per paid traveller, ROAS, request → paid rate, median delay to the
  first payment, plus GA4 visitors → consultations → « Réservez » clicks. `CampaignReturns`,
  `Ga4CampaignFunnel`; the cost per lead now shares `AdSpendStore::campaignsForLead()`. Definitions in
  [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#campaign-returns--699).

# WhatsApp group, loyalty coupon and shop order on the lead record (v2) — #632 — 2026-12-02

- Branch `feature/632-lead-whatsapp-coupon-order` from `develop`. The CRM Next lead record gets the classic
  panel's « Groupe WhatsApp » section, the « Fidélité » coupon section and the « Voir la commande » link, through
  the same endpoints. `LoyaltyAdmin::leadData` adds a structured `loyalty` key to `get_single_lead`; the
  classic HTML is rendered from it. Guide: [CRM-NEXT-LEAD-RECORD-EXTRAS.md](CRM-NEXT-LEAD-RECORD-EXTRAS.md).
- On staging since 2 Dec (PR #823); verified read-only on real data, see the
  [release note](releases/2026-12-02-crm-next-lead-record-extras.md).

# Writing to a client in the new CRM (v2) — #631 — 2026-12-02

- Branch `feature/631-lead-message-compose-20261202` from `develop`. WhatsApp (list cards and records) opens the
  `wa.me` conversation; the email button and « Nouveau message » open the mail app or send a prepared message
  through the existing record actions. Guide: [CRM-NEXT-WRITE-TO-CLIENT.md](CRM-NEXT-WRITE-TO-CLIENT.md).
- On staging since 2 Dec (PR #818); verified without sending, see the
  [release note](releases/2026-12-02-crm-next-write-to-client.md).

# Private YouVIP and Business trips, calendar type switches — #512 — 2026-12-01

- Issue #512, now v1 (owner wants it in production too). Staging branch `feature/512-business-trips-20261201`
  from `develop`; production branch `hotfix/512-private-trips-20261201` from `main` (classic interface),
  then port to `develop`.
- `PrivateTrips` replaces `YouVipTrips`: `edition_kind` `youvip`/`business`, `edition_business_lead`.
  Éditions: colour switch per type in the calendar options, type icon before the name in the calendar,
  « YouVIP - lieu » / « Business - lieu » and the « Tous / Voyages en groupe / YouVIP / Business » pipeline
  in the table. Business requests get « Voyage Business ». Guide: [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- Production (classic CRM): PR #816 from `main`, ported here. « Configuration du calendrier » colour switches,
  type icons, « Type de voyage » pipeline, private-trip card in the panel, « Voyage YouVIP » / « Voyage Business ».

# Unfinished booking forms kept in the CRM — #810 — 2026-12-01

- Issue #810 (v1, sub-issue of #688). Branch `hotfix/810-unfinished-forms-20261201` from production `main`;
  PR to `main`, then port to `develop`.
- Owner decisions: save once a valid e-mail or phone is typed; small notice; separate table kept for future
  targeting (no automatic deletion); no follow-up yet. CIN/passport never stored.
- `UnfinishedForms` + `unfinished-form-capture.js`; CRM page « Formulaires non terminés ». Contract in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# Actions on the selected leads in the new CRM (v2) — #630 — 2026-12-01

- Branch `feature/630-lead-bulk-actions-20261201` from `develop`. The Leads selection bar now offers the classic
  bar's status (with cancellation reason), payment, email, WhatsApp evaluation, trash/restore background job and
  Google Sheets recovery, through the same endpoints. Guide: [CRM-NEXT-BULK-ACTIONS.md](CRM-NEXT-BULK-ACTIONS.md).
- Staging checks stay read-only: these actions reach real customers (messages, payment email), Google Sheets and
  stock; writes are tested on the local preview fixtures.
- On staging since 1 Dec (PR #811); verified without confirming any action, see the
  [release note](releases/2026-12-01-crm-next-bulk-actions.md).

# Qualified leads to Meta (#701) and booking form analytics (#703) — 2026-12-01

- Issues #701 and #703 (v1). Branch `hotfix/701-703-qualified-lead-booking-steps-20261201` from production `main`;
  PR to `main`, then port to `develop`.
- #701: « confirmé » → one Meta `QualifiedLead` per lead (`QualifiedLeadDispatcher`, background, 90-day limit).
  The owner creates a custom conversion on it in Events Manager to optimise campaigns.
- #703: GA4 `booking_step`, `form_error`, `promo_code`, `add_payment_info`, `payment_failed`; « Formulaire de
  réservation » block on Comportement des visiteurs. Detail by field/result/reason waits for 6 GA4 custom
  dimensions (`flow`, `step`, `field`, `error_type`, `promo_result`, `failure_reason`).

# Meta server copy of the browser events — #799 — 2026-12-01

- Issue #799 (v1, sub-issue of #688). Branch `hotfix/799-meta-capi-browser-events-20261201` from production
  `main`; PR to `main`, then port to `develop`.
- `BrowserEventRelay` + `relayToServer()` in `meta-pixel.js`: ViewContent, AddToCart, InitiateCheckout and
  Contact also go through the Conversions API with the pixel's event id. Consent, staff, bot, rate and URL
  guards server-side. Contract: [META-MARKETING.md](META-MARKETING.md#server-copy-of-the-browser-events-799).
- Baseline 1 Dec 2026 (Meta Ads connector): 0 % server coverage for these four events; goal 75 %.

# « Taux de remplissage » on the three dashboards — #792 — 2026-12-01

- Issue #792 (v1). Branch `hotfix/792-departure-fill-rate-20261201` from production `main` (PR #793,
  human merge); ported to `develop` by `port/792-departure-fill-rate-develop-20261201`.
- New card after « Clients au départ » in Ventes, Marketing and Tableau de bord (legacy and CRM Next):
  confirmed and paid clients ÷ places of the editions departing in the period
  (`EditionPaidOccupancy`; YouVIP trips excluded on develop), tooltip « X clients confirmés payés /
  Y places ». Definition: [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#unified-performance-blocks--2026-11-18).

# Meta country from the phone (#692) and Google Consent Mode basic (#696) — 2026-12-01

- Issues #692 and #696 (v1). Branch `hotfix/692-696-meta-country-consent-mode-20261201` from production
  `main`; PR to `main`, then port to `develop`.
- #692: Meta Lead/Purchase `country` follows the phone dialling code (`MetaUserData::countryFromPhone()`);
  no phone or local number → `ma`, +1 or unlisted code → none. Moroccan region only for Moroccan customers.
- #696 (owner decision: basic): `cookie-consent.js` declares Google consent « granted » before gtag/GTM load
  and « denied » on a later refusal; privacy policy section 7 says so. Contract in
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# Business requests in the new CRM (v2) — #629 — 2026-12-01

- The list and the exchanges (same thread, inline images,
  earlier files) already worked; the record now has the « Demande » card, read-only earlier notes and
  « Commentaires internes ». Guide: « New CRM interface » in [BUSINESS-LEAD-COMMENTS.md](BUSINESS-LEAD-COMMENTS.md).
- On staging since 1 Dec (PR #806); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-business-leads.md).

# YouVIP requests in the new CRM (v2) — #628 — 2026-12-01

- The list already worked; the record shows « Détails du
  séjour » (destination, dates, pour, personnes editable as lead data; type and subject read only).
  Guide: « YouVIP request record » in [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- On staging since 1 Dec (PR #804); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-youvip-leads.md).

# Shop orders in the new CRM (v2) — #627 — 2026-12-01

- The list already worked; the record now shows the
  order lines and total (server-computed, `ProductOrderLines`), delivery place, « Voir le voyage » and
  the product statuses including « Livrés ». Guide: [CRM-NEXT-PRODUCT-LEADS.md](CRM-NEXT-PRODUCT-LEADS.md).
- On staging since 1 Dec (PR #800); lines and totals checked against the classic table on real
  orders, see the [release note](releases/2026-12-01-crm-next-product-leads.md).

# Activity leads in the new CRM (v2) — #626 — 2026-12-01

- The list already worked; the record's Réservation now
  edits the activity, date and option like the classic panel, saved through `save_lead` with server
  validation (`ActivityLeadBooking`). Guide: [CRM-NEXT-ACTIVITY-LEADS.md](CRM-NEXT-ACTIVITY-LEADS.md).
- On staging since 1 Dec (PR #796); verified without saving, see the
  [release note](releases/2026-12-01-crm-next-activity-leads.md).

# « Mes tâches » and the task bell in the new CRM (v2) — #624 — 2026-12-01

- CRM Next header: the task centre (administrators and
  commercials) and the task-notification bell over the existing endpoints, at production parity.
  Guide: « New CRM interface » in [CRM-TASK-CENTER.md](CRM-TASK-CENTER.md).
- On staging since 1 Dec (PR #786); verified read only, see the
  [release note](releases/2026-12-01-crm-next-task-center.md).

# « Comportement des visiteurs » dashboard — #782 — 2026-12-01

- Issue #782 (v1, sub-issue of #688). Branch `hotfix/782-visitor-behavior-dashboard-20261201` from
  production `main`; PR to `main`, then port to `develop` (CRM Next shows its placeholder there).
- New page Pilotage → Comportement des visiteurs: GA4 funnel, reading depth, exits by page type,
  contact clicks and top pages (Data API, read-only), Clarity's nightly 24-hour snapshot (Data
  Export API, 4 of 10 daily calls) and new-tab links to Clarity, GA4 and GTM. Definitions:
  [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md#visitor-behaviour--782).
- Clarity token « Triplan-CRM » created on 1 December and saved by the owner in Clés API; first read
  18:56 (332 sessions). Fields and units checked against Clarity's dashboard (times = average seconds
  per session); the browser/referrer/country lists were stored but not shown until the follow-up fix.

# Menu builder feedback (v2) — #660 — 2026-12-01

- Owner feedback in chat: canvas not scrollable, sub-menu chevron did nothing, settings should be
  inline under the header builder, targets should use the CRM select, icon search had a double
  focus frame, mobile should be edited in the phone preview. Branch
  `fix/660-menu-builder-feedback-20261201`; guide updated in [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md).

# Navigation follows saved menus (v2) — #623 — 2026-12-01

- v2, staging only. The header, the mobile dock and
  menu actions (Créer, Créer : type, Menu, Déconnexion) follow each role's saved menus with
  production's slot rules; sub-menus use the shared anchored menu. Guide:
  [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md#navigation-follows-the-saved-menus-623).
- On staging since 1 Dec (PRs #778, #779); verified with the administrator menu, see the
  [release note](releases/2026-12-01-crm-next-navigation.md).

# Live menu editor (v2) — #660 — 2026-12-01

- User decisions in chat: Menus page with a live canvas;
  wizard to add, dialog to edit; same three behaviours (production format); confirm access changes on
  save. Requested before #623. Guide: [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md).
- On staging since 1 Dec (PRs #771, #773); verified on a throwaway menu with no role, see the
  [release note](releases/2026-12-01-crm-next-menus.md). Next: #623 (navigation follows saved menus).

# YouVIP trips as private editions — #512 — 2026-12-01

- Branch `feature/512-youvip-trips-20261201` (v2, staging only), draft PR #760. Owner choices in chat:
  create from a YouVIP request or alone; free place with own start/end dates; managed in Éditions
  with a « YouVIP » label. Guide: [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md).
- Server: `YouVipTrips` (edition_kind/place/end_date/youvip_lead), never on sale, refused by group-trip
  bookings, hidden from REST/search/singular, excluded from group-trip stats and the field app API.
- On staging since 1 Dec (PRs #760, #763, #766); verified, see the
  [release note](releases/2026-12-01-youvip-trips.md). Shared-context PR milnoir/triplan-shared-context#19
  records the fields and asks the mobile app to acknowledge editions without a destination.

# « Installer Triplan » only in the account area, once — #751 — 2026-12-01

- Issue #751 (v1). Branch `hotfix/751-install-prompt-account-20261201` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- `InstallableApp::promptAllowed()` now allows the prompt only on signed-in account pages
  (`$GLOBALS['triplan_website_account_section']`, never cached); `install-prompt.js` drops the
  #737 page count and shows once per browser (`{ shown: true }` in localStorage). Contract in the
  « Installable site » section of [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).

# B2C contacts in the new CRM — #518 — 2026-12-01

- Branch `feature/518-contacts-b2c-20261201` (v2, staging only). Owner decisions in chat: loyal client
  = 2+ trips, revenue = booked value (`lead_CA`) of trips, computed status replaces the manual
  pipeline for B2C contacts in the new CRM.
- `ContactClientStats` computes bookings/trips/revenue/status on read; `get_contacts` and
  `get_contacts_pipeline_counts` take optional `client_stats=1`; `get_single_contact` adds `client_stats`.
  New page module `assets/crm-next/contacts-page.js`. Guide: [CRM-NEXT-CONTACTS.md](CRM-NEXT-CONTACTS.md).
- Staging data check (read-only): 6,404 prospects, 8,839 clients, 982 loyal clients; counts query ≈0.5 s.
- On staging since 1 Dec (PR #752, `7c4b63a`); verified, see the
  [release note](releases/2026-12-01-crm-next-contacts-b2c.md). Open points: stats sort/filter
  ≈1.7 s per page; 7 bookings with `lead_CA` above 50,000 MAD look like entry errors.

# Google Tag Manager behavior tracking — #719 — 2026-11-30

- In production since 2026-11-30 (PR #724; staging #720–#722). Container GTM-K3VLQBBN (« Triplan Travels »)
  saved in Clés API on production and staging; loads only after cookie consent, never for staff or CRM pages.
- GTM version 4 published: the 2 old tags (a GA4 Google tag that would double page views, an old click event)
  deleted; GA4 scroll_depth and page_leave plus Microsoft Clarity added, all blocked on staging.
- GA4 set up the same day: custom dimensions `page_type`, `exit_link`, metrics `seconds_visible`, `max_scroll`;
  enhanced « Scrolls » off. `percent_scrolled` is GA4's built-in « Pourcentage de défilement ».
- Clarity live the same day (#702): project « Triplan » `zlwwk5fkwk` in GTM version 5, masking
  « Balanced » plus the secret URL parameters. First heatmaps confirmed and #702 closed on 1 December.
  The Google tag G-E0BCCXR0Z4 also sends to Google Ads AW-16610059277.
  Guide: [GTM-BEHAVIOR-TRACKING.md](GTM-BEHAVIOR-TRACKING.md).
- Real-browser test on triplan.ma the same evening: consent gate, page view, scroll_depth, page_leave
  and Clarity confirmed. Bug found and fixed (PR #731 staging, #732 production): page_leave reported
  `max_scroll` 100 because the page was measured while loading.
- GA4 exploration « Triplan — Où les visiteurs quittent » saved 1 December (tabs « Sorties par page »:
  `page_leave` by page type and exit link; « Temps et défilement »: totals of the two custom metrics,
  divide by the event count for averages).

# Dashboard visitors: joined GA4 + CRM counter series — #711 — 2026-11-30

- Owner decision: GA4 stays the visitor source of truth. Since the cookie banner GA4 sees about
  one visitor in five, so the dashboard reads a joined series: stored GA4 daily visitors before
  2026-11-26, then the CRM counter × 0.905 (views × 0.915), summed daily for every period.
- PR #715 (hotfix to `main`) and port #716 (`develop`); the join is switched on in production by
  `Ga4Config::setNativeJoin()` after deploy. Staging keeps the GA4 dashboard switch off.
  Contract and rollback: [GA4-MARKETING.md](GA4-MARKETING.md#joined-visitor-series-after-the-cookie-banner-2026-11-30-711).

# Tracking audit and plan — #688 — 2026-11-30

- Parent issue #688 with sub-issues #689–#708 (board category Tracking, Pilotage, Leads or
  Catalogue & réservation). Plan, findings and issue map:
  [TRACKING-AUDIT-2026-11-30.md](TRACKING-AUDIT-2026-11-30.md). Docs only, no runtime change.
- Decided 30 November: no TikTok ads run, so all TikTok work is deferred to #708 (P3).
- Open decisions are tagged « À clarifier » on #696, #700, #701, #702, #706. Priorities set
  30 November (P1: #689, #690, #693, #694, #695).
- #689 baseline measured 30 November (audit doc section 8): about 20% of visitors accept
  cookies, so GA4-based dashboard visitors are understated about 5× since 27 November
  (bug #711, P1).
  Left: Meta Event Match Quality (owner's Facebook sign-in) and confirming Google Ads is unused.

# Leads importés incohérents et « Exclu des statistiques » — #545 — 2026-11-30

- Issue #545 (v1). Branch `hotfix/545-imported-lead-consistency-20261130` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- New page DRY / Recovery → Leads importés lists imported leads (`lead_old_website`) with missing or
  inconsistent dates/status; the office corrects the lead or excludes it from statistics with a reason
  (`LeadStatsExclusion`, reversible, traced by object history). Excluded leads leave dashboards and
  KPI reports, not lists, edition fill or the public counter. Contract:
  [IMPORTED-LEAD-CONSISTENCY.md](IMPORTED-LEAD-CONSISTENCY.md).
- Staging serves CRM Next without the DRY tools: the staging trial runs the service from WP-CLI.
# Claude Code cloud sessions setup — #594 — 2026-11-30

- PR #508 (branch `feature/cloud-sessions-setup-20261125`, first written 25 November), rebased
  on `develop` for #594. A SessionStart hook (`.claude/hooks/cloud-session-start.sh`, wired in
  `.claude/settings.json`) installs npm and Composer dependencies in cloud sessions only and
  reports where the shared context was found; local sessions skip it.
  [NEW-MACHINE.md](NEW-MACHINE.md) covers the one-time cloud setup and its limits.
- Not yet done by the user: linking GitHub as milnoir for cloud sessions and creating the
  cloud environment at claude.ai/code. The hook has not run in a real cloud session yet.
- Shared project files: the same change goes to `main` by its own PR. No runtime, deployment
  or workflow change.

# Historique des fiches no longer crashes — #669 — 2026-11-30

- Issue #669 (v1). Branch `hotfix/669-object-history-crash-20261130` from production `main`;
  PR to `main` for the human merge, then port to `develop`.
- `admin/pages/object-history.php` used `$current_page` before setting it. The router includes
  pages from a closure, so `CrmAccess::pagePermission()` received null and threw a TypeError for
  every visitor. The page now sets it first, like the 27 other pages; `CrmAccessTest` guards them all.

# Staging debug.log growth — 2026-11-30

- Found during #672. Staging `wp-config.php` had `WP_DEBUG`, `WP_DEBUG_LOG` and
  `WP_DEBUG_DISPLAY` on; ACF Pro 6.3.10 wrote 7 notices per request. With the user's approval,
  staging now matches production (all `false`; backup in `~/domains/private-backups/`), and both
  `wp-content/debug.log` files (13 GB staging, 26 GB production) were removed.
- No plugin code change: this repository triggers none of the messages. Details and the new log
  location: [TECHNICAL.md](TECHNICAL.md#server-debug-logging-2026-11-30). ACF Pro update is a follow-up.

# PHP 8.2 → 8.3 before end of security support — #672 — 2026-11-30

- Issue #672 (v1). Branch `fix/672-php-83-upgrade-20261130` from `develop`: `php-compat` CI job
  (PHP 8.3/8.4 lint + field suite), explicit CSV escape in `ContactsEmailStatusRun`, and
  [PHP-RUNTIME.md](PHP-RUNTIME.md) (audit, support dates, switch checklist).
- Production code on `main` was audited as compatible; no production deploy is required.
- Done 30 November: staging tested on 8.3 through a temporary `.htaccess` handler, then the
  whole Hostinger plan switched to PHP 8.3.37 with chat approval; the PHP options the switch
  reset were restored. Results and checklist: [PHP-RUNTIME.md](PHP-RUNTIME.md).
- The temporary staging `.htaccess` block was removed (file back to its original content) and
  CLI/WP-CLI report 8.3.37. Left: check the PHP error logs on 1 December, then close #672.

# « Prochains départs » : Complet seulement sans autre date — #602 — 2026-11-27

- Issue #602 (v1). Branch `fix/602-soldout-fallback-prod-20261127` from production `main`;
  PR to `main`, then port to `develop` (which has the sold-out cards since #593).
- `WeekendTrips::soonest_active_date()` prefers the soonest edition with remaining places and
  falls back to the soonest sold-out one; `cards()` re-sorts by displayed date when sold-out
  editions are included. Capacity, booking and payment rules unchanged.

# Production → staging catch-up — #574 — 2026-11-27

- Parent issue #574 (v1). A staging/production comparison on 2026-11-27 found five changes live only in
  production; each is ported to `develop` by its own `fix/<n>-port-…-develop-20261127` branch and PR:
  #589 « Confirmés et non payés » (PR #595), #592 evaluation question KPIs (PR #596, supersedes #485),
  #588 unified dashboards (PR #597), #590 late WhatsApp invitations (PR #599), #593 public content.
- #593: sold-out « COMPLET » cards, « Bon à savoir », hiking difficulty copy and the full-size About hero.
  « Bon à savoir » now uses the production `good_to_know` field everywhere; the staging-only
  `bon_a_savoir` field (no saved values) is retired. Card files match production after #601 (red « Complet » places pill, ported with #602).
- Each issue is closed once its port is verified on staging (the code is already in production).

# Shop « Bientôt disponible » — #559 — 2026-11-26

- Issue #559 (v1). Branch `hotfix/559-shop-coming-soon-20261126` from production `405f676`; ported to `develop` by
  `fix/port-559-shop-coming-soon-develop-20261126` (staging). PR #560 targets `main` for the human merge.
- New option `tp_commerce_shop_coming_soon` (default ON, seeded once so the page cache purges)
  pauses the public shop for everyone but shop managers: teaser on `/shop/`, 302 from product,
  category and checkout routes, 409 on buying endpoints. Trip upsells and lead promos untouched.
- Switch in CRM → Boutique → Paramètres. Contract in [native-commerce.md](native-commerce.md).

# Public cookie consent and install prompt — 26 November 2026

Issues: [#549](https://github.com/milnoir/triplan-crm/issues/549) cookie consent banner,
then [#550](https://github.com/milnoir/triplan-crm/issues/550) « installer comme application ».
Both shipped staging-first from `develop`, then to production on 2026-11-26 through the
cherry-picked hotfix PR #555 (merge 49b4f68); both issues are closed.
Staging deployment remains authorized. Production merges follow the per-session permission rule in AGENTS.md.

#549 (branch `feature/549-cookie-consent-20261126`): a bottom banner (« Refuser » /
« Accepter ») gates Google Analytics, the Meta pixel and the `_fbc` / `ttclid` cookies.
Triplan's first-party attribution, the visit beacon and server-side Lead/Purchase events
are deliberately unchanged. Details: the « Cookie consent gate » section of
[the booking workflow map](DESTINATION-BOOKING-WORKFLOW.md).

#549 is merged (PR #551) and verified on staging. Follow-up branch
`fix/549-cookie-details-popup-20261126`: « En savoir plus » and « Gérer mes cookies » open a
details popup in place instead of the privacy page / the bottom banner.

#550 (branch `feature/550-install-app-20261126`): web app manifest, a navigation-only
service worker and the « Installer Triplan » prompt, which waits for the cookie banner's
answer so the two never stack. Details: the « Installable site and service worker »
section of [the booking workflow map](DESTINATION-BOOKING-WORKFLOW.md).
