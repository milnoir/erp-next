/* « Notifications push » (#659): the classic /CRM/notification-settings page. One row per CRM user (administrators,
   commercials, organisers): the lead types they receive on their phones, their registered devices, a test push per
   device and its removal. As on the classic page, a user's boxes show the union of their devices' subscriptions and
   « Enregistrer » writes the chosen types to every device of that user. The staff app (#1638) keeps the choice per person,
   so it can be made before they have a phone; its phones are cut off in the user's record, not removed here.
   Reads go through triplan_next_push_settings; saves through the classic triplan_set_user_subscriptions,
   triplan_remove_device and triplan_send_test_push (device by id: the FCM tokens stay on the server), so only
   administrators save, as on the classic page. Every request goes through CrmNextTransport. */
(() => {
  'use strict';
  const ACTION = 'triplan_next_push_settings';
  // Shown while the page loads, so the table keeps its columns; the server's list replaces it.
  const DEFAULT_TYPES = [['group_trip', 'Voyage de groupe'], ['activity', 'Activité Express'], ['product', 'Produit'], ['youvip', 'YouVIP'], ['team_building', 'Team Building']]
    .map(([key, label]) => ({key, label}));
  const PLATFORMS = {android:['Android', 'fa-brands fa-android'], ios:['iOS', 'fa-brands fa-apple']};
  const READ_MESSAGES = {failed:'Notifications push indisponibles. Réessayez.', offline:'Connexion impossible. Réessayez.', incomplete:'Réponse du serveur incomplète.'};
  const WRITE_MESSAGES = {failed:'Action impossible. Réessayez.', incomplete:'Réponse du serveur incomplète.', uncertain:'Résultat inconnu.'};
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const icon = classes => '<i class="'+classes+'" aria-hidden="true"></i>';

  // The classic actions read subscribed_types as a PHP array: indexed keys give the same array as subscribed_types[].
  function fieldsOf(fields) {
    const result = {};
    Object.entries(fields).forEach(([key, value]) => {
      if (Array.isArray(value)) value.forEach((item, index) => { result[key+'['+index+']'] = item; });
      else result[key] = value;
    });
    return result;
  }

  function call(action, fields = {}, signal, write = false) {
    const transport = window.CrmNextTransport;
    if (!transport) return Promise.reject(new Error(READ_MESSAGES.failed));
    return transport.read(action, fieldsOf(fields), signal, 'POST', {write, object:true, messages:write ? WRITE_MESSAGES : READ_MESSAGES});
  }

  function mount(host, options = {}) {
    const request = options.request || call;
    const notice = options.notice || (() => {});
    const confirm = options.confirm || (spec => window.CrmConfirm?.open(spec) ?? Promise.resolve(false));
    const events = new AbortController(), on = (type, handler) => host.addEventListener(type, handler, {signal:events.signal});
    const drafts = new Map(), busy = new Map();
    let data = null, failure = '', reading = null, dead = false;
    const q = selector => host.querySelector(selector);
    const user = id => data?.users?.find(item => item.id === id);
    const types = () => (data?.types?.length ? data.types : DEFAULT_TYPES);
    const chosen = item => drafts.get(item.id) || new Set(item.subscribed || []);
    const same = (set, list) => set.size === list.length && list.every(key => set.has(key));
    const deviceName = device => device.name || 'Appareil sans nom';

    function platform(device) {
      const [label, classes] = PLATFORMS[device.platform] || [String(device.platform || '?').toUpperCase(), 'fa-solid fa-mobile-screen'];
      return '<span class="push-platform'+(device.active ? '' : ' is-inactive')+'">'+icon(classes)+esc(label)+(device.active ? '' : ' · inactif')+'</span>';
    }

    function devices(item) {
      if (!item.devices?.length) return '<span class="push-muted">Aucun appareil enregistré</span>';
      // A busy row keeps its buttons focusable (aria-disabled): the focus stays where the user acted.
      const locked = busy.has(item.id) ? ' aria-disabled="true"' : '';
      return '<ul class="push-devices">'+item.devices.map(device => {
        const name = deviceName(device), testing = busy.get(item.id) === 'test:'+device.id, removing = busy.get(item.id) === 'remove:'+device.id;
        // The app would register a removed phone again at its next start.
        const removal = device.app ? '' : '<button type="button" class="icon-button push-danger" data-push-remove="'+device.id+'" data-push-key="remove:'+device.id+'" aria-label="Supprimer l’appareil '+esc(name)+'" title="Supprimer cet appareil"'+locked+(removing ? ' aria-busy="true"' : '')+'>'+icon('fa-solid fa-'+(removing ? 'spinner fa-spin' : 'trash'))+'</button>';
        const actions = data.canEdit ? '<span class="push-device-actions">'
          +'<button type="button" class="icon-button" data-push-test="'+device.id+'" data-push-key="test:'+device.id+'" aria-label="Envoyer une notification test à '+esc(name)+'" title="Envoyer une notification test"'+locked+(testing ? ' aria-busy="true"' : '')+'>'+icon('fa-solid fa-'+(testing ? 'spinner fa-spin' : 'paper-plane'))+'</button>'
          +removal+'</span>' : '';
        return '<li data-push-device="'+device.id+'">'+platform(device)+'<span class="push-device-name"><span>'+esc(name)+'</span>'
          +(device.updatedAt ? '<small>'+esc(device.updatedAt)+'</small>' : '')+'</span>'+actions+'</li>';
      }).join('')+'</ul>';
    }

    function row(item) {
      const set = chosen(item), locked = !data.canEdit || busy.has(item.id), saving = busy.get(item.id) === 'save';
      const dirty = drafts.has(item.id);
      return '<tr data-push-user="'+item.id+'"><th scope="row" tabindex="-1"><strong>'+esc(item.name)+'</strong>'+(item.email ? '<span class="push-muted">'+esc(item.email)+'</span>' : '')+'</th>'
        +'<td data-label="Rôle">'+esc((item.roles || []).join(', ') || '—')+'</td>'
        +types().map(type => '<td class="push-type"><label class="push-check"><input type="checkbox" data-push-type="'+esc(type.key)+'" data-push-key="type:'+item.id+':'+esc(type.key)+'"'
          +' aria-label="'+esc(type.label+' · '+item.name)+'"'+(set.has(type.key) ? ' checked' : '')+(locked ? ' disabled' : '')+'><span class="push-check-label" aria-hidden="true">'+esc(type.label)+'</span></label></td>').join('')
        +'<td class="push-devices-cell" data-label="Appareils">'+devices(item)+'</td>'
        +'<td class="push-action">'+(data.canEdit ? '<button type="button" class="button compact'+(dirty ? ' primary' : '')+'" data-push-save="'+item.id+'" data-push-key="save:'+item.id+'"'
          +(busy.has(item.id) ? ' aria-disabled="true"' : '')+(saving ? ' aria-busy="true"' : '')+'>'
          +icon('fa-solid fa-'+(saving ? 'spinner fa-spin' : 'floppy-disk'))+(saving ? 'Enregistrement…' : 'Enregistrer')+'</button>' : '')+'</td></tr>';
    }

    function table(body) {
      const columns = types();
      return '<div class="push-table-wrap"><table class="push-table" aria-labelledby="push-title"><thead><tr><th scope="col">Utilisateur</th><th scope="col">Rôle</th>'
        +columns.map(type => '<th scope="col" class="push-type">'+esc(type.label)+'</th>').join('')
        +'<th scope="col">Appareils</th><th scope="col" class="push-action"><span class="visually-hidden">Actions</span></th></tr></thead><tbody>'+body(columns)+'</tbody></table></div>';
    }

    function skeleton(columns) {
      const bar = width => '<span class="skeleton-bar" style="width:'+width+'"></span>';
      return [0, 1, 2].map(() => '<tr class="push-skeleton" aria-hidden="true"><th>'+bar('70%')+'</th><td>'+bar('60%')+'</td>'
        +columns.map(() => '<td class="push-type">'+bar('18px')+'</td>').join('')+'<td>'+bar('80%')+'</td><td class="push-action">'+bar('96px')+'</td></tr>').join('');
    }

    function render() {
      const head = '<header class="push-head"><h1 id="push-title">Notifications push</h1>'
        +'<p>Les nouveaux leads reçus sur l’application mobile, par utilisateur et type de lead. L’enregistrement s’applique à tous les appareils de l’utilisateur.</p>'
        +(data && !data.canEdit ? '<p class="push-readonly" role="note">'+icon('fa-solid fa-lock')+'Lecture seule : seuls les administrateurs modifient les notifications push.</p>' : '')+'</header>';
      if (!data && failure) {
        host.innerHTML = '<div class="push-page">'+head+'<div class="card empty-state push-error">'+icon('fa-solid fa-triangle-exclamation')+'<strong>Notifications push indisponibles</strong><p>'+esc(failure)+'</p>'
          +'<button type="button" class="button" data-push-retry>Réessayer</button></div></div>';
        return;
      }
      const body = !data ? skeleton : () => (data.users?.length ? data.users.map(row).join('')
        : '<tr><td class="push-table-note" colspan="'+(types().length + 4)+'">Aucun utilisateur CRM trouvé.</td></tr>');
      host.innerHTML = '<div class="push-page"'+(data ? '' : ' aria-busy="true"')+'>'+head+'<section class="card push-block" aria-labelledby="push-title">'+table(body)
        +(data ? '' : '<p class="visually-hidden" role="status">Chargement des notifications push…</p>')+'</section></div>';
    }

    // One user's row again, keeping the focused control (by its data-push-key) when it still exists.
    function refresh(id) {
      const current = q('[data-push-user="'+id+'"]'), item = user(id);
      if (!current || !item) return;
      const key = current.contains(document.activeElement) ? document.activeElement.dataset.pushKey : '';
      const scroll = q('.push-table-wrap')?.scrollLeft || 0;
      current.outerHTML = row(item);
      const wrap = q('.push-table-wrap'); if (wrap) wrap.scrollLeft = scroll;
      if (key) (q('[data-push-key="'+key+'"]:not(:disabled)') || q('[data-push-user="'+id+'"] th'))?.focus?.();
    }

    async function load(quiet = false) {
      reading?.abort(); reading = new AbortController();
      const signal = reading.signal;
      if (!quiet) { failure = ''; if (!data) render(); }
      try {
        const next = await request(ACTION, {operation:'read'}, signal);
        if (dead || signal.aborted) return;
        data = {canEdit:!!next.canEdit, types:Array.isArray(next.types) ? next.types : [], users:Array.isArray(next.users) ? next.users : []};
        [...drafts.keys()].forEach(id => { if (!user(id)) drafts.delete(id); });
      } catch (error) {
        if (error.name === 'AbortError' || dead) return;
        if (data && quiet) { notice(error.message); return; }
        data = null; failure = error.message;
      }
      const focused = host.contains(document.activeElement) ? document.activeElement.dataset.pushKey : '';
      render();
      if (focused) q('[data-push-key="'+focused+'"]:not(:disabled)')?.focus();
    }

    function toggle(input) {
      const id = Number(input.closest('[data-push-user]')?.dataset.pushUser), item = user(id);
      if (!item || !data.canEdit) return;
      const set = new Set(chosen(item));
      if (input.checked) set.add(input.dataset.pushType); else set.delete(input.dataset.pushType);
      if (same(set, item.subscribed || [])) drafts.delete(id); else drafts.set(id, set);
      q('[data-push-save="'+id+'"]')?.classList.toggle('primary', drafts.has(id));
    }

    async function run(id, kind, work) {
      if (busy.has(id)) return;
      busy.set(id, kind); refresh(id);
      try { await work(); }
      finally { busy.delete(id); if (!dead) refresh(id); }
    }

    function save(id) {
      const item = user(id);
      if (!item || !data.canEdit) return;
      const wanted = types().map(type => type.key).filter(key => chosen(item).has(key));
      return run(id, 'save', async () => {
        try {
          const result = await request('triplan_set_user_subscriptions', {user_id:id, subscribed_types:wanted}, undefined, true);
          if (dead) return;
          const saved = Array.isArray(result.subscribed_types) ? result.subscribed_types : wanted;
          item.subscribed = types().map(type => type.key).filter(key => saved.includes(key));
          item.devices.forEach(device => { device.types = item.subscribed.slice(); });
          if (same(chosen(item), item.subscribed)) drafts.delete(id);
          notice('Préférences de '+item.name+' enregistrées.');
        } catch (error) {
          if (dead) return;
          notice(error.uncertain ? 'Enregistrement non confirmé pour '+item.name+'. Actualisez la page avant de réessayer.' : error.message);
        }
      });
    }

    async function remove(id, deviceId) {
      const item = user(id), device = item?.devices?.find(entry => entry.id === deviceId);
      if (!device || !data.canEdit || busy.has(id)) return;
      const accepted = await confirm({title:'Supprimer cet appareil ?', message:deviceName(device)+' · '+item.name+'. Il ne recevra plus les notifications push.', confirmLabel:'Supprimer', danger:true});
      if (!accepted || dead) return;
      let uncertain = false;
      await run(id, 'remove:'+deviceId, async () => {
        try {
          await request('triplan_remove_device', {device_id:deviceId}, undefined, true);
          if (dead) return;
          item.devices = item.devices.filter(entry => entry.id !== deviceId);
          // Without a pending choice, the boxes follow the devices that remain, as the classic page does on its next load.
          if (!drafts.has(id) && item.devices.length) item.subscribed = types().map(type => type.key).filter(key => item.devices.some(entry => (entry.types || []).includes(key)));
          notice('Appareil supprimé.');
        } catch (error) {
          if (dead) return;
          uncertain = !!error.uncertain;
          notice(uncertain ? 'Suppression non confirmée. La liste est relue.' : error.message);
        }
      });
      if (dead) return;
      // The removed device's button is gone: the row's next control takes the focus.
      const current = q('[data-push-user="'+id+'"]');
      if (current && document.activeElement === current.querySelector('th')) (current.querySelector('[data-push-test]') || current.querySelector('[data-push-save]:not(:disabled)'))?.focus();
      if (uncertain) void load(true);
    }

    function test(id, deviceId) {
      const item = user(id), device = item?.devices?.find(entry => String(entry.id) === deviceId);
      if (!device || !data.canEdit) return;
      return run(id, 'test:'+deviceId, async () => {
        try {
          await request('triplan_send_test_push', device.app ? {user_id:id, phone:deviceId} : {device_id:deviceId}, undefined, true);
          if (!dead) notice('Notification test envoyée.');
        } catch (error) {
          if (!dead) notice(error.uncertain ? 'Envoi non confirmé : vérifiez l’appareil avant de renvoyer.' : error.message);
        }
      });
    }

    on('change', event => { const input = event.target.closest?.('[data-push-type]'); if (input) toggle(input); });
    on('click', event => {
      const target = event.target.closest?.('button');
      if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      if (target.matches('[data-push-retry]')) { void load(); return; }
      const id = Number(target.closest('[data-push-user]')?.dataset.pushUser);
      if (target.matches('[data-push-save]')) void save(Number(target.dataset.pushSave));
      else if (target.matches('[data-push-remove]')) void remove(id, Number(target.dataset.pushRemove));
      else if (target.matches('[data-push-test]')) void test(id, target.dataset.pushTest);
    });

    const ready = load();
    return {
      ready,
      reload: (quiet = true) => load(quiet),
      dirty: () => drafts.size > 0,
      destroy() { dead = true; reading?.abort(); events.abort(); },
    };
  }

  window.TriplanNextPushSettings = {mount};
})();
