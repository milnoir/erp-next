/* « Emails » (#657): the classic /CRM/emails centre. The « Vue » choice shows its three tabs and keeps the open one in
   the address (?view=, as the classic page). « Suivi des envois » lists the outbox on the shared table, filtered and
   paged on the server, newest change first (CrmNextEmails::listing). A row opens the message as sent, in a sandboxed
   frame, with its attempts (the classic triplan_email_message_body). « Renvoyer » and « Annuler » are the classic
   actions, each confirmed first. The header switch suspends or resumes every automatic email, as the classic
   « Envois actifs / suspendus »; the server decides and answers with the saved state. « Modèles » (part 2) is
   emails-templates.js and opens first, as on the classic page; « Mise en page » (part 3) is emails-layouts.js. Each
   editor keeps its unsaved changes until the « Vue » choice asks and the person abandons them. */
(() => {
  'use strict';
  const root=document.querySelector('#emails-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',ACTION='triplan_next_emails';
  const VIEWS=[['template','Modèles','pen-ruler'],['layout','Mise en page','table-cells-large'],['logs','Suivi des envois','paper-plane']];
  const DEFAULT='template',ADDRESS=['audience','group','scope_type','scope_key','layout'];
  const STATUSES=[['','Tous les statuts'],['queued','En file'],['retrying','Nouvelle tentative'],['sent','Envoyé'],['dead','Échec définitif'],['canceled','Annulé']];
  const KNOWN=STATUSES.map(([key])=>key).filter(Boolean),TONES=['info','warning','success','danger','muted'];
  const GLYPHS={queued:'clock',retrying:'rotate',sent:'circle-check',dead:'circle-xmark',canceled:'ban'};
  let api,table,initializing,active=false,disposed=false,wide=false,rows=[],request,generation=0,fetching=false,quiet=false,releaseLoading,removeResize,zoom=100;
  let view=DEFAULT,status='',source='',template='',sources=[],templates=[],summary=null,enabled=null,switching=false,optionsKey='',detailTicket=0,editor=null,layouts=null,moving=false;
  // The editor of the open view: « Modèles » or « Mise en page »; « Suivi des envois » is the table.
  const current=()=>view==='template'?editor:view==='layout'?layouts:null;
  const pending=new Set(),events=new AbortController();
  async function call(action,input,signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action,nonce:config.nonce});
    // An object drops its empty values (filters); a list of pairs is sent as it is (a template's emptied fields).
    if(Array.isArray(input))input.forEach(([key,value])=>body.append(key,String(value??'')));
    else Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Emails indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object'){const error=Error(result?.data?.message||'Emails indisponibles. Réessayez.');error.status=response.status;throw error;}
    return {data:result.data,payload:Object.fromEntries(body)};
  }
  function model(row){
    const id=Number(row?.id);if(!Number.isSafeInteger(id)||id<1)throw Error('Un envoi reçu est invalide.');
    const text=key=>String(row[key]??''),lead=Number(row.leadId);
    return {id,correlation:text('correlation'),status:KNOWN.includes(row.status)?row.status:'',statusLabel:text('statusLabel'),tone:TONES.includes(row.tone)?row.tone:'muted',
      recipient:text('recipient'),subject:text('subject'),source:text('source'),sourceLabel:text('sourceLabel'),template:text('template'),leadId:Number.isSafeInteger(lead)&&lead>0?lead:0,
      attempts:text('attempts'),error:text('error'),updatedAt:text('updatedAt'),updatedLabel:text('updatedLabel'),live:row.live===true};
  }
  // The « Mis à jour » column's date filter is the classic « Du » / « Au »; the « Lead » one its lead number.
  const period=value=>value&&typeof value==='object'?{from:String(value.start||''),to:String(value.end||'')}:{from:'',to:''};
  const leadFilter=value=>String(typeof value==='string'?value:Array.isArray(value?.values)?value.values[0]??'':'').match(/\d+/)?.[0]||'';
  async function list({start=0,length=25,search='',filters={},signal}={}){
    const {from,to}=period(filters.updatedAt);
    const {data,payload}=await call(ACTION,{operation:'list',status,source,template,search,lead:leadFilter(filters.leadId),from,to,start,length},signal);
    if(!Array.isArray(data.data)||!Number.isFinite(Number(data.recordsTotal))||!Number.isFinite(Number(data.recordsFiltered)))throw Error('Nombre d’envois indisponible.');
    return {rows:data.data.map(model),total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),summary:data.summary&&typeof data.summary==='object'?data.summary:null,
      sources:Array.isArray(data.sources)?data.sources.filter(item=>item?.value).map(item=>[String(item.value),String(item.label||item.value)]):[],
      templates:Array.isArray(data.templates)?data.templates.map(String).filter(Boolean):[],enabled:typeof data.enabled==='boolean'?data.enabled:null,requestPayload:payload};
  }
  const badge=row=>'<span class="emails-status is-'+row.tone+'">'+icon(GLYPHS[row.status]||'envelope')+'<span>'+esc(row.statusLabel||'—')+'</span></span>';
  const when=row=>row.updatedLabel&&row.updatedLabel!=='—'?'<time datetime="'+esc(row.updatedAt.replace(' ','T'))+'">'+esc(row.updatedLabel)+'</time>':'—';
  function actions(row){
    const busy=pending.has(row.id)?' disabled aria-busy="true"':'',to=row.recipient||'ce destinataire';
    return '<span class="emails-actions"><button type="button" class="icon-button" data-emails-open="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Voir l’envoi à '+to)+'" title="Voir le message">'+icon('eye')+'</button>'
      +'<button type="button" class="icon-button" data-emails-resend="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Renvoyer à '+to)+'" title="Renvoyer"'+busy+'>'+icon('rotate-right')+'</button>'
      +(row.live?'<button type="button" class="icon-button is-danger" data-emails-cancel="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Annuler l’envoi à '+to)+'" title="Annuler l’envoi"'+busy+'>'+icon('ban')+'</button>':'')+'</span>';
  }
  function schema(){
    const column=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:false,orderable:false,render:(value,type)=>type==='display'?esc(value||'—'):value??'',...extra});
    return [
      column('status','Statut',{width:'170px',render:(value,type,row)=>type==='display'?badge(row):row.statusLabel}),
      column('recipient','Destinataire',{className:'emails-wrap-cell',render:(value,type)=>type==='display'?'<strong class="emails-recipient">'+esc(value||'—')+'</strong>':value||''}),
      column('subject','Objet',{className:'emails-wrap-cell'}),
      column('sourceLabel','Déclencheur',{width:'170px'}),
      column('template','Modèle',{width:'190px',render:(value,type)=>type==='display'?(value?'<code class="emails-template" title="'+esc(value)+'">'+esc(value)+'</code>':'—'):value||''}),
      column('leadId','Lead',{width:'110px',filterable:true,filterConfig:{type:'text-multi',storeAsString:true,placeholder:'Numéro du lead'},render:(value,type,row)=>type==='display'?(row.leadId?'<span class="emails-number">#'+row.leadId+'</span>':'—'):row.leadId||''}),
      column('attempts','Tentatives',{className:'emails-number-cell',width:'110px'}),
      column('error','Dernière erreur',{className:'emails-wrap-cell emails-error'}),
      column('updatedAt','Mis à jour',{width:'150px',filterable:true,filterConfig:{type:'date-range'},render:(value,type,row)=>type==='display'?when(row):value||''}),
      column('actions','Actions',{className:'emails-actions-cell',width:'132px',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,searchable:false,render:(value,type,row)=>type==='display'?actions(row):''}),
    ];
  }
  function card(row){
    return '<article class="emails-list-row" data-id="'+row.id+'"><div class="emails-list-main"><strong class="emails-recipient">'+esc(row.recipient||'—')+'</strong>'
      +'<span class="emails-list-meta">'+esc(row.subject||'Sans objet')+'</span><span class="emails-list-meta">'+badge(row)+esc(row.sourceLabel)+' · '+when(row)+'</span>'
      +(row.error?'<span class="emails-list-meta emails-error">'+esc(row.error)+'</span>':'')+'</div>'+actions(row)+'</article>';
  }
  window.PrototypeSkeleton.shapes.emailsList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="emails-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:58%"></span><span class="skeleton-bar" style="width:76%"></span><span class="skeleton-bar" style="width:44%"></span></div><span class="skeleton-bar skeleton-control" style="width:96px"></span></div>').join('')+'</div>';
  const pipeField=(key,caption,items,counted=false)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+esc(caption)+'"><button class="crm-pipe-trigger" popovertarget="emails-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+esc(caption)+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="emails-pipe-'+key+'" popover="auto" role="menu" aria-label="'+esc(caption)+'">'+items.map(([value,text])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(text)+'</span>'+(counted?'<span data-pipe-count></span>':'')+'</button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header emails-list-header"><div class="emails-pipeline crm-pipe-bar" data-lead-pipeline="emails"></div><div id="emails-table-tools" class="table-tools"></div>'
    +'<label class="emails-system" data-emails-system hidden><span class="emails-system-state" data-emails-system-state></span><input class="crm-toggle" type="checkbox" role="switch" data-emails-system-toggle aria-label="Envois automatiques"></label>'
    +'<button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header>'
    +'<div class="emails-load-error" role="alert" hidden></div>'
    +'<div class="emails-view" data-emails-view="template" hidden></div><div class="emails-view" data-emails-view="layout" hidden></div>'
    +'<div class="emails-view" data-emails-view="logs" hidden><div class="data-block emails-data-block"><div id="emails-table-region" class="table-region"><div id="emails-datatable"></div></div><div id="emails-list" class="emails-list" tabindex="-1" hidden></div></div></div>'
    +'<footer id="emails-table-pagination" hidden></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.emails-list-header'),{expand:'.pane-expand',tools:'#emails-table-tools',quick:'.emails-pipeline',extras:'[data-emails-system]'});
  function showError(error){const host=q('.emails-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Emails indisponibles.')+'</span><button type="button" class="button" data-emails-retry>Réessayer</button>';}
  const field=key=>q('[data-pipe-field="'+key+'"]');
  function syncPipeline(){
    const set=window.TriplanPipelineDropdown.set,listed=view==='logs';
    set(field('view'),view,null);
    const counts=summary?Object.fromEntries([['',summary.total],...KNOWN.map(key=>[key,summary[key]])].map(([key,value])=>[key,Number(value||0).toLocaleString('fr-FR')])):null;
    set(field('status'),status,counts);set(field('source'),source,null);set(field('template'),template,null);
    for(const key of ['status','source','template']){const node=field(key);if(node)node.hidden=!listed;}
  }
  // The trigger and template choices are the values found in the outbox; a choice no longer found stays offered.
  function syncOptions(){
    const kept=(value,items)=>value&&!items.some(([key])=>key===value)?[[value,value]]:[];
    const templateItems=templates.map(value=>[value,value]),key=JSON.stringify([sources,templates,source,template]);if(key===optionsKey)return;optionsKey=key;
    const bar=q('.emails-pipeline');
    for(const [name,caption,items] of [['source','Déclencheur',[['','Tous les déclencheurs'],...sources,...kept(source,sources)]],['template','Modèle',[['','Tous les modèles'],...templateItems,...kept(template,templateItems)]]]){
      const html=pipeField(name,caption,items),old=field(name);if(old)old.outerHTML=html;else bar.insertAdjacentHTML('beforeend',html);
    }
    syncPipeline();
  }
  function syncSystem(){
    const node=q('[data-emails-system]');node.hidden=enabled===null;if(enabled===null)return;
    const input=q('[data-emails-system-toggle]');input.checked=enabled;input.disabled=switching;input.toggleAttribute('aria-busy',switching);
    node.classList.toggle('is-off',!enabled);node.title=enabled?'Les emails automatiques partent.':'Aucun email automatique ne part.';
    q('[data-emails-system-state]').innerHTML=icon(enabled?'circle-check':'circle-pause')+'<span>'+(enabled?'Envois actifs':'Envois suspendus')+'</span>';
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=status||source||template||dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucun envoi',detail:filtered?'Aucun envoi ne correspond à ces filtres.':'Les emails envoyés par le CRM apparaîtront ici.',action:null,glyph:'paper-plane'});}
  function draw(){if(!wide&&view==='logs')q('#emails-list').innerHTML=rows.length?rows.map(card).join(''):emptyState();}
  function resize(){
    if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next,listed=view==='logs';wide=next;
    pane.classList.toggle('is-datatable',wide&&listed);q('#emails-table-region').hidden=!wide;q('#emails-list').hidden=wide;
    q('#emails-table-pagination').classList.toggle('is-list',!wide);q('#emails-table-tools').hidden=!listed||!wide;
    if(changed&&listed){if(wide)table?.getDatatable().columns.adjust();else draw();}
  }
  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-emails-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-emails-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-emails-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-emails-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}
  async function loadRemote(input,callback){
    const ticket=++generation,silent=quiet;quiet=false;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;
    const dt=table?.getDatatable();releaseLoading?.();const clear=silent?null:window.PrototypeSkeleton.show(wide?q('#emails-table-region'):q('#emails-list'),wide?'table':'emailsList');releaseLoading=clear;q('.emails-load-error').hidden=true;root.setAttribute('aria-busy','true');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await list({start:input.start||0,length:input.length||25,search:input.search?.value||'',filters:dt?._triplanColFilters||{},signal:request.signal});if(ticket!==generation||!active||disposed)return;
      rows=result.rows;summary=result.summary;sources=result.sources;templates=result.templates;if(result.enabled!==null&&!switching)enabled=result.enabled;
      syncOptions();syncPipeline();syncSystem();
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload;}
      callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();
    }catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}
    finally{clear?.();if(ticket===generation){fetching=false;releaseLoading=null;root.removeAttribute('aria-busy');}}
  }
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-emails',mode:'server',tableId:'emails-outbox-table',hostSelector:'#emails-datatable',container:root,columnPrefsKey:'nextEmailsCols',pageSizePrefsKey:'nextEmailsPageSize',pageLength:25,rowIdPrefix:'emails-',selectable:false,serverSort:false,columns:schema(),onRowClick:row=>void openMessage(row.id),
      serverDatatableOverrides:{ajax:loadRemote,ordering:false,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucun envoi',zeroRecords:'Aucun envoi ne correspond à ces filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#emails-table-tools').append(chrome.toolbar);q('#emails-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);
    // No export: the classic outbox has none, and a server-paged table would export one page only.
    window.PrototypeCollectionTable.capabilities(dt,{export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.emailsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#emails-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);
  }
  function filters(openModal=body=>api.modal('Filtres des envois',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  /* ---------- Message detail ---------- */
  const frameDocument=body=>'<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base target="_blank">'
    +'<style>body{margin:0;padding:16px;background:#f4f7fc;font-family:Arial,Helvetica,sans-serif;color:#1f2937;}img{max-width:100%;height:auto;}</style></head><body>'+String(body||'')+'</body></html>';
  function detail(data,row){
    const meta=data.meta&&typeof data.meta==='object'?data.meta:{},value=key=>String(meta[key]??'').trim();
    const facts=[['Destinataire',value('recipient_email')||row.recipient],['Objet',row.subject],['Statut',value('status_label')||row.statusLabel],['Déclencheur',value('source_label')||row.sourceLabel],
      ['Tentatives',value('attempts_label')||row.attempts],['Créé le',value('created_at')],['Mis à jour',value('updated_at')],['Dernière erreur',value('last_error')]].filter(([,text])=>text&&text!=='—');
    const attempts=Array.isArray(data.attempts)?data.attempts.filter(item=>item&&typeof item==='object'):[];
    return '<dl class="emails-detail-facts">'+facts.map(([label,text])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(text)+'</dd></div>').join('')+'</dl>'
      +(attempts.length?'<section class="emails-detail-section" aria-labelledby="emails-attempts-title"><h3 id="emails-attempts-title">Tentatives</h3><ol class="emails-attempts">'+attempts.map(item=>'<li><span class="emails-status is-'+(TONES.includes(item.tone)?item.tone:'muted')+'"><span>#'+esc(item.attempt_no)+' · '+esc(item.status_label)+'</span></span><span>'+esc(item.created_at)+(item.error?' — '+esc(item.error):'')+'</span></li>').join('')+'</ol></section>':'')
      +'<section class="emails-detail-section" aria-labelledby="emails-preview-title"><h3 id="emails-preview-title">Message envoyé</h3><iframe class="emails-preview" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="Message envoyé"></iframe></section>'
      +'<div class="dialog-actions emails-detail-actions"><button type="button" class="button" data-emails-detail-close>Fermer</button>'
      +(row.live?'<button type="button" class="button is-danger" data-emails-cancel="'+row.id+'">'+icon('ban')+'Annuler l’envoi</button>':'')
      +'<button type="button" class="button primary" data-emails-resend="'+row.id+'">'+icon('rotate-right')+'Renvoyer</button></div>';
  }
  async function openMessage(id){
    const row=rows.find(item=>item.id===Number(id));if(!row||!api)return;
    const ticket=++detailTicket,body=document.createElement('div');body.className='emails-detail';body.setAttribute('aria-busy','true');body.innerHTML='<p class="emails-detail-note" role="status">Chargement du message…</p>';
    api.modal('Envoi à '+(row.recipient||'—'),body);
    const dialog=body.closest('dialog');
    // Wide enough for the message as sent; the shared dialog keeps its own size for the next use.
    dialog?.classList.add('emails-detail-dialog');dialog?.addEventListener('close',()=>dialog.classList.remove('emails-detail-dialog'),{once:true});
    body.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      if(button.hasAttribute('data-emails-detail-close'))dialog?.close();
      if(button.hasAttribute('data-emails-resend'))void resend(row,dialog);
      if(button.hasAttribute('data-emails-cancel'))void cancel(row,dialog);
    });
    try{
      const {data}=await call('triplan_email_message_body',{id:row.id,correlation_id:row.correlation});if(ticket!==detailTicket||!body.isConnected)return;
      body.innerHTML=detail(data,row);body.querySelector('.emails-preview').srcdoc=frameDocument(data.body_html);
      if(pending.has(row.id))mark(row.id,true);
    }catch(error){if(ticket===detailTicket&&body.isConnected)body.innerHTML='<p class="emails-detail-note is-error" role="alert">'+esc(error.message)+'</p><div class="dialog-actions"><button type="button" class="button" data-emails-detail-close>Fermer</button></div>';}
    finally{body.removeAttribute('aria-busy');}
  }
  /* ---------- Actions ---------- */
  // A server-mode draw would read the page again: mark the message's buttons in place (table, cards and detail).
  function mark(id,busy){document.querySelectorAll('[data-emails-resend="'+id+'"],[data-emails-cancel="'+id+'"]').forEach(node=>{node.disabled=busy;node.toggleAttribute('aria-busy',busy);});}
  async function act(row,dialog,{action,confirm,fallback}){
    if(pending.has(row.id)||!await window.CrmConfirm.open(confirm))return;
    if(!active||disposed||pending.has(row.id))return;
    pending.add(row.id);mark(row.id,true);
    try{const {data}=await call(action,{id:row.id});api.notice(String(data.message||fallback));dialog?.close();}
    catch(error){api.notice(error.message);}
    finally{pending.delete(row.id);mark(row.id,false);if(active&&!disposed){quiet=true;table?.getDatatable().ajax.reload(null,false);}}
  }
  // « Renvoyer »: the classic resend, which sends the message again at once, even one already received.
  const resend=(row,dialog)=>act(row,dialog,{action:'triplan_email_outbox_retry',fallback:'Renvoi effectué.',
    confirm:{title:'Renvoyer cet email ?',message:(row.recipient||'Le destinataire')+(row.status==='sent'?' l’a déjà reçu : il le recevra une seconde fois.':' le recevra dès maintenant.'),confirmLabel:'Renvoyer'}});
  // « Annuler »: only a message still waiting to leave; the server refuses one sent meanwhile.
  const cancel=(row,dialog)=>act(row,dialog,{action:'triplan_email_outbox_cancel',fallback:'Envoi annulé.',
    confirm:{title:'Annuler cet envoi ?',message:'Le message ne partira pas vers '+(row.recipient||'ce destinataire')+'.',cancelLabel:'Garder l’envoi',confirmLabel:'Annuler l’envoi',danger:true}});
  // The global switch: suspending asks first; nothing shows as changed before the server confirms.
  async function toggleSystem(input){
    const next=input.checked;input.checked=!!enabled;if(switching||enabled===null||next===enabled)return;
    if(!next&&!await window.CrmConfirm.open({title:'Suspendre les envois ?',message:'Aucun email automatique ne partira jusqu’à leur réactivation : confirmations, rappels, paiements.',confirmLabel:'Suspendre les envois',danger:true}))return;
    if(disposed||switching)return;
    switching=true;syncSystem();
    try{const {data}=await call(ACTION,{operation:'system',enabled:next?'1':'0'});enabled=data.enabled===true;api.notice(String(data.message||''));}
    catch(error){api.notice(error.message);}
    finally{switching=false;syncSystem();q('[data-emails-system-toggle]')?.focus();}
  }
  /* ---------- Views ---------- */
  function render(){
    syncPipeline();syncSystem();const listed=view==='logs';
    root.querySelectorAll('[data-emails-view]').forEach(node=>{node.hidden=node.dataset.emailsView!==view;});
    q('#emails-table-pagination').hidden=!listed;q('.emails-load-error').hidden=true;resize();
  }
  function invalidate(){generation++;request?.abort();fetching=false;releaseLoading?.();releaseLoading=null;root.removeAttribute('aria-busy');}
  async function showTable(){
    const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.emails-data-block'),wide?'table':'emailsList'):null;
    try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)table.getDatatable().ajax.reload(null,false);return true;}
    catch(error){showError(error);return false;}finally{clear?.();}
  }
  // ?view= as the classic page; the template's group and level, or the layout, stay in the address while open.
  function address(query={}){
    const url=new URL(location.href);url.searchParams.set('view',view);ADDRESS.forEach(key=>url.searchParams.delete(key));
    if(view==='template'){url.searchParams.set('audience',query.audience);if(query.group)url.searchParams.set('group',query.group);if(query.scope&&query.scope.type!=='common'){url.searchParams.set('scope_type',query.scope.type);url.searchParams.set('scope_key',query.scope.key);}}
    if(view==='layout'&&query.layout)url.searchParams.set('layout',query.layout);
    history.replaceState(history.state,'',url);
  }
  async function select(next){
    next=VIEWS.some(([key])=>key===next)?next:DEFAULT;if(next===view&&active||moving)return;
    // Leaving an editor with unsaved changes asks first; the « Vue » choice shows the open view meanwhile.
    const open=current();if(open){moving=true;const leaving=await open.leave();moving=false;if(!leaving||disposed){syncPipeline();return;}open.discard();}
    view=next;address(current()?.state()||{});
    api?.viewChanged?.(view);if(!active)return;render();if(view==='logs')void showTable();else void current()?.activate();
  }
  async function reload({quiet:silent=false,reset=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    // An editor reads again only when asked (never under someone typing) and never over unsaved changes.
    if(view!=='logs'){const open=current();return !silent&&active&&!disposed&&open?open.reload():false;}
    if(!active||disposed||view!=='logs'||!table||silent&&(fetching||pending.size||switching||interacting))return false;
    quiet=silent;table.getDatatable().ajax.reload(null,reset);return true;
  }
  async function activate(){active=true;render();return view==='logs'?showTable():current()?.activate().then(()=>true)??true;}
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||''),group=event.detail.group;
    if(group==='view'){select(value);return;}
    if(group==='status')status=KNOWN.includes(value)?value:'';
    else if(group==='source')source=sources.some(([key])=>key===value)||value===source?value:'';
    else if(group==='template')template=templates.includes(value)||value===template?value:'';
    else return;
    syncPipeline();table?.getDatatable().ajax.reload(null,true);
  },{signal:events.signal});
  root.addEventListener('change',event=>{if(event.target.matches('[data-emails-system-toggle]'))void toggleSystem(event.target);},{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    const row=id=>rows.find(item=>item.id===Number(id));
    if(button.hasAttribute('data-emails-open')){event.stopPropagation();void openMessage(button.dataset.emailsOpen);}
    if(button.hasAttribute('data-emails-resend')){event.stopPropagation();const found=row(button.dataset.emailsResend);if(found)void resend(found);}
    if(button.hasAttribute('data-emails-cancel')){event.stopPropagation();const found=row(button.dataset.emailsCancel);if(found)void cancel(found);}
    if(button.hasAttribute('data-emails-retry'))void(table?reload():showTable());
    if(button.hasAttribute('data-emails-zoom')&&table){zoom=button.dataset.emailsZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.emailsZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeEmailsPage={
    mount(adapter){
      if(api)return;api=adapter;
      view=VIEWS.some(([key])=>key===adapter.view)?adapter.view:DEFAULT;
      // A template saved may change which emails use a layout; a layout created, renamed or deleted changes the choices.
      editor=window.PrototypeEmailTemplates.create({host:q('[data-emails-view="template"]'),call,notice:message=>api.notice(message),address,frame:frameDocument,changed:()=>layouts?.expire()});
      layouts=window.PrototypeEmailLayouts.create({host:q('[data-emails-view="layout"]'),call,notice:message=>api.notice(message),address,frame:frameDocument,changed:()=>editor?.expire()});
      editor.open(adapter.query||{});layouts.open(adapter.query||{});
      const initial=window.TriplanNextConfig?.emails;if(typeof initial?.enabled==='boolean')enabled=initial.enabled;
      q('.emails-pipeline').innerHTML=pipeField('view','Vue',VIEWS)+pipeField('status','Statut',STATUSES,true)+pipeField('source','Déclencheur',[['','Tous les déclencheurs']])+pipeField('template','Modèle',[['','Tous les modèles']]);
      removeResize=window.PrototypeLayout.onResize(resize);
    },
    activate,reload,invalidate,list,filters,select,view:()=>view,
    deactivate(){active=false;invalidate();editor?.invalidate();layouts?.invalidate();return true;},hasPending:()=>pending.size>0||switching||!!editor?.hasPending()||!!layouts?.hasPending(),
    hasDraft:()=>!!editor?.hasDraft()||!!layouts?.hasDraft(),table:()=>table?.getDatatable(),
    destroy(){active=false;disposed=true;invalidate();editor?.destroy();layouts?.destroy();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}};
})();
