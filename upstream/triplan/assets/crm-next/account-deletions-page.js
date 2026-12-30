/* « Suppressions de compte » (#1751): the customers who delete their account, on the shared collection table. It opens on what
   waits for the team; the menu shows what goes on by itself, what is over, or everything. A row opens its record. The server
   gives every line at once, and each one is worked out from today's bookings: the list is read again after an action and when
   the person comes back to the page, never on a timer. */
(() => {
  'use strict';
  const root = document.querySelector('#account-deletions-page'), pane = document.querySelector('.list-pane');
  if (!root || !pane) return;
  const {say, who, problem, client, LABELS, view:{esc, icon, date, ago, badge}} = window.TriplanNextDeletions, q = selector => root.querySelector(selector);
  const VIEWS = [['todo', 'À traiter'], ['waiting', 'En attente'], ['done', 'Terminées'], ['all', 'Toutes']], KEY = 'account-deletion:';
  /** The most urgent first, then the oldest. */
  const URGENT = ['error', 'blocked', 'late', 'unreadable', 'planned', 'review', 'settle', 'running', 'done', 'called_off'];
  const events = new AbortController();
  let api, table, context = null, shown = 'todo', active = false, wide = false, disposed = false, fetching = false, generation = 0, request, releaseSkeleton, removeResize, selected = null, opened = [], zoom = 100, signature = '';
  const all = () => context?.rows || [], now = () => context?.now || '';
  const rows = () => all().filter(row => shown === 'all' || row.view === shown).sort((a, b) => shown === 'done' || shown === 'all' ? b.id-a.id : URGENT.indexOf(a.label)-URGENT.indexOf(b.label) || a.asked.localeCompare(b.asked));
  const next = () => shown === 'todo' ? 'À faire' : 'Suite';
  const two = (first, second, strong = false) => (strong ? '<strong>'+esc(first)+'</strong>' : '<span>'+esc(first)+'</span>')+(second ? '<small>'+esc(second)+'</small>' : '');
  const columns = () => {
    const column = (name, title, display, value, extra = {}) => ({data:name, name, title, defaultContent:'', className:'ad-cell', filterable:true, filterConfig:{type:'text-multi', placeholder:'Rechercher…'}, filterValue:value, render:(_, type, row) => type === 'display' ? display(row) : value(row), ...extra});
    return [
      // The number is found as typed, with or without its space.
      column('account', 'Compte', row => { const [name, under] = who(row); return '<button type="button" class="table-contact-link ad-table-name" data-ad-record="'+row.id+'" data-admin-row-click-ignore>'+esc(name)+'<i class="fa-solid fa-folder-open ad-open-marker" aria-hidden="true"></i></button><small>'+esc(under)+'</small>'; }, row => [...who(row), row.account].join(' ')),
      column('situation', 'Situation', row => { const {text, ...label} = say(row, now()); return badge(label)+'<span class="ad-text">'+esc(text)+'</span>'; }, row => say(row, now()).label, {filterConfig:{type:'multi-select', options:Object.values(LABELS).map(([label]) => ({value:label, label}))}}),
      column('next', next(), row => { const line = say(row, now()); return two(line.next, line.detail, true); }, row => say(row, now()).next),
      column('asked', 'Demandée le', row => two(date(row.asked), ago(row.asked, now())), row => row.asked.slice(0, 10), {filterConfig:{type:'date-range'}}),
    ];
  };
  root.innerHTML = '<header class="list-header ad-list-header"><div class="ad-pipeline crm-pipe-bar" data-lead-pipeline="account-deletions"><div class="crm-pipe-field" data-pipe-field="view" data-caption="Suppressions"><button class="crm-pipe-trigger" popovertarget="ad-pipe-view" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>À traiter</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="ad-pipe-view" popover="auto" role="menu" aria-label="Suppressions">'
    +VIEWS.map(([value, label]) => '<button role="menuitemradio" aria-checked="false" data-pipe-value="'+value+'"><span data-pipe-label>'+label+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div></div>'
    +'<button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button><div class="table-tools" id="account-deletions-table-tools"></div></header>'
    +'<p class="ad-callout is-amber ad-list-stopped" hidden>'+icon('circle-pause')+'<span><strong>La suppression de compte est arrêtée.</strong> Rien n’avance tant qu’elle n’est pas réactivée. « Relancer » est bloqué.</span></p>'
    +'<div class="data-block ad-data-block"><div class="ad-load-error" role="alert" hidden></div><div class="table-region" id="account-deletions-table-region"><div id="account-deletions-datatable"></div></div><div class="ad-list" id="account-deletions-list" tabindex="-1" hidden></div></div><footer id="account-deletions-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.ad-list-header'), {expand:'.pane-expand', tools:'#account-deletions-table-tools', quick:'.ad-pipeline'});

  function menu() {
    const counts = Object.fromEntries(VIEWS.map(([value]) => [value, value === 'all' ? all().length : all().filter(row => row.view === value).length])), field = q('[data-pipe-field="view"]');
    window.TriplanPipelineDropdown.set(field, shown, context ? counts : null);
    if (context) field.querySelector('[data-pipe-caption]').textContent += ' · '+counts[shown];
  }
  function highlight() {
    const ids = new Set(opened.map(String)), mark = (node, id) => { const key = KEY+id; node.classList.toggle('is-open', ids.has(key)); node.classList.toggle('is-selected', key === String(selected)); node.setAttribute('aria-current', String(key === String(selected))); };
    root.querySelectorAll('tbody tr').forEach(node => { const row = table?.getDatatable().row(node).data(); if (!row) return; mark(node, row.id); node.tabIndex = 0; });
    root.querySelectorAll('[data-ad-row]').forEach(node => mark(node, node.dataset.adRow));
  }
  function none() {
    const dt = table?.getDatatable(), filtered = rows().length > 0 && (dt?.search() || Object.keys(dt?._triplanColFilters || {}).length);
    const [title, detail] = filtered ? ['Aucun résultat', 'Aucune suppression ne correspond aux filtres.'] : shown === 'todo' ? ['Rien à traiter', 'Aucune suppression n’attend votre équipe.'] : shown === 'waiting' ? ['Rien en attente', ''] : ['Aucune suppression', ''];
    return window.PrototypeRecords.empty({title, detail, action:null, glyph:filtered ? 'magnifying-glass' : 'circle-check'});
  }
  function draw() {
    if (!table) return;
    if (!wide) {
      const found = table.getDatatable().rows({search:'applied', order:'applied', page:'current'}).data().toArray();
      q('#account-deletions-list').innerHTML = found.length ? found.map(row => {
        const [name, under] = who(row), {text, next:todo, detail, ...label} = say(row, now());
        return '<article class="ad-list-row'+(row.view === 'todo' ? ' is-todo' : '')+'" data-ad-row="'+row.id+'"><button type="button" class="ad-list-open" data-ad-record="'+row.id+'"><strong>'+esc(name)+'<i class="fa-solid fa-folder-open ad-open-marker" aria-hidden="true"></i></strong><small>'+esc(under)+'</small>'+badge(label)
          +'<span class="ad-list-text">'+esc(text)+'</span><span class="ad-list-next">'+esc(row.label === 'error' && 'ready' in row ? todo+'. '+detail : todo)+'</span></button></article>';
      }).join('') : none();
    }
    // « À faire » is what the team does; elsewhere, what comes next.
    const title = table.getDatatable().column('next:name').header()?.querySelector('.dt-column-title');
    if (title) title.textContent = next();
    highlight();
  }
  function resize() {
    if (!active) return;
    const larger = pane.clientWidth >= 620 && innerWidth >= 768, changed = wide !== larger;
    wide = larger;
    pane.classList.toggle('is-datatable', wide);
    q('#account-deletions-table-region').hidden = !wide; q('#account-deletions-list').hidden = wide; q('#account-deletions-table-pagination').classList.toggle('is-list', !wide);
    if (changed) { if (wide) table?.getDatatable().columns.adjust(); else draw(); }
  }
  function footer(chrome) {
    const display = chrome.menu.querySelector('.crm-table-display-settings');
    if (display) { const previous = chrome.footer.querySelector('.crm-table-display-settings'); if (previous) { window.PrototypeControls.release(previous); previous.remove(); } chrome.footer.insertBefore(display, chrome.footer.querySelector('.crm-table-pager')); }
    const old = chrome.footer.querySelector('.crm-table-zoom-setting'); if (old) { window.PrototypeControls.release(old); old.remove(); }
    let stepper = chrome.footer.querySelector('.table-zoom');
    if (!stepper) {
      stepper = document.createElement('div'); stepper.className = 'table-zoom'; stepper.setAttribute('role', 'group'); stepper.setAttribute('aria-label', 'Zoom du tableau');
      stepper.innerHTML = '<button type="button" data-ad-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-ad-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-ad-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';
      chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);
    }
    stepper.querySelector('[data-ad-zoom="reset"]').textContent = zoom+' %'; stepper.querySelector('[data-ad-zoom="-5"]').disabled = zoom <= 50; stepper.querySelector('[data-ad-zoom="5"]').disabled = zoom >= 150;
    window.PrototypeControls.enhance(chrome.footer);
  }
  function refresh(reset = false) { menu(); q('.ad-list-stopped').hidden = !(context?.stopped && all().length); if (!table) return; table.currentData = rows(); const dt = table.getDatatable(); dt._triplanLocalSourceData = table.currentData; dt._triplanLocalReload(reset); draw(); }
  async function init(ticket = generation) {
    await window.PrototypeCollectionTable.dependencies();
    if (disposed || !active || ticket !== generation) return;
    table = window.TriplanAdminDatatableFramework.mount({key:'crm-next-account-deletions', mode:'local', tableId:'account-deletions-workspace-table', hostSelector:'#account-deletions-datatable', container:root, data:rows(), columnPrefsKey:'nextAccountDeletionsCols', pageSizePrefsKey:'nextAccountDeletionsPageSize', pageLength:20, rowIdPrefix:'account-deletion-', selectable:false, columns:columns(), onRowClick:row => open(row.id),
      // The widths it opens with, « À faire » in view on a small screen too; the person's own replace them.
      afterMount:(dt, element) => { userPrefs[dt._triplanColumnWidthPrefsKey] ||= root.clientWidth < 1000 ? {account:150, situation:200, next:250, asked:140} : {account:230, situation:350, next:390, asked:150}; window.applyAdminDatatableColumnWidths?.(element, dt._triplanColumnWidthPrefsKey); element.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('tbody tr')) open(dt.row(event.target).data().id); }, {signal:events.signal}); }});
    const dt = table.getDatatable(), chrome = window.TriplanDatatableChrome.mount(dt);
    q('#account-deletions-table-tools').append(chrome.toolbar); q('#account-deletions-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome); window.PrototypeCollectionTable.capabilities(dt, {export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation(); filters(); }, {capture:true, signal:events.signal});
    dt.on('draw.accountDeletionsPage', () => { footer(chrome); draw(); });
    footer(chrome); window.PrototypeCollectionTable.zoom(dt, zoom); window.PrototypeTableReorder.mount(dt, root); window.PrototypeCollectionTable.scrollbar(dt, q('#account-deletions-table-region'), {empty:none}); window.PrototypeControls.enhance(root); draw();
  }
  function failed(error) {
    const host = q('.ad-load-error'); host.hidden = false;
    host.innerHTML = '<div class="empty-state"><span class="empty-symbol">'+icon('triangle-exclamation')+'</span><strong>Suppressions indisponibles</strong><p>'+esc(problem(error))+'</p><button type="button" class="button" data-ad-retry>Réessayer</button></div>';
  }
  function invalidate() { generation++; request?.abort(); releaseSkeleton?.(); releaseSkeleton = null; fetching = false; root.removeAttribute('aria-busy'); }
  async function reload({quiet = false} = {}) {
    const focused = document.activeElement, interacting = focused && root.contains(focused) && focused.matches('input,select,textarea') || root.querySelector('[aria-expanded="true"]') || document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if (!active || disposed || quiet && (fetching || interacting)) return false;
    invalidate();
    const ticket = generation; request = new AbortController(); fetching = true; root.setAttribute('aria-busy', 'true'); q('.ad-load-error').hidden = true;
    releaseSkeleton = !quiet ? window.PrototypeSkeleton.show(wide ? table?.getDatatable()._triplanTableElement || q('.ad-data-block') : q('#account-deletions-list'), wide ? (table ? 'table' : 'accountDeletionsTable') : 'accountDeletionsList') : null;
    try {
      const fresh = await api.call('board', {}, {signal:request.signal});
      if (ticket !== generation || !active || disposed) return false;
      if (!Array.isArray(fresh.rows)) throw Error('Réponse incomplète. Réessayez.');
      const {now:_, ...same} = fresh, text = JSON.stringify(same), changed = text !== signature;
      context = fresh;
      if (!table) { signature = text; menu(); await init(ticket); refresh(); } else if (changed || !quiet) { signature = text; refresh(); }
      return ticket === generation && active && !disposed;
    } catch (error) { if (ticket === generation && error.name !== 'AbortError') failed(error); return false; }
    finally { if (ticket === generation) { releaseSkeleton?.(); releaseSkeleton = null; fetching = false; root.removeAttribute('aria-busy'); resize(); } }
  }
  function open(id) { Promise.resolve(api.open(Number(id))).catch(error => api.notice(error.message)); }
  function filters() { if (table) return window.PrototypeCollectionTable.filters(content => api.modal('Filtres', content), table.getDatatable()); }
  /** A record that was read or changed: its line follows without reading the list again. */
  function update(record) {
    const index = all().findIndex(row => row.id === record.id);
    if (index < 0) return;
    const {stopped, admin, now:read, progress, blockers, settle, keeps, review, ...row} = record;
    context.rows[index] = row; context.stopped = stopped; context.now = read; signature = ''; refresh();
  }
  root.addEventListener('triplan:pipeline-select', event => { event.stopPropagation(); shown = VIEWS.some(([value]) => value === event.detail.value) ? event.detail.value : 'todo'; refresh(true); }, {signal:events.signal});
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-ad-record')) { event.stopPropagation(); open(button.dataset.adRecord); }
    if (button.hasAttribute('data-ad-retry')) void reload();
    if (button.hasAttribute('data-ad-zoom') && table) { zoom = button.dataset.adZoom === 'reset' ? 100 : Math.max(50, Math.min(150, zoom+Number(button.dataset.adZoom))); window.PrototypeCollectionTable.zoom(table.getDatatable(), zoom); footer(table.getDatatable()._triplanChrome); }
  }, {signal:events.signal});
  root.addEventListener('crm-table-settings', () => queueMicrotask(() => table && footer(table.getDatatable()._triplanChrome)), {signal:events.signal});
  window.PrototypeSkeleton.shapes.accountDeletionsTable = () => window.PrototypeSkeleton.table(columns().map(column => column.title));
  window.PrototypeSkeleton.shapes.accountDeletionsList = () => '<div class="skeleton-list">'+Array.from({length:6}, () => '<div class="ad-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:55%"></span><span class="skeleton-bar" style="width:35%"></span><span class="skeleton-bar" style="width:80%"></span></div></div>').join('')+'</div>';
  menu();
  window.PrototypeAccountDeletionsPage = {
    mount(adapter) { if (api) return; api = {call:client(), ...adapter}; removeResize = window.PrototypeLayout.onResize(resize); },
    async activate() { active = true; resize(); return reload(); }, deactivate() { active = false; invalidate(); return true; },
    reload, update, filters, selected(key, keys = []) { selected = key; opened = keys; if (active) highlight(); },
    destroy() { disposed = true; active = false; invalidate(); events.abort(); removeResize?.(); window.PrototypeControls.release(root); table?.getDatatable()._triplanNextScrollbar?.destroy(); table?.destroy?.(); table = null; },
  };
})();
