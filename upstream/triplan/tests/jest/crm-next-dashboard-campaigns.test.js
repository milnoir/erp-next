/* Marketing dashboard « Campagnes » block (#1238): Triplan's renderer for kind « campaigns » (ad-costs-campaigns.js),
   drawn by the dashboards module through hook dashboardRenderers (its contract: crm-next-dashboards-live.test). */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const helpers={id:'mkt_campaigns',title:'Campagnes',esc,t:text=>text,number:String,date:String,empty:(title,detail)=>`<div class="dashboard-empty"><strong>${esc(title)}</strong><span>${esc(detail)}</span></div>`};
const imilchil={campaign:'IMILCHIL | LEADGEN - 2027',campaign_id:'120',platform:'meta',platform_label:'Meta',spend:1310,currency:'MAD',leads:6,bookings:4,meta_bookings:9,cpl:218.33,cpl_low_sample:false,on_ad:2,later:4,destination_id:12,destination:'Imilchil',same_destination:5,
  destinations:[{id:12,title:'Imilchil : Lacs Isly & Tislit',label:'Imilchil',leads:5},{id:14,title:'Toubkal',label:'Toubkal',leads:1}]};
const unknown={campaign:'GRAND NORD 1 - 2026',campaign_id:'121',platform:'meta',platform_label:'Meta',spend:200,currency:'MAD',leads:1,bookings:1,meta_bookings:0,cpl:200,cpl_low_sample:true,on_ad:1,later:0,destination_id:0,destination:'',same_destination:null,destinations:[{id:0,title:'Sans destination',label:'Sans destination',leads:1}]};
let renderer;
beforeEach(()=>{window.CrmNextHooks.provide('dashboardRenderers',undefined);window.eval(read('ad-costs-campaigns.js'));renderer=window.CrmNextHooks.get('dashboardRenderers').campaigns;document.body.innerHTML='<div class="dashboard-block-content"></div>';});
const content=()=>document.querySelector('.dashboard-block-content');
const paint=rows=>{content().innerHTML=renderer.html({kind:'campaigns',currency:'MAD',rows},helpers);return renderer.bind(content(),{id:'mkt_campaigns'});};

test('draws the costs page campaign table: arrival, same destination and CPL',()=>{
  paint([imilchil,unknown]);
  expect([...content().querySelectorAll('thead th')].map(th=>th.textContent)).toEqual(['Campagne','Plateforme','Dépense','Leads (voyageurs)','Réservations','Réservations Meta (clic 7 j)','Arrivée','Même destination','CPL']);
  expect(content().querySelector('[role=region]').getAttribute('aria-label')).toBe('Campagnes');
  const first=content().querySelector('tbody tr');
  expect([...first.cells].map(cell=>cell.textContent.replace(/\s+/g,' ').trim())).toEqual(['IMILCHIL | LEADGEN - 2027','Meta','1 310 MAD','6','4','9',
    '2 + 42 sur la pub, 4 revenus plus tard','5 sur 6 : voir les destinations demandées','218,33 MAD']);
  expect(first.querySelector('.ad-costs-split > span').style.width).toBe('33%');
  expect(content().querySelectorAll('.ad-costs-dest-toggle')[1].textContent).toContain('Non reconnue');
  expect(content().querySelector('.ad-costs-legend').textContent).toContain('Revenus plus tard');
});

test('« Même destination » opens its row, stays open across repaints, and the cleanup removes the listener',()=>{
  let cleanup=paint([imilchil,unknown]);const toggle=()=>content().querySelector('[data-cpl-destinations="120"]'),row=()=>content().querySelector('#'+toggle().getAttribute('aria-controls'));
  expect(row().hidden).toBe(true);toggle().click();expect(toggle().getAttribute('aria-expanded')).toBe('true');expect(row().hidden).toBe(false);
  const chips=[...row().querySelectorAll('li')];expect(chips.map(li=>li.className)).toEqual(['badge','badge neutral']);expect(chips[0].title).toBe('Imilchil : Lacs Isly & Tislit');
  expect(chips[0].textContent).toContain('(destination de la campagne)');
  cleanup();cleanup=paint([unknown,imilchil]);expect(toggle().getAttribute('aria-expanded')).toBe('true');expect(row().hidden).toBe(false);
  expect(content().querySelector('[data-cpl-destinations="121"]').getAttribute('aria-expanded')).toBe('false');
  toggle().click();expect(row().hidden).toBe(true);cleanup();
  const button=toggle();button.click();expect(button.getAttribute('aria-expanded')).toBe('false');
});

test('compares with Meta, marks small samples and unknown figures, says when Meta was read (#1534)',()=>{
  const cells=row=>[...row.cells].map(cell=>cell.textContent.replace(/\s+/g,' ').trim());
  paint([imilchil,unknown]);let rows=content().querySelectorAll('tbody > tr:not(.ad-costs-destinations)');
  expect(rows[0].querySelector('.ad-costs-low')).toBeNull();expect(cells(rows[1])[5]).toBe('0');
  expect(rows[1].cells[8].className).toBe('ad-costs-low');expect(rows[1].cells[8].querySelector('small').textContent).toBe('trop peu de leads');expect(cells(rows[1])[8]).toContain('200 MAD');
  expect(content().querySelector('.ad-costs-remark')).toBeNull();

  const google={...unknown,campaign:'SEARCH',campaign_id:'122',platform:'google',meta_bookings:null};
  paint([google]);expect(content().querySelector('.ad-costs-remark')).toBeNull();
  content().innerHTML=renderer.html({currency:'MAD',rows:[{...imilchil,meta_bookings:null}],meta_updated:'Meta : mis à jour à 15:02 · dépense du jour partielle'},helpers);
  rows=content().querySelectorAll('tbody > tr');expect(cells(rows[0])[5]).toBe('—');
  expect([...content().querySelectorAll('.ad-costs-remark')].map(p=>p.textContent)).toEqual(['Meta : mis à jour à 15:02 · dépense du jour partielle','« — » : réservations Meta non relevées sur toute la période.']);
  expect(content().querySelector('.ad-costs-remark').nextElementSibling.className).toBe('ad-costs-scroll');
});

test('the help on the CRM and Meta difference stays open across repaints',()=>{
  const help=()=>content().querySelector('.ad-costs-help');
  let cleanup=paint([imilchil]);expect(help().open).toBe(false);expect(help().querySelectorAll('li')).toHaveLength(3);
  help().querySelector('summary').click();cleanup();
  cleanup=paint([imilchil]);expect(help().open).toBe(true);help().querySelector('summary').click();cleanup();
  paint([imilchil])();expect(help().open).toBe(false);
});

test('a period without campaigns shows the module empty state',()=>{
  paint([]);expect(content().querySelector('.dashboard-empty strong').textContent).toBe('Aucune campagne sur cette période');expect(content().querySelector('table')).toBeNull();
});
