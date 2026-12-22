#!/usr/bin/env bash
# Run the CI test suite on the Hostinger host over SSH instead of GitHub Actions
# (since 2026-12-04, to save Actions minutes). Same steps and blocking rules as
# .github/workflows/test.yml: PHP lint, PHPUnit field (blocking), PHPUnit legacy
# (allow-listed, never blocking), Jest (blocking). About 5 minutes of testing; runs
# wait their turn in a first-come, first-served queue on the host.
#
#   bash scripts/server-test.sh [<commit-ish>] [--no-status] [--full]
#   bash scripts/server-test.sh --queue | --watch | --json | --web [--no-open]
#
# Tests the committed tree of <commit-ish> (default HEAD), never uncommitted edits.
# When the commit is on GitHub, the result is posted as its commit status
# « server-tests », shown on pull requests like a check.
# Exit code: 0 = pass (or skipped: only documentation that no test reads changed;
# --full runs anyway), 3 = not run because a newer commit of the same branch is queued,
# 4 = not started (another process has held this commit's lock on the host for a minute;
# the message names it), 255 = connection lost (rerun: it collects a run that goes on on
# the host, or uploads again), other = fail.
# The run lives on the host: rerunning for the same commit follows the queued or
# running test, or reuses a pass from the last 24 hours, instead of queuing again.
# --queue shows the host's queue: the run being tested and its step, the runs waiting
# in order, and the results of the last 24 hours. --watch refreshes it every 15 s;
# --json prints the same data as JSON, for tools such as the queue monitor app;
# --web opens that page (scripts/lib/queue-monitor.html) live in the browser;
# --no-open only serves it, for the Queue monitor app.
# Policy: docs/DEVELOPMENT-WORKFLOW.md « Tests ».
set -euo pipefail

ref=HEAD
post=1
full=0
view=
open=1
for arg in "$@"; do
  case $arg in
    --no-status) post=0 ;;
    --full) full=1 ;;
    --queue) view=${view:-queue} ;;
    --watch) view=watch ;;
    --json) view=json ;;
    --web) view=web ;;
    --no-open) open=0 ;;
    -h|--help) sed -n '2,26p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) ref=$arg ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"
. scripts/lib/server-env.sh

# On the host: the run being tested, the runs waiting in order, runs of older copies of
# this script (one shared lock, no queue files), then the runs of the last 24 hours, as
# text or (format json) as JSON for tools.
remote_queue() {
  set -uo pipefail
  local format=$1 runs=$HOME/.{{PROJECT_SLUG}}-server-tests/runs queue=$HOME/.{{PROJECT_SLUG}}-server-tests/queue
  local now t b s log q r older seen n=0 st joined started step waited behind waits k
  now=$(date +%s)
  ago() { [ "$1" -lt 3600 ] && echo "$(( $1 / 60 )) min ago" || echo "$(( $1 / 3600 )) h ago"; }
  # One tab-separated line per run, "-" for an empty field. Queue: state, branch, commit,
  # joined the queue, tests started, step, minutes waited, waits behind an older copy.
  q=$(for t in $(ls "$queue" 2>/dev/null); do
    kill -0 "${t##*-}" 2>/dev/null && read -r b s < "$queue/$t" || continue
    log=$runs/$s.log
    if grep -q '^Started after' "$log" 2>/dev/null; then
      step=$(grep '^== ' "$log" | tail -n 1 | sed 's/^== //; s/ (.*//')
      printf 'testing\t%s\t%s\t%s\t%s\t%s\t%s\t0\n' "$b" "$s" "${t:0:10}" \
        "$(cat "$runs/$s.started" 2>/dev/null || echo -)" "${step:--}" \
        "$(grep -o '^Started after [0-9]*' "$log" | grep -o '[0-9]*$')"
    else
      printf 'waiting\t%s\t%s\t%s\t-\t-\t%s\t%s\n' "$b" "$s" "${t:0:10}" "$(( (now - ${t:0:10}) / 60 ))" \
        "$(grep -q '^Waiting for a run of an older' "$log" 2>/dev/null && echo 1 || echo 0)"
    fi
  done)
  seen=" $(printf '%s\n' "$q" | cut -f3 | cut -c1-7 | tr '\n' ' ')"
  for s in $(for t in /proc/[0-9]*; do readlink "$t/cwd" 2>/dev/null; done \
      | sed -n 's#^/tmp/{{PROJECT_SLUG}}-tests-\([0-9a-f]*\)-[0-9]*$#\1#p' | sort -u); do
    case "$seen" in *" ${s:0:7} "*) ;; *) q="$q${q:+$'\n'}older"$'\t-\t'"$s"$'\t-\t-\t-\t-\t0' ;; esac
  done
  older=$(pgrep -c -f '^flock -w 1800 9' || true)
  # Finished runs, newest first: end, exit code (none: stopped), branch, commit, uploaded,
  # minutes waited, summary.
  r=$(cd "$runs" 2>/dev/null && for t in *.job; do
    [ -e "$t" ] || continue
    s=${t%.job}
    if [ -f "$s.rc" ]; then k=$(cat "$s.rc"); log=$(stat -c %Y "$s.rc")
    elif [ -f "$s.pid" ] && kill -0 "$(cat "$s.pid")" 2>/dev/null; then continue
    else k=none; log=$(stat -c %Y "$s.log" 2>/dev/null || stat -c %Y "$t")
    fi
    waited=$(grep -o '^Started after [0-9]*' "$s.log" 2>/dev/null | grep -o '[0-9]*$' || true)
    step=$(grep '^SUMMARY ' "$s.log" 2>/dev/null | tail -n 1 | cut -d' ' -f2-)
    printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$log" "$k" "$(tail -n 1 "$t" | awk '{print $4}')" "$s" \
      "$(stat -c %Y "$t")" "${waited:--}" "${step:--}"
  done | sort -rn)

  if [ "$format" = json ]; then
    { [ -z "$q" ] || printf '%s\n' "$q" | sed 's/^/q\t/'; [ -z "$r" ] || printf '%s\n' "$r" | sed 's/^/r\t/'; } \
      | awk -F'\t' -v now="$now" -v older="${older:-0}" '
        function s(v) { if (v == "-") return "null"; gsub(/\\/, "\\\\", v); gsub(/"/, "\\\"", v); return "\"" v "\"" }
        function n(v) { return v ~ /^[0-9]+$/ ? v : "null" }
        $1 == "q" { qs = qs (qs ? "," : "") sprintf("{\"state\":%s,\"branch\":%s,\"sha\":%s,\"joined\":%s,\"started\":%s,\"step\":%s,\"waited\":%s,\"behindOlder\":%s}", s($2), s($3), s($4), n($5), n($6), s($7), n($8), $9 == 1 ? "true" : "false") }
        $1 == "r" { res = $3 == "0" ? "passed" : $3 == "3" ? "not run" : $3 == "none" ? "stopped" : "failed"
          rs = rs (rs ? "," : "") sprintf("{\"end\":%s,\"result\":\"%s\",\"code\":%s,\"branch\":%s,\"sha\":%s,\"uploaded\":%s,\"waited\":%s,\"summary\":%s}", n($2), res, n($3), s($4), s($5), n($6), n($7), s($8)) }
        END { printf "{\"now\":%d,\"olderWaiting\":%d,\"queue\":[%s],\"runs\":[%s]}\n", now, older, qs, rs }'
    return 0
  fi

  while IFS=$'\t' read -r st b s joined started step waited behind; do
    case $st in
      testing) printf '  testing   %-40.40s  %.8s  %s%s, waited %s min\n' "$b" "$s" "$step" \
        "$([ "$started" = - ] || echo " for $(( (now - started) / 60 )) min")" "$waited" ;;
      waiting) n=$(( n + 1 )); printf '  %-2s next   %-40.40s  %.8s  waiting %s min%s\n' "$n" "$b" "$s" "$waited" \
        "$([ "$behind" = 1 ] && echo ', behind an older copy')" ;;
      older) printf '  testing   %-40.40s  %.8s  older copy of this script\n' '(branch unknown)' "$s" ;;
    esac
  done <<< "$q"
  [ "${older:-0}" = 0 ] || echo "  + $older run(s) of an older copy of this script waiting (their branch has not taken the new script yet)"
  [ -n "$q" ] || [ "${older:-0}" != 0 ] || echo "  Nothing is testing or waiting."
  echo
  [ -n "$r" ] || { echo "No finished run in the last 24 hours."; return 0; }
  waits=$(printf '%s\n' "$r" | cut -f6 | grep -E '^[0-9]+$' | sort -n)
  k=$(printf '%s\n' "$waits" | grep -c . || true)
  printf 'Last 24 hours: %s runs, %s passed, %s failed, %s not run (a newer commit was queued)\n' \
    "$(printf '%s\n' "$r" | wc -l)" "$(printf '%s\n' "$r" | cut -f2 | grep -cx 0)" \
    "$(printf '%s\n' "$r" | cut -f2 | grep -cvx -e 0 -e 3)" "$(printf '%s\n' "$r" | cut -f2 | grep -cx 3)"
  [ "$k" = 0 ] || echo "Wait in the queue: median $(printf '%s\n' "$waits" | sed -n "$(( (k + 1) / 2 ))p") min, longest $(printf '%s\n' "$waits" | tail -n 1) min"
  echo
  printf '%s\n' "$r" | head -n 12 | while IFS=$'\t' read -r log k b s t waited step; do
    case $k in
      0) k=passed step= ;;
      3) k='not run' step='a newer commit was queued' ;;
      none) k=stopped step='ended without a result' ;;
      *) k=FAILED ;;
    esac
    printf '  %-10s  %-7s  %-40.40s  %.8s  %3s min (waited %s)  %s\n' "$(ago $(( now - log )))" "$k" "$b" "$s" \
      "$(( (log - t + 59) / 60 ))" "$waited" "$step"
  done
}
if [ -n "$view" ]; then
  queue() { { declare -f remote_queue; printf 'remote_queue %q\n' "$1"; } | server_ssh "bash -s"; }
  [ "$view" != json ] || { queue json; exit; }
  # --web: this computer serves the visual page on 127.0.0.1 and rewrites its queue.json
  # every 15 s, until Ctrl-C. The page comes from this checkout when the script runs from
  # it, else (tq, the Queue monitor app) from develop, then main.
  if [ "$view" = web ]; then
    command -v python3 > /dev/null || { echo "--web needs python3." >&2; exit 2; }
    page=scripts/lib/queue-monitor.html
    web=$(mktemp -d)
    trap 'kill $(jobs -p) 2> /dev/null; rm -rf "${web:?}"' EXIT
    if [ "$0" -ef scripts/server-test.sh ] && [ -f "$page" ]; then cp "$page" "$web/index.html"
    else git show "origin/develop:$page" > "$web/index.html" 2> /dev/null || git show "origin/main:$page" > "$web/index.html" \
      || { echo "No $page in this checkout or on develop or main." >&2; exit 2; }
    fi
    ( while :; do queue json > "$web/queue.tmp" 2> /dev/null && mv -f "$web/queue.tmp" "$web/queue.json"; sleep 15; done ) &
    for port in 8765 8766 8767 8768 8769; do
      ( cd "$web" && exec python3 -m http.server "$port" --bind 127.0.0.1 > /dev/null 2>&1 ) &
      sleep 1
      if kill -0 $! 2> /dev/null; then url="http://127.0.0.1:$port/"; break; fi
    done
    [ -n "${url:-}" ] || { echo "Could not start the local web server (ports 8765-8769 busy?)." >&2; exit 1; }
    echo "Test queue live at $url (refreshes every 15 s; Ctrl-C to stop)."
    [ "$open" = 0 ] || open "$url" 2> /dev/null || xdg-open "$url" > /dev/null 2>&1 || true
    wait
    exit 0
  fi
  show() {
    printf 'Server-test queue on the Hostinger host, %s\n\n' "$(date '+%H:%M:%S')"
    queue text 2>&1 || echo "(could not reach the host)"
  }
  [ "$view" = watch ] || { show; exit 0; }
  while :; do
    out=$(show)
    printf '\033[H\033[2J%s\n\n(refreshes every 15 s; Ctrl-C to stop)\n' "$out"
    sleep 15
  done
fi

: "${server_ssh_command:?scripts/lib/server-env.sh here is older than this script: run it from inside an up-to-date checkout, with the commit as its argument}"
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
    -f description="${2:0:140}" > /dev/null 2>&1 \
    || { echo "Note: GitHub status not posted (commit not pushed, or gh unavailable)."; post=0; }
}

# The branch whose newer commits supersede this one in the queue ("-" when unknown).
branch=$(git rev-parse --symbolic-full-name "$ref" 2>/dev/null || true)
case $branch in
  refs/heads/*|refs/remotes/origin/*) ;;
  *) branch=$(git for-each-ref --points-at "$sha" --format='%(refname)' refs/heads refs/remotes/origin \
       | grep -v '/HEAD$' | head -n 1 || true) ;;
esac
branch=${branch#refs/heads/}
branch=${branch#refs/remotes/origin/}
branch=${branch:--}

# Skip when every changed file is documentation that no test reads (compared with
# develop or main, whichever the commit is closer to).
docs_only() {
  local base files f best='' fewest=
  git fetch -q origin develop main 2> /dev/null || true
  for base in origin/develop origin/main; do
    git rev-parse -q --verify "$base" > /dev/null || continue
    files=$(git diff --name-only "$base...$sha" | wc -l)
    if [ -z "$fewest" ] || [ "$files" -lt "$fewest" ]; then fewest=$files; best=$base; fi
  done
  [ -n "$best" ] && [ "$fewest" -gt 0 ] || return 1
  while IFS= read -r f; do
    case $f in
      *.md|docs/*|design-system/*|.agents/*|.claude/*|.github/ISSUE_TEMPLATE/*) ;;
      *) return 1 ;;
    esac
    ! git grep -q -F -e "$f" -e "${f##*/}" "$sha" -- tests || return 1
  done <<< "$(git diff --name-only "$best...$sha")"
  skip_base=$best
}
if [ "$full" = 0 ] && docs_only; then
  echo "SKIPPED $short: only documentation that no test reads changed since $skip_base (--full to run)."
  status success "Skipped: only documentation that no test reads changed"
  exit 0
fi

# On the host: the queued test run, started detached so that it survives a lost
# connection. Its pid, log and exit code live in ~/.{{PROJECT_SLUG}}-server-tests/runs/<sha>.*
remote_tests() {
  set -uo pipefail
  local dir=$1 sha=$2 branch=$3 place=${4:-} rc=0 lint field legacy jest allowed node_major out total
  local php="php -d disable_functions= -d memory_limit=1G"
  local runs=$HOME/.{{PROJECT_SLUG}}-server-tests/runs queue=$HOME/.{{PROJECT_SLUG}}-server-tests/queue
  local mine ticket t ahead last= newer since born
  born=$(date +%s)
  echo $$ > "$runs/$sha.pid"
  # A ticket is <time it joined the queue>-<pid>; a handed-over run keeps its time.
  mine="${place:-$(date +%s%N)}-$$"
  ticket="$queue/$mine"
  [ -e "$ticket" ] || printf '%s %s\n' "$branch" "$sha" > "$ticket"
  since=${mine:0:10}
  # The exit code is recorded only by finish: a killed run leaves none (a failure), never
  # the status of whatever command it was running.
  finish() { echo "$1" > "$runs/$sha.rc"; exit "$1"; }
  trap "rm -f '$ticket' '$runs/$sha.pid'; cd /; rm -rf '$dir'" EXIT
  # The host kills any process after 60 minutes. After 40 minutes of waiting, the run
  # hands its place in the queue (same ticket time) and its folder to a fresh copy.
  renew() {
    [ $(( $(date +%s) - born )) -ge 2400 ] || return 0
    trap - EXIT
    setsid nohup bash "$runs/$sha.job" "${mine%-*}" >> "$runs/$sha.log" 2>&1 < /dev/null 8>&- 9>&- &
    mv -f "$ticket" "$queue/${mine%-*}-$!" 2>/dev/null
    echo $! > "$runs/$sha.pid"
    exit 0
  }
  find /tmp -maxdepth 1 -name '{{PROJECT_SLUG}}-tests-*' -mmin +240 -exec rm -rf {} + 2>/dev/null

  # A newer ticket of the same branch makes this run pointless.
  superseded() {
    [ "$branch" != - ] || return 0
    newer=$(cd "$queue" && for t in *; do
      [[ $t > $mine ]] && read -r b s 2>/dev/null < "$t" && [ "$b" = "$branch" ] && echo "$s"
    done | tail -n 1)
    [ -z "$newer" ] || { echo "SUPERSEDED: ${newer:0:8} of $branch is queued after this commit; its result is the one that counts."; finish 3; }
  }
  # First come, first served. Tickets of runs whose process is gone are removed.
  while :; do
    for t in "$queue"/*; do [ -e "$t" ] && ! kill -0 "${t##*-}" 2>/dev/null && rm -f "$t"; done
    superseded
    renew
    ahead=$(ls "$queue" | awk -v m="$mine" '$0 < m' | wc -l)
    [ "$ahead" = 0 ] && break
    [ "$ahead" = "$last" ] || echo "Queued: $ahead run(s) ahead ..."
    last=$ahead
    if [ $(( $(date +%s) - since )) -gt 10800 ]; then echo "Gave up after 3 hours in the queue."; finish 75; fi
    sleep 5
  done
  # Runs of the previous version of this script queue on this lock only.
  exec 9>"$HOME/.{{PROJECT_SLUG}}-server-tests.lock"
  if ! flock -n 9; then
    echo "Waiting for a run of an older copy of this script ..."
    until flock -w 30 9; do renew; done
    superseded
  fi
  echo "Started after $(( ($(date +%s) - since + 59) / 60 )) min in the queue."
  date +%s > "$runs/$sha.started"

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
  composer install --no-interaction --prefer-dist --no-progress -q || { echo "composer install failed"; finish 1; }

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
  finish "$rc"
}

# On the host: NEW (nothing to reuse; EMPTY when the host's repository has no commit
# yet), ATTACH (a run of this commit is queued or running), DONE (it passed in the last
# 24 hours) or, with mode start, STARTED after exporting the pushed commit and starting
# the run. LOCKED <holders> when another process has held this commit's lock for a minute.
remote_launch() {
  set -euo pipefail
  local mode=$1 sha=$2 branch=$3 dir=$4 runs=$HOME/.{{PROJECT_SLUG}}-server-tests/runs pid i holders
  local repo=$HOME/.{{PROJECT_SLUG}}-server-tests/repo.git
  mkdir -p "$runs" "$HOME/.{{PROJECT_SLUG}}-server-tests/queue"
  find "$runs" -type f -mmin +1440 -delete 2>/dev/null || true
  # Created aside, then renamed: two sessions never initialise the same folder.
  if [ ! -d "$repo" ]; then
    i=$(mktemp -d "$repo.XXXXXX")
    git init -q --bare "$i"
    mv -T "$i" "$repo" 2>/dev/null || rm -rf "$i"
  fi
  exec 8>"$runs/$sha.lock"
  # Older copies of this script hold the lock while uploading: wait a minute at most.
  if ! flock -w 60 8; then
    exec 8>&-
    holders=$(for i in /proc/[0-9]*/fd/*; do
      if [ "$(readlink "$i" 2>/dev/null)" = "$runs/$sha.lock" ]; then i=${i#/proc/}; echo "${i%%/*}"; fi
    done | sort -un | paste -sd , -)
    [ -z "$holders" ] || holders=$(ps -o pid=,etimes=,comm= -p "$holders" \
      | awk '{ printf "%s%s (pid %s, %d min)", (NR > 1 ? ", " : ""), $3, $1, $2 / 60 }' || true)
    echo "LOCKED ${holders:-unknown process}"; return 0
  fi
  pid=$(cat "$runs/$sha.pid" 2>/dev/null || true)
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then echo ATTACH; return 0; fi
  if [ "$(cat "$runs/$sha.rc" 2>/dev/null || true)" = 0 ]; then echo DONE; return 0; fi
  if [ "$mode" = check ]; then
    [ -n "$(git -C "$repo" for-each-ref --count=1)" ] && echo NEW || echo EMPTY
    return 0
  fi
  mkdir -p "$dir"
  git -C "$repo" archive "$sha" | timeout 600 tar -xf - -C "$dir" \
    || { rm -rf "$dir"; echo "Could not export the commit on the host." >&2; return 1; }
  # The newest 200 uploads keep their ref: what the next pushes are compared with. Git
  # removes the objects of older ones by itself, two weeks later at the earliest.
  git -C "$repo" for-each-ref --sort=-refname --format='delete %(refname)' refs/runs | tail -n +201 \
    | git -C "$repo" update-ref --stdin 2>/dev/null || true
  rm -f "$runs/$sha.rc" "$runs/$sha.started"
  [ ! -f "$runs/$sha.log" ] || mv -f "$runs/$sha.log" "$runs/$sha.previous.log"
  { declare -f remote_tests; printf 'remote_tests %q %q %q "${1:-}"\n' "$dir" "$sha" "$branch"; } > "$runs/$sha.job"
  setsid nohup bash "$runs/$sha.job" > "$runs/$sha.log" 2>&1 < /dev/null 8>&- &
  for i in $(seq 1 50); do [ -s "$runs/$sha.pid" ] && break; sleep 0.2; done
  echo STARTED
}

# On the host: the run's log from line $2, followed while the run lives; once its
# process is gone, the rest of the log and its exit code. When tail stops before the
# run ends (on the host it did after an hour), it returns without a code and the
# caller reconnects from the next line.
remote_follow() {
  local sha=$1 from=$2 runs=$HOME/.{{PROJECT_SLUG}}-server-tests/runs pid
  pid=$(cat "$runs/$sha.pid" 2>/dev/null || true)
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    tail -n "+$from" -f --pid="$pid" "$runs/$sha.log" 2>/dev/null
    return 0
  fi
  tail -n "+$from" "$runs/$sha.log" 2>/dev/null
  echo "__RC $(cat "$runs/$sha.rc" 2>/dev/null || echo none)"
}

launch() {
  { declare -f remote_tests remote_launch; printf 'remote_launch %q %q %q %q\n' "$1" "$sha" "$branch" "$dir"; } \
    | server_ssh "bash -s"
}

# After an interrupted upload or start: the commit's status stops saying it is queued,
# unless another session has a run or a pass of the same commit on the host.
not_run() {
  case $(launch check 2>/dev/null || true) in
    NEW|EMPTY) status error "Not run: the upload was interrupted, run scripts/server-test.sh again" ;;
  esac
}

start=$(date +%s)
dir="/tmp/{{PROJECT_SLUG}}-tests-$short-$$"
state=$(launch check)
if [ "$state" = NEW ] || [ "$state" = EMPTY ]; then
  status pending "Queued on the Hostinger host"
  echo "Uploading $short ($branch) ..."
  # A Git push to the host's own repository: only the objects it lacks travel, and line
  # endings stay as committed (also from Git for Windows). Each upload has its own ref, so
  # sessions never compete for one. The first push into an empty repository sends the whole
  # history: the others wait for it instead of sending it too. The time limits end a push
  # whose connection died, which the host can take an hour to notice.
  receive="timeout 1200 git-receive-pack"
  SECONDS=0
  [ "$state" = NEW ] || receive="flock -o -w 2400 ~/.{{PROJECT_SLUG}}-server-tests/repo.lock timeout 2400 git-receive-pack"
  GIT_SSH_COMMAND=$server_ssh_command git push -q --no-verify --receive-pack="$receive" \
    "ssh://$SERVER_USER@$SERVER_HOST:$SERVER_PORT/~/.{{PROJECT_SLUG}}-server-tests/repo.git" \
    "$sha:refs/runs/$start-$short-$$" || {
    not_run; echo "NOT RUN $short: the upload was interrupted. Rerun to try again." >&2; exit 255; }
  echo "Uploaded in $SECONDS s."
  state=$(launch start) || {
    rc=$?; not_run
    echo "NOT RUN $short: the start was interrupted (exit $rc). Rerun to try again: a run that did start is followed, not repeated." >&2; exit "$rc"; }
fi
case $state in
  STARTED) ;;
  ATTACH) echo "A run of $short is already queued or running on the host: following it."; status pending "Queued on the Hostinger host" ;;
  DONE) echo "$short already passed on the host in the last 24 hours: reusing that result." ;;
  LOCKED*)
    echo "Not started: the host's lock for $short has been held for over a minute by ${state#LOCKED }." >&2
    echo "This is usually a stalled upload by an older copy of this script, which the host ends within the hour; rerun later." >&2
    exit 4 ;;
  *) echo "Could not start the run on the host (got: ${state:-nothing})." >&2; exit 1 ;;
esac

# Follow the log; on a lost connection, reconnect and continue where it stopped.
log=$(mktemp)
trap 'rm -f "$log"' EXIT
rc=
lost=0
while [ "$lost" -lt 30 ]; do
  shown=$(grep -vc '^__RC ' "$log" || true)
  set +e
  { declare -f remote_follow; printf 'remote_follow %q %q\n' "$sha" "$(( shown + 1 ))"; } \
    | server_ssh "bash -s" 2>/dev/null | tee -a "$log" | grep --line-buffered -v '^__RC '
  link=${PIPESTATUS[1]}
  set -e
  rc=$(grep '^__RC ' "$log" | tail -n 1 | cut -d' ' -f2 || true)
  [ -n "$rc" ] && break
  # The host ended the follow while the run goes on: pick it up again.
  if [ "$link" = 0 ]; then sleep 2; continue; fi
  lost=$(( lost + 1 ))
  echo "(connection lost; reconnecting ...)"
  sleep 10
done
summary=$(grep '^SUMMARY ' "$log" | tail -n 1 | cut -d' ' -f2- || true)
minutes=$(( ($(date +%s) - start + 59) / 60 ))
case $rc in
  0)
    status success "$summary $([ "$state" = DONE ] && echo '(earlier run)' || echo "($minutes min)")"
    echo "PASS $short in $minutes min" ;;
  3)
    status error "Not run: a newer commit of $branch is queued"
    echo "NOT RUN $short: superseded by a newer commit of $branch"
    exit 3 ;;
  '')
    echo "Lost the connection; the run goes on on the host. Rerun this script for $short to collect it." >&2
    exit 255 ;;
  none)
    status failure "The run ended without a result ($minutes min)"
    echo "FAIL $short: the run ended without a result" >&2
    exit 1 ;;
  *)
    status failure "${summary:-run did not finish (exit $rc)} ($minutes min)"
    echo "FAIL $short (exit $rc) in $minutes min"
    exit "$rc" ;;
esac
