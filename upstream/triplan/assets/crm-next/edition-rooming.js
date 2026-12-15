/* Edition « Rooming » in CRM Next (#642): the confirmed travellers shared out between rooms, as on the classic
   leads page's kanban view. Rooms are added, renamed, resized, reordered and deleted; a traveller moves by drag
   and drop or with « Déplacer ». Each change saves the whole list over the unchanged get/save_edition_rooming
   requests, which also fill each lead's dispatching fields. Saves go one at a time through the edition lease;
   changes made during a save leave with the next one. The board loads on demand, because its read also repairs
   stale assignments, as the classic view does when it opens. Expanded rooms share the classic view's storage. */
(() => {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => '<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const PALETTE = ['#dbeafe', '#dcfce7', '#fef3c7', '#fae8ff', '#fee2e2', '#cffafe', '#ede9fe', '#fce7f3'];
  const ACCENT = {M:'#3b82f6', F:'#ec4899'}, NEUTRAL = '#94a3b8', SEX = {M:'homme', F:'femme'}, MAX = 50;
  const plural = (count, one, many) => count+' '+(count === 1 ? one : many);
  const hex = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '';
  const quote = value => String(value).replace(/["\\]/g, '\\$&');
  const integer = value => { const number = Number.parseInt(value, 10); return Number.isFinite(number) ? number : NaN; };
  const available = record => Number(record?.id) > 0 && record.privateTrip !== true && record.canEdit === true && window.TriplanNextConfig?.canManageRecords === true;
  const persistable = rooms => rooms.map((room, position) => ({id:room.id, title:room.title, capacity:room.capacity, color:room.color, position, lead_ids:[...room.lead_ids]}));

  /** The rooms in the classic view's order: by position when every room has one, else most free places first. */
  function normalize(raw) {
    const rooms = (Array.isArray(raw?.rooms) ? raw.rooms : []).map((room, index) => ({
      id: String(room?.id || 'room_'+(index + 1)),
      title: String(room?.title || 'Chambre '+(index + 1)),
      capacity: Math.max(1, integer(room?.capacity) || 1),
      color: hex(room?.color) || PALETTE[index % PALETTE.length],
      position: Number.isFinite(integer(room?.position)) ? integer(room.position) : null,
      lead_ids: [...new Set((Array.isArray(room?.lead_ids) ? room.lead_ids : []).map(Number).filter(id => id > 0))],
    }));
    const free = room => Math.max(0, room.capacity - room.lead_ids.length);
    rooms.sort(rooms.every(room => room.position !== null)
      ? (a, b) => a.position - b.position
      : (a, b) => free(b) - free(a) || a.title.localeCompare(b.title, 'fr', {sensitivity:'base', numeric:true}));
    return {
      rooms: rooms.map((room, position) => ({...room, position})),
      confirmed: [...new Set((Array.isArray(raw?.confirmed_lead_ids) ? raw.confirmed_lead_ids : []).map(Number).filter(id => id > 0))],
      // Rooms chosen in a plan (#1165): the « Placement » board then fills the leads' dispatching (#1166).
      fromPlacement: raw?.dispatching_from_placement === true,
    };
  }

  function mount(host, initial, options={}) {
    let record = initial, data = null, people = new Map(), error = '', requested = false, loading = false;
    let destroyed = false, generation = 0, saving = false, queued = false, message = '', dragLead = 0, dragRoom = '', deferred = false;
    let newCapacity = '2';
    const api = () => options.data || window.TriplanNextEditions;
    const id = () => Number(record.id);
    const stampOf = value => JSON.stringify(value?.revisions?.[value?.id] ?? null);
    let seen = stampOf(initial);
    const storageKey = 'crmEditionRoomingExpanded:'+id();
    const expanded = (() => { try { const value = JSON.parse(window.localStorage?.getItem(storageKey) || '[]'); return new Set((Array.isArray(value) ? value : []).map(item => String(item || '').trim()).filter(Boolean)); } catch { return new Set(); } })();
    const remember = () => { try { window.localStorage?.setItem(storageKey, JSON.stringify([...expanded])); } catch {} };
    host.classList.add('edition-rooming');
    host.innerHTML = '<div class="card-heading"><h3 id="edition-rooming-'+id()+'">Rooming</h3></div><div class="edition-rooming-body" data-erm-body></div><p class="edition-rooming-feedback" data-erm-feedback role="status" aria-live="polite" hidden></p>';
    host.setAttribute('aria-labelledby', 'edition-rooming-'+id());
    host.hidden = !available(record);
    const body = host.querySelector('[data-erm-body]'), feedback = host.querySelector('[data-erm-feedback]');
    function say(text, tone='') { feedback.textContent = text; feedback.hidden = !text; feedback.dataset.tone = tone; }

    const locked = () => record.canEdit !== true || options.getSession?.()?.readOnly === true;
    const roomOf = lead => data.rooms.find(room => room.lead_ids.includes(Number(lead)));
    const roomById = node => data?.rooms.find(room => room.id === node?.closest?.('[data-erm-room]')?.dataset.ermRoom);
    const person = lead => people.get(Number(lead)) || {id:Number(lead)};
    const nameOf = lead => { const row = person(lead); return [row.first_name, row.last_name].map(part => String(part || '').trim()).filter(Boolean).join(' ') || 'Voyageur #'+Number(lead); };
    const unassigned = () => data.confirmed.filter(lead => !roomOf(lead));
    const differs = input => { const item = roomById(input); return !!item && (input.matches('[data-erm-title]') ? input.value.trim() !== item.title : String(input.value) !== String(item.capacity)); };
    const typing = () => { const active = document.activeElement; return !!data && !!active && host.contains(active) && active.matches?.('[data-erm-title],[data-erm-capacity]') && differs(active); };
    const drafted = () => !!data && [...host.querySelectorAll('[data-erm-title],[data-erm-capacity]')].some(differs);

    function card(lead, editable) {
      const row = person(lead), age = integer(row.age), sex = ACCENT[row.sex] ? row.sex : '', name = nameOf(lead);
      const meta = [age > 0 ? esc(age+' ans') : '', sex ? '<span aria-hidden="true">'+sex+'</span><span class="sr-only">'+SEX[sex]+'</span>' : ''].filter(Boolean).join(' · ');
      return '<li class="edition-rooming-card" data-erm-lead="'+Number(lead)+'" style="--lead-accent:'+(ACCENT[sex] || NEUTRAL)+'"'+(editable ? ' draggable="true"' : '')+'>'
        +'<button type="button" class="edition-rooming-open" data-erm-action="open" title="Ouvrir la réservation"><strong>'+esc(name)+'</strong>'+(meta ? '<small>'+meta+'</small>' : '')+'</button>'
        +(editable ? '<button type="button" class="icon-button" data-erm-action="move" aria-label="'+esc('Déplacer '+name)+'" title="Déplacer">'+icon('right-left')+'</button>' : '')+'</li>';
    }
    function room(item, editable) {
      const occupied = item.lead_ids.length, full = occupied >= item.capacity, open = expanded.has(item.id), panel = 'edition-room-'+id()+'-'+esc(item.id);
      return '<li class="edition-rooming-room'+(full ? ' is-full' : '')+(open ? '' : ' is-collapsed')+'" data-erm-room="'+esc(item.id)+'" data-erm-zone="'+esc(item.id)+'" style="--room-color:'+esc(item.color)+'">'
        +'<div class="edition-rooming-room-head">'
        +(editable ? '<button type="button" class="icon-button edition-rooming-handle" data-erm-handle draggable="true" aria-label="'+esc('Déplacer '+item.title+' avec les flèches')+'" title="Glisser pour réordonner">'+icon('grip-vertical')+'</button>' : '')
        +(editable ? '<input type="text" class="edition-rooming-title" data-erm-title value="'+esc(item.title)+'" maxlength="80" autocomplete="off" aria-label="Nom de la chambre">' : '<strong class="edition-rooming-title">'+esc(item.title)+'</strong>')
        +'<span class="edition-rooming-occupancy">'+occupied+'/'+item.capacity+'<span class="sr-only"> places occupées</span></span>'
        +'<button type="button" class="icon-button edition-rooming-toggle" data-erm-action="toggle" aria-expanded="'+open+'" aria-controls="'+panel+'" aria-label="'+esc((open ? 'Réduire ' : 'Afficher ')+item.title)+'">'+icon('chevron-down')+'</button>'
        +'</div><div class="edition-rooming-room-body" id="'+panel+'"'+(open ? '' : ' hidden')+'>'
        +(editable ? '<div class="edition-rooming-room-tools"><label class="edition-rooming-places"><span>Places</span><input type="number" data-erm-capacity min="'+Math.max(1, occupied)+'" max="'+MAX+'" step="1" inputmode="numeric" value="'+item.capacity+'"></label>'
          +'<button type="button" class="icon-button edition-rooming-delete" data-erm-action="delete" aria-label="'+esc('Supprimer '+item.title)+'" title="Supprimer la chambre">'+icon('trash')+'</button></div>' : '')
        +(occupied ? '<ul class="edition-rooming-cards">'+item.lead_ids.map(lead => card(lead, editable)).join('')+'</ul>' : '<p class="edition-rooming-empty">'+(editable ? 'Glissez des voyageurs ici.' : 'Aucun voyageur.')+'</p>')
        +'</div></li>';
    }
    function view() {
      const editable = !locked(), rooms = data.rooms, pool = unassigned(), confirmed = data.confirmed.length, all = rooms.length > 0 && rooms.every(item => expanded.has(item.id));
      const create = editable
        ? '<form class="edition-rooming-create" data-erm-create novalidate><label class="edition-rooming-places"><span>Places</span><input type="number" name="capacity" min="1" max="'+MAX+'" step="1" inputmode="numeric" value="'+esc(newCapacity)+'"></label><button type="submit" class="button compact primary">'+icon('plus')+'<span>Ajouter une chambre</span></button></form>'
        : '<p class="edition-section-state">Prenez la main sur la fiche pour modifier le rooming.</p>';
      return '<div class="edition-rooming-toolbar">'+create+(rooms.length ? '<button type="button" class="button compact soft" data-erm-action="toggle-all">'+(all ? 'Tout fermer' : 'Tout ouvrir')+'</button>' : '')+'</div>'
        +'<p class="edition-rooming-facts"><span><strong>'+confirmed+'</strong> '+(confirmed === 1 ? 'confirmé' : 'confirmés')+'</span><span><strong>'+rooms.length+'</strong> '+(rooms.length === 1 ? 'chambre' : 'chambres')+'</span><span><strong>'+pool.length+'</strong> sans chambre</span></p>'
        +(data.fromPlacement ? '<p class="edition-section-state">Le Dispatching suit le « Placement » : ces chambres libres ne le remplissent plus.</p>' : '')
        +'<div class="edition-rooming-layout"><section class="edition-rooming-pool" data-erm-zone="" aria-labelledby="edition-rooming-pool-'+id()+'"><h4 id="edition-rooming-pool-'+id()+'">Sans chambre <span class="count">'+pool.length+'</span></h4>'
        +(pool.length ? '<ul class="edition-rooming-cards">'+pool.map(lead => card(lead, editable)).join('')+'</ul>' : '<p class="edition-rooming-empty">'+(confirmed ? 'Tous les voyageurs confirmés ont une chambre.' : 'Aucun voyageur confirmé.')+'</p>')+'</section>'
        +(rooms.length ? '<ol class="edition-rooming-rooms" data-erm-grid aria-label="Chambres">'+rooms.map(item => room(item, editable)).join('')+'</ol>' : '<p class="edition-rooming-empty">'+(editable ? 'Ajoutez une chambre pour commencer.' : 'Aucune chambre.')+'</p>')
        +'</div>';
    }
    /** The focused control, found again after a redraw by its room or traveller. */
    function focusKey() {
      const active = document.activeElement;
      if (!active || !host.contains(active) || active === host) return '';
      const own = active.dataset.ermAction ? '[data-erm-action="'+active.dataset.ermAction+'"]' : active.hasAttribute('data-erm-handle') ? '[data-erm-handle]' : active.hasAttribute('data-erm-title') ? '[data-erm-title]' : active.hasAttribute('data-erm-capacity') ? '[data-erm-capacity]' : active.name === 'capacity' ? '[name="capacity"]' : active.type === 'submit' ? '[data-erm-create] [type="submit"]' : '';
      if (!own) return '';
      const lead = active.closest('[data-erm-lead]'), item = active.closest('[data-erm-room]');
      return lead ? '[data-erm-lead="'+Number(lead.dataset.ermLead)+'"] '+own : item ? '[data-erm-room="'+quote(item.dataset.ermRoom)+'"] '+own : own;
    }
    function render(focus=focusKey()) {
      const active = document.activeElement, range = host.contains(active) && active.matches?.('[data-erm-title]') ? [active.selectionStart, active.selectionEnd] : null;
      if (!requested) body.innerHTML = '<p class="edition-section-state">Répartissez les voyageurs confirmés dans les chambres.</p><button type="button" class="button compact soft" data-erm-action="show">'+icon('bed')+'<span>Afficher le rooming</span></button>';
      else if (!data && loading) body.innerHTML = '<p class="edition-section-state" role="status">Chargement du rooming…</p>';
      else if (!data && error) body.innerHTML = '<p class="edition-section-state">'+esc(error)+'</p><button type="button" class="button compact soft" data-erm-action="retry">Réessayer</button>';
      else if (data) body.innerHTML = view();
      const target = focus ? host.querySelector(focus) : null;
      target?.focus({preventScroll:true});
      // A redraw after a save keeps a room name's selection, e.g. the new room's name ready to be replaced.
      if (range && target?.matches('[data-erm-title]')) target.setSelectionRange(...range);
    }
    function accept(result) {
      data = normalize(result?.rooming || {});
      people = new Map((Array.isArray(result?.leads) ? result.leads : []).map(row => [Number(row.id), row]));
      // Forget the rooms that no longer exist, as the classic view does.
      const ids = new Set(data.rooms.map(item => item.id));
      let pruned = false;
      for (const key of [...expanded]) if (!ids.has(key)) { expanded.delete(key); pruned = true; }
      if (pruned) remember();
    }
    async function load({quiet=false}={}) {
      if (!available(record) || !requested) return;
      const run = ++generation;
      loading = true; if (!quiet) render();
      try { const result = await api().rooming(id()); if (destroyed || run !== generation) return; accept(result); error = ''; }
      catch (failure) { if (destroyed || run !== generation) return; error = failure.message || 'Rooming indisponible.'; if (data) say(error, 'error'); }
      finally { if (!destroyed && run === generation) { loading = false; if (dragLead || dragRoom || typing()) deferred = true; else render(); } }
    }
    function blocked() {
      const session = options.getSession?.();
      if (locked()) return 'Prenez la main sur la fiche pour modifier le rooming.';
      if (session?.dirty?.()) return 'Enregistrez ou annulez vos modifications de la fiche avant de modifier le rooming.';
      if (typeof options.guardedAction !== 'function') return 'Cette fiche ne peut pas être modifiée.';
      return '';
    }
    /** Shows the change at once, then saves the whole list; a change made during a save waits for the next one. */
    function commit(rooms, text, {focus='', redraw=true}={}) {
      const reason = blocked();
      if (reason) { say(reason, 'error'); render(); return false; }
      ++generation; loading = false;
      data = {...data, rooms:persistable(rooms)};
      message = text; say('Enregistrement…');
      if (redraw) render(focus || undefined);
      if (saving) queued = true; else void flush();
      return true;
    }
    async function flush() {
      saving = true; host.setAttribute('aria-busy', 'true'); options.onChange?.();
      let result = null, failed = null;
      try {
        do {
          queued = false;
          const rooms = persistable(data.rooms);
          result = await options.guardedAction(claims => api().saveRooming(id(), rooms, {claims}));
          if (destroyed) return;
          if (!result?.rooming) throw Object.assign(Error('Réponse du rooming incomplète.'), {saved:true, uncertain:true});
          if (Array.isArray(result?.leads)) people = new Map(result.leads.map(row => [Number(row.id), row]));
        } while (queued);
      } catch (failure) { failed = failure; }
      if (destroyed) return;
      saving = false; queued = false; host.removeAttribute('aria-busy');
      if (failed) {
        // The server keeps no version: read the saved rooming again rather than send the change twice.
        say((failed.message || 'Impossible d’enregistrer le rooming.')+' Le rooming affiché est celui enregistré.', 'error');
        await load({quiet:true});
      } else {
        accept(result);
        if (typing()) deferred = true; else render();
        say(message, 'success');
      }
      options.onChange?.();
    }

    function moveLead(lead, target, focus='') {
      lead = Number(lead);
      if (!data.confirmed.includes(lead)) { say('Seuls les voyageurs confirmés ont une chambre.', 'error'); return; }
      if ((roomOf(lead)?.id || '') === target) return;
      const rooms = data.rooms.map(item => ({...item, lead_ids:item.lead_ids.filter(other => other !== lead)}));
      const destination = target ? rooms.find(item => item.id === target) : null;
      if (target && !destination) return;
      if (destination) {
        if (destination.lead_ids.length >= destination.capacity) { say(destination.title+' est déjà complète.', 'error'); return; }
        destination.lead_ids = [...destination.lead_ids, lead];
        if (!expanded.has(target)) { expanded.add(target); remember(); }
      }
      commit(rooms, 'Rooming enregistré.', {focus});
    }
    function addRoom() {
      const capacity = integer(newCapacity);
      if (!(capacity > 0)) { say('Indiquez de 1 à '+MAX+' places.', 'error'); host.querySelector('[data-erm-create] [name="capacity"]')?.focus(); return; }
      const count = data.rooms.length, roomId = 'room_'+Date.now()+'_'+Math.random().toString(16).slice(2, 8);
      expanded.add(roomId); remember();
      if (commit([{id:roomId, title:'Chambre '+(count + 1), capacity:Math.min(capacity, MAX), color:PALETTE[count % PALETTE.length], lead_ids:[]}, ...data.rooms], 'Chambre ajoutée.', {focus:'[data-erm-room="'+roomId+'"] [data-erm-title]'}))
        host.querySelector('[data-erm-room="'+roomId+'"] [data-erm-title]')?.select?.();
    }
    async function deleteRoom(roomId) {
      const item = data.rooms.find(entry => entry.id === roomId);
      if (!item) return;
      if (item.lead_ids.length) {
        const ok = await window.CrmConfirm?.open({title:'Supprimer « '+item.title+' » ?', message:plural(item.lead_ids.length, 'voyageur repassera', 'voyageurs repasseront')+' dans « Sans chambre ».', confirmLabel:'Supprimer', danger:true});
        if (!ok || destroyed || !data) return;
      }
      const index = data.rooms.findIndex(entry => entry.id === roomId);
      if (index < 0) return;
      const rest = data.rooms.filter(entry => entry.id !== roomId), next = rest[index] || rest[index - 1];
      commit(rest, 'Chambre supprimée.', {focus:next ? '[data-erm-room="'+quote(next.id)+'"] [data-erm-action="toggle"]' : '[data-erm-create] [type="submit"]'});
    }
    function rename(input) {
      const item = roomById(input);
      if (!item) return;
      const title = input.value.trim();
      if (!title || title === item.title) { input.value = item.title; return; }
      commit(data.rooms.map(entry => entry.id === item.id ? {...entry, title} : entry), 'Nom de la chambre enregistré.', {redraw:false});
    }
    function resize(input) {
      const item = roomById(input);
      if (!item) return;
      const value = integer(input.value), occupied = item.lead_ids.length;
      if (!(value > 0)) { input.value = item.capacity; say('Indiquez de 1 à '+MAX+' places.', 'error'); return; }
      if (value < occupied) { input.value = item.capacity; say('Gardez au moins '+plural(occupied, 'place', 'places')+' : '+item.title+' compte '+plural(occupied, 'voyageur', 'voyageurs')+'.', 'error'); return; }
      const capacity = Math.min(value, MAX);
      input.value = capacity;
      if (capacity !== item.capacity) commit(data.rooms.map(entry => entry.id === item.id ? {...entry, capacity} : entry), 'Places enregistrées.', {redraw:false});
    }
    function shift(roomId, step) {
      const rooms = [...data.rooms], index = rooms.findIndex(item => item.id === roomId), target = index + step;
      if (index < 0 || target < 0 || target >= rooms.length) return;
      rooms.splice(target, 0, rooms.splice(index, 1)[0]);
      commit(rooms, 'Ordre des chambres enregistré.', {focus:'[data-erm-room="'+quote(roomId)+'"] [data-erm-handle]'});
    }
    function reorder(roomId, targetId, placement) {
      const rooms = [...data.rooms], index = rooms.findIndex(item => item.id === roomId);
      if (index < 0 || roomId === targetId) return;
      const [moved] = rooms.splice(index, 1), target = targetId ? rooms.findIndex(item => item.id === targetId) : -1;
      rooms.splice(target < 0 ? rooms.length : target + (placement === 'after' ? 1 : 0), 0, moved);
      if (rooms.every((item, position) => item.id === data.rooms[position].id)) return;
      commit(rooms, 'Ordre des chambres enregistré.');
    }
    function toggle(roomId) { if (expanded.has(roomId)) expanded.delete(roomId); else expanded.add(roomId); remember(); render(); }
    function toggleAll() {
      const all = data.rooms.every(item => expanded.has(item.id));
      for (const item of data.rooms) { if (all) expanded.delete(item.id); else expanded.add(item.id); }
      remember(); render();
    }
    function menu(trigger, lead) {
      const current = roomOf(lead)?.id || '';
      const items = [{action:'pool', label:'Sans chambre', icon:'inbox', current:!current, disabled:!current}, ...data.rooms.map(item => {
        const full = item.lead_ids.length >= item.capacity;
        return {action:'room:'+item.id, label:item.title+' · '+item.lead_ids.length+'/'+item.capacity+(full && item.id !== current ? ' · complète' : ''), icon:'bed', current:item.id === current, disabled:item.id === current || full};
      })];
      window.PrototypeRecords?.openMenu(trigger, items, choice => {
        if (destroyed || !data) return;
        moveLead(lead, choice === 'pool' ? '' : String(choice).slice(5), '[data-erm-lead="'+Number(lead)+'"] [data-erm-action="move"]');
      }, {label:'Déplacer '+nameOf(lead), heading:'Déplacer vers'});
    }

    host.addEventListener('click', event => {
      const target = event.target.closest('[data-erm-action]');
      if (!target || target.disabled || !host.contains(target)) return;
      const action = target.dataset.ermAction, roomId = target.closest('[data-erm-room]')?.dataset.ermRoom || '', lead = Number(target.closest('[data-erm-lead]')?.dataset.ermLead || 0);
      if (action === 'show') {
        requested = true;
        void load().then(() => { if (!destroyed && (!document.activeElement || document.activeElement === document.body)) body.querySelector('input,button')?.focus({preventScroll:true}); });
      }
      else if (action === 'retry') void load();
      else if (!data) return;
      else if (action === 'open') options.openLead?.(lead);
      else if (action === 'move') menu(target, lead);
      else if (action === 'toggle') toggle(roomId);
      else if (action === 'toggle-all') toggleAll();
      else if (action === 'delete') void deleteRoom(roomId);
    });
    host.addEventListener('submit', event => { if (event.target.matches('[data-erm-create]')) { event.preventDefault(); if (data) addRoom(); } });
    host.addEventListener('input', event => { if (event.target.name === 'capacity' && event.target.closest('[data-erm-create]')) newCapacity = event.target.value; });
    host.addEventListener('change', event => { if (data && event.target.matches('[data-erm-capacity]')) resize(event.target); });
    host.addEventListener('focusout', event => { if (data && event.target.matches?.('[data-erm-title]')) rename(event.target); });
    host.addEventListener('keydown', event => {
      const target = event.target;
      if (!data || !target.matches) return;
      if (target.matches('[data-erm-handle]') && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        shift(target.closest('[data-erm-room]').dataset.ermRoom, ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1);
      } else if (target.matches('[data-erm-title]') && event.key === 'Enter') { event.preventDefault(); rename(target); }
      else if (target.matches('[data-erm-title]') && event.key === 'Escape' && differs(target)) { event.preventDefault(); target.value = roomById(target).title; }
      else if (target.matches('[data-erm-capacity]') && event.key === 'Enter') { event.preventDefault(); resize(target); }
    });
    // Mouse drag and drop, as on the classic view: a traveller onto a room or « Sans chambre », a room by its handle.
    const mark = (node, name) => { host.querySelectorAll('.'+name).forEach(other => { if (other !== node) other.classList.remove(name); }); node.classList.add(name); };
    function clearDrag() {
      dragLead = 0; dragRoom = '';
      host.querySelectorAll('.is-dragging,.is-over,.is-room-over').forEach(node => node.classList.remove('is-dragging', 'is-over', 'is-room-over'));
      if (deferred) { deferred = false; render(); }
    }
    host.addEventListener('dragstart', event => {
      if (!data || locked()) return;
      const handle = event.target.closest?.('[data-erm-handle]'), card = handle ? null : event.target.closest?.('[data-erm-lead]');
      if (!handle && !card) return;
      if (handle) { dragRoom = handle.closest('[data-erm-room]').dataset.ermRoom; handle.closest('[data-erm-room]').classList.add('is-dragging'); }
      else { dragLead = Number(card.dataset.ermLead); card.classList.add('is-dragging'); }
      if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', handle ? 'room' : 'lead'); }
    });
    host.addEventListener('dragover', event => {
      if (dragLead) {
        const zone = event.target.closest?.('[data-erm-zone]');
        if (!zone) return;
        event.preventDefault(); mark(zone, 'is-over');
      } else if (dragRoom) {
        const item = event.target.closest?.('[data-erm-room]'), grid = event.target.closest?.('[data-erm-grid]');
        if (item ? item.dataset.ermRoom === dragRoom : !grid) return;
        event.preventDefault(); mark(item || grid, 'is-room-over');
      }
    });
    host.addEventListener('dragleave', event => {
      const zone = event.target.closest?.('.is-over,.is-room-over');
      if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove('is-over', 'is-room-over');
    });
    host.addEventListener('drop', event => {
      if (dragLead) {
        const zone = event.target.closest?.('[data-erm-zone]');
        if (!zone) return;
        event.preventDefault();
        const lead = dragLead; clearDrag(); moveLead(lead, zone.dataset.ermZone);
      } else if (dragRoom) {
        const item = event.target.closest?.('[data-erm-room]'), grid = event.target.closest?.('[data-erm-grid]');
        if (!item && !grid) return;
        event.preventDefault();
        const moved = dragRoom; clearDrag();
        if (!item) { reorder(moved, '', 'after'); return; }
        const box = item.getBoundingClientRect(), x = event.clientX - (box.left + box.width / 2), y = event.clientY - (box.top + box.height / 2);
        reorder(moved, item.dataset.ermRoom, (Math.abs(x) >= Math.abs(y) ? x : y) > 0 ? 'after' : 'before');
      }
    });
    host.addEventListener('dragend', clearDrag);
    render();
    return {
      sync(next) {
        const changed = stampOf(next) !== seen;
        seen = stampOf(next); record = next; host.hidden = !available(record);
        if (saving || queued || dragLead || dragRoom || typing()) return;
        if (requested && data && changed && !loading) void load({quiet:true}); else render();
      },
      refresh: () => requested && !saving && !queued ? load({quiet:true}) : Promise.resolve(),
      busy: () => saving || queued,
      hasDraft: drafted,
      destroy() { destroyed = true; ++generation; return true; },
    };
  }
  window.TriplanNextEditionRooming = {mount, normalize};
})();
