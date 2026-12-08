/* Contact collections (B2C, B2B, providers): server list (get_contacts) per segment. B2C shows the
   client status computed from trips (#518); B2B and provider contacts keep the production contact
   pipeline (#636). */

(() => {

  'use strict';

  const root=document.querySelector('#contacts-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;

  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',dash=value=>value==null||value===''?'—':value;

  const settings=window.TriplanNextConfig||{},segment=['entreprise','prestataire'].includes(settings.route?.query?.segment)?settings.route.query.segment:'particulier',b2c=segment==='particulier',business=segment==='entreprise';

  const noun={particulier:'contact B2C',entreprise:'contact B2B',prestataire:'contact prestataire'}[segment],prefs='nextContacts'+segment[0].toUpperCase()+segment.slice(1);

  const statuses=b2c?[['prospect','Prospect','#586a78'],['client','Client','#17613d'],['client_fidele','Client fidèle','#254fab']]:[['new','Nouveau','#586a78'],['interested','Intéressé','#80500d'],['client','Client','#17613d']],statusLabel=Object.fromEntries(statuses.map(([value,label])=>[value,label])),statusField=b2c?'client_status':'status';

  // The classic pipeline's « Email vérifié » and « Consentement » buckets; here they combine with the status.
  const flags=[['email_verified','Email vérifié'],['marketing_consent','Consentement marketing']];

  const genders={m:'Homme',mr:'Homme',monsieur:'Homme',male:'Homme',homme:'Homme',f:'Femme',mme:'Femme',madame:'Femme',mlle:'Femme',mademoiselle:'Femme',female:'Femme',femme:'Femme'};

  const gender=value=>genders[String(value??'').trim().toLowerCase().replace(/\.$/,'')]||'Non renseigné';

  const amount=value=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD',count=value=>Number(value||0).toLocaleString('fr-FR'),plural=(value,word)=>count(value)+' '+word+(Number(value)>1?'s':'');

  const statusOf=row=>b2c?row.client_status||'prospect':row.status||'new',statusText=row=>(b2c&&row.client_status_label)||statusLabel[statusOf(row)]||statusOf(row);

  const badge=row=>'<span class="status-cell '+esc(statusOf(row))+'">'+esc(statusText(row))+'</span>';

  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],selected=null,opened=[],request,generation=0,fetching=false,releaseLoading,removeResize,selectionObserver,zoom=100,status='',flag='',trash=false,counts=null,countRequest,creating=false;

  const events=new AbortController();

  async function call(action,input={},signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action,nonce:config.nonce,contact_type:segment});if(b2c)body.set('client_stats','1');
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Contacts indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object')throw Error(result?.data?.message||'Contacts indisponibles. Réessayez.');
    return {data:result.data,payload:Object.fromEntries(body)};
  }

  async function list({start=0,length=20,search='',filters={},sort={},signal}={}){
    const input={datatable_mode:1,start,length,search,order_col:sort.col||sort.column||sort.key||sort.name,order_dir:sort.dir};
    // The computed B2C status combines with trash; the contact pipeline shares `status` with trash.
    if(b2c){input.status=trash?'trash':'';input.client_status=status;}else input.status=trash?'trash':status;
    if(flag)input[flag]=1;
    Object.entries(filters).forEach(([key,value])=>{if(value)input['col_filter_'+key]=value;});
    const {data,payload}=await call('get_contacts',input,signal);
    if(!Array.isArray(data.data)||!Number.isFinite(Number(data.recordsTotal))||!Number.isFinite(Number(data.recordsFiltered)))throw Error('Nombre de résultats indisponible.');
    return {rows:data.data,total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),requestPayload:payload};
  }

  let cityOptions=null;
  // City choices come from the existing endpoint, loaded when the filter opens; a failure offers none instead of stale values.
  const cities=()=>cityOptions||=call('get_contact_city_options').then(({data})=>(Array.isArray(data.cities)?data.cities:[]).filter(Boolean).map(city=>({value:String(city),label:String(city)}))).catch(()=>{cityOptions=null;return [];});

  function schema(){

    const column=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:true,render:(value,type)=>type==='display'?esc(dash(value)):value??'',...extra});

    const text=(name,title,extra={})=>column(name,title,{filterable:true,filterConfig:{type:'text-multi'},...extra});

    const figure=(name,title,format,extra={})=>column(name,title,{className:'dt-right',render:(value,type)=>type==='display'?esc(format(value)):type==='export'?format(value):Number(value||0),...extra});

    const buckets=values=>({filterable:true,filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))}});

    const bookings=buckets(['0','1','2-5','5-10','10+']);

    const statusColumn=column(statusField,'Statut',{orderable:b2c,filterable:true,filterConfig:{type:'multi-select',options:statuses.map(([value,label,color])=>({value,label,color}))},render:(value,type,row)=>type==='display'?badge(row):statusText(row)});

    const name=text('full_name','Nom complet',{filterConfig:{type:'name-multi'},render:(value,type,row)=>{const label=value||[row.first_name,row.last_name].filter(Boolean).join(' ')||'Contact #'+row.id;return type==='display'?'<button type="button" class="table-contact-link" data-contact="'+Number(row.id)+'" data-admin-row-click-ignore>'+esc(label)+'<i class="fa-solid fa-folder-open contact-open-marker" aria-hidden="true"></i></button>':label;}});

    const city=column('city','Ville',{filterable:true,filterConfig:{type:'multi-select',options:cities}});

    const points=column('reward_points','Points',{className:'dt-right',...buckets(['0','1-500','500-5000','5000-10000','10000+']),render:(value,type)=>type==='display'?esc(count(value)):Number(value||0)});

    const lastBooking=column('last_lead_date','Dernière réservation',{filterable:true,filterConfig:{type:'date-range'}});

    if(!b2c)return [
      statusColumn,text('id','ID'),name,text('phone','Téléphone'),text('email','Email'),city,
      ...(business?[text('company','Société',{orderable:false,render:(value,type,row)=>type==='display'?'<span class="contact-company"><span class="table-primary">'+esc(dash(value))+'</span>'+(row.position?'<span class="table-secondary">'+esc(row.position)+'</span>':'')+'</span>':[value,row.position].filter(Boolean).join(' · ')})]:[]),
      points,figure('lead_count','Réservations',count,bookings),lastBooking
    ];

    return [
      statusColumn,
      text('id','ID'),
      name,
      column('gender','Genre',{orderable:false,render:(value,type)=>{const label=gender(value);return type==='display'?'<span class="gender-indicator--'+(label==='Femme'?'female':label==='Homme'?'male':'unknown')+'">'+label+'</span>':label;}}),
      column('age','Âge',{orderable:false,className:'dt-right'}),
      column('birthday','Anniversaire',{orderable:false,render:(value,type)=>type==='display'||type==='export'?(value?window.TriplanNextFormat.numericDate(value):type==='display'?'—':''):value||''}),
      text('phone','Téléphone'),
      text('email','Email'),
      city,
      figure('booking_count','Réservations',count,bookings),
      figure('trip_count','Voyages',count),
      figure('revenue','Chiffre d’affaires',amount),
      points,
      lastBooking,
      column('source','Source',{orderable:false})
    ];

  }

  window.PrototypeSkeleton.shapes.contactTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));

  window.PrototypeSkeleton.shapes.contactList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="contact-list-row"><span class="skeleton-bar skeleton-control" style="width:18px"></span><div class="skeleton-stack"><span class="skeleton-bar" style="width:68%"></span><span class="skeleton-bar" style="width:52%"></span></div><span class="skeleton-bar skeleton-control" style="width:56px"></span></div>').join('')+'</div>';

  const pipeField=(key,caption,choices)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="contact-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="contact-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+choices.map(([value,label,className])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+value+'"><span data-pipe-label class="'+(className||'')+'">'+label+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';

  root.innerHTML='<header class="list-header contact-list-header"><div class="contact-pipeline crm-pipe-bar" data-lead-pipeline="contacts">'+pipeField(statusField,'Statut',[['','Tous les statuts',''],...statuses.map(([value,label])=>[value,label,'status-cell '+value])])+pipeField('contact_flag','Communication',[['','Tous les contacts',''],...flags])+'</div><button class="crm-pipe-trash" data-contacts-trash aria-pressed="false" title="Corbeille" aria-label="Corbeille">'+icon('trash-can')+'<span class="sr-only">Corbeille</span></button><div id="contact-table-tools" class="table-tools"></div><button type="button" class="icon-button" data-contacts-create aria-label="Créer un '+noun+'" title="Créer un '+noun+'" hidden>'+icon('plus')+'</button><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="selection-bar contact-selection" hidden><span role="status"></span><button type="button" data-contacts-open-selection>Ouvrir</button><button type="button" data-contacts-clear-selection aria-label="Effacer la sélection">'+icon('xmark')+'</button></div><div class="contact-load-error" role="alert" hidden></div><div class="data-block contact-data-block"><div id="contact-table-region" class="table-region"><div id="contact-datatable"></div></div><div id="contact-list" class="contact-list" tabindex="-1" hidden></div></div><footer id="contact-table-pagination"></footer>';

  window.PrototypeCollectionTable.arrangeToolbar(q('.contact-list-header'),{expand:'.pane-expand',tools:'#contact-table-tools',quick:'.contact-pipeline',trash:'[data-contacts-trash]',extras:'[data-contacts-create]'});

  function showError(error){const host=q('.contact-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Contacts indisponibles.')+'</span><button type="button" class="button" data-contacts-retry>Réessayer</button>';}

  function syncPipeline(){
    window.TriplanPipelineDropdown.set(q('[data-pipe-field="'+statusField+'"]'),status,counts?{'':counts.all,...Object.fromEntries(statuses.map(([value])=>[value,counts[value]]))}:null);
    window.TriplanPipelineDropdown.set(q('[data-pipe-field="contact_flag"]'),flag,counts?{'':counts.all,...Object.fromEntries(flags.map(([value])=>[value,counts[value]]))}:null);
    const button=q('[data-contacts-trash]');button.setAttribute('aria-pressed',String(trash));button.title='Corbeille'+(counts?' · '+counts.trash:'');button.setAttribute('aria-label',button.title);
  }

  async function loadCounts(){
    countRequest?.abort();countRequest=new AbortController();
    try{const {data}=await call('get_contacts_pipeline_counts',{},countRequest.signal);if(!active||disposed)return;counts=data.counts||null;syncPipeline();}
    catch(error){if(error.name!=='AbortError'){counts=null;syncPipeline();}}
  }

  function selection(){const ids=table?.getDatatable()._triplanSelectedIds||new Set(),bar=q('.contact-selection');bar.querySelector('span').textContent=ids.size+' sélectionné'+(ids.size>1?'s':'');window.PrototypeCollectionTable.selection(bar,wide?ids.size:0);q('#contact-list').querySelectorAll('[data-contacts-select]').forEach(input=>{input.checked=ids.has(String(input.dataset.contactsSelect));});}

  function highlight(){const ids=new Set(opened),focused=String(selected);q('#contact-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;node.classList.toggle('is-open',ids.has('contact:'+row.id));node.classList.toggle('is-selected',focused==='contact:'+row.id);node.setAttribute('aria-current',String(focused==='contact:'+row.id));node.tabIndex=0;});q('#contact-list').querySelectorAll('.contact-list-row').forEach(node=>{node.classList.toggle('is-open',ids.has('contact:'+node.dataset.id));node.classList.toggle('is-selected',focused==='contact:'+node.dataset.id);node.setAttribute('aria-current',String(focused==='contact:'+node.dataset.id));});}

  const reach=row=>[business?row.company:'',row.phone,row.email].filter(Boolean).join(' · ')||'—';

  const facts=row=>b2c?plural(row.trip_count,'voyage')+' · '+amount(row.revenue):plural(row.lead_count,'réservation')+' · '+count(row.reward_points)+' pts';

  function draw(){if(!wide)q('#contact-list').innerHTML=rows.length?rows.map(row=>{const label=row.full_name||[row.first_name,row.last_name].filter(Boolean).join(' ')||'Contact #'+row.id;return '<article class="contact-list-row" data-id="'+Number(row.id)+'"><label><span class="sr-only">Sélectionner '+esc(label)+'</span><input type="checkbox" data-contacts-select="'+Number(row.id)+'"></label><button type="button" class="contact-list-open" data-contact="'+Number(row.id)+'"><strong>'+esc(label)+'<i class="fa-solid fa-folder-open contact-open-marker" aria-hidden="true"></i></strong><span>'+esc(reach(row))+'</span><span>'+esc(facts(row))+' · #'+Number(row.id)+'</span></button><div class="contact-list-status">'+badge(row)+'</div></article>';}).join(''):window.PrototypeRecords.empty({title:trash?'Corbeille vide':'Aucun contact',detail:trash?'Aucun '+noun+' dans la corbeille.':'Aucun contact ne correspond à ces filtres.',action:null,glyph:'address-book'});highlight();selection();}

  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#contact-table-region').hidden=!wide;q('#contact-list').hidden=wide;q('#contact-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}

  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-contacts-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-contacts-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-contacts-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-contacts-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}

  async function loadRemote(input,callback){

    const ticket=++generation;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;

    const dt=table?.getDatatable();releaseLoading?.();const clear=window.PrototypeSkeleton.show(wide?q('#contact-table-region'):q('#contact-list'),wide?'table':'contactList');releaseLoading=clear;q('.contact-load-error').hidden=true;

    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}

    try{const result=await list({start:input.start||0,length:input.length||20,search:input.search?.value||'',filters:structuredClone(dt?._triplanColFilters||{}),sort:{...(dt?._triplanSortState||{})},signal:request.signal});if(ticket!==generation||!active||disposed)return;rows=result.rows;if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();}

    catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}

    finally{clear();if(ticket===generation){fetching=false;releaseLoading=null;}}

  }

  async function init(){await window.PrototypeCollectionTable.dependencies();if(disposed)return;table=window.TriplanAdminDatatableFramework.mount({key:b2c?'crm-next-contacts-b2c':'crm-next-contacts-'+segment,mode:'server',tableId:'contacts-workspace-table',hostSelector:'#contact-datatable',container:root,columnPrefsKey:prefs+'Cols',pageSizePrefsKey:prefs+'PageSize',pageLength:20,rowIdPrefix:'contact-',selectable:true,serverSort:true,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucun contact disponible',zeroRecords:'Aucun contact ne correspond aux filtres'}},onRowClick:row=>open(row.id)});const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);window.PrototypeCollectionTable.copyIds?.(dt._triplanTableElement);dt._triplanTableElement.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('tbody tr')){event.preventDefault();open(dt.row(event.target).data().id);}},{signal:events.signal});dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#contact-table-tools').append(chrome.toolbar);q('#contact-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.contactsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#contact-table-region'));selectionObserver=new MutationObserver(selection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});window.PrototypeControls.enhance(root);}

  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}

  // Status filter choices use the same colored labels as the status dropdown.
  function filters(openModal=body=>api.modal('Filtres des contacts',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable(),{tones:{[statusField]:value=>value}});}

  const canCreate=()=>!!(window.TriplanNextConfig||{}).creationTypes?.contact&&!!window.CrmCreate;

  // The shared wizard creates the contact in this segment; opening it afterwards is a separate outcome.
  function create(){
    if(!canCreate()||creating)return false;creating=true;
    void window.CrmCreate.open('contact',{defaults:{contact_types:[segment]},returnFocus:q('[data-contacts-create]'),onCreated:async result=>{
      const id=Number(result?.id);if(!Number.isSafeInteger(id)||id<=0)throw Error('L’ouverture de la fiche créée est indisponible.');
      void reload();await api.open(id);
    }}).catch(error=>api.notice(error.message)).finally(()=>{creating=false;});
    return true;
  }

  function invalidate(){generation++;request?.abort();countRequest?.abort();fetching=false;releaseLoading?.();releaseLoading=null;}

  async function reload({quiet=false,reset=false}={}){if(!active||disposed||!table||quiet&&fetching)return false;void loadCounts();table.getDatatable().ajax.reload(null,reset);return true;}

  async function activate(){active=true;q('[data-contacts-create]').hidden=!canCreate();resize();syncPipeline();q('.contact-load-error').hidden=true;const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.contact-data-block'),wide?'contactTable':'contactList'):null;void loadCounts();try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}catch(error){showError(error);return false;}finally{clear?.();}}

  // The shared dropdown announces choices on the document; keep this page's
  // choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=event.detail.value||'';
    if(event.detail.group==='contact_flag')flag=value;else{status=value;if(!b2c&&value)trash=false;}
    syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});

  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.hasAttribute('data-contacts-trash')){trash=!trash;if(!b2c&&trash)status='';syncPipeline();table?.getDatatable().ajax.reload(null,true);}if(button.hasAttribute('data-contacts-create'))create();if(button.hasAttribute('data-contacts-retry'))void(table?reload():activate());if(button.hasAttribute('data-contacts-clear-selection')){window.clearAdminDatatableBulkSelection(table.getDatatable());selection();}if(button.hasAttribute('data-contacts-open-selection'))void(async()=>{for(const id of table.getDatatable()._triplanSelectedIds||[])await api.open(Number(id));})().catch(error=>api.notice(error.message));if(button.hasAttribute('data-contacts-zoom')){zoom=button.dataset.contactsZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.contactsZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}},{signal:events.signal});

  root.addEventListener('change',event=>{const field=event.target;if(field.hasAttribute('data-contacts-select')){const dt=table.getDatatable(),ids=new Set(dt._triplanSelectedIds||[]);field.checked?ids.add(field.dataset.contactsSelect):ids.delete(field.dataset.contactsSelect);window.setAdminDatatableBulkSelection(dt,[...ids]);selection();}},{signal:events.signal});

  window.PrototypeContactsPage={segment,mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},activate,reload,invalidate,filters,create,list,selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},async search(query){const result=await list({search:query,length:8});return result.rows.map(row=>({...row,name:row.full_name||[row.first_name,row.last_name].filter(Boolean).join(' ')||'Contact #'+row.id,trip:[row.phone,row.email].filter(Boolean).join(' · '),pipelineLabel:statusText(row)}));},focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},deactivate(){if(creating)return false;active=false;invalidate();return true;},hasPending:()=>false,hasDraft:()=>false,table:()=>table?.getDatatable(),destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();selectionObserver?.disconnect();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};

})();
