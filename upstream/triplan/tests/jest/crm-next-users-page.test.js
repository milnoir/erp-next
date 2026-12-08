const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/users-page.js'),'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
let dependency,api,tableMount,dt;
beforeEach(()=>{
  sessionStorage.clear();document.body.innerHTML='<div class="list-pane"><div id="users-page"></div></div>';Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{value:900});
  window.TriplanNextConfig={user:{id:1}};window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeUsers={tones:{team:'confirmed'}};
  window.PrototypeSegments={html:()=>'<div class="crm-segments"></div>',mount:()=>()=>{}};window.PrototypeLayout={onResize:()=>()=>{}};window.PrototypeSkeleton={shapes:{},table:()=>'',show:jest.fn(()=>()=>{})};
  window.PrototypeRecords={empty:()=>'<p>Aucun résultat</p>'};window.PrototypeTableReorder={mount:jest.fn()};
  dependency=deferred();window.PrototypeCollectionTable={dependencies:()=>dependency.promise,arrangeToolbar:jest.fn(),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),zoom:jest.fn(),selection:jest.fn(),filters:jest.fn()};
  const chrome={toolbar:document.createElement('div'),footer:document.createElement('div'),menu:document.createElement('div')};chrome.toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';chrome.footer.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"></select></label></div><div class="crm-table-pager"></div>';
  dt={rows:()=>({data:()=>({toArray:()=>[]})}),columns:{adjust:jest.fn()},row:()=>({data:()=>undefined}),on:jest.fn(),_triplanSelectedIds:new Set(),_triplanLocalReload:jest.fn(),_triplanChrome:chrome};
  tableMount=jest.fn(options=>{const node=document.createElement('table');document.querySelector('#user-datatable').append(node);dt._triplanTableElement=node;options.afterMount(dt,node);return {getDatatable:()=>dt,destroy:jest.fn()};});window.TriplanAdminDatatableFramework={mount:tableMount};window.TriplanDatatableChrome={mount:()=>chrome};
  api={data:{context:jest.fn(async()=>({users:[],role_rows:[],roles:{commercial:'Commercial'},statuses:{team:'Team'},can_manage_roles:true,can_create_role:true,can_invite:true}))},open:jest.fn(),notice:jest.fn(),modal:jest.fn(),onContext:jest.fn()};window.eval(source);window.PrototypeUsersPage.mount(api);
});
afterEach(()=>window.PrototypeUsersPage.destroy());
test('a rapid collection switch during dependency loading mounts only the latest collection',async()=>{
  const first=window.PrototypeUsersPage.activate('user');await settle();
  document.querySelector('#users-page').dispatchEvent(new CustomEvent('segmentchange',{bubbles:true,detail:{name:'user-collection',value:'role'}}));await settle();
  dependency.resolve();await first;await settle();
  expect(tableMount).toHaveBeenCalledTimes(1);expect(tableMount.mock.calls[0][0].tableId).toBe('roles-workspace-table');expect(window.PrototypeUsersPage.mode()).toBe('role');expect(api.onContext).toHaveBeenCalledTimes(1);
});
test('deactivating during the initial read never builds a hidden stale table',async()=>{
  const response=deferred();api.data.context.mockReturnValue(response.promise);const activation=window.PrototypeUsersPage.activate('user');window.PrototypeUsersPage.deactivate();response.resolve({users:[],role_rows:[],roles:{},statuses:{}});dependency.resolve();await activation;
  expect(tableMount).not.toHaveBeenCalled();expect(api.onContext).not.toHaveBeenCalled();
});
test('unchanged heartbeat retains existing rows and filters; changed data redraws once',async()=>{
  dependency.resolve();await window.PrototypeUsersPage.activate('user');const select=document.querySelector('[data-users-role]');dt._triplanLocalReload.mockClear();
  await window.PrototypeUsersPage.heartbeat();expect(dt._triplanLocalReload).not.toHaveBeenCalled();expect(document.querySelector('[data-users-role]')).toBe(select);
  api.data.context.mockResolvedValueOnce({users:[],role_rows:[],roles:{commercial:'Commercial renommé'},statuses:{team:'Team'},can_manage_roles:true,can_create_role:true,can_invite:true});await window.PrototypeUsersPage.heartbeat();expect(dt._triplanLocalReload).toHaveBeenCalledTimes(1);
});
test('heartbeat waits while a filter field or an expanded menu is active',async()=>{
  dependency.resolve();await window.PrototypeUsersPage.activate('user');api.data.context.mockClear();document.querySelector('[data-users-role]').focus();await window.PrototypeUsersPage.heartbeat();expect(api.data.context).not.toHaveBeenCalled();document.activeElement.blur();
  const button=document.querySelector('[data-user-create]');button.setAttribute('aria-expanded','true');await window.PrototypeUsersPage.heartbeat();expect(api.data.context).not.toHaveBeenCalled();button.setAttribute('aria-expanded','false');await window.PrototypeUsersPage.heartbeat();expect(api.data.context).toHaveBeenCalledTimes(1);
});
