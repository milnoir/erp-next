# The plugin starter's PHP

A project started from ERP Next is a WordPress plugin. Its server side has two parts:

- the **CRM Next PHP core and generic modules** (`includes/CrmNext/`, namespace `CrmNext\`),
  copied byte for byte from Triplan CRM through ERP Next and never edited in the project;
- the **project's registrations** (`includes/App/`, the project's namespace), which tell the core
  who the application is, who may do what and which menus exist.

The kit's files are in [`kit/`](../kit/); the core's own description is in Triplan's
[crm-next-core.md](../upstream/triplan/docs/crm-next-core.md#php-core-1048) (with every PHP hook)
and the wire contract in [crm-next-protocol.md](../upstream/triplan/docs/crm-next-protocol.md).
A project receives both documents in its `docs/`.

## Load order

1. The plugin's main file loads `includes/autoloader.php`: `CrmNext\` from `includes/CrmNext/`,
   the project's namespace from `includes/`. Composer only installs the test tools.
2. `App\Registrations::boot()` registers the project's answers to the core's hooks
   (`CrmNext\Core\Hooks`) before any core service runs: the application name and root, the private
   storage folder (constant `CRM_PRIVATE_DIRECTORY`, set in `wp-config.php`), then `Shell`,
   `Access`, `Navigation` and `Modules`.
3. `App\Plugin::boot()` boots the core services, then those of the modules the project copied
   (a module that is absent is skipped), and adds the `/CRM/` route: `/CRM/` and `/CRM/<page>`
   go to `CrmNext::render()` after the core's access guard. Activating the plugin writes the
   rewrite rules.

## What a project adapts

Everything in `includes/App/` belongs to the project. The starter's version is a working default.

| File | What it sets | Typical change |
|---|---|---|
| `Shell.php` | Brand text (name, team initial, a « Staging » label on the staging host), the sign-in card's colours (`app.css`) and mark (`HAS_LOGO`: true once `app.css` draws the project's logo, set by a kickoff with a logo; false shows the name's letter), the browser tab's icon (`TAB_ICON`: a square PNG under `assets/crm-next/identity/`, set by a kickoff from the approved icon or a raster logo; empty keeps an empty icon), page titles, interface languages and currency, public holidays (every dataset copied under `assets/crm-next/holidays/`) | Currency, languages offered, titles of the project's pages, the query keys only its pages read (`renderer.query_keys`, added to the core's) |
| `Access.php` | Built-in roles, admin-only pages, the permission each record type and each AJAX action needs (`access.object_permission`, `access.ajax_permissions`), the records with history and presence (`records.types`: the contacts), the roles admitted to record leases (`presence.roles`: every CRM role) | The project's roles; one entry per record type and per AJAX action group |
| `Navigation.php` | Menu sections and their permission keys (`tree()`: « Relations » with « Contacts », « Organisation » with the dashboard, « Agenda » and the tasks, « Configuration »), the pages the menu editor offers, the safe-link rule for menus (`normalize()`) | The project's sections and pages, and any query key its pages use |
| `Modules.php` | The generic modules' hooks: which records the rich editor may attach images to, the task pages, the password and email-confirmation pages, avatars, an example dashboard (page `dashboard`, two blocks, no indicators yet), the contacts' phone country codes, and the « Créer » menu (`creationTypes`: contact and task) | One `rich.scopes` answer per record type that has comments or rich text; the project's dashboards, blocks and indicators; its phone country codes and contact statuses; its own kinds in the « Créer » menu |
| `Plugin.php` | The services booted and the `/CRM/` route | Rarely: the services of the project's own modules |

Rules the core fixes:

- Menu sections must keep the permission keys `organisation.tasks`, `configuration.users` and
  `configuration.menu-builder`; the `configuration` section is the administrator's way back in.
- The menus module is always copied: the core draws its navigation from it.
- AJAX actions follow the protocol: one `admin-ajax.php` action per service, an operation name, a
  nonce, the `{success, data}` envelope and the uncertain-outcome rule. The core's guard checks
  only the actions that `access.ajax_permissions` maps; an action it does not know is left to its
  handler, which must then check access itself. Map every project action.
- Money and other totals are computed on the server.

## The project's own code

Business records, services and their AJAX handlers go in the project's own folders under
`includes/` (for example `includes/Orders/`), in the project's namespace, and register themselves
from `includes/App/`.

## The change history and personal data

The history of a record is never deleted, with one exception: erasing a person's data (Triplan
#1903). Every version holds the whole record, so deleting the record leaves full copies there.

- `CrmNext\Core\History\HistoryErasure` deletes the versions of a record, masks them except the
  values the caller names, or replaces an author's name. `HistoryRecorder::unrecorded()` runs the
  erasure without recording it. How to use them: « Erasing a person's data from the history » in
  [crm-next-core.md](../upstream/triplan/docs/crm-next-core.md#php-hooks).
- It is server code, without a screen or an access check: the code that calls it decides who, which
  records and when. **The core, the generic modules and the starter never call it.** Triplan's
  deletion of a customer account does (#1751), behind a switch that is off; that code is Triplan's
  own and is not in the mirror.
- It covers the history of records only. Names in tasks, comments and groups of tabs stay.
- A masked value is never restored: the core refuses it before it asks a project's own rules (hook
  `history.restore_policy`).

A project's kit says the same in its `docs/TECHNICAL.md`, « Records and personal data ».

## The front end

The CRM page is CRM Next's application contract (Triplan #1094, « Application contract » in
`docs/crm-next-core.md`):

- `assets/crm-next/index.html`, the project's shell, is written by `scripts/crm-next.mjs`: the
  core's `shell.html` with the chosen modules' stylesheets and scripts, placed as
  `core-manifest.json` says (« Module shell lines » in `docs/crm-next-core.md`), the project's
  `app.css` right after the core's `styles.css`, and `app.js` last. It is recorded in the lock and
  never edited by hand.
- `assets/crm-next/app.css` (the project's file) sets the brand colours and mark over the core's
  tokens. The starter's version is ERP Next's neutral palette. The account initials, checked
  switches and tab outlines follow its accent and control border. A project can also set the
  dashboard charts (`--crm-chart-1` to `--crm-chart-6`) and the status labels (`--crm-tone-…`, in
  both theme blocks): see « Theme colours » in `docs/crm-next-core.md`.
- `assets/crm-next/app.js` (the project's file) registers the project's record kinds
  (`CrmNextHost.kind`) and pages (`CrmNextHost.page`), extends the shared workspace
  (`CrmNextWorkspace.extend`), then calls `host.start()`. The generic modules register their own
  kinds and pages from their entry files. The project's other front-end files go beside them in
  `assets/crm-next/`, never in a copied file.
- No build step versions that folder: since Triplan #1271 the renderer computes the bundle version
  from the deployed files (`CrmNext::assetVersion()`, cached until a file is added, removed or
  rewritten), so browsers load changed files after the next deployment.

`python scripts/preview-crm-next.py --port 5182` serves the CRM locally with synthetic data and no
WordPress. `scripts/crm_next_application.py` (the project's file) gives it the project's name,
page titles, tab icon (read from `TAB_ICON` in `includes/App/Shell.php`) and example data; the
generic modules bring their own fixtures.

## Tests

- `tests/phpunit/`: `bootstrap.php` loads CRM Next's generic WordPress stubs
  (`crm-next-bootstrap.php`), adds the few the plugin needs, then loads the plugin.
  `App/StarterTest.php` checks the registrations, the services booted for the copied modules, the
  route, the permission tree, the AJAX map, the link rule, the example dashboard, the contacts'
  records and presence, the « Créer » menu, the sign-in card's colours and mark, and the tab
  icon.
  `CrmNext/` holds CRM Next's own portable tests. Suites in `phpunit.xml`: `field` (both, blocking),
  `crm-next` (CRM Next's alone) and `legacy` (non-blocking).
- `tests/python/test_preview_icon.py`: the local preview shows the tab icon `Shell.php` names
  (`TAB_ICON`), or the empty icon.
- `tests/jest/crm-next-*.test.js` and `tests/python/test_crm_next_*.py`: Triplan's suites for the
  copied files, copied with them when every module they need is copied.
- `tests/browser/crm-next-golden/strip.py`: the controls above every table keep one height and one
  row (Triplan #1714), measured in Chrome or Edge. The command is in the kit's `docs/TECHNICAL.md`,
  « Validation ». Run it by hand in an assembled project (here, `.starter/all-modules` after
  `npm run test:starter`): no other check does.
- `python scripts/build-crm-next.py --check-core`: the core bundle's own checks.
- `node scripts/check-crm-next-php.js --scan includes,<main file> --prefixes '<Namespace>\,CrmNext\'`:
  the PHP core boundary and every class the plugin names. Classes of generic modules the project
  did not copy, named behind `class_exists()` in `includes/App/`, are listed in
  `tests/jest/fixtures/crm-next-php-class-baseline.json`, which `crm-next.mjs assemble` writes.
- `node scripts/crm-next.mjs check`: the CRM Next files and the shell match `crm-next.lock.json`
  and the bundle version is current.

In ERP Next, `npm run test:starter` builds two test projects and runs all of them (see the
[README](../README.md#the-plugin-starter)).

## Changing CRM Next files

A change to `includes/CrmNext/` or `assets/crm-next/` goes to Triplan CRM first, reaches ERP Next
through the sync, then reaches the project with
`node scripts/crm-next.mjs assemble --source <erp-next checkout>` (the modules of the existing
lock, or `--modules a,b` to change them). The script refuses to overwrite a copied file that was
changed in the project.
