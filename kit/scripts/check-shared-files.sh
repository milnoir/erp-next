#!/usr/bin/env sh
# Shared project files (context, organisation, way of work) must be identical on
# `main` (production) and `develop` (staging). This list is the single source of
# truth; docs/DEVELOPMENT-WORKFLOW.md explains the rule.
# Usage: sh scripts/check-shared-files.sh   (exit 1 and a diffstat when they differ)
set -eu

SHARED_PATHS="
AGENTS.md
CLAUDE.md
.agents
.claude
.github/ISSUE_TEMPLATE
docs/CONTEXT.md
docs/VISUAL-IDENTITY.md
docs/DEVELOPMENT-WORKFLOW.md
docs/PROJECT-MANAGEMENT.md
docs/ORCHESTRATION.md
docs/issue-plan.json
scripts/issue-plan.mjs
scripts/model-routing.mjs
scripts/orchestrate.mjs
scripts/sessions.mjs
scripts/session-runner.mjs
docs/SKILLS.md
docs/NEW-MACHINE.md
docs/WORKING-TOGETHER.md
docs/promotion-checklist.md
docs/crm-ui-evolution
CREDENTIALS.example
.gitignore
.gitattributes
.graphifyignore
scripts/check-shared-files.sh
scripts/deploy.sh
scripts/server-test.sh
scripts/lib
"

if [ "${1:-}" = "--list" ]; then
  printf '%s\n' $SHARED_PATHS
  exit 0
fi

git fetch -q origin main develop
# shellcheck disable=SC2086
diff=$(git diff --stat origin/main origin/develop -- $SHARED_PATHS)
if [ -n "$diff" ]; then
  echo "Shared project files differ between main (production) and develop (staging):"
  echo "$diff"
  exit 1
fi
echo "Shared project files are identical on main and develop."
