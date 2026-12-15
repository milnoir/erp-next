/* « Mes tâches » and the task-notification bell (#624): CRM Next views over TaskCenter and the assignment inbox. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const CATEGORIES={crm:'CRM',sheets:'Google Sheets',email:t('Email'),whatsapp:'WhatsApp'};
  const ICONS={crm:'database',sheets:'table',email:'envelope',whatsapp:'comment-dots'};
  const STATUSES={queued:t('En attente'),running:t('En cours'),retrying:t('Nouvelle tentative prévue'),completed:t('Terminé'),failed:t('Échec'),cancelled:t('Annulé'),superseded:t('Remplacé / sans objet')};
  const TONES={queued:'pending',running:'pending',retrying:'pending',completed:'confirmed',failed:'canceled',cancelled:'past_trip',superseded:'past_trip'};
  const PROVIDER={accepted:t('Accepté par Meta (livraison non confirmée)'),sent:t('Envoyé'),delivered:t('Livré'),read:t('Lu'),dead:t('Tentatives épuisées'),failed:t('Échec'),sending:t('Envoi en cours'),queued:t('En attente'),retrying:t('Nouvelle tentative prévue'),restored:t('Ligne récupérée'),deduplicated:t('Déjà envoyé : doublon évité')};
  const PARAMETERS={template:t('Modèle'),language:t('Langue'),batch:t('Lot')};
  const ACTIVE=['queued','running','retrying'];
  const date=value=>value?new Date(value*1000).toLocaleString(window.CrmNextI18n.intl,{dateStyle:'short',timeStyle:'short'}):'—';
  const badgeText=count=>count>99?'99+':String(count);

  let options=null;
  // Through the shared transport (#1187): the server's message, else the panel's. A retry left without an answer is
  // uncertain, as when it times out.
  function post(action,fields,signal){
    const failed=t('Impossible de charger les tâches. Réessayez.');
    const offline=action==='retry_crm_user_task'?t('Réponse incertaine : actualisez le suivi avant de réessayer.'):undefined;
    return window.CrmNextTransport.read(action,fields,signal,'POST',{nonce:options.nonce,messages:{offline,invalid:failed,denied:failed,failed}});
  }

  /** One anchored header panel: under its button on wide screens, a full-width sheet on phones. */
  function headerPanel(id,label,trigger){
    const panel=document.createElement('section');panel.id=id;panel.className='next-header-panel';panel.setAttribute('popover','auto');panel.setAttribute('role','dialog');panel.setAttribute('aria-label',label);
    document.body.append(panel);trigger.setAttribute('aria-controls',id);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
    const isOpen=()=>panel.matches(':popover-open');
    function place(){
      const rect=trigger.getBoundingClientRect(),width=Math.min(400,innerWidth-16),top=Math.round(rect.bottom+8);
      Object.assign(panel.style,{width:width+'px',left:Math.round(Math.max(8,Math.min(rect.right-width,innerWidth-width-8)))+'px',top:top+'px',maxHeight:Math.max(240,innerHeight-top-12)+'px'});
    }
    panel.addEventListener('toggle',event=>{trigger.setAttribute('aria-expanded',String(event.newState==='open'));});
    window.addEventListener('resize',()=>{if(isOpen())place();});
    return {panel,isOpen,open(){place();panel.showPopover();},close(restore){if(isOpen())panel.hidePopover();if(restore)trigger.focus({preventScroll:true});}};
  }
  function badge(button,count,suffix=''){
    let node=button.querySelector('.next-header-badge');
    if(!node){node=document.createElement('span');node.className='next-header-badge';node.setAttribute('aria-hidden','true');button.append(node);}
    node.hidden=!count&&!suffix;node.textContent=badgeText(count)+suffix;
  }

  /* ---------- « Mes tâches » ---------- */
  function taskCenter(trigger){
    const ui=headerPanel('next-task-center',t('Mes tâches'),trigger),root=ui.panel,q=selector=>root.querySelector(selector);
    root.innerHTML='<header class="next-header-panel-head"><div><h2>'+t('Mes tâches')+'</h2><p>'+t('Vos traitements en arrière-plan')+'</p></div>'
      +'<button type="button" class="icon-button" data-task-refresh aria-label="'+t('Actualiser les tâches')+'" title="'+t('Actualiser')+'">'+icon('rotate-right')+'</button>'
      +'<button type="button" class="icon-button" data-task-close aria-label="'+t('Fermer les tâches')+'" title="'+t('Fermer')+'">'+icon('xmark')+'</button></header>'
      +'<div class="next-task-tools">'+window.PrototypeSegments.html(t('Période des tâches'),[['current',t('En cours')],['history',t('Historique')]],'current',{attribute:'data-task-tab',controlled:true})
      +'<label class="field next-task-filter"><span class="sr-only">'+t('Type de tâche')+'</span><select data-task-category><option value="">'+t('Tous les types')+'</option>'+Object.entries(CATEGORIES).map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select></label></div>'
      +'<p class="next-header-panel-feedback" data-task-feedback role="status" aria-live="polite"></p>'
      +'<div class="next-task-list" data-task-list role="region" aria-label="'+t('Tâches en cours')+'" tabindex="0" aria-busy="false"></div>'
      +'<footer class="next-header-panel-foot"><button type="button" class="button" data-task-more hidden>'+t('Afficher plus')+'</button><small>'+t('L’historique reste disponible après fermeture des messages.')+'</small></footer>';
    window.PrototypeSegments.mount(root);window.PrototypeControls?.enhance(root);
    const list=q('[data-task-list]'),feedback=q('[data-task-feedback]'),category=q('[data-task-category]'),more=q('[data-task-more]');
    let tab='current',cursor=null,timer=null,request=null,sequence=0,tasks=new Map(),counts={};const retrying=new Set();

    function card(task){
      const active=ACTIVE.includes(task.status),errors=Object.values(task.errors||{});
      const rows=[[t('Tâche'),'#'+task.id],[t('Dernière mise à jour'),date(task.updated_at)]];
      if(task.lead_ids?.length)rows.push([t('Leads'),task.lead_ids.map(id=>'#'+id).join(', ')]);
      Object.entries(task.parameters||{}).forEach(([key,value])=>{if(value)rows.push([PARAMETERS[key]||key,value]);});
      rows.push([t('Relances manuelles'),task.attempts||0]);
      if(task.delivery_attempts)rows.push([t('Tentatives de livraison'),task.delivery_attempts]);
      if(task.next_run)rows.push([t('Prochaine tentative'),date(task.next_run)]);
      if(task.provider_status)rows.push([t('État du service'),PROVIDER[task.provider_status]||task.provider_status]);
      Object.entries(task.errors||{}).forEach(([key,message])=>rows.push([/^\d+$/.test(key)?t('Lead #{id}',{id:key}):t('Erreur'),message]));
      Object.entries(task.previous_errors||{}).forEach(([key,message])=>rows.push([/^\d+$/.test(key)?t('Échec précédent · #{id}',{id:key}):t('Échec précédent'),message]));
      const label=CATEGORIES[task.category]||task.category;
      return '<article class="next-task-card" data-task-id="'+task.id+'">'
        +'<div class="next-task-card-head"><span class="next-task-symbol">'+icon(ICONS[task.category]||'list-check')+'</span><div><small>'+esc(label)+'</small><h3>'+esc(task.title)+'</h3></div><span class="status-cell '+(TONES[task.status]||'')+'" data-state="'+esc(task.status)+'">'+esc(STATUSES[task.status]||task.status)+'</span></div>'
        +'<p class="next-task-meta">'+t('{completed}/{total} traité(s)',{completed:task.completed,total:task.total})+' · '+date(task.created_at)+'</p>'
        +(active?'<progress max="'+Math.max(1,task.total)+'" value="'+task.completed+'" aria-label="'+t('{label} : {completed} sur {total} traité(s)',{label:esc(label),completed:task.completed,total:task.total})+'"></progress>':'')
        +(task.status==='failed'?'<p class="next-task-error">'+esc(errors[0]||t('Le traitement n’a pas été confirmé.'))+'</p>':'')
        +'<details><summary>'+t('Détails et paramètres')+'</summary><dl>'+rows.map(([term,value])=>'<dt>'+esc(term)+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl></details>'
        +(task.can_retry?'<button type="button" class="button soft" data-task-retry="'+task.id+'"'+(retrying.has(task.id)?' disabled':'')+'>'+(retrying.has(task.id)?t('Relance en cours…'):t('Réessayer les éléments en échec'))+'</button>'
          :task.retry_reason?'<p class="next-task-meta">'+esc(task.retry_reason)+'</p>':'')
        +'</article>';
    }
    /** Keyed refresh: unchanged cards, open details, focus and scroll survive polling. */
    function render(){
      const scroll=list.scrollTop,present=new Set();let previous=null;
      for(const task of [...tasks.values()].sort((a,b)=>b.id-a.id)){
        const key=String(task.id),signature=JSON.stringify([task,retrying.has(task.id)]),old=list.querySelector('[data-task-id="'+key+'"]');present.add(key);
        if(old?.dataset.signature===signature){previous=old;continue;}
        const holder=document.createElement('div');holder.innerHTML=card(task);const next=holder.firstElementChild;next.dataset.signature=signature;
        if(old){const focused=old.contains(document.activeElement);next.querySelector('details').open=old.querySelector('details')?.open||false;old.replaceWith(next);if(focused)(next.querySelector('[data-task-retry]')||next.querySelector('summary')).focus({preventScroll:true});}
        else list.insertBefore(next,previous?previous.nextSibling:list.firstChild);
        previous=next;
      }
      list.querySelectorAll('[data-task-id]').forEach(node=>{if(!present.has(node.dataset.taskId)){if(node.contains(document.activeElement))list.focus({preventScroll:true});node.remove();}});
      list.querySelector('[data-task-empty]')?.remove();
      if(!tasks.size)list.insertAdjacentHTML('beforeend','<p class="next-header-panel-empty" data-task-empty>'+(tab==='current'?t('Aucune tâche en cours pour ce filtre.'):t('Aucune tâche dans cet historique.'))+'</p>');
      list.scrollTop=scroll;
    }
    function showCounts(){
      const current=Number(counts.current||0);
      root.querySelectorAll('[data-task-tab]').forEach(button=>{const key=button.dataset.taskTab;button.textContent=(key==='current'?t('En cours'):t('Historique'))+' · '+Number(counts[key]||0);});
      badge(trigger,current);trigger.setAttribute('aria-label',current?t('Mes tâches : {count} en cours',{count:current}):t('Mes tâches'));trigger.title=t('Mes tâches');
    }
    function schedule(){clearTimeout(timer);if(!document.hidden)timer=setTimeout(()=>void load({silent:true}),ui.isOpen()?5000:30000);}
    async function load({append=false,reset=false,silent=false}={}){
      if(request&&!reset)return;
      request?.abort();request=new AbortController();
      const current=++sequence,controller=request,timeout=setTimeout(()=>controller.abort(),20000),open=ui.isOpen();
      if(open){list.setAttribute('aria-busy','true');if(!silent)feedback.textContent=t('Actualisation…');}
      try{
        const data=await post('get_crm_user_tasks',{tab,category:category.value,before:append?cursor||'':'',visible_ids:open&&!reset?JSON.stringify([...tasks.keys()].slice(0,200)):'[]'},controller.signal);
        if(current!==sequence)return;
        counts=data.counts||{};showCounts();
        if(ui.isOpen()){
          const keepPages=!append&&!reset&&tasks.size>20;
          if(!append&&!keepPages)tasks=new Map();
          (data.updates||[]).forEach(task=>{if(ACTIVE.includes(task.status)===(tab==='current')&&(!category.value||task.category===category.value))tasks.set(task.id,task);else tasks.delete(task.id);});
          (data.tasks||[]).forEach(task=>tasks.set(task.id,task));
          if(!keepPages)cursor=data.next_cursor;
          more.hidden=!cursor;render();feedback.textContent='';
        }
      }catch(error){if(current===sequence&&ui.isOpen())feedback.textContent=error.name==='AbortError'?t('Le suivi met trop de temps à répondre. Réessayez.'):error.message;}
      finally{clearTimeout(timeout);if(current===sequence){request=null;list.setAttribute('aria-busy','false');more.disabled=false;schedule();}}
    }
    function switchTab(next){
      tab=next;cursor=null;tasks.clear();list.replaceChildren();list.setAttribute('aria-label',next==='current'?t('Tâches en cours'):t('Historique des tâches'));
      root.querySelectorAll('[data-task-tab]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.taskTab===next));button.tabIndex=button.dataset.taskTab===next?0:-1;});
      void load({reset:true});
    }
    trigger.removeAttribute('data-preview-page');trigger.hidden=false;
    trigger.addEventListener('click',()=>{if(ui.isOpen()){ui.close();return;}ui.open();root.querySelector('[data-task-tab][aria-pressed="true"]')?.focus({preventScroll:true});void load({reset:true});});
    root.addEventListener('toggle',event=>{if(event.newState==='closed')schedule();});
    root.addEventListener('click',async event=>{
      const target=event.target.closest('button');if(!target)return;
      if(target.hasAttribute('data-task-close'))return ui.close(true);
      if(target.hasAttribute('data-task-refresh'))return void load({reset:true});
      if(target.dataset.taskTab){if(target.dataset.taskTab!==tab)switchTab(target.dataset.taskTab);return;}
      if(target.hasAttribute('data-task-more')){more.disabled=true;return void load({append:true});}
      if(!target.dataset.taskRetry)return;
      const id=Number(target.dataset.taskRetry),task=tasks.get(id);if(!task?.can_retry||retrying.has(id))return;
      const ids=task.failed_ids?.length?task.failed_ids.map(value=>'#'+value).join(', '):'';
      const scope=ids?t('Seuls {ids} seront relancés ; les éléments déjà réussis ne le seront pas.',{ids}):t('Seuls cet envoi seront relancés ; les éléments déjà réussis ne le seront pas.');
      const wasOpen=ui.isOpen();
      const ok=await options.confirm({title:t('Relancer « {title} » ?',{title:task.title}),message:scope+(task.category==='whatsapp'?' '+t('Si le résultat précédent était incertain, vérifiez d’abord la réception du message.'):''),confirmLabel:t('Relancer')});
      // The confirmation is modal, which dismisses this panel: bring it back where the user was.
      if(wasOpen&&!ui.isOpen()){ui.open();list.querySelector('[data-task-retry="'+id+'"]')?.focus({preventScroll:true});}
      if(!ok||retrying.has(id))return;
      retrying.add(id);render();feedback.textContent=t('Enregistrement de la relance…');
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
      try{await post('retry_crm_user_task',{task_id:id,version:task.retry_version},controller.signal);feedback.textContent=t('Relance enregistrée en arrière-plan.');await load({reset:true,silent:true});feedback.textContent=t('Relance enregistrée en arrière-plan.');}
      catch(error){feedback.textContent=error.name==='AbortError'?t('Réponse incertaine : actualisez le suivi avant de réessayer.'):error.message;}
      finally{clearTimeout(timeout);retrying.delete(id);render();}
    });
    category.addEventListener('change',()=>{cursor=null;tasks.clear();list.replaceChildren();void load({reset:true});});
    document.addEventListener('visibilitychange',()=>{clearTimeout(timer);if(!document.hidden)void load({reset:true,silent:true});else request?.abort();});
    void load();
    return {load,close:()=>ui.close()};
  }

  /* ---------- Task-notification bell ---------- */
  function bell(button){
    const ui=headerPanel('next-task-inbox',t('Notifications des tâches'),button),root=ui.panel,q=selector=>root.querySelector(selector);
    root.innerHTML='<header class="next-header-panel-head"><div><h2>'+t('Notifications des tâches')+'</h2><p>'+t('Tâches qui vous sont attribuées')+'</p></div>'
      +'<button type="button" class="icon-button" data-inbox-refresh aria-label="'+t('Actualiser les notifications')+'" title="'+t('Actualiser')+'">'+icon('rotate-right')+'</button>'
      +'<button type="button" class="icon-button" data-inbox-close aria-label="'+t('Fermer les notifications')+'" title="'+t('Fermer')+'">'+icon('xmark')+'</button></header>'
      +'<p class="next-header-panel-feedback" data-inbox-status role="status" aria-live="polite"></p><ul class="next-inbox-list" data-inbox-list></ul>'
      +'<footer class="next-header-panel-foot"><button type="button" class="button" data-inbox-more hidden>'+t('Voir les suivantes')+'</button></footer>';
    const list=q('[data-inbox-list]'),status=q('[data-inbox-status]');let busy=false,before=0,more=false;const rows=new Map();
    async function load(operation='list',id=0,older=false){
      if(busy)return;busy=true;root.setAttribute('aria-busy','true');
      try{
        const data=await post('triplan_assignment_inbox',{operation,id:String(id),before:String(older?before:0)});
        if(!older)rows.clear();(data.rows||[]).forEach(row=>rows.set(row.id,row));before=data.before;more=data.has_more;
        list.innerHTML=[...rows.values()].map(row=>'<li data-inbox-row="'+row.id+'"><a href="'+esc(row.url)+'">'+esc(row.message)+'</a><small>'+esc(date(row.created_at))+'</small>'
          +'<button type="button" class="text-button" data-inbox-read="'+row.id+'" aria-label="'+t('Marquer comme lue : {message}',{message:esc(row.message)})+'">'+t('Marquer comme lue')+'</button></li>').join('');
        status.textContent=rows.size?'':t('Aucune notification non lue.');q('[data-inbox-more]').hidden=!more;
        badge(button,rows.size,more?'+':'');button.setAttribute('aria-label',rows.size?t('Notifications des tâches : {count} non lue(s)',{count:rows.size+(more?'+':'')}):t('Notifications des tâches'));
      }catch(error){status.textContent=error.message;}
      finally{busy=false;root.removeAttribute('aria-busy');}
    }
    button.addEventListener('click',()=>{if(ui.isOpen()){ui.close();return;}ui.open();q('[data-inbox-close]').focus({preventScroll:true});void load();});
    root.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target)return;
      if(target.hasAttribute('data-inbox-close'))return ui.close(true);
      if(target.hasAttribute('data-inbox-refresh'))return void load();
      if(target.hasAttribute('data-inbox-more'))return void load('list',0,true);
      if(target.dataset.inboxRead){const next=target.closest('li')?.nextElementSibling?.dataset.inboxRow;void load('read',Number(target.dataset.inboxRead)).then(()=>{(next&&q('[data-inbox-row="'+next+'"] a')||q('[data-inbox-close]')).focus({preventScroll:true});});}
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load();});
    setInterval(()=>{if(!document.hidden&&!ui.isOpen())void load();},60000);
    void load();
    return {load,close:()=>ui.close()};
  }

  /** Wires the header: « Mes tâches » for task-center roles, the bell for every CRM user. */
  function mount(next){
    if(options)return;options={confirm:spec=>window.CrmConfirm.open(spec),...next};
    const actions=document.querySelector('.crm-header .header-actions'),tasksButton=actions?.querySelector('.header-task');if(!actions)return;
    tasksButton?.querySelector('.notification-dot')?.remove();
    const bellButton=document.createElement('button');bellButton.type='button';bellButton.className='icon-button header-bell';bellButton.title=t('Notifications des tâches');bellButton.setAttribute('aria-label',t('Notifications des tâches'));bellButton.innerHTML='<i class="fa-solid fa-bell" aria-hidden="true"></i>';
    if(tasksButton)tasksButton.after(bellButton);else actions.prepend(bellButton);
    bell(bellButton);
    if(tasksButton){if(options.taskCenter)taskCenter(tasksButton);else tasksButton.remove();}
  }

  window.TriplanNextTaskCenter={mount};
})();
