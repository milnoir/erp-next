# Connecting a backend

Components never call `fetch`. Each module receives a **provider**: an object with a small set of
async methods. Swap the demo `Crm.data.memory(...)` for a real provider and nothing else changes.

## Provider contract

```js
{
  capabilities: { create: true, update: true, remove: true, sort: ['name', 'date'] },

  // Collection page. total = all records the user may see; filtered = after search/filters.
  async list({ start, length, search, filters, sort: { key, dir } | null }, { signal }) {
    return { rows: [...], total: 1234, filtered: 87 };
  },
  async get(id, { signal }) { return { id, ..., revision: 'etag-or-number', readonly: false }; },
  async create(values) { return createdRecordWithId; },
  async update(id, patch, { revision }) { return updatedRecord; }, // reject 409 if revision is stale
  async remove(id) {},
  async search(query, { limit, signal }) { return rows; },       // optional: header search
}
```

Rules the UI relies on:

- **Server paging.** `list` returns one page plus real `total` and `filtered` counts. Never return
  a single fetched page as if it were the whole dataset; never invent a count. Missing counts are an
  error, shown with a retry.
- **Patches.** `update` receives only the fields the user changed and that the module declares
  editable. Untouched fields must be preserved by the server.
- **Server-computed values.** Totals, prices, balances, statuses derived from rules and permissions
  come back in the record. The UI displays them; it does not compute them.
- **Optimistic concurrency.** When `get` returns `revision`, it is sent back with `update`. Reject a
  stale revision with status `409` (or `412`). The user then sees "changed elsewhere", reloads, keeps
  their draft on top of the new data and saves again.
- **Read-only records.** Return `readonly: true` when the current user may not edit the record.
  Enforce the same rule on the server.
- **Errors.** Reject with `new Crm.data.ProviderError(message, { status, code, details })`.
  `status 422` with `details: { field: 'message' }` shows messages next to the fields.
- **Abort.** `list`, `get` and `search` receive an `AbortSignal`; newer requests supersede older
  ones and late answers are ignored.
- **Capabilities.** Set `create`, `update` or `remove` to `false` to hide or disable those paths.
  Only keys listed in `capabilities.sort` get a sort button.

## REST provider

```js
provider: Crm.data.rest({
  baseUrl: '/api/customers',
  credentials: 'same-origin',                      // send the session cookie
  headers: () => ({ 'X-CSRF-Token': window.CrmConfig.csrfToken }),
  capabilities: { create: true, update: true, remove: true, sort: ['name', 'created'] },
}),
```

Default wire format:

| Call | Request | Response |
|---|---|---|
| list | `GET /api/customers?start=0&length=25&search=acme&sort=name&dir=asc&filter[status]=active` | `200 {"rows": [...], "total": 1234, "filtered": 87}` |
| get | `GET /api/customers/42` | `200 {record}`; an `ETag` header becomes `revision` |
| create | `POST /api/customers` with JSON values | `201 {record}` |
| update | `PATCH /api/customers/42` with the JSON patch and `If-Match: <revision>` | `200 {record}`, `409/412` on conflict, `422 {"message", "errors": {field: msg}}` |
| remove | `DELETE /api/customers/42` | `204` |

Different API shape? Keep the components untouched and adapt with options:

```js
Crm.data.rest({
  baseUrl: '/odata/Customers',
  buildQuery: ({ start, length, search, sort }) => new URLSearchParams({ $skip: start, $top: length, $count: 'true', ...(search ? { $search: search } : {}), ...(sort ? { $orderby: `${sort.key} ${sort.dir}` } : {}) }),
  mapList: (json) => ({ rows: json.value, total: json['@odata.count'], filtered: json['@odata.count'] }),
  mapRecord: (json) => json,
});
```

Or write a provider by hand (GraphQL, JSON-RPC, Odoo, SAP…): any object with the contract above.

## Authentication and the signed-in user

The template has no login screen: authentication belongs to the backend that serves it.

1. Protect the page and the API with your existing session (cookie) or SSO.
2. Print the configuration with the real user instead of shipping `app.config.js` as-is:

```php
<?php $crm = ['user' => ['name' => $user->name, 'role' => 'Sales', 'logoutUrl' => '/logout'], 'csrfToken' => csrf_token()]; ?>
<script>
  window.CrmConfig = Object.assign({}, window.CrmConfig,
    <?= json_encode($crm, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) ?>);
</script>
```

   Always JSON-encode server values into the script (`json_encode` with `JSON_HEX_TAG`, Django's
   `json_script`, or `JSON.stringify(config).replace(/</g, '\u003c')` in Node); never paste them
   between quotes, where a name containing `"` or `</script>` would break the page.

3. Send the CSRF token on writes through `headers`. Keep permissions on the server; use
   `readonly`, `capabilities` and `actions[].visible/enabled` only to reflect them in the UI.

## Server-side examples

**Express (Node)**

```js
const SORTABLE = ['name', 'created'];                           // never sort or filter on raw input
app.get('/api/customers', async (req, res) => {
  const { start = 0, length = 25, search = '', sort, dir } = req.query;
  const where = buildWhere(search, req.query.filter);           // your query builder, allow-listed fields only
  const order = SORTABLE.includes(sort) ? { [sort]: dir === 'desc' ? 'desc' : 'asc' } : {};
  const [rows, total, filtered] = await Promise.all([
    db.customers.find(where).sort(order).skip(+start).limit(Math.min(+length || 25, 100)),
    db.customers.count({}), db.customers.count(where),
  ]);
  res.json({ rows, total, filtered });
});
app.patch('/api/customers/:id', async (req, res) => {
  const current = await db.customers.get(req.params.id);
  if (req.get('If-Match') && req.get('If-Match') !== String(current.revision)) return res.status(409).json({ message: 'Changed elsewhere' });
  res.json(await db.customers.update(req.params.id, pickEditable(req.body), current.revision + 1));
});
```

**Laravel**

```php
Route::get('/api/customers', function (Request $r) {
    $filterable = ['status', 'country'];                         // allow-lists: never use request keys as columns
    $sortable = ['name', 'created_at'];
    $q = Customer::query()->when($r->search, fn ($q, $s) => $q->where('name', 'like', "%$s%"));
    foreach (array_intersect_key((array) $r->input('filter', []), array_flip($filterable)) as $k => $v) $q->where($k, $v);
    $filtered = (clone $q)->count();
    if (in_array($r->sort, $sortable, true)) $q->orderBy($r->sort, $r->dir === 'desc' ? 'desc' : 'asc');
    return ['rows' => $q->skip((int) $r->start)->take(min((int) $r->length ?: 25, 100))->get(), 'total' => Customer::count(), 'filtered' => $filtered];
});
```

**Django REST framework**: return `{"rows": serializer.data, "total": qs_all.count(), "filtered": qs.count()}`
from a `ListAPIView` with `start`/`length` slicing, and compare `If-Match` against a `revision`
column in `partial_update`.

**WordPress**: register routes with `register_rest_route`, check capabilities in
`permission_callback`, and pass `wp_create_nonce('wp_rest')` as `X-WP-Nonce` in `headers`.

## Demo data

`modules/demo-data.js` and `Crm.data.memory` exist for demos, prototypes and tests. The memory
provider keeps data in the page, simulates latency (`latency`), read-only rules (`readonly`),
server-derived fields (`computed`) and revisions. Remove the demo file and the `latency` option
before production, and set `environment` to `''` in the configuration.
