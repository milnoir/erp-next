const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/users-page.js'),'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
let dependency,api,tableMount,dt;
beforeEach(()=>{
  sessionStorage.clear();document.body.innerHTML='<div class="list-pane"><div id="users-page"></div></div>';Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{value:900});
  window.CrmNextConfig={user:{id:1}};window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextUsers={tones:{team:'confirmed'}};
  window.CrmNextSegments={html:()=>'<div class="crm-segments"></div>',mount:()=>()=>{}};window.CrmNextLayout={onResize:()=>()=>{}};window.CrmNextSkeleton={shapes:{},table:()=>'',show:jest.fn(()=>()=>{})};
  window.CrmNextRecords={empty:()=>'<p>Aucun résultat</p>'};window.CrmNextTableReorder={mount:jest.fn()};
  dependency=deferred();window.CrmNextCollectionTable={dependencies:()=>dependency.promise,arrangeToolbar:jest.fn(),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),zoom:jest.fn(),selection:jest.fn(),filters:jest.fn()};
  const chrome={toolbar:document.createElement('div'),footer:document.createElement('div'),menu:document.createElement('div')};chrome.toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';chrome.footer.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"></select></label></div><div class="crm-table-pager"></div>';
  dt={rows:()=>({data:()=>({toArray:()=>[]})}),columns:{adjust:jest.fn()},row:()=>({data:()=>undefined}),on:jest.fn(),_triplanSelectedIds:new Set(),_triplanLocalReload:jest.fn(),_triplanChrome:chrome};
  tableMount=jest.fn(options=>{const node=document.createElement('table');document.querySelector('#user-datatable').append(node);dt._triplanTableElement=node;options.afterMount(dt,node);return {getDatatable:()=>dt,destroy:jest.fn()};});window.CrmNextTableFramework={mount:tableMount};window.CrmNextTableChrome={mount:()=>chrome};
  api={data:{context:jest.fn(async()=>({users:[],role_rows:[],roles:{commercial:'Commercial'},statuses:{team:'Team'},can_manage_roles:true,can_create_role:true,can_invite:true}))},open:jest.fn(),notice:jest.fn(),modal:jest.fn(),onContext:jest.fn()};window.eval(source);window.CrmNextUsersPage.mount(api);
});
afterEach(()=>window.CrmNextUsersPage.destroy());
test('a rapid collection switch during dependency loading mounts only the latest collection',async()=>{
  const first=window.CrmNextUsersPage.activate('user');await settle();
  document.querySelector('#users-page').dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{name:'user-collection',value:'role'}}));await settle();
  dependency.resolve();await first;await settle();
  expect(tableMount).toHaveBeenCalledTimes(1);expect(tableMount.mock.calls[0][0].tableId).toBe('roles-workspace-table');expect(window.CrmNextUsersPage.mode()).toBe('role');expect(api.onContext).toHaveBeenCalledTimes(1);
});
test('the page reports the tab shown once per switch, for the titles and the address (#1388)',async()=>{
  window.CrmNextUsersPage.destroy();document.querySelector('#users-page').replaceChildren();window.eval(source);api.onMode=jest.fn();window.CrmNextUsersPage.mount(api);
  dependency.resolve();await window.CrmNextUsersPage.activate('user');expect(api.onMode).not.toHaveBeenCalled();
  const show=async value=>{document.querySelector('#users-page').dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{name:'user-collection',value}}));await settle();};
  await show('role');await show('role');await show('user');expect(api.onMode.mock.calls).toEqual([['role'],['user']]);
});
test('deactivating during the initial read never builds a hidden stale table',async()=>{
  const response=deferred();api.data.context.mockReturnValue(response.promise);const activation=window.CrmNextUsersPage.activate('user');window.CrmNextUsersPage.deactivate();response.resolve({users:[],role_rows:[],roles:{},statuses:{}});dependency.resolve();await activation;
  expect(tableMount).not.toHaveBeenCalled();expect(api.onContext).not.toHaveBeenCalled();
});
test('unchanged heartbeat retains existing rows and filters; changed data redraws once',async()=>{
  dependency.resolve();await window.CrmNextUsersPage.activate('user');const select=document.querySelector('[data-users-role]');dt._triplanLocalReload.mockClear();
  await window.CrmNextUsersPage.heartbeat();expect(dt._triplanLocalReload).not.toHaveBeenCalled();expect(document.querySelector('[data-users-role]')).toBe(select);
  api.data.context.mockResolvedValueOnce({users:[],role_rows:[],roles:{commercial:'Commercial renommé'},statuses:{team:'Team'},can_manage_roles:true,can_create_role:true,can_invite:true});await window.CrmNextUsersPage.heartbeat();expect(dt._triplanLocalReload).toHaveBeenCalledTimes(1);
});
test('a directory lists its users only, with its own settings and create form (#646)',async()=>{
  sessionStorage.setItem('triplan-next-users:1',JSON.stringify({mode:'role',roles:['commercial']}));
  window.CrmNextUsersPage.destroy();document.querySelector('#users-page').replaceChildren();window.eval(source);
  const directory={page:'accompagnateurs',create:'Ajouter un accompagnateur',submit:'Ajouter',hint:'Aucun email n’est envoyé.'};
  api.data={context:jest.fn(async()=>({users:[],role_rows:[],roles:{accompagnateur:'Accompagnateur'},statuses:{team:'Team'},can_invite:true,invite_roles:[]})),invite:jest.fn(async()=>({message:'Accompagnateur ajouté.',user:{id:81030}}))};
  api.modal=jest.fn((title,content)=>{const dialog=document.createElement('dialog');dialog.dataset.title=title;dialog.append(content);document.body.append(dialog);});
  window.CrmNextUsersPage.mount({...api,directory});dependency.resolve();await window.CrmNextUsersPage.activate('role');
  expect(window.CrmNextUsersPage.mode()).toBe('user');expect(document.querySelector('[data-users-segments]').hidden).toBe(true);expect(document.querySelector('[data-users-segments]').children).toHaveLength(0);
  expect(tableMount.mock.calls[0][0]).toMatchObject({key:'crm-next-users-accompagnateurs',columnPrefsKey:'nextuserCols-accompagnateurs',pageSizePrefsKey:'nextuserPageSize-accompagnateurs'});
  expect([...document.querySelector('[data-users-role]').selectedOptions]).toHaveLength(0);
  document.querySelector('#users-page').dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{name:'user-collection',value:'role'}}));await settle();expect(window.CrmNextUsersPage.mode()).toBe('user');
  const create=document.querySelector('[data-user-create]');expect(create.hidden).toBe(false);expect(create.getAttribute('aria-label')).toBe('Ajouter un accompagnateur');
  window.CrmNextUsersPage.create();const form=document.querySelector('.user-dialog-form');
  expect(form.closest('dialog').dataset.title).toBe('Ajouter un accompagnateur');expect(form.querySelector('[name="role"]')).toBeNull();
  expect(['first_name','last_name','email'].map(name=>form.elements[name].required)).toEqual([true,true,true]);
  expect(form.querySelector('.user-hint').textContent).toBe('Aucun email n’est envoyé.');const submit=form.querySelector('[type="submit"]');expect(submit.textContent).toBe('Ajouter');expect(submit.disabled).toBe(false);
  form.elements.first_name.value='Test';form.elements.last_name.value='Nouveau';form.elements.email.value='nouveau@example.test';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();await settle();
  expect(api.data.invite).toHaveBeenCalledWith({first_name:'Test',last_name:'Nouveau',email:'nouveau@example.test'});expect(api.notice).toHaveBeenCalledWith('Accompagnateur ajouté.');expect(api.open).toHaveBeenCalledWith('user',81030);
  expect(JSON.parse(sessionStorage.getItem('triplan-next-users:1')).roles).toEqual(['commercial']);
});
test('heartbeat waits while a filter field or an expanded menu is active',async()=>{
  dependency.resolve();await window.CrmNextUsersPage.activate('user');api.data.context.mockClear();document.querySelector('[data-users-role]').focus();await window.CrmNextUsersPage.heartbeat();expect(api.data.context).not.toHaveBeenCalled();document.activeElement.blur();
  const button=document.querySelector('[data-user-create]');button.setAttribute('aria-expanded','true');await window.CrmNextUsersPage.heartbeat();expect(api.data.context).not.toHaveBeenCalled();button.setAttribute('aria-expanded','false');await window.CrmNextUsersPage.heartbeat();expect(api.data.context).toHaveBeenCalledTimes(1);
});
