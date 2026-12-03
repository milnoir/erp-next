/* Shell: navigation (expanded, icon rail, phone drawer and dock), header search, create and account menu.
   Navigation, brand and user come from CrmConfig; pages come from registered modules. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { $, $$, esc, icon, initials, anchor, normalize } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);
  const L = (value) => Crm.i18n.label(value);
  const mobile = matchMedia('(max-width: 1000px)');

  let options, app, collapsed = false, railPanel, railTrigger, searchVersion = 0, searchTimer, results = [];
  let activeModule = null;

  const itemLabel = (item) => L(item.label ?? options.modules.get(item.module)?.label ?? item.module);
  const itemIcon = (item) => item.icon ?? options.modules.get(item.module)?.icon ?? 'circle';
  const itemHref = (item) => item.href ?? `#/${item.module}`;

  /* Navigation markup */
  function navItem(item) {
    const count = item.count != null ? `<span class="nav-count">${esc(item.count)}</span>` : '';
    return `<a class="nav-item" href="${esc(itemHref(item))}" data-nav-module="${esc(item.module || '')}">${icon(itemIcon(item))}<span class="nav-label">${esc(itemLabel(item))}</span>${count}</a>`;
  }
  function navGroup(group, index) {
    return `<details class="nav-group" data-nav-group="${index}" ${group.open ? 'open' : ''}><summary>${icon(group.icon || 'folder')}<span class="nav-label">${esc(L(group.group))}</span>${icon('chevron-right').replace('class="', 'class="nav-chevron ')}</summary>
      <div class="nav-children">${group.children.map(navItem).join('')}</div></details>`;
  }
  function renderNav() {
    const nav = options.config.navigation || [];
    $('.expanded-nav').innerHTML = nav.map((entry, index) => entry.section ? `<div class="nav-section">${esc(L(entry.section))}</div>` : entry.group ? navGroup(entry, index) : navItem(entry)).join('');
    $('.rail-nav').innerHTML = nav.map((entry, index) => {
      if (entry.section) return index ? '<span class="rail-divider" aria-hidden="true"></span>' : '';
      if (entry.group) return `<button type="button" class="rail-button" data-rail="${index}" aria-expanded="false" aria-label="${esc(L(entry.group))}" title="${esc(L(entry.group))}">${icon(entry.icon || 'folder')}</button>`;
      return `<a class="rail-button" href="${esc(itemHref(entry))}" data-nav-module="${esc(entry.module || '')}" aria-label="${esc(itemLabel(entry))}" title="${esc(itemLabel(entry))}">${icon(itemIcon(entry))}</a>`;
    }).join('');
    renderDock();
    syncActive();
  }

  function renderDock() {
    const dock = $('.mobile-dock');
    const entries = options.config.dock || [];
    dock.style.setProperty('--dock-columns', String(entries.length || 1));
    dock.innerHTML = entries.map((entry) => {
      if (entry === 'create') return `<button type="button" class="mobile-create" data-action="create" aria-label="${esc(t('header.create'))}">${icon('plus')}</button>`;
      if (entry === 'menu') return `<button type="button" data-action="toggle-nav" aria-label="${esc(t('nav.open'))}">${icon('bars')}</button>`;
      if (entry === 'search') return `<button type="button" data-action="focus-search" aria-label="${esc(t('search.label'))}">${icon('magnifying-glass')}</button>`;
      const item = typeof entry === 'string' ? { module: entry } : entry;
      return `<a href="${esc(itemHref(item))}" data-nav-module="${esc(item.module || '')}" aria-label="${esc(itemLabel(item))}">${icon(itemIcon(item))}</a>`;
    }).join('');
    dock.hidden = !entries.length;
  }

  /** Highlight the current page; a closed ancestor group carries the selection instead. */
  function syncActive(moduleId = activeModule) {
    activeModule = moduleId;
    $$('[data-nav-module]').forEach((node) => {
      const on = node.dataset.navModule === moduleId && moduleId;
      if (node.classList.contains('rail-button')) node.classList.toggle('active', Boolean(on));
      else if (on) node.setAttribute('aria-current', 'page'); else node.removeAttribute('aria-current');
    });
    $$('.expanded-nav summary.nav-selected').forEach((node) => node.classList.remove('nav-selected'));
    $$('.rail-button[data-rail]').forEach((node) => node.classList.remove('active'));
    const leaf = $(`.expanded-nav [data-nav-module="${CSS.escape(moduleId || '')}"]`);
    if (!leaf) return;
    const group = leaf.closest('details.nav-group');
    if (group && !group.open) group.querySelector('summary').classList.add('nav-selected');
    if (group) $(`.rail-button[data-rail="${group.dataset.navGroup}"]`)?.classList.add('active');
  }

  /* Collapse, rail and phone drawer */
  function syncNav() {
    const compact = collapsed && !mobile.matches;
    const open = app.classList.contains('nav-open');
    app.classList.toggle('nav-collapsed', compact);
    $('.expanded-nav').hidden = compact;
    $('.rail-nav').hidden = !compact;
    $('.main-shell').inert = mobile.matches && open;
    $('.nav-backdrop').hidden = !open;
    $$('[data-action="toggle-nav"]').forEach((button) => {
      const label = mobile.matches ? t(open ? 'nav.close' : 'nav.open') : t(compact ? 'nav.expand' : 'nav.collapse');
      button.setAttribute('aria-expanded', String(mobile.matches ? open : !compact));
      button.setAttribute('aria-label', label);
      button.title = label;
    });
    if (!compact) closeRail();
  }
  function toggleNav() {
    if (mobile.matches) {
      app.classList.toggle('nav-open');
      syncNav();
      // Wait for the drawer to become visible: a hidden element cannot take focus.
      if (app.classList.contains('nav-open')) requestAnimationFrame(() => requestAnimationFrame(() => ($('.sidebar .nav-item[aria-current]') || $('.sidebar .nav-item'))?.focus()));
      else $('.mobile-nav-toggle')?.focus();
      return;
    }
    collapsed = !collapsed;
    Crm.store.prefs.set('nav-collapsed', collapsed);
    syncNav();
    dispatchEvent(new Event('resize'));
  }
  function closeDrawer() { if (app.classList.contains('nav-open')) { app.classList.remove('nav-open'); syncNav(); } }

  function openRail(button) {
    if (railTrigger === button) return closeRail(true);
    closeRail();
    const group = options.config.navigation[Number(button.dataset.rail)];
    railPanel.innerHTML = `<h2>${esc(L(group.group))}</h2><div class="nav-children">${group.children.map(navItem).join('')}</div>`;
    railPanel.showPopover();
    anchor(railPanel, button, { align: 'side' });
    railTrigger = button;
    button.setAttribute('aria-expanded', 'true');
    syncActive();
    railPanel.querySelector('.nav-item')?.focus();
  }
  function closeRail(restore = false) {
    if (!railTrigger) return;
    railTrigger.setAttribute('aria-expanded', 'false');
    if (restore) railTrigger.focus();
    railTrigger = null;
    try { railPanel.hidePopover(); } catch { /* closed */ }
  }

  /* Global search: sequenced requests, so a late answer never replaces a newer one. */
  function closeSearch() {
    searchVersion++;
    try { $('#global-results').hidePopover(); } catch { /* closed */ }
    $('#global-search').setAttribute('aria-expanded', 'false');
  }
  function showResults(html) {
    const panel = $('#global-results');
    panel.innerHTML = html;
    if (!panel.matches(':popover-open')) panel.showPopover();
    anchor(panel, $('.global-search'), { align: 'start' });
    $('#global-search').setAttribute('aria-expanded', 'true');
  }
  async function runSearch(query) {
    const version = ++searchVersion;
    if (!query.trim()) return closeSearch();
    showResults(`<p class="search-empty">${esc(t('search.loading'))}</p>`);
    try {
      const found = await options.search(query);
      if (version !== searchVersion) return;
      results = found;
      showResults(found.length ? found.map((result, index) => `<button type="button" class="global-result" data-result="${index}">
          <span class="result-symbol">${icon(result.icon || 'file')}</span><span><strong>${esc(result.title)}</strong><small>${esc(result.subtitle || '')}</small></span>
          <span class="result-id">#${esc(result.id)}</span></button>`).join('')
        : `<p class="search-empty">${esc(t('search.empty', { query }))}</p>`);
    } catch {
      if (version === searchVersion) showResults(`<p class="search-empty">${esc(t('search.failed'))}</p>`);
    }
  }

  /* Account menu */
  function openAccount(trigger) {
    const user = options.config.user || {};
    const locales = Crm.i18n.locales;
    const panel = $('#account-menu');
    panel.innerHTML = `<div class="account-head"><span class="avatar small">${esc(user.initials || initials(user.name))}</span><span><strong>${esc(user.name || '')}</strong><small>${esc(L(user.role) || '')}</small></span></div>
      <label class="account-action">${icon('moon')}<span>${esc(t('account.theme'))}</span><input type="checkbox" class="crm-toggle" role="switch" data-theme-toggle ${document.documentElement.dataset.theme === 'dark' ? 'checked' : ''}></label>
      ${locales.length > 1 ? `<label class="account-action">${icon('language')}<span>${esc(t('account.language'))}</span><select data-locale-select>${locales.map((code) => `<option value="${code}" ${code === Crm.i18n.locale ? 'selected' : ''}>${code.toUpperCase()}</option>`).join('')}</select></label>` : ''}
      <button type="button" class="account-action" data-action="reset-layout">${icon('table-columns')}<span>${esc(t('account.resetLayout'))}</span></button>
      ${user.logoutUrl ? `<a class="account-action" href="${esc(user.logoutUrl)}">${icon('arrow-right-from-bracket')}<span>${esc(t('account.signOut'))}</span></a>` : ''}`;
    panel.showPopover();
    anchor(panel, trigger, { align: trigger.closest('.sidebar') ? 'side' : 'end' });
    panel.querySelector('input, select, button, a')?.focus();
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
    Crm.store.prefs.set('theme', document.documentElement.dataset.theme);
    document.dispatchEvent(new CustomEvent('crm:theme', { detail: { theme } }));
  }

  function renderStatic() {
    const { brand = {}, user = {}, environment } = options.config;
    $('.brand').setAttribute('aria-label', t('nav.home', { brand: brand.product || brand.name || '' }));
    $('.brand-name').textContent = brand.name || '';
    if (brand.logo) document.documentElement.style.setProperty('--brand-mask', `url("${new URL(brand.logo, document.baseURI).href}")`);
    $('.workspace-switch').hidden = !brand.workspace;
    $('.workspace-logo').textContent = initials(brand.product || brand.name).slice(0, 1);
    $('.workspace-switch .workspace-copy').innerHTML = `${esc(brand.product || '')}<small>${esc(L(brand.workspace) || '')}</small>`;
    $('.environment-mark').hidden = !environment;
    $('.environment-mark .environment-label').textContent = L(environment) || '';
    $$('.user-initials').forEach((node) => { node.textContent = user.initials || initials(user.name); });
    $('.profile-copy').innerHTML = `${esc(user.name || '')}<small>${esc(L(user.role) || '')}</small>`;
    $$('[data-action="account"]').forEach((node) => node.setAttribute('aria-label', t('header.account', { name: user.name || '' })));
    $('#global-search').placeholder = t('search.placeholder');
    $('.search-key').textContent = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K';
    $('#global-search').setAttribute('aria-label', t('search.label'));
    $('.global-create .label').textContent = t('header.create');
    $('.global-create').setAttribute('aria-label', t('header.create'));
    $('.sidebar').setAttribute('aria-label', t('nav.main'));
    $('.expanded-nav').setAttribute('aria-label', t('nav.menu'));
    $('.rail-nav').setAttribute('aria-label', t('nav.shortcuts'));
    $('.skip-link').textContent = t('skip.content');
    document.title = brand.product || brand.name || document.title;
  }

  function init(init) {
    options = init;
    app = $('#app');
    railPanel = $('#rail-menu');
    collapsed = Crm.store.prefs.get('nav-collapsed', false) === true;
    renderStatic();
    renderNav();
    syncNav();
    mobile.addEventListener('change', () => { app.classList.remove('nav-open'); syncNav(); });

    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action], [data-rail], [data-nav-module], [data-result]');
      if (!target) return;
      if (target.dataset.rail !== undefined) return openRail(target);
      if (target.dataset.result !== undefined) { const result = results[Number(target.dataset.result)]; closeSearch(); $('#global-search').value = ''; options.onResult(result); return; }
      if (target.dataset.navModule !== undefined) { closeRail(); closeDrawer(); return; }
      const action = target.dataset.action;
      if (action === 'toggle-nav') toggleNav();
      else if (action === 'create') { closeDrawer(); options.onCreate(target); }
      else if (action === 'account') openAccount(target);
      else if (action === 'focus-search') $('#global-search').focus();
      else if (action === 'reset-layout') { try { $('#account-menu').hidePopover(); } catch { /* closed */ } options.onResetLayout(); }
    });
    document.addEventListener('change', (event) => {
      if (event.target.matches('[data-theme-toggle]')) setTheme(event.target.checked ? 'dark' : 'light');
      if (event.target.matches('[data-locale-select]')) { Crm.store.prefs.set('locale', event.target.value); location.reload(); }
    });
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('#global-search').focus(); $('#global-search').select(); }
      if (event.key === 'Escape') { if (railTrigger) closeRail(true); else if (app.classList.contains('nav-open')) { closeDrawer(); $('.mobile-nav-toggle').focus(); } }
    });
    railPanel.addEventListener('toggle', (event) => { if (event.newState === 'closed' && railTrigger) { railTrigger.setAttribute('aria-expanded', 'false'); railTrigger = null; } });

    const search = $('#global-search');
    search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runSearch(search.value), 160); });
    search.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); $('#global-results .global-result')?.focus(); }
      if (event.key === 'Enter') { event.preventDefault(); $('#global-results .global-result')?.click(); }
      if (event.key === 'Escape') { closeSearch(); search.blur(); }
    });
    $('#global-results').addEventListener('keydown', (event) => {
      const list = $$('#global-results .global-result'), index = list.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') { event.preventDefault(); list[Math.min(index + 1, list.length - 1)]?.focus(); }
      if (event.key === 'ArrowUp') { event.preventDefault(); if (index <= 0) search.focus(); else list[index - 1].focus(); }
      if (event.key === 'Escape') { closeSearch(); search.focus(); }
    });
    $('#global-results').addEventListener('toggle', (event) => { if (event.newState === 'closed') search.setAttribute('aria-expanded', 'false'); });
    $$('.expanded-nav').forEach((nav) => nav.addEventListener('toggle', () => syncActive(), true));
  }

  Crm.shell = {
    init, syncActive, setTheme, closeSearch,
    setTitle(text) { $('.page-title').textContent = text; },
    /** Client-side helper for providers without a search endpoint. */
    match: (text, query) => normalize(text).includes(normalize(query)),
  };
})();
