# ERP Next roadmap

ERP Next becomes the starting point for every new ERP project. Each project gets two things:

- Triplan's way of working: agent rules, skills, Git and deployment workflow, issue management,
  and how the owner and Claude work together.
- The exact components and behaviors of Triplan CRM v2 ("CRM Next"), including its reusable
  modules.

Triplan CRM stays the main project. When its stack or workflow improves, ERP Next picks up the
change.

## Decisions (owner, 2026-12-04)

| Topic | Decision |
|---|---|
| Stack of new projects | **Same as Triplan**: WordPress plugin, PHP, ACF where needed, Hostinger, deployment and tests over SSH. ERP Next carries the real PHP services, not only the front end. |
| Component parity | **Split a shared core out of Triplan first, then copy it byte for byte.** No re-implementation: the first, rewritten front end behaved differently in another project. |
| Languages | **French and English.** A translation layer is added to CRM Next in Triplan, so both projects get it. |
| Sync | **At each new-project kickoff and on demand** ("sync ERP Next"). Triplan's own rules are unchanged. |
| New projects | Start with the owner's project context and technical specifications. The kickoff asks which ERP Next modules to use, then sets up the repository, documents, issues and board. |

## Current state

- The front end in `index.html`, `src/` and `modules/` is an **interim re-implementation**. It
  only imitates CRM Next and does not behave identically. Phase 5 replaces it.
- [ADOPTING.md](ADOPTING.md), [docs/INTERIM-FRONTEND.md](docs/INTERIM-FRONTEND.md) and
  [docs/BACKEND.md](docs/BACKEND.md) describe that interim front end; they are rewritten in
  phase 5.
- Phase 1 delivered on 2026-12-04:
  - the kit;
  - the sync (first run from Triplan `develop` at `cbc1b18`);
  - `apply-kit`;
  - the kickoff skill and its personal installer;
  - the module catalog.
  The board automation in the kickoff (status options through the GraphQL API) has not been run
  yet; check it on the first real kickoff.
- Phase 2 runs in Triplan (#1017), one small PR to `develop` per step: the golden reference
  (#1022) and the hooks and transport files (#1026) are merged.
- Since 2026-12-04, `demo/` shows the real CRM Next with synthetic data and a neutral look
  (`npm start`). It runs Triplan's preview server from the mirror unchanged and only restyles and
  relabels on the way out. Building it showed four points for phase 2:
  - `menu-editor.js` hard-codes the « triplan. » brand in its preview: take it from configuration
    with the other brand text;
  - the preview server builds `baseUrl` from `127.0.0.1`, so a page opened at `localhost` drops
    every menu link (CRM Next only follows same-origin links);
  - in light mode, text on the accent colour is hard-coded dark (`.primary`, date picker); a
    project with a dark accent needs an `--on-accent` token;
  - `index.html` hard-codes Triplan's menu (leads, editions, destinations…) and a « Leads »
    heading, shown until `app.js`, the last script, draws them from configuration: the core's
    markup should start with an empty menu and a neutral heading.

## Phases

| # | Phase | Repository | Depends on | Status |
|---|---|---|---|---|
| 1 | Project kit, Triplan sync, kickoff skill, module catalog | erp-next | — | Done 2026-12-04 |
| 2 | Split CRM Next's shared core (front end) | triplan-crm `develop` | — | In progress |
| 3 | French/English translation layer for the core and generic modules | triplan-crm `develop` | 2 | Not started |
| 4 | Split the PHP services behind the core and generic modules | triplan-crm `develop` | 2 (boundary) | Not started |
| 5 | Assemble the ERP Next plugin starter from the synced core | erp-next | 2, 3, 4 | Not started |
| 6 | New generic modules, starting with a calendar | triplan-crm, then erp-next | 2 | Not started |

All Triplan-side work is v2 work: it stays on `develop` (staging) like the rest of CRM Next and
follows Triplan's rules (issues, PRs, server tests, staging verification).

### Phase 1: project kit, sync and kickoff (erp-next)

- `kit/`: the generic project files copied into each new project at kickoff:
  - agent rules (`AGENTS.md`, `CLAUDE.md`) and the project skills;
  - context, workflow, project management, skills, new-machine and session-handoff documents;
  - issue forms;
  - SSH deployment and test scripts;
  - credentials template and `.gitignore`.
  Placeholders such as `{{PROJECT_NAME}}` are filled at kickoff.
- `upstream/triplan/`: a verbatim mirror of the Triplan files the kit derives from, refreshed by
  the sync. Its Git history in this repository shows exactly what changed in Triplan.
- `sync/triplan.json` and `scripts/sync-from-triplan.mjs`:
  - read Triplan's `origin/develop`;
  - refresh the mirror;
  - regenerate kit files that are pure copies with placeholder replacements;
  - list hand-adapted kit files whose Triplan source changed since they were last reconciled;
  - record the Triplan commit in `sync/triplan.lock.json`.
- `modules.json`: the catalog of ERP Next modules, with status, dependencies and parity state.
- The `erp-next-kickoff` skill:
  1. collects the project context and technical specifications;
  2. runs the sync check;
  3. reads this README and the catalog;
  4. asks which modules to use;
  5. creates the repository from the kit;
  6. writes the project's context and technical documents;
  7. creates milestones, issues and the board;
  8. starts the first issue.
  It is installed as a personal skill so it works from an empty folder.

### Phase 2: CRM Next shared core (triplan-crm)

Behavior-preserving refactors, verified by the existing tests and on staging:

1. **Golden reference first.** Run `scripts/preview-crm-next.py` on the unmodified bundle and
   record DOM snapshots and screenshots per page. They are the parity oracle for every later
   step and for ERP Next.
2. **Split `app.js`** into a generic host (registry for record kinds and pages: notify, modal,
   `openRecord`, `guardedAction`, `mountModules`, navigation) and Triplan registrations (leads,
   payments, seats, WhatsApp, editions).
3. **Move transport out of `live-data.js`** (`read()`, `presence()`, the `admin-ajax` envelope)
   into a generic transport file; `evaluation-data.js` and others stop borrowing
   `TriplanNextData.presence`.
4. **Remove calls from core files to Triplan files:**
   - inject colour tones instead of calling `PrototypeLeadDetails`;
   - add hooks for loyalty (`records.js`), destination photos (`media-crop.js`), and the edition
     palette and holidays (`personal-pages.js`).
5. **Split `styles.css`** into a core stylesheet and a Triplan stylesheet.
6. **Take brand and environment from configuration.**
7. **Add a core manifest and an isolation check** (like `build-crm-next.py --check`) so a core file
   can never reference a Triplan-specific global again.

### Phase 3: translation layer (triplan-crm)

- Add `t()` with French as the source language and English translations, starting with the core.
- Set the locale per user.
- Format money and dates through the locale and a configurable currency (today `fr-MA` and MAD
  are hard-coded).
- Make holidays a configurable dataset.
- Triplan-specific modules may stay French-only.

### Phase 4: PHP core services (triplan-crm)

Split the services behind the core and generic modules so they can be copied verbatim:

- record presence, leases and revisions;
- object history and restore;
- table and workspace preferences;
- tasks (`triplan_assignments`) and the task center;
- comments, rich-editor members and images;
- media library;
- users, roles, access and menus;
- personal pages;
- the CRM Next page renderer and its sign-in pages.

The core should not depend on Triplan entities. Record the protocol (`admin-ajax` action,
operation, nonce, `{success, data}` envelope, uncertain-outcome rule) as a contract document.

### Phase 5: ERP Next plugin starter (erp-next)

- A WordPress plugin skeleton: bootstrap, access, CRM Next renderer.
- The synced core (JS, CSS and PHP) and the generic modules chosen at kickoff.
- The preview server and fixtures for the generic modules.
- The portable Jest, Python and PHPUnit tests.
- Remove the interim front end; rewrite README, ADOPTING and the backend documents.
- Synced files are never edited in ERP Next or in projects: changes go to Triplan first.

### Phase 6: new generic modules

CRM Next has **no generic calendar**: both calendars show trips (editions). A reusable calendar
(events, tasks, assignments) is built in Triplan's core first, so both projects share it. Other
candidates are added to `modules.json` as they come up.

## Module catalog (candidates)

From the 2026-12-04 map of `assets/crm-next` (about 130 files):

| Module | Content | Notes |
|---|---|---|
| Core (always included) | Shell, layout, tabs, collection table, record editor, record actions, controls, confirmations, creation wizards, segments, preferences, account menu, history and revisions, presence | `app.js` and `styles.css` must be split first (phase 2) |
| Tasks | Task management and task center (bell, inbox) | Uses `triplan_assignments`; no lease |
| Comments | Threads on any record | Needs the rich editor |
| Rich editor | Rich text, images, team mentions | TinyMCE 4.9 (LGPL-2.1, end of life): to review |
| Media library | Folders, upload, crop, Google Drive | Crop calls destination photos today |
| Users and roles | Users, roles, avatars, invitations | |
| Menus | Navigation editor | |
| Personal pages | Profile, personal calendar | Calendar shows editions today |
| Dashboards | Dashboard canvas and charts (Chart.js) | KPIs come from the server per project |
| Contacts | Generic contacts | Built on Triplan's data model: to generalize |
| Calendar | Events, tasks, assignments | New (phase 6) |

Triplan-specific (never in ERP Next):

- leads, payments and loyalty;
- editions, destinations, activities and booking forms;
- providers, prestataires and the transport grid;
- wishlists, trip and team evaluations;
- the field app.

## Risks and open points

- `vendor/table-core.js` (8,400 lines) is Triplan's classic table engine with lead endpoints
  built in.
- The build's string-replacement patches are brittle.
- The bundle weighs 7.3 MB, including a 1.8 MB export library.
- TinyMCE 4 is LGPL and end of life.
- Colour tones are named after lead statuses (`confirmed`, `past_trip`).
- `develop` is busy: `bundle-manifest.json` conflicts on most merges, and other sessions are
  working on CRM Next (for example task editing). Coordinate before large refactors.
- Vendored licences to carry along:
  - FullCalendar 6.1.8, Chart.js 4.4.5, DataTables 2.3.2, jQuery, moment and daterangepicker:
    MIT;
  - JSZip 3.10.2: MIT or GPLv3;
  - TinyMCE 4.9.11: LGPL-2.1;
  - Font Awesome Free 6.7.2: CC BY 4.0, OFL and MIT.
