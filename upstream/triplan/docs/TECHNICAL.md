# Triplan CRM — technical guide

Current code map reconciled on 2026-09-28 against `0782bb8`.
Start with [CONTEXT.md](CONTEXT.md) and [AGENTS.md](../AGENTS.md).
Previous feature-by-feature notes are in the [archive](archive/context-2026-09-28/README.md)
and [dated release reports](releases/).

## Runtime and code map

Group-trip evaluations use permanent question IDs, configurable KPI inclusion and
optional non-applicable ratings. `Support/EvaluationForms` owns definitions and
validation; `Support/EvaluationKpi` reports columns by ID while preserving the
legacy score mapping. See [the reporting contract](EVALUATION-KPI.md) and
[2026-11-18 verification](releases/2026-11-18-evaluation-question-kpis.md).
On staging, CRM Next serves the « Formulaires d’évaluation » configuration page (#650): read through
`CrmNextEvaluationForms` (`triplan_next_evaluation_forms`), saved through the classic actions; see
[CRM-NEXT-EVALUATION-FORMS.md](CRM-NEXT-EVALUATION-FORMS.md).

Group-trip duration counts inclusive calendar days. End is edition-date midnight
plus duration; the departure clock affects start only. The normal reconciler
replaces old active end actions. See the [correction and scoped recovery](releases/2026-10-19-group-trip-end-boundary.md).

Payzone refund operations live in `includes/Paiment/PayzoneRefundService.php` and
`PayzoneApiClient.php`. The payment panel controller is `lead-panel-refund.js`.
The existing API Keys registry resolves refund credentials at request time. See
[refund operations](releases/2026-10-15-payzone-refunds.md) for configuration,
durable option keys, reconciliation, staging verification and recovery limits.

API Keys > Payzone > Remboursements includes **Tester la connexion**. The saved
configuration is checked by `PayzoneApiClient::testConnection()` through one signed
GET to `/api/v3/healthcheck`, without invoking refund/reconciliation services or
saving options. `ApiKeysAdmin::handleTestPayzone()` requires `manage_options`, API
Keys module access and its dedicated nonce. The controller is
`assets/js/admin/payzone-connection.js`; unsaved Payzone changes must be saved first.
See [connection-test verification](releases/2026-10-16-payzone-connection-test.md).
`ApiKeysAdmin::apply()` holds the API Keys save (validation, then writes); the classic form and the CRM Next page on
staging (#666, [CRM-NEXT-API-KEYS.md](CRM-NEXT-API-KEYS.md)) both call it.

This is a WordPress plugin, loaded by `triplan-crm.php`; it is not a standalone
PHP application. Composer maps `TriplanCRM\` to `includes/` and `Models\` to
`includes/Models/`. CI uses PHP 8.2 and Node 18, plus a PHP 8.3/8.4 compatibility
job; deployment also uses PHP 8.2. Server runtime version and upgrade checklist:
[PHP-RUNTIME.md](PHP-RUNTIME.md).
Check the workflow and lockfiles when changing dependency requirements.

| Path | Purpose |
|---|---|
| `triplan-crm.php` | Plugin bootstrap and module wiring |
| `includes/Models/`, `includes/Schema/` | Business objects and schema/ACF bridges |
| `includes/config/acf-fields/` | Code-defined ACF groups |
| `includes/Services/` | Business logic, including field money/events and notifications |
| `includes/Field/`, `includes/Field/Rest/` | Flag, settings, CPTs, scoped field REST API and packet builder |
| `includes/Mobile/` | Staff app sign-in and phone keys (#1634), leads (#1637), the salespeople’s day, departures and new leads (#1799), the CRM’s tasks and their alerts (#1810), gated by `tp_mobile_app_enabled`. `DeviceKeys` is the key of a phone, for both sides of the app |
| `includes/ClientApp/` | Customer side of the Triplan app: public read-only trips and activities (#1750), customer accounts (#1751), gated by `tp_client_app_enabled`; see [CLIENT-APP.md](CLIENT-APP.md) |
| `includes/Website/Account/Deletion/` | Deleting a customer account (#1751), for the app and the website, behind `tp_account_deletion_enabled` (default OFF). Decides, records and orders the steps; each module registers its own. `DeletionOffice` answers the CRM page « Suppressions de compte » (`CrmNextAccountDeletions`, `assets/crm-next/account-deletions*`); see [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md#what-exists-2026-12-29) |
| `includes/Commerce/` | Native catalog, pricing, stock, cart and checkout |
| `includes/Marketing/` | v2 marketing module: switch, emergency stop, send rights and weekly cap (`MarketingGate`); consent per channel and topic, suppression list, contact consent history, personal « Mes préférences » links and rules (`Consent/`); contact identity register, so an address finds its contact, with shared addresses reported (`Identity/`, #961); saved audiences (dynamic criteria or fixed lists, imported or frozen), their preview and the recipients a campaign reaches on each channel (`Audience/`, #963); whether an address's domain can receive mail (`EmailDomains`, #974); the WhatsApp Business account's templates read from Meta, kept and updated by the webhook, and created, changed or deleted from the CRM, simulated outside production (`WhatsApp/`, #966); the public page is `includes/Website/Marketing/PreferencesPage.php`; see [MARKETING.md](MARKETING.md) |
| `includes/Messaging/Email/` | Email delivery service for every `wp_mail()`: the site's server or Amazon SES (`EmailRouting`, which also adds the one-click unsubscribe headers of marketing emails, #974), and the SES delivery events received through SNS (`SesEventsWebhook`, table `wp_triplan_email_events` in `EmailEventStore`); see [MARKETING.md](MARKETING.md#email-delivery-service-971) |
| `includes/Messaging/Journal/` | Unified message journal (#962): every message sent or received, on every channel, with its status and events (`MessageStore`, tables `wp_triplan_messages` and `wp_triplan_message_events`), fed by the email log, SES events, the WhatsApp log, Meta's WhatsApp webhook and its Page webhook for Instagram and Messenger (`MessageJournal`, `includes/Integrations/Meta/`, #979), with a one-time takeover of the old logs (`MessageJournalBackfill`), read by the lead's and contact's « Messages » cards and a message's steps (AJAX `triplan_message_events`); see [MARKETING.md](MARKETING.md#message-journal-962) |
| `includes/CrmNext/` | CRM Next PHP core and generic modules (`CrmNext\`), shared with ERP Next; see [crm-next-core.md](crm-next-core.md#php-core-1048) and the [protocol](crm-next-protocol.md). Checked by `node scripts/check-crm-next-php.js` |
| `includes/CrmNextApp/` | Triplan's registrations on the CRM Next PHP core (`Registrations::boot()`, called right after the autoloader): roles, page and AJAX module map, record action kinds, record presence rules and classic presence assets, preference sections and table keys, ACF field groups, object history rules (record types, lead context, payment filter, restore policy, display) and classic history assets, rich editor image scopes and the private file directory, media library public images, task types, object catalogue, capacity workflow and job sources, menu pages and additions, role edition team colours and staff phones, staff reset email, WhatsApp phone verification and the personal calendar, and the CRM Next page and sign-in (`Shell`: staging gate, plugin folder, brand, titles, lead pipelines, finance, object history page, contact segments, field app, team.triplan.ma) |
| `admin/` | Internal CRM presentation and entry points |
| `public/website-pages/` | Public page wrappers |
| `includes/Shortcodes/Website/Containers/`, `includes/Website/Containers/` | Public components |
| `assets/css/`, `assets/js/` | Shared and page assets |
| `tests/phpunit/`, `tests/jest/` | PHP and JavaScript checks; see test configuration for discovery |
| `scripts/` | Maintenance and legacy Git/deployment helpers; inspect before running |

See [architecture.md](architecture.md) for module and storage boundaries.
ACF/postmeta remains central, alongside existing operational SQL tables for analytics,
logs, catalogs and history. Use [data-model.md](data-model.md) and [database.md](database.md)
rather than assuming a fixed table count or an application-wide no-SQL rule.

## Main behavior references

- Shared WYSIWYG fields, native TinyMCE adapters, scoped images and team mentions: [CRM-RICH-EDITOR.md](CRM-RICH-EDITOR.md).
- Users, role permission tree, profile verification and own calendar: [CRM-ACCESS.md](CRM-ACCESS.md);
  CRM Next's direct `/CRM/roles` page (#661) is in its [Direct « Rôles » page](CRM-ACCESS.md#direct--rôles--page-661-2026-12-15) section.
- Staff password changes/recovery: `includes/Services/CrmPassword.php`,
  `admin/pages/password.php`, `assets/js/admin/users/password.js`; native WordPress
  keys/session revocation with editable `team_password_reset` email content.

- CRM dashboard cohorts and KPI formulas: [DASHBOARD-METRICS.md](DASHBOARD-METRICS.md).
- Shared programme FAQ library (`/CRM/faq-library`, copies into destination `qna`):
  [PROGRAMME-FAQ-LIBRARY.md](PROGRAMME-FAQ-LIBRARY.md).
- Departure points of destinations (`/CRM/departure-points`: rename, merge, delete, undo):
  [DEPARTURE-POINTS.md](DEPARTURE-POINTS.md).
- Customer videos on programme pages and their library (`/CRM/video-library`):
  [PROGRAMME-CLIENT-VIDEOS.md](PROGRAMME-CLIENT-VIDEOS.md).
- Booking, lead families, capacity, payments and callbacks:
  [DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md).
- Payment methods and targets (`CrmFinanceConfig`, option `crm_finance_config`; classic page `admin/pages/finance.php`):
  the CRM Next page on staging (#662) is described in [CRM-NEXT-FINANCE.md](CRM-NEXT-FINANCE.md).
- Native commerce: [native-commerce.md](native-commerce.md). Public catalog/cart need
  the root flag, their respective rollout flags and completed migration readiness.
  Missing WooCommerce can activate registration fallback, not bypass those public gates.
- Ticket PDF with QR code (v2, #1280): [TICKETS.md](TICKETS.md) (`includes/Services/Tickets/`, dompdf and
  php-qrcode from Composer).
- Field capture: [field-module.md](field-module.md). Events are append-only and idempotent;
  corrections use annulment/void. Money is server-computed and edition access is scoped.
- APIs: [api.md](api.md). Preserve separate field REST, office REST and existing AJAX contracts.
- Newsletter/cold leads: `includes/Newsletter/` owns the private newsletter store and
  CRM list/export. Footer and Elementor share it; existing booking leads remain separate.
  See [the newsletter release report](releases/2026-09-28-newsletter-cold-leads.md). On staging, CRM Next
  shows the list through `CrmNextNewsletter` (`triplan_next_newsletter`); see
  [its release note](releases/2026-12-04-crm-next-newsletter.md).
- Mobile push notifications for new leads: `includes/Notifications/` (`LeadNotifier`, `NotificationApiHandler`,
  `NotificationMigration`); classic settings page `admin/pages/notification-settings.php`. The CRM Next page on staging
  (#659) is described in [CRM-NEXT-PUSH-SETTINGS.md](CRM-NEXT-PUSH-SETTINGS.md).
- « Options Triplan » (`/CRM/triplan-options`: WhatsApp group message, group-trip payment defaults, site variables,
  CGV, legal notices): the CRM Next page on staging (#663) posts the classic forms unchanged; see
  [CRM-NEXT-TRIPLAN-OPTIONS.md](CRM-NEXT-TRIPLAN-OPTIONS.md).
- Recurring work and communications: [SCHEDULED-JOBS.md](SCHEDULED-JOBS.md).
  Action Scheduler is bundled through Composer. WhatsApp already has log, lifecycle,
  reminder and webhook wiring; it is not merely a future integration.
- Lifecycles, built-in automations and custom workflows per lead type: [LIFECYCLE-WORKFLOW-MANAGER.md](LIFECYCLE-WORKFLOW-MANAGER.md).
  On staging, CRM Next shows the page through `CrmNextLifecycles` (`triplan_next_lifecycles`) and saves through the
  classic `triplan_journey`; see [CRM-NEXT-LIFECYCLES.md](CRM-NEXT-LIFECYCLES.md).
- WhatsApp Cloud API in Meta (numbers, apps, system users, webhook fields), where each key lives and how to renew a
  token: [WHATSAPP-CLOUD-API.md](WHATSAPP-CLOUD-API.md); helpers `scripts/whatsapp-token-check.sh` (read-only) and
  `scripts/staging-whatsapp-key.sh` (hidden prompt, until #666).
- Amazon SES and the email DNS (identities, records, staging limits): [EMAIL-DNS.md](EMAIL-DNS.md); the staging SMTP
  credentials are saved with `scripts/staging-email-key.sh` (hidden prompt).

## UI source of truth

Public hiking difficulty uses destination `niveau` terms in `AvailableDestinationRepository`,
`GroupTripsFilter` and `GroupTripsList`, with state/animation in `group-trips-filter.js/css`.
Selecting a level advances to dates; the optional step has no Continue button. The desktop difficulty
cell uses size containment to avoid hidden text increasing the search bar height.
The destination card is reused below highlights at <=1100px for `hike`-tagged destinations.
See [discovery contract](DESTINATION-BOOKING-WORKFLOW.md#hiking-difficulty-discovery-2026-11-02).

Moroccan holidays in the Editions/personal calendar: [EDITION-HOLIDAYS.md](EDITION-HOLIDAYS.md).
The day-cell overlay and calendar configuration use `editions/morocco-holidays.js` (CRM Next: core
`assets/crm-next/holidays.js` with the dataset `holidays/morocco.js`);
`set_user_prefs` accepts the dedicated `editionsWorkspaceShowHolidays` boolean.

The shared header creation menu and reusable popup wizard are documented in
[CRM-CREATION.md](CRM-CREATION.md). Object adapters reuse the current contact, lead,
edition and promotion models; catalog scaffolds start as drafts.

On the Editions page, `editions/workspace.js` owns FullCalendar data, filters and the
shared edition controller. `editions/toolbar.js` supplies icon-only controls, a
calendar/table segmented radiogroup and filter popover. The same toolbar DOM moves
into `[data-editions-calendar-header]` for desktop calendar view and returns to its
original header for table view or the mobile floating popover. Moving only when the
host changes preserves control state; filters close before moving. Mobile options
are a 56px vertical-ellipsis button at bottom left, opposite creation. Its disclosures reuse `createAdminDatatableColumnFilterControl` with static
multi-select options. `statusFilters`, `destinationFilter` and `accompagnateurFilter`
are arrays; legacy scalar preferences migrate during hydration. Values combine with
OR inside groups and AND across groups; `none` matches editions without an
accompagnateur or repérage guide. Empty statuses include all non-trash statuses;
Corbeille must be explicitly selected. The view radiogroup uses arrows/Home/End for immediate selection with focus retained
on the selected button; filter popovers reposition and close on breakpoint transitions.
The guide list now loads at page startup and refresh, independently of the editor.
Filters/view persist across breakpoints; retired payment-only/include-past preferences
are ignored. With no status filter all non-trash statuses are eligible. A table-only
departure interval uses the existing date-range endpoint/cache and inclusive date
bounds; past results open through the same record lookup. With no interval the table
defaults to upcoming/current editions; Terminées and Corbeille load historical records
through the existing past loader. Edition column metadata is non-filterable, and
`columnFilters: false` opts its local datatable out of restoring retired column
preferences. Other local tables retain their existing filtering behavior. Clearing
all filters also clears any old table column state.
`table-range-filters.js` and `date-range-presets.js` provide the existing CRM date picker.
Destination cards and drag editing stay desktop-only. `editions-mobile.css` loads in
the head after workspace CSS and provides shared controls plus phone adaptations.
The shared workspace returns focus to the selected edition, or the selected month
chip when it is no longer visible. Phone edition panels retain one scrolling surface.
The phone calendar uses FullCalendar `height: 100%` and expanded rows within the
remaining flex height; desktop restores `height: auto`. The phone stylesheet removes
the bottom gutter and inherited calendar minimum height. FullCalendar's internal
scroller keeps crowded months reachable on short screens. Phones retain FullCalendar's
overflow rules and schedule a layout refresh after event batches paint; asynchronous
events can introduce a scrollbar without triggering the outer pane's ResizeObserver.
Mobile event titles use the edition's destination `shortTitle`, falling back to the
destination catalog name (never the guide-prefixed edition title). The signature includes
the displayed title and refreshes after destination loading. `dayMaxEvents: 3` delegates
overlap and exclusive-end handling to FullCalendar; desktop uses `false`. `moreLinkClick`
passes the selected day's `allSegs` to the mobile controller's native day dialog, which
deduplicates edition IDs and opens records through the shared workspace callback.
Voir moins, Escape, month changes and the desktop breakpoint close that dialog. Its list
scrolls independently while the close control remains visible. Phone chips are 20px high
and stay on one line; desktop event titles and density remain separate.
`editions/mobile-calendar.js` adds the expanding month strip with year separators,
guarded phone touch swipes and the shared date/destination creation dialog. Fixed arrows
flank the scrolling strip and reuse the swipe transition; only the central strip
scrolls. Month pills are 30px high within 44px touch targets. Swipe transitions use
the Web Animations API for 200ms and remove their inert outgoing snapshot on completion,
interruption or desktop resize; reduced motion skips animation. FullCalendar `dateClick`
opens the permitted creation flow on either viewport with its ISO date. The plus starts blank.
The dialog uses the CRM's daterangepicker in single-date mode, with French labels and
keyboard day selection. Its container stays inside the modal and in normal flow to fit
narrow screens; only an explicit selection or day prefill enables destinations. The
page loads the existing Moment/daterangepicker dependencies after its jQuery include.
The module receives workspace callbacks;
the existing `create_edition` endpoint persists Hors vente with a zero initial capacity
and inherited pricing, then the shared panel opens the real record. Both viewports use
the same visible-range-first/upcoming-catalog loader and cache, without forced phone
refetches on each month change. Explicit refresh/mutation paths retain their refresh
behavior. `getMobileMonthCount` counts deduplicated non-trash records by departure
month and checks cached range/catalog coverage before reporting a number. The shared
strip refreshes badges after cache rebuilds; incomplete historical coverage yields an
ellipsis rather than a false zero. No new API or model contract is introduced.
See [shared editions toolbar](releases/2026-10-05-editions-toolbar.md).
See [mobile edition calendar](releases/2026-10-02-mobile-edition-calendar.md).
See [mobile navigation and creation](releases/2026-10-02-mobile-edition-controls.md).
See [mobile interaction polish](releases/2026-10-02-mobile-edition-polish.md).
See [compact month arrows](releases/2026-10-02-mobile-month-arrows.md).
See [full-height calendar and counts](releases/2026-10-02-mobile-calendar-fill-counts.md).

The Leads page mounts `assets/js/admin/leads/mobile-list.js` through the shared
DataTables chrome. Below 768px it renders the current paginated dataset as a list
and moves lead-panel scrolling to the whole record. Query and mutation contracts
remain shared with desktop; see [ADMIN-DATATABLES.md](ADMIN-DATATABLES.md).
The Leads head loads workspace/mobile CSS before body scripts; the PHP shell
already has the responsive class, compact toolbar placeholder and list skeleton.
On phones the chrome mounts pagination only and skips desktop column/menu setup.
Crossing 768px rebuilds the controls around the same dataset and preferences.
Touch swipes lock their initial direction; active drags defer polling redraws.
See [first-paint and swipe verification](releases/2026-09-28-mobile-lead-first-paint.md).

Public design uses the [V5 master](../design-system/triplan-public-website/MASTER.md)
and applicable page overrides. Runtime tokens live in
`assets/css/public/triplan-design-system.css`; component CSS is under
`assets/css/public/website/containers/`. Shared final refinements in
`assets/css/public/website/triplan-public-refined.css` load after public style isolation.
Preserve approved DOM/shortcode contracts unless behavior requires a markup change.

Internal CRM follows [DESIGN-CRM.md](DESIGN-CRM.md): `crm-theme.css`,
`crm-isolation.css` and `crm-refined.css`. The `crm-ui.css` design study is historical,
not the loaded runtime theme. Do not apply public typography indiscriminately to the CRM.

## SEO sharing images

Configuration → SEO → Pages & produits uses the native WordPress media library
for the shared page/object editor's image. The page opts into the CRM WordPress
head/footer hooks and calls `wp_enqueue_media()` before rendering the header.
Selection previews the full attachment URL; replacement/removal applies only when
Enregistrer succeeds. Cancel retains saved settings, and removal restores the
existing page/object fallback. Existing URL values remain valid without migration.
The SEO AJAX contract and Open Graph/X metadata renderer are unchanged.

`assets/css/admin/crm-media-library.css` contains the existing native media/Premio
Folders isolation shared by DestinationEditorPage and SEO. It loads after the CRM
head in both editors; the destination picker behavior is unchanged.
See [picker validation and rollout](releases/2026-10-07-seo-media-library.md).
The CRM Next page on staging (#665) is described in [CRM-NEXT-SEO.md](CRM-NEXT-SEO.md).

## Evaluation response-rate performance

`LeadAnalyticsStore::salesEvaluationRateCounts` batches published edition dates,
eligible evaluation/lead relations and group-trip past-trip traveler quantities.
Both the range KPI and twelve-month chart use it. No per-edition SQL remains in this
path. Date maps and distinct IDs preserve existing cohort and duplicate handling;
see [metric contract](DASHBOARD-METRICS.md). The chart script has explicit loading,
empty, error, retry and timeout states; Chart.js still boots after DOMContentLoaded.

## Validation

Overview, Marketing and Sales render `admin/views/partials/dashboard-performance.php`.
`marketing-cpl-block.js` owns the shared picker and current-period request coordination.
Overview/Marketing combine acquisition, paid-lead performance and spend in three rows;
Sales shows received/paid/departure counts plus departure-based procedure CSAT.
`dashboard_performance` uses `LeadAnalyticsStore::getPerformanceTotals`, the existing
lead date resolver and effective-payment predicate. `dashboard_cpl` retains traffic,
spend and unit-cost contracts; `dashboard_sales_nps` retains the procedure CSAT contract.
No stored fields or mobile REST payloads change. See [metric scope](DASHBOARD-METRICS.md).

`sales-kpis-block.js` still serves Overview's independent evaluation response-rate KPI
and legacy single-card consumers. Existing IDs preserve saved date ranges;
`dashboard-canvas.js` migrates retired block IDs without resetting unrelated preferences.
Container queries in `dashboard-canvas.css` handle viewport and manual card widths.

Install from lockfiles when dependencies are absent: `composer install` and `npm ci`.
Run checks appropriate to the affected behavior:

```sh
vendor/bin/phpunit --testsuite field
vendor/bin/phpunit --testsuite legacy
npm test -- --runInBand
git diff --check
```

On Windows use the available PHP executable with `vendor/bin/phpunit` if needed.
The PHP unit harness uses WordPress/ACF stubs (`tests/phpunit/bootstrap.php`), not a
live WordPress database. Report missing tools or failed checks rather than claiming a pass.
`scripts/server-test.sh` (the routine run since 2026-12-04, on the Hostinger host) and the
weekly GitHub Actions workflow run a PHP 8.3 lint and all three suites (the weekly run adds
PHP 8.4 compatibility). The lint, field suite and Jest are strict; the legacy
step is non-blocking (`continue-on-error`) with an allowance currently set to 44
failures, and is marked failed and annotated when that allowance is exceeded.
Triggers are listed in [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md). A green overall run does not establish zero legacy failures.
Jest's shell block enables `pipefail` so the logging pipeline cannot mask a failing
test command, and creates `tests/coverage` before writing JSON. See the
[2026-10-09 failure-reporting correction](releases/2026-10-09-jest-failure-reporting.md).
Deployments (`scripts/deploy.sh`) do not run the tests; run `scripts/server-test.sh` on a
PR's head commit before merging it.

CRM Next changes that must not alter behavior or appearance (the shared-core split, #1017)
are also checked locally against the golden reference:
`python tests/browser/crm-next-golden/capture.py --baseline origin/develop` records every
page and key record state from the synthetic preview on the base and on the change, and
fails on any DOM, computed-style or pixel difference. It needs Python with Pillow and a
local Chrome or Edge, and takes about ten minutes (two recordings); see
[its README](../tests/browser/crm-next-golden/README.md).
The core boundary itself (core files, generic modules, Triplan files, hooks and the host registry) is
described in [crm-next-core.md](crm-next-core.md); `build-crm-next.py --check` and
`tests/jest/crm-next-core.test.js` fail when a core or module file reaches Triplan code.
The CRM Next PHP tests are also the suite `crm-next` (`vendor/bin/phpunit --testsuite crm-next`, part of
`field`) on the generic bootstrap `tests/phpunit/crm-next-bootstrap.php`, which Triplan's bootstrap requires.
The local preview is generic (`scripts/preview-crm-next.py [--bundle DIR] [--app FILE|none]`); Triplan's
pages, fixtures and actions are its application module `scripts/crm_next_application.py`. Another CRM Next
application runs the checks, tests and preview listed in `tests/crm-next-portable.json`;
`python scripts/crm-next-portable-tree.py` runs them on a tree without Triplan files
([crm-next-core.md, Portable tooling](crm-next-core.md#portable-tooling)).
CRM Next text goes through `CrmNextI18n.t()` with French as the source language (#1047); Triplan offers
French only, and `tests/jest/crm-next-i18n.test.js` checks the English dictionaries of the core and modules
([crm-next-core.md, Interface language](crm-next-core.md#interface-language)).

The [2026-10-09 baseline repair](releases/2026-10-09-regression-baseline.md) aligns
older static assertions with managed About content, the shared logo marquee,
fourteen Business columns and receipt-based Purchase dispatch. Hold-expiry email
fixtures must describe an expired unpaid hold with the correct cycle; do not
disable the delivery guard to test recipient resolution.

Timezone fixtures must not depend on the runtime's tzdata release. Morocco returned
to permanent UTC+0 on 2026-09-20 (IANA tzdata 2026c); Node/ICU builds with older
tzdata still apply UTC+1 after that date. A test that needs a non-zero
`Africa/Casablanca` offset uses an instant every release agrees on, such as June 2026.

Money changes additionally require staging verification using real ACF edition/lead
data before merge. Field/API work needs relevant REST or WP-CLI smoke evidence,
including access scoping. UI changes need the viewport and interaction checks in AGENTS.
Documentation-only work needs accurate links, consistency and whitespace checks;
it does not require unrelated runtime tests or deployment.

## Local and remote operations

Read [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) before Git/deployment work.
Use available platform tools; old PuTTY/Windows command examples are not universal
requirements. Do not pull `develop` into a feature checkout merely to run or upload files.
Keep credentials and local tool configuration out of tracked documentation.
Project skills under `.agents/skills/` travel with their Git revision; see
[SKILLS.md](SKILLS.md) for the catalog and validation commands. Personal skills, local
`.codex` configuration and secrets do not automatically travel with a clone.
Remote environment provisioning is a separate future task.

### Server debug logging (2026-11-30)

- Staging and production `wp-config.php` both set `WP_DEBUG`, `WP_DEBUG_LOG` and
  `WP_DEBUG_DISPLAY` to `false` (production since 2026-07-27, staging since 2026-11-30).
  These files are on the server, not in this repository.
- PHP errors and the plugin's `error_log()` calls go to Hostinger's per-site logs, which
  Hostinger rotates: `~/.logs/error_log_triplan_ma` and `~/.logs/error_log_staging_triplan_ma`.
- Reason: the installed ACF Pro 6.3.10 (`advanced-custom-fields-pro-main`, WordPress updates
  blocked by `Update URI: false`) writes 7 lines per request: 6 dynamic-property deprecations
  and an early `acf` textdomain notice from `ACF::initialize()`. `wp-content/debug.log` reached
  13 GB on staging and 26 GB on production. Both files were removed on 2026-11-30. A 50 MB tail of
  the production log (27 Jul 2026) is kept in `~/domains/private-backups/`. ACF fixed these
  messages in 6.4.0 (translations) and 6.5.0 (dynamic properties).
- To debug temporarily, set `WP_DEBUG_LOG` to a file path outside `public_html`, then set it
  back to `false`. Do not leave `wp-content/debug.log` growing.

## Web access to the plugin folder

Production and staging serve the plugin from `wp-content/plugins/Triplan-CRM/` inside the
web root, and the production FTP deploy uploads the whole repository there. Since
2026-12-03 the plugin's root [`.htaccess`](../.htaccess) lets the web reach only:

- static files under `assets/` with a web extension: CSS, JS, `.map`, images (`png`,
  `jpg`/`jpeg`, `gif`, `svg`, `webp`, `avif`, `ico`), fonts (`woff`, `woff2`, `ttf`, `otf`,
  `eot`) and `mp4`/`webm`. The CRM Next bundle lives there too;
- five PHP entry points: `includes/Paiment/launch_paywall.php` (booking payment form),
  `includes/Paiment/callback.php` (Payzone server callback), `includes/public/logout.php`
  (logout link of the site's Elementor menus) and `includes/Functions/leads-loop.php` /
  `editions-loop.php` (old cron adapters, CLI or `X-Triplan-Cron-Token` only).

Every other URL answers 403: docs, tests, scripts (including the WP-CLI scripts, which
would otherwise run when requested), `vendor/`, config, notes, data and metadata files
(`.json`, `.md`, `.txt`, `.html`, `.scss` even under `assets/`), the FTP sync state file,
leftover files on the servers and every other PHP file. WordPress, WP-CLI and Hostinger cron
read files from disk and are not affected. The CDN does not cache these answers
(`x-hcdn-cache-status: DYNAMIC`), so a rule change applies at once.

- A file a browser, a provider or a menu must reach goes under `assets/` with a listed
  extension. A new PHP entry point needs its exact path in the `.htaccess` rule; prefer a
  REST route or `admin-ajax.php`. Moving or renaming an entry point breaks it unless the
  rule changes in the same commit.
- The scripts under `scripts/wp-cli/` also refuse the web themselves: their first statement answers
  403 unless `PHP_SAPI` is `cli` (`wp eval-file` or `php`), or stops unless `WP_CLI` is defined.
  A new script there starts with the same guard.
- `scripts/deploy.sh` ships a fixed list of paths to both environments, the root `.htaccess`
  included. It deletes only files Git deleted since the deployed revision, so check the server
  after removing a rule.
- Check: `curl -s -o /dev/null -w '%{http_code}' https://triplan.ma/wp-content/plugins/Triplan-CRM/AGENTS.md`
  prints `403`, while the homepage, a destination page and the CRM load without a 403
  in the browser's network panel.

## Office records are not pages of the site (#1862)

Since 2026-12-27 `includes/Schema/PrivateRecords.php` closes the office types to visitors: `contact`, `lead`,
`evaluation`, `code_promo`, `prestataire`, `shop_feedback`, `email_template`, and the nine taxonomies used only by them
(`lead_status`, `item_type`…). Before, WordPress published them by itself: anyone could list them and read their titles, so
customers' names, in `wp/v2`, oEmbed, the site search and single pages. Public types are `destination`, `edition` (with its
own rule for private trips, [PRIVATE-TRIPS.md](PRIVATE-TRIPS.md)), `activite`, `product`, `post` and `page`.

- **Where the rule applies:** the filters `register_post_type_args` and `register_taxonomy_args`, priority 100. ACF registers
  these types on the servers with its own settings, so changing `AcfDataModel` alone has no effect there.
- **What still works:** wp-admin, the CRM, and any query that names the type. `get_posts()` with `post_type => 'any'` no
  longer returns them, `get_permalink()` gives no usable page, and `'lead_status' => 'x'` as a direct query argument is
  ignored: use `tax_query`.
- **A new type:** `PrivateRecordsTest` fails until it is declared public there or closed in `PrivateRecords`.
- **Address rules:** `TRIPLAN_WEBSITE_REWRITE_VERSION` changes with this rule, so the old addresses leave WordPress at the
  first request after a deployment.
- **Check:** `curl -s -o /dev/null -w '%{http_code}' 'https://triplan.ma/wp-json/wp/v2/lead?per_page=1&_fields=id'` prints
  `404`.

## Private files (#1862)

Documents about a customer or a supplier never go to the uploads folder, which anyone can open. They go to
`TRIPLAN_PRIVATE_MEDIA_DIR` (a constant of each server, outside the site) through `PrestataireFiles::storage()`, which
refuses a missing folder or one inside the site. Users: supplier documents (`PrestataireFiles`), transfer receipts
(`TransferReceipt`, prefix `receipt-`), comment files and private editor images. Each opens them by its own guarded
address. A backup of the uploads folder does not contain these files.

## Private `error_log` (site root `.htaccess`)

Since 2026-12-25 (#1767) the root `.htaccess` of staging and production (the WordPress folder, not
this repository's) starts with a block `# BEGIN Triplan private logs (#1767)` … `# END Triplan
private logs (#1767)`. Its one rule, `RewriteRule (^|/)error_log - [F]`, answers 403 for
`error_log` and any name that starts with it. Before, anyone could read that file.

- **Who writes the file:** command-line PHP only. Its `error_log` setting is a relative path, so
  WP-CLI and the cron entries (`cd <site folder> && wp …`) log into the folder they start from.
  Website errors go to the private `~/.logs` ([PHP-RUNTIME.md](PHP-RUNTIME.md)). The file can come
  back after it is removed; the rule is what keeps it private.
- **Same folders, other addresses:** `team.triplan.ma` and `business.triplan.ma` serve the
  production folder, and `triplan.ma/staging/` serves the staging folder. Check them too.
- **Placement:** above every managed block. LiteSpeed Cache, WordPress,
  `ops/repair-wordpress-rewrites.sh` and `scripts/deploy.sh` leave it alone. A site rebuilt with a
  new `.htaccess` needs the block again.
- **Undo:** the file before the change is kept beside it as `.htaccess.bak-1767-20261225`.
- **Check:** `curl -s -o /dev/null -w '%{http_code}' https://triplan.ma/error_log` prints `403`.

## www.triplan.ma redirect (site root `.htaccess`)

Since 2026-12-16 (#1428) the production site's root `.htaccess` (the WordPress folder, not this
repository's) has, near the top, a block `# BEGIN Triplan www redirect (#1428)` … `# END Triplan www
redirect (#1428)`. It answers 301 from `www.triplan.ma` to `https://triplan.ma`, keeping the
path and the query string (UTMs, `fbclid`). Before, www served the whole site:
- its booking form posted to `triplan.ma`, which refuses a www origin, so the visitor got an error;
- its attribution cookies stayed on www, so the lead lost its source.

`scripts/deploy.sh` never touches that file. LiteSpeed Cache and WordPress rewrite only their own
marked blocks, so the redirect stays above them. It runs before the page cache: no purge is needed after
a change. The file before the change is kept beside it as `.htaccess.bak-1428-20261216`.
Check: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' https://www.triplan.ma/` prints
`301 https://triplan.ma/`.

## Mobile lead filters and floating feedback (2026-09-28)

`leads/mobile-list.js` renders applied column/legacy/search filters with the desktop
filter-row component. Individual removal applies immediately; both the toolbar ×
and “Tout effacer” clear column filters, legacy criteria, search and pipeline,
persist preferences and reset pagination. “Tout effacer” also closes the dialog.
The shared datatable loading hook creates six mobile row skeletons even before
the list mounts; quiet presence/background reloads retain the current rows.

Mobile cancellation prompts for the pipeline's configured reason. The list bridge
adds `require_cancelation_reason=1` and `cancelation_reason` to the existing
`change_lead_status` office AJAX action. `Support/Pipelines/LeadListStatusService`
rejects empty/unconfigured reasons and verifies reason storage before changing
status, with current-user history. Existing legacy callers retain their contract.
Canceled rows display escaped `cancelation_reason` below the status.

`TriplanAlerts.notify(scope, options)`, `getViewport(scope)` and `getTaskHost()`
reuse the existing lifecycle in `alerts.js`. Shared notices, communication progress,
trash/restore jobs and Sheets recovery reports float in `.crm-toast-viewport`
with a 92% opaque surface. Native-dialog notices move into that dialog's top
layer and return to the body on close. Dismissal remains presentation-only;
durable task elements remain connected for polling. Existing five-second timers,
hover/focus pause, focus restoration and reduced-motion behavior remain in use.

### Marketing KPI totals (2026-10-07)

Acquisition and CPL share `LeadAnalyticsStore::getReceivedLeadCounts()` for live,
published group-trip records, with inclusive local creation dates and no pipeline
status restriction. The departure KPI calls the lead table’s existing filter through
`Lead::count_group_trip_departures_in_range()`; it counts IDs without hydrating rows.
Marketing and overview preserve block IDs/preferences and apply the same KPI order.
See [the metric contract](DASHBOARD-METRICS.md) and the focused
`MarketingCplLeadCountTest`, `LeadRangeFiltersTest`, and `marketing-kpi-requests.test.js`.

### Mobile lead date picker (2026-10-07)

`leads/mobile-list.js` uses `table-range-filters.js` for reservation/departure dates,
passing the DataTable context for departure highlights. Date selection edits only
the dialog draft. `Lead::parse_column_filter_payload()` accepts legacy bounds-only
ranges; reservation queries preserve explicit open bounds. Existing AJAX request
keys, saved preference keys, date sources and pagination behavior are retained.
See [the table UI contract](ADMIN-DATATABLES.md) and `LeadRangeFiltersTest`,
`leads-mobile-list.test.js`, `table-range-filters.test.js` for regression coverage.

`Lead::build_table_items()` builds the rows of every lead list. Something a row needs from another record goes
through `Support/LeadListReads`, which reads it for the whole page at once (#2006); a query inside
`build_table_item()` runs once per row, up to 100 times. `LeadListReadsTest` compares both ways.


### Marketing clients and USD acquisition cost (updated 2026-10-26)

`AdSpendExchangeRate` owns dated actual MAD-per-USD settings. `AdSpendStore` converts
at reporting time by advertising day; the earliest saved rate is also the baseline
for all earlier spending. Same-day initial edits retain `initial_rate` for earlier
dates. The merged Marketing card uses one saved Acquisition range for all nine KPIs.
Raw imports are immutable with respect to
FX. Mixed-currency totals are nullable and include separate `spend_by_currency`.
Clients use `getReceivedLeadCounts(..., false, true)` with the leads-table effective
paid helper. Office AJAX `dashboard_ad_rate_get/save` exposes role/nonce-protected
settings and optimistic conflict handling. N-1 money charts reuse converted daily
rows. See [metric contract](DASHBOARD-METRICS.md), `MarketingCplLeadCountTest` and
`marketing-costs.test.js`; real staging money evidence is in the release note.

### Campaign returns (#699)

`CampaignReturns` (AJAX `dashboard_marketing_returns`) reports, per spend campaign and per
channel, requests, paid travellers, ledger net received, cost per paid traveller, ROAS,
request → paid rate and median delay to first payment (hours under 48 h, then days). `Ga4CampaignFunnel` adds the website
steps from GA4. Campaign grouping and lead matching are shared with `getCpl()` through
`AdSpendStore::campaignSpend()` and `campaignsForLead()`. The block lives on
`admin/pages/dashboard-marketing-costs.php` (`campaign-returns-block.js`); CRM Next shows the whole page with the
same actions ([costs page](CRM-NEXT-DASHBOARDS.md#costs-page-651), v2 staging). Definitions:
[metric contract](DASHBOARD-METRICS.md#campaign-returns--699); tests `CampaignReturnsTest`,
`campaign-returns-block.test.js`.

### First contact to booking (#1588)

`FirstContactDelay` (AJAX `dashboard_marketing_first_contact`) counts the bookings of a period by time since the client's
first contact, for the Dashboard Marketing block `mkt_first_contact` (`first-contact-delay-block.js`). Definitions:
[metric contract](DASHBOARD-METRICS.md#first-contact-to-booking--1588); tests `FirstContactDelayTest`,
`first-contact-delay-block.test.js`.

### Campaign link builder (#698)

`/CRM/campaign-links` (« Liens de campagne », Pilotage) builds a tracked link to a public page:
`admin/pages/campaign-links.php` renders the lists from `Analytics/CampaignLinks.php` (sources,
mediums, `SeoRepository::staticPages()` without noindex pages, published destinations and
activities); `campaign-links.js` builds and copies the link in the browser. Nothing is saved.
Access is the marketing dashboard's (`CrmAccess::pagePermission` alias), and `CrmMenus` adds the
item after the marketing dashboards in saved menus. Conventions:
[META-MARKETING](META-MARKETING.md#hand-made-campaign-links-698); tests `CampaignLinksTest`,
`LeadChannelTest`, `CrmMenusTest`, `campaign-links.test.js`.

### Waiting list on full dates (#704)

`Website/Booking/EditionWaitlist.php` owns the « Me prévenir » registrations: table
`wp_triplan_edition_waitlist` (one row per edition and phone), public AJAX
`triplan_edition_waitlist` (booking nonce, honeypot, bot check, 10 per IP per 10 minutes) and the
CRM overview. `DestinationPage::render_booking_dates()` adds the button under each sold-out date and
`render_waitlist_dialog()` the single dialog (V5 parts, shared `PhoneField` country picker posting
`country_code`), driven by
`assets/js/public/website/containers/edition-waitlist.js`. CRM page `/CRM/waitlist`
(`admin/pages/waitlist.php`, « Listes d’attente »): access aliased to the group-trip leads pipeline,
added after it in saved menus by `CrmMenus`. Row follow-up (#844, schema 1.1.0): admin-post
`triplan_waitlist_update` (contacted, uncontacted, remove, restore; per-row nonce) through
`EditionWaitlist::update()`; `rows()` leaves removed registrations out. No open date (#845, schema
1.2.0): edition 0 per published destination, unique key `registration` (destination, edition, phone);
`render_booking_card()` swaps the CTA for the dialog opener. Tracking (#846): `edition-waitlist.js`
sends GA4 `waitlist_signup` and Meta `WaitlistSignup` (relayed by `BrowserEventRelay`) only when the
AJAX answer says `stored`. Behavior:
[DESTINATION-BOOKING-WORKFLOW](DESTINATION-BOOKING-WORKFLOW.md#waiting-list-on-full-dates--2026-12-02-704);
tests `EditionWaitlistTest`, `CrmMenusTest`, `edition-waitlist.test.js`.

### Customer favourites in the CRM (#913)

`Website/Account/CustomerAccount.php` (#1751) holds what an account reads and saves (profile, bookings, points, coupons, favourites)
and `Website/Auth/CustomerSignUp.php` opens an account with an email and a password. The site's pages and handlers call them and keep
the HTML, nonces, cookies, redirects and the payment link; the app's routes call the same two.

`Website/Account/CustomerWishlists.php` reads the destination favourites (`triplan_wishlist`) of
every account with its contact and trip leads (`overview()`, three SQL reads), and owns the removal
requests (user meta `triplan_wishlist_requests`): `ask()`, `cancel()`, `answer()`, the CRM admin-post
`triplan_wishlist_request`, the `current_trip` automation on `set_object_terms` and the
`updated_user_meta` hook that closes a request when the favourite is removed. CRM page
`/CRM/wishlists` (`admin/pages/wishlists.php`, « Favoris clients », styles `waitlist.css` +
`wishlists.css`): access aliased to the group-trip leads pipeline, added after « Listes d’attente »
by `CrmMenus`. Customer side: `AccountPage::renderWishlistRequests()` and admin-post
`triplan_answer_wishlist_request`. Contract: [CUSTOMER-WISHLISTS](CUSTOMER-WISHLISTS.md); tests
`CustomerWishlistsTest`, `CrmMenusTest`.

### Meta historical campaign import (2026-10-26)

`MetaAdsCredentials` owns named keys and primary selection. `MetaCampaignLoader`
provides protected AJAX and a resumable Action Scheduler worker. `MetaAdsClient`
validates Graph responses; `MetaSpendWriter` shares account/campaign/day identity
and transactions with normal sync. Schema 1.2.0 adds nullable unique identity
metadata, preserving old rows. See [Meta contract](META-MARKETING.md).
`MetaAdNames` (2026-12-14, #1226) names the Meta campaign, ad set and ad ids shown in the lead
panel's metadata (`LeadPanelData::build`); tests `MetaAdNamesTest`, `LeadPanelDataTest`.
On staging, the GA4 loader and the Meta campaign loader open in CRM Next over their unchanged actions (#666 part 2,
[CRM-NEXT-ANALYTICS-LOADERS.md](CRM-NEXT-ANALYTICS-LOADERS.md)); the shell gives each action's nonce on its page only.
On staging, « Sources explicites » and « Migrations & corrections techniques » open in CRM Next over the unchanged
`data_recovery_*` handlers (#635, #668 part, [CRM-NEXT-DATA-RECOVERY.md](CRM-NEXT-DATA-RECOVERY.md)).
« Historique des fiches » opens there too over the unchanged `triplan_object_history` action (#668,
[CRM-NEXT-OBJECT-HISTORY.md](CRM-NEXT-OBJECT-HISTORY.md)); the shell adds `objectHistory` (record types, capture flag)
on that page only.
« Docs » opens there too: `CrmNextDocs` (`triplan_next_docs`) renders the `DocsRegistry` guides' classic partials behind
their own `docs.<slug>` rights (#668 part, [CRM-NEXT-DOCS.md](CRM-NEXT-DOCS.md)).
The tracking simulator opens there too over the unchanged `tracking_diagnostics` and `tracking_simulate` actions (#667,
[CRM-NEXT-TRACKING-SIMULATOR.md](CRM-NEXT-TRACKING-SIMULATOR.md)).
« Tâches planifiées » opens there too: the read-only `triplan_next_cron_audit` (`CrmNextCronAudit`) projects
`ScheduledJobsAudit::snapshot()`, and runs go through the unchanged `run_scheduled_action_now` (#668,
[CRM-NEXT-CRON-AUDIT.md](CRM-NEXT-CRON-AUDIT.md)).
« RH › Employés » (#1368, CRM Next only) lists the staff and opens each private employee file through
`triplan_next_employees` (`CrmNextEmployees`); `includes/Hr/` holds the right (`HrAccess`: page `rh.employees` plus
action `hr.files`), the file (`EmployeeFiles`, user meta `tp_hr_file`, `pay()` for the pay tasks) and the documents
(`EmployeeDocuments`, private directory, download `triplan_hr_document`); test `EmployeeFilesTest`
([HR.md](HR.md#employee-file--as-built-1368)). Exits (#1369): `EmployeeExits` (operation `exit`, Former on the exit
date, read-only file), `ContractReminder` (« Contrat à renouveler » task) and the daily check `HrSchedule`
(`triplan_hr_daily`); tests in `EmployeeFilesTest` and `AssignmentsTest`
([HR.md](HR.md#exit-and-contract-end-reminder-1369)).
« RH › Caisses » (#1373 part 2, CRM Next only) lists the accompagnateurs' cash and opens one person's cash through
`triplan_next_cash` (`CrmNextCash`); `includes/Hr/` holds the ledger (`CashLedger`, `CashLedgerSync`), the office
reads and writes (`CashOffice`), the limit with its task (`CashLimit`, option `triplan_cash_limit`) and the right
(`HrAccess::mayManageCash`: page `rh.cash` plus action `hr.cash`); tests
`CashLedgerTest`, `CashOfficeTest` and `tests/jest/crm-next-cash.test.js` ([HR.md](HR.md#cash-ledger-1373)).
« RH › Paie des voyages » (#1371, CRM Next only, `trip-pay-page.js`, `trip-pay.css`) shows each month's trip pay
through `triplan_next_trip_pay` (`CrmNextTripPay`: `month`, `trip`, `settings`, `save_settings`). `Hr/TripPay`
computes it on read (nights × daily rate for Freelance contracts, the commission on the extras margin shared by
the accompagnateurs, pending until the bilan is validated) and `Hr/TripPaySettings` stores the commission
percentage and the destinations' daily rates; right page `rh.trip-pay` plus action `hr.trip-pay`; test
`TripPayTest` ([HR.md](HR.md#trip-pay-1371)).
« RH › Relevés de paie » (#1372, CRM Next only, `pay-statements-page.js`, `pay-statements.css`) adds the month's
trip pay per Freelance accompagnateur with hand-entered bonuses and deductions, then approves (a frozen copy) and
records the transfer through `triplan_next_pay_statements` (`CrmNextPayStatements`: `month`, `read`, `adjust`,
`remove_adjustment`, `approve`, `pay`). `Hr/PayStatements` stores each statement in the user meta
`tp_hr_pay_<YYYY-MM>`; right page `rh.pay-statements` plus action `hr.approve-pay`. « Ma paie » (`/CRM/my-pay`,
`my-pay-page.js`) reads the person's own approved statements through the personal operation `my_pay`; tests
`PayStatementsTest` and `tests/jest/crm-next-pay-statements.test.js`
([HR.md](HR.md#monthly-pay-statements-1372)).
« RH › Paie des salariés » (#1375, CRM Next only, `payroll-page.js`, `payroll-settings.js`, `payroll.css`) runs the salaried
staff's month from draft to approved (a frozen copy) and paid through `triplan_next_payroll` (`CrmNextPayroll`: `month`,
`read`, `bonus`, `remove_bonus`, `approve`, `reopen`, `pay`, `settings`, `save_settings`, `delete_settings`). `Hr/PayrollSettings` holds
the accountant's rates and rules as versions with a start date, empty by default; `Hr/PayrollCalculator` goes from gross to
net in whole centimes with those settings only and answers null while one is missing; `Hr/Payroll` stores each person's month
in the user meta `tp_hr_payroll_<YYYY-MM>`. Right page `rh.payroll` plus action `hr.approve-pay`; tests `PayrollTest` and
`tests/jest/crm-next-payroll.test.js` ([HR.md](HR.md#salaried-payroll-1375)).
Payslips (#1376): `Hr/Payslip` makes the PDF at each download from the month's approved copy (admin-ajax
`triplan_hr_payslip`, own payslip once paid or `HrAccess::mayManagePayroll()`), once an administrator recorded the accountant's
sign-off on that version of the settings (`sign_off`, `withdraw_sign_off`); before it, finance gets a « spécimen » (#1568).
« Ma paie » lists the person's paid months (`Payroll::mine()`).
`Services/Pdf/PdfDocument` is the dompdf shell (fonts, options, logo) shared with `TicketPdf`
([HR.md](HR.md#payslips-1376)).
« RH › Matériel » (#1587, CRM Next only, `equipment-page.js`, `equipment-record.js`) and « Mon matériel »
(`/CRM/my-equipment`, `my-equipment-page.js`) follow Triplan's objects and who holds each one through
`triplan_next_equipment` (`CrmNextEquipment`); `equipment.js` holds the calls, the forms and the « Matériel » card of an
employee file. `Hr/Equipment` keeps the table `triplan_equipment` and every rule, `Hr/EquipmentPhotos` the private photos
(`triplan_equipment_photo`), `Hr/EquipmentNotices` the bell and the late reminder, `Hr/EquipmentRecovery` the departure task
(created, like the contract one, by `Hr/HrTask`). Page right `rh.equipment`, for administrators and organisers only; tests
`EquipmentTest`, `AssignmentsTest` and `tests/jest/crm-next-equipment.test.js` ([HR.md](HR.md#equipment-1587)).
Accompagnateur experience (#1431): `Hr/Experience` counts each person's past, non-cancelled group trips per
destination (repérage apart) from one pivot query over the editions; the team picker context
(`EditionTableEditor`, field `team`) adds the counts for the trip's destination and orders the options, the
directory's `triplan_field_team` operation `experience` feeds the « Expérience » card of a member's record in
« Accompagnateurs », and « Mon expérience » (`/CRM/my-experience`, `experience.js`) reads the personal operation
`my_experience`; tests `ExperienceTest`, `EditionTableEditorTest` and `tests/jest/crm-next-experience.test.js`
([HR.md](HR.md#experience-1431)).
Private trip linked to a destination (#1442): the request field `experience_destination` (`CrmNextApp\Schema`);
`PrivateTrips::experienceDestination()` reads a trip's link through its own request and `Hr/Experience` the same in
its query; « Même expérience que » on the YouVIP and Business request cards is `lead-trip-link.js`, with its own
endpoint `triplan_next_trip_link` (`Support/Admin/CrmNextTripLink`, operations `context` and `save`); tests
`ExperienceTest`, `CrmNextTripLinkTest` and `tests/jest/crm-next-lead-trip-link.test.js`
([HR.md](HR.md#private-trip-linked-to-a-destination-1442)).
Link and unlink leads (#1697): `Services/Leads/LeadLinks` (AJAX `search_lead_links`, `preview_lead_link`,
`change_lead_link`), `LeadPaymentTransfer::settle()` for the money, `lead-links.js` in the lead record; guarded targets in
`CrmNextApp/Presence`, access in `CrmNextApp/Access`, labels in `CrmNextApp/History`; tests `LeadLinksTest` and
`tests/jest/crm-next-lead-links.test.js`
([DESTINATION-BOOKING-WORKFLOW.md](DESTINATION-BOOKING-WORKFLOW.md#linking-and-unlinking-leads-from-the-crm-2026-12-24-1697-staging-only)).
Accompagnateur availability (#1432): `Hr/Availability` (rules, the append-only table `triplan_availability`, reads
for any people and dates) and `Hr/AvailabilityRest` (`triplan/v1/hr/disponibilites`, its `historique` and
`accompagnateurs`, booted from `triplan-crm.php` whatever the field flag). CRM Next pages « Mes disponibilités »
(`/CRM/my-availability`) and « Disponibilités » (`/CRM/availability?user_id=`) share `availability-page.js` and
`availability.css`; `CrmNextApp/Hr` adds their page rules, menu migration `availability_version`, REST config and the
record action. Tests `AvailabilityTest` and `tests/jest/crm-next-availability.test.js`
([HR.md](HR.md#availability-1432)).
Team availability (#1433): `Hr/TeamAvailability` (a trip's days, a person's state over them, the 422 refusal) feeds the
team picker's `availability` and order (`EditionTableEditor::teamOrder`) and guards every assignment path
(`EditionTableEditor::saveFields`, `AjaxHandler::move_edition_staff_assignment` and `create_recurring_editions`,
`Edition::assert_team_free` for the edition form); `Hr/AvailabilityGrid` serves `triplan/v1/hr/disponibilites/grille`
to the organisers' month grid (`availability-grid.js`, `availability-grid.css`, « Disponibilités » without `user_id`).
Tests `TeamAvailabilityTest`, `AvailabilityGridTest`, `EditionTableEditorTest` and
`tests/jest/crm-next-team-availability.test.js` ([HR.md](HR.md#team-picker-and-month-grid-1433)).
#1434 adds the window and late-change requests: `Hr/AvailabilityRequests` (table `triplan_availability_requests`, routes
`demandes` and `reglages`), `Hr/AvailabilityNotices` (bell notices in the CRM Next tasks tables, linked through the core
hook `tasks.notice_links`), `Hr/AvailabilityReminders` (called by `HrSchedule::daily`) and `availability-requests.js`
(the organisers' « Demandes en attente », in the slot of the grid and of the person calendar)
([HR.md](HR.md#availability-window-and-requests-1434)).
`LeadLastAd` (2026-12-15, #1276) builds the lead tables' « Dernière pub cliquée » cell (`last_ad` in
`Lead::build_table_item`) from the lead's `lead_last_ad_*` fields: platform · campaign · ad. It
names Meta ids with `MetaAdNames::names($ids, false)` (saved names and synced spend, never a Meta
request), leaves out an ad not named yet and keeps an unnamed campaign's id; test `LeadLastAdTest`.
It has no filter (the generic row match would build all ~18,600 group-trip leads), and an unfilled
Meta placeholder (`{{campaign.id}}`) counts as empty: since #1424 one rule, `UnfilledAdParameter`,
used by lead creation (`LeadOrigin::fromCookies`, `Lead.php`, after the channel and the last ad are
decided), `LeadPanelData`, `CampaignReturns` and the CPL campaign query (`INSTR(…, '{{') = 0`);
tests `LeadOriginTest`, `BookingFlowTest`, `LeadPanelDataTest`, `MarketingCplLeadCountTest`.
Two more columns follow it (2026-12-16, #1414):
« Premier contact » (`first_touch_at`) and « Dernière pub · date » (`last_ad_at`), the saved
`lead_first_touch_at` / `lead_last_ad_at` (ISO UTC) shown by `LeadTouchTime::label` as « d F Y H:i » in
the site's time zone, like « Date / Heure de réservation »; no filter either; test `LeadTouchTimeTest`.
The tables' saved-column keys moved to `groupTripLeadsColsV8` / `teambuildingLeadsColsV6`
(`migrateColumnPrefs` adds each column; V6/V4 and the intermediate V7/V5 are migrated in turn).
Leads created from an inbox conversation (2026-12-16, #993 for #980, v2 only):
- **Entry point:** `ConversationLeadOrigin::apply($leadIds, $conversation)`, called once right after
  `InitialLead::create` with every lead of the family. It replaces the creator's `CRM_<user>` source.
- **Input:** `$conversation` holds `conversation_id`, `channel` (`whatsapp`, `instagram`, `messenger`),
  `first_message_at`, and the conversation's `first_referral` and `last_referral`. These are Meta's
  `referral` on a received message: `source_type` (`ad`/`ads` for an ad), `source_id`, `source_url`,
  `headline`, `ctwa_clid` (WhatsApp ads, raw, never hashed) and `received_at`.
- **Times:** `received_at` and `first_message_at` are ISO 8601 with a zone, or Unix seconds (Meta's webhook
  `timestamp`). A local time without a zone (« Y-m-d H:i:s ») is refused with an exception, as is an
  unknown channel.
- **Mapping:** `LeadOrigin::fromConversation` (pure) applies the website rules. The source is the channel,
  the medium is `paid` for an ad and `messaging` otherwise, and the channel follows `LeadChannel`. The first
  referral, or the first message when there is none, is the first touch. The latest referral of the last
  30 days is the lead's own link, and the latest ad of the last 30 days is its last ad click.
- **Campaign lookup:** an ad referral gives an ad id, but the cost per lead and campaign returns match by
  campaign. `MetaAdCampaigns::forAds` reads the ad's campaign id and name from the Marketing API (saved
  `ads_read` key, at most 4 requests per call) and keeps them in the option `triplan_meta_ad_campaigns_v1`.
  It retries an unanswered ad after 6 hours, and other errors pause lookups through the `MetaAdNames` pause.
  The ad id stays in `utm_content` / `last_ad_content`. When Meta cannot name the campaign at creation (no
  key, pause, network), the Action Scheduler job `triplan_conversation_lead_campaigns`
  (`ConversationLeadOrigin::fillCampaigns`, booted in `triplan-crm.php`) fills only the empty campaign fields
  1, 2, 3 and 4 hours later.
- **Fields written:** the `lead_utm_*` and `LeadOrigin::FIELDS` fields, plus `lead_ctwa_clid`,
  `lead_messaging_channel` and `lead_conversation_id`. Only a lead that still has the creator's `CRM_` source
  and no conversation origin is written, so a website lead is never rewritten. `LeadLastAd` names a
  `whatsapp` last ad « Meta ».
- **Not here:** no Meta or GA4 event is sent, and `tp_tracking_test_mode` is left alone. The rest of #993
  will use `lead_messaging_channel` to send the lead's QualifiedLead and Purchase as `business_messaging`
  events instead of website ones.
- **Tests:** `ConversationLeadOriginTest`. Readers: `MarketingCplLeadCountTest` (counted under its campaign and
  Meta) and `LeadLastAdTest`.
`CampaignDestinations` (2026-12-14, #1238) reads the destination a campaign advertises from
its name for the cost per lead's « Par campagne » table (`AdSpendStore::getCpl`), shown on the
costs page and in the Marketing Dashboard's « Campagnes » block (partial
`admin/views/partials/dashboard-cpl-campaigns.php`); tests `CampaignDestinationsTest`,
`MarketingCplLeadCountTest`, Jest `marketing-costs`, `marketing-dashboard-campaigns`.
`CampaignProducts` (2026-12-22, #1601, v2) keeps the products an administrator chose for a
campaign, read before that name:
- **Storage:** option `triplan_campaign_products` (not autoloaded), one entry per campaign: key
  `platform|id:<Meta campaign id>`, else `platform|name:<normalized name>`, so a choice survives a
  sync and a rename. `choice` is `none` or a comma-separated list of `destination:<id>`,
  `activite:<id>`, `product:<id>`, `youvip`, `team_building`; YouVIP and Business have no catalogue
  records, so each is one choice. A deleted product is ignored; with none left the name is read again.
- **AJAX** `triplan_campaign_products` (POST, `triplan_nonce`, administrators): `operation=options`
  returns the lists and the current `choice`; `operation=save` takes `choice` (empty removes it) and
  `expected`, the choice the dialog was opened on (409 when it changed meanwhile). Writes hold a
  database lock (503 when busy).
- **Read by** `AdSpendStore::getCpl`: each campaign row carries `products`, `product_source`
  (`manual`, `name` or empty), `needs_product`, `destination_ids`; `destination` and
  `same_destination` follow the choice. Spend, leads, bookings and CPL do not use it.
- **Tests:** `CampaignProductsTest`, Jest `crm-next-dashboard-campaigns`, `crm-next-ad-costs`,
  Python `test_crm_next_ad_cost_fixtures`.

`CampaignControls` (2026-12-22, #1602, v2) pauses a Meta campaign, turns it back on and changes its daily
budget from the same table; `MetaCampaignApi` reads and changes the campaign:
- **Who and how much (user decisions, 2026-12-22):** administrators only; at most 100 USD a day per
  campaign (`MetaCampaignApi::MAX_DAILY_BUDGET`). A total budget, a budget on the ad sets or an account
  in another currency is shown and left to Meta's Ads Manager.
- **AJAX** `triplan_campaign_controls` (POST, `triplan_nonce`, page right `analytics.dashboard-marketing`):
  `states` (`ids`; whoever sees the block) gives each campaign's status and budget; `read`, `pause`,
  `resume`, `budget` (`campaign_id`, `expected`, `amount`; administrators) act on a campaign that has
  Meta spend rows in the CRM and belongs to the primary ad account.
- **Sequence:** lock per campaign, fresh reading (409 when its `version` is no longer `expected`), limits,
  history row `pending`, change, new reading, history row closed. The answer's `state` is that new reading,
  or null when it failed; `outcome` is `done`, `refused` or `unknown` (no answer from Meta). 503: nothing was sent.
- **Only production reaches Meta:** elsewhere `MetaCampaignApi` simulates it, reads included, and
  `MetaAdsClient` refuses any campaign change unless `MetaCampaignApi::live()`: the
  configured address (`TeamRoutes::isProduction()`) and the address the request came to are both production's,
  so a copy of its database served elsewhere is refused too.
  In production the client accepts only a status or a daily budget within the limit.
- **Simulation:** option `triplan_meta_fake_campaigns`, `[id => Meta's fields]`; `simulate` is `refused`,
  `timeout` (nothing done), `late` (done without an answer), `slow` (accepted, not visible yet) or
  `unreadable` (no answer afterwards).
- **History:** table `{prefix}triplan_meta_campaign_actions` (installed at the first use, additive): campaign,
  action, old, new and seen values in cents, currency, outcome, Meta's error, person, time, `simulated`.
- **Requests to Meta:** the tables share one reading of the account's campaigns for two minutes
  (transient `triplan_meta_campaign_states`); a campaign read by itself since then comes before it.
- `AdSpendStore::getCpl` and the dashboard block do not call it: figures do not change and do not wait for Meta.
- **Tests:** `CampaignControlsTest`, Jest `crm-next-campaign-actions`, Python `test_crm_next_ad_cost_fixtures`.

### Messaging configuration (2026-10-12)

`WhatsAppTemplateCatalog` owns CRM registration, variable mapping and OTP selection;
`WhatsAppEvaluationSettings` keeps workflow selection and activation. Evaluation
settings now live with evaluation forms. Email editor groups accept an optional
client/team audience filter while keeping their existing group/category order.
See [messaging configuration](MESSAGING-CONFIGURATION.md) for storage, migration,
AJAX and validation boundaries.

### Desktop edition cell edits — 2026-10-14

`Services/EditionTableEditor.php` owns narrow, versioned office writes;
`editions/table-editor.js` renders the desktop controls and upcoming pipeline.
See [fields, permissions and persistence](EDITION-TABLE-EDITING.md).

### Shared destination gallery — 2026-10-22

`DestinationPage::render_featured_gallery()` reuses the destination photo source and
renderer for the programme phare with lazy loading. Gallery/lightbox CSS and the
controller live in `destination-gallery.css` / `destination-gallery.js`; the detail,
activity, home and group-trip wrappers plus shortcode enqueues load them. Gallery
scopes use `data-tp-photo-gallery` or the existing `data-tp-destination-page`. The
featured card has equal desktop columns and a content-only surface link.
See [verification](releases/2026-10-22-programme-phare-gallery.md).

### Edition assignment role configuration

`Services/EditionTeamRoles` owns role visibility/colors, eligible member lookup,
assignment field mapping and additive full-editor validation. Settings use the
`triplan_edition_team_roles` option. Core assignment field names remain unchanged;
other manageable roles use code-registered ACF multiple-user fields
`edition_team_<role_slug>`. CRM edition JSON adds `teamAssignments`; field packets
and authorization scopes are unchanged. The nonce/access-checked admin action
`get_edition_team_members` supplies the matching Team/Freelance members.

Public account content navigation, component lifecycle and optimistic wishlist:
[PUBLIC-ACCOUNT-NAVIGATION.md](PUBLIC-ACCOUNT-NAVIGATION.md).
