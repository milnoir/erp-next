// The comments module's requests go through the shared transport and keep their rules (#1187).
// Portable: the core and the comments module.
const fs = require('fs'), path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
const empty = answer(200, {success: true, data: {rows: [], count: 0, before: 0, has_more: false}});
const UNCERTAIN = 'Confirmation non reçue. Vérifiez l’enregistrement avec le même envoi, sans créer de doublon.';

let host, fetchMock, controllers;
beforeEach(() => {
  document.body.innerHTML = ''; host = document.createElement('div'); document.body.append(host); controllers = [];
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'page'};
  Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: jest.fn(() => '12345678-1234-1234-1234-123456789012')});
  window.TriplanRichEditor = {init: jest.fn(), getContent: surface => surface.innerHTML, setContent: (surface, value) => { surface.innerHTML = value; }, isUploading: () => false};
  fetchMock = jest.fn();
  window.fetch = fetchMock;
  window.eval(read('transport.js')); // the transport captures fetch when it loads
  window.eval(read('comments.js'));
});
afterEach(() => { controllers.forEach(controller => controller.destroy()); jest.useRealTimers(); delete window.TriplanRichEditor; delete window.CrmNextTransport; });
async function mount(kind = 'lead') {
  const controller = window.TriplanNextComments.mount(host, {id: 42}, {kind}); controllers.push(controller); await settle(); return controller;
}
const loadStatus = () => host.querySelector('.next-comments-content > p[role="status"]:not(.next-comment-status)').textContent;
const status = () => host.querySelector('.next-comment-status').textContent;
function type(html) { const surface = host.querySelector('[data-wys-editor]'); surface.innerHTML = html; surface.dispatchEvent(new Event('input')); }
const sent = () => fetchMock.mock.calls.map(call => Object.fromEntries(call[1].body));

test('a publication travels as before and a confirmed refusal frees the draft', async () => {
  fetchMock.mockResolvedValueOnce(empty).mockResolvedValueOnce(answer(409, {success: false, data: {message: 'Fiche verrouillée.'}}));
  const controller = await mount(); type('<p>Suivi</p>'); await controller.submit();
  expect(sent()[1]).toEqual({action: 'triplan_business_comments', nonce: 'page', lead_id: '42', operation: 'create', html: '<p>Suivi</p>', request_key: '12345678-1234-1234-1234-123456789012', reply_to: '0'});
  expect(controller.pending).toBeNull(); expect(status()).toBe('Fiche verrouillée.');
});

test('a publication without a usable answer stays pending with the same key', async () => {
  fetchMock.mockResolvedValueOnce(empty)
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ok: true, status: 200, json: async () => { throw new SyntaxError('HTML'); }})
    .mockResolvedValueOnce(answer(500, {success: false, data: {message: 'Erreur'}}))
    .mockResolvedValueOnce(answer(403, {}));
  const controller = await mount(); type('<p>Suivi</p>');
  for (let i = 0; i < 4; i++) { await controller.submit(); expect(controller.pending).toBeTruthy(); expect(status()).toBe(UNCERTAIN); }
  expect(new Set(sent().slice(1).map(body => body.request_key)).size).toBe(1);
});

test('a refused or lost list says why', async () => {
  fetchMock.mockResolvedValueOnce(answer(400, {success: false, data: {}})).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  const controller = await mount();
  expect(loadStatus()).toBe('Impossible de traiter le commentaire.'); expect(controller.loaded).toBeFalsy();
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Réessayer').click(); await settle();
  expect(loadStatus()).toBe('Connexion impossible. Réessayez.');
});

test('a list without an answer after 60 s is aborted', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementationOnce((_url, {signal}) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})))));
  const controller = window.TriplanNextComments.mount(host, {id: 42}, {kind: 'lead'}); controllers.push(controller); await settle();
  jest.advanceTimersByTime(59999); await settle(); expect(loadStatus()).toBe('');
  jest.advanceTimersByTime(1); await settle(); expect(loadStatus()).toBe('aborted');
});

test('without a session nothing is sent and the draft is freed', async () => {
  fetchMock.mockResolvedValueOnce(empty);
  const controller = await mount(); type('<p>Suivi</p>');
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php'};
  await controller.submit();
  expect(fetchMock).toHaveBeenCalledTimes(1); expect(controller.pending).toBeNull();
  expect(status()).toBe('Session indisponible. Rechargez la page pour vous reconnecter.');
});
