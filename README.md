# ERP Next

ERP Next is the starting point for every new ERP project built the Triplan way. A new project
gets:

- the same stack as Triplan CRM: a WordPress plugin in PHP and JavaScript, Hostinger, deployment
  and tests over SSH;
- the same way of working:
  - agent rules and skills;
  - branches, staging and production;
  - issues and board;
  - how the owner and Claude work together;
- the same components and behaviors as Triplan CRM v2 ("CRM Next"): its shared core and reusable
  modules (tasks, comments, media library, users and more), copied byte for byte into a WordPress
  plugin starter.

Triplan CRM stays the main project. When its stack or workflow improves, ERP Next picks it up with
one command, and every later project starts from the improved version.

## See the demo

Open the public demo in [French](https://hearty-cyan-weasel-34.hostingersite.com/)
or [English](https://hearty-cyan-weasel-34.hostingersite.com/?locale=en).
It uses sample records isolated in your browser. To run the local preview, use

```powershell
npm start
```

Then open <http://127.0.0.1:5190/>. It is the plugin starter's CRM exactly as a kickoff builds it,
served by its own local preview with synthetic data and the starter's neutral look (no Triplan
colours, logo or name): dashboard, contacts, agenda, tasks, users, menus, profile and calendar, in
French and English, light and dark mode, on desktop and mobile. It needs Python 3. Details and limits:
[demo/README.md](demo/README.md).

## Start a new project

1. **Once per computer**, install the kickoff as a personal skill, so it works from any folder:

   ```powershell
   npm run kickoff:install
   ```

2. Open Claude Code in your workspace and type `/erp-next-kickoff`. Give it two things:
   - **the project context**: business, users and roles, main records and workflows, what the
     first release must do;
   - **the technical specifications**: domains, hosting, integrations, data to import, money
     rules, languages.

   Paste them or point to the files.
3. The agent:
   1. syncs ERP Next with Triplan;
   2. reads this README and the [module catalog](modules.json);
   3. **asks which modules you want**;
   4. shows you one summary to approve;
   5. creates the private repository with the plugin starter, the board, the milestones, the
      documents and the first issues, then starts the first one with you.

The steps are in the [kickoff skill](.agents/skills/erp-next-kickoff/SKILL.md). To bring an
existing project onto ERP Next, see [ADOPTING.md](ADOPTING.md).

## The plugin starter

A kickoff writes a WordPress plugin that is ready to install:

- the main file and `includes/autoloader.php`;
- `includes/App/`: the project's own registrations on the CRM Next PHP core (name and brand,
  languages and currency, roles and access, menu sections, the modules' hooks, the `/CRM/` route);
- the CRM Next core and the chosen modules, front end and PHP, copied from the mirror by the
  project's `scripts/crm-next.mjs`, which records them with their checksums in
  `crm-next.lock.json`;
- the CRM page: the project's shell (`assets/crm-next/index.html`, composed by `crm-next.mjs`
  from the core's shell and the chosen modules), its entry `app.js` (where the project registers
  its record kinds and pages) and its brand `app.css`;
- the local preview (`scripts/preview-crm-next.py`) with the project's application module, and an
  example dashboard;
- Triplan's portable Jest, Python and PHPUnit tests for those files, a PHPUnit test of the
  starter, Composer and npm files with their lockfiles, the `.htaccess` allow-list and the
  deployment and server-test scripts.

How the PHP side fits together: [docs/BACKEND.md](docs/BACKEND.md).

To check the starter itself (Node 18+; PHP 8.2+ and Composer for the PHP part):

```powershell
npm install
```

```powershell
npm run test:starter
```

It builds two test projects in `.starter/` (every module, and the core alone) the way a kickoff
does, then checks their CRM Next files, runs their Jest suites, the core bundle check, their
Python tests and the PHP boundary check, lints their PHP and runs PHPUnit.
Set `PHP_BINARY` and `COMPOSER_PHAR` when PHP or Composer are not on the `PATH`.

## Modules

| Module | What it does | Status |
|---|---|---|
| CRM core (always) | Shell, tabs, tables, record editor with drafts and conflict recovery, history, record locking, preferences, sign-in, access, French and English | Available |
| Menus (always) | Navigation and menu editor per role | Available |
| Tasks | Tasks, assignments, task center | Available |
| Comments | Threads on any record | Available |
| Rich editor | Rich text, images, mentions | Available |
| Media library | Folders, upload, crop, Google Drive | Available |
| Users and roles | Users, roles, avatars, invitations | Available |
| Personal pages | My profile, my calendar | Available |
| Dashboards | Dashboard canvas and charts; each project supplies its indicators | Available |
| Moroccan public holidays | Holidays on calendars and date pickers | Available |
| Contacts | Contact list and records, phones and e-mail addresses, statuses, trash | Available |
| Calendar | Shared agenda of events, with the tasks due | Available |

The detailed catalog, with the Triplan files and services behind each module, is
[modules.json](modules.json).

## Keep it in sync with Triplan

```powershell
npm run sync
```

The command:

- fetches Triplan's `develop`;
- refreshes the mirror in `upstream/triplan/` and the generated kit files;
- lists the hand-adapted kit files whose Triplan source changed.

`npm run sync:check` only reports. Details are in [sync/README.md](sync/README.md). The kickoff
runs the check every time; run the sync yourself after an important change in Triplan.

## Status

| Phase | What | Where | Status |
|---|---|---|---|
| 1 | Project kit, Triplan sync, kickoff, module catalog | ERP Next | Done, except the board automation, which is untested |
| 2 | Split CRM Next's shared core from Triplan-specific code | Triplan `develop` | Done (#1022, #1026, #1028) |
| 3 | French and English in CRM Next | Triplan `develop` | Done (#1047) |
| 4 | Split the PHP services behind the core and modules | Triplan `develop` | Done (#1048) |
| 5 | WordPress plugin starter assembled from the synced core | ERP Next | Done (2026-12-08) |
| 6 | New generic modules: calendar and contacts | Triplan, then ERP Next | Done (2026-12-08) |

Phase 5 used three Triplan issues, synced at Triplan `e13a528`: #1094 (shell, application entry
and record lifecycle in the core), #1095 (dashboards backend) and #1096 (portable preview and
tests). The starter has been checked locally, not yet in a real WordPress: each project installs
it on its own staging site. Phase 6 added the calendar (Triplan #1116) and contacts (#1117)
modules, synced at Triplan `1ab9f10`; the starter wires both. Decisions, risks and open points
are in [ROADMAP.md](ROADMAP.md).

## Repository layout

```text
kit/                     Files copied into each new project: rules, skills, workflow docs, issue forms, scripts, and the plugin starter (main file, includes/App/, tests)
upstream/triplan/        Verbatim mirror of the Triplan files the kit, the starter and the demo come from (written by the sync)
demo/                    What the demo is (npm start serves the assembled starter)
sync/                    What is synced from Triplan and how (triplan.json), last sync (triplan.lock.json)
modules.json             Module catalog
tests/starter/           Values of the test project built by npm run test:starter
.agents/skills/          The erp-next-kickoff skill (.claude/skills/ holds its entry point)
scripts/                 sync-from-triplan.mjs · apply-kit.mjs · test-starter.mjs · install-kickoff.mjs · check.mjs · demo.mjs
ROADMAP.md               Decisions, phases, risks
```

## Licences

The kit's imported skills keep their upstream licences (in each skill folder). The libraries
CRM Next brings with it are listed in the [roadmap](ROADMAP.md#risks-and-open-points).
