/* Collection: filters, compact list or table, selection and pagination over a server provider.
   The provider owns filtering, sorting and counts; this file owns presentation and request ordering. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { $, $$, esc, icon } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);
  const L = (value) => Crm.i18n.label(value);
  const { skeleton, emptyState } = Crm.feedback;
  const PAGE_SIZES = [10, 25, 50, 100];
  const ZOOMS = [90, 95, 100, 105, 110];

  /** Shared badge renderer: statuses = {value: {label, tone: success|warning|danger|info|neutral}} */
  function badge(value, statuses = {}) {
    if (value == null || value === '') return '';
    const status = statuses[value] || { label: value, tone: 'neutral' };
    return `<span class="badge ${esc(status.tone || 'neutral')}">${esc(L(status.label))}</span>`;
  }

  function create({ pane, onOpen, onAction, openState }) {
    let module = null, query = null, result = { rows: [], total: 0, filtered: 0 }, status = 'idle', errorMessage = '';
    let requestId = 0, controller = null, searchTimer;
    const selected = new Set();
    const controls = $('.list-controls', pane), block = $('.data-block', pane), footer = $('.collection-footer', pane), selectionBar = $('.selection-bar', pane);

    const defaults = () => ({ start: 0, length: module.pageSize || 25, search: '', filters: {}, sort: module.defaultSort || null, view: module.defaultView || 'cards', zoom: 100 });
    const persist = () => Crm.store.session.set(`query:${module.id}`, query);
    const sortable = (column) => column.sortable && (module.provider.capabilities?.sort === true || (module.provider.capabilities?.sort || []).includes(column.key));
    const hasFilters = () => Boolean(query.search) || Object.values(query.filters).some((value) => value !== '' && value != null);
    const title = (row) => (module.title ? module.title(row) : row.name ?? `#${row.id}`);

    /* Toolbar: filters and search on one line, then view and full-width controls. */
    function renderControls() {
      const filters = (module.filters || []).map((filter) => {
        const value = query.filters[filter.key] ?? '';
        return `<select data-filter="${esc(filter.key)}" aria-label="${esc(L(filter.label))}" class="${value !== '' ? 'active' : ''}">
          <option value="">${esc(t('list.all', { label: L(filter.label) }))}</option>
          ${filter.options.map((option) => `<option value="${esc(option.value)}" ${String(option.value) === String(value) ? 'selected' : ''}>${esc(L(option.label))}</option>`).join('')}</select>`;
      }).join('');
      controls.innerHTML = `<label class="collection-search">${icon('magnifying-glass')}<input type="search" data-collection-search value="${esc(query.search)}" placeholder="${esc(t('list.search', { module: L(module.label).toLowerCase() }))}" aria-label="${esc(t('list.search', { module: L(module.label) }))}"></label>
        ${filters ? `<div class="filters">${filters}</div>` : ''}
        <div class="pane-actions">
          ${Crm.segments.html(t('list.view'), [['cards', t('list.cards'), 'list'], ['table', t('list.table'), 'table-cells']], query.view, { name: 'collection-view' })}
          <button type="button" class="pane-expand" data-action="maximize-list" aria-pressed="${Crm.layout.mode === 'table'}" title="${esc(t('list.maximize'))}">${icon('up-right-and-down-left-from-center')}<span>${esc(t('list.maximize'))}</span></button>
        </div>`;
      Crm.segments.syncAll(controls);
    }

    function renderFooter() {
      const from = result.filtered ? query.start + 1 : 0, to = Math.min(query.start + query.length, result.filtered);
      const range = status === 'ready' ? (result.filtered === 0 ? t('footer.none')
        : t(result.filtered < result.total ? 'footer.rangeFiltered' : 'footer.range', { from, to, total: result.total, filtered: result.filtered })) : '';
      footer.innerHTML = `<span class="tabular" aria-live="polite">${esc(range)}</span>
        <div class="pager">
          <button type="button" class="icon-button" data-page="-1" aria-label="${esc(t('footer.previous'))}" ${query.start <= 0 || status !== 'ready' ? 'disabled' : ''}>${icon('chevron-left')}</button>
          <button type="button" class="icon-button" data-page="1" aria-label="${esc(t('footer.next'))}" ${to >= result.filtered || status !== 'ready' ? 'disabled' : ''}>${icon('chevron-right')}</button>
        </div>
        <label>${esc(t('footer.pageSize'))}<select data-page-size>${PAGE_SIZES.map((size) => `<option ${size === query.length ? 'selected' : ''}>${size}</option>`).join('')}</select></label>
        ${query.view === 'table' ? `<label class="zoom-control">${esc(t('footer.zoom'))}<select data-zoom>${ZOOMS.map((zoom) => `<option value="${zoom}" ${zoom === query.zoom ? 'selected' : ''}>${zoom}%</option>`).join('')}</select></label>` : ''}`;
    }

    function renderSelection() {
      selectionBar.hidden = !selected.size || query.view !== 'table';
      selectionBar.innerHTML = `<span>${esc(t('list.selected', { count: selected.size }))}</span>
        <button type="button" data-action="export-selection">${icon('file-csv')} ${esc(t('list.exportCsv'))}</button>
        <button type="button" data-action="clear-selection">${esc(t('list.clearSelection'))}</button>`;
    }

    /* Data block states */
    function stateMarkup() {
      if (status === 'error') {
        return emptyState({ glyph: 'triangle-exclamation', tone: 'error', title: t('list.error'), text: errorMessage, action: `<button type="button" class="button" data-action="retry-collection">${icon('rotate-right')}${esc(t('list.retry'))}</button>` });
      }
      if (status === 'ready' && !result.rows.length) {
        return hasFilters()
          ? emptyState({ glyph: 'filter-circle-xmark', title: t('list.noMatch'), action: `<button type="button" class="button" data-action="clear-filters">${esc(t('list.clearFilters'))}</button>` })
          : emptyState({ glyph: module.icon || 'inbox', title: t('list.empty', { module: L(module.label).toLowerCase() }) });
      }
      return '';
    }

    function cardMarkup(row) {
      const card = module.card ? module.card(row) : { title: title(row), subtitle: module.subtitle?.(row) };
      const { openIds, currentKey } = openState();
      const key = `${module.id}:${row.id}`;
      const hasActions = (module.actions || []).some((action) => action.scope !== 'record');
      return `<li class="record-row ${openIds.has(key) ? 'is-open' : ''}" data-row-id="${esc(row.id)}" ${currentKey === key ? 'aria-current="true"' : ''}>
        <button type="button" class="record-open" data-open-id="${esc(row.id)}">
          <span class="record-name"><span class="open-marker">${icon('folder-open')}</span>${esc(card.title)}</span>
          ${card.subtitle ? `<span class="record-meta">${esc(card.subtitle)}</span>` : ''}
          ${card.line || card.aside ? `<span class="record-line">${card.line || ''}${card.aside ? `<span class="push tabular">${esc(card.aside)}</span>` : ''}</span>` : ''}
        </button>
        ${hasActions ? `<button type="button" class="icon-button" data-row-menu="${esc(row.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('list.moreActions', { name: card.title }))}">${icon('ellipsis-vertical')}</button>` : ''}
      </li>`;
    }

    function tableMarkup() {
      const { openIds, currentKey } = openState();
      const columns = module.columns;
      const pageIds = result.rows.map((row) => String(row.id));
      const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
      const someSelected = pageIds.some((id) => selected.has(id));
      const head = columns.map((column, index) => {
        const active = query.sort?.key === column.key;
        const sortIcon = active ? (query.sort.dir === 'desc' ? 'arrow-down-wide-short' : 'arrow-up-short-wide') : 'sort';
        const ariaSort = active ? (query.sort.dir === 'desc' ? 'descending' : 'ascending') : 'none';
        const content = sortable(column)
          ? `<button type="button" class="sort-button" data-sort="${esc(column.key)}" ${active ? 'aria-sort-active' : ''} aria-label="${esc(t('list.sortBy', { column: L(column.label) }))}">${esc(L(column.label))}${icon(sortIcon)}</button>`
          : esc(L(column.label));
        return `<th scope="col" ${index === 0 ? 'data-pin' : ''} ${sortable(column) ? `aria-sort="${ariaSort}"` : ''} style="text-align:${column.align || 'left'}">${content}</th>`;
      }).join('');
      const loading = status === 'loading' || status === 'idle';
      const body = loading
        ? Array.from({ length: Math.min(query.length, 12) }, () => `<tr><td class="select-col"><input type="checkbox" disabled aria-hidden="true"></td>${columns.map((c, i) => `<td ${i === 0 ? 'data-pin' : ''}><span>.</span></td>`).join('')}</tr>`).join('')
        : result.rows.map((row) => {
          const key = `${module.id}:${row.id}`, id = String(row.id);
          return `<tr data-row-id="${esc(row.id)}" class="${openIds.has(key) ? 'is-open' : ''} ${selected.has(id) ? 'is-selected' : ''}" ${currentKey === key ? 'aria-current="true"' : ''}>
            <td class="select-col"><input type="checkbox" data-select="${esc(row.id)}" ${selected.has(id) ? 'checked' : ''} aria-label="${esc(t('list.select', { name: title(row) }))}"></td>
            ${columns.map((column, index) => {
              const value = column.render ? column.render(row) : esc(row[column.key] ?? '');
              const cell = index === 0 ? `<button type="button" class="table-link" data-open-id="${esc(row.id)}">${value}</button>` : value;
              return `<td ${index === 0 ? 'data-pin' : ''} style="text-align:${column.align || 'left'}">${cell}</td>`;
            }).join('')}</tr>`;
        }).join('');
      return `<div class="table-scroll" style="--table-zoom:${query.zoom / 100}"><table class="crm-table">
        <colgroup><col style="width:36px">${columns.map((column) => `<col style="width:${column.width || 160}px">`).join('')}</colgroup>
        <thead><tr><th class="select-col" scope="col"><input type="checkbox" data-select-page ${allSelected ? 'checked' : ''} ${loading || !pageIds.length ? 'disabled' : ''} aria-label="${esc(t('list.selectPage'))}"></th>${head}</tr></thead>
        <tbody class="${loading ? 'is-loading' : ''}" ${loading ? 'aria-busy="true"' : ''}>${body}</tbody></table>
        ${stateMarkup() ? `<div class="table-overlay">${stateMarkup()}</div>` : ''}</div>`;
    }

    function renderBlock() {
      pane.classList.toggle('is-table', query.view === 'table');
      if (query.view === 'table') {
        const scroll = block.querySelector('.table-scroll'), left = scroll?.scrollLeft || 0;
        block.innerHTML = tableMarkup();
        block.querySelector('.table-scroll').scrollLeft = left;
        const pageBox = block.querySelector('[data-select-page]');
        if (pageBox) pageBox.indeterminate = !pageBox.checked && result.rows.some((row) => selected.has(String(row.id)));
      } else {
        const list = status === 'loading' || status === 'idle' ? skeleton.rows(8) : result.rows.map(cardMarkup).join('');
        block.innerHTML = stateMarkup() || `<ul class="record-list" id="collection-list" ${status === 'loading' ? 'aria-busy="true"' : ''}>${list}</ul>`;
      }
      renderFooter();
      renderSelection();
    }

    /* Requests: newer queries supersede older ones; obsolete answers are dropped. */
    async function load({ reset = false } = {}) {
      if (reset) query.start = 0;
      persist();
      const id = ++requestId;
      controller?.abort();
      controller = new AbortController();
      status = 'loading';
      renderBlock();
      try {
        const response = await module.provider.list({ start: query.start, length: query.length, search: query.search, filters: { ...query.filters }, sort: query.sort }, { signal: controller.signal });
        if (id !== requestId) return;
        if (!Number.isFinite(response?.total) || !Number.isFinite(response?.filtered)) throw new Error('Provider returned no counts');
        if (!response.rows.length && query.start > 0 && response.filtered > 0) { query.start = Math.max(0, Math.floor((response.filtered - 1) / query.length) * query.length); return load(); }
        result = response;
        status = 'ready';
      } catch (error) {
        if (error.name === 'AbortError' || id !== requestId) return;
        status = module.provider.unavailable ? 'unavailable' : 'error';
        errorMessage = error.message || '';
      }
      renderBlock();
    }

    function exportSelection() {
      const rows = result.rows.filter((row) => selected.has(String(row.id)));
      const plain = (column, row) => (column.text ? column.text(row) : row[column.key] ?? '');
      const csv = [module.columns.map((c) => L(c.label)), ...rows.map((row) => module.columns.map((c) => plain(c, row)))]
        .map((line) => line.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([String.fromCharCode(0xFEFF) + csv], { type: 'text/csv;charset=utf-8' }));
      link.download = `${module.id}-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }

    /* Events */
    pane.addEventListener('input', (event) => {
      if (!event.target.matches('[data-collection-search]')) return;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { query.search = event.target.value.trim(); selected.clear(); load({ reset: true }); }, 220);
    });
    pane.addEventListener('change', (event) => {
      const target = event.target;
      if (target.matches('[data-filter]')) {
        query.filters[target.dataset.filter] = target.value;
        target.classList.toggle('active', target.value !== '');
        selected.clear();
        load({ reset: true });
      } else if (target.matches('[data-page-size]')) { query.length = Number(target.value); load({ reset: true }); pane.scrollTo?.(0, 0); }
      else if (target.matches('[data-zoom]')) { query.zoom = Number(target.value); persist(); block.querySelector('.table-scroll')?.style.setProperty('--table-zoom', query.zoom / 100); }
      else if (target.matches('[data-select]')) { const id = target.dataset.select; if (target.checked) selected.add(id); else selected.delete(id); renderBlock(); }
      else if (target.matches('[data-select-page]')) { result.rows.forEach((row) => (target.checked ? selected.add(String(row.id)) : selected.delete(String(row.id)))); renderBlock(); }
    });
    pane.addEventListener('crm:segment', (event) => {
      if (event.detail.name !== 'collection-view') return;
      query.view = event.detail.value;
      persist();
      renderBlock();
    });
    pane.addEventListener('click', (event) => {
      const target = event.target.closest('button, tr[data-row-id]');
      if (!target) return;
      if (target.dataset.page) { query.start = Math.max(0, query.start + Number(target.dataset.page) * query.length); load(); block.querySelector('.table-scroll, .record-list')?.scrollTo(0, 0); pane.scrollTo?.(0, 0); return; }
      if (target.dataset.sort) {
        const key = target.dataset.sort;
        query.sort = query.sort?.key === key ? (query.sort.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' };
        return load({ reset: true });
      }
      if (target.dataset.rowMenu) {
        const row = result.rows.find((r) => String(r.id) === target.dataset.rowMenu);
        const items = (module.actions || []).filter((action) => action.scope !== 'record' && (!action.visible || action.visible(row)))
          .map((action) => ({ id: action.id, label: L(action.label), icon: action.icon, danger: action.danger, disabled: action.enabled ? !action.enabled(row) : false }));
        Crm.menu.open(target, [{ id: '__open', label: t('record.open'), icon: 'arrow-up-right-from-square' }, { separator: true }, ...items],
          (actionId) => (actionId === '__open' ? onOpen(row.id) : onAction(actionId, row)), { label: t('list.moreActions', { name: title(row) }) });
        return;
      }
      if (target.dataset.openId) return onOpen(target.dataset.openId);
      if (target.matches('tr[data-row-id]') && !event.target.closest('input, a, button')) return onOpen(target.dataset.rowId);
      const action = target.dataset.action;
      if (action === 'retry-collection') load();
      else if (action === 'clear-filters') { query.search = ''; query.filters = {}; renderControls(); load({ reset: true }); }
      else if (action === 'clear-selection') { selected.clear(); renderBlock(); }
      else if (action === 'export-selection') exportSelection();
    });

    return {
      use(next) {
        module = next;
        selected.clear();
        result = { rows: [], total: 0, filtered: 0 };
        status = 'idle';
        query = { ...defaults(), ...(Crm.store.session.get(`query:${module.id}`) || {}) };
        renderControls();
        if (module.provider.unavailable) {
          status = 'unavailable';
          controls.innerHTML = '';
          block.innerHTML = emptyState({ glyph: 'plug-circle-xmark', title: t('module.unavailable'), text: t('module.unavailableBody') });
          footer.innerHTML = '';
          selectionBar.hidden = true;
          return;
        }
        load();
      },
      reload: (options) => (module && !module.provider.unavailable ? load(options) : undefined),
      /** Refresh open/current markers without a request (keeps scroll and focus). */
      markers() {
        if (!module || status !== 'ready') return;
        const { openIds, currentKey } = openState();
        $$('[data-row-id]', block).forEach((node) => {
          const key = `${module.id}:${node.dataset.rowId}`;
          node.classList.toggle('is-open', openIds.has(key));
          if (currentKey === key) node.setAttribute('aria-current', 'true'); else node.removeAttribute('aria-current');
        });
      },
      rows: () => result.rows,
      focus: () => $('[data-collection-search]', pane)?.focus(),
    };
  }

  Crm.collection = { create, badge };
})();
