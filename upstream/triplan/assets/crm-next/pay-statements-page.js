/* « RH › Relevés de paie » (#1372): each Freelance accompagnateur's monthly statement as the server computes it
   (PayStatements, triplan_next_pay_statements): the trips of the month of departure with the person's nights, rate, trip pay
   and commission share, pending until the trip's bilan is validated; the bonuses and deductions finance enters, each with a
   reason; the total. Finance approves a statement (it never changes afterwards; a later difference shows as « écart ») and
   then marks it paid by bank transfer with a date and a reference. Every write names the version finance read (409 when it
   moved). The server checks the approval right (page rh.pay-statements and action hr.approve-pay) on every request and
   refuses a person's own statement. Frame and cards are the loaders' (.al-*); the trip table follows « Paie des voyages ». */
(() => {
  'use strict';
  const ACTION = 'triplan_next_pay_statements';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const money = value => value === null || value === undefined || value === '' ? '—' : numbers.format(Number(value))+' MAD';
  const signed = value => (Number(value) > 0 ? '+' : '')+money(value);
  const percent = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('fr-FR', {maximumFractionDigits:2}).format(Number(value))+' %';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const day = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short'}) : '';
  const fullDay = value => value ? new Date(value.length > 10 ? value : value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'}) : '';
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); const text = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'}); return text.charAt(0).toUpperCase()+text.slice(1); };
  const shift = (value, step) => { const [y, m] = value.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); return date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0'); };
  const localDay = date => date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0')+'-'+String(date.getDate()).padStart(2, '0');
  const previousMonth = () => shift(localDay(new Date()).slice(0, 7), -1);
  const ROLES = {accompagnateur:'Accompagnateur', reperage:'Repérage'};
  const CONTRACTS = {freelance:'Freelance', cdi:'CDI', cdd:'CDD', stage:'Stage'};
  const LINE_ALERTS = {contrat_manquant:'Contrat à renseigner', tarif_manquant:'Tarif manquant', dates_manquantes:'Dates manquantes',
    sans_application_terrain:'Sans application terrain : commission 0', planning_brouillon:'Planning en brouillon'};
  const BLOCKERS = {contrat_manquant:'Contrat à renseigner dans la fiche employé.', contrat_salarie:'Contrat salarié : la commission est versée avec le salaire.',
    tarif_manquant:'Tarif journalier manquant (fiche employé ou destination).', dates_manquantes:'Dates d’un voyage manquantes.',
    taux_manquant:'Pourcentage de commission non réglé (« Paie des voyages › Réglages »).', voyage_en_cours:'Un voyage n’est pas encore rentré : validez après son retour.', total_negatif:'Le total est négatif.', vide:'Aucun voyage ni prime ce mois.'};
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès aux relevés de paie refusé.', failed:'Relevés de paie indisponibles. Réessayez.'};
  const writeMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Relisez le relevé avant de réessayer.'};

  function badge(row) {
    if (row.statut === 'paye') return '<span class="badge psp-badge is-paid">'+icon('circle-check')+'Payé</span>';
    if (row.statut === 'valide') return '<span class="badge psp-badge is-approved">'+icon('lock')+'Validé</span>';
    if ((row.blocages || []).length) return '<span class="badge psp-badge is-blocked">'+icon('triangle-exclamation')+'Incomplet</span>';
    return '<span class="badge psp-badge is-draft">'+icon('hourglass-half')+'À valider</span>';
  }

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let month = /^\d{4}-(0[1-9]|1[0-2])$/.test(options.month || '') ? options.month : previousMonth();
    let data = null, failure = '', reading = null, dead = false;
    let open = Number(options.userId) || 0, detail = null, detailError = '', detailReading = null;
    let busy = '', writeError = '', errorAt = '', payOpen = false;
    const adjustment = {type:'prime', amount:'', reason:''}, payment = {date:'', reference:''};

    function url() {
      const next = new URL(location.href); next.searchParams.set('month', month);
      if (open) next.searchParams.set('user_id', String(open)); else next.searchParams.delete('user_id');
      history.replaceState(history.state, '', next);
    }

    function header() {
      return '<header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('id-card')+'RH</p><h1>Relevés de paie</h1>'
        +'<p>Accompagnateurs Freelance, par mois de départ des voyages. Un relevé validé ne change plus.</p></div>'
        +'<div class="tpp-tools page-toolbar"><div class="tpp-month" role="group" aria-label="Mois de départ">'
        +'<button type="button" class="button icon-only" data-psp-month="-1" aria-label="Mois précédent">'+icon('chevron-left')+'</button>'
        +'<h2 aria-live="polite">'+esc(monthLabel(month))+'</h2>'
        +'<button type="button" class="button icon-only" data-psp-month="1" aria-label="Mois suivant">'+icon('chevron-right')+'</button></div></div></header>';
    }

    function metrics() {
      const t = data.totaux;
      const items = [['Relevés', String(t.releves)], ['À valider', String(t.a_valider)], ['Validés à payer', money(t.a_payer), plural(t.valides, 'relevé', 'relevés')],
        ['Payés', money(t.paye), plural(t.payes, 'relevé', 'relevés')]];
      return '<dl class="al-metrics tpp-metrics">'+items.map(([label, value, note]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+(note ? '<small>'+esc(note)+'</small>' : '')+'</dd></div>').join('')+'</dl>';
    }

    function salaried() {
      const rows = data.salaries || [];
      if (!rows.length) return '';
      return '<details class="card al-card psp-salaried"><summary>'+icon('circle-info')
        +esc(plural(rows.length, 'accompagnateur salarié a', 'accompagnateurs salariés ont'))+' une commission sur ces voyages : elle est versée avec le salaire du mois de retour.</summary><ul>'
        +rows.map(row => '<li>'+esc(row.nom)+' · '+esc(CONTRACTS[row.contrat] || row.contrat || '')+' · '+esc(money(row.commission))+'</li>').join('')+'</ul></details>';
    }

    function adjustmentsTotal(row) { return Number(row.totaux.primes) - Number(row.totaux.retenues); }

    function listRow(row) {
      const expanded = open === row.user_id, pending = row.en_attente ? '<small>'+esc(plural(row.en_attente, 'en attente', 'en attente'))+'</small>' : '';
      const net = adjustmentsTotal(row);
      return '<tr class="'+(expanded ? 'is-open' : '')+'"><th scope="row"><button type="button" class="psp-open" data-psp-open="'+row.user_id+'" aria-expanded="'+expanded+'" aria-controls="psp-detail">'
        +icon(expanded ? 'chevron-down' : 'chevron-right')+'<span><strong>'+esc(row.nom)+'</strong>'+(row.ecart ? '<small class="psp-gap-flag">Écart '+esc(signed(row.ecart))+'</small>' : '')+'</span></button></th>'
        +'<td data-label="Voyages" class="is-number">'+esc(String(row.totaux.voyages))+pending+'</td>'
        +'<td data-label="Paie des voyages" class="is-number">'+money(row.totaux.paie_voyage)+'</td>'
        +'<td data-label="Commission" class="is-number">'+money(row.totaux.commission)+'</td>'
        +'<td data-label="Primes et retenues" class="is-number">'+(net ? esc(signed(net.toFixed(2))) : '—')+'</td>'
        +'<td data-label="Total" class="is-number tpp-total">'+money(row.totaux.total)+'</td>'
        +'<td data-label="État">'+badge(row)+'</td></tr>';
    }

    function list() {
      const others = data.autres || [];
      const add = others.length ? '<form class="psp-other" data-psp-other><label class="field">Autre accompagnateur Freelance<select name="user_id"><option value="">Choisir…</option>'
        +others.map(row => '<option value="'+row.user_id+'">'+esc(row.nom)+'</option>').join('')+'</select></label>'
        +'<button type="submit" class="button">'+icon('plus')+'<span>Ouvrir son relevé</span></button></form>' : '';
      if (!data.releves.length) return '<section class="card al-card tpp-none"><p>'+icon('calendar-xmark')+'Aucun relevé : aucun accompagnateur Freelance n’a de voyage parti en '+esc(monthLabel(month).toLocaleLowerCase('fr'))+'.</p>'+add+'</section>';
      return '<section class="card al-card psp-list" aria-labelledby="psp-list-title"><h2 id="psp-list-title" class="visually-hidden">Relevés du mois</h2><div class="tpp-table-wrap"><table class="tpp-table psp-table"><thead><tr>'
        +'<th scope="col">Accompagnateur</th><th scope="col" class="is-number">Voyages</th><th scope="col" class="is-number">Paie des voyages</th><th scope="col" class="is-number">Commission</th>'
        +'<th scope="col" class="is-number">Primes et retenues</th><th scope="col" class="is-number">Total</th><th scope="col">État</th></tr></thead><tbody>'
        +data.releves.map(listRow).join('')+'</tbody></table></div>'+add+'</section>';
    }

    function trips(row) {
      if (!row.voyages.length) return '<p class="tpp-muted psp-empty">Aucun voyage parti ce mois.</p>';
      const tr = trip => {
        const dates = trip.date_retour && trip.date_retour !== trip.date_depart ? day(trip.date_depart)+' – '+day(trip.date_retour) : day(trip.date_depart);
        const alerts = (trip.alertes || []).map(code => '<span class="tpp-flag">'+icon('triangle-exclamation')+esc(LINE_ALERTS[code] || code)+'</span>').join('');
        const share = trip.role === 'reperage' ? '<span class="tpp-muted">Aucune</span>' : money(trip.commission)
          +(trip.commission !== null && trip.taux !== null ? '<small>'+esc(percent(trip.taux))+' de '+esc(money(trip.marge))+' ÷ '+esc(plural(trip.parts, 'part', 'parts'))+'</small>' : '');
        const state = trip.en_attente_a_la_validation ? '<span class="tpp-muted">Validé avant le bilan</span>'
          : trip.statut === 'definitif' ? '<span class="badge tpp-badge is-final">'+icon('circle-check')+'Définitive</span>' : '<span class="badge tpp-badge is-pending">'+icon('hourglass-half')+'En attente</span>';
        return '<tr><th scope="row"><strong>'+esc(trip.nom)+'</strong><small>'+esc([trip.destination || (trip.prive ? 'Voyage privé' : ''), dates].filter(Boolean).join(' · '))+'</small>'+alerts+'</th>'
          +'<td data-label="Rôle">'+esc(ROLES[trip.role] || trip.role)+'</td>'
          +'<td data-label="Nuits payées" class="is-number">'+(trip.unites === null ? '—' : esc(String(trip.unites)))+'</td>'
          +'<td data-label="Tarif" class="is-number">'+(trip.tarif ? money(trip.tarif)+'<small>'+(trip.source_tarif === 'destination' ? 'Tarif de la destination' : 'Tarif personnel')+'</small>' : '—')+'</td>'
          +'<td data-label="Paie du voyage" class="is-number">'+money(trip.paie_voyage)+'</td>'
          +'<td data-label="Commission" class="is-number">'+share+'</td>'
          +'<td data-label="Total" class="is-number tpp-total">'+money(trip.total)+'</td>'
          +'<td data-label="État">'+state+'</td></tr>';
      };
      return '<div class="tpp-table-wrap"><table class="tpp-table"><thead><tr><th scope="col">Voyage</th><th scope="col">Rôle</th><th scope="col" class="is-number">Nuits payées</th>'
        +'<th scope="col" class="is-number">Tarif</th><th scope="col" class="is-number">Paie du voyage</th><th scope="col" class="is-number">Commission</th><th scope="col" class="is-number">Total</th><th scope="col">État</th></tr></thead>'
        +'<tbody>'+row.voyages.map(tr).join('')+'</tbody></table></div>';
    }

    function adjustments(row) {
      const editable = row.actions.modifier, disabled = busy ? ' disabled' : '';
      const items = row.ajustements.map(item => '<li><span class="psp-adj-kind is-'+esc(item.type)+'">'+(item.type === 'prime' ? 'Prime' : 'Retenue')+'</span>'
        +'<span class="psp-adj-reason">'+esc(item.motif)+(item.par ? '<small>'+esc(item.par)+'</small>' : '')+'</span>'
        +'<strong class="psp-adj-amount">'+esc((item.type === 'prime' ? '+' : '−')+money(item.montant))+'</strong>'
        +(editable ? '<button type="button" class="button icon-only compact" data-psp-remove="'+esc(item.id)+'" aria-label="Retirer : '+esc(item.motif)+'"'+disabled+'>'+icon('xmark')+'</button>' : '')+'</li>').join('');
      const form = editable ? '<form class="psp-adj-form" data-psp-adjust novalidate><fieldset class="psp-kind"><legend class="visually-hidden">Type</legend>'
        +['prime', 'retenue'].map(type => '<label><input type="radio" name="type" value="'+type+'"'+(adjustment.type === type ? ' checked' : '')+disabled+'><span>'+(type === 'prime' ? 'Prime' : 'Retenue')+'</span></label>').join('')+'</fieldset>'
        +'<label class="field psp-amount">Montant (MAD)<input name="amount" inputmode="decimal" autocomplete="off" value="'+esc(adjustment.amount)+'"'+disabled+'></label>'
        +'<label class="field psp-reason">Motif<input name="reason" maxlength="200" autocomplete="off" value="'+esc(adjustment.reason)+'" placeholder="Ex. extras vendus sans application terrain"'+disabled+'></label>'
        +'<button type="submit" class="button"'+disabled+'>'+icon('plus')+'<span>'+(busy === 'adjust' ? 'Ajout…' : 'Ajouter')+'</span></button></form>' : '';
      if (!items && !form) return '';
      return '<section class="psp-block" aria-labelledby="psp-adj-title"><h3 id="psp-adj-title">Primes et retenues</h3>'
        +(items ? '<ul class="psp-adj">'+items+'</ul>' : '<p class="tpp-muted psp-empty">Aucune prime ni retenue.</p>')+form+(errorAt === 'adjust' ? failed() : '')+'</section>';
    }

    function totals(row) {
      const t = row.totaux;
      const items = [['Paie des voyages', money(t.paie_voyage)], ['Commissions', money(t.commission)], ['Primes', '+'+money(t.primes)], ['Retenues', '−'+money(t.retenues)]];
      return '<dl class="psp-totals">'+items.map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')
        +'<div class="is-total"><dt>'+(row.statut === 'brouillon' ? 'Total' : 'Total à virer')+'</dt><dd>'+esc(money(t.total))+'</dd></div></dl>';
    }

    function state(row) {
      const lines = [];
      if (row.validation) lines.push(icon('lock')+'<span>Validé le '+esc(fullDay(row.validation.le))+(row.validation.par ? ' par '+esc(row.validation.par) : '')+'. Les montants ne changent plus.</span>');
      if (row.paiement) lines.push(icon('money-bill-transfer')+'<span>Virement du '+esc(fullDay(row.paiement.date))+' · réf. '+esc(row.paiement.reference)+(row.paiement.par ? ' · noté par '+esc(row.paiement.par) : '')+'</span>');
      if (row.ecart) lines.push(icon('triangle-exclamation')+'<span>Écart depuis la validation : <strong>'+esc(signed(row.ecart))+'</strong>. À reporter à la main en prime ou retenue sur un mois ouvert.</span>');
      if (row.soi) lines.push(icon('user-lock')+'<span>Votre propre relevé : un autre membre de la finance le traite.</span>');
      const blockers = (row.blocages || []).map(code => '<li>'+icon('triangle-exclamation')+'<span>'+esc(BLOCKERS[code] || code)+'</span></li>').join('');
      return (lines.length ? '<ul class="psp-state">'+lines.map(line => '<li>'+line+'</li>').join('')+'</ul>' : '')
        +(blockers ? '<div class="psp-blockers"><p>À régler avant de valider :</p><ul class="tpp-alerts">'+blockers+'</ul></div>' : '');
    }

    // A refused or uncertain write, shown where it was made; the drafts stay, « Relire le relevé » reads the current version.
    function failed() {
      return writeError ? '<p class="al-notice is-error" role="alert">'+esc(writeError)+' <button type="button" class="button compact" data-psp-reread>Relire le relevé</button></p>' : '';
    }

    function actions(row) {
      const rib = row.rib ? '<p class="psp-rib"><span>RIB</span><strong>'+esc(row.rib.replace(/(\d{4})(?=\d)/g, '$1 '))+'</strong></p>'
        : '<p class="psp-rib is-missing">'+icon('triangle-exclamation')+'<span>RIB manquant dans la fiche employé.</span></p>';
      const disabled = busy ? ' disabled' : '';
      let controls = '';
      if (row.statut === 'brouillon' && !row.soi) {
        controls = '<button type="button" class="button primary" data-psp-approve'+(row.actions.valider ? disabled : ' disabled')+'>'+icon('lock')+'<span>'+(busy === 'approve' ? 'Validation…' : 'Valider le relevé')+'</span></button>';
      } else if (row.actions.payer && !payOpen) {
        controls = '<button type="button" class="button primary" data-psp-pay-open'+disabled+'>'+icon('money-bill-transfer')+'<span>Marquer payé</span></button>';
      } else if (row.actions.payer) {
        controls = '<form class="psp-pay" data-psp-pay novalidate><label class="field">Date du virement<input type="date" name="date" value="'+esc(payment.date)+'" max="'+localDay(new Date())+'" min="'+esc(row.mois)+'-01"'+disabled+'></label>'
          +'<label class="field">Référence du virement<input name="reference" maxlength="64" autocomplete="off" value="'+esc(payment.reference)+'"'+disabled+'></label>'
          +'<div class="al-actions"><button type="submit" class="button primary"'+disabled+'>'+icon('check')+'<span>'+(busy === 'pay' ? 'Enregistrement…' : 'Enregistrer le virement')+'</span></button>'
          +'<button type="button" class="button" data-psp-pay-cancel'+disabled+'>Annuler</button></div></form>';
      }
      return '<div class="psp-actions">'+rib+(errorAt === 'state' ? failed() : '')+(controls ? '<div class="al-actions">'+controls+'</div>' : '')+'</div>';
    }

    function detailCard() {
      if (!open) return '';
      const name = data?.releves.find(row => row.user_id === open)?.nom || detail?.nom || '';
      if (!detail) return '<section class="card al-card psp-detail" id="psp-detail" tabindex="-1" aria-busy="'+(!detailError)+'"><div class="tpp-trip-head"><div><h2>'+esc(name || 'Relevé')+'</h2></div></div>'
        +(detailError ? '<p class="al-notice is-error" role="alert">'+esc(detailError)+' <button type="button" class="button compact" data-psp-reread>Réessayer</button></p>' : '<p class="al-loading">Chargement du relevé…</p>')+'</section>';
      const row = detail;
      return '<section class="card al-card psp-detail" id="psp-detail" tabindex="-1" aria-labelledby="psp-detail-title"><div class="tpp-trip-head"><div><h2 id="psp-detail-title">'+esc(row.nom)+'</h2>'
        +'<p>'+esc(['Relevé de '+monthLabel(row.mois).toLocaleLowerCase('fr'), row.contrat ? 'Contrat '+(CONTRACTS[row.contrat] || row.contrat) : 'Contrat à renseigner'].join(' · '))+'</p></div>'
        +'<div class="psp-detail-tools">'+badge(row)+'<button type="button" class="button icon-only" data-psp-close aria-label="Fermer le relevé">'+icon('xmark')+'</button></div></div>'
        +state(row)+trips(row)+adjustments(row)+totals(row)+actions(row)+'</section>';
    }

    function body() {
      if (failure) return '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-psp-retry>Réessayer</button></div></section>';
      if (!data) return '<section class="card al-card" aria-hidden="true"><dl class="al-metrics">'+[0, 1, 2, 3].map(() => '<div><dt><span class="skeleton-bar" style="width:70%"></span></dt><dd><span class="skeleton-bar" style="width:40%"></span></dd></div>').join('')+'</dl></section>'
        +'<p class="visually-hidden" role="status">Chargement des relevés de paie…</p>';
      return metrics()+salaried()+list()+detailCard();
    }

    function paint() {
      if (dead) return;
      const focus = document.activeElement && host.contains(document.activeElement) ? document.activeElement : null;
      const key = !focus ? '' : focus.dataset.pspOpen ? '[data-psp-open="'+focus.dataset.pspOpen+'"]' : focus.dataset.pspMonth ? '[data-psp-month="'+focus.dataset.pspMonth+'"]'
        : focus.name && focus.closest('form') ? (focus.type === 'radio' ? '[name="type"][value="'+focus.value+'"]' : '[name="'+focus.name+'"]') : '';
      const caret = focus && 'selectionStart' in focus ? (() => { try { return focus.selectionStart; } catch { return null; } })() : null;
      host.innerHTML = '<div class="al-page tpp-page psp-page">'+header()+body()+'</div>';
      const again = key ? q(key) : null;
      if (again) { again.focus({preventScroll:true}); if (caret !== null && 'setSelectionRange' in again) try { again.setSelectionRange(caret, caret); } catch {} }
    }

    async function load({quiet = false} = {}) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController(), wanted = month;
      failure = '';
      if (!quiet) { data = null; paint(); }
      try {
        const next = await transport().read(ACTION, {operation:'month', month:wanted}, request.signal, 'POST', {object:true, messages, timeout:60000});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.releves) || !next.totaux) throw Error('Réponse incomplète.');
        data = next;
      } catch (error) {
        if (dead || reading !== request) return;
        if (!quiet) failure = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
      }
      if (dead || reading !== request) return;
      reading = null;
      paint();
    }

    async function read(userId) {
      detailReading?.abort();
      const request = detailReading = new AbortController();
      detail = null; detailError = ''; writeError = ''; paint();
      try {
        const next = await transport().read(ACTION, {operation:'read', month, user_id:String(userId)}, request.signal, 'POST', {object:true, messages, timeout:60000});
        if (dead || detailReading !== request) return;
        if (!Array.isArray(next.voyages) || typeof next.version !== 'string') throw Error('Relevé incomplet.');
        detail = next;
      } catch (error) {
        if (dead || detailReading !== request) return;
        detailError = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
      }
      if (dead || detailReading !== request) return;
      detailReading = null;
      paint();
    }

    function toggle(userId) {
      payOpen = false; writeError = '';
      Object.assign(adjustment, {type:'prime', amount:'', reason:''}); Object.assign(payment, {date:'', reference:''});
      open = open === userId ? 0 : userId;
      detail = null; url();
      if (open) { void read(open).then(() => q('#psp-detail')?.focus({preventScroll:false})); } else { detailReading?.abort(); paint(); }
    }

    // One write at a time, against the version read; the fresh statement comes back, then the month's list is reread quietly.
    async function write(operation, values, success) {
      if (busy || !detail) return false;
      busy = operation; writeError = ''; errorAt = ['adjust', 'remove_adjustment'].includes(operation) ? 'adjust' : 'state'; paint();
      let ok = false;
      try {
        const next = await transport().read(ACTION, {operation, month, user_id:String(detail.user_id), version:detail.version, ...values}, undefined, 'POST', {write:true, object:true, messages:writeMessages, timeout:30000});
        if (dead) return false;
        if (!Array.isArray(next.voyages) || typeof next.version !== 'string') throw Error(writeMessages.uncertain);
        detail = next; ok = true; notice(success);
      } catch (error) { if (dead) return false; writeError = error.message || writeMessages.failed; }
      busy = ''; paint();
      if (ok) void load({quiet:true});
      return ok;
    }

    async function approve() {
      const row = detail;
      if (!row || !row.actions.valider) return;
      const details = [{label:'Accompagnateur', value:row.nom}, {label:'Mois', value:monthLabel(row.mois)}, {label:'Total', value:money(row.totaux.total)}];
      if (row.en_attente) details.push({label:'Voyages en attente', value:plural(row.en_attente, 'voyage deviendra définitif', 'voyages deviendront définitifs')});
      const accepted = await confirm({title:'Valider le relevé', message:'Les montants seront figés : un changement ultérieur d’un voyage ne modifiera plus ce relevé.', confirmLabel:'Valider le relevé', details});
      if (accepted) await write('approve', {}, 'Relevé validé.');
    }

    function go(step) { month = shift(month, step); open = 0; detail = null; payOpen = false; url(); void load(); }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control) || control.disabled) return;
      if (control.matches('[data-psp-retry]')) void load();
      else if (control.matches('[data-psp-month]')) go(Number(control.dataset.pspMonth));
      else if (control.matches('[data-psp-open]')) toggle(Number(control.dataset.pspOpen));
      else if (control.matches('[data-psp-close]')) { const was = open; toggle(open); q('[data-psp-open="'+was+'"]')?.focus(); }
      else if (control.matches('[data-psp-reread]')) void read(open);
      else if (control.matches('[data-psp-remove]')) void write('remove_adjustment', {adjustment:control.dataset.pspRemove}, 'Retirée du relevé.');
      else if (control.matches('[data-psp-approve]')) void approve();
      else if (control.matches('[data-psp-pay-open]')) { payOpen = true; payment.date ||= localDay(new Date()); paint(); q('[data-psp-pay] [name="reference"]')?.focus(); }
      else if (control.matches('[data-psp-pay-cancel]')) { payOpen = false; writeError = ''; paint(); q('[data-psp-pay-open]')?.focus(); }
    });
    on('input', event => {
      const input = event.target, form = input.closest('form');
      if (form?.matches('[data-psp-adjust]') && input.name in adjustment) adjustment[input.name] = input.value;
      else if (form?.matches('[data-psp-pay]') && input.name in payment) payment[input.name] = input.value;
    });
    on('change', event => { if (event.target.name === 'type' && event.target.closest('[data-psp-adjust]')) adjustment.type = event.target.value; });
    on('submit', event => {
      const form = event.target;
      if (form.matches('[data-psp-adjust]')) {
        event.preventDefault();
        adjustment.type = new FormData(form).get('type') === 'retenue' ? 'retenue' : 'prime';
        void write('adjust', {type:adjustment.type, amount:adjustment.amount, reason:adjustment.reason}, adjustment.type === 'prime' ? 'Prime ajoutée.' : 'Retenue ajoutée.')
          .then(ok => { if (ok) { adjustment.amount = ''; adjustment.reason = ''; paint(); q('[data-psp-adjust] [name="amount"]')?.focus(); } });
      } else if (form.matches('[data-psp-pay]')) {
        event.preventDefault();
        void write('pay', {date:payment.date, reference:payment.reference}, 'Virement enregistré.').then(ok => { if (ok) { payOpen = false; payment.reference = ''; paint(); } });
      } else if (form.matches('[data-psp-other]')) {
        event.preventDefault();
        const id = Number(new FormData(form).get('user_id'));
        if (id) { open = 0; toggle(id); }
      }
    });

    const ready = load().then(() => { if (open) return read(open); });
    return {ready, busy:() => !!(reading || detailReading || busy), reload:() => load({quiet:true}), destroy() { dead = true; events.abort(); reading?.abort(); detailReading?.abort(); }};
  }

  window.TriplanNextPayStatements = {mount};
})();
