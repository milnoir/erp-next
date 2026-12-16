/** Edition « Bilan terrain » block (#837): the trip's bilan, validated then closed by the organisation. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const context=(extra={})=>({
  statut:'soumis',entrees:1740,depenses:1900,difference:-160,nombre_depenses:2,
  categories:[{categorie:'restauration',libelle:'Restauration',montant:450,nombre:1},{categorie:'hebergement',libelle:'Hébergement',montant:1450,nombre:1}],
  reste_a_encaisser:690,clients_a_encaisser:1,clients:[{lead_id:61,nom:'Sara <b>Chihab</b>',reste_du:690}],
  alertes:['reliquat_non_encaisse:61'],soumis_at:'2026-08-10T09:05:00+01:00',decide_at:'',version:'v1',peut_decider:true,...extra});
const record=(extra={})=>({id:91,trashed:false,canEdit:true,readOnly:false,revisions:{91:4},...extra});
const local=value=>new Date(value).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
let host,data,controller,options;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  data={
    fieldBilan:jest.fn(async()=>context()),
    saveFieldStatut:jest.fn(async(id,statut)=>({context:context({statut,decide_at:'2026-08-10T10:00:00+01:00',version:'v2'})})),
  };
  options={data,guardedAction:jest.fn(callback=>callback({91:'claim'})),confirm:jest.fn(async()=>true),onChange:jest.fn()};
  window.eval(read('edition-field-bilan.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionBilan.mount(host,value,options);await settle();return controller;};

test('the office reads the submitted bilan: totals, expenses by category, clients who still owe and the alerts',async()=>{
  await mount();
  expect(data.fieldBilan).toHaveBeenCalledWith(91);
  expect(host.classList.contains('edition-cash')).toBe(true);
  expect(host.querySelector('h3').textContent).toBe('Bilan terrain');
  expect(host.querySelector('.edition-bilan-state').textContent).toBe('Soumis par l’accompagnateur le '+local('2026-08-10T09:05:00+01:00'));
  const facts=[...host.querySelectorAll('.edition-cash-facts dd')].map(node=>node.textContent.replace(/\s/g,' '));
  expect(facts).toEqual(['1 740 MAD','1 900 MAD','−160 MAD','690 MAD']);
  expect([...host.querySelectorAll('.edition-cash-facts dd.is-due')]).toHaveLength(2);
  expect([...host.querySelectorAll('.edition-bilan-alerts li')].map(node=>node.textContent)).toEqual(['1 client doit encore 690 MAD.']);
  const lists=[...host.querySelectorAll('.edition-cash-owing')];
  expect([...lists[0].querySelectorAll('li')].map(node=>node.textContent.replace(/\s/g,' '))).toEqual(['Restauration1 · 450 MAD','Hébergement1 · 1 450 MAD']);
  // Names are escaped.
  expect(lists[1].querySelector('li span').textContent).toBe('Sara <b>Chihab</b>');
  expect(host.querySelector('[data-ebl-action="valide"]').textContent).toContain('Valider le bilan');
  expect(host.querySelector('[data-ebl-action="cloture"]')).toBeNull();
});

test('the organisation validates, then closes the trip after a confirmation that says it is final',async()=>{
  await mount();
  host.querySelector('[data-ebl-action="valide"]').click();await settle();
  expect(options.confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Valider ce bilan ?',confirmLabel:'Valider le bilan'}));
  expect(options.guardedAction).toHaveBeenCalledTimes(1);
  expect(data.saveFieldStatut).toHaveBeenCalledWith(91,'valide',{version:'v1',claims:{91:'claim'}});
  expect(host.querySelector('.edition-bilan-state').textContent).toBe('Bilan validé le '+local('2026-08-10T10:00:00+01:00'));
  expect(host.querySelector('[data-ebl-feedback]').textContent).toBe('Bilan validé. Vous pouvez maintenant clôturer le voyage.');
  // A validated bilan has no alert left to read; the focus moves to the next decision.
  expect(host.querySelector('.edition-bilan-alerts')).toBeNull();
  expect(document.activeElement.dataset.eblAction).toBe('cloture');

  options.confirm.mockResolvedValueOnce(false);
  host.querySelector('[data-ebl-action="cloture"]').click();await settle();
  expect(options.confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Clôturer ce voyage ?',danger:true,details:expect.arrayContaining([{label:'Différence',value:expect.stringMatching(/^−160\sMAD$/)}])}));
  expect(data.saveFieldStatut).toHaveBeenCalledTimes(1);

  host.querySelector('[data-ebl-action="cloture"]').click();await settle();
  expect(data.saveFieldStatut).toHaveBeenLastCalledWith(91,'cloture',{version:'v2',claims:{91:'claim'}});
  expect(host.querySelector('.edition-bilan-state').textContent).toContain('Voyage clôturé');
  expect(host.querySelector('[data-ebl-action]')).toBeNull();
  expect(document.activeElement).toBe(host.querySelector('h3'));
});

test('a bilan changed meanwhile is re-read and the decision is not taken',async()=>{
  await mount();
  data.saveFieldStatut.mockRejectedValueOnce(Object.assign(new Error('Le bilan a changé. Relisez-le avant de décider.'),{status:409}));
  data.fieldBilan.mockResolvedValueOnce(context({depenses:1980,difference:-240,version:'v3'}));
  host.querySelector('[data-ebl-action="valide"]').click();await settle();
  expect(data.fieldBilan).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[data-ebl-feedback]').textContent).toBe('Le bilan a changé. Relisez-le avant de décider.');
  expect(host.querySelector('.edition-cash-facts dd:nth-of-type(1)')).not.toBeNull();
  expect([...host.querySelectorAll('.edition-cash-facts dd')][2].textContent.replace(/\s/g,' ')).toBe('−240 MAD');
  expect(document.activeElement.dataset.eblAction).toBe('valide');
});

test('who may decide, a bilan not submitted yet, a record without the lease and the module switched off',async()=>{
  data.fieldBilan.mockResolvedValueOnce(context({peut_decider:false}));
  await mount();
  expect(host.querySelector('[data-ebl-action]')).toBeNull();
  expect(host.textContent).toContain('L’organisation valide et clôture ce bilan.');
  controller.destroy();host.replaceChildren();

  data.fieldBilan.mockResolvedValueOnce(context({statut:'terrain',soumis_at:'',alertes:['charges_vides'],clients_a_encaisser:0,clients:[],reste_a_encaisser:0}));
  await mount();
  expect(host.querySelector('.edition-bilan-state').textContent).toBe('Pas encore soumis par l’accompagnateur');
  expect(host.querySelector('.edition-bilan-alerts').textContent).toBe('Aucune dépense notée sur le terrain.');
  expect(host.querySelector('[data-ebl-action]')).toBeNull();
  controller.destroy();host.replaceChildren();

  await mount(record({readOnly:true}));
  expect(host.textContent).toContain('Reprenez la main sur la fiche pour valider ou clôturer.');
  controller.destroy();host.replaceChildren();data.fieldBilan.mockClear();

  window.TriplanNextConfig={fieldProgramme:false};
  await mount();
  expect(host.hidden).toBe(true);expect(data.fieldBilan).not.toHaveBeenCalled();
});

test('a field entry moves the edition revision: the block reloads quietly',async()=>{
  await mount();
  controller.sync(record());await settle();
  expect(data.fieldBilan).toHaveBeenCalledTimes(1);
  data.fieldBilan.mockResolvedValueOnce(context({entrees:1820,difference:-80}));
  controller.sync(record({revisions:{91:5}}));
  expect(host.querySelector('.edition-cash-facts')).not.toBeNull();
  await settle();
  expect(host.querySelector('.edition-cash-facts dd').textContent.replace(/\s/g,' ')).toBe('1 820 MAD');
});
test('the task link #edition-bilan-<id> brings the block into view once, with the focus on its title (#1032)',async()=>{
  const scroll=jest.fn();host.scrollIntoView=scroll;
  history.replaceState(null,'','#edition-bilan-91');
  try{
    await mount();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({block:'start'});
    expect(document.activeElement).toBe(host.querySelector('#edition-bilan-91'));
    // A reload with the next field entry neither scrolls nor takes the focus again.
    document.activeElement.blur();
    data.fieldBilan.mockResolvedValueOnce(context({entrees:1820}));
    controller.sync(record({revisions:{91:5}}));await settle();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(document.body);
  }finally{history.replaceState(null,'',' ');}
});

test('without the link, or for another edition, the block does not move the page',async()=>{
  const scroll=jest.fn();host.scrollIntoView=scroll;
  history.replaceState(null,'','#edition-bilan-12');
  try{await mount();expect(scroll).not.toHaveBeenCalled();expect(document.activeElement).toBe(document.body);}
  finally{history.replaceState(null,'',' ');}
});

test('activities noted without a buy price are named before validation: they count in no commission (#1371)',async()=>{
  data.fieldBilan.mockResolvedValueOnce(context({sans_prix_achat:2}));
  await mount();
  expect([...host.querySelectorAll('.edition-bilan-alerts li')].map(node=>node.textContent)).toEqual(['1 client doit encore 690 MAD.','2 activités sans prix d’achat : hors commission des accompagnateurs.']);
});
