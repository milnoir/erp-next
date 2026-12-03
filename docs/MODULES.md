# Adding a module

A **module** is one entity of your ERP (customers, invoices, products, employees…). It describes
content only: columns, filters, record sections, actions and a data provider. The shell, list,
table, tabs, editor, feedback and motion are shared and must not be re-implemented per module.

## 1. Create the file

Copy [`modules/customers.js`](../modules/customers.js) to `modules/suppliers.js` and register it in
[`index.html`](../index.html) after `src/app.js`:

```html
<script defer src="modules/suppliers.js"></script>
```

Add it to the sidebar in [`app.config.js`](../app.config.js):

```js
navigation: [
  { group: { en: 'Purchasing', fr: 'Achats' }, icon: 'truck', children: [{ module: 'suppliers' }] },
],
```

## 2. Minimal definition

```js
Crm.app.registerModule({
  id: 'suppliers',                                  // URL: #/suppliers and #/suppliers/42
  label: { en: 'Suppliers', fr: 'Fournisseurs' },   // page title and navigation
  itemLabel: { en: 'Supplier', fr: 'Fournisseur' }, // "New supplier"
  icon: 'truck',                                    // Font Awesome name without "fa-"
  provider: Crm.data.rest({ baseUrl: '/api/suppliers' }),
  title: (row) => row.name,
  columns: [{ key: 'name', label: { en: 'Name', fr: 'Nom' }, width: 240, sortable: true }],
  sections: [
    { id: 'main', title: { en: 'Supplier', fr: 'Fournisseur' }, fields: [
      { key: 'name', label: { en: 'Name', fr: 'Nom' }, required: true, span: 2 },
    ] },
  ],
});
```

Labels accept a string or a `{en, fr, …}` object. Anything you print in HTML must go through
`Crm.dom.esc()`.

## 3. Definition reference

| Key | Type | Purpose |
|---|---|---|
| `id` | string | Unique id, used in URLs and stored preferences. |
| `label`, `itemLabel`, `icon` | label, label, string | Navigation, page title, creation title. |
| `provider` | provider | Data access; see [BACKEND.md](BACKEND.md). Required. |
| `title(row)`, `subtitle(row)` | functions | Tab label, search results, default card. |
| `card(row)` | → `{title, subtitle, line, aside}` | Compact list card. `line` is HTML (badges), `aside` plain text (right aligned). |
| `columns` | array | Table columns (below). The first column is pinned and opens the record. |
| `filters` | `[{key, label, options: [{value, label}]}]` | Toolbar selects, sent to `provider.list` as `filters`. |
| `defaultSort` | `{key, dir}` | Initial sort. |
| `defaultView` | `'cards' \| 'table'` | Initial collection display. |
| `pageSize` | number | Initial rows per page (10, 25, 50, 100). |
| `identity(row)` | → `{title, subtitle, initials, badges: [html], facts: [{label, value \| html}]}` | Record header card. |
| `sections` | array | Record body (below). |
| `createFields`, `createDefaults` | fields, object | Creation dialog. Defaults to the required section fields. Values are sent to `provider.create`. |
| `actions` | array | Menu actions (below). |
| `statuses` | object | Optional status map other modules may reuse with `Crm.collection.badge`. |
| `layout` | `{width, swapped, mode}` | Default pane geometry for this page. |

### Columns

```js
{ key: 'total', label: 'Total', width: 120, align: 'right', sortable: true,
  render: (row) => `<span class="tabular">${Crm.dom.esc(Crm.record.formatMoney(row.total))}</span>`,
  text: (row) => row.total }   // plain value for CSV export
```

`sortable` only shows a sort button when the provider declares the key in `capabilities.sort`.

### Sections and fields

```js
{ id: 'billing', title: 'Billing', wide: false, fields: [ /* field */ ] }
{ id: 'history', title: 'History', wide: true, render: (row, entry) => '<p>…</p>' } // custom, read-only
```

| Field `type` | Control | Notes |
|---|---|---|
| `text` (default), `email`, `tel`, `url` | `<input>` | `maxlength`, `pattern`, `placeholder`, `autocomplete`, `inputmode`. |
| `number` | `<input type=number>` | `min`, `max`, `step`; saved as a number. |
| `date` | `<input type=date>` | ISO `YYYY-MM-DD`. Displayed with the locale's medium date. |
| `select` | `<select>` | `options: [{value, label}]` (can be a getter for dynamic lists). |
| `textarea` | `<textarea>` | `rows`, `maxlength`. |
| `switch` | labelled `role="switch"` checkbox | Boolean. |
| `money` | read-only | Formatted with `currency` or `CrmConfig.currency`. Money is computed by the server. |
| `relation` | read-only link | `module`, `labelKey`: opens the related record as a tab in the current page. |

Common options: `label`, `required`, `readonly`, `span: 2` (full row), `hint`,
`validate(value, values) → message | ''`. A record with `readonly: true` (from the provider)
shows a banner and no editable control.

### Actions

```js
actions: [
  { id: 'approve', label: 'Approve', icon: 'check', scope: 'record',        // 'row', 'record' or both (omit)
    enabled: (row) => row.status === 'pending', visible: (row) => true, danger: false,
    async run(row, ctx) {
      if (!(await ctx.confirm({ title: 'Approve this order?', confirmLabel: 'Approve' }))) return;
      await provider.update(row.id, { status: 'approved' }, { revision: row.revision });
      await ctx.refresh(row.id);   // re-read the open record
      ctx.reload();                // refresh the collection
      ctx.toast('Approved');
    } },
  { id: 'delete', label: 'Delete', icon: 'trash', danger: true, run: (row, ctx) => ctx.remove(row) },
]
```

`ctx` gives: `open(moduleId, id)`, `reload()`, `refresh(id)`, `remove(row)` (confirm + delete +
close tabs), `create(values)`, `confirm(...)`, `toast(...)`, `t(key)` and `module`.
Actions must call the provider and show success only after it resolved.

## 4. Pages without a backend yet

Register the page with `provider: Crm.data.unavailable()`. It appears in navigation and shows an
explicit "Not connected yet" state; nothing is shown or saved. See
[`modules/invoices.js`](../modules/invoices.js).

## 5. Custom pages (dashboards, planners)

Full-width pages such as dashboards are the one accepted layout exception. Build them with the same
tokens, `.card`, `.button`, `.crm-segments`, `.badge` and feedback helpers; put the page in its own
module file and keep data access in a provider. Avoid creating a second table, tab strip or picker.

## 6. Translations

Interface strings are in [`src/core/i18n.js`](../src/core/i18n.js). To add a language, copy the
`en` block, translate every key and add the code to the dictionary; it then appears in the account
menu. Modules use `{en, fr, …}` label objects, or `Crm.i18n.extend('de', { … })` for their own keys.
`npm run check` reports missing keys.
