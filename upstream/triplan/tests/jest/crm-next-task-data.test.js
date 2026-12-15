// The tasks module's requests go through the shared transport and keep their wording and rules (#1187).
// Portable: the core and the tasks module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const UNCERTAIN = 'Confirmation non reçue. Réessayez la même action pour vérifier l’enregistrement sans doublon.';
const UNAVAILABLE = 'Tâches indisponibles. Réessayez.';
const write = () => api.mutate({id: 7, version: 2}, {operation: 'transition', payload: {status: 'blocked'}, key: 'k'});
const sent = () => fetchMock.mock.calls.map(call => Object.fromEntries(call[1].body));

let fetchMock, api;
beforeEach(() => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  delete window.TriplanNextTasks;
  window.eval(read('task-data.js'));
  api = window.TriplanNextTasks;
});
afterEach(() => { delete window.TriplanNextTasks; delete window.CrmNextTransport; });

test('fields travel as before; empty extras stay out', async () => {
  fetchMock.mockResolvedValue(answer(200, {success: true, data: {rows: [], more: false}}));
  await api.lookup('lead', 'Atlas', 2);
  await api.call('settings', {capacity_creators: []}, {id: '', version: null, request_key: 'k'}, {write: true});
  expect(sent()).toEqual([
    {action: 'triplan_assignments', nonce: 'page', operation: 'lookup', payload: JSON.stringify({type: 'lead', search: 'Atlas', page: 2})},
    {action: 'triplan_assignments', nonce: 'page', operation: 'settings', payload: JSON.stringify({capacity_creators: []}), request_key: 'k'},
  ]);
});

test('a read keeps its wording; an abort passes through', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(500, {success: false, data: {message: 'Erreur'}}))
    .mockRejectedValueOnce(Object.assign(new Error('aborted'), {name: 'AbortError'}));
  for (let i = 0; i < 4; i++) await expect(api.get(7)).rejects.toMatchObject({message: UNAVAILABLE, retry: true});
  await expect(api.get(7, {signal: new AbortController().signal})).rejects.toMatchObject({name: 'AbortError'});
});

test('a write without a usable answer is unconfirmed and can be retried', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(200, {success: true, data: 'ok'}))
    .mockResolvedValueOnce(answer(500, {success: false, data: {message: 'Erreur'}}))
    .mockResolvedValueOnce(answer(403, {}));
  for (let i = 0; i < 5; i++) await expect(write()).rejects.toMatchObject({message: UNCERTAIN, confirmed: false, retry: true});
  expect(sent().every(body => body.request_key === 'k' && body.id === '7' && body.version === '2')).toBe(true);
});

test('a refusal under 500 is confirmed, with the server message or « Action refusée. »', async () => {
  fetchMock.mockResolvedValueOnce(answer(409, {success: false, data: {message: 'La tâche a changé.'}}))
    .mockResolvedValueOnce(answer(403, {success: false, data: {}}));
  await expect(write()).rejects.toMatchObject({message: 'La tâche a changé.', status: 409, confirmed: true, retry: false});
  await expect(write()).rejects.toMatchObject({message: 'Action refusée.', status: 403, confirmed: true, retry: false});
});

test('without a session nothing is sent and the write is confirmed', async () => {
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php'};
  await expect(write()).rejects.toMatchObject({message: 'Session indisponible. Reconnectez-vous.', confirmed: true});
  window.TriplanNextConfig = {ajaxUrl: 'https://elsewhere.example/wp-admin/admin-ajax.php', nonce: 'page'};
  await expect(write()).rejects.toMatchObject({message: 'Session indisponible. Reconnectez-vous.', confirmed: true});
  expect(fetchMock).not.toHaveBeenCalled();
});
