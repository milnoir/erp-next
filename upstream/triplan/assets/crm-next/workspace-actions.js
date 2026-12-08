/* Anchored record actions and revision inspection. Business writes stay behind editor guards. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const node = (tag, text, className) => {const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(className)element.className=className;return element;};
  const icon = (name, brand=false) => {const element=node('i',undefined,(brand?'fa-brands':'fa-solid')+' fa-'+name);element.setAttribute('aria-hidden','true');return element;};
  const rows = value => Array.isArray(value)?value:[];
  const eventNames = {created:t('Création'),updated:t('Modification'),concurrent:t('Modifications simultanées'),trashed:t('Mise à la corbeille'),untrashed:t('Sortie de la corbeille'),deleted:t('Suppression'),restored:t('Restauration de champs')};
  let closeActiveMenu=()=>{};
  async function request(action, values={}, claims, settings={}) {
    const config=window.TriplanNextConfig||{};
    if(!config.ajaxUrl||!(settings.nonce||config.nonce))throw Error(t('Session indisponible. Rechargez la page.'));
    const url=new URL(config.ajaxUrl,location.href);if(url.origin!==location.origin)throw Error(t('Cette action doit rester dans cet environnement.'));
    const body=new URLSearchParams({action,nonce:settings.nonce||config.nonce,...values});if(claims)body.set('_crm_presence',JSON.stringify(claims));
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),settings.timeout||60000),cancel=()=>controller.abort();
    if(settings.signal?.aborted)controller.abort();else settings.signal?.addEventListener('abort',cancel,{once:true});
    try {
      const response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:controller.signal});
      let result;try{result=await response.json();}catch{throw Error(t('Réponse invalide ou session expirée. Rechargez la page.'));}
      if(!response.ok||result?.success!==true)throw Object.assign(Error(result?.data?.message||([401,403].includes(response.status)?t('Accès refusé ou session expirée.'):t('Action non confirmée.'))),{status:response.status,code:result?.data?.code,data:result?.data,confirmed:response.status<500&&result?.success===false});
      if(!result.data||typeof result.data!=='object')throw Error(t('Réponse du serveur incomplète.'));
      return result.data;
    }finally{clearTimeout(timer);settings.signal?.removeEventListener('abort',cancel);}
  }
  function mount(host, initial, options={}) {
    let record=initial,busy=false,destroyed=false,menu=null,submenu=null,menuAnchor=null,menuPoint=null,submenuAnchor=null,dialog=null,historyAbort=null,restoreUncertain=false,syncHistory=()=>{};
    const kind=options.kind||initial.kind||'lead',uncertain=new Set(),transport=options.request||request;
    const menuId='next-record-actions-'+kind+'-'+Number(record.id),historyId='next-revisions-'+kind+'-'+Number(record.id);
    const allowed=()=>window.TriplanNextConfig?.canManageRecords===true;
    const historyAllowed=()=>window.TriplanNextConfig?.canViewRevisions===true;
    const raw=()=>record.raw||record.editData||{};
    const trashed=()=>record.trashed||raw().post_status==='trash';
    const notify=(text,tone='info')=>options.notify?.(text,tone);
    const confirm=(title,text)=>options.confirm?.(title,text)??Promise.resolve(window.confirm(title+(text?'\n\n'+text:'')));
    const changed=()=>options.onChange?.(api);
    const action=(key,label,glyph,extra={})=>({action:key,label,icon:glyph,disabled:busy||uncertain.has(key),...extra});
    function items() {
      if(options.items)return options.items(record);
      const result=[];
      if(allowed()&&kind==='lead'&&!trashed()) {
        for(const channel of ['email','whatsapp']) {
          if(window.TriplanNextConfig?.recordActions?.[kind+'.'+channel]===false)continue;
          const children=rows(raw()['available_'+channel+'_actions']).filter(item=>typeof item.key==='string'&&item.key).map(item=>{
            const key=channel+':'+item.key;return action(key,uncertain.has(key)?t('{label} — à vérifier',{label:String(item.label||item.key)}):String(item.label||item.key),channel==='email'?'envelope':'whatsapp',{channel});
          });
          if(children.length)result.push(action(channel,channel==='email'?'Email':'WhatsApp',channel==='email'?'envelope':'whatsapp',{children}));
        }
        if(raw().can_recover_google_sheet_row===true)result.push(action('sheet',t('Récupérer la ligne Google Sheets'),'table'));
      }
      if(historyAllowed()&&['lead','contact','evaluation'].includes(kind))result.push(action('revisions',t('Voir les révisions'),'clock-rotate-left'));
      if(allowed()&&['lead','contact'].includes(kind))result.push(action(trashed()?'restore':'trash',trashed()?t('Restaurer'):t('Mettre à la corbeille'),trashed()?'trash-arrow-up':'trash-can',{tone:trashed()?'default':'danger'}));
      const visible=result.filter(item=>window.TriplanNextConfig?.recordActions?.[kind+'.'+item.action]!==false);
      return visible.length?visible:[action('none',t('Actions non autorisées'),'lock',{disabled:true})];
    }
    const findEntry=key=>items().flatMap(item=>item.children||[item]).find(item=>item.action===key);
    async function run(key) {
      const entry=findEntry(key);if(!entry||entry.disabled||destroyed||busy)return;
      if(options.run)return options.run(key,record);
      if(key==='revisions')return revisions();
      if(typeof options.guardedAction!=='function'){notify(t('Cette fiche ne peut pas être modifiée.'),'error');return;}
      if(['trash','restore'].includes(key)&&options.canRemove?.()===false){notify(t('Terminez ou effacez les brouillons de commentaire et de paiement avant de retirer cette fiche.'),'error');return;}
      const id=Number(record.id),label=(kind==='lead'?t('Lead'):t('Contact'))+' #'+id;
      let endpoint,values,title,description,refresh=true;
      if(key==='trash'||key==='restore') {
        title=key==='trash'?t('Mettre à la corbeille {label} ?',{label}):t('Restaurer {label} ?',{label});description=key==='trash'?t('La fiche pourra être restaurée depuis la corbeille.'):t('La fiche sera de nouveau disponible.');
        if(kind==='lead')description+=' '+t('Cette action concerne uniquement ce lead, pas ses réservations liées.');
        endpoint=kind==='lead'?'delete_lead':key==='trash'?'delete_contact':'restore_contact';values=kind==='lead'?{lead_id:id,operation:key,action_scope:'single'}:{contact_id:id};refresh=false;
      } else if(key==='sheet') {
        endpoint='recover_google_sheet_row';values={lead_id:id};title=t('Récupérer la ligne Google Sheets ?');
        description=t('{label} : les cellules gérées par le CRM seront remplacées par les valeurs enregistrées. Les formules et colonnes non gérées seront conservées. Une ligne absente sera recréée. Aucun email ni événement publicitaire ne sera renvoyé.',{label});
      } else {
        const separator=key.indexOf(':'),channel=key.slice(0,separator),selected=key.slice(separator+1);if(!['email','whatsapp'].includes(channel)||!selected)return;
        endpoint='resend_lead_'+channel;values={lead_id:id,[channel+'_action']:selected};title=t('Envoyer {channel} · {label} ?',{channel:channel==='email'?'Email':'WhatsApp',label:entry.label});
        description=t('Cette action envoie un message pour {label} ({name}). Elle ne peut pas être annulée.',{label,name:record.name||t('contact')});
      }
      let dispatched=false;busy=true;changed();
      try {
        if(!(await confirm(title,description))||destroyed)return;
        if(!allowed()||!findEntry(key))throw Error(t('Cette action n’est plus disponible.'));
        const result=await options.guardedAction(claims=>{dispatched=true;return transport(endpoint,values,claims);},{refresh});if(destroyed)return;
        notify(result?.message||(key==='trash'?t('Fiche mise à la corbeille.'):key==='restore'?t('Fiche restaurée.'):t('Action confirmée.')),result?.queued?'info':'success');
        if(key==='trash'||key==='restore')await options.onRemoved?.(record,key,result);
      }catch(error){
        if(dispatched&&!error.confirmed&&(key.startsWith('email:')||key.startsWith('whatsapp:')))uncertain.add(key);
        notify(error.saved?error.message:error.confirmed?error.message:error.message+(uncertain.has(key)?' '+t('Consultez le journal des messages avant tout nouvel envoi.'):''),'error');
      }finally{busy=false;changed();}
    }
    function showPopover(element){element.hidden=false;if(element.showPopover)element.showPopover();}
    function hidePopover(element){if(!element)return;try{element.hidePopover?.();}catch{}element.remove();}
    function closeSubmenu(restore=false){const trigger=submenuAnchor;hidePopover(submenu);submenu=null;submenuAnchor=null;trigger?.setAttribute('aria-expanded','false');if(restore&&trigger?.isConnected)trigger.focus();}
    function closeMenu(restore=false){const hadMenu=!!menu,trigger=menuAnchor;closeSubmenu();hidePopover(menu);menu=null;menuAnchor=null;trigger?.setAttribute('aria-expanded','false');document.removeEventListener('pointerdown',outsideMenu,true);document.removeEventListener('focusin',outsideFocus);window.removeEventListener('resize',menuResize);document.removeEventListener('scroll',outsideScroll,true);if(restore&&trigger?.isConnected)trigger.focus();if(hadMenu)options.onClose?.();}
    function outsideMenu(event){if(menu&&!menu.contains(event.target)&&!menuAnchor?.contains(event.target))closeMenu();}
    function outsideFocus(event){if(menu&&!menu.contains(event.target)&&!menuAnchor?.contains(event.target))closeMenu();}
    function outsideScroll(event){if(menu&&!menu.contains(event.target))closeMenu();}
    function menuResize(){closeMenu(true);}
    function positionMenu(element,anchor,child=false){
      if(child)element.dataset.compact=String(innerWidth<600);
      const margin=8,rect=anchor.getBoundingClientRect(),bounds=element.getBoundingClientRect(),width=bounds.width||238,height=bounds.height||100;
      let left=rect.right-width,top=rect.bottom+5;
      if(!child&&menuPoint){left=menuPoint.x;top=menuPoint.y;}
      if(child){const compact=innerWidth<600;element.dataset.compact=String(compact);if(compact){const parent=menu.getBoundingClientRect();left=parent.left;top=parent.top;}else{left=rect.right+5;if(left+width>innerWidth-margin)left=rect.left-width-5;top=rect.top;}}
      if(top+height>innerHeight-margin)top=child?innerHeight-height-margin:rect.top-height-5;
      element.style.left=Math.max(margin,Math.min(left,innerWidth-width-margin))+'px';element.style.top=Math.max(margin,top)+'px';
    }
    function menuKeys(event,scope){
      const control=event.target.closest('[data-next-menu-item]');if(!control)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(scope===submenu)closeSubmenu(true);else closeMenu(true);return;}
      if(event.key==='Tab'){closeMenu(true);return;}
      if(event.key==='ArrowLeft'&&scope===submenu){event.preventDefault();event.stopPropagation();closeSubmenu(true);return;}
      if(event.key==='ArrowRight'&&control.dataset.nextGroup){event.preventDefault();openSubmenu(control,true);return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();const controls=[...scope.children].filter(item=>item.matches('button:not(:disabled)')),index=controls.indexOf(document.activeElement);
      controls[event.key==='Home'?0:event.key==='End'?controls.length-1:(index+(event.key==='ArrowUp'?-1:1)+controls.length)%controls.length]?.focus();
    }
    function menuButton(item){
      const control=node('button',undefined,'next-menu-item');control.type='button';control.tabIndex=-1;control.setAttribute('role','menuitem');control.dataset.nextMenuItem=item.action;control.disabled=!!item.disabled;
      control.append(icon(item.icon,item.icon==='whatsapp'),node('span',item.label));if(item.tone==='danger')control.classList.add('is-danger');
      if(item.children){control.dataset.nextGroup=item.action;control.setAttribute('aria-haspopup','menu');control.setAttribute('aria-expanded','false');const arrow=icon('chevron-right');arrow.classList.add('next-submenu-arrow');control.append(arrow);control.onclick=()=>submenuAnchor===control?closeSubmenu(true):openSubmenu(control,true);control.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'&&window.matchMedia?.('(hover: hover)').matches)openSubmenu(control,false);});}
      else{control.onclick=()=>{closeMenu(true);void run(item.action);};control.addEventListener('pointerenter',()=>{if(control.parentElement===menu)closeSubmenu();});}
      return control;
    }
    function openSubmenu(trigger,focus){
      const item=items().find(row=>row.action===trigger.dataset.nextGroup);if(!item?.children||item.disabled)return;
      if(submenuAnchor===trigger){if(focus)submenu.querySelector('button:not(:disabled):not(.next-submenu-back)')?.focus();return;}
      closeSubmenu();submenuAnchor=trigger;submenu=node('div',undefined,'record-actions-menu next-record-submenu');submenu.id=menuId+'-'+item.action;submenu.setAttribute('popover','manual');submenu.setAttribute('role','menu');submenu.setAttribute('aria-label',item.label);menu.append(submenu);
      const back=menuButton({action:'back',label:item.label,icon:'chevron-left'});back.classList.add('next-submenu-back');back.onclick=()=>closeSubmenu(true);if(innerWidth<600)submenu.append(back);submenu.append(...item.children.map(menuButton));
      submenu.addEventListener('keydown',event=>menuKeys(event,submenu));trigger.setAttribute('aria-controls',submenu.id);trigger.setAttribute('aria-expanded','true');showPopover(submenu);positionMenu(submenu,trigger,true);
      window.PrototypeMotion?.animate?.(submenu,[{opacity:0,transform:'translateX(4px) scale(.98)'},{opacity:1,transform:'none'}],{duration:160});
      if(focus)[...submenu.children].find(item=>item.matches('button:not(:disabled)')&&!item.classList.contains('next-submenu-back'))?.focus({preventScroll:true});
    }
    function open(trigger,point=null){
      if(destroyed||!trigger)return;if(menu&&menuAnchor===trigger){closeMenu(true);return;}
      menuPoint=point;
      closeActiveMenu();window.PrototypeRecords?.closeMenu?.();closeActiveMenu=closeMenu;menuAnchor=trigger;menu=node('div',undefined,'record-actions-menu next-record-menu');menu.id=menuId;menu.setAttribute('popover','auto');menu.setAttribute('role','menu');menu.setAttribute('aria-label',t('Actions de la fiche'));menu.append(...items().map(menuButton));document.body.append(menu);
      const opened=menu;menu.addEventListener('keydown',event=>{if(!submenu?.contains(event.target))menuKeys(event,menu);});menu.addEventListener('toggle',event=>{if(event.newState==='closed'&&menu===opened)closeMenu();});
      trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','true');showPopover(menu);positionMenu(menu,trigger);
      window.PrototypeMotion?.animate?.(menu,[{opacity:0,transform:'translateY(-3px) scale(.98)'},{opacity:1,transform:'none'}],{duration:160});menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      document.addEventListener('pointerdown',outsideMenu,true);document.addEventListener('focusin',outsideFocus);window.addEventListener('resize',menuResize);document.addEventListener('scroll',outsideScroll,true);
    }
    function timestamp(value){const raw=String(value||'');const normalized=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)?raw.replace(' ','T')+'Z':raw;const date=new Date(normalized);return Number.isNaN(date.getTime())?raw:date.toLocaleString(window.CrmNextI18n.intl);}
    async function revisions(){
      if(dialog||destroyed||!historyAllowed())return;
      const id=Number(record.id),opener=document.activeElement,section=node('dialog',undefined,'next-revisions-dialog');dialog=section;historyAbort=new AbortController();const signal=historyAbort.signal;
      section.setAttribute('aria-labelledby',historyId+'-title');const header=node('div',undefined,'dialog-header'),title=node('h2',t('Révisions · {record} #{id}',{record:{lead:t('Lead'),contact:t('Contact'),evaluation:t('Évaluation')}[kind]||t('Fiche'),id}));title.id=historyId+'-title';
      const close=node('button',undefined,'icon-button');close.type='button';close.setAttribute('aria-label',t('Fermer les révisions'));close.append(icon('xmark'));header.append(title,close);
      const status=node('p',t('Chargement des révisions…'),'next-revisions-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      const layout=node('div',undefined,'next-revisions-layout'),timeline=node('nav',undefined,'next-revisions-timeline');timeline.setAttribute('aria-label',t('Versions enregistrées'));
      const list=node('div',undefined,'next-revisions-list'),more=node('button',t('Versions précédentes'),'button soft');more.type='button';more.hidden=true;timeline.append(list,more);
      const content=node('section',undefined,'next-revision-content');content.tabIndex=-1;content.setAttribute('aria-label',t('Version historique en lecture seule'));layout.append(timeline,content);section.append(header,status,layout);document.body.append(section);
      let cursor=null,listSequence=0,versionSequence=0,loading=false,selected=null;const entries=new Map();
      const active=()=>!destroyed&&dialog===section&&!signal.aborted;
      const dismiss=()=>{if(dialog!==section)return;if(busy){announce(t('Attendez la fin de la restauration.'));return;}historyAbort.abort();dialog=null;syncHistory=()=>{};section.close();section.remove();if(opener?.isConnected)opener.focus();};close.onclick=dismiss;section.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
      section.addEventListener('close',()=>{if(dialog===section)dismiss();});
      const read=(operation,values={})=>{const nonce=window.TriplanNextConfig?.historyNonce;if(!nonce)throw Error(t('Session de consultation indisponible. Rechargez la page.'));return transport('triplan_object_history',{operation,object_id:id,object_type:kind,...values},undefined,{nonce,signal,readOnly:true});};
      function announce(message,error=false){status.textContent=message;status.classList.toggle('is-error',error);status.setAttribute('role',error?'alert':'status');status.hidden=!message;}
      function taskButton(label,callback,className='button soft'){const button=node('button',label,className);button.type='button';button.onclick=callback;return button;}
      function restoreReason(version){
        if(!historyAllowed()||!allowed())return t('Vous ne pouvez pas restaurer cette fiche.');
        if(version.deleted||version.can_restore!==true||trashed())return t('Cette version est disponible uniquement en consultation.');
        if(restoreUncertain)return t('Vérifiez la fiche actuelle avant une nouvelle restauration.');
        if(typeof options.guardedAction!=='function')return t('La restauration n’est pas raccordée pour cette fiche.');
        if(record.readOnly===true||options.canEdit?.()===false)return t('Enregistrez ou annulez vos modifications, puis reprenez la main sur la fiche.');
        if(options.canRemove?.()===false)return t('Terminez ou effacez les brouillons de commentaire et de paiement avant de restaurer.');
        return '';
      }
      function restoreControl(version,button,note,extra=()=>false){
        syncHistory=()=>{const reason=restoreReason(version);button.disabled=busy||!!reason||extra();note.textContent=reason;note.hidden=!reason;};syncHistory();
      }
      async function refreshCurrent(){
        if(busy||!active()||typeof options.refresh!=='function')return;
        busy=true;close.disabled=true;changed();announce(t('Actualisation de la fiche…'));
        try{await options.refresh();if(!active())return;if(options.canEdit?.()===false)throw Error(t('La fiche reste indisponible. Reprenez la main puis réessayez.'));restoreUncertain=false;busy=false;await load();}
        catch(error){if(active())announce(error.message,true);}
        finally{busy=false;close.disabled=false;syncHistory();changed();}
      }
      function recovery(){
        if(typeof options.refresh==='function')content.append(taskButton(t('Réessayer'),refreshCurrent));
      }
      async function preview(version){
        if(busy||!active())return;const reason=restoreReason(version);if(reason){announce(reason,true);return;}
        const sequence=++versionSequence;content.setAttribute('aria-busy','true');announce(t('Préparation de la restauration…'));
        try{
          const result=await read('preview',{version_id:version.id,side:'after'});if(!active()||sequence!==versionSequence)return;
          if(Number(result.object_id)!==id||Number(result.version_id)!==Number(version.id)||result.side!=='after'||typeof result.fingerprint!=='string'||!result.fingerprint||!result.changes||typeof result.changes!=='object'||(Array.isArray(result.changes)&&result.changes.length))throw Error(t('Aperçu de restauration invalide. Réessayez.'));
          const visible=new Set(version.fields.flatMap(field=>field.paths||[field.key]));
          const differences=Object.entries(result.changes).filter(([path])=>visible.has(path));
          if(differences.some(([,change])=>!change||typeof change!=='object'||typeof change.restorable!=='boolean'||typeof change.before_display!=='string'||typeof change.after_display!=='string'))throw Error(t('Comparaison de restauration incomplète. Réessayez.'));
          content.setAttribute('aria-label',t('Aperçu de restauration de la révision #{id}',{id:version.id}));content.replaceChildren();const head=node('header',undefined,'next-revision-header');head.append(node('h3',t('Restaurer la révision #{id}',{id:version.id})),node('p',t('Les champs sélectionnés remplaceront les valeurs actuelles et créeront une nouvelle révision.')));content.append(head);
          const fields=node('fieldset',undefined,'next-restore-fields');fields.append(node('legend',t('Champs à restaurer'),'sr-only'));const permitted=new Set();
          for(const [path,change] of differences.filter(([,change])=>change.restorable)){
            permitted.add(path);const row=node('div',undefined,'next-restore-field'),label=node('label'),input=node('input');input.type='checkbox';input.checked=true;input.value=path;input.dataset.revisionRestoreField='';label.append(input,node('strong',String(change.label||path)));
            const comparison=node('div',undefined,'next-restore-comparison');for(const [caption,value] of [[t('Actuellement'),change.before_display],[t('À restaurer'),change.after_display]]){const column=node('div');column.append(node('span',caption),node('pre',value,'next-revision-value'));comparison.append(column);}row.append(label,comparison);fields.append(row);
          }
          content.append(fields);const protectedFields=differences.filter(([,change])=>!change.restorable);
          if(protectedFields.length){const protectedList=node('details',undefined,'next-restore-protected');protectedList.append(node('summary',t('{count} champ(s) protégé(s)',{count:protectedFields.length})));for(const [path,change] of protectedFields)protectedList.append(node('p',t('{label} : {reason}',{label:String(change.label||path),reason:String(change.reason||t('Utilisez l’éditeur métier.'))})));content.append(protectedList);}
          if(!permitted.size)content.append(node('p',t('Aucun champ restaurable ne diffère de la fiche actuelle.'),'next-revision-empty'));
          const actions=node('div',undefined,'next-restore-actions'),cancel=taskButton(t('Annuler'),()=>{if(!busy){renderVersion(version);content.focus({preventScroll:true});}}),submit=taskButton(t('Confirmer la restauration'),()=>apply(version,result,fields,permitted),'button primary');
          submit.dataset.revisionRestoreConfirm='';const note=node('p',undefined,'next-revision-notice');actions.append(cancel,submit);content.append(note,actions);
          restoreControl(version,submit,note,()=>!fields.querySelector('input:checked'));fields.addEventListener('change',()=>syncHistory());announce('');content.scrollTop=0;content.focus({preventScroll:true});
        }catch(error){if(active()&&sequence===versionSequence)announce(error.message,true);}
        finally{if(active()&&sequence===versionSequence)content.removeAttribute('aria-busy');}
      }
      async function apply(version,preview,fields,permitted){
        if(busy||!active())return;const reason=restoreReason(version);if(reason){announce(reason,true);syncHistory();return;}
        const paths=[...fields.querySelectorAll('input:checked')].map(input=>input.value);if(!paths.length||paths.length>200||paths.some(path=>!permitted.has(path))){announce(t('Sélectionnez entre 1 et 200 champs proposés.'),true);return;}
        const nonce=window.TriplanNextConfig?.historyNonce;if(!nonce){announce(t('Session de restauration indisponible. Rechargez la page.'),true);return;}
        busy=true;changed();section.querySelectorAll('button,input').forEach(button=>button.disabled=true);announce(t('Restauration en cours…'));let dispatched=false;
        try{
          const result=await options.guardedAction(async claims=>{
            // Ownership is checked again by the editor and server; values only come from the stored version.
            if(!historyAllowed()||!allowed())throw Object.assign(Error(t('Accès refusé.')),{confirmed:true,status:403});
            dispatched=true;const saved=await transport('triplan_object_history',{operation:'restore',object_id:id,object_type:kind,version_id:version.id,side:'after',fingerprint:preview.fingerprint,paths:JSON.stringify(paths)},claims,{nonce});
            if(Number(saved.object_id)!==id||!Number.isSafeInteger(Number(saved.version_id))||Number(saved.version_id)<=0||Number(saved.restored_fields)!==paths.length)throw Object.assign(Error(t('Résultat de restauration incomplet. Vérifiez la fiche actuelle.')),{uncertain:true});
            return saved;
          },{refresh:true});
          if(!active())return;notify(t('{count} champ(s) restauré(s). Nouvelle révision #{id}.',{count:result.restored_fields,id:result.version_id}),'success');busy=false;dismiss();
        }catch(error){
          if(!active())return;restoreUncertain=dispatched&&(!error.confirmed||error.saved||error.uncertain);
          content.replaceChildren(node('p',error.saved?t('Restauration enregistrée. Actualisez la fiche avant de poursuivre.'):restoreUncertain?t('Résultat non confirmé. Vérifiez la fiche actuelle avant toute nouvelle restauration.'):t('La restauration n’a pas été effectuée. Actualisez la fiche pour préparer une nouvelle comparaison.'),'next-revision-notice'));recovery();announce(error.message,true);
        }finally{busy=false;if(active()){close.disabled=false;list.querySelectorAll('button').forEach(button=>button.disabled=false);more.disabled=false;content.querySelectorAll('button').forEach(button=>button.disabled=false);}changed();}
      }
      function renderVersion(version){
        content.setAttribute('aria-label',t('Version historique en lecture seule'));
        content.replaceChildren();const head=node('header',undefined,'next-revision-header');head.append(node('span',t('Lecture seule'),'next-revision-readonly'),node('h3',version.title||t('Version #{id}',{id:version.id})),node('p',t('Version #{id}',{id:version.id})+' · '+timestamp(version.created_at)+' · '+(version.actor_name||t('Auteur non renseigné'))));
        const source=entries.get(Number(version.id))?.source;if(source)head.append(node('p',source,'next-revision-source'));
        const restore=taskButton(t('Restaurer'),()=>preview(version)),note=node('p',undefined,'next-revision-notice');restore.dataset.revisionRestore='';restore.setAttribute('aria-label',t('Restaurer la révision #{id}',{id:version.id}));head.append(restore,note);restoreControl(version,restore,note);content.append(head);if(restoreUncertain)recovery();
        if(version.deleted)content.append(node('p',t('Fiche supprimée : état enregistré avant suppression.'),'next-revision-notice'));
        if(version.concurrent)content.append(node('p',t('Des modifications simultanées ont été détectées. Tous les changements ne sont pas nécessairement attribuables à cet utilisateur.'),'next-revision-notice'));
        const groups=new Map();for(const field of version.fields){const name=String(field.section||t('Attributs'));if(!groups.has(name))groups.set(name,[]);groups.get(name).push(field);}
        for(const [name,fields] of groups){const group=node('section',undefined,'next-revision-group');group.append(node('h4',name));
          for(const field of fields){const item=node('article',undefined,'next-revision-field'),heading=node('div',undefined,'next-revision-field-heading');heading.append(node('h5',String(field.label||field.key||t('Attribut'))));
            if(field.changed){item.classList.add('is-changed');heading.append(node('span',t('Modifié'),'next-revision-mark changed'));}if(field.different){item.classList.add('is-different');heading.append(node('span',t('Différent actuellement'),'next-revision-mark different'));}
            item.append(heading,node('pre',field.value==null?t('Valeur indisponible'):String(field.value),'next-revision-value'));
            for(const [flag,key,label] of [[field.changed,'previous_value',t('Avant cette révision')],[field.different,'current_value',t('Valeur actuelle')]])if(flag){const detail=node('details',undefined,'next-revision-comparison');detail.append(node('summary',label),node('pre',field[key]==null?t('Valeur indisponible'):String(field[key]),'next-revision-value'));item.append(detail);}
            group.append(item);
          }content.append(group);
        }
        if(!version.fields.length)content.append(node('p',t('Aucun attribut visible dans cette révision.'),'next-revision-empty'));
        content.scrollTop=0;
      }
      async function select(versionId,focus=false){
        if(busy)return;
        const sequence=++versionSequence;selected=Number(versionId);content.setAttribute('aria-busy','true');content.replaceChildren(node('p',t('Chargement de la version…'),'next-revision-empty'));
        list.querySelectorAll('button').forEach(button=>button.setAttribute('aria-current',String(Number(button.dataset.revisionId)===selected)));
        try{const version=await read('record_version',{version_id:versionId});if(!active()||sequence!==versionSequence)return;if(Number(version.object_id)!==id||version.object_type!==kind||Number(version.id)!==Number(versionId)||!Array.isArray(version.fields))throw Error(t('La version reçue ne correspond pas à cette fiche.'));renderVersion(version);announce('');if(focus)content.focus({preventScroll:true});}
        catch(error){if(!active()||sequence!==versionSequence)return;content.replaceChildren(node('p',error.message,'next-revision-empty'),taskButton(t('Réessayer'),()=>select(versionId,focus)));announce(error.message,true);}
        finally{if(active()&&sequence===versionSequence)content.removeAttribute('aria-busy');}
      }
      async function load(append=false){
        if(loading||!active())return;loading=true;const sequence=++listSequence,previousCursor=append?cursor:0;more.disabled=true;timeline.setAttribute('aria-busy','true');announce(t('Chargement des révisions…'));
        try{const data=await read('record_list',{cursor:previousCursor||0});if(!active()||sequence!==listSequence)return;
          if(!Array.isArray(data.items)||data.items.some(row=>!Number.isSafeInteger(Number(row.id))||Number(row.id)<=0||Number(row.object_id)!==id||row.object_type!==kind)|| (data.cursor!=null&&(!Number.isSafeInteger(Number(data.cursor))||Number(data.cursor)<=0||(previousCursor&&Number(data.cursor)>=previousCursor))))throw Error(t('Liste des révisions invalide. Réessayez.'));
          if(!append){list.replaceChildren();entries.clear();}
          for(const row of data.items){if(entries.has(Number(row.id)))continue;entries.set(Number(row.id),row);const entry=taskButton('',()=>select(row.id,false),'next-revision-entry');entry.dataset.revisionId=row.id;entry.setAttribute('aria-current',String(Number(row.id)===selected));entry.append(node('strong',row.is_current?t('Version #{id} · dernière enregistrée',{id:row.id}):t('Version #{id}',{id:row.id})),node('span',timestamp(row.created_at)+' · '+(row.actor_name||t('Auteur non renseigné'))),node('small',(eventNames[row.action]||row.action||t('Révision'))+' · '+t('{count} attribut(s) modifié(s)',{count:row.changed_count})));list.append(entry);}
          cursor=data.cursor==null?null:Number(data.cursor);more.hidden=!cursor;more.textContent=t('Versions précédentes');announce('');
          if(!entries.size){list.replaceChildren(node('p',cursor?t('Aucune modification visible sur cette page.'):t('Aucune révision enregistrée.'),'next-revision-empty'));content.replaceChildren(node('p',t('Les versions enregistrées apparaîtront ici.'),'next-revision-empty'));}
          if(!append&&entries.size)await select(entries.keys().next().value);
        }catch(error){if(active()&&sequence===listSequence){announce(error.message,true);more.hidden=false;more.textContent=t('Réessayer');more.dataset.retry=append?'append':'first';}}
        finally{if(active()&&sequence===listSequence){loading=false;more.disabled=false;timeline.removeAttribute('aria-busy');}}
      }
      more.onclick=()=>{const retry=more.dataset.retry;delete more.dataset.retry;void load(retry?retry==='append':true);};section.showModal();close.focus({preventScroll:true});await load();
    }
    const api={open,items,run,refreshMenu:()=>{if(menu){closeSubmenu();menu.replaceChildren(...items().map(menuButton));positionMenu(menu,menuAnchor);menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true});}},sync:next=>{if(Number(next.id)===Number(record.id)){const previous=JSON.stringify(items());record=next;syncHistory();if(menu&&previous!==JSON.stringify(items()))closeMenu();}},busy:()=>busy,hasDraft:()=>false,destroy:()=>{if(busy)return false;destroyed=true;closeMenu();historyAbort?.abort();const current=dialog;dialog=null;current?.close();current?.remove();return true;}};
    return api;
  }
  window.TriplanNextActions={mount,request};
})();
