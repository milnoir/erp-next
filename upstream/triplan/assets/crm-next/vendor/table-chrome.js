/* Shared controls for server, local and related-record tables. */
(function () {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  let sequence = 0;
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const number = value => window.CrmNextI18n.number(Number(value || 0));
  const zoomLevels = [80, 90, 100, 110, 125, 150];
  function applyZoom(dt, value) {
    const zoom = zoomLevels.includes(Number(value)) ? Number(value) : 100;
    const table = dt._triplanTableElement;
    table.classList.add('crm-table-zoom');
    table.style.setProperty('--crm-table-scale', String(zoom / 100));
    dt._triplanZoom = zoom;
    return zoom;
  }
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className || '';
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function iconButton(label, icon) {
    const button = element('button', 'crm-table-icon');
    button.type = 'button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = `<i class="fa-solid fa-${icon}" aria-hidden="true"></i>`;
    return button;
  }
  function popover(button, menu) {
    menu._crmPopoverEvents?.abort();
    const events = new AbortController();
    menu._crmPopoverEvents = events;
    menu.id ||= `crm-table-menu-${++sequence}`;
    menu.setAttribute('popover', 'auto');
    menu.classList.add('crm-table-menu');
    menu.classList.remove('dropdown-menu');
    button.removeAttribute('data-bs-toggle');
    button.removeAttribute('href');
    button.setAttribute('popovertarget', menu.id);
    button.setAttribute('aria-controls', menu.id);
    button.setAttribute('aria-expanded', 'false');
    menu.addEventListener('beforetoggle', event => {
      button.setAttribute('aria-expanded', String(event.newState === 'open'));
      if (event.newState !== 'open') return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(300, window.innerWidth - 24);
      const below = window.innerHeight - rect.bottom - 12;
      menu.style.width = `${width}px`;
      menu.style.left = `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`;
      menu.style.top = below >= 180 ? `${rect.bottom + 4}px` : 'auto';
      menu.style.bottom = below >= 180 ? 'auto' : `${window.innerHeight - rect.top + 4}px`;
      menu.style.maxHeight = `${Math.max(100, below >= 180 ? below : rect.top - 16)}px`;
    }, { signal: events.signal });
    menu.addEventListener('toggle', event => {
      if (event.newState === 'open') menu.querySelector('input[type="search"]')?.focus();
      else if (document.activeElement === document.body) button.focus();
    }, { signal: events.signal });
    // Keep controls inside accordion summaries from toggling the section.
    button.addEventListener('click', event => event.stopPropagation(), { signal: events.signal });
    menu.addEventListener('click', event => event.stopPropagation(), { signal: events.signal });
    // Bootstrap also listens on .dropdown-menu; native popovers own their keys.
    menu.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        menu.hidePopover?.();
        button.focus();
      }
    }, { signal: events.signal });
  }
  function updateSettings(chrome) {
    if (chrome.mobileOnly) return;
    const { dt, menu } = chrome;
    if (menu.querySelector('.crm-table-settings-header')) return;
    const header = element('li', 'crm-table-settings-header');
    const display = element('div', 'crm-table-display-settings');
    const label = element('label', 'crm-table-page-size', t('Lignes par page'));
    const select = element('select');
    select.setAttribute('aria-label', t('Lignes par page'));
    const current = dt._triplanPlainTable ? dt._triplanPageSize : dt.page?.len?.();
    const sizes = [...new Set([...(window.getAdminDatatablePageSizeOptions?.() || [20, 50, 100, 200]), current].filter(size => size > 0))].sort((a, b) => a - b);
    sizes.forEach(size => select.add(new Option(number(size), String(size))));
    select.value = String(current || 20);
    select.addEventListener('change', () => {
      if (dt._triplanBulkCommunicationRunning) return;
      if (dt._triplanPlainTable) {
        dt._triplanPageSize = Number(select.value);
        dt._triplanPaginate = true;
        window.syncPanelTablePagination(dt._triplanTableElement, { page: 1 });
      } else dt.page.len(Number(select.value)).draw();
    });
    label.append(select);
    if (dt._triplanPlainTable || dt.settings?.()[0]?.oFeatures?.bPaginate !== false) display.append(label);
    const zoomLabel = element('label', 'crm-table-page-size crm-table-zoom-setting', t('Zoom'));
    const zoomSelect = element('select');
    zoomSelect.setAttribute('aria-label', t('Zoom du tableau'));
    zoomLevels.forEach(value => zoomSelect.add(new Option(`${value} %`, String(value))));
    zoomSelect.value = String(dt._triplanZoom || 100);
    zoomSelect.addEventListener('change', () => {
      const zoom = applyZoom(dt, zoomSelect.value);
      window.setAdminDatatableZoomPref?.(dt, zoom);
    });
    zoomLabel.append(zoomSelect);
    display.append(zoomLabel);
    header.append(display);
    menu.dispatchEvent(new CustomEvent('crm-table-settings', { bubbles: true, detail: { header, table: dt._triplanTableElement } }));
    const search = element('input', 'crm-table-column-search');
    search.type = 'search';
    search.placeholder = t('Rechercher une colonne…');
    search.setAttribute('aria-label', t('Rechercher une colonne'));
    search.value = chrome.columnQuery || '';
    const empty = element('li', 'crm-table-menu-empty', t('Aucune colonne trouvée.'));
    function filterColumns() {
      chrome.columnQuery = search.value;
      let count = 0;
      const query = normalize(search.value);
      menu.querySelectorAll('li').forEach(item => {
        if (!item.querySelector('input[data-column-id]')) return;
        item.hidden = !normalize(item.textContent).includes(query);
        if (!item.hidden) count++;
      });
      menu.querySelectorAll('.crm-column-dropdown__group').forEach(group => {
        let next = group.nextElementSibling, visible = false;
        while (next && !next.classList.contains('crm-column-dropdown__group')) {
          if (next.querySelector('input[data-column-id]') && !next.hidden) visible = true;
          next = next.nextElementSibling;
        }
        group.hidden = !visible;
      });
      empty.hidden = count > 0;
    }
    search.addEventListener('input', filterColumns);
    header.append(search);
    menu.prepend(header);
    menu.append(empty);
    filterColumns();
  }
  function activeFilters(dt) {
    return Object.entries(dt._triplanColFilters || {}).filter(([, value]) => window.isAdminDatatableColumnFilterActive(value));
  }
  function updateFilters(chrome) {
    if (chrome.mobileOnly) return;
    const { dt, filterButton, filterMenu, badge, filterClear } = chrome;
    const filters = activeFilters(dt);
    badge.textContent = number(filters.length);
    badge.hidden = !filters.length;
    filterClear.hidden = !filters.length || filterButton.hidden;
    filterClear.disabled = dt._triplanBulkCommunicationRunning === true;
    filterButton.classList.toggle('is-active', filters.length > 0);
    filterButton.setAttribute('aria-label', tn(filters.length, 'Filtres : {count} colonne', 'Filtres : {count} colonnes'));
    filterButton.title = filterButton.getAttribute('aria-label');
    const signature = JSON.stringify(filters);
    if (signature === chrome.filterSignature) return;
    chrome.filterSignature = signature;
    filterMenu.replaceChildren();
    const heading = element('div', 'crm-table-filter-heading');
    heading.append(element('strong', '', t('Filtres actifs')));
    const clear = element('button', 'crm-table-clear', t('Tout effacer'));
    clear.type = 'button';
    clear.disabled = !filters.length;
    clear.addEventListener('click', () => clearFilters(chrome));
    heading.append(clear);
    filterMenu.append(heading);
    if (!filters.length) filterMenu.append(element('p', 'crm-table-menu-empty', t('Aucun filtre de colonne.')));
    filters.forEach(([key, value]) => {
      const meta = window.getAdminDatatableColumnsMeta(dt).find(column => column.columnKey === key || column.name === key);
      const title = window.getAdminDatatableColumnTitle(meta) || key;
      const row = element('div', 'crm-table-filter-row');
      const description = element('div');
      description.append(element('strong', '', title), element('span', '', window.getAdminDatatableColumnFilterSummaryText(value, meta)));
      const remove = iconButton(t('Effacer le filtre {title}', {title}), 'xmark');
      remove.addEventListener('click', () => clearFilters(chrome, key));
      row.append(description, remove);
      filterMenu.append(row);
    });
  }
  function clearFilters(chrome, key) {
    const { dt } = chrome;
    if (dt._triplanBulkCommunicationRunning) return;
    if (key) delete dt._triplanColFilters[key];
    else dt._triplanColFilters = {};
    (dt._triplanFilterControls || []).forEach(entry => {
      if (!key || entry.columnKey === key) entry.control?.clear?.();
    });
    window.persistAdminDatatableColumnFiltersPrefs(dt);
    window.updateAdminDatatableColumnFilterSummary(dt);
    window.scheduleAdminDatatableInteractionRefresh(dt);
    window.reloadAdminDatatable(dt, true);
    updateFilters(chrome);
  }
  function updateFooter(chrome) {
    const { dt, footer } = chrome;
    if (!footer) return;
    const info = dt.page?.info?.();
    if (!info) return;
    chrome.total.textContent = t('Total : {count}', {count: number(info.recordsDisplay)});
    chrome.total.title = info.recordsTotal !== info.recordsDisplay ? `${number(info.recordsTotal)} lignes avant filtrage` : '';
    chrome.range.textContent = t('{start} à {end}', info.recordsDisplay ? {start: number(info.start + 1), end: number(info.end)} : {start: number(0), end: number(0)});
    chrome.previous.disabled = info.page <= 0 || dt._triplanBulkCommunicationRunning === true;
    chrome.next.disabled = info.page + 1 >= info.pages || !info.recordsDisplay || dt._triplanBulkCommunicationRunning === true;
    const select = chrome.menu?.querySelector(`select[aria-label="${t('Lignes par page')}"]`);
    if (select) select.value = String(dt.page.len());
  }
  function mountFooter(chrome, table, workspace) {
    const { dt } = chrome;
    if (!dt._triplanPlainTable) {
      const footer = element('div', 'crm-table-footer');
      const total = element('span', 'crm-table-total');
      const pager = element('nav', 'crm-table-pager');
      pager.setAttribute('aria-label', t('Pagination du tableau'));
      const previous = iconButton(t('Page précédente'), 'chevron-left');
      const next = iconButton(t('Page suivante'), 'chevron-right');
      const range = element('span', 'crm-table-range');
      range.setAttribute('aria-live', 'polite');
      previous.addEventListener('click', () => dt.page('previous').draw('page'));
      next.addEventListener('click', () => dt.page('next').draw('page'));
      pager.append(previous, range, next);
      footer.append(total, pager);
      const paginationSlot = workspace?.querySelector('[data-workspace-pagination]');
      if (paginationSlot) { paginationSlot.replaceChildren(footer); paginationSlot.classList.add('is-ready'); }
      else (table.closest('.dt-container') || table).after(footer);
      Object.assign(chrome, { footer, total, range, previous, next });
      dt.on?.('draw.crmChrome length.crmChrome search.crmChrome', () => { updateFooter(chrome); updateFilters(chrome); });
      dt.on?.('destroy.crmChrome', () => destroy(dt));
    }
  }
  // The classic CRM's adapters (mobile list, workshop table) are hooks here; CRM Next provides neither (#1187).
  const hook = name => window.CrmNextHooks?.get(name);
  function mount(dt, suppliedDropdown) {
    const table = dt?._triplanTableElement || dt?.table?.().node?.();
    if (!table?.isConnected || dt._triplanDestroying) return;
    const mobileOnly = !!hook('mobileTable')?.isMobileTable(dt);
    if (dt._triplanChrome && !!dt._triplanChrome.mobileOnly !== mobileOnly) destroy(dt);
    if (dt._triplanChrome) {
      updateSettings(dt._triplanChrome);
      updateFilters(dt._triplanChrome);
      updateFooter(dt._triplanChrome);
      hook('mobileTable')?.mount(dt);
      hook('tableDecorator')?.mount(dt);
      return dt._triplanChrome;
    }
    const container = dt._triplanContainer || table.closest('.card') || table.parentElement;
    dt._triplanTableElement ||= table;
    dt._triplanContainer ||= container;
    applyZoom(dt, window.getAdminDatatableZoomPref?.(dt) || 100);
    if (mobileOnly) {
      const chrome = { dt, mobileOnly: true };
      dt._triplanChrome = chrome;
      mountFooter(chrome, table, table.closest('[data-leads-workspace]'));
      chrome.cleanup = () => chrome.footer?.remove();
      updateFooter(chrome);
      hook('mobileTable').mount(dt);
      hook('tableDecorator')?.mount(dt);
      return chrome;
    }
    let dropdown = suppliedDropdown || container.querySelector('.column-dropdown');
    let toolbar = dropdown?.parentElement;
    const generated = !dropdown;
    if (!dropdown) {
      toolbar = element('div', 'crm-table-toolbar');
      dropdown = element('div', 'column-dropdown');
      dropdown.append(iconButton(t('Configurer le tableau'), 'sliders'), element('ul', 'dropdown-menu'));
      toolbar.append(dropdown);
      const wrapper = table.closest('.dt-container') || table.closest('.admin-datatable-scroll-shell') || table;
      wrapper.before(toolbar);
    }
    toolbar.classList.add('crm-table-toolbar');
    dropdown.classList.add('crm-table-settings');
    const oldButton = dropdown.querySelector('a, button');
    let settingsButton = oldButton;
    if (oldButton.tagName !== 'BUTTON') {
      settingsButton = element('button');
      settingsButton.id = oldButton.id;
      oldButton.replaceWith(settingsButton);
    }
    settingsButton.type = 'button';
    settingsButton.disabled = false;
    settingsButton.className = 'crm-table-icon';
    settingsButton.title = t('Configurer le tableau');
    settingsButton.setAttribute('aria-label', t('Configurer le tableau'));
    settingsButton.innerHTML = '<i class="fa-solid fa-sliders" aria-hidden="true"></i>';
    const menu = dropdown.querySelector('ul');
    // A reused table host can keep its toolbar across server/local remounts.
    menu.removeAttribute('popover');
    popover(settingsButton, menu);
    toolbar.querySelectorAll('.refresh_button, [data-wa-refresh], [data-editions-refresh]').forEach(button => button.remove());
    const searchButton = iconButton(t('Rechercher dans le tableau'), 'magnifying-glass');
    const searchWrap = element('div', 'crm-table-search');
    searchWrap.id = `crm-table-search-${++sequence}`;
    searchWrap.hidden = true;
    const search = element('input');
    search.type = 'search';
    search.placeholder = t('Rechercher dans le tableau…');
    search.setAttribute('aria-label', t('Rechercher dans le tableau'));
    search.value = dt.search?.() || dt._triplanSearch || '';
    searchButton.classList.toggle('is-active', Boolean(search.value));
    searchButton.setAttribute('aria-controls', searchWrap.id);
    searchButton.setAttribute('aria-expanded', 'false');
    searchWrap.append(search);
    toolbar.append(searchWrap, searchButton);
    const removeExport = window.CrmNextTableExport?.mount(dt, toolbar);
    // The existing creation action keeps its handlers; move its DOM group last.
    toolbar.querySelectorAll('.crm-leads-workspace-shell__toolbar-extra').forEach(group => toolbar.append(group));
    toolbar.querySelectorAll('button, a.btn').forEach(button => {
      if (!button.matches('[data-crm-table-create], .crm-table-create') && !/^(?:\+\s*)?(?:Ajouter|Créer)(?:\s|$)/.test(button.textContent.trim())) return;
      button.classList.add('crm-table-create');
      const labels = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      while (labels.nextNode()) labels.currentNode.textContent = labels.currentNode.textContent.replace(/Ajouter/g, t('Créer'));
      const group = button.closest('.crm-leads-workspace-shell__toolbar-extra, [data-crm-create-menu]') || button;
      group.classList.add('crm-table-create-slot');
      if (group.parentElement === toolbar) toolbar.append(group);
    });
    const page = table.closest('.crm-workspace-page');
    let resizePage;
    // Mixed table/form pages keep document scrolling; only table workspaces fill the viewport.
    if (page && page.dataset.crmTableLayout !== 'document' && !dt._triplanPlainTable) {
      page.classList.add('crm-table-viewport');
      resizePage = () => { if (page.getClientRects().length) page.style.setProperty('--crm-table-page-top', Math.max(0, page.getBoundingClientRect().top) + 'px'); };
      resizePage(); window.addEventListener('resize', resizePage);
    }
    searchButton.addEventListener('click', event => {
      event.stopPropagation();
      searchWrap.hidden = !searchWrap.hidden;
      searchButton.setAttribute('aria-expanded', String(!searchWrap.hidden));
      if (!searchWrap.hidden) search.focus();
    });
    let timer;
    function applySearch() {
      if (dt._triplanBulkCommunicationRunning) return;
      if (search.value !== (dt.search?.() || '') && dt._triplanSelectedIds?.size) window.clearAdminDatatableBulkSelection(dt);
      if (dt._triplanPlainTable) {
        dt._triplanSearch = search.value;
        window.syncPanelTablePagination(table, { page: 1 });
      } else dt.search(search.value).draw();
      searchButton.classList.toggle('is-active', Boolean(search.value));
    }
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(applySearch, 250); });
    search.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); clearTimeout(timer); applySearch(); }
      if (event.key === 'Escape') {
        event.stopPropagation(); searchWrap.hidden = true;
        searchButton.setAttribute('aria-expanded', 'false'); searchButton.focus();
      }
    });
    const closeSearch = event => {
      if (searchWrap.hidden || searchWrap.contains(event.target) || searchButton.contains(event.target)) return;
      clearTimeout(timer);
      if (search.value !== (dt._triplanPlainTable ? dt._triplanSearch || '' : dt.search?.() || '')) applySearch();
      searchWrap.hidden = true;
      searchButton.setAttribute('aria-expanded', 'false');
    };
    document.addEventListener('pointerdown', closeSearch, true);
    document.addEventListener('focusin', closeSearch);
    searchWrap.addEventListener('click', event => event.stopPropagation());
    const filterButton = iconButton(tn(0, 'Filtres : {count} colonne', 'Filtres : {count} colonnes'), 'filter');
    filterButton.classList.add('crm-table-filter-toggle');
    filterButton.append(element('span', '', t('Filtres')));
    const badge = element('span', 'crm-table-filter-count');
    filterButton.append(badge);
    const filterMenu = element('div', 'crm-table-filters');
    const filterClear = iconButton(t('Effacer tous les filtres'), 'xmark');
    filterClear.classList.add('crm-table-filter-clear');
    filterClear.hidden = true;
    const filterGroup = element('div', 'crm-table-filter-group');
    filterGroup.append(filterButton, filterClear);
    const workspace = dt._triplanPlainTable ? null : table.closest('[data-leads-workspace]');
    const filterSlot = workspace?.querySelector('.crm-leads-workspace-shell__toolbar') || toolbar;
    filterSlot.querySelector('[data-crm-filter-placeholder]')?.remove();
    filterSlot.prepend(filterGroup, filterMenu);
    function syncVisibility() {
      const controls = table.dataset.crmTableControls;
      dropdown.style.display = controls === 'search' ? 'none' : '';
      searchButton.hidden = dropdown.hidden;
      filterButton.hidden = Boolean(controls) || dropdown.hidden || dt._triplanPlainTable === true;
      filterGroup.hidden = filterButton.hidden;
      filterClear.hidden = filterButton.hidden || !activeFilters(dt).length;
      if (dropdown.hidden) { searchWrap.hidden = true; searchButton.setAttribute('aria-expanded', 'false'); }
    }
    const visibilityObserver = new MutationObserver(syncVisibility);
    visibilityObserver.observe(dropdown, { attributes: true, attributeFilter: ['hidden'] });
    syncVisibility();
    popover(filterButton, filterMenu);
    container.classList?.add('crm-table-controls-active');
    table.closest('.dt-container')?.setAttribute('data-crm-table-chrome', '1');
    const chrome = { dt, toolbar, dropdown, menu, searchButton, searchWrap, filterButton, filterMenu, filterClear, badge, generated };
    filterClear.addEventListener('click', () => { clearFilters(chrome); filterButton.focus(); });
    const toolbarHost = table.dataset.crmToolbarHost && document.querySelector(table.dataset.crmToolbarHost);
    if (toolbarHost) toolbarHost.prepend(toolbar);
    dt._triplanChrome = chrome;
    mountFooter(chrome, table, workspace);
    chrome.cleanup = () => {
      removeExport?.();
      clearTimeout(timer);
      document.removeEventListener('pointerdown', closeSearch, true);
      document.removeEventListener('focusin', closeSearch);
      if (resizePage) window.removeEventListener('resize', resizePage);
      visibilityObserver.disconnect();
      searchButton.remove(); searchWrap.remove(); filterGroup.remove(); filterMenu.remove();
      chrome.footer?.remove();
      menu._crmPopoverEvents?.abort();
      if (menu.isConnected && menu.hidePopover && menu.matches(':popover-open')) menu.hidePopover();
      menu.querySelector('.crm-table-settings-header')?.remove();
      menu.querySelector('.crm-table-menu-empty')?.remove();
      if (generated) toolbar.remove();
    };
    if (generated) window.renderAdminDatatableColumnDropdown(dt, toolbar);
    updateSettings(chrome); updateFilters(chrome); updateFooter(chrome);
    hook('mobileTable')?.mount(dt);
    hook('tableDecorator')?.mount(dt);
    return chrome;
  }
  function destroy(dt) {
    dt?.off?.('.crmChrome');
    dt?._triplanChrome?.cleanup();
    if (dt) delete dt._triplanChrome;
  }
  window.CrmNextTableChrome = { mount, destroy, sync: dt => {
    if (dt?._triplanChrome) { updateFilters(dt._triplanChrome); updateFooter(dt._triplanChrome); }
  } };
})();
