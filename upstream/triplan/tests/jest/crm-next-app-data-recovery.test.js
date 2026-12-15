// « Sources explicites » (#635) and « Migrations & corrections techniques » (#668) in the CRM Next shell: each route mounts its full-width page.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,sources,recovery,failures,route='explicit-sources';

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/'+route,pathname:'/CRM/'+route,search:'',hash:'',replace:jest.fn(),origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];failures=0;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-duplicates-token';
  delete window.TriplanNextExplicitSources;delete window.TriplanNextDataRecovery;delete window.TriplanNextRecoveryEvaluations;window.CrmConfirm={open:jest.fn(async()=>true)};
  window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  const module=()=>({mount:jest.fn(host=>{if(failures){failures--;throw new Error('Module indisponible.');}host.innerHTML='<div class="dry-page"></div>';return {ready:Promise.resolve(),hasPending:jest.fn(()=>false),destroy:jest.fn()};})});
  sources=module();recovery=module();
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='explicit-sources-page.js')window.TriplanNextExplicitSources=sources;if(name==='data-recovery-evaluations.js')window.TriplanNextRecoveryEvaluations={};if(name==='data-recovery-page.js')window.TriplanNextDataRecovery=recovery;
    node.onload();
  });
});
async function boot(page,title,extra={}){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads',page,'whatsapp'],baseUrl:'http://localhost/CRM/',route:{page,pipeline:'groupTrip',query:{},title},navigation:{desktop:[]},creationTypes:{},...extra};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.CrmConfirm;delete window.TriplanRowContextMenu;delete window.TriplanNextExplicitSources;delete window.TriplanNextDataRecovery;delete window.TriplanNextRecoveryEvaluations;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();route='explicit-sources';});

test('« Sources explicites » mounts full width with the DRY styles and warns only while a batch is in flight',async()=>{
  await boot('explicit-sources','Sources explicites');
  const host=document.querySelector('#dashboards-page');
  expect(loadedScripts).toEqual(['explicit-sources-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['client-duplicates.css','data-recovery.css']));
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(host.hidden).toBe(false);expect(host.getAttribute('aria-label')).toBe('Sources explicites');
  expect(sources.mount).toHaveBeenCalledWith(host,{notice:expect.any(Function)});
  expect(document.querySelector('.skip-link').textContent).toBe('Aller aux sources explicites');
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(window.TriplanNextData.list).not.toHaveBeenCalled();
  const page=sources.mount.mock.results[0].value;
  const quiet=new Event('beforeunload',{cancelable:true});window.dispatchEvent(quiet);expect(quiet.defaultPrevented).toBe(false);
  page.hasPending.mockReturnValue(true);
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('« Migrations & corrections techniques » loads the evaluation tools first and passes the administrator flag',async()=>{
  route='data-recovery';
  await boot('data-recovery','Migrations & corrections techniques',{dataRecovery:{admin:true}});
  const host=document.querySelector('#dashboards-page');
  expect(loadedScripts).toEqual(['data-recovery-evaluations.js','data-recovery-page.js']);
  expect(host.getAttribute('aria-label')).toBe('Migrations & corrections techniques');
  expect(recovery.mount).toHaveBeenCalledWith(host,{admin:true,baseUrl:'http://localhost/CRM/',allowedPages:['leads','data-recovery','whatsapp'],notice:expect.any(Function),confirm:expect.any(Function)});
  recovery.mount.mock.calls[0][1].confirm({title:'Test'});
  expect(window.CrmConfirm.open).toHaveBeenCalledWith({title:'Test'});
  const page=recovery.mount.mock.results[0].value;page.hasPending.mockReturnValue(true);
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('a module that fails to start offers a retry that does not reach the unwired action',async()=>{
  failures=1;route='data-recovery';await boot('data-recovery','Migrations & corrections techniques');
  const host=document.querySelector('#dashboards-page');
  expect(host.textContent).toContain('Migrations & corrections techniques indisponibles');
  host.querySelector('[data-action="retry-data-recovery"]').click();await flush();
  expect(recovery.mount).toHaveBeenCalledTimes(2);expect(host.querySelector('.dry-page')).not.toBeNull();
  expect(document.querySelector('#toast').textContent).not.toContain('Action en cours de raccordement');
});
