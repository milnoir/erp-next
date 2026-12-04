/* Task record (#655): what the classic panel shows, read from TaskService::present(), its status change and its editing.
   Tasks have no record lease: the service's expected version and request receipts guard every write.
   Each section saves the whole task, as the classic form does (TaskService::fields() replaces every field).
   Capacity requests are handled one edition at a time (confirm_item, apply_item, close_item), as in the classic panel. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const tones={new:'past_trip',in_progress:'current_trip',blocked:'canceled',needs_review:'pending',completed:'confirmed',canceled:''};
  const itemLabels={pending:'À traiter',ready:'Prête à valider',applied:'Appliquée',unavailable:'Indisponible',canceled:'Annulée'};
  const itemTones={pending:'pending',ready:'current_trip',applied:'confirmed',unavailable:'canceled',canceled:''};
  const outcomes={fulfilled:'Objectif atteint',partial:'Résultat partiel',unavailable:'Augmentation indisponible'};
  // The classic lifecycle offer (assignments/workspace.js); TaskPolicy::transition() still decides.
  const transitions={new:['in_progress','blocked','canceled'],in_progress:['blocked','needs_review','completed','canceled'],blocked:['in_progress','canceled'],needs_review:['in_progress','completed','canceled'],completed:['in_progress'],canceled:['in_progress']};
  const titles={mission:'Mission',description:'Description',specs:'Spécifications de la tâche',relations:'Objets liés',capacity:'Demandes par édition',status:'Avancement',history:'Historique',comments:'Commentaires'};
  // Linked records open in this page's tabs; pages and websites open in a new tab, as in the classic panel.
  const openable={lead:'lead',contact:'contact',edition:'edition',destination:'destination',activite:'activity',prestataire:'provider'};
  const local=value=>value?new Date(value*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'Sans échéance';
  // Record labels come from get_the_title(), which encodes punctuation (&#8211;, &#038;): show them as text.
  const plain=value=>{const node=document.createElement('textarea');node.innerHTML=String(value??'');return node.value;};
  const safeUrl=value=>{try{const url=new URL(value,location.href);return value&&['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  // Same rule as the other records: server rich text stays readable, never executable.
  function rich(value){
    const root=document.createElement('template');root.innerHTML=String(value||'');
    root.content.querySelectorAll('script,style,iframe,object,embed,svg,math,form,input,button,link,meta').forEach(node=>node.remove());
    root.content.querySelectorAll('*').forEach(node=>{for(const attribute of [...node.attributes])if(!['href','src','alt','title','width','height'].includes(attribute.name))node.removeAttribute(attribute.name);
      if(node.hasAttribute('href')){const url=safeUrl(node.getAttribute('href'));if(url){node.setAttribute('href',url);node.setAttribute('rel','noopener noreferrer');node.setAttribute('target','_blank');}else node.removeAttribute('href');}
      if(node.tagName==='IMG'){const url=safeUrl(node.getAttribute('src'));if(url){node.src=url;node.loading='lazy';}else node.remove();}
    });return root.innerHTML;
  }
  const facts=rows=>'<dl class="identity-read workspace-facts task-facts">'+rows.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const badge=(status,label,tone)=>'<span class="status-cell task-status '+esc(tone??tones[status]??'')+'">'+esc(label)+'</span>';
  const capacity=record=>(record.workflow||(record.type==='capacity_increase'?'capacity_increase':'standard'))==='capacity_increase';
  const terminal=record=>['completed','canceled'].includes(record.status);
  // TaskService::save(): the owner or requester edits a task that is neither closed nor submitted for review.
  const editable=record=>record.permissions?.manage===true&&!terminal(record)&&record.status!=='needs_review';
  const editableKeys=['mission','description','specs','relations'];
  // TaskService::mutate(): an assigned organiser or an administrator handles each edition request while the task is open.
  const handles=record=>capacity(record)&&record.permissions?.validate===true&&['new','in_progress','blocked'].includes(record.status);
  const openItem=item=>!item.restricted&&!['applied','unavailable','canceled'].includes(item.status);
  // An older capacity task has no type form: its owner adds editions to the list (TaskService::fields() checks each one).
  const addsEditions=record=>capacity(record)&&!record.type_definition&&editable(record)&&record.items.length<30;
  const actDone={confirm_item:'Appels consignés',apply_item:'Capacité appliquée',close_item:'Capacité indisponible',save:'Édition ajoutée'};
  // The classic link dialog's object types; a development task keeps the page type of its context.
  const relationChoices=['lead','edition','destination','contact','activite','prestataire','product','crm_page','website','website_page'];
  const pad=number=>String(number).padStart(2,'0');
  // The service takes an explicit UTC instant (TaskPolicy::deadline); people edit their local date and time.
  const iso=seconds=>seconds?new Date(seconds*1000).toISOString().replace(/\.\d{3}Z$/,'Z'):'';
  function localParts(seconds){if(!seconds)return ['',''];const date=new Date(seconds*1000);return [date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate()),pad(date.getHours())+':'+pad(date.getMinutes())];}
  const localStamp=seconds=>localParts(seconds).join('T');
  // Object answers carry get_the_title() labels: the dropdowns show them as text. Returns a deep copy the draft can change.
  const decode=value=>Array.isArray(value)?value.map(decode):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([name,item])=>[name,name==='label'&&'key' in value?plain(item):decode(item)])):value;
  // Date answers of the type form (vendor/task-fields.js) use the shared CRM Next calendar instead of the classic CDN picker.
  // Required dates are checked by the form's own validate(), which names the missing answer.
  window.TriplanNextDatePicker ||= {mount(state,node,field){
    const label=document.createElement('label'),input=document.createElement('input');label.className='task-create-label';label.textContent=field.label+(field.required?' *':'');
    input.type='date';input.id='task-date-'+field.name;input.name=field.name;input.value=state.values[field.name]||'';label.htmlFor=input.id;
    input.addEventListener('change',()=>{state.values[field.name]=input.value;field.change?.();});node.append(label,input);
    if(!field.required){const clear=document.createElement('button');clear.type='button';clear.className='btn btn-link task-schema-clear';clear.textContent='Effacer';clear.addEventListener('click',()=>{input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));});node.append(clear);}
    window.PrototypeControls?.enhance(node);
  }};
  function available(record){
    const workflow=capacity(record),{progress={resolved:0,total:0},permissions={}}=record;
    return (transitions[record.status]||[]).filter(status=>{
      if(status==='needs_review'&&(!record.reviewer_id||workflow))return false;
      if(status==='completed'&&((workflow&&(!progress.total||progress.resolved<progress.total))||(record.reviewer_id&&record.status!=='needs_review')))return false;
      if(status==='completed'&&record.reviewer_id&&!permissions.review)return false;
      if(status==='canceled'||terminal(record))return permissions.manage;
      return permissions.manage||permissions.work||(record.status==='needs_review'&&permissions.review);
    });
  }
  // TaskPolicy::transition(): blocking, cancelling, reopening, rejecting a review and completing need a reason.
  const reasonRequired=(record,status)=>['blocked','canceled','completed'].includes(status)||terminal(record)||(record.status==='needs_review'&&status==='in_progress');
  function render(record){
    return '<div class="task-workspace"><section class="card task-identity"><div class="identity-top"><span class="task-glyph" aria-hidden="true">'+icon('list-check')+'</span><div class="identity-title"><p class="task-kicker" data-task-kicker></p><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><p class="task-summary" data-task-summary></p></div><div class="identity-actions"><span class="record-id"><span data-task-id>#'+esc(record.id)+'</span><button type="button" class="copy-id" data-task-copy aria-label="Copier le numéro de la tâche">'+icon('copy')+'</button></span><button type="button" class="icon-button" data-task-refresh aria-label="Actualiser la fiche" title="Actualiser la fiche">'+icon('rotate-right')+'</button></div></div></section>'+
      '<div class="task-details">'+Object.entries(titles).map(([key,label])=>key==='comments'?'<section class="task-comments" data-task-block="comments" data-next-comments data-comments-title="'+label+'"></section>':'<section class="card" data-task-block="'+key+'"><div class="card-heading"><h3>'+label+'</h3>'+(editableKeys.includes(key)?'<button type="button" class="icon-button" data-task-edit="'+key+'" aria-label="Modifier '+esc(label.toLowerCase())+'" title="Modifier" hidden>'+icon('pen')+'</button>':'')+'</div><div data-task-body></div></section>').join('')+'</div></div>';
  }
  function mount(host,initial,options={}){
    let record=initial,config=options.config||{},busy=false,disposed=false,pending=null,draft={status:'',reason:''},comments=null,history={rows:[],before:0,more:false,loaded:false,loading:false,error:''};
    // act: the one capacity form open (log calls, unavailable, add an edition); providerNames: names of the providers called.
    const edits=new Map(),providerNames=new Map();let act=null;
    const data=options.data||window.TriplanNextTasks,events=new AbortController(),q=selector=>host.querySelector(selector),block=key=>q('[data-task-block="'+key+'"]');
    const notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const members=()=>{const map=new Map((config.members||[]).map(person=>[Number(person.id),person.name]));for(const person of record.assignees||[])if(!map.has(person.id))map.set(person.id,person.name);return map;};
    const person=id=>id?members().get(Number(id))||'Membre #'+id:'';
    const people=ids=>(ids||[]).map(person).filter(Boolean);
    const typeLabel=()=>config.types?.[record.type]||record.type_definition?.title||record.type;
    function kicker(){const definition=config.type_definitions?.[record.type]||record.type_definition,glyph=definition?.icon&&/^fa-[a-z0-9-]+$/.test(definition.icon)?'<i class="fa-solid '+definition.icon+' task-type-icon" style="--task-type-color:'+esc(/^#[0-9a-f]{3,8}$/i.test(definition.color||'')?definition.color:'currentColor')+'" aria-hidden="true"></i>':'';return glyph+esc(typeLabel());}
    function link(relation,open=false){
      const label=esc(plain(relation.label||relation.key)),kind=openable[relation.type];
      if(kind&&(relation.url||open)&&Number(relation.key)>0)return '<button type="button" class="table-contact-link task-link" data-task-record="'+esc(kind)+'" data-task-record-id="'+Number(relation.key)+'">'+label+'<i class="fa-solid fa-folder-open task-open-marker" aria-hidden="true"></i></button>';
      const url=safeUrl(relation.url||'');return url?'<a class="task-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+label+' '+icon('arrow-up-right-from-square')+'</a>':'<span class="task-muted">'+label+'</span>';
    }
    function mission(){
      const due='<span class="task-due'+(record.overdue?' is-overdue':'')+'">'+esc(local(record.due_at))+(record.overdue?' · En retard':'')+'</span>';
      const rows=[['Type',kicker()],['Statut',badge(record.status,config.statuses?.[record.status]||record.status)],['Priorité','<span class="task-priority" data-priority="'+esc(record.priority)+'">'+(['high','urgent'].includes(record.priority)?icon('flag')+' ':'')+esc(config.priorities?.[record.priority]||record.priority)+'</span>'],['Échéance',due],
        ['Responsable',esc(person(record.owner_id)||'—')],['Assignés',esc(people(record.assignee_ids).join(', ')||'—')],['Abonnés',esc(people(record.watcher_ids).join(', ')||'—')]];
      if(!capacity(record))rows.push(['Relecteur',esc(person(record.reviewer_id)||'Sans validation')]);
      if(record.creator_id)rows.push(['Demandée par',esc(person(record.creator_id))]);
      if(Number(record.created_at))rows.push(['Créée le',esc(local(Number(record.created_at)))]);
      rows.push(['Modifiée le',esc(local(record.updated_at))]);
      return facts(rows);
    }
    // Saved answers of the type's form, as the classic read-only renderer shows them (conditions and object rules included).
    function allowedObjects(definition){return definition.allow_objects?(definition.object_types?.length?definition.object_types:Object.keys(config.relation_types||{})):[];}
    function visible(field,values,definition){return !(field.kind==='object'&&!allowedObjects(definition).includes(field.object_type))&&(!field.visible_when||values[field.visible_when.field]===field.visible_when.value);}
    function value(field,raw){
      const empty=raw===undefined||raw===null||raw===''||(Array.isArray(raw)&&!raw.length);if(empty&&field.kind!=='checkbox')return '<span class="task-muted">—</span>';
      const option=choice=>(field.options||[]).find(item=>String(item.value)===String(choice))?.label??choice;
      if(field.kind==='checkbox')return raw?'Oui':'Non';
      if(field.kind==='select')return esc(option(raw));
      if(field.kind==='multiselect')return esc((Array.isArray(raw)?raw:[raw]).map(option).join(', '));
      if(field.kind==='date'&&/^\d{4}-\d{2}-\d{2}$/.test(String(raw)))return esc(new Date(String(raw)+'T12:00:00').toLocaleDateString('fr-FR'));
      if(field.kind==='object')return (Array.isArray(raw)?raw:[raw]).map(row=>link({type:field.object_type,key:String(row?.key??''),label:row?.label||'',url:''},Boolean(row?.label)&&row.label!=='Objet inaccessible')).join(', ');
      if(field.kind==='textarea')return '<span class="task-multiline">'+esc(raw)+'</span>';
      return esc(raw);
    }
    function answers(fields,values,definition){
      return fields.filter(field=>visible(field,values||{},definition)).map(field=>{
        if(field.kind!=='repeater')return {fact:[field.label,value(field,values?.[field.id])]};
        const rows=Array.isArray(values?.[field.id])?values[field.id]:[];
        return {html:'<div class="task-spec-group"><h4>'+esc(field.label)+'</h4>'+(rows.length?rows.map((row,index)=>'<div class="task-spec-row"><p class="task-spec-row-title">'+esc(field.label)+' · '+(index+1)+'</p>'+group(answers(field.fields||[],row,definition))+'</div>').join(''):'<p class="task-muted">Aucune ligne.</p>')+'</div>'};
      });
    }
    // Consecutive answers share one list; a repeated group stands on its own.
    function group(entries){let html='',run=[];const flush=()=>{if(run.length)html+=facts(run);run=[];};for(const entry of entries){if(entry.fact)run.push(entry.fact);else{flush();html+=entry.html;}}flush();return html;}
    function specs(){
      if(record.type_definition){const definition=record.type_definition,entries=answers(definition.fields||[],record.custom_values||{},definition);
        if(!entries.length)return '<p class="task-muted">Ce type ne demande aucune information supplémentaire.</p>';
        return group(entries);}
      if(record.development)return facts([['Demande',esc((record.development.kind==='bug'?'Bug':'Changement')+' · '+(record.development.context==='crm'?'CRM':'Site web'))]]);
      return '';
    }
    function relations(){return record.relations.length?'<ul class="task-relations">'+record.relations.map(relation=>'<li><span class="task-object-type">'+esc(config.relation_types?.[relation.type]||relation.type)+'</span>'+link(relation)+'</li>').join('')+'</ul>':'<p class="task-muted">Aucun objet lié.</p>';}
    function items(){
      const intro='<p class="task-hint">Chaque édition se valide séparément. La validation applique la capacité totale confirmée et informe les commerciaux.</p><p class="task-feedback" data-task-capacity-feedback role="status"></p>';
      const add=addsEditions(record)?(act?.kind==='add'?addForm():'<button type="button" class="button soft compact task-add-edition" data-task-add-edition>'+icon('plus')+' Ajouter une édition</button>'):'';
      if(!record.items.length)return intro+'<p class="task-muted">Aucune édition demandée.</p>'+add;
      return intro+'<div class="task-items">'+record.items.map(item=>{
        const title=item.restricted?'<span class="task-muted">'+esc(plain(item.label||'Édition inaccessible'))+'</span>':link({type:'edition',key:String(item.edition_id),label:item.label||'Édition #'+item.edition_id,url:''},true);
        if(item.restricted)return '<article class="task-item"><header>'+title+badge(item.status,itemLabels[item.status]||item.status,itemTones[item.status])+'</header></article>';
        const amounts=esc(item.capacity_at_request)+' → <strong>'+esc(item.requested_capacity)+' places demandées</strong>'+(item.applied_capacity?' · '+esc(item.applied_capacity)+' appliquées':item.confirmed_capacity?' · '+esc(item.confirmed_capacity)+' confirmées':'');
        const calls=(item.confirmations||[]).map(call=>call.restricted?'<li class="task-muted">Prestataire inaccessible</li>':'<li>'+link({type:'prestataire',key:String(call.provider_id),label:providerNames.get(Number(call.provider_id))||'Prestataire #'+call.provider_id,url:''},true)+' · '+esc(call.contact)+' · '+esc(call.capacity)+' places · '+esc(local(Number(call.called_at)))+(call.note?'<span class="task-multiline">'+esc(call.note)+'</span>':'')+'</li>').join('');
        const id=Number(item.edition_id),open=act&&act.kind!=='add'&&act.edition_id===id;
        const tools=open?(act.kind==='confirm'?confirmForm(item):closeForm(item)):handles(record)&&openItem(item)?'<div class="task-item-actions"><button type="button" class="button soft compact" data-task-item-confirm="'+id+'">'+icon('phone')+' Consigner les appels</button>'
          +(item.status==='ready'?'<button type="button" class="button primary compact" data-task-item-apply="'+id+'">'+icon('check')+' Valider et appliquer</button>':'')+'<button type="button" class="button quiet compact" data-task-item-close="'+id+'">Indisponible</button></div>':'';
        return '<article class="task-item" data-task-item="'+id+'"><header>'+title+badge(item.status,itemLabels[item.status]||item.status,itemTones[item.status])+'</header><p>'+amounts+'</p>'+(item.reason?'<p class="task-multiline">'+esc(item.reason)+'</p>':'')+(calls?'<ul class="task-calls" aria-label="Appels consignés">'+calls+'</ul>':'')+tools+'</article>';
      }).join('')+'</div>'+add;
    }
    // The classic dialogs, opened in the request's own card: one capacity form at a time.
    function actFrame(kind,label,body,submit){
      return '<form class="task-edit-form task-item-form" data-task-act="'+kind+'" aria-label="'+esc(label)+'"><div class="record-edit-state is-error task-edit-wide" data-task-act-error role="alert" hidden><span></span><button type="button" class="button compact" data-task-act-reload hidden>'+icon('rotate-right')+' Actualiser</button></div>'
        +body+'<div class="task-item-form-actions task-edit-wide"><button type="button" class="button quiet compact" data-task-act-cancel>Annuler</button><button type="submit" class="button primary compact" data-task-act-submit data-label="'+esc(submit)+'">'+esc(submit)+'</button></div></form>';
    }
    const confirmForm=item=>actFrame('confirm','Consigner les appels · '+plain(item.label||'Édition #'+item.edition_id),'<p class="task-hint task-edit-wide" data-task-act-context>Lecture de l’édition…</p>'
      +field('Nouvelle capacité totale garantie','<input type="number" name="total" required min="1" max="100000" step="1" value="'+esc(item.confirmed_capacity||item.requested_capacity)+'">')
      +((item.confirmations||[]).some(call=>call.restricted)?'<p class="task-hint task-edit-wide">Les appels vers un prestataire inaccessible seront remplacés par cette liste.</p>':'')
      +'<div class="task-calls-editor task-edit-wide" data-task-calls></div><button type="button" class="button soft compact task-edit-wide task-call-add" data-task-call-add>'+icon('plus')+' Ajouter un prestataire</button>'
      +'<label class="task-check task-edit-wide"><input type="checkbox" name="attested" required> J’ai vérifié que les prestataires permettent cette capacité totale.</label>','Enregistrer les appels');
    const closeForm=item=>actFrame('close','Capacité indisponible · '+plain(item.label||'Édition #'+item.edition_id),field('Raison','<textarea name="reason" required maxlength="5000" rows="3" placeholder="Pourquoi la capacité ne peut pas être augmentée"></textarea>',true),'Marquer indisponible');
    const addForm=()=>actFrame('add','Ajouter une édition','<div class="field"><span>Édition à venir</span><div class="task-create-choice choice-control" data-task-pick-edition></div><small class="task-create-hint" data-task-act-context></small></div>'
      +field('Capacité totale demandée','<input type="number" name="requested" required min="1" max="100000" step="1">'),'Ajouter l’édition');
    function status(){
      const result=[outcomes[record.outcome],record.status_reason].filter(Boolean).join(' · '),choices=available(record),frozen=pending?.operation==='transition'?pending:null;
      if(draft.status&&!choices.includes(draft.status))draft.status='';
      const chosen=frozen?.payload.status||draft.status||choices[0]||'',required=chosen&&reasonRequired(record,chosen);
      const label=chosen==='completed'?'Résultat obtenu':required?'Raison':'Commentaire (facultatif)';
      const form=choices.length?'<form class="task-transition" data-task-transition><label class="field"><span>Passer au statut</span><select name="status" aria-label="Passer au statut">'+choices.map(value=>'<option value="'+esc(value)+'" data-tone="'+esc(tones[value]||'')+'"'+(value===chosen?' selected':'')+'>'+esc(config.statuses?.[value]||value)+'</option>').join('')+'</select></label><label class="field"><span data-task-reason-label>'+label+'</span><textarea name="reason" rows="2" maxlength="5000"'+(required?' required':'')+'>'+esc(frozen?.payload.reason??draft.reason)+'</textarea></label><div class="task-transition-actions"><p class="task-feedback" data-task-feedback role="status"></p><button type="submit" class="button primary" data-task-apply>'+(frozen?'Réessayer sans doublon':'Appliquer le statut')+'</button></div></form>':'<p class="task-muted">'+(terminal(record)?'Seul le responsable ou le demandeur peut rouvrir cette tâche.':'Aucun changement de statut disponible pour vous.')+'</p>';
      return facts([['Statut actuel',badge(record.status,config.statuses?.[record.status]||record.status)],...(result?[['Résultat ou raison','<span class="task-multiline">'+esc(result)+'</span>']]:[])])+form;
    }
    function historyView(){
      const rows=history.rows.map(event=>{const payload=event.payload||{},change=event.event_type==='transition'&&payload.from&&payload.to?' : '+(config.statuses?.[payload.from]||payload.from)+' → '+(config.statuses?.[payload.to]||payload.to):'';
        return '<li><span class="task-history-meta">'+esc(local(event.created_at))+' · '+esc(event.actor_name||'Membre #'+event.actor_id)+'</span><span>'+esc((event.label||event.event_type)+change)+(payload.reason?' · '+esc(payload.reason):'')+(event.event_type==='apply_item'&&payload.before!==undefined?' · '+esc(payload.before)+' → '+esc(payload.after)+' places':'')+'</span></li>';}).join('');
      const button=!history.loaded?'<button type="button" class="button soft" data-task-history>Charger l’historique</button>':history.more?'<button type="button" class="button soft" data-task-history>Voir les événements précédents</button>':'';
      return (rows?'<ol class="task-history">'+rows+'</ol>':history.loaded?'<p class="task-muted">Aucun événement.</p>':'')+(history.error?'<p class="task-error" role="alert">'+esc(history.error)+'</p>':'')+button;
    }
    function paint(key,html){const surface=block(key);if(!surface)return;const body=surface.querySelector('[data-task-body]');window.PrototypeControls?.release(body);body.innerHTML=html;window.PrototypeControls?.enhance(body);}
    function header(){q('#record-name').textContent=record.name;q('[data-task-kicker]').innerHTML=kicker();
      q('[data-task-summary]').innerHTML=badge(record.status,config.statuses?.[record.status]||record.status)+'<span class="task-due'+(record.overdue?' is-overdue':'')+'">'+esc(local(record.due_at))+(record.overdue?' · En retard':'')+'</span>';}
    // A section being edited keeps its draft; a fresh record that changed what it saves puts it in conflict.
    function view(key){
      if(edits.has(key))return;
      if(key==='mission')paint('mission',mission());
      else if(key==='description')paint('description',record.instructions.trim()?'<div class="task-rich rich-content">'+rich(record.instructions)+'</div>':'<p class="task-muted">Aucune description.</p>');
      else if(key==='specs'){const spec=specs();block('specs').hidden=!spec;if(spec)paint('specs',spec);}
      else paint('relations',relations());
    }
    function sync(next,nextConfig){
      if(next)record=next;if(nextConfig)config=nextConfig;header();
      for(const [key,state] of edits){
        if(!canEdit(key))error(key,'Cette tâche n’est plus modifiable. Annulez pour voir sa dernière version.');
        else if(!state.conflict&&signature(key)!==state.source){state.conflict=true;error(key,'Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.');}
      }
      editableKeys.forEach(view);block('capacity').hidden=!capacity(record);
      if(act){if(!act.conflict&&actSignature(act.kind,act.edition_id)!==act.source){act.conflict=true;actError('Cette demande a changé. Annulez pour voir sa dernière version.');}}
      else if(capacity(record))paint('capacity',items());
      names();
      paint('status',status());paint('history',historyView());lock();
    }
    function lock(){
      const form=q('[data-task-transition]');if(form){form.querySelectorAll('select,textarea').forEach(input=>input.disabled=busy||!!pending);const apply=form.querySelector('[data-task-apply]');apply.disabled=busy||Boolean(pending&&pending.operation!=='transition');apply.setAttribute('aria-busy',String(busy));}
      host.querySelectorAll('[data-task-refresh]').forEach(node=>{node.disabled=busy;});q('[data-task-history]')?.toggleAttribute('disabled',history.loading);
      lockCapacity();
      for(const key of editableKeys){
        const surface=block(key);if(!surface)continue;const state=edits.get(key),pen=surface.querySelector('[data-task-edit]');
        if(pen){pen.hidden=Boolean(state)||!canEdit(key);pen.disabled=busy||Boolean(pending);}
        if(!state)continue;
        // An unconfirmed save is replayed as it was sent: its fields stay frozen until it is confirmed or cancelled.
        const frozen=pending?.block===key,inert=busy||frozen,form=surface.querySelector('[data-task-form]'),save=surface.querySelector('[data-task-save]');
        if(save){save.disabled=busy||state.conflict||state.broken||!canEdit(key)||Boolean(pending&&!frozen);save.setAttribute('aria-busy',String(busy&&frozen));}
        surface.querySelector('[data-task-cancel]')?.toggleAttribute('disabled',busy);
        if(!form)continue;form.setAttribute('aria-busy',String(busy));
        form.querySelectorAll('input,select,textarea,button:not([data-task-refresh])').forEach(hold(inert));
        form.querySelectorAll('[data-wys-editor]').forEach(node=>{node.contentEditable=String(!inert);});window.PrototypeControls?.enhance(form);
      }
    }
    const hold=inert=>node=>{if(inert){if(!node.disabled){node.disabled=true;node.dataset.taskLocked='';}}else if('taskLocked' in node.dataset){node.disabled=false;delete node.dataset.taskLocked;}};
    function lockCapacity(){
      const surface=block('capacity');if(!surface)return;const frozen=pending?.block==='capacity';
      surface.querySelectorAll('[data-task-item-confirm],[data-task-item-close],[data-task-add-edition]').forEach(node=>{node.disabled=busy||Boolean(pending)||Boolean(act);});
      surface.querySelectorAll('[data-task-item-apply]').forEach(node=>{const replay=pending?.operation==='apply_item'&&pending.payload.edition_id===Number(node.dataset.taskItemApply);node.disabled=busy||Boolean(act)||Boolean(pending&&!replay);node.setAttribute('aria-busy',String(busy&&replay));});
      surface.querySelectorAll('[data-task-act-retry],[data-task-act-drop]').forEach(node=>{node.disabled=busy;});
      const form=surface.querySelector('[data-task-act]');if(!form||!act)return;
      // An unconfirmed request is replayed as it was sent: the form stays frozen until it is confirmed or cancelled.
      form.querySelectorAll('input,select,textarea,button:not([data-task-act-cancel]):not([data-task-act-reload]):not([data-task-act-submit])').forEach(hold(busy||frozen));
      const submit=form.querySelector('[data-task-act-submit]');submit.disabled=busy||act.conflict||Boolean(pending&&!frozen)||(act.kind==='confirm'&&!act.context);
      submit.textContent=frozen&&!busy?'Réessayer sans doublon':submit.dataset.label;submit.setAttribute('aria-busy',String(busy&&frozen));
      form.querySelector('[data-task-act-cancel]').disabled=busy;form.querySelector('[data-task-act-reload]').disabled=busy;form.setAttribute('aria-busy',String(busy));
      form.querySelectorAll('[data-task-call-remove]').forEach(node=>{node.hidden=form.querySelectorAll('[data-task-call]').length<2;});
      const add=form.querySelector('[data-task-call-add]');if(add)add.hidden=form.querySelectorAll('[data-task-call]').length>=20;
    }
    const formId=key=>'task-'+Number(record.id)+'-'+key;
    const canEdit=key=>editable(record)&&(key==='mission'||key==='description'||(key==='specs'?Boolean(record.type_definition):key==='relations'&&!record.type_definition));
    // What each section saves.
    const sections={mission:value=>[value.title,value.priority,value.due_at,value.owner_id,value.assignee_ids,value.watcher_ids,value.reviewer_id],description:value=>[value.instructions],
      specs:value=>[value.custom_values||{},value.extra_relations||[],value.items.map(item=>item.edition_id)],relations:value=>[value.relations.map(link=>link.type+':'+link.key)]};
    const signature=(key,value=record)=>JSON.stringify(sections[key](value));
    function error(key,message='',refresh=false){
      const node=block(key)?.querySelector('[data-task-edit-error]');if(!node){if(message)notify(message);return;}
      node.hidden=!message;node.querySelector('span').textContent=message;node.querySelector('[data-task-refresh]').hidden=!refresh;
    }
    // Members to choose from: someone no longer on the team stays listed so they can be removed (the service refuses non-members).
    function team(){
      const map=new Map((config.members||[]).map(member=>[Number(member.id),String(member.name)]));
      for(const id of [...record.assignee_ids,...record.watcher_ids,record.owner_id,record.reviewer_id])if(id&&!map.has(Number(id)))map.set(Number(id),(record.assignees.find(row=>row.id===Number(id))?.name||'Membre #'+id)+' (indisponible)');
      return [...map].map(([value,label])=>({value:String(value),label}));
    }
    const choices=(rows,selected)=>rows.map(row=>'<option value="'+esc(row.value)+'"'+(selected.includes(String(row.value))?' selected':'')+'>'+esc(row.label)+'</option>').join('');
    const field=(label,control,wide=false)=>'<label class="field'+(wide?' task-edit-wide':'')+'"><span>'+esc(label)+'</span>'+control+'</label>';
    function missionForm(state){
      const people=team(),[date,time]=state.due;
      return field('Titre','<input name="title" required maxlength="180" autocomplete="off" value="'+esc(record.title)+'">',true)
        +field('Priorité','<select name="priority" aria-label="Priorité">'+choices(Object.entries(config.priorities||{}).map(([value,label])=>({value,label})),[record.priority])+'</select>')
        +'<div class="field task-due-field"><span>Échéance</span><div class="task-due-inputs"><input type="date" name="due_date" value="'+esc(date)+'" aria-label="Date d’échéance"><input type="time" name="due_time" value="'+esc(time)+'" aria-label="Heure d’échéance"><button type="button" class="icon-button" data-task-clear-due aria-label="Retirer l’échéance" title="Retirer l’échéance">'+icon('xmark')+'</button></div></div>'
        +field('Responsable','<select name="owner_id" aria-label="Responsable">'+choices(people,[String(record.owner_id)])+'</select>')
        +field('Assignés','<select name="assignee_ids" multiple aria-label="Assignés">'+choices(people,record.assignee_ids.map(String))+'</select>')
        +field('Abonnés','<select name="watcher_ids" multiple aria-label="Abonnés">'+choices(people,record.watcher_ids.map(String))+'</select>')
        +(capacity(record)?'':field('Relecteur','<select name="reviewer_id" aria-label="Relecteur">'+choices([{value:'0',label:'Sans validation'},...people],[String(record.reviewer_id||0)])+'</select>'));
    }
    const descriptionForm=()=>'<div class="task-edit-rich task-edit-wide"><div data-wys-field data-rich-mentions="false"><textarea hidden data-wys-input name="instructions">'+esc(record.instructions)+'</textarea><div data-wys-editor contenteditable="true" role="textbox" aria-multiline="true" aria-label="Description">'+rich(record.instructions)+'</div></div></div>';
    function editMarkup(key,state){
      const body=key==='mission'?missionForm(state):key==='description'?descriptionForm():'<div class="task-spec-editor task-edit-wide'+(key==='relations'?' task-relation-editor':'')+'" data-task-fields></div>';
      return '<form id="'+formId(key)+'" class="task-edit-form" data-task-form="'+key+'" data-rich-scope="task" data-rich-record-id="'+Number(record.id)+'"><div class="record-edit-state is-error task-edit-wide" data-task-edit-error role="alert" hidden><span></span><button type="button" class="button compact" data-task-refresh hidden>'+icon('rotate-right')+' Actualiser la fiche</button></div>'+body+'</form>';
    }
    // Type answers and linked objects use the classic form renderer (vendor/task-fields.js) with the same lookups.
    function mountFields(key,state){
      if(!window.TriplanTaskFields){state.broken=true;error(key,'Formulaire indisponible. Rechargez la page.');return;}
      const definition=key==='specs'?record.type_definition:{fields:[],allow_objects:true,object_types:record.development?[record.development.context==='crm'?'crm_page':'website_page']:relationChoices};
      state.control=window.TriplanTaskFields.mount(block(key).querySelector('[data-task-fields]'),{definition,values:state.values,relations:state.relations,relationTypes:config.relation_types||{},
        lockedCapacity:key==='specs'?record.items:null,dialog:host,onChange:emit,lookup:(type,search,page,signal)=>data.lookup(type,search,page,signal)});
    }
    function actions(key){
      const head=block(key)?.querySelector('.card-heading');if(!head)return;head.querySelector('[data-task-edit-actions]')?.remove();if(!edits.has(key))return;
      const label=esc(titles[key].toLowerCase());
      head.insertAdjacentHTML('beforeend','<span class="workspace-edit-actions" data-task-edit-actions><button type="submit" form="'+formId(key)+'" class="icon-button" data-task-save aria-label="Enregistrer '+label+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-task-cancel="'+key+'" aria-label="Annuler '+label+'" title="Annuler">'+icon('xmark')+'</button></span>');
    }
    function edit(key){
      if(busy||pending||edits.has(key)||!canEdit(key))return;
      const link=row=>({type:row.type,key:String(row.key),label:plain(row.label||'')});
      const state={source:signature(key),conflict:false,broken:false,due:localParts(record.due_at),control:null,values:key==='specs'?decode(record.custom_values||{}):{},
        relations:key==='specs'?(record.extra_relations||[]).map(link):key==='relations'?record.relations.map(link):[]};
      edits.set(key,state);const surface=block(key),body=surface.querySelector('[data-task-body]');
      window.PrototypeControls?.release(body);body.innerHTML=editMarkup(key,state);actions(key);
      if(key==='specs'||key==='relations')mountFields(key,state);
      window.PrototypeControls?.enhance(body);if(key==='description')window.TriplanRichEditor?.init(body);lock();
      body.querySelector('input:not([type="hidden"]):not(.date-native):not(:disabled),[data-wys-editor],button.dropdown-toggle:not(:disabled)')?.focus({preventScroll:true});emit();
    }
    function close(key){
      const state=edits.get(key);if(!state)return;const focused=block(key).contains(document.activeElement);
      state.control?.destroy?.();edits.delete(key);actions(key);view(key);lock();
      if(focused)block(key).querySelector('[data-task-edit]:not([hidden])')?.focus({preventScroll:true});
    }
    // What an open capacity form acts on: the request (or the list, to add an edition) and whether it may still act.
    function actSignature(kind,id){
      if(kind==='add')return JSON.stringify([record.status,addsEditions(record),record.items.map(item=>item.edition_id)]);
      const item=record.items.find(row=>Number(row.edition_id)===id);
      return JSON.stringify([record.status,handles(record),item?[item.status,item.requested_capacity,item.confirmed_capacity,(item.confirmations||[]).length,openItem(item)]:null]);
    }
    function actError(message='',reload=false){
      const node=block('capacity')?.querySelector('[data-task-act-error]');if(!node){if(message)notify(message);return;}
      node.hidden=!message;node.querySelector('span').textContent=message;node.querySelector('[data-task-act-reload]').hidden=!reload;
    }
    const actContext=text=>{const node=block('capacity')?.querySelector('[data-task-act-context]');if(node)node.textContent=text;};
    function capacityFeedback(message='',{error=false,retry=false,reload=false}={}){
      const node=block('capacity')?.querySelector('[data-task-capacity-feedback]');if(!node){if(message)notify(message);return;}
      node.textContent=message;node.classList.toggle('is-error',error);node.setAttribute('role',error?'alert':'status');
      if(retry)node.insertAdjacentHTML('beforeend',' <button type="button" class="button compact" data-task-act-retry>Réessayer sans doublon</button> <button type="button" class="button quiet compact" data-task-act-drop>Abandonner</button>');
      if(reload)node.insertAdjacentHTML('beforeend',' <button type="button" class="button compact" data-task-refresh>'+icon('rotate-right')+' Actualiser la fiche</button>');
    }
    // Calls keep only the provider's id: names come from the permission-checked catalogue the pickers use, written in place (focus and open forms stay).
    function names(){
      const ids=[...new Set(record.items.flatMap(item=>(item.confirmations||[]).filter(call=>!call.restricted).map(call=>Number(call.provider_id))))].filter(id=>id>0&&!providerNames.has(id));
      if(!ids.length||typeof data.lookup!=='function')return;ids.forEach(id=>providerNames.set(id,''));
      Promise.all(ids.map(id=>Promise.resolve().then(()=>data.lookup('prestataire',String(id))).then(result=>{const row=result.items.find(item=>Number(item.id)===id);if(row)providerNames.set(id,plain(row.label));}).catch(()=>{})))
        .then(()=>{if(!disposed)ids.forEach(id=>{const name=providerNames.get(id);if(name)block('capacity')?.querySelectorAll('.task-calls [data-task-record-id="'+id+'"]').forEach(node=>{node.firstChild.nodeValue=name;});});});
    }
    const picker=(node,settings)=>{const control=window.TriplanReservationDropdown?.create(node,{floating:true,...settings});if(control)act.controls.push(control);return control;};
    function callRow(value={}){
      const list=block('capacity').querySelector('[data-task-calls]');if(!list||list.children.length>=20)return;
      const row=document.createElement('fieldset'),provider=Number(value.provider_id)||0;row.className='task-call-row';row.dataset.taskCall='';if(provider)row.dataset.providerId=String(provider);
      row.innerHTML='<legend></legend><div class="field task-edit-wide"><span>Prestataire</span><div class="task-create-choice choice-control" data-task-provider></div></div>'
        +field('Contact appelé','<input name="contact" required maxlength="180" autocomplete="off" value="'+esc(value.contact||'')+'">')
        +field('Places garanties','<input type="number" name="capacity" required min="1" max="100000" step="1" value="'+esc(value.capacity||'')+'">')
        +field('Date de l’appel','<input type="datetime-local" name="called_at" required value="'+esc(localStamp(Number(value.called_at)||Math.floor(Date.now()/1000)))+'">')
        +field('Conditions confirmées','<textarea name="note" required maxlength="2000" rows="2">'+esc(value.note||'')+'</textarea>',true)
        +'<button type="button" class="button quiet compact task-call-remove" data-task-call-remove>Retirer ce prestataire</button>';
      list.append(row);
      picker(row.querySelector('[data-task-provider]'),{label:'Prestataire appelé',placeholder:'Choisir un prestataire',value:provider?String(provider):'',selectedLabel:provider?providerNames.get(provider)||'Prestataire #'+provider:'',
        load:(search,page,signal)=>data.lookup('prestataire',search,page,signal),onSelect:choice=>{row.dataset.providerId=String(choice.id);emit();}});
      renumber();
    }
    function renumber(){block('capacity').querySelectorAll('[data-task-call]').forEach((row,index)=>{row.querySelector('legend').textContent='Prestataire '+(index+1);row.querySelector('.dropdown-toggle')?.setAttribute('aria-label','Prestataire '+(index+1));});}
    function openAct(kind,id=0){
      if(busy||pending||act)return;const item=record.items.find(row=>Number(row.edition_id)===id);
      if(kind==='add'?!addsEditions(record):!(item&&handles(record)&&openItem(item)))return;
      act={kind,edition_id:id,source:actSignature(kind,id),conflict:false,context:null,edition:null,controls:[],request:null};
      paint('capacity',items());const form=block('capacity').querySelector('[data-task-act]');
      if(!window.TriplanReservationDropdown&&kind!=='close'){act.conflict=true;actError('Formulaire indisponible. Rechargez la page.');}
      else if(kind==='confirm'){const calls=(item.confirmations||[]).filter(call=>!call.restricted);(calls.length?calls:[{}]).forEach(callRow);void loadContext();}
      else if(kind==='add')picker(form.querySelector('[data-task-pick-edition]'),{label:'Édition à venir',placeholder:'Choisir une édition',
        load:async(search,page,signal)=>{const result=await data.lookup('upcoming_edition',search,page,signal);return {...result,items:result.items.map(row=>({...row,disabled:record.items.some(saved=>String(saved.edition_id)===String(row.id))}))};},
        onSelect:choice=>{act.edition={id:Number(choice.id),label:plain(choice.label),capacity:Number(choice.capacity)||0};actContext('Capacité actuelle : '+act.edition.capacity+' places.');form.elements.requested.min=String(act.edition.capacity+1);emit();}});
      lock();form.querySelector('input:not([type="hidden"]):not([type="checkbox"]),textarea,.dropdown-toggle')?.focus({preventScroll:true});emit();
    }
    function closeAct(){
      if(!act)return;const {kind,edition_id:id}=act,focused=block('capacity').contains(document.activeElement);
      act.request?.abort();act.controls.forEach(control=>control.destroy?.());act=null;paint('capacity',items());lock();
      if(focused)block('capacity').querySelector(kind==='add'?'[data-task-add-edition]':'[data-task-item-'+kind+'="'+id+'"]')?.focus({preventScroll:true});
    }
    // Cancelling an unconfirmed request drops it and reads the task again, which shows whether it was recorded.
    function cancelAct(){if(busy||!act)return;const uncertain=pending?.block==='capacity';if(uncertain)pending=null;closeAct();emit();if(uncertain)void refresh({quiet:true});}
    // The edition's capacity and version (TaskService::edition): confirming against a changed edition is refused.
    async function loadContext(){
      const current=act;if(current?.kind!=='confirm')return;current.request?.abort();const request=current.request=new AbortController();
      current.context=null;actContext('Lecture de l’édition…');lock();
      try{const context=await data.edition(record.id,current.edition_id,{signal:request.signal});if(act!==current||disposed)return;current.context=context;
        block('capacity').querySelector('[data-task-act] [name="total"]').min=String(context.capacity+1);
        actContext('Capacité actuelle : '+context.capacity+' places. Vérifiez les besoins de transport et d’hébergement avant de valider.');}
      catch(problem){if(problem.name==='AbortError'||act!==current||disposed)return;actContext('');actError(problem.message,true);}
      finally{if(act===current&&!disposed)lock();}
    }
    // « Actualiser »: the task and the edition are read again; the draft stays unless its request changed.
    async function reloadAct(){
      if(busy||pending||!act)return;actError();await refresh({quiet:true});if(!act||disposed)return;
      if(act.kind==='confirm'&&!act.conflict)await loadContext();
    }
    function captureAct(form){
      if(act.kind==='close')return {operation:'close_item',payload:{edition_id:act.edition_id,reason:form.elements.reason.value.trim()}};
      if(act.kind==='add'){
        if(!act.edition)throw Error('Choisissez une édition.');const requested=Number(form.elements.requested.value);
        if(!(requested>act.edition.capacity))throw Error('La capacité demandée doit dépasser la capacité actuelle.');
        const next=payload();next.items.push({edition_id:act.edition.id,requested_capacity:requested});return {operation:'save',payload:next};
      }
      if(!act.context)throw Error('Lecture de l’édition en cours.');
      const confirmations=[...form.querySelectorAll('[data-task-call]')].map(row=>{
        const value=name=>row.querySelector('[name="'+name+'"]').value,provider=Number(row.dataset.providerId),stamp=new Date(value('called_at')).getTime();
        if(!provider)throw Error('Choisissez le prestataire appelé.');if(!Number.isFinite(stamp))throw Error('Indiquez la date réelle de l’appel.');
        return {provider_id:provider,contact:value('contact').trim(),capacity:Number(value('capacity')),called_at:iso(Math.floor(stamp/1000)),note:value('note').trim()};
      });
      if(!confirmations.length)throw Error('Ajoutez au moins un prestataire appelé.');
      const total=Number(form.elements.total.value);if(!(total>act.context.capacity))throw Error('La capacité confirmée doit dépasser la capacité actuelle.');
      return {operation:'confirm_item',payload:{edition_id:act.edition_id,edition_version:act.context.version,confirmed_capacity:total,attested:form.elements.attested.checked,confirmations}};
    }
    async function submitAct(form){
      if(busy||!act)return;if(pending&&pending.block!=='capacity'){actError('Réessayez d’abord l’enregistrement en attente.');return;}
      if(!pending){if(act.conflict||!form.reportValidity())return;try{pending={...captureAct(form),block:'capacity',key:crypto.randomUUID()};}catch(problem){actError(problem.message);return;}}
      await runCapacity();
    }
    async function runCapacity(){
      // Read before the request: browsers drop focus from the button disabled while it runs.
      const request=pending;if(busy||request?.block!=='capacity')return;const focused=block('capacity').contains(document.activeElement);
      actError();capacityFeedback(act?'':'Enregistrement…');busy=true;lock();emit();
      try{
        const fresh=await data.mutate(record,request);if(disposed)return;pending=null;busy=false;
        const id=request.payload.edition_id||request.payload.items?.at(-1)?.edition_id;
        if(act){act.request?.abort();act.controls.forEach(control=>control.destroy?.());act=null;}
        record=fresh;history={rows:[],before:0,more:false,loaded:false,loading:false,error:''};sync(fresh);
        const card=block('capacity').querySelector('[data-task-item="'+id+'"]');if(focused)(card?.querySelector('[data-task-item-apply]:not(:disabled)')||card?.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});
        notify(actDone[request.operation]);await options.onSaved?.(fresh);
      }catch(problem){
        if(disposed)return;if(problem.confirmed)pending=null;busy=false;
        if(act)actError(problem.message,problem.status===409);else capacityFeedback(problem.message,{error:true,retry:Boolean(pending),reload:problem.status===409});
        lock();if(focused&&!block('capacity').contains(document.activeElement))block('capacity').querySelector(act?'[data-task-act-submit]:not(:disabled),[data-task-act-cancel]':'[data-task-capacity-feedback] button')?.focus({preventScroll:true});
      }finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function apply(id){
      if(busy||act)return;const replay=pending?.operation==='apply_item'&&pending.payload.edition_id===id;
      if(pending&&!replay){capacityFeedback('Réessayez d’abord l’enregistrement en attente.',{error:true});return;}
      if(!replay){
        const item=record.items.find(row=>Number(row.edition_id)===id);if(!item||item.status!=='ready'||!handles(record))return;
        const message='Appliquer '+item.confirmed_capacity+' places au total pour '+plain(item.label||'Édition #'+id)+' et informer les commerciaux ?';
        if(!await (options.confirm?options.confirm('Appliquer la capacité ?',message):Promise.resolve(window.confirm(message))))return;
        if(busy||pending||act||disposed)return;pending={operation:'apply_item',block:'capacity',payload:{edition_id:id},key:crypto.randomUUID()};
      }
      await runCapacity();
    }
    function dropCapacity(){if(busy||pending?.block!=='capacity'||act)return;pending=null;capacityFeedback();lock();emit();void refresh({quiet:true});}
    // The saved task plus this section's draft: what the classic form's capture() sends.
    function payload(){
      const link=row=>({type:row.type,key:String(row.key),label:row.label||''});
      return {...(record.type_definition?{custom_values:JSON.parse(JSON.stringify(record.custom_values||{})),extra_relations:(record.extra_relations||[]).map(link)}:{}),
        title:record.title,instructions:record.instructions,priority:record.priority,deadline:iso(record.due_at),owner_id:record.owner_id,reviewer_id:capacity(record)?0:record.reviewer_id,
        assignee_ids:[...record.assignee_ids],watcher_ids:[...record.watcher_ids],relations:record.relations.map(link),items:record.items.map(item=>({edition_id:item.edition_id,requested_capacity:item.requested_capacity}))};
    }
    function capture(key,state){
      const next=payload(),form=block(key).querySelector('[data-task-form]');
      if(key==='mission'){
        const value=name=>form.elements.namedItem(name)?.value??'',many=name=>[...(form.elements.namedItem(name)?.selectedOptions||[])].map(option=>Number(option.value));
        const date=value('due_date'),time=value('due_time'),owner=Number(value('owner_id')),assignees=many('assignee_ids');
        if(date&&!time)throw Error('Précisez l’heure de l’échéance.');
        let deadline='';
        if(date&&date===state.due[0]&&time===state.due[1])deadline=iso(record.due_at);
        else if(date){const stamp=new Date(date+'T'+time).getTime();if(!Number.isFinite(stamp)||stamp<0)throw Error('Échéance invalide.');deadline=iso(Math.floor(stamp/1000));}
        if(!assignees.includes(owner))throw Error('Le responsable doit faire partie des assignés.');
        Object.assign(next,{title:value('title').trim(),priority:value('priority'),deadline,owner_id:owner,assignee_ids:assignees,watcher_ids:many('watcher_ids'),reviewer_id:capacity(record)?0:Number(value('reviewer_id')||0)});
      }
      if(key==='description'){const surface=form.querySelector('[data-wys-editor]');next.instructions=window.TriplanRichEditor?.getContent(surface)??form.elements.namedItem('instructions').value;}
      if(key==='specs'||key==='relations'){
        const message=state.control.validate();if(message)throw Error(message);
        const links=state.relations.filter(row=>row.key).map(row=>({type:row.type,key:String(row.key),label:row.label||''}));
        if(key==='specs')Object.assign(next,{custom_values:state.control.values(),extra_relations:links});else next.relations=links;
      }
      return next;
    }
    async function save(key){
      const state=edits.get(key);if(!state||busy)return;
      if(pending&&pending.block!==key){error(key,'Réessayez d’abord l’enregistrement en attente.');return;}
      if(!pending){
        const form=block(key).querySelector('[data-task-form]'),surface=form.querySelector('[data-wys-editor]');
        if(state.conflict||state.broken||!canEdit(key)||!form.reportValidity())return;
        if(surface&&window.TriplanRichEditor?.isUploading?.(surface)){error(key,'Attendez la fin de l’envoi de l’image.');return;}
        try{pending={operation:'save',block:key,payload:capture(key,state),key:crypto.randomUUID()};}catch(problem){error(key,problem.message);return;}
      }
      error(key);busy=true;lock();emit();
      try{
        const fresh=await data.mutate(record,pending);if(disposed)return;
        pending=null;state.control?.destroy?.();edits.delete(key);actions(key);record=fresh;history={rows:[],before:0,more:false,loaded:false,loading:false,error:''};busy=false;
        sync(fresh);block(key).querySelector('[data-task-edit]:not([hidden])')?.focus({preventScroll:true});notify('Tâche enregistrée');await options.onSaved?.(fresh);
      }catch(problem){if(disposed)return;if(problem.confirmed)pending=null;busy=false;error(key,problem.message,problem.status===409);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // Cancelling an unconfirmed save drops it and reads the task again, which shows whether it was recorded.
    function cancel(key){
      if(busy||!edits.has(key))return;const uncertain=pending?.block===key;if(uncertain)pending=null;
      close(key);emit();if(uncertain)void refresh({quiet:true});
    }
    function report(message,error=false){const node=q('[data-task-feedback]');if(!node)return notify(message);node.textContent=message;node.classList.toggle('is-error',error);node.setAttribute('role',error?'alert':'status');}
    async function transition(form){
      if(busy||!form.reportValidity())return;
      // As the classic panel: a status change waits for the open edits.
      if(edits.size||act){report('Enregistrez ou annulez les modifications avant de changer le statut.',true);return;}
      if(pending&&pending.operation!=='transition'){report('Réessayez d’abord l’enregistrement en attente.',true);return;}
      pending ||= {operation:'transition',payload:{status:form.elements.status.value,reason:form.elements.reason.value},key:crypto.randomUUID()};
      busy=true;lock();emit();report('Enregistrement…');
      try{const fresh=await data.mutate(record,pending);if(disposed)return;pending=null;draft={status:'',reason:''};record=fresh;history={rows:[],before:0,more:false,loaded:false,loading:false,error:''};busy=false;sync(fresh);report('Statut enregistré.');notify('Statut enregistré');await options.onSaved?.(fresh);}
      catch(error){if(disposed)return;if(error.confirmed)pending=null;busy=false;paint('status',status());lock();report(error.message,true);
        if(error.status===409){const node=q('[data-task-feedback]');node?.insertAdjacentHTML('beforeend',' <button type="button" class="button compact" data-task-refresh>'+icon('rotate-right')+' Actualiser la fiche</button>');}}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    // « Actualiser la fiche »: the reason being typed survives when its status is still offered.
    async function refresh({quiet=false}={}){
      if(busy)return;if(pending){if(!quiet)report('Réessayez d’abord l’enregistrement en attente.',true);return;}
      busy=true;lock();emit();
      try{const fresh=await data.get(record.id);if(disposed)return;record=fresh;busy=false;sync(fresh);if(history.loaded)void loadHistory(true);await (options.onReconciled||options.onSaved)?.(fresh);if(!quiet)notify('Fiche actualisée');}
      catch(error){if(!disposed&&!quiet)report(error.message,true);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function loadHistory(reset=false){
      if(history.loading)return;history.loading=true;history.error='';if(reset){history.rows=[];history.before=0;}paint('history',historyView());lock();
      try{const rows=await data.history(record.id,history.before);if(disposed)return;history.rows.push(...rows);history.before=rows.at(-1)?.id||history.before;history.more=rows.length>=50;history.loaded=true;}
      catch(error){history.error=error.message;}
      finally{history.loading=false;if(!disposed){paint('history',historyView());lock();}}
    }
    function attachComments(){
      const element=block('comments');if(!element||comments||!window.TriplanNextComments)return;
      try{comments=window.TriplanNextComments.mount(element,{id:record.id,kind:'task'},{kind:'task',notify,confirm:options.confirm,onChange:emit});}
      catch(error){element.textContent=error.message;}
    }
    host.addEventListener('input',event=>{const form=event.target.closest('[data-task-transition]');if(!form||pending)return;draft={status:form.elements.status.value,reason:form.elements.reason.value};emit();},{signal:events.signal});
    host.addEventListener('change',event=>{const form=event.target.closest('[data-task-transition]');if(!form||pending||event.target.name!=='status')return;
      draft={status:form.elements.status.value,reason:form.elements.reason.value};const required=reasonRequired(record,draft.status);form.elements.reason.required=required;
      form.querySelector('[data-task-reason-label]').textContent=draft.status==='completed'?'Résultat obtenu':required?'Raison':'Commentaire (facultatif)';emit();},{signal:events.signal});
    host.addEventListener('submit',event=>{const editor=event.target.closest('[data-task-form]');if(editor){event.preventDefault();void save(editor.dataset.taskForm);return;}
      const capacityForm=event.target.closest('[data-task-act]');if(capacityForm){event.preventDefault();void submitAct(capacityForm);return;}
      const form=event.target.closest('[data-task-transition]');if(!form)return;event.preventDefault();void transition(form);},{signal:events.signal});
    host.addEventListener('click',event=>{const target=event.target.closest('button');if(!target||target.disabled)return;
      if(target.dataset.taskEdit)edit(target.dataset.taskEdit);
      if(target.dataset.taskCancel)cancel(target.dataset.taskCancel);
      if(target.hasAttribute('data-task-clear-due')){const form=target.closest('form'),date=form.elements.namedItem('due_date');form.elements.namedItem('due_time').value='';date.value='';date.dispatchEvent(new Event('change',{bubbles:true}));}
      if(target.hasAttribute('data-task-refresh'))void refresh();
      if(target.dataset.taskItemConfirm)openAct('confirm',Number(target.dataset.taskItemConfirm));
      if(target.dataset.taskItemClose)openAct('close',Number(target.dataset.taskItemClose));
      if(target.dataset.taskItemApply)void apply(Number(target.dataset.taskItemApply));
      if(target.hasAttribute('data-task-add-edition'))openAct('add');
      if(target.hasAttribute('data-task-act-cancel'))cancelAct();
      if(target.hasAttribute('data-task-act-reload'))void reloadAct();
      if(target.hasAttribute('data-task-act-retry')&&!act)void runCapacity();
      if(target.hasAttribute('data-task-act-drop'))dropCapacity();
      if(target.hasAttribute('data-task-call-add')){callRow();lock();block('capacity').querySelector('[data-task-call]:last-of-type .dropdown-toggle')?.focus();}
      if(target.hasAttribute('data-task-call-remove')){const row=target.closest('[data-task-call]'),list=row.parentElement;row.remove();renumber();lock();list.querySelector('[data-task-call]:last-of-type .dropdown-toggle')?.focus();emit();}
      if(target.hasAttribute('data-task-history'))void loadHistory();
      if(target.hasAttribute('data-task-copy'))window.PrototypeCopy?.write(target,String(record.id)).catch(()=>notify('Copie impossible.'));
      if(target.hasAttribute('data-task-record')){event.preventDefault();Promise.resolve(options.openRecord?.(target.dataset.taskRecord,Number(target.dataset.taskRecordId))).catch(error=>notify(error.message));}
    },{signal:events.signal});
    sync(record);attachComments();
    async function heartbeat(){if(busy||pending||disposed||edits.size||act||draft.reason.trim()||host.contains(document.activeElement)&&document.activeElement.matches('select,textarea,input'))return;await refresh({quiet:true});}
    return {sync,refresh,heartbeat,hasDraft:()=>Boolean(pending||edits.size||act||draft.reason.trim()||comments?.hasDraft()),busy:()=>busy||Boolean(comments?.busy()),
      resume:()=>{if(edits.has('description'))window.TriplanRichEditor?.init(block('description'));lock();comments?.resume?.();},
      destroy(){if(busy||comments?.busy())return false;disposed=true;events.abort();edits.forEach(state=>state.control?.destroy?.());act?.request?.abort();act?.controls.forEach(control=>control.destroy?.());comments?.destroy();window.PrototypeControls?.release(host);return true;}};
  }
  window.PrototypeTasks={render,mount,tones,available,reasonRequired,titles};
})();
