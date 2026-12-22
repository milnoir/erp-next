#!/usr/bin/env bash
# Deploy the plugin over SSH (replaces the GitHub Actions deployments since 2026-12-04).
#
#   bash scripts/deploy.sh staging|production              deploy the GitHub tip of develop|main
#   bash scripts/deploy.sh staging|production --dry-run    list the files that would change
#   bash scripts/deploy.sh staging|production --status     deployed revision vs GitHub tip
#   bash scripts/deploy.sh staging|production --rollback <commit>
#        deploy another commit of that branch on purpose (production rollback: human only)
#
# Only commits already on GitHub are deployed, never local files: staging = origin/develop,
# production = origin/main. The commit travels as a Git push to the host's own repository
# (server_push), so only what the host lacks is sent. Both environments receive the same
# path list, exported from it, plus Composer's production vendor/, built on the server.
# rsync --checksum copies changed files only; the only deletions are files Git deleted
# between the deployed and the new revision (server uploads and config/secrets.php stay).
# A lock serializes each environment, and a newer deployed revision is never replaced
# without --rollback.
# Policy: docs/DEVELOPMENT-WORKFLOW.md « Deployment ».
set -euo pipefail

DEPLOY_PATHS="assets includes {{PLUGIN_MAIN_FILE}} composer.json composer.lock .htaccess"

usage() { sed -n '4,8p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

env_name=${1:-}
[ $# -gt 0 ] && shift
case $env_name in
  staging)    branch=develop; wp_key=STAGING_WP_PATH; url_key=STAGING_URL ;;
  production) branch=main;    wp_key=PROD_WP_PATH;    url_key=PROD_URL ;;
  *) usage ;;
esac
mode=deploy
rollback=
while [ $# -gt 0 ]; do
  case $1 in
    --dry-run) mode=dry-run ;;
    --status) mode=status ;;
    --rollback) [ $# -ge 2 ] || usage; rollback=$2; shift ;;
    *) usage ;;
  esac
  shift
done

cd "$(git rev-parse --show-toplevel)"
. scripts/lib/server-env.sh
declare -F server_push > /dev/null || { echo "scripts/lib/server-env.sh here is older than this script: run it from inside an up-to-date checkout." >&2; exit 2; }
wp_path=$(cred "$wp_key")
site_url=$(cred "$url_key")
plugin_dir="$wp_path/wp-content/plugins/{{PLUGIN_DIR}}"

# Runs on the server, inside the release folder: exported here from the pushed commit, or
# already uploaded ($upload is "files").
remote_deploy() {
  set -euo pipefail
  local mode=$1 env=$2 sha=$3 expected=$4 release=$HOME/$5 plugin=$6 wp=$7 url=$8 who=$9
  local removed=${10} upload=${11} paths=${12} current changes code out f ok=1
  trap "rm -rf '$release'" EXIT
  find "$HOME/.{{PROJECT_SLUG}}-deploy" -mindepth 1 -maxdepth 1 -mmin +240 -exec rm -rf {} + 2>/dev/null || true
  if [ "$upload" = git ]; then
    rm -rf "$release"
    mkdir -p "$release"
    git -C "$HOME/.{{PROJECT_SLUG}}-server-tests/repo.git" archive "$sha" -- $paths | tar -xf - -C "$release" \
      || { echo "Could not export the commit on the host; nothing was deployed." >&2; exit 1; }
  fi
  cd "$release"
  echo "Composer install (production dependencies) ..."
  composer install --no-dev --optimize-autoloader --no-interaction --no-progress -q

  exec 9>"$HOME/.{{PROJECT_SLUG}}-deploy-$env.lock"
  flock -w 900 9 || { echo "Another $env deployment still holds the lock." >&2; exit 75; }
  current=$(head -n 1 "$plugin/.deployed-revision" 2>/dev/null || true)
  if [ "$current" != "$expected" ]; then
    echo "The $env revision changed during this run (${expected:-none} -> ${current:-none}). Rerun." >&2
    exit 75
  fi

  # Checksums decide what changes; directory-only lines are left out of the report.
  changes=$(mktemp)
  if [ "$mode" = dry-run ]; then
    rsync -rlc --no-perms --itemize-changes -n ./ "$plugin/" > "$changes"
    echo "Dry run: $(grep -vc '^\.d' "$changes") file(s) would change in $plugin"
    grep -v '^\.d' "$changes" | head -n 80 || true
    while IFS= read -r f; do [ -z "$f" ] || [ ! -e "$plugin/$f" ] || echo "*delete $f"; done <<< "$removed"
    rm -f "$changes"
    return 0
  fi
  rsync -rlc --no-perms --itemize-changes ./ "$plugin/" > "$changes"
  echo "Copied $(grep -vc '^\.d' "$changes") changed file(s):"
  grep -v '^\.d' "$changes" | head -n 40 || true
  rm -f "$changes"
  while IFS= read -r f; do
    [ -n "$f" ] && [ -e "$plugin/$f" ] || continue
    rm -f -- "$plugin/$f" && echo "*deleted $f"
  done <<< "$removed"
  printf '%s\n%s by %s\n' "$sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$who" > "$plugin/.deployed-revision"

  wp --path="$wp" litespeed-purge all > /dev/null 2>&1 && echo "LiteSpeed cache purged." \
    || echo "WARNING: LiteSpeed purge failed; purge it by hand."
  wp --path="$wp" cache flush > /dev/null 2>&1 || true

  if out=$(wp --path="$wp" eval 'echo "wp-loaded";' 2>&1) && [[ $out == *wp-loaded* ]]; then
    echo "Smoke: WordPress loads with the plugin."
  else
    echo "SMOKE FAILURE: WordPress did not load:"; printf '%s\n' "$out" | tail -n 15; ok=0
  fi
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$url/") || code=000
  if [ "$code" = 200 ]; then echo "Smoke: $url/ answers HTTP 200."; else echo "SMOKE FAILURE: $url/ answered HTTP $code."; ok=0; fi
  if [ "$ok" != 1 ]; then
    echo "Deployed $sha to $env, but the smoke check failed. Previous revision: ${expected:-unknown}." >&2
    exit 1
  fi
  echo "Deployed $sha to $env."
}

git fetch -q origin "$branch"
tip=$(git rev-parse "origin/$branch")
target=$tip
if [ -n "$rollback" ]; then
  target=$(git rev-parse --verify -q "$rollback^{commit}") || { echo "Unknown commit: $rollback" >&2; exit 2; }
  git merge-base --is-ancestor "$target" "origin/$branch" \
    || { echo "$rollback is not on origin/$branch." >&2; exit 2; }
fi

describe() { git log -1 --format='%h %cs %s' "$1" 2>/dev/null || echo "$1 (not in this clone)"; }
deployed=$(server_ssh "head -n 1 '$plugin_dir/.deployed-revision' 2>/dev/null || true")
echo "$env_name deployed : $([ -n "$deployed" ] && describe "$deployed" || echo 'unknown (no .deployed-revision yet)')"
echo "origin/$branch : $(describe "$tip")"

if [ "$mode" = status ]; then
  if [ "$deployed" = "$tip" ]; then
    echo "Up to date."
  elif [ -n "$deployed" ] && git merge-base --is-ancestor "$deployed" "$tip" 2>/dev/null; then
    echo "Behind by $(git rev-list --count "$deployed..$tip") commit(s): bash scripts/deploy.sh $env_name"
  else
    echo "The deployed revision is not an ancestor of origin/$branch (never deployed by this script, or rolled back)."
  fi
  exit 0
fi

if [ -z "$rollback" ] && [ -n "$deployed" ]; then
  if [ "$deployed" = "$target" ] && [ "$mode" = deploy ]; then
    echo "Already deployed; nothing to do."
    exit 0
  fi
  git merge-base --is-ancestor "$deployed" "$target" 2>/dev/null || {
    echo "Refusing: the deployed revision is not an ancestor of origin/$branch. Use --rollback <commit> on purpose." >&2
    exit 3
  }
fi

# Files Git deleted since the deployed revision (unknown on a first deployment).
removed=
if [ -n "$deployed" ] && git cat-file -e "$deployed^{commit}" 2> /dev/null; then
  removed=$(git diff --no-renames --name-only --diff-filter=D "$deployed" "$target" -- $DEPLOY_PATHS)
fi

short=$(git rev-parse --short "$target")
release=".{{PROJECT_SLUG}}-deploy/$env_name-$short-$$"
echo "Uploading $short ($mode) ..."
SECONDS=0
# A missing or empty repository refuses the push at once: a deployment never waits for the
# whole history. The runtime files are then sent themselves, about 40 MB.
if server_push "$target" '[ -n "$(git -C ~/.{{PROJECT_SLUG}}-server-tests/repo.git for-each-ref --count=1)" ] && timeout 1200 git-receive-pack'; then
  upload=git
else
  upload=files
  echo "The host's repository did not take the commit: sending all the runtime files instead ..."
  # autocrlf off: Git for Windows would otherwise add CRs to the archived files.
  git -c core.autocrlf=false archive --format=tar.gz "$target" -- $DEPLOY_PATHS \
    | server_ssh "rm -rf ~/'$release' && mkdir -p ~/'$release' && tar -xzf - -C ~/'$release'"
fi
echo "Uploaded in $SECONDS s."
who="$(git config user.name || echo unknown) on $(hostname)"
{
  declare -f remote_deploy
  printf 'remote_deploy %q %q %q %q %q %q %q %q %q %q %q %q\n' "$mode" "$env_name" "$target" \
    "$deployed" "$release" "$plugin_dir" "$wp_path" "$site_url" "$who" "$removed" "$upload" "$DEPLOY_PATHS"
} | server_ssh "bash -s"
