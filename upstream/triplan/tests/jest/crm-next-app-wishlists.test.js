// « Favoris clients » (#923) in the CRM Next shell: lazy assets, split layout, contact and lead tabs, search and refresh.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,loadedScripts,leadApi,wishlists,searchProvider;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/wishlists',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loadedScripts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-wishlist-token';
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  delete window.PrototypeWishlistPage;
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(async()=>{throw Error('Test : lead non simulé.');}),contact:jest.fn(async()=>{throw Error('Test : contact non simulé.');}),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  wishlists={mount:jest.fn(),activate:jest.fn(async()=>true),deactivate:jest.fn(()=>true),reload:jest.fn(async()=>true),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(async()=>[{id:941,title:'Salma Idrissi'}])};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='wishlist-page.js')window.PrototypeWishlistPage=wishlists;
    node.onload();
  });
});
async function boot(){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['wishlists','leads','contacts'],baseUrl:'http://localhost/CRM/',route:{page:'wishlists',pipeline:'group',query:{},title:'Favoris clients'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  const setSearch=window.PrototypeShell.setSearchProvider;window.PrototypeShell.setSearchProvider=(load,choose)=>{searchProvider={load,choose};return setSearch?.(load,choose);};
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own list in the split layout instead of the unavailable placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['wishlist-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('wishlists.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('wishlists',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('#wishlists-page')).not.toBeNull();
  expect(wishlists.mount).toHaveBeenCalledTimes(1);expect(wishlists.activate).toHaveBeenCalledTimes(1);
  expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').placeholder).toBe('Rechercher un favori…');
});

test('a client opens its contact and a trip opens its lead in this page; search opens contacts',async()=>{
  await boot();
  const adapter=wishlists.mount.mock.calls[0][0];
  await adapter.openContact(941);await flush();expect(leadApi.contact).toHaveBeenCalledWith(941);
  await adapter.openLead(5001);await flush();expect(leadApi.lead).toHaveBeenCalledWith(5001);
  expect(await searchProvider.load('Salma')).toEqual([{id:941,title:'Salma Idrissi'}]);expect(wishlists.search).toHaveBeenCalledWith('Salma');
  leadApi.contact.mockClear();searchProvider.choose(941);await flush();expect(leadApi.contact).toHaveBeenCalledWith(941);
});

test('refresh and the record-tab highlight reach the page',async()=>{
  await boot();
  await window.TriplanNextApp.refresh();expect(wishlists.reload).toHaveBeenCalledWith({quiet:false});
  expect(wishlists.selected).toHaveBeenCalled();
});
