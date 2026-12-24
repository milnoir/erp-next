/* CRM Next « Tâches » page (#655): the bell's ?task_id= link opens the task in a tab, without a record lease. */
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,taskApi,pageApi,loaded,commentMounts;
const task=extra=>({id:41,title:'Test — Rappeler',type:'general',status:'in_progress',priority:'normal',due_at:0,updated_at:2,owner_id:8,creator_id:8,reviewer_id:0,assignee_ids:[9],assignees:[{id:9,name:'Agent'}],watcher_ids:[],instructions:'',relations:[],items:[],
  permissions:{manage:true,work:true,review:false,validate:false},progress:{resolved:0,total:0},version:3,overdue:false,...extra});
beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/tasks?task_id=41',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loaded=[];commentMounts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.CrmNextConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'task-key';window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  for(const name of ['CrmNextTaskData','CrmNextTasks','CrmNextTaskPage'])delete window[name];
  window.TriplanNextData={statuses:{},payments:{},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextPipelineDropdown={set:jest.fn()};window.CrmNextContactPhone={render:jest.fn(),validate:()=>true};
  window.CrmNextRecordActions={enhance:jest.fn()};window.CrmNextLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.CrmNextUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  window.CrmNextComments={mount:jest.fn((host,record,options)=>{commentMounts.push({record,options});return {busy:()=>false,hasDraft:()=>false,resume:()=>{},destroy:()=>{}};})};
  taskApi={config:jest.fn(async()=>({statuses:{in_progress:'En cours',blocked:'Bloquée',completed:'Terminée',canceled:'Annulée'},types:{general:'Tâche générale'},priorities:{normal:'Normale'},members:[{id:9,name:'Agent'},{id:8,name:'Responsable'}]})),
    get:jest.fn(async()=>window.CrmNextTaskData.task(task())),mutate:jest.fn(async()=>window.CrmNextTaskData.task(task({status:'blocked',status_reason:'Attente',version:4}))),history:jest.fn(async()=>[])};
  pageApi={mount:jest.fn(),activate:jest.fn(async()=>true),reload:jest.fn(async()=>true),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(async()=>[{id:41,name:'Test — Rappeler'}]),filters:jest.fn(()=>({}))};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loaded.push(name);
    if(name==='task-data.js'){window.eval(read(name));Object.assign(window.CrmNextTaskData,taskApi);}
    else if(name==='tasks.js')window.eval(read(name));
    else if(name==='task-page.js')window.CrmNextTaskPage=pageApi;
    node.onload();
  });
});
async function boot(query={task_id:41}){
  window.CrmNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['tasks','leads'],baseUrl:'http://localhost/CRM/',route:{page:'tasks',pipeline:'group',query,title:'Tâches'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.CrmNextEditor.create;window.CrmNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  jest.spyOn(window.CrmNextShell,'setSearchProvider');
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.CrmNextTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the bell link opens the task in a tab with its comments, and no record lease',async()=>{
  await boot();
  expect(window.CrmNextLayout.prepare).toHaveBeenCalledWith('tasks',{hasTabs:true});
  expect(loaded).toEqual(['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-page.js','task-create.js']);expect(pageApi.activate).toHaveBeenCalled();
  expect(taskApi.get).toHaveBeenCalledWith(41);expect(document.querySelector('#record-name').textContent).toBe('Test — Rappeler');
  expect(document.querySelector('.task-workspace [data-task-block="mission"]').textContent).toContain('Responsable');
  expect(commentMounts[0].record).toEqual({id:41,kind:'task'});
  expect(sessions).toHaveLength(0);expect(window.TriplanNextData.presence).not.toHaveBeenCalled();
  expect(pageApi.selected).toHaveBeenLastCalledWith('task:41',['task:41']);
  expect(document.querySelector('#global-search').placeholder).toBe('Rechercher une tâche…');
});

test('a status change updates the tab and quietly reloads the list',async()=>{
  await boot();pageApi.reload.mockClear();
  const form=document.querySelector('[data-task-transition]');form.elements.status.value='blocked';form.elements.status.dispatchEvent(new Event('change',{bubbles:true}));
  form.elements.reason.value='Attente';form.elements.reason.dispatchEvent(new Event('input',{bubbles:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(taskApi.mutate).toHaveBeenCalledWith(expect.objectContaining({id:41,version:3}),expect.objectContaining({key:'task-key',payload:{status:'blocked',reason:'Attente'}}));
  expect(pageApi.reload).toHaveBeenCalledWith({quiet:true});expect(document.querySelector('[data-task-block="status"]').textContent).toContain('Attente');
});

test('without task_id the page shows only the list; a failed load offers a retry',async()=>{
  pageApi.activate.mockRejectedValueOnce(Error('Tâches indisponibles. Réessayez.'));await boot({});
  expect(taskApi.get).not.toHaveBeenCalled();expect(document.querySelector('#tasks-page').textContent).toContain('Tâches indisponibles');
  document.querySelector('[data-action="retry-tasks-page"]').click();await flush();expect(pageApi.activate).toHaveBeenCalledTimes(2);
});

test('« Créer une tâche » opens the composer, then the created task in a tab and the refreshed list',async()=>{
  // #655: the page's create button and the header menu both go through openCreate('task').
  const open=jest.fn(async(kind,options)=>{await options.onCreated({id:41,message:'Tâche créée.'});return {id:41};});
  window.CrmCreate={open,configure:jest.fn(),hasPending:()=>false,hasDraft:()=>false,isOpen:()=>false};
  await boot({});window.CrmNextConfig.creationTypes={task:{label:'Tâche',icon:'fa-list-check'}};pageApi.reload.mockClear();
  const adapter=pageApi.mount.mock.calls[0][0],button=document.createElement('button');document.body.append(button);
  adapter.create(button);await flush();
  expect(open).toHaveBeenCalledWith('task',expect.objectContaining({returnFocus:button}));
  expect(pageApi.reload).toHaveBeenCalledWith({quiet:true});expect(taskApi.get).toHaveBeenCalledWith(41);
  expect(document.querySelector('#record-name').textContent).toBe('Test — Rappeler');
});

test('« Autres actions » reads a task again',async()=>{
  let menu;window.CrmNextRowContextMenu={configure:value=>{menu=value;},open:jest.fn(),close:()=>{}};
  await boot();
  document.querySelector('.identity-actions [data-context-header]').click();const [ref]=window.CrmNextRowContextMenu.open.mock.calls[0];delete window.CrmNextRowContextMenu;
  expect(ref).toMatchObject({kind:'task',id:41});expect((await menu.items(ref)).map(item=>item.label)).toEqual(['Ouvrir la fiche','Copier l’identifiant','Actualiser la fiche']);
  expect(document.body.textContent).not.toContain('Fiche actualisée');await menu.run(ref,'refresh');await flush();
  expect(document.body.textContent).toContain('Fiche actualisée');
});
