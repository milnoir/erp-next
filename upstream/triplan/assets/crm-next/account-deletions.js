/* « Suppressions de compte » (#1751): what the list (account-deletions-page.js) and a record (account-deletions-record.js) share.
   The calls to triplan_next_account_deletions, and the words: DeletionOffice answers with codes and dates only, never with the
   customer's address, and say() turns a line into what the team reads and does. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_account_deletions', TRIES = 30;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const messages = {session:'Session indisponible. Rechargez la page pour vous reconnecter.', offline:'Vérifiez votre connexion, puis réessayez.', invalid:'Réponse invalide ou session expirée. Rechargez la page.',
    denied:'Accès refusé.', failed:'Vérifiez votre connexion, puis réessayez.', incomplete:'Réponse incomplète. Réessayez.', uncertain:'Résultat inconnu. Vérifiez la fiche avant de réessayer.'};
  const client = transport => (operation, values = {}, {write = false, signal} = {}) =>
    (transport || window.CrmNextTransport).read(ACTION, {operation, ...values}, signal, 'POST', {write, object:true, messages, timeout:60000});
  const problem = error => error.name === 'AbortError' ? 'Délai dépassé. Réessayez.' : (error.message || messages.failed);

  // ── numbers and dates: the server gives the site's own time ──────────────
  const number = value => String(value).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
  const some = (count, one, many = one+'s') => number(count)+' '+(count > 1 ? many : one);
  const at = value => new Date(String(value).replace(' ', 'T'));
  const date = (value, year = true) => at(value).toLocaleDateString('fr-FR', {day:'numeric', month:'long', ...(year ? {year:'numeric'} : {})}).replace(/^1 /, '1er ');
  const ago = (value, now) => {
    const days = Math.round((at(now.slice(0, 10)+'T12:00') - at(value.slice(0, 10)+'T12:00')) / 864e5);
    return days <= 0 ? 'aujourd’hui' : days === 1 ? 'hier' : 'il y a '+days+' jours';
  };
  const retry = (value, now) => 'Nouvel essai '+(value.slice(0, 10) === now.slice(0, 10) ? '' : 'le '+date(value, false)+' ')+'à '+value.slice(11, 16).replace(':', 'h');

  // ── words ────────────────────────────────────────────────────────────────
  const LABELS = {blocked:['Bloquée', 'red'], error:['Erreur technique', 'red'], late:['En retard', 'red'], unreadable:['Lecture impossible', 'red'], review:['À vérifier', 'amber'], settle:['À régler', 'amber'],
    planned:['Prévue', ''], running:['En cours', 'blue'], done:['Supprimé', 'green'], called_off:['Annulée', '']};
  const STEPS = {start:'Démarrage', doors:'Fermeture du compte', copy:'Copie de sécurité', mark:'Marquage', ads:'Publicité', consent:'Consentements', requests:'Demandes en cours', bookings:'Réservations', cash:'Caisse',
    logs:'Journaux d’envoi', sheets:'Google Sheets', messages:'Messages', contact:'Fiche client', account:'Compte', history:'Historique', goodbye:'Dernier e-mail', second_pass:'Dernière vérification', stage_two:'30 jours après le retour'};
  const TECHNICAL = 'Prévenir l’équipe technique';
  const step = row => '« '+(STEPS[row.step] || row.step)+' »';
  const booking = row => 'réservation n° '+number(row.booking);
  /** Left to settle on a booking: [what is wrong, what to do]. */
  const SETTLE = {
    refund:row => ['Un remboursement reste dû', 'Rembourser la '+booking(row)],
    charged:row => ['La banque a encaissé un paiement non enregistré', 'Vérifier le paiement de la '+booking(row)],
    payment:row => ['Un paiement est à vérifier', 'Vérifier le paiement de la '+booking(row)],
    bank:row => ['La banque n’a pas répondu', 'Vérifier le paiement de la '+booking(row)],
    paid:row => ['Une réservation a été payée entre-temps', 'Vérifier la '+booking(row)],
    confirmed:row => ['Réservation confirmée sans paiement', 'Enregistrer le paiement, ou annuler la '+booking(row)],
    receipt:row => ['Un reçu de virement n’est pas encore vérifié', 'Vérifier le reçu de la '+booking(row)],
    order:row => ['Une commande n’est pas marquée « livrée »', 'Mettre à jour la commande n° '+number(row.booking)],
    date:row => ['La date du voyage est illisible', 'Corriger la date de la '+booking(row)],
    unreadable:row => ['Une réservation n’est pas lisible', 'Vérifier la '+booking(row)],
  };
  const settle = row => (SETTLE[row.why] || SETTLE.payment)(row);
  /** Tried again during a day after the first failure; near the end, nobody may count on it. */
  const alone = row => !('ready' in row) && row.tries < TRIES - 10;
  function blocked(row, now) {
    const then = 'ready' in row ? 'Puis relancer' : alone(row) ? 'Corrigée aujourd’hui, elle reprend seule' : retry(row.date, now);
    if (row.why === 'work') return ['Travaille encore avec un fournisseur', 'Remplacer cette personne sur '+some(row.count, 'fiche'), row.label === 'planned' ? 'Avant le '+date(row.date) : then];
    if (row.why === 'merged') return ['Sa fiche a été fusionnée entre-temps', 'Annuler la fusion', then];
    if (row.why === 'booking') return row.count > 1 ? [some(row.count, 'réservation')+' sont encore sur sa fiche', 'Les mettre sur la bonne fiche', then] : ['Une réservation est encore sur sa fiche', 'Mettre la '+booking(row)+' sur la bonne fiche', then];
    return ['Plus rien ne bloque', 'Relancer', ''];
  }
  function review(row) {
    const records = row.count-row.conversations-row.bookings, kinds = [records && some(records, 'fiche'), row.bookings && some(row.bookings, 'réservation'), row.conversations && some(row.conversations, 'conversation')].filter(Boolean);
    return kinds.length > 1 ? kinds.slice(0, -1).join(', ')+' et '+kinds.at(-1) : kinds[0];
  }
  /** One line: [situation, what to do or what comes next, the detail below it]. */
  function words(row, now) {
    switch (row.label) {
      case 'blocked': return blocked(row, now);
      case 'planned': return row.why === 'trip' ? [row.trip ? 'Après son voyage « '+row.trip+' »' : 'Après ses voyages', date(row.date), 'Annulable jusqu’à cette date'] : blocked(row, now);
      case 'error': return 'ready' in row ? ['Arrêtée à l’étape '+step(row), 'Relancer', 'Si l’erreur revient, prévenir l’équipe technique'] : ['Erreur à l’étape '+step(row), TECHNICAL, retry(row.date, now)];
      case 'late': return row.why === 'start' ? ['Prévue le '+date(row.date, false)+', toujours pas commencée', TECHNICAL, ''] : ['Devait reprendre le '+date(row.date, false), TECHNICAL, ''];
      case 'running': return row.why === 'fixed' ? ['Plus rien ne bloque', retry(row.date, now), 'Elle reprend seule'] : row.why ? ['Erreur à l’étape '+step(row), retry(row.date, now), row.tries+' essais sur '+TRIES] : ['Suppression commencée', 'Elle avance seule', ''];
      case 'review': return [review(row)+', peut-être à la même personne', 'Ouvrir et décider pour chacune', some(row.seen, 'vue')+' sur '+row.count];
      case 'settle': return [...settle(row), [row.date && 'Avant le '+date(row.date, false)+' : e-mail et téléphone partent ce jour-là', row.count > 1 && 'Et '+some(row.count-1, 'autre')+' à régler'].filter(Boolean).join('. ')];
      case 'unreadable': return ['Cette suppression ne s’affiche pas', TECHNICAL, ''];
      case 'called_off': return ['Par le client, avant le début', 'Rien à faire', ''];
      default: return {step:() => ['Erreur à l’étape '+step(row), retry(row.date, now), ''], kept:() => ['Garde les coordonnées jusqu’à 30 jours après le retour', date(row.date), 'Réservation n° '+number(row.booking)],
        guest:() => ['Dans la réservation d’un proche, pas encore réglée', 'Elle avance seule', ''], check:() => ['Dernière vérification, 3 jours après', date(row.date), '']}[row.why]?.() || ['Le '+date(row.done), 'Rien à faire', ''];
    }
  }
  function say(row, now) {
    const [label, tone] = LABELS[row.label] || LABELS.unreadable, [text, next, detail] = words(row, now);
    return {label, tone, text, next, detail};
  }
  const account = row => 'Compte n° '+number(row.account);
  /** [the customer's name while something still has it, what stands below]. */
  const who = row => row.name ? [row.name, account(row)] : [account(row), row.gone ? 'Compte déjà supprimé' : 'Sans nom'];
  const badge = ({label, tone}) => '<span class="status-cell '+tone+'">'+esc(label)+'</span>';

  window.TriplanNextDeletions = {client, problem, say, settle, who, LABELS, view:{esc, icon, number, some, date, ago, retry, alone, account, badge}};
})();
