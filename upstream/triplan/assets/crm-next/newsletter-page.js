/* « Newsletter » (#633): the classic /CRM/leads?tab=cold list on the shared collection table. Status, source,
   dates and the e-mail search filter on the server (ColdLeadAdmin::filters()); « Exporter les abonnés » is the
   classic CSV handler, so the export keeps its rules: subscribed addresses only, without duplicates. */
(() => {
  'use strict';
  const root=document.querySelector('#newsletter-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',ACTION='triplan_next_newsletter';
  const STATUSES=[['','Tous les statuts'],['subscribed','Abonnés'],['pending','En attente'],['unsubscribed','Désinscrits']];
  // « En attente »: signed up on the site, confirmation email not clicked yet (double opt-in, #960).
  const LABELS={subscribed:'Abonné',pending:'En attente',unsubscribed:'Désinscrit'};
  const SOURCES=[['','Toutes les sources'],['site_footer','Newsletter du site'],['elementor_newsletter','Formulaire newsletter'],['legacy_newsletter','Newsletter historique']];
  const EXPORT_NOTE='L’export contient uniquement les abonnés correspondant aux filtres, sans doublons ni adresses désinscrites.';
  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],request,generation=0,fetching=false,quiet=false,releaseLoading,removeResize,zoom=100;
  let status='',source='',exportBase='',applied=null;
  const pending=new Set(),events=new AbortController();
  async function call(input,signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action:ACTION,nonce:config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Newsletter indisponible. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object')throw Error(result?.data?.message||'Newsletter indisponible. Réessayez.');
    return {data:result.data,payload:Object.fromEntries(body)};
  }
  function model(row){
    const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Une inscription reçue est invalide.');
    return {id,email:String(row.email||''),source:String(row.source||''),sourceLabel:String(row.sourceLabel||''),date:String(row.date||''),dateLabel:String(row.dateLabel||''),status:['unsubscribed','pending'].includes(row.status)?row.status:'subscribed'};
  }
  // The « Inscription » column's date filter is the classic « Du » / « Au ».
  const period=filters=>{const value=filters?.date;return value&&typeof value==='object'?{from:String(value.start||''),to:String(value.end||'')}:{from:'',to:''};};
  async function list({start=0,length=20,search='',filters={},signal}={}){
    const {from,to}=period(filters),{data,payload}=await call({operation:'list',status,source,search,from,to,start,length},signal);
    if(!Array.isArray(data.data)||!Number.isFinite(Number(data.recordsTotal))||!Number.isFinite(Number(data.recordsFiltered)))throw Error('Nombre d’inscriptions indisponible.');
    return {rows:data.data.map(model),total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),importing:data.importing===true,exportUrl:String(data.exportUrl||''),filters:data.filters&&typeof data.filters==='object'?data.filters:{},requestPayload:payload};
  }
  const badge=row=>'<span class="newsletter-status'+(row.status==='subscribed'?'':' is-'+row.status)+'">'+LABELS[row.status]+'</span>';
  const when=row=>row.dateLabel?'<time datetime="'+esc(row.date.replace(' ','T'))+'">'+esc(row.dateLabel)+'</time>':'—';
  function action(row){
    if(row.status==='unsubscribed')return '<span class="newsletter-muted">Exclu des campagnes</span>';
    const busy=pending.has(row.id);
    return '<button type="button" class="button compact soft" data-newsletter-unsubscribe data-id="'+row.id+'" aria-label="'+esc('Désinscrire '+row.email)+'"'+(busy?' disabled aria-busy="true"':'')+'>Désinscrire</button>';
  }
  function schema(){
    const column=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:false,render:(value,type)=>type==='display'?esc(value||'—'):value??'',...extra});
    return [
      column('id','ID',{className:'newsletter-id',render:(value,type)=>type==='display'?'#'+esc(value):value}),
      column('email','Email',{render:(value,type)=>type==='display'?'<strong class="newsletter-email">'+esc(value)+'</strong>':value||''}),
      column('sourceLabel','Source'),
      column('date','Inscription',{filterable:true,filterConfig:{type:'date-range'},render:(value,type,row)=>type==='display'?when(row):value||''}),
      column('status','Statut',{render:(value,type,row)=>type==='display'?badge(row):LABELS[row.status]}),
      column('action','Actions',{className:'newsletter-action-cell',render:(value,type,row)=>type==='display'?action(row):row.status==='unsubscribed'?'Exclu des campagnes':''})
    ];
  }
  window.PrototypeSkeleton.shapes.newsletterList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="newsletter-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:64%"></span><span class="skeleton-bar" style="width:48%"></span></div><span class="skeleton-bar skeleton-control" style="width:96px"></span></div>').join('')+'</div>';
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="newsletter-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="newsletter-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header newsletter-list-header"><div class="newsletter-pipeline crm-pipe-bar" data-lead-pipeline="newsletter">'+pipeField('status','Statut',STATUSES)+pipeField('source','Source',SOURCES)+'</div><div id="newsletter-table-tools" class="table-tools"></div><a class="button soft newsletter-export" data-newsletter-export aria-disabled="true" aria-label="Exporter les abonnés" title="'+EXPORT_NOTE+'" aria-describedby="newsletter-export-note">'+icon('download')+'<span>Exporter les abonnés</span></a><span id="newsletter-export-note" class="sr-only">'+EXPORT_NOTE+'</span><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><p class="newsletter-notice" role="status" hidden>La récupération des anciennes inscriptions est en cours. Elles apparaîtront automatiquement ici.</p><div class="newsletter-load-error" role="alert" hidden></div><div class="data-block newsletter-data-block"><div id="newsletter-table-region" class="table-region"><div id="newsletter-datatable"></div></div><div id="newsletter-list" class="newsletter-list" tabindex="-1" hidden></div></div><footer id="newsletter-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.newsletter-list-header'),{expand:'.pane-expand',tools:'#newsletter-table-tools',quick:'.newsletter-pipeline',extras:'.newsletter-export'});
  function showError(error){const host=q('.newsletter-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Newsletter indisponible.')+'</span><button type="button" class="button" data-newsletter-retry>Réessayer</button>';}
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="status"]'),status,null);window.TriplanPipelineDropdown.set(q('[data-pipe-field="source"]'),source,null);}
  // The export takes the filters the server applied to the list on screen.
  function syncExport(){
    const link=q('[data-newsletter-export]');let href='';
    try{if(exportBase&&applied){const url=new URL(exportBase,location.href);if(url.origin===location.origin){Object.entries(applied).forEach(([key,value])=>{if(['search','status','source','from','to'].includes(key)&&value)url.searchParams.set(key,String(value));});href=url.href;}}}catch{href='';}
    if(href){link.href=href;link.removeAttribute('aria-disabled');}else{link.removeAttribute('href');link.setAttribute('aria-disabled','true');}
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=status||source||dt?.search()||period(dt?._triplanColFilters).from||period(dt?._triplanColFilters).to;return window.PrototypeRecords.empty({title:'Aucune inscription trouvée',detail:filtered?'Changez la recherche ou les filtres.':'Les nouvelles inscriptions à la newsletter apparaîtront ici.',action:null,glyph:'envelope-open'});}
  function draw(){if(!wide)q('#newsletter-list').innerHTML=rows.length?rows.map(row=>'<article class="newsletter-list-row" data-id="'+row.id+'"><div class="newsletter-list-main"><strong class="newsletter-email">'+esc(row.email)+'</strong><span class="newsletter-list-meta">#'+row.id+' · '+esc(row.sourceLabel)+' · '+when(row)+'</span>'+badge(row)+'</div><div class="newsletter-list-action">'+action(row)+'</div></article>').join(''):emptyState();}
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#newsletter-table-region').hidden=!wide;q('#newsletter-list').hidden=wide;q('#newsletter-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-newsletter-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-newsletter-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-newsletter-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-newsletter-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}
  async function loadRemote(input,callback){
    const ticket=++generation,silent=quiet;quiet=false;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;
    const dt=table?.getDatatable();releaseLoading?.();const clear=silent?null:window.PrototypeSkeleton.show(wide?q('#newsletter-table-region'):q('#newsletter-list'),wide?'table':'newsletterList');releaseLoading=clear;q('.newsletter-load-error').hidden=true;root.setAttribute('aria-busy','true');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await list({start:input.start||0,length:input.length||20,search:input.search?.value||'',filters:dt?._triplanColFilters||{},signal:request.signal});if(ticket!==generation||!active||disposed)return;
      rows=result.rows;exportBase=result.exportUrl;applied=result.filters;q('.newsletter-notice').hidden=!result.importing;syncExport();
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}
      callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();
    }catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];applied=null;syncExport();callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}
    finally{clear?.();if(ticket===generation){fetching=false;releaseLoading=null;root.removeAttribute('aria-busy');}}
  }
  async function init(){await window.PrototypeCollectionTable.dependencies();if(disposed)return;table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-newsletter',mode:'server',tableId:'newsletter-workspace-table',hostSelector:'#newsletter-datatable',container:root,columnPrefsKey:'nextNewsletterCols',pageSizePrefsKey:'nextNewsletterPageSize',pageLength:20,rowIdPrefix:'newsletter-',selectable:false,serverSort:false,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,ordering:false,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucune inscription trouvée',zeroRecords:'Aucune inscription trouvée'}}});const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#newsletter-table-tools').append(chrome.toolbar);q('#newsletter-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);
    // The table's own export would include unsubscribed addresses and duplicates: « Exporter les abonnés » replaces it.
    window.PrototypeCollectionTable.capabilities(dt,{export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.newsletterPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#newsletter-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);}
  function filters(openModal=body=>api.modal('Filtres de la newsletter',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  // « Désinscrire »: the classic unsubscribe (every record of the address, marketing consent withdrawn), after a confirmation.
  async function unsubscribe(button){
    const row=rows.find(item=>item.id===Number(button.dataset.id));if(!row||row.status!=='subscribed'||pending.has(row.id))return;
    if(!await window.CrmConfirm.open({title:'Désinscrire cette adresse ?',message:row.email+' sera exclue des exports de campagnes et son consentement marketing retiré.',confirmLabel:'Désinscrire',danger:true}))return;
    if(!active||disposed||pending.has(row.id))return;
    // A server-mode draw would refetch: mark this row's buttons in place (table and compact list).
    pending.add(row.id);root.querySelectorAll('[data-newsletter-unsubscribe]').forEach(node=>{if(Number(node.dataset.id)===row.id){node.disabled=true;node.setAttribute('aria-busy','true');}});
    try{const {data}=await call({operation:'unsubscribe',subscriber_id:row.id});api.notice(String(data.message||'Désinscription enregistrée.'));}
    catch(error){api.notice(error.message);}
    finally{pending.delete(row.id);if(active&&!disposed){quiet=true;table?.getDatatable().ajax.reload(null,false);}}
  }
  function invalidate(){generation++;request?.abort();fetching=false;releaseLoading?.();releaseLoading=null;root.removeAttribute('aria-busy');}
  async function reload({quiet:silent=false,reset=false}={}){if(!active||disposed||!table||silent&&(fetching||pending.size||root.contains(document.activeElement)&&document.activeElement.matches('input')))return false;quiet=silent;table.getDatatable().ajax.reload(null,reset);return true;}
  async function activate(){active=true;resize();syncPipeline();syncExport();q('.newsletter-load-error').hidden=true;const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.newsletter-data-block'),wide?'table':'newsletterList'):null;try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}catch(error){showError(error);return false;}finally{clear?.();}}
  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='status')status=STATUSES.some(([key])=>key===value)?value:'';else if(event.detail.group==='source')source=SOURCES.some(([key])=>key===value)?value:'';
    syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const link=event.target.closest('[data-newsletter-export]');if(link&&link.getAttribute('aria-disabled')==='true'){event.preventDefault();return;}
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-newsletter-unsubscribe')){event.stopPropagation();void unsubscribe(button);}
    if(button.hasAttribute('data-newsletter-retry'))void(table?reload():activate());
    if(button.hasAttribute('data-newsletter-zoom')){zoom=button.dataset.newsletterZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.newsletterZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeNewsletterPage={mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,reload,invalidate,list,filters,
    deactivate(){active=false;invalidate();return true;},hasPending:()=>pending.size>0,hasDraft:()=>false,table:()=>table?.getDatatable(),
    destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
