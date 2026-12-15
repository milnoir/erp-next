/* « Marketing › Modèles WhatsApp » (#966): the WhatsApp Business account's templates as Meta holds them, on the
   shared collection table. triplan_marketing_whatsapp_templates lists the kept copy and synchronises it with Meta
   (WhatsAppTemplates); the page synchronises by itself when the last check is over an hour old. The line above the
   table says whether Meta accepts the token and when the list was read; a problem keeps the last list on screen.
   « Aperçu » shows a template's message, with « Modifier » and « Supprimer » within Meta's limits. Templates the CRM
   already sends (Configuration › WhatsApp) are marked.
   Part 2: « Nouveau modèle » and « Modifier » open the editor in the shared dialog, the form beside a live WhatsApp
   preview: header, message with variables linked to CRM data and their examples for Meta's review, footer, buttons,
   or the options of a verification code. Outside production the writes are simulated (WhatsAppTemplates).
   #967: a marketing template can be a carousel, the message followed by 2 to 10 cards sharing one structure (image or
   video, an optional text, 1 or 2 buttons). Each card takes its own sample and examples; the preview shows the cards
   side by side. The campaigns (#968) will fill the cards from the catalogue.
   #969: a line above the table gives the month's estimated cost and the free service messages used; « Coûts » opens
   the detail (categories, campaigns, months, conversations from an ad, Meta's own figures) and the rates, which the
   marketing settings right changes. Part 2: the same line gives the number's quality and messaging limit, the templates
   Meta paused or disabled (a click shows them) and the alerts of the last 7 days. */
(() => {
  'use strict';
  const root=document.querySelector('#whatsapp-templates-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',ACTION='triplan_marketing_whatsapp_templates';
  const STATUSES=[['all','Tous'],['approved','Approuvés'],['pending','En attente'],['rejected','Refusés'],['inactive','Inactifs']];
  // Meta's statuses, grouped for the dropdown: anything not approved, pending or rejected is inactive (paused, disabled…).
  const GROUPS={APPROVED:'approved',PENDING:'pending',IN_APPEAL:'pending',REJECTED:'rejected'};
  const STATUS_LABELS={APPROVED:'Approuvé',PENDING:'En attente',IN_APPEAL:'En appel',REJECTED:'Refusé',PAUSED:'En pause',DISABLED:'Désactivé',FLAGGED:'Signalé',LIMIT_EXCEEDED:'Limite atteinte',ARCHIVED:'Archivé',PENDING_DELETION:'Suppression en cours'};
  const REASONS={ABUSIVE_CONTENT:'Contenu abusif',INVALID_FORMAT:'Format invalide',INCORRECT_CATEGORY:'Catégorie incorrecte',TAG_CONTENT_MISMATCH:'Contenu et catégorie ne correspondent pas',SCAM:'Arnaque présumée',PROMOTIONAL:'Contenu promotionnel'};
  const QUALITY={GREEN:['Élevée','high'],YELLOW:['Moyenne','medium'],RED:['Faible','low'],UNKNOWN:['Inconnue','unknown']};
  const CATEGORIES={MARKETING:'Marketing',UTILITY:'Utilitaire',AUTHENTICATION:'Authentification'};
  const LANGUAGES={fr:'Français',ar:'Arabe',en:'Anglais',en_US:'Anglais (US)',en_GB:'Anglais (GB)',es:'Espagnol'};
  const HEADERS={TEXT:'Texte',IMAGE:'Image',VIDEO:'Vidéo',DOCUMENT:'Document',LOCATION:'Lieu'};
  const BUTTONS={URL:'Lien',QUICK_REPLY:'Réponse rapide',PHONE_NUMBER:'Appel',COPY_CODE:'Copier le code',OTP:'Code',FLOW:'Formulaire',CATALOG:'Catalogue',MPM:'Produits'};
  let api,table,active=false,disposed=false,wide=false,rows=[],status='all',connection=null,syncedAt=null,loaded=false,syncing=false,signature='';
  let canManage=false,simulated=false,config=null,editor=null,saving=false,costs=null,numberHealth=null,costsView=null,costsBusy=false,costsTicket=0,ratesOpen=false,account='',accounts=[],readOnly=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,zoom=100,autoSyncAt=0;
  const events=new AbortController();
  // Samples go as files (the header's, or one per card): the request is then multipart.
  async function call(input,signal,files=null){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const attached=Object.entries(files||{}).filter(([,file])=>file);
    const body=attached.length?new FormData():new URLSearchParams();body.set('action',ACTION);body.set('nonce',config.nonce);
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    attached.forEach(([name,file])=>body.set(name,file,file.name));
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Modèles WhatsApp indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object')throw Error(result?.data?.message||'Modèles WhatsApp indisponibles. Réessayez.');
    return result.data;
  }
  const text=value=>typeof value==='string'?value:'';
  function model(row){
    const id=String(row?.id??'');if(!/^\d+$/.test(id)||!text(row.name)||!text(row.language))throw Error('Un modèle reçu est invalide.');
    const header=row.header&&typeof row.header==='object'?{format:text(row.header.format)||'TEXT',text:text(row.header.text)}:null;
    const buttonsOf=list=>(Array.isArray(list)?list:[]).filter(item=>item&&typeof item==='object').map(item=>({type:text(item.type),text:text(item.text),url:text(item.url),phone:text(item.phone)}));
    const buttons=buttonsOf(row.buttons);
    const carousel=(Array.isArray(row.carousel?.cards)?row.carousel.cards:[]).filter(card=>card&&typeof card==='object').map(card=>({media:text(card.media),body:text(card.body),buttons:buttonsOf(card.buttons)}));
    const own=row.crm&&typeof row.crm==='object'?row.crm:{};
    const crm={created:own.created===true,label:text(own.label),simulated:own.simulated===true,library:text(own.library),libraryNote:text(own.library_note),editable:own.editable===true,
      editNote:text(own.edit_note),nextEdit:moment(own.next_edit),deletable:own.deletable===true,deleteNote:text(own.delete_note)};
    return {id,name:row.name,language:row.language,category:text(row.category),status:text(row.status),quality:text(row.quality),reason:text(row.reason),detail:text(row.detail),
      header,body:text(row.body),footer:text(row.footer),buttons,cards:Math.max(0,Number(row.cards)||0),carousel,declared:row.declared===true,declaredLabel:text(row.declared_label),crm};
  }
  function moment(value){return value&&typeof value==='object'&&text(value.label)?{iso:text(value.iso),label:value.label}:null;}
  function page(data){
    if(!Array.isArray(data.templates)||!data.connection||typeof data.connection!=='object')throw Error('Modèles WhatsApp indisponibles. Réessayez.');
    const settings=data.editor&&typeof data.editor==='object'?data.editor:null;
    return {rows:data.templates.map(model),connection:data.connection,syncedAt:moment(data.synced_at),stale:data.stale===true,canManage:data.can_manage===true,simulated:data.simulated===true,
      config:settings&&Array.isArray(settings.fields)?settings:null,costs:data.costs&&typeof data.costs==='object'?data.costs:null,
      quality:data.quality&&typeof data.quality==='object'?data.quality:null,
      // #1242: one WhatsApp account per screen; those of the conversation numbers are read only.
      account:text(data.account),accounts:Array.isArray(data.accounts)?data.accounts.filter(item=>item&&item.id):[],readOnly:data.read_only===true};
  }
  const list=signal=>call({operation:'list',account},signal).then(page);
  const group=row=>GROUPS[row.status]||'inactive';
  const visible=()=>status==='all'?rows:rows.filter(row=>group(row)===status);
  const counts=()=>({all:rows.length,...Object.fromEntries(STATUSES.slice(1).map(([key])=>[key,rows.filter(row=>group(row)===key).length]))});
  const language=code=>LANGUAGES[code]||code;
  const badge=row=>'<span class="wa-template-status is-'+group(row)+'">'+esc(STATUS_LABELS[row.status]||row.status||'Inconnu')+'</span>';
  // A refusal or a pause carries Meta's reason, shown where the status is.
  const why=row=>{const reason=row.reason?REASONS[row.reason]||row.reason:'';return reason||row.detail?'<span class="wa-template-reason">'+esc([reason,row.detail].filter(Boolean).join(' · '))+'</span>':'';};
  const state=row=>'<div class="wa-template-state">'+badge(row)+why(row)+'</div>';
  const quality=row=>{const [label,tone]=QUALITY[row.quality]||['—','none'];return '<span class="wa-template-quality is-'+tone+'">'+esc(label)+'</span>';};
  const content=row=>(row.header&&row.header.format!=='TEXT'?'['+(HEADERS[row.header.format]||row.header.format)+'] ':'')+(row.cards?'['+row.cards+' cartes] ':'')+row.body;
  const crm=row=>row.declared?'<span class="wa-template-crm">'+icon('check')+'<span>'+esc(row.declaredLabel||'Utilisé')+'</span></span>'
    :row.crm.created?'<span class="wa-template-muted">'+esc(row.crm.simulated?'Créé ici · simulé':'Créé ici')+'</span>':'<span class="wa-template-muted">—</span>';
  const previewButton=row=>'<button type="button" class="icon-button" data-wa-template-preview="'+esc(row.id)+'" data-admin-row-click-ignore aria-label="'+esc('Aperçu de '+row.name)+'" title="Aperçu">'+icon('eye')+'</button>';
  function columns(){
    const column=(name,title,display,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
    return [
      column('name','Nom',row=>'<strong class="wa-template-name">'+esc(row.name)+'</strong>',{className:'wa-template-wrap-cell'}),
      column('language','Langue',row=>esc(language(row.language)),{render:(value,type,row)=>type==='display'?esc(language(row.language)):language(row.language)}),
      column('category','Catégorie',row=>esc(CATEGORIES[row.category]||row.category||'—'),{render:(value,type,row)=>type==='display'?esc(CATEGORIES[row.category]||row.category||'—'):CATEGORIES[row.category]||row.category}),
      column('status','Statut',state,{className:'wa-template-wrap-cell',render:(value,type,row)=>type==='display'?state(row):STATUS_LABELS[row.status]||row.status}),
      column('quality','Qualité',quality,{render:(value,type,row)=>type==='display'?quality(row):(QUALITY[row.quality]||['—'])[0]}),
      column('body','Message',row=>'<div class="wa-template-body" dir="auto">'+esc(content(row))+'</div>',{className:'wa-template-body-cell'}),
      column('declared','Dans le CRM',crm,{className:'wa-template-wrap-cell',render:(value,type,row)=>type==='display'?crm(row):row.declared?row.declaredLabel||'Utilisé':''}),
      {data:'id',name:'preview',title:'Aperçu',className:'wa-template-action-cell',defaultContent:'',filterable:false,orderable:false,searchable:false,render:(value,type,row)=>type==='display'?previewButton(row):''}
    ];
  }
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="wa-templates-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="wa-templates-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header wa-templates-header"><div class="wa-templates-pipeline crm-pipe-bar" data-lead-pipeline="whatsapp-templates">'+pipeField('status','Statut',STATUSES)+'</div><div id="wa-templates-table-tools" class="table-tools"></div>'
    +'<label class="wa-templates-account" hidden><select data-wa-templates-account aria-label="Compte WhatsApp"></select></label>'
    +'<button type="button" class="button soft wa-templates-sync" data-wa-templates-sync>'+icon('rotate')+'<span>Synchroniser</span></button>'
    +'<button type="button" class="button primary wa-templates-new" data-wa-template-new aria-label="Nouveau modèle" title="Nouveau modèle" hidden>'+icon('plus')+'<span>Nouveau modèle</span></button>'
    +'<button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header>'
    +'<p class="wa-templates-connection" role="status" aria-live="polite" hidden></p>'
    +'<div class="wa-templates-health" hidden></div>'
    +'<p class="wa-templates-simulated" hidden>'+icon('flask')+'<span>Mode simulé : créer, modifier ou supprimer un modèle reste dans le CRM. Rien n’est envoyé à Meta en dehors du site de production.</span></p>'
    +'<div class="wa-templates-load-error" role="alert" hidden></div>'
    +'<div class="data-block wa-templates-data-block"><div id="wa-templates-table-region" class="table-region"><div id="wa-templates-datatable"></div></div><div id="wa-templates-list" class="wa-templates-list" tabindex="-1" hidden></div></div>'
    +'<div id="wa-templates-table-pagination" class="table-pagination"></div>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.wa-templates-header'),{expand:'.pane-expand',tools:'#wa-templates-table-tools',quick:'.wa-templates-pipeline',extras:['.wa-templates-sync','.wa-templates-new']});
  window.PrototypeSkeleton.shapes.waTemplatesTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.waTemplatesList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="wa-templates-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:52%"></span><span class="skeleton-bar" style="width:36%"></span><span class="skeleton-bar" style="width:84%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="status"]'),status,loaded?counts():null);}
  // The line above the table: Meta's answer to the last check, and the date of the list on screen.
  function banner(){
    const line=q('.wa-templates-connection'),button=q('[data-wa-templates-sync]');
    button.disabled=syncing;button.toggleAttribute('aria-busy',syncing);button.querySelector('span').textContent=syncing?'Synchronisation…':'Synchroniser';button.setAttribute('aria-label',syncing?'Synchronisation avec Meta en cours':'Synchroniser avec Meta');button.title=button.getAttribute('aria-label');
    q('[data-wa-template-new]').hidden=!loaded||!canManage;q('.wa-templates-simulated').hidden=!loaded||!canManage||!simulated;health();
    const choice=q('.wa-templates-account'),select=choice.querySelector('select'),options=choices(accounts.map(item=>[item.id,text(item.label)||item.id]),account);
    choice.hidden=!loaded||accounts.length<2;select.disabled=syncing||fetching;if(select.dataset.options!==options){select.innerHTML=options;select.dataset.options=options;}select.value=account;
    if(!loaded){line.hidden=true;return;}
    const list=syncedAt?'Liste lue chez Meta le '+syncedAt.label+'.':'';
    let message='',tone='';
    if(readOnly&&connection?.ok)message='Compte des conversations : modèles en lecture seule. ';
    if(syncing&&!connection?.checked)message='Lecture des modèles chez Meta…';
    else if(!connection?.checked)message='Pas encore synchronisé avec Meta.';
    else if(connection.ok){
      message+=list;
      // A person's token stops with their session; a system user's does not expire.
      const expires=Number(connection.expires_at)||0;
      if(expires){message+=' Le jeton WhatsApp expire le '+new Date(expires*1000).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric'})+' : préférez celui d’un utilisateur système.';tone='warning';}
    }else{message=text(connection.message)||'Synchronisation impossible.';tone='danger';if(list)message+=' '+list.replace('Liste lue','Dernière liste lue');}
    line.hidden=!message;line.className='wa-templates-connection'+(tone?' is-'+tone:'');line.innerHTML=(tone==='danger'?icon('triangle-exclamation'):tone==='warning'?icon('circle-info'):'')+'<span>'+esc(message.trim())+'</span>';
  }
  function showError(error){const host=q('.wa-templates-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Modèles WhatsApp indisponibles.')+'</span><button type="button" class="button" data-wa-templates-retry>Réessayer</button>';}
  function emptyState(){
    const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;
    if(filtered)return window.PrototypeRecords.empty({title:'Aucun modèle',detail:'Aucun résultat ne correspond aux filtres.',action:null,glyph:'comment-dots'});
    if(rows.length)return window.PrototypeRecords.empty({title:'Aucun modèle',detail:'Aucun modèle dans ce statut.',action:null,glyph:'comment-dots'});
    return window.PrototypeRecords.empty({title:'Aucun modèle',detail:connection?.checked&&connection.ok?'Le compte WhatsApp Business n’a aucun modèle.':'Les modèles du compte WhatsApp Business apparaîtront après la synchronisation.',action:null,glyph:'comment-dots'});
  }
  function draw(){
    if(wide||!table)return;
    const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();
    q('#wa-templates-list').innerHTML=shown.length?shown.map(row=>'<article class="wa-templates-list-row" data-id="'+esc(row.id)+'"><div class="wa-templates-list-main"><strong class="wa-template-name">'+esc(row.name)+'</strong><span class="wa-templates-list-meta">'+esc([language(row.language),CATEGORIES[row.category]||row.category].filter(Boolean).join(' · '))+'</span>'+state(row)+'<span class="wa-templates-list-quality">Qualité : '+quality(row)+'</span><div class="wa-template-body" dir="auto">'+esc(content(row))+'</div>'+(row.declared?crm(row):'')+'</div><div class="wa-templates-list-action">'+previewButton(row)+'</div></article>').join(''):emptyState();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#wa-templates-table-region').hidden=!wide;q('#wa-templates-list').hidden=wide;q('#wa-templates-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-wa-templates-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-wa-templates-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-wa-templates-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-wa-templates-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  // Local data: the status choice and every answer only swap the table's rows.
  function repaint(resetPaging=false){syncPipeline();banner();if(!table)return;table.currentData=visible();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(resetPaging);draw();}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-whatsapp-templates',mode:'local',tableId:'whatsapp-templates-workspace-table',hostSelector:'#wa-templates-datatable',container:root,data:visible(),columnPrefsKey:'nextWhatsappTemplatesCols',pageSizePrefsKey:'nextWhatsappTemplatesPageSize',pageLength:20,rowIdPrefix:'whatsapp-template-',localDataSort:true,selectable:false,columns:columns(),
      localDatatableOverrides:{language:{emptyTable:'Aucun modèle',zeroRecords:'Aucun modèle ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#wa-templates-table-tools').append(chrome.toolbar);q('#wa-templates-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});
    dt.on('draw.whatsappTemplatesPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#wa-templates-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  // A new answer replaces the rows only when it changed; the page's check and list date always follow.
  async function apply(next){
    const changed=JSON.stringify(next.rows)!==signature;rows=next.rows;connection=next.connection;syncedAt=next.syncedAt;loaded=true;
    canManage=next.canManage;simulated=next.simulated;account=next.account;accounts=next.accounts;readOnly=next.readOnly;config=next.config||config;costs=next.costs;numberHealth=next.quality;
    if(changed||!table){signature=JSON.stringify(rows);if(!table){syncPipeline();banner();await init();}else repaint();}else{syncPipeline();banner();}
  }
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open]');
    if(!active||disposed||quiet&&(fetching||syncing||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.wa-templates-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.wa-templates-data-block'):q('#wa-templates-list'),wide?(table?'table':'waTemplatesTable'):'waTemplatesList'):null;
    let next=null;
    try{next=await list(request.signal);if(ticket!==generation||!active||disposed)return false;await apply(next);}
    catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
    // Over an hour since Meta was last asked: read again, the list staying on screen meanwhile; after a failed
    // attempt, not before five minutes.
    if(next.stale&&!syncing&&Date.now()-autoSyncAt>=300000){autoSyncAt=Date.now();void sync({quiet:true});}
    return true;
  }
  async function sync({quiet=false}={}){
    if(syncing||!active||disposed)return false;
    syncing=true;banner();
    try{
      const next=page(await call({operation:'sync',account}));if(!active||disposed)return false;
      await apply(next);
      if(!quiet)api.notice(next.connection.ok?(next.rows.length>1?next.rows.length+' modèles synchronisés.':next.rows.length===1?'1 modèle synchronisé.':'Aucun modèle chez Meta.'):'Synchronisation impossible. Le détail est au-dessus du tableau.');
      return next.connection.ok===true;
    }catch(error){if(!quiet)api.notice(error.message);return false;}
    finally{syncing=false;if(!disposed)banner();}
  }
  function filters(openModal=body=>api.modal('Filtres des modèles',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  // The message as the person receives it: header, text, footer and buttons; Meta's reason when refused or paused.
  function preview(id){
    const row=rows.find(item=>item.id===id);if(!row)return;
    const facts=[['Langue',language(row.language)],['Catégorie',CATEGORIES[row.category]||row.category||'—'],['Statut',STATUS_LABELS[row.status]||row.status||'—'],['Qualité',(QUALITY[row.quality]||['—'])[0]]];
    if(row.reason||row.detail)facts.push(['Motif',[REASONS[row.reason]||row.reason,row.detail].filter(Boolean).join(' · ')]);
    if(row.declared)facts.push(['Dans le CRM',row.declaredLabel||'Utilisé par une automatisation']);
    const header=row.header?row.header.format==='TEXT'?'<strong class="wa-bubble-header" dir="auto">'+esc(row.header.text)+'</strong>':'<span class="wa-bubble-media">'+icon(row.header.format==='VIDEO'?'video':row.header.format==='DOCUMENT'?'file-lines':'image')+esc(HEADERS[row.header.format]||row.header.format)+'</span>':'';
    const buttons=row.buttons.length?'<ul class="wa-bubble-buttons">'+row.buttons.map(button=>'<li><span>'+esc(button.text||BUTTONS[button.type]||button.type)+'</span><small>'+esc([BUTTONS[button.type]||button.type,button.url||button.phone].filter(Boolean).join(' · '))+'</small></li>').join('')+'</ul>':'';
    if(row.crm.created&&row.crm.libraryNote)facts.push(['Bibliothèque',row.crm.libraryNote]);
    // What Meta allows now, and why not when it does not.
    const notes=canManage?[row.crm.editable?'':row.crm.editNote+(row.crm.nextEdit?' Prochaine modification possible le '+row.crm.nextEdit.label+'.':''),row.crm.deletable?'':row.crm.deleteNote].filter(Boolean):[];
    const manage=canManage?(notes.length?'<ul class="wa-template-manage-notes">'+notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul>':'')
      +(row.crm.editable||row.crm.deletable?'<div class="dialog-actions wa-template-manage">'+(row.crm.deletable?'<button type="button" class="button is-danger" data-wa-template-delete="'+esc(row.id)+'">'+icon('trash')+'<span>Supprimer</span></button>':'')
        +(row.crm.editable?'<button type="button" class="button primary" data-wa-template-edit="'+esc(row.id)+'">'+icon('pen')+'<span>Modifier</span></button>':'')+'</div>':''):'';
    // A carousel's cards follow the message; a list read before the cards were kept only counts them.
    const cards=row.carousel.length?carouselHtml(row.carousel.map(card=>({media:mediaHtml(card.media,HEADERS[card.media]||card.media||'Média'),body:card.body?formatted(card.body):'',
      buttons:card.buttons.map(button=>button.text||BUTTONS[button.type]||button.type)}))):'';
    api.modal(row.name,'<dl class="workspace-facts wa-template-facts">'+facts.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'
      +'<div class="wa-template-preview"><div class="wa-bubble">'+header+'<p class="wa-bubble-body" dir="auto">'+formatted(row.body||'—')+'</p>'+(row.cards&&!cards?'<p class="wa-bubble-note">'+row.cards+' cartes de carrousel</p>':'')+(row.footer?'<small class="wa-bubble-footer">'+esc(row.footer)+'</small>':'')+'</div>'+buttons+cards+'</div>'+manage);
  }
  const mediaHtml=(format,label)=>'<span class="wa-bubble-media">'+icon(format==='VIDEO'?'video':format==='DOCUMENT'?'file-lines':'image')+esc(label)+'</span>';
  // The cards side by side, as WhatsApp scrolls them: media and text are HTML already, buttons are labels.
  const carouselHtml=cards=>'<div class="wa-carousel" role="list" aria-label="Cartes du carrousel">'+cards.map((card,index)=>'<div class="wa-carousel-card" role="listitem" aria-label="Carte '+(index+1)+'">'+card.media
    +(card.body?'<p class="wa-bubble-body" dir="auto">'+card.body+'</p>':'')+(card.buttons.length?'<ul class="wa-bubble-buttons">'+card.buttons.map(label=>'<li><span dir="auto">'+esc(label)+'</span></li>').join('')+'</ul>':'')+'</div>').join('')+'</div>';
  // The open dialog closes first: the host's close handler then runs for it, not for what opens next.
  function afterClose(next){const dialog=document.querySelector('#modal');if(!dialog?.open){next();return;}dialog.addEventListener('close',()=>{if(!disposed)next();},{once:true});dialog.close();}
  async function removeTemplate(id){
    const row=rows.find(item=>item.id===id);if(!row||saving||!row.crm.deletable)return;
    const local=simulated||row.crm.simulated;
    const confirmed=await window.CrmConfirm.open({title:'Supprimer ce modèle ?',message:row.name+' · '+language(row.language)+'. '+(local?'Mode simulé : rien n’est supprimé chez Meta.'
      :'Meta le supprime dans cette langue ; son nom ne pourra pas resservir avant 30 jours. Les messages déjà envoyés ne changent pas.'),confirmLabel:'Supprimer le modèle',danger:true});
    if(!confirmed||disposed)return;
    saving=true;
    try{const data=await call({operation:'delete',id});if(disposed)return;await apply(page(data));api.notice(text(data.message)||'Modèle supprimé.');q('[data-wa-template-new]')?.focus();}
    catch(error){if(!disposed)api.notice(error.message);}
    finally{saving=false;}
  }
  /* ---------- The editor (#966, part 2) ---------- */
  const VARIABLE=/\{\{\s*(\d+)\s*\}\}/g,WHERE={header:'de l’en-tête',body:'du message',button:'du lien'};
  const MESSAGE_BUTTONS={QUICK_REPLY:'Réponse rapide',URL:'Lien',PHONE_NUMBER:'Appel',COPY_CODE:'Copier le code',OPT_OUT:'Désinscription du marketing'},CARD_BUTTONS={QUICK_REPLY:'Réponse rapide',URL:'Lien',PHONE_NUMBER:'Appel'};
  const numbers=value=>[...String(value||'').matchAll(VARIABLE)].map(match=>Number(match[1]));
  const choices=(items,selected)=>items.map(([value,label])=>'<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>').join('');
  const fields=()=>config?.fields||[];
  const fieldExample=key=>text(fields().find(field=>field.key===key)?.example);
  const limit=key=>Number(config?.limits?.[key])||{header:60,body:1024,footer:60,button:25,buttons:10,url:2000,code:15,example:200,cards_min:2,cards:10,card_body:160,card_buttons:2}[key];
  const ACCEPT={IMAGE:'image/jpeg,image/png',VIDEO:'video/mp4',DOCUMENT:'application/pdf'},SAMPLE_LABEL={IMAGE:'Image JPEG ou PNG, 5 Mo au plus',VIDEO:'Vidéo MP4, 16 Mo au plus',DOCUMENT:'PDF, 16 Mo au plus'};
  // A message's buttons, or (card) a carousel card's: quick reply, link or call.
  function buttonRow(button={type:'QUICK_REPLY'},card=false){
    const node=document.createElement('div');node.className='wa-editor-button';
    const types=Object.entries(card?config?.card_buttons||CARD_BUTTONS:config?.buttons||MESSAGE_BUTTONS);
    node.innerHTML='<label class="field"><span>Type</span><select data-btn="type">'+choices(types,button.type)+'</select></label>'
      +'<label class="field" data-btn-field="text"><span>Texte</span><input data-btn="text" maxlength="'+limit('button')+'" autocomplete="off" value="'+esc(button.text)+'"></label>'
      +'<label class="field" data-btn-field="url"><span>Lien</span><input data-btn="url" type="url" maxlength="'+limit('url')+'" autocomplete="off" placeholder="https://triplan.ma/…" value="'+esc(button.url)+'"><small>Terminez par {{1}} pour un lien propre à chaque personne.</small></label>'
      +'<label class="field" data-btn-field="phone"><span>Numéro</span><input data-btn="phone" type="tel" autocomplete="off" placeholder="+212600000000" value="'+esc(button.phone)+'"></label>'
      +'<label class="field" data-btn-field="example"><span>Exemple de code</span><input data-btn="example" maxlength="'+limit('code')+'" autocomplete="off" placeholder="ETE27" value="'+esc(button.example)+'"></label>'
      +'<p class="wa-editor-help" data-btn-field="optout">Bouton « '+esc(config?.opt_out||'Arrêter les promotions')+' » : Meta arrête les messages marketing pour la personne qui le touche.</p>'
      +'<button type="button" class="icon-button" data-wa-editor-button-remove aria-label="Retirer ce bouton" title="Retirer ce bouton">'+icon('xmark')+'</button>';
    syncButton(node);return node;
  }
  function syncButton(node){
    const type=node.querySelector('[data-btn="type"]').value,shown={text:['QUICK_REPLY','URL','PHONE_NUMBER'],url:['URL'],phone:['PHONE_NUMBER'],example:['COPY_CODE'],optout:['OPT_OUT']};
    Object.entries(shown).forEach(([name,types])=>{const field=node.querySelector('[data-btn-field="'+name+'"]'),on=types.includes(type);field.hidden=!on;const input=field.querySelector('input');if(input){input.disabled=!on;input.required=on;}});
  }
  const buttonRows=host=>[...host.querySelectorAll('.wa-editor-button')].map(node=>({type:node.querySelector('[data-btn="type"]').value,
    ...Object.fromEntries(['text','url','phone','example'].map(name=>{const input=node.querySelector('[data-btn="'+name+'"]');return [name,input.disabled?'':input.value.trim()];}))}));
  const messageButtons=form=>buttonRows(form.querySelector('[data-wa-editor-buttons]')),cardButtons=form=>buttonRows(form.querySelector('[data-wa-editor-card-buttons]'));
  const isCarousel=form=>form.elements.category.value==='MARKETING'&&form.elements.format.value==='CAROUSEL';
  // The variables the text uses now: header {{1}}, the message's numbers, each link ending with {{1}}. A carousel's
  // message is its only text linked to CRM data.
  function slots(form){
    const e=form.elements,result=[],carousel=isCarousel(form);if(e.category.value==='AUTHENTICATION')return result;
    if(!carousel&&e.header_format.value==='TEXT'&&numbers(e.header_text.value).length)result.push({key:'header:1',slot:'header',number:1,index:0});
    [...new Set(numbers(e.body.value))].sort((a,b)=>a-b).forEach(number=>result.push({key:'body:'+number,slot:'body',number,index:0}));
    if(!carousel)messageButtons(form).forEach((button,index)=>{if(button.type==='URL'&&numbers(button.url).length)result.push({key:'button:'+index+':1',slot:'button',number:1,index});});
    return result;
  }
  // What each card gives Meta as examples: its text's variables, then each link ending with {{1}}.
  function cardSlots(form){
    const list=[...new Set(numbers(form.elements.card_body.value))].sort((a,b)=>a-b).map(number=>({key:'body:'+number,label:'{{'+number+'}}',link:false}));
    cardButtons(form).forEach((button,index)=>{if(button.type==='URL'&&numbers(button.url).length)list.push({key:'button:'+index,label:'du lien « '+(button.text||'Lien')+' »',link:true});});
    return list;
  }
  // One block per card, added or removed at the end so the files already chosen stay; its examples follow the cards' text.
  function renderCards(form){
    const host=form.querySelector('[data-wa-editor-cards]'),count=Number(form.elements.card_count.value)||limit('cards_min'),media=form.elements.card_media.value,list=cardSlots(form);
    const signature=list.map(slot=>slot.key+'|'+slot.label).join(','),nodes=[...host.querySelectorAll('.wa-editor-card')];
    while(editor.cards.length<count)editor.cards.push({});
    while(nodes.length>count)nodes.pop().remove();
    for(let index=nodes.length;index<count;index++){
      const node=document.createElement('div');node.className='wa-editor-card';node.dataset.card=String(index);
      node.innerHTML='<span class="wa-editor-card-name">Carte '+(index+1)+'</span><label class="field"><span>Exemple de média</span><input type="file" name="card_sample_'+index+'" required><small data-card-sample-help></small></label><div class="wa-editor-card-examples" data-card-examples></div>';
      host.append(node);nodes.push(node);
    }
    nodes.forEach((node,index)=>{
      node.querySelector('input[type="file"]').accept=ACCEPT[media]||'';node.querySelector('[data-card-sample-help]').textContent=SAMPLE_LABEL[media]||'';
      const examples=node.querySelector('[data-card-examples]');if(examples.dataset.signature===signature)return;examples.dataset.signature=signature;
      examples.innerHTML=list.map(slot=>'<label class="field"><span>Exemple '+esc(slot.label)+'</span><input data-card-example="'+esc(slot.key)+'" required maxlength="'+limit('example')+'" autocomplete="off" dir="auto"'
        +(slot.link?' type="url" placeholder="https://triplan.ma/…"':' placeholder="Ex. Merzouga"')+' value="'+esc(editor.cards[index]?.[slot.key]||'')+'"></label>').join('');
    });
  }
  // An example follows the CRM data chosen, unless the person wrote their own.
  function autoExample(form,slot,source,value){
    if(source==='literal')return value;const sample=fieldExample(source);if(slot.slot!=='button'||!sample)return sample;
    const url=messageButtons(form)[slot.index]?.url||'';return url.replace(VARIABLE,sample);
  }
  function variableRows(form){
    const host=form.querySelector('[data-wa-editor-variable-rows]'),list=slots(form),key=list.map(slot=>slot.key).join(',');
    form.querySelector('[data-wa-editor-variables]').hidden=!list.length;if(editor.signature===key)return;editor.signature=key;
    const options=[['','Choisir…'],...fields().map(field=>[field.key,field.label])];
    window.PrototypeControls.release(host);
    host.innerHTML=list.map(slot=>{const value=editor.vars[slot.key]||{source:'',value:'',example:''};
      return '<div class="wa-editor-variable" data-key="'+esc(slot.key)+'"><span class="wa-editor-variable-name">{{'+slot.number+'}} <small>'+esc(WHERE[slot.slot])+'</small></span>'
        +'<label class="field"><span>Donnée CRM</span><select data-var="source" aria-required="true">'+choices(options,value.source)+'</select></label>'
        +'<label class="field" data-var-field="value"'+(value.source==='literal'?'':' hidden')+'><span>Texte fixe</span><input data-var="value" maxlength="1024" autocomplete="off" value="'+esc(value.value)+'"'+(value.source==='literal'?' required':' disabled')+'></label>'
        +'<label class="field"><span>Exemple pour Meta</span><input data-var="example" required maxlength="'+limit('example')+'" autocomplete="off" dir="auto" placeholder="'+(slot.slot==='button'?'https://triplan.ma/…':'Ex. Salma')+'" value="'+esc(value.example)+'"></label></div>';}).join('');
    window.PrototypeControls.enhance(host);
  }
  function readVariable(node){
    const slot=slots(editor.form).find(item=>item.key===node.dataset.key);if(!slot)return;
    const get=name=>node.querySelector('[data-var="'+name+'"]'),previous=editor.vars[slot.key]||{source:'',value:'',example:''},source=get('source').value,value=get('value').value;
    const wasAuto=!previous.example||previous.example===autoExample(editor.form,slot,previous.source,previous.value);
    let example=get('example').value;
    if(wasAuto&&(source!==previous.source||value!==previous.value)){example=autoExample(editor.form,slot,source,value);get('example').value=example;}
    const literal=node.querySelector('[data-var-field="value"]');literal.hidden=source!=='literal';get('value').disabled=source!=='literal';get('value').required=source==='literal';
    editor.vars[slot.key]={source,value,example};
  }
  // WhatsApp's formatting, on escaped text: *gras*, _italique_, ~barré~, ```code```.
  function formatted(value){return esc(value).replace(/```([^`]+?)```/g,'<code>$1</code>').replace(/\*([^*\n]+)\*/g,'<strong>$1</strong>').replace(/(^|[^\p{L}\p{N}])_([^_\n]+)_(?=[^\p{L}\p{N}]|$)/gu,'$1<em>$2</em>').replace(/~([^~\n]+)~/g,'<s>$1</s>');}
  function filled(value,slot){return String(value||'').replace(VARIABLE,(match,number)=>text(editor.vars[slot==='header'?'header:1':slot+':'+number]?.example)||match);}
  // An image sample shown in the preview, kept while its file stays chosen.
  function objectUrl(key,file){
    const current=editor.urls[key];if(current&&current.file===file)return current.url;
    if(current){URL.revokeObjectURL(current.url);delete editor.urls[key];}
    if(!file||!/^image\/(jpeg|png)$/.test(file.type))return '';
    editor.urls[key]={file,url:URL.createObjectURL(file)};return editor.urls[key].url;
  }
  function renderPreview(){
    const form=editor.form,e=form.elements,host=form.querySelector('[data-wa-editor-preview]');let bubble='',buttons=[];
    if(isCarousel(form)){
      const media=e.card_media.value,cardText=e.card_body.value.trim(),labels=cardButtons(form).map(button=>button.text||CARD_BUTTONS[button.type]);
      const cards=Array.from({length:Number(e.card_count.value)||limit('cards_min')},(_,index)=>{
        const file=form.querySelector('[name="card_sample_'+index+'"]')?.files?.[0],url=objectUrl('card:'+index,file);
        return {media:url?'<img class="wa-bubble-image" src="'+esc(url)+'" alt="Exemple de la carte '+(index+1)+'">':mediaHtml(media,file?file.name:'Carte '+(index+1)),
          body:cardText?formatted(cardText.replace(VARIABLE,(match,number)=>text(editor.cards[index]?.['body:'+number])||match)):'',buttons:labels};
      });
      host.innerHTML='<div class="wa-bubble"><p class="wa-bubble-body" dir="auto">'+(e.body.value.trim()?formatted(filled(e.body.value,'body')):'<span class="wa-template-muted">Votre message…</span>')+'</p></div>'+carouselHtml(cards);
      return;
    }
    if(e.category.value==='AUTHENTICATION'){
      const expiry=Number(e.auth_expiry.value)||0;
      bubble='<p class="wa-bubble-body" dir="auto"><strong>482913</strong> est votre code de vérification.'+(e.auth_security.checked?' Pour votre sécurité, ne le communiquez pas.':'')+'</p>'+(expiry?'<small class="wa-bubble-footer">Ce code expire dans '+expiry+' minutes.</small>':'');
      buttons=[e.auth_button.value.trim()||'Copier le code'];
    }else{
      const format=e.header_format.value,file=e.sample.files?.[0],url=format==='IMAGE'?objectUrl('header',file):'';
      const header=format==='TEXT'?(e.header_text.value.trim()?'<strong class="wa-bubble-header" dir="auto">'+esc(filled(e.header_text.value,'header'))+'</strong>':'')
        :url?'<img class="wa-bubble-image" src="'+esc(url)+'" alt="Exemple d’en-tête">'
        :format?mediaHtml(format,file?file.name:(config?.headers?.[format]||HEADERS[format])):'';
      bubble=header+'<p class="wa-bubble-body" dir="auto">'+(e.body.value.trim()?formatted(filled(e.body.value,'body')):'<span class="wa-template-muted">Votre message…</span>')+'</p>'+(e.footer.value.trim()?'<small class="wa-bubble-footer" dir="auto">'+esc(e.footer.value.trim())+'</small>':'');
      // Meta shows quick replies first.
      const list=messageButtons(form),quick=list.filter(button=>['QUICK_REPLY','OPT_OUT'].includes(button.type));
      buttons=[...quick,...list.filter(button=>!quick.includes(button))].map(button=>button.type==='OPT_OUT'?config?.opt_out||'Arrêter les promotions':button.type==='COPY_CODE'?'Copier le code promo':button.text||BUTTONS[button.type]);
    }
    host.innerHTML='<div class="wa-bubble">'+bubble+'</div>'+(buttons.length?'<ul class="wa-bubble-buttons">'+buttons.map(label=>'<li><span dir="auto">'+esc(label)+'</span></li>').join('')+'</ul>':'');
  }
  function syncEditor(){
    const form=editor.form,e=form.elements,auth=e.category.value==='AUTHENTICATION',marketing=e.category.value==='MARKETING',carousel=isCarousel(form),format=e.header_format.value;
    form.querySelector('[data-wa-editor-content]').hidden=auth;form.querySelector('[data-wa-editor-auth]').hidden=!auth;
    form.querySelector('[data-wa-editor-when="format"]').hidden=!marketing;form.querySelector('[data-wa-editor-carousel]').hidden=auth||!carousel;
    form.querySelectorAll('[data-wa-editor-message]').forEach(node=>{node.hidden=carousel;});
    [['header-text',format==='TEXT'],['header-media',!!format&&format!=='TEXT']].forEach(([name,on])=>{form.querySelector('[data-wa-editor-when="'+name+'"]').hidden=!on;});
    e.header_text.required=format==='TEXT';e.sample.required=!!format&&format!=='TEXT';e.sample.accept=ACCEPT[format]||'';
    const again=editor.id?', à chaque modification.':'.';
    form.querySelector('[data-wa-editor-sample-help]').textContent=(SAMPLE_LABEL[format]||'')+'. Meta le demande pour valider le modèle'+again;
    form.querySelector('[data-wa-editor-cards-help]').textContent='Meta demande un exemple de média et des exemples pour chaque carte'+again;
    form.querySelectorAll('.wa-editor-button').forEach(syncButton);
    form.querySelectorAll('[data-wa-editor-buttons] [data-btn="type"] option').forEach(option=>{option.disabled=!marketing&&['COPY_CODE','OPT_OUT'].includes(option.value);});
    form.querySelector('[data-wa-editor-button-add]').disabled=form.querySelectorAll('[data-wa-editor-buttons] .wa-editor-button').length>=limit('buttons');
    form.querySelector('[data-wa-editor-card-button-add]').disabled=form.querySelectorAll('[data-wa-editor-card-buttons] .wa-editor-button').length>=limit('card_buttons');
    if(carousel)renderCards(form);
    variableRows(form);
    // A field takes part only where it shows; the fixed ones of a change stay as they are.
    form.querySelectorAll('.wa-editor-fields :is(input,select,textarea)').forEach(field=>{field.disabled=field.hasAttribute('data-fixed')||!!field.closest('[hidden]');});
    form.querySelectorAll('[data-count]').forEach(node=>{const field=e[node.dataset.count];node.textContent=field.value.length+' / '+field.maxLength;});
    renderPreview();
  }
  function editorForm(draft,fixed,note){
    const languages=Object.entries(config?.languages||{fr:'Français',ar:'Arabe',en:'Anglais'}),categories=Object.entries(config?.categories||CATEGORIES),headers=[['','Aucun'],...Object.entries(config?.headers||{TEXT:'Texte',IMAGE:'Image',VIDEO:'Vidéo',DOCUMENT:'Document'})];
    const formats=Object.entries(config?.formats||{MESSAGE:'Message',CAROUSEL:'Carrousel'}),media=Object.entries(config?.card_media||{IMAGE:'Image',VIDEO:'Vidéo'});
    const counts=Array.from({length:limit('cards')-limit('cards_min')+1},(_,index)=>{const count=index+limit('cards_min');return [count,count+' cartes'];});
    // A change keeps the format, and a carousel's media and number of cards, as Meta does.
    const lock=fixed?' data-fixed disabled':'',carousel=draft.carousel||{};
    if(fixed&&!languages.some(([key])=>key===draft.language))languages.push([draft.language,language(draft.language)]);
    // The submit handler checks first, then asks the browser: noValidate lets it run.
    const form=document.createElement('form');form.className='wa-template-editor';form.noValidate=true;
    form.innerHTML='<div class="wa-editor-grid"><div class="wa-editor-fields">'
      +(note?'<p class="wa-editor-note">'+icon('circle-info')+'<span>'+esc(note)+'</span></p>':'')
      +'<div class="wa-editor-row"><label class="field"><span>Nom dans Meta</span><input name="name" required maxlength="'+limit('name')+'" pattern="[a-z0-9_]*[a-z][a-z0-9_]*" autocomplete="off" spellcheck="false" placeholder="promo_ete_2027" aria-describedby="wa-editor-name-help"'+(fixed?' readonly':'')+'><small id="wa-editor-name-help">'+(fixed?'Le nom, la langue et la catégorie ne changent pas.':'Minuscules, chiffres et tirets bas.')+'</small></label>'
      +'<label class="field"><span>Libellé <small>facultatif</small></span><input name="label" maxlength="100" autocomplete="off" placeholder="Ex. Promo été"></label></div>'
      +'<div class="wa-editor-row"><label class="field"><span>Langue</span><select name="language"'+lock+'>'+choices(languages,draft.language||'fr')+'</select></label>'
      +'<label class="field"><span>Catégorie</span><select name="category"'+lock+'>'+choices(categories,draft.category||'MARKETING')+'</select></label></div>'
      +'<fieldset class="wa-editor-section" data-wa-editor-content><legend>Contenu</legend>'
      +'<label class="field" data-wa-editor-when="format"><span>Format</span><select name="format"'+lock+'>'+choices(formats,draft.format||'MESSAGE')+'</select><small>Carrousel : 2 à 10 cartes avec image ou vidéo, en marketing uniquement.</small></label>'
      +'<div class="wa-editor-group" data-wa-editor-message><label class="field"><span>En-tête</span><select name="header_format">'+choices(headers,draft.header?.format||'')+'</select></label>'
      +'<label class="field" data-wa-editor-when="header-text"><span>Texte d’en-tête <small data-count="header_text"></small></span><input name="header_text" maxlength="'+limit('header')+'" autocomplete="off" dir="auto"><small>Une ligne, une variable au plus : {{1}}.</small></label>'
      +'<label class="field" data-wa-editor-when="header-media"><span>Exemple d’en-tête</span><input type="file" name="sample"><small data-wa-editor-sample-help></small></label></div>'
      +'<div class="field"><label for="wa-editor-body">Message <small data-count="body"></small></label><textarea id="wa-editor-body" name="body" required maxlength="'+limit('body')+'" rows="6" dir="auto" aria-describedby="wa-editor-body-help"></textarea>'
      +'<div class="wa-editor-insert"><select data-wa-editor-insert aria-label="Insérer une variable du CRM">'+choices([['','Insérer une variable…'],...fields().map(field=>[field.key,field.label])],'')+'</select>'
      +'<small id="wa-editor-body-help">Variables {{1}}, {{2}}… dans l’ordre, jamais au début ni à la fin. *gras*, _italique_, ~barré~.</small></div></div>'
      +'<div class="wa-editor-group" data-wa-editor-message><label class="field"><span>Pied de page <small>facultatif</small></span><input name="footer" maxlength="'+limit('footer')+'" autocomplete="off" dir="auto"></label>'
      +'<div class="wa-editor-buttons"><span class="wa-editor-subhead">Boutons <small>facultatifs, '+limit('buttons')+' au plus</small></span><div data-wa-editor-buttons></div>'
      +'<button type="button" class="button" data-wa-editor-button-add>'+icon('plus')+'<span>Ajouter un bouton</span></button></div></div></fieldset>'
      +'<fieldset class="wa-editor-section" data-wa-editor-carousel hidden><legend>Cartes</legend>'
      +'<p class="wa-editor-help">Toutes les cartes ont la même structure. À l’envoi, les campagnes rempliront chaque carte depuis le catalogue : photo, texte et lien.</p>'
      +'<div class="wa-editor-row"><label class="field"><span>Média des cartes</span><select name="card_media"'+lock+'>'+choices(media,carousel.media||'IMAGE')+'</select></label>'
      +'<label class="field"><span>Nombre de cartes</span><select name="card_count"'+lock+'>'+choices(counts,carousel.count||limit('cards_min'))+'</select></label></div>'
      +'<label class="field"><span>Texte des cartes <small>facultatif</small> <small data-count="card_body"></small></span><input name="card_body" maxlength="'+limit('card_body')+'" autocomplete="off" dir="auto" placeholder="Départ {{1}}, dès {{2}} MAD."><small>Variables {{1}}, {{2}}… dans l’ordre, jamais au début ni à la fin.</small></label>'
      +'<div class="wa-editor-buttons"><span class="wa-editor-subhead">Boutons des cartes <small>1 ou '+limit('card_buttons')+'</small></span><div data-wa-editor-card-buttons></div>'
      +'<button type="button" class="button" data-wa-editor-card-button-add>'+icon('plus')+'<span>Ajouter un bouton</span></button></div>'
      +'<p class="wa-editor-help" data-wa-editor-cards-help></p><div class="wa-editor-cards" data-wa-editor-cards></div></fieldset>'
      +'<fieldset class="wa-editor-section" data-wa-editor-variables hidden><legend>Variables</legend><p class="wa-editor-help">À l’envoi, chaque variable reçoit la donnée du CRM choisie. Meta demande un exemple pour chacune.</p><div data-wa-editor-variable-rows></div></fieldset>'
      +'<fieldset class="wa-editor-section" data-wa-editor-auth hidden><legend>Code de vérification</legend><p class="wa-editor-help">Meta rédige ce message dans la langue du modèle ; le CRM y place le code.</p>'
      +'<label class="wa-editor-check"><input type="checkbox" name="auth_security"><span>Ajouter « Ne communiquez pas ce code »</span></label>'
      +'<div class="wa-editor-row"><label class="field"><span>Expiration <small>minutes, facultatif</small></span><input name="auth_expiry" type="number" min="1" max="90" step="1" inputmode="numeric"></label>'
      +'<label class="field"><span>Texte du bouton</span><input name="auth_button" maxlength="'+limit('button')+'" autocomplete="off" placeholder="Copier le code"></label></div></fieldset>'
      +'<p class="wa-template-form-error" role="alert" data-wa-editor-error></p></div>'
      +'<aside class="wa-editor-preview" aria-label="Aperçu sur WhatsApp"><span class="wa-editor-subhead">Aperçu <small>avec les exemples</small></span><div class="wa-template-preview" data-wa-editor-preview></div></aside></div>'
      +'<div class="dialog-actions"><button type="button" class="button" data-wa-editor-cancel>Annuler</button><button type="submit" class="button primary">'
      +(simulated?'Enregistrer (simulé)':fixed?'Envoyer la modification':'Envoyer à Meta pour validation')+'</button></div>';
    const e=form.elements;
    e.name.value=draft.name||'';e.label.value=draft.label||'';e.header_text.value=draft.header?.format==='TEXT'?draft.header.text||'':'';e.body.value=draft.body||'';e.footer.value=draft.footer||'';
    e.auth_security.checked=!!draft.auth?.security;e.auth_expiry.value=draft.auth?.expiry||'';e.auth_button.value=draft.auth?.button||'';
    (draft.buttons||[]).forEach(button=>form.querySelector('[data-wa-editor-buttons]').append(buttonRow(button)));
    e.card_body.value=carousel.body||'';
    // A new carousel starts with one link per card, its most common button.
    (carousel.buttons?.length?carousel.buttons:[{type:'URL'}]).forEach(button=>form.querySelector('[data-wa-editor-card-buttons]').append(buttonRow(button,true)));
    return form;
  }
  function collect(form){
    const e=form.elements,carousel=isCarousel(form);
    return {name:e.name.value.trim(),language:e.language.value,category:e.category.value,label:e.label.value.trim(),format:carousel?'CAROUSEL':'MESSAGE',
      header:carousel?{format:'',text:''}:{format:e.header_format.value,text:e.header_text.value.trim()},body:e.body.value,footer:carousel?'':e.footer.value.trim(),buttons:carousel?[]:messageButtons(form),
      variables:slots(form).map(slot=>({slot:slot.slot,number:slot.number,index:slot.index,...(editor.vars[slot.key]||{source:'',value:'',example:''})})),
      auth:{security:e.auth_security.checked,expiry:Number(e.auth_expiry.value)||0,button:e.auth_button.value.trim()},carousel:carousel?collectCards(form):null};
  }
  // The cards' structure, then each card's examples: its text's in the order of the numbers, one per button (link or '').
  function collectCards(form){
    const e=form.elements,count=Number(e.card_count.value)||limit('cards_min'),buttons=cardButtons(form),highest=Math.max(0,...numbers(e.card_body.value));
    return {media:e.card_media.value,count,body:e.card_body.value.trim(),buttons:buttons.map(({type,text,url,phone})=>({type,text,url,phone})),
      cards:Array.from({length:count},(_,index)=>({examples:{body:Array.from({length:highest},(_,number)=>text(editor.cards[index]?.['body:'+(number+1)]).trim()),
        buttons:buttons.map((button,position)=>button.type==='URL'&&numbers(button.url).length?text(editor.cards[index]?.['button:'+position]).trim():'')}}))};
  }
  // A removed button moves the variables of the links after it.
  function shiftButtons(removed){
    const vars={};Object.entries(editor.vars).forEach(([key,value])=>{const match=/^button:(\d+):1$/.exec(key);if(!match)vars[key]=value;else if(Number(match[1])!==removed)vars['button:'+(Number(match[1])>removed?Number(match[1])-1:match[1])+':1']=value;});
    editor.vars=vars;editor.signature='';
  }
  // The same for a card button: every card's link examples move with it.
  function shiftCardButtons(removed){
    editor.cards=editor.cards.map(card=>Object.fromEntries(Object.entries(card).flatMap(([key,value])=>{const match=/^button:(\d+)$/.exec(key);if(!match)return [[key,value]];
      const position=Number(match[1]);return position===removed?[]:[['button:'+(position>removed?position-1:position),value]];})));
  }
  function insertVariable(form,source){
    const area=form.elements.body,number=Math.max(0,...numbers(area.value))+1,token='{{'+number+'}}',start=area.selectionStart??area.value.length,end=area.selectionEnd??start;
    const before=area.value.slice(0,start),after=area.value.slice(end),pad=before&&!/\s$/.test(before)?' ':'';
    if((before+pad+token+after).length>area.maxLength){api.notice('Le message atteint '+area.maxLength+' caractères.');return;}
    area.value=before+pad+token+after;editor.vars['body:'+number]={source,value:'',example:fieldExample(source)};
    const caret=(before+pad+token).length;area.focus();area.setSelectionRange(caret,caret);editor.dirty=true;syncEditor();
  }
  async function openEditor(id=''){
    if(saving||editor||!canManage||!config)return;
    let draft={language:'fr',category:'MARKETING',header:{format:'',text:''},buttons:[],variables:[],auth:{}},note='';
    if(id){
      saving=true;
      try{const data=await call({operation:'draft',id});if(disposed)return;if(data.editable!==true){api.notice(text(data.edit_note)||'Ce modèle ne se modifie pas maintenant.');return;}draft=data.draft||draft;note=text(data.edit_note);}
      catch(error){if(!disposed)api.notice(error.message);return;}
      finally{saving=false;}
    }
    const form=editorForm(draft,!!id,note);
    editor={form,id,dirty:false,signature:'',urls:{},vars:Object.fromEntries((draft.variables||[]).map(variable=>[variable.slot==='header'?'header:1':variable.slot==='button'?'button:'+variable.index+':1':'body:'+variable.number,
      {source:text(variable.source),value:text(variable.value),example:text(variable.example)}])),
      // Each card's examples, by key: body:<n>, button:<position>.
      cards:(Array.isArray(draft.carousel?.cards)?draft.carousel.cards:[]).map(card=>Object.fromEntries([...(card?.examples?.body||[]).map((value,index)=>['body:'+(index+1),text(value)]),
        ...(card?.examples?.buttons||[]).map((value,index)=>['button:'+index,text(value)]).filter(([,value])=>value)]))};
    api.modal(id?'Modifier le modèle':'Nouveau modèle WhatsApp',form);
    const dialog=form.closest('dialog');dialog?.classList.add('wa-template-editor-dialog');syncEditor();
    // Closing with changes asks first, from « Annuler », Escape or the dialog's own close button.
    const leave=async()=>{if(!editor?.dirty||await window.CrmConfirm.open({title:'Abandonner les modifications ?',message:id?'Le modèle reste tel que Meta le détient.':'Le modèle n’est pas créé.',confirmLabel:'Abandonner',danger:true}))dialog?.close();};
    const guard=event=>{if(editor?.form===form&&(editor.dirty||saving)){event.preventDefault();event.stopPropagation();if(!saving)void leave();}};
    const closer=event=>{if(event.target.closest('[data-action="close-modal"]'))guard(event);};
    dialog?.addEventListener('cancel',guard);dialog?.addEventListener('click',closer,true);
    const closed=()=>{if(dialog.open)return;dialog.classList.remove('wa-template-editor-dialog');dialog.removeEventListener('cancel',guard);dialog.removeEventListener('close',closed);dialog.removeEventListener('click',closer,true);
      if(editor?.form===form){Object.values(editor.urls).forEach(item=>URL.revokeObjectURL(item.url));editor=null;}};
    dialog?.addEventListener('close',closed);
    form.addEventListener('input',event=>{
      if(!editor)return;editor.dirty=true;const variable=event.target.closest('.wa-editor-variable');if(variable)readVariable(variable);
      const example=event.target.closest('[data-card-example]');if(example){const index=Number(example.closest('.wa-editor-card').dataset.card);editor.cards[index]={...editor.cards[index],[example.dataset.cardExample]:example.value};}
      syncEditor();
    });
    form.addEventListener('change',event=>{
      if(!editor)return;editor.dirty=true;
      // The menu goes back to its prompt; the styled control follows the change event.
      if(event.target.matches('[data-wa-editor-insert]')){const source=event.target.value;if(source){event.target.value='';event.target.dispatchEvent(new Event('change',{bubbles:true}));insertVariable(form,source);}return;}
      const variable=event.target.closest('.wa-editor-variable');if(variable)readVariable(variable);syncEditor();
    });
    form.addEventListener('click',event=>{
      if(event.target.closest('[data-wa-editor-cancel]')){void leave();return;}
      const add=event.target.closest('[data-wa-editor-button-add],[data-wa-editor-card-button-add]');
      if(add){const card=add.hasAttribute('data-wa-editor-card-button-add'),row=buttonRow(undefined,card);form.querySelector(card?'[data-wa-editor-card-buttons]':'[data-wa-editor-buttons]').append(row);window.PrototypeControls.enhance(row);editor.dirty=true;syncEditor();row.querySelector('select').focus();return;}
      const remove=event.target.closest('[data-wa-editor-button-remove]');
      if(remove){
        const node=remove.closest('.wa-editor-button'),host=node.parentElement,card=host.hasAttribute('data-wa-editor-card-buttons'),position=[...host.children].indexOf(node);
        if(card)shiftCardButtons(position);else shiftButtons(position);window.PrototypeControls.release(node);node.remove();editor.dirty=true;syncEditor();form.querySelector(card?'[data-wa-editor-card-button-add]':'[data-wa-editor-button-add]').focus();
      }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(saving)return;const error=form.querySelector('[data-wa-editor-error]');error.textContent='';
      // The shared styled list hides the native one, so the browser could not point at it: the form says which variable waits.
      const missing=slots(form).find(slot=>!editor.vars[slot.key]?.source);
      if(missing){error.textContent='Choisissez la donnée CRM de la variable {{'+missing.number+'}} '+WHERE[missing.slot]+'.';form.querySelector('.wa-editor-variable[data-key="'+missing.key+'"]')?.scrollIntoView?.({block:'nearest'});return;}
      if(isCarousel(form)&&!cardButtons(form).length){error.textContent='Ajoutez un bouton aux cartes : Meta en demande 1 ou 2.';return;}
      if(!form.reportValidity())return;
      // The samples travel in one request: the server's limit applies to all of them together.
      const files=Object.fromEntries([...form.querySelectorAll('input[type="file"]')].filter(input=>!input.disabled&&input.files?.[0]).map(input=>[input.name,input.files[0]]));
      const total=Object.values(files).reduce((sum,file)=>sum+file.size,0),max=Number(config?.upload_max)||0,megabytes=bytes=>String(Math.ceil(bytes/104857.6)/10).replace('.',',');
      if(max&&total>max){error.textContent='Les exemples pèsent '+megabytes(total)+' Mo : le serveur en reçoit '+megabytes(max)+' Mo par envoi. Choisissez des fichiers plus légers.';return;}
      const draft=collect(form);
      form.querySelectorAll('button,input,select,textarea').forEach(field=>{field.dataset.wasDisabled=String(field.disabled);field.disabled=true;});saving=true;
      try{
        const data=await call({operation:id?'edit':'create',id,template:JSON.stringify(draft)},undefined,files);if(disposed)return;editor.dirty=false;dialog?.close();await apply(page(data));api.notice(text(data.message)||'Modèle enregistré.');
        // The table drew new rows: focus goes back to the changed template, else to « Nouveau modèle ».
        (id&&root.querySelector('[data-wa-template-preview="'+id+'"]:not([hidden])')||q('[data-wa-template-new]'))?.focus();
      }
      catch(failure){if(!disposed){error.textContent=failure.message;error.scrollIntoView?.({block:'nearest'});}}
      finally{saving=false;form.querySelectorAll('button,input,select,textarea').forEach(field=>{field.disabled=field.dataset.wasDisabled==='true';delete field.dataset.wasDisabled;});}
    });
    (id?form.elements.label:form.elements.name).focus();
  }
  /* ---------- Costs (#969) ---------- */
  const CURRENCIES={USD:'$ US',EUR:'€',MAD:'MAD'};
  const number=value=>(Number(value)||0).toLocaleString('fr-FR');
  // Under one unit, three decimals: a message costs a few cents.
  const money=(value,currency)=>{if(value===null||value===undefined)return '—';const amount=Number(value)||0,digits=amount>0&&amount<1?3:2;return amount.toLocaleString('fr-FR',{minimumFractionDigits:digits,maximumFractionDigits:digits})+' '+(CURRENCIES[currency]||currency||'');};
  const priced=(amount,unpriced,currency)=>money(amount,currency)+(unpriced?' + '+number(unpriced)+' sans tarif':'');
  // Service messages are free up to the month's quota (1,000 by number); none known before the first rates.
  const service=item=>item?.quota===null||item?.quota===undefined?number(item?.used):number(item.used)+' / '+number(item.quota);
  // Templates Meta stopped (paused, disabled, flagged) and approved ones of low quality.
  const STOPPED=['PAUSED','DISABLED','FLAGGED'];
  // The line above the table: drawn again only when it changes, so a focused button keeps its focus.
  function health(){
    const host=q('.wa-templates-health');
    if(!loaded||!costs&&!numberHealth){host.hidden=true;host.replaceChildren();delete host.dataset.signature;return;}
    const facts=[],phones=Array.isArray(numberHealth?.numbers)&&numberHealth.numbers.length?numberHealth.numbers:numberHealth?.phone?.configured?[numberHealth.phone]:[];
    // #1242: the quality and limit of every number of the account on screen.
    phones.forEach(phone=>{
      const [label,tone]=phone.flagged?['Signalé par Meta','low']:QUALITY[phone.quality]||[phone.problem?'Illisible':'—','none'],named=phones.length>1&&phone.role_label?' · '+text(phone.role_label):'';
      facts.push(['Numéro'+(phone.number?' '+text(phone.number):'')+named,'<span class="wa-template-quality is-'+tone+'"'+(phone.problem?' title="'+esc(phone.message)+'"':'')+'>'+esc(label)+'</span>','']);
      if(phone.limit_label)facts.push(['Limite'+(phones.length>1&&phone.number?' '+text(phone.number):''),esc(phone.limit_label),'']);
    });
    const stopped=rows.filter(row=>STOPPED.includes(row.status)).length,low=rows.filter(row=>row.status==='APPROVED'&&row.quality==='RED').length;
    if(costs){
      const used=costs.service||{},over=used.quota!==null&&used.quota!==undefined&&used.used>used.quota;
      facts.push(['Coût estimé · '+text(costs.label),esc(priced(costs.total,costs.unpriced,costs.currency)),''],['Service gratuit',esc(service(used)),over?' class="is-over"':'']);
      if(costs.entries)facts.push(['Venus d’une publicité',esc(number(costs.entries)+' gratuits'),'']);
    }
    if(low)facts.push(['Qualité faible',esc(low>1?low+' modèles':'1 modèle'),' class="is-over"']);
    const alerts=Array.isArray(numberHealth?.alerts)?numberHealth.alerts:[];
    const html='<dl class="wa-templates-health-facts">'+facts.map(([label,value,tone])=>'<div'+tone+'><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'
      +(costs&&!costs.verified?'<span class="wa-templates-health-note">'+icon('circle-info')+'<span>Tarifs à vérifier</span></span>':'')
      +(stopped?'<button type="button" class="button soft wa-templates-stopped" data-wa-templates-stopped>'+icon('circle-pause')+'<span>'+(stopped>1?stopped+' modèles arrêtés':'1 modèle arrêté')+'</span></button>':'')
      +(costs?'<button type="button" class="button soft wa-templates-costs" data-wa-templates-costs aria-haspopup="dialog">'+icon('coins')+'<span>Coûts</span></button>':'')
      +(alerts.length?'<ul class="wa-templates-alerts" aria-label="Alertes WhatsApp des 7 derniers jours">'+alerts.map(alert=>'<li>'+icon('triangle-exclamation')+'<span>'+esc(alert.text)+' <small>'+esc(alert.at)+'</small></span></li>').join('')+'</ul>':'');
    host.hidden=false;if(host.dataset.signature!==html){host.innerHTML=html;host.dataset.signature=html;}
  }
  // A table of figures: the first cell names the row; cells are HTML already.
  const grid=(label,heads,rows)=>'<div class="wa-costs-scroll" tabindex="0" role="region" aria-label="'+esc(label)+'"><table><thead><tr>'+heads.map((head,index)=>'<th scope="col"'+(index?' class="is-number"':'')+'>'+esc(head)+'</th>').join('')+'</tr></thead><tbody>'
    +rows.map(cells=>'<tr>'+cells.map((cell,index)=>index?'<td class="is-number">'+cell+'</td>':'<th scope="row">'+cell+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const section=(title,body)=>'<section class="wa-costs-section"><h3>'+esc(title)+'</h3>'+body+'</section>';
  const note=(value,tone='')=>value?'<p class="wa-costs-note'+(tone?' is-'+tone:'')+'">'+esc(value)+'</p>':'';
  // The rates that apply to a month: the last period starting at or before it.
  const periodOf=(pricing,month)=>(pricing.periods||[]).filter(period=>period.from<=month).pop()||null;
  function costsHtml(data){
    const report=data.report||{},currency=report.currency,pricing=data.pricing||{},meta=data.meta||{},ads=data.ads||{total:0,rows:[]};
    const cost=(amount,unpriced)=>esc(money(amount,currency))+(unpriced?' <small>+ '+number(unpriced)+' sans tarif</small>':'');
    const facts=[['Coût estimé',priced(report.total,report.unpriced,currency)],['Messages remis',number(report.delivered)+' · '+number(report.billed)+' facturés'],['Service gratuit',service(report.service)]];
    if(report.pending?.messages)facts.push(['En cours de remise',number(report.pending.messages)+' · '+money(report.pending.max,currency)+' au plus']);
    if(report.failed)facts.push(['Échecs, non facturés',number(report.failed)]);
    facts.push(['Selon Meta',meta.ok?money(meta.total,meta.currency):'—']);
    const numbers=Array.isArray(data.numbers)?data.numbers:[];
    const top='<div class="wa-costs-top"><label class="field wa-costs-month"><span>Mois</span><select data-wa-costs-month>'+choices((data.months||[]).map(item=>[item.value,item.label]),data.month)+'</select></label>'
      +(numbers.length>1?'<label class="field wa-costs-number"><span>Numéro</span><select data-wa-costs-number>'+choices([['','Tous les numéros'],...numbers.map(item=>[item.id,text(item.label)||item.id])],data.number||'')+'</select></label>':'')
      +'<dl class="workspace-facts wa-costs-facts">'+facts.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl></div>'
      +note(pricing.verified?'':'Tarifs indicatifs de Meta : vérifiez-les dans WhatsApp Manager.','warning')
      +note(report.unpriced?number(report.unpriced)+' message'+(report.unpriced>1?'s':'')+' sans tarif : saisissez celui de leur pays.':'','warning')
      +note('Estimation du CRM : messages remis × tarif de leur catégorie et du pays. Meta fait foi.');
    const categories=section('Par catégorie',grid('Coûts par catégorie',['Catégorie','Remis','Gratuits','Facturés','Coût'],(report.categories||[]).map(row=>[esc(row.label),number(row.delivered),number(row.free),number(row.billed),cost(row.cost,row.unpriced)])));
    const campaigns=(report.campaigns||[]).length?section('Par campagne',grid('Coûts par campagne',['Campagne','Remis','Facturés','Coût'],report.campaigns.map(row=>[esc(row.label),number(row.delivered),number(row.billed),cost(row.cost,row.unpriced)]))):'';
    const metaPart=section('Selon Meta',meta.ok?((meta.categories||[]).length?grid('Coûts selon Meta',['Catégorie','Messages','Facturés','Coût'],meta.categories.map(row=>[esc(row.label),number(row.volume),number(row.billed),esc(money(row.cost,meta.currency))])):note('Aucun message ce mois-ci.'))
      +note(meta.read_at?'Lu chez Meta le '+meta.read_at+'.':''):note(text(meta.message)||'Coûts de Meta indisponibles.','warning'));
    const history=section('Six derniers mois',grid('Coûts des six derniers mois',['Mois','Remis','Facturés','Coût'],(data.history||[]).map(row=>[esc(row.label),number(row.delivered),number(row.billed),cost(row.total,row.unpriced)])));
    const adRows=(ads.rows||[]).map(row=>[esc(row.at),esc(row.until),esc(row.source),esc(row.headline||'—'),...(ads.numbers?[row.conversation?'<a href="'+esc(row.conversation)+'">'+esc(row.phone)+'</a>':esc(row.phone)]:[])]);
    const adsPart=section('Venus d’une publicité',note('Un message envoyé depuis une publicité « Cliquer pour WhatsApp » ouvre jusqu’à 7 jours de messages gratuits.')
      +(ads.total?grid('Conversations venues d’une publicité',['Reçu le','Gratuit jusqu’au','Source','Annonce',...(ads.numbers?['Numéro']:[])],adRows)+note(ads.total>adRows.length?adRows.length+' sur '+number(ads.total)+' affichées.':''):note('Aucune ce mois-ci.')));
    return top+categories+campaigns+metaPart+history+adsPart+section('Tarifs',ratesOpen?ratesForm(pricing):ratesHtml(pricing,data.month));
  }
  function ratesHtml(pricing,month){
    const period=periodOf(pricing,month),categories=Object.entries(pricing.categories||{}),markets=Object.entries(pricing.markets||{});
    const who=pricing.verified?'Vérifiés'+(pricing.verified_at?' le '+pricing.verified_at:'')+(pricing.verified_by?' par '+pricing.verified_by:'')+'.':'';
    const body=period?note('Depuis '+period.label+' · service gratuit : '+(period.free_service===null?'sans plafond':number(period.free_service)+' messages par mois')+'. '+who)
      +grid('Tarif par message',['Pays',...categories.map(([,label])=>label)],markets.map(([market,label])=>[esc(label),...categories.map(([key])=>esc(money(period.rates?.[market]?.[key]??null,pricing.currency)))])):note('Aucun tarif pour ce mois.');
    return body+(pricing.can_edit?'<div class="wa-costs-actions"><button type="button" class="button" data-wa-costs-rates-edit>'+icon('pen')+'<span>Modifier les tarifs</span></button></div>':'');
  }
  // The latest period as a starting point; the month chosen replaces its own period or starts a new one.
  function ratesForm(pricing){
    const latest=(pricing.periods||[]).slice(-1)[0]||{rates:{},free_service:1000},categories=Object.entries(pricing.categories||{}),markets=Object.entries(pricing.markets||{});
    const start=(pricing.starts||[]).find(item=>item.value===costs?.month)?.value||pricing.starts?.[0]?.value;
    const cell=(market,key,label)=>'<input name="rate_'+esc(market)+'_'+esc(key)+'" inputmode="decimal" autocomplete="off" maxlength="8" aria-label="'+esc(label+', '+(pricing.markets?.[market]||market))+'" placeholder="—" value="'+esc(latest.rates?.[market]?.[key]==null?'':String(latest.rates[market][key]).replace('.',','))+'">';
    return '<form class="wa-costs-rates-form" novalidate><div class="wa-costs-rates-row"><label class="field"><span>À partir de</span><select name="from">'+choices((pricing.starts||[]).map(item=>[item.value,item.label]),start)+'</select></label>'
      +'<label class="field"><span>Devise</span><select name="currency">'+choices(Object.entries(pricing.currencies||CURRENCIES),pricing.currency)+'</select></label>'
      +'<label class="field"><span>Service gratuit par mois</span><input name="free_service" type="number" min="0" step="1" inputmode="numeric" placeholder="Sans plafond" value="'+esc(latest.free_service??'')+'"></label></div>'
      +note('Tarif par message remis, tel que WhatsApp Manager l’affiche. Vide : tarif inconnu.')
      +grid('Tarifs à enregistrer',['Pays',...categories.map(([,label])=>label)],markets.map(([market,label])=>[esc(label),...categories.map(([key,name])=>cell(market,key,name))]))
      +'<p class="wa-template-form-error" role="alert" data-wa-costs-error></p><div class="wa-costs-actions"><button type="button" class="button" data-wa-costs-rates-cancel>Annuler</button><button type="submit" class="button primary">Enregistrer les tarifs</button></div></form>';
  }
  // The page's line follows what the dialog read for the current month.
  function followCosts(data){
    if(!costs||data.month!==costs.month||!data.report||data.number)return;
    const report=data.report;costs={...costs,currency:report.currency,total:report.total,unpriced:report.unpriced,service:report.service,verified:report.verified,entries:report.entries};health();
  }
  function paintCosts(data,focus){
    const host=document.querySelector('#modal-body [data-wa-costs]');if(!host)return;
    window.PrototypeControls.release(host);host.innerHTML=costsHtml(data);window.PrototypeControls.enhance(host);host.removeAttribute('aria-busy');
    if(focus)host.querySelector(focus)?.focus();
  }
  async function openCosts(){
    if(costsBusy||!active)return;costsBusy=true;const button=q('[data-wa-templates-costs]');button?.setAttribute('aria-busy','true');const ticket=++costsTicket;
    try{
      const data=await call({operation:'costs',month:costs?.month||'',number:''});if(disposed||!active||ticket!==costsTicket)return;
      costsView=data;ratesOpen=false;followCosts(data);
      const body=document.createElement('div');body.className='wa-costs';body.dataset.waCosts='';body.innerHTML=costsHtml(data);
      api.modal('Coûts WhatsApp',body);const dialog=body.closest('dialog');dialog?.classList.add('wa-costs-dialog');
      dialog?.addEventListener('close',()=>{dialog.classList.remove('wa-costs-dialog');costsView=null;ratesOpen=false;costsTicket++;},{once:true});
    }catch(error){if(!disposed)api.notice(error.message);}
    finally{costsBusy=false;q('[data-wa-templates-costs]')?.removeAttribute('aria-busy');}
  }
  // A month or a number chosen in the dialog: both travel together.
  async function costsMonth(month,number=costsView?.number||'',focus='[data-wa-costs-month]'){
    const host=document.querySelector('#modal-body [data-wa-costs]');if(!host||!costsView)return;
    const ticket=++costsTicket;host.setAttribute('aria-busy','true');
    try{const data=await call({operation:'costs',month,number});if(disposed||ticket!==costsTicket)return;costsView=data;followCosts(data);paintCosts(data,focus);}
    catch(error){if(!disposed&&ticket===costsTicket){host.removeAttribute('aria-busy');api.notice(error.message);}}
  }
  async function saveRates(form){
    if(costsBusy||!costsView)return;const error=form.querySelector('[data-wa-costs-error]'),e=form.elements;error.textContent='';
    const rates=Object.fromEntries(Object.keys(costsView.pricing?.markets||{}).map(market=>[market,Object.fromEntries(Object.keys(costsView.pricing?.categories||{}).map(key=>[key,e['rate_'+market+'_'+key]?.value.trim()||'']))]));
    const input={from:e.from.value,currency:e.currency.value,free_service:e.free_service.value.trim(),rates};
    costsBusy=true;const ticket=++costsTicket;form.querySelectorAll('button,input,select').forEach(field=>{field.disabled=true;});
    try{
      const data=await call({operation:'pricing',month:costsView.month,pricing:JSON.stringify(input)});if(disposed||ticket!==costsTicket)return;
      costsView=data;ratesOpen=false;followCosts(data);paintCosts(data,'[data-wa-costs-rates-edit]');api.notice(text(data.message)||'Tarifs enregistrés.');
    }catch(failure){if(!disposed&&form.isConnected){form.querySelectorAll('button,input,select').forEach(field=>{field.disabled=false;});error.textContent=failure.message;}}
    finally{costsBusy=false;}
  }
  // The dialog lives outside the page.
  document.addEventListener('change',event=>{
    const select=event.target.closest?.('#modal-body [data-wa-costs] :is([data-wa-costs-month],[data-wa-costs-number])');if(!select||!active)return;
    if(select.hasAttribute('data-wa-costs-month'))void costsMonth(select.value);else void costsMonth(costsView?.month||'',select.value,'[data-wa-costs-number]');
  },{signal:events.signal});
  root.addEventListener('change',event=>{
    const select=event.target.closest('[data-wa-templates-account]');if(!select||select.value===account)return;
    account=select.value;signature='';void reload();
  },{signal:events.signal});
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('#modal-body [data-wa-costs] :is([data-wa-costs-rates-edit],[data-wa-costs-rates-cancel])');if(!button||!active||!costsView||costsBusy)return;
    ratesOpen=button.hasAttribute('data-wa-costs-rates-edit');paintCosts(costsView,ratesOpen?'.wa-costs-rates-form [name="from"]':'[data-wa-costs-rates-edit]');
  },{signal:events.signal});
  document.addEventListener('submit',event=>{const form=event.target.closest?.('#modal-body [data-wa-costs] .wa-costs-rates-form');if(!form||!active)return;event.preventDefault();void saveRates(form);},{signal:events.signal});
  // The shared dropdown announces choices on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='status'){status=STATUSES.some(([key])=>key===value)?value:'all';repaint(true);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-wa-template-preview')){event.stopPropagation();preview(button.dataset.waTemplatePreview);}
    if(button.hasAttribute('data-wa-templates-sync'))void sync();
    if(button.hasAttribute('data-wa-template-new'))void openEditor();
    if(button.hasAttribute('data-wa-templates-retry'))void reload();
    if(button.hasAttribute('data-wa-templates-costs'))void openCosts();
    // The templates Meta stopped: the « Inactifs » status shows them.
    if(button.hasAttribute('data-wa-templates-stopped')){status='inactive';repaint(true);}
    if(button.hasAttribute('data-wa-templates-zoom')&&table){zoom=button.dataset.waTemplatesZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.waTemplatesZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  // « Modifier » and « Supprimer » live in the preview dialog, outside the page.
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('#modal-body [data-wa-template-edit],#modal-body [data-wa-template-delete]');if(!button||!active)return;
    const edit=button.dataset.waTemplateEdit,remove=button.dataset.waTemplateDelete;afterClose(()=>edit?void openEditor(edit):void removeTemplate(remove));
  },{signal:events.signal});
  window.PrototypeWhatsAppTemplatesPage={
    mount(adapter){if(api)return;api=adapter;removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();syncPipeline();return reload();},deactivate(){active=false;invalidate();return true;},reload,sync,invalidate,filters,list,
    table:()=>table?.getDatatable(),hasPending:()=>syncing||saving||costsBusy,hasDraft:()=>!!editor?.dirty,openEditor,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}
  };
})();
