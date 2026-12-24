/* Shared core (#1094): the record workspace. Open records sit in tabs; each tab opens, renders, saves, refreshes
   and closes through the kind spec registered with CrmNextHost.kind(): ensure, setup, load, loaded, render,
   rendered, mount, editor, editorLoaded, heartbeat, keep, dirty, busy, leave, guard, acted, saveScope, validate,
   confirmSave, create, headerMenu, actions, free, run (docs/crm-next-core.md describes each one).
   The application adds what the core cannot know with CrmNextWorkspace.extend(part) and mounts its page with
   CrmNextHost.start(); this file draws the navigation, the create menu, the home and pending pages, the row
   context menu and the click delegation. Module and application files reach the workspace through this object. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,config=window.CrmNextConfig||{},$=selector=>document.querySelector(selector);
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const empty=options=>window.CrmNextRecords.empty({action:null,...options});
  // Application parts (extend): a value setting takes the first part that defines it; a callback runs for every part.
  const parts=[];
  const setting=name=>{for(const part of parts)if(part[name]!==undefined)return part[name];};
  const each=(name,...args)=>{for(const part of parts)part[name]?.(...args);};
  const some=(name,...args)=>parts.some(part=>!!part[name]?.(...args));
  const kindOf=key=>host.kindOf(key),idOf=key=>host.idOf(key),specOf=key=>host.spec(host.kindOf(key));
  const workspaceShape=kind=>host.spec(kind)?.shape||'workspace';
  const ACCESS_DENIED='Vous n’avez pas accès à ce module.',accessDenied=Object.hasOwn(config.route?.query||{},'access_denied');
  let selected=null,opened=[],fullList=false,fullRecord=false,requestSequence=0,renderedKey=null,clearRecordLoading=()=>{},pendingModuleRender=false,currentNavKey='',pressing=false,pressRelease=0,routePage=null;
  const records=new Map(),scrollStates=new Map(),editors=new Map(),recordModules=new Map(),controlSnapshots=new Map(),recordRequests=new Map(),heartbeatAt=new Map();
  // One script cache for every module and the application: a script shared by two modules loads once.
  const script=host.scriptLoader({error:()=>setting('scriptError')||t('Module indisponible. Réessayez.')});
  const interacting=()=>pressing||some('interacting')||!!document.querySelector('dialog[open],.dropdown-menu.show,.daterangepicker.show-calendar[style*="display: block"]')||!!document.activeElement?.closest('#record-content input,#record-content textarea,#record-content select,#record-content [contenteditable="true"]');
  const currentEditor=()=>editors.get(selected);
  const currentRecord=()=>currentEditor()?.draft||records.get(selected);
  const openKey=key=>openRecord(idOf(key),kindOf(key));
  // Tabs of the account's groups (#1677) come back with the page and load on their first click: until then they sit in
  // the row (opened) and here with their saved name, but no page counts them as open records (live()).
  const dormant=new Map(),live=()=>dormant.size?opened.filter(key=>!dormant.has(key)):opened,groups=()=>window.CrmNextTabGroups;
  const kindLabel=key=>{const label=String(specOf(key)?.label||t('fiche'));return label.charAt(0).toLocaleUpperCase()+label.slice(1);};
  let fromRecord=false;
  const phone=()=>!!window.matchMedia?.('(max-width: 767px)')?.matches; // No tabs there, so no groups.
  function notify(message){host.notify(message);}
  function modal(title,content){host.modal(title,content);}
  function safeHref(value){return host.safeHref(value,config.baseUrl);}
  function confirmDiscard(callback){return host.confirmDiscard(callback);}
  function confirmAction(title,message){return host.confirm(title,message);}
  function unavailable(){notify(t('Action en cours de raccordement. Aucune modification enregistrée.'));}
  function createMenu(button){
    const choices=Object.entries(config.creationTypes||{}).map(([kind,value])=>({action:kind,label:value.label,icon:String(value.icon||'fa-plus').replace(/^fa-/, '')}));
    window.CrmNextRecords.openMenu(button,choices,kind=>openCreate(kind,button),{label:t('Créer')});
  }
  // A kind's create spec: target [page, query key] of its record, defaults, a ready()/load() pair for a composer
  // loaded on first use, url(url, result) for the page link, and created(result) before the new record opens.
  function openCreate(kind,button){
    if(!config.creationTypes?.[kind]){notify(t('Ce type de fiche ne peut pas être créé ici.'));return;}
    const create=host.spec(kind)?.create||{};
    if(create.ready&&!create.ready()){void create.load().then(()=>openCreate(kind,button)).catch(error=>notify(error.message));return;}
    void window.CrmCreate.open(kind,{defaults:create.defaults?.()||{},returnFocus:button,onCreated:async result=>{
      const id=Number(result?.id),target=create.target;
      if(!/^[1-9]\d*$/.test(String(result?.id))||!Number.isSafeInteger(id)||!target)throw Error(t('L’ouverture de la fiche créée est indisponible.'));
      if($('#split-layout').hidden){
        const href=safeHref(target[0]);if(!href)throw Error(t('Le lien de la fiche créée est indisponible.'));
        const url=new URL(href);url.searchParams.set(target[1],id);create.url?.(url,result);
        // A normal navigation keeps the dashboard/form beforeunload draft guards.
        location.assign(url.href);return;
      }
      const done=create.created?.(result);if(done?.then)await done;
      await openRecord(id,kind);
    }}).catch(error=>notify(error.message));
  }
  /** A saved menu action chosen in a header or mobile submenu; the trigger anchors any follow-up menu. */
  function runMenuAction(item,anchor){
    const target=String(item?.target||'');
    if(target==='toggle-nav'){window.CrmNextShell.toggleNav();activeNav();}
    else if(target==='logout')location.href=config.logoutUrl;
    else if(target==='create')createMenu(anchor);
    else if(target.startsWith('create:'))openCreate(target.slice(7),anchor);
  }
  // The application's navigation part: key(item) for saved menus, current() for the active key, matches(node) for the
  // active link, shell() for CrmNextShell.syncActive arguments; navAttributes(item) adds attributes to a link.
  const navKey=item=>setting('navigation')?.key?.(item)??(item.page||'');
  // Open submenus are account preferences (#1535), one per menu item id; merged menus may repeat an id.
  let navStates;
  function navState(item){
    if(!/^[\w-]{1,80}$/.test(item.id||''))return '';
    let state='open.'+item.id;while(navStates.has(state))state+='~';
    navStates.add(state);return ' data-nav-state="'+state+'"'+(window.CrmNextWorkspacePreferences?.get('navigation',state)?' open':'');
  }
  function navItem(item){
    const symbol='<i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i>';
    if(item.type==='submenu')return '<details class="nav-group"'+navState(item)+'><summary>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span><i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children">'+(item.children||[]).map(navItem).join('')+'</div></details>';
    if(item.href&&safeHref(item.href))return '<a class="nav-item" href="'+esc(safeHref(item.href))+'" data-next-page="'+esc(item.page||'')+'"'+(setting('navAttributes')?.(item)||'')+'>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span></a>';
    return '<button class="nav-item"'+(window.CrmNextMenuNav?.actionAttributes(item)||(item.target==='logout'?' data-action="logout"':''))+'>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span></button>';
  }
  function activeNav(){
    const nav=$('.expanded-nav');nav.querySelectorAll('.nav-selected,[aria-current]').forEach(node=>{node.classList.remove('nav-selected');node.removeAttribute('aria-current');});
    const navigation=setting('navigation');currentNavKey=navigation?.current?.()??config.route?.page??'';window.CrmNextMenuNav?.sync();
    const leaf=[...nav.querySelectorAll('[data-next-page]')].find(node=>navigation?.matches?navigation.matches(node):node.dataset.nextPage===config.route?.page);if(!leaf)return;
    leaf.setAttribute('aria-current','page');let target=leaf,parent=leaf.closest('details');
    while(parent){if(!parent.open)target=parent.querySelector('summary');parent=parent.parentElement.closest('details');}target.classList.add('nav-selected');
  }
  function navigation(){
    navStates=new Set();$('.expanded-nav').innerHTML=(config.navigation?.desktop||[]).map(navItem).join('');
    const groups=[...$('.expanded-nav').querySelectorAll(':scope > .nav-group')];
    $('.rail-nav').innerHTML=groups.map((group,index)=>{const heading=group.querySelector('summary');return '<button class="rail-button" data-rail="'+index+'" aria-label="'+esc(heading.textContent.trim())+'" title="'+esc(heading.textContent.trim())+'" aria-expanded="false" aria-controls="rail-menu">'+heading.querySelector('i').outerHTML+'</button>';}).join('');
    [...$('.expanded-nav').children].filter(node=>!node.matches('details')).forEach(node=>{const copy=node.cloneNode(true);copy.className='rail-button';copy.setAttribute('aria-label',node.textContent.trim());copy.title=node.textContent.trim();copy.querySelectorAll('span').forEach(span=>span.remove());$('.rail-nav').append(copy);});
    $('#app').removeAttribute('data-nav-pending');// Drawn: a page that fails to mount must not keep the menu hidden.
    $('.expanded-nav').querySelectorAll('details').forEach(group=>group.addEventListener('toggle',()=>{
      activeNav();if(group.dataset.navState)window.CrmNextWorkspacePreferences?.set('navigation',group.dataset.navState,group.open);
    }));
    $('.brand').href=config.baseUrl+'home';$('.prototype-mark').innerHTML='<span></span>'+esc(config.environment);
    $('.profile-copy').innerHTML=esc(config.user.name)+'<small>CRM</small>';
    document.querySelectorAll('.profile .avatar,.header-profile .avatar').forEach(node=>window.CrmNextAvatar?window.CrmNextAvatar.paint(node):node.textContent=config.user.initials);
    document.querySelectorAll('.profile,.header-profile').forEach(node=>node.setAttribute('aria-label',t('Compte {name}',{name:config.user.name})));
    document.querySelectorAll('.notification-dot,.nav-count').forEach(node=>node.remove());window.CrmNextShell.syncActive(...(setting('navigation')?.shell?.()||[config.route?.page]));activeNav();window.CrmNextShell.revealActive?.();
    window.CrmNextMenuNav?.mount({navigation:config.navigation||{},safeHref,key:navKey,current:()=>currentNavKey,run:runMenuAction});
    // Header tools must never stop the workspace from loading.
    for(const part of parts)if(part.header){try{part.header();}catch(error){console.error(error);}}
  }
  function rememberScroll(){if(renderedKey!=null)scrollStates.set(renderedKey,$('#record-scroll').scrollTop);}
  function syncSaveState(){
    const editor=currentEditor(),dirty=editor?.dirty();
    $('.save-bar').hidden=true;
    $('#save-state').textContent=!selected?'':editor?.state==='saving'?t('Enregistrement…'):editor?.busy?t('Chargement…'):editor?.error||editor?.optionsError|| (dirty?t('Modifications non enregistrées'):editor?.readOnly?t('Consultation'):t('À jour'));
    document.querySelectorAll('.save-actions button').forEach(button=>{button.disabled=!editor||editor.busy||(button.dataset.action!=='cancel'&&(editor.readOnly||!dirty||editor.conflicts.length>0||editor.optionsLoading));button.removeAttribute('title');});
    $('#cancel-edit').hidden=!dirty;
    document.querySelectorAll('[data-record-edit]').forEach(input=>{
      const disabled=Boolean(!editor||editor.readOnly||editor.busy);
      if(input.hasAttribute('data-lookup-managed'))input.dataset.lookupDisabled=String(disabled);
      input.disabled=disabled||input.tagName==='SELECT'&&!input.multiple&&window.matchMedia?.('(max-width: 767px)')?.matches&&(input.dataset.lookupLoading==='true'||!!input.dataset.lookupError);
    });
    each('sync',editor,dirty);
    for(const controller of Object.values(recordModules.get(selected)?.controllers||{}))controller?.syncLock?.();
  }
  function editorNotice(){
    const editor=currentEditor();if(!editor)return '';
    // The application names its fields and formats its values (part.conflicts: {label(field), value(value)}).
    const conflicts=setting('conflicts')||{},label=field=>conflicts.label?.(field)||field,value=item=>conflicts.value?conflicts.value(item):item;
    let body='';
    if(editor.readOnly&&editor.state!=='saving'){
      const owner=editor.ownership?.owner?.name||editor.ownership?.owner_name||'';
      const state=editor.error||({loading:t('Chargement des droits de modification…'),blocked:owner?t('{owner} modifie cette fiche.',{owner}):t('Cette fiche est en cours de modification.'),stale:t('La fiche a changé. Réconciliez vos modifications.'),conflict:t('Choisissez les valeurs à conserver.'),uncertain:t('Enregistrement effectué. Actualisez la fiche.'),offline:t('Connexion interrompue. Votre brouillon est conservé.'),forbidden:t('Vous ne pouvez pas modifier cette fiche.')}[editor.state]||t('Modification indisponible.'));
      body+='<div class="record-edit-state" data-state="locked" role="status"><span>'+esc(state)+'</span>'+(editor.state==='blocked'?'<button class="button" data-action="takeover">'+t('Prendre la main')+'</button>':['offline','stale','uncertain'].includes(editor.state)?'<button class="button" data-action="retry-editor">'+t('Réessayer')+'</button>':'')+'</div>';
    }
    if(editor.error&&!editor.readOnly)body+='<div class="record-edit-state" data-state="error" role="alert"><span>'+esc(editor.error)+'</span><button class="button" data-action="retry-editor">'+t('Réessayer')+'</button></div>';
    if(editor.conflicts.length)body+='<div class="record-conflicts">'+editor.conflicts.map(conflict=>'<div><strong>'+esc(label(conflict.field))+'</strong><span>'+esc(t('Votre valeur : {value}',{value:value(conflict.local)}))+'</span><span>'+esc(t('Valeur serveur : {value}',{value:value(conflict.server)}))+'</span><button class="button" data-resolve-field="'+esc(conflict.field)+'" data-choice="local">'+t('Garder ma valeur')+'</button><button class="button" data-resolve-field="'+esc(conflict.field)+'" data-choice="server">'+t('Utiliser la valeur serveur')+'</button></div>').join('')+'</div>';
    return body;
  }
  // A kind's keep(key), or keep: true for « while its record modules hold a draft », holds the record's re-render.
  function keeps(key){const keep=specOf(key)?.keep;return keep===true?moduleDirty(key):!!keep?.(key);}
  function attachEditor(key,record){
    if(editors.has(key))return editors.get(key);
    const kind=kindOf(key),api=host.spec(kind)?.editor?.()||{};
    const editor=window.CrmNextEditor.create(kind,record,api,{onHeartbeat:session=>refreshWorkspace(key,session),onChange:(session,reason)=>{
      if(!opened.includes(key))return;
      if(reason!=='field')records.set(key,{...session.record,detailsLoaded:true});
      if(keeps(key)){pendingModuleRender=true;recordModules.get(key)?.controllers[kind]?.sync?.({...session.draft,readOnly:session.readOnly||session.dirty()});syncSaveState();return;}
      if(selected===key){if(reason==='options'){const options=setting('options');if(options)options(session);else syncSaveState();}else if(reason==='field')syncSaveState();else if(['background','ownership'].includes(reason)&&interacting()){pendingModuleRender=true;each('background',key,session);syncSaveState();}else renderRecord();}
    }});
    editors.set(key,editor);return editor;
  }
  async function refreshWorkspace(key,editor){
    if(document.hidden||selected!==key||editor.busy||moduleBusy(key)||interacting())return;
    const now=Date.now();if(now-(heartbeatAt.get(key)||0)<30000&&editor.state!=='stale')return;
    heartbeatAt.set(key,now);
    // Reuse the lease heartbeat; no polling timer per block or background tab.
    await Promise.allSettled([editor.refresh?.(),...Object.values(recordModules.get(key)?.controllers||{}).map(controller=>controller.refresh?.())]);
    const spec=specOf(key);if(selected===key&&spec?.heartbeat&&!interacting())await spec.heartbeat(key);
    for(const part of parts)if(part.refreshed&&!interacting()){const done=part.refreshed(key);if(done?.then)await done;}
  }
  const moduleDirty=key=>(key===selected&&!!specOf(key)?.dirty?.(key))||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.hasDraft?.());
  const moduleBusy=key=>some('busy',key)||!!specOf(key)?.busy?.(key)||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.busy?.());
  const idle=()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}};
  // Moving a module host blurs its focused control; the record re-render puts the same node back.
  let moduleFocus=null;
  function detachModules(){
    const modules=recordModules.get(renderedKey);moduleFocus=null;if(!modules)return true;
    // The comments block refuses to move while it posts.
    if(modules.controllers.comments?.detach?.()===false)return false;
    const active=document.activeElement;
    for(const node of Object.values(modules.hosts))if(node.isConnected){if(active&&active!==node&&node.contains(active))moduleFocus={host:node,element:active};node.remove();}
    return true;
  }
  function reattachModule(placeholder,node){
    placeholder.replaceWith(node);const saved=moduleFocus;if(saved?.host!==node)return;moduleFocus=null;
    if(node.contains(saved.element)&&(!document.activeElement||document.activeElement===document.body))saved.element.focus({preventScroll:true});
  }
  // An action under the record's lease: the kind's guard() replaces it, its acted() refreshes what the result touched.
  async function guardedAction(key,callback,options){
    const spec=specOf(key);if(spec?.guard)return spec.guard(key,callback,options);
    const editor=editors.get(key);if(!editor)throw Error(t('Cette fiche est fermée.'));
    const result=await editor.runAction(callback,options);
    const done=spec?.acted?.(key,result,editor);if(done?.then)await done;
    return result;
  }
  // A kind's mount(record, api) places its record modules; api.attach() mounts one module the first time and moves
  // the same node back into each later render.
  function mountModules(key,record){
    let modules=recordModules.get(key);if(!modules){modules={hosts:{},controllers:{}};recordModules.set(key,modules);}
    const kind=kindOf(key);
    host.spec(kind)?.mount?.(record,{key,kind,modules,attach(name,selector,create,update){
      const placeholder=$('#record-content').querySelector(selector);if(!placeholder)return null;
      if(modules.hosts[name]){reattachModule(placeholder,modules.hosts[name]);update?.(modules.controllers[name]);}
      else{modules.hosts[name]=placeholder;modules.controllers[name]=create(placeholder);}
      return modules.controllers[name];
    }});
  }
  // A record saved under a new id (a created role) keeps its tab, scroll position and modules.
  function rekey(old,next){
    groups()?.rekey(old,next);records.set(next,records.get(old));records.delete(old);opened=opened.map(value=>value===old?next:value);if(selected===old)selected=next;if(renderedKey===old)renderedKey=next;
    if(scrollStates.has(old)){scrollStates.set(next,scrollStates.get(old));scrollStates.delete(old);}controlSnapshots.delete(old);recordModules.set(next,recordModules.get(old));recordModules.delete(old);
  }
  async function saveRecord(close=false,fields=null){
    const key=selected,editor=currentEditor();if(!editor||editor.readOnly||editor.busy||!editor.dirty())return;
    const spec=host.spec(editor.kind);
    if(spec?.validate?.(key,editor,fields)===false)return;
    if(parts.some(part=>part.validate?.(key,editor,fields)===false))return;
    // Required selects sit behind the shared picker, whose native bubble may not show: name the field.
    for(const input of $('#record-content').querySelectorAll('[data-record-edit]'))if((!fields||fields.includes(input.name.split('.')[0]))&&!input.reportValidity()){notify(t('Complétez « {field} » avant d’enregistrer.',{field:input.getAttribute('aria-label')||input.closest('label')?.childNodes[0]?.textContent?.trim()||t('ce champ')}));return;}
    let confirmed=spec?.confirmSave?.(key,editor,fields);if(confirmed?.then)confirmed=await confirmed;if(confirmed===false)return;
    try{
      const saved=await (fields?editor.saveFields(fields):editor.save());records.set(key,{...saved,detailsLoaded:true});
      for(const part of parts){const done=part.saving?.(key,saved,fields);if(done?.then)await done;}
      if(selected===key)renderRecord();each('saved',key,saved,fields);
      notify(t('Modifications enregistrées'));if(close)closeRecord(key);return true;
    }catch(error){notify(error.message);if(selected===key)renderRecord();}
  }
  function chrome({newKey=null}={}){
    opened=groups()?.arrange(opened)||opened;
    window.CrmNextLayout.workspaceState(fullList,opened.length>0,fullRecord);$('#app').classList.toggle('table-view',fullList||!opened.length);$('#app').classList.toggle('record-view',fullRecord&&!fullList&&!!selected);
    const tabsHost=$('#record-tabs'),existing=new Map([...tabsHost.querySelectorAll('.record-tab')].map(tab=>[tab.dataset.tabId,tab]));
    const reordered=[...existing].map(([key,tab])=>key+' '+(tab.closest('.tab-group')?.dataset.tabGroup||'')).join()!==opened.map(key=>key+' '+(groups()?.of(key)||'')).join();
    if(reordered)window.CrmNextTabs.cancel();
    const tabs=opened.map(key=>{
      const record=records.get(key),name=record?.name||dormant.get(key)||(dormant.has(key)?kindLabel(key)+' '+idOf(key):String(key)),trashed=record?.trashed||record?.statusSlug==='trash';
      let tab=existing.get(String(key));
      if(!tab){tab=document.createElement('div');tab.className='record-tab';tab.dataset.tabId=String(key);tab.innerHTML='<button data-open-key="'+key+'"></button><button class="icon-button" data-close="'+key+'">'+icon('xmark')+'</button>';}
      tab.classList.toggle('current',selected===key);tab.classList.toggle('is-trash',!!trashed);
      const primary=tab.firstElementChild,label=icon(specOf(key)?.icon||'file-lines')+' '+esc(name);
      if(primary.innerHTML!==label)primary.innerHTML=label;
      primary.setAttribute('aria-current',String(selected===key));primary.title=trashed?t('{name} · Corbeille · Glisser pour déplacer ou grouper',{name}):t('{name} · Glisser pour déplacer ou grouper',{name});
      tab.lastElementChild.setAttribute('aria-label',t('Fermer {name}',{name}));return tab;
    });
    if(groups())groups().render(opened,tabs,selected);
    else if(reordered){const scroll=tabsHost.scrollLeft;tabsHost.replaceChildren(...tabs);tabsHost.scrollLeft=scroll;}
    const index=opened.indexOf(selected);$('#position').textContent=index<0?'':(index+1)+' / '+opened.length;$('[data-action="previous"]').disabled=index<=0;$('[data-action="next"]').disabled=index<0||index>=opened.length-1;
    window.CrmNextTabs.sync?.({selected,newKey,onSelect:openKey,caption:kindLabel});
    document.querySelectorAll('[data-action="view"]').forEach(button=>{button.setAttribute('aria-pressed',String(fullList));button.disabled=!opened.length;});const enlarge=$('[data-action="record-view"]');enlarge.setAttribute('aria-pressed',String(fullRecord));enlarge.disabled=!selected;
    syncSaveState();$('#workspace').setAttribute('aria-label',t('Fiche {label}',{label:specOf(selected)?.label||''}));
    $('.mobile-workspace-head').innerHTML='<button class="icon-button" data-action="mobile-back" aria-label="'+esc(t('Retour à la liste'))+'">'+icon('chevron-left')+'</button><strong>'+esc(records.get(selected)?.name||t('Fiche'))+'</strong><button class="icon-button" data-close="'+selected+'" aria-label="'+esc(t('Fermer la fiche'))+'">'+icon('xmark')+'</button>';
    each('selected',selected,live());activeNav();
    groups()?.save(key=>dormant.get(key)??(records.get(key)?.detailsLoaded?records.get(key).name:''));
  }
  function renderRecord(){
    if(renderedKey===selected&&(moduleBusy(selected)||keeps(selected))){pendingModuleRender=true;syncSaveState();return;}
    clearRecordLoading();rememberScroll();const record=currentRecord(),content=$('#record-content'),controlState=renderedKey===selected?window.CrmNextControls.capture?.(content):null;if(controlState?.length)controlSnapshots.set(selected,controlState);if(renderedKey!==selected)controlSnapshots.clear();if(!detachModules()){pendingModuleRender=true;return;}window.CrmNextControls.release(content);
    window.CrmNextResponsiveWorkspace?.detach();
    const loading=recordRequests.has(selected)&&!record?.detailsLoaded,kind=kindOf(selected),spec=host.spec(kind);
    content.innerHTML=loading?'':record?.detailsLoaded?editorNotice()+(spec?.render?.(record)??''):record?empty({title:t('Fiche non chargée'),detail:'',action:'retry-record',label:t('Charger la fiche'),glyph:'address-book'}):(setting('placeholder')?.()??empty({title:t('Choisissez une fiche'),detail:'',glyph:'address-book'}));
    renderedKey=loading?null:selected;if(loading)clearRecordLoading=window.CrmNextSkeleton.show(content,workspaceShape(kind));if(record?.detailsLoaded){mountModules(selected,record);spec?.rendered?.(record);}
    // headerMenu (true, or a function of the record): the heading gets « Autres actions », the row context menu of its kind.
    if(record?.detailsLoaded&&(typeof spec?.headerMenu==='function'?spec.headerMenu(record):spec?.headerMenu)){const heading=content.querySelector('.identity-top');if(heading&&!heading.querySelector('[data-context-header]')){const button=document.createElement('button');button.type='button';button.className='icon-button';button.dataset.contextHeader='';button.setAttribute('aria-label',t('Autres actions'));button.setAttribute('aria-haspopup','menu');button.innerHTML=icon('ellipsis');const key=selected;button.onclick=()=>window.CrmNextRowContextMenu.open({row:button,kind:kindOf(key),id:idOf(key)});(heading.querySelector('.identity-actions')||heading).append(button);}}
    window.CrmNextResponsiveWorkspace?.attach(content,{kind:record?.detailsLoaded?kind:null,recordKey:selected});
    syncSaveState();each('prepare',content,record,kind);window.CrmNextRecordActions.enhance(content);window.CrmNextControls.enhance(content);each('enhance',content,record,kind);if(controlSnapshots.has(selected)&&window.CrmNextControls.restore?.(content,controlSnapshots.get(selected)))controlSnapshots.delete(selected);$('#record-scroll').scrollTop=content.classList.contains('workspace-block-mode')?0:scrollStates.get(selected)||0;chrome();
  }
  // A kind's companions(record) names the records that open with it, as {name, tabs: [{id, name}]} with its own, in order
  // (#1687): one group of tabs, unloaded until their first click like those of a restored group.
  function gather(key,together,linked){
    if(!groups()||!(together?.tabs.length>1)||phone())return;
    const names=new Map(together.tabs.map(tab=>[host.keyOf(tab.id,kindOf(key)),tab.name]));if(!names.has(key))return;
    const run=groups().gather(key,[...names.keys()],together.name,linked);
    for(const item of run)if(!opened.includes(item))dormant.set(item,names.get(item));
    opened=opened.flatMap(item=>item===key&&run.length?run:run.includes(item)?[]:[item]);chrome({newKey:key});
  }
  async function openRecord(id,kind=host.defaultKind(),{reload=false}={}){
    if(moduleBusy(selected)){notify(t('Attendez la fin de l’action en cours.'));return;}
    // An application part may hold the switch (beforeOpen() returns false, or a promise of false).
    for(const part of parts){if(!part.beforeOpen)continue;let leave=part.beforeOpen();if(leave?.then)leave=await leave;if(leave===false)return;}
    const key=host.keyOf(id,kind),token=++requestSequence;rememberScroll();
    const previous=selected,previousIndex=opened.indexOf(previous),isNew=!opened.includes(key);
    const direction=isNew||opened.indexOf(key)>=previousIndex?1:-1;
    const reveal=()=>{if(previous!=null&&previous!==key)window.CrmNextMotion.animate($('#record-content'),[{opacity:.78,transform:'translateX('+direction*24+'px)'},{opacity:1,transform:'none'}],{duration:180});};
    const name=dormant.get(key);dormant.delete(key);groups()?.reveal(key);
    if(records.get(key)?.detailsLoaded&&!isNew&&!reload){const show=()=>{selected=key;fullList=false;renderRecord();};if(fullList)changeView(show);else show();reveal();return;}
    if(!records.has(key))records.set(key,{id:host.recordId(id,kind),name:name||t('Chargement…')});
    let clear,linked;const show=()=>{
      selected=key;if(isNew){opened.splice(previousIndex<0?opened.length:previousIndex+1,0,key);if(fromRecord)linked=groups()?.link(key,previous);}fullList=false;chrome({newKey:isNew?key:null});detachModules();window.CrmNextControls.release($('#record-content'));window.CrmNextResponsiveWorkspace?.detach();$('#record-content').replaceChildren();renderedKey=null;$('#record-scroll').scrollTop=0;
    clearRecordLoading();clear=window.CrmNextSkeleton.show($('#record-content'),workspaceShape(kind));clearRecordLoading=clear;recordRequests.set(key,token);
    };if(previous==null||fullList)changeView(show);else show();
    try{
      const spec=host.spec(kind);
      if(spec?.ensure)await spec.ensure();
      if(spec?.setup)await spec.setup();
      const record=await spec.load(id);if(!opened.includes(key)||recordRequests.get(key)!==token)return;record.detailsLoaded=true;records.set(key,record);spec.loaded?.(record);if(spec.editor){const editor=attachEditor(key,record);editor.load().then(()=>{spec.editorLoaded?.(key);}).catch(error=>{if(selected===key)notify(error.message);});}
      if(isNew)gather(key,spec.companions?.(record),linked);
      if(selected!==key)return;clear();renderRecord();
      reveal();
      if(document.documentElement.dataset.input==='keyboard')$('#record-name')?.focus({preventScroll:true});
    }catch(error){if(selected!==key||recordRequests.get(key)!==token)return;clearRecordLoading();$('#record-content').innerHTML=empty({title:t('Impossible d’ouvrir la fiche'),detail:error.message,action:'retry-record',label:t('Réessayer'),glyph:'circle-exclamation'});notify(error.message);}
    finally{if(recordRequests.get(key)===token)recordRequests.delete(key);clear();}
  }
  // The record the address names leaves it when it closes, so that a reload does not open it again (#1713). The page's
  // opens() tells which parameters name a record: those that open one on their own. The others stay, and the page's
  // closed(url) adds what only the record gave the server, such as the list shown. The page has a <base>, so the skip
  // link holds the whole address.
  function leaveAddress(key){
    const url=new URL(location.href),query=Object.fromEntries(url.searchParams),opens=values=>routePage?.opens?.(values);
    const alone=name=>opens({[name]:query[name]}),kind=opens(query),names=Object.keys(query).filter(alone);
    if(kind!==kindOf(key)||!names.some(name=>alone(name)===kind&&String(host.keyOf(query[name],kind))===String(key)))return;
    for(const name of names)url.searchParams.delete(name);
    routePage.closed?.(url);history.replaceState(history.state,'',url.href);
    const skip=$('.skip-link');skip.href=url.href.split('#')[0]+new URL(skip.href).hash;
  }
  function closeRecord(key,discard=false,animate=true){
    if(editors.get(key)?.busy||moduleBusy(key))return;if(!discard&&(editors.get(key)?.dirty()||moduleDirty(key)))return confirmDiscard(()=>closeRecord(key,true));const closingCurrent=selected===key;
    const group=groups()?.of(key),mates=()=>group?opened.filter(item=>groups().of(item)===group):[],place=mates().indexOf(key);
    const close=()=>{if(closingCurrent){if(specOf(key)?.leave?.(key)===false)return;++requestSequence;rememberScroll();}for(const controller of Object.values(recordModules.get(key)?.controllers||{}))controller?.destroy?.();recordModules.delete(key);window.CrmNextResponsiveWorkspace?.forget?.(key);controlSnapshots.delete(key);leaveAddress(key);each('forget',key);editors.get(key)?.release();editors.delete(key);records.delete(key);recordRequests.delete(key);scrollStates.delete(key);dormant.delete(key);opened=opened.filter(item=>item!==key);
      // The next record is one of the same group, the last one loaded, else the closest tab, which loads. Without a group,
      // the last one open; with none left, the list takes over.
      if(closingCurrent){
        const left=live(),run=mates(),next=run.filter(item=>!dormant.has(item)).at(-1),waiting=next==null?run[Math.min(place,run.length-1)]:null;
        selected=waiting!=null?null:next??left.at(-1)??null;if(selected==null&&waiting==null)fullList=opened.length>0;
        renderRecord();if(waiting!=null)void openKey(waiting);
      }else chrome();};
    if(animate&&closingCurrent&&live().length===1)changeView(close);else close();
  }
  // Several tabs at once, the current one last so that no other record shows in between.
  function closeRecords(keys){
    const run=()=>{for(const key of [...keys].sort((a,b)=>(a===selected)-(b===selected)))closeRecord(key,true,false);};
    const close=()=>{if(keys.some(key=>editors.get(key)?.busy||moduleBusy(key)))return;if(live().every(key=>keys.includes(key)))changeView(run);else run();};
    if(keys.some(key=>editors.get(key)?.dirty()||moduleDirty(key)))confirmDiscard(close);else close();
  }
  async function copy(value,button){
    if(value==null||value===''){notify(t('Valeur non renseignée'));return;}
    try{await window.CrmNextCopy.write(button,String(value));notify(t('Copié'));}catch{notify(t('Copie impossible. Réessayez.'));}
  }
  function changeView(change){window.CrmNextMotion.layout([$('.list-pane'),$('#workspace')],()=>{change();chrome();window.CrmNextLayout.refresh();});}
  // A kind's saveScope: the fields a [data-record-save-actions] block saves or cancels on its own.
  const scopeOf=button=>{const scope=host.spec(currentEditor()?.kind)?.saveScope;return scope&&button?.closest('[data-record-save-actions]')?scope:null;};
  function action(name,button){
    const record=currentRecord();
    switch(name){
      case 'toggle-nav':window.CrmNextShell.toggleNav();activeNav();return;
      case 'swap-panes':window.CrmNextLayout.swap();return;
      case 'view':changeView(()=>{fullList=!fullList;fullRecord=false;if(!selected)renderRecord();});return;
      case 'record-view':changeView(()=>{fullRecord=!fullRecord;fullList=false;});return;
      case 'restore-workspace':changeView(()=>{fullList=false;fullRecord=false;if(!selected)renderRecord();});return;
      case 'mobile-back':case 'back':fullList=true;chrome();return;
      case 'previous':case 'next':{const key=opened[opened.indexOf(selected)+(name==='next'?1:-1)];if(key!=null){each('step');openKey(key);}return;}
      case 'close-all':closeRecords([...opened]);return;
      case 'close-modal':$('#modal').close();return;
      case 'save':case 'save-close':void saveRecord(name==='save-close',scopeOf(button));return;
      case 'cancel':{const scope=scopeOf(button);if(scope)currentEditor().cancelFields(scope);else currentEditor()?.cancel();return;}
      case 'takeover':currentEditor()?.takeover().catch(error=>notify(error.message));return;
      case 'retry-editor':currentEditor()?.load().catch(error=>notify(error.message));return;
      case 'list-filters':Promise.resolve(setting('filters')?.()?.filters(body=>modal(t('Filtres'),body))).catch(error=>notify(error.message));return;
      case 'copy-id':if(record)copy(record.id,button);return;
      case 'retry-record':openRecord(idOf(selected),kindOf(selected),{reload:true});return;
      case 'create':createMenu(button);return;
      case 'menu-create':if(button.dataset.createType)openCreate(button.dataset.createType,button);else createMenu(button);return;
      case 'logout':location.href=config.logoutUrl;return;
    }
    // part.actions: {name: (button, record) => …} for the application's own data-action values.
    const handler=parts.find(part=>part.actions&&Object.hasOwn(part.actions,name))?.actions[name];
    if(handler)handler(button,record);else unavailable();
  }
  function click(event){
    const target=event.target.closest('button,a');if(!target)return;
    if(target.dataset.resolveField){currentEditor()?.resolve(target.dataset.resolveField,target.dataset.choice);return;}
    if(target.dataset.openKey){event.preventDefault();openKey(target.dataset.openKey);return;}
    if(target.dataset.close){const key=target.dataset.close;closeRecord(specOf(key)?.default?Number(key):key);return;}
    // part.click(target, event) returns true when it handled the click.
    for(const part of parts)if(part.click?.(target,event))return;
    if(target.hasAttribute('data-copy')){void copy(target.dataset.copy,target);return;}
    if(target.hasAttribute('data-record-copy-id')){void copy(target.dataset.recordCopyId,target);return;}
    if(target.dataset.previewPage){unavailable();return;}
    if(target.dataset.action){event.preventDefault();action(target.dataset.action,target);}
  }
  function listen(){
    document.addEventListener('click',click);
    // A primary pointer press holds re-renders until its click (#1516): the press blurs a focused field, and a held
    // update drawn before the release would take the pressed button off the page, so the browser would drop the click.
    // A press with no click releases them too: pointercancel, a context menu, the window losing focus, 1 s after
    // pointerup (a tap blurs after it), or 10 s after the press when no pointerup reaches the page (a native list).
    const released=delay=>{clearTimeout(pressRelease);pressRelease=setTimeout(()=>{pressing=false;idle();},delay);};
    document.addEventListener('pointerdown',event=>{if((event.button||0)!==0)return;pressing=true;released(10000);},true);
    document.addEventListener('pointerup',()=>{if(pressing)released(1000);},true);
    for(const type of ['click','pointercancel','contextmenu'])document.addEventListener(type,()=>{if(pressing)released(0);},true);
    window.addEventListener('blur',()=>{if(pressing)released(0);});
    document.addEventListener('focusout',()=>{queueMicrotask(idle);});
    document.addEventListener('close',()=>{queueMicrotask(idle);},true);
    document.addEventListener('crm:include-unavailable',event=>{if($('#record-content').contains(event.target))currentEditor()?.set('includeUnavailable',event.detail.value);});
    document.addEventListener('crm:lookup-retry',event=>{if($('#record-content').contains(event.target))currentEditor()?.loadOptions();});
    document.addEventListener('prototype:open-filters',()=>action('list-filters'));
    document.addEventListener('prototype:notice',event=>notify(event.detail));
    document.addEventListener('prototype:tabs-reorder',event=>{opened=event.detail;chrome();});
    // Opened from the record on screen, or from a menu or dialog it opened, a record joins its group; from the list,
    // the search or the menu it stays outside.
    const trace=event=>{const target=event.target;if(target instanceof Element&&!target.closest('dialog,[popover]'))fromRecord=!!target.closest('#record-content');};
    for(const type of ['pointerdown','focusin','click'])document.addEventListener(type,trace,true);
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]'))window.CrmNextRecords.closeMenu();});
    window.addEventListener('beforeunload',event=>{if(some('unsaved')||live().some(key=>moduleDirty(key)||moduleBusy(key))){event.preventDefault();event.returnValue='';}});
    window.addEventListener('pagehide',rememberScroll);
  }
  // A collection page's region in the list pane: the application's shell may already hold it.
  function region(name,id){
    let node=document.getElementById(id);
    if(!node){node=document.createElement('div');node.className='collection-page';node.dataset.collectionPage=name;node.id=id;node.hidden=true;$('.list-pane').append(node);}
    return node;
  }
  // No page of the route: a pending module (part.pending() may add a toolbar and a glyph).
  function pendingPage(){
    $('#split-layout').hidden=true;const page=$('#dashboards-page');page.hidden=false;page.setAttribute('aria-label',config.route.title);
    const pending=setting('pending')?.()||{};
    page.innerHTML='<header class="dashboard-toolbar page-toolbar">'+(pending.toolbar||'')+'</header><div class="dashboard-scroll"><section class="card">'+empty({title:config.route.title,detail:t('Ce module sera raccordé à ses données et actions dans cette nouvelle interface.'),glyph:pending.glyph||'layer-group'})+'</section></div>';
    window.CrmNextSegments.mount(page);$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=t('Aller au contenu');$('#global-search').disabled=true;activeNav();
  }
  // « Accueil » (#625), also where a refused page lands with `access_denied`; part.home() adds its links.
  function homePage(){
    $('#split-layout').hidden=true;const page=$('#dashboards-page');page.hidden=false;page.setAttribute('aria-label',t('Accueil'));$('#global-search').disabled=true;
    $('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=t('Aller au contenu');
    page.innerHTML='<div class="dashboard-scroll"><section class="card home-card" aria-labelledby="home-title">'
      +(accessDenied?'<p class="home-denied" role="alert">'+icon('triangle-exclamation')+'<span>'+esc(t(ACCESS_DENIED))+'</span></p>':'')
      +'<div class="empty-state"><span class="empty-symbol">'+icon('house')+'</span><h2 id="home-title">'+esc(t('Bienvenue dans votre espace CRM'))+'</h2><p>'+esc(t('Retrouvez vos modules dans le menu.'))+'</p>'
      +'<div class="home-actions">'+parts.map(part=>part.home?.()||'').join('')+'</div></div></section></div>';
    activeNav();
  }
  // Row context menu: « Ouvrir » and « Copier » for every kind, then the kind's actions(record, ref). An action listed in
  // config.recordActions as false is hidden, except open, copy, preview and the kind's free actions.
  async function contextRecord(ref,options={}){
    const spec=host.spec(ref.kind);if(spec?.ensure)await spec.ensure();
    return spec.load(ref.id,options);
  }
  async function contextItems(ref,options={}){
    const record=await contextRecord(ref,options),spec=host.spec(ref.kind),items=[{action:'open',label:t('Ouvrir la fiche'),icon:'folder-open'},{action:'copy',label:t('Copier l’identifiant'),icon:'copy'}];
    if(spec?.actions)items.push(...spec.actions(record,ref));
    const free=['open','copy','preview',...(spec?.free||[])];
    return items.filter(item=>free.includes(item.action)||config.recordActions?.[ref.kind+'.'+item.action]!==false);
  }
  async function runContext(ref,name){
    try{
      if(name==='retry'){window.CrmNextRowContextMenu.open(ref);return;}
      if(name==='copy'){await copy(ref.id,ref.row.querySelector('[data-record-copy-id],.copy-id,.table-copy')||null);return;}
      if(name==='preview'){const url=new URL(ref.previewUrl||'',location.href);if(!ref.previewUrl||!['http:','https:'].includes(url.protocol))throw Error(t('Aperçu indisponible.'));window.open(url.href,'_blank','noopener,noreferrer');return;}
      if(name==='open'){await openRecord(ref.id,ref.kind);return;}
      await openRecord(ref.id,ref.kind);
      const key=host.keyOf(ref.id,ref.kind);
      if(selected!==key||!records.get(key)?.detailsLoaded)return;
      // The kind runs its own actions on the open record: run({key, action, ref, record()}).
      const run=host.spec(ref.kind)?.run;if(!run)throw Error(t('Cette action n’est plus disponible.'));
      await run({key,action:name,ref,record:()=>contextRecord(ref),items:()=>contextItems(ref)});
    }catch(error){notify(error.message);}
  }
  function before(page){
    routePage=page;
    window.CrmCreate?.configure({confirm:spec=>window.CrmConfirm.open(spec),notify});
    host.bindModal();
    listen();
    document.querySelectorAll('[data-action="create"]').forEach(button=>{button.hidden=!Object.keys(config.creationTypes||{}).length;});
    navigation();each('boot');$('.page-title').textContent=config.route.title;$('.skip-link').href=location.href.split('#')[0]+(setting('skip')||'#workspace');
    syncSaveState();
    // A page's opens(query) names the kind its route opens in a tab: its loading skeleton shows right away.
    const kind=page?.opens?.(config.route.query||{});
    groups()?.connect({keys:()=>opened,set(keys){opened=keys;chrome();},close:closeRecords});
    // Phones show no tabs: their groups wait for a wider screen. The page starts on its list, or on the record it links to.
    if(!phone())for(const {key,name} of groups()?.restore(key=>String(host.keyOf(idOf(key),kindOf(key)))===key)||[]){
      const id=host.keyOf(idOf(key),kindOf(key));opened.push(id);dormant.set(id,name);fullList=!kind;
    }
    if(kind)clearRecordLoading=window.CrmNextSkeleton.show($('#record-content'),workspaceShape(kind));
  }
  function after(){
    // A refused page also lands on the dashboard (CrmAccess::deniedUrl()); home shows the notice in its card.
    if(accessDenied&&config.route.page!=='home')notify(t(ACCESS_DENIED));
    window.CrmNextRowContextMenu?.configure({items:contextItems,run:runContext,notice:notify});
    if(dormant.size)chrome();
    $('#app').removeAttribute('data-layout-pending');
  }
  host.page('home',{match:()=>config.route?.page==='home',mount:homePage});
  host.lifecycle({before,after,fallback:pendingPage});
  const api={
    extend(part){parts.push(part);return api;},setting,
    selected:()=>selected,opened:live,records,editors,modules:recordModules,
    open:openRecord,openKey,close:closeRecord,render:renderRecord,chrome,sync:syncSaveState,view:changeView,save:saveRecord,guarded:guardedAction,attach:attachEditor,
    editor:currentEditor,record:currentRecord,interacting,dirty:moduleDirty,busy:moduleBusy,
    defer(){pendingModuleRender=true;},pending:()=>pendingModuleRender,flush(){pendingModuleRender=false;renderRecord();},idle,clearLoading:()=>clearRecordLoading(),rekey,
    copy,notify,modal,confirm:confirmAction,discard:confirmDiscard,safeHref,unavailable,empty,script,style:name=>host.loadStyle(name),
    createMenu,create:openCreate,menuAction:runMenuAction,activeNav,action,region,
  };
  window.CrmNextWorkspace=api;
})();
