# {{PROJECT_NAME}} visual identity

Use the approved decisions below for every applicable screen and document. The CRM workspace
uses `assets/crm-next/app.css` for colours, typography and the navigation mark. Its live and
local preview names come from `includes/App/Shell.php` and `scripts/crm_next_application.py`.
The sign-in card loads `app.css` for these colours and shows that mark only while `HAS_LOGO`
in `includes/App/Shell.php` is `true`; otherwise it shows the name's first letter.
The browser tab and the local preview show `TAB_ICON` from the same file, a square PNG under
`assets/crm-next/identity/` that stays readable at 16 px; empty keeps an empty icon.
`--focus`, in each theme block of `app.css`, outlines the focused button or field: at least 3:1
against that theme's surface and canvas (the approved focus colour, the accent when it reaches
that, else the neutral default). Some controls outline with the accent or `--accent-ink`
instead, in the light theme and a few in dark mode too. Keep the neutral defaults wherever a
choice is pending.
Preserve the core's layout, component behaviour, semantic feedback and accessible contrast.

For changes, verify both themes, logo variants, compact navigation, text legibility, controls,
keyboard focus and supported languages at 375, 768, 1024 and 1440 px. Asset edits need no
build step: the renderer versions the bundle itself. Track surfaces that need separate
integration on the board.
Keep original client material and private references outside the repository.
