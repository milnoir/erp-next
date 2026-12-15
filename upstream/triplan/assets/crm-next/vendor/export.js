/* One export action and column wizard for server, local, legacy and panel tables. */
(function () {
  'use strict';
  const {t,number}=window.CrmNextI18n;
  const script = document.currentScript;
  const workerUrl = script ? new URL('export-worker.js' + new URL(script.src).search, script.src).href : '';
  const formats = { csv: ['CSV', 'file-csv'], xlsx: ['Excel', 'file-excel'], docx: ['Word', 'file-word'], pdf: ['PDF', 'file-pdf'], txt: ['TXT', 'file-lines'] };
  let sequence = 0;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className || '';
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (label, className = '') => {
    const node = el('button', className, label);
    node.type = 'button';
    return node;
  };
  const normal = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  function abort(signal) {
    if (signal?.aborted) throw new DOMException(t('Export annulé.'), 'AbortError');
  }
  function textValue(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'boolean') return value ? t('Oui') : t('Non');
    if (value == null) return '';
    if (Array.isArray(value)) return value.map(textValue).join(', ');
    const template = document.createElement('template');
    if (value instanceof Node) template.content.append(value.cloneNode(true));
    else {
      // Plain user text containing "<" must survive; only parse actual markup/entities.
      if (!/<[a-z/!][^>]*>|&(?:#\d+|#x[\da-f]+|\w+);/i.test(String(value))) return String(value);
      template.innerHTML = String(value);
    }
    const fragment = template.content;
    fragment.querySelectorAll('script, style, .crm-datatable-open-indicator, .crm-presence-avatars, .col-drag-handle, .col-resize-handle').forEach(node => node.remove());
    fragment.querySelectorAll('select').forEach(node => node.replaceWith([...node.selectedOptions].map(option => option.textContent).join(', ')));
    fragment.querySelectorAll('input, textarea').forEach(node => node.replaceWith(node.type === 'checkbox' ? (node.checked ? t('Oui') : t('Non')) : node.value));
    fragment.querySelectorAll('br').forEach(node => node.replaceWith('\n'));
    fragment.querySelectorAll('i, img, svg').forEach(node => node.replaceWith(node.getAttribute('title') || node.getAttribute('aria-label') || node.getAttribute('alt') || ''));
    fragment.querySelectorAll('p, div, li').forEach(node => node.append('\n'));
    return (fragment.textContent || '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function columnsFor(dt) {
    const configured = dt._triplanColumnsMeta || [];
    const settings = dt.settings?.()[0];
    const ordered = configured.length ? (window.getAdminDatatableOrderedColumns?.(dt) || configured) :
      (settings?.aoColumns || []).map((column, index) => ({
        title: textValue(column.sTitle || column.nTh?.textContent || t('Colonne {number}', {number: index + 1})),
        data: column.mData, name: column.sName, originalIndex: index,
      }));
    return ordered.filter(column => {
      const key = String(column.columnKey || column.name || column.data || '');
      const title = normal(column.title || column.label);
      return column.exportable !== false && !window.isAdminDatatableColumnAlwaysHidden?.(column) &&
        !column.alwaysHidden && !title.includes('hidden') &&
        !/^(actions?|selection|select|checkbox)$/i.test(key) && !/^(actions?|selection)$/.test(title);
    }).map((column, index) => {
      const originalIndex = Number.isInteger(column.originalIndex) ? column.originalIndex : index;
      let visible = true;
      if (window.isAdminDatatableColumnVisible && configured.length) visible = window.isAdminDatatableColumnVisible(dt, column);
      else if (dt.column) visible = dt.column(originalIndex).visible();
      return { ...column, originalIndex, title: String(textValue(column.title || column.label || t('Colonne {number}', {number: index + 1}))), visible };
    });
  }
  function valueFor(dt, row, column, rowIndex, type = 'export') {
    if (row instanceof HTMLTableRowElement) {
      const cells = window.getAdminDatatableDataCells?.(row) || [...row.cells];
      return textValue(cells.find(cell => Number(cell.dataset.columnIndex) === column.originalIndex) || cells[column.originalIndex]);
    }
    if (type === 'export' && typeof column.exportValue === 'function') return textValue(column.exportValue(row));
    const native = dt.settings?.()[0]?.aoColumns?.[column.originalIndex];
    let value;
    if (native?.fnGetData) value = native.fnGetData(row, type, { row: rowIndex, col: column.originalIndex, settings: dt.settings()[0] });
    else {
      value = typeof column.data === 'function' ? column.data(row, type) :
        String(column.data ?? '').split('.').reduce((result, key) => result?.[key], row);
      if (typeof column.render === 'function') value = column.render(value, type, row, { row: rowIndex, col: column.originalIndex });
    }
    return textValue(value);
  }
  function plainRows(dt) {
    return [...dt._triplanTableElement.querySelectorAll('tbody > tr')].filter(row =>
      row.dataset.panelSearchHidden !== '1' && row.dataset.panelRowDetail !== '1' && !row.querySelector('td[colspan]') &&
      !row.classList.contains('child'));
  }
  function snapshot(dt) {
    let currentRows, total;
    if (dt._triplanPlainTable) {
      const rows = plainRows(dt);
      currentRows = rows.filter(row => row.dataset.panelPageHidden !== '1');
      total = rows.length;
    } else {
      currentRows = Array.from(dt.rows({ search: 'applied', order: 'applied', page: 'current' }).data());
      total = dt.page?.info?.()?.recordsDisplay;
      if (!Number.isSafeInteger(total) || total < 0) {
        total = dt._triplanServerSide || dt.settings?.()[0]?.oFeatures?.bServerSide ? null :
          Array.from(dt.rows({ search: 'applied', order: 'applied', page: 'all' }).data()).length;
      }
    }
    return { payload: dt._triplanFilterPayload, sort: { ...dt._triplanSortState }, columns: columnsFor(dt),
      currentRows, rowCounts: { all: total, current: currentRows.length } };
  }
  async function collectRows(dt, state, { signal, progress = () => {}, allRows = true } = {}) {
    abort(signal);
    if (dt._triplanLastLoadFailed) throw new Error(t('Actualisez le tableau avant de lancer un export.'));
    let rows;
    if (!allRows) {
      rows = [...state.currentRows];
    } else if (dt._triplanPlainTable) {
      rows = plainRows(dt);
    } else if (dt._triplanServerSide || dt.settings?.()[0]?.oFeatures?.bServerSide) {
      if (!state.payload) throw new Error(t('Attendez le chargement du tableau, puis réessayez.'));
      rows = [];
      const params = new URLSearchParams(state.payload);
      let expected, offset = 0;
      const ids = new Set();
      do {
        abort(signal);
        params.set('start', String(offset));
        params.set('length', '200');
        params.set('draw', '0');
        // Through the shared transport (#1187), with the table's own payload and nonce. A refused page (HTTP 400 or
        // more) or an unreadable one keeps « échoué »; a page refused with HTTP 200 keeps the server's message.
        const failedLoad = t('Le chargement de l’export a échoué. Réessayez.'), invalid = t('Réponse de tableau invalide. Actualisez puis réessayez.');
        let data;
        try {
          data = await window.CrmNextTransport.read(params.get('action') || '', params, signal, 'POST', {nonce: params.get('nonce') || undefined, messages: {invalid: failedLoad, denied: invalid, failed: invalid}});
        } catch (error) {
          if (error.status >= 400) throw new Error(failedLoad);
          throw error;
        }
        if (!Array.isArray(data?.data) || !Number.isSafeInteger(Number(data.recordsFiltered)) || Number(data.recordsFiltered) < 0) {
          throw new Error(data?.message || invalid);
        }
        const total = Number(data.recordsFiltered);
        if (expected !== undefined && expected !== total) throw new Error(t('Le tableau a changé pendant l’export. Relancez-le pour obtenir un fichier complet.'));
        expected = total;
        if ((!data.data.length && offset < total) || offset + data.data.length > total) throw new Error(t('Le chargement est incomplet. Relancez l’export.'));
        data.data.forEach(row => {
          if (row.id != null) {
            const id = String(row.id);
            if (ids.has(id)) throw new Error(t('Le tableau a changé pendant l’export. Relancez-le pour éviter les doublons.'));
            ids.add(id);
          }
        });
        rows.push(...data.data);
        offset += data.data.length; // Some endpoints cap a batch below 200.
        progress(offset, total);
      } while (offset < expected);
    } else {
      rows = Array.from(dt.rows({ search: 'applied', order: 'applied', page: 'all' }).data());
    }
    abort(signal);
    // Server requests already carry the authoritative sort (including surname,
    // related records and null semantics). Only local DOM sorting needs replay.
    const sortedColumn = state.columns.find(column => [column.columnKey, column.name, column.data].includes(state.sort.col));
    if (!dt._triplanPlainTable && !dt._triplanServerSide && !dt.settings?.()[0]?.oFeatures?.bServerSide && sortedColumn && ['asc', 'desc'].includes(state.sort.dir)) {
      const keyed = rows.map((row, index) => ({ row, value: valueFor(dt, row, sortedColumn, index, 'sort') }));
      keyed.sort((a, b) => {
        if (window.compareAdminDatatableSortValues) return window.compareAdminDatatableSortValues(a.value, b.value, state.sort.dir, sortedColumn);
        const result = typeof a.value === 'number' && typeof b.value === 'number' ? a.value - b.value :
          String(a.value).localeCompare(String(b.value), 'fr', { numeric: true, sensitivity: 'base' });
        return state.sort.dir === 'desc' ? -result : result;
      });
      rows = keyed.map(item => item.row);
    }
    return rows;
  }
  function generate(format, headers, rows, title, signal) {
    abort(signal);
    return new Promise((resolve, reject) => {
      const worker = new Worker(workerUrl);
      const finish = (error, blob) => {
        worker.terminate();
        signal.removeEventListener('abort', cancelled);
        if (error) reject(error); else resolve(blob);
      };
      const cancelled = () => finish(new DOMException(t('Export annulé.'), 'AbortError'));
      signal.addEventListener('abort', cancelled, { once: true });
      worker.onmessage = ({ data }) => finish(data.error ? new Error(data.error) : null, data.blob);
      worker.onerror = () => finish(new Error(t('Impossible de générer le fichier. Actualisez la page puis réessayez.')));
      worker.postMessage({ format, headers, rows, title });
    });
  }
  function download(blob, filename) {
    const url = URL.createObjectURL(blob), link = el('a');
    link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function open(dt, format, trigger) {
    if (!formats[format]) return;
    dt._triplanExportDialog?.close();
    const state = snapshot(dt);
    const id = `crm-table-export-${++sequence}`;
    const dialog = el('dialog', 'crm-table-export-dialog');
    dt._triplanExportDialog = dialog;
    dialog.setAttribute('aria-labelledby', id);
    dialog.setAttribute('aria-describedby', id + '-description');
    const header = el('header'), heading = el('h2', '', t('Exporter en {format}', {format: formats[format][0]}));
    heading.id = id;
    const close = button('', 'crm-table-icon');
    close.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
    close.setAttribute('aria-label', t('Fermer l’export'));
    header.append(heading, close);
    const body = el('div', 'crm-table-export-body');
    const description = el('p', '', t('Les filtres et l’ordre du tableau sont conservés.'));
    description.id = id + '-description';
    const scope = el('div', 'crm-table-export-scope');
    const scopeLabel = el('label', 'crm-table-export-choice'), allRows = el('input', 'crm-table-export-all-rows');
    allRows.type = 'checkbox'; allRows.checked = true;
    allRows.setAttribute('aria-describedby', id + '-scope-help');
    scopeLabel.append(allRows, el('span', '', t('Exporter toutes les lignes filtrées')));
    const scopeHelp = el('p', 'crm-table-export-help', t('Inclut toutes les pages, même celles qui ne sont pas affichées. Décochez pour exporter uniquement la page actuelle.'));
    scopeHelp.id = id + '-scope-help';
    const rowCount = el('p', 'crm-table-export-row-count');
    rowCount.setAttribute('role', 'status'); rowCount.setAttribute('aria-live', 'polite');
    scope.append(scopeLabel, scopeHelp, rowCount);
    const help = el('p', 'crm-table-export-help', t('Choisissez les colonnes. Les colonnes visibles sont présélectionnées.'));
    const search = el('input', 'crm-table-export-search');
    search.type = 'search'; search.placeholder = t('Rechercher une colonne…'); search.setAttribute('aria-label', t('Rechercher une colonne à exporter'));
    const choices = el('div', 'crm-table-export-choices'), selection = el('div', 'crm-table-export-selection');
    const all = button(t('Tout sélectionner')), visible = button(t('Colonnes visibles')), none = button(t('Tout désélectionner'));
    selection.append(all, visible, none);
    const inputs = state.columns.map(column => {
      const label = el('label', 'crm-table-export-choice'), input = el('input');
      input.type = 'checkbox'; input.checked = column.visible;
      label.append(input, el('span', '', column.title));
      choices.append(label);
      return { input, label, column };
    });
    const empty = el('p', 'crm-table-export-help', t('Aucune colonne trouvée.'));
    empty.hidden = inputs.length > 0;
    const count = el('p', 'crm-table-export-count');
    const status = el('p', 'crm-table-export-status');
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    body.append(description, scope, help, search, selection, choices, empty, count, status);
    const footer = el('footer'), cancel = button(t('Annuler')), submit = button(t('Exporter'), 'crm-table-export-primary');
    footer.append(cancel, submit); dialog.append(header, body, footer); document.body.append(dialog);
    let controller, running = false;
    const updateScope = () => {
      const total = state.rowCounts.all, amount = allRows.checked ? total : state.rowCounts.current;
      rowCount.textContent = amount === null ? t('Toutes les lignes filtrées seront exportées. Le total sera indiqué au chargement.') :
        t(!allRows.checked && total !== null ? (amount === 1 ? '{count} ligne à exporter sur {total} ({scope}).' : '{count} lignes à exporter sur {total} ({scope}).') : (amount === 1 ? '{count} ligne à exporter ({scope}).' : '{count} lignes à exporter ({scope}).'),
          {count: number(amount), total: total === null ? '' : number(total), scope: allRows.checked ? t('toutes les pages') : t('page actuelle')});
    };
    allRows.addEventListener('change', updateScope);
    const update = () => {
      const selected = inputs.filter(item => item.input.checked).length;
      count.textContent = t('{selected} / {total} colonnes sélectionnées', {selected, total: inputs.length});
      submit.disabled = running || !selected;
    };
    inputs.forEach(({ input }) => input.addEventListener('change', update));
    all.addEventListener('click', () => { inputs.forEach(({ input }) => { input.checked = true; }); update(); });
    none.addEventListener('click', () => { inputs.forEach(({ input }) => { input.checked = false; }); update(); });
    visible.addEventListener('click', () => { inputs.forEach(({ input, column }) => { input.checked = column.visible; }); update(); });
    search.addEventListener('input', () => {
      inputs.forEach(({ label, column }) => { label.hidden = !normal(column.title).includes(normal(search.value)); });
      empty.hidden = inputs.some(({ label }) => !label.hidden);
    });
    cancel.addEventListener('click', () => dialog.close());
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', event => { event.preventDefault(); dialog.close(); });
    dialog.addEventListener('close', () => {
      controller?.abort();
      dialog.remove();
      if (dt._triplanExportDialog === dialog) delete dt._triplanExportDialog;
      if (trigger?.isConnected) trigger.focus();
    }, { once: true });
    submit.addEventListener('click', async () => {
      if (running) return;
      const selected = inputs.filter(item => item.input.checked).map(item => item.column);
      if (!selected.length) return;
      controller = new AbortController(); running = true; update();
      dialog.setAttribute('aria-busy', 'true');
      [...inputs.map(item => item.input), allRows, all, none, visible, search].forEach(node => { node.disabled = true; });
      status.setAttribute('role', 'status'); status.textContent = t('Chargement des lignes…');
      try {
        const rows = await collectRows(dt, state, { signal: controller.signal, allRows: allRows.checked,
          progress: (loaded, total) => {
            state.rowCounts.all = total; updateScope();
            status.textContent = t('{loaded} / {total} lignes chargées…', {loaded: number(loaded), total: number(total)});
          } });
        const values = [];
        for (let i = 0; i < rows.length; i++) {
          abort(controller.signal);
          values.push(selected.map(column => valueFor(dt, rows[i], column, i)));
          if (i % 200 === 0) {
            status.textContent = t('Préparation du fichier… {done} / {total}', {done: number(i), total: number(rows.length)});
            await new Promise(resolve => setTimeout(resolve, 0));
          }
        }
        status.textContent = t('Création du fichier…');
        const title = dt._triplanTableElement?.getAttribute('aria-label') || document.querySelector('h1')?.textContent.trim() || t('Export du tableau');
        const blob = await generate(format, selected.map(column => column.title), values, title, controller.signal);
        abort(controller.signal);
        const slug = normal(dt._triplanTableElement?.id || 'tableau').replace(/[^a-z0-9_-]/g, '-') || 'tableau';
        download(blob, `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.${format}`);
        window.CrmNextAlerts?.notify?.(dt._triplanTableElement, { completed: true, className: 'alert alert-success', message: t('{count} lignes exportées.', {count: number(rows.length)}) });
        dialog.close();
      } catch (error) {
        if (error.name !== 'AbortError' && dialog.isConnected) {
          status.setAttribute('role', 'alert'); status.textContent = error.message || t('L’export a échoué. Réessayez.');
        }
      } finally {
        running = false;
        dialog.removeAttribute('aria-busy');
        [...inputs.map(item => item.input), allRows, all, none, visible, search].forEach(node => { node.disabled = false; });
        update();
      }
    });
    update(); updateScope(); dialog.showModal(); search.focus();
    return dialog;
  }
  function mount(dt, host) {
    if (!host) return () => {};
    const group = el('div', 'crm-table-export-control');
    const trigger = button('', 'crm-table-icon crm-table-export-toggle');
    trigger.title = t('Exporter le tableau'); trigger.setAttribute('aria-label', t('Exporter le tableau'));
    trigger.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i>';
    const menu = el('div', 'crm-table-menu crm-table-export-menu');
    menu.id = `crm-table-export-menu-${++sequence}`;
    menu.setAttribute('popover', 'auto'); menu.setAttribute('aria-label', t('Format d’export'));
    trigger.setAttribute('popovertarget', menu.id);
    trigger.setAttribute('aria-controls', menu.id); trigger.setAttribute('aria-expanded', 'false');
    const entries = Object.entries(formats).map(([format, [label, icon]]) => {
      const entry = button('', 'crm-table-export-format');
      entry.innerHTML = `<i class="fa-solid fa-${icon}" aria-hidden="true"></i>`;
      entry.append(el('span', '', label), el('small', '', `.${format}`));
      entry.addEventListener('click', () => { menu.hidePopover(); open(dt, format, trigger); });
      menu.append(entry); return entry;
    });
    menu.addEventListener('beforetoggle', event => {
      trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
      if (event.newState !== 'open') return;
      const rect = trigger.getBoundingClientRect(), width = Math.min(240, window.innerWidth - 24);
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`;
      const below = window.innerHeight - rect.bottom - 12;
      menu.style.top = below >= 240 ? `${rect.bottom + 4}px` : 'auto';
      menu.style.bottom = below >= 240 ? 'auto' : `${window.innerHeight - rect.top + 4}px`;
      menu.style.maxHeight = `${Math.max(100, below >= 240 ? below : rect.top - 12)}px`;
    });
    menu.addEventListener('toggle', event => { if (event.newState === 'open') entries[0].focus(); });
    menu.addEventListener('keydown', event => {
      event.stopPropagation();
      const index = entries.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); menu.hidePopover(); trigger.focus(); }
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        entries[event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 :
          (index + (event.key === 'ArrowUp' ? -1 : 1) + entries.length) % entries.length].focus();
      }
    });
    group.addEventListener('click', event => event.stopPropagation());
    group.append(trigger, menu); host.append(group);
    return () => { dt._triplanExportDialog?.close(); group.remove(); };
  }
  window.CrmNextTableExport = { mount, open, columnsFor, snapshot, collectRows, valueFor, textValue };
})();
