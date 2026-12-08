/* « Marketing › Réglages » (#959): the module's general switch (off by default) and the emergency stop of every
   marketing send, over triplan_marketing_settings (MarketingGate). The server decides each right and answers with
   the saved state: nothing shows as changed before it confirms. Automatic messages never depend on this page. */
(() => {
  'use strict';
  const ACTION = 'triplan_marketing_settings';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const when = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {dateStyle:'medium', timeStyle:'short'}) : ''; };
  const trace = (prefix, at, name) => { const time = when(at); return time ? prefix+' le '+time+(name ? ' par '+name : '') : ''; };

  async function call(operation, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({action:ACTION, nonce:config.nonce, operation})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Réglages marketing indisponibles. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Enregistrement impossible. Réessayez.');
    return result.data;
  }

  function model(data) {
    return {enabled:data.enabled === true, paused:data.paused === true, sending:data.sending === true,
      enabledAt:String(data.enabled_at || ''), enabledBy:String(data.enabled_by || ''),
      pausedAt:String(data.paused_at || ''), pausedBy:String(data.paused_by || ''),
      canManage:data.can_manage === true, canStop:data.can_stop === true};
  }

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const request = options.request || call;
    const events = new AbortController(), signal = events.signal;
    let state = null, busy = '', error = '';

    host.innerHTML = '<div class="marketing-settings-page"><div class="marketing-settings" aria-busy="true">'
      +'<div class="card marketing-settings-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +'<div class="card marketing-settings-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></div></div>';
    const root = host.querySelector('.marketing-settings');

    function status() {
      if (state.paused) return '<span class="badge is-danger">'+icon('circle-stop')+'Envois arrêtés</span>';
      if (state.enabled) return '<span class="badge">'+icon('circle-check')+'Envois activés</span>';
      return '<span class="badge neutral">'+icon('circle-pause')+'Envois désactivés</span>';
    }

    function render() {
      const switchTrace = trace(state.enabled ? 'Activés' : 'Désactivés', state.enabledAt, state.enabledBy);
      const stopTrace = trace(state.paused ? 'Arrêt déclenché' : 'Envois repris', state.pausedAt, state.pausedBy);
      const stop = state.paused
        ? '<button type="button" class="button" data-marketing="resume"'+(busy || !state.canManage ? ' disabled' : '')+'>'+icon('play')+'<span>'+(busy === 'resume' ? 'Reprise…' : 'Reprendre les envois')+'</span></button>'
        : '<button type="button" class="button is-danger" data-marketing="pause"'+(busy || !state.canStop ? ' disabled' : '')+'>'+icon('circle-stop')+'<span>'+(busy === 'pause' ? 'Arrêt…' : 'Arrêter tous les envois')+'</span></button>';
      const stopNote = state.paused && !state.canManage ? 'Seule une personne qui gère les réglages marketing peut reprendre les envois.'
        : !state.paused && !state.canStop ? 'Réservé aux personnes qui envoient les campagnes ou gèrent les réglages marketing.' : '';
      root.removeAttribute('aria-busy');
      // The shell header already shows the page title (h1): this line only says whether marketing messages leave.
      root.innerHTML = '<div class="marketing-settings-head" role="status">'+status()+'</div>'
        +(error ? '<p class="marketing-settings-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +'<section class="card marketing-settings-card" aria-labelledby="marketing-switch-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-switch-title">Envois marketing</h3>'
        +'<p>Campagnes email et WhatsApp. Les messages automatiques (confirmations, rappels, évaluations) n’en dépendent pas.</p>'
        +(switchTrace ? '<p class="marketing-settings-meta">'+esc(switchTrace)+'</p>' : '')
        +(state.canManage ? '' : '<p class="marketing-settings-meta">Réservé aux personnes qui gèrent les réglages marketing.</p>')
        +'</div><label class="switch-field marketing-settings-switch"><span>'+(busy === 'enable' || busy === 'disable' ? 'Enregistrement…' : state.enabled ? 'Activés' : 'Désactivés')+'</span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" data-marketing="switch" aria-labelledby="marketing-switch-title"'+(state.enabled ? ' checked' : '')+(busy || !state.canManage ? ' disabled' : '')+'></label></section>'
        +'<section class="card marketing-settings-card'+(state.paused ? ' is-stopped' : '')+'" aria-labelledby="marketing-stop-title"><div class="marketing-settings-text">'
        +'<h3 id="marketing-stop-title">Arrêt d’urgence</h3>'
        +'<p>'+(state.paused ? 'Aucun envoi marketing ne part avant la reprise.' : 'Stoppe tous les envois marketing en cours en moins d’une minute.')+'</p>'
        +(stopTrace ? '<p class="marketing-settings-meta">'+esc(stopTrace)+'</p>' : '')
        +(stopNote ? '<p class="marketing-settings-meta">'+esc(stopNote)+'</p>' : '')
        +'</div>'+stop+'</section>';
    }

    const ASK = {
      enable:{title:'Activer les envois marketing ?', message:'Les campagnes validées pourront partir. Les messages automatiques ne changent pas.', confirmLabel:'Activer'},
      resume:{title:'Reprendre les envois marketing ?', message:'Les campagnes arrêtées pourront repartir.', confirmLabel:'Reprendre'},
    };
    const DONE = {enable:'Envois marketing activés.', disable:'Envois marketing désactivés.', pause:'Tous les envois marketing sont arrêtés.', resume:'Envois marketing repris.'};

    async function run(operation) {
      if (busy || !state) return;
      // The emergency stop and switching off act at once; turning sends on asks first.
      if (ASK[operation] && !(await confirm({...ASK[operation], signal}))) { render(); return; }
      if (signal.aborted) return;
      const focus = document.activeElement?.dataset?.marketing;
      busy = operation; error = ''; render();
      try { state = model(await request(operation, signal)); notice(DONE[operation]); }
      catch (failure) { if (failure.name === 'AbortError') return; error = failure.message; }
      busy = ''; render();
      // Keep the keyboard where it was: the switch, or the stop/resume button that replaced the one used.
      const target = focus === 'switch' ? root.querySelector('[data-marketing="switch"]') : focus ? root.querySelector('[data-marketing="pause"],[data-marketing="resume"]') : null;
      target?.focus();
    }

    host.addEventListener('change', event => {
      const input = event.target.closest('[data-marketing="switch"]');
      if (input) void run(input.checked ? 'enable' : 'disable');
    }, {signal});
    host.addEventListener('click', event => {
      const button = event.target.closest('button[data-marketing]');
      if (button && !button.disabled) void run(button.dataset.marketing);
    }, {signal});

    const ready = (async () => {
      try { state = model(await request('read', signal)); render(); }
      catch (failure) { if (failure.name !== 'AbortError') throw failure; }
    })();
    return {ready, destroy() { events.abort(); }};
  }

  window.TriplanNextMarketingSettings = {mount};
})();
