/* Leads of one booking open together (#1687): the main lead first, « Sara et 3 autres », each loading on its own click. */
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,mapLead,booking;
const person=(id,first,last,extra={})=>({id,first_name:first,last_name:last,post_status:'publish',...extra});
/** The answer of get_single_lead, as the page maps it: the record, and the other records of its booking. */
function answer(id){
  const {root,people}=booking.find(({people})=>people.some(member=>member.id===id)),mine=people.find(member=>member.id===id);
  return {...mapLead({...mine,item_type:'group',payment:{payment_status:'pending'},related_records:people.filter(member=>member!==mine),related_root_id:root,family:{root_id:root,size:people.length,root_available:true},transactions:[]}),pipeline:'group',revisions:{[id]:1}};
}
beforeEach(()=>{
  booking=[{root:41,people:[person(41,'Sara','Alami'),person(42,'Omar','Alami'),person(43,'Lina','Alami'),person(44,'Nour','Alami')]},{root:51,people:[person(51,'Yassine','Idrissi')]},
    {root:61,people:[person(61,'Hiba','Tazi',{post_status:'trash'}),person(62,'Rim','Tazi'),person(63,'Adam','Tazi')]},{root:71,people:[person(71,'Salma','Naciri'),person(72,'Ali','Naciri',{post_status:'trash'})]}];
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/leads',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'lead-key';
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  window.CrmNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads'],baseUrl:'http://localhost/CRM/',ajaxUrl:'/ajax',nonce:'n',route:{page:'leads',pipeline:'group',query:{},title:'Leads'},navigation:{desktop:[]},creationTypes:{}};
  delete window.TriplanNextData;for(const name of ['i18n.js','transport.js','live-data.js'])window.eval(read(name));mapLead=window.TriplanNextData.mapLead;
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  window.TriplanNextData={statuses:{},payments:{},lead:jest.fn(async id=>answer(id)),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),reservationOptions:async()=>({}),
    presence:jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)})};
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextPipelineDropdown={set:jest.fn()};window.CrmNextContactPhone={render:jest.fn(),validate:()=>true};
  window.CrmNextRecordActions={enhance:jest.fn()};window.CrmNextLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.CrmNextUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
});
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.CrmNextTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();
  Object.defineProperty(window,'location',originalLocation);document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();delete window.CrmNextTabGroups;delete window.TriplanNextData;});
async function boot(){
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','tab-groups.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.CrmNextEditor.create;window.CrmNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  loadApp();await flush();
}
const row=()=>[...document.querySelector('#record-tabs').children].map(node=>node.matches('.tab-group')?{[node.querySelector('.tab-group-name').textContent]:[...node.querySelectorAll('.record-tab')].map(tab=>tab.textContent.trim())}:node.textContent.trim());

test('a linked traveller opens the whole booking under its main lead; one record is read and locked',async()=>{
  await boot();await window.CrmNextWorkspace.open(43);await flush();
  expect(row()).toEqual([{'Sara et 3 autres':['Sara Alami','Omar Alami','Lina Alami','Nour Alami']}]);
  expect(window.CrmNextWorkspace.selected()).toBe(43);expect(document.querySelector('#record-name').textContent).toContain('Lina');
  expect(new Set(window.TriplanNextData.lead.mock.calls.map(([id])=>id))).toEqual(new Set([43]));expect(sessions).toHaveLength(1);
  expect(window.TriplanNextData.presence.mock.calls.filter(([operation])=>operation==='acquire').every(([,payload])=>payload.object_id===43)).toBe(true);
});

test('a lead on its own opens alone; travellers in the trash are neither opened nor counted',async()=>{
  await boot();const open=window.CrmNextWorkspace.open;
  await open(51);await flush();expect(row()).toEqual(['Yassine Idrissi']);
  await open(71);await flush();expect(row()).toEqual(['Yassine Idrissi','Salma Naciri']);
  // The main lead is in the trash: the first traveller left names the group.
  await open(63);await flush();expect(row()).toEqual(['Yassine Idrissi','Salma Naciri',{'Rim et 1 autre':['Rim Tazi','Adam Tazi']}]);
  await open(61);await flush();expect(row()).toHaveLength(4);expect(row()[3]).toBe('Hiba Tazi');
});
