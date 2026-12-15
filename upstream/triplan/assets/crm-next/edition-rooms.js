/* Edition « Chambres » in CRM Next (#1165, rooming part 2): for each hébergement linked to a group edition, the rooms
   the trip uses in that hébergement's plan (#1164). Checking a group checks all its rooms. A counter compares the
   places chosen with the people to house there: confirmed travellers and the team members assigned to that
   hébergement (none counted while the team planning is hidden from this account). One hébergement is edited at a
   time and saved under the edition lease against its own version. A hébergement without a plan keeps free rooms in
   the rooming. Styles live in editions-workspace.css. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const available = record => Number(record?.id) > 0 && !record.trashed && record.privateTrip !== true && window.TriplanNextConfig?.canEditEditions === true;

  /** One hébergement's plan: ordered children, rooms and the rooms under each group. */
  function planOf(provider) {
    const nodes = Array.isArray(provider.nodes) ? provider.nodes : [], byId = new Map(), kids = new Map([[0, []]]);
    for (const row of nodes) {
      const id = Number(row.id), parent = Number(row.parent) || 0;
      if (!(id > 0) || byId.has(id)) continue;
      byId.set(id, {id, parent, kind:row.kind === 'group' ? 'group' : 'room', title:String(row.title ?? ''), places:Math.max(0, Math.trunc(Number(row.places)) || 0)});
    }
    for (const node of byId.values()) { const parent = byId.get(node.parent)?.kind === 'group' ? node.parent : 0; node.parent = parent; if (!kids.has(parent)) kids.set(parent, []); kids.get(parent).push(node); }
    const under = new Map();
    const collect = id => { const out = []; for (const child of kids.get(id) || []) { if (child.kind === 'room') out.push(child.id); else out.push(...collect(child.id)); } under.set(id, out); return out; };
    collect(0);
    const path = id => { const parts = []; for (let node = byId.get(byId.get(id)?.parent); node; node = byId.get(node.parent)) parts.unshift(node.title); return parts.join(' › '); };
    return {byId, kids, under, path, rooms:under.get(0)};
  }

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = false, destroyed = false, generation = 0;
    let editing = 0, draft = new Set(), base = '', saving = false, conflict = false;
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const editable = () => record.canEdit === true && !record.readOnly && !record.trashed && typeof options.guardedAction === 'function';
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-rooms');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-rooms-'+id()+'">Chambres</h3></div><div data-erc-body></div><p class="edition-rooms-feedback" data-erc-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-rooms-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-erc-body]'), feedback = host.querySelector('[data-erc-feedback]');
    const providers = () => Array.isArray(data?.providers) ? data.providers : [];
    const providerOf = providerId => providers().find(row => Number(row.id) === providerId) || null;
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }

    /** Places chosen against the people to house there. */
    function counter(provider, plan, chosen) {
      let places = 0, rooms = 0;
      for (const roomId of chosen) { const node = plan.byId.get(roomId); if (node?.kind === 'room') { rooms++; places += node.places; } }
      const travellers = Math.max(0, Number(data?.travellers) || 0), team = provider.team == null ? null : Math.max(0, Number(provider.team) || 0);
      const total = travellers + (team || 0), gap = places - total;
      const balance = gap < 0 ? {tone:'due', icon:'triangle-exclamation', text:'Il manque '+plural(-gap, 'place', 'places')}
        : gap > 0 ? {tone:'extra', icon:'circle-info', text:plural(gap, 'place', 'places')+' en plus'}
        : {tone:'ok', icon:'circle-check', text:total ? 'Places justes' : 'Personne à loger pour l’instant'};
      const who = plural(travellers, 'voyageur', 'voyageurs')+' · '+(team == null ? 'équipe non publiée' : plural(team, 'membre d’équipe', 'membres d’équipe'));
      return '<p class="edition-rooms-facts"><span><strong>'+plural(rooms, 'chambre', 'chambres')+'</strong> · '+plural(places, 'place', 'places')+'</span>'
        +'<span><strong>'+total+' à loger</strong> <small>('+esc(who)+')</small></span>'
        +'<span class="edition-rooms-balance" data-tone="'+balance.tone+'">'+icon(balance.icon)+esc(balance.text)+'</span></p>';
    }
    function chosenMarkup(plan, chosen) {
      if (!chosen.length) return '<p class="edition-section-state">Aucune chambre choisie.</p>';
      const rows = new Map();
      for (const roomId of plan.rooms) if (chosen.includes(roomId)) { const parent = plan.byId.get(roomId).parent; if (!rows.has(parent)) rows.set(parent, []); rows.get(parent).push(plan.byId.get(roomId)); }
      return '<ul class="edition-rooms-chosen">'+[...rows].map(([parent, rooms]) => '<li>'+(parent ? '<span class="edition-rooms-path">'+esc(plan.path(rooms[0].id))+'</span>' : '')
        +'<ul class="edition-rooms-chips">'+rooms.map(room => '<li><span>'+esc(room.title)+'</span><small>'+icon('bed')+room.places+'<span class="sr-only"> '+(room.places > 1 ? 'places' : 'place')+'</span></small></li>').join('')+'</ul></li>').join('')+'</ul>';
    }
    function removedMarkup(provider) {
      const removed = Array.isArray(provider.removed) ? provider.removed : [];
      return removed.length ? '<p class="edition-rooms-removed">'+icon('triangle-exclamation')+'<span>'+(removed.length > 1 ? 'Retirées du plan : ' : 'Retirée du plan : ')+esc(removed.map(row => row.title).join(', '))+'. Enregistrez le choix pour '+(removed.length > 1 ? 'les' : 'l’')+'enlever.</span></p>' : '';
    }
    /** The checklist: a group's box checks every room under it and shows mixed when only some are. */
    function checklist(provider, plan) {
      const pid = Number(provider.id);
      const box = (key, label, extra='') => '<input type="checkbox" id="erc-'+pid+'-'+key+'" data-erc-check="'+key+'"'+extra+(saving ? ' disabled' : '')+'><label for="erc-'+pid+'-'+key+'">'+label+'</label>';
      const room = node => '<li class="edition-rooms-option">'+box(node.id, '<span>'+esc(node.title)+'</span><small>'+icon('bed')+node.places+'<span class="sr-only"> '+(node.places > 1 ? 'places' : 'place')+'</span></small>', draft.has(node.id) ? ' checked' : '')+'</li>';
      // The plan's own order: consecutive rooms share one grid, a group takes the full width.
      const branch = parent => { const runs = [];
        for (const node of plan.kids.get(parent) || []) { if (node.kind === 'room' && runs.at(-1)?.rooms) runs.at(-1).rooms.push(node); else runs.push(node.kind === 'room' ? {rooms:[node]} : {group:node}); }
        return runs.map(run => run.rooms ? '<ul class="edition-rooms-options">'+run.rooms.map(room).join('')+'</ul>'
          : '<fieldset class="edition-rooms-group"><legend>'+box(run.group.id, '<span>'+esc(run.group.title)+'</span><small data-erc-count="'+run.group.id+'"></small>')+'</legend>'+branch(run.group.id)+'</fieldset>').join(''); };
      return '<div class="edition-rooms-checklist" data-erc-checklist>'+(plan.rooms.length > 1 ? '<p class="edition-rooms-all">'+box('all', '<span>Toutes les chambres</span><small data-erc-count="all"></small>')+'</p>' : '')+branch(0)+'</div>';
    }
    function providerMarkup(provider) {
      const pid = Number(provider.id), plan = planOf(provider), open = editing === pid;
      const chosen = open ? [...draft] : (Array.isArray(provider.selected) ? provider.selected.map(Number) : []);
      const head = '<div class="edition-rooms-head"><h4 id="erc-name-'+pid+'">'+icon('hotel')+'<span>'+esc(provider.name || 'Hébergement n° '+pid)+'</span></h4>'
        +(!open && plan.rooms.length && editable() && !editing ? '<button type="button" class="button compact soft" data-erc-action="edit" data-erc-provider="'+pid+'" aria-describedby="erc-name-'+pid+'">'+icon('pen')+'<span>Choisir les chambres</span></button>' : '')+'</div>';
      if (!plan.rooms.length) return '<li class="edition-rooms-provider" data-erc-provider-card="'+pid+'">'+head+'<p class="edition-section-state">Pas de plan des chambres : le rooming garde des chambres libres.</p>'+removedMarkup(provider)+'</li>';
      const live = '<div data-erc-counter'+(open ? ' aria-live="polite"' : '')+'>'+counter(provider, plan, chosen)+'</div>';
      if (!open) return '<li class="edition-rooms-provider" data-erc-provider-card="'+pid+'">'+head+live+chosenMarkup(plan, chosen)+removedMarkup(provider)+'</li>';
      return '<li class="edition-rooms-provider is-editing" data-erc-provider-card="'+pid+'">'+head+live+removedMarkup(provider)
        +'<form class="edition-rooms-form" data-erc-form novalidate aria-labelledby="erc-name-'+pid+'">'+checklist(provider, plan)
        +'<div class="edition-rooms-actions"><button type="submit" class="button compact primary"'+(saving || conflict ? ' disabled' : '')+'>'+(saving ? 'Enregistrement…' : 'Enregistrer')+'</button>'
        +'<button type="button" class="button compact soft" data-erc-action="cancel"'+(saving ? ' disabled' : '')+'>Annuler</button>'
        +(conflict ? '<button type="button" class="button compact soft" data-erc-action="reload">Relire</button>' : '')+'</div></form></li>';
    }
    /** Checked, mixed and counts of the group boxes from the draft; nothing else of the checklist is redrawn. */
    function paintChecks() {
      const provider = providerOf(editing); if (!provider) return;
      const plan = planOf(provider);
      for (const input of host.querySelectorAll('[data-erc-check]')) {
        const key = input.dataset.ercCheck, rooms = key === 'all' ? plan.rooms : plan.byId.get(Number(key))?.kind === 'group' ? plan.under.get(Number(key)) || [] : null;
        if (!rooms) { input.checked = draft.has(Number(key)); continue; }
        const count = rooms.filter(roomId => draft.has(roomId)).length;
        input.checked = !!rooms.length && count === rooms.length; input.indeterminate = count > 0 && count < rooms.length; input.disabled = saving || !rooms.length;
        const label = host.querySelector('[data-erc-count="'+key+'"]'); if (label) label.textContent = count+'/'+rooms.length;
      }
      const live = host.querySelector('[data-erc-provider-card="'+editing+'"] [data-erc-counter]');
      if (live) live.innerHTML = counter(provider, plan, [...draft]);
    }
    function render(focus='') {
      const active = focus || (host.contains(document.activeElement) ? (document.activeElement.dataset.ercCheck ? '[data-erc-check="'+document.activeElement.dataset.ercCheck+'"]' : document.activeElement.dataset.ercAction ? '[data-erc-action="'+document.activeElement.dataset.ercAction+'"]' : '') : '');
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement des chambres…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button soft compact" data-erc-action="retry">Réessayer</button>';
      else if (data && !providers().length) body.innerHTML = '<p class="edition-section-state">Aucun hébergement lié à cette édition.</p>';
      else if (data) body.innerHTML = '<ul class="edition-rooms-providers">'+providers().map(providerMarkup).join('')+'</ul>';
      else body.innerHTML = '';
      if (editing) paintChecks();
      if (active) host.querySelector(active)?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().rooms(id()); if (destroyed || run !== generation) return; data = result || {}; error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Chambres indisponibles.'; }
      finally { if (!destroyed && run === generation) { loading = false; if (!saving) render(); } }
    }
    const savedChoice = () => { const provider = providerOf(editing); return provider ? (provider.selected || []).map(Number).sort((a, b) => a - b).join(',') : ''; };
    const draftChoice = () => [...draft].sort((a, b) => a - b).join(',');
    function startEdit(providerId) {
      const provider = providerOf(providerId);
      if (!provider || !editable() || editing || saving) return;
      editing = providerId; conflict = false; base = String(provider.version || ''); draft = new Set((provider.selected || []).map(Number)); say(''); options.onChange?.();
      render(); host.querySelector('[data-erc-provider-card="'+providerId+'"] [data-erc-check]')?.focus({preventScroll:true});
    }
    function stopEdit(text='') {
      const providerId = editing; editing = 0; conflict = false; draft = new Set(); options.onChange?.();
      render('[data-erc-provider="'+providerId+'"]'); if (text) say(text, 'success');
    }
    function toggle(key, checked) {
      const provider = providerOf(editing); if (!provider || saving) return;
      const plan = planOf(provider), rooms = key === 'all' ? plan.rooms : plan.byId.get(Number(key))?.kind === 'group' ? plan.under.get(Number(key)) || [] : [Number(key)];
      for (const roomId of rooms) { if (checked) draft.add(roomId); else draft.delete(roomId); }
      paintChecks(); options.onChange?.();
    }
    async function save() {
      if (!editing || saving || conflict) return;
      const providerId = editing, rooms = [...draft].sort((a, b) => a - b), name = providerOf(providerId)?.name || 'cet hébergement';
      saving = true; host.setAttribute('aria-busy', 'true'); render(); options.onChange?.();
      try {
        const run = () => options.guardedAction(claims => api().saveRooms(id(), providerId, rooms, {version:base, claims}));
        // Field entries move the edition's revision, which leaves the record « stale » or refuses the claim. The
        // choice's own version still guards it, so reload the record lease and send once more.
        const stale = () => options.getSession?.()?.state === 'stale', canReload = typeof options.refresh === 'function';
        if (canReload && stale()) { await options.refresh(); if (destroyed) return; }
        let result;
        try { result = await run(); }
        catch (failure) {
          if (!(failure.code === 'record_presence_conflict' || stale()) || failure.saved || !canReload || destroyed) throw failure;
          await options.refresh(); if (destroyed) return;
          result = await run();
        }
        if (destroyed) return;
        data = result?.context || data; saving = false;
        stopEdit(plural(rooms.length, 'chambre choisie', 'chambres choisies')+' pour '+name+'.');
      } catch (failure) {
        if (destroyed) return;
        saving = false; conflict = failure.status === 409 || !!failure.saved || !!failure.uncertain;
        render(conflict ? '[data-erc-action="reload"]' : '');
        say(failure.saved || failure.uncertain ? 'Le résultat n’est pas confirmé. Relisez les chambres avant de les modifier.' : failure.message || 'Enregistrement impossible.', 'error');
      } finally {
        if (!destroyed) { saving = false; host.removeAttribute('aria-busy'); options.onChange?.(); }
      }
    }
    /** After a conflict: read the saved choice again and keep the draft's rooms still in the plan. */
    async function reread() {
      const providerId = editing; conflict = false; say('');
      await load({quiet:true}); if (destroyed) return;
      const provider = providerOf(providerId), plan = provider ? planOf(provider) : null;
      if (!provider || !plan.rooms.length) { stopEdit(); say('Cet hébergement n’a plus de plan pour cette édition.', 'error'); return; }
      base = String(provider.version || ''); draft = new Set([...draft].filter(roomId => plan.byId.get(roomId)?.kind === 'room'));
      render('[data-erc-provider-card="'+providerId+'"] [type="submit"]'); say('Chambres relues. Vérifiez le choix puis enregistrez.');
    }
    host.addEventListener('change', event => { const input = event.target.closest('[data-erc-check]'); if (input && editing) toggle(input.dataset.ercCheck, input.checked); });
    host.addEventListener('submit', event => { if (event.target.matches('[data-erc-form]')) { event.preventDefault(); void save(); } });
    host.addEventListener('keydown', event => { if (event.key === 'Escape' && editing && !saving && event.target.closest('[data-erc-form]')) { event.preventDefault(); stopEdit(); } });
    host.addEventListener('click', event => {
      const target = event.target.closest('[data-erc-action]'); if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.ercAction;
      if (action === 'retry') void load();
      else if (action === 'edit') startEdit(Number(target.dataset.ercProvider));
      else if (action === 'cancel' && !saving) stopEdit();
      else if (action === 'reload') void reread();
    });
    render(); void load();
    return {
      sync(next) {
        record = next; host.hidden = !available(record);
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (editing && !editable() && !saving) { editing = 0; conflict = false; draft = new Set(); render(); say('Reprenez la main sur la fiche pour choisir les chambres.', 'error'); return; }
        if (available(record) && !editing && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else if (!editing) render();
      },
      refresh: () => editing ? Promise.resolve() : load({quiet:true}),
      busy: () => saving,
      hasDraft: () => !!editing && draftChoice() !== savedChoice(),
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionRooms = {mount, planOf};
})();
