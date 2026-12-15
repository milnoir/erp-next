// The users module's requests go through the shared transport and keep their wording and flags (#1187).
// Portable: the core and the users module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const aborted = () => Object.assign(new Error('aborted'), {name: 'AbortError'});

let fetchMock, api;
beforeEach(() => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  window.eval(read('user-data.js'));
  api = window.TriplanNextUsers;
});
afterEach(() => { delete window.TriplanNextUsers; delete window.CrmNextTransport; });

test('fields travel as before: objects and null as JSON, undefined left out, the action and nonce of the page', async () => {
  fetchMock.mockResolvedValue(answer(200, {success: true, data: {ok: true}}));
  await api.request('save', {patch: {roles: ['editor']}, note: null, skipped: undefined, user_id: 7}, {write: true});
  await api.invite({email: 'a@example.test'});
  const [first, second] = fetchMock.mock.calls.map(call => Object.fromEntries(call[1].body));
  expect(first).toEqual({action: 'triplan_next_users', nonce: 'page', operation: 'save', patch: '{"roles":["editor"]}', note: 'null', user_id: '7'});
  expect(second).toEqual({action: 'crm_invite_user', nonce: 'page', operation: '', email: 'a@example.test'});
});

test('reads keep the users wording; an abort passes through', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: false, status: 502, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(403, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(422, {success: false, data: {message: 'Rôle inconnu'}}))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockRejectedValueOnce(aborted());
  const offline = await api.request('context').catch(error => error);
  expect(offline.message).toBe('Utilisateurs indisponibles.');
  expect([offline.uncertain, offline.saved]).toEqual([undefined, undefined]);
  await expect(api.request('context')).rejects.toThrow('Utilisateurs indisponibles.');
  await expect(api.request('context')).rejects.toMatchObject({message: 'Réponse indisponible.', status: 403});
  await expect(api.request('context')).rejects.toMatchObject({message: 'Rôle inconnu', status: 422});
  await expect(api.request('context')).rejects.toThrow('Réponse incomplète.');
  await expect(api.request('context')).rejects.toMatchObject({name: 'AbortError'});
});

test('a write whose result is unknown is uncertain and saved; a refusal under 500 is neither', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockRejectedValueOnce(aborted())
    .mockResolvedValueOnce(answer(500, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(409, {success: false, data: {message: 'Version dépassée'}}));
  const unknown = {message: 'Enregistrement non confirmé. Relisez la fiche avant de réessayer.', uncertain: true, saved: true};
  await expect(api.action('user', 7, 'suspend', {})).rejects.toMatchObject(unknown);
  await expect(api.action('user', 7, 'suspend', {})).rejects.toMatchObject(unknown);
  await expect(api.action('user', 7, 'suspend', {})).rejects.toMatchObject({message: 'Réponse indisponible.', status: 500, uncertain: true, saved: true});
  await expect(api.action('user', 7, 'suspend', {})).rejects.toMatchObject({message: 'Réponse incomplète.', uncertain: true, saved: true});
  const refused = await api.action('user', 7, 'suspend', {}).catch(error => error);
  expect(refused).toMatchObject({message: 'Version dépassée', status: 409, confirmed: true});
  expect(refused.uncertain).toBeUndefined();
  expect(refused.saved).toBeUndefined();
});

test('without a session nothing is sent', async () => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php'};
  await expect(api.request('context')).rejects.toThrow('Session indisponible. Reconnectez-vous.');
  window.TriplanNextConfig = {ajaxUrl: 'https://elsewhere.example/wp-admin/admin-ajax.php', nonce: 'page'};
  await expect(api.request('context')).rejects.toThrow('Session indisponible. Reconnectez-vous.');
  expect(fetchMock).not.toHaveBeenCalled();
});
