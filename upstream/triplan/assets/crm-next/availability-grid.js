/* « Disponibilités », month grid (#1433, RH-30): organisers see every Team and Freelance accompagnateur's month at once,
   one row per person and one column per day: free, not free, no answer, or already on a trip (on a trip while not free is
   the warning to act on). Read only, from GET triplan/v1/hr/disponibilites/grille, which checks the organiser; a name
   opens that person's calendar (?user_id=), where days are changed. « À compléter » keeps the people with days to fill in
   from today on (no answer and no trip). Frame: the .al-* page and the trip-pay month switcher, as the person calendar
   (availability-page.js, whose REST client this reuses); styles in availability-grid.css. options.slot (#1434): the
   organisers' « Demandes en attente » block, kept under the header across repaints. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const capital = text => text.charAt(0).toUpperCase()+text.slice(1);
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); return capital(new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'})); };
  const shift = (value, step) => { const [y, m] = value.split('-').map(Number), date = new Date(y, m - 1 + step, 1); return date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0'); };
  const at = date => new Date(date+'T12:00:00');
  const dayName = date => at(date).toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long'});
  const span = (from, to) => from === to ? at(from).toLocaleDateString('fr-FR', {day:'numeric', month:'short'})
    : at(from).toLocaleDateString('fr-FR', {day:'numeric', month:'short'})+' – '+at(to).toLocaleDateString('fr-FR', {day:'numeric', month:'short'});
  const STATES = {
    libre: {label:'Libre', icon:'circle-check'},
    pas_libre: {label:'Pas libre', icon:'circle-xmark'},
    trip: {label:'Sur un voyage', icon:'suitcase'},
    conflict: {label:'Sur un voyage, pas libre', icon:'triangle-exclamation'},
    none: {label:'Sans réponse', icon:''},
  };

  function mount(host, options = {}) {
    const send = options.fetch || ((...args) => window.fetch(...args));
    const events = new AbortController();
    let api, month = MONTH.test(options.month || '') ? options.month : '', data = null, failure = '', reading = null, dead = false, onlyMissing = false;
    try { api = window.TriplanNextAvailability.client(options.rest, send); } catch (error) { failure = error.message; }

    const personUrl = id => { const url = new URL(location.href); url.searchParams.set('user_id', String(id)); if (data) url.searchParams.set('month', data.mois); return url.pathname+url.search; };
    function setUrl() {
      const url = new URL(location.href);
      url.searchParams.delete('user_id');
      if (month) url.searchParams.set('month', month); else url.searchParams.delete('month');
      window.history.replaceState(window.history.state, '', url);
    }

    /** One person's day: on a trip wins (with the warning when also not free), then the answer. */
    function cell(person, date) {
      const trip = person.voyages.find(row => date >= row.du && date <= row.au), answer = person.jours[date] || null;
      const state = trip ? (answer === 'pas_libre' ? 'conflict' : 'trip') : (answer || 'none');
      const weekday = at(date).getDay(), past = date < data.aujourdhui;
      const label = capital(dayName(date))+' : '+(trip ? STATES[state].label.replace('un voyage', trip.titre)+' ('+span(trip.du, trip.au)+')' : STATES[state].label.toLowerCase());
      const classes = ['avg-cell', 'is-'+state, weekday === 0 || weekday === 6 ? 'is-weekend' : '', date === data.aujourdhui ? 'is-today' : '', past ? 'is-past' : '',
        state === 'none' && !past ? 'is-missing' : '', trip && date === trip.du ? 'is-trip-start' : '', trip && date === trip.au ? 'is-trip-end' : ''].filter(Boolean).join(' ');
      return '<td class="'+classes+'" title="'+esc(label)+'">'+(STATES[state].icon ? icon(STATES[state].icon) : '')+'<span class="visually-hidden">'+esc(STATES[state].label)+'</span></td>';
    }

    function header() {
      const switcher = data ? '<div class="tpp-month" role="group" aria-label="Mois">'
        +'<button type="button" class="button icon-only" data-avg-month="-1" aria-label="Mois précédent"'+(data.mois <= data.periode.min ? ' disabled' : '')+'>'+icon('chevron-left')+'</button>'
        +'<h2 aria-live="polite">'+esc(monthLabel(data.mois))+'</h2>'
        +'<button type="button" class="button icon-only" data-avg-month="1" aria-label="Mois suivant"'+(data.mois >= data.periode.max ? ' disabled' : '')+'>'+icon('chevron-right')+'</button></div>' : '';
      return '<header class="al-head tpp-head avp-head"><div><p class="al-eyebrow">'+icon('people-group')+'Organisation</p><h1>Disponibilités</h1><p>Grille du mois · une ligne par accompagnateur</p></div>'
        +'<div class="tpp-tools page-toolbar">'+switcher+'</div></header>'+(options.slot ? '<div data-avp-slot></div>' : '');
    }

    function legend() {
      return '<ul class="avg-legend" aria-label="Légende">'+['libre', 'pas_libre', 'none', 'trip', 'conflict'].map(state =>
        '<li><span class="avg-cell is-'+state+(state === 'none' ? ' is-missing' : '')+'" aria-hidden="true">'+(STATES[state].icon ? icon(STATES[state].icon) : '')+'</span>'+esc(STATES[state].label)+'</li>').join('')+'</ul>';
    }

    function table() {
      const people = data.accompagnateurs.filter(person => !onlyMissing || person.sans_reponse > 0);
      if (!data.accompagnateurs.length) return '<p class="al-note">Aucun accompagnateur Team ou Freelance.</p>';
      if (!people.length) return '<p class="al-note">'+icon('circle-check')+' Tout le monde a répondu pour les jours à venir.</p>';
      const head = '<tr><th scope="col" class="avg-name">Accompagnateur</th>'+data.jours.map(date => {
        const weekday = at(date).getDay();
        return '<th scope="col" class="avg-day'+(weekday === 0 || weekday === 6 ? ' is-weekend' : '')+(date === data.aujourdhui ? ' is-today' : '')+'"'+(date === data.aujourdhui ? ' aria-current="date"' : '')+'>'
          +'<abbr title="'+esc(dayName(date))+'">'+INITIALS[weekday]+'</abbr><span>'+Number(date.slice(8))+'</span></th>';
      }).join('')+'</tr>';
      const rows = people.map(person => '<tr><th scope="row" class="avg-name"><a href="'+esc(personUrl(person.id))+'">'+esc(person.nom)+'</a>'
        +'<small>'+(person.statut === 'freelance' ? 'Freelance' : 'Team')+' · '+(person.sans_reponse ? '<span class="avg-missing">'+person.sans_reponse+' sans réponse</span>' : 'Complet')+'</small></th>'
        +data.jours.map(date => cell(person, date)).join('')+'</tr>').join('');
      return '<div class="avg-wrap" role="region" aria-label="'+esc('Disponibilités de '+monthLabel(data.mois).toLowerCase())+'" tabindex="0"><table class="avg-grid"><thead>'+head+'</thead><tbody>'+rows+'</tbody></table></div>';
    }

    function body() {
      if (failure) return '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-avg-retry>Réessayer</button></div></section>';
      if (!data) return '<section class="card al-card" aria-hidden="true"><span class="skeleton-bar" style="width:40%"></span><span class="skeleton-bar" style="width:90%"></span><span class="skeleton-bar" style="width:75%"></span></section><p class="visually-hidden" role="status">Chargement de la grille…</p>';
      const missing = data.resume.a_completer, total = data.resume.accompagnateurs;
      const summary = '<div class="avg-bar"><p class="al-note">'+(missing ? '<strong>'+missing+' sur '+total+'</strong> '+(missing > 1 ? 'ont des jours' : 'a des jours')+' sans réponse à venir.' : 'Tout le monde a répondu pour les jours à venir.')+'</p>'
        +(missing ? '<button type="button" class="button" data-avg-missing aria-pressed="'+onlyMissing+'">'+icon('filter')+'À compléter ('+missing+')</button>' : '')+'</div>';
      return '<section class="card al-card avg-card">'+summary+legend()+table()+'</section>';
    }

    function paint() {
      if (dead) return;
      const focus = host.contains(document.activeElement) ? document.activeElement : null;
      const key = focus?.dataset.avgMonth ? '[data-avg-month="'+focus.dataset.avgMonth+'"]' : focus?.matches('[data-avg-missing]') ? '[data-avg-missing]' : focus?.matches('.avg-wrap') ? '.avg-wrap' : '';
      const slotFocus = options.slot?.contains(document.activeElement) ? document.activeElement : null;
      const scroller = host.querySelector('.al-page'), top = scroller?.scrollTop || 0, wrap = host.querySelector('.avg-wrap'), left = wrap?.scrollLeft || 0;
      host.innerHTML = '<div class="al-page tpp-page avp-page avg-page">'+header()+body()+'</div>';
      if (options.slot) host.querySelector('[data-avp-slot]')?.replaceWith(options.slot);
      const page = host.querySelector('.al-page');
      if (page) page.scrollTop = top;
      const nextWrap = host.querySelector('.avg-wrap');
      if (nextWrap) nextWrap.scrollLeft = left;
      if (key) host.querySelector(key)?.focus({preventScroll:true});
      else slotFocus?.focus({preventScroll:true});
    }

    /** Bring today's column into view on the current month, after the sticky name column. */
    function reveal() {
      const wrap = host.querySelector('.avg-wrap'), today = wrap?.querySelector('th.is-today'), name = wrap?.querySelector('th.avg-name');
      if (wrap && today && name) wrap.scrollLeft = Math.max(0, today.offsetLeft - name.offsetWidth - 2 * today.offsetWidth);
    }

    async function load() {
      if (dead || !api) { paint(); return; }
      reading?.abort();
      const request = reading = new AbortController();
      failure = ''; data = null; paint();
      try {
        const next = await api('hr/disponibilites/grille'+(month ? '?mois='+encodeURIComponent(month) : ''), {signal:request.signal});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.jours) || !Array.isArray(next.accompagnateurs)) throw Error('Réponse incomplète.');
        data = next; month = next.mois; setUrl();
      } catch (error) {
        if (dead || reading !== request || error.name === 'AbortError') return;
        failure = error.message;
      }
      reading = null;
      paint();
      reveal();
    }

    host.addEventListener('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control) || control.disabled) return;
      if (control.matches('[data-avg-month]') && data) { month = shift(data.mois, Number(control.dataset.avgMonth)); void load(); }
      else if (control.matches('[data-avg-missing]')) { onlyMissing = !onlyMissing; paint(); }
      else if (control.matches('[data-avg-retry]')) void load();
    }, {signal:events.signal});

    const ready = load();
    return {ready, busy:() => !!reading, dirty:() => false, reload:() => load(), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextAvailabilityGrid = {mount};
})();
