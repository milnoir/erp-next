/* « Boutique » product record (#654, part 2), as the classic product editor of /CRM/commerce: « Contenu », « Images »,
   « Publication », « Prix et promotion » and « Stock ». Each section is edited on its own (pen, then check or cross) and
   several may be open together. A section is saved through the classic product_save with the whole product (the other
   sections as read) and the version it was opened with (commerce-data.js): a change made elsewhere answers 409, and a
   saved section moves the other open ones to the new version. « Ajuster le stock », « Actualiser » and « Archiver » are
   in « Autres actions ». The same fields, without the images, make the « Nouveau produit » form of the list
   (commerce-page.js). Prices, stock levels and availability are computed by the server. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const SECTIONS={content:'Contenu',media:'Images',publication:'Publication',pricing:'Prix et promotion',stock:'Stock'};
  // The editor's fields of each section: a section's save sends these as typed and the others as read.
  const FIELDS={content:['title','slug','category_id','short_description','description'],media:['featured_image_id','image_url','gallery'],
    publication:['sku','status','visibility','featured'],pricing:['regular_price','sale_price','sale_start','sale_end'],stock:['manage_stock','stock_quantity','low_stock_threshold','stock_status']};
  const STATUS={publish:'Publié',draft:'Brouillon',archived:'Archivé'},TONES={publish:'confirmed',draft:'pending',archived:'canceled'};
  const VISIBILITY={visible:'Catalogue et recherche',catalog:'Catalogue uniquement',search:'Recherche uniquement',hidden:'Masqué'};
  const number=value=>Number(value||0).toLocaleString('fr-FR');
  const money=value=>new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value)||0)+' MAD';
  const when=value=>{const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);return parts?parts[3]+'/'+parts[2]+'/'+parts[1]+(parts[4]?' '+parts[4]+':'+parts[5]:''):'';};
  // The server's « Y-m-d H:i:s » as a datetime-local value, and back as the classic editor sends it.
  const local=value=>{const parts=String(value||'').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);return parts?parts[1]+'T'+parts[2]:'';};
  const safe=value=>{if(!String(value||'').trim())return '';try{const url=new URL(value,location.origin);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  // A stored description as plain text: an inert template parses it, so nothing in it runs or loads.
  function plain(html){const template=document.createElement('template');template.innerHTML=String(html||'');return template.content.textContent.replace(/\s+/g,' ').trim();}

  /* ---------- Labels shared with the list ---------- */
  const state=product=>({label:STATUS[product.status]||'Brouillon',tone:TONES[product.status]||'pending'});
  const status=product=>'<span class="status-cell '+state(product).tone+'">'+state(product).label+'</span>';
  const visibility=product=>VISIBILITY[product.visibility]||VISIBILITY.visible;
  // The classic stock presentation; a product without tracking shows its manual availability.
  function stock(product){
    if(!product.manage_stock)return product.stock_status==='outofstock'?{state:'Rupture',label:'Rupture',tone:'is-danger',detail:'Stock non suivi'}:{state:'Non suivi',label:'Non suivi',tone:'',detail:'Disponibilité manuelle'};
    if(product.stock_status==='outofstock'||product.available_stock<=0)return {state:'Rupture',label:'Rupture',tone:'is-danger',detail:'0 disponible'};
    if(product.available_stock<=product.low_stock_threshold)return {state:'Stock faible',label:'Stock faible',tone:'is-warning',detail:number(product.available_stock)+' disponible(s)'};
    return {state:'En stock',label:number(product.available_stock)+' disponible(s)',tone:'is-success',detail:product.reserved_stock?number(product.reserved_stock)+' réservé(s)':'Stock disponible'};
  }
  const onSale=product=>product.sale_price!==null&&product.sale_price<product.regular_price&&product.current_price<product.regular_price;
  const price=product=>'<span class="commerce-price"><strong>'+esc(money(product.current_price))+'</strong>'+(onSale(product)?'<del>'+esc(money(product.regular_price))+'</del>':'')+'</span>';
  function period(product){
    if(product.sale_price===null)return '—';
    if(product.sale_start&&product.sale_end)return 'Du '+when(product.sale_start)+' au '+when(product.sale_end);
    if(product.sale_start)return 'Dès le '+when(product.sale_start);
    if(product.sale_end)return 'Jusqu’au '+when(product.sale_end);
    return 'Sans limite';
  }
  const thumb=(url,className='commerce-thumb')=>{const src=safe(url);return src?'<img class="'+className+'" src="'+esc(src)+'" alt="" loading="lazy" decoding="async">':'<span class="'+className+'">'+icon('box')+'</span>';};

  /* ---------- Form ---------- */
  // The classic editor's values for a product, or the blank product of « Nouveau produit ». An archived product is
  // edited as a draft, as on the classic page: saving it brings it back.
  function values(product,{threshold=5}={}){
    if(!product)return {title:'',slug:'',category_id:'',type:'simple',short_description:'',description:'',featured_image_id:0,image_url:'',gallery:[],sku:'',status:'draft',visibility:'visible',featured:false,
      regular_price:'',sale_price:'',sale_start:'',sale_end:'',manage_stock:false,stock_quantity:'0',low_stock_threshold:String(Math.max(0,Number(threshold)||0)),stock_status:'instock'};
    const urls=new Map(product.gallery_images.map(image=>[image.id,image.url]));
    return {title:product.title,slug:product.slug,category_id:product.category_id,type:product.type,short_description:product.short_description,description:product.description,
      featured_image_id:product.featured_image_id,image_url:product.image_url,gallery:product.gallery_image_ids.map(id=>({id,url:urls.get(id)||''})),
      sku:product.sku,status:product.status==='archived'?'draft':product.status,visibility:product.visibility,featured:product.featured,
      regular_price:String(product.regular_price),sale_price:product.sale_price===null?'':String(product.sale_price),sale_start:local(product.sale_start),sale_end:local(product.sale_end),
      manage_stock:product.manage_stock,stock_quantity:String(product.stock_quantity),low_stock_threshold:String(product.low_stock_threshold),stock_status:product.stock_status};
  }
  // The classic product_save payload. A tracked product follows its quantity; an untracked one keeps the availability chosen.
  function payload(v){
    const manage=!!v.manage_stock,whole=value=>Math.max(0,Math.trunc(Number(value)||0));
    return {title:String(v.title).trim(),slug:String(v.slug).trim(),category_id:v.category_id||null,type:v.type==='variable'?'variable':'simple',short_description:String(v.short_description).trim(),description:String(v.description).trim(),
      featured_image_id:Number(v.featured_image_id)||null,gallery_image_ids:v.gallery.map(image=>Number(image.id)).filter(Boolean),sku:String(v.sku).trim(),status:v.status==='publish'?'publish':'draft',visibility:v.visibility,featured:!!v.featured,
      regular_price:Number(v.regular_price),sale_price:v.sale_price===''?null:Number(v.sale_price),sale_start:v.sale_start||null,sale_end:v.sale_end||null,
      manage_stock:manage,stock_quantity:manage?whole(v.stock_quantity):null,low_stock_threshold:whole(v.low_stock_threshold),stock_status:manage?'instock':(v.stock_status==='outofstock'?'outofstock':'instock')};
  }
  const help=text=>'<small class="commerce-help">'+text+'</small>';
  const field=(label,control,{wide=false,required=false,hint='',attributes=''}={})=>'<label class="field'+(wide?' commerce-wide':'')+'"'+attributes+'><span>'+label+(required?' <b aria-hidden="true">*</b>':'')+'</span>'+control+(hint?help(hint):'')+'</label>';
  const toggle=(name,label,hint,checked)=>'<label class="commerce-toggle commerce-wide"><span><strong>'+label+'</strong>'+help(hint)+'</span><input type="checkbox" class="crm-toggle" role="switch" name="'+name+'" value="1"'+(checked?' checked':'')+'></label>';
  const select=(name,items,value)=>'<select name="'+name+'">'+items.map(([key,label])=>'<option value="'+esc(key)+'"'+(String(key)===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select>';
  function media(v){
    const featured=v.featured_image_id?'<img src="'+esc(safe(v.image_url))+'" alt="Image principale">':'<span class="commerce-media-empty">'+icon('image')+' Aucune image</span>';
    const gallery=v.gallery.length?v.gallery.map((image,index)=>'<figure class="commerce-gallery-item">'+(safe(image.url)?'<img src="'+esc(safe(image.url))+'" alt="" loading="lazy">':'<span>'+icon('image')+'</span>')
      +'<button type="button" class="icon-button" data-product-remove="'+image.id+'" aria-label="Retirer l’image '+(index+1)+' de la galerie" title="Retirer">'+icon('xmark')+'</button></figure>').join(''):'<span class="commerce-media-empty">'+icon('images')+' Aucune image secondaire</span>';
    return '<div class="commerce-media-field commerce-wide" data-product-media="featured"><span class="commerce-media-label">Image principale</span><div class="commerce-media-preview">'+featured+'</div>'
      +'<span class="commerce-media-actions"><button type="button" class="button soft" data-product-pick="featured">'+icon('image')+' Choisir</button>'+(v.featured_image_id?'<button type="button" class="button" data-product-clear="featured">Retirer</button>':'')+'</span></div>'
      +'<div class="commerce-media-field commerce-wide" data-product-media="gallery"><span class="commerce-media-label">Galerie</span><div class="commerce-gallery">'+gallery+'</div>'
      +'<span class="commerce-media-actions"><button type="button" class="button soft" data-product-pick="gallery">'+icon('images')+' Choisir les images</button>'+(v.gallery.length?'<button type="button" class="button" data-product-clear="gallery">Vider</button>':'')+'</span></div>';
  }
  function fields(section,v,{categories=[]}={}){
    if(section==='content')return field('Nom du produit','<input type="text" name="title" maxlength="180" required autocomplete="off" value="'+esc(v.title)+'">',{wide:true,required:true})
      +field('Slug','<input type="text" name="slug" maxlength="180" autocomplete="off" placeholder="Généré à partir du nom" value="'+esc(v.slug)+'">')
      +field('Catégorie',select('category_id',[['','Sans catégorie'],...categories.map(item=>[item.id,item.name])],v.category_id))
      +'<div class="field"><span>Type</span><strong class="commerce-readonly">'+(v.type==='variable'?'Produit avec variations':'Produit simple')+'</strong>'+(v.type==='variable'?help('Ses variations ne se modifient pas ici.'):'')+'</div>'
      +field('Description courte','<textarea name="short_description" rows="3" maxlength="500">'+esc(v.short_description)+'</textarea>',{wide:true,hint:'Visible sur les cartes et en haut de la fiche.'})
      +field('Description complète','<textarea name="description" rows="7">'+esc(v.description)+'</textarea>',{wide:true,hint:'HTML accepté.'});
    if(section==='media')return media(v);
    if(section==='publication')return field('SKU','<input type="text" name="sku" maxlength="100" autocomplete="off" value="'+esc(v.sku)+'">')
      +field('État',select('status',[['draft','Brouillon'],['publish','Publié']],v.status))
      +field('Visibilité',select('visibility',Object.entries(VISIBILITY),v.visibility),{wide:true})
      +toggle('featured','Produit mis en avant','Éligible aux sélections de la Boutique.',v.featured);
    if(section==='pricing')return field('Prix régulier (MAD)','<input type="number" name="regular_price" min="0" step="0.01" inputmode="decimal" required value="'+esc(v.regular_price)+'">',{required:true})
      +field('Prix promotionnel (MAD)','<input type="number" name="sale_price" min="0" step="0.01" inputmode="decimal" value="'+esc(v.sale_price)+'">')
      +field('Début de la promotion','<input type="datetime-local" name="sale_start" value="'+esc(v.sale_start)+'">')
      +field('Fin de la promotion','<input type="datetime-local" name="sale_end" value="'+esc(v.sale_end)+'">');
    return toggle('manage_stock','Suivre le stock','Empêche la vente quand la quantité disponible atteint zéro.',v.manage_stock)
      +field('Quantité en stock','<input type="number" name="stock_quantity" min="0" step="1" inputmode="numeric" required value="'+esc(v.stock_quantity)+'">',{hint:'Un changement est inscrit au journal du stock.',attributes:' data-product-tracked'+(v.manage_stock?'':' hidden')})
      +field('Seuil de stock faible','<input type="number" name="low_stock_threshold" min="0" step="1" inputmode="numeric" value="'+esc(v.low_stock_threshold)+'">',{attributes:' data-product-tracked'+(v.manage_stock?'':' hidden')})
      +field('Disponibilité',select('stock_status',[['instock','En stock'],['outofstock','Rupture']],v.stock_status),{attributes:' data-product-untracked'+(v.manage_stock?' hidden':'')});
  }
  // A form's typed values over the draft's (the images live in the draft, not in inputs).
  function read(form,base){
    const next={...base};
    form.querySelectorAll('[name]').forEach(input=>{if(!(input.name in next))return;next[input.name]=input.type==='checkbox'?input.checked:input.value;});
    return next;
  }
  // The stock fields follow « Suivre le stock »; hidden fields are not sent nor checked.
  function syncStock(form){
    const box=form.querySelector('[name="manage_stock"]');if(!box)return;
    form.querySelectorAll('[data-product-tracked]').forEach(node=>{node.hidden=!box.checked;});form.querySelectorAll('[data-product-untracked]').forEach(node=>{node.hidden=box.checked;});
    form.querySelectorAll('[data-product-tracked] :is(input,select),[data-product-untracked] :is(input,select)').forEach(node=>{node.disabled=!!node.closest('[hidden]')||form.dataset.locked==='1';});
  }
  // The classic editor's checks, before sending: a sale price below the regular one, an end after the start.
  function validate(form){
    const regular=form.elements.regular_price,sale=form.elements.sale_price,start=form.elements.sale_start,end=form.elements.sale_end;
    if(sale&&regular){sale.setCustomValidity(sale.value!==''&&Number(sale.value)>=Number(regular.value)?'Le prix promotionnel doit être inférieur au prix régulier.':'');}
    if(start&&end){end.setCustomValidity(start.value&&end.value&&end.value<=start.value?'La fin de la promotion doit suivre son début.':'');}
    return form.reportValidity();
  }
  function bind(form,signal){
    form.addEventListener('change',event=>{if(event.target.name==='manage_stock')syncStock(form);},{signal});
    form.addEventListener('input',event=>{if(['sale_price','regular_price','sale_start','sale_end'].includes(event.target.name))[form.elements.sale_price,form.elements.sale_end].forEach(node=>node?.setCustomValidity(''));},{signal});
    syncStock(form);
  }

  /* ---------- Record ---------- */
  const facts=rows=>'<dl class="identity-read workspace-facts commerce-facts">'+rows.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const text=value=>value?esc(value):'—';
  function identity(product){
    const level=stock(product),image=safe(product.image_url);
    return window.PrototypeRecords.head({avatar:image?{image}:{icon:'box-open',square:true},name:product.title,kind:'Produit boutique',id:product.id,line:[product.category_name],
        states:[state(product),['is-warning','is-danger'].includes(level.tone)&&{label:level.state,tone:level.tone==='is-danger'?'red':'amber'}],
        figures:[{label:'Prix',html:'<strong>'+esc(money(product.current_price))+(onSale(product)?' <del>'+esc(money(product.regular_price))+'</del>':'')+'</strong>'},
          {label:'Stock',html:'<strong>'+(product.manage_stock?esc(number(product.available_stock)):'Non suivi')+'</strong>'}]})
      +(product.status==='archived'?'<p class="identity-note" role="note">'+icon('box-archive')+' Produit archivé : enregistrer une section le remet en brouillon.</p>':'');
  }
  function view(key,product,categories){
    if(key==='content')return facts([['Nom',esc(product.title)],['Slug',text(product.slug)],['Catégorie',esc(categories.find(item=>item.id===product.category_id)?.name||product.category_name)],
      ['Type',product.type==='variable'?'Produit avec variations':'Produit simple'],['Description courte','<span class="commerce-clamp">'+text(plain(product.short_description))+'</span>'],['Description complète','<span class="commerce-clamp">'+text(plain(product.description))+'</span>']]);
    if(key==='media'){const v=values(product);return '<div class="commerce-media-read">'+(v.featured_image_id||v.gallery.length?[v.featured_image_id?{url:v.image_url,label:'Image principale'}:null,...v.gallery.map(image=>({url:image.url,label:''}))].filter(Boolean)
      .map(image=>'<figure class="commerce-gallery-item'+(image.label?' is-featured':'')+'">'+(safe(image.url)?'<img src="'+esc(safe(image.url))+'" alt="" loading="lazy">':'<span>'+icon('image')+'</span>')+(image.label?'<figcaption>'+image.label+'</figcaption>':'')+'</figure>').join(''):'<span class="commerce-media-empty">'+icon('image')+' Aucune image</span>')+'</div>';}
    if(key==='publication')return facts([['SKU',text(product.sku)],['État',status(product)],['Visibilité',esc(visibility(product))],['Mis en avant',product.featured?'Oui':'Non']]);
    if(key==='pricing')return facts([['Prix régulier',esc(money(product.regular_price))],['Prix promotionnel',product.sale_price===null?'—':esc(money(product.sale_price))],['Période de promotion',esc(period(product))],['Prix actuel',price(product)]]);
    const level=stock(product);
    return facts(product.manage_stock?[['Suivi du stock','Oui'],['Quantité en stock',esc(number(product.stock_quantity))],['Seuil de stock faible',esc(number(product.low_stock_threshold))],['Niveau','<span class="commerce-badge '+level.tone+'">'+esc(level.label)+'</span>']]
      :[['Suivi du stock','Non'],['Disponibilité','<span class="commerce-badge '+level.tone+'">'+(product.stock_status==='outofstock'?'Rupture':'En stock')+'</span>']]);
  }
  function inner(key,product,draft,categories){
    const label=SECTIONS[key].toLowerCase(),heading=draft?'<div class="section-save-actions"><button type="submit" form="product-'+product.id+'-'+key+'" class="icon-button" data-product-save aria-label="Enregistrer '+label+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-product-cancel aria-label="Annuler les modifications" title="Annuler">'+icon('xmark')+'</button></div>'
      :'<button type="button" class="icon-button" data-product-edit="'+key+'" aria-label="Modifier '+label+'" title="Modifier">'+icon('pen')+'</button>';
    const content=draft?'<form id="product-'+product.id+'-'+key+'" class="commerce-form" data-product-form novalidate>'+fields(key,draft.values,{categories})+'<p class="commerce-error commerce-wide" role="alert" hidden></p></form>':view(key,product,categories);
    return '<div class="card-heading"><h3>'+SECTIONS[key]+'</h3>'+heading+'</div>'+content;
  }
  const body=(product,drafts,categories)=>'<section class="card commerce-identity">'+identity(product)+'</section>'+Object.keys(SECTIONS).map(key=>'<section class="card commerce-product-card" data-product-block="'+key+'">'+inner(key,product,drafts.get(key),categories)+'</section>').join('');
  const render=product=>'<div class="commerce-product-workspace">'+body(product,new Map(),window.PrototypeCommercePage?.categories?.()||[])+'</div>';
  function mount(host,initial,options={}){
    let record=initial,busy=false,uncertain=false,disposed=false,picker=null;
    const drafts=new Map(),data=options.data||window.TriplanNextCommerce,events=new AbortController(),notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const categories=()=>options.categories?.()||[];
    const canEdit=()=>!busy&&!uncertain&&!disposed&&!picker&&options.canEdit?.()!==false;
    const card=key=>host.querySelector('[data-product-block="'+key+'"]');
    function lock(){
      const off=!canEdit();
      host.querySelectorAll('[data-product-edit]').forEach(node=>{node.disabled=off;});
      host.querySelectorAll('[data-product-form]').forEach(form=>{form.dataset.locked=off?'1':'0';form.querySelectorAll('input,select,textarea,button').forEach(node=>{node.disabled=off;});syncStock(form);});
      host.querySelectorAll('[data-product-save]').forEach(node=>{node.disabled=off;});
      host.querySelectorAll('[data-product-cancel]').forEach(node=>{node.disabled=busy;});
      window.PrototypeControls?.enhance(host);
    }
    // A section repaints inside its card, so the other open forms keep what was typed.
    function paint(key){
      const node=card(key);if(!node)return;window.PrototypeControls?.release(node);node.innerHTML=inner(key,record,drafts.get(key),categories());
      const form=node.querySelector('[data-product-form]');if(form)bind(form,events.signal);
    }
    function repaint(){window.PrototypeRecords.paintHead(host.querySelector('.commerce-identity'),identity(record));for(const key of Object.keys(SECTIONS))if(!drafts.has(key))paint(key);lock();}
    // The workspace's « Autres actions » button sits in the heading: it is kept across redraws.
    function draw(){
      const menu=host.querySelector('[data-context-header]');window.PrototypeControls?.release(host);host.innerHTML=body(record,drafts,categories());
      if(menu)host.querySelector('.identity-actions')?.append(menu);
      host.querySelectorAll('[data-product-form]').forEach(form=>bind(form,events.signal));lock();
    }
    // A product read again (the list, « Actualiser ») clears an unconfirmed save; open sections keep their version, so a
    // save over a change made elsewhere answers 409.
    function sync(next,{fresh=false}={}){
      const cleared=fresh&&!busy&&uncertain;if(cleared)uncertain=false;
      if(!cleared&&JSON.stringify(next)===JSON.stringify(record))return;
      record=next;repaint();emit();
    }
    function edit(key='content'){
      if(!canEdit()||drafts.has(key)||!SECTIONS[key])return;drafts.set(key,{version:record.version,values:values(record)});paint(key);lock();
      card(key)?.querySelector('[data-product-form] :is(input,select,textarea,button):not(:disabled)')?.focus({preventScroll:true});emit();
    }
    function cancel(key){if(busy||!drafts.has(key))return;drafts.delete(key);paint(key);lock();card(key)?.querySelector('[data-product-edit]')?.focus({preventScroll:true});emit();}
    function error(key,message){const target=card(key)?.querySelector('[data-product-form] [role="alert"]');if(target){target.hidden=false;target.textContent=message;}else notify(message);}
    async function persist(key){
      const draft=drafts.get(key),form=card(key)?.querySelector('[data-product-form]');if(!draft||!form||!canEdit())return;
      if(!validate(form))return;
      const typed=read(form,draft.values),merged=values(record);for(const name of FIELDS[key])merged[name]=typed[name];draft.values=typed;
      const alert=form.querySelector('[role="alert"]');alert.hidden=true;busy=true;lock();emit();
      try{
        const {product:fresh}=await data.save(payload(merged),{id:record.id,version:draft.version});if(disposed)return;
        // The other open sections were opened at the version just replaced: they follow the new one.
        for(const other of drafts.values())if(other!==draft&&other.version===draft.version)other.version=fresh.version;
        drafts.delete(key);record=fresh;busy=false;repaint();
        card(key)?.querySelector('[data-product-edit]')?.focus({preventScroll:true});
        await options.onSaved?.(fresh);notify('Le produit a été enregistré.');
      }catch(failure){if(failure.uncertain)uncertain=true;error(key,failure.message||'Le produit n’a pas pu être enregistré. Réessayez.');}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // As the classic button: asks first; the product is archived (private, hidden), then read again.
    async function archive(){
      if(busy||uncertain||record.status==='archived')return;if(drafts.size){notify('Enregistrez ou annulez les modifications avant cette action.');return;}
      if(!await window.CrmConfirm.open({title:'Archiver ce produit ?',message:'Il ne sera plus proposé dans la Boutique. L’enregistrer à nouveau le remet en brouillon.',details:[{label:'Produit',value:record.title},{label:'SKU',value:record.sku||'Sans SKU'}],confirmLabel:'Archiver',danger:true}))return;
      if(disposed||busy||drafts.size)return;busy=true;lock();emit();
      try{
        await data.archive(record.id);if(disposed)return;notify('Le produit a été archivé.');
        try{const fresh=await data.get(record.id);if(disposed)return;record=fresh;repaint();await options.onSaved?.(fresh);}catch{await options.refresh?.();}
      }catch(failure){if(failure.uncertain)uncertain=true;notify(failure.message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // The shared media library, scoped to this product; the choice stays in the draft until « Enregistrer ».
    async function choose(kind,control){
      const draft=drafts.get('media');if(!draft||!canEdit())return;
      if(!window.CrmMediaLibrary?.pick){error('media','La médiathèque est indisponible. Réessayez.');return;}
      const gallery=kind==='gallery',selected=gallery?draft.values.gallery.map(image=>image.id):draft.values.featured_image_id?[draft.values.featured_image_id]:[];
      picker=window.CrmMediaLibrary.pick({multiple:gallery,selectedIds:selected,recordId:record.id,scope:'product',anchor:control});lock();emit();
      let chosen=null;try{chosen=await picker;}finally{picker=null;}
      if(disposed)return;
      if(chosen&&drafts.get('media')===draft){
        const items=chosen.map(item=>({id:Number(item.id),url:safe(item.sizes?.thumbnail?.url||item.url)})).filter(item=>item.id>0);
        if(gallery)draft.values.gallery=items;else{draft.values.featured_image_id=items[0]?.id||0;draft.values.image_url=items[0]?.url||'';}
        paint('media');
      }
      lock();emit();card('media')?.querySelector('[data-product-pick="'+kind+'"]')?.focus({preventScroll:true});
    }
    function clear(kind,id=0){
      const draft=drafts.get('media');if(!draft||!canEdit())return;
      if(kind==='featured'){draft.values.featured_image_id=0;draft.values.image_url='';}
      else draft.values.gallery=id?draft.values.gallery.filter(image=>image.id!==id):[];
      paint('media');lock();emit();card('media')?.querySelector('[data-product-pick="'+kind+'"]')?.focus({preventScroll:true});
    }
    async function run(action){
      if(action==='edit')return edit('content');
      if(action==='adjust')return options.adjust?.(record.id);
      if(action==='archive')return archive();
      if(action==='refresh'){if(drafts.size){notify('Enregistrez ou annulez les modifications avant d’actualiser.');return;}await options.refresh?.();}
    }
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||target.disabled)return;
      const key=target.closest('[data-product-block]')?.dataset.productBlock;
      if(target.hasAttribute('data-product-edit'))edit(target.dataset.productEdit);
      if(target.hasAttribute('data-product-cancel'))cancel(key);
      if(target.hasAttribute('data-product-pick'))void choose(target.dataset.productPick,target);
      if(target.hasAttribute('data-product-clear'))clear(target.dataset.productClear);
      if(target.hasAttribute('data-product-remove'))clear('gallery',Number(target.dataset.productRemove));
    },{signal:events.signal});
    host.addEventListener('input',()=>{if(drafts.size)emit();},{signal:events.signal});
    host.addEventListener('keydown',event=>{const form=event.target.closest?.('[data-product-form]');if(event.key==='Escape'&&form&&!busy){event.preventDefault();cancel(form.closest('[data-product-block]').dataset.productBlock);}},{signal:events.signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-product-form]'))return;event.preventDefault();void persist(event.target.closest('[data-product-block]').dataset.productBlock);},{signal:events.signal});
    draw();
    return {sync,run,edit,hasDraft:()=>drafts.size>0,busy:()=>busy||!!picker,resume:lock,actions:options=>actions(record,options),
      destroy(){if(busy)return false;disposed=true;picker?.remove?.();events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  function actions(product,{canAdjust=false}={}){
    return [{action:'edit',label:'Modifier',icon:'pen',show:true},{action:'adjust',label:'Ajuster le stock',icon:'arrow-right-arrow-left',show:canAdjust},
      {action:'refresh',label:'Actualiser',icon:'rotate',show:true},{action:'archive',label:'Archiver',icon:'box-archive',danger:true,show:product.status!=='archived'}]
      .filter(item=>item.show).map(({show,...item})=>item);
  }
  // The form helpers and formats are shared with the promotion record (commerce-discount.js).
  window.PrototypeCommerceProduct={render,mount,actions,fields,values,payload,read,bind,syncStock,validate,stock,status,visibility,price,thumb,SECTIONS,FIELDS,
    ui:{field,toggle,select,facts,help,money,number,when,local}};
})();
