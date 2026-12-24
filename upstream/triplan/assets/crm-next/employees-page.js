/* « RH › Employés » (#1368): every staff account (all CRM staff roles and the accompagnateurs) on the shared collection
   table, « Actifs » and « Anciens » (Former, Banned or archived accounts). Rows carry no private value: the job, the
   contract, its dates, the exit date (#1369), whether a RIB is on file and the number of documents. A row opens the
   employee's file. */
(() => {
  'use strict';
  const root=document.querySelector('#employees-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',q=selector=>root.querySelector(selector);
  const TONES={team:'confirmed',freelance:'new',former:'unpaid',banned:'canceled'},date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):'';
  const key='triplan-next-employees:'+String(window.TriplanNextConfig?.user?.id||'');
  let api,table,context=null,segment='active',active=false,wide=false,disposed=false,fetching=false,generation=0,request,releaseSkeleton,removeResize,releaseSegments,selected=null,opened=[],roles=[],contracts=[],zoom=100,signature='';
  try{const saved=JSON.parse(sessionStorage.getItem(key)||'{}');segment=saved.segment==='former'?'former':'active';roles=Array.isArray(saved.roles)?saved.roles:[];contracts=Array.isArray(saved.contracts)?saved.contracts:[];zoom=Math.max(50,Math.min(150,Math.round((Number(saved.zoom)||100)/5)*5));}catch{}
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({segment,roles,contracts,zoom}));}catch{api?.notice('Préférences conservées en mémoire seulement.');}};
  const events=new AbortController(),rows=()=>(context?.rows||[]).filter(row=>!!row.former===(segment==='former'));
  const filtered=()=>rows().filter(row=>(!roles.length||row.roles.some(role=>roles.includes(role)))&&(!contracts.length||contracts.includes(row.contract_type||'none')));
  const badge=row=>'<span class="status-cell '+(TONES[row.status]||'')+'">'+esc(row.status_label||row.status)+'</span>';
  const roleLabels=row=>(row.role_labels||row.roles||[]);
  const columns=()=>{
    const text=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type)=>type==='display'?esc(value==null||value===''?'—':value):value??'',...extra});
    const day=(name,title)=>text(name,title,{filterable:false,render:(value,type)=>type==='display'?esc(date(value)||'—'):value||''});
    return [
      text('name','Nom complet',{width:'220px',render:(value,type,row)=>type==='display'?'<button type="button" class="table-contact-link employee-table-name" data-employee-open="'+esc(row.id)+'" data-admin-row-click-ignore>'+esc(value)+'<i class="fa-solid fa-folder-open employee-open-marker" aria-hidden="true"></i></button>':value}),
      text('id','ID',{render:(value,type)=>type==='display'?'<span class="cell-copy-value">'+esc(value)+'<button type="button" class="copy-id" data-copy-lead-id="'+esc(value)+'" data-admin-row-click-ignore aria-label="Copier le numéro '+esc(value)+'">'+icon('copy')+'</button></span>':value}),
      text('roles','Rôles',{filterConfig:{type:'multi-select',options:()=>Promise.resolve(Object.entries(context?.roles||{}).map(([value,label])=>({value,label})))},filterValue:row=>row.roles,render:(value,type,row)=>type==='display'?roleLabels(row).map(label=>'<span class="employee-role">'+esc(label)+'</span>').join(' ')||'—':(value||[]).join(',')}),
      text('status','Statut',{filterConfig:{type:'multi-select',options:()=>Promise.resolve(Object.entries(context?.statuses||{}).map(([value,label])=>({value,label})))},render:(value,type,row)=>type==='display'?badge(row):value}),
      text('job_title','Poste'),
      text('contract_label','Contrat',{filterConfig:{type:'multi-select',options:()=>Promise.resolve(Object.entries(context?.contracts||{}).map(([value,label])=>({value:label,label})))}}),
      day('start_date','Début'),day('end_date','Fin'),day('exit_date','Départ'),
      text('has_rib','RIB',{filterConfig:{type:'multi-select',options:[{value:'yes',label:'Renseigné'},{value:'no',label:'Manquant'}]},filterValue:row=>row.has_rib?'yes':'no',render:(value,type)=>type==='display'?(value?'<span class="employee-yes">'+icon('check')+' Oui</span>':'—'):(value?1:0)}),
      text('documents','Documents',{filterConfig:{type:'number'},render:(value,type)=>type==='display'?(Number(value)?window.CrmNextI18n.number(Number(value)):'—'):Number(value)||0}),
    ];
  };
  root.innerHTML='<header class="list-header employee-list-header"><div data-employees-segments></div><div class="employee-collection-tools"><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button><div class="table-tools" id="employee-table-tools"></div><div class="employee-quick-filters"></div></div></header><div class="data-block employee-data-block"><div class="employee-load-error" role="alert" hidden></div><div class="table-region" id="employee-table-region"><div id="employee-datatable"></div></div><div class="employee-list" id="employee-list" tabindex="-1" hidden></div></div><footer id="employee-table-pagination"></footer>';
  function drawSegments(){releaseSegments?.();q('[data-employees-segments]').innerHTML=window.PrototypeSegments.html('Employés',[['active','Actifs'],['former','Anciens']],segment,{name:'employee-collection'});releaseSegments=window.PrototypeSegments.mount(q('[data-employees-segments]'));}
  function toolbar(){window.PrototypeCollectionTable.arrangeToolbar(q('.employee-list-header'),{expand:'.pane-expand',tools:'#employee-table-tools',quick:['[data-employees-segments]','.employee-quick-filters']});}
  function quickFilters(){
    const host=q('.employee-quick-filters'),all=context?.rows||[];window.PrototypeControls.release(host);
    host.innerHTML='<label><span class="sr-only">Rôles</span><select multiple data-employees-role aria-label="Rôles" data-placeholder="Rôles">'+Object.entries(context?.roles||{}).filter(([id])=>all.some(row=>row.roles.includes(id))).map(([id,label])=>'<option value="'+esc(id)+'" '+(roles.includes(id)?'selected ':'')+'data-count="'+all.filter(row=>row.roles.includes(id)).length+'">'+esc(label)+'</option>').join('')+'</select></label>'
      +'<label><span class="sr-only">Contrats</span><select multiple data-employees-contract aria-label="Contrats" data-placeholder="Contrats">'+[...Object.entries(context?.contracts||{}),['none','Non renseigné']].map(([id,label])=>'<option value="'+esc(id)+'" '+(contracts.includes(id)?'selected ':'')+'data-count="'+all.filter(row=>(row.contract_type||'none')===id).length+'">'+esc(label)+'</option>').join('')+'</select></label>';
    window.PrototypeControls.enhance(host);toolbar();
  }
  function highlight(){
    const ids=new Set(opened),mark=(node,id)=>{const value='employee:'+id;node.classList.toggle('is-open',ids.has(value));node.classList.toggle('is-selected',value===selected);node.setAttribute('aria-current',String(value===selected));};
    root.querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;mark(node,row.id);node.tabIndex=0;});
    q('#employee-list').querySelectorAll('[data-employee-row]').forEach(node=>mark(node,node.dataset.employeeRow));
  }
  function draw(){
    if(!table)return;
    if(!wide){const visible=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#employee-list').innerHTML=visible.length?visible.map(row=>'<article class="employee-list-row" data-employee-row="'+esc(row.id)+'"><button type="button" class="employee-list-open" data-employee-open="'+esc(row.id)+'"><strong>'+esc(row.name)+'<i class="fa-solid fa-folder-open employee-open-marker" aria-hidden="true"></i></strong><span>'+esc([row.job_title,row.contract_label].filter(Boolean).join(' · ')||'Contrat non renseigné')+'</span><span>'+esc(roleLabels(row).join(' · '))+'</span></button>'+badge(row)+'</article>').join(''):window.PrototypeRecords.empty({title:segment==='former'?'Aucun ancien employé':'Aucun employé',detail:'Aucun résultat ne correspond aux filtres.',action:null,glyph:'id-card'});}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);root.classList.toggle('employee-table-view',wide);q('#employee-table-region').hidden=!wide;q('#employee-list').hidden=wide;q('#employee-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    let stepper=chrome.footer.querySelector('.table-zoom');
    if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-employee-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-employee-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-employee-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-employee-zoom="reset"]').textContent=zoom+' %';stepper.querySelector('[data-employee-zoom="-5"]').disabled=zoom<=50;stepper.querySelector('[data-employee-zoom="5"]').disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  function refresh(reset=false){if(!table)return;table.currentData=filtered();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(reset);}
  function destroyTable(){table?.getDatatable()._triplanNextScrollbar?.destroy();window.PrototypeControls.release(q('#employee-table-pagination'));table?.destroy?.();table=null;q('#employee-datatable').replaceChildren();q('#employee-table-tools').replaceChildren();q('#employee-table-pagination').replaceChildren();q('#employee-table-region').querySelectorAll('.table-scrollbar').forEach(node=>node.remove());}
  async function init(ticket=generation){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active||ticket!==generation)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-employees',mode:'local',tableId:'employees-workspace-table',hostSelector:'#employee-datatable',container:root,data:filtered(),columnPrefsKey:'nextEmployeeCols',pageSizePrefsKey:'nextEmployeePageSize',pageLength:20,rowIdPrefix:'employee-',localDataSort:true,selectable:false,columns:columns(),onRowClick:row=>open(row.id),afterMount:(dt,element)=>{element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#employee-table-tools').append(chrome.toolbar);q('#employee-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    dt.on('draw.employeesPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#employee-table-region'));window.PrototypeCollectionTable.copyIds(root);toolbar();draw();
  }
  function errorView(error){const host=q('.employee-load-error');host.hidden=false;host.innerHTML='<p>'+esc(error.message||'Employés indisponibles.')+'</p><button type="button" class="button" data-employees-retry>Réessayer</button>';}
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea,[contenteditable=true]')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open]');
    if(!active||disposed||quiet&&(fetching||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.employee-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.employee-data-block'):q('#employee-list'),wide?(table?'table':'employeeTable'):'employeeList'):null;
    try{
      const next=await api.data.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const fresh=JSON.stringify(next),changed=fresh!==signature;context=next;
      if(changed||!quiet||!table){signature=fresh;quickFilters();if(!table)await init(ticket);else refresh(false);}else highlight();
      return ticket===generation&&active&&!disposed;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')errorView(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  function filters(){if(table)return window.PrototypeCollectionTable.filters(content=>api.modal('Filtres',content),table.getDatatable());}
  // A saved file updates its row without a full reread.
  function update(record){if(!context)return;const row=context.rows.find(item=>String(item.id)===String(record.id));if(!row)return;const contract=record.contract||{};Object.assign(row,{name:record.name,status:record.status,status_label:record.status_label,former:!!record.former,exit_date:record.exit?.date||'',job_title:contract.job_title||'',contract_type:contract.type||'',contract_label:record.contracts?.[contract.type]||'',start_date:contract.start_date||'',end_date:contract.end_date||'',has_rib:!!record.pay?.rib,documents:(record.documents||[]).length});refresh(false);}
  root.addEventListener('segmentchange',event=>{if(event.detail.name!=='employee-collection'||event.detail.value===segment)return;segment=event.detail.value==='former'?'former':'active';persist();refresh(true);},{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-employee-open')){event.stopPropagation();open(button.dataset.employeeOpen);}
    if(button.hasAttribute('data-employees-retry'))void reload();
    if(button.hasAttribute('data-employee-zoom')&&table){zoom=button.dataset.employeeZoom==='reset'?100:Math.max(50,Math.min(150,zoom+Number(button.dataset.employeeZoom)));persist();window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  root.addEventListener('change',event=>{const input=event.target;if(input.hasAttribute('data-employees-role')){roles=[...input.selectedOptions].map(option=>option.value);persist();refresh(true);}if(input.hasAttribute('data-employees-contract')){contracts=[...input.selectedOptions].map(option=>option.value);persist();refresh(true);}},{signal:events.signal});
  root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>table&&footer(table.getDatatable()._triplanChrome)),{signal:events.signal});
  window.PrototypeSkeleton.shapes.employeeTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.employeeList=()=>'<div class="skeleton-list">'+Array.from({length:7},()=>'<div class="employee-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:80%"></span><span class="skeleton-bar" style="width:64%"></span></div><span class="skeleton-bar skeleton-control" style="width:64px"></span></div>').join('')+'</div>';
  drawSegments();toolbar();
  window.PrototypeEmployeesPage={
    mount(adapter){if(api)return;api={data:window.TriplanNextEmployees,...adapter};removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();return reload();},deactivate(){active=false;invalidate();return true;},
    reload,update,filters,context:()=>context,selected(id,ids=[]){selected=id;opened=ids;if(active)highlight();},
    hasPending:()=>false,heartbeat:()=>reload({quiet:true}),
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();releaseSegments?.();destroyTable();window.PrototypeControls.release(root);},
  };
})();
