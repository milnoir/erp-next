# Production promotion checklist

Use for each new release. Deployment policy is in
[DEVELOPMENT-WORKFLOW.md](DEVELOPMENT-WORKFLOW.md).
The agent prepares evidence; under the standing policy the human executes production
merges and rollbacks. July divergence counts and the old PR #2 gate are historical,
preserved in the [archive](archive/context-2026-09-28/README.md).

## Prepare the exact release

- [ ] Record the candidate commit, current production `main` commit, date and reviewer.
      Refresh refs if access permits; identify any local-only or unverified information.
- [ ] Compare the actual `main` and candidate histories/diffs. Reconcile outstanding
      production fixes; do not reuse an old ahead/behind count as a release gate.
- [ ] Confirm the candidate contains no v2 work: it starts from `main` (not `develop`),
      `git log --oneline origin/main..<candidate>` shows only its own commits, and
      `git diff --name-only origin/main...<candidate> | grep -i -E 'crm[-_]?next'` prints
      nothing. v2 ships only at the launch the user explicitly decides; see
      [v2 stays on staging](DEVELOPMENT-WORKFLOW.md#v2-stays-on-staging).
- [ ] Review behavior changes, migrations, dependencies, removed files and compatibility.
      Present any workflow changes as an exact diff for approval.
- [ ] Record tests for the candidate. Inspect strict suites and the non-blocking legacy
      result separately. Money changes need real ACF staging evidence before merge.
- [ ] Record staging deployment and relevant smoke checks for that revision.
      Verify booking/payment/lead/sheet paths as applicable, without making unapproved
      real customer transactions or sending messages.
- [ ] Verify actual field and commerce options. Check field OFF behavior including
      dispatcher cleanup, and commerce migration/readiness gates separately.
- [ ] List unresolved assumptions explicitly; a stale release note is not current proof.

## Recovery readiness and execution

- [ ] Identify a verified known-good commit/tag and retain a plugin-file backup.
      Existing pre-promotion tags are useful references, not proof of current runtime state.
- [ ] For data/schema changes, confirm an appropriate database backup and recovery plan.
      A Git revert cannot reverse a database migration.
- [ ] Agree the release window, owner and acceptance checks.
- [ ] Human merges the reviewed candidate into `main` (after a `server-tests` success on its
      head), then `bash scripts/deploy.sh production` deploys it over SSH. Check that the
      printed revision is the merge commit and that both smoke checks passed.
- [ ] Verify served assets/runtime and the affected public/CRM flows. Check removed files
      and cache behavior if relevant; do not infer them from Git alone.
- [ ] Record deployment revision, checks and any residual issues in a dated release note.

## If acceptance fails

Prepare a specific revert or recovery plan against the known-good revision. The human
authorizes and executes production rollback. Verify files, caches, options and database
effects separately, then repeat the affected smoke checks. Reconcile any production
rollback/hotfix with `develop` through the normal review workflow.
