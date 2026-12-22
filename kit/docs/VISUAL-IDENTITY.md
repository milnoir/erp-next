# {{PROJECT_NAME}} visual identity

Use the approved decisions below for every applicable screen and document. The CRM workspace
uses `assets/crm-next/app.css` for colours, typography and the navigation mark. Its live and
local preview names come from `includes/App/Shell.php` and `scripts/crm_next_application.py`.
The sign-in card shows that mark, with these colours, only while `MARK_STYLESHEET` in
`includes/App/Shell.php` is `app.css`; otherwise it shows the name's first letter.
The browser tab shows `TAB_ICON` from the same file, a square PNG under
`assets/crm-next/identity/` that stays readable at 16 px; empty keeps an empty icon.
Keep the neutral defaults wherever a choice is pending. Preserve the core's layout,
component behaviour, semantic feedback and accessible contrast.

For changes, verify both themes, logo variants, compact navigation, text legibility, controls,
keyboard focus and supported languages at 375, 768, 1024 and 1440 px. Asset edits need no
build step: the renderer versions the bundle itself. Track surfaces that need separate
integration on the board.
Keep original client material and private references outside the repository.
