/* CRM Next capacity requests (#655 part 3): each edition is handled through the classic confirm_item, apply_item and close_item operations. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const config={statuses:{new:'Nouvelle',in_progress:'En cours',blocked:'Bloquée',needs_review:'À valider',canceled:'Annulée',completed:'Terminée'},
  types:{capacity_increase:'Augmenter la capacité'},priorities:{low:'Basse',normal:'Normale',high:'Haute',urgent:'Urgente'},
  relation_types:{edition:'Édition',prestataire:'Prestataire'},members:[{id:9,name:'Agent'},{id:8,name:'Organisatrice'}],type_definitions:{}};
const CALLED=Date.UTC(2026,11,3,9,0,0)/1000;
const iso=seconds=>new Date(seconds*1000).toISOString().replace('.000Z','Z');
const ready={edition_id:3001,label:'Test — Atlas',capacity_at_request:24,requested_capacity:28,status:'ready',confirmed_capacity:28,applied_capacity:0,reason:'',
  confirmations:[{provider_id:8101,contact:'Accueil Test',capacity:28,called_at:CALLED,note:'Deux minibus.'}]};
const waiting={edition_id:3002,label:'Test — Côte',capacity_at_request:17,requested_capacity:22,status:'pending',confirmed_capacity:0,applied_capacity:0,reason:'',confirmations:[]};
const task=extra=>window.TriplanNextTasks.task({id:41,title:'Test — Places',type:'capacity_increase',workflow:'capacity_increase',status:'in_progress',priority:'normal',due_at:0,updated_at:2,created_at:1,
  owner_id:8,creator_id:9,reviewer_id:0,assignee_ids:[8,9],assignees:[{id:8,name:'Organisatrice'},{id:9,name:'Agent'}],watcher_ids:[],instructions:'',relations:[],items:[ready,waiting],
  permissions:{manage:true,work:true,review:false,validate:true},progress:{resolved:0,total:2},version:3,...extra});
const providers=[{id:8101,label:'Test — Transport Atlas'},{id:8102,label:'Test — Riad'}];
const editions=[{id:3001,label:'Test — Atlas',capacity:24},{id:3003,label:'Test — Désert',capacity:20}];
let host,data,controller,notify,pickers;
beforeEach(()=>{
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};delete window.TriplanNextTasks;delete window.PrototypeTasks;window.eval(read('task-data.js'));window.eval(read('tasks.js'));
  window.crypto.randomUUID=jest.fn(()=>'key-'+window.crypto.randomUUID.mock.calls.length);
  window.TriplanNextComments={mount:jest.fn(()=>({busy:()=>false,hasDraft:()=>false,destroy:jest.fn()}))};
  pickers=[];
  window.TriplanReservationDropdown={create:jest.fn((node,settings)=>{node.innerHTML='<button type="button" class="dropdown-toggle">'+(settings.selectedLabel||settings.placeholder)+'</button>';const control={settings,destroy:jest.fn()};pickers.push(control);return control;})};
  data={mutate:jest.fn(),get:jest.fn(),history:jest.fn(),edition:jest.fn(async(id,edition)=>({id:edition,label:'Test',capacity:17,version:'v17'})),
    lookup:jest.fn(async(type,search)=>({items:(type==='prestataire'?providers:editions).filter(row=>!/^\d+$/.test(search)||String(row.id)===search),more:false}))};
  notify=jest.fn();document.body.innerHTML='<div id="record"></div>';host=document.querySelector('#record');
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanReservationDropdown;});
function mount(record=task(),extra={}){host.innerHTML=window.PrototypeTasks.render(record);controller=window.PrototypeTasks.mount(host.querySelector('.task-workspace'),record,{config,data,notify,openRecord:jest.fn(),...extra});return controller;}
const block=()=>host.querySelector('[data-task-block="capacity"]');
const card=id=>block().querySelector('[data-task-item="'+id+'"]');
const actions=id=>[...card(id).querySelectorAll('.task-item-actions button')].map(button=>button.textContent.trim());
const form=()=>block().querySelector('[data-task-act]');
const submit=node=>node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
const alertText=()=>form().querySelector('[data-task-act-error]').textContent;

test('an assigned organiser handles each open request; everyone else reads it',async()=>{
  mount();await flush();
  expect(actions(3001)).toEqual(['Consigner les appels','Valider et appliquer','Indisponible']);expect(actions(3002)).toEqual(['Consigner les appels','Indisponible']);
  expect(data.lookup).toHaveBeenCalledWith('prestataire','8101');expect(card(3001).querySelector('.task-calls').textContent).toContain('Test — Transport Atlas');
  expect(block().querySelector('[data-task-add-edition]').textContent).toContain('Ajouter une édition');
  for(const [extra,add] of [[{permissions:{manage:true,work:true,validate:false}},true],[{status:'completed'},false],[{status:'needs_review'},false],[{items:[{...ready,status:'applied',applied_capacity:28},{...waiting,status:'unavailable',reason:'Complet.'}]},true]]){
    controller.destroy();mount(task(extra));expect(block().querySelectorAll('.task-item-actions')).toHaveLength(0);expect(Boolean(block().querySelector('[data-task-add-edition]'))).toBe(add);
  }
  // Tasks with a type form add editions through their form (part 2), not here.
  controller.destroy();mount(task({type_definition:{fields:[]},custom_values:{}}));expect(block().querySelector('[data-task-add-edition]')).toBeNull();expect(actions(3002)).toHaveLength(2);
});

test('logging calls reads the edition first and sends the classic confirmation',async()=>{
  mount();await flush();card(3002).querySelector('[data-task-item-confirm]').click();
  expect(form().closest('[data-task-item]').dataset.taskItem).toBe('3002');expect(form().querySelector('[data-task-act-submit]').disabled).toBe(true);
  expect(card(3001).querySelector('[data-task-item-apply]').disabled).toBe(true);expect(controller.hasDraft()).toBe(true);
  await flush();
  expect(data.edition).toHaveBeenCalledWith(41,3002,expect.objectContaining({signal:expect.anything()}));
  expect(form().querySelector('[data-task-act-context]').textContent).toContain('Capacité actuelle : 17 places.');
  expect([form().elements.total.value,form().elements.total.min]).toEqual(['22','18']);expect(form().querySelector('[data-task-act-submit]').disabled).toBe(false);
  const row=form().querySelector('[data-task-call]');expect(row.querySelector('legend').textContent).toBe('Prestataire 1');expect(row.querySelector('[data-task-call-remove]').hidden).toBe(true);
  pickers.at(-1).settings.onSelect({id:8102,label:'Test — Riad'});
  row.querySelector('[name="contact"]').value='Réception';row.querySelector('[name="capacity"]').value='22';row.querySelector('[name="called_at"]').value='2026-12-03T10:30';row.querySelector('[name="note"]').value='Chambres confirmées.';
  submit(form());expect(data.mutate).not.toHaveBeenCalled();
  form().elements.attested.checked=true;form().elements.total.focus();
  const saved={...waiting,status:'ready',confirmed_capacity:22,confirmations:[{provider_id:8102,contact:'Réception',capacity:22,called_at:CALLED,note:'Chambres confirmées.'}]};
  data.mutate.mockResolvedValue(task({version:4,items:[ready,saved]}));submit(form());await flush();
  expect(data.mutate).toHaveBeenCalledWith(expect.objectContaining({id:41,version:3}),{operation:'confirm_item',block:'capacity',key:'key-1',payload:{edition_id:3002,edition_version:'v17',confirmed_capacity:22,attested:true,
    confirmations:[{provider_id:8102,contact:'Réception',capacity:22,called_at:iso(new Date('2026-12-03T10:30').getTime()/1000),note:'Chambres confirmées.'}]}});
  expect(form()).toBeNull();expect(notify).toHaveBeenCalledWith('Appels consignés');expect(document.activeElement).toBe(card(3002).querySelector('[data-task-item-apply]'));
  expect(pickers.at(-1).destroy).toHaveBeenCalled();expect(controller.hasDraft()).toBe(false);
});

test('saved calls are offered again; a missing provider is refused before any request',async()=>{
  mount(task({items:[{...ready,status:'pending',confirmations:[{restricted:true,provider_id:0},ready.confirmations[0]]},waiting]}));await flush();
  card(3001).querySelector('[data-task-item-confirm]').click();await flush();
  expect(form().textContent).toContain('Les appels vers un prestataire inaccessible seront remplacés par cette liste.');
  const rows=()=>form().querySelectorAll('[data-task-call]');expect(rows()).toHaveLength(1);
  expect(pickers.at(-1).settings).toMatchObject({value:'8101',selectedLabel:'Test — Transport Atlas'});expect(rows()[0].querySelector('[name="contact"]').value).toBe('Accueil Test');
  form().querySelector('[data-task-call-add]').click();expect(rows()).toHaveLength(2);expect(rows()[1].querySelector('legend').textContent).toBe('Prestataire 2');
  expect([...rows()].map(row=>row.querySelector('[data-task-call-remove]').hidden)).toEqual([false,false]);
  const second=rows()[1];second.querySelector('[name="contact"]').value='Hôtel';second.querySelector('[name="capacity"]').value='4';second.querySelector('[name="note"]').value='Quatre chambres.';
  form().elements.attested.checked=true;submit(form());
  expect(alertText()).toContain('Choisissez le prestataire appelé.');expect(data.mutate).not.toHaveBeenCalled();expect(window.crypto.randomUUID).not.toHaveBeenCalled();
  second.querySelector('[data-task-call-remove]').click();expect(rows()).toHaveLength(1);expect(rows()[0].querySelector('[data-task-call-remove]').hidden).toBe(true);
  form().querySelector('[data-task-act-cancel]').click();expect(form()).toBeNull();expect(document.activeElement).toBe(card(3001).querySelector('[data-task-item-confirm]'));
});

test('applying asks first, then replays an unconfirmed request without asking again',async()=>{
  const confirm=jest.fn(async()=>false);mount(task(),{confirm});await flush();
  card(3001).querySelector('[data-task-item-apply]').click();await flush();
  expect(confirm).toHaveBeenCalledWith('Appliquer la capacité ?','Appliquer 28 places au total pour Test — Atlas et informer les commerciaux ?');expect(data.mutate).not.toHaveBeenCalled();
  confirm.mockResolvedValue(true);data.mutate.mockRejectedValueOnce(Object.assign(Error('Confirmation non reçue.'),{confirmed:false}));
  card(3001).querySelector('[data-task-item-apply]').click();await flush();
  expect(data.mutate).toHaveBeenCalledWith(expect.objectContaining({version:3}),{operation:'apply_item',block:'capacity',payload:{edition_id:3001},key:'key-1'});
  const feedback=block().querySelector('[data-task-capacity-feedback]');expect(feedback.textContent).toContain('Confirmation non reçue.');
  expect(card(3002).querySelector('[data-task-item-confirm]').disabled).toBe(true);expect(host.querySelector('[data-task-apply]').disabled).toBe(true);expect(controller.hasDraft()).toBe(true);
  await controller.heartbeat();expect(data.get).not.toHaveBeenCalled();
  data.mutate.mockResolvedValue(task({version:4,items:[{...ready,status:'applied',applied_capacity:28},waiting],progress:{resolved:1,total:2}}));
  feedback.querySelector('[data-task-act-retry]').click();await flush();
  expect(confirm).toHaveBeenCalledTimes(2);expect(data.mutate.mock.calls[1][1]).toBe(data.mutate.mock.calls[0][1]);
  expect(notify).toHaveBeenCalledWith('Capacité appliquée');expect(card(3001).querySelector('.task-item-actions')).toBeNull();expect(controller.hasDraft()).toBe(false);
});

test('an unconfirmed request can be abandoned, which reads the task again',async()=>{
  mount(task(),{confirm:jest.fn(async()=>true)});await flush();
  data.mutate.mockRejectedValueOnce(Object.assign(Error('Confirmation non reçue.'),{confirmed:false}));card(3001).querySelector('[data-task-item-apply]').click();await flush();
  data.get.mockResolvedValue(task({version:4}));block().querySelector('[data-task-act-drop]').click();await flush();
  expect(data.get).toHaveBeenCalledWith(41);expect(card(3001).querySelector('[data-task-item-apply]').disabled).toBe(false);expect(controller.hasDraft()).toBe(false);
});

test('marking a request unavailable needs a reason',async()=>{
  mount();await flush();card(3002).querySelector('[data-task-item-close]').click();
  expect(form().dataset.taskAct).toBe('close');expect(document.activeElement).toBe(form().elements.reason);
  submit(form());expect(data.mutate).not.toHaveBeenCalled();
  form().elements.reason.value='  Hôtel complet.  ';data.mutate.mockResolvedValue(task({version:4,items:[ready,{...waiting,status:'unavailable',reason:'Hôtel complet.'}]}));
  submit(form());await flush();
  expect(data.mutate.mock.calls[0][1]).toEqual({operation:'close_item',block:'capacity',key:'key-1',payload:{edition_id:3002,reason:'Hôtel complet.'}});
  expect(card(3002).textContent).toContain('Hôtel complet.');expect(notify).toHaveBeenCalledWith('Capacité indisponible');
});

test('a changed request puts the form in conflict; a changed edition is read again on demand',async()=>{
  mount();await flush();card(3002).querySelector('[data-task-item-confirm]').click();await flush();
  data.get.mockResolvedValue(task({version:4,items:[ready,{...waiting,status:'unavailable',reason:'Clôturée ailleurs.'}]}));await controller.refresh();
  expect(alertText()).toContain('Cette demande a changé.');expect(form().querySelector('[data-task-act-submit]').disabled).toBe(true);
  form().querySelector('[data-task-act-cancel]').click();expect(card(3002).textContent).toContain('Clôturée ailleurs.');expect(card(3002).querySelector('.task-item-actions')).toBeNull();
  controller.destroy();mount();await flush();card(3002).querySelector('[data-task-item-confirm]').click();await flush();
  const row=form().querySelector('[data-task-call]');pickers.at(-1).settings.onSelect({id:8102,label:'Test — Riad'});
  row.querySelector('[name="contact"]').value='Réception';row.querySelector('[name="capacity"]').value='22';row.querySelector('[name="note"]').value='Chambres.';form().elements.attested.checked=true;
  data.mutate.mockRejectedValueOnce(Object.assign(Error('L’édition a changé. Actualisez son contexte avant de confirmer.'),{confirmed:true,status:409}));submit(form());await flush();
  const box=form().querySelector('[data-task-act-error]');expect(box.hidden).toBe(false);expect(box.querySelector('[data-task-act-reload]').hidden).toBe(false);expect(row.querySelector('[name="contact"]').disabled).toBe(false);
  data.get.mockResolvedValue(task());data.edition.mockResolvedValueOnce({id:3002,label:'Test',capacity:18,version:'v18'});box.querySelector('[data-task-act-reload]').click();await flush();
  expect(data.get).toHaveBeenCalledWith(41);expect(data.edition).toHaveBeenCalledTimes(3);expect(box.hidden).toBe(true);expect(row.querySelector('[name="contact"]').value).toBe('Réception');
  data.mutate.mockResolvedValue(task({version:4}));submit(form());await flush();
  expect(data.mutate.mock.calls[1][1]).toMatchObject({key:'key-2',payload:{edition_version:'v18',confirmed_capacity:22}});
});

test('an older capacity task adds an upcoming edition through the whole-task save',async()=>{
  mount();await flush();block().querySelector('[data-task-add-edition]').click();expect(form().dataset.taskAct).toBe('add');
  const picker=pickers.at(-1),result=await picker.settings.load('',1,new AbortController().signal);
  expect(data.lookup).toHaveBeenCalledWith('upcoming_edition','',1,expect.anything());expect(result.items.map(row=>[row.id,Boolean(row.disabled)])).toEqual([[3001,true],[3003,false]]);
  form().elements.requested.value='26';submit(form());expect(alertText()).toContain('Choisissez une édition.');
  picker.settings.onSelect({id:3003,label:'Test — Désert',capacity:20});
  expect(form().querySelector('[data-task-act-context]').textContent).toBe('Capacité actuelle : 20 places.');expect(form().elements.requested.min).toBe('21');
  data.mutate.mockResolvedValue(task({version:4,items:[ready,waiting,{...waiting,edition_id:3003,label:'Test — Désert',capacity_at_request:20,requested_capacity:26}]}));
  submit(form());await flush();
  expect(data.mutate.mock.calls[0][1]).toMatchObject({operation:'save',block:'capacity',payload:{title:'Test — Places',reviewer_id:0,assignee_ids:[8,9],
    items:[{edition_id:3001,requested_capacity:28},{edition_id:3002,requested_capacity:22},{edition_id:3003,requested_capacity:26}]}});
  expect(notify).toHaveBeenCalledWith('Édition ajoutée');expect(card(3003)).not.toBeNull();expect(form()).toBeNull();
});

test('a status change waits for an open capacity form, and the heartbeat leaves it alone',async()=>{
  mount();await flush();card(3002).querySelector('[data-task-item-confirm]').click();await flush();
  const status=host.querySelector('[data-task-transition]');status.elements.reason.value='Attente';submit(status);await flush();
  expect(data.mutate).not.toHaveBeenCalled();expect(host.querySelector('[data-task-feedback]').textContent).toBe('Enregistrez ou annulez les modifications avant de changer le statut.');
  await controller.heartbeat();expect(data.get).not.toHaveBeenCalled();
  const opened=pickers.at(-1);expect(controller.destroy()).toBe(true);controller=null;expect(opened.destroy).toHaveBeenCalled();
});
