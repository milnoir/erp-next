/* CRM Next « Types de tâches » list (#656): the catalogue on the shared local collection table, and « Nouveau type » (part 2). */
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const UNCERTAIN='Confirmation non reçue. Réessayez la même action pour vérifier l’enregistrement sans doublon.';
const definition=extra=>({id:'general',version:1,title:'Tâche générale',icon:'fa-list-check',color:'#64748b',active:true,allow_objects:true,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'},...extra});
let api,options,dt,width,config,table;
beforeEach(()=>{
  sessionStorage.clear();width=900;document.body.innerHTML='<div class="list-pane"><div id="task-types-page"></div></div>';Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  window.innerWidth=1280;window.CrmNextConfig={user:{id:9}};window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};
  window.CrmNextLayout={onResize:()=>()=>{}};window.CrmNextSkeleton={shapes:{},table:()=>'',show:jest.fn(()=>()=>{})};window.CrmNextRecords={empty:({title})=>'<p class="empty">'+title+'</p>'};window.CrmNextTableReorder={mount:jest.fn()};
  window.CrmNextCollectionTable={dependencies:async()=>{},arrangeToolbar:jest.fn(),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),zoom:jest.fn(),filters:jest.fn()};
  const chrome={toolbar:document.createElement('div'),footer:document.createElement('div'),menu:document.createElement('div')};
  dt={columns:{adjust:jest.fn()},row:node=>({data:()=>table.currentData.find(row=>'task-type-'+row.id===node?.id)}),rows:()=>({data:()=>({toArray:()=>table.currentData})}),on:jest.fn(),_triplanChrome:chrome,_triplanLocalReload:jest.fn()};
  window.CrmNextTableFramework={mount:jest.fn(value=>{options=value;table={currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};return table;})};
  window.CrmNextTableChrome={mount:()=>chrome};
  config={admin:true,field_kinds:{},relation_types:{edition:'Édition'},type_icons:{'fa-list-check':'Liste','fa-users':'Équipe'},type_definitions:{general:definition(),capacity_increase:definition({id:'capacity_increase',title:'Augmenter la capacité',icon:'fa-users',object_types:['edition'],fields:[{id:'editions',kind:'repeater'}],automation:{kind:'capacity_increase'}}),
    custom_0a1b2c3d4e5f:definition({id:'custom_0a1b2c3d4e5f',title:'Ancien suivi',active:false,allow_objects:false,version:3,title_rule:{enabled:true,template:'{{type}}'}})}};
  let uuid=0;window.crypto.randomUUID=()=>String(++uuid).padStart(8,'0')+'-aaaa-4bbb-8ccc-dddddddddddd';
  window.CrmNextTaskData={config:jest.fn(async()=>config),call:jest.fn(async(_operation,payload)=>{config={...config,type_definitions:{...config.type_definitions,[payload.id]:{...payload,version:payload.version+1}}};return {data:config};})};
  window.eval(read('assets/crm-next/task-types.js'));window.eval(read('assets/crm-next/task-type-editor.js'));
  // The shell's dialog: the content in an open <dialog> that reports its closing.
  const modal=jest.fn((_title,content)=>{const dialog=document.createElement('dialog');dialog.open=true;dialog.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};dialog.append(content);document.body.append(dialog);});
  api={open:jest.fn(),notice:jest.fn(),modal,onTypes:jest.fn()};window.eval(read('assets/crm-next/task-types-page.js'));window.CrmNextTaskTypesPage.mount(api);
});
afterEach(()=>window.CrmNextTaskTypesPage.destroy());

test('the catalogue mounts a local table: type, fields, objects, automatic title, automation, status and version',async()=>{
  await window.CrmNextTaskTypesPage.activate();
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,rowIdPrefix:'task-type-'});
  expect(options.columns.map(column=>column.title)).toEqual(['Type','Champs','Objets liés','Titre automatique','Automatisation','Statut','Version']);
  const [capacity,archived]=[options.data[1],options.data[2]],cell=(name,row,type='display')=>options.columns.find(column=>column.name===name).render(null,type,row);
  expect(cell('object_types',capacity)).toBe('Édition');expect(cell('object_types',archived)).toBe('Aucun');
  expect(cell('automation',capacity)).toBe('Augmenter la capacité des éditions');expect(cell('title_rule',archived)).toBe('Oui');
  expect(cell('active',archived)).toContain('Archivé');expect(options.columns.find(column=>column.name==='active').filterValue(archived)).toBe('Archivé');
  expect(cell('fields',capacity,'sort')).toBe(1);expect(cell('name',capacity)).toContain('data-type-open="capacity_increase"');
  expect(document.querySelector('[data-types-tasks-link]').getAttribute('href')).toBe('/CRM/tasks');
  expect(api.onTypes).toHaveBeenCalledWith(options.data);expect(window.CrmNextCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
});

test('the automation filter lists only what the application runs (#1618)',async()=>{
  const choices=async()=>(await options.columns.find(column=>column.name==='automation').filterConfig.options()).map(option=>option.value);
  await window.CrmNextTaskTypesPage.activate();expect(await choices()).toEqual(['Aucune automatisation']);
  window.CrmNextTaskTypesPage.destroy();config={...config,workflows:['capacity_increase']};window.eval(read('assets/crm-next/task-types-page.js'));window.CrmNextTaskTypesPage.mount(api);
  await window.CrmNextTaskTypesPage.activate();expect(await choices()).toEqual(['Aucune automatisation','Augmenter la capacité des éditions']);
});

test('narrow panes show one card per type; a card or a row opens the type by its identifier',async()=>{
  width=400;await window.CrmNextTaskTypesPage.activate();
  const cards=[...document.querySelectorAll('#task-type-list [data-type-row]')];
  expect(cards.map(card=>card.dataset.typeRow)).toEqual(['general','capacity_increase','custom_0a1b2c3d4e5f']);
  expect(cards[2].textContent).toBe('Ancien suivi0 champ · Objets liés : AucunAucune automatisation · Titre automatiqueArchivé');
  cards[1].querySelector('[data-type-open]').click();expect(api.open).toHaveBeenCalledWith('capacity_increase');
  options.onRowClick({id:'general'});expect(api.open).toHaveBeenLastCalledWith('general');
  window.CrmNextTaskTypesPage.selected('task-type:general',['task-type:general','task-type:capacity_increase']);
  expect(cards[0].classList.contains('is-selected')).toBe(true);expect(cards[1].classList.contains('is-open')).toBe(true);expect(cards[2].classList.contains('is-open')).toBe(false);
  expect(window.CrmNextTaskTypesPage.search('capa').map(row=>row.id)).toEqual(['capacity_increase']);
});

test('a quiet reload with the same catalogue keeps the table; a change reloads its rows',async()=>{
  await window.CrmNextTaskTypesPage.activate();
  await window.CrmNextTaskTypesPage.heartbeat();expect(dt._triplanLocalReload).not.toHaveBeenCalled();
  config.type_definitions.general=definition({version:2,title:'Tâche générale v2'});
  await window.CrmNextTaskTypesPage.heartbeat();expect(dt._triplanLocalReload).toHaveBeenCalledWith(false);expect(table.currentData[0].name).toBe('Tâche générale v2');
  expect(window.CrmNextTableFramework.mount).toHaveBeenCalledTimes(1);
});

test('a refusal is shown with a retry',async()=>{
  config.admin=false;await window.CrmNextTaskTypesPage.activate();
  const error=document.querySelector('.task-type-load-error');expect(error.hidden).toBe(false);expect(error.textContent).toBe('Configuration réservée aux administrateurs.Réessayer');
  config.admin=true;error.querySelector('[data-types-retry]').click();await flush();
  expect(error.hidden).toBe(true);expect(window.CrmNextTableFramework.mount).toHaveBeenCalled();
});

test('« Nouveau type » names a blank type, saves it once with version 0, then opens it',async()=>{
  await window.CrmNextTaskTypesPage.activate();
  const button=document.querySelector('[data-type-create]');expect(button.getAttribute('aria-label')).toBe('Nouveau type');
  button.click();await flush();
  const form=document.querySelector('dialog .task-type-create'),submit=form.querySelector('[data-type-create-submit]'),feedback=form.querySelector('[data-type-create-error]');
  expect(api.modal).toHaveBeenCalledWith('Nouveau type',form);expect(form.elements.active).toBeUndefined();expect(document.activeElement).toBe(form.elements.title);
  form.elements.title.value='Test — Repérage';
  // A refusal changes nothing; an unconfirmed answer is replayed with the same key and payload.
  window.CrmNextTaskData.call.mockRejectedValueOnce(Object.assign(Error('Choisissez une icône et une couleur valides.'),{status:422,confirmed:true}));
  submit.click();await flush();
  expect(feedback.textContent).toBe('Choisissez une icône et une couleur valides.');expect(form.elements.title.disabled).toBe(false);expect(submit.textContent).toBe('Créer le type');
  window.CrmNextTaskData.call.mockRejectedValueOnce(Object.assign(Error(UNCERTAIN),{confirmed:false}));
  submit.click();await flush();
  expect(feedback.textContent).toBe(UNCERTAIN);expect(form.elements.title.disabled).toBe(true);expect(submit.textContent).toBe('Réessayer sans doublon');
  submit.click();await flush();
  const [, uncertain, replay]=window.CrmNextTaskData.call.mock.calls;
  expect(replay).toEqual(uncertain);expect(uncertain[2]).toEqual({request_key:'00000003-aaaa-4bbb-8ccc-dddddddddddd'});
  expect(uncertain[1]).toEqual({id:'custom_00000001aaaa',version:0,title:'Test — Repérage',icon:'fa-list-check',color:'#2563eb',active:true,allow_objects:true,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'}});
  expect(form.closest('dialog').open).toBe(false);expect(api.notice).toHaveBeenCalledWith('Type créé.');
  expect(table.currentData.map(row=>row.id)).toContain('custom_00000001aaaa');expect(api.open).toHaveBeenLastCalledWith('custom_00000001aaaa');
});

test('closing « Nouveau type » after an unconfirmed answer reads the catalogue again',async()=>{
  await window.CrmNextTaskTypesPage.activate();
  document.querySelector('[data-type-create]').click();await flush();
  const form=document.querySelector('dialog .task-type-create');form.elements.title.value='Test — Repérage';
  window.CrmNextTaskData.call.mockImplementationOnce(async(_operation,payload)=>{config.type_definitions[payload.id]={...payload,version:1};throw Object.assign(Error(UNCERTAIN),{confirmed:false});});
  form.querySelector('[data-type-create-submit]').click();await flush();
  const reads=window.CrmNextTaskData.config.mock.calls.length;
  form.querySelector('[data-type-create-cancel]').click();await flush();
  expect(window.CrmNextTaskData.config.mock.calls.length).toBe(reads+1);expect(table.currentData.map(row=>row.id)).toContain('custom_00000001aaaa');
  expect(api.open).not.toHaveBeenCalled();
});
