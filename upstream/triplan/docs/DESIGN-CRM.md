# Triplan CRM — Design Context (Admin Interface)

> **READ THIS BEFORE ANY CRM UI WORK.** This file defines the design system for the CRM admin interface.
> **Staging replacement mandate — 2026-11-16:** the approved local prototype
> (`prototypes/crm-leads`) is the exclusive visual reference. Staging uses the
> independent `assets/crm-next` document, components and stylesheet. Do not load,
> wrap, restyle or fall back to the old CRM presentation in any staging module.
> `CrmNext` selects this document from the configured staging origin; browser
> cookies and classic-mode parameters cannot restore the retired presentation.
>
> The historical production runtime remains `assets/css/admin/crm-theme.css`,
> `crm-isolation.css` and `crm-refined.css`. It is isolated from this staging
> replacement. The older implementation notes below describe production contracts,
> not permission to reuse its presentation in the new frontend.

`crm-ui.css` is retained as historical design-system research. It is not loaded
by the CRM shell and must not be treated as the runtime source of truth.

For new and updated internal UI, apply the [standing CRM UI rules](crm-ui-evolution/RULES.md)
through [triplan-crm-ui](../.agents/skills/triplan-crm-ui/SKILL.md). These govern
concise copy, usable density, responsive workspaces and polished motion. This file
continues to document implementation and domain-specific contracts. Where dated
examples conflict on presentation, use the standing rules while preserving the
actual behavior. The [evolution context](crm-ui-evolution/CONTEXT.md) and decisions
track the new system. The approved local prototype supplies staging tokens and
components. Server authorization, data and booking rules remain authoritative.

## Required CRM Next foundation

The user's 17 November direction establishes the current Leads/contact interface
in `assets/crm-next` as the mandatory foundation for future CRM UI creation and
updates. The workshop remains its visual origin; the staging runtime now also
contains confirmed interaction, accessibility, data and responsive refinements.
Do not reset those refinements by copying an earlier workshop version.

Every record-management module uses the shared collection/workspace composition:
navigation and global header, collection tools above a flush table or compact
list, adjustable/swappable panes, typed record tabs, responsive record sections
and the shared save/action boundary. Entity adapters change content, columns,
filters, fields, capabilities and business workflows. They do not create another
shell, datatable, tab strip, picker, skeleton, toast or motion system.

Domain-specific sections, calendar views, inline cell editors and creation/resource
wizards are permitted where the workflow requires them. Compose them with the
same fields, menus, dialogs, tokens and lifecycle rules. Improve a shared primitive
at its owner when a genuine missing capability appears; do not maintain a visual
fork for one page. Dashboards are the established full-width exception, with their
separate configuration mode under U49–U50. Record workspaces retain automatic
container layouts, not personal card drag/resize configuration.

This establishes a presentation contract, not a claim that every module is live.
Leads and contact workflows are the connected reference consumers. Editions extends
the same foundation with a real scoped collection, calendar and section editors;
see its [integration and delivery evidence](releases/2026-11-17-crm-next-editions.md).
Dormant workshop modules are not live adapters.
Keep unavailable capabilities explicit until their real contracts are connected.

The four dashboard adapters (Overview, Leads, Sales and Marketing) follow
[CRM-NEXT-DASHBOARDS](CRM-NEXT-DASHBOARDS.md): production analytics, the shared
configurable canvas, Chart.js, account-scoped preferences and explicit conflicts.
Dashboard configuration supports independent card dimensions with automatic
packing, separate desktop/mobile arrangements, and content-derived minimum sizes
that keep every value visible without scrolling inside cards. This supersedes the
earlier shared-row height convention. Wide card headers show their filters directly;
narrow headers use one filter action. Performance metrics use responsive subblocks.
The [Evaluations adapter](CRM-NEXT-EVALUATIONS.md) follows the same collection and
record foundation, preserving the submitted questionnaire, domain moderation and
KPI rules. Delivery evidence is tracked separately in the
[23 November release](releases/2026-11-23-crm-next-dashboards-evaluations.md).
The [Prestataires « Tarifs transport » grid](PRESTATAIRES.md#transport-price-grid-in-crm-next--871--2026-12-02) is a
full-width working table for the same kind of reason: a pivot of three dimensions, not a record collection.
It composes the shared segments, choice pickers, skeleton, toast and data block.
The [live menu editor](CRM-NEXT-MENUS.md) is a scoped full-width exception, like the booking-form
editor: it draws the real sidebar, header and mobile dock to edit them in place, which the
collection/workspace split cannot show at their real width. Its dialogs reuse the creation wizard.
The [« Doublons clients » page](CRM-NEXT-CLIENT-DUPLICATES.md) (#638) is a scoped full-width exception too:
its rows are contact pairs, not records, and a comparison holds its own 3-minute pair reservation instead
of a record lease. It composes the shared segments, choice pickers, empty state, skeleton, toast,
confirmation dialog and the contact record's merge builder.
The [data recovery pages](CRM-NEXT-DATA-RECOVERY.md) (#635, #668) are scoped full-width exceptions for the same
reason: « Sources explicites » works on source labels and merge batches, and « Migrations & corrections techniques »
is a list of step-by-step tools (DRY, check, Recovery), not records. They compose the shared segments, empty state,
toast and confirmation dialog; the tool list is a vertical tablist that becomes a horizontal strip under 900 px.
The [« Historique des fiches » page](CRM-NEXT-OBJECT-HISTORY.md) (#668) is a scoped full-width exception too: its
rows are versions of any record type, not records. It composes the `.al-*` page frame, the shared choice pickers,
skeleton and toast, and the record panel's revision and restore classes (`.next-revision-*`, `.next-restore-*`). The
version list and the comparison sit side by side from 760 px of page width and stack below.
The [« Docs » page](CRM-NEXT-DOCS.md) (#668) is a scoped full-width reading page: a grid of guide cards (real links)
and one guide in a single block, at most 960 px wide. The guide body is the classic partial's HTML, restyled by
`docs.css` with CRM Next tokens (light and dark); its tables of four columns or more scroll inside a focusable
region, never the page.
The [B2C contacts adapter](CRM-NEXT-CONTACTS.md) is a server collection on the same
foundation, with Leads-style status pills (computed client status) and a separate trash.
The [activities adapter](CRM-NEXT-ACTIVITIES.md) (#643) puts the classic Activités catalogue on the
Destinations collection and record foundation and reuses its record styles; its section editors reuse
the destination list and programme editors.
The [providers adapter](CRM-NEXT-PROVIDERS.md) (#645) does the same for the Prestataires directory: the
« Prestataires » and « Tarifs transport » segments switch between the collection/record split and the
full-width grid, both kept mounted. Its section editors follow the activity record's section pattern
(pen, per-section draft, check and cross) and mount the shared comments thread inside the record.
Its Applicabilité and Tarifs sections mount the classic dossier's editors from `vendor/`. Scoped
overrides in `providers-workspace.css` give their switches the CRM Next toggle look.

### Collection controls and loading order — 23 November 2026

All entity collections use `PrototypeCollectionTable.arrangeToolbar`: quick filters
or pipelines, separator and supported trash on the left; table configuration and
view/create buttons (the helper's extras group), separator and collection fullscreen
on the right (order revised 25 November 2026). Omit absent groups and separators rather than
reserving blank space. Mobile omits pane fullscreen. The table/list footer and
thin horizontal scrollbar remain shared; the scrollbar must stay reachable
beneath the unfixed middle columns, including in Evaluations.

**One row, one height, one level (rule U80, #1714, 24 December 2026).** The strip is a single row at every
width. Its controls, the tab bar's and those of a full-width page's own toolbar (`.page-toolbar`: dashboards,
menu editor, inbox, pay, leave, action log and others) all take `--workspace-control-height` (32px, 44px on phones and touch
screens) from one block of `styles.css`, so the table starts level with the record. Page stylesheets never size,
pad or wrap it; a Jest test refuses that. When the row is too narrow, `arrangeToolbar` moves the table tools behind
« … » (« Autres outils »), then the page's own buttons, then caps long filter labels at 96px and turns a quick button
that marks its words `.quick-label` into a square icon (« À rappeler », #992), and as a last resort
lets the quick filters scroll sideways with a faded edge. « Filtres », the trash and the fullscreen button stay in
the row. Blocks a page keeps between the strip and the table (figures of promo codes and stock, connection notices
of the WhatsApp templates) start level with the record instead. Check it with
`python3 tests/browser/crm-next-golden/strip.py`, which measures every menu page on the local demo at several list
widths, on tablet and on phone; the server tests do not run it.

`PrototypeLayout.prepare(page, options)` applies saved pane width, position and
visibility before adapter activation and skeleton creation. Direct-record links
reserve the split immediately; ordinary collection routes begin in their correct
collection geometry. Table preferences are hydrated before mounting. Never show
a temporary Leads arrangement or half-width table while saved layout loads.

Empty tables (#1158, 11 December 2026): the shared table hides its own empty row, and a wide table
shows its empty message under the header instead (`.table-empty-state`, mounted with the scrollbar by
`PrototypeCollectionTable.scrollbar(dt, region, {empty})`). A page passes `empty`, the markup its cards
show, so both views say the same thing. Without it, the table's text is shown: `emptyTable`, or
`zeroRecords` with « Essayez un autre filtre ou une autre recherche. » once a search or filter leaves
nothing. A server table shows nothing while its first answer is pending (its skeleton does), nor after a
failed answer (`_triplanLastLoadFailed`: the page shows its error, #1694). A page that draws this message
itself passes `empty: false`: Leads (with « Effacer les filtres »).

Table layouts (visible columns, order, widths, sort, column filters, pins, page
size and zoom of `next*Cols` / `prototypeLeadsCols*` tables) are saved to the
account in `_crm_next_table_prefs_v1` (`CrmNextTablePreferences`), never in legacy
`_admin_prefs`, which `set_user_prefs` replaces wholesale. `collection-table.js`
sends a debounced patch of the changed keys (null removes one) to
`triplan_next_table_preferences`, and flushes on page hide; the server drops unknown
keys and empty choices. The page receives them as `TriplanNextConfig.prefs`, which
wins over the tab's sessionStorage copy, so an older tab cannot restore stale layouts.
These remain presentation preferences, not record values or drafts. See the
[shared collection layout contract](crm-ui-evolution/2026-11-23-collection-layout.md).

Rows and compact lists expose one built-in context menu through
`TriplanRowContextMenu`, backed by the same `TriplanNextActions` menu and entity
action catalog as workspace three-dot actions. Right-click and Context Menu /
Shift+F10 are equivalent; Shift+right-click retains the native browser menu.
Preserve nested communication actions, danger styling, keyboard navigation,
Escape and return focus. Load current scoped actions and retain every canonical
server check. Role action overrides in `CrmNextActionAccess` are an additional
restriction, not an authorization grant; hiding an item alone is insufficient.

### Staff management and personal pages — 23 November 2026

Users and Roles are collection/workspace consumers, not independent admin
layouts. Keep the shared table/list, toolbar/footer, typed record tabs, searchable
choices, role/status colors and responsive section behavior. Each section owns
its draft and header check/cancel controls. Retain production content and services:
staff identity/access, invitations, archive, credential operations, role labels,
team colors, admission, menu assignment/conflict resolution and action policy.
Fingerprints, locks and authoritative permission checks protect saves. Login
telemetry must not invalidate an unrelated identity draft. Administrator recovery,
self/last-active-admin, identity uniqueness and archived-account protections remain
unchanged; credential fields are never serialized into preferences or drafts.

Role action controls show Inherit, Allow or Deny for known catalog entries.
Inherit preserves the canonical behavior. An admitted role with an allowed or
inherited entry can supply that action under the existing OR-across-roles rule;
a denial on one role does not veto a separate admitted grant. The action still
requires its original admission/module/capability/record checks. Administrator
policy is protected. The staging option and enforcement are documented in
`CrmNextActionAccess`; production and field REST are unaffected.

My Profile is a compact current-account page with administrator-managed identity,
independent verified email/WhatsApp editors and the secure password-change form.
My Calendar is the established personal exception to the organisation collection:
calendar-only, assigned published/visible editions only, no organisation filters,
creation, drag/drop mutation or view switch. Its details use shared read-only facts,
section accordions/fullscreen and the stricter participant read boundary. Both
pages keep new-system presentation while canonical identity/security/assignment
services remain authoritative. See [personal-page contracts](CRM-NEXT-PERSONAL.md).

U74–U78 are the standing requirements. Test, rendered-review and deployment
status belong to the dated release notes; these rules do not assert delivery.

### Authoring components and row packing — 18 November 2026

Workspace grids expand the final card of an incomplete row into unused right-hand
tracks. Existing lead summary areas remain explicit; extension blocks declare
`--block-span` rather than a second layout algorithm. No dense CSS ordering or DOM
reparenting is used. Comments, Metadata and ordinary cards share the same heading
button and separate action controls. Contact channels use compact labeled cells
and country-name/dial-code choices. Edition header switches remain unboxed.

`CrmCreate.open(kind, options)` owns the four canonical create flows and supports
nested contact creation. `CrmConfirm.open(spec)` owns top-positioned confirmations,
reusing the existing behavior adapter with the new stylesheet. `CrmMediaLibrary`
owns public image selection, virtual folders and SEO editing; private comments
continue through the protected rich-media transport. See
[CRM-MEDIA-LIBRARY.md](CRM-MEDIA-LIBRARY.md) for scope and Google setup.

Destination authoring uses `destination-editor.js`, `destination-catalogues.js` and
`destination-videos.js` (video library, #1851) with the scoped `CrmNextDestinations`
adapter. Days, steps and lists retain editor nodes during reordering; keyboard moves provide the pointer alternative. Form
previews use the public renderer in a script-free, non-submitting iframe. Existing
local FAQ remains local until explicitly promoted. Public Bon à savoir rendering remains deferred. The visual booking form builder now
uses the existing four-layer model; see [booking form authoring](CRM-BOOKING-FORMS.md).

### Destination visual authoring — 19 November 2026

Destination and Edition headers use the [record heading](#record-heading--24-december-2026), whose
`workspace-header-toggle` cells keep their separating left border.
Block fullscreen temporarily hides the record header and fills the workspace
content area; exiting restores the preserved header, scroll and editor nodes.

Destination photos are compact Identity fields: show the saved image name and a
preview icon in view mode; edit mode adds change, crop, preview and remove actions
inside the field. Identity saves image choices and framing atomically with its
other fields. The video field remains hidden without deleting saved values.
On-demand lightboxes and crop wizards use actual public card renderers and styles
in inert, script-free iframe documents, preserving each device's public geometry.
Photo/crop Desktop uses a real 1440 px public viewport (tablet 768, mobile 375);
the form preview keeps its 1024 px desktop contract.
Image selection requires explicit non-destructive framing. The existing flat crop
remains the desktop/base value; optional tablet and mobile overrides inherit that
base when absent. Original attachments are unchanged. The crop wizard can hide
content overlays while retaining the real image bounds.

`CrmDevicePreview` is the reusable icon-only Desktop/Tablette/Mobile segmented
control with accessible names and widths of 1024, 768 and 375 px. Form previews
reuse it and a separate principal/secondary traveler selector. Both blank traveler
panels retain their inputs, but only the selected traveler is visible. The actual
public field configuration and mobile form padding apply; booking scripts and
submission remain disabled. The destination header's public-preview action opens
an authenticated, non-cacheable staging render in a new tab, including private
destinations, without publishing them. Edition/destination toggle groups align to
the right like numeric cells and retain their separating border.

Repeater insertion controls remain reachable at item boundaries by keyboard and
touch. Program day/item headers end with their accordion chevron. FAQ items use
the same pointer and keyboard reorder contract. Folder navigation shows immediate
children and supports dragging the whole folder row.

Group departure selection shares one calendar/list switch, selected edition and
availability data. Its entrance uses the common restrained pointer motion. Lead
reservation save/cancel actions belong in the Reservation block header and affect
only its fields; unrelated dirty fields remain dirty. First-tab opening and
last/all-tab closure reuse the fullscreen pane motion. The shared bulk-selection
bar appears without shifting the table; keyboard and reduced-motion paths remain
immediate. On Leads, its actions (Statut, Paiement, Envoyer, Plus) open the shared
record-actions menu and their result report floats just above the bar; see
[CRM-NEXT-BULK-ACTIONS.md](CRM-NEXT-BULK-ACTIONS.md). The Editions table uses the same bar and report
(Planning, Vente, Envoyer, Corbeille); its server preview opens in the shared confirmation, see
[CRM-NEXT-EDITION-BULK-ACTIONS.md](CRM-NEXT-EDITION-BULK-ACTIONS.md). Every lead shows « Origine de la demande »
(#706, read-only) after « Données complémentaires » when an origin was recorded; a trip lead's
« Fidélité » and « Groupe WhatsApp » cards are workspace blocks after it, and its
shop order opens from « Voir la commande » in the contact actions; see
[CRM-NEXT-LEAD-RECORD-EXTRAS.md](CRM-NEXT-LEAD-RECORD-EXTRAS.md).
An edition's « Groupe WhatsApp » block (managers only, not in the trash) spans the full
workspace width: link, organiser and sales pickers, customer invitations, follow-up counts, then
the « Voyageurs » and call-journal disclosures. Edition writes use the edition lease; per-traveler
writes use the lead's lease when its tab is open (`leadAction`). It refreshes through the heartbeat,
never a timer; see [CRM-NEXT-EDITION-WHATSAPP.md](CRM-NEXT-EDITION-WHATSAPP.md).
In a transport link, the + next to « Chauffeur » opens the shared creation wizard as « Créer un
chauffeur » and selects the new driver without losing the link's draft; see
[PRESTATAIRES.md](PRESTATAIRES.md) (driver creation).

### Record heading — 24 December 2026

Every record opens on the same card, modelled on the lead (#1727). From top to bottom: a round avatar (initials for a
person, an icon or a square photo otherwise), the name with its type badge and state badges, one grey line of facts,
and on the right the number with its copy button and « Autres actions »; then the contact and main buttons; then the
figures, with switches on the right. A part with nothing to show takes no space.

- `CrmNextRecords.head()` in `records.js` draws it; [its parts](crm-next-core.md#record-heading-1727) are the same for
  every type. Add no heading styles to a module: a new need is a new part of the builder.
- Badges say the type and the state. Facts go in the grey line, a value people compare goes in the figures.
- One filled button at most. Refresh, archive, history and rare edits go in « Autres actions ».
- The card follows its own width: up to 600 px the number joins the grey line and the figures take two columns.

### Row actions in tables — 25 December 2026

One presentation for every « Actions » column (#1743), in `styles.css`. The buttons are those of the bar above the
table: same size, border, corners and colours; 44 px on touch screens.

- The column is the last one, pinned on the right, titled « Actions », with
  `className:'table-actions-cell table-actions-N'`: N is the most buttons a row can show (1 to 3) and sets the width of
  the header and of the cells. No `width`, no style of its own in a module. An action the person may never do is not
  counted. The table's zoom enlarges the title, never the buttons.
- Its content is `<div class="table-actions">` with `.icon-button` elements, each with a `title`, an `aria-label` naming
  the row, and `data-admin-row-click-ignore`. A plain table or a narrow card uses the same wrapper.
- Order: the usual action first. The one that deletes, archives or cancels comes last with `.is-danger`: it stays at the
  right edge when a row lacks the others, and turns red on hover. No other colour.
- Opening the record is not an action: the row opens it (rule U73).

### Shared owners and extension points

Paths below are relative to the repository root. The build's runtime-owned file
set and dependency manifest remain authoritative for generated versus maintained
assets; preserve that distinction when updating a shared component.

| Concern | Existing owner | Consumer responsibility |
|---|---|---|
| Exclusive document and access boundary | `includes/CrmNext/Core/Renderer/CrmNext.php` (+ `TriplanCRM\CrmNextApp\Shell`), `includes/CrmNext/Core/Renderer/Views/crm-next.php`, `assets/crm-next/index.html` | Supply authenticated configuration, allowed navigation and real identities. Preserve the configured-staging boundary; never append legacy templates/assets. |
| Shell, theme and split layout | `assets/crm-next/shell.js`, `layout.js`, `account-menu.js`, `menu-nav.js`, `styles.css` | Bind the real route and entity actions. Header items and the mobile dock come from the saved menus ([CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md)). Reuse the icon rail, individual header surfaces, compact tool heights, pane gap, fullscreen return controls and the floating glass mobile dock (content scrolls under it; scrollers end with `--dock-space`, see [CRM-NEXT-MENUS.md](CRM-NEXT-MENUS.md)). Use semantic light/dark tokens for every state. |
| Collections and table tools | `assets/crm-next/collection-table.js`, `table-reorder.js`, promoted `vendor/table-*.js`, `vendor/export.js`; `workspace.js` is the Leads reference consumer | Supply the entity schema, stable IDs, server paging/filter/sort/count/export contracts and compact row content. Reuse configuration, pinning, sticky headers, search/filter workbench, carrying/insertion guides, middle scrollbar, selection and footer page-size/5% zoom controls. |
| Open records and responsive content | `assets/crm-next/tabs.js`, `tab-groups.js`, `tabs-extra.css`, `responsive-workspace.js`, `responsive-workspace.css`; current orchestration in `app.js` | Keep typed identity, per-record drafts/scroll, selected/open markers and request ownership. Reuse next-to-focus insertion, overflow menu, open-tab arrows, pointer/keyboard reorder, [tab groups](crm-next-core.md#groups-of-open-tabs) (tones `.tab-tone-*`, light and dark; teal stays the current tab's, red the bin's) and automatic inner/card reflow. Extend entity sections without replacing the shared layout. A module may redraw its card (`innerHTML`) and focus a control in it right away: when the layout wraps the card again it keeps that focus and the card's inner scroll. |
| Fields, choices and dates | `assets/crm-next/controls.js`, `controls-extra.css`, `calendar.js`, `format.js`, promoted dropdown/date/phone primitives | Supply real options, semantic status mappings, date availability and validation. Reuse fixed-search/scrolling-results pickers, native phone single selects, custom multiple selection, circular date/range calendars, switches, checkboxes and consistent date/time formatting. |
| Loading, empty states and feedback | `assets/crm-next/ui.js`, `records.js`, `styles.css`; the toast host in `app.js` | Select the matching component skeleton, preserving real table headers. Give an initially empty workspace loading geometry. Keep retry/empty/read-only/conflict states, server-confirmed feedback and success-only `PrototypeCopy.write()` acknowledgement. Do not use fixture-producing helpers as data sources. |
| Motion and segments | `assets/crm-next/vendor/motion.js`, `ui.js`, `segments.js`, `responsive-workspace.js` | Use the shared pointer policy and 150–220 ms range. New-tab/content transitions and meaningful reflow use 180 ms; keyboard/reduced-motion paths are immediate. Continuous CSS sizing is direct, reflow is position-only, and interruptions resume from the current pose. |
| Real data and independent workflows | `assets/crm-next/live-data.js`, `record-editor.js`, `payments.js`, `comments.js`, `live-rich-editor.js`, `workspace-actions.js` | Follow the existing lead/contact transport and draft patterns when adding typed adapters. Preserve server permissions, nonces, leases, revisions, confirmation, independent publish/save scopes, idempotency and uncertain-result recovery. Never reuse old page controllers or return synthetic success. |

`PrototypeWorkspace.setProvider({load, onRows, onError})` is the current Leads
collection boundary: requests carry paging, search, filters and sort; responses
provide rows plus real total/filtered counts. Another collection must preserve
these semantics rather than filtering one fetched page as the entire dataset.
Unsupported remote capabilities remain disabled. The shared table primitives
own presentation; an entity-specific schema or inline editor is content behavior.

Lazy scripts, styles and worker dependencies must use the shared CRM Next asset
URL helper and its deployment version. An unversioned dependency can retain an
older component in the browser even after the page entry has been updated.

All collection footers use the Leads presentation through the shared
`.list-pane .crm-table-footer` treatment, including Destinations and Evaluations.
Destination tables omit the Actions column; title/row opening and workspace actions
remain available. Schema-driven settings, exports and skeletons follow that omission.
Optional server fields must have explicit display, search and sort fallbacks;
unknown values remain unknown rather than being converted to zero.

`PrototypeTabs.sync({selected, newKey, onSelect})` updates shared tab navigation;
`newKey` identifies a genuinely new tab. Keep keyed tab nodes on ordinary data
refresh so focus and entrance motion survive. Record reads require per-key request
ownership: closing/reopening or switching away cannot let a stale response update
a newer record, remove its loading mask or overwrite its saved scroll position.

`TriplanResponsiveWorkspace.attach(host, {kind})` / `detach()` implement
the lead/contact/edition/destination block maps. Extend the shared map for a new record kind rather
than copying the engine. Preserve live form/module nodes. Before resize,
`PrototypeControls.beforeResize(host)` closes displaced floating controls without
stealing focus. Refresh through the existing visible-workspace heartbeat; error
retries and explicit Payzone reconciliation retain their separate purpose.

### Edition and Destination workspace continuation — 18 November 2026

Delivery is tracked in [PR #476](https://github.com/milnoir/triplan-crm/pull/476).
See its [scope and verification](releases/2026-11-18-crm-next-edition-destination-workspaces.md)
and the PR for exact-revision CI/deployment evidence. These refinements extend the same shared
components; production and the original workshop remain unchanged.

Related Lead → Edition → Destination links open deduplicated typed tabs inside
the current collection. Keep the route, filters, table state and pane profile;
resolve a missing relationship from the actual record instead of navigating to
an unrelated module. Each tab retains its draft, scroll and module nodes. Reopening
the current tab, receiving a heartbeat or changing container width must not replace
an active section form. Retained cards preserve their root node and responsive
attributes when their contents change, so resize observers and motion keep the
same targets. Ownership changes lock the retained form without discarding its draft.

The Edition header contains the start → end dates, destination link and shared
sale/featured switches. Confirm both enabling and disabling. Featured replacement
names the affected edition and claims every affected record; a pending context
read or write disables the switches. Cancellation restores the canonical state,
and an uncertain write remains locked until the existing recovery flow completes.
The separate Edition summary card is removed. Capacity keeps its existing editor;
one pen in **Réservation et tarifs** opens the combined price, advance, single
supplement, payment and option-override form. The workspace displays these values
without separate field pens. Inheritance is distinct from an explicit zero, and
the combined save retains scoped validation, context versions, leases and rollback.

The first Destination workspace uses `destination-data.js`, `destinations.js` and
`destinations-workspace.css` with the private staging `CrmNextDestinations` adapter.
It reads real identity, offer/payment, classification, logistics, content,
programme, lists/FAQ, providers, WhatsApp configuration and booking-form summary.
Initial section editing covers identity text/color, editorial content, logistics
text and simple lists. Media attachments, pricing/payment, taxonomy, programme/FAQ
and option structure, provider applicability, WhatsApp configuration and booking-form
schema stay read-only. This is an explicit initial scope, not full destination
editing parity. Each editable section owns its draft and guarded save; no old
controller or destructive full-form replay is used. Existing field names and the
shared REST/model schema remain unchanged.

Calendar navigation appears only in calendar view, never in table view (including
month/year archive scopes). Calendar sizing follows the space allocated by the shared panes. Coalesce size
notifications, skip unchanged dimensions and resize the existing calendar without
refetching records or rebuilding event sources. The overflow popup uses the browser
top layer, stays inside visual-viewport bounds and scrolls its own event list;
closing by keyboard or pointer restores focus to its trigger. Comments own one
shared card/composer surface, so entity hosts must not wrap them in another card.

### Shared workspace accordions and block fullscreen — 18 November 2026

U59–U60 and D33 extend the shared record layout for Leads, contacts, Editions,
Destinations and future record kinds. This is the required behavior; the
[release note](releases/2026-11-18-crm-next-workspace-blocks.md) separately records
implementation, verification and delivery status.

Use the actual rendered workspace column arrangement, including narrow desktop
split panes. In a single column, every visible registered content block becomes
an independent accordion. The record identity/header is excluded. Blocks start
expanded unless the account has a saved choice for this entity kind and section.
Metadata defaults to collapsed and remains collapsible in multiple columns.
Multi-column mode shows other content without changing those choices; returning to one
column restores them. If a remembered-collapsed block contains the active field
when entering one column, keep it open instead of hiding the focused edit.
Explicit collapse choices persist after tab close in the account-scoped
`_crm_next_workspace_sections_v1` preference. Narrow validated patches merge
individual kind/section booleans; never replace legacy `_admin_prefs`. Temporary
focus reveal, fullscreen and scroll state remain local to a typed record. This is
not personal block reorder/resize configuration. Native summaries and generated
workspace triggers share `accordion.css`, including hover/focus and touch sizing.

Every content block has an accessible expand/restore button, including on phones.
Block fullscreen fills the entire workspace content area and temporarily hides the record header;
it does not invoke browser fullscreen or replace the pane's own fullscreen control.
The original record header returns when the block is restored. Opening a collapsed block in
fullscreen temporarily reveals its content; restoring it preserves its previous
single-column collapse choice and the workspace's earlier scroll position. While
fullscreen remains active, preserve the block's own scroll through heartbeat
updates and controller reattachment; those updates must not jump back to its top.

Retain the original card, form, rich-editor and independent workflow nodes through
collapse, expansion, resizing and fullscreen. These presentation actions neither
save nor discard drafts. Hidden bodies leave the focus order; accordion controls
expose their expanded state and relationship to the body. Header actions remain
separate from the accordion trigger. Escape first closes an active nested popup
or dialog; otherwise it restores the fullscreen block and returns focus to its
expand button. A pane that closes on Escape (« Mon calendrier ») leaves that first
press to the block. Keep the same recovery behavior on pointer restore and interruption.

The permitted **Ajouter/Reprendre** comment action remains visible in the comments
header even when its body is collapsed. Keep it in the native summary's normal
layout flow so the sticky header retains it while a fullscreen block scrolls,
including on phones. Activating it reveals the body and focuses
the existing composer. Preserve rich content, mentions, attachments, draft guards,
permissions and the independent publish boundary. Never recreate a second composer
to support collapsed or fullscreen presentation.

Use the existing shared motion policy: interruptible 180 ms pointer transitions,
immediate keyboard and reduced-motion paths, with no replay on heartbeat updates.
Continuous pane resizing still belongs to CSS; changing disclosure or fullscreen
state must not introduce an animation per pixel or scale text.

### UI acceptance checklist

1. **Foundation:** reuse the owners above and U57. Check the entry/build manifest
   and `python scripts/build-crm-next.py --check`; no legacy presentation or dormant
   fixture transport may enter the runtime. Record any genuine layout exception.
2. **Domain parity:** map actual fields, permissions, related records, actions,
   validation and save boundaries. Verify enabled writes, ownership/conflicts and
   uncertain-result recovery against their real backend contracts. Preserve
   authoritative money, capacity, dates, status meanings and data scope.
3. **Shared behavior:** exercise table/list switching, sticky/pinned columns,
   reorder, filter/search/configuration, pagination and supported export scope;
   verify typed tabs, overflow, swipe, close/reopen and both pane orders/fullscreen
   returns. Check all block accordions against actual one/multiple-column changes,
   remembered choices and block fullscreen with the record header hidden until restore. Preserve
   drafts, independent composers, focus and each tab's scroll; keep the comment
   add/resume action available when its block is collapsed.
4. **States and accessibility:** inspect light/dark, empty/loading/error/retry,
   disabled/read-only/conflict and long/missing data. Check 375/768/1024/1440 px and
   narrow split panes, keyboard access, focus outlines, native phone controls,
   touch targets and reduced motion. Report unavailable device checks accurately.
5. **Motion and evidence:** test rapid interruption and real resizing, not just
   screenshots. Meaningful reflow may animate; per-pixel alignment changes and
   background updates must not create animation storms. Profile material motion
   changes against a baseline, run focused behavior tests and finish with the
   project Impeccable pass. Record actual evidence and limits in the release.

The existing `triplan-crm-ui` skill already routes future tasks to these owners
and standing rules. This foundation requires no new skill, framework or dependency.

## Historical production contracts and implementation notes

The remainder records production behavior and earlier presentation work. Preserve
its domain contracts where applicable, but its old themes, templates, paths and
styling instructions are not alternatives to the required CRM Next foundation.

Current manual WhatsApp management uses three compact cards: group link,
customer invitations and follow-up. The link spans both columns; invitation and
follow-up sit side by side and stack on narrow panels. Team invitations/admin rights
are a manual WhatsApp task, mentioned beside the link, with no CRM team action/settings.
Preserve drafts/focus through refresh, wrap labels, use existing tokens and 44 px
touch targets. The customer action requires template approval.
The invitation card states whether later confirmed/paid registrations are invited
automatically after the first bulk send. Recipient/follow-up rows and the lead
panel offer Envoyer le lien / Renvoyer le lien with scoped confirmation, including
the possible duplicate warning for uncertain outcomes. Show prerequisites beside
disabled lead actions; preserve open reports and focused controls on refresh.
Clicks show green as “Lien cliqué · adhésion présumée”,
never verified presence. Staff confirm presence or mark a lead to follow up.
Organiser/sales controls and history above comments remain.

The following eight-card description is the retired GREEN-API layout:
Edition WhatsApp management used eight cards in a two-column grid, stacking below
560 px of section width. Each card has an icon/title, a text-and-icon status pill,
a prominent metric, short report and a footer CTA. Presence verification is the
primary action; other cards use outlined actions. Empty/unassigned states are
neutral, confirmed states green, pending states amber and failures red. Invitation
clicks and observed post-invitation membership share a card but remain distinct metrics.
Missing leads, click details, staff errors and technical logs use native disclosures.
Invitations display Meta acceptance, approval/configuration prerequisites and a manual CTA.
Scheduled checks are report-only; bulk additions explicitly belong to sales.
Cards use compact 10–12 px insets, 20 px metrics, concise descriptions and 34 px
desktop CTAs (44 px on touch/narrow panels). They wrap long labels/errors and
align action footers within each row. Sales
assignment reuses `TriplanReservationDropdown`; lead overrides display inheritance.
Manual batch actions show edition scope before confirmation, retain keyboard focus
after refresh, and respect record read-only state. Phone targets remain 44 px.
Invitation clicks use a separate count/disclosure from confirmed membership.
Presence reports distinguish absent and unverified leads with dates/errors;
inspection has explicit pending/failure feedback and never adds a participant.
Native report disclosures preserve their expanded state and keyboard focus on refresh,
including focus on lead links. Existing permissions, confirmation dialogs and action
scopes are unchanged. The same grid serves standalone editions and split panels.

The destination editor uses a keyboard-operable Public / Non public switch with
a 44px label target and visible text state. It replaces the publication selector,
uses the existing publish/private/draft status contract and applies on Enregistrer.
The helper explains that public destinations remain listed without available dates.
Focus and reduced-motion treatment use the CRM tokens.

The destination table repeats this switch inside its existing Autres actions
popover, keeping the fixed action column compact. The text state accompanies the
switch; it saves immediately. Selected rows expose Visibilité with two explicit
bulk choices and the shared confirmation dialog. Pending controls are disabled,
results are announced, and failed destinations remain selected for review.

Shared table toolbars expose an export icon on desktop (768 px and wider), before
the rightmost creation action. Mobile headers omit export and retain the filter
control. The export popover offers CSV, Excel, Word, PDF and TXT. One native
dialog shows an all-pages checkbox (checked by default), an announced row count,
searchable column checkboxes with visible columns preselected, selection shortcuts,
progress and a single **Exporter** primary action. Unchecking the row scope shows
the current-page count against the filtered total and exports only that page.
The body scrolls while header/footer stay reachable; keyboard focus, Escape and
focus return apply. Phone controls use 44 px targets and the search field is
16 px. See [the export contract](ADMIN-DATATABLES.md#shared-export-wizard-2026-10-21).

Global object creation uses the shared blue **Créer** header button and a native
dialog with a step indicator, review, one primary action and a scrolling body.
`crm-create.css` loads after the shared CRM stack. Reuse its adapter-based wizard
for future object types; see [CRM-CREATION.md](CRM-CREATION.md). On phones, fields
stack and inputs stay at 16 px; header/footer actions remain reachable at short
landscape height. Visible focus, Escape, focus return and reduced motion apply.

Destination, activity and edition duplication uses the same dialog and one
**Dupliquer** primary action. Show the source name and only the fields that may
change: destination title/short title, activity title, or edition departure date
using the shared CRM date picker. Catalogue actions use a labelled copy icon;
edition panels and mobile swipe actions use icon plus text. Creation permissions
control visibility. Source configuration stays server-side; successful copies
open automatically in the existing record workspace. See [duplication contract](CRM-CREATION.md#duplicate-saved-objects-2026-10-14).
In CRM Next, « Renvoyer l’évaluation équipe », « Dupliquer » and « Annuler l’édition » sit in the edition record's
« Autres actions », and the rooming board is the record's « Rooming » section (#642); see
[CRM-NEXT-EDITION-ACTIONS.md](CRM-NEXT-EDITION-ACTIONS.md). A destination record's « Autres actions » offers
« Exporter PDF », « Dupliquer » and, in the trash, « Restaurer »; its « Prestataires » section has a list button for the
applicable providers next to the transport budget pen; the destinations list has « Corbeille » and the « Visibilité » selection
action (#644); see [CRM-NEXT-DESTINATION-ACTIONS.md](CRM-NEXT-DESTINATION-ACTIONS.md).

Saved desktop navigation joins the 44 px primary rail and navy secondary menu into
one sidebar, with 15 px rail icons, 12 px secondary icons and 30 px rows.
Collapsing reduces the secondary menu to usable icons; its expand control remains
visible and selecting another module preserves the chosen mode. The mobile drawer
uses the same connected layout and icon mode with 44 px touch targets.
The desktop header omits the navigation toggle, while
the **Créer** dropdown retains its downward triangle.

Shared table create actions use the same primary styling, 14 px horizontal
padding, 8 px icon gap and 13 px bold CRM font (Lato in the legacy CRM, Inter in CRM Next), while matching toolbar height.
Header, table, lead and creation-dialog primary buttons share the `--crm-r-sm`
corner radius (8 px by default), enforced in `crm-create.css` above legacy
square-button rules. Keep circular mobile navigation actions circular.
**Créer is always the extreme-right toolbar action**, after search, filters,
settings and refresh. Mark contextual buttons with `data-crm-table-create`;
shared chrome preserves the handler and gives the button/group the final flex order.
Destinations and Activities open the existing object wizard from this control.
Users and Roles share the datatable and Evaluations-style page tabs (in CRM Next, `/CRM/roles`
opens the same page on its Rôles tab, titled « Rôles », #661). Users has no
Actions column: rows open the shared split record workspace, with a keyboard name
button, identity details, role/status editing and credential actions. Its header
uses role pipeline pills with counts, synchronized with the Roles column filter.
Roles retains fixed-right Actions and native editing dialogs. Create stays rightmost.
Column menus use hover flyouts with a right-aligned chevron, keyboard/touch
support and viewport collision handling. Place **Ouvert** in the first visible
data cell after selection; editor initials precede that cell’s content. Shared table
settings offer saved per-table text/spacing zoom (80–150%), with a 13 px body/12 px
header baseline at 100%. Family disclosure controls stay circular. See
[ADMIN-DATATABLES.md](ADMIN-DATATABLES.md).
Pinned table sections use a persistent 3 px gray divider at their inner edge.
Right pins remain at the block's far right even with few visible columns; spare
space belongs to the middle section. Table workspaces fill their full available
height, with pagination at the bottom and row scrolling above it.
Transient information, errors, operation results and validation use the shared
floating toast presentation documented in [CRM-ALERTS.md](CRM-ALERTS.md).

Destination catalogue PDF layouts stay in inert HTML templates. Only the chosen
destination is mounted for export; canvas capture excludes the catalogue and
inactive layouts so the list actions remain responsive. The destination editor keeps
its standalone PDF source. Export errors restore the button and use the shared
notification service.

PDF export measures content in an isolated, fixed-width A4 document using only
the PDF stylesheet and fonts. It flows sections and programme items across pages,
checks descendant bounds against the footer, repeats continuation headings, and
preserves rich-text markup when an individual item exceeds a page. Photographs
use a real aspect-preserving canvas crop, because the renderer does not support
CSS object-fit. Departures belong with the first-page attributes; Options is
omitted from the PDF. The authenticated, nonce-checked image endpoint serves only
the selected destination's registered catalogue images from approved uploads
hosts, with local-file preference, bounded remote reads and image validation
(JPEG, PNG, WebP, GIF or AVIF, detected from the file's bytes, never its extension).
See [PDF verification](releases/2026-10-09-destination-pdf-layout.md) and
[AVIF photos](releases/2026-12-08-destination-pdf-avif.md).
The cover thumbnail is square. Programme text stays on the left with square
photos in a right-hand column; a day's photos accompany its opening text and
are not duplicated on continuation pages. The WhatsApp footer embeds its brand
icon as SVG so capture does not depend on an icon font. Fonts are loaded in
both the measuring iframe and the document that owns the capture canvas.
See [photo-column verification](releases/2026-10-09-destination-pdf-photo-columns.md).

---

The group-trip Payments summary includes a compact **Ajouter un justificatif**
disclosure when the server permits an unpaid family proof upload. Its labeled
native file picker states JPG/PNG/PDF and 10 MiB. The server-computed advance is
read-only in MAD, with family scope and immediate payment validation explained.
**Déposer et valider** is the primary action. It retains the file after errors,
disables repeated submissions while busy, announces progress, and focuses the
document link after success. Targets are at least 44 px; fields use 16 px on phones.
Successful staff uploads display an approved proof without another validation step.

Customer receipts awaiting sales review display **Paiement à valider** with the
shared compact amber badge (`#fff1d6` / `#80500d`) and an hourglass icon. The text
and icon distinguish the state without relying on color. Table/mobile badges,
payment panel and filter labels share the configurable payment-state registry.
The state is automatic and cannot be assigned through bulk or manual payment
controls; use the existing proof validation/rejection actions.

## Design Philosophy

| Aspect | Value |
|--------|-------|
| **Aesthetic** | Zoho-inspired dense enterprise UI |
| **Tone** | Refined enterprise SaaS |
| **Audience** | Travel agency professionals |
| **Language** | French |
| **Key trait** | Dark navy sidebar, high information density |

---

## Design Tokens

**Source:** `assets/css/admin/crm-theme.css` with compatibility aliases and
shared behavior in `assets/css/admin/crm-refined.css`.
**Rule:** Always use CSS variables — never hardcode.

The values below are the classic CRM's. CRM Next (`assets/crm-next`) defines its own at the top of `styles.css`, with
the dark theme's in the `html[data-theme="dark"]` block of the same file. Its chart, account avatar, switch, current tab
and status label colours are the `--crm-chart-*`, `--crm-avatar-*`, `--crm-switch-on`, `--crm-tab-ring` and
`--crm-tone-*` variables, listed with the nine label tones in
[Theme colours](crm-next-core.md#theme-colours-1301).

### Primary Colors
```css
--crm-primary:       #2563eb
--crm-primary-dark:  #1d4ed8
--crm-primary-light: #eff6ff
--crm-primary-ring:  rgba(37,99,235,.25)
```

### Semantic Colors
```css
--crm-success:  #16a34a
--crm-warning:  #d97706
--crm-danger:   #dc2626
--crm-info:     #0891b2
```

### Neutral Scale (Slate)
```css
--crm-dark:   #0f172a
--crm-800:    #1e293b
--crm-700:    #334155
--crm-600:    #475569
--crm-500:    #64748b
--crm-400:    #94a3b8
--crm-300:    #cbd5e1
--crm-200:    #e2e8f0
--crm-100:    #f1f5f9
--crm-50:     #f8fafc
--crm-white:  #ffffff
```

### Sidebar Navy Scale
```css
/* Primary rail */
background: linear-gradient(180deg, #1a2947 0%, #14223b 100%);

/* Secondary panel */
background: linear-gradient(180deg, #23385f 0%, #21365b 100%);

/* Active item */
background: linear-gradient(180deg, rgba(74,113,195,.95) 0%, rgba(66,103,179,.95) 100%);
```

### Typography

The staging CRM Next interface (`assets/crm-next`) uses **Inter**, the public website's
body/UI font, self-hosted in `assets/crm-next/assets/` at 400/500/600; heavier weights
resolve to the 600 face. `scripts/build-crm-next.py` rewrites Lato to Inter in bundled
vendor CSS, so the legacy sources under `assets/css/admin/` and the production CRM keep Lato.

```css
font-family: 'Lato', system-ui, sans-serif; /* legacy CRM */

/* Sizes */
12px        /* Dense base body */
0.82rem     /* Table cells */
0.77rem     /* Tabs */
0.68rem     /* Uppercase labels */
1.08rem     /* Page titles */

/* Weights */
400  /* Body */
600  /* Labels, buttons */
700  /* Headings */
800  /* Full name emphasis */
```

### Spacing
```css
--crm-shell-gutter:    0.65rem
--crm-shell-gutter-lg: 0.8rem
--crm-card-pad:        0.72rem
--crm-card-pad-lg:     0.82rem
```

### Border Radius
```css
--crm-r-sm: 6px
--crm-r-md: 10px
--crm-r-lg: 14px
--crm-r-xl: 18px
```

### Shadows
```css
--crm-shadow-xs: 0 1px 2px rgba(0,0,0,.05)
--crm-shadow-sm: 0 1px 3px rgba(0,0,0,.10), 0 1px 2px rgba(0,0,0,.06)
--crm-shadow-md: 0 4px 8px rgba(0,0,0,.08), 0 2px 4px rgba(0,0,0,.05)
--crm-shadow-lg: 0 10px 24px rgba(0,0,0,.10), 0 3px 6px rgba(0,0,0,.05)
```

---

## Component Patterns

### WhatsApp in record heroes

Retain the compact organiser dropdown, lead/edition WhatsApp icon, accessible
French labels, focus and read-only state. Current status follows the active manual
workflow: a tracked click means presumed adhesion; explicit sales reports confirm
presence or mark absent. No icon implies automatic provider verification. See
[manual group semantics](WHATSAPP-EDITION-GROUPS.md).

### Manual seat reservations

GroupTrip lead status headers use three compact cells: Statut, Avance and Place.
The Place cell uses the existing blacklist-style switch with Libre/Bloquée text,
a lock icon and a visible focus outline. Its 32px height matches the status and
payment controls on mobile. Blocking and releasing keep the individual-traveler
confirmation. The active lock badge sits beside the reservation time on mobile;
compact child rows retain the reminder beneath their identity without adding
trip or contact details. Desktop retains the badge beside the name.

The pipeline and quick filters include Place bloquée, a reservation shortcut
rather than an editable sales status. Payé hors capacité is retired from sales
controls and journey states; affected leads display En cours with their payment
attention banner retained. Internal capacity outcomes still guard late payments.

### Administration Workspaces

- Use `assets/css/admin/crm-admin-workspaces.css` for dense administration screens that combine headers, actions, forms, metrics, tabs, cards, and data tables.
- Add `data-crm-admin-workspace`, `crm-admin-workspace`, one page modifier, a compact `crm-admin-workspace__header`, and an icon-backed `crm-admin-workspace__eyebrow`.
- Desktop is the primary operating surface: keep two-column configuration grids where the data remains comparable, six-up operational metrics where labels stay readable, and sticky table headers inside labeled horizontal-scroll wrappers.
- Every workspace follows the same order: operational identity and primary action, optional navigation or metrics, filters, then the main data surface.
- At 1024px grids collapse progressively; at 767px forms and records become one column, controls grow to 42px, and horizontal data tables remain scrollable instead of shrinking their text.
- Page-specific CSS owns feature behavior. The shared workspace layer owns density, hierarchy, surface treatment, focus, table rhythm, and responsive fallbacks.

### Payment Override Disclosure

- Destination and edition payment overrides use progressive disclosure rather than an inheritance select.
- The closed state shows the inherited methods and source. The disclosure action is phrased as `Définir des moyens de paiement différents...`.
- Opening the panel preloads the parent methods and bank-transfer mode; saving stores an explicit override.
- A visible `Revenir à la configuration héritée` action removes the override and restores the parent values.

### Contenu du site

- Organize current pages, record/booking templates and shared elements separately.
  The current homepage is labelled Accueil; do not expose implementation versions.
- Keep stored field keys independent from the editor layout in `WebsiteContentEditor`.
  Use small native disclosure blocks with meaningful descriptions, a section jump
  control, grouped desktop page navigation and a mobile page selector.
- Search page names, block names, labels and current values without requiring accents;
  open matching blocks and restore their previous state when search clears.
- Preserve edits between page changes, show pending changes and submit only modified
  values. Keep save visible and the sticky search below the CRM header.
- Do not show technical field keys as helper copy. Explain conditional payment modes
  and point admins to the relevant record/options screen for operational values.
- CRM Next (#665, `website-content-page.js`, `website-content.css`): full width, the page list and the open page as
  two panes scrolling on their own when the page is 760 px wide or more (container width), one column with the page
  select below that. Blocks are cards on the shared accordion (its chevron and hover); the save bar stays at the
  bottom of the open page and above the mobile dock (`--dock-space`).
- Its rich editors reuse the page's fields: menu rows on one line when the field is 640 px wide or more (container
  width), stacked below; cards as closed disclosures numbered with their title; logos in an auto-fill grid with the
  image as the « Modifier l’image » button. Move and remove are `.icon-button`s with a named `aria-label` (44 px on
  touch screens), and each editor reads out its change in a `role="status"` line.

### Référencement (SEO)

- CRM Next (#665, `seo-page.js`, `seo.css`): full width, tabs as on the classic page. The overview cards fill the row
  (two per row on phones); the Search Console block and the completion list sit side by side when the page is 900 px
  wide or more (container width). Clicks and impressions get one small line chart each, with the readings table in a
  disclosure as the accessible view.
- Tables become one card per row below 640 px (container width), with each state labelled; states pair an icon with
  text. The backlinks table (eight columns) becomes cards below 900 px, two side by side when they fit. The SEO dialog
  shows the share image at 1.91:1. Targets are 44 px and inputs 16 px on phones.

### Notifications push

- CRM Next (#659, `push-settings-page.js`, `push-settings.css`): full width, one table row per CRM user with one box
  per lead type (aria-label « type · user »), the devices and « Enregistrer », which becomes primary while the row has
  an unsaved change. Platforms are labelled chips; an inactive device says « inactif » in words.
- Below 900 px of page width (container width) each user becomes a card: role beside its label, the lead types wrap
  as labelled boxes, the devices stack under « Appareils »; the save button fills the card below 640 px. While a row's
  action runs its buttons stay focusable (`aria-disabled`). Targets are 44 px on phones.
- Sitemap, llms.txt and robots settings: fields, the choices as a wrapping grid of checkboxes under a legend, then
  the actions and a status line under them (success and failure in text). The two AI measures get one line chart
  each, the top agents as a list and the daily table in a disclosure.

### Google Analytics 4 et chargeur de campagnes Meta

- CRM Next (#666 part 2, `ga4-loader-page.js`, `meta-loader-page.js`, `analytics-loaders.css`): full width, one card
  per step of the classic pages. Fields sit two per row from 640 px of page width (container width), one below; the
  dates of a GA4 load sit four per row from 1000 px.
- Progress is a thin bar under a live status line; the counts are four tiles (two per row below 640 px). « Arrêter »
  uses the danger button and only shows while a load runs; « Reprendre » only after a failure.
- The GA4 report table scrolls inside its own focusable region with a sticky header; numbers align right. Targets
  are 44 px and inputs 16 px on phones; buttons take the full width below 640 px.

### Simulateur de tracking

- CRM Next (#667, `tracking-simulator-page.js`, `tracking-simulator.css`, inside the loaders' `.al-*` frame): full
  width, two cards. The nine nodes of the tracking chain are numbered cards in an ordered list: one column below
  560 px of page width with an arrow down between them, two below 900 px, three above (container widths), with a
  chevron to the next card of the row.
- Each node and step shows its state as a pill with an icon and words (« Actif », « À vérifier », « En attente »,
  « Échec »), never colour alone; after a simulation a second « Test : … » pill marks the node. Server details are
  shown as sent, as text.
- The steps are one bordered list: state, label and detail side by side from 760 px of page width, stacked below.
  While a simulation runs the button stays focusable (`aria-disabled`). Targets are 44 px and inputs 16 px on phones.

### Tâches planifiées

- CRM Next (#668, `cron-audit-page.js`, `cron-audit.css`, inside the loaders' `.al-*` frame): full width, eight
  counters (amber or red tiles when failures, stale runs, failed or overdue actions are not zero), then one card per
  table: the job registry, WP-Cron, Action Scheduler and the run history.
- States are badges with an icon and words, never colour alone. A job's « Détails » is a disclosure row of
  `workspace-facts` (150 ms chevron, none under reduced motion); « Protégé » and « Réservé aux administrateurs » show
  their reason as text. Arguments and diagnostics are monospace text that wraps.
- Below 900 px of page width (container width, so a 1024 px window) each table row becomes a card with a small label
  above each value; the job, hook, test, arguments and diagnostic take the full row. Above it the hook column keeps at
  least 160 px. Tables page by 50 rows. A running test keeps the other run buttons focusable but `aria-disabled`; its
  outcome sits under the button. Targets are 44 px on phones; the header links and run buttons take the full width
  below 640 px.

### Employés (RH)

- CRM Next (#1368, `employees-page.js`, `employees.js`, `employees.css`): the shared collection table and workspace,
  like « Utilisateurs ». « Actifs » / « Anciens » segments, role and contract quick filters, no selection and no
  export; below 620 px of pane width the rows become the compact list.
- The file is a contact-shaped workspace: an identity card (status and role labels, « Confidentiel RH »), then
  « Informations personnelles », « Contrat » and « Paie » as `workspace-facts` with a pen each (check / xmark while
  editing), and « Documents » with a download link per file, a red trash button behind a danger confirmation, and
  the upload row (type, file, « Ajouter ») that wraps with the pane, not the window.
- Private values never reach the list; inputs use `autocomplete="off"`; dates read dd/mm/yyyy, amounts in MAD, the
  RIB in groups of 3, 3, 16 and 2 digits. Phone inputs are 16 px.

### Caisses (RH)

- CRM Next (#1373, `cash-page.js`, `cash.js`, `cash-data.js`, `cash.css`): the shared collection table and workspace.
  « Soldes » lists each person's running balance, largest first, with « À recevoir » / « À remettre » (pending),
  « Soldes de voyage » and an « Au-dessus » badge; amounts are right-aligned with tabular figures. Below 620 px of pane
  width the rows become the compact list (name, what waits, balance). « À confirmer (n) » lists the hand-ins addressed
  to the signed-in person, each with « Confirmer la réception » behind a confirmation naming the amount and the giver.
- Toolbar extras: a gauge icon button for the limit (administrators only; its label gives the current limit) and « + »
  « Enregistrer une avance ». The limit and the advance open in the shared dialog (rule U55); the advance dialog keeps an
  unfinished entry on Escape, the close button and « Annuler » behind a confirmation, and after an unclear answer locks
  the values and offers « Réessayer » with the same entry.
- A person's cash: an identity card (balance, pending in and out, trip balances, « Au-dessus du plafond », « Avance »
  for an accompagnateur), then « En attente de sa confirmation », « Soldes de voyage » and « Mouvements » (newest first,
  « Voir plus » by 30; cancelled lines struck through with their reason). Below 400 px the amount drops under the text.

### Paie des voyages (RH)

- CRM Next (#1371, `trip-pay-page.js`, `trip-pay.css`): a read-only page in the `.al-*` frame. The header has the
  « RH » eyebrow, the month switcher (‹ month ›, labelled buttons, `?month=` kept in the URL) and « Réglages ».
- Four counters (trips, pending, trip pay, commissions), then one card per trip: name and destination, dates and
  nights, « Définitive » (green) or « En attente » (amber), its alerts as text, the margin, percentage and share,
  a closed `<details>` naming the activities without a buy price, and one row per person (role, contract, paid
  nights, rate with « Tarif de la destination » or « Tarif personnel », trip pay or « Salarié », commission,
  total). A person without a contract type shows « — » and « Contrat à renseigner ». Amounts are right-aligned
  tabular MAD.
- « Réglages » opens below the header: the commission percentage and a filterable table of destination daily rates
  (one labelled input each). « Enregistrer » sends only the changed values with the version; a stale version shows
  the message and « Recharger ».
- Below 900 px of container width each pay row becomes a block with a small label above each value; targets are
  44 px at 760 px and below.
- The edition's « Bilan terrain » block adds « N activité(s) sans prix d’achat : hors commission des
  accompagnateurs. » to its alerts while the bilan is open.
- In the block layout below 900 px a number cell may wrap (#1372), so a long note such as « 10 % de 2 000,00 MAD ÷
  2 parts » stays inside its column.

### Relevés de paie et Ma paie (RH)

- CRM Next (#1372, `pay-statements-page.js`, `my-pay-page.js`, `pay-statements.css` over `trip-pay.css`): full width
  in the `.al-*` frame, with the same month switcher and the trip rows of « Paie des voyages ».
- « Relevés de paie »: four counters, a closed `<details>` naming the salaried accompagnateurs whose commission goes
  with the salary, then one row per statement in a table (blocks below 900 px). A row is a button with
  `aria-expanded` that opens the statement in one card below the list (`?user_id=` kept in the URL).
- The statement card: badge (« À valider », « Incomplet » amber, « Validé », « Payé » green), state lines with
  icons (approved by, transfer, écart, own statement), blockers as a warning list, the trips, « Primes et retenues »
  (a list with a remove button each, then one inline form: Prime/Retenue segmented radios, amount, reason,
  « Ajouter »), a tinted totals strip, the RIB, then one primary action. « Valider le relevé » asks through
  `CrmConfirm` with the person, month, total and pending trips; « Marquer payé » opens an inline form (date, reference,
  « Enregistrer le virement », « Annuler »). Errors show beside the action that failed, with « Relire le relevé ».
- « Ma paie »: one `<details class="card">` per month with the shared accordion chevron, newest open; the summary
  holds the month, trip count, state badge and total. Below 760 px the chevron stays on the month's line and the badge
  and total wrap under it; targets are 44 px and inputs 16 px.

### Paie des salariés (RH)

- CRM Next (#1375, `payroll-page.js`, `payroll-settings.js`, `payroll.css` over `pay-statements.css` and `trip-pay.css`): the
  frame, month switcher, rows, states and forms of « Relevés de paie ». Amount columns drop « MAD » (said once above the
  table) and end with a total row; an unknown amount is « — », never 0,00.
- « Du brut au net » is a table (element, base, rate, amount); below 640 px of page width the base and the rate move under
  the element's name.
- « Réglages » opens above the month in its own element, so repainting the month never touches a form being filled. A list of
  versions (« Complets », or the number of missing values in amber), then one form: empty fields say « À renseigner » in lists
  and nothing in inputs, with no example value anywhere. A version an approved month uses is read only, with a lock and the
  months.
- Accountant's sign-off (#1376): one line under each complete version, a flask and « Sans accord du comptable » or a green
  check and who approved it, with « Noter l’accord » (an inline form: name, date, test month) or « Retirer l’accord »
  (`CrmConfirm`) for an administrator. Until then a tinted « Mois de test » notice sits above the month.
- Payslips: « Bulletin de paie » in a locked person's card, « Télécharger le bulletin » in « Ma paie ». Both are links drawn
  as buttons (`a.button`), so the browser downloads the PDF itself.

### Disponibilités (RH)

- CRM Next (#1432, `availability-page.js`, `availability.css` over `pay-statements.css`, `trip-pay.css` and the `.al-*`
  frame): full width. « Mes disponibilités » has the « Personnel » eyebrow; « Disponibilités » the « Organisation »
  eyebrow, a native person select and the person's name and contract under the title. The month switcher is trip-pay's.
- Three counters (« Libre » green, « Pas libre » red, « Sans réponse »), then one card: the « Libre / Pas libre /
  Effacer » segmented radios (pay-statements' `psp-kind`) with « Jours sans réponse : libre », the calendar, and a sticky
  save bar with the changed-day count, « Annuler » and « Enregistrer ». Then « Historique des modifications » in a closed
  `<details>` with the shared accordion chevron.
- The calendar is a seven-column table (Monday first, weekends tinted). Each day is a button with its number and an icon
  plus a word (« Libre », « Pas libre », « — »), never colour alone; today has a filled number; a changed, unsaved day
  has an accent ring and dot and says « modifié, non enregistré » to screen readers; locked days are dimmed with
  `aria-disabled`. One day is in the tab order; arrow keys, Home and End move between days.
- Below 560 px of page width the word hides (still in the label) and the icon stays; days are at least 52 px high and
  controls 44 px at 760 px and below. The 409 notice and save errors stay beside the save bar with their recovery.
- Window and requests (#1434, `availability-requests.js`, styles in `availability.css`): an `.al-note` above the
  « Libre / Pas libre / Effacer » choice says until when the month changes freely, or that changes now go to the
  organisers; the save button then reads « Envoyer la demande ». A day a waiting request asks to change keeps its
  state and gets a dashed amber outline (and « demandé : … » in its label); the month is locked while it waits.
  Requests are rows in a card: a state badge (icon and word: amber « En attente », green « Acceptée », red
  « Refusée », grey « Retirée »), each day « avant → après » as in the history, the trip in an amber line with a route
  icon, actions right-aligned (full width under 560 px, 44 px at 760 px and below). The organisers' « Demandes en
  attente » card sits in the slot under the header of the month grid and of a person's calendar, with its count badge and the closing-day field
  (« Clôture le [15] du mois précédent », number 5–28, inline error); busy controls are `aria-disabled` so focus stays
  on them, and a decided request moves focus to the card title. Accepting a request on a trip asks first
  (`CrmConfirm`); refusing does not.

### Formulaires d’évaluation

- CRM Next (#650, `evaluation-forms-page.js`, `evaluation-forms.css`): full width, one tab per form type as the SEO
  tabs, with a dot (and screen-reader text) on a type with unsaved changes. No page title inside the page: the shell
  header names it.
- The journey card puts the WhatsApp workflow and the send time side by side when the page is 900 px wide or more
  (container width); the workflow switch is the shared `.crm-toggle`. The form editor and its live preview sit side
  by side (3:2) at 980 px or more, stacked below. The editor head (title, state badge, « Annuler »,
  « Enregistrer le formulaire ») is sticky inside the page's own scroll, static on phones.
- Questions are closed disclosures with their number, label and a kind badge (Note / 10, Texte, Masquée); an opened
  question stays open through a reorder or a save. Move, remove and add keep focus on the moved control, the next
  question or the new label. The preview's 1–10 scale wraps to five columns below 420 px. Targets are 44 px and inputs
  16 px on phones; motion stays within 150–220 ms and stops under reduced motion.

### Cycles de vie et workflows

- CRM Next (#664, `lifecycles-page.js`, `lifecycles.css`): full width. The lead types sit in a row of buttons above
  the tabs; both scroll sideways on phones and keep the chosen one in view. The draft status and the three actions
  share the tab row and wrap under it on narrow pages.
- « Cycle de vie »: the advance states as fields with up and down `.icon-button`s, the active order as a strip of
  numbered chips, then the status table, which becomes one card per status below 720 px (container width) with each
  check box labelled. Fixed rights (« Actif » of a used status) stay visible but disabled, explained under the table.
- « Workflows »: one numbered fieldset per stage, each automation a `.crm-toggle` switch with its state in text
  (« Activée », « En pause », « brouillon modifié »). The journal's runs are disclosures (name, state with icon and
  text, number, event, date). Targets are 44 px and inputs 16 px on phones; reduced motion removes the tab transitions.
- Workflow editor: settings in one wrapping row, the start conditions in a disclosure with shared labelled check
  boxes, then the step tools and zoom controls. The diagram is a native scroll area on a dotted `--field` background
  (56 % of the viewport height, 320–560 px; 300–460 px on phones); cards are 230 × 96 px buttons with a coloured left
  edge per kind, connection points of 12 px (a larger invisible hit area, wider on phones) and dashed « Non » links.
  Cards move with `touch-action:none`, so the empty area still scrolls by touch. The inspector is a 300 px column on
  `--field` beside the diagram, below it under 900 px of page width; the numbered step chips sit under the diagram.
  Selection and drag use shadows only (160 ms, removed with reduced motion).

### Clés API & intégrations

- CRM Next (#666, `api-keys-page.js`, `api-keys.css`): full width, one tab per provider then « Avis Google »; all
  tabs are one form. Sections are cards; each field's label sits beside its input when the page is 760 px wide or
  more (container width), above it below that. Each field's source is a small badge with text, never colour alone.
- Secrets are password fields with « Effacer »; values set only in `secrets.php` are read-only text. The Meta keys are
  one fieldset each (name, ad account, token, primary radio, remove); a removed key is dimmed until the save.
- The save bar is sticky at the bottom and above the mobile dock; its status line reads out the result. Targets are
  44 px and inputs 16 px on phones; tabs and save buttons take the full width below 640 px (container width).

### Finance

- CRM Next (#662, `finance-page.js`, `finance.css`): full width, one card per list (payment methods, then payment
  targets) with its count, then a table: slug, label, icon field with its preview on the left, « Actif », order and a
  red trash `.icon-button` named « Retirer … ». « Ajouter … » sits under each table.
- Below 720 px of page width (container width) each row becomes a small form: slug and label side by side, the icon
  on its own line, then « Actif », the order and the remove button; the labels become visible. A slug that a later
  row repeats gets an amber border and a line saying that row will not be saved.
- The save bar is sticky at the bottom and above the mobile dock, « Réinitialiser » then « Enregistrer »; its status
  line reads out unsaved changes and the result. Targets are 44 px and inputs 16 px on phones and touch screens.

### Options Triplan

- Use `assets/css/admin/crm-triplan-options.css` for the dedicated settings workspace.
- Keep one compact overview header followed by a sticky, horizontally scrollable section navigation.
- Group the page into payment, inheritance, site variables, CGV, and legal-notice landmarks with stable anchor IDs.
- Render payment methods and transfer processing as selectable cards, while preserving native checkbox/radio inputs and their existing POST names.
- Long editors remain full-width; payment and inheritance may share a two-column desktop row and collapse to one column below 1024px.
- The custom `/CRM/triplan-options` route must use native button markup and cannot rely on WordPress admin-only helpers such as `submit_button()`.
- CRM Next (#663, `triplan-options-page.js`, `triplan-options.css`): one tab per section (WhatsApp, Paiement, Variables du
  site, CGV, Mentions légales), each section a card and a native form with its own sticky save bar. Payment methods and
  transfer handling are choice cards over native inputs; the inheritance panel sits beside the payment form when the
  page is 1000 px wide or more (container width), under it otherwise. Short amounts and bank numbers keep a readable
  width (520 px at most). A tab with unsaved changes shows a dot with a text alternative. Targets are 44 px and inputs
  16 px on phones; tabs and save buttons take the full width below 640 px (container width).

### Cards
```css
border: 1px solid rgba(216, 224, 235, 0.95);
border-radius: 12px;
box-shadow: 0 6px 18px rgba(15, 23, 42, 0.04);
```

### Buttons
```css
min-height: 32px; /* 42px on mobile */
padding: 0.38rem 0.75rem;
border-radius: var(--crm-r-md);
font-weight: 600;
```

### Form Inputs
```css
min-height: 32px; /* 42px on mobile */
padding: 0.42rem 0.58rem;
border: 1px solid var(--crm-200);
border-radius: var(--crm-r-md);
```

### Status Badges
```css
border-radius: 999px;
font-size: 0.78rem;
font-weight: 700;
padding: 4px 12px;
```

### DataTables
```css
/* Header */ padding: 0.56rem 0.62rem; font-size: 0.75rem;
/* Body */   padding: 0.52rem 0.62rem; font-size: 0.78rem;
```

---

## Layout Dimensions

### Sidebar
```css
/* Expanded */  width: 230px;  primary-rail: 44px;
/* Collapsed */ width: 96px; /* Both icon columns remain visible. */
```

### Main Content
```css
@media (min-width: 768px) { margin-left: 230px; /* 96px in icon mode */ }
```

### Workspace
```css
padding: 0.55rem 0.65rem 0.7rem;
background: linear-gradient(180deg, #eef3fa 0%, #f4f7fc 100%);
```

---

## Responsive Breakpoints

| Breakpoint | Behavior |
|------------|----------|
| ≥1200px | Full 230px sidebar and dense multi-column workspaces |
| 768–1199px | 230px sidebar; complex grids collapse progressively |
| ≤767px | Floating bottom navigation and connected slide-out drawer, 44px navigation targets; drawer reduces to 104px in icon mode |

### Mobile primary navigation

Phones use the assigned menus' Mobile trees, combined across enabled roles.
Up to five targets fit in the floating light dock; the first creation group stays
central and overflow entries remain accessible under Plus. The active destination
has a tinted background, dot and `aria-current`. The full drawer stays available
through its configured toggle/recovery control. At 768px desktop navigation resumes.

The imported Leads slot uses a phone icon and an upward menu of the role's lead
types. Existing lead panels switch in place; separately rendered types navigate
normally. Submenus use icons above labels, bounded scrolling, Escape/arrow keys,
and dismissal on outside click/focus, selection or desktop resizing. The menu sits
above the sticky header and below drawers and full-screen record panels.

For imported administrator menus, Dashboard opens the four entries from the desktop
Analytics catalogue (Overview, Lead, Marketing and Sales). Salespeople (`commercial`)
go directly to Dashboard Sales; administrators with both roles retain the menu.
Other roles keep their existing dashboard link. The two bottom menus share dismissal
and keyboard behavior and cannot stay open together. Child dashboard pages highlight
their parent catalogue entry. This changes navigation, not dashboard access rights.

Configured create actions reuse the existing wizard registry. On phones their menu
opens above the bar, scrolls on short screens, and preserves return focus.
The dock has a translucent white background, dark icons and a 20px backdrop blur.
Content scrolls behind it; place 88px plus safe-area clearance inside list/table
scroll regions (or at the end of document content), never in a fixed blank footer.
Mobile Leads owns its viewport without the desktop `crm-table-viewport` class.
Exclude that workspace from the main content's document spacer as well; its
existing list scroll padding supplies the clearance after the pagination.
Raise the edition floating action above the bar. Drawers
and full-screen record panels take precedence over the bottom navigation.

## Accessibility And Interaction

- Editions and the personal calendar expose a calendar configuration gear with
  a saved **Jours fériés au Maroc** switch. Purple day backgrounds and named labels
  distinguish holidays from edition events. Religious forecasts show **Prévu**,
  a dashed marker and the full provisional explanation in a keyboard/touch popup.
  Phone labels have 44 px targets; Today retains its outline. See
  [holiday behavior and sources](EDITION-HOLIDAYS.md).

- Every CRM page has one visible `h1` in the top bar.
- The document language is French and a skip link targets `#crm-main-content`.
- Every interactive control needs an accessible name. Dynamic table controls
  may use `assets/js/admin/crm-accessibility.js` to derive a column and row
  label when the server markup has no explicit label.
- All keyboard-operable controls use the shared `:focus-visible` ring.
- Desktop controls remain compact at 32px. Mobile controls grow to 42px and
  navigation rows to 44px.
- Hover states must not move layout. Use color, border, or shadow changes.
- New animation must respect `prefers-reduced-motion`.
- Dense tables stay tables and scroll inside a labeled container on narrow
  screens; do not shrink text below readable CRM sizes.
- Booking leads on the Leads page are an explicit mobile exception: below 768px,
  use the compact three-line list plus reservation timestamp and 44px touch areas described in
  [ADMIN-DATATABLES.md](ADMIN-DATATABLES.md). The lead hero scrolls with its panel body.
  The list toolbar uses one flat 44px row with a single bottom divider, matching
  Editions. Its borderless pipeline label and filter action use 13px type; Create
  has a 32px blue surface inside a 44px button. Clear filters sits inline, without
  overlapping adjacent controls or the page header. Status/payment badges are 28px. Native
  controls keep 44px hit areas around these compact visuals. Status colors use
  semantic tokens with accessible text contrast; stored sex uses shared blue/pink
  icons and text alternatives. No search/refresh/configuration row appears on phones.
- Page layouts must be checked at 375px, 768px, 1024px, and 1440px.
- Editions align the desktop calendar controls to the right of the month slider,
  separated by a vertical divider in the same 44px row. The three control groups are
  filters with an active-group badge, an icon-only Calendrier/Tableau segmented pill,
  and refresh. The selected view uses a blue fill; arrow keys switch views. In table
  view these controls return to the page header, aligned right. On phones, they sit
  in a floating popover opened by a 56px vertical-ellipsis button at the bottom left,
  mirrored against the 56px creation button at the bottom right. No toolbar consumes
  calendar height. Destination search has a fixed 40px shell and 38px input so the
  list cannot compress the field. A dot signals active
  filters while this menu is closed. The filter popover uses the CRM searchable
  checkbox control in compact Statut, Accompagnateur and Destination disclosures.
  Selections combine with OR inside each group and AND across groups; Sans
  accompagnateur and Corbeille can be combined with other options. Table columns
  retain sort/pin/hide controls but have no filters; the header owns filtering.
  Table view additionally exposes the shared CRM departure date-range
  picker. The date range affects the table only; other filters and the selected view
  persist across breakpoints. Retired pipeline/payment-only controls are removed.
  Destination creation cards and pane controls remain desktop-only. Edition taps on
  phones open the shared full-screen record panel with Retour aux éditions. The entire record scrolls, including its
  hero and statistics, while save actions remain reachable. Calendar navigation keeps
  44px targets. Per the compact-calendar request, edition chips are a single 20px line,
  showing only the destination short name with ellipsis. Calendar dragging is disabled.
  Show at most three editions per day, then a small Voir plus link. It opens that day's
  complete edition list in a native dialog, with 44px record targets and a persistent
  Voir moins button. Closing restores the compact calendar and trigger focus.
  The calendar grid reaches both screen edges and fills the remaining viewport height,
  with no reserved bottom gutter. Crowded months scroll inside the calendar, including
  on short landscape screens. A compact row places fixed previous/
  next arrows around a horizontally scrollable month strip. Month pills are 30px high
  inside 44px tap targets, with no button padding above or below. Month chips show the
  selection; a year separator appears before each January, including the strip's start.
  Each month shows its edition count by departure month across all non-trash statuses.
  The visible range loads first, then the upcoming catalog, matching desktop. Cached
  months do not reload on every visit. Unloaded historical months show an ellipsis
  until their data is fetched; zero is displayed only for a fully loaded empty month.
  Horizontal swipes slide between months in 200ms (immediate with reduced motion),
  while vertical gestures scroll normally. A 56px floating plus button opens the shared
  creation menu above itself for administrators/organisateurs. Single creation opens
  the native dialog; multiple creation remains disabled pending its workflow.
  Require a date before enabling
  destination buttons. Use the CRM single-date picker inside the dialog, constrained
  to its width, rather than a native phone date input. Tapping a calendar day opens
  the same popup with that date prefilled; the plus starts blank. Creation starts
  Hors vente and opens the saved record for editing.
  The month slider, arrows, counts and floating plus are also available on desktop.
  Creation inputs have an explicit 44px height and 16px text, including the destination
  search field, to avoid inherited search styling collapsing the input on iPhone.

---

## CSS Class Naming

| Prefix | Usage |
|--------|-------|
| `crm-` | General CRM components |
| `lp-` | Lead panel components |

---

## Icons

Use **Font Awesome 6** (via Argon):
```html
<i class="fas fa-user"></i>
<i class="far fa-calendar"></i>
<i class="ni ni-settings-gear-65"></i>
```

---

## Do's and Don'ts

### ✅ DO
- Use runtime CSS variables from `crm-theme.css` and `crm-refined.css`
- Keep high information density
- Use French labels
- Prefix classes with `crm-` or `lp-`
- Use `minmax(0, 1fr)` for responsive grid tracks
- Add page-specific rules only when the shared refinement layer cannot express
  the behavior safely

### ❌ DON'T
- Hardcode colors
- Use Inter, Roboto, Arial
- Create low-density layouts
- Mix with website styles (`tp-*`)
- Remove horizontal table scrolling when it is required to preserve columns
- Use hover transforms that shift surrounding content

---

## Reference Files

| File | Purpose |
|------|---------|
| `assets/css/admin/crm-theme.css` | Runtime base, shell, DataTables, legacy modules |
| `assets/css/admin/crm-isolation.css` | Guards against global WordPress/theme styles |
| `assets/css/admin/crm-refined.css` | Final tokens, accessibility, density, responsive behavior |
| `assets/css/admin/crm-ui.css` | Historical renovation research; not loaded |
| `admin/views/partials/head.php` | Font loading |
| `assets/js/admin/crm-accessibility.js` | Dynamic accessible-name enhancement |
| `assets/js/admin/index.js` | JS helpers |

---

## Decision Log

Dashboard cards place filters, chart settings, date ranges and configuration actions
in the header. Use `crm-dashboard-switch` for segmented choices: the Lead dashboard's
solid primary active segment, visible pressed state and inset keyboard focus. All
header controls share `--dashboard-control-height` (36px desktop, 44px mobile).
Card-width container queries wrap controls below the title on narrow cards while
keeping the options menu beside the title. Filters query their own dashboard widget,
not the chart body. Evaluation facets follow the same heights in their card header.
This describes the current CRM's dashboards; a CRM Next card keeps one header line, see
[CRM-NEXT-DASHBOARDS.md](CRM-NEXT-DASHBOARDS.md).
Data-entry forms such as individual advertising expenses remain body content.

Single-room pricing uses the existing Options Triplan settings section, Destination
Offre et tarifs grid, and a full-width edition panel field. Each layer explains
blank inheritance and explicit zero; edition help shows the inherited source and
amount. The form builder labels the editable multiline notice `Information affichée
au voyageur`. Lead details show a compact read-only request/amount indication.

| Date | Decision |
|------|----------|
| 2026-03-24 | Zoho-style dense layout (13px base) |
| 2026-03-24 | Docked icon-only primary nav rail |
| 2026-03-24 | Collapsible sidebar (112px) |
| 2026-06-13 | Runtime stack documented; `crm-ui.css` marked historical |
| 2026-06-13 | Shared compact accessibility and responsive refinement layer |
| 2026-06-13 | 32px desktop controls, 42px mobile controls, 44px mobile nav rows |
| 2026-07-29 | Options Triplan reworked as a navigable, responsive settings workspace |
| 2026-07-29 | Shared desktop-first administration workspace layer and payment-override disclosure pattern |
| 2026-08-10 | Cron audit adds a compact daily WhatsApp setting, status metrics, dimension filters and a labeled horizontal detail table |


### Personal calendar and account controls — 2026-10-12

Personal Calendar is a read-only variant of the Editions template, using the same
calendar, mobile month gestures/day overflow and record workspace. Omit destination
pane, create actions, filters and view switch; preserve month navigation and refresh.
Personal edition details and their leads table expose values without mutation controls.
User roles/status use the shared Lead status dropdown styling, with checkboxes/radios
respectively. User and Profile phone forms use separate labeled code/number fields.

### Header and mobile menu manager — 2026-10-13

The desktop account dropdown uses an initial avatar, name/role summary and compact
icon rows for Profile, Calendar and Logout. Hide the header avatar below 768px;
the header no longer includes notification/settings controls.

The reusable Menu Builder lives under Configuration → Menus. Its page starts directly
with the table controls and menu records, without an introductory banner or badge.
Use the Leads workspace's flat layout: no outer page gutter or card shadow, one
compact toolbar (32px desktop controls, 44px phone targets), and a table filling
the remaining viewport with its own scrolling and fixed column headings.
Its editor has Header,
Desktop and Mobile tabs, a compact root preview, a nested tree and a focused item
inspector. Use the CRM searchable dropdown for icons/pages, segmented item types,
visible locked-entry badges and the shared table shell for menu records. Drag
handles support mouse/touch and Arrow Up/Down; explicit move buttons provide the
same operation. The lead workspace side panel keeps its title and save footer
visible, with independent tabs and unsaved-change handling. At narrow panel widths,
the tree and inspector stack using a container query. Phones use the workspace's
full-screen record pane and return button, with safe-area clearance.

Role panels select saved menus and show icon/target variants for union conflicts.
Mobile uses a floating light glass pill, 62px high and 12px above the safe area, with 44px
round targets. The central create target is blue; its plus rotates when its menu
opens. Submenus float above in a compact three-column grid of icons and labels.
Reserve 88px plus the bottom safe area inside scrolling content for this dock.
Use an opaque white fallback for unsupported blur or reduced transparency. More groups retain every role
contribution. Header custom actions coexist with Tasks and the desktop account
utility. Assigned URLs grant page access while each role retains one CRM admission
switch; existing action capabilities remain authoritative (see CRM-ACCESS.md).

Main and Marketing dashboard cost summaries share the same block body styling and
card-width KPI grid. The `ov_cpl` and `mkt_cpl` widget identifiers use that rule.

### Desktop edition table cells — 2026-10-14

Use compact pencil/save/cancel controls inside the selected cell, green staff and
light-blue repérage tags, and status-colored provider links. Small removal crosses
require a separate confirmation. Searchable team/provider dialogs use CRM tokens;
short status/link editors open beside the cell. Keep controls inside resized columns,
retain keyboard focus and drafts on error, and prevent refresh from replacing an
active editor. Desktop pipeline pills show upcoming status/date shortcuts with counts.
See [interaction contract](EDITION-TABLE-EDITING.md).


Edition table sales and dispatching cells use compact labelled switches, with green
for En vente/Sent and red for Hors vente/Not sent. Transport links use the same Oui/Non
control for Chauffeur partagé, in both the table editor and full record panel. Note
and unshared-driver icons sit beside the truncated provider name without adding a
badge row; hover titles retain the full note and capacity/cost details. Keyboard focus,
visible labels, disabled pending states and reduced-motion support apply.

## Planning indicators and tab-close containment — 2026-10-28

Unpublished planning: a 5 px red dot centered at the extreme left of calendar events,
plus tooltip/accessibility wording; team chips keep role colors and the existing
out-of-sale diagonal overlay. Bulk selection uses the Leads action bar, a scrolling
native review/result dialog and per-row status. Shared workspace tab close buttons
reset inherited padding/margins and use border-box sizing, preserving their 28 px
hover surface inside the tab without clipping keyboard focus.


### Task type builder (2026-10-30)

Tasks and Types de tâches are separate pages with direct navigation links.
The type-management page remains administrator-only.
The type catalogue and editor share CRM administration surfaces, searchable
built-in dropdowns, Font Awesome/color identity, labeled fields and move controls.
The editor stacks when its available content width is below 800px; field grids
stack below 560px, so the CRM sidebar cannot squeeze tablet forms. Creation keeps
its heading-style title, click-to-edit Description and compact type/priority/date
row; schema-driven specifications use a separated neutral surface. Archived types
remain readable on saved tasks. See [task contract](CRM-TASKS.md).


Task title rules use an optional plain-text structure, a searchable variable
picker and a structure preview. Automatically suggested titles remain editable;
manual edits stop updates until the user restores the automatic title. Creation
uses the Résumé placeholder, no title bottom border or focus outline, and extra space under the
empty Description. The shared built-in picker geometry lives in
`crm-shared-controls.css`: padded full-row hover/selection/focus, hidden scrollbars
with scrolling preserved, and theme-specific colors. Task statuses use semantic
color tokens plus icons/text. Assignee menus are 300px maximum viewport-constrained
width, with compact name/role rows on desktop and 44px touch rows on phones.


### Contact channels and compact section editing (18 November)

`contact-channels.js/css` (the CRM Next `contacts` module since #1117) owns the shared labeled-channel editor
and the linked-contact card; `lead-contact-link.js` makes it the Lead's canonical contact quick-access block
with Triplan's search, create and relink picker. `Identité` contains demographic identity;
`Contact` contains phones and emails. Select exactly one WhatsApp phone and one
communication email per nonempty collection. Empty collections explicitly remove
the communication target; do not fall back to account or historical lead values.
See [the channel contract](CONTACT-CHANNELS.md) for storage, legacy compatibility,
permissions and account-security boundaries.

The Lead quick editor changes the linked contact through its own claimed contact
session and Save/Cancel boundary. It uses the same record as an open Contact tab,
merges refreshed versions without discarding other drafts, and confirms relinking
only this lead. Ownership loss and uncertain writes keep drafts and require a
trusted reread. Repeater rows retain stable IDs, labels and selected targets.

Edition pricing uses the existing guarded section payload inline inside the
pricing card. Inputs show effective values; typing creates an override, while an
explicit reset restores inheritance. Zero remains an explicit override. Small
status indicators distinguish inherited/custom values without separate customize
checkboxes. Payment configuration follows the same distinction. Cancel restores
the display block without replacing shared accordion/fullscreen controls.

Group identity facts, booking-only additional answers and contact overview values
in compact responsive definition grids. Retain readable labels and wrap values;
do not create decorative subcards or force equal-height sparse text. Comments
keep the shared composer and always-visible header action.

### Independent section editing and common facts

`workspace-facts` (with the compatible `identity-read` selector) is the common
view-mode definition grid for Contact, Lead, Edition and Destination attributes.
Use a semantic `dl` with one `dt`/`dd` pair per cell, shared spacing and separators,
and wrapping values. Entity adapters may provide rich values without rebuilding
the layout. Contact phone/email editing groups each repeated item into a compact
box containing its label, recipient selection, value and removal action.

Section save/cancel controls live in `workspace-edit-actions` beside the heading.
The pen becomes a check while editing; the adjacent cross cancels that section.
Independent sections can stay open together. `record-editor.js` exposes
`saveFields(fields)`, `cancelFields(fields)` and scoped `dirty(fields)` for Lead
and Contact drafts, preserving unrelated pending fields and existing lease/version
guards. Destination authoring retains separate forms and baselines per section.
Writes sharing one record remain serialized. A lease keeps the highest revision it has
seen: server revisions only grow, so a presence poll answered after this page's own
save cannot put back the older revision and mark the record as changed (#1000). A
change by another user raises the revision and still marks it. Uncertain writes do not close drafts
or retry automatically. The Lead/Contact record-wide fallback uses header icons;
there is no bottom save toolbar. Dedicated transaction/creation dialogs retain
their own task-level submission boundary.

Creation mode switches use the existing segmented component at full width.
Contact and destination choices expose their search input and real result state,
with keyboard selection, bounded paging, cancellation and stale-response guards.
See U66–U67 and the destination/media component contracts for nested controls.

### Destination collection and booking forms — 19 November 2026

The Destinations page uses the shared collection/workspace layout and all twelve
production columns. Reservation forms use one reusable editor for global, product,
destination and edition layers. Header save/cancel, sparse inherited properties,
record claims, conflict handling, public draft previews and keyboard ordering are
mandatory; see [CRM-BOOKING-FORMS](CRM-BOOKING-FORMS.md). Practical destination lists
are one column. Repeater insertion responds to the boundary only, with explicit
keyboard/touch alternatives. Public-style program display and media file-to-folder
dragging extend the same authoring components.

## Performance cards — 2026-11-18

The classic dashboards only. CRM Next follows [Figures](CRM-NEXT-DASHBOARDS.md#figures-1780) since 25 December 2026.

Overview and Marketing share three metric rows (acquisition, paid-lead performance,
advertising costs); Sales shares the commercial metrics plus received leads and CSAT.
Use one date picker, titles and values only, without cohort switches or explanatory
subtitles in these blocks. The user's visual reference supersedes the initial flat-cell
design: use white Acquisition, Ventes and Budget panels, muted bordered metric cards,
soft blue conversion cards and solid blue unit-cost cards. Use existing CRM tokens,
left-aligned uppercase labels, bold values and French number formatting. Ventes uses
four cards on one desktop row; Sales uses six on one desktop row. Below 620 px of
card width, retain reading order in two columns; Acquisition conversion spans both.
No GA4 source paragraph or tooltip appears in the summary, including provisional
periods. Coverage details remain on the costs detail page; null values stay dashes.
Keep request failures and mixed-currency safety states. The shared range picker
supports keyboard dates/presets and a scrollable mobile panel. Page eyebrows and
Overview navigation subtitles remain omitted on these three pages.
