// « Boutique » product record (#654, part 2): the classic product editor by section. Several sections may be open at
// once; each save sends the whole product (the other sections as read) with the version it was opened with, and the
// other open sections follow the new version. A conflict keeps the draft; an unconfirmed save locks the record until
// it is read again. Images come from the shared media library; « Archiver » asks first.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const raw=(extra={})=>({id:9101,title:'Test — Gourde',slug:'test-gourde',short_description:'Courte',description:'<p>Longue <strong>description</strong></p>',sku:'TEST-GOURDE',category_id:'41',category_name:'Accessoires',type:'simple',
  regular_price:100,sale_price:null,current_price:100,sale_start:'',sale_end:'',manage_stock:true,stock_quantity:10,available_stock:9,reserved_stock:1,stock_status:'instock',low_stock_threshold:3,
  status:'publish',visibility:'visible',featured:false,featured_image_id:0,image_url:'',gallery_image_ids:[],gallery_images:[],version:'v1',...extra});
let P,host,controller,data,options;
const item=extra=>window.TriplanNextCommerce.product(raw(extra));
const card=key=>host.querySelector('[data-product-block="'+key+'"]');
const formOf=key=>card(key).querySelector('[data-product-form]');
const edit=key=>card(key).querySelector('[data-product-edit]').click();
const submit=async key=>{formOf(key).dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();};
const text=node=>node.innerHTML.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const facts=key=>Object.fromEntries([...card(key).querySelectorAll('dl > div')].map(node=>[text(node.querySelector('dt')),text(node.querySelector('dd'))]));
function mount(product=item()){
  host=document.createElement('div');host.className='commerce-product-workspace';document.body.append(host);
  data={save:jest.fn(),get:jest.fn(),archive:jest.fn(async()=>{})};
  options={data,notify:jest.fn(),onSaved:jest.fn(),onChange:jest.fn(),refresh:jest.fn(async()=>{}),adjust:jest.fn(),categories:()=>[{id:'41',name:'Accessoires'},{id:'42',name:'Textile'}]};
  controller=P.mount(host,product,options);return controller;
}
beforeEach(()=>{
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};window.TriplanNextConfig={commerce:{nonce:'shop-nonce'}};
  for(const file of ['commerce-data.js','commerce-product.js'])window.eval(read('assets/crm-next/'+file));P=window.PrototypeCommerceProduct;
});
afterEach(()=>{controller?.destroy();document.body.replaceChildren();for(const name of ['TriplanNextCommerce','PrototypeCommerceProduct','CrmMediaLibrary','hacked'])delete window[name];});

test('the record reads as the classic editor: identity, then one card per section with its pen',()=>{
  mount();
  expect(text(host.querySelector('.identity-name .badge'))).toBe('Produit boutique');expect(text(host.querySelector('#record-name'))).toBe('Test — Gourde');
  expect([...host.querySelectorAll('.identity-name .status-cell')].map(text)).toEqual(['Publié']);expect([...host.querySelectorAll('.identity-figures > div')].map(text)).toEqual(['Prix 100 MAD','Stock 9']);
  expect([...host.querySelectorAll('.commerce-product-card h3')].map(text)).toEqual(['Contenu','Images','Publication','Prix et promotion','Stock']);
  expect([...host.querySelectorAll('[data-product-edit]')].map(node=>node.getAttribute('aria-label'))).toEqual(['Modifier contenu','Modifier images','Modifier publication','Modifier prix et promotion','Modifier stock']);
  expect(facts('content')).toEqual({Nom:'Test — Gourde',Slug:'test-gourde','Catégorie':'Accessoires',Type:'Produit simple','Description courte':'Courte','Description complète':'Longue description'});
  expect(facts('publication')).toEqual({SKU:'TEST-GOURDE','État':'Publié','Visibilité':'Catalogue et recherche','Mis en avant':'Non'});
  expect(facts('pricing')).toEqual({'Prix régulier':'100 MAD','Prix promotionnel':'—','Période de promotion':'—','Prix actuel':'100 MAD'});
  expect(facts('stock')).toEqual({'Suivi du stock':'Oui','Quantité en stock':'10','Seuil de stock faible':'3',Niveau:'9 disponible(s)'});
  expect(text(card('media'))).toContain('Aucune image');expect(host.querySelector('.identity-note')).toBeNull();
  expect(P.actions(item(),{canAdjust:true}).map(entry=>entry.action)).toEqual(['edit','adjust','refresh','archive']);
});

test('a stored description is shown as inert text; an archived, untracked, out-of-stock product says so',()=>{
  mount(item({description:'<img src="x" onerror="window.hacked=1">Texte <b>gras</b>',status:'archived',manage_stock:false,stock_status:'outofstock',sale_price:80,current_price:80,sale_start:'2026-12-01 00:00:00',sale_end:'2026-12-31 23:59:00'}));
  expect(facts('content')['Description complète']).toBe('Texte gras');expect(card('content').querySelector('img')).toBeNull();expect(window.hacked).toBeUndefined();
  expect(text(host.querySelector('.identity-note'))).toBe('Produit archivé : enregistrer une section le remet en brouillon.');
  expect([...host.querySelectorAll('.identity-name .status-cell')].map(text)).toEqual(['Archivé','Rupture']);expect([...host.querySelectorAll('.identity-figures > div')].map(text)).toEqual(['Prix 80 MAD 100 MAD','Stock Non suivi']);
  expect(facts('stock')).toEqual({'Suivi du stock':'Non','Disponibilité':'Rupture'});
  expect(facts('pricing')).toMatchObject({'Période de promotion':'Du 01/12/2026 00:00 au 31/12/2026 23:59','Prix actuel':'80 MAD 100 MAD'});
  expect(P.actions(item({status:'archived'})).map(entry=>entry.action)).toEqual(['edit','refresh']);
});

test('two sections open together: each save sends the other sections as read, and the other draft follows the new version',async()=>{
  mount();
  edit('content');formOf('content').elements.title.value='Test — Gourde 75 cl';
  edit('pricing');formOf('pricing').elements.sale_price.value='80';
  expect(controller.hasDraft()).toBe(true);expect(card('content').querySelector('[data-product-save]').getAttribute('form')).toBe(formOf('content').id);
  data.save.mockResolvedValueOnce({product:item({sale_price:80,current_price:80,version:'v2'})});await submit('pricing');
  expect(data.save).toHaveBeenLastCalledWith(expect.objectContaining({title:'Test — Gourde',sale_price:80,regular_price:100,stock_quantity:10,manage_stock:true,low_stock_threshold:3,stock_status:'instock',status:'publish',category_id:'41',
    description:'<p>Longue <strong>description</strong></p>',featured_image_id:null,gallery_image_ids:[]}),{id:9101,version:'v1'});
  expect(formOf('pricing')).toBeNull();expect(facts('pricing')['Prix promotionnel']).toBe('80 MAD');
  expect(formOf('content').elements.title.value).toBe('Test — Gourde 75 cl');
  expect(options.onSaved).toHaveBeenLastCalledWith(expect.objectContaining({version:'v2'}));expect(options.notify).toHaveBeenLastCalledWith('Le produit a été enregistré.');
  data.save.mockResolvedValueOnce({product:item({title:'Test — Gourde 75 cl',sale_price:80,current_price:80,version:'v3'})});await submit('content');
  expect(data.save).toHaveBeenLastCalledWith(expect.objectContaining({title:'Test — Gourde 75 cl',sale_price:80}),{id:9101,version:'v2'});
  expect(controller.hasDraft()).toBe(false);expect(text(host.querySelector('#record-name'))).toBe('Test — Gourde 75 cl');
});

test('a conflict keeps the draft and says so; an unconfirmed save locks the record until it is read again',async()=>{
  mount();edit('content');formOf('content').elements.title.value='Test — Autre nom';
  data.save.mockRejectedValueOnce(Object.assign(Error('Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.'),{status:409,code:'conflict'}));await submit('content');
  expect(text(formOf('content').querySelector('[role="alert"]'))).toBe('Ce produit a changé depuis son ouverture. Actualisez-le avant de réessayer.');
  expect(formOf('content').elements.title.value).toBe('Test — Autre nom');expect(card('pricing').querySelector('[data-product-edit]').disabled).toBe(false);
  data.save.mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé. Actualisez le produit avant de réessayer.'),{uncertain:true}));await submit('content');
  expect(card('pricing').querySelector('[data-product-edit]').disabled).toBe(true);expect(card('content').querySelector('[data-product-save]').disabled).toBe(true);
  expect(card('content').querySelector('[data-product-cancel]').disabled).toBe(false);expect(controller.busy()).toBe(false);
  await submit('content');expect(data.save).toHaveBeenCalledTimes(2);
  controller.sync(item(),{fresh:true});expect(card('pricing').querySelector('[data-product-edit]').disabled).toBe(false);
  // Escape closes a section without saving.
  formOf('content').elements.title.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(formOf('content')).toBeNull();expect(controller.hasDraft()).toBe(false);
});

test('« Suivre le stock » shows its fields; an untracked product keeps the availability chosen',async()=>{
  mount();edit('stock');const form=formOf('stock');
  expect(form.elements.stock_quantity.closest('label').hidden).toBe(false);expect(form.elements.stock_status.closest('label').hidden).toBe(true);expect(form.elements.stock_status.disabled).toBe(true);
  form.elements.manage_stock.checked=false;form.elements.manage_stock.dispatchEvent(new Event('change',{bubbles:true}));
  expect(form.elements.stock_quantity.closest('label').hidden).toBe(true);expect(form.elements.low_stock_threshold.disabled).toBe(true);expect(form.elements.stock_status.disabled).toBe(false);
  form.elements.stock_status.value='outofstock';
  data.save.mockResolvedValueOnce({product:item({manage_stock:false,stock_status:'outofstock',version:'v2'})});await submit('stock');
  expect(data.save.mock.calls[0][0]).toMatchObject({manage_stock:false,stock_quantity:null,low_stock_threshold:3,stock_status:'outofstock'});
  expect(facts('stock')).toEqual({'Suivi du stock':'Non','Disponibilité':'Rupture'});
});

test('the images come from the shared media library, scoped to the product, and stay in the draft until saved',async()=>{
  mount(item({gallery_image_ids:[30],gallery_images:[{id:30,url:'https://example.test/30.jpg'}]}));
  let choose;window.CrmMediaLibrary={pick:jest.fn(()=>new Promise(resolve=>{choose=resolve;}))};
  edit('media');const button=card('media').querySelector('[data-product-pick="featured"]');button.click();
  expect(window.CrmMediaLibrary.pick).toHaveBeenLastCalledWith({multiple:false,selectedIds:[],recordId:9101,scope:'product',anchor:button});
  expect(controller.busy()).toBe(true);expect(card('content').querySelector('[data-product-edit]').disabled).toBe(true);
  choose([{id:31,url:'https://example.test/31.jpg',sizes:{thumbnail:{url:'https://example.test/31-150.jpg'}}}]);await settle();
  expect(controller.busy()).toBe(false);expect(card('media').querySelector('[data-product-media="featured"] img').getAttribute('src')).toBe('https://example.test/31-150.jpg');
  card('media').querySelector('[data-product-pick="gallery"]').click();
  expect(window.CrmMediaLibrary.pick).toHaveBeenLastCalledWith(expect.objectContaining({multiple:true,selectedIds:[30],scope:'product'}));
  choose([{id:30,url:'https://example.test/30.jpg'},{id:32,url:'https://example.test/32.jpg'},{id:33,url:'javascript:alert(1)'}]);await settle();
  expect(card('media').querySelectorAll('.commerce-gallery-item')).toHaveLength(3);expect(card('media').querySelectorAll('.commerce-gallery-item img')).toHaveLength(2);
  card('media').querySelector('[data-product-remove="30"]').click();
  data.save.mockResolvedValueOnce({product:item({featured_image_id:31,image_url:'https://example.test/31.jpg',gallery_image_ids:[32,33],version:'v2'})});await submit('media');
  expect(data.save.mock.calls[0][0]).toMatchObject({featured_image_id:31,gallery_image_ids:[32,33],title:'Test — Gourde'});
  // A closed picker changes nothing.
  edit('media');card('media').querySelector('[data-product-clear="featured"]').click();card('media').querySelector('[data-product-pick="featured"]').click();choose(null);await settle();
  expect(card('media').querySelector('[data-product-media="featured"] img')).toBeNull();
});

test('« Archiver » waits for the open sections, asks first, then reads the product again',async()=>{
  mount();edit('content');
  await controller.run('archive');expect(window.CrmConfirm.open).not.toHaveBeenCalled();expect(options.notify).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications avant cette action.');
  await controller.run('refresh');expect(options.refresh).not.toHaveBeenCalled();
  card('content').querySelector('[data-product-cancel]').click();
  window.CrmConfirm.open.mockResolvedValueOnce(false);await controller.run('archive');expect(data.archive).not.toHaveBeenCalled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Archiver ce produit ?',danger:true,confirmLabel:'Archiver',details:[{label:'Produit',value:'Test — Gourde'},{label:'SKU',value:'TEST-GOURDE'}]}));
  data.get.mockResolvedValueOnce(item({status:'archived',visibility:'hidden',version:'v2'}));await controller.run('archive');
  expect(data.archive).toHaveBeenCalledWith(9101);expect(options.notify).toHaveBeenCalledWith('Le produit a été archivé.');
  expect(text(host.querySelector('.commerce-identity .status-cell'))).toBe('Archivé');expect(options.onSaved).toHaveBeenLastCalledWith(expect.objectContaining({status:'archived'}));
  // Editing an archived product starts from a draft, as on the classic page.
  edit('publication');expect(formOf('publication').elements.status.value).toBe('draft');
  await controller.run('adjust');expect(options.adjust).toHaveBeenCalledWith(9101);
});
