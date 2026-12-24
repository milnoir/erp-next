/* « Mes disponibilités » and « Disponibilités » (#1432, RH-27, RH-28): a month of days, each free (libre), not free
   (pas_libre) or without an answer. An accompagnateur marks their own days ('mine'); an organiser picks an accompagnateur
   and changes any day ('team', ?user_id=). Both read and write the REST routes triplan/v1/hr/disponibilites, which decide
   who may change which day and compute the open period; the page only shows it. A save sends the changed days with the
   month's version and one uuid, kept for a retry after an unclear answer so a resend never applies twice. A stale
   version (409) answers the fresh month: the unsaved choices stay on top of it, to check and save again.
   Window (#1434): once a month's closing day is over (fenetre.par_demande), the accompagnateur's save is sent as one request to
   the organisers and changes nothing until one accepts it; while it waits the month is locked and the person may withdraw it.
   The month's requests are listed under the calendar. Organisers decide in « Demandes en attente » (availability-requests.js),
   mounted in the team page's slot (options.slot).
   Layout: the .al-* page frame and the trip-pay month switcher; styles in availability.css. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const STATES = {libre:{label:'Libre', icon:'circle-check'}, pas_libre:{label:'Pas libre', icon:'circle-xmark'}};
  const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
  const capital = text => text.charAt(0).toUpperCase()+text.slice(1);
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); return capital(new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'})); };
  const shift = (value, step) => { const [y, m] = value.split('-').map(Number), date = new Date(y, m - 1 + step, 1); return date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0'); };
  const dayName = date => new Date(date+'T12:00:00').toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long'});
  const shortDay = date => new Date(date+'T12:00:00').toLocaleDateString('fr-FR', {weekday:'short', day:'numeric', month:'short'});
  const stamp = iso => new Date(iso).toLocaleString('fr-FR', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
  const stateLabel = status => STATES[status]?.label || 'Sans réponse';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const REQUESTS = {en_attente:{label:'En attente', icon:'hourglass-half'}, acceptee:{label:'Acceptée', icon:'circle-check'}, refusee:{label:'Refusée', icon:'circle-xmark'}, retiree:{label:'Retirée', icon:'rotate-left'}};
  const dayMonth = date => new Date(date+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'long'});
  const span = (from, to) => from === to ? dayMonth(from) : from.slice(0, 7) === to.slice(0, 7) ? Number(from.slice(8))+'–'+dayMonth(to) : dayMonth(from)+'–'+dayMonth(to);
  const trips = list => (list || []).map(trip => trip.titre+' ('+span(trip.du, trip.au)+')').join(', ');
  /** One request (#1434): its state, the days before and after, the trips concerned (organisers), the decision; $actions after. */
  const requestItem = (request, {who = false, actions = ''} = {}) => {
    const state = REQUESTS[request.statut] || REQUESTS.en_attente, decided = request.decision;
    return '<li class="avr-item" data-avr-id="'+request.id+'"><p class="avr-line"><span class="badge avr-badge is-'+esc(request.statut)+'">'+icon(state.icon)+state.label+'</span>'
      +(who ? '<strong>'+esc(request.accompagnateur.nom)+'</strong><span class="tpp-muted">'+esc(monthLabel(request.mois))+'</span>' : '')
      +'<time class="tpp-muted" datetime="'+esc(request.le)+'">'+esc(stamp(request.le))+'</time></p>'
      +'<ul class="avr-days">'+request.jours.map(day => '<li><span>'+esc(shortDay(day.date))+'</span><span class="avp-change">'+esc(stateLabel(day.avant))+' '+icon('arrow-right')+' <strong>'+esc(stateLabel(day.apres))+'</strong></span></li>').join('')+'</ul>'
      +((request.voyages || []).length ? '<p class="avr-trip">'+icon('route')+'<span>'+(request.statut === 'acceptee' ? 'Reste sur ' : 'Déjà sur ')+esc(trips(request.voyages))+'</span></p>' : '')
      +(decided ? '<p class="tpp-muted">'+(request.statut === 'retiree' ? 'Retirée' : state.label+' par '+esc(decided.par.nom))+' · '+esc(stamp(decided.le))+'</p>' : '')
      +actions+'</li>';
  };
  const randomUuid = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

  /** REST calls with the page's session: a renewable X-WP-Nonce, as the field app (field-sync.js). */
  function client(rest, send) {
    if (!rest?.url) throw Error('Disponibilités indisponibles sur cette page.');
    const base = new URL(rest.url, location.href), nonceUrl = rest.nonceUrl ? new URL(rest.nonceUrl, location.href) : null;
    let nonce = rest.nonce || '';
    async function renew() {
      if (!nonceUrl) return false;
      try { const response = await send(nonceUrl.href, {credentials:'same-origin', cache:'no-store'}), text = String(await response.text()).trim(); if (response.ok && /^[a-f0-9]{10}$/i.test(text)) { nonce = text; return true; } } catch {}
      return false;
    }
    return async function call(path, {method = 'GET', body, signal, retry = true} = {}) {
      let response, data = null;
      try {
        response = await send(new URL(path, base).href, {method, credentials:'same-origin', cache:'no-store', signal,
          headers:{'X-WP-Nonce':nonce, ...(body ? {'Content-Type':'application/json'} : {})}, body:body ? JSON.stringify(body) : undefined});
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw Object.assign(Error('Connexion impossible. Réessayez.'), {unclear:true});
      }
      try { data = await response.json(); } catch {}
      // A page left open overnight keeps its session but its REST nonce expires.
      if (response.status === 403 && data?.code === 'rest_cookie_invalid_nonce') {
        if (retry && await renew()) return call(path, {method, body, signal, retry:false});
        throw Object.assign(Error('Session expirée. Rechargez la page pour vous reconnecter.'), {status:401});
      }
      if (!response.ok) throw Object.assign(Error(data?.message || 'Disponibilités indisponibles. Réessayez.'), {status:response.status, code:data?.code || '', data:data?.data, unclear:response.status >= 500});
      if (!data || typeof data !== 'object') throw Object.assign(Error('Réponse invalide. Réessayez.'), {unclear:true});
      return data;
    };
  }

  function mount(host, options = {}) {
    const team = options.mode === 'team', send = options.fetch || ((...args) => window.fetch(...args));
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    let api, person = team ? Number(options.userId) || 0 : 0, month = MONTH.test(options.month || '') ? options.month : '';
    let data = null, failure = '', people = null, peopleFailure = '', reading = null, dead = false;
    let draft = new Map(), mode = 'libre', saving = null, pendingUuid = '', saveError = '', conflict = false, withdrawing = false;
    const log = {open:false, rows:null, error:'', reading:null};
    try { api = client(options.rest, send); } catch (error) { failure = error.message; }

    // #1434: a request waiting for this month locks it for the accompagnateur until it is answered or withdrawn.
    const waiting = () => !team && data?.demandes?.find(request => request.statut === 'en_attente') || null;
    const byRequest = () => !team && !!data?.fenetre?.par_demande;
    const editable = day => data && day.modifiable && !saving && !waiting();
    const value = day => draft.has(day.date) ? draft.get(day.date) : day.statut;
    const counts = () => { const out = {libre:0, pas_libre:0, none:0}; for (const day of data.jours) out[value(day) || 'none']++; return out; };

    function setUrl() {
      const url = new URL(location.href);
      if (month) url.searchParams.set('month', month); else url.searchParams.delete('month');
      if (team && person) url.searchParams.set('user_id', String(person)); else if (team) url.searchParams.delete('user_id');
      window.history.replaceState(window.history.state, '', url);
    }

    function header() {
      const title = team ? 'Disponibilités' : 'Mes disponibilités';
      const choose = team ? '<label class="avp-person"><span class="visually-hidden">Accompagnateur</span><select data-avp-person'+(saving ? ' disabled' : '')+'>'
        +'<option value="">'+(people ? 'Choisir un accompagnateur' : peopleFailure ? 'Liste indisponible' : 'Chargement…')+'</option>'
        +(people || []).map(row => '<option value="'+row.id+'"'+(row.id === person ? ' selected' : '')+'>'+esc(row.nom)+(row.statut === 'freelance' ? ' · Freelance' : '')+'</option>').join('')+'</select></label>' : '';
      const switcher = data ? '<div class="tpp-month" role="group" aria-label="Mois">'
        +'<button type="button" class="button icon-only" data-avp-month="-1" aria-label="Mois précédent"'+(data.mois <= data.periode.min || saving ? ' disabled' : '')+'>'+icon('chevron-left')+'</button>'
        +'<h2 aria-live="polite">'+esc(monthLabel(data.mois))+'</h2>'
        +'<button type="button" class="button icon-only" data-avp-month="1" aria-label="Mois suivant"'+(data.mois >= data.periode.max || saving ? ' disabled' : '')+'>'+icon('chevron-right')+'</button></div>' : '';
      // Back to the organisers' month grid of everyone (#1433), on the same month.
      const gridLink = team ? '<a class="button" href="'+esc(location.pathname+'?month='+encodeURIComponent(data?.mois || month))+'">'+icon('table-cells')+'Grille du mois</a>' : '';
      return '<header class="al-head tpp-head avp-head"><div><p class="al-eyebrow">'+icon(team ? 'people-group' : 'user')+(team ? 'Organisation' : 'Personnel')+'</p><h1>'+title+'</h1>'
        +(team && data ? '<p>'+esc(data.accompagnateur.nom)+(data.accompagnateur.statut === 'freelance' ? ' · Freelance' : ' · Team')+'</p>' : '')+'</div>'
        +'<div class="tpp-tools page-toolbar">'+gridLink+choose+switcher+'</div></header>'+(team && options.slot ? '<div data-avp-slot></div>' : '');
    }

    function calendar() {
      const first = new Date(data.mois+'-01T12:00:00'), lead = (first.getDay() + 6) % 7, cells = [];
      for (let i = 0; i < lead; i++) cells.push('<td class="avp-blank"></td>');
      const asked = new Map((waiting()?.jours || []).map(day => [day.date, day.apres]));
      for (const day of data.jours) {
        const status = value(day), changed = draft.has(day.date), open = editable(day), number = Number(day.date.slice(8));
        const weekend = ((lead + number - 1) % 7) >= 5, today = day.date === data.aujourdhui, requested = asked.has(day.date);
        const label = dayName(day.date)+' : '+stateLabel(status).toLowerCase()+(changed ? ', modifié, non enregistré' : '')+(requested ? ', demandé : '+stateLabel(asked.get(day.date)).toLowerCase() : '')+(open ? '' : ', non modifiable');
        cells.push('<td><button type="button" class="avp-day is-'+(status || 'none')+(changed ? ' is-changed' : '')+(requested ? ' is-requested' : '')+(weekend ? ' is-weekend' : '')+(today ? ' is-today' : '')+'"'
          +' data-avp-day="'+day.date+'" tabindex="-1" aria-label="'+esc(label)+'"'+(open ? '' : ' aria-disabled="true"')+(today ? ' aria-current="date"' : '')+'>'
          +'<span class="avp-number">'+number+'</span><span class="avp-state">'+(status ? icon(STATES[status].icon) : '')+'<span class="avp-word">'+esc(status ? STATES[status].label : '—')+'</span></span>'
          +(changed ? '<span class="avp-dot" aria-hidden="true"></span>' : '')+'</button></td>');
      }
      while (cells.length % 7) cells.push('<td class="avp-blank"></td>');
      const rows = [];
      for (let i = 0; i < cells.length; i += 7) rows.push('<tr>'+cells.slice(i, i + 7).join('')+'</tr>');
      return '<div class="avp-cal-wrap"><table class="avp-cal" aria-label="'+esc(monthLabel(data.mois))+'"><thead><tr>'+WEEKDAYS.map((name, index) => '<th scope="col"'+(index >= 5 ? ' class="is-weekend"' : '')+'>'+name+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    }

    function tools() {
      const open = data.jours.filter(day => day.modifiable);
      if (!open.length) return '<p class="al-note avp-closed">'+icon('lock')+(team ? 'Ce mois ne peut plus être modifié.' : 'Ce mois ne peut plus être modifié ici. Pour un changement, contactez un organisateur.')+'</p>';
      if (waiting()) return '<p class="al-note avp-closed">'+icon('hourglass-half')+'Votre demande attend la réponse des organisateurs. Retirez-la pour la modifier.</p>';
      const blanks = open.filter(day => !value(day)).length;
      // #1434: when the month's changes stop being free, and whether they now go to the organisers as a request.
      const term = team || !data.fenetre ? '' : '<p class="al-note avp-window">'+icon(byRequest() ? 'paper-plane' : 'calendar-check')
        +(byRequest() ? 'Mois clos depuis le '+esc(dayMonth(data.fenetre.libre_jusquau))+' : vos changements partent en demande aux organisateurs.' : 'Modifiable jusqu’au '+esc(dayMonth(data.fenetre.libre_jusquau))+', ensuite par demande aux organisateurs.')+'</p>';
      return term+'<div class="avp-tools"><fieldset class="psp-kind avp-mode"'+(saving ? ' disabled' : '')+'><legend class="visually-hidden">Marquer les jours</legend>'
        +[['libre', 'Libre'], ['pas_libre', 'Pas libre'], ['', 'Effacer']].map(([key, label]) => '<label><input type="radio" name="avp-mode" value="'+key+'"'+(mode === (key || null) ? ' checked' : '')+'><span>'+(key ? icon(STATES[key].icon) : icon('eraser'))+label+'</span></label>').join('')
        +'</fieldset><button type="button" class="button" data-avp-fill'+(!mode || !blanks || saving ? ' disabled' : '')+'>'+icon('fill-drip')+'Jours sans réponse : '+esc(STATES[mode]?.label.toLowerCase() || '…')+'</button></div>';
    }

    function saveBar() {
      if (!draft.size && !saveError) return '';
      const message = saveError ? '<p class="avp-save-error" role="alert">'+icon('triangle-exclamation')+'<span>'+esc(saveError)+'</span></p>' : '';
      return '<div class="avp-savebar">'+message+'<div class="avp-save-actions"><span class="avp-count" aria-live="polite">'+esc(plural(draft.size, 'jour modifié', 'jours modifiés'))+'</span>'
        +'<button type="button" class="button" data-avp-cancel'+(saving || !draft.size ? ' disabled' : '')+'>Annuler</button>'
        +'<button type="button" class="button primary" data-avp-save'+(saving || !draft.size ? ' disabled' : '')+'>'+(saving ? (byRequest() ? 'Envoi…' : 'Enregistrement…') : pendingUuid ? 'Réessayer' : byRequest() ? 'Envoyer la demande' : 'Enregistrer')+'</button></div></div>';
    }

    /** The month's requests (#1434), newest first; the accompagnateur withdraws one still waiting here. */
    function requestsBlock() {
      const rows = data.demandes || [];
      if (!rows.length) return '';
      return '<section class="card al-card avr-month" aria-labelledby="avr-month-title"><h2 id="avr-month-title">Demandes de changement</h2><ol class="avr-list">'
        +rows.map(request => requestItem(request, {actions:!team && request.statut === 'en_attente'
          ? '<div class="avr-actions"><button type="button" class="button" data-avp-withdraw="'+request.id+'"'+(withdrawing ? ' disabled' : '')+'>'+icon('rotate-left')+(withdrawing ? 'Retrait…' : 'Retirer la demande')+'</button></div>' : ''})).join('')+'</ol></section>';
    }

    function historyBlock() {
      let body = '';
      if (log.error) body = '<p class="al-note">'+esc(log.error)+' <button type="button" class="button" data-avp-history-retry>Réessayer</button></p>';
      else if (!log.rows) body = '<p class="al-note" role="status">Chargement de l’historique…</p>';
      else if (!log.rows.length) body = '<p class="al-note">Aucune modification ce mois.</p>';
      else body = '<ol class="avp-history-list">'+log.rows.map(change => {
        const who = change.auteur.soi ? (team ? esc(change.auteur.nom) : 'Vous') : esc(change.auteur.nom)+' <span class="tpp-muted">· '+(change.demande ? 'demande acceptée' : 'organisation')+'</span>';
        return '<li><p class="avp-history-head"><strong>'+who+'</strong><time datetime="'+esc(change.le)+'">'+esc(stamp(change.le))+'</time></p><ul>'
          +change.jours.map(day => '<li><span>'+esc(shortDay(day.date))+'</span><span class="avp-change">'+esc(stateLabel(day.avant))+' '+icon('arrow-right')+' <strong>'+esc(stateLabel(day.apres))+'</strong></span></li>').join('')+'</ul></li>';
      }).join('')+'</ol>';
      return '<details class="card al-card avp-history" data-avp-history'+(log.open ? ' open' : '')+'><summary><h2>Historique des modifications</h2></summary>'+body+'</details>';
    }

    function body() {
      if (failure) return '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-avp-retry>Réessayer</button></div></section>';
      if (team && !person) return '<section class="card al-card tpp-none"><p>'+icon('user-clock')+(peopleFailure || 'Choisissez un accompagnateur pour voir et modifier ses disponibilités.')+'</p></section>';
      if (!data) return '<section class="card al-card" aria-hidden="true"><span class="skeleton-bar" style="width:40%"></span><span class="skeleton-bar" style="width:70%"></span><span class="skeleton-bar" style="width:55%"></span></section><p class="visually-hidden" role="status">Chargement des disponibilités…</p>';
      const count = counts();
      const notice = conflict ? '<p class="al-notice" role="status">'+icon('rotate')+' Ces disponibilités ont été modifiées entre-temps. Vos choix non enregistrés sont conservés : vérifiez-les puis enregistrez.</p>' : '';
      return notice+'<dl class="al-metrics avp-metrics"><div class="is-libre"><dt>Libre</dt><dd>'+count.libre+'</dd></div><div class="is-pas_libre"><dt>Pas libre</dt><dd>'+count.pas_libre+'</dd></div><div><dt>Sans réponse</dt><dd>'+count.none+'</dd></div></dl>'
        +'<section class="card al-card avp-card">'+tools()+calendar()+saveBar()+'</section>'+requestsBlock()+historyBlock();
    }

    function paint() {
      if (dead) return;
      const focus = host.contains(document.activeElement) ? document.activeElement : null;
      const key = focus?.dataset.avpDay ? '[data-avp-day="'+focus.dataset.avpDay+'"]' : focus?.dataset.avpMonth ? '[data-avp-month="'+focus.dataset.avpMonth+'"]'
        : focus?.matches('[data-avp-person]') ? '[data-avp-person]' : focus?.name === 'avp-mode' ? '[name="avp-mode"][value="'+focus.value+'"]'
        : focus?.matches('[data-avp-save],[data-avp-cancel],[data-avp-fill]') ? '[data-avp-'+['save', 'cancel', 'fill'].find(name => focus.hasAttribute('data-avp-'+name))+']' : '';
      // The organisers' block keeps its own state across repaints: it is moved back into its slot, focus included.
      const slotFocus = options.slot?.contains(document.activeElement) ? document.activeElement : null;
      const scroller = host.querySelector('.al-page'), top = scroller?.scrollTop || 0;
      host.innerHTML = '<div class="al-page tpp-page avp-page">'+header()+body()+'</div>';
      if (options.slot) host.querySelector('[data-avp-slot]')?.replaceWith(options.slot);
      const page = host.querySelector('.al-page');
      if (page) page.scrollTop = top;
      roving(key ? host.querySelector(key)?.dataset.avpDay : '');
      if (key) host.querySelector(key)?.focus({preventScroll:true});
      else slotFocus?.focus({preventScroll:true});
    }

    /** One day button is in the tab order (today, the focused or the first open day); arrows move between days. */
    function roving(date) {
      const days = [...host.querySelectorAll('[data-avp-day]')];
      const target = days.find(button => button.dataset.avpDay === date) || days.find(button => button.classList.contains('is-today')) || days.find(button => !button.hasAttribute('aria-disabled')) || days[0];
      if (target) target.tabIndex = 0;
    }

    async function loadPeople() {
      if (!team || !api) return;
      try { people = (await api('hr/disponibilites/accompagnateurs')).accompagnateurs || []; peopleFailure = ''; }
      catch (error) { people = null; peopleFailure = error.message; }
      if (people && person && !people.some(row => row.id === person)) people.unshift({id:person, nom:'Accompagnateur n° '+person, statut:''});
    }

    async function load() {
      if (dead || !api || (team && !person)) { paint(); return; }
      reading?.abort();
      const request = reading = new AbortController();
      failure = ''; data = null; paint();
      const query = new URLSearchParams();
      if (month) query.set('mois', month);
      if (team) query.set('user_id', String(person));
      try {
        const next = await api('hr/disponibilites'+(String(query) ? '?'+query : ''), {signal:request.signal});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.jours)) throw Error('Réponse incomplète.');
        data = next; month = next.mois; setUrl();
      } catch (error) {
        if (dead || reading !== request || error.name === 'AbortError') return;
        failure = error.message;
      }
      reading = null;
      log.rows = null; log.error = '';
      paint();
      if (log.open) void loadHistory();
    }

    async function loadHistory() {
      if (!data || log.reading) return;
      const request = log.reading = new AbortController(), wanted = data.mois;
      log.error = '';
      try {
        const query = new URLSearchParams({mois:wanted}); if (team) query.set('user_id', String(person));
        const next = await api('hr/disponibilites/historique?'+query, {signal:request.signal});
        if (dead || data?.mois !== wanted) return;
        log.rows = next.changements || [];
      } catch (error) { if (error.name !== 'AbortError') log.error = error.message; }
      finally { if (log.reading === request) log.reading = null; }
      paint();
    }

    function toggle(date) {
      const day = data?.jours.find(row => row.date === date);
      if (!day || !editable(day)) return;
      const next = value(day) === mode ? null : mode;
      if (next === day.statut) draft.delete(date); else draft.set(date, next);
      pendingUuid = ''; saveError = ''; paint();
    }

    function fill() {
      if (!mode || !data) return;
      for (const day of data.jours) if (editable(day) && !value(day)) draft.set(day.date, mode);
      pendingUuid = ''; saveError = ''; paint();
    }

    async function save() {
      if (!data || !draft.size || saving) return;
      pendingUuid ||= randomUuid();
      saving = pendingUuid; saveError = ''; paint();
      const body = {uuid:pendingUuid, mois:data.mois, version:data.version, jours:Object.fromEntries(draft)};
      if (team) body.user_id = person;
      try {
        const answer = await api('hr/disponibilites', {method:'POST', body});
        if (dead) return;
        data = answer.disponibilites; draft = new Map(); pendingUuid = ''; conflict = false;
        options.notice?.(answer.demande ? (answer.result === 'duplicate' ? 'Demande déjà envoyée.' : 'Demande envoyée aux organisateurs.')
          : answer.result === 'duplicate' ? 'Disponibilités déjà enregistrées.' : 'Disponibilités enregistrées.');
        log.rows = null;
        if (log.open) void loadHistory();
      } catch (error) {
        if (dead) return;
        if (error.code === 'demande_en_attente' && error.data?.disponibilites) {
          // A request already waits for this month: the draft stays, to send once it is answered or withdrawn.
          data = error.data.disponibilites; saveError = error.message; pendingUuid = '';
        } else if (error.status === 409 && error.data?.disponibilites) {
          // Keep the person's choices that still differ from the fresh month; the next save is a new write.
          data = error.data.disponibilites; conflict = true; pendingUuid = '';
          for (const [date, status] of [...draft]) { const day = data.jours.find(row => row.date === date); if (!day || !day.modifiable || day.statut === status) draft.delete(date); }
          log.rows = null;
          if (log.open) void loadHistory();
        } else {
          saveError = error.message;
          // A refusal will not change on a resend: the next try is a new write. An unclear answer keeps its uuid.
          if (!error.unclear) pendingUuid = '';
        }
      } finally {
        saving = null;
      }
      paint();
    }

    async function withdraw(id) {
      if (withdrawing) return;
      withdrawing = true; paint();
      try {
        await api('hr/disponibilites/demandes/'+encodeURIComponent(id), {method:'POST', body:{decision:'retirer'}});
        if (dead) return;
        options.notice?.('Demande retirée.');
      } catch (error) {
        if (dead) return;
        options.notice?.(error.message);
      } finally {
        withdrawing = false;
      }
      await load();
    }

    async function leave() {
      if (!draft.size) return true;
      const accepted = await confirm({title:'Abandonner les modifications ?', message:plural(draft.size, 'jour modifié n’est pas enregistré.', 'jours modifiés ne sont pas enregistrés.'), confirmLabel:'Abandonner', cancelLabel:'Rester'});
      if (accepted) { draft = new Map(); pendingUuid = ''; saveError = ''; conflict = false; }
      return accepted;
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control) || control.disabled) return;
      if (control.matches('[data-avp-day]')) toggle(control.dataset.avpDay);
      else if (control.matches('[data-avp-month]')) void leave().then(ok => { if (ok && data) { month = shift(data.mois, Number(control.dataset.avpMonth)); conflict = false; void load(); } });
      else if (control.matches('[data-avp-fill]')) fill();
      else if (control.matches('[data-avp-cancel]')) { draft = new Map(); pendingUuid = ''; saveError = ''; conflict = false; paint(); }
      else if (control.matches('[data-avp-save]')) void save();
      else if (control.matches('[data-avp-retry]')) { failure = ''; void (team && !people ? loadPeople().then(load) : load()); }
      else if (control.matches('[data-avp-history-retry]')) void loadHistory();
      else if (control.matches('[data-avp-withdraw]')) void withdraw(control.dataset.avpWithdraw);
    });
    on('change', event => {
      if (event.target.name === 'avp-mode') { mode = event.target.value || null; paint(); }
      else if (event.target.matches('[data-avp-person]')) {
        const chosen = Number(event.target.value) || 0, select = event.target;
        void leave().then(ok => {
          if (!ok) { select.value = person ? String(person) : ''; return; }
          person = chosen; data = null; conflict = false; setUrl(); void load();
        });
      }
    });
    // <details> toggle does not bubble: listen while capturing.
    host.addEventListener('toggle', event => {
      if (!event.target.matches?.('[data-avp-history]')) return;
      log.open = event.target.open;
      // Repainting an open <details> fires toggle again: load only what is neither shown, failed nor on its way.
      if (log.open && !log.rows && !log.error && !log.reading) void loadHistory();
    }, {capture:true, signal:events.signal});
    on('keydown', event => {
      const button = event.target.closest?.('[data-avp-day]');
      if (!button) return;
      const step = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}[event.key];
      if (step === undefined && event.key !== 'Home' && event.key !== 'End') return;
      const days = [...host.querySelectorAll('[data-avp-day]')], index = days.indexOf(button);
      const target = event.key === 'Home' ? days[0] : event.key === 'End' ? days[days.length - 1] : days[Math.min(days.length - 1, Math.max(0, index + step))];
      if (!target) return;
      event.preventDefault();
      button.tabIndex = -1; target.tabIndex = 0; target.focus();
    });
    const beforeUnload = event => { if (draft.size) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload, {signal:events.signal});

    const ready = (async () => { paint(); await loadPeople(); await load(); })();
    /** Team page (#1434): open a person's month, as a request in « Demandes en attente » asks; unsaved days are asked about first. */
    const open = (userId, wanted) => leave().then(ok => {
      if (!ok || !team) return;
      person = Number(userId) || 0; month = MONTH.test(wanted || '') ? wanted : ''; data = null; conflict = false; setUrl(); void load();
    });
    return {ready, busy:() => !!reading || !!saving, dirty:() => draft.size > 0, reload:() => load(), open, destroy() { dead = true; events.abort(); reading?.abort(); log.reading?.abort(); }};
  }

  window.TriplanNextAvailability = {mount, client, view:{esc, icon, stamp, requestItem, trips, monthLabel}};
})();
