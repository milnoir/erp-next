---
name: {{PROJECT_SLUG}}-ponytail
description: Make the smallest complete {{PROJECT_NAME}} code change. Use for implementation, fixes, refactoring, reviews, or dependency choices; trace affected contracts, reuse existing code, and verify meaningful behavior.
---

# {{PROJECT_SLUG}}-ponytail — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-ponytail/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-ponytail/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-ponytail/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
