// « Boutique » promotion record (#654, part 3): the classic promotion editor by section. Each save sends the whole
// promotion (the other section as read) with the version it was opened with; a conflict keeps the draft, an
// unconfirmed save locks the record until it is read again. « Archiver » asks first. The data module reads and writes
// the classic triplan_commerce_discount_* and settings actions.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const raw=(extra={})=>({id:40,name:'Test — Été',code:'ETE2026',type:'percent',value:10,scope:'products',product_ids:[9101,9999],category_ids:[],starts_at:'2026-06-01 00:00:00',ends_at:'2026-08-31 23:59:00',
  minimum_amount:'200',usage_limit:50,usage_count:3,active:true,stackable:false,status:'',version:'v1',...extra});
let D,host,controller,data,options,calls,answers;
const item=extra=>window.TriplanNextCommerce.discount(raw(extra));
const card=key=>host.querySelector('[data-discount-block="'+key+'"]');
const formOf=key=>card(key).querySelector('[data-discount-form]');
const edit=key=>card(key).querySelector('[data-discount-edit]').click();
const submit=async key=>{formOf(key).dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();};
const text=node=>node.innerHTML.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim();
const facts=key=>Object.fromEntries([...card(key).querySelectorAll('dl > div')].map(node=>[text(node.querySelector('dt')),text(node.querySelector('dd'))]));
function mount(discount=item()){
  host=document.createElement('div');host.className='commerce-discount-workspace';document.body.append(host);
  data={saveDiscount:jest.fn(),getDiscount:jest.fn(),archiveDiscount:jest.fn(async()=>{})};
  options={data,notify:jest.fn(),onSaved:jest.fn(),onChange:jest.fn(),refresh:jest.fn(async()=>{}),
    products:()=>[{id:9101,title:'Test — Gourde',sku:'TEST-GOURDE'},{id:9102,title:'Test — Casquette',sku:''}],categories:()=>[{id:'41',name:'Accessoires'},{id:'42',name:'Équipement'}]};
  controller=D.mount(host,discount,options);return controller;
}
beforeEach(()=>{
  jest.useFakeTimers({now:new Date(2026,6,15,12,0)});calls=[];answers=[];
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};window.TriplanNextConfig={commerce:{nonce:'shop-nonce'}};
  window.TriplanNextActions={request:jest.fn(async(action,values,_claims,opts)=>{calls.push({action,values,opts});const answer=answers.shift();if(answer instanceof Error)throw answer;return answer;})};
  for(const file of ['commerce-data.js','commerce-product.js','commerce-discount.js'])window.eval(read('assets/crm-next/'+file));D=window.PrototypeCommerceDiscount;
});
afterEach(()=>{controller?.destroy();controller=null;document.body.replaceChildren();jest.useRealTimers();for(const name of ['TriplanNextCommerce','PrototypeCommerceProduct','PrototypeCommerceDiscount','TriplanNextActions'])delete window[name];});

test('a promotion is read as the classic editor shows it; its state follows the switch and the dates',()=>{
  expect(item()).toMatchObject({id:40,kind:'discount',name:'Test — Été',type:'percent',value:10,product_ids:[9101,9999],minimum_amount:200,usage_limit:50,usage_count:3,archived:false,version:'v1',detailsLoaded:true});
  expect(window.TriplanNextCommerce.discount(raw({type:'fixed',scope:'odd',minimum_amount:'',name:'',status:'archived'}))).toMatchObject({type:'fixed',scope:'all',minimum_amount:null,name:'Promotion #40',archived:true});
  expect(()=>window.TriplanNextCommerce.discount({id:'x'})).toThrow('Une promotion reçue est invalide.');
  expect(D.label(item())).toBe('Active');
  expect(D.label(item({starts_at:'2026-07-20 00:00:00'}))).toBe('Planifiée');
  expect(D.label(item({ends_at:'2026-07-01 00:00:00'}))).toBe('Terminée');
  expect(D.label(item({active:false}))).toBe('Inactive');
  expect(D.label(item({active:true,status:'archived'}))).toBe('Archivée');
  expect([D.amount(item()),D.amount(item({type:'fixed',value:50}))]).toEqual(['10 %','50 MAD']);
  expect([D.code(item()),D.code(item({code:''}))]).toEqual(['Code ETE2026','Remise automatique']);
  expect([D.scope(item()),D.scope(item({scope:'all'}))]).toEqual(['Produits ciblés (2)','Tout le catalogue']);
  expect([D.usage(item()),D.usage(item({usage_limit:0}))]).toEqual(['3 / 50','3 / illimité']);
  expect([D.period(item()),D.period(item({starts_at:''})),D.period(item({ends_at:''})),D.period(item({starts_at:'',ends_at:''}))])
    .toEqual(['Du 01/06/2026 00:00 au 31/08/2026 23:59','Jusqu’au 31/08/2026 23:59','Dès le 01/06/2026 00:00','Sans limite de date']);
});

test('the record shows its identity and the two classic sections, each with its pen',()=>{
  mount();
  expect(text(host.querySelector('.identity-name .badge'))).toBe('Promotion boutique');expect(text(host.querySelector('#record-name'))).toBe('Test — Été');
  expect(text(host.querySelector('.identity-name .status-cell'))).toBe('Active');expect(text(host.querySelector('.identity-fact'))).toBe('10 % de remise');
  expect(text(host.querySelector('.contact-actions [data-record-copy-id="ETE2026"]'))).toBe('ETE2026');
  expect([...host.querySelectorAll('[data-discount-edit]')].map(node=>node.getAttribute('aria-label'))).toEqual(['Modifier règle','Modifier validité et limites']);
  // A target the list does not have any more keeps its number.
  expect(facts('rule')).toEqual({'Nom interne':'Test — Été','Code client':'ETE2026',Remise:'10 %',Application:'Produits ciblés','Produits ciblés':'Test — Gourde — TEST-GOURDE, Produit #9999'});
  expect(facts('limits')).toEqual({'Période':'Du 01/06/2026 00:00 au 31/08/2026 23:59','Panier minimum':'200 MAD',Utilisations:'3 / 50','État':'Active',Cumul:'Non cumulable'});
  expect(D.actions(item()).map(entry=>entry.action)).toEqual(['edit','refresh','archive']);
  controller.destroy();document.body.replaceChildren();
  mount(item({code:'',scope:'categories',category_ids:['42'],status:'archived',active:false,minimum_amount:null}));
  expect(text(host.querySelector('.identity-name .status-cell'))).toBe('Archivée');expect([...host.querySelectorAll('.identity-fact')].map(text)).toEqual(['10 % de remise','Remise automatique']);expect(host.querySelector('.contact-actions')).toBeNull();
  expect(text(host.querySelector('.identity-note'))).toBe('Promotion archivée : l’activer et l’enregistrer la remet en service.');
  expect(facts('rule')).toMatchObject({'Code client':'Remise automatique, sans code','Catégories ciblées':'Équipement'});expect(facts('limits')['Panier minimum']).toBe('Aucun');
  expect(D.actions(item({status:'archived'})).map(entry=>entry.action)).toEqual(['edit','refresh']);
});

test('a section saves the whole promotion with its version; the other open section follows the new version',async()=>{
  mount();
  edit('rule');const rule=formOf('rule');
  expect([...rule.elements.product_ids.selectedOptions].map(option=>option.value)).toEqual(['9101','9999']);
  expect(rule.querySelector('[data-discount-target="categories"]').hidden).toBe(true);expect(rule.elements.category_ids.disabled).toBe(true);
  edit('limits');formOf('limits').elements.usage_limit.value='80';
  rule.elements.name.value='Test — Été 2026';rule.elements.type.value='fixed';rule.elements.type.dispatchEvent(new Event('change',{bubbles:true}));rule.elements.value.value='25';
  expect(text(rule.querySelector('[data-discount-unit]'))).toBe('MAD');
  data.saveDiscount.mockResolvedValueOnce({discount:item({name:'Test — Été 2026',type:'fixed',value:25,version:'v2'})});await submit('rule');
  expect(data.saveDiscount).toHaveBeenLastCalledWith({name:'Test — Été 2026',code:'ETE2026',type:'fixed',value:25,scope:'products',product_ids:[9101,9999],category_ids:[],
    starts_at:'2026-06-01T00:00',ends_at:'2026-08-31T23:59',minimum_amount:200,usage_limit:50,active:true,stackable:false},{id:40,version:'v1'});
  expect(card('rule').querySelector('[data-discount-form]')).toBeNull();expect(options.onSaved).toHaveBeenCalledWith(expect.objectContaining({version:'v2'}));
  expect(options.notify).toHaveBeenLastCalledWith('La promotion a été enregistrée.');
  // The limits draft was opened at v1: it is sent with v2, the rule as saved.
  data.saveDiscount.mockResolvedValueOnce({discount:item({version:'v3'})});await submit('limits');
  expect(data.saveDiscount).toHaveBeenLastCalledWith(expect.objectContaining({name:'Test — Été 2026',value:25,usage_limit:80}),{id:40,version:'v2'});
  expect(controller.hasDraft()).toBe(false);
});

test('the classic checks run before sending; the code is cleaned as typed',async()=>{
  mount();edit('rule');const rule=formOf('rule');
  rule.elements.value.value='120';await submit('rule');
  expect(data.saveDiscount).not.toHaveBeenCalled();expect(rule.elements.value.validationMessage).toBe('Une remise en pourcentage ne peut pas dépasser 100 %.');
  rule.elements.code.value='été 2026!';rule.elements.code.dispatchEvent(new Event('input',{bubbles:true}));expect(rule.elements.code.value).toBe('ETE2026');
  edit('limits');const limits=formOf('limits');limits.elements.ends_at.value='2026-05-01T00:00';await submit('limits');
  expect(data.saveDiscount).not.toHaveBeenCalled();expect(limits.elements.ends_at.validationMessage).toBe('La date de fin doit être postérieure à la date de début.');
  // « Application » shows its targets only; the hidden choice is not sent.
  rule.elements.scope.value='all';rule.elements.scope.dispatchEvent(new Event('change',{bubbles:true}));
  expect(rule.querySelector('[data-discount-target="products"]').hidden).toBe(true);expect(rule.elements.product_ids.disabled).toBe(true);
});

test('a conflict keeps the draft with its message; an unconfirmed save locks the record until it is read again',async()=>{
  mount();edit('limits');formOf('limits').elements.usage_limit.value='80';
  data.saveDiscount.mockRejectedValueOnce(Object.assign(Error('Cette promotion a changé depuis son ouverture. Actualisez-la avant de réessayer.'),{status:409,code:'conflict'}));await submit('limits');
  expect(formOf('limits').elements.usage_limit.value).toBe('80');expect(text(formOf('limits').querySelector('[role="alert"]'))).toBe('Cette promotion a changé depuis son ouverture. Actualisez-la avant de réessayer.');
  data.saveDiscount.mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé. Actualisez la promotion avant de réessayer.'),{uncertain:true}));await submit('limits');
  expect(card('limits').querySelector('[data-discount-save]').disabled).toBe(true);expect(card('rule').querySelector('[data-discount-edit]').disabled).toBe(true);
  // Read again by the list: unlocked, the draft kept.
  controller.sync(item({version:'v2'}),{fresh:true});
  expect(card('rule').querySelector('[data-discount-edit]').disabled).toBe(false);expect(formOf('limits').elements.usage_limit.value).toBe('80');
});

test('« Archiver » asks first, then reads the promotion again; it waits for the open drafts',async()=>{
  mount();edit('rule');await controller.run('archive');
  expect(options.notify).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications avant cette action.');expect(window.CrmConfirm.open).not.toHaveBeenCalled();
  card('rule').querySelector('[data-discount-cancel]').click();
  window.CrmConfirm.open.mockResolvedValueOnce(false);await controller.run('archive');expect(data.archiveDiscount).not.toHaveBeenCalled();
  expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Archiver cette promotion ?',details:[{label:'Promotion',value:'Test — Été'},{label:'Code',value:'ETE2026'}],danger:true}));
  data.getDiscount.mockResolvedValueOnce(item({status:'archived',active:false,version:'v2'}));await controller.run('archive');await settle();
  expect(data.archiveDiscount).toHaveBeenCalledWith(40);expect(options.notify).toHaveBeenCalledWith('La promotion a été archivée.');
  expect(text(host.querySelector('.identity-name .status-cell'))).toBe('Archivée');expect(options.onSaved).toHaveBeenLastCalledWith(expect.objectContaining({archived:true}));
});

test('the data module sends the classic actions: a version for a change, a key for a new promotion, French refusals',async()=>{
  const C=window.TriplanNextCommerce;
  answers.push({discount:raw({version:'v2'})});
  await expect(C.saveDiscount({name:'Test',value:10},{id:40,version:'v1'})).resolves.toMatchObject({discount:{id:40,version:'v2'},duplicate:false});
  expect(calls[0]).toMatchObject({action:'triplan_commerce_discount_save',values:{id:'40',version:'v1'},opts:{nonce:'shop-nonce'}});expect(JSON.parse(calls[0].values.discount)).toEqual({name:'Test',value:10,id:40});
  answers.push({discount:raw({id:41}),duplicate:true});
  await expect(C.saveDiscount({name:'Test'},{request_key:'k-1'})).resolves.toMatchObject({discount:{id:41},duplicate:true});
  expect(calls[1].values).toMatchObject({id:'0',request_key:'k-1'});expect(calls[1].values.version).toBeUndefined();
  answers.push(Object.assign(Error('Ce code promotionnel existe deja.'),{confirmed:true,status:409}));
  await expect(C.saveDiscount({name:'Test'},{request_key:'k-2'})).rejects.toMatchObject({message:'Ce code promotionnel existe déjà.',status:409});
  answers.push(Object.assign(Error('Erreur réseau'),{status:0}));
  await expect(C.saveDiscount({name:'Test'},{request_key:'k-3'})).rejects.toMatchObject({message:'Création non confirmée. Renvoyez-la : la promotion ne sera créée qu’une fois.',uncertain:true});
  answers.push({discount:raw()});await expect(C.getDiscount(40)).resolves.toMatchObject({id:40});expect(calls.at(-1)).toMatchObject({action:'triplan_commerce_discount_get',values:{discount_id:'40'}});
  answers.push({discount_id:40});await C.archiveDiscount(40);expect(calls.at(-1)).toMatchObject({action:'triplan_commerce_discount_archive',values:{discount_id:'40'}});
});

test('the settings are saved as the classic form sends them; a refused migration keeps its report',async()=>{
  const C=window.TriplanNextCommerce,settings={native_commerce_enabled:true,shop_coming_soon:false,public_catalog_enabled:true,native_cart_enabled:false,default_low_stock_threshold:4};
  answers.push({settings:{...settings,migration_ready:true},migration:{complete:true}});
  await expect(C.saveSettings(settings)).resolves.toEqual({settings:{...settings,migration_ready:true},migration:{complete:true}});
  expect(calls[0]).toMatchObject({action:'triplan_commerce_settings_save',opts:{nonce:'shop-nonce'}});expect(JSON.parse(calls[0].values.settings)).toEqual(settings);
  const migration={complete:false,failed:[],readiness:{ready:false,items_pending:3,conflicting_fields:1}};
  answers.push(Object.assign(Error('La migration commerce doit etre complete et sans conflit avant l activation.'),{confirmed:true,status:409,data:{message:'…',migration}}));
  await expect(C.saveSettings(settings)).rejects.toMatchObject({message:'La migration commerce doit être complète et sans conflit avant l’activation.',status:409,migration});
});
