/* « Boutique » promotion record (#654, part 3), as the classic promotion editor of /CRM/commerce: « Règle » and
   « Validité et limites », each edited on its own (pen, then check or cross). A section is saved through the classic
   discount_save with the whole promotion (the other section as read) and the version it was opened with
   (commerce-data.js): a change made elsewhere answers 409. « Actualiser » and « Archiver » are in « Autres actions ».
   The same fields make the « Nouvelle promotion » form of the list (commerce-page.js). The server applies the discounts
   at checkout; this record only edits their rule. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',U=()=>window.PrototypeCommerceProduct.ui;
  const SECTIONS={rule:'Règle',limits:'Validité et limites'};
  // The editor's fields of each section: a section's save sends these as typed and the other's as read.
  const FIELDS={rule:['name','code','type','value','scope','product_ids','category_ids'],limits:['starts_at','ends_at','minimum_amount','usage_limit','active','stackable']};
  const SCOPES={all:'Tout le catalogue',products:'Produits ciblés',categories:'Catégories ciblées'};
  const STATES={active:['Active','confirmed'],scheduled:['Planifiée','new'],inactive:['Inactive','pending'],expired:['Terminée','unpaid'],archived:['Archivée','canceled']};

  /* ---------- Labels shared with the list ---------- */
  // The classic page's state: from the switch, then the dates (the server's local time, read as the browser's).
  const time=value=>{const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);return parts?new Date(+parts[1],parts[2]-1,+parts[3],+parts[4],+parts[5]).getTime():null;};
  function state(discount,now=Date.now()){
    if(discount.archived)return 'archived';if(!discount.active)return 'inactive';
    const start=time(discount.starts_at),end=time(discount.ends_at);
    if(start&&start>now)return 'scheduled';if(end&&end<now)return 'expired';return 'active';
  }
  const label=discount=>STATES[state(discount)][0];
  const badge=discount=>'<span class="status-cell '+STATES[state(discount)][1]+'">'+label(discount)+'</span>';
  const amount=discount=>discount.type==='percent'?U().number(discount.value)+' %':U().money(discount.value);
  const code=discount=>discount.code?'Code '+discount.code:'Remise automatique';
  const scope=discount=>SCOPES[discount.scope]+(discount.scope==='products'?' ('+discount.product_ids.length+')':discount.scope==='categories'?' ('+discount.category_ids.length+')':'');
  const usage=discount=>Number(discount.usage_count).toLocaleString('fr-FR')+' / '+(discount.usage_limit>0?Number(discount.usage_limit).toLocaleString('fr-FR'):'illimité');
  function period(discount){
    const when=U().when;
    if(discount.starts_at&&discount.ends_at)return 'Du '+when(discount.starts_at)+' au '+when(discount.ends_at);
    if(discount.starts_at)return 'Dès le '+when(discount.starts_at);
    if(discount.ends_at)return 'Jusqu’au '+when(discount.ends_at);
    return 'Sans limite de date';
  }

  /* ---------- Form ---------- */
  // The classic editor's values for a promotion, or the blank promotion of « Nouvelle promotion » (active, as classic).
  function values(discount){
    if(!discount)return {name:'',code:'',type:'percent',value:'',scope:'all',product_ids:[],category_ids:[],starts_at:'',ends_at:'',minimum_amount:'',usage_limit:'',active:true,stackable:false};
    const local=U().local;
    return {name:discount.name,code:discount.code,type:discount.type,value:String(discount.value),scope:discount.scope,product_ids:discount.product_ids.map(String),category_ids:discount.category_ids.map(String),
      starts_at:local(discount.starts_at),ends_at:local(discount.ends_at),minimum_amount:discount.minimum_amount===null?'':String(discount.minimum_amount),
      usage_limit:discount.usage_limit>0?String(discount.usage_limit):'',active:discount.active,stackable:discount.stackable};
  }
  // As the classic code field: letters without accents, digits, dashes and underscores (the server keeps the same).
  const sanitize=value=>String(value||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z0-9_-]+/g,'').slice(0,80);
  // The classic discount_save payload.
  function payload(v){
    const optional=value=>value===''||value===null||value===undefined?null:Number(value),list=items=>(items||[]).map(Number).filter(id=>Number.isSafeInteger(id)&&id>0);
    return {name:String(v.name).trim(),code:sanitize(v.code),type:v.type==='fixed'?'fixed':'percent',value:Number(v.value),scope:SCOPES[v.scope]?v.scope:'all',
      product_ids:list(v.product_ids),category_ids:list(v.category_ids),starts_at:v.starts_at||null,ends_at:v.ends_at||null,
      minimum_amount:optional(v.minimum_amount),usage_limit:optional(v.usage_limit),active:!!v.active,stackable:!!v.stackable};
  }
  // A target the list no longer has (deleted, not read) stays selected under its number, so a save keeps it.
  function options(items,selected,name){
    const known=new Set(items.map(item=>String(item.id))),missing=selected.filter(id=>!known.has(String(id))).map(id=>({id,name:name(id)}));
    return [...items,...missing].map(item=>'<option value="'+esc(item.id)+'"'+(selected.includes(String(item.id))?' selected':'')+'>'+esc(item.name)+'</option>').join('');
  }
  const productItems=products=>products.map(product=>({id:product.id,name:product.title+(product.sku?' — '+product.sku:'')}));
  function fields(section,v,{products=[],categories=[]}={}){
    const {field,toggle,select}=U(),unit=v.type==='fixed'?'MAD':'%';
    if(section==='rule')return field('Nom interne','<input type="text" name="name" maxlength="180" required autocomplete="off" value="'+esc(v.name)+'">',{wide:true,required:true})
      +field('Code client','<input type="text" name="code" maxlength="80" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ETE2026" value="'+esc(v.code)+'">',{hint:'Vide : remise automatique, sans code.'})
      +field('Type de remise',select('type',[['percent','Pourcentage'],['fixed','Montant fixe']],v.type))
      +field('Valeur (<span data-discount-unit>'+unit+'</span>)','<input type="number" name="value" min="0" step="0.01" inputmode="decimal" required value="'+esc(v.value)+'">',{required:true})
      +field('Application',select('scope',Object.entries(SCOPES),v.scope))
      +field('Produits ciblés','<select name="product_ids" multiple>'+options(productItems(products),v.product_ids,id=>'Produit #'+id)+'</select>',{wide:true,attributes:' data-discount-target="products"'+(v.scope==='products'?'':' hidden')})
      +field('Catégories ciblées','<select name="category_ids" multiple>'+options(categories,v.category_ids,id=>'Catégorie #'+id)+'</select>',{wide:true,attributes:' data-discount-target="categories"'+(v.scope==='categories'?'':' hidden')});
    return field('Début','<input type="datetime-local" name="starts_at" value="'+esc(v.starts_at)+'">')
      +field('Fin','<input type="datetime-local" name="ends_at" value="'+esc(v.ends_at)+'">')
      +field('Panier minimum (MAD)','<input type="number" name="minimum_amount" min="0" step="0.01" inputmode="decimal" placeholder="Aucun" value="'+esc(v.minimum_amount)+'">')
      +field('Limite d’utilisation','<input type="number" name="usage_limit" min="0" step="1" inputmode="numeric" placeholder="Illimitée" value="'+esc(v.usage_limit)+'">')
      +toggle('active','Promotion active','Appliquée aux paniers pendant sa période.',v.active)
      +toggle('stackable','Cumulable','S’ajoute aux autres promotions du panier.',v.stackable);
  }
  // A form's typed values over the draft's; a multiple choice gives its selected values.
  function read(form,base){
    const next={...base};
    form.querySelectorAll('[name]').forEach(input=>{if(!(input.name in next))return;next[input.name]=input.type==='checkbox'?input.checked:input.multiple?[...input.selectedOptions].map(option=>option.value):input.value;});
    return next;
  }
  // The targets follow « Application »; a hidden choice is not sent nor checked. The value's unit follows the type.
  function sync(form){
    const scope=form.elements.scope?.value,type=form.elements.type?.value;
    form.querySelectorAll('[data-discount-target]').forEach(node=>{const off=node.dataset.discountTarget!==scope;node.hidden=off;node.querySelector('select').disabled=off||form.dataset.locked==='1';});
    if(type){const unit=form.querySelector('[data-discount-unit]');if(unit)unit.textContent=type==='fixed'?'MAD':'%';if(form.elements.value)form.elements.value.max=type==='percent'?'100':'';}
  }
  // The classic editor's checks, before sending: at most 100 %, an end after the start.
  function validate(form){
    const type=form.elements.type,value=form.elements.value,start=form.elements.starts_at,end=form.elements.ends_at;
    if(type&&value)value.setCustomValidity(type.value==='percent'&&Number(value.value)>100?'Une remise en pourcentage ne peut pas dépasser 100 %.':'');
    if(start&&end)end.setCustomValidity(start.value&&end.value&&end.value<=start.value?'La date de fin doit être postérieure à la date de début.':'');
    return form.reportValidity();
  }
  function bind(form,signal){
    form.addEventListener('change',event=>{if(['scope','type'].includes(event.target.name)){sync(form);window.PrototypeControls?.enhance(form);}},{signal});
    form.addEventListener('input',event=>{
      // The code is cleaned as it is typed; the caret stays after the character typed.
      if(event.target.name==='code'){const input=event.target,clean=sanitize(input.value);if(clean!==input.value){const caret=sanitize(input.value.slice(0,input.selectionStart??input.value.length)).length;input.value=clean;input.setSelectionRange?.(caret,caret);}}
      if(['value','type','starts_at','ends_at'].includes(event.target.name))[form.elements.value,form.elements.ends_at].forEach(node=>node?.setCustomValidity(''));
    },{signal});
    sync(form);
  }

  /* ---------- Record ---------- */
  const names=(ids,items,fallback)=>ids.length?ids.map(id=>items.find(item=>String(item.id)===String(id))?.name||fallback+id).join(', '):'—';
  function identity(discount){
    return '<div class="identity-top"><div class="identity-title"><p class="commerce-kicker">'+icon('tag')+' Promotion boutique</p><h2 id="record-name" tabindex="-1">'+esc(discount.name)+'</h2></div><div class="identity-actions"><span class="record-id">#'+discount.id+'</span></div></div>'
      +'<div class="contact-actions commerce-identity-line">'+badge(discount)+'<strong class="commerce-discount-value">'+esc(amount(discount))+'</strong>'+(discount.code?'<code class="commerce-code">'+esc(discount.code)+'</code>':'<span class="commerce-note">Remise automatique</span>')+'</div>'
      +(discount.archived?'<p class="commerce-archived" role="note">'+icon('box-archive')+' Promotion archivée : l’activer et l’enregistrer la remet en service.</p>':'');
  }
  function view(key,discount,{products=[],categories=[]}={}){
    const {facts,money}=U();
    if(key==='rule'){
      const rows=[['Nom interne',esc(discount.name)],['Code client',esc(discount.code||'Remise automatique, sans code')],['Remise',esc(amount(discount))],['Application',esc(SCOPES[discount.scope])]];
      if(discount.scope==='products')rows.push(['Produits ciblés',esc(names(discount.product_ids,productItems(products),'Produit #'))]);
      if(discount.scope==='categories')rows.push(['Catégories ciblées',esc(names(discount.category_ids,categories,'Catégorie #'))]);
      return facts(rows);
    }
    return facts([['Période',esc(period(discount))],['Panier minimum',discount.minimum_amount===null?'Aucun':esc(money(discount.minimum_amount))],['Utilisations',esc(usage(discount))],
      ['État',badge(discount)],['Cumul',discount.stackable?'Cumulable':'Non cumulable']]);
  }
  function inner(key,discount,draft,lists){
    const name=SECTIONS[key].toLowerCase(),heading=draft?'<div class="section-save-actions"><button type="submit" form="discount-'+discount.id+'-'+key+'" class="icon-button" data-discount-save aria-label="Enregistrer '+name+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-discount-cancel aria-label="Annuler les modifications" title="Annuler">'+icon('xmark')+'</button></div>'
      :'<button type="button" class="icon-button" data-discount-edit="'+key+'" aria-label="Modifier '+name+'" title="Modifier">'+icon('pen')+'</button>';
    const content=draft?'<form id="discount-'+discount.id+'-'+key+'" class="commerce-form" data-discount-form novalidate>'+fields(key,draft.values,lists)+'<p class="commerce-error commerce-wide" role="alert" hidden></p></form>':view(key,discount,lists);
    return '<div class="card-heading"><h3>'+SECTIONS[key]+'</h3>'+heading+'</div>'+content;
  }
  const lists=()=>({products:window.PrototypeCommercePage?.products?.()||[],categories:window.PrototypeCommercePage?.categories?.()||[]});
  const body=(discount,drafts,choices)=>'<section class="card commerce-identity">'+identity(discount)+'</section>'+Object.keys(SECTIONS).map(key=>'<section class="card commerce-product-card" data-discount-block="'+key+'">'+inner(key,discount,drafts.get(key),choices)+'</section>').join('');
  const render=discount=>'<div class="commerce-discount-workspace">'+body(discount,new Map(),lists())+'</div>';
  function mount(host,initial,options={}){
    let record=initial,busy=false,uncertain=false,disposed=false;
    const drafts=new Map(),data=options.data||window.TriplanNextCommerce,events=new AbortController(),notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const choices=()=>({products:options.products?.()||[],categories:options.categories?.()||[]});
    const canEdit=()=>!busy&&!uncertain&&!disposed;
    const card=key=>host.querySelector('[data-discount-block="'+key+'"]');
    function lock(){
      const off=!canEdit();
      host.querySelectorAll('[data-discount-edit]').forEach(node=>{node.disabled=off;});
      host.querySelectorAll('[data-discount-form]').forEach(form=>{form.dataset.locked=off?'1':'0';form.querySelectorAll('input,select,textarea,button').forEach(node=>{node.disabled=off;});sync(form);});
      host.querySelectorAll('[data-discount-save]').forEach(node=>{node.disabled=off;});
      host.querySelectorAll('[data-discount-cancel]').forEach(node=>{node.disabled=busy;});
      window.PrototypeControls?.enhance(host);
    }
    // A section repaints inside its card, so the other open form keeps what was typed.
    function paint(key){
      const node=card(key);if(!node)return;window.PrototypeControls?.release(node);node.innerHTML=inner(key,record,drafts.get(key),choices());
      const form=node.querySelector('[data-discount-form]');if(form)bind(form,events.signal);
    }
    function paintIdentity(){const node=host.querySelector('.commerce-identity'),menu=node?.querySelector('[data-context-header]');if(!node)return;node.innerHTML=identity(record);if(menu)node.querySelector('.identity-actions')?.append(menu);}
    function repaint(){paintIdentity();for(const key of Object.keys(SECTIONS))if(!drafts.has(key))paint(key);lock();}
    // The workspace's « Autres actions » button sits in the heading: it is kept across redraws.
    function draw(){
      const menu=host.querySelector('[data-context-header]');window.PrototypeControls?.release(host);host.innerHTML=body(record,drafts,choices());
      if(menu)host.querySelector('.identity-actions')?.append(menu);
      host.querySelectorAll('[data-discount-form]').forEach(form=>bind(form,events.signal));lock();
    }
    // A promotion read again (the list, « Actualiser ») clears an unconfirmed save; an open section keeps its version,
    // so a save over a change made elsewhere answers 409.
    function syncRecord(next,{fresh=false}={}){
      const cleared=fresh&&!busy&&uncertain;if(cleared)uncertain=false;
      if(!cleared&&JSON.stringify(next)===JSON.stringify(record))return;
      record=next;repaint();emit();
    }
    function edit(key='rule'){
      if(!canEdit()||drafts.has(key)||!SECTIONS[key])return;drafts.set(key,{version:record.version,values:values(record)});paint(key);lock();
      card(key)?.querySelector('[data-discount-form] :is(input,select,textarea,button):not(:disabled)')?.focus({preventScroll:true});emit();
    }
    function cancel(key){if(busy||!drafts.has(key))return;drafts.delete(key);paint(key);lock();card(key)?.querySelector('[data-discount-edit]')?.focus({preventScroll:true});emit();}
    function error(key,message){const target=card(key)?.querySelector('[data-discount-form] [role="alert"]');if(target){target.hidden=false;target.textContent=message;}else notify(message);}
    async function persist(key){
      const draft=drafts.get(key),form=card(key)?.querySelector('[data-discount-form]');if(!draft||!form||!canEdit())return;
      if(!validate(form))return;
      const typed=read(form,draft.values),merged=values(record);for(const name of FIELDS[key])merged[name]=typed[name];draft.values=typed;
      const alert=form.querySelector('[role="alert"]');alert.hidden=true;busy=true;lock();emit();
      try{
        const {discount:fresh}=await data.saveDiscount(payload(merged),{id:record.id,version:draft.version});if(disposed)return;
        // The other open section was opened at the version just replaced: it follows the new one.
        for(const other of drafts.values())if(other!==draft&&other.version===draft.version)other.version=fresh.version;
        drafts.delete(key);record=fresh;busy=false;repaint();
        card(key)?.querySelector('[data-discount-edit]')?.focus({preventScroll:true});
        await options.onSaved?.(fresh);notify('La promotion a été enregistrée.');
      }catch(failure){if(failure.uncertain)uncertain=true;error(key,failure.message||'La promotion n’a pas pu être enregistrée. Réessayez.');}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // As the classic button: asks first; the promotion stops applying, then is read again.
    async function archive(){
      if(busy||uncertain||record.archived)return;if(drafts.size){notify('Enregistrez ou annulez les modifications avant cette action.');return;}
      if(!await window.CrmConfirm.open({title:'Archiver cette promotion ?',message:'Elle ne s’appliquera plus aux paniers.',details:[{label:'Promotion',value:record.name},{label:'Code',value:record.code||'Remise automatique'}],confirmLabel:'Archiver',danger:true}))return;
      if(disposed||busy||drafts.size)return;busy=true;lock();emit();
      try{
        await data.archiveDiscount(record.id);if(disposed)return;notify('La promotion a été archivée.');
        try{const fresh=await data.getDiscount(record.id);if(disposed)return;record=fresh;repaint();await options.onSaved?.(fresh);}catch{await options.refresh?.();}
      }catch(failure){if(failure.uncertain)uncertain=true;notify(failure.message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function run(action){
      if(action==='edit')return edit('rule');
      if(action==='archive')return archive();
      if(action==='refresh'){if(drafts.size){notify('Enregistrez ou annulez les modifications avant d’actualiser.');return;}await options.refresh?.();}
    }
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||target.disabled)return;
      const key=target.closest('[data-discount-block]')?.dataset.discountBlock;
      if(target.hasAttribute('data-discount-edit'))edit(target.dataset.discountEdit);
      if(target.hasAttribute('data-discount-cancel'))cancel(key);
    },{signal:events.signal});
    host.addEventListener('input',()=>{if(drafts.size)emit();},{signal:events.signal});
    host.addEventListener('keydown',event=>{const form=event.target.closest?.('[data-discount-form]');if(event.key==='Escape'&&form&&!busy&&!event.defaultPrevented){event.preventDefault();cancel(form.closest('[data-discount-block]').dataset.discountBlock);}},{signal:events.signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-discount-form]'))return;event.preventDefault();void persist(event.target.closest('[data-discount-block]').dataset.discountBlock);},{signal:events.signal});
    draw();
    return {sync:syncRecord,run,edit,hasDraft:()=>drafts.size>0,busy:()=>busy,resume:lock,actions:()=>actions(record),
      destroy(){if(busy)return false;disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  function actions(discount){
    return [{action:'edit',label:'Modifier',icon:'pen',show:true},{action:'refresh',label:'Actualiser',icon:'rotate',show:true},
      {action:'archive',label:'Archiver',icon:'box-archive',danger:true,show:!discount.archived}].filter(item=>item.show).map(({show,...item})=>item);
  }
  window.PrototypeCommerceDiscount={render,mount,actions,fields,values,payload,read,bind,sync,validate,sanitize,state,label,badge,amount,code,scope,usage,period,SECTIONS,FIELDS,SCOPES,STATES};
})();
