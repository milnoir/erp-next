/* Task type editor (#656, part 2): the classic builder (assets/js/admin/assignments/types.js) as CRM Next section
   forms. Each section edits its part of the definition; task-types.js saves the whole type through the unchanged
   `type_save` (TaskTypes::save), which checks every rule again. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const clone=value=>JSON.parse(JSON.stringify(value??null));
  // Stable internal identifiers, as the classic builder: lowercase prefix and 12 hexadecimal characters.
  const key=prefix=>prefix+crypto.randomUUID().replaceAll('-','').slice(0,12);
  const option=(value,label,selected)=>'<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
  const field=(label,control,wide=false)=>'<label class="field'+(wide?' task-edit-wide':'')+'"><span>'+esc(label)+'</span>'+control+'</label>';
  const check=(label,attributes,checked,wide=true)=>'<label class="task-check'+(wide?' task-edit-wide':'')+'"><input type="checkbox" '+attributes+(checked?' checked':'')+'> '+esc(label)+'</label>';
  const hint=text=>'<p class="task-hint task-edit-wide">'+esc(text)+'</p>';
  const safeColor=value=>/^#[0-9a-f]{6}$/i.test(value||'')?String(value).toLowerCase():'#2563eb';
  const FIELDS=30,CHOICES=100,AUTOMATIONS=[['standard',t('Aucune automatisation')],['capacity_increase',t('Augmenter la capacité des éditions')]];
  const CAPACITY=t('Associez un groupe répétable, son édition et sa capacité, ou choisissez « Aucune automatisation ».');
  // What each section saves; a newer version that changed it puts an open section in conflict.
  const PARTS={identity:type=>[type.title,type.icon,type.color,type.active],fields:type=>[type.fields||[]],objects:type=>[type.allow_objects,type.object_types||[]],
    title:type=>[type.title_rule||{enabled:false,template:''}],automation:type=>[type.automation||{kind:'standard'}]};
  const part=(section,type)=>JSON.stringify(PARTS[section](type));
  const editable=Object.keys(PARTS);

  /* ---------- Section forms ---------- */
  function identity(record,{create=false}={}){
    const icons=Object.entries(record.catalogue?.type_icons||{}),color=safeColor(record.color);
    return field(t('Titre du type'),'<input name="title" required maxlength="100" autocomplete="off" value="'+esc(record.title||'')+'">',true)
      +field(t('Icône'),'<select name="icon" aria-label="'+t('Icône')+'">'+icons.map(([value,label])=>option(value,label,value===record.icon)).join('')+'</select>')
      +'<label class="field"><span>'+t('Couleur')+'</span><span class="task-type-color"><input type="color" name="color" value="'+esc(color)+'" aria-label="'+t('Couleur')+'"><output data-type-color-value>'+esc(color)+'</output></span></label>'
      +(create?'':field(t('Statut'),'<select name="active" aria-label="'+t('Statut')+'"><option value="1"'+(record.active?' selected':'')+'>'+t('Actif')+'</option><option value="0"'+(record.active?'':' selected')+'>'+t('Archivé')+'</option></select>')
        +hint(t('Un type archivé n’est plus proposé à la création. Les tâches existantes conservent leurs champs et leur workflow.')));
  }
  function objects(record){
    const kinds=new Set(record.object_types||[]),none=!record.allow_objects;
    return check(t('N’accepte aucun objet lié'),'name="no_objects"',none)
      +'<fieldset class="task-type-kinds task-edit-wide" data-type-kinds'+(none?' hidden':'')+'><legend>'+t('Types d’objets acceptés')+'</legend>'
      +Object.entries(record.catalogue?.relation_types||{}).map(([value,label])=>check(label,'name="object_types" value="'+esc(value)+'"',kinds.has(value),false)).join('')+'</fieldset>'
      +'<p class="task-hint task-edit-wide" data-type-kinds-hint'+(none?' hidden':'')+'>'+t('Aucune sélection : tous les types sont autorisés. Cette règle s’applique aussi aux champs « Objet lié ».')+'</p>';
  }
  function titleRule(record){
    const rule=record.title_rule||{enabled:false,template:''},variables=window.CrmNextTaskTitles?.variables(record,record.catalogue?.relation_types||{})||[];
    return check(t('Proposer un titre à la création'),'name="enabled"',rule.enabled===true)
      +'<div class="task-type-title-editor task-edit-wide" data-type-title-editor'+(rule.enabled?'':' hidden')+'>'
      +field(t('Structure du titre'),'<textarea name="template" rows="3" maxlength="500" placeholder="'+t('Ex. Préparer {{objects}}')+'"'+(rule.enabled?' required':'')+'>'+esc(rule.template||'')+'</textarea>',true)
      +field(t('Insérer une variable'),'<select data-type-variable aria-label="'+t('Insérer une variable')+'"><option value="">'+t('Choisir une variable')+'</option>'+variables.map(row=>option(row.value,row.label,false)).join('')+'</select>')
      +'<p class="task-type-sample"><span>'+t('Aperçu')+'</span><output data-type-title-sample></output></p></div>'
      +hint(t('Les variables viennent des champs et objets enregistrés. La personne qui crée la tâche peut toujours modifier le titre.'));
  }
  function automation(record,state){
    const rule=state.automation,repeaters=(state.fields||record.fields||[]).filter(row=>row.kind==='repeater');
    // Only the automations the application runs (TaskTypes::workflows()), and the one already saved.
    const offered=AUTOMATIONS.filter(([value])=>value==='standard'||value===record.automation?.kind||(record.catalogue?.workflows||[]).includes(value));
    let html=field(t('À la validation'),'<select data-type-a="kind" aria-label="'+t('À la validation')+'">'+offered.map(([value,label])=>option(value,label,value===rule.kind)).join('')+'</select>',true);
    if(rule.kind!=='capacity_increase')return html;
    html+=hint(t('L’organisateur consigne les confirmations puis valide chaque édition. La capacité est appliquée et les commerciaux sont informés.'));
    if(!repeaters.length)return html+hint(t('Ajoutez d’abord, dans « Champs spécifiques », un groupe répétable avec un champ édition et un champ nombre.'));
    const children=repeaters.find(row=>row.id===rule.repeater)?.fields||[],select=(name,label,rows)=>field(label,'<select data-type-a="'+name+'" aria-label="'+esc(label)+'">'+option('',t('Choisir…'),!rule[name])+rows.map(row=>option(row.id,row.label||t('Champ sans nom'),row.id===rule[name])).join('')+'</select>');
    return html+select('repeater',t('Groupe des éditions'),repeaters)
      +select('edition',t('Champ édition'),children.filter(row=>row.kind==='object'&&row.object_type==='edition'&&!row.multiple))
      +select('capacity',t('Champ capacité totale'),children.filter(row=>row.kind==='number'));
  }

  /* ---------- Specific fields: the classic builder's cards ---------- */
  function locate(state,path){
    const parts=String(path).split('.').map(Number);let rows=state.fields;
    for(const index of parts.slice(0,-1))rows=rows[index].fields||=[];
    const index=parts.at(-1);return {rows,index,row:rows[index]};
  }
  const group=(state,parent)=>parent===''?state.fields:(locate(state,parent).row.fields||=[]);
  function card(row,index,rows,parent,depth,state,record){
    const path=parent===''?String(index):parent+'.'+index,catalogue=record.catalogue||{},kind=row.kind,name=row.label||t('Nouveau champ');
    const kinds=Object.entries(catalogue.field_kinds||{}).filter(([value])=>!depth||value!=='repeater');
    let body='<div class="task-type-row-tools task-edit-wide"><button type="button" class="icon-button" data-type-act="up" aria-label="'+t('Monter « {name} »',{name:esc(name)})+'" title="'+t('Monter')+'"'+(index?'':' disabled')+'>'+icon('arrow-up')+'</button>'
      +'<button type="button" class="icon-button" data-type-act="down" aria-label="'+t('Descendre « {name} »',{name:esc(name)})+'" title="'+t('Descendre')+'"'+(index<rows.length-1?'':' disabled')+'>'+icon('arrow-down')+'</button>'
      +'<button type="button" class="icon-button" data-type-act="remove" aria-label="'+t('Supprimer « {name} »',{name:esc(name)})+'" title="'+t('Supprimer le champ')+'">'+icon('trash-can')+'</button></div>'
      +field(t('Nom du champ'),'<input data-type-f="label" required maxlength="120" autocomplete="off" value="'+esc(row.label||'')+'">')
      +field(t('Format'),'<select data-type-f="kind" aria-label="'+t('Format du champ')+'">'+kinds.map(([value,label])=>option(value,label,value===kind)).join('')+'</select>')
      +field(t('Aide à la saisie (facultatif)'),'<input data-type-f="help" maxlength="500" autocomplete="off" value="'+esc(row.help||'')+'">',true)
      +check(t('Champ obligatoire'),'data-type-f="required"',row.required===true);
    if(['select','multiselect'].includes(kind)){
      const choices=row.options||[];
      body+='<fieldset class="task-type-choices task-edit-wide"><legend>'+t('Choix proposés')+'</legend>'+choices.map((choice,i)=>'<div class="task-type-choice"><input data-type-option="'+i+'" required maxlength="120" autocomplete="off" aria-label="'+t('Choix {number}',{number:i+1})+'" value="'+esc(choice.label||'')+'">'
        +(choices.length>1?'<button type="button" class="icon-button" data-type-act="remove-option" data-type-index="'+i+'" aria-label="'+t('Retirer le choix {number}',{number:i+1})+'" title="'+t('Retirer')+'">'+icon('xmark')+'</button>':'')+'</div>').join('')
        +'<button type="button" class="button compact" data-type-act="add-option"'+(choices.length>=CHOICES?' disabled':'')+'>'+icon('plus')+' '+t('Ajouter un choix')+'</button></fieldset>';
    }
    if(kind==='number')body+=field(t('Minimum (facultatif)'),'<input type="number" step="any" data-type-f="min" value="'+esc(row.min??'')+'">')+field(t('Maximum (facultatif)'),'<input type="number" step="any" data-type-f="max" value="'+esc(row.max??'')+'">')
      +check(t('Nombres entiers uniquement'),'data-type-f="integer"',row.integer===true);
    if(kind==='object')body+=field(t('Objet à sélectionner'),'<select data-type-f="object_type" aria-label="'+t('Objet à sélectionner')+'">'+Object.entries(catalogue.relation_types||{}).map(([value,label])=>option(value,label,value===row.object_type)).join('')+'</select>')
      +check(t('Autoriser plusieurs objets dans ce champ'),'data-type-f="multiple"',row.multiple===true)
      +(row.object_type==='edition'?check(t('Proposer les éditions à venir, groupées par semaine'),'data-type-f="upcoming"',row.upcoming===true):'');
    if(kind==='repeater'&&!depth)body+='<div class="task-type-subfields task-edit-wide"><p class="task-type-subtitle">'+t('Sous-champs')+'</p>'+list(row.fields||[],path,1,state,record)+'</div>';
    // As TaskFields::schema(): a condition reads a single-choice field placed before, at the same level.
    const sources=rows.slice(0,index).filter(source=>source.kind==='select'),when=row.visible_when?.field||'',known=sources.find(source=>source.id===when);
    body+=field(t('Afficher ce champ'),'<select data-type-f="when" aria-label="'+t('Condition d’affichage')+'">'+option('',t('Toujours'),!when)+sources.map(source=>option(source.id,t('Selon : {field}',{field:source.label||t('Champ sans nom')}),source.id===when)).join('')+(when&&!known?option(when,t('Selon : champ indisponible'),true):'')+'</select>');
    if(when){
      const values=known?.options||[],current=row.visible_when.value??'';
      body+=field(t('Lorsque la valeur est'),'<select data-type-f="when-value" aria-label="'+t('Valeur de la condition')+'">'+values.map(choice=>option(choice.value,choice.label||t('Choix sans nom'),choice.value===current)).join('')+(values.some(choice=>choice.value===current)?'':option(current,t('Choix indisponible'),true))+'</select>');
    }
    return '<li class="task-type-edit-field" data-type-path="'+esc(path)+'"><details data-type-field="'+esc(row.id)+'"'+(state.open.has(row.id)?' open':'')+'><summary><span class="task-type-position">'+(index+1)+'</span><strong data-type-name>'+esc(name)+'</strong><span class="task-type-format">'+esc(catalogue.field_kinds?.[kind]||kind)+'</span>'
      +(row.required?'<span class="status-cell pending" data-type-required>'+t('Obligatoire')+'</span>':'')+'</summary><div class="task-edit-form task-type-edit-body">'+body+'</div></details></li>';
  }
  function list(rows,parent,depth,state,record){
    return (rows.length?'<ol class="task-type-edit-fields'+(depth?' is-nested':'')+'">'+rows.map((row,index)=>card(row,index,rows,parent,depth,state,record)).join('')+'</ol>':'<p class="task-muted">'+(depth?t('Aucun sous-champ.'):t('Aucun champ spécifique. La création ne demande que les informations communes.'))+'</p>')
      +'<button type="button" class="button compact" data-type-act="add-field" data-type-parent="'+esc(parent)+'"'+(rows.length>=FIELDS?' disabled':'')+'>'+icon('plus')+' '+(depth?t('Ajouter un sous-champ'):t('Ajouter un champ'))+'</button>';
  }
  const builder=(state,record)=>list(state.fields,'',0,state,record);

  /* ---------- Public API ---------- */
  function start(section,record){
    if(section==='fields')return {fields:clone(record.fields||[]),open:new Set()};
    if(section==='automation')return {automation:clone(record.automation||{kind:'standard'})};
    return {};
  }
  function form(section,record,state={},options={}){
    if(section==='identity')return identity(record,options);
    if(section==='objects')return objects(record);
    if(section==='title')return titleRule(record);
    if(section==='automation')return '<div class="task-edit-form task-edit-wide task-type-automation" data-type-automation>'+automation(record,state)+'</div>';
    return '<div class="task-type-builder task-edit-wide" data-type-builder>'+builder(state,record)+'</div>'+hint(t('Les tâches existantes conservent leurs champs et leur workflow.'));
  }
  // Conditions are checked before sending, as the server would refuse them.
  function conditions(rows){
    rows.forEach((row,index)=>{
      const when=row.visible_when;
      if(when?.field){const source=rows.slice(0,index).find(candidate=>candidate.id===when.field&&candidate.kind==='select');
        if(!source||!(source.options||[]).some(choice=>choice.value===when.value))throw Error(t('« {field} » : la condition doit utiliser un choix unique situé avant ce champ.',{field:row.label||t('Nouveau champ')}));}
      if(row.kind==='repeater')conditions(row.fields||[]);
    });
  }
  // The section's part of the definition; task-types.js adds it to the saved type.
  function capture(section,form,state={}){
    const value=name=>form.elements.namedItem(name)?.value??'';
    if(section==='identity'){
      const result={title:value('title').trim(),icon:value('icon'),color:safeColor(value('color'))};
      if(form.elements.namedItem('active'))result.active=value('active')==='1';
      return result;
    }
    if(section==='objects')return {allow_objects:!form.elements.namedItem('no_objects').checked,object_types:[...form.querySelectorAll('input[name="object_types"]:checked')].map(input=>input.value)};
    if(section==='title')return {title_rule:{enabled:form.elements.namedItem('enabled').checked,template:value('template')}};
    if(section==='automation'){
      const rule=state.automation;if(rule.kind!=='capacity_increase')return {automation:{kind:'standard'}};
      if(!rule.repeater||!rule.edition||!rule.capacity)throw Error(CAPACITY);
      return {automation:{kind:'capacity_increase',repeater:rule.repeater,edition:rule.edition,capacity:rule.capacity}};
    }
    conditions(state.fields);return {fields:clone(state.fields)};
  }
  // Wires a section form; `changed` reports every edit (draft state, preview).
  function bind(section,form,state,record,{changed=()=>{}}={}){
    const enhance=node=>window.CrmNextControls?.enhance(node),release=node=>window.CrmNextControls?.release(node);
    const target=node=>{if(node?.tagName!=='SELECT')return node;const toggle=node.nextElementSibling?.querySelector?.('.dropdown-toggle');return toggle&&toggle.getClientRects().length?toggle:node;};
    if(section==='identity'){
      form.addEventListener('input',event=>{if(event.target.name==='color')form.querySelector('[data-type-color-value]').textContent=safeColor(event.target.value);changed();});
      form.addEventListener('change',()=>changed());
      return;
    }
    if(section==='objects'){
      form.addEventListener('change',event=>{if(event.target.name==='no_objects')form.querySelectorAll('[data-type-kinds],[data-type-kinds-hint]').forEach(node=>{node.hidden=event.target.checked;});changed();});
      return;
    }
    if(section==='title'){
      const template=form.elements.namedItem('template'),sample=form.querySelector('[data-type-title-sample]');
      const known=new Map((window.CrmNextTaskTitles?.variables(record,record.catalogue?.relation_types||{})||[]).map(row=>[row.value,row.label]));
      // The classic builder's sample: {{type}} reads the type's title, other variables their label.
      const paint=()=>{sample.textContent=template.value.replace(/\{\{\s*([^{}]+?)\s*\}\}/gu,(_,token)=>token.trim()==='type'?record.name:'['+(known.get(token.trim())||t('Variable indisponible'))+']')||t('Votre titre apparaîtra ici.');};
      form.addEventListener('input',event=>{if(event.target===template)paint();changed();});
      form.addEventListener('change',event=>{
        if(event.target.name==='enabled'){form.querySelector('[data-type-title-editor]').hidden=!event.target.checked;template.required=event.target.checked;}
        if(event.target.hasAttribute('data-type-variable')&&event.target.value){
          const start=template.selectionStart??template.value.length,end=template.selectionEnd??start;
          template.setRangeText('{{'+event.target.value+'}}',start,end,'end');event.target.value='';enhance(form);paint();template.focus();
        }
        changed();
      });
      paint();return;
    }
    if(section==='automation'){
      const host=form.querySelector('[data-type-automation]');
      form.addEventListener('change',event=>{
        const name=event.target.dataset?.typeA;if(!name)return;const rule=state.automation;
        if(name==='kind'){state.automation={kind:event.target.value};}
        else if(name==='repeater'){rule.repeater=event.target.value;delete rule.edition;delete rule.capacity;}
        else rule[name]=event.target.value;
        if(name==='kind'||name==='repeater'){release(host);host.innerHTML=automation(record,state);enhance(host);target(host.querySelector('[data-type-a="'+name+'"]'))?.focus({preventScroll:true});}
        changed();
      });
      return;
    }
    // Specific fields: structural changes repaint the cards and put the focus back where the action was.
    const root=form.querySelector('[data-type-builder]');
    const own=(item,selector)=>[...item.querySelectorAll(selector)].find(node=>node.closest('[data-type-path]')===item);
    const item=path=>root.querySelector('[data-type-path="'+path+'"]');
    function paint(path=null,selector=''){
      release(root);root.innerHTML=builder(state,record);enhance(root);
      const scope=path===null?root:item(path),node=scope&&selector?(path===null?scope.querySelector(selector):own(scope,selector)):null;
      if(node){let details=node.closest('details');while(details){details.open=true;details=details.parentElement?.closest('details');}target(node).focus({preventScroll:true});}
      changed();
    }
    const where=node=>{const element=node.closest('[data-type-path]');return element?{path:element.dataset.typePath,...locate(state,element.dataset.typePath)}:null;};
    const parentOf=path=>path.includes('.')?path.split('.').slice(0,-1).join('.'):'';
    const sibling=(path,index)=>(parentOf(path)?parentOf(path)+'.':'')+index;
    form.addEventListener('toggle',event=>{const details=event.target;if(details.matches?.('details[data-type-field]')){if(details.open)state.open.add(details.dataset.typeField);else state.open.delete(details.dataset.typeField);}},true);
    form.addEventListener('input',event=>{
      const node=event.target,spot=where(node);if(!spot?.row)return;const row=spot.row,name=node.dataset.typeF;
      if(name==='label'){row.label=node.value;const card=item(spot.path);const title=own(card,'[data-type-name]');if(title)title.textContent=node.value||t('Nouveau champ');}
      else if(name==='help')row.help=node.value;
      else if(name==='min'||name==='max'){if(node.value==='')delete row[name];else row[name]=Number(node.value);}
      else if(node.hasAttribute('data-type-option')){const choice=row.options?.[Number(node.dataset.typeOption)];if(choice)choice.label=node.value;}
      else return;
      changed();
    });
    form.addEventListener('change',event=>{
      const node=event.target,spot=where(node);if(!spot?.row)return;const row=spot.row,name=node.dataset.typeF;
      if(['required','integer','multiple','upcoming'].includes(name)){
        row[name]=node.checked;
        if(name==='required'){const summary=own(item(spot.path),'summary'),badge=own(item(spot.path),'[data-type-required]');if(node.checked&&!badge)summary.insertAdjacentHTML('beforeend','<span class="status-cell pending" data-type-required>'+t('Obligatoire')+'</span>');if(!node.checked)badge?.remove();}
        changed();return;
      }
      if(name==='kind'){
        // As the classic builder: a choice list starts with one option, an object field with a lead, a group empty.
        row.kind=node.value;if(['select','multiselect'].includes(row.kind)&&!row.options?.length)row.options=[{value:key('option_'),label:'Option 1'}];
        if(row.kind==='object')row.object_type||='lead';if(row.kind==='repeater')row.fields||=[];
        state.open.add(row.id);paint(spot.path,'[data-type-f="kind"]');return;
      }
      if(name==='object_type'){row.object_type=node.value;if(row.object_type!=='edition')delete row.upcoming;paint(spot.path,'[data-type-f="object_type"]');return;}
      if(name==='when'){
        const source=spot.rows.slice(0,spot.index).find(candidate=>candidate.id===node.value);
        if(node.value)row.visible_when={field:node.value,value:source?.options?.[0]?.value||''};else delete row.visible_when;
        paint(spot.path,'[data-type-f="when"]');return;
      }
      if(name==='when-value'&&row.visible_when){row.visible_when.value=node.value;changed();}
    });
    form.addEventListener('click',event=>{
      const button=event.target.closest('button[data-type-act]');if(!button||button.disabled||!root.contains(button))return;
      const act=button.dataset.typeAct;
      if(act==='add-field'){
        const parent=button.dataset.typeParent,rows=group(state,parent);if(rows.length>=FIELDS)return;
        const row={id:key('field_'),label:'',kind:'text',required:false};rows.push(row);state.open.add(row.id);
        paint((parent?parent+'.':'')+(rows.length-1),'[data-type-f="label"]');return;
      }
      const spot=where(button);if(!spot?.row)return;const {rows,index,row,path}=spot;
      if(act==='up'||act==='down'){
        const next=index+(act==='up'?-1:1);if(next<0||next>=rows.length)return;[rows[index],rows[next]]=[rows[next],rows[index]];
        const moved=sibling(path,next),edge=act==='up'?next===0:next===rows.length-1;paint(moved,'[data-type-act="'+(edge?(act==='up'?'down':'up'):act)+'"]');return;
      }
      if(act==='remove'){rows.splice(index,1);state.open.delete(row.id);if(rows.length)paint(sibling(path,Math.min(index,rows.length-1)),'summary');else paint(parentOf(path)||null,'[data-type-act="add-field"]');return;}
      if(act==='add-option'){(row.options||=[]).push({value:key('option_'),label:''});paint(path,'[data-type-option="'+(row.options.length-1)+'"]');return;}
      if(act==='remove-option'){const at=Number(button.dataset.typeIndex);row.options.splice(at,1);paint(path,'[data-type-option="'+Math.max(0,at-1)+'"]');}
    });
  }
  // A blank catalogue entry for « Nouveau type », as the classic builder starts one.
  function blank(catalogue){
    return {id:key('custom_'),version:0,title:'',name:'',icon:'fa-list-check',color:'#2563eb',active:true,allow_objects:true,object_types:[],fields:[],title_rule:{enabled:false,template:''},automation:{kind:'standard'},catalogue};
  }

  window.CrmNextTaskTypeEditor={editable,part,start,form,capture,bind,blank};
})();
