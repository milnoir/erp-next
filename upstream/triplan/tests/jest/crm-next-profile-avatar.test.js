const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/',name),'utf8');
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
let host,controller,api,profile;

beforeEach(()=>{
  document.body.innerHTML='<header class="crm-header"><button class="header-profile"><span class="avatar small">SA</span></button></header><main id="personal"></main>';host=document.querySelector('main');
  window.TriplanNextConfig={user:{id:17,initials:'ST',roleLabel:'Commercial',avatarUrl:''},ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'crm-nonce',route:{query:{}}};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  HTMLDialogElement.prototype.showModal??=function(){this.open=true;};
  HTMLDialogElement.prototype.close??=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  profile={id:17,firstName:'Sara',lastName:'Test',login:'sara',name:'Sara <Test>',avatarUrl:'',passwordNonce:'n',phoneCountries:[{code:'+212',country:'Maroc'}],channels:{email:{value:'sara@example.test',verified:true,pending:{}},phone:{value:'',verified:false,pending:{}}}};
  api=jest.fn(async operation=>operation==='profile'?JSON.parse(JSON.stringify(profile)):{});
  // The transport captures fetch when it loads: it forwards to the stub a test installs (#1187).
  {const own=window.fetch;window.fetch=(...args)=>window.fetch(...args);window.eval(read('transport.js'));window.fetch=own;}
  window.eval(read('user-phone.js'));window.eval(read('account-menu.js'));window.eval(read('profile-avatar.js'));window.eval(read('personal-pages.js'));
});
afterEach(()=>{controller?.destroy();controller=null;document.getElementById('crm-account-menu')?.remove();});

test('profile opens with an escaped identity header, role, contact summary and grouped sections',async()=>{
  controller=window.TriplanNextPersonalPage.mount(host,{api});await controller.ready;
  const hero=host.querySelector('.profile-hero');
  expect(hero.querySelector('.profile-name').textContent).toBe('Sara <Test>');expect(hero.querySelector('test')).toBeNull();
  expect(hero.textContent).toContain('Commercial');expect(hero.textContent).toContain('@sara');
  expect(host.querySelector('[data-profile-meta="email"]').textContent).toBe('sara@example.test');
  expect(host.querySelector('[data-profile-meta="phone"]').textContent).toBe('WhatsApp non renseigné');
  expect([...host.querySelectorAll('.profile-section-title')].map(node=>node.textContent)).toEqual(['Informations personnelles','Coordonnées','Sécurité']);
  expect(host.querySelector('[data-profile-avatar]').textContent).toBe('ST');
});

test('a saved picture updates the profile and every account avatar without another profile read',async()=>{
  controller=window.TriplanNextPersonalPage.mount(host,{api,notice:jest.fn()});await controller.ready;
  const open=jest.spyOn(window.TriplanNextAvatarEditor,'open').mockResolvedValue({avatarUrl:'/uploads/triplan-crm-avatars/17-abc.webp?v=2',message:'Photo de profil enregistrée.'});
  host.querySelector('[data-profile-avatar-edit]').click();await settle();
  expect(open).toHaveBeenCalledWith(expect.objectContaining({host,current:'',initials:'ST'}));
  expect(host.querySelector('[data-profile-avatar] img').getAttribute('src')).toContain('17-abc.webp');
  expect(document.querySelector('.header-profile .avatar img').getAttribute('src')).toContain('17-abc.webp');
  expect(window.TriplanNextConfig.user.avatarUrl).toContain('17-abc.webp');
  expect(api.mock.calls.filter(([operation])=>operation==='profile')).toHaveLength(1);
});

test('editor uploads through the personal endpoint as multipart and removes on request',async()=>{
  controller=window.TriplanNextPersonalPage.mount(host,{api});await controller.ready;
  const open=jest.spyOn(window.TriplanNextAvatarEditor,'open').mockResolvedValue(undefined);
  host.querySelector('[data-profile-avatar-edit]').click();await settle();
  const {upload,remove}=open.mock.calls[0][0];
  await upload(new Blob(['x'],{type:'image/webp'}));
  const [operation,form]=api.mock.calls.find(([name])=>name==='avatar');
  expect(operation).toBe('avatar');expect(form).toBeInstanceOf(FormData);expect(form.get('avatar').name).toBe('avatar.webp');
  await remove();expect(api).toHaveBeenCalledWith('avatar_delete');
});

test('request sends FormData with the CRM nonce and operation instead of URL encoding',async()=>{
  global.fetch=jest.fn(async()=>({ok:true,status:200,json:async()=>({success:true,data:{avatarUrl:'u'}})}));
  const form=new FormData();form.append('avatar',new Blob(['x']),'avatar.jpg');
  await window.TriplanNextPersonalPage.request('avatar',form);
  const body=global.fetch.mock.calls[0][1].body;
  expect(body).toBe(form);expect(body.get('action')).toBe('triplan_next_personal');expect(body.get('operation')).toBe('avatar');expect(body.get('nonce')).toBe('crm-nonce');
  delete global.fetch;
});

test('editor rejects unsupported files and keeps saving disabled; remove resolves the server result',async()=>{
  const remove=jest.fn(async()=>({avatarUrl:'',message:'Photo de profil supprimée.'}));
  const pending=window.TriplanNextAvatarEditor.open({host,current:'/avatar.webp',initials:'ST',upload:jest.fn(),remove});
  const dialog=host.querySelector('.avatar-editor'),input=dialog.querySelector('[data-avatar-file]');
  Object.defineProperty(input,'files',{value:[new File(['x'],'note.gif',{type:'image/gif'})],configurable:true});
  input.dispatchEvent(new Event('change',{bubbles:true}));
  expect(dialog.querySelector('[role="alert"]').textContent).toContain('JPEG, PNG ou WebP');
  expect(dialog.querySelector('[data-avatar-save]').disabled).toBe(true);
  dialog.querySelector('[data-avatar-remove]').click();
  await expect(pending).resolves.toEqual({avatarUrl:'',message:'Photo de profil supprimée.'});
  expect(host.querySelector('.avatar-editor')).toBeNull();
});
