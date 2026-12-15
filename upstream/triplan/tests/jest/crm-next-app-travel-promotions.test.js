// « Codes promo » (#653) in the CRM Next shell: /CRM/travel-promotions loads its own list instead of the placeholder,
// ?promotion_id= opens the code's record (no lease), the list's reread keeps open codes current, and a change in a
// record updates its row.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
const code=(id,extra={})=>({id,name:'Test — Code '+id,code:'TEST-'+id,type:'percent',value:10,scope:'both',start_date:'',end_date:'',usage_limit:0,usage_count:3,
  first_order_only:false,card_only:false,active:true,archived:false,state:'active',legacy:false,version:'v'+id,...extra});
let listeners,loadedScripts,leadApi,promotionsPage,pageAdapter,requests,listing,heartbeats,failPage;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/travel-promotions',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00Z'));listeners=[];loadedScripts=[];requests=[];heartbeats=[];failPage=false;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-promotion-token';
  for(const name of ['PrototypeTravelPromotionsPage','PrototypeTravelPromotion','TriplanNextTravelPromotions'])delete window[name];
  listing={records:[code(7101),code(7102,{name:'Test — Week-end',type:'flat',value:150})],stats:{total:2,active:2,scheduled:0,used:6},scopes:{both:'Voyages de groupe et activités'},loyalty:false};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};
  // triplan_travel_promotions, as TravelPromotionRequests answers it.
  window.TriplanNextActions={request:jest.fn(async(action,values)=>{requests.push({action,...values});
    if(values.operation==='list')return JSON.parse(JSON.stringify(listing));
    const found=listing.records.find(row=>row.id===Number(values.id));
    return {record:values.operation==='archive'?{...found,active:false,archived:true,state:'archived',version:'v-archived'}:{...found,name:values.promotion_name,version:'v-saved'}};})};
  window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The list page is a stand-in: it reads the real source and hands the codes to the application, as travel-promotions-page.js does.
  const listed=async()=>{const result=await window.TriplanNextTravelPromotions.list();pageAdapter.listed(result.records);return true;};
  promotionsPage={mount:jest.fn(adapter=>{pageAdapter=adapter;}),activate:jest.fn(listed),reload:jest.fn(listed),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),update:jest.fn(),
    hasPending:jest.fn(()=>false),hasDraft:jest.fn(()=>false)};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='travel-promotions-page.js'&&failPage){failPage=false;Promise.resolve().then(()=>node.onerror());return;}
    if(name==='travel-promotions-page.js')window.PrototypeTravelPromotionsPage=promotionsPage;
    else if(['travel-promotions-data.js','travel-promotions.js'].includes(name))window.eval(read(name));
    node.onload();
  });
});
async function boot(query={}){
  window.TriplanNextConfig={...window.TriplanNextConfig,user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','travel-promotions'],baseUrl:'http://localhost/CRM/',route:{page:'travel-promotions',pipeline:'groupTrip',query,title:'Codes promo'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const watch=window.TriplanNextEditor.watchHeartbeat;window.TriplanNextEditor.watchHeartbeat=callback=>{heartbeats.push(callback);return watch?.(callback);};
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;
  delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own list in the split layout instead of the placeholder',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['travel-promotions-data.js','travel-promotions.js','travel-promotions-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('travel-promotions.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('travel-promotions',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('.list-pane #travel-promotions-page')).not.toBeNull();expect(document.querySelector('.skip-link').textContent).toBe('Aller aux codes promo');
  expect(promotionsPage.mount).toHaveBeenCalledTimes(1);expect(promotionsPage.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(pageAdapter).sort()).toEqual(['changed','listed','modal','notice','open']);
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await window.TriplanNextApp.refresh();expect(promotionsPage.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();expect(promotionsPage.filters).toHaveBeenCalledTimes(1);
  // A pending archive or an open « Nouveau code » keeps the browser from leaving.
  for(const guard of ['hasPending','hasDraft']){promotionsPage[guard].mockReturnValue(true);const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);promotionsPage[guard].mockReturnValue(false);}
});

test('?promotion_id= opens the record from the list read, without a lease; the list keeps it current',async()=>{
  await boot({promotion_id:'7101'});
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('travel-promotions',{hasTabs:true});
  expect(document.querySelector('[data-tab-id="promotion:7101"]')).not.toBeNull();
  expect(document.querySelector('#record-content .promotion-workspace #record-name').textContent).toBe('Test — Code 7101');
  expect(document.querySelector('#record-content .identity-actions [data-context-header]')).not.toBeNull();
  expect(requests.filter(values=>values.operation==='list')).toHaveLength(1);expect(leadApi.presence).not.toHaveBeenCalled();
  expect(promotionsPage.selected).toHaveBeenLastCalledWith('promotion:7101',['promotion:7101']);
  listing.records[0]={...listing.records[0],name:'Test — Renommé ailleurs',version:'v2'};await promotionsPage.reload();await flush();
  expect(document.querySelector('#record-content #record-name').textContent).toBe('Test — Renommé ailleurs');
  // A code changed on the list (an archive) reaches its open record.
  pageAdapter.changed({...window.TriplanNextTravelPromotions.model(listing.records[0]),state:'archived',archived:true,active:false,version:'v3'});await flush();
  expect(document.querySelector('#record-content .promotion-identity .status-cell').textContent).toBe('Archivé');
});

test('a code saved or archived in its record updates its row and its menu',async()=>{
  await boot({promotion_id:'7101'});
  const host=window.CrmNextHost,spec=host.spec('promotion');
  expect(spec.actions(window.CrmNextWorkspace.record('promotion:7101')).map(item=>item.action)).toEqual(['edit','copy','refresh','archive']);
  document.querySelector('[data-promotion-edit="code"]').click();
  const form=document.querySelector('[data-promotion-form]');form.querySelector('[name="promotion_name"]').value='Test — Nouveau nom';
  document.querySelector('[data-promotion-save]').click();await flush();
  expect(requests.at(-1)).toMatchObject({operation:'save',id:'7101',version:'v7101',promotion_name:'Test — Nouveau nom'});
  expect(promotionsPage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:7101,name:'Test — Nouveau nom',version:'v-saved'}));
  await spec.run({key:'promotion:7101',action:'archive'});await flush();
  expect(requests.at(-1)).toEqual({action:'triplan_travel_promotions',operation:'archive',id:'7101',version:'v-saved'});
  expect(promotionsPage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:7101,archived:true}));
  expect(spec.actions(window.CrmNextWorkspace.record('promotion:7101')).map(item=>item.action)).not.toContain('archive');
  await pageAdapter.open(7102);await flush();expect(window.CrmNextWorkspace.opened()).toEqual(['promotion:7101','promotion:7102']);
});

test('the list is read again quietly by the heartbeat, at most every 30 seconds; a failed load offers a retry',async()=>{
  await boot();
  const beat=heartbeats.at(-1);await beat();expect(promotionsPage.reload).toHaveBeenLastCalledWith({quiet:true});
  promotionsPage.reload.mockClear();await beat();expect(promotionsPage.reload).not.toHaveBeenCalled();
  jest.advanceTimersByTime(30001);await beat();expect(promotionsPage.reload).toHaveBeenCalledWith({quiet:true});
});

test('a page that fails to load offers a retry that loads it again',async()=>{
  failPage=true;await boot();
  expect(document.querySelector('#travel-promotions-page').textContent).toContain('Codes promo indisponibles');expect(promotionsPage.mount).not.toHaveBeenCalled();
  document.querySelector('[data-action="retry-travel-promotions-page"]').click();await flush();
  expect(loadedScripts.filter(name=>name==='travel-promotions-page.js')).toHaveLength(2);expect(promotionsPage.mount).toHaveBeenCalledTimes(1);
});
