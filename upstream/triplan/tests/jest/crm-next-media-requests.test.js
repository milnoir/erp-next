// The media module's requests go through the shared transport and keep their wording and rules (#1187).
// Portable: the core and the media module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const tick = async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); };
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const listed = answer(200, {success: true, data: {items: [], folders: [], foldersVersion: 'v1', folderTotals: {all: 0, unfiled: 0}, page: 1, pages: 1, total: 0, canUpload: true, canOrganize: false}});

beforeAll(() => {
  window.matchMedia = jest.fn(() => ({matches: false, addEventListener: jest.fn()}));
  window.eval(read('vendor/segments.js'));
  window.eval(read('vendor/motion.js'));
});
let fetchMock, library;
beforeEach(() => {
  document.body.replaceChildren();
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: jest.fn(() => 'upload-key')});
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  window.eval(read('media-library.js'));
});
afterEach(() => { jest.useRealTimers(); library?.element?.remove(); delete window.CrmNextTransport; });
const open = async () => { library = window.CrmMediaLibrary.open({scope: 'destination', recordId: 42, confirm: jest.fn(async () => true)}); await tick(); };
const status = () => library.element.querySelector('.crm-media-status').textContent;

test('the list is posted as multipart with the media fields', async () => {
  fetchMock.mockResolvedValueOnce(listed);
  await open();
  const [url, init] = fetchMock.mock.calls[0];
  expect(new URL(url, location.href).href).toBe('http://localhost/wp-admin/admin-ajax.php');
  expect(init.body).toBeInstanceOf(FormData);
  expect(Object.fromEntries(init.body)).toEqual(expect.objectContaining({action: 'triplan_next_media', nonce: 'page', operation: 'list', scope: 'destination', record_id: '42', page: '1'}));
});

test('a list keeps its wording when it gets no usable answer or a refusal', async () => {
  for (const [reply, message] of [
    [() => Promise.reject(new TypeError('Failed to fetch')), 'Connexion interrompue. Réessayez.'],
    [async () => ({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }}), 'Réponse non confirmée. Vérifiez la médiathèque avant de réessayer.'],
    [async () => answer(403, {success: false, data: {}}), 'Opération impossible. Réessayez.'],
    [async () => answer(400, {success: false, data: {message: 'Dossier introuvable.'}}), 'Dossier introuvable.'],
  ]) {
    fetchMock.mockImplementationOnce(reply);
    await open();
    expect(status()).toBe(message);
    library.element.remove();
  }
});

test('a list without an answer after 60 s says the connection was interrupted', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementationOnce((_url, {signal}) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})))));
  await open();
  jest.advanceTimersByTime(59999); await tick(); expect(status()).not.toBe('Connexion interrompue. Réessayez.');
  jest.advanceTimersByTime(1); await tick(); expect(status()).toBe('Connexion interrompue. Réessayez.');
});

test('an upload carries its file as multipart; without an answer its result is unconfirmed', async () => {
  fetchMock.mockResolvedValueOnce(listed).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await open();
  const image = new File(['image'], 'sample.png', {type: 'image/png'}), input = library.element.querySelector('[type=file]');
  Object.defineProperty(input, 'files', {value: [image]}); input.dispatchEvent(new Event('change')); await tick();
  const body = fetchMock.mock.calls[1][1].body;
  expect(body.get('operation')).toBe('upload'); expect(body.get('action')).toBe('triplan_next_media'); expect(body.get('nonce')).toBe('page');
  expect(body.get('image')).toBeInstanceOf(File); expect(body.get('image').name).toBe('sample.png'); expect(body.get('request_id')).toBe('upload-key');
  expect(status()).toBe('Résultat non confirmé. Vérifiez la médiathèque avant de réessayer.');
});
