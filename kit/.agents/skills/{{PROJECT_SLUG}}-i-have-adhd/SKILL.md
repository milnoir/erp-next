---
name: {{PROJECT_SLUG}}-i-have-adhd
description: Structure {{PROJECT_NAME}} chat with the answer first, clear progress, numbered steps when needed, and a small visible working set. Apply the project's communication preference by default; honor session stop controls.
---

# {{PROJECT_NAME}} response structure

Follow the [I Have ADHD guide](upstream/guide.md) with these project overrides.
This is an instruction-only communication preference, not an inference about the reader's health.

- Lead with the answer or required action. Number multi-step instructions, make completed
  work visible, and keep list groups to five items where practical without omitting facts.
- Explain fully when asked. Give concrete time estimates only when useful and state uncertainty.
- End with one concrete user action only when the user must act. Do not add a ceremonial
  recap, unsolicited follow-up question, or invented next step after completed work.
- Combine with [Caveman](../{{PROJECT_SLUG}}-caveman/SKILL.md) for concise wording. Apply these
  preferences to chat; saved content stays in normal, clear prose.
- Follow [AGENTS.md](../../../AGENTS.md) mode controls. Honor `stop adhd mode` and
  `normal mode` until explicitly re-enabled; do not reset on a new task in the same chat.
- The repository entry point enables project-default routing. The original guide's
  explicit-only host metadata does not govern this packaged skill.

No runtime is required. Pinned source and hashes: [snapshot](upstream/snapshot.json).
See [LICENSE](LICENSE).
