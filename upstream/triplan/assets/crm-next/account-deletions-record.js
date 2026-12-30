/* « Suppressions de compte » (#1751): one deletion. How far it is, what stops it and where to correct it, what is left to settle
   or to look at, and the bookings that still have an email and a phone. Restarting and deleting a conversation are for the
   administrators; the server asks again, and says 409 when a colleague was faster. */
(() => {
  'use strict';
  const deletions = () => window.TriplanNextDeletions;
  const PARTS = ['Compte fermé', 'Réservations et messages', 'Fiche et compte', 'Dernier e-mail'];
  const CHANNELS = {whatsapp:'WhatsApp', messenger:'Messenger', instagram:'Instagram', email:'e-mail'};
  const RECORDS = ['shared_contact', 'other_record', 'look_alike'];
  const REASONS = {shared_contact:'Un autre compte se connecte avec cette fiche', other_record:'Même nom et même e-mail', look_alike:'Même e-mail, ou même nom et même téléphone'};
  const of = name => (/^[aeiouàâéèêëîïôöùûü]/i.test(name) ? 'd’' : 'de ')+name;

  function journey(row) {
    const {esc} = deletions().view, stopped = ['blocked', 'error', 'late'].includes(row.label) && !row.ready;
    const here = row.label === 'planned' ? ['upcoming', 'À venir'] : row.ready ? ['is-here', 'À reprendre'] : row.label === 'blocked' ? ['is-stopped', 'Bloquée ici'] : stopped ? ['is-stopped', row.label === 'late' ? 'En retard' : 'Arrêtée ici'] : ['is-here', 'En cours'];
    return '<ol class="journey ad-journey">'+PARTS.map((part, index) => {
      const [state, text] = index < row.progress ? ['', 'Fait'] : index === row.progress ? here : ['upcoming', 'À venir'];
      return '<li class="'+state+'"'+(index === row.progress ? ' aria-current="step"' : '')+'><strong>'+part+'</strong><span>'+esc(text)+'</span></li>';
    }).join('')+'</ol>';
  }
  function note(row) {
    const {date} = deletions().view, line = (glyph, text) => '<p class="identity-note">'+deletions().view.icon(glyph)+'<span>'+deletions().view.esc(text)+'</span></p>';
    if (row.label === 'called_off') return line('rotate-left', 'Le client l’a annulée avant le début. Son compte est ouvert.');
    if (row.label === 'planned') return line('calendar-day', 'Elle commence le '+date(row.date)+(row.trip ? ', après son voyage « '+row.trip+' »' : '')+'. Le client peut l’annuler jusque-là.');
    if (row.progress < PARTS.length) return row.progress ? line('lock', 'Le compte reste fermé tant que la suppression n’est pas terminée.') : '';
    return row.name ? '' : line('user-slash', 'Le nom a été supprimé avec le compte.');
  }
  const canRestart = row => row.admin && 'ready' in row;
  function head(row, busy = false) {
    const {say, who, view} = deletions(), {date, icon, esc, some, account} = view, {label, tone} = say(row, row.now), [name] = who(row), over = row.done && row.label !== 'called_off';
    const button = where => canRestart(row) ? '<button type="button" class="button primary '+where+'" data-ad-restart'+(busy || !row.ready ? ' disabled' : '')+(busy ? ' aria-busy="true"' : '')+'>'+icon('rotate-right')+'<span>Relancer</span></button>' : '';
    const asked = 'emandée le '+date(row.asked)+(row.door === 'app' ? ' dans l’application' : ' sur le site');
    return window.PrototypeRecords.head({avatar:row.name ? {name:row.name} : {icon:'user-slash'}, name, states:[{label, tone}], line:[row.name && account(row), (row.name ? 'd' : 'D')+asked, over && 'supprimé le '+date(row.done)],
      edit:row.label === 'review' ? '<strong class="ad-count">'+esc(some(row.seen, 'vue')+' sur '+row.count)+'</strong>' : button('ad-restart-wide'),
      between:(row.label === 'called_off' || row.label === 'unreadable' ? '' : journey(row))+note(row)+button('ad-restart-narrow')});
  }

  /** A line of a card: what it is, why it is there, and its buttons. `key` finds the same line again when the card is drawn again. */
  function item({key, glyph = '', order = '', title, detail = '', state = '', end = ''}) {
    const {esc, icon} = deletions().view;
    return '<li class="ad-line" data-ad-line="'+esc(key)+'"><span class="ad-glyph" aria-hidden="true">'+(order ? esc(order) : icon(glyph))+'</span><div class="ad-words"><strong>'+esc(title)+'</strong>'+(detail ? '<span>'+esc(detail)+'</span>' : '')+(state ? '<span class="status-cell">'+esc(state)+'</span>' : '')+'</div><div class="ad-end">'+end+'</div></li>';
  }
  const card = (title, text, lines, more = '') => '<section class="card ad-card"><h3>'+title+'</h3>'+(text ? '<p>'+text+'</p>' : '')+(lines.length ? '<ul class="ad-lines">'+lines.join('')+'</ul>' : '')+more+'</section>';
  const callout = (tone, glyph, html) => '<p class="ad-callout '+tone+'">'+deletions().view.icon(glyph)+'<span>'+html+'</span></p>';
  const STOPPED = '<strong>La suppression de compte est arrêtée.</strong> Rien n’avance tant qu’elle n’est pas réactivée. « Relancer » est bloqué.';

  function mount(host, initial, {data, notify, confirm, open, urls = {}, onSaved} = {}) {
    const {problem, say, settle, view} = deletions(), {esc, icon, number, some, date, retry, alone} = view, call = data || deletions().client();
    const events = new AbortController(), q = selector => host.querySelector(selector);
    let record = initial, busy = false, dead = false, body = '', held = '', readAt = Date.now();
    // What stopped it when this page was opened: once corrected, it says so instead of vanishing.
    const known = new Map();
    const again = () => record.label === 'running' && record.why === 'fixed';
    const learn = () => { if (!['blocked', 'planned'].includes(record.label) && !again()) known.clear(); record.blockers.forEach(({why, items}) => { if (why !== 'merged') items.forEach(one => known.set(why+':'+one.id, {why, one})); }); };

    const opener = (kind, id, name) => '<button type="button" class="button" data-ad-open="'+kind+':'+id+'" aria-label="'+esc('Ouvrir : '+name)+'">Ouvrir</button>';
    const link = (href, name) => href ? '<a class="button" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Ouvrir : '+name+' (nouvel onglet)')+'">Ouvrir</a>' : '';
    const contact = one => 'Fiche n° '+number(one.id);

    function cause({why, one}, fixed) {
      const done = '<span class="ad-done">'+icon('check')+'Corrigé</span>', key = why+':'+one.id;
      if (why === 'booking') {
        const title = 'Réservation n° '+number(one.id);
        return item({key, glyph:'ticket', title, detail:one.trash ? 'Dans la corbeille de WordPress : restaurez-la pour changer sa fiche' : 'Encore sur la fiche de ce client', end:fixed ? done : one.trash ? link(urls.bin?.('lead'), title) : opener('lead', one.id, title)});
      }
      const driver = one.kind === 'edition', title = one.title || (driver ? 'Départ n° ' : 'Fournisseur n° ')+number(one.id);
      return item({key, glyph:driver ? 'van-shuttle' : 'truck', title, detail:driver ? 'Elle est notée comme chauffeur' : 'Fournisseur : elle est dans la liste des contacts', end:fixed ? done : opener(one.kind, one.id, title)});
    }
    function merge({from, into, at}, heading) {
      const mine = record.name || from.name, title = 'Fusion'+(at ? ' du '+date(at) : ''), undo = item({key:'merge:'+from.id, glyph:'user-group', title, detail:'Doublons clients : « Restaurer la fusion »', end:link(urls.duplicates, title)});
      if (!into) return [card(heading, 'La fiche d’un autre client a été fusionnée avec la sienne. Annulez la fusion.', [undo]),
        card('Si la restauration est refusée', '', [item({key:'bin:'+from.id, glyph:'trash-can', title:contact(from)+(from.name ? ' ('+from.name+')' : ''), detail:'À quelqu’un d’autre : sortez-la de la corbeille de WordPress. À la même personne : supprimez-la là-bas.', end:link(urls.bin?.('contact'), contact(from))})])];
      return [card(heading, 'Sa fiche a été fusionnée avec celle d’un autre client. Annulez la fusion.', [undo]),
        card('Si la restauration est refusée', 'Dans cet ordre :', [item({key:'other:'+into.id, order:'1', title:contact(into)+' (l’autre client)', detail:'Retirer l’e-mail et le téléphone '+(mine ? of(mine) : 'du client qui part'), end:opener('contact', into.id, contact(into))}),
          item({key:'bin:'+from.id, order:'2', title:contact(from)+(mine ? ' ('+mine+')' : ''), detail:'La supprimer dans la corbeille de WordPress', end:link(urls.bin?.('contact'), contact(from))})],
          callout('is-amber', 'triangle-exclamation', '<strong>Ne supprimez jamais la fiche n° '+number(into.id)+'.</strong> C’est un autre client.'))];
    }
    function blockers() {
      const left = new Set(record.blockers.flatMap(({why, items}) => items.map(one => why+':'+one.id))), shown = why => [...known].filter(([, row]) => row.why === why).map(([key, row]) => cause(row, !left.has(key)));
      const work = shown('work'), bookings = shown('booking'), merges = record.blockers.filter(({why}) => why === 'merged').flatMap(({items}) => items), planned = record.label === 'planned';
      const title = planned ? 'À faire avant le '+date(record.date) : 'ready' in record ? 'À faire avant de relancer' : 'À faire', open = record.blockers.length > 0, cards = [];
      const free = 'Plus rien ne bloque.'+(record.ready && record.admin ? ' Vous pouvez relancer.' : again() && !record.stopped ? ' Elle reprend seule : '+retry(record.date, record.now).toLowerCase()+'.' : '');
      const says = (why, text) => record.blockers.some(one => one.why === why) ? text : open || cards.length ? '' : free;
      if (work.length) cards.push([title, says('work', 'Cette personne travaille encore avec un fournisseur. Mettez quelqu’un d’autre à sa place, ou retirez-la.'), work]);
      if (bookings.length) cards.push([title, says('booking', 'Une réservation est encore sur sa fiche. Mettez-la sur la fiche de la bonne personne.'), bookings]);
      const hint = !open || planned || record.stopped ? '' : 'ready' in record ? '<p class="ad-hint">« Relancer » s’active quand tout est corrigé.</p>' : callout('', 'clock', '<strong>'+esc(retry(record.date, record.now))+'.</strong> '+(alone(record) ? 'Corrigez avant demain : elle reprend seule, sans « Relancer ».' : 'Ensuite, il faudra la relancer.'));
      const html = cards.map(([name, text, lines], index) => card(name, text, lines, index === cards.length-1 && !merges.length ? hint : ''));
      merges.forEach(one => html.push(...merge(one, title)));
      if (merges.length) html.push(hint);
      if (!html.length && (record.label === 'blocked' || again())) html.push(card('À faire', free, []));
      return html;
    }
    /** Its situation in words, when no card says it better. */
    function plain() {
      const {text, next, detail} = say(record, record.now);
      return ['error', 'late', 'unreadable'].includes(record.label) || record.label === 'running' && record.why === 'step' ? [card(record.view === 'todo' ? 'À faire' : 'En cours', esc(text)+'.', [], '<p class="ad-next"><strong>'+esc(next)+'</strong>'+(detail ? '<span>'+esc(detail)+'</span>' : '')+'</p>')] : [];
    }
    const settled = () => record.settle.length ? [card('À régler', '', record.settle.map(one => { const [text, next] = settle(one), title = 'Réservation n° '+number(one.booking); return item({key:'settle:'+one.booking+one.why, glyph:'credit-card', title:next, detail:text+(one.before ? ' · avant le '+date(one.before) : ''), end:opener('lead', one.booking, title)}); }),
      // The nearest comes first.
      record.settle[0].before ? '<p class="ad-hint">Le '+date(record.settle[0].before)+', l’e-mail et le téléphone partent de la réservation n° '+number(record.settle[0].booking)+'.</p>' : '')] : [];
    const kept = () => record.keeps.length ? [card('Coordonnées gardées', '', record.keeps.map(one => { const title = 'Réservation n° '+number(one.booking); return item({key:'keep:'+one.booking, glyph:'address-book', title, detail:'Coordonnées gardées jusqu’au '+date(one.until), state:one.blocked ? 'Paiement en ligne bloqué' : '', end:opener('lead', one.booking, title)}); }))] : [];

    function look(one) {
      const key = one.what+':'+one.id, off = busy ? ' disabled' : '', seen = one.seen, conversation = one.what === 'conversation', stays = 'Vue, elle reste';
      const title = conversation ? 'Conversation'+(one.channel ? ' '+(CHANNELS[one.channel] || one.channel) : '')+' n° '+number(one.id) : one.what === 'linked_booking' ? 'Réservation n° '+number(one.id) : contact(one);
      const detail = conversation ? (one.last ? 'Dernier message le '+date(one.last) : 'Aucun message') : one.what === 'linked_booking' ? 'Réservation liée à la sienne'
        : REASONS[one.what]+' · '+(!one.bookings ? 'aucune réservation' : some(one.bookings, 'réservation')+(one.paid === one.bookings ? (one.paid > 1 ? ' payées' : ' payée') : one.paid ? ', dont '+some(one.paid, 'payée') : one.bookings > 1 ? ', aucune payée' : ' non payée'));
      if (seen) return item({key, glyph:conversation ? 'comments' : one.what === 'linked_booking' ? 'ticket' : 'address-card', title, detail:seen.deleted ? '' : detail,
        end:'<span class="ad-done ad-by">'+icon(seen.deleted ? 'trash-can' : 'check')+esc((seen.deleted ? 'Supprimée' : stays)+' · '+(seen.by ? seen.by+', ' : '')+date(seen.at, false))+'</span>'+(seen.deleted ? '' : '<button type="button" class="button soft" data-ad-unseen="'+key+'" aria-label="'+esc('Annuler : '+title)+'"'+off+'>Annuler</button>')});
      return item({key, glyph:conversation ? 'comments' : one.what === 'linked_booking' ? 'ticket' : 'address-card', title, detail,
        end:(conversation ? link(urls.conversation?.(one.id), title) : opener(one.what === 'linked_booking' ? 'lead' : 'contact', one.id, title))
          +(conversation && record.admin ? '<button type="button" class="button ad-danger" data-ad-delete="'+one.id+'" aria-label="'+esc('Supprimer : '+title)+'"'+off+'>'+icon('trash-can')+'<span>Supprimer</span></button>' : '')
          +'<button type="button" class="button" data-ad-seen="'+key+'" aria-label="'+esc(stays+' : '+title)+'"'+off+'>'+icon('check')+'<span>'+stays+'</span></button>'});
    }
    const reviewed = () => [
      ['Fiches qui se ressemblent', 'À quelqu’un d’autre, ou avec une réservation payée : elle reste. À la même personne et sans réservation : mettez-la à la corbeille.', RECORDS],
      ['Réservations liées à la sienne', 'À quelqu’un d’autre, ou payée : elle reste. À la même personne et jamais payée : mettez-la à la corbeille.', ['linked_booking']],
      ['Conversations', 'Rien ne prouve qu’elles sont à cette personne. À quelqu’un d’autre : elle reste. À cette personne : supprimez-la.', ['conversation']],
    ].map(([title, text, kinds]) => [title, text, record.review.filter(one => kinds.includes(one.what))]).filter(([, , found]) => found.length).map(([title, text, found]) => card(title, text, found.map(look)));

    function draw() {
      const off = record.stopped ? [callout('is-amber', 'circle-pause', STOPPED)] : 'ready' in record && !record.admin ? [callout('', 'lock', 'Seul un administrateur peut relancer une suppression.')] : [];
      return [...off, ...blockers(), ...plain(), ...settled(), ...reviewed(), ...kept()].join('');
    }
    function paint() {
      window.PrototypeRecords.paintHead(q('.ad-identity'), head(record, busy));
      const next = draw();
      if (next === body) return;
      // The lines are drawn again: the focus stays on the same one, and comes back to it after a wait that disabled its buttons.
      const focused = document.activeElement, line = q('.ad-body').contains(focused) ? focused.closest('[data-ad-line]')?.dataset.adLine : focused === q('#record-name') ? held : '';
      body = next; q('.ad-body').innerHTML = next;
      const control = line && [...host.querySelectorAll('[data-ad-line]')].find(node => node.dataset.adLine === line)?.querySelector('button:not(:disabled),a');
      held = line && !control ? line : '';
      if (line) (control || q('#record-name')).focus({preventScroll:true});
    }
    const refocus = () => { if (!dead && (!document.activeElement || document.activeElement === document.body)) q('#record-name')?.focus({preventScroll:true}); };
    async function take(next) { if (dead || !next) return; readAt = Date.now(); record = next; learn(); paint(); await onSaved?.(next); }
    /** Read again when the person comes back to it: they were correcting something elsewhere. */
    async function refresh() { if (busy || dead) return; const next = await call('read', {deletion_id:record.id}); if (!dead && !busy) await take(next); }
    const heartbeat = async () => { if (Date.now()-readAt > 2000) await refresh(); };
    async function send(operation, values, message) {
      if (busy || dead) return;
      busy = true; paint();
      try { const next = await call(operation, {deletion_id:record.id, ...values}, {write:true}); busy = false; await take(next); notify?.(message); }
      catch (error) { busy = false; if (dead) return; paint(); notify?.(problem(error)); try { await refresh(); } catch { /* the notice already says what failed */ } }
      refocus();
    }
    async function restart() {
      if (busy || dead || !record.ready) return;
      if (await confirm?.({title:'Relancer cette suppression ?', message:'Elle reprend là où elle s’est arrêtée. Une fois terminée, rien ne peut être récupéré.', confirmLabel:'Relancer',
        details:[{label:'Compte', value:(record.name ? record.name+', ' : '')+'n° '+number(record.account)}, {label:'Reprend à l’étape', value:PARTS[record.progress] || PARTS[PARTS.length-1]}]})) await send('restart', {}, 'Suppression relancée.');
    }
    async function remove(id) {
      const one = record.review.find(row => row.what === 'conversation' && row.id === id);
      if (!one || busy || dead) return;
      if (await confirm?.({title:'Supprimer cette conversation ?', message:'Ses messages et ses fichiers sont supprimés du CRM pour toujours. Rien ne peut être récupéré.', confirmLabel:'Supprimer', danger:true,
        details:[{label:'Conversation', value:(one.channel ? (CHANNELS[one.channel] || one.channel)+' ' : '')+'n° '+number(one.id)}, {label:'Dernier message', value:one.last ? date(one.last) : 'Aucun'}]})) await send('delete_conversation', {item:one.id, last:one.message}, 'Conversation supprimée.');
    }
    host.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !host.contains(button)) return;
      const {adOpen, adSeen, adUnseen, adDelete} = button.dataset;
      if (button.hasAttribute('data-ad-restart')) void restart();
      else if (adOpen) { const [kind, id] = adOpen.split(':'); void open?.(Number(id), kind); }
      else if (adDelete) void remove(Number(adDelete));
      else if (adSeen || adUnseen) { const [what, id] = (adSeen || adUnseen).split(':'); void send(adSeen ? 'seen' : 'unseen', {what, item:id}, adSeen ? 'Noté : elle reste.' : 'À vérifier de nouveau.'); }
    }, {signal:events.signal});
    learn(); paint();
    return {heartbeat, refresh, sync(next) { record = next; learn(); if (!busy) paint(); }, hasDraft:() => false, busy:() => busy, resume() {}, destroy() { if (busy) return false; dead = true; events.abort(); return true; }};
  }
  const render = record => '<div class="ad-workspace"><section class="card ad-identity">'+head(record)+'</section><div class="ad-body"></div></div>';
  window.PrototypeAccountDeletion = {render, mount};
})();
