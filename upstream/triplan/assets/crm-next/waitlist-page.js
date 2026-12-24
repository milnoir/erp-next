/* « Listes d’attente » (#704, #844, #989): the « Me prévenir » registrations by date, their follow-up by the team, and the
   automatic alerts: their switch and template (marketing managers), what each person was told, when, and the booking it led to.
   All over triplan_waitlist; the server words every state and decides each right. */
(() => {
  'use strict';
  const ACTION = 'triplan_waitlist';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = (name, family = 'solid') => '<i class="fa-'+family+' fa-'+name+'" aria-hidden="true"></i>';
  const plural = (n, one, many = one+'s') => (Number(n) || 0).toLocaleString('fr-FR')+' '+(Number(n) > 1 ? many : one);
  const TONES = {good:'circle-check', bad:'circle-exclamation', wait:'clock', off:'circle-minus'};

  async function call(fields, signal) {
    const config = window.TriplanNextConfig || {}, url = new URL(config.ajaxUrl || '', location.href);
    if (!config.ajaxUrl || !config.nonce || url.origin !== location.origin) throw Error('Session indisponible. Reconnectez-vous.');
    let response, result;
    try {
      response = await fetch(url.href, {method:'POST', credentials:'same-origin', cache:'no-store', signal, body:new URLSearchParams({...fields, action:ACTION, nonce:config.nonce})});
      result = await response.json();
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      throw Error('Listes d’attente indisponibles. Réessayez.');
    }
    if (!response.ok || result?.success !== true || !result.data || typeof result.data !== 'object') throw Error(result?.data?.message || 'Listes d’attente indisponibles. Réessayez.');
    return result.data;
  }

  function mount(host, options = {}) {
    const request = options.request || call, notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const base = options.baseUrl ?? window.TriplanNextConfig?.baseUrl ?? '';
    const events = new AbortController(), signal = events.signal;
    let data = null, view = 'waiting', destination = 0, busy = '', error = '', removed = 0, releaseSegments = null;

    host.innerHTML = '<div class="waitlist-page"><div class="waitlist" aria-busy="true">'
      +'<div class="card waitlist-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>'
      +[0, 1].map(() => '<div class="card waitlist-card is-loading"><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>').join('')+'</div></div>';
    const page = host.querySelector('.waitlist');

    // ── The automatic alert ─────────────────────────────────────────────────────────────────────────────────────
    function preview(alerts) {
      const chosen = (alerts.templates || []).find(template => template.id === alerts.template);
      const others = alerts.others || [];
      return (chosen ? '<details class="waitlist-details"><summary>Aperçu du message</summary><p class="waitlist-preview">'+esc(chosen.preview)+'</p></details>' : '')
        +(others.length ? '<details class="waitlist-details"><summary>Modèles non compatibles ('+others.length+')</summary><ul>'
          +others.map(template => '<li><strong>'+esc(template.name)+'</strong> : '+esc(template.reason)+'</li>').join('')+'</ul></details>' : '');
    }

    function picker(alerts) {
      const templates = alerts.templates || [], known = templates.some(template => template.id === alerts.template);
      if (!templates.length) return '<p class="waitlist-note">'+icon('circle-info')+'<span>Aucun modèle WhatsApp approuvé ne convient. Il faut trois variables (prénom, voyage, date), un bouton lien vers le site et « Arrêter les promotions ». '
        +'<a href="'+esc(base+'whatsapp-templates')+'">Modèles WhatsApp</a></span></p>';
      return '<label class="field waitlist-template"><span>Modèle WhatsApp</span><select data-waitlist="template" aria-label="Modèle WhatsApp"'+(busy ? ' disabled' : '')+'>'
        +(known ? '' : '<option value="" selected>Choisir un modèle</option>')
        +templates.map(template => '<option value="'+esc(template.id)+'"'+(template.id === alerts.template ? ' selected' : '')+'>'+esc(template.name+' ('+template.language+')')+'</option>').join('')+'</select></label>';
    }

    function alertCard() {
      const alerts = data.alerts, trace = [];
      if (alerts.enabled) trace.push('Activée le '+alerts.since+(alerts.by ? ' · '+alerts.by : ''));
      if (alerts.checked) trace.push('Dernière vérification : '+alerts.checked);
      return '<section class="card waitlist-card waitlist-alert" aria-labelledby="waitlist-alert-title"><div class="waitlist-alert-head"><div class="waitlist-alert-text">'
        +'<h3 id="waitlist-alert-title">Alerte automatique</h3>'
        +'<p>Quand une place se libère ou qu’une date ouvre, toutes les personnes en attente sont prévenues par WhatsApp, et par email si elles l’ont donné. La place n’est retenue pour personne.</p>'
        +(trace.length ? '<p class="waitlist-meta">'+esc(trace.join(' · '))+'</p>' : '')
        +(alerts.can_manage ? '' : '<p class="waitlist-meta">Réservé aux personnes qui gèrent les réglages marketing.</p>')+'</div>'
        +'<label class="switch-field waitlist-switch"><span>'+(busy === 'configure' ? 'Enregistrement…' : alerts.enabled ? 'Activée' : 'Désactivée')+'</span>'
        +'<input class="crm-toggle" type="checkbox" role="switch" data-waitlist="switch" aria-labelledby="waitlist-alert-title"'+(alerts.enabled ? ' checked' : '')
        +(busy || !alerts.can_manage || (!alerts.enabled && !(alerts.templates || []).some(template => template.id === alerts.template)) ? ' disabled' : '')+'></label></div>'
        +(alerts.problem ? '<p class="waitlist-note is-warning" role="status">'+icon('triangle-exclamation')+'<span>Rien ne part pour le moment : '+esc(alerts.problem)+'</span></p>' : '')
        +(alerts.can_manage ? picker(alerts)+preview(alerts) : '')+'</section>';
    }

    // ── The registrations ───────────────────────────────────────────────────────────────────────────────────────
    const reach = row => '<a href="'+esc('https://wa.me/'+String(row.phone).replace(/\D/g, ''))+'" target="_blank" rel="noopener">'+icon('whatsapp', 'brands')+esc(row.phone)+'</a>'
      +(row.email ? '<a href="'+esc('mailto:'+row.email)+'">'+icon('envelope', 'regular')+esc(row.email)+'</a>' : '');
    const channel = (name, state) => !state ? '' : '<span class="waitlist-tone" data-tone="'+esc(state.tone)+'">'+icon(TONES[state.tone] || TONES.wait)+'<span>'+name+' : '+esc(state.label)+'</span></span>'
      +(state.reason ? '<small class="waitlist-reason">'+esc(state.reason)+'</small>' : '');
    const result = value => value ? '<a class="waitlist-tone" data-tone="'+(value.seated ? 'good' : 'wait')+'" href="'+esc(base+'leads?lead_id='+value.lead_id)+'">'+icon(value.seated ? 'circle-check' : 'clock')+'<span>'+esc(value.label)+'</span></a>' : '';
    const channels = alert => channel('WhatsApp', alert.whatsapp)+channel('Email', alert.email);

    function registration(row) {
      const button = (change, label, aria, kind = '') => '<button type="button" class="button'+kind+'" data-waitlist-change="'+change+'" data-id="'+row.id+'" aria-label="'+esc(aria+' : '+row.name)+'"'+(busy ? ' disabled' : '')+'>'+label+'</button>';
      return '<li class="waitlist-row'+(row.state === 'contacted' ? ' is-contacted' : '')+'"><div class="waitlist-who"><strong>'+esc(row.name)+'</strong><span class="waitlist-meta">'+esc(plural(row.people, 'personne')+' · '+row.at)+'</span>'
        +(row.source ? '<span class="waitlist-meta">'+esc(row.source)+'</span>' : '')+'</div><div class="waitlist-reach">'+reach(row)+'</div>'
        +'<div class="waitlist-state">'+(row.alert ? '<span class="waitlist-meta">'+esc('Prévenu le '+row.alert.at+' · '+row.alert.details)+'</span>'+channels(row.alert)+result(row.alert.result) : '')
        +(row.contacted ? '<span class="waitlist-tone" data-tone="good">'+icon('check')+'<span>'+esc(row.contacted)+'</span></span>' : '')
        +(!row.alert && !row.contacted ? '<span class="waitlist-meta">À contacter</span>' : '')+'</div>'
        +'<div class="waitlist-actions">'+(row.state === 'contacted' ? button('uncontacted', 'Annuler', 'Annuler « contacté »') : button('contacted', 'Marquer contacté', 'Marquer contacté'))
        +button('remove', icon('xmark'), 'Retirer de la liste', ' waitlist-remove')+'</div></li>';
    }

    function date(entry) {
      const id = 'waitlist-date-'+entry.key;
      const state = {next:['Pas de date ouverte', 'off'], past:['Passée', 'off'], open:[plural(entry.remaining, 'place')+' dispo', 'good'], full:['Complet', 'wait']}[entry.state];
      return '<section class="card waitlist-card" aria-labelledby="'+esc(id)+'"><header class="waitlist-head"><h3 id="'+esc(id)+'">'+esc(entry.destination+' · '+entry.label)+'</h3>'
        +'<span class="waitlist-tone" data-tone="'+state[1]+'">'+esc(state[0])+'</span><p class="waitlist-meta">'+esc([plural(entry.rows.length, 'inscrit'), plural(entry.people, 'personne'), entry.waiting+' à contacter'].join(' · '))
        +(data.can_open_editions && entry.edition_id ? ' · <a href="'+esc(base+'edition?edition_id='+entry.edition_id)+'">Voir l’édition</a>' : '')+'</p></header>'
        +'<ul class="waitlist-rows">'+entry.rows.map(registration).join('')+'</ul></section>';
    }

    function waiting() {
      const shown = destination ? data.dates.filter(entry => entry.destination_id === destination) : data.dates;
      return (removed ? '<p class="waitlist-note" role="status">'+icon('circle-info')+'<span>Inscription retirée de la liste.</span><button type="button" class="text-button" data-waitlist-change="restore" data-id="'+removed+'"'+(busy ? ' disabled' : '')+'>Annuler</button></p>' : '')
        +(shown.length ? shown.map(date).join('') : '<section class="card waitlist-card"><p class="waitlist-meta">Aucune inscription « Me prévenir » pour le moment.</p></section>');
    }

    function history() {
      const {rows, more} = data.history;
      if (!rows.length) return '<section class="card waitlist-card"><p class="waitlist-meta">Aucune alerte envoyée pour le moment.</p></section>';
      return '<section class="card waitlist-card" aria-label="Historique des alertes"><ul class="waitlist-rows">'+rows.map(alert => '<li class="waitlist-row"><div class="waitlist-who"><strong>'+esc(alert.name || alert.phone)+'</strong>'
        +'<span class="waitlist-meta">'+esc(alert.name ? alert.phone+' · '+alert.at : alert.at)+'</span></div><div class="waitlist-trip"><span>'+esc(alert.destination)+'</span><span class="waitlist-meta">'+esc(alert.kind+' · '+alert.details)+'</span></div>'
        +'<div class="waitlist-state">'+channels(alert)+'</div><div class="waitlist-actions">'+result(alert.result)+'</div></li>').join('')+'</ul>'
        +(more ? '<button type="button" class="button waitlist-more" data-waitlist="more"'+(busy ? ' disabled' : '')+'>'+(busy === 'more' ? 'Chargement…' : 'Afficher plus')+'</button>' : '')+'</section>';
    }

    function render() {
      releaseSegments?.();
      const tabs = [['waiting', 'En attente ('+data.total+')'], ['history', 'Historique ('+data.history.total+')']];
      page.innerHTML = alertCard()
        +'<div class="waitlist-tools">'+(window.TriplanSegments?.html('Affichage', tabs, view, {className:'waitlist-tabs'}) || '')
        +(view === 'waiting' && data.destinations.length > 1 ? '<label class="field waitlist-filter"><span class="sr-only">Destination</span><select data-waitlist="destination" aria-label="Destination"><option value="0">Toutes les destinations</option>'
          +data.destinations.map(entry => '<option value="'+entry.id+'"'+(entry.id === destination ? ' selected' : '')+'>'+esc(entry.title+' ('+entry.registrations+')')+'</option>').join('')+'</select></label>' : '')+'</div>'
        +(error ? '<p class="waitlist-note is-error" role="alert">'+icon('circle-exclamation')+'<span>'+esc(error)+'</span></p>' : '')
        +(view === 'waiting' ? waiting() : history());
      page.toggleAttribute('aria-busy', busy !== '');
      releaseSegments = window.TriplanSegments?.mount(page) || null;
    }

    function accept(next) {
      data = next;
      if (destination && !data.destinations.some(entry => entry.id === destination)) destination = 0;
    }

    /** One request at a time; a refusal shows above the list and leaves everything as it was. */
    async function run(name, fields, done) {
      if (busy) return false;
      busy = name; error = ''; render();
      let answer = null;
      try { answer = await request(fields, signal); done(answer); if (answer.message) notice(answer.message); }
      catch (failure) { if (failure.name === 'AbortError' || signal.aborted) return false; error = failure.message; }
      busy = ''; render();
      return answer !== null;
    }

    async function configure(enabled, template) {
      if (enabled && !data.alerts.enabled && !(await confirm({title:'Activer l’alerte automatique ?', message:'Les personnes en attente seront prévenues à toute heure, dès qu’une place se libère ou qu’une date ouvre. Ce qui est déjà libre n’est pas annoncé.', confirmLabel:'Activer', signal}))) { render(); return; }
      if (signal.aborted) return;
      await run('configure', {operation:'configure', enabled:enabled ? '1' : '0', template}, answer => { data.alerts = answer.alerts; });
      page.querySelector('[data-waitlist="switch"]')?.focus({preventScroll:true});
    }

    host.addEventListener('change', event => {
      const field = event.target.closest('[data-waitlist]'), kind = field?.dataset.waitlist;
      if (kind === 'switch') void configure(field.checked, data.alerts.template);
      else if (kind === 'template' && field.value) void configure(data.alerts.enabled, field.value);
      else if (kind === 'destination') { destination = Number(field.value); render(); }
    }, {signal});
    host.addEventListener('segmentchange', event => { if (event.target.closest('.waitlist-tabs')) { view = event.detail.value; removed = 0; render(); page.querySelector('.waitlist-tabs [aria-pressed="true"]')?.focus({preventScroll:true}); } }, {signal});
    host.addEventListener('click', event => {
      const button = event.target.closest('[data-waitlist-change]');
      if (button) {
        const change = button.dataset.waitlistChange, id = Number(button.dataset.id);
        void run('update', {operation:'update', registration_id:String(id), change}, answer => { accept(answer); removed = change === 'remove' ? id : 0; })
          .then(done => { if (done) (page.querySelector(removed ? '[data-waitlist-change="restore"]' : '[data-waitlist-change][data-id="'+id+'"]') || page.querySelector('[data-waitlist-change]'))?.focus({preventScroll:true}); });
      } else if (event.target.closest('[data-waitlist="more"]')) {
        void run('more', {operation:'history', before:String(data.history.rows.at(-1).id)}, answer => { data.history = {...answer, rows:[...data.history.rows, ...answer.rows]}; });
      }
    }, {signal});

    const ready = request({operation:'list'}, signal).then(answer => { accept(answer); render(); });
    return {ready, destroy() { events.abort(); releaseSegments?.(); host.innerHTML = ''; }};
  }

  window.TriplanNextWaitlist = {mount};
})();
