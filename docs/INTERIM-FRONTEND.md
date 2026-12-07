# Interim front end

> **Interim.** This front end is a re-implementation that imitates Triplan CRM v2; it does not
> behave identically. ROADMAP phase 5 replaces it with the real CRM Next core synced from Triplan.
> Do not start new projects on it: use the kickoff (see the [README](../README.md)).

ERP Next is a ready-to-use back-office front end for CRM and ERP projects. It packages the design system and
workspace foundation of the Triplan CRM v2 ("CRM Next") without any Triplan business logic:

- **Shell**: sidebar with nested groups, 48 px icon rail, phone drawer and floating glass dock,
  page header with global search (`Ctrl/⌘ K`), create button and account menu (dark mode, language,
  sign out).
- **Collection/workspace layout**: an adjustable, swappable list pane next to a record workspace.
  Each page can go full width (table) or full record.
- **Collections**: compact card list or table, filters, search, server paging/sorting, selection
  with CSV export, loading skeletons, empty, no-match, error and "not connected" states.
- **Records**: open records as tabs (reorder by drag or `Alt+Arrow`, overflow menu, previous/next),
  identity card, schema-driven sections, per-tab drafts, validation, a single save boundary,
  read-only records and revision-conflict recovery.
- **Design system**: semantic tokens with light and dark themes, Inter, Font Awesome 6 Free,
  restrained 150–220 ms motion that respects reduced motion and keyboard use.
- **English and French** interface strings, easy to extend.

No framework, no build step and no runtime dependency: plain HTML, CSS and JavaScript that any
backend can serve (Node, PHP/WordPress/Laravel, Python/Django/Odoo, .NET, Java, a CDN…).

> **Adding it to an existing project?** Give your coding agent the prompt at the top of
> [ADOPTING.md](../ADOPTING.md). The guide takes it from inventory to verified integration, with two
> checkpoints where it waits for your confirmation.

| Desktop | Dark mode | Phone |
|---|---|---|
| ![Customers page with two open records](screenshot-desktop.jpg) | ![Orders page in dark mode with an open order](screenshot-dark.jpg) | ![Customer list on a phone with the bottom dock](screenshot-phone.jpg) |

## Quick start

Requirements: a modern browser and **Node.js 18+** (only for the local server and checks).

```powershell
git clone <erp-next-repository-url> my-erp
cd my-erp
npm run interim
```

Open <http://127.0.0.1:5180>. The demo runs on synthetic data held in the browser
(`modules/demo-data.js`); reloading the page resets it.

No Node? Any static server works, for example `python -m http.server 5180`.
Opening `index.html` directly from disk (`file://`) is not supported.

```powershell
npm run check
```

`check` verifies file references, translation keys, syntax and that nothing is loaded from a
third-party host. Run it before every commit.

## Make it yours in five steps

1. **Brand and navigation**: edit [`app.config.js`](../app.config.js): product name, logo, default
   language, currency, user, sidebar tree and phone dock.
2. **Colors**: change the tokens at the top of [`src/styles/tokens.css`](../src/styles/tokens.css)
   (`--accent`, `--nav`, `--brand-gradient`…). Keep the dark block in step. Components only read
   tokens, so nothing else needs editing.
3. **Logo**: replace [`assets/logo.svg`](../assets/logo.svg) with a single-colour SVG; it is used as
   a mask and tinted by `--brand-gradient`.
4. **Entities**: copy [`modules/customers.js`](../modules/customers.js), rename it, describe your
   columns, filters, sections and actions, and add a `<script defer>` line for it in
   [`index.html`](../index.html). See [docs/MODULES.md](MODULES.md).
5. **Backend**: replace `Crm.data.memory(...)` with `Crm.data.rest({ baseUrl: '/api/…' })` or
   your own provider, then delete `modules/demo-data.js`. See [docs/BACKEND.md](BACKEND.md).

## Deploy

The application is a folder of static files. Deploy the repository root except `scripts/`,
`deploy/`, `docs/` and the dot-files.

| Target | How |
|---|---|
| Any web server | Copy the files; serve `index.html`. No rewrite rules are needed (routing uses `#/…`). |
| nginx | [`deploy/nginx.conf`](../deploy/nginx.conf) (caching, security headers, gzip). |
| Apache / shared hosting | [`deploy/.htaccess`](../deploy/.htaccess). |
| Docker | `docker build -f deploy/Dockerfile -t my-erp .` then `docker run -p 8080:80 my-erp`. |
| Netlify, Vercel, Cloudflare Pages, GitHub Pages | Publish the repository root as a static site; no build command. |
| Inside an existing backend | Serve the files under a path and print `window.CrmConfig` with the signed-in user. Step by step: [ADOPTING.md](../ADOPTING.md). |

Production checklist, authentication, CSRF, versioned assets and backend embedding recipes are in
[docs/DEPLOYMENT.md](DEPLOYMENT.md).

## Project layout

```text
index.html             Shell markup and the ordered list of scripts and styles
app.config.js          Brand, user, navigation, dock, locale, currency
modules/               Your entities (demo: customers, orders, invoices) and demo data
src/styles/            tokens · base · shell · workspace · components · motion
src/core/              dom helpers · i18n · motion · preference storage
src/components/        shell · layout · tabs · collection · record · menu · segments · feedback
src/data/providers.js  Data provider contract, memory, REST and "unavailable" providers
src/app.js             Module registry, routing, tabs, save boundary, creation, global search
assets/                Inter and Font Awesome (vendored, licences included), logo
scripts/               serve.mjs (dev server) · check.mjs (static checks)
deploy/                Dockerfile · nginx.conf · .htaccess
docs/                  Design system, modules, backend contract, deployment
```

## Documentation

- [ADOPTING.md](../ADOPTING.md): bringing ERP Next into an existing project, step by step, for agents
  and developers.

- [docs/DESIGN-SYSTEM.md](DESIGN-SYSTEM.md): tokens, components, layout, motion and the UI rules
  inherited from CRM v2.
- [docs/MODULES.md](MODULES.md): the module definition reference, with field types and actions.
- [docs/BACKEND.md](BACKEND.md): the provider contract, REST format, authentication, conflicts.
- [docs/DEPLOYMENT.md](DEPLOYMENT.md): hosting, embedding and the production checklist.

## Ground rules kept from CRM v2

- One shell, one table, one tab strip, one set of controls. Pages change content, not the system.
- The server is the source of truth: totals, permissions and counts come from the provider. The UI
  never reports success before the server confirmed it and never shows invented data in production.
- A page without a backend shows an explicit "not connected" state rather than a fake screen.
- Every state is designed: loading, empty, no match, error with retry, read-only, conflict.
- Keyboard, screen readers, 44 px touch targets, reduced motion and dark mode are part of "done".

## Browser support

Current Chrome, Edge, Firefox and Safari (2024+). The template uses the Popover API, `<dialog>`,
container queries and `:has()`. Motion niceties (`@starting-style`, `interpolate-size`) degrade
gracefully where unsupported.

## Licences

Template code: choose your licence before publishing (none is granted by default).
Bundled third-party assets keep their own licences: see
[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
