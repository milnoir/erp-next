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
- The same components and behaviors as Triplan CRM v2: tables, filters, record tabs, the record
  editor, the task center, the account menu, light and dark mode, French and English
  (`?locale=en`), the mobile dock.
- The starter's neutral palette and mark (`kit/assets/crm-next/app.css`): no Triplan colours, logo or
  name.

Everything runs locally on `127.0.0.1`. Changes are kept in memory and lost when the server stops.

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

## Limits

- Sample tasks, users, contacts and calendar entries come from Triplan's module fixtures. Some still mention
  Triplan's records (leads, trip editions).
- The dashboard chart colours are fixed in CRM Next (`dashboard-charts.js`) and start with Triplan's
  teal until Triplan reads them from tokens.
- The media library has no sample photos.
