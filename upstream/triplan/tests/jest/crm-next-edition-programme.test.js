/** Edition « Programme terrain » block (#832): steps by day, consignes ticked in the field, office editor. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const claims={91:{token:'lease',revision:4}};
const context=(extra={})=>({date_depart:'2026-12-12',version:'v-1',steps:[
  {id:'s-1',jour:'1',heure:'06:30',etape:'Départ de Rabat',remarque:'Parking de la gare',lien_maps:'https://maps.example.test/rabat',consignes:[
    {id:'c-1',texte:'Vérifier les passeports',fait:true,fait_at:'2026-12-12T06:20:00+01:00',fait_par:'Omar Guide'},
    {id:'c-2',texte:'Distribuer les badges',fait:false,fait_at:null,fait_par:null}]},
  {id:'s-2',jour:'2',heure:'09:00',etape:'Randonnée',remarque:null,lien_maps:'javascript:alert(1)',consignes:[{id:'c-3',texte:'Eau pour tous',fait:true,fait_at:'2026-12-13T08:50:00+01:00',fait_par:null}]},
],...extra});
const record=(extra={})=>({id:91,canEdit:true,trashed:false,readOnly:false,revisions:{91:4},...extra});
let host,data,guarded,controller;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  window.TriplanNextFormat={date:value=>'d:'+value};
  data={programmeContext:jest.fn(async()=>context()),saveProgramme:jest.fn(async(_id,steps)=>({context:context({version:'v-2',steps:steps.map((step,index)=>({...step,id:step.id||'new-'+index,consignes:step.consignes.map((item,position)=>({...item,id:item.id||'new-c-'+position,fait:false,fait_at:null,fait_par:null}))}))}),editions:[]}))};
  guarded=jest.fn(async callback=>callback(claims));
  window.eval(read('edition-field-programme.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record(),options={})=>{controller=window.TriplanNextEditionProgramme.mount(host,value,{data,guardedAction:guarded,confirm:jest.fn(async()=>true),onChange:jest.fn(),...options});await settle();return controller;};
const input=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};

test('steps are grouped by day with their date, and the consignes the field ticked show who and when',async()=>{
  await mount();
  expect(data.programmeContext).toHaveBeenCalledWith(91);
  expect([...host.querySelectorAll('.edition-programme-day h4')].map(node=>node.textContent)).toEqual(['Jour 1 · d:2026-12-12','Jour 2 · d:2026-12-13']);
  expect(host.querySelector('[data-epg-heading] .badge').textContent).toBe('2 / 3 consignes faites');
  const items=[...host.querySelectorAll('.edition-programme-consigne')];
  expect(items.map(node=>node.classList.contains('is-done'))).toEqual([true,false,true]);
  expect(items[0].textContent).toContain('Omar Guide');expect(items[0].querySelector('.sr-only').textContent).toBe('Fait : ');
  expect(items[1].querySelector('.sr-only').textContent).toBe('À faire : ');
  // Only http(s) Maps links become links.
  expect([...host.querySelectorAll('a')].map(node=>node.getAttribute('href'))).toEqual(['https://maps.example.test/rabat']);
});

test('the block stays hidden without the field module and read-only users get no editor',async()=>{
  window.TriplanNextConfig={fieldProgramme:false};await mount();
  expect(host.hidden).toBe(true);expect(data.programmeContext).not.toHaveBeenCalled();
  controller.destroy();host.replaceChildren();window.TriplanNextConfig={fieldProgramme:true};
  data.programmeContext.mockResolvedValueOnce(context({steps:[]}));
  await mount(record({readOnly:true}));
  expect(host.textContent).toContain('Aucune étape');
  expect(host.querySelector('[data-epg-action="edit"]')).toBeNull();
});

test('the organiser adds a step and a consigne; ids are kept, new ones are left to the server',async()=>{
  await mount();
  host.querySelector('[data-epg-action="edit"]').click();
  expect(host.querySelectorAll('[data-epg-step]')).toHaveLength(2);
  expect(document.activeElement.name).toBe('jour');
  expect(controller.hasDraft()).toBe(false);
  host.querySelector('[data-epg-action="add-step"]').click();
  expect(document.activeElement.name).toBe('etape');
  expect(controller.hasDraft()).toBe(true);
  const added=host.querySelectorAll('[data-epg-step]')[2];
  expect(added.querySelector('legend').textContent).toBe('Étape 3');
  expect(added.querySelector('[name="jour"]').value).toBe('2');
  input(added.querySelector('[name="etape"]'),'Dîner');input(added.querySelector('[name="heure"]'),'20:00');
  added.querySelector('[data-epg-action="add-consigne"]').click();
  expect(document.activeElement.getAttribute('placeholder')).toBe('Consigne');
  input(document.activeElement,'Annoncer le menu');
  // Removing a consigne hands focus to its neighbour.
  host.querySelectorAll('[data-epg-step]')[0].querySelectorAll('[data-epg-action="remove-consigne"]')[1].click();
  expect(document.activeElement.value).toBe('Vérifier les passeports');
  input(host.querySelectorAll('[name="lien_maps"]')[1],'');
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(guarded).toHaveBeenCalledTimes(1);
  const [id,steps,options]=data.saveProgramme.mock.calls[0];
  expect(id).toBe(91);expect(options).toEqual({version:'v-1',claims});
  expect(steps).toEqual([
    {id:'s-1',jour:'1',heure:'06:30',etape:'Départ de Rabat',remarque:'Parking de la gare',lien_maps:'https://maps.example.test/rabat',consignes:[{id:'c-1',texte:'Vérifier les passeports'}]},
    {id:'s-2',jour:'2',heure:'09:00',etape:'Randonnée',remarque:'',lien_maps:'',consignes:[{id:'c-3',texte:'Eau pour tous'}]},
    {id:'',jour:'2',heure:'20:00',etape:'Dîner',remarque:'',lien_maps:'',consignes:[{id:'',texte:'Annoncer le menu'}]},
  ]);
});

test('an invalid Maps link or a missing step blocks the save with a precise message',async()=>{
  await mount();host.querySelector('[data-epg-action="edit"]').click();
  // The stored javascript: link from another tool must be corrected before saving.
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(data.saveProgramme).not.toHaveBeenCalled();
  const error=host.querySelector('[data-epg-error]');
  expect(error.hidden).toBe(false);expect(error.textContent).toMatch(/^Étape 2 : /);
  expect(document.activeElement.name).toBe('lien_maps');
  input(document.activeElement,'');
  input(host.querySelectorAll('[name="etape"]')[0],'');
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(data.saveProgramme).not.toHaveBeenCalled();expect(error.textContent).toMatch(/^Étape 1 : /);
});

test('a conflict keeps the draft, blocks a blind retry and offers to re-read the programme',async()=>{
  await mount();host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'');
  data.saveProgramme.mockRejectedValueOnce(Object.assign(Error('Le programme a changé. Relisez-le avant de réessayer.'),{status:409}));
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(host.querySelector('[data-epg-error]').textContent).toBe('Le programme a changé. Relisez-le avant de réessayer.');
  expect(host.querySelector('[data-epg-form] [type="submit"]').disabled).toBe(true);
  const reload=host.querySelector('[data-epg-action="reload"]');expect(reload.hidden).toBe(false);
  expect(controller.hasDraft()).toBe(true);
  reload.click();await settle();
  expect(data.programmeContext).toHaveBeenCalledTimes(2);expect(host.querySelector('[data-epg-form]')).toBeNull();
  expect(controller.hasDraft()).toBe(false);
});

test('a field entry received during the edit refreshes the record lease and saves once more',async()=>{
  const stale=()=>Object.assign(Error('La fiche a changé depuis son ouverture. Actualisez-la avant d’enregistrer.'),{code:'record_presence_conflict'});
  const refresh=jest.fn(async()=>{});
  guarded.mockRejectedValueOnce(stale());
  await mount(record(),{refresh});host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando');
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(refresh).toHaveBeenCalledTimes(1);expect(guarded).toHaveBeenCalledTimes(2);
  expect(data.saveProgramme).toHaveBeenCalledTimes(1);expect(data.saveProgramme.mock.calls[0][2].version).toBe('v-1');
  expect(host.querySelector('[data-epg-form]')).toBeNull();
  // A second conflict is shown, never retried in a loop.
  host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando-2');
  guarded.mockRejectedValueOnce(stale()).mockRejectedValueOnce(stale());
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(refresh).toHaveBeenCalledTimes(2);expect(guarded).toHaveBeenCalledTimes(4);
  expect(host.querySelector('[data-epg-error]').textContent).toContain('La fiche a changé');
  expect(controller.hasDraft()).toBe(true);
});

test('a record left stale by a field entry is reloaded before the save, or after a plain refusal',async()=>{
  const session={state:'stale'},refresh=jest.fn(async()=>{session.state='owned';});
  await mount(record(),{refresh,getSession:()=>session});host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando');
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  // The heartbeat already saw the new revision: reload the lease first, then save once.
  expect(refresh).toHaveBeenCalledTimes(1);expect(guarded).toHaveBeenCalledTimes(1);
  expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(guarded.mock.invocationCallOrder[0]);
  expect(host.querySelector('[data-epg-form]')).toBeNull();
  // The record turns stale while the save starts: the plain refusal is retried once after a reload.
  host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando-2');
  guarded.mockImplementationOnce(async()=>{session.state='stale';throw Error('Cette fiche a changé. Actualisez-la pour conserver et vérifier votre brouillon.');});
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(refresh).toHaveBeenCalledTimes(2);expect(guarded).toHaveBeenCalledTimes(3);
  expect(host.querySelector('[data-epg-form]')).toBeNull();
  // Any other refusal is shown as is.
  host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando-3');
  guarded.mockRejectedValueOnce(Error('Reprenez la main avant de modifier cette fiche.'));
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(refresh).toHaveBeenCalledTimes(2);expect(host.querySelector('[data-epg-error]').textContent).toBe('Reprenez la main avant de modifier cette fiche.');
});

test('a background reload keeps keyboard focus on the same control',async()=>{
  await mount();
  const pen=host.querySelector('[data-epg-action="edit"]');pen.focus();
  // The saved record comes back with a new revision: the block reloads quietly.
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(data.programmeContext).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[data-epg-action="edit"]')).not.toBe(pen);
  expect(document.activeElement).toBe(host.querySelector('[data-epg-action="edit"]'));
  host.querySelector('a[href]').focus();await controller.refresh();await settle();
  expect(document.activeElement).toBe(host.querySelector('a[href]'));
});

test('a saved programme returns to the read view with the server result',async()=>{
  await mount();host.querySelector('[data-epg-action="edit"]').click();
  input(host.querySelectorAll('[name="lien_maps"]')[1],'https://maps.example.test/rando');
  host.querySelector('[data-epg-form] [type="submit"]').click();await settle();
  expect(host.querySelector('[data-epg-form]')).toBeNull();
  expect(host.querySelector('[data-epg-feedback]').textContent).toContain('Programme enregistré');
  expect(document.activeElement).toBe(host.querySelector('[data-epg-action="edit"]'));
  expect([...host.querySelectorAll('a')].map(node=>node.getAttribute('href'))).toEqual(['https://maps.example.test/rabat','https://maps.example.test/rando']);
  // The heartbeat refreshes ticks while reading, never while editing.
  await controller.refresh();expect(data.programmeContext).toHaveBeenCalledTimes(2);
  host.querySelector('[data-epg-action="edit"]').click();await controller.refresh();
  expect(data.programmeContext).toHaveBeenCalledTimes(2);
});

// An edition without steps of its own follows its destination's programme (#1057).
const inherited=(extra={})=>context({source:'destination',destination_template:true,...extra});
const own=(extra={})=>context({source:'edition',destination_template:true,...extra});
const submit=()=>host.querySelector('[data-epg-form] [type="submit"]').click();

test('an inherited programme shows where it comes from, and personalising it keeps the destination ids',async()=>{
  data.programmeContext.mockResolvedValue(inherited());
  data.saveProgramme.mockImplementation(async(_id,steps)=>({context:own({version:'v-2',steps:steps.map(step=>({...step,consignes:step.consignes.map(item=>({...item,fait:item.id==='c-1',fait_at:null,fait_par:null}))}))}),editions:[]}));
  await mount();
  expect(host.querySelector('.edition-programme-source').textContent).toBe('Programme de la destination'+'Personnaliser pour cette édition');
  // The ticks recorded on the edition still count for the destination's consignes.
  expect(host.querySelector('[data-epg-heading] .badge').textContent).toBe('2 / 3 consignes faites');
  expect(host.querySelector('[data-epg-heading] [data-epg-action="edit"]')).toBeNull();
  host.querySelector('[data-epg-action="customise"]').click();
  expect(host.querySelector('[data-epg-form] > .field-hint').textContent).toMatch(/^Une fois enregistré, ce programme remplace celui de la destination pour cette édition\./);
  expect([...host.querySelectorAll('[data-epg-step]')].map(node=>node.dataset.epgStep)).toEqual(['s-1','s-2']);
  input(host.querySelectorAll('[name="lien_maps"]')[1],'');
  input(host.querySelectorAll('[name="etape"]')[0],'Départ de Casablanca');
  submit();await settle();
  const [id,steps,options]=data.saveProgramme.mock.calls[0];
  expect(id).toBe(91);expect(options).toEqual({version:'v-1',claims});
  expect(steps.map(step=>step.id)).toEqual(['s-1','s-2']);
  expect(steps[0]).toMatchObject({etape:'Départ de Casablanca',consignes:[{id:'c-1',texte:'Vérifier les passeports'},{id:'c-2',texte:'Distribuer les badges'}]});
  expect(host.querySelector('[data-epg-form]')).toBeNull();
  expect(host.querySelector('.edition-programme-source').textContent).toBe('Programme propre à cette édition'+'Reprendre le programme de la destination');
  expect(host.querySelector('[data-epg-feedback]').textContent).toContain('Programme enregistré');
  expect(document.activeElement).toBe(host.querySelector('[data-epg-heading] [data-epg-action="edit"]'));
});

test('cancelling a personalisation returns to the destination programme without saving',async()=>{
  data.programmeContext.mockResolvedValue(inherited());
  await mount();
  host.querySelector('[data-epg-action="customise"]').click();
  host.querySelector('[data-epg-action="cancel"]').click();await settle();
  expect(data.saveProgramme).not.toHaveBeenCalled();expect(controller.hasDraft()).toBe(false);
  expect(document.activeElement).toBe(host.querySelector('[data-epg-action="customise"]'));
});

test('« Reprendre le programme de la destination » confirms, then saves an empty programme',async()=>{
  data.programmeContext.mockResolvedValue(own());
  data.saveProgramme.mockImplementation(async()=>({context:inherited({version:'v-3'}),editions:[]}));
  const confirm=jest.fn(async()=>false);
  await mount(record(),{confirm});
  host.querySelector('[data-epg-action="inherit"]').click();await settle();
  expect(confirm).toHaveBeenCalledWith('Reprendre le programme de la destination ?',expect.stringContaining('Les étapes propres à cette édition seront retirées.'));
  expect(guarded).not.toHaveBeenCalled();
  confirm.mockResolvedValue(true);
  host.querySelector('[data-epg-action="inherit"]').click();await settle();
  expect(guarded).toHaveBeenCalledTimes(1);
  expect(data.saveProgramme).toHaveBeenCalledWith(91,[],{version:'v-1',claims});
  expect(host.querySelector('.edition-programme-source').textContent).toContain('Programme de la destination');
  expect(host.querySelector('[data-epg-feedback]').textContent).toBe('Programme de la destination repris. Les téléphones le reçoivent à la prochaine connexion.');
  expect(document.activeElement).toBe(host.querySelector('[data-epg-action="customise"]'));
  expect(controller.busy()).toBe(false);
});

test('a refused « Reprendre » says why and re-reads the programme',async()=>{
  data.programmeContext.mockResolvedValue(own());
  data.saveProgramme.mockRejectedValueOnce(Object.assign(Error('Le programme a changé. Relisez-le avant de réessayer.'),{status:409}));
  await mount();
  host.querySelector('[data-epg-action="inherit"]').click();await settle();
  expect(host.querySelector('[data-epg-feedback]').textContent).toBe('Le programme a changé. Relisez-le avant de réessayer.');
  expect(host.querySelector('[data-epg-feedback]').dataset.tone).toBe('error');
  expect(data.programmeContext).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[data-epg-action="inherit"]')).not.toBeNull();
});

test('read-only users see the destination programme without its actions, and no template means no origin line',async()=>{
  data.programmeContext.mockResolvedValueOnce(inherited());
  await mount(record({readOnly:true}));
  expect(host.querySelector('.edition-programme-source').textContent).toBe('Programme de la destination');
  expect(host.querySelector('[data-epg-action]')).toBeNull();
  controller.destroy();host.replaceChildren();
  data.programmeContext.mockResolvedValueOnce(context({source:'edition',destination_template:false}));
  await mount();
  expect(host.querySelector('.edition-programme-source')).toBeNull();
  expect(host.querySelector('[data-epg-action="inherit"]')).toBeNull();
});

test('the shared step editor collects steps, keeps its limits after a host lock and names the first invalid field',()=>{
  const onChange=jest.fn();
  const consignes=Array.from({length:15},(_,index)=>({id:'c-'+index,texte:'Consigne '+index}));
  const draft=window.TriplanNextEditionProgramme.editor({steps:[{id:'s-1',jour:'1',heure:'06:30',etape:'Départ',remarque:'',lien_maps:'',consignes}],onChange});
  const other=window.TriplanNextEditionProgramme.editor({steps:[{id:'s-9',jour:'1',heure:'',etape:'Autre',consignes:[]}]});
  document.body.append(draft.root,other.root);
  expect(draft.root.querySelector('[data-epg-date]').id).not.toBe(other.root.querySelector('[data-epg-date]').id);
  const add=draft.root.querySelector('[data-epg-action="add-consigne"]');
  expect(add.disabled).toBe(true);
  // A host that unlocks every button (destination section lock) cannot push a 16th consigne.
  add.disabled=false;add.click();
  expect(draft.values()[0].consignes).toHaveLength(15);expect(draft.dirty()).toBe(false);
  draft.root.querySelector('[data-epg-action="add-step"]').click();
  expect(onChange).toHaveBeenCalled();expect(draft.dirty()).toBe(true);
  expect(draft.values()[1]).toEqual({id:'',jour:'1',heure:'',etape:'',remarque:'',lien_maps:'',consignes:[]});
  expect(draft.validate()).toBe(false);
  expect(draft.root.querySelector('[data-epg-error]').textContent).toMatch(/^Étape 2 : /);
  draft.lock(true);expect([...draft.root.querySelectorAll('input,button')].every(node=>node.disabled)).toBe(true);
  draft.lock(false);expect(draft.root.querySelector('[data-epg-action="add-consigne"]').disabled).toBe(true);expect(draft.root.querySelector('[name="etape"]').disabled).toBe(false);
});
