// « Coûts & publicités » (#651): the production costs page in CRM Next, over its unchanged dashboard_* actions. The
// figures come from the server; administrators edit the dollar cost and the spend; periods are kept on this device.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const settings=(rate=10.2,extra={})=>({today:'2026-12-09',current:{effective_date:'2026-12-01',rate},version:'v'+rate,
  history:[{effective_date:'2026-12-01',rate,initial_rate:null},{effective_date:'2026-11-01',rate:10,initial_rate:9.8}],...extra});
const cpl=()=>({currency:'MAD',overall:{spend:2016,currency:'MAD',spend_by_currency:{MAD:2016},leads:20,cpl:100.8,visitors:900,cpv:2.24,purchases:6,cpp:336,clients:4,cost_per_client:504,traffic:{message:'Visiteurs GA4 partiels.'}},
  platforms:[{platform:'meta',label:'Meta Ads',spend:2016,currency:'MAD',spend_by_currency:{MAD:2016},leads:20,cpl:100.8}],
  campaigns:[{campaign:'test_ramadan',platform_label:'Meta Ads',spend:1200,currency:'MAD',spend_by_currency:{MAD:1200},leads:12,cpl:100}]});
const row=(id,extra={})=>({id,platform:'meta',platform_label:'Meta Ads',campaign:'test_'+id,spend_date:'2026-12-0'+id,amount:100*id,currency:'MAD',note:'',source:'manual',reporting_amount:100*id,reporting_currency:'MAD',usd_mad_rate:null,...extra});
const funnelRow=extra=>({visitors:900,views:540,clicks:72,leads:25,paid:6,received:15000,paid_rate:.24,median_hours:.5,...extra});
const returnsData=()=>({start:'2026-09-11',end:'2026-12-09',currency:'MAD',provisional:true,web:{status:'ready',measured_from:{views:'2026-10-30'}},ledger_other_currencies:0,
  overall:funnelRow({visitors:2500,leads:65,paid:17}),ads:funnelRow({spend:2016,currency:'MAD',spend_by_currency:{MAD:2016},cost_per_paid:336,roas:7.44}),
  channels:[{...funnelRow({visitors:1200}),key:'organic',label:'Recherche naturelle'}],
  campaigns:[{...funnelRow({visitors:300}),key:'campaign:test_ramadan',campaign:'test_ramadan',platform_label:'Meta Ads',spend:1200,currency:'MAD',spend_by_currency:{MAD:1200},cpl:100,cost_per_paid:400,roas:2.5}]});

let host,page,data,notice,confirm;
function load(){window.eval(read('ad-costs-campaigns.js'));window.eval(read('ad-costs-data.js'));window.eval(read('ad-costs-page.js'));}
function fake(){
  const real=window.TriplanNextAdCosts;
  return {...real,rate:jest.fn(async()=>settings()),saveRate:jest.fn(async rate=>settings(Number(rate),{current:{effective_date:'2026-12-09',rate:Number(rate)}})),
    cpl:jest.fn(async()=>cpl()),returns:jest.fn(async()=>returnsData()),spend:jest.fn(async()=>({rows:[row(3,{source:'api',campaign:'test_meta',amount:80,currency:'USD',reporting_amount:816,usd_mad_rate:10.2}),row(2),row(1)],platforms:{meta:'Meta Ads',google:'Google Ads'}})),
    saveSpend:jest.fn(async()=>({id:9})),deleteSpend:jest.fn(async()=>({})),syncMeta:jest.fn(async()=>({ok:true,message:'2 ligne(s) synchronisee(s).'}))};
}
async function mount(options={}){page=window.PrototypeAdCostsPage.mount(host,{data,notice,confirm,canEdit:true,today:'2026-12-09',dashboardUrl:'/CRM/dashboard-marketing',destinations:[{value:101,label:'Test — Toubkal'}],...options});await page.ready;await flush();}
const block=key=>host.querySelector('[data-ad-costs-block="'+key+'"]');
const text=node=>node.textContent.replace(/\s+/g,' ').trim();
beforeEach(()=>{
  document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('main');localStorage.clear();
  Element.prototype.scrollIntoView=jest.fn();window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanNextFormat={date:value=>value.split('-').reverse().join('/')};
  load();data=fake();notice=jest.fn();confirm=jest.fn(async()=>true);
});
afterEach(()=>{page?.destroy();page=null;for(const name of ['TriplanNextAdCosts','PrototypeAdCostsPage'])delete window[name];});

describe('the data source',()=>{
  test('calls the production actions with the CRM Next nonce; manual spend is in MAD',async()=>{
    const bodies=[];window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
    window.fetch=jest.fn(async(_url,{body})=>{bodies.push(Object.fromEntries(body));return {ok:true,status:200,json:async()=>({success:true,data:{}})};});
    const api=window.TriplanNextAdCosts;
    await api.cpl('2026-12-01','2026-12-09');await api.returns('2026-09-11','2026-12-09',101);await api.saveRate('10.5','v1');
    await api.saveSpend({id:'',platform:'meta',campaign:'x',spend_date:'2026-12-05',amount:'300',note:''});await api.deleteSpend(4);await api.syncMeta();
    expect(bodies).toEqual([{start:'2026-12-01',end:'2026-12-09',action:'dashboard_cpl',nonce:'n0nce'},{start:'2026-09-11',end:'2026-12-09',destination:'101',action:'dashboard_marketing_returns',nonce:'n0nce'},
      {rate:'10.5',version:'v1',action:'dashboard_ad_rate_save',nonce:'n0nce'},{id:'',platform:'meta',campaign:'x',spend_date:'2026-12-05',amount:'300',note:'',currency:'MAD',action:'dashboard_ad_spend_save',nonce:'n0nce'},
      {id:'4',action:'dashboard_ad_spend_delete',nonce:'n0nce'},{action:'dashboard_meta_ads_sync',nonce:'n0nce'}]);
    // A refused nonce (WordPress answers -1) asks to reload; a server message is kept with its data.
    window.fetch=jest.fn(async()=>({ok:false,status:403,json:async()=>{throw Error('not json');}}));
    await expect(api.rate()).rejects.toThrow('Session expirée. Rechargez la page.');
    window.fetch=jest.fn(async()=>({ok:false,status:409,json:async()=>({success:false,data:{message:'Le coût a été modifié.',settings:{version:'v2'}}})}));
    await expect(api.saveRate('11','v1')).rejects.toMatchObject({message:'Le coût a été modifié.',status:409,data:{settings:{version:'v2'}}});
  });

  test('formats as the classic page: mixed currencies, small shares, ROAS, delays and funnel steps',()=>{
    const {format:F,funnel,notes}=window.TriplanNextAdCosts;
    expect(F.spend({spend:null,spend_by_currency:{MAD:1200,USD:80}})).toBe('1 200 MAD + 80 USD');
    expect([F.unit(null),F.money(100.456,'MAD'),F.exchange(10.25),F.share(.0005),F.share(.24),F.roas(2.5),F.delay(.4),F.delay(30),F.delay(60)])
      .toEqual(['—','100,46 MAD','10,25 MAD','< 0,1 %','24 %','× 2,50','< 1 h','30 h','2,5 j']);
    // A share is only between steps of the same source: no share from the site's clicks to the CRM's requests.
    expect(funnel(funnelRow()).map(step=>[step.key,step.share===null?null:Math.round(step.share*1000)/1000,step.first])).toEqual([['visitors',null,true],['views',.6,false],['clicks',.133,false],['leads',null,true],['paid',.24,false]]);
    expect(notes(returnsData())).toEqual(['Demandes reçues sur la période, avec leurs paiements à ce jour. Encaissé : paiements enregistrés à ce jour, surtout des avances.',
      'Période récente : des demandes peuvent encore payer, chiffres provisoires.','Consultations mesurées depuis le 30/10/2026.','Étapes du site par canal : classement de Google Analytics.']);
  });
});

describe('the page',()=>{
  test('shows the four classic blocks with the server figures; Meta rows have a badge, manual ones actions',async()=>{
    await mount();
    expect([...host.querySelectorAll('.ad-costs-block h2')].map(node=>node.textContent)).toEqual(['Coût d’acquisition du dollar','Coût par lead','Rentabilité des campagnes','Dépenses publicitaires']);
    expect(host.querySelector('.ad-costs-back').getAttribute('href')).toBe('/CRM/dashboard-marketing');
    expect(text(host.querySelector('.ad-costs-rate-current'))).toBe('1 USD = 10,2 MAD · Depuis le 01/12/2026');
    expect([...host.querySelectorAll('.ad-costs-history li')].map(text)).toEqual(['Depuis le 01/12/202610,2 MAD / USD','Depuis le 01/11/2026 · dates antérieures : 9,8 MAD / USD10 MAD / USD']);
    expect([...block('cpl').querySelectorAll('.dashboard-metric')].map(node=>[...node.children].map(text).join('|'))).toEqual(['Dépense totale|2 016 MAD','Coût par visiteur|2,24 MAD','Coût par lead|100,8 MAD','Leads|20','Clients|4|Leads reçus et payés','Coût par client|504 MAD']);
    expect(text(block('cpl'))).toContain('Visiteurs GA4 partiels.');expect(text(block('cpl'))).toContain('Événements Meta Purchase : 6 · Coût par événement : 336 MAD');
    expect([...block('returns').querySelectorAll('.dashboard-metric strong')].map(text)).toEqual(['6','336 MAD','15 000 MAD','× 7,44','24 %','< 1 h']);
    expect([...block('returns').querySelectorAll('tfoot th')].map(text)).toEqual(['Toutes les campagnes','Toutes les demandes']);
    expect(block('returns').querySelectorAll('#ad-costs-returns-campaigns ~ .ad-costs-scroll thead th')).toHaveLength(13);
    const rows=[...block('spend').querySelectorAll('tbody tr')];
    expect([...rows[0].children].map(text)).toEqual(['03/12/2026','Meta Ads','test_meta','816 MAD80 USD × 10,2','Meta']);
    expect(rows[0].querySelector('button')).toBeNull();expect(rows[1].querySelectorAll('[data-spend-edit="2"],[data-spend-delete="2"]')).toHaveLength(2);
    expect(data.cpl).toHaveBeenCalledWith('2026-12-01','2026-12-09',expect.any(AbortSignal));expect(data.returns).toHaveBeenCalledWith('2026-09-11','2026-12-09','0',expect.any(AbortSignal));
  });

  test('without the administrator right, everything reads and nothing edits',async()=>{
    await mount({canEdit:false});
    expect(host.querySelectorAll('[name="rate"],[data-spend-form],[data-ad-costs-sync],[data-spend-edit],[data-spend-delete]')).toHaveLength(0);
    expect(text(host.querySelector('.ad-costs-rate-current'))).toBe('1 USD = 10,2 MAD · Depuis le 01/12/2026');
    expect(block('spend').querySelectorAll('tbody tr')).toHaveLength(3);
  });

  test('the dollar cost: checked before sending, saved with its version, a conflict brings the saved cost back',async()=>{
    await mount();
    const submit=async value=>{const input=host.querySelector('[name="rate"]');input.value=value;host.querySelector('[data-rate-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
    await submit('0');
    expect(data.saveRate).not.toHaveBeenCalled();expect(text(host.querySelector('#ad-costs-rate-error'))).toBe('Saisissez un coût supérieur à 0, avec 4 décimales maximum.');
    expect(host.querySelector('[name="rate"]').value).toBe('0');
    data.cpl.mockClear();data.returns.mockClear();data.spend.mockClear();
    await submit('10,5');
    expect(data.saveRate).toHaveBeenCalledWith('10.5','v10.2');expect(notice).toHaveBeenCalledWith('Coût enregistré à partir du 09/12/2026.');
    expect(text(host.querySelector('.ad-costs-rate-current'))).toBe('1 USD = 10,5 MAD · Depuis le 09/12/2026');
    expect([data.cpl,data.returns,data.spend].map(fn=>fn.mock.calls.length)).toEqual([1,1,1]);
    data.saveRate.mockRejectedValueOnce(Object.assign(Error('Le coût a été modifié depuis l’ouverture. Vérifiez la valeur actualisée puis réessayez.'),{status:409,data:{settings:settings(10.7)}}));
    await submit('11');
    expect(host.querySelector('[name="rate"]').value).toBe('10,7');expect(host.querySelector('#ad-costs-rate-error').hidden).toBe(false);
    // A value being typed survives a reread.
    host.querySelector('[name="rate"]').value='12';await page.reload();await flush();expect(host.querySelector('[name="rate"]').value).toBe('12');
  });

  test('the spend: required fields, add, edit and delete after confirmation, each refreshing the figures',async()=>{
    await mount();
    const form=host.querySelector('[data-spend-form]'),send=async()=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
    await send();
    expect(data.saveSpend).not.toHaveBeenCalled();expect(text(form.querySelector('[data-spend-error]'))).toBe('Plateforme, date et montant requis.');
    Object.assign(form.elements.campaign,{value:'test_new'});form.elements.spend_date.value='2026-12-05';form.elements.amount.value='300';
    data.cpl.mockClear();await send();
    expect(data.saveSpend).toHaveBeenLastCalledWith({platform:'meta',campaign:'test_new',spend_date:'2026-12-05',amount:'300',note:'',id:''});
    expect(notice).toHaveBeenLastCalledWith('Dépense enregistrée.');expect(data.cpl).toHaveBeenCalledTimes(1);expect(form.elements.amount.value).toBe('');
    host.querySelector('[data-spend-edit="2"]').click();
    expect([form.elements.campaign.value,form.elements.spend_date.value,form.elements.amount.value,form.querySelector('[data-spend-submit]').textContent,form.querySelector('[data-spend-cancel]').hidden]).toEqual(['test_2','2026-12-02','200','Mettre à jour',false]);
    form.elements.amount.value='250';await send();
    expect(data.saveSpend).toHaveBeenLastCalledWith(expect.objectContaining({id:2,amount:'250'}));expect(notice).toHaveBeenLastCalledWith('Dépense mise à jour.');
    expect(form.querySelector('[data-spend-submit]').textContent).toBe('Ajouter');
    confirm.mockResolvedValueOnce(false);host.querySelector('[data-spend-delete="1"]').click();await flush();
    expect(confirm).toHaveBeenLastCalledWith({title:'Supprimer cette dépense ?',message:'01/12/2026 · Meta Ads · test_1 · 100 MAD',confirmLabel:'Supprimer',danger:true});expect(data.deleteSpend).not.toHaveBeenCalled();
    host.querySelector('[data-spend-delete="1"]').click();await flush();
    expect(data.deleteSpend).toHaveBeenCalledWith(1);expect(notice).toHaveBeenLastCalledWith('Dépense supprimée.');
  });

  test('the Meta sync reports the server message and refreshes the figures',async()=>{
    await mount();data.spend.mockClear();
    host.querySelector('[data-ad-costs-sync]').click();
    expect(host.querySelector('[data-ad-costs-sync]').disabled).toBe(true);expect(host.querySelector('[data-sync-status]').textContent).toBe('Synchronisation…');
    await flush();
    expect(host.querySelector('[data-sync-status]').textContent).toBe('2 ligne(s) synchronisee(s).');expect(data.spend).toHaveBeenCalledTimes(1);
    data.syncMeta.mockRejectedValueOnce(Error('Token Meta manquant.'));host.querySelector('[data-ad-costs-sync]').click();await flush();
    expect(host.querySelector('[data-sync-status]').textContent).toBe('Token Meta manquant.');expect(host.querySelector('[data-ad-costs-sync]').disabled).toBe(false);
  });

  test('destination and funnel view: the destination rereads, the view only redraws; both stay on this device',async()=>{
    await mount();data.returns.mockClear();
    const destination=host.querySelector('[name="returns-destination"]');destination.value='101';destination.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(data.returns).toHaveBeenCalledWith('2026-09-11','2026-12-09','101',expect.any(AbortSignal));
    const view=host.querySelector('[name="returns-view"]');
    expect([...view.querySelectorAll('optgroup')].map(group=>group.label)).toEqual(['Canal','Campagne']);
    view.value='organic';view.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(data.returns).toHaveBeenCalledTimes(1);expect(host.querySelector('.ad-costs-step strong').textContent).toBe('1 200');
    expect(JSON.parse(localStorage.getItem('crm-next-ad-costs')).returns).toEqual({start:'2026-09-11',end:'2026-12-09',destination:'101',view:'organic'});
    page.destroy();page=null;data.returns.mockClear();await mount();
    expect(data.returns).toHaveBeenCalledWith('2026-09-11','2026-12-09','101',expect.any(AbortSignal));expect(host.querySelector('[name="returns-view"]').value).toBe('organic');
  });

  test('a failed block offers its own retry; the others still show',async()=>{
    data.cpl.mockRejectedValueOnce(Error('down'));await mount();
    expect(text(block('cpl').querySelector('[role="alert"]'))).toBe('Données indisponibles. Réessayez avec le sélecteur de période.Réessayer');
    expect(block('returns').querySelectorAll('.dashboard-metric')).toHaveLength(6);
    block('cpl').querySelector('[data-ad-costs-retry="cpl"]').click();await flush();
    expect(block('cpl').querySelectorAll('.dashboard-metric')).toHaveLength(6);
  });
});

describe('campaign arrival and requested destinations (#1238)',()=>{
  test('each campaign shows how its leads arrived and opens the destinations they asked for',async()=>{
    data.cpl.mockImplementation(async()=>({...cpl(),campaigns:[
      {campaign:'IMSFRANE | LEADGEN - 2027',platform_label:'Meta Ads',spend:1090,currency:'MAD',spend_by_currency:{MAD:1090},leads:4,cpl:272.5,on_ad:1,later:3,
        products:[{type:'destination',id:11,title:'Cathédrale d’Imsfrane & Bin El Ouidane',label:'Cathédrale d’Imsfrane'}],needs_product:false,destination_id:11,destination_ids:[11],destination:'Cathédrale d’Imsfrane',same_destination:2,destinations:[
          {id:11,title:'Cathédrale d’Imsfrane & Bin El Ouidane',label:'Cathédrale d’Imsfrane',leads:2},{id:12,title:'Imilchil',label:'Imilchil',leads:1},{id:0,title:'Sans destination',label:'Sans destination',leads:1}]},
      {campaign:'RAMADAN <b>',platform_label:'Meta Ads',spend:100,currency:'MAD',spend_by_currency:{MAD:100},leads:2,cpl:50,on_ad:2,later:0,
        products:[],needs_product:true,destination_id:0,destination_ids:[],destination:'',same_destination:null,destinations:[{id:12,title:'Imilchil',label:'Imilchil',leads:2}]},
      {campaign:'TIDGHINE | LEADGEN',platform_label:'Meta Ads',spend:0,currency:'MAD',spend_by_currency:{MAD:0},leads:0,cpl:null,on_ad:0,later:0,destination_id:15,destination:'Tidghine',same_destination:0,destinations:[]}]}));
    await mount();
    const table=block('cpl').querySelector('#ad-costs-campaigns').parentElement;
    expect([...table.querySelectorAll('thead th')].map(text)).toEqual(['Campagne','Produit','Plateforme','Dépense','Leads (voyageurs)','Réservations','Réservations Meta (clic 7 j)','Arrivée','Même destination','CPL']);
    const rows=[...table.querySelectorAll('tbody > tr')];
    expect(rows).toHaveLength(5);
    expect(rows[0].querySelector('.ad-costs-split > span').style.width).toBe('25%');
    expect(text(rows[0].querySelector('.ad-costs-arrival .sr-only'))).toBe('1 sur la pub, 3 revenus plus tard');
    const toggle=rows[0].querySelector('[data-cpl-destinations]');
    expect(text(toggle)).toBe('2 sur 4 : voir les destinations demandées');
    expect(rows[1].hidden).toBe(true);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');expect(rows[1].hidden).toBe(false);
    expect([...rows[1].querySelectorAll('li')].map(text)).toEqual(['Cathédrale d’Imsfrane (destination de la campagne) 2','Imilchil 1','Sans destination 1']);
    expect(rows[1].querySelector('li:not(.neutral)').title).toBe('Cathédrale d’Imsfrane & Bin El Ouidane');
    toggle.click();expect(rows[1].hidden).toBe(true);
    expect(text(rows[2].children[0])).toBe('RAMADAN <b>');
    expect(text(rows[2].querySelector('[data-cpl-destinations]'))).toBe('Voir les destinations demandées');
    rows[2].querySelector('[data-cpl-destinations]').click();
    expect(text(rows[3].querySelector('.ad-costs-destinations-label'))).toBe('Destinations demandées');
    expect([...rows[3].querySelectorAll('li')].map(text)).toEqual(['Imilchil 2']);
    expect([5,6,7,8,9].map(i=>text(rows[4].children[i]))).toEqual(['0','—','—','—','—']);
    expect(rows[1].cells[0].colSpan).toBe(10);
    expect(text(block('cpl').querySelector('.ad-costs-legend'))).toContain('Revenus plus tard');
  });

  test('the costs page says above the campaigns when Meta was last read (#1534)',async()=>{
    data.cpl.mockImplementation(async()=>({...cpl(),meta_updated:'Meta : mis à jour à 15:02 · dépense du jour partielle'}));
    await mount();
    const updated=block('cpl').querySelector('.ad-costs-remark');
    expect(text(updated)).toBe('Meta : mis à jour à 15:02 · dépense du jour partielle');
    expect([updated.parentElement.previousElementSibling.id,updated.parentElement.nextElementSibling.className]).toEqual(['ad-costs-campaigns','ad-costs-scroll']);
  });
});

test('« À associer » stays pressed when the figures are read again; only administrators get « Associer » (#1601)',async()=>{
  const campaigns=[{campaign:'GRAND NORD 1 - 2026',campaign_id:'121',platform:'meta',platform_label:'Meta Ads',spend:200,currency:'MAD',leads:0,products:[],needs_product:true,same_destination:null,destinations:[]}];
  data.cpl.mockImplementation(async()=>({...cpl(),campaigns}));await mount();
  const filter=()=>block('cpl').querySelector('[data-campaigns-todo]');
  expect(block('cpl').querySelector('[data-campaign-products="meta|121"]').textContent).toContain('Associer');
  filter().click();expect(filter().closest('.ad-costs-table').classList.contains('is-todo')).toBe(true);
  await page.reload();await flush();expect(filter().getAttribute('aria-pressed')).toBe('true');expect(filter().closest('.ad-costs-table').classList.contains('is-todo')).toBe(true);
  page.destroy();await mount({canEdit:false});expect(block('cpl').querySelector('[data-campaign-products]')).toBeNull();expect(block('cpl').querySelector('.ad-costs-product .badge').textContent).toBe('À associer');
});
