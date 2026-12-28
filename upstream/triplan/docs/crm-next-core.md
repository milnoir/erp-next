# CRM Next shared core

CRM Next (`assets/crm-next`) is split into a **shared core**, optional **generic modules**, and
**Triplan** code (#1017). Another CRM Next application (ERP Next) copies the core and the modules it
chooses byte for byte, then writes its own application files on top. Triplan behaviour is unchanged by
the split: each step was compared against the golden reference (`tests/browser/crm-next-golden/`).

The source of truth for the boundary is [`assets/crm-next/core-manifest.json`](../assets/crm-next/core-manifest.json).
It also places each module's styles and scripts in a project's shell ([Module shell lines](#module-shell-lines-1304)).

## Boundary

| Part | What | Rule |
|---|---|---|
| Core | The neutral shell (`shell.html`), the record workspace (`workspace-host.js`), layout, tabs, tables, record editor, presentation helpers, the three host files, shared styles, vendor libraries, fonts and icons | Reaches only core files |
| Modules | `rich-editor`, `media`, `comments`, `tasks`, `users`, `menus`, `personal-pages`, `dashboards`, `calendar`, `contacts`; `legacy-names`, Triplan's compatibility module of the earlier global names, which no other module lists in its `uses` ([Neutral names](#neutral-names-1187)) | Reach the core, their own files and the modules listed in `uses` |
| Triplan | Everything not listed: `app.js` (Triplan's kinds, pages and workspace part), its parts of `index.html` (in `scripts/build-crm-next.py`), lead list (`workspace.js`), lead/contact data (`live-data.js`), editions, destinations, activities, providers, evaluations, its contact kind and contacts page (`app.js`) and list columns (`contact-segments.js`), its record types (`record-types.js`), wishlists, booking forms, field app, payments, loyalty, `triplan.css`, `triplan-mark.svg`, `triplan-icon.png` | May use anything |

"Reach" means naming a global another file defines (`window.X =`, `globalThis.X ||=`, …) or loading
another bundle file by name (`'vendor/x.js'`). The lead list stays Triplan in this phase: it is built on
Triplan's lead model. Triplan's contact kind and contacts page, built on Triplan's contact model, replace the
`contacts` module's own; the module's list (`contacts-page.js`) shows Triplan's columns through the hook
`contactsPage`.

## Extension points

Core files never name an application global. They reach the application through three core files that
load before every other script:

- `hooks.js` → `window.CrmNextHooks`: `provide(name, value)` and `get(name)`. A core or module file reads a hook
  when it needs it and keeps its own behaviour when nothing is provided. [Hooks](#hooks-1297) lists every hook,
  its value and what happens without it. Core and module globals have neutral `CrmNext*` names; Triplan's compatibility module `legacy-names` keeps their
  earlier names for Triplan's code (see [Neutral names](#neutral-names-1187)).
- `transport.js` → `window.CrmNextTransport`: `read(action, values, signal, method, options)` (the
  admin-ajax envelope: nonce, same-origin check, `{success, data}`, uncertain-write rule; options `nonce`,
  `keepalive`, `write`, `timeout`, `object` and `messages`, see [Requests](#requests-1187)),
  `presence(operation, payload, options)` and `unavailable()`.
- `host.js` → `window.CrmNextHost`:
  - record kinds: `kind(name, spec)` with `default`, `prefix`, `textId`, `icon`, `label`, `shape`,
    `scoped`, `access`; `kindOf(key)`, `idOf(key)`, `keyOf(id, kind)`, `recordId(id, kind)`, `spec(kind)`;
  - pages: `page(name, {match, mount, list, width, storageKey, opens, closed})` in priority order, `pageSpec(name)`,
    `defaultKind()`, `lifecycle({before, after, fallback})`, then `start(fallback)`;
  - services: `notify`, `modal` + `bindModal`, `confirm`, `confirmDiscard`, `safeHref(value, base)`,
    `scriptLoader({error})`, `loadStyle`.

- `workspace-host.js` → `window.CrmNextWorkspace`: the record lifecycle (tabs, open, render, save, close, guarded
  actions, the row context menu, navigation, the create menu, the home and pending pages, click delegation),
  driven by the kind specs. See [Application contract](#application-contract-1094).

An application registers its kinds and pages in its own entry file (Triplan: `app.js`) and calls
`start()`.

### Hooks (#1297)

Every hook that a core file or a generic module reads, with the value it expects. The application provides a hook
with `CrmNextHooks.provide(name, value)` when its file loads, before the page starts. The core checks keep this table
complete: `build-crm-next.py --check-core` and `tests/jest/crm-next-core.test.js` fail when a core or module file
reads a hook missing from it, or reads one through a name that is not a literal string. A name ending in `<…>` covers
every hook with that prefix.

| Hook | Read by | Value | Without it |
|---|---|---|---|
| `tone` | `controls.js`, `collection-table.js` | `value => tone`: the label tone of a status or payment value the core does not know. A tone is one of `grey`, `green`, `amber`, `red`, `blue`, `cyan`, `violet`, `orange` and `teal`; Triplan's status names are aliases ([Theme colours](#theme-colours-1301)). | Grey (alias `new`) for a status label; a filter option has no tone. |
| `rowRecord:<region id>` | `row-context-menu.js` | `row => ({kind, id})` or `null`: the record behind a table row of that region (`CrmNextWorkspace.region(name, id)`). | The menu reads the row itself (its `data-id` or the table's row data). |
| `recordEditor:<kind>` | `record-editor.js` | What a record lease edits for the kind: fields, links, choices, rules and saves. See [Record types](#record-types-1187). | No editable field. The contacts module provides `recordEditor:contact` itself when the application gives none. |
| `workspaceLayout` | `responsive-workspace.js` | `kind => ({anchor, blocks: [[name, selector], …]})`, or `undefined` for the built-in sections. See [Application workspace sections](#application-workspace-sections). | The kind's built-in sections, if any. |
| `departureCalendar` | `vendor/reservation-dropdown.js` | `{mountDeparture(host, options)}`: a departure calendar beside a date dropdown. | No calendar. |
| `mobileTable` | `vendor/table-core.js`, `vendor/table-chrome.js` | `{isMobileTable(dt), mount(dt), setLoading?(table, loading), syncSelection?(dt)}`: a table shown as a mobile list. `setLoading` returns `true` when it showed the loading state itself. | The table stays a table, with its own loader. |
| `tableDecorator` | `vendor/table-core.js`, `vendor/table-chrome.js` | `{mount(dt), setLoading?(table, loading)}`: called after the table chrome. `setLoading` returns `true` when it showed the loading state itself. | The table's own loader. |
| `recordPanels` | `vendor/table-core.js` | `{copyId(button, status), bindActionMenu(button, menu)}`: a row ID's copy button and the bulk-action menu. | The clipboard copy of a row ID and the plain bulk-action menu. |
| `contactsPage` | `contacts` module: `contacts-page.js` | The contacts list: `{noun, key, prefs, statusField, statuses, flags, export, list(input, signal), counts(signal), columns(helpers), reach(row), facts(row), canCreate()}`. | `contact-host.js` provides the module's own list (ID, name, phone, e-mail, city, creation date). |
| `calendarPalette` | `personal-pages` module: `personal-pages.js` | `row => ({backgroundColor})`: the colour of an edition on the personal calendar (`row.statusCategory` is set). | Red when cancelled, green when ended, else the row's `color` or teal. |
| `personalPages` | `personal-pages` module: `personal-host.js` | `{route(), styles}`: `route()` returns `{page, …}` to show the current route as a personal page, or `null`; `styles` is `{[page]: [stylesheet, …]}`. | Only « Mon profil » and « Mon calendrier ». |
| `taskItems` | `tasks` module: `task-page.js`, `tasks.js` | `{column, count({resolved, total}), title}`: what the application calls the items of its automated tasks (`tasks.workflows`): the list's column, the counter on narrow cards and the record's block. Triplan: « Éditions ». | No column; the counter and the block say « éléments ». |
| `usersDirectory` | `users` module: `user-host.js` | `{page, list, skip, create, submit, hint, data()}`: a directory of some users on the application's own route. See [Entry file](#entry-file), step 4. | The users page shows every user. |
| `mediaCropPreview` | `media` module: `media-crop.js` | `(stage, {record, variant, html, onReady, onError}) => viewer`: the public card around a photo being cropped. The viewer has `update(record)`, `setContent(visible)`, `setDevice(device)`, `geometry()` and `destroy()`. | The plain photo. |
| `dashboardData` | `dashboards` module: `dashboards.js` | `{context(page, options), block(page, block, filters, options), save(page, patch, version, options)}`, each returning a promise of the server's answer. | The module's `dashboard-transport.js` (`CrmNextDashboardData`). |
| `dashboardRenderers` | `dashboards` module: `dashboards.js` | `{[kind]: {html(payload, helpers), bind?(content, {id, payload})}}`: block kinds the application draws. `helpers` are `{id, title, esc, t, number, date, empty}`; `bind` may return a cleanup, called before the next paint and when the page closes. | A block of an unknown kind shows the empty state. |

## Application contract (#1094)

The core runs the record lifecycle; an application describes its records, pages and extras. Everything below is
what an application's files provide. Triplan's are `app.js` and its parts of `index.html`.

### Shell

`shell.html` (core) is the neutral page: the core styles and scripts in load order, the renderer tokens
(`<!--TRIPLAN_NEXT_BOOTSTRAP-->`, `<!--CRM_NEXT_I18N-->`, the brand tokens), an empty menu, an empty heading and
the core regions: `#sidebar` (`.expanded-nav`, `.rail-nav`), `.crm-header` (`.page-title`, `#global-search`,
`.header-actions`), `#dashboards-page` (full-width pages), `#split-layout` with `.list-pane` and `#workspace`
(`#record-tabs`, `#record-content`, `.save-bar`), `.mobile-dock`, `#modal` and `#toast`. Its static texts are
the core dictionary's shell entries. An application's shell is this file with its own parts added:

- after a core line, the styles and scripts of the modules it chose, as `core-manifest.json` places them
  ([Module shell lines](#module-shell-lines-1304));
- after a core or module line, its own styles and scripts; its entry file comes last, after the modules' entry files;
- in place of a neutral part, its menu, heading, collection markup and region labels.

`scripts/build-crm-next.py` writes Triplan's `index.html` this way (`compose_shell()`: every module, `SHELL_AFTER`,
`SHELL_REPLACE`); each line named must appear once, and `--check` fails when `index.html` differs from the composition
or when `shell.html` loads a non-core file. A list page needs no markup in the shell: `CrmNextWorkspace.region(name, id)` adds its collection
region to `.list-pane` when the shell has none.

### Module shell lines (#1304)

A project's shell is composed from `shell.html` and `core-manifest.json` alone; Triplan's `index.html` is only one such
composition. Each module of the manifest lists the files its shell loads in `shell`, under the line of `shell.html` they
come right after: a file the core shell loads, or a token on its own line (`<!--CRM_NEXT_I18N-->`).

```json
"tasks": {
  "files": ["task-host.js", "task-center.js", "task-center.css", "tasks.js", "…"],
  "shell": {
    "presentation.css": ["task-center.css"],
    "menu-nav.js": ["task-center.js"],
    "workspace-host.js": ["task-host.js"]
  },
  "uses": ["comments", "rich-editor"]
}
```

- Files under one line load in the order listed. When several modules name the same line, their files follow the module
  order of the manifest's `shellOrder` (it decides the order of the entry files, so of the pages and kinds, and differs
  from the order of `modules`). A module with a `shell` must be in it.
- A `.css` file becomes a `<link rel="stylesheet">`, any other a `<script defer>`.
- A module's other files load on demand: a script names them (`script()`, `style()`, the assets cache).
- `compose_project(shell, manifest, modules, after, replace)` in `scripts/build-crm-next.py` composes it: the modules' lines,
  then the project's own files, each after a line of that result, then its markup in place of neutral parts. It returns
  the page and the problems found.

The checks refuse, with the reason: a `shell` line that `shell.html` does not have exactly once, a placed file that is not in
the module's `files` and a module missing from `shellOrder` (`--check-core`); a core or module file in the project's own
lines (`compose_project()`); a module file that is neither in the module's `shell` nor named by a script (`--check`).
`tests/jest/crm-next-core.test.js` and `crm-next-triplan.test.js` repeat these rules on the manifest and Triplan's `index.html`,
because the server tests run Jest and not the Python checks.

### Entry file

The entry file loads after the core and the modules' entry files. It registers, then starts:

1. **Kinds**: `CrmNextHost.kind(name, spec)`. Exactly one kind is `default: true` (tab key = bare numeric id).
   Spec fields read by `workspace-host.js`:

   | Field | Meaning |
   |---|---|
   | `icon`, `label`, `shape`, `prefix`, `textId`, `scoped`, `access` | Tab icon, workspace label (`Fiche {label}`), loading skeleton (a shape, see [Record types](#record-types-1187)), key prefix, string ids, record-scoped rights, users/roles |
   | `ensure()`, `setup()` | Load the kind's scripts once; prepare shared state before each open |
   | `load(id, options?)` | The record (`options` only from the row context menu) |
   | `companions(record)` | The records that open with it in one [group of tabs](#groups-of-open-tabs): `{name, tabs: [{id, name}]}` of the same kind, its own tab included, in order; `null` when it opens alone |
   | `loaded(record)`, `render(record)`, `rendered(record)` | After the load; the record's HTML; after the record modules are placed |
   | `mount(record, api)` | Place record modules: `api.attach(name, selector, create, update)` mounts once and moves the same node back on each render; `api.key`, `api.kind`, `api.modules`. A module's `onChange` calls `W.sync()` then `W.idle()`: a render held back while it was saving runs when it is free |
   | `editor()` | Data API for a record lease (`TriplanNextEditor.create`); without it the kind has no lease |
   | `editorLoaded(key)`, `heartbeat(key)` | After the lease loads; on the lease heartbeat of the selected record |
   | `keep` | `true` (hold re-renders while a record module has a draft) or `keep(key)` |
   | `dirty(key)`, `busy(key)`, `leave(key)` | Unsaved work outside the modules; an action running; closing the selected record (`false` keeps it) |
   | `guard(key, callback, options)` | Replaces the lease's `runAction` for guarded actions |
   | `acted(key, result, editor)` | After a guarded action: refresh what it touched |
   | `saveScope`, `validate(key, editor, fields)`, `confirmSave(key, editor, fields)` | Fields a `[data-record-save-actions]` block saves alone; `false` (or a promise of `false`) stops a save |
   | `create` | `{target: [page, query key], defaults(), ready(), load(), url(url, result), created(result)}` for « Créer » |
   | `headerMenu`, `actions(record, ref)`, `free`, `run({key, action, ref, record, items})` | « Autres actions » on the record heading (`true`, or a function of the record); row context menu items after « Ouvrir » and « Copier »; actions never hidden by `config.recordActions`; running one on the open record |

2. **Pages**: `CrmNextHost.page(name, spec)` in priority order. `match()` and `mount()` as before, plus the pane
   description `layout.js` reads: `list` (« Liste des {list} », default « fiches »), `width` (default pane width,
   default 720) and `storageKey` (an older session key holding the saved width), and `opens(query)`, the kind the
   route opens in a tab (its loading skeleton shows before the page mounts). The core registers `home`.
   Every page that opens a linked record needs `opens`: the record the address names leaves it when it closes, so
   that a reload does not open it again (#1713). The workspace does it for every kind, with `replaceState` (no new
   history entry), and the skip link follows. It asks `opens` which parameters name a record: those that open one on
   their own (`opens({contact_id: '7'})`), so `opens` depends on the query it is given and on nothing that changes
   while the page is open. They all leave together; the other parameters stay, and closing a record the address does
   not name changes nothing. `closed(url)`, optional, completes that address before it is written, when the server
   took something else from the record: Triplan's leads page adds the lead's list (`tab`) and its contacts page the
   contact's type (`segment`), so the reload shows the same list and asks for the same right.
3. **Workspace part**: `CrmNextWorkspace.extend(part)`. A value (`scriptError`, `skip`, `navigation`,
   `navAttributes`, `conflicts`, `options`, `placeholder`, `filters`, `pending`) comes from the first part that
   defines it; a callback runs for every part: `header()`, `boot()`, `sync(editor, dirty)`, `background(key,
   session)`, `refreshed(key)`, `beforeOpen()`, `saving(key, saved, fields)`, `saved(key, saved, fields)`,
   `selected(selected, opened)`, `prepare(content, record, kind)` (before the core enhances the record's
   controls: fill what the shared pickers read), `enhance(content, record, kind)` (after it),
   `validate(key, editor, fields)` (after the kind's own `validate`; `false` stops the save), `forget(key)`, `step()`, `home()`,
   `interacting()`, `busy(key)`, `unsaved()`, `click(target, event)` (`true` when handled) and `actions`
   (`{name: (button, record) => …}` for the application's `data-action` values).
   The workspace dispatches every `[data-action]` click. A name nobody registered shows « Action en cours de
   raccordement », so a page registers its own buttons, « Réessayer » included, when it mounts:
   `CrmNextWorkspace.extend({actions: {'retry-notes-page': () => { void ready(); }}})`, never with a click listener on
   `document`. A listener on one element keeps its button if it calls `event.stopPropagation()` (#1625, checked by
   `tests/jest/crm-next-action-wiring.test.js`).
   A record re-render held while the user interacts (a focused record field, an open dialog or menu, a part's
   `interacting()`; `CrmNextWorkspace.defer()` holds one by hand) shows at the next `focusout` or dialog `close`.
   A primary pointer press counts as interacting from `pointerdown` until its `click` (#1516): pressing a button
   blurs the focused field, and a re-render before the release would take the button off the page, so the browser
   would drop the click. A press with no click ends at `pointercancel`, `contextmenu`, the window's `blur`, 1 s
   after `pointerup` (a tap blurs the field after it) or 10 s after the press. Modules need no `mousedown` guard
   of their own.
4. **Hooks** the modules read: `personalPages` (`route()` showing another route as « Mon profil » or
   « Mon calendrier », `styles: {page: [stylesheets]}`); `usersDirectory` (a directory of some users on the
   application's own route: `{page, list, skip, create, submit, hint, data()}`, where `data()` resolves to a source with
   `CrmNextUserData`'s contract — `context`, `get`, `save`, `action`, `invite` — and the users page then shows that
   source's users only: no roles tab, its own filters, table settings and create form; a user with
   `identity_readonly` edits only « Rôles et accès »; Triplan's « Accompagnateurs », #646). Without a directory, the
   users page names the tab shown (heading, browser tab, list and skip link) and its address follows with
   `replaceState`: `users?tab=roles`, which needs only the `users` page. It uses `roles` only when it was opened there,
   so an application may leave that page out. The dashboards module reads its route pages from its own
   configuration (`TriplanNextConfig.dashboards.pages`, #1095).
5. `CrmNextHost.start()`: `before(page)` draws the navigation and the loading skeleton, the page mounts (else the
   pending page), then `after(name)` configures the row context menu and shows the layout.

`CrmNextWorkspace` also gives the application the lifecycle itself: `open(id, kind)`, `openKey`, `close`,
`render`, `chrome`, `sync`, `save`, `guarded`, `selected()`, `opened()`, `records`, `editors`, `modules`,
`create(kind, button)`, `region(name, id)`, `script(name)` (one cache for every module and the application),
`style(name)` and the shell services (`notify`, `modal`, `confirm`, `discard`, `copy`, `empty`, `safeHref`).

### Minimal example

`tests/jest/crm-next-generic-app.test.js` runs this entry on `shell.html` with the core and the generic modules
only, and opens a task, a user and a role in tabs:

```js
(() => {
  const host = window.CrmNextHost, W = window.CrmNextWorkspace;
  host.kind('note', {default: true, icon: 'note-sticky', label: 'note', shape: 'workspace',
    load: id => window.NotesApi.get(Number(id)),
    render: note => '<section class="card">' + window.CrmNextRecords.head({avatar: {icon: 'note-sticky'},
      name: note.name, kind: 'Note', id: note.id}) + '</section>'});
  host.page('notes', {match: () => true, list: 'notes', mount: () => {
    W.region('notes', 'notes-page').hidden = false;
    window.CrmNextLayout.prepare('notes', {hasTabs: false});
  }});
  W.extend({header() { /* header tools */ }});
  host.start();
})();
```

### Record heading (#1727)

`CrmNextRecords.head(spec)` draws the heading of every record; a kind only describes it, and adds no style of its own:

| Part | Holds |
|---|---|
| `avatar` | `{name}` (initials), `{icon}`, `{iconClass}` or `{image}`, with `square` for a photo |
| `name`, `after`, `open` | The record's name (`#record-name`), HTML right after it, and the button that opens the linked record |
| `kind`, `states` | The type badge, then `{label, tone}` badges; `tone` is a `.status-cell` class |
| `line` | The grey line: texts or `{text \| html, icon, tone}`; the tone `late` reads red |
| `id` or `code`, `edit`, `menu` | The number (« N° ») or text identifier with its copy button; a pen; « Autres actions » |
| `between`, `actions` | HTML before the buttons; buttons `{label, icon, href, attrs, primary, disabled}` or ready HTML |
| `figures`, `columns` | Labelled values; `words` marks a value that is text and not a number |
| `switches` | Labelled switches, on the right of the figures |

Empty parts are left out. `CrmNextRecords.paintHead(node, html)` repaints a mounted heading: it leaves an unchanged one
alone, keeps « Autres actions » and gives the focus back. A heading holds what identifies the record and its main
buttons; refreshing, archiving and history belong in « Autres actions ».

### Record types (#1187)

Some parts of every record kind are drawn or run by the core. An application describes them for its own kinds through
the registry the core already reads for each part; Triplan's descriptions are in `record-types.js` (Triplan), loaded
right after `create-wizards.js`.

- **Loading skeleton** (`ui.js`): the kind's `shape` names a shape of `CrmNextSkeleton.shapes`, drawn over the record
  while it loads. `CrmNextSkeleton.workspace(blocks)` draws a record skeleton: the identity card, then one card per
  block `[title, shape, class]` with one of the core shapes (`form`, `summary`, `notes`, `messages`, …); a list of blocks
  in place of a block forms the primary column. Titles are shown as given: pass them translated. The application adds
  its shapes to `CrmNextSkeleton.shapes` after `ui.js` has loaded, as list pages add theirs (`taskList`, …):

  ```js
  const skeleton = window.CrmNextSkeleton;
  skeleton.shapes.invoiceWorkspace = () => skeleton.workspace([[t('Client'), 'form'], [t('Lignes'), 'summary']]);
  ```

  Without a shape of its own a kind shows the core's `workspace`: the identity card, « Identité », « Vue d’ensemble »
  and « Notes ». `contactWorkspace` is the layout the generic modules' kinds use (tasks, task types, users, roles,
  contacts); it stays in the core. Triplan replaces `workspace` with its lead layout and adds `editionWorkspace`,
  `destinationWorkspace`, `activityWorkspace`, `providerWorkspace` and `evaluationWorkspace`; its editions list adds
  `editionList` and `editionTable` (`edition-page.js`).
- **Record fields** (`record-editor.js`): the hook `recordEditor:<kind>` describes what a record's lease edits.
  The editor reads it when a record opens, so provide it before (at load, or as a module does, before its first
  page). Without one, the kind's records are leased with no editable field. Every key is optional:

  | Key | Meaning |
  |---|---|
  | `fields` | The editable fields; a save sends only those that changed. |
  | `empty` | `{field: value}` for a field the record lacks (else `''`). |
  | `save` | The data API method that saves (`api[save](record, patch, {claims})`, default `update`). |
  | `validate(patch, {record, draft, baseline, options, optionsLoading, optionsError})` | Throws the message that refuses a save, before any lease check or write. |
  | `readOnly(record)` | `true`: the record is shown, never leased, and refreshes while open. |
  | `links(record)` | Ids of other records leased with it; their revisions join its own claims. |
  | `linked(record, api)` | Answers a promise of the linked record read with it, or nothing. |
  | `join(record, linked, afterAction)` | Copies what the record shows from the linked one. |
  | `options(record, api)` | Answers a loader `({draft, includeUnavailable, signal}) => choices` for the form. |
  | `changed(field, value, {record, draft, baseline, options})` | Runs on every edit; answering `{options}` replaces the choices and reads them again. |
  | `reload` | Fields whose change after a refresh or a cancelled section reads the choices again. |
  | `retain` | Display values that only some reads return: kept when a refresh leaves them out. |
  | `writes` | `{name: {readOnly, dirty}}`: other writes the record allows, run by `session.write(name, value)` through `api[name](record, value, {claims})`, never over unsaved changes, with the type's wording. |
  | `messages` | The type's wording for `linkBusy`, `linkChanged`, `relatedInvalid`, `relatedDraft`, `relatedBusy`, `relatedVersion`; the core's neutral text otherwise. |

  A guarded action's other records (`runAction(action, {ids})`) are read with the record's own kind. When one of them
  cannot be leased (held elsewhere, or with a draft or a pending refresh in this page), the action is not sent and the
  record stays editable: that refusal carries status 422, like a write the server refused. A lost connection still locks
  the record. Triplan types
  leads (contact link, departure and activity choices, blacklist, group and activity rules, the seat hold
  `setSeatBlock`), contacts (blacklist and phone rules), editions (wording of their related editions) and its
  consulted kinds (destinations, activities, providers, evaluations: read only when `canManage` is false). The
  contacts module gives `contact` a default with its own fields when the application has none.
- **Creation forms** (`create-wizards.js`): `CrmCreate.register(kind, form)` gives a kind its « Créer » form in the
  shared creation dialog; a later registration of the same kind replaces the earlier one. A kind without a form does
  not open (« Type de création indisponible. »). Every key is optional:

  | Key | Meaning |
  |---|---|
  | `title`, `submit` | The dialog title and the submit label (« Créer » when empty): a text, or a function of the state. |
  | `defaults(input)` | The form's opening values (`{title: ''}` without it); the caller's `defaults` then apply over them. |
  | `prepare(values, input)` | Adjusts the opening values once both are merged. |
  | `load(signal, values)` | The form's metadata (`state.metadata`); without it, the creation request's `config` operation. |
  | `render(context)` | Draws the form; without it, one required « Titre » field. |
  | `payload(state)` | The values sent, or throws the message that refuses them; without it, `{title}`. |
  | `create(payload, requestKey)` | Writes the record; without it, the creation request's `create` operation with the payload and the request key. |

  `render` receives `state` (`values`, `metadata`, `dirty`), `body`, `dialog`, `render()` and helpers: `field`,
  `choiceRow` (radio or check boxes), `modeRow(label, items, onChange)` (a segmented `values.mode` kept through
  renders), `lookup(host, label, kind, chosen, onSelect, {placeholder, minLength})` (the request's `lookup`
  operation), `range(host, onChange, {first})` (a period in `values.start_date` and `values.end_date`), `child(kind,
  done)` (another creation opened over the form, `done(result)` once created), `request(operation, values, signal)`,
  `node`, `button`, `iconButton`, `disposable`, `setError`, `isActive()`, `format`, `weekly` and `id`. The creation
  request follows the rule of [Requests](#requests-1187); its action is the application's, named with
  `CrmCreate.configure({action})` (Triplan: `triplan_next_creation`, answered by `CreationService`, set in
  `record-types.js`). The core names none (#1296): without an action, a form that needs the request (no `load`, no
  `create`, or a `lookup` or `request()`) shows « Requête de création indisponible. » and sends nothing; a form with
  its own `load` and `create` needs none. Every form keeps the dialog's abandon, busy and same-key retry behaviour. Triplan registers leads (travelers, nested contacts),
  contacts (and drivers from an edition's transport), editions (destination calendar, several departures, private
  YouVIP and Business trips), destinations, activities (and their duplication) and providers; modules register theirs
  (tasks, the contacts module's contacts, the duplication of destinations and editions).

With these three registries the vocabulary ratchet of `ui.js`, `record-editor.js` and `create-wizards.js` is 0. What
stays in them on purpose: `contactWorkspace` (« Réservations » block) in `ui.js`, the skeleton the generic modules'
kinds use. They read the core globals under their neutral names only (ratchet `legacyNames` 0, see
[Neutral names](#neutral-names-1187)).

## Styles

`styles.css` is the core sheet. `triplan.css`, linked right after it, holds the rules that style markup
only Triplan code produces: a rule moved when one of its required selector tokens is Triplan-named (lead,
edition, payment, …) and appears in no core or module file. A rule stayed in core when a later core rule
could tie with it (same property, same specificity, possibly the same element), so the cascade cannot
change; the vocabulary ratchet records what is left. The brand mark and colours of `.brand-symbol` are in
`triplan.css`. The sign-in card (`crm-next-auth.php`) loads that sheet too, named by `renderer.brand`'s
`stylesheet` (#1565); without it the card shows the first letter of the brand name, in the
core's colours. An application with colours but no logo adds `letterMark` (#1583): its colours, and the letter.
The tab icon (`renderer.brand`'s `icon`, #1571) is `assets/triplan-icon.png`: the mark in white on a rounded tile of
its gradient, because the mark alone is too thin at 16 px. `CrmNext::iconLink()` writes it in place of the empty icon
of `shell.html`, and on the sign-in card. The local preview shows the `icon` of its application's `brand` (#1584).

Part 5 of #1187 (14 December 2026) moved 85 more selectors; the Triplan words in `styles.css` went from 325 to
214 (ratchet `vocabulary.counts["styles.css"]`). They open `triplan.css`, in their original order and inside
their original `@media` and `@container` blocks, so each still comes after every core rule it could tie with
and before the older `triplan.css` rules. Two kinds moved:

- rules for markup only Triplan code produces that no later core rule can tie with, such as the lead list
  (`#lead-list`, `#lead-list .lead-row`), `.payment-summary strong` and `.crm-edition-cell-popup .crm-team-role-color`;
- rules for Triplan-named classes that no CRM Next file produces any more: the earlier destination editor
  (`.destination-nav`, `.destination-section`, `.destination-segment`, …), `.lead-status`, `.lead-payment`,
  `.lead-search`, `.edition-grid`, `.edition-picker`, `.edition-operations` and the earlier edition switch
  (`.crm-edition-switch`; CRM Next's copy of the edition editor uses `.crm-toggle`). They match nothing, so
  moving them cannot change what is shown; they can be deleted later.

What stays in `styles.css`, and why:

- About 140 words: rules for Triplan markup that a later core rule of the same specificity could tie with on the
  same element. Their subject is a shared element (`strong`, `span`, `summary`, `small`) or a shared class
  (`.icon-button`, `.fa`, `.button`, `.dropdown-toggle`), or a component adds core classes to the same element at
  run time: the lead row and record (family, notes, quick actions, related leads, reservation), payments,
  loyalty, the edition list, pipelines, cells and resources, providers (status, menu, wizard), the destination
  list and the trip filter. Moving one needs a review of the regions where the two rules can meet.
- About 70 words: Triplan-named classes that core files produce, or may build from a prefix (`lead-${id}`) or a
  data value, so the rules were left as core: the edition calendar
  (`.edition-calendar*`, `.edition-month`, `.edition-kind-icon`, `data-edition-count`, `--trip-kind-color`), the
  holiday label `.crm-editions-holiday-label`, the tone aliases `.current_trip`, `.past_trip`, `.youvip` and
  `.group_trip` ([Theme colours](#theme-colours-1301)), `.lead-name` and `.field .evaluation`.
- `:is()` lists that mix Triplan and core branches, and 7 words in comments beside rules that stay.

Text on the accent colour uses the `--on-accent` token: `.primary` and the dark date picker's selected day
(`styles.css`) and the confirmation button (`confirmation.css`). Triplan leaves it unset, so each rule
falls back to its current dark colour (`#0b303b`, `#09343a` in `confirmation.css`); a project with a dark
accent sets `--on-accent` instead of overriding those rules.

The outline of the focused button or field is the `--focus` token (#1589) in the shared rules of `styles.css` and in
the vendor copies: `#147782` in the light theme, `--accent` in the dark one. Some controls outline with `--accent` or
`--accent-ink` instead: in the light theme only, except the buttons that expand or collapse a section, which keep
`--accent-ink` in the dark theme too. A project sets `--focus` in both theme blocks, at least 3:1 against
`--surface` and `--canvas`. `crm-next-core.test.js` refuses a fixed outline colour in core and module sheets.

### Theme colours (#1301)

`styles.css` defines these variables with Triplan's values. A project changes them in its own sheet, loaded after it.

| Variables | Colour | Dark theme |
|---|---|---|
| `--crm-chart-1` to `--crm-chart-6` | The dashboard charts' series and slices, in order. `dashboard-charts.js` reads them for each chart and again when the theme changes. Write them as `#rrggbb`: a line's points add their own transparency. | Same as light |
| `--crm-avatar-surface`, `--crm-avatar-ink` | The initials of the account in the sidebar | Same as light |
| `--crm-switch-on` | A checked switch (`.crm-toggle`) | Same as light |
| `--crm-tab-ring` | The outline of the current record tab, and of a tab while it is dragged | Same as light |
| `--crm-tone-<tone>-surface`, `--crm-tone-<tone>-ink` | Background and text of a status label (`.status-cell`), for each tone below | Own values |

A project that sets a tone in `html:root` also sets it in `html[data-theme="dark"]:root`, or its light value applies in
both themes. Text on a tone, and the avatar's initials, need a contrast of 4.5:1.

A label takes its tone as a class: `<span class="status-cell green">`. Triplan's lead and trip statuses are aliases:

| Tone | Aliases |
|---|---|
| `grey` (a label without a tone) | `new` |
| `green` | `confirmed`, `paid`, `client` |
| `amber` | `pending`, `unpaid`, `pending_validation`, `interested` |
| `red` | `no_answer`, `canceled`, `refunded` |
| `blue` | `current_trip` |
| `cyan` | `past_trip` |
| `violet` | `youvip` |
| `orange` | `business` |
| `teal` | `group_trip` |

New code uses the tone names. The core and its modules still write some aliases themselves (`controls.js`, `tasks.js`,
`task-center.js`, `task-types.js`, `task-type-editor.js`, `users.js`, `users-page.js`): the class names in the page, and
so the golden reference, are unchanged. The aliases stay in `styles.css`: rules of the same weight come after them there
(`.workspace-status .dropdown-toggle`), so moving them to `triplan.css` would change the lead's status menu.

`crm-next-core.test.js` fails when a core or module file writes one of these colours again, or gives a status label a
fixed colour. The groups of tabs (`tabs-extra.css`) keep their own six colours, which people choose by name.

## Brand and environment

The core shell (`shell.html`, and so Triplan's generated `index.html`) carries `<!--TRIPLAN_NEXT_BRAND_*-->` tokens for the page title, the
wordmark, the home link label, the team name and initial, and the workspace subtitle. The renderer
(`CrmNext\Core\Renderer\CrmNext::brand()`) fills them with the application's values (hook `renderer.brand`; Triplan's in
`TriplanCRM\CrmNextApp\Shell`); the
`triplan_crm_next_brand` filter overrides any of them, including `environment` (the label shown in the
navigation). The menu editor's desktop preview copies the sidebar wordmark (`.brand-name`). The local
preview fills the same tokens, and its `baseUrl` follows the request's loopback host (`127.0.0.1` or
`localhost` with a port) so saved menu links survive `safeHref()` on either address.

## Interface language

French is the source language; another locale translates it (#1047, ERP Next phase 3). **Triplan offers French
only** (owner decision, 2026-12-07): its pages never change. An application that offers more languages (ERP Next)
gets the same core and module files in English.

- `i18n.js` → `window.CrmNextI18n`, the first script of the shell. Each file takes `const {t, tn} =
  window.CrmNextI18n` (or calls `CrmNextI18n.t`):
  - `t('Enregistrer')` returns the French text unchanged in French, the translation in another locale, and the
    French text when an entry is missing. `t('Modifier {label}', {label})` inserts named values as given (plain
    text, like the French literal it replaces). `t('Ouvert', null, 'statut')` keeps a context for the rare French
    text that needs two translations.
  - `tn(count, '{count} tâche', '{count} tâches')` picks the form with the locale's plural rule (French: 0 and 1
    are singular, as the `n>1?'s':''` it replaces). A French text built with another rule keeps its own
    condition: `t(count === 1 ? '{count} ligne' : '{count} lignes', {count})`.
  - Write whole sentences with placeholders, never French fragments joined together, so each language can order
    its words. Never translate values: record data and anything a user typed.
  - `number(value, options)` and `money(value, options, currency)` format with the configured Intl tag
    (Triplan `fr-FR`; English `en-GB`), currency (`MAD`) and money pattern (`{amount} {currency}` in French,
    `{currency} {amount}` in English). `names` holds each language's own name; `locale` the current one.
  - Dates and numbers never name `'fr-FR'`: use `number()`, or `CrmNextI18n.intl` for `toLocaleString` and
    chart or calendar libraries (FullCalendar keeps `fr` in French, having no locale pack). Month and weekday
    names come from the dictionary (`t('Janvier')`; day abbreviations take the context `jour`, as `'Mar'` is
    also a month), so French stays exactly as it was.
- Dictionaries: `i18n/<locale>/<part>.js`, one per part (`core.js`, or the module's name, listed with that
  module's files in `core-manifest.json`). Each file is one `CrmNextI18n.add('en', {...})` call around a strict
  JSON object whose keys are the French texts (a context key is `context\u0004text`). Translations keep the
  placeholders and add no `<`, `>`, `&` or `"`. A module may use core entries: the core dictionary is always
  loaded with it. Every dictionary of a locale loads on every page, so a text found in several dictionaries must
  read the same in each (Jest checks it); a text with two meanings takes a context
  (`t('Identifiant', null, 'numéro')` is a record's ID, plain « Identifiant » a username). Module dictionaries:
  `tasks.js` and `task-types.js` (tasks), `rich-editor.js`, `comments.js`, `media.js`, `dashboards.js`,
  `personal-pages.js`, `users.js`, `menus.js`, `calendar.js`.
- Not translated by the core: Triplan's own files (`app.js`, `workspace.js` and the Triplan pages stay French),
  server data (record values, statuses, types, role names, menu titles: built-in defaults are translated by the
  server, see below) and TinyMCE's own interface (the rich editor keeps its French pack; only the dialog labels
  the editor defines follow `t()`).
- Code that finds an element by a translated text builds the selector with the same call
  (`` `select[aria-label="${CrmNextI18n.t('Lignes par page')}"]` ``).
- Classic scripts copied into the bundle (`vendor/*`) are CRM Next copies once translated (`RUNTIME_SHARED` in
  `scripts/build-crm-next.py`): the build no longer refreshes them from the classic CRM, whose files stay French.
  They are global scripts, so they call `CrmNextI18n.t(...)` instead of declaring `t`.
- The renderer (`CrmNext::document()`) sets `<html lang>` and replaces `<!--CRM_NEXT_I18N-->`, right after
  `i18n.js`, with the user's locale's dictionary scripts; a French page loads none. Before filling the shell
  tokens it translates the generated shell's static texts (`CrmNextLocale::shell()`: element texts and
  `aria-label`, `title`, `placeholder` and `alt` values equal to a dictionary key; the user name token stands for
  `{name}`), so an English page never shows French first. The local preview does the same. The core shell's
  texts (`shell.html`) are entries of the core dictionary; the parts Triplan adds to its `index.html` stay French.
- Settings (`TriplanNextConfig.i18n`) come from `CrmNextLocale::config()`: the `crm_next_i18n` filter gives
  `default`, `locales` (only those with a dictionary folder), `intl`, `currency` and `money`, over the core defaults
  and the application's (hook `i18n.defaults`); Triplan offers French only, with amounts in `MAD`. Each user's choice is the user meta `_crm_next_locale`, used only while the application
  offers it. « Mon profil » shows a « Langue » row only when the application offers several languages; saving it
  (`triplan_next_personal`, operation `locale`) reloads the page.
- Server labels sent by the core and modules use `CrmNextLocale::t()`, which reads the same dictionaries:
  - Built-in lists that are never stored are translated on output with `CrmNextLocale::labels()`: task statuses
    (context `tâche`, also in the create form's `initial_statuses`), priorities, field kinds and type icons
    (context `icône`). Fixed texts call `t()`: menu actions (`CrmMenus::actions()`), « Non enregistrée »,
    « Nouveau rôle » and the system menu creators « Système » and « Configuration existante ».
  - Stored labels with a built-in French default (built-in role names, built-in task type titles, the system
    menu « Administrateur », the core brand's home label) are shown with `CrmNextLocale::shown()`: translated while
    they still equal the default, as typed once someone renames them. On save, `CrmNextLocale::stored()` turns the
    translation sent back unchanged into the French default, so storage stays French. `CrmRoles::shown()` and
    `TaskTypes::shown()` apply it; logic and storage keep `manageable()` and `all()`.
  - Keys never change. An application's own defaults (Triplan's roles and task types) change only where its
    dictionary has an entry. Server messages (errors, confirmations) stay French.
  - Jest checks that every `CrmNextLocale::t('…')` literal in a part's PHP folder (`includes/CrmNext/manifest.json`)
    has an entry; PHPUnit checks the built-in lists. The preview's task, user and menu fixtures translate the same
    labels in the language of the last page served.
- **Page titles and default menu** (#1302): the neutral preview reads both, in French, from
  `scripts/crm-next-preview-pages.json` (pages by module, home page, menu groups) and translates them with the
  dictionaries of the page's language. It also translates the title an application returns (`application(title=)`)
  when a dictionary has exactly that text. A module's titles are entries of its own dictionary or the core's; the home
  page and the groups are entries of the core's. In WordPress the renderer sends the menu titles and `renderer.titles`
  as the application gives them, so an application offering English translates its own.
- Locally, `?locale=en` makes the preview behave like an application offering French and English;
  `tests/browser/crm-next-golden/capture.py --locale en --out <dir>` records every scenario in English for
  review. The French golden comparison stays the gate for every change.

## Public holidays

Calendars (« Mon calendrier », « Agenda », Triplan's editions calendar) draw public holidays with the core engine
`holidays.js` → `window.CrmNextHolidays` (#1047): fixed dates, religious dates computed with the Hijri calendar
until a confirmed date replaces them, the day labels and the details popover, in the user's language.

- The dates are datasets, `holidays/<name>.js`, each calling `CrmNextHolidays.register(name, {label,
  provisionalNote, confirmedNote, fixed, religious, confirmed})` with texts as `{fr, en}`. `holidays/morocco.js`
  is the shareable module `holidays-morocco`.
- The application chooses its datasets with the key `holidays` (hook `i18n.defaults` or the `crm_next_i18n` filter;
  `CrmNextLocale`; none by default, Triplan `['morocco']`; only existing files are kept) → `TriplanNextConfig.i18n.holidays`. A page loads `holidays.js`,
  then `CrmNextHolidays.ready(script)` loads the chosen datasets; `mount({root, enabled, onChange, onLayout})`
  returns the FullCalendar day-cell callbacks. With no dataset, the switch and its help are hidden and no day is
  marked.
- The Moroccan dates are also in the classic CRM's `assets/js/admin/editions/morocco-holidays.js`;
  `tests/jest/crm-next-triplan.test.js` keeps both lists equal (update procedure: `docs/EDITION-HOLIDAYS.md`);
  the portable `tests/jest/crm-next-holidays.test.js` tests the dataset alone.

## Checks

- `python scripts/build-crm-next.py --check` and `tests/jest/crm-next-core.test.js` (run by
  `scripts/server-test.sh`) fail when a core or module file reaches a file it may not, when the manifest
  lists a missing file, or when a module uses an undeclared module. `--check` runs the core checks
  (`--check-core`, the part any CRM Next application runs, see [Portable tooling](#portable-tooling)), then
  Triplan's own.
- **Vocabulary ratchet**: `core-manifest.json` records, per core file, how many Triplan words
  (`vocabulary.pattern`) it still contains, such as the lead endpoints in
  `vendor/table-core.js`. The count may only go down. When a change adds one, move the Triplan part to a
  Triplan file or a hook instead; when a count drops, lower it in the manifest. If the Triplan part
  cannot move yet, raise that file's count in the same PR and say why in the PR description.
- **Legacy-name ratchet** (#1187, modules since #1298): `legacyNames` records, per core or module script, how many
  earlier global names (`Triplan*`, `Prototype*`) it still contains. The count may only go down: use the neutral
  `CrmNext*` name ([Neutral names](#neutral-names-1187)), lower the count when it drops and remove the entry at 0. The
  check covers every core script and every script of a module in the bundle, listed or not: one that is not listed, a
  new one included, may name none. The compatibility module itself is not counted. No core script is listed since
  #1187 and no module script since #1298, so the check refuses any earlier name in the core and the modules.
- **Request ratchet** (#1187): `ownRequests` records, per core or module script, how many requests it still
  sends itself (`fetch(`, `$.ajax(`, `XMLHttpRequest`, `sendBeacon(`) instead of `CrmNextTransport.read()`. Every
  script is checked, listed or not: one that is not listed may send none. `ignore` lists the transport itself and
  third-party libraries. The count may only go down ([Requests](#requests-1187)).
- **Hooks** (#1297): `build-crm-next.py --check-core` and `tests/jest/crm-next-core.test.js` fail when a core file,
  or a file of a module in the bundle, reads a hook missing from [Hooks](#hooks-1297), or reads one through a
  computed name. A new hook goes into that table in the same change.
- **Dictionaries**: `build-crm-next.py --check` and `tests/jest/crm-next-i18n.test.js` fail when a dictionary is
  not strict JSON for its folder's locale, repeats an entry, changes a placeholder or adds markup, when a core or
  module file's `t()`/`tn()` literal or a static text of the core shell (`shell.html`) has no entry in its part's
  dictionary, or when an entry is no longer used. Jest does the same for every page title and default menu group of
  `scripts/crm-next-preview-pages.json` (#1302), and checks that Triplan's `index.html` keeps every region,
  action and shell text of the core shell.
- **Shell**: `build-crm-next.py --check` fails when `index.html` is not `shell.html` with the modules' lines and Triplan's
  parts, when `shell.html` loads a file that is not core, or when a module file has no declared place
  ([Module shell lines](#module-shell-lines-1304)). `tests/python/test_crm_next_build.py` composes a project's shell
  from `shell.html` and the manifest with no `index.html` in the folder. `tests/jest/crm-next-generic-app.test.js` runs a minimal application
  on the core shell with no Triplan file.

## Adding or changing files

- A new file is Triplan unless you list it. List it under `core` or a module only when it reaches
  nothing outside what that part may use; the checks confirm it.
- A module file every page loads also goes in the module's `shell`, under the line it follows; a new module with a
  `shell` goes in `shellOrder` too ([Module shell lines](#module-shell-lines-1304)). Then run the build.
- A core file that needs application behaviour reads a hook (`CrmNextHooks.get`) or a host registry,
  with a neutral fallback; the application file provides it.
- Core and module globals use neutral `CrmNext*` names; the earlier `Triplan*` and `Prototype*` names live on only in
  Triplan's compatibility module `legacy-names` (a new pair goes in its table when Triplan's code reads the earlier
  name). No module lists it in its `uses` (#1298).
- New text in a core or module file goes through `t()`/`tn()` with its English entry in the part's dictionary.
  Triplan files may stay French.
- Shared files are also listed in `OWNED` in `scripts/build-crm-next.py`, so a rebuild never
  regenerates them from `prototypes/crm-leads`.

## PHP core (#1048)

The PHP services behind the core and the generic modules move to `includes/CrmNext/` (PSR-4 root
`CrmNext\`, registered in `composer.json`, `includes/autoloader.php` and the PHPUnit bootstrap). ERP Next
copies that folder byte for byte. The wire protocol both sides speak (admin-ajax actions, operations, nonces,
the `{success, data}` envelope, presence and revisions, the uncertain-outcome rule, fixed identifiers) is
[crm-next-protocol.md](crm-next-protocol.md).

| Part | Folder and namespace | Rule |
|---|---|---|
| Core | `includes/CrmNext/Core/` → `CrmNext\Core\…` | References only `CrmNext\Core` |
| Modules | `includes/CrmNext/Modules/<Module>/` → `CrmNext\Modules\<Module>\…`, same names as the front-end modules | References the core, itself and the modules in its `uses` |
| Triplan | Everything else (`TriplanCRM\…`, `Models\…`); Triplan's registrations on the core in `includes/CrmNextApp/` | May use anything |

- The boundary is `includes/CrmNext/manifest.json` (core folder, module folders and `uses`, vocabulary
  ratchet). Its module names must exist in `assets/crm-next/core-manifest.json`.
- A core or module file never references `TriplanCRM\` or `Models\` classes, `triplan_*()` functions or
  `TRIPLAN_*` constants. Triplan behaviour reaches the core through registrations made by Triplan at boot.
- A `triplan`/`tp_` string in a core or module file must be one of the contract's fixed identifiers
  (stored data and wire names keep their historical names; new names use `crm_next`/`CrmNext`).
- A moved class keeps its class name. Its old file stays as a one-line `class_alias` so existing Triplan
  references keep working.
- `node scripts/check-crm-next-php.js` and `tests/jest/crm-next-php-core.test.js` (run by
  `scripts/server-test.sh`) check these rules and, for the whole plugin, that every `TriplanCRM\`, `Models\`
  or `CrmNext\` class named in code exists or is aliased, so a missed rename fails before it reaches a page.
  Two older references to a missing `Models\Invoice` (`Models\Lead::generate_invoice()`, `get_invoice()`) are
  recorded in `tests/jest/fixtures/crm-next-php-class-baseline.json`, a list that may only shrink.
- PHP parity is checked on staging with the read-only probe of `tests/browser/crm-next-php-parity/`, before
  and after each deploy; the golden reference does not run PHP.

### Asset version (#1271)

Files loaded on demand (`CrmNextAssets`, the rich editor's TinyMCE, the field app's `appVersion`) carry `?v=` from
the configuration's `assetVersion`. `CrmNext::config()` computes it on the server, so Git holds no version and two
bundle PRs no longer conflict on it: the first 20 hex characters of a SHA-256 over every file of `assets/crm-next/`
(its path and content, text files with LF endings, `bundle-manifest.json` left out). A fingerprint of the files'
paths, sizes and modification times keys the cached result (transient `crm_next_asset_version`), so the files are
read again only after one is added, removed or rewritten. A deployment that copies no bundle file (`rsync
--checksum` in `scripts/deploy.sh`) keeps the version; one that changes a bundle file changes it. One that rewrites
files with the same content changes their modification times: that costs one rehash, and the version stays the
same. Checking the fingerprint stats every bundle file (333 in Triplan, about 6 ms) on each page load. Nothing runs at
build or deployment time, so a local WordPress and any application's deployment behave the same; the preview sets
no version. Entry scripts and stylesheets keep their own `?v=` per file (hook `assets.version`).

Until #1271 the build, or `build-crm-next.py --stamp` for another application, wrote the version into
`bundle-manifest.json`, and `--check` refused a stale one. The value is unchanged for the same files. An
application that copies the core drops its stamp step and its stale-stamp check; an `assetVersion` left in its
manifest is ignored.

### PHP hooks

The application reaches the PHP core through `CrmNext\Core\Hooks`, the counterpart of the front end's
`CrmNextHooks`: `provide(name, value)` / `get(name, fallback)` for one value, `add(name, ...values)` /
`all(name)` for a list. Triplan provides them once at plugin load in
`TriplanCRM\CrmNextApp\Registrations::boot()` (`includes/CrmNextApp/`), called by `triplan-crm.php` right
after the autoloader and by the PHPUnit bootstrap. Without a hook, the core keeps the neutral fallback shown.

| Hook | Kind | Used by | Fallback |
|---|---|---|---|
| `next.available` | callable(): bool | `App::available()`: action access, preferences | `true` |
| `app.name` | string | `App::name()`, `App::log()` (server log lines « [name] … ») | `CRM Next` |
| `app.root` | callable(): {path, url} with trailing slashes | `App::path()`, `App::url()`: the plugin folder holding `includes/CrmNext/` and `assets/crm-next/` | that folder, `plugin_dir_url()` |
| `app.logger` | callable(channel, data) | `App::record()`: structured events (sign-in `crm_auth`) | dropped |
| `assets.version` | callable(file): version | `CrmNext::asset()`: `?v=` of a front-end file | its modification time |
| `storage.private_directory` | callable(): ?string | `App::privateDirectory()`: comment files and private rich images (outside the web root) | none: those stores refuse |
| `schema.groups` | callable(): ACF field groups (export format) | `AcfSchemaRegistry::allGroups()`, read once | no groups |
| `records.types` | callable(): `post type => label` | `ObjectSnapshot::types()`, `tracked()`: records with history, presence and revisions | nothing tracked |
| `roles.built_in` | list of `slug => label` | `CrmRoles::core()` after `administrator` | administrator only |
| `roles.delete_guard` | list of callable(slug), throws `\InvalidArgumentException` | `CrmRoles::deleteEmpty()` | none |
| `roles.delete_cleanup` | list of callable(slug) | `CrmRoles::deleteEmpty()`, before the core's own options | none |
| `access.never_admitted` | list of roles | `CrmAccess::role()`, added to `customer`, `subscriber` | none |
| `access.menu_role` | callable(role): ?array | `CrmAccess` (menu library access of a role) | `null` |
| `access.permission_keys` | callable(): array | `CrmAccess` (administrator, validation) | `[]` |
| `access.menu_tree` | callable(): groups of `{id, label, icon, href, permission, children}` items | `CrmAccess::treePermission()`, `CrmAccess::menuTree()` (menu defaults, the users payload's `permission_tree`) | `[]` |
| `access.default_permissions` | callable(role, keys): keys | `CrmAccess::legacyRole()` for built-in roles | `[]` |
| `access.admin_only` | list of permissions | `CrmAccess::allows()` | none |
| `access.page_permission` | callable(page, query): string | `CrmAccess::pagePermission()` | `treePermission(page)` |
| `access.menu_page_permissions` | callable(page, query): array | `CrmAccess::menuPagePermissions()` | the page permission |
| `access.denied_path` | callable(): string | `CrmAccess::deniedUrl()` | `/CRM/home?access_denied=1` |
| `access.public_pages` | list of pages | `CrmAccess::guardPage()`, added to `login`, `password` | none |
| `access.page_bypass` | list of callable(page): bool | `guardPage()` before sign-in | none |
| `access.page_rule` | list of callable(page): ?bool | `guardPage()` after admission (true: open, false: denied) | none |
| `access.open_pages` | list of pages | `guardPage()`, added to `profile`, `home` | none |
| `access.ajax_permissions` | callable(action, request): ?array | `CrmAjaxAccess::permissions()` | `null` |
| `access.object_permission` | callable(type, request): string | `CrmAjaxAccess::objectPermission()` | `''` |
| `access.record_permission` | callable(id): string | `CrmAjaxAccess::recordPermission()` | `''` |
| `access.record_permissions` | callable(id): array | `CrmAjaxAccess::recordPermissions()` | `[recordPermission(id)]` |
| `access.record_fields` | list of request fields | `CrmAjaxAccess::guard()` | none |
| `access.record_targets` | callable(action, request): ids | `CrmAjaxAccess::guard()` | none |
| `actions.groups` | list of `kind => [group, [action => label]]` | `CrmNextActionAccess::catalogue()`, before users and roles | none |
| `actions.request_key` | callable(input): ?string | `CrmNextActionAccess::keyForRequest()` | `null` |
| `actions.request_keys` | callable(keys, input): keys | `CrmNextActionAccess::guard()` | the keys |
| `presence.actions` | list of `action => [request fields]` | `RecordPresence::actions()`: guarded writes | none |
| `presence.revision_reads` | list of `action => id field` | `RecordPresence::boot()`: reads that send the revision header | none |
| `presence.ignored_meta` | list of meta keys | `RecordPresence` (meta changes that are not content), added to `_edit_lock`, `_edit_last` | none |
| `presence.can_edit` | list of callable(type, id): ?bool | `RecordPresence::canEdit()`, first answer wins. It also decides each lease renewal, during a poll, whose action names no module: a rule that rests only on the request's action (`Permissions::currentUserHasAnyRole()` for a role known by its saved access) lets the lease expire (#1705) | `edit_post` capability |
| `presence.related` | list of callable(ids): ids | `RecordPresence::flush()` (records changed with them) | none |
| `presence.target_resolvers` | list of callable(action, request): ?ids | `RecordPresence::targetIds()`, an array replaces the rule | none |
| `presence.target_sources` | list of callable(action, request): ids | `targetIds()`, before the request fields | none |
| `presence.target_expanders` | list of callable(action, request, ids): ids | `targetIds()`, after the request fields | none |
| `presence.roles` | list of roles | `RecordPresence::handle()`, added to `administrator`: every role that edits records, the roles created in the CRM included (`CrmRoles::manageable()`, see the `contacts` module's duties below) | none: only administrators edit |
| `presence.reads` | list of `post type => callable(id, revision)` | `handle()`: operation named after the type, answers itself | none |
| `presence.poll` | list of callable(user): ?callable(payload): payload | `handle()` poll: runs before the poll's validation | none |
| `preferences.sections` | list of `kind => [sections]` | `CrmNextWorkspacePreferences`; the kinds `navigation` ([menu state](#navigation-menu-state)) and `tabs` ([tab groups](#groups-of-open-tabs)) are the core's own and ignored here | none |
| `tabs.names` | list of `kind ('' = the default one) => callable(ids): [id => name]` | `CrmNextTabGroups::forPage()`: names of the records in saved [tab groups](#groups-of-open-tabs), for the current user; the first source of a kind answers | tasks, task types, users, roles, contacts (their modules); « Kind id » for the others |
| `preferences.table_keys` | list of regex alternatives | `CrmNextTablePreferences`: table keys besides `next…Cols` | none |
| `preferences.page_size_keys` | list of regex alternatives | `CrmNextTablePreferences`: page sizes besides `next…PageSize` | none |
| `preferences.table_values` | list of `key => callable(value)` | `CrmNextTablePreferences::value()`: layouts with their own contract | none |
| `media.public_parent_types` | list of post types | `CrmNextMedia`: parents whose images are public, added to `post`, `page` | none |
| `media.scope_types` | list of `scope => post type` | `CrmNextMedia::authorize()`: the record must be live and of that type | none |
| `media.upload_roles` | list of roles | `CrmNextMedia::authorize()`: may upload without `upload_files`, added to `administrator` | none |
| `media.reference_fields` | `{ids, html, pattern, galleries}` | `CrmNextMedia` public references: id fields, HTML fields, MySQL REGEXP of repeater fields, gallery key suffix | `_thumbnail_id` and post content |
| `media.configured_images` | list of callable(): ids | `CrmNextMedia::configuredImages()`: images shown by site settings | none |
| `tasks.default_types` | list of `id => type` | `TaskTypes::defaults()`: built-in types after `general` (common keys added) | `general` only |
| `tasks.relation_types` | list of `type => label` | `TaskTypes::relationTypes()`: objects a task links to; besides `crm_page`, `website_page` and `website`, each is a post type | none |
| `tasks.workflows` | list of `kind => class` (`TaskWorkflow`) | automated types: items, statuses, completion, item operations. Their keys reach the pages as `config.workflows`: the type editor and the types list offer only those | none (standard tasks) |
| `tasks.lookup` | callable(input): {rows, more} | `TaskModule::lookup()`: the object pickers | « Type d’objet inconnu » |
| `tasks.pages` | callable(): [{key, label, url}] | `TaskService::pages()`: CRM pages a task links to | none |
| `tasks.record_permissions` | list of `post type => permissions` | `TaskAccess::record()` | `CrmAjaxAccess::recordPermissions()` |
| `tasks.record_paths` | list of `type => path before the id` | `TaskService::recordUrl()` (`/CRM/<path><id>`) | no link |
| `tasks.notice_type` | record type | task inbox: the record a notification opens (notifications column `edition_id`) | no link |
| `tasks.mention_threads` | list of `comment post type => {type, label, readable, title?}` | `CommentMentions` (#1411): threads whose `@` tags notify in the bell. `type` is a `tasks.record_paths` type (the link, with `comment_id`), `label` French, `readable(id, WP_User): bool` the thread's admission for the tagged member (`ObjectComments::readableBy()` for an adapter), `title(id): string` the record's name in the message | none: only task comments notify tags |
| `tasks.notice_links` | list of `event type => callable(array $payload): string` | task inbox (bell): the link of a task-less notification (`task_id` 0) of that event type, unlike `tasks.notice_type` (rows of a record). The callable runs as the reader and must recheck access itself; throwing or returning `''` hides the row, so no text shows without a checked link. An application entry named `mention` is ignored (the built-in comment mention always wins); a registration that is not a list is ignored. Triplan's availability reminders, requests and decisions use it (#1434) | mention only: only comment mentions show without a task |
| `tasks.fields` | list of callable(task, input): task | `TaskService` fields: the application's checks of its own types | none |
| `tasks.member` | list of callable(user): array | `TaskModule::config()`: extra keys of each member | none |
| `tasks.config` | list of callable(): array | `TaskModule::config()`: extra settings. The capacity-request roles button shows only when `capacity_creators` is given (Triplan) | none |
| `tasks.permissions` | list of callable(task): array | `TaskService::present()`: extra `permissions` keys | none |
| `tasks.operations` | list of `operation => callable(id, input): array` | `triplan_assignments`: the application's own operations | none |
| `tasks.history_labels` | list of `event => label` | `TaskService::history()` | core events only |
| `tasks.history_payload` | list of callable(payload): payload | `TaskService::history()`: hides what an event must not show | none |
| `jobs.categories` | list of categories | job log `Jobs\TaskStore`: accepted categories and filter | none |
| `jobs.sources` | list of `source => category` | `TaskCenter::capture()`: sources that record jobs | none |
| `jobs.labels` | list of `operation => label` | `TaskCenter::present()` | the operation |
| `jobs.roles` | list of roles | `TaskCenter::actor()`: who has a job log, added to `administrator` | none |
| `jobs.whole_retry` | list of sources | `TaskCenter`: retried without failed ids | none |
| `jobs.before_list` | list of callable(owner) | `TaskCenter::listAjax()` before reading | none |
| `jobs.refresh` | callable(row): ?[status, data] | `TaskCenter::refresh()`: a source's receipt state (null: unchanged) | unchanged |
| `jobs.retry` | callable(owner, id, version, &data): status | `TaskCenter::runRetry()` | the retry fails |
| `jobs.audit` | callable(job, runner, run, context) | `TaskCenter::auditedRetry()`: wraps the scheduled retry | runs it |
| `comments.created` | list of callable(comment id) | `ObjectComments::created()`, after each published comment and on a replayed request key; a listener that throws is logged. The `tasks` module adds `CommentMentions::notify` | none |
| `rich.scopes` | list of callable(scope, id): ?bool (true private, false public; throws to refuse) | `CrmRichContent::authorizeScope()`, first answer wins | refused |
| `rich.private_scopes` | list of scopes | `CrmRichContent::privateImage()`: scopes whose images are stored privately | none |
| `users.phone` | callable(id): string | `CrmRichContent::profile()` (profile badge) | the `phone` user meta |
| `users.phone_fallback` | callable(id): string | `CrmUserIdentity::phone()`: a user without a `phone` user meta | '' |
| `users.phone_countries` | callable(): array | `CrmUsers::payload()` `phone_countries`: the identity form's country choices | none |
| `users.reset_email` | callable(user, link): email array | `CrmPassword::resetEmail()`: a staff member's reset email linking to `/CRM/password` | WordPress's email |
| `personal.phone_verification` | class with static `ready()`, `pending(user, purpose)`, `request(user, purpose, phone, original)`, `confirm(user, purpose, challenge, code, original)` | `CrmProfile`, `CrmNextPersonal::profile()`: verified phone changes | phone changes refused |
| `personal.operations` | list of `operation => callable(input): array` | `triplan_next_personal`: the application's own operations (`CrmNextPersonal::authorize()` is public) | none |
| `calendar.sources` | list of `{key, label, color, icon, items, available?}` | `CrmNextCalendar::sources()`: what « Agenda » shows after the module's events. `key` matches `[a-z][a-z0-9_-]{0,30}` (not `events`), `label` is French (translated by `CrmNextLocale::t()`), `color` `#rrggbb`, `icon` a Font Awesome name; `items(start, end, filters)` answers the items of `[start, end)` (« Y-m-d », end exclusive) with `filters` `{scope: team\|mine, user}`, each `{id, title, start, end?, allDay, url?, color?, details?}` (wall times of the site: « Y-m-d » all day with an exclusive end, « Y-m-d\TH:i » otherwise; `url` a CRM page such as `tasks?task_id=4`; `details` at most eight `[label, value]` pairs); `available()` false hides the source from the user. A source that throws is reported in `failed` and logged | the events only; the `tasks` module adds « Tâches » |
| `contacts.post_type` | post type | `ContactChannels::postType()`: the contacts' post type (the channels' ACF group, the save's record check) | `crm_next_contact` |
| `contacts.field_keys` | string | `ContactChannels::schema()`, `boot()`: the ACF key stem (`field_<stem>_phones`, `group_<stem>_channels`) | `crm_next_contact` |
| `contacts.field_store` | `{get(key, id), update(key, value, id): bool}` | `ContactChannels`: reads and writes the contact's fields | ACF `get_field`/`update_field`, else post meta |
| `contacts.phone_countries` | callable(): rows with `code` (and `country`, `label`) | `ContactChannels::validate()`: the accepted country codes; `CrmNextContacts::shellConfig()`: `TriplanNextConfig.phoneCountries` when the application sets none | any `+1` to `+9999`; no choices |
| `contacts.statuses` | callable(): `[[value, French label, #rrggbb]]` | `CrmNextContacts::statuses()`: the module's own contacts' statuses in order (the first is a new contact's), labels translated | `new` Nouveau, `active` Actif, `inactive` Inactif |
| `contacts.phone_number` | callable(value): string (throws `\InvalidArgumentException`) | `ContactChannels::validate()`: the national number without separators, '' when empty | 9 or 10 digits, a 10-digit number's leading 0 dropped |
| `contacts.phone_parts` | callable(id): {country_code, phone} | `ContactChannels::read()`: the selected phone as the single fields hold it | `contact_country_code`, and `contact_phone` (or `contact_formatted_phone`) without that code |
| `contacts.status_taxonomy` | taxonomy | `ContactChannels::begin()`, `rollback()`: the contact's status terms, restored with its fields | none |
| `contacts.saved_fields` | list of callable(request): meta keys | `ContactChannels::begin()`: the other fields the application's contact save writes, captured for `rollback()` | the channels and `contact_email_verified` |
| `contacts.email_changed` | list of callable(id), throws on failure | `ContactChannels::commit()`: a new primary address, after the core resets `contact_email_verified` | none |
| `dashboards.pages` | list of `key => {page, label}` | `CrmNextDashboards`: the dashboards, in order; `page` is the CRM page whose permission guards it (`permission(key)`), `label` its name in the dashboards navigation, shown as given; `TriplanNextConfig.dashboards.pages` | no dashboard |
| `dashboards.definitions` | callable(key): [{id, title, kind, cols, rows, controls, defaults, options}] | `CrmNextDashboards::definitions()`: a dashboard's blocks; `kind` is `performance`, `metrics`, `chart`, `pipeline` or `upcoming`; `defaults` holds every filter (`range` gives `start` and `end`; both `''` make the period optional, and `options.range.min` limits the calendar) and `options` the choices of its choice controls; optional `skeleton: {tiles: [columns of each tile], note: bool}` is the shape of a block of tiles while it loads | no block |
| `dashboards.filters` | list of `control => callable(value, definition): value` (throws `\InvalidArgumentException`) | `CrmNextDashboards::filters()`: the application's own controls; the module checks `start`/`end` (ISO dates, swapped when reversed; both empty allowed only when the defaults are empty) and the choices of `options` | none: a control without a check must be a choice |
| `dashboards.context` | list of `key => callable(key): list` | `CrmNextDashboards::context()`: lists the page draws its own controls from (Triplan: `destinations`, `years`); their keys are `TriplanNextConfig.dashboards.context`, required by the transport | none |
| `dashboards.block` | callable(key, block id, filters, definition): payload keys | `CrmNextDashboards::block()`: the indicators (`metrics`, `groups`, `notices`, `chart`, `rows`, …; `metric()` and `label()` help; a metric may add `lead: true`, which starts a column with the big number, the next metrics being its lines, and `share: true` for a part of a whole, drawn as a bar with its `detail` under it; without hints a group's first metric leads and nothing has a bar), over `{kind, metrics: [], groups: [], notices: []}` | the empty payload |
| `users.devices` | `{list(userId): list of {id, name, seen}, revoke(userId, deviceId)}` | `CrmNextUsers`: « Téléphones connectés » in a user's security section, for those who manage roles (right `user.password`); operation `device` cuts one off (#1634) | none: the line is not shown |
| `users.role_settings` | list of `key => {section, fields, option, default, read(role), validate(values), save(role, values)}` | `CrmUsers::payload()` role rows, `CrmNextUsers`: the application's own role section (value, version, new role default, save with the option snapshot) | none |
| `navigation.normalize` | callable(url, scope): string | `CrmMenus::path()`: a menu target's local CRM path ('' refuses it) | every page refused |
| `navigation.logout_url` | callable(): string: the sign-out link | `CrmNext::logoutUrl()`, which turns `&amp;` back into `&` because the page reads the link from JSON (#1397, #1510): `CrmNext::config()` `logoutUrl` and the menus' logout action (`CrmMenus`) | `wp_logout_url()`, made plain the same way |
| `menus.icon_labels` | callable(): [icon without « fa-solid » => words] | `CrmMenus::icons()`: extra search words of icons (`assets/data/menu-icons.json`) | none |
| `menus.pages` | callable(): [{title, url}] | `CrmMenus::pages()`: pages an item can open (the menu builder is removed) | none |
| `menus.creation` | class with static `catalogue()`, `types()`, `canCreate(type)` | `CrmMenus`: the « Créer » actions, validated and filtered for the user | no creation actions |
| `menus.legacy_mobile` | callable(role): {items, create} | `CrmMenus` defaults: a role's former mobile shortcuts, read before the first save | none |
| `menus.migrations` | list of `version key => callable(&menu)` | `CrmMenus::data()`: read-through upgrades of saved menus, each once | none |
| `menus.open_pages` | list of pages | `CrmMenus::current()` and `validate()`: pages shown without a module permission and accepted as menu targets, added to `home`, `profile`, `calendar` | none |
| `menus.extend` | list of callable(surfaces, filter, user): surfaces | `CrmMenus::current()`: pages added to saved menus, before the administrator's recovery route | none |
| `renderer.brand` | `{title, name, homeLabel, team, teamInitial, space, environment, stylesheet, letterMark, icon}` | `CrmNext::brand()`: shell texts, then the `triplan_crm_next_brand` filter; the sign-in card's title suffix (`team`), wordmark (`name`) and mark: `stylesheet` is the bundle file that gives the colours and draws `.brand-symbol`, `letterMark` (true) when it draws no logo, so the card keeps the letter; the browser tab's icon: `icon` is its bundle file, a square PNG readable at 16 px on light and dark tabs | « CRM Next », no subtitle or environment; the sign-in card shows the name's first letter; an empty tab icon |
| `renderer.navigation` | callable(): menu surfaces | `CrmNext::config()` `navigation`, allowed pages and titles (Triplan: `CrmMenus::current()`) | no menu |
| `renderer.route_rule` | list of callable(page, query): ?bool | `CrmNext::config()`: the application decides first (true open, false denied) | open pages (`home`, `profile`, `access.open_pages`) or the page permission |
| `renderer.pages` | list of callable(): pages | `CrmNext::config()` `allowedPages`: pages outside the menu | none |
| `renderer.query_keys` | list of query keys | `CrmNext::config()` `route.query`: the scalar values passed to the page. The application lists only its own keys: they follow the core's, which always pass (`tab`, `view`, `doc`, `id`, `user_id`, `role_id`, `task_id`, `type_id`, `contact_id`, `comment_id`, `preview`, `access_denied`), and a repeated key counts once (#1454) | the core's keys |
| `renderer.titles` | list of `page => title` | `CrmNext::config()` `route.title`, over the menu's titles | the page slug in words |
| `renderer.route` | list of callable(route, page permission): route | `CrmNext::config()` `route` (`{page, query, title}`): the application's own route details | none |
| `renderer.config` | list of callable(config): keys | `CrmNext::config()`: the application's own `TriplanNextConfig` keys, added or replaced | none |
| `renderer.avatar_url` | callable(user id): string | `CrmNext::config()` `user.avatarUrl` | '' |
| `renderer.sign_in_pages` | list of `page => callable(): {title, auth, form, scripts?, styles?}` | `CrmNext::render()`: pages on the sign-in card besides `login`; the entry runs before any output (it may redirect) and `form` is the view drawn inside the card | `login` only |
| `i18n.defaults` | `{currency, holidays, …}` (keys of `CrmNextLocale`'s defaults) | `CrmNextLocale::settings()`: the application's defaults, before the `crm_next_i18n` filter | `EUR`, no holiday dataset |
| `navigation.landing` | callable(user id, requested URL): URL | `/CRM/login` for a signed-in user | `/CRM/home` |
| `signin.forgot_url` | callable(): URL | the sign-in form's « Mot de passe oublié ? » | `wp_lostpassword_url()` |
| `signin.google_client_id` | callable(): string | `CrmLoginFlow`: Google sign-in for administrators | no Google sign-in |
| `signin.alternate_login` | callable(path): bool | `CrmLoginFlow`: the sign-in page at another address of the CRM | `/CRM/login` only |
| `signin.alternate_url` | callable(host, path): bool | `CrmLoginFlow`: a CRM address besides `/CRM/…` (two-step verification stays in the CRM) | `/CRM/…` only |
| `history.snapshot_context` | list of callable(snapshot): snapshot | `ObjectSnapshot::capture()`: read-only context recorded with a snapshot | none |
| `history.record_filters` | list of callable(?snapshot): ?snapshot | `ObjectSnapshot::recordOnly()`: removes what another module versions | none |
| `history.linked_changes` | list of callable(&pending) | `HistoryRecorder::flush()`: versions of records changed with them | none |
| `history.retired_types` | list of `type => [restore, detail]` messages | `HistoryStore` (not listed), `HistoryRestore`, `HistoryAdmin` detail | none |
| `history.untitled` | callable(id): string | `HistoryStore::untitled()`: title of a retired type's version | `#id` |
| `history.restored` | list of callable(type, id) | `HistoryRestore::apply()` after the commit (no save hooks run) | none |
| `history.restore_policy` | callable(type, path, value): string | `RestorePolicy::reason()` ('' when restorable), after a masked value is refused | titles, contents, plain-text schema fields |
| `history.visible_attribute` | list of callable(type, path, field): ?bool | `RecordRevision::visibleAttribute()`, first answer wins | WordPress fields, terms, editable schema fields |
| `history.attributes` | list of callable(snapshot, schema): [snapshot, schema] | `RecordRevision::attributes()`: display-only projections | none |
| `history.sections` | list of `kind => section` | `RecordRevision::attributes()`, added to `post`, `terms` | none |
| `history.labels` | list of `key => label` | `RecordRevision` labels of fields without a schema label | WordPress field labels |
| `history.display` | list of callable(path, value, type): ?lines | `RecordRevision` display, first answer wins | terms, record links, decorated values |
| `history.relation_fields` | list of field names | `RecordRevision` display: shown as record links | relationship fields |
| `history.diff_projection` | list of callable(type, fields): fields | `RecordRevision::changedCount()`, on both sides | none |
| `history.historical` | list of callable(?snapshot, version, side): ?snapshot | `RecordRevision::view()`: an older version's recorded context | the snapshot |
| `history.view_fields` | list of callable(type, target, before, current): rows | `RecordRevision::view()`: read-only rows from related records | none |

**Erasing a person's data from the history (#1903).** Every version holds the whole record, so an application that
deletes a person erases the history too: the one exception to its « never deleted » rule, for server code only, without
a screen or an access check. Do the work inside `HistoryRecorder::unrecorded(callable)`, then, last,
`HistoryErasure::delete(ids)` for the records that went, `mask(ids, keep, title)` for those that must stay
(`keep(path, type)` names the values that remain; the rest reads « [Valeur confidentielle masquée] » and is never
restorable) and `renameActor(account id, name)`. All can run again.

Lead tabs (`TriplanCRM\CrmNextApp\Access::leadTab()`, formerly `CrmAccess::leadTab()`) are Triplan's, as are
the classic CRM's presence assets (`TriplanCRM\CrmNextApp\Presence::assets()`, formerly
`RecordPresence::assets()`) and history assets (`TriplanCRM\CrmNextApp\History::assets()`, formerly
`HistoryAdmin::assets()`). Lead trash/restore job receipts are `TriplanCRM\History\LeadJobReceipts::import()`,
formerly `HistoryStore::importLeadJobReceipt()`; the lead context and payment snapshot rules stay in
`TriplanCRM\History\LeadRevisionContext` and `PaymentHistory`. The datatable column-filter sanitizer is
`CrmNext\Core\Preferences\ColumnFilters::sanitize()`; `AdminAjaxHandler::sanitize_datatable_column_filters()`
delegates to it.

Modules: `rich-editor` (`CrmRichContent`, `CrmRichMedia`, `RichEndpoints`), `comments`
(`ObjectComments`, `CrmCommentThreads`), `media` (`CrmNextMedia`, `CrmNextDrive`) and `tasks` (`TaskModule`,
`TaskService`, `TaskStore`, `TaskPolicy`, `TaskTypes`, `TaskFields`, `TaskTitles`, `TaskAccess`, `TaskComments`,
the `TaskWorkflow` interface, and the job log `Jobs\TaskCenter` and `Jobs\TaskStore`). Triplan's task types,
object catalogue (`TaskCatalogue`), capacity workflow (`CapacityWorkflow`) and job sources (`TaskSources`:
lead jobs, Sheets rows, emails, WhatsApp; `recordCrm()`, `recordSheetRefresh()`, `finishRecovery()` moved there
from `TaskCenter`) are registered by `TriplanCRM\CrmNextApp\Tasks`. A file moved into the core starts with
its remaining wire and stored names recorded by the vocabulary ratchet (job `lead_ids` and `provider_status`,
the notifications column `edition_id`, an icon label). `menus` (`CrmMenus`: menu library, role assignment,
merged menus) and `users` (`CrmUsers`, `CrmNextUsers`, `CrmUserIdentity`; uses `menus`): Triplan's paths,
pages, creation types, former mobile menus, provider contacts upgrade and pages added to saved menus are
registered by `TriplanCRM\CrmNextApp\Menus`; its edition team colours per role, phone countries and contact phones by
`TriplanCRM\CrmNextApp\Users`. The classic Users page keeps `crm_list_users` and `crm_update_user_role` in
`AdminAjaxHandler` and its role form `crm_save_role` in `TriplanCRM\Services\CrmRoleRequest`; the invitation
`crm_invite_user` moved to `CrmUsers::inviteRequest()` (CRM Next uses it). The users lock and the « manage roles »
check are `CrmRoles::locked()` and `CrmRoles::canManage()` in the access core (menus need them without
users); `CrmUsers::locked()` and `canManageRoles()` delegate to them. `personal-pages` (`CrmNextPersonal`, `CrmProfile`,
`CrmAvatar`; uses `users`, which also holds the password service `CrmPassword`): Triplan's WhatsApp phone verification, its
calendar of assigned editions are registered by `TriplanCRM\CrmNextApp\Personal` (the module serves the interface
language itself through the core's `I18n\CrmNextLocale`, and `personal-pages.css` carries its calendar's dark theme,
which came from Triplan's `edition-calendar.css` until #1187); its staff reset email (catalog event `team_password_reset`)
is `TriplanCRM\Services\TeamPasswordEmail`. The ratchet records the wire key `whatsappReady` and the phone
verification messages. `CrmNext\Core\Lock::run()` is
the named database lock (`CreationService::locked()` delegates to it). The comment adapters (lead, contact, edition, task and provider
comments) are Triplan's and extend `ObjectComments`; the classic CRM's rich field, editor assets and TinyMCE
settings stay in `TriplanCRM\Support\Admin\CrmRichEditor`, whose `boot()` starts `RichEndpoints`.
The page itself is the core's `Renderer\CrmNext` (document, bootstrap configuration, sign-in card; views in
`Core/Renderer/Views/`), with the interface language `I18n\CrmNextLocale` (Triplan: dirhams and Moroccan
holidays); the sign-in is `Auth\CrmLoginFlow` (password, Google sign-in for administrators,
the Two-Factor, WP 2FA and Wordfence Login Security two-step verification) with `Auth\GoogleIdentityVerifier`. An
application with its own sign-in form calls `CrmLoginFlow::checkPassword()` and `checkCode()`: the page's decisions,
without a page, a redirect or a cookie (#1634). The
users module adds the password page (`CrmPassword::page()`, `Modules/Users/Views/password-form.php`) and
`personal-pages` the email change confirmation (`CrmProfile::verifyPage()`); Triplan registers both on the sign-in
card. Triplan's staging gate, plugin folder, brand, titles, route query keys, lead pipelines, finance, contact
segments, classic pages, field app and the team.triplan.ma address are `TriplanCRM\CrmNextApp\Shell`. Key order
inside `TriplanNextConfig` is not part of the contract (the application's keys follow the core's). The ratchet
records the word « provider » of the two-step verification plugins in `CrmLoginFlow` and the sign-in views.
PHPUnit keeps moved classes on the stubs of their old namespace through `tests/phpunit/core-namespace-stubs.php`.

`dashboards` (`CrmNextDashboards`, #1095): access to each dashboard (its CRM page's permission), filter checks,
default and saved desktop and mobile layouts, each account's versioned preferences (user meta
`_crm_next_dashboard_v1_{page}`, a named lock, the version checked again under it), the page context, saving and the
`triplan_next_dashboards` request. The module adds `TriplanNextConfig.dashboards` (`{pages: [{key, page, label}],
context: [keys]}`, through `renderer.config`) when it boots, so the front-end module's transport
(`dashboard-transport.js`) and canvas (`dashboards.js`) take the pages and the context lists from it. Triplan's four
dashboards (`overview`, `lead`, `sales`, `marketing`), their blocks and indicators (`LeadAnalyticsStore`,
`AdSpendStore`), the destination, year, month and quarter filters, the destinations and years lists and the commercial
indicators' extra access rule are `TriplanCRM\CrmNextApp\Dashboards`. A project adds its own indicators with the five
`dashboards.*` hooks and draws a block kind of its own with the front-end hook `dashboardRenderers` (#1238, [Hooks](#hooks-1297));
`dashboards.js` still knows the controls `destinations` and `year` by name (their choices come
from the context lists of the same names) and links an upcoming row to `edition/?edition_id=`.

`calendar` (`CrmNextCalendar`, `CalendarEvents`, #1116, ERP Next phase 6): the « Agenda » page (route `agenda`,
full width) and the `crm_next_calendar` request. Access is the permission of the CRM page `agenda`
(`CrmAccess::pagePermission()`); Triplan maps it to `organisation.agenda`, which follows the
menus: the menus of the office roles gained the link once with leave (#1377). The module stores its own events (private post type
`crm_next_event`: the event as JSON in `_crm_next_event`, its start and end as epochs in `_crm_next_event_start` and
`_crm_next_event_end` for the period query, the creation key in `_crm_next_event_request`): a title, a period (all
day or timed, at most a year), a place, notes and attendees among the staff who may open the agenda. Its author or
an administrator (`manage_options`) changes or deletes it, over the version read (409 otherwise), under a named lock;
a creation runs once per request key. Other modules and the application add read-only items with the hook
`calendar.sources`; an item links to its page. The `tasks` module adds « Tâches » (`TaskCalendar`, read from the
task index by `TaskStore::due()`): the tasks due in the period, canceled ones aside, at their due time; the user's
own, or every task in an administrator's « Équipe » view, as in the task list; hidden without `organisation.tasks`.
Triplan adds « Mes éditions » (`TriplanCRM\CrmNextApp\Personal::agendaItems()`): the editions the account is
assigned to, as in « Mon calendrier », with the trips still under way at the period's start; each opens in
« Mon calendrier ». The front-end module (`calendar-host.js`, `calendar-data.js`,
`calendar-page.js`, `calendar-page.css`) draws one FullCalendar grid (month, week or list; « Équipe » or « Les
miens »; each source shown or hidden; public holidays) with the core calendar styles, and edits an event in the
shell dialog. FullCalendar (`assets/fullcalendar/`) is a core vendor file since this module: an application that
uses the calendar or the personal pages copies it with the core. Triplan also needs the classic route file
`public/pages/agenda.php` (a 404: the classic CRM has no agenda).

`contacts` (`ContactChannels`, #1117, ERP Next phase 6): a contact's labeled phones and e-mail addresses. Two ACF
repeaters, `contact_phones` (`id`, `label`, `country_code`, `number`, `whatsapp`) and `contact_emails` (`id`, `label`,
`email`, `primary`), hold at most 20 rows each with one selected row each (the WhatsApp number, the primary address),
mirrored into the single fields `contact_phone`, `contact_country_code`, `contact_formatted_phone` and
`contact_email`. `read()` shows a single field the repeaters lack as a selected row without writing, with the
fingerprint `channels_version`. The application's contact save calls `begin()` (the record's access and type, its lease
claim `_crm_presence`, the fingerprint, the checked rows, a snapshot of the fields the save may write), then `commit()`
and, on failure, `rollback()`; a new primary address resets `contact_email_verified`. `boot()` registers the
repeaters' ACF group. Triplan's post type `contact`, ACF keys `field_triplan_contact_*`, field store, phone catalogue and
rules, status taxonomy, contact form fields and e-mail ownership mark are `TriplanCRM\CrmNextApp\Contacts`; its contact
save in `AdminAjaxHandler` and the old class name `TriplanCRM\Support\Contacts\ContactChannels` (an alias) are
unchanged. The ratchet records the stored flag `whatsapp`. The front-end module's card (`contact-channels.js`,
`contact-channels.css`; `window.CrmNextContactChannels` with `mount(host, record, options)`, `validate(record)` and
`rowsView(record)`) shows and edits them in a record. A contact's own card edits them in the open record's session
(`options.getSession`; `options.readOnly()` locks it) and keeps its open editor through a record re-render unless
its channels changed. A linked card (`options.linked`) shows the contact of another record (`record.contactId`),
opens that contact's own session through `options.api` (`contact(id)`, with the core record editor's kind `contact`)
and also edits its first and last names, birthday and gender. `options.openContact(id)` adds « Ouvrir le contact »;
`options.linked.link(card)` adds « Changer le contact lié », whose picker gets `card.record()`, `locked()`, `dirty()`,
`dead()` and `run(work)` (the card stays busy during the work and shows its error). New phones take the first of
`TriplanNextConfig.phoneCountries`. Triplan's `lead-contact-link.js` keeps `window.TriplanContactChannels`: the
contact's own card, or a lead's « Contact lié » with Triplan's transport and the picker that searches, creates and
links another contact.

`CrmNextContacts` (#1117) gives an application without contacts of its own the « Contacts » page (route `contacts`)
and the `crm_next_contacts` request: `config`, `list` (search, status, trash, column filters and sort), `counts` and
`read`, and the writes `save`, `create`, `trash` and `restore` (POST only). A contact is a post of
`ContactChannels::postType()`, registered here when it is the default `crm_next_contact`: first and last names,
gender, birthday, city, address, notes and status as meta (`CrmNextContacts::FIELDS`), its full name and search text
in `_crm_next_contact_name` and `_crm_next_contact_search`. Access is the permission of the CRM page `contacts`. A
save checks and writes its fields and, when sent, its channels (`ContactChannels::begin()`, then `commit()`; on
failure the fields are restored and the channels rolled back). Save, trash and restore run under the record's lease
(`presence.actions`; a read sends the revision); a trashed contact is read only until it is restored, published. A
creation (first and last names, e-mail address and phone, through `ContactChannels::first()`) runs once per request
key under a named lock and takes the first status. The front-end module (`contact-host.js`, `contact-data.js`,
`contact-record.js`, `contacts-page.js`, `contacts.css`, with the channel card) registers the kind `contact` (blocks
« Identité », « Contact » and « Notes », each edited in place; « Autres actions » trashes or restores), the page
`contacts` (the list of `contacts-page.js` with the hook `contactsPage`'s description: statuses, the columns ID,
name, phone, e-mail, city and creation date, the trash) and the creation form `contact`. To use it, an application:

- lists `crm_next_contact` in `records.types`, maps the page `contacts` to a permission (`access.page_permission`)
  and returns it for the contact posts in `access.record_permission` (the channels' check);
- lists in `presence.roles` every role that edits contacts, besides `administrator`. With roles created in the CRM,
  that is every CRM role, listed once `roles.built_in` is registered:
  `Hooks::add('presence.roles', ...array_keys(CrmRoles::manageable()))`. The presence endpoint refuses a missing role
  (403) unless `access.ajax_permissions` maps `triplan_record_presence` to a permission saved for it, so its people
  open a contact but cannot edit it. The list gives no right by itself: a contact's lease still needs the permission
  of the page `contacts`, at each renewal too (see `presence.can_edit` above);
- calls `ContactChannels::boot()` and `CrmNextContacts::boot()` before `RecordPresence::boot()`;
- provides `contacts.phone_countries` and, if it wants, `contacts.statuses` and `creationTypes.contact` (the create
  menu);
- loads `contact-host.js` with the modules' entry files.

A link to `contacts?contact_id=<id>` opens that contact beside the list; « Créer » opens the new contact this way.
`contact_id` is one of the core's route keys (`renderer.query_keys`), so the application does not list it (#1299).

Triplan does not boot it: its contacts keep their own model, request, kind and page, which replace the module's;
Triplan's `contact-segments.js` describes its list in `contactsPage`.

## Portable tooling

Another CRM Next application (ERP Next) runs the same checks, tests and preview on its own tree (#1096). It copies:

- the front-end core and the modules it chooses, with `assets/crm-next/core-manifest.json`;
- `includes/CrmNext/` (core and the PHP modules of those modules) with `includes/CrmNext/manifest.json`, and the
  files each PHP module lists under `files` (menus: `assets/data/menu-icons.json`);
- the files of `tests/crm-next-portable.json`: this document and the protocol, the tooling, the preview fixtures of
  its modules, the Jest setup, the Jest suites and Python tests whose modules it has (each entry names them), the
  PHPUnit bootstrap and the tests of `tests/phpunit/CrmNext/` whose modules it has (a test needs the modules whose
  `CrmNext\Modules\<Folder>` namespace it uses).

`python scripts/crm-next-portable-tree.py [--modules tasks] [--out DIR --keep]` assembles such a tree in a
temporary folder, with a shell composed there from `shell.html` and the manifest and no Triplan file, and runs the build checks, the PHP check, the
listed Jest suites, the Python tests and, when `php` is on the path and this checkout has its Composer packages,
the `crm-next` PHPUnit suite in it; that run fails if PHP loaded a file from outside the tree other than
PHPUnit's own. `--discover` tries every `crm-next-*` suite and Python test there: those that pass are the listed
ones, the others test Triplan's pages, kinds and preview fixtures. `tests/jest/crm-next-triplan.test.js` checks
that the list names existing files and known modules; the Triplan-only cases taken out of portable suites (classic
holiday parity, edition editor assets, the shell page bootstrap, Triplan's record kinds on the shared host,
`index.html` against the core shell) live there too.

| Tool | Use in another application |
|---|---|
| `scripts/build-crm-next.py` | `--check-core [--bundle DIR]`: the core rules (reach, module uses, module shell lines, vocabulary ratchet, dictionaries) on the core and the modules present; a module of the manifest that is absent is skipped. `compose_project()` composes a project's shell ([Module shell lines](#module-shell-lines-1304)). `--check` and the build stay Triplan's. No step writes the asset version: the renderer computes it ([Asset version](#asset-version-1271)). |
| `scripts/check-crm-next-php.js` | `--root DIR`, `--scan a,b` (default Triplan's `triplan-crm.php,includes,admin,public,config`), `--prefixes 'Acme\,CrmNext\'` (classes whose existence is checked), `--baseline FILE` (empty: none), `--protocol FILE`. A missing front-end manifest, baseline or protocol skips that rule with a note. A module whose `uses` or `files` are missing from the tree fails; ratchet entries of absent modules are ignored. |
| Jest | `tests/jest/setup.js` loads bundle files only (`i18n.js`, `legacy-names.js` when present, `vendor/confirmations.js`, `hooks.js`, `host.js`). Triplan's `jest.config.js` runs `tests/jest/setup-triplan.js` first, which loads the classic confirmation and alert services, so the classic copy wins as on Triplan pages. |
| PHPUnit | Suite `crm-next` (`tests/phpunit/CrmNext/`, `vendor/bin/phpunit --testsuite crm-next`) on the generic bootstrap `tests/phpunit/crm-next-bootstrap.php`: WordPress, ACF and Action Scheduler stubs and an autoloader for `CrmNext\` and `CrmNext\Tests\`. Triplan's `tests/phpunit/bootstrap.php` requires it first. Another application needs PHPUnit 11 and a `phpunit.xml` naming that bootstrap and folder; the portable tree writes one. The module tests (`DashboardsModuleTest`, `ContactsModuleTest`, …) register their module's hooks on the neutral `TestRegistration`. |
| Preview | `python scripts/preview-crm-next.py --port 5182 [--bundle DIR] [--app FILE\|none]` (or the variables `CRM_NEXT_PREVIEW_BUNDLE`, `CRM_NEXT_PREVIEW_APP`). The generic server serves the bundle, the core actions (nonce, presence, revisions, comments, workspace and table preferences) and the fixtures of the modules present in the bundle. The application module (default `scripts/crm_next_application.py`, Triplan's; `none`: a neutral application) runs inside the preview and calls `register_fixture(fn)`, `register_action(names, handler, post=)`, `register_route(fn)`, `register_upload(action, operation)`, `register_records(ids, sections, comments, comment_target, presence, reads)`, `application(home=, pages=, title=, navigation=, brand=, config=, config_order=, …)` and `configure(module, NAME=value)` to replace a module fixture's defaults. |
| Golden reference | `capture.py --generic --server PATH [--server-arg OPTION] [--ready PATH]`: record another application's preview with the scenarios of the generic modules; `--compare` then compares two captures (see `tests/browser/crm-next-golden/README.md`). |

**Sample data** (#1303). The fixtures `scripts/crm_next_<module>_fixtures.py` are portable, so their samples are
neutral: no lead, trip edition or other record of one application. Triplan's examples live in its own files,
`scripts/crm_next_triplan_samples.py` (tasks, users, menus, personal pages) and
`scripts/crm_next_triplan_dashboards.py` (its four dashboards), which `scripts/crm_next_application.py` gives to
`configure()`. A new sample follows the same split.

- A sample links only to samples that exist: the tasks take their contacts from the contacts module's fixture
  (`catalogue()`), and none when that module is absent; each notification names and opens a task of the list
  (`NOTIFIED`).
- An application whose tasks link to other records replaces `RELATION_TYPES`, `CATALOGUE` and `URLS`; one whose
  dashboards filter by its own records adds them to `LISTS`.
- The preview serves with a queue of 128 waiting connections (`PreviewServer`): a page asks for all its files at once,
  and the standard queue of 5 refused some of them.
- `tests/python/test_crm_next_preview_portable.py` checks all of this on the neutral application: titles and menu in
  both languages, no word of Triplan's business in any generic answer, every notification and linked contact
  readable, 60 connections waiting at once. Triplan's tasks have `test_crm_next_triplan_task_fixtures.py`.

Triplan keeps its results: the preview with Triplan's application module answers as before (timestamps aside),
and every Jest, Python and PHPUnit case still runs (the Triplan-only ones in `crm-next-triplan.test.js`). #1303
changed two things there on purpose: the three notifications, listed in the bell of every page and so in every golden
capture, and one agenda title. Compare a change with its base branch (`capture.py --baseline origin/develop`).

## Neutral names (#1187)

Core globals were first named `Triplan*` or `Prototype*` (`TriplanNextConfig`, `PrototypeControls`, …). They have
neutral `CrmNext*` names (table below), and core files move to them family by family; a new core global gets a
neutral name. The ratchet `legacyNames` in `core-manifest.json` covers every core script, listed or not: a script
that is not listed may name no earlier global, and an entry is removed when it reaches 0. Every count reached 0 with
#1268 and the list is empty, so `build-crm-next.py --check-core` and `tests/jest/crm-next-core.test.js` refuse any
earlier global name in the core, a new core script included. Since #1298 the ratchet also covers module scripts, and
the modules move to the neutral names one by one (« Removal » below).

**Compatibility module `legacy-names`.** Triplan's code and its tests still use the earlier names; the core and the
generic modules use only the neutral ones (#1298). `legacy-names.js` (a module of `core-manifest.json`, not core) keeps them working. Direction: the neutral name is
a window accessor and the value lives under the earlier name, so code that sets, deletes or redefines the earlier name
is seen through the neutral one (Triplan's tests delete and reassign earlier names), and the same object answers to
both names whichever script sets it first. Do not delete a neutral name where the earlier one is still read: that
removes the accessor. A value set under either name before the file
loads is kept; when both are set, the earlier name's value wins. It loads right after the dictionaries
(`<!--CRM_NEXT_I18N-->`), before `hooks.js`: its `shell` in the manifest places it there, and
`tests/jest/setup.js` loads it after `i18n.js` when the bundle has it. The compatibility module is Triplan's: no other
module lists `legacy-names` in its `uses` (checked by `--check-core` and Jest), and no module script names an earlier
global (the legacy-name ratchet), so an application built from the generic modules does not copy it.

**Configuration.** The page bootstrap (`CrmNext::document()`, the preview) sets the configuration under both names,
`window.CrmNextConfig=window.TriplanNextConfig={…}`, so `i18n.js` and the shell's inline line read `CrmNextConfig`
before any script loads.

| Neutral name | Earlier name | Defined by |
|---|---|---|
| `CrmNextConfig` | `TriplanNextConfig` | the page bootstrap |
| `CrmNextAssets` | `TriplanNextAssets` | `assets.js` |
| `CrmNextFormat` | `TriplanNextFormat` | `format.js` |
| `CrmNextEditor` | `TriplanNextEditor` | `record-editor.js` |
| `CrmNextActions` | `TriplanNextActions` | `workspace-actions.js` |
| `CrmNextMenuNav` | `TriplanNextMenuNav` | `menu-nav.js` |
| `CrmNextAvatar`, `CrmNextTheme`, `CrmNextAccountMenu` | `TriplanNextAvatar`, `TriplanTheme`, `TriplanAccountMenu` | `account-menu.js` |
| `CrmNextWorkspacePreferences` | `TriplanWorkspacePreferences` | `workspace-preferences.js` |
| `CrmNextResponsiveWorkspace` | `TriplanResponsiveWorkspace` | `responsive-workspace.js` |
| `CrmNextRowContextMenu` | `TriplanRowContextMenu` | `row-context-menu.js` |
| `CrmNextControls` | `PrototypeControls` | `controls.js` |
| `CrmNextCalendarPicker` | `PrototypeCalendar` | `calendar.js` |
| `CrmNextCopy`, `CrmNextMotion`, `CrmNextSkeleton` | `PrototypeCopy`, `PrototypeMotion`, `PrototypeSkeleton` | `ui.js` |
| `CrmNextUiMotion` | `TriplanUiMotion` | `vendor/motion.js` |
| `CrmNextLayout` | `PrototypeLayout` | `layout.js` |
| `CrmNextRecordActions` | `PrototypeRecordActions` | `record-actions.js` |
| `CrmNextRecords` | `PrototypeRecords` | `records.js` |
| `CrmNextSegments` | `PrototypeSegments` | `segments.js` (the same object as `CrmNextUiSegments`) |
| `CrmNextUiSegments` | `TriplanSegments` | `vendor/segments.js` |
| `CrmNextShell` | `PrototypeShell` | `shell.js` |
| `CrmNextTabs` | `PrototypeTabs` | `tabs.js` |
| `CrmNextTabGroups` | none | `tab-groups.js` |
| `CrmNextConfirm` | `TriplanConfirm` | `vendor/confirmations.js` (or the classic copy, loaded first) |
| `CrmNextAlerts` | `TriplanAlerts` | `collection-table.js` (or the classic copy) |
| `CrmNextReservationDropdown` | `TriplanReservationDropdown` | `vendor/reservation-dropdown.js` |
| `CrmNextReservationScope` | `TriplanLeadEditionFilter` | `vendor/reservation-dropdown.js` (the dropdowns' past-departures switch) |
| `CrmNextPipelineDropdown` | `TriplanPipelineDropdown` | `vendor/pipeline-dropdown.js` |
| `CrmNextContactPhone` | `TriplanContactPhone` | `vendor/contact-phone.js` |
| `CrmNextCollectionTable` | `PrototypeCollectionTable` | `collection-table.js` |
| `CrmNextTableReorder` | `PrototypeTableReorder` | `table-reorder.js` |
| `CrmNextTableChrome` | `TriplanDatatableChrome` | `vendor/table-chrome.js` |
| `CrmNextTableFramework` | `TriplanAdminDatatableFramework` | `vendor/table-framework.js` |
| `CrmNextTableExport`, `CrmNextTableExportFormats` | `TriplanTableExport`, `TriplanTableExportFormats` | `vendor/export.js`, `vendor/export-formats.js` |
| `CrmNextDateRangePresets`, `CrmNextTableRangeFilters` | `TriplanDateRangePresets`, `TriplanTableRangeFilters` | `vendor/date-range-presets.js`, `vendor/table-range-filters.js` |
| `CrmNextRichEditor`, `CrmNextMentionCards` | `TriplanRichEditor`, `TriplanMentionCards` | module `rich-editor`: `vendor/rich-editor.js`, `vendor/mention-cards.js` (#1298) |
| `CrmNextRichMedia`, `CrmNextRich` | `TriplanRichMedia`, `PrototypeRich` | module `rich-editor`: `live-rich-editor.js` (the preview's: `rich-editor.js`) (#1298) |
| `CrmNextComments` | `TriplanNextComments` | module `comments`: `comments.js` (#1298) |
| `CrmNextMenuData`, `CrmNextMenuEditor` | `TriplanNextMenus`, `TriplanNextMenuEditor` (no pair: only the module read them) | module `menus`: `menu-data.js`, `menu-editor.js` (#1298) |
| `CrmNextContactsPage` | `PrototypeContactsPage` | module `contacts`: `contacts-page.js` (#1298) |
| `CrmNextUserData`, `CrmNextUserPhone` | `TriplanNextUsers`, `TriplanNextUserPhone` | module `users`: `user-data.js`, `user-phone.js` (#1298) |
| `CrmNextUsers`, `CrmNextUsersPage`, `CrmNextAvatarEditor` | `PrototypeUsers`, `PrototypeUsersPage`, `TriplanNextAvatarEditor` (no pair: only modules read them) | module `users`: `users.js`, `users-page.js`, `profile-avatar.js` (#1298) |
| `CrmNextPersonalPage` | `TriplanNextPersonalPage` (no pair: only the module read it) | module `personal-pages`: `personal-pages.js` (#1298) |
| `CrmNextDashboards`, `CrmNextDashboardCharts` | `PrototypeDashboards`, `PrototypeDashboardCharts` | module `dashboards`: `dashboards.js`, `dashboard-charts.js` (#1298) |
| `CrmNextDashboardLayout`, `CrmNextDashboardMotion` | `TriplanDashboardLayout` and `PrototypeDashboardLayout`, `TriplanDashboardMotion` and `PrototypeDashboardMotion` (no pair: only the module read them; the classic dashboards keep their sources) | module `dashboards`: `vendor/dashboard-layout.js`, `vendor/dashboard-motion.js` (#1298; the workshop's alias files `dashboard-layout.js` and `dashboard-motion.js` are no longer built) |
| `CrmNextTaskPage`, `CrmNextTaskTypesPage` | `PrototypeTaskPage`, `PrototypeTaskTypesPage` | module `tasks`: `task-page.js`, `task-types-page.js` (#1298) |
| `CrmNextTaskData`, `CrmNextTasks`, `CrmNextTaskCenter`, `CrmNextTaskTypeData`, `CrmNextTaskTypes`, `CrmNextTaskTypeEditor`, `CrmNextTaskDatePicker`, `CrmNextTaskFields`, `CrmNextTaskTitles` | `TriplanNextTasks`, `PrototypeTasks`, `TriplanNextTaskCenter`, `TriplanNextTaskTypes`, `PrototypeTaskTypes`, `PrototypeTaskTypeEditor`, `TriplanNextDatePicker`, `TriplanTaskFields`, `TriplanTaskTitles` (no pair: only the module read them; the classic task files keep `TriplanTaskFields` and `TriplanTaskTitles`) | module `tasks`: `task-data.js`, `tasks.js`, `task-center.js`, `task-types.js`, `task-type-editor.js`, `vendor/task-fields.js`, `vendor/task-titles.js` (#1298) |

**Generated copies.** Six core files are generated by `build-crm-next.py` from a source that keeps the earlier
names; the build renames them (`NEUTRAL_COPIES`, pairs read from `legacy-names.js`): `table-reorder.js` and
`segments.js` (from `prototypes/crm-leads/`), `vendor/motion.js`, `vendor/segments.js`, `vendor/export-formats.js`
and `vendor/export-worker.js` (from the classic CRM; the export worker and its formats take the same name). Every other
core file is edited in place (`OWNED`, `RUNTIME_SHARED`, or not built); none had to become a copy.

**Removal (#1298).** The modules move to the neutral names one by one, with their portable tests. A module's own
globals (`PrototypeTasks`, `TriplanNextUsers`, …) take a `CrmNext*` name too, and the pair goes into
`legacy-names.js`, so Triplan's code keeps the earlier name. A module that names no earlier global drops
`legacy-names` from its `uses`; an application without Triplan's code then no longer copies the compatibility
module, and Triplan keeps it while its own code and tests use the earlier names. The compatibility module's table
names other modules' globals without using them, so the isolation check does not count it. Done: `media`,
`rich-editor` (the golden harness refreshes the editor through `CrmNextRichEditor`), `comments`, `calendar`,
`menus`, `contacts`, `users`, `personal-pages`, `dashboards`, `tasks`. A module global that only modules read takes
its neutral name with no pair. Since 2026-12-15 no module script names an earlier global (`legacyNames.counts` is
empty) and no module lists `legacy-names` in its `uses`; `--check-core` and Jest refuse a module that lists it.
`crm-next-portable-tree.py --modules <module>` checks a project without the compatibility module.

## Requests (#1187)

Core and module scripts talk to the server through `CrmNextTransport.read()`, which owns the admin-ajax envelope
([protocol](crm-next-protocol.md#transport)). A script keeps its own wording and rules through the options:

- `messages`: its text for `session` (no nonce or URL), `origin` (another site), `offline` (no answer), `invalid`
  (not JSON), `uncertain` (a write whose result is unknown), `denied` (401 or 403 without a server message),
  `failed` (any other refusal without one) and `incomplete` (see `object`). A server message always wins.
- `timeout`: milliseconds before the request aborts, as the caller's `signal` would.
- `object`: the answer's `data` must be an object, otherwise the read fails with `incomplete`.
- `write`: the uncertain-write rule ([protocol](crm-next-protocol.md#uncertain-outcome)); `nonce` replaces the page
  nonce; `keepalive` lets the request outlive the page.

`values` may be a `FormData`: it is posted as it is (multipart, files included), with the action and nonce set on it.

A refusal carries `status`, `code`, `data` and `confirmed` (the server answered under 500 with `success: false`:
nothing was saved). A request the transport never sent (no session, another site) is `confirmed` too. A script with
another rule sets its flags on the error it receives: the creation wizard keeps a creation `uncertain` unless the
server refused it with 400, 403, 404 or 422 or it was never sent, and lets an abort through.

The transport captures `fetch` when it loads (later fixture replacements never reach live data), so a test stubs
`window.fetch` first and then evaluates `transport.js`; a suite that installs its stub inside each test loads the
transport with a stand-in that forwards to `window.fetch`. The ratchet `ownRequests` counts what is left; the core's
own scripts (`workspace-actions.js`, `workspace-preferences.js`, `collection-table.js`, `create-wizards.js`) moved
first, then the modules one at a time: `users` (`user-data.js`, which also marks an uncertain write `saved`), `menus`
(`menu-data.js`: a save or delete without a usable answer is uncertain, a refusal never is) and `tasks`
(`task-data.js` keeps « Action refusée. » and the `confirmed` and `retry` flags its forms read; in `task-center.js` a
relaunch left without an answer is uncertain), `comments` (`comments.js`, 60 s at most: a refusal under 500 or a
request never sent frees the draft, any other failure keeps it), `media` (`media-library.js`, always multipart: a
change left without a usable answer is uncertain, a refusal only when the server says so), `personal-pages`
(`personal-pages.js`: a refusal carries the server's data; a cancelled request stays an abort), `dashboards`
(`dashboard-transport.js`, 25 s at most: a preference save left without an answer or refused with 500 or more is
uncertain) and `rich-editor` (`vendor/rich-editor.js`, `vendor/mention-cards.js` and `live-rich-editor.js`, with
the rich nonce: an upload of the image picker left without an answer is « non confirmé »). Those two `vendor/` files
are the CRM Next copies (`RUNTIME_SHARED`, never regenerated); the classic CRM's sources keep their own `fetch`.
Then the core's table files: `vendor/export.js` (the export's pages), `vendor/table-range-filters.js` (the departure
calendar highlights) and `vendor/reservation-dropdown.js` (the lead form's edition choices) send the table's own
payload, a `URLSearchParams` whose repeated keys the transport keeps, with its own nonce (`triplanAdminData.nonce`).
Last, `vendor/table-core.js`: the table preferences (kept alive past the page) and its built-in row loader, which
every CRM Next table replaces with its own `ajax` today (its Triplan option lists and lead trash change went through
the transport too, then left the copy: see below). No core or module script sends a request itself any more: the
ratchet's `counts` is empty, and a new script that does fails `--check-core`.

The CRM Next copy of `vendor/table-core.js` no longer carries the Triplan code CRM Next never ran (#1187 part 5):
the lead pipeline and payment helpers (`renderCrmStatus`, `renderCrmPaymentBadge`, `getCrmPipelineConfig`…), its
fixed status lists, the named option sources (`filterConfig.optionsSource`; a column gives `filterConfig.options`,
a list or a function returning one) and the lead trash change with its pending-row filter (CRM Next trashes leads
through `workspace-actions.js`). The classic CRM keeps all of them in its own sources. Its Triplan words went from
311 to 121, and `vendor/export.js` from 2 to 0.

`vendor/table-core.js` reads no earlier global name either: the core's own objects by their neutral names
(`CrmNextTableChrome`, `CrmNextTableRangeFilters`, `CrmNextConfirm`, `CrmNextAlerts`), and what Triplan's classic
pages added through hooks (`getAdminDatatableHook(name)` reads `CrmNextHooks`): `mobileTable` (`isMobileTable(dt)`,
`setLoading(table, loading)`, `syncSelection(dt)`), `tableDecorator` (`setLoading(table, loading)`) and
`recordPanels` (`copyId(button, status)`, `bindActionMenu(button, menu)`). CRM Next provides none of them, so the
table keeps its own behavior: its own loader, the clipboard copy of a row ID, the plain bulk-action menu.

## Not yet in the core

- The page bootstrap and the preview set the configuration under both names (`CrmNextConfig` and Triplan's
  `TriplanNextConfig`, [Neutral names](#neutral-names-1187)). `vendor/contact-phone.js` (Triplan's lead and contact
  phone field) is in the core list but only Triplan uses it since #1187: Triplan's workspace part fills it
  (`prepare`) and checks it before a full save (`validate`).
- Core files still contain Triplan knowledge recorded by the ratchet (707 counted words after #1187 and #1600):
  - `vendor/table-core.js` (116 counted words, about half of them name joins the pattern matches, such as
    `enableAdminDatatable…` read as « leAd »; the rest are Triplan's per-type preference keys such as
    `activityLeadsCols`, the related-lead table state, the lead date helpers and the leads workspace markup), and the
    styles that could not move without a cascade risk (214 words in `styles.css`, see [Styles](#styles));
  - files #1187 did not cover: `vendor/table-chrome.css` (57: the leads pipeline pills, bulk menu and filter chips, the
    editions table pipeline), `responsive-workspace.js` (51) and `responsive-workspace.css` (26) (Triplan's record kinds
    and their sections: lead summary, payments, edition and evaluation details), `row-context-menu.js` (42: the pages
    and record kinds behind a row), `vendor/reservation-dropdown.js` (40: the edition scope and lead choices),
    `workspace-actions.js` (29: lead actions, WhatsApp, payments), `vendor/table-framework.js` (25: name joins such as
    `scheduleAdminDatatable…`, and the pending lead trash rows), `controls.js` (21: edition, seats and trip filters),
    `collection-table.js` (17: payment and lead tones, the lead ID copy), `shell.js` (14: the search provider's leads
    and editions), `holidays.js` (10: the editions calendar's holiday markup), and under 10 each in
    `vendor/table-range-filters.js`, `vendor/pipeline-dropdown.css`, `record-actions.js`, `vendor/table-chrome.js`,
    `tabs.js`, `presentation.css`, `menu-nav.js`, `table-reorder.js`, `tabs-extra.css`, `vendor/confirmations.css` and
    `vendor/export-formats.js`. Each goes the same way as #1187 part 5: a hook or a record-type specification, or
    `triplan.css` for a rule that can move without a cascade risk.
- PHP (#1048, all steps on staging since 8 December 2026): by the owner's decision, Triplan keeps
  `TeamRoutes` (team.triplan.ma), the classic CRM shell, record creation, its dashboard indicators, the edition calendar
  and WhatsApp verification. The PHP ratchet's remaining words can only go down by renaming wire or stored
  names (a contract change) or third-party wording: « provider » in `Auth/CrmLoginFlow.php` (167) and the
  sign-in views (14), the Two-Factor plugins' word for a verification method; « whatsapp » in personal pages
  (6: the wire key `whatsappReady`, the phone verification messages); the job response keys `lead_ids` and
  `provider_status` (`Jobs/TaskCenter.php`), the notifications column `edition_id` (`TaskStore.php`) and the
  « Destination » icon label (`TaskTypes.php`, stored task types may use it).


### Navigation menu state

The sidebar stays as the user left it (#1535): `CrmNextWorkspacePreferences` saves its state to the account, next to
the folded record sections, under the reserved kind `navigation`. An application registers nothing.

- `minimized`: the sidebar is reduced to its icons (above 1000 px; the drawer below that width always starts closed).
- `open.<menu item id>`: an open submenu, at any level. The id is the menu item's `id` (letters, digits, `_`, `-`, 80 at
  most); a submenu without one works but is not remembered. When merged menus repeat an id, the next ones get a `~`.
- Only true states are stored, the latest 200, so submenus removed from a menu do not pile up.
- `shell.js` and `workspace-host.js` read the state while they draw the menu, so `workspace-preferences.js` loads before
  `shell.js`. A submenu opened in the minimized menu's panel also opens in the menu.
- `shell.html` minimizes the sidebar itself, before the first paint, and hides the menu while `#app` has
  `data-nav-pending`: a slow first load never shows another menu state. `workspace-host.js` removes that
  attribute as soon as it has drawn the menu, so a page that then fails to open leaves the menu usable.
- A long menu starts on the current page's link (`CrmNextShell.revealActive()`).

A click on a menu link often opens the next page before the save ends. On `pagehide`, `workspace-preferences.js` leaves
the unsaved choices (record sections too) in `sessionStorage`; the next page of that tab and account shows them and saves
them again. Choices the server refused, or left more than a minute ago, are not taken over.

### Groups of open tabs

Open records can be grouped (#1677): a name, one of six colours and a run of tabs side by side. An application registers
nothing, except the names of its own kinds (hook `tabs.names`).

- Make one: drop a tab on the middle of another one, or use the tab's menu (right-click, the context menu key or
  Shift + F10; Shift + right-click keeps the browser's menu). A tab dropped near another one's edge only moves; dropped
  in an open group it takes its place there, on a folded one it joins at the end, on the empty row it leaves its group.
- A click on the name folds the group; the record on screen stays, and the group that holds it gets a thicker outline.
  The three dots (or a right-click on the name) rename, colour, ungroup or close it, with the usual question about unsaved
  changes. A group disappears with its last tab. Alt + arrows move a tab among its own group, or over a whole group.
- A record opened from the record on screen, or from a menu or dialog opened there, joins that record's group. From the
  list, the search or the menu it stays outside.
- Closing the record on screen goes on with its group: the last one loaded, else the closest tab, which then loads.
- `workspace-host.js` keeps the tabs and their order; `tab-groups.js` keeps who belongs to which group, draws the groups
  and saves them. `CrmNextWorkspace.opened()` lists loaded records only: pages use it for their open-row markers.

**Opened together** (#1687): a kind's `companions(record)` names the records that belong with the one just opened, the
travellers of one booking for instance. Its tab then opens in a group of that name with theirs, in the given order. They
are unloaded tabs: no request and no lease before their first click.

- It happens once, when the record's tab is new, wherever it was opened from. A tab put in a group by hand stays there, and
  so does a record opened from a group a person made. When a companion is already in a group, the record
  joins it, after its last tab.
- An automatic group is not saved to the account and does not count in its limit, until a person renames it, colours it or
  adds a tab to it by hand. A record opened from one of its records joins it, unless it has companions of its own.

**Saved to the account**: `CrmNextWorkspacePreferences`, reserved kind `tabs`, stored by `CrmNextTabGroups` in the user
meta `_crm_next_tab_groups_v1`; one group per change, so two browser tabs do not undo each other. Record names are
never stored: `CrmNextTabGroups::forPage()` reads them for each page (`TriplanNextConfig.tabGroups`). Limits: 20 groups, 50
tabs each, 40 characters. Folding is not saved.

After a reload the page starts on its list with the groups folded behind « Revenir aux fiches ouvertes »; a record loads on
its first click, or when its turn comes as the tabs beside it are closed. Records of a module the page does not load stay in the saved group, unseen. Tabs outside a group are not
kept. Phones (767 px and below) show no tabs, so no groups, and change nothing in the saved ones.

### Application workspace sections

A project can register `CrmNextHooks.provide('workspaceLayout', kind => layout)` before
opening a record. Return `{anchor: '.school-details', blocks: [['identity', '[data-school-block="identity"]']]}`
for its own kind, or `undefined` to keep the built-in definition. The anchor wraps only
the registered sections: the controller moves those live nodes into its responsive grid
and removes the empty anchor. Keep record identity outside it. Block names are stable
preference keys; register the same names with PHP `preferences.sections`.

The existing section controller owns accordion state, fullscreen/restore, keyboard handling,
motion and draft-preserving DOM moves. A project provides its content and inline editors;
it must not copy the section controller or impersonate a Triplan record kind.

Fullscreen needs nothing from the project (#1600). While a section is expanded, the controller marks the host
(`workspace-block-mode`) and every element between the host and its grid (`workspace-block-container`); the shared
stylesheet hides whatever sits beside that path. A record may therefore wrap its sections in any element, at any
depth. Never name a record's wrapper in `responsive-workspace.css`: until #1600 a list of three wrappers there blanked
every other record. A host may be the scroller's child (a record) or its parent (a side pane): the scroll position
saved and restored is that of the `.record-scroll` that holds the grid.
