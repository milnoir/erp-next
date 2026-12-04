---
name: {{PROJECT_SLUG}}-ui-ux-pro-max
description: Design, implement, or review {{PROJECT_NAME}} public and CRM interfaces using the project's approved design systems and the bundled UI/UX Pro Max research tools. Use for layout, components, accessibility, interaction, or responsive UI work.
---

# {{PROJECT_NAME}} UI/UX Pro Max

## Start with the project

Read [AGENTS.md](../../../AGENTS.md) for UI checks and behavior boundaries.
For internal screens, the project's CRM interface comes from the ERP Next core: follow the
[CRM UI rules](../../../docs/crm-ui-evolution/RULES.md) and, once the ERP Next plugin
starter is in place, the CRM implementation contract `docs/DESIGN-CRM.md`. If the project
has a public website with its own design system, its master document and page overrides
define that identity. Research results do not replace the approved colors, fonts, icons
or page structure.

For internal CRM work, also apply [{{PROJECT_SLUG}}-crm-ui](../{{PROJECT_SLUG}}-crm-ui/SKILL.md).
It owns the task workflow and standing rules for restraint, density, responsive
panels, motion and parity. Use this skill as its research companion; do not
introduce competing visual defaults. Public UI uses the public design documents.

Identify the requested UI outcome and inspect the relevant existing component before
changing it. This is a WordPress PHP/JavaScript project: use its established architecture
and Font Awesome icons. Framework recommendations in the research data do not justify
introducing React, Tailwind, shadcn or another stack. Shared components that came from the
ERP Next core are changed in Triplan CRM first, never edited in this project.

This skill governs general design and accessibility. When the task includes animation
or motion, also use [Emil](../{{PROJECT_SLUG}}-emil-design-eng/SKILL.md). Emil governs motion-specific
choices when generic animation recommendations disagree; the project's requirements,
accessibility, and 150-220ms transition limit still take priority.

## Search only what the task needs

The bundled engine runs offline using Python 3.10+ and its standard library. From the
repository root (use `python3` if that is the environment's Python command):

```sh
python .agents/skills/{{PROJECT_SLUG}}-ui-ux-pro-max/scripts/search.py "keyboard focus forms" --domain ux -n 3
python .agents/skills/{{PROJECT_SLUG}}-ui-ux-pro-max/scripts/search.py "responsive navigation" --domain web -n 3
```

For a broad design exploration, `--design-system` returns recommendations to stdout:

```sh
python .agents/skills/{{PROJECT_SLUG}}-ui-ux-pro-max/scripts/search.py "erp back office accessible" --design-system -p "{{PROJECT_NAME}}"
```

For a small fix, a relevant domain search or an existing project rule is sufficient.
Do not regenerate the project's design system for every UI task. `--persist` writes
files; use it only for a requested design-system artifact, with an explicit output
directory that does not overwrite the project's maintained design documents.

The script resolves its data relative to itself. From a different directory, invoke
the absolute path to this checkout's script. No personal skill installation, MCP
connection, API key or network access is required for these searches.

## Implement and verify

Apply relevant findings through existing tokens and reusable components. Preserve
shortcode, AJAX and REST behavior unless the request changes it. Use the viewport,
keyboard, overflow and visual checks in AGENTS; report checks that could not run in
the current environment. Search output is guidance, not proof of rendered accessibility.

Read selected sections of [the upstream guide](references/upstream-guide.md) only when
additional examples are useful. Its generic paths, stack choices and instruction to
always generate a design system are superseded by this project entry point.
See [provenance](references/provenance.md) for the imported snapshot and update process.
