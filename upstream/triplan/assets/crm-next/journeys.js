/* « Parcours automatiques » (#990), a whole-page view of « Marketing › Campagnes » (campaigns-page.js mounts it): each ready-made
   journey (birthday, trip anniversary, former travellers, newsletter's welcome) with its switch, its messages (WhatsApp first, else
   email), what it sent and brought in, and who it would write to over the next 30 days. « Modifier » opens a message in
   « Campagnes », where it is written and tested. The server decides every right, says why nothing leaves and computes every number. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, set = 'solid') => '<i class="fa-'+set+' fa-'+name+'" aria-hidden="true"></i>';
  const number = value => new Intl.NumberFormat('fr-FR', {maximumFractionDigits:0}).format(Number(value) || 0);
  const plural = (count, one, many) => number(count)+' '+(Number(count) > 1 ? many : one);
  const when = value => { const date = new Date(value); return value && !Number.isNaN(date.getTime()) ? date.toLocaleString('fr-FR', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}) : ''; };
  const ICONS = {birthday:'cake-candles', trip_anniversary:'suitcase-rolling', win_back:'rotate-left', welcome:'envelope-open-text'};
  const MONTHS = [3, 6, 9, 12, 18, 24, 36];
  // A message not opened yet, by channel.
  const UNREAD = {whatsapp:'Message WhatsApp', email:'Email déjà rédigé'};
  // Always shown; the last ones only when they happened. Money needs its right.
  const FIGURES = [['sent', 'Envoyés'], ['opened', 'Ouverts ou lus'], ['clicked', 'Cliqués'], ['leads', 'Demandes'], ['bookings', 'Réservations'], ['paid', 'Payés'], ['received', 'Encaissé (MAD)'], ['unsubscribed', 'Désinscriptions']];
  const RARE = [['replied', 'Réponses'], ['simulated', 'Simulés'], ['failed', 'Échecs'], ['skipped', 'Ignorés'], ['uncertain', 'Incertains']];
  const failed = text => '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(text)+'</span></p>';

  /* options: request(operation, signal, fields), notice, confirm, open(message id). */
  function mount(host, options) {
    const events = new AbortController(), signal = events.signal, {request, notice, confirm} = options;
    let data = null, error = '', busy = '';
    // By journey: what a switch or a setting refused, and the people it concerns ('' while they are counted).
    const errors = {}, forecasts = {};

    host.innerHTML = '<div class="fill journeys"><div class="fill-head"><button type="button" class="button compact" data-campaign="back">'+icon('arrow-left')+'<span>Campagnes</span></button>'
      +'<h3 id="journeys-title" tabindex="-1">Parcours automatiques</h3></div><div class="fill-body" data-journeys-body></div><p class="sr-only" role="status" data-journeys-status></p></div>';
    const body = host.querySelector('[data-journeys-body]');
    const focus = selector => host.querySelector(selector)?.focus();

    function draw() {
      window.PrototypeControls?.release?.(body);
      if (!data) {
        body.innerHTML = error ? failed(error)+'<button type="button" class="button" data-journey-action="reload">'+icon('rotate-right')+'<span>Réessayer</span></button>'
          : '<span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span>';
        return;
      }
      const gate = !data.sending.enabled ? 'Les envois marketing sont désactivés (« Réglages marketing »).' : data.sending.paused ? 'Arrêt d’urgence : aucun envoi marketing ne part.' : '';
      body.innerHTML = '<p class="campaign-hint">Chaque message part tout seul, une seule fois, aux personnes qui acceptent le marketing : par WhatsApp, sinon par email.</p>'
        +(gate ? '<p class="campaign-note">'+icon('lock')+'<span>'+esc(gate)+'</span></p>' : '')
        +'<ul class="auto-journey-list">'+data.journeys.map(journeyHtml).join('')+'</ul>'
        +'<p class="campaign-hint">Demandes faites dans les '+number(data.window)+' jours après un clic dans le message ou une réponse sur WhatsApp. Le plafond hebdomadaire par personne s’applique.'
        +(data.other_currencies ? ' '+plural(data.other_currencies, 'encaissement', 'encaissements')+' dans une autre devise, non compté'+(data.other_currencies > 1 ? 's' : '')+'.' : '')+'</p>';
      window.PrototypeControls?.enhance?.(body);
    }

    function journeyHtml(row) {
      const ready = row.messages.some(item => !item.missing), allowed = row.enabled ? data.can_stop : data.can_turn && ready;
      const waiting = busy === row.id, id = 'journey-'+row.id;
      const started = [['sent'], ...RARE].some(([key]) => row.figures[key]);
      const figures = [...FIGURES.filter(([key]) => row.figures[key] !== null), ...RARE.filter(([key]) => row.figures[key])].map(([key, label]) => [label, number(row.figures[key])]);
      if (row.figures.cost) figures.push(['Coût WhatsApp', esc(row.figures.cost)]);
      return '<li class="auto-journey" data-journey="'+esc(row.id)+'"'+(row.enabled ? ' data-on' : '')+'><div class="auto-journey-head"><span class="auto-journey-icon">'+icon(ICONS[row.id] || 'route')+'</span>'
          +'<div><h4 id="'+id+'">'+esc(row.label)+'</h4><p class="campaign-meta">'+esc(row.when)+'</p></div>'
          +'<label class="switch-field"><span>'+(waiting ? 'Un instant…' : row.enabled ? 'En marche' : 'Coupé')+'</span><input class="crm-toggle" type="checkbox" role="switch" data-journey-switch aria-labelledby="'+id+'"'
            +(row.enabled ? ' checked' : '')+(allowed && !busy ? '' : ' disabled')+'></label></div>'
        +(row.problem ? '<div class="campaign-note">'+icon('triangle-exclamation')+'<span>'+esc(row.problem)+'</span>'
          +(row.waits && ready && data.can_turn ? '<button type="button" class="button compact" data-journey-action="again"'+(busy ? ' aria-disabled="true"' : '')+'>'+icon('play')+'<span>Remettre en marche</span></button>' : '')+'</div>' : '')
        +(errors[row.id] ? failed(errors[row.id]) : '')
        +row.messages.map(message => messageHtml(row, message)).join('')
        +(row.months === null ? '' : '<label class="field auto-journey-months">Délai après le dernier voyage<select data-journey-months'+(data.can_turn && !busy ? '' : ' disabled')+'>'
          +[...new Set([...MONTHS, row.months])].sort((a, b) => a - b).map(value => '<option value="'+value+'"'+(value === row.months ? ' selected' : '')+'>'+value+' mois</option>').join('')+'</select></label>')
        +(started ? '<dl class="auto-journey-figures">'+figures.map(([label, value]) => '<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>' : '<p class="campaign-meta">Aucun envoi pour l’instant.</p>')
        +'<div class="auto-journey-foot"><div data-journey-forecast>'+forecastHtml(row.id)+'</div>'
          +(row.enabled ? '<p class="campaign-meta">En marche depuis le '+esc(when(row.since))+(row.by ? ', par '+esc(row.by) : '')+(row.checked_at ? '. Vérifié le '+esc(when(row.checked_at)) : '')+'.</p>' : '')+'</div></li>';
    }

    // One message of a journey: what stops it, or that it is tested; while the journey is on without it, the button that adds it.
    function messageHtml(row, message) {
      const joins = row.enabled && !row.waits && !message.on && !message.missing, problem = message.missing || (row.waits ? '' : message.problem);
      const button = (action, name, label) => '<button type="button" class="button compact" data-journey-action="'+action+'" data-channel="'+esc(message.channel)+'"'+(busy ? ' aria-disabled="true"' : '')+'>'+icon(name)+'<span>'+label+'</span></button>';
      return '<div class="auto-journey-message"><div><span class="auto-journey-subject">'+(message.channel === 'email' ? icon('envelope') : icon('whatsapp', 'brands'))+' '+esc(message.subject || UNREAD[message.channel])+'</span>'
        +'<span class="campaign-meta">'+(problem ? (message.problem && !row.waits ? icon('triangle-exclamation')+' ' : '')+esc(problem) : icon('circle-check')+' '+(joins ? 'Message testé, pas encore en marche' : 'Message testé'))+'</span></div>'
        +(joins && data.can_turn ? button('again', 'play', message.problem ? 'Remettre en marche' : 'Mettre en marche') : '')
        +(data.can_prepare ? button('message', 'pen-to-square', message.id ? 'Modifier' : 'Ouvrir le message') : '')+'</div>';
    }

    function forecastHtml(id) {
      const answer = forecasts[id];
      if (answer === undefined || answer?.error) {
        return (answer?.error ? failed(answer.error) : '')+'<button type="button" class="button compact" data-journey-action="forecast">'+icon('users')+'<span>Qui est concerné ?</span></button>';
      }
      if (!answer) return '<span class="skeleton-bar"></span>';
      return '<p class="campaign-reach" tabindex="-1"><strong>'+number(answer.reached)+'</strong> '+(answer.reached > 1 ? 'personnes joignables' : 'personne joignable')+' sur '+number(answer.people)
        +(answer.past ? ' '+(answer.people > 1 ? 'inscrites' : 'inscrite')+' ces '+answer.days+' derniers jours' : ' '+(answer.people > 1 ? 'concernées' : 'concernée')+' dans les '+answer.days+' prochains jours')+'</p>'
        +(answer.reached && answer.channels.length > 1 ? '<p class="campaign-meta">'+answer.channels.map(row => esc(row.label)+' : '+number(row.count)).join(' · ')+'</p>' : '')
        +(answer.reasons.length ? '<ul class="campaign-list-reasons">'+answer.reasons.map(row => '<li><span>'+esc(row.label)+'</span><span>'+number(row.count)+'</span></li>').join('')+'</ul>' : '');
    }

    async function load() {
      try { data = await request('journeys', signal); error = ''; }
      catch (failure) { if (failure.name === 'AbortError') return; error = failure.message; data = null; }
      draw();
      if (data) host.querySelector('[data-journeys-status]').textContent = plural(data.journeys.filter(row => row.enabled).length, 'parcours en marche', 'parcours en marche')+'.';
    }

    // A switch or a setting: the page takes the server's answer, or says why it refused; $back: what keeps the focus.
    async function change(id, operation, fields, back) {
      if (busy) return;
      busy = id; delete errors[id]; draw();
      try {
        const answer = await request(operation, signal, {journey:id, ...fields});
        data = answer; delete forecasts[id];
        notice(answer.notice);
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        errors[id] = failure.message;
      }
      busy = ''; draw(); focus('[data-journey="'+id+'"] '+back);
    }

    // Held for the bounces or complaints of the marketing emails: turning it on again accepts these figures.
    async function again(id) {
      const row = data.journeys.find(item => item.id === id);
      if (row.reputation_hold && !(await confirm({signal, title:'Remettre en marche malgré ces chiffres ?', message:(row.messages.find(item => item.channel === 'email')?.problem || row.problem)+' Le calcul recommence pour tous les emails marketing.', confirmLabel:'Remettre en marche'}))) return;
      await change(id, 'journey_turn', {on:'1'}, '[data-journey-switch]');
    }

    async function message(id, channel) {
      busy = id; delete errors[id]; draw();
      try {
        const answer = await request('journey_message', signal, {journey:id, channel});
        await options.open(answer.id);
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        errors[id] = failure.message;
      }
      busy = ''; draw(); focus('[data-journey="'+id+'"] [data-journey-action="message"][data-channel="'+channel+'"]');
    }

    async function forecast(id) {
      const place = () => body.querySelector('[data-journey="'+id+'"] [data-journey-forecast]');
      forecasts[id] = null; place().innerHTML = forecastHtml(id);
      try { forecasts[id] = (await request('journey_forecast', signal, {journey:id})).forecast; }
      catch (failure) { if (failure.name === 'AbortError') return; forecasts[id] = {error:failure.message}; }
      if (!place()) return;
      place().innerHTML = forecastHtml(id);
      place().querySelector('.campaign-reach, button')?.focus();
    }

    host.addEventListener('click', event => {
      const action = event.target.closest('[data-journey-action]'), id = event.target.closest('[data-journey]')?.dataset.journey;
      if (!action || busy) return;
      const name = action.dataset.journeyAction;
      if (name === 'reload') { error = ''; draw(); void load(); }
      else if (name === 'again') void again(id);
      else if (name === 'message') void message(id, action.dataset.channel);
      else if (name === 'forecast') void forecast(id);
    }, {signal});
    host.addEventListener('change', event => {
      const id = event.target.closest('[data-journey]')?.dataset.journey;
      if (event.target.matches('[data-journey-switch]')) void change(id, 'journey_turn', {on:event.target.checked ? '1' : '0'}, '[data-journey-switch]');
      else if (event.target.matches('[data-journey-months]')) void change(id, 'journey_months', {months:event.target.value}, '.auto-journey-months .dropdown-toggle, [data-journey-months]');
    }, {signal});

    draw();
    const ready = load();
    return {ready, destroy() { events.abort(); window.PrototypeControls?.release?.(host); }};
  }
  window.TriplanNextJourneys = {mount};
})();
