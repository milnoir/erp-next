/* Transport rates pivot: provider × destination × capacity, one saved rate per cell (#865);
   header search and per-destination applicability from the cell menu (#870); rate dates (#877);
   cheapest rate in green and rates above the destination budget in red (#890); a Budget line, dated like the rates (#916),
   editable by administrators (#900). */
(() => {
  'use strict';
  const LABELS = { provider: 'Transporteur', destination: 'Destination', capacity: 'Capacité' };
  const FORMULAS = { fixed: 'Fixe', conditional: 'Conditionnel', invalid: 'Illisible' };
  const SLOTS = ['rows', 'columns', 'filter'];
  // The destination budget (#900) as a pseudo-transporteur: id 0 never matches a post.
  const BUDGET = Object.freeze({ id: 0, name: 'Budget destination', perPerson: false });
  const PREF = 'transportPriceGrid';
  const STATUSES = { draft: 'brouillon', private: 'privée', pending: 'en attente', future: 'planifiée' };
  // Recovery hints of the classic status line; another shell can present the same states itself.
  const HINTS = { 'save-error': ' Votre saisie est conservée : utilisez Reprendre dans la cellule.', 'load-error': ' Utilisez Actualiser pour réessayer.' };
  const money = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 });
  // Rate dates (#877): short under the amount, full in the title and the accessible name.
  const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  const longDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const same = (left, right) => (left === '' ? '' : Number(left).toFixed(2)) === (right === '' ? '' : Number(right).toFixed(2));
  const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Amounts have at most two decimals: compare them in cents.
  const cents = value => Math.round(Number(value) * 100);

  /**
   * Each word filters the axis whose headers contain it ("faziou 20" keeps the Faziou row and
   * the 20 places column); an axis no word matches stays whole; a word matching nothing is a miss.
   */
  function searchAxes(rows, columns, query) {
    const terms = fold(query).split(/\s+/).filter(Boolean);
    if (!terms.length) return { rows, columns, miss: false };
    // A pinned item (the Budget line, #900) never matches and is never filtered out.
    const hits = list => terms.filter(term => list.some(item => !item.pinned && fold(item.label).includes(term)));
    const keep = (list, used) => used.length ? list.filter(item => item.pinned || used.some(term => fold(item.label).includes(term))) : list;
    const rowTerms = hits(rows), columnTerms = hits(columns);
    return { rows: keep(rows, rowTerms), columns: keep(columns, columnTerms), miss: terms.some(term => !rowTerms.includes(term) && !columnTerms.includes(term)) };
  }

  function normalizeLayout(value) {
    const dimensions = Object.keys(LABELS);
    const rows = dimensions.includes(value?.rows) ? value.rows : 'provider';
    const columns = dimensions.includes(value?.columns) && value.columns !== rows ? value.columns : ['capacity', 'destination', 'provider'].find(dimension => dimension !== rows);
    return { rows, columns, filter: dimensions.find(dimension => dimension !== rows && dimension !== columns), value: Number(value?.value) > 0 ? Number(value.value) : 0 };
  }

  /** Choosing a dimension already used by another slot swaps the two slots. */
  function assign(layout, slot, dimension) {
    const next = { ...layout };
    const other = SLOTS.find(key => key !== slot && next[key] === dimension);
    if (other) next[other] = layout[slot];
    next[slot] = dimension;
    if (next.filter !== layout.filter) next.value = 0;
    return next;
  }

  const prefs = () => (typeof userPrefs === 'object' && userPrefs) || (typeof window.userPrefs === 'object' && window.userPrefs) || null;
  const storageKey = () => `triplan:${typeof currentUser === 'undefined' ? '' : currentUser}:${PREF}`;
  function readLayout() {
    if (prefs()?.[PREF]) return normalizeLayout(prefs()[PREF]);
    try { return normalizeLayout(JSON.parse(window.localStorage?.getItem(storageKey()) || 'null')); } catch (_) { return normalizeLayout(null); }
  }
  function writeLayout(layout) {
    const all = prefs();
    if (all) { all[PREF] = layout; if (typeof scheduleAdminUserPrefsSync === 'function') scheduleAdminUserPrefsSync(); }
    try { window.localStorage?.setItem(storageKey(), JSON.stringify(layout)); } catch (_) { /* Preferences stay in memory. */ }
  }

  async function defaultRequest(operation, input = null) {
    const body = new URLSearchParams({ action: 'triplan_transport_price_grid', nonce: window.triplanAdminData?.nonce || '', operation });
    if (input) body.set('input', JSON.stringify(input));
    const response = await fetch(new URL('/wp-admin/admin-ajax.php', window.location.origin), { method: 'POST', credentials: 'same-origin', body });
    let result;
    try { result = await response.json(); } catch (_) { throw new Error('Réponse indisponible. Réessayez.'); }
    if (!response.ok || !result?.success) throw new Error(result?.data?.message || 'Impossible d’enregistrer ce tarif.');
    return result.data;
  }

  /**
   * `notify({kind, message, error})` replaces the status line (kinds: loading, ready, empty, saved,
   * save-error, apply-error, load-error); `onRender` runs after each table render, e.g. to refresh enhanced selects.
   */
  function mount(root, { request = defaultRequest, layout: initialLayout = readLayout(), onLayout = writeLayout, notify: report = null, onRender = null } = {}) {
    const q = selector => root.querySelector(selector);
    const table = q('[data-grid-table]'), status = q('[data-grid-status]'), filter = q('[data-grid-filter]');
    const menu = q('[data-grid-config]'), toggle = q('[data-grid-config-toggle]');
    const searchInput = q('[data-grid-search]'), searchToggle = q('[data-grid-search-toggle]');
    // `applying` overlays the wanted applicability of a provider:destination pair while it saves.
    const pending = new Map(), failures = new Map(), applying = new Map();
    const context = document.createElement('div');
    context.className = 'crm-price-grid__context';
    context.setAttribute('role', 'group');
    context.hidden = true;
    root.append(context);
    let layout = normalizeLayout(initialLayout), data = null, active = null, deferred = false, loadSequence = 0, queue = Promise.resolve();
    let search = '', contextCell = null, press = null, writes = 0, lastRead = '';

    function notify(kind, message = '') {
      const error = kind.endsWith('error');
      if (report) { report({ kind, message, error }); return; }
      status.textContent = message + (HINTS[kind] || '');
      status.setAttribute('role', error ? 'alert' : 'status');
      status.classList.toggle('is-error', error);
    }

    function prepareProvider(row) {
      return { ...row, id: Number(row.id), appliesTo: new Set((row.applies || []).map(Number)), capacities: (row.capacities || []).map(Number), prices: row.prices || {} };
    }

    /** capacity => budget amount as saved, for one destination row of the read or of a budget save. */
    const budgetsOf = row => new Map(Object.entries(row?.budgets || {}).map(([capacity, budget]) => [Number(capacity), String(budget)]));
    /** capacity => ISO date the budget got its current value (#916). */
    const budgetDatesOf = row => new Map(Object.entries(row?.budgetDates || {}).map(([capacity, date]) => [Number(capacity), String(date)]));
    const dateOf = value => { const date = new Date(value ?? ''); return Number.isNaN(date.getTime()) ? null : date; };

    function prepare(result) {
      const providers = (result.providers || []).map(prepareProvider).sort((left, right) => collator.compare(left.name, right.name));
      const destinations = (result.destinations || []).map(row => ({ id: Number(row.id), name: String(row.name || `Destination #${row.id}`) + (STATUSES[row.status] ? ` · ${STATUSES[row.status]}` : '') }))
        .sort((left, right) => collator.compare(left.name, right.name));
      const budgets = new Map((result.destinations || []).map(row => [Number(row.id), budgetsOf(row)]));
      const budgetDates = new Map((result.destinations || []).map(row => [Number(row.id), budgetDatesOf(row)]));
      return { providers, byId: new Map(providers.map(row => [row.id, row])), destinations, budgets, budgetDates, budgetEditable: result.budgetEditable === true,
        destinationNames: new Map(destinations.map(row => [row.id, row.name])), capacities: (result.capacities || []).map(Number) };
    }

    function axis(dimension) {
      if (!data) return [];
      // The Budget line (#900) leads the transporteurs: a row, a column, or the first choice of the list.
      if (dimension === 'provider') return [{ id: BUDGET.id, label: BUDGET.name, provider: BUDGET, pinned: true }, ...data.providers.map(row => ({ id: row.id, label: row.name, provider: row }))];
      if (dimension === 'destination') return data.destinations.map(row => ({ id: row.id, label: row.name }));
      return data.capacities.map(capacity => ({ id: capacity, label: `${capacity} places` }));
    }

    const keyOf = (provider, destination, capacity) => `${provider}:${destination}:${capacity}`;
    const unit = provider => provider.perPerson ? 'MAD/pers.' : 'MAD';
    const amount = (value, provider) => `${esc(money.format(Number(value)))} <small>${unit(provider)}</small>`;

    /**
     * Saved vehicle price of a cell in cents, or null when it is not compared (#890): no price,
     * not applicable, capacity not offered, conditional or unreadable tariff, or a price per person.
     */
    function rate(provider, destination, capacity) {
      if (provider.perPerson || !provider.appliesTo.has(destination) || !provider.capacities.includes(capacity)) return null;
      const price = String((provider.editable ? provider.prices?.[destination]?.[capacity] : provider.formula === 'fixed' ? provider.amount : '') ?? '');
      return price === '' ? null : cents(price);
    }

    /** Per destination and capacity: above the budget is red, else the lowest of at least two prices is green. */
    function tone(provider, destination, capacity) {
      const price = rate(provider, destination, capacity);
      if (price === null) return null;
      const saved = data.budgets.get(destination)?.get(capacity), budget = saved === undefined ? null : cents(saved);
      if (budget !== null && price > budget) return { name: 'over', budget };
      const others = data.providers.filter(row => row.id !== provider.id).map(row => rate(row, destination, capacity)).filter(value => value !== null);
      return others.length && others.every(value => price <= value) ? { name: 'cheapest' } : null;
    }
    const toneText = cell => cell.tone?.name === 'over' ? ` — hors budget (budget ${money.format(cell.tone.budget / 100)} MAD)` : cell.tone ? ' — le moins cher' : '';
    const toneClass = cell => cell.tone ? ` is-${cell.tone.name === 'over' ? 'over-budget' : 'cheapest'}` : '';

    /** Budget of a destination for a capacity (#900): administrators edit it like a rate, others read it. */
    function budgetModel(destination, capacity) {
      const key = keyOf(BUDGET.id, destination, capacity), saved = data.budgets.get(destination)?.get(capacity) ?? '', job = pending.get(key);
      return { key, provider: BUDGET, destination, capacity, kind: data.budgetEditable ? 'budget' : 'budget-locked', saved,
        price: job ? job.input.budget : saved, busy: !!job, failure: failures.get(key), date: job ? null : dateOf(data.budgetDates.get(destination)?.get(capacity)) };
    }

    // Pending values are an overlay on the canonical rows, as in the edition table.
    function model(providerId, destination, capacity) {
      if (providerId === BUDGET.id) return budgetModel(destination, capacity);
      const provider = data.byId.get(providerId);
      const base = { key: keyOf(providerId, destination, capacity), provider, destination, capacity };
      const pair = `${providerId}:${destination}`, switching = applying.has(pair);
      if (!(switching ? applying.get(pair) : provider.appliesTo.has(destination))) return { ...base, kind: 'inapplicable', busy: switching };
      const offered = provider.capacities.includes(capacity);
      if (!provider.editable) return { ...base, kind: 'locked', price: offered ? String(provider.amount ?? '') : '', busy: switching, tone: switching ? null : tone(provider, destination, capacity) };
      const saved = String(provider.prices?.[destination]?.[capacity] ?? '');
      const job = pending.get(base.key);
      // A pending value has no date or colour yet: never show the old ones with it.
      const date = job ? null : new Date(provider.priceDates?.[destination]?.[capacity] ?? '');
      return { ...base, kind: offered || job ? 'editable' : 'missing', offered, saved, price: job ? job.input.price : saved, busy: !!job || switching, failure: failures.get(base.key),
        date: date && !Number.isNaN(date.getTime()) ? date : null, tone: job || switching ? null : tone(provider, destination, capacity) };
    }

    const retryHtml = cell => cell.failure ? `<button type="button" class="crm-price-grid__icon is-retry" data-grid-retry aria-label="${esc(`Reprendre : ${cell.failure.message}`)}" title="${esc(`Reprendre : ${cell.failure.message}`)}"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button>` : '';

    const datedAmount = (price, provider, date) => date
      ? `<span class="crm-price-grid__amount">${amount(price, provider)}</span><small class="crm-price-grid__date">${esc(shortDate.format(date))}</small>` : amount(price, provider);

    function cellHtml(cell) {
      const { provider, destination, capacity } = cell;
      const attributes = `data-grid-cell data-provider="${provider.id}" data-destination="${destination}" data-capacity="${capacity}"`;
      const where = `${provider.name}, ${data.destinationNames.get(destination) || `Destination #${destination}`}, ${capacity} places`;
      const busy = cell.busy ? ' aria-busy="true"' : '';
      if (cell.kind === 'budget' || cell.kind === 'budget-locked') {
        const place = `${destinationName(destination)}, ${capacity} places`;
        const date = cell.price !== '' ? cell.date : null, fixed = date ? ` (budget fixé le ${longDate.format(date)})` : '';
        const value = cell.price === '' ? '<span class="is-na">Aucun</span>' : datedAmount(cell.price, provider, date);
        if (cell.kind === 'budget-locked') {
          const title = `Budget de la destination — ${place}${fixed}. Modifiable par un administrateur ou dans la fiche destination.`;
          return `<td class="crm-price-grid__td is-budget is-locked" ${attributes} title="${esc(title)}"><span class="crm-price-grid__cell"><span class="crm-price-grid__value${date ? ' has-date' : ''}">${value}</span></span></td>`;
        }
        const label = `Modifier le budget — ${place}${fixed}`;
        return `<td class="crm-price-grid__td is-budget" ${attributes}${busy}><span class="crm-price-grid__cell"><button type="button" class="crm-price-grid__value${date ? ' has-date' : ''}" data-grid-edit aria-label="${esc(label)}" title="${esc(label)}"${cell.busy ? ' disabled' : ''}>${value}</button>${retryHtml(cell)}</span></td>`;
      }
      if (cell.kind === 'inapplicable') {
        const label = `Non applicable — ${where}. Rendre applicable…`;
        return `<td class="crm-price-grid__td is-inapplicable" ${attributes}${busy}><span class="crm-price-grid__cell"><button type="button" class="crm-price-grid__value" data-grid-apply aria-label="${esc(label)}" title="Non applicable à cette destination : cliquez pour changer"${cell.busy ? ' disabled' : ''}>—</button></span></td>`;
      }
      if (cell.kind === 'locked') {
        const title = provider.formula === 'invalid' ? 'Tarif illisible : ouvrez la fiche du prestataire' : `Tarif ${provider.formula === 'fixed' ? 'fixe' : 'conditionnel'} : modifiable dans la fiche`;
        // Focusable so the keyboard can reach the cell menu (Menu key, Maj+F10).
        return `<td class="crm-price-grid__td is-locked${toneClass(cell)}" ${attributes}${busy} title="${esc(title + toneText(cell))}"><span class="crm-price-grid__cell"><span class="crm-price-grid__value" tabindex="0" aria-label="${esc(`${title} — ${where}${toneText(cell)}`)}">${cell.price !== '' ? `${amount(cell.price, provider)}<i class="fa-solid fa-lock" aria-hidden="true"></i>` : '—'}</span></span></td>`;
      }
      const missing = cell.kind === 'missing';
      const date = !missing && cell.price !== '' ? cell.date : null;
      const value = missing ? '<i class="fa-solid fa-plus" aria-hidden="true"></i>' : cell.price === '' ? '<span class="is-na">NA</span>'
        : datedAmount(cell.price, provider, date);
      const label = missing ? `Ajouter la capacité ${capacity} places avec un prix — ${where}` : `Modifier le prix — ${where}${toneText(cell)}${date ? ` (prix fixé le ${longDate.format(date)})` : ''}`;
      return `<td class="crm-price-grid__td${missing ? ' is-missing' : ''}${toneClass(cell)}" ${attributes}${busy}><span class="crm-price-grid__cell"><button type="button" class="crm-price-grid__value${date ? ' has-date' : ''}" data-grid-edit aria-label="${esc(label)}" title="${esc(label)}"${cell.busy ? ' disabled' : ''}>${value}</button>${retryHtml(cell)}</span></td>`;
    }

    function headerHtml(item, dimension) {
      if (item.pinned) return `<i class="fa-solid fa-wallet" aria-hidden="true"></i><span>${esc(item.label)}</span>`;
      const badge = dimension === 'provider' && FORMULAS[item.provider.formula] ? ` <span class="crm-price-grid__badge">${FORMULAS[item.provider.formula]}</span>` : '';
      return `<span>${esc(item.label)}</span>${badge}`;
    }

    function syncControls() {
      root.querySelectorAll('[data-grid-dimension]').forEach(select => { select.value = layout[select.dataset.gridDimension]; });
      q('[data-grid-filter-label]').textContent = LABELS[layout.filter];
      const options = axis(layout.filter);
      if (!options.some(option => option.id === layout.value)) layout = { ...layout, value: options[0]?.id || 0 };
      filter.innerHTML = options.map(option => `<option value="${option.id}"${option.id === layout.value ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
      filter.disabled = !options.length;
    }

    function render() {
      if (!data) return;
      if (active) { deferred = true; return; }
      syncControls();
      if (!data.providers.length) { table.innerHTML = ''; notify('empty', 'Aucun transporteur actif. Ajoutez-en un dans l’onglet Prestataires.'); onRender?.(); return; }
      // A background refresh keeps keyboard focus on the same cell.
      const focused = table.contains(document.activeElement) ? document.activeElement.closest('[data-grid-cell]') : null;
      const { rows, columns, miss } = searchAxes(axis(layout.rows), axis(layout.columns), search);
      const selected = axis(layout.filter).find(option => option.id === layout.value);
      table.setAttribute("aria-label", `Tarifs transport — ${LABELS[layout.filter]} : ${selected?.label || ""}`);
      if (miss) {
        table.innerHTML = `<tbody><tr><td class="crm-price-grid__empty">Aucun résultat pour « ${esc(search.trim())} » dans les lignes ou les colonnes.</td></tr></tbody>`;
        onRender?.();
        return;
      }
      const at = (row, column) => ({ [layout.rows]: row.id, [layout.columns]: column.id, [layout.filter]: layout.value });
      table.innerHTML = `<thead><tr><th scope="col" class="crm-price-grid__corner">${LABELS[layout.rows]} <span aria-hidden="true">/</span> ${LABELS[layout.columns]}</th>${columns.map(column => `<th scope="col"${column.pinned ? ' class="is-budget"' : ''}>${headerHtml(column, layout.columns)}</th>`).join('')}</tr></thead>`
        + `<tbody>${rows.map(row => `<tr${row.pinned ? ' class="is-budget-line"' : ''}><th scope="row"${row.pinned ? ' class="is-budget"' : ''}>${headerHtml(row, layout.rows)}</th>${columns.map(column => {
          const cell = at(row, column);
          return cellHtml(model(cell.provider, cell.destination, cell.capacity));
        }).join('')}</tr>`).join('')}</tbody>`;
      if (focused) {
        const { provider, destination, capacity } = focused.dataset;
        const next = cellNode(keyOf(provider, destination, capacity));
        (next?.querySelector('button,[tabindex="0"]') || next)?.focus({ preventScroll: true });
      }
      onRender?.();
    }

    const cellNode = key => {
      const [provider, destination, capacity] = key.split(':');
      return table.querySelector(`[data-grid-cell][data-provider="${provider}"][data-destination="${destination}"][data-capacity="${capacity}"]`);
    };
    // Every shown cell: one rate can change which rate is the cheapest in other rows (#890).
    function repaint() {
      table.querySelectorAll('[data-grid-cell]').forEach(td => {
        const providerId = Number(td.dataset.provider);
        if (active?.td === td || (providerId !== BUDGET.id && !data.byId.has(providerId))) return;
        const template = document.createElement('template');
        template.innerHTML = cellHtml(model(providerId, Number(td.dataset.destination), Number(td.dataset.capacity)));
        const next = template.content.firstElementChild;
        if (!td.isEqualNode(next)) td.replaceWith(next);
      });
    }

    function close({ focus = true } = {}) {
      if (!active) return;
      const { key } = active.cell;
      active = null;
      if (deferred) { deferred = false; render(); } else repaint();
      if (focus) cellNode(key)?.querySelector('button')?.focus({ preventScroll: true });
    }

    function open(td, draft = null) {
      if (!data || td.getAttribute('aria-busy') === 'true') return;
      const cell = model(Number(td.dataset.provider), Number(td.dataset.destination), Number(td.dataset.capacity));
      if (!['editable', 'missing', 'budget'].includes(cell.kind)) return;
      close({ focus: false });
      const host = cellNode(cell.key)?.querySelector('.crm-price-grid__cell');
      if (!host) return;
      const form = document.createElement('form');
      form.className = 'crm-price-grid__form';
      const what = cell.kind === 'budget' ? `Budget en MAD — ${destinationName(cell.destination)}, ${cell.capacity} places` : `Prix en ${unit(cell.provider)} — ${cell.provider.name}, ${cell.capacity} places`;
      form.innerHTML = `<input type="number" class="crm-price-grid__input" min="0" max="999999999" step="0.01" inputmode="decimal" placeholder="${cell.kind === 'budget' ? 'Aucun' : 'NA'}" aria-label="${esc(what)}"${cell.kind === 'missing' ? ' required' : ''}>`
        + '<span class="crm-price-grid__form-actions"><button type="submit" class="crm-price-grid__icon is-save" aria-label="Enregistrer" title="Enregistrer (Entrée)"><i class="fa-solid fa-check" aria-hidden="true"></i></button>'
        + '<button type="button" class="crm-price-grid__icon" data-grid-cancel aria-label="Annuler" title="Annuler (Échap)"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>'
        + (cell.kind === 'missing' ? `<small class="crm-price-grid__hint">Ajoute la capacité ${cell.capacity} places à ${esc(cell.provider.name)}</small>` : '')
        + '<p class="crm-price-grid__error" role="alert" hidden></p>';
      const input = form.querySelector('input');
      input.value = draft ? draft.input.budget ?? draft.input.price : cell.price;
      host.replaceChildren(form);
      active = { td: host.closest('td'), cell };
      if (draft) {
        const message = form.querySelector('.crm-price-grid__error');
        message.textContent = 'La dernière tentative a échoué. Vérifiez la valeur puis enregistrez à nouveau.';
        message.hidden = false;
      }
      form.addEventListener('submit', event => { event.preventDefault(); if (form.reportValidity()) save(cell, input.value.trim()); });
      form.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
      form.querySelector('[data-grid-cancel]').addEventListener('click', () => close());
      input.focus(); input.select();
    }

    function save(cell, price) {
      const budget = cell.kind === 'budget';
      if ((cell.kind === 'editable' || budget) && same(price, cell.saved) && !failures.has(cell.key)) { close(); return queue; }
      const input = budget ? { destination: cell.destination, capacity: cell.capacity, budget: price, expected: cell.saved }
        : { provider: cell.provider.id, destination: cell.destination, capacity: cell.capacity, price, expected: { price: cell.saved, offered: cell.offered }, addCapacity: !cell.offered };
      pending.set(cell.key, { input }); failures.delete(cell.key);
      close({ focus: false });
      const td = cellNode(cell.key);
      td?.setAttribute('tabindex', '-1'); td?.focus({ preventScroll: true });
      // Serialized writes: canonical responses arrive in order; other cells stay editable.
      queue = queue.catch(() => {}).then(async () => {
        try {
          const result = await request(budget ? 'budget' : 'save', input);
          pending.delete(cell.key);
          // The next read always repaints: local rows now differ from the last read.
          writes += 1; lastRead = '';
          if (budget) {
            // The canonical budgets of that destination; the colours follow at the repaint below.
            data.budgets.set(Number(result.destination.id), budgetsOf(result.destination));
            data.budgetDates.set(Number(result.destination.id), budgetDatesOf(result.destination));
            notify('saved', 'Budget enregistré.');
          } else {
            const provider = prepareProvider(result.provider);
            data.providers = data.providers.map(row => row.id === provider.id ? provider : row);
            data.byId.set(provider.id, provider);
            notify('saved', 'Tarif enregistré.');
          }
        } catch (failure) {
          pending.delete(cell.key);
          failures.set(cell.key, { input, message: failure.message });
          notify('save-error', failure.message);
          // A lost response can hide a completed write: re-read before any retry.
          await load({ quiet: true });
        } finally {
          repaint();
        }
      });
      return queue;
    }

    const destinationName = destination => data.destinationNames.get(destination) || `Destination #${destination}`;

    function hideContext({ focus = false } = {}) {
      if (context.hidden) return;
      context.hidden = true;
      const cell = contextCell;
      contextCell = null;
      if (focus && cell) cellNode(cell.key)?.querySelector('button,[tabindex="0"]')?.focus({ preventScroll: true });
    }

    /** Cell menu (right click, Menu key, long press, or a tap on a hatched cell): applicability of the pair. */
    function openContext(td, point = null) {
      if (!data || td.getAttribute('aria-busy') === 'true') return;
      const cell = model(Number(td.dataset.provider), Number(td.dataset.destination), Number(td.dataset.capacity));
      if (cell.busy || cell.provider === BUDGET) return;
      const applies = cell.kind !== 'inapplicable', title = `${cell.provider.name} · ${destinationName(cell.destination)}`;
      close({ focus: false });
      contextCell = cell;
      context.setAttribute('aria-label', title);
      context.innerHTML = `<p class="crm-price-grid__context-title">${esc(title)}</p>`
        + `<button type="button" class="crm-price-grid__context-action" data-grid-applies="${applies ? '0' : '1'}"><i class="fa-solid ${applies ? 'fa-ban' : 'fa-circle-check'}" aria-hidden="true"></i>${applies ? 'Rendre non applicable' : 'Rendre applicable'}</button>`
        + `<small class="crm-price-grid__context-hint">${applies ? 'Toutes les capacités · les prix saisis sont conservés' : 'Toutes les capacités'}</small>`;
      context.hidden = false;
      const rect = (cellNode(cell.key) || td).getBoundingClientRect(), width = context.offsetWidth, height = context.offsetHeight;
      const x = point ? point.x : rect.left, y = point ? point.y : rect.bottom + 4;
      context.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
      context.style.top = `${y + height > window.innerHeight - 8 ? Math.max(8, (point ? point.y : rect.top) - height - 4) : y}px`;
      context.querySelector('button').focus({ preventScroll: true });
    }

    function setApplicability(cell, applies) {
      // The row may have been replaced by a save since the menu opened: compare with the current one.
      const provider = data.byId.get(cell.provider.id), { destination } = cell, pair = `${cell.provider.id}:${destination}`;
      if (!provider || applying.has(pair)) return queue;
      const input = { provider: provider.id, destination, applies, expected: provider.appliesTo.has(destination) };
      const message = applies ? `${provider.name} est maintenant applicable à ${destinationName(destination)}.` : `${provider.name} n’est plus applicable à ${destinationName(destination)}.`;
      applying.set(pair, applies);
      hideContext();
      repaint();
      const td = cellNode(cell.key);
      td?.setAttribute('tabindex', '-1'); td?.focus({ preventScroll: true });
      queue = queue.catch(() => {}).then(async () => {
        try {
          const result = await request('applicability', input);
          const next = prepareProvider(result.provider);
          data.providers = data.providers.map(row => row.id === next.id ? next : row);
          data.byId.set(next.id, next);
          writes += 1; lastRead = '';
          notify('saved', message);
        } catch (failure) {
          notify('apply-error', failure.message);
          await load({ quiet: true });
        } finally {
          applying.delete(pair);
          repaint();
        }
      });
      return queue;
    }

    function setSearch(value) {
      search = value;
      hideContext();
      if (active) close({ focus: false });
      render();
    }

    function showSearch(open) {
      searchInput.hidden = !open;
      searchToggle.setAttribute('aria-expanded', String(open));
      searchToggle.classList.toggle('is-active', open);
      if (open) searchInput.focus();
      else if (search) { searchInput.value = ''; setSearch(''); }
    }

    async function load({ quiet = false } = {}) {
      const sequence = ++loadSequence, version = writes;
      if (!quiet) notify('loading', 'Chargement des tarifs…');
      root.setAttribute('aria-busy', 'true');
      try {
        const result = await request('read');
        if (sequence !== loadSequence) return;
        const raw = JSON.stringify(result);
        // An unchanged background read leaves the table alone.
        if (quiet && data && raw === lastRead && version === writes) return;
        // A save answered meanwhile: its canonical row is newer than this read.
        if (version === writes) { data = prepare(result); lastRead = raw; }
        if (!quiet) notify('ready');
        render();
      } catch (failure) {
        if (sequence === loadSequence) notify('load-error', failure.message);
      } finally {
        if (sequence === loadSequence) root.removeAttribute('aria-busy');
      }
    }

    function setMenu(open) {
      menu.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      // An enhanced select hides the native one: focus the first visible control.
      if (open) ([...menu.querySelectorAll('select,button')].find(node => node.getClientRects().length) || menu.querySelector('select'))?.focus();
    }

    table.addEventListener('click', event => {
      // The click that ends a long press must not also open the price editor.
      if (press?.fired) { press = null; event.preventDefault(); event.stopPropagation(); return; }
      const apply = event.target.closest('[data-grid-apply]');
      if (apply) { event.preventDefault(); event.stopPropagation(); openContext(apply.closest('[data-grid-cell]')); return; }
      const trigger = event.target.closest('[data-grid-edit],[data-grid-retry]');
      const td = trigger?.closest('[data-grid-cell]');
      if (!td) return;
      event.preventDefault();
      const failure = trigger.hasAttribute('data-grid-retry') ? failures.get(keyOf(td.dataset.provider, td.dataset.destination, td.dataset.capacity)) : null;
      open(td, failure);
    });
    // Same entry as the edition table: a double-click anywhere in the cell edits it.
    table.addEventListener('dblclick', event => {
      if (event.target.closest('button,input,form')) return;
      const td = event.target.closest('[data-grid-cell]');
      if (td?.querySelector('[data-grid-edit]')) open(td);
    });
    table.addEventListener('contextmenu', event => {
      const td = event.target.closest('[data-grid-cell]');
      // The price input keeps the browser menu (paste, spelling).
      // Budget cells have no applicability: they keep the browser menu too.
      if (!td || event.target.closest('form') || Number(td.dataset.provider) === BUDGET.id) return;
      event.preventDefault();
      openContext(td, event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null);
    });
    // Safari on iOS has no contextmenu event: a long press opens the same menu.
    table.addEventListener('pointerdown', event => {
      clearTimeout(press?.timer);
      press = null;
      const td = event.target.closest('[data-grid-cell]');
      if (event.pointerType !== 'touch' || !td || event.target.closest('form') || Number(td.dataset.provider) === BUDGET.id) return;
      const current = { x: event.clientX, y: event.clientY, fired: false };
      current.timer = setTimeout(() => { current.fired = true; openContext(td, current); }, 550);
      press = current;
    });
    table.addEventListener('pointermove', event => {
      if (press && !press.fired && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) { clearTimeout(press.timer); press = null; }
    });
    table.addEventListener('pointerup', () => { if (press && !press.fired) { clearTimeout(press.timer); press = null; } });
    table.addEventListener('pointercancel', () => { clearTimeout(press?.timer); press = null; });
    context.addEventListener('click', event => {
      const action = event.target.closest('[data-grid-applies]');
      if (action && contextCell) setApplicability(contextCell, action.dataset.gridApplies === '1');
    });
    context.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); hideContext({ focus: true }); }
      else if (event.key === 'Tab') hideContext();
    });
    document.addEventListener('click', event => { if (!context.hidden && !context.contains(event.target)) hideContext(); });
    window.addEventListener('scroll', () => hideContext(), { capture: true, passive: true });
    window.addEventListener('resize', () => hideContext());
    searchToggle.addEventListener('click', () => showSearch(searchInput.hidden));
    searchInput.addEventListener('input', () => setSearch(searchInput.value));
    searchInput.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); showSearch(false); searchToggle.focus(); } });
    filter.addEventListener('change', () => { layout = { ...layout, value: Number(filter.value) }; onLayout(layout); render(); });
    root.querySelectorAll('[data-grid-dimension]').forEach(select => select.addEventListener('change', () => {
      layout = assign(layout, select.dataset.gridDimension, select.value);
      onLayout(layout); render();
    }));
    toggle.addEventListener('click', () => setMenu(menu.hidden));
    menu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); setMenu(false); toggle.focus(); } });
    document.addEventListener('click', event => { if (!menu.hidden && !menu.contains(event.target) && !toggle.contains(event.target)) setMenu(false); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && active && !active.td.contains(event.target)) close(); });
    q('[data-grid-refresh]')?.addEventListener('click', () => { void load(); });
    window.addEventListener('beforeunload', event => { if (!pending.size && !applying.size) return; event.preventDefault(); event.returnValue = ''; });

    const ready = load();
    return { ready, load, layout: () => ({ ...layout }), idle: () => queue, busy: () => !!active || pending.size > 0 || applying.size > 0 || !context.hidden };
  }

  window.TriplanTransportPriceGrid = { mount, normalizeLayout, assign, searchAxes };
  const root = document.querySelector('[data-transport-price-grid]');
  if (root) mount(root);
})();
