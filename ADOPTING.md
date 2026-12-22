# Adopting ERP Next in an existing project

This guide is for a coding agent, or a developer, working in **another repository** who was asked
to "apply ERP Next" to it: give it the Triplan way of working and the CRM Next interface with its
PHP services. A new project does not need it: the `erp-next-kickoff` skill does all of this (see
the [README](README.md)). Changing ERP Next itself instead? Read [AGENTS.md](AGENTS.md).

Follow the steps in order. Steps 1 and 2 end with a checkpoint: show the user what you found and
wait for their confirmation before changing any code.

## Prompt to give your agent

Paste this into the agent session opened in the existing project:

```text
Apply ERP Next (https://github.com/milnoir/erp-next) to this project.
It is a private repository: get it with `gh repo clone milnoir/erp-next` outside this project,
then read its ADOPTING.md and follow it in order.
Show me the inventory and the plan (steps 1 and 2) before changing any code.
```

## 0. Get ERP Next

1. Clone it **outside** the target project: `gh repo clone milnoir/erp-next <erp-next folder>`.
   A "not found" error means the account in use has no access to the private repository: stop
   and tell the user. Never rebuild ERP Next from memory, screenshots or another project.
2. Note the commit: `git -C <erp-next folder> rev-parse HEAD`. Step 5 records it.
3. Read its [README](README.md), [modules.json](modules.json), [docs/BACKEND.md](docs/BACKEND.md)
   and Triplan's [crm-next-core.md](upstream/triplan/docs/crm-next-core.md) and
   [crm-next-protocol.md](upstream/triplan/docs/crm-next-protocol.md).
4. Optional: see the interface with `npm start` (needs Python 3), and check the starter with
   `npm install` then `npm run test:starter`.

ERP Next's stack is a **WordPress plugin** (PHP 8.2+), hosted and tested like Triplan CRM. If the
project is not a WordPress plugin and cannot become one, stop after step 1: the user decides.

## 1. Inventory the project (read only)

| Topic | What to find | Used for |
|---|---|---|
| Plugin | Main file, PHP namespace, autoloader or Composer map, minimum PHP version | Where the starter's bootstrap goes |
| Earlier ERP Next | An `ERP-NEXT.md` naming an ERP Next commit from before ROADMAP phase 5: the project copied the interim front end (`index.html`, `src/`, `modules/`, `app.config.js`) | That front end is replaced, not merged |
| Routes | Existing `/CRM/` pages, rewrite rules, the query var `triplan_crm_page` | Conflicts with the CRM Next route |
| Sign-in and roles | Roles, capabilities, who sees which page | `includes/App/Access.php` and the menu sections |
| Records | Entities, where they are stored, their AJAX or REST endpoints | Access map; record kinds and pages in `assets/crm-next/app.js` |
| Server-computed values | Money, totals, stock | Stay on the server |
| Way of working | `AGENTS.md`, skills, workflow docs, `.htaccess`, deploy and test scripts, CI | Which kit files to take and which to merge |
| Languages and currency | Interface languages, currency, date formats | `includes/App/Shell.php` |

**Checkpoint 1:** show the user this inventory and any open question.

## 2. Plan

1. Choose the modules with the user from [modules.json](modules.json). The core and menus are
   always included; only `available` modules can be copied.
2. Write the project record `erp-next.json` as described in the
   [kickoff skill](.agents/skills/erp-next-kickoff/SKILL.md) (values of every placeholder,
   including `PHP_NAMESPACE` and `PLUGIN_MAIN_FILE`, and the modules).
3. List, file by file, what the kit would add and what it would replace: build the starter in an
   **empty** folder outside the project and compare it with the project:

   ```text
   node <erp-next folder>/scripts/apply-kit.mjs --target <empty folder> --values erp-next.json
   ```

4. For each existing file the starter also has (main file, `.htaccess`, `composer.json`,
   `package.json`, `AGENTS.md`, deploy and test scripts), propose a merge.

**Checkpoint 2:** show the user the modules, the files added, the merges and what is removed.

## 3. Apply

- Copy the agreed files from the built folder, with `includes/CrmNext/`, `assets/crm-next/`
  (including the composed shell `index.html`), the copied tests (`tests/jest/crm-next-*`,
  `tests/python/`, `tests/phpunit/CrmNext/` and `crm-next-bootstrap.php`), the copied
  `scripts/` tools and `crm-next.lock.json` exactly as built.
- In an existing main file, keep the project's code and add the starter's three lines: the
  autoloader, `App\Registrations::boot()` and `App\Plugin::boot(__FILE__)`. If the project has
  its own autoloader, map `CrmNext\` to `includes/CrmNext/` there instead.
- Remove an interim front end copied from ERP Next, once the user agrees.
- Adapt `includes/App/` (see [docs/BACKEND.md](docs/BACKEND.md#what-a-project-adapts)): roles,
  menu sections, the access map of the project's AJAX actions, languages and currency.
- Give every submenu an `id` that is unique in its menu (letters, digits, `_`, `-`), or the account
  will not keep it open. Register no section kind named `navigation`: the core keeps the menu's
  state under that name.

- Set the project's brand in `assets/crm-next/app.css`, with a `--focus` outline in each theme
  block at 3:1 or more against its surface and canvas; register the project's record kinds and
  pages in `assets/crm-next/app.js` (see [docs/BACKEND.md](docs/BACKEND.md#the-front-end)).
  The sign-in card loads `app.css` for the project's colours. Once `app.css` draws the
  project's own logo, set `HAS_LOGO` to `true` in `includes/App/Shell.php`, so the card shows
  it instead of the name's first letter.
  For a browser tab icon, put a square PNG readable at 16 px in `assets/crm-next/identity/`
  and set `TAB_ICON` to `'identity/<file>.png'`; the local preview reads it there too (see
  [docs/BRANDING.md](docs/BRANDING.md)).

## 4. Verify

- `node scripts/crm-next.mjs check`, `npm ci` then `npm test`, `composer install` then
  `vendor/bin/phpunit --testsuite field`, `python scripts/build-crm-next.py --check-core` and a
  PHP lint of the plugin.
- `python scripts/preview-crm-next.py --port 5182` shows the CRM locally with synthetic data.
- The project's own tests still pass.
- On staging, after deployment: the plugin activates, `/CRM/login` opens, `/CRM/` pages open
  after sign-in, the project's existing pages still work, and `.htaccess` answers 403 for
  `AGENTS.md`.

Report what passed, what failed and what could not be run.

## 5. Record

Write `ERP-NEXT.md` at the project root, as the kickoff does: the ERP Next commit and date, the
modules, kit files still to reconcile, how to pick up later ERP Next improvements, and the rule
that CRM Next files are never edited in the project.

## Stop and ask the user when

- the project is not a WordPress plugin;
- an existing route, role or page would change behavior for current users;
- a money or permission rule would move;
- a CRM Next file would need a change: it goes to Triplan CRM first.
