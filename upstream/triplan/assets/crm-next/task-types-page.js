/* « Types de tâches » (#656): the classic catalogue on the shared collection table, with local data as Users and roles.
   Administrators only (configuration.task-types); each type opens in this page's tabs. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const root=document.querySelector('#task-types-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',q=selector=>root.querySelector(selector);
  const T=()=>window.CrmNextTaskTypeData,key='triplan-next-task-types:'+String(window.CrmNextConfig?.user?.id||'');
  let api,table,types=[],catalogue=null,active=false,wide=false,disposed=false,fetching=false,generation=0,request,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100,signature='';
  try{const saved=JSON.parse(sessionStorage.getItem(key)||'{}');zoom=Math.max(50,Math.min(150,Math.round((Number(saved.zoom)||100)/5)*5));}catch{}
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({zoom}));}catch{api?.notice(t('Préférences conservées en mémoire seulement.'));}};
  const events=new AbortController();
  const yesNo=row=>row.title_rule?.enabled?t('Oui'):t('Non'),status=row=>row.active?t('Actif'):t('Archivé');
  function columns(){
    const column=(name,title,display,value,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:t('Rechercher…')},filterValue:value,render:(cell,type,row)=>type==='display'?display(row):value(row),...extra});
    const choice=values=>({type:'multi-select',options:()=>Promise.resolve(values.map(value=>({value,label:value})))});
    return [
      column('name',t('Type'),row=>'<button type="button" class="table-contact-link task-table-title" data-type-open="'+esc(row.id)+'" data-admin-row-click-ignore title="'+esc(row.name)+'">'+T().glyph(row)+'<span class="task-table-title-text">'+esc(row.name)+'</span><i class="fa-solid fa-folder-open task-open-marker" aria-hidden="true"></i></button>',row=>row.name,{width:'240px'}),
      column('fields',t('Champs'),row=>esc(T().count(row)),row=>(row.fields||[]).length,{filterConfig:{type:'number'}}),
      column('object_types',t('Objets liés'),row=>esc(T().objects(row)),row=>T().objects(row)),
      column('title_rule',t('Titre automatique'),row=>yesNo(row),yesNo,{filterConfig:choice([t('Oui'),t('Non')])}),
      column('automation',t('Automatisation'),row=>esc(T().automation(row)),row=>T().automation(row),{filterConfig:choice([t('Aucune automatisation'),...(catalogue?.workflows.includes('capacity_increase')?[t('Augmenter la capacité des éditions')]:[])])}),
      column('active',t('Statut'),row=>T().state(row),status,{filterConfig:choice([t('Actif'),t('Archivé')])}),
      column('version',t('Version'),row=>esc(row.version),row=>row.version,{filterConfig:{type:'number'}})
    ];
  }
  root.innerHTML='<header class="list-header task-list-header task-type-list-header"><div class="task-type-collection-tools"><button type="button" class="pane-expand" data-action="view" aria-label="'+t('Agrandir la liste')+'" title="'+t('Agrandir la liste')+'">'+icon('expand')+'<span>'+t('Agrandir')+'</span></button><div class="table-tools" id="task-type-table-tools"></div><a class="icon-button" data-types-tasks-link href="'+esc((window.CrmNextConfig?.baseUrl||'/CRM/')+'tasks')+'" aria-label="'+t('Tâches')+'" title="'+t('Retour aux tâches')+'">'+icon('list-check')+'</a><button type="button" class="icon-button" data-type-create aria-label="'+t('Nouveau type')+'" title="'+t('Nouveau type')+'">'+icon('plus')+'</button></div></header><div class="data-block task-data-block task-type-data-block"><div class="task-load-error task-type-load-error" role="alert" hidden></div><div class="table-region" id="task-type-table-region"><div id="task-type-datatable"></div></div><div class="task-list" id="task-type-list" tabindex="-1" hidden></div></div><footer id="task-type-table-pagination"></footer>';
  function toolbar(){window.CrmNextCollectionTable.arrangeToolbar(q('.task-type-collection-tools'),{expand:'.pane-expand',tools:'#task-type-table-tools',extras:'[data-types-tasks-link],[data-type-create]'});}
  function highlight(){
    const ids=new Set(opened);
    root.querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;const current='task-type:'+row.id;node.classList.toggle('is-open',ids.has(current));node.classList.toggle('is-selected',current===selected);node.setAttribute('aria-current',String(current===selected));node.tabIndex=0;});
    q('#task-type-list').querySelectorAll('[data-type-row]').forEach(node=>{const current='task-type:'+node.dataset.typeRow;node.classList.toggle('is-open',ids.has(current));node.classList.toggle('is-selected',current===selected);node.setAttribute('aria-current',String(current===selected));});
  }
  function draw(){
    if(!table)return;
    if(!wide){const visible=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#task-type-list').innerHTML=visible.length?visible.map(row=>'<article class="task-list-row" data-type-row="'+esc(row.id)+'"><button type="button" class="task-list-open" data-type-open="'+esc(row.id)+'"><strong>'+T().glyph(row)+esc(row.name)+'<i class="fa-solid fa-folder-open task-open-marker" aria-hidden="true"></i></strong><span>'+esc(T().count(row))+' · '+t('Objets liés : {objects}',{objects:esc(T().objects(row))})+'</span><span>'+esc(T().automation(row))+(row.title_rule?.enabled?' · '+t('Titre automatique'):'')+'</span></button>'+T().state(row)+'</article>').join(''):window.CrmNextRecords.empty({title:t('Aucun type de tâche'),detail:t('Aucun résultat ne correspond aux filtres.'),action:null,glyph:'sliders'});}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);root.classList.toggle('task-table-view',wide);q('#task-type-table-region').hidden=!wide;q('#task-type-list').hidden=wide;q('#task-type-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  // Footer settings and zoom, as the other collection tables.
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.CrmNextControls.release(previous);previous.remove();}chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.CrmNextControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label',t('Zoom du tableau'));stepper.innerHTML='<button type="button" data-type-zoom="-5" aria-label="'+t('Réduire le zoom de 5 %')+'">'+icon('minus')+'</button><button type="button" data-type-zoom="reset" aria-label="'+t('Rétablir le zoom à 100 %')+'"></button><button type="button" data-type-zoom="5" aria-label="'+t('Augmenter le zoom de 5 %')+'">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-type-zoom="reset"]').textContent=t('{zoom} %',{zoom});stepper.querySelector('[data-type-zoom="-5"]').disabled=zoom<=50;stepper.querySelector('[data-type-zoom="5"]').disabled=zoom>=150;window.CrmNextControls.enhance(chrome.footer);
  }
  function refresh(){if(!table)return;table.currentData=types;const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(false);}
  function destroyTable(){table?.getDatatable()._triplanNextScrollbar?.destroy();window.CrmNextControls.release(q('#task-type-table-pagination'));table?.destroy?.();table=null;q('#task-type-datatable').replaceChildren();q('#task-type-table-tools').replaceChildren();q('#task-type-table-pagination').replaceChildren();q('#task-type-table-region').querySelectorAll('.table-scrollbar').forEach(node=>node.remove());}
  async function init(ticket=generation){
    await window.CrmNextCollectionTable.dependencies();if(disposed||!active||ticket!==generation)return;
    table=window.CrmNextTableFramework.mount({key:'crm-next-task-types',mode:'local',tableId:'task-types-workspace-table',hostSelector:'#task-type-datatable',container:root,data:types,columnPrefsKey:'nextTaskTypeCols',pageSizePrefsKey:'nextTaskTypePageSize',pageLength:20,rowIdPrefix:'task-type-',localDataSort:true,selectable:false,columns:columns(),onRowClick:row=>open(row.id),afterMount:(dt,element)=>{element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});
    const dt=table.getDatatable(),chrome=window.CrmNextTableChrome.mount(dt);q('#task-type-table-tools').append(chrome.toolbar);q('#task-type-table-pagination').append(chrome.footer);
    window.CrmNextCollectionTable.toolbar(chrome);window.CrmNextCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    dt.on('draw.taskTypesPage',()=>{footer(chrome);draw();});footer(chrome);window.CrmNextCollectionTable.zoom(dt,zoom);window.CrmNextTableReorder.mount(dt,root);window.CrmNextCollectionTable.scrollbar(dt,q('#task-type-table-region'));toolbar();draw();
  }
  function errorView(error){const host=q('.task-type-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||t('Types de tâches indisponibles.'))+'</span><button type="button" class="button" data-types-retry>'+t('Réessayer')+'</button>';}
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea,[contenteditable=true]')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open]');
    if(!active||disposed||quiet&&(fetching||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.task-type-load-error').hidden=true;
    releaseSkeleton=!quiet?window.CrmNextSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.task-type-data-block'):q('#task-type-list'),wide?(table?'table':'taskTypeTable'):'taskTypeList'):null;
    try{
      const next=await T().context({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const changed=JSON.stringify(next.types)!==signature;types=next.types;
      catalogue={field_kinds:next.config.field_kinds||{},relation_types:next.config.relation_types||{},type_icons:next.config.type_icons||{},workflows:next.config.workflows||[]};
      if(changed||!quiet||!table){signature=JSON.stringify(types);if(!table)await init(ticket);else refresh();}else highlight();
      if(ticket!==generation||!active||disposed)return false;api?.onTypes?.(types);return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')errorView(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function open(id){Promise.resolve(api.open(String(id))).catch(error=>api.notice(error.message));}
  // « Nouveau type » (#656, part 2): the classic builder's blank type, named here, then completed in its tab.
  // The whole definition goes to `type_save` with version 0 and a request key; an unconfirmed answer is replayed as sent.
  async function create(){
    if(!api||(!catalogue&&!(await reload())))return;
    const E=window.CrmNextTaskTypeEditor,draft=E.blank(catalogue),form=document.createElement('form');form.className='task-edit-form task-type-create';
    form.innerHTML='<div class="record-edit-state is-error task-edit-wide" data-type-create-error role="alert" hidden><span></span></div>'+E.form('identity',draft,{},{create:true})
      +'<p class="task-hint task-edit-wide">'+t('Ajoutez ensuite ses champs, objets liés, titre automatique et automatisation dans sa fiche.')+'</p>'
      +'<div class="dialog-actions task-edit-wide"><button type="button" class="button" data-type-create-cancel>'+t('Annuler')+'</button><button class="button primary" data-type-create-submit>'+t('Créer le type')+'</button></div>';
    api.modal(t('Nouveau type'),form);E.bind('identity',form,{},draft);form.querySelector('[name="title"]')?.focus();
    const dialog=form.closest('dialog'),feedback=form.querySelector('[data-type-create-error]'),submit=form.querySelector('[data-type-create-submit]'),cancel=form.querySelector('[data-type-create-cancel]');
    let pending=null,busy=false;
    const lock=()=>{form.querySelectorAll('input,select').forEach(node=>{node.disabled=busy||Boolean(pending);});submit.disabled=busy;cancel.disabled=busy;submit.setAttribute('aria-busy',String(busy));
      submit.textContent=busy?t('Création…'):pending?t('Réessayer sans doublon'):t('Créer le type');window.CrmNextControls?.enhance(form);};
    const show=(message='')=>{feedback.hidden=!message;feedback.querySelector('span').textContent=message;};
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;
      if(!pending){if(!form.reportValidity())return;pending={key:crypto.randomUUID(),payload:{...T().definition(draft),...E.capture('identity',form),active:true}};}
      busy=true;show();lock();
      try{const {record}=await T().save(pending.payload,pending.key);pending=null;busy=false;dialog?.close();api.notice(t('Type créé.'));await reload();open(record.id);}
      catch(error){if(error.confirmed)pending=null;busy=false;show(error.message);lock();}
    });
    cancel.addEventListener('click',()=>dialog?.close());
    // Closed after an unconfirmed answer: the list is read again, which shows whether the type was created.
    dialog?.addEventListener('close',()=>{if(pending){pending=null;void reload();}},{once:true});
  }
  function filters(){if(table)return window.CrmNextCollectionTable.filters(content=>api.modal(t('Filtres'),content),table.getDatatable());}
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-type-open')){event.stopPropagation();open(button.dataset.typeOpen);}
    if(button.hasAttribute('data-types-retry'))void reload();
    if(button.hasAttribute('data-type-create'))void create();
    if(button.hasAttribute('data-type-zoom')){zoom=button.dataset.typeZoom==='reset'?100:Math.max(50,Math.min(150,zoom+Number(button.dataset.typeZoom)));persist();window.CrmNextCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>table&&footer(table.getDatatable()._triplanChrome)),{signal:events.signal});
  window.CrmNextSkeleton.shapes.taskTypeTable=()=>window.CrmNextSkeleton.table(columns().map(column=>column.title));
  window.CrmNextSkeleton.shapes.taskTypeList=()=>'<div class="skeleton-list">'+Array.from({length:4},()=>'<div class="task-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:64%"></span><span class="skeleton-bar" style="width:48%"></span></div><span class="skeleton-bar skeleton-control" style="width:56px"></span></div>').join('')+'</div>';
  toolbar();
  window.CrmNextTaskTypesPage={
    mount(adapter){if(api)return;api=adapter;removeResize=window.CrmNextLayout.onResize(resize);},
    async activate(){active=true;resize();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,types:()=>types,
    selected(id,ids=[]){selected=id;opened=ids;if(active)highlight();},
    search(query){const term=String(query||'').toLocaleLowerCase();return types.filter(row=>[row.id,row.name].join(' ').toLocaleLowerCase().includes(term)).slice(0,8).map(row=>({...row,pipelineLabel:t('Type de tâche'),trip:T().count(row)}));},
    table:()=>table?.getDatatable(),row:node=>{const item=node?.closest('[data-type-row]');if(item)return types.find(row=>row.id===item.dataset.typeRow);return table?.getDatatable().row(node?.closest('tbody tr')).data();},
    hasPending:()=>false,hasDraft:()=>false,heartbeat:()=>reload({quiet:true}),
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();destroyTable();window.CrmNextControls.release(root);}
  };
})();
