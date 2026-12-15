// The personal pages' requests go through the shared transport and keep their wording and rules (#1187).
// Portable: the core and the personal-pages module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const LOST = 'Réponse indisponible. Vérifiez l’état de votre compte avant de réessayer.';

let fetchMock, request;
beforeEach(() => {
  window.TriplanNextConfig = {user: {id: 17}, ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page', route: {query: {}}};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  window.eval(read('user-phone.js'));
  window.eval(read('personal-pages.js'));
  request = window.TriplanNextPersonalPage.request;
});
afterEach(() => { delete window.CrmNextTransport; });
const sent = () => fetchMock.mock.calls.map(call => Object.fromEntries(call[1].body));

test('fields travel as before, for the personal service and the profile actions', async () => {
  fetchMock.mockResolvedValue(answer(200, {success: true, data: {ok: true}}));
  await expect(request('preferences', {theme: 'dark'})).resolves.toEqual({ok: true});
  await request('crm_profile_password', {password: 'x'});
  const form = new FormData(); form.append('avatar', new Blob(['x']), 'avatar.jpg');
  await request('avatar', form);
  expect(sent().slice(0, 2)).toEqual([
    {action: 'triplan_next_personal', nonce: 'page', operation: 'preferences', theme: 'dark'},
    {action: 'crm_profile_password', nonce: 'page', password: 'x'},
  ]);
  const body = fetchMock.mock.calls[2][1].body;
  expect([body.get('action'), body.get('nonce'), body.get('operation'), body.get('avatar') instanceof Blob]).toEqual(['triplan_next_personal', 'page', 'avatar', true]);
});

test('a request left without a usable answer is uncertain; an abort passes through', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockRejectedValueOnce(Object.assign(new Error('aborted'), {name: 'AbortError'}));
  await expect(request('profile')).rejects.toMatchObject({message: LOST, uncertain: true});
  await expect(request('preferences', {theme: 'dark'})).rejects.toMatchObject({message: LOST, uncertain: true});
  await expect(request('profile', {}, new AbortController().signal)).rejects.toMatchObject({name: 'AbortError'});
});

test('a request cancelled while its answer is read is an abort', async () => {
  const controller = new AbortController();
  fetchMock.mockResolvedValueOnce({ok: true, status: 200, json: async () => { controller.abort(); throw Object.assign(new Error('aborted'), {name: 'AbortError'}); }});
  await expect(request('profile', {}, controller.signal)).rejects.toMatchObject({name: 'AbortError'});
});

test('a refusal carries the server data; it is uncertain when the server says so or fails', async () => {
  fetchMock.mockResolvedValueOnce(answer(409, {success: false, data: {message: 'Code déjà envoyé.', pending: {expires: 60}}}))
    .mockResolvedValueOnce(answer(403, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(500, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(400, {success: false, data: {message: 'Inconnu.', uncertain: true}}));
  await expect(request('phone_code', {phone: '+212600000000'})).rejects.toMatchObject({message: 'Code déjà envoyé.', status: 409, pending: {expires: 60}, uncertain: false});
  await expect(request('profile')).rejects.toMatchObject({message: 'Service indisponible.', status: 403, uncertain: false});
  await expect(request('profile')).rejects.toMatchObject({message: 'Service indisponible.', status: 500, uncertain: true});
  await expect(request('profile')).rejects.toMatchObject({message: 'Inconnu.', status: 400, uncertain: true});
});

test('without a session nothing is sent and nothing is uncertain', async () => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php'};
  const missing = await request('profile').catch(error => error);
  expect(missing.message).toBe('Session indisponible. Reconnectez-vous.'); expect(missing.uncertain).toBeUndefined();
  window.TriplanNextConfig = {ajaxUrl: 'https://elsewhere.example/wp-admin/admin-ajax.php', nonce: 'page'};
  await expect(request('profile')).rejects.toThrow('Session indisponible. Reconnectez-vous.');
  expect(fetchMock).not.toHaveBeenCalled();
});
