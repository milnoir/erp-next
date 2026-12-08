/** Edition « Encaissements terrain » block (#833): the field's cash, owing clients and cancellations, read-only. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const client=(id,nom,paye,reste)=>({lead_id:id,nom,paye,reste_du:reste});
const context=(extra={})=>({
  clients:[client(1,'Nadia <b>Alaoui</b>',1190,0),client(2,'Sara Chihab',500,690),client(3,'Yassine Idrissi',0,1190)],
  encaissements:[
    {id:'e2',lead_id:2,nom:'Sara Chihab',type:'activite',montant:120,mode:'espece',note:'',recorded_at:'2026-08-08T19:30:00+01:00',par:'Omar Guide',annule:true,raison:'Erreur de montant',annule_at:'2026-08-08T19:40:00+01:00',annule_par:'Omar Guide'},
    {id:'e1',lead_id:1,nom:'Nadia <b>Alaoui</b>',type:'reliquat',montant:690,mode:'carte',note:'Payé au bus',recorded_at:'2026-08-08T08:05:00+01:00',par:'Omar Guide',annule:false,raison:'',annule_at:'',annule_par:''},
  ],
  totaux:{encaisse_terrain:690,reste_a_encaisser:1880,clients_a_encaisser:2},...extra});
const record=(extra={})=>({id:91,trashed:false,revisions:{91:4},...extra});
let host,data,controller;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  data={fieldPayments:jest.fn(async()=>context())};
  window.eval(read('edition-field-payments.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionPayments.mount(host,value,{data});await settle();return controller;};

test('a transfer noted in the field says where it went (2026-12-08)',async()=>{
  const transfer={id:'e3',lead_id:2,nom:'Sara Chihab',type:'reliquat',montant:200,mode:'virement',compte:'taha',compte_nom:'Taha <b>',note:'',recorded_at:'2026-08-08T19:00:00+01:00',par:'Omar Guide',annule:false,raison:'',annule_at:'',annule_par:''};
  data.fieldPayments=jest.fn(async()=>context({encaissements:[transfer,{...transfer,id:'e4',compte_nom:'',compte:'ancien'}]}));
  await mount();
  const [named,removed]=host.querySelectorAll('.edition-cash-entry small');
  expect(named.textContent).toContain('Reste du voyage · Virement → Taha <b> · Omar Guide');expect(named.querySelector('b')).toBeNull();
  expect(removed.textContent).toContain('Virement → ancien');
});
test('the office sees the server totals, who still owes and each field entry with who and when',async()=>{
  await mount();
  expect(data.fieldPayments).toHaveBeenCalledWith(91);
  const facts=[...host.querySelectorAll('.edition-cash-facts dt')].map(node=>node.textContent);
  expect(facts).toEqual(['Encaissé sur le terrain','Reste à encaisser','Clients qui doivent encore']);
  expect(host.querySelector('.edition-cash-facts .is-due')).not.toBeNull();
  expect(host.querySelector('.edition-cash-facts div:last-child dd').textContent).toBe('2 / 3');
  expect([...host.querySelectorAll('.edition-cash-owing li > span:first-child')].map(node=>node.textContent)).toEqual(['Sara Chihab','Yassine Idrissi']);
  const [cancelled,kept]=host.querySelectorAll('.edition-cash-entry');
  // Names are escaped; the cancelled entry keeps its amount, struck through, with the reason.
  expect(kept.querySelector('strong').textContent).toBe('Nadia <b>Alaoui</b>');
  expect(kept.textContent).toContain('Reste du voyage · Carte · Omar Guide');expect(kept.textContent).toContain('Payé au bus');
  expect(cancelled.classList.contains('is-void')).toBe(true);
  expect(cancelled.querySelector('.sr-only').textContent).toBe('Annulé : ');
  expect(cancelled.querySelector('.edition-cash-void').textContent).toContain('Annulé : Erreur de montant · Omar Guide');
});

test('a long list of owing clients folds behind a button that keeps its focus',async()=>{
  const owing=Array.from({length:10},(_,index)=>client(10+index,'Client '+String(index).padStart(2,'0'),0,100));
  data.fieldPayments.mockResolvedValue(context({clients:owing,encaissements:[]}));
  await mount();
  expect(host.querySelectorAll('.edition-cash-owing li')).toHaveLength(8);
  const more=host.querySelector('[data-ecs-action="more"]');
  expect(more.textContent).toBe('Voir les 10 clients');expect(more.getAttribute('aria-expanded')).toBe('false');
  more.focus();more.click();
  expect(host.querySelectorAll('.edition-cash-owing li')).toHaveLength(10);
  expect(document.activeElement.dataset.ecsAction).toBe('more');expect(document.activeElement.getAttribute('aria-expanded')).toBe('true');
  expect(host.textContent).toContain('Aucun encaissement saisi sur le terrain.');
});

test('everyone paid, an unavailable server and the module switched off',async()=>{
  data.fieldPayments.mockResolvedValueOnce(context({clients:[client(1,'Nadia',1190,0)],totaux:{encaisse_terrain:0,reste_a_encaisser:0,clients_a_encaisser:0}}));
  await mount();
  expect(host.querySelector('.edition-cash-done').textContent).toContain('Tous les clients ont payé le voyage.');
  controller.destroy();host.replaceChildren();

  data.fieldPayments.mockRejectedValueOnce(new Error('Accès refusé.'));
  await mount();
  expect(host.textContent).toContain('Accès refusé.');
  data.fieldPayments.mockResolvedValueOnce(context());
  host.querySelector('[data-ecs-action="retry"]').click();await settle();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(2);
  controller.destroy();host.replaceChildren();data.fieldPayments.mockClear();

  window.TriplanNextConfig={fieldProgramme:false};
  await mount();
  expect(host.hidden).toBe(true);expect(data.fieldPayments).not.toHaveBeenCalled();
});

test('a field entry moves the edition revision: the block reloads quietly, otherwise it does not call again',async()=>{
  await mount();
  controller.sync(record());await settle();
  expect(data.fieldPayments).toHaveBeenCalledTimes(1);
  data.fieldPayments.mockResolvedValueOnce(context({totaux:{encaisse_terrain:990,reste_a_encaisser:1580,clients_a_encaisser:2}}));
  controller.sync(record({revisions:{91:5}}));
  // The previous figures stay on screen while the new ones load.
  expect(host.querySelector('.edition-cash-facts')).not.toBeNull();
  await settle();
  expect(data.fieldPayments).toHaveBeenCalledTimes(2);
  expect(host.querySelector('.edition-cash-facts dd').textContent).toBe('990 MAD');
});
