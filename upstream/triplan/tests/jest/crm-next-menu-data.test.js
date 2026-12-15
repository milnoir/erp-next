// The menus module's requests go through the shared transport and keep their wording and rules (#1187).
// Portable: the core and the menus module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const menu = {id: 'm1', name: 'Ventes', surfaces: {header: [], desktop: [], mobile: []}};

let fetchMock, api;
beforeEach(() => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  window.eval(read('menu-nav.js'));
  window.eval(read('menu-data.js'));
  api = window.TriplanNextMenus;
});
afterEach(() => { delete window.TriplanNextMenus; delete window.CrmNextTransport; });

test('fields travel as before', async () => {
  fetchMock.mockResolvedValue(answer(200, {success: true, data: {menus: [], revision: 3}}));
  await expect(api.list()).resolves.toEqual({menus: [], revision: 3});
  await api.save(menu, 3);
  await api.remove('m1', 4);
  expect(fetchMock.mock.calls.map(call => Object.fromEntries(call[1].body))).toEqual([
    {action: 'crm_menus_list', nonce: 'page', catalogue: '1'},
    {action: 'crm_menus_save', nonce: 'page', revision: '3', menu: JSON.stringify(menu)},
    {action: 'crm_menus_delete', nonce: 'page', id: 'm1', revision: '4'},
  ]);
});

test('a list keeps its wording and is never uncertain; an abort passes through', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: false, status: 502, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(403, {success: false, data: {}}))
    .mockRejectedValueOnce(Object.assign(new Error('aborted'), {name: 'AbortError'}));
  await expect(api.list()).rejects.toMatchObject({message: 'Menus indisponibles. Réessayez.', uncertain: false});
  await expect(api.list()).rejects.toMatchObject({message: 'Menus indisponibles. Réessayez.', uncertain: false});
  await expect(api.list()).rejects.toMatchObject({message: 'La demande a échoué.', status: 403});
  await expect(api.list({signal: new AbortController().signal})).rejects.toMatchObject({name: 'AbortError'});
});

test('a save or delete without a usable answer is uncertain; a refusal is not', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(500, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(409, {success: false, data: {message: 'Les menus ont été modifiés ailleurs.'}}))
    .mockResolvedValueOnce({ok: false, status: 400, json: async () => 0});
  const unknown = {message: 'Enregistrement non confirmé. Rechargez les menus avant de recommencer.', uncertain: true};
  await expect(api.save(menu, 3)).rejects.toMatchObject(unknown);
  await expect(api.remove('m1', 3)).rejects.toMatchObject(unknown);
  for (const [status, message] of [[500, 'La demande a échoué.'], [409, 'Les menus ont été modifiés ailleurs.'], [400, 'La demande a échoué.']]) {
    const refused = await api.save(menu, 3).catch(error => error);
    expect(refused).toMatchObject({message, status});
    expect(refused.uncertain).toBeUndefined();
  }
});

test('without a session nothing is sent and nothing is uncertain', async () => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php'};
  const missing = await api.save(menu, 3).catch(error => error);
  expect(missing.message).toBe('Session indisponible. Reconnectez-vous.');
  expect(missing.uncertain).toBeUndefined();
  window.TriplanNextConfig = {ajaxUrl: 'https://elsewhere.example/wp-admin/admin-ajax.php', nonce: 'page'};
  await expect(api.list()).rejects.toThrow('Session indisponible. Reconnectez-vous.');
  expect(fetchMock).not.toHaveBeenCalled();
});
