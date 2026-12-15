/** Edition « Placement » board (#1166): who sleeps where in the rooms chosen in each hébergement's plan. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const person=(key,extra={})=>{const id=Number(key.split(':')[1]);return {key,kind:key.startsWith('lead:')?'lead':'user',id,firstName:'P'+id,lastName:'',age:key.startsWith('lead:')?'30':'',sex:'',single:false,booking:key.startsWith('lead:')?id:0,...extra};};
// Salma and Karim booked together; Yassine asked for a single; Idriss is the team.
const people=[person('lead:301',{firstName:'Salma',lastName:'Benali',sex:'F',age:'34'}),person('lead:302',{firstName:'Karim',lastName:'Benali',sex:'M',age:'36',booking:301}),
  person('lead:303',{firstName:'Yassine',lastName:'<b>Alami</b>',sex:'M',age:'28',single:true}),person('user:11',{firstName:'Idriss',role:'Accompagnateur'})];
const room=(id,title,places,extra={})=>({id,title,path:'',places,color:'#dbeafe',people:[],hidden:0,...extra});
const riad=(extra={})=>({id:8102,name:'Riad Agafay',version:'v-riad',team:['user:11'],
  rooms:[room(502,'Chambre 101',2,{path:'Bâtiment A › Étage 1'}),room(503,'Chambre 102',1,{path:'Bâtiment A › Étage 1'}),room(504,'Suite',4)],...extra});
const camp=(extra={})=>({id:8103,name:'Camp',version:'v-camp',team:[],rooms:[room(701,'Tente 1',3)],...extra});
const context=(providers=[riad(),camp()],extra={})=>({travellers:['lead:301','lead:302','lead:303'],people,providers,free:[{id:8104,name:'Hôtel Atlas'}],...extra});
const record=(extra={})=>({id:91,trashed:false,canEdit:true,readOnly:false,revisions:{91:4},...extra});
let host,data,controller,options;
const $=selector=>host.querySelector(selector);
const names=selector=>[...host.querySelectorAll(selector+' [data-epl-person]')].map(row=>row.dataset.eplPerson);
const drag=(node,type)=>{const event=new Event(type,{bubbles:true,cancelable:true});node.dispatchEvent(event);return event;};
const menu=async(selector,choice)=>{const button=$(selector);button.focus();button.click();const call=window.PrototypeRecords.openMenu.mock.calls.at(-1);if(choice!==undefined){call[2](choice);await settle();}return call;};
/** The saved context: the rooms sent become the read, with a new version. */
const saved=(provider,rooms,version='v-riad-2')=>context([riad({version,rooms:riad().rooms.map(item=>({...item,people:rooms.find(row=>row.room===item.id)?.people||[]}))}),camp()]);

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={canManageRecords:true};
  window.PrototypeRecords={openMenu:jest.fn()};
  data={placement:jest.fn(async()=>context()),savePlacement:jest.fn(async(id,provider,rooms)=>({context:saved(provider,rooms)}))};
  options={data,guardedAction:jest.fn(callback=>callback({91:'claim'})),onChange:jest.fn(),openLead:jest.fn()};
  window.eval(read('edition-placement.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;delete window.PrototypeRecords;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionPlacement.mount(host,value,options);await settle();return controller;};

test('hidden while no room is chosen; then each hébergement shows its people to place and its rooms by building',async()=>{
  data.placement.mockResolvedValueOnce(context([]));
  await mount();
  expect(host.hidden).toBe(true);
  controller.destroy();data.placement.mockResolvedValue(context());
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  await mount();
  expect(data.placement).toHaveBeenCalledWith(91);expect(host.hidden).toBe(false);
  expect($('h3').textContent).toBe('Placement');
  expect([...host.querySelectorAll('[data-epl-provider]')].map(button=>button.textContent+':'+button.getAttribute('aria-pressed'))).toEqual(['Riad Agafay:true','Camp:false']);
  expect($('.edition-placement-facts').textContent).toBe('4 à placer0 placé0 sur 3 chambres complètes');
  expect(host.textContent).toContain('Chambres libres dans « Rooming » : Hôtel Atlas.');
  // Salma and Karim under their booking's header, Yassine alone, Idriss under « Équipe ».
  expect($('[data-epl-booking="301"] .edition-placement-booking-head').textContent).toBe('Réservation de Salma Benali 2');
  expect(names('.edition-placement-pool')).toEqual(['lead:301','lead:302','lead:303','user:11']);
  expect($('[data-epl-person="lead:303"]').textContent).toBe('Yassine <b>Alami</b>28 ans · Mhomme · Single');
  expect($('[data-epl-person="user:11"] small').textContent).toBe('Accompagnateur');
  expect([...host.querySelectorAll('.edition-placement-group')].map(group=>group.querySelector('h5')?.textContent||'—')).toEqual(['Bâtiment A › Étage 1','—']);
  expect($('[data-epl-room="502"] .edition-placement-occupancy').textContent).toBe('0/2 places occupées');
  $('[data-epl-person="lead:301"] [data-epl-action="open"]').click();
  expect(options.openLead).toHaveBeenCalledWith(301);
});

test('a booking moves together into a room through the lease; the placement saves against its version',async()=>{
  await mount();
  const [, items]=await menu('[data-epl-booking="301"] [data-epl-action="move-booking"]');
  expect(items.map(item=>item.label+(item.disabled?' (x)':''))).toEqual(['À placer (x)','Étage 1 › Chambre 101 · 0/2','Étage 1 › Chambre 102 · 0/1 · complète (x)','Suite · 0/4']);
  window.PrototypeRecords.openMenu.mock.calls.at(-1)[2]('room:502');await settle();
  expect(data.savePlacement).toHaveBeenCalledWith(91,8102,[{room:502,people:['lead:301','lead:302']}],{version:'v-riad',claims:{91:'claim'}});
  expect(names('[data-epl-room="502"]')).toEqual(['lead:301','lead:302']);
  expect($('[data-epl-room="502"]').classList.contains('is-full')).toBe(true);
  // A couple is not a mixed room.
  expect($('[data-epl-room="502"] .edition-placement-warnings')).toBeNull();
  expect($('[data-epl-feedback]').textContent).toBe('Placement enregistré : 2 personnes dans « Chambre 101 ».');
  expect(document.activeElement).toBe($('[data-epl-person="lead:301"] [data-epl-action="move"]'));
  expect($('.edition-placement-facts').textContent).toBe('2 à placer2 placés1 sur 3 chambres complètes');
});

test('drag and drop: a full room refuses, the pool takes a person back, warnings show without blocking',async()=>{
  data.placement.mockResolvedValue(context([riad({rooms:[room(502,'Chambre 101',2,{people:['lead:301','lead:302']}),room(504,'Suite',4)]}),camp()]));
  await mount();
  const yassine=$('[data-epl-person="lead:303"]');
  drag(yassine,'dragstart');expect(yassine.classList.contains('is-dragging')).toBe(true);
  const refused=drag($('[data-epl-room="502"]'),'dragover');
  expect(refused.defaultPrevented).toBe(false);expect($('[data-epl-room="502"]').classList.contains('is-refused')).toBe(true);
  expect($('[data-epl-feedback]').textContent).toBe('« Chambre 101 » est complète.');
  const accepted=drag($('[data-epl-room="504"]'),'dragover');
  expect(accepted.defaultPrevented).toBe(true);
  drag($('[data-epl-room="504"]'),'drop');await settle();
  expect(data.savePlacement).toHaveBeenLastCalledWith(91,8102,[{room:502,people:['lead:301','lead:302']},{room:504,people:['lead:303']}],expect.anything());
  // Karim joins Yassine: a single shared; then Salma: men and women of different bookings.
  drag($('[data-epl-person="lead:302"]'),'dragstart');drag($('[data-epl-room="504"]'),'drop');await settle();
  expect([...host.querySelectorAll('[data-epl-room="504"] .edition-placement-warnings span')].map(chip=>chip.textContent)).toEqual(['Single partagée']);
  drag($('[data-epl-person="lead:301"]'),'dragstart');drag($('[data-epl-room="504"]'),'drop');await settle();
  expect([...host.querySelectorAll('[data-epl-room="504"] .edition-placement-warnings span')].map(chip=>chip.textContent)).toEqual(['Single partagée','Chambre mixte']);
  expect($('[data-epl-feedback]').textContent).toBe('Placement enregistré : Salma Benali dans « Suite ». Attention : single partagée, chambre mixte.');
  drag($('[data-epl-person="lead:303"]'),'dragstart');drag($('.edition-placement-pool'),'drop');await settle();
  expect(names('.edition-placement-pool')).toEqual(['lead:303','user:11']);
  expect(data.savePlacement).toHaveBeenCalledTimes(4);
});

test('moves made during a save leave with the next one, on the version the first returned',async()=>{
  let release;
  data.savePlacement.mockImplementationOnce((id,provider,rooms)=>new Promise(resolve=>{release=()=>resolve({context:saved(provider,rooms,'v-riad-2')});}));
  await mount();
  await menu('[data-epl-person="lead:303"] [data-epl-action="move"]','room:503');
  expect(controller.busy()).toBe(true);
  await menu('[data-epl-person="user:11"] [data-epl-action="move"]','room:504');
  expect(data.savePlacement).toHaveBeenCalledTimes(1);
  release();await settle();await settle();
  expect(data.savePlacement).toHaveBeenCalledTimes(2);
  expect(data.savePlacement.mock.calls[1].slice(1,3)).toEqual([8102,[{room:503,people:['lead:303']},{room:504,people:['user:11']}]]);
  expect(data.savePlacement.mock.calls[1][3].version).toBe('v-riad-2');
  expect(names('[data-epl-room="504"]')).toEqual(['user:11']);expect(controller.busy()).toBe(false);
});

test('a read still in flight when a move starts never overwrites that move',async()=>{
  await mount();
  let answer,release;
  data.placement.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
  data.savePlacement.mockImplementationOnce((id,provider,rooms)=>new Promise(resolve=>{release=()=>resolve({context:saved(provider,rooms)});}));
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(data.placement).toHaveBeenCalledTimes(2);
  await menu('[data-epl-person="lead:303"] [data-epl-action="move"]','room:503');
  answer(context());await settle();
  expect(names('[data-epl-room="503"]')).toEqual(['lead:303']);
  release();await settle();
  expect(names('[data-epl-room="503"]')).toEqual(['lead:303']);expect(controller.busy()).toBe(false);
});

test('a refused save reads the placement again and says so',async()=>{
  data.savePlacement.mockRejectedValueOnce(Object.assign(Error('« Chambre 102 » est complète (1 place).'),{status:409}));
  await mount();
  data.placement.mockResolvedValueOnce(context([riad({version:'v-riad-9',rooms:riad().rooms.map(item=>item.id===503?{...item,people:['user:11']}:item)}),camp()]));
  await menu('[data-epl-person="lead:303"] [data-epl-action="move"]','room:503');await settle();
  expect(data.placement).toHaveBeenCalledTimes(2);
  expect(names('[data-epl-room="503"]')).toEqual(['user:11']);
  expect($('[data-epl-feedback]').textContent).toBe('« Chambre 102 » est complète (1 place). Le placement affiché est celui enregistré.');
});

test('another hébergement has its own board; a hidden team still counts in its rooms',async()=>{
  data.placement.mockResolvedValue(context([riad({team:null,rooms:[room(504,'Suite',2,{people:['lead:303'],hidden:1})]}),camp()]));
  await mount();
  expect($('.edition-placement-facts').textContent).toContain('Équipe non publiée');
  expect(names('.edition-placement-pool')).toEqual(['lead:301','lead:302']);
  expect($('[data-epl-room="504"] .edition-placement-occupancy').textContent).toBe('2/2 places occupées');
  expect($('[data-epl-room="504"] .edition-placement-hidden').textContent).toBe('1 membre d’équipe');
  // The single is shared with the hidden member.
  expect($('[data-epl-room="504"] .edition-placement-warnings').textContent).toBe('Single partagée');
  $('[data-epl-provider="8103"]').click();
  expect(document.activeElement).toBe($('[data-epl-provider="8103"]'));
  expect($('.edition-placement-hotel')).toBeNull();expect([...host.querySelectorAll('[data-epl-room]')].map(row=>row.dataset.eplRoom)).toEqual(['701']);
  expect(names('.edition-placement-pool')).toEqual(['lead:301','lead:302','lead:303']);
  await menu('[data-epl-person="lead:303"] [data-epl-action="move"]','room:701');
  expect(data.savePlacement).toHaveBeenCalledWith(91,8103,[{room:701,people:['lead:303']}],{version:'v-camp',claims:{91:'claim'}});
});

test('without the edition lease the board reads only; a lost lease stops moves',async()=>{
  await mount(record({readOnly:true}));
  expect($('[data-epl-action="move"]')).toBeNull();expect($('[draggable]')).toBeNull();
  expect(host.textContent).toContain('Prenez la main sur la fiche pour placer les voyageurs.');
  expect($('[data-epl-room="502"] .edition-placement-empty').textContent).toBe('Libre');
  controller.sync(record());await settle();
  expect($('[data-epl-action="move"]')).not.toBeNull();
  controller.sync(record({readOnly:true}));
  drag($('[data-epl-person="lead:303"]'),'dragstart');
  expect($('.is-dragging')).toBeNull();
});

test('warnings: a single alone is fine; a couple is not a mixed room',()=>{
  const {warnings}=window.TriplanNextEditionPlacement,map=new Map(people.map(row=>[row.key,row]));
  expect(warnings(['lead:303'],map)).toEqual([]);
  expect(warnings(['lead:303'],map,1).map(item=>item.kind)).toEqual(['single']);
  expect(warnings(['lead:301','lead:302'],map)).toEqual([]);
  expect(warnings(['lead:301','lead:303'],map).map(item=>item.kind)).toEqual(['single','mixed']);
});
