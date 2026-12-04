/* Task types (#656): the classic /CRM/task-types catalogue, read from TaskTypes::all() through the unchanged
   triplan_assignments `config` (administrators only, as the classic page). Part 1 shows each type as a record:
   identity, its form, linked objects, automatic title and automation, with a read-only preview of the form. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const titles={identity:'Identité',fields:'Champs spécifiques',objects:'Objets liés',title:'Titre automatique',automation:'Automatisation',preview:'Aperçu du formulaire'};
  const AUTOMATIONS={standard:'Aucune automatisation',capacity_increase:'Augmenter la capacité des éditions'};
  const safeIcon=name=>/^fa-[a-z0-9-]+$/.test(name||'')?name:'fa-list-check';
  const safeColor=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#64748b';
  const glyph=type=>'<i class="fa-solid '+safeIcon(type.icon)+' task-type-icon" style="--task-type-color:'+safeColor(type.color)+'" aria-hidden="true"></i>';
  const state=type=>'<span class="status-cell task-status '+(type.active?'confirmed':'canceled')+'">'+(type.active?'Actif':'Archivé')+'</span>';
  const facts=rows=>'<dl class="identity-read workspace-facts task-facts">'+rows.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const fields=type=>Array.isArray(type.fields)?type.fields:[];

  /* ---------- Data ---------- */
  // The record keeps the labels it needs (formats, objects, icons) so it renders without another request.
  function record(type,config){
    const id=String(type?.id||'');if(!id)throw Error('Un type de tâche reçu est invalide.');
    return {...type,id,kind:'task-type',name:String(type.title||'').trim()||'Type sans titre',version:Number(type.version)||0,active:type.active!==false,
      catalogue:{field_kinds:config.field_kinds||{},relation_types:config.relation_types||{},type_icons:config.type_icons||{}}};
  }
  async function context({fresh=true,signal}={}){
    const config=await window.TriplanNextTasks.config({fresh,signal});
    if(config.admin!==true)throw Object.assign(Error('Configuration réservée aux administrateurs.'),{status:403});
    return {config,types:Object.values(config.type_definitions||{}).map(type=>record(type,config))};
  }
  async function get(id,options={}){const {types}=await context(options),found=types.find(type=>type.id===String(id));if(!found)throw Error('Type de tâche introuvable.');return found;}
  // List summaries, shared by the table and the cards.
  function objects(type){
    if(!type.allow_objects)return 'Aucun';
    const kinds=Array.isArray(type.object_types)?type.object_types:[];
    return kinds.length?kinds.map(kind=>type.catalogue?.relation_types?.[kind]||kind).join(', '):'Tous';
  }
  const automation=type=>AUTOMATIONS[type.automation?.kind]||AUTOMATIONS.standard;
  const count=type=>{const total=fields(type).length;return total+' champ'+(total>1?'s':'');};

  /* ---------- Record ---------- */
  function render(record){
    return '<div class="task-workspace task-type-workspace"><section class="card task-identity task-type-identity"><div class="identity-top"><span class="task-glyph task-type-glyph" data-type-glyph aria-hidden="true"></span><div class="identity-title"><p class="task-kicker">'+icon('sliders')+' Type de tâche</p><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><p class="task-summary" data-type-summary></p></div><div class="identity-actions"><span class="record-id"><span data-type-id>'+esc(record.id)+'</span><button type="button" class="copy-id" data-type-copy aria-label="Copier l’identifiant du type">'+icon('copy')+'</button></span><button type="button" class="icon-button" data-type-refresh aria-label="Actualiser la fiche" title="Actualiser la fiche">'+icon('rotate-right')+'</button></div></div></section>'+
      '<div class="task-type-details">'+Object.entries(titles).map(([key,label])=>'<section class="card" data-task-type-block="'+key+'"><div class="card-heading"><h3>'+label+'</h3></div><div data-type-body></div></section>').join('')+'</div></div>';
  }
  // One field of the form, as the classic builder describes it: format, rule, choices, limits, object and condition.
  function field(definition,siblings,catalogue){
    const notes=[],kind=definition.kind;
    if(['select','multiselect'].includes(kind))notes.push('Choix : '+((definition.options||[]).map(option=>option.label).filter(Boolean).join(', ')||'aucun'));
    if(kind==='number'){
      const bound=value=>value===undefined||value===null||value===''?'':Number.isFinite(Number(value))?Number(value).toLocaleString('fr-FR'):String(value);
      const bounds=[bound(definition.min)&&'minimum '+bound(definition.min),bound(definition.max)&&'maximum '+bound(definition.max)].filter(Boolean);
      if(bounds.length)notes.push(bounds.join(', ').replace(/^./,letter=>letter.toUpperCase()));
      if(definition.integer)notes.push('Nombres entiers uniquement');
    }
    if(kind==='object'){
      notes.push('Objet : '+(catalogue.relation_types?.[definition.object_type]||definition.object_type||'—')+(definition.multiple?' · plusieurs objets':''));
      if(definition.object_type==='edition'&&definition.upcoming)notes.push('Éditions à venir, groupées par semaine');
    }
    if(definition.visible_when?.field){
      const source=siblings.find(row=>row.id===definition.visible_when.field),value=source?.options?.find(option=>option.value===definition.visible_when.value)?.label||definition.visible_when.value;
      notes.push('Affiché si « '+(source?.label||definition.visible_when.field)+' » vaut « '+value+' »');
    }
    if(definition.help)notes.push('Aide : '+definition.help);
    return '<li class="task-type-field"><div class="task-type-field-head"><strong>'+esc(definition.label||'Champ sans nom')+'</strong><span class="task-type-format">'+esc(catalogue.field_kinds?.[kind]||kind)+'</span>'+(definition.required?'<span class="status-cell pending">Obligatoire</span>':'')+'</div>'
      +(notes.length?'<ul class="task-type-field-notes">'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'')
      +(kind==='repeater'?list(definition.fields||[],catalogue,true):'')+'</li>';
  }
  function list(rows,catalogue,nested=false){
    if(!rows.length)return '<p class="task-muted">'+(nested?'Aucun sous-champ.':'Aucun champ spécifique. La création ne demande que les informations communes.')+'</p>';
    return '<ol class="task-type-fields'+(nested?' is-nested':'')+'">'+rows.map(row=>field(row,rows,catalogue)).join('')+'</ol>';
  }
  // The classic builder's sample: {{type}} reads the type's title, other variables their label.
  function sample(record){
    const variables=window.TriplanTaskTitles?.variables(record,record.catalogue.relation_types)||[],known=new Map(variables.map(row=>[row.value,row.label]));
    return (record.title_rule?.template||'').replace(/\{\{\s*([^{}]+?)\s*\}\}/gu,(_,key)=>key.trim()==='type'?record.name:'['+(known.get(key.trim())||'Variable indisponible')+']');
  }
  function body(key,record){
    const catalogue=record.catalogue;
    if(key==='identity')return facts([['Titre',esc(record.name)],['Icône',glyph(record)+esc(catalogue.type_icons?.[record.icon]||record.icon||'—')],['Couleur','<span class="task-type-swatch" style="--task-type-color:'+safeColor(record.color)+'" aria-hidden="true"></span>'+esc(record.color||'—')],['Statut',state(record)],['Version',esc(record.version)],['Identifiant',esc(record.id)]]);
    if(key==='fields')return list(fields(record),catalogue);
    if(key==='objects'){
      if(!record.allow_objects)return '<p class="task-muted">Aucun objet lié : les sélecteurs d’objets sont masqués à la création.</p>';
      const kinds=Array.isArray(record.object_types)?record.object_types:[];
      return (kinds.length?'<ul class="task-type-chips">'+kinds.map(kind=>'<li>'+esc(catalogue.relation_types?.[kind]||kind)+'</li>').join('')+'</ul>':'<p class="task-muted">Tous les types d’objets.</p>')+'<p class="task-hint">Cette règle s’applique aussi aux champs « Objet lié ».</p>';
    }
    if(key==='title'){
      if(!record.title_rule?.enabled)return '<p class="task-muted">Désactivé : la personne qui crée la tâche saisit le titre.</p>';
      return facts([['Structure','<code class="task-type-template">'+esc(record.title_rule.template||'')+'</code>'],['Aperçu',esc(sample(record)||'—')]])+'<p class="task-hint">Le titre proposé reste modifiable à la création.</p>';
    }
    if(key==='automation'){
      const rule=record.automation||{kind:'standard'};
      if(rule.kind!=='capacity_increase')return '<p class="task-muted">'+esc(automation(record))+'.</p>';
      const repeater=fields(record).find(row=>row.id===rule.repeater),children=repeater?.fields||[],label=id=>esc(children.find(row=>row.id===id)?.label||id||'—');
      return facts([['À la validation',esc(automation(record))],['Groupe des éditions',esc(repeater?.label||rule.repeater||'—')],['Champ édition',label(rule.edition)],['Champ capacité totale',label(rule.capacity)]])
        +'<p class="task-hint">L’organisateur consigne les confirmations puis valide chaque édition. La capacité est appliquée et les commerciaux sont informés.</p>';
    }
    return '<p class="task-hint">Le formulaire tel qu’il apparaît à la création, sans enregistrement.</p><button type="button" class="button" data-type-preview aria-expanded="false">'+icon('eye')+' Afficher l’aperçu</button><div class="task-type-preview" data-type-preview-area hidden></div>';
  }

  function mount(host,initial,options={}){
    let record=initial,preview=null,busy=false;const events=new AbortController(),q=selector=>host.querySelector(selector);
    const notify=message=>options.notify?.(message);
    function closePreview(){preview?.destroy?.();preview=null;}
    function paint(){
      closePreview();
      const glyphNode=q('[data-type-glyph]');glyphNode.innerHTML=glyph(record);glyphNode.style.setProperty('--task-type-color',safeColor(record.color));
      q('#record-name').textContent=record.name;q('[data-type-id]').textContent=record.id;
      q('[data-type-summary]').innerHTML=state(record)+'<span>Version '+esc(record.version)+'</span><span>'+esc(count(record))+'</span>';
      for(const key of Object.keys(titles)){const node=q('[data-task-type-block="'+key+'"] [data-type-body]');if(node)node.innerHTML=body(key,record);}
      window.PrototypeControls?.enhance(host);
    }
    function togglePreview(button){
      const area=q('[data-type-preview-area]');if(preview){closePreview();area.replaceChildren();area.hidden=true;button.setAttribute('aria-expanded','false');button.innerHTML=icon('eye')+' Afficher l’aperçu';return;}
      area.hidden=false;
      try{
        // As the classic builder: repeated groups start with one empty row; lookups return nothing.
        preview=window.TriplanTaskFields.mount(area,{definition:record,values:Object.fromEntries(fields(record).filter(row=>row.kind==='repeater').map(row=>[row.id,[{}]])),relations:[],readonly:true,relationTypes:record.catalogue.relation_types,lookup:async()=>({items:[],more:false})});
        button.setAttribute('aria-expanded','true');button.innerHTML=icon('eye-slash')+' Masquer l’aperçu';window.PrototypeControls?.enhance(area);
      }catch(error){area.hidden=true;notify(error.message||'Aperçu indisponible.');}
    }
    async function refresh(button){
      if(busy)return;busy=true;button.disabled=true;
      try{record=await (options.data||window.TriplanNextTaskTypes).get(record.id);paint();options.onReconciled?.(record);notify('Fiche actualisée.');}
      catch(error){notify(error.message);}
      finally{busy=false;button.disabled=false;}
    }
    host.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||!host.contains(button))return;
      if(button.hasAttribute('data-type-copy'))void window.PrototypeCopy?.write(button,record.id).then(()=>notify('Copié')).catch(()=>notify('Copie impossible. Réessayez.'));
      if(button.hasAttribute('data-type-refresh'))void refresh(button);
      if(button.hasAttribute('data-type-preview'))togglePreview(button);
    },{signal:events.signal});
    paint();
    // Read-only in part 1: no draft; a newer version read by the list repaints the record.
    return {sync(next){if(next&&next.version!==record.version){record=next;paint();}},hasDraft:()=>false,busy:()=>busy,destroy(){events.abort();closePreview();}};
  }

  window.TriplanNextTaskTypes={context,get,record,objects,automation,count,glyph,state};
  window.PrototypeTaskTypes={render,mount,titles};
})();
