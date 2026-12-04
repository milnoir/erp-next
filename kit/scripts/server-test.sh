#!/usr/bin/env bash
# Run the CI test suite on the Hostinger host over SSH instead of GitHub Actions
# (since 2026-12-04, to save Actions minutes). Same steps and blocking rules as
# .github/workflows/test.yml: PHP lint, PHPUnit field (blocking), PHPUnit legacy
# (allow-listed, never blocking), Jest (blocking). About 5 minutes; runs queue.
#
#   bash scripts/server-test.sh [<commit-ish>] [--no-status]
#
# Tests the committed tree of <commit-ish> (default HEAD), never uncommitted edits.
# When the commit is on GitHub, the result is posted as its commit status
# « server-tests », shown on pull requests like a check. Exit code 0 = pass.
# Policy: docs/DEVELOPMENT-WORKFLOW.md « Tests ».
set -euo pipefail

ref=HEAD
post=1
for arg in "$@"; do
  case $arg in
    --no-status) post=0 ;;
    -h|--help) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) ref=$arg ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"
. scripts/lib/server-env.sh
sha=$(git rev-parse --verify -q "$ref^{commit}") || { echo "Unknown commit: $ref" >&2; exit 2; }
short=$(git rev-parse --short "$sha")
if [ "$ref" = HEAD ] && [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Note: uncommitted changes are not tested; only commit $short is."
fi

repo=$(git remote get-url origin | sed -E 's#\.git$##; s#^.*github\.com[:/]##')
gh=${GH:-gh}
status() {
  [ "$post" = 1 ] || return 0
  "$gh" api "repos/$repo/statuses/$sha" -f state="$1" -f context=server-tests \
    -f description="$2" > /dev/null 2>&1 \
    || { echo "Note: GitHub status not posted (commit not pushed, or gh unavailable)."; post=0; }
}

# Runs on the server, inside the uploaded tree.
remote_tests() {
  set -uo pipefail
  local dir=$1 rc=0 lint field legacy jest allowed node_major out total
  local php="php -d disable_functions= -d memory_limit=1G"
  trap "cd /; rm -rf '$dir'" EXIT
  find /tmp -maxdepth 1 -name '{{PROJECT_SLUG}}-tests-*' -mmin +240 -exec rm -rf {} + 2>/dev/null
  exec 9>"$HOME/.{{PROJECT_SLUG}}-server-tests.lock"
  if ! flock -n 9; then
    echo "Waiting for another test run to finish ..."
    flock -w 1800 9 || { echo "Gave up waiting for the test lock."; exit 75; }
  fi
  cd "$dir"
  # Single source: the allow-list and Node version of the GitHub workflow.
  allowed=$(grep -oE 'LEGACY_ALLOWED_FAILURES: *"[0-9]+"' .github/workflows/test.yml | grep -oE '[0-9]+' | head -n 1)
  node_major=$(grep -oE 'node-version: *"[0-9]+"' .github/workflows/test.yml | grep -oE '[0-9]+' | head -n 1)
  export PATH="/opt/alt/alt-nodejs${node_major:-18}/root/usr/bin:$PATH"

  # Before Composer and npm, so only tracked PHP files are linted.
  echo "== PHP lint (PHP $(php -r 'echo PHP_VERSION;'))"
  out=$(find . -name '*.php' -type f -print0 \
    | xargs -0 -n 1 -P 4 php -d error_reporting=-1 -d display_errors=1 -l 2>&1 \
    | grep -v '^No syntax errors detected' | grep -v '^$')
  if [ -n "$out" ]; then printf '%s\n' "$out"; lint="lint FAIL"; rc=1; else lint="lint ok"; fi

  echo "== Composer install"
  composer install --no-interaction --prefer-dist --no-progress -q || { echo "composer install failed"; exit 1; }

  # proc_open is disabled in the host's php.ini; PHPUnit needs it for isolated tests.
  echo "== PHPUnit field (blocking)"
  if $php vendor/bin/phpunit --testsuite field > field.txt 2>&1; then
    field="field ok"; tail -n 3 field.txt
  else
    field="field FAIL"; rc=1; sed -n '/^There w/,$p' field.txt | head -n 80; tail -n 3 field.txt
  fi

  echo "== PHPUnit legacy (allow-list ${allowed:-?}, non-blocking)"
  $php vendor/bin/phpunit --testsuite legacy > legacy.txt 2>&1
  if grep -qE '^(OK \(|Tests: )' legacy.txt; then
    total=$(( $(grep -oE 'Errors: [0-9]+' legacy.txt | tail -n 1 | grep -oE '[0-9]+' || echo 0) \
      + $(grep -oE 'Failures: [0-9]+' legacy.txt | tail -n 1 | grep -oE '[0-9]+' || echo 0) ))
    legacy="legacy $total/${allowed:-?}"
    if [ -n "$allowed" ] && [ "$total" -gt "$allowed" ]; then
      legacy="$legacy NEW REGRESSION"
      echo "WARNING: legacy failures ($total) exceed the allow-list ($allowed): a new legacy regression."
    fi
  else
    legacy="legacy CRASHED"; tail -n 15 legacy.txt
  fi
  echo "$legacy"

  echo "== Jest (Node $(node -v), in band: the host cannot spawn workers)"
  if ! npm ci --no-audit --no-fund --silent > npm.txt 2>&1; then
    tail -n 20 npm.txt; jest="jest FAIL (npm ci)"; rc=1
  elif node node_modules/jest/bin/jest.js --runInBand --silent > jest.txt 2>&1; then
    jest="jest ok"; grep -E '^(Test Suites|Tests):' jest.txt
  else
    jest="jest FAIL"; rc=1
    grep -E '^(Test Suites|Tests):' jest.txt
    grep -A 14 -E '^  ● ' jest.txt | grep -v '● Console' | head -n 80
  fi

  echo "SUMMARY $lint, $field, $legacy, $jest"
  exit "$rc"
}

status pending "Running on the Hostinger host"
start=$(date +%s)
dir="/tmp/{{PROJECT_SLUG}}-tests-$short-$$"
echo "Uploading $short ..."
# autocrlf off: Git for Windows would otherwise add CRs to the archived files.
git -c core.autocrlf=false archive --format=tar.gz "$sha" | server_ssh "mkdir -p '$dir' && tar -xzf - -C '$dir'"
log=$(mktemp)
set +e
{ declare -f remote_tests; printf 'remote_tests %q\n' "$dir"; } | server_ssh "bash -s" 2>&1 | tee "$log"
rc=${PIPESTATUS[1]}
set -e
summary=$(grep '^SUMMARY ' "$log" | tail -n 1 | cut -d' ' -f2-)
rm -f "$log"
minutes=$(( ($(date +%s) - start + 59) / 60 ))
if [ "$rc" = 0 ]; then
  status success "$summary ($minutes min)"
  echo "PASS $short in $minutes min"
else
  status failure "${summary:-run did not finish (exit $rc)} ($minutes min)"
  echo "FAIL $short (exit $rc) in $minutes min"
fi
exit "$rc"
