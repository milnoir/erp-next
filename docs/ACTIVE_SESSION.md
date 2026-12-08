# Active session handoff

Short note on where ERP Next stands, for the next session. Update it at the end of each working
session; history belongs in Git and ROADMAP.md, not here.

## 2026-12-08: phase 5, plugin starter

### Done

- Synced from Triplan `eb5425d`, then resynced at the same commit to mirror every CRM Next Jest
  suite and Triplan's `.htaccess`.
- The kit carries the WordPress plugin starter: main file, autoloader, `includes/App/`
  (registrations on the CRM Next PHP core), `scripts/crm-next.mjs` (copies the core and the
  chosen modules from the mirror and writes `crm-next.lock.json`), PHPUnit test with WordPress
  stubs, Composer and npm files with lockfiles, `.htaccess`, and a deploy list for the starter.
  `apply-kit` runs `crm-next.mjs` and asks for a `PHP_NAMESPACE`.
- `npm run test:starter` passes: every module, 34 Jest suites (420 tests), PHP lint, PHPUnit; core
  alone, 14 suites (226 tests), PHP lint, PHPUnit. Not tried in a real WordPress: the owner
  installs and checks it directly in the projects, not on an ERP Next staging site.
- `modules.json`, the kickoff skill, README, ADOPTING, `docs/BACKEND.md`, AGENTS and ROADMAP
  updated. The interim front end and its documents were removed (last in `4704bbc`).
- Gaps found and handled: the core fixes three permission keys (`organisation.tasks`,
  `configuration.users`, `configuration.menu-builder`), so the starter's menu tree keeps them;
  menus is always copied with the core; the kit's `.gitignore` keeps `assets/crm-next/vendor/`;
  the kit no longer promises a generic `docs/DESIGN-CRM.md` (open point in ROADMAP).
- Local commits wait for the owner's OK to push.

### Waiting

- Triplan #1095 (dashboards backend) is merged into Triplan `develop` as `c32b3cb` (verified in
  the local clone); it reaches ERP Next with the next sync, which the owner decides.
- Triplan #1094 (shell, `app.js`, record lifecycle into the core) is in progress in its own
  Triplan session; #1096 (portable preview server and suites, PHPUnit plan) has not reported.
  Their notes go to the shared session-notes folders. After each lands: verify, ask the owner
  before syncing, then finish phase 5 (ROADMAP, "Phase 5").

### Environment

- PHP 8.3 and Composer are portable in `C:\Users\ikissane\tools\php` (not on the `PATH`); see
  AGENTS.md, "Environment".
- npm hangs with the user-level `.npmrc`; add `--userconfig=/dev/null`.

## 2026-12-07

- The phone dock floats over the page with a glass background in the mirrored CRM Next and the
  demo (Triplan #1053). Synced from Triplan `eb7f666`; the demo's page builder asks the handler
  for its loopback origin (`base_url`).

## Related projects

- ERP Next lives in `C:\Users\ikissane\my_workspace\erp-next`. The sync reads Triplan from
  `C:\Users\ikissane\Triplan_workspace\Triplan-CRM\Triplan-CRM` (`localCandidates` in
  `sync/triplan.json`); Triplan stays read-only from ERP Next sessions.
- DEC’ART kickoff was prepared on 2026-12-04 in `C:\Users\ikissane\Documents\ChatGPT\DEC’ART`
  (modules: core, comments, rich-editor, media, users, personal, dashboards, contacts, calendar),
  waiting for the owner's setup approval. The starter now exists, without a shell until #1094;
  contacts and calendar are not available yet.
- Aventura (`my_workspace\Aventura`, `milnoir/aventura-erp`) copied the interim front end from
  ERP Next `ef38967`. Moving it to the plugin starter follows [ADOPTING.md](../ADOPTING.md), in
  an Aventura session with the owner.
