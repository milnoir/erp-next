// « Coûts & publicités » (#651) in the CRM Next shell: /CRM/dashboard-marketing-costs mounts the costs page full width with
// the server's rights (TriplanNextConfig.adCosts), not the dashboards module or the placeholder; the refresh rereads it.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,loadedScripts,costs,mountFailures;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/dashboard-marketing-costs',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00Z'));listeners=[];loadedScripts=[];mountFailures=0;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-costs-token';
  for(const name of ['PrototypeAdCostsPage','TriplanNextAdCosts','PrototypeDashboards'])delete window[name];
  window.fetch=jest.fn(async()=>({ok:true,status:200,json:async()=>({success:true,data:{}})}));
  const leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The campaign rows load with the shell (#1238); the costs data file reads its amount formats.
  window.eval(read('ad-costs-campaigns.js'));
  // The costs page is a stand-in that records how the shell mounts it; its own behaviour is crm-next-ad-costs.test.js.
  costs={mount:jest.fn(()=>{if(mountFailures>0){mountFailures--;throw Error('Coûts indisponibles.');}return {ready:Promise.resolve(),reload:jest.fn(async()=>{}),destroy:jest.fn()};})};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='ad-costs-page.js')window.PrototypeAdCostsPage=costs;else window.eval(read(name));
    node.onload();
  });
});
async function boot(extra={}){
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce',user:{id:9,name:'Admin',initials:'A'},canManageRecords:true,allowedPages:['dashboard-marketing','dashboard-marketing-costs'],baseUrl:'http://localhost/CRM/',
    route:{page:'dashboard-marketing-costs',pipeline:'groupTrip',query:{},title:'Coûts & publicités'},navigation:{desktop:[]},creationTypes:{},
    dashboards:{pages:[{key:'marketing',page:'dashboard-marketing',label:'Marketing'}]},adCosts:{canEdit:true,destinations:[{value:101,label:'Test — Toubkal'}]},...extra};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);for(const name of ['CrmCreate','TriplanRowContextMenu','CrmConfirm'])delete window[name];document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page mounts full width with the server rights and a back link to the marketing dashboard',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['ad-costs-data.js','ad-costs-page.js']);expect(window.PrototypeDashboards).toBeUndefined();
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('ad-costs.css');
  const host=document.querySelector('#dashboards-page');
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(host.hidden).toBe(false);expect(host.getAttribute('aria-label')).toBe('Coûts & publicités');
  expect(document.querySelector('.skip-link').textContent).toBe('Aller aux coûts et publicités');expect(document.querySelector('#global-search').disabled).toBe(true);
  expect(costs.mount).toHaveBeenCalledTimes(1);const [target,options]=costs.mount.mock.calls[0];
  expect(target).toBe(host);expect(options).toMatchObject({canEdit:true,destinations:[{value:101,label:'Test — Toubkal'}],dashboardUrl:'http://localhost/CRM/dashboard-marketing'});
  await options.confirm({title:'Supprimer cette dépense ?'});expect(window.CrmConfirm.open).toHaveBeenCalledWith({title:'Supprimer cette dépense ?'});
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();
  const page=costs.mount.mock.results[0].value;await window.TriplanNextApp.refresh();expect(page.reload).toHaveBeenCalledTimes(1);
});

test('without the marketing dashboard there is no back link; a failed mount offers a retry',async()=>{
  mountFailures=1;await boot({allowedPages:['dashboard-marketing-costs'],adCosts:{canEdit:false,destinations:[]}});
  const host=document.querySelector('#dashboards-page');
  expect(host.textContent).toContain('Coûts & publicités indisponibles');expect(host.textContent).toContain('Coûts indisponibles.');
  host.querySelector('[data-action="retry-ad-costs"]').click();await flush();
  expect(costs.mount).toHaveBeenCalledTimes(2);expect(costs.mount.mock.calls[1][1]).toMatchObject({canEdit:false,dashboardUrl:''});
});
