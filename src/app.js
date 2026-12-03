/* Application orchestration: module registry, routing, open-record tabs, record lifecycle and creation.
   Modules describe content; this file wires them into the shared shell, collection and workspace. */
(() => {
  'use strict';
  const Crm = (window.Crm = window.Crm || {});
  const { $, esc, icon } = Crm.dom;
  const t = (...args) => Crm.i18n.t(...args);
  const L = (value) => Crm.i18n.label(value);
  const { toast, confirm, openDialog } = Crm.feedback;

  const modules = new Map();
  const entries = new Map();          // `${module}:${id}` -> {key, module, id, data, draft, errors, status, ...}
  const pages = new Map();            // page id -> {keys: [], current: key|null}
  let page = null, collection, tabs, started = false, loadToken = 0;

  /* Registry */
  function registerModule(definition) {
    if (!definition?.id || !definition.provider) throw new Error('A module needs an id and a provider.');
    const module = {
      icon: 'folder', columns: [{ key: 'name', label: 'Name', width: 240, sortable: true }], sections: [], actions: [],
      ...definition,
    };
    module.collapsedSections = Crm.store.prefs.get(`sections:${module.id}`, {}) || {};
    modules.set(module.id, module);
    if (started) Crm.shell.syncActive(page);
    return module;
  }
  const titleOf = (module, data) => (module.title ? module.title(data) : data?.name ?? `#${data?.id}`);
  const pageState = (id = page) => {
    if (!pages.has(id)) pages.set(id, { keys: [], current: null, ...(Crm.store.session.get(`tabs:${id}`) || {}) });
    return pages.get(id);
  };
  const persistTabs = () => Crm.store.session.set(`tabs:${page}`, pageState());
  const currentEntry = () => entries.get(pageState().current) || null;
  const keyOf = (moduleId, id) => `${moduleId}:${id}`;

  /* Entries: one per open record, shared by every page that shows it. */
  function ensureEntry(moduleId, id) {
    const key = keyOf(moduleId, id);
    if (!entries.has(key)) {
      const module = modules.get(moduleId);
      const entry = { key, module, id: String(id), data: null, draft: {}, errors: {}, status: 'loading', collapsed: module.collapsedSections };
      entries.set(key, entry);
      loadEntry(entry);
    }
    return entries.get(key);
  }

  async function loadEntry(entry, { keepDraft = false } = {}) {
    const token = (entry.token = ++loadToken);
    entry.status = entry.data && keepDraft ? entry.status : 'loading';
    if (entry.status === 'loading') renderWorkspaceIf(entry);
    try {
      const data = await entry.module.provider.get(entry.id);
      if (entry.token !== token || entries.get(entry.key) !== entry) return;   // closed or superseded
      entry.data = data;
      entry.status = 'ready';
      entry.conflict = false;
      if (keepDraft) Object.keys(entry.draft).forEach((key) => { if ((data[key] ?? '') === (entry.draft[key] ?? '')) delete entry.draft[key]; });
      else entry.draft = {};
    } catch (error) {
      if (entry.token !== token || entries.get(entry.key) !== entry) return;
      entry.status = 'error';
      entry.error = error.message;
    }
    syncTabs();
    renderWorkspaceIf(entry);
  }

  function renderWorkspaceIf(entry) { if (pageState().current === entry.key) renderWorkspace(); }

  /* Workspace rendering */
  function renderWorkspace({ restoreScroll = true } = {}) {
    const entry = currentEntry();
    Crm.record.render($('#record-content'), entry);
    const scroll = $('.record-scroll');
    scroll.scrollTop = restoreScroll && entry ? entry.scroll || 0 : 0;
    syncWorkspaceBar();
  }

  function syncTabs({ newKey = null } = {}) {
    const state = pageState();
    const list = state.keys.map((key) => {
      const entry = entries.get(key);
      const label = entry?.data ? titleOf(entry.module, entry.data) : entry?.status === 'error' ? `#${entry.id}` : '…';
      return { key, label, dirty: entry ? Crm.record.isDirty(entry) : false };
    });
    tabs.sync(list, state.current, { newKey });
    syncWorkspaceBar();
    collection?.markers();
  }

  function syncWorkspaceBar() {
    const state = pageState(), count = state.keys.length, index = state.keys.indexOf(state.current);
    $('.tab-position').textContent = count ? t('tabs.position', { index: index + 1, count }) : '';
    $('[data-action="prev-tab"]').disabled = count < 2;
    $('[data-action="next-tab"]').disabled = count < 2;
    $('[data-action="close-all"]').hidden = count < 2;
    $('[data-action="all-tabs"]').hidden = !tabs.overflowing();
    $('#app').classList.toggle('has-records', count > 0);
  }

  /* Tab lifecycle */
  function openRecord(moduleId, id, { focusTab = false } = {}) {
    const state = pageState(), key = keyOf(moduleId, id);
    const isNew = !state.keys.includes(key);
    rememberScroll();
    if (Crm.layout.mode === 'table') Crm.layout.setMode('table');   // leave the full-width table to show the record
    if (isNew) {
      const at = state.current ? state.keys.indexOf(state.current) + 1 : state.keys.length;
      state.keys.splice(at, 0, key);
    }
    state.current = key;
    ensureEntry(moduleId, id);
    persistTabs();
    syncTabs({ newKey: isNew ? key : null });
    renderWorkspace();
    $('#app').classList.add('has-open-record');
    updateHash();
    if (focusTab) tabs.focusCurrent();
  }

  function selectTab(key) {
    const state = pageState();
    if (state.current === key) { $('#app').classList.add('has-open-record'); return; }
    rememberScroll();
    state.current = key;
    persistTabs();
    syncTabs();
    renderWorkspace();
    $('#app').classList.add('has-open-record');
    updateHash();
  }

  async function closeTab(key, { force = false } = {}) {
    const entry = entries.get(key), state = pageState();
    if (!force && entry && Crm.record.isDirty(entry)) {
      const ok = await confirm({ title: t('confirm.discardTitle'), body: esc(t('confirm.discardBody', { name: entry.data ? titleOf(entry.module, entry.data) : `#${entry.id}` })), confirmLabel: t('confirm.discard'), cancelLabel: t('confirm.keep'), tone: 'danger' });
      if (!ok) return false;
    }
    const index = state.keys.indexOf(key);
    if (index < 0) return true;
    state.keys.splice(index, 1);
    if (state.current === key) state.current = state.keys[Math.min(index, state.keys.length - 1)] || null;
    const stillOpen = [...pages.values()].some((other) => other.keys.includes(key));
    if (!stillOpen) entries.delete(key);
    persistTabs();
    syncTabs();
    renderWorkspace();
    if (!state.current) $('#app').classList.remove('has-open-record');
    updateHash();
    return true;
  }

  async function closeAll() {
    const state = pageState();
    const dirty = state.keys.map((key) => entries.get(key)).filter((entry) => entry && Crm.record.isDirty(entry));
    if (dirty.length && !(await confirm({ title: t('confirm.discardTitle'), body: esc(dirty.map((entry) => titleOf(entry.module, entry.data)).join(', ')), confirmLabel: t('confirm.discard'), cancelLabel: t('confirm.keep'), tone: 'danger' }))) return;
    for (const key of [...state.keys]) await closeTab(key, { force: true });
  }

  function stepTab(direction) {
    const state = pageState();
    if (state.keys.length < 2) return;
    const index = state.keys.indexOf(state.current);
    selectTab(state.keys[(index + direction + state.keys.length) % state.keys.length]);
  }

  function rememberScroll() { const entry = currentEntry(); if (entry) entry.scroll = $('.record-scroll').scrollTop; }

  /* Save boundary: only a server-confirmed result clears the draft. */
  async function saveEntry(entry) {
    const host = $('#record-content');
    if (!Crm.record.validate(host, entry)) {
      entry.saveError = t('record.invalid');
      renderWorkspace({ restoreScroll: true });
      host.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }
    const patch = Crm.record.patchOf(entry);
    entry.saving = true; entry.saveError = '';
    Crm.record.refreshSaveBar(host, entry);
    try {
      const data = await entry.module.provider.update(entry.id, patch, { revision: entry.data.revision });
      entry.data = data; entry.draft = {}; entry.errors = {}; entry.saving = false;
      if (entries.get(entry.key) === entry) {
        renderWorkspaceIf(entry);
        syncTabs();
        collection.reload();
        toast(t('record.saved'));
      }
    } catch (error) {
      entry.saving = false;
      if (error.code === 'conflict') entry.conflict = true; else entry.saveError = error.message || t('error.unknown');
      if (error.code === 'invalid' && error.details) entry.errors = { ...error.details };
      if (pageState().current === entry.key) { if (error.code === 'invalid') renderWorkspace(); else Crm.record.refreshSaveBar(host, entry); }
      toast(entry.conflict ? t('record.conflict') : t('record.saveFailed', { reason: entry.saveError || error.message }), { tone: 'error' });
    }
  }

  /* Context handed to module actions: they call back into the shared lifecycle, never into the DOM. */
  function actionContext(module) {
    return {
      module, toast, confirm, t,
      open: (moduleId, id) => openRecord(moduleId, id),
      reload: () => collection.reload(),
      refresh: async (id) => { const entry = entries.get(keyOf(module.id, id)); if (entry) await loadEntry(entry); },
      async remove(record) {
        const name = titleOf(module, record);
        const ok = await confirm({ title: t('confirm.deleteTitle', { name }), body: esc(t('confirm.deleteBody')), confirmLabel: t('record.delete'), tone: 'danger' });
        if (!ok) return false;
        try {
          await module.provider.remove(record.id);
        } catch (error) { toast(t('record.saveFailed', { reason: error.message }), { tone: 'error' }); return false; }
        const key = keyOf(module.id, record.id);
        for (const [pageId, state] of pages) {
          if (!state.keys.includes(key)) continue;
          state.keys = state.keys.filter((k) => k !== key);
          if (state.current === key) state.current = state.keys[0] || null;
          Crm.store.session.set(`tabs:${pageId}`, state);
        }
        entries.delete(key);
        syncTabs(); renderWorkspace(); collection.reload();
        toast(t('record.deleted', { name }));
        return true;
      },
      create: (values) => createRecord(module, values),
    };
  }

  async function runAction(module, actionId, record) {
    const action = module.actions.find((candidate) => candidate.id === actionId);
    if (!action?.run) return toast(t('action.unavailable'), { tone: 'error' });
    await action.run(record, actionContext(module));
  }

  /* Creation: a dialog with the module's creation fields; the record opens once the server created it. */
  async function createRecord(module, initial = {}) {
    if (!module.provider.capabilities?.create) return toast(t('action.unavailable'), { tone: 'error' });
    const fields = module.createFields || Crm.record.fieldsOf(module).filter((field) => field.required);
    const dialogEntry = { key: `new-${module.id}`, module: { ...module, provider: { capabilities: { update: true } } }, id: 'new', data: { readonly: false }, draft: { ...initial }, errors: {} };
    const body = `<div class="dialog-fields">${fields.map((field) => Crm.record.fieldMarkup(field, dialogEntry)).join('')}</div>`;
    const created = await openDialog({
      title: t('create.title', { item: L(module.itemLabel || module.label).toLowerCase() }),
      body,
      actions: `<button class="button" value="cancel" formnovalidate>${esc(t('confirm.cancel'))}</button><button class="button primary" value="create">${icon('plus')}${esc(t('create.submit'))}</button>`,
      onSubmit: async (form) => {
        const values = { ...(module.createDefaults || {}), ...initial };
        let valid = true;
        fields.forEach((field) => {
          const input = form.querySelector(`[data-field="${CSS.escape(field.key)}"]`);
          const value = input.type === 'checkbox' ? input.checked : field.type === 'number' && input.value !== '' ? Number(input.value) : input.value.trim();
          values[field.key] = value;
          const message = field.required && (value === '' || value == null) ? t('record.required') : !input.checkValidity() ? input.validationMessage : field.validate?.(value, values) || '';
          const wrapper = input.closest('.field');
          wrapper.querySelector('.field-error')?.remove();
          if (message) { valid = false; input.setAttribute('aria-invalid', 'true'); wrapper.setAttribute('data-invalid', ''); wrapper.insertAdjacentHTML('beforeend', `<span class="field-error">${esc(message)}</span>`); }
          else { input.removeAttribute('aria-invalid'); wrapper.removeAttribute('data-invalid'); }
        });
        if (!valid) { form.querySelector('[aria-invalid="true"]')?.focus(); return false; }
        try { return await module.provider.create(values); } catch (error) { toast(t('record.saveFailed', { reason: error.message }), { tone: 'error' }); return false; }
      },
    });
    if (!created || typeof created !== 'object') return null;
    if (page !== module.id) navigate(module.id);
    collection.reload({ reset: true });
    openRecord(module.id, created.id);
    toast(t('record.created', { name: titleOf(module, created) }));
    return created;
  }
  function onCreate(trigger) {
    const current = modules.get(page);
    if (current?.provider.capabilities?.create) return createRecord(current);
    const creatable = [...modules.values()].filter((module) => module.provider.capabilities?.create);
    if (!creatable.length) return toast(t('action.unavailable'), { tone: 'error' });
    Crm.menu.open(trigger, creatable.map((module) => ({ id: module.id, label: L(module.itemLabel || module.label), icon: module.icon })), (id) => createRecord(modules.get(id)), { label: t('create.choose') });
  }

  /* Global search across every module that supports it; results open in their own page. */
  async function search(query) {
    const searchable = [...modules.values()].filter((module) => module.provider.search && !module.provider.unavailable);
    const batches = await Promise.all(searchable.map(async (module) => {
      try {
        const rows = await module.provider.search(query, { limit: 4 });
        return rows.map((row) => ({ module: module.id, id: row.id, icon: module.icon, title: titleOf(module, row), subtitle: [L(module.itemLabel || module.label), module.subtitle?.(row)].filter(Boolean).join(' · ') }));
      } catch { return []; }
    }));
    return batches.flat();
  }

  /* Routing: #/page or #/page/id (or #/page/module:id for a related record opened in another page). */
  function parseHash() {
    const [, pageId = '', tab = ''] = location.hash.match(/^#\/([^/]*)\/?(.*)$/) || [];
    return { pageId: decodeURIComponent(pageId), tab: decodeURIComponent(tab) };
  }
  function updateHash() {
    const current = pageState().current;
    const tab = current ? (current.startsWith(`${page}:`) ? current.slice(page.length + 1) : current) : '';
    const next = `#/${encodeURIComponent(page)}${tab ? `/${encodeURIComponent(tab).replace(/%3A/gi, ':')}` : ''}`;
    if (location.hash !== next) history.replaceState(null, '', next);
  }

  function navigate(pageId, tab = '') {
    const module = modules.get(pageId) || modules.get(window.CrmConfig?.defaultPage) || modules.values().next().value;
    if (!module) return;
    if (page !== module.id) {
      rememberScroll();
      page = module.id;
      Crm.shell.syncActive(page);
      Crm.shell.setTitle(L(module.label));
      document.title = `${L(module.label)} · ${window.CrmConfig?.brand?.product || ''}`;
      Crm.layout.use(page, module.layout);
      collection.use(module);
      pageState().keys.forEach((key) => { const [moduleId, ...rest] = key.split(':'); if (modules.has(moduleId)) ensureEntry(moduleId, rest.join(':')); });
      pageState().keys = pageState().keys.filter((key) => entries.has(key));
      syncTabs();
      renderWorkspace();
      $('#app').classList.remove('has-open-record');
    }
    if (tab) {
      const [maybeModule, ...rest] = tab.split(':');
      if (rest.length && modules.has(maybeModule)) openRecord(maybeModule, rest.join(':'));
      else openRecord(page, tab);
    } else updateHash();
  }

  /* Wiring */
  function bindWorkspace() {
    const host = $('#record-content');
    host.addEventListener('input', (event) => {
      const entry = currentEntry();
      if (!entry || !event.target.dataset.field) return;
      const wasDirty = Crm.record.isDirty(entry);
      Crm.record.readInput(entry, event.target);
      Crm.record.refreshSaveBar(host, entry);
      if (wasDirty !== Crm.record.isDirty(entry)) syncTabs();
    });
    host.addEventListener('toggle', (event) => {
      const section = event.target.closest?.('[data-section]');
      const entry = currentEntry();
      if (!section || !entry) return;
      entry.module.collapsedSections[section.dataset.section] = !section.open;
      Crm.store.prefs.set(`sections:${entry.module.id}`, entry.module.collapsedSections);
    }, true);
    host.addEventListener('submit', (event) => event.preventDefault());
    host.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); const entry = currentEntry(); if (entry && Crm.record.isDirty(entry) && !entry.saving) saveEntry(entry); }
    });
    host.addEventListener('click', async (event) => {
      const target = event.target.closest('[data-action], [data-related-module]');
      const entry = currentEntry();
      if (!target || !entry) return;
      if (target.dataset.relatedModule) return openRecord(target.dataset.relatedModule, target.dataset.relatedId);
      const action = target.dataset.action;
      if (action === 'save-record') saveEntry(entry);
      else if (action === 'cancel-record') { entry.draft = {}; entry.errors = {}; entry.saveError = ''; renderWorkspace(); syncTabs(); }
      else if (action === 'reload-record') loadEntry(entry, { keepDraft: true });
      else if (action === 'retry-record') loadEntry(entry);
      else if (action === 'copy-id') Crm.feedback.copy(target, String(entry.id));
      else if (action === 'record-menu') {
        const items = entry.module.actions.filter((a) => a.scope !== 'row' && (!a.visible || a.visible(entry.data)))
          .map((a) => ({ id: a.id, label: L(a.label), icon: a.icon, danger: a.danger, disabled: (a.enabled && !a.enabled(entry.data)) || (a.requiresEdit && entry.data.readonly) }));
        Crm.menu.open(target, items, (id) => runAction(entry.module, id, entry.data), { label: t('record.actions') });
      }
    });

    tabs = Crm.tabs.create({
      rail: $('.record-tabs'),
      onSelect: selectTab,
      onClose: (key) => closeTab(key),
      onReorder: (keys) => { pageState().keys = keys; persistTabs(); syncWorkspaceBar(); },
    });

    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target || target.closest('#record-content')) return;
      const action = target.dataset.action;
      if (action === 'prev-tab') stepTab(-1);
      else if (action === 'next-tab') stepTab(1);
      else if (action === 'close-all') closeAll();
      else if (action === 'swap-panes') Crm.layout.swap();
      else if (action === 'maximize-list') Crm.layout.setMode('table');
      else if (action === 'maximize-record') Crm.layout.setMode('record');
      else if (action === 'back-to-list') { $('#app').classList.remove('has-open-record'); if (Crm.layout.mode === 'record') Crm.layout.setMode('record'); }
      else if (action === 'all-tabs') {
        const state = pageState();
        Crm.menu.open(target, state.keys.map((key) => { const entry = entries.get(key); return { id: key, label: entry?.data ? titleOf(entry.module, entry.data) : key, icon: entry?.module.icon, current: key === state.current }; }), selectTab, { label: t('tabs.all') });
      }
    });
    new ResizeObserver(() => syncWorkspaceBar()).observe($('.record-tabs'));
    addEventListener('beforeunload', (event) => {
      if ([...entries.values()].some((entry) => Crm.record.isDirty(entry))) { event.preventDefault(); event.returnValue = ''; }
    });
  }

  function translateStatic() {
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach((node) => { const text = t(node.dataset.i18nLabel); node.setAttribute('aria-label', text); node.title = text; });
  }

  function start() {
    const config = window.CrmConfig || {};
    const locale = Crm.store.prefs.get('locale') || config.locale || (navigator.language || 'en').slice(0, 2);
    Crm.i18n.setLocale(locale);
    translateStatic();
    started = true;
    Crm.layout.init();
    collection = Crm.collection.create({
      pane: $('.list-pane'),
      onOpen: (id) => openRecord(page, id),
      onAction: (actionId, row) => runAction(modules.get(page), actionId, row),
      openState: () => ({ openIds: new Set(pageState().keys), currentKey: pageState().current }),
    });
    bindWorkspace();
    Crm.shell.init({
      config, modules,
      search,
      onResult: (result) => { navigate(result.module); openRecord(result.module, result.id); },
      onCreate,
      onResetLayout: () => { Crm.layout.reset(); toast(t('account.resetLayout')); },
    });
    addEventListener('hashchange', () => { const { pageId, tab } = parseHash(); navigate(pageId, tab); });
    const { pageId, tab } = parseHash();
    navigate(pageId || config.defaultPage, tab);
    $('#app').removeAttribute('data-layout-pending');
  }

  Crm.app = {
    registerModule, start, openRecord, navigate, createRecord,
    get modules() { return modules; },
    get page() { return page; },
  };

  if (window.CrmConfig?.autoStart !== false) document.addEventListener('DOMContentLoaded', start);
})();
