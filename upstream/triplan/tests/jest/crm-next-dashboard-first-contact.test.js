/* Marketing dashboard « Délai entre le premier contact et la réservation » block (#1588): Triplan's renderer for kind
   « first_contact » (first-contact-block.js), around the chart the dashboards module draws (crm-next-dashboard-charts.test). */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const helpers={id:'mkt_first_contact',title:'Délai entre le premier contact et la réservation',esc,t:text=>text,number:String,date:value=>value.split('-').reverse().join('/'),empty:title=>`<div class="dashboard-empty"><strong>${esc(title)}</strong></div>`};
// The real bookings of 15–21 December 2026.
const LABELS=['Moins d’1 h','1–24 h','1–2 jours','2–4 jours','4–7 jours','7–14 jours','14–30 jours','Plus de 30 jours','Avant le 1er déc. 2026, sans date'];
const report=patch=>({kind:'first_contact',counted_from:'2026-12-15',limited:false,bars:[31,14,9,15,8,21,7,0,16].map((count,index)=>({key:String(index),label:LABELS[index],count,later:index>4})),
  total:121,within:77,later:44,within_rate:64,later_rate:36,no_first_contact:1,chart:{datasets:[{label:'Dans les 7 jours',color:1},{label:'Plus tard',color:2}]},...patch});
const campaigns={html(){}};
let renderer;
beforeEach(()=>{window.CrmNextDashboardCharts={palette:['#000000','#111111','#222222']};window.CrmNextHooks.provide('dashboardRenderers',{campaigns});window.eval(read('first-contact-block.js'));renderer=window.CrmNextHooks.get('dashboardRenderers').first_contact;document.body.innerHTML='<div class="dashboard-block-content"></div>';});
afterEach(()=>{delete window.CrmNextDashboardCharts;window.CrmNextHooks.provide('dashboardRenderers',undefined);});
const content=()=>document.querySelector('.dashboard-block-content'),text=node=>node.textContent.replace(/\s+/g,' ').trim();
const paint=payload=>{content().innerHTML=renderer.html(payload,helpers);return renderer.bind(content(),{id:'mkt_first_contact',payload});};

test('keeps the « Campagnes » renderer and names both colours beside their share',()=>{
  expect(window.CrmNextHooks.get('dashboardRenderers').campaigns).toBe(campaigns);paint(report());
  const shares=[...content().querySelectorAll('.first-contact-shares li')];expect(shares.map(text)).toEqual(['Dans les 7 jours 64 % 77 réservations','Plus tard 36 % 44 réservations']);
  expect(shares.map(li=>li.querySelector('.ad-costs-key').style.background)).toEqual(['rgb(17, 17, 17)','rgb(34, 34, 34)']);
});

test('gives the module a canvas as a direct child, with the same figures in a table',()=>{
  paint(report());const canvas=content().querySelector(':scope > .dashboard-chart > canvas');
  const table=document.getElementById(canvas.getAttribute('aria-describedby'));expect([...table.querySelectorAll('tbody tr')].map(row=>[...row.cells].map(text))).toEqual(LABELS.map((label,index)=>[label,String([31,14,9,15,8,21,7,0,16][index])]));
});

test('says what is left out, when the period is cut at 15 December and that a new device is a new contact',()=>{
  paint(report({limited:true}));expect(text(content().querySelector('[role=note]'))).toContain('à partir du 15/12/2026 seulement');
  expect(content().textContent).toContain('1 réservation sans premier contact connu');expect(text(content().querySelector('details'))).toMatch(/un seul navigateur, pendant 90 jours au plus.*change d’appareil compte comme un nouveau contact/);
  paint(report({no_first_contact:0}));expect(content().querySelector('.ad-costs-remark')).toBeNull();
});

test('an empty period draws no chart and no invented share',()=>{
  paint(report({total:0,within:0,later:0,within_rate:null,later_rate:null,no_first_contact:0}));
  expect(content().querySelector('.dashboard-chart')).toBeNull();expect(text(content().querySelector('.dashboard-empty'))).toBe('Aucune réservation à afficher sur cette période');
  expect(text(content().querySelector('.first-contact-shares'))).toBe('Dans les 7 jours — 0 réservationPlus tard — 0 réservation');
});

test('the help stays open across a repaint, and the cleanup removes the listener',()=>{
  const help=()=>content().querySelector('details'),flip=open=>{help().open=open;help().dispatchEvent(new Event('toggle'));};
  let cleanup=paint(report());expect(help().open).toBe(false);flip(true);cleanup();cleanup=paint(report());expect(help().open).toBe(true);
  flip(false);cleanup();flip(true);paint(report());expect(help().open).toBe(false);
});
