/** Edition « Activités terrain » block (#834): each client's activities noted in the field, read-only. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const activity=(id,activite,prix,extra={})=>({id,activite,prix,prestataire:'',recorded_at:'2026-08-08T10:30:00+01:00',par:'Omar Guide',annule:false,raison:'',annule_at:'',annule_par:'',...extra});
const context=(extra={})=>({
  clients:[
    {lead_id:2,nom:'Ali <b>Zerouali</b>',total:150,activites:[
      activity('a4','Jet Sky',300,{annule:true,raison:'Mauvais client',annule_at:'2026-08-08T11:00:00+01:00',annule_par:'Nadia Orga'}),
      activity('a2','Surf',150,{prix_achat:100})]},
    {lead_id:1,nom:'Sara Chihab',total:350,activites:[activity('a3','Quad single',200,{recorded_at:'2026-08-09T09:00:00+01:00'}),activity('a1','Surf',150,{prestataire:'Imsouane Surf'})]},
  ],
  resume:[{activite:'Surf',nombre:2,montant:300},{activite:'Quad single',nombre:1,montant:200}],
  totaux:{activites:3,clients:2,montant:500},...extra});
const record=(extra={})=>({id:91,trashed:false,revisions:{91:4},...extra});
let host,data,controller;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  data={fieldActivities:jest.fn(async()=>context())};
  window.eval(read('edition-field-activities.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionActivities.mount(host,value,{data});await settle();return controller;};

test('the office sees totals, a count per activity and each client\'s activities with who and when',async()=>{
  await mount();
  expect(data.fieldActivities).toHaveBeenCalledWith(91);
  expect(host.classList.contains('edition-cash')).toBe(true);
  expect(host.querySelector('h3').textContent).toBe('Activités terrain');
  expect([...host.querySelectorAll('.edition-cash-facts dd')].map(node=>node.textContent)).toEqual(['3','2','500 MAD']);
  expect([...host.querySelectorAll('.edition-cash-owing li')].map(node=>node.textContent)).toEqual(['Surf2 · 300 MAD','Quad single1 · 200 MAD']);
  const [ali,sara]=host.querySelectorAll('.edition-cash-entry');
  // Names are escaped; each client shows the total of the activities still in force.
  expect(ali.querySelector('strong').textContent).toBe('Ali <b>Zerouali</b>');
  expect(ali.querySelector('.edition-cash-amount').textContent).toBe('150 MAD');
  expect(sara.textContent).toContain('Surf · 150 MAD · Imsouane Surf · Omar Guide');expect(sara.textContent).not.toContain('achat');
  expect(ali.textContent).toContain('Surf · 150 MAD (achat 100 MAD) · Omar Guide');
  // A cancelled activity stays, struck through, with the reason, who and when.
  const cancelled=ali.querySelector('.edition-activity-void');
  expect(cancelled.querySelector('.sr-only').textContent).toBe('Annulée : ');
  expect(cancelled.querySelector('s').textContent).toBe('Jet Sky · 300 MAD');
  expect(cancelled.textContent).toContain('annulée : Mauvais client · Nadia Orga');
});

test('many clients fold behind a button that keeps its focus',async()=>{
  const clients=Array.from({length:10},(_,index)=>({lead_id:10+index,nom:'Client '+String(index).padStart(2,'0'),total:150,activites:[activity('x'+index,'Surf',150)]}));
  data.fieldActivities.mockResolvedValue(context({clients}));
  await mount();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(8);
  const more=host.querySelector('[data-eac-action="more"]');
  expect(more.textContent).toBe('Voir les 10 clients');expect(more.getAttribute('aria-expanded')).toBe('false');
  more.focus();more.click();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(10);
  expect(document.activeElement.dataset.eacAction).toBe('more');expect(document.activeElement.getAttribute('aria-expanded')).toBe('true');
});

test('nothing noted yet, an unavailable server and the module switched off',async()=>{
  data.fieldActivities.mockResolvedValueOnce({clients:[],resume:[],totaux:{activites:0,clients:0,montant:0}});
  await mount();
  expect(host.textContent).toContain('Aucune activité notée sur le terrain.');
  controller.destroy();host.replaceChildren();

  data.fieldActivities.mockRejectedValueOnce(new Error('Accès refusé.'));
  await mount();
  expect(host.textContent).toContain('Accès refusé.');
  data.fieldActivities.mockResolvedValueOnce(context());
  host.querySelector('[data-eac-action="retry"]').click();await settle();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(2);
  controller.destroy();host.replaceChildren();data.fieldActivities.mockClear();

  window.TriplanNextConfig={fieldProgramme:false};
  await mount();
  expect(host.hidden).toBe(true);expect(data.fieldActivities).not.toHaveBeenCalled();
});

test('a field entry moves the edition revision: the block reloads quietly, otherwise it does not call again',async()=>{
  await mount();
  controller.sync(record());await settle();
  expect(data.fieldActivities).toHaveBeenCalledTimes(1);
  data.fieldActivities.mockResolvedValueOnce(context({totaux:{activites:4,clients:2,montant:650}}));
  controller.sync(record({revisions:{91:5}}));
  expect(host.querySelector('.edition-cash-facts')).not.toBeNull();
  await settle();
  expect(data.fieldActivities).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.edition-cash-facts dd').textContent).toBe('4');
});
