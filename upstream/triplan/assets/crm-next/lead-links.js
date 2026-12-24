/* Link a lead to another booking, or take a traveller out of it (#1697): the real relation between leads, not the tab
   groups. The server says what a change does (preview_lead_link) and refuses it once anything moved since; this dialog
   shows it, then sends one write under the leases of every lead it changes. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const list = value => Array.isArray(value) ? value : [];
  const money = value => Number(value).toLocaleString('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2})+' MAD';
  const names = rows => rows.map(row => row.name).join(', ');
  const cents = value => { const source = String(value ?? '').trim().replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'); return /^\d{1,9}(?:\.\d{1,2})?$/.test(source) ? Math.round(Number(source) * 100) : null; };
  const available = record => ['group','activity'].includes(record?.pipeline) && !record.trashed && Number(record.id) > 0;
  let sequence = 0;

  function mount(host, initial, options={}) {
    const uid = 'lead-links-'+(++sequence);
    let record = initial, dialog = null, state = null, markup = '', timer = null, abort = null, ticket = 0, destroyed = false;
    const request = (action, values, settings={}) => (options.request || window.CrmNextTransport.read)(action, values, settings.signal, 'POST', settings.write ? {write:true} : {});
    const find = selector => dialog?.querySelector(selector);

    // « Délier » is gone once the lead is alone: « Lier un lead » takes the focus.
    const focusButton = name => (host.querySelector('[data-lead-link="'+name+'"]') || host.querySelector('[data-lead-link]'))?.focus({preventScroll:true});
    function render() {
      if (destroyed) return;
      host.hidden = !available(record);
      const disabled = record.readOnly || state?.busy ? ' disabled' : '';
      const next = host.hidden ? '' : '<button type="button" class="button soft" data-lead-link="link"'+disabled+'>'+icon('link')+' Lier un lead</button>'
        + (record.familySize > 1 ? '<button type="button" class="button soft" data-lead-link="unlink"'+disabled+'>'+icon('link-slash')+' Délier</button>' : '');
      if (next === markup) return;
      const focused = host.contains(document.activeElement) ? document.activeElement.dataset.leadLink : '';
      markup = next; host.className = 'lead-links'; host.innerHTML = next;
      if (focused) focusButton(focused);
    }

    /* ── Dialog ── */
    const radio = (group, value, checked, title, detail='') => '<label><input type="radio" name="'+uid+'-'+group+'" data-link-'+group+'="'+esc(value)+'"'+(checked ? ' checked' : '')+'><span>'+esc(title)+(detail ? '<small>'+esc(detail)+'</small>' : '')+'</span></label>';
    const select = (field, title, rows, value) => '<label class="field">'+esc(title)+'<select data-link-field="'+field+'" aria-label="'+esc(title)+'">'+rows.map(row => '<option value="'+Number(row.id)+'"'+(Number(row.id) === Number(value) ? ' selected' : '')+'>'+esc(row.name)+'</option>').join('')+'</select></label>';

    function open(mode) {
      const members = list(record.familyNames);
      state = {mode, search:'', leads:[], target:0, operation:mode === 'unlink' ? 'unlink' : '', preview:null, newMain:0, money:'keep', moneyLead:0, amounts:{}, status:'', error:'', busy:false};
      dialog = document.createElement('dialog');
      dialog.className = 'next-payment-entry lead-link-entry'; dialog.tabIndex = -1; dialog.setAttribute('aria-labelledby', uid+'-title');
      dialog.innerHTML = '<div class="dialog-header"><h2 id="'+uid+'-title">'+(mode === 'unlink' ? 'Délier un voyageur' : 'Lier un lead')+'</h2><button type="button" class="icon-button" data-link-action="close" aria-label="Fermer" title="Fermer">'+icon('xmark')+'</button></div>'
        + '<form class="next-payment-entry-body" novalidate><fieldset class="next-payment-fields" data-link-choice><legend class="sr-only">'+(mode === 'unlink' ? 'Voyageur à délier' : 'Lead à lier')+'</legend>'
        + (mode === 'unlink' ? (members.length > 2 ? '<p class="refund-scope">Qui quitte la réservation ?</p>' : '') : '<label class="field">Lead à lier<input data-link-search type="search" autocomplete="off" placeholder="N°, nom, téléphone ou e-mail"></label><p class="refund-scope">'+(record.pipeline === 'activity' ? 'Même activité uniquement.' : 'Même départ uniquement.')+'</p>')
        + '<div class="payment-transfer-leads" data-link-leads role="radiogroup" aria-label="'+(mode === 'unlink' ? 'Voyageurs de la réservation' : 'Leads trouvés')+'"></div></fieldset>'
        + '<p class="refund-scope" data-link-status role="status"></p><p class="form-error" data-link-error role="alert" hidden></p><fieldset class="next-payment-fields" data-link-preview hidden></fieldset>'
        + '<div class="payment-buttons"><button type="button" class="button" data-link-action="close">'+icon('xmark')+' Annuler</button><button class="button primary" data-link-confirm disabled>'+icon(mode === 'unlink' ? 'link-slash' : 'link')+' <span>'+(mode === 'unlink' ? 'Délier' : 'Lier')+'</span></button></div></form>';
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      dialog.addEventListener('click', event => { if (event.target.closest('[data-link-action="close"]')) close(); });
      dialog.addEventListener('input', onInput); dialog.addEventListener('change', onChange);
      dialog.addEventListener('submit', event => { event.preventDefault(); void confirm(); });
      document.body.append(dialog); dialog.showModal();
      if (mode === 'unlink') {
        state.leads = members.map(member => ({id:member.id, name:member.name, detail:[Number(member.id) === Number(record.familyRootId) ? 'Référent' : 'Voyageur lié', member.trashed && 'Dans la corbeille'].filter(Boolean).join(' · ')}));
        // Two travellers: whoever leaves, both end up alone.
        if (members.length === 2) { state.target = Number(members.find(member => Number(member.id) !== Number(record.id))?.id) || 0; state.leads = []; void loadPreview(); }
      }
      drawLeads();
      (find('[data-link-search]') || find('[data-link-target]') || dialog).focus({preventScroll:true});
    }
    function close() {
      if (!dialog || state.busy) return;
      const mode = state.mode; clearTimeout(timer); abort?.abort(); ++ticket;
      window.PrototypeControls?.release?.(dialog); dialog.close(); dialog.remove(); dialog = null; state = null;
      if (!destroyed) { render(); focusButton(mode); }
    }
    function drawLeads() {
      find('[data-link-leads]').innerHTML = state.leads.map(row => radio('target', row.id, state.target === Number(row.id), row.name, row.detail)).join('');
    }
    function drawStatus() {
      find('[data-link-status]').textContent = state.status;
      const error = find('[data-link-error]'); error.textContent = state.error; error.hidden = !state.error;
      const preview = state.preview;
      dialog.setAttribute('aria-busy', String(state.busy));
      find('[data-link-choice]').disabled = find('[data-link-preview]').disabled = state.busy;
      dialog.querySelectorAll('[data-link-action="close"]').forEach(button => { button.disabled = state.busy; });
      const confirm = find('[data-link-confirm]'); confirm.disabled = !preview || state.busy;
      confirm.querySelector('span').textContent = state.busy ? 'Enregistrement…' : state.mode === 'unlink' ? 'Délier' : preview?.left.length ? 'Délier et lier' : 'Lier';
    }
    function drawPreview() {
      const box = find('[data-link-preview]'), preview = state.preview;
      window.PrototypeControls?.release?.(box); box.hidden = !preview;
      if (!preview) { box.innerHTML = ''; return; }
      const target = state.mode === 'unlink' ? list(record.familyNames).find(row => Number(row.id) === state.target) : state.leads.find(row => Number(row.id) === state.target);
      const [main, ...others] = preview.booking, moving = target?.name || 'Ce lead';
      let html = '<legend class="sr-only">Résultat</legend>';
      if (preview.choices.length > 1) html += '<div class="payment-transfer-leads" role="radiogroup" aria-label="Sens du lien">'
        + radio('operation', 'join', preview.operation === 'join', 'Rejoindre la réservation de '+moving, 'Les voyageurs déjà liés restent ensemble')
        + radio('operation', 'link', preview.operation === 'link', 'Délier '+moving+' et le lier ici', 'Ses anciens compagnons restent entre eux')+'</div>';
      if (state.mode === 'link' && preview.left.length) html += '<p class="lead-link-note" data-tone="warning">'+icon('triangle-exclamation')+'<span>'+esc(moving)+' est déjà lié à '+esc(names(preview.left.filter(row => Number(row.id) !== state.target)))+'. Seul ce lead change de réservation.</span></p>';
      html += list(preview.warnings).map(text => '<p class="lead-link-note" data-tone="warning">'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></p>').join('');
      if (preview.candidates.length) html += select('newMain', 'Nouveau référent', preview.candidates, preview.new_main);
      html += '<p class="lead-link-note">'+icon('users')+'<span>'+(others.length ? (state.mode === 'unlink' ? 'Restent ensemble : ' : 'Réservation : ')+esc(main.name)+' (référent), '+esc(names(others)) : esc(moving)+' et '+esc(main.name)+' seront séparés')+'.</span></p>';
      if (preview.money) html += moneyFields(preview.money);
      box.innerHTML = html; window.PrototypeControls?.enhance?.(box); drawTotal();
    }
    function moneyFields(funds) {
      const now = funds.leads.map(row => row.name+' '+money(row.amount)).join(' · ');
      const heading = '<p class="refund-scope"><strong>Argent déjà reçu : '+esc(money(funds.total))+'</strong></p>';
      if (funds.blocked) return heading+'<p class="lead-link-note">'+icon('circle-info')+'<span>'+esc(now)+'. '+esc(funds.blocked)+'</span></p>';
      return heading+'<div class="payment-transfer-leads" role="radiogroup" aria-label="Argent déjà reçu">'+radio('money', 'keep', state.money === 'keep', 'Laisser comme aujourd’hui', now)
        + radio('money', 'one', state.money === 'one', 'Tout mettre sur un lead')+radio('money', 'split', state.money === 'split', 'Répartir les montants')+'</div>'
        + (state.money === 'one' ? select('moneyLead', 'Lead qui garde tout l’argent', funds.leads, state.moneyLead) : '')
        + (state.money === 'split' ? '<div class="lead-link-amounts">'+funds.leads.map(row => '<label class="field">'+esc(row.name)+' (MAD)<input type="text" inputmode="decimal" autocomplete="off" data-link-amount="'+Number(row.id)+'" value="'+esc(state.amounts[row.id] ?? '')+'"></label>').join('')+'</div><p class="refund-scope" data-link-total role="status"></p>' : '')
        + (state.money === 'keep' ? '' : '<p class="refund-scope">Un lead vidé de son argent repasse « En attente » et libère sa place.'+(funds.online ? ' Un paiement Payzone déplacé ne se rembourse plus en ligne tant que le transfert n’est pas annulé.' : '')+'</p>');
    }
    function drawTotal() {
      const box = find('[data-link-total]'); if (!box) return;
      const rest = Math.round(state.preview.money.total * 100) - state.preview.money.leads.reduce((sum, row) => sum + (cents(state.amounts[row.id]) ?? 0), 0);
      box.textContent = rest === 0 ? 'Tout est réparti.' : rest > 0 ? 'Reste à répartir : '+money(rest / 100) : 'En trop : '+money(-rest / 100);
    }

    /* ── Reads ── */
    function search() {
      clearTimeout(timer); abort?.abort();
      const current = ++ticket, term = state.search.trim(), ready = /^#?\d+$/.test(term) || term.length >= 3;
      Object.assign(state, {leads:[], target:0, operation:'', preview:null, error:'', status:ready ? 'Recherche…' : ''});
      drawLeads(); drawPreview(); drawStatus();
      if (!ready) return;
      timer = setTimeout(async () => {
        abort = new AbortController();
        let found;
        try {
          const leads = list((await request('search_lead_links', {lead_id:record.id, search:term}, {signal:abort.signal})).leads);
          found = {leads:leads.map(row => ({id:Number(row.id), name:row.name, detail:['n° '+row.id, row.trip, row.payment_label].filter(Boolean).join(' · ')})), status:leads.length ? '' : 'Aucun lead trouvé sur '+(record.pipeline === 'activity' ? 'cette activité.' : 'ce départ.')};
        } catch (failure) { found = {status:'', error:failure.message || 'La recherche a échoué. Réessayez.'}; }
        if (!dialog || current !== ticket) return;
        Object.assign(state, found); drawLeads(); drawStatus();
      }, 250);
    }
    const values = () => ({operation:state.operation, lead_id:record.id, target_lead_id:state.target, new_main_lead_id:state.newMain || ''});
    async function loadPreview() {
      const current = ++ticket; abort?.abort(); abort = new AbortController();
      Object.assign(state, {preview:null, error:'', status:'Vérification…'}); drawPreview(); drawStatus();
      try {
        const preview = await request('preview_lead_link', values(), {signal:abort.signal});
        if (!dialog || current !== ticket) return;
        Object.assign(state, {preview, operation:preview.operation, newMain:Number(preview.new_main) || 0, status:'', money:'keep', moneyLead:Number(preview.money?.leads[0]?.id) || 0,
          amounts:Object.fromEntries(list(preview.money?.leads).map(row => [row.id, Number(row.amount).toFixed(2).replace('.', ',')]))});
      } catch (failure) {
        if (!dialog || current !== ticket) return;
        Object.assign(state, {status:'', error:failure.message || 'Vérification impossible. Réessayez.'});
      }
      drawPreview(); drawStatus();
    }

    /* ── Edits ── */
    function onInput(event) {
      const control = event.target;
      if (control.hasAttribute('data-link-search')) { state.search = control.value; search(); }
      else if (control.dataset.linkAmount) { state.amounts[control.dataset.linkAmount] = control.value; if (state.error) { state.error = ''; drawStatus(); } drawTotal(); }
    }
    function onChange(event) {
      const {linkTarget, linkOperation, linkMoney, linkField} = event.target.dataset;
      if (linkTarget) { Object.assign(state, {target:Number(linkTarget), newMain:0, operation:state.mode === 'unlink' ? 'unlink' : ''}); void loadPreview(); }
      else if (linkOperation) { Object.assign(state, {operation:linkOperation, newMain:0}); void loadPreview().then(() => find('[data-link-operation="'+linkOperation+'"]')?.focus({preventScroll:true})); }
      else if (linkMoney) { state.money = linkMoney; state.error = ''; drawPreview(); drawStatus(); find('[data-link-money="'+linkMoney+'"]')?.focus({preventScroll:true}); }
      else if (linkField === 'newMain') { state.newMain = Number(event.target.value); void loadPreview(); }
      else if (linkField === 'moneyLead') state.moneyLead = Number(event.target.value);
    }
    /** The amount of each lead, or null to leave the money where it is. */
    function amounts() {
      const funds = state.preview.money;
      if (!funds || funds.blocked || state.money === 'keep') return null;
      if (state.money === 'one') return {[state.moneyLead]:Number(funds.total).toFixed(2)};
      const rows = funds.leads.map(row => [row.id, cents(state.amounts[row.id])]);
      if (rows.some(([, value]) => value === null)) throw Error('Saisissez chaque montant, 0 compris, avec deux décimales au maximum.');
      if (rows.reduce((sum, [, value]) => sum + value, 0) !== Math.round(funds.total * 100)) throw Error('La répartition doit faire exactement '+money(funds.total)+'.');
      return Object.fromEntries(rows.map(([id, value]) => [id, (value / 100).toFixed(2)]));
    }
    async function confirm() {
      if (!state?.preview || state.busy) return;
      let shared;
      try { shared = amounts(); } catch (failure) { state.error = failure.message; drawStatus(); return; }
      const {preview} = state, ids = [...new Set([...preview.changed_lead_ids, ...(shared ? preview.money.leads.map(row => row.id) : [])].map(Number))].filter(id => id !== Number(record.id));
      state.busy = true; state.error = ''; drawStatus(); options.onChange?.();
      let result = null;
      try {
        result = await options.guardedAction(claims => request('change_lead_link', {...values(), version:preview.version, amounts:shared ? JSON.stringify(shared) : '', _crm_presence:JSON.stringify(claims || {})}, {write:true}), {ids});
      } catch (failure) { if (state) state.error = failure.message || 'Le lien n’a pas pu être modifié.'; }
      if (state) state.busy = false;
      if (result) { close(); options.notify?.(result.message || 'Voyageurs mis à jour.'); }
      else if (dialog) drawStatus();
      options.onChange?.();
    }

    function onClick(event) {
      const button = event.target.closest('[data-lead-link]');
      if (button && !button.disabled && !dialog) open(button.dataset.leadLink);
    }
    host.addEventListener('click', onClick); render();
    return {
      sync(next) { record = next; render(); }, busy:() => !!state?.busy,
      destroy() { destroyed = true; if (state) state.busy = false; close(); host.removeEventListener('click', onClick); host.replaceChildren(); }
    };
  }
  window.TriplanNextLeadLinks = {mount, available};
})();
