# {{PROJECT_NAME}} — technical guide

Start with [CONTEXT.md](CONTEXT.md) and [AGENTS.md](../AGENTS.md).
Dated feature notes are in `releases/`.

<!-- KICKOFF: one line recording the date and commit this code map was last reconciled
against. -->

## Runtime and code map

This is a WordPress plugin, loaded by `{{PLUGIN_MAIN_FILE}}`; it is not a standalone PHP
application. It is deployed to `wp-content/plugins/{{PLUGIN_DIR}}/` on the server.
<!-- KICKOFF: from the technical specifications: the PHP and Node versions (production PHP
version first), the Composer namespace map, required WordPress plugins (ACF or others),
and any external service the plugin depends on. -->
Check the test workflow and the lockfiles when changing dependency requirements.

| Path | Purpose |
|---|---|
| `{{PLUGIN_MAIN_FILE}}` | Plugin bootstrap: autoloader, the project's registrations, CRM Next services and the `/CRM/` route |
| `includes/autoloader.php` | Class loading (PSR-4): `CrmNext\` from `includes/CrmNext/`, `{{PHP_NAMESPACE}}\` from `includes/`; Composer only installs test tools |
| `includes/App/` | The project's registrations on the CRM Next PHP core (`Registrations::boot()`, called right after the autoloader): brand, page titles and interface language (`Shell`), roles and the AJAX module map (`Access`), menu sections and permission keys (`Navigation`), the generic modules' hooks (`Modules`), services and route (`Plugin`) |
| `includes/CrmNext/` | CRM Next PHP core and generic modules (`CrmNext\`), copied from Triplan CRM through ERP Next; never edited here; see [crm-next-core.md](crm-next-core.md#php-core-1048) and the [protocol](crm-next-protocol.md) |
| `includes/` (other folders) | The project's own PHP: models, services (business logic), REST/AJAX handlers |
| `assets/crm-next/` | CRM Next front end: the core and the chosen modules (copied, never edited here) with the project's shell (`index.html`), entry (`app.js`) and brand (`app.css`); the renderer computes the bundle version from these files ([asset version](crm-next-core.md#asset-version-1271)) |
| `assets/` (other folders) | CSS, JavaScript, fonts and images served to browsers (the only web-reachable folder) |
| `crm-next.lock.json` | The copied CRM Next files with their checksums, modules and source commits |
| `public/` | Public pages and components, if the project has a public site |
| `tests/phpunit/`, `tests/jest/`, `tests/python/` | PHP, JavaScript and Python checks; `tests/phpunit/CrmNext/`, `tests/phpunit/crm-next-bootstrap.php`, the `tests/jest/crm-next-*` and `tests/python/test_crm_next_*` suites are copied with CRM Next |
| `scripts/` | Deployment, server tests, the CRM Next copy (`crm-next.mjs`), CRM Next's checks and local preview (copied) with the preview's application module (`crm_next_application.py`), and maintenance scripts; never deployed |

CRM Next files (the `crm-next.lock.json` list) change only through
`node scripts/crm-next.mjs assemble --source <erp-next checkout>`, after the change reached Triplan CRM and
ERP Next; `node scripts/crm-next.mjs check` verifies them. A change under `assets/crm-next/` needs no
build step: the renderer computes the bundle version from the deployed files, so browsers load the new
files after the next deployment. Menu sections must keep
the permission keys the core fixes (`organisation.tasks`, `configuration.users`,
`configuration.menu-builder`). CRM Next text goes through `CrmNextI18n.t()` with French as the source
language; the languages offered and the currency are set in `includes/App/Shell.php`
([crm-next-core.md, Interface language](crm-next-core.md#interface-language)).
The project's record kinds and pages are registered in `assets/crm-next/app.js`
([crm-next-core.md, Application contract](crm-next-core.md#application-contract-1094)).

The local preview serves the CRM with synthetic data and no WordPress:
`python scripts/preview-crm-next.py --port 5182`, then open `http://127.0.0.1:5182/CRM/home/`. The generic
modules bring their fixtures; the project's name, page titles and example data are in
`scripts/crm_next_application.py`.

<!-- KICKOFF: extend this table with the project's modules and adapters and where each
business entity lives. -->

## Main behavior references

<!-- KICKOFF: one bullet per business behavior with its maintained document (data model,
permissions, payments, scheduled jobs, notifications, integrations). Money is always
computed on the server. -->

## Records and personal data

- **A record type is not a page of the site.** Register the project's record types, and the
  taxonomies only they use, with `public`, `publicly_queryable` and `show_in_rest` set to `false`,
  as the generic modules do. Otherwise WordPress publishes their titles, so customers' names, in its
  REST API, its search and its pages. ACF can register a type on the server with its own settings,
  so check there too: `https://{{PRODUCTION_HOST}}/wp-json/wp/v2/<type>` answers 404 to a visitor.
- **The change history is never deleted, with one exception: erasing a person's data.** Every
  version holds the whole record, so deleting the record leaves full copies in the history.
  `CrmNext\Core\History\HistoryErasure` deletes the versions of a record, masks what they hold
  except the values you name, or replaces an author's name. See « Erasing a person's data from the
  history » in [crm-next-core.md](crm-next-core.md#php-hooks).
  - It is server code, without a screen or an access check: the code that calls it decides who,
    which records and when. Nothing in the core or the generic modules calls it.
  - It covers the history of records only. Names in tasks, comments and groups of tabs stay.
  - A masked value cannot be restored with the core's default rules. A project that provides
    `history.restore_policy` must refuse `ObjectSnapshot::MASKED` itself.

## Validation

Install from lockfiles when dependencies are absent: `composer install` and `npm ci`.
Run checks appropriate to the affected behavior:

```sh
vendor/bin/phpunit --testsuite <suite>
npm test -- --runInBand
node scripts/crm-next.mjs check
python scripts/build-crm-next.py --check-core
python -m unittest tests/python/test_crm_next_*.py
git diff --check
```

After a change to a page's toolbar or to the row above a table, also measure them in a browser. It needs Chrome or Edge,
opens every page of the preview's menu at several widths, takes about a minute, and the server tests do not run it:

```sh
python tests/browser/crm-next-golden/strip.py --server scripts/preview-crm-next.py --ready /CRM/home
```

PHPUnit suites (`phpunit.xml`): `field`, the project's tests and CRM Next's (`tests/phpunit/CrmNext/`),
blocking; `crm-next`, CRM Next's alone, on the generic stubs `tests/phpunit/crm-next-bootstrap.php` that the
project's `bootstrap.php` loads first; `legacy`, allow-listed older tests, non-blocking (a new project has none
and reruns its own tests there). The Jest suite `crm-next-php-core.test.js` checks the PHP core boundary and
every class the plugin names (`node scripts/check-crm-next-php.js` alone); classes of generic modules the
project did not copy are listed in `tests/jest/fixtures/crm-next-php-class-baseline.json`, which
`crm-next.mjs assemble` writes.

The PHP unit harness uses WordPress stubs, not a live WordPress database. Report missing
tools or failed checks rather than claiming a pass. `scripts/server-test.sh` (the routine
run, on the hosting server) and the weekly GitHub Actions workflow
(`.github/workflows/test.yml`) run a PHP lint on the production PHP version and the test
suites; blocking and non-blocking steps are defined in that workflow file, which the script
reads from the tested commit. Triggers are listed in
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md). Deployments (`scripts/deploy.sh`) do
not run the tests; run `scripts/server-test.sh` on a PR's head commit before merging it.

Timezone-dependent tests must not depend on the runtime's tzdata release: use instants
every release agrees on.

Money changes additionally require staging verification using real data before merge.
API work needs relevant REST or WP-CLI smoke evidence, including access scoping. UI changes
need the viewport and interaction checks in AGENTS. Documentation-only work needs accurate
links, consistency and whitespace checks; it does not require unrelated runtime tests or
deployment.

## Local and remote operations

Read [DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md) before Git/deployment work.
Do not pull `develop` into a feature checkout merely to run or upload files.
Keep credentials and local tool configuration out of tracked documentation.
Project skills under `.agents/skills/` travel with their Git revision; see
[SKILLS.md](SKILLS.md) for the catalog and validation commands. Personal skills, local
agent configuration and secrets do not automatically travel with a clone.
Lessons learned on this stack (Windows shells, the hosting server, WordPress pitfalls)
are in [WORKING-TOGETHER.md](WORKING-TOGETHER.md#stack-lessons).

### Server debug logging

Keep `WP_DEBUG`, `WP_DEBUG_LOG` and `WP_DEBUG_DISPLAY` at `false` on staging and
production (`wp-config.php` is on the server, not in this repository). PHP errors and the
plugin's `error_log()` calls then go to the host's rotated per-site logs. To debug
temporarily, set `WP_DEBUG_LOG` to a file path outside the web root, then set it back to
`false`; a growing `wp-content/debug.log` can reach tens of gigabytes.

Command-line PHP (WP-CLI, cron) can log elsewhere: when its `error_log` setting is a relative
path, it writes a file named `error_log` in the folder it starts from. A cron entry that begins
with `cd <site folder>` puts it in the web root, where anyone can read it. Block it in the site
root's `.htaccess` (on the server, not in this repository), above the blocks WordPress and the
cache plugin manage:

```apache
RewriteEngine On
RewriteRule (^|/)error_log - [F]
```

Check: `curl -s -o /dev/null -w '%{http_code}' https://{{PRODUCTION_HOST}}/error_log` prints `403`,
and so does the staging address. The rule stays even when the file is gone: it can come back.
<!-- KICKOFF: the paths of the host's per-site error logs for production and staging. -->

## Web access to the plugin folder

The plugin folder `wp-content/plugins/{{PLUGIN_DIR}}/` sits inside the web root, so any file
deployed there can be downloaded unless a rule blocks it. The plugin's root `.htaccess`
must allow-list what the web may reach:

- static files under `assets/` with a web extension: CSS, JS, `.map`, images (`png`,
  `jpg`/`jpeg`, `gif`, `svg`, `webp`, `avif`, `ico`), fonts (`woff`, `woff2`, `ttf`, `otf`,
  `eot`) and `mp4`/`webm`;
- the exact paths of the few PHP entry points that must be reached directly (payment
  callbacks, for example). Prefer a REST route or `admin-ajax.php` over a new entry point.

Every other URL answers 403: docs, tests, scripts, `vendor/`, config, notes, data and
metadata files (`.json`, `.md`, `.txt`, `.html`, `.scss`, even under `assets/`) and every
other PHP file. WordPress, WP-CLI and cron read files from disk and are not affected.

- A file a browser, a provider or a menu must reach goes under `assets/` with a listed
  extension. A new PHP entry point needs its exact path in the `.htaccess` rule. Moving or
  renaming an entry point breaks it unless the rule changes in the same commit.
- WP-CLI scripts under `scripts/` start with a guard that answers 403 unless `PHP_SAPI` is
  `cli`, or stop unless `WP_CLI` is defined.
- Never commit customer data or exports to the repository.
- Check: `curl -s -o /dev/null -w '%{http_code}' https://{{PRODUCTION_HOST}}/wp-content/plugins/{{PLUGIN_DIR}}/AGENTS.md`
  prints `403`, while the site and the CRM load without a 403 in the browser's network panel.
<!-- KICKOFF: list the project's PHP entry points allowed by the root .htaccess. -->
