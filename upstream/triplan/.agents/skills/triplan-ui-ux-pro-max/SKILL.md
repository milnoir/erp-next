---
name: triplan-ui-ux-pro-max
description: Design, implement, or review Triplan public and CRM interfaces using the project's approved design systems and the bundled UI/UX Pro Max research tools. Use for layout, components, accessibility, interaction, or responsive UI work.
---

# Triplan UI/UX Pro Max

## Start with the project

Read [AGENTS.md](../../../AGENTS.md) for UI checks and behavior boundaries.
For public pages, read the [V5 master](../../../design-system/triplan-public-website/MASTER.md)
and the applicable page override. For internal screens, read
[DESIGN-CRM.md](../../../docs/DESIGN-CRM.md). These define Triplan's identity;
research results do not replace the approved colors, fonts, icons or page structure.

For internal CRM work, also apply [triplan-crm-ui](../triplan-crm-ui/SKILL.md).
It owns the task workflow and standing rules for restraint, density, responsive
panels, motion and parity. Use this skill as its research companion; do not
introduce competing visual defaults. Public UI continues to use the public master.

Identify the requested UI outcome and inspect the relevant existing component before
changing it. This is a WordPress PHP/JavaScript project: use its established architecture
and Font Awesome icons. Framework recommendations in the research data do not justify
introducing React, Tailwind, shadcn or another stack.

This skill governs general design and accessibility. When the task includes animation
or motion, also use [Emil](../triplan-emil-design-eng/SKILL.md). Emil governs motion-specific
choices when generic animation recommendations disagree; the project's requirements,
accessibility, and 150-220ms transition limit still take priority.

## Search only what the task needs

The bundled engine runs offline using Python 3.10+ and its standard library. From the
repository root (use `python3` if that is the environment's Python command):

```sh
python .agents/skills/triplan-ui-ux-pro-max/scripts/search.py "keyboard focus forms" --domain ux -n 3
python .agents/skills/triplan-ui-ux-pro-max/scripts/search.py "responsive navigation" --domain web -n 3
```

For a broad design exploration, `--design-system` returns recommendations to stdout:

```sh
python .agents/skills/triplan-ui-ux-pro-max/scripts/search.py "travel booking accessible" --design-system -p "Triplan"
```

For a small fix, a relevant domain search or an existing project rule is sufficient.
Do not regenerate the project's design system for every UI task. `--persist` writes
files; use it only for a requested design-system artifact, with an explicit output
directory that does not overwrite the maintained Triplan master or overrides.

The script resolves its data relative to itself. From a different directory, invoke
the absolute path to this checkout's script. No personal skill installation, MCP
connection, API key or network access is required for these searches.

## Implement and verify

Apply relevant findings through existing tokens and reusable components. Preserve
shortcode, AJAX and booking behavior unless the request changes it. Use the viewport,
keyboard, overflow and visual checks in AGENTS; report checks that could not run in
the current environment. Search output is guidance, not proof of rendered accessibility.

Read selected sections of [the upstream guide](references/upstream-guide.md) only when
additional examples are useful. Its generic paths, stack choices and instruction to
always generate a design system are superseded by this project entry point.
See [provenance](references/provenance.md) for the imported snapshot and update process.
