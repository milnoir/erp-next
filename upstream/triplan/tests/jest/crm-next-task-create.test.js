/* « Créer une tâche » in CRM Next (#655 part 4): the classic composer's fields, checks and payload, sent to the
   unchanged triplan_assignments `create` operation through the shared creation dialog. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const reply=(data,status=200)=>({ok:status<400,status,json:async()=>(status<400?{success:true,data}:{success:false,data})});
const ALL={new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée',needs_review:'À valider',canceled:'Annulée',completed:'Terminée'};
const CAPACITY_STATES={new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée',canceled:'Annulée'};
const base={active:true,allow_objects:true,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'}};
const config=()=>({statuses:ALL,priorities:{low:'Basse',normal:'Normale',high:'Haute',urgent:'Urgente'},relation_types:{lead:'Lead',edition:'Édition'},
  types:{general:'Tâche générale',capacity_increase:'Augmenter la capacité',quality_check:'Contrôle qualité'},
  type_definitions:{general:{...base,id:'general',title:'Tâche générale',version:1,icon:'fa-list-check',color:'#64748b'},
    capacity_increase:{...base,id:'capacity_increase',title:'Augmenter la capacité',version:1,object_types:['edition'],automation:{kind:'capacity_increase',repeater:'editions',edition:'edition',capacity:'capacity'},
      fields:[{id:'editions',label:'Éditions concernées',kind:'repeater',required:true,fields:[{id:'edition',label:'Édition à venir',kind:'object',required:true,object_type:'edition',upcoming:true},{id:'capacity',label:'Capacité totale souhaitée',kind:'number',required:true,min:1,max:100000,integer:true}]}]},
    quality_check:{...base,id:'quality_check',title:'Contrôle qualité',version:3,object_types:['edition'],title_rule:{enabled:true,template:'{{type}} · {{field:scope}}'},
      fields:[{id:'scope',label:'Périmètre',kind:'select',required:true,options:[{value:'trip',label:'Voyage'},{value:'provider',label:'Prestataire'}]}]}},
  initial_statuses:{general:ALL,capacity_increase:CAPACITY_STATES,quality_check:ALL},create_types:['general','capacity_increase','quality_check'],
  members:[{id:9,name:'Agent Test',roles:['Commercial'],can_validate_capacity:false},{id:8,name:'Orga Test',roles:['Organisateur'],can_validate_capacity:true}]});
let pickers,created,notice;
beforeEach(()=>{
  document.body.innerHTML='<button id="opener">Créer</button>';document.querySelector('#opener').focus();
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeMotion={animate:jest.fn()};
  window.TriplanRichEditor={init:jest.fn(),getContent:surface=>surface.innerHTML,isUploading:()=>false};
  let keys=0;window.crypto.randomUUID=jest.fn(()=>'composer-key-'+String(++keys).padStart(4,'0'));
  pickers=new Map();
  window.TriplanReservationDropdown={create:jest.fn((node,settings)=>{node.innerHTML='<button type="button" class="dropdown-toggle">'+settings.label+'</button>';const control={settings,destroy:jest.fn()};pickers.set(settings.label,control);return control;})};
  created=[];
  window.fetch=jest.fn(async(_url,{body})=>{
    const operation=body.get('operation');
    if(operation==='config')return reply(config());
    if(operation==='lookup')return reply({rows:[{id:3001,label:'Test — Atlas',capacity:24}],more:false});
    if(operation==='create'){created.push({payload:JSON.parse(body.get('payload')),key:body.get('request_key')});return reply({task:{id:77,title:'Créée',type:'general',status:'new',priority:'normal',assignees:[],version:1}});}
    return reply({message:'Inconnu'},422);
  });
  for(const name of ['transport.js','create-wizards.js','task-data.js','tasks.js','vendor/task-fields.js','vendor/task-titles.js','task-create.js'])window.eval(read(name));
  notice=jest.fn();window.CrmCreate.configure({confirm:jest.fn(async()=>true),notify:notice});
});
afterEach(()=>{window.CrmCreate.destroy();delete window.CrmCreate;delete window.TriplanNextTasks;delete window.TriplanTaskFields;delete window.TriplanTaskTitles;delete window.fetch;});
const body=()=>document.querySelector('.next-create-body');
const submit=()=>document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
const error=()=>document.querySelector('.next-create-error').textContent;
const type=(name,value)=>{const item=document.querySelector('.next-create-body [name="'+name+'"]');item.value=value;item.dispatchEvent(new Event('input',{bubbles:true}));item.dispatchEvent(new Event('change',{bubbles:true}));};
const pick=(label,row)=>pickers.get(label).settings.onSelect(row);
const assign=(...ids)=>pickers.get('Assignés').settings.onChange(ids.map(id=>({value:String(id)})));
const labels=()=>[...body().querySelectorAll('.task-create-field > span,.field > span')].map(node=>node.textContent);

test('a general task sends the classic payload with the dialog key, then opens the created task',async()=>{
  const onCreated=jest.fn();const completion=window.CrmCreate.open('task',{onCreated});await flush();
  expect(document.querySelector('#next-create-title').textContent).toBe('Créer une tâche');
  expect(fetch.mock.calls[0][1].body.get('action')).toBe('triplan_assignments');
  expect(labels()).toEqual(expect.arrayContaining(['Titre *','Type','Priorité','Échéance','État','Assignés *']));
  expect(pickers.get('Type').settings.items.map(row=>[row.value,row.icon])).toEqual([['general','fa-list-check'],['capacity_increase',undefined],['quality_check',undefined]]);
  expect(body().textContent).toContain('La première personne choisie est responsable.');
  type('title','Test — Rappeler le client');pick('Priorité',{value:'high'});type('deadline','2026-12-10');assign(8,9);
  expect(body().textContent).toContain('Responsable : Orga Test');
  submit();await flush();
  expect(created).toHaveLength(1);
  expect(created[0].key).toBe('composer-key-0001');
  expect(created[0].payload).toEqual({type:'general',title:'Test — Rappeler le client',title_mode:'manual',instructions:'',status:'new',status_reason:'',priority:'high',
    owner_id:8,assignee_ids:[8,9],watcher_ids:[],reviewer_id:0,deadline:new Date('2026-12-10T23:59:59').toISOString().replace('.000Z','Z'),relations:[],items:[],
    type_version:1,custom_values:{},extra_relations:[]});
  expect(await completion).toMatchObject({id:77,message:'Tâche créée.'});expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({id:77}));
  expect(notice).toHaveBeenCalledWith('Tâche créée.','success');expect(document.activeElement.id).toBe('opener');
});

test('the classic checks run before any request: assignees, reason, reviewer and the capacity validator',async()=>{
  window.CrmCreate.open('task');await flush();type('title','Test — Contrôle');
  submit();await flush();expect(error()).toBe('Choisissez au moins un assigné.');
  assign(9);pick('État',{value:'blocked'});
  expect(labels()).toContain('Raison *');expect(document.activeElement.textContent).toBe('État');
  body().querySelector('[name="status_reason"]').value='';submit();await flush();expect(created).toHaveLength(0);
  pick('État',{value:'needs_review'});expect(labels()).toContain('Relecteur *');expect(labels()).not.toContain('Raison *');
  submit();await flush();expect(error()).toBe('Choisissez un relecteur.');
  pick('Relecteur',{value:'8'});pick('Type',{value:'capacity_increase'});
  // A capacity request cannot start submitted for review: the state falls back to new.
  expect(pickers.get('État').settings.items.map(row=>row.value)).toEqual(['new','in_progress','blocked','canceled']);expect(pickers.get('État').settings.value).toBe('new');
  submit();await flush();expect(error()).toBe('Assignez au moins un organisateur ou administrateur ayant accès aux éditions.');
  assign(9,8);submit();await flush();expect(error()).toMatch(/^Complétez/);
  expect(created).toHaveLength(0);
});

test('a type with a title rule fills the title until it is edited, and its answers go as custom values',async()=>{
  window.CrmCreate.open('task');await flush();assign(9);pick('Type',{value:'quality_check'});
  const title=()=>body().querySelector('[name="title"]');
  expect(title().value).toBe('Contrôle qualité ·');expect(body().textContent).toContain('Titre automatique · modifiable');
  pick('Périmètre',{value:'trip',label:'Voyage'});expect(title().value).toBe('Contrôle qualité · Voyage');
  type('title','Test — Mon titre');expect(body().textContent).toContain('Titre personnalisé');
  body().querySelector('.task-create-title-helper button').click();expect(title().value).toBe('Contrôle qualité · Voyage');
  submit();await flush();
  expect(created[0].payload).toMatchObject({type:'quality_check',title:'Contrôle qualité · Voyage',title_mode:'automatic',type_version:3,custom_values:{scope:'trip'},relations:[],items:[]});
});

test('the description opens on demand and keeps its text through a type change',async()=>{
  window.CrmCreate.open('task');await flush();type('title','Test — Description');assign(9);
  expect(body().querySelector('[data-wys-editor]')).toBeNull();
  [...body().querySelectorAll('button')].find(node=>node.textContent==='Ajouter une description').click();
  const surface=body().querySelector('[data-wys-editor]');expect(window.TriplanRichEditor.init).toHaveBeenCalled();expect(document.activeElement).toBe(surface);
  surface.innerHTML='<p>Appeler avant midi.</p>';surface.dispatchEvent(new Event('input',{bubbles:true}));
  pick('Type',{value:'quality_check'});pick('Type',{value:'general'});
  expect(body().querySelector('[data-wys-editor]').innerHTML).toBe('<p>Appeler avant midi.</p>');
  type('title','Test — Description');submit();await flush();expect(created[0].payload.instructions).toBe('<p>Appeler avant midi.</p>');
});

test('an unconfirmed answer is retried with the same key and payload; a refusal takes a new key',async()=>{
  const normal=fetch.getMockImplementation();let failures=['network'];
  fetch.mockImplementation((url,options)=>{const step=options.body.get('operation')==='create'&&failures.shift();
    if(step==='network'){created.push({payload:JSON.parse(options.body.get('payload')),key:options.body.get('request_key')});return Promise.reject(Error('offline'));}
    if(step==='refused'){created.push({payload:JSON.parse(options.body.get('payload')),key:options.body.get('request_key')});return Promise.resolve(reply({message:'Ce type de tâche a changé. Fermez puis rouvrez la création pour charger ses nouveaux champs.'},409));}
    return normal(url,options);});
  const completion=window.CrmCreate.open('task');await flush();type('title','Test — Réseau');assign(9);
  submit();await flush();expect(body().inert).toBe(true);expect(document.querySelector('[type="submit"]').textContent).toBe('Réessayer la confirmation');
  submit();await flush();expect(created).toHaveLength(2);expect(created[1]).toEqual(created[0]);expect(await completion).toMatchObject({id:77});
  failures=['refused'];window.CrmCreate.open('task');await flush();type('title','Test — Type changé');assign(9);
  submit();await flush();expect(error()).toContain('Ce type de tâche a changé');expect(body().inert).toBe(false);
  submit();await flush();expect(created).toHaveLength(4);expect(created[3].key).not.toBe(created[2].key);
});

test('without an active type the dialog says so and sends nothing',async()=>{
  const normal=fetch.getMockImplementation();fetch.mockImplementation((url,options)=>options.body.get('operation')==='config'?Promise.resolve(reply({...config(),create_types:[]})):normal(url,options));
  window.CrmCreate.open('task');await flush();expect(body().textContent).toContain('Aucun type de tâche actif n’est disponible.');
  submit();await flush();expect(error()).toBe('Aucun type de tâche actif n’est disponible.');expect(created).toHaveLength(0);
});
