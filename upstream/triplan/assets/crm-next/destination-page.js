/* Destination catalogue content; table, filters, selection and workspace behavior stay shared. */
(() => {
  'use strict';
  const root=document.querySelector('#destinations-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',number=value=>value==null||value===''?'—':Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2});
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
  const key='triplan-next-destinations:'+String(window.TriplanNextConfig?.user?.id||'');
  // #644: « Corbeille » lists trashed destinations, hidden otherwise; they open read-only to be restored.
  const statuses={publish:'Public',private:'Non public',draft:'Brouillon',trash:'Corbeille'},tones={publish:'confirmed',private:'canceled',draft:'unpaid',trash:'canceled'};
  let api,table,initializing,active=false,disposed=false,fetching=false,creating=false,changing=false,request,generation=0,releaseLoading,removeResize,selectionObserver,wide=null,selected=null,opened=[],rows=[],canCreate=false,status=[],zoom=100,lastSignature='';
  try{const prefs=JSON.parse(sessionStorage.getItem(key)||'{}');status=(Array.isArray(prefs.status)?prefs.status:[]).filter(value=>Object.hasOwn(statuses,value));zoom=Math.max(50,Math.min(150,Math.round((Number(prefs.zoom)||100)/5)*5));}catch{}
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({status,zoom}));}catch{api?.notice('Préférences conservées en mémoire seulement.');}};
  const badge=row=>'<span class="status-cell '+(tones[row.post_status]||'')+'">'+esc(statuses[row.post_status]||row.status_label||'—')+'</span>';
  const safeUrl=value=>{try{const url=new URL(value,location.href);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  function actions(row){const url=row.post_status==='trash'?'':safeUrl(row.preview_url||row.public_url);return '<span class="destination-row-actions" data-admin-row-click-ignore><button type="button" class="icon-button" data-destination-open="'+row.id+'" aria-label="'+(row.can_edit?'Modifier ':'Ouvrir ')+esc(row.title)+'" title="Ouvrir la fiche">'+icon(row.can_edit?'pen':'folder-open')+'</button>'+(url?'<a class="icon-button" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="Aperçu de '+esc(row.title)+' (nouvel onglet)" title="Aperçu du site">'+icon('arrow-up-right-from-square')+'</a>':'')+'</span>';}
  const schema=()=>{
    const text=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type)=>type==='display'?esc(value==null||value===''?'—':value):value??'',...extra});
    const numeric=(name,title)=>text(name,title,{filterConfig:{type:'number'},render:(value,type)=>type==='display'?number(value):value});
    const choices=(name,title,options)=>text(name,title,{filterConfig:{type:'multi-select',options}});
    const counts=(name,title,extra=[])=>({...numeric(name,title),filterConfig:{type:'multi-select',options:[{value:'zero',label:'0'},{value:'positive',label:'> 0'},...extra]},filterValue:row=>row[name]==null?[]:[row[name]===0?'zero':'positive',...(row[name]>10?['gt10']:[]),...(row[name]>100?['gt100']:[])]});
    return [
      text('title','Titre',{width:'240px',render:(value,type,row)=>type==='display'?'<button class="table-contact-link destination-name" data-destination-open="'+row.id+'" data-admin-row-click-ignore>'+esc(value||'Sans titre')+'<i class="fa-solid fa-folder-open destination-open-marker" aria-hidden="true"></i></button>'+badge(row):value}),
      text('short_title','Titre court',{width:'180px'}),
      text('id','ID',{width:'100px'}),
      counts('editions_sale','Éditions en vente'),counts('editions_total','Éditions au total',[{value:'gt10',label:'> 10'},{value:'gt100',label:'> 100'}]),
      choices('scope','National / International',['National','International'].map(value=>({value,label:value}))),
      choices('hike','Randonnée',['Rando','Non rando'].map(value=>({value,label:value}))),
      choices('types','Type',()=>[...new Set(rows.flatMap(row=>row.types))].sort((a,b)=>a.localeCompare(b,'fr')).map(value=>({value,label:value}))),
      numeric('price','Prix par défaut (MAD)'),numeric('duration','Durée (jours)'),text('accomodation','Hébergement')
    ].map(column=>column.name==='types'?{...column,render:(value,type)=>type==='display'?esc((value||[]).join(', ')||'—'):(value||[]).join(', ')}:column);
  };
  window.PrototypeSkeleton.shapes.destinationTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));
  window.PrototypeSkeleton.shapes.destinationList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="destination-list-row"><span class="skeleton-bar skeleton-control" style="width:18px"></span><div class="skeleton-stack"><span class="skeleton-bar" style="width:76%"></span><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar" style="width:88%"></span></div><span class="skeleton-bar skeleton-control" style="width:56px"></span></div>').join('')+'</div>';
  root.innerHTML='<header class="list-header destination-list-header"><div class="destination-collection-tools"><label class="destination-status"><span class="sr-only">Publication</span><select multiple data-destination-status data-placeholder="Publication" aria-label="Publication">'+Object.entries(statuses).map(([value,label])=>'<option value="'+value+'" data-tone="'+tones[value]+'" '+(status.includes(value)?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div id="destination-table-tools" class="table-tools"></div><button type="button" class="icon-button" data-destination-videos aria-label="Bibliothèque vidéos" title="Bibliothèque vidéos">'+icon('circle-play')+'</button><button type="button" class="icon-button" data-destination-create aria-label="Créer une destination" title="Créer une destination" hidden>'+icon('plus')+'</button><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></div></header><div class="selection-bar destination-selection" hidden><span role="status"></span><button type="button" class="selection-action" data-destination-visibility aria-haspopup="menu" aria-expanded="false" hidden><span>Visibilité</span>'+icon('chevron-down')+'</button><button type="button" data-destination-open-selection>Ouvrir</button><button type="button" data-destination-clear-selection aria-label="Effacer la sélection">'+icon('xmark')+'</button></div><div class="data-block destination-data-block"><div class="destination-load-error" role="alert" hidden></div><div id="destination-table-region" class="table-region"><div id="destination-datatable"></div></div><div id="destination-list" class="destination-list" tabindex="-1" hidden></div></div><footer id="destination-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.destination-collection-tools'),{expand:'.pane-expand',tools:'#destination-table-tools',quick:'.destination-status',extras:['[data-destination-videos]','[data-destination-create]']});
  const events=new AbortController();
  function model(row){const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Une destination reçue est invalide.');const numeric=key=>row[key]==null||row[key]===''?null:Number.isFinite(Number(row[key]))?Number(row[key]):null;return {...row,id,title:String(row.title||''),name:String(row.title||''),short_title:String(row.short_title||''),types:Array.isArray(row.types)?row.types.map(String):[],price:numeric('price'),duration:numeric('duration'),editions_sale:numeric('editions_sale'),editions_total:numeric('editions_total'),can_edit:row.can_edit===true,can_change_visibility:row.can_change_visibility===true};}
  async function listing({signal}={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',signal,body:new URLSearchParams({action:'triplan_next_destination_collection',operation:'list',nonce:config.nonce})});let result;try{result=await response.json();}catch{throw Error('Réponse des destinations indisponible.');}
    if(!response.ok||result?.success!==true)throw Error(result?.data?.message||'Impossible de charger les destinations.');return result.data;
  }
  function visibleRows(){return status.length?rows.filter(row=>status.includes(row.post_status)):rows.filter(row=>row.post_status!=='trash');}
  const selectedRows=()=>{const ids=new Set([...(table?.getDatatable()._triplanSelectedIds||[])].map(String));return rows.filter(row=>ids.has(String(row.id)));};
  function filteredRows(){return table?.getDatatable().rows({search:'applied',order:'applied'}).data().toArray()||visibleRows();}
  function errorView(error){const host=q('.destination-load-error');host.hidden=false;host.innerHTML='<p>'+esc(error.message||'Destinations indisponibles.')+'</p><button type="button" class="button" data-destination-retry>Réessayer</button>';}
  function refresh(reset=false){if(!table)return;const dt=table.getDatatable();table.currentData=visibleRows();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(reset);}
  function syncSelection(){const dt=table?.getDatatable(),ids=dt?._triplanSelectedIds||new Set(),bar=q('.destination-selection'),button=bar.querySelector('[data-destination-visibility]');if(!changing)bar.querySelector('span').textContent=ids.size+' sélectionnée'+(ids.size>1?'s':'');button.hidden=!api?.visibility||!selectedRows().some(row=>row.can_change_visibility);bar.querySelectorAll('button').forEach(node=>node.disabled=changing);window.PrototypeCollectionTable.selection(bar,ids.size);q('#destination-list').querySelectorAll('[data-destination-select]').forEach(input=>{input.checked=ids.has(String(input.dataset.destinationSelect));});}
  function highlight(){const ids=new Set(opened.map(String)),focused=String(selected);q('#destination-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;node.classList.toggle('is-open',ids.has('destination:'+row.id));node.classList.toggle('is-selected',focused==='destination:'+row.id);node.setAttribute('aria-current',String(focused==='destination:'+row.id));node.tabIndex=0;node.querySelector('.dt-select-checkbox')?.setAttribute('aria-label','Sélectionner '+row.title);});q('#destination-list').querySelectorAll('.destination-list-row').forEach(node=>{node.classList.toggle('is-open',ids.has('destination:'+node.dataset.id));node.classList.toggle('is-selected',focused==='destination:'+node.dataset.id);node.setAttribute('aria-current',String(focused==='destination:'+node.dataset.id));});}
  function draw(){
    if(!table)return;
    if(!wide){const data=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#destination-list').innerHTML=data.length?data.map(row=>'<article class="destination-list-row" data-id="'+row.id+'"><label class="destination-list-select"><span class="sr-only">Sélectionner '+esc(row.title)+'</span><input type="checkbox" data-destination-select="'+row.id+'"></label><button class="destination-list-open" type="button" data-destination-open="'+row.id+'"><strong>'+esc(row.title||'Sans titre')+'<i class="fa-solid fa-folder-open destination-open-marker" aria-hidden="true"></i></strong><span>'+esc(row.short_title||row.scope||'—')+'</span><span class="destination-list-facts"><span>'+number(row.editions_sale)+' en vente / '+number(row.editions_total)+' éditions</span><span>'+number(row.price)+(row.price==null?'':' MAD')+'</span></span></button><div class="destination-list-actions">'+badge(row)+actions(row)+'</div></article>').join(''):window.PrototypeRecords.empty({title:'Aucune destination',detail:'Aucune destination ne correspond à ces filtres.',action:null,glyph:'map-location-dot'});}
    highlight();syncSelection();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);root.classList.toggle('destination-table-view',wide);q('#destination-table-region').hidden=!wide;q('#destination-list').hidden=wide;q('#destination-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-destination-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-destination-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-destination-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-destination-zoom="reset"]').textContent=zoom+' %';stepper.querySelector('[data-destination-zoom="-5"]').disabled=zoom<=50;stepper.querySelector('[data-destination-zoom="5"]').disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-destinations',mode:'local',tableId:'destinations-workspace-table',hostSelector:'#destination-datatable',container:root,data:visibleRows(),columnPrefsKey:'nextDestinationsCols',pageSizePrefsKey:'nextDestinationsPageSize',pageLength:20,rowIdPrefix:'destination-',localDataSort:true,selectable:true,columns:schema(),localDatatableOverrides:{language:{emptyTable:'Aucune destination disponible',zeroRecords:'Aucune destination ne correspond aux filtres'}},onRowClick:row=>open(row.id),afterMount:(dt,element)=>{userPrefs[dt._triplanColumnWidthPrefsKey] ||= {title:240,short_title:180,id:100,editions_sale:120,editions_total:120,scope:165,hike:120,types:160,price:170,duration:115,accomodation:175};applyAdminDatatableColumnWidths(element,dt._triplanColumnWidthPrefsKey);element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#destination-table-tools').append(chrome.toolbar);q('#destination-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();}, {capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.destinationPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);
    window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#destination-table-region'));selectionObserver=new MutationObserver(syncSelection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseLoading?.();releaseLoading=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    if(!active||!api||disposed||quiet&&(fetching||creating))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.destination-load-error').hidden=true;
    const clear=!quiet?window.PrototypeSkeleton.show(wide?table.getDatatable()._triplanTableElement:q('#destination-list'),wide?'table':'destinationList'):null;releaseLoading=clear;
    try{const result=await(api.list||listing)({signal:request.signal});if(ticket!==generation||!active||disposed)return false;if(!Array.isArray(result?.rows)||result.total!==result.rows.length)throw Error('La liste des destinations est incomplète.');const next=result.rows.map(model),signature=JSON.stringify(next);
      rows=next;canCreate=result.canCreate===true;q('[data-destination-create]').hidden=!canCreate;
      q('[data-destination-status]').querySelectorAll('option').forEach(option=>option.dataset.count=rows.filter(row=>row.post_status===option.value).length);window.PrototypeControls.enhance(q('.destination-status'));
      const dt=table.getDatatable(),valid=new Set(rows.map(row=>String(row.id)));dt._triplanSelectedIds?.forEach(id=>{if(!valid.has(String(id)))dt._triplanSelectedIds.delete(id);});
      if(signature!==lastSignature){lastSignature=signature;refresh(false);}else syncSelection();return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')errorView(error);return false;}
    finally{clear?.();if(ticket===generation){releaseLoading=null;fetching=false;root.removeAttribute('aria-busy');}}
  }
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  // #644: « Visibilité » for the selection with the classic rules: hidden, a public destination becomes private
  // and a draft stays a draft. Each one is saved in turn through its record, under its lease (api.visibility).
  function visibility(trigger){
    if(changing||!api.visibility)return;const chosen=selectedRows();
    window.PrototypeRecords.openMenu(trigger,[{action:'publish',label:'Rendre public',icon:'eye'},{action:'private',label:'Rendre non public',icon:'eye-slash'}],choice=>void changeVisibility(choice==='publish',chosen).catch(error=>api.notice(error.message)),{label:'Visibilité des destinations sélectionnées',heading:'Visibilité'});
  }
  async function changeVisibility(publish,chosen){
    const target=row=>publish?'publish':row.post_status==='draft'?'draft':'private',plural=count=>count>1?'s':'';
    const ready=chosen.filter(row=>row.can_change_visibility&&target(row)!==row.post_status),ignored=chosen.length-ready.length;
    if(!ready.length){api.notice(publish?'Les destinations sélectionnées sont déjà publiques.':'Les destinations sélectionnées sont déjà non publiques.');return;}
    const blocked=api.blocked?.(ready.map(row=>row.id));if(blocked){api.notice(blocked);return;}
    const label=ready.length+' destination'+plural(ready.length),note=ignored?' '+ignored+' ignorée'+plural(ignored)+' : déjà dans cet état ou non modifiable'+plural(ignored)+'.':'';
    if(!await api.confirm(publish?'Rendre '+label+' publique'+plural(ready.length)+' ?':'Rendre '+label+' non publique'+plural(ready.length)+' ?',(ready.length>1?(publish?'Les destinations et leur contenu seront accessibles sur le site.':'Les destinations seront masquées du site public. Un brouillon reste un brouillon. Les réservations existantes sont conservées.'):(publish?'La destination et son contenu seront accessibles sur le site.':'La destination sera masquée du site public. Un brouillon reste un brouillon. Les réservations existantes sont conservées.'))+note))return;
    if(changing||disposed)return;changing=true;syncSelection();root.setAttribute('aria-busy','true');
    const status=q('.destination-selection span'),done=[],failed=[];let interrupted=false;
    try{
      for(const [index,row] of ready.entries()){
        status.textContent='Enregistrement '+(index+1)+'/'+ready.length+'…';
        try{await api.visibility(row.id,publish);done.push(row);}
        // A refusal is this destination's result; a lost answer stops the run, as the edition bulk actions do.
        catch(error){failed.push({row,message:error.message});if(error.saved||error.uncertain){interrupted=true;break;}}
      }
    }finally{
      changing=false;root.removeAttribute('aria-busy');
      const dt=table?.getDatatable();if(dt){const keep=new Set(dt._triplanSelectedIds||[]);done.forEach(row=>keep.delete(String(row.id)));window.setAdminDatatableBulkSelection(dt,[...keep]);}
      if(!disposed){await reload({quiet:true});syncSelection();}
      // An open destination saved during the run waited for the page to be idle before showing its new status.
      api.onIdle?.();
    }
    const changed=done.length+' destination'+plural(done.length)+' rendue'+plural(done.length)+(publish?' publique':' non publique')+plural(done.length)+'.';
    if(!failed.length){api.notice(changed);return;}
    const first=failed[0];
    api.notice((done.length?changed+' ':'')+(interrupted?'Connexion interrompue après '+(done.length+failed.length)+'/'+ready.length+' : relisez la liste avant de reprendre. ':failed.length+' refusée'+plural(failed.length)+'. ')+first.row.title+' : '+first.message);
  }
  function filters(openModal=body=>api.modal('Filtres des destinations',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function create(){if(!canCreate||creating||!window.CrmCreate)return false;creating=true;void window.CrmCreate.open('destination',{returnFocus:document.activeElement,onCreated:async result=>{creating=false;await api.open(Number(result.id));void reload({quiet:true});}}).catch(error=>api.notice(error.message)).finally(()=>{creating=false;api.onIdle?.();});return true;}
  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-destination-open')){event.stopPropagation();open(button.dataset.destinationOpen);}
    if(button.hasAttribute('data-destination-create'))create();if(button.hasAttribute('data-destination-videos'))void window.TriplanDestinationVideos.open({api:window.TriplanNextDestinations,confirm:api.confirm}).then(library=>{if(library)api.videos?.(library);});if(button.hasAttribute('data-destination-retry'))void activate();
    if(button.hasAttribute('data-destination-visibility'))visibility(button);
    if(button.hasAttribute('data-destination-open-selection')){const ids=[...(table?.getDatatable()._triplanSelectedIds||[])];void(async()=>{for(const id of ids)await api.open(Number(id));})().catch(error=>api.notice(error.message));}
    if(button.hasAttribute('data-destination-clear-selection')){window.clearAdminDatatableBulkSelection(table.getDatatable());syncSelection();}
    if(button.hasAttribute('data-destination-zoom')){zoom=button.dataset.destinationZoom==='reset'?100:Math.max(50,Math.min(150,zoom+Number(button.dataset.destinationZoom)));persist();window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  root.addEventListener('change',event=>{if(event.target.matches('[data-destination-status]')){status=[...event.target.selectedOptions].map(option=>option.value);persist();refresh(true);}if(event.target.matches('[data-destination-select]')){const dt=table.getDatatable(),ids=new Set(dt._triplanSelectedIds||[]),id=event.target.dataset.destinationSelect;event.target.checked?ids.add(id):ids.delete(id);window.setAdminDatatableBulkSelection(dt,[...ids]);syncSelection();}},{signal:events.signal});
  async function activate(){active=true;resize();q('.destination-load-error').hidden=true;const clear=!table?window.PrototypeSkeleton.show(q('.destination-data-block'),wide?'destinationTable':'destinationList'):null;try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();return await reload();}catch(error){errorView(error);return false;}finally{clear?.();}}
  window.PrototypeDestinationPage={mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,deactivate(){if(creating||changing)return false;active=false;invalidate();return true;},reload,invalidate,filters,create,selected(id,ids=[]){selected=id;opened=ids;if(active)highlight();},search(query){const term=normalize(query);return filteredRows().filter(row=>normalize(row.id+' '+row.title+' '+row.short_title).includes(term)).slice(0,8).map(row=>({...row,pipelineLabel:'Destination',trip:row.short_title}));},focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},table:()=>table?.getDatatable(),hasPending:()=>creating||changing,hasDraft:()=>false,destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();selectionObserver?.disconnect();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
