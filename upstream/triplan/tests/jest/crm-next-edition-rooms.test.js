/** Edition « Chambres » block (#1165): the rooms chosen in each linked hébergement's plan and the people to house. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const node=(id,parent,kind,title,places=0)=>({id,parent,kind,title,places});
// Riad: a top-level room, then Bâtiment A › Étage 1 with two rooms and a room of its own; Atlas has no plan.
const riad=(extra={})=>({id:8102,name:'Riad <b>Agafay</b>',version:'v-riad',team:2,removed:[],selected:[],
  nodes:[node(510,0,'room','Suite',4),node(500,0,'group','Bâtiment A'),node(501,500,'group','Étage 1'),node(502,501,'room','101',2),node(503,501,'room','102',3),node(504,500,'room','Annexe',2)],...extra});
const atlas=(extra={})=>({id:8201,name:'Atlas',version:'v-atlas',team:2,removed:[],selected:[],nodes:[],...extra});
const context=(providers=[riad(),atlas()])=>({travellers:5,providers});
const record=(extra={})=>({id:91,trashed:false,canEdit:true,readOnly:false,revisions:{91:4},...extra});
let host,data,controller,options;
const $=selector=>host.querySelector(selector);
const check=id=>$('[data-erc-check="'+id+'"]');
const states=()=>[...host.querySelectorAll('[data-erc-check]')].map(input=>input.dataset.ercCheck+':'+(input.checked?'x':input.indeterminate?'-':'o')).join(' ');
const toggle=async id=>{check(id).click();await settle();};

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={canEditEditions:true};
  data={
    rooms:jest.fn(async()=>context()),
    saveRooms:jest.fn(async(id,provider,rooms)=>({context:context([riad({selected:rooms,version:'v-riad-2'}),atlas()])})),
  };
  options={data,guardedAction:jest.fn(callback=>callback({91:'claim'})),onChange:jest.fn()};
  window.eval(read('edition-rooms.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionRooms.mount(host,value,options);await settle();return controller;};

test('each linked hébergement shows its chosen rooms by group and the places against the people to house',async()=>{
  data.rooms.mockResolvedValue(context([riad({selected:[502,503,510],removed:[{id:520,title:'Chambre <i>retirée</i>'}]}),atlas()]));
  await mount();
  expect(data.rooms).toHaveBeenCalledWith(91);
  expect($('h3').textContent).toBe('Chambres');expect(host.getAttribute('aria-labelledby')).toBe('edition-rooms-91');
  const [first,second]=host.querySelectorAll('[data-erc-provider-card]');
  expect(first.querySelector('h4').textContent).toBe('Riad <b>Agafay</b>');
  expect(first.querySelector('.edition-rooms-facts').textContent).toBe('3 chambres · 9 places7 à loger (5 voyageurs · 2 membres d’équipe)2 places en plus');
  expect([...first.querySelectorAll('.edition-rooms-chosen > li')].map(row=>row.textContent)).toEqual(['Suite4 places','Bâtiment A › Étage 11012 places1023 places']);
  expect(first.querySelector('.edition-rooms-removed').textContent).toBe('Retirée du plan : Chambre <i>retirée</i>. Enregistrez le choix pour l’enlever.');
  expect(second.textContent).toContain('Pas de plan des chambres : le rooming garde des chambres libres.');
  expect(second.querySelector('[data-erc-action="edit"]')).toBeNull();
  expect(first.querySelector('[data-erc-action="edit"]').textContent).toBe('Choisir les chambres');
});

test('the counter says what is missing or just right; a hidden team counts the travellers only',async()=>{
  data.rooms.mockResolvedValue(context([riad({selected:[502],team:null}),riad({id:8103,selected:[502,503],team:0,nodes:riad().nodes})]));
  await mount();
  const [first,second]=host.querySelectorAll('.edition-rooms-facts');
  expect(first.textContent).toBe('1 chambre · 2 places5 à loger (5 voyageurs · équipe non publiée)Il manque 3 places');
  expect(first.querySelector('.edition-rooms-balance').dataset.tone).toBe('due');
  expect(second.textContent).toContain('Places justes');expect(second.querySelector('.edition-rooms-balance').dataset.tone).toBe('ok');
});

test('checking a group checks every room under it; the counter follows and the choice saves through the lease',async()=>{
  await mount();
  $('[data-erc-action="edit"]').click();await settle();
  expect(document.activeElement).toBe(check('all'));expect(controller.hasDraft()).toBe(false);
  // The plan's order: the top-level room, then the building with its floor and its own room.
  expect(states()).toBe('all:o 510:o 500:o 501:o 502:o 503:o 504:o');
  await toggle(500);
  expect(states()).toBe('all:- 510:o 500:x 501:x 502:x 503:x 504:x');
  await toggle(502);
  expect(states()).toBe('all:- 510:o 500:- 501:- 502:o 503:x 504:x');
  expect($('[data-erc-count="500"]').textContent).toBe('2/3');expect($('[data-erc-count="all"]').textContent).toBe('2/4');
  expect($('[data-erc-counter]').textContent).toContain('2 chambres · 5 places');expect($('[data-erc-counter]').textContent).toContain('Il manque 2 places');
  expect(controller.hasDraft()).toBe(true);
  await toggle('all');
  expect(states()).toBe('all:x 510:x 500:x 501:x 502:x 503:x 504:x');
  host.querySelector('[data-erc-form]').requestSubmit();await settle();
  expect(options.guardedAction).toHaveBeenCalledTimes(1);
  expect(data.saveRooms).toHaveBeenCalledWith(91,8102,[502,503,504,510],{version:'v-riad',claims:{91:'claim'}});
  expect($('[data-erc-form]')).toBeNull();expect(controller.hasDraft()).toBe(false);
  expect($('[data-erc-feedback]').textContent).toBe('4 chambres choisies pour Riad <b>Agafay</b>.');
  expect(document.activeElement).toBe($('[data-erc-action="edit"]'));
  expect($('.edition-rooms-facts').textContent).toContain('4 chambres · 11 places');
});

test('one hébergement at a time; Escape and « Annuler » drop the draft',async()=>{
  data.rooms.mockResolvedValue(context([riad(),riad({id:8103,name:'Camp',nodes:[node(700,0,'room','Tente',2)]})]));
  await mount();
  host.querySelector('[data-erc-provider="8102"]').click();await settle();
  expect(host.querySelector('[data-erc-provider="8103"]')).toBeNull();
  await toggle(510);
  $('[data-erc-action="cancel"]').click();await settle();
  expect($('[data-erc-form]')).toBeNull();expect(data.saveRooms).not.toHaveBeenCalled();
  host.querySelector('[data-erc-provider="8103"]').click();await settle();
  expect(states()).toBe('700:o');
  check(700).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await settle();
  expect($('[data-erc-form]')).toBeNull();
});

test('a choice changed meanwhile offers « Relire », which keeps the draft rooms still in the plan',async()=>{
  await mount();
  $('[data-erc-action="edit"]').click();await settle();
  await toggle(502);await toggle(504);
  data.saveRooms.mockRejectedValueOnce(Object.assign(Error('Les chambres de cet hébergement ont changé. Relisez-les avant d’enregistrer.'),{status:409}));
  host.querySelector('[data-erc-form]').requestSubmit();await settle();
  expect($('[data-erc-feedback]').textContent).toBe('Les chambres de cet hébergement ont changé. Relisez-les avant d’enregistrer.');
  expect(host.querySelector('[type="submit"]').disabled).toBe(true);expect(document.activeElement).toBe($('[data-erc-action="reload"]'));
  // Someone chose 510 meanwhile and room 504 left the plan.
  data.rooms.mockResolvedValue(context([riad({selected:[510],version:'v-riad-3',nodes:riad().nodes.filter(row=>row.id!==504)}),atlas()]));
  $('[data-erc-action="reload"]').click();await settle();
  expect(states()).toBe('all:- 510:o 500:- 501:- 502:x 503:o');
  expect($('[data-erc-feedback]').textContent).toBe('Chambres relues. Vérifiez le choix puis enregistrez.');
  host.querySelector('[data-erc-form]').requestSubmit();await settle();
  expect(data.saveRooms).toHaveBeenLastCalledWith(91,8102,[502],{version:'v-riad-3',claims:{91:'claim'}});
});

test('an unconfirmed save asks to re-read; a stale lease is taken back once before sending again',async()=>{
  await mount();
  $('[data-erc-action="edit"]').click();await settle();await toggle(510);
  data.saveRooms.mockRejectedValueOnce(Object.assign(Error('Réseau'),{saved:true,uncertain:true}));
  host.querySelector('[data-erc-form]').requestSubmit();await settle();
  expect($('[data-erc-feedback]').textContent).toBe('Le résultat n’est pas confirmé. Relisez les chambres avant de les modifier.');
  expect($('[data-erc-action="reload"]')).not.toBeNull();
  controller.destroy();
  let state='stale';options={...options,getSession:()=>({state}),refresh:jest.fn(async()=>{state='editing';})};
  data.saveRooms.mockClear();
  await mount();
  $('[data-erc-action="edit"]').click();await settle();await toggle(510);
  host.querySelector('[data-erc-form]').requestSubmit();await settle();
  expect(options.refresh).toHaveBeenCalledTimes(1);expect(data.saveRooms).toHaveBeenCalledTimes(1);
});

test('read-only records, trashed or private trips, other roles and load errors',async()=>{
  await mount(record({readOnly:true}));
  expect(host.hidden).toBe(false);expect($('[data-erc-action="edit"]')).toBeNull();
  controller.destroy();
  for(const value of [record({trashed:true}),record({privateTrip:true})]){
    data.rooms.mockClear();await mount(value);expect(host.hidden).toBe(true);expect(data.rooms).not.toHaveBeenCalled();controller.destroy();
  }
  window.TriplanNextConfig={canEditEditions:false};
  await mount();expect(host.hidden).toBe(true);controller.destroy();
  window.TriplanNextConfig={canEditEditions:true};
  data.rooms.mockRejectedValueOnce(Error('Accès refusé.'));
  await mount();
  expect($('[data-erc-body]').textContent).toBe('Accès refusé.Réessayer');
  $('[data-erc-action="retry"]').click();await settle();
  expect(host.querySelectorAll('[data-erc-provider-card]').length).toBe(2);
  controller.destroy();
  data.rooms.mockResolvedValueOnce(context([]));
  await mount();expect($('[data-erc-body]').textContent).toBe('Aucun hébergement lié à cette édition.');
});

test('a new revision reloads quietly; losing the lease ends the edit',async()=>{
  await mount();
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(data.rooms).toHaveBeenCalledTimes(2);
  $('[data-erc-action="edit"]').click();await settle();await toggle(510);
  controller.sync(record({revisions:{91:6}}));await settle();
  expect(data.rooms).toHaveBeenCalledTimes(2);expect($('[data-erc-form]')).not.toBeNull();
  controller.sync(record({readOnly:true,revisions:{91:6}}));await settle();
  expect($('[data-erc-form]')).toBeNull();
  expect($('[data-erc-feedback]').textContent).toBe('Reprenez la main sur la fiche pour choisir les chambres.');
});
