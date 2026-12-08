---
name: erp-next-kickoff
description: Start a new ERP project from ERP Next. Collects the owner's project context and technical specifications, syncs ERP Next with Triplan, asks which ERP Next modules to use, then creates the repository, documents, milestones, issues and board so work starts right away. Use when the owner starts a new project, says "new project" or "kickoff", or invokes /erp-next-kickoff.
---

# ERP Next kickoff

Turns the owner's project context and technical specifications into a ready project: the
Triplan way of working (from `kit/`), the chosen ERP Next modules, and a board of issues.
Work in this order. Two points need the owner: choosing the modules (step 4) and the go-ahead
before anything is created on GitHub (step 5).

`<erp-next>` below is this repository: the folder that contains this skill's `.agents/`.
Run its scripts from there.

## 1. Collect the inputs

Ask in the chat for anything missing. Never invent business facts.

- **Project context**:
  - the business and the problem;
  - users and roles;
  - main entities and workflows;
  - what must be true at the first release;
  - constraints and deadlines.
- **Technical specifications**:
  - domains for production and staging;
  - hosting and server access;
  - integrations and data to import;
  - money rules;
  - languages;
  - anything that differs from Triplan's stack (WordPress plugin, PHP, Hostinger, SSH deployment).
- **Identifiers**:
  - project name and slug (lower-case words with hyphens);
  - GitHub owner and repository name;
  - local folder (default: next to `<erp-next>`);
  - plugin folder and main file (default: the slug, e.g. `acme-erp` and `acme-erp.php`);
  - PHP namespace of the project's own code (default: the slug in PascalCase, e.g. `AcmeErp`).

The owner may paste documents or give file paths: read them fully.

## 2. Read ERP Next

1. Run `git -C <erp-next> pull --ff-only`.
2. Read `README.md`, `ROADMAP.md` (the phase status matters: it says which modules exist) and
   `modules.json`.

## 3. Sync check

Run `node scripts/sync-from-triplan.mjs --check` in `<erp-next>`.

- **Behind Triplan:**
  1. Run `node scripts/sync-from-triplan.mjs`.
  2. Adapt every derived kit file it lists (`git diff -- upstream/triplan/<source>` shows what
     changed).
  3. Mark each one with `--reconciled <kit file>`.
  4. Commit in ERP Next ("Sync from Triplan <commit>") and push after the owner's OK.
- **The owner wants to start without adapting:** continue with the current kit and record the
  pending files in the project's `ERP-NEXT.md`.

## 4. Ask which modules to use

Read `modules.json`.

- `core` and `menus` are always included (the core draws navigation from `menus`): say so, do
  not ask.
- Ask about the other modules with `AskUserQuestion`:
  - multiple selection;
  - up to 4 modules per question, in catalog order;
  - each option's description gives the summary and the status.
- Status meanings:
  - `available`: in Triplan's CRM Next core; the plugin starter copies it (read its `notes`);
  - `planned`: not yet generic in Triplan;
  - `new`: not built yet.
- Add the dependencies of the chosen modules (`dependsOn`) and tell the owner which ones were
  added.

## 5. Confirm before creating anything

Show one summary:

- the project name and slug;
- the repository (private) and the local folder;
- the hosts;
- the modules;
- the milestones and the first issues you plan.

Wait for the owner's go-ahead. It covers:

- creating the GitHub repository and board;
- the bootstrap pushes of `main` and `develop`.

Every later push follows the project's normal rules.

## 6. Create the project

1. **Folder and repository.**
   - Create the folder, `git init -b main`.
   - Create the repository: `gh repo create <owner>/<name> --private --source <folder> --remote origin`.
   - On Windows, if Git fails with an SSL certificate error, run
     `git -C <folder> config http.sslbackend schannel`.
2. **Board.**
   - Create it: `gh project create --owner <owner> --title "<Name> — Développement"`.
   - Link it to the repository: `gh project link`.
   - Set the Status field options to Nouveau, Prêt, En cours, Sur staging, En prod, with
     `gh api graphql` and `updateProjectV2Field`.
     - Pass every existing option's ID along with the new ones; otherwise the cards lose their
       values.
   - Enable the built-in workflow that moves closed issues to En prod; if the API cannot,
     ask the owner to switch it on.
3. **Labels and milestones.**
   - Create the labels used by the issue forms (`Type · Bug`, `Type · Demande`; check
     `kit/.github/ISSUE_TEMPLATE/`).
   - Create the milestones from the specifications. At least `v1` for the first production
     release.
4. **Project record.** Write `<folder>/erp-next.json`:
   ```json
   { "erpNext": { "repository": "milnoir/erp-next", "commit": "<erp-next HEAD>", "kickoffDate": "YYYY-MM-DD" },
     "modules": ["core", "..."],
     "values": { "PROJECT_NAME": "...", "PROJECT_SLUG": "...", "GITHUB_OWNER": "...", "GITHUB_REPO": "...",
                 "BOARD_TITLE": "...", "BOARD_NUMBER": "...", "PLUGIN_DIR": "...", "PLUGIN_MAIN_FILE": "...",
                 "PHP_NAMESPACE": "...", "PRODUCTION_HOST": "...", "STAGING_HOST": "...", "KICKOFF_DATE": "...",
                 "ERP_NEXT_COMMIT": "..." } }
   ```
   `modules` holds the ids of `modules.json` the owner chose, `planned` and `new` ones included.
5. **Apply the kit.** Run
   `node scripts/apply-kit.mjs --target <folder> --values <folder>/erp-next.json` from
   `<erp-next>`.
   - It writes the plugin starter (main file, `includes/App/`, tests, Composer and npm files)
     and the way-of-work files, then copies the CRM Next core and the `available` modules with
     `scripts/crm-next.mjs`, which writes `crm-next.lock.json`. It names the modules it skipped
     (`planned`, `new`).
   - It refuses to overwrite existing files.
   - In an existing project, review each conflict with the owner instead of using `--force`.
6. **Fill the documents.**
   - `docs/CONTEXT.md` and `docs/TECHNICAL.md`: replace every `<!-- KICKOFF: … -->` marker with
     content from the context and specifications. Keep the owner's facts and mark open questions
     as open.
   - The Board IDs table in `docs/PROJECT-MANAGEMENT.md`: take the IDs from
     `gh project field-list`.
   - `docs/ACTIVE_SESSION.md`: today's handoff.
   - Write `ERP-NEXT.md`:
     - the ERP Next commit and date;
     - the chosen modules, with each one's status;
     - kit files still pending reconciliation;
     - how to pick up later ERP Next improvements: rerun the sync in ERP Next, then compare
       `kit/` with the project and apply the changes;
     - the rule that synced core files are never edited in the project.
7. **Code foundation.**
   - Check the starter in the project: `node scripts/crm-next.mjs check`, then `npm install` and
     `npm test` (Jest), `python scripts/build-crm-next.py --check-core` and the copied
     `tests/python/` suites when Python is available, and `composer install` and
     `vendor/bin/phpunit --testsuite field` when PHP is available.
   - Adapt `includes/App/` to the specifications: roles (`Access`), menu sections
     (`Navigation::tree()`, keeping the keys the core fixes), currency and languages (`Shell`).
   - Set the project's colours and mark in `assets/crm-next/app.css` when the specifications give
     them (check contrast in light and dark mode), then `node scripts/crm-next.mjs stamp`.
   - The project's record kinds and pages go in `assets/crm-next/app.js`, its dashboards and
     indicators in `includes/App/Modules.php` (the starter's example dashboard has none): write
     them as issues from the specifications, not at kickoff.
   - For each chosen module that is `planned` or `new`: create one issue "Module <name> : intégrer
     depuis ERP Next" and leave it in Nouveau until the module is available.
8. **Issues from the specifications.**
   - Break the context and specifications into issues: one deliverable per issue, with the
     milestone set, in the issue-form language (French titles for business requests).
   - Put the ones ready to start in Prêt, highest priority first.
9. **Commit and push.**
   - Commit on `main`: "Kickoff from ERP Next <short commit>".
   - Mark the shell scripts executable (`apply-kit` prints the command).
   - Push `main`, create and push `develop` from it.
10. **Check.**
    - `grep -rn "{{" .` finds no placeholder (GitHub Actions `${{ … }}` expressions are
      expected).
    - `python scripts/validate-project-skills.py` passes when Python is available.
    - `sh scripts/check-shared-files.sh` reports identical files on both branches.

## 7. Start the work

- Show the board: the issues in Prêt and the milestones.
- Agree the first issue with the owner, assign it, move it to En cours.
- Continue in the new project folder, following its `AGENTS.md`.
- Report:
  - what was created, with links;
  - what is waiting on ERP Next phases;
  - anything you could not verify.
