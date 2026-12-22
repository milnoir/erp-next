/* CRM Next task record (#655): the classic triplan_assignments contract, read and status change. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const config={statuses:{new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée',needs_review:'À valider',canceled:'Annulée',completed:'Terminée'},types:{general:'Tâche générale',quality:'Contrôle qualité',capacity_increase:'Augmenter la capacité'},
  priorities:{low:'Basse',normal:'Normale',high:'Haute',urgent:'Urgente'},relation_types:{lead:'Lead',edition:'Édition',prestataire:'Prestataire',crm_page:'Page CRM'},members:[{id:9,name:'Agent'},{id:8,name:'Responsable'}],type_definitions:{}};
const task=extra=>window.CrmNextTaskData.task({id:41,title:'Test — Rappeler',type:'general',status:'in_progress',priority:'high',due_at:1,updated_at:2,created_at:1,owner_id:8,creator_id:8,reviewer_id:0,assignee_ids:[9],assignees:[{id:9,name:'Agent'}],
  watcher_ids:[],instructions:'<p onclick="x()">Texte <script>alert(1)</script><a href="javascript:alert(1)">lien</a></p>',relations:[{type:'lead',key:'1001',label:'Lead 1001',url:'/CRM/lead?lead_id=1001'},{type:'crm_page',key:'p',label:'Éditions',url:'/CRM/editions'}],
  items:[],permissions:{manage:false,work:true,review:false,validate:false},progress:{resolved:0,total:0},version:3,overdue:true,...extra});
let host,data,controller,openRecord,notify;
beforeEach(()=>{
  window.CrmNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};delete window.CrmNextTaskData;delete window.CrmNextTasks;
  // The transport captures fetch when it loads: it forwards to the stub each test installs (#1187).
  {const own=window.fetch;window.fetch=(...args)=>window.fetch(...args);window.eval(read('transport.js'));window.fetch=own;}
  window.eval(read('task-data.js'));window.eval(read('tasks.js'));
  window.crypto.randomUUID=jest.fn(()=>'key-'+window.crypto.randomUUID.mock.calls.length);
  window.CrmNextComments={mount:jest.fn(()=>({busy:()=>false,hasDraft:()=>false,destroy:jest.fn()}))};
  data={mutate:jest.fn(),get:jest.fn(),history:jest.fn()};openRecord=jest.fn();notify=jest.fn();
  document.body.innerHTML='<div id="record"></div>';host=document.querySelector('#record');
});
afterEach(()=>{controller?.destroy();controller=null;delete global.fetch;});
function mount(record=task()){host.innerHTML=window.CrmNextTasks.render(record);controller=window.CrmNextTasks.mount(host.querySelector('.task-workspace'),record,{config,data,notify,openRecord});return controller;}
const form=()=>host.querySelector('[data-task-transition]');
function choose(status,reason=''){const node=form();node.elements.status.value=status;node.elements.status.dispatchEvent(new Event('change',{bubbles:true}));node.elements.reason.value=reason;node.elements.reason.dispatchEvent(new Event('input',{bubbles:true}));}
const submit=()=>form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));

test('the block of a workflow\'s items is named by the application (#1618)',()=>{
  const title=()=>{host.innerHTML=window.CrmNextTasks.render(task());return host.querySelector('[data-task-block="capacity"] h3').textContent;};
  expect(title()).toBe('Éléments');
  window.CrmNextHooks={get:name=>name==='taskItems'?{title:'Étapes & contrôles'}:undefined};window.eval(read('tasks.js'));expect(title()).toBe('Étapes & contrôles');delete window.CrmNextHooks;
});

test('the record shows the mission, a safe description, linked objects and task comments',()=>{
  mount();
  expect(host.querySelector('#record-name').textContent).toBe('Test — Rappeler');
  expect(host.querySelector('[data-task-block="mission"]').textContent).toContain('En retard');
  expect(host.querySelector('[data-task-block="mission"]').textContent).toContain('Responsable');
  const description=host.querySelector('.task-rich');expect(description.querySelector('script,[onclick]')).toBeNull();expect(description.querySelector('a').hasAttribute('href')).toBe(false);
  host.querySelector('[data-task-record="lead"]').click();expect(openRecord).toHaveBeenCalledWith('lead',1001);
  expect(host.querySelector('a.task-link').getAttribute('target')).toBe('_blank');
  expect(host.querySelector('[data-task-block="specs"]').hidden).toBe(true);expect(host.querySelector('[data-task-block="capacity"]').hidden).toBe(true);
  expect(window.CrmNextComments.mount).toHaveBeenCalledWith(host.querySelector('[data-task-block="comments"]'),{id:41,kind:'task'},expect.objectContaining({kind:'task'}));
});

test('the type form answers follow visibility rules and repeated groups',()=>{
  const definition={title:'Contrôle qualité',allow_objects:true,object_types:['prestataire'],fields:[{id:'scope',label:'Périmètre',kind:'select',options:[{value:'provider',label:'Prestataire'}]},
    {id:'hidden',label:'Caché',kind:'text',visible_when:{field:'scope',value:'trip'}},{id:'provider',label:'Prestataire contrôlé',kind:'object',object_type:'prestataire'},
    {id:'checks',label:'Contrôles',kind:'repeater',fields:[{id:'point',label:'Point',kind:'text'},{id:'done',label:'Vérifié',kind:'checkbox'}]}]};
  mount(task({type:'quality',type_definition:definition,custom_values:{scope:'provider',hidden:'Non affiché',provider:{key:'8101',label:'Transport Test'},checks:[{point:'Assurance',done:true},{point:'Freins',done:false}]}}));
  const specs=host.querySelector('[data-task-block="specs"]');
  expect(specs.hidden).toBe(false);expect(specs.textContent).toContain('Prestataire');expect(specs.textContent).not.toContain('Non affiché');
  expect(specs.querySelectorAll('.task-spec-row')).toHaveLength(2);expect(specs.querySelector('.task-spec-row').querySelectorAll('dl')).toHaveLength(1);
  specs.querySelector('[data-task-record="provider"]').click();expect(openRecord).toHaveBeenCalledWith('provider',8101);
});

test('capacity requests list each edition with its calls; completing waits for every edition',()=>{
  const record=task({type:'capacity_increase',workflow:'capacity_increase',permissions:{manage:true,work:true},progress:{resolved:1,total:2},items:[
    {edition_id:3001,label:'Atlas',status:'pending',capacity_at_request:24,requested_capacity:30,confirmed_capacity:30,applied_capacity:0,confirmations:[{provider_id:8101,contact:'Accueil',capacity:30,called_at:1,note:'OK'}]},
    {edition_id:3002,label:'Édition inaccessible',status:'applied',restricted:true}]});
  mount(record);
  const capacity=host.querySelector('[data-task-block="capacity"]');
  expect(capacity.hidden).toBe(false);expect(capacity.querySelectorAll('.task-item')).toHaveLength(2);expect(capacity.querySelector('.task-calls').textContent).toContain('Accueil');
  expect(capacity.querySelectorAll('[data-task-record="edition"]')).toHaveLength(1);
  expect([...form().elements.status.options].map(option=>option.value)).not.toContain('completed');
  expect(window.CrmNextTasks.available({...record,progress:{resolved:0,total:0}})).not.toContain('completed');
  expect(window.CrmNextTasks.available({...record,progress:{resolved:2,total:2}})).toContain('completed');
  expect(host.querySelector('[data-task-block="mission"]').textContent).not.toContain('Relecteur');
});

test('WordPress-encoded titles read as text and never become markup',()=>{
  mount(task({relations:[{type:'edition',key:'3001',label:'Akida &#8211; Imsfrane &#038; Bin',url:'/CRM/edition?edition_id=3001'},{type:'lead',key:'5',label:'&lt;img src=x onerror=alert(1)&gt;',url:'/CRM/lead?lead_id=5'}],
    type:'capacity_increase',workflow:'capacity_increase',items:[{edition_id:3001,label:'Akida &#8211; Imsfrane &#038; Bin',status:'pending',capacity_at_request:19,requested_capacity:40,confirmations:[]},{edition_id:3002,label:'Édition &#8211; privée',status:'applied',restricted:true}],progress:{resolved:1,total:2}}));
  expect(host.querySelector('[data-task-record="edition"]').textContent).toBe('Akida – Imsfrane & Bin');
  expect(host.querySelector('[data-task-record="lead"]').textContent).toBe('<img src=x onerror=alert(1)>');expect(host.querySelector('.task-relations img')).toBeNull();
  expect(host.querySelector('.task-item .task-muted').textContent).toBe('Édition – privée');
});

test('only the offered transitions appear, with the reason the policy requires',()=>{
  const record=task();
  expect(window.CrmNextTasks.available(record)).toEqual(['blocked','completed']);
  expect(window.CrmNextTasks.available({...record,reviewer_id:8})).toEqual(['blocked','needs_review']);
  expect(window.CrmNextTasks.available({...record,status:'needs_review',reviewer_id:9,permissions:{review:true}})).toEqual(['in_progress','completed']);
  expect(window.CrmNextTasks.available({...record,status:'completed'})).toEqual([]);
  expect(window.CrmNextTasks.reasonRequired({...record,status:'needs_review'},'in_progress')).toBe(true);
  expect(window.CrmNextTasks.reasonRequired({...record,status:'new'},'in_progress')).toBe(false);
  mount({...record,status:'completed'});expect(form()).toBeNull();expect(host.querySelector('[data-task-block="status"]').textContent).toContain('Seul le responsable');
});

test('a transition sends the expected version and request key, then repaints from the service',async()=>{
  mount();const fresh=task({status:'blocked',status_reason:'Attente',version:4});data.mutate.mockResolvedValue(fresh);
  choose('blocked');expect(form().elements.reason.required).toBe(true);expect(host.querySelector('[data-task-reason-label]').textContent).toBe('Raison');
  choose('blocked','Attente');submit();await flush();
  expect(data.mutate).toHaveBeenCalledWith(expect.objectContaining({id:41,version:3}),{operation:'transition',payload:{status:'blocked',reason:'Attente'},key:'key-1'});
  expect(host.querySelector('[data-task-block="status"]').textContent).toContain('Attente');expect(host.querySelector('[data-task-feedback]').textContent).toBe('Statut enregistré.');
  expect(controller.hasDraft()).toBe(false);
});

test('an uncertain answer freezes the request and replays the same key; a refusal frees it',async()=>{
  mount();data.mutate.mockRejectedValueOnce(Object.assign(Error('Confirmation non reçue.'),{confirmed:false,retry:true}));
  choose('completed','Fait');submit();await flush();
  expect(form().elements.status.disabled).toBe(true);expect(form().elements.reason.value).toBe('Fait');expect(host.querySelector('[data-task-apply]').textContent).toBe('Réessayer sans doublon');expect(controller.hasDraft()).toBe(true);
  await controller.refresh();expect(data.get).not.toHaveBeenCalled();
  data.mutate.mockRejectedValueOnce(Object.assign(Error('La tâche a changé.'),{confirmed:true,status:409}));submit();await flush();
  expect(data.mutate.mock.calls[1][1]).toBe(data.mutate.mock.calls[0][1]);expect(data.mutate.mock.calls[1][1].key).toBe('key-1');
  expect(form().elements.status.disabled).toBe(false);expect(host.querySelector('[data-task-apply]').textContent).toBe('Appliquer le statut');
  expect(host.querySelector('[data-task-feedback] [data-task-refresh]')).not.toBeNull();
  data.get.mockResolvedValue(task({version:5}));host.querySelector('[data-task-feedback] [data-task-refresh]').click();await flush();
  expect(data.get).toHaveBeenCalledWith(41);
});

test('history loads on demand with transition labels and older pages',async()=>{
  mount();data.history.mockResolvedValueOnce(Array.from({length:50},(_,index)=>({id:100-index,actor_name:'Agent',event_type:'transition',label:'Statut modifié',payload:{from:'new',to:'in_progress',reason:'Go'},created_at:1})));
  host.querySelector('[data-task-history]').click();await flush();
  expect(data.history).toHaveBeenCalledWith(41,0);expect(host.querySelectorAll('.task-history li')).toHaveLength(50);expect(host.querySelector('.task-history').textContent).toContain('Nouvelle → En cours · Go');
  data.history.mockResolvedValueOnce([{id:3,actor_name:'Responsable',event_type:'created',label:'Tâche créée',payload:{},created_at:1}]);
  host.querySelector('[data-task-history]').click();await flush();
  expect(data.history).toHaveBeenLastCalledWith(41,51);expect(host.querySelectorAll('.task-history li')).toHaveLength(51);expect(host.querySelector('[data-task-history]')).toBeNull();
});

test('the heartbeat refreshes quietly but never over a reason being typed',async()=>{
  mount();data.get.mockResolvedValue(task({title:'Nouveau titre',name:'Nouveau titre'}));
  choose('blocked','En cours de rédaction');await controller.heartbeat();expect(data.get).not.toHaveBeenCalled();
  choose('blocked','');await controller.heartbeat();expect(data.get).toHaveBeenCalledTimes(1);expect(notify).not.toHaveBeenCalled();
});

test('the data layer posts the classic action and classifies refusals and lost answers',async()=>{
  global.fetch=jest.fn(async()=>({ok:true,status:200,json:async()=>({success:true,data:{rows:[{id:7,title:'T',assignees:[{id:9,name:'Agent'}],progress:{resolved:0,total:0}}],total:1,counts:{new:'1'}}})}));
  const result=await window.CrmNextTaskData.list({scope:'mine',start:20,length:50,search:'x'});
  const body=global.fetch.mock.calls[0][1].body;
  expect([body.get('action'),body.get('operation'),body.get('start'),body.get('length')]).toEqual(['triplan_assignments','list','20','50']);
  expect(JSON.parse(result.payload.payload)).toEqual({scope:'mine',start:20,length:50,search:'x'});expect(result.counts).toEqual({new:1});
  global.fetch=jest.fn(async()=>({ok:false,status:409,json:async()=>({success:false,data:{message:'La tâche a changé.'}})}));
  await expect(window.CrmNextTaskData.mutate({id:7,version:2},{operation:'transition',payload:{},key:'k'})).rejects.toMatchObject({confirmed:true,status:409,message:'La tâche a changé.'});
  expect(global.fetch.mock.calls[0][1].body.get('request_key')).toBe('k');
  global.fetch=jest.fn(async()=>{throw TypeError('offline');});
  await expect(window.CrmNextTaskData.mutate({id:7,version:2},{operation:'transition',payload:{},key:'k'})).rejects.toMatchObject({confirmed:false,retry:true});
  global.fetch=jest.fn(async()=>({ok:false,status:500,json:async()=>({success:false,data:{message:'Erreur'}})}));
  await expect(window.CrmNextTaskData.get(7)).rejects.toMatchObject({confirmed:false,message:'Tâches indisponibles. Réessayez.'});
});
