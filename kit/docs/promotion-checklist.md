# Production promotion checklist

Use for each new release. Deployment policy is in
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).
The agent prepares evidence; production merges happen under the owner's production-merge
permission for the session, and production rollbacks are executed by a human.

## Prepare the exact release

- [ ] Record the candidate commit, current production `main` commit, date and reviewer.
      Refresh refs if access permits; identify any local-only or unverified information.
- [ ] Compare the actual `main` and candidate histories/diffs. Reconcile outstanding
      production fixes; do not reuse an old ahead/behind count as a release gate.
- [ ] If a version is kept on staging, confirm the candidate contains none of it: it starts
      from `main` (not `develop`) and `git log --oneline origin/main..<candidate>` shows only
      its own commits; see
      [a version kept on staging](DEVELOPMENT-WORKFLOW.md#a-version-kept-on-staging).
- [ ] Review behavior changes, migrations, dependencies, removed files and compatibility.
      Present any workflow changes as an exact diff for approval.
- [ ] Record tests for the candidate (`server-tests` on its head). Inspect blocking and
      non-blocking suites separately. Money changes need real-data staging evidence before
      merge.
- [ ] Record staging deployment and relevant smoke checks for that revision. Verify the
      affected business paths (orders, payments, notifications) as applicable, without
      making unapproved real customer transactions or sending messages.
- [ ] Verify the actual feature flags and rollout options involved; never infer them from
      code defaults.
- [ ] List unresolved assumptions explicitly; a stale release note is not current proof.

## Recovery readiness and execution

- [ ] Identify a verified known-good commit/tag and retain a plugin-file backup.
      Existing tags are useful references, not proof of current runtime state.
- [ ] For data/schema changes, confirm an appropriate database backup and recovery plan.
      A Git revert cannot reverse a database migration.
- [ ] Agree the release window, owner and acceptance checks.
- [ ] Merge the reviewed candidate into `main` (after a `server-tests` success on its head,
      under the session's production-merge permission), then `bash scripts/deploy.sh production`
      deploys it over SSH. Check that the printed revision is the merge commit and that both
      smoke checks passed.
- [ ] Verify served assets/runtime and the affected public/CRM flows. Check removed files
      and cache behavior if relevant; do not infer them from Git alone.
- [ ] Record deployment revision, checks and any residual issues in a dated release note
      under `docs/releases/`.

## If acceptance fails

Prepare a specific revert or recovery plan against the known-good revision. The human
authorizes and executes production rollback. Verify files, caches, options and database
effects separately, then repeat the affected smoke checks. Reconcile any production
rollback/hotfix with `develop` through the normal review workflow.
