/* Contact loyalty wallet in CRM Next (#637). Same possibilities as the classic contact panel
   (LoyaltyAdmin::panelHtml + loyalty-actions.js): balance, coupon unlock, automatic use per coupon,
   used/expired coupons, the journal, manual points and the cancellations reserved to administrators.
   Every write goes through the classic endpoint (tp_loyalty_manage, `view=data`); the server
   recomputes the balance and answers with the fresh wallet. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const number = value => Number(value || 0).toLocaleString('fr-FR');
  const day = value => { const parts = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return parts ? parts[3]+'/'+parts[2]+'/'+parts[1] : ''; };
  const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '')+number(Math.abs(value));
  const REASON_MAX = 300;
  // The classic journal is a sortable table; these orders cover its columns (date, points, expiry).
  const ORDERS = [['recent','Plus récentes'],['oldest','Plus anciennes'],['points-desc','Points décroissants'],['points-asc','Points croissants'],['expiry','Expiration proche']];
  const dated = (key, direction) => (a, b) => { const x = String(a[key] || ''), y = String(b[key] || ''); return !x !== !y ? (x ? -1 : 1) : direction * x.localeCompare(y); };
  const SORTS = {recent:dated('created_at', -1), oldest:dated('created_at', 1), 'points-desc':(a, b) => b.points - a.points, 'points-asc':(a, b) => a.points - b.points, expiry:dated('expiry', 1)};
  const MESSAGES = {add_points:'Points ajoutés.', unlock:'Coupon débloqué.', cancel_unlock:'Déblocage annulé. Les points sont restitués.', cancel_points:'Transaction annulée.'};

  function mount(host, initial, options={}) {
    let record = initial, wallet = initial.wallet, seen = initial.wallet, working = false, destroyed = false;
    let adding = false, requestId = '', query = '', order = 'recent', archiveOpen = false, journalOpen = false, markup = '';
    const request = (action, values, claims, settings) => (options.request || window.TriplanNextActions.request)(action, values, claims, settings);
    host.classList.add('loyalty-card');
    // The heading stays put: the record workspace turns it into the block's collapsible title.
    host.innerHTML = '<div class="card-heading"><h3>Fidélité</h3><button type="button" class="text-button" data-loyalty-add aria-expanded="false" hidden>'+icon('plus')+'Ajouter des points</button></div>'
      + '<div data-loyalty-body></div><p class="loyalty-feedback" data-loyalty-feedback role="status" aria-live="polite" hidden></p>';
    const body = host.querySelector('[data-loyalty-body]'), feedback = host.querySelector('[data-loyalty-feedback]'), add = host.querySelector('[data-loyalty-add]');
    const say = (text, tone='') => { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; };
    const locked = () => working || !!record.readOnly;

    function coupon(item) {
      const lock = locked() ? ' disabled' : '', state = item.available ? item.scope : 'Utilisé, expiré ou annulé';
      return '<article class="loyalty-coupon"><span class="coupon-symbol">'+icon('ticket')+'</span><div><strong>'+esc(item.label)+'</strong><small>'+esc(state)+(item.expiry ? ' · '+(item.available ? 'Valable jusqu’au ' : '')+esc(item.expiry) : '')+'</small></div>'
        + (item.available ? '<label class="coupon-activate">Activé<input class="crm-toggle" role="switch" type="checkbox" data-loyalty-auto="'+Number(item.id)+'"'+(item.auto_use ? ' checked' : '')+lock+' aria-label="Utiliser automatiquement le coupon '+esc(item.label)+'"></label>' : '')
        + (item.can_cancel ? '<button type="button" class="icon-button" data-loyalty-cancel-coupon="'+Number(item.id)+'" aria-label="Annuler le déblocage du coupon '+esc(item.label)+'" title="Annuler le déblocage"'+lock+'>'+icon('ban')+'</button>' : '')
        + '</article>';
    }
    function entry(event) {
      const meta = [day(event.created_at), event.reference, event.expiry ? 'Expire le '+day(event.expiry) : ''].filter(Boolean).join(' · ');
      const cancel = wallet.can_cancel && event.cancel ? '<button type="button" class="icon-button" data-loyalty-cancel-event="'+Number(event.id)+'" aria-label="Annuler la transaction : '+esc(event.source)+' '+esc(signed(event.points))+' points" title="Annuler la transaction"'+(locked() ? ' disabled' : '')+'>'+icon('ban')+'</button>' : '';
      const text = [event.source, event.reference, day(event.created_at), day(event.expiry), signed(event.points), event.points].join(' ').toLocaleLowerCase('fr');
      return '<article data-loyalty-entry="'+esc(text)+'"><span><strong>'+esc(event.source || 'Transaction')+'</strong>'+(meta ? '<small>'+esc(meta)+'</small>' : '')+'</span><span class="loyalty-entry-end"><b class="'+(event.points < 0 ? 'debit' : 'credit')+'">'+esc(signed(event.points))+'</b>'+cancel+'</span></article>';
    }
    function view() {
      const lock = locked() ? ' disabled' : '', offers = wallet.offers || [], coupons = wallet.coupons || [];
      const active = coupons.filter(item => item.available), archived = coupons.filter(item => !item.available);
      // Newest first by default; a historical debit without a date stays at the end.
      const events = [...(wallet.events || [])].sort(SORTS[order]);
      const unlock = offers.length
        ? '<button type="button" class="button soft" data-loyalty-unlock aria-haspopup="menu" aria-expanded="false"'+lock+'>'+icon('gift')+'Débloquer un coupon'+icon('chevron-down')+'</button>'
        : '<button type="button" class="button soft" disabled>'+icon('gift')+'Points insuffisants</button>';
      const credit = !adding ? '' : '<form class="loyalty-credit" data-loyalty-credit novalidate><label class="field"><span>Points à ajouter</span><input name="points" type="number" min="1" max="1000000000" step="1" inputmode="numeric" required'+lock+'></label>'
        + '<div class="loyalty-credit-actions"><button type="button" class="button" data-loyalty-credit-cancel'+(working ? ' disabled' : '')+'>Annuler</button><button type="submit" class="button primary"'+lock+'>Ajouter</button></div></form>';
      return '<div class="loyalty-summary"><div><strong>'+number(wallet.balance)+'</strong><span>points disponibles</span></div>'+unlock+'</div>'
        + credit
        + (record.readOnly ? '<p class="field-hint">Reprenez la main sur cette fiche pour modifier la fidélité.</p>' : '')
        + '<div class="loyalty-coupons">'+(active.map(coupon).join('') || '<p class="field-hint">'+(coupons.length ? 'Aucun coupon disponible.' : 'Aucun coupon débloqué.')+'</p>')+'</div>'
        + (archived.length ? '<details class="loyalty-archive" data-loyalty-archive'+(archiveOpen ? ' open' : '')+'><summary>Utilisés / expirés <span class="count">'+archived.length+'</span></summary>'+archived.map(coupon).join('')+'</details>' : '')
        + '<details class="loyalty-journal" data-loyalty-journal'+(journalOpen ? ' open' : '')+'><summary>Journal de fidélité <span class="count">'+events.length+'</span></summary>'
        + (events.length ? '<div class="loyalty-journal-tools"><label class="loyalty-search"><span class="sr-only">Rechercher dans le journal</span>'+icon('magnifying-glass')+'<input type="search" data-loyalty-search placeholder="Rechercher" value="'+esc(query)+'"></label>'
          + '<select class="loyalty-sort" data-loyalty-sort aria-label="Trier le journal">'+ORDERS.map(([value, label]) => '<option value="'+value+'"'+(value === order ? ' selected' : '')+'>'+label+'</option>').join('')+'</select></div>'
          + '<div class="loyalty-entries" tabindex="0" role="region" aria-label="Journal de fidélité">'+events.map(entry).join('')+'<p class="field-hint" data-loyalty-no-match hidden>Aucune transaction trouvée.</p></div>'
          : '<p class="field-hint">Aucune transaction de fidélité.</p>')
        + '</details>';
    }
    function filter() {
      const needle = query.trim().toLocaleLowerCase('fr'), rows = [...body.querySelectorAll('[data-loyalty-entry]')];
      let shown = 0;
      for (const row of rows) { row.hidden = !!needle && !row.dataset.loyaltyEntry.includes(needle); if (!row.hidden) shown++; }
      const empty = body.querySelector('[data-loyalty-no-match]');
      if (empty) empty.hidden = !rows.length || shown > 0;
    }
    function render() {
      if (destroyed) return;
      host.hidden = !wallet;
      if (!wallet) { markup = ''; body.innerHTML = ''; return; }
      const next = view();
      host.setAttribute('aria-busy', String(working));
      add.hidden = !wallet.can_add_points; add.disabled = locked(); add.setAttribute('aria-expanded', String(adding));
      if (next === markup) return;
      // Keep the focus and a typed value on the control the user was on when the card is redrawn.
      const active = host.contains(document.activeElement) ? document.activeElement : null;
      const key = active && ['data-loyalty-unlock','data-loyalty-search','data-loyalty-sort','data-loyalty-auto','data-loyalty-cancel-coupon','data-loyalty-cancel-event','data-loyalty-credit-cancel'].find(name => active.hasAttribute(name));
      const selector = key ? '['+key+(active.getAttribute(key) ? '="'+active.getAttribute(key)+'"' : '')+']' : active?.name === 'points' ? '[data-loyalty-credit] [name="points"]' : '';
      const typed = body.querySelector('[data-loyalty-credit] [name="points"]')?.value || '';
      markup = next; body.innerHTML = next;
      const points = body.querySelector('[data-loyalty-credit] [name="points"]');
      if (points) points.value = typed;
      filter();
      if (selector) body.querySelector(selector+':not(:disabled)')?.focus({preventScroll:true});
    }

    async function run(operation, values, done) {
      if (working || destroyed || !wallet || record.readOnly) return false;
      if (typeof options.guardedAction !== 'function') { say('Cette fiche ne peut pas être modifiée.', 'error'); return false; }
      working = true; say(''); render(); options.onChange?.();
      try {
        const result = await options.guardedAction(claims => request('tp_loyalty_manage', {operation, contact_id:Number(wallet.contact_id), view:'data', ...values}, claims, {nonce:wallet.nonce}), {refresh:true});
        if (destroyed) return true;
        if (result && 'contact' in result) wallet = result.contact;
        done?.();
        say(MESSAGES[operation] || result?.message || 'Fidélité mise à jour.', 'success');
        return true;
      } catch (failure) {
        if (destroyed) return false;
        say(failure.message, 'error');
        // Written but not re-read: the wallet is read again with the contact history.
        if (failure.saved) options.onWalletChanged?.();
        return false;
      } finally {
        working = false;
        if (!destroyed) { render(); options.onChange?.(); }
      }
    }
    function reason(title, message, details) {
      const field = document.createElement('label'), label = document.createElement('span'), input = document.createElement('textarea');
      field.className = 'field loyalty-reason'; label.textContent = 'Motif de l’annulation';
      input.name = 'reason'; input.required = true; input.maxLength = REASON_MAX; input.rows = 3;
      input.addEventListener('input', () => input.dispatchEvent(new Event('change', {bubbles:true})));
      field.append(label, input);
      return (window.CrmConfirm?.open({title, message, content:field, details, confirmLabel:'Confirmer l’annulation', cancelLabel:'Fermer', danger:true, canConfirm:() => input.value.trim() !== ''}) ?? Promise.resolve(false))
        .then(approved => approved ? input.value.trim().slice(0, REASON_MAX) : null);
    }
    async function unlock(cost) {
      const offer = (wallet?.offers || []).find(item => Number(item.cost) === Number(cost));
      if (!offer || locked()) return;
      const approved = await (window.CrmConfirm?.open({title:'Débloquer ce coupon ?', message:offer.label+' contre '+number(offer.cost)+' points du solde.', confirmLabel:'Débloquer'}) ?? Promise.resolve(false));
      if (approved && !destroyed) await run('unlock', {offer:Number(offer.cost)});
    }
    async function cancelCoupon(id) {
      const item = (wallet?.coupons || []).find(entry => Number(entry.id) === Number(id));
      if (!item || !item.can_cancel || locked()) return;
      const text = await reason('Annuler le déblocage du coupon', 'Le coupon sera désactivé et les points restitués selon leur validité d’origine.', [{label:'Coupon', value:item.label}]);
      if (text && !destroyed) await run('cancel_unlock', {coupon_id:Number(item.id), reason:text});
    }
    async function cancelEvent(id) {
      const event = (wallet?.events || []).find(entry => Number(entry.id) === Number(id));
      if (!event?.cancel || !wallet.can_cancel || locked()) return;
      const text = await reason('Annuler la transaction de points', 'Une annulation sera ajoutée au journal. La transaction originale reste traçable.', [{label:'Transaction', value:(event.source || 'Transaction')+' · '+signed(event.points)+' pts'+(event.created_at ? ' · '+day(event.created_at) : '')}]);
      if (!text || destroyed) return;
      await run(event.cancel.coupon_id ? 'cancel_unlock' : 'cancel_points', event.cancel.coupon_id ? {coupon_id:Number(event.cancel.coupon_id), reason:text} : {event_id:String(event.cancel.event_id), reason:text});
    }

    host.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.disabled || !host.contains(target)) return;
      if (target.hasAttribute('data-loyalty-add')) {
        adding = !adding; if (!adding) requestId = '';
        render(); if (adding) body.querySelector('[data-loyalty-credit] [name="points"]')?.focus();
        return;
      }
      if (target.hasAttribute('data-loyalty-credit-cancel')) { adding = false; requestId = ''; render(); add.focus(); return; }
      if (target.hasAttribute('data-loyalty-unlock')) {
        const items = (wallet?.offers || []).map(item => ({action:String(item.cost), label:item.label+' · '+number(item.cost)+' pts', icon:'ticket'}));
        target.setAttribute('aria-expanded', 'true');
        window.PrototypeRecords.openMenu(target, items, choice => void unlock(choice), {label:'Coupons à débloquer', heading:'Débloquer un coupon'});
        return;
      }
      if (target.dataset.loyaltyCancelCoupon) { void cancelCoupon(target.dataset.loyaltyCancelCoupon); return; }
      if (target.dataset.loyaltyCancelEvent) void cancelEvent(target.dataset.loyaltyCancelEvent);
    });
    host.addEventListener('submit', event => {
      const form = event.target.closest('[data-loyalty-credit]');
      if (!form) return;
      event.preventDefault();
      const raw = String(form.elements.points.value || '').trim();
      if (!/^[1-9][0-9]{0,9}$/.test(raw) || Number(raw) > 1e9) { say('Saisissez un nombre entier de points positif.', 'error'); form.elements.points.focus(); return; }
      // One identifier per addition, kept until it succeeds or is cancelled, so a retry never adds twice.
      requestId ||= window.crypto?.randomUUID?.() || 'next-'+Date.now()+'-'+Math.random().toString(16).slice(2);
      void run('add_points', {points:raw, request_id:requestId}, () => { adding = false; requestId = ''; });
    });
    host.addEventListener('change', event => {
      if (event.target.matches('[data-loyalty-sort]')) { order = SORTS[event.target.value] ? event.target.value : 'recent'; render(); return; }
      const toggle = event.target.closest('[data-loyalty-auto]');
      if (!toggle) return;
      const enabled = toggle.checked;
      void run('auto', {coupon_id:Number(toggle.dataset.loyaltyAuto), enabled:enabled ? '1' : '0'}).then(ok => {
        if (!ok) { const current = body.querySelector('[data-loyalty-auto="'+toggle.dataset.loyaltyAuto+'"]'); if (current) current.checked = !enabled; }
        else say(enabled ? 'Utilisation automatique activée.' : 'Utilisation automatique désactivée.', 'success');
      });
    });
    host.addEventListener('input', event => { if (event.target.matches('[data-loyalty-search]')) { query = event.target.value; filter(); } });
    host.addEventListener('toggle', event => {
      if (event.target.matches?.('[data-loyalty-archive]')) archiveOpen = event.target.open;
      if (event.target.matches?.('[data-loyalty-journal]')) journalOpen = event.target.open;
    }, true);
    render();
    return {
      // The record re-read after a write carries no wallet: keep the last one until the history answers.
      // A history read older than the wallet shown (started before a write) is ignored.
      sync(next) {
        record = next;
        const older = next.wallet && wallet && Number(next.wallet.read_at) < Number(wallet.read_at);
        if (next.wallet !== undefined && next.wallet !== seen && !working) { seen = next.wallet; if (!older) wallet = next.wallet; }
        render();
      },
      busy: () => working,
      hasDraft: () => adding && !!body.querySelector('[data-loyalty-credit] [name="points"]')?.value,
      destroy() { destroyed = true; return true; },
    };
  }
  window.TriplanNextContactLoyalty = {mount};
})();
