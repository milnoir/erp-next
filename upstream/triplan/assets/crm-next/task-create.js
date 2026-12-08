/* « Créer une tâche » (#655): the classic composer (assets/js/admin/assignments/create.js) in the CRM Next creation
   dialog. TaskService::create() keeps every rule, notification and receipt: the request goes to the unchanged
   triplan_assignments `create` operation with the dialog's request key, so an unconfirmed answer is retried without a duplicate. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  if(!window.CrmCreate?.register||!window.TriplanNextTasks)return;
  const data=window.TriplanNextTasks;
  const PRIORITY_ICONS={low:'fa-arrow-down',normal:'fa-minus',high:'fa-arrow-up',urgent:'fa-angles-up'};
  const STATE_ICONS={new:'fa-circle-dot',in_progress:'fa-spinner',blocked:'fa-ban',needs_review:'fa-eye',canceled:'fa-circle-xmark',completed:'fa-circle-check'};
  const REASONED=['blocked','canceled','completed'];
  const surfaces=new WeakMap();
  // Every type has a definition (TaskTypes::all()), built-in ones included: the classic composer always sends its form.
  const definition=state=>state.metadata.type_definitions?.[state.values.type];
  const draftFor=values=>{values.type_drafts??={};return values.type_drafts[values.type]??={values:{},relations:[]};};
  // TaskPolicy::initialStatuses(): a capacity request cannot start completed or submitted for review.
  const statuses=state=>state.metadata.initial_statuses?.[state.values.type]||state.metadata.statuses||{};
  const members=state=>Array.isArray(state.metadata.members)?state.metadata.members:[];
  const initials=name=>String(name||'').trim().split(/\s+/).map(part=>part.match(/\p{L}/u)?.[0]).filter(Boolean).slice(0,2).join('').toUpperCase();
  const options=(values,icons={})=>Object.entries(values||{}).map(([value,label])=>({value,label,icon:icons[value]}));
  const people=state=>members(state).map(member=>({value:String(member.id),label:member.name,description:(member.roles||[]).join(' · '),initials:initials(member.name)}));
  const owner=state=>{const person=members(state).find(member=>Number(member.id)===Number(state.values.assignee_ids[0]));return person?t('Responsable : {name}',{name:person.name}):t('La première personne choisie est responsable.');};
  const content=state=>{const surface=surfaces.get(state);return surface?(window.TriplanRichEditor?.getContent(surface)??surface.innerHTML):state.values.instructions;};
  const defaults=()=>({type:'general',title:'',instructions:'',priority:'normal',status:'new',status_reason:'',assignee_ids:[],deadline:'',reviewer_id:0});

  function choice(ctx,host,label,name,{required=false,wide=false,...settings}){
    const wrap=ctx.node('div','field task-create-field'+(wide?' create-wide':'')),mount=ctx.node('div','task-create-choice choice-control');
    wrap.dataset.taskCreateChoice=name;wrap.append(ctx.node('span','',label+(required?' *':'')),mount);host.append(wrap);
    const control=window.TriplanReservationDropdown?.create(mount,{floating:true,label,searchable:false,...settings});ctx.disposable(()=>control?.destroy());return wrap;
  }
  // A type or state change redraws the form; focus returns to the control that changed.
  function redraw(ctx,name){ctx.render();ctx.body.querySelector('[data-task-create-choice="'+name+'"] .dropdown-toggle')?.focus({preventScroll:true});}
  // TriplanTaskTitles: the type's title rule fills the title until it is edited by hand.
  function suggest(state,input,helper){
    const values=state.values,type=definition(state),rule=!!type?.title_rule?.enabled;
    if(values.title_manual===undefined)values.title_manual=!!values.title;
    if(!values.title_manual)values.title=rule&&window.TriplanTaskTitles?window.TriplanTaskTitles.render(type,draftFor(values).values,draftFor(values).relations,state.metadata.relation_types||{}):'';
    if(input&&!values.title_manual)input.value=values.title;
    if(helper){helper.querySelector('span').textContent=values.title_manual?t('Titre personnalisé'):t('Titre automatique · modifiable');helper.querySelector('button').hidden=!values.title_manual;}
  }
  function title(ctx,host){
    const {state}=ctx,values=state.values,input=ctx.field(host,t('Titre'),'title',{required:true,maxlength:180,wide:true,autocomplete:'off',placeholder:t('Résumé')});
    let helper=null;
    if(definition(state)?.title_rule?.enabled){
      helper=ctx.node('div','task-create-title-helper create-wide');helper.append(ctx.node('span'),ctx.button(t('Rétablir le titre automatique'),'text-button',()=>{values.title_manual=false;state.dirty=true;suggest(state,input,helper);input.focus();}));host.append(helper);
    }
    input.addEventListener('input',()=>{values.title_manual=true;suggest(state,input,helper);});
    suggest(state,input,helper);return {input,helper};
  }
  // The description opens on demand, as in the classic composer, with the record's rich editor. Images need a saved task
  // (the editor refuses them before creation), so the composer offers text and links only.
  function description(ctx,host){
    const {state}=ctx,values=state.values,wrap=ctx.node('div','field create-wide task-create-description');wrap.dataset.richScope='task';host.append(wrap);
    if(!state.describing){
      const open=ctx.button('','button task-create-describe',()=>{state.describing=true;ctx.render();ctx.body.querySelector('.task-create-description [data-wys-editor]')?.focus();});
      const glyph=ctx.node('i','fa-solid fa-align-left');glyph.setAttribute('aria-hidden','true');open.append(glyph,document.createTextNode(values.instructions?t('Modifier la description'):t('Ajouter une description')));wrap.append(open);return;
    }
    const field=ctx.node('div'),input=ctx.node('textarea'),surface=ctx.node('div');
    field.dataset.wysField='';field.dataset.richMentions='false';field.dataset.richImages='false';input.hidden=true;input.dataset.wysInput='';input.name='instructions';input.value=values.instructions;
    surface.dataset.wysEditor='';surface.contentEditable='true';surface.tabIndex=0;surface.setAttribute('role','textbox');surface.setAttribute('aria-multiline','true');surface.setAttribute('aria-label',t('Description'));surface.innerHTML=values.instructions;
    field.append(input,surface);wrap.append(ctx.node('span','',t('Description')),field);surfaces.set(state,surface);
    surface.addEventListener('input',()=>{state.dirty=true;});window.TriplanRichEditor?.init(wrap);
    ctx.disposable(()=>{values.instructions=content(state);surfaces.delete(state);});
  }
  function render(ctx){
    const {state,body,node}=ctx,values=state.values,config=state.metadata,types=Array.isArray(config.create_types)?config.create_types:[];
    if(!types.length){body.append(node('p','next-create-lookup-state',t('Aucun type de tâche actif n’est disponible.')));return;}
    if(!types.includes(values.type))values.type=types[0];
    if(!Object.hasOwn(statuses(state),values.status))values.status='new';
    const type=definition(state),grid=node('div','field-grid task-create-grid');body.append(grid);
    const named=title(ctx,grid);
    choice(ctx,grid,t('Type'),'type',{value:values.type,searchable:types.length>5,items:types.map(value=>({value,label:config.types?.[value]||value,icon:config.type_definitions?.[value]?.icon,color:config.type_definitions?.[value]?.color})),
      onSelect:row=>{if(row.value===values.type)return;values.type=row.value;state.dirty=true;redraw(ctx,'type');}});
    choice(ctx,grid,t('Priorité'),'priority',{value:values.priority,items:options(config.priorities,PRIORITY_ICONS),onSelect:row=>{values.priority=row.value;state.dirty=true;}});
    ctx.field(grid,t('Échéance'),'deadline',{type:'date'});
    choice(ctx,grid,t('État'),'status',{value:values.status,items:options(statuses(state),STATE_ICONS).map(row=>({...row,tone:row.value})),
      onSelect:row=>{if(row.value===values.status)return;values.status=row.value;state.dirty=true;redraw(ctx,'status');}});
    const team=people(state),hint=node('small','task-create-hint',owner(state));
    choice(ctx,grid,t('Assignés'),'assignees',{required:true,wide:true,multiple:true,values:values.assignee_ids.map(String),placeholder:t('Choisir des personnes'),searchable:team.length>5,items:team,selectionLabel:chosen=>chosen.map(row=>row.label).join(', '),
      onChange:rows=>{values.assignee_ids=rows.map(row=>Number(row.value??row.id)).filter(id=>id>0);state.dirty=true;hint.textContent=owner(state);}}).append(hint);
    if(REASONED.includes(values.status)){
      const wrap=node('label','field create-wide'),area=node('textarea');area.name='status_reason';area.required=true;area.maxLength=5000;area.rows=3;area.value=values.status_reason;
      wrap.append(node('span','',(values.status==='completed'?t('Résultat obtenu'):t('Raison'))+' *'),area);grid.append(wrap);area.addEventListener('input',()=>{values.status_reason=area.value;state.dirty=true;});
    }
    if(values.status==='needs_review')choice(ctx,grid,t('Relecteur'),'reviewer',{required:true,wide:true,value:values.reviewer_id?String(values.reviewer_id):'',placeholder:t('Choisir un relecteur'),searchable:team.length>5,items:team,
      onSelect:row=>{values.reviewer_id=Number(row.value);state.dirty=true;}});
    description(ctx,grid);
    const section=node('section','task-create-specs');section.append(node('h3','',t('Spécifications')));body.append(section);
    if(!type||!window.TriplanTaskFields){section.append(node('p','next-create-lookup-state',t('Formulaire indisponible. Rechargez la page.')));return;}
    const host=node('div','task-spec-editor'),draft=draftFor(values);section.append(host);
    const control=window.TriplanTaskFields.mount(host,{definition:type,values:draft.values,relations:draft.relations,relationTypes:config.relation_types||{},dialog:ctx.dialog,
      lookup:(kind,search,page,signal)=>data.lookup(kind,search,page,signal),onChange:()=>{state.dirty=true;suggest(state,named.input,named.helper);}});
    ctx.disposable(()=>control?.destroy?.());
  }
  // The classic composer's checks, then its payload; the service checks everything again.
  function payload(state){
    const values=state.values,config=state.metadata,type=definition(state),draft=draftFor(values),relationTypes=config.relation_types||{};
    values.instructions=content(state);
    const surface=surfaces.get(state);if(surface&&window.TriplanRichEditor?.isUploading?.(surface))throw Error(t('Attendez la fin de l’envoi de l’image.'));
    if(!(config.create_types||[]).includes(values.type))throw Error(t('Aucun type de tâche actif n’est disponible.'));
    if(!type||!window.TriplanTaskFields)throw Error(t('Ce type de tâche est indisponible. Fermez puis rouvrez la création.'));
    if(!values.title.trim())throw Error(t('Donnez un titre à la tâche.'));
    if(!values.assignee_ids.length)throw Error(t('Choisissez au moins un assigné.'));
    if(values.assignee_ids.length>30)throw Error(t('Choisissez au maximum 30 assignés.'));
    if(REASONED.includes(values.status)&&!values.status_reason.trim())throw Error(t('Précisez la raison ou le résultat.'));
    if(values.status==='needs_review'&&!values.reviewer_id)throw Error(t('Choisissez un relecteur.'));
    if(type.automation?.kind==='capacity_increase'&&!members(state).some(member=>member.can_validate_capacity&&values.assignee_ids.includes(Number(member.id))))throw Error(t('Assignez au moins un organisateur ou administrateur ayant accès aux éditions.'));
    const invalid=window.TriplanTaskFields.validate(type.fields||[],draft.values,type,relationTypes);if(invalid)throw Error(invalid);
    return {type:values.type,title:values.title,title_mode:type.title_rule?.enabled&&!values.title_manual?'automatic':'manual',instructions:values.instructions,
      status:values.status,status_reason:REASONED.includes(values.status)?values.status_reason:'',priority:values.priority,owner_id:values.assignee_ids[0],
      assignee_ids:[...values.assignee_ids],watcher_ids:[],reviewer_id:values.status==='needs_review'?Number(values.reviewer_id):0,
      // The end of the chosen local day, as an explicit UTC instant (TaskPolicy::deadline).
      deadline:values.deadline?new Date(values.deadline+'T23:59:59').toISOString().replace(/\.\d{3}Z$/,'Z'):'',relations:[],items:[],
      type_version:type.version,custom_values:window.TriplanTaskFields.clean(type.fields||[],draft.values,type,relationTypes),extra_relations:draft.relations.filter(row=>row.key)};
  }
  // A refusal under 500 changed nothing; any other answer may have created the task: the dialog keeps the key for its retry.
  async function create(input,key){
    try{const {data:result}=await data.call('create',input,{request_key:key},{write:true});const task=data.task(result.task);return {id:task.id,task,message:t('Tâche créée.')};}
    catch(error){if(error.name==='AbortError')throw error;throw Object.assign(error,{uncertain:error.confirmed!==true});}
  }
  window.CrmCreate.register('task',{title:t('Créer une tâche'),defaults,load:signal=>data.config({fresh:true,signal}),render,payload,create});
})();
