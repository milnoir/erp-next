/* « RH › Matériel » (#1587): one object's record. Who has it and until when, what waits for a confirmation, its details and
   photo, and its history, newest first. The hand-over, the return and the waiting hand-over are buttons of the heading; the
   other actions (return date, broken, lost, removed, back in service) are in « Autres actions ». */
(() => {
  'use strict';
  const equipment = () => window.TriplanNextEquipment;
  const PHOTO = '.jpg,.jpeg,.png,image/jpeg,image/png';
  const facts = rows => '<dl class="identity-read workspace-facts">'+rows.map(([label, value]) => '<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const when = value => new Date(value).toLocaleString('fr-FR', {day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit'});
  const money = value => window.CrmNextI18n?.money ? window.CrmNextI18n.money(Number(value), {minimumFractionDigits:2, maximumFractionDigits:2}) : Number(value).toFixed(2)+' MAD';
  const CLOSED = ' <span class="status-cell canceled">Compte fermé</span>';
  /** [what happened, the detail typed with it] */
  const step = row => ({
    ajoute:['Ajouté à l’inventaire'], modifie:[row.detail ? 'Renommé, avant : '+row.detail : 'Détails modifiés'], photo:['Photo modifiée'],
    remis:['Remis à '+row.person+', à confirmer'], passe:['Passé à '+row.person+', à confirmer'], pris:['Pris par '+row.by+(row.person ? ', avant chez '+row.person : '')],
    recu:['Reçu par '+row.by+(row.person ? ', avant chez '+row.person : '')], non_recu:['Pas reçu par '+row.by], annule:['Remise à '+row.person+' annulée'], retour:['Rendu par '+row.person],
    date:['Date de retour : '+row.detail], panne:['En panne'+(row.person ? ', chez '+row.person : ''), row.detail], perdu:['Perdu'+(row.person ? ', '+row.person+' l’avait' : ''), row.detail],
    retire:['Retiré de l’inventaire', row.detail], service:['Remis en service', row.detail],
  }[row.action] || [row.action, row.detail]);

  /** « Autres actions »: [action, the right in `can`, label, icon]. */
  const ACTIONS = [['due', 'due', 'Date de retour', 'calendar-day'], ['service', 'service', '', 'rotate-left'], ['panne', 'panne', 'Noter une panne', 'screwdriver-wrench'], ['perdu', 'perdu', 'Noter une perte', 'circle-question'], ['retire', 'retire', 'Retirer de l’inventaire', 'box-archive']];
  const BACK = {panne:'Réparé', perdu:'Retrouvé', retire:'Remettre en service'};
  const actions = record => ACTIONS.filter(([, right]) => record.can?.[right]).map(([action, , label, icon]) => ({action, label:label || BACK[record.state], icon}));

  const render = record => {
    const {esc, icon} = equipment().view;
    return '<div class="eq-workspace"><section class="card eq-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(record.label)+'</h2><p data-eq-about></p></div><div class="identity-actions"><button type="button" class="icon-button" data-eq-edit aria-label="Modifier les détails" title="Modifier les détails">'+icon('pen')+'</button></div></div>'
      +'<div data-eq-facts></div><div class="eq-actions" data-eq-actions></div></section>'
      +'<div class="eq-details"><section class="card"><div class="card-heading"><h3>Détails</h3></div><div data-eq-details></div></section>'
      +'<section class="card"><div class="card-heading"><h3>Photo</h3></div><div data-eq-photo></div></section>'
      +'<section class="card"><div class="card-heading"><h3>Historique</h3></div><ol class="eq-lines eq-history" data-eq-history></ol></section></div></div>';
  };

  function mount(host, initial, {data, notify, confirm, modal, context, onSaved} = {}) {
    const {esc, icon, day, badges, about} = equipment().view, {dialogs, problem} = equipment(), call = data || equipment().client();
    const events = new AbortController(), q = selector => host.querySelector(selector);
    let record = initial, busy = false, dead = false, photoError = '';

    function paint() {
      const {can} = record, off = busy ? ' disabled' : '', offer = record.offer;
      // The buttons are drawn again: the focus goes back to the same one, or to the name when it is gone.
      const focus = host.contains(document.activeElement) ? document.activeElement : null, act = focus?.dataset.eqAct || (focus?.hasAttribute('data-eq-upload') ? 'upload' : '');
      q('#record-name').textContent = record.label;
      q('[data-eq-about]').textContent = about(record);
      q('[data-eq-edit]').disabled = busy;
      const holder = record.holder ? esc(record.holder.name)+(record.holder.closed ? CLOSED : '') : record.state === 'perdu' ? (record.last ? esc(record.last.name)+' l’avait' : '—') : 'Au bureau';
      q('[data-eq-facts]').innerHTML = facts([['État', badges(record)], ['Avec', holder], ...(record.holder ? [['Retour prévu', record.due ? esc(day(record.due)) : 'Sans date']] : []),
        ...(offer ? [['En attente', 'Confirmation de '+esc(offer.to.name)+(offer.closed ? CLOSED : '')+(offer.due ? '<small>À rendre le '+esc(day(offer.due))+'</small>' : '')]] : [])]);
      q('[data-eq-actions]').innerHTML = [can.cancel && ['cancel', 'Annuler la remise', 'xmark', ''], can.return && ['return', 'Noter le retour', 'arrow-turn-down', can.offer || can.cancel ? '' : ' primary'], can.offer && ['offer', record.holder ? 'Remettre à quelqu’un d’autre' : 'Remettre', 'hand-holding-hand', ' primary'], !can.offer && !can.return && !can.cancel && can.service && ['service', BACK[record.state], 'rotate-left', '']]
        .filter(Boolean).map(([action, label, glyph, tone]) => '<button type="button" class="button'+tone+'" data-eq-act="'+action+'"'+off+'>'+icon(glyph)+'<span>'+esc(label)+'</span></button>').join('');
      const rows = [['Marque', esc(record.brand || '—')], ['N° de série', esc(record.serial || '—')], ...(record.purchase ? [['Acheté le', record.purchase.date ? esc(day(record.purchase.date)) : '—'], ['Prix d’achat', record.purchase.price == null ? '—' : esc(money(record.purchase.price))]] : [])];
      q('[data-eq-details]').innerHTML = facts(rows)+(record.note ? '<p class="eq-note">'+esc(record.note)+'</p>' : '');
      const image = q('[data-eq-photo] img'), link = record.photo;
      // The picture stays while the rest is drawn again.
      if (!image || image.getAttribute('src') !== link) q('[data-eq-photo]').innerHTML = (link ? '<img class="eq-photo" alt="Photo : '+esc(record.label)+'" src="'+esc(link)+'">' : '')+'<div class="eq-actions"></div><p class="eq-error" role="alert" hidden></p>';
      q('[data-eq-photo] .eq-actions').innerHTML = (link ? '<button type="button" class="button" data-eq-act="remove_photo"'+off+'>'+icon('trash-can')+'<span>Supprimer</span></button>' : '')
        +'<label class="button eq-file'+(busy ? ' is-disabled' : '')+'">'+icon('camera')+'<span>'+(link ? 'Remplacer' : 'Ajouter une photo')+'</span><input type="file" class="visually-hidden" data-eq-upload accept="'+PHOTO+'"'+off+'></label>';
      const alert = q('[data-eq-photo] [role="alert"]'); alert.hidden = !photoError; alert.textContent = photoError;
      q('[data-eq-history]').innerHTML = (record.history || []).map(row => { const [title, detail] = step(row); return '<li><div><strong>'+esc(title)+'</strong>'+(detail ? '<span class="eq-reason">'+esc(detail)+'</span>' : '')+'</div><span class="eq-when">'+esc(when(row.at))+(['pris', 'recu', 'non_recu'].includes(row.action) ? '' : '<br>'+esc(row.by))+'</span></li>'; }).join('');
      if (act) (q(act === 'upload' ? '[data-eq-upload]:not(:disabled)' : '[data-eq-act="'+act+'"]:not(:disabled)') || q('#record-name')).focus({preventScroll:true});
    }
    /** After an action, a keyboard is never left at the top of the page. */
    const settle = () => { if (!dead && (!document.activeElement || document.activeElement === document.body)) q('#record-name').focus({preventScroll:true}); };
    async function take(next) { if (dead || !next) return; record = next; paint(); await onSaved?.(next); }
    async function heartbeat() { if (busy || dead) return; const next = await call('read', {equipment_id:record.id}); if (dead || busy || next.version === record.version && next.status === record.status) return; await take(next); }
    const reread = async () => { try { await heartbeat(); } catch { /* the form or the notice already says what failed */ } return record; };
    // A click that needs no form: saved at once, after a confirmation.
    async function send(operation, values, message, options = {}) {
      if (busy) return;
      busy = true; photoError = ''; paint();
      try { const next = await call(operation, {equipment_id:record.id, version:record.version, ...values}, {write:true, ...options}); busy = false; await take(next); settle(); notify?.(message); }
      catch (error) { busy = false; if (dead) return; if (operation === 'photo') photoError = problem(error); else notify?.(problem(error)); paint(); settle(); void reread(); }
    }
    async function act(action) {
      if (busy || dead) return;
      const shell = {row:record, call, modal, confirm, failed:reread}, {people = [], today = '', types = [], administrator = false, me = 0} = context?.() || {};
      const done = async (next, message) => { if (next) { await take(next); settle(); notify?.(message); } };
      if (action === 'edit') return done(await dialogs.details({...shell, types, administrator}), 'Détails enregistrés.');
      if (action === 'offer') { const next = await dialogs.give({...shell, people, today, me}); return done(next, next?.offer ? 'Remis : '+next.offer.to.name+' doit confirmer.' : 'L’objet est à votre nom.'); }
      if (action === 'due') return done(await dialogs.due({...shell, today}), 'Date de retour enregistrée.');
      if (['panne', 'perdu', 'retire'].includes(action)) return done(await dialogs.state({...shell, value:action}), 'État enregistré.');
      const ask = {return:{title:'Noter le retour ?', message:record.label+' est rendu par '+record.holder?.name+' et revient au bureau.', confirmLabel:'Noter le retour'}, cancel:{title:'Annuler la remise ?', message:(record.offer?.to.name || '')+' n’aura plus à confirmer. L’objet reste où il est.', cancelLabel:'Garder', confirmLabel:'Annuler la remise'},
        service:{title:BACK[record.state]+' ?', message:record.label+' revient en service'+(record.holder ? ', toujours chez '+record.holder.name : ', au bureau')+'.', confirmLabel:BACK[record.state]}, remove_photo:{title:'Supprimer la photo ?', message:'La photo de '+record.label+' sera supprimée.', confirmLabel:'Supprimer', danger:true}}[action];
      const {version} = record;
      if (!ask || !await confirm?.(ask)) return;
      if (version !== record.version) { notify?.('Cet objet a changé entre-temps. Vérifiez avant de réessayer.'); return; }
      return send({cancel:'cancel_offer', service:'state'}[action] || action, action === 'service' ? {state:'service'} : {}, {return:'Retour noté.', cancel:'Remise annulée.', service:'Objet remis en service.', remove_photo:'Photo supprimée.'}[action]);
    }
    host.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button?.hasAttribute('data-eq-edit')) void act('edit');
      else if (button?.dataset.eqAct) void act(button.dataset.eqAct);
    }, {signal:events.signal});
    host.addEventListener('change', event => {
      const input = event.target.closest('[data-eq-upload]'), file = input?.files[0];
      if (!file) return;
      // Checked here too: a file over the server's post size would arrive without its form, refused as an expired session.
      photoError = !/\.(jpe?g|png)$/i.test(file.name) ? 'Photo : JPG ou PNG.' : file.size > 10 * 1024 * 1024 ? 'Photo : 10 Mo au maximum.' : '';
      if (photoError) paint(); else void send('photo', {}, 'Photo enregistrée.', {file});
    }, {signal:events.signal});
    paint();
    return {act, heartbeat, refresh:heartbeat, sync(next) { record = next; if (!busy) paint(); }, hasDraft:() => false, busy:() => busy, resume() {}, destroy() { if (busy) return false; dead = true; events.abort(); return true; }};
  }
  window.PrototypeEquipment = {render, mount, actions};
})();
