// « RH › Paie des voyages » (#1371): the page shows the server's amounts as they come, switches months, and saves only the
// changed settings against their version. Synthetic people and amounts only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};

const line=(id,nom,role,contrat,tarif,paie,commission,total,alertes=[])=>({user_id:id,nom,role,contrat,paye_au_voyage:contrat==='freelance',unites:2,tarif,
  source_tarif:tarif?'personnel':null,paie_voyage:paie,commission,total,statut:'en_attente',alertes});
const month={mois:'2027-03',reglages:{commission_rate:'10.00'},totaux:{voyages:1,en_attente:1,paie_voyage:'1500.00',commission:'200.00',total:'1700.00'},voyages:[{
  edition_id:720,nom:'Ali <Test> - Merzouga',prive:false,destination:{id:31,nom:'Merzouga'},date_depart:'2027-03-05',date_retour:'2027-03-07',mois:'2027-03',nuits:2,unites:2,
  bilan:'soumis',statut:'en_attente',terrain:true,tarif_destination:null,
  commission:{taux:'10.00',marge:'2000.00',montant:'200.00',parts:2,part:'100.00',activites:4,sans_prix_achat:[{lead_id:61,client:'Karim',activite:'Chameau',prix:'300.00',id:'c1'}]},
  lignes:[line(21,'Ali Test','accompagnateur','freelance','400.00','800.00','100.00','900.00'),line(22,'Sara Test','accompagnateur','cdi',null,null,'100.00','100.00'),
    line(24,'Nour Test','accompagnateur',null,null,null,'0.00','0.00',['contrat_manquant']),line(23,'Omar Test','reperage','freelance','350.00','700.00','0.00','700.00')],
  total:'1700.00',alertes:['activites_sans_prix_achat','planning_brouillon']}]};
const settings=(rate='10.00',version='v1')=>({commission_rate:rate,updated_at:'',updated_by:'Nadia Admin',version,
  destinations:[{id:31,nom:'Merzouga',tarif:null,publie:true},{id:32,nom:'Ifrane',tarif:'500.00',publie:false}]});

describe('Trip pay page',()=>{
  let host,controller,transport,notice;
  const q=selector=>host.querySelector(selector),text=()=>host.textContent.replace(/\s+/g,' ');
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation);
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  beforeEach(async()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('trip-pay-page.js'));
    transport={read:jest.fn(async(action,values)=>{
      expect(action).toBe('triplan_next_trip_pay');
      if(values.operation==='month')return values.month==='2027-03'?JSON.parse(JSON.stringify(month)):{mois:values.month,voyages:[],reglages:{commission_rate:'10.00'},totaux:{voyages:0,en_attente:0,paie_voyage:'0.00',commission:'0.00',total:'0.00'}};
      if(values.operation==='settings')return settings();
      if(values.operation==='save_settings'){if(values.version!=='v1')throw Object.assign(Error('Les réglages ont changé.'),{status:409});return settings('12.50','v2');}
      throw Error('unexpected');
    })};
    notice=jest.fn();
    controller=window.TriplanNextTripPay.mount(host,{transport,notice,month:'2027-03'});await controller.ready;await flush();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextTripPay;});

  test('shows each line as the server computed it, escaped, with its alerts',()=>{
    expect(calls('month')[0][1]).toEqual({operation:'month',month:'2027-03'});
    expect(q('h2#tpp-trip-720').innerHTML).toBe('Ali &lt;Test&gt; - Merzouga');
    const rows=[...host.querySelectorAll('.tpp-table tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent.replace(/\s+/g,' ').trim()).join(' | '));
    expect(rows[0]).toBe('Ali Test | Accompagnateur | Freelance | 2 | 400,00 MADTarif personnel | 800,00 MAD | 100,00 MAD | 900,00 MAD');
    expect(rows[1]).toContain('Salarié');
    expect(rows[2]).toBe('Nour TestContrat à renseigner | Accompagnateur | — | — | — | — | 0,00 MAD | 0,00 MAD');
    expect(rows[3]).toBe('Omar Test | Repérage | Freelance | 2 | 350,00 MADTarif personnel | 700,00 MAD | Aucune | 700,00 MAD');
    expect(text()).toContain('1 activité sans prix d’achat : hors commission.');
    expect(text()).toContain('Planning de l’équipe en brouillon.');
    expect(text()).toContain('En attente');
  });

  test('the month switcher reads the next month and shows an empty state',async()=>{
    q('[data-tpp-month="1"]').click();await flush();
    expect(calls('month').at(-1)[1].month).toBe('2027-04');
    expect(text()).toContain('Aucun voyage avec une équipe parti en avril 2027.');
    expect(new URL(location.href).searchParams.get('month')).toBe('2027-04');
  });

  test('settings save only what changed, with the version, then reload the month',async()=>{
    q('[data-tpp-settings]').click();await flush();
    expect(q('[data-tpp-settings]').getAttribute('aria-expanded')).toBe('true');
    await type(q('[name="commission_rate"]'),'12,5');
    await type(q('[data-tpp-dest="31"]'),'450');
    q('[data-tpp-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    const save=calls('save_settings')[0][1];
    expect(JSON.parse(save.values)).toEqual({commission_rate:'12,5',destination_rates:{31:'450'}});
    expect(save.version).toBe('v1');
    expect(notice).toHaveBeenCalledWith('Réglages enregistrés.');
    expect(q('[name="commission_rate"]').value).toBe('12.50');
    expect(calls('month').length).toBe(2);
  });

  test('a stale save keeps the drafts and offers to reload the settings',async()=>{
    q('[data-tpp-settings]').click();await flush();
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(Error('Les réglages ont changé. Rechargez-les avant d’enregistrer.'),{status:409});});
    await type(q('[name="commission_rate"]'),'20');
    q('[data-tpp-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(q('[data-tpp-save-error]').hidden).toBe(false);
    expect(q('[data-tpp-save-error]').textContent).toContain('Les réglages ont changé.');
    expect(q('[name="commission_rate"]').value).toBe('20');
    q('[data-tpp-save-error] [data-tpp-settings-retry]').click();await flush();
    expect(q('[name="commission_rate"]').value).toBe('10.00');
  });
});
