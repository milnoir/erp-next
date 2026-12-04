# ERP Next demo

The real CRM Next interface from Triplan CRM v2, with synthetic data and no brand identity. Use it
to see the ERP Next style and behaviors, or to show them to someone before a kickoff.

```powershell
npm start
```

Then open <http://127.0.0.1:5190/>. It needs Python 3 (standard library only). `npm start -- --port 5191`
picks another port.

## What you see

- Tasks, task types, a dashboard, private and business contacts, users, the menu editor, my
  profile and my calendar: the generic modules from [modules.json](../modules.json).
- The same components and behaviors as Triplan CRM v2: tables, filters, record tabs, the record
  editor, the create menu, the task center, the account menu, light and dark mode, the mobile dock.
- A neutral palette and mark: no Triplan colours, logo or name.

Everything runs locally on `127.0.0.1`. Changes are kept in memory and lost when the server stops.

## How it works

The demo does not copy or re-implement CRM Next. [`serve.py`](serve.py) runs Triplan's own preview
server from the mirror (`upstream/triplan/assets/crm-next/`, `upstream/triplan/scripts/`), and only
changes presentation on the way out:

- [`neutral.css`](neutral.css), loaded last, replaces the colour tokens and the logo, and hides
  the sidebar menu until CRM Next has drawn the demo menu (the bundle's markup holds Triplan's
  own menu until its last script runs);
- the page heading gets the demo title in the markup, so it never shows « Leads » while loading;
- hard-coded teal and navy in the bundle's stylesheets and scripts become greys of the same
  lightness;
- the page configuration gets the demo navigation, user, titles and create menu;
- the menu editor's saved menus and page catalogue list only the demo modules.

The mirror is never modified, so `npm run sync` brings Triplan's latest CRM Next into the demo. When
a sync changes the markup the demo relies on, the server prints `demo: markup pattern no longer
matches …`; adapt `serve.py`.

## Limits

- Sample records come from Triplan's fixtures. Some still mention trips: the calendar shows trip
  editions, the dashboard shows lead and sales figures, and some tasks link to a lead. ERP Next's
  own calendar and dashboards come in later phases (see [ROADMAP.md](../ROADMAP.md)).
- Triplan's own pages (leads, editions, destinations…) are not in the menu, but they still open by
  URL.
- The media library has no sample photos.
- The text is French only until the translation layer (ROADMAP phase 3).
