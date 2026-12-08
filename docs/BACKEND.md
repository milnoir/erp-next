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
| `Shell.php` | Brand text (name, team initial, a « Staging » label on the staging host), page titles, interface languages and currency, public holidays (every dataset copied under `assets/crm-next/holidays/`) | Currency, languages offered, titles of the project's pages |
| `Access.php` | Built-in roles, admin-only pages, the permission each record type and each AJAX action needs (`access.object_permission`, `access.ajax_permissions`) | The project's roles; one entry per record type and per AJAX action group |
| `Navigation.php` | Menu sections and their permission keys (`tree()`), the pages the menu editor offers, the safe-link rule for menus (`normalize()`) | The project's sections and pages, and any query key its pages use |
| `Modules.php` | The generic modules' hooks: which records the rich editor may attach images to, the task pages, the password and email-confirmation pages, avatars | One `rich.scopes` answer per record type that has comments or rich text |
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
from `includes/App/`. Their front end goes beside `assets/crm-next/`, never inside it. Until
Triplan issue #1094 brings the CRM Next shell and application entry into the core, record pages
cannot be registered in the front end yet: the kickoff records this as an issue.

## Tests

- `tests/phpunit/`: WordPress stubs (`bootstrap.php`) and a test of the starter
  (`App/StarterTest.php`) that checks the registrations, the services booted for the copied
  modules, the route, the permission tree, the AJAX map and the link rule. Suites in `phpunit.xml`:
  `field` (blocking) and `legacy` (non-blocking).
- `tests/jest/crm-next-*.test.js`: Triplan's suites for the copied CRM Next files, copied with
  them.
- `node scripts/crm-next.mjs check`: the CRM Next files match `crm-next.lock.json` and the bundle
  version is current.

In ERP Next, `npm run test:starter` builds two test projects and runs all three (see the
[README](../README.md#the-plugin-starter)).

## Changing CRM Next files

A change to `includes/CrmNext/` or `assets/crm-next/` goes to Triplan CRM first, reaches ERP Next
through the sync, then reaches the project with
`node scripts/crm-next.mjs assemble --source <erp-next checkout>` (the modules of the existing
lock, or `--modules a,b` to change them). The script refuses to overwrite a copied file that was
changed in the project.
