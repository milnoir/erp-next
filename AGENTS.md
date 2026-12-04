# Instructions for coding agents

This repository is ERP Next: the starting point for new ERP projects built the Triplan way (same
stack, same way of working, same CRM v2 components). Read `README.md`, `ROADMAP.md` and the
short `docs/ACTIVE_SESSION.md` first.

Starting a new project? Follow the `erp-next-kickoff` skill (`.agents/skills/erp-next-kickoff/`).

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
- Node 18+ and Python 3 are installed; PHP is not (Triplan runs PHP tests on its server).

## Demo

`demo/` serves the mirrored CRM Next unchanged with a neutral look (`npm start`; see
`demo/README.md`).

- Restyle and relabel only in `demo/`; never patch the mirror to make the demo work.
- After a sync that touches `upstream/triplan/assets/crm-next/` or the preview scripts, open the
  demo and read the server output: a `demo: …` warning means a markup pattern needs updating.
- Check demo changes at 375, 768, 1024 and 1440 px in light and dark mode, with no Triplan colour,
  logo or name left on the generic pages.

## Checks before committing

- `npm run check` (interim front end and file references).
- `npm run sync:check`.
  - It fails when Triplan moved on, which is normal between syncs. Sync only at a kickoff or when
    the owner asks; then run `npm run sync`, review, and commit the sync on its own.
- For kit changes: `node scripts/apply-kit.mjs --target <empty temp folder> --values <test values>`
  must succeed with no leftover placeholder.

## Git

- One branch, `main`.
- Commit completed work with its documentation.
- Push only after the owner's OK in the session.

## Interim front end

`index.html`, `src/`, `modules/`, `app.config.js`, `deploy/`, `ADOPTING.md` and the docs other
than the roadmap and sync documents belong to the interim re-implementation that phase 5 replaces.

- Fix bugs in it if asked, but do not extend it.
- Its rules:
  - entity work goes in `modules/`;
  - colours come from tokens;
  - data goes through providers;
  - text goes through `Crm.i18n`;
  - check pages at 375, 768, 1024 and 1440 px in light and dark mode.
