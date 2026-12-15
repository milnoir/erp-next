// « Fidélité » (#652) in the CRM Next shell: /CRM/loyalty loads its own register instead of the placeholder, ?tab=
// chooses the view and ?contact_id= opens that contact's record, as the classic page; a cancellation on the page reads
// the open contact's wallet again, and the register follows the shell's refresh and heartbeat.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,leadApi,loyaltyPage,pageAdapter,heartbeats,failPage;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/loyalty',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00Z'));listeners=[];loadedScripts=[];heartbeats=[];failPage=false;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-loyalty-token';
  for(const name of ['PrototypeLoyaltyPage','TriplanNextLoyalty'])delete window[name];
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(async id=>({id,name:'Test Contact '+id,types:['particulier'],revisions:{[id]:1}})),counts:async()=>({}),
    list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:jest.fn(async()=>({leads:[]})),presence};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The register page is a stand-in; loyalty-page.test.js covers it. The data source is the real one.
  loyaltyPage={mount:jest.fn(adapter=>{pageAdapter=adapter;}),activate:jest.fn(async()=>true),reload:jest.fn(async()=>true),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),hasPending:jest.fn(()=>false),hasDraft:()=>false};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='loyalty-page.js'&&failPage){failPage=false;Promise.resolve().then(()=>node.onerror());return;}
    if(name==='loyalty-page.js')window.PrototypeLoyaltyPage=loyaltyPage;else if(name==='loyalty-data.js')window.eval(read(name));
    node.onload();
  });
});
async function boot(query={}){
  window.TriplanNextConfig={...window.TriplanNextConfig,user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','loyalty'],baseUrl:'http://localhost/CRM/',route:{page:'loyalty',pipeline:'groupTrip',query,title:'Fidélité'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const watch=window.TriplanNextEditor.watchHeartbeat;window.TriplanNextEditor.watchHeartbeat=callback=>{heartbeats.push(callback);return watch?.(callback);};
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own register in the split layout instead of the placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['loyalty-data.js','loyalty-page.js']);expect(window.TriplanNextLoyalty).toEqual(expect.objectContaining({register:expect.any(Function),cancel:expect.any(Function)}));
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('loyalty-page.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('loyalty',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('.list-pane #loyalty-page')).not.toBeNull();expect(document.querySelector('.skip-link').textContent).toBe('Aller à la fidélité');
  expect(loyaltyPage.mount).toHaveBeenCalledTimes(1);expect(loyaltyPage.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(pageAdapter).sort()).toEqual(['changed','modal','notice','open','view']);expect(pageAdapter.view).toBeUndefined();
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await window.TriplanNextApp.refresh();expect(loyaltyPage.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();expect(loyaltyPage.filters).toHaveBeenCalledTimes(1);
  loyaltyPage.hasPending.mockReturnValue(true);const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('?tab= chooses the view and ?contact_id= opens that contact, marked in the register',async()=>{
  await boot({contact_id:'7',tab:'spendings'});
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('loyalty',{hasTabs:true});expect(pageAdapter.view).toBe('spendings');
  expect(document.querySelector('[data-tab-id="contact:7"]')).not.toBeNull();expect(leadApi.contact).toHaveBeenCalledWith(7);
  expect(loyaltyPage.selected).toHaveBeenLastCalledWith('contact:7',['contact:7']);
});

test('a contact from the register opens its record; a cancellation rereads only an open contact’s wallet',async()=>{
  await boot();
  await pageAdapter.open(8);await flush();
  expect(document.querySelector('[data-tab-id="contact:8"]')).not.toBeNull();
  const reads=leadApi.contactHistory.mock.calls.length;
  pageAdapter.changed(8);await flush();expect(leadApi.contactHistory.mock.calls.length).toBe(reads+1);expect(leadApi.contactHistory).toHaveBeenLastCalledWith(8);
  pageAdapter.changed(9);await flush();expect(leadApi.contactHistory.mock.calls.length).toBe(reads+1);
});

test('the register is read again quietly by the heartbeat, at most every 30 seconds',async()=>{
  await boot();
  const beat=heartbeats.at(-1);expect(beat).toEqual(expect.any(Function));
  await beat();expect(loyaltyPage.reload).toHaveBeenLastCalledWith({quiet:true});
  loyaltyPage.reload.mockClear();await beat();expect(loyaltyPage.reload).not.toHaveBeenCalled();
  jest.advanceTimersByTime(30001);await beat();expect(loyaltyPage.reload).toHaveBeenCalledWith({quiet:true});
});

test('a page that fails to load offers a retry that loads it again',async()=>{
  failPage=true;await boot();
  expect(document.querySelector('#loyalty-page').textContent).toContain('Fidélité indisponible');expect(loyaltyPage.mount).not.toHaveBeenCalled();
  document.querySelector('[data-action="retry-loyalty-page"]').click();await flush();
  expect(loadedScripts.filter(name=>name==='loyalty-page.js')).toHaveLength(2);expect(loyaltyPage.mount).toHaveBeenCalledTimes(1);expect(loyaltyPage.activate).toHaveBeenCalledTimes(1);
});
