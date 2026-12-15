/* « Finance » (#662): the classic /CRM/finance page (admin/pages/finance.php, assets/js/admin/finance/index.js). Two
   editable lists: the payment methods (the « Enregistrer un paiement » form and the journal badges) and the payment
   targets (each one has its own total column in Google Sheets). Each row has a slug, a label, a Font Awesome icon with
   its preview, « Actif » and an order; rows are added and removed, then « Enregistrer » saves both lists at once and
   « Réinitialiser » goes back to the defaults after a confirmation. The rows come from TriplanNextConfig.finance
   (CrmFinanceConfig::exportForJs(), the data the payment forms read). Both actions post the classic
   save_crm_finance_config unchanged through CrmNextTransport, with the classic page's payload: rows keyed by their
   normalized slug, the last of two equal slugs wins, reset sends {}. Only administrators save, as on the classic page.
   CrmFinanceConfig keeps its own rules: a default row always comes back after a save. */
(() => {
  'use strict';
  const ACTION = 'save_crm_finance_config';
  const FALLBACK_ICON = 'fa-circle-question';
  const SECTIONS = [
    {key:'methods', title:'Moyens de paiement', copy:'Proposés dans « Enregistrer un paiement » et affichés en badge dans le journal des paiements.', add:'Ajouter un moyen'},
    {key:'targets', title:'Cibles de paiement', copy:'Chaque cible génère sa propre colonne de total dans Google Sheets.', add:'Ajouter une cible'},
  ];
  const FAMILIES = /^fa-(solid|regular|light|thin|duotone|brands|sharp)$/;
  const MESSAGES = {offline:'Connexion impossible. Réessayez.', failed:'Impossible d’enregistrer la configuration finance.',
    incomplete:'Réponse du serveur incomplète.', uncertain:'Résultat de l’enregistrement inconnu. Rechargez la page pour vérifier la configuration avant de recommencer.'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR');
  const plural = (count, one, many) => numbers.format(count)+' '+(count > 1 ? many : one);
  // The classic slug rule (readPayload): lower case, every run of other characters becomes « _ ».
  const normalize = value => String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, '_');

  /** The preview shows only Font Awesome classes; the typed value is saved as it is. */
  function iconClass(value) {
    const tokens = String(value || '').trim().split(/\s+/).filter(token => /^fa-[a-z0-9-]+$/.test(token));
    if (!tokens.length) return 'fa-solid '+FALLBACK_ICON;
    return (tokens.some(token => FAMILIES.test(token)) ? '' : 'fa-solid ')+tokens.join(' ');
  }

  /** One list of the exported configuration, in the classic display order (order, then label). */
  function rowsOf(config, key) {
    const rows = config?.[key];
    return (rows && typeof rows === 'object' ? Object.values(rows) : []).filter(row => row && typeof row === 'object').map(row => ({
      slug:String(row.slug ?? '').trim(), label:String(row.label ?? '').trim(), icon:String(row.icon || FALLBACK_ICON).trim(),
      enabled:![false, 0, '0'].includes(row.enabled), order:Number(row.order || 0),
    })).sort((left, right) => (left.order - right.order) || left.label.localeCompare(right.label));
  }

  /** A row's saved slug, or '' when the classic page would skip it (no slug and no label). */
  function slugOf(row) {
    const slug = String(row.slug ?? '').trim(), label = String(row.label ?? '').trim();
    return slug || label ? normalize(slug || label) : '';
  }

  /** The classic page's payload (readPayload): {methods:{}, targets:{}}, each row exactly {slug, label, icon, enabled, order}. */
  function payloadOf(lists) {
    const payload = {methods:{}, targets:{}};
    Object.keys(payload).forEach(key => (lists?.[key] || []).forEach(row => {
      const slug = slugOf(row);
      if (!slug) return;
      const label = String(row.label ?? '').trim();
      payload[key][slug] = {slug, label:label || slug, icon:String(row.icon ?? '').trim() || FALLBACK_ICON, enabled:row.enabled ? 1 : 0, order:Number(row.order || 0)};
    }));
    return payload;
  }

  /** Rows the server returned although the saved lists left them out: CrmFinanceConfig always keeps its defaults. */
  function keptDefaults(payload, config) {
    return SECTIONS.flatMap(({key}) => rowsOf(config, key).filter(row => row.slug && !payload[key]?.[row.slug]).map(row => row.label || row.slug));
  }

  function mount(host, options = {}) {
    const request = options.request || (fields => window.CrmNextTransport.read(ACTION, fields, undefined, 'POST', {write:true, object:true, messages:MESSAGES}));
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const canEdit = !!options.canEdit;
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    let config = options.config && typeof options.config === 'object' ? options.config : {}, busy = '', dead = false, saved = '', counter = 0;
    const q = selector => host.querySelector(selector);
    const sectionOf = key => q('[data-fin-section="'+key+'"]');
    const rowsIn = key => [...(sectionOf(key)?.querySelectorAll('[data-fin-row]') || [])];

    function rowHtml(key, row) {
      const id = 'fin-'+key+'-'+(++counter), off = canEdit ? '' : ' disabled';
      const text = (field, label, value, extra = '') => '<td class="fin-col-'+field+'"><label class="fin-cell-label" for="'+id+'-'+field+'">'+label+'</label>'
        +'<input type="text" id="'+id+'-'+field+'" data-fin-field="'+field+'" value="'+esc(value)+'" autocomplete="off"'+extra+off+'>';
      return '<tr data-fin-row id="'+id+'">'
        +text('slug', 'Slug', row.slug, ' placeholder="slug" autocapitalize="off" spellcheck="false"')+'<p class="fin-hint" id="'+id+'-dup" data-fin-dup hidden></p></td>'
        +text('label', 'Libellé', row.label, ' placeholder="Libellé"')+'</td>'
        +'<td class="fin-col-icon"><label class="fin-cell-label" for="'+id+'-icon">Icône</label><span class="fin-icon-field">'
          +'<span class="fin-icon-preview" data-fin-preview aria-hidden="true"><i class="'+esc(iconClass(row.icon))+'"></i></span>'
          +'<input type="text" id="'+id+'-icon" data-fin-field="icon" value="'+esc(row.icon)+'" placeholder="fa-credit-card" autocomplete="off" autocapitalize="off" spellcheck="false"'+off+'></span></td>'
        +'<td class="fin-col-enabled"><label class="fin-check"><input type="checkbox" data-fin-field="enabled"'+(row.enabled ? ' checked' : '')+off+'><span class="fin-cell-label">Actif</span></label></td>'
        +'<td class="fin-col-order"><label class="fin-cell-label" for="'+id+'-order">Ordre</label>'
          +'<input type="number" id="'+id+'-order" data-fin-field="order" min="0" step="1" inputmode="numeric" value="'+esc(row.order)+'"'+off+'></td>'
        +(canEdit ? '<td class="fin-col-remove"><button type="button" class="icon-button fin-remove" data-fin-remove aria-label="Retirer '+esc(row.label || row.slug || 'cette ligne')+'" title="Retirer la ligne">'+icon('trash')+'</button></td>' : '')
        +'</tr>';
    }

    function section({key, title, copy, add}) {
      return '<section class="card fin-section" data-fin-section="'+key+'" aria-labelledby="fin-'+key+'-title">'
        +'<header class="fin-section-head"><div><h2 id="fin-'+key+'-title">'+title+'</h2><p>'+copy+'</p></div><span class="fin-count" data-fin-count></span></header>'
        +'<table class="fin-table" aria-labelledby="fin-'+key+'-title"><thead><tr><th scope="col" class="fin-col-slug">Slug</th><th scope="col" class="fin-col-label">Libellé</th>'
        +'<th scope="col" class="fin-col-icon">Icône</th><th scope="col" class="fin-col-enabled">Actif</th><th scope="col" class="fin-col-order">Ordre</th>'
        +(canEdit ? '<th scope="col" class="fin-col-remove"><span class="visually-hidden">Retirer</span></th>' : '')+'</tr></thead>'
        +'<tbody>'+rowsOf(config, key).map(row => rowHtml(key, row)).join('')+'</tbody></table>'
        +'<p class="fin-empty" data-fin-empty hidden>Aucune ligne.</p>'
        +(canEdit ? '<div class="fin-section-foot"><button type="button" class="button compact" data-fin-add="'+key+'">'+icon('plus')+'<span>'+add+'</span></button></div>' : '')
        +'</section>';
    }

    // The shell header already shows the page title (h1): this head only says what the page is for.
    function render() {
      const top = q('.fin-page')?.scrollTop || 0;
      host.innerHTML = '<div class="fin-page"><header class="fin-head"><p>Moyens et cibles proposés dans le journal des paiements. Les icônes sont des classes Font Awesome, '
        +'par exemple <code>fa-credit-card</code>, <code>fa-building</code> ou <code>fa-wallet</code>.</p>'
        +(canEdit ? '' : '<p class="fin-readonly" role="note">'+icon('lock')+'Lecture seule : seuls les administrateurs enregistrent la configuration finance.</p>')+'</header>'
        +SECTIONS.map(section).join('')
        +(canEdit ? '<div class="fin-savebar"><p class="fin-status" role="status" data-fin-status></p><div class="fin-actions">'
          +'<button type="button" class="button" data-fin-reset>'+icon('rotate-left')+'<span>Réinitialiser</span></button>'
          +'<button type="button" class="button primary" data-fin-save>'+icon('floppy-disk')+'<span>Enregistrer</span></button></div></div>' : '')
        +'</div>';
      if (top) q('.fin-page').scrollTop = top;
      SECTIONS.forEach(({key}) => refresh(key));
      saved = snapshot();
    }

    const readRow = row => {
      const field = name => row.querySelector('[data-fin-field="'+name+'"]');
      return {slug:field('slug').value, label:field('label').value, icon:field('icon').value, enabled:field('enabled').checked, order:field('order').value};
    };
    const readLists = () => Object.fromEntries(SECTIONS.map(({key}) => [key, rowsIn(key).map(readRow)]));
    const snapshot = () => JSON.stringify(readLists());
    const dirty = () => canEdit && !!saved && snapshot() !== saved;

    function status(text, tone = '') {
      const line = q('[data-fin-status]');
      if (line) { line.textContent = text; line.dataset.tone = tone; }
    }
    function changed() { if (!busy) status(dirty() ? 'Modifications non enregistrées.' : '', dirty() ? 'warn' : ''); }

    // Count, empty line and the rows a later row with the same slug replaces (the classic page keeps the last one).
    function refresh(key) {
      const box = sectionOf(key), rows = rowsIn(key);
      if (!box) return;
      box.querySelector('[data-fin-count]').textContent = plural(rows.length, 'élément', 'éléments');
      box.querySelector('[data-fin-empty]').hidden = rows.length > 0;
      const slugs = rows.map(row => slugOf(readRow(row)));
      rows.forEach((row, index) => {
        const hint = row.querySelector('[data-fin-dup]'), input = row.querySelector('[data-fin-field="slug"]');
        const replaced = !!slugs[index] && slugs.indexOf(slugs[index], index + 1) !== -1;
        hint.hidden = !replaced;
        hint.textContent = replaced ? 'Slug « '+slugs[index]+' » repris plus bas : cette ligne ne sera pas enregistrée.' : '';
        if (replaced) input.setAttribute('aria-describedby', hint.id); else input.removeAttribute('aria-describedby');
      });
    }

    function lock(on) {
      host.querySelectorAll('[data-fin-field]').forEach(input => { input.disabled = on || !canEdit; });
      host.querySelectorAll('[data-fin-add], [data-fin-remove], [data-fin-save], [data-fin-reset]').forEach(button => {
        if (on) button.setAttribute('aria-disabled', 'true'); else button.removeAttribute('aria-disabled');
        if (on && button.matches('[data-fin-'+busy+']')) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
      });
    }

    async function save(payload, kind) {
      if (busy || !canEdit || dead) return;
      busy = kind; lock(true); status(kind === 'reset' ? 'Réinitialisation…' : 'Enregistrement…');
      try {
        const result = await request({finance:JSON.stringify(payload)});
        if (dead) return;
        if (!result?.config || typeof result.config !== 'object') throw Object.assign(new Error(MESSAGES.uncertain), {uncertain:true});
        config = result.config;
        // The payment forms of this page load read the same configuration.
        if (window.TriplanNextConfig) window.TriplanNextConfig.finance = config;
        busy = ''; render();
        const kept = kind === 'save' ? keptDefaults(payload, config) : [];
        const message = (kind === 'reset' ? 'Configuration finance réinitialisée.' : 'Configuration finance enregistrée.')
          +(kept.length ? ' Lignes par défaut conservées : '+kept.join(', ')+'. Désactivez-les plutôt que de les retirer.' : '');
        status(message, kept.length ? 'warn' : 'success'); notice(message);
        q('[data-fin-'+kind+']')?.focus();
      } catch (error) {
        if (dead) return;
        busy = ''; lock(false);
        const message = error.uncertain ? MESSAGES.uncertain : error.message || MESSAGES.failed;
        status(message, 'danger'); notice(message);
        q('[data-fin-'+kind+']')?.focus();
      }
    }

    async function reset() {
      if (busy || !canEdit) return;
      const accepted = await confirm({title:'Réinitialiser la configuration finance ?', message:'Les moyens et les cibles de paiement reviennent aux valeurs par défaut. Les lignes ajoutées sont supprimées.',
        confirmLabel:'Réinitialiser', danger:true});
      if (accepted && !dead) await save({}, 'reset');
    }

    // A new row is enabled with the default icon and order 0, as on the classic page (createRow).
    function addRow(key) {
      sectionOf(key).querySelector('tbody').insertAdjacentHTML('beforeend', rowHtml(key, {slug:'', label:'', icon:FALLBACK_ICON, enabled:true, order:0}));
      refresh(key); changed();
      rowsIn(key).at(-1)?.querySelector('[data-fin-field="slug"]').focus();
    }

    // The row leaves the list now and from the configuration at the next save; the focus goes to the next row.
    function removeRow(button) {
      const row = button.closest('[data-fin-row]'), key = row?.closest('[data-fin-section]')?.dataset.finSection;
      if (!row || !key) return;
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove(); refresh(key); changed();
      (next?.querySelector('[data-fin-remove]') || sectionOf(key).querySelector('[data-fin-add]'))?.focus();
    }

    on('input', event => {
      const field = event.target.dataset?.finField, row = event.target.closest?.('[data-fin-row]');
      if (!field || !row) return;
      if (field === 'icon') row.querySelector('[data-fin-preview] i').className = iconClass(event.target.value);
      if (field === 'slug' || field === 'label') {
        refresh(row.closest('[data-fin-section]').dataset.finSection);
        const values = readRow(row);
        row.querySelector('[data-fin-remove]')?.setAttribute('aria-label', 'Retirer '+(values.label.trim() || values.slug.trim() || 'cette ligne'));
      }
      changed();
    });
    on('change', event => { if (event.target.dataset?.finField === 'enabled') changed(); });
    on('click', event => {
      const button = event.target.closest?.('button');
      if (!button || !host.contains(button) || button.getAttribute('aria-disabled') === 'true' || busy) return;
      if (button.matches('[data-fin-add]')) addRow(button.dataset.finAdd);
      else if (button.matches('[data-fin-remove]')) removeRow(button);
      else if (button.matches('[data-fin-save]')) void save(payloadOf(readLists()), 'save');
      else if (button.matches('[data-fin-reset]')) void reset();
    });
    window.addEventListener('beforeunload', event => { if (dirty() || busy) { event.preventDefault(); event.returnValue = ''; } }, {signal:events.signal});

    render();
    return {ready:Promise.resolve(), dirty, busy:() => !!busy, destroy() { dead = true; events.abort(); }};
  }

  window.TriplanNextFinance = {mount, payloadOf, rowsOf};
})();
