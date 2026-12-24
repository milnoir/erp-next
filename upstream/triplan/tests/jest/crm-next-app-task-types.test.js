/* CRM Next « Types de tâches » page (#656): ?type_id= opens the type in a tab without a record lease; its sections save through `type_save`. */
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,pageApi,loaded,config;
const type=extra=>({id:'custom_0a1b2c3d4e5f',version:2,title:'Test — Contrôle qualité',icon:'fa-clipboard-check',color:'#0f766e',active:true,allow_objects:true,object_types:['edition'],fields:[{id:'scope',label:'Périmètre',kind:'text'}],
  title_rule:{enabled:false,template:''},automation:{kind:'standard'},...extra});
beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/task-types?type_id=custom_0a1b2c3d4e5f',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loaded=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.CrmNextConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'type-key';
  for(const name of ['CrmNextTaskData','CrmNextTaskTypeData','CrmNextTaskTypes','CrmNextTaskTypesPage'])delete window[name];
  window.TriplanNextData={statuses:{},payments:{},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextPipelineDropdown={set:jest.fn()};window.CrmNextContactPhone={render:jest.fn(),validate:()=>true};
  window.CrmNextRecordActions={enhance:jest.fn()};window.CrmNextLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.CrmNextUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  config={admin:true,field_kinds:{text:'Texte court'},relation_types:{edition:'Édition'},type_icons:{},type_definitions:{custom_0a1b2c3d4e5f:type()}};
  pageApi={mount:jest.fn(),activate:jest.fn(async()=>true),reload:jest.fn(async()=>true),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(()=>[{id:'custom_0a1b2c3d4e5f',name:'Test — Contrôle qualité'}]),filters:jest.fn(()=>({}))};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loaded.push(name);
    if(name==='task-data.js')window.CrmNextTaskData={config:jest.fn(async()=>config),call:jest.fn(async(_operation,payload)=>{config={...config,type_definitions:{[payload.id]:{...payload,version:payload.version+1}}};return {data:config};})};
    else if(name==='task-types.js'||name==='task-type-editor.js')window.eval(read(name));
    else if(name==='task-types-page.js')window.CrmNextTaskTypesPage=pageApi;
    node.onload();
  });
});
async function boot(query={type_id:'custom_0a1b2c3d4e5f'}){
  window.CrmNextConfig={user:{id:9,name:'Admin',initials:'A'},canManageRecords:true,allowedPages:['task-types','tasks'],baseUrl:'http://localhost/CRM/',route:{page:'task-types',pipeline:'group',query,title:'Types de tâches'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.CrmNextEditor.create;window.CrmNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  jest.spyOn(window.CrmNextShell,'setSearchProvider');
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.CrmNextTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('type_id opens the type in a tab, read-only, with no record lease',async()=>{
  await boot();
  expect(window.CrmNextLayout.prepare).toHaveBeenCalledWith('task-types',{hasTabs:true});
  expect(loaded).toEqual(['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-types.js','task-type-editor.js','task-types-page.js']);expect(pageApi.activate).toHaveBeenCalled();
  expect(document.querySelector('#record-name').textContent).toBe('Test — Contrôle qualité');
  expect(document.querySelector('.task-type-workspace [data-task-type-block="fields"]').textContent).toContain('Périmètre');
  expect(document.querySelector('#workspace').getAttribute('aria-label')).toBe('Fiche type de tâche');
  expect(sessions).toHaveLength(0);expect(window.TriplanNextData.presence).not.toHaveBeenCalled();
  expect(pageApi.selected).toHaveBeenLastCalledWith('task-type:custom_0a1b2c3d4e5f',['task-type:custom_0a1b2c3d4e5f']);
  expect(document.querySelector('#global-search').placeholder).toBe('Rechercher un type de tâche…');
});

test('a newer version read by the list repaints the open type',async()=>{
  await boot();
  const {onTypes}=pageApi.mount.mock.calls[0][0];
  onTypes([window.CrmNextTaskTypeData.record(type({version:3,title:'Test — Contrôle renforcé'}),config)]);await flush();
  expect(document.querySelector('#record-name').textContent).toBe('Test — Contrôle renforcé');
});

test('a saved section updates the open tab and reloads the list; an open draft holds the page',async()=>{
  await boot();
  document.querySelector('[data-type-edit="identity"]').click();
  const form=document.querySelector('[data-type-form="identity"]');form.elements.title.value='Test — Contrôle renforcé';
  const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);
  document.querySelector('[data-task-type-block="identity"] [data-type-save]').click();await flush();
  expect(window.CrmNextTaskData.call).toHaveBeenCalledWith('type_save',expect.objectContaining({id:'custom_0a1b2c3d4e5f',version:2,title:'Test — Contrôle renforcé'}),{request_key:'type-key'},{write:true});
  expect(document.querySelector('#record-name').textContent).toBe('Test — Contrôle renforcé');expect(pageApi.reload).toHaveBeenCalledWith({quiet:true});
  expect(document.querySelector('#toast').textContent).toBe('Type enregistré.');
  const after=new Event('beforeunload',{cancelable:true});window.dispatchEvent(after);expect(after.defaultPrevented).toBe(false);
});

test('the pane opened without a record asks for one, not for a lead',async()=>{
  await boot({});
  // The handle of layout.js, which this file replaces.
  document.querySelector('#app').insertAdjacentHTML('beforeend','<button data-action="restore-workspace"></button>');document.querySelector('[data-action="restore-workspace"]').click();
  expect(document.querySelector('#record-content').textContent.trim()).toBe('Choisissez une fiche');
});

test('an unsafe or missing type_id shows only the list; a failed load offers a retry',async()=>{
  pageApi.activate.mockRejectedValueOnce(Error('Configuration réservée aux administrateurs.'));await boot({type_id:'../x'});
  expect(window.CrmNextLayout.prepare).toHaveBeenCalledWith('task-types',{hasTabs:false});expect(window.CrmNextTaskData.config).not.toHaveBeenCalled();
  expect(document.querySelector('#task-types-page').textContent).toContain('Configuration réservée aux administrateurs.');
  document.querySelector('[data-action="retry-task-types-page"]').click();await flush();expect(pageApi.activate).toHaveBeenCalledTimes(2);
});

test('« Autres actions » reads a task type again',async()=>{
  let menu;window.CrmNextRowContextMenu={configure:value=>{menu=value;},open:jest.fn(),close:()=>{}};
  await boot();
  document.querySelector('.identity-actions [data-context-header]').click();const [ref]=window.CrmNextRowContextMenu.open.mock.calls[0];delete window.CrmNextRowContextMenu;
  expect(ref).toMatchObject({kind:'task-type',id:'custom_0a1b2c3d4e5f'});expect((await menu.items(ref)).map(item=>item.label)).toEqual(['Ouvrir la fiche','Copier l’identifiant','Actualiser la fiche']);
  expect(document.body.textContent).not.toContain('Fiche actualisée.');await menu.run(ref,'refresh');await flush();
  expect(document.body.textContent).toContain('Fiche actualisée.');
});
