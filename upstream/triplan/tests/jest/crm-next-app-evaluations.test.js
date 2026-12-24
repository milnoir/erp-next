const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
let evaluation,evaluationApi,evaluationPageAdapter,dashboardMount,dashboardActivate;
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,editionApi,destinationApi,destination,pageAdapter,destinationPageAdapter,commentMounts,inline,edition,leadApi,loadedScripts,collectionBusy,collectionHeartbeats;
const lead=()=>({id:41,contactId:7,name:'Voyageuse réelle',firstName:'Voyageuse',lastName:'Réelle',pipeline:'group',trip:'Atlas',date:'2027-03-22',editionId:99,departure:'Rabat',statusSlug:'new',status:'Non traité',paymentSlug:'unpaid',paymentLabel:'Non payé',phone:'+212600000000',email:'test@example.test',gender:'Femme',familySize:1,messages:[],transactions:[],additional:{},metadata:{},note:'Note conservée',revisions:{41:1,7:1}});

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];commentMounts=[];loadedScripts=[];collectionBusy=false;collectionHeartbeats=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new Event('close'));};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=> 'integration-edition-token';
  window.structuredClone=clone;
  for(const name of ['PrototypeEditionPage','PrototypeEditionEditor','PrototypeEditions','TriplanNextEditionSettings','TriplanNextPayments','TriplanNextActions','PrototypeDestinations','TriplanNextDestinations','PrototypeDestinationPage','CrmBookingFormBuilder','TriplanNextEvaluations','PrototypeEvaluations','PrototypeEvaluationPage','PrototypeDashboards'])delete window[name];
  edition={id:99,name:'Atlas',trip:'Atlas',date:'2027-03-22',start:'2027-03-22',end:'2027-03-24',statusCategory:'available',statusLabel:'En vente',onSale:true,published:true,places:24,reservations:12,confirmed:10,available:14,notes:'Organisation initiale',canManage:true,canEdit:true,canDelete:true,teamPlanning:{},customOptions:[],revisions:{99:1}};
  edition.featured=false;edition.destinationId=501;
  destination={id:501,name:'Destination Atlas',status:'publish',canManage:true,canEdit:true,version:'destination-v1',revisions:{501:1},editions:[{id:99,date:'2027-03-22',available:14}]};
  evaluation={id:120001,name:'Test évaluation',full_name:'Test évaluation',destination:'Atlas',date:'15 mars 2027',editionId:99,destinationId:501,leadId:41,canManage:true,canEdit:true,ignored:false,version:'evaluation-v1',revisions:{120001:1},survey_answers:[{name:'score_food',label:'Nourriture',type:'rating',value:'8',allow_not_applicable:true,not_applicable:false},{name:'pros_trip',label:'Points forts',type:'text',value:'Souvenir serveur'}]};
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:id===99?edition.revisions[99]:id===120001?evaluation.revisions[120001]:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(async()=>lead()),contact:jest.fn(async()=>({id:7,name:'Voyageuse réelle',types:['particulier'],revisions:{7:1}})),counts:async()=>({}),list:jest.fn(async()=>({rows:[lead()],total:1,filtered:1})),contactHistory:async()=>({leads:[]}),presence};
  editionApi={edition:jest.fn(async id=>Number(id)===100?{...clone(edition),id:100,name:'Sahara',revisions:{100:4}}:clone(edition)),list:jest.fn(async()=>[clone(edition)]),presence,travelers:jest.fn(async()=>({leads:[]})),request:jest.fn(),drivers:jest.fn(),publish:jest.fn(),context:jest.fn(async()=>({value:edition.onSale?'available':'unavailable',version:'edition-version-1'})),save:jest.fn(async(id,field,input)=>{edition={...edition,...(field==='status'?{onSale:input.value==='available',saleStatus:input.value,statusCategory:input.value}:{notes:input.value}),revisions:{99:2}};return {editions:[clone(edition)]};}),trashContext:jest.fn(async()=>({version:'trash-version'})),trash:jest.fn(),createLookup:jest.fn(),create:jest.fn(),settingsContext:jest.fn(async()=>({featured:edition.featured,affectedIds:[100],affectedEditions:[{id:100,title:'Sahara réel',date:'2027-03-20'}],version:'featured-version-1'})),saveSettings:jest.fn(async(id,patch)=>{edition={...edition,...patch,revisions:{99:2}};return {editions:[clone(edition)]};})};
  destinationApi={destination:jest.fn(async()=>clone(destination)),presence,saveSection:jest.fn()};
  const evaluationGet=jest.fn(async()=>clone(evaluation));
  evaluationApi={get:evaluationGet,evaluation:evaluationGet,presence,save:jest.fn(async(id,patch)=>{evaluation={...evaluation,ignored:patch.ignored,version:'evaluation-v2',revisions:{120001:2},survey_answers:evaluation.survey_answers.map(field=>field.name in patch.answers?{...field,value:patch.answers[field.name]??'',not_applicable:patch.answers[field.name]===null}:field)};return clone(evaluation);})};
  dashboardMount=jest.fn();dashboardActivate=jest.fn(async()=>{});
  window.TriplanNextData=leadApi;
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  let provider;window.PrototypeWorkspace={setProvider:jest.fn(async value=>{provider=value;await window.PrototypeWorkspace.reload();}),reload:jest.fn(async()=>{if(provider){const result=await provider.load({start:0,length:20});provider.onRows(result.rows);}}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  inline={enhance:jest.fn(async()=>{}),isEditing:jest.fn(()=>false),hasDraft:jest.fn(()=>false),hasPending:jest.fn(()=>false),close:jest.fn(()=>true)};
  window.TriplanNextComments={mount:jest.fn((host,record,options)=>{const entry={record,options,controller:{busy:()=>false,hasDraft:()=>false,detach:()=>true,resume:()=>{},destroy:()=>{},refresh:async()=>{},sync:next=>{entry.record=next;}}};commentMounts.push(entry);host.textContent='Conversation';return entry.controller;})};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='evaluation-data.js')window.TriplanNextEvaluations=evaluationApi;
    else if(name==='evaluations.js')window.eval(read(name));
    else if(name==='evaluations-page.js')window.PrototypeEvaluationPage={mount:adapter=>{evaluationPageAdapter=adapter;},activate:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(async()=>[clone(evaluation)]),filters:jest.fn()};
    else if(name==='dashboards.js')window.PrototypeDashboards={mount:dashboardMount,activate:dashboardActivate};
    else if(name==='edition-data.js')window.TriplanNextEditions=editionApi;
    else if(name==='editions.js')window.eval(read(name));
    else if(name==='edition-editor.js')window.PrototypeEditionEditor=inline;
    else if(name==='edition-page.js')window.PrototypeEditionPage={mount:adapter=>{pageAdapter=adapter;},activate:jest.fn(async()=>{pageAdapter.merge(await pageAdapter.list({}));}),selected:jest.fn(),refresh:jest.fn(),reload:jest.fn(async()=>{}),hasPending:()=>collectionBusy,hasDraft:()=>false,search:query=>pageAdapter.records().filter(row=>row.trip.includes(query)),filters:jest.fn(),create:jest.fn()};
    else if(name==='edition-settings.js')window.TriplanNextEditionSettings={open:jest.fn()};
    else if(name==='booking-form-builder.js')window.CrmBookingFormBuilder={open:jest.fn()};
    else if(name==='destination-data.js')window.TriplanNextDestinations=destinationApi;
    else if(name==='destination-page.js')window.PrototypeDestinationPage={mount:adapter=>{destinationPageAdapter=adapter;},activate:jest.fn(async()=>{}),selected:jest.fn(),invalidate:jest.fn(),reload:jest.fn(async()=>{}),hasPending:()=>collectionBusy,hasDraft:()=>false,search:jest.fn(()=>[destination]),filters:jest.fn(),create:jest.fn()};
    else if(['destination-photos.js','destination-editor.js','destination-catalogues.js','destinations.js'].includes(name))window.eval(read(name));
    node.onload();
  });
});
async function boot({page='evaluations',canManage=true,initial=true,query}={}){
  edition.canManage=canManage;edition.canEdit=canManage;evaluation.canManage=canManage;evaluation.canEdit=canManage;
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},dashboards:{pages:[['overview','dashboard','Vue d’ensemble'],['lead','dashboard-lead','Leads'],['sales','dashboard-sales','Ventes'],['marketing','dashboard-marketing','Marketing']].map(([key,page,label])=>({key,page,label})),context:['destinations','years']},canManageRecords:true,canCreateEditions:canManage,allowedPages:['dashboard','dashboard-lead','dashboard-sales','dashboard-marketing','evaluations','leads'],baseUrl:'http://localhost/CRM/',route:{page,pipeline:'group',query:initial?(page==='evaluations'?{evaluation_id:120001}:page==='editions'?{edition_id:99}:page==='destination'?{destination_id:501}:{lead_id:41}):{},title:page==='editions'?'Éditions':page==='destination'?'Destinations':'Leads'},navigation:{desktop:[]}};
  if(query)window.TriplanNextConfig.route.query=query;
  window.TriplanNextConfig.creationTypes=Object.fromEntries(['lead','contact','edition','destination'].map(kind=>[kind,{label:kind}]));
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  const watch=window.TriplanNextEditor.watchHeartbeat;window.TriplanNextEditor.watchHeartbeat=callback=>{collectionHeartbeats.push(callback);return watch(callback);};
  jest.spyOn(window.PrototypeShell,'setSearchProvider');
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;document.head.querySelectorAll('script,[data-next-edition-style]').forEach(node=>node.remove());document.body.replaceChildren();});
const click=selector=>document.querySelector(selector).click();
const answer=async value=>{const dialog=document.querySelector('.crm-confirm');expect(dialog).not.toBeNull();dialog.querySelector(value==='confirm'?'[data-confirm-yes]':'[data-confirm-no]').click();await flush();};

test('evaluation deep link lazily opens its typed workspace and acquires only its lease',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['evaluation-data.js','evaluations.js','evaluations-page.js']);
  expect(window.PrototypeEvaluationPage.activate).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-tab-id="evaluation:120001"]')).not.toBeNull();
  expect(document.querySelector('.evaluation-workspace')).not.toBeNull();
  expect(sessions.find(session=>session.kind==='evaluation').readOnly).toBe(false);
  expect(new Set(evaluationApi.presence.mock.calls.filter(([operation])=>operation==='acquire').map(([,input])=>input.object_id))).toEqual(new Set([120001]));
  expect(leadApi.lead).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('.save-bar').hidden).toBe(true);
});

test('evaluation section save carries only its own claim and retains null as not applicable',async()=>{
  await boot();click('[data-evaluation-edit="scores"]');
  const checkbox=document.querySelector('[data-evaluation-na="score_food"]');checkbox.checked=true;checkbox.dispatchEvent(new Event('change',{bubbles:true}));
  document.querySelector('[data-evaluation-form="scores"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(evaluationApi.save).toHaveBeenCalledWith(120001,{answers:{score_food:null},ignored:false,version:'evaluation-v1'},expect.objectContaining({claims:{120001:{token:'integration-edition-token',revision:1}}}));
  expect(evaluationApi.save).toHaveBeenCalledTimes(1);
  expect(document.querySelector('.evaluation-workspace').textContent).toContain('Non applicable');
  expect(window.PrototypeEvaluationPage.reload).toHaveBeenCalledWith({quiet:true});
  expect(leadApi.list).not.toHaveBeenCalled();
});

test('opening evaluation from a lead preserves its draft through related record tabs',async()=>{
  await boot({page:'leads'});const note=document.querySelector('[name="note"]');note.value='Brouillon conservé';note.dispatchEvent(new Event('input',{bubbles:true}));
  const link=document.createElement('button');link.dataset.evaluation='120001';document.body.append(link);link.click();await flush();
  expect(document.querySelector('[data-tab-id="evaluation:120001"]')).not.toBeNull();
  click('[data-evaluation-link="edition"]');await flush();
  expect(document.querySelector('[data-tab-id="edition:99"]')).not.toBeNull();
  click('[data-open-key="41"]');await flush();
  expect(document.querySelector('[name="note"]').value).toBe('Brouillon conservé');
  expect(sessions.find(session=>session.kind==='lead').dirty()).toBe(true);
  expect(evaluationApi.save).not.toHaveBeenCalled();
});

test('read-only evaluation never acquires ownership or offers correction controls',async()=>{
  await boot({canManage:false});
  expect(document.querySelector('.evaluation-workspace')).not.toBeNull();
  expect(evaluationApi.presence.mock.calls.filter(([operation])=>operation==='acquire')).toHaveLength(0);
  expect(document.querySelector('[data-evaluation-edit="scores"]').hidden).toBe(true);
  // « Autres actions » stays: copy and revisions.
  expect(document.querySelector('#record-content [data-context-header]')).not.toBeNull();
});

test.each([['dashboard','overview'],['dashboard-lead','lead'],['dashboard-sales','sales'],['dashboard-marketing','marketing']])('%s isolates the lazy dashboard runtime from record collections',async(page,key)=>{
  await boot({page,initial:false});
  expect(loadedScripts).toEqual(['vendor/dashboard-layout.js','vendor/dashboard-motion.js','dashboard-charts.js','dashboard-transport.js','dashboards.js']);
  expect(dashboardMount).toHaveBeenCalledTimes(1);expect(dashboardActivate).toHaveBeenCalledWith(key);
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(document.querySelector('#dashboards-page').hidden).toBe(false);
  expect(leadApi.list).not.toHaveBeenCalled();expect(leadApi.presence).not.toHaveBeenCalled();expect(sessions).toHaveLength(0);
});

function creationCallback(kind){
  jest.spyOn(window.PrototypeRecords,'openMenu').mockImplementation((_button,_items,select)=>select(kind));
  click('.global-create');return window.CrmCreate.open.mock.calls.at(-1)[1].onCreated;
}

test.each([['lead','leads?lead_id=51&tab=activity'],['contact','leads?contact_id=51'],['edition','editions?edition_id=51'],['destination','destination?destination_id=51']])('creation of %s from a dashboard navigates to a visible record collection',async(kind,target)=>{
  await boot({page:'dashboard',initial:false});
  await creationCallback(kind)({id:51,url:'http://localhost/CRM/leads?lead_id=51&tab=activity'});
  expect(window.location.assign).toHaveBeenCalledWith('http://localhost/CRM/'+target);
  expect(sessions).toHaveLength(0);expect(leadApi.lead).not.toHaveBeenCalled();expect(leadApi.contact).not.toHaveBeenCalled();
  expect(window.PrototypeWorkspace.reload).not.toHaveBeenCalled();
});

test('creation navigation remains same-origin and keeps beforeunload draft listeners intact',async()=>{
  await boot({page:'dashboard',initial:false});
  const draftGuard=jest.fn(event=>event.preventDefault());window.addEventListener('beforeunload',draftGuard);
  window.location.assign.mockImplementation(()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);});
  await creationCallback('lead')({id:51,url:'https://untrusted.example/CRM/leads?tab=product'});
  expect(window.location.assign).toHaveBeenCalledWith('http://localhost/CRM/leads?lead_id=51&tab=group_trip');expect(draftGuard).toHaveBeenCalledTimes(1);
});

test('invalid creation receipts never navigate or open an unverified record',async()=>{
  await boot({page:'dashboard',initial:false});const onCreated=creationCallback('contact');
  for(const id of [0,-1,1.5,true,'51oops','https://untrusted.example',Number.MAX_SAFE_INTEGER+1])await expect(onCreated({id})).rejects.toThrow('indisponible');
  expect(window.location.assign).not.toHaveBeenCalled();expect(sessions).toHaveLength(0);
});

test('creation on a collection retains the current lead draft and opens the contact in place',async()=>{
  await boot({page:'leads'});const note=document.querySelector('[name="note"]');note.value='Brouillon avant création';note.dispatchEvent(new Event('input',{bubbles:true}));
  await creationCallback('contact')({id:7});await flush();
  expect(window.location.assign).not.toHaveBeenCalled();expect(document.querySelector('[data-tab-id="contact:7"]')).not.toBeNull();
  click('[data-open-key="41"]');await flush();expect(document.querySelector('[name="note"]').value).toBe('Brouillon avant création');
});

test('contact deep link opens its typed workspace from the leads collection',async()=>{
  await boot({page:'leads',query:{contact_id:'7'}});
  expect(document.querySelector('[data-tab-id="contact:7"]')).not.toBeNull();expect(leadApi.contact).toHaveBeenCalledWith(7);expect(leadApi.lead).not.toHaveBeenCalled();
});

