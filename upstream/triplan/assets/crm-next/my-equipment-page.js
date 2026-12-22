/* « Mon matériel » (#1587): what the signed-in person must confirm and the objects they hold, through
   triplan_next_equipment, which serves only their own. They confirm, say an object did not arrive, pass one to a colleague and
   take back a pass nobody confirmed. */
(() => {
  'use strict';
  function mount(host, options = {}) {
    const equipment = window.TriplanNextEquipment, {esc, icon, day, badges, about, dueText, skeleton, failure} = equipment.view, call = equipment.client(options.transport);
    const events = new AbortController(), q = selector => host.querySelector(selector), confirm = spec => (options.confirm || window.CrmConfirm.open)(spec);
    let data = null, reading = null, busy = 0, dead = false, target = Number(options.equipmentId) || 0;

    host.innerHTML = '<div class="al-page tpp-page eq-page"><header class="al-head tpp-head"><div><p class="al-eyebrow">'+icon('toolbox')+'Personnel</p><h1>Mon matériel</h1></div></header>'
      +'<section class="card al-card" data-eq-waiting aria-labelledby="eq-waiting" hidden><div class="al-card-head"><h2 id="eq-waiting" tabindex="-1">À confirmer</h2></div><div data-eq-confirm></div></section>'
      +'<section class="card al-card" aria-labelledby="eq-held"><div class="al-card-head"><h2 id="eq-held" tabindex="-1">Avec moi</h2></div><div data-eq-held></div></section></div>';

    const button = (action, row, label, glyph, primary = false) => '<button type="button" class="button'+(primary ? ' primary' : '')+'" data-eq-act="'+action+'" data-eq-id="'+row.id+'"'+(busy ? ' disabled' : '')+(busy === row.id && primary ? ' aria-busy="true"' : '')+'>'+icon(glyph)+'<span>'+esc(label)+'</span></button>';
    function item(row) {
      const waiting = row.can.confirm, lines = waiting ? ['De '+row.offer.by.name, row.offer.due ? 'À rendre le '+day(row.offer.due) : 'Sans date de retour'] : [dueText(row), row.offer ? 'Attend la confirmation de '+row.offer.to.name : ''];
      return '<li class="eq-item'+(row.id === target ? ' is-target' : '')+'" data-eq-item="'+row.id+'" tabindex="-1">'+(row.photo ? '<img class="eq-thumb" alt="" loading="lazy" src="'+esc(row.photo)+'">' : '<span class="eq-thumb is-empty">'+icon('toolbox')+'</span>')
        +'<div class="eq-item-main"><div class="eq-item-head"><strong>'+esc(row.label)+'</strong>'+(waiting || row.status === 'remis' ? '' : badges(row))+'</div>'+[about(row), ...lines].filter(Boolean).map(line => '<span>'+esc(line)+'</span>').join('')+(row.note ? '<span class="eq-reason">'+esc(row.note)+'</span>' : '')+'</div>'
        +'<div class="eq-actions">'+(waiting ? button('decline', row, 'Pas reçu', 'xmark')+button('confirm', row, 'Reçu', 'check', true) : row.can.pass ? button('pass', row, 'Passer à un collègue', 'people-arrows') : row.can.cancel ? button('cancel_pass', row, 'Annuler la remise', 'xmark') : '')+'</div></li>';
    }
    const find = id => [...data.to_confirm, ...data.held].find(entry => entry.id === id);
    function paint() {
      if (!data) return;
      const focus = document.activeElement?.dataset, again = focus?.eqAct && host.contains(document.activeElement) ? '[data-eq-act="'+focus.eqAct+'"][data-eq-id="'+focus.eqId+'"]' : '';
      q('[data-eq-waiting]').hidden = !data.to_confirm.length;
      q('[data-eq-confirm]').innerHTML = '<ul class="eq-items">'+data.to_confirm.map(item).join('')+'</ul>';
      q('[data-eq-held]').innerHTML = data.held.length ? '<ul class="eq-items">'+data.held.map(item).join('')+'</ul>' : '<p class="al-note">Aucun objet de Triplan à votre nom.</p>';
      if (again) q(again)?.focus({preventScroll:true});
    }
    async function load(quiet = false) {
      if (dead) return;
      reading?.abort();
      const request = reading = new AbortController();
      if (!quiet) q('[data-eq-held]').innerHTML = skeleton('Chargement de votre matériel…');
      try {
        const next = await call('mine', {}, {signal:request.signal});
        if (dead || busy || reading !== request) return;
        if (!Array.isArray(next.held) || !Array.isArray(next.to_confirm)) throw Error('Réponse incomplète. Réessayez.');
        data = next; paint();
        // Opened from the bell: shown once, never again by the quiet reloads that follow.
        if (target && !quiet) { const node = q('[data-eq-item="'+target+'"]'); if (node) { node.scrollIntoView?.({block:'center'}); node.focus({preventScroll:true}); } else target = 0; }
      } catch (error) { if (!dead && reading === request && !quiet) q('[data-eq-held]').innerHTML = failure(equipment.problem(error)); }
    }
    async function send(operation, row, message) {
      if (busy) return;
      reading?.abort(); busy = row.id; paint();
      try { data = await call(operation, {equipment_id:row.id, version:row.version}, {write:true}); options.notice?.(message); busy = 0; }
      catch (error) { busy = 0; options.notice?.(equipment.problem(error)); void load(true); }
      if (dead) return;
      paint(); q('#eq-held').focus({preventScroll:true});
    }
    host.addEventListener('click', async event => {
      if (event.target.closest('[data-eq-retry]')) { void load(); return; }
      const control = event.target.closest('[data-eq-act]'), row = control && find(Number(control.dataset.eqId));
      if (!row || busy) return;
      const action = control.dataset.eqAct;
      if (action === 'confirm') void send('confirm', row, row.label+' est à votre nom.');
      else if (action === 'decline') { if (await confirm({title:'Pas reçu ?', message:row.offer.by.name+' sera prévenu(e) que vous n’avez pas '+row.label+'.', confirmLabel:'Pas reçu'})) void send('decline', row, 'Réponse envoyée.'); }
      else if (action === 'cancel_pass') { if (await confirm({title:'Annuler ?', message:row.label+' reste à votre nom.', cancelLabel:'Garder', confirmLabel:'Annuler la remise'})) void send('cancel_pass', row, 'Remise annulée.'); }
      else { const next = await equipment.dialogs.pass({row, people:data.people, call, modal:options.modal, confirm, failed:async () => { await load(true); return find(row.id); }}); if (next && !dead) { data = next; paint(); q('#eq-held').focus({preventScroll:true}); options.notice?.('Votre collègue doit confirmer.'); } }
    }, {signal:events.signal});
    const ready = load();
    return {ready, reload:() => busy ? undefined : load(true), hasDraft:() => false, destroy() { dead = true; events.abort(); reading?.abort(); }};
  }
  window.TriplanNextMyEquipment = {mount};
})();
