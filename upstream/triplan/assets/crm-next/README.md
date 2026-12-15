# Staging CRM frontend

This directory is the standalone promotion of the approved `prototypes/crm-leads` interface. The prototype remains the visual reference and is not modified by deployment. The staging renderer inserts authenticated configuration and user identity into `index.html`; it must not append the previous CRM shell, styles, or controllers.

## Rebuilding and checking

Run from the checkout root:

```powershell
python scripts/build-crm-next.py
python scripts/build-crm-next.py --check
npx jest --runInBand tests/jest/crm-next-workspace.test.js
```

The build copies markup, styles, presentation modules, fonts, icons, and locked vendor dependencies. `bundle-manifest.json` records the source of each shared dependency. Some approved table and form primitives originate under the previous asset directory; the promoted frontend owns copies under `vendor/` and never loads the previous theme or page controllers. The dependency check rejects runtime paths back into the previous asset tree.

`app.js`, `live-data.js`, `edition-data.js`, `workspace.js`, `collection-table.js`, `shell.js`, `controls.js`, `record-editor.js`, `styles.css`, `payments.js`, `comments.js`, `live-rich-editor.js`, `workspace-actions.js`, and `account-menu.js` are runtime adapters. Once present, the build preserves them. The full runtime-owned set, including Editions adapters and promoted wizard changes, is listed in `scripts/build-crm-next.py` and the manifest. Other files are regenerated from the workshop; `index.html` is composed from `shell.html`. Merge intentional workshop updates into these runtime-owned files; the build will not overwrite their live data, ownership, accessibility, or navigation adaptations. Build dependencies must be installed with the repository's locked package versions. The entry manifest loads the lead interface and shared components. Edition collection/workspace modules and their wizards load on demand; destination, dashboard and loyalty adapters remain dormant. The shared rich editor uses the real comment/media adapter; the fixture media bridge remains excluded.

## Shared core and hooks

CRM Next is being split into a shared core, which ERP Next copies unchanged, and Triplan files (#1017).
Core files never name a Triplan global; they reach Triplan behaviour through shared files loaded
before every other script:

- `i18n.js` (`window.CrmNextI18n`, the first script): `t()` / `tn()` with French as the source language,
  `number()` and `money()` in the user's locale (#1047). The renderer puts the locale's dictionaries
  (`i18n/<locale>/<part>.js`) at `<!--CRM_NEXT_I18N-->` right after it. Triplan offers French only, so its
  pages load none; see [docs/crm-next-core.md](../../docs/crm-next-core.md#interface-language).
- `legacy-names.js`, the compatibility module `legacy-names` (#1187): the earlier `Triplan*`/`Prototype*` names
  of the core globals (`CrmNextConfig`, `CrmNextControls`, …) for Triplan's code and the modules that still use
  them; loaded right after the dictionaries ([neutral names](../../docs/crm-next-core.md#neutral-names-1187)).
- `hooks.js` (`window.CrmNextHooks`): `provide(name, value)` and `get(name)`. A core file reads a hook
  when it needs it, with a neutral fallback; a Triplan file provides it when it loads.
- `transport.js` (`window.CrmNextTransport`): `read()` (the admin-ajax envelope: nonce, same-origin
  check, `{success, data}`, revision header, uncertain writes), `presence()` (record leases) and
  `unavailable()`. `live-data.js` builds the lead and contact requests on it.
- `host.js` (`window.CrmNextHost`): the registries the application fills in. Record kinds:
  `kind(name, spec)` registers a kind (`default`, `prefix`, `textId`, `icon`, `label`, `shape`,
  `scoped`, `access`); `kindOf(key)`, `idOf(key)`, `keyOf(id, kind)`, `recordId(id, kind)` and
  `spec(kind)` read them. A record of kind K opens in a tab keyed `K:<id>`; the default kind (Triplan:
  `lead`) uses its bare numeric id. The tasks and users modules register `task`, `task-type`, `user` and
  `role` in their entry files; `app.js` registers Triplan's seven kinds and their lifecycle.
  Pages: `page(name, {match, mount, list, width, storageKey, opens})` in priority order and
  `start(fallback)`, which mounts the first page whose `match()` holds, between the workspace's
  `before` and `after` steps. Services: `notify` (the shell toast), `modal` + `bindModal`, `confirm`,
  `confirmDiscard`, `safeHref(value, base)`, `scriptLoader({error})` (one cache per loader) and
  `loadStyle`.
- `workspace-host.js` (`window.CrmNextWorkspace`, #1094): the record lifecycle driven by the kind specs:
  tabs, open, render, save, close, guarded actions, the row context menu, navigation, the create menu,
  the home and pending pages and click delegation. Each generic module registers its kinds and pages in
  an entry file loaded right after it (`task-host.js`, `user-host.js`, `personal-host.js`,
  `dashboard-host.js`, `menu-host.js`); `app.js` adds Triplan's with `CrmNextWorkspace.extend()`. The
  application contract is in [docs/crm-next-core.md](../../docs/crm-next-core.md#application-contract-1094).

| Hook | Read by (core or module) | Provided by (Triplan) |
|---|---|---|
| `tone` | `collection-table.js`, `controls.js` (status and payment label tones) | `lead-details.js` |
| `rowRecord:<region id>` | `row-context-menu.js` (records behind a table row) | `users-page.js` (`rowRecord:users-page`) |
| `mediaCropPreview` | `media-crop.js` (public card preview while cropping) | `destination-photos.js` |
| `calendarPalette` | `personal-pages.js` (edition colours) | `edition-data.js` |
| `dashboardData` | `dashboards.js` (dashboard data source; without it, the module's `dashboard-transport.js`) | none (Triplan uses the module's transport) |
| `dashboardRenderers` | `dashboards.js` (block kinds the application draws: `{[kind]: {html(payload, helpers), bind?(content, {id, payload})}}`, docs/CRM-NEXT-DASHBOARDS.md) | none yet (the Marketing « Campagnes » table, #1238) |
| `personalPages` | `personal-host.js` (a route shown as a personal page, its extra styles) | `app.js` (the personal edition calendar route; no extra styles since #1187) |
| `contactsPage` | `contacts-page.js` (the contacts list: its collection, statuses, columns, transport and creation; without it, the contacts module's own list from `contact-host.js`) | `contact-segments.js` (B2C, B2B and provider contacts) |
| `mobileTable` | `vendor/table-core.js` and `vendor/table-chrome.js` (a table shown as a mobile list: `isMobileTable(dt)`, `mount(dt)`, optional `setLoading(table, loading)` and `syncSelection(dt)`) | none (Triplan's classic leads page had `TriplanMobileLeads`) |
| `tableDecorator` | `vendor/table-core.js` and `vendor/table-chrome.js` (`mount(dt)` after the table chrome; optional `setLoading(table, loading)`: the decorator shows the loading state itself) | none (Triplan's classic leads page had `TriplanLeadComponents` and `TriplanLeadTable`) |
| `recordPanels` | `vendor/table-core.js` (`copyId(button, status)` for a row ID, `bindActionMenu(button, menu)` for the bulk menu) | none (Triplan's classic record panels had `TriplanRecordPanels`) |
| `recordEditor:<kind>` | `record-editor.js` (what a record lease edits for the kind: fields, links, choices, rules, saves; without it, no editable field) | `record-types.js` (leads, contacts, editions, destinations, activities, providers, evaluations); the contacts module's `contact-host.js` gives `contact` a default |
| `departureCalendar` | `vendor/reservation-dropdown.js` (`mountDeparture(host, options)` beside a date dropdown) | none (Triplan's classic leads page had `TriplanLeadCalendar`) |

Record types (#1187, [docs](../../docs/crm-next-core.md#record-types-1187)): Triplan describes its record kinds in
`record-types.js`, loaded right after `create-wizards.js`. Loading skeletons: each kind's `shape` names a shape of
`CrmNextSkeleton.shapes`, built with `CrmNextSkeleton.workspace(blocks)`; without one, the core's neutral `workspace`.
Record fields: the hook `recordEditor:<kind>` above.
Creation forms: `CrmCreate.register(kind, form)`; without a form a kind does not open, and a form without keys asks a
« Titre ».

`styles.css` is the shared sheet. `triplan.css`, linked right after it, holds the rules for markup only
Triplan code produces (Triplan-named classes such as `.lead-*`, `.edition-*`, `.coupon-*`), and the rules for
Triplan-named classes nothing produces any more. Put a new Triplan-only rule there. A rule that a later `styles.css` rule could tie with stayed in `styles.css`, so
the cascade is unchanged.

The boundary (core files, generic modules, everything else Triplan) is `core-manifest.json`, checked by
`scripts/build-crm-next.py --check` and `tests/jest/crm-next-core.test.js`; see
[docs/crm-next-core.md](../../docs/crm-next-core.md).

`index.html` is the neutral core shell `shell.html` with Triplan's parts (menu, heading, leads collection,
module and Triplan files), composed by `scripts/build-crm-next.py`; edit `shell.html` for the core and the
build script's `SHELL_AFTER`/`SHELL_REPLACE` for Triplan, then rebuild.

Jest suites get `i18n.js`, `legacy-names.js`, `hooks.js` and `host.js` from `tests/jest/setup.js`, as the page loads them first, and
the application entry (`workspace-host.js` to `app.js`) from `tests/jest/helpers/crm-next-entry.js`. The parity oracle
for the split is [the golden reference](../../tests/browser/crm-next-golden/README.md).

## Real data boundary

`live-data.js` owns authenticated server requests, through the shared `transport.js`. `app.js` decides which pages and actions have a live implementation. Unconnected capabilities use the new interface's unavailable state. They must never route to old UI or claim a successful save.

`record-editor.js` keeps independent drafts and uses the existing record-presence nonce,
leases and revision headers. Group-trip reservation changes and contact edits call the
existing full-form save endpoints through allowlisted normalized patches. The adapter
preserves untouched server fields, including saved payment state and legacy phone/gender
values. Closing a dirty tab requires an explicit discard; failed writes keep the draft;
an accepted write followed by a failed refresh requires a read before another save.
Manual seat blocking is a separate confirmed action. `payments.js` connects configured
payment methods/destinations, manual entries, existing logs, bank proofs and original-charge
Payzone refunds. Server calculations, family scope, immutable request IDs and uncertain
outcome recovery remain authoritative. `comments.js` saves lead/contact threads independently
of parent drafts using the existing rich editor and private media endpoints. `workspace-actions.js`
projects the server's available message actions and existing trash/restore, Sheets and manual
workflow contracts. These modules never load old page controllers or templates.

Module hosts and drafts survive workspace rerenders and tab changes. In-flight uploads/writes
block detachment, and tab close/unload guards cover independent drafts. Booking answers are
allowlisted separately from contact identity. The account menu uses the existing profile,
calendar and logout routes; its local `triplan-next-theme` preference applies before first paint.
Non-group reservation editing remains pending.

No synthetic dashboard source is loaded. `edition-data.js` provides authenticated scoped collection, read, creation and mutation transports; it never intercepts `fetch`. Other copied modules still contain workshop-only helpers: contact fixture construction in `records.js`, ledger migration in `lead-details.js`, and local media selection in `rich-editor.js`. Do not call those helpers as a source of real data or persisted mutations. Use only their presentation functions until a genuine adapter replaces each capability.

`PrototypeWorkspace.setProvider({load, onRows, onError})` must run before table creation. `load` receives `{draw, start, length, search, filters, sort}` and returns `{rows, total, filtered}`. Both totals must be known finite numbers. The wrapper owns pagination and current-page row rendering; it does not filter a single fetched page as though it were the whole dataset. `onRows(rows, metadata)` updates the card list; `update(rows, selectedId, onOpen, openIds)` refreshes presentation without another request. `reload({reset: true})` returns to the first page. Newer requests supersede stale responses.

Remote sorts are exposed only for server-supported columns. Unsupported total-value filtering and bulk export remain disabled. An unavailable total or failed request produces a retry state, rather than a fabricated zero-result count. UI preferences use a `triplan-next-` session-storage namespace so they do not alter workshop preferences or the previous CRM's preferences.

`PrototypeShell.setSearchProvider(load, choose)` accepts an async query function returning rows or `{rows}` and a selection callback receiving the real lead ID. Requests are sequenced so late results cannot replace a newer search or reopen a dismissed popup. `syncActive(page, pipeline)` binds navigation highlighting to the current server route and survives sidebar collapse. The tab adapter accepts the runtime's `data-open-key` buttons as well as the reference's `data-lead` buttons; pointer reorder and keyboard focus use the same identity.

The « Terrain » page (#830) loads `field-sync.js`, `field-app.js` and `field-app.css` on demand. Unlike
the other adapters it calls the field REST API (`triplan/v1`) shared with the mobile app, with the
session cookie and a renewable `wp_rest` nonce; trips, packets and an outbox of field events stay in
`localStorage`. See [field-module.md](../../docs/field-module.md).

The Prestataires page (#871) loads `vendor/transport-prices.js`, `prestataires-page.js` and
`prestataires.css` on demand. The vendor file is the classic transport price grid engine, copied
by the build; the page adapter presents its states with the new interface's components. See
[PRESTATAIRES.md](../../docs/PRESTATAIRES.md#transport-price-grid-in-crm-next--871--2026-12-02).

## Local editing preview

Related records open in the current collection's typed tabs. The initial live
destination workspace uses `destination-data.js`, `destinations.js` and
`destinations-workspace.css`; `CrmNextDestinations` supplies staging-only reads
and guarded section patches. Identity, editorial content, logistics text and
simple lists are editable. Money, media, programme structure, taxonomy and booking
form configuration are displayed from authoritative fields without full-form writes.
The shared responsive engine retains card roots and draft DOM across tab switches.

Edition pricing/payment configuration uses one section editor and an atomic
guarded save through existing scalar services. Header sale/featured switches
require confirmation and preserve canonical state on cancellation/error.
`edition-calendar.css` gives the native overflow popup a bounded top-layer surface;
allocation observation resizes FullCalendar without fetching/replacing its events.

Editions uses `edition-page.js` for the real calendar/table/list scope and
`editions.js` for record presentation. `edition-editor.js` connects the promoted
scoped editors; `edition-settings.js` handles payment/custom-option inheritance
and manual WhatsApp links. The shared record editor acquires all affected edition
leases for team/featured changes. Edition sections save independently; no generic
replacement-form Save footer is shown. The visible collection refreshes through
the shared heartbeat, including when no record tab is open.

The table's default scope is the complete future endpoint. Month/year and rolling
periods fetch their complete explicit ranges; the calendar fetches its displayed
grid. Counts, search and export describe that loaded scope, not all editions in
the database or records cached for other open tabs. The staging-only
`CrmNextEditions` bridge preserves existing service guards and is unavailable on
production. See the [release contract](../../docs/releases/2026-11-17-crm-next-editions.md).

`python scripts/preview-crm-next.py --port 5182` serves the shipped bundle with conspicuously synthetic data on `127.0.0.1` only. It does not contact WordPress. Presence ownership, revisions, lead/contact saves, booking answers, comment threads, synthetic manual payment entries, seat blocking, and reservation choices run against process-local fixtures; restarting the process discards all changes. Separate tabs have separate editing tokens, so takeover, lost ownership, draft recovery, and stale revision behavior can be exercised without editing staging records. Unsupported actions are rejected. Run `python tests/python/test_crm_next_preview.py` to check its contracts.
