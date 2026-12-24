/* « Doublons clients » in CRM Next (#638): the classic DRY / Recovery page over the unchanged
   data_recovery_client_duplicates endpoint (ClientContactDuplicateRecovery). The analysis (distance, email and
   phone, confidence levels), the comparison that reserves both contacts for 3 minutes, the merge or the ignored
   pair with its retry receipt, the archived history and its restoration. Full width: the comparison holds its
   own pair reservation, not a record lease, so it is not a record of the collection/workspace split. */
(() => {
  'use strict';
  const ACTION = 'data_recovery_client_duplicates', PAGE_SIZE = 20, PRESENCE_MS = 20000;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const number = value => Number(value || 0).toLocaleString('fr-FR');
  const plural = (count, word, many = word+'s') => number(count)+' '+(Number(count) > 1 ? many : word);
  const fullName = contact => (String(contact?.first_name || '')+' '+String(contact?.last_name || '')).trim() || 'Sans nom';
  const LEVELS = {high:'Très probable', medium:'Probable', low:'À vérifier'}, RANK = {high:0, medium:1, low:2};
  const COUNTED = {high:['très probable','très probables'], medium:['probable','probables'], low:['à vérifier','à vérifier']};
  // Reports from before confidence levels only carried name/email flags.
  const levelOf = match => match?.level || (match?.names ? 'medium' : 'low');
  const gap = value => Number(value) === 0 ? 'identique' : plural(value, 'écart');
  function reason(match) {
    const parts = [];
    if (match.names) parts.push('Prénom '+gap(match.first_distance)+' · nom '+gap(match.last_distance));
    else if (match.swapped) parts.push('Prénom et nom inversés');
    else if (match.first_distance !== null && match.first_distance !== undefined) parts.push('Même prénom ('+gap(match.first_distance)+'), nom différent');
    else parts.push('Nom manquant sur une fiche');
    if (match.email) parts.push(Number(match.email_distance) === 0 ? 'même email' : 'email proche ('+gap(match.email_distance)+')');
    if (match.phone) parts.push('même téléphone');
    return parts.join(' · ');
  }
  const DISTANCES = [['0','0 — identique'],['1','1 — une différence'],['2','2 — deux différences'],['3','3 — trois différences']];
  const CHANNELS = {
    on:'Un même email ou téléphone rend une paire plus probable, sans suffire seul : un client réserve souvent pour d’autres.',
    off:'Seuls le prénom et le nom sont comparés ; chacun doit respecter la distance choisie.'
  };
  // The archived « before » snapshot, as the classic history shows it.
  const OLD_FIELDS = [['first_name','Prénom'],['last_name','Nom'],['email','Email'],['email_not_owner','Non-propriétaire de l’email'],['status','Statut'],
    ['phone','Téléphone'],['country_code','Pays / indicatif'],['gender','Genre'],['birthday','Date de naissance'],['cin','CIN'],['city','Ville'],
    ['address','Adresse'],['zip_code','Code postal'],['utm_src','Source UTM'],['notes','Notes'],['blacklist','Blacklist'],['blacklist_reason','Raison blacklist'],['linked_user_id','Compte lié']];
  const shown = (raw, boolean) => boolean || typeof raw === 'boolean' ? (raw ? 'Oui' : 'Non') : String(raw ?? '').trim() || 'Non renseigné';
  const time = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? String(value ?? '') : date.toLocaleString('fr-FR'); };
  const randomTab = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
  const segments = (...args) => window.TriplanSegments?.html(...args) || '';
  // The shared empty state; its button is the page's own (an unknown data-action reaches the app's global handler).
  const emptyState = ({title, detail = '', glyph = 'user-group', clear = false}) => '<div class="empty-state" role="status"><span class="empty-symbol">'+icon(glyph)+'</span><strong>'+esc(title)+'</strong>'
    +(detail ? '<p>'+esc(detail)+'</p>' : '')+(clear ? '<button type="button" class="button soft" data-dry-clear>Effacer les filtres</button>' : '')+'</div>';

  function mount(host, options = {}) {
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const tabId = options.tabId || randomTab();
    const events = new AbortController(), signal = events.signal;
    let contacts = new Map(), pairs = [], clients = 0, distance = 1, testEmail = true, page = 0, busy = false, loaded = false, active = null;
    let reservations = new Map(), revision = '', refreshNeeded = false, polling = false, stopped = false, generation = 0, destroyed = false, timer = 0;
    let view = 'pairs', historyLoaded = false, historyStale = false, historyBusy = false, historyPage = 1, historyPages = 0, historyItems = [], historySummary = '', writing = false;
    // The candidate chosen in each row, the reservation lists already read and the opened history details survive re-renders.
    const selected = new Map(), bookings = new Map(), opened = new Set(), names = new Map();

    async function request(mode, values = {}) {
      if (options.request) return options.request(mode, {tab_id:tabId, ...values});
      const config = window.TriplanNextConfig || {};
      const body = new URLSearchParams({action:ACTION, nonce:config.nonce || '', mode, tab_id:tabId, ...values});
      const controller = mode === 'presence' ? new AbortController() : null, abort = controller ? setTimeout(() => controller.abort(), 10000) : 0;
      try {
        const response = await fetch(config.ajaxUrl || '/wp-admin/admin-ajax.php', {method:'POST', credentials:'same-origin', body, ...(controller ? {signal:controller.signal} : {})});
        let json = null;
        try { json = await response.json(); } catch {}
        if (!json?.success) { const error = new Error(json?.data?.message || 'Le traitement a échoué. Réessayez.'); error.code = json?.data?.code; throw error; }
        return json.data;
      } finally { clearTimeout(abort); }
    }

    host.innerHTML = '<div class="dry-page">'
      + '<div class="dry-toolbar page-toolbar">'+segments('Vue', [['pairs','Analyse'],['history','Historique']], 'pairs', {attribute:'data-dry-view', className:'dry-views'})+'</div>'
      + '<section class="dry-pane" data-dry-pane="pairs" aria-label="Analyse des doublons clients">'
      + '<div class="card dry-settings"><div class="dry-settings-row">'
      + '<label class="field dry-distance"><span>Distance maximale</span><select data-dry-distance aria-describedby="dry-help-distance">'
      + DISTANCES.map(([value, label]) => '<option value="'+value+'"'+(value === '1' ? ' selected' : '')+'>'+esc(label)+'</option>').join('')+'</select></label>'
      + '<label class="dry-switch"><input class="crm-toggle" role="switch" type="checkbox" checked data-dry-channels aria-describedby="dry-help-channels"><span>Email et téléphone</span></label>'
      + '<button type="button" class="button primary" data-dry-run>'+icon('magnifying-glass')+'Lancer l’analyse</button></div>'
      + '<details class="dry-help"><summary>Règles de détection</summary>'
      + '<p id="dry-help-distance">Une différence = un caractère ajouté, supprimé ou remplacé. Le prénom et le nom doivent chacun respecter ce seuil ; accents, espaces, tirets et majuscules sont ignorés. Un champ vide ne correspond jamais.</p>'
      + '<p id="dry-help-channels" data-dry-channels-help>'+esc(CHANNELS.on)+'</p>'
      + '<p>« Comparer » réserve les deux contacts pour vous. La réservation se renouvelle pendant la vérification et se libère à la fermeture ou à l’enregistrement, ou après 3 minutes sans connexion.</p></details></div>'
      + '<p class="dry-message" data-dry-status role="status" aria-live="polite" hidden></p>'
      + '<p class="dry-message" data-dry-sync role="status" aria-live="polite" hidden></p>'
      + '<div class="dry-intro" data-dry-intro>'+emptyState({title:'Aucune analyse', detail:'Comparez les contacts ayant au moins un lead confirmé, en cours ou terminé. L’analyse ne modifie aucune donnée.'})+'</div>'
      + '<div class="dry-loading" data-dry-loading aria-hidden="true" hidden>'+'<div class="dry-group dry-skeleton"><span class="skeleton-bar" style="width:38%"></span><span class="skeleton-bar" style="width:62%"></span><span class="skeleton-bar" style="width:24%"></span></div>'.repeat(3)+'</div>'
      + '<div class="dry-results" data-dry-workspace hidden><div class="dry-results-head"><p class="dry-summary" data-dry-summary></p><div class="dry-filters">'
      + '<label class="field dry-search"><span class="sr-only">Rechercher un nom, un email, un téléphone ou un ID</span><input type="search" data-dry-search placeholder="Nom, email, téléphone ou ID" autocomplete="off"></label>'
      + '<label class="field dry-level-filter"><span class="sr-only">Niveau</span><select data-dry-level><option value="">Tous les niveaux</option>'
      + Object.entries(LEVELS).map(([key, label]) => '<option value="'+key+'">'+label+'</option>').join('')+'</select></label></div></div>'
      + '<ul class="dry-groups" data-dry-rows aria-label="Clients et doublons potentiels"></ul><div data-dry-empty hidden></div>'
      + '<footer class="dry-pager"><button type="button" class="icon-button" data-dry-previous aria-label="Page précédente">'+icon('chevron-left')+'</button><span data-dry-page aria-live="polite"></span>'
      + '<button type="button" class="icon-button" data-dry-next aria-label="Page suivante">'+icon('chevron-right')+'</button></footer></div></section>'
      + '<section class="dry-pane" data-dry-pane="history" aria-label="Historique des fusions et des paires ignorées" hidden>'
      + '<form class="card dry-history-filters" data-dry-history-form><div class="dry-settings-row">'
      + '<label class="field"><span>Action</span><select data-dry-history-decision><option value="">Toutes les actions</option><option value="merge">Fusions</option><option value="ignore">Paires ignorées</option></select></label>'
      + '<label class="field dry-search"><span>Nom, email, ID ou auteur</span><input type="search" maxlength="200" data-dry-history-search></label>'
      + '<button type="submit" class="button">'+icon('magnifying-glass')+'Rechercher</button></div>'
      + '<p class="field-hint">Les détails sont ceux des deux contacts avant l’action. Les anciennes actions de la fiche contact n’ont pas d’archive détaillée.</p></form>'
      + '<p class="dry-message" data-dry-history-status role="status" aria-live="polite" tabindex="-1"></p>'
      + '<ul class="dry-history" data-dry-history-rows aria-label="Actions archivées"></ul>'
      + '<footer class="dry-pager"><button type="button" class="icon-button" data-dry-history-previous aria-label="Page précédente">'+icon('chevron-left')+'</button><span data-dry-history-page aria-live="polite"></span>'
      + '<button type="button" class="icon-button" data-dry-history-next aria-label="Page suivante">'+icon('chevron-right')+'</button></footer></section></div>';
    window.TriplanSegments?.mount(host);
    const el = key => host.querySelector('[data-dry-'+key+']');
    const pane = el('pane="pairs"'), historyPane = el('pane="history"');
    // The first selector that matches wins; run() has restored the controls by then.
    const focusLater = (...selectors) => setTimeout(() => { if (!destroyed) selectors.map(selector => host.querySelector(selector)).find(Boolean)?.focus(); }, 0);
    const say = (node, text, tone = '') => { node.textContent = text; node.hidden = !text; node.dataset.tone = tone; };
    const message = (text, error = false) => say(el('status'), text, error ? 'error' : '');
    const syncMessage = (text, error = false) => say(el('sync'), text, error ? 'error' : '');
    const historyStatus = (text, error = false) => { const node = el('history-status'); node.textContent = text; node.dataset.tone = error ? 'error' : ''; };

    // Reservation lists load on first opening; the history shows the lists archived with the action.
    const bookingList = items => items.length ? '<ul>'+items.map(item => '<li><strong>'+esc(item.destination)+'</strong><span>'
      +esc((item.date || 'Date non renseignée')+' · '+(item.accompagnateurs?.length ? item.accompagnateurs.join(', ') : 'Accompagnateur non renseigné'))+'</span></li>').join('')+'</ul>' : '<p class="dry-muted">Aucune réservation.</p>';
    function bookingBody(id) {
      const state = bookings.get(id);
      if (!state || state.loading) return '<p class="dry-muted">Chargement…</p>';
      if (state.error) return '<p class="dry-error">'+esc(state.error)+'</p><button type="button" class="text-button" data-dry-bookings-retry="'+id+'">Réessayer</button>';
      return bookingList(state.items);
    }
    function bookingsDisclosure(contact, archived = false) {
      if (archived && !Array.isArray(contact.reservations)) return '<small class="dry-muted">Réservations non archivées</small>';
      const id = Number(contact.id), count = archived ? contact.reservations.length : bookings.get(id)?.items?.length ?? contact.reservation_count;
      const label = plural(count, 'réservation');
      if (!archived) names.set(id, fullName(contact));
      return '<details class="dry-bookings"'+(archived ? '' : ' data-dry-bookings="'+id+'"')+'><summary aria-label="'+esc(label+' de '+fullName(contact)+(archived ? ' avant l’action' : ''))+'">'+esc(label)+'</summary>'
        +'<div class="dry-bookings-body" aria-live="polite">'+(archived ? bookingList(contact.reservations) : bookingBody(id))+'</div></details>';
    }
    function paintBookings(id) {
      host.querySelectorAll('[data-dry-bookings="'+id+'"]').forEach(details => {
        details.querySelector('.dry-bookings-body').innerHTML = bookingBody(id);
        const items = bookings.get(id)?.items;
        if (items) { const summary = details.querySelector('summary'); summary.textContent = plural(items.length, 'réservation'); summary.setAttribute('aria-label', plural(items.length, 'réservation')+' de '+(names.get(id) || 'ce contact')); }
      });
    }
    async function loadBookings(id) {
      const state = bookings.get(id);
      if (state?.items || state?.loading) return;
      bookings.set(id, {loading:true}); paintBookings(id);
      try { bookings.set(id, {items:(await request('bookings', {contact:String(id)})).items || []}); }
      catch (error) { bookings.set(id, {error:error.message}); }
      if (!destroyed) paintBookings(id);
    }

    function contactCard(contact, role = '') {
      const id = Number(contact.id);
      return '<div class="dry-contact">'+(role ? '<small class="dry-role">'+esc(role)+'</small>' : '')
        +'<strong>'+esc(fullName(contact))+'</strong><span>'+esc(contact.email || 'Email non renseigné')+'</span><span>'+esc(contact.phone || 'Téléphone non renseigné')+'</span>'
        +'<small class="dry-muted">#'+id+' · '+esc(plural(contact.trip_count, 'voyage'))+'</small>'
        +(contact.email_not_owner ? '<span class="dry-flag">Non-propriétaire de cet email</span>' : '')
        +bookingsDisclosure(contact)+'<small class="dry-lock" data-dry-lock="'+id+'" hidden></small></div>';
    }
    const haystack = (a, b) => [fullName(a), a.email, a.phone, a.id, fullName(b), b.email, b.phone, b.id].map(part => String(part ?? '')).join(' ').toLocaleLowerCase('fr');
    function groups() {
      const search = el('search').value.trim().toLocaleLowerCase('fr'), level = el('level').value, grouped = new Map();
      for (const pair of pairs) {
        const a = contacts.get(pair.target), b = contacts.get(pair.source);
        if (!a || !b || level && levelOf(pair.match) !== level || search && !haystack(a, b).includes(search)) continue;
        if (!grouped.has(pair.target)) grouped.set(pair.target, []);
        grouped.get(pair.target).push(pair);
      }
      // Most likely duplicates first, in each row and across rows; ties keep the server order.
      const best = list => Math.min(...list.map(pair => RANK[levelOf(pair.match)]));
      grouped.forEach(list => list.sort((x, y) => RANK[levelOf(x.match)] - RANK[levelOf(y.match)]));
      return [...grouped].sort((x, y) => best(x[1]) - best(y[1]));
    }
    function group(target, candidates) {
      const kept = contacts.get(target);
      // Only a duplicate the user picked is remembered; otherwise the most likely one shows, also after a merge or a restoration.
      const picked = selected.get(target), source = candidates.some(item => item.source === picked) ? picked : candidates[0].source;
      const pair = candidates.find(item => item.source === source), level = levelOf(pair.match);
      const picker = candidates.length > 1 ? '<label class="field dry-picker"><span>'+esc(plural(candidates.length, 'doublon potentiel', 'doublons potentiels'))+'</span><select data-dry-candidate="'+target+'" aria-label="Doublon à comparer avec '+esc(fullName(kept))+'">'
        + candidates.map(item => { const contact = contacts.get(item.source); return '<option value="'+item.source+'"'+(item.source === source ? ' selected' : '')+'>'+esc(fullName(contact)+' · '+plural(contact.reservation_count, 'réservation')+' · #'+contact.id)+'</option>'; }).join('')+'</select></label>' : '';
      return '<li class="dry-group" data-dry-group="'+target+'"><div class="dry-pair">'+contactCard(kept, 'Contact conservé')
        +'<div class="dry-candidate">'+picker+contactCard(contacts.get(source), picker ? '' : 'Doublon potentiel')
        +'<p class="dry-reason"><span class="dry-level" data-level="'+level+'">'+LEVELS[level]+'</span><span>'+esc(reason(pair.match))+'</span></p></div>'
        +'<div class="dry-group-actions"><button type="button" class="button" data-dry-compare="'+target+'" data-dry-source="'+source+'">Comparer</button></div></div>'
        +'<div class="dry-review" data-dry-review="'+target+'" hidden></div></li>';
    }

    function render() {
      closeReview();
      const rows = groups(), filtered = !!(el('search').value.trim() || el('level').value);
      page = Math.min(page, Math.max(0, Math.ceil(rows.length / PAGE_SIZE) - 1));
      const counts = {high:0, medium:0, low:0};
      pairs.forEach(pair => { counts[levelOf(pair.match)]++; });
      const levels = Object.keys(LEVELS).filter(key => counts[key]).map(key => plural(counts[key], ...COUNTED[key])).join(', ');
      el('summary').textContent = plural(clients, 'client analysé', 'clients analysés')+' · '+plural(contacts.size, 'contact concerné', 'contacts concernés')+' · '
        +plural(pairs.length, 'paire à vérifier', 'paires à vérifier')+(levels ? ' ('+levels+')' : '')+' · distance ≤ '+distance+' · '+(testEmail ? 'noms, email et téléphone' : 'prénom et nom uniquement');
      el('rows').innerHTML = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(([target, candidates]) => group(target, candidates)).join('');
      el('rows').hidden = !rows.length;
      el('empty').hidden = !!rows.length;
      el('empty').innerHTML = rows.length ? '' : emptyState(filtered
        ? {title:'Aucun résultat', detail:'Aucune paire ne correspond à cette recherche.', glyph:'magnifying-glass', clear:true}
        : {title:'Aucun doublon', detail:'Aucune paire avec ces critères.'});
      el('page').textContent = rows.length ? (page * PAGE_SIZE + 1)+'–'+Math.min((page + 1) * PAGE_SIZE, rows.length)+' sur '+plural(rows.length, 'ligne') : '0 ligne';
      el('page').closest('.dry-pager').hidden = rows.length <= PAGE_SIZE;
      controls();
    }
    function repaintGroup(target) {
      const row = host.querySelector('[data-dry-group="'+target+'"]'), list = groups().find(([key]) => key === target);
      if (!row || !list) { render(); return; }
      row.outerHTML = group(target, list[1]);
      controls();
    }

    const credentials = review => ({plan:review.plan, signature:review.signature});
    const deadline = result => Date.now() + Math.max(0, (result.reservation_expires - result.server_now) || 0) * 1000;
    function updateReservations(items) {
      reservations = new Map((items || []).map(item => [Number(item.contact_id), item]));
      controls();
    }
    function availability() {
      host.querySelectorAll('[data-dry-lock]').forEach(badge => {
        const lock = reservations.get(Number(badge.dataset.dryLock));
        badge.hidden = !lock;
        badge.textContent = lock ? (lock.mine ? 'Réservé pour votre vérification' : 'En cours de traitement par '+lock.name) : '';
        badge.dataset.mine = String(!!lock?.mine);
      });
      host.querySelectorAll('[data-dry-compare]').forEach(button => {
        const lock = [Number(button.dataset.dryCompare), Number(button.dataset.drySource)].map(id => reservations.get(id)).find(item => item && !item.mine);
        button.disabled = busy || !!lock;
        button.textContent = lock ? 'Indisponible' : 'Comparer';
        button.title = lock ? 'En cours de traitement par '+lock.name : '';
      });
    }
    function controls() {
      if (destroyed) return;
      pane.setAttribute('aria-busy', String(busy));
      pane.querySelectorAll('button, input, select').forEach(control => { control.disabled = busy; });
      const count = loaded ? groups().length : 0;
      el('previous').disabled = busy || page === 0;
      el('next').disabled = busy || (page + 1) * PAGE_SIZE >= count;
      if (active) {
        const box = active.container;
        if (active.pending || active.lost) box.querySelectorAll('input, select, [data-dry-swap], [data-segment-value]').forEach(control => { control.disabled = true; });
        const mark = box.querySelector('[data-dry-not-owner]'), who = box.querySelector('[data-dry-not-owner-contact]');
        if (mark && who && !mark.checked) who.disabled = true;
        const save = box.querySelector('[data-dry-save]');
        if (save && !active.pending && (active.lost || active.suspended || Date.now() >= active.deadline)) save.disabled = true;
      }
      availability();
    }
    async function run(work) {
      if (busy || destroyed) return;
      busy = true; controls();
      try { await work(); }
      catch (error) { if (!destroyed) message(error.message, true); }
      finally { busy = false; controls(); }
    }

    async function synchronize() {
      if (stopped || polling || busy || !loaded || destroyed) return;
      polling = true;
      const current = active, started = generation;
      try {
        const result = await request('presence', current ? credentials(current) : {});
        if (stopped || destroyed || busy || current !== active || started !== generation) return;
        updateReservations(result.reservations);
        if (current) {
          current.suspended = false;
          if (result.reservation_valid === false) {
            current.lost = true;
            syncMessage(current.pending ? 'La réservation est terminée. Réessayez l’enregistrement pour vérifier si votre action a abouti.' : result.message, true);
          } else if (result.reservation_valid === true) {
            current.deadline = deadline(result);
            syncMessage('Les deux contacts sont réservés pour votre vérification.');
          }
        } else syncMessage('Disponibilités actualisées automatiquement.');
        if (String(result.revision) !== revision) refreshNeeded = true;
        if (refreshNeeded && !active) await run(async () => { await load(); syncMessage('Liste actualisée avec les décisions de l’équipe.'); });
      } catch {
        if (current === active && !stopped && !destroyed && started === generation) {
          if (current) current.suspended = true;
          syncMessage('Connexion interrompue. La réservation sera revérifiée automatiquement avant un nouvel enregistrement.', true);
        }
      } finally { polling = false; controls(); }
    }

    function closeReview(release = true) {
      if (!active) return;
      const previous = active;
      active = null; generation++;
      previous.container.hidden = true; previous.container.innerHTML = '';
      previous.container.closest('.dry-group')?.classList.remove('is-reviewing');
      syncMessage('');
      if (!release) return;
      request('release', credentials(previous)).then(() => {
        if (destroyed) return;
        // A late release must never clear a newer comparison's reservation display.
        if (!active) { reservations = new Map([...reservations].filter(([, lock]) => !lock.mine)); controls(); }
        if (!active && refreshNeeded) void synchronize();
      }).catch(() => { if (!active && !stopped && !destroyed) syncMessage('La libération sera automatique sous 3 minutes si la connexion ne revient pas.', true); });
    }

    function side(label, contact) {
      return '<div class="merge-side"><small>'+esc(label)+' · #'+Number(contact.id)+'</small><strong>'+esc(fullName(contact))+'</strong>'
        +'<span>'+esc(contact.email || 'Email non renseigné')+'</span>'+bookingsDisclosure(contact)+'</div>';
    }
    function reviewMarkup(review) {
      const a = review.target, b = review.source, differing = [], identical = [];
      for (const field of review.fields || []) {
        const left = a[field.key], right = b[field.key];
        const filled = value => field.boolean ? !!value : String(value ?? '').trim() !== '';
        const pick = !filled(left) && filled(right) ? 'source' : 'target';
        const option = (key, contact, label) => '<label class="merge-option"><input type="radio" name="dry-merge-'+esc(field.key)+'" value="'+key+'" data-dry-field="'+esc(field.key)+'"'+(pick === key ? ' checked' : '')+'>'
          +'<span><small>'+label+'</small><strong>'+esc(shown(contact[field.key], field.boolean))+'</strong>'+(field.key === 'email' && contact.email_not_owner ? '<em class="dry-flag">Non-propriétaire de cet email</em>' : '')+'</span></label>';
        const markup = '<fieldset class="merge-field"><legend>'+esc(field.label)+'</legend><div class="merge-choices">'+option('target', a, 'Fiche conservée')+option('source', b, 'Doublon')+'</div></fieldset>';
        const equal = (field.boolean ? !!left === !!right : String(left ?? '').trim() === String(right ?? '').trim())
          && (field.key !== 'email' || !!a.email_not_owner === !!b.email_not_owner);
        (equal ? identical : differing).push(markup);
      }
      const owner = !a.email_not_owner && b.email_not_owner ? Number(b.id) : Number(a.id);
      const ownership = review.same_email ? '<div class="dry-ownership" data-dry-ownership hidden><label class="dry-check"><input type="checkbox" checked data-dry-not-owner><span>Signaler un contact comme non-propriétaire de cet email</span></label>'
        +'<label class="field"><span>Contact à signaler</span><select data-dry-not-owner-contact>'+[a, b].map(contact => '<option value="'+Number(contact.id)+'"'+(Number(contact.id) === owner ? ' selected' : '')+'>'+esc(fullName(contact)+' · '+plural(contact.reservation_count, 'réservation')+' · #'+contact.id)+'</option>').join('')+'</select></label>'
        +'<p class="field-hint">Les deux fiches utilisent le même email. Décochez pour ignorer la paire sans signalement.</p></div>' : '';
      return '<div class="merge-builder dry-review-box" role="group" aria-label="Comparaison de '+esc(fullName(a))+' et '+esc(fullName(b))+'">'
        +'<div class="merge-summary">'+side('Fiche conservée', a)+side('Doublon', b)+'</div>'
        +segments('Action pour cette paire', [['merge','Fusionner'],['ignore','Ignorer la paire']], 'merge', {attribute:'data-dry-decision', className:'dry-decision'})
        +'<p class="dry-consequence" data-dry-consequence></p>'+ownership
        +'<div class="dry-attributes" data-dry-attributes><div class="dry-attributes-head"><p class="field-hint">Choisissez la valeur à garder pour chaque champ différent. Un champ vide reprend la valeur de l’autre fiche.</p>'
        +'<button type="button" class="button" data-dry-swap>'+icon('right-left')+'Conserver l’autre fiche</button></div>'
        +(differing.length ? differing.join('') : '<p class="field-hint">Aucun champ différent.</p>')
        +(identical.length ? '<details class="dry-identical"><summary>'+(identical.length === 1 ? 'Afficher le champ identique' : 'Afficher les '+identical.length+' champs identiques')+'</summary>'+identical.join('')+'</details>' : '')+'</div>'
        +'<p class="dry-message" data-dry-review-feedback role="alert" data-tone="error" hidden></p>'
        +'<div class="merge-actions"><button type="button" class="button" data-dry-close>Fermer</button><button type="button" class="button primary" data-dry-save>Enregistrer la fusion</button></div></div>';
    }
    function applyDecision() {
      const box = active.container, merge = active.decision === 'merge';
      box.querySelector('[data-dry-attributes]').hidden = !merge;
      const ownership = box.querySelector('[data-dry-ownership]');
      if (ownership) ownership.hidden = merge;
      box.querySelector('[data-dry-consequence]').textContent = merge
        ? 'La fiche #'+active.target+' est conservée et reprend les leads et l’historique de récompenses de #'+active.source+', qui est mise à la corbeille.'
        : 'Seule cette paire sera ignorée dans les prochaines analyses. Les deux contacts et leurs leads sont conservés.';
      if (!active.pending) box.querySelector('[data-dry-save]').textContent = merge ? 'Enregistrer la fusion' : 'Ignorer cette paire';
    }
    async function openReview(target, source, row) {
      message('Chargement des attributs actuels…');
      const review = await request('review', {target:String(target), source:String(source), distance:String(distance), test_email:testEmail ? '1' : '0'});
      if (destroyed) return;
      closeReview(false);
      const container = host.querySelector('[data-dry-review="'+row+'"]');
      if (!container) { request('release', credentials(review)).catch(() => {}); throw new Error('La liste a changé. Comparez à nouveau cette paire.'); }
      active = {...review, target, source, row, container, pending:null, deadline:deadline(review), lost:false, suspended:false, decision:'merge'};
      generation++;
      updateReservations(review.reservations);
      syncMessage('Les deux contacts sont réservés pour votre vérification.');
      container.innerHTML = reviewMarkup(review); container.hidden = false;
      container.closest('.dry-group')?.classList.add('is-reviewing');
      window.TriplanSegments?.mount(container);
      applyDecision();
      message('Vérifiez les attributs puis enregistrez l’action de cette paire.');
      // Enabled and focused once run() restores the controls.
      focusLater('[data-dry-review="'+row+'"] [data-dry-decision][aria-pressed="true"]');
    }
    function save() {
      return run(async () => {
        const current = active;
        if (!current || !current.pending && (current.lost || current.suspended || Date.now() >= current.deadline)) throw new Error('La réservation doit être revérifiée. Fermez puis rouvrez la comparaison.');
        if (!current.pending) {
          const choices = {}, box = current.container, mark = box.querySelector('[data-dry-not-owner]'), who = box.querySelector('[data-dry-not-owner-contact]');
          box.querySelectorAll('[data-dry-field]:checked').forEach(input => { choices[input.dataset.dryField] = input.value; });
          // Kept for a retry: the server recognises a request it already recorded.
          current.pending = {...credentials(current), decision:current.decision, choices:JSON.stringify(choices), confirmed:'1',
            email_not_owner_id:current.decision === 'ignore' && current.same_email && mark?.checked ? who.value : '0'};
        }
        message('Enregistrement de cette paire…');
        let result;
        writing = true;
        try { result = await request('apply', current.pending); }
        catch (error) {
          if (error.code === 'reservation_lost') { current.pending = null; current.lost = true; }
          if (active === current) {
            current.container.querySelector('[data-dry-save]').textContent = 'Réessayer l’enregistrement';
            say(current.container.querySelector('[data-dry-review-feedback]'), error.message, 'error');
          }
          throw error;
        } finally { writing = false; }
        const removed = Number(result.removed_contact_id), kept = Number(result.contact_id), other = Number(result.duplicate_id), marked = Number(result.email_not_owner_id);
        pairs = pairs.filter(pair => removed ? pair.target !== removed && pair.source !== removed : !([pair.target, pair.source].includes(kept) && [pair.target, pair.source].includes(other)));
        if (removed) { contacts.delete(removed); clients--; }
        if (contacts.has(marked)) contacts.get(marked).email_not_owner = true;
        const involved = new Set(pairs.flatMap(pair => [pair.target, pair.source]));
        contacts = new Map([...contacts].filter(([id]) => involved.has(id)));
        bookings.delete(kept); bookings.delete(other);
        closeReview(false);
        reservations = new Map([...reservations].filter(([, lock]) => !lock.mine));
        render();
        const success = result.decision === 'merge' ? 'Fusion enregistrée. La fiche #'+removed+' a été retirée de la liste.'
          : 'Paire ignorée. Ce choix est enregistré pour les prochaines analyses.'+(marked ? ' Le contact #'+marked+' est signalé comme non-propriétaire de cet email.' : '');
        notice(result.decision === 'merge' ? 'Fusion enregistrée.' : 'Paire ignorée.');
        historyStale = true;
        try { await load(); message(success); }
        catch { message(success+' L’actualisation a échoué : relancez l’analyse.', true); }
        focusLater('[data-dry-compare]:not(:disabled)', '[data-dry-run]');
      });
    }

    async function load() {
      const report = await request('dry', {distance:String(distance), test_email:testEmail ? '1' : '0'});
      if (destroyed) return;
      contacts = new Map((report.contacts || []).map(contact => [Number(contact.id), contact]));
      pairs = (report.pairs || []).map(pair => ({...pair, target:Number(pair.target), source:Number(pair.source)}));
      clients = Number(report.clients) || 0; loaded = true;
      revision = String(report.revision); refreshNeeded = false; generation++;
      updateReservations(report.reservations);
      el('intro').hidden = true; el('workspace').hidden = false;
      render();
    }
    function criteriaChanged(text) {
      closeReview(); loaded = false; el('workspace').hidden = true; el('intro').hidden = false;
      message(text);
    }

    // History: 20 archived actions per page, restored through a preview and a confirmation.
    function historyControls(value) {
      historyBusy = value; historyPane.setAttribute('aria-busy', String(value));
      historyPane.querySelectorAll('button, input, select').forEach(control => { control.disabled = value || control.hasAttribute('data-dry-restore-blocked'); });
      el('history-previous').disabled = value || historyPage <= 1;
      el('history-next').disabled = value || historyPage >= historyPages;
    }
    function snapshot(contact, event, sideKey) {
      return '<div class="dry-snapshot"><h4>'+esc(fullName(contact))+' · #'+Number(contact.id)+'</h4><dl>'+OLD_FIELDS.map(([key, label]) => {
        const chosen = event.decision === 'merge' && event.choices?.[key] === sideKey;
        return '<div'+(chosen ? ' class="is-chosen"' : '')+'><dt>'+esc(label)+'</dt><dd>'+esc(shown(contact[key]))+(chosen ? '<small>Valeur choisie pour la fusion</small>' : '')+'</dd></div>';
      }).join('')+'</dl></div>';
    }
    function restoreControl(event) {
      if (event.restored) return '<span class="dry-restored"><strong>Action restaurée</strong><small>'+esc(time(event.restored.at))+' · '+esc(event.restored.actor?.name || '')+'</small></span>';
      const available = event.restore?.available === true;
      return '<button type="button" class="button" data-dry-restore="'+Number(event.id)+'"'+(available ? '' : ' disabled data-dry-restore-blocked')+'>'+icon('rotate-left')+(event.decision === 'merge' ? 'Restaurer la fusion' : 'Annuler l’exclusion')+'</button>'
        +(available ? '' : '<small class="dry-muted">'+esc(event.restore?.reason || 'Cette ancienne action ne contient pas les données nécessaires à sa restauration.')+'</small>');
    }
    function historyEntry(event) {
      const id = Number(event.id), merge = event.decision === 'merge', open = opened.has(id), before = Array.isArray(event.before) ? event.before : [];
      return '<li class="dry-event" data-dry-event="'+id+'"><div class="dry-event-head">'
        +'<div class="dry-event-when"><time datetime="'+esc(event.at)+'">'+esc(time(event.at))+'</time><strong>'+esc(event.actor?.name || '')+'</strong><small class="dry-muted">Utilisateur #'+Number(event.actor?.id)+'</small></div>'
        +'<div class="dry-event-action"><span class="dry-level" data-level="'+(merge ? 'merge' : 'ignore')+'">'+(merge ? 'Fusion' : 'Paire ignorée')+'</span><small class="dry-muted">'+(event.origin === 'contact' ? 'Fiche contact' : 'Doublons clients')+'</small></div>'
        +before.map((contact, index) => '<div class="dry-event-contact"><small class="dry-role">'+(index ? 'Second contact' : 'Premier contact')+(merge ? (index ? ' · fusionné' : ' · conservé') : '')+'</small>'
          +'<strong>'+esc(fullName(contact))+'</strong><span>'+esc(contact.email || 'Email non renseigné')+'</span><small class="dry-muted">#'+Number(contact.id)+'</small>'+bookingsDisclosure(contact, true)+'</div>').join('')
        +'<div class="dry-event-actions"><button type="button" class="button" data-dry-event-toggle="'+id+'" aria-expanded="'+open+'" aria-controls="dry-event-'+id+'">'+(open ? 'Masquer les détails' : 'Voir les anciennes données')+'</button>'+restoreControl(event)+'</div></div>'
        +'<div class="dry-event-details" id="dry-event-'+id+'"'+(open ? '' : ' hidden')+'>'
        +(event.result?.email_not_owner_id ? '<p class="field-hint">Contact #'+Number(event.result.email_not_owner_id)+' signalé comme non-propriétaire de cet email lors de cette action.</p>' : '')
        +'<div class="dry-snapshots">'+before.map((contact, index) => snapshot(contact, event, index ? 'source' : 'target')).join('')+'</div></div></li>';
    }
    async function loadHistory(target = historyPage) {
      if (historyBusy || destroyed) return;
      historyControls(true); historyStatus('Chargement de l’historique…');
      try {
        const result = await request('history', {decision:el('history-decision').value, search:el('history-search').value.trim(), page:String(Math.max(1, target))});
        if (destroyed) return;
        historyPage = Number(result.page) || 1; historyPages = Number(result.pages) || 0; historyItems = result.items || []; historyLoaded = true; historyStale = false;
        el('history-rows').innerHTML = historyItems.map(historyEntry).join('');
        historySummary = result.total ? plural(result.total, 'action archivée', 'actions archivées') : 'Aucune action archivée avec ces critères.';
        historyStatus(historySummary);
        el('history-page').textContent = result.total ? 'Page '+historyPage+' sur '+historyPages : '0 action';
        el('history-page').closest('.dry-pager').hidden = historyPages <= 1;
      } catch (error) { if (!destroyed) historyStatus(error.message, true); }
      finally { if (!destroyed) historyControls(false); }
    }
    async function restore(id) {
      if (historyBusy || destroyed) return;
      historyControls(true); historyStatus('Vérification des données à restaurer…');
      let preview;
      try { preview = await request('restore_preview', {history_id:String(id)}); }
      catch (error) { if (!destroyed) { historyControls(false); historyStatus(error.message, true); } return; }
      historyControls(false);
      if (preview.restored) { await loadHistory(); return; }
      historyStatus('');
      const merge = preview.decision === 'merge';
      const ok = await confirm({title:merge ? 'Restaurer cette fusion ?' : 'Annuler cette exclusion ?', message:preview.message,
        details:[{label:'Fiches', value:'#'+(preview.contact_ids || []).join(' et #')}, ...(merge ? [{label:'Réservations à réaffecter', value:number(preview.moved_reservations)}] : [])],
        confirmLabel:merge ? 'Restaurer' : 'Annuler l’exclusion', cancelLabel:'Fermer', danger:false});
      if (destroyed) return;
      if (!ok) { historyStatus(historySummary); focusLater('[data-dry-restore="'+id+'"]'); return; }
      historyControls(true); historyStatus('Restauration en cours…'); writing = true;
      try { await request('restore', {history_id:String(id), confirmed:'1'}); }
      catch (error) { if (!destroyed) { historyControls(false); historyStatus(error.message, true); } return; }
      finally { writing = false; }
      historyControls(false);
      await loadHistory();
      historyStatus('Action restaurée. L’auteur et la date de restauration sont enregistrés dans l’historique.');
      notice('Action restaurée.');
      focusLater('[data-dry-history-status]');
      if (loaded && !active) await run(() => load()); else if (loaded) refreshNeeded = true;
    }
    function showView(next) {
      view = next;
      pane.hidden = view !== 'pairs'; historyPane.hidden = view !== 'history';
      if (view === 'history' && (!historyLoaded || historyStale)) void loadHistory(historyLoaded ? historyPage : 1);
    }

    host.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || !host.contains(target) || target.disabled) return;
      if (target.hasAttribute('data-dry-view')) { showView(target.dataset.dryView); return; }
      if (target.hasAttribute('data-dry-run')) {
        void run(async () => {
          distance = Number(el('distance').value); testEmail = el('channels').checked; page = 0; closeReview();
          el('workspace').hidden = true; el('intro').hidden = true; el('loading').hidden = false; loaded = false;
          message(testEmail ? 'Analyse des clients : noms, emails et téléphones…' : 'Analyse des clients : prénoms et noms…');
          try { await load(); } finally { el('loading').hidden = true; if (!loaded) el('intro').hidden = false; }
          message('Analyse terminée. Aucune donnée modifiée. Comparez une paire pour choisir une action.');
        });
        return;
      }
      // The change event also refreshes the shared picker and renders the list again.
      if (target.hasAttribute('data-dry-clear')) { el('search').value = ''; el('level').value = ''; el('level').dispatchEvent(new Event('change', {bubbles:true})); focusLater('[data-dry-search]'); return; }
      if (target.hasAttribute('data-dry-previous')) { page--; render(); return; }
      if (target.hasAttribute('data-dry-next')) { page++; render(); return; }
      if (target.hasAttribute('data-dry-compare')) {
        const row = Number(target.dataset.dryCompare), source = Number(target.dataset.drySource);
        if (active && active.row === row && active.target === row && active.source === source) { focusLater('[data-dry-review="'+row+'"] [data-dry-decision][aria-pressed="true"]'); return; }
        void run(() => openReview(row, source, row));
        return;
      }
      if (target.hasAttribute('data-dry-decision') && active) { active.decision = target.dataset.dryDecision; applyDecision(); return; }
      if (target.hasAttribute('data-dry-swap') && active) { const {target:kept, source, row} = active; void run(() => openReview(source, kept, row)); return; }
      if (target.hasAttribute('data-dry-close')) { const row = active?.row; closeReview(); message(''); focusLater('[data-dry-compare="'+row+'"]'); return; }
      if (target.hasAttribute('data-dry-save')) { void save(); return; }
      if (target.hasAttribute('data-dry-bookings-retry')) { const id = Number(target.dataset.dryBookingsRetry); bookings.delete(id); void loadBookings(id); return; }
      if (target.hasAttribute('data-dry-history-previous')) { void loadHistory(historyPage - 1); return; }
      if (target.hasAttribute('data-dry-history-next')) { void loadHistory(historyPage + 1); return; }
      if (target.hasAttribute('data-dry-event-toggle')) {
        const id = Number(target.dataset.dryEventToggle), details = host.querySelector('#dry-event-'+id), open = details.hidden;
        details.hidden = !open; open ? opened.add(id) : opened.delete(id);
        target.setAttribute('aria-expanded', String(open)); target.textContent = open ? 'Masquer les détails' : 'Voir les anciennes données';
        return;
      }
      if (target.hasAttribute('data-dry-restore')) void restore(Number(target.dataset.dryRestore));
    }, {signal});
    host.addEventListener('change', event => {
      const target = event.target;
      if (target.matches('[data-dry-distance]')) criteriaChanged('Distance modifiée. Relancez l’analyse pour appliquer ce seuil.');
      else if (target.matches('[data-dry-channels]')) { el('channels-help').textContent = target.checked ? CHANNELS.on : CHANNELS.off; criteriaChanged('Critères modifiés. Relancez l’analyse pour appliquer ce choix.'); }
      else if (target.matches('[data-dry-level]') && loaded) { page = 0; render(); }
      else if (target.matches('[data-dry-candidate]')) { const row = Number(target.dataset.dryCandidate); if (active?.row === row) closeReview(); selected.set(row, Number(target.value)); repaintGroup(row); focusLater('[data-dry-candidate="'+row+'"]'); }
      else if (target.matches('[data-dry-not-owner]')) { const who = active?.container.querySelector('[data-dry-not-owner-contact]'); if (who) who.disabled = !target.checked; }
      else if (target.matches('[data-dry-history-decision]')) void loadHistory(1);
    }, {signal});
    host.addEventListener('input', event => { if (event.target.matches('[data-dry-search]')) { page = 0; if (loaded) render(); } }, {signal});
    host.addEventListener('submit', event => { if (event.target.matches('[data-dry-history-form]')) { event.preventDefault(); void loadHistory(1); } }, {signal});
    // The toggle event does not bubble: listen during capture.
    host.addEventListener('toggle', event => { const details = event.target; if (details.matches?.('[data-dry-bookings]') && details.open) void loadBookings(Number(details.dataset.dryBookings)); }, {capture:true, signal});

    // Presence: the reservations of the team and of this comparison are re-read every 20 seconds.
    const release = () => {
      if (!active || options.request) return;
      const config = window.TriplanNextConfig || {}, url = config.ajaxUrl || '/wp-admin/admin-ajax.php';
      const body = new URLSearchParams({action:ACTION, nonce:config.nonce || '', mode:'release', tab_id:tabId, ...credentials(active)});
      if (!navigator.sendBeacon?.(url, body)) fetch(url, {method:'POST', credentials:'same-origin', body, keepalive:true}).catch(() => {});
      active.suspended = true;
    };
    const visible = () => { if (document.visibilityState === 'visible') { controls(); void synchronize(); } };
    function start() {
      stopped = false; clearInterval(timer);
      timer = setInterval(() => { controls(); void synchronize(); }, PRESENCE_MS);
    }
    function leave(event) {
      stopped = true; clearInterval(timer); release();
      if (event?.persisted) window.addEventListener('pageshow', () => { if (!destroyed) { start(); void synchronize(); } }, {once:true, signal});
    }
    document.addEventListener('visibilitychange', visible, {signal});
    window.addEventListener('pagehide', leave, {signal});
    start();
    controls();

    return {
      ready:Promise.resolve(),
      reload:() => loaded && !active ? run(() => load()) : Promise.resolve(),
      // Only a write in flight warns before leaving; reads and the reservation recover by themselves.
      hasPending:() => writing,
      destroy() { if (destroyed) return; leave(); destroyed = true; events.abort(); }
    };
  }
  window.TriplanNextClientDuplicates = {mount};
})();
