/* « Codes promo » record (#653), as the classic editor of /CRM/travel-promotions: « Code et remise » and « Validité et
   limites », each edited on its own (pen, then check or cross) and saved with the classic form's fields and the code's
   version (travel-promotions-data.js). « Copier le code », « Archiver » and « Actualiser » are in « Autres actions ».
   The same fields make the « Nouveau code » form of the list (travel-promotions-page.js). */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const STATES={active:'Actif',scheduled:'Planifié',inactive:'Inactif',expired:'Expiré',archived:'Archivé'};
  const TONES={active:'confirmed',scheduled:'new',inactive:'pending',expired:'unpaid',archived:'canceled'};
  const SCOPES={both:'Voyages de groupe et activités',group_trip:'Voyages de groupe uniquement',activity:'Activités uniquement'};
  const SECTIONS={code:'Code et remise',limits:'Validité et limites'};
  const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const number=(value,digits=2)=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:digits});
  const day=value=>{const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);return parts?parts[3]+'/'+parts[2]+'/'+parts[1]:'';};

  /* ---------- Labels shared with the list ---------- */
  const state=record=>'<span class="status-cell '+(TONES[record.state]||'pending')+'">'+(STATES[record.state]||'Inconnu')+'</span>';
  const scope=(record,scopes={})=>scopes[record.scope]||SCOPES[record.scope]||SCOPES.both;
  const discount=record=>record.type==='flat'?number(record.value)+' Dhs':number(record.value)+' %';
  const usage=record=>number(record.usage_count,0)+' / '+(record.usage_limit>0?number(record.usage_limit,0):'illimité');
  function validity(record){
    if(record.start_date&&record.end_date)return 'Du '+day(record.start_date)+' au '+day(record.end_date);
    if(record.start_date)return 'Dès le '+day(record.start_date);
    if(record.end_date)return 'Jusqu’au '+day(record.end_date);
    return 'Sans limite';
  }
  // As the classic code field: letters without accents, digits, dashes and underscores, 80 at most.
  const sanitize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9_-]+/g,'').slice(0,80);
  function generate(){const bytes=new Uint8Array(7);crypto.getRandomValues(bytes);return 'TRIP-'+Array.from(bytes,byte=>ALPHABET[byte%ALPHABET.length]).join('');}

  /* ---------- Form ---------- */
  // The classic form's values for a code, or the blank code of « Nouveau code ».
  function values(record){
    if(!record)return {promotion_name:'',promotion_code:'',promotion_type:'percent',promotion_value:'',promotion_scope:'both',promotion_start_date:'',promotion_end_date:'',promotion_usage_limit:'0',promotion_first_order_only:'',promotion_card_only:'',promotion_active:'1'};
    return {promotion_name:record.name,promotion_code:record.code,promotion_type:record.type,promotion_value:record.value?String(record.value):'',promotion_scope:record.scope,
      promotion_start_date:record.start_date,promotion_end_date:record.end_date,promotion_usage_limit:String(record.usage_limit),
      promotion_first_order_only:record.first_order_only?'1':'',promotion_card_only:record.card_only?'1':'',promotion_active:record.active?'1':''};
  }
  const hint=text=>'<small class="promotion-hint">'+text+'</small>';
  const field=(label,control,{wide=false,required=false,help=''}={})=>'<label class="field'+(wide?' promotion-wide':'')+'"><span>'+label+(required?' <b aria-hidden="true">*</b>':'')+'</span>'+control+(help?hint(help):'')+'</label>';
  const toggle=(name,label,help,checked)=>'<label class="promotion-toggle promotion-wide"><span><strong>'+label+'</strong>'+hint(help)+'</span><input type="checkbox" class="crm-toggle" role="switch" name="'+name+'" value="1"'+(checked?' checked':'')+'></label>';
  function fields(section,v,{scopes={},record=null,prefix='promotion'}={}){
    const options=Object.keys(scopes).length?scopes:SCOPES;
    if(section==='code')return field('Nom interne','<input type="text" name="promotion_name" maxlength="160" required value="'+esc(v.promotion_name)+'" placeholder="Ex. Offre été voyages">',{wide:true,required:true})
      +'<div class="field promotion-wide"><label for="'+prefix+'-code"><span>Code client <b aria-hidden="true">*</b></span></label><div class="promotion-code-input"><input id="'+prefix+'-code" type="text" name="promotion_code" maxlength="80" required autocapitalize="characters" autocomplete="off" spellcheck="false" value="'+esc(v.promotion_code)+'" placeholder="ETE2026" data-promotion-code-input><button type="button" class="button" data-promotion-generate>Générer</button></div>'+hint('Lettres, chiffres, tirets et underscores. Le code est unique dans tout Triplan.')+'</div>'
      +field('Type de remise','<select name="promotion_type" required>'+[['percent','Pourcentage'],['flat','Montant fixe']].map(([value,label])=>'<option value="'+value+'"'+(v.promotion_type===value?' selected':'')+'>'+label+'</option>').join('')+'</select>',{required:true})
      +field('Valeur','<input type="number" name="promotion_value" min="0.01" step="0.01" inputmode="decimal" required value="'+esc(v.promotion_value)+'">',{required:true})
      +field('Utilisable pour','<select name="promotion_scope" required>'+Object.entries(options).map(([value,label])=>'<option value="'+esc(value)+'"'+(v.promotion_scope===value?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select>',{wide:true,required:true,help:'Ce périmètre est vérifié sur le serveur lors de l’application du code.'});
    return field('Date de début','<input type="date" name="promotion_start_date" value="'+esc(v.promotion_start_date)+'">')
      +field('Date de fin','<input type="date" name="promotion_end_date" value="'+esc(v.promotion_end_date)+'">')
      +field('Limite d’utilisation','<input type="number" name="promotion_usage_limit" min="0" step="1" inputmode="numeric" value="'+esc(v.promotion_usage_limit)+'">',{wide:true,help:'0 signifie sans limite globale. Une même personne ne peut utiliser un code ordinaire qu’une fois.'})
      +(record?'<p class="promotion-usage promotion-wide">'+icon('chart-simple')+'<span><strong>'+number(record.usage_count,0)+'</strong> utilisation(s) enregistrée(s)</span></p>':'')
      +toggle('promotion_first_order_only','Première réservation uniquement','Refuser le code aux contacts ayant déjà commandé.',v.promotion_first_order_only==='1')
      +toggle('promotion_card_only','Paiement en ligne uniquement','Le code ne réduit pas le montant du virement bancaire.',v.promotion_card_only==='1')
      +toggle('promotion_active','Code actif','Les dates et limites restent vérifiées avant chaque utilisation.',v.promotion_active==='1');
  }
  // A form's values over the draft's: a section only sends what it shows, the rest stays as read.
  function read(form,base){
    const next={...base};
    form.querySelectorAll('[name^="promotion_"]').forEach(input=>{next[input.name]=input.type==='checkbox'?(input.checked?'1':''):input.value;});
    if(next.promotion_code!==undefined)next.promotion_code=sanitize(next.promotion_code);
    return next;
  }
  // The code field cleans what is typed and « Générer » proposes a code, as on the classic page.
  function bind(form,signal){
    form.addEventListener('input',event=>{
      const input=event.target;if(!input.matches?.('[data-promotion-code-input]'))return;
      const caret=input.selectionStart,clean=sanitize(input.value);if(clean===input.value)return;
      input.value=clean;if(caret!=null)input.setSelectionRange(Math.min(caret,clean.length),Math.min(caret,clean.length));
    },{signal});
    form.addEventListener('click',event=>{
      const button=event.target.closest('[data-promotion-generate]');if(!button||button.disabled)return;
      const input=form.querySelector('[data-promotion-code-input]');input.value=generate();input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();
    },{signal});
  }

  /* ---------- Record ---------- */
  const card=(key,content,heading='')=>'<section class="card promotion-card" data-promotion-block="'+key+'"><div class="card-heading"><h3>'+SECTIONS[key]+'</h3>'+heading+'</div>'+content+'</section>';
  const facts=rows=>'<dl class="identity-read workspace-facts promotion-facts">'+rows.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const yes=value=>value?'Oui':'Non';
  function identity(record){
    return '<section class="card promotion-identity"><div class="identity-top"><div class="identity-title"><p class="promotion-kicker">'+icon('ticket')+' Code promo voyages</p><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2></div><div class="identity-actions"><span class="record-id">#'+record.id+'</span></div></div>'
      +'<div class="contact-actions promotion-identity-line"><span class="promotion-code"><code>'+esc(record.code)+'</code><button type="button" class="icon-button" data-promotion-copy aria-label="Copier le code '+esc(record.code)+'" title="Copier le code">'+icon('copy')+'</button></span>'+state(record)
      +(record.legacy?'<span class="promotion-note">Code historique compatible</span>':'')+'</div></section>';
  }
  function section(key,record,draft,scopes){
    const id='promotion-'+record.id+'-'+key,editing=draft?.section===key;
    const heading=editing?'<div class="section-save-actions"><button type="submit" form="'+id+'" class="icon-button" data-promotion-save aria-label="Enregistrer '+SECTIONS[key].toLowerCase()+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-promotion-cancel aria-label="Annuler les modifications" title="Annuler">'+icon('xmark')+'</button></div>'
      :'<button type="button" class="icon-button" data-promotion-edit="'+key+'" aria-label="Modifier '+SECTIONS[key].toLowerCase()+'" title="Modifier">'+icon('pen')+'</button>';
    if(editing)return card(key,'<form id="'+id+'" class="promotion-form" data-promotion-form novalidate>'+fields(key,draft.values,{scopes,record,prefix:id})+'<p class="promotion-error promotion-wide" role="alert" hidden></p></form>',heading);
    if(key==='code')return card(key,facts([['Nom interne',esc(record.name)],['Code client','<code>'+esc(record.code)+'</code>'],['Remise',esc(discount(record))+' · '+(record.type==='flat'?'Montant fixe':'Pourcentage')],['Utilisable pour',esc(scope(record,scopes))]]),heading);
    return card(key,facts([['Validité',esc(validity(record))],['Usage',esc(usage(record))],['Première réservation uniquement',yes(record.first_order_only)],['Paiement en ligne uniquement',yes(record.card_only)],['Code actif',yes(record.active)+' · '+state(record)]]),heading);
  }
  const body=(record,draft,scopes)=>identity(record)+section('code',record,draft,scopes)+section('limits',record,draft,scopes);
  const render=(record,scopes=window.TriplanNextTravelPromotions?.scopes?.()||{})=>'<div class="promotion-workspace">'+body(record,null,scopes)+'</div>';
  function mount(host,initial,options={}){
    let record=initial,draft=null,busy=false,uncertain=false,disposed=false;
    const data=options.data||window.TriplanNextTravelPromotions,events=new AbortController(),notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const scopes=()=>options.scopes?.()||data.scopes?.()||{};
    const canEdit=()=>!busy&&!uncertain&&!disposed&&options.canEdit?.()!==false;
    function lock(){
      host.querySelectorAll('[data-promotion-edit]').forEach(node=>{node.disabled=!canEdit()||!!draft;});
      host.querySelectorAll('[data-promotion-form] :is(input,select,button),[data-promotion-save]').forEach(node=>{node.disabled=!canEdit();});
      host.querySelectorAll('[data-promotion-cancel]').forEach(node=>{node.disabled=busy;});
      window.PrototypeControls?.enhance(host);
    }
    // The workspace's « Autres actions » button sits in the heading: it is kept across redraws.
    function draw(){
      const menu=host.querySelector('[data-context-header]');window.PrototypeControls?.release(host);host.innerHTML=body(record,draft,scopes());
      if(menu)host.querySelector('.identity-actions')?.append(menu);
      const form=host.querySelector('[data-promotion-form]');if(form)bind(form,events.signal);
      lock();
    }
    // A code read again (the list) clears an unconfirmed save; a draft keeps its version, so a stale save answers 409.
    function sync(next,{fresh=false}={}){if(fresh&&!busy)uncertain=false;record=next;if(draft)lock();else draw();}
    function edit(key='code'){
      if(!canEdit()||draft||!SECTIONS[key])return;draft={section:key,version:record.version,values:values(record)};draw();
      host.querySelector('[data-promotion-form] :is(input,select):not(:disabled)')?.focus({preventScroll:true});emit();
    }
    function cancel(){if(busy)return;draft=null;draw();emit();}
    function error(message){const target=host.querySelector('[data-promotion-form] [role="alert"]');if(target){target.hidden=false;target.textContent=message;}else notify(message);}
    async function persist(){
      const form=host.querySelector('[data-promotion-form]');if(!draft||!form||!canEdit())return;
      if(!form.checkValidity()){form.reportValidity();return;}
      const state=read(form,draft.values);busy=true;lock();emit();
      try{
        const next=await data.save(state,{id:record.id,version:draft.version});if(disposed)return;
        draft=null;record=next;draw();await options.onSaved?.(next);notify('Le code promo a été enregistré.');
      }catch(failure){if(failure.uncertain)uncertain=true;error(failure.message||'Le code promo n’a pas pu être enregistré. Réessayez.');}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function archive(){
      if(busy||uncertain||record.archived)return;if(draft){notify('Enregistrez ou annulez les modifications avant cette action.');return;}
      if(!await window.CrmConfirm.open({title:'Archiver et désactiver ce code promo ?',message:'Le code ne sera plus accepté. Pour le réutiliser, modifiez-le et réactivez-le.',details:[{label:'Code',value:record.code},{label:'Campagne',value:record.name}],confirmLabel:'Archiver',danger:true}))return;
      if(disposed||busy||draft)return;busy=true;lock();emit();
      try{const next=await data.archive(record);if(disposed)return;record=next;draw();await options.onSaved?.(next);notify('Le code promo a été archivé et désactivé.');}
      catch(failure){if(failure.uncertain)uncertain=true;notify(failure.message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    function copy(target=null){window.PrototypeCopy?.write(target,record.code).then(()=>notify('Code '+record.code+' copié.')).catch(()=>notify('Copie impossible.'));}
    async function run(action){
      if(action==='edit')return edit('code');
      if(action==='copy')return copy();
      if(action==='archive')return archive();
      if(action==='refresh'){if(draft){notify('Enregistrez ou annulez les modifications avant d’actualiser.');return;}await options.refresh?.();}
    }
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||target.disabled)return;
      if(target.hasAttribute('data-promotion-edit'))edit(target.dataset.promotionEdit);
      if(target.hasAttribute('data-promotion-cancel'))cancel();
      if(target.hasAttribute('data-promotion-copy'))copy(target);
    },{signal:events.signal});
    host.addEventListener('input',()=>{if(draft)emit();},{signal:events.signal});
    host.addEventListener('keydown',event=>{if(event.key==='Escape'&&draft&&!busy&&event.target.closest?.('[data-promotion-form]')){event.preventDefault();cancel();}},{signal:events.signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-promotion-form]'))return;event.preventDefault();void persist();},{signal:events.signal});
    draw();
    return {sync,run,edit,hasDraft:()=>!!draft,busy:()=>busy,resume:lock,actions:()=>actions(record),destroy(){if(busy)return false;disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  function actions(record){
    return [{action:'edit',label:'Modifier',icon:'pen',show:true},{action:'copy',label:'Copier le code',icon:'copy',show:!!record.code},
      {action:'refresh',label:'Actualiser',icon:'rotate',show:true},{action:'archive',label:'Archiver',icon:'box-archive',danger:true,show:!record.archived}]
      .filter(item=>item.show).map(({show,...item})=>item);
  }
  window.PrototypeTravelPromotion={render,mount,actions,fields,values,read,bind,sanitize,generate,state,scope,discount,usage,validity,STATES,SCOPES};
})();
