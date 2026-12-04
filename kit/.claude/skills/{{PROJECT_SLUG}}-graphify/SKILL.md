---
name: {{PROJECT_SLUG}}-graphify
description: Use a checkout-local code graph for {{PROJECT_NAME}} architecture questions, relationship tracing, and cross-file changes when it helps. Prefer direct source searches for small known changes; verify graph findings in current source.
---

# {{PROJECT_SLUG}}-graphify — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-graphify/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-graphify/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-graphify/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
