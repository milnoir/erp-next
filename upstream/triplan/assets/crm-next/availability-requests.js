/* « Demandes en attente » (#1434): the organisers' block on « Disponibilités », in the slot under the header of the month
   grid (availability-grid.js) or of a person's calendar (availability-page.js). After a month's closing day an
   accompagnateur's change waits here as one request; the first organiser to answer accepts (the days change, the person
   stays on their trips) or refuses it (nothing changes). Each request names the trips the person is already on those
   days; « Voir le mois » links to that person's calendar. The block also sets the closing day (5–28, of the month
   before). The REST routes triplan/v1/hr/disponibilites/demandes and /reglages decide who may act; a request someone
   else answered first comes back as 409 demande_traitee. Rendering helpers and the REST client are the page's
   (window.TriplanNextAvailability). */
(() => {
  'use strict';

  function mount(host, options = {}) {
    const page = window.TriplanNextAvailability, {esc, icon, requestItem, trips} = page.view;
    const send = options.fetch || ((...args) => window.fetch(...args));
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    // While a decision or the setting is on its way its controls are aria-disabled, not disabled, so focus stays on them.
    let api, rows = null, failure = '', closing = null, deciding = 0, setting = false, settingError = '', reading = null, dead = false;
    try { api = page.client(options.rest, send); } catch (error) { failure = error.message; }

    const personUrl = request => { const url = new URL(location.href); url.searchParams.set('user_id', String(request.accompagnateur.id)); url.searchParams.set('month', request.mois); return url.pathname+url.search; };

    function list() {
      if (failure) return '<p class="al-note avr-error" role="alert">'+icon('triangle-exclamation')+'<span>'+esc(failure)+'</span> <button type="button" class="button" data-avr-retry>Réessayer</button></p>';
      if (!rows) return '<div aria-hidden="true"><span class="skeleton-bar" style="width:60%"></span><span class="skeleton-bar" style="width:40%"></span></div><p class="visually-hidden" role="status">Chargement des demandes…</p>';
      if (!rows.length) return '<p class="al-note">'+icon('inbox')+'Aucune demande en attente.</p>';
      return '<ol class="avr-list">'+rows.map(request => requestItem(request, {who:true, actions:'<div class="avr-actions">'
        +'<a class="button" href="'+esc(personUrl(request))+'" data-avr-open="'+request.id+'">'+icon('calendar-days')+'Voir le mois</a>'
        +'<button type="button" class="button" data-avr-decide="refuser" data-avr-for="'+request.id+'"'+(deciding ? ' aria-disabled="true"' : '')+'>'+(deciding === request.id ? 'Envoi…' : 'Refuser')+'</button>'
        +'<button type="button" class="button primary" data-avr-decide="accepter" data-avr-for="'+request.id+'"'+(deciding ? ' aria-disabled="true"' : '')+'>'+(deciding === request.id ? 'Envoi…' : 'Accepter')+'</button></div>'})).join('')+'</ol>';
    }

    function settingForm() {
      if (closing === null) return '';
      return '<form class="avr-setting" data-avr-setting novalidate><label for="avr-closing">Clôture le</label>'
        +'<input id="avr-closing" name="jour_de_cloture" type="number" inputmode="numeric" min="5" max="28" step="1" required value="'+closing+'"'+(setting ? ' readonly' : '')
        +(settingError ? ' aria-invalid="true" aria-describedby="avr-closing-help avr-closing-error"' : ' aria-describedby="avr-closing-help"')+'>'
        +'<span id="avr-closing-help" class="tpp-muted">du mois précédent</span>'
        +'<button type="submit" class="button"'+(setting ? ' aria-disabled="true"' : '')+'>'+(setting ? 'Enregistrement…' : 'Enregistrer')+'</button>'
        +(settingError ? '<p id="avr-closing-error" class="avr-setting-error" role="alert">'+esc(settingError)+'</p>' : '')+'</form>';
    }

    function paint() {
      if (dead) return;
      const focus = host.contains(document.activeElement) ? document.activeElement : null;
      const key = !focus ? '' : focus.id === 'avr-closing' ? '#avr-closing' : focus.matches('[data-avr-setting] [type="submit"]') ? '[data-avr-setting] [type="submit"]'
        : focus.dataset.avrOpen ? '[data-avr-open="'+focus.dataset.avrOpen+'"]' : focus.dataset.avrDecide ? '[data-avr-decide="'+focus.dataset.avrDecide+'"][data-avr-for="'+focus.dataset.avrFor+'"]' : '';
      const count = rows?.length ? '<span class="badge amber">'+rows.length+'</span>' : '';
      host.innerHTML = '<section class="card al-card avr-block" aria-labelledby="avr-title" aria-busy="'+(rows ? 'false' : 'true')+'"><header class="avr-head">'
        +'<h2 id="avr-title">'+icon('inbox')+'Demandes en attente'+count+'</h2>'+settingForm()+'</header>'+list()+'</section>';
      const target = key ? host.querySelector(key) : null;
      // A decided request leaves the list: focus moves to the next one, or to the block's title.
      if (target) target.focus({preventScroll:true});
      else if (focus) { const title = host.querySelector('#avr-title'); title.tabIndex = -1; title.focus({preventScroll:true}); }
    }

    async function load() {
      if (dead) return;
      if (!api) { paint(); return; }
      reading?.abort();
      const request = reading = new AbortController();
      failure = '';
      try {
        const answer = await api('hr/disponibilites/demandes', {signal:request.signal});
        if (dead || reading !== request) return;
        rows = Array.isArray(answer.demandes) ? answer.demandes : [];
        closing = Number(answer.jour_de_cloture) || closing;
      } catch (error) {
        if (dead || reading !== request || error.name === 'AbortError') return;
        failure = error.message;
      }
      reading = null;
      paint();
    }

    async function decide(id, decision) {
      const request = rows?.find(row => row.id === id);
      if (!request || deciding) return;
      const name = request.accompagnateur.nom, onTrip = (request.voyages || []).length;
      if (decision === 'accepter' && onTrip && !await confirm({title:'Accepter la demande ?',
        message:name+' reste sur '+trips(request.voyages)+'. Le voyage signalera ces jours.', confirmLabel:'Accepter', cancelLabel:'Annuler'})) return;
      deciding = id; paint();
      try {
        const answer = await api('hr/disponibilites/demandes/'+encodeURIComponent(id), {method:'POST', body:{decision}});
        if (dead) return;
        const done = answer.demande || request, stay = (done.voyages || []).length ? ' Reste sur '+trips(done.voyages)+'.' : '';
        options.notice?.(decision === 'accepter' ? 'Demande de '+name+' acceptée.'+stay : 'Demande de '+name+' refusée : rien ne change.');
        options.changed?.(done);
      } catch (error) {
        if (dead) return;
        // Answered by someone else meanwhile, withdrawn or gone: say so, then show the fresh list.
        options.notice?.(error.message);
        if (error.code === 'demande_traitee' && error.data?.demande) options.changed?.(error.data.demande);
      } finally {
        deciding = 0;
      }
      await load();
    }

    async function saveClosing(form) {
      const input = form.elements.jour_de_cloture, wanted = Number(input.value);
      if (!Number.isInteger(wanted) || wanted < 5 || wanted > 28) { settingError = 'Choisissez un jour entre 5 et 28.'; paint(); host.querySelector('#avr-closing')?.focus(); return; }
      if (wanted === closing) { settingError = ''; paint(); return; }
      setting = true; settingError = ''; paint();
      try {
        const answer = await api('hr/disponibilites/reglages', {method:'POST', body:{jour_de_cloture:wanted}});
        if (dead) return;
        closing = Number(answer.jour_de_cloture) || wanted;
        options.notice?.('Chaque mois se remplit désormais jusqu’au '+closing+' du mois précédent.');
        options.changed?.(null);
      } catch (error) {
        if (dead) return;
        settingError = error.message;
      } finally {
        setting = false;
      }
      paint();
    }

    on('click', event => {
      // « Voir le mois » is a link (new tab, grid); on the person calendar a plain click opens the month in place.
      const link = event.target.closest('a[data-avr-open]');
      if (link) {
        const request = rows?.find(row => row.id === Number(link.dataset.avrOpen));
        if (request && options.open && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); void options.open(request.accompagnateur.id, request.mois); }
        return;
      }
      const control = event.target.closest('button');
      if (!control || !host.contains(control) || control.disabled) return;
      if (control.dataset.avrDecide) void decide(Number(control.dataset.avrFor), control.dataset.avrDecide);
      else if (control.matches('[data-avr-retry]')) { rows = null; paint(); void load(); }
    });
    on('submit', event => {
      if (!event.target.matches('[data-avr-setting]')) return;
      event.preventDefault();
      if (!setting) void saveClosing(event.target);
    });

    const ready = (async () => { paint(); await load(); })();
    return {ready, reload:() => load(), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextAvailabilityRequests = {mount};
})();
