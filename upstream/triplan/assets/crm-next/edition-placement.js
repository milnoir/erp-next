/* Edition « Placement » in CRM Next (#1166, rooming part 3): who sleeps where in the rooms chosen in each hébergement's
   plan (« Chambres », #1165). One board per hébergement: on one side the confirmed travellers and the team members housed
   there who have no room yet, on the other the chosen rooms by building or floor with their places. A person moves by
   drag and drop or with « Déplacer »; people who booked together move together from their booking's header. A full
   room refuses them; a single requested in a shared room, or men and women of different bookings in one room, show a
   warning without blocking. Each move saves that hébergement's placement under the edition lease against its own
   version; moves made during a save leave with the next one. The server fills each lead's « Dispatching » from the
   first hébergement of the list. Hidden while no room is chosen. Styles live in editions-workspace.css. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const plural = (count, one, many) => count+' '+(count > 1 ? many : one);
  const quote = value => String(value).replace(/["\\]/g, '\\$&');
  const ACCENT = {M:'#3b82f6', F:'#ec4899'}, NEUTRAL = '#94a3b8', SEX = {M:'homme', F:'femme'};
  const available = record => Number(record?.id) > 0 && !record.trashed && record.privateTrip !== true && record.canEdit === true && window.TriplanNextConfig?.canManageRecords === true;

  /** A room's warnings: a single requested in a shared room; men and women of different bookings together. */
  function warnings(keys, people, hidden=0) {
    const rows = keys.map(key => people.get(key)).filter(Boolean), out = [];
    if (rows.some(row => row.single) && keys.length + hidden > 1) out.push({kind:'single', text:'Single partagée'});
    const men = rows.filter(row => row.sex === 'M'), women = rows.filter(row => row.sex === 'F');
    if (men.some(man => women.some(woman => !(Number(man.booking) > 0) || Number(man.booking) !== Number(woman.booking)))) out.push({kind:'mixed', text:'Chambre mixte'});
    return out;
  }

  function mount(host, initial, options={}) {
    let record = initial, data = null, error = '', loading = false, destroyed = false, generation = 0;
    let current = 0, saving = false, message = '', drag = null, refused = '', deferred = false, people = new Map();
    const local = new Map(), versions = new Map(), dirty = new Set();
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    host.classList.add('edition-placement');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-placement-'+id()+'">Placement</h3></div><div class="edition-placement-body" data-epl-body></div><p class="edition-placement-feedback" data-epl-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-placement-'+id());
    const body = host.querySelector('[data-epl-body]'), feedback = host.querySelector('[data-epl-feedback]');
    const providers = () => Array.isArray(data?.providers) ? data.providers : [];
    const providerOf = providerId => providers().find(row => Number(row.id) === providerId) || null;
    const show = () => { host.hidden = !available(record) || (!error && !providers().length); };
    show();
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }
    const editable = () => record.canEdit === true && !record.readOnly && !record.trashed && typeof options.guardedAction === 'function';
    function blocked() {
      if (!editable()) return 'Prenez la main sur la fiche pour placer les voyageurs.';
      if (options.getSession?.()?.dirty?.()) return 'Enregistrez ou annulez vos modifications de la fiche avant de placer les voyageurs.';
      return '';
    }
    const nameOf = key => { const row = people.get(key) || {}; return [row.firstName, row.lastName].map(part => String(part || '').trim()).filter(Boolean).join(' ') || (String(key).startsWith('user:') ? 'Membre d’équipe' : 'Voyageur'); };
    const roomsOf = providerId => local.get(providerId) || new Map();
    const whereIs = (providerId, key) => { for (const [room, keys] of roomsOf(providerId)) if (keys.includes(key)) return room; return 0; };
    const used = (providerId, room) => (roomsOf(providerId).get(Number(room.id))?.length || 0) + (Number(room.hidden) || 0);
    const freeIn = (providerId, room) => Math.max(0, (Number(room.places) || 0) - used(providerId, room));
    /** Who still needs a room there: the confirmed travellers and the team housed there (none while it is hidden). */
    function poolOf(providerId) {
      const provider = providerOf(providerId);
      const housed = [...(Array.isArray(data?.travellers) ? data.travellers : []), ...(Array.isArray(provider?.team) ? provider.team : [])].map(String);
      return housed.filter(key => people.has(key) && !whereIs(providerId, key));
    }
    const fromServer = provider => new Map((Array.isArray(provider.rooms) ? provider.rooms : []).map(room => [Number(room.id), (Array.isArray(room.people) ? room.people : []).map(String)]));
    /** Takes a read; a hébergement changed again during a save keeps its local placement and the new version. */
    function accept(context, keep=new Set()) {
      data = context || {};
      people = new Map((Array.isArray(data.people) ? data.people : []).map(row => [String(row.key), row]));
      for (const provider of providers()) {
        const providerId = Number(provider.id);
        versions.set(providerId, String(provider.version || ''));
        if (!keep.has(providerId) || !local.has(providerId)) local.set(providerId, fromServer(provider));
      }
      for (const providerId of [...local.keys()]) if (!providerOf(providerId)) { local.delete(providerId); versions.delete(providerId); dirty.delete(providerId); }
      if (!providerOf(current)) current = Number(providers()[0]?.id) || 0;
      show();
    }

    function card(key, can) {
      const row = people.get(key) || {}, name = nameOf(key), sex = ACCENT[row.sex] ? row.sex : '', age = Number.parseInt(row.age, 10);
      const meta = [age > 0 ? esc(age+' ans') : '', sex ? '<span aria-hidden="true">'+sex+'</span><span class="sr-only">'+SEX[sex]+'</span>' : '',
        row.single ? '<span class="edition-placement-chip">Single</span>' : '', row.kind === 'user' ? '<span class="edition-placement-chip">'+esc(row.role || 'Équipe')+'</span>' : ''].filter(Boolean).join(' · ');
      const label = '<strong>'+esc(name)+'</strong>'+(meta ? '<small>'+meta+'</small>' : '');
      return '<li class="edition-placement-person" data-epl-person="'+esc(key)+'" style="--person-accent:'+(ACCENT[sex] || NEUTRAL)+'"'+(can ? ' draggable="true"' : '')+'>'
        +(row.kind === 'lead' ? '<button type="button" class="edition-placement-open" data-epl-action="open" title="Ouvrir la réservation">'+label+'</button>' : '<span class="edition-placement-open">'+label+'</span>')
        +(can ? '<button type="button" class="icon-button" data-epl-action="move" aria-label="'+esc('Déplacer '+name)+'" title="Déplacer">'+icon('right-left')+'</button>' : '')+'</li>';
    }
    /** The people of one booking still to place, under a header that moves them together. */
    function booking(root, members, can) {
      const lead = members.includes('lead:'+root) ? 'lead:'+root : members[0], title = 'Réservation de '+nameOf(lead);
      return '<li class="edition-placement-booking" data-epl-booking="'+Number(root)+'"><div class="edition-placement-booking-head"'+(can ? ' draggable="true" data-epl-booking-handle' : '')+'>'
        +icon('users')+'<span>'+esc(title)+' <span class="count">'+members.length+'</span></span>'
        +(can ? '<button type="button" class="icon-button" data-epl-action="move-booking" aria-label="'+esc('Déplacer la réservation de '+nameOf(lead)+' ('+plural(members.length, 'personne', 'personnes')+')')+'" title="Déplacer la réservation">'+icon('right-left')+'</button>' : '')
        +'</div><ul class="edition-placement-list">'+members.map(key => card(key, can)).join('')+'</ul></li>';
    }
    function poolList(keys, can) {
      const groups = new Map(), team = [];
      for (const key of keys) {
        const row = people.get(key);
        if (row?.kind !== 'lead') { team.push(key); continue; }
        const root = Number(row.booking) > 0 ? 'b'+Number(row.booking) : key;
        if (!groups.has(root)) groups.set(root, []);
        groups.get(root).push(key);
      }
      const items = [...groups.entries()].map(([root, members]) => members.length > 1 ? booking(Number(root.slice(1)), members, can) : card(members[0], can));
      return (items.length ? '<ul class="edition-placement-list">'+items.join('')+'</ul>' : '')
        +(team.length ? '<h5 class="edition-placement-subhead">Équipe</h5><ul class="edition-placement-list">'+team.map(key => card(key, can)).join('')+'</ul>' : '');
    }
    function room(providerId, item, can) {
      const keys = roomsOf(providerId).get(Number(item.id)) || [], hidden = Number(item.hidden) || 0, places = Number(item.places) || 0, taken = keys.length + hidden;
      const warn = warnings(keys, people, hidden);
      return '<li class="edition-placement-room'+(taken >= places ? ' is-full' : '')+'" data-epl-room="'+Number(item.id)+'" data-epl-zone="'+Number(item.id)+'" style="--room-color:'+esc(item.color || '#e2e8f0')+'">'
        +'<div class="edition-placement-room-head"><strong>'+esc(item.title)+'</strong><span class="edition-placement-occupancy'+(taken > places ? ' is-over' : '')+'">'+taken+'/'+places+'<span class="sr-only"> places occupées</span></span></div>'
        +(warn.length ? '<p class="edition-placement-warnings">'+warn.map(entry => '<span data-kind="'+entry.kind+'">'+icon('triangle-exclamation')+esc(entry.text)+'</span>').join('')+'</p>' : '')
        +(keys.length ? '<ul class="edition-placement-list">'+keys.map(key => card(key, can)).join('')+'</ul>' : hidden ? '' : '<p class="edition-placement-empty">Libre</p>')
        +(hidden ? '<p class="edition-placement-hidden">'+esc(plural(hidden, 'membre d’équipe', 'membres d’équipe'))+'</p>' : '')+'</li>';
    }
    function plan(provider, can) {
      const groups = [];
      for (const item of Array.isArray(provider.rooms) ? provider.rooms : []) {
        const path = String(item.path || '');
        if (!groups.length || groups.at(-1).path !== path) groups.push({path, rooms:[]});
        groups.at(-1).rooms.push(item);
      }
      return groups.map(group => '<section class="edition-placement-group">'+(group.path ? '<h5>'+esc(group.path)+'</h5>' : '')
        +'<ol class="edition-placement-rooms">'+group.rooms.map(item => room(Number(provider.id), item, can)).join('')+'</ol></section>').join('');
    }
    function view() {
      const provider = providerOf(current);
      if (!provider) return '';
      const can = !blocked(), pool = poolOf(current), rooms = Array.isArray(provider.rooms) ? provider.rooms : [];
      const placed = [...roomsOf(current).values()].reduce((sum, keys) => sum + keys.length, 0), full = rooms.filter(item => used(current, item) >= Number(item.places)).length;
      const housed = (data.travellers?.length || 0) + (provider.team?.length || 0);
      const hotels = providers().length > 1
        ? '<div class="edition-placement-hotels" role="group" aria-label="Hébergement">'+providers().map(row => '<button type="button" class="button compact '+(Number(row.id) === current ? 'primary' : 'soft')+'" data-epl-action="provider" data-epl-provider="'+Number(row.id)+'" aria-pressed="'+(Number(row.id) === current)+'">'+esc(row.name || 'Hébergement')+'</button>').join('')+'</div>'
        : '<p class="edition-placement-hotel">'+icon('hotel')+'<span>'+esc(provider.name || 'Hébergement')+'</span></p>';
      const free = Array.isArray(data.free) && data.free.length ? '<p class="edition-section-state">'+esc('Chambres libres dans « Rooming » : '+data.free.map(row => row.name || 'Hébergement').join(', ')+'.')+'</p>' : '';
      return hotels
        +'<p class="edition-placement-facts"><span><strong>'+pool.length+'</strong> à placer</span><span><strong>'+placed+'</strong> '+(placed > 1 ? 'placés' : 'placé')+'</span>'
        +'<span><strong>'+full+'</strong> sur '+plural(rooms.length, 'chambre complète', 'chambres complètes')+'</span>'+(provider.team == null ? '<span>Équipe non publiée</span>' : '')+'</p>'
        +free+(can ? '' : '<p class="edition-section-state">'+esc(blocked())+'</p>')
        +'<div class="edition-placement-layout"><section class="edition-placement-pool" data-epl-zone="0" aria-labelledby="edition-placement-pool-'+id()+'"><h4 id="edition-placement-pool-'+id()+'">À placer <span class="count">'+pool.length+'</span></h4>'
        +(pool.length ? poolList(pool, can) : '<p class="edition-placement-empty">'+(housed ? 'Tout le monde a une chambre.' : 'Personne à placer pour l’instant.')+'</p>')+'</section>'
        +'<div class="edition-placement-plan" role="group" aria-label="'+esc('Chambres de '+(provider.name || 'cet hébergement'))+'">'+plan(provider, can)+'</div></div>';
    }
    /** The focused control, found again after a redraw by its person, booking or hébergement. */
    function focusKey() {
      const active = document.activeElement, action = active?.dataset?.eplAction;
      if (!action || !host.contains(active)) return '';
      if (action === 'provider') return '[data-epl-provider="'+Number(active.dataset.eplProvider)+'"]';
      const person = active.closest('[data-epl-person]'), group = active.closest('[data-epl-booking]');
      return person ? '[data-epl-person="'+quote(person.dataset.eplPerson)+'"] [data-epl-action="'+action+'"]'
        : group ? '[data-epl-booking="'+Number(group.dataset.eplBooking)+'"] [data-epl-action="'+action+'"]' : '[data-epl-action="'+action+'"]';
    }
    function render(focus=focusKey()) {
      if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement du placement…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button compact soft" data-epl-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      if (focus) host.querySelector(focus)?.focus({preventScroll:true});
    }
    async function load({quiet=false}={}) {
      if (!available(record)) return;
      const run = ++generation; loading = true; if (!quiet) render();
      try { const result = await api().placement(id()); if (destroyed || run !== generation) return; error = ''; accept(result, dirty); }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Placement indisponible.'; if (data) say(error, 'error'); }
      finally { if (!destroyed && run === generation) { loading = false; show(); if (drag) deferred = true; else render(); } }
    }

    /** Shows the move at once, then saves; a full room refuses it. */
    function move(keys, target, focus='') {
      const reason = blocked();
      if (reason) { say(reason, 'error'); render(); return false; }
      const providerId = current, provider = providerOf(providerId);
      if (!provider) return false;
      const moving = keys.map(String).filter(key => people.has(key) && whereIs(providerId, key) !== target);
      if (!moving.length) return false;
      const item = target ? (provider.rooms || []).find(row => Number(row.id) === target) : null;
      if (target && !item) return false;
      if (item) {
        const left = freeIn(providerId, item);
        if (moving.length > left) { say(left ? '« '+item.title+' » n’a plus que '+plural(left, 'place', 'places')+' pour '+plural(moving.length, 'personne', 'personnes')+'.' : '« '+item.title+' » est complète.', 'error'); return false; }
      }
      const next = new Map([...roomsOf(providerId)].map(([roomId, list]) => [roomId, list.filter(key => !moving.includes(key))]));
      if (target) next.set(target, [...(next.get(target) || []), ...moving]);
      // A read still in flight predates this move: drop it, the save brings the fresh placement.
      if (loading) { ++generation; loading = false; }
      local.set(providerId, next); dirty.add(providerId);
      const who = moving.length > 1 ? plural(moving.length, 'personne', 'personnes') : nameOf(moving[0]);
      const warn = item ? warnings(next.get(target), people, Number(item.hidden) || 0) : [];
      message = 'Placement enregistré : '+who+(item ? ' dans « '+item.title+' ».' : ' à placer.')+(warn.length ? ' Attention : '+warn.map(entry => entry.text.toLowerCase()).join(', ')+'.' : '');
      render(focus || undefined); say('Enregistrement…'); options.onChange?.();
      void flush();
      return true;
    }
    async function send(providerId, rooms) {
      const run = () => options.guardedAction(claims => api().savePlacement(id(), providerId, rooms, {version:versions.get(providerId) || '', claims}));
      // Field entries move the edition's revision, which leaves the record « stale » or refuses the claim. The
      // placement's own version still guards it, so reload the record lease and send once more.
      const stale = () => options.getSession?.()?.state === 'stale', canReload = typeof options.refresh === 'function';
      if (canReload && stale()) { await options.refresh(); if (destroyed) return null; }
      try { return await run(); }
      catch (failure) {
        if (!(failure.code === 'record_presence_conflict' || stale()) || failure.saved || !canReload || destroyed) throw failure;
        await options.refresh(); if (destroyed) return null;
        return run();
      }
    }
    async function flush() {
      if (saving) return;
      saving = true; host.setAttribute('aria-busy', 'true');
      let failed = null;
      try {
        while (dirty.size) {
          const providerId = dirty.values().next().value; dirty.delete(providerId);
          const rooms = [...roomsOf(providerId)].filter(([, keys]) => keys.length).map(([roomId, keys]) => ({room:roomId, people:[...keys]}));
          const result = await send(providerId, rooms);
          if (destroyed) return;
          if (!Array.isArray(result?.context?.providers)) throw Object.assign(Error('Le résultat n’est pas confirmé.'), {saved:true, uncertain:true});
          accept(result.context, dirty);
        }
      } catch (failure) { failed = failure; }
      if (destroyed) return;
      saving = false; host.removeAttribute('aria-busy');
      if (failed) {
        dirty.clear();
        say((failed.saved || failed.uncertain ? 'Le résultat n’est pas confirmé.' : failed.message || 'Enregistrement impossible.')+' Le placement affiché est celui enregistré.', 'error');
        await load({quiet:true});
      } else {
        if (drag) deferred = true; else render();
        say(message, 'success');
      }
      options.onChange?.();
    }
    function menu(trigger, keys, label) {
      const providerId = current, provider = providerOf(providerId);
      if (!provider) return;
      const from = whereIs(providerId, keys[0]), together = keys.every(key => whereIs(providerId, key) === from);
      const items = [{action:'pool', label:'À placer', icon:'inbox', current:together && !from, disabled:together && !from}, ...(provider.rooms || []).map(item => {
        const roomId = Number(item.id), here = together && from === roomId, fits = keys.filter(key => whereIs(providerId, key) !== roomId).length <= freeIn(providerId, item);
        return {action:'room:'+roomId, label:[String(item.path || '').split(' › ').at(-1), item.title].filter(Boolean).join(' › ')+' · '+used(providerId, item)+'/'+Number(item.places)+(fits || here ? '' : ' · complète'), icon:'bed', current:here, disabled:here || !fits};
      })];
      window.PrototypeRecords?.openMenu(trigger, items, choice => {
        if (destroyed || !data) return;
        move(keys, choice === 'pool' ? 0 : Number(String(choice).slice(5)), '[data-epl-person="'+quote(keys[0])+'"] [data-epl-action="move"]');
      }, {label, heading:'Déplacer vers'});
    }
    const bookingKeys = node => [...node.closest('[data-epl-booking]').querySelectorAll('[data-epl-person]')].map(row => row.dataset.eplPerson);

    host.addEventListener('click', event => {
      const target = event.target.closest('[data-epl-action]');
      if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.eplAction, key = target.closest('[data-epl-person]')?.dataset.eplPerson || '';
      if (action === 'retry') void load();
      else if (!data) return;
      else if (action === 'provider') { current = Number(target.dataset.eplProvider) || current; say(''); render('[data-epl-provider="'+current+'"]'); }
      else if (action === 'open' && key.startsWith('lead:')) options.openLead?.(Number(key.slice(5)));
      else if (action === 'move') menu(target, [key], 'Déplacer '+nameOf(key));
      else if (action === 'move-booking') menu(target, bookingKeys(target), target.getAttribute('aria-label') || 'Déplacer la réservation');
    });
    // Mouse drag and drop: a person, or a booking by its header, onto a room or « À placer ».
    const mark = (node, name) => { host.querySelectorAll('.is-over,.is-refused').forEach(other => { if (other !== node) other.classList.remove('is-over', 'is-refused'); }); node.classList.remove('is-over', 'is-refused'); node.classList.add(name); };
    function clearDrag() {
      drag = null; refused = '';
      host.querySelectorAll('.is-dragging,.is-over,.is-refused').forEach(node => node.classList.remove('is-dragging', 'is-over', 'is-refused'));
      if (deferred) { deferred = false; render(); }
    }
    host.addEventListener('dragstart', event => {
      if (!data || blocked()) return;
      const person = event.target.closest?.('[data-epl-person]'), handle = person ? null : event.target.closest?.('[data-epl-booking-handle]');
      if (!person && !handle) return;
      drag = person ? [person.dataset.eplPerson] : bookingKeys(handle);
      (person || handle.closest('[data-epl-booking]')).classList.add('is-dragging');
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', drag.join(',')); }
    });
    host.addEventListener('dragover', event => {
      if (!drag) return;
      const zone = event.target.closest?.('[data-epl-zone]');
      if (!zone || !host.contains(zone)) return;
      const target = Number(zone.dataset.eplZone) || 0, item = target ? (providerOf(current)?.rooms || []).find(row => Number(row.id) === target) : null;
      const moving = drag.filter(key => whereIs(current, key) !== target).length, left = item ? freeIn(current, item) : Infinity;
      if (moving > left) {
        mark(zone, 'is-refused');
        if (refused !== zone.dataset.eplZone) { refused = zone.dataset.eplZone; say(left ? '« '+item.title+' » n’a plus que '+plural(left, 'place', 'places')+' pour '+plural(moving, 'personne', 'personnes')+'.' : '« '+item.title+' » est complète.', 'error'); }
        return;
      }
      event.preventDefault(); mark(zone, 'is-over');
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    });
    host.addEventListener('dragleave', event => {
      const zone = event.target.closest?.('.is-over,.is-refused');
      if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove('is-over', 'is-refused');
    });
    host.addEventListener('drop', event => {
      if (!drag) return;
      const zone = event.target.closest?.('[data-epl-zone]');
      if (!zone || !host.contains(zone)) return;
      event.preventDefault();
      const keys = drag; clearDrag(); move(keys, Number(zone.dataset.eplZone) || 0);
    });
    host.addEventListener('dragend', clearDrag);
    render(); void load();
    return {
      sync(next) {
        record = next; show();
        const changed = stampOf(next) !== seen; seen = stampOf(next);
        if (saving || dirty.size || drag) return;
        if (available(record) && (!data && !loading && !error || changed && data)) void load({quiet:!!data}); else render();
      },
      refresh: () => saving || dirty.size ? Promise.resolve() : load({quiet:true}),
      busy: () => saving || dirty.size > 0,
      hasDraft: () => dirty.size > 0,
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionPlacement = {mount, warnings};
})();
