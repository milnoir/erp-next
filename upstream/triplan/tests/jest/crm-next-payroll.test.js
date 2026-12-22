// « RH › Paie des salariés » (#1375): the page shows the server's amounts (« — », never 0, when they are not known), names
// what blocks a month, adds a bonus against its version, approves after a confirmation and records the transfer; the settings
// ship empty, suggest nothing, and are saved whole against their version. Until the accountant's sign-off is recorded (#1376) the
// month is a test and its payslip a « spécimen »; an administrator reopens an approved month with a reason (#1568). Synthetic people and invented round numbers only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};

const amounts=(over={})=>({salaire:'10000.00',primes:'0.00',commission:'0.00',brut:'10000.00',cnss:'200.00',amo:'100.00',impot:'940.00',net:'8760.00',...over});
const unknown={brut:'10000.00',cnss:null,amo:null,impot:null,net:null};
const steps={cotisations:[{code:'cnss',libelle:'CNSS',assiette:'2000.00',taux:'10',montant:'200.00',deductible:true},{code:'amo',libelle:'AMO',assiette:'10000.00',taux:'1',montant:'100.00',deductible:true}],
  total_cotisations:'300.00',brut_imposable:'10000.00',cotisations_retirees:'300.00',deductions:[],base_imposable:'9700.00',impot:'940.00',net:'8760.00'};
const payroll=(over={})=>({user_id:3,nom:'Karim <Test>',mois:'2026-03',contrat:'cdi',poste:'Commercial',statut:'brouillon',primes:[],voyages:[],montants:amounts(),calcul:steps,
  reglages:{id:'s1',debut:'2026-01-01',manquants:[],approuves:true},bulletin:null,blocages:[],ecart:null,validation:null,paiement:null,actions:{modifier:true,valider:true,payer:false},soi:false,version:'v1',rib:'007780000123456789012345',cnss_manquant:false,...over});
const month=(over={})=>({mois:'2026-03',salaries:[(({rib,cnss_manquant,...row})=>row)(payroll())],totaux:{salaries:1,a_valider:1,valides:0,payes:0,a_payer:'0.00',paye:'0.00',...amounts()},
  reglages:{id:'s1',debut:'2026-01-01',manquants:[],approuves:true},a_verifier:[{user_id:24,nom:'Nour Test',raison:'contrat_manquant'}],...over});
const empty={cotisations:{cnss:{taux:'',plafond_type:'',plafond:'',deductible:''},amo:{taux:'',plafond_type:'',plafond:'',deductible:''}},assiettes:{salaire:{cnss:'',amo:'',ir:''},primes:{cnss:'',amo:'',ir:''},commission:{cnss:'',amo:'',ir:''}},
  deductions:{mode:'',lignes:[]},bareme:{methode:'',tranches:[]},arrondis:{cotisations:'',deductions:'',base:'',impot:'',net:''}};
const choix={cotisations:{cnss:'CNSS',amo:'AMO'},elements:{salaire:'Salaire de base',primes:'Primes',commission:'Commission'},prelevements:{cnss:'CNSS',amo:'AMO',ir:'Impôt'},plafonds:{aucun:'Sans plafond',assiette:'Sur le salaire',montant:'Sur le montant'},
  bases:{brut:'Brut'},methodes:{tranches:'Par tranche',somme:'Somme à déduire'},arrondis:{cotisations:'Cotisations',deductions:'Déductions',base:'Base',impot:'Impôt',net:'Net'},modes:{centime:'Au centime'}};

describe('Payroll page',()=>{
  let host,controller,transport,notice,confirm,current,list,settings;
  const q=selector=>host.querySelector(selector),text=()=>host.textContent.replace(/\s+/g,' ');
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation).map(call=>call[1]);
  const type=async(selector,value,event='input')=>{const input=q(selector);input.value=value;input.dispatchEvent(new Event(event,{bubbles:true}));await flush();};
  const submit=async selector=>{q(selector).dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  const click=async selector=>{q(selector).click();await flush();};
  beforeEach(async()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('payroll-settings.js'));window.eval(read('payroll-page.js'));
    current=payroll();list=month();settings={versions:[],vide:empty,choix,version:'s0'};
    transport={read:jest.fn(async(action,values)=>{
      expect(action).toBe('triplan_next_payroll');
      if(values.operation==='month')return list;
      if(values.operation==='settings')return JSON.parse(JSON.stringify(settings));
      if(values.operation==='save_settings'){settings={...settings,version:'s1',versions:[{...JSON.parse(values.values),id:'n1',debut:values.start,manquants:['AMO : taux'],mois_valides:[],mois_test:[],accord:null,modifie_par:'Fatima Finance'}]};return JSON.parse(JSON.stringify(settings));}
      if(['sign_off','withdraw_sign_off'].includes(values.operation)){settings={...settings,version:'s2',versions:settings.versions.map(row=>({...row,accord:values.operation==='sign_off'?{comptable:values.accountant,date:values.date,mois_test:values.month,par:'Nadia Admin'}:null}))};return JSON.parse(JSON.stringify(settings));}
      if(values.operation==='read')return JSON.parse(JSON.stringify(current));
      if(values.version!==current.version)throw Error('La paie a changé. Relisez-la avant de continuer.');
      if(values.operation==='bonus'){current={...current,version:'v2',primes:[{id:'b1',montant:'500.00',motif:values.reason,par:'Fatima Finance'}]};return current;}
      if(values.operation==='approve'){current={...current,statut:'valide',version:'v3',validation:{le:'2026-04-02T09:00:00+00:00',par:'Fatima Finance'},actions:{modifier:false,valider:false,payer:true}};return current;}
      if(values.operation==='reopen'){current={...current,statut:'brouillon',version:'v5',validation:null,reouvertures:[{motif:values.reason,le:'2026-04-03T09:00:00+00:00',par:'Nadia Admin',net:'8760.00'}],actions:{modifier:true,valider:true,payer:false,rouvrir:false}};return current;}
      if(values.operation==='pay'){current={...current,statut:'paye',version:'v4',paiement:{date:values.date,reference:values.reference,par:'Fatima Finance'},actions:{modifier:false,valider:false,payer:false}};return current;}
      throw Error('unexpected '+values.operation);
    })};
    notice=jest.fn();confirm=jest.fn(async()=>true);
    controller=window.TriplanNextPayroll.mount(host,{transport,notice,confirm,month:'2026-03'});await controller.ready;await flush();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextPayroll;delete window.TriplanNextPayrollSettings;});

  test('shows the month as computed, with its total, and who is left out',()=>{
    expect(calls('month')).toEqual([{operation:'month',month:'2026-03'}]);
    const cells=row=>[...row.children].map(cell=>cell.textContent.replace(/\s+/g,' ').trim());
    expect(cells(q('.prp-table tbody tr'))).toEqual(['Karim <Test>CDI · Commercial','10 000,00','0,00','0,00','10 000,00','200,00','100,00','940,00','8 760,00','À valider']);
    expect(cells(q('.prp-table tfoot tr'))[8]).toBe('8 760,00');
    expect(text()).toContain('Nour Test · type de contrat à renseigner');
    expect(q('.prp-notice')).toBeNull();
  });

  test('shows the unpaid days of the month, without deducting them',async()=>{
    expect(text()).not.toContain('Congé sans solde');
    list=month({salaries:[{...month().salaries[0],conges_sans_solde:1.5}]});current=payroll({conges_sans_solde:1.5});
    await controller.reload();await flush();
    expect(q('.prp-leave').textContent).toBe('Congé sans solde : 1,5 jours');
    await click('[data-prp-open="3"]');
    expect(q('.psp-state').textContent).toBe('Congé sans solde : 1,5 jours en mars 2026. Rien n’est déduit : à vous de décider.');
    expect(text()).toContain('8 760,00');
  });

  test('an amount that cannot be computed is a dash, never 0, and the missing settings are named',async()=>{
    const gaps={id:'s1',debut:'2026-01-01',manquants:['AMO : taux','Arrondi : net à payer']};
    current=payroll({montants:amounts(unknown),calcul:null,reglages:gaps,blocages:['reglages_incomplets'],actions:{modifier:true,valider:false,payer:false}});
    list=month({salaries:[current],totaux:{...month().totaux,...unknown},reglages:gaps});
    await controller.reload();await flush();
    expect([...q('.prp-table tbody tr').querySelectorAll('td')].slice(4,8).map(cell=>cell.textContent)).toEqual(['—','—','—','—']);
    expect(q('.prp-notice').textContent).toContain('2 valeurs manquantes');
    await click('[data-prp-open="3"]');
    expect(q('.psp-blockers').textContent).toContain('Manque : AMO : taux ; Arrondi : net à payer.');
    expect(q('[data-prp-approve]').disabled).toBe(true);
    expect(q('.prp-steps .is-total').textContent).toBe('Net à payer—');
  });

  test('opens a person, adds a bonus with its version, approves after a confirmation and records the transfer',async()=>{
    await click('[data-prp-open="3"]');
    expect(calls('read')).toEqual([{operation:'read',month:'2026-03',user_id:'3'}]);
    expect(q('#prp-detail-title').innerHTML).toBe('Karim &lt;Test&gt;');
    expect([...host.querySelectorAll('.prp-steps tbody tr')].map(row=>row.textContent.replace(/\s+/g,' '))).toEqual(expect.arrayContaining(['CNSS10 % de 2 000,002 000,0010 %−200,00','Impôt sur le revenu9 700,00−940,00','Net à payer8 760,00 MAD']));
    expect(text()).toContain('0077 8000 0123 4567 8901 2345');
    await type('[data-prp-bonus] [name="amount"]','500');await type('[data-prp-bonus] [name="reason"]','Objectif atteint');await submit('[data-prp-bonus]');
    expect(calls('bonus')).toEqual([{operation:'bonus',month:'2026-03',user_id:'3',version:'v1',amount:'500',reason:'Objectif atteint'}]);
    expect(q('[data-prp-bonus] [name="amount"]').value).toBe('');
    confirm.mockResolvedValueOnce(false);await click('[data-prp-approve]');
    expect(calls('approve')).toEqual([]);
    await click('[data-prp-approve]');
    expect(confirm.mock.calls[1][0].details.at(-1)).toEqual({label:'Net à payer',value:expect.stringMatching(/^8\s760,00 MAD$/)});
    expect(calls('approve')[0].version).toBe('v2');
    expect(q('[data-prp-bonus]')).toBeNull();
    await click('[data-prp-pay-open]');await type('[data-prp-pay] [name="date"]','2026-04-05');await type('[data-prp-pay] [name="reference"]','VIR-TEST');await submit('[data-prp-pay]');
    expect(calls('pay')[0]).toMatchObject({version:'v3',date:'2026-04-05',reference:'VIR-TEST'});
    expect(text()).toContain('Virement du 5 avril 2026 · réf. VIR-TEST');
  });

  test('a refused write changes nothing and offers to reread',async()=>{
    await click('[data-prp-open="3"]');
    current={...current,version:'moved'};
    await click('[data-prp-approve]');
    expect(q('.psp-actions [role="alert"]').textContent).toContain('La paie a changé.');
    await click('.psp-actions [data-prp-reread]');
    expect(q('.psp-actions [role="alert"]')).toBeNull();
  });

  test('the settings start empty, suggest nothing, and are saved whole against their version',async()=>{
    await click('[data-prp-settings-toggle]');
    expect(text()).toContain('Les taux et les règles viennent du comptable.');
    await click('[data-prs-new]');
    expect([...host.querySelectorAll('[data-prs]')].map(input=>input.value).filter(Boolean)).toEqual([]);
    expect(host.querySelectorAll('.prs-form [placeholder]')).toHaveLength(0);
    await type('[data-prs-start]','2026-01-01');
    await type('[data-prs="cotisations.cnss.taux"]','10');
    expect(q('[data-prs="cotisations.cnss.plafond"]')).toBeNull();
    await type('[data-prs="cotisations.cnss.plafond_type"]','assiette','change');
    await type('[data-prs="cotisations.cnss.plafond"]','2000');
    await type('[data-prs="assiettes.primes.ir"]','non','change');
    await type('[data-prs="deductions.mode"]','liste','change');
    await type('[data-prs="deductions.lignes.0.libelle"]','Déduction de test');
    await click('[data-prs-add="bracket"]');
    await type('[data-prs="bareme.tranches.0.jusqua"]','5000');await type('[data-prs="bareme.tranches.0.taux"]','0');await type('[data-prs="bareme.tranches.1.taux"]','20');
    // A repaint of the month never touches the form being filled.
    await controller.reload();await flush();
    expect(q('[data-prs="cotisations.cnss.taux"]').value).toBe('10');
    await submit('[data-prs-form]');
    const saved=calls('save_settings')[0],values=JSON.parse(saved.values);
    expect([saved.version,saved.id,saved.start]).toEqual(['s0','','2026-01-01']);
    expect(values.cotisations.cnss).toEqual({taux:'10',plafond_type:'assiette',plafond:'2000',deductible:''});
    expect(values.assiettes.primes).toEqual({cnss:'',amo:'',ir:'non'});
    expect(values.deductions).toEqual({mode:'liste',lignes:[{libelle:'Déduction de test',taux:'',base:'',plafond_type:'',plafond:''}]});
    expect(values.bareme.tranches).toEqual([{jusqua:'5000',taux:'0',somme:''},{jusqua:'',taux:'20',somme:''}]);
    expect(q('.prs-versions').textContent).toContain('1 valeur manquante');
    expect(calls('month').length).toBe(3);
  });

  test('settings used by an approved month are read only',async()=>{
    settings.versions=[{...JSON.parse(JSON.stringify(empty)),id:'s1',debut:'2026-01-01',manquants:[],mois_valides:['2026-01'],mois_test:['2026-01'],accord:null,modifie_par:''}];
    await click('[data-prp-settings-toggle]');
    expect(q('[data-prs-delete]')).toBeNull();
    await click('[data-prs-edit="s1"]');
    expect(q('.prs-all').disabled).toBe(true);
    expect(q('.prs-form [type="submit"]')).toBeNull();
    expect(text()).toContain('janvier 2026');
  });

  test('an administrator reopens an approved month with a reason; finance has no such button; a changed salary is named',async()=>{
    const approved=over=>payroll({statut:'valide',version:'v3',validation:{le:'2026-04-02T09:00:00+00:00',par:'Fatima Finance'},ecart_salaire:'500.00',actions:{modifier:false,valider:false,payer:true,rouvrir:false},...over});
    current=approved();list=month({salaries:[current]});await controller.reload();await flush();
    expect(q('.prp-table .psp-gap-flag').textContent).toBe('Salaire changé depuis la validation');
    await click('[data-prp-open="3"]');
    expect(q('[data-prp-reopen-open]')).toBeNull();
    expect(q('.psp-state').textContent.replace(/\s+/g,' ')).toContain('Le salaire de base a changé de +500,00 MAD depuis la validation.');
    current=approved({actions:{modifier:false,valider:false,payer:true,rouvrir:true}});await click('[data-prp-close]');await click('[data-prp-open="3"]');
    await click('[data-prp-reopen-open]');
    expect(q('[data-prp-pay-open]')).toBeNull();
    await click('[data-prp-reopen-cancel]');expect(document.activeElement).toBe(q('[data-prp-reopen-open]'));
    await click('[data-prp-reopen-open]');await type('[data-prp-reopen] [name="reason"]','Salaire <faux>');await submit('[data-prp-reopen]');
    expect(calls('reopen')).toEqual([{operation:'reopen',month:'2026-03',user_id:'3',version:'v3',reason:'Salaire <faux>'}]);
    expect(notice).toHaveBeenLastCalledWith('Paie rouverte.');
    expect(q('.psp-state').textContent.replace(/\s+/g,' ')).toContain('Rouverte le 3 avril 2026 par Nadia Admin : « Salaire <faux> ». Net validé avant : 8 760,00 MAD.');
    expect(q('[data-prp-approve]').disabled).toBe(false);
  });

  test('a month the accountant has not approved is marked as a test and gives a specimen',async()=>{
    const test={id:'s1',debut:'2026-01-01',manquants:[],approuves:false};
    current=payroll({reglages:test});list=month({reglages:test});
    await controller.reload();await flush();
    expect(q('.prp-notice').textContent).toContain('Mois de test.');
    await click('[data-prp-open="3"]');await click('[data-prp-approve]');
    expect(confirm.mock.calls[0][0].message).toContain('Le comptable n’a pas encore approuvé ces réglages');
    expect(text()).toContain('Mois de test : l’employé ne voit aucun bulletin avant l’accord du comptable.');
    const bulletin='https://exemple.test/wp-admin/admin-ajax.php?action=triplan_hr_payslip&month=2026-03&user_id=3&nonce=n';
    current={...current,bulletin,bulletin_specimen:true};await click('[data-prp-open="3"]');await click('[data-prp-open="3"]');
    expect([q('.psp-actions a[download]').textContent,q('.psp-actions a[download]').getAttribute('href')]).toEqual(['Spécimen du bulletin',bulletin]);
    current={...current,reglages:{...test,approuves:true},bulletin_specimen:false};
    list=month();await controller.reload();await flush();await click('[data-prp-open="3"]');await click('[data-prp-open="3"]');
    expect(q('.prp-notice')).toBeNull();
    expect([q('.psp-actions a[download]').textContent,q('.psp-actions a[download]').getAttribute('href')]).toEqual(['Bulletin de paie',bulletin]);
    expect(text()).toContain('L’employé verra son bulletin une fois le virement noté.');
  });

  test('an administrator records and withdraws the sign-off; finance only reads it',async()=>{
    settings.versions=[{...JSON.parse(JSON.stringify(empty)),id:'s1',debut:'2026-01-01',manquants:[],mois_valides:[],mois_test:['2026-03','2026-02'],accord:null,modifie_par:''}];
    await click('[data-prp-settings-toggle]');
    expect(q('.prs-accord').textContent).toContain('Sans accord du comptable');
    expect(q('[data-prs-sign]')).toBeNull();
    settings.peut_noter_accord=true;controller.destroy();
    controller=window.TriplanNextPayroll.mount(host,{transport,notice,confirm,month:'2026-03'});await controller.ready;await flush();
    await click('[data-prp-settings-toggle]');
    await click('[data-prs-sign="s1"]');
    expect([...q('[data-prs-sign-form] select').options].map(option=>option.value)).toEqual(['','2026-03','2026-02']);
    expect([...host.querySelectorAll('[data-prs-sign-form] input')].map(input=>input.value)).toEqual(['','']);
    await type('[data-prs-sign-form] [name="accountant"]','Cabinet Test');await type('[data-prs-sign-form] [name="date"]','2026-04-10','change');await type('[data-prs-sign-form] [name="month"]','2026-03','change');
    await submit('[data-prs-sign-form]');
    expect(calls('sign_off')).toEqual([{operation:'sign_off',version:'s0',id:'s1',accountant:'Cabinet Test',date:'2026-04-10',month:'2026-03'}]);
    expect(q('.prs-accord').textContent).toContain('Approuvés par Cabinet Test le 10 avril 2026, mois de test : mars 2026.');
    confirm.mockResolvedValueOnce(false);await click('[data-prs-withdraw]');
    expect(calls('withdraw_sign_off')).toEqual([]);
    await click('[data-prs-withdraw]');
    expect(calls('withdraw_sign_off')).toEqual([{operation:'withdraw_sign_off',version:'s2',id:'s1'}]);
    expect(q('[data-prs-sign="s1"]')).not.toBeNull();
  });
});
