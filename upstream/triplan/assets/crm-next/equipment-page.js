/* « RH › Matériel » (#1587): everything Triplan owns, one line an object, on the shared collection table, with the person who has
   it or « Au bureau ». « À confirmer » and « En retard » keep only what waits for an answer or for its return. The toolbar adds
   an object; a row opens its record. Organisers and administrators only; the server decides on every call. */
(() => {
  'use strict';
  const root = document.querySelector('#equipment-page'), pane = document.querySelector('.list-pane');
  if (!root || !pane) return;
  const {esc, icon, day, badges} = window.TriplanNextEquipment.view, q = selector => root.querySelector(selector);
  const key = 'triplan-next-equipment:'+String(window.TriplanNextConfig?.user?.id || ''), SEGMENTS = ['all', 'waiting', 'late'];
  const STATUSES = [['bureau', 'Au bureau'], ['remis', 'Remis'], ['a_confirmer', 'À confirmer'], ['en_retard', 'En retard'], ['panne', 'En panne'], ['perdu', 'Perdu'], ['retire', 'Retiré']];
  let api, table, context = null, segment = 'all', active = false, wide = false, disposed = false, fetching = false, generation = 0, request, releaseSkeleton, removeResize, releaseSegments, selected = null, opened = [], zoom = 100, signature = '';
  try { const saved = JSON.parse(sessionStorage.getItem(key) || '{}'); segment = SEGMENTS.includes(saved.segment) ? saved.segment : 'all'; zoom = Math.max(50, Math.min(150, Math.round((Number(saved.zoom) || 100)/5)*5)); } catch {}
  const persist = () => { try { sessionStorage.setItem(key, JSON.stringify({segment, zoom})); } catch {} };
  const events = new AbortController();
  const waiting = row => !!row.offer, late = row => row.late;
  const rows = () => (context?.rows || []).filter(row => segment === 'waiting' ? waiting(row) : segment === 'late' ? late(row) : true);
  const holder = row => row.holder ? row.holder.name : row.state === 'perdu' ? (row.last ? row.last.name+' l’avait' : '') : row.state === 'retire' ? '' : 'Au bureau';
  const columns = () => {
    const text = (name, title, extra = {}) => ({data:name, name, title, defaultContent:'', filterable:true, filterConfig:{type:'text-multi', placeholder:'Rechercher…'}, render:(value, type) => type === 'display' ? esc(value == null || value === '' ? '—' : value) : value ?? '', ...extra});
    return [
      // « Talkie 2 » comes before « Talkie 10 ».
      text('label', 'Objet', {width:'200px', render:(value, type, row) => type === 'display' ? '<button type="button" class="table-contact-link eq-table-name" data-eq-open="'+esc(row.id)+'" data-admin-row-click-ignore>'+esc(value)+'<i class="fa-solid fa-folder-open eq-open-marker" aria-hidden="true"></i></button>' : type === 'sort' ? row.type.toLocaleLowerCase('fr')+' '+String(row.number).padStart(4, '0') : value}),
      text('holder', 'Avec', {width:'190px', filterValue:holder, render:(value, type, row) => type === 'display' ? esc(holder(row) || '—')+(row.offer ? '<span class="eq-sub">→ '+esc(row.offer.to.name)+'</span>' : '') : holder(row)}),
      text('status', 'État', {filterConfig:{type:'multi-select', options:STATUSES.map(([value, label]) => ({value, label}))}, filterValue:row => row.status, render:(value, type, row) => type === 'display' ? badges(row) : row.status_label}),
      text('due', 'Retour prévu', {filterConfig:{type:'date-range'}, render:(value, type) => type === 'display' ? esc(day(value) || '—') : value || ''}),
      text('brand', 'Marque'), text('serial', 'N° de série'),
      text('id', 'ID', {render:(value, type) => type === 'display' ? '<span class="cell-copy-value">'+esc(value)+'<button type="button" class="copy-id" data-copy-lead-id="'+esc(value)+'" data-admin-row-click-ignore aria-label="Copier le numéro '+esc(value)+'">'+icon('copy')+'</button></span>' : value}),
    ];
  };
  root.innerHTML = '<header class="list-header eq-list-header"><div data-eq-segments></div><div class="eq-collection-tools"><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button><div class="table-tools" id="equipment-table-tools"></div>'
    +'<button type="button" class="icon-button" data-eq-create aria-label="Ajouter un objet" title="Ajouter un objet" hidden>'+icon('plus')+'</button></div></header>'
    +'<div class="data-block eq-data-block"><div class="eq-load-error" role="alert" hidden></div><div class="table-region" id="equipment-table-region"><div id="equipment-datatable"></div></div><div class="eq-list" id="equipment-list" tabindex="-1" hidden></div></div><footer id="equipment-table-pagination"></footer>';

  function drawSegments() {
    releaseSegments?.();
    const all = context?.rows || [], count = (label, test) => { const found = all.filter(test).length; return found ? label+' ('+found+')' : label; };
    q('[data-eq-segments]').innerHTML = window.PrototypeSegments.html('Matériel', [['all', 'Tout'], ['waiting', count('À confirmer', waiting)], ['late', count('En retard', late)]], segment, {name:'equipment-collection'});
    releaseSegments = window.PrototypeSegments.mount(q('[data-eq-segments]'));
  }
  function toolbar() { window.PrototypeCollectionTable.arrangeToolbar(q('.eq-list-header'), {expand:'.pane-expand', tools:'#equipment-table-tools', quick:'[data-eq-segments]', extras:'[data-eq-create]'}); }
  function highlight() {
    const ids = new Set(opened), mark = (node, id) => { const value = 'equipment:'+id; node.classList.toggle('is-open', ids.has(value)); node.classList.toggle('is-selected', value === selected); node.setAttribute('aria-current', String(value === selected)); };
    root.querySelectorAll('tbody tr').forEach(node => { const row = table?.getDatatable().row(node).data(); if (!row) return; mark(node, row.id); node.tabIndex = 0; });
    q('#equipment-list').querySelectorAll('[data-eq-row]').forEach(node => mark(node, node.dataset.eqRow));
  }
  function none() {
    const [title, detail] = !(context?.rows || []).length ? ['Aucun objet', 'Ajoutez le premier objet avec le bouton +.'] : segment === 'waiting' && !rows().length ? ['Rien à confirmer', 'Les remises en attente d’une confirmation apparaissent ici.'] : segment === 'late' && !rows().length ? ['Aucun retard', 'Les objets dont la date de retour est passée apparaissent ici.'] : ['Aucun objet', 'Aucun résultat ne correspond aux filtres.'];
    return window.PrototypeRecords.empty({title, detail, action:null, glyph:'toolbox'});
  }
  function draw() {
    if (!table) return;
    if (!wide) {
      const visible = table.getDatatable().rows({search:'applied', order:'applied', page:'current'}).data().toArray();
      q('#equipment-list').innerHTML = visible.length ? visible.map(row => '<article class="eq-list-row" data-eq-row="'+esc(row.id)+'"><button type="button" class="eq-list-open" data-eq-open="'+esc(row.id)+'"><strong>'+esc(row.label)+'<i class="fa-solid fa-folder-open eq-open-marker" aria-hidden="true"></i></strong><span>'+esc([holder(row)+(row.offer ? ' → '+row.offer.to.name : ''), row.due ? 'à rendre le '+day(row.due) : '', row.brand].filter(Boolean).join(' · '))+'</span></button><div>'+badges(row)+'</div></article>').join('') : none();
    }
    highlight();
  }
  function resize() {
    if (!active) return;
    const next = pane.clientWidth >= 620 && innerWidth >= 768, changed = wide !== next;
    wide = next;
    pane.classList.toggle('is-datatable', wide); root.classList.toggle('eq-table-view', wide);
    q('#equipment-table-region').hidden = !wide; q('#equipment-list').hidden = wide; q('#equipment-table-pagination').classList.toggle('is-list', !wide);
    if (changed) { if (wide) table?.getDatatable().columns.adjust(); else draw(); }
  }
  function footer(chrome) {
    const display = chrome.menu.querySelector('.crm-table-display-settings');
    if (display) { const previous = chrome.footer.querySelector('.crm-table-display-settings'); if (previous) { window.PrototypeControls.release(previous); previous.remove(); } chrome.footer.insertBefore(display, chrome.footer.querySelector('.crm-table-pager')); }
    const old = chrome.footer.querySelector('.crm-table-zoom-setting'); if (old) { window.PrototypeControls.release(old); old.remove(); }
    let stepper = chrome.footer.querySelector('.table-zoom');
    if (!stepper) {
      stepper = document.createElement('div'); stepper.className = 'table-zoom'; stepper.setAttribute('role', 'group'); stepper.setAttribute('aria-label', 'Zoom du tableau');
      stepper.innerHTML = '<button type="button" data-eq-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-eq-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-eq-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';
      chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);
    }
    stepper.querySelector('[data-eq-zoom="reset"]').textContent = zoom+' %'; stepper.querySelector('[data-eq-zoom="-5"]').disabled = zoom <= 50; stepper.querySelector('[data-eq-zoom="5"]').disabled = zoom >= 150;
    window.PrototypeControls.enhance(chrome.footer);
  }
  function refresh(reset = false) { if (!table) return; table.currentData = rows(); const dt = table.getDatatable(); dt._triplanLocalSourceData = table.currentData; dt._triplanLocalReload(reset); }
  function destroyTable() { table?.getDatatable()._triplanNextScrollbar?.destroy(); window.PrototypeControls.release(q('#equipment-table-pagination')); table?.destroy?.(); table = null; for (const id of ['datatable', 'table-tools', 'table-pagination']) q('#equipment-'+id).replaceChildren(); }
  async function init(ticket = generation) {
    await window.PrototypeCollectionTable.dependencies();
    if (disposed || !active || ticket !== generation) return;
    table = window.TriplanAdminDatatableFramework.mount({key:'crm-next-equipment', mode:'local', tableId:'equipment-workspace-table', hostSelector:'#equipment-datatable', container:root, data:rows(), columnPrefsKey:'nextEquipmentCols', pageSizePrefsKey:'nextEquipmentPageSize', pageLength:20, rowIdPrefix:'equipment-', localDataSort:true, selectable:false, columns:columns(), onRowClick:row => open(row.id),
      afterMount:(dt, element) => { element.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('tbody tr')) open(dt.row(event.target).data().id); }, {signal:events.signal}); }});
    const dt = table.getDatatable(), chrome = window.TriplanDatatableChrome.mount(dt);
    q('#equipment-table-tools').append(chrome.toolbar); q('#equipment-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome); window.PrototypeCollectionTable.capabilities(dt, {export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation(); filters(); }, {capture:true, signal:events.signal});
    dt.on('draw.equipmentPage', () => { footer(chrome); draw(); });
    footer(chrome); window.PrototypeCollectionTable.zoom(dt, zoom); window.PrototypeTableReorder.mount(dt, root); window.PrototypeCollectionTable.scrollbar(dt, q('#equipment-table-region')); window.PrototypeCollectionTable.copyIds(root); toolbar(); draw();
  }
  function errorView(error) { const host = q('.eq-load-error'); host.hidden = false; host.innerHTML = '<p>'+esc(window.TriplanNextEquipment.problem(error))+'</p><button type="button" class="button" data-eq-retry>Réessayer</button>'; }
  function invalidate() { generation++; request?.abort(); releaseSkeleton?.(); releaseSkeleton = null; fetching = false; root.removeAttribute('aria-busy'); }
  async function reload({quiet = false} = {}) {
    const focused = document.activeElement, interacting = focused && root.contains(focused) && focused.matches('input,select,textarea,[contenteditable=true]') || root.querySelector('[aria-expanded="true"]') || document.querySelector('#modal[open]');
    if (!active || disposed || quiet && (fetching || interacting)) return false;
    invalidate();
    const ticket = generation; request = new AbortController(); fetching = true; root.setAttribute('aria-busy', 'true'); q('.eq-load-error').hidden = true;
    releaseSkeleton = !quiet ? window.PrototypeSkeleton.show(wide ? table?.getDatatable()._triplanTableElement || q('.eq-data-block') : q('#equipment-list'), wide ? (table ? 'table' : 'equipmentTable') : 'equipmentList') : null;
    try {
      const next = await api.call('board', {}, {signal:request.signal});
      if (ticket !== generation || !active || disposed) return false;
      if (!Array.isArray(next.rows) || !Array.isArray(next.people)) throw Error('Réponse incomplète. Réessayez.');
      const fresh = JSON.stringify(next), changed = fresh !== signature;
      context = next; q('[data-eq-create]').hidden = false;
      if (changed || !quiet || !table) { signature = fresh; drawSegments(); toolbar(); if (!table) await init(ticket); else refresh(false); } else highlight();
      return ticket === generation && active && !disposed;
    } catch (error) { if (ticket === generation && error.name !== 'AbortError') errorView(error); return false; }
    finally { if (ticket === generation) { releaseSkeleton?.(); releaseSkeleton = null; fetching = false; root.removeAttribute('aria-busy'); resize(); } }
  }
  function open(id) { Promise.resolve(api.open(Number(id))).catch(error => api.notice(error.message)); }
  function filters() { if (table) return window.PrototypeCollectionTable.filters(content => api.modal('Filtres', content), table.getDatatable()); }
  async function create() {
    if (!context) return;
    const added = await window.TriplanNextEquipment.dialogs.details({types:context.types, administrator:context.administrator, call:api.call, modal:api.modal, confirm:api.confirm});
    if (!added) return;
    api.notice(added.label+' ajouté à l’inventaire.');
    await reload(); open(added.id);
  }
  // A changed object updates its line without a full reread; its history stays with the record.
  function update(record) {
    if (!context) return;
    const {history, detailsLoaded, name, ...row} = record, index = context.rows.findIndex(item => item.id === record.id);
    if (index < 0) return;
    context.rows[index] = row; if (!context.types.includes(row.type)) context.types.push(row.type);
    signature = ''; drawSegments(); refresh(false);
  }
  root.addEventListener('segmentchange', event => { if (event.detail.name !== 'equipment-collection' || event.detail.value === segment) return; segment = SEGMENTS.includes(event.detail.value) ? event.detail.value : 'all'; persist(); refresh(true); }, {signal:events.signal});
  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-eq-open')) { event.stopPropagation(); open(button.dataset.eqOpen); }
    if (button.hasAttribute('data-eq-retry')) void reload();
    if (button.hasAttribute('data-eq-create')) void create();
    if (button.hasAttribute('data-eq-zoom') && table) { zoom = button.dataset.eqZoom === 'reset' ? 100 : Math.max(50, Math.min(150, zoom+Number(button.dataset.eqZoom))); persist(); window.PrototypeCollectionTable.zoom(table.getDatatable(), zoom); footer(table.getDatatable()._triplanChrome); }
  }, {signal:events.signal});
  root.addEventListener('crm-table-settings', () => queueMicrotask(() => table && footer(table.getDatatable()._triplanChrome)), {signal:events.signal});
  window.PrototypeSkeleton.shapes.equipmentTable = () => window.PrototypeSkeleton.table(columns().map(column => column.title));
  window.PrototypeSkeleton.shapes.equipmentList = () => '<div class="skeleton-list">'+Array.from({length:7}, () => '<div class="eq-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:60%"></span><span class="skeleton-bar" style="width:45%"></span></div><span class="skeleton-bar skeleton-control" style="width:72px"></span></div>').join('')+'</div>';
  drawSegments(); toolbar();
  window.PrototypeEquipmentPage = {
    mount(adapter) { if (api) return; api = {call:window.TriplanNextEquipment.client(), ...adapter}; removeResize = window.PrototypeLayout.onResize(resize); },
    async activate() { active = true; resize(); return reload(); }, deactivate() { active = false; invalidate(); return true; },
    reload, update, create, filters, context:() => context, selected(id, ids = []) { selected = id; opened = ids; if (active) highlight(); },
    destroy() { disposed = true; active = false; invalidate(); events.abort(); removeResize?.(); releaseSegments?.(); destroyTable(); window.PrototypeControls.release(root); },
  };
})();
