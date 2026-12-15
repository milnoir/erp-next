// « Boutique » (#654) in the CRM Next shell: /CRM/commerce loads its own page instead of the placeholder, ?tab= picks the
// tab and its menu entry, a tab chosen on the page moves the address's tab and the menu entry with it, and the page is
// read again by the refresh and the heartbeat. ?product_id= opens a product's record (no lease), the page's reread
// keeps open products current, and a product saved or archived in its record updates its row. A shop promotion opens
// its own record (part 3), kept current the same way.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
const TABS=[['Vue d’ensemble','overview'],['Catalogue','catalog'],['Stock','stock'],['Promotions','discounts'],['Paramètres','settings']];
const item=(id,extra={})=>({id,title:'Test — Produit '+id,slug:'test-produit-'+id,short_description:'',description:'',sku:'TEST-'+id,category_id:'',category_name:'Sans catégorie',type:'simple',
  regular_price:200,sale_price:null,current_price:200,sale_start:'',sale_end:'',manage_stock:true,stock_quantity:12,available_stock:12,reserved_stock:0,stock_status:'instock',low_stock_threshold:3,
  status:'draft',visibility:'hidden',featured:false,featured_image_id:0,image_url:'',gallery_image_ids:[],gallery_images:[],version:'v'+id,...extra});
const promo=(id,extra={})=>({id,name:'Test — Promo '+id,code:'PROMO'+id,type:'percent',value:10,scope:'all',product_ids:[],category_ids:[],starts_at:'',ends_at:'',minimum_amount:'',usage_limit:0,usage_count:0,
  active:true,stackable:false,status:'',version:'p'+id,...extra});
let listeners,loadedScripts,leadApi,commercePage,pageAdapter,heartbeats,failPage,store,promos,requests;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/commerce?tab=stock',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2026-12-09T12:00:00Z'));listeners=[];loadedScripts=[];heartbeats=[];failPage=false;sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-commerce-token';
  for(const name of ['PrototypeCommercePage','PrototypeCommerceProduct','PrototypeCommerceDiscount','TriplanNextCommerce'])delete window[name];
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.TriplanNextData=leadApi;window.CrmCreate={configure:jest.fn(),open:jest.fn()};
  // The triplan_commerce_* actions, as CommerceAdminAjax answers them.
  store=[item(8101),item(8102,{title:'Test — Carnet',manage_stock:false})];promos=[promo(501)];requests=[];
  window.TriplanNextActions={request:jest.fn(async(action,values)=>{requests.push({action,...values});
    if(action==='triplan_commerce_dashboard')return {metrics:null,products:JSON.parse(JSON.stringify(store)),movements:[],discounts:JSON.parse(JSON.stringify(promos)),settings:null,categories:[]};
    const at=promos.findIndex(row=>row.id===Number(values.discount_id||values.id));
    if(action==='triplan_commerce_discount_get')return {discount:promos[at]};
    if(action==='triplan_commerce_discount_save'){const sent=JSON.parse(values.discount);promos[at]={...promos[at],name:sent.name,value:sent.value,version:'p-saved'};return {discount:promos[at]};}
    if(action==='triplan_commerce_discount_archive'){promos[at]={...promos[at],active:false,status:'archived',version:'p-archived'};return {discount_id:promos[at].id};}
    const index=store.findIndex(row=>row.id===Number(values.product_id||values.id));
    if(action==='triplan_commerce_product_save'){const sent=JSON.parse(values.product);store[index]={...store[index],title:sent.title,status:sent.status,version:'v-saved'};return {product:store[index]};}
    if(action==='triplan_commerce_product_archive'){store[index]={...store[index],status:'archived',visibility:'hidden',version:'v-archived'};return {archived:true};}
    if(action==='triplan_commerce_product_get')return {product:store[index]};
    return {};})};
  window.CrmConfirm={open:jest.fn(async()=>true)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(async()=>{}),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  // The page is a stand-in that keeps the adapter the application gives it and hands it the products it reads, as
  // commerce-page.js does.
  const listed=async()=>{const result=await window.TriplanNextCommerce.dashboard();pageAdapter.listed([...result.products,...result.discounts]);return true;};
  commercePage={mount:jest.fn(adapter=>{pageAdapter=adapter;}),activate:jest.fn(listed),reload:jest.fn(listed),filters:jest.fn(),invalidate:jest.fn(),selected:jest.fn(),update:jest.fn(),
    adjust:jest.fn(),canAdjust:jest.fn(()=>true),products:jest.fn(()=>store),categories:jest.fn(()=>[]),hasPending:jest.fn(()=>false),hasDraft:jest.fn(()=>false)};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='commerce-page.js'&&failPage){failPage=false;Promise.resolve().then(()=>node.onerror());return;}
    if(name==='commerce-page.js')window.PrototypeCommercePage=commercePage;
    else if(['commerce-data.js','commerce-product.js','commerce-discount.js'].includes(name))window.eval(read(name));
    node.onload();
  });
});
async function boot(query={tab:'stock'}){
  const links=TABS.map(([title,tab])=>({type:'url',title,page:'commerce',href:'http://localhost/CRM/commerce?tab='+tab,query:{tab},show_title:true}));
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce',user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['leads','commerce'],baseUrl:'http://localhost/CRM/',
    route:{page:'commerce',pipeline:'groupTrip',query,title:'Boutique'},navigation:{desktop:[{type:'submenu',title:'Boutique',icon:'fa-solid fa-store',children:links}]},creationTypes:{},
    commerce:{nonce:'shop-nonce',tabs:TABS.map(([,tab])=>tab)}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const watch=window.TriplanNextEditor.watchHeartbeat;window.TriplanNextEditor.watchHeartbeat=callback=>{heartbeats.push(callback);return watch?.(callback);};
  loadApp();await flush();
}
const current=()=>[...document.querySelectorAll('.expanded-nav [aria-current="page"]')].map(node=>[node.textContent.trim(),node.dataset.nextTab]);
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;
  delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('the page loads its own tabs in the list pane instead of the placeholder, with the tab of the address',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['commerce-data.js','commerce-product.js','commerce-discount.js','commerce-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('commerce.css');
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('commerce',{hasTabs:false});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(document.querySelector('.list-pane #commerce-page')).not.toBeNull();expect(document.querySelector('.skip-link').textContent).toBe('Aller à la boutique');
  expect(commercePage.mount).toHaveBeenCalledTimes(1);expect(commercePage.activate).toHaveBeenCalledTimes(1);
  expect(Object.keys(pageAdapter).sort()).toEqual(['listed','modal','notice','open','tab','tabChanged']);expect(pageAdapter.tab).toBe('stock');
  expect(window.PrototypeWorkspace.setProvider).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await window.TriplanNextApp.refresh();expect(commercePage.reload).toHaveBeenCalledWith({quiet:false});
  document.dispatchEvent(new Event('prototype:open-filters'));await flush();expect(commercePage.filters).toHaveBeenCalledTimes(1);
  // A movement being sent or an open « Ajuster le stock » keeps the browser from leaving.
  for(const guard of ['hasPending','hasDraft']){commercePage[guard].mockReturnValue(true);const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);commercePage[guard].mockReturnValue(false);}
});

test('each tab has its menu entry: the address picks it and a tab chosen on the page moves it',async()=>{
  await boot();
  expect([...document.querySelectorAll('.expanded-nav [data-next-page="commerce"]')].map(node=>node.dataset.nextTab)).toEqual(['overview','catalog','stock','discounts','settings']);
  expect(current()).toEqual([['Stock','stock']]);
  pageAdapter.tabChanged('discounts');expect(window.TriplanNextConfig.route.query).toEqual({tab:'discounts'});expect(current()).toEqual([['Promotions','discounts']]);
});

test('an unknown tab leaves the overview entry current; the page itself falls back to its first tab',async()=>{
  await boot({tab:'orders'});expect(current()).toEqual([['Vue d’ensemble','overview']]);expect(pageAdapter.tab).toBe('orders');
});

test('?product_id= opens the record from the page read, without a lease; the page keeps it current',async()=>{
  await boot({tab:'catalog',product_id:'8101'});
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('commerce',{hasTabs:true});
  expect(document.querySelector('[data-tab-id="product:8101"]')).not.toBeNull();
  expect(document.querySelector('#record-content .commerce-product-workspace #record-name').textContent).toBe('Test — Produit 8101');
  expect(document.querySelector('#record-content .identity-actions [data-context-header]')).not.toBeNull();
  expect(requests.filter(row=>row.action==='triplan_commerce_product_get')).toHaveLength(1);expect(leadApi.presence).not.toHaveBeenCalled();
  expect(commercePage.selected).toHaveBeenLastCalledWith('product:8101',['product:8101']);
  // A product changed elsewhere reaches its open record with the page's next read.
  store[0]={...store[0],title:'Test — Renommé ailleurs',version:'v2'};await commercePage.reload();await flush();
  expect(document.querySelector('#record-content #record-name').textContent).toBe('Test — Renommé ailleurs');
});

test('a product saved or archived in its record updates its row and its menu; « Ajuster le stock » is the page dialog',async()=>{
  await boot({tab:'catalog',product_id:'8101'});
  const spec=window.CrmNextHost.spec('product');
  expect(spec.actions(window.CrmNextWorkspace.record('product:8101')).map(entry=>entry.action)).toEqual(['edit','adjust','refresh','archive']);
  commercePage.canAdjust.mockReturnValue(false);expect(spec.actions(window.CrmNextWorkspace.record('product:8101')).map(entry=>entry.action)).toEqual(['edit','refresh','archive']);
  document.querySelector('[data-product-edit="content"]').click();
  const form=document.querySelector('[data-product-form]');form.querySelector('[name="title"]').value='Test — Nouveau nom';
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  const sent=requests.at(-1);expect(sent).toMatchObject({action:'triplan_commerce_product_save',id:'8101',version:'v8101'});expect(JSON.parse(sent.product)).toMatchObject({id:8101,title:'Test — Nouveau nom',regular_price:200,stock_quantity:12});
  expect(commercePage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:8101,title:'Test — Nouveau nom',version:'v-saved'}));
  expect(document.querySelector('[data-tab-id="product:8101"]').textContent).toContain('Test — Nouveau nom');
  await spec.run({key:'product:8101',action:'adjust'});expect(commercePage.adjust).toHaveBeenCalledWith(8101);
  await spec.run({key:'product:8101',action:'archive'});await flush();
  expect(requests.filter(row=>row.action==='triplan_commerce_product_archive')).toEqual([{action:'triplan_commerce_product_archive',product_id:'8101'}]);
  expect(commercePage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:8101,status:'archived'}));
  expect(spec.actions(window.CrmNextWorkspace.record('product:8101')).map(entry=>entry.action)).not.toContain('archive');
  await pageAdapter.open(8102);await flush();expect(window.CrmNextWorkspace.opened()).toEqual(['product:8101','product:8102']);
});

test('a promotion opens in its own record tab: saved with its version, archived, and kept current by the page reads',async()=>{
  await boot({tab:'discounts'});
  await pageAdapter.open(501,'discount');await flush();
  expect(window.CrmNextWorkspace.opened()).toEqual(['discount:501']);
  expect(document.querySelector('#record-content .commerce-discount-workspace #record-name').textContent).toBe('Test — Promo 501');
  expect(requests.filter(row=>row.action==='triplan_commerce_discount_get')).toHaveLength(1);expect(leadApi.presence).not.toHaveBeenCalled();
  const spec=window.CrmNextHost.spec('discount');
  expect(spec.actions(window.CrmNextWorkspace.record('discount:501')).map(entry=>entry.action)).toEqual(['edit','refresh','archive']);
  document.querySelector('[data-discount-edit="rule"]').click();
  const form=document.querySelector('[data-discount-form]');form.querySelector('[name="name"]').value='Test — Promo renommée';
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  const sent=requests.at(-1);expect(sent).toMatchObject({action:'triplan_commerce_discount_save',id:'501',version:'p501'});expect(JSON.parse(sent.discount)).toMatchObject({id:501,name:'Test — Promo renommée',code:'PROMO501',value:10});
  expect(commercePage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:501,kind:'discount',version:'p-saved'}));
  expect(document.querySelector('[data-tab-id="discount:501"]').textContent).toContain('Test — Promo renommée');
  // A change made elsewhere reaches the open promotion with the page's next read.
  promos[0]={...promos[0],value:20,version:'p2'};await commercePage.reload();await flush();
  expect(document.querySelector('#record-content .commerce-discount-value').textContent).toBe('20 %');
  await spec.run({key:'discount:501',action:'archive'});await flush();
  expect(requests.filter(row=>row.action==='triplan_commerce_discount_archive')).toEqual([{action:'triplan_commerce_discount_archive',discount_id:'501'}]);
  expect(commercePage.update).toHaveBeenLastCalledWith(expect.objectContaining({id:501,archived:true}));
  expect(spec.actions(window.CrmNextWorkspace.record('discount:501')).map(entry=>entry.action)).not.toContain('archive');
});

test('the page is read again quietly by the heartbeat, at most every 30 seconds; a failed load offers a retry',async()=>{
  await boot();
  const beat=heartbeats.at(-1);await beat();expect(commercePage.reload).toHaveBeenLastCalledWith({quiet:true});
  commercePage.reload.mockClear();await beat();expect(commercePage.reload).not.toHaveBeenCalled();
  jest.advanceTimersByTime(30001);await beat();expect(commercePage.reload).toHaveBeenCalledWith({quiet:true});
});

test('a page that fails to load offers a retry that loads it again',async()=>{
  failPage=true;await boot();
  expect(document.querySelector('#commerce-page').textContent).toContain('Boutique indisponible');expect(commercePage.mount).not.toHaveBeenCalled();
  document.querySelector('[data-action="retry-commerce-page"]').click();await flush();
  expect(loadedScripts.filter(name=>name==='commerce-page.js')).toHaveLength(2);expect(commercePage.mount).toHaveBeenCalledTimes(1);
});
