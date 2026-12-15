const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/live-rich-editor.js'), 'utf8');
// The shared transport (#1187) captures fetch when it loads: it is evaluated after the stub.
const transport = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/transport.js'), 'utf8');
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
const response = data => ({ok: true, status: 200, json: async () => ({success: true, data})});
let media, select, closed, busy;
beforeEach(() => {
  document.body.innerHTML = '';
  window.TriplanNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', richNonce: 'private-rich-nonce', assetBase: 'https://staging.triplan.ma/plugin/assets/crm-next/'};
  HTMLDialogElement.prototype.showModal = function () { this.open = true; }; HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.fetch = jest.fn(async () => response([])); select = jest.fn(); closed = jest.fn(); busy = jest.fn();
  window.eval(transport); window.eval(source);
});
afterEach(() => media?.remove());
function open() { media = window.TriplanRichMedia.open({context: {scope: 'contact-comment', record_id: 8}, onSelect: select, onClose: closed, onBusy: busy}); }

test('shared editor uses promoted TinyMCE assets and real private media scope', async () => {
  open(); await settle();
  expect(window.triplanRichEditorConfig.tinyBase).toBe('https://staging.triplan.ma/plugin/assets/crm-next/assets/tinymce');
  const query = window.fetch.mock.calls[0][1].body;
  expect(query.get('action')).toBe('query-attachments'); expect(query.get('query[crmRichScope]')).toBe('contact-comment'); expect(query.get('query[crmRichRecord]')).toBe('8'); expect(query.get('query[crmRichNonce]')).toBe('private-rich-nonce');
});

test('library selection inserts a server image and rejects executable URL choices', async () => {
  window.fetch.mockResolvedValueOnce(response([{id: 1, type: 'image', title: 'Photo', url: 'https://staging.triplan.ma/wp-admin/admin-post.php?action=triplan_rich_image&image_id=1', width: 600, height: 400}, {id: 2, type: 'image', url: 'javascript:alert(1)'}]));
  open(); await settle(); expect(document.querySelectorAll('.next-media-choice')).toHaveLength(1); document.querySelector('.next-media-choice').click();
  expect(select).toHaveBeenCalledWith(expect.objectContaining({id: 1, width: 600})); expect(closed).toHaveBeenCalled();
});

test('uploads go to the existing protected endpoint and keep modal locked until confirmation', async () => {
  let resolveUpload; open(); await settle(); window.fetch.mockImplementationOnce(() => new Promise(resolve => { resolveUpload = resolve; }));
  const input = document.querySelector('input[type=file]'), file = new File(['picture'], 'photo.png', {type: 'image/png'}); Object.defineProperty(input, 'files', {configurable: true, value: [file]});
  input.dispatchEvent(new Event('change')); await settle(); expect(busy).toHaveBeenLastCalledWith(true);
  document.querySelector('dialog').dispatchEvent(new Event('cancel', {cancelable: true})); expect(document.querySelector('dialog')).not.toBeNull();
  const body = window.fetch.mock.calls[1][1].body; expect(body.get('action')).toBe('triplan_rich_image'); expect(body.get('scope')).toBe('contact-comment'); expect(body.get('record_id')).toBe('8'); expect(body.get('nonce')).toBe('private-rich-nonce'); expect(body.get('image').name).toBe('photo.png');
  resolveUpload(response({id: 3, url: '/wp-admin/admin-post.php?action=triplan_rich_image&image_id=3', width: 400, height: 300})); await settle(); expect(select).toHaveBeenCalled(); expect(document.querySelector('dialog')).toBeNull(); expect(busy).toHaveBeenLastCalledWith(false);
});

test('unsupported uploads and unsaved parents fail before mutation', async () => {
  expect(() => window.TriplanRichMedia.open({context: {scope: 'contact-comment', record_id: 0}})).toThrow(/Enregistrez/);
  open(); await settle(); const input = document.querySelector('input[type=file]'); Object.defineProperty(input, 'files', {configurable: true, value: [new File(['script'], 'bad.svg', {type: 'image/svg+xml'})]}); input.dispatchEvent(new Event('change')); await settle();
  expect(window.fetch).toHaveBeenCalledTimes(1); expect(document.body.textContent).toContain('10 Mo maximum');
});


test('public website editors use the reusable library while comments stay private',()=>{
  const handle={remove:jest.fn()};window.CrmMediaLibrary={open:jest.fn(()=>handle),pick:jest.fn()};
  const ctx={scope:'destination',record_id:42};media=window.TriplanRichMedia.open({context:ctx,onSelect:select,onClose:closed});
  expect(media).toBe(handle);expect(window.fetch).not.toHaveBeenCalled();
  const options=window.CrmMediaLibrary.open.mock.calls[0][0];expect(options.context).toEqual(ctx);expect(options.multiple).toBe(false);
  options.onSelect([{id:3,url:'/public.jpg'}]);expect(select).toHaveBeenCalledWith({id:3,url:'/public.jpg'});
  expect(window.TriplanRichMedia.publicScope({scope:'edition-comment'})).toBe(false);
  const file=new File(['image'],'photo.jpg',{type:'image/jpeg'});window.TriplanRichMedia.pickUpload(ctx,file);
  expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith({context:ctx,initialFile:file,multiple:false});
  delete window.CrmMediaLibrary;
});

test('a picker read without an answer says so plainly (#1187)', async () => {
  window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')); open(); await settle();
  expect(document.querySelector('dialog').textContent).toContain('Connexion impossible. Réessayez.');
});

test('an upload without an answer is unconfirmed, a refused one keeps the server message (#1187)', async () => {
  open(); await settle(); const input = document.querySelector('input[type=file]');
  const choose = () => { Object.defineProperty(input, 'files', {configurable: true, value: [new File(['picture'], 'photo.png', {type: 'image/png'})]}); input.dispatchEvent(new Event('change')); };
  window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')); choose(); await settle();
  expect(document.querySelector('dialog').textContent).toContain('Ajout non confirmé. Vérifiez la médiathèque avant de réessayer.');
  window.fetch.mockResolvedValueOnce({ok: false, status: 403, json: async () => ({success: false, data: {message: 'Accès refusé.'}})}); choose(); await settle();
  expect(document.querySelector('dialog').textContent).toContain('Accès refusé.'); expect(select).not.toHaveBeenCalled();
});
