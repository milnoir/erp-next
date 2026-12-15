/* « Boutique » (#654): the classic /CRM/commerce data, read and written through its unchanged triplan_commerce_* actions
   (CommerceAdminAjax) with the page's own nonce (Shell::commerce). The server computes every amount, stock level and
   indicator; this file only reads them. A stock adjustment carries one key per form: a retry after a lost answer finds
   the first movement instead of adding a second one. A product change carries the version the product was read with
   (a change made since answers 409), a new product one key per form (a retry finds the product created first); a shop
   promotion the same (part 3). The settings are saved as the classic form sends them. */
(() => {
  'use strict';
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const REASONS={supplier_delivery:'Livraison fournisseur',manual_correction:'Correction manuelle',damaged:'Produit endommagé',customer_return:'Retour client',
    order_canceled:'Commande annulée',order_reserved:'Réservation commande',order_delivered:'Commande livrée',other:'Autre'};
  // The classic actions answer without accents; the new interface shows them in French.
  const MESSAGES=[[/^Acces refuse/i,'Accès refusé.'],[/^Produit introuvable|stock_item_not_found/i,'Ce produit n’existe plus.'],[/^Operation de stock invalide|invalid_adjustment/i,'Opération de stock invalide.'],
    [/stock_lock_unavailable/,'Le stock de ce produit est en cours de modification. Réessayez dans un instant.'],[/ledger_write_failed|ajustement du stock a echoue/i,'Le mouvement de stock n’a pas pu être enregistré. Réessayez.'],
    [/^Ce SKU est deja utilise/i,'Ce SKU est déjà utilisé par un autre produit.'],[/^Le prix regulier est obligatoire/i,'Le prix régulier est obligatoire.'],
    [/^Le prix promotionnel doit etre inferieur/i,'Le prix promotionnel doit être inférieur au prix régulier.'],[/^La fin de la promotion doit suivre/i,'La fin de la promotion doit suivre son début.'],
    [/^L image principale/i,'L’image principale choisie n’est pas une image valide.'],[/^Le type d un produit existant/i,'Le type d’un produit existant ne peut pas être changé ici.'],
    [/^Le stock n a pas pu etre enregistre/i,'Le stock n’a pas pu être enregistré. Réessayez.'],[/^Ce code promotionnel existe deja/i,'Ce code promotionnel existe déjà.'],
    [/^Une remise en pourcentage ne peut pas depasser/i,'Une remise en pourcentage ne peut pas dépasser 100 %.'],[/^Le nom, le type et la valeur de la promotion/i,'Le nom, le type et la valeur de la promotion sont obligatoires.'],
    [/^Selectionnez au moins un produit/i,'Sélectionnez au moins un produit pour cette promotion.'],[/^Selectionnez au moins une categorie/i,'Sélectionnez au moins une catégorie pour cette promotion.'],
    [/^Promotion introuvable/i,'Cette promotion n’existe plus.'],[/^Ce code fidelite reste gere/i,'Ce code fidélité est géré par le module Fidélité.'],
    [/^La migration commerce doit etre complete/i,'La migration commerce doit être complète et sans conflit avant l’activation.']];
  const french=message=>MESSAGES.find(([pattern])=>pattern.test(String(message||'')))?.[1]||String(message||'');
  const UNSURE='Mouvement non confirmé. Renvoyez-le sans le modifier : il ne sera enregistré qu’une fois.';
  async function request(action,values,{signal,write=false,unsure=UNSURE}={}){
    const nonce=window.TriplanNextConfig?.commerce?.nonce;if(!nonce)throw fail('Session de la boutique indisponible. Rechargez la page.');
    try{return await window.TriplanNextActions.request(action,values,undefined,{signal,nonce});}
    catch(error){
      if(error.name==='AbortError')throw error;
      if(!write)throw fail(french(error.message)||'Boutique indisponible. Réessayez.',{status:error.status});
      // A refusal is certain; a lost or failed answer may hide a recorded change.
      if(error.confirmed)throw fail(french(error.message),{status:error.status,code:error.code,data:error.data});
      throw fail(unsure,{uncertain:true,status:error.status});
    }
  }
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:null;
  const count=value=>Math.trunc(Number(value)||0);
  const amount=value=>value===null||value===undefined||value===''||!Number.isFinite(Number(value))?null:Number(value);
  const ids=value=>(Array.isArray(value)?value:[]).map(Number).filter(id=>Number.isSafeInteger(id)&&id>0);
  // A product as the classic editor reads it; `name`, `kind` and `detailsLoaded` let it open as a workspace tab.
  function product(raw){
    const id=Number(raw?.id);if(!Number.isSafeInteger(id)||id<1)throw fail('Un produit reçu est invalide.');
    const title=String(raw.title||'').trim()||'Produit #'+id;
    return {id,kind:'product',name:title,title,slug:String(raw.slug||''),short_description:String(raw.short_description||''),description:String(raw.description||''),
      sku:String(raw.sku||''),category_id:String(raw.category_id||''),category_name:!raw.category_name||raw.category_name==='Sans categorie'?'Sans catégorie':String(raw.category_name),
      type:raw.type==='variable'?'variable':'simple',regular_price:amount(raw.regular_price)??0,sale_price:amount(raw.sale_price),current_price:amount(raw.current_price)??0,
      sale_start:String(raw.sale_start||''),sale_end:String(raw.sale_end||''),
      manage_stock:raw.manage_stock===true,stock_quantity:count(raw.stock_quantity),available_stock:count(raw.available_stock),reserved_stock:count(raw.reserved_stock),
      stock_status:raw.stock_status==='outofstock'?'outofstock':'instock',low_stock_threshold:Math.max(0,count(raw.low_stock_threshold)),
      status:['publish','draft','archived'].includes(raw.status)?raw.status:'draft',visibility:['visible','catalog','search','hidden'].includes(raw.visibility)?raw.visibility:'visible',featured:raw.featured===true,
      featured_image_id:Math.max(0,count(raw.featured_image_id)),image_url:String(raw.image_url||''),gallery_image_ids:ids(raw.gallery_image_ids),
      gallery_images:(Array.isArray(raw.gallery_images)?raw.gallery_images:[]).map(image=>({id:Number(image?.id)||0,url:String(image?.url||'')})).filter(image=>image.id>0),
      version:String(raw.version||''),detailsLoaded:true};
  }
  // A shop promotion as the classic editor reads it (discountPayload); `name`, `kind` and `detailsLoaded` let it open as a
  // workspace tab. Its state (active, scheduled…) is worked out where it is shown, from its dates.
  function discount(raw){
    const id=Number(raw?.id);if(!Number.isSafeInteger(id)||id<1)throw fail('Une promotion reçue est invalide.');
    return {id,kind:'discount',name:String(raw.name||'').trim()||'Promotion #'+id,code:String(raw.code||''),type:raw.type==='fixed'?'fixed':'percent',value:amount(raw.value)??0,
      scope:['products','categories'].includes(raw.scope)?raw.scope:'all',product_ids:ids(raw.product_ids),category_ids:ids(raw.category_ids),
      starts_at:String(raw.starts_at||''),ends_at:String(raw.ends_at||''),minimum_amount:amount(raw.minimum_amount),usage_limit:Math.max(0,count(raw.usage_limit)),
      usage_count:Math.max(0,count(raw.usage_count)),active:raw.active===true,stackable:raw.stackable===true,archived:raw.status==='archived',version:String(raw.version||''),detailsLoaded:true};
  }
  // Motifs the server records on its own (InventoryService, the product editor), in French too.
  const SYSTEM={commerce_checkout:'Commande en ligne',commerce_order_cancelled:'Commande annulée',product_editor_save:'Fiche produit enregistrée',product_editor_disable_tracking:'Suivi du stock désactivé'};
  // The classic journal stores « motif: note »: the motif shows its label and the note stays beside it.
  function reason(text){
    const value=String(text||'').trim(),match=value.match(/^([a-z_]+)(?::\s*([\s\S]*))?$/),label=match&&(REASONS[match[1]]||SYSTEM[match[1]]);
    if(label)return {reason_key:match[1],reason_label:label,note:(match[2]||'').trim()};
    return {reason_key:'',reason_label:value||'Correction',note:''};
  }
  function movement(raw){
    const id=Number(raw?.id);if(!Number.isSafeInteger(id)||id<1)throw fail('Un mouvement de stock reçu est invalide.');
    return {id,product_id:Number(raw.product_id)||0,product_name:String(raw.product_name||'').trim()||'Produit #'+(Number(raw.product_id)||0),sku:String(raw.sku||''),
      delta:count(raw.delta),balance:count(raw.balance),operation:String(raw.operation||''),author:String(raw.author||'Système'),created_at:String(raw.created_at||''),...reason(raw.reason)};
  }
  function metrics(raw){
    const value=object(raw);if(!value)return null;const stock=object(value.stock)||{};
    return {revenue:amount(value.revenue)??0,orders:count(value.orders),products:count(value.products),stock_value:amount(value.stock_value)??0,low_stock:count(value.low_stock),out_of_stock:count(value.out_of_stock),
      stock:{available:count(stock.available),reserved:count(stock.reserved),tracked:count(stock.tracked)}};
  }
  // One read gives every tab what this person may see (the server leaves the others empty).
  async function dashboard({signal}={}){
    const data=await request('triplan_commerce_dashboard',{},{signal});
    const list=value=>Array.isArray(value)?value:[];
    return {metrics:metrics(data.metrics),products:list(data.products).map(product),movements:list(data.movements).map(movement),discounts:list(data.discounts).map(discount),
      settings:object(data.settings),categories:list(data.categories).map(item=>({id:String(item.id),name:String(item.name||'')}))};
  }
  // « Ajuster le stock »: the classic operation, quantity and motif; the server applies it under the product's lock.
  async function adjust(values){
    const body={product_id:String(values.product_id),operation:String(values.operation),quantity:String(Math.max(0,count(values.quantity))),reason:String(values.reason),note:String(values.note||''),request_key:String(values.request_key||'')};
    const data=await request('triplan_commerce_stock_adjust',body,{write:true}),result=object(data.movement)||{};
    return {balance:count(result.balance),duplicate:result.duplicate===true};
  }
  // One product, read again with its current version (CommerceAdminAjax::product_get).
  async function get(id,{signal}={}){
    const data=await request('triplan_commerce_product_get',{product_id:String(Number(id)||0)},{signal});
    if(!object(data.product))throw fail('Ce produit n’existe plus.',{status:404});
    return product(data.product);
  }
  // The classic editor's save (product_save) with the editor's whole payload. A change sends the version it was read
  // with; a new product sends its form's key. `duplicate` says the key had already created the product.
  async function save(payload,{id=0,version='',request_key=''}={}){
    const body={id:String(Number(id)||0),product:JSON.stringify({...payload,id:Number(id)||null})};
    if(id)body.version=String(version);else body.request_key=String(request_key);
    const unsure=id?'Enregistrement non confirmé. Actualisez le produit avant de réessayer.':'Création non confirmée. Renvoyez-la : le produit ne sera créé qu’une fois.';
    const data=await request('triplan_commerce_product_save',body,{write:true,unsure});
    if(!object(data.product))throw fail(unsure,{uncertain:true});
    return {product:product(data.product),duplicate:data.duplicate===true};
  }
  // « Archiver », as the classic button: the product becomes private, hidden and disabled; saving it brings it back.
  async function archive(id){
    await request('triplan_commerce_product_archive',{product_id:String(Number(id)||0)},{write:true,unsure:'Archivage non confirmé. Actualisez le produit avant de réessayer.'});
  }
  // One promotion, read again with its current version (CommerceAdminAjax::discount_get).
  async function getDiscount(id,{signal}={}){
    const data=await request('triplan_commerce_discount_get',{discount_id:String(Number(id)||0)},{signal});
    if(!object(data.discount))throw fail('Cette promotion n’existe plus.',{status:404});
    return discount(data.discount);
  }
  // The classic editor's save (discount_save): a change sends the version it was read with, a new promotion its form's key.
  async function saveDiscount(payload,{id=0,version='',request_key=''}={}){
    const body={id:String(Number(id)||0),discount:JSON.stringify({...payload,id:Number(id)||null})};
    if(id)body.version=String(version);else body.request_key=String(request_key);
    const unsure=id?'Enregistrement non confirmé. Actualisez la promotion avant de réessayer.':'Création non confirmée. Renvoyez-la : la promotion ne sera créée qu’une fois.';
    const data=await request('triplan_commerce_discount_save',body,{write:true,unsure});
    if(!object(data.discount))throw fail(unsure,{uncertain:true});
    return {discount:discount(data.discount),duplicate:data.duplicate===true};
  }
  // « Archiver », as the classic button: the promotion stops applying and shows as archived.
  async function archiveDiscount(id){
    await request('triplan_commerce_discount_archive',{discount_id:String(Number(id)||0)},{write:true,unsure:'Archivage non confirmé. Actualisez la promotion avant de réessayer.'});
  }
  // « Enregistrer les paramètres »: the classic form's values. Turning native commerce on runs the migration first; a
  // migration not complete answers 409 with its report (`migration`), and nothing is changed.
  async function saveSettings(settings){
    const body={settings:JSON.stringify(settings)};
    try{
      const data=await request('triplan_commerce_settings_save',body,{write:true,unsure:'Enregistrement non confirmé. Actualisez la Boutique pour vérifier les paramètres.'});
      if(!object(data.settings))throw fail('Enregistrement non confirmé. Actualisez la Boutique pour vérifier les paramètres.',{uncertain:true});
      return {settings:data.settings,migration:object(data.migration)};
    }catch(error){if(object(error.data?.migration))error.migration=error.data.migration;throw error;}
  }
  window.TriplanNextCommerce={dashboard,adjust,get,save,archive,getDiscount,saveDiscount,archiveDiscount,saveSettings,product,discount,movement,reason,french,REASONS};
})();
