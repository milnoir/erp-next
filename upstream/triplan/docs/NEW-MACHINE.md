# Working from another computer

Everything an agent needs to follow the project rules travels through Git: `AGENTS.md`,
`CLAUDE.md`, the skills in `.agents/skills/` and their Claude Code entry points in
`.claude/skills/`, project settings in `.claude/settings.json` and these docs. Accounts,
credentials, keys, tools and agent memory do not; set them up once per computer.

## 1. Clone the repositories in the expected layout

`CLAUDE.md` and AGENTS read the shared context at `../../triplan-shared-context/` from the
CRM checkout, so keep the nested layout (see the shared `06-workspace-map.md`):

```text
Triplan_workspace/
  triplan-shared-context/   git clone https://github.com/milnoir/triplan-shared-context.git
  Triplan-CRM/              plain folder, not a Git checkout
    Triplan-CRM/            git clone https://github.com/milnoir/triplan-crm.git
  triplan_mobile/           only for mobile app work; check its own instructions
```

## 2. Install tools

| Tool | Needed for |
|---|---|
| Git (with Git Credential Manager on Windows) | Cloning, pushing branches |
| GitHub CLI `gh` | PRs, Actions and the `server-tests` statuses; run `gh auth login` as **milnoir** |
| Node.js + npm | Jest tests (`npm ci`, then the commands in [TECHNICAL.md](TECHNICAL.md)) |
| PHP + Composer | PHPUnit, when running PHP tests locally |
| Python 3.10+ | UI/UX search helper and the skill validator ([SKILLS.md](SKILLS.md)) |
| OpenSSH (PuTTY `plink`/`pscp` optional) | Server access (Hostinger); key login is required to deploy and to run `scripts/server-test.sh` |
| `graphifyy==0.9.107` (optional) | Code graph; see the Graphify skill |
| Claude Code (desktop app or CLI) and/or Codex | The agent itself |

If a browser is already signed in to a different GitHub account, finish `gh auth login`
in a private window so the device code is approved by milnoir.

Windows notes for agents:

- If the Claude Code Bash tool fails at startup with an msys `add_item ... errno 1`
  error, the sandbox is blocking Git Bash; run the command outside the sandbox.
- Git Bash rewrites `<revision>:<path>` arguments whose path starts with a dot
  (`origin/develop:.gitignore`). Prefix such Git commands with `MSYS_NO_PATHCONV=1`,
  otherwise `git cat-file -e` reports a file as absent when it exists.

## 3. Restore credentials (never through Git)

- `CREDENTIALS.local` in the CRM root: copy from your password manager, using
  `CREDENTIALS.example` as the template. It is Git-ignored.
- SSH: create a new key on each computer (`ssh-keygen -t ed25519`) and add its public
  key to the hosting account, instead of copying a private key between machines. Add a
  `Host triplan` entry to `~/.ssh/config` with the values from `CREDENTIALS.local`.
  `scripts/deploy.sh` and `scripts/server-test.sh` connect with the `SSH_*` values of
  `CREDENTIALS.local` directly (not through the alias), by key only.
- Git and `gh` sign-ins are per computer; sign in again.
- Hostinger uses one SSH account for production and staging. Every server command must
  target the intended WordPress root explicitly (`STAGING_WP_PATH` or `PROD_WP_PATH`);
  for staging writes, first check that `wp option get siteurl` returns
  `https://staging.triplan.ma`.

### Staging QA login for agents

Agents sign in to staging themselves with the staging-only administrator
`claude-staging-qa`, whose keys (`STAGING_QA_*`) must be restored into `CREDENTIALS.local`
on each computer. The account, its limits and how to recreate it are described in
[the staging test account](DEVELOPMENT-WORKFLOW.md#staging-test-account).

## 4. Sign in to the agent

Log Claude Code in with the organization seat meant for development work. User settings
(`~/.claude/settings.json`), personal skills and the agent's auto-memory live in the
user profile of each computer and do not sync. Do not copy machine-specific values
such as certificate paths. Knowledge that should survive a change of computer belongs
in the repository docs, not only in agent memory.

## 5. Check the setup

Run from the CRM checkout:

```sh
git remote -v && git fetch origin
gh auth status
ls ../../triplan-shared-context/README.md
ssh -o BatchMode=yes -o RemoteCommand=none triplan 'echo ok'
bash scripts/deploy.sh staging --status   # key login, paths and deployed revision
python scripts/validate-project-skills.py   # after installing scripts/requirements-skills.txt
```

In Claude Code, the `triplan-*` skills should be listed (type `/triplan`), and
asking about the project rules should reflect AGENTS without being told to read it.

## Working from a phone (Claude Code cloud sessions)

Cloud sessions run on Anthropic's servers, so work continues while every computer is
off. Start and steer them from the **Code** tab of the Claude mobile app or from
`https://claude.ai/code`. Remote Control is different: it drives a session on a
computer that must stay on.

### One-time setup

1. **Give Claude access to the private repositories as milnoir.** Either run
   `/web-setup` in a terminal Claude Code session on a computer where `gh` is signed in
   as milnoir (this hands that GitHub token to the cloud sessions), or install the Claude
   GitHub App from `https://github.com/apps/claude/installations/new` on
   `milnoir/triplan-crm` and `milnoir/triplan-shared-context`. Do the App install in a
   private window if the browser is signed in to another GitHub account.
2. **Create a cloud environment** at `https://claude.ai/code`, for example "Triplan CRM":
   - Network access: **Limited**, with package managers allowed (npm and Packagist).
     Add `staging.triplan.ma` to the allowed domains only if sessions should open the
     staging site.
   - Environment variables: none are required. Anyone using the environment can read
     them, so do not store SSH, database or Payzone credentials there.
   - Setup script: none is required. The image already has Node 22, PHP 8.3, Composer,
     git, `gh` and headless Chrome.
3. **Start a session**: choose the environment, select `milnoir/triplan-crm`, add
   `milnoir/triplan-shared-context` as a second repository, and start from `develop`
   (or from the pushed work branch you want to continue).

### What the repository sets up automatically

`.claude/settings.json` runs `.claude/hooks/cloud-session-start.sh` when a session
starts or resumes. In cloud sessions only (`CLAUDE_CODE_REMOTE=true`) it runs `npm ci`
and `composer install` from the lockfiles when needed and reports where the shared
context was found. Local sessions skip it immediately. `CLAUDE.md`, `AGENTS.md`, the
`.claude/skills/` entry points and project settings load from the clone as usual. The
PHPUnit suites use WordPress/ACF stubs, so both test suites run without a database.

### Limits of cloud sessions

- No server access. Outbound SSH is not documented as supported, and the Hostinger
  account also controls production, so deployment checks, WP-CLI and database reads
  stay on a configured computer.
- Laptop-only resources are absent: `CREDENTIALS.local`, the `crm-context` MCP server
  (its `.mcp.json` is Git-ignored and reads files outside the repository), personal
  skills and agent auto-memory. Knowledge a cloud session needs must live in these docs.
- Staging browser sign-in is not configured. Doing so would mean storing the staging QA
  password as an environment variable, which every user of the environment can read.
- No deployment or server tests: both run over SSH from a configured computer
  (`scripts/deploy.sh`, `scripts/server-test.sh`). Merging into `develop` still needs
  explicit authorization and `main` stays human-only; say that the deployment is pending. In cloud sessions, `gh pr` commands may be
  refused by the GitHub proxy; `gh api repos/milnoir/triplan-crm/pulls` works instead.

## Continue where you left off

Agent conversations stay on the computer (or cloud session) where they ran. Before switching,
commit and push the work branch (pushing needs the usual authorization) and keep
[ACTIVE_SESSION.md](ACTIVE_SESSION.md) current. On the other computer, check out that
branch, preferably in its own worktree, and start a new session from the handoff.
