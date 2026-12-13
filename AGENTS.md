# Instructions for coding agents

This repository is ERP Next: the starting point for new ERP projects built the Triplan way (same
stack, same way of working, same CRM v2 components). Read `README.md`, `ROADMAP.md` and the
short `docs/ACTIVE_SESSION.md` first.

For a new client interview or an unfinished cahier des charges, use the
[interview skill](.agents/skills/erp-next-interview/SKILL.md). Save progress privately
per client. Ask about the charte graphique and carry approved visual decisions into kickoff.

For planning or starting a new project, follow the [erp-next-kickoff skill](.agents/skills/erp-next-kickoff/SKILL.md).
Map the brief to a validated issue plan and preview dependencies and parallel groups before
approval. Every new client kickoff provisions that plan on GitHub. Offer the owner a choice
to start the client coordinator at handoff or later. Development sessions launch only in
the client project when the owner starts work. Each group requires an independent test
report, targeted fixes and retesting as needed, then verified staging before dependents.

## Source of truth

Triplan CRM (`milnoir/triplan-crm`) is the main project. Its way of working, and from ROADMAP
phase 5 its shared CRM core, are taken from there by `npm run sync`.

- Improve shared behavior in Triplan first, under Triplan's own rules; then sync.
- Never edit `upstream/triplan/`: it is a verbatim mirror written by the sync.
- Never edit kit files produced by `copy` entries in `sync/triplan.json`: they are regenerated.
  - To change one, change Triplan or the entry's placeholder rules.
- Kit files listed under `derived` are adapted by hand:
  - keep them generic;
  - use only the placeholders listed in `sync/triplan.json`;
  - after carrying over a Triplan change, run
    `node scripts/sync-from-triplan.mjs --reconciled <kit file>`.
- Update `modules.json`, the README status table and `ROADMAP.md` whenever a phase or a module
  changes status.

## Working with the owner

- Answer first, in short plain sentences; use numbered steps only when the order matters. Report
  findings and changes of plan as they come up, and end with what is done, what is not, and any
  decision left to the owner.
- The owner decides in the chat: pushes, syncs, kickoff choices, and anything that touches Triplan
  or another project. Ask once with a recommendation; do not ask again for something already
  granted in the session.
- Changes to Triplan CRM happen in a Triplan session, under Triplan's own `AGENTS.md` (all v2 and
  CRM Next work stays on its `develop`; nothing goes to its `main` without the owner). From here,
  Triplan is only read, by the sync.
- Projects started from ERP Next (for example `my_workspace\Aventura`) follow their own rules;
  do not change them from an ERP Next session.
- At the end of a working session, update `docs/ACTIVE_SESSION.md`.

## Environment (the owner's Windows computer)

- Shell commands run in Git Bash. If Git reports an SSL certificate error, run
  `git config http.sslbackend schannel` in the repository.
- Prefix Git commands that take a `<rev>:.<dotfile>` argument with `MSYS_NO_PATHCONV=1`, or Git
  Bash rewrites the path.
- `gh` (GitHub CLI) is logged in as `milnoir`, which owns `milnoir/erp-next` and
  `milnoir/triplan-crm`.
- Node 18+ and Python 3 are installed. PHP 8.3 and Composer are portable, not on the `PATH`:
  `PHP_BINARY=/c/Users/ikissane/tools/php/php.exe COMPOSER_PHAR=/c/Users/ikissane/tools/php/composer.phar npm run test:starter`.
- npm hangs with the user-level `.npmrc` (its `cafile`). Add `--userconfig=/dev/null` to npm
  commands instead of changing that file.

## Demo

`npm start` assembles the plugin starter like a kickoff (`.starter/demo/`) and serves it with its
own preview (see `demo/README.md`). The demo shows what the kit produces; nothing is restyled on
the way out.

- Change the look or the sample data in the kit (`kit/assets/crm-next/app.css`,
  `kit/scripts/crm_next_application.py`), never in the mirror or a copied file.
- After a sync that touches `upstream/triplan/assets/crm-next/` or the preview scripts, open the
  demo and read the server output and the browser console.
- Check demo changes at 375, 768, 1024 and 1440 px in light and dark mode, in French and with
  `?locale=en`, with no Triplan colour, logo or name left on the generic pages.

## Checks before committing

- `npm run check` (document links, scripts, module catalog).
- `npm run sync:check`.
  - It fails when Triplan moved on, which is normal between syncs. Sync only at a kickoff or when
    the owner asks; then run `npm run sync`, review, and commit the sync on its own.
- For kit changes: `npm run test:starter` (it runs `apply-kit` into `.starter/` with
  `tests/starter/values.json`, then the starter's own checks) must pass with no leftover
  placeholder.

## Git

- One branch, `main`.
- Commit completed work with its documentation.
- Push only after the owner's OK in the session.

## Plugin starter

The kit carries a WordPress plugin starter: the main file, `includes/autoloader.php`, the
project's registrations in `includes/App/` and its tests. A kickoff copies the CRM Next core and
the chosen modules into it from the mirror with `kit/scripts/crm-next.mjs` (see
`docs/BACKEND.md`).

- Keep `includes/App/` generic: no Triplan record, role or page.
- Never copy CRM Next files into `kit/`: `crm-next.mjs` takes them from `upstream/triplan/`.
- When a module's status changes in Triplan, update `modules.json`, the README table and, if a
  module adds services or hooks, `includes/App/` and its PHPUnit test.
