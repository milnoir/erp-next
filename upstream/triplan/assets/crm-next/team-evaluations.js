/* « Évaluations équipe » record (#648), as the classic panel (assets/js/admin/team-evaluations.js): the member's answers
   and scores. Administrators choose what counts in the scores — the whole evaluation, each provider, each driver — saved
   with the evaluation's version (TeamEvaluations::moderate); ignored answers stay readable. A pending evaluation shows its
   personal link and WhatsApp state. « Rappel WhatsApp », « Actualiser » and the removed tab are the application's. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',whatsapp='<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>';
  const score=value=>value==null||value===''?'—':Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2})+' / 10';
  const tone=value=>value==null||value===''?'neutral':Number(value)<=4?'bad':Number(value)<=7?'mid':'good';
  const day=seconds=>seconds?new Date(seconds*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'—';
  const editable=record=>record.canModerate===true&&record.state==='submitted';
  const button=(attribute,label,glyph)=>'<button type="button" class="icon-button" '+attribute+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+glyph+'</button>';
  const included=ignored=>'<span class="status-cell '+(ignored?'unpaid':'confirmed')+'">'+(ignored?'Ignorée':'Incluse')+'</span>';
  const badge=value=>'<span class="team-evaluation-score" data-tone="'+tone(value)+'">'+score(value)+'</span>';
  const card=(key,title,content,heading='')=>'<section class="card team-evaluation-card" data-team-evaluation-block="'+key+'"><div class="card-heading"><h3>'+title+'</h3>'+heading+'</div>'+content+'</section>';
  const driverName=driver=>driver.name+(driver.provider?' · '+driver.provider:'');
  function answers(record,scope,values){
    const questions=record.questions.filter(question=>question.scope===scope);
    return questions.length?'<div class="team-evaluation-answers">'+questions.map(question=>{const value=values?.[question.name];return '<div class="team-evaluation-answer"><span>'+esc(question.label)+'</span>'+(question.type==='rating'?badge(value===''?null:value):'<p>'+esc(value==null||value===''?'—':Array.isArray(value)?value.join(', '):value)+'</p>')+'</div>';}).join('')+'</div>':'<p class="team-evaluation-hint">Aucune question.</p>';
  }
  function identity(record){
    return '<section class="card team-evaluation-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(record.member)+'</h2><p>'+esc(record.edition||'Édition #'+record.edition_id)+'</p></div><div class="identity-actions"><span class="record-id">#'+record.id+button('data-team-evaluation-copy','Copier le numéro de l’évaluation',icon('copy'))+'</span></div></div>'
      +'<div class="contact-actions"><span class="status-cell '+(record.state==='submitted'?'confirmed':'new')+'">'+(record.state==='submitted'?'Remplie':'En attente')+'</span>'+(record.state==='submitted'?included(record.ignored):'')
      +'<span class="team-evaluation-when">'+esc(record.state==='submitted'?'Réponse du '+day(record.submitted_at):'En attente de réponse')+'</span>'
      +(record.edition_id?button('data-edition="'+record.edition_id+'"','Ouvrir l’édition',icon('calendar-days')):'')+'</div></section>';
  }
  // What counts in the scores: read, or edited as one section (pen, then check or cross).
  function scores(record,draft){
    const id='team-evaluation-'+record.id+'-scores',toggle=(label,checked,attribute)=>'<label class="team-evaluation-toggle"><span>'+label+'</span><input type="checkbox" class="crm-toggle" role="switch" '+attribute+(checked?' checked':'')+'></label>';
    const heading=draft?'<div class="section-save-actions"><button type="submit" form="'+id+'" class="icon-button" data-team-evaluation-save aria-label="Enregistrer la prise en compte" title="Enregistrer">'+icon('check')+'</button>'+button('data-team-evaluation-cancel','Annuler les modifications',icon('xmark'))+'</div>'
      :editable(record)?button('data-team-evaluation-edit','Modifier la prise en compte',icon('pen')):'';
    const content=draft?'<form id="'+id+'" class="team-evaluation-form" data-team-evaluation-form>'+toggle('Ignorer cette évaluation',draft.ignored,'name="ignored"')
        +record.providers.map(item=>toggle('Ignorer la note de '+esc(item.name)+' <small>'+score(record.scores[item.id])+'</small>',draft.providers.includes(item.id),'data-ignore-provider="'+item.id+'"')).join('')
        +record.drivers.map(item=>toggle('Ignorer la note de '+esc(driverName(item))+' <small>'+score(record.driver_scores[item.key])+'</small>',draft.drivers.includes(item.key),'data-ignore-driver="'+esc(item.key)+'"')).join('')
        +'<p class="team-evaluation-error" role="alert" hidden></p></form>'
      :'<ul class="team-evaluation-inclusions"><li><span>Évaluation entière</span>'+included(record.ignored)+'</li>'
        +record.providers.map(item=>'<li><span>'+esc(item.name)+'</span><span>'+badge(record.scores[item.id])+included(record.ignored_providers.includes(item.id))+'</span></li>').join('')
        +record.drivers.map(item=>'<li><span>'+esc(driverName(item))+'</span><span>'+badge(record.driver_scores[item.key])+included(record.ignored_drivers.includes(item.key))+'</span></li>').join('')+'</ul>';
    return card('scores','Prise en compte dans les scores',content+'<p class="team-evaluation-hint">Le score prestataire est la moyenne des moyennes de ses éditions. Les réponses et notes ignorées restent consultables.</p>',heading);
  }
  function body(record,draft){
    if(record.state!=='submitted'){
      const names=[...record.providers.map(item=>item.name),...record.drivers.map(driverName)];
      return identity(record)+card('form','Formulaire','<dl class="identity-read workspace-facts"><div><dt>WhatsApp</dt><dd>'+esc(record.delivery)+'</dd></div></dl><p class="team-evaluation-hint">Le lien est personnel et nécessite la connexion du membre affecté.</p>'
        +'<div class="team-evaluation-buttons">'+(record.url?'<button type="button" class="button compact" data-team-evaluation-copy-link>'+icon('link')+'Copier le lien</button>':'')+'<button type="button" class="button compact" data-team-evaluation-remind>'+whatsapp+'Rappel WhatsApp</button></div>')
        +(names.length?card('pending','À évaluer','<ul class="team-evaluation-inclusions">'+names.map(name=>'<li><span>'+esc(name)+'</span><span class="team-evaluation-hint">Note en attente</span></li>').join('')+'</ul>'):'');
    }
    const ignored=(list,key)=>list.includes(key)?'<span class="status-cell unpaid">Ignorée</span>':'';
    return identity(record)+scores(record,draft)+card('general','Réponses générales',answers(record,'general',record.answers))
      +record.providers.map(item=>card('provider-'+item.id,esc(item.name),answers(record,'provider',record.provider_answers[item.id]),'<span class="team-evaluation-heading-score">'+ignored(record.ignored_providers,item.id)+badge(record.scores[item.id])+'</span>')).join('')
      +record.drivers.map(item=>card('driver-'+esc(item.key),esc(driverName(item)),answers(record,'driver',record.driver_answers[item.key]),'<span class="team-evaluation-heading-score">'+ignored(record.ignored_drivers,item.key)+badge(record.driver_scores[item.key])+'</span>')).join('');
  }
  const render=record=>'<div class="team-evaluation-workspace">'+body(record,null)+'</div>';
  function mount(host,initial,options={}){
    let record=initial,draft=null,busy=false,uncertain=false,disposed=false;
    const data=options.data||window.TriplanNextTeamEvaluations,events=new AbortController(),notify=message=>options.notify?.(message),emit=()=>options.onChange?.();
    const canEdit=()=>!busy&&!uncertain&&!disposed&&editable(record)&&options.canEdit?.()!==false;
    function lock(){
      host.querySelectorAll('[data-team-evaluation-edit],[data-team-evaluation-save],[data-team-evaluation-form] input').forEach(node=>{node.disabled=!canEdit();});
      host.querySelectorAll('[data-team-evaluation-cancel],[data-team-evaluation-remind],[data-team-evaluation-copy-link]').forEach(node=>{node.disabled=busy;});
      window.PrototypeControls?.enhance(host);
    }
    // The workspace's « Autres actions » button sits in the heading: it is kept across redraws.
    function draw(){const menu=host.querySelector('[data-context-header]');window.PrototypeControls?.release(host);host.innerHTML=body(record,draft);if(menu)host.querySelector('.identity-actions')?.append(menu);lock();}
    // A record read again (the list) clears an unconfirmed save; a draft keeps its version, so a stale save answers 409.
    function sync(next,{fresh=false}={}){if(fresh&&!busy)uncertain=false;record=next;if(draft)lock();else draw();}
    function edit(){if(!canEdit()||draft)return;draft={version:record.version,ignored:record.ignored,providers:[...record.ignored_providers],drivers:[...record.ignored_drivers]};draw();host.querySelector('[data-team-evaluation-form] input:not(:disabled)')?.focus({preventScroll:true});emit();}
    async function persist(){
      const state=draft;if(!state||!canEdit())return;busy=true;lock();emit();
      try{const next=await data.moderate(record.id,{ignored:state.ignored,ignored_providers:state.providers,ignored_drivers:state.drivers,version:state.version});if(disposed)return;draft=null;record=next;draw();await options.onSaved?.(next);notify('Scores mis à jour.');}
      catch(error){if(error.uncertain)uncertain=true;const target=host.querySelector('[data-team-evaluation-form] [role="alert"]');if(target){target.hidden=false;target.textContent=error.message||'Enregistrement impossible.';}else notify(error.message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    async function remind(){if(busy||record.state!=='pending')return;busy=true;lock();emit();try{await options.remind?.(record);}catch(error){notify(error.message);}finally{busy=false;if(!disposed){lock();emit();}}}
    async function remove(){
      if(busy||uncertain||record.canModerate!==true)return;if(draft){notify('Enregistrez ou annulez les modifications avant cette action.');return;}
      if(!await window.CrmConfirm.open({title:'Supprimer cette évaluation ?',message:'Ses notes sortent des scores. Les demandes de blacklist sont conservées.',details:[{label:'Membre',value:record.member},{label:'Édition',value:record.edition||'—'}],confirmLabel:'Supprimer',danger:true}))return;
      if(disposed||busy)return;busy=true;lock();emit();let removed=false;
      try{await data.remove(record.id,record.version);removed=true;notify('Évaluation supprimée.');}
      catch(error){if(error.uncertain)uncertain=true;notify(error.message);}
      finally{busy=false;if(!disposed){lock();emit();}if(removed)await options.onRemoved?.(record);}
    }
    function copyLink(target=null){if(record.url)window.PrototypeCopy?.write(target,record.url).then(()=>notify('Lien copié.')).catch(()=>notify('Copie impossible.'));}
    async function run(action){
      if(action==='edit')return edit();
      if(action==='copy-link')return copyLink();
      if(action==='remind')return remind();
      if(action==='delete')return remove();
      if(action==='refresh'){if(draft){notify('Enregistrez ou annulez les modifications avant d’actualiser.');return;}await options.refresh?.();}
    }
    host.addEventListener('change',event=>{
      const input=event.target;if(!draft||!input.closest('[data-team-evaluation-form]'))return;
      if(input.name==='ignored')draft.ignored=input.checked;
      const toggle=(list,value)=>input.checked?[...new Set([...list,value])]:list.filter(item=>item!==value);
      if(input.hasAttribute('data-ignore-provider'))draft.providers=toggle(draft.providers,Number(input.dataset.ignoreProvider));
      if(input.hasAttribute('data-ignore-driver'))draft.drivers=toggle(draft.drivers,input.dataset.ignoreDriver);
      emit();
    },{signal:events.signal});
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||target.disabled)return;
      if(target.hasAttribute('data-team-evaluation-edit'))edit();
      if(target.hasAttribute('data-team-evaluation-cancel')){draft=null;draw();emit();}
      if(target.hasAttribute('data-team-evaluation-copy'))window.PrototypeCopy?.write(target,String(record.id)).catch(()=>notify('Copie impossible.'));
      if(target.hasAttribute('data-team-evaluation-copy-link'))copyLink(target);
      if(target.hasAttribute('data-team-evaluation-remind'))void remind();
    },{signal:events.signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-team-evaluation-form]'))return;event.preventDefault();void persist();},{signal:events.signal});
    draw();
    return {sync,run,edit,hasDraft:()=>!!draft,busy:()=>busy,resume:lock,actions:()=>actions(record),destroy(){if(busy)return false;disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  function actions(record){
    return [{action:'edit',label:'Modifier la prise en compte',icon:'pen',show:editable(record)},
      {action:'remind',label:'Rappel WhatsApp',iconClass:'fa-brands fa-whatsapp',show:record.state==='pending'},
      {action:'copy-link',label:'Copier le lien du formulaire',icon:'link',show:record.state==='pending'&&!!record.url},
      {action:'refresh',label:'Actualiser',icon:'rotate',show:true},
      {action:'delete',label:'Supprimer',icon:'trash-can',danger:true,show:record.canModerate===true}].filter(item=>item.show).map(({show,...item})=>item);
  }
  window.PrototypeTeamEvaluations={render,mount,actions};
})();
