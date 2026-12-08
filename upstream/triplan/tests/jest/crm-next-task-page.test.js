/* CRM Next « Tâches » list (#655): classic filters, counts, server sort and pages, export payload. */
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/task-page.js'),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const config={statuses:{new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée'},types:{general:'Tâche générale',capacity_increase:'Augmenter la capacité'},priorities:{normal:'Normale',urgent:'Urgente'},
  type_definitions:{general:{icon:'fa-list-check',color:'#64748b'},capacity_increase:{icon:'fa-users" onclick="x',color:'red'}}};
const row=extra=>({id:7,title:'Test — Tâche',type:'general',status:'new',priority:'urgent',due_at:1,updated_at:2,assignees:[{id:9,name:'Agent'}],overdue:true,progress:{resolved:1,total:2},version:1,...extra});
let api,options,dt,width,tasks,callback;
function mountPage(){
  window.eval(source);window.PrototypeTaskPage.mount(api);
}
beforeEach(()=>{
  sessionStorage.clear();width=900;document.body.innerHTML='<div class="list-pane"><div id="tasks-page"></div></div>';Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  window.innerWidth=1280;window.TriplanNextConfig={user:{id:9}};window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeTasks={tones:{new:'past_trip'}};
  window.PrototypeLayout={onResize:()=>()=>{}};window.PrototypeSkeleton={shapes:{},table:()=>'',show:jest.fn(()=>()=>{})};window.PrototypeRecords={empty:({title})=>'<p class="empty">'+title+'</p>'};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={dependencies:async()=>{},arrangeToolbar:jest.fn(),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),zoom:jest.fn()};
  window.TriplanPipelineDropdown={set:jest.fn()};
  const chrome={toolbar:document.createElement('div'),footer:document.createElement('div'),menu:document.createElement('div')};
  dt={columns:{adjust:jest.fn()},row:()=>({data:()=>undefined}),on:jest.fn(),search:()=>'',ajax:{reload:jest.fn(()=>dt._load())},_triplanChrome:chrome,_triplanSortState:{}};
  dt._load=()=>options.serverDatatableOverrides.ajax({draw:1,start:0,length:50,search:{value:''}},value=>{callback=value;});
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;const node=document.createElement('table');document.querySelector('#task-datatable').append(node);dt._triplanTableElement=node;return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:()=>chrome};
  tasks={config:jest.fn(async()=>config),list:jest.fn(async filters=>({rows:[row()],total:1,counts:{new:1,blocked:2},payload:{action:'triplan_assignments',operation:'list',payload:JSON.stringify(filters)}}))};window.TriplanNextTasks=tasks;
  api={open:jest.fn(),notice:jest.fn(),modal:jest.fn()};mountPage();
});
afterEach(()=>window.PrototypeTaskPage.destroy());

test('the list asks the service for my tasks first, with its filters, sort and page size',async()=>{
  await window.PrototypeTaskPage.activate();dt._triplanSortState={col:'due_at',dir:'asc'};await dt._load();
  expect(options).toMatchObject({mode:'server',serverSort:true,pageLength:20});expect(options.columns.filter(column=>column.orderable).map(column=>column.name)).toEqual(['id','title','type','status','priority','due_at','updated_at']);
  expect(tasks.list).toHaveBeenLastCalledWith({scope:'mine',type:'',priority:'',overdue:false,status:'',start:0,length:50,search:'',sort:'due_at',direction:'asc'},expect.anything());
  expect(callback).toMatchObject({data:[expect.objectContaining({id:7})],recordsTotal:1});expect(dt._triplanFilterPayload.operation).toBe('list');
  dt._triplanSortState={col:'assignees',dir:'asc'};await dt._load();expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({sort:'updated_at',direction:'desc'});
  const status=window.TriplanPipelineDropdown.set.mock.calls.filter(([field])=>field.dataset.pipeField==='status').at(-1);
  expect(status[2]).toEqual({'':3,new:1,in_progress:0,blocked:2});
});

test('a pipeline choice is saved for the session and reloads from the first page',async()=>{
  await window.PrototypeTaskPage.activate();dt.ajax.reload.mockClear();
  document.querySelector('[data-pipe-field="due"]').dispatchEvent(new CustomEvent('triplan:pipeline-select',{bubbles:true,detail:{group:'due',value:'overdue'}}));
  document.querySelector('[data-pipe-field="scope"]').dispatchEvent(new CustomEvent('triplan:pipeline-select',{bubbles:true,detail:{group:'scope',value:'everyone'}}));
  await flush();
  expect(dt.ajax.reload).toHaveBeenCalledWith(null,true);expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({overdue:true,scope:'mine'});
  expect(JSON.parse(sessionStorage.getItem('triplan-next-tasks:9'))).toMatchObject({due:'overdue',scope:'mine'});
  window.PrototypeTaskPage.destroy();sessionStorage.setItem('triplan-next-tasks:9',JSON.stringify({scope:'all',type:'removed',status:'blocked'}));mountPage();await window.PrototypeTaskPage.activate();
  expect(window.PrototypeTaskPage.filters()).toMatchObject({scope:'all',type:'',status:'blocked'});
});

test('cells keep the classic wording and export plain values; an unsafe type icon is dropped',async()=>{
  await window.PrototypeTaskPage.activate();const columns=Object.fromEntries(options.columns.map(column=>[column.name,column]));const value=row();
  expect(columns.due_at.render(value.due_at,'display',value)).toContain('En retard');expect(columns.priority.render('urgent','display',value)).toContain('fa-flag');
  expect(columns.progress.exportValue(value)).toBe('1 / 2');expect(columns.assignees.exportValue(value)).toBe('Agent');expect(columns.status.exportValue(value)).toBe('Nouvelle');
  expect(columns.type.render('capacity_increase','display',row({type:'capacity_increase'}))).not.toContain('onclick');
  expect(columns.type.render('general','display',value)).toContain('fa-list-check');
});

test('narrow panes show one card per task that opens the record',async()=>{
  width=500;await window.PrototypeTaskPage.activate();await dt._load();
  expect(document.querySelector('#task-list').hidden).toBe(false);const card=document.querySelector('.task-list-row[data-id="7"]');
  expect(card.textContent).toContain('1 / 2 éditions');card.querySelector('[data-task-open]').click();expect(api.open).toHaveBeenCalledWith(7);
  window.PrototypeTaskPage.selected('task:7',['task:7']);expect(card.classList.contains('is-selected')).toBe(true);
  tasks.list.mockResolvedValueOnce({rows:[],total:0,counts:{},payload:{}});await dt._load();expect(document.querySelector('#task-list').textContent).toBe('Aucune tâche');
});

test('an empty wide table says so under its header, and the message leaves with the first row',async()=>{
  tasks.list.mockResolvedValueOnce({rows:[],total:0,counts:{},payload:{}});await window.PrototypeTaskPage.activate();await dt._load();
  expect(document.querySelector('#task-table-region .table-empty-state').textContent).toBe('Aucune tâche');
  await dt._load();expect(document.querySelector('#task-table-region .table-empty-state')).toBeNull();
});

test('a failed read offers a retry; the shell search looks through every accessible task',async()=>{
  await window.PrototypeTaskPage.activate();tasks.list.mockRejectedValueOnce(Error('Tâches indisponibles. Réessayez.'));await dt._load();
  expect(document.querySelector('.task-load-error').hidden).toBe(false);expect(callback.data).toEqual([]);
  dt.ajax.reload.mockClear();document.querySelector('[data-task-retry]').click();await flush();expect(dt.ajax.reload).toHaveBeenCalled();
  const found=await window.PrototypeTaskPage.search('Atlas');
  expect(tasks.list.mock.calls.at(-1)[0]).toMatchObject({scope:'all',search:'Atlas',length:20});expect(found[0]).toMatchObject({id:7,name:'Test — Tâche',trip:'Nouvelle · En retard'});
});

test('« Créer une tâche » follows the creation right; administrators choose who may ask for capacity',async()=>{
  // #655 part 4: the composer opens through the app; the setting is the classic `settings` operation.
  window.TriplanNextConfig.creationTypes={task:{label:'Tâche'}};api.create=jest.fn();
  const admin={...config,create_types:['general'],admin:true,roles:{administrator:'Administrateur',organisateur:'Organisateur',commercial:'Commercial'},capacity_creators:['organisateur']};
  tasks.config.mockResolvedValue(admin);
  tasks.call=jest.fn(async(_operation,payload)=>({data:{...admin,capacity_creators:payload.capacity_creators}}));
  let dialog;api.modal.mockImplementation((_title,content)=>{dialog=document.createElement('dialog');dialog.close=jest.fn();dialog.append(content);document.body.append(dialog);});
  await window.PrototypeTaskPage.activate();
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

test('other people see neither the roles setting nor a create button without the right',async()=>{
  window.TriplanNextConfig.creationTypes={};api.create=jest.fn();tasks.config.mockResolvedValue({...config,create_types:['general'],admin:false});
  await window.PrototypeTaskPage.activate();
  expect(document.querySelector('[data-task-create]').hidden).toBe(true);expect(document.querySelector('[data-task-settings]').hidden).toBe(true);
  expect(document.querySelector('[data-task-types-link]').hidden).toBe(true);
});
