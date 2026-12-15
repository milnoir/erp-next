// « Historique des fiches » (#668) in the CRM Next shell: the route mounts its full-width page with the record types, the
// administrator flag and the page styles, and warns before leaving while a restore is in flight.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,history,failures;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/object-history',pathname:'/CRM/object-history',search:'',hash:'',replace:jest.fn(),origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];failures=0;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-history-token';
  delete window.TriplanNextObjectHistory;window.CrmConfirm={open:jest.fn(async()=>true)};
  window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  history={mount:jest.fn(host=>{if(failures){failures--;throw new Error('Module indisponible.');}host.innerHTML='<div class="oh-page"></div>';return {ready:Promise.resolve(),hasPending:jest.fn(()=>false),destroy:jest.fn()};})};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='object-history-page.js')window.TriplanNextObjectHistory=history;
    node.onload();
  });
});
async function boot(extra={}){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','object-history','whatsapp'],baseUrl:'http://localhost/CRM/',route:{page:'object-history',pipeline:'groupTrip',query:{},title:'Historique des fiches'},navigation:{desktop:[]},creationTypes:{},...extra};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.CrmConfirm;delete window.TriplanRowContextMenu;delete window.TriplanNextObjectHistory;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('« Historique des fiches » mounts full width with the record types and the administrator flag',async()=>{
  await boot({canViewRevisions:true,objectHistory:{types:{lead:'Lead'},captureError:true}});
  const host=document.querySelector('#dashboards-page');
  expect(loadedScripts).toEqual(['object-history-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['analytics-loaders.css','object-history.css']));
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(host.hidden).toBe(false);expect(host.getAttribute('aria-label')).toBe('Historique des fiches');
  expect(history.mount).toHaveBeenCalledWith(host,{types:{lead:'Lead'},captureError:true,canView:true,notice:expect.any(Function)});
  expect(document.querySelector('.skip-link').textContent).toBe('Aller à l’historique des fiches');
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(window.TriplanNextData.list).not.toHaveBeenCalled();
  const page=history.mount.mock.results[0].value;
  const quiet=new Event('beforeunload',{cancelable:true});window.dispatchEvent(quiet);expect(quiet.defaultPrevented).toBe(false);
  page.hasPending.mockReturnValue(true);
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('without the revisions right the page is told so',async()=>{
  await boot({objectHistory:{types:{},captureError:false}});
  expect(history.mount.mock.calls[0][1]).toEqual(expect.objectContaining({canView:false}));
});

test('a page that fails to start offers a retry that does not reach the unwired action',async()=>{
  failures=1;await boot({canViewRevisions:true});
  const host=document.querySelector('#dashboards-page');
  expect(host.textContent).toContain('Historique des fiches indisponible');
  host.querySelector('[data-action="retry-object-history"]').click();await flush();
  expect(history.mount).toHaveBeenCalledTimes(2);expect(host.querySelector('.oh-page')).not.toBeNull();
  expect(document.querySelector('#toast').textContent).not.toContain('Action en cours de raccordement');
});
