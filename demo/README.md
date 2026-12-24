# ERP Next demo

The plugin starter's CRM, exactly as a new project gets it at kickoff, with synthetic data. Use it to
see the ERP Next style and behaviors, or to show them to someone before a kickoff.

```powershell
npm start
```

Then open <http://127.0.0.1:5190/>. It needs Node 18+ and Python 3 (standard library only).
`npm start -- --port 5191` picks another port.

## What you see

- The home page, a dashboard, contacts, the agenda, tasks and task types, users and roles, the menu
  editor, my profile and my calendar: the generic modules from [modules.json](../modules.json).
- The same components and behaviors as Triplan CRM v2: tables, filters, record tabs and their
  groups, the record editor, the task center, the account menu, light and dark mode, French and
  English (`?locale=en`), the mobile dock.
- The starter's neutral palette and mark (`kit/assets/crm-next/app.css`): no Triplan colours, logo or
  name.

With `npm start`, everything runs locally on `127.0.0.1`. Changes are kept in memory and lost when the server stops.

## How it works

[`scripts/demo.mjs`](../scripts/demo.mjs) assembles the starter like a kickoff: `scripts/apply-kit.mjs`
with [tests/starter/values.json](../tests/starter/values.json) (every generic module), named
« ERP Next », into the Git-ignored `.starter/demo/`. It then runs that project's own preview,
`scripts/preview-crm-next.py`: Triplan's portable preview server, copied from the mirror, with the
starter's application module `scripts/crm_next_application.py` (brand, page titles, the « Créer »
menu, phone country codes, an example dashboard).

Nothing is restyled on the way out: the demo shows what the kit produces. A change to the kit's
`app.css`, `app.js` or preview application shows at the next `npm start`, and `npm run sync` brings
Triplan's latest CRM Next into it.

## Public demo on Hostinger

Open the dashboard in [French](https://hearty-cyan-weasel-34.hostingersite.com/)
or [English](https://hearty-cyan-weasel-34.hostingersite.com/?locale=en).
To restore the original sample records, add `?reset=1` to the demo URL in the same tab.
Only enter fictitious information.

The [public build](public/build.py) assembles the same all-module starter. The browser
runs its Python sample handlers in a dedicated worker with Pyodide. Contacts, tasks
and agenda edits stay in the tab's session storage across page loads. A fresh session
starts with the original fixtures. The demo has no WordPress connection, server-side
record storage or live email. The first visit downloads the Python runtime.

### Build and verify

From the ERP Next root with Node 18+ and Python 3.9+ on the path, run `npm ci` then
`npm run test:demo`. The test builds the site and checks the French and English shells,
their assets, isolation between two visitors and opening a created contact on a new page.
`npm run build:demo` does only the build.

The printed archive `.starter/live/erp-next_YYYYMMDD_HHMMSS.zip` contains only
`.starter/live/site/`, with `index.html` and `.htaccess` at its root. Keep the assembled
project, repository and local Hostinger settings out of the web root.

For an approved update, compare the live `/release.json` with the built site's
`release.json`. Skip a matching build. Use Hostinger's static archive deployment
only on the dedicated demo site. After the deployment job succeeds, check the published
release, dashboard, English contacts list and the isolation of a test edit in two
independent browser sessions.

## Limits

- Sample tasks, users, contacts and calendar entries come from Triplan's module fixtures. Some still mention
  Triplan's records (leads, trip editions), covered by Triplan #1303.
- The dashboard chart colours are fixed in CRM Next (`dashboard-charts.js`) and start with Triplan's
  teal until Triplan reads them from tokens.
- The media library has no sample photos.
- After a reload with `npm start`, the records of a saved tab group show their kind and number until
  they are opened: Triplan's preview gives no names. In WordPress, the modules give the names of
  tasks, task types, contacts, users and roles.
- In the public demo, groups of open tabs last until another page opens: each page starts from the
  settings of its build.
