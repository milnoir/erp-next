/* Lead score (#992): « À rappeler » in the lead list, the score of each card and its reasons on the record. */
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<120;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
const SCORE={base:50,value:70,level:'high',priority:true,amount:2400,reasons:[{label:'A déjà fait <b>un voyage</b>',points:15},{label:'Venu d’une publicité',points:-10}]};
let listeners,sessions,mapLead,provider;
const lead=(id,score)=>({...mapLead({id,first_name:'Sara',last_name:'Alami',post_status:'publish',item_type:'group_trip',status:'new',payment:{payment_status:'unpaid'},related_records:[],transactions:[],lead_data:{score}}),pipeline:'group',revisions:{}});
beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/leads',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'lead-key';
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  delete window.TriplanNextData;for(const name of ['i18n.js','transport.js','live-data.js'])window.eval(read(name));mapLead=window.TriplanNextData.mapLead;
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'En attente'},lead:jest.fn(async id=>lead(id,SCORE)),contact:jest.fn(),counts:jest.fn(async()=>({matrix:{},trash:0,toCall:5})),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),reservationOptions:async()=>({}),
    presence:jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)})};
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextPipelineDropdown={set:jest.fn()};window.CrmNextContactPhone={render:jest.fn(),validate:()=>true};
  window.CrmNextRecordActions={enhance:jest.fn()};window.CrmNextLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async value=>{provider=value;}),reload:jest.fn(async()=>{}),clearFilters:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.CrmNextUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
});
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.CrmNextTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();
  Object.defineProperty(window,'location',originalLocation);document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();delete window.CrmNextTabGroups;delete window.TriplanNextData;});
async function boot(pipeline='group'){
  window.CrmNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads'],baseUrl:'http://localhost/CRM/',ajaxUrl:'/ajax',nonce:'n',route:{page:'leads',pipeline,query:{},title:'Leads'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','tab-groups.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.CrmNextEditor.create;window.CrmNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  loadApp();await flush();
}
const button=()=>document.querySelector('[data-action="priority"]'),trash=()=>document.querySelector('[data-action="trash"]');
const asked=async()=>{await provider.load({draw:1});return window.TriplanNextData.list.mock.calls.at(-1)[0];};

test('« À rappeler » counts the best open requests, filters the list and gives way to the bin',async()=>{
  await boot();
  expect(button().textContent).toBe('À rappeler5');expect(button().getAttribute('aria-pressed')).toBe('false');expect((await asked()).priority).toBe(false);
  button().click();await flush();
  expect(button().getAttribute('aria-pressed')).toBe('true');expect(window.PrototypeWorkspace.reload).toHaveBeenLastCalledWith({reset:true});expect((await asked()).priority).toBe(true);
  provider.onRows([]);expect(document.querySelector('#lead-list').textContent).toContain('Personne à rappeler');
  trash().click();await flush();expect([button().getAttribute('aria-pressed'),(await asked()).priority,(await asked()).trash]).toEqual(['false',false,true]);
  button().click();await flush();expect([trash().getAttribute('aria-pressed'),(await asked()).trash]).toEqual(['false',false]);
  provider.onRows([]);document.querySelector('[data-action="clear-list-filters"]').click();await flush();expect((await asked()).priority).toBe(false);
});

test('a product without a score has no « À rappeler »',async()=>{
  await boot('vip');expect(button()).toBeNull();expect(trash()).not.toBeNull();
});

test('each card shows the score and the amount; a request without a score shows none',async()=>{
  await boot();provider.onRows([lead(41,SCORE),lead(42,null)]);
  const [first,second]=[...document.querySelectorAll('#lead-list .lead-row')];
  expect(first.querySelector('.lead-score .sr-only').textContent).toBe('Score 70 sur 100');expect(first.querySelector('.lead-score-amount').textContent.replace(/\s/g,' ')).toBe('2 400 MAD');
  expect(second.querySelector('.lead-score')).toBeNull();
});

test('the record explains the score, reason by reason',async()=>{
  await boot();await window.CrmNextWorkspace.open(41);await flush();
  const card=document.querySelector('#record-content .score-card');
  expect(card.querySelector('h3').textContent).toBe('Score À rappeler');expect(card.querySelector('b')).toBeNull();
  expect([...card.querySelectorAll('.score-reasons > div')].map(row=>[...row.children].map(node=>node.textContent))).toEqual([['Base','50'],['A déjà fait <b>un voyage</b>','+15'],['Venu d’une publicité','−10']]);
  // The heading says the state, not the number (record heading rules, #1727).
  expect(document.querySelector('#record-content .identity-name').textContent).toMatch(/À rappeler$/);
  window.TriplanNextData.lead.mockImplementation(async id=>lead(id,null));await window.CrmNextWorkspace.open(42);await flush();
  expect(document.querySelector('#record-content .score-card')).toBeNull();
});
