---
name: {{PROJECT_SLUG}}-caveman
description: Keep {{PROJECT_NAME}} chat responses concise and answer-first while preserving technical facts. Use by default for project chat, or when the user asks for caveman mode or brevity; honor the session's stop controls.
---

# {{PROJECT_SLUG}}-caveman — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-caveman/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-caveman/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-caveman/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
