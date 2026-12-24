/* « RH › Paie des salariés » (#1375): the salaried staff's month as the server computes it (Payroll, triplan_next_payroll):
   base salary, bonuses finance enters with a reason, a Team accompagnateur's commission share, gross, contributions, income
   tax and net, from the payroll settings in force on the month's last day. An amount the server cannot compute yet is « — »,
   never 0, and what is missing is named. Finance approves each person's month, then records the bank transfer; until then an
   administrator can reopen it with a reason (#1568). Every write names the version finance read (409 when it moved); the server checks the right (page
   rh.payroll and action hr.approve-pay) on every request and refuses a person's own payroll. Frame, states and forms are
   « Relevés de paie »'s (.psp-*, .tpp-*, .al-*); « Réglages » is payroll-settings.js. Until an administrator records the
   accountant's sign-off on the month's settings (#1376), the month is marked as a test and its payslip is a « spécimen ». */
(() => {
  'use strict';
  const ACTION = 'triplan_next_payroll';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const numbers = new Intl.NumberFormat('fr-FR', {minimumFractionDigits:2, maximumFractionDigits:2});
  const none = value => value === null || value === undefined || value === '';
  const amount = value => none(value) ? '—' : numbers.format(Number(value));
  const money = value => none(value) ? '—' : amount(value)+' MAD';
  const minus = value => none(value) ? '—' : (Number(value) ? '−' : '')+amount(value);
  const percent = value => none(value) ? '' : new Intl.NumberFormat('fr-FR', {maximumFractionDigits:4}).format(Number(value))+' %';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const day = value => value ? new Date(value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'short'}) : '';
  const fullDay = value => value ? new Date(value.length > 10 ? value : value+'T12:00:00').toLocaleDateString('fr-FR', {day:'numeric', month:'long', year:'numeric'}) : '';
  const monthLabel = value => { const [y, m] = value.split('-').map(Number); const text = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {month:'long', year:'numeric'}); return text.charAt(0).toUpperCase()+text.slice(1); };
  const lower = value => monthLabel(value).toLocaleLowerCase('fr');
  const ofMonth = value => (/^[aeo]/.test(lower(value)) ? 'd’' : 'de ')+lower(value);
  const shift = (value, step) => { const [y, m] = value.split('-').map(Number); const date = new Date(y, m - 1 + step, 1); return date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0'); };
  const localDay = date => date.getFullYear()+'-'+String(date.getMonth() + 1).padStart(2, '0')+'-'+String(date.getDate()).padStart(2, '0');
  const previousMonth = () => shift(localDay(new Date()).slice(0, 7), -1);
  const CONTRACTS = {freelance:'Freelance', cdi:'CDI', cdd:'CDD', stage:'Stage'};
  const COLUMNS = [['salaire', 'Salaire'], ['primes', 'Primes'], ['commission', 'Commission'], ['brut', 'Brut'], ['cnss', 'CNSS'], ['amo', 'AMO'], ['impot', 'Impôt'], ['net', 'Net']];
  const BLOCKERS = {contrat_manquant:'Type de contrat à renseigner dans la fiche employé.', contrat_non_salarie:'Le contrat de la fiche employé n’est plus un contrat salarié.',
    salaire_manquant:'Aucun salaire de base en vigueur ce mois dans la fiche employé.',
    salaire_en_cours_de_mois:'Le salaire change en cours de mois : la règle du comptable n’est pas encore connue.', debut_manquant:'Date de début du contrat à renseigner dans la fiche employé.',
    mois_partiel:'Mois travaillé en partie : la règle du comptable n’est pas encore connue.', mois_futur:'Le mois n’a pas commencé.', releve_valide:'Un relevé Freelance est déjà validé pour ce mois.',
    taux_manquant:'Pourcentage de commission non réglé (« Paie des voyages › Réglages »).', dates_manquantes:'Dates d’un voyage manquantes.', voyage_en_cours:'Un voyage n’est pas encore rentré : validez après son retour.',
    reglages_absents:'Aucun réglage de paie en vigueur à la fin du mois.', reglages_incomplets:'Réglages de paie incomplets.', net_negatif:'Le net est négatif.'};
  const ASIDE = {contrat_manquant:'type de contrat à renseigner', freelance_bureau:'Freelance hors accompagnateurs : aucune paie prévue ici', contrat_termine:'contrat terminé, sans date de départ', compte_ferme:'compte fermé, sans date de départ',
    commission_hors_contrat:'commission d’un voyage rentré en dehors du contrat'};
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Connexion impossible. Réessayez.',
    invalid:'Réponse invalide ou session expirée. Rechargez la page.', denied:'Accès à la paie des salariés refusé.', failed:'Paie indisponible. Réessayez.'};
  const writeMessages = {...messages, failed:'Enregistrement impossible.', uncertain:'Enregistrement non confirmé. Relisez la paie avant de réessayer.'};

  function badge(row) {
    if (row.statut === 'paye') return '<span class="badge psp-badge is-paid">'+icon('circle-check')+'Payé</span>';
    if (row.statut === 'valide') return '<span class="badge psp-badge is-approved">'+icon('lock')+'Validé</span>';
    if (row.blocages.length) return '<span class="badge psp-badge is-blocked">'+icon('triangle-exclamation')+'Incomplet</span>';
    return '<span class="badge psp-badge is-draft">'+icon('hourglass-half')+'À valider</span>';
  }

  function mount(host, options = {}) {
    const transport = () => options.transport || window.CrmNextTransport;
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm.open(spec));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const q = selector => host.querySelector(selector);
    let month = /^\d{4}-(0[1-9]|1[0-2])$/.test(options.month || '') ? options.month : previousMonth();
    let data = null, failure = '', reading = null, dead = false, settings = null, settingsOpen = false;
    let open = Number(options.userId) || 0, detail = null, detailError = '', detailReading = null;
    let busy = '', writeError = '', errorAt = '', payOpen = false, reopenOpen = false;
    const bonus = {amount:'', reason:''}, payment = {date:'', reference:''}, reopening = {reason:''};
    host.innerHTML = '<div class="al-page tpp-page psp-page prp-page"><div data-prp-head></div><div data-prp-settings hidden></div><div class="prp-body" data-prp-body></div></div>';

    function url() {
      const next = new URL(location.href); next.searchParams.set('month', month);
      if (open) next.searchParams.set('user_id', String(open)); else next.searchParams.delete('user_id');
      history.replaceState(history.state, '', next);
    }

    function header() {
      return '<header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('id-card')+'RH</p><h1>Paie des salariés</h1>'
        +'<p>Équipe bureau et accompagnateurs Team. Une paie payée ne change plus.</p></div>'
        +'<div class="tpp-tools page-toolbar"><div class="tpp-month" role="group" aria-label="Mois de paie">'
        +'<button type="button" class="button icon-only" data-prp-month="-1" aria-label="Mois précédent">'+icon('chevron-left')+'</button>'
        +'<h2 aria-live="polite">'+esc(monthLabel(month))+'</h2>'
        +'<button type="button" class="button icon-only" data-prp-month="1" aria-label="Mois suivant">'+icon('chevron-right')+'</button></div>'
        +'<button type="button" class="button" data-prp-settings-toggle aria-expanded="'+settingsOpen+'">'+icon('sliders')+'<span>Réglages</span></button></div></header>';
    }

    function metrics() {
      const t = data.totaux;
      const items = [['Salariés', String(t.salaries)], ['À valider', String(t.a_valider)], ['Validés à payer', money(t.a_payer), plural(t.valides, 'paie', 'paies')], ['Payés', money(t.paye), plural(t.payes, 'paie', 'paies')]];
      return '<dl class="al-metrics tpp-metrics">'+items.map(([label, value, note]) => '<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+(note ? '<small>'+esc(note)+'</small>' : '')+'</dd></div>').join('')+'</dl>';
    }

    // The settings of the month, when they stop everyone's approval.
    function settingsNotice() {
      const used = data.reglages;
      // Complete but not approved by the accountant (RH-17): a test month, without payslips.
      if (used && !used.manquants.length) return used.approuves ? '' : '<p class="al-notice prp-notice" role="status">'+icon('flask')+'<span><strong>Mois de test.</strong> Le comptable n’a pas encore approuvé ces réglages : les bulletins sont des spécimens, invisibles pour les employés.</span></p>';
      const text = used ? 'Réglages du '+fullDay(used.debut)+' : '+plural(used.manquants.length, 'valeur manquante', 'valeurs manquantes')+'. Aucune paie ne peut être validée.'
        : 'Aucun réglage de paie en vigueur à la fin '+ofMonth(month)+' : aucune paie ne peut être validée.';
      return '<p class="al-notice prp-notice" role="status">'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span>'
        +(settingsOpen ? '' : '<button type="button" class="button compact" data-prp-settings-toggle>Ouvrir les réglages</button>')+'</p>';
    }

    function aside() {
      const rows = data.a_verifier;
      if (!rows.length) return '';
      return '<details class="card al-card psp-salaried"><summary>'+icon('circle-info')+esc(plural(rows.length, 'personne n’est pas dans cette paie', 'personnes ne sont pas dans cette paie'))+' : fiche employé à vérifier.</summary><ul>'
        +rows.map(row => '<li>'+esc(row.nom)+' · '+esc(ASIDE[row.raison] || row.raison)+'</li>').join('')+'</ul></details>';
    }

    // Unpaid leave of the month (#1377): information for finance, the CRM deducts nothing.
    const unpaid = row => row.conges_sans_solde > 0 ? 'Congé sans solde : '+plural(row.conges_sans_solde, 'jour', 'jours').replace('.', ',') : '';

    function listRow(row) {
      const expanded = open === row.user_id, about = [CONTRACTS[row.contrat] || row.contrat, row.poste].filter(Boolean).join(' · ');
      return '<tr class="'+(expanded ? 'is-open' : '')+'"><th scope="row"><button type="button" class="psp-open" data-prp-open="'+row.user_id+'" aria-expanded="'+expanded+'" aria-controls="prp-detail">'
        +icon(expanded ? 'chevron-down' : 'chevron-right')+'<span><strong>'+esc(row.nom)+'</strong>'+(about ? '<small>'+esc(about)+'</small>' : '')
        +(row.ecart ? '<small class="psp-gap-flag">Commission changée depuis la validation</small>' : '')+(row.ecart_salaire ? '<small class="psp-gap-flag">Salaire changé depuis la validation</small>' : '')+(unpaid(row) ? '<small class="prp-leave">'+esc(unpaid(row))+'</small>' : '')+'</span></button></th>'
        +COLUMNS.map(([key, label]) => '<td data-label="'+label+'" class="is-number'+(key === 'net' ? ' tpp-total' : '')+'">'+amount(row.montants[key])+'</td>').join('')
        +'<td data-label="État">'+badge(row)+'</td></tr>';
    }

    function list() {
      if (!data.salaries.length) return '<section class="card al-card tpp-none"><p>'+icon('user-slash')+'Aucun salarié avec un contrat en cours en '+esc(lower(month))+'.</p></section>';
      return '<section class="card al-card psp-list" aria-labelledby="prp-list-title"><div class="al-card-head"><h2 id="prp-list-title">Récapitulatif du mois</h2><p class="tpp-muted">Montants en MAD</p></div><div class="tpp-table-wrap"><table class="tpp-table psp-table prp-table"><thead><tr>'
        +'<th scope="col">Employé</th>'+COLUMNS.map(([, label]) => '<th scope="col" class="is-number">'+label+'</th>').join('')+'<th scope="col">État</th></tr></thead><tbody>'
        +data.salaries.map(listRow).join('')+'</tbody><tfoot><tr><th scope="row">Total</th>'
        +COLUMNS.map(([key, label]) => '<td data-label="'+label+'" class="is-number tpp-total">'+amount(data.totaux[key])+'</td>').join('')+'<td></td></tr></tfoot></table></div></section>';
    }

    function state(row) {
      const lines = [], approved = row.statut === 'valide', gap = (label, value) => icon('triangle-exclamation')+'<span>'+label+' a changé de <strong>'+esc((Number(value) > 0 ? '+' : '')+money(value))+'</strong> depuis la validation.'+(approved ? '' : ' Cette paie reste telle quelle : la correction se fait sur le mois suivant.')+'</span>';
      lines.push(...(row.reouvertures || []).map(item => icon('lock-open')+'<span>Rouverte le '+esc(fullDay(item.le))+(item.par ? ' par '+esc(item.par) : '')+' : « '+esc(item.motif)+' ». Net validé avant : '+esc(money(item.net))+'.</span>'));
      if (row.validation) lines.push(icon('lock')+'<span>Validé le '+esc(fullDay(row.validation.le))+(row.validation.par ? ' par '+esc(row.validation.par) : '')+'. '+(approved ? 'Un administrateur peut rouvrir cette paie jusqu’au virement.' : 'Les montants ne changent plus.')+'</span>');
      if (row.paiement) lines.push(icon('money-bill-transfer')+'<span>Virement du '+esc(fullDay(row.paiement.date))+' · réf. '+esc(row.paiement.reference)+(row.paiement.par ? ' · noté par '+esc(row.paiement.par) : '')+'</span>');
      if (row.ecart) lines.push(gap('La commission', row.ecart));
      if (row.ecart_salaire) lines.push(gap('Le salaire de base', row.ecart_salaire));
      if (row.statut !== 'brouillon' && !row.reglages.approuves) lines.push(icon('flask')+'<span>Mois de test : l’employé ne voit aucun bulletin avant l’accord du comptable.</span>');
      else if (approved) lines.push(icon('file-pdf')+'<span>L’employé verra son bulletin une fois le virement noté.</span>');
      if (unpaid(row)) lines.push(icon('umbrella-beach')+'<span>'+esc(unpaid(row))+' en '+esc(lower(row.mois))+'. Rien n’est déduit : à vous de décider.</span>');
      if (row.soi) lines.push(icon('user-lock')+'<span>Votre propre paie : un autre membre de la finance la traite.</span>');
      const blockers = row.blocages.map(code => '<li>'+icon('triangle-exclamation')+'<span>'+esc(BLOCKERS[code] || code)
        +(code === 'reglages_incomplets' ? ' Manque : '+esc(row.reglages.manquants.join(' ; '))+'.' : '')+'</span></li>').join('');
      return (lines.length ? '<ul class="psp-state">'+lines.map(line => '<li>'+line+'</li>').join('')+'</ul>' : '')
        +(blockers ? '<div class="psp-blockers"><p>À régler avant de valider :</p><ul class="tpp-alerts">'+blockers+'</ul></div>' : '');
    }

    function trips(row) {
      if (!row.voyages.length) return '';
      const tr = trip => {
        const dates = trip.date_retour && trip.date_retour !== trip.date_depart ? day(trip.date_depart)+' – '+day(trip.date_retour) : day(trip.date_depart);
        const share = trip.commission !== null && trip.taux !== null ? percent(trip.taux)+' de '+money(trip.marge)+' ÷ '+plural(trip.parts, 'part', 'parts') : '';
        const status = trip.en_attente_a_la_validation ? '<span class="tpp-muted">Validé avant le bilan</span>'
          : trip.statut === 'definitif' ? '<span class="badge tpp-badge is-final">'+icon('circle-check')+'Définitive</span>' : '<span class="badge tpp-badge is-pending">'+icon('hourglass-half')+'En attente</span>';
        return '<tr><th scope="row"><strong>'+esc(trip.nom)+'</strong><small>'+esc([trip.destination || (trip.prive ? 'Voyage privé' : ''), dates].filter(Boolean).join(' · '))+'</small>'
          +(trip.sans_prix_achat ? '<span class="tpp-flag">'+icon('triangle-exclamation')+esc(plural(trip.sans_prix_achat, 'extra sans prix d’achat', 'extras sans prix d’achat'))+'</span>' : '')+'</th>'
          +'<td data-label="Commission" class="is-number">'+money(trip.commission)+(share ? '<small>'+esc(share)+'</small>' : '')+'</td><td data-label="État">'+status+'</td></tr>';
      };
      return '<section class="psp-block" aria-labelledby="prp-trips-title"><h3 id="prp-trips-title">Commission des voyages rentrés ce mois</h3><div class="tpp-table-wrap"><table class="tpp-table"><thead><tr><th scope="col">Voyage</th>'
        +'<th scope="col" class="is-number">Commission</th><th scope="col">État</th></tr></thead><tbody>'+row.voyages.map(tr).join('')+'</tbody></table></div></section>';
    }

    function bonuses(row) {
      const editable = row.actions.modifier, disabled = busy ? ' disabled' : '';
      const items = row.primes.map(item => '<li><span class="psp-adj-reason">'+esc(item.motif)+(item.par ? '<small>'+esc(item.par)+'</small>' : '')+'</span><strong class="psp-adj-amount">+'+esc(money(item.montant))+'</strong>'
        +(editable ? '<button type="button" class="button icon-only compact" data-prp-remove="'+esc(item.id)+'" aria-label="Retirer : '+esc(item.motif)+'"'+disabled+'>'+icon('xmark')+'</button>' : '')+'</li>').join('');
      if (!items && !editable) return '';
      const form = editable ? '<form class="psp-adj-form" data-prp-bonus novalidate><label class="field psp-amount">Montant (MAD)<input name="amount" inputmode="decimal" autocomplete="off" value="'+esc(bonus.amount)+'"'+disabled+'></label>'
        +'<label class="field psp-reason">Motif<input name="reason" maxlength="200" autocomplete="off" value="'+esc(bonus.reason)+'" placeholder="Ex. objectif de vente atteint"'+disabled+'></label>'
        +'<button type="submit" class="button"'+disabled+'>'+icon('plus')+'<span>'+(busy === 'bonus' ? 'Ajout…' : 'Ajouter')+'</span></button></form>' : '';
      return '<section class="psp-block" aria-labelledby="prp-bonus-title"><h3 id="prp-bonus-title">Primes</h3>'
        +(items ? '<ul class="psp-adj">'+items+'</ul>' : '<p class="tpp-muted psp-empty">Aucune prime.</p>')+form+(errorAt === 'bonus' ? failed() : '')+'</section>';
    }

    // Gross to net, line by line, as the server computed it.
    function steps(row) {
      const m = row.montants, c = row.calcul;
      const line = (label, value, base = '', rate = '', kind = '') => '<tr'+(kind ? ' class="is-'+kind+'"' : '')+'><th scope="row">'+esc(label)+(rate ? '<small class="prp-basis">'+esc(rate+' de '+base)+'</small>' : '')+'</th><td class="is-number">'+esc(base)+'</td><td class="is-number">'+esc(rate)+'</td><td class="is-number">'+esc(value)+'</td></tr>';
      const lines = [line('Salaire de base', amount(m.salaire)), line('Primes', amount(m.primes)), line('Commission sur les extras', amount(m.commission)), line('Brut', amount(m.brut), '', '', 'sum')];
      if (c) {
        lines.push(...c.cotisations.map(item => line(item.libelle, minus(item.montant), amount(item.assiette), percent(item.taux))));
        lines.push(line('Brut soumis à l’impôt', amount(c.brut_imposable), '', '', 'note'));
        if (Number(c.cotisations_retirees)) lines.push(line('Cotisations retirées avant l’impôt', minus(c.cotisations_retirees), '', '', 'note'));
        lines.push(...c.deductions.map(item => line(item.libelle, minus(item.montant), amount(item.assiette), percent(item.taux), 'note')));
        lines.push(line('Base de l’impôt', amount(c.base_imposable), '', '', 'note'), line('Impôt sur le revenu', minus(c.impot), amount(c.base_imposable)));
      }
      lines.push(line('Net à payer', money(m.net), '', '', 'total'));
      return '<section class="psp-block" aria-labelledby="prp-steps-title"><h3 id="prp-steps-title">Du brut au net</h3><div class="tpp-table-wrap"><table class="prp-steps"><thead><tr><th scope="col">Élément</th><th scope="col" class="is-number">Base</th>'
        +'<th scope="col" class="is-number">Taux</th><th scope="col" class="is-number">Montant (MAD)</th></tr></thead><tbody>'+lines.join('')+'</tbody></table></div>'
        +(row.reglages ? '<p class="tpp-muted">Réglages en vigueur depuis le '+esc(fullDay(row.reglages.debut))+'.</p>' : '')+'</section>';
    }

    // A refused or uncertain write, shown where it was made; the drafts stay, « Relire la paie » reads the current version.
    function failed() {
      return writeError ? '<p class="al-notice is-error" role="alert">'+esc(writeError)+' <button type="button" class="button compact" data-prp-reread>Relire la paie</button></p>' : '';
    }

    function actions(row) {
      const rib = row.rib ? '<p class="psp-rib"><span>RIB</span><strong>'+esc(row.rib.replace(/(\d{4})(?=\d)/g, '$1 '))+'</strong></p>'
        : '<p class="psp-rib is-missing">'+icon('triangle-exclamation')+'<span>RIB manquant dans la fiche employé.</span></p>';
      const cnss = row.cnss_manquant ? '<p class="psp-rib is-missing">'+icon('triangle-exclamation')+'<span>N° CNSS manquant dans la fiche employé.</span></p>' : '';
      const disabled = busy ? ' disabled' : '';
      let controls = '', form = '';
      if (row.statut === 'brouillon' && !row.soi) {
        controls = '<button type="button" class="button primary" data-prp-approve'+(row.actions.valider ? disabled : ' disabled')+'>'+icon('lock')+'<span>'+(busy === 'approve' ? 'Validation…' : 'Valider la paie')+'</span></button>';
      } else if (row.actions.rouvrir && reopenOpen) {
        form = '<form class="psp-pay prp-reopen" data-prp-reopen novalidate><label class="field">Motif de la réouverture<input name="reason" maxlength="200" autocomplete="off" value="'+esc(reopening.reason)+'"'+disabled+'></label>'
          +'<div class="al-actions"><button type="submit" class="button primary"'+disabled+'>'+icon('lock-open')+'<span>'+(busy === 'reopen' ? 'Réouverture…' : 'Rouvrir la paie')+'</span></button>'
          +'<button type="button" class="button" data-prp-reopen-cancel'+disabled+'>Annuler</button></div></form>';
      } else if (row.actions.payer && !payOpen) {
        controls = '<button type="button" class="button primary" data-prp-pay-open'+disabled+'>'+icon('money-bill-transfer')+'<span>Marquer payé</span></button>'
          +(row.actions.rouvrir ? '<button type="button" class="button" data-prp-reopen-open'+disabled+'>'+icon('lock-open')+'<span>Rouvrir</span></button>' : '');
      } else if (row.actions.payer) {
        form = '<form class="psp-pay" data-prp-pay novalidate><label class="field">Date du virement<input type="date" name="date" value="'+esc(payment.date)+'" max="'+localDay(new Date())+'" min="'+esc(row.mois)+'-01"'+disabled+'></label>'
          +'<label class="field">Référence du virement<input name="reference" maxlength="64" autocomplete="off" value="'+esc(payment.reference)+'"'+disabled+'></label>'
          +'<div class="al-actions"><button type="submit" class="button primary"'+disabled+'>'+icon('check')+'<span>'+(busy === 'pay' ? 'Enregistrement…' : 'Enregistrer le virement')+'</span></button>'
          +'<button type="button" class="button" data-prp-pay-cancel'+disabled+'>Annuler</button></div></form><p class="tpp-muted">Une fois payée, cette paie ne change plus.</p>';
      }
      const payslip = row.bulletin ? '<a class="button" href="'+esc(row.bulletin)+'" download>'+icon('file-pdf')+'<span>'+(row.bulletin_specimen ? 'Spécimen du bulletin' : 'Bulletin de paie')+'</span></a>' : '';
      return '<div class="psp-actions">'+rib+cnss+(errorAt === 'state' ? failed() : '')+form+(payslip || controls ? '<div class="al-actions">'+controls+payslip+'</div>' : '')+'</div>';
    }

    function detailCard() {
      if (!open) return '';
      const name = data?.salaries.find(row => row.user_id === open)?.nom || detail?.nom || '';
      if (!detail) return '<section class="card al-card psp-detail" id="prp-detail" tabindex="-1" aria-busy="'+(!detailError)+'"><div class="tpp-trip-head"><div><h2>'+esc(name || 'Paie')+'</h2></div></div>'
        +(detailError ? '<p class="al-notice is-error" role="alert">'+esc(detailError)+' <button type="button" class="button compact" data-prp-reread>Réessayer</button></p>' : '<p class="al-loading">Chargement de la paie…</p>')+'</section>';
      const row = detail;
      return '<section class="card al-card psp-detail" id="prp-detail" tabindex="-1" aria-labelledby="prp-detail-title"><div class="tpp-trip-head"><div><h2 id="prp-detail-title">'+esc(row.nom)+'</h2>'
        +'<p>'+esc(['Paie '+ofMonth(row.mois), row.contrat ? CONTRACTS[row.contrat] || row.contrat : 'Contrat à renseigner', row.poste].filter(Boolean).join(' · '))+'</p></div>'
        +'<div class="psp-detail-tools">'+badge(row)+'<button type="button" class="button icon-only" data-prp-close aria-label="Fermer la paie">'+icon('xmark')+'</button></div></div>'
        +state(row)+trips(row)+bonuses(row)+steps(row)+actions(row)+'</section>';
    }

    function body() {
      if (failure) return '<section class="card al-card al-error" role="alert">'+icon('triangle-exclamation')+'<p>'+esc(failure)+'</p><div class="al-actions"><button type="button" class="button" data-prp-retry>Réessayer</button></div></section>';
      if (!data) return '<section class="card al-card" aria-hidden="true"><dl class="al-metrics">'+[0, 1, 2, 3].map(() => '<div><dt><span class="skeleton-bar" style="width:70%"></span></dt><dd><span class="skeleton-bar" style="width:40%"></span></dd></div>').join('')+'</dl></section>'
        +'<p class="visually-hidden" role="status">Chargement de la paie…</p>';
      return metrics()+settingsNotice()+aside()+list()+detailCard();
    }

    // « Réglages » keeps its own element, so a repaint of the month never touches a form being filled.
    function paint() {
      if (dead) return;
      const active = document.activeElement, focus = active && host.contains(active) && !active.closest('[data-prp-settings]') ? active : null;
      const key = !focus ? '' : focus.dataset.prpOpen ? '[data-prp-open="'+focus.dataset.prpOpen+'"]' : focus.dataset.prpMonth ? '[data-prp-month="'+focus.dataset.prpMonth+'"]'
        : focus.matches('[data-prp-settings-toggle]') ? '[data-prp-head] [data-prp-settings-toggle]' : focus.name && focus.closest('form') ? '[data-prp-body] [name="'+focus.name+'"]' : '';
      const caret = focus && 'selectionStart' in focus ? (() => { try { return focus.selectionStart; } catch { return null; } })() : null;
      q('[data-prp-head]').innerHTML = header();
      q('[data-prp-body]').innerHTML = body();
      const again = key ? q(key) : null;
      if (again) { again.focus({preventScroll:true}); if (caret !== null && 'setSelectionRange' in again) try { again.setSelectionRange(caret, caret); } catch {} }
    }

    const reason = error => error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);

    async function load({quiet = false} = {}) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController(), wanted = month;
      failure = '';
      if (!quiet) { data = null; paint(); }
      try {
        const next = await transport().read(ACTION, {operation:'month', month:wanted}, request.signal, 'POST', {object:true, messages, timeout:60000});
        if (dead || reading !== request) return;
        if (!Array.isArray(next.salaries) || !Array.isArray(next.a_verifier) || !next.totaux) throw Error('Réponse incomplète.');
        data = next;
      } catch (error) {
        if (dead || reading !== request) return;
        if (!quiet) failure = reason(error);
      }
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
        if (!next.montants || typeof next.version !== 'string') throw Error('Paie incomplète.');
        detail = next;
      } catch (error) {
        if (dead || detailReading !== request) return;
        detailError = reason(error);
      }
      detailReading = null;
      paint();
    }

    function toggle(userId) {
      payOpen = reopenOpen = false; writeError = '';
      Object.assign(bonus, {amount:'', reason:''}); Object.assign(payment, {date:'', reference:''}); reopening.reason = '';
      open = open === userId ? 0 : userId;
      detail = null; url();
      if (open) { void read(open).then(() => q('#prp-detail')?.focus({preventScroll:false})); } else { detailReading?.abort(); paint(); }
    }

    // One write at a time, against the version read; the fresh payroll comes back, then the month's list is reread quietly.
    async function write(operation, values, success) {
      if (busy || !detail) return false;
      busy = operation; writeError = ''; errorAt = ['bonus', 'remove_bonus'].includes(operation) ? 'bonus' : 'state'; paint();
      let ok = false;
      try {
        const next = await transport().read(ACTION, {operation, month, user_id:String(detail.user_id), version:detail.version, ...values}, undefined, 'POST', {write:true, object:true, messages:writeMessages, timeout:30000});
        if (dead) return false;
        if (!next.montants || typeof next.version !== 'string') throw Error(writeMessages.uncertain);
        detail = next; ok = true; notice(success);
      } catch (error) { if (dead) return false; writeError = error.message || writeMessages.failed; }
      busy = ''; paint();
      if (ok) void load({quiet:true});
      return ok;
    }

    async function approve() {
      const row = detail;
      if (!row || !row.actions.valider) return;
      const details = [{label:'Employé', value:row.nom}, {label:'Mois', value:monthLabel(row.mois)}, {label:'Brut', value:money(row.montants.brut)}, {label:'Net à payer', value:money(row.montants.net)}];
      const accepted = await confirm({title:'Valider la paie', message:'Les montants et les réglages utilisés sont figés. Un administrateur peut rouvrir la paie jusqu’au virement.'
        +(row.reglages.approuves ? '' : ' Le comptable n’a pas encore approuvé ces réglages : s’il les corrige, il faudra rouvrir ce mois.'), confirmLabel:'Valider la paie', details});
      if (accepted) await write('approve', {}, 'Paie validée.');
    }

    function go(step) { month = shift(month, step); open = 0; detail = null; payOpen = reopenOpen = false; url(); void load(); }

    function toggleSettings() {
      settingsOpen = !settingsOpen;
      const box = q('[data-prp-settings]');
      box.hidden = !settingsOpen;
      settings ||= window.TriplanNextPayrollSettings.mount(box, {transport:options.transport, notice, confirm,
        saved:() => { void load({quiet:true}); if (open) void read(open); }, close:() => { toggleSettings(); q('[data-prp-head] [data-prp-settings-toggle]')?.focus(); }});
      paint();
    }

    on('click', event => {
      const control = event.target.closest('button');
      if (!control || !host.contains(control) || control.disabled) return;
      if (control.matches('[data-prp-retry]')) void load();
      else if (control.matches('[data-prp-month]')) go(Number(control.dataset.prpMonth));
      else if (control.matches('[data-prp-settings-toggle]')) toggleSettings();
      else if (control.matches('[data-prp-open]')) toggle(Number(control.dataset.prpOpen));
      else if (control.matches('[data-prp-close]')) { const was = open; toggle(open); q('[data-prp-open="'+was+'"]')?.focus(); }
      else if (control.matches('[data-prp-reread]')) void read(open);
      else if (control.matches('[data-prp-remove]')) void write('remove_bonus', {bonus:control.dataset.prpRemove}, 'Prime retirée.');
      else if (control.matches('[data-prp-approve]')) void approve();
      else if (control.matches('[data-prp-pay-open]')) { payOpen = true; payment.date ||= localDay(new Date()); paint(); q('[data-prp-pay] [name="reference"]')?.focus(); }
      else if (control.matches('[data-prp-pay-cancel]')) { payOpen = false; writeError = ''; paint(); q('[data-prp-pay-open]')?.focus(); }
      else if (control.matches('[data-prp-reopen-open]')) { reopenOpen = true; paint(); q('[data-prp-reopen] [name="reason"]')?.focus(); }
      else if (control.matches('[data-prp-reopen-cancel]')) { reopenOpen = false; writeError = ''; paint(); q('[data-prp-reopen-open]')?.focus(); }
    });
    on('input', event => {
      const input = event.target, form = input.closest('form');
      if (form?.matches('[data-prp-bonus]') && input.name in bonus) bonus[input.name] = input.value;
      else if (form?.matches('[data-prp-pay]') && input.name in payment) payment[input.name] = input.value;
      else if (form?.matches('[data-prp-reopen]')) reopening.reason = input.value;
    });
    on('submit', event => {
      const form = event.target;
      if (form.matches('[data-prp-bonus]')) {
        event.preventDefault();
        void write('bonus', {amount:bonus.amount, reason:bonus.reason}, 'Prime ajoutée.')
          .then(ok => { if (ok) { bonus.amount = ''; bonus.reason = ''; paint(); q('[data-prp-bonus] [name="amount"]')?.focus(); } });
      } else if (form.matches('[data-prp-pay]')) {
        event.preventDefault();
        void write('pay', {date:payment.date, reference:payment.reference}, 'Virement enregistré.').then(ok => { if (ok) { payOpen = false; payment.reference = ''; paint(); } });
      } else if (form.matches('[data-prp-reopen]')) {
        event.preventDefault();
        void write('reopen', {reason:reopening.reason}, 'Paie rouverte.').then(ok => { if (ok) { reopenOpen = false; reopening.reason = ''; paint(); q('#prp-detail')?.focus(); } });
      }
    });

    const ready = load().then(() => { if (open) return read(open); });
    return {ready, busy:() => !!(reading || detailReading || busy), reload:() => load({quiet:true}), destroy() { dead = true; events.abort(); settings?.destroy(); reading?.abort(); detailReading?.abort(); }};
  }

  window.TriplanNextPayroll = {mount};
})();
