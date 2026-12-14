---
name: {{PROJECT_SLUG}}-task-followup
description: Work {{PROJECT_NAME}} development tasks from the GitHub board « {{PROJECT_NAME}} — Développement » ({{GITHUB_OWNER}} project {{BOARD_NUMBER}}, repo {{GITHUB_REPO}}). Use when the user asks for a status or triage of tasks, which task is next, to work on or continue an issue (#number), to file a new task, or when a change starts, opens a PR, reaches staging or ships, so the issue and its board card stay current without the user re-describing the task.
---

# Follow up {{PROJECT_NAME}} development tasks

The board and repository named in the description above are inherited from the template
this skill was derived from. The actual ones for this project are: the GitHub issues of
`{{GITHUB_REPO}}` and the board « {{BOARD_TITLE}} » (project `{{BOARD_NUMBER}}` of
`{{GITHUB_OWNER}}`). They are the single task list. The owner files requests; the developer
and agents deliver them. Conventions — columns, labels, categories, milestones, the
`Closes #n` rule — live in [PROJECT-MANAGEMENT.md](../../../docs/PROJECT-MANAGEMENT.md).
Read it before changing an issue. This skill never overrides AGENTS or the deployment
policy; it only keeps the task record in step with the work.

## What the user can say

The user should not have to restate a task. Short requests are enough:

| Request | Do |
|---|---|
| « point sur les tâches », "status" | Review (below) |
| "what's next", « on attaque quoi ? » | Pick next |
| "start work", "continue the plan", « on démarre » | Coordinate parallel work |
| "work on #12", « continue #18 » | Start or resume the issue |
| "triage", « trions les nouvelles » | Triage the **Nouveau** column |
| "file a task for …", « note ça en tâche » | Create an issue |
| (a change merges to `develop` / reaches `main`) | Update the card and comment |

## Board reference

The project ID, field IDs, option IDs and milestone numbers are in the « Board IDs » table
of [PROJECT-MANAGEMENT.md](../../../docs/PROJECT-MANAGEMENT.md#board-ids), filled at
kickoff. Use them from there; never guess an ID. If an ID is rejected or a name differs
(the owner may rename columns or add categories), re-read them and update that table in the
same change:

```sh
gh project view {{BOARD_NUMBER}} --owner {{GITHUB_OWNER}} --format json          # project ID
gh project field-list {{BOARD_NUMBER}} --owner {{GITHUB_OWNER}} --format json    # fields and options
gh api "repos/{{GITHUB_REPO}}/milestones?state=all"                       # milestone numbers
```

Useful commands (the `gh` token needs the `project` scope for the board):

```sh
gh project item-list {{BOARD_NUMBER}} --owner {{GITHUB_OWNER}} --format json --limit 200   # cards with status/category
gh issue view <n> --repo {{GITHUB_REPO}} --comments
gh project item-edit --id <item-id> --project-id <project-id> \
  --field-id <field-id> --single-select-option-id <option-id>
gh api repos/{{GITHUB_REPO}}/issues/<n> -X PATCH -F milestone=<number>
```

Verify that new issues appear in **Nouveau** and completed issues move to **En prod**.
Apply those transitions manually if board automation is unavailable.

## Workflows

### Review
List open items grouped by Status, then by Catégorie: number, title, milestone, labels,
last update. When asked per version, group by milestone first and give each milestone's
open/closed count. Call out `À clarifier` items, cards in **En cours** with no recent commit or PR,
and anything **Sur staging** waiting for the owner's test. Keep it to one compact table
plus at most three remarks. Never invent progress: read the issues and the board.

### Pick next
Run `node scripts/orchestrate.mjs next` from the repository root. Show the proposed
group, dependencies, holds and pending changes. Include unplanned board work separately.
Keep this read-only. If there is no plan, review the board and propose triage.

### Coordinate parallel work
Follow [ORCHESTRATION.md](../../../docs/ORCHESTRATION.md). Run its dispatch loop when
the owner requests work on the plan. Resume any local group first. Launch independent
implementation sessions in every available slot. Choose each model and reasoning level
according to complexity. Collect every report, then launch an independent tester. Archive
clean sessions after its verdict. Send failures to fresh correction sessions and repeat
the full test until it passes. Resolve technical issues and reserve owner questions for
functional decisions, respecting project permissions. Only the coordinator updates the board.
A child session follows its ticket and never starts this loop.

### Start or resume an issue
1. For a named issue, inspect live blockers, ownership and conflicting paths with
   `node scripts/orchestrate.mjs next` and the board. Respect the same dependency gates as
   the coordinator and stay on this issue only. Resume existing claims in place.
   Read the issue, its comments, linked issues/PRs and the docs it touches. Check
   `develop` for existing work on the same subject before writing code.
2. Restate the goal and the « Terminé quand » criterion in two or three lines. If the
   request is ambiguous or missing that criterion, comment on the issue with up to
   three precise questions in plain French, add `À clarifier`, tell the user, and stop.
3. Otherwise assign `{{GITHUB_OWNER}}`, move the card to **En cours**, and branch according
   to the milestone (one issue per branch where practical; resuming: check out the
   existing branch or PR first):
   - Work for the next release: `feature/<n>-<short-slug>-<yyyymmdd>` from current `develop`.
   - A fix that must reach production now: `hotfix/<n>-<short-slug>-<yyyymmdd>` from `main`,
     PR to `main` under the production-merge rule, then port to `develop` by PR.
   - A version the owner keeps on staging only: it never goes to `main` until the owner
     decides its launch; see « A version kept on staging » in
     [DEVELOPMENT-WORKFLOW.md](../../../docs/DEVELOPMENT-WORKFLOW.md#a-version-kept-on-staging).
   - No milestone: ask which version before branching.
   - Context, organisation or way-of-work files (agent rules, skills, issue forms,
     context/workflow docs): whatever the milestone, they go to **both** `main` and
     `develop` in the same session; see « Shared project files » in
     [DEVELOPMENT-WORKFLOW.md](../../../docs/DEVELOPMENT-WORKFLOW.md#shared-project-files-identical-on-staging-and-production)
     and run `sh scripts/check-shared-files.sh`.
4. Implement under the normal AGENTS routing and verification rules. Reference the
   issue in commits (`Refs #<n>`) and PR descriptions. The commit that completes the
   issue carries `Closes #<n>` in its **message**; a PR body targeting `develop` does not
   close anything.

### Change reaches staging
After the merge or push to `develop` and its deployment (`bash scripts/deploy.sh staging`;
authorization rules unchanged), move the card to **Sur staging** and comment in plain
French for a non-technical reader: what changed, where to test on `{{STAGING_HOST}}`, what
was verified, and any limitation. Mention the PR. Keep technical detail to one short line.
For a session group, record the combined test verdict and fixes in the issue comments.
After every card is verified, the coordinator runs `finish` with the staging receipt, then
`refresh` and dispatches the next eligible group within the requested milestone. Follow
[the session commands](../../../docs/ORCHESTRATION.md).

### Change reaches production
When the `Closes #<n>` commit lands on `main`, GitHub closes the issue. Verify delivery
and the **En prod** card. If the issue is still open (squash or
cherry-pick without the keyword), close it as completed with a comment linking the
production commit. Never close an issue before the work is live. Issues of a version kept
on staging stay open in **Sur staging** until its launch.

### Triage
For each **Nouveau** issue, propose in one table: priority, milestone, Type/Zone
labels, Catégorie, and whether it is ready or needs clarification. Apply only what the user
approves. Priority is the owner's decision, never the agent's alone.

### Create an issue
When the user asks, or when work reveals a separate bug or follow-up, create an issue
instead of silently widening the current change: French title, `## Demande`,
`## Contexte`, `## Terminé quand`, one Type, at least one Zone, a milestone (ask when
unclear), and its Catégorie on the board. Give the number and link. Ask before filing on
the user's behalf if they did not request it.

## Rules

- Never delete an issue; close duplicates or rejected requests as « not planned » with a reason.
- Owner-facing comments are plain French; no secrets, credentials or customer data.
- Do not change another person's wording in an issue; add a comment instead.
- The coordinator keeps `docs/ACTIVE_SESSION.md` pointing at all active issues and branches.
- Report API failures. Continue verified, already claimed work only. Pause new assignments
  until the board is readable and verify every transition.

## Environment notes

- Windows Git Bash: use `MSYS_NO_PATHCONV=1` for `rev:.path` arguments and omit the
  leading slash on `gh api` endpoints. `gh` may need its full path in shells opened before
  it was installed.
- Accented text: never round-trip a title or body through shell variables (it can be
  re-encoded and corrupt « â », « é »). Write JSON payloads with Node in UTF-8 and pass
  them with `gh api … --input <file>` or `--body-file`; read the result back to check.
- GitHub's GraphQL API (boards) intermittently returns 5xx. Retry with a short delay and
  check for an existing item/issue before each retry to avoid duplicates.
- Cloud sessions: the GitHub proxy may refuse `gh` GraphQL commands; use REST
  (`gh api repos/{{GITHUB_REPO}}/issues`) for issues and report that board updates
  are pending if `project` access is unavailable.
