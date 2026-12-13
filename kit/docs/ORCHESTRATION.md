# Planning and parallel development

One coordinator runs the current client session. It reads the approved `docs/issue-plan.json`
and the live issues and board in [project management](PROJECT-MANAGEMENT.md).
The plan records scope, requirements, dependencies and permitted paths. GitHub owns live
priority, release, assignment, clarification and delivery. Never store a second progress list
in the plan. Run these commands from the client repository root with Node 18+ and an
authenticated GitHub CLI with repository and project access.

| Request | Coordinator action |
|---|---|
| “What's next?” or « Qu’est-ce qui est prêt ? » | Run `node scripts/orchestrate.mjs next`. Show active work, the proposed parallel group, pending status updates and blockers. Read only. |
| “Start work”, “continue the plan” or « on démarre » | Run the dispatch loop below. This instruction requests parallel subagents within the approved current milestone. |
| “Work on #12” | Limit work to that issue. Check its dependencies, active conflicts and existing branch. Use the single-issue procedure in the task skill. |
| “Pause” | Stop launching work, preserve changes, and report the handoff for each active issue. |

## How to read the plan

- `node scripts/orchestrate.mjs plan docs/issue-plan.json` previews possible groups offline.
  A group assumes the preceding changes have passed staging. Actual dispatch is live.
- `setup` is for approved kickoff or recovery. It creates missing labels, milestones, French
  issues, native [blocked-by links](https://docs.github.com/en/rest/issues/issue-dependencies)
  and board items. On a new empty project it also configures the default Status options and
  creates the Catégorie field. Keep the first-line HTML marker. Reuse the same plan on retry. Inspect
  partial writes first. Never run two coordinators or retry a failed write blindly.
- The first open milestone in `milestones` is current. `dependsOn` lists direct prerequisites
  by stable issue ID. Both planned dependencies and extra live GitHub blockers count. A
  missing planned link needs repair. An open issue on **Sur staging** counts after verification,
  as does a completed, closed issue in **En prod**. A PR, a failed test, a cancelled issue
  or an unverified merge leaves dependents waiting. The board can still show a native
  blocker until production closes the parent. Never close it early to unblock development.
- `hold` seeds **À clarifier**. Record the answer or module availability on the issue and
  remove that label only after approved triage. Use that label for later holds too.
  `refresh` reconciles **Nouveau** and **Prêt** for unassigned planned issues.
  It leaves active and delivered cards alone. An added blocker on active work needs review.
- `writes` lists exact paths or whole subdirectories, including tests. Ancestor paths conflict.
  `locks` names shared resources such as a schema or an exclusive fixture. An overlap queues
  a ready issue until the resource is free. P0 comes first, then P1–P3, then plan order.
  `maxAgents` defaults to three workers in addition to the coordinator. Active work counts.
- Include new dependencies in GitHub. When extending the plan, agree the scope and priority
  with the owner, preserve IDs, check coverage and run the preview again. Use the shared-file
  procedure for approved plan changes. Existing issues keep their wording. Reconcile edits
  to scope or dependencies with the board before resuming. Unplanned work uses the task skill.

## Dispatch loop

1. Read [AGENTS.md](../AGENTS.md), the task skill and the handoff. Confirm the milestone and
   owner’s requested scope. Run `node scripts/orchestrate.mjs refresh`. Check active cards,
   assignments, comments, worktrees, branches and PRs. Resume existing work in place.
   Pause new claims on incomplete board data, unknown active scope or another coordinator.
   Resolve a partial assignment by inspecting the issue and card before continuing.
2. For each candidate in `start`, inspect the live request, acceptance criteria, dependencies,
   paths and required decisions. Exclude unclear or unauthorized changes. Use the task skill
   to record the hold and continue independent work. Respect smaller host limits. Fetch
   `origin/develop` and verify the prerequisite changes are present. Reserve candidates
   **one at a time** with `node scripts/orchestrate.mjs claim ID`. Each call rechecks the
   board, assigns the owner and verifies **En cours**. Only dispatch a confirmed claim.
3. Create a separate Git worktree per issue with `git worktree add -b feature/<n>-<slug>-<yyyymmdd> <unique-path> origin/develop`.
   Use the host's worktree location and attachment rules. Follow the separate procedures for
   [hotfixes and shared files](DEVELOPMENT-WORKFLOW.md). Do not mix them into a feature batch.
   Use the host's actual agent tool to launch **one worker per claim concurrently** before
   waiting for results. If it cannot spawn isolated workers, say so, reserve one at a time
   and run the same sequence serially. Never report agents that did not start.
4. Send each worker its issue URL, live clarifications, absolute worktree, branch and base,
   inputs from prerequisites, allowed paths and locks, checklist, acceptance criteria and tests.
   Give it the worker rules below. Keep the issue → agent → branch → worktree mapping in
   the coordinator handoff. If launch fails, check for work before releasing only your own
   unused claim and restoring its prior assignment and status.
5. Review each result as it arrives. Check changes against scope, inspect tests and integrate
   one branch at a time against current `develop`. Rebuild generated files as needed with
   `node scripts/crm-next.mjs stamp`. Rerun relevant checks after integration changes. Follow
   [the deployment rules](DEVELOPMENT-WORKFLOW.md) and [owner permissions](WORKING-TOGETHER.md).
   Test the final PR head on the server. Serialize staging deployments and verify the actual
   deployed revision and acceptance checks before marking **Sur staging** and commenting.
6. After each verified delivery or change to a blocker, run `refresh` again. Start newly
   eligible work immediately within the requested milestone, even if unrelated agents are
   busy. Keep failures scoped to the affected work. Pause its dependents, record why, and
   retry only after resolution. Stop at the release boundary, on pause, when approvals are
   needed for all remaining work, or when nothing can advance. Report issues, PRs, tests,
   blocked reasons and the next eligible work in [the handoff](ACTIVE_SESSION.md).

## Worker rules

Work only in the assigned worktree and issue scope. Read the project rules and live issue.
Do not spawn agents, claim other work, edit board state or the shared handoff, push, merge
or deploy. Report any needed scope expansion or shared resource before editing it. Avoid
changes to the copied core. Run the agreed checks and commit completed work with `Refs #n`
and `Closes #n` on the completing commit. Return the branch, commit, changed paths, test
results, remaining risks and integration instructions. The coordinator handles shared files,
generated manifests, PRs, deployments and the board.
