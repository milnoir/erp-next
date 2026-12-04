---
name: {{PROJECT_SLUG}}-skill-maintenance
description: Add, import, update, or remove repository skills for {{PROJECT_NAME}}. Use when the user wants a skill shared through GitHub or asks to maintain the project's skill catalog and supporting resources.
---

# {{PROJECT_SLUG}}-skill-maintenance — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-skill-maintenance/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-skill-maintenance/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-skill-maintenance/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
