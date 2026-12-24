/* CRM Next « Tâches » list (#655): classic filters, counts, server sort and pages, export payload. */
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/task-page.js'),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const config={statuses:{new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée'},types:{general:'Tâche générale',capacity_increase:'Augmenter la capacité'},priorities:{normal:'Normale',urgent:'Urgente'},
  type_definitions:{general:{icon:'fa-list-check',color:'#64748b'},capacity_increase:{icon:'fa-users" onclick="x',color:'red'}}};
const row=extra=>({id:7,title:'Test — Tâche',type:'general',status:'new',priority:'urgent',due_at:1,updated_at:2,assignees:[{id:9,name:'Agent'}],overdue:true,progress:{resolved:1,total:2},version:1,...extra});
let api,options,dt,width,tasks,callback;
// An application that names its tasks' items (hook taskItems) mounts the page again with them.
function provideItems(){
  window.CrmNextTaskPage.destroy();window.CrmNextHooks={get:name=>name==='taskItems'?{column:'Étapes <b>',count:({resolved,total})=>resolved+' sur '+total+' <i>étapes</i>'}:undefined};mountPage();
}
function mountPage(){
  window.eval(source);window.CrmNextTaskPage.mount(api);
}
beforeEach(()=>{
  sessionStorage.clear();width=900;document.body.innerHTML='<div class="list-pane"><div id="tasks-page"></div></div>';Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  window.innerWidth=1280;window.CrmNextConfig={user:{id:9}};window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextTasks={tones:{new:'past_trip'}};
  window.CrmNextLayout={onResize:()=>()=>{}};window.CrmNextSkeleton={shapes:{},table:()=>'',show:jest.fn(()=>()=>{})};window.CrmNextRecords={empty:({title})=>'<p class="empty">'+title+'</p>'};window.CrmNextTableReorder={mount:jest.fn()};
  window.CrmNextCollectionTable={dependencies:async()=>{},arrangeToolbar:jest.fn(),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),zoom:jest.fn()};
  window.CrmNextPipelineDropdown={set:jest.fn()};
  const chrome={toolbar:document.createElement('div'),footer:document.createElement('div'),menu:document.createElement('div')};
  dt={columns:{adjust:jest.fn()},row:()=>({data:()=>undefined}),on:jest.fn(),search:()=>'',ajax:{reload:jest.fn(()=>dt._load())},_triplanChrome:chrome,_triplanSortState:{}};
  dt._load=()=>options.serverDatatableOverrides.ajax({draw:1,start:0,length:50,search:{value:''}},value=>{callback=value;});
  window.CrmNextTableFramework={mount:jest.fn(value=>{options=value;const node=document.createElement('table');document.querySelector('#task-datatable').append(node);dt._triplanTableElement=node;return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.CrmNextTableChrome={mount:()=>chrome};
  tasks={config:jest.fn(async()=>config),list:jest.fn(async filters=>({rows:[row()],total:1,counts:{new:1,blocked:2},payload:{action:'triplan_assignments',operation:'list',payload:JSON.stringify(filters)}}))};window.CrmNextTaskData=tasks;
  api={open:jest.fn(),notice:jest.fn(),modal:jest.fn()};mountPage();
});
afterEach(()=>{window.CrmNextTaskPage.destroy();delete window.CrmNextHooks;});

test('the list asks the service for my tasks first, with its filters, sort and page size',async()=>{
  await window.CrmNextTaskPage.activate();dt._triplanSortState={col:'due_at',dir:'asc'};await dt._load();
  expect(options).toMatchObject({mode:'server',serverSort:true,pageLength:20});expect(options.columns.filter(column=>column.orderable).map(column=>column.name)).toEqual(['id','title','type','status','priority','due_at','updated_at']);
  expect(tasks.list).toHaveBeenLastCalledWith({scope:'mine',type:'',priority:'',overdue:false,status:'',start:0,length:50,search:'',sort:'due_at',direction:'asc'},expect.anything());
  expect(callback).toMatchObject({data:[expect.objectContaining({id:7})],recordsTotal:1});expect(dt._triplanFilterPayload.operation).toBe('list');
  dt._triplanSortState={col:'assignees',dir:'asc'};await dt._load();expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({sort:'updated_at',direction:'desc'});
  const status=window.CrmNextPipelineDropdown.set.mock.calls.filter(([field])=>field.dataset.pipeField==='status').at(-1);
  expect(status[2]).toEqual({'':3,new:1,in_progress:0,blocked:2});
});

test('a pipeline choice is saved for the session and reloads from the first page',async()=>{
  await window.CrmNextTaskPage.activate();dt.ajax.reload.mockClear();
  document.querySelector('[data-pipe-field="due"]').dispatchEvent(new CustomEvent('triplan:pipeline-select',{bubbles:true,detail:{group:'due',value:'overdue'}}));
  document.querySelector('[data-pipe-field="scope"]').dispatchEvent(new CustomEvent('triplan:pipeline-select',{bubbles:true,detail:{group:'scope',value:'everyone'}}));
  await flush();
  expect(dt.ajax.reload).toHaveBeenCalledWith(null,true);expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({overdue:true,scope:'mine'});
  expect(JSON.parse(sessionStorage.getItem('triplan-next-tasks:9'))).toMatchObject({due:'overdue',scope:'mine'});
  window.CrmNextTaskPage.destroy();sessionStorage.setItem('triplan-next-tasks:9',JSON.stringify({scope:'all',type:'removed',status:'blocked'}));mountPage();await window.CrmNextTaskPage.activate();
  expect(window.CrmNextTaskPage.filters()).toMatchObject({scope:'all',type:'',status:'blocked'});
});

test('cells keep the classic wording and export plain values; an unsafe type icon is dropped',async()=>{
  provideItems();await window.CrmNextTaskPage.activate();const columns=Object.fromEntries(options.columns.map(column=>[column.name,column]));const value=row();
  expect(columns.due_at.render(value.due_at,'display',value)).toContain('En retard');expect(columns.priority.render('urgent','display',value)).toContain('fa-flag');
  expect(columns.progress.exportValue(value)).toBe('1 / 2');expect(columns.assignees.exportValue(value)).toBe('Agent');expect(columns.status.exportValue(value)).toBe('Nouvelle');
  expect(columns.type.render('capacity_increase','display',row({type:'capacity_increase'}))).not.toContain('onclick');
  expect(columns.type.render('general','display',value)).toContain('fa-list-check');
});

test('the items column and counter carry the application\'s own words, and no column without them (#1618)',async()=>{
  await window.CrmNextTaskPage.activate();expect(options.columns.map(column=>column.name)).not.toContain('progress');
  window.CrmNextTaskPage.destroy();width=500;provideItems();await window.CrmNextTaskPage.activate();await dt._load();
  expect(options.columns.find(column=>column.name==='progress').title).toBe('Étapes <b>');
  const card=document.querySelector('.task-list-row[data-id="7"]');expect(card.textContent).toContain('1 sur 2 <i>étapes</i>');expect(card.querySelector('i:not([class])')).toBeNull();
});

test('narrow panes show one card per task that opens the record',async()=>{
  width=500;await window.CrmNextTaskPage.activate();await dt._load();
  expect(document.querySelector('#task-list').hidden).toBe(false);const card=document.querySelector('.task-list-row[data-id="7"]');
  expect(card.textContent).toContain('1 / 2 éléments');card.querySelector('[data-task-open]').click();expect(api.open).toHaveBeenCalledWith(7);
  window.CrmNextTaskPage.selected('task:7',['task:7']);expect(card.classList.contains('is-selected')).toBe(true);
  tasks.list.mockResolvedValueOnce({rows:[],total:0,counts:{},payload:{}});await dt._load();expect(document.querySelector('#task-list').textContent).toBe('Aucune tâche');
});

test.each([['table',900],['list',500]])('the %s never says there is no task before an answer, nor after a failed one (#1694)',async(_view,size)=>{
  width=size;const shown=()=>document.querySelector('#tasks-page').textContent;
  let configured,answer;tasks.config.mockReturnValueOnce(new Promise(resolve=>{configured=resolve;}));
  const ready=window.CrmNextTaskPage.activate();await flush();expect(shown()).not.toContain('Aucune tâche');
  configured(config);await ready;expect(shown()).not.toContain('Aucune tâche');
  tasks.list.mockReturnValueOnce(new Promise(resolve=>{answer=resolve;}));const loading=dt._load();await flush();expect(shown()).not.toContain('Aucune tâche');
  answer({rows:[],total:0,counts:{},payload:{}});await loading;expect(dt._triplanLastLoadFailed).toBe(false);
  if(size===500)expect(document.querySelector('#task-list').textContent).toBe('Aucune tâche');
  tasks.list.mockRejectedValueOnce(Error('Tâches indisponibles. Réessayez.'));await dt._load();
  expect(document.querySelector('.task-load-error').hidden).toBe(false);expect(dt._triplanLastLoadFailed).toBe(true);expect(shown()).not.toContain('Aucune tâche');
});

test('an empty wide table shows the cards\' message through the shared table',async()=>{
  await window.CrmNextTaskPage.activate();const [,region,{empty}]=window.CrmNextCollectionTable.scrollbar.mock.calls.at(-1);
  expect(region.id).toBe('task-table-region');expect(empty()).toBe('<p class="empty">Aucune tâche</p>');
  document.querySelector('[data-pipe-field="due"]').dispatchEvent(new CustomEvent('triplan:pipeline-select',{bubbles:true,detail:{group:'due',value:'overdue'}}));
  expect(empty()).toBe('<p class="empty">Aucune tâche ne correspond</p>');
});

test('a failed read offers a retry; the shell search looks through every accessible task',async()=>{
  await window.CrmNextTaskPage.activate();tasks.list.mockRejectedValueOnce(Error('Tâches indisponibles. Réessayez.'));await dt._load();
  expect(document.querySelector('.task-load-error').hidden).toBe(false);expect(callback.data).toEqual([]);
  dt.ajax.reload.mockClear();document.querySelector('[data-task-retry]').click();await flush();expect(dt.ajax.reload).toHaveBeenCalled();
  const found=await window.CrmNextTaskPage.search('Atlas');
  expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({scope:'all',search:'Atlas',length:20});expect(found[0]).toMatchObject({id:7,name:'Test — Tâche',trip:'Nouvelle · En retard'});
});

test('« Créer une tâche » follows the creation right; administrators choose who may ask for capacity',async()=>{
  // #655 part 4: the composer opens through the app; the setting is the classic `settings` operation.
  window.CrmNextConfig.creationTypes={task:{label:'Tâche'}};api.create=jest.fn();
  const admin={...config,create_types:['general'],admin:true,roles:{administrator:'Administrateur',organisateur:'Organisateur',commercial:'Commercial'},capacity_creators:['organisateur']};
  tasks.config.mockResolvedValue(admin);
  tasks.call=jest.fn(async(_operation,payload)=>({data:{...admin,capacity_creators:payload.capacity_creators}}));
  let dialog;api.modal.mockImplementation((_title,content)=>{dialog=document.createElement('dialog');dialog.close=jest.fn();dialog.append(content);document.body.append(dialog);});
  await window.CrmNextTaskPage.activate();
  const create=document.querySelector('[data-task-create]'),gear=document.querySelector('[data-task-settings]');
  expect(create.hidden).toBe(false);expect(gear.hidden).toBe(false);
  // #656: the classic page's « Gérer les types de tâches » link, for administrators.
  const types=document.querySelector('[data-task-types-link]');expect(types.hidden).toBe(false);expect(types.getAttribute('href')).toBe('/CRM/task-types');
  create.click();expect(api.create).toHaveBeenCalledWith(create);
  gear.click();expect(api.modal).toHaveBeenCalledWith('Demandes de capacité',expect.any(HTMLFormElement));
  const form=dialog.querySelector('form');
  expect([...form.querySelectorAll('input')].map(input=>[input.value,input.checked])).toEqual([['organisateur',true],['commercial',false]]);
  form.querySelector('[value="organisateur"]').checked=false;form.querySelector('[value="commercial"]').checked=true;
  tasks.call.mockRejectedValueOnce(Error('Confirmation non reçue.'));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(form.querySelector('[role="alert"]').textContent).toBe('Confirmation non reçue.');expect(form.querySelector('.primary').disabled).toBe(false);expect(dialog.close).not.toHaveBeenCalled();
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(tasks.call).toHaveBeenLastCalledWith('settings',{capacity_creators:['commercial']},{},{write:true});
  expect(admin.capacity_creators).toEqual(['commercial']);expect(dialog.close).toHaveBeenCalled();expect(api.notice).toHaveBeenCalledWith('Rôles enregistrés.');
});

test('an administrator without capacity requests in the application sees no roles setting (#1618)',async()=>{
  tasks.config.mockResolvedValue({...config,create_types:['general'],admin:true,roles:{commercial:'Commercial'}});
  await window.CrmNextTaskPage.activate();
  expect(document.querySelector('[data-task-settings]').hidden).toBe(true);expect(document.querySelector('[data-task-types-link]').hidden).toBe(false);
  document.querySelector('[data-task-settings]').click();expect(api.modal).not.toHaveBeenCalled();
});

test('other people see neither the roles setting nor a create button without the right',async()=>{
  window.CrmNextConfig.creationTypes={};api.create=jest.fn();tasks.config.mockResolvedValue({...config,create_types:['general'],admin:false});
  await window.CrmNextTaskPage.activate();
  expect(document.querySelector('[data-task-create]').hidden).toBe(true);expect(document.querySelector('[data-task-settings]').hidden).toBe(true);
  expect(document.querySelector('[data-task-types-link]').hidden).toBe(true);
});
