# From charte graphique to client project

During the [interview](../.agents/skills/erp-next-interview/SKILL.md) record the client's
approved brand name, guide version, source references, usage constraints, surfaces and
outstanding approvals in the private brief. The agent fills `approved/brand.json` next to the
draft. Only place approved web assets beside it. Keep source PDFs, design files, license
documents, private URLs and raw notes outside this folder and the repository.

Use the same `projectSlug` as the client project. Review the values and named files with
the owner as part of kickoff approval. This example illustrates the format.

```json
{
  "projectSlug": "atelier-erp",
  "status": "provided",
  "light": { "accent": "#205746", "accent-hover": "#153E32", "on-accent": "#FFFFFF", "nav": "#102E26" },
  "dark": { "accent": "#94D6B9", "accent-hover": "#ACE6CB", "on-accent": "#102E26" },
  "logo": "mark.svg",
  "logoDark": "mark-dark.png",
  "fontFamily": "Atelier Sans",
  "fontFile": "regular.woff2",
  "guidance": ["Use the compact mark in navigation.", "Leave a clear margin around the mark."]
}
```

- Replace `unasked` with `provided` for a confirmed guide or approved direction, `partial`
  for selected approved elements, `pending` for outstanding material, or `none` for neutral
  defaults. Omit unavailable fields. Keep pending and none free of visual overrides.
- Map approved colours to [the CRM workspace tokens](../kit/assets/crm-next/app.css).
  Use six-digit hex. Supply `accent`, `accent-hover` and `on-accent` together per theme.
  The generator checks a minimum text contrast ratio of 4.5 for those buttons. Check other
  states visually. When a colour fails, propose an accessible variant and record approval.
- Use plain filenames for local PNG, JPEG, WebP or self-contained static SVG marks.
  The default mark appears in both modes unless `logoDark` is supplied. Prefer a compact
  mark with margins already allowed for. Preserve proportions. SVG is embedded as a CSS
  image. Raster images and the optional regular WOFF2 font get content-based filenames.
  A font family without a file needs to be installed on the viewer's system. Capture
  other weights, heading rules, imagery and exclusions in the approved `guidance` list.
- Set `PROJECT_NAME` to the agreed workspace name. Use `--brand <approved/brand.json>`
  on `scripts/apply-kit.mjs` at kickoff. Only selected assets, CSS and the approved
  [identity guide](../kit/docs/VISUAL-IDENTITY.md) enter the project. The renderer versions
  the bundle from its files, so no build step follows. Omitting the flag keeps the neutral
  starter for tests and the demo.
- With a `logo`, the kickoff also sets `MARK_STYLESHEET` to `app.css` in
  `includes/App/Shell.php`: the sign-in card then shows the mark, in the project's colours.
  Without a logo the card shows the name's first letter, in the core's colours: the
  starter's plain square looks worse there.
- Inspect the generated workspace and the sign-in card in both themes and supported
  languages. Check the name, logo, font loading, buttons, focus, contrast and collapsed menu
  at all project widths. A public site, emails and PDFs can use different templates. Plan
  and verify each surface in scope separately. Record unresolved assets, font weights and
  any core limits as issues and gate only the affected work.
- Projects kicked off before ERP Next synced Triplan `fec9f1e` (Triplan #1565) keep the
  letter on the sign-in card after an ERP Next update, because `includes/App/` is theirs.
  To show their mark there, add `'stylesheet' => 'app.css'` to `Shell::brand()` once
  `app.css` draws it.
