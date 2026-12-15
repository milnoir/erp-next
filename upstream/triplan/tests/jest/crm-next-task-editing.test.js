/* CRM Next task editing (#655): each section saves the whole task through the classic `save` contract. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const config={statuses:{new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée',needs_review:'À valider',canceled:'Annulée',completed:'Terminée'},
  types:{general:'Tâche générale',quality:'Contrôle qualité',capacity_increase:'Augmenter la capacité',development:'Modification CRM / site'},priorities:{low:'Basse',normal:'Normale',high:'Haute',urgent:'Urgente'},
  relation_types:{lead:'Lead',edition:'Édition',destination:'Destination',contact:'Contact',activite:'Activité',prestataire:'Prestataire',product:'Produit',crm_page:'Page CRM',website:'Site web',website_page:'Page du site'},
  members:[{id:9,name:'Agent'},{id:8,name:'Responsable'},{id:7,name:'Organisatrice'}],type_definitions:{}};
const DUE=Date.UTC(2027,0,4,8,30,37)/1000;
const iso=seconds=>new Date(seconds*1000).toISOString().replace('.000Z','Z');
const task=extra=>window.TriplanNextTasks.task({id:41,title:'Test — Rappeler',type:'general',status:'in_progress',priority:'high',due_at:DUE,updated_at:2,created_at:1,owner_id:8,creator_id:9,reviewer_id:0,
  assignee_ids:[8,9],assignees:[{id:8,name:'Responsable'},{id:9,name:'Agent'}],watcher_ids:[7],instructions:'<p>Texte</p>',relations:[{type:'lead',key:'1001',label:'Lead &#8211; 1001',url:'/CRM/lead?lead_id=1001'}],
  items:[],permissions:{manage:true,work:true,review:false,validate:false},progress:{resolved:0,total:0},version:3,...extra});
let host,data,controller,notify;
beforeEach(()=>{
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};delete window.TriplanNextTasks;delete window.PrototypeTasks;delete window.TriplanTaskFields;
  // The transport captures fetch when it loads: it forwards to the stub each test installs (#1187).
  {const own=window.fetch;window.fetch=(...args)=>window.fetch(...args);window.eval(read('transport.js'));window.fetch=own;}
  window.eval(read('task-data.js'));window.eval(read('tasks.js'));
  window.crypto.randomUUID=jest.fn(()=>'key-'+window.crypto.randomUUID.mock.calls.length);
  window.TriplanNextComments={mount:jest.fn(()=>({busy:()=>false,hasDraft:()=>false,destroy:jest.fn()}))};
  window.TriplanRichEditor={init:jest.fn(),getContent:jest.fn(surface=>surface.innerHTML),isUploading:jest.fn(()=>false)};
  data={mutate:jest.fn(),get:jest.fn(),history:jest.fn(),lookup:jest.fn()};notify=jest.fn();
  document.body.innerHTML='<div id="record"></div>';host=document.querySelector('#record');
});
afterEach(()=>{controller?.destroy();controller=null;delete global.fetch;delete window.TriplanReservationDropdown;});
function mount(record=task()){host.innerHTML=window.PrototypeTasks.render(record);controller=window.PrototypeTasks.mount(host.querySelector('.task-workspace'),record,{config,data,notify,openRecord:jest.fn()});return controller;}
const block=key=>host.querySelector('[data-task-block="'+key+'"]');
const pen=key=>block(key).querySelector('[data-task-edit]');
const editor=key=>block(key).querySelector('[data-task-form]');
const save=key=>editor(key).dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
const alertOf=key=>block(key).querySelector('[data-task-edit-error]');

test('the owner or requester edits mission, description and links; never a closed or submitted task',()=>{
  mount();
  expect(['mission','description','relations'].map(key=>pen(key).hidden)).toEqual([false,false,false]);expect(pen('specs').hidden).toBe(true);
  expect(pen('mission').getAttribute('aria-label')).toBe('Modifier mission');expect(block('capacity').querySelector('[data-task-edit]')).toBeNull();
  for(const extra of [{permissions:{manage:false,work:true}},{status:'completed'},{status:'canceled'},{status:'needs_review'}]){
    controller.destroy();mount(task(extra));expect(host.querySelectorAll('[data-task-edit]:not([hidden])')).toHaveLength(0);
  }
  controller.destroy();mount(task({type:'quality',type_definition:{fields:[],allow_objects:true,object_types:[]},custom_values:{}}));
  expect(pen('specs').hidden).toBe(false);expect(pen('relations').hidden).toBe(true);
});

test('the mission saves the whole task: unchanged fields as read, the deadline as a UTC instant',async()=>{
  mount();pen('mission').click();const form=editor('mission');
  expect(form.elements.title.value).toBe('Test — Rappeler');expect(document.activeElement).toBe(form.elements.title);
  expect([...form.elements.assignee_ids.selectedOptions].map(option=>option.value)).toEqual(['9','8']);expect(pen('mission').hidden).toBe(true);expect(controller.hasDraft()).toBe(true);
  form.elements.title.value='Test — Rappeler demain';form.elements.priority.value='urgent';
  data.mutate.mockResolvedValue(task({title:'Test — Rappeler demain',priority:'urgent',version:4}));save('mission');await flush();
  expect(data.mutate).toHaveBeenCalledWith(expect.objectContaining({id:41,version:3}),{operation:'save',block:'mission',key:'key-1',payload:{title:'Test — Rappeler demain',instructions:'<p>Texte</p>',
    priority:'urgent',deadline:iso(DUE),owner_id:8,reviewer_id:0,assignee_ids:[9,8],watcher_ids:[7],relations:[{type:'lead',key:'1001',label:'Lead &#8211; 1001'}],items:[]}});
  expect(editor('mission')).toBeNull();expect(block('mission').textContent).toContain('Urgente');expect(host.querySelector('#record-name').textContent).toBe('Test — Rappeler demain');
  expect(notify).toHaveBeenCalledWith('Tâche enregistrée');expect(controller.hasDraft()).toBe(false);expect(document.activeElement).toBe(pen('mission'));
  pen('mission').click();const day=editor('mission').elements.due_date.value;editor('mission').elements.due_time.value='10:15';
  data.mutate.mockResolvedValue(task({version:5}));save('mission');await flush();
  expect(data.mutate.mock.calls[1][1].payload.deadline).toBe(iso(new Date(day+'T10:15').getTime()/1000));
  pen('mission').click();block('mission').querySelector('[data-task-clear-due]').click();expect(editor('mission').elements.due_date.value).toBe('');
  data.mutate.mockResolvedValue(task({version:6,due_at:0}));save('mission');await flush();expect(data.mutate.mock.calls[2][1].payload.deadline).toBe('');
});

test('the mission refuses an owner outside the assignees and a date without time, before any request',()=>{
  mount(task({assignee_ids:[8,9,5],assignees:[{id:8,name:'Responsable'},{id:9,name:'Agent'},{id:5,name:'Ancienne'}]}));pen('mission').click();const form=editor('mission');
  expect([...form.elements.assignee_ids.options].find(option=>option.value==='5').textContent).toBe('Ancienne (indisponible)');
  [...form.elements.assignee_ids.options].forEach(option=>{option.selected=option.value==='9';});save('mission');
  expect(alertOf('mission').hidden).toBe(false);expect(alertOf('mission').textContent).toContain('Le responsable doit faire partie des assignés.');
  [...form.elements.assignee_ids.options].forEach(option=>{option.selected=option.value==='8';});form.elements.due_time.value='';save('mission');
  expect(alertOf('mission').textContent).toContain('Précisez l’heure de l’échéance.');expect(data.mutate).not.toHaveBeenCalled();expect(window.crypto.randomUUID).not.toHaveBeenCalled();
  block('mission').querySelector('[data-task-cancel]').click();expect(editor('mission')).toBeNull();expect(controller.hasDraft()).toBe(false);
});

test('the description edits rich text in the task scope and saves what the editor holds',async()=>{
  mount();pen('description').click();const form=editor('description');
  expect([form.dataset.richScope,form.dataset.richRecordId]).toEqual(['task','41']);expect(window.TriplanRichEditor.init).toHaveBeenCalledWith(block('description').querySelector('[data-task-body]'));
  form.querySelector('[data-wys-editor]').innerHTML='<p>Nouveau texte</p>';
  window.TriplanRichEditor.isUploading.mockReturnValueOnce(true);save('description');
  expect(alertOf('description').textContent).toContain('Attendez la fin de l’envoi de l’image.');expect(data.mutate).not.toHaveBeenCalled();
  data.mutate.mockResolvedValue(task({instructions:'<p>Nouveau texte</p>',version:4}));save('description');await flush();
  expect(data.mutate.mock.calls[0][1].payload).toMatchObject({instructions:'<p>Nouveau texte</p>',title:'Test — Rappeler',deadline:iso(DUE),assignee_ids:[8,9]});
  expect(block('description').querySelector('.task-rich').innerHTML).toBe('<p>Nouveau texte</p>');
});

test('an unconfirmed save is replayed as sent; cancelling it reads the task again',async()=>{
  mount();pen('mission').click();editor('mission').elements.title.value='Test — Titre A';
  data.mutate.mockRejectedValueOnce(Object.assign(Error('Confirmation non reçue. Réessayez la même action pour vérifier l’enregistrement sans doublon.'),{confirmed:false,retry:true}));save('mission');await flush();
  expect(editor('mission').elements.title.disabled).toBe(true);expect(block('mission').querySelector('[data-task-save]').disabled).toBe(false);
  expect(alertOf('mission').textContent).toContain('Confirmation non reçue');expect(pen('description').disabled).toBe(true);expect(host.querySelector('[data-task-apply]').disabled).toBe(true);
  data.mutate.mockRejectedValueOnce(Object.assign(Error('Confirmation non reçue.'),{confirmed:false}));save('mission');await flush();
  expect(data.mutate.mock.calls[1][1]).toBe(data.mutate.mock.calls[0][1]);expect(data.mutate.mock.calls[1][1]).toMatchObject({key:'key-1',payload:{title:'Test — Titre A'}});
  data.get.mockResolvedValue(task({title:'Test — Titre A',version:4}));block('mission').querySelector('[data-task-cancel]').click();await flush();
  expect(editor('mission')).toBeNull();expect(data.get).toHaveBeenCalledWith(41);expect(host.querySelector('#record-name').textContent).toBe('Test — Titre A');expect(controller.hasDraft()).toBe(false);
});

test('a changed task keeps the draft in conflict; a change elsewhere is taken in silently',async()=>{
  mount();pen('mission').click();editor('mission').elements.title.value='Mon titre';
  data.mutate.mockRejectedValueOnce(Object.assign(Error('La tâche a changé. Rechargez-la avant de réessayer ; votre brouillon est conservé.'),{confirmed:true,status:409}));save('mission');await flush();
  expect(alertOf('mission').querySelector('[data-task-refresh]').hidden).toBe(false);expect(editor('mission').elements.title.disabled).toBe(false);
  data.get.mockResolvedValue(task({title:'Titre d’un collègue',version:4}));alertOf('mission').querySelector('[data-task-refresh]').click();await flush();
  expect(editor('mission').elements.title.value).toBe('Mon titre');expect(alertOf('mission').textContent).toContain('Cette section a changé');expect(block('mission').querySelector('[data-task-save]').disabled).toBe(true);
  block('mission').querySelector('[data-task-cancel]').click();expect(host.querySelector('#record-name').textContent).toBe('Titre d’un collègue');
  pen('description').click();data.get.mockResolvedValue(task({title:'Autre',version:5}));await controller.refresh();expect(alertOf('description').hidden).toBe(true);
  data.mutate.mockResolvedValue(task({title:'Autre',version:6}));save('description');await flush();
  expect(data.mutate).toHaveBeenLastCalledWith(expect.objectContaining({version:5}),expect.objectContaining({payload:expect.objectContaining({title:'Autre'})}));
});

test('a status change waits for the open edits, and the heartbeat leaves them alone',async()=>{
  mount();pen('description').click();const status=host.querySelector('[data-task-transition]');status.elements.reason.value='Attente';
  status.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(data.mutate).not.toHaveBeenCalled();expect(host.querySelector('[data-task-feedback]').textContent).toBe('Enregistrez ou annulez les modifications avant de changer le statut.');
  await controller.heartbeat();expect(data.get).not.toHaveBeenCalled();
});

test('type answers and links use the classic form with the task lookups and decoded labels',async()=>{
  let settings;const control={validate:jest.fn(()=>''),values:jest.fn(()=>({scope:'trip'})),destroy:jest.fn()};
  window.TriplanTaskFields={mount:jest.fn((node,value)=>{settings=value;node.textContent='Formulaire';return control;})};
  const definition={title:'Contrôle',allow_objects:true,object_types:['edition'],fields:[{id:'scope',label:'Périmètre',kind:'select',required:true,options:[{value:'trip',label:'Voyage'}]}]};
  mount(task({type:'quality',type_definition:definition,custom_values:{scope:'trip',edition:{key:'3001',label:'Akida &#8211; Imsfrane'}},extra_relations:[{type:'edition',key:'3002',label:'Côte &#038; Mer',url:'/CRM/edition?edition_id=3002'}]}));
  pen('specs').click();
  expect(window.TriplanTaskFields.mount).toHaveBeenCalledWith(block('specs').querySelector('[data-task-fields]'),expect.objectContaining({definition,relationTypes:config.relation_types,lockedCapacity:[]}));
  expect(settings.values.edition.label).toBe('Akida – Imsfrane');expect(settings.relations).toEqual([{type:'edition',key:'3002',label:'Côte & Mer'}]);
  data.lookup.mockResolvedValue({items:[],more:false});await settings.lookup('upcoming_edition','Atlas',2,'signal');expect(data.lookup).toHaveBeenCalledWith('upcoming_edition','Atlas',2,'signal');
  settings.relations.push({type:'edition',key:'',label:''});
  control.validate.mockReturnValueOnce('Complétez « Périmètre ».');save('specs');expect(alertOf('specs').textContent).toContain('Complétez « Périmètre ».');
  data.mutate.mockResolvedValue(task({version:4}));save('specs');await flush();
  expect(data.mutate.mock.calls[0][1].payload).toMatchObject({custom_values:{scope:'trip'},extra_relations:[{type:'edition',key:'3002',label:'Côte & Mer'}]});expect(control.destroy).toHaveBeenCalled();
  // Without a type form the links are edited directly; a development task keeps its context's page type.
  controller.destroy();mount(task({type:'development',development:{kind:'bug',context:'crm'},relations:[{type:'crm_page',key:'crm.leads',label:'Leads',url:'/CRM/leads'}]}));
  pen('relations').click();expect(settings.definition).toEqual({fields:[],allow_objects:true,object_types:['crm_page']});expect(settings.relations).toEqual([{type:'crm_page',key:'crm.leads',label:'Leads'}]);
  settings.relations.push({type:'crm_page',key:'organisation.editions',label:'Éditions'});data.mutate.mockResolvedValue(task({version:5}));save('relations');await flush();
  expect(data.mutate.mock.calls[1][1].payload.relations).toEqual([{type:'crm_page',key:'crm.leads',label:'Leads'},{type:'crm_page',key:'organisation.editions',label:'Éditions'}]);
  expect(data.mutate.mock.calls[1][1].payload).not.toHaveProperty('custom_values');
});

test('the vendored type form keeps saved capacity rows and edits dates in the CRM Next calendar',async()=>{
  const dropdowns=[];
  window.TriplanReservationDropdown={create:jest.fn((node,options)=>{const button=document.createElement('button');button.type='button';button.className='dropdown-toggle';button.textContent=options.selectedLabel||options.placeholder||'';node.append(button);dropdowns.push({node,options});return {destroy:jest.fn()};})};
  window.eval(read('vendor/task-fields.js'));
  const definition={title:'Augmenter la capacité',allow_objects:true,object_types:['edition'],automation:{kind:'capacity_increase',repeater:'editions',edition:'edition',capacity:'capacity'},fields:[
    {id:'editions',label:'Éditions concernées',kind:'repeater',required:true,fields:[{id:'edition',label:'Édition à venir',kind:'object',required:true,object_type:'edition',upcoming:true},{id:'capacity',label:'Capacité totale souhaitée',kind:'number',required:true,min:1,integer:true}]},
    {id:'deadline',label:'Date limite',kind:'date'}]};
  mount(task({type:'capacity_increase',workflow:'capacity_increase',type_definition:definition,custom_values:{editions:[{edition:{key:'3001',label:'Atlas'},capacity:30}]},extra_relations:[],
    items:[{edition_id:3001,label:'Atlas',status:'pending',capacity_at_request:24,requested_capacity:30,confirmations:[]}],progress:{resolved:0,total:1}}));
  pen('specs').click();const specs=block('specs');
  expect(specs.querySelector('.task-create-choice').classList.contains('choice-control')).toBe(true);
  const saved=specs.querySelector('.task-schema-row');expect(saved.querySelector('[data-field-id="capacity"] input').disabled).toBe(true);expect(saved.textContent).toContain('Demande enregistrée');
  const date=specs.querySelector('[data-field-id="deadline"] input[type="date"]');date.value='2027-02-01';date.dispatchEvent(new Event('change',{bubbles:true}));
  [...specs.querySelectorAll('button')].find(button=>button.textContent==='Ajouter une ligne').click();
  const row=specs.querySelectorAll('.task-schema-row')[1],edition=dropdowns.filter(entry=>row.contains(entry.node)).at(-1);
  data.lookup.mockResolvedValue({items:[{id:3003,label:'Désert',capacity:20}],more:false});await edition.options.load('',1,null);expect(data.lookup).toHaveBeenCalledWith('upcoming_edition','',1,null);
  edition.options.onSelect({id:3003,label:'Désert',capacity:20});
  const capacity=specs.querySelectorAll('.task-schema-row')[1].querySelector('[data-field-id="capacity"] input');capacity.value='26';capacity.dispatchEvent(new Event('input',{bubbles:true}));
  data.mutate.mockResolvedValue(task({version:4}));save('specs');await flush();
  expect(data.mutate.mock.calls[0][1].payload.custom_values).toEqual({editions:[{edition:{key:'3001',label:'Atlas'},capacity:30},{edition:{key:'3003',label:'Désert',capacity:20},capacity:'26'}],deadline:'2027-02-01'});
  expect(data.mutate.mock.calls[0][1].payload.reviewer_id).toBe(0);
});

test('the data layer reads the task picker catalogue',async()=>{
  global.fetch=jest.fn(async()=>({ok:true,status:200,json:async()=>({success:true,data:{rows:[{id:3001,label:'Atlas'}],more:true}})}));
  await expect(window.TriplanNextTasks.lookup('upcoming_edition','Atl',2)).resolves.toEqual({items:[{id:3001,label:'Atlas'}],more:true});
  const body=global.fetch.mock.calls[0][1].body;expect([body.get('operation'),JSON.parse(body.get('payload'))]).toEqual(['lookup',{type:'upcoming_edition',search:'Atl',page:2}]);
});
