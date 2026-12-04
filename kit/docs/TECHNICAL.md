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
| `{{PLUGIN_MAIN_FILE}}` | Plugin bootstrap and module wiring |
| `includes/` | PHP code: models, services (business logic), REST/AJAX handlers, support classes |
| `admin/` | Internal CRM presentation and entry points |
| `public/` | Public pages and components, if the project has a public site |
| `assets/` | CSS, JavaScript, fonts and images served to browsers (the only web-reachable folder) |
| `tests/phpunit/`, `tests/jest/` | PHP and JavaScript checks; see the test configuration for discovery |
| `scripts/` | Deployment, server tests and maintenance scripts; never deployed |

<!-- KICKOFF: replace or extend this table with the real layout once the plugin starter is
in place: ERP Next core files (synced, never edited here), project modules and adapters,
and where each business entity lives. -->

## Main behavior references

<!-- KICKOFF: one bullet per business behavior with its maintained document (data model,
permissions, payments, scheduled jobs, notifications, integrations). Money is always
computed on the server. -->

## Validation

Install from lockfiles when dependencies are absent: `composer install` and `npm ci`.
Run checks appropriate to the affected behavior:

```sh
vendor/bin/phpunit --testsuite <suite>
npm test -- --runInBand
git diff --check
```

<!-- KICKOFF: list the PHPUnit suites defined in phpunit.xml and which are blocking. -->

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
