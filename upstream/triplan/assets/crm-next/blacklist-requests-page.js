/* « Demandes de blacklist » (#634): the classic /CRM/blacklist-requests list on the shared collection table.
   Same endpoint as the classic page (TeamBlacklistRequests::request(), triplan_blacklist_requests): every request
   loads at once, the status dropdown and column filters work locally. Approving blacklists the clients concerned,
   so it asks first; deleting (administrators) keeps a blacklist already applied. Each decision carries the
   request's version: a request changed elsewhere answers 409 and the list is read again. */
(() => {
  'use strict';
  const root=document.querySelector('#blacklist-requests-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',ACTION='triplan_blacklist_requests';
  const STATUSES=[['pending','En attente'],['approved','Approuvées'],['rejected','Rejetées'],['all','Toutes']];
  const LABELS={pending:'En attente',approved:'Approuvée',rejected:'Rejetée'};
  let api,table,active=false,disposed=false,wide=false,rows=[],status='pending',canReview=false,canDelete=false,signature='',loaded=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100;
  const pending=new Set(),events=new AbortController();
  async function call(input,signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action:ACTION,nonce:config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Demandes de blacklist indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object'){const error=Error(result?.data?.message||'Enregistrement impossible. Réessayez.');error.status=response.status;throw error;}
    return result.data;
  }
  function model(row){
    const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1||!Object.hasOwn(LABELS,row.status))throw Error('Une demande reçue est invalide.');
    const participants=(Array.isArray(row.participants)?row.participants:[]).map(item=>({lead_id:Math.max(0,Number(item?.lead_id)||0),contact_id:Math.max(0,Number(item?.contact_id)||0),name:String(item?.name||'')}));
    return {id,version:String(row.version||''),status:row.status,participants,names:String(row.names||participants.map(item=>item.name).join(', ')),reason:String(row.reason||''),
      edition_id:Math.max(0,Number(row.edition_id)||0),edition:String(row.edition||''),requester:String(row.requester||''),reviewer:String(row.reviewer||'')};
  }
  async function list(signal){
    const data=await call({operation:'list'},signal);if(!Array.isArray(data.rows))throw Error('Demandes de blacklist indisponibles. Réessayez.');
    return {rows:data.rows.map(model),canReview:data.can_review===true,canDelete:data.can_delete===true};
  }
  const visible=()=>status==='all'?rows:rows.filter(row=>row.status===status);
  const counts=()=>({all:rows.length,...Object.fromEntries(Object.keys(LABELS).map(key=>[key,rows.filter(row=>row.status===key).length]))});
  // Each client opens its contact and the edition its record, in this page's tabs.
  const clients=row=>row.participants.length?'<span class="blacklist-clients">'+row.participants.map(item=>item.contact_id?'<button type="button" class="table-contact-link blacklist-client" data-blacklist-contact="'+item.contact_id+'" data-admin-row-click-ignore>'+esc(item.name||'Contact #'+item.contact_id)+'<i class="fa-solid fa-folder-open blacklist-open-marker" aria-hidden="true"></i></button>':'<span>'+esc(item.name)+'</span>').join('<span class="blacklist-separator" aria-hidden="true">,</span>')+'</span>':esc(row.names||'—');
  const edition=row=>row.edition_id?'<button type="button" class="table-contact-link blacklist-edition" data-blacklist-edition="'+row.edition_id+'" data-admin-row-click-ignore>'+esc(row.edition||'Édition #'+row.edition_id)+'<i class="fa-solid fa-folder-open blacklist-open-marker" aria-hidden="true"></i></button>':esc(row.edition||'—');
  function decision(row){
    const busy=pending.has(row.id),off=busy?' disabled aria-busy="true"':'';
    const remove=canDelete?'<button type="button" class="icon-button blacklist-delete" data-blacklist-delete="'+row.id+'" data-admin-row-click-ignore aria-label="Supprimer la demande" title="Supprimer la demande"'+off+'>'+icon('trash')+'</button>':'';
    if(row.status!=='pending')return '<div class="blacklist-decision"><span class="blacklist-state is-'+row.status+'">'+LABELS[row.status]+'</span>'+(row.reviewer?'<span class="blacklist-reviewer">'+esc(row.reviewer)+'</span>':'')+remove+'</div>';
    if(!canReview)return '<div class="blacklist-decision"><span class="blacklist-state is-pending">'+LABELS.pending+'</span>'+remove+'</div>';
    return '<div class="blacklist-decision"><button type="button" class="button compact primary" data-blacklist-decision="approved" data-id="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Approuver la demande : '+row.names)+'"'+off+'>'+icon('check')+'Approuver</button><button type="button" class="button compact soft" data-blacklist-decision="rejected" data-id="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Rejeter la demande : '+row.names)+'"'+off+'>'+icon('xmark')+'Rejeter</button>'+remove+'</div>';
  }
  function columns(){
    const column=(name,title,display,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
    return [
      column('names','Clients concernés',clients,{className:'blacklist-wrap-cell'}),
      column('edition','Édition',edition,{className:'blacklist-wrap-cell'}),
      column('requester','Demandeur',row=>esc(row.requester||'—')),
      column('reason','Raison',row=>'<div class="blacklist-reason">'+esc(row.reason||'—')+'</div>',{className:'blacklist-reason-cell'}),
      {data:'status',name:'decision',title:'Décision',className:'blacklist-decision-cell',defaultContent:'',filterable:false,orderable:false,searchable:false,render:(value,type,row)=>type==='display'?decision(row):LABELS[row.status]}
    ];
  }
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="blacklist-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="blacklist-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header blacklist-list-header"><div class="blacklist-pipeline crm-pipe-bar" data-lead-pipeline="blacklist-requests">'+pipeField('status','Statut',STATUSES)+'</div><div id="blacklist-table-tools" class="table-tools"></div><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="blacklist-load-error" role="alert" hidden></div><div class="data-block blacklist-data-block"><div id="blacklist-table-region" class="table-region"><div id="blacklist-datatable"></div></div><div id="blacklist-list" class="blacklist-list" tabindex="-1" hidden></div></div><footer id="blacklist-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.blacklist-list-header'),{expand:'.pane-expand',tools:'#blacklist-table-tools',quick:'.blacklist-pipeline'});
  window.PrototypeSkeleton.shapes.blacklistTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.blacklistList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="blacklist-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:64%"></span><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar" style="width:80%"></span></div><span class="skeleton-bar skeleton-control" style="width:96px"></span></div>').join('')+'</div>';
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="status"]'),status,loaded?counts():null);}
  function showError(error){const host=q('.blacklist-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Demandes de blacklist indisponibles.')+'</span><button type="button" class="button" data-blacklist-retry>Réessayer</button>';}
  function highlight(){
    const keys=new Set(opened.map(String)),focused=String(selected);
    root.querySelectorAll('[data-blacklist-contact],[data-blacklist-edition]').forEach(node=>{const key=node.dataset.blacklistContact?'contact:'+node.dataset.blacklistContact:'edition:'+node.dataset.blacklistEdition;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll('tbody tr,.blacklist-list-row').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.is-open'));node.classList.toggle('is-selected',!!node.querySelector('[aria-current="true"]'));});
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucune demande',detail:filtered?'Aucun résultat ne correspond aux filtres.':status==='pending'?'Aucune demande en attente de décision.':'Aucune demande dans ce statut.',action:null,glyph:'user-shield'});}
  function draw(){
    if(!wide&&table){const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();
      q('#blacklist-list').innerHTML=shown.length?shown.map(row=>'<article class="blacklist-list-row" data-id="'+row.id+'"><div class="blacklist-list-main"><strong>'+clients(row)+'</strong><span class="blacklist-list-edition">'+edition(row)+'</span><span class="blacklist-list-meta">'+(row.requester?'Demandé par '+esc(row.requester):'Demandeur inconnu')+'</span><span class="blacklist-reason">'+esc(row.reason||'—')+'</span></div><div class="blacklist-list-action">'+decision(row)+'</div></article>').join(''):emptyState();}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#blacklist-table-region').hidden=!wide;q('#blacklist-list').hidden=wide;q('#blacklist-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-blacklist-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-blacklist-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-blacklist-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-blacklist-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  // Local data: the status choice and every change only swap the table's rows.
  function repaint(resetPaging=false){syncPipeline();if(!table)return;table.currentData=visible();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(resetPaging);draw();}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-blacklist-requests',mode:'local',tableId:'blacklist-requests-workspace-table',hostSelector:'#blacklist-datatable',container:root,data:visible(),columnPrefsKey:'nextBlacklistRequestsCols',pageSizePrefsKey:'nextBlacklistRequestsPageSize',pageLength:20,rowIdPrefix:'blacklist-request-',localDataSort:true,selectable:false,columns:columns(),
      localDatatableOverrides:{language:{emptyTable:'Aucune demande',zeroRecords:'Aucune demande ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#blacklist-table-tools').append(chrome.toolbar);q('#blacklist-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});
    dt.on('draw.blacklistRequestsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#blacklist-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||pending.size||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.blacklist-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.blacklist-data-block'):q('#blacklist-list'),wide?(table?'table':'blacklistTable'):'blacklistList'):null;
    try{
      const next=await list(request.signal);if(ticket!==generation||!active||disposed)return false;
      const changed=JSON.stringify([next.rows,next.canReview,next.canDelete])!==signature;rows=next.rows;canReview=next.canReview;canDelete=next.canDelete;loaded=true;
      if(changed||!quiet||!table){signature=JSON.stringify([rows,canReview,canDelete]);if(!table){syncPipeline();await init();}else repaint();}else{syncPipeline();highlight();}
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal('Filtres des demandes',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function open(kind,id){Promise.resolve(kind==='contact'?api.openContact(Number(id)):api.openEdition(Number(id))).catch(error=>api.notice(error.message));}
  // A change answered while the list is on screen: the row's buttons stay disabled until the answer (table and compact list).
  function lock(id,busy){if(busy)pending.add(id);else pending.delete(id);root.querySelectorAll('[data-blacklist-delete="'+id+'"],[data-blacklist-decision][data-id="'+id+'"]').forEach(node=>{node.disabled=busy;if(busy)node.setAttribute('aria-busy','true');else node.removeAttribute('aria-busy');});}
  async function failed(error){api.notice(error.message);if([404,409].includes(error.status))await reload();}
  async function decide(button){
    const row=rows.find(item=>item.id===Number(button.dataset.id)),choice=button.dataset.blacklistDecision;
    if(!row||row.status!=='pending'||!canReview||pending.has(row.id)||!['approved','rejected'].includes(choice))return;
    // Approval puts every client concerned on the blacklist: confirmed first. Rejection changes no contact.
    if(choice==='approved'&&!await window.CrmConfirm.open({title:'Approuver cette demande ?',message:'Les clients concernés passeront sur liste noire.',details:[{label:'Clients',value:row.names||'—'},{label:'Raison',value:row.reason||'—'}],confirmLabel:'Approuver',danger:true}))return;
    if(!active||disposed||pending.has(row.id))return;
    lock(row.id,true);
    try{
      const saved=model(await call({operation:'decide',id:row.id,decision:choice,version:row.version}));
      rows=rows.map(item=>item.id===saved.id?saved:item);signature='';
      api.notice(choice==='approved'?'Demande approuvée. Les contacts sont sur liste noire.':'Demande rejetée. Les contacts sont inchangés.');
      lock(row.id,false);repaint();
    }catch(error){lock(row.id,false);repaint();await failed(error);}
  }
  async function remove(button){
    const row=rows.find(item=>item.id===Number(button.dataset.blacklistDelete));if(!row||!canDelete||pending.has(row.id))return;
    if(!await window.CrmConfirm.open({title:'Supprimer cette demande ?',message:'Une blacklist déjà approuvée restera appliquée au contact.',confirmLabel:'Supprimer',danger:true}))return;
    if(!active||disposed||pending.has(row.id))return;
    lock(row.id,true);
    try{await call({operation:'delete',id:row.id,version:row.version});rows=rows.filter(item=>item.id!==row.id);signature='';api.notice('Demande supprimée.');lock(row.id,false);repaint();}
    catch(error){lock(row.id,false);repaint();await failed(error);}
  }
  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='status'){status=STATUSES.some(([key])=>key===value)?value:'pending';repaint(true);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-blacklist-contact')){event.stopPropagation();open('contact',button.dataset.blacklistContact);}
    if(button.hasAttribute('data-blacklist-edition')){event.stopPropagation();open('edition',button.dataset.blacklistEdition);}
    if(button.hasAttribute('data-blacklist-decision')){event.stopPropagation();void decide(button);}
    if(button.hasAttribute('data-blacklist-delete')){event.stopPropagation();void remove(button);}
    if(button.hasAttribute('data-blacklist-retry'))void reload();
    if(button.hasAttribute('data-blacklist-zoom')&&table){zoom=button.dataset.blacklistZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.blacklistZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeBlacklistRequestsPage={
    mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();syncPipeline();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,list,
    selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    table:()=>table?.getDatatable(),hasPending:()=>pending.size>0,hasDraft:()=>false,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}
  };
})();
