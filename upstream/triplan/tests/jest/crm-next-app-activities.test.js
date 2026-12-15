// Activities catalogue (#643): deep link, lazy assets, lease, record context actions and section saves in the CRM Next shell.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,loadedScripts,activity,activityApi,leadApi,actions,contextMenu,opened;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/activities',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loadedScripts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-activity-token';
  window.structuredClone=clone;window.open=jest.fn();
  for(const name of ['TriplanNextActivities','PrototypeActivities','PrototypeActivityPage','TriplanNextActions','PrototypeDestinations','TriplanDestinationEditor','TriplanActivityEditor'])delete window[name];
  activity={id:4001,name:'Test — Parapente',shortTitle:'Parapente',slug:'test-parapente',status:'publish',publicUrl:'https://staging.example.test/activite/test-parapente/',price:900,pricingMode:'per_person',options:[{title:'Tandem',description:'',price:900}],providers:[],canManage:true,canEdit:true,canTrash:true,canDuplicate:true,version:'activity-v1',revisions:{4001:1}};
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence};
  const get=jest.fn(async id=>({...clone(activity),id:Number(id),name:Number(id)===4001?activity.name:'Test — Copie',revisions:{[id]:1}}));
  activityApi={activity:get,read:get,list:jest.fn(async()=>({rows:[],total:0})),presence,saveSection:jest.fn(async(_id,_section,patch)=>({...clone(activity),...patch,version:'activity-v2',revisions:{4001:2}}))};
  window.TriplanNextData=leadApi;
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>({id:4100}))};
  actions={request:jest.fn(async()=>({message:'Activité mise à la corbeille.'}))};window.TriplanNextActions=actions;
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  window.TriplanNextComments={mount:jest.fn(()=>({busy:()=>false,hasDraft:()=>false,detach:()=>true,resume:()=>{},destroy:()=>{},refresh:async()=>{},sync:()=>{}}))};
  contextMenu=null;window.TriplanRowContextMenu={configure:jest.fn(options=>{contextMenu=options;}),open:jest.fn()};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='activity-data.js')window.TriplanNextActivities=activityApi;
    else if(['product-providers.js','activities.js','destinations.js','destination-editor.js','activity-editor.js'].includes(name))window.eval(read(name));
    else if(name==='activity-page.js')window.PrototypeActivityPage={mount:jest.fn(),activate:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(()=>[]),filters:jest.fn(),create:jest.fn()};
    node.onload();
  });
});
async function boot(query={activity_id:4001}){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['activities','leads'],baseUrl:'http://localhost/CRM/',route:{page:'activities',pipeline:'group',query,title:'Activités'},navigation:{desktop:[]}};
  window.TriplanNextConfig.creationTypes=Object.fromEntries(['lead','contact','edition','destination','activity'].map(kind=>[kind,{label:kind}]));
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});
const answer=async value=>{const dialog=document.querySelector('.crm-confirm');expect(dialog).not.toBeNull();dialog.querySelector(value==='confirm'?'[data-confirm-yes]':'[data-confirm-no]').click();await flush();};
const ref=(id=4001)=>({kind:'activity',id,row:document.createElement('tr')});

test('activity deep link lazily loads its record, page and styles and leases only that activity',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['activity-data.js','product-providers.js','activities.js','destinations.js','destination-editor.js','activity-editor.js','activity-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['destinations-workspace.css','activities-workspace.css','destination-page.css']));
  expect(window.PrototypeActivityPage.mount).toHaveBeenCalledTimes(1);expect(window.PrototypeActivityPage.activate).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-tab-id="activity:4001"]')).not.toBeNull();
  const workspace=document.querySelector('.activity-workspace');expect(workspace.dataset.activityWorkspace).toBe('4001');
  expect([...workspace.querySelectorAll('[data-activity-block]')].map(node=>node.dataset.activityBlock)).toEqual(['identity','offer','options','content','program','faq','seo','providers']);
  expect(sessions.find(session=>session.kind==='activity').readOnly).toBe(false);
  expect(new Set(activityApi.presence.mock.calls.filter(([operation])=>operation==='acquire').map(([,input])=>input.object_id))).toEqual(new Set([4001]));
  expect(leadApi.lead).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('.save-bar').hidden).toBe(true);
});

test('context menu offers the classic public page, duplicate and trash only when the record allows them',async()=>{
  await boot();
  expect((await contextMenu.items(ref())).map(item=>item.action)).toEqual(['open','copy','preview','duplicate','trash']);
  activity={...activity,canDuplicate:false,canTrash:false,publicUrl:''};
  expect((await contextMenu.items(ref())).map(item=>item.action)).toEqual(['open','copy']);
});

test('duplicate opens the duplication dialog with the source, then opens the copy and refreshes the list',async()=>{
  await boot();window.PrototypeActivityPage.reload.mockClear();
  await contextMenu.run(ref(),'duplicate');await flush();
  expect(window.CrmCreate.open).toHaveBeenCalledWith('activity',expect.objectContaining({defaults:{duplicate_source:4001,source_title:'Test — Parapente'}}));
  expect(activityApi.activity.mock.calls.map(([id])=>id)).toContain(4100);expect(document.querySelector('[data-tab-id="activity:4100"]')).not.toBeNull();
  expect(window.PrototypeActivityPage.reload).toHaveBeenCalledWith({quiet:true});
  expect(actions.request).not.toHaveBeenCalled();
});

test('trash asks first, sends only the activity claim, then closes its tab and refreshes the list',async()=>{
  await boot();
  let done=contextMenu.run(ref(),'trash');await flush();await answer('cancel');await done;expect(actions.request).not.toHaveBeenCalled();
  done=contextMenu.run(ref(),'trash');await flush();await answer('confirm');await done;await flush();
  expect(actions.request).toHaveBeenCalledWith('crm_trash_catalogue',{kind:'activity',id:4001},{4001:{token:'integration-activity-token',revision:1}});
  expect(document.querySelector('[data-tab-id="activity:4001"]')).toBeNull();expect(window.PrototypeActivityPage.reload).toHaveBeenCalledWith({quiet:true});
});

test('a record section save runs under the activity lease, then refreshes the list',async()=>{
  await boot();window.PrototypeActivityPage.reload.mockClear();
  const section=document.querySelector('[data-activity-section="offer"]');section.querySelector('[data-activity-edit="offer"]').click();await flush();
  const per=section.querySelector('[name=per]');per.value='groupe';per.dispatchEvent(new Event('input',{bubbles:true}));
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(activityApi.saveSection).toHaveBeenCalledWith(4001,'offer',{per:'groupe'},{version:'activity-v1',claims:{4001:{token:'integration-activity-token',revision:1}}});
  expect(window.PrototypeActivityPage.reload).toHaveBeenCalledWith({quiet:true});expect(section.querySelector('form')).toBeNull();expect(section.textContent).toContain('groupe');
});

test('a session lost while a section is open locks it and says why; « Relire » takes the record back',async()=>{
  await boot();
  const section=document.querySelector('[data-activity-section="offer"]');section.querySelector('[data-activity-edit="offer"]').click();await flush();
  const per=section.querySelector('[name=per]');per.value='groupe';per.dispatchEvent(new Event('input',{bubbles:true}));
  sessions.find(row=>row.kind==='activity').connectionError(Error('Connexion interrompue'));await flush();
  expect(section.querySelector('[name=per]')).toBe(per);expect(per.value).toBe('groupe');expect(per.disabled).toBe(true);
  expect(section.querySelector('[data-activity-save]').disabled).toBe(true);
  expect(section.querySelector('[data-activity-error] span').textContent).toBe('Connexion interrompue');expect(section.querySelector('[data-activity-retry]').hidden).toBe(false);
  section.querySelector('[data-activity-retry]').click();await flush();
  expect(per.disabled).toBe(false);expect(section.querySelector('[data-activity-error]').hidden).toBe(true);
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(activityApi.saveSection).toHaveBeenCalledWith(4001,'offer',{per:'groupe'},expect.objectContaining({version:'activity-v1'}));
});
