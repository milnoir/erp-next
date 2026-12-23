/* Team evaluation form (#647): a member rates the edition, its confirmed providers and drivers, and may ask for a
   blacklist. The form is read through triplan_next_team_evaluation; answers go to the classic triplan_team_evaluations
   submit, so TeamEvaluations::submit() keeps every rule (eligibility, required ratings, frozen answers). */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const failure=(message,details={})=>Object.assign(Error(message),details);

  async function call(fields){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href),submit=fields.operation==='submit';
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw failure('Session indisponible. Reconnectez-vous.');
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body:new URLSearchParams({...fields,nonce:config.nonce})});result=await response.json();}
    // A replayed submit returns the saved evaluation: sending again never duplicates it.
    catch{throw failure(submit?'Envoi non confirmé. Renvoyez : une évaluation déjà enregistrée n’est pas dupliquée.':'Évaluation indisponible. Réessayez.',{retry:!submit});}
    if(!response.ok||result?.success!==true)throw failure(result?.data?.message||'La demande a échoué. Réessayez.',{status:response.status,retry:response.status>=500});
    return result.data;
  }
  const request={
    read:(id,preview)=>call({action:'triplan_next_team_evaluation',operation:'read',id:String(id||''),preview:preview?'1':''}),
    submit:(id,payload)=>call({action:'triplan_team_evaluations',operation:'submit',id:String(id),payload:JSON.stringify(payload)}),
  };

  function mount(host,{id='',preview=false,api=request}={}){
    let data=null,busy=false,dirty=false,destroyed=false;
    const events=new AbortController(),q=selector=>host.querySelector(selector);
    host.classList.add('team-evaluation-page');host.setAttribute('aria-label','Évaluation équipe');

    const field=(scope,target,question)=>'te-'+scope[0]+(target!==''?'-'+target:'')+'-'+question.name;
    function question(scope,target,item){
      const name=field(scope,target,item),attrs='data-scope="'+scope+'" data-target="'+esc(target)+'" data-question="'+esc(item.name)+'"',label=esc(item.label)+(item.required?' <span aria-hidden="true">*</span>':'');
      const hint=item.hint?'<p class="team-evaluation-hint" id="'+esc(name)+'-hint">'+esc(item.hint)+'</p>':'',described=item.hint?' aria-describedby="'+esc(name)+'-hint"':'';
      if(item.type==='rating')return '<fieldset class="team-evaluation-question"'+described+'><legend>'+label+'</legend>'+hint
        +'<div class="team-evaluation-scale">'+Array.from({length:10},(_,index)=>'<label><input type="radio" name="'+esc(name)+'" value="'+(index+1)+'" '+attrs+(item.required?' required':'')+'><span>'+(index+1)+'</span></label>').join('')+'</div>'
        +'<p class="team-evaluation-scale-legend"><span>1 · très insatisfaisant</span><span>10 · excellent</span></p></fieldset>';
      return '<label class="field team-evaluation-question"><span>'+label+'</span>'+hint+'<textarea name="'+esc(name)+'" rows="3" maxlength="5000" '+attrs+described+(item.required?' required':'')+'></textarea></label>';
    }
    const questions=(scope,target='')=>data.form.questions.filter(item=>item.scope===scope).map(item=>question(scope,target,item)).join('');
    const card=(heading,meta,body,glyph)=>'<section class="card team-evaluation-card"><header class="team-evaluation-card-head"><span class="team-evaluation-glyph">'+icon(glyph)+'</span><div><h3>'+esc(heading)+'</h3>'+(meta?'<span>'+esc(meta)+'</span>':'')+'</div></header>'+body+'</section>';
    function head(){
      return '<header class="team-evaluation-head"><h2 id="team-evaluation-title" tabindex="-1">'+esc(data.form.title)+'</h2>'
        +'<p class="team-evaluation-edition">'+icon('calendar-days')+'<span>'+esc(data.edition)+'</span></p>'+(data.form.intro?'<p class="team-evaluation-intro">'+esc(data.form.intro)+'</p>':'')+'</header>';
    }
    function blacklist(){
      const none=!data.participants.length;
      return '<section class="card team-evaluation-card team-evaluation-blacklist" aria-labelledby="team-blacklist-title"><h3 id="team-blacklist-title">Souhaitez-vous demander la mise sur liste noire d’un ou plusieurs clients ?</h3>'
        +'<label class="team-evaluation-switch"><input class="crm-toggle" type="checkbox" role="switch" data-blacklist-toggle aria-controls="team-blacklist-details"'+(none?' disabled':'')+'><span>Oui, demander une blacklist</span></label>'
        +'<p class="team-evaluation-hint">La demande sera examinée avant toute mise sur liste noire.'+(none?' Aucun participant éligible pour cette édition.':'')+'</p>'
        +'<fieldset id="team-blacklist-details" class="team-evaluation-blacklist-details" data-blacklist-details hidden disabled><legend>Participants concernés <span aria-hidden="true">*</span></legend>'
        +'<div class="team-evaluation-participants">'+data.participants.map(row=>'<label class="team-evaluation-participant"><input class="crm-checkbox" type="checkbox" value="'+Number(row.id)+'" data-blacklist-lead><span>'+esc(row.name)+'</span></label>').join('')+'</div>'
        +'<label class="field"><span>Raison <span aria-hidden="true">*</span></span><textarea rows="4" maxlength="5000" data-blacklist-reason></textarea></label></fieldset></section>';
    }
    function render(){
      window.PrototypeControls?.release(host);
      if(data.state==='submitted'){submitted(false);return;}
      const general=questions('general');
      host.innerHTML='<div class="team-evaluation">'+head()
        +(data.preview?'<p class="team-evaluation-preview" role="note">'+icon('eye')+'Aperçu administrateur : aucune réponse ne sera enregistrée.</p>':'')
        +'<form class="team-evaluation-form" data-team-form><fieldset class="team-evaluation-fields" data-team-fields>'
        +(general?card('L’édition','',general,'flag-checkered'):'')
        +data.providers.map(row=>card(row.name,'Prestataire',questions('provider',String(row.id)),'handshake')).join('')
        +data.drivers.map(row=>card(row.name,'Chauffeur · '+row.provider,questions('driver',row.key),'van-shuttle')).join('')
        +blacklist()+'</fieldset>'
        +(data.form.footer?'<p class="team-evaluation-footer">'+esc(data.form.footer)+'</p>':'')
        +'<div class="team-evaluation-actions"><p class="team-evaluation-feedback" data-team-feedback role="status" aria-live="polite" hidden></p><button class="button primary" type="submit" data-team-submit'+(data.preview?' disabled':'')+'>'+icon('paper-plane')+'<span>'+esc(data.form.submitLabel)+'</span></button></div></form></div>';
      window.PrototypeControls?.enhance(host);
    }
    function submitted(focus){
      window.PrototypeControls?.release(host);
      host.innerHTML='<div class="team-evaluation">'+head()+'<section class="card team-evaluation-card team-evaluation-done"><span class="team-evaluation-done-glyph">'+icon('circle-check')+'</span><p role="status" tabindex="-1" data-team-done>'+esc(data.form.successMessage||'Évaluation enregistrée.')+'</p></section></div>';
      if(focus)q('[data-team-done]')?.focus();
    }
    function unavailable(error){
      window.PrototypeControls?.release(host);
      host.innerHTML='<div class="team-evaluation"><section class="card">'+(window.PrototypeRecords?.empty?window.PrototypeRecords.empty({title:'Évaluation indisponible',detail:error.message,action:error.retry?'retry-team-evaluation':null,label:'Réessayer',glyph:'clipboard-check'}):'<p role="alert">'+esc(error.message)+'</p>')+'</section></div>';
    }
    function feedback(message,tone,refresh=false){
      const node=q('[data-team-feedback]');if(!node)return;node.hidden=!message;node.setAttribute('role',tone==='alert'?'alert':'status');node.classList.toggle('is-error',tone==='alert');
      node.innerHTML=esc(message)+(refresh?' <button type="button" class="button compact" data-team-refresh>Actualiser</button>':'');
    }
    function blacklistValidity(){
      const toggle=q('[data-blacklist-toggle]'),boxes=[...host.querySelectorAll('[data-blacklist-lead]')],reason=q('[data-blacklist-reason]');if(!toggle)return;
      boxes[0]?.setCustomValidity(toggle.checked&&!boxes.some(box=>box.checked)?'Sélectionnez au moins un participant.':'');
      reason?.setCustomValidity(toggle.checked&&!reason.value.trim()?'Indiquez une raison.':'');
    }
    function lock(){
      const fields=q('[data-team-fields]'),button=q('[data-team-submit]'),form=q('[data-team-form]');
      if(fields)fields.disabled=busy;if(button)button.disabled=busy||Boolean(data?.preview);
      form?.toggleAttribute('aria-busy',busy);q('[data-team-refresh]')?.toggleAttribute('disabled',busy);
    }
    function payload(){
      const value={answers:{},providers:{},drivers:{}};
      // Every provider and driver is sent, so a missing rating gets its own message rather than « a changé ».
      data.providers.forEach(row=>{value.providers[row.id]={};});data.drivers.forEach(row=>{value.drivers[row.key]={};});
      host.querySelectorAll('[data-question]').forEach(node=>{
        if(node.type==='radio'&&!node.checked)return;
        const bucket=node.dataset.scope==='general'?value.answers:value[node.dataset.scope==='provider'?'providers':'drivers'][node.dataset.target];
        if(bucket)bucket[node.dataset.question]=node.value;
      });
      const toggle=q('[data-blacklist-toggle]'),on=Boolean(toggle?.checked);
      value.blacklist={enabled:on,lead_ids:on?[...host.querySelectorAll('[data-blacklist-lead]:checked')].map(node=>Number(node.value)):[],reason:on?q('[data-blacklist-reason]').value.trim():''};
      return value;
    }
    // A refresh keeps what was typed wherever the same question is still asked.
    function snapshot(){
      const values={};host.querySelectorAll('textarea[name]').forEach(node=>{values[node.name]=node.value;});host.querySelectorAll('input[type=radio]:checked').forEach(node=>{values[node.name]=node.value;});
      return {values,toggle:Boolean(q('[data-blacklist-toggle]')?.checked),leads:[...host.querySelectorAll('[data-blacklist-lead]:checked')].map(node=>node.value),reason:q('[data-blacklist-reason]')?.value||''};
    }
    function restore(saved){
      host.querySelectorAll('textarea[name],input[type=radio]').forEach(node=>{if(!Object.hasOwn(saved.values,node.name))return;if(node.type==='radio')node.checked=node.value===saved.values[node.name];else node.value=saved.values[node.name];});
      const toggle=q('[data-blacklist-toggle]');
      if(toggle&&!toggle.disabled&&saved.toggle){toggle.checked=true;openBlacklist(false);host.querySelectorAll('[data-blacklist-lead]').forEach(node=>{node.checked=saved.leads.includes(node.value);});q('[data-blacklist-reason]').value=saved.reason;}
    }
    function openBlacklist(focus){
      const toggle=q('[data-blacklist-toggle]'),details=q('[data-blacklist-details]'),reason=q('[data-blacklist-reason]');
      details.hidden=!toggle.checked;details.disabled=!toggle.checked;reason.required=toggle.checked;blacklistValidity();
      if(focus&&toggle.checked)details.querySelector('input')?.focus();
    }
    async function load({keep=false}={}){
      const saved=keep&&data?.state==='pending'?snapshot():null;busy=true;lock();
      if(!keep)host.innerHTML='<div class="team-evaluation" role="status" aria-label="Chargement de l’évaluation"><div class="team-evaluation-head skeleton-stack"><span class="skeleton-bar" style="width:120px"></span><span class="skeleton-bar" style="width:min(320px,80%);height:22px"></span><span class="skeleton-bar" style="width:200px"></span></div>'+Array.from({length:2},()=>'<section class="card team-evaluation-card skeleton-stack"><span class="skeleton-bar" style="width:180px"></span><span class="skeleton-bar" style="height:36px"></span></section>').join('')+'</div>';
      try{
        const next=await api.read(id,preview);if(destroyed)return;data=next;busy=false;render();
        if(saved){restore(saved);feedback('Formulaire actualisé. Vérifiez vos réponses avant l’envoi.','status');}
      }catch(error){if(destroyed)return;busy=false;if(keep&&data){lock();feedback(error.message,'alert',true);}else unavailable(error);}
    }
    async function submit(event){
      event.preventDefault();if(!data||data.state!=='pending')return;blacklistValidity();
      const form=q('[data-team-form]');if(busy||data.preview||!form.reportValidity())return;
      busy=true;lock();feedback('Envoi…','status');
      try{const result=await api.submit(data.id,payload());if(destroyed)return;dirty=false;data={...data,state:result?.state==='submitted'?'submitted':data.state};busy=false;
        if(data.state==='submitted')submitted(true);else{lock();feedback('Envoi non confirmé. Réessayez.','alert');}}
      catch(error){if(destroyed)return;busy=false;lock();feedback(error.message,'alert',error.status===409);}
    }
    host.addEventListener('submit',event=>{if(event.target.matches('[data-team-form]'))void submit(event);},{signal:events.signal});
    host.addEventListener('input',event=>{if(event.target.closest('[data-team-form]')){dirty=true;if(event.target.closest('[data-blacklist-details]'))blacklistValidity();}},{signal:events.signal});
    host.addEventListener('change',event=>{if(event.target.matches('[data-blacklist-toggle]')){dirty=true;openBlacklist(true);}else if(event.target.closest('[data-blacklist-details]'))blacklistValidity();},{signal:events.signal});
    host.addEventListener('click',event=>{
      if(event.target.closest('[data-action="retry-team-evaluation"]')){event.stopPropagation();void load();}
      else if(event.target.closest('[data-team-refresh]')&&!busy)void load({keep:true});
    },{signal:events.signal});
    const ready=load();
    return {ready,hasDraft:()=>dirty&&data?.state==='pending',hasPending:()=>busy,destroy(){destroyed=true;events.abort();window.PrototypeControls?.release(host);}};
  }
  window.TriplanNextTeamEvaluation={mount,request};
})();
