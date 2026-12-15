/* « Simulateur de tracking » (#667): the classic /CRM/tracking-simulator page. The map of the tracking chain (source and
   UTM → attribution cookies → visit beacon → GA4 → lead attribution → Meta and TikTok Conversions API → ad spend → cost
   per lead): each node's description, as on the classic page, with its live status and detail from the classic
   tracking_diagnostics action (read once at mount and again after a simulation, never polled). The simulation calls
   the classic tracking_simulate action (TrackingDiagnostics::simulate) with utm_source and utm_campaign, after a
   confirmation naming what it sends, and lists the result steps; each step also marks its node of the map with a
   « Test » state, the classic STEP_TO_NODE order. Both actions are the classic ones, unchanged, with the shell's
   triplan_nonce; they check the administrator again. */
(() => {
  'use strict';
  const NODES = [
    ['source', 'Source & UTM', 'fa-solid fa-bullseye', 'Arrivée via utm_source / campaign / medium (+ utm_src) et les identifiants de clic fbclid, gclid, ttclid.'],
    ['cookies', 'Cookies d’attribution', 'fa-solid fa-cookie-bite', 'attribution.js et la capture serveur stockent ces paramètres (dernier contact 30 j, premier contact 90 j).'],
    ['visit', 'Visite (beacon)', 'fa-solid fa-eye', 'Le beacon envoie chaque vue vers wp_triplan_visits (visiteurs uniques par jour et vues par source).'],
    ['ga4', 'Google Analytics (GA4)', 'fa-brands fa-google', 'La balise Google mesure les pages publiques avec l’ID de mesure configuré dans les clés API.'],
    ['lead', 'Lead + attribution', 'fa-solid fa-user-plus', 'À la création du lead, les cookies sont enregistrés : lead_utm_source / _campaign / _medium / _content / _term / _fbclid / _gclid.'],
    ['capi_meta', 'CAPI Meta', 'fa-brands fa-meta', 'Événements serveur Lead et Purchase vers Meta (données personnelles hachées SHA-256, event_id de déduplication).'],
    ['capi_tiktok', 'CAPI TikTok', 'fa-brands fa-tiktok', 'Événements serveur Lead et Purchase vers l’API Events de TikTok.'],
    ['spend', 'Dépense pub (Meta API)', 'fa-solid fa-sack-dollar', 'L’API Meta Marketing synchronise la dépense par campagne et par jour dans wp_triplan_ad_spend.'],
    ['cpl', 'Coût par lead', 'fa-solid fa-coins', 'CPL = dépense / leads (global, par plateforme, par campagne via lead_utm_campaign).'],
  ];
  // The classic page's STEP_TO_NODE: the n-th step of TrackingDiagnostics::simulate() lights this node.
  const STEP_TO_NODE = ['source', 'cookies', 'visit', 'lead', 'capi_meta', 'capi_meta', 'capi_tiktok', 'cpl'];
  const STATES = {
    active: ['is-ok', 'circle-check', 'Actif'], ok: ['is-ok', 'circle-check', 'OK'], warning: ['is-warning', 'triangle-exclamation', 'À vérifier'],
    idle: ['is-idle', 'circle-minus', 'En attente'], error: ['is-error', 'circle-xmark', 'Échec'],
  };
  const WORST = ['error', 'warning', 'idle', 'ok', 'active'];
  const SUMMARY = [['ok', 'OK', 'OK'], ['warning', 'à vérifier', 'à vérifier'], ['idle', 'en attente', 'en attente'], ['error', 'échec', 'échecs']];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const state = (status, prefix = '') => {
    const [tone, symbol, label] = STATES[status] || ['is-idle', 'circle-question', 'Inconnu'];
    return '<span class="ts-state '+tone+'">'+icon(symbol)+'<span>'+esc(prefix+label)+'</span></span>';
  };
  const pending = '<span class="ts-state is-idle">'+icon('hourglass-half')+'<span>Lecture…</span></span>';
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès réservé aux administrateurs.', failed:'Lecture du suivi impossible.',
    uncertain:'Résultat inconnu : un Lead de test a peut-être été envoyé à TikTok. Vérifiez les « Événements de test » de TikTok avant de relancer.'};
  const failure = (error, fallback) => error.status === 403 ? messages.denied : error.name === 'AbortError' ? 'Délai dépassé. '+fallback : (error.message || fallback);

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let dead = false, reading = null, running = null, denied = false;

    host.innerHTML = '<div class="al-page ts-page"><header class="al-head"><p class="al-eyebrow">'+icon('diagram-project')+'Paramètres développeur</p><h1>Simulateur de tracking</h1>'
      +'<p>Carte du suivi des visites et des sources, et test de bout en bout du tracking et du coût par lead.</p></header>'
      +'<section class="card al-card" aria-labelledby="ts-map-title"><div class="al-card-head"><h2 id="ts-map-title">Chaîne de suivi</h2>'
      +'<p>État en direct de chaque étape, de l’arrivée du visiteur au coût par lead.</p></div>'
      +'<div class="ts-alert" data-ts-map-error role="alert" hidden><p data-ts-map-message></p><button type="button" class="button" data-ts-retry>'+icon('rotate-right')+'<span>Réessayer</span></button></div>'
      +'<ol class="ts-map" data-ts-map aria-busy="true">'+NODES.map(([key, label, symbol, desc]) => '<li class="ts-node" data-node="'+key+'">'
        +'<div class="ts-node-top"><span class="ts-node-icon"><i class="'+symbol+'" aria-hidden="true"></i></span><span data-ts-state>'+pending+'</span></div>'
        +'<h3>'+esc(label)+'</h3><p class="ts-node-desc">'+esc(desc)+'</p><p class="ts-node-detail" data-ts-detail></p><p class="ts-node-test" data-ts-test hidden></p></li>').join('')+'</ol></section>'
      +'<section class="card al-card" aria-labelledby="ts-sim-title"><div class="al-card-head"><h2 id="ts-sim-title">Simulation</h2>'
      +'<p>Écrit puis efface une visite de test, vérifie le pixel et le jeton Meta sans rien envoyer à Meta, puis recalcule le coût par lead. '
      +'TikTok reçoit un Lead de test seulement si un code d’événement de test TikTok est enregistré'
      +(options.keysUrl ? ' dans les <a href="'+esc(options.keysUrl.replace(/([?&]tab=)meta\b/, '$1tiktok'))+'">clés API TikTok</a>' : ' dans les clés API')+'.</p></div>'
      +'<form class="al-form" data-ts-form novalidate><div class="al-grid">'
      +'<label class="field">Source (utm_source)<input name="utm_source" autocomplete="off" spellcheck="false" placeholder="ex : meta_leadgen"><span class="field-hint">Vide : « simulation ».</span></label>'
      +'<label class="field">Campagne (utm_campaign)<input name="utm_campaign" autocomplete="off" spellcheck="false" placeholder="ex : rafting_2026"></label></div>'
      +'<div class="al-actions"><button type="submit" class="button primary" data-ts-run>'+icon('play')+'<span>Lancer la simulation</span></button></div></form>'
      +'<div class="ts-results" data-ts-results hidden><h3>Résultat de la simulation</h3><p class="ts-results-status" data-ts-status role="status" aria-live="polite"></p>'
      +'<ol class="ts-steps" data-ts-steps></ol></div></section></div>';

    // While a simulation runs the fields are read-only and the button stays focusable (aria-disabled), so focus is kept.
    function controls() {
      const run = q('[data-ts-run]');
      q('[data-ts-form]').querySelectorAll('input').forEach(input => { input.disabled = denied; input.readOnly = !!running; });
      run.disabled = denied;
      run.setAttribute('aria-disabled', String(!!running));
      run.setAttribute('aria-busy', String(!!running));
      q('[data-ts-retry]').disabled = !!reading;
    }

    function setNode(key, status, detail) {
      const node = q('[data-node="'+key+'"]');
      if (!node) return;
      node.dataset.status = status || '';
      node.querySelector('[data-ts-state]').innerHTML = state(status);
      node.querySelector('[data-ts-detail]').textContent = detail ?? '';
    }

    function mapError(text) {
      const box = q('[data-ts-map-error]');
      box.hidden = !text; q('[data-ts-map-message]').textContent = text || '';
      q('[data-ts-retry]').hidden = denied;
    }

    async function diagnostics() {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      q('[data-ts-map]').setAttribute('aria-busy', 'true'); controls();
      try {
        const data = await transport().read('tracking_diagnostics', {}, request.signal, 'POST', {object:true, messages, timeout:30000});
        if (dead || reading !== request) return;
        if (!Array.isArray(data.nodes)) throw new Error('Réponse du serveur incomplète.');
        data.nodes.forEach(node => { if (node && typeof node === 'object') setNode(String(node.key || ''), String(node.status || ''), node.detail == null ? '' : String(node.detail)); });
        mapError('');
      } catch (error) {
        if (dead || reading !== request) return;
        denied = error.status === 403;
        mapError(failure(error, messages.failed));
        if (!q('.ts-node[data-status]')) NODES.forEach(([key]) => { q('[data-node="'+key+'"] [data-ts-state]').innerHTML = state(''); });
      } finally {
        if (!dead && reading === request) { reading = null; q('[data-ts-map]').setAttribute('aria-busy', 'false'); controls(); }
      }
    }

    function results(steps) {
      q('[data-ts-steps]').innerHTML = steps.map(step => '<li class="ts-step" data-status="'+esc(step.status)+'">'+state(String(step.status || ''))
        +'<span class="ts-step-label">'+esc(step.label)+'</span><span class="ts-step-detail">'+esc(step.detail)+'</span></li>').join('');
      const byNode = {};
      steps.forEach((step, index) => { const key = STEP_TO_NODE[index]; if (key) (byNode[key] ||= []).push(String(step.status || '')); });
      NODES.forEach(([key]) => {
        const test = q('[data-node="'+key+'"] [data-ts-test]'), found = byNode[key];
        test.hidden = !found;
        test.innerHTML = found ? state(WORST.find(status => found.includes(status)) || found[0], 'Test : ') : '';
      });
      const parts = SUMMARY.concat([['', 'inconnue', 'inconnues']]).map(([status, one, many]) => {
        const total = steps.filter(step => status ? step.status === status : !SUMMARY.some(([known]) => known === step.status)).length;
        return total ? total+' '+(total > 1 ? many : one) : '';
      }).filter(Boolean);
      return 'Simulation terminée : '+steps.length+' étape'+(steps.length > 1 ? 's' : '')+(parts.length ? ' · '+parts.join(' · ') : '')+'.';
    }

    async function simulate() {
      if (running || denied || dead) return;
      const form = q('[data-ts-form]'), source = form.elements.utm_source.value.trim(), campaign = form.elements.utm_campaign.value.trim();
      const accepted = await confirm({title:'Lancer la simulation ?', confirmLabel:'Lancer la simulation',
        message:'Meta : aucun envoi · TikTok : un Lead de test, seulement avec son code d’événement de test. Un envoi ne peut pas être annulé.',
        details:[{label:'utm_source', value:source || 'simulation'}, {label:'utm_campaign', value:campaign || '—'}]});
      if (!accepted || dead || running) return;
      const request = running = new AbortController();
      const box = q('[data-ts-results]'), status = q('[data-ts-status]');
      box.hidden = false; box.setAttribute('aria-busy', 'true'); q('[data-ts-steps]').innerHTML = '';
      status.classList.remove('is-error'); status.textContent = 'Simulation en cours…';
      controls();
      try {
        const data = await transport().read('tracking_simulate', {utm_source:source, utm_campaign:campaign}, request.signal, 'POST',
          {object:true, write:true, timeout:90000, messages:{...messages, failed:'Échec de la simulation.'}});
        if (dead) return;
        if (!Array.isArray(data.steps)) throw Object.assign(new Error(messages.uncertain), {uncertain:true});
        status.textContent = results(data.steps.filter(step => step && typeof step === 'object'));
        void diagnostics();
      } catch (error) {
        if (dead) return;
        status.classList.add('is-error');
        status.textContent = error.uncertain || error.name === 'AbortError' ? messages.uncertain : failure(error, 'Échec de la simulation.');
        if (error.status === 403) { denied = true; mapError(messages.denied); }
      } finally {
        if (!dead) { running = null; box.setAttribute('aria-busy', 'false'); controls(); }
      }
    }

    on('submit', event => { if (event.target.matches('[data-ts-form]')) { event.preventDefault(); void simulate(); } });
    on('click', event => { if (event.target.closest('[data-ts-retry]') && !reading) void diagnostics(); });

    const ready = diagnostics();
    return {ready, busy:() => !!(reading || running), destroy() { dead = true; events.abort(); reading?.abort(); running?.abort(); }};
  }

  window.TriplanNextTrackingSimulator = {mount};
})();
