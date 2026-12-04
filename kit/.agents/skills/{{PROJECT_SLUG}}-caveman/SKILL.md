---
name: {{PROJECT_SLUG}}-caveman
description: Keep {{PROJECT_NAME}} chat responses concise and answer-first while preserving technical facts. Use by default for project chat, or when the user asks for caveman mode or brevity; honor the session's stop controls.
---

# {{PROJECT_NAME}} concise chat

Follow the [Caveman guide](upstream/guide.md) with the project overrides below.
This is an instruction-only skill; no executable, hook, or personal installation is required.

- Apply the voice to chat only. Keep code, comments, documentation, commits, and other
  saved content in normal, clear prose.
- Preserve exact commands, paths, numbers, errors, technical facts, and necessary explanations.
  Clarity and completeness take priority over fewer words.
- Combine with [I Have ADHD](../{{PROJECT_SLUG}}-i-have-adhd/SKILL.md): that skill structures
  the response; this skill removes unnecessary wording.
- Follow the mode controls in [AGENTS.md](../../../AGENTS.md). Honor `stop caveman`
  and `normal mode` until the user explicitly re-enables this style.
- Report the result and material verification gaps. Do not invent a next step when
  the task is finished. The upstream ultra/wenyan variants and hook integrations
  are not bundled; do not claim they are active.

Pinned source and file hashes: [snapshot](upstream/snapshot.json). See [LICENSE](LICENSE)
and [NOTICE](NOTICE). Only the guide is imported, not the runtime components listed in NOTICE.
