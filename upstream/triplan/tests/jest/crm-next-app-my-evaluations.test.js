// « Mes évaluations » (#649) in the CRM Next shell: /CRM/my-evaluations loads its own list instead of the placeholder, a row
// opens a read-only anonymous record read from `detail` (no lease, no header menu), and the list's reread keeps open records
// current and closes those no longer listed.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
const KEY='a'.repeat(64),OTHER='b'.repeat(64);
const row=(key,extra={})=>({key,trip:'Test — Voyage '+key[0],date:'06/12/2026',date_key:'2026-12-06',source_label:'CRM',item_type_label:'Voyage en groupe',accompagnateurs:'Test Accompagnateur',ignored:false,kpi_status:'Incluse',
  answers:[{key:'score_globale',label:'Note globale',type:'rating',value:'9',not_applicable:false,not_applicable_label:''}],...extra});
let listeners,loadedScripts,leadApi,myPage,pageAdapter,requests,listing;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/my-evaluations',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];requests=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-my-token';
  for(const name of ['PrototypeMyEvaluationsPage','PrototypeMyEvaluations','TriplanNextMyEvaluations'])delete window[name];
  listing={rows:[row(KEY),row(OTHER)]};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{const values=Object.fromEntries(body);requests.push(values);
    const data=values.operation==='list'?JSON.parse(JSON.stringify(listing)):JSON.parse(JSON.stringify(listing.rows.find(item=>item.key===values.key)||null));
    return data?{ok:true,status:200,json:async()=>({success:true,data})}:{ok:false,status:404,json:async()=>({success:false,data:{message:'Évaluation indisponible.'}})};});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The list page is a stand-in: it reads the real source and hands the rows to the application, as my-evaluations-page.js does.
  const listed=async()=>{const result=await window.TriplanNextMyEvaluations.list();pageAdapter.listed(result.rows);return true;};
  myPage={mount:jest.fn(adapter=>{pageAdapter=adapter;}),activate:jest.fn(listed),reload:jest.fn(listed),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),hasPending:()=>false,hasDraft:()=>false};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='my-evaluations-page.js')window.PrototypeMyEvaluationsPage=myPage;else window.eval(read(name));
    node.onload();
  });
});
async function boot(){
  window.TriplanNextConfig={...window.TriplanNextConfig,user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['my-evaluations'],baseUrl:'http://localhost/CRM/',route:{page:'my-evaluations',pipeline:'groupTrip',query:{},title:'Mes évaluations'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own list in the split layout instead of the placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['my-evaluations-data.js','my-evaluations.js','my-evaluations-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['evaluations.css','my-evaluations.css']));
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('my-evaluations',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('.list-pane #my-evaluations-page')).not.toBeNull();
  expect(myPage.mount).toHaveBeenCalledTimes(1);expect(myPage.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(myPage.mount.mock.calls[0][0]).sort()).toEqual(['listed','modal','notice','open']);
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await window.TriplanNextApp.refresh();expect(myPage.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();expect(myPage.filters).toHaveBeenCalledTimes(1);
});

test('a row opens the anonymous record read from `detail`, without a lease or header menu',async()=>{
  await boot();
  await pageAdapter.open(KEY);await flush();
  expect(window.CrmNextWorkspace.opened()).toEqual(['my-evaluation:'+KEY]);
  expect(requests.filter(values=>values.operation==='detail')).toEqual([{action:'triplan_my_evaluations',operation:'detail',key:KEY,nonce:'n0nce'}]);
  const content=document.querySelector('#record-content');
  expect(content.querySelector('.my-evaluation-workspace #record-name').textContent).toBe('Test — Voyage a');
  expect(content.querySelectorAll('[data-context-header],button,a')).toHaveLength(0);expect(leadApi.presence).not.toHaveBeenCalled();
  // No header menu, so no « Copier l’identifiant » of the key.
  expect(window.CrmNextHost.spec('my-evaluation')).toMatchObject({textId:true});expect(window.CrmNextHost.spec('my-evaluation').headerMenu).toBeUndefined();
});

test('the list reread repaints an open record and closes one no longer listed',async()=>{
  await boot();
  await pageAdapter.open(OTHER);await flush();await pageAdapter.open(KEY);await flush();
  listing.rows[0]={...listing.rows[0],ignored:true,kpi_status:'Ignorée'};await myPage.reload();await flush();
  expect(document.querySelector('#record-content .status-cell').textContent).toBe('Ignorée dans les KPIs');
  // The assignment was removed: the evaluation leaves the list and its tab closes.
  listing.rows=[listing.rows[0]];await myPage.reload();await flush();
  expect(window.CrmNextWorkspace.opened()).toEqual(['my-evaluation:'+KEY]);
  expect(document.querySelector('#toast').textContent).toBe('Une évaluation n’est plus disponible : son onglet est fermé.');
  expect(requests.filter(values=>values.operation==='detail')).toHaveLength(2);
});
