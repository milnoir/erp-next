// « Évaluations équipe » (#648) in the CRM Next shell: /CRM/team-evaluations loads its own list instead of the placeholder,
// ?evaluation_id= opens the evaluation's record (no lease), the list's reread keeps open records current, and
// « Rappel WhatsApp » is the edition's resend limited to the member.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
const row=(id,state,extra={})=>({id,edition_id:3006,edition:'Test — Atlas · 02/11/2026',member:'Test Membre '+id,user_id:8001,version:'v'+id,url:'',state,form:{questions:[{name:'team_score',label:'Note globale',type:'rating',scope:'general',enabled:true}]},
  answers:{team_score:'9'},providers:[],drivers:[],scores:{},driver_scores:{},provider_answers:{},driver_answers:{},ignored:false,ignored_providers:[],ignored_drivers:[],submitted_at:1793440800,messages:{},...extra});
let listeners,loadedScripts,leadApi,teamPage,pageAdapter,requests,listing,resend;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/team-evaluations',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];requests=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-team-token';
  for(const name of ['PrototypeTeamEvaluationsPage','PrototypeTeamEvaluations','TriplanNextTeamEvaluations','TriplanNextEditionRecordActions','TriplanNextEditions'])delete window[name];
  listing={rows:[row(7713,'submitted'),row(7711,'pending',{submitted_at:0,answers:{}})],can_moderate:true};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{const values=Object.fromEntries(body);requests.push(values);
    const data=values.operation==='list'?JSON.parse(JSON.stringify(listing)):values.operation==='delete'?{deleted:true}:{};return {ok:true,status:200,json:async()=>({success:true,data})};});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The list page is a stand-in: it reads the real source and hands the rows to the application, as team-evaluations-page.js does.
  teamPage={mount:jest.fn(adapter=>{pageAdapter=adapter;}),activate:jest.fn(async()=>{const result=await window.TriplanNextTeamEvaluations.list();pageAdapter.listed(result.rows);return true;}),
    reload:jest.fn(async()=>{const result=await window.TriplanNextTeamEvaluations.list();pageAdapter.listed(result.rows);return true;}),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),update:jest.fn(),drop:jest.fn(),hasPending:jest.fn(()=>false),hasDraft:()=>false};
  resend=jest.fn(async()=>true);
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='team-evaluations-page.js')window.PrototypeTeamEvaluationsPage=teamPage;
    else if(['team-evaluations-data.js','team-evaluations.js'].includes(name))window.eval(read(name));
    else if(name==='edition-data.js')window.TriplanNextEditions={};
    else if(name==='edition-record-actions.js')window.TriplanNextEditionRecordActions={resendEvaluation:resend};
    node.onload();
  });
});
async function boot(query={}){
  window.TriplanNextConfig={...window.TriplanNextConfig,user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','team-evaluations'],baseUrl:'http://localhost/CRM/',route:{page:'team-evaluations',pipeline:'groupTrip',query,title:'Évaluations équipe'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own list in the split layout instead of the placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['team-evaluations-data.js','team-evaluations.js','team-evaluations-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('team-evaluations.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('team-evaluations',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('.list-pane #team-evaluations-page')).not.toBeNull();
  expect(teamPage.mount).toHaveBeenCalledTimes(1);expect(teamPage.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(teamPage.mount.mock.calls[0][0]).sort()).toEqual(['listed','modal','notice','open','openEdition','remind','removed']);
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await window.TriplanNextApp.refresh();expect(teamPage.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();expect(teamPage.filters).toHaveBeenCalledTimes(1);
  teamPage.hasPending.mockReturnValue(true);const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
});

test('?evaluation_id= opens the record from the list read, without a lease; the list keeps it current',async()=>{
  await boot({evaluation_id:'7713'});
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('team-evaluations',{hasTabs:true});
  expect(document.querySelector('[data-tab-id="team-evaluation:7713"]')).not.toBeNull();
  expect(document.querySelector('#record-content .team-evaluation-workspace #record-name').textContent).toBe('Test Membre 7713');
  expect(document.querySelector('#record-content .identity-actions [data-context-header]')).not.toBeNull();
  // The record reuses the list the page just read; no presence lease is asked.
  expect(requests.filter(values=>values.operation==='list')).toHaveLength(1);expect(leadApi.presence).not.toHaveBeenCalled();
  listing.rows[0]={...listing.rows[0],ignored:true,version:'v2'};await teamPage.reload();await flush();
  expect(document.querySelector('[data-team-evaluation-block="scores"] li').textContent).toBe('Évaluation entièreIgnorée');
});

test('« Rappel WhatsApp » loads the edition actions and sends to the member only, then reads the list again',async()=>{
  await boot();
  await pageAdapter.remind({id:7711,edition_id:3006,user_id:8001});await flush();
  expect(loadedScripts.slice(3)).toEqual(['edition-data.js','edition-record-actions.js']);
  expect(resend).toHaveBeenCalledWith(3006,expect.objectContaining({member:8001,notify:expect.any(Function)}));
  expect(teamPage.reload).toHaveBeenCalledWith({quiet:false});
  resend.mockResolvedValueOnce(false);teamPage.reload.mockClear();await pageAdapter.remind({id:7711,edition_id:3006,user_id:8001});await flush();
  expect(teamPage.reload).not.toHaveBeenCalled();
});

test('a record deleted from its menu closes its tab and leaves the list; one deleted from the list closes its tab',async()=>{
  await boot({evaluation_id:'7713'});
  await window.CrmNextHost.spec('team-evaluation').run({key:'team-evaluation:7713',action:'delete'});await flush();
  expect(requests.find(values=>values.operation==='delete')).toMatchObject({id:'7713',payload:'{"version":"v7713"}'});
  expect(window.CrmNextWorkspace.opened()).toEqual([]);expect(teamPage.drop).toHaveBeenCalledWith(7713);
  await window.CrmNextWorkspace.open(7711,'team-evaluation');await flush();expect(window.CrmNextWorkspace.opened()).toEqual(['team-evaluation:7711']);
  pageAdapter.removed(7711);await flush();expect(window.CrmNextWorkspace.opened()).toEqual([]);
});
