/* Task types (#656): the classic /CRM/task-types catalogue, read from TaskTypes::all() through the unchanged
   triplan_assignments `config` (administrators only, as the classic page). Each type is a record: identity, its form,
   linked objects, automatic title and automation, with a preview of the form. Part 2 edits them section by section
   (task-type-editor.js) and saves the whole type with the unchanged `type_save`. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const titles={identity:t('Identité'),fields:t('Champs spécifiques'),objects:t('Objets liés'),title:t('Titre automatique'),automation:t('Automatisation'),preview:t('Aperçu du formulaire')};
  const AUTOMATIONS={standard:t('Aucune automatisation'),capacity_increase:t('Augmenter la capacité des éditions')};
  const safeIcon=name=>/^fa-[a-z0-9-]+$/.test(name||'')?name:'fa-list-check';
  const safeColor=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#64748b';
  const glyph=type=>'<i class="fa-solid '+safeIcon(type.icon)+' task-type-icon" style="--task-type-color:'+safeColor(type.color)+'" aria-hidden="true"></i>';
  const state=type=>'<span class="status-cell task-status '+(type.active?'confirmed':'canceled')+'">'+(type.active?t('Actif'):t('Archivé'))+'</span>';
  const facts=rows=>'<dl class="identity-read workspace-facts task-facts">'+rows.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const fields=type=>Array.isArray(type.fields)?type.fields:[];

  /* ---------- Data ---------- */
  // The record keeps the labels it needs (formats, objects, icons) so it renders without another request.
  function record(type,config){
    const id=String(type?.id||'');if(!id)throw Error(t('Un type de tâche reçu est invalide.'));
    return {...type,id,kind:'task-type',name:String(type.title||'').trim()||t('Type sans titre'),version:Number(type.version)||0,active:type.active!==false,
      catalogue:{field_kinds:config.field_kinds||{},relation_types:config.relation_types||{},type_icons:config.type_icons||{},workflows:config.workflows||[]}};
  }
  async function context({fresh=true,signal}={}){
    const config=await window.CrmNextTaskData.config({fresh,signal});
    if(config.admin!==true)throw Object.assign(Error(t('Configuration réservée aux administrateurs.')),{status:403});
    return {config,types:Object.values(config.type_definitions||{}).map(type=>record(type,config))};
  }
  async function get(id,options={}){const {types}=await context(options),found=types.find(type=>type.id===String(id));if(!found)throw Error(t('Type de tâche introuvable.'));return found;}
  // The definition TaskTypes::save() reads: the saved type with its expected version, without the record's own keys.
  function definition(type){
    const clone=value=>JSON.parse(JSON.stringify(value));
    return {id:type.id,version:Number(type.version)||0,title:String(type.title??''),icon:type.icon,color:type.color,active:type.active!==false,allow_objects:type.allow_objects!==false,
      object_types:[...(type.object_types||[])],fields:clone(fields(type)),title_rule:clone(type.title_rule||{enabled:false,template:''}),automation:clone(type.automation||{kind:'standard'})};
  }
  // `type_save` with a request key: replaying the same key and payload returns the saved type without a second change.
  async function save(payload,key){
    const {data:config}=await window.CrmNextTaskData.call('type_save',payload,{request_key:key},{write:true}),saved=config?.type_definitions?.[payload.id];
    if(!saved)throw Object.assign(Error(t('Type enregistré, mais introuvable. Actualisez la page.')),{confirmed:true});
    return {config,record:record(saved,config),types:Object.values(config.type_definitions).map(type=>record(type,config))};
  }
  // List summaries, shared by the table and the cards.
  function objects(type){
    if(!type.allow_objects)return t('Aucun');
    const kinds=Array.isArray(type.object_types)?type.object_types:[];
    return kinds.length?kinds.map(kind=>type.catalogue?.relation_types?.[kind]||kind).join(', '):t('Tous');
  }
  const automation=type=>AUTOMATIONS[type.automation?.kind]||AUTOMATIONS.standard;
  const count=type=>tn(fields(type).length,'{count} champ','{count} champs');

  /* ---------- Record ---------- */
  function render(record){
    return '<div class="task-workspace task-type-workspace"><section class="card task-identity task-type-identity"><div class="identity-top"><span class="task-glyph task-type-glyph" data-type-glyph aria-hidden="true"></span><div class="identity-title"><p class="task-kicker">'+icon('sliders')+' '+t('Type de tâche')+'</p><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><p class="task-summary" data-type-summary></p></div><div class="identity-actions"><span class="record-id"><span data-type-id>'+esc(record.id)+'</span><button type="button" class="copy-id" data-type-copy aria-label="'+t('Copier l’identifiant du type')+'">'+icon('copy')+'</button></span><button type="button" class="icon-button" data-type-refresh aria-label="'+t('Actualiser la fiche')+'" title="'+t('Actualiser la fiche')+'">'+icon('rotate-right')+'</button></div></div></section>'+
      '<div class="task-type-details">'+Object.entries(titles).map(([key,label])=>'<section class="card" data-task-type-block="'+key+'"><div class="card-heading"><h3>'+label+'</h3>'+(key==='preview'?'':'<button type="button" class="icon-button" data-type-edit="'+key+'" aria-label="'+t('Modifier {label}',{label:esc(label.toLowerCase())})+'" title="'+t('Modifier')+'">'+icon('pen')+'</button>')+'</div><div data-type-body></div></section>').join('')+'</div></div>';
  }
  // One field of the form, as the classic builder describes it: format, rule, choices, limits, object and condition.
  function field(definition,siblings,catalogue){
    const notes=[],kind=definition.kind;
    if(['select','multiselect'].includes(kind))notes.push(t('Choix : {choices}',{choices:(definition.options||[]).map(option=>option.label).filter(Boolean).join(', ')||t('aucun')}));
    if(kind==='number'){
      const bound=value=>value===undefined||value===null||value===''?'':Number.isFinite(Number(value))?window.CrmNextI18n.number(Number(value)):String(value);
      const bounds=[bound(definition.min)&&t('minimum {value}',{value:bound(definition.min)}),bound(definition.max)&&t('maximum {value}',{value:bound(definition.max)})].filter(Boolean);
      if(bounds.length)notes.push(bounds.join(', ').replace(/^./,letter=>letter.toUpperCase()));
      if(definition.integer)notes.push(t('Nombres entiers uniquement'));
    }
    if(kind==='object'){
      const object=catalogue.relation_types?.[definition.object_type]||definition.object_type||'—';
      notes.push(definition.multiple?t('Objet : {object} · plusieurs objets',{object}):t('Objet : {object}',{object}));
      if(definition.object_type==='edition'&&definition.upcoming)notes.push(t('Éditions à venir, groupées par semaine'));
    }
    if(definition.visible_when?.field){
      const source=siblings.find(row=>row.id===definition.visible_when.field),value=source?.options?.find(option=>option.value===definition.visible_when.value)?.label||definition.visible_when.value;
      notes.push(t('Affiché si « {field} » vaut « {value} »',{field:source?.label||definition.visible_when.field,value}));
    }
    if(definition.help)notes.push(t('Aide : {help}',{help:definition.help}));
    return '<li class="task-type-field"><div class="task-type-field-head"><strong>'+esc(definition.label||t('Champ sans nom'))+'</strong><span class="task-type-format">'+esc(catalogue.field_kinds?.[kind]||kind)+'</span>'+(definition.required?'<span class="status-cell pending">'+t('Obligatoire')+'</span>':'')+'</div>'
      +(notes.length?'<ul class="task-type-field-notes">'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'')
      +(kind==='repeater'?list(definition.fields||[],catalogue,true):'')+'</li>';
  }
  function list(rows,catalogue,nested=false){
    if(!rows.length)return '<p class="task-muted">'+(nested?t('Aucun sous-champ.'):t('Aucun champ spécifique. La création ne demande que les informations communes.'))+'</p>';
    return '<ol class="task-type-fields'+(nested?' is-nested':'')+'">'+rows.map(row=>field(row,rows,catalogue)).join('')+'</ol>';
  }
  // The classic builder's sample: {{type}} reads the type's title, other variables their label.
  function sample(record){
    const variables=window.CrmNextTaskTitles?.variables(record,record.catalogue.relation_types)||[],known=new Map(variables.map(row=>[row.value,row.label]));
    return (record.title_rule?.template||'').replace(/\{\{\s*([^{}]+?)\s*\}\}/gu,(_,key)=>key.trim()==='type'?record.name:'['+(known.get(key.trim())||t('Variable indisponible'))+']');
  }
  function body(key,record){
    const catalogue=record.catalogue;
    if(key==='identity')return facts([[t('Titre'),esc(record.name)],[t('Icône'),glyph(record)+esc(catalogue.type_icons?.[record.icon]||record.icon||'—')],[t('Couleur'),'<span class="task-type-swatch" style="--task-type-color:'+safeColor(record.color)+'" aria-hidden="true"></span>'+esc(record.color||'—')],[t('Statut'),state(record)],[t('Version'),esc(record.version)],[t('Identifiant',null,'numéro'),esc(record.id)]]);
    if(key==='fields')return list(fields(record),catalogue);
    if(key==='objects'){
      if(!record.allow_objects)return '<p class="task-muted">'+t('Aucun objet lié : les sélecteurs d’objets sont masqués à la création.')+'</p>';
      const kinds=Array.isArray(record.object_types)?record.object_types:[];
      return (kinds.length?'<ul class="task-type-chips">'+kinds.map(kind=>'<li>'+esc(catalogue.relation_types?.[kind]||kind)+'</li>').join('')+'</ul>':'<p class="task-muted">'+t('Tous les types d’objets.')+'</p>')+'<p class="task-hint">'+t('Cette règle s’applique aussi aux champs « Objet lié ».')+'</p>';
    }
    if(key==='title'){
      if(!record.title_rule?.enabled)return '<p class="task-muted">'+t('Désactivé : la personne qui crée la tâche saisit le titre.')+'</p>';
      return facts([[t('Structure'),'<code class="task-type-template">'+esc(record.title_rule.template||'')+'</code>'],[t('Aperçu'),esc(sample(record)||'—')]])+'<p class="task-hint">'+t('Le titre proposé reste modifiable à la création.')+'</p>';
    }
    if(key==='automation'){
      const rule=record.automation||{kind:'standard'};
      if(rule.kind!=='capacity_increase')return '<p class="task-muted">'+esc(automation(record))+'.</p>';
      const repeater=fields(record).find(row=>row.id===rule.repeater),children=repeater?.fields||[],label=id=>esc(children.find(row=>row.id===id)?.label||id||'—');
      return facts([[t('À la validation'),esc(automation(record))],[t('Groupe des éditions'),esc(repeater?.label||rule.repeater||'—')],[t('Champ édition'),label(rule.edition)],[t('Champ capacité totale'),label(rule.capacity)]])
        +'<p class="task-hint">'+t('L’organisateur consigne les confirmations puis valide chaque édition. La capacité est appliquée et les commerciaux sont informés.')+'</p>';
    }
    return '<p class="task-hint">'+t('Le formulaire tel qu’il apparaît à la création, sans enregistrement.')+'</p><button type="button" class="button" data-type-preview aria-expanded="false">'+icon('eye')+' '+t('Afficher l’aperçu')+'</button><div class="task-type-preview" data-type-preview-area hidden></div>';
  }

  function mount(host,initial,options={}){
    let record=initial,preview=null,busy=false,pending=null,disposed=false;
    const events=new AbortController(),q=selector=>host.querySelector(selector),edits=new Map(),E=()=>window.CrmNextTaskTypeEditor,data=()=>options.data||window.CrmNextTaskTypeData;
    const notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const block=key=>q('[data-task-type-block="'+key+'"]'),formId=key=>'task-type-'+record.id+'-'+key;
    function header(){
      const glyphNode=q('[data-type-glyph]');glyphNode.innerHTML=glyph(record);glyphNode.style.setProperty('--task-type-color',safeColor(record.color));
      q('#record-name').textContent=record.name;q('[data-type-id]').textContent=record.id;
      q('[data-type-summary]').innerHTML=state(record)+'<span>'+t('Version {version}',{version:esc(record.version)})+'</span><span>'+esc(count(record))+'</span>';
    }
    // A section being edited keeps its draft; the preview shows the saved type, or the fields being edited.
    function view(key){
      if(edits.has(key))return;if(key==='preview')closePreview();
      const node=block(key)?.querySelector('[data-type-body]');if(!node)return;window.CrmNextControls?.release(node);node.innerHTML=body(key,record);window.CrmNextControls?.enhance(node);
    }
    function sync(next){
      if(next)record=next;header();
      for(const [key,draft] of edits)if(!draft.conflict&&E().part(key,record)!==draft.source){draft.conflict=true;error(key,t('Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.'));}
      Object.keys(titles).forEach(view);lock();
    }
    const hold=inert=>node=>{if(inert){if(!node.disabled){node.disabled=true;node.dataset.typeLocked='';}}else if('typeLocked' in node.dataset){node.disabled=false;delete node.dataset.typeLocked;}};
    function lock(){
      q('[data-type-refresh]')?.toggleAttribute('disabled',busy);
      for(const key of E()?.editable||[]){
        const surface=block(key);if(!surface)continue;const draft=edits.get(key),pen=surface.querySelector('[data-type-edit]');
        if(pen){pen.hidden=Boolean(draft);pen.disabled=busy||Boolean(pending);}
        if(!draft)continue;
        // An unconfirmed save is replayed as it was sent: the section stays frozen until it is confirmed or cancelled.
        const frozen=pending?.block===key,form=surface.querySelector('[data-type-form]'),save=surface.querySelector('[data-type-save]');
        if(save){save.disabled=busy||draft.conflict||Boolean(pending&&!frozen);save.setAttribute('aria-busy',String(busy&&frozen));save.title=frozen&&!busy?t('Réessayer sans doublon'):t('Enregistrer');}
        surface.querySelector('[data-type-cancel]')?.toggleAttribute('disabled',busy);
        if(!form)continue;form.setAttribute('aria-busy',String(busy));
        form.querySelectorAll('input,select,textarea,button:not([data-type-reload])').forEach(hold(busy||frozen));window.CrmNextControls?.enhance(form);
      }
    }
    function error(key,message='',reload=false){
      const node=block(key)?.querySelector('[data-type-edit-error]');if(!node){if(message)notify(message);return;}
      node.hidden=!message;node.querySelector('span').textContent=message;node.querySelector('[data-type-reload]').hidden=!reload;
    }
    function actions(key){
      const head=block(key)?.querySelector('.card-heading');if(!head)return;head.querySelector('[data-type-edit-actions]')?.remove();if(!edits.has(key))return;
      const label=esc(titles[key].toLowerCase());
      head.insertAdjacentHTML('beforeend','<span class="workspace-edit-actions" data-type-edit-actions><button type="submit" form="'+formId(key)+'" class="icon-button" data-type-save aria-label="'+t('Enregistrer {label}',{label})+'" title="'+t('Enregistrer')+'">'+icon('check')+'</button><button type="button" class="icon-button" data-type-cancel="'+key+'" aria-label="'+t('Annuler {label}',{label})+'" title="'+t('Annuler')+'">'+icon('xmark')+'</button></span>');
    }
    function edit(key){
      if(busy||pending||edits.has(key)||!E()?.editable.includes(key))return;
      const draft={source:E().part(key,record),conflict:false,...E().start(key,record)};edits.set(key,draft);
      const node=block(key).querySelector('[data-type-body]');window.CrmNextControls?.release(node);
      node.innerHTML='<form id="'+formId(key)+'" class="task-edit-form task-type-form" data-type-form="'+key+'"><div class="record-edit-state is-error task-edit-wide" data-type-edit-error role="alert" hidden><span></span><button type="button" class="button compact" data-type-reload hidden>'+icon('rotate-right')+' '+t('Actualiser la fiche')+'</button></div>'+E().form(key,record,draft)+'</form>';
      const form=node.querySelector('form');E().bind(key,form,draft,record,{changed:()=>{if(key==='fields'&&preview)openPreview();emit();}});
      actions(key);window.CrmNextControls?.enhance(node);lock();
      // The first visible control: folded fields show only their summaries.
      [...node.querySelectorAll('input:not([type="hidden"]):not(:disabled),textarea:not(:disabled),button.dropdown-toggle:not(:disabled),summary,button:not(:disabled)')].find(control=>control.getClientRects().length)?.focus({preventScroll:true});emit();
    }
    function close(key){
      if(!edits.has(key))return;const focused=block(key).contains(document.activeElement);
      edits.delete(key);actions(key);view(key);lock();if(key==='fields'&&preview)openPreview();
      if(focused)block(key).querySelector('[data-type-edit]')?.focus({preventScroll:true});
    }
    // Native checks first (unfolding a field that needs an answer), then the section's own rules.
    function valid(form){
      form.querySelectorAll(':invalid').forEach(node=>{let details=node.closest('details');while(details){details.open=true;details=details.parentElement?.closest('details');}});
      return form.reportValidity();
    }
    async function save(key){
      const draft=edits.get(key);if(!draft||busy)return;
      if(pending&&pending.block!==key){error(key,t('Réessayez d’abord l’enregistrement en attente.'));return;}
      if(!pending){
        const form=block(key).querySelector('[data-type-form]');if(draft.conflict||!valid(form))return;
        try{pending={block:key,payload:{...definition(record),...E().capture(key,form,draft)},key:crypto.randomUUID()};}catch(problem){error(key,problem.message);return;}
      }
      error(key);busy=true;lock();emit();
      try{
        const {record:fresh}=await data().save(pending.payload,pending.key);if(disposed)return;
        pending=null;edits.delete(key);actions(key);busy=false;sync(fresh);if(key==='fields'&&preview)openPreview();
        block(key).querySelector('[data-type-edit]')?.focus({preventScroll:true});notify(t('Type enregistré.'));await options.onSaved?.(fresh);
      }catch(problem){if(disposed)return;if(problem.confirmed)pending=null;busy=false;error(key,problem.message,problem.status===409);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // Cancelling an unconfirmed save drops it and reads the type again, which shows whether it was recorded.
    function cancel(key){if(busy||!edits.has(key))return;const uncertain=pending?.block===key;if(uncertain)pending=null;close(key);emit();if(uncertain)void refresh({quiet:true});}
    function closePreview(){preview?.destroy?.();preview=null;}
    function openPreview(){
      const area=q('[data-type-preview-area]'),fieldsDraft=edits.get('fields');if(!area)return;closePreview();window.CrmNextControls?.release(area);area.replaceChildren();area.hidden=false;
      const shown=fieldsDraft?{...record,fields:fieldsDraft.fields}:record;
      if(fieldsDraft)area.insertAdjacentHTML('afterbegin','<p class="task-hint">'+t('Aperçu avec les champs en cours de modification.')+'</p>');
      const surface=document.createElement('div');area.append(surface);
      // As the classic builder: repeated groups start with one empty row; lookups return nothing.
      preview=window.CrmNextTaskFields.mount(surface,{definition:shown,values:Object.fromEntries(fields(shown).filter(row=>row.kind==='repeater').map(row=>[row.id,[{}]])),relations:[],readonly:true,relationTypes:record.catalogue.relation_types,lookup:async()=>({items:[],more:false})});
      window.CrmNextControls?.enhance(area);
    }
    function togglePreview(button){
      const area=q('[data-type-preview-area]');if(preview){closePreview();window.CrmNextControls?.release(area);area.replaceChildren();area.hidden=true;button.setAttribute('aria-expanded','false');button.innerHTML=icon('eye')+' '+t('Afficher l’aperçu');return;}
      try{openPreview();button.setAttribute('aria-expanded','true');button.innerHTML=icon('eye-slash')+' '+t('Masquer l’aperçu');}
      catch(error){closePreview();area.hidden=true;notify(error.message||t('Aperçu indisponible.'));}
    }
    // « Actualiser la fiche »: open sections keep their drafts; a section changed elsewhere is put in conflict.
    async function refresh({quiet=false}={}){
      if(busy)return;if(pending){if(!quiet)error(pending.block,t('Réessayez d’abord l’enregistrement en attente.'));return;}
      busy=true;lock();emit();
      try{const fresh=await data().get(record.id);if(disposed)return;busy=false;sync(fresh);for(const [key,draft] of edits)if(!draft.conflict)error(key);options.onReconciled?.(fresh);if(!quiet)notify(t('Fiche actualisée.'));}
      catch(problem){if(!disposed&&!quiet)notify(problem.message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    host.addEventListener('submit',event=>{const form=event.target.closest('[data-type-form]');if(!form)return;event.preventDefault();void save(form.dataset.typeForm);},{signal:events.signal});
    host.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||!host.contains(button)||button.disabled)return;
      if(button.hasAttribute('data-type-copy'))void window.CrmNextCopy?.write(button,record.id).then(()=>notify(t('Copié'))).catch(()=>notify(t('Copie impossible. Réessayez.')));
      if(button.hasAttribute('data-type-refresh')||button.hasAttribute('data-type-reload'))void refresh();
      if(button.hasAttribute('data-type-preview'))togglePreview(button);
      if(button.dataset.typeEdit)edit(button.dataset.typeEdit);
      if(button.dataset.typeCancel)cancel(button.dataset.typeCancel);
    },{signal:events.signal});
    sync(record);
    // A newer version read by the list repaints the record; open sections keep their drafts.
    return {sync(next){if(next&&next.version!==record.version)sync(next);},refresh,hasDraft:()=>Boolean(pending||edits.size),busy:()=>busy,
      destroy(){if(busy)return false;disposed=true;events.abort();closePreview();window.CrmNextControls?.release(host);return true;}};
  }

  window.CrmNextTaskTypeData={context,get,record,definition,save,objects,automation,count,glyph,state};
  window.CrmNextTaskTypes={render,mount,titles};
})();
