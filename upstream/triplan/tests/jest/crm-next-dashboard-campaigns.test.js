/* Marketing dashboard « Campagnes » block (#1238): Triplan's renderer for kind « campaigns » (ad-costs-campaigns.js),
   drawn by the dashboards module through hook dashboardRenderers (its contract: crm-next-dashboards-live.test). */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const helpers={id:'mkt_campaigns',title:'Campagnes',esc,t:text=>text,number:String,date:String,empty:(title,detail)=>`<div class="dashboard-empty"><strong>${esc(title)}</strong><span>${esc(detail)}</span></div>`};
const imilchil={campaign:'IMILCHIL | LEADGEN - 2027',campaign_id:'120',platform:'meta',platform_label:'Meta',spend:1310,currency:'MAD',leads:6,bookings:4,meta_bookings:9,cpl:218.33,cpl_low_sample:false,on_ad:2,later:4,products:[{type:'destination',id:12,title:'Imilchil : Lacs Isly & Tislit',label:'Imilchil'}],product_source:'name',needs_product:false,destination_id:12,destination_ids:[12],destination:'Imilchil',same_destination:5,
  destinations:[{id:12,title:'Imilchil : Lacs Isly & Tislit',label:'Imilchil',leads:5},{id:14,title:'Toubkal',label:'Toubkal',leads:1}]};
const unknown={campaign:'GRAND NORD 1 - 2026',campaign_id:'121',platform:'meta',platform_label:'Meta',spend:200,currency:'MAD',leads:1,bookings:1,meta_bookings:0,cpl:200,cpl_low_sample:true,on_ad:1,later:0,products:[],product_source:'',needs_product:true,destination_id:0,destination_ids:[],destination:'',same_destination:null,destinations:[{id:0,title:'Sans destination',label:'Sans destination',leads:1}]};
let renderer;
beforeEach(()=>{window.CrmNextHooks.provide('dashboardRenderers',undefined);window.eval(read('ad-costs-campaigns.js'));renderer=window.CrmNextHooks.get('dashboardRenderers').campaigns;document.body.innerHTML='<div class="dashboard-block-content"></div>';});
const content=()=>document.querySelector('.dashboard-block-content');
const paint=rows=>{const payload={kind:'campaigns',currency:'MAD',rows};content().innerHTML=renderer.html(payload,helpers);return renderer.bind(content(),{id:'mkt_campaigns',payload});};

test('draws the costs page campaign table: arrival, same destination and CPL',()=>{
  paint([imilchil,unknown]);
  expect([...content().querySelectorAll('thead th')].map(th=>th.textContent)).toEqual(['Campagne','Produit','Plateforme','Dépense','Leads (voyageurs)','Réservations','Réservations Meta (clic 7 j)','Arrivée','Même destination','CPL']);
  expect(content().querySelector('[role=region]').getAttribute('aria-label')).toBe('Campagnes');
  const first=content().querySelector('tbody tr');
  expect([...first.cells].map(cell=>cell.textContent.replace(/\s+/g,' ').trim())).toEqual(['IMILCHIL | LEADGEN - 2027','Imilchil : Lacs Isly & Tislit','Meta','1 310 MAD','6','4','9',
    '2 + 42 sur la pub, 4 revenus plus tard','5 sur 6 : voir les destinations demandées','218,33 MAD']);
  expect(first.querySelector('.ad-costs-split > span').style.width).toBe('33%');
  expect(content().querySelectorAll('.ad-costs-dest-toggle')[1].textContent).toBe('Voir les destinations demandées');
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
  expect(rows[0].querySelector('.ad-costs-low')).toBeNull();expect(cells(rows[1])[6]).toBe('0');
  expect(rows[1].cells[9].className).toBe('ad-costs-low');expect(rows[1].cells[9].querySelector('small').textContent).toBe('trop peu de leads');expect(cells(rows[1])[9]).toContain('200 MAD');
  expect(content().querySelector('.ad-costs-remark')).toBeNull();

  const google={...unknown,campaign:'SEARCH',campaign_id:'122',platform:'google',meta_bookings:null};
  paint([google]);expect(content().querySelector('.ad-costs-remark')).toBeNull();
  content().innerHTML=renderer.html({currency:'MAD',rows:[{...imilchil,meta_bookings:null}],meta_updated:'Meta : mis à jour à 15:02 · dépense du jour partielle'},helpers);
  rows=content().querySelectorAll('tbody > tr');expect(cells(rows[0])[6]).toBe('—');
  expect([...content().querySelectorAll('.ad-costs-remark')].map(p=>p.textContent)).toEqual(['Meta : mis à jour à 15:02 · dépense du jour partielle','« — » : réservations Meta non relevées sur toute la période.']);
  expect(content().querySelector('.ad-costs-remark').parentElement.nextElementSibling.className).toBe('ad-costs-scroll');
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

describe('products chosen by hand (#1601)',()=>{
  const none={...unknown,campaign:'RTG/LEADGEN',campaign_id:'122',leads:0,destinations:[],product_source:'manual',needs_product:false};
  const options={groups:[{type:'destination',label:'Voyages de groupe',items:[{value:'destination:12',label:'Imilchil : Lacs Isly & Tislit'},{value:'destination:14',label:'Toubkal'}]},{type:'activite',label:'Activités',items:[{value:'activite:21',label:'Canyoning'}]}],
    families:[{value:'youvip',label:'YouVIP'},{value:'team_building',label:'Business'}],choice:''};
  const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
  let sent,answers,notify;
  beforeEach(()=>{
    // jsdom has no dialog methods.
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
    window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
    notify=jest.fn();window.CrmNextWorkspace={notify};sent=[];answers={options:()=>options,save:()=>({}),dashboard_cpl:()=>({campaigns:[imilchil,none],currency:'MAD',meta_updated:''})};
    window.fetch=jest.fn(async(url,{body})=>{const fields=Object.fromEntries(body);sent.push(fields);const answer=(answers[fields.operation]||answers[fields.action])(fields);
      return answer instanceof Error?{ok:false,status:answer.status,json:async()=>({success:false,data:{message:answer.message}})}:{ok:true,status:200,json:async()=>({success:true,data:answer})};});
  });
  afterEach(()=>{document.querySelectorAll('dialog').forEach(node=>node.remove());for(const name of ['TriplanNextConfig','PrototypeControls','CrmNextWorkspace','fetch'])delete window[name];
    const todo=content().querySelector('[data-campaigns-todo][aria-pressed="true"]');todo?.click();});
  const draw=(rows,extra={})=>{const payload={kind:'campaigns',currency:'MAD',rows,can_associate:true,range:{start:'2026-12-01',end:'2026-12-22'},...extra};content().innerHTML=renderer.html(payload,helpers);return renderer.bind(content(),{id:'mkt_campaigns',payload});};
  const button=id=>content().querySelector(`[data-campaign-products="meta|${id}"]`),dialog=()=>document.querySelector('dialog'),submit=async()=>{dialog().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  const open=async id=>{button(id).focus();button(id).click();await flush();};

  test('a campaign without product is flagged with « Associer », even without lead; only who may choose gets the buttons',()=>{
    const cleanup=draw([{...unknown,leads:0,destinations:[]},imilchil,none]);
    expect(button(121).classList.contains('is-warning')).toBe(true);expect(button(121).textContent).toBe('Associer la campagne GRAND NORD 1 - 2026 à un produit');
    expect(button(120).getAttribute('aria-label')).toBe('Modifier le produit de la campagne IMILCHIL | LEADGEN - 2027');
    expect(button(122).previousElementSibling.textContent).toBe('Aucun produit');
    cleanup();draw([unknown,imilchil],{can_associate:false});
    expect(content().querySelectorAll('[data-campaign-products]')).toHaveLength(0);expect(content().querySelector('.ad-costs-product .badge').textContent).toBe('À associer');
  });

  test('« À associer » counts and keeps what is left, across repaints; with nothing left it says so',()=>{
    let cleanup=draw([unknown,imilchil,none]);const filter=()=>content().querySelector('[data-campaigns-todo]'),table=()=>content().querySelector('.ad-costs-table');
    expect(filter().textContent).toBe('À associer 1');expect(filter().getAttribute('aria-pressed')).toBe('false');
    filter().click();expect([filter().getAttribute('aria-pressed'),table().classList.contains('is-todo')]).toEqual(['true',true]);
    expect([...content().querySelectorAll('tr.ad-costs-campaign')].map(row=>row.classList.contains('is-settled'))).toEqual([false,true,true]);
    expect(content().querySelector('.ad-costs-todo-empty')).toBeNull();
    cleanup();cleanup=draw([imilchil,none]);
    expect(filter().getAttribute('aria-pressed')).toBe('true');expect(filter().textContent).toBe('À associer 0');
    expect(content().querySelector('.ad-costs-todo-empty').textContent).toBe('Chaque campagne a un produit ou « Aucun produit ».');
    filter().click();expect(table().classList.contains('is-todo')).toBe(false);
  });

  test('several products are saved, then the figures are read again and the focus returns to the campaign',async()=>{
    draw([unknown,imilchil]);answers.dashboard_cpl=()=>({campaigns:[{...unknown,needs_product:false,product_source:'manual',products:[{type:'destination',id:12,title:'Imilchil',label:'Imilchil'},{type:'youvip',id:0,title:'YouVIP',label:'YouVIP'}]},imilchil],currency:'MAD',meta_updated:''});
    await open(121);
    expect(sent).toEqual([{operation:'options',platform:'meta',campaign_id:'121',campaign:'GRAND NORD 1 - 2026',action:'triplan_campaign_products',nonce:'n0nce'}]);
    expect([...dialog().querySelectorAll('select')].map(select=>select.getAttribute('aria-label'))).toEqual(['Voyages de groupe','Activités']);
    expect(dialog().querySelector('[data-remove]').hidden).toBe(true);
    await submit();expect(sent).toHaveLength(1);expect(dialog().querySelector('[data-error]').textContent).toBe('Choisissez un produit ou « Aucun produit ».');
    dialog().querySelector('option[value="destination:12"]').selected=true;dialog().querySelector('[value="youvip"]').checked=true;
    await submit();
    expect(sent[1]).toMatchObject({operation:'save',choice:'destination:12,youvip',expected:'',campaign_id:'121'});
    expect(sent[2]).toEqual({start:'2026-12-01',end:'2026-12-22',action:'dashboard_cpl',nonce:'n0nce'});
    expect(dialog()).toBeNull();expect(notify).toHaveBeenCalledWith('Campagne associée.');
    expect(button(121).previousElementSibling.innerHTML).toBe('Imilchil<br>YouVIP');
    expect(document.activeElement).toBe(button(121));
    // The block itself is kept: the dashboard measures it.
    expect(content().children).toHaveLength(1);
  });

  test('the dashboard refresh redraws the block while the dialog is open, then right after: new figures and focus stay',async()=>{
    const saved={...unknown,needs_product:false,product_source:'manual',products:[{type:'youvip',id:0,title:'YouVIP',label:'YouVIP'}]};
    let cleanup=draw([unknown,imilchil]);answers.dashboard_cpl=()=>({campaigns:[saved,imilchil],currency:'MAD',meta_updated:''});await open(121);
    cleanup();cleanup=draw([unknown,imilchil]);
    dialog().querySelector('[value="youvip"]').checked=true;await submit();
    expect(button(121).previousElementSibling.textContent).toBe('YouVIP');expect(document.activeElement).toBe(button(121));
    cleanup();cleanup=draw([saved,imilchil]);expect(document.activeElement).toBe(button(121));
    content().querySelector('[data-campaigns-todo]').focus();cleanup();cleanup=draw([saved,imilchil]);expect(document.activeElement).toBe(content().querySelector('[data-campaigns-todo]'));
    // Leaving the page, then coming back later: the focus is not taken.
    button(121).focus();cleanup();content().innerHTML='';await flush();draw([saved,imilchil]);expect(document.activeElement).toBe(document.body);
  });

  test('a recognised campaign opens on its product; « Aucun produit » excludes the others',async()=>{
    draw([imilchil]);await open(120);
    expect(dialog().querySelector('.campaign-products-name span').textContent).toBe('Reconnu dans le nom : Imilchil : Lacs Isly & Tislit');
    expect([...dialog().querySelectorAll('option:checked')].map(option=>option.value)).toEqual(['destination:12']);
    const box=dialog().querySelector('[name="none"]');box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));
    expect([...dialog().querySelectorAll('select,[name="family"]')].every(input=>input.disabled)).toBe(true);
    await submit();expect(sent[1]).toMatchObject({choice:'none'});expect(notify).toHaveBeenCalledWith('Campagne marquée « Aucun produit ».');
  });

  test('a saved choice can be removed; a choice changed meanwhile is shown before saving again',async()=>{
    draw([none]);answers.options=()=>({...options,choice:'none'});await open(122);
    expect(dialog().querySelector('[name="none"]').checked).toBe(true);
    answers.save=()=>Object.assign(Error('Ce choix a été modifié entre-temps.'),{status:409});answers.options=()=>({...options,choice:'youvip'});
    dialog().querySelector('[data-remove]').click();await flush();
    expect(dialog().querySelector('[data-error]').textContent).toBe('Ce choix a été modifié entre-temps.');expect(dialog().querySelector('[value="youvip"]').checked).toBe(true);
    answers.save=()=>({choice:''});dialog().querySelector('[data-remove]').click();await flush();
    expect(sent.filter(fields=>fields.operation==='save').map(fields=>[fields.choice,fields.expected])).toEqual([['','none'],['','youvip']]);
    expect(notify).toHaveBeenLastCalledWith('Choix retiré : le CRM lit de nouveau le nom de la campagne.');
  });

  test('a list that cannot be read offers a retry; closing the page stops the block',async()=>{
    const cleanup=draw([unknown]);answers.options=()=>Object.assign(Error('Accès refusé.'),{status:403});await open(121);
    expect(dialog().querySelector('[data-error]').textContent).toBe('Accès refusé.');expect(dialog().querySelector('[type="submit"]').disabled).toBe(true);
    answers.options=()=>options;dialog().querySelector('[data-retry]').click();await flush();expect(dialog().querySelectorAll('select')).toHaveLength(2);expect(dialog().querySelector('[data-error]').hidden).toBe(true);
    dialog().querySelector('[value="youvip"]').checked=true;const before=content().innerHTML;cleanup();await submit();expect(content().innerHTML).toBe(before);
  });
});
