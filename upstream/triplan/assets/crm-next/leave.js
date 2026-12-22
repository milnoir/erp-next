/* Leave (#1377): what « Mes congés » (my-leave-page.js), « RH › Congés » (leave-page.js) and the « Congés » card of an
   employee file (leave-card.js) share: the calls to triplan_next_leave, the French dates and numbers of days, the request
   form and the list of leaves with its actions. The server decides everything: the days counted, the balances and what the
   signed-in person may do with each leave (`can`). Every answer names the version it read, so the first administrator to
   answer wins and the other gets a message (409). */
(() => {
  'use strict';
  const ACTION = 'triplan_next_leave';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const number = value => new Intl.NumberFormat('fr-FR', {maximumFractionDigits:1}).format(Number(value));
  const days = value => value === null || value === undefined ? '—' : number(value)+' jour'+(Math.abs(Number(value)) >= 2 ? 's' : '');
  const day = (value, year = true) => new Date(value.slice(0, 10)+'T12:00:00').toLocaleDateString('fr-FR', {weekday:'short', day:'numeric', month:'short', ...(year ? {year:'numeric'} : {})});
  const shortDay = value => new Date(value.slice(0, 10)+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'});
  // Half days: a leave starts in the morning or the afternoon of its first day and ends after one or the other.
  const HALVES = {am:'matin', pm:'après-midi'};
  function period(row) {
    if (row.from === row.to) return day(row.from)+(row.from_half === row.to_half ? ' ('+HALVES[row.from_half]+')' : '');
    return day(row.from, row.from.slice(0, 4) !== row.to.slice(0, 4))+(row.from_half === 'pm' ? ' (après-midi)' : '')+' – '+day(row.to)+(row.to_half === 'am' ? ' (matin)' : '');
  }
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès aux congés refusé.', failed:'Congés indisponibles. Réessayez.', incomplete:'Réponse incomplète. Réessayez.'};
  const writeMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Vérifiez la liste avant de réessayer.'};

  /** call(operation, values, {write, file, signal}): the values of a change travel as one JSON text. */
  function client(transport) {
    return async (operation, values = {}, {write = false, file = null, signal} = {}) => {
      const input = {operation, ...values};
      if (input.values && typeof input.values === 'object') input.values = JSON.stringify(input.values);
      let body = input;
      if (file) { body = new FormData(); Object.entries(input).forEach(([key, value]) => body.set(key, String(value))); body.set('file', file, file.name); }
      return (transport || window.CrmNextTransport).read(ACTION, body, signal, 'POST', {write, object:true, messages:write ? writeMessages : messages, timeout:60000});
    };
  }
  const problem = error => error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
  // Checked here too: a file over the server's post size would arrive without its form, refused as an expired session.
  const fileProblem = file => !/\.(pdf|jpe?g|png)$/i.test(file.name) ? 'Certificat : PDF, JPG ou PNG.' : file.size <= 0 || file.size > 10 * 1024 * 1024 ? 'Certificat : 10 Mo au maximum.' : '';
  const ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

  function metrics(balance) {
    const allowance = balance.allowance, items = [['Solde', days(balance.balance), balance.balance === null ? 'à régler' : '']];
    if (balance.start) items.push(['Solde de départ', days(balance.start.days), 'au '+shortDay(balance.start.date)]);
    else {
      items.push(['Droit de l’année', days(allowance.days), allowance.source === 'manual' ? 'fixé par un administrateur' : allowance.source === 'freelance' ? 'contrat Freelance' : allowance.days !== null && allowance.months < 12 ? allowance.months+' mois sur 12' : '']);
      if (balance.carry !== null) items.push(['Reportés de '+(balance.year - 1), days(balance.carry)]);
    }
    items.push(['Pris ou approuvés', days(balance.used)], ['En attente', days(balance.pending)]);
    return '<dl class="al-metrics tpp-metrics lv-metrics">'+items.map(([label, value, note]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+(note ? '<small>'+esc(note)+'</small>' : '')+'</dd></div>').join('')+'</dl>';
  }

  // A date being typed goes through years such as 0002: not a date to count or to send yet.
  const complete = value => value >= '2000';
  /** The half days of the dates. One day: the whole day, the morning or the afternoon. */
  function halfFields(state, disabled = '') {
    const single = state.from && state.from === state.to, option = (value, label, current) => '<option value="'+value+'"'+(value === current ? ' selected' : '')+'>'+label+'</option>';
    return single
      ? '<label class="field">Durée<select name="single"'+disabled+'>'+[['day', 'Journée'], ['am', 'Matin'], ['pm', 'Après-midi']].map(([value, label]) => option(value, label, state.from_half === state.to_half ? state.from_half : 'day')).join('')+'</select></label>'
      : '<label class="field">Premier jour<select name="from_half"'+disabled+'>'+option('am', 'Journée', state.from_half)+option('pm', 'Après-midi', state.from_half)+'</select></label>'
        +'<label class="field">Dernier jour<select name="to_half"'+disabled+'>'+option('pm', 'Journée', state.to_half)+option('am', 'Matin', state.to_half)+'</select></label>';
  }
  function dateFields(state, {min = '', max = '', disabled = ''} = {}) {
    const limits = (min ? ' min="'+esc(min)+'"' : '')+(max ? ' max="'+esc(max)+'"' : '');
    return '<label class="field">Du<input type="date" name="from" required value="'+esc(state.from)+'"'+limits+disabled+'></label>'
      +'<label class="field">Au<input type="date" name="to" required value="'+esc(state.to)+'"'+limits+disabled+'></label><div class="lv-halves" data-lv-halves>'+halfFields(state, disabled)+'</div>';
  }
  /**
   * Reads one date control of `host` into the state; the other date and the half days follow. The date itself is never
   * drawn again: Chrome reports every digit typed, and a new input would start over at its first part. The other one is
   * a new input, so the shared date picker (controls.js) opens on its new month.
   */
  function readDate(host, state, input) {
    const single = () => !!state.from && state.from === state.to, before = single();
    if (input.name === 'single') { state.from_half = input.value === 'pm' ? 'pm' : 'am'; state.to_half = input.value === 'am' ? 'am' : 'pm'; return; }
    if (input.name === 'from_half' || input.name === 'to_half') { state[input.name] = input.value; return; }
    const fill = input.name === 'from' && complete(input.value) && (!state.to || state.to < input.value);
    state[input.name] = input.value;
    if (fill) {
      state.to = input.value;
      const old = host.querySelector('[name="to"]'), next = old.cloneNode();
      next.setAttribute('value', state.to); next.value = state.to; old.replaceWith(next);
    }
    if (before === single()) return;
    state.from_half = 'am'; state.to_half = 'pm';
    host.querySelector('[data-lv-halves]').innerHTML = halfFields(state);
  }
  const span = state => ({from:state.from, from_half:state.from_half, to:state.to, to_half:state.to_half});

  // More paid days than are left (D-30). The other requests still waiting are counted, and named.
  const excess = row => 'Dépasse le solde '+row.year+' de '+days(-row.after)+(row.pending > 0 ? ', en comptant les autres demandes en attente ('+days(row.pending)+')' : '')+'.';

  /**
   * The request form: the person's own, or an administrator's entry for someone (options.people). It reads the server's
   * count and balance while the dates change. options: call, notice, today, data() → {kinds, events}, saved(leave),
   * changed() when a refusal or an uncertain answer asks for a fresh list.
   */
  function form(host, options) {
    const call = options.call, admin = !!options.people, events = new AbortController();
    const blank = () => ({user_id:'', kind:'paye', event:'', from:'', from_half:'am', to:'', to_half:'pm', reason:'', granted:'', uuid:uuid()});
    let state = blank(), file = null, preview = null, previewError = '', reading = null, timer = 0, busy = false, error = '', dead = false;
    const q = selector => host.querySelector(selector), special = () => state.kind === 'special';
    const dirty = () => !!(state.from || state.to || state.reason || state.event || state.user_id || file);

    function advice() {
      if (previewError) return '<p class="al-notice is-error">'+esc(previewError)+'</p>';
      if (!preview) return '';
      const lines = [], warn = text => '<p class="lv-warn">'+icon('triangle-exclamation')+'<span>'+text+'</span></p>';
      if (!preview.weekdays.length) return warn('Les jours décomptés ne sont pas encore réglés : '+(admin ? 'choisissez-les dans les réglages.' : 'un administrateur doit les choisir avant votre demande.'));
      lines.push('<p class="lv-count"><strong>'+esc(days(preview.days))+'</strong> décompté'+(preview.days >= 2 ? 's' : '')+'</p>');
      if (preview.holidays.length) lines.push('<p class="al-note">'+esc((preview.holidays.length > 1 ? 'Jours fériés non décomptés : ' : 'Jour férié non décompté : ')+preview.holidays.map(row => row.name+' ('+day(row.date, false)+(row.provisional ? ', date à confirmer' : '')+')').join(', '))+'</p>');
      for (const row of preview.balances) lines.push('<p class="al-note">'+(row.balance === null ? 'Solde '+row.year+' : à régler.' : 'Solde '+row.year+' : '+esc(days(row.balance))+(row.pending > 0 ? ', dont '+esc(days(row.pending))+' en attente' : '')+'. Après ce congé : <strong>'+esc(days(row.after))+'</strong>.')+'</p>');
      if (preview.clash) lines.push('<p class="al-notice is-error">Un congé existe déjà à ces dates : '+esc(shortDay(preview.clash.from)+' – '+shortDay(preview.clash.to))+'.</p>');
      for (const row of preview.over) lines.push(warn(esc(excess(row))+' '+(admin ? 'Vous pouvez quand même l’enregistrer.' : 'Vous pouvez quand même envoyer la demande : un administrateur décidera.')));
      return lines.join('');
    }

    function fields() {
      const data = options.data(), off = busy ? ' disabled' : '', option = (value, label, current) => '<option value="'+esc(value)+'"'+(String(value) === String(current) ? ' selected' : '')+'>'+esc(label)+'</option>';
      const other = special() && !state.event;
      return (admin ? '<label class="field">Personne<select name="user_id" required'+off+'><option value="">Choisir…</option>'+options.people().map(row => option(row.id, row.name, state.user_id)).join('')+'</select></label>' : '')
        +'<label class="field">Type<select name="kind"'+off+'>'+Object.entries(data.kinds).map(([value, label]) => option(value, label, state.kind)).join('')+'</select></label>'
        +(special() ? '<label class="field">Événement<select name="event"'+off+'>'+option('', 'Autre événement', state.event)+data.events.map(row => option(row.id, row.label+' ('+days(row.days)+')', state.event)).join('')+'</select></label>' : '')
        +dateFields(state, {disabled:off})
        +(admin && special() ? '<label class="field">Jours accordés<input name="granted" inputmode="decimal" autocomplete="off" maxlength="6" value="'+esc(state.granted)+'" placeholder="'+esc(suggested())+'"'+off+'></label>' : '')
        +'<label class="field al-wide">'+(other ? 'Quel événement ?' : 'Motif (facultatif)')+'<textarea name="reason" rows="2" maxlength="500"'+(other ? ' required' : '')+off+'>'+esc(state.reason)+'</textarea></label>'
        +(state.kind === 'maladie' ? '<label class="field al-wide">Certificat médical (facultatif)<input type="file" name="file" accept="'+ACCEPT+'"'+off+'><span class="field-hint">PDF, JPG ou PNG, 10 Mo maximum. Peut être ajouté plus tard ; seuls les administrateurs l’ouvrent.</span></label>' : '');
    }
    const suggested = () => { const event = options.data().events.find(row => row.id === state.event); return event ? number(event.days) : preview?.days ? number(preview.days) : ''; };

    function paint() {
      if (dead) return;
      const focus = host.contains(document.activeElement) ? document.activeElement.name : '';
      host.innerHTML = '<form class="al-form" data-lv-form novalidate><div class="lv-dates">'+fields()+'</div><div class="lv-preview" aria-live="polite" data-lv-preview>'+advice()+'</div>'
        +(error ? '<p class="al-notice is-error" role="alert">'+esc(error)+'</p>' : '')
        +'<div class="al-actions"><button type="submit" class="button primary"'+(busy ? ' disabled' : '')+'>'+icon(admin ? 'floppy-disk' : 'paper-plane')+(busy ? 'Envoi…' : admin ? 'Enregistrer le congé' : 'Envoyer la demande')+'</button>'
        +(options.cancel ? '<button type="button" class="button" data-lv-close'+(busy ? ' disabled' : '')+'>Fermer</button>' : '')+'</div></form>';
      // A chosen file survives the redraws that follow the dates.
      const input = q('[name="file"]');
      if (input && file && typeof DataTransfer === 'function') { const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files; }
      if (focus) q('[name="'+focus+'"]')?.focus({preventScroll:true});
    }
    const paintAdvice = () => { const place = q('[data-lv-preview]'); if (place) place.innerHTML = advice(); const granted = q('[name="granted"]'); if (granted) granted.placeholder = suggested(); };

    function ask() {
      clearTimeout(timer); reading?.abort(); reading = null; preview = null; previewError = '';
      if (!complete(state.from) || !complete(state.to) || (admin && !state.user_id)) { paintAdvice(); return; }
      if (state.to < state.from) { previewError = 'La date de fin précède la date de début.'; paintAdvice(); return; }
      timer = setTimeout(async () => {
        const request = reading = new AbortController();
        try { const next = await call('preview', {...(admin ? {user_id:state.user_id} : {}), values:{kind:state.kind, event:state.event, ...span(state)}}, {signal:request.signal}); if (dead || reading !== request) return; preview = next; }
        catch (failure) { if (dead || reading !== request) return; previewError = problem(failure); }
        reading = null; paintAdvice();
      }, options.delay ?? 250);
    }

    function read(input) {
      if (['from', 'to', 'single', 'from_half', 'to_half'].includes(input.name)) { readDate(host, state, input); ask(); return; }
      if (input.name === 'file') { file = input.files[0] || null; return; }
      if (!(input.name in state)) return;
      state[input.name] = input.value;
      if (input.name === 'kind') { if (!special()) { state.event = ''; state.granted = ''; } if (state.kind !== 'maladie') file = null; }
      if (['kind', 'event'].includes(input.name)) paint();
      if (['kind', 'event', 'user_id'].includes(input.name)) ask();
    }

    async function submit() {
      if (busy) return;
      const invalid = admin && !state.user_id ? ['user_id', 'Choisissez la personne.'] : !complete(state.from) ? ['from', 'Indiquez le premier jour.'] : !complete(state.to) ? ['to', 'Indiquez le dernier jour.'] : state.to < state.from ? ['to', 'La date de fin précède la date de début.']
        : special() && !state.event && !state.reason.trim() ? ['reason', 'Indiquez l’événement familial.'] : file && fileProblem(file) ? ['file', fileProblem(file)] : null;
      if (invalid) { error = invalid[1]; paint(); q('[name="'+invalid[0]+'"]')?.focus(); return; }
      busy = true; error = ''; paint();
      try {
        const leave = await call('create', {...(admin ? {user_id:state.user_id} : {}), uuid:state.uuid, values:{kind:state.kind, event:state.event, ...span(state), reason:state.reason, ...(admin ? {granted:state.granted} : {})}}, {write:true, file});
        if (dead) return;
        clearTimeout(timer); reading?.abort(); reading = null; state = blank(); file = null; preview = null; previewError = ''; busy = false; paint();
        options.notice?.(admin ? 'Congé enregistré.' : 'Demande envoyée.');
        options.saved?.(leave);
      } catch (failure) {
        if (dead) return;
        // Refused for what is already recorded: nothing was sent, so the next try is a request of its own.
        if (failure.status === 409) state.uuid = uuid();
        busy = false; error = problem(failure); paint();
        if (failure.status === 409 || failure.uncertain) options.changed?.();
      }
    }

    host.addEventListener('input', event => { if (['reason', 'granted'].includes(event.target.name)) read(event.target); }, {signal:events.signal});
    host.addEventListener('change', event => { if (!['reason', 'granted'].includes(event.target.name)) read(event.target); }, {signal:events.signal});
    host.addEventListener('submit', event => { event.preventDefault(); void submit(); }, {signal:events.signal});
    host.addEventListener('click', event => { if (event.target.closest('[data-lv-close]')) options.cancel(); }, {signal:events.signal});
    paint();
    return {refresh() { if (!dirty() && !busy && !host.contains(document.activeElement)) paint(); else ask(); }, dirty, busy:() => busy, focus() { q('select, input')?.focus(); }, destroy() { dead = true; clearTimeout(timer); reading?.abort(); events.abort(); }};
  }

  const TONES = {en_attente:['is-waiting', 'hourglass-half'], approuve:['is-approved', 'circle-check'], refuse:['is-refused', 'circle-xmark'], retire:['is-closed', 'rotate-left'], annule:['is-closed', 'ban']};
  const badge = (tone, glyph, label) => '<span class="badge lv-badge '+tone+'">'+icon(glyph)+esc(label)+'</span>';
  const STEPS = {demande:'Demande', saisi:'Enregistré par un administrateur', approuve:'Approuvé', refuse:'Refusé', retire:'Demande retirée', annulation_demandee:'Annulation demandée', annulation_refusee:'Annulation refusée', annule:'Annulé', raccourci:'Raccourci', certificat:'Certificat ajouté'};
  const moment = value => new Date(value).toLocaleString('fr-FR', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});

  /**
   * The list of leaves with what the viewer may do with each. options: call, notice, confirm, who (show the name), empty,
   * changed(leave) after a write or a refusal that asks for a fresh read, highlight (a leave id from the bell).
   */
  function list(host, options) {
    const call = options.call, confirm = options.confirm || (spec => window.CrmConfirm.open(spec)), events = new AbortController();
    let rows = [], busy = 0, open = 0, draft = null, granted = {}, errors = {}, dead = false;
    const q = selector => host.querySelector(selector);

    function actions(row) {
      const off = busy ? ' disabled' : '', act = (name, label, glyph, tone = '') => '<button type="button" class="button'+tone+'" data-lv-act="'+name+'" data-lv-for="'+row.id+'"'+off+'>'+icon(glyph)+esc(label)+'</button>', out = [];
      if (row.can.decide) out.push((row.kind === 'special' ? '<label class="lv-granted">Jours accordés <input data-lv-granted="'+row.id+'" inputmode="decimal" autocomplete="off" maxlength="6" value="'+esc(granted[row.id] ?? number(row.event_days ?? row.days))+'"'+off+'></label>' : '')+act('refuse', 'Refuser', 'xmark')+act('approve', 'Approuver', 'check', ' primary'));
      if (row.can.answer_cancel) out.push(act('refuse_cancel', 'Refuser l’annulation', 'xmark')+act('accept_cancel', 'Accepter l’annulation', 'check', ' primary'));
      else if (row.can.change) out.push(act('shorten', 'Raccourcir', 'scissors')+act('cancel', 'Annuler le congé', 'ban'));
      if (row.can.withdraw) out.push(act('withdraw', 'Retirer la demande', 'rotate-left'));
      if (row.can.ask_cancel) out.push(act('ask_cancel', 'Demander l’annulation', 'ban'));
      if (row.can.certificate) out.push('<label class="button lv-file'+(busy ? ' is-disabled' : '')+'">'+icon('paperclip')+(row.certificate ? 'Remplacer le certificat' : 'Ajouter le certificat')+'<input type="file" class="visually-hidden" data-lv-certificate="'+row.id+'" accept="'+ACCEPT+'"'+off+'></label>');
      return out.length ? '<div class="lv-actions">'+out.join('')+'</div>' : '';
    }

    function item(row) {
      const [tone, glyph] = TONES[row.status] || TONES.annule, facts = [];
      if (row.kind === 'special') facts.push(esc(row.event || 'Autre événement')+(row.granted !== null ? ' · '+esc(days(row.granted))+' accordé'+(row.granted >= 2 ? 's' : '') : row.event_days !== null ? ' · '+esc(days(row.event_days))+' prévu'+(row.event_days >= 2 ? 's' : '') : ''));
      if (row.reason) facts.push('« '+esc(row.reason)+' »');
      if (row.certificate === false) facts.push('Sans certificat');
      else if (row.certificate) facts.push(row.certificate.url ? '<a href="'+esc(row.certificate.url)+'">'+icon('paperclip')+esc(row.certificate.name)+'</a>' : 'Certificat ajouté le '+esc(shortDay(row.certificate.added)));
      if (options.who && row.can.withdraw) facts.push('Votre propre demande : un autre administrateur doit répondre.');
      return '<li class="lv-item'+(options.highlight === row.id ? ' is-target' : '')+'" data-lv-item="'+row.id+'" tabindex="-1"><div class="lv-line">'+(options.who ? '<strong>'+esc(row.user.name)+'</strong>' : '')+'<span'+(options.who ? '' : ' class="lv-kind"')+'>'+esc(row.kind_label)+'</span>'
        +badge(tone, glyph, row.status_label)+(row.cancellation === 'demandee' ? badge('is-waiting', 'hourglass-half', 'Annulation demandée') : row.cancellation === 'refusee' ? badge('is-refused', 'circle-xmark', 'Annulation refusée') : '')+'</div>'
        +'<p class="lv-when">'+esc(period(row))+' · <strong>'+esc(days(row.days))+'</strong></p>'+facts.map(text => '<p class="lv-fact">'+text+'</p>').join('')
        +(row.over || []).map(year => '<p class="lv-warn">'+icon('triangle-exclamation')+'<span>'+esc(excess(year))+'</span></p>').join('')
        +(errors[row.id] ? '<p class="al-notice is-error" role="alert">'+esc(errors[row.id])+'</p>' : '')+(open === row.id ? shortenForm(row) : '')
        +'<div class="lv-foot"><details class="lv-history"><summary>Historique</summary><ol>'+row.history.map(step => '<li>'+esc(STEPS[step.action] || step.action)+' · '+esc(step.by)+' · '+esc(moment(step.at))+(step.detail ? ' · avant : '+esc(step.detail) : '')+'</li>').join('')+'</ol></details>'+(open === row.id ? '' : actions(row))+'</div></li>';
    }
    const shortenForm = row => '<form class="lv-shorten" data-lv-shorten="'+row.id+'" novalidate><div class="lv-dates">'+dateFields(draft, {min:row.from, max:row.to, disabled:busy ? ' disabled' : ''})+'</div>'
      +'<div class="lv-actions"><button type="button" class="button" data-lv-act="close" data-lv-for="'+row.id+'"'+(busy ? ' disabled' : '')+'>Fermer</button><button type="submit" class="button primary"'+(busy ? ' disabled' : '')+'>'+icon('check')+'Enregistrer les nouvelles dates</button></div></form>';

    function paint() {
      if (dead) return;
      const focus = host.contains(document.activeElement) ? document.activeElement : null, opened = [...host.querySelectorAll('.lv-history[open]')].map(node => node.closest('[data-lv-item]').dataset.lvItem);
      const place = focus?.closest('[data-lv-item]')?.dataset.lvItem, key = !focus ? '' : focus.dataset.lvAct ? '[data-lv-act="'+focus.dataset.lvAct+'"][data-lv-for="'+focus.dataset.lvFor+'"]' : focus.dataset.lvGranted ? '[data-lv-granted="'+focus.dataset.lvGranted+'"]' : focus.name ? '[name="'+focus.name+'"]' : '';
      host.innerHTML = rows.length ? '<ol class="lv-list">'+rows.map(item).join('')+'</ol>' : '<p class="al-note">'+esc(options.empty)+'</p>';
      opened.forEach(id => { const node = q('[data-lv-item="'+id+'"] .lv-history'); if (node) node.open = true; });
      if (focus) ((key && !q(key)?.disabled && q(key)) || q('[data-lv-item="'+place+'"]') || host.closest('section')?.querySelector('h2'))?.focus({preventScroll:true});
    }

    const DONE = {approve:'Congé approuvé.', refuse:'Demande refusée.', withdraw:'Demande retirée.', ask_cancel:'Demande d’annulation envoyée.', accept_cancel:'Annulation acceptée : les jours reviennent.', refuse_cancel:'Annulation refusée : le congé reste.', cancel:'Congé annulé : les jours reviennent.', shorten:'Congé raccourci.', certificate:'Certificat ajouté.'};
    const QUESTIONS = {
      refuse:row => ({title:'Refuser cette demande ?', message:row.user.name+' recevra un avis.', confirmLabel:'Refuser', danger:true}),
      withdraw:() => ({title:'Retirer votre demande ?', message:'Elle ne sera plus examinée.', confirmLabel:'Retirer', danger:true}),
      ask_cancel:() => ({title:'Demander l’annulation ?', message:'Le congé reste approuvé jusqu’à la réponse d’un administrateur.', confirmLabel:'Demander l’annulation'}),
      cancel:row => ({title:'Annuler ce congé ?', message:row.user.name+' recevra un avis et ses jours reviennent.', confirmLabel:'Annuler le congé', cancelLabel:'Retour', danger:true}),
      approve:row => (row.over || []).length ? {title:row.over.some(year => year.balance < year.days) ? 'Approuver malgré le solde ?' : 'Approuver cette demande ?', confirmLabel:'Approuver',
        message:row.over.map(year => 'Le solde '+year.year+' de '+row.user.name+' passera à '+days(year.balance - year.days)+(year.pending > 0 ? ', puis à '+days(year.after)+' si ses autres demandes sont approuvées' : '')+'.').join(' ')} : null,
    };

    async function act(row, operation, values = {}, file = null) {
      if (busy) return;
      const spec = QUESTIONS[operation]?.(row);
      if (spec && !await confirm({...spec, details:[{label:'Congé', value:row.kind_label+', '+period(row)}, {label:'Jours', value:days(row.days)}]})) return;
      if (busy || dead) return;
      busy = row.id; delete errors[row.id]; paint();
      let next = null;
      try { next = await call(operation, {leave_id:row.id, version:row.version, ...values}, {write:true, file}); if (dead) return; }
      catch (failure) { if (dead) return; errors[row.id] = problem(failure); busy = 0; paint(); if (failure.status === 409 || failure.uncertain) { options.notice?.(errors[row.id]); options.changed?.(null); } return; }
      busy = 0; open = 0; draft = null; delete granted[row.id];
      rows = rows.map(other => other.id === next.id ? next : other); paint();
      options.notice?.(DONE[operation]); options.changed?.(next);
    }

    host.addEventListener('click', event => {
      const control = event.target.closest('[data-lv-act]');
      if (!control || control.disabled) return;
      const row = rows.find(other => other.id === Number(control.dataset.lvFor)), name = control.dataset.lvAct;
      if (!row) return;
      if (name === 'shorten') { open = row.id; draft = span(row); delete errors[row.id]; paint(); q('[data-lv-shorten] [name="to"]')?.focus(); return; }
      if (name === 'close') { open = 0; draft = null; delete errors[row.id]; paint(); q('[data-lv-act="shorten"][data-lv-for="'+row.id+'"]')?.focus(); return; }
      void act(row, name, name === 'approve' && row.kind === 'special' ? {granted:q('[data-lv-granted="'+row.id+'"]')?.value ?? ''} : {});
    }, {signal:events.signal});
    host.addEventListener('input', event => { if (event.target.dataset.lvGranted) granted[event.target.dataset.lvGranted] = event.target.value; }, {signal:events.signal});
    host.addEventListener('change', event => {
      const input = event.target;
      if (input.closest('[data-lv-shorten]')) { readDate(input.closest('[data-lv-shorten]'), draft, input); return; }
      if (!input.dataset.lvCertificate || !input.files[0]) return;
      const row = rows.find(other => other.id === Number(input.dataset.lvCertificate)), file = input.files[0];
      if (fileProblem(file)) { errors[row.id] = fileProblem(file); paint(); return; }
      void act(row, 'certificate', {}, file);
    }, {signal:events.signal});
    host.addEventListener('submit', event => { event.preventDefault(); const row = rows.find(other => other.id === open); if (row) void act(row, 'shorten', {values:span(draft)}); }, {signal:events.signal});
    return {show(next) { rows = next; if (open && !rows.some(row => row.id === open && row.can.change)) { open = 0; draft = null; } Object.keys(granted).forEach(id => { if (!rows.some(row => String(row.id) === id && row.can.decide)) delete granted[id]; }); paint(); }, busy:() => !!busy, dirty:() => !!open || Object.keys(granted).length > 0,
      reveal(id) { const node = q('[data-lv-item="'+id+'"]'); node?.scrollIntoView({block:'center'}); node?.focus({preventScroll:true}); return !!node; }, destroy() { dead = true; events.abort(); }};
  }

  /** The year switch of both pages: from 2020 to next year. */
  const years = (year, today) => '<div class="tpp-month" role="group" aria-label="Année"><button type="button" class="button icon-only" data-lv-year="-1" aria-label="Année précédente"'+(year <= 2020 ? ' disabled' : '')+'>'+icon('chevron-left')+'</button>'
    +'<h2 class="lv-year" aria-live="polite">'+year+'</h2><button type="button" class="button icon-only" data-lv-year="1" aria-label="Année suivante"'+(year > today ? ' disabled' : '')+'>'+icon('chevron-right')+'</button></div>';
  const skeleton = label => '<div aria-hidden="true"><span class="skeleton-bar" style="width:60%"></span><span class="skeleton-bar" style="width:40%"></span></div><p class="visually-hidden" role="status">'+esc(label)+'</p>';
  const failed = message => '<p class="al-notice is-error" role="alert">'+esc(message)+' <button type="button" class="button compact" data-lv-retry>Réessayer</button></p>';
  const wantedYear = value => /^20\d\d$/.test(String(value || '')) ? Number(value) : new Date().getFullYear();

  window.TriplanNextLeave = {client, form, list, metrics, problem, view:{esc, icon, number, days, day, shortDay, period, years, skeleton, failed, wantedYear}};
})();
