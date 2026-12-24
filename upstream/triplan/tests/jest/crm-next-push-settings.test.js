// « Notifications push » (#659): the classic /CRM/notification-settings page in CRM Next. The page reads through
// triplan_next_push_settings and saves through the classic actions, every request through CrmNextTransport.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const answer = (status, body) => ({ok: status < 400, status, json: async () => body, headers: {get: () => null}});
const TYPES = [['group_trip', 'Voyage de groupe'], ['activity', 'Activité Express'], ['product', 'Produit'], ['youvip', 'YouVIP'], ['team_building', 'Team Building']]
  .map(([key, label]) => ({key, label}));
const payload = (over = {}) => ({canEdit:true, types:TYPES, users:[
  {id:11, name:'Amina Berrada', email:'amina@example.test', roles:['Administrateur'], subscribed:['group_trip', 'activity'], devices:[
    {id:501, name:'Pixel 8', platform:'android', active:true, types:['group_trip'], updatedAt:'13/12/2026 18:42'},
    {id:502, name:'', platform:'ios', active:false, types:['activity'], updatedAt:'02/10/2026 09:15'}]},
  {id:12, name:'Nadia Ouazzani', email:'nadia@example.test', roles:['Commercial'], subscribed:[], devices:[]}], ...over});

describe('Push settings page', () => {
  let host, controller, fetchMock, notice, confirm, server;
  const q = selector => host.querySelector(selector), all = selector => [...host.querySelectorAll(selector)];
  const text = node => node.textContent.replace(/\s+/g, ' ').trim();
  const bodies = () => fetchMock.mock.calls.map(call => Object.fromEntries(new URLSearchParams(call[1].body)));
  const mount = async (options = {}) => { controller = window.TriplanNextPushSettings.mount(host, {notice, confirm, ...options}); await controller.ready; await flush(); };
  const box = (user, type) => q('[data-push-user="'+user+'"] [data-push-type="'+type+'"]');
  const toggle = async input => { input.click(); await flush(); };
  beforeEach(() => {
    document.body.innerHTML = '<main id="dashboards-page"></main>'; host = document.querySelector('#dashboards-page');
    window.TriplanNextConfig = {ajaxUrl:'/wp-admin/admin-ajax.php', nonce:'page'};
    server = {read:() => answer(200, {success:true, data:payload()})};
    fetchMock = jest.fn(async (_url, init) => {
      const action = new URLSearchParams(init.body).get('action');
      return (server[action] || server.read)(new URLSearchParams(init.body));
    });
    window.fetch = fetchMock;
    window.eval(read('transport.js')); // the transport captures fetch when it loads
    window.eval(read('push-settings-page.js'));
    notice = jest.fn(); confirm = jest.fn(async () => true);
  });
  afterEach(() => { controller?.destroy(); delete window.TriplanNextPushSettings; });

  test('reads the page through the transport and shows each user, their types and devices as the classic page', async () => {
    controller = window.TriplanNextPushSettings.mount(host, {notice, confirm});
    // While it loads the table keeps its columns and masks only its rows.
    expect(all('thead th').map(text)).toEqual(['Utilisateur', 'Rôle', 'Voyage de groupe', 'Activité Express', 'Produit', 'YouVIP', 'Team Building', 'Appareils', 'Actions']);
    expect(all('tbody tr.push-skeleton')).toHaveLength(3);
    await controller.ready; await flush();
    expect(bodies()).toEqual([{action:'triplan_next_push_settings', nonce:'page', operation:'read'}]);
    expect(all('tbody th').map(cell => [...cell.children].map(text))).toEqual([['Amina Berrada', 'amina@example.test'], ['Nadia Ouazzani', 'nadia@example.test']]);
    // The boxes show the union of the devices' subscriptions; the choice can be made before the person has a phone (#1638).
    expect(TYPES.map(type => box(11, type.key).checked)).toEqual([true, true, false, false, false]);
    expect(box(11, 'product').getAttribute('aria-label')).toBe('Produit · Amina Berrada');
    expect(TYPES.some(type => box(12, type.key).disabled)).toBe(false);
    expect(q('[data-push-save="12"]').disabled).toBe(false);
    expect(text(q('[data-push-user="12"] .push-devices-cell'))).toBe('Aucun appareil enregistré');
    expect(all('[data-push-user="11"] [data-push-device]').map(item => [text(item.querySelector('.push-platform')), ...[...item.querySelector('.push-device-name').children].map(text)]))
      .toEqual([['Android', 'Pixel 8', '13/12/2026 18:42'], ['iOS · inactif', 'Appareil sans nom', '02/10/2026 09:15']]);
    expect(q('[data-push-test="502"]').getAttribute('aria-label')).toBe('Envoyer une notification test à Appareil sans nom');
    expect(q('.push-readonly')).toBeNull();
    // The FCM tokens never reach the page.
    expect(host.innerHTML).not.toMatch(/fcm|token/i);
  });

  test('saves the chosen types for every device of the user, as subscribed_types[] of the classic action', async () => {
    server.triplan_set_user_subscriptions = values => answer(200, {success:true, data:{subscribed_types:values.getAll('subscribed_types[0]').concat(values.getAll('subscribed_types[1]'), values.getAll('subscribed_types[2]')), updated_rows:2}});
    await mount();
    await toggle(box(11, 'youvip'));
    expect(q('[data-push-save="11"]').classList.contains('primary')).toBe(true);
    await toggle(box(11, 'youvip'));
    expect(q('[data-push-save="11"]').classList.contains('primary')).toBe(false);
    await toggle(box(11, 'activity')); await toggle(box(11, 'youvip'));
    q('[data-push-save="11"]').focus(); q('[data-push-save="11"]').click(); await flush();
    expect(bodies()[1]).toEqual({action:'triplan_set_user_subscriptions', nonce:'page', user_id:'11', 'subscribed_types[0]':'group_trip', 'subscribed_types[1]':'youvip'});
    expect(notice).toHaveBeenCalledWith('Préférences de Amina Berrada enregistrées.');
    expect(TYPES.map(type => box(11, type.key).checked)).toEqual([true, false, false, true, false]);
    expect(q('[data-push-save="11"]').classList.contains('primary')).toBe(false);
    expect(document.activeElement).toBe(q('[data-push-save="11"]'));
    expect(controller.dirty()).toBe(false);
    // No type left: nothing is sent for subscribed_types, as the classic page with no box ticked.
    await toggle(box(11, 'group_trip')); await toggle(box(11, 'youvip'));
    q('[data-push-save="11"]').click(); await flush();
    expect(bodies()[2]).toEqual({action:'triplan_set_user_subscriptions', nonce:'page', user_id:'11'});
  });

  test('a refused or unconfirmed save keeps the choice and says so', async () => {
    server.triplan_set_user_subscriptions = () => answer(403, {success:false, data:{message:'Accès refusé'}});
    await mount();
    await toggle(box(11, 'product'));
    q('[data-push-save="11"]').click(); await flush();
    expect(notice).toHaveBeenLastCalledWith('Accès refusé');
    expect(box(11, 'product').checked).toBe(true);
    expect(controller.dirty()).toBe(true);
    server.triplan_set_user_subscriptions = () => answer(500, {success:false, data:{}});
    q('[data-push-save="11"]').click(); await flush();
    expect(notice).toHaveBeenLastCalledWith('Enregistrement non confirmé pour Amina Berrada. Actualisez la page avant de réessayer.');
    expect(q('[data-push-save="11"]').classList.contains('primary')).toBe(true);
    expect(q('[data-push-save="11"]').getAttribute('aria-disabled')).toBeNull();
  });

  test('removes a device by its id after confirmation; the focus moves to the next device', async () => {
    server.triplan_remove_device = () => answer(200, {success:true, data:{deleted:1}});
    await mount();
    confirm.mockResolvedValueOnce(false);
    q('[data-push-remove="501"]').click(); await flush();
    expect(confirm).toHaveBeenCalledWith({title:'Supprimer cet appareil ?', message:'Pixel 8 · Amina Berrada. Il ne recevra plus les notifications push.', confirmLabel:'Supprimer', danger:true});
    expect(bodies()).toHaveLength(1);
    q('[data-push-remove="501"]').focus(); q('[data-push-remove="501"]').click(); await flush();
    expect(bodies()[1]).toEqual({action:'triplan_remove_device', nonce:'page', device_id:'501'});
    expect(all('[data-push-user="11"] [data-push-device]').map(node => node.dataset.pushDevice)).toEqual(['502']);
    // Without a pending choice the boxes follow the remaining device.
    expect(TYPES.map(type => box(11, type.key).checked)).toEqual([false, true, false, false, false]);
    expect(document.activeElement).toBe(q('[data-push-test="502"]'));
    expect(notice).toHaveBeenCalledWith('Appareil supprimé.');
    // The last device gone, the choice stays.
    q('[data-push-remove="502"]').click(); await flush();
    expect(text(q('[data-push-user="11"] .push-devices-cell'))).toBe('Aucun appareil enregistré');
    expect(TYPES.map(type => box(11, type.key).checked)).toEqual([false, true, false, false, false]);
  });

  test('a phone with the staff app gets a test push by its owner and id, and is not removed here', async () => {
    server.read = () => answer(200, {success:true, data:payload({users:[{id:11, name:'Amina Berrada', email:'', roles:['Administrateur'], subscribed:['group_trip'],
      devices:[{id:'0123456789abcdef', app:true, name:'Téléphone Android', platform:'android', active:true, types:['group_trip'], updatedAt:'24/12/2026 10:00'}]}]})});
    server.triplan_send_test_push = () => answer(200, {success:true, data:{sent:true}});
    await mount();
    expect(all('[data-push-remove]')).toHaveLength(0);
    q('[data-push-test="0123456789abcdef"]').click(); await flush();
    expect(bodies()[1]).toEqual({action:'triplan_send_test_push', nonce:'page', user_id:'11', phone:'0123456789abcdef'});
    expect(notice).toHaveBeenCalledWith('Notification test envoyée.');
  });

  test('an unconfirmed removal reads the list again', async () => {
    server.triplan_remove_device = () => { throw new TypeError('Failed to fetch'); };
    await mount();
    q('[data-push-remove="501"]').click(); await flush();
    expect(notice).toHaveBeenCalledWith('Suppression non confirmée. La liste est relue.');
    expect(bodies().map(body => body.action)).toEqual(['triplan_next_push_settings', 'triplan_remove_device', 'triplan_next_push_settings']);
  });

  test('sends a test push to one device by its id; the row stays usable meanwhile', async () => {
    let release;
    server.triplan_send_test_push = () => new Promise(resolve => { release = () => resolve(answer(200, {success:true, data:{sent:true}})); });
    await mount();
    q('[data-push-test="502"]').focus(); q('[data-push-test="502"]').click(); await flush();
    expect(bodies()[1]).toEqual({action:'triplan_send_test_push', nonce:'page', device_id:'502'});
    // While it is sent the row's actions wait, without losing the focus.
    expect(q('[data-push-test="502"]').getAttribute('aria-busy')).toBe('true');
    expect(q('[data-push-save="11"]').getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(q('[data-push-test="502"]'));
    q('[data-push-remove="501"]').click(); await flush();
    expect(confirm).not.toHaveBeenCalled();
    release(); await flush();
    expect(notice).toHaveBeenCalledWith('Notification test envoyée.');
    expect(q('[data-push-test="502"]').getAttribute('aria-busy')).toBeNull();
    server.triplan_send_test_push = () => answer(404, {success:false, data:{message:'Appareil introuvable.'}});
    q('[data-push-test="501"]').click(); await flush();
    expect(notice).toHaveBeenLastCalledWith('Appareil introuvable.');
    server.triplan_send_test_push = () => answer(502, {success:false});
    q('[data-push-test="501"]').click(); await flush();
    expect(notice).toHaveBeenLastCalledWith('Envoi non confirmé : vérifiez l’appareil avant de renvoyer.');
  });

  test('opens read-only without the administrator role, as the classic actions refuse it', async () => {
    server.read = () => answer(200, {success:true, data:payload({canEdit:false})});
    await mount();
    expect(text(q('.push-readonly'))).toBe('Lecture seule : seuls les administrateurs modifient les notifications push.');
    expect(all('[data-push-save], [data-push-test], [data-push-remove]')).toHaveLength(0);
    expect(TYPES.every(type => box(11, type.key).disabled)).toBe(true);
  });

  test('a failed read offers to try again', async () => {
    server.read = () => answer(403, {success:false, data:{message:'Accès aux notifications push refusé.'}});
    await mount();
    expect([...q('.push-error').children].map(text)).toEqual(['', 'Notifications push indisponibles', 'Accès aux notifications push refusé.', 'Réessayer']);
    server.read = () => answer(200, {success:true, data:payload({users:[]})});
    q('[data-push-retry]').click(); await flush();
    expect(text(q('.push-table-note'))).toBe('Aucun utilisateur CRM trouvé.');
    expect(q('.push-table-note').colSpan).toBe(9);
  });
});
