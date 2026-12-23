/* Prestataires « Tarifs transport » (#871). The shared grid engine (vendor/transport-prices.js) over
   TransportPriceGrid, with its search and cell menu (#870), rate dates (#877), colours (#890) and the
   destination budget line (#900). The « Prestataires » view is the provider directory (#645): the app
   switches to it through onView. */
(() => {
  'use strict';
  const VIEWS = [['prestataires', 'Prestataires'], ['tarifs-transport', 'Tarifs transport']];
  const SLOTS = [['rows', 'Lignes'], ['columns', 'Colonnes'], ['filter', 'Liste']];
  const DIMENSIONS = '<option value="provider">Transporteur</option><option value="destination">Destination</option><option value="capacity">Capacité</option>';
  const LABELS = { provider: 'Transporteur', destination: 'Destination', capacity: 'Capacité' };
  // Account preference in CrmNextTablePreferences, validated by TransportPriceGrid::layout().
  const PREF = 'nextTransportPriceGrid';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = name => `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;

  function request(config) {
    return async (operation, input = null) => {
      const body = new URLSearchParams({ action: 'triplan_transport_price_grid', nonce: config.nonce || '', operation });
      if (input) body.set('input', JSON.stringify(input));
      let response, result;
      try { response = await fetch(config.ajaxUrl, { method: 'POST', credentials: 'same-origin', body }); }
      catch { throw new Error('Connexion impossible. Vérifiez le réseau.'); }
      try { result = await response.json(); } catch { throw new Error('Réponse indisponible. Réessayez.'); }
      if (!response.ok || result?.success !== true) throw new Error(result?.data?.message || 'Impossible d’enregistrer ce tarif.');
      return result.data;
    };
  }

  function skeleton(layout) {
    const head = `<thead><tr><th scope="col" class="crm-price-grid__corner">${LABELS[layout.rows]} <span aria-hidden="true">/</span> ${LABELS[layout.columns]}</th>${'<th scope="col"><span class="skeleton-bar"></span></th>'.repeat(6)}</tr></thead>`;
    return head + `<tbody>${`<tr><th scope="row"><span class="skeleton-bar"></span></th>${'<td class="crm-price-grid__td"><span class="crm-price-grid__cell"></span></td>'.repeat(6)}</tr>`.repeat(6)}</tbody>`;
  }

  function mount(host, { config = window.TriplanNextConfig || {}, notice = () => {}, onView = () => {} } = {}) {
    const engine = window.TriplanTransportPriceGrid;
    if (!engine) throw new Error('Tableau des tarifs indisponible. Réessayez.');
    const empty = options => window.PrototypeRecords.empty({ action: null, ...options });
    const prefs = config.prefs && typeof config.prefs === 'object' ? config.prefs : (config.prefs = {});
    let grid = null, prefTimer = null, prefNoticed = false, filterDimension = '', destroyed = false, loadErrors = 0;

    host.innerHTML = `<div class="prestataires-page">
      <header class="prestataires-toolbar">
        ${window.PrototypeSegments.html('Vues prestataires', VIEWS, 'tarifs-transport', { className: 'prestataires-views' })}
        <div class="prestataires-tools">
          <label class="crm-price-grid__filter"><span data-grid-filter-label>Destination</span><select data-grid-filter disabled></select></label>
          <div class="crm-price-grid__search">
            <input type="search" id="next-transport-grid-search" class="crm-price-grid__search-input" data-grid-search placeholder="Rechercher…" autocomplete="off" aria-label="Rechercher dans les lignes et les colonnes" hidden>
            <button type="button" class="icon-button crm-price-grid__toggle" data-grid-search-toggle aria-expanded="false" aria-controls="next-transport-grid-search" aria-label="Rechercher" title="Rechercher">${icon('magnifying-glass')}</button>
          </div>
          <div class="crm-price-grid__config">
            <button type="button" class="icon-button crm-price-grid__toggle" data-grid-config-toggle aria-expanded="false" aria-controls="next-transport-grid-config" aria-label="Configurer le tableau" title="Configurer le tableau">${icon('sliders')}</button>
            <div class="crm-price-grid__menu" id="next-transport-grid-config" data-grid-config hidden>
              ${SLOTS.map(([slot, label]) => `<label><span>${label}</span><select data-grid-dimension="${slot}">${DIMENSIONS}</select></label>`).join('')}
            </div>
          </div>
        </div>
      </header>
      <section class="crm-price-grid" aria-labelledby="next-transport-grid-title">
        <h2 id="next-transport-grid-title" class="sr-only">Tarifs transport par destination et capacité</h2>
        <div class="crm-price-grid__status" data-grid-status role="status"></div>
        <div class="data-block crm-price-grid__scroll"><div class="crm-price-grid__blank" data-grid-empty hidden></div><table class="crm-price-grid__table" data-grid-table></table></div>
        <p class="crm-price-grid__legend"><span><b>NA</b> prix à saisir</span><span><span class="crm-price-grid__swatch is-cheapest" aria-hidden="true"></span>moins cher pour la destination et la capacité</span><span><span class="crm-price-grid__swatch is-over-budget" aria-hidden="true"></span>au-dessus du budget de la destination</span><span>${icon('wallet')} budget de la destination, modifiable par un administrateur</span><span><small class="crm-price-grid__legend-date">12 nov. 2026</small> sous un prix ou un budget : date où il a été fixé</span><span><b>—</b> non applicable · clic droit sur une cellule pour changer</span><span>${icon('plus')} capacité non proposée : un prix l’ajoute</span><span>${icon('lock')} tarif fixe, modifiable dans la fiche</span></p>
      </section>
    </div>`;
    const root = host.querySelector('.prestataires-page'), status = root.querySelector('[data-grid-status]'), table = root.querySelector('[data-grid-table]'), blank = root.querySelector('[data-grid-empty]');
    const filterLabel = root.querySelector('.crm-price-grid__filter'), menu = root.querySelector('[data-grid-config]');

    function setStatus(message, { error = false, retry = false } = {}) {
      status.dataset.retry = String(retry);
      status.setAttribute('role', error ? 'alert' : 'status');
      status.classList.toggle('is-error', error);
      status.replaceChildren();
      if (!message) return;
      const text = document.createElement('span'); text.textContent = message; status.append(text);
      if (retry) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'button compact soft'; button.textContent = 'Réessayer';
        button.addEventListener('click', () => { void grid?.load(); });
        status.append(button);
      }
    }

    function emptyState(options) { blank.hidden = !options; blank.innerHTML = options ? empty(options) : ''; }

    function loading() {
      if (table.querySelector('[data-grid-cell]')) return;
      emptyState(null);
      table.classList.add('skeleton-table'); table.setAttribute('aria-busy', 'true'); table.innerHTML = skeleton(grid?.layout() || engine.normalizeLayout(prefs[PREF]));
    }

    // Engine states presented with the new interface's skeleton, toasts and inline recovery.
    function report({ kind, message }) {
      if (destroyed) return;
      if (kind === 'loading') { loading(); setStatus(''); status.append(Object.assign(document.createElement('span'), { className: 'sr-only', textContent: message })); }
      else if (kind === 'ready') setStatus('');
      else if (kind === 'saved') { setStatus(''); notice(message); }
      else if (kind === 'save-error') { setStatus(`${message} Votre saisie est conservée : utilisez Reprendre dans la cellule.`, { error: true }); notice(message); }
      else if (kind === 'apply-error') { setStatus(message, { error: true }); notice(message); }
      else if (kind === 'load-error') {
        loadErrors += 1;
        if (table.querySelector('[data-grid-cell]')) setStatus(message, { error: true, retry: true });
        else { table.classList.remove('skeleton-table'); table.removeAttribute('aria-busy'); table.innerHTML = ''; setStatus(''); emptyState({ title: 'Tarifs indisponibles', detail: message, action: 'retry-transport-grid', label: 'Réessayer', glyph: 'triangle-exclamation' }); }
      } else if (kind === 'empty') setStatus('');
    }

    function rendered() {
      table.classList.remove('skeleton-table'); table.removeAttribute('aria-busy');
      emptyState(table.querySelector('tbody') ? null : { title: 'Aucun transporteur actif', detail: 'Les transporteurs actifs apparaissent ici avec leurs tarifs.', glyph: 'bus' });
      // The list's label follows its dimension; rebuild its picker when that dimension changes.
      const dimension = grid?.layout().filter || '';
      if (dimension !== filterDimension) { window.PrototypeControls.release?.(filterLabel); filterDimension = dimension; }
      window.PrototypeControls.enhance(root.querySelector('.prestataires-tools'));
    }

    function saveLayout(layout) {
      prefs[PREF] = layout;
      clearTimeout(prefTimer);
      prefTimer = setTimeout(async () => {
        prefTimer = null;
        const body = new URLSearchParams({ action: 'triplan_next_table_preferences', operation: 'save', nonce: config.nonce || '', user_id: String(config.user?.id || ''), patch: JSON.stringify({ [PREF]: layout }) });
        try {
          const response = await fetch(config.ajaxUrl, { method: 'POST', credentials: 'same-origin', body });
          const result = await response.json();
          if (!response.ok || result?.success !== true) throw new Error();
          prefNoticed = false;
        } catch { if (!prefNoticed) { prefNoticed = true; notice('Disposition du tableau non enregistrée. Elle reste active sur cette page.'); } }
      }, 400);
    }

    function start() {
      grid = engine.mount(root, { request: request(config), layout: prefs[PREF] || null, onLayout: saveLayout, notify: report, onRender: rendered });
    }

    // The directory lives in the split layout: this table stays mounted while it is shown.
    root.addEventListener('segmentchange', event => {
      if (!event.target.closest('.prestataires-views') || event.detail.value !== 'prestataires') return;
      window.PrototypeSegments.sync(root.querySelector('.prestataires-views'), 'tarifs-transport');
      onView('prestataires');
    });
    root.addEventListener('click', event => { if (event.target.closest('[data-action="retry-transport-grid"]')) { event.stopPropagation(); void grid?.load(); } });
    const unmountSegments = window.PrototypeSegments.mount(root);
    start();

    return {
      ready: Promise.resolve(grid?.ready),
      busy: () => !!grid?.busy(),
      // Shared heartbeat (U54): a quiet re-read when nothing is being edited or saved.
      async heartbeat() {
        if (destroyed || !grid || host.hidden || grid.busy() || !menu.hidden || root.contains(document.activeElement?.closest('.crm-choice-menu'))) return;
        const errors = loadErrors;
        await grid.load({ quiet: true });
        // A successful re-read clears an earlier read failure, even when the table is unchanged.
        if (loadErrors === errors && status.dataset.retry === 'true') setStatus('');
      },
      destroy() { destroyed = true; unmountSegments?.(); window.PrototypeControls.release?.(root); host.replaceChildren(); }
    };
  }

  window.TriplanNextPrestataires = { mount };
})();
