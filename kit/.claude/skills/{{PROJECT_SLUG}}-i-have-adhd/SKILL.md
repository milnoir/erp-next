---
name: {{PROJECT_SLUG}}-i-have-adhd
description: Structure {{PROJECT_NAME}} chat with the answer first, clear progress, numbered steps when needed, and a small visible working set. Apply the project's communication preference by default; honor session stop controls.
---

# {{PROJECT_SLUG}}-i-have-adhd — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-i-have-adhd/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-i-have-adhd/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-i-have-adhd/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
