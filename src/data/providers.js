/* Data providers: the only place that talks to a backend. Components never fetch directly.

   Provider contract (every method is async; reject with Crm.data.ProviderError on failure):
     capabilities: { create, update, remove: boolean, sort: string[] (server-sortable keys) }
     list({start, length, search, filters, sort: {key, dir}}, {signal}) -> {rows, total, filtered}
       total/filtered are real server counts. Never filter one fetched page as if it were the dataset.
     get(id, {signal})            -> record  (record.revision enables conflict checks; record.readonly locks editing)
     create(values)               -> record  (the server-confirmed record, with its id)
     update(id, patch, {revision})-> record  (reject with status 409 when the revision is stale)
     remove(id)                   -> void
     search(query, {limit, signal}) -> rows  (optional; global header search) */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});

  class ProviderError extends Error {
    constructor(message, { status = 0, code = '', details = null } = {}) {
      super(message);
      this.name = 'ProviderError';
      this.status = status;
      this.code = code || (status === 409 || status === 412 ? 'conflict' : status === 403 ? 'forbidden' : status === 404 ? 'not_found' : status === 422 ? 'invalid' : '');
      this.details = details;
    }
  }

  const clone = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));
  const wait = (ms, signal) => new Promise((resolve, reject) => {
    if (!ms) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });

  /**
   * In-memory provider for demos, prototypes and tests. Data lives in the page and resets on reload.
   * options: { searchFields: string[], latency: ms (demo only), idPrefix, readonly: id => boolean,
   *            computed: record => record (derived values computed on every read, like a server would) }
   */
  function memory(seed, options = {}) {
    const { searchFields = ['name'], latency = 0, readonly = () => false, computed = (record) => record } = options;
    let rows = seed.map((row) => ({ revision: 1, ...clone(row) }));
    let nextId = rows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;
    const normalize = Crm.dom.normalize;
    const find = (id) => rows.find((row) => String(row.id) === String(id));
    const view = (row) => computed(clone(row));
    const decorate = (row) => { const record = view(row); return { ...record, readonly: Boolean(readonly(record)) }; };

    function matches(row, search, filters) {
      if (search) {
        const words = normalize(search).split(/\s+/).filter(Boolean);
        const haystack = normalize(searchFields.map((key) => row[key]).join(' '));
        if (!words.every((word) => haystack.includes(word))) return false;
      }
      return Object.entries(filters || {}).every(([key, value]) => value === '' || value == null || String(row[key]) === String(value));
    }

    return {
      capabilities: { create: true, update: true, remove: true, sort: options.sortable || Object.keys(seed[0] || {}) },
      async list({ start = 0, length = 25, search = '', filters = {}, sort = null } = {}, { signal } = {}) {
        await wait(latency, signal);
        let result = rows.map(view).filter((row) => matches(row, search, filters));
        if (sort?.key) {
          const dir = sort.dir === 'desc' ? -1 : 1;
          result = [...result].sort((a, b) => {
            const x = a[sort.key], y = b[sort.key];
            if (typeof x === 'number' && typeof y === 'number') return (x - y) * dir;
            return String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true, sensitivity: 'base' }) * dir;
          });
        }
        return { rows: result.slice(start, start + length).map((row) => ({ ...row, readonly: Boolean(readonly(row)) })), total: rows.length, filtered: result.length };
      },
      async get(id, { signal } = {}) {
        await wait(latency, signal);
        const row = find(id);
        if (!row) throw new ProviderError('Record not found', { status: 404 });
        return decorate(row);
      },
      async create(values) {
        await wait(latency);
        const row = { ...clone(values), id: nextId++, revision: 1 };
        rows.unshift(row);
        return decorate(row);
      },
      async update(id, patch, { revision } = {}) {
        await wait(latency);
        const row = find(id);
        if (!row) throw new ProviderError('Record not found', { status: 404 });
        if (readonly(view(row))) throw new ProviderError('Read only', { status: 403 });
        if (revision != null && revision !== row.revision) throw new ProviderError('Revision conflict', { status: 409 });
        Object.assign(row, clone(patch), { revision: row.revision + 1 });
        return decorate(row);
      },
      async remove(id) {
        await wait(latency);
        const before = rows.length;
        rows = rows.filter((row) => String(row.id) !== String(id));
        if (rows.length === before) throw new ProviderError('Record not found', { status: 404 });
      },
      async search(query, { limit = 5, signal } = {}) {
        return (await this.list({ start: 0, length: limit, search: query }, { signal })).rows;
      },
      /** Demo helper: every record as the server would return it (used by demo joins). */
      all: () => rows.map(view),
      /** Demo helper: stored rows without derived values (safe inside another provider's `computed`). */
      snapshot: () => rows.map(clone),
      /** Demo helper: change a record as another user would, to exercise conflict handling. */
      touch(id, patch = {}) { const row = find(id); if (row) Object.assign(row, patch, { revision: row.revision + 1 }); },
    };
  }

  /**
   * REST provider. Default wire format (adapt with the map* options instead of changing components):
   *   GET    {baseUrl}?start=0&length=25&search=&sort=name&dir=asc&filter[status]=active -> {rows, total, filtered}
   *   GET    {baseUrl}/{id}   -> record (an ETag header, if present, becomes record.revision)
   *   POST   {baseUrl}        -> created record
   *   PATCH  {baseUrl}/{id}   (If-Match: revision) -> updated record; 409/412 means conflict
   *   DELETE {baseUrl}/{id}   -> 204
   */
  function rest(options) {
    const {
      baseUrl, headers = () => ({}), credentials = 'same-origin',
      capabilities = { create: true, update: true, remove: true, sort: [] },
      mapList = (json) => ({ rows: json.rows ?? json.data ?? [], total: json.total, filtered: json.filtered ?? json.total }),
      mapRecord = (json) => json.data ?? json,
      buildQuery = defaultQuery,
    } = options;

    async function request(path, { method = 'GET', body, signal, extraHeaders = {} } = {}) {
      let response;
      try {
        response = await fetch(`${baseUrl}${path}`, {
          method, credentials, signal,
          headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await headers()), ...extraHeaders },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw new ProviderError(Crm.i18n.t('error.network'), { status: 0, code: 'network' });
      }
      const text = await response.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = null; }
      if (!response.ok) {
        throw new ProviderError(json?.message || json?.error || response.statusText || Crm.i18n.t('error.unknown'), { status: response.status, code: json?.code, details: json?.errors });
      }
      return { json, response };
    }

    const withRevision = (record, response) => {
      const etag = response.headers.get('ETag');
      return etag && record && record.revision == null ? { ...record, revision: etag } : record;
    };

    return {
      capabilities,
      async list(query, { signal } = {}) {
        const { json } = await request(`?${buildQuery(query)}`, { signal });
        const result = mapList(json);
        if (!Number.isFinite(result.total) || !Number.isFinite(result.filtered)) {
          throw new ProviderError('The server did not return total/filtered counts.', { code: 'contract' });
        }
        return result;
      },
      async get(id, { signal } = {}) {
        const { json, response } = await request(`/${encodeURIComponent(id)}`, { signal });
        return withRevision(mapRecord(json), response);
      },
      async create(values) {
        const { json, response } = await request('', { method: 'POST', body: values });
        return withRevision(mapRecord(json), response);
      },
      async update(id, patch, { revision } = {}) {
        const { json, response } = await request(`/${encodeURIComponent(id)}`, {
          method: 'PATCH', body: patch, extraHeaders: revision != null ? { 'If-Match': String(revision) } : {},
        });
        return withRevision(mapRecord(json), response);
      },
      async remove(id) { await request(`/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
      async search(query, { limit = 5, signal } = {}) {
        return (await this.list({ start: 0, length: limit, search: query, filters: {}, sort: null }, { signal })).rows;
      },
    };
  }

  function defaultQuery({ start = 0, length = 25, search = '', filters = {}, sort = null } = {}) {
    const params = new URLSearchParams({ start, length });
    if (search) params.set('search', search);
    if (sort?.key) { params.set('sort', sort.key); params.set('dir', sort.dir || 'asc'); }
    Object.entries(filters || {}).forEach(([key, value]) => { if (value !== '' && value != null) params.set(`filter[${key}]`, value); });
    return params.toString();
  }

  /** Placeholder for pages without a backend yet: every call fails explicitly, nothing pretends to work. */
  function unavailable() {
    const fail = async () => { throw new ProviderError(Crm.i18n.t('module.unavailable'), { code: 'unavailable' }); };
    return { capabilities: { create: false, update: false, remove: false, sort: [] }, list: fail, get: fail, create: fail, update: fail, remove: fail, unavailable: true };
  }

  Crm.data = { ProviderError, memory, rest, unavailable, defaultQuery };
})();
