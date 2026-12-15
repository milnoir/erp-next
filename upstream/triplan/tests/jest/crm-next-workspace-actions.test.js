const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/workspace-actions.js'), 'utf8');
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const entries = () => controller.items().flatMap(item => item.children || [item]);
let record, request, options, controller;
beforeEach(() => {
  document.body.innerHTML = '';
  window.CrmNextConfig = {ajaxUrl: '/wp-admin/admin-ajax.php', nonce: 'nonce', canManageRecords: true};
  window.CrmNextRecords = {openMenu: jest.fn(), closeMenu: jest.fn()};
  HTMLDialogElement.prototype.showModal = function () { this.open = true; }; HTMLDialogElement.prototype.close = function () { this.open = false; };
  Object.defineProperty(window.crypto, 'randomUUID', {configurable: true, value: jest.fn(() => '12345678-1234-1234-1234-123456789012')});
  record = {id: 42, name: 'Amina Test', raw: {available_email_actions: [{key: 'booking_customer', label: 'Réservation'}], available_whatsapp_actions: [{key: 'evaluation', label: 'Évaluation'}], can_recover_google_sheet_row: true}};
  request = jest.fn(async () => ({message: 'Confirmé'}));
  options = {request, confirm: jest.fn(async () => true), guardedAction: jest.fn(async callback => callback({42: {token: 'token', revision: 3}})), notify: jest.fn(), refresh: jest.fn(), onRemoved: jest.fn()};
  window.eval(source); controller = window.CrmNextActions.mount(document.body, record, options);
});
afterEach(() => controller.destroy());

test('evaluation reuses administrator revision inspection without exposing lead/contact destructive actions',async()=>{
  window.CrmNextConfig.canViewRevisions=true;window.CrmNextConfig.historyNonce='history-session';
  controller.destroy();controller=window.CrmNextActions.mount(document.body,{id:900,canEdit:true},{...options,kind:'evaluation'});
  expect(controller.items().map(item=>item.action)).toEqual(['revisions']);request.mockResolvedValue({items:[],cursor:null});
  await controller.run('revisions');expect(document.querySelector('dialog h2').textContent).toBe('Révisions · Évaluation #900');
  expect(request).toHaveBeenCalledWith('triplan_object_history',{operation:'record_list',object_id:900,object_type:'evaluation',cursor:0},undefined,expect.objectContaining({nonce:'history-session',readOnly:true}));
  await controller.run('trash');expect(request).toHaveBeenCalledTimes(1);
});

test('menu exposes only server-projected sends and current actor capabilities', () => {
  expect(controller.items().map(item => item.action)).toEqual(['email', 'whatsapp', 'sheet', 'trash']);
  expect(entries().map(item => item.action)).toEqual(['email:booking_customer', 'whatsapp:evaluation', 'sheet', 'trash']);
  controller.sync({...record, raw: {}}); expect(controller.items().map(item => item.action)).toEqual(['trash']);
  window.CrmNextConfig.canManageRecords = false; expect(controller.items()).toEqual([expect.objectContaining({disabled: true, action: 'none'})]);
});

test('explicit single-record trash is guarded, confirmed, and closes only after server success', async () => {
  await controller.run('trash'); expect(options.confirm).toHaveBeenCalledWith(expect.stringContaining('Lead #42'), expect.stringContaining('uniquement ce lead'));
  expect(request).toHaveBeenCalledWith('delete_lead', {lead_id: 42, operation: 'trash', action_scope: 'single'}, {42: {token: 'token', revision: 3}});
  expect(options.guardedAction).toHaveBeenCalledWith(expect.any(Function), {refresh: false}); expect(options.onRemoved).toHaveBeenCalledWith(record, 'trash', {message: 'Confirmé'});
});

test('contact restore uses the actual dedicated endpoint', async () => {
  controller.destroy(); controller = window.CrmNextActions.mount(document.body, {id: 8, trashed: true, raw: {}}, {...options, kind: 'contact'});
  await controller.run('restore'); expect(request).toHaveBeenCalledWith('restore_contact', {contact_id: 8}, expect.any(Object));
});

test('send needs explicit confirmation and does not silently select bulk family semantics', async () => {
  options.confirm.mockResolvedValueOnce(false); await controller.run('email:booking_customer'); expect(request).not.toHaveBeenCalled();
  await controller.run('email:booking_customer'); expect(request).toHaveBeenCalledWith('resend_lead_email', {lead_id: 42, email_action: 'booking_customer'}, expect.any(Object));
  expect(options.guardedAction).toHaveBeenCalledWith(expect.any(Function), {refresh: true}); expect(options.refresh).not.toHaveBeenCalled();
});

test('unconfirmed send cannot be blindly retried, while rejected ownership does not consume the send', async () => {
  options.guardedAction.mockRejectedValueOnce(new Error('Enregistrez vos modifications')); await controller.run('email:booking_customer');
  expect(entries().find(item => item.action === 'email:booking_customer').disabled).toBe(false);
  request.mockRejectedValueOnce(new TypeError('Network failed')); await controller.run('email:booking_customer'); await controller.run('email:booking_customer');
  expect(request).toHaveBeenCalledTimes(1); expect(entries().find(item => item.action === 'email:booking_customer').disabled).toBe(true); expect(options.notify).toHaveBeenLastCalledWith(expect.stringContaining('Consultez le journal'), 'error');
});

test('canceled or failed destructive action never reports success or removes record', async () => {
  request.mockRejectedValueOnce(Object.assign(new Error('Refusé'), {confirmed: true, status: 403})); await controller.run('trash');
  expect(options.onRemoved).not.toHaveBeenCalled(); expect(options.notify).toHaveBeenLastCalledWith('Refusé', 'error');
});

test('trash cannot silently discard an independent comment or payment draft', async () => {
  options.canRemove = () => false; await controller.run('trash');
  expect(options.confirm).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled(); expect(options.notify).toHaveBeenCalledWith(expect.stringContaining('brouillons'), 'error');
});

test('removed workflow action cannot be invoked through the controller', async () => {
  await controller.run('workflows');expect(request).not.toHaveBeenCalled();expect(document.querySelector('dialog')).toBeNull();
});

test('production request serializes claims and configured nonce', async () => {
  window.fetch = jest.fn(async () => ({ok: true, status: 200, json: async () => ({success: true, data: {message: 'Restauré'}})}));window.eval(transport);
  controller.destroy(); controller = window.CrmNextActions.mount(document.body, record, {...options, request: undefined});
  await controller.run('trash'); const body = window.fetch.mock.calls[0][1].body; expect(body.get('nonce')).toBe('nonce'); expect(body.get('operation')).toBe('trash'); expect(JSON.parse(body.get('_crm_presence'))).toEqual({42: {token: 'token', revision: 3}});
});

test('record actions keep their wording and rules through the shared transport (#1187)', async () => {
  const answer = (status, body) => ({ok: status < 400, status, json: async () => body});
  window.fetch = jest.fn()
    .mockResolvedValueOnce(answer(403, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(500, {success: false, data: {}}))
    .mockResolvedValueOnce(answer(409, {success: false, data: {message: 'Déjà modifiée', code: 'conflict'}}))
    .mockResolvedValueOnce(answer(200, {success: true, data: null}))
    .mockResolvedValueOnce(answer(200, {success: true, data: {done: true}}));
  window.eval(transport);
  const {request} = window.CrmNextActions;
  await expect(request('triplan_test', {id: 4})).rejects.toMatchObject({message: 'Accès refusé ou session expirée.', status: 403, confirmed: true});
  await expect(request('triplan_test')).rejects.toMatchObject({message: 'Action non confirmée.', status: 500, confirmed: false});
  await expect(request('triplan_test')).rejects.toMatchObject({message: 'Déjà modifiée', code: 'conflict', confirmed: true});
  await expect(request('triplan_test')).rejects.toThrow('Réponse du serveur incomplète.');
  await expect(request('triplan_test', {id: 4}, null, {nonce: 'own'})).resolves.toEqual({done: true});
  const body = window.fetch.mock.calls[4][1].body;
  expect([body.get('action'), body.get('nonce'), body.get('id'), body.has('_crm_presence')]).toEqual(['triplan_test', 'own', '4', false]);
  window.CrmNextConfig.ajaxUrl = 'https://elsewhere.example/wp-admin/admin-ajax.php';
  await expect(request('triplan_test')).rejects.toThrow('Cette action doit rester dans cet environnement.');
  window.CrmNextConfig.ajaxUrl = '';
  await expect(request('triplan_test')).rejects.toThrow('Session indisponible. Rechargez la page.');
  expect(window.fetch).toHaveBeenCalledTimes(5);
});

const key = (target, value) => target.dispatchEvent(new KeyboardEvent('keydown', {key:value,bubbles:true,cancelable:true}));
const trigger = () => {const button=document.createElement('button');button.textContent='Actions';document.body.append(button);return button;};
const versionRow = (id=90, extra={}) => ({id,object_id:42,object_type:'lead',actor_name:'Test Author',source:'ajax:save_lead',created_at:'2026-11-17 10:30:00',action:'updated',changed_count:1,is_current:id===90,...extra});
const version = (id=90, extra={}) => ({id,object_id:42,object_type:'lead',title:'Test historical lead',actor_name:'Test Author',created_at:'2026-11-17 10:30:00',can_restore:true,fields:[{key:'meta:lead_notes',section:'Notes',label:'Note',value:'Test saved note',previous_value:'Test previous note',current_value:'Test current note',changed:true,different:true}],...extra});
function history(mock){window.CrmNextConfig.canViewRevisions=true;window.CrmNextConfig.historyNonce='history-nonce';request.mockImplementation(mock||((_action,fields)=>Promise.resolve(fields.operation==='record_list'?{items:[versionRow()],cursor:null}:version())));}

test('anchored channel menus support keyboard open, return, escape and destructive semantics',()=>{
  const opener=trigger();controller.open(opener);const email=document.querySelector('[data-next-group="email"]');expect(document.activeElement).toBe(email);expect(email.getAttribute('aria-haspopup')).toBe('menu');
  key(email,'ArrowRight');const child=document.querySelector('[data-next-menu-item="email:booking_customer"]');expect(document.activeElement).toBe(child);expect(email.getAttribute('aria-expanded')).toBe('true');
  key(child,'ArrowLeft');expect(document.activeElement).toBe(email);expect(document.querySelector('.next-record-submenu')).toBeNull();
  key(email,'End');expect(document.activeElement.dataset.nextMenuItem).toBe('trash');expect(document.activeElement.classList.contains('is-danger')).toBe(true);
  key(document.activeElement,'Escape');expect(document.querySelector('.next-record-menu')).toBeNull();expect(document.activeElement).toBe(opener);expect(opener.getAttribute('aria-expanded')).toBe('false');expect(request).not.toHaveBeenCalled();
});

test('touch submenus have an explicit back action and keep real WhatsApp branding',()=>{
  const width=window.innerWidth;Object.defineProperty(window,'innerWidth',{configurable:true,value:375});const opener=trigger();controller.open(opener);
  const whatsapp=document.querySelector('[data-next-group="whatsapp"]');expect(whatsapp.querySelector('i').classList.contains('fa-brands')).toBe(true);whatsapp.click();
  const submenu=document.querySelector('.next-record-submenu');expect(submenu.dataset.compact).toBe('true');submenu.querySelector('.next-submenu-back').click();expect(document.querySelector('.next-record-submenu')).toBeNull();expect(document.activeElement).toBe(whatsapp);
  Object.defineProperty(window,'innerWidth',{configurable:true,value:width});
});

test('submenu selection preserves the explicit send confirmation and ownership guard',async()=>{
  controller.open(trigger());document.querySelector('[data-next-group="whatsapp"]').click();document.querySelector('[data-next-menu-item="whatsapp:evaluation"]').click();await settle();
  expect(options.confirm).toHaveBeenCalledWith(expect.stringContaining('WhatsApp · Évaluation'),expect.stringContaining('ne peut pas être annulée'));expect(request).toHaveBeenCalledWith('resend_lead_whatsapp',{lead_id:42,whatsapp_action:'evaluation'},expect.any(Object));expect(document.querySelector('.next-record-menu')).toBeNull();
});

test('rapid reopen ignores a delayed native close event and unchanged sync keeps the menu',()=>{
  const opener=trigger();controller.open(opener);const old=document.querySelector('.next-record-menu');controller.open(opener);controller.open(opener);const current=document.querySelector('.next-record-menu');
  const event=new Event('toggle');Object.defineProperty(event,'newState',{value:'closed'});old.dispatchEvent(event);expect(document.querySelector('.next-record-menu')).toBe(current);controller.sync({...record});expect(document.querySelector('.next-record-menu')).toBe(current);
});

test('revisions use dedicated read operations, server projections, current comparison and preserve the current draft',async()=>{
  history();const draft=document.createElement('textarea');draft.value='Unsent draft';document.body.append(draft);draft.focus();
  await controller.run('revisions');expect(request).toHaveBeenNthCalledWith(1,'triplan_object_history',{operation:'record_list',object_id:42,object_type:'lead',cursor:0},undefined,expect.objectContaining({nonce:'history-nonce',readOnly:true}));
  expect(request).toHaveBeenNthCalledWith(2,'triplan_object_history',{operation:'record_version',object_id:42,object_type:'lead',version_id:90},undefined,expect.objectContaining({nonce:'history-nonce',readOnly:true}));
  expect(document.querySelector('.next-revision-content').textContent).toContain('Test saved note');expect(document.querySelector('.next-revision-content').textContent).toContain('Test previous note');expect(document.querySelector('.next-revision-content').textContent).toContain('Test current note');expect(document.querySelector('.next-revision-source').textContent).toBe('ajax:save_lead');
  expect(document.querySelector('.next-revisions-dialog input, .next-revisions-dialog textarea')).toBeNull();expect(document.querySelector('[data-revision-restore]').textContent).toBe('Restaurer');expect(options.guardedAction).not.toHaveBeenCalled();expect(draft.value).toBe('Unsent draft');
  document.querySelector('[aria-label="Fermer les révisions"]').click();expect(document.activeElement).toBe(draft);expect(document.querySelector('dialog')).toBeNull();
});

test('revision access is independent of write permission and never falls back to the business nonce',async()=>{
  window.CrmNextConfig.canManageRecords=false;await controller.run('revisions');expect(request).not.toHaveBeenCalled();
  window.CrmNextConfig.canViewRevisions=true;expect(controller.items().map(row=>row.action)).toEqual(['revisions']);await controller.run('revisions');expect(request).not.toHaveBeenCalled();expect(document.querySelector('[role="alert"]').textContent).toContain('Session de consultation');
});

test('cursor pagination appends exact server versions without losing the selected snapshot',async()=>{
  history((_action,fields)=>Promise.resolve(fields.operation==='record_version'?version(fields.version_id):fields.cursor?{items:[versionRow(60)],cursor:null}:{items:[versionRow()],cursor:61}));await controller.run('revisions');
  document.querySelector('.next-revisions-timeline > button').click();await settle();expect(request.mock.calls[2][1].cursor).toBe(61);expect(document.querySelectorAll('[data-revision-id]')).toHaveLength(2);expect(document.querySelector('[aria-current="true"]').dataset.revisionId).toBe('90');expect(document.querySelector('.next-revision-content').textContent).toContain('Test saved note');
});

test('stale version responses cannot replace a newer selection and unsafe values remain text',async()=>{
  let resolveOld;history((_action,fields)=>fields.operation==='record_list'?Promise.resolve({items:[versionRow(),versionRow(80)],cursor:null}):fields.version_id===90?new Promise(resolve=>resolveOld=resolve):Promise.resolve(version(80,{fields:[{key:'x',label:'<img src=x>',section:'Test',value:'<script>bad()</script>',changed:false,different:false}]})));
  const opening=controller.run('revisions');await settle();document.querySelector('[data-revision-id="80"]').click();await settle();resolveOld(version());await opening;
  expect(document.querySelector('.next-revision-content').textContent).toContain('<script>bad()</script>');expect(document.querySelector('.next-revision-content img,.next-revision-content script')).toBeNull();expect(document.querySelector('[aria-current="true"]').dataset.revisionId).toBe('80');
});

test('closed revision viewers abort requests and ignore late results',async()=>{
  let finish;history(()=>new Promise(resolve=>finish=resolve));const opening=controller.run('revisions');await settle();const signal=request.mock.calls[0][3].signal;document.querySelector('[aria-label="Fermer les révisions"]').click();expect(signal.aborted).toBe(true);finish({items:[versionRow()],cursor:null});await opening;expect(document.querySelector('dialog')).toBeNull();expect(request).toHaveBeenCalledTimes(1);
});

test('authorization and malformed revision responses are explicit errors, never fabricated empty history',async()=>{
  history(()=>Promise.reject(Object.assign(new Error('Accès refusé.'),{status:403})));await controller.run('revisions');expect(document.querySelector('[role="alert"]').textContent).toBe('Accès refusé.');expect(document.querySelector('.next-revisions-list').textContent).not.toContain('Aucune révision');
  request.mockResolvedValueOnce({items:[versionRow(90,{object_id:99})],cursor:null});document.querySelector('.next-revisions-timeline > button').click();await settle();expect(document.querySelector('[role="alert"]').textContent).toContain('invalide');expect(document.querySelectorAll('[data-revision-id]')).toHaveLength(0);
});

const restorePreview = (extra={}) => ({version_id:90,object_id:42,side:'after',fingerprint:'a'.repeat(64),changes:{
  'meta:lead_notes':{label:'Note',before_display:'Note actuelle',after_display:'Note à restaurer',restorable:true,reason:''},
  'meta:lead_payment_status':{label:'Paiement',before_display:'Payé',after_display:'Non payé',restorable:false,reason:'Champ métier protégé.'},
  'meta:hidden_tracking':{label:'Suivi interne',before_display:'Actuel',after_display:'Ancien',restorable:true,reason:''}
},...extra});
function restorableHistory(override){
  history((_action,fields)=>{
    const result=override?.(fields);if(result!==undefined)return result;
    if(fields.operation==='record_list')return Promise.resolve({items:[versionRow(),versionRow(80)],cursor:null});
    if(fields.operation==='record_version')return Promise.resolve(version(fields.version_id,{fields:[...version().fields,{key:'meta:lead_payment_status',label:'Paiement',value:'Non payé',different:true}]}));
    if(fields.operation==='preview')return Promise.resolve(restorePreview({version_id:fields.version_id}));
    if(fields.operation==='restore')return Promise.resolve({object_id:42,version_id:91,restored_fields:1});
    throw Error('Unexpected operation '+fields.operation);
  });
}
async function openRestore(){await controller.run('revisions');document.querySelector('[data-revision-restore]').click();await settle();}
const confirmRestore=()=>document.querySelector('[data-revision-restore-confirm]');

test('restore preview shows exact selected-record changes, protected reasons and explicit selectable confirmation',async()=>{
  restorableHistory();const draft=document.createElement('textarea');draft.value='Commentaire conservé';document.body.append(draft);
  await openRestore();
  expect(request).toHaveBeenLastCalledWith('triplan_object_history',{operation:'preview',object_id:42,object_type:'lead',version_id:90,side:'after'},undefined,expect.objectContaining({nonce:'history-nonce',readOnly:true}));
  const content=document.querySelector('.next-revision-content');expect(content.getAttribute('aria-label')).toBe('Aperçu de restauration de la révision #90');expect(content.textContent).toContain('Note actuelle');expect(content.textContent).toContain('Note à restaurer');expect(content.textContent).toContain('Champ métier protégé.');expect(content.textContent).not.toContain('Suivi interne');
  const choices=document.querySelectorAll('[data-revision-restore-field]');expect(choices).toHaveLength(1);expect(choices[0].value).toBe('meta:lead_notes');expect(confirmRestore().disabled).toBe(false);
  choices[0].click();expect(confirmRestore().disabled).toBe(true);choices[0].click();expect(confirmRestore().disabled).toBe(false);
  [...content.querySelectorAll('button')].find(button=>button.textContent==='Annuler').click();expect(content.getAttribute('aria-label')).toBe('Version historique en lecture seule');expect(document.querySelector('[data-revision-restore]')).not.toBeNull();expect(draft.value).toBe('Commentaire conservé');expect(options.guardedAction).not.toHaveBeenCalled();
});

test('confirmed restoration sends only server fingerprint and selected paths through ownership and refresh guards',async()=>{
  restorableHistory();await openRestore();confirmRestore().click();await settle();
  expect(options.guardedAction).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenLastCalledWith('triplan_object_history',{operation:'restore',object_id:42,object_type:'lead',version_id:90,side:'after',fingerprint:'a'.repeat(64),paths:'["meta:lead_notes"]'},{42:{token:'token',revision:3}},{nonce:'history-nonce'});
  expect(document.querySelector('dialog')).toBeNull();expect(options.notify).toHaveBeenLastCalledWith('1 champ(s) restauré(s). Nouvelle révision #91.','success');expect(options.onRemoved).not.toHaveBeenCalled();
});

test.each([
  ['write capability',()=>window.CrmNextConfig.canManageRecords=false],
  ['dirty or unowned editor',()=>options.canEdit=()=>false],
  ['independent module draft',()=>options.canRemove=()=>false],
  ['trashed record',()=>controller.sync({...record,trashed:true})],
  ['read-only record',()=>controller.sync({...record,readOnly:true})]
])('restoration respects %s without discarding data',async(_label,block)=>{
  restorableHistory();block();await controller.run('revisions');const button=document.querySelector('[data-revision-restore]');expect(button.disabled).toBe(true);button.click();await settle();expect(request.mock.calls.some(call=>call[1].operation==='preview')).toBe(false);expect(options.guardedAction).not.toHaveBeenCalled();
});

test('non-restorable snapshots and empty eligible differences cannot be restored',async()=>{
  restorableHistory(fields=>fields.operation==='record_version'?Promise.resolve(version(90,{can_restore:false})):undefined);await controller.run('revisions');expect(document.querySelector('[data-revision-restore]').disabled).toBe(true);
  document.querySelector('[aria-label="Fermer les révisions"]').click();restorableHistory(fields=>fields.operation==='preview'?Promise.resolve(restorePreview({changes:[]})):undefined);await openRestore();expect(confirmRestore().disabled).toBe(true);expect(document.querySelector('.next-revision-content').textContent).toContain('Aucun champ restaurable');
});

test('permission lost after preview and rejected ownership prevent dispatch',async()=>{
  restorableHistory();await openRestore();options.canEdit=()=>false;confirmRestore().click();await settle();expect(options.guardedAction).not.toHaveBeenCalled();expect(request.mock.calls.some(call=>call[1].operation==='restore')).toBe(false);
  options.canEdit=()=>true;controller.sync({...record});options.guardedAction.mockRejectedValueOnce(Object.assign(Error('La fiche a changé'),{code:'record_presence_conflict'}));confirmRestore().click();await settle();expect(request.mock.calls.some(call=>call[1].operation==='restore')).toBe(false);expect(document.querySelector('[role="alert"]').textContent).toContain('La fiche a changé');
});

test('restoration in flight blocks duplicate submission, closing and navigation',async()=>{
  let finish;restorableHistory(fields=>fields.operation==='restore'?new Promise(resolve=>finish=resolve):undefined);await openRestore();const confirm=confirmRestore();confirm.click();await settle();expect(controller.busy()).toBe(true);confirm.click();document.querySelector('[data-revision-id="80"]').click();
  const dialog=document.querySelector('dialog'),cancel=new Event('cancel',{cancelable:true});dialog.dispatchEvent(cancel);expect(cancel.defaultPrevented).toBe(true);expect(document.querySelector('dialog')).toBe(dialog);expect(controller.destroy()).toBe(false);expect(request.mock.calls.filter(call=>call[1].operation==='restore')).toHaveLength(1);
  finish({object_id:42,version_id:91,restored_fields:1});await settle();expect(controller.busy()).toBe(false);expect(document.querySelector('dialog')).toBeNull();
});

test('stale preview rejection requires refreshed comparison and never reports success',async()=>{
  let rejected=true;restorableHistory(fields=>fields.operation==='restore'&&rejected?Promise.reject(Object.assign(Error('La fiche a changé depuis l’aperçu.'),{confirmed:true,status:409})):undefined);await openRestore();confirmRestore().click();await settle();
  expect(options.notify).not.toHaveBeenCalledWith(expect.anything(),'success');expect(confirmRestore()).toBeNull();expect(document.querySelector('[role="alert"]').textContent).toContain('La fiche a changé');
  rejected=false;[...document.querySelectorAll('.next-revision-content button')].find(button=>button.textContent==='Réessayer').click();await settle();expect(options.refresh).toHaveBeenCalledTimes(1);expect(document.querySelector('[data-revision-restore]')).not.toBeNull();expect(request.mock.calls.filter(call=>call[1].operation==='restore')).toHaveLength(1);
});

test('unknown restore outcome remains blocked across closing and reopening until an explicit successful refresh',async()=>{
  restorableHistory(fields=>fields.operation==='restore'?Promise.reject(new TypeError('Connexion interrompue')):undefined);await openRestore();confirmRestore().click();await settle();expect(document.querySelector('.next-revision-content').textContent).toContain('Résultat non confirmé');
  document.querySelector('[aria-label="Fermer les révisions"]').click();await controller.run('revisions');expect(document.querySelector('[data-revision-restore]').disabled).toBe(true);
  options.refresh.mockRejectedValueOnce(Error('Toujours hors ligne'));[...document.querySelectorAll('.next-revision-content button')].find(button=>button.textContent==='Réessayer').click();await settle();expect(document.querySelector('[data-revision-restore]').disabled).toBe(true);
  [...document.querySelectorAll('.next-revision-content button')].find(button=>button.textContent==='Réessayer').click();await settle();expect(document.querySelector('[data-revision-restore]').disabled).toBe(false);expect(request.mock.calls.filter(call=>call[1].operation==='restore')).toHaveLength(1);
});

test('saved restoration with failed refresh is explicit and cannot be replayed',async()=>{
  restorableHistory();options.guardedAction.mockImplementationOnce(async callback=>{await callback({42:{token:'token',revision:3}});throw Object.assign(Error('Actualisation impossible'),{saved:true});});
  await openRestore();confirmRestore().click();await settle();expect(document.querySelector('.next-revision-content').textContent).toContain('Restauration enregistrée');expect(confirmRestore()).toBeNull();expect(options.notify).not.toHaveBeenCalledWith(expect.anything(),'success');
});

test('closed or superseded restoration previews are ignored and mismatched previews are rejected',async()=>{
  let finish;restorableHistory(fields=>fields.operation==='preview'?new Promise(resolve=>finish=resolve):undefined);await controller.run('revisions');document.querySelector('[data-revision-restore]').click();await settle();document.querySelector('[data-revision-id="80"]').click();await settle();finish(restorePreview());await settle();expect(confirmRestore()).toBeNull();expect(document.querySelector('[data-revision-restore]').getAttribute('aria-label')).toContain('#80');
  restorableHistory(fields=>fields.operation==='preview'?Promise.resolve(restorePreview({object_id:99,version_id:80})):undefined);document.querySelector('[data-revision-restore]').click();await settle();expect(document.querySelector('[role="alert"]').textContent).toContain('invalide');expect(options.guardedAction).not.toHaveBeenCalled();
});

test('role restrictions hide matching workspace actions and prevent direct invocation',async()=>{
 window.CrmNextConfig.recordActions={'lead.email':false,'lead.sheet':false,'lead.trash':false};
 expect(controller.items().map(item=>item.action)).toEqual(['whatsapp']);
 await controller.run('email:booking_customer');await controller.run('trash');expect(request).not.toHaveBeenCalled();
});
