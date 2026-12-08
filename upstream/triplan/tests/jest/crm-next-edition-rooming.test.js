/** Edition « Rooming » section (#642): the confirmed travellers shared out between rooms, saved through the edition lease. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const clone=value=>JSON.parse(JSON.stringify(value));
const people=[{id:11,first_name:'Salma',last_name:'<b>Test</b>',age:'29',sex:'F'},{id:12,first_name:'Karim',last_name:'Test',age:34,sex:'M'},{id:13,first_name:'',last_name:'',age:'',sex:''},{id:14,first_name:'Nadia',last_name:'Test',age:41,sex:'F'}];
const ROOMS=[{id:'room_b',title:'Chambre <2>',capacity:2,color:'#dcfce7',position:1,lead_ids:[12,14]},{id:'room_a',title:'Chambre 1',capacity:3,color:'#dbeafe',position:0,lead_ids:[11]}];
const payload=(rooms=ROOMS)=>({rooming:{rooms:clone(rooms),confirmed_lead_ids:[11,12,13,14],assigned_lead_ids:[],unassigned_lead_ids:[]},leads:people});
const KEY='crmEditionRoomingExpanded:91';
const record=(extra={})=>({id:91,privateTrip:false,trashed:false,canEdit:true,readOnly:false,revisions:{91:4},...extra});
let host,data,controller,options,current,session;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section><button type="button" data-outside>Ailleurs</button>';host=document.querySelector('[data-host]');
  localStorage.clear();localStorage.setItem(KEY,'["room_b","gone"]');
  window.TriplanNextConfig={canManageRecords:true};
  current=payload();session={readOnly:false,dirty:()=>false};
  data={rooming:jest.fn(async()=>clone(current)),saveRooming:jest.fn(async(id,rooms)=>{current=payload(rooms);return clone({message:'Rooming sauvegarde',...current});})};
  options={data,guardedAction:jest.fn(callback=>callback({91:'claim'})),getSession:()=>session,onChange:jest.fn(),openLead:jest.fn()};
  window.PrototypeRecords={openMenu:jest.fn()};
  window.CrmConfirm={open:jest.fn(async()=>true)};
  window.eval(read('edition-rooming.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;delete window.PrototypeRecords;delete window.CrmConfirm;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionRooming.mount(host,value,options);await settle();return controller;};
const show=async()=>{host.querySelector('[data-erm-action="show"]').click();await settle();};
const $=selector=>host.querySelector(selector);
const feedback=()=>$('[data-erm-feedback]');
const type=(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
const key=(node,name)=>{const event=new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true});node.dispatchEvent(event);return event;};
const drag=(node,type,extra={})=>{const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,extra);node.dispatchEvent(event);return event;};
const menu=async(lead,choice)=>{const button=$('[data-erm-lead="'+lead+'"] [data-erm-action="move"]');button.focus();button.click();const call=window.PrototypeRecords.openMenu.mock.calls.at(-1);if(choice!==undefined){call[2](choice);await settle();}return call;};
const sent=(call=-1)=>data.saveRooming.mock.calls.at(call)[1];
const placed=()=>Object.fromEntries([...host.querySelectorAll('[data-erm-zone]')].map(zone=>[zone.dataset.ermZone||'pool',[...zone.querySelectorAll('[data-erm-lead]')].map(node=>Number(node.dataset.ermLead))]));

test('the board loads only on demand, then shows the travellers without a room and each room in its saved order',async()=>{
  await mount();
  expect($('h3').textContent).toBe('Rooming');expect(host.getAttribute('aria-labelledby')).toBe('edition-rooming-91');
  expect(data.rooming).not.toHaveBeenCalled();
  expect($('[data-erm-body]').textContent).toContain('Répartissez les voyageurs confirmés dans les chambres.');
  await show();
  expect(data.rooming).toHaveBeenCalledWith(91);
  // The « Afficher » button is gone: focus moves to the first control instead of the page.
  expect(document.activeElement).toBe($('[data-erm-create] [name="capacity"]'));
  expect([...host.querySelectorAll('.edition-rooming-facts span')].map(node=>node.textContent)).toEqual(['4 confirmés','2 chambres','1 sans chambre']);
  expect(placed()).toEqual({pool:[13],room_a:[11],room_b:[12,14]});
  expect([...host.querySelectorAll('[data-erm-title]')].map(input=>input.value)).toEqual(['Chambre 1','Chambre <2>']);
  const [first,second]=host.querySelectorAll('[data-erm-room]');
  expect(first.querySelector('.edition-rooming-occupancy').textContent).toBe('1/3 places occupées');
  expect(second.classList.contains('is-full')).toBe(true);expect(second.getAttribute('style')).toBe('--room-color:#dcfce7');
  // Collapsed rooms come from the classic view's storage; a room that no longer exists is forgotten.
  expect(first.classList.contains('is-collapsed')).toBe(true);expect(first.querySelector('.edition-rooming-room-body').hidden).toBe(true);
  expect(first.querySelector('[data-erm-action="toggle"]').getAttribute('aria-expanded')).toBe('false');
  expect(second.querySelector('.edition-rooming-room-body').hidden).toBe(false);
  expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['room_b']);
  // Cards: escaped name, age and sex (spoken in full), the sex colour; a traveller without a name keeps its number.
  const salma=$('[data-erm-lead="11"]');
  expect(salma.querySelector('strong').textContent).toBe('Salma <b>Test</b>');expect(salma.querySelector('small').textContent).toBe('29 ans · Ffemme');
  expect(salma.querySelector('small [aria-hidden="true"]').textContent).toBe('F');
  expect(salma.getAttribute('style')).toBe('--lead-accent:#ec4899');expect($('[data-erm-lead="12"]').getAttribute('style')).toBe('--lead-accent:#3b82f6');
  expect($('[data-erm-lead="13"]').getAttribute('style')).toBe('--lead-accent:#94a3b8');
  expect($('[data-erm-lead="13"] strong').textContent).toBe('Voyageur #13');expect($('[data-erm-lead="13"] small')).toBeNull();
  expect($('[data-erm-lead="13"] [data-erm-action="move"]').getAttribute('aria-label')).toBe('Déplacer Voyageur #13');
  $('[data-erm-lead="11"] [data-erm-action="open"]').click();expect(options.openLead).toHaveBeenCalledWith(11);
  expect(data.saveRooming).not.toHaveBeenCalled();
});

test('« Déplacer » lists the rooms, shows the move at once and saves the whole list through the edition lease',async()=>{
  await mount();await show();
  const [trigger,items,choose,settings]=await menu(13);
  expect(trigger).toBe($('[data-erm-lead="13"] [data-erm-action="move"]'));
  expect(items.map(item=>[item.action,item.label,!!item.disabled,!!item.current])).toEqual([['pool','Sans chambre',true,true],['room:room_a','Chambre 1 · 1/3',false,false],['room:room_b','Chambre <2> · 2/2 · complète',true,false]]);
  expect(settings).toEqual({label:'Déplacer Voyageur #13',heading:'Déplacer vers'});
  let release;data.saveRooming.mockImplementationOnce((id,rooms)=>new Promise(resolve=>{release=()=>{current=payload(rooms);resolve(clone(current));};}));
  choose('room:room_a');await settle();
  expect(options.guardedAction).toHaveBeenCalledTimes(1);
  expect(data.saveRooming).toHaveBeenCalledWith(91,[{id:'room_a',title:'Chambre 1',capacity:3,color:'#dbeafe',position:0,lead_ids:[11,13]},{id:'room_b',title:'Chambre <2>',capacity:2,color:'#dcfce7',position:1,lead_ids:[12,14]}],{claims:{91:'claim'}});
  // Shown before the answer, in an opened room, with focus kept on the traveller's « Déplacer ».
  expect(placed()).toEqual({pool:[],room_a:[11,13],room_b:[12,14]});
  expect($('[data-erm-room="room_a"] .edition-rooming-room-body').hidden).toBe(false);expect(JSON.parse(localStorage.getItem(KEY))).toEqual(['room_b','room_a']);
  expect(document.activeElement).toBe($('[data-erm-lead="13"] [data-erm-action="move"]'));
  expect(controller.busy()).toBe(true);expect(host.getAttribute('aria-busy')).toBe('true');expect(feedback().textContent).toBe('Enregistrement…');
  release();await settle();
  expect(controller.busy()).toBe(false);expect(host.hasAttribute('aria-busy')).toBe(false);
  expect(feedback().textContent).toBe('Rooming enregistré.');expect(feedback().dataset.tone).toBe('success');
  expect($('.edition-rooming-pool').textContent).toContain('Tous les voyageurs confirmés ont une chambre.');
  expect(document.activeElement).toBe($('[data-erm-lead="13"] [data-erm-action="move"]'));
  expect(options.onChange).toHaveBeenCalled();
  // Back to « Sans chambre ».
  await menu(13,'pool');
  expect(sent()[0].lead_ids).toEqual([11]);expect(placed().pool).toEqual([13]);
});

test('drag and drop moves a traveller into a room or back, refuses a full room and reorders the rooms',async()=>{
  await mount();await show();
  const card=$('[data-erm-lead="13"]');expect(card.getAttribute('draggable')).toBe('true');
  drag(card,'dragstart');expect(card.classList.contains('is-dragging')).toBe(true);
  const full=$('[data-erm-room="room_b"]');
  expect(drag(full.querySelector('[data-erm-lead="12"]'),'dragover').defaultPrevented).toBe(true);expect(full.classList.contains('is-over')).toBe(true);
  drag(full,'drop');
  expect(data.saveRooming).not.toHaveBeenCalled();
  expect(feedback().textContent).toBe('Chambre <2> est déjà complète.');expect(feedback().dataset.tone).toBe('error');
  expect(host.querySelector('.is-over,.is-dragging')).toBeNull();
  drag(card,'dragstart');drag($('[data-erm-room="room_a"]'),'drop');await settle();
  expect(sent()[0].lead_ids).toEqual([11,13]);
  drag($('[data-erm-lead="12"]'),'dragstart');drag($('.edition-rooming-pool'),'drop');await settle();
  expect(sent()[1].lead_ids).toEqual([14]);expect(placed().pool).toEqual([12]);
  // A room moves by its handle: onto the free grid it goes last; onto another room, before or after it.
  drag($('[data-erm-room="room_a"] [data-erm-handle]'),'dragstart');
  expect(drag($('[data-erm-room="room_a"]'),'dragover').defaultPrevented).toBe(false);
  expect(drag($('[data-erm-grid]'),'dragover').defaultPrevented).toBe(true);
  drag($('[data-erm-grid]'),'drop');await settle();
  expect(sent().map(room=>[room.id,room.position])).toEqual([['room_b',0],['room_a',1]]);
  drag($('[data-erm-room="room_a"] [data-erm-handle]'),'dragstart');drag($('[data-erm-room="room_b"]'),'drop',{clientX:-10,clientY:0});await settle();
  expect(sent().map(room=>room.id)).toEqual(['room_a','room_b']);
  expect(data.saveRooming).toHaveBeenCalledTimes(4);
});

test('changes made during a save leave together with the next save',async()=>{
  await mount();await show();
  const releases=[];data.saveRooming.mockImplementation((id,rooms)=>new Promise(resolve=>releases.push(()=>{current=payload(rooms);resolve(clone(current));})));
  await menu(13,'room:room_a');
  key($('[data-erm-room="room_b"] [data-erm-handle]'),'ArrowUp');
  const title=$('[data-erm-room="room_a"] [data-erm-title]');title.value='Suite';key(title,'Enter');
  expect(data.saveRooming).toHaveBeenCalledTimes(1);expect(controller.busy()).toBe(true);
  releases[0]();await settle();
  expect(data.saveRooming).toHaveBeenCalledTimes(2);
  expect(sent().map(room=>[room.id,room.title,room.position,room.lead_ids])).toEqual([['room_b','Chambre <2>',0,[12,14]],['room_a','Suite',1,[11,13]]]);
  expect(feedback().textContent).toBe('Enregistrement…');
  releases[1]();await settle();
  expect(data.saveRooming).toHaveBeenCalledTimes(2);expect(controller.busy()).toBe(false);
  expect(feedback().textContent).toBe('Nom de la chambre enregistré.');
  expect([...host.querySelectorAll('[data-erm-title]')].map(input=>input.value)).toEqual(['Chambre <2>','Suite']);
});

test('a refused save reads the saved rooming again instead of sending it twice',async()=>{
  await mount();await show();
  data.saveRooming.mockRejectedValueOnce(Object.assign(Error('La fiche a changé.'),{status:409}));
  await menu(13,'room:room_a');
  expect(data.saveRooming).toHaveBeenCalledTimes(1);expect(data.rooming).toHaveBeenCalledTimes(2);
  expect(feedback().textContent).toBe('La fiche a changé. Le rooming affiché est celui enregistré.');expect(feedback().dataset.tone).toBe('error');
  expect(placed().pool).toEqual([13]);expect(controller.busy()).toBe(false);
  // A save whose answer is incomplete is not trusted either.
  data.saveRooming.mockResolvedValueOnce({message:'ok'});
  await menu(13,'room:room_a');
  expect(data.rooming).toHaveBeenCalledTimes(3);expect(feedback().textContent).toBe('Réponse du rooming incomplète. Le rooming affiché est celui enregistré.');
});

test('unsaved record changes or a lease held elsewhere keep the board from saving',async()=>{
  session.dirty=()=>true;
  await mount();await show();
  await menu(13,'room:room_a');
  expect(options.guardedAction).not.toHaveBeenCalled();expect(placed().pool).toEqual([13]);
  expect(feedback().textContent).toBe('Enregistrez ou annulez vos modifications de la fiche avant de modifier le rooming.');
  controller.destroy();controller=null;
  session={readOnly:true,dirty:()=>false};
  host.remove();document.body.insertAdjacentHTML('afterbegin','<section class="card" data-host></section>');host=document.querySelector('[data-host]');
  await mount();await show();
  expect($('[data-erm-create]')).toBeNull();expect($('.edition-rooming-toolbar').textContent).toContain('Prenez la main sur la fiche pour modifier le rooming.');
  expect(host.querySelectorAll('[data-erm-title],[data-erm-capacity],[data-erm-handle],[data-erm-action="move"],[data-erm-action="delete"],[draggable]')).toHaveLength(0);
  expect([...host.querySelectorAll('strong.edition-rooming-title')].map(node=>node.textContent)).toEqual(['Chambre 1','Chambre <2>']);
  $('[data-erm-room="room_a"] [data-erm-action="toggle"]').click();
  expect($('[data-erm-room="room_a"]').textContent).toContain('Salma');
  drag($('[data-erm-lead="13"]'),'dragstart');drag($('[data-erm-room="room_a"]'),'drop');await settle();
  expect(data.saveRooming).not.toHaveBeenCalled();
});

test('rooms are added, renamed, resized and deleted as on the classic view',async()=>{
  await mount();await show();
  const form=$('[data-erm-create]'),capacity=form.querySelector('[name="capacity"]');
  expect(capacity.value).toBe('2');
  type(capacity,'0');form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(data.saveRooming).not.toHaveBeenCalled();expect(feedback().textContent).toBe('Indiquez de 1 à 50 places.');expect(document.activeElement).toBe(capacity);
  type(capacity,'4');form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  const added=sent()[0];
  expect(added).toEqual({id:expect.stringMatching(/^room_\d+_[0-9a-f]+$/),title:'Chambre 3',capacity:4,color:'#fef3c7',position:0,lead_ids:[]});
  expect(sent().map(room=>[room.id,room.position])).toEqual([[added.id,0],['room_a',1],['room_b',2]]);
  expect(document.activeElement).toBe($('[data-erm-room="'+added.id+'"] [data-erm-title]'));
  // The save's redraw keeps the new name selected, ready to be replaced.
  expect([document.activeElement.selectionStart,document.activeElement.selectionEnd]).toEqual([0,'Chambre 3'.length]);
  expect($('[data-erm-room="'+added.id+'"] .edition-rooming-room-body').hidden).toBe(false);
  expect(feedback().textContent).toBe('Chambre ajoutée.');
  // Rename: Enter saves; Escape and an empty name put the saved name back.
  const title=$('[data-erm-room="room_a"] [data-erm-title]');
  title.value='Suite';expect(controller.hasDraft()).toBe(true);key(title,'Enter');await settle();
  expect(sent().find(room=>room.id==='room_a').title).toBe('Suite');expect(controller.hasDraft()).toBe(false);
  const again=$('[data-erm-room="room_a"] [data-erm-title]');
  again.value='Autre';expect(key(again,'Escape').defaultPrevented).toBe(true);expect(again.value).toBe('Suite');
  again.value='   ';again.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));expect(again.value).toBe('Suite');
  expect(data.saveRooming).toHaveBeenCalledTimes(2);
  // Places: never fewer than the travellers in the room, at most 50.
  const places=$('[data-erm-room="room_b"] [data-erm-capacity]');
  expect(places.getAttribute('min')).toBe('2');
  places.value='1';places.dispatchEvent(new Event('change',{bubbles:true}));
  expect(places.value).toBe('2');expect(feedback().textContent).toBe('Gardez au moins 2 places : Chambre <2> compte 2 voyageurs.');
  places.value='80';places.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(places.value).toBe('50');expect(sent().find(room=>room.id==='room_b').capacity).toBe(50);expect(feedback().textContent).toBe('Places enregistrées.');
  // Deleting a room with travellers asks first; they go back to « Sans chambre ».
  window.CrmConfirm.open.mockResolvedValueOnce(false);
  $('[data-erm-room="room_b"] [data-erm-action="delete"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith({title:'Supprimer « Chambre <2> » ?',message:'2 voyageurs repasseront dans « Sans chambre ».',confirmLabel:'Supprimer',danger:true});
  expect(data.saveRooming).toHaveBeenCalledTimes(3);
  $('[data-erm-room="room_b"] [data-erm-action="delete"]').click();await settle();
  expect(sent().map(room=>room.id)).toEqual([added.id,'room_a']);expect(placed().pool).toEqual([12,13,14]);
  expect(feedback().textContent).toBe('Chambre supprimée.');expect(document.activeElement).toBe($('[data-erm-room="room_a"] [data-erm-action="toggle"]'));
  // An empty room goes without a question.
  $('[data-erm-room="'+added.id+'"] [data-erm-action="delete"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledTimes(2);expect(sent().map(room=>room.id)).toEqual(['room_a']);
});

test('the keyboard reorders a room with its handle and the rooms open and close',async()=>{
  await mount();await show();
  const handle=$('[data-erm-room="room_a"] [data-erm-handle]');
  expect(handle.getAttribute('aria-label')).toBe('Déplacer Chambre 1 avec les flèches');
  handle.focus();key(handle,'ArrowUp');await settle();
  expect(data.saveRooming).not.toHaveBeenCalled();
  key(handle,'ArrowDown');await settle();
  expect(sent().map(room=>room.id)).toEqual(['room_b','room_a']);
  expect(document.activeElement).toBe($('[data-erm-room="room_a"] [data-erm-handle]'));
  expect(feedback().textContent).toBe('Ordre des chambres enregistré.');
  const toggle=$('[data-erm-room="room_a"] [data-erm-action="toggle"]');toggle.focus();toggle.click();
  expect($('[data-erm-room="room_a"] [data-erm-action="toggle"]').getAttribute('aria-expanded')).toBe('true');
  expect($('[data-erm-room="room_a"] [data-erm-action="toggle"]').getAttribute('aria-label')).toBe('Réduire Chambre 1');
  expect(document.activeElement).toBe($('[data-erm-room="room_a"] [data-erm-action="toggle"]'));
  expect($('[data-erm-action="toggle-all"]').textContent).toBe('Tout fermer');
  $('[data-erm-action="toggle-all"]').click();
  expect([...host.querySelectorAll('.edition-rooming-room-body')].every(node=>node.hidden)).toBe(true);
  expect(JSON.parse(localStorage.getItem(KEY))).toEqual([]);expect($('[data-erm-action="toggle-all"]').textContent).toBe('Tout ouvrir');
  expect(data.saveRooming).toHaveBeenCalledTimes(1);
});

test('the board follows the edition: hidden where rooming does not apply, read again when another tab saved it',async()=>{
  await mount();
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(data.rooming).not.toHaveBeenCalled();
  await show();
  controller.sync(record({revisions:{91:5}}));await settle();expect(data.rooming).toHaveBeenCalledTimes(1);
  current=payload([{...ROOMS[1],lead_ids:[11,13]},ROOMS[0]]);
  controller.sync(record({revisions:{91:6}}));await settle();
  expect(data.rooming).toHaveBeenCalledTimes(2);expect(placed().room_a).toEqual([11,13]);
  // A name being typed is never replaced by a read.
  const title=$('[data-erm-room="room_a"] [data-erm-title]');title.focus();title.value='Suite';
  controller.sync(record({revisions:{91:7}}));await settle();
  expect(data.rooming).toHaveBeenCalledTimes(2);expect($('[data-erm-room="room_a"] [data-erm-title]').value).toBe('Suite');
  controller.sync(record({privateTrip:true}));expect(host.hidden).toBe(true);
  controller.sync(record({canEdit:false}));expect(host.hidden).toBe(true);
  window.TriplanNextConfig.canManageRecords=false;controller.sync(record());expect(host.hidden).toBe(true);
  window.TriplanNextConfig.canManageRecords=true;controller.sync(record());expect(host.hidden).toBe(false);
});

test('rooms without a saved order show the most free places first, as on the classic view',()=>{
  const {rooms}=window.TriplanNextEditionRooming.normalize({rooms:[{id:'b',title:'Chambre 10',capacity:2,lead_ids:[1,1,2]},{id:'a',title:'Chambre 9',capacity:2,lead_ids:[]},{id:'c',title:'Chambre 2',capacity:'2',position:0,color:'red',lead_ids:['3']}],confirmed_lead_ids:[1,2,3]});
  expect(rooms.map(room=>[room.id,room.position,room.lead_ids])).toEqual([['a',0,[]],['c',1,[3]],['b',2,[1,2]]]);
  expect(rooms.find(room=>room.id==='c').color).toBe('#fef3c7');
});
