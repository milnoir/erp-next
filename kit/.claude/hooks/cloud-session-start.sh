#!/usr/bin/env bash
# SessionStart hook for Claude Code cloud sessions (claude.ai/code, the mobile
# Code tab). It installs the test dependencies from the lockfiles so a session
# started from a phone can run the Jest and PHPUnit suites without manual setup.
#
# Local sessions exit immediately: CLAUDE_CODE_REMOTE is only "true" in cloud VMs.
# The hook never fails the session; problems are reported as warnings instead.

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
    exit 0
fi

project_dir="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$project_dir" || exit 0

notes=()

# JavaScript test dependencies (Jest). Reinstall only when node_modules is
# missing or older than the lockfile, so resumed sessions start quickly.
if [ -f package-lock.json ]; then
    if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
        if npm ci --no-audit --no-fund --loglevel=error >/tmp/{{PROJECT_SLUG}}-npm-ci.log 2>&1; then
            notes+=("npm ci: ok")
        else
            notes+=("npm ci FAILED (see /tmp/{{PROJECT_SLUG}}-npm-ci.log)")
        fi
    else
        notes+=("node_modules: already current")
    fi
fi

# PHP dependencies (PHPUnit and runtime libraries). The PHP suites use
# WordPress stubs, so no database is needed.
if [ -f composer.lock ] && command -v composer >/dev/null 2>&1; then
    if [ ! -d vendor ] || [ composer.lock -nt vendor ]; then
        if composer install --no-interaction --no-progress --prefer-dist >/tmp/{{PROJECT_SLUG}}-composer.log 2>&1; then
            notes+=("composer install: ok")
        else
            notes+=("composer install FAILED (see /tmp/{{PROJECT_SLUG}}-composer.log)")
        fi
    else
        notes+=("vendor: already current")
    fi
fi

echo "{{PROJECT_NAME}} cloud session setup:"
for note in "${notes[@]}"; do
    echo "- $note"
done
echo "- reminder: no SSH/server access from cloud sessions; deployments and server tests run from a configured computer (see docs/NEW-MACHINE.md)"
exit 0
