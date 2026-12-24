/* Tasks module (#655, #656, #1094): the task and task-type record kinds, the « Tâches » and « Types de tâches »
   pages, and « Mes tâches » with the task bell in the header, registered on the shared workspace. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.CrmNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,query=config.route?.query||{};
  let tasksTask,taskTypesTask,tasksReady=false,taskConfig={},heartbeat=0;
  // « Tâches » (#655): the list and record over the classic triplan_assignments endpoint.
  function ensureTasks(){
    return tasksTask ||= (async()=>{W.region('tasks','tasks-page');W.style('tasks.css');for(const name of ['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-page.js','task-create.js'])await W.script(name);window.CrmNextTaskPage.mount({open:id=>W.open(id,'task'),create:button=>W.create('task',button),modal:W.modal,notice:W.notify});tasksReady=true;})().catch(error=>{tasksTask=null;throw error;});
  }
  // « Types de tâches » (#656): the catalogue from the same endpoint; the type form renders the preview.
  function ensureTaskTypes(){
    return taskTypesTask ||= (async()=>{W.region('task-types','task-types-page');W.style('tasks.css');for(const name of ['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-types.js','task-type-editor.js','task-types-page.js'])await W.script(name);window.CrmNextTaskTypesPage.mount({open:id=>W.open(id,'task-type'),modal:W.modal,notice:W.notify,onTypes:syncTaskTypes});})().catch(error=>{taskTypesTask=null;throw error;});
  }
  // A type changed elsewhere repaints its open record; open sections keep their drafts (task-types.js).
  function syncTaskTypes(types){
    for(const key of W.opened()){if(host.kindOf(key)!=='task-type')continue;const fresh=types.find(type=>type.id===host.idOf(key)),current=W.records.get(key);if(!fresh||!current?.detailsLoaded||fresh.version===current.version)continue;W.records.set(key,{...fresh,detailsLoaded:true});W.modules.get(key)?.controllers.taskType?.sync?.(fresh);}
    W.chrome();
  }
  // Their one action, in « Autres actions ».
  const refreshing=controller=>({headerMenu:true,actions:()=>[{action:'refresh',label:t('Actualiser la fiche'),icon:'rotate-right'}],run:({key})=>W.modules.get(key)?.controllers[controller]?.refresh()});
  host.kind('task',{icon:'list-check',label:t('tâche'),shape:'contactWorkspace',...refreshing('task'),
    ensure:ensureTasks,setup:async()=>{taskConfig=await window.CrmNextTaskData.config();},
    load:(id,...rest)=>window.CrmNextTaskData.get(Number(id),...rest),render:record=>window.CrmNextTasks.render(record),keep:true,
    // A task's composer loads with the task scripts (#655).
    create:{ready:()=>tasksReady,load:ensureTasks,target:['tasks','task_id'],created:()=>{if(page==='tasks')void window.CrmNextTaskPage?.reload({quiet:true});}},
    // Tasks (#655) have no record lease: the record module guards its writes with the service's version.
    mount(record,api){
      const key=api.key;
      api.attach('task','.task-workspace',placeholder=>window.CrmNextTasks.mount(placeholder,record,{config:taskConfig,data:window.CrmNextTaskData,notify:W.notify,confirm:W.confirm,openRecord:(type,id)=>W.open(id,type),onSaved:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();void window.CrmNextTaskPage?.reload({quiet:true});},onReconciled:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();},onChange:()=>W.sync()}),
        controller=>{controller?.sync?.(record,taskConfig);controller?.resume?.();});
    }});
  host.kind('task-type',{textId:true,icon:'sliders',label:t('type de tâche'),shape:'contactWorkspace',...refreshing('taskType'),
    ensure:ensureTaskTypes,load:(id,...rest)=>window.CrmNextTaskTypeData.get(String(id),...rest),render:record=>window.CrmNextTaskTypes.render(record),keep:true,
    // Task types (#656): read in part 1; the list's newer versions repaint the record.
    mount(record,api){
      const key=api.key;
      api.attach('taskType','.task-type-workspace',placeholder=>window.CrmNextTaskTypes.mount(placeholder,record,{notify:W.notify,onReconciled:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();},onSaved:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();void window.CrmNextTaskTypesPage?.reload({quiet:true});},onChange:()=>W.sync()}),
        controller=>controller?.sync?.(record));
    }});
  host.page('tasks',{match:()=>page==='tasks',list:t('tâches'),opens:route=>Number(route.task_id)>0?'task':null,mount:()=>{
    // « Tâches » (#655): tasks open in this page's tabs; a bell notification links here with task_id.
    W.region('tasks','tasks-page');
    window.CrmNextLayout.prepare('tasks',{hasTabs:Number(query.task_id)>0});$('.skip-link').href=location.href.split('#')[0]+'#tasks-page';$('.skip-link').textContent=t('Aller aux tâches');
    $('#global-search').placeholder=t('Rechercher une tâche…');$('#global-search').setAttribute('aria-label',t('Rechercher dans les tâches'));
    const ready=async()=>{try{await ensureTasks();await window.CrmNextTaskPage.activate();const initial=Number(query.task_id);if(initial>0&&!W.opened().includes('task:'+initial))await W.open(initial,'task');W.chrome();}catch(error){W.clearLoading();$('#tasks-page').innerHTML=W.empty({title:t('Tâches indisponibles'),detail:error.message,action:'retry-tasks-page',label:t('Réessayer')});}};
    W.extend({actions:{'retry-tasks-page':()=>{tasksTask=null;void ready();}}});void ready();
    window.CrmNextShell.setSearchProvider?.(async search=>{await ensureTasks();return window.CrmNextTaskPage.search(search);},id=>W.open(id,'task'));
    window.CrmNextEditor.watchHeartbeat?.(()=>{if(document.hidden||W.interacting()||Date.now()-heartbeat<30000)return;heartbeat=Date.now();for(const entry of W.modules.values())void entry.controllers.task?.heartbeat?.().catch(()=>{});return window.CrmNextTaskPage?.reload({quiet:true});});
  }});
  host.page('task-types',{match:()=>page==='task-types',list:t('types de tâches'),opens:route=>/^[a-z0-9_]+$/.test(route.type_id||'')?'task-type':null,mount:()=>{
    // « Types de tâches » (#656): administrators read each type in this page's tabs; type_id opens one.
    const initial=/^[a-z0-9_]+$/.test(query.type_id||'')?query.type_id:'';
    W.region('task-types','task-types-page');
    window.CrmNextLayout.prepare('task-types',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#task-types-page';$('.skip-link').textContent=t('Aller aux types de tâches');
    $('#global-search').placeholder=t('Rechercher un type de tâche…');$('#global-search').setAttribute('aria-label',t('Rechercher dans les types de tâches'));
    const ready=async()=>{try{await ensureTaskTypes();await window.CrmNextTaskTypesPage.activate();if(initial&&!W.opened().includes('task-type:'+initial))await W.open(initial,'task-type');W.chrome();}catch(error){W.clearLoading();$('#task-types-page').innerHTML=W.empty({title:t('Types de tâches indisponibles'),detail:error.message,action:'retry-task-types-page',label:t('Réessayer')});}};
    W.extend({actions:{'retry-task-types-page':()=>{taskTypesTask=null;void ready();}}});void ready();
    window.CrmNextShell.setSearchProvider?.(async search=>{await ensureTaskTypes();return window.CrmNextTaskTypesPage.search(search);},id=>W.open(id,'task-type'));
    window.CrmNextEditor.watchHeartbeat?.(()=>{if(document.hidden||W.interacting()||Date.now()-heartbeat<30000)return;heartbeat=Date.now();return window.CrmNextTaskTypesPage?.reload({quiet:true});});
  }});
  W.extend({
    // « Mes tâches » and the task-notification bell (#624).
    header(){$('.header-task')?.setAttribute('aria-label',t('Mes tâches'));window.CrmNextTaskCenter?.mount({ajaxUrl:config.ajaxUrl,nonce:config.nonce,taskCenter:config.taskCenter===true,confirm:spec=>window.CrmConfirm.open(spec)});},
    selected(selected,opened){window.CrmNextTaskPage?.selected(selected,opened);window.CrmNextTaskTypesPage?.selected(selected,opened);},
  });
})();
