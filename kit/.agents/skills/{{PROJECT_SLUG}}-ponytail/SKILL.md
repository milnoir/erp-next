---
name: {{PROJECT_SLUG}}-ponytail
description: Make the smallest complete {{PROJECT_NAME}} code change. Use for implementation, fixes, refactoring, reviews, or dependency choices; trace affected contracts, reuse existing code, and verify meaningful behavior.
---

# {{PROJECT_NAME}} implementation discipline

Follow the [Ponytail guide](upstream/guide.md), in full mode unless the user chooses
another level. This skill needs no runtime.

- Trace affected callers and contracts before editing. Prefer existing project helpers,
  then standard platform features, then installed dependencies.
- Preserve architecture, validation, error handling, security, accessibility, and required
  behavior. The smallest complete solution is the goal; a smaller diff never excuses missing work.
- Verify non-trivial logic with a meaningful focused check. Trivial reversible changes do
  not need new tests; report material verification gaps without repetitive disclaimers.
- [AGENTS.md](../../../AGENTS.md) and canonical project contracts override generic defaults.
  This skill does not grant deployment or messaging authorization and does not add an
  approval requirement where the current session already authorizes the action.
- UI/UX Pro Max governs general design; [Emil](../{{PROJECT_SLUG}}-emil-design-eng/SKILL.md)
  governs motion. Ponytail governs implementation scope and dependency choices.
- Honor `stop ponytail`, `/ponytail off`, and `normal mode` until explicitly re-enabled.

Pinned source and hashes: [snapshot](upstream/snapshot.json). See [LICENSE](LICENSE).
