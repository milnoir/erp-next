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
  "icon": "icon.png",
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
- `focus` is the outline of the focused button or field (Triplan #1589), per theme. It needs a
  contrast ratio of 3 against that theme's `surface` and `canvas`, approved or the starter's;
  the generator refuses less. Without it the theme's `accent` outlines when it reaches 3,
  else the starter's neutral outline stays. The kickoff decisions in
  `docs/VISUAL-IDENTITY.md` say which. An approved `surface` or `canvas` the starter's
  outline does not reach 3 against needs its own `focus`. Some core and module controls
  outline with `accent-ink` or `accent` instead: in the light theme, and in dark mode where
  their rule outranks the core's dark one (ROADMAP, open points). Check those against the
  theme's `surface` and `canvas` too.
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
- Every project's sign-in card loads `app.css`, so it has the project's colours (the
  starter's neutral palette until some are approved). With a `logo`, the kickoff also sets
  `HAS_LOGO` to `true` in `includes/App/Shell.php`: the card then shows the logo. Without
  one it shows the name's first letter: the starter's plain square looks worse there.
- `icon` is the browser tab's icon: a square PNG of at least 32 px (64 px is plenty) that
  stays readable at 16 px on light and dark tabs. A compact, solid mark usually works as it
  is. A wide or thin mark almost disappears at 16 px: give it its own icon file, the mark in
  one solid colour on a filled tile. Triplan has one for that reason: its mountain alone was
  too thin. The kickoff copies the file into the bundle and sets `TAB_ICON` in
  `includes/App/Shell.php`, which the CRM pages, the sign-in card and the local preview use.
  - Without an `icon`, a PNG, JPEG or WebP `logo` becomes the tab icon.
  - An SVG logo is only embedded in CSS, never served as a file, so with an SVG logo and no
    `icon` the tab keeps an empty icon. The kickoff notes it in `docs/VISUAL-IDENTITY.md`.
  - With neither, the icon stays empty and the browser asks for no `/favicon.ico`.
- Inspect the generated workspace, the sign-in card and the tab icon in both themes and
  supported languages. Check the name, logo, font loading, buttons, focus, contrast and
  collapsed menu at all project widths. A public site, emails and PDFs can use different
  templates. Plan and verify each surface in scope separately. Record unresolved assets,
  font weights and any core limits as issues and gate only the affected work.
- Projects kicked off earlier keep their own `includes/App/Shell.php`,
  `scripts/crm_next_application.py` and `assets/crm-next/app.css`, so an ERP Next update
  leaves their brand as it was. To pick up these changes, bring those files in line with the
  kit's:
  - sign-in card (Triplan #1565, #1583): before ERP Next synced Triplan `0a0d3f5`, a project
    without a logo shows the letter in the core's colours, Triplan's navy and teal (before
    `fec9f1e`, every project does). Copy the kit's
    `HAS_LOGO` (replacing `MARK_STYLESHEET` where a project has it), then give
    `'stylesheet' => 'app.css'` and `'letterMark' => !self::HAS_LOGO` in `Shell::brand()`;
  - tab icon (Triplan #1571): before ERP Next synced Triplan `e1449a1`, it is empty. Put a
    square PNG in `assets/crm-next/identity/`, copy the kit's `TAB_ICON` with its path, and
    give `'icon' => self::TAB_ICON`;
  - local preview (Triplan #1584): before ERP Next synced Triplan `0a0d3f5`, it shows no
    icon. Copy the kit's `TAB_ICON` lines into `scripts/crm_next_application.py`, which read
    `Shell.php`, and give `'icon': TAB_ICON` in its `brand`;
  - focus outline (Triplan #1589): from ERP Next's sync of Triplan `64d5308`, it is the core's
    teal `#147782` until `app.css` sets `--focus` (in dark mode the accent, from `261999e`). Add
    one `--focus` line to each theme block, `html:root` and `html[data-theme="dark"]:root`. Both
    are needed: `html:root` outranks the core's dark block, so a light value alone also outlines
    in dark mode, where it is hard to see. Use the theme's accent where it reaches 3:1 against
    that theme's surface and canvas, else the kit's neutral `#2b2f34` (light) and `#dfe2e5`
    (dark).
