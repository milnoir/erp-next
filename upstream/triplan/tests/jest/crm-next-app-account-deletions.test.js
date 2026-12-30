// « Suppressions de compte » (#1751) in the CRM Next shell: /CRM/account-deletions loads its own list and records, gives a record
// only the links the person may open, and reads again when they come back. Synthetic people only.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<200;i++)await Promise.resolve();};
const FILES=['account-deletions.js','account-deletions-record.js','account-deletions-page.js'];
const deletion={id:7,account:10482,name:'Salma Test',gone:false,label:'running',view:'waiting'};
let listeners,loaded,list,controller,mounted,failing;

beforeEach(()=>{
  listeners=[];loaded=[];mounted=[];failing=false;sessionStorage.clear();document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'deletions-session';
  window.TriplanNextData={statuses:{},payments:{},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};window.PrototypeRecordActions={enhance:jest.fn()};
  window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  list={mount:jest.fn(),activate:jest.fn(async()=>true),deactivate:jest.fn(()=>true),reload:jest.fn(async()=>true),filters:jest.fn(),selected:jest.fn(),update:jest.fn()};
  controller={heartbeat:jest.fn(async()=>{}),refresh:jest.fn(async()=>{}),sync:jest.fn(),hasDraft:()=>false,busy:()=>false,resume:jest.fn(),destroy:jest.fn(()=>true)};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loaded.push(name);if(failing){queueMicrotask(()=>node.onerror());return;}
    if(name===FILES[0])window.TriplanNextDeletions={who:one=>[one.name||'Compte n° '+one.account],client:()=>jest.fn(async()=>({...deletion}))};
    if(name===FILES[1])window.PrototypeAccountDeletion={render:one=>'<div class="ad-workspace"><h2 id="record-name" tabindex="-1">'+one.name+'</h2></div>',mount:jest.fn((host,record,options)=>{mounted.push({record,options});return controller;})};
    if(name===FILES[2])window.PrototypeAccountDeletionsPage=list;
    queueMicrotask(()=>node.onload());});
});
afterEach(()=>{
  window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.restoreAllMocks();history.replaceState(null,'','/');
  for(const name of ['TriplanNextDeletions','PrototypeAccountDeletion','PrototypeAccountDeletionsPage'])delete window[name];document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();
});
async function boot(query='',allowed=['leads','account-deletions','client-duplicates','inbox']){
  history.replaceState(null,'','/CRM/account-deletions'+query);
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:allowed,baseUrl:'http://localhost/CRM/',ajaxUrl:'http://localhost/wp-admin/admin-ajax.php',dashboards:{pages:[]},
    route:{page:'account-deletions',pipeline:'groupTrip',query:Object.fromEntries(new URL(location.href).searchParams),title:'Suppressions de compte'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}

test('the page loads its own list, without a record open',async()=>{
  await boot();
  expect(loaded).toEqual(FILES);expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('account-deletions.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('account-deletions',{hasTabs:false});expect(document.querySelector('#account-deletions-page')).not.toBeNull();
  expect(list.mount).toHaveBeenCalledTimes(1);expect(list.activate).toHaveBeenCalledTimes(1);expect(window.TriplanNextData.list).not.toHaveBeenCalled();expect(document.querySelector('#global-search').disabled).toBe(true);
});
test('?deletion_id= opens that record, with the links the person may follow',async()=>{
  await boot('?deletion_id=7');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('account-deletions',{hasTabs:true});expect(document.querySelector('.workspace #record-name').textContent).toBe('Salma Test');expect(mounted).toHaveLength(1);
  const {record,options}=mounted[0];expect(record).toEqual(deletion);expect([options.urls.duplicates,options.urls.conversation(4120),options.urls.bin('lead')]).toEqual(['http://localhost/CRM/client-duplicates','http://localhost/CRM/inbox?conversation=4120','http://localhost/wp-admin/edit.php?post_status=trash&post_type=lead']);
  options.onSaved({...deletion,label:'done'});expect(list.update).toHaveBeenCalledWith({...deletion,label:'done'});
});
test('no link to a page this person may not open',async()=>{
  await boot('?deletion_id=7',['leads','account-deletions']);expect([mounted[0].options.urls.duplicates,mounted[0].options.urls.conversation(4120)]).toEqual(['','']);
});
test('coming back to the page reads the list and the open record again, but not while a window waits for an answer',async()=>{
  await boot('?deletion_id=7');list.reload.mockClear();controller.heartbeat.mockClear();const back=()=>document.dispatchEvent(new Event('visibilitychange'));
  let hidden=true;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});back();await flush();expect(list.reload).not.toHaveBeenCalled();
  hidden=false;back();await flush();expect(list.reload).toHaveBeenCalledWith({quiet:true});expect(controller.heartbeat).toHaveBeenCalledTimes(1);
  delete document.hidden;
});
test('a page that did not load offers to try again',async()=>{
  failing=true;await boot();expect(document.querySelector('#account-deletions-page').textContent).toContain('Suppressions indisponibles');
  failing=false;document.querySelector('[data-action="retry-account-deletions-page"]').click();await flush();expect(list.activate).toHaveBeenCalledTimes(1);
});
