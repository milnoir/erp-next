// « Demandes de blacklist » (#634) in the CRM Next shell: /CRM/blacklist-requests loads its own list instead of the placeholder.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,leadApi,blacklist;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/blacklist-requests',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-blacklist-token';
  delete window.PrototypeBlacklistRequestsPage;
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  blacklist={mount:jest.fn(),activate:jest.fn(async()=>true),deactivate:jest.fn(()=>true),reload:jest.fn(async()=>true),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),hasPending:jest.fn(()=>false),hasDraft:()=>false};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='blacklist-requests-page.js')window.PrototypeBlacklistRequestsPage=blacklist;
    node.onload();
  });
});
async function boot(page='blacklist-requests'){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','contacts','blacklist-requests'],baseUrl:'http://localhost/CRM/',route:{page,pipeline:'groupTrip',query:{},title:'Demandes de blacklist'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own list in the split layout instead of the placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['blacklist-requests-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('blacklist-requests.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('blacklist-requests',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('#blacklist-requests-page')).not.toBeNull();
  expect(blacklist.mount).toHaveBeenCalledTimes(1);expect(blacklist.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(blacklist.mount.mock.calls[0][0]).sort()).toEqual(['modal','notice','openContact','openEdition']);
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
});

test('refresh, the filter sheet and a pending decision reach the page',async()=>{
  await boot();
  await window.TriplanNextApp.refresh();expect(blacklist.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();
  expect(blacklist.filters).toHaveBeenCalledTimes(1);
  blacklist.hasPending.mockReturnValue(true);const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(true);
});
