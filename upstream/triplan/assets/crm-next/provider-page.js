/* Provider directory (#645): the classic Prestataires columns and type filter; table, filters, selection and workspace behavior stay shared. */
(() => {
  'use strict';
  const root=document.querySelector('#providers-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
  const score=value=>value==null?'—':Number(value).toLocaleString('fr-FR',{maximumFractionDigits:1})+' / 10';
  const key='triplan-next-providers:'+String(window.TriplanNextConfig?.user?.id||'');
  let api,table,initializing,active=false,disposed=false,fetching=false,request,generation=0,releaseLoading,removeResize,selectionObserver,wide=null,selected=null,opened=[],rows=[],types=[],chosen=[],zoom=100,lastSignature='';
  try{const prefs=JSON.parse(sessionStorage.getItem(key)||'{}');chosen=Array.isArray(prefs.types)?prefs.types.map(String):[];zoom=Math.max(50,Math.min(150,Math.round((Number(prefs.zoom)||100)/5)*5));}catch{}
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({types:chosen,zoom}));}catch{api?.notice('Préférences conservées en mémoire seulement.');}};
  const inactive=row=>row.active?'':'<span class="status-cell">Inactif</span>';
  const join=values=>values.length?values.join(', '):'—';
  const schema=()=>{
    const text=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type)=>type==='display'?esc(value==null||value===''?'—':value):value??'',...extra});
    const choices=values=>()=>[...new Set(values())].filter(Boolean).sort((a,b)=>a.localeCompare(b,'fr')).map(value=>({value,label:value}));
    return [
      text('name','Prestataire',{width:'240px',render:(value,type,row)=>type==='display'?'<button class="table-contact-link destination-name" data-provider-open="'+row.id+'" data-admin-row-click-ignore>'+esc(value||'Sans nom')+'<i class="fa-solid fa-folder-open destination-open-marker" aria-hidden="true"></i></button>'+inactive(row):value}),
      text('id','ID',{width:'90px'}),
      text('type_label','Type',{filterConfig:{type:'multi-select',options:choices(()=>rows.map(row=>row.type_label))}}),
      text('city','Lieu',{filterConfig:{type:'multi-select',options:choices(()=>rows.map(row=>row.city))}}),
      text('phone','Téléphone'),text('email','E-mail'),
      text('invoice_label','Facture',{filterConfig:{type:'multi-select',options:()=>[{value:'Oui',label:'Oui'},{value:'Non',label:'Non'}]}}),
      text('convention_text','Convention'),
      text('files_text','Pièces jointes'),
      text('contacts_text','Contacts liés'),
      {data:'comments_count',name:'comments_count',title:'Commentaires',defaultContent:0,filterable:false,render:(value,type)=>type==='display'?esc(String(value||0)):value},
      {data:'score',name:'score',title:'Note',defaultContent:'',filterable:true,filterConfig:{type:'number'},render:(value,type)=>type==='display'?esc(score(value)):value??''}
    ];
  };
  window.PrototypeSkeleton.shapes.providerTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));
  window.PrototypeSkeleton.shapes.providerList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="destination-list-row"><span class="skeleton-bar skeleton-control" style="width:18px"></span><div class="skeleton-stack"><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:46%"></span><span class="skeleton-bar" style="width:84%"></span></div><span class="skeleton-bar skeleton-control" style="width:56px"></span></div>').join('')+'</div>';
  root.innerHTML='<header class="list-header destination-list-header"><div class="destination-collection-tools">'+window.PrototypeSegments.html('Vues prestataires',[['prestataires','Prestataires'],['tarifs-transport','Tarifs transport']],'prestataires',{className:'prestataires-views'})+'<label class="destination-status provider-types"><span class="sr-only">Type</span><select multiple data-provider-type data-placeholder="Type" aria-label="Type de prestataire"></select></label><div id="provider-table-tools" class="table-tools"></div><button type="button" class="icon-button" data-provider-create aria-label="Créer un prestataire" title="Créer un prestataire" hidden>'+icon('plus')+'</button><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></div></header><div class="selection-bar destination-selection" hidden><span role="status"></span><button type="button" data-provider-open-selection>Ouvrir</button><button type="button" data-provider-clear-selection aria-label="Effacer la sélection">'+icon('xmark')+'</button></div><div class="data-block destination-data-block"><div class="destination-load-error" role="alert" hidden></div><div id="provider-table-region" class="table-region"><div id="provider-datatable"></div></div><div id="provider-list" class="destination-list" tabindex="-1" hidden></div></div><footer id="provider-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.destination-collection-tools'),{expand:'.pane-expand',tools:'#provider-table-tools',quick:['.prestataires-views','.provider-types'],extras:'[data-provider-create]'});
  // CRM Next creation (#645): the same roles as the classic « Nouveau prestataire ».
  let creating=false;const canCreate=()=>Boolean(window.CrmCreate&&window.TriplanNextConfig?.creationTypes?.provider);q('[data-provider-create]').hidden=!canCreate();
  function create(){if(!canCreate()||creating)return false;creating=true;void window.CrmCreate.open('provider',{returnFocus:document.activeElement,onCreated:async result=>{creating=false;await api.open(Number(result.id));void reload({quiet:true});}}).catch(error=>api.notice(error.message)).finally(()=>{creating=false;api.onIdle?.();});return true;}
  const events=new AbortController(),unmountSegments=window.PrototypeSegments.mount(root);
  function model(row){
    const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Un prestataire reçu est invalide.');
    const files=Array.isArray(row.files)?row.files.map(String):[],contacts=Array.isArray(row.contacts)?row.contacts.map(contact=>({id:Number(contact?.id),name:String(contact?.name||'')})):[];
    const value=row.score==null||row.score===''||!Number.isFinite(Number(row.score))?null:Number(row.score);
    return {id,name:String(row.name||''),type:String(row.type||''),type_label:String(row.type_label||'Type à préciser'),city:String(row.city||''),phone:String(row.phone||''),email:String(row.email||''),
      invoice:row.invoice===true,invoice_label:row.invoice===true?'Oui':'Non',convention_text:String(row.convention_text||''),files,files_text:join(files),contacts,contacts_text:join(contacts.map(contact=>contact.name).filter(Boolean)),
      comments_count:Math.max(0,Number(row.comments_count)||0),score:value,active:row.active!==false,can_edit:row.can_edit===true,readable:row.readable!==false};
  }
  function visibleRows(){return chosen.length?rows.filter(row=>chosen.includes(row.type)):rows;}
  function filteredRows(){return table?.getDatatable().rows({search:'applied',order:'applied'}).data().toArray()||visibleRows();}
  function errorView(error){const host=q('.destination-load-error');host.hidden=false;host.innerHTML='<p>'+esc(error.message||'Prestataires indisponibles.')+'</p><button type="button" class="button" data-provider-retry>Réessayer</button>';}
  function refresh(reset=false){if(!table)return;const dt=table.getDatatable();table.currentData=visibleRows();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(reset);}
  function syncSelection(){const dt=table?.getDatatable(),ids=dt?._triplanSelectedIds||new Set(),bar=q('.destination-selection');bar.querySelector('span').textContent=ids.size+' sélectionné'+(ids.size>1?'s':'');window.PrototypeCollectionTable.selection(bar,ids.size);q('#provider-list').querySelectorAll('[data-provider-select]').forEach(input=>{input.checked=ids.has(String(input.dataset.providerSelect));});}
  function highlight(){const ids=new Set(opened.map(String)),focused=String(selected);q('#provider-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;node.classList.toggle('is-open',ids.has('provider:'+row.id));node.classList.toggle('is-selected',focused==='provider:'+row.id);node.setAttribute('aria-current',String(focused==='provider:'+row.id));node.tabIndex=0;node.querySelector('.dt-select-checkbox')?.setAttribute('aria-label','Sélectionner '+row.name);});q('#provider-list').querySelectorAll('.destination-list-row').forEach(node=>{node.classList.toggle('is-open',ids.has('provider:'+node.dataset.id));node.classList.toggle('is-selected',focused==='provider:'+node.dataset.id);node.setAttribute('aria-current',String(focused==='provider:'+node.dataset.id));});}
  function draw(){
    if(!table)return;
    if(!wide){const data=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#provider-list').innerHTML=data.length?data.map(row=>'<article class="destination-list-row provider-list-row" data-id="'+row.id+'"><label class="destination-list-select"><span class="sr-only">Sélectionner '+esc(row.name)+'</span><input type="checkbox" data-provider-select="'+row.id+'"></label><button class="destination-list-open" type="button" data-provider-open="'+row.id+'"><strong>'+esc(row.name||'Sans nom')+'<i class="fa-solid fa-folder-open destination-open-marker" aria-hidden="true"></i></strong><span>'+esc([row.type_label,row.city].filter(Boolean).join(' · '))+'</span><span class="destination-list-facts"><span>'+esc(row.phone||'Sans téléphone')+'</span><span>'+esc(row.contacts.length+' contact'+(row.contacts.length>1?'s':''))+'</span></span></button><div class="destination-list-actions">'+inactive(row)+'</div></article>').join(''):window.PrototypeRecords.empty({title:'Aucun prestataire',detail:'Aucun prestataire ne correspond à ces filtres.',action:null,glyph:'handshake'});}
    highlight();syncSelection();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);root.classList.toggle('destination-table-view',wide);q('#provider-table-region').hidden=!wide;q('#provider-list').hidden=wide;q('#provider-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-provider-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-provider-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-provider-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-provider-zoom="reset"]').textContent=zoom+' %';stepper.querySelector('[data-provider-zoom="-5"]').disabled=zoom<=50;stepper.querySelector('[data-provider-zoom="5"]').disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  // Type options with their unfiltered counts, as the classic pipeline tabs.
  function typeOptions(){
    const select=q('[data-provider-type]'),known=new Set(types.map(type=>type.value));chosen=chosen.filter(value=>known.has(value));
    window.PrototypeControls.release?.(q('.provider-types'));
    select.innerHTML=types.map(type=>'<option value="'+esc(type.value)+'" data-count="'+rows.filter(row=>row.type===type.value).length+'"'+(chosen.includes(type.value)?' selected':'')+'>'+esc(type.label)+'</option>').join('');
    window.PrototypeControls.enhance(q('.provider-types'));
  }
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-providers',mode:'local',tableId:'providers-workspace-table',hostSelector:'#provider-datatable',container:root,data:visibleRows(),columnPrefsKey:'nextProvidersCols',pageSizePrefsKey:'nextProvidersPageSize',pageLength:20,rowIdPrefix:'provider-',localDataSort:true,selectable:true,columns:schema(),localDatatableOverrides:{order:[[0,'asc']],language:{emptyTable:'Aucun prestataire disponible',zeroRecords:'Aucun prestataire ne correspond aux filtres'}},onRowClick:row=>open(row.id),afterMount:(dt,element)=>{userPrefs[dt._triplanColumnWidthPrefsKey] ||= {name:240,id:90,type_label:140,city:150,phone:150,email:200,invoice_label:100,convention_text:240,files_text:180,contacts_text:220,comments_count:120,score:100};applyAdminDatatableColumnWidths(element,dt._triplanColumnWidthPrefsKey);element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#provider-table-tools').append(chrome.toolbar);q('#provider-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.providerPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);
    window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#provider-table-region'));selectionObserver=new MutationObserver(syncSelection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseLoading?.();releaseLoading=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    if(!active||!api||disposed||quiet&&fetching)return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.destination-load-error').hidden=true;
    const clear=!quiet?window.PrototypeSkeleton.show(wide?table.getDatatable()._triplanTableElement:q('#provider-list'),wide?'table':'providerList'):null;releaseLoading=clear;
    try{const result=await api.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;if(!Array.isArray(result?.rows)||result.total!==result.rows.length)throw Error('La liste des prestataires est incomplète.');const next=result.rows.map(model),signature=JSON.stringify(next);
      rows=next;types=(Array.isArray(result.types)?result.types:[]).map(type=>({value:String(type?.value||''),label:String(type?.label||'')})).filter(type=>type.value);typeOptions();
      const dt=table.getDatatable(),valid=new Set(rows.map(row=>String(row.id)));dt._triplanSelectedIds?.forEach(id=>{if(!valid.has(String(id)))dt._triplanSelectedIds.delete(id);});
      if(signature!==lastSignature){lastSignature=signature;refresh(false);}else syncSelection();return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')errorView(error);return false;}
    finally{clear?.();if(ticket===generation){releaseLoading=null;fetching=false;root.removeAttribute('aria-busy');}}
  }
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  function filters(openModal=body=>api.modal('Filtres des prestataires',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-provider-open')){event.stopPropagation();open(button.dataset.providerOpen);}
    if(button.hasAttribute('data-provider-retry'))void activate();if(button.hasAttribute('data-provider-create'))create();
    if(button.hasAttribute('data-provider-open-selection')){const ids=[...(table?.getDatatable()._triplanSelectedIds||[])];void(async()=>{for(const id of ids)await api.open(Number(id));})().catch(error=>api.notice(error.message));}
    if(button.hasAttribute('data-provider-clear-selection')){window.clearAdminDatatableBulkSelection(table.getDatatable());syncSelection();}
    if(button.hasAttribute('data-provider-zoom')){zoom=button.dataset.providerZoom==='reset'?100:Math.max(50,Math.min(150,zoom+Number(button.dataset.providerZoom)));persist();window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  root.addEventListener('change',event=>{if(event.target.matches('[data-provider-type]')){chosen=[...event.target.selectedOptions].map(option=>option.value);persist();refresh(true);}if(event.target.matches('[data-provider-select]')){const dt=table.getDatatable(),ids=new Set(dt._triplanSelectedIds||[]),id=event.target.dataset.providerSelect;event.target.checked?ids.add(id):ids.delete(id);window.setAdminDatatableBulkSelection(dt,[...ids]);syncSelection();}},{signal:events.signal});
  // « Tarifs transport » is a full-width pivot table (#871): the app swaps the view; this list stays its first view.
  root.addEventListener('segmentchange',event=>{if(!event.target.closest('.prestataires-views')||event.detail.value!=='tarifs-transport')return;window.PrototypeSegments.sync(q('.prestataires-views'),'prestataires');api?.onView?.('tarifs-transport');},{signal:events.signal});
  async function activate(){active=true;resize();q('.destination-load-error').hidden=true;const clear=!table?window.PrototypeSkeleton.show(q('.destination-data-block'),wide?'providerTable':'providerList'):null;try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();return await reload();}catch(error){errorView(error);return false;}finally{clear?.();}}
  window.PrototypeProviderPage={mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,deactivate(){if(creating)return false;active=false;invalidate();return true;},reload,invalidate,filters,create,selected(id,ids=[]){selected=id;opened=ids;if(active)highlight();},
    search(query){const term=normalize(query);return filteredRows().filter(row=>normalize(row.id+' '+row.name+' '+row.city+' '+row.type_label+' '+row.phone+' '+row.email+' '+row.contacts_text).includes(term)).slice(0,8).map(row=>({...row,title:row.name,pipelineLabel:row.type_label,trip:row.city||row.phone}));},
    focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},table:()=>table?.getDatatable(),hasPending:()=>false,hasDraft:()=>false,
    destroy(){disposed=true;active=false;invalidate();events.abort();unmountSegments?.();removeResize?.();selectionObserver?.disconnect();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
