/* « WhatsApp » (#658): the classic /CRM/whatsapp page. The « Vue » choice shows its parts and keeps the open one in the
   address (?view=); the classic anchors (#whatsapp-logs, #whatsapp-templates, #whatsapp-settings) open theirs.
   « Journal » is the classic message log on the shared table, filtered, sorted and paged on the server by the classic
   endpoint (whatsapp_logs_datatable) with the classic column filters; their choices come with the page
   (Shell::whatsapp). « Filtre Excel » is the classic one (whatsapp_log_recovery, op import): the lead IDs of the first
   column keep only their messages for 2 hours, and the filter stays in the address (?wa_excel=); one expired or
   another account's is refused by the server and never widens the journal. A row opens the message's diagnostic,
   as the classic « Détail ». Selected messages are resent as the classic page does (whatsapp_log_recovery): « Tout
   sélectionner » takes every page of the current filters (op select), « Renvoyer » checks the recipients first (op
   preview, nothing leaves yet), and the confirmation starts one job under a request ID kept until the server answers
   (op start), so retrying a confirmation never sends twice. « Mes relances » follows the account's jobs (op jobs).
   « Modèles » is the classic CRM template library (manage_whatsapp_templates, under the revision it was read at): each
   approved Meta template, its variables mapped to CRM data, what uses it, and the template of the driver sharing
   (triplan_driver_sharing_settings), the phone verification (assign_phone) and the edition groups' customer
   invitation (triplan_edition_groups). Nothing reaches Meta and nothing is sent. « Test d’envoi » (part 4) sends one
   real message to a number of the user's choice, as the classic card (test_evaluation_whatsapp): Meta's hello_world,
   or a library template with test values. */
(() => {
  'use strict';
  const root=document.querySelector('#whatsapp-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const VIEWS=[['logs','Journal','clock-rotate-left'],['templates','Modèles','comment-dots'],['test','Test d’envoi','paper-plane']],DEFAULT='logs';
  const ANCHORS={'#whatsapp-logs':'logs','#whatsapp-templates':'templates','#whatsapp-settings':'test','#whatsapp-test':'test'};
  // The classic labels and tones (whatsapp-datatable.js).
  const STATUSES={unknown:['À vérifier','warning'],failed:['Échec','danger'],accepted:['Accepté','info'],sent:['Envoyé','info'],delivered:['Livré','success'],read:['Lu','success'],queued:['En file','info'],
    sending:['Envoi en cours','info'],pending:['En attente','info'],scheduled:['Planifié','info'],skipped:['Ignoré','muted'],deleted:['Supprimé','muted']};
  const EVALUATIONS={done:['Évalué','success'],pending:['Non évalué','warning'],unavailable:['Lead indisponible','muted']};
  const TYPES={evaluation:'Évaluation · premier message',evaluation_reminder:'Évaluation · rappel à 24 h',hello_world:'Test de connexion',connection_test:'Test de connexion',template_test:'Test de modèle'};
  const SOURCES={evaluation_reminder:'Rappel automatique à 24 h',scheduled_action:'Envoi automatique',whatsapp_log_retry:'Relance manuelle',whatsapp_log_resend:'Renvoi manuel',crm_test:'Test CRM',manual:'Manuel',lifecycle:'Cycle du voyage'};
  const GLYPHS={failed:'circle-xmark',delivered:'check-double',read:'check-double',sent:'check',accepted:'check',unknown:'circle-question',skipped:'ban',deleted:'trash'};
  // The columns the classic endpoint sorts; the others keep its order, newest message first.
  const SORTED=new Set(['created_at','status','message_type','attempt','trigger_source','error_message','site_host','id']);
  // The classic resend labels (whatsapp-log-recovery.js) and its limit of 20 000 messages per selection.
  const JOB_STATES={queued:'En attente',pending:'En attente',scheduled:'Planifié',sending:'Envoi en cours',processing:'En cours',accepted:'Accepté',sent:'Envoyé',delivered:'Livré',read:'Lu',failed:'Échec',
    uncertain:'À vérifier',unknown:'Inconnu',skipped:'Ignoré',deleted:'Supprimé'};
  const MAX_SELECTION=20000,JOBS_EVERY=15000;
  const MAX_BYTES=5242880,departure=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric'});
  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],request,generation=0,fetching=false,quiet=false,releaseLoading,removeResize,zoom=100;
  let view=DEFAULT,facets={},excel=null,importing=false,detailTicket=0;
  // « Modèles »: the library as the server last answered it, the CRM data a variable takes, and the edition groups.
  let library={templates:{}},sources={},groups=null,saving=false,editor=null;
  // « Test d’envoi »: whether Meta's sending keys are set, whether the booking simulator runs here, a send in flight.
  let testing=false,testConfig={};
  let busy=false,preview=null,requestId='',jobs=null,jobsTimer=0,jobsBody=null,jobsLoading=null,jobsError='',selectionObserver,restored=false;
  const events=new AbortController();
  async function call(action,input,{signal,form=false,fallback='Journal WhatsApp indisponible. Réessayez.'}={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    // A file goes as a form, as the classic import; every other request as plain fields.
    const body=form?new FormData():new URLSearchParams();body.set('action',action);body.set('nonce',config.nonce);
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,value instanceof Blob?value:String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error(fallback);}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object'){const error=Error(result?.data?.message||fallback);error.status=response.status;throw error;}
    return {data:result.data,payload:form?'':body.toString()};
  }
  const recovery=(op,input={})=>call('whatsapp_log_recovery',{op,...input},{fallback:'Opération impossible. Actualisez puis réessayez.'}).then(({data})=>data);
  const sameOrigin=value=>{try{const url=new URL(value,location.href);return url.origin===location.origin&&/^https?:$/.test(url.protocol)?url.href:'';}catch{return '';}};
  function model(row){
    const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Un message reçu est invalide.');
    const text=key=>String(row[key]??''),number=key=>{const value=Number(row[key]);return Number.isSafeInteger(value)&&value>0?value:0;};
    return {id,createdAt:text('created_at'),leadId:number('lead_id'),leadLabel:text('lead_label'),leadUrl:sameOrigin(text('lead_url')),phone:text('contact_phone'),status:text('status'),evaluation:text('evaluation'),
      destinationId:number('destination_id'),destination:text('destination_label'),editionId:number('edition_id'),edition:text('edition_label'),departure:text('departure_date'),type:text('message_type'),
      attempt:text('attempt'),source:text('trigger_source'),error:text('error_message'),site:text('site_host'),recipient:text('recipient_phone'),template:text('template_name'),scheduledAt:text('scheduled_at'),
      providerId:text('provider_message_id'),response:text('response_json'),actionId:text('action_id'),correlation:text('correlation_key')};
  }
  // The table's filters as the classic endpoint reads them: one JSON value per column, its sort, and the Excel filter.
  function criteria({search='',filters={},sort={}}={}){
    const input={search,wa_excel:excel?.token||''};
    Object.entries(filters).forEach(([key,value])=>{if(value)input['col_filter_'+key]=JSON.stringify(value);});
    if(SORTED.has(sort.col)&&['asc','desc'].includes(sort.dir)){input.order_col=sort.col;input.order_dir=sort.dir==='asc'?'ASC':'DESC';}
    return input;
  }
  async function list({start=0,length=20,search='',filters={},sort={},signal}={}){
    const input={draw:1,start,length,...criteria({search,filters,sort})};
    const {data,payload}=await call('whatsapp_logs_datatable',input,{signal});
    if(!Array.isArray(data.data)||!Number.isFinite(Number(data.recordsTotal))||!Number.isFinite(Number(data.recordsFiltered)))throw Error('Nombre de messages indisponible.');
    return {rows:data.data.map(model),total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),requestPayload:payload};
  }
  // The selection and an unanswered confirmation live in this tab only (the confirmation under the classic key).
  const storage={read(key){try{return JSON.parse(sessionStorage.getItem(key));}catch{return null;}},
    write(key,value){try{if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify(value));}catch{/* The selection still works without browser storage. */}}};
  const nonce=()=>String(window.TriplanNextConfig?.nonce||''),selectionKey=()=>'crm-next-wa-selection:'+nonce(),pendingKey=()=>'wa-log-confirmation:'+nonce();
  const uuid=()=>crypto.randomUUID?.()||[...crypto.getRandomValues(new Uint8Array(16))].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  const plural=(count,one,many)=>count.toLocaleString('fr-FR')+' '+(count>1?many:one);
  /* ---------- Cells ---------- */
  const badge=(value,labels)=>{const [label,tone]=labels[value]||[value||'Inconnu','muted'];return '<span class="whatsapp-status is-'+tone+'">'+(labels===STATUSES?icon(GLYPHS[value]||'clock'):'')+'<span>'+esc(label)+'</span></span>';};
  const stamp=value=>{const match=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);return match?match[3]+'/'+match[2]+'/'+match[1]+' '+match[4]:'';};
  const when=row=>{const text=stamp(row.createdAt);return text?'<time datetime="'+esc(row.createdAt.replace(' ','T'))+'">'+esc(text)+'</time>':'—';};
  const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?departure.format(new Date(value+'T12:00:00')):'';
  const typeLabel=row=>TYPES[row.type]||row.type||'—',sourceLabel=row=>SOURCES[row.source]||row.source||'—';
  const leadName=row=>row.leadLabel||'Lead';
  function lead(row){
    if(!row.leadId)return '—';
    const content='<strong>#'+row.leadId+'</strong><span>'+esc(leadName(row))+'</span>';
    return row.leadUrl?'<a class="whatsapp-lead" href="'+esc(row.leadUrl)+'" data-admin-row-click-ignore title="'+esc('Ouvrir le lead #'+row.leadId)+'">'+content+'</a>':'<span class="whatsapp-lead">'+content+'</span>';
  }
  const entity=(id,label)=>id?'<span class="whatsapp-entity" title="'+esc(label||'#'+id)+'">'+esc(label||'#'+id)+'</span>':'—';
  const detailButton=row=>'<div class="table-actions"><button type="button" class="icon-button" data-whatsapp-open="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Voir le détail du message #'+row.id)+'" title="Voir le détail">'+icon('eye')+'</button></div>';
  const options=(facet,labels={})=>Object.entries(facets[facet]||{}).map(([value,label])=>({value,label:(Array.isArray(labels[value])?labels[value][0]:labels[value])||String(label)}));
  function schema(){
    const column=(name,title,render,filterConfig,extra={})=>({data:null,name,title,defaultContent:'',orderable:SORTED.has(name),filterable:!!filterConfig,...(filterConfig?{filterConfig}:{}),
      render:(value,type,row)=>type==='display'?render(row):String(row[extra.key||name]??''),...extra});
    const text=(placeholder,helper)=>({type:'text-multi',placeholder,...(helper?{helper}:{})});
    // The departure calendar underlines the days with leads under the current filters (the classic hint).
    const departureFilter={type:'date-range',highlightLeads:true,calendarAction:'whatsapp_departure_calendar',get table(){return table?.getDatatable();}};
    return [
      column('created_at','Date du message',when,{type:'date-range'},{key:'createdAt',width:'150px'}),
      column('lead','Lead',lead,text('ID ou libellé du lead','Un ID ou un libellé par ligne.'),{key:'leadLabel',className:'whatsapp-wrap-cell'}),
      column('contact_phone','Téléphone du contact',row=>row.phone?'<span class="whatsapp-number">'+esc(row.phone)+'</span>':'—',text('Tout ou partie du numéro','Numéro actuel de la fiche. Un numéro par ligne.'),{key:'phone'}),
      column('status','Statut du message',row=>badge(row.status,STATUSES),{type:'multi-select',options:options('statuses',STATUSES)},{width:'150px'}),
      column('evaluation','Évaluation du lead',row=>badge(row.evaluation,EVALUATIONS),{type:'multi-select',options:Object.entries(EVALUATIONS).map(([value,[label]])=>({value,label}))},{width:'150px'}),
      column('destination_id','Voyage',row=>entity(row.destinationId,row.destination),{type:'multi-select',options:options('destinations')},{key:'destination',className:'whatsapp-wrap-cell'}),
      column('departure_date','Date de départ',row=>row.departure?'<span class="whatsapp-number">'+esc(day(row.departure))+'</span>':'—',departureFilter,{key:'departure',width:'130px'}),
      column('message_type','Message',row=>esc(typeLabel(row)),{type:'multi-select',options:options('types',TYPES)},{key:'type',className:'whatsapp-wrap-cell'}),
      column('attempt','Tentative',row=>esc(row.attempt||'—'),text('Numéro de tentative'),{className:'whatsapp-number-cell',width:'100px'}),
      column('trigger_source','Origine',row=>esc(sourceLabel(row)),{type:'multi-select',options:options('sources',SOURCES)},{key:'source'}),
      column('error_message','Diagnostic',row=>row.error?'<span class="whatsapp-entity whatsapp-error" title="'+esc(row.error)+'">'+esc(row.error)+'</span>':'—',text('Texte du diagnostic'),{key:'error',className:'whatsapp-wrap-cell'}),
      column('site_host','Site',row=>esc(row.site||'—'),{type:'multi-select',options:options('sites')},{key:'site'}),
      column('id','ID du message',row=>'<span class="whatsapp-number">#'+row.id+'</span>',text('ID du message'),{width:'110px'}),
      {data:null,name:'detail',title:'Actions',defaultContent:'',orderable:false,filterable:false,className:'table-actions-cell table-actions-1',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,searchable:false,
        render:(value,type,row)=>type==='display'?detailButton(row):''},
    ];
  }
  function card(row){
    // The trip and its departure read together; the date has its own line, so no separator starts a wrapped line.
    const trip=[row.destinationId?row.destination||'#'+row.destinationId:'',row.departure?'départ le '+day(row.departure):''].filter(Boolean).join(', ');
    return '<article class="whatsapp-list-row" data-id="'+row.id+'"><label class="whatsapp-list-select" data-admin-row-click-ignore><span class="sr-only">'+esc('Sélectionner le message #'+row.id)+'</span><input type="checkbox" data-whatsapp-select="'+row.id+'"></label><div class="whatsapp-list-main">'+lead(row)
      +'<span class="whatsapp-list-meta">'+badge(row.status,STATUSES)+esc(typeLabel(row))+'</span>'
      +'<span class="whatsapp-list-meta">'+when(row)+'</span>'+(trip?'<span class="whatsapp-list-meta">'+esc(trip)+'</span>':'')
      +(row.error?'<span class="whatsapp-list-meta whatsapp-error">'+esc(row.error)+'</span>':'')+'</div>'+detailButton(row)+'</article>';
  }
  window.PrototypeSkeleton.shapes.whatsappList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="whatsapp-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar" style="width:70%"></span><span class="skeleton-bar" style="width:40%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+esc(caption)+'"><button class="crm-pipe-trigger" popovertarget="whatsapp-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+esc(caption)+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="whatsapp-pipe-'+key+'" popover="auto" role="menu" aria-label="'+esc(caption)+'">'+items.map(([value,text])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(text)+'</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header whatsapp-list-header"><div class="whatsapp-pipeline crm-pipe-bar" data-lead-pipeline="whatsapp"></div><div id="whatsapp-table-tools" class="table-tools"></div>'
    +'<label class="button whatsapp-excel-button" data-whatsapp-excel title="Importez le rapport DRY ou un fichier .xlsx : les IDs de leads en première colonne de la première feuille.">'+icon('file-excel')+'<span>Filtre Excel</span>'
    +'<input type="file" class="sr-only" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-whatsapp-excel-input aria-label="Filtrer le journal avec un fichier Excel" aria-describedby="whatsapp-excel-help"></label>'
    +'<button type="button" class="button whatsapp-jobs-button" data-whatsapp-jobs title="Suivi de mes relances">'+icon('list-check')+'<span>Mes relances</span><span class="whatsapp-jobs-count" data-whatsapp-jobs-count hidden></span></button>'
    +'<button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header>'
    +'<p id="whatsapp-excel-help" hidden>Importez le rapport DRY ou un fichier .xlsx : les IDs de leads doivent être en première colonne de la première feuille. Seuls leurs messages existants seront affichés. 5 Mo maximum, filtre valable 2 heures.</p>'
    +'<div class="whatsapp-excel-row" data-whatsapp-excel-row hidden><span class="whatsapp-excel-chip">'+icon('file-excel')+'<span data-whatsapp-excel-label></span><button type="button" class="icon-button" data-whatsapp-excel-remove aria-label="Retirer le filtre Excel" title="Retirer le filtre Excel">'+icon('xmark')+'</button></span></div>'
    +'<div class="whatsapp-load-error" role="alert" hidden></div>'
    +'<div class="selection-bar whatsapp-selection" hidden><span role="status"></span><div class="selection-actions"><button type="button" data-whatsapp-select-all hidden></button>'
    +'<button type="button" data-whatsapp-resend>'+icon('paper-plane')+'<span></span></button></div><button type="button" class="icon-button" data-whatsapp-clear aria-label="Effacer la sélection" title="Effacer la sélection">'+icon('xmark')+'</button></div>'
    +'<div class="whatsapp-view whatsapp-templates" data-whatsapp-view="templates" hidden></div>'
    +'<div class="whatsapp-view whatsapp-test" data-whatsapp-view="test" hidden></div>'
    +'<div class="whatsapp-view" data-whatsapp-view="logs" hidden><div class="data-block whatsapp-data-block"><div id="whatsapp-table-region" class="table-region"><div id="whatsapp-datatable"></div></div><div id="whatsapp-list" class="whatsapp-list" tabindex="-1" hidden></div></div></div>'
    +'<footer id="whatsapp-table-pagination" hidden></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.whatsapp-list-header'),{expand:'.pane-expand',tools:'#whatsapp-table-tools',quick:'.whatsapp-pipeline',extras:['[data-whatsapp-excel]','[data-whatsapp-jobs]']});
  function showError(error){const host=q('.whatsapp-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Journal WhatsApp indisponible.')+'</span><button type="button" class="button" data-whatsapp-retry>Réessayer</button>';}
  function emptyState(){const dt=table?.getDatatable(),filtered=excel||dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucun message',detail:filtered?'Aucun message ne correspond à ces filtres.':'Les messages WhatsApp envoyés par le CRM apparaîtront ici.',action:null,glyph:'comment-dots'});}
  function draw(){if(!wide&&view==='logs')q('#whatsapp-list').innerHTML=rows.length?rows.map(card).join(''):emptyState();selection();}
  function resize(){
    if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next,listed=view==='logs';wide=next;
    pane.classList.toggle('is-datatable',wide&&listed);q('#whatsapp-table-region').hidden=!wide;q('#whatsapp-list').hidden=wide;
    q('#whatsapp-table-pagination').classList.toggle('is-list',!wide);q('#whatsapp-table-tools').hidden=!listed;
    if(changed&&listed){if(wide)table?.getDatatable().columns.adjust();else draw();}
  }
  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-whatsapp-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-whatsapp-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-whatsapp-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-whatsapp-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}
  async function loadRemote(input,callback){
    const ticket=++generation,silent=quiet;quiet=false;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;
    const dt=table?.getDatatable();releaseLoading?.();const clear=silent?null:window.PrototypeSkeleton.show(wide?q('#whatsapp-table-region'):q('#whatsapp-list'),wide?'table':'whatsappList');releaseLoading=clear;q('.whatsapp-load-error').hidden=true;root.setAttribute('aria-busy','true');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await list({start:input.start||0,length:input.length||20,search:input.search?.value||'',filters:{...(dt?._triplanColFilters||{})},sort:{...(dt?._triplanSortState||{})},signal:request.signal});if(ticket!==generation||!active||disposed)return;
      rows=result.rows;
      // The departure calendar reads the journal's current filters from this payload (the classic hint).
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}
      callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();
    }catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}
    finally{clear?.();if(ticket===generation){fetching=false;releaseLoading=null;root.removeAttribute('aria-busy');}}
  }
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-whatsapp',mode:'server',tableId:'whatsapp-logs-table',hostSelector:'#whatsapp-datatable',container:root,columnPrefsKey:'nextWhatsAppCols',pageSizePrefsKey:'nextWhatsAppPageSize',pageLength:20,rowIdPrefix:'whatsapp-log-',selectable:true,serverSort:true,
      columns:schema(),hiddenColumns:['trigger_source','site_host','id','error_message'],onRowClick:row=>openDetail(row.id),
      serverDatatableOverrides:{ajax:loadRemote,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucun message',zeroRecords:'Aucun message ne correspond à ces filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#whatsapp-table-tools').append(chrome.toolbar);q('#whatsapp-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);
    // No export: the classic journal has none, and a server-paged table would export one page only.
    window.PrototypeCollectionTable.capabilities(dt,{export:false});
    // The selection outlives pages and filters, and a reload of the tab, as the classic one.
    const saved=storage.read(selectionKey());if(Array.isArray(saved))window.setAdminDatatableBulkSelection?.(dt,saved.filter(id=>/^[1-9][0-9]{0,14}$/.test(String(id))).slice(0,MAX_SELECTION));
    selectionObserver=new MutationObserver(selection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});
    dt._triplanTableElement?.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('tbody tr')){const row=dt.row(event.target).data();if(row){event.preventDefault();openDetail(row.id);}}},{signal:events.signal});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.whatsappPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#whatsapp-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);
  }
  function filters(openModal=body=>api.modal('Filtres du journal',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable(),{tones:{status:value=>'whatsapp-tone is-'+(STATUSES[value]?.[1]||'muted'),evaluation:value=>'whatsapp-tone is-'+(EVALUATIONS[value]?.[1]||'muted')}});}
  /* ---------- Message detail (the classic « Détail ») ---------- */
  function openDetail(id){
    const row=rows.find(item=>item.id===Number(id));if(!row||!api)return;
    const ticket=++detailTicket,body=document.createElement('div');body.className='whatsapp-detail';
    const facts=[['Journal','#'+row.id],['Date du message',stamp(row.createdAt)],['Lead',row.leadId?'#'+row.leadId+' · '+leadName(row):''],['Édition',row.edition||(row.editionId?'#'+row.editionId:'')],
      ['Voyage',row.destination||(row.destinationId?'#'+row.destinationId:'')],['Date de départ',day(row.departure)],['Statut du message',STATUSES[row.status]?.[0]||row.status],['Évaluation du lead',EVALUATIONS[row.evaluation]?.[0]||''],
      ['Message',typeLabel(row)],['Tentative',row.attempt],['Destinataire utilisé',row.recipient],['Téléphone du contact',row.phone],['Modèle',row.template],['Origine',sourceLabel(row)],['Envoi prévu',stamp(row.scheduledAt)],
      ['ID Meta',row.providerId],['Action planifiée',row.actionId&&row.actionId!=='0'?row.actionId:''],['Corrélation',row.correlation],['Site',row.site]].filter(([,text])=>text&&text!=='—');
    body.innerHTML=(row.error?'<p class="whatsapp-detail-error" role="note">'+icon('triangle-exclamation')+'<span>'+esc(row.error)+'</span></p>':'')
      +'<dl class="whatsapp-detail-facts">'+facts.map(([label,text])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(text)+'</dd></div>').join('')+'</dl>'
      +(row.response?'<details class="whatsapp-detail-response"><summary>Réponse du service</summary><pre>'+esc(row.response)+'</pre></details>':'')
      +'<div class="dialog-actions whatsapp-detail-actions">'+(row.leadUrl?'<a class="button" href="'+esc(row.leadUrl)+'">'+icon('arrow-up-right-from-square')+'Ouvrir le lead</a>':'')+'<button type="button" class="button primary" data-whatsapp-detail-close>Fermer</button></div>';
    api.modal('Message #'+row.id,body);
    const dialog=body.closest('dialog');
    dialog?.classList.add('whatsapp-detail-dialog');dialog?.addEventListener('close',()=>dialog.classList.remove('whatsapp-detail-dialog'),{once:true});
    body.addEventListener('click',event=>{if(ticket===detailTicket&&event.target.closest('[data-whatsapp-detail-close]'))dialog?.close();});
  }
  /* ---------- Excel filter ---------- */
  function syncExcel(){
    const row=q('[data-whatsapp-excel-row]'),button=q('[data-whatsapp-excel]'),input=q('[data-whatsapp-excel-input]');
    row.hidden=!excel||view!=='logs';q('[data-whatsapp-excel-label]').textContent=excel?.label||'';
    button.hidden=view!=='logs';button.classList.toggle('is-busy',importing);button.toggleAttribute('aria-busy',importing);input.disabled=importing;
    button.querySelector('span').textContent=importing?'Lecture…':'Filtre Excel';
  }
  // The filter is the address's too (?wa_excel=), as the classic page: a reload keeps it while it lasts.
  function setExcel(next){
    excel=next;const url=new URL(location.href);if(excel)url.searchParams.set('wa_excel',excel.token);else url.searchParams.delete('wa_excel');history.replaceState(history.state,'',url);
    syncExcel();if(table&&active)table.getDatatable().ajax.reload(null,true);
  }
  async function importExcel(input){
    const file=input.files?.[0];input.value='';if(!file||importing||disposed)return;
    if(!/\.xlsx$/i.test(file.name)||file.size>MAX_BYTES){api.notice('Choisissez un fichier .xlsx de 5 Mo maximum.');return;}
    importing=true;syncExcel();
    try{
      const {data}=await call('whatsapp_log_recovery',{op:'import',workbook:file},{form:true});if(disposed)return;
      const token=String(data.token||''),count=Number(data.count)||0;if(!/^[a-f0-9-]{36}$/.test(token))throw Error('Filtre Excel indisponible. Importez le fichier à nouveau.');
      setExcel({token,label:file.name+' · '+count.toLocaleString('fr-FR')+' IDs uniques'});
      api.notice('Filtre Excel chargé : '+count+' IDs uniques, '+(Number(data.duplicates)||0)+' doublons, '+(Number(data.ignored)||0)+' valeurs ignorées.');
    }catch(error){api.notice(error.message);}
    finally{importing=false;if(!disposed)syncExcel();}
  }
  /* ---------- Selection and resends (the classic « Renvoyer les messages ») ---------- */
  const selected=()=>table?.getDatatable()?._triplanSelectedIds||new Set();
  function selection(){
    const dt=table?.getDatatable(),ids=selected(),bar=q('.whatsapp-selection');if(!bar)return;
    if(ids.size>MAX_SELECTION&&dt){window.setAdminDatatableBulkSelection?.(dt,[...ids].slice(0,MAX_SELECTION));api?.notice('Limite de 20 000 messages par sélection. Affinez les filtres.');return;}
    const count=ids.size,filtered=dt?Number(dt.page.info()?.recordsDisplay)||0:0;
    // Saved once the table holds the restored selection, never before.
    if(dt)storage.write(selectionKey(),count?[...ids]:null);
    bar.querySelector('[role="status"]').textContent=plural(count,'message sélectionné','messages sélectionnés');
    // Every page of the current filters, as the classic « Tout sélectionner ».
    const all=bar.querySelector('[data-whatsapp-select-all]');all.hidden=!(filtered>count&&filtered<=MAX_SELECTION);all.textContent='Sélectionner les '+plural(filtered,'message','messages');
    bar.querySelector('[data-whatsapp-resend] span').textContent='Renvoyer ('+count.toLocaleString('fr-FR')+')';
    bar.querySelectorAll('button').forEach(button=>{button.disabled=busy;});bar.toggleAttribute('aria-busy',busy);
    window.PrototypeCollectionTable.selection(bar,view==='logs'&&active?count:0);
    q('#whatsapp-list')?.querySelectorAll('[data-whatsapp-select]').forEach(input=>{input.checked=ids.has(input.dataset.whatsappSelect);input.disabled=busy;});
  }
  async function work(callback){
    if(busy)return;busy=true;selection();
    try{await callback();}catch(error){if(!disposed)api?.notice(error.message);}
    finally{busy=false;if(!disposed)selection();}
  }
  function selectAll(){
    const dt=table?.getDatatable();if(!dt)return;
    const applied=()=>JSON.stringify(criteria({search:dt.search(),filters:dt._triplanColFilters||{},sort:dt._triplanSortState||{}})),before=applied();
    return work(async()=>{
      const data=await recovery('select',{filters:before});
      if(before!==applied())throw Error('Les filtres ont changé. Sélectionnez à nouveau les résultats.');
      const ids=(Array.isArray(data.ids)?data.ids:[]).map(String).filter(id=>/^[1-9][0-9]{0,14}$/.test(id));
      window.setAdminDatatableBulkSelection(dt,ids);
      api.notice(plural(ids.length,'message sélectionné','messages sélectionnés')+', toutes pages comprises.');
    });
  }
  // The preview checks each recipient and keeps one message per lead; nothing is sent before the confirmation.
  function openPreview(){
    const ids=[...selected()];if(!ids.length)return;
    return work(async()=>{
      const data=await recovery('preview',{ids:JSON.stringify(ids)});
      if(!valid(data))throw Error('Prévisualisation indisponible. Réessayez.');
      preview={items:data.items,excluded:data.excluded,payload:data.payload,signature:data.signature};requestId=uuid();showPreview();
    });
  }
  const valid=value=>value&&Array.isArray(value.items)&&Array.isArray(value.excluded)&&typeof value.payload==='string'&&typeof value.signature==='string';
  function showPreview(message=''){
    const body=document.createElement('div'),count=preview.items.length,excluded=preview.excluded.length;body.className='whatsapp-resend';
    body.innerHTML='<p>Le modèle actuel d’évaluation sera renvoyé aux numéros ci-dessous, même si un précédent message a été envoyé, livré ou lu. Un seul message par lead sera envoyé après confirmation.</p>'
      +'<p class="whatsapp-resend-summary"><strong>'+plural(count,'destinataire','destinataires')+'</strong> · '+plural(excluded,'message exclu','messages exclus')+'</p>'
      +(count?'<ul class="whatsapp-resend-list">'+preview.items.map(item=>'<li><strong>#'+esc(item.lead_id)+' · '+esc(item.name||'Lead')+'</strong><span class="whatsapp-number">+'+esc(item.recipient)+'</span>'
        +(item.previous_status?'<span>Message sélectionné : '+esc(STATUSES[item.previous_status]?.[0]||JOB_STATES[item.previous_status]||item.previous_status)+'</span>':'')+'</li>').join('')+'</ul>':'')
      +(excluded?'<details class="whatsapp-resend-excluded"'+(count?'':' open')+'><summary>Voir les exclusions ('+excluded.toLocaleString('fr-FR')+')</summary><ul>'
        +preview.excluded.map(item=>'<li>Message #'+esc(item.log_id)+' · lead #'+esc(item.lead_id)+' : '+esc(item.reason)+'</li>').join('')+'</ul></details>':'')
      +'<p class="whatsapp-resend-error" role="alert" data-whatsapp-resend-error>'+esc(message)+'</p>'
      +'<div class="dialog-actions"><button type="button" class="button" data-whatsapp-resend-cancel>Annuler</button><button type="button" class="button primary" data-whatsapp-resend-confirm'+(count?'':' disabled')+'>'
      +(message?'Réessayer la confirmation':'Confirmer et renvoyer')+'</button></div>';
    api.modal('Confirmer le renvoi WhatsApp',body);
    const dialog=body.closest('dialog'),guard=event=>{if(busy)event.preventDefault();};
    dialog?.classList.add('whatsapp-resend-dialog');dialog?.addEventListener('cancel',guard);
    dialog?.addEventListener('close',()=>{dialog.classList.remove('whatsapp-resend-dialog');dialog.removeEventListener('cancel',guard);},{once:true});
    body.addEventListener('click',event=>{
      if(event.target.closest('[data-whatsapp-resend-cancel]')&&!busy)dialog?.close();
      if(event.target.closest('[data-whatsapp-resend-confirm]'))void confirmResend(body);
    });
  }
  // The request ID is kept until the server answers: retrying a confirmation finds its job instead of sending twice.
  async function confirmResend(body){
    if(busy||!preview?.items.length)return;
    const dialog=body.closest('dialog'),confirm=body.querySelector('[data-whatsapp-resend-confirm]');
    const buttons=[...body.querySelectorAll('button'),dialog?.querySelector('[data-action="close-modal"]')].filter(Boolean);
    busy=true;selection();buttons.forEach(button=>{button.disabled=true;});confirm.textContent='Mise en file…';body.querySelector('[data-whatsapp-resend-error]').textContent='';
    storage.write(pendingKey(),{preview,requestId});
    try{
      await recovery('start',{payload:preview.payload,signature:preview.signature,request_id:requestId});
      storage.write(pendingKey(),null);preview=null;requestId='';if(disposed)return;
      const dt=table?.getDatatable();if(dt)window.setAdminDatatableBulkSelection(dt,[]);
      busy=false;api.notice('Renvois mis en file. Le suivi affiche leur résultat.');reload();void openJobs();
    }catch(error){
      if(disposed)return;
      body.querySelector('[data-whatsapp-resend-error]').textContent=error.message+' Vous pouvez réessayer cette confirmation : la même sélection ne sera pas envoyée deux fois.';
      confirm.textContent='Réessayer la confirmation';
    }finally{busy=false;if(!disposed){buttons.forEach(button=>{button.disabled=false;});selection();}}
  }
  // A confirmation that got no answer (closed tab, lost connection) is offered again, with the same request ID.
  function resumePending(){
    if(restored)return;restored=true;const pending=storage.read(pendingKey());
    if(!valid(pending?.preview)||!pending.preview.items.length||!/^[a-zA-Z0-9-]{16,64}$/.test(String(pending.requestId||'')))return;
    preview=pending.preview;requestId=pending.requestId;showPreview('Une confirmation précédente n’a pas reçu de réponse. Réessayez cette même confirmation pour retrouver son suivi.');
  }
  /* ---------- « Mes relances » (the classic « Suivi de mes relances ») ---------- */
  const leadHref=id=>(window.TriplanNextConfig?.baseUrl||'/CRM/')+'leads?lead_id='+encodeURIComponent(id);
  function renderJobs(){
    const running=(jobs||[]).filter(job=>!job.finished).length,count=q('[data-whatsapp-jobs-count]');
    count.hidden=!running;count.textContent=String(running);q('[data-whatsapp-jobs]').title=running?'Suivi de mes relances : '+plural(running,'relance en cours','relances en cours'):'Suivi de mes relances';
    if(!jobsBody?.isConnected)return;
    // The newest resend opens first; later refreshes keep what the person opened or closed.
    const open=new Set([...jobsBody.querySelectorAll('details[open]')].map(node=>node.dataset.job)),first=!jobsBody.querySelector('.whatsapp-job');
    if(!jobs){jobsBody.innerHTML=jobsError?'<p class="whatsapp-jobs-empty whatsapp-error">Suivi indisponible : '+esc(jobsError)+'</p>':'<p class="whatsapp-jobs-empty" aria-busy="true">Chargement du suivi…</p>';return;}
    jobsBody.innerHTML=(jobsError?'<p class="whatsapp-jobs-empty whatsapp-error">Suivi indisponible : '+esc(jobsError)+'</p>':'')+(jobs.length?jobs.map((job,index)=>{
      const counts={};job.items.forEach(item=>{counts[item.state]=(counts[item.state]||0)+1;});const expanded=first?index===0:open.has(String(job.id));
      return '<details class="whatsapp-job" data-job="'+esc(job.id)+'"'+(expanded?' open':'')+'><summary><strong>Relance · '+plural(Number(job.total)||job.items.length,'lead','leads')+'</strong>'
        +'<span class="whatsapp-job-counts">'+Object.entries(counts).map(([state,total])=>total+' '+esc(JOB_STATES[state]||state)).join(' · ')+'</span>'
        +'</summary><ul>'
        +job.items.map(item=>'<li><a href="'+esc(leadHref(item.lead_id))+'">#'+esc(item.lead_id)+'</a><span>'+esc(JOB_STATES[item.state]||item.state)+'</span>'+(item.detail?'<span class="whatsapp-job-detail">'+esc(item.detail)+'</span>':'')+'</li>').join('')
        +'</ul></details>';}).join(''):'<p class="whatsapp-jobs-empty">Aucune relance manuelle pour votre compte.</p>');
  }
  // While a job runs, its follow-up refreshes every 15 seconds on a visible page, as the classic one.
  function loadJobs(){
    clearTimeout(jobsTimer);if(disposed)return Promise.resolve();
    return jobsLoading ||= (async()=>{
      try{const data=await recovery('jobs');if(disposed)return;jobs=(Array.isArray(data.jobs)?data.jobs:[]).filter(job=>job&&Array.isArray(job.items));jobsError='';}
      catch(error){if(!disposed)jobsError=error.message;}
      finally{jobsLoading=null;}
      if(disposed)return;renderJobs();
      if(jobs?.some(job=>!job.finished))jobsTimer=setTimeout(()=>{if(active&&!document.hidden)void loadJobs();},JOBS_EVERY);
    })();
  }
  function openJobs(){
    const body=document.createElement('div');body.className='whatsapp-jobs';jobsBody=body;
    api.modal('Suivi de mes relances',body);renderJobs();
    const dialog=body.closest('dialog');dialog?.classList.add('whatsapp-jobs-dialog');
    dialog?.addEventListener('close',()=>{dialog.classList.remove('whatsapp-jobs-dialog');if(jobsBody===body)jobsBody=null;},{once:true});
    return loadJobs();
  }
  /* ---------- « Modèles »: the CRM library of approved Meta templates (the classic section) ---------- */
  const COMPONENTS={body:'Corps',header:'En-tête texte',button:'Bouton URL / Copier'};
  const templates=()=>Object.entries(library.templates||{});
  const named=template=>template.label||template.name;
  const choices=(entries,selected)=>entries.map(([value,label])=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(label)+'</option>').join('');
  const crm=path=>(window.TriplanNextConfig?.baseUrl||'/CRM/')+path;
  // Each automation that sends the template; a used template keeps its usage until the automation is reassigned.
  function usages(key){
    const uses=[];const step=(value,label,href)=>{if(value===key)uses.push({label,href});};
    step(library.first,'Premier message',crm('evaluation-forms/?type=group_trip#whatsapp-evaluation-workflow'));step(library.reminder,'Rappel à 24 h',crm('evaluation-forms/?type=group_trip#whatsapp-evaluation-workflow'));
    Object.entries(library.workflows||{}).forEach(([type,workflow])=>{const name=type==='youvip'?'YouVIP':'Activités';step(workflow?.first,name+' · Premier message',crm('evaluation-forms/?type='+encodeURIComponent(type)));step(workflow?.reminder,name+' · Rappel',crm('evaluation-forms/?type='+encodeURIComponent(type)));});
    step(library.driver_sharing,'Partage chauffeur');step(library.edition_groups,'Invitation clients');step(library.profile_phone,'Vérification téléphone');
    return uses;
  }
  const driverReady=template=>{const used=new Set((template.mapping||[]).map(row=>row.source));return used.has('driver_first_name_prestataire')&&used.has('driver_phone');};
  function renderLibrary(){
    const host=q('[data-whatsapp-view="templates"]');if(!host)return;
    if(!host.childElementCount)host.innerHTML='<section class="card whatsapp-library" aria-labelledby="whatsapp-library-title"><header class="whatsapp-card-header"><div><h2 id="whatsapp-library-title">Bibliothèque <span class="whatsapp-count" data-whatsapp-library-count></span></h2>'
      +'<p>Les modèles approuvés dans Meta que le CRM peut envoyer, et leurs variables.</p></div><button type="button" class="button primary" data-whatsapp-template-add>'+icon('plus')+'<span>Ajouter un modèle</span></button></header>'
      +'<div class="whatsapp-library-wrap"><table class="whatsapp-library-table"><thead><tr><th scope="col">Modèle</th><th scope="col">Langue</th><th scope="col">Utilisé par</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody data-whatsapp-library-rows></tbody></table></div>'
      +'<p class="whatsapp-help whatsapp-note">'+icon('circle-info')+'<span>Pour supprimer un modèle utilisé, choisissez d’abord un autre modèle pour cet usage. Le contenu et l’approbation restent dans Meta : enregistrer un modèle n’envoie rien.</span></p></section>'
      +'<section class="card whatsapp-usages" aria-labelledby="whatsapp-usages-title"><header class="whatsapp-card-header"><div><h2 id="whatsapp-usages-title">Usages</h2><p>Le modèle de chaque envoi automatique. Enregistrer n’envoie aucun message.</p></div></header>'
      +usageForm('driver','Partage automatique des chauffeurs','Envoyé aux accompagnateurs et repérages quand « Partager le chauffeur » est activé sur le transport, puis à chaque changement de chauffeur ou d’équipe. Seuls les modèles avec « Chauffeur et prestataire » et « Téléphone du chauffeur » sont proposés.')
      +usageForm('phone','Vérification du téléphone','Envoie le code à 6 chiffres de la vérification du téléphone. Seuls les modèles OTP sont proposés.')
      +(groups?usageForm('groups','Invitation des clients aux groupes d’édition','Envoyée aux clients confirmés et payés. Bouton URL dynamique : <code>'+esc(groups.inviteUrl||'')+'</code>, associé au « Jeton du lien suivi Triplan » ; le corps peut utiliser le prénom et l’édition.',
        '<label class="whatsapp-check"><input type="checkbox" name="customer_approved" value="1"><span>Ce modèle avec bouton est approuvé dans Meta.</span></label>'):'')+'</section>';
    const list=templates();q('[data-whatsapp-library-count]').textContent=String(list.length);
    q('[data-whatsapp-library-rows]').innerHTML=list.length?list.map(([key,template])=>{
      const uses=usages(key),title=named(template);
      return '<tr data-template="'+esc(key)+'"><td data-label="Modèle"><strong>'+esc(title)+'</strong>'+(template.label?'<small>'+esc(template.name)+'</small>':'')+'</td>'
        +'<td data-label="Langue"><span class="whatsapp-language">'+esc(template.language)+'</span></td>'
        +'<td data-label="Utilisé par"><span class="whatsapp-uses">'+(uses.length?uses.map(use=>use.href?'<a class="whatsapp-use" href="'+esc(use.href)+'">'+esc(use.label)+'</a>':'<span class="whatsapp-use">'+esc(use.label)+'</span>').join(''):'<span class="whatsapp-use is-free">Disponible</span>')+'</span></td>'
        +'<td class="whatsapp-library-actions"><div class="table-actions"><button type="button" class="icon-button" data-whatsapp-template-edit="'+esc(key)+'" aria-label="'+esc('Modifier '+template.name+' · '+template.language)+'" title="Modifier">'+icon('pen')+'</button>'
        +'<button type="button" class="icon-button is-danger" data-whatsapp-template-delete="'+esc(key)+'" aria-label="'+esc('Supprimer '+template.name+' · '+template.language)+'" title="'+(uses.length?'Réaffectez ce modèle avant de le supprimer.':'Supprimer de la bibliothèque')+'"'+(uses.length?' disabled':'')+'>'+icon('trash-can')+'</button></div></td></tr>';
    }).join(''):'<tr><td colspan="4" class="whatsapp-library-empty">Aucun modèle. Ajoutez un modèle déjà approuvé dans Meta.</td></tr>';
    const fill=(name,options,value,empty)=>{const form=q('[data-whatsapp-usage="'+name+'"]');if(!form)return;const select=form.elements.template;
      if(form.dataset.dirty!=='true')select.innerHTML='<option value="">'+esc(empty)+'</option>'+choices(options.map(([key,template])=>[key,named(template)+' · '+template.language]),value);};
    fill('driver',list.filter(([,template])=>driverReady(template)),library.driver_sharing||'','Aucun modèle · envoi en attente');
    fill('phone',list.filter(([,template])=>template.body_format==='otp'),library.profile_phone||'','Aucun modèle · vérification indisponible');
    // As the classic form: every template of the library; the server refuses one whose variables do not fit an invitation.
    fill('groups',list,library.edition_groups||'','Choisir après approbation dans Meta');
    const approval=q('[data-whatsapp-usage="groups"] [name="customer_approved"]');if(approval&&q('[data-whatsapp-usage="groups"]').dataset.dirty!=='true')approval.checked=!!groups?.approved;
    syncLibrary();
  }
  function usageForm(name,title,help,extra=''){
    return '<form class="whatsapp-usage" data-whatsapp-usage="'+name+'"><label class="field whatsapp-field"><span>'+esc(title)+'</span><select name="template" aria-describedby="whatsapp-usage-'+name+'-help"></select></label>'
      +'<p class="whatsapp-help" id="whatsapp-usage-'+name+'-help">'+help+'</p>'+extra+'<div class="whatsapp-usage-actions"><button type="submit" class="button">Enregistrer</button><span class="whatsapp-form-error" role="alert" data-whatsapp-usage-error></span></div></form>';
  }
  // A usage is saved only when it changed; every library button waits while one write runs.
  function syncLibrary(){
    root.querySelectorAll('[data-whatsapp-template-add],[data-whatsapp-template-edit]').forEach(button=>{button.disabled=saving;});
    root.querySelectorAll('[data-whatsapp-template-delete]').forEach(button=>{button.disabled=saving||usages(button.dataset.whatsappTemplateDelete).length>0;});
    root.querySelectorAll('[data-whatsapp-usage]').forEach(form=>{
      const saved={driver:library.driver_sharing,phone:library.profile_phone,groups:library.edition_groups}[form.dataset.whatsappUsage]||'',approval=form.elements.customer_approved;
      const changed=form.elements.template.value!==saved||(approval&&approval.checked!==!!groups?.approved);
      form.dataset.dirty=String(changed);form.querySelector('[type="submit"]').disabled=saving||!changed;form.elements.template.disabled=saving;if(approval)approval.disabled=saving||!form.elements.template.value;
    });
    q('[data-whatsapp-view="templates"]')?.toggleAttribute('aria-busy',saving);
  }
  async function write(action,input,fallback){
    if(saving)throw Error('Un enregistrement est en cours.');
    saving=true;syncLibrary();
    try{return (await call(action,input,{fallback})).data;}
    finally{saving=false;if(!disposed)syncLibrary();}
  }
  // Every library write carries the revision it was read at: another tab's change is refused (409) and asks to reload.
  async function mutate(operation,input){
    const data=await write('manage_whatsapp_templates',{...input,operation,revision:library.revision||''},'Impossible de modifier la bibliothèque.');
    if(!data.settings||typeof data.settings.templates!=='object')throw Error('Bibliothèque indisponible. Actualisez la page.');
    library=data.settings;renderLibrary();if(data.message)api.notice(data.message);
  }
  async function saveUsage(form){
    const error=form.querySelector('[data-whatsapp-usage-error]'),name=form.dataset.whatsappUsage,key=form.elements.template.value;error.textContent='';
    try{
      if(name==='phone')await mutate('assign_phone',{key});
      else if(name==='driver'){const data=await write('triplan_driver_sharing_settings',{template:key},'Enregistrement impossible.');library.driver_sharing=String(data.template??key);api.notice('Modèle chauffeur enregistré.');}
      else{
        const data=await write('triplan_edition_groups',{operation:'save',customer_template:key,customer_approved:form.elements.customer_approved.checked&&key?'1':''},'Enregistrement impossible.');
        library.edition_groups=String(data.settings?.customer_template??key);groups={...groups,approved:!!data.settings?.customer_fingerprint};api.notice('Modèle enregistré. Aucun message envoyé.');
      }
      form.dataset.dirty='false';renderLibrary();
    }catch(failure){if(!disposed)error.textContent=failure.message;}
  }
  async function removeTemplate(key){
    const template=library.templates?.[key];if(!template||saving||usages(key).length)return;
    const confirmed=await window.CrmConfirm.open({title:'Retirer ce modèle ?',message:(template.label?template.label+' ('+template.name+' · '+template.language+')':template.name+' · '+template.language)+'. Il ne sera plus proposé dans les automatisations du CRM. Le modèle reste dans Meta et l’historique des messages est conservé.',confirmLabel:'Supprimer de la bibliothèque',danger:true});
    if(!confirmed||disposed)return;
    try{await mutate('delete',{key});q('[data-whatsapp-template-add]')?.focus();}catch(error){if(!disposed)api.notice(error.message);}
  }
  /* The editor: an approved Meta template (name and language, fixed once saved) and its variables mapped to CRM data. */
  function mappingRow(row){
    const node=document.createElement('div');node.className='whatsapp-mapping-row';
    node.innerHTML='<label class="field whatsapp-field"><span>Emplacement</span><select data-map="component">'+choices(Object.entries(COMPONENTS),row.component)+'</select></label>'
      +'<label class="field whatsapp-field"><span>Variable</span><input data-map="variable" required maxlength="60" autocomplete="off" value="'+esc(row.variable)+'" placeholder="1 ou first_name"></label>'
      +'<label class="field whatsapp-field"><span>Donnée CRM</span><select data-map="source">'+choices(Object.entries(sources),row.source in sources?row.source:Object.keys(sources)[0])+'</select></label>'
      +'<label class="field whatsapp-field" data-map-field="index"><span>Index du bouton</span><input data-map="index" required inputmode="numeric" pattern="[0-9]" maxlength="1" value="'+esc(row.index??'0')+'"></label>'
      +'<label class="field whatsapp-field" data-map-field="value"><span>Texte fixe</span><input data-map="value" required maxlength="1024" value="'+esc(row.value??'')+'"></label>'
      +'<button type="button" class="icon-button" data-whatsapp-mapping-remove aria-label="Retirer cette variable" title="Retirer cette variable">'+icon('xmark')+'</button>';
    syncRow(node);return node;
  }
  function syncRow(node){
    const component=node.querySelector('[data-map="component"]').value,source=node.querySelector('[data-map="source"]').value;
    [['index',component==='button'],['value',source==='literal']].forEach(([name,visible])=>{const field=node.querySelector('[data-map-field="'+name+'"]');field.hidden=!visible;field.querySelector('input').disabled=!visible;});
  }
  function mapping(form){
    return [...form.querySelectorAll('.whatsapp-mapping-row')].map(node=>Object.fromEntries([...node.querySelectorAll('[data-map]')].filter(input=>!input.disabled).map(input=>[input.dataset.map,input.value.trim()])));
  }
  // Numbered body variables follow each other from 1; named ones take the CRM data's name, as the classic editor.
  function nextVariable(form,component,source){
    if(component!=='body')return '1';
    return form.elements.parameter_format.value==='named'?source:String([...form.querySelectorAll('.whatsapp-mapping-row [data-map="component"]')].filter(select=>select.value==='body').length+1);
  }
  function openEditor(key=''){
    if(saving)return;const template=key?library.templates?.[key]:null;if(key&&!template)return;
    const form=document.createElement('form');form.className='whatsapp-template-editor';
    form.innerHTML='<p class="whatsapp-help">'+(template?'Le nom et la langue d’un modèle enregistré ne changent pas : ajoutez un autre modèle pour en changer.':'Renseignez le nom et la langue exacts d’un modèle déjà approuvé dans Meta.')+'</p>'
      +'<div class="whatsapp-editor-fields"><label class="field whatsapp-field"><span>Libellé <small>facultatif</small></span><input name="label" maxlength="100" autocomplete="off" placeholder="Ex. Dernier rappel d’évaluation"></label>'
      +'<label class="field whatsapp-field"><span>Nom dans Meta</span><input name="name" required maxlength="512" pattern="[a-z0-9_]+" autocomplete="off" placeholder="evaluation_reminder" aria-describedby="whatsapp-editor-name-help"'+(template?' readonly':'')+'><small id="whatsapp-editor-name-help">Minuscules, chiffres et tirets bas.</small></label>'
      +'<label class="field whatsapp-field"><span>Langue</span><input name="language" required maxlength="10" pattern="[a-z]{2,3}(_[A-Z]{2})?" autocomplete="off" value="fr" aria-describedby="whatsapp-editor-language-help"'+(template?' readonly':'')+'><small id="whatsapp-editor-language-help">Ex. fr, ar, en_US.</small></label>'
      +'<label class="field whatsapp-field"><span>Variables dans Meta</span><select name="parameter_format">'+choices([['positional','Numérotées · {{1}}, {{2}}…'],['named','Nommées · {{first_name}}']],template?.parameter_format||'positional')+'</select></label></div>'
      +'<fieldset class="whatsapp-mapping"><legend>Correspondance des variables</legend><p class="whatsapp-help">Associez chaque variable du modèle à une donnée CRM. Les boutons URL reçoivent un suffixe ou un lien complet selon le modèle Meta ; leurs index commencent à 0.</p>'
      +'<div class="whatsapp-mapping-rows" data-whatsapp-mapping></div><button type="button" class="button" data-whatsapp-mapping-add>'+icon('plus')+'<span>Ajouter une variable</span></button></fieldset>'
      +'<p class="whatsapp-form-error" role="alert" data-whatsapp-editor-error></p>'
      +'<div class="dialog-actions"><button type="button" class="button" data-whatsapp-editor-cancel>Annuler</button><button type="submit" class="button primary">Enregistrer le modèle</button></div>';
    if(template)['label','name','language'].forEach(name=>{form.elements[name].value=template[name]||'';});
    (template?.mapping||[]).forEach(row=>form.querySelector('[data-whatsapp-mapping]').append(mappingRow(row)));
    api.modal(template?'Modifier le modèle':'Ajouter un modèle',form);
    const dialog=form.closest('dialog');editor={form,key,dirty:false};dialog?.classList.add('whatsapp-editor-dialog');
    // Closing with changes asks first, from « Annuler », Escape or the dialog's own close button.
    const leave=async()=>{if(!editor?.dirty||await window.CrmConfirm.open({title:'Abandonner les modifications ?',message:'Le modèle enregistré reste inchangé.',confirmLabel:'Abandonner',danger:true}))dialog?.close();};
    const guard=event=>{if(editor?.form===form&&(editor.dirty||saving)){event.preventDefault();event.stopPropagation();if(!saving)void leave();}};
    const closer=event=>{if(event.target.closest('[data-action="close-modal"]'))guard(event);};
    dialog?.addEventListener('cancel',guard);dialog?.addEventListener('click',closer,true);
    // A late close event of the previous dialog content arrives while this one is open: it is not this editor's.
    const closed=()=>{if(dialog.open)return;dialog.classList.remove('whatsapp-editor-dialog');['cancel','close'].forEach(type=>dialog.removeEventListener(type,type==='cancel'?guard:closed));dialog.removeEventListener('click',closer,true);if(editor?.form===form)editor=null;};
    dialog?.addEventListener('close',closed);
    form.addEventListener('input',()=>{if(editor)editor.dirty=true;});
    form.addEventListener('change',event=>{
      if(editor)editor.dirty=true;const row=event.target.closest('.whatsapp-mapping-row');
      if(row){if(event.target.dataset.map==='component'&&event.target.value!=='body')row.querySelector('[data-map="variable"]').value='1';syncRow(row);}
      if(event.target.name==='parameter_format'){let position=0;form.querySelectorAll('.whatsapp-mapping-row').forEach(node=>{if(node.querySelector('[data-map="component"]').value!=='body')return;node.querySelector('[data-map="variable"]').value=event.target.value==='positional'?String(++position):node.querySelector('[data-map="source"]').value;});}
    });
    form.addEventListener('click',event=>{
      if(event.target.closest('[data-whatsapp-editor-cancel]')){void leave();return;}
      if(event.target.closest('[data-whatsapp-mapping-add]')){const source=Object.keys(sources).includes('first_name')?'first_name':Object.keys(sources)[0];const row=mappingRow({component:'body',variable:nextVariable(form,'body',source),source});form.querySelector('[data-whatsapp-mapping]').append(row);editor.dirty=true;row.querySelector('select').focus();return;}
      const remove=event.target.closest('[data-whatsapp-mapping-remove]');if(remove){remove.closest('.whatsapp-mapping-row').remove();editor.dirty=true;form.querySelector('[data-whatsapp-mapping-add]').focus();}
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(saving||!form.reportValidity())return;const error=form.querySelector('[data-whatsapp-editor-error]');error.textContent='';
      const values={name:form.elements.name.value.trim(),language:form.elements.language.value.trim(),label:form.elements.label.value.trim(),parameter_format:form.elements.parameter_format.value,mapping:JSON.stringify(mapping(form)),key};
      form.querySelectorAll('button,input,select').forEach(field=>{field.dataset.wasDisabled=String(field.disabled);field.disabled=true;});
      try{await mutate(key?'edit':'add',values);editor.dirty=false;dialog?.close();q('[data-whatsapp-template-add]')?.focus();}
      catch(failure){if(!disposed)error.textContent=failure.message;}
      finally{form.querySelectorAll('button,input,select').forEach(field=>{field.disabled=field.dataset.wasDisabled==='true';delete field.dataset.wasDisabled;});}
    });
    (template?form.elements.label:form.elements.name).focus();
  }
  /* ---------- « Test d’envoi »: one real message to a number of the user's choice (the classic card) ---------- */
  const TEST_MODES=[['hello_world','Connexion Meta · hello_world'],['template','Modèle de la bibliothèque CRM']];
  function renderTest(){
    const host=q('[data-whatsapp-view="test"]');if(!host)return;
    if(!host.childElementCount){
      const configured=!!testConfig.configured;
      host.innerHTML='<section class="card whatsapp-test-card" aria-labelledby="whatsapp-test-title"><header class="whatsapp-card-header"><div><h2 id="whatsapp-test-title">Envoyer un message de test</h2>'
        +'<p>Choisissez un modèle de la bibliothèque et renseignez ses valeurs de test.</p></div><span class="whatsapp-real-send">Envoi réel contrôlé</span></header>'
        +'<p class="whatsapp-test-notice '+(configured?'is-ok':'is-warning')+'">'+icon(configured?'circle-check':'triangle-exclamation')+'<span>'+(configured?'La configuration d’envoi Meta est disponible.':'La configuration WhatsApp est incomplète. Le test indiquera la clé manquante.')+'</span></p>'
        +'<form class="whatsapp-test-form" data-whatsapp-test-form><div class="whatsapp-test-fields">'
        +'<label class="field whatsapp-field"><span>Mode de test</span><select name="test_mode" aria-describedby="whatsapp-test-mode-help">'+choices(TEST_MODES,'hello_world')+'</select><small id="whatsapp-test-mode-help" data-whatsapp-test-description></small></label>'
        +'<label class="field whatsapp-field" data-whatsapp-test-template hidden><span>Modèle à tester</span><select name="template_key" required disabled></select></label>'
        +'<label class="field whatsapp-field"><span>Numéro WhatsApp de test</span><input type="tel" name="recipient_phone" required maxlength="32" autocomplete="tel" placeholder="+212 6 00 00 00 00" aria-describedby="whatsapp-test-phone-help"><small id="whatsapp-test-phone-help">Indiquez un numéro que vous contrôlez. Cet envoi est réel.</small></label></div>'
        +'<fieldset class="whatsapp-test-variables" data-whatsapp-test-variables hidden><legend>Valeurs de test</legend><div class="whatsapp-test-values"></div></fieldset>'
        +'<div class="whatsapp-test-actions"><button type="submit" class="button primary" data-whatsapp-test-submit><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Envoyer le test</span></button>'
        +'<p class="whatsapp-help">Le message est journalisé avec la source <code>crm_test</code> et apparaît dans le journal.</p></div>'
        +'<div class="whatsapp-test-feedback" data-whatsapp-test-feedback role="status" aria-live="polite" hidden><span></span><button type="button" class="button" data-whatsapp-test-journal hidden>'+icon('clock-rotate-left')+'<span>Voir le journal</span></button></div></form>'
        +'<p class="whatsapp-test-links"><a href="'+esc(crm('api-keys/'))+'">'+icon('key')+'<span>Configuration Meta</span></a>'+(testConfig.simulator?'<a href="'+esc(crm('booking-simulator/'))+'">'+icon('flask')+'<span>Simulateur booking</span></a>':'')+'</p></section>';
    }
    syncTest();
  }
  // The library may change in « Modèles »: the choice is kept while its template exists, and its values by CRM data.
  function syncTest(){
    const form=q('[data-whatsapp-test-form]');if(!form)return;
    const mapped=form.elements.test_mode.value==='template',select=form.elements.template_key,current=select.value;
    select.innerHTML='<option value="">Choisir un modèle</option>'+choices(templates().map(([key,template])=>[key,named(template)+' · '+template.language]),current);
    q('[data-whatsapp-test-template]').hidden=!mapped;select.disabled=testing||!mapped;
    q('[data-whatsapp-test-description]').textContent=mapped?'Les valeurs saisies servent uniquement à ce test. Un test OTP ne valide aucun numéro.':'Modèle Meta fixe hello_world, langue en_US, sans variable.';
    const template=mapped?library.templates?.[select.value]:null,host=form.querySelector('.whatsapp-test-values');
    const kept=Object.fromEntries([...host.querySelectorAll('input')].map(input=>[input.dataset.testSource,input.value]));
    const used=template?[...new Set((template.mapping||[]).map(row=>row.source))].filter(source=>source!=='literal'):[];
    host.innerHTML=used.map(source=>{const otp=source==='otp';
      return '<label class="field whatsapp-field"><span>'+esc(sources[source]||source)+'</span><input data-test-source="'+esc(source)+'" required maxlength="'+(otp?6:1024)+'"'+(otp?' inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" placeholder="123456"':'')+' value="'+esc(kept[source]??'')+'"></label>';}).join('');
    form.querySelector('[data-whatsapp-test-variables]').hidden=!used.length;
    form.querySelectorAll('button,input,select').forEach(field=>{if(field!==select)field.disabled=testing;});
    const submit=form.querySelector('[data-whatsapp-test-submit]');submit.toggleAttribute('aria-busy',testing);submit.querySelector('span').textContent=testing?'Envoi en cours…':'Envoyer le test';
  }
  function testFeedback(message,tone,journal=false){
    const box=q('[data-whatsapp-test-feedback]');box.hidden=false;box.className='whatsapp-test-feedback is-'+tone;box.querySelector('span').textContent=message;box.querySelector('[data-whatsapp-test-journal]').hidden=!journal;
  }
  async function sendTest(form){
    if(testing||!form.reportValidity())return;
    const mapped=form.elements.test_mode.value==='template';
    const input={test_mode:form.elements.test_mode.value,recipient_phone:form.elements.recipient_phone.value.trim()};
    if(mapped){input.template_key=form.elements.template_key.value;input.test_variables=JSON.stringify(Object.fromEntries([...form.querySelectorAll('[data-test-source]')].map(field=>[field.dataset.testSource,field.value])));}
    testing=true;syncTest();q('[data-whatsapp-test-feedback]').hidden=true;
    try{
      const {data}=await call('test_evaluation_whatsapp',input,{fallback:'Le test WhatsApp a échoué.'});
      testFeedback([data.message||'Message de test accepté par Meta.',data.recipient_phone?'Destinataire : '+data.recipient_phone+'.':'',data.provider_message_id?'ID Meta : '+data.provider_message_id+'.':''].filter(Boolean).join(' '),'success',true);
    }catch(error){if(!disposed)testFeedback(error.message||'Le test WhatsApp a échoué.','danger');}
    finally{testing=false;if(!disposed)syncTest();}
  }
  /* ---------- Views ---------- */
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="view"]'),view,null);}
  function render(){
    syncPipeline();syncExcel();const listed=view==='logs';q('[data-whatsapp-jobs]').hidden=!listed;selection();if(listed&&active&&jobs===null&&!jobsLoading)void loadJobs();
    root.querySelectorAll('[data-whatsapp-view]').forEach(node=>{node.hidden=node.dataset.whatsappView!==view;});
    if(view==='templates')renderLibrary();
    if(view==='test')renderTest();
    q('#whatsapp-table-pagination').hidden=!listed;q('.whatsapp-load-error').hidden=true;resize();
  }
  function invalidate(){generation++;request?.abort();fetching=false;releaseLoading?.();releaseLoading=null;root.removeAttribute('aria-busy');}
  async function showTable(){
    const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.whatsapp-data-block'),wide?'table':'whatsappList'):null;
    try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}
    catch(error){showError(error);return false;}finally{clear?.();}
  }
  function select(next){
    next=VIEWS.some(([key])=>key===next)?next:DEFAULT;if(next===view&&active)return;
    view=next;const url=new URL(location.href);url.searchParams.set('view',view);url.hash='';history.replaceState(history.state,'',url);
    api?.viewChanged?.(view);if(!active)return;render();if(view==='logs')void showTable();
  }
  function reload({quiet:silent=false,reset=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||view!=='logs'||!table||silent&&(fetching||importing||interacting))return false;
    quiet=silent;table.getDatatable().ajax.reload(null,reset);return true;
  }
  async function activate(){
    active=true;render();if(view!=='logs')return true;
    if(jobs?.some(job=>!job.finished))void loadJobs();
    const shown=await showTable();if(shown&&active&&!disposed)resumePending();return shown;
  }
  root.addEventListener('triplan:pipeline-select',event=>{event.stopPropagation();if(event.detail.group==='view')select(String(event.detail.value||''));},{signal:events.signal});
  root.addEventListener('change',event=>{
    if(event.target.matches('[data-whatsapp-excel-input]'))void importExcel(event.target);
    if(event.target.closest('[data-whatsapp-test-form]')&&['test_mode','template_key'].includes(event.target.name)){syncTest();return;}
    const usage=event.target.closest('[data-whatsapp-usage]');
    if(usage){if(event.target.name==='template'&&usage.elements.customer_approved)usage.elements.customer_approved.checked=false;usage.dataset.dirty='true';syncLibrary();}
    if(event.target.matches('[data-whatsapp-select]')&&table){const ids=new Set(selected());event.target.checked?ids.add(event.target.dataset.whatsappSelect):ids.delete(event.target.dataset.whatsappSelect);window.setAdminDatatableBulkSelection(table.getDatatable(),[...ids]);}
  },{signal:events.signal});
  root.addEventListener('submit',event=>{
    const test=event.target.closest('[data-whatsapp-test-form]');if(test){event.preventDefault();void sendTest(test);return;}
    const form=event.target.closest('[data-whatsapp-usage]');if(!form)return;event.preventDefault();if(!saving)void saveUsage(form);
  },{signal:events.signal});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&active&&jobs?.some(job=>!job.finished))void loadJobs();},{signal:events.signal});
  root.addEventListener('click',event=>{
    const target=event.target.closest('button,[data-id]');if(!target||target.disabled)return;
    if(target.hasAttribute('data-whatsapp-open')){event.stopPropagation();openDetail(target.dataset.whatsappOpen);return;}
    if(target.matches('.whatsapp-list-row')&&!event.target.closest('a,label')){openDetail(target.dataset.id);return;}
    if(target.hasAttribute('data-whatsapp-select-all')){void selectAll();return;}
    if(target.hasAttribute('data-whatsapp-resend')){void openPreview();return;}
    if(target.hasAttribute('data-whatsapp-clear')&&table){window.setAdminDatatableBulkSelection(table.getDatatable(),[]);return;}
    if(target.hasAttribute('data-whatsapp-jobs')){void openJobs();return;}
    if(target.hasAttribute('data-whatsapp-test-journal')){select('logs');return;}
    if(target.hasAttribute('data-whatsapp-template-add')){openEditor();return;}
    if(target.hasAttribute('data-whatsapp-template-edit')){openEditor(target.dataset.whatsappTemplateEdit);return;}
    if(target.hasAttribute('data-whatsapp-template-delete')){void removeTemplate(target.dataset.whatsappTemplateDelete);return;}
    if(target.hasAttribute('data-whatsapp-excel-remove')){setExcel(null);q('[data-whatsapp-excel-input]')?.focus();}
    if(target.hasAttribute('data-whatsapp-retry'))void(table?reload():showTable());
    if(target.hasAttribute('data-whatsapp-zoom')&&table){zoom=target.dataset.whatsappZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(target.dataset.whatsappZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeWhatsAppPage={
    mount(adapter){
      if(api)return;api=adapter;
      const config=window.TriplanNextConfig?.whatsapp||{},token=new URL(location.href).searchParams.get('wa_excel')||'';
      facets=config.facets&&typeof config.facets==='object'?config.facets:{};
      library=config.library&&typeof config.library==='object'&&config.library.templates&&typeof config.library.templates==='object'?config.library:{templates:{}};
      sources=config.sources&&typeof config.sources==='object'?config.sources:{};groups=config.groups&&typeof config.groups==='object'?config.groups:null;
      testConfig=config.test&&typeof config.test==='object'?config.test:{};
      // An Excel filter of the address the server refused keeps its token: the journal then answers why, as the classic page.
      if(/^[a-f0-9-]{36}$/.test(token))excel={token,label:config.excel?.token===token?String(config.excel.label||''):'Filtre Excel indisponible'};
      const anchored=ANCHORS[location.hash];view=VIEWS.some(([key])=>key===adapter.view)?adapter.view:anchored||DEFAULT;
      q('.whatsapp-pipeline').innerHTML=pipeField('view','Vue',VIEWS);
      removeResize=window.PrototypeLayout.onResize(resize);
    },
    activate,reload,invalidate,list,filters,select,view:()=>view,
    deactivate(){active=false;clearTimeout(jobsTimer);invalidate();selection();return true;},hasPending:()=>importing||busy||saving||testing||!!editor?.dirty||[...root.querySelectorAll('[data-whatsapp-usage]')].some(form=>form.dataset.dirty==='true'),table:()=>table?.getDatatable(),
    destroy(){active=false;disposed=true;clearTimeout(jobsTimer);selectionObserver?.disconnect();invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
