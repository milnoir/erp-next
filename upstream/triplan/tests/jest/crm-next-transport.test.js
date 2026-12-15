// Shared transport options (#1187): a caller's wording, a timeout, a required object and confirmed refusals.
// Portable: loads only core files.
const fs = require('fs'), path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/transport.js'), 'utf8');
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});

let fetchMock;
beforeEach(() => {
  window.CrmNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(source); // the transport captures fetch when it loads
});
afterEach(() => { delete window.CrmNextTransport; jest.useRealTimers(); });
const read = (...args) => window.CrmNextTransport.read(...args);

test('without options the wording and flags stay the transport defaults', async () => {
  fetchMock.mockResolvedValueOnce(answer(403, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(500, {success: false, data: {}}))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: false, status: 502, json: async () => { throw new SyntaxError('HTML'); }});
  await expect(read('a')).rejects.toMatchObject({message: 'Accès refusé ou session expirée. Rechargez la page.', status: 403, confirmed: true});
  await expect(read('a')).rejects.toMatchObject({message: 'Impossible de charger les données. Réessayez.', status: 500, confirmed: false});
  await expect(read('a')).rejects.toThrow('Connexion impossible. Réessayez.');
  await expect(read('a')).rejects.toThrow('Réponse invalide ou session expirée. Rechargez la page.');
});

test('messages replace each default, and a server message still wins', async () => {
  const messages = {offline: 'Hors ligne', invalid: 'Illisible', denied: 'Refusé', failed: 'Échoué', uncertain: 'Inconnu', incomplete: 'Incomplet', session: 'Pas de session', origin: 'Ailleurs'};
  fetchMock.mockResolvedValueOnce(answer(401, {success: false}))
    .mockResolvedValueOnce(answer(422, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(422, {success: false, data: {message: 'Titre requis'}}))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}));
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toThrow('Refusé');
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toThrow('Échoué');
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toThrow('Titre requis');
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toThrow('Hors ligne');
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toThrow('Illisible');
  await expect(read('a', {}, undefined, 'POST', {messages, write: true})).rejects.toMatchObject({message: 'Inconnu', uncertain: true});
  await expect(read('a', {}, undefined, 'POST', {messages, object: true})).rejects.toThrow('Incomplet');
  window.CrmNextConfig.ajaxUrl = 'https://elsewhere.example/wp-admin/admin-ajax.php';
  await expect(read('a', {}, undefined, 'POST', {messages})).rejects.toMatchObject({message: 'Ailleurs', confirmed: true});
  window.CrmNextConfig = {};
  await expect(read('a', {}, undefined, 'POST', {messages, write: true})).rejects.toMatchObject({message: 'Pas de session', confirmed: true});
  expect(fetchMock).toHaveBeenCalledTimes(7);
});

test('object requires an object: null data fails, and an uncertain write says so', async () => {
  fetchMock.mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(200, {success: true, data: 'texte'}))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(200, {success: true, data: []}));
  await expect(read('a', {}, undefined, 'POST', {object: true})).rejects.toThrow('Réponse du serveur incomplète.');
  await expect(read('a', {}, undefined, 'POST', {object: true})).rejects.toThrow('Réponse du serveur incomplète.');
  await expect(read('a', {}, undefined, 'POST', {object: true, write: true})).rejects.toMatchObject({uncertain: true});
  await expect(read('a')).resolves.toEqual({});
  await expect(read('a', {}, undefined, 'POST', {object: true})).resolves.toEqual([]);
});

test('timeout aborts a read, makes a write uncertain, and the caller signal still aborts', async () => {
  jest.useFakeTimers();
  const hang = (_url, {signal}) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'}))));
  fetchMock.mockImplementation(hang);
  const reading = read('a', {}, undefined, 'POST', {timeout: 1000});
  const writing = read('a', {}, undefined, 'POST', {timeout: 1000, write: true});
  const caller = new AbortController();
  const cancelled = read('a', {}, caller.signal, 'POST', {timeout: 60000});
  jest.advanceTimersByTime(999);
  caller.abort();
  await expect(cancelled).rejects.toMatchObject({name: 'AbortError'});
  jest.advanceTimersByTime(1);
  await expect(reading).rejects.toMatchObject({name: 'AbortError'});
  await expect(writing).rejects.toMatchObject({uncertain: true});
  expect(jest.getTimerCount()).toBe(0);
});

test('the same answer object can be read twice (revisions tag)', async () => {
  const data = {rows: []};
  fetchMock.mockResolvedValue(answer(200, {success: true, data}));
  await read('a');
  await expect(read('a')).resolves.toBe(data);
});

test('a URLSearchParams is posted as a copy, repeated keys kept, with the action and nonce set on it (#1187)', async () => {
  fetchMock.mockResolvedValueOnce(answer(200, {success: true, data: {ok: true}}));
  const params = new URLSearchParams('action=spoofed&nonce=other&destinations[]=1&destinations[]=2');
  await expect(read('table_rows', params, undefined, 'POST', {nonce: 'table'})).resolves.toEqual({ok: true});
  const body = fetchMock.mock.calls[0][1].body;
  expect(body).not.toBe(params); expect(body).toBeInstanceOf(URLSearchParams);
  expect([body.get('action'), body.get('nonce'), body.getAll('destinations[]')]).toEqual(['table_rows', 'table', ['1', '2']]);
  expect(params.get('action')).toBe('spoofed');
});

test('a FormData is posted as it is, files included, with the action and nonce set on it', async () => {
  fetchMock.mockResolvedValueOnce(answer(200, {success: true, data: {ok: true}}));
  const form = new FormData(), file = new File(['image'], 'photo.png', {type: 'image/png'});
  form.append('image', file, 'photo.png'); form.append('action', 'spoofed'); form.append('nonce', 'other');
  await expect(read('upload', form, undefined, 'POST', {nonce: 'module'})).resolves.toEqual({ok: true});
  const body = fetchMock.mock.calls[0][1].body;
  expect(body).toBe(form);
  expect([body.get('action'), body.get('nonce'), body.get('image').name]).toEqual(['upload', 'module', 'photo.png']);
  expect(body.getAll('action')).toHaveLength(1);
});
