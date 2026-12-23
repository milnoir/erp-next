/* A Meta campaign's status and budget under its name in the « Campagnes » tables (ad-costs-campaigns.js), and the three
   actions of #1602: pause, turn back on, change the daily budget. Everything else is done in Meta's Ads Manager.
   What is shown always comes from Meta: an action is followed by a new reading, and without one the state is « inconnu ».
   The rules (who, how much, only in production) are the server's: CampaignControls. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const call = (operation, fields = {}, signal) => window.TriplanNextCampaignRows.call('triplan_campaign_controls', {operation, ...fields}, signal);
  const FRESH = 60000, IDS = 1000;
  // Kept outside the tables: the dashboard redraws them every 30 seconds.
  const names = new Map(), known = new Map(); // known: id => {state, seen}, state null when Meta could not be read after an action
  let answer = null, pending = null, error = ''; // answer: the last « states » request, {at, ids, read, can, simulated}

  const amount = cents => (cents / 100).toLocaleString('fr-FR', {minimumFractionDigits:cents % 100 ? 2 : 0, maximumFractionDigits:2});
  const money = (cents, currency) => amount(cents)+' '+currency;
  const LABELS = {ACTIVE:'Active', PAUSED:'En pause', ARCHIVED:'Archivée', DELETED:'Supprimée'};
  const label = state => !state ? 'État inconnu' : state.ended ? 'Terminée' : LABELS[state.status] || state.status;
  const badge = state => '<span class="badge '+(!state ? 'is-warning' : state.status === 'ACTIVE' && !state.ended ? '' : 'neutral')+'">'+esc(label(state))+'</span>'
    +(state?.issues ? '<span class="badge is-warning">Problème signalé</span>' : '');
  const budget = state => state.budget === 'adsets' ? 'Budget par ensemble'
    : state.amount == null ? 'Budget en '+state.currency
      : money(state.amount, state.currency)+(state.budget === 'daily' ? '/jour' : ' au total');

  // --- Under the campaign's name -------------------------------------------------------------------------------------
  const isMeta = item => item.platform === 'meta';
  function line(id) {
    const entry = known.get(id), listed = answer?.ids.has(id);
    if (!entry && !listed) return '';
    return '<span>'+(entry ? badge(entry.state)+(entry.state ? '<span>'+esc(budget(entry.state))+'</span>' : '') : answer.read ? '<span class="badge neutral">Archivée ou absente</span>' : '')+'</span>'
      +(answer?.can ? '<button type="button" class="icon-button" data-campaign-actions="'+esc(id)+'" aria-haspopup="dialog" aria-label="Gérer la campagne '+esc(names.get(id))+' dans Meta" title="Pause et budget">'+icon('sliders')+'</button>' : '');
  }
  function cell(item) {
    if (!isMeta(item) || !item.campaign_id) return '';
    const id = String(item.campaign_id);
    names.set(id, item.campaign);
    return '<span class="ad-costs-state" data-campaign-state="'+esc(id)+'">'+line(id)+'</span>';
  }
  const remarkText = () => (answer?.simulated ? '<span>Site de test : Meta est simulé, aucune vraie campagne n’est modifiée.</span>' : '')
    +(error ? '<span>Des statuts Meta manquent. '+esc(error)+'</span><button type="button" class="button compact" data-campaign-states-retry>Réessayer</button>' : '');
  /** Above the table. */
  const remark = rows => rows.some(item => isMeta(item) && item.campaign_id) ? '<div class="ad-costs-remark ad-costs-states" role="status">'+remarkText()+'</div>' : '';
  /** Under the table: why some Meta campaigns have no status. */
  const missing = rows => rows.some(item => isMeta(item) && !item.campaign_id)
    ? '<p class="ad-costs-remark" role="note">Sans statut ni budget : campagnes Meta enregistrées sans leur identifiant. Elles se gèrent dans Meta.</p>' : '';

  function paint() {
    const focused = document.activeElement?.dataset?.campaignActions;
    const put = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };
    document.querySelectorAll('[data-campaign-state]').forEach(node => put(node, line(node.dataset.campaignState)));
    document.querySelectorAll('.ad-costs-states').forEach(node => put(node, remarkText()));
    if (focused && document.activeElement?.dataset?.campaignActions !== focused) focus(focused);
  }
  const focus = id => [...document.querySelectorAll('[data-campaign-actions]')].find(button => button.dataset.campaignActions === id)?.focus({preventScroll:true});

  /** Reads the campaigns shown within scope, at most once a minute. */
  async function sync(scope, force = false) {
    const ids = [...new Set([...scope.querySelectorAll('[data-campaign-state]')].map(node => node.dataset.campaignState))].slice(0, IDS);
    if (!ids.length || (!force && answer && Date.now() - answer.at < FRESH && ids.every(id => answer.ids.has(id)))) return;
    if (pending) { await pending; if (scope.isConnected) await sync(scope); return; }
    const asked = Date.now();
    pending = call('states', {ids:ids.join(',')}).then(data => {
      error = data.error || '';
      answer = {at:asked, ids:new Set(ids), read:!error, can:data.can_manage === true, simulated:data.simulated === true};
      const states = new Map((data.campaigns || []).map(state => [String(state.id), state]));
      for (const id of ids) {
        // Read by itself since this was asked (an action): that reading is the newer one.
        if (known.get(id)?.seen > asked) continue;
        if (states.has(id)) known.set(id, {state:states.get(id), seen:asked}); else known.delete(id);
      }
    }, reason => {
      // Nothing old is shown as if it were read now.
      error = reason.status === 403 ? '' : reason.message;
      answer = {at:asked, ids:new Set(ids), read:false, can:reason.status !== 403 && answer?.can === true, simulated:answer?.simulated === true};
      for (const id of ids) if (!(known.get(id)?.seen > asked)) known.delete(id);
    });
    await pending;
    pending = null;
    paint();
  }

  // --- The campaign's dialog -----------------------------------------------------------------------------------------
  const ACTIONS = {pause:'Mise en pause', resume:'Réactivation', budget:'Budget'};
  const OUTCOMES = {done:'Confirmé par Meta', refused:'Refusé', unknown:'Non confirmé', pending:'Résultat inconnu'};
  function past(entries) {
    if (!entries.length) return '<p class="campaign-actions-hint">Aucune action depuis le CRM.</p>';
    const value = (entry, raw) => entry.action === 'budget' ? money(Number(raw), entry.currency) : LABELS[raw] || raw;
    return '<ul>'+entries.map(entry => '<li><span><strong>'+esc(ACTIONS[entry.action] || entry.action)+'</strong> : '+esc(value(entry, entry.old))+' → '+esc(value(entry, entry.new))+'</span>'
      +'<span class="badge '+(entry.outcome === 'done' ? 'neutral' : 'is-warning')+'">'+esc(OUTCOMES[entry.outcome] || entry.outcome)+'</span>'
      +'<small>'+esc(entry.at)+' · '+esc(entry.user)+(entry.simulated ? ' · simulation' : '')+'</small></li>').join('')+'</ul>';
  }

  function open(id) {
    const name = names.get(id) || '', loading = new AbortController(), dialog = document.createElement('dialog'), q = selector => dialog.querySelector(selector);
    let state, history = [], busy = true, sending = false; // state: undefined until the first reading, null when Meta could not be read after an action
    dialog.className = 'campaign-actions-dialog';
    dialog.setAttribute('aria-labelledby', 'campaign-actions-title');
    dialog.innerHTML = '<div class="dialog-header"><h2 id="campaign-actions-title">Campagne Meta</h2><button type="button" class="icon-button" data-close aria-label="Fermer">'+icon('xmark')+'</button></div>'
      +'<p class="campaign-products-name"><strong>'+esc(name)+'</strong><span data-simulated hidden>Simulation : aucune vraie campagne n’est modifiée.</span></p>'
      +'<div data-now aria-busy="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +'<p class="campaign-actions-status" role="status" data-status></p><p class="form-error" role="alert" data-error hidden></p>'
      +'<section data-history hidden><h3>Historique</h3><div></div></section>'
      +'<div class="dialog-actions"><a class="button" target="_blank" rel="noopener noreferrer" data-meta hidden>Ouvrir dans Meta'+icon('arrow-up-right-from-square')+'<span class="sr-only"> (nouvel onglet)</span></a><button type="button" class="button" data-close>Fermer</button></div>';
    const say = (text = '', wrong = '') => { q('[data-status]').textContent = text; q('[data-error]').textContent = wrong; q('[data-error]').hidden = !wrong; };
    // The dialog can be closed while the campaign is read, not while an action is under way.
    const lock = (on, action = false) => {
      busy = on; sending = action;
      dialog.querySelectorAll('button, input').forEach(control => { control.disabled = on && (sending || !control.hasAttribute('data-close')); });
    };

    function render(draft) {
      const now = q('[data-now]'), can = action => state?.actions.includes(action);
      now.removeAttribute('aria-busy');
      now.innerHTML = '<div class="campaign-actions-now"><span class="ad-costs-state"><span>'+badge(state)+(state ? '<span>'+esc(budget(state))+'</span>' : '')+'</span></span>'
        +(can('pause') ? '<button type="button" class="button" data-change="pause">'+icon('pause')+'Mettre en pause</button>' : can('resume') ? '<button type="button" class="button" data-change="resume">'+icon('play')+'Réactiver</button>' : '')
        +(state ? '' : '<button type="button" class="button" data-read>Relire dans Meta</button>')+'</div>'
        +(can('budget') ? '<form novalidate><label class="field"><span>Nouveau budget par jour ('+esc(state.currency)+')</span><input name="amount" type="text" inputmode="decimal" autocomplete="off" aria-describedby="campaign-actions-limit" value="'+esc(draft ?? amount(state.amount))+'"></label>'
          +'<button type="submit" class="button primary">Modifier</button><p class="campaign-actions-hint" id="campaign-actions-limit">De '+esc(amount(state.minimum))+' à '+esc(money(state.maximum, state.currency))+' par jour. Au-delà, passez par Meta.</p></form>'
          : state && state.budget !== 'daily' ? '<p class="campaign-actions-hint">'+(state.budget === 'adsets' ? 'Le budget est réglé sur les ensembles de publicités : modifiez-le dans Meta.' : 'Budget total de la campagne : modifiez-le dans Meta.')+'</p>'
            : state && state.actions.length ? '<p class="campaign-actions-hint">Le CRM change seulement un budget en USD : passez par Meta.</p>'
            : state ? '<p class="campaign-actions-hint">Cette campagne ne peut plus être modifiée depuis le CRM.</p>' : '');
      q('[data-history]').hidden = false;
      q('[data-history] > div').innerHTML = past(history);
    }
    /** What the server answered: the campaign as Meta gives it now, and its history. */
    function show(data, draft) {
      state = data.state;
      history = data.history || history;
      known.set(id, {state, seen:Date.now()});
      if (data.link) { q('[data-meta]').href = data.link; q('[data-meta]').hidden = false; }
      if ('simulated' in data) q('[data-simulated]').hidden = data.simulated !== true;
      render(draft);
      paint();
    }
    async function read() {
      lock(true);
      try { const data = await call('read', {campaign_id:id}, loading.signal); if (dialog.isConnected) { show(data); return true; } }
      catch (reason) {
        if (reason.name === 'AbortError' || !dialog.isConnected) return false;
        q('[data-now]').removeAttribute('aria-busy');
        q('[data-now]').innerHTML = '<button type="button" class="button" data-read>Réessayer</button>';
        say('', reason.message);
      } finally { if (dialog.isConnected) lock(false); }
      return false;
    }
    async function change(action, typed) {
      const before = state, text = typed?.trim();
      const asked = {title:action === 'budget' ? 'Changer le budget de la campagne ?' : action === 'pause' ? 'Mettre la campagne en pause ?' : 'Réactiver la campagne ?',
        confirmLabel:action === 'budget' ? 'Changer le budget' : action === 'pause' ? 'Mettre en pause' : 'Réactiver',
        message:q('[data-simulated]').hidden ? (action === 'resume' ? 'Elle pourra dépenser dès maintenant.' : '') : 'Simulation : aucune vraie campagne n’est modifiée.'};
      let values;
      if (action === 'budget') {
        const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text), cents = match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : 0;
        const wrong = !match ? 'Saisissez un montant, par exemple 40 ou 40,50.'
          : cents < before.minimum || cents > before.maximum ? 'Choisissez un budget entre '+money(before.minimum, before.currency)+' et '+money(before.maximum, before.currency)+' par jour. Au-delà, passez par Meta.'
            : cents === before.amount ? 'C’est déjà le budget de cette campagne.' : '';
        if (wrong) { say('', wrong); q('[name="amount"]').focus(); return; }
        values = [money(before.amount, before.currency)+' par jour', money(cents, before.currency)+' par jour'];
      } else values = [label(before), action === 'pause' ? 'En pause' : 'Active'];
      say();
      const sure = await window.CrmConfirm.open({...asked, details:[{label:'Campagne', value:name}, {label:'Maintenant', value:values[0]}, {label:'Après', value:values[1]},
        // Turned back on, a campaign spends its budget again, even one above what the CRM may set.
        ...(action === 'resume' ? [{label:'Budget', value:budget(before)}] : [])]});
      if (!sure || busy || state !== before || !dialog.open) return;
      lock(true, true); say('Envoi à Meta…');
      try {
        const data = await call(action, {campaign_id:id, expected:before.version, ...(action === 'budget' ? {amount:text} : {})});
        show(data); say(data.message);
      } catch (reason) {
        if (reason.data && 'state' in reason.data) { show(reason.data, text); say('', reason.message); }
        else if (reason.data || reason.status === 403) say('', reason.message); // stopped before Meta was asked
        else {
          // The CRM's own answer was lost: the action may have been done.
          show({state:null});
          if (await read()) say('', 'La réponse du CRM n’est pas arrivée. Voici l’état lu à l’instant dans Meta.');
          else say('', 'La réponse du CRM n’est pas arrivée : le changement est peut-être fait. Vérifiez la campagne dans Meta.');
        }
      } finally { lock(false); (q('[data-now] button') || q('[data-close]')).focus({preventScroll:true}); }
    }
    // Chrome sends « close » with the next drawn frame: until then a closed dialog is still in the page and must not act.
    dialog.addEventListener('click', event => {
      const button = dialog.open ? event.target.closest('button') : null;
      if (button?.hasAttribute('data-close')) dialog.close();
      else if (button?.hasAttribute('data-read')) { say(); void read(); }
      else if (button?.dataset.change) void change(button.dataset.change);
    });
    dialog.addEventListener('submit', event => { event.preventDefault(); if (!busy && dialog.open) void change('budget', q('[name="amount"]').value); });
    dialog.addEventListener('cancel', event => { if (sending) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      loading.abort(); dialog.remove();
      focus(id); // The table may have been redrawn since: its button is another one.
    }, {once:true});
    document.body.append(dialog);
    dialog.showModal();
    void read();
  }
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-campaign-actions], [data-campaign-states-retry]');
    if (!button) return;
    if (button.dataset.campaignActions) open(button.dataset.campaignActions);
    else { button.disabled = true; void sync(document, true); }
  });

  window.TriplanNextCampaignActions = {cell, remark, missing, sync, focus};
})();
