# Sourced by scripts/deploy.sh and scripts/server-test.sh: SSH access to the Hostinger host.
# Values come from the environment, else from CREDENTIALS.local in this checkout or in the
# repository's primary checkout. Login is by SSH key only; no password is read or sent.
# See docs/NEW-MACHINE.md for the key setup.

server_checkout=$(git rev-parse --show-toplevel)
server_primary=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)

cred() {
  local key=$1 value=${!1:-} file
  if [ -z "$value" ]; then
    for file in "$server_checkout/CREDENTIALS.local" "$server_primary/CREDENTIALS.local"; do
      [ -f "$file" ] || continue
      value=$(grep -m1 "^$key=" "$file" | cut -d= -f2- | tr -d '\r') || true
      [ -n "$value" ] && break
    done
  fi
  [ -n "$value" ] || { echo "Missing $key (environment or CREDENTIALS.local)." >&2; exit 2; }
  printf '%s' "$value"
}

SERVER_HOST=$(cred SSH_HOST)
SERVER_USER=$(cred SSH_USER)
SERVER_PORT=$(cred SSH_PORT)

server_ssh_command="ssh -o BatchMode=yes -o RemoteCommand=none -o RequestTTY=no -o ConnectTimeout=20 \
-o ServerAliveInterval=30 -o StrictHostKeyChecking=accept-new"

server_ssh() {
  $server_ssh_command -p "$SERVER_PORT" "$SERVER_USER@$SERVER_HOST" "$@"
}

# server_push <sha> [<receive-pack command>]: a Git push to the host's own bare repository,
# which server-test.sh creates and prunes. Only the objects it lacks travel, and line endings
# stay as committed (also from Git for Windows). Each upload has its own ref, so sessions
# never compete for one. The time limit ends a push whose connection died, which the host
# can take an hour to notice. No GitHub token is sent.
server_push() {
  GIT_SSH_COMMAND=$server_ssh_command git push -q --no-verify \
    --receive-pack="${2:-timeout 1200 git-receive-pack}" \
    "ssh://$SERVER_USER@$SERVER_HOST:$SERVER_PORT/~/.{{PROJECT_SLUG}}-server-tests/repo.git" \
    "$1:refs/runs/$(date +%s)-$(git rev-parse --short "$1")-$$"
}
