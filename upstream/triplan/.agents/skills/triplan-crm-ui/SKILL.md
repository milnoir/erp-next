---
name: triplan-crm-ui
description: Design, create, update or review Triplan's internal CRM interfaces using its rules for concise copy, usable density, responsive workspaces, motion and functional parity. Use for internal CRM pages and shared components; public website and Flutter UI use their own design guidance.
---

# Triplan CRM UI

This is the governing workflow for internal CRM presentation work. Read the
[CRM UI rules](../../../docs/crm-ui-evolution/RULES.md) and the relevant parts of
[DESIGN-CRM](../../../docs/DESIGN-CRM.md). For the broad evolution or a new visual
direction, also read the [project context](../../../docs/crm-ui-evolution/CONTEXT.md)
and [decisions](../../../docs/crm-ui-evolution/DECISIONS.md).

Use the existing [Triplan UI/UX Pro Max](../triplan-ui-ux-pro-max/SKILL.md) for
targeted research as required by AGENTS. Its generic recommendations do not
override user direction, CRM rules or existing business contracts. Do not make a
new palette or run broad design research for every spacing/copy adjustment.

For motion, apply [Emil](../triplan-emil-design-eng/SKILL.md); its motion guidance
takes precedence over generic UI/UX motion defaults within CRM requirements,
accessibility and the 150–220 ms transition range. Omit keyboard/frequent-action
motion. [Ponytail](../triplan-ponytail/SKILL.md) guides implementation scope and reuse.
[Graphify](../triplan-graphify/SKILL.md) is optional discovery; current source remains
the evidence for dynamic hooks, consumers and contracts. Read only relevant guides.

## Work from the task

1. Identify the user's task, affected surface, available container space and
   existing shared component. Read its behavior/permission contract and actual
   template/controller before proposing a replacement. Scale investigation to
   the change; use the dated audit as a lead, not a current-state guarantee.
2. For supplied inspiration, extract the useful pattern and map it to real CRM
   content. Separate observed appearance from inferred interaction/motion. Keep
   unsupported fields/actions explicitly proposed. Reuse the approved direction
   for routine work; do not require a new approval cycle for every UI edit.
3. Implement through shared tokens, components and domain adapters. Reduce
   redundant supporting copy and wrappers before shrinking text/targets. Preserve
   scopes, filters, drafts, concurrency, endpoints and server-computed values.
4. Design relevant loading/empty/error/read-only/conflict states alongside the
   normal state. Make responsiveness preserve identity, primary actions, focus
   and state. Use the motion rules for polished, interruptible transitions that
   remain usable with reduced motion and rapid repeated input.
5. Inspect the rendered result at the required viewport and narrow-panel sizes;
   exercise the changed interaction and relevant keyboard/failure states. Profile
   material rendering/loading/motion changes. Report evidence and missing checks
   honestly; a screenshot alone cannot validate speed or animation.
6. Remove redundant decoration/copy during final review. Update actual component
   guidance and material design decisions, and state any scoped rule exceptions.
   Preserve existing authorization and deployment boundaries in AGENTS.

For a component replacement, use the
[component and functionality matrix](../../../docs/design-system-rework/COMPONENTS.md).
For an isolated correction, review the affected rules/behavior without generating
an unrelated redesign, additional features or a new test suite that mirrors CSS.

## Dependencies and fallback

This skill is instructions only. No account, network service, Claude Design,
frontend framework or animation library is required. UI/UX research uses the
bundled Python search; browser verification needs the session's available browser
tools. If a tool is unavailable, continue source/specification work and identify
the unverified rendered behavior. Keep references repository-relative.
