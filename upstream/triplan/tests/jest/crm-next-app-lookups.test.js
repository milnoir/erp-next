const fs=require('fs'),path=require('path');
const { APP_ENTRY } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const options={trips:[{value:'Atlas',label:'Atlas'},{value:'Nord',label:'Nord'}],departures:[{value:'Rabat',label:'Rabat'}],editions:[{id:99,date:'2026-12-01',left:4,onSale:true}],singleStatuses:[{value:'not_requested',label:'Non demandée'},{value:'requested',label:'Demandée'}]};
let listeners=[];
async function boot(mobile=false){
  jest.useFakeTimers();listeners=[];
  for(const target of [document,window]){const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,handler,settings)=>{listeners.push([target,type,handler,settings]);add(type,handler,settings);});}
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  window.matchMedia=()=>({matches:mobile,addEventListener:()=>{}});window.MutationObserver=class{observe(){}disconnect(){}};
  window.crypto.randomUUID=()=> 'lookup-editor-test';
  const lead={id:41,contactId:7,name:'Test Contact',pipeline:'group',trip:'Atlas',date:'2026-12-01',departure:'Rabat',editionId:99,singleStatus:'not_requested',statusSlug:'new',status:'Non traité',paymentSlug:'paid',paymentLabel:'Payé',phone:'+212600000000',email:'test@example.test',familySize:1,transactions:[],messages:[],transactionsLoaded:true,messagesLoaded:true,additional:{},metadata:{},note:'Note serveur',blacklisted:false,revisions:{41:1,7:1}};
  const requests=[],owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:60,revision:1});
  const api={statuses:{new:'Non traité'},payments:{paid:'Payé'},lead:async()=>({...lead}),contact:async()=>({id:7,blacklisted:false,revisions:{7:1}}),counts:async()=>({matrix:{},trash:0}),presence:async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)},reservationOptions:jest.fn((_record,query)=>new Promise((resolve,reject)=>requests.push({query,resolve,reject})))};
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},baseUrl:location.origin+'/CRM/',route:{page:'leads',pipeline:'group',query:{lead_id:41},title:'Leads'},navigation:{desktop:[]}};window.TriplanNextData=api;
  window.PrototypeLeadDetails={tone:()=>'',gender:()=>''};window.PrototypeRecords={...window.CrmNextRecords,empty:({title})=>'<p>'+title+'</p>',closeMenu:()=>{}};
  window.PrototypeTabs={cancel:()=>{}};window.PrototypeLayout={prepare:jest.fn(),workspaceState:()=>{},setPage:()=>{},refresh:()=>{}};window.PrototypeShell={syncActive:()=>{},setSearchProvider:()=>{}};window.TriplanPipelineDropdown={set:()=>{}};
  window.PrototypeWorkspace={setProvider:async()=>{},update:()=>{},selected:()=>{},reload:async()=>{}};window.PrototypeRecordActions={enhance:()=>{}};window.PrototypeSkeleton={show:()=>()=>{}};window.PrototypeMotion={animate:()=>{},layout:(_nodes,change)=>change()};
  window.TriplanContactPhone={render:()=>{},validate:()=>true};window.TriplanWorkspaceLayout=undefined;
  const picker={hide:()=>{},remove:()=>{},container:{on(){return this;}}};window.jQuery=()=>({daterangepicker(){return this;},data:()=>picker,off(){return this;},on(){return this;}});window.moment=()=> '2026-11-17';
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  for(const name of ['vendor/reservation-dropdown.js','controls.js','record-editor.js','record-types.js','format.js',...APP_ENTRY])window.eval(read(name));
  await settle();return {api,requests};
}
afterEach(async()=>{window.dispatchEvent(new Event('pagehide'));await settle();window.PrototypeControls?.release(document.body);for(const [target,type,handler,settings] of listeners)target.removeEventListener(type,handler,settings);jest.restoreAllMocks();jest.useRealTimers();document.body.replaceChildren();});

test('availability loading and superseded results never replace the open real dropdown or draft fields',async()=>{
  const {requests}=await boot();
  expect(document.querySelector('[name="singleStatus"]').selectedOptions[0].textContent).toBe('Non demandée');
  requests[0].resolve(options);await settle();
  const trip=document.querySelector('[name="trip"]'),note=document.querySelector('[name="note"]'),menu=trip.closest('label').querySelector('.crm-choice-menu'),trigger=trip.closest('label').querySelector('.dropdown-toggle'),search=menu.querySelector('input[type="search"]'),scope=menu.querySelector('.lookup-availability input');
  trigger.click();search.value='Atlas';search.dispatchEvent(new Event('input',{bubbles:true}));scope.focus();scope.click();
  expect(document.querySelector('[name="trip"]')).toBe(trip);expect(document.querySelector('[name="note"]')).toBe(note);expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(menu.querySelector('.lookup-skeleton')).not.toBeNull();expect(document.activeElement).toBe(scope);expect(document.querySelector('#save-state').textContent).toBe('À jour');
  scope.click();expect(requests[1].query.signal.aborted).toBe(true);expect(requests[2].query.includeUnavailable).toBe(false);expect(scope.checked).toBe(false);
  requests[2].resolve({...options,trips:[{value:'Atlas',label:'Atlas actualisé'},{value:'Recent',label:'Récent'}]});await settle();
  requests[1].resolve({...options,trips:[{value:'Atlas',label:'Atlas obsolète'},{value:'Old',label:'Obsolète'}]});await settle();
  expect(document.querySelector('[name="trip"]')).toBe(trip);expect(menu.isConnected).toBe(true);expect(trigger.getAttribute('aria-expanded')).toBe('true');expect(search.value).toBe('Atlas');expect(document.activeElement).toBe(scope);expect(trip.textContent).toContain('Atlas actualisé');expect(trip.textContent).not.toContain('obsolète');expect(menu.querySelector('.crm-choice-options').inert).toBe(false);
});

test('phone lookup stays locked through unrelated field/chrome updates and retries in place',async()=>{
  const {requests}=await boot(true);requests[0].resolve(options);await settle();
  const trip=document.querySelector('[name="trip"]'),scope=trip.closest('label').querySelector('.lookup-native .lookup-availability input'),native=trip.closest('label').querySelector('.lookup-native');scope.click();
  expect(trip.disabled).toBe(true);expect(scope.disabled).toBe(false);
  const note=document.querySelector('[name="note"]');note.value='Brouillon intact';note.dispatchEvent(new Event('input',{bubbles:true}));
  expect(trip.disabled).toBe(true);
  document.dispatchEvent(new CustomEvent('prototype:tabs-reorder',{detail:[41]}));expect(trip.disabled).toBe(true);
  requests[1].reject(new Error('Connexion interrompue'));await settle();expect(trip.disabled).toBe(true);expect(native.querySelector('[role="alert"]').textContent).toBe('Connexion interrompue');
  document.dispatchEvent(new CustomEvent('prototype:tabs-reorder',{detail:[41]}));expect(trip.disabled).toBe(true);
  native.querySelector('.lookup-state button').click();expect(requests).toHaveLength(3);expect(trip.disabled).toBe(true);
  requests[2].resolve(options);await settle();expect(trip.disabled).toBe(false);expect(document.querySelector('[name="trip"]')).toBe(trip);expect(note.value).toBe('Brouillon intact');
});

test('a desktop workspace render during loading keeps the custom lookup scope operable',async()=>{
  const {requests}=await boot();requests[0].resolve(options);await settle();
  const trip=document.querySelector('[name="trip"]'),scope=trip.closest('label').querySelector('.crm-choice-menu .lookup-availability input');scope.click();
  const status=document.querySelector('[name="statusSlug"]');status.dispatchEvent(new Event('change',{bubbles:true}));
  const updated=document.querySelector('[name="trip"]'),trigger=updated.closest('label').querySelector('.dropdown-toggle'),nextScope=updated.closest('label').querySelector('.crm-choice-menu .lookup-availability input');
  expect(updated).not.toBe(trip);expect(trigger.disabled).toBe(false);expect(nextScope.disabled).toBe(false);nextScope.click();expect(requests).toHaveLength(3);
  requests[2].resolve(options);requests[1].resolve(options);await settle();
});
