/* « Favoris clients » (#923): the classic /CRM/wishlists page (#913) on the shared collection table.
   Stage, destination and search go to CustomerWishlists::filter() on the server; the CRM only asks the
   customer, who removes or keeps the favourite in « Mes favoris ». */
(() => {
  'use strict';
  const root=document.querySelector('#wishlists-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',ACTION='triplan_next_wishlists';
  const STAGES=[['all','Tous'],['never','Jamais voyagé'],['travelled','A voyagé ou va voyager'],['removed','Retirés']];
  const BUTTONS={ask:'Demander le retrait',reask:'Redemander le retrait',cancel:'Annuler la demande'};
  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],selected=null,opened=[],request,generation=0,fetching=false,quiet=false,releaseLoading,removeResize,zoom=100;
  let stage='all',destination='',stageCounts=null,destinations=[],destinationSignature='',none=false;
  const pending=new Set(),events=new AbortController();
  async function call(input,signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action:ACTION,nonce:config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Favoris clients indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object')throw Error(result?.data?.message||'Favoris clients indisponibles. Réessayez.');
    return {data:result.data,payload:Object.fromEntries(body)};
  }
  function model(row){
    const user=Number(row?.user_id),place=Number(row?.destination_id);
    if(!Number.isSafeInteger(user)||user<1||!Number.isSafeInteger(place)||place<1||row.id!==user+'-'+place)throw Error('Un favori reçu est invalide.');
    const trip=row.trip&&Number(row.trip.lead_id)>0?{lead_id:Number(row.trip.lead_id),status:String(row.trip.status||''),label:String(row.trip.label||'')}:null;
    const state=row.request&&['pending','kept','removed'].includes(row.request.status)?{status:row.request.status,label:String(row.request.label||'')}:null;
    return {id:row.id,user_id:user,destination_id:place,contact_id:Math.max(0,Number(row.contact_id)||0),client:String(row.client||'Compte #'+user),phone:String(row.phone||''),email:String(row.email||''),
      destination:String(row.destination||''),stage:String(row.stage||''),trip,request:state,action:Object.hasOwn(BUTTONS,row.action)?row.action:''};
  }
  async function list({start=0,length=20,search='',signal}={}){
    const {data,payload}=await call({operation:'list',stage,destination,search,start,length},signal);
    if(!Array.isArray(data.data)||!Number.isFinite(Number(data.recordsTotal))||!Number.isFinite(Number(data.recordsFiltered)))throw Error('Nombre de favoris indisponible.');
    return {rows:data.data.map(model),total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),stages:Array.isArray(data.stages)?data.stages:[],
      destinations:(Array.isArray(data.destinations)?data.destinations:[]).map(item=>({id:Number(item?.id),title:String(item?.title||''),count:Math.max(0,Number(item?.count)||0)})).filter(item=>Number.isSafeInteger(item.id)&&item.id>0),empty:data.empty===true,requestPayload:payload};
  }
  const whatsapp=phone=>{const digits=String(phone).replace(/\D/g,'');return digits?'<a class="wishlist-link" href="https://wa.me/'+digits+'" target="_blank" rel="noopener" data-admin-row-click-ignore><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> '+esc(phone)+'</a>':esc(phone);};
  const mail=email=>email?'<a class="wishlist-link" href="mailto:'+esc(email)+'" data-admin-row-click-ignore>'+esc(email)+'</a>':'';
  const client=row=>row.contact_id?'<button type="button" class="table-contact-link" data-wishlist-contact="'+row.contact_id+'" data-admin-row-click-ignore>'+esc(row.client)+'<i class="fa-solid fa-folder-open wishlist-open-marker" aria-hidden="true"></i></button>':'<span class="wishlist-account">'+esc(row.client)+' <span class="wishlist-muted">sans fiche contact</span></span>';
  const trip=row=>row.trip?'<button type="button" class="status-cell wishlist-trip '+esc(row.trip.status)+'" data-wishlist-lead="'+row.trip.lead_id+'" data-admin-row-click-ignore aria-label="'+esc(row.trip.label+' : ouvrir le lead')+'">'+esc(row.trip.label)+'</button>':'<span class="wishlist-muted">Aucun</span>';
  function action(row){
    if(!row.action)return '';
    const label=BUTTONS[row.action],busy=pending.has(row.id),cancel=row.action==='cancel';
    const name=cancel?'Annuler la demande de retrait : '+row.client+', '+row.destination:'Demander à '+row.client+' de retirer '+row.destination+' de ses favoris';
    return '<button type="button" class="button compact'+(cancel?'':' soft')+'" data-wishlist-change="'+(cancel?'cancel':'ask')+'" data-id="'+esc(row.id)+'" data-admin-row-click-ignore aria-label="'+esc(name)+'"'+(busy?' disabled aria-busy="true"':'')+'>'+esc(label)+'</button>';
  }
  const state=row=>row.request?'<span class="wishlist-state is-'+row.request.status+'">'+esc(row.request.label)+'</span>':'';
  function schema(){
    const column=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:false,render:(value,type)=>type==='display'?esc(value||'—'):value??'',...extra});
    return [
      column('client','Client',{render:(value,type,row)=>type==='display'?client(row):value+(row.contact_id?'':' (sans fiche contact)')}),
      column('phone','Téléphone',{render:(value,type)=>type==='display'?whatsapp(value):value||''}),
      column('email','E-mail',{render:(value,type)=>type==='display'?mail(value):value||''}),
      column('destination','Destination'),
      column('trip','Voyage',{render:(value,type,row)=>type==='display'?trip(row):row.trip?.label||'Aucun'}),
      column('request','Retrait des favoris',{className:'wishlist-request-cell',render:(value,type,row)=>type==='display'?'<div class="wishlist-request">'+state(row)+action(row)+'</div>':row.request?.label||''})
    ];
  }
  window.PrototypeSkeleton.shapes.wishlistTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));
  window.PrototypeSkeleton.shapes.wishlistList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="wishlist-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:64%"></span><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar" style="width:80%"></span></div><span class="skeleton-bar skeleton-control" style="width:96px"></span></div>').join('')+'</div>';
  const pipeField=(key,caption)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="wishlist-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="wishlist-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'"></div></div>';
  const choices=items=>items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('');
  root.innerHTML='<header class="list-header wishlist-list-header"><div class="wishlist-pipeline crm-pipe-bar" data-lead-pipeline="wishlists">'+pipeField('stage','Étape')+pipeField('destination','Destination')+'</div><div id="wishlist-table-tools" class="table-tools"></div><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="wishlist-load-error" role="alert" hidden></div><div class="data-block wishlist-data-block"><div id="wishlist-table-region" class="table-region"><div id="wishlist-datatable"></div></div><div id="wishlist-list" class="wishlist-list" tabindex="-1" hidden></div></div><footer id="wishlist-table-pagination"></footer>';
  q('#wishlist-pipe-stage').innerHTML=choices(STAGES);
  window.PrototypeCollectionTable.arrangeToolbar(q('.wishlist-list-header'),{expand:'.pane-expand',tools:'#wishlist-table-tools',quick:'.wishlist-pipeline'});
  function showError(error){const host=q('.wishlist-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Favoris clients indisponibles.')+'</span><button type="button" class="button" data-wishlist-retry>Réessayer</button>';}
  // Stage counts cover every favourite; destination counts cover the current ones, as the classic tabs and filter.
  function syncPipeline(){
    window.TriplanPipelineDropdown.set(q('[data-pipe-field="stage"]'),stage,stageCounts);
    const menu=q('#wishlist-pipe-destination'),signature=JSON.stringify(destinations);
    if(signature!==destinationSignature){destinationSignature=signature;menu.innerHTML=choices([['','Toutes les destinations'],...destinations.map(item=>[String(item.id),item.title])]);}
    window.TriplanPipelineDropdown.set(q('[data-pipe-field="destination"]'),destination,{'':stageCounts?.all??0,...Object.fromEntries(destinations.map(item=>[String(item.id),item.count]))});
  }
  function highlight(){const ids=new Set(opened.map(String)),focused=String(selected),open=row=>row.contact_id&&ids.has('contact:'+row.contact_id),current=row=>row.contact_id&&focused==='contact:'+row.contact_id;
    q('#wishlist-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row?.id)return;node.classList.toggle('is-open',!!open(row));node.classList.toggle('is-selected',!!current(row));node.setAttribute('aria-current',String(!!current(row)));node.tabIndex=0;});
    q('#wishlist-list').querySelectorAll('.wishlist-list-row').forEach(node=>{const row=rows.find(item=>item.id===node.dataset.id);if(!row)return;node.classList.toggle('is-open',!!open(row));node.classList.toggle('is-selected',!!current(row));});}
  function emptyState(){const filtered=destination||table?.getDatatable().search();return window.PrototypeRecords.empty({title:none?'Aucun favori':'Aucun favori ne correspond',detail:none?'Aucun client n’a de destination en favori.':filtered?'Changez la recherche ou la destination.':'Aucun favori à cette étape.',action:null,glyph:'heart'});}
  function draw(){if(!wide)q('#wishlist-list').innerHTML=rows.length?rows.map(row=>'<article class="wishlist-list-row" data-id="'+esc(row.id)+'"><div class="wishlist-list-main"><strong>'+client(row)+'</strong><span class="wishlist-list-place">'+esc(row.destination)+' '+trip(row)+'</span><span class="wishlist-list-reach">'+[whatsapp(row.phone),mail(row.email)].filter(Boolean).join('<span aria-hidden="true"> · </span>')+'</span>'+state(row)+'</div><div class="wishlist-list-action">'+action(row)+'</div></article>').join(''):emptyState();highlight();}
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#wishlist-table-region').hidden=!wide;q('#wishlist-list').hidden=wide;q('#wishlist-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-wishlist-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-wishlist-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-wishlist-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-wishlist-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}
  async function loadRemote(input,callback){
    const ticket=++generation,silent=quiet;quiet=false;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;
    const dt=table?.getDatatable();releaseLoading?.();const clear=silent?null:window.PrototypeSkeleton.show(wide?q('#wishlist-table-region'):q('#wishlist-list'),wide?'table':'wishlistList');releaseLoading=clear;q('.wishlist-load-error').hidden=true;root.setAttribute('aria-busy','true');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await list({start:input.start||0,length:input.length||20,search:input.search?.value||'',signal:request.signal});if(ticket!==generation||!active||disposed)return;
      rows=result.rows;none=result.empty;destinations=result.destinations;stageCounts=Object.fromEntries(result.stages.map(item=>[String(item?.value),Math.max(0,Number(item?.count)||0)]));syncPipeline();
      // A destination with no favourite left drops out of the filter, as it leaves the classic select.
      if(destination&&!destinations.some(item=>String(item.id)===destination)){destination='';syncPipeline();queueMicrotask(()=>dt?.ajax.reload(null,true));}
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}
      callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();
    }catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}
    finally{clear?.();if(ticket===generation){fetching=false;releaseLoading=null;root.removeAttribute('aria-busy');}}
  }
  async function init(){await window.PrototypeCollectionTable.dependencies();if(disposed)return;table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-wishlists',mode:'server',tableId:'wishlists-workspace-table',hostSelector:'#wishlist-datatable',container:root,columnPrefsKey:'nextWishlistsCols',pageSizePrefsKey:'nextWishlistsPageSize',pageLength:20,rowIdPrefix:'wishlist-',selectable:false,serverSort:false,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,ordering:false,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucun favori',zeroRecords:'Aucun favori ne correspond'}},onRowClick:row=>{if(row?.contact_id)openContact(row.contact_id);}});const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);dt._triplanTableElement.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&event.key==='Enter'&&event.target.matches('tbody tr')){const row=dt.row(event.target).data();if(row?.contact_id){event.preventDefault();openContact(row.contact_id);}}},{signal:events.signal});dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#wishlist-table-tools').append(chrome.toolbar);q('#wishlist-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.wishlistPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#wishlist-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);}
  function openContact(id){Promise.resolve(api.openContact(Number(id))).catch(error=>api.notice(error.message));}
  function openLead(id){Promise.resolve(api.openLead(Number(id))).catch(error=>api.notice(error.message));}
  // « Demander le retrait » / « Annuler la demande »: the classic buttons, then the list again (state, counts, stage).
  async function change(button){
    const row=rows.find(item=>item.id===button.dataset.id),operation=button.dataset.wishlistChange;if(!row||pending.has(row.id)||!['ask','cancel'].includes(operation))return;
    // A server-mode draw would refetch: mark this row's buttons in place (table and compact list).
    pending.add(row.id);root.querySelectorAll('[data-wishlist-change]').forEach(node=>{if(node.dataset.id===row.id){node.disabled=true;node.setAttribute('aria-busy','true');}});
    try{const {data}=await call({operation,user_id:row.user_id,destination_id:row.destination_id});api.notice(String(data.message||(data.done?'Demande enregistrée.':'Rien n’a changé.')));}
    catch(error){api.notice(error.message);}
    finally{pending.delete(row.id);if(active&&!disposed){quiet=true;table?.getDatatable().ajax.reload(null,false);}}
  }
  function invalidate(){generation++;request?.abort();fetching=false;releaseLoading?.();releaseLoading=null;root.removeAttribute('aria-busy');}
  async function reload({quiet:silent=false,reset=false}={}){if(!active||disposed||!table||silent&&(fetching||pending.size||root.contains(document.activeElement)&&document.activeElement.matches('input')))return false;quiet=silent;table.getDatatable().ajax.reload(null,reset);return true;}
  async function activate(){active=true;resize();syncPipeline();q('.wishlist-load-error').hidden=true;const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.wishlist-data-block'),wide?'wishlistTable':'wishlistList'):null;try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}catch(error){showError(error);return false;}finally{clear?.();}}
  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='stage')stage=STAGES.some(([key])=>key===value)?value:'all';else if(event.detail.group==='destination')destination=value;
    syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});
  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-wishlist-contact')){event.stopPropagation();openContact(button.dataset.wishlistContact);}
    if(button.hasAttribute('data-wishlist-lead')){event.stopPropagation();openLead(button.dataset.wishlistLead);}
    if(button.hasAttribute('data-wishlist-change')){event.stopPropagation();void change(button);}
    if(button.hasAttribute('data-wishlist-retry'))void(table?reload():activate());
    if(button.hasAttribute('data-wishlist-zoom')){zoom=button.dataset.wishlistZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.wishlistZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeWishlistPage={mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,reload,invalidate,list,selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    // The shell search finds a favourite by client, phone, e-mail or destination and opens its contact.
    async search(query){const result=await list({search:query,length:8});return result.rows.filter(row=>row.contact_id).map(row=>({...row,id:row.contact_id,name:row.client,title:row.client,pipelineLabel:row.destination,trip:[row.phone,row.email].filter(Boolean).join(' · ')}));},
    focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},
    deactivate(){active=false;invalidate();return true;},hasPending:()=>pending.size>0,hasDraft:()=>false,table:()=>table?.getDatatable(),
    destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
