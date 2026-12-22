/* « Tâches » (#655): the classic /CRM/tasks list on the shared collection table. View, type, priority,
   deadline, status, search, sort and pages go to TaskStore::listing() on the server, as on the classic page. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const root=document.querySelector('#tasks-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',data=()=>window.CrmNextTaskData;
  const SCOPES=[['mine',t('Mes tâches')],['all',t('Toutes les tâches accessibles')]],DUES=[['',t('Toutes')],['overdue',t('En retard')]];
  const SORTABLE=new Set(['id','title','type','status','priority','due_at','updated_at']);
  const key='triplan-next-tasks:'+String(window.CrmNextConfig?.user?.id||'');
  let api,table,initializing,config=null,active=false,disposed=false,wide=false,rows=[],counts={},selected=null,opened=[],request,generation=0,fetching=false,quiet=false,releaseLoading,removeResize;
  let filters={status:'',scope:'mine',type:'',priority:'',due:''},zoom=100;
  try{const saved=JSON.parse(sessionStorage.getItem(key)||'{}');for(const name of Object.keys(filters))if(typeof saved[name]==='string')filters[name]=saved[name];zoom=Math.max(50,Math.min(150,Math.round((Number(saved.zoom)||100)/5)*5));}catch{}
  if(!SCOPES.some(([value])=>value===filters.scope))filters.scope='mine';
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({...filters,zoom}));}catch{}};
  const events=new AbortController();
  // Same wording and date format as the classic list.
  const local=value=>value?new Date(value*1000).toLocaleString(window.CrmNextI18n.intl,{dateStyle:'short',timeStyle:'short'}):t('Sans échéance');
  const tone=status=>window.CrmNextTasks?.tones[status]||'';
  const statusLabel=status=>config?.statuses?.[status]||status;
  const typeLabel=type=>config?.types?.[type]||type;
  const typeIcon=type=>{const definition=config?.type_definitions?.[type];return definition?.icon&&/^fa-[a-z0-9-]+$/.test(definition.icon)?'<i class="fa-solid '+definition.icon+' task-type-icon" style="--task-type-color:'+esc(/^#[0-9a-f]{3,8}$/i.test(definition.color||'')?definition.color:'currentColor')+'" aria-hidden="true"></i>':'';};
  const badge=status=>'<span class="status-cell task-status '+tone(status)+'">'+esc(statusLabel(status))+'</span>';
  const priority=value=>'<span class="task-priority" data-priority="'+esc(value)+'">'+(['high','urgent'].includes(value)?icon('flag')+' ':'')+esc(config?.priorities?.[value]||value)+'</span>';
  const due=row=>'<span class="task-due'+(row.overdue?' is-overdue':'')+'">'+esc(local(row.due_at))+(row.overdue?' · '+t('En retard'):'')+'</span>';
  const names=row=>row.assignees.map(person=>person.name).join(', ');
  // What the application calls a task's items (hook taskItems); without it the list has no items column.
  const items=window.CrmNextHooks?.get('taskItems');
  function schema(){
    const column=(name,title,render,exportValue,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:SORTABLE.has(name),exportValue,render:(value,type,row)=>type==='display'?render(value,row):exportValue(row),...extra});
    return [
      column('id','ID',value=>'<span class="cell-copy-value">'+esc(value)+'<button type="button" class="copy-id" data-copy-lead-id="'+value+'" data-admin-row-click-ignore aria-label="'+t('Copier le numéro {id}',{id:value})+'">'+icon('copy')+'</button></span>',row=>row.id),
      column('title',t('Tâche'),(value,row)=>'<button type="button" class="table-contact-link task-table-title" data-task-open="'+row.id+'" data-admin-row-click-ignore title="'+esc(value)+'"><span class="task-table-title-text">'+esc(value)+'</span><i class="fa-solid fa-folder-open task-open-marker" aria-hidden="true"></i></button>',row=>row.title,{width:'260px'}),
      column('type',t('Type'),value=>typeIcon(value)+esc(typeLabel(value)),row=>typeLabel(row.type)),
      column('status',t('Statut'),value=>badge(value),row=>statusLabel(row.status)),
      column('priority',t('Priorité'),value=>priority(value),row=>config?.priorities?.[row.priority]||row.priority),
      column('assignees',t('Assignés'),(value,row)=>esc(names(row)||'—'),row=>names(row)),
      column('due_at',t('Échéance'),(value,row)=>due(row),row=>local(row.due_at)+(row.overdue?' · '+t('En retard'):'')),
      ...(items?.column?[column('progress',items.column,(value,row)=>row.progress.total?row.progress.resolved+' / '+row.progress.total:'—',row=>row.progress.total?row.progress.resolved+' / '+row.progress.total:'')]:[]),
      column('updated_at',t('Modifiée'),value=>esc(local(value)),row=>local(row.updated_at))
    ];
  }
  window.CrmNextSkeleton.shapes.taskTable=()=>window.CrmNextSkeleton.table(schema().map(column=>column.title));
  window.CrmNextSkeleton.shapes.taskList=()=>'<div class="skeleton-list">'+Array.from({length:7},()=>'<div class="task-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:54%"></span></div><span class="skeleton-bar skeleton-control" style="width:72px"></span></div>').join('')+'</div>';
  const pipeField=(name,caption)=>'<div class="crm-pipe-field" data-pipe-field="'+name+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="task-pipe-'+name+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="task-pipe-'+name+'" popover="auto" role="menu" aria-label="'+caption+'"></div></div>';
  const choices=(items,counted=false)=>items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span>'+(counted?'<span data-pipe-count>—</span>':'')+'</button>').join('');
  root.innerHTML='<header class="list-header task-list-header"><div class="task-pipeline crm-pipe-bar" data-lead-pipeline="tasks">'+pipeField('status',t('Statut'))+pipeField('scope',t('Vue'))+pipeField('type',t('Type'))+pipeField('priority',t('Priorité'))+pipeField('due',t('Échéance'))+'</div><div id="task-table-tools" class="table-tools"></div><button type="button" class="icon-button" data-task-settings aria-label="'+t('Demandes de capacité')+'" title="'+t('Qui peut demander de la capacité')+'" hidden>'+icon('gear')+'</button><a class="icon-button" data-task-types-link href="'+esc((window.CrmNextConfig?.baseUrl||'/CRM/')+'task-types')+'" aria-label="'+t('Types de tâches')+'" title="'+t('Gérer les types de tâches')+'" hidden>'+icon('sliders')+'</a><button type="button" class="icon-button" data-task-create aria-label="'+t('Créer une tâche')+'" title="'+t('Créer une tâche')+'" hidden>'+icon('plus')+'</button><button class="pane-expand" data-action="view" aria-label="'+t('Agrandir la liste')+'" title="'+t('Agrandir la liste')+'">'+icon('expand')+'<span>'+t('Agrandir')+'</span></button></header><div class="task-load-error" role="alert" hidden></div><div class="data-block task-data-block"><div id="task-table-region" class="table-region"><div id="task-datatable"></div></div><div id="task-list" class="task-list" tabindex="-1" hidden></div></div><footer id="task-table-pagination"></footer>';
  q('#task-pipe-scope').innerHTML=choices(SCOPES);q('#task-pipe-due').innerHTML=choices(DUES);
  window.CrmNextCollectionTable.arrangeToolbar(q('.task-list-header'),{expand:'.pane-expand',tools:'#task-table-tools',quick:'.task-pipeline',extras:'[data-task-settings],[data-task-types-link],[data-task-create]'});
  function menus(){
    q('#task-pipe-status').innerHTML=choices([['',t('Toutes')],...Object.entries(config?.statuses||{})],true);
    q('#task-pipe-type').innerHTML=choices([['',t('Tous')],...Object.entries(config?.types||{})]);
    q('#task-pipe-priority').innerHTML=choices([['',t('Toutes')],...Object.entries(config?.priorities||{})]);
    // A saved type or priority that no longer exists falls back to all, as an unknown classic select value.
    if(filters.type&&!Object.hasOwn(config?.types||{},filters.type))filters.type='';
    if(filters.priority&&!Object.hasOwn(config?.priorities||{},filters.priority))filters.priority='';
    if(filters.status&&!Object.hasOwn(config?.statuses||{},filters.status))filters.status='';
  }
  function syncPipeline(){
    const total=Object.values(counts).reduce((sum,value)=>sum+value,0);
    window.CrmNextPipelineDropdown.set(q('[data-pipe-field="status"]'),filters.status,{'':total,...Object.fromEntries(Object.keys(config?.statuses||{}).map(status=>[status,counts[status]||0]))});
    for(const name of ['scope','type','priority','due'])window.CrmNextPipelineDropdown.set(q('[data-pipe-field="'+name+'"]'),filters[name]);
  }
  function showError(error){const host=q('.task-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||t('Tâches indisponibles.'))+'</span><button type="button" class="button" data-task-retry>'+t('Réessayer')+'</button>';}
  function highlight(){const ids=new Set(opened.map(String)),focused=String(selected);
    q('#task-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row?.id)return;const key='task:'+row.id;node.classList.toggle('is-open',ids.has(key));node.classList.toggle('is-selected',key===focused);node.setAttribute('aria-current',String(key===focused));node.tabIndex=0;});
    q('#task-list').querySelectorAll('.task-list-row').forEach(node=>{const key='task:'+node.dataset.id;node.classList.toggle('is-open',ids.has(key));node.classList.toggle('is-selected',key===focused);node.setAttribute('aria-current',String(key===focused));});}
  function emptyState(){const narrowed=filters.status||filters.type||filters.priority||filters.due||table?.getDatatable().search();return window.CrmNextRecords.empty({title:narrowed?t('Aucune tâche ne correspond'):t('Aucune tâche'),detail:narrowed?t('Changez la recherche ou les filtres.'):filters.scope==='mine'?t('Aucune tâche ne vous concerne pour le moment.'):t('Aucune tâche accessible.'),action:null,glyph:'list-check'});}
  // The shared table hides its empty row; the wide table shows the same message as the cards, under the header.
  function tableEmpty(){const region=q('#task-table-region');let overlay=region.querySelector('.table-empty-state');
    if(!wide||rows.length||fetching){overlay?.remove();return;}
    if(!overlay){overlay=document.createElement('div');overlay.className='table-empty-state';region.append(overlay);}
    overlay.innerHTML=emptyState();overlay.style.top=(region.querySelector('thead')?.offsetHeight||42)+'px';}
  function draw(){tableEmpty();if(!wide)q('#task-list').innerHTML=rows.length?rows.map(row=>'<article class="task-list-row" data-id="'+row.id+'"><button type="button" class="task-list-open" data-task-open="'+row.id+'"><strong>'+esc(row.title)+'<i class="fa-solid fa-folder-open task-open-marker" aria-hidden="true"></i></strong><span>'+typeIcon(row.type)+esc(typeLabel(row.type))+' · '+priority(row.priority)+'</span><span>'+due(row)+(row.progress.total?' · '+esc(items?.count?.(row.progress)??t('{resolved} / {total} éléments',{resolved:row.progress.resolved,total:row.progress.total})):'')+'</span><span>'+esc(names(row)||t('Sans assigné'))+'</span></button>'+badge(row.status)+'</article>').join(''):emptyState();highlight();}
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#task-table-region').hidden=!wide;q('#task-list').hidden=wide;q('#task-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();draw();}}
  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.CrmNextControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.CrmNextControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label',t('Zoom du tableau'));stepper.innerHTML='<button type="button" data-task-zoom="-5" aria-label="'+t('Réduire le zoom de 5 %')+'">'+icon('minus')+'</button><button type="button" data-task-zoom="reset" aria-label="'+t('Rétablir le zoom à 100 %')+'"></button><button type="button" data-task-zoom="5" aria-label="'+t('Augmenter le zoom de 5 %')+'">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-task-zoom="reset"]').textContent=t('{value} %',{value:zoom});stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.CrmNextControls.enhance(chrome.footer);}
  // The classic list request: the service caps a page at 20, 50, 100 or 200 rows.
  function request_(input,dt){const sort=dt?._triplanSortState||{},column=SORTABLE.has(sort.col)&&['asc','desc'].includes(sort.dir)?sort.col:'';
    const length=[20,50,100,200].includes(Number(input.length))?Number(input.length):20;
    return {scope:filters.scope,type:filters.type,priority:filters.priority,overdue:filters.due==='overdue',status:filters.status,start:input.start||0,length,search:input.search?.value||'',sort:column||'updated_at',direction:column?sort.dir:'desc'};}
  async function loadRemote(input,callback){
    const ticket=++generation,silent=quiet;quiet=false;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;
    const dt=table?.getDatatable();releaseLoading?.();const clear=silent?null:window.CrmNextSkeleton.show(wide?q('#task-table-region'):q('#task-list'),wide?'table':'taskList');releaseLoading=clear;q('.task-load-error').hidden=true;root.setAttribute('aria-busy','true');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await data().list(request_(input,dt),{signal:request.signal});if(ticket!==generation||!active||disposed)return;
      rows=result.rows;counts=result.counts;syncPipeline();
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.payload;}
      callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.total});draw();
    }catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}
    finally{clear?.();if(ticket===generation){fetching=false;releaseLoading=null;root.removeAttribute('aria-busy');if(active&&!disposed)tableEmpty();}}
  }
  async function init(){await window.CrmNextCollectionTable.dependencies();if(disposed)return;table=window.CrmNextTableFramework.mount({key:'crm-next-tasks',mode:'server',tableId:'tasks-workspace-table',hostSelector:'#task-datatable',container:root,columnPrefsKey:'nextTasksCols',pageSizePrefsKey:'nextTasksPageSize',pageLength:20,rowIdPrefix:'task-',selectable:false,serverSort:true,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:t('Aucune tâche'),zeroRecords:t('Aucune tâche ne correspond')}},onRowClick:row=>open(row.id)});const dt=table.getDatatable(),chrome=window.CrmNextTableChrome.mount(dt);window.CrmNextCollectionTable.copyIds?.(dt._triplanTableElement);dt._triplanTableElement.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('tbody tr')){const row=dt.row(event.target).data();if(row?.id){event.preventDefault();open(row.id);}}},{signal:events.signal});dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#task-table-tools').append(chrome.toolbar);q('#task-table-pagination').append(chrome.footer);window.CrmNextCollectionTable.toolbar(chrome);window.CrmNextCollectionTable.capabilities(dt,{export:true});root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.taskPage',()=>{footer(chrome);draw();});footer(chrome);window.CrmNextCollectionTable.zoom(dt,zoom);window.CrmNextTableReorder.mount(dt,root);window.CrmNextCollectionTable.scrollbar(dt,q('#task-table-region'),{empty:false});window.CrmNextControls.enhance(root);}
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  // « Créer une tâche » (#655) needs an active type (CreationService::canCreate); the roles setting is for administrators
  // of an application that takes capacity requests (its `tasks.config` gives capacity_creators).
  function syncActions(){q('[data-task-create]').hidden=!(window.CrmNextConfig?.creationTypes?.task&&config?.create_types?.length&&api?.create);q('[data-task-settings]').hidden=!(config?.admin===true&&config.capacity_creators);q('[data-task-types-link]').hidden=config?.admin!==true;}
  // TaskModule `settings`: the roles, besides administrators, allowed to ask for more capacity (option triplan_task_capacity_creators).
  function settings(){
    if(config?.admin!==true||!config.capacity_creators)return;const form=document.createElement('form'),roles=Object.entries(config.roles||{}).filter(([role])=>role!=='administrator'),chosen=new Set(config.capacity_creators||[]);
    form.className='task-settings-form';form.innerHTML='<p class="task-settings-hint">'+t('Les administrateurs sont toujours autorisés. Les rôles cochés doivent aussi avoir la page Tâches dans leur menu CRM.')+'</p>'
      +'<fieldset class="next-create-choices task-settings-roles"><legend>'+t('Rôles autorisés')+'</legend>'+(roles.length?roles.map(([role,label])=>'<label class="next-create-choice"><input type="checkbox" name="capacity_creators" value="'+esc(role)+'"'+(chosen.has(role)?' checked':'')+'><span>'+esc(label)+'</span></label>').join(''):'<p class="task-settings-hint">'+t('Aucun autre rôle CRM.')+'</p>')+'</fieldset>'
      +'<p class="task-settings-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="button" data-task-settings-cancel>'+t('Annuler')+'</button><button class="button primary">'+t('Enregistrer')+'</button></div>';
    api.modal(t('Demandes de capacité'),form);const dialog=form.closest('dialog'),error=form.querySelector('.task-settings-error');
    form.querySelector('[data-task-settings-cancel]').addEventListener('click',()=>dialog?.close());
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(form.getAttribute('aria-busy')==='true')return;const controls=[...form.querySelectorAll('input,button')];
      form.setAttribute('aria-busy','true');controls.forEach(control=>{control.disabled=true;});error.hidden=true;
      try{const {data:result}=await data().call('settings',{capacity_creators:[...form.querySelectorAll('input:checked')].map(input=>input.value)},{},{write:true});
        // The answer is the full configuration: the shared copy follows it.
        Object.assign(config,result);syncActions();dialog?.close();api.notice(t('Rôles enregistrés.'));}
      catch(failure){error.textContent=failure.message;error.hidden=false;form.removeAttribute('aria-busy');controls.forEach(control=>{control.disabled=false;});}
    });
  }
  function invalidate(){generation++;request?.abort();fetching=false;releaseLoading?.();releaseLoading=null;root.removeAttribute('aria-busy');}
  async function reload({quiet:silent=false,reset=false}={}){if(!active||disposed||!table||silent&&(fetching||root.contains(document.activeElement)&&document.activeElement.matches('input')||root.querySelector('.crm-pipe-menu:popover-open')))return false;quiet=silent;table.getDatatable().ajax.reload(null,reset);return true;}
  async function activate(){active=true;resize();q('.task-load-error').hidden=true;const existed=!!table,clear=!table?window.CrmNextSkeleton.show(q('.task-data-block'),wide?'taskTable':'taskList'):null;
    try{config=await data().config();menus();syncPipeline();syncActions();initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}
    catch(error){showError(error);return false;}finally{clear?.();}}
  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const name=event.detail.group,value=String(event.detail.value||'');if(!Object.hasOwn(filters,name))return;
    filters[name]=name==='scope'?(SCOPES.some(([item])=>item===value)?value:'mine'):value;persist();syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});
  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-task-open')){event.stopPropagation();open(button.dataset.taskOpen);}
    if(button.hasAttribute('data-task-create'))api.create?.(button);
    if(button.hasAttribute('data-task-settings'))settings();
    if(button.hasAttribute('data-task-retry')){q('.task-load-error').hidden=true;void(table&&config?reload():activate());}
    if(button.hasAttribute('data-task-zoom')){zoom=button.dataset.taskZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.taskZoom)));persist();window.CrmNextCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.CrmNextTaskPage={mount(adapter){if(api)return;api=adapter;removeResize=window.CrmNextLayout.onResize(resize);},activate,reload,invalidate,config:()=>config,filters:()=>({...filters}),
    selected(value,keys=[]){selected=value;opened=keys;if(active)highlight();},
    // The shell search finds a task by its title among the accessible ones, as the list search.
    async search(query){config ||= await data().config();const result=await data().list({scope:'all',type:'',priority:'',overdue:false,status:'',start:0,length:20,search:String(query||''),sort:'updated_at',direction:'desc'});return result.rows.slice(0,8).map(row=>({...row,name:row.title,title:row.title,pipelineLabel:typeLabel(row.type),trip:statusLabel(row.status)+(row.overdue?' · '+t('En retard'):'')}));},
    focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},
    row:node=>{const item=node?.closest('.task-list-row');if(item)return rows.find(row=>String(row.id)===item.dataset.id);return table?.getDatatable().row(node?.closest('tbody tr')).data();},
    deactivate(){active=false;invalidate();return true;},hasPending:()=>false,hasDraft:()=>false,table:()=>table?.getDatatable(),
    destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();window.CrmNextControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
