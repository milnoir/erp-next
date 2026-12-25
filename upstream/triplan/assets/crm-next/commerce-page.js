/* « Boutique » (#654): the classic /CRM/commerce page. The « Vue » choice shows its tabs (those this person may open)
   and keeps the open one in the address (?tab=), as the menu entries. « Vue d’ensemble » shows the classic indicators,
   the products at low stock and the last movements; « Catalogue » lists the products on the shared table, each opening
   its record (commerce-product.js), with « Nouveau produit »; « Stock » shows the stock summary and the movement journal
   on the shared table. « Ajuster le stock » records a movement with its motif (CommerceAdminAjax::stock_adjust), then the
   page is read again. « Promotions » lists the shop promotions on the shared table, each opening its record
   (commerce-discount.js), with « Nouvelle promotion »; « Paramètres » is the classic settings form, saved as one (part 3).
   One request reads everything (commerce-data.js); the server computes every amount, level and indicator. */
(() => {
  'use strict';
  const root=document.querySelector('#commerce-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',P=()=>window.PrototypeCommerceProduct,D=()=>window.PrototypeCommerceDiscount;
  const TABS=[['overview','Vue d’ensemble','chart-pie'],['catalog','Catalogue','box-open'],['stock','Stock','cubes'],['discounts','Promotions','tags'],['settings','Paramètres','sliders']];
  const METRICS=[['revenue','Chiffre d’affaires','coins','Commandes enregistrées'],['orders','Commandes','bag-shopping','Commandes boutique'],['products','Produits actifs','box','Publiés au catalogue'],
    ['stock_value','Valeur du stock','cubes','Au prix de vente'],['low_stock','Stock faible','arrow-trend-down','À réapprovisionner'],['out_of_stock','Ruptures','circle-xmark','Indisponibles en ligne']];
  const SUMMARY=[['available','Unités disponibles','cubes'],['reserved','Unités réservées','lock'],['tracked','Produits suivis','list-check']];
  const OPERATIONS=[['increase','Ajouter des unités'],['decrease','Retirer des unités'],['set','Définir le stock exact']];
  const MOTIFS=['supplier_delivery','manual_correction','damaged','customer_return','order_canceled','other'];
  // The classic settings switches, with their classic explanations.
  const SWITCHES=[['native_commerce_enabled','Commerce natif Triplan','Interrupteur principal. Gardez-le désactivé tant que la migration et les tests du tunnel ne sont pas validés.'],
    ['shop_coming_soon','Boutique « Bientôt disponible »','Les visiteurs voient une page d’attente : fiches, panier et commande sont fermés. L’équipe Boutique voit toujours la vraie boutique.'],
    ['public_catalog_enabled','Catalogue natif','Servir les fiches et listes depuis le CRM.'],['native_cart_enabled','Panier et commande natifs','Utiliser le panier Triplan à la place de WooCommerce.']];
  const number=value=>Number(value||0).toLocaleString('fr-FR');
  const money=value=>new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value)||0)+' MAD';
  const signed=value=>(value>0?'+':value<0?'−':'')+number(Math.abs(value));
  const when=value=>{const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);return parts?parts[3]+'/'+parts[2]+'/'+parts[1]+(parts[4]?' '+parts[4]+':'+parts[5]:''):'';};
  const image=value=>{if(!String(value||'').trim())return '';try{const url=new URL(value,location.origin);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  const uuid=()=>window.crypto?.randomUUID?.()||Array.from(window.crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  let api,data,active=false,disposed=false,wide=false,loaded=false,tabs=[],tab='overview',signature='';
  let state={metrics:null,products:[],movements:[],discounts:[],settings:null,categories:[]};
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,adjusting=null,creating=false,selectedKey=null,openedKeys=[],settingsDirty=false,savingSettings=false;
  const tables={},chromes={},zooms={catalog:100,stock:100,discounts:100},initializing={};
  const events=new AbortController();
  const canAdjust=()=>tabs.includes('stock');
  // The classic stock summary: the server's when the overview is allowed, else counted from the products read.
  function summary(){
    if(state.metrics)return state.metrics.stock;
    const tracked=state.products.filter(product=>product.manage_stock);
    return {available:tracked.reduce((sum,product)=>sum+product.available_stock,0),reserved:tracked.reduce((sum,product)=>sum+product.reserved_stock,0),tracked:tracked.length};
  }
  const lowStock=()=>state.products.filter(product=>product.manage_stock&&(product.stock_status==='outofstock'||product.available_stock<=product.low_stock_threshold)).sort((a,b)=>a.available_stock-b.available_stock).slice(0,6);
  const motif=row=>row.reason_label+(row.note?' — '+row.note:'');
  const entry=row=>({...row,date:row.created_at?row.created_at.replace(' ','T'):'',motif:motif(row)});
  const tone=delta=>delta>0?'is-positive':delta<0?'is-negative':'';
  const delta=row=>'<span class="commerce-delta '+tone(row.delta)+'">'+esc(signed(row.delta))+'</span>';
  const reasonCell=row=>'<span class="commerce-stack"><span>'+esc(row.reason_label)+'</span>'+(row.note?'<small class="commerce-note">'+esc(row.note)+'</small>':'')+'</span>';
  const productCell=row=>'<span class="commerce-stack"><strong>'+esc(row.product_name)+'</strong><small class="commerce-note">'+esc(row.sku?'SKU '+row.sku:'Sans SKU')+'</small></span>';
  const column=(key,title,display=row=>esc(row[key]||'—'),extra={})=>({data:key,name:key,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
  const figure=(key,title,display,extra={})=>column(key,title,display,{filterConfig:{type:'number'},className:'commerce-number-cell',width:'130px',...extra});
  const choice=(key,title,values,display,extra={})=>column(key,title,display,{filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))},...extra});
  function movementColumns(){
    return [
      column('date','Date',row=>row.created_at?esc(when(row.created_at)):'—',{filterConfig:{type:'date-range'},width:'150px'}),
      column('product_name','Produit',productCell,{className:'commerce-wrap-cell'}),
      figure('delta','Mouvement',delta),
      column('motif','Motif',reasonCell,{className:'commerce-wrap-cell',width:'260px'}),
      figure('balance','Nouveau stock',row=>esc(number(row.balance))),
      column('author','Auteur',undefined,{className:'commerce-wrap-cell',width:'160px'}),
    ];
  }
  /* ---------- Catalogue ---------- */
  // A product's table row: the classic columns, with their filter values.
  const productRow=product=>({...product,stock_state:P().stock(product).state,status_label:P().status(product).replace(/<[^>]+>/g,''),visibility_label:P().visibility(product)});
  const opener=product=>'<button type="button" class="table-contact-link commerce-open" data-commerce-open="'+product.id+'" data-admin-row-click-ignore>'+esc(product.title)+'<i class="fa-solid fa-folder-open commerce-open-marker" aria-hidden="true"></i></button>';
  const productMeta=product=>(product.sku?'SKU '+product.sku:'Sans SKU')+(product.featured?' · Mis en avant':'');
  const productName=product=>'<span class="commerce-product-cell">'+P().thumb(product.image_url)+'<span class="commerce-stack">'+opener(product)+'<small class="commerce-note">'+esc(productMeta(product))+'</small></span></span>';
  const stockCell=product=>{const level=P().stock(product);return '<span class="commerce-stack"><span class="commerce-badge '+level.tone+'">'+esc(level.label)+'</span><small class="commerce-note">'+esc(level.detail)+'</small></span>';};
  const stateCell=product=>'<span class="commerce-stack">'+P().status(product)+'<small class="commerce-note">'+esc(P().visibility(product))+'</small></span>';
  const adjustButton=product=>canAdjust()?'<div class="table-actions"><button type="button" class="icon-button" data-commerce-adjust-product="'+product.id+'" data-admin-row-click-ignore aria-label="'+esc('Ajuster le stock de '+product.title)+'" title="Ajuster le stock">'+icon('arrow-right-arrow-left')+'</button></div>':'';
  function productColumns(){
    const categories=[...new Set(['Sans catégorie',...state.categories.map(item=>item.name),...state.products.map(product=>product.category_name)])];
    // The stock column sorts by units available; an untracked product comes first.
    const sortable=render=>(value,type,row)=>type==='sort'?(row.manage_stock?row.available_stock:-1):render(value,type,row);
    const columns=[
      column('title','Produit',productName,{className:'commerce-wrap-cell'}),
      choice('category_name','Catégorie',categories,undefined,{className:'commerce-wrap-cell',width:'160px'}),
      figure('current_price','Prix',product=>P().price(product)),
      choice('stock_state','Stock',['En stock','Stock faible','Rupture','Non suivi'],stockCell,{width:'150px'}),
      choice('status_label','État',['Publié','Brouillon','Archivé'],stateCell,{width:'160px'}),
    ];
    columns[3].render=sortable(columns[3].render);
    // « Ajuster le stock » is the row's own action; the name opens the record.
    if(canAdjust())columns.push({data:'id',name:'actions',title:'Actions',className:'table-actions-cell table-actions-1',defaultContent:'',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,filterable:false,orderable:false,searchable:false,render:(value,type,row)=>type==='display'?adjustButton(row):''});
    return columns;
  }
  function productCard(product){
    const level=P().stock(product);
    return '<article class="commerce-list-row" data-id="'+product.id+'"><div class="commerce-product-cell">'+P().thumb(product.image_url)+'<div class="commerce-list-main"><strong>'+opener(product)+'</strong>'
      +'<span class="commerce-list-meta">'+esc(productMeta(product)+' · '+product.category_name)+'</span><span class="commerce-list-meta">'+P().price(product)+'<span class="commerce-badge '+level.tone+'">'+esc(level.label)+'</span></span>'
      +'<span class="commerce-list-meta">'+P().status(product)+esc(P().visibility(product))+'</span></div></div>'+adjustButton(product)+'</article>';
  }
  function movementCard(row){
    return '<article class="commerce-list-row"><div class="commerce-list-main"><strong>'+esc(row.product_name)+'</strong><span class="commerce-list-meta">'+esc([row.created_at?when(row.created_at):'',row.sku?'SKU '+row.sku:'Sans SKU'].filter(Boolean).join(' · '))+'</span>'
      +'<span class="commerce-list-meta">'+esc(motif(row))+'</span><span class="commerce-list-meta">'+esc('Nouveau stock '+number(row.balance)+' · '+row.author)+'</span></div>'+delta(row)+'</article>';
  }
  /* ---------- Promotions ---------- */
  const discountOpener=discount=>'<button type="button" class="table-contact-link commerce-open" data-commerce-open="'+discount.id+'" data-commerce-kind="discount" data-admin-row-click-ignore>'+esc(discount.name)+'<i class="fa-solid fa-folder-open commerce-open-marker" aria-hidden="true"></i></button>';
  const discountRow=discount=>({...discount,code_label:discount.code||'Automatique',scope_label:D().SCOPES[discount.scope],period_label:D().period(discount),state_label:D().label(discount),stack_label:discount.stackable?'Cumulable':'Non cumulable'});
  const codeCell=discount=>discount.code?'<code class="commerce-code">'+esc(discount.code)+'</code>':'<span class="commerce-note">Remise automatique</span>';
  function discountColumns(){
    return [
      column('name','Promotion',discountOpener,{className:'commerce-wrap-cell'}),
      column('code_label','Code',codeCell,{width:'150px'}),
      figure('value','Remise',row=>esc(D().amount(row))),
      choice('scope_label','Application',Object.values(D().SCOPES),row=>esc(D().scope(row)),{width:'170px'}),
      // The period sorts by its start; a promotion without one comes first.
      column('period_label','Période',undefined,{className:'commerce-wrap-cell',width:'210px',render:(value,type,row)=>type==='display'?esc(row.period_label):type==='sort'?row.starts_at:row.period_label}),
      figure('usage_count','Utilisations',row=>esc(D().usage(row))),
      choice('state_label','État',Object.values(D().STATES).map(([text])=>text),row=>D().badge(row),{width:'130px'}),
      choice('stack_label','Cumul',['Cumulable','Non cumulable'],undefined,{width:'140px'}),
    ];
  }
  function discountCard(discount){
    return '<article class="commerce-list-row" data-id="'+discount.id+'"><div class="commerce-list-main"><strong>'+discountOpener(discount)+'</strong>'
      +'<span class="commerce-list-meta">'+esc(D().code(discount)+' · '+D().amount(discount))+'</span><span class="commerce-list-meta">'+esc(D().scope(discount)+' · '+D().period(discount))+'</span>'
      +'<span class="commerce-list-meta">'+D().badge(discount)+esc('Utilisations : '+D().usage(discount))+'</span></div></article>';
  }
  // The three listings share the table tools, the pagination and the narrow card list's behaviour.
  const LISTS={
    catalog:{region:'#commerce-catalog-region',host:'#commerce-catalog-datatable',list:'#commerce-catalog-list',rows:()=>state.products.map(productRow),card:productCard,columns:productColumns,filters:'Filtres du catalogue',
      options:{key:'crm-next-commerce-products',tableId:'commerce-products-table',columnPrefsKey:'nextCommerceProductsCols',pageSizePrefsKey:'nextCommerceProductsPageSize',rowIdPrefix:'commerce-product-',onRowClick:row=>open(row.id),
        localDatatableOverrides:{order:[[0,'asc']],language:{emptyTable:'Aucun produit',zeroRecords:'Aucun produit ne correspond aux filtres'}}},
      empty:filtered=>state.products.length?{title:'Aucun produit',detail:filtered?'Aucun résultat ne correspond aux filtres.':'Aucun produit dans le catalogue.',glyph:'box-open'}:{title:'Aucun produit',detail:'Créez le premier produit du catalogue.',glyph:'box-open'}},
    stock:{region:'#commerce-table-region',host:'#commerce-datatable',list:'#commerce-list',rows:()=>state.movements.map(entry),card:movementCard,columns:movementColumns,filters:'Filtres des mouvements de stock',
      options:{key:'crm-next-commerce-movements',tableId:'commerce-movements-table',columnPrefsKey:'nextCommerceMovementsCols',pageSizePrefsKey:'nextCommerceMovementsPageSize',rowIdPrefix:'commerce-movement-',
        localDatatableOverrides:{order:[[0,'desc']],language:{emptyTable:'Aucun mouvement enregistré',zeroRecords:'Aucun mouvement ne correspond aux filtres'}}},
      empty:filtered=>({title:'Aucun mouvement',detail:filtered?'Aucun résultat ne correspond aux filtres.':'Utilisez « Ajuster le stock » pour ajouter le premier mouvement.',glyph:'clock-rotate-left'})},
    discounts:{region:'#commerce-discounts-region',host:'#commerce-discounts-datatable',list:'#commerce-discounts-list',rows:()=>state.discounts.map(discountRow),card:discountCard,columns:discountColumns,filters:'Filtres des promotions',
      options:{key:'crm-next-commerce-discounts',tableId:'commerce-discounts-table',columnPrefsKey:'nextCommerceDiscountsCols',pageSizePrefsKey:'nextCommerceDiscountsPageSize',rowIdPrefix:'commerce-discount-',onRowClick:row=>open(row.id,'discount'),
        localDatatableOverrides:{order:[[0,'asc']],language:{emptyTable:'Aucune promotion',zeroRecords:'Aucune promotion ne correspond aux filtres'}}},
      empty:filtered=>({title:'Aucune promotion',detail:filtered?'Aucun résultat ne correspond aux filtres.':'Créez une remise planifiée ou un code promotionnel.',glyph:'tags'})},
  };
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="commerce-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="commerce-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,text])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(text)+'</span><span data-pipe-count></span></button>').join('')+'</div></div>';
  const kpi=(key,text,glyph,hint='',attribute='data-commerce-metric')=>'<div class="commerce-kpi">'+icon(glyph)+'<div><strong '+attribute+'="'+key+'">—</strong><span>'+text+'</span>'+(hint?'<small>'+hint+'</small>':'')+'</div></div>';
  const block=key=>'<div class="data-block commerce-data-block"><div id="'+LISTS[key].region.slice(1)+'" class="table-region"><div id="'+LISTS[key].host.slice(1)+'"></div></div><div id="'+LISTS[key].list.slice(1)+'" class="commerce-list" tabindex="-1" hidden></div></div>';
  root.innerHTML='<header class="list-header commerce-list-header"><div class="commerce-pipeline crm-pipe-bar" data-lead-pipeline="commerce"></div><div id="commerce-table-tools" class="table-tools"></div>'
    +'<button type="button" class="icon-button" data-commerce-adjust data-commerce-adjust-header aria-label="Ajuster le stock" title="Ajuster le stock" hidden>'+icon('arrow-right-arrow-left')+'</button>'
    +'<button type="button" class="icon-button" data-commerce-create aria-label="Nouveau produit" title="Nouveau produit" hidden>'+icon('plus')+'</button>'
    +'<button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header>'
    +'<div class="commerce-load-error" role="alert" hidden></div>'
    +'<div class="commerce-view commerce-overview" data-commerce-view="overview" hidden><p class="commerce-mode" data-commerce-mode hidden></p>'
    +'<section class="commerce-kpis" aria-label="Indicateurs de la boutique">'+METRICS.map(([key,text,glyph,hint])=>kpi(key,text,glyph,hint)).join('')+'</section>'
    +'<div class="commerce-overview-grid"><section class="commerce-card" aria-labelledby="commerce-low-title"><header class="commerce-card-head"><h2 id="commerce-low-title">Produits à stock faible</h2><button type="button" class="button soft" data-commerce-tab-open="stock">Voir le stock</button></header><div class="commerce-compact" data-commerce-low></div></section>'
    +'<section class="commerce-card" aria-labelledby="commerce-recent-title"><header class="commerce-card-head"><h2 id="commerce-recent-title">Derniers mouvements</h2><button type="button" class="button soft" data-commerce-adjust>Ajouter un mouvement</button></header><div class="commerce-compact" data-commerce-recent></div></section></div></div>'
    +'<div class="commerce-view commerce-catalog" data-commerce-view="catalog" hidden>'+block('catalog')+'</div>'
    +'<div class="commerce-view commerce-stock" data-commerce-view="stock" hidden><section class="commerce-kpis commerce-kpis--summary" aria-label="Résumé du stock">'+SUMMARY.map(([key,text,glyph])=>kpi(key,text,glyph,'','data-commerce-summary')).join('')+'</section>'+block('stock')+'</div>'
    +'<div class="commerce-view commerce-discounts" data-commerce-view="discounts" hidden>'+block('discounts')+'</div>'
    +'<div class="commerce-view commerce-settings" data-commerce-view="settings" hidden><form class="commerce-card commerce-form commerce-settings-form" data-commerce-settings novalidate aria-label="Paramètres de la Boutique"></form></div>'
    +'<footer id="commerce-table-pagination" hidden></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.commerce-list-header'),{expand:'.pane-expand',tools:'#commerce-table-tools',quick:'.commerce-pipeline',extras:'[data-commerce-adjust-header],[data-commerce-create]'});
  window.PrototypeSkeleton.shapes.commerceTable=()=>window.PrototypeSkeleton.table(movementColumns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.commerceCatalogTable=()=>window.PrototypeSkeleton.table(['Produit','Catégorie','Prix','Stock','État']);
  window.PrototypeSkeleton.shapes.commerceDiscountsTable=()=>window.PrototypeSkeleton.table(['Promotion','Code','Remise','Application','Période','Utilisations','État']);
  window.PrototypeSkeleton.shapes.commerceSettings=()=>'<div class="skeleton-stack">'+Array.from({length:6},(_,index)=>'<span class="skeleton-bar" style="width:'+(index%2?40:70)+'%"></span>').join('')+'</div>';
  window.PrototypeSkeleton.shapes.commerceList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="commerce-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:56%"></span><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:40%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  window.PrototypeSkeleton.shapes.commerceOverview=()=>'<div class="commerce-overview-grid">'+Array.from({length:2},()=>'<section class="commerce-card"><div class="skeleton-stack">'+Array.from({length:4},()=>'<span class="skeleton-bar" style="width:'+(50+Math.round(Math.random()*40))+'%"></span>').join('')+'</div></section>').join('')+'</div>';
  const counts=()=>({overview:'',catalog:loaded?number(state.products.length):'',stock:loaded?number(state.movements.length):'',discounts:loaded?number(state.discounts.length):'',settings:''});
  function syncPipeline(){const field=q('[data-pipe-field="tab"]');if(field)window.TriplanPipelineDropdown.set(field,tab,counts());}
  function showError(error){const host=q('.commerce-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Boutique indisponible.')+'</span><button type="button" class="button" data-commerce-retry>Réessayer</button>';}
  const thumb=product=>{const url=image(product.image_url);return url?'<img class="commerce-thumb" src="'+esc(url)+'" alt="" loading="lazy" decoding="async">':'<span class="commerce-thumb">'+icon('box')+'</span>';};
  const empty=(glyph,title,detail)=>'<div class="commerce-empty">'+icon(glyph)+'<strong>'+esc(title)+'</strong><span>'+esc(detail)+'</span></div>';
  function overview(){
    const metrics=state.metrics;
    root.querySelectorAll('[data-commerce-metric]').forEach(node=>{const key=node.dataset.commerceMetric;node.textContent=loaded&&metrics?(['revenue','stock_value'].includes(key)?money(metrics[key]):number(metrics[key])):'—';});
    const settings=state.settings,mode=q('[data-commerce-mode]');mode.hidden=!settings;
    if(settings){const on=settings.native_commerce_enabled===true;mode.classList.toggle('is-native',on);mode.innerHTML='<span class="commerce-mode-dot" aria-hidden="true"></span>'+esc(on?'Commerce natif activé':'Commerce natif désactivé — mode de migration sécurisé');}
    const low=lowStock();
    q('[data-commerce-low]').innerHTML=!loaded?'':low.length?low.map(product=>{
      const level=number(product.available_stock)+' dispo.',kind=product.available_stock<=0?'is-danger':'is-warning';
      const badge=canAdjust()?'<button type="button" class="commerce-badge '+kind+'" data-commerce-adjust-product="'+product.id+'" aria-label="'+esc('Ajuster le stock de '+product.title+' : '+number(product.available_stock)+' disponible(s)')+'" title="Ajuster le stock">'+esc(level)+'</button>':'<span class="commerce-badge '+kind+'">'+esc(level)+'</span>';
      return '<div class="commerce-row">'+thumb(product)+'<div class="commerce-row-main"><strong>'+esc(product.title)+'</strong><span>'+esc((product.sku||'Sans SKU')+' · seuil '+number(product.low_stock_threshold))+'</span></div>'+badge+'</div>';
    }).join(''):empty('circle-check','Aucune alerte stock','Tous les produits suivis sont au-dessus de leur seuil.');
    const recent=state.movements.slice(0,5);
    q('[data-commerce-recent]').innerHTML=!loaded?'':recent.length?recent.map(row=>'<div class="commerce-row"><span class="commerce-thumb">'+icon('arrow-right-arrow-left')+'</span><div class="commerce-row-main"><strong>'+esc(row.product_name)+'</strong><span>'+esc(row.reason_label+(row.created_at?' · '+when(row.created_at):''))+'</span></div>'+delta(row)+'</div>').join('')
      :empty('clock-rotate-left','Aucun mouvement','Les ajustements de stock apparaîtront ici.');
    root.querySelectorAll('.commerce-overview [data-commerce-adjust],[data-commerce-tab-open]').forEach(node=>{node.hidden=!canAdjust();});
  }
  // The open products and promotions are marked in their listing; the focused one stands out (U26).
  function highlight(){
    const keys=new Set(openedKeys.map(String)),focused=String(selectedKey);
    root.querySelectorAll('.commerce-open[data-commerce-open]').forEach(node=>{const key=(node.dataset.commerceKind||'product')+':'+node.dataset.commerceOpen;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll(':is(.commerce-catalog,.commerce-discounts) :is(tbody tr,.commerce-list-row)').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.commerce-open.is-open'));node.classList.toggle('is-selected',!!node.querySelector('.commerce-open[aria-current="true"]'));});
  }
  // A listing's empty message, the same for its cards and its wide table.
  function emptyState(key){const dt=tables[key].getDatatable(),filtered=dt.search()||Object.keys(dt._triplanColFilters||{}).length;return window.PrototypeRecords.empty({...LISTS[key].empty(filtered),action:null});}
  function draw(){
    const list=LISTS[tab],table=tables[tab];
    if(list&&!wide&&table){
      const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();
      q(list.list).innerHTML=shown.length?shown.map(list.card).join(''):emptyState(tab);
    }
    if(tab==='catalog'||tab==='discounts')highlight();
  }
  // A listing's rows follow the data read; the table mounts the first time its tab is shown.
  function listing(key){
    if(!loaded)return;const table=tables[key];if(!table){void init(key);return;}
    table.currentData=LISTS[key].rows();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(false);draw();
  }
  function stock(){
    const values=summary();root.querySelectorAll('[data-commerce-summary]').forEach(node=>{node.textContent=loaded?number(values[node.dataset.commerceSummary]):'—';});
    listing('stock');
  }
  /* ---------- Paramètres ---------- */
  // The classic form; typed changes stay until « Enregistrer les paramètres » or « Annuler », the page's rereads included.
  function migrationNote(settings){
    if(settings.native_commerce_enabled===true)return '';
    return settings.migration_ready===true?'Migration des produits : prête.':'Migration des produits : à terminer. L’activation la lance d’abord et échoue tant qu’un conflit reste.';
  }
  function settingsForm(){
    const settings=state.settings||{},{toggle,field}=P().ui,on=name=>settings[name]===true,[native,soon,catalog,cart]=SWITCHES.map(([name,title,hint])=>toggle(name,title,hint,on(name)));
    const threshold=Number.isFinite(Number(settings.default_low_stock_threshold))?Math.max(0,Math.trunc(Number(settings.default_low_stock_threshold))):5,note=migrationNote(settings);
    return '<header class="commerce-card-head commerce-wide"><h2>Paramètres de la Boutique</h2></header><div class="record-edit-state is-error commerce-wide" data-commerce-settings-error role="alert" hidden><span></span><small></small></div>'
      +'<fieldset class="commerce-fieldset"><legend>Déploiement</legend>'+native+(note?'<p class="commerce-hint commerce-wide">'+esc(note)+'</p>':'')+soon+'</fieldset>'
      +'<fieldset class="commerce-fieldset"><legend>Diffusion publique</legend>'+catalog+cart+'</fieldset>'
      +'<fieldset class="commerce-fieldset"><legend>Règles de stock</legend>'+field('Seuil de stock faible par défaut','<input type="number" name="default_low_stock_threshold" min="0" step="1" inputmode="numeric" required value="'+threshold+'">',{hint:'Proposé pour chaque nouveau produit.'})+'</fieldset>'
      +'<p class="commerce-help commerce-wide">Les changements prennent effet après enregistrement.</p>'
      +'<div class="dialog-actions commerce-wide"><button type="button" class="button" data-commerce-settings-reset disabled>Annuler</button><button class="button primary" data-commerce-settings-save>Enregistrer les paramètres</button></div>';
  }
  function settings(){
    const form=q('[data-commerce-settings]');if(settingsDirty||savingSettings||!loaded)return;
    window.PrototypeControls.release(form);form.innerHTML=settingsForm();window.PrototypeControls.enhance(form);
  }
  // A refusal of the migration shows its report under the message.
  function report(migration){
    if(!migration)return '';const readiness=migration.readiness||{},failed=Object.keys(migration.failed||{}).length,parts=[];
    if(Number(readiness.items_pending))parts.push(number(readiness.items_pending)+' produit(s) à migrer');
    if(Number(readiness.conflicting_fields))parts.push(number(readiness.conflicting_fields)+' champ(s) en conflit');
    if(failed)parts.push(number(failed)+' échec(s)');
    if(migration.complete!==true)parts.push('migration incomplète');
    return parts.join(' · ');
  }
  function settingsError(form,message='',migration=null){
    const alert=form.querySelector('[data-commerce-settings-error]');if(!alert)return;alert.hidden=!message;alert.querySelector('span').textContent=message;const detail=report(migration);alert.querySelector('small').textContent=detail;alert.querySelector('small').hidden=!detail;
  }
  function lockSettings(form,busy){
    form.querySelectorAll('input,button').forEach(node=>{node.disabled=busy;});const save=form.querySelector('[data-commerce-settings-save]');
    save.setAttribute('aria-busy',String(busy));save.textContent=busy?'Enregistrement…':'Enregistrer les paramètres';form.querySelector('[data-commerce-settings-reset]').disabled=busy||!settingsDirty;window.PrototypeControls.enhance(form);
  }
  // Turning native commerce on runs the migration on the server first; a migration not complete changes nothing.
  async function saveSettings(form){
    if(savingSettings||!state.settings||!form.reportValidity())return;
    const values={};for(const [name] of SWITCHES)values[name]=form.elements[name].checked;
    values.default_low_stock_threshold=Math.max(0,Math.trunc(Number(form.elements.default_low_stock_threshold.value)||0));
    savingSettings=true;settingsError(form);lockSettings(form,true);
    try{
      const result=await data.saveSettings(values);if(disposed)return;
      savingSettings=false;settingsDirty=false;state={...state,settings:result.settings};signature='';
      api.notice('Les paramètres de la Boutique ont été enregistrés.');render();q('[data-commerce-settings-save]')?.focus();
    }catch(error){if(disposed)return;savingSettings=false;lockSettings(form,false);settingsError(form,error.message,error.migration);}
  }
  // Each listing's own table tools and pagination show with its tab.
  function chromeFor(){for(const [key,chrome] of Object.entries(chromes)){chrome.toolbar.style.display=key===tab?'':'none';chrome.footer.style.display=key===tab?'':'none';}}
  function layout(){
    root.querySelectorAll('[data-commerce-view]').forEach(node=>{node.hidden=node.dataset.commerceView!==tab;});
    const listed=!!LISTS[tab];q('#commerce-table-tools').hidden=!listed||!wide;q('#commerce-table-pagination').hidden=!listed;chromeFor();
    q('[data-commerce-adjust-header]').hidden=tab!=='stock'||!canAdjust();
    const create=q('[data-commerce-create]'),text=tab==='discounts'?'Nouvelle promotion':'Nouveau produit';create.hidden=!['catalog','discounts'].includes(tab);create.setAttribute('aria-label',text);create.title=text;
    resize();
  }
  function render(){
    syncPipeline();layout();
    if(tab==='overview')overview();else if(tab==='stock')stock();else if(tab==='settings')settings();else listing(tab);
  }
  function resize(){
    if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;const listed=!!LISTS[tab];
    pane.classList.toggle('is-datatable',wide&&listed);
    for(const list of Object.values(LISTS)){q(list.region).hidden=!wide;q(list.list).hidden=wide;}
    q('#commerce-table-pagination').classList.toggle('is-list',!wide);q('#commerce-table-tools').hidden=!listed||!wide;
    if(changed&&listed){if(wide)tables[tab]?.getDatatable().columns.adjust();else draw();}
  }
  function footer(key){
    const chrome=chromes[key];if(!chrome)return;
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-commerce-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-commerce-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-commerce-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-commerce-zoom="reset"]').textContent=zooms[key]+' %';stepper.firstElementChild.disabled=zooms[key]<=50;stepper.lastElementChild.disabled=zooms[key]>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  function init(key){
    return initializing[key] ||= (async()=>{
      await window.PrototypeCollectionTable.dependencies();if(disposed||!active||tables[key])return;
      const list=LISTS[key];
      const table=tables[key]=window.TriplanAdminDatatableFramework.mount({mode:'local',hostSelector:list.host,container:root,data:list.rows(),pageLength:20,localDataSort:true,selectable:false,columns:list.columns(),...list.options});
      const dt=table.getDatatable(),chrome=chromes[key]=window.TriplanDatatableChrome.mount(dt);q('#commerce-table-tools').append(chrome.toolbar);q('#commerce-table-pagination').append(chrome.footer);chromeFor();
      window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
      chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
      root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&tables[key]&&footer(key)),{signal:events.signal});
      dt.on('draw.commercePage',()=>{footer(key);if(tab===key)draw();});footer(key);window.PrototypeCollectionTable.zoom(dt,zooms[key]);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q(list.region),{empty:()=>emptyState(key)});window.PrototypeControls.enhance(root);resize();draw();
    })().finally(()=>{initializing[key]=null;});
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  function skeleton(){
    if(tab==='overview')return window.PrototypeSkeleton.show(q('.commerce-overview-grid'),'commerceOverview');
    if(tab==='settings')return window.PrototypeSkeleton.show(q('[data-commerce-settings]'),'commerceSettings');
    const list=LISTS[tab];if(!list)return null;const table=tables[tab];
    return window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('[data-commerce-view="'+tab+'"] .commerce-data-block'):q(list.list),wide?(table?'table':tab==='catalog'?'commerceCatalogTable':tab==='discounts'?'commerceDiscountsTable':'commerceTable'):'commerceList');
  }
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||adjusting||creating||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.commerce-load-error').hidden=true;
    releaseSkeleton=!quiet&&!loaded?skeleton():null;
    try{
      const next=await data.dashboard({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const fresh=JSON.stringify(next),changed=fresh!==signature;signature=fresh;state=next;loaded=true;
      releaseSkeleton?.();releaseSkeleton=null;
      if(changed||!quiet)render();
      // The open products and promotions follow the list (one request for all).
      api.listed?.([...state.products,...state.discounts]);
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal(LISTS[tab]?.filters||'Filtres',body)){if(tables[tab]&&LISTS[tab])return window.PrototypeCollectionTable.filters(openModal,tables[tab].getDatatable());}
  function select(next){
    next=tabs.includes(next)?next:tabs[0]||'overview';if(next===tab&&active)return;tab=next;
    const url=new URL(location.href);url.searchParams.set('tab',tab);history.replaceState(history.state,'',url);
    render();api?.tabChanged?.(tab);
  }
  function open(id,kind='product'){if(!api?.open)return;Promise.resolve(api.open(Number(id),kind)).catch(error=>api.notice(error.message));}
  // A product or promotion saved in its record replaces its row without a new request; the indicators follow on the next read.
  function update(record){
    const key=record.kind==='discount'?'discounts':'products';if(!state[key].some(item=>item.id===record.id))return;
    state={...state,[key]:state[key].map(item=>item.id===record.id?record:item)};signature='';if(active)render();
  }
  // « Ajuster le stock »: the classic dialog. A retry of the same values after a lost answer reuses their key, so the
  // server records the movement once; other values are a new movement.
  async function adjust(productId=''){
    if(!api||adjusting||!canAdjust())return;
    const form=document.createElement('form');form.className='commerce-form commerce-adjust';form.noValidate=true;
    const options=state.products.map(product=>'<option value="'+product.id+'"'+(String(product.id)===String(productId)?' selected':'')+'>'+esc(product.title+(product.sku?' — '+product.sku:''))+'</option>').join('');
    form.innerHTML='<div class="record-edit-state is-error commerce-wide" data-commerce-adjust-error role="alert" hidden><span></span></div>'
      +'<label class="field commerce-wide"><span>Produit <b aria-hidden="true">*</b></span><select name="product_id" required><option value="">Sélectionner un produit</option>'+options+'</select></label>'
      +'<p class="commerce-hint commerce-wide" data-commerce-adjust-current aria-live="polite"></p>'
      +'<label class="field"><span>Opération</span><select name="operation">'+OPERATIONS.map(([value,text])=>'<option value="'+value+'">'+esc(text)+'</option>').join('')+'</select></label>'
      +'<label class="field"><span>Quantité <b aria-hidden="true">*</b></span><input type="number" name="quantity" min="0" step="1" inputmode="numeric" required></label>'
      +'<label class="field commerce-wide"><span>Motif <b aria-hidden="true">*</b></span><select name="reason" required>'+MOTIFS.map(value=>'<option value="'+value+'">'+esc((data.REASONS||window.TriplanNextCommerce.REASONS)[value])+'</option>').join('')+'</select></label>'
      +'<label class="field commerce-wide"><span>Note</span><textarea name="note" rows="3" maxlength="500" placeholder="Contexte utile à l’équipe"></textarea></label>'
      +'<div class="dialog-actions commerce-wide"><button type="button" class="button" data-commerce-adjust-cancel>Annuler</button><button class="button primary" data-commerce-adjust-submit>Enregistrer le mouvement</button></div>';
    // The reload redraws the badge that opened the dialog: focus then goes to the product's new badge or the visible « Ajouter ».
    const opener=document.activeElement,refocus=id=>{if(!opener||opener.isConnected||!active)return;(root.querySelector('[data-commerce-adjust-product="'+id+'"]')||root.querySelector('[data-commerce-adjust-header]:not([hidden]),[data-commerce-view]:not([hidden]) [data-commerce-adjust]:not([hidden])'))?.focus();};
    adjusting={busy:false};api.modal('Ajuster le stock',form);window.PrototypeControls?.enhance(form);
    const dialog=form.closest('dialog'),feedback=form.querySelector('[data-commerce-adjust-error]'),submit=form.querySelector('[data-commerce-adjust-submit]'),cancel=form.querySelector('[data-commerce-adjust-cancel]'),quantity=form.elements.quantity;
    (productId?quantity:form.elements.product_id).focus();
    let unsure=null;
    const values=()=>({product_id:form.elements.product_id.value,operation:form.elements.operation.value,quantity:quantity.value,reason:form.elements.reason.value,note:form.elements.note.value.trim()});
    const current=()=>{const product=state.products.find(item=>String(item.id)===form.elements.product_id.value),hint=form.querySelector('[data-commerce-adjust-current]');
      hint.textContent=!product?'':product.manage_stock?'Stock actuel : '+number(product.available_stock)+' · seuil '+number(product.low_stock_threshold):'Stock non suivi : ce mouvement active son suivi.';};
    const lockForm=busy=>{adjusting.busy=busy;form.querySelectorAll('input,select,textarea').forEach(node=>{node.disabled=busy;});submit.disabled=busy;cancel.disabled=busy;submit.setAttribute('aria-busy',String(busy));submit.textContent=busy?'Enregistrement…':'Enregistrer le mouvement';window.PrototypeControls?.enhance(form);};
    const show=(message='')=>{feedback.hidden=!message;feedback.querySelector('span').textContent=message;};
    form.addEventListener('change',event=>{if(event.target.name==='product_id')current();quantity.setCustomValidity('');});
    form.addEventListener('input',()=>quantity.setCustomValidity(''));current();
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(adjusting?.busy)return;
      const sent=values();quantity.setCustomValidity(['increase','decrease'].includes(sent.operation)&&!(Number(sent.quantity)>0)?'Saisissez une quantité supérieure à zéro.':'');
      if(!form.reportValidity())return;
      const same=unsure&&JSON.stringify(unsure.values)===JSON.stringify(sent),key=same?unsure.key:uuid();
      show();lockForm(true);
      try{await data.adjust({...sent,request_key:key});unsure=null;lockForm(false);dialog?.close();api.notice('Le mouvement de stock a été enregistré.');await reload();refocus(sent.product_id);}
      catch(error){if(error.uncertain)unsure={values:sent,key};else if(!same)unsure=null;lockForm(false);show(error.message);}
    });
    cancel.addEventListener('click',()=>dialog?.close());
    dialog?.addEventListener('close',()=>{const reread=!!unsure,id=values().product_id;adjusting=null;if(reread)void reload().then(()=>refocus(id));},{once:true});
    if(!dialog)adjusting=null;
  }
  // « Nouveau produit »: the classic editor's fields but the images, added from the record once it exists. One key per
  // form: a retry after a lost answer finds the product created first; the new product then opens in its tab.
  async function create(){
    if(!api||creating||!tabs.includes('catalog'))return;
    const form=document.createElement('form'),blank=P().values(null,{threshold:state.settings?.default_low_stock_threshold??5}),key=uuid();form.className='commerce-form commerce-create';form.noValidate=true;
    const fieldset=(section,legend)=>'<fieldset class="commerce-fieldset"><legend>'+legend+'</legend>'+P().fields(section,blank,{categories:state.categories})+'</fieldset>';
    form.innerHTML='<div class="record-edit-state is-error commerce-wide" data-commerce-create-error role="alert" hidden><span></span></div>'
      +fieldset('content','Contenu')+fieldset('publication','Publication')+fieldset('pricing','Prix et promotion')+fieldset('stock','Stock')
      +'<p class="commerce-help commerce-wide">Les images s’ajoutent depuis la fiche, une fois le produit créé.</p>'
      +'<div class="dialog-actions commerce-wide"><button type="button" class="button" data-commerce-create-cancel>Annuler</button><button class="button primary" data-commerce-create-submit>Créer le produit</button></div>';
    const signal=new AbortController();creating=true;api.modal('Nouveau produit',form);P().bind(form,signal.signal);window.PrototypeControls?.enhance(form);form.elements.title?.focus();
    const dialog=form.closest('dialog'),feedback=form.querySelector('[data-commerce-create-error]'),submit=form.querySelector('[data-commerce-create-submit]'),cancel=form.querySelector('[data-commerce-create-cancel]');
    let busy=false,unsure=false;
    const lockForm=()=>{form.dataset.locked=busy?'1':'0';form.querySelectorAll('input,select,textarea').forEach(node=>{node.disabled=busy;});P().syncStock(form);submit.disabled=busy;cancel.disabled=busy;submit.setAttribute('aria-busy',String(busy));submit.textContent=busy?'Création…':'Créer le produit';window.PrototypeControls?.enhance(form);};
    const show=(message='')=>{feedback.hidden=!message;feedback.querySelector('span').textContent=message;};
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||!P().validate(form))return;
      busy=true;show();lockForm();
      try{
        const result=await data.save(P().payload(P().read(form,blank)),{request_key:key});unsure=false;busy=false;dialog?.close();
        api.notice(result.duplicate?'Ce produit avait déjà été créé : vérifiez ses informations.':'Le produit a été créé.');await reload();open(result.product.id);
      }catch(error){if(error.uncertain)unsure=true;busy=false;show(error.message);lockForm();}
    });
    cancel.addEventListener('click',()=>dialog?.close());
    dialog?.addEventListener('close',()=>{creating=false;signal.abort();if(unsure)void reload();},{once:true});
    if(!dialog)creating=false;
  }
  // « Nouvelle promotion »: the classic editor's fields. One key per form: a retry after a lost answer finds the promotion
  // created first; the new promotion then opens in its tab.
  async function createDiscount(){
    if(!api||creating||!tabs.includes('discounts'))return;
    const form=document.createElement('form'),blank=D().values(null),key=uuid(),lists={products:state.products,categories:state.categories};form.className='commerce-form commerce-create';form.noValidate=true;
    const fieldset=(section,legend)=>'<fieldset class="commerce-fieldset"><legend>'+legend+'</legend>'+D().fields(section,blank,lists)+'</fieldset>';
    form.innerHTML='<div class="record-edit-state is-error commerce-wide" data-commerce-create-error role="alert" hidden><span></span></div>'
      +fieldset('rule','Règle')+fieldset('limits','Validité et limites')
      +'<div class="dialog-actions commerce-wide"><button type="button" class="button" data-commerce-create-cancel>Annuler</button><button class="button primary" data-commerce-create-submit>Créer la promotion</button></div>';
    const signal=new AbortController();creating=true;api.modal('Nouvelle promotion',form);D().bind(form,signal.signal);window.PrototypeControls?.enhance(form);form.elements.name?.focus();
    const dialog=form.closest('dialog'),feedback=form.querySelector('[data-commerce-create-error]'),submit=form.querySelector('[data-commerce-create-submit]'),cancel=form.querySelector('[data-commerce-create-cancel]');
    let busy=false,unsure=false;
    const lockForm=()=>{form.dataset.locked=busy?'1':'0';form.querySelectorAll('input,select,textarea').forEach(node=>{node.disabled=busy;});D().sync(form);submit.disabled=busy;cancel.disabled=busy;submit.setAttribute('aria-busy',String(busy));submit.textContent=busy?'Création…':'Créer la promotion';window.PrototypeControls?.enhance(form);};
    const show=(message='')=>{feedback.hidden=!message;feedback.querySelector('span').textContent=message;};
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||!D().validate(form))return;
      busy=true;show();lockForm();
      try{
        const result=await data.saveDiscount(D().payload(D().read(form,blank)),{request_key:key});unsure=false;busy=false;dialog?.close();
        api.notice(result.duplicate?'Cette promotion avait déjà été créée : vérifiez ses informations.':'La promotion a été créée.');await reload();open(result.discount.id,'discount');
      }catch(error){if(error.uncertain)unsure=true;busy=false;show(error.message);lockForm();}
    });
    cancel.addEventListener('click',()=>dialog?.close());
    dialog?.addEventListener('close',()=>{creating=false;signal.abort();if(unsure)void reload();},{once:true});
    if(!dialog)creating=false;
  }
  root.addEventListener('triplan:pipeline-select',event=>{event.stopPropagation();if(event.detail.group==='tab')select(String(event.detail.value||''));},{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.hasAttribute('data-commerce-adjust'))void adjust();
    if(button.hasAttribute('data-commerce-adjust-product')){event.stopPropagation();void adjust(button.dataset.commerceAdjustProduct);}
    if(button.hasAttribute('data-commerce-open')){event.stopPropagation();open(button.dataset.commerceOpen,button.dataset.commerceKind||'product');}
    if(button.hasAttribute('data-commerce-create'))void(tab==='discounts'?createDiscount():create());
    if(button.hasAttribute('data-commerce-settings-reset')){settingsDirty=false;render();q('[data-commerce-settings-save]')?.focus();}
    if(button.hasAttribute('data-commerce-tab-open'))select(button.dataset.commerceTabOpen);
    if(button.hasAttribute('data-commerce-retry'))void reload();
    if(button.hasAttribute('data-commerce-zoom')&&tables[tab]){zooms[tab]=button.dataset.commerceZoom==='reset'?100:Math.min(150,Math.max(50,zooms[tab]+Number(button.dataset.commerceZoom)));window.PrototypeCollectionTable.zoom(tables[tab].getDatatable(),zooms[tab]);footer(tab);}
  },{signal:events.signal});
  // A typed change keeps the settings form as typed; « Annuler » brings back the values read.
  const settingsChanged=event=>{const form=event.target.closest?.('[data-commerce-settings]');if(!form||savingSettings)return;settingsDirty=true;const reset=form.querySelector('[data-commerce-settings-reset]');if(reset)reset.disabled=false;};
  root.addEventListener('input',settingsChanged,{signal:events.signal});root.addEventListener('change',settingsChanged,{signal:events.signal});
  root.addEventListener('submit',event=>{if(!event.target.matches('[data-commerce-settings]'))return;event.preventDefault();void saveSettings(event.target);},{signal:events.signal});
  window.PrototypeCommercePage={
    mount(adapter){
      if(api)return;api=adapter;data=adapter.data||window.TriplanNextCommerce;
      const allowed=window.TriplanNextConfig?.commerce?.tabs;tabs=TABS.map(([key])=>key).filter(key=>!Array.isArray(allowed)||allowed.includes(key));
      tab=tabs.includes(adapter.tab)?adapter.tab:tabs[0]||'overview';
      q('.commerce-pipeline').innerHTML=pipeField('tab','Vue',TABS.filter(([key])=>tabs.includes(key)));
      removeResize=window.PrototypeLayout.onResize(resize);
    },
    async activate(){active=true;render();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,select,adjust,create,createDiscount,update,
    selected(key,keys=[]){selectedKey=key;openedKeys=keys;if(active)highlight();},
    tab:()=>tab,tabs:()=>[...tabs],products:()=>state.products,categories:()=>state.categories,canAdjust,table:()=>tables[tab]?.getDatatable(),
    hasPending:()=>!!adjusting?.busy||savingSettings,hasDraft:()=>!!adjusting||creating||settingsDirty,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);for(const table of Object.values(tables)){table.getDatatable()._triplanNextScrollbar?.destroy();table.destroy?.();}}
  };
})();
