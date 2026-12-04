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
- the same components and behaviors as Triplan CRM v2 ("CRM Next"), including its reusable
  modules: tasks, comments, media library, users and more. This part is being extracted from
  Triplan; see [Status](#status).

Triplan CRM stays the main project. When its stack or workflow improves, ERP Next picks it up with
one command, and every later project starts from the improved version.

## See the demo

```powershell
npm start
```

Then open <http://127.0.0.1:5190/>. It is the real CRM Next interface from Triplan CRM v2, with
synthetic data and a neutral look (no Triplan colours, logo or name): tasks, dashboard, contacts,
users, menus, profile and calendar, in light and dark mode, on desktop and mobile. It needs
Python 3. Details and limits: [demo/README.md](demo/README.md).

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
   5. creates the private repository, the board, the milestones, the documents and the first
      issues, then starts the first one with you.

The steps are in the [kickoff skill](.agents/skills/erp-next-kickoff/SKILL.md).

## Modules

| Module | What it does | Status |
|---|---|---|
| CRM core (always) | Shell, tabs, tables, record editor with drafts and conflict recovery, history, record locking, preferences | Being extracted |
| Tasks | Tasks, assignments, task center | Being extracted |
| Comments | Threads on any record | Being extracted |
| Rich editor | Rich text, images, mentions | Being extracted |
| Media library | Folders, upload, crop, Google Drive | Being extracted |
| Users and roles | Users, roles, avatars, invitations | Being extracted |
| Menus | Navigation editor per role | Being extracted |
| Personal pages | My profile, my calendar | Being extracted |
| Dashboards | Dashboard canvas and charts | Being extracted |
| Contacts | Contacts and channels | To generalize |
| Calendar | Shared calendar of events and tasks | New, to build |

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
| 2 | Split CRM Next's shared core from Triplan-specific code | Triplan `develop` | In progress (#1017) |
| 3 | French and English in CRM Next | Triplan `develop` | After 2 |
| 4 | Split the PHP services behind the core and modules | Triplan `develop` | After 2 |
| 5 | WordPress plugin starter assembled from the synced core | ERP Next | After 2–4 |
| 6 | New modules, starting with the calendar | Triplan, then ERP Next | After 2 |

Until phase 5, a kickoff sets up the way of working, the documents and the board, and records the
chosen modules as issues waiting for ERP Next. Decisions, risks and details are in
[ROADMAP.md](ROADMAP.md).

## Repository layout

```text
kit/                     Files copied into each new project (rules, skills, workflow docs, scripts, issue forms)
upstream/triplan/        Verbatim mirror of the Triplan files the kit and the demo come from (written by the sync)
demo/                    Unbranded demo of the real CRM Next (npm start)
sync/                    What is synced from Triplan and how (triplan.json), last sync (triplan.lock.json)
modules.json             Module catalog
.agents/skills/          The erp-next-kickoff skill (.claude/skills/ holds its entry point)
scripts/                 sync-from-triplan.mjs · apply-kit.mjs · install-kickoff.mjs · check.mjs · demo.mjs · serve.mjs
ROADMAP.md               Decisions, phases, risks
index.html, src/, …      Interim front end, replaced in phase 5 (docs/INTERIM-FRONTEND.md)
```

## Interim front end

`index.html`, `src/`, `modules/`, `app.config.js`, `deploy/`, [ADOPTING.md](ADOPTING.md) and
most of `docs/` belong to a first version of ERP Next. That version re-implemented the CRM Next
look in plain JavaScript; it imitates CRM Next and does not behave identically. It still runs
(`npm run interim`, then <http://127.0.0.1:5180>) and is documented in
[docs/INTERIM-FRONTEND.md](docs/INTERIM-FRONTEND.md). Do not start new projects on it; phase 5
replaces it with the real CRM Next core.

## Licences

The kit's imported skills keep their upstream licences (in each skill folder). Bundled
third-party assets of the interim front end: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
The libraries CRM Next brings in phase 5 are listed in the [roadmap](ROADMAP.md#risks-and-open-points).
