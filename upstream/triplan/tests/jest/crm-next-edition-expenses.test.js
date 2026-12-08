/** Edition « Dépenses terrain » block (#835): the field's expenses and receipts, the budget set by the office. */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const expense=(id,categorie,libelle,montant,extra={})=>({id,categorie,libelle,montant,prestataire:'',note:'',recu:null,recorded_at:'2026-08-08T13:20:00+01:00',par:'Omar Guide',annule:false,raison:'',annule_at:'',annule_par:'',...extra});
const context=(extra={})=>({
  depenses:[
    expense('c3','restauration','Déjeuner <b>groupe</b>',1450,{prestataire:'Riad Atlas',note:'12 couverts',recu:{url:'https://staging.example/wp-content/uploads/recu-91-a.jpg',miniature:'https://staging.example/wp-content/uploads/recu-91-a-300x225.jpg'}}),
    expense('c2','transport','Taxi',200,{annule:true,raison:'Doublon',annule_at:'2026-08-08T14:00:00+01:00',annule_par:'Omar Guide'}),
    expense('c1','pourboires','Pourboire chauffeur',100,{recu:{url:'javascript:alert(1)',miniature:''}}),
  ],
  categories:[{categorie:'restauration',libelle:'Restauration',montant:1450,nombre:1},{categorie:'pourboires',libelle:'Pourboires',montant:100,nombre:1}],
  totaux:{depense:1550,nombre:2,sans_recu:1,budget:1500,reste:-50},
  budget_version:'v1',...extra});
const record=(extra={})=>({id:91,trashed:false,canEdit:true,readOnly:false,revisions:{91:4},...extra});
let host,data,controller,options;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={fieldProgramme:true};
  data={
    fieldExpenses:jest.fn(async()=>context()),
    saveFieldBudget:jest.fn(async(id,budget)=>({context:context({totaux:{depense:1550,nombre:2,sans_recu:1,budget,reste:budget>0?budget-1550:null},budget_version:'v2'})})),
  };
  options={data,guardedAction:jest.fn(callback=>callback({91:'claim'})),onChange:jest.fn()};
  window.eval(read('edition-field-expenses.js'));
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextConfig;});
const mount=async(value=record())=>{controller=window.TriplanNextEditionExpenses.mount(host,value,options);await settle();return controller;};
const type=(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
const submit=form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));

test('the office sees the amount spent against the budget, per category, and each expense with its receipt',async()=>{
  await mount();
  expect(data.fieldExpenses).toHaveBeenCalledWith(91);
  expect(host.classList.contains('edition-cash')).toBe(true);
  expect(host.querySelector('h3').textContent).toBe('Dépenses terrain');
  expect([...host.querySelectorAll('.edition-cash-facts dt')].map(node=>node.textContent)).toEqual(['Dépensé','Budget','Dépassement','Sans reçu']);
  const values=[...host.querySelectorAll('.edition-cash-facts dd')];
  expect(values[0].textContent.replace(/\s/g,' ')).toBe('1 550 MAD');
  expect(values[2].textContent).toBe('50 MAD');expect(values[2].classList.contains('is-due')).toBe(true);
  expect(values[3].textContent).toBe('1 / 2');
  expect([...host.querySelectorAll('.edition-cash-owing li')].map(node=>node.textContent.replace(/\s/g,' '))).toEqual(['Restauration1 · 1 450 MAD','Pourboires1 · 100 MAD']);
  const [lunch,taxi,tip]=host.querySelectorAll('.edition-cash-entry');
  // Labels are escaped; the line shows category, provider, who and when, then the note.
  expect(lunch.querySelector('strong').textContent).toBe('Déjeuner <b>groupe</b>');
  expect(lunch.textContent).toContain('Restauration · Riad Atlas · Omar Guide');
  expect(lunch.textContent).toContain('12 couverts');
  const receipt=lunch.querySelector('.edition-expense-receipt');
  expect(receipt.getAttribute('href')).toBe('https://staging.example/wp-content/uploads/recu-91-a.jpg');
  expect(receipt.getAttribute('target')).toBe('_blank');expect(receipt.getAttribute('rel')).toBe('noopener noreferrer');
  expect(receipt.getAttribute('aria-label')).toBe('Reçu : Déjeuner <b>groupe</b> (nouvel onglet)');
  expect(receipt.querySelector('img').getAttribute('src')).toContain('300x225');
  // A cancelled expense stays, struck through, with the reason, who and when, and needs no receipt.
  expect(taxi.classList.contains('is-void')).toBe(true);
  expect(taxi.querySelector('.sr-only').textContent).toBe('Annulée : ');
  expect(taxi.querySelector('.edition-cash-void').textContent).toContain('Annulée : Doublon · Omar Guide');
  expect(taxi.querySelector('.edition-expense-missing')).toBeNull();
  // A link that is not http(s) is never rendered: the expense counts as without receipt.
  expect(tip.querySelector('a')).toBeNull();
  expect(tip.querySelector('.edition-expense-missing').textContent).toBe('Sans reçu');
});

test('the office sets the budget through the record lease; empty removes it',async()=>{
  await mount();
  host.querySelector('[data-eex-action="edit"]').click();
  const input=host.querySelector('[name="budget"]');
  expect(document.activeElement).toBe(input);expect(input.value).toBe('1500');
  expect(controller.hasDraft()).toBe(false);
  type(input,'abc');submit(host.querySelector('[data-eex-form]'));await settle();
  expect(data.saveFieldBudget).not.toHaveBeenCalled();
  expect(host.querySelector('[data-eex-error]').textContent).toContain('Saisissez un budget en MAD');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  type(input,'15 000,50');expect(controller.hasDraft()).toBe(true);
  submit(host.querySelector('[data-eex-form]'));await settle();
  expect(options.guardedAction).toHaveBeenCalledTimes(1);
  expect(data.saveFieldBudget).toHaveBeenCalledWith(91,15000.5,{version:'v1',claims:{91:'claim'}});
  expect(host.querySelector('[name="budget"]')).toBeNull();
  expect(host.querySelector('[data-eex-feedback]').textContent).toContain('Budget enregistré');
  expect(document.activeElement.dataset.eexAction).toBe('edit');
  expect(host.querySelectorAll('.edition-cash-facts dt')[2].textContent).toBe('Reste');

  host.querySelector('[data-eex-action="edit"]').click();
  type(host.querySelector('[name="budget"]'),'');submit(host.querySelector('[data-eex-form]'));await settle();
  expect(data.saveFieldBudget).toHaveBeenLastCalledWith(91,0,{version:'v2',claims:{91:'claim'}});
  expect(host.querySelector('[data-eex-feedback]').textContent).toBe('Budget retiré.');
  expect(host.querySelector('.edition-cash-facts dd:nth-of-type(1)')).not.toBeNull();
});

test('a budget changed meanwhile asks to re-read; Escape and « Annuler » leave the edit',async()=>{
  await mount();
  data.saveFieldBudget.mockRejectedValueOnce(Object.assign(new Error('Le budget a changé. Relisez-le avant de réessayer.'),{status:409}));
  host.querySelector('[data-eex-action="edit"]').click();
  type(host.querySelector('[name="budget"]'),'2000');submit(host.querySelector('[data-eex-form]'));await settle();
  expect(host.querySelector('[data-eex-error]').textContent).toBe('Le budget a changé. Relisez-le avant de réessayer.');
  expect(host.querySelector('[data-eex-form] [type="submit"]').disabled).toBe(true);
  expect(document.activeElement.dataset.eexAction).toBe('reload');
  data.fieldExpenses.mockResolvedValueOnce(context({totaux:{depense:1550,nombre:2,sans_recu:1,budget:1800,reste:250},budget_version:'v3'}));
  host.querySelector('[data-eex-action="reload"]').click();await settle();
  expect(host.querySelector('[name="budget"]')).toBeNull();
  expect(host.querySelectorAll('.edition-cash-facts dd')[1].textContent.replace(/\s/g,' ')).toContain('1 800 MAD');

  host.querySelector('[data-eex-action="edit"]').click();
  host.querySelector('[name="budget"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect(host.querySelector('[name="budget"]')).toBeNull();expect(document.activeElement.dataset.eexAction).toBe('edit');
  host.querySelector('[data-eex-action="edit"]').click();host.querySelector('[data-eex-action="cancel"]').click();
  expect(host.querySelector('[name="budget"]')).toBeNull();
});

test('a stale lease is taken back once before the budget is sent again',async()=>{
  let state='stale';
  options.getSession=()=>({state});options.refresh=jest.fn(async()=>{state='ready';});
  await mount();
  host.querySelector('[data-eex-action="edit"]').click();
  type(host.querySelector('[name="budget"]'),'3000');submit(host.querySelector('[data-eex-form]'));await settle();
  expect(options.refresh).toHaveBeenCalledTimes(1);
  expect(data.saveFieldBudget).toHaveBeenCalledWith(91,3000,{version:'v1',claims:{91:'claim'}});
  // A refused claim (another revision arrived meanwhile) reloads the lease and sends once more.
  data.saveFieldBudget.mockRejectedValueOnce(Object.assign(new Error('Fiche modifiée.'),{code:'record_presence_conflict'}));
  host.querySelector('[data-eex-action="edit"]').click();
  type(host.querySelector('[name="budget"]'),'3500');submit(host.querySelector('[data-eex-form]'));await settle();
  expect(options.refresh).toHaveBeenCalledTimes(2);
  expect(data.saveFieldBudget).toHaveBeenCalledTimes(3);
  expect(host.querySelector('[data-eex-feedback]').textContent).toContain('Budget enregistré');
});

test('read-only records show the budget without « Modifier »; no expenses, errors and the module switched off',async()=>{
  data.fieldExpenses.mockResolvedValueOnce({depenses:[],categories:[],totaux:{depense:0,nombre:0,sans_recu:0,budget:0,reste:null},budget_version:'v0'});
  await mount(record({readOnly:true}));
  expect(host.textContent).toContain('Aucune dépense notée sur le terrain.');
  expect(host.querySelectorAll('.edition-cash-facts dd')[1].textContent).toBe('Non fixé');
  expect(host.querySelector('[data-eex-action="edit"]')).toBeNull();
  expect([...host.querySelectorAll('.edition-cash-facts dt')].map(node=>node.textContent)).toEqual(['Dépensé','Budget','Sans reçu']);
  controller.destroy();host.replaceChildren();

  data.fieldExpenses.mockRejectedValueOnce(new Error('Accès refusé.'));
  await mount();
  expect(host.textContent).toContain('Accès refusé.');
  data.fieldExpenses.mockResolvedValueOnce(context());
  host.querySelector('[data-eex-action="retry"]').click();await settle();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(3);
  controller.destroy();host.replaceChildren();data.fieldExpenses.mockClear();

  window.TriplanNextConfig={fieldProgramme:false};
  await mount();
  expect(host.hidden).toBe(true);expect(data.fieldExpenses).not.toHaveBeenCalled();
});

test('many expenses fold; a new revision reloads quietly, and losing the lease ends the budget edit',async()=>{
  const depenses=Array.from({length:10},(_,index)=>expense('x'+index,'autre','Achat '+index,10));
  data.fieldExpenses.mockResolvedValueOnce(context({depenses}));
  await mount();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(8);
  const more=host.querySelector('[data-eex-action="more"]');
  expect(more.textContent).toBe('Voir les 10 dépenses');
  more.focus();more.click();
  expect(host.querySelectorAll('.edition-cash-entry')).toHaveLength(10);
  expect(document.activeElement.dataset.eexAction).toBe('more');

  controller.sync(record());await settle();
  expect(data.fieldExpenses).toHaveBeenCalledTimes(1);
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(data.fieldExpenses).toHaveBeenCalledTimes(2);

  host.querySelector('[data-eex-action="edit"]').click();
  controller.sync(record({readOnly:true,revisions:{91:5}}));
  expect(host.querySelector('[name="budget"]')).toBeNull();
  expect(host.querySelector('[data-eex-feedback]').textContent).toBe('Reprenez la main sur la fiche pour modifier le budget.');
});
