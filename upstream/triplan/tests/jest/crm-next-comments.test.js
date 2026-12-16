const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', name), 'utf8');
const source = read('comments.js');
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
let host, request, controllers;
const row = (id, values = {}) => ({id, author: 'Équipe', html: '<p>Message ' + id + '</p>', created_label: '17/11/2026', root_id: id, ...values});
beforeEach(() => {
  document.body.innerHTML = ''; host = document.createElement('div'); document.body.append(host); controllers = [];
  window.CrmNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'real-nonce'};
  Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: jest.fn(() => '12345678-1234-1234-1234-123456789012')});
  window.CrmNextRichEditor = {init: jest.fn(), getContent: surface => surface.innerHTML, setContent: (surface, value) => { surface.innerHTML = value; }, isUploading: () => false};
  request = jest.fn(async operation => operation === 'list' ? {rows: [row(1)], count: 1, before: 1, has_more: false} : {comment: row(2), count: 2});
  // The transport captures fetch when it loads: it forwards to the stub a test installs (#1187).
  {const own=window.fetch;window.fetch=(...args)=>window.fetch(...args);window.eval(read('transport.js'));window.fetch=own;}
  window.eval(source);
});
afterEach(() => { controllers.forEach(controller => controller.destroy()); delete window.CrmNextRichEditor; });
function mount(options = {}, record = {id: 42}) { const controller = window.CrmNextComments.mount(host, record, {request, ...options}); controllers.push(controller); return controller; }
function type(html) { const surface = host.querySelector('[data-wys-editor]'); surface.innerHTML = html; surface.dispatchEvent(new Event('input')); }

test('comments save independently and preserve a rich draft across detach/resume', async () => {
  const controller = mount(); await settle(); type('<p><strong>Suivi</strong> demain</p>');
  expect(controller.hasDraft()).toBe(true); expect(controller.detach()).toBe(true); expect(host.children).toHaveLength(0);
  controller.resume(); expect(host.querySelector('[data-wys-editor]').innerHTML).toContain('<strong>Suivi</strong>');
  await controller.submit(); expect(request).toHaveBeenLastCalledWith('create', {html: '<p><strong>Suivi</strong> demain</p>', request_key: expect.any(String), reply_to: 0});
  expect(controller.hasDraft()).toBe(false); expect(controller.count).toBe(2);
});

test('uncertain comment retries keep the exact content, reply target and request key', async () => {
  const controller = mount(); await settle(); host.querySelector('[aria-label="Répondre à Équipe"]').click(); type('<p>Réponse</p>');
  request.mockRejectedValueOnce(new TypeError('Network failed')); await controller.submit();
  expect(controller.pending).toBeTruthy(); expect(host.querySelector('[data-wys-editor]').contentEditable).toBe('false');
  controller.detach(); controller.resume(); await controller.submit();
  const creates = request.mock.calls.filter(call => call[0] === 'create'); expect(creates[0][1]).toEqual(creates[1][1]); expect(creates[1][1].reply_to).toBe(1);
  expect(controller.hasDraft()).toBe(false);
});

test('confirmed validation failure unlocks editing and retains text', async () => {
  const controller = mount(); await settle(); type('<p>À corriger</p>'); request.mockRejectedValueOnce(Object.assign(new Error('Refusé'), {confirmed: true}));
  await controller.submit(); expect(controller.pending).toBeNull(); expect(controller.hasDraft()).toBe(true); expect(host.querySelector('[data-wys-editor]').contentEditable).toBe('true'); expect(host.textContent).toContain('Refusé');
});

test('one-level threads retain deleted roots, hide body/files, and respect moderation flags', async () => {
  request.mockResolvedValueOnce({rows: [row(5, {root_id: 1, can_delete: false})], context_rows: [row(1, {deleted: true, html: '<p>Private removed body</p>', files: [{url: '/secret', name: 'secret'}], can_restore: true})], count: 2, has_more: false, before: 5});
  mount({confirm: jest.fn(async () => true)}); await settle();
  expect(host.querySelectorAll('.next-comment-thread')).toHaveLength(1); expect(host.querySelector('.next-comment-replies [data-comment-id="5"]')).not.toBeNull();
  expect(host.textContent).not.toContain('Private removed body'); expect(host.querySelectorAll('a')).toHaveLength(0); expect(host.querySelector('[aria-label="Supprimer le commentaire"]')).toBeNull();
  host.querySelector('[aria-label="Restaurer le commentaire"]').click(); await settle(); expect(request).toHaveBeenLastCalledWith('restore', {comment_id: 1});
});

test('older pagination includes known IDs and merging context never duplicates a row', async () => {
  request.mockResolvedValueOnce({rows: [row(31)], count: 31, before: 31, has_more: true});
  const controller = mount(); await settle(); request.mockResolvedValueOnce({rows: [row(1)], context_rows: [row(31, {html: '<p>Updated</p>'})], count: 31, before: 1, has_more: false});
  await controller.load(true); expect(request).toHaveBeenLastCalledWith('list', {known_ids: '[31]', before: 31}); expect(host.querySelectorAll('[data-comment-id="31"]')).toHaveLength(1); expect(host.textContent).toContain('Updated');
});

test('record permission failure disables composer, and uploads block submit/detach/close', async () => {
  request.mockRejectedValueOnce(Object.assign(new Error('Accès refusé'), {status: 403})); const controller = mount(); await settle(); type('<p>Draft</p>'); await controller.submit(); expect(request).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-wys-editor]').contentEditable).toBe('false');
  window.CrmNextRichEditor.isUploading = () => true; expect(controller.busy()).toBe(true); expect(controller.detach()).toBe(false); expect(controller.destroy()).toBe(false);
  window.CrmNextRichEditor.isUploading = () => false;
});

test('production transport uses exact lead/contact endpoint and configured nonce', async () => {
  window.fetch = jest.fn(async () => ({ok: true, status: 200, json: async () => ({success: true, data: {rows: [], count: 0, before: 0, has_more: false}})}));
  const controller = window.CrmNextComments.mount(host, {id: 8}, {kind: 'contact'}); controllers.push(controller); await settle();
  const body = window.fetch.mock.calls[0][1].body; expect(body.get('action')).toBe('triplan_contact_comments'); expect(body.get('object_id')).toBe('8'); expect(body.get('nonce')).toBe('real-nonce'); expect(body.has('_crm_presence')).toBe(false);
});

test('a room thread of a room map uses its own endpoint and private rich scope (#1164)', async () => {
  window.fetch = jest.fn(async () => ({ok: true, status: 200, json: async () => ({success: true, data: {rows: [], count: 0, before: 0, has_more: false}})}));
  const controller = window.CrmNextComments.mount(host, {id: 502}, {kind: 'room'}); controllers.push(controller); await settle();
  const body = window.fetch.mock.calls[0][1].body; expect(body.get('action')).toBe('triplan_room_comments'); expect(body.get('object_id')).toBe('502');
  expect(host.querySelector('[data-wys-field]').dataset.richScope).toBe('room-comment'); expect(host.querySelector('[data-wys-field]').dataset.richRecordId).toBe('502');
  expect(() => window.CrmNextComments.mount(document.createElement('div'), {id: 1}, {kind: 'chambre'})).toThrow('Fiche de commentaire invalide.');
});

test('a provider thread uses the classic prestataire endpoint: id, and the comment body as text (#645)', async () => {
  window.fetch = jest.fn(async (_url, options) => ({ok: true, status: 200, json: async () => ({success: true, data: options.body.get('operation') === 'create' ? {comment: row(2), count: 1} : {rows: [], count: 0, before: 0, has_more: false}})}));
  const controller = window.CrmNextComments.mount(host, {id: 8101}, {kind: 'provider'}); controllers.push(controller); await settle();
  const list = window.fetch.mock.calls[0][1].body; expect(list.get('action')).toBe('triplan_prestataire_comments'); expect(list.get('id')).toBe('8101'); expect(list.has('object_id')).toBe(false);
  expect(host.querySelector('[data-wys-field]').dataset.richScope).toBe('prestataire'); expect(controller.loaded).toBe(true);
  type('<p>Tarif confirmé</p>'); await controller.submit();
  const create = window.fetch.mock.calls.at(-1)[1].body; expect(create.get('operation')).toBe('create'); expect(create.get('text')).toBe('<p>Tarif confirmé</p>'); expect(create.has('html')).toBe(false);
  expect(controller.count).toBe(1);
});

test('the visible add action opens and focuses the shared composer before the thread',async()=>{
  const controller=mount();await settle();const details=host.querySelector('details'),add=host.querySelector('.next-comment-add');
  expect(details.open).toBe(false);expect(add.hidden).toBe(false);expect(add.textContent).toBe('Ajouter');
  expect(add.parentElement).toBe(details.querySelector('summary'));expect(host.children).toHaveLength(1);
  expect(host.querySelector('[data-comment-composer]').hidden).toBe(true);
  add.click();const surface=host.querySelector('[data-wys-editor]'),composer=host.querySelector('[data-comment-composer]');
  expect(details.open).toBe(true);expect(composer.hidden).toBe(false);expect(composer.dataset.commentEditing).toBe('true');expect(document.activeElement).toBe(surface);expect(add.hidden).toBe(false);
  expect(composer.compareDocumentPosition(host.querySelector('.next-comment-list'))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const cancel=[...host.querySelectorAll('.next-comment-compose-actions button')].find(button=>button.textContent==='Annuler');
  cancel.click();expect(composer.hidden).toBe(true);expect(details.open).toBe(true);expect(add.hidden).toBe(false);expect(add.textContent).toBe('Ajouter');expect(document.activeElement).toBe(add);
  add.click();expect(composer.hidden).toBe(false);expect(document.activeElement).toBe(surface);
  type('<p>Brouillon à conserver</p>');cancel.click();
  expect(controller.hasDraft()).toBe(true);expect(composer.dataset.commentEditing).toBe('false');expect(composer.hidden).toBe(true);expect(add.textContent).toBe('Reprendre');
  controller.detach();controller.resume();expect(host.querySelector('.next-comment-add').textContent).toBe('Reprendre');
  expect(host.querySelector('[data-comment-composer]').hidden).toBe(true);host.querySelector('.next-comment-add').click();
  expect(host.querySelector('[data-comment-composer]').hidden).toBe(false);expect(host.querySelector('[data-wys-editor]').innerHTML).toBe('<p>Brouillon à conserver</p>');
  expect(request.mock.calls.every(call=>call[0]==='list')).toBe(true);
});

test('the sticky header add action does not collapse native details or invoke adjacent fullscreen controls',async()=>{
  const controller=mount();await settle();const details=host.querySelector('details'),summary=details.querySelector('summary'),add=host.querySelector('.next-comment-add');
  const expand=document.createElement('button');expand.type='button';expand.className='workspace-block-expand';expand.setAttribute('aria-label','Agrandir le bloc Commentaires');expand.onclick=jest.fn();summary.append(expand);
  const collapse=jest.fn();summary.addEventListener('click',collapse);
  const event=new MouseEvent('click',{bubbles:true,cancelable:true});add.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);expect(collapse).not.toHaveBeenCalled();expect(expand.onclick).not.toHaveBeenCalled();expect(details.open).toBe(true);
  type('<p>Brouillon en plein écran</p>');host.scrollTop=220;add.click();
  expect(controller.capture().html).toBe('<p>Brouillon en plein écran</p>');expect(details.open).toBe(true);expect(summary.contains(add)).toBe(true);expect(summary.contains(expand)).toBe(true);expect(document.activeElement).toBe(host.querySelector('[data-wys-editor]'));
});

test('the persistent header action reopens the same reply draft without resetting its content or target',async()=>{
  const controller=mount();await settle();
  host.querySelector('[data-comment-action="reply"]').click();type('<p><strong>Réponse à conserver</strong></p>');
  const surface=host.querySelector('[data-wys-editor]'),add=host.querySelector('.next-comment-add'),details=host.querySelector('details');
  expect(add.hidden).toBe(false);expect(add.disabled).toBe(false);expect(controller.capture().reply.id).toBe(1);
  details.open=false;details.dispatchEvent(new Event('toggle'));add.click();
  expect(details.open).toBe(true);expect(add.hidden).toBe(false);expect(host.querySelector('[data-wys-editor]')).toBe(surface);expect(document.activeElement).toBe(surface);
  expect(surface.innerHTML).toBe('<p><strong>Réponse à conserver</strong></p>');expect(controller.capture().reply.id).toBe(1);
  await controller.submit();expect(request).toHaveBeenLastCalledWith('create',expect.objectContaining({html:'<p><strong>Réponse à conserver</strong></p>',reply_to:1}));
  expect(add.hidden).toBe(false);expect(add.disabled).toBe(false);expect(add.textContent).toBe('Ajouter');
});

test('adding or replying reveals the containing shared block before opening the native disclosure',async()=>{
  const controller=mount();await settle();const details=host.querySelector('details'),events=[];
  const parent=document.createElement('section');host.before(parent);parent.append(host);
  parent.addEventListener('workspace-block-reveal',event=>{events.push({target:event.target,open:details.open});details.open=true;});
  host.querySelector('.next-comment-add').click();expect(events).toEqual([{target:host,open:false}]);
  expect(details.open).toBe(true);expect(document.activeElement).toBe(host.querySelector('[data-wys-editor]'));
  details.open=false;host.querySelector('[data-comment-action="reply"]').click();expect(events).toHaveLength(2);expect(events[1].open).toBe(false);
  expect(controller.capture().reply.id).toBe(1);expect(host.querySelectorAll('details')).toHaveLength(1);
});

test('the visible header action stays disabled during publishing and uncertain recovery, then unlocks after confirmation',async()=>{
  const controller=mount();await settle();host.querySelector('.next-comment-add').click();type('<p>Envoi unique</p>');
  let reject;request.mockReturnValueOnce(new Promise((resolve,fail)=>{reject=fail;}));const submission=controller.submit();
  const add=host.querySelector('.next-comment-add');expect(add.hidden).toBe(false);expect(add.disabled).toBe(true);
  add.click();expect(request.mock.calls.filter(call=>call[0]==='create')).toHaveLength(1);
  reject(new TypeError('Réponse perdue'));await submission;expect(add.hidden).toBe(false);expect(add.disabled).toBe(true);
  const pending=controller.capture().pending;await controller.submit();
  expect(request).toHaveBeenLastCalledWith('create',{html:pending.html,request_key:pending.key,reply_to:0});expect(add.hidden).toBe(false);expect(add.disabled).toBe(false);
});

test('quiet refresh keeps unchanged rows, focused controls, scroll and a rich draft',async()=>{
  const controller=mount();await settle();type('<p><span data-mention-id="9">Agent</span> <strong>demain</strong></p>');
  const surface=host.querySelector('[data-wys-editor]'),list=host.querySelector('.next-comment-list'),article=list.firstChild,reply=list.querySelector('[data-comment-action="reply"]');
  list.scrollTop=83;reply.focus();await controller.refresh();
  expect(list.firstChild).toBe(article);expect(document.activeElement).toBe(reply);expect(list.scrollTop).toBe(83);
  expect(host.querySelector('[data-wys-editor]')).toBe(surface);expect(controller.capture().html).toContain('data-mention-id="9"');expect(controller.hasDraft()).toBe(true);
  request.mockRejectedValueOnce(new Error('Connexion momentanément indisponible'));await controller.refresh();
  expect(list.firstChild).toBe(article);expect(document.activeElement).toBe(reply);expect(host.textContent).toContain('Connexion momentanément indisponible');
});

test('new thread rows update the count without rebuilding or clearing the active composer',async()=>{
  const controller=mount();await settle();host.querySelector('.next-comment-add').click();type('<p>Réponse en cours</p>');
  const surface=host.querySelector('[data-wys-editor]'),list=host.querySelector('.next-comment-list');list.scrollTop=31;
  request.mockResolvedValueOnce({rows:[row(2)],context_rows:[row(1,{html:'<p>Actualisé</p>'})],count:2,before:1,has_more:false});
  await controller.refresh();expect(controller.count).toBe(2);expect(host.querySelectorAll('[data-comment-id]')).toHaveLength(2);
  expect(host.querySelector('[data-wys-editor]')).toBe(surface);expect(document.activeElement).toBe(surface);expect(surface.innerHTML).toBe('<p>Réponse en cours</p>');expect(list.scrollTop).toBe(31);
});

test('a changed thread keeps keyboard focus on the same private attachment',async()=>{
  const files=[{name:'Programme.pdf',url:'/wp-admin/admin-post.php?action=private-file&id=1'}];
  request.mockResolvedValueOnce({rows:[row(1,{files})],count:1,before:1,has_more:false});
  const controller=mount();await settle();const link=host.querySelector('.next-comment-files a');link.focus();
  request.mockResolvedValueOnce({rows:[row(2)],context_rows:[row(1,{files})],count:2,before:1,has_more:false});
  await controller.refresh();expect(document.activeElement.textContent).toBe('Programme.pdf');expect(document.activeElement.href).toBe(link.href);
});

test('an older list response cannot overwrite a later confirmed publication',async()=>{
  const controller=mount();await settle();let resolveList;
  request.mockImplementation(operation=>operation==='list'?new Promise(resolve=>{resolveList=resolve;}):Promise.resolve({comment:row(2),count:2}));
  const refresh=controller.refresh();type('<p>Nouveau commentaire</p>');await controller.submit();
  resolveList({rows:[row(1)],count:1,before:1,has_more:false});await refresh;
  expect(controller.count).toBe(2);expect(host.querySelector('[data-comment-id="2"]')).not.toBeNull();expect(controller.hasDraft()).toBe(false);
});

test('heartbeat refresh skips detached, uploading and uncertain composers without starting an interval',async()=>{
  const interval=jest.spyOn(window,'setInterval');const controller=mount();await settle();request.mockClear();
  controller.detach();await controller.refresh();expect(request).not.toHaveBeenCalled();controller.resume();
  window.CrmNextRichEditor.isUploading=()=>true;await controller.refresh();expect(request).not.toHaveBeenCalled();window.CrmNextRichEditor.isUploading=()=>false;
  type('<p>Envoi incertain</p>');request.mockRejectedValueOnce(new TypeError('Network failed'));await controller.submit();request.mockClear();await controller.refresh();
  expect(request).not.toHaveBeenCalled();expect(interval).not.toHaveBeenCalled();interval.mockRestore();
});

test('a host can rename the thread and add a hint, as Business internal comments do (#629)', async () => {
  host.dataset.commentsTitle = 'Commentaires internes'; host.dataset.commentsHint = 'Visible uniquement par l’équipe.';
  mount(); await settle();
  expect(host.querySelector('summary h3').textContent).toBe('Commentaires internes');
  expect(host.querySelector('.next-comments-hint').textContent).toBe('Visible uniquement par l’équipe.');
  delete host.dataset.commentsTitle; delete host.dataset.commentsHint;
});

test('without host settings the thread keeps its default title and no hint', async () => {
  mount(); await settle();
  expect(host.querySelector('summary h3').textContent).toBe('Commentaires');
  expect(host.querySelector('.next-comments-hint')).toBeNull();
});

test('a bell link opens the thread on the named comment, marks it and drops comment_id once (#1411)', async () => {
  history.replaceState(null, '', '/CRM/lead/?lead_id=42&comment_id=7');
  window.CrmNextConfig.route = {page: 'lead', query: {lead_id: '42', comment_id: '7'}}; window.eval(source);
  const other = document.createElement('div'); document.body.append(other);
  const reveal = jest.fn(); host.addEventListener('workspace-block-reveal', reveal);
  // A thread without the comment leaves the link to the thread holding it.
  request.mockResolvedValueOnce({rows: [row(3)], count: 1, before: 3, has_more: false});
  controllers.push(window.CrmNextComments.mount(other, {id: 41}, {request})); await settle();
  expect(request).toHaveBeenLastCalledWith('list', {known_ids: '[7]'}); expect(other.querySelector('details').open).toBe(false);
  request.mockResolvedValueOnce({rows: [row(9)], context_rows: [row(7)], count: 2, before: 9, has_more: false});
  const controller = mount(); await settle();
  expect(request).toHaveBeenLastCalledWith('list', {known_ids: '[7]'}); expect(reveal).toHaveBeenCalledTimes(1);
  expect(host.querySelector('details').open).toBe(true);
  const target = host.querySelector('[data-comment-id="7"]'); expect(target.classList.contains('is-target')).toBe(true);
  expect(document.activeElement).toBe(target); expect(host.querySelector('[data-comment-id="9"]').classList.contains('is-target')).toBe(false);
  expect(location.search).toBe('?lead_id=42');
  // The record page renders the block again: the comment gets the focus back until the user acts.
  const frame = () => new Promise(resolve => setTimeout(resolve, 40));
  controller.detach(); controller.resume(); await frame();
  expect(document.activeElement).toBe(host.querySelector('[data-comment-id="7"]'));
  document.body.dispatchEvent(new Event('pointerdown', {bubbles: true})); host.querySelector('[data-comment-id="9"] button').focus();
  controller.detach(); controller.resume(); await frame(); expect(document.activeElement).toBe(document.body);
  // Later loads no longer ask for it; the mark survives a repaint.
  await controller.reload(); expect(request).toHaveBeenLastCalledWith('list', {known_ids: '[9,7]'});
  expect(host.querySelector('[data-comment-id="7"]').classList.contains('is-target')).toBe(true);
  history.replaceState(null, '', '/'); delete window.CrmNextConfig.route;
});
