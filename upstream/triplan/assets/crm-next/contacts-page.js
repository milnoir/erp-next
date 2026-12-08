/* Contacts module (#1117, ERP Next phase 6): the contacts list. A server list with a status pipeline, optional flags,
   a trash view, column filters and a narrow list when the pane is under 620 px. The application describes its
   contacts in hook contactsPage before this file loads (docs/crm-next-core.md): its statuses, flags and columns, its
   transport (list, counts, cities) and its creation. The module's own description (contact-host.js) reads
   crm_next_contacts; Triplan's (contact-segments.js) reads its B2C, B2B and provider segments. */

(() => {

  'use strict';

  const {t,tn}=window.CrmNextI18n;

  const root=document.querySelector('#contacts-page'),pane=document.querySelector('.list-pane'),spec=window.CrmNextHooks?.get('contactsPage');if(!root||!pane||!spec)return;

  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',dash=value=>value==null||value===''?'—':value;

  const noun=spec.noun||t('contact'),prefs=spec.prefs||'crmNextContacts',statusField=spec.statusField||'status';

  // Statuses [value, label, colour] and flags [value, label] are optional; without them the pipeline hides that menu.
  const statuses=spec.statuses||[],statusLabel=Object.fromEntries(statuses.map(([value,label])=>[value,label])),flags=spec.flags||[];

  const count=value=>window.CrmNextI18n.number(Number(value||0));

  const statusOf=row=>spec.status?spec.status(row):row[statusField]||statuses[0]?.[0]||'',statusText=row=>spec.statusText?.(row)||statusLabel[statusOf(row)]||statusOf(row);

  const badge=row=>'<span class="status-cell '+esc(statusOf(row))+'">'+esc(statusText(row))+'</span>';

  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],selected=null,opened=[],request,generation=0,fetching=false,releaseLoading,removeResize,selectionObserver,zoom=100,status='',flag='',trash=false,counts=null,countRequest,creating=false;

  const events=new AbortController();

  // The application's transport answers {rows, total, filtered, requestPayload} for the table state and this page's choices.
  async function list({start=0,length=20,search='',filters={},sort={},signal}={}){
    const result=await spec.list({start,length,search,filters,sort,status,flag,trash},signal);
    if(!Array.isArray(result?.rows)||!Number.isFinite(Number(result.total))||!Number.isFinite(Number(result.filtered)))throw Error(t('Nombre de résultats indisponible.'));
    return {rows:result.rows,total:Number(result.total),filtered:Number(result.filtered),requestPayload:result.requestPayload};
  }

  let cityOptions=null;
  // City choices come from the application, loaded when the filter opens; a failure offers none instead of stale values.
  const cities=()=>cityOptions||=spec.cities().catch(()=>{cityOptions=null;return [];});

  // The application's columns(helpers) builds the table from these column builders.
  function schema(){

    const column=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:true,render:(value,type)=>type==='display'?esc(dash(value)):value??'',...extra});

    const text=(name,title,extra={})=>column(name,title,{filterable:true,filterConfig:{type:'text-multi'},...extra});

    const figure=(name,title,format,extra={})=>column(name,title,{className:'dt-right',render:(value,type)=>type==='display'?esc(format(value)):type==='export'?format(value):Number(value||0),...extra});

    const buckets=values=>({filterable:true,filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))}});

    const statusColumn=column(statusField,t('Statut'),{orderable:spec.statusOrderable!==false,filterable:true,filterConfig:{type:'multi-select',options:statuses.map(([value,label,color])=>({value,label,color}))},render:(value,type,row)=>type==='display'?badge(row):statusText(row)});

    const name=text('full_name',t('Nom complet'),{filterConfig:{type:'name-multi'},render:(value,type,row)=>{const label=value||[row.first_name,row.last_name].filter(Boolean).join(' ')||t('Contact #{id}',{id:row.id});return type==='display'?'<button type="button" class="table-contact-link" data-contact="'+Number(row.id)+'" data-admin-row-click-ignore>'+esc(label)+'<i class="fa-solid fa-folder-open contact-open-marker" aria-hidden="true"></i></button>':label;}});

    const city=column('city',t('Ville'),{filterable:true,filterConfig:spec.cities?{type:'multi-select',options:cities}:{type:'text-multi'}});

    return spec.columns({column,text,figure,buckets,status:statusColumn,name,city,esc,dash,count});

  }

  window.PrototypeSkeleton.shapes.contactTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));

  window.PrototypeSkeleton.shapes.contactList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="contact-list-row"><span class="skeleton-bar skeleton-control" style="width:18px"></span><div class="skeleton-stack"><span class="skeleton-bar" style="width:68%"></span><span class="skeleton-bar" style="width:52%"></span></div><span class="skeleton-bar skeleton-control" style="width:56px"></span></div>').join('')+'</div>';

  const pipeField=(key,caption,choices)=>'<div class="crm-pipe-field" data-pipe-field="'+esc(key)+'" data-caption="'+esc(caption)+'"><button class="crm-pipe-trigger" popovertarget="contact-pipe-'+esc(key)+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+esc(caption)+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="contact-pipe-'+esc(key)+'" popover="auto" role="menu" aria-label="'+esc(caption)+'">'+choices.map(([value,label,className])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label class="'+esc(className||'')+'">'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';

  root.innerHTML='<header class="list-header contact-list-header"><div class="contact-pipeline crm-pipe-bar" data-lead-pipeline="contacts">'+(statuses.length?pipeField(statusField,t('Statut'),[['',t('Tous les statuts'),''],...statuses.map(([value,label])=>[value,label,'status-cell '+value])]):'')+(flags.length?pipeField('contact_flag',t('Communication'),[['',t('Tous les contacts'),''],...flags]):'')+'</div><button class="crm-pipe-trash" data-contacts-trash aria-pressed="false" title="'+t('Corbeille')+'" aria-label="'+t('Corbeille')+'">'+icon('trash-can')+'<span class="sr-only">'+t('Corbeille')+'</span></button><div id="contact-table-tools" class="table-tools"></div><button type="button" class="icon-button" data-contacts-create aria-label="'+esc(t('Créer un {noun}',{noun}))+'" title="'+esc(t('Créer un {noun}',{noun}))+'" hidden>'+icon('plus')+'</button><button class="pane-expand" data-action="view" aria-label="'+t('Agrandir la liste')+'" title="'+t('Agrandir la liste')+'">'+icon('expand')+'<span>'+t('Agrandir')+'</span></button></header><div class="selection-bar contact-selection" hidden><span role="status"></span><button type="button" data-contacts-open-selection>'+t('Ouvrir')+'</button><button type="button" data-contacts-clear-selection aria-label="'+t('Effacer la sélection')+'">'+icon('xmark')+'</button></div><div class="contact-load-error" role="alert" hidden></div><div class="data-block contact-data-block"><div id="contact-table-region" class="table-region"><div id="contact-datatable"></div></div><div id="contact-list" class="contact-list" tabindex="-1" hidden></div></div><footer id="contact-table-pagination"></footer>';

  window.PrototypeCollectionTable.arrangeToolbar(q('.contact-list-header'),{expand:'.pane-expand',tools:'#contact-table-tools',quick:'.contact-pipeline',trash:'[data-contacts-trash]',extras:'[data-contacts-create]'});

  function showError(error){const host=q('.contact-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||t('Contacts indisponibles.'))+'</span><button type="button" class="button" data-contacts-retry>'+t('Réessayer')+'</button>';}

  function syncPipeline(){
    if(statuses.length)window.TriplanPipelineDropdown.set(q('[data-pipe-field="'+statusField+'"]'),status,counts?{'':counts.all,...Object.fromEntries(statuses.map(([value])=>[value,counts[value]]))}:null);
    if(flags.length)window.TriplanPipelineDropdown.set(q('[data-pipe-field="contact_flag"]'),flag,counts?{'':counts.all,...Object.fromEntries(flags.map(([value])=>[value,counts[value]]))}:null);
    const button=q('[data-contacts-trash]');button.setAttribute('aria-pressed',String(trash));button.title=t('Corbeille')+(counts?' · '+counts.trash:'');button.setAttribute('aria-label',button.title);
  }

  async function loadCounts(){
    countRequest?.abort();countRequest=new AbortController();
    try{const value=await spec.counts(countRequest.signal);if(!active||disposed)return;counts=value||null;syncPipeline();}
    catch(error){if(error.name!=='AbortError'){counts=null;syncPipeline();}}
  }

  function selection(){const ids=table?.getDatatable()._triplanSelectedIds||new Set(),bar=q('.contact-selection');bar.querySelector('span').textContent=tn(ids.size,'{count} sélectionné','{count} sélectionnés');window.PrototypeCollectionTable.selection(bar,wide?ids.size:0);q('#contact-list').querySelectorAll('[data-contacts-select]').forEach(input=>{input.checked=ids.has(String(input.dataset.contactsSelect));});}

  function highlight(){const ids=new Set(opened),focused=String(selected);q('#contact-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;node.classList.toggle('is-open',ids.has('contact:'+row.id));node.classList.toggle('is-selected',focused==='contact:'+row.id);node.setAttribute('aria-current',String(focused==='contact:'+row.id));node.tabIndex=0;});q('#contact-list').querySelectorAll('.contact-list-row').forEach(node=>{node.classList.toggle('is-open',ids.has('contact:'+node.dataset.id));node.classList.toggle('is-selected',focused==='contact:'+node.dataset.id);node.setAttribute('aria-current',String(focused==='contact:'+node.dataset.id));});}

  // The narrow list's two lines under the name: how to reach the contact (reach) and the application's figures (facts).
  function draw(){if(!wide)q('#contact-list').innerHTML=rows.length?rows.map(row=>{const label=row.full_name||[row.first_name,row.last_name].filter(Boolean).join(' ')||t('Contact #{id}',{id:row.id});return '<article class="contact-list-row" data-id="'+Number(row.id)+'"><label><span class="sr-only">'+esc(t('Sélectionner {label}',{label}))+'</span><input type="checkbox" data-contacts-select="'+Number(row.id)+'"></label><button type="button" class="contact-list-open" data-contact="'+Number(row.id)+'"><strong>'+esc(label)+'<i class="fa-solid fa-folder-open contact-open-marker" aria-hidden="true"></i></strong><span>'+esc(spec.reach(row))+'</span><span>'+esc(spec.facts(row))+' · #'+Number(row.id)+'</span></button><div class="contact-list-status">'+badge(row)+'</div></article>';}).join(''):window.PrototypeRecords.empty({title:trash?t('Corbeille vide'):t('Aucun contact'),detail:trash?t('Aucun {noun} dans la corbeille.',{noun}):t('Aucun contact ne correspond à ces filtres.'),action:null,glyph:'address-book'});highlight();selection();}

  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#contact-table-region').hidden=!wide;q('#contact-list').hidden=wide;q('#contact-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}

  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label',t('Zoom du tableau'));stepper.innerHTML='<button type="button" data-contacts-zoom="-5" aria-label="'+t('Réduire le zoom de 5 %')+'">'+icon('minus')+'</button><button type="button" data-contacts-zoom="reset" aria-label="'+t('Rétablir le zoom à 100 %')+'"></button><button type="button" data-contacts-zoom="5" aria-label="'+t('Augmenter le zoom de 5 %')+'">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-contacts-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}

  async function loadRemote(input,callback){

    const ticket=++generation;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;

    const dt=table?.getDatatable();releaseLoading?.();const clear=window.PrototypeSkeleton.show(wide?q('#contact-table-region'):q('#contact-list'),wide?'table':'contactList');releaseLoading=clear;q('.contact-load-error').hidden=true;

    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}

    try{const result=await list({start:input.start||0,length:input.length||20,search:input.search?.value||'',filters:structuredClone(dt?._triplanColFilters||{}),sort:{...(dt?._triplanSortState||{})},signal:request.signal});if(ticket!==generation||!active||disposed)return;rows=result.rows;if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();}

    catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}

    finally{clear();if(ticket===generation){fetching=false;releaseLoading=null;}}

  }

  async function init(){await window.PrototypeCollectionTable.dependencies();if(disposed)return;table=window.TriplanAdminDatatableFramework.mount({key:spec.key||'crm-next-contacts',mode:'server',tableId:'contacts-workspace-table',hostSelector:'#contact-datatable',container:root,columnPrefsKey:prefs+'Cols',pageSizePrefsKey:prefs+'PageSize',pageLength:20,rowIdPrefix:'contact-',selectable:true,serverSort:true,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:t('Aucun contact disponible'),zeroRecords:t('Aucun contact ne correspond aux filtres')}},onRowClick:row=>open(row.id)});const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);window.PrototypeCollectionTable.copyIds?.(dt._triplanTableElement);dt._triplanTableElement.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('tbody tr')){event.preventDefault();open(dt.row(event.target).data().id);}},{signal:events.signal});dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#contact-table-tools').append(chrome.toolbar);q('#contact-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:spec.export!==false});chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.contactsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#contact-table-region'));selectionObserver=new MutationObserver(selection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});window.PrototypeControls.enhance(root);}

  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}

  // Status filter choices use the same colored labels as the status dropdown.
  function filters(openModal=body=>api.modal(t('Filtres des contacts'),body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable(),{tones:{[statusField]:value=>value}});}

  const canCreate=()=>!!spec.canCreate?.()&&!!window.CrmCreate;

  // The shared wizard creates the contact (with the application's defaults); opening it afterwards is a separate outcome.
  function create(){
    if(!canCreate()||creating)return false;creating=true;
    void window.CrmCreate.open('contact',{defaults:spec.createDefaults?.()||{},returnFocus:q('[data-contacts-create]'),onCreated:async result=>{
      const id=Number(result?.id);if(!Number.isSafeInteger(id)||id<=0)throw Error(t('L’ouverture de la fiche créée est indisponible.'));
      void reload();await api.open(id);
    }}).catch(error=>api.notice(error.message)).finally(()=>{creating=false;});
    return true;
  }

  function invalidate(){generation++;request?.abort();countRequest?.abort();fetching=false;releaseLoading?.();releaseLoading=null;}

  async function reload({quiet=false,reset=false}={}){if(!active||disposed||!table||quiet&&fetching)return false;void loadCounts();table.getDatatable().ajax.reload(null,reset);return true;}

  async function activate(){active=true;q('[data-contacts-create]').hidden=!canCreate();resize();syncPipeline();q('.contact-load-error').hidden=true;const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.contact-data-block'),wide?'contactTable':'contactList'):null;void loadCounts();try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}catch(error){showError(error);return false;}finally{clear?.();}}

  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads
  // workspace. With exclusiveTrash, a status and the trash do not combine.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=event.detail.value||'';
    if(event.detail.group==='contact_flag')flag=value;else{status=value;if(spec.exclusiveTrash&&value)trash=false;}
    syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});

  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.hasAttribute('data-contacts-trash')){trash=!trash;if(spec.exclusiveTrash&&trash)status='';syncPipeline();table?.getDatatable().ajax.reload(null,true);}if(button.hasAttribute('data-contacts-create'))create();if(button.hasAttribute('data-contacts-retry'))void(table?reload():activate());if(button.hasAttribute('data-contacts-clear-selection')){window.clearAdminDatatableBulkSelection(table.getDatatable());selection();}if(button.hasAttribute('data-contacts-open-selection'))void(async()=>{for(const id of table.getDatatable()._triplanSelectedIds||[])await api.open(Number(id));})().catch(error=>api.notice(error.message));if(button.hasAttribute('data-contacts-zoom')){zoom=button.dataset.contactsZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.contactsZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}},{signal:events.signal});

  root.addEventListener('change',event=>{const field=event.target;if(field.hasAttribute('data-contacts-select')){const dt=table.getDatatable(),ids=new Set(dt._triplanSelectedIds||[]);field.checked?ids.add(field.dataset.contactsSelect):ids.delete(field.dataset.contactsSelect);window.setAdminDatatableBulkSelection(dt,[...ids]);selection();}},{signal:events.signal});

  window.PrototypeContactsPage={segment:spec.segment,mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,reload,invalidate,filters,create,list,selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},async search(query){const result=await list({search:query,length:8});return result.rows.map(row=>({...row,name:row.full_name||[row.first_name,row.last_name].filter(Boolean).join(' ')||t('Contact #{id}',{id:row.id}),trip:[row.phone,row.email].filter(Boolean).join(' · '),pipelineLabel:statusText(row)}));},focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},deactivate(){if(creating)return false;active=false;invalidate();return true;},hasPending:()=>false,hasDraft:()=>false,table:()=>table?.getDatatable(),destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();selectionObserver?.disconnect();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};

})();
