# Instructions for coding agents

This repository is ERP Next, a dependency-free CRM/ERP front-end template (HTML, CSS, JavaScript; no build).
Read `README.md`, then the relevant file in `docs/` before changing anything.

Working in another repository and asked to apply ERP Next there? Follow `ADOPTING.md`. The rules
below still apply to the files you copy into that project.

- Entity work goes in `modules/` and `app.config.js`. Do not fork the shell, table, tabs, editor,
  menus, dialogs or motion for one page; improve the shared component in `src/` instead.
- Colours, sizes and timings come from tokens in `src/styles/tokens.css`. Never hard-code a colour in
  a component; keep the light and dark blocks in step.
- Data access only through providers (`docs/BACKEND.md`). The server computes money, counts and
  permissions; show success only after the provider resolved; keep drafts on failure.
- Interface text goes through `Crm.i18n` (English and French must stay complete).
- Accessibility and motion rules are in `docs/DESIGN-SYSTEM.md` (focus, 44 px touch targets,
  150–220 ms motion, reduced motion, keyboard paths).
- Before committing: `npm run check`, then check the page at 375, 768, 1024 and 1440 px in light and
  dark mode.
