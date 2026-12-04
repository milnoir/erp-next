---
name: {{PROJECT_SLUG}}-task-followup
description: Work {{PROJECT_NAME}} development tasks from the GitHub board « {{PROJECT_NAME}} — Développement » ({{GITHUB_OWNER}} project {{BOARD_NUMBER}}, repo {{GITHUB_REPO}}). Use when the user asks for a status or triage of tasks, which task is next, to work on or continue an issue (#number), to file a new task, or when a change starts, opens a PR, reaches staging or ships, so the issue and its board card stay current without the user re-describing the task.
---

# {{PROJECT_SLUG}}-task-followup — Claude Code entry point

Claude Code discovers project skills in `.claude/skills/`; the canonical package
lives in `.agents/skills/{{PROJECT_SLUG}}-task-followup/` and is shared with other agents.

Read and follow [the canonical skill](../../../.agents/skills/{{PROJECT_SLUG}}-task-followup/SKILL.md). Resolve its
relative links and run its scripts from `.agents/skills/{{PROJECT_SLUG}}-task-followup/`, not from this folder.
Change behavior in the canonical package only; this file mirrors its name and description.
