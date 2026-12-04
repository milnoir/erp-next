/* Snapshot-based evaluation workspace; all corrections use the existing moderation service. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const scores={score_globale:'Évaluation globale du voyage',score_procedure:'Procédure de réservation',score_accompagnateur:'Travail de l’accompagnateur',score_transport:'Qualité du transport',score_accomodation:'Choix de l’hébergement',score_food:'Qualité de la nourriture',score_recommander:'Recommanderait Triplan'};
  const notes={notes_procedure:'Réservation',notes_accompagnateur:'Accompagnateur',pros_trip:'Points forts',cons_trip:'Améliorations',futur_plans:'Destinations souhaitées'};
  const questions=row=>row.survey_answers?.length?row.survey_answers.filter(q=>['rating','text'].includes(q.type)):Object.entries({...scores,...notes}).map(([name,label])=>({name,label,type:name in scores?'rating':'text',value:name in scores?Number.isInteger(Number(row[name]))&&Number(row[name])>=1&&Number(row[name])<=10?row[name]:'':row[name]||''}));
  const tone=value=>value==null||value===''?'neutral':Number(value)<=4?'bad':Number(value)<=7?'mid':'good';
  const badge=row=>'<span class="status-cell '+(row.ignored?'unpaid':'confirmed')+'">'+(row.ignored?'Ignorée dans les KPIs':'Incluse dans les KPIs')+'</span>';
  const editable=row=>row.canEdit===true&&window.TriplanNextConfig?.recordActions?.['evaluation.edit']!==false;
  function contextActions(row){return editable(row)?[
    {action:'edit-scores',label:'Modifier les notes',icon:'pen'},
    {action:'edit-answers',label:'Modifier les commentaires',icon:'comment'},
    {action:row.ignored?'reinclude':'ignore',label:row.ignored?'Réintégrer dans les KPIs':'Ignorer dans les KPIs',icon:row.ignored?'rotate-left':'ban'}
  ]:[];}
  function links(row){return [['lead',row.leadId,'Lead'],['edition',row.editionId,'Édition'],['destination',row.destinationId,'Destination']].filter(([,id])=>Number(id)>0).map(([kind,id,label])=>'<button type="button" class="icon-button" data-evaluation-link="'+kind+'" data-id="'+Number(id)+'" aria-label="Ouvrir '+label.toLowerCase()+' #'+Number(id)+'" title="'+label+' #'+Number(id)+'">'+icon(kind==='lead'?'address-card':kind==='edition'?'calendar-days':'map-location-dot')+'</button>').join('');}
  function render(row){return '<div class="evaluation-workspace"><section class="card evaluation-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(row.name||row.full_name||'Évaluation')+'</h2><p>'+esc([row.destination,row.date].filter(Boolean).join(' · '))+'</p></div><span class="record-id">#'+Number(row.id)+'<button type="button" class="copy-id" data-evaluation-copy aria-label="Copier le numéro de l’évaluation">'+icon('copy')+'</button></span></div><div class="contact-actions">'+badge(row)+links(row)+'<button type="button" class="icon-button" data-evaluation-ignore aria-label="'+(row.ignored?'Réintégrer':'Ignorer')+' dans les KPIs" title="'+(row.ignored?'Réintégrer':'Ignorer')+' dans les KPIs">'+icon(row.ignored?'rotate-left':'ban')+'</button><button type="button" class="icon-button" data-evaluation-history aria-label="Voir les révisions" title="Révisions" hidden>'+icon('clock-rotate-left')+'</button></div></section><div class="evaluation-details">'+['context','scores','answers'].map((key,index)=>'<section class="card" data-evaluation-block="'+key+'"><div class="card-heading"><h3>'+['Contexte','Notes','Commentaires du voyageur'][index]+'</h3>'+(key!=='context'?'<button type="button" class="icon-button" data-evaluation-edit="'+key+'" aria-label="Modifier '+(key==='scores'?'les notes':'les commentaires')+'" title="Modifier">'+icon('pen')+'</button>':'')+'</div><div data-evaluation-body></div></section>').join('')+'</div></div>';}
  function mount(host,initial,options={}){
    let record=initial,disposed=false,busy=false,uncertain=false;const drafts=new Map(),events=new AbortController();
    const api=options.data||window.TriplanNextEvaluations,q=selector=>host.querySelector(selector),block=key=>q('[data-evaluation-block="'+key+'"]');
    const canEdit=()=>!disposed&&!busy&&!uncertain&&editable(record)&&options.canEdit?.()!==false;
    const emit=()=>options.onChange?.();
    const actions=window.TriplanNextActions?.mount(host,initial,{...options,kind:'evaluation',canRemove:()=>drafts.size===0&&options.canRemove?.()!==false,guardedAction:(callback,settings)=>options.guardedAction(record.id,callback,settings)});
    const sectionQuestions=key=>questions(record).filter(field=>(field.type==='rating')===(key==='scores'));
    function drawSection(key){
      const state=drafts.get(key),fields=sectionQuestions(key),surface=block(key),body=surface.querySelector('[data-evaluation-body]');
      const editor=surface.querySelector('[data-evaluation-edit]');editor.hidden=!!state||!editable(record);
      surface.querySelector('[data-evaluation-save-actions]')?.remove();
      if(state){const actions=document.createElement('div');actions.dataset.evaluationSaveActions='';actions.className='section-save-actions';actions.innerHTML='<button type="submit" form="evaluation-'+record.id+'-'+key+'" class="icon-button" aria-label="Enregistrer '+(key==='scores'?'les notes':'les commentaires')+'">'+icon('check')+'</button><button type="button" class="icon-button" data-evaluation-cancel="'+key+'" aria-label="Annuler les modifications">'+icon('xmark')+'</button>';surface.querySelector('.card-heading').append(actions);}
      const answers=fields.map(field=>{
        const value=state?state.answers[field.name]:field.not_applicable?null:field.value,skip=field.allow_not_applicable&&value===null;
        const label='<span>'+esc(field.label)+'</span>';
        if(field.type==='text')return '<label class="evaluation-answer">'+label+(state?'<textarea name="'+esc(field.name)+'" rows="3" maxlength="5000">'+esc(value)+'</textarea>':'<p>'+esc(value||'Aucune réponse')+'</p>')+'</label>';
        return '<div class="evaluation-score" data-tone="'+tone(value)+'"><label>'+label+(state?'<input type="number" min="1" max="10" step="1" name="'+esc(field.name)+'" value="'+esc(value??'')+'" '+(skip?'disabled':'')+'>':'<strong>'+(skip?esc(field.not_applicable_label||'Non applicable'):value===''||value==null?'—':esc(value)+'<small>/10</small>')+'</strong>')+'</label>'+(state&&field.allow_not_applicable?'<label class="evaluation-na"><input type="checkbox" data-evaluation-na="'+esc(field.name)+'" '+(skip?'checked':'')+'>'+esc(field.not_applicable_label||'Non applicable')+'</label>':'')+'</div>';
      }).join('');
      body.innerHTML=state?'<form id="evaluation-'+record.id+'-'+key+'" data-evaluation-form="'+key+'" class="evaluation-'+key+'">'+answers+'<p class="evaluation-error" role="alert" hidden></p></form>':'<div class="evaluation-'+key+'">'+(answers||'<p class="muted">Aucune réponse</p>')+'</div>';
      window.PrototypeControls?.enhance(body);lock();
    }
    function context(){q('[data-evaluation-block="context"] [data-evaluation-body]').innerHTML='<dl class="identity-read workspace-facts">'+[['Origine',record.source_label],['Type',record.item_type_label],['Édition',record.edition_link_label||(record.editionId?'#'+record.editionId:'')],['Accompagnateurs',record.accompagnateurs]].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';}
    function lock(){host.querySelectorAll('[data-evaluation-edit],[data-evaluation-ignore],[data-evaluation-save-actions] button,[data-evaluation-form] input,[data-evaluation-form] textarea').forEach(input=>{input.disabled=input.hasAttribute('data-evaluation-cancel')?busy:!canEdit()||(input.name&&drafts.get(input.closest('[data-evaluation-form]')?.dataset.evaluationForm)?.answers[input.name]===null);});q('[data-evaluation-ignore]').hidden=!editable(record);q('[data-evaluation-history]').hidden=!actions?.items().some(item=>item.action==='revisions');}
    function sync(next){record=next;actions?.sync(next);if(next.readOnly===false&&options.canEdit?.()===true)uncertain=false;context();for(const key of ['scores','answers'])if(!drafts.has(key))drawSection(key);const status=q('.evaluation-identity .status-cell');status.outerHTML=badge(record);q('[data-evaluation-ignore]').setAttribute('aria-label',(record.ignored?'Réintégrer':'Ignorer')+' dans les KPIs');q('[data-evaluation-ignore]').title=(record.ignored?'Réintégrer':'Ignorer')+' dans les KPIs';q('[data-evaluation-ignore]').innerHTML=icon(record.ignored?'rotate-left':'ban');lock();}
    function edit(key){if(!canEdit()||drafts.has(key))return;drafts.set(key,{version:record.version,answers:Object.fromEntries(sectionQuestions(key).map(field=>[field.name,field.not_applicable?null:field.value??'']))});drawSection(key);block(key).querySelector('input:not(:disabled),textarea')?.focus({preventScroll:true});emit();}
    async function persist(key){
      if(!canEdit())return;const state=key?drafts.get(key):null;if(key&&!state)return;
      const form=key?block(key).querySelector('form'):null;if(form&&!form.reportValidity())return;
      if(!key&&drafts.size){options.notify?.('Enregistrez ou annulez les modifications avant de changer le statut KPI.');return;}
      const ignored=key?record.ignored:!record.ignored;busy=true;lock();emit();
      try{
        if(!key&&!await options.confirm?.(record.ignored?'Réintégrer cette évaluation ?':'Ignorer cette évaluation ?',record.ignored?'Ses réponses seront à nouveau comptées dans les indicateurs.':'Ses réponses resteront consultables et seront exclues des indicateurs.'))return;
        if(disposed||uncertain||!editable(record)||options.canEdit?.()===false||(!key&&record.ignored===ignored))return;
        const patch={answers:state?{...state.answers}:{},ignored,version:state?.version||record.version};const next=await options.guardedAction(record.id,claims=>api.save(record.id,patch,{claims}));if(disposed)return;drafts.delete(key);for(const draft of drafts.values())if(draft.version===patch.version)draft.version=next.version;await options.onSaved?.(next);sync(next);options.notify?.('Évaluation enregistrée');}
      catch(error){if(error.saved||error.uncertain)uncertain=true;const message=error.message||'Enregistrement impossible.';if(form){const alert=form.querySelector('.evaluation-error');alert.hidden=false;alert.textContent=message;}else options.notify?.(message);}
      finally{busy=false;if(!disposed){lock();emit();}}
    }
    host.addEventListener('input',event=>{const form=event.target.closest('[data-evaluation-form]'),state=drafts.get(form?.dataset.evaluationForm);if(state&&event.target.name){state.answers[event.target.name]=event.target.value;emit();}},{signal:events.signal});
    host.addEventListener('change',event=>{const input=event.target,name=input.dataset.evaluationNa;if(!name)return;const form=input.closest('form'),state=drafts.get(form.dataset.evaluationForm);state.answers[name]=input.checked?null:'';const number=form.elements.namedItem(name);number.disabled=input.checked||!canEdit();number.value='';emit();},{signal:events.signal});
    host.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;
      if(button.dataset.evaluationEdit)edit(button.dataset.evaluationEdit);
      if(button.dataset.evaluationCancel){const key=button.dataset.evaluationCancel;drafts.delete(key);drawSection(key);emit();}
      if(button.hasAttribute('data-evaluation-ignore'))void persist();
      if(button.hasAttribute('data-evaluation-history'))void actions?.run('revisions');
      if(button.hasAttribute('data-evaluation-copy'))window.PrototypeCopy.write(button,String(record.id)).catch(()=>options.notify?.('Copie impossible.'));
      const kind=button.dataset.evaluationLink;if(kind){const fn=options[{lead:'openLead',edition:'openEdition',destination:'openDestination'}[kind]];Promise.resolve(fn?.(Number(button.dataset.id))).catch(error=>options.notify?.(error.message));}
    },{signal:events.signal});
    host.addEventListener('submit',event=>{if(!event.target.matches('[data-evaluation-form]'))return;event.preventDefault();void persist(event.target.dataset.evaluationForm);},{signal:events.signal});sync(record);
    function runAction(action){
      if(disposed)return;
      if(action==='edit-scores'||action==='edit-answers'){
        if(!canEdit())return;const key=action.slice(5),section=block(key),fullscreen=host.querySelector('.is-fullscreen-block');
        if(fullscreen&&fullscreen!==section)fullscreen.querySelector('[data-workspace-expand]')?.click();
        section.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));edit(key);
        if(drafts.has(key)){section.scrollIntoView?.({block:'nearest'});section.querySelector('input:not(:disabled),textarea')?.focus({preventScroll:true});}return;
      }
      if(action==='ignore'||action==='reinclude')return !!record.ignored===(action==='reinclude')?persist():undefined;
      return actions?.run(action);
    }
    return {sync,resume:lock,runAction,hasDraft:()=>drafts.size>0,busy:()=>busy||!!actions?.busy(),destroy(){if(busy||actions?.busy())return false;actions?.destroy();disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }
  window.PrototypeEvaluations={render,mount,questions,tone,actions:contextActions};
})();
