# Adopting ERP Next in an existing project

> **Interim.** This guide applies the interim front end (see
> [docs/INTERIM-FRONTEND.md](docs/INTERIM-FRONTEND.md)), which only imitates Triplan CRM v2.
> To start a new project the Triplan way, use the `erp-next-kickoff` skill described in the
> [README](README.md). ROADMAP phase 5 rewrites this guide for the real CRM Next core.

This guide is for a coding agent, or a developer, working in **another repository** who was given
the ERP Next link and asked to "apply ERP Next" or "use its UX". Follow the steps in order.
Steps 1 and 2 end with a checkpoint: show the user what you found and wait for their confirmation
before changing any code.

Changing the template itself instead? Read [AGENTS.md](AGENTS.md).

## Prompt to give your agent

Paste this into the agent session opened in the existing project:

```text
Apply the ERP Next back-office template (https://github.com/milnoir/erp-next) to this project.
It is a private repository: get it with `gh repo clone milnoir/erp-next` outside this project,
then read its ADOPTING.md and follow it in order.
Show me the inventory and the integration plan (steps 1 and 2) before changing any code.
```

If the project was created with GitHub's "Use this template", replace the link with that copy's.

## 0. Get the template

1. Clone it **outside** the target project, for example into a temporary folder:
   `gh repo clone milnoir/erp-next <temp-folder>` (or `git clone`).
   A "not found" or 404 error means the account in use has no access to the private repository.
   Stop and tell the user. Never rebuild the template from screenshots, memory or another project.
2. Note the commit you start from: `git -C <temp-folder> rev-parse HEAD`. Step 9 records it.
3. Run it once to see the reference behavior: `npm run interim` in the clone, then open
   <http://127.0.0.1:5180>. Try the list, opening several records as tabs, editing and saving,
   the "Simulate an edit elsewhere" action on an order followed by an edit and save (the conflict
   flow), dark mode and a phone-width window.
4. Read [README.md](README.md), [docs/MODULES.md](docs/MODULES.md),
   [docs/BACKEND.md](docs/BACKEND.md) and "Option E" in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
   Read [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) before touching styles.

## 1. Inventory the target project (read only)

Read the target project and write down:

| Topic | What to find | Used for |
|---|---|---|
| Stack | Framework, templating, static folder, build step, how pages are routed | Where the files go, how the page is served (steps 3–4) |
| Sign-in | Session cookie, SSO or token; CSRF mechanism; logout URL | Protecting the page, `user`, write headers |
| Permissions | Roles and what each may see, create, edit, delete | Navigation, `capabilities`, read-only records, actions |
| Entities | The records to manage: key fields, list columns, filters, statuses, relations | One module per entity (step 6) |
| Data access | For each entity: existing endpoints (REST, GraphQL, RPC) or none; server paging, sorting, search; a revision or `updated_at` for conflicts | One provider per entity (step 5) |
| Server-computed values | Money, totals, taxes, balances, counts, stock | Must stay computed by the server |
| Locale | Languages, currency, date formats | `locale`, `currency`, translations |
| Brand | Colors, logo, product name | Step 7 |
| Existing UI | Screens that must keep working during the transition; an existing design system | Choosing the mode (step 2) |
| Hosting | Public folders, CSP, CDN or cache, environments | Steps 3, 4 and 8 |

**Checkpoint 1:** show the user this inventory and any open question.

## 2. Choose the integration mode

| Mode | Status | Use when |
|---|---|---|
| **A. ERP Next is the back office**, served at its own path (for example `/app`) by the existing backend | Supported, recommended | The project has, or can get, an HTTP API for its entities. |
| **B. Gradual replacement** | Supported | Same as A while the old screens stay in use. Link old screens from the sidebar with plain items `{ label, icon, href }` and migrate one entity at a time. An entity that is not connected yet uses `Crm.data.unavailable()`. |
| **C. Look and feel only**, applied to the existing screens (React, Vue, server-rendered pages keep their own markup) | **Not supported yet** | Do not load `src/styles/*.css` into existing pages: `base.css` resets `html`, `body`, buttons and headings globally and turns off page scrolling, which breaks other layouts. Stop and tell the user. Only with their agreement, copy the token values from `src/styles/tokens.css` into the project's own theme. |

If an entity has no API and needs new backend endpoints, that is backend work: list the endpoints
in the plan for the user to approve.

**Checkpoint 2:** propose to the user:

- the mode and the URL path;
- the module list, and for each module its provider and the endpoints it uses;
- the backend endpoints to add or change;
- what stays out of scope.

Wait for their confirmation.

## 3. Copy the runtime files

Copy into **one** folder of the target project that is served as static files (for example
`public/erp-next/`, `static/erp-next/` or a plugin's `assets/erp-next/`):

- copy: `index.html`, `app.config.js`, `src/`, `assets/`, and `modules/` as a starting point;
- do not copy: `scripts/`, `deploy/`, `docs/`, `package.json`, the dot-files and screenshots;
- delete `modules/demo-data.js` and the demo modules once real modules exist, together with their
  `<script>` lines in `index.html`.

Every file in a served folder can be downloaded by anyone who guesses its URL: never put exports,
credentials or notes there.

Do not edit `src/` for project needs (step 6 explains the exception). That keeps future updates a
plain copy (step 9).

## 4. Serve the page behind the existing sign-in

1. Add a route (for example `/app`) protected by the project's existing sign-in. Requests without a
   session are redirected to the login page, like the rest of the project.
2. The route returns the copied `index.html` with the configuration injected per request.
   Recommended: read the file and replace the line `<script src="app.config.js"></script>` with an
   inline script that defines `window.CrmConfig`. `index.html` then stays identical to the template,
   so updates and checks keep working.
3. JSON-encode every server value into that script (see "Authentication" in
   [docs/BACKEND.md](docs/BACKEND.md)); never build it by pasting strings between quotes.
4. Fill the configuration from the server:
   - `user`: the signed-in user's name, role and `logoutUrl`;
   - `navigation` and `dock`: only the pages the user may open;
   - `locale`, `currency`, `defaultPage`;
   - `storageNamespace`: unique to this application;
   - `environment`: `''` in production;
   - the CSRF token or nonce that the providers send on writes;
   - `brand.logo`: an absolute URL.
   Keep this script where `app.config.js` was: it is a normal, non-deferred script and must run
   before the theme snippet that follows it.
5. Asset URLs in `index.html` are relative. If the page URL is not the copied folder (route `/app`,
   files under `/static/erp-next/`), prefix them while serving the file. Do **not** use a `<base>`
   element: the sidebar uses `#/page` links, which a base URL would turn into navigation away from
   the page.
6. Version the asset URLs on each release, or serve them with revalidation (see "Asset versioning"
   in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## 5. Connect the data

One provider per entity, in this order of preference:

1. the project's existing endpoints, adapted with
   `Crm.data.rest({ baseUrl, headers, buildQuery, mapList, mapRecord, capabilities })`;
2. new, thin endpoints that follow the default wire format in [docs/BACKEND.md](docs/BACKEND.md),
   when the existing API lacks server paging, totals or sorting (after the user approved them);
3. a hand-written provider object for GraphQL, RPC or anything else.

Rules:

- `list` returns only the requested page: `{ rows, total, filtered }`. Never load a whole large
  table into the browser to page it there.
- Errors use HTTP statuses: `403`, `404`, `409`/`412` for a conflict, `422` with
  `{ message, errors: { field: message } }` for validation.
- Send a revision (an `ETag`, or a `revision` field) and check `If-Match` on writes, so two people
  editing the same record get a conflict instead of silently overwriting each other.
- On the server: check permissions on every endpoint, allow-list the sortable and filterable fields,
  accept only editable fields in a patch, and require the CSRF token on writes.
- Money, totals, taxes, counts and stock are computed by the server and returned with the record.
  The interface shows them read-only and never recalculates them.
- `capabilities`, `readonly` and `actions[].visible/enabled` mirror the server's permissions in the
  interface. They are not the security; the server is.
- An entity that is not connected yet uses `Crm.data.unavailable()`. Never ship `Crm.data.memory`
  or demo data.

## 6. Describe each entity as a module

- Start each entity from a copy of `modules/customers.js` and fill in the columns, filters,
  `defaultSort`, identity, sections and field types, `createFields`, actions and `statuses`
  ([docs/MODULES.md](docs/MODULES.md)). Add its `<script defer>` line after `src/app.js` in
  `index.html`, then add it to `navigation` and `dock`.
- Write labels as `{ en, fr }` objects. `node scripts/check.mjs` only knows the shared keys in
  `src/core/i18n.js`, so prefer label objects to new `t('…')` keys in modules.
- Dashboards and other full-width pages: follow "Custom pages" in [docs/MODULES.md](docs/MODULES.md).
- If a screen needs something the shared components cannot do, do not fork a component and do not
  add page-specific CSS. Add the capability generically in `src/`, built on tokens and kept small,
  and list it in your report as a change to bring back into ERP Next. Otherwise the next update
  overwrites it and the next project misses it.

## 7. Apply the brand

- `brand` in the configuration: `name`, `product`, `workspace` and `logo`.
- Colors: change only the values at the top of `src/styles/tokens.css` (`--accent`, `--nav`,
  `--brand-gradient`…) and keep the dark block in step. Check text contrast of at least 4.5:1 in
  both themes. These values belong to the project and are kept when updating.
- Logo: a single-colour SVG, used as a mask and tinted by `--brand-gradient`.
- If the project already has its own design system that conflicts with ERP Next's, ask the user
  which one wins before mixing them.

## 8. Verify before reporting done

Static checks:

- `node <temp-folder>/scripts/check.mjs <copied-folder>` passes;
- the target project's own tests and linters pass.

In the browser, signed in as a test user of the project. Test an administrator **and** a user
with restricted permissions.

- [ ] The page opens only when signed in. The API refuses requests without a session.
- [ ] The console has no errors. The network panel shows no third-party host, every API call is
      authenticated, and writes carry the CSRF token.
- [ ] For each module:
  - list, search, filters, sorting and paging, with counts matching the server;
  - opening records and editing them;
  - saving, and a server validation error shown on its field;
  - a conflict: edit the same record in two browser tabs; the second save offers a reload and keeps
    the draft;
  - read-only records, creation, and every action.
- [ ] With the restricted user, hidden or disabled actions match the server's permissions. A
      forbidden write returns `403` and the interface shows the error.
- [ ] Money and totals equal what the existing system shows for the same records.
- [ ] 375, 768, 1024 and 1440 px wide; light and dark themes; keyboard only (`Tab`, `Ctrl/⌘ K`,
      `Alt+Arrow` on tabs, `Escape`); reduced motion.

Report what you could not verify, and why.

## 9. Record the adoption and keep it updatable

Add an `ERP-NEXT.md` file, or a section in the project's documentation, recording:

- the template repository and commit;
- the mode;
- the copied folder and where the configuration is printed;
- the modules and their providers;
- any changes made in `src/` that should go back into ERP Next.

To update later:

1. Clone the new template version.
2. Compare its `src/` and `assets/` with the recorded commit.
3. Copy them over, re-apply the project's token values, and run step 8 again.

These files belong to the project and are kept when updating:

- the printed configuration;
- `modules/`;
- `assets/logo.svg`;
- the token values.

## Stop and ask the user when

- the repository cannot be cloned (no access);
- the project needs mode C, or has its own design system that conflicts;
- backend endpoints must be added or changed;
- an existing behavior would change: money calculations, permissions, data, or existing pages and
  URLs being removed;
- anything would be deployed to production.
