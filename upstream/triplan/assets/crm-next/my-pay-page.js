/* « Ma paie » (#1372, RH-06; #1376, RH-16): the signed-in person's own monthly statements once finance has approved them, and
   the salaried staff's payslips (« bulletins »: the month's amounts and the PDF) once the accountant has approved the rules.
   Read only:
   each trip with its paid nights, rate, trip pay and commission share, the bonuses and deductions with their reason, the
   total and whether the transfer was made. Read through the personal operation my_pay of triplan_next_personal, which
   serves only the signed-in account (it refuses any user_id). Drafts are not shown: their amounts can still change.
   The layout is « Relevés de paie »'s (pay-statements.css), without its finance controls. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_personal';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const money = value => value === null || value === undefined || value === '' ? '—' : numbers.format(Number(value))+' MAD';
  const percent = value => value === null || value === undefined ? '—' : new Intl.NumberFormat('fr-FR', {maximumFractionDigits:2}).format(Number(value))+' %';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const day = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short'}) : '';
  const fullDay = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'}) : '';
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); const text = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'}); return text.charAt(0).toUpperCase()+text.slice(1); };
  const ROLES = {accompagnateur:'Accompagnateur', reperage:'Repérage'};
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès à votre paie refusé.', failed:'Votre paie est indisponible. Réessayez.'};

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    let rows = null, payslips = [], failure = '', reading = null, dead = false;

    function trip(row) {
      const dates = row.date_retour && row.date_retour !== row.date_depart ? day(row.date_depart)+' – '+day(row.date_retour) : day(row.date_depart);
      const share = row.role === 'reperage' ? '<span class="tpp-muted">Aucune</span>' : money(row.commission)
        +(row.commission !== null && row.taux !== null ? '<small>'+esc(percent(row.taux))+' de '+esc(money(row.marge))+' ÷ '+esc(plural(row.parts, 'part', 'parts'))+'</small>' : '')
        +(row.terrain ? '' : '<small>Sans application terrain</small>');
      return '<tr><th scope="row"><strong>'+esc(row.nom)+'</strong><small>'+esc([row.destination || (row.prive ? 'Voyage privé' : ''), dates].filter(Boolean).join(' · '))+'</small></th>'
        +'<td data-label="Rôle">'+esc(ROLES[row.role] || row.role)+'</td>'
        +'<td data-label="Nuits payées" class="is-number">'+(row.unites === null ? '—' : esc(String(row.unites)))+'</td>'
        +'<td data-label="Tarif" class="is-number">'+(row.tarif ? money(row.tarif)+'<small>'+(row.source_tarif === 'destination' ? 'Tarif de la destination' : 'Tarif personnel')+'</small>' : '—')+'</td>'
        +'<td data-label="Paie du voyage" class="is-number">'+money(row.paie_voyage)+'</td>'
        +'<td data-label="Commission" class="is-number">'+share+'</td>'
        +'<td data-label="Total" class="is-number tpp-total">'+money(row.total)+'</td></tr>';
    }

    function statement(row, index) {
      const paid = row.statut === 'paye' && row.paiement;
      const badge = paid ? '<span class="badge psp-badge is-paid">'+icon('circle-check')+'Payé</span>' : '<span class="badge psp-badge is-approved">'+icon('lock')+'Validé, virement à venir</span>';
      const t = row.totaux;
      const trips = row.voyages.length ? '<div class="tpp-table-wrap"><table class="tpp-table"><thead><tr><th scope="col">Voyage</th><th scope="col">Rôle</th><th scope="col" class="is-number">Nuits payées</th>'
        +'<th scope="col" class="is-number">Tarif</th><th scope="col" class="is-number">Paie du voyage</th><th scope="col" class="is-number">Commission</th><th scope="col" class="is-number">Total</th></tr></thead>'
        +'<tbody>'+row.voyages.map(trip).join('')+'</tbody></table></div>' : '<p class="tpp-muted psp-empty">Aucun voyage ce mois.</p>';
      const adjustments = row.ajustements.length ? '<section class="psp-block"><h3>Primes et retenues</h3><ul class="psp-adj">'+row.ajustements.map(item => '<li><span class="psp-adj-kind is-'+esc(item.type)+'">'
        +(item.type === 'prime' ? 'Prime' : 'Retenue')+'</span><span class="psp-adj-reason">'+esc(item.motif)+'</span><strong class="psp-adj-amount">'+esc((item.type === 'prime' ? '+' : '−')+money(item.montant))+'</strong></li>').join('')+'</ul></section>' : '';
      const totals = '<dl class="psp-totals">'+[['Paie des voyages', money(t.paie_voyage)], ['Commissions', money(t.commission)], ['Primes', '+'+money(t.primes)], ['Retenues', '−'+money(t.retenues)]]
        .map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'<div class="is-total"><dt>Total du mois</dt><dd>'+esc(money(t.total))+'</dd></div></dl>';
      const state = paid ? '<p class="psp-paid-line">'+icon('money-bill-transfer')+'<span>Virement du '+esc(fullDay(row.paiement.date))+' · réf. '+esc(row.paiement.reference)+'</span></p>'
        : '<p class="psp-paid-line">'+icon('lock')+'<span>Validé par la finance'+(row.valide_le ? ' le '+esc(fullDay(row.valide_le)) : '')+'. Le virement n’est pas encore noté.</span></p>';
      return '<details class="card al-card mpp-month"'+(index === 0 ? ' open' : '')+'><summary><span class="mpp-title"><strong>'+esc(monthLabel(row.mois))+'</strong>'
        +'<small>'+esc(plural(row.voyages.length, 'voyage', 'voyages'))+'</small></span>'+badge+'<strong class="mpp-total">'+esc(money(t.total))+'</strong></summary>'
        +'<div class="mpp-body">'+state+trips+adjustments+totals+'</div></details>';
    }

    // A salaried month: its main amounts, then the payslip PDF, served to this person only (Payslip::download()).
    function payslip(row, index) {
      const paid = row.statut === 'paye' && row.paiement;
      const badge = paid ? '<span class="badge psp-badge is-paid">'+icon('circle-check')+'Payé</span>' : '<span class="badge psp-badge is-approved">'+icon('lock')+'Validé, virement à venir</span>';
      const totals = '<dl class="psp-totals">'+[['Salaire brut', money(row.brut)], ['Cotisations', '−'+money(row.cotisations)], ['Impôt sur le revenu', '−'+money(row.impot)]]
        .map(([label, value]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'<div class="is-total"><dt>Net à payer</dt><dd>'+esc(money(row.net))+'</dd></div></dl>';
      const state = paid ? '<p class="psp-paid-line">'+icon('money-bill-transfer')+'<span>Virement du '+esc(fullDay(row.paiement.date))+' · réf. '+esc(row.paiement.reference)+'</span></p>'
        : '<p class="psp-paid-line">'+icon('lock')+'<span>Validé par la finance'+(row.valide_le ? ' le '+esc(fullDay(row.valide_le)) : '')+'. Le virement n’est pas encore noté.</span></p>';
      return '<details class="card al-card mpp-month"'+(index === 0 ? ' open' : '')+'><summary><span class="mpp-title"><strong>'+esc(monthLabel(row.mois))+'</strong><small>Bulletin de paie</small></span>'+badge+'<strong class="mpp-total">'+esc(money(row.net))+'</strong></summary>'
        +'<div class="mpp-body">'+state+totals+'<div class="al-actions"><a class="button primary" href="'+esc(row.url)+'" download>'+icon('file-pdf')+'<span>Télécharger le bulletin</span></a></div></div></details>';
    }

    function paint() {
      if (dead) return;
      let body;
      if (failure) body = '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-mpp-retry>Réessayer</button></div></section>';
      else if (!rows) body = '<section class="card al-card" aria-hidden="true"><span class="skeleton-bar" style="width:40%"></span><span class="skeleton-bar" style="width:70%"></span></section><p class="visually-hidden" role="status">Chargement de votre paie…</p>';
      else if (!rows.length && !payslips.length) body = '<section class="card al-card tpp-none"><p>'+icon('wallet')+'Aucun relevé ni bulletin de paie disponible pour le moment.</p></section>';
      else body = [...rows.map(row => [statement, row]), ...payslips.map(row => [payslip, row])].sort(([, a], [, b]) => b.mois.localeCompare(a.mois)).map(([render, row], index) => render(row, index)).join('');
      host.innerHTML = '<div class="al-page tpp-page psp-page mpp-page"><header class="al-head"><div><p class="al-eyebrow">'+icon('wallet')+'Personnel</p><h1>Ma paie</h1>'
        +'<p>Vos relevés et bulletins de paie, par mois.</p></div></header>'+body+'</div>';
    }

    async function load() {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      failure = ''; rows = null; paint();
      try {
        const next = await transport().read(ACTION, {operation:'my_pay'}, request.signal, 'POST', {object:true, messages, timeout:30000});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.releves) || !Array.isArray(next.bulletins)) throw Error('Réponse incomplète.');
        rows = next.releves; payslips = next.bulletins;
      } catch (error) {
        if (dead || reading !== request) return;
        failure = error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);
      }
      if (dead || reading !== request) return;
      reading = null;
      paint();
    }

    on('click', event => { if (event.target.closest('[data-mpp-retry]')) void load(); });
    const ready = load();
    return {ready, busy:() => !!reading, reload:() => load(), destroy() { dead = true; events.abort(); reading?.abort(); }};
  }

  window.TriplanNextMyPay = {mount};
})();
