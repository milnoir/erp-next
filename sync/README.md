# Sync from Triplan CRM

Triplan CRM is the main project. ERP Next takes its way of working (and, from ROADMAP phase 5, its
shared CRM core) from Triplan, so improvements made there reach every new project.

## When to run it

- Automatically at every new-project kickoff (the `erp-next-kickoff` skill runs `--check` first).
- On demand: when the owner says "sync ERP Next", or after an important change in Triplan's
  workflow, skills, deployment or tests.

## Commands

Run from the repository root (Node 18+ and Git):

| Command | Effect |
|---|---|
| `npm run sync` | Fetch Triplan's `develop`, refresh `upstream/triplan/` and the kit copies, list the derived kit files to review, write `sync/triplan.lock.json`. |
| `npm run sync:check` | Change nothing; exit 1 when anything is out of date. |
| `node scripts/sync-from-triplan.mjs --reconciled <kit file>` | Record that a derived kit file was reviewed against the current Triplan sources. |
| `node scripts/sync-from-triplan.mjs --reconciled-all` | The same for every derived file (only after reviewing them all). |

Options:

- `--repo <path>` (or `TRIPLAN_REPO`) points to a Triplan clone. By default the script uses
  the first clone of `milnoir/triplan-crm` among `localCandidates` in `triplan.json` (the owner's
  `Triplan_workspace/Triplan-CRM/Triplan-CRM` from `my_workspace/erp-next`), and otherwise keeps a
  small cached clone in `.sync-cache/` (Git-ignored).
- `--ref <ref>` syncs from another ref than `origin/develop`.
- `--offline` skips the fetch.

The script only reads Triplan: it fetches, but never changes a Triplan checkout or branch.

## How files are taken

[`triplan.json`](triplan.json) declares three kinds of files:

1. **Mirror**: a verbatim copy of each listed Triplan file under `upstream/triplan/`. It is
   committed here, so `git diff -- upstream/triplan` after a sync shows exactly what changed in
   Triplan. Never edit it by hand.
   - It is stored byte for byte (`upstream/triplan/** -text` in `.gitattributes`). Git control
     files keep a `.mirror` suffix (`.gitignore.mirror`, `.gitattributes.mirror`): under their own
     name, Git here would apply Triplan's rules to the mirror; Triplan's `.gitignore` ignores
     `vendor/`, which once left CRM Next's vendor files out of ERP Next's commits.
   - It also holds the CRM Next bundle, its preview server and fixtures, which the
     [demo](../demo/README.md) runs unchanged; check the demo after a sync that changes them.
2. **Copies**: kit files produced from Triplan files by placeholder rules, for example
   `triplan-` → `{{PROJECT_SLUG}}-`. They are regenerated on every sync, so never edit them in
   `kit/`.
   - Each rule must still match something in Triplan; when Triplan rewrites a line a rule relies
     on, the sync stops and names the rule to review.
3. **Derived**: kit files adapted by hand, for example `kit/docs/DEVELOPMENT-WORKFLOW.md`.
   - The lock file stores the hash of each Triplan source at the last review.
   - When a source changes, the sync lists the kit file to review:
     1. read `git diff -- upstream/triplan/<source>`;
     2. carry the change over in generic form;
     3. run `--reconciled <kit file>`.

`placeholders` lists the values the kickoff must supply; `scripts/apply-kit.mjs` refuses to write
a project while any is missing.

## After a sync

1. Review `git diff`.
2. Adapt and reconcile the listed derived files.
3. Commit "Sync from Triplan `<commit>`".

Existing projects do not change by themselves: their `ERP-NEXT.md` explains how to compare
`kit/` with the project and apply the improvements.

## Adding a file

- Add its Triplan path to `mirror`.
- Then do one of the following:
  - add a `copy` entry, when placeholder rules are enough;
  - add a `derived` entry and write the kit file, then run `--reconciled` on it.
- Run the sync and commit.
