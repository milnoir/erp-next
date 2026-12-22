// « RH › Relevés de paie » and « Ma paie » (#1372): the finance page shows the server's statements, opens one, adds a bonus
// against its version, approves after a confirmation and records the transfer; « Ma paie » reads only the personal
// operation and shows each approved month read only. Synthetic people and amounts only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};

const trip=(overrides={})=>({edition_id:720,nom:'Groupe <Test> - Merzouga',destination:'Merzouga',prive:false,date_depart:'2026-03-06',date_retour:'2026-03-08',nuits:2,unites:2,
  role:'accompagnateur',tarif:'400.00',source_tarif:'personnel',paie_voyage:'800.00',commission:'100.00',taux:'10.00',marge:'2000.00',parts:2,sans_prix_achat:0,
  total:'900.00',statut:'en_attente',terrain:true,alertes:[],...overrides});
const statement=(overrides={})=>({user_id:21,nom:'Ali Test',mois:'2026-03',contrat:'freelance',statut:'brouillon',voyages:[trip()],en_attente:1,ajustements:[],
  totaux:{voyages:1,paie_voyage:'800.00',commission:'100.00',primes:'0.00',retenues:'0.00',total:'900.00'},blocages:[],ecart:null,validation:null,paiement:null,
  actions:{modifier:true,valider:true,payer:false},soi:false,version:'v1',rib:'007780000123456789012345',...overrides});
const month=()=>({mois:'2026-03',releves:[(({rib,...row})=>row)(statement()),(({rib,...row})=>row)(statement({user_id:24,nom:'Nour Test',contrat:null,blocages:['contrat_manquant'],
  actions:{modifier:true,valider:false,payer:false},totaux:{voyages:1,paie_voyage:'0.00',commission:'100.00',primes:'0.00',retenues:'0.00',total:'100.00'}}))],
  totaux:{releves:2,a_valider:2,valides:0,payes:0,total:'1000.00',a_payer:'0.00',paye:'0.00'},salaries:[{user_id:22,nom:'Sara Test',contrat:'cdi',commission:'100.00'}],
  autres:[{user_id:25,nom:'Rania Test'}]});

describe('Pay statements page',()=>{
  let host,controller,transport,notice,confirm,current;
  const q=selector=>host.querySelector(selector),text=()=>host.textContent.replace(/\s+/g,' ');
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation);
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  beforeEach(async()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('pay-statements-page.js'));
    current=statement();
    transport={read:jest.fn(async(action,values)=>{
      expect(action).toBe('triplan_next_pay_statements');
      if(values.operation==='month')return month();
      if(values.operation==='read')return JSON.parse(JSON.stringify(current));
      if(values.version!==current.version)throw Object.assign(Error('Le relevé a changé. Relisez-le avant de continuer.'),{status:409});
      if(values.operation==='adjust'){current=statement({version:'v2',ajustements:[{id:'a1',type:values.type,montant:'150.00',motif:values.reason,par:'Fatima Finance',le:''}],
        totaux:{...current.totaux,primes:'150.00',total:'1050.00'}});return current;}
      if(values.operation==='approve'){current={...current,statut:'valide',version:'v3',validation:{le:'2026-04-02T09:00:00+00:00',par:'Fatima Finance'},
        voyages:[trip({statut:'definitif',en_attente_a_la_validation:true})],actions:{modifier:false,valider:false,payer:true}};return current;}
      if(values.operation==='pay'){current={...current,statut:'paye',version:'v4',paiement:{date:values.date,reference:values.reference,le:'',par:'Fatima Finance'},actions:{modifier:false,valider:false,payer:false}};return current;}
      throw Error('unexpected');
    })};
    notice=jest.fn();confirm=jest.fn(async()=>true);
    controller=window.TriplanNextPayStatements.mount(host,{transport,notice,confirm,month:'2026-03'});await controller.ready;await flush();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextPayStatements;});

  test('lists the statements as computed, Team accompagnateurs apart, and blocked ones flagged',()=>{
    expect(calls('month')[0][1]).toEqual({operation:'month',month:'2026-03'});
    const rows=[...host.querySelectorAll('.psp-table tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent.replace(/\s+/g,' ').trim()).join(' | '));
    expect(rows[0]).toBe('Ali Test | 11 en attente | 800,00 MAD | 100,00 MAD | — | 900,00 MAD | À valider');
    expect(rows[1]).toContain('Incomplet');
    expect(text()).toContain('1 accompagnateur salarié a une commission ce mois : elle est versée avec le salaire.');
    expect(q('[data-psp-other] option[value="25"]').textContent).toBe('Rania Test');
  });

  test('opens a statement, adds a bonus with its version, approves after a confirmation and records the transfer',async()=>{
    q('[data-psp-open="21"]').click();await flush();
    expect(calls('read')[0][1]).toEqual({operation:'read',month:'2026-03',user_id:'21'});
    expect(q('[data-psp-open="21"]').getAttribute('aria-expanded')).toBe('true');
    expect(q('#psp-detail-title').textContent).toBe('Ali Test');
    expect(q('.psp-detail .tpp-table tbody th strong').innerHTML).toBe('Groupe &lt;Test&gt; - Merzouga');
    expect(text()).toContain('10 % de 2 000,00 MAD ÷ 2 parts');
    expect(text()).toContain('0077 8000 0123 4567 8901 2345');
    expect(new URL(location.href).searchParams.get('user_id')).toBe('21');

    await type(q('[data-psp-adjust] [name="amount"]'),'150');
    await type(q('[data-psp-adjust] [name="reason"]'),'Extras vendus sans application terrain');
    q('[data-psp-adjust]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(calls('adjust')[0][1]).toEqual({operation:'adjust',month:'2026-03',user_id:'21',version:'v1',type:'prime',amount:'150',reason:'Extras vendus sans application terrain'});
    expect(notice).toHaveBeenCalledWith('Prime ajoutée.');
    expect(text()).toContain('+150,00 MAD');
    expect(q('[data-psp-adjust] [name="amount"]').value).toBe('');

    q('[data-psp-approve]').click();await flush();
    expect(confirm.mock.calls[0][0].details).toEqual([{label:'Accompagnateur',value:'Ali Test'},{label:'Mois',value:'Mars 2026'},{label:'Total',value:expect.stringMatching(/^1\s050,00 MAD$/)},
      {label:'Voyages en attente',value:'1 voyage deviendra définitif'}]);
    expect(calls('approve')[0][1].version).toBe('v2');
    expect(text()).toContain('Validé le 2 avril 2026 par Fatima Finance. Les montants ne changent plus.');
    expect(text()).toContain('Validé avant le bilan');
    expect(q('[data-psp-adjust]')).toBeNull();

    q('[data-psp-pay-open]').click();await flush();
    await type(q('[data-psp-pay] [name="date"]'),'2026-04-05');
    await type(q('[data-psp-pay] [name="reference"]'),'VIR-2026-0405');
    q('[data-psp-pay]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(calls('pay')[0][1]).toMatchObject({version:'v3',date:'2026-04-05',reference:'VIR-2026-0405'});
    expect(text()).toContain('Virement du 5 avril 2026 · réf. VIR-2026-0405');
    expect(q('.psp-detail .psp-badge').textContent).toBe('Payé');
  });

  test('a refused approval keeps nothing changed and offers to reread the statement',async()=>{
    q('[data-psp-open="21"]').click();await flush();
    current={...current,version:'moved'};
    q('[data-psp-approve]').click();await flush();
    expect(q('.psp-actions [role="alert"]').textContent).toContain('Le relevé a changé.');
    q('.psp-actions [data-psp-reread]').click();await flush();
    expect(calls('read').length).toBe(2);
    expect(q('.psp-actions [role="alert"]')).toBeNull();
  });

  test('a deduction sends the checked type, and another statement opens with an empty form',async()=>{
    q('[data-psp-open="21"]').click();await flush();
    q('[data-psp-adjust] [name="type"][value="retenue"]').checked=true;
    await type(q('[data-psp-adjust] [name="amount"]'),'50');
    await type(q('[data-psp-adjust] [name="reason"]'),'Matériel perdu');
    q('[data-psp-adjust]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(calls('adjust')[0][1]).toMatchObject({type:'retenue',amount:'50',reason:'Matériel perdu'});
    expect(notice).toHaveBeenCalledWith('Retenue ajoutée.');

    await type(q('[data-psp-adjust] [name="amount"]'),'70');
    await type(q('[data-psp-adjust] [name="reason"]'),'Brouillon');
    current=statement({user_id:24,nom:'Nour Test'});
    q('[data-psp-open="24"]').click();await flush();
    expect(q('#psp-detail-title').textContent).toBe('Nour Test');
    expect([q('[data-psp-adjust] [name="amount"]').value,q('[data-psp-adjust] [name="reason"]').value,q('[data-psp-adjust] [name="type"]:checked').value]).toEqual(['','','prime']);
  });

  test('a cancelled confirmation approves nothing, and a blocked statement cannot be approved',async()=>{
    confirm.mockResolvedValueOnce(false);
    q('[data-psp-open="21"]').click();await flush();
    q('[data-psp-approve]').click();await flush();
    expect(calls('approve')).toHaveLength(0);
    current=statement({user_id:24,nom:'Nour Test',blocages:['contrat_manquant'],actions:{modifier:true,valider:false,payer:false}});
    q('[data-psp-open="24"]').click();await flush();
    expect(q('[data-psp-approve]').disabled).toBe(true);
    expect(text()).toContain('Contrat à renseigner dans la fiche employé.');
  });
});

describe('Ma paie page',()=>{
  let host,controller,transport;
  const text=()=>host.textContent.replace(/\s+/g,' ');
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMyPay;});
  const mount=async(rows,bulletins=[])=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('my-pay-page.js'));
    transport={read:jest.fn(async()=>({releves:rows,bulletins}))};
    controller=window.TriplanNextMyPay.mount(host,{transport});await controller.ready;await flush();
  };

  test('reads only the personal operation and shows each approved month read only',async()=>{
    const {edition_id,alertes,sans_prix_achat,statut,...own}=trip({statut:'definitif'});
    await mount([{mois:'2026-03',statut:'paye',voyages:[own],ajustements:[{type:'prime',montant:'150.00',motif:'Extras vendus'},{type:'retenue',montant:'50.00',motif:'Matériel perdu'}],
      totaux:{voyages:1,paie_voyage:'800.00',commission:'100.00',primes:'150.00',retenues:'50.00',total:'1000.00'},valide_le:'2026-04-02',paiement:{date:'2026-04-05',reference:'VIR-7'}},
      {mois:'2026-02',statut:'valide',voyages:[],ajustements:[],totaux:{voyages:0,paie_voyage:'0.00',commission:'0.00',primes:'120.00',retenues:'0.00',total:'120.00'},valide_le:'2026-03-02',paiement:null}]);
    expect(transport.read.mock.calls).toEqual([['triplan_next_personal',{operation:'my_pay'},expect.anything(),'POST',expect.objectContaining({object:true})]]);
    const months=[...host.querySelectorAll('.mpp-month')];
    expect(months.map(month=>month.open)).toEqual([true,false]);
    expect(months[0].querySelector('summary').textContent.replace(/\s+/g,' ')).toBe('Mars 20261 voyagePayé1 000,00 MAD');
    expect(text()).toContain('Virement du 5 avril 2026 · réf. VIR-7');
    const row=[...months[0].querySelectorAll('.tpp-table tbody tr td')].map(cell=>cell.textContent.replace(/\s+/g,' ').trim());
    expect(row).toEqual(['Accompagnateur','2','400,00 MADTarif personnel','800,00 MAD','100,00 MAD10 % de 2 000,00 MAD ÷ 2 parts','900,00 MAD']);
    expect(text()).toContain('Matériel perdu');
    expect(months[1].querySelector('summary').textContent).toContain('Validé, virement à venir');
    expect(host.querySelector('button:not([data-mpp-retry]), input, form')).toBeNull();
  });

  test('says so when nothing is approved yet',async()=>{
    await mount([]);
    expect(text()).toContain('Aucun relevé ni bulletin de paie disponible pour le moment.');
  });

  test('lists the payslips with their amounts and PDF, in month order with the statements',async()=>{
    const slip=(mois,over={})=>({mois,statut:'paye',brut:'10000.00',cotisations:'300.00',impot:'940.00',net:'8760.00',valide_le:'2026-04-02',paiement:{date:'2026-04-05',reference:'VIR-<9>'},url:'https://exemple.test/?month='+mois+'&nonce=n',...over});
    await mount([{mois:'2026-03',statut:'valide',voyages:[],ajustements:[],totaux:{voyages:0,paie_voyage:'0.00',commission:'0.00',primes:'120.00',retenues:'0.00',total:'120.00'},valide_le:'2026-04-02',paiement:null}],
      [slip('2026-04'),slip('2026-02',{statut:'valide',paiement:null})]);
    const months=[...host.querySelectorAll('.mpp-month')];
    expect(months.map(month=>month.querySelector('summary strong').textContent.toLowerCase())).toEqual(['avril 2026','mars 2026','février 2026']);
    expect(months.map(month=>month.open)).toEqual([true,false,false]);
    const clean=node=>node.textContent.replace(/\s+/g,' ').trim();
    expect([...months[0].querySelectorAll('.psp-totals > div')].map(clean)).toEqual(['Salaire brut10 000,00 MAD','Cotisations−300,00 MAD','Impôt sur le revenu−940,00 MAD','Net à payer8 760,00 MAD']);
    expect(clean(months[0])).toContain('réf. VIR-<9>');
    expect(months[0].querySelector('a[download]').getAttribute('href')).toBe('https://exemple.test/?month=2026-04&nonce=n');
    expect(months[1].querySelector('a')).toBeNull();
    expect(clean(months[2])).toContain('Le virement n’est pas encore noté.');
  });
});
