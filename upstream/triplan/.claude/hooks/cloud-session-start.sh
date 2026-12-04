#!/usr/bin/env bash
# SessionStart hook for Claude Code cloud sessions (claude.ai/code, the mobile
# Code tab). It installs the test dependencies from the lockfiles and reports
# where the shared-context repository is, so a session started from a phone can
# run the Jest and PHPUnit suites without manual setup.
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
        if npm ci --no-audit --no-fund --loglevel=error >/tmp/triplan-npm-ci.log 2>&1; then
            notes+=("npm ci: ok")
        else
            notes+=("npm ci FAILED (see /tmp/triplan-npm-ci.log)")
        fi
    else
        notes+=("node_modules: already current")
    fi
fi

# PHP dependencies (PHPUnit and runtime libraries). The PHP suite uses
# WordPress/ACF stubs, so no database is needed.
if [ -f composer.lock ] && command -v composer >/dev/null 2>&1; then
    if [ ! -d vendor ] || [ composer.lock -nt vendor ]; then
        if composer install --no-interaction --no-progress --prefer-dist >/tmp/triplan-composer.log 2>&1; then
            notes+=("composer install: ok")
        else
            notes+=("composer install FAILED (see /tmp/triplan-composer.log)")
        fi
    else
        notes+=("vendor: already current")
    fi
fi

# Shared context: a separate repository that must be attached to the cloud
# session. Its clone location is not fixed, so look in the likely places.
shared=""
for candidate in \
    "$project_dir/../triplan-shared-context" \
    "$project_dir/../../triplan-shared-context" \
    "$HOME/triplan-shared-context"; do
    if [ -f "$candidate/README.md" ]; then
        shared="$(cd "$candidate" && pwd)"
        break
    fi
done
if [ -z "$shared" ]; then
    found="$(find / -maxdepth 4 -type d -name triplan-shared-context -not -path '*/node_modules/*' 2>/dev/null | head -n 1)"
    if [ -n "$found" ] && [ -f "$found/README.md" ]; then
        shared="$found"
    fi
fi
if [ -n "$shared" ]; then
    notes+=("shared context: $shared")
else
    notes+=("shared context NOT FOUND: attach milnoir/triplan-shared-context to the session before contract-dependent work")
fi

echo "Triplan cloud session setup:"
for note in "${notes[@]}"; do
    echo "- $note"
done
echo "- reminder: no SSH/server access from cloud sessions; pushes to develop deploy staging (see docs/NEW-MACHINE.md)"
exit 0
