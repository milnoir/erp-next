// « Newsletter » in CRM Next (#633): the classic cold-lead filters, columns, export and « Désinscrire ».
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/newsletter-page.js'),'utf8');
const dropdown=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/pipeline-dropdown.js'),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const row=(id,extra={})=>({id,email:'abonne'+id+'@example.test',source:'site_footer',sourceLabel:'Newsletter du site',date:'2026-11-22 21:27:00',dateLabel:'22/11/2026 · 21:27',status:'subscribed',...extra});
const EXPORT='/wp-admin/admin-post.php?action=triplan_cold_leads_export&_wpnonce=e1';
let page,adapter,dt,config,width,resize,requests,documentSelections,listing,answer,confirmed;
const bodyOf=operation=>requests.filter(body=>body.get('operation')===operation);
const exportLink=()=>document.querySelector('[data-newsletter-export]');
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(dropdown);});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="newsletter-page"></section></section>';width=900;requests=[];documentSelections=0;confirmed=true;
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={data:[row(8021),row(8010,{source:'legacy_newsletter',sourceLabel:'Newsletter historique',status:'unsubscribed'})],recordsTotal:2,recordsFiltered:2,filters:{search:'',status:'',source:'',from:'',to:''},importing:false,exportUrl:EXPORT};
  answer={success:true,data:{id:8021,message:'Désinscription enregistrée. Cette adresse est exclue des exports de campagnes.'}};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const result=body.get('operation')==='list'?{success:true,data:JSON.parse(JSON.stringify(listing))}:answer;return {ok:result.success,json:async()=>result};});
  window.CrmConfirm={open:jest.fn(async()=>confirmed)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:fn=>{resize=fn;return jest.fn();}};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#newsletter-datatable').append(element);let onDraw=()=>{};let search='';
    dt={data:[],_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:value=>{if(value===undefined)return search;search=value;return dt;},on:(_event,fn)=>{onDraw=fn;},
      ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:1,start:0,length:20,search:{value:search}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'">'+options.columns.map(column=>'<td>'+column.render(item[column.data],'display',item)+'</td>').join('')+'</tr>').join('');onDraw();});})}};
    dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(source);page=window.PrototypeNewsletterPage;adapter={modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>page.destroy());

test('the list asks the server for one page with the classic columns and replaces the table export',async()=>{
  expect(exportLink().getAttribute('aria-disabled')).toBe('true');expect(exportLink().hasAttribute('href')).toBe(false);
  await page.activate();await settle();
  expect(config.mode).toBe('server');expect(config.pageLength).toBe(20);
  expect(config.columns.map(column=>column.title)).toEqual(['ID','Email','Source','Inscription','Statut','Actions']);
  expect(config.columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['date','date-range']]);
  expect(Object.fromEntries(bodyOf('list').at(-1))).toEqual({action:'triplan_next_newsletter',nonce:'n0nce',operation:'list',start:'0',length:'20'});
  expect(dt.response).toMatchObject({recordsTotal:2,recordsFiltered:2});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:false});
  const cells=[...document.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(cell=>cell.textContent));
  expect(cells).toEqual([['#8021','abonne8021@example.test','Newsletter du site','22/11/2026 · 21:27','Abonné','Désinscrire'],['#8010','abonne8010@example.test','Newsletter historique','22/11/2026 · 21:27','Désinscrit','Exclu des campagnes']]);
  expect(document.querySelector('[data-newsletter-unsubscribe]').getAttribute('aria-label')).toBe('Désinscrire abonne8021@example.test');
  expect(exportLink().getAttribute('href')).toBe('http://localhost'+EXPORT);expect(exportLink().hasAttribute('aria-disabled')).toBe(false);
  expect(document.querySelector('.newsletter-notice').hidden).toBe(true);
});

test('a signup waiting for its confirmation shows « En attente » and can still be cancelled (#960)',async()=>{
  listing.data=[row(8030,{status:'pending'})];listing.recordsTotal=1;listing.recordsFiltered=1;
  await page.activate();await settle();
  expect([...document.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(cell=>cell.textContent))).toEqual([['#8030','abonne8030@example.test','Newsletter du site','22/11/2026 · 21:27','En attente','Désinscrire']]);
  expect(document.querySelector('.newsletter-status').className).toBe('newsletter-status is-pending');
});

test('status, source, search and dates filter on the server and the export follows the filters applied',async()=>{
  await page.activate();await settle();
  expect([...document.querySelectorAll('[data-pipe-field="status"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Tous les statuts','Abonnés','En attente','Désinscrits']);
  expect([...document.querySelectorAll('[data-pipe-field="source"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Toutes les sources','Newsletter du site','Formulaire newsletter','Newsletter historique']);
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="unsubscribed"]').click();await settle();
  expect(documentSelections).toBe(0);expect(dt.lastReset).toBe(true);expect(bodyOf('list').at(-1).get('status')).toBe('unsubscribed');
  expect(document.querySelector('[data-pipe-field="status"] [data-pipe-caption]').textContent).toBe('Désinscrits');
  listing.filters={search:'abonne',status:'subscribed',source:'site_footer',from:'2026-09-01',to:'2026-10-31'};
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="subscribed"]').click();
  document.querySelector('[data-pipe-field="source"] [data-pipe-value="site_footer"]').click();
  dt.search('abonne');dt._triplanColFilters={date:{type:'date-range',start:'2026-09-01',end:'2026-10-31',values:['2026-09-01','2026-10-31']}};dt.ajax.reload(null,true);await settle();
  expect(Object.fromEntries(bodyOf('list').at(-1))).toMatchObject({status:'subscribed',source:'site_footer',search:'abonne',from:'2026-09-01',to:'2026-10-31'});
  const url=new URL(exportLink().href);
  expect(Object.fromEntries(url.searchParams)).toEqual({action:'triplan_cold_leads_export',_wpnonce:'e1',search:'abonne',status:'subscribed',source:'site_footer',from:'2026-09-01',to:'2026-10-31'});
});

test('« Désinscrire » asks first, then unsubscribes through the server and reloads the list',async()=>{
  await page.activate();await settle();
  confirmed=false;document.querySelector('[data-newsletter-unsubscribe]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Désinscrire cette adresse ?',confirmLabel:'Désinscrire',danger:true}));
  expect(bodyOf('unsubscribe')).toEqual([]);
  confirmed=true;const lists=bodyOf('list').length;listing.data[0].status='unsubscribed';
  document.querySelector('[data-newsletter-unsubscribe]').click();await settle();
  expect(Object.fromEntries(bodyOf('unsubscribe')[0])).toEqual({action:'triplan_next_newsletter',nonce:'n0nce',operation:'unsubscribe',subscriber_id:'8021'});
  expect(adapter.notice).toHaveBeenCalledWith('Désinscription enregistrée. Cette adresse est exclue des exports de campagnes.');
  expect(bodyOf('list').length).toBe(lists+1);expect(dt.lastReset).toBe(false);
  expect(document.querySelector('[data-newsletter-unsubscribe]')).toBeNull();expect(page.hasPending()).toBe(false);
});

test('a refused unsubscribe shows the classic error and a failed list offers a retry',async()=>{
  await page.activate();await settle();
  answer={success:false,data:{message:'La désinscription n’a pas pu être enregistrée. Réessayez.'}};
  document.querySelector('[data-newsletter-unsubscribe]').click();await settle();
  expect(adapter.notice).toHaveBeenCalledWith('La désinscription n’a pas pu être enregistrée. Réessayez.');
  window.fetch=jest.fn(async()=>({ok:false,json:async()=>({success:false,data:{message:'Accès à la newsletter refusé.'}})}));
  dt.ajax.reload(null,false);await settle();
  expect(document.querySelector('.newsletter-load-error').hidden).toBe(false);expect(document.querySelector('.newsletter-load-error').textContent).toContain('Accès à la newsletter refusé.');
  expect(document.querySelector('[data-newsletter-retry]')).not.toBeNull();expect(exportLink().getAttribute('aria-disabled')).toBe('true');
});

test('the import notice and the compact list on narrow panes',async()=>{
  listing.importing=true;width=400;
  await page.activate();await settle();
  expect(document.querySelector('.newsletter-notice').hidden).toBe(false);
  expect(document.querySelector('#newsletter-list').hidden).toBe(false);
  const cards=[...document.querySelectorAll('.newsletter-list-row')];
  expect(cards.map(card=>card.querySelector('.newsletter-email').textContent)).toEqual(['abonne8021@example.test','abonne8010@example.test']);
  expect(cards[0].querySelector('.newsletter-list-meta').textContent).toBe('#8021 · Newsletter du site · 22/11/2026 · 21:27');
  expect(cards[1].querySelector('[data-newsletter-unsubscribe]')).toBeNull();
  listing.data=[];listing.recordsTotal=listing.recordsFiltered=0;dt.ajax.reload(null,true);await settle();
  expect(document.querySelector('#newsletter-list').textContent).toBe('Aucune inscription trouvée — Les nouvelles inscriptions à la newsletter apparaîtront ici.');
});

test('the toolbar filter opens the date filter sheet',async()=>{
  await page.activate();await settle();
  dt._triplanChrome.toolbar.querySelector('.crm-table-filter-toggle').click();
  expect(window.PrototypeCollectionTable.filters).toHaveBeenCalledWith(expect.any(Function),dt);
  window.PrototypeCollectionTable.filters.mock.calls[0][0]('body');
  expect(adapter.modal).toHaveBeenCalledWith('Filtres de la newsletter','body');
});
