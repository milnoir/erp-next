---
name: triplan-task-followup
description: Work Triplan development tasks from the GitHub board « Triplan — Développement » (milnoir project 3, repo milnoir/triplan-crm). Use when the user asks for a status or triage of tasks, which task is next, to work on or continue an issue (#number), to file a new task, or when a change starts, opens a PR, reaches staging or ships, so the issue and its board card stay current without the user re-describing the task.
---

# Follow up Triplan development tasks

The GitHub issues of `milnoir/triplan-crm` and the board « Triplan — Développement »
are the single task list. The owner files requests (often through the Claude assistant
described in [CLAUDE-OWNER-ASSISTANT.md](../../../docs/CLAUDE-OWNER-ASSISTANT.md)); the
developer and agents deliver them. Conventions — columns, labels, categories, the
`Closes #n` rule — live in [PROJECT-MANAGEMENT.md](../../../docs/PROJECT-MANAGEMENT.md).
Read it before changing an issue. This skill never overrides AGENTS, the deployment
policy or the booking-workflow rules; it only keeps the task record in step with the work.

## What the user can say

The user should not have to restate a task. Short requests are enough:

| Request | Do |
|---|---|
| « point sur les tâches », "status" | Review (below) |
| "what's next", « on attaque quoi ? » | Pick next |
| "work on #512", « continue #518 » | Start or resume the issue |
| "triage", « trions les nouvelles » | Triage the **Nouveau** column |
| "file a task for …", « note ça en tâche » | Create an issue |
| (a change merges to `develop` / reaches `main`) | Update the card and comment |

## Board reference

Owner `milnoir`, project number `3`, project ID `PVT_kwHODSxV7c4BtNc_`.

| Field | Field ID | Options (ID) |
|---|---|---|
| Status | `PVTSSF_lAHODSxV7c4BtNc_zhrX_co` | Nouveau `f75ad846`, Prêt `9d4c871e`, En cours `47fc9ee4`, Sur staging `407c3bb8`, En prod `98236657` |
| Catégorie | `PVTSSF_lAHODSxV7c4BtNc_zhrYJII` | Interface CRM `422a1b22`, Pilotage `ff1b68f2`, Évaluations `dff2c657`, Leads `6325b72d`, Contacts `b1e12636`, Éditions & planning `eff5f65b`, Catalogue & réservation `73feb258`, Prestataires & équipe `b6e48d6c`, Fidélité & promos `555c339e`, Boutique `8146e07c`, Tâches `9f6daed3`, Messages & notifications `26497e82`, Configuration & accès `bea23834`, Intégrations `d7c52938`, Tracking `d4ed5158`, Marketing `1b0890a0`, Site public `8b2f8d1a`, Outils techniques `b55c4da8`, Organisation du travail `1966c278`, Autres `ea5e21cf` |

Labels besides Type/Zone/Priority: product lines `Produit · Voyages en groupe` / `Activités` /
`YouVIP` / `Business` / `Boutique`, `Zone · Intégrations`, and `Parité v2` for features of the
production CRM still to rebuild in CRM Next (sub-issues of #621). Categories follow the CRM
menu since 2026-11-27; the previous options and their card values are backed up outside Git.

Milestones (versions): `v1` = number `1` (current production line), `v2 — 2027` =
number `2` (new CRM interface on `develop`, launch 2027). Set with
`gh api repos/milnoir/triplan-crm/issues/<n> -X PATCH -F milestone=<number>`; filter with
`milestone:v1` / `milestone:"v2 — 2027"`. Re-read numbers with
`gh api "repos/milnoir/triplan-crm/milestones?state=all"` if a version is added.

The owner may rename columns or add categories. If an ID is rejected or a name differs,
re-read them (`gh project field-list 3 --owner milnoir --format json`) instead of guessing,
and update this table in the same change.

Useful commands (the `gh` token needs the `project` scope for the board):

```sh
gh project item-list 3 --owner milnoir --format json --limit 200   # cards with status/category
gh issue view <n> --repo milnoir/triplan-crm --comments
gh project item-edit --id <item-id> --project-id PVT_kwHODSxV7c4BtNc_ \
  --field-id <field-id> --single-select-option-id <option-id>
```

New issues are added to the board automatically in **Nouveau**; closed issues move to
**En prod** automatically. Agents move cards only for the transitions listed below.

## Workflows

### Review
List open items grouped by Status, then by Catégorie: number, title, milestone, labels,
last update. When asked per version, group by milestone first and give each milestone's
open/closed count. Call out `À clarifier` items, cards in **En cours** with no recent commit or PR,
and anything **Sur staging** waiting for the owner's test. Keep it to one compact table
plus at most three remarks. Never invent progress: read the issues and the board.

### Pick next
Propose the highest-priority **Prêt** issue (`P0` → `P3`, then oldest). If **Prêt** is
empty, propose the best candidate from **Nouveau** and say it needs triage first. Ask
one question to confirm the choice; do not start work unconfirmed unless the user
already named the issue.

### Start or resume an issue
1. Read the issue, its comments, linked issues/PRs and the docs it touches. Check
   `develop` for existing work on the same subject before writing code.
2. Restate the goal and the « Terminé quand » criterion in two or three lines. If the
   request is ambiguous or missing that criterion, comment on the issue with up to
   three precise questions in plain French, add `À clarifier`, tell the user, and stop.
3. Otherwise assign `milnoir`, move the card to **En cours**, and branch according to
   the milestone (one issue per branch where practical; resuming: check out the
   existing branch or PR first):
   - `v2 — 2027`: `feature/<n>-<short-slug>-<yyyymmdd>` from current `develop`. It stays
     on staging: never merge, promote, cherry-pick or port it to `main` until the user
     explicitly decides the v2 launch (#622); see « v2 stays on staging » in
     [DEVELOPMENT-WORKFLOW.md](../../../docs/DEVELOPMENT-WORKFLOW.md#v2-stays-on-staging).
   - `v1` needing production: `hotfix/<n>-<short-slug>-<yyyymmdd>` from `main`, PR to
     `main` for the human merge, then port to `develop` by PR. `develop` contains v2,
     so never ship v1 by promoting `develop`. Ask the user if production urgency is
     unclear; a non-urgent v1 change can go to `develop` and wait for the v2 launch.
   - No milestone: ask which version before branching.
   - Context, organisation or way-of-work files (agent rules, skills, issue forms,
     context/workflow docs): whatever the milestone, they go to **both** `main` and
     `develop` in the same session; see « Shared project files » in
     [DEVELOPMENT-WORKFLOW.md](../../../docs/DEVELOPMENT-WORKFLOW.md) and run
     `sh scripts/check-shared-files.sh`.
4. Implement under the normal AGENTS routing and verification rules. Reference the
   issue in commits (`Refs #<n>`) and PR descriptions. The commit that completes the
   issue carries `Closes #<n>` in its **message**; a PR body targeting `develop` does not
   close anything.

### Change reaches staging
After the merge or push to `develop` and its deployment (`bash scripts/deploy.sh staging`;
authorization rules unchanged),
move the card to **Sur staging** and comment in plain French for a non-technical
reader: what changed, where to test on `staging.triplan.ma`, what was verified, and any
limitation. Mention the PR. Keep technical detail to one short line.

### Change reaches production
When the `Closes #<n>` commit lands on `main` (human promotion), GitHub closes the issue
and the board moves it to **En prod**. Afterwards, check that it did; if the issue is
still open (squash or cherry-pick without the keyword), close it as completed with a
comment linking the production commit. Never close an issue before the work is live.
`v2 — 2027` issues stay open in **Sur staging** until the v2 launch.

### Triage
For each **Nouveau** issue, propose in one table: priority, milestone, Type/Zone
labels, Catégorie, and whether it is ready or needs clarification. Apply only what the user
approves. Priority is the owner's and the user's decision, never the agent's alone.

### Create an issue
When the user asks, or when work reveals a separate bug or follow-up, create an issue
instead of silently widening the current change: French title, `## Demande`,
`## Contexte`, `## Terminé quand`, one Type, at least one Zone, a milestone (`v1` for a
fix or change to what is live, `v2 — 2027` for the new CRM interface or a feature best
built once there; ask when unclear), and its Catégorie on the board. Give the number and link. Ask before filing on the user's behalf if they did not
request it.

## Rules

- Never delete an issue; close duplicates or rejected requests as « not planned » with a reason.
- Owner-facing comments are plain French; no secrets, credentials or customer data.
- Do not change another person's wording in an issue; add a comment instead.
- Keep `docs/ACTIVE_SESSION.md` pointing at the issue being worked on.
- Board or GitHub API failures: report them and continue the code work; never claim a
  card moved or an issue was updated without reading it back.

## Environment notes

- Windows Git Bash: use `MSYS_NO_PATHCONV=1` for `rev:.path` arguments and omit the
  leading slash on `gh api` endpoints. `gh` may need its full path
  (`%LOCALAPPDATA%\Programs\gh-cli\bin\gh.exe`) in shells opened before it was installed.
- Accented text: never round-trip a title or body through shell variables (it can be
  re-encoded and corrupt « â », « é »). Write JSON payloads with Node in UTF-8 and pass
  them with `gh api … --input <file>` or `--body-file`; read the result back to check.
- GitHub's GraphQL API (boards) intermittently returns 5xx. Retry with a short delay and
  check for an existing item/issue before each retry to avoid duplicates.
- Cloud sessions: the GitHub proxy may refuse `gh` GraphQL commands; use REST
  (`gh api repos/milnoir/triplan-crm/issues`) for issues and report that board updates
  are pending if `project` access is unavailable.
