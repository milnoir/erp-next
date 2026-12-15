// « Boutique » in CRM Next (#654, part 1): the classic /CRM/commerce page with its « Vue » choice (the tabs this person
// may open, kept in ?tab=), « Vue d’ensemble » (indicators, low stock, last movements), « Stock » (summary and movement
// journal on the shared local table) and « Ajuster le stock », over the unchanged triplan_commerce_* actions. Part 2:
// « Catalogue » on the shared table, each product opening its record, and « Nouveau produit » sent once with its key.
// Part 3: « Promotions » on the shared table, each promotion opening its record, « Nouvelle promotion » sent once with
// its key, and « Paramètres », the classic settings form.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const money=value=>new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(value)+' MAD';
const product=(id,title,extra={})=>({id,title,sku:'',category_id:'41',category_name:'Accessoires',type:'simple',regular_price:100,sale_price:null,current_price:100,manage_stock:true,
  stock_quantity:10,available_stock:10,reserved_stock:0,stock_status:'instock',low_stock_threshold:5,status:'publish',visibility:'visible',featured:false,image_url:'',...extra});
const discount=(id,name,extra={})=>({id,name,code:'',type:'percent',value:10,scope:'all',product_ids:[],category_ids:[],starts_at:'',ends_at:'',minimum_amount:'',usage_limit:0,usage_count:0,active:true,stackable:false,status:'',version:'d'+id,...extra});
const dashboard=()=>({
  metrics:{revenue:12450.5,orders:18,products:4,stock_value:13584,low_stock:2,out_of_stock:1,stock:{available:27,reserved:0,tracked:3}},
  products:[product(9101,'Test — Gourde',{sku:'TEST-GOURDE',stock_quantity:3,available_stock:3}),product(9102,'Test — Casquette',{sku:'TEST-CASQ',stock_quantity:0,available_stock:0,stock_status:'outofstock'}),
    product(9103,'Test — Sac',{stock_quantity:24,available_stock:24}),product(9104,'Test — Carte cadeau',{manage_stock:false,stock_quantity:0,available_stock:0})],
  movements:[{id:8,product_id:9103,product_name:'Test — Sac',sku:'',delta:20,balance:24,operation:'adjustment',reason:'supplier_delivery: Carton reçu',author:'Test Admin',created_at:'2026-12-08 12:52:00'},
    {id:7,product_id:9101,product_name:'Test — Gourde',sku:'TEST-GOURDE',delta:-1,balance:3,operation:'reservation',reason:'order_reserved',author:'Système',created_at:'2026-12-07 14:52:00'},
    {id:3,product_id:9101,product_name:'Test — Gourde',sku:'TEST-GOURDE',delta:5,balance:5,operation:'adjustment',reason:'Ancien motif libre',author:'Test Admin',created_at:'2026-11-27 10:00:00'}],
  discounts:[discount(1,'Test — Été',{code:'ETE2026',usage_limit:50,usage_count:3}),discount(2,'Test — Livraison',{type:'fixed',value:30,scope:'categories',category_ids:[41],active:false,stackable:true})],
  settings:{native_commerce_enabled:false,shop_coming_soon:true,public_catalog_enabled:false,native_cart_enabled:true,migration_ready:false,default_low_stock_threshold:5},categories:[{id:41,name:'Accessoires'}]});
let page,adapter,mounts,dt,width,calls,server,dialogs,keys;
const options=()=>mounts.at(-1);
const reads=()=>calls.filter(call=>call.action==='triplan_commerce_dashboard');
const adjustments=()=>calls.filter(call=>call.action==='triplan_commerce_stock_adjust').map(call=>call.values);
// A node's text, its lines (name, detail, level) separated by a space.
const text=node=>node.innerHTML.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const view=key=>document.querySelector('[data-commerce-view="'+key+'"]');
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="tab"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const cells=id=>[...document.querySelector('#commerce-datatable tbody tr[data-id="'+id+'"]').children].map(td=>td.innerHTML.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
const dialog=()=>dialogs.at(-1),form=()=>dialog().querySelector('form');
const fill=values=>{const f=form();for(const [name,value] of Object.entries(values)){f.elements[name].value=value;f.elements[name].dispatchEvent(new Event('change',{bubbles:true}));}};
const submit=async()=>{form().querySelector('[data-commerce-adjust-submit]').click();await settle();};
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="commerce-page"></section></section>';width=900;mounts=[];calls=[];dialogs=[];keys=0;history.replaceState(null,'','/CRM/commerce');
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  window.crypto.randomUUID=()=>'00000000-0000-4000-8000-00000000000'+(++keys);
  window.TriplanNextConfig={commerce:{nonce:'shop-nonce',tabs:['overview','catalog','stock','discounts','settings']}};
  // CommerceAdminAjax as the page needs it: the dashboard read, then the adjustment's answer (or a queued failure).
  server={data:dashboard(),answers:[]};
  window.TriplanNextActions={request:jest.fn(async(action,values,_claims,options)=>{calls.push({action,values,options});
    if(server.answers.length){const answer=server.answers.shift();if(answer instanceof Error)throw answer;return answer;}
    if(action==='triplan_commerce_dashboard')return JSON.parse(JSON.stringify(server.data));
    return {movement:{success:true,duplicate:false,balance:1}};})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  // Each table keeps its own state; `dt` is the last one mounted.
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{mounts.push(value);const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector(value.hostSelector).append(element);let onDraw=()=>{};
    const table={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>table._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{table.lastReset=reset;paint();})};
    const paint=()=>{element.querySelector('tbody').innerHTML=table._triplanLocalSourceData.map(row=>'<tr data-id="'+row.id+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt=table;queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>table,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.CrmNextI18n={t:value=>value};
  for(const file of ['commerce-data.js','commerce-product.js','commerce-discount.js','commerce-page.js'])window.eval(read('assets/crm-next/'+file));page=window.PrototypeCommercePage;
  // The application's dialog: the body in an open <dialog>, closed by its close().
  adapter={tab:'overview',notice:jest.fn(),tabChanged:jest.fn(),open:jest.fn(),listed:jest.fn(),modal:jest.fn((title,body)=>{const element=document.createElement('dialog');element.dataset.title=title;element.append(body);element.open=true;
    element.close=()=>{element.open=false;element.dispatchEvent(new Event('close'));};document.body.append(element);dialogs.push(element);})};
});
afterEach(()=>{page.destroy();for(const name of ['TriplanNextCommerce','PrototypeCommercePage','PrototypeCommerceProduct','PrototypeCommerceDiscount'])delete window[name];history.replaceState(null,'','/');});
const row=id=>document.querySelector('#commerce-catalog-datatable tbody tr[data-id="'+id+'"]');
const catalog=id=>[...row(id).children].map(td=>td.innerHTML.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
const saves=()=>calls.filter(call=>call.action==='triplan_commerce_product_save').map(call=>({...call.values,product:JSON.parse(call.values.product)}));
const create=async()=>{form().querySelector('[data-commerce-create-submit]').click();await settle();};

test('the overview reads the dashboard once with the shop nonce: the classic indicators, the mode, low stock and last movements',async()=>{
  page.mount(adapter);await page.activate();await settle();
  expect(reads()).toHaveLength(1);expect(calls[0]).toMatchObject({values:{},options:{nonce:'shop-nonce'}});
  expect(view('overview').hidden).toBe(false);expect(view('stock').hidden).toBe(true);expect(view('settings').hidden).toBe(true);
  expect(Object.fromEntries([...document.querySelectorAll('[data-commerce-metric]')].map(node=>[node.dataset.commerceMetric,node.textContent])))
    .toEqual({revenue:money(12450.5),orders:'18',products:'4',stock_value:money(13584),low_stock:'2',out_of_stock:'1'});
  expect(text(document.querySelector('[data-commerce-mode]'))).toBe('Commerce natif désactivé — mode de migration sécurisé');
  // Tracked products at or under their threshold, the lowest first; an untracked product is never low.
  const low=[...document.querySelectorAll('[data-commerce-low] .commerce-row')];
  expect(low.map(text)).toEqual(['Test — Casquette TEST-CASQ · seuil 5 0 dispo.','Test — Gourde TEST-GOURDE · seuil 5 3 dispo.']);
  expect(low[0].querySelector('button').className).toContain('is-danger');expect(low[1].querySelector('button').className).toContain('is-warning');
  expect(low[1].querySelector('button').getAttribute('aria-label')).toBe('Ajuster le stock de Test — Gourde : 3 disponible(s)');
  expect(low[0].querySelector('.commerce-thumb').tagName).toBe('SPAN');
  expect([...document.querySelectorAll('[data-commerce-recent] .commerce-row')].map(text)).toEqual(['Test — Sac Livraison fournisseur · 08/12/2026 12:52 +20',
    'Test — Gourde Réservation commande · 07/12/2026 14:52 −1','Test — Gourde Ancien motif libre · 27/11/2026 10:00 +5']);
  expect(counts()).toEqual({overview:'',catalog:'4',stock:'3',discounts:'2',settings:''});
  expect(document.querySelector('[data-commerce-adjust-header]').hidden).toBe(true);
});

test('the « Vue » choice opens a tab, keeps it in the address and tells the application; the stock journal is the shared table',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-pipe-field="tab"] [data-pipe-value="stock"]').click();await settle();
  expect(location.search).toBe('?tab=stock');expect(adapter.tabChanged).toHaveBeenLastCalledWith('stock');expect(page.tab()).toBe('stock');
  expect(view('stock').hidden).toBe(false);expect(view('overview').hidden).toBe(true);expect(document.querySelector('[data-commerce-adjust-header]').hidden).toBe(false);
  expect(Object.fromEntries([...document.querySelectorAll('[data-commerce-summary]')].map(node=>[node.dataset.commerceSummary,node.textContent]))).toEqual({available:'27',reserved:'0',tracked:'3'});
  expect(options()).toMatchObject({mode:'local',selectable:false,pageLength:20,key:'crm-next-commerce-movements',columnPrefsKey:'nextCommerceMovementsCols',localDataSort:true});
  expect(options().localDatatableOverrides.order).toEqual([[0,'desc']]);
  expect(options().columns.map(column=>[column.title,column.filterConfig.type])).toEqual([['Date','date-range'],['Produit','text-multi'],['Mouvement','number'],['Motif','text-multi'],['Nouveau stock','number'],['Auteur','text-multi']]);
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  // The motif shows its label; the note typed with it stays beside it, as « motif — note » for the filters.
  expect(cells(8)).toEqual(['08/12/2026 12:52','Test — Sac Sans SKU','+20','Livraison fournisseur Carton reçu','24','Test Admin']);
  expect(cells(7)).toEqual(['07/12/2026 14:52','Test — Gourde SKU TEST-GOURDE','−1','Réservation commande','3','Système']);
  expect(dt._triplanLocalSourceData.find(row=>row.id===8)).toMatchObject({date:'2026-12-08T12:52:00',motif:'Livraison fournisseur — Carton reçu'});
  expect(reads()).toHaveLength(1);
  // « Voir le stock » opens the journal.
  page.select('settings');expect(location.search).toBe('?tab=settings');expect(view('settings').hidden).toBe(false);expect(view('overview').hidden).toBe(true);
  page.select('overview');document.querySelector('[data-commerce-tab-open="stock"]').click();expect(page.tab()).toBe('stock');
  page.select('unknown');expect(page.tab()).toBe('overview');
});

test('the tabs follow the rights: without the stock right, no tab, no adjustment and no « Voir le stock »',async()=>{
  window.TriplanNextConfig.commerce.tabs=['overview','catalog'];adapter.tab='stock';
  page.mount(adapter);await page.activate();await settle();
  expect(page.tabs()).toEqual(['overview','catalog']);expect(page.tab()).toBe('overview');
  expect([...document.querySelectorAll('[data-pipe-field="tab"] [data-pipe-value]')].map(node=>node.dataset.pipeValue)).toEqual(['overview','catalog']);
  expect(document.querySelectorAll('[data-commerce-adjust-product]')).toHaveLength(0);expect(document.querySelector('[data-commerce-low] .commerce-badge').tagName).toBe('SPAN');
  expect(document.querySelector('[data-commerce-tab-open="stock"]').hidden).toBe(true);expect(document.querySelector('.commerce-overview [data-commerce-adjust]').hidden).toBe(true);
  await page.adjust();expect(adapter.modal).not.toHaveBeenCalled();
});

test('« Ajuster le stock » is the classic form: the product chosen, its level, the quantity checked, the movement sent once with its key',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-commerce-adjust-product="9101"]').click();await settle();
  expect(dialog().dataset.title).toBe('Ajuster le stock');expect(page.hasDraft()).toBe(true);
  expect([...form().elements].filter(node=>node.name).map(node=>node.name)).toEqual(['product_id','operation','quantity','reason','note']);
  expect(form().elements.product_id.value).toBe('9101');expect(text(form().querySelector('[data-commerce-adjust-current]'))).toBe('Stock actuel : 3 · seuil 5');
  expect([...form().elements.operation.options].map(option=>option.textContent)).toEqual(['Ajouter des unités','Retirer des unités','Définir le stock exact']);
  expect([...form().elements.reason.options].map(option=>option.value)).toEqual(['supplier_delivery','manual_correction','damaged','customer_return','order_canceled','other']);
  fill({product_id:'9104'});expect(text(form().querySelector('[data-commerce-adjust-current]'))).toBe('Stock non suivi : ce mouvement active son suivi.');
  // Adding or removing nothing is refused before sending; setting zero is a level.
  fill({product_id:'9101',operation:'decrease',quantity:'0'});await submit();
  expect(adjustments()).toEqual([]);expect(form().elements.quantity.validationMessage).toBe('Saisissez une quantité supérieure à zéro.');
  fill({quantity:'2',reason:'damaged',note:'  Visière abîmée '});await submit();
  expect(adjustments()).toEqual([{product_id:'9101',operation:'decrease',quantity:'2',reason:'damaged',note:'Visière abîmée',request_key:'00000000-0000-4000-8000-000000000001'}]);
  expect(calls.at(-2).options).toMatchObject({nonce:'shop-nonce'});
  expect(dialog().open).toBe(false);expect(adapter.notice).toHaveBeenCalledWith('Le mouvement de stock a été enregistré.');expect(reads()).toHaveLength(2);
  expect(page.hasDraft()).toBe(false);expect(page.hasPending()).toBe(false);
});

test('a lost answer keeps the form: the same values go again with the same key, other values with a new one; closing reads again',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-commerce-adjust]').click();await settle();
  expect(form().elements.product_id.value).toBe('');
  fill({product_id:'9103',operation:'set',quantity:'0',reason:'manual_correction'});
  server.answers.push(TypeError('Failed to fetch'),TypeError('Failed to fetch'),TypeError('Failed to fetch'));
  await submit();await submit();
  const alert=form().querySelector('[data-commerce-adjust-error]');expect(alert.hidden).toBe(false);
  expect(alert.textContent).toBe('Mouvement non confirmé. Renvoyez-le sans le modifier : il ne sera enregistré qu’une fois.');
  fill({quantity:'4'});await submit();
  expect(adjustments().map(values=>[values.quantity,values.request_key])).toEqual([['0','00000000-0000-4000-8000-000000000001'],['0','00000000-0000-4000-8000-000000000001'],['4','00000000-0000-4000-8000-000000000002']]);
  expect(dialog().open).toBe(true);expect(reads()).toHaveLength(1);
  // The heartbeat waits while the form is open; closing it reads the page again, since a movement may have been recorded.
  expect(await page.reload({quiet:true})).toBe(false);expect(reads()).toHaveLength(1);
  form().querySelector('[data-commerce-adjust-cancel]').click();await settle();expect(dialog().open).toBe(false);expect(reads()).toHaveLength(2);
});

test('a refusal shows the classic message in French and keeps the values; it is not read again',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-commerce-adjust-product="9102"]').click();await settle();
  fill({quantity:'3'});server.answers.push(Object.assign(Error('Acces refuse.'),{status:403,confirmed:true}));await submit();
  expect(form().querySelector('[data-commerce-adjust-error]').textContent).toBe('Accès refusé.');expect(form().elements.quantity.value).toBe('3');
  expect(form().querySelector('[data-commerce-adjust-submit]').disabled).toBe(false);
  form().querySelector('[data-commerce-adjust-cancel]').click();await settle();expect(reads()).toHaveLength(1);
  server.answers.push(Object.assign(Error('L ajustement du stock a echoue: stock_lock_unavailable'),{status:409,confirmed:true}));
  document.querySelector('[data-commerce-adjust-product="9102"]').click();await settle();fill({quantity:'3'});await submit();
  expect(form().querySelector('[data-commerce-adjust-error]').textContent).toBe('Le stock de ce produit est en cours de modification. Réessayez dans un instant.');
});

test('narrow panes show one card per movement; a failed read offers a retry; a missing nonce says so',async()=>{
  width=500;adapter.tab='stock';page.mount(adapter);await page.activate();await settle();
  const list=document.querySelector('#commerce-list');
  expect(list.hidden).toBe(false);expect(list.querySelectorAll('.commerce-list-row')).toHaveLength(3);
  expect(text(list.querySelector('.commerce-list-row'))).toBe('Test — Sac 08/12/2026 12:52 · Sans SKU Livraison fournisseur — Carton reçu Nouveau stock 24 · Test Admin +20');
  server.answers.push(Object.assign(Error('Acces refuse.'),{status:403,confirmed:true}));await page.reload();await settle();
  const error=document.querySelector('.commerce-load-error');expect(error.hidden).toBe(false);expect(text(error)).toBe('Accès refusé. Réessayer');
  document.querySelector('[data-commerce-retry]').click();await settle();expect(error.hidden).toBe(true);
  delete window.TriplanNextConfig.commerce;await page.reload();await settle();
  expect(text(error)).toBe('Session de la boutique indisponible. Rechargez la page. Réessayer');
});

test('the data keeps what the server sends and refuses what it cannot read',()=>{
  const data=window.TriplanNextCommerce;
  expect(data.reason('damaged: Visière abîmée')).toEqual({reason_key:'damaged',reason_label:'Produit endommagé',note:'Visière abîmée'});
  expect(data.reason('order_reserved')).toEqual({reason_key:'order_reserved',reason_label:'Réservation commande',note:''});
  expect(data.reason('stock_receipt: libre')).toEqual({reason_key:'',reason_label:'stock_receipt: libre',note:''});
  // The motifs the server records on its own are shown in French too.
  expect(['commerce_checkout','commerce_order_cancelled','product_editor_save','product_editor_disable_tracking'].map(key=>data.reason(key).reason_label))
    .toEqual(['Commande en ligne','Commande annulée','Fiche produit enregistrée','Suivi du stock désactivé']);
  expect(data.reason('')).toMatchObject({reason_label:'Correction'});
  expect(()=>data.product({id:0})).toThrow('Un produit reçu est invalide.');expect(()=>data.movement({})).toThrow('Un mouvement de stock reçu est invalide.');
  expect(data.product({id:5,status:'private',sale_price:'',current_price:'90.5'})).toMatchObject({title:'Produit #5',status:'draft',sale_price:null,current_price:90.5,manage_stock:false});
});

test('without the overview right the stock summary is counted from the products read',async()=>{
  server.data.metrics=[];server.data.settings=[];adapter.tab='stock';page.mount(adapter);await page.activate();await settle();
  expect(Object.fromEntries([...document.querySelectorAll('[data-commerce-summary]')].map(node=>[node.dataset.commerceSummary,node.textContent]))).toEqual({available:'27',reserved:'0',tracked:'3'});
  page.select('overview');expect(document.querySelector('[data-commerce-mode]').hidden).toBe(true);
  expect([...document.querySelectorAll('[data-commerce-metric]')].map(node=>node.textContent)).toEqual(['—','—','—','—','—','—']);
});

test('« Catalogue » lists the products on the shared table; a name or a row opens the record; the open ones are marked',async()=>{
  const products=server.data.products;products[2]={...products[2],sale_price:80,current_price:80,featured:true};products[3]={...products[3],status:'draft',visibility:'hidden',image_url:'https://example.test/carte.jpg'};
  adapter.tab='catalog';page.mount(adapter);await page.activate();await settle();
  expect(view('catalog').hidden).toBe(false);expect(document.querySelector('[data-commerce-create]').hidden).toBe(false);expect(document.querySelector('[data-commerce-adjust-header]').hidden).toBe(true);
  // Only the open tab's table is mounted.
  expect(mounts).toHaveLength(1);
  expect(options()).toMatchObject({mode:'local',selectable:false,pageLength:20,key:'crm-next-commerce-products',columnPrefsKey:'nextCommerceProductsCols',localDataSort:true});
  expect(options().localDatatableOverrides.order).toEqual([[0,'asc']]);
  expect(options().columns.map(column=>[column.title,column.filterConfig?.type])).toEqual([['Produit','text-multi'],['Catégorie','multi-select'],['Prix','number'],['Stock','multi-select'],['État','multi-select'],['Actions',undefined]]);
  expect(options().columns[1].filterConfig.options.map(option=>option.value)).toEqual(['Sans catégorie','Accessoires']);
  expect(catalog(9101)).toEqual(['Test — Gourde SKU TEST-GOURDE','Accessoires',money(100),'Stock faible 3 disponible(s)','Publié Catalogue et recherche','']);
  expect(catalog(9102)[3]).toBe('Rupture 0 disponible');
  expect(catalog(9103)).toEqual(['Test — Sac Sans SKU · Mis en avant','Accessoires',money(80)+' '+money(100),'24 disponible(s) Stock disponible','Publié Catalogue et recherche','']);
  expect(catalog(9104).slice(3,5)).toEqual(['Non suivi Disponibilité manuelle','Brouillon Masqué']);
  expect(row(9104).querySelector('img.commerce-thumb').getAttribute('src')).toBe('https://example.test/carte.jpg');
  // The stock column sorts by units available, untracked products first; the filters read the labels.
  const level=options().columns[3],source=id=>dt._triplanLocalSourceData.find(item=>item.id===id);
  expect([9104,9102,9101].map(id=>level.render(null,'sort',source(id)))).toEqual([-1,0,3]);
  expect(source(9104)).toMatchObject({stock_state:'Non suivi',status_label:'Brouillon',visibility_label:'Masqué'});
  row(9101).querySelector('[data-commerce-open]').click();expect(adapter.open).toHaveBeenLastCalledWith(9101,'product');
  options().onRowClick({id:9103});expect(adapter.open).toHaveBeenLastCalledWith(9103,'product');
  row(9101).querySelector('[data-commerce-adjust-product]').click();await settle();
  expect(dialog().dataset.title).toBe('Ajuster le stock');expect(form().elements.product_id.value).toBe('9101');expect(adapter.open).toHaveBeenCalledTimes(2);
  form().querySelector('[data-commerce-adjust-cancel]').click();await settle();
  // The open products are marked, the focused one stands out; the marks stay across a redraw.
  page.selected('product:9101',['product:9101','product:9103']);
  expect(row(9101).classList.contains('is-selected')).toBe(true);expect(row(9103).classList.contains('is-open')).toBe(true);expect(row(9103).classList.contains('is-selected')).toBe(false);expect(row(9102).classList.contains('is-open')).toBe(false);
  expect(row(9101).querySelector('[data-commerce-open]').getAttribute('aria-current')).toBe('true');
  // The products read go to the open records; a product saved in its record replaces its row without a new read.
  expect(adapter.listed).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({id:9101,kind:'product'})]));
  page.update(window.TriplanNextCommerce.product({...products[0],title:'Test — Gourde 75 cl'}));
  expect(catalog(9101)[0]).toBe('Test — Gourde 75 cl SKU TEST-GOURDE');expect(row(9101).classList.contains('is-selected')).toBe(true);expect(reads()).toHaveLength(1);
  // Each tab mounts its own table once; only the open tab's tools show.
  page.select('stock');await settle();expect(mounts.map(value=>value.key)).toEqual(['crm-next-commerce-products','crm-next-commerce-movements']);
  const tools=()=>[...document.querySelector('#commerce-table-tools').children].map(node=>node.style.display);
  expect(tools()).toEqual(['none','']);expect(document.querySelector('[data-commerce-create]').hidden).toBe(true);
  page.select('catalog');await settle();expect(tools()).toEqual(['','none']);expect(mounts).toHaveLength(2);
});

test('narrow panes show one card per product, its name opening the record',async()=>{
  width=500;adapter.tab='catalog';page.mount(adapter);await page.activate();await settle();
  const list=document.querySelector('#commerce-catalog-list');expect(list.hidden).toBe(false);expect(list.querySelectorAll('.commerce-list-row')).toHaveLength(4);
  expect(text(list.querySelector('.commerce-list-row'))).toBe('Test — Gourde SKU TEST-GOURDE · Accessoires '+money(100)+' Stock faible Publié Catalogue et recherche');
  list.querySelector('[data-commerce-open="9102"]').click();expect(adapter.open).toHaveBeenLastCalledWith(9102,'product');
  page.selected('product:9102',['product:9102']);expect(list.querySelector('.commerce-list-row[data-id="9102"]').classList.contains('is-selected')).toBe(true);
});

test('without the stock right the catalogue has no « Ajuster le stock » column',async()=>{
  window.TriplanNextConfig.commerce.tabs=['overview','catalog'];adapter.tab='catalog';page.mount(adapter);await page.activate();await settle();
  expect(options().columns.map(column=>column.title)).toEqual(['Produit','Catégorie','Prix','Stock','État']);
  expect(document.querySelectorAll('[data-commerce-adjust-product]')).toHaveLength(0);expect(page.canAdjust()).toBe(false);
});

test('« Nouveau produit » is the classic editor without images: checked before sending, sent once with its key, then opened',async()=>{
  adapter.tab='catalog';page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-commerce-create]').click();await settle();
  expect(dialog().dataset.title).toBe('Nouveau produit');expect(page.hasDraft()).toBe(true);
  expect([...form().querySelectorAll('legend')].map(node=>node.textContent)).toEqual(['Contenu','Publication','Prix et promotion','Stock']);
  expect([...form().elements].filter(node=>node.name).map(node=>node.name)).toEqual(['title','slug','category_id','short_description','description','sku','status','visibility','featured',
    'regular_price','sale_price','sale_start','sale_end','manage_stock','stock_quantity','low_stock_threshold','stock_status']);
  expect([...form().elements.category_id.options].map(option=>[option.value,option.textContent])).toEqual([['','Sans catégorie'],['41','Accessoires']]);
  // Untracked by default: the availability shows; the quantity and threshold wait for « Suivre le stock ».
  expect(form().elements.low_stock_threshold.value).toBe('5');expect(form().elements.stock_quantity.closest('label').hidden).toBe(true);expect(form().elements.stock_status.closest('label').hidden).toBe(false);
  form().elements.manage_stock.checked=true;form().elements.manage_stock.dispatchEvent(new Event('change',{bubbles:true}));
  expect(form().elements.stock_quantity.closest('label').hidden).toBe(false);expect(form().elements.stock_quantity.disabled).toBe(false);expect(form().elements.stock_status.disabled).toBe(true);
  // A name and a regular price are required; a sale price stays below the regular one.
  await create();expect(saves()).toEqual([]);
  fill({title:'Test — Gourde isotherme',category_id:'41',regular_price:'150',sale_price:'150',stock_quantity:'8',visibility:'hidden'});await create();
  expect(saves()).toEqual([]);expect(form().elements.sale_price.validationMessage).toBe('Le prix promotionnel doit être inférieur au prix régulier.');
  fill({sale_price:'120'});
  server.answers.push(Object.assign(Error('Ce SKU est deja utilise par un autre produit.'),{status:422,confirmed:true}));await create();
  expect(form().querySelector('[data-commerce-create-error]').textContent).toBe('Ce SKU est déjà utilisé par un autre produit.');
  expect(form().elements.title.disabled).toBe(false);expect(form().elements.stock_status.disabled).toBe(true);
  server.answers.push(TypeError('Failed to fetch'));await create();
  expect(form().querySelector('[data-commerce-create-error]').textContent).toBe('Création non confirmée. Renvoyez-la : le produit ne sera créé qu’une fois.');expect(dialog().open).toBe(true);
  // Every send of this form carries its one key: the retry finds the product created first.
  server.answers.push({product:{...product(9200,'Test — Gourde isotherme'),version:'abc'},duplicate:true});await create();
  expect(saves().map(call=>call.request_key)).toEqual(Array(3).fill('00000000-0000-4000-8000-000000000001'));
  expect(saves()[2]).toEqual({id:'0',request_key:'00000000-0000-4000-8000-000000000001',product:{id:null,title:'Test — Gourde isotherme',slug:'',category_id:'41',type:'simple',short_description:'',description:'',
    featured_image_id:null,gallery_image_ids:[],sku:'',status:'draft',visibility:'hidden',featured:false,regular_price:150,sale_price:120,sale_start:null,sale_end:null,manage_stock:true,stock_quantity:8,low_stock_threshold:5,stock_status:'instock'}});
  expect(dialog().open).toBe(false);expect(page.hasDraft()).toBe(false);expect(adapter.notice).toHaveBeenCalledWith('Ce produit avait déjà été créé : vérifiez ses informations.');
  expect(reads()).toHaveLength(2);expect(adapter.open).toHaveBeenLastCalledWith(9200,'product');
});

test('a product keeps the editor fields and its version; a change sends its version, a creation its key',async()=>{
  const data=window.TriplanNextCommerce;
  expect(data.product({id:7,title:'Test',visibility:'private',gallery_image_ids:['12','x',0,13],gallery_images:[{id:12,url:'https://example.test/a.jpg'},{id:0}],featured_image_id:'11',version:'abc'}))
    .toMatchObject({kind:'product',name:'Test',visibility:'visible',featured_image_id:11,gallery_image_ids:[12,13],gallery_images:[{id:12,url:'https://example.test/a.jpg'}],version:'abc',detailsLoaded:true});
  // The server's unaccented « Sans categorie » is the list's « Sans catégorie ».
  expect(['Sans categorie','',undefined,'Textile'].map(name=>data.product({id:8,category_name:name}).category_name)).toEqual(['Sans catégorie','Sans catégorie','Sans catégorie','Textile']);
  server.answers.push({product:product(7,'Test')});await data.save({title:'Test'},{id:7,version:'abc'});
  expect(calls.at(-1)).toMatchObject({action:'triplan_commerce_product_save',values:{id:'7',version:'abc'}});expect(calls.at(-1).values).not.toHaveProperty('request_key');
  server.answers.push(Object.assign(Error('Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.'),{status:409,confirmed:true,code:'conflict'}));
  await expect(data.save({title:'Test'},{id:7,version:'old'})).rejects.toMatchObject({message:'Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.',status:409,code:'conflict'});
  server.answers.push(TypeError('Failed to fetch'));await expect(data.archive(7)).rejects.toMatchObject({uncertain:true,message:'Archivage non confirmé. Actualisez le produit avant de réessayer.'});
  expect(calls.at(-1)).toMatchObject({action:'triplan_commerce_product_archive',values:{product_id:'7'}});
  server.answers.push({});await expect(data.get(7)).rejects.toThrow('Ce produit n’existe plus.');
});

/* ---------- Part 3: « Promotions » and « Paramètres » ---------- */
const promo=id=>document.querySelector('#commerce-discounts-datatable tbody tr[data-id="'+id+'"]');
const promotion=id=>[...promo(id).children].map(td=>td.innerHTML.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
const discountSaves=()=>calls.filter(call=>call.action==='triplan_commerce_discount_save').map(call=>({...call.values,discount:JSON.parse(call.values.discount)}));
const settingsForm=()=>document.querySelector('[data-commerce-settings]');
const settingsSaves=()=>calls.filter(call=>call.action==='triplan_commerce_settings_save').map(call=>JSON.parse(call.values.settings));

test('« Promotions » lists the shop promotions on the shared table; a name or a row opens the record; the open ones are marked',async()=>{
  adapter.tab='discounts';page.mount(adapter);await page.activate();await settle();
  expect(view('discounts').hidden).toBe(false);expect(reads()).toHaveLength(1);
  const create=document.querySelector('[data-commerce-create]');expect(create.hidden).toBe(false);expect(create.getAttribute('aria-label')).toBe('Nouvelle promotion');
  expect(options()).toMatchObject({mode:'local',selectable:false,key:'crm-next-commerce-discounts',columnPrefsKey:'nextCommerceDiscountsCols',rowIdPrefix:'commerce-discount-'});
  expect(options().columns.map(column=>[column.title,column.filterConfig?.type])).toEqual([['Promotion','text-multi'],['Code','text-multi'],['Remise','number'],['Application','multi-select'],['Période','text-multi'],
    ['Utilisations','number'],['État','multi-select'],['Cumul','multi-select']]);
  expect(promotion(1)).toEqual(['Test — Été','ETE2026','10 %','Tout le catalogue','Sans limite de date','3 / 50','Active','Non cumulable']);
  expect(promotion(2)).toEqual(['Test — Livraison','Remise automatique',money(30),'Catégories ciblées (1)','Sans limite de date','0 / illimité','Inactive','Cumulable']);
  expect(dt._triplanLocalSourceData.find(row=>row.id===2)).toMatchObject({code_label:'Automatique',scope_label:'Catégories ciblées',state_label:'Inactive',stack_label:'Cumulable'});
  promo(1).querySelector('[data-commerce-open]').click();expect(adapter.open).toHaveBeenLastCalledWith(1,'discount');
  options().onRowClick({id:2});expect(adapter.open).toHaveBeenLastCalledWith(2,'discount');
  page.selected('discount:1',['discount:1','product:2']);
  expect(promo(1).classList.contains('is-selected')).toBe(true);expect(promo(2).classList.contains('is-open')).toBe(false);
  // The open records follow the read: products and promotions together, each with its kind.
  expect(adapter.listed).toHaveBeenLastCalledWith(expect.arrayContaining([expect.objectContaining({id:9101,kind:'product'}),expect.objectContaining({id:1,kind:'discount',version:'d1'})]));
  page.update(window.TriplanNextCommerce.discount({...server.data.discounts[0],name:'Test — Été 2026'}));expect(promotion(1)[0]).toBe('Test — Été 2026');expect(reads()).toHaveLength(1);
  expect(counts()).toMatchObject({discounts:'2'});
});

test('narrow panes show one card per promotion, its name opening the record',async()=>{
  width=500;adapter.tab='discounts';page.mount(adapter);await page.activate();await settle();
  const list=document.querySelector('#commerce-discounts-list');expect(list.hidden).toBe(false);expect(list.querySelectorAll('.commerce-list-row')).toHaveLength(2);
  expect(text(list.querySelector('.commerce-list-row'))).toBe('Test — Été Code ETE2026 · 10 % Tout le catalogue · Sans limite de date Active Utilisations : 3 / 50');
  list.querySelector('[data-commerce-open="2"]').click();expect(adapter.open).toHaveBeenLastCalledWith(2,'discount');
});

test('« Nouvelle promotion » is the classic editor: checked before sending, sent once with its key, then opened',async()=>{
  adapter.tab='discounts';page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-commerce-create]').click();await settle();
  expect(dialog().dataset.title).toBe('Nouvelle promotion');expect([...form().querySelectorAll('legend')].map(text)).toEqual(['Règle','Validité et limites']);
  expect(form().elements.active.checked).toBe(true);expect([...form().elements.category_ids.options].map(option=>option.textContent)).toEqual(['Accessoires']);
  expect(page.hasDraft()).toBe(true);
  form().elements.name.value='Test — Rentrée';form().elements.value.value='120';await create();
  expect(discountSaves()).toHaveLength(0);expect(form().elements.value.validationMessage).toBe('Une remise en pourcentage ne peut pas dépasser 100 %.');
  form().elements.value.value='15';form().elements.code.value='rentree';
  form().elements.scope.value='products';form().elements.scope.dispatchEvent(new Event('change',{bubbles:true}));
  [...form().elements.product_ids.options].find(option=>option.value==='9101').selected=true;
  // A lost answer: the same form is sent again with the same key, and the server finds the promotion created first.
  server.answers.push(Object.assign(Error('Erreur réseau'),{status:0}));await create();
  expect(text(form().querySelector('[data-commerce-create-error]'))).toBe('Création non confirmée. Renvoyez-la : la promotion ne sera créée qu’une fois.');
  server.answers.push({discount:discount(3,'Test — Rentrée',{code:'RENTREE',value:15,scope:'products',product_ids:[9101]}),duplicate:true});await create();
  const sent={id:'0',request_key:'00000000-0000-4000-8000-000000000001',discount:{name:'Test — Rentrée',code:'RENTREE',type:'percent',value:15,scope:'products',product_ids:[9101],
    category_ids:[],starts_at:null,ends_at:null,minimum_amount:null,usage_limit:null,active:true,stackable:false,id:null}};
  expect(discountSaves()).toEqual([sent,sent]);
  expect(dialog().open).toBe(false);expect(adapter.notice).toHaveBeenLastCalledWith('Cette promotion avait déjà été créée : vérifiez ses informations.');
  expect(reads()).toHaveLength(2);expect(adapter.open).toHaveBeenLastCalledWith(3,'discount');expect(page.hasDraft()).toBe(false);
});

test('« Paramètres » is the classic form: typed changes stay over a reread until saved or cancelled',async()=>{
  adapter.tab='settings';page.mount(adapter);await page.activate();await settle();
  expect(view('settings').hidden).toBe(false);expect(document.querySelector('[data-commerce-create]').hidden).toBe(true);
  const checked=()=>Object.fromEntries(['native_commerce_enabled','shop_coming_soon','public_catalog_enabled','native_cart_enabled'].map(name=>[name,settingsForm().elements[name].checked]));
  expect(checked()).toEqual({native_commerce_enabled:false,shop_coming_soon:true,public_catalog_enabled:false,native_cart_enabled:true});
  expect(settingsForm().elements.default_low_stock_threshold.value).toBe('5');
  expect([...settingsForm().querySelectorAll('legend')].map(text)).toEqual(['Déploiement','Diffusion publique','Règles de stock']);
  expect(text(settingsForm())).toContain('Migration des produits : à terminer. L’activation la lance d’abord et échoue tant qu’un conflit reste.');
  const reset=()=>settingsForm().querySelector('[data-commerce-settings-reset]');expect(reset().disabled).toBe(true);
  settingsForm().elements.default_low_stock_threshold.value='3';settingsForm().elements.default_low_stock_threshold.dispatchEvent(new Event('input',{bubbles:true}));
  expect(reset().disabled).toBe(false);expect(page.hasDraft()).toBe(true);
  server.data.settings.default_low_stock_threshold=7;await page.reload({quiet:true});await settle();
  expect(settingsForm().elements.default_low_stock_threshold.value).toBe('3');
  reset().click();expect(settingsForm().elements.default_low_stock_threshold.value).toBe('7');expect(page.hasDraft()).toBe(false);
});

test('saving the settings sends the classic form; a refused migration shows its report and changes nothing',async()=>{
  adapter.tab='settings';page.mount(adapter);await page.activate();await settle();
  settingsForm().elements.native_commerce_enabled.checked=true;settingsForm().elements.native_commerce_enabled.dispatchEvent(new Event('change',{bubbles:true}));
  const migration={complete:false,failed:{12:'conflict'},readiness:{ready:false,items_pending:3,conflicting_fields:1}};
  server.answers.push(Object.assign(Error('La migration commerce doit etre complete et sans conflit avant l activation.'),{confirmed:true,status:409,data:{migration}}));
  settingsForm().querySelector('[data-commerce-settings-save]').click();await settle();
  expect(settingsSaves()).toEqual([{native_commerce_enabled:true,shop_coming_soon:true,public_catalog_enabled:false,native_cart_enabled:true,default_low_stock_threshold:5}]);
  const alert=settingsForm().querySelector('[data-commerce-settings-error]');expect(alert.hidden).toBe(false);
  expect(text(alert)).toBe('La migration commerce doit être complète et sans conflit avant l’activation. 3 produit(s) à migrer · 1 champ(s) en conflit · 1 échec(s) · migration incomplète');
  expect(settingsForm().elements.native_commerce_enabled.checked).toBe(true);expect(page.hasDraft()).toBe(true);
  // Saved: the form shows what the server kept, and the overview's mode follows.
  const saved={...server.data.settings,native_commerce_enabled:true,migration_ready:true};
  server.answers.push({settings:saved,migration:{complete:true}});settingsForm().querySelector('[data-commerce-settings-save]').click();await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Les paramètres de la Boutique ont été enregistrés.');expect(page.hasDraft()).toBe(false);
  expect(settingsForm().querySelector('[data-commerce-settings-error]').hidden).toBe(true);expect(text(settingsForm())).not.toContain('Migration des produits');
  page.select('overview');expect(text(document.querySelector('[data-commerce-mode]'))).toBe('Commerce natif activé');
});
