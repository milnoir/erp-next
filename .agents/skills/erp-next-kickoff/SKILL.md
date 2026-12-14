---
name: erp-next-kickoff
description: Plan and start a client ERP from a cahier des charges. Select ERP Next modules, map dependencies and parallel agent work, then provision the approved repository, issues, milestones and board. Use for new projects, kickoff planning or /erp-next-kickoff.
---

# ERP Next kickoff

The kickoff agent is the planner. Turn the owner's brief into a reviewed plan, then
provision the client project. A planning-only request stops after the offline preview.
Every new project receives the [orchestration rules](../../../kit/docs/ORCHESTRATION.md)
and a validated issue plan. No client development starts during provisioning.

`<erp-next>` below is this repository: the folder that contains this skill's `.agents/`.
Run ERP Next scripts from there. Run client scripts from the client root.

## 1. Collect the inputs

Read the owner's cahier des charges, workflow notes and technical specifications fully.
Accept an existing document or a conversation. Offer the [French brief](../../../docs/CAHIER-DES-CHARGES.md)
when helpful. Ask for missing decisions only. Never invent business facts. Keep raw client
documents, customer data and secrets out of ERP Next, the generated plan and GitHub.

When the owner wants discovery or needs help writing the brief, use the
[client interview](../erp-next-interview/SKILL.md). Resume the matching draft and reuse
its answers and requirement IDs. When starting from an existing brief, read it directly
and use `node scripts/interview.mjs <client-slug>` for any missing private handoff files.
If the client has not answered the visual identity question, ask once about a charte
graphique, partial assets or no guidelines. Follow the [brand handoff](../../../docs/BRANDING.md)
even for a neutral project. Use the agreed project slug in the manifest.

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

## 2. Read ERP Next

1. Run `git -C <erp-next> pull --ff-only`.
2. Read `README.md`, `ROADMAP.md` (the phase status matters: it says which modules exist) and
   `modules.json`.

## 3. Sync check

Run `node scripts/sync-from-triplan.mjs --check` in `<erp-next>`.

- **Behind Triplan:**
  1. Obtain the owner's sync decision if still needed. Only if approved, run `node scripts/sync-from-triplan.mjs`.
  2. After an approved sync, adapt every derived kit file it lists (`git diff -- upstream/triplan/<source>` shows what
     changed).
  3. Mark each one with `--reconciled <kit file>`.
  4. Commit in ERP Next ("Sync from Triplan <commit>") and push after the owner's OK.
- **The owner wants to start without adapting:** continue with the current kit and record the
  pending files in the project's `ERP-NEXT.md`.

## 4. Ask which modules to use

Read `modules.json`.

- `core` and `menus` are always included (the core draws navigation from `menus`): say so, do
  not ask.
- Ask about the other modules with the host's question tool or in chat:
  - multiple selection;
  - up to 4 modules per question, in catalog order;
  - each option's description gives the summary and the status.
- Status meanings:
  - `available`: in Triplan's CRM Next core; the plugin starter copies it (read its `notes`);
  - `planned`: not yet generic in Triplan;
  - `new`: not built yet.
- Add the dependencies of the chosen modules (`dependsOn`) and tell the owner which ones were
  added.

## 5. Plan dependencies and confirm scope

Prepare a private temporary JSON file outside the checkout following the
[worked example](../../../docs/issue-plan.example.json). The agent writes it. The owner
reviews the business decisions and work breakdown in plain language.

1. Give every agreed requirement a stable ID and a short summary in `requirements`.
   Preserve the interview IDs. Record exclusions separately. Order `milestones` from `v1`
   onward. Include every independent task in each group. Omit `maxAgents` unless the
   owner explicitly requests a ceiling. Never set a correction round limit. Each group
   gets one fresh combined test session after all its workers return.
2. Split each workflow into independently testable deliverables with stable issue IDs,
   one branch and one responsible worker each. Write French titles, request, context,
   small checklist tasks, observable acceptance criteria and concrete tests. Include the
   relevant requirement IDs, priority P0–P3, milestone, category, type and zones from
   [project management](../../../kit/docs/PROJECT-MANAGEMENT.md). Include integration and
   end-to-end validation where separate outputs must work together.
   Assign `complexity` yourself. Use `simple` for routine changes, `standard` for bounded
   features, `complex` for integrations and `critical` for money, access control or
   sensitive migrations. The coordinator selects an available model and reasoning level
   per ticket, including testing and corrections. Keep model names out of the plan.
3. Record direct prerequisites in `dependsOn` (always present, even when empty).
   State what each prerequisite provides. Separate a schema or API contract first when
   consumers need it. Plan independent consumers together once that contract is available.
   Record exact repository paths or directories in `writes` including tests. Use forward
   slashes without globs or trailing slashes. Use `locks` for other exclusive resources.
   Two changes to the same CRM entry point must queue or share one integration issue.
4. Give an unresolved issue a `hold` with the concrete decision it needs. Include one
   held integration issue per chosen planned or new module. Make its consumers depend on it.
5. Include a visual identity acceptance issue for every branded project. Reference the client identity
   guide and affected surfaces. Record pending assets as held work. Give tasks that need
   final assets a dependency on that work. Independent business logic can proceed.
6. Run `node kit/scripts/orchestrate.mjs plan <file>` from ERP Next. Fix missing coverage,
   cycles, missing prerequisites or release inversions before provisioning. Inspect the
   output for false dependencies and hidden write conflicts. Revalidate after edits.
   Compare the requirement list back to the original brief, including open questions.

### Owner review

Show one summary:

- the project name and slug;
- the repository (private) and the local folder;
- the hosts;
- the modules;
- the identity status, exact web assets and rules to include, pending adaptations and surfaces;
- the requirements, milestones, priorities, issue IDs and acceptance criteria;
- parallel groups, dependencies, shared resources, functional decisions, estimated complexity
  and the independent testing step before each group can advance.

Offer “create and start the coordinator in a new client session” and “create only”.
Honor an existing choice. Both authorize the following bootstrap steps

- creating the private GitHub repository, board, labels, milestones, issues and links as reviewed;
- the bootstrap pushes of `main` and `develop`.

Only an explicit start choice authorizes launching the client coordinator and its worker,
test and correction sessions for the approved milestone. A plain bootstrap approval leaves
work ready for later. Every later push follows the project's normal rules.

## 6. Create the project

1. **Folder and repository.**
   - Create the folder, `git init -b main`.
   - Create the repository: `gh repo create <owner>/<name> --private --source <folder> --remote origin`.
   - On Windows, if Git fails with an SSL certificate error, run
     `git -C <folder> config http.sslbackend schannel`.
2. **Board.**
   - Create it: `gh project create --owner <owner> --title "<Name> — Développement"`.
   - Link it with `gh project link <number> --owner <owner> --repo <owner>/<name>`.
   - Leave the new board empty. Step 8 configures its default Status options and creates
     the single-select field `Catégorie` using the approved issue categories.
3. **Verify the destination.** Confirm the private repository, project number, owner and
   exact project title. Use `owner/name` for `GITHUB_REPO`. Record the number as a string.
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
   `node scripts/apply-kit.mjs --target <folder> --values <folder>/erp-next.json --brand <approved/brand.json>` from
   `<erp-next>`.
   - The manifest path points to this client's private handoff. Keep it outside the project.
     Pass it with `--dry-run` first to catch invalid assets or contrast. Inspect the resulting
     `docs/VISUAL-IDENTITY.md`, colours, mark and typography against the approved brief.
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
   - Save the approved JSON as `docs/issue-plan.json` in the client. Verify that its paths
     match the generated starter. Record requirement IDs in `docs/CONTEXT.md`.
   - In `docs/WORKING-TOGETHER.md`, retain only explicitly granted, dated standing permissions.
     Record any staging-only release in `docs/DEVELOPMENT-WORKFLOW.md`.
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
   - Check the generated CRM preview against the [identity checklist](../../../docs/BRANDING.md)
     at 375, 768, 1024 and 1440 px in light and dark modes. Check supported languages.
     Run `node scripts/crm-next.mjs stamp` after any client asset edits, then verify with
     `node scripts/crm-next.mjs check`. Record missing checks and remaining surfaces on the board.
   - The project's record kinds and pages go in `assets/crm-next/app.js`, its dashboards and
     indicators in `includes/App/Modules.php` (the starter's example dashboard has none): write
     them as issues from the specifications, not at kickoff.
8. **Provision all approved issues automatically.** From the client root run
   `node scripts/orchestrate.mjs setup` once. It reads `erp-next.json` and the approved plan,
   configures the empty board, creates missing labels, milestones and issues, links native
   GitHub dependencies and fills board categories and statuses.
   - Compare the ID → issue links, labels, milestones, dependencies and first ready group to
     the preview. Fill the category, milestone and Board IDs tables in
     `docs/PROJECT-MANAGEMENT.md` from `gh project view`, `gh project field-list` and the
     repository milestones. Put the real links in the handoff.
   - Verify the built-in workflows for new issues in Nouveau and closed issues in En prod.
     Enable them where possible. Document any manual transitions and tell the owner.
   - If interrupted, inspect the board and rerun with the same IDs. Preserve option IDs on
     custom boards when adding missing options. Report missing verification. Never create a
     second set by hand.
9. **Commit and push.**
   - Commit on `main`: "Kickoff from ERP Next <short commit>".
   - Mark the shell scripts executable (`apply-kit` prints the command).
   - Push `main`, create and push `develop` from it.
10. **Check.**
    - `grep -rn "{{" .` finds no placeholder (GitHub Actions `${{ … }}` expressions are
      expected).
    - `python scripts/validate-project-skills.py` passes when Python is available.
    - `sh scripts/check-shared-files.sh` reports identical files on both branches.

## 7. Hand off to the client coordinator

From the new client root run `node scripts/orchestrate.mjs next`. Show the repository and
board, first group, dependencies and open decisions. Record the start choice and approved
milestone in the handoff. Keep planning-only and create-only requests free of worker launches.

If the owner explicitly chose to start, open a new coordinator session rooted in the
**client checkout** with the host's project session tool. Verify its project and path.
Give it this instruction with the approved milestone substituted.

> Start work on the approved milestone. Read this client's AGENTS.md and docs/ORCHESTRATION.md.
> Use every available worker slot for independent issues. Choose the available model and
> reasoning effort for each assignment. Wait for every response and run an independent
> combined test. Archive clean child sessions. Keep correcting and retesting failures.
> Resolve technical obstacles yourself and ask me only about unresolved business behavior.
> Verify staging before starting the next group. Respect the client's permissions.

Check the session started and return its reference. If the host cannot open a separate
client session, give the owner the client path and this start instruction. For create-only,
“start work” in the client later runs the same sequence. Never run the client loop from
ERP Next or transfer a production permission into another session.
