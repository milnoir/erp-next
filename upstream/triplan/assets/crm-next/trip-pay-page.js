/* « RH › Paie des voyages » (#1371): what each accompagnateur earns per trip, by departure month, as the server computes
   it (TripPay, triplan_next_trip_pay): the trip's nights, each person's rate and its source, the trip pay of Freelance
   contracts, the commission on the extras margin split between the accompagnateurs, and whether the pay is final (bilan
   validated) or pending. Read-only, except « Réglages »: the commission percentage and each destination's daily rate,
   saved together against the settings' version (a change made elsewhere in between answers 409). The server checks the
   HR right (page rh.trip-pay and action hr.trip-pay) on every request. Frame and cards are the loaders' (.al-*). */
(() => {
  'use strict';
  const ACTION = 'triplan_next_trip_pay';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const money = value => value === null || value === undefined || value === '' ? '—' : numbers.format(Number(value))+' MAD';
  const percent = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('fr-FR', {maximumFractionDigits:2}).format(Number(value))+' %';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const day = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short'}) : '';
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); const text = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'}); return text.charAt(0).toUpperCase()+text.slice(1); };
  const shift = (value, step) => { const [y, m] = value.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); return date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0'); };
  const thisMonth = () => { const now = new Date(); return now.getFullYear()+'-'+String(now.getMonth() + 1).padStart(2, '0'); };
  const ROLES = {accompagnateur:'Accompagnateur', reperage:'Repérage'};
  const CONTRACTS = {freelance:'Freelance', cdi:'CDI', cdd:'CDD', stage:'Stage'};
  const LINE_ALERTS = {contrat_manquant:'Contrat à renseigner', tarif_manquant:'Tarif manquant', dates_manquantes:'Dates manquantes'};
  const TRIP_ALERTS = {edition_annulee:'Édition annulée.', dates_manquantes:'Dates du voyage manquantes : nuits inconnues.', planning_brouillon:'Planning de l’équipe en brouillon.',
    taux_manquant:'Pourcentage de commission non réglé.', sans_application_terrain:'Sans application terrain : commission 0.', equipe_vide:'Aucune équipe affectée.'};
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès à la paie des voyages refusé.', failed:'Paie des voyages indisponible. Réessayez.'};
  const saveMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Rechargez les réglages avant de réessayer.'};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const notice = options.notice || (() => {});
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let month = /^\d{4}-(0[1-9]|1[0-2])$/.test(options.month || '') ? options.month : thisMonth();
    let data = null, failure = '', reading = null, dead = false;
    let settings = null, settingsOpen = false, settingsError = '', saving = false, filter = '';
    const drafts = {rate:null, destinations:{}};

    function header() {
      return '<header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('id-card')+'RH</p><h1>Paie des voyages</h1>'
        +'<p>Par mois de départ. Définitive quand l’organisateur a validé le bilan du voyage.</p></div>'
        +'<div class="tpp-tools page-toolbar"><div class="tpp-month" role="group" aria-label="Mois de départ">'
        +'<button type="button" class="button icon-only" data-tpp-month="-1" aria-label="Mois précédent">'+icon('chevron-left')+'</button>'
        +'<h2 aria-live="polite">'+esc(monthLabel(month))+'</h2>'
        +'<button type="button" class="button icon-only" data-tpp-month="1" aria-label="Mois suivant">'+icon('chevron-right')+'</button></div>'
        +'<button type="button" class="button" data-tpp-settings aria-expanded="'+settingsOpen+'" aria-controls="tpp-settings">'+icon('sliders')+'<span>Réglages</span></button></div></header>';
    }

    function metrics() {
      const t = data.totaux;
      const items = [['Voyages', String(t.voyages)], ['En attente', String(t.en_attente)], ['Paie des voyages', money(t.paie_voyage)], ['Commissions', money(t.commission)]];
      return '<dl class="al-metrics tpp-metrics">'+items.map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
    }

    function badge(status) {
      return status === 'definitif' ? '<span class="badge tpp-badge is-final">'+icon('circle-check')+'Définitive</span>'
        : '<span class="badge tpp-badge is-pending">'+icon('hourglass-half')+'En attente</span>';
    }

    function tripAlerts(trip) {
      const items = (trip.alertes || []).map(code => code === 'activites_sans_prix_achat'
        ? plural((trip.commission.sans_prix_achat || []).length, 'activité sans prix d’achat', 'activités sans prix d’achat')+' : hors commission.'
        : TRIP_ALERTS[code]).filter(Boolean);
      return items.length ? '<ul class="tpp-alerts">'+items.map(text => '<li>'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></li>').join('')+'</ul>' : '';
    }

    function line(row) {
      const alerts = (row.alertes || []).map(code => '<span class="tpp-flag">'+icon('triangle-exclamation')+esc(LINE_ALERTS[code] || code)+'</span>').join('');
      const rate = row.tarif ? money(row.tarif)+'<small>'+(row.source_tarif === 'destination' ? 'Tarif de la destination' : 'Tarif personnel')+'</small>' : '—';
      const tripPay = row.paye_au_voyage ? money(row.paie_voyage) : '<span class="tpp-muted">'+(row.contrat ? 'Salarié' : '—')+'</span>';
      return '<tr><th scope="row"><strong>'+esc(row.nom || 'Compte #'+row.user_id)+'</strong>'+alerts+'</th>'
        +'<td data-label="Rôle">'+esc(ROLES[row.role] || row.role)+'</td>'
        +'<td data-label="Contrat">'+(row.contrat ? esc(CONTRACTS[row.contrat] || row.contrat) : '<span class="tpp-muted">—</span>')+'</td>'
        +'<td data-label="Nuits payées" class="is-number">'+(row.paye_au_voyage && row.unites !== null ? esc(String(row.unites)) : '—')+'</td>'
        +'<td data-label="Tarif" class="is-number">'+rate+'</td>'
        +'<td data-label="Paie du voyage" class="is-number">'+tripPay+'</td>'
        +'<td data-label="Commission" class="is-number">'+(row.role === 'reperage' ? '<span class="tpp-muted">Aucune</span>' : money(row.commission))+'</td>'
        +'<td data-label="Total" class="is-number tpp-total">'+money(row.total)+'</td></tr>';
    }

    function trip(row) {
      const c = row.commission, nights = row.nuits === null ? 'nuits inconnues' : plural(row.nuits, 'nuit', 'nuits');
      const dates = row.date_retour && row.date_retour !== row.date_depart ? 'du '+day(row.date_depart)+' au '+day(row.date_retour) : day(row.date_depart);
      const where = row.destination ? row.destination.nom : (row.prive ? 'Voyage privé' : '');
      const facts = [['Marge des extras', money(c.marge)+'<small>'+esc(plural(c.activites, 'activité', 'activités'))+'</small>'],
        ['Commission', c.montant === null ? '—' : money(c.montant)+'<small>'+esc(percent(c.taux))+' de la marge</small>'],
        ['Part par accompagnateur', c.part === null ? '—' : money(c.part)+'<small>'+esc(plural(c.parts, 'part', 'parts'))+'</small>'],
        ['Tarif de la destination', row.tarif_destination ? money(row.tarif_destination) : 'Aucun']];
      const missing = (c.sans_prix_achat || []).length ? '<details class="tpp-missing"><summary>'+esc(plural(c.sans_prix_achat.length, 'activité sans prix d’achat', 'activités sans prix d’achat'))+'</summary><ul>'
        +c.sans_prix_achat.map(item => '<li>'+esc(item.activite)+' · '+esc(item.client)+' · '+esc(money(item.prix))+'</li>').join('')+'</ul></details>' : '';
      return '<section class="card al-card tpp-trip" aria-labelledby="tpp-trip-'+row.edition_id+'"><div class="tpp-trip-head"><div><h2 id="tpp-trip-'+row.edition_id+'">'+esc(row.nom)+'</h2>'
        +'<p>'+esc([where, dates, nights].filter(Boolean).join(' · '))+'</p></div>'+badge(row.statut)+'</div>'+tripAlerts(row)
        +'<dl class="workspace-facts tpp-facts">'+facts.map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'+missing
        +'<div class="tpp-table-wrap"><table class="tpp-table"><thead><tr><th scope="col">Personne</th><th scope="col">Rôle</th><th scope="col">Contrat</th><th scope="col" class="is-number">Nuits payées</th>'
        +'<th scope="col" class="is-number">Tarif</th><th scope="col" class="is-number">Paie du voyage</th><th scope="col" class="is-number">Commission</th><th scope="col" class="is-number">Total</th></tr></thead>'
        +'<tbody>'+row.lignes.map(line).join('')+'</tbody></table></div></section>';
    }

    function settingsPanel() {
      if (!settingsOpen) return '';
      if (!settings) return '<section class="card al-card tpp-settings" id="tpp-settings" aria-busy="'+(!settingsError)+'"><div class="al-card-head"><h2>Réglages</h2></div>'
        +(settingsError ? '<p class="al-notice is-error" role="alert">'+esc(settingsError)+' <button type="button" class="button compact" data-tpp-settings-retry>Réessayer</button></p>' : '<p class="al-loading">Chargement des réglages…</p>')+'</section>';
      const rate = drafts.rate ?? (settings.commission_rate ?? '');
      const query = filter.trim().toLocaleLowerCase('fr');
      const rows = settings.destinations.filter(item => !query || item.nom.toLocaleLowerCase('fr').includes(query));
      return '<section class="card al-card tpp-settings" id="tpp-settings" aria-labelledby="tpp-settings-title"><div class="al-card-head"><h2 id="tpp-settings-title">Réglages</h2>'
        +'<p>Un pourcentage pour tous les accompagnateurs. Le tarif d’une destination remplace le tarif personnel de la fiche employé.</p></div>'
        +'<form class="al-form" data-tpp-form novalidate><label class="field tpp-rate">Commission sur la marge des extras (%)<input name="commission_rate" inputmode="decimal" autocomplete="off" value="'+esc(rate)+'" placeholder="Non réglé"'+(saving ? ' disabled' : '')+'></label>'
        +'<div class="tpp-dest-head"><h3>Tarifs journaliers par destination</h3><label class="field tpp-search"><span class="visually-hidden">Chercher une destination</span><input type="search" data-tpp-filter value="'+esc(filter)+'" placeholder="Chercher une destination" autocomplete="off"></label></div>'
        +'<div class="tpp-dest-list">'+(rows.length ? '<table class="tpp-dest"><thead><tr><th scope="col">Destination</th><th scope="col">Tarif journalier (MAD)</th></tr></thead><tbody>'
          +rows.map(item => { const value = drafts.destinations[item.id] ?? (item.tarif ?? ''); return '<tr><th scope="row">'+esc(item.nom)+(item.publie ? '' : ' <span class="tpp-muted">Non publiée</span>')+'</th>'
            +'<td><label class="field"><span class="visually-hidden">Tarif journalier, '+esc(item.nom)+'</span><input data-tpp-dest="'+item.id+'" inputmode="decimal" autocomplete="off" value="'+esc(value)+'" placeholder="Tarif personnel"'+(saving ? ' disabled' : '')+'></label></td></tr>'; }).join('')
          +'</tbody></table>' : '<p class="tpp-muted tpp-empty">Aucune destination trouvée.</p>')+'</div>'
        +'<p class="al-notice is-error" data-tpp-save-error role="alert" hidden></p>'
        +'<div class="al-actions"><button type="submit" class="button primary"'+(saving ? ' disabled aria-busy="true"' : '')+'>'+icon('floppy-disk')+'<span>'+(saving ? 'Enregistrement…' : 'Enregistrer')+'</span></button>'
        +'<button type="button" class="button" data-tpp-cancel'+(saving ? ' disabled' : '')+'>Annuler</button>'
        +(settings.updated_by ? '<p class="tpp-muted tpp-updated">Modifié par '+esc(settings.updated_by)+'</p>' : '')+'</div></form></section>';
    }

    function body() {
      if (failure) return '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-tpp-retry>Réessayer</button></div></section>';
      if (!data) return '<section class="card al-card" aria-hidden="true"><dl class="al-metrics">'+[0, 1, 2, 3].map(() => '<div><dt><span class="skeleton-bar" style="width:70%"></span></dt><dd><span class="skeleton-bar" style="width:40%"></span></dd></div>').join('')+'</dl></section>'
        +'<p class="visually-hidden" role="status">Chargement de la paie des voyages…</p>';
      if (!data.voyages.length) return metrics()+'<section class="card al-card tpp-none"><p>'+icon('calendar-xmark')+'Aucun voyage avec une équipe parti en '+esc(monthLabel(month).toLocaleLowerCase('fr'))+'.</p></section>';
      return metrics()+data.voyages.map(trip).join('');
    }

    function paint() {
      if (dead) return;
      const focus = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null;
      const key = focus?.dataset.tppDest ? '[data-tpp-dest="'+focus.dataset.tppDest+'"]' : focus?.matches('[data-tpp-filter]') ? '[data-tpp-filter]' : focus?.name === 'commission_rate' ? '[name="commission_rate"]' : focus?.dataset.tppMonth ? '[data-tpp-month="'+focus.dataset.tppMonth+'"]' : focus?.matches('[data-tpp-settings]') ? '[data-tpp-settings]' : '';
      const caret = focus && 'selectionStart' in focus ? focus.selectionStart : null;
      host.innerHTML = '<div class="al-page tpp-page">'+header()+settingsPanel()+body()+'</div>';
      const again = key ? q(key) : null;
      if (again) { again.focus({preventScroll:true}); if (caret !== null && 'setSelectionRange' in again) try { again.setSelectionRange(caret, caret); } catch {} }
    }

    async function load() {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController(), wanted = month;
      failure = ''; data = null; paint();
      try {
        const next = await transport().read(ACTION, {operation:'month', month:wanted}, request.signal, 'POST', {object:true, messages, timeout:60000});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.voyages) || !next.totaux) throw Error('Réponse incomplète.');
        data = next;
      } catch (error) {
        if (dead || reading !== request) return;
        failure = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
      }
      if (dead || reading !== request) return;
      reading = null;
      paint();
    }

    async function loadSettings() {
      settingsError = ''; settings = null; paint();
      try {
        const next = await transport().read(ACTION, {operation:'settings'}, undefined, 'POST', {object:true, messages, timeout:30000});
        if (dead) return;
        if (!Array.isArray(next.destinations) || typeof next.version !== 'string') throw Error('Réglages incomplets.');
        settings = next;
      } catch (error) { if (dead) return; settingsError = error.message || messages.failed; }
      paint();
    }

    async function save() {
      if (saving || !settings) return;
      const values = {};
      if (drafts.rate !== null && drafts.rate !== (settings.commission_rate ?? '')) values.commission_rate = drafts.rate;
      const changed = Object.entries(drafts.destinations).filter(([id, value]) => value !== (settings.destinations.find(item => String(item.id) === id)?.tarif ?? ''));
      if (changed.length) values.destination_rates = Object.fromEntries(changed);
      if (!Object.keys(values).length) { notice('Aucune modification.'); return; }
      saving = true; paint();
      let error = '';
      try {
        const next = await transport().read(ACTION, {operation:'save_settings', values:JSON.stringify(values), version:settings.version}, undefined, 'POST', {write:true, object:true, messages:saveMessages, timeout:30000});
        if (dead) return;
        settings = next; drafts.rate = null; drafts.destinations = {};
        notice('Réglages enregistrés.');
      } catch (problem) { if (dead) return; error = problem.message || saveMessages.failed; }
      saving = false; paint();
      if (error) {
        // A conflict or an uncertain save: the drafts stay; « Recharger » reads the current settings (and drops them).
        const box = q('[data-tpp-save-error]');
        if (box) { box.innerHTML = esc(error)+' <button type="button" class="button compact" data-tpp-settings-retry>Recharger</button>'; box.hidden = false; }
      } else void load();
    }

    function go(step) {
      month = shift(month, step);
      const url = new URL(location.href); url.searchParams.set('month', month); history.replaceState(history.state, '', url);
      void load();
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control)) return;
      if (control.matches('[data-tpp-retry]')) void load();
      else if (control.matches('[data-tpp-month]')) go(Number(control.dataset.tppMonth));
      else if (control.matches('[data-tpp-settings]')) { settingsOpen = !settingsOpen; if (settingsOpen) void loadSettings(); else paint(); }
      else if (control.matches('[data-tpp-settings-retry]')) { drafts.rate = null; drafts.destinations = {}; void loadSettings(); }
      else if (control.matches('[data-tpp-cancel]')) { drafts.rate = null; drafts.destinations = {}; settingsOpen = false; paint(); q('[data-tpp-settings]')?.focus(); }
    });
    on('input', event => {
      const input = event.target;
      if (input.matches('[data-tpp-filter]')) { filter = input.value; paint(); }
      else if (input.name === 'commission_rate') drafts.rate = input.value;
      else if (input.dataset.tppDest) drafts.destinations[input.dataset.tppDest] = input.value;
    });
    on('submit', event => { if (event.target.matches('[data-tpp-form]')) { event.preventDefault(); void save(); } });

    const ready = load();
    return {ready, busy:() => !!(reading || saving), reload:() => load(), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextTripPay = {mount};
})();
