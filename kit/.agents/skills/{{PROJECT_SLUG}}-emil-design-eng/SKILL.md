---
name: {{PROJECT_SLUG}}-emil-design-eng
description: Design, implement, or review {{PROJECT_NAME}} animations and motion using Emil Kowalski's guidance. Use for easing, transitions, springs, sequencing, gestures, transform origins, interruptibility, and motion performance; use UI/UX Pro Max for general design.
---

# {{PROJECT_NAME}} animation and motion

Read the relevant sections of [Emil's guide](upstream/guide.md). This instruction-only
package imports the main `emil-design-eng` skill, not the entire upstream collection.

## Cooperate with UI/UX Pro Max

[UI/UX Pro Max](../{{PROJECT_SLUG}}-ui-ux-pro-max/SKILL.md) governs layout, hierarchy, typography,
color, spacing, components, responsive behavior, usability, and accessibility. This
skill governs whether to animate, easing, timing, springs, sequencing, origins,
gesture motion, and interruptibility. Use both when UI work includes motion.

When motion defaults disagree, follow Emil, including ease-out for entering and
exiting elements and omitting animation for keyboard-triggered or frequently repeated
actions. The user's request, explicit project requirements, and accessibility take
priority over either skill. A static UI change does not require adding motion.

## Project boundaries

- Keep animated UI transitions within the project's 150-220ms range; omit motion when
  appropriate. Do not introduce layout-shifting hover effects or block interaction.
- Preserve keyboard access, visible focus, and immediate feedback. With reduced motion,
  remove movement and disable remaining effects that cause discomfort; retain subtle
  opacity/color transitions only when useful. Do not force animation to satisfy examples.
- Prefer existing CSS, browser APIs, and components. Ponytail governs implementation
  scope and dependencies. React, Motion, and Sonner examples do not justify installing
  those libraries or replacing this WordPress PHP/JavaScript stack.
- Prefer transform and opacity. Use animated blur or clip-path only for a clear
  interaction need and after checking browser performance; omit unvalidated effects.
- For a concrete task, perform the work directly rather than using the upstream
  greeting-only response. Its review table applies to motion findings, not all chat.

Verify changed motion in the browser, including rapid interruption, keyboard and touch
behavior, and reduced-motion settings. Follow [AGENTS.md](../../../AGENTS.md) responsive
and visual checks and report device/performance verification gaps.

Pinned source and hashes: [snapshot](upstream/snapshot.json). See [LICENSE](LICENSE).
