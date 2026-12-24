/* « Départs à remplir » (#988), a whole-page view of « Marketing › Campagnes » (campaigns-page.js mounts it): the departures on
   sale under their paid fill threshold, soonest first, each with the campaigns prepared for it and the places they filled;
   « Préparer une campagne » opens a short form under the departure and makes a draft, which « Campagnes » then opens to be
   read, tested and launched: nothing is sent from here. The thresholds are changed on the same page by who manages the
   marketing settings. The server computes every rate, count and right. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const number = value => new Intl.NumberFormat('fr-FR', {maximumFractionDigits:1}).format(Number(value) || 0);
  const plural = (count, one, many) => number(count)+' '+(Number(count) > 1 ? many : one);
  const day = value => { const date = new Date(value+'T00:00:00Z'); return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('fr-FR', {weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}); };
  const channelIcon = channel => channel === 'email' ? icon('envelope') : icon('whatsapp', 'brands');
  const REACH_DELAY = 300;
  const skeleton = count => '<span class="skeleton-bar"></span>'.repeat(count);
  const failed = (text, retry) => '<p class="campaign-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(text)+'</span></p>'
    +(retry ? '<button type="button" class="button" data-fill="'+retry+'">'+icon('rotate-right')+'<span>Réessayer</span></button>' : '');
  // « moins de 40 % à 7 jours », the furthest step first, as time goes.
  const sentence = steps => [...steps].reverse().map(step => 'moins de '+step.rate+' % à '+plural(step.days, 'jour', 'jours')).join(', ');

  /* options: request(operation, signal, fields), notice, open(campaign id), prepared(server's answer), counted(departures under their threshold). */
  function mount(host, options) {
    const events = new AbortController(), signal = events.signal;
    const {request, notice} = options;
    let data = null, error = '', busy = '';
    // The departure whose form is open: its id, the server's choices, the person's, who it reaches.
    let form = null, timer = 0, turn = 0;
    // The thresholds being changed: rows of text, as typed.
    let settings = null, settingsError = '';

    host.innerHTML = '<div class="fill"><div class="fill-head"><button type="button" class="button compact" data-campaign="back">'+icon('arrow-left')+'<span>Campagnes</span></button>'
      +'<h3 id="fill-title" tabindex="-1">Départs à remplir <span class="count" data-fill-count hidden></span></h3><span data-fill-tools></span></div>'
      +'<div data-fill-settings></div><div class="fill-body" data-fill-body aria-busy="true">'+skeleton(3)+'</div><p class="sr-only" role="status" data-fill-status></p></div>';
    const body = host.querySelector('[data-fill-body]'), tools = host.querySelector('[data-fill-tools]'), panel = host.querySelector('[data-fill-settings]');
    const focus = selector => host.querySelector(selector)?.focus();

    function take(answer) {
      data = answer; error = '';
      options.counted?.(data.count);
    }

    function draw() {
      window.PrototypeControls?.release?.(body);
      body.removeAttribute('aria-busy');
      const count = host.querySelector('[data-fill-count]');
      count.hidden = !data; count.textContent = data ? String(data.count) : '';
      tools.innerHTML = data?.can_manage ? '<button type="button" class="button compact" data-fill="settings" aria-expanded="'+!!settings+'">'+icon('sliders')+'<span>Seuils</span></button>' : '';
      if (!data) { body.innerHTML = error ? failed(error, 'reload') : skeleton(3); return; }
      const own = data.thresholds.destinations;
      body.innerHTML = '<p class="campaign-hint">Listés s’ils ont '+esc(sentence(data.thresholds.steps))+' avant le départ, en places payées.'
        +(own.length ? ' Seuils particuliers : '+esc(own.map(row => row.name).join(', '))+'.' : '')+'</p>'
        +(data.departures.length ? '<ul class="fill-list">'+data.departures.map(rowHtml).join('')+'</ul>'
          : '<p class="campaign-empty">Aucun départ sous son seuil.</p>');
      if (form) window.PrototypeControls?.enhance?.(body);
    }

    function rowHtml(row) {
      const open = form?.id === row.id, width = Math.min(100, Math.max(0, row.rate));
      return '<li class="fill-item"'+(row.at_risk ? ' data-risk' : '')+'><div class="fill-row">'
        +'<div class="fill-name"><a href="'+esc(row.url)+'">'+esc(row.name)+'</a><span>'+esc(day(row.date))+'</span></div>'
        +'<strong class="fill-days"><span aria-hidden="true">J-'+number(row.days)+'</span><span class="sr-only">Dans '+plural(row.days, 'jour', 'jours')+'</span></strong>'
        +'<div class="fill-rate"><span><strong>'+number(row.rate)+' %</strong> · '+number(row.occupied)+' sur '+plural(row.objective, 'place payée', 'places payées')+'</span>'
          +'<span class="fill-bar" aria-hidden="true"><span style="width:'+width+'%"></span>'+(row.step ? '<i style="left:'+row.step.rate+'%"></i>' : '')+'</span>'
          +'<small>'+(row.at_risk ? 'Seuil : '+row.step.rate+' %' : icon('circle-check')+' Au-dessus du seuil')+'</small></div>'
        +'<div class="fill-campaigns">'+row.campaigns.map(item => '<button type="button" data-fill-open="'+item.id+'" title="'+esc(item.name)+'">'+channelIcon(item.channel)+'<span class="sr-only">'
          +(item.channel === 'email' ? 'Email' : 'WhatsApp')+'</span><span>'+esc(item.status_label)+(item.seats === null ? '' : ' · '+plural(item.seats, 'place remplie', 'places remplies'))+'</span></button>').join('')+'</div>'
        +(data.can_prepare ? '<button type="button" class="button compact fill-prepare" data-fill="prepare" data-id="'+row.id+'" aria-expanded="'+open+'">'+icon('bullhorn')+'<span>Préparer une campagne</span></button>' : '')
        +'</div>'+(open ? '<div class="fill-form" data-fill-form>'+formHtml(row)+'</div>' : '')+'</li>';
    }

    function formHtml(row) {
      if (form.error && !form.choices) return failed(form.error, 'choices');
      if (!form.choices) return skeleton(2);
      const {near, channels, promos} = form.choices, email = form.channel === 'email';
      const draft = row.campaigns.find(item => item.channel === form.channel && item.status === 'draft');
      return '<form data-fill-prepare novalidate><fieldset class="campaign-group"><legend>Canal</legend><div class="campaign-when campaign-channel">'
          +['email', 'whatsapp'].map(channel => '<label><input type="radio" name="fill-channel" value="'+channel+'"'+(form.channel === channel ? ' checked' : '')+(channels[channel] ? ' disabled' : '')+'> '
            +channelIcon(channel)+' '+(channel === 'email' ? 'Email' : 'WhatsApp')+'</label>').join('')+'</div>'
          +Object.values(channels).filter(Boolean).map(reason => '<p class="campaign-hint">'+esc(reason)+'</p>').join('')
          +(draft ? '<p class="campaign-hint">Un brouillon existe déjà sur ce canal. <button type="button" class="fill-link" data-fill-open="'+draft.id+'">L’ouvrir</button></p>' : '')+'</fieldset>'
        +'<div class="fill-fields">'+(near.length ? '<label class="field">Destinations proches<select multiple data-fill-near data-placeholder="Aucune">'
            +near.map(item => '<option value="'+item.value+'"'+(form.near.includes(item.value) ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>' : '')
          +(email && promos.length ? '<label class="field">Code promo<select data-fill-promo data-placeholder="Aucun"><option value="">Aucun</option>'
            +promos.map(item => '<option value="'+item.id+'"'+(form.promo === item.id ? ' selected' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>' : '')+'</div>'
        +'<div data-fill-reach>'+reachHtml()+'</div>'
        +'<p class="campaign-hint">Les personnes intéressées par '+esc(row.name)+' (favori, demande, liste d’attente)'+(near.length ? ' et les anciens voyageurs des destinations proches' : '')
          +', sauf celles qui y sont déjà allées ou l’ont réservée. Rien ne part : le brouillon s’ouvre dans « Campagnes ».</p>'
        +'<div data-fill-error>'+(form.error ? failed(form.error) : '')+'</div>'
        +'<div class="campaign-buttons"><button type="button" class="button" data-fill="cancel">Annuler</button>'
          +'<button type="submit" class="button primary"'+(busy ? ' aria-disabled="true"' : '')+'>'+icon('pen-to-square')+'<span>'+(busy === 'prepare' ? 'Préparation…' : 'Préparer le brouillon')+'</span></button></div></form>';
    }

    function reachHtml() {
      const reach = form.reach;
      return '<p class="fill-reach'+(form.counting ? ' is-stale' : '')+'"><strong>'+number(reach[form.channel])+'</strong> '+(reach[form.channel] > 1 ? 'personnes joignables' : 'personne joignable')
        +(form.channel === 'email' ? ' par email' : ' sur WhatsApp')+' sur '+plural(reach.contacts, 'contact', 'contacts')+'</p>';
    }

    const drawReach = () => { const place = body.querySelector('[data-fill-reach]'); if (place && form?.choices) place.innerHTML = reachHtml(); };

    async function load() {
      try { take(await request('fill', signal)); }
      catch (failure) { if (failure.name === 'AbortError') return; error = failure.message; data = null; }
      draw();
      if (data) host.querySelector('[data-fill-status]').textContent = plural(data.count, 'départ à remplir', 'départs à remplir')+'.';
    }

    async function choose(id) {
      const mine = form = {id, choices:null, channel:'email', near:[], promo:0, reach:null, counting:false, error:''};
      draw(); focus('[data-fill="prepare"][data-id="'+id+'"]');
      try {
        const choices = await request('fill_choices', signal, {id:String(id)});
        if (form !== mine) return;
        Object.assign(form, {choices, near:choices.near.map(item => item.value), reach:choices.reach, channel:choices.channels.email ? 'whatsapp' : 'email'});
      } catch (failure) {
        if (failure.name === 'AbortError' || form !== mine) return;
        form.error = failure.message;
      }
      draw(); focus('[data-fill-form] input:checked, [data-fill-form] button');
    }

    // Who is reached with these nearby destinations: only the last answer counts.
    function count() {
      const mine = ++turn, id = form.id;
      form.counting = true; drawReach();
      clearTimeout(timer);
      timer = setTimeout(async () => {
        let reach = null, message = '';
        try { ({reach} = await request('fill_reach', signal, {id:String(id), near:JSON.stringify(form.near)})); }
        catch (failure) { if (failure.name === 'AbortError') return; message = failure.message; }
        if (mine !== turn || form?.id !== id) return;
        form.counting = false; form.error = message;
        if (reach) form.reach = reach;
        drawReach();
        body.querySelector('[data-fill-error]').innerHTML = message ? failed(message) : '';
      }, REACH_DELAY);
    }

    async function prepare() {
      if (busy || !form?.choices) return;
      busy = 'prepare'; form.error = ''; draw(); focus('[data-fill-prepare] [type="submit"]');
      try {
        const answer = await request('fill_prepare', signal, {id:String(form.id), channel:form.channel, near:JSON.stringify(form.near), promo:form.channel === 'email' && form.promo ? String(form.promo) : ''});
        busy = '';
        notice('Brouillon prêt : relisez-le et testez-le avant de le lancer.');
        options.prepared(answer);
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        form.error = failure.message;
      }
      busy = ''; draw(); focus('[data-fill-prepare] [type="submit"]');
    }

    // The thresholds: three steps for every departure, then one series per destination that has its own.
    const typed = steps => Array.from({length:data.thresholds.steps_max}, (_, index) => ({days:String([...steps].reverse()[index]?.days ?? ''), rate:String([...steps].reverse()[index]?.rate ?? '')}));
    function drawSettings() {
      window.PrototypeControls?.release?.(panel);
      tools.querySelector('[data-fill="settings"]')?.setAttribute('aria-expanded', String(!!settings));
      if (!settings) { panel.innerHTML = ''; return; }
      const stepsHtml = (steps, group) => '<div class="fill-steps">'+steps.map((step, index) => '<div class="fill-step"><span aria-hidden="true">Moins de</span><input type="number" inputmode="numeric" min="1" max="100" data-fill-step="'+group+':'+index+':rate" value="'+esc(step.rate)+'" aria-label="Seuil '+(index + 1)+' : remplissage en %">'
        +'<span>% à</span><input type="number" inputmode="numeric" min="1" max="'+data.thresholds.days_max+'" data-fill-step="'+group+':'+index+':days" value="'+esc(step.days)+'" aria-label="Seuil '+(index + 1)+' : jours avant le départ"><span>jours</span></div>').join('')+'</div>';
      panel.innerHTML = '<form class="fill-settings" data-fill-thresholds novalidate><fieldset class="campaign-group"><legend>Tous les départs</legend>'+stepsHtml(settings.steps, 'all')+'</fieldset>'
        +settings.destinations.map((row, index) => '<fieldset class="campaign-group"><legend class="sr-only">Seuils d’une destination</legend><div class="fill-destination"><label class="field">Destination<select data-fill-destination="'+index+'" data-placeholder="Choisir"><option value="">Choisir</option>'
          +data.thresholds.choices.map(item => '<option value="'+item.value+'"'+(item.value === row.id ? ' selected' : '')+(settings.destinations.some(other => other !== row && other.id === item.value) ? ' disabled' : '')+'>'+esc(item.label)+'</option>').join('')+'</select></label>'
          +'<button type="button" class="icon-button" data-fill="remove" data-index="'+index+'" aria-label="Retirer les seuils de cette destination" title="Retirer">'+icon('trash')+'</button></div>'+stepsHtml(row.steps, String(index))+'</fieldset>').join('')
        +'<p class="campaign-hint">Un voyage long se vend plus tôt : donnez-lui ses propres seuils. Un seuil laissé vide ne compte pas.</p>'
        +(settingsError ? failed(settingsError) : '')
        +'<div class="campaign-buttons"><button type="button" class="button compact" data-fill="add">'+icon('plus')+'<span>Seuils d’une destination</span></button><span class="campaign-buttons-end">'
          +'<button type="button" class="button" data-fill="settings">Annuler</button><button type="submit" class="button primary"'+(busy ? ' aria-disabled="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(busy === 'settings' ? 'Enregistrement…' : 'Enregistrer')+'</span></button></span></div></form>';
      window.PrototypeControls?.enhance?.(panel);
    }

    async function saveSettings() {
      if (busy) return;
      busy = 'settings'; settingsError = ''; drawSettings();
      try {
        take(await request('fill_thresholds', signal, {steps:JSON.stringify(settings.steps), destinations:JSON.stringify(settings.destinations)}));
        busy = ''; settings = null; form = null;
        notice('Seuils enregistrés.');
        drawSettings(); draw(); focus('[data-fill="settings"]');
        return;
      } catch (failure) {
        if (failure.name === 'AbortError') return;
        settingsError = failure.message;
      }
      busy = ''; drawSettings(); focus('[data-fill-thresholds] [type="submit"]');
    }

    host.addEventListener('click', event => {
      const opened = event.target.closest('[data-fill-open]'), action = event.target.closest('[data-fill]');
      if (opened) { if (!busy) options.open(Number(opened.dataset.fillOpen)); return; }
      if (!action || busy) return;
      const name = action.dataset.fill, id = Number(action.dataset.id);
      if (name === 'reload') { error = ''; body.setAttribute('aria-busy', 'true'); draw(); void load(); }
      else if (name === 'prepare') { if (form?.id === id) { form = null; draw(); focus('[data-fill="prepare"][data-id="'+id+'"]'); } else void choose(id); }
      else if (name === 'choices') void choose(form.id);
      else if (name === 'cancel') { const last = form.id; form = null; draw(); focus('[data-fill="prepare"][data-id="'+last+'"]'); }
      else if (name === 'settings') {
        settings = settings ? null : {steps:typed(data.thresholds.steps), destinations:data.thresholds.destinations.map(row => ({id:row.id, steps:typed(row.steps)}))};
        settingsError = ''; drawSettings();
        focus(settings ? '[data-fill-step]' : '[data-fill="settings"]');
      } else if (name === 'add') { settings.destinations.push({id:0, steps:typed([])}); drawSettings(); [...panel.querySelectorAll('[data-fill="remove"]')].pop()?.focus(); }
      else if (name === 'remove') { settings.destinations.splice(Number(action.dataset.index), 1); drawSettings(); focus('[data-fill="add"]'); }
    }, {signal});
    host.addEventListener('submit', event => {
      if (event.target.closest('[data-fill-prepare]')) { event.preventDefault(); void prepare(); }
      if (event.target.closest('[data-fill-thresholds]')) { event.preventDefault(); void saveSettings(); }
    }, {signal});
    host.addEventListener('input', event => {
      const step = event.target.dataset.fillStep;
      if (!step) return;
      const [group, index, key] = step.split(':');
      (group === 'all' ? settings.steps : settings.destinations[Number(group)].steps)[Number(index)][key] = event.target.value.trim();
    }, {signal});
    host.addEventListener('change', event => {
      const target = event.target;
      if (target.matches('input[name="fill-channel"]')) { form.channel = target.value; draw(); focus('input[name="fill-channel"]:checked'); }
      else if (target.matches('[data-fill-near]')) { form.near = [...target.selectedOptions].map(option => Number(option.value)); count(); }
      else if (target.matches('[data-fill-promo]')) form.promo = Number(target.value) || 0;
      else if (target.matches('[data-fill-destination]')) settings.destinations[Number(target.dataset.fillDestination)].id = Number(target.value) || 0;
    }, {signal});

    const ready = load();
    return {ready, destroy() { clearTimeout(timer); events.abort(); window.PrototypeControls?.release?.(host); }};
  }
  window.TriplanNextFillDepartures = {mount};
})();
