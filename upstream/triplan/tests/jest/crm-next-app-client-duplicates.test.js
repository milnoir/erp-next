// « Doublons clients » (#638) in the CRM Next shell: /CRM/client-duplicates mounts its full-width page instead of the placeholder.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,duplicates,failures;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/client-duplicates',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];failures=0;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-duplicates-token';
  delete window.TriplanNextClientDuplicates;
  window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  duplicates={mount:jest.fn(host=>{if(failures){failures--;throw new Error('Module indisponible.');}host.innerHTML='<div class="dry-page"></div>';return {ready:Promise.resolve(),reload:jest.fn(),hasPending:jest.fn(()=>false),destroy:jest.fn()};})};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='client-duplicates-page.js')window.TriplanNextClientDuplicates=duplicates;
    node.onload();
  });
});
async function boot(){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','client-duplicates'],baseUrl:'http://localhost/CRM/',route:{page:'client-duplicates',pipeline:'groupTrip',query:{},title:'Doublons clients'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;delete window.TriplanNextClientDuplicates;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page mounts full width with the merge builder styles and scrolls on its own',async()=>{
  await boot();
  const host=document.querySelector('#dashboards-page');
  expect(loadedScripts).toEqual(['client-duplicates-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['contact-extras.css','client-duplicates.css']));
  expect(read('client-duplicates.css')).toMatch(/\.dry-page \{[^}]*height:100%;[^}]*overflow:auto/);
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(host.hidden).toBe(false);expect(host.getAttribute('aria-label')).toBe('Doublons clients');
  expect(duplicates.mount).toHaveBeenCalledWith(host,{notice:expect.any(Function)});
  expect(document.querySelector('.skip-link').textContent).toBe('Aller aux doublons clients');
  expect(document.querySelector('#global-search').disabled).toBe(true);
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(window.TriplanNextData.list).not.toHaveBeenCalled();
  // Only a write in flight warns before leaving.
  const page=duplicates.mount.mock.results[0].value;
  const quiet=new Event('beforeunload',{cancelable:true});window.dispatchEvent(quiet);expect(quiet.defaultPrevented).toBe(false);
  page.hasPending.mockReturnValue(true);
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('a module that fails to start offers a retry that does not reach the unwired action',async()=>{
  failures=1;await boot();
  const host=document.querySelector('#dashboards-page');
  expect(host.textContent).toContain('Doublons clients indisponibles');
  host.querySelector('[data-action="retry-client-duplicates"]').click();await flush();
  expect(duplicates.mount).toHaveBeenCalledTimes(2);expect(host.querySelector('.dry-page')).not.toBeNull();
  expect(document.querySelector('#toast').textContent).not.toContain('Action en cours de raccordement');
});
