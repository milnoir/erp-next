# {{PROJECT_NAME}} — agent entry point

Read [AGENTS.md](AGENTS.md) first. It contains the shared project instructions for
all coding agents, including repository identity, UI references, shared contracts
and deployment policy. Claude Code loads it automatically through this import:

@AGENTS.md

Claude Code discovers the project skills through `.claude/skills/`, whose entry points
forward to the canonical `.agents/skills/` packages (see [docs/SKILLS.md](docs/SKILLS.md)).
To set up another computer, follow [docs/NEW-MACHINE.md](docs/NEW-MACHINE.md).

Then read [docs/CONTEXT.md](docs/CONTEXT.md) and [docs/ACTIVE_SESSION.md](docs/ACTIVE_SESSION.md).
Do not maintain a separate set of rules in this file.
