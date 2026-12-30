/* Exclusive staging runtime. Approved local components and authoritative CRM workflows. */
(() => {
  'use strict';
  const config=window.TriplanNextConfig,data=window.TriplanNextData,$=s=>document.querySelector(s);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const money=value=>value==null?'—':Number(value).toLocaleString('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2})+' MAD';
  const date=value=>window.TriplanNextFormat.date(value);
  const initials=name=>String(name||'').split(/\s+/).slice(0,2).map(part=>part[0]||'').join('');
  const badge=label=>'<span class="status-cell '+esc(window.PrototypeLeadDetails.tone(label))+'">'+esc(label||'—')+'</span>';
  const field=(label,value)=>'<div class="field"><span>'+esc(label)+'</span><span class="value-field">'+esc(value==null||value===''?'—':value)+'</span></div>';
  const card=(title,body,actions='',block='')=>'<section class="card"'+(block?' data-contact-block="'+block+'"':'')+'><div class="card-heading"><h3>'+esc(title)+'</h3>'+actions+'</div>'+body+'</section>';
  const identityFields=['firstName','lastName','birthday','genderCode','cin','city','address','zip'];
  const reservationScope=['trip','date','departure','editionId','singleStatus','activityId','option'];
  const leadDetailsScope=['statusSlug','paymentSlug','note','blacklisted','blacklistReason','cancelationReason','additional'];
  const blockActions=(action,label,editing)=>'<span class="workspace-edit-actions"><button type="button" class="icon-button" data-action="'+action+'" aria-label="'+(editing?'Enregistrer ':'Modifier ')+label+'" title="'+(editing?'Enregistrer ':'Modifier ')+label+'" aria-pressed="'+editing+'">'+icon(editing?'check':'pen')+'</button>'+(editing?'<button type="button" class="icon-button" data-action="cancel-'+action+'" aria-label="'+(label.startsWith('les ')?'Annuler la modification des '+label.slice(4):'Annuler la modification de '+label)+'" title="Annuler">'+icon('xmark')+'</button>':'')+'</span>';
  const empty=options=>window.PrototypeRecords.empty({action:null,...options});
  const pipelineKeys={groupTrip:'group',group_trip:'group',activities:'activity',activity:'activity',products:'product',product:'product',youVIP:'vip',youvip:'vip',teamBuilding:'business',teambuilding:'business',cold:'newsletter'};
  // Shop orders filter on their own statuses (#627); other pipelines keep the shared list.
  const productStatuses=config.leadStatuses?.product||null,productRoute=pipelineKeys[config.route.pipeline]==='product';
  const statuses=productRoute&&productStatuses?.filters?.length?productStatuses.filters.map(row=>[row.label,row.slug]):Object.entries(data.statuses).map(([slug,label])=>[label,slug]);
  const statusValue=value=>statuses.find(([label])=>label===value)?.[1]||value;
  const statusChoices=lead=>lead.pipeline==='product'&&productStatuses?.editor?.length?productStatuses.editor.map(row=>({value:row.slug,label:row.label})):Object.entries(data.statuses).filter(([slug])=>slug!=='trash').map(([value,label])=>({value,label}));
  const payments=Object.entries(data.payments).map(([slug,label])=>[label,slug]);
  const singleStatuses=[{value:'not_requested',label:'Non demandée'},{value:'requested',label:'Demandée'},{value:'confirmed',label:'Confirmée'},{value:'cancelled',label:'Annulée'},{value:'unavailable',label:'Indisponible'}];
  let pipeline=pipelineKeys[config.route.pipeline]||config.route.pipeline||'group',page=config.route.page;
  const newsletterPage=(page==='leads'||page==='lead')&&pipeline==='newsletter';
  const personalEdition=page==='edition'&&config.route.query?.personal==='1';
  const editionPage=!personalEdition&&(page==='editions'||page==='edition'),destinationPage=page==='destination'||page==='destination-edit',activityPage=page==='activities',evaluationPage=page==='evaluations'||page==='evaluation',tasksPage=page==='tasks',taskTypesPage=page==='task-types',blacklistPage=page==='blacklist-requests',teamEvaluationsPage=page==='team-evaluations',myEvaluationsPage=page==='my-evaluations',adCostsPage=page==='dashboard-marketing-costs',loyaltyPage=page==='loyalty',travelPromotionsPage=page==='travel-promotions',commercePage=page==='commerce',emailsPage=page==='emails',whatsappPage=page==='whatsapp',waTemplatesPage=page==='whatsapp-templates';
  // Every contact segment has its collection (#636); the server resolves a missing segment.
  const contactsPage=['crm-contacts','contacts'].includes(page),contactSegment=['entreprise','prestataire'].includes(config.route.query?.segment)?config.route.query.segment:'particulier';
  // Triplan record kinds on the shared host (host.js): tab key prefix, tab icon, workspace label and loading skeleton.
  // Their record lifecycle (workspace-host.js, #1094) is added further down, next to the functions it uses.
  // Tasks, task types, users and roles are registered by their modules (task-host.js, user-host.js).
  const crmHost=window.CrmNextHost
    .kind('lead',{default:true,icon:'plane',label:'lead',shape:'workspace'})
    .kind('contact',{icon:'address-card',label:'contact',shape:'contactWorkspace'})
    .kind('edition',{icon:'calendar-days',label:'édition',shape:'editionWorkspace',scoped:true})
    .kind('destination',{icon:'map-location-dot',label:'destination',shape:'destinationWorkspace',scoped:true})
    .kind('activity',{icon:'person-hiking',label:'activité',shape:'activityWorkspace',scoped:true})
    .kind('evaluation',{icon:'star',label:'évaluation',shape:'evaluationWorkspace',scoped:true})
    .kind('provider',{icon:'handshake',label:'prestataire',shape:'providerWorkspace',scoped:true})
    .kind('team-evaluation',{icon:'clipboard-check',label:'évaluation équipe',shape:'contactWorkspace'})
    .kind('promotion',{icon:'ticket',label:'code promo',shape:'contactWorkspace'})
    .kind('product',{icon:'box-open',label:'produit',shape:'contactWorkspace'})
    .kind('discount',{icon:'tag',label:'promotion boutique',shape:'contactWorkspace'})
    // « Mes évaluations » (#649): the row's opaque key (an HMAC bound to the user) is the record's identifier.
    .kind('my-evaluation',{textId:true,icon:'star',label:'évaluation',shape:'evaluationWorkspace'});
  // The shared record workspace (workspace-host.js): open tabs, editors and record modules live there.
  const W=window.CrmNextWorkspace,{records,editors,modules:recordModules}=W;
  const kindOf=key=>crmHost.kindOf(key),idOf=key=>crmHost.idOf(key),scopedKind=kind=>!!crmHost.spec(kind)?.scoped;
  const openRecord=W.open,closeRecord=W.close,renderRecord=W.render,chrome=W.chrome,syncSaveState=W.sync,saveRecord=W.save,guardedAction=W.guarded,attachEditor=W.attach;
  const currentEditor=W.editor,currentRecord=W.record,interacting=W.interacting,moduleDirty=W.dirty,moduleBusy=W.busy;
  const notify=W.notify,modal=W.modal,confirmAction=W.confirm,safeHref=W.safeHref,unavailable=W.unavailable,copy=W.copy,editionScript=W.script;
  let rows=[],channel='',messageSearch='',status='',payment='',trash=false,priority=false,pipelineCounts=null;
  const editingIdentity=new Set(),editingAdditional=new Set(),editingStay=new Set(),pendingRecordRemovals=new Set(),historySearches=new Map();
  const editionRows=new Map(),travelerStates=new Map();
  const editionHeaderPending=new Set();
  let fieldController,teamEvaluation,marketingSettings,emailReputation,audiencesPage,campaignsPage,inboxPage,waitlistPage,adCosts,websiteContent,seoPage,ga4Loader,metaLoader,trackingSimulator,cronAudit,evaluationForms,lifecyclesPage,pushSettings,apiKeysPage,explicitSources,dataRecovery,triplanOptionsPage,financePage,objectHistory,docsPage;
  let clientDuplicates=null,prestatairesPage=null,prestatairesHeartbeat=0,prestatairesView=null,providerTask,providerPageTask,editionTask,destinationTask,destinationPageTask,activityTask,activityPageTask,bookingFormsTask,evaluationTask,contactsTask,wishlistsTask,newsletterTask,blacklistTask,teamEvaluationsTask,myEvaluationsTask,loyaltyTask,travelPromotionsTask,commerceTask,emailsTask,whatsappTask,waTemplatesTask,editionCollectionHeartbeat=0;
  const choices=(label,name,value,items,extra='')=>'<label class="field">'+esc(label)+'<select data-record-edit name="'+name+'" aria-label="'+esc(label)+'" '+extra+'>'+items.map(item=>{const option=typeof item==='string'?{value:item,label:item}:item;return '<option value="'+esc(option.value)+'"'+(String(option.value)===String(value??'')?' selected':'')+(option.disabled?' disabled':'')+'>'+esc(option.label||'Non renseigné')+'</option>';}).join('')+'</select></label>';
  const inputField=(label,name,value,type='text',extra='')=>'<label class="field">'+esc(label)+'<input data-record-edit name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  const noteField=(label,name,value)=>'<label class="field">'+esc(label)+'<textarea data-record-edit name="'+name+'" rows="3">'+esc(value)+'</textarea></label>';
  const toggle=(label,name,checked)=>'<label class="field">'+esc(label)+'<span class="switch-field"><span data-toggle-label>'+(checked?'Oui':'Non')+'</span><input class="crm-toggle" type="checkbox" role="switch" data-record-edit name="'+name+'" aria-label="'+esc(label)+'" '+(checked?'checked':'')+'></span></label>';
  // Contact pages are one entry per segment, like Leads per pipeline.
  const contactNav=key=>['contacts','crm-contacts'].includes(key),navSegment=item=>['entreprise','prestataire'].includes(item.query?.segment)?item.query.segment:'particulier';
  // « Boutique » (#654): one menu entry per tab of /CRM/commerce.
  const commerceTabs=['overview','catalog','stock','discounts','settings'],commerceTab=value=>commerceTabs.includes(value)?value:'overview';
  const navKey=item=>item.page==='commerce'?'commerce:'+commerceTab(item.query?.tab):item.page?(contactNav(item.page)?'contacts:'+navSegment(item):item.page+(item.page==='leads'?':'+(pipelineKeys[item.query?.tab]||'group'):'')):'';
  function pipelineMarkup(){
    $('#pipeline-filters').innerHTML=[['status','Statut',statuses],['payment','Paiement',payments]].map(([key,label,items])=>
      '<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+label+'"><button class="crm-pipe-trigger" popovertarget="pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+label+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="pipe-'+key+'" popover="auto" role="menu" aria-label="'+label+'">'+
      [['',key==='status'?'Tous les statuts':'Tous les paiements',''],...items.map(([text,slug])=>[text,text,slug])].map(([value,text,slug])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label class="'+(slug?'status-cell '+slug:'')+'">'+esc(text)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>'
    ).join('')
      // The open requests with the best score (#992), for the products that have one.
      +(['group','activity'].includes(pipeline)?'<button class="button compact lead-priority" data-action="priority" aria-pressed="false" title="À rappeler en priorité, le meilleur score d’abord">'+icon('ranking-star')+'<span class="quick-label">À rappeler<span class="count" data-priority-count hidden></span></span></button>':'')
      +'<button class="crm-pipe-trash" data-action="trash" aria-pressed="false" title="Corbeille">'+icon('trash-can')+'<span class="sr-only">Corbeille</span></button>';
    $('#status-filter').innerHTML='<option value=""></option>'+statuses.map(([label])=>'<option>'+esc(label)+'</option>').join('');
    $('#payment-filter').innerHTML='<option value=""></option>'+payments.map(([label])=>'<option>'+esc(label)+'</option>').join('');
    window.PrototypeWorkspace.arrangeToolbar?.();
  }
  function syncPipeline(){
    const matrix=pipelineCounts?.matrix,totals=matrix?.['']||{},paymentSlug=payments.find(([label])=>label===payment)?.[1],statusSlug=statuses.find(([label])=>label===status)?.[1];
    const sum=bucket=>Object.values(bucket||{}).reduce((total,value)=>total+Number(value||0),0);
    const statusCounts=matrix?Object.fromEntries([['',paymentSlug?Number(totals[paymentSlug]||0):sum(totals)],...statuses.map(([label,slug])=>[label,paymentSlug?Number(matrix[slug]?.[paymentSlug]||0):sum(matrix[slug])])]):null;
    const selectedBucket=statusSlug?matrix?.[statusSlug]||{}:totals;
    const paymentCounts=matrix?Object.fromEntries([['',sum(selectedBucket)],...payments.map(([label,slug])=>[label,Number(selectedBucket[slug]||0)])]):null;
    window.TriplanPipelineDropdown.set($('[data-pipe-field="status"]'),status,statusCounts);
    window.TriplanPipelineDropdown.set($('[data-pipe-field="payment"]'),payment,paymentCounts);
    const trashButton=$('[data-action="trash"]');trashButton.title='Corbeille'+(pipelineCounts?' · '+pipelineCounts.trash:'');trashButton.setAttribute('aria-label',trashButton.title);
    const toCall=$('[data-priority-count]');if(toCall){toCall.hidden=pipelineCounts?.toCall==null;toCall.textContent=pipelineCounts?.toCall??'';}
  }
  const family=lead=>lead.familyMembers||lead.familyNames||[{id:lead.id,name:lead.name}];
  /** The travellers of one booking open together, the main lead first (#1687): « Sara et 3 autres ». */
  function leadCompanions(lead){
    const main=member=>member.id===lead.familyRootId,tabs=(lead.trashed?[]:family(lead)).filter(member=>!member.trashed).sort((a,b)=>main(b)-main(a)||a.id-b.id),others=tabs.length-1;
    return others<1?null:{name:(tabs[0].firstName||tabs[0].name).slice(0,26)+' et '+others+(others>1?' autres':' autre'),tabs};
  }
  function renderCards(next){
    rows=next.map(row=>({...row,payment:row.paymentLabel||'—'}));
    rows.forEach(row=>{if(!records.get(row.id)?.detailsLoaded)records.set(row.id,row);});
    const host=$('#lead-list'),expanded=new Set([...host.querySelectorAll('details[open]')].map(node=>node.closest('[data-lead]').dataset.lead));window.PrototypeControls.release(host);
    host.innerHTML=rows.length?rows.map(lead=>
      '<article class="lead-row'+(W.opened().includes(lead.id)?' is-open':'')+'" data-lead="'+lead.id+'" aria-current="'+(W.selected()===lead.id)+'">'+
      '<div class="lead-card-main"><button class="lead-open" data-lead="'+lead.id+'" aria-label="Ouvrir le lead '+esc(lead.name)+'"><span class="lead-name">'+esc(lead.name)+window.PrototypeLeadDetails.gender(lead.gender)+'<span class="open-marker">'+icon('folder-open')+'<span class="sr-only">Fiche ouverte</span></span></span><span class="lead-person-meta">'+(lead.age==null?'':esc(lead.age)+' ans · ')+'N° '+lead.id+'</span><span class="lead-trip">'+icon('location-dot')+' '+esc(lead.trip)+'<span class="lead-date">'+esc(date(lead.date))+'</span></span></button><div class="lead-quick-actions"><button class="icon-button" data-row-action="phone" data-id="'+lead.id+'" aria-label="Copier le téléphone de '+esc(lead.name)+'">'+icon('phone')+'</button><button class="icon-button whatsapp-action" data-row-action="whatsapp" data-id="'+lead.id+'" aria-label="Écrire sur WhatsApp à '+esc(lead.name)+'"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></button><button class="icon-button" data-row-action="more" data-id="'+lead.id+'" aria-label="Autres actions pour '+esc(lead.name)+'">'+icon('ellipsis')+'</button></div></div>'+
      '<div class="lead-state-line">'+badge(lead.status)+badge(lead.paymentLabel)+window.PrototypeLeadDetails.score(lead.score,{amount:true})+'</div><div class="lead-reservation">'+icon('clock')+' Réservé le '+esc(date(lead.reserved))+(lead.hold?' <span>'+icon('lock')+' Place bloquée</span>':'')+'</div>'+
      (lead.familySize>1?'<details class="lead-family"'+(expanded.has(String(lead.id))?' open':'')+'><summary>'+icon('users')+' '+lead.familySize+' voyageurs liés '+icon('chevron-down')+'</summary><div>'+family(lead).filter(row=>row.id!==lead.id).map(row=>'<button data-lead="'+row.id+'" class="related-person"><span>'+esc(row.name)+'<small>'+(row.id===lead.familyRootId?'Référent':'Voyageur lié')+' · N° '+row.id+'</small></span>'+icon('arrow-up-right-from-square')+'</button>').join('')+'</div></details>':'')+'</article>'
    ).join(''):empty({title:trash?'La corbeille est vide':priority?'Personne à rappeler':'Aucun résultat',detail:priority?'Aucune demande en attente n’atteint le score choisi.':'Aucun lead ne correspond à cette recherche.',action:'clear-list-filters',label:'Effacer les filtres'});
    window.PrototypeWorkspace.update(rows,W.selected(),id=>openRecord(id),W.opened());chrome();
  }
  function syncReservationOptions(editor){
    syncSaveState();
    const booking=$('#record-content [data-activity-booking]');
    if(booking&&editor.draft?.pipeline==='activity'){window.PrototypeControls.release?.(booking);booking.innerHTML=activityBookingFields(editor.draft);window.PrototypeControls.enhance(booking);return;}
    const options=editor.options||{},draft=editor.draft;
    for(const name of ['trip','date','departure','singleStatus']){
      const input=$('#record-content [data-record-edit][name="'+name+'"]');if(!input)continue;
      const items=name==='trip'?keepChoice(options.trips||[],draft.trip):name==='departure'?keepChoice(options.departures||[],draft.departure):name==='singleStatus'?keepChoice(options.singleStatuses||singleStatuses,draft.singleStatus):[];
      window.PrototypeControls.updateLookup?.(input,{items,value:draft[name],departures:options.editions||[],includeUnavailable:editor.includeUnavailable,loading:editor.optionsLoading,error:editor.optionsError||'',disabled:editor.readOnly||editor.busy});
    }
  }
  const conflictValue=value=>Array.isArray(value)?value.map(row=>row&&typeof row==='object'?[row.label,row.email||[row.country_code,row.number].filter(Boolean).join(' '),row.whatsapp?'WhatsApp':row.primary?'Principal':''].filter(Boolean).join(' · '):String(row)).join(', '):value;
  async function loadHistory(key,{quiet=false}={}){
    const editor=editors.get(key);if(!editor)return;
    const signature=()=>JSON.stringify([editor.draft.history,editor.draft.historyError,editor.draft.duplicates,editor.draft.duplicatesCount,editor.draft.wallet,editor.draft.consents,editor.draft.identities,editor.draft.messageJournal,editor.draft.leadCount,editor.draft.lastLeadDate]);
    const previous=signature();
    try{const history=await data.contactHistory(editor.draft.id);if(editors.get(key)!==editor)return;editor.draft.history=history.leads;editor.draft.historyError='';editor.draft.duplicates=history.duplicates;editor.draft.wallet=history.wallet;editor.draft.consents=history.consents;editor.draft.identities=history.identities;editor.draft.messageJournal=history.messageJournal;editor.draft.duplicatesCount=history.duplicatesCount??history.duplicates?.length??0;editor.draft.leadCount=history.leadCount??history.leads.length;editor.draft.lastLeadDate=history.lastLeadDate||editor.draft.lastLeadDate;}
    catch(error){editor.draft.historyError=error.message;}
    if(W.selected()===key&&(!quiet||previous!==signature())){if(quiet&&interacting())W.defer();else renderRecord();}
  }
  // The pipeline's own enabled statuses, worded as the list's pipeline bar (#630).
  const bulkStatuses=()=>(config.bulkStatuses||statusChoices({pipeline}).map(choice=>({slug:choice.value,label:choice.label}))).filter(row=>row.slug!=='trash').map(row=>({slug:row.slug,label:pipeline==='product'?row.label:data.statuses[row.slug]||row.label}));
  const bulkMembers=(key,editor)=>[Number(key),...(editor.record.familyMembers||[]).map(member=>Number(member.id))];
  // A bulk write must not land under an open draft of the same lead or of its linked travellers.
  function bulkBlocked(ids){
    const wanted=new Set(ids.map(Number)),held=W.opened().filter(key=>{const editor=kindOf(key)==='lead'?editors.get(key):null;return !!editor&&bulkMembers(key,editor).some(id=>wanted.has(id))&&(editor.busy||editor.dirty()||moduleDirty(key)||moduleBusy(key));});
    return held.length?'Enregistrez ou annulez les modifications '+(held.length>1?'des fiches ':'de la fiche ')+held.map(key=>'#'+key).join(', ')+' avant cette action groupée.':'';
  }
  async function bulkSettled(ids){
    const wanted=new Set(ids.map(Number));
    window.PrototypeWorkspace.reload({reset:false}).catch(()=>{});data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});
    for(const key of [...W.opened()]){const editor=kindOf(key)==='lead'?editors.get(key):null;if(!editor||editor.busy||editor.dirty()||!bulkMembers(key,editor).some(id=>wanted.has(id)))continue;try{await editor.load();}catch(error){notify('Action enregistrée. Actualisation de la fiche #'+key+' impossible : '+error.message);}}
    chrome();
  }
  // The heading a lead and a contact share: the record's own save and cancel, its menu, then how to reach the person.
  function identity(record,{kind,line,between='',actions=[]}){
    return window.PrototypeRecords.head({avatar:{name:record.name},name:record.name,after:window.PrototypeLeadDetails.gender(record.gender),kind,states:[(record.trashed||record.raw?.post_status==='trash')&&{label:'Corbeille',tone:'red'},record.score?.priority&&{label:'À rappeler',tone:'green'}],
      line:[record.age==null?'':record.age+' ans',...line],id:record.id,between,
      edit:'<span class="workspace-edit-actions" data-record-save-actions hidden><button type="button" class="icon-button" data-action="save" aria-label="Enregistrer les modifications de la fiche" title="Enregistrer la fiche">'+icon('check')+'</button><button type="button" class="icon-button" data-action="cancel" aria-label="Annuler les modifications de la fiche" title="Annuler les modifications">'+icon('xmark')+'</button></span>',
      menu:'<button type="button" class="icon-button" data-action="more" aria-label="Autres actions" aria-haspopup="menu">'+icon('ellipsis')+'</button>',
      actions:[{label:'WhatsApp',iconClass:'fa-brands fa-whatsapp',primary:true,attrs:'data-action="whatsapp" aria-label="Écrire sur WhatsApp à '+esc(record.name||'ce contact')+'" title="Ouvrir la conversation WhatsApp"'},
        {label:record.phone||'Non renseigné',icon:'phone',attrs:'data-action="phone" aria-label="Copier le téléphone"'},
        {label:record.email||'Non renseigné',icon:'envelope',attrs:'data-action="email" aria-label="Écrire ou copier l’email" aria-haspopup="menu"'},...actions]});
  }
  function readonlyToggle(label,checked){
    return '<label class="field">'+label+'<span class="switch-field"><span>'+(checked==null?'—':checked?'Oui':'Non')+'</span><input class="crm-toggle" type="checkbox" role="switch" aria-label="'+label+'" '+(checked?'checked ':'')+'disabled title="Action en cours de raccordement"></span></label>';
  }
  function paymentCard(){return '<div data-next-payments></div>';}
  function keyValues(values){return '<dl class="identity-read workspace-facts">'+Object.entries(values||{}).filter(([,v])=>v!==null&&v!==''&&typeof v!=='object').map(([key,v])=>'<div><dt>'+esc(key.replaceAll('_',' '))+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>';}
  function additionalFields(lead){
    const labels={explicit_source:'Source déclarée',first_time:'Première fois chez Triplan',first_hike:'Première randonnée',people:'Participants',for:'Pour',date_start:'Date de début',date_end:'Date de fin',duration:'Durée',activity_type:'Type d’activité'};
    // YouVIP stays (#628) and Business requests (#629) edit their own fields in their own cards.
    return Object.entries(labels).filter(([key])=>(key!=='first_hike'||lead.isHikeDestination)&&!['people','for','date_start','date_end','duration','activity_type'].includes(key));
  }
  function additionalCard(lead){
    const editing=editingAdditional.has(W.selected()),values=lead.additional||{},fields=additionalFields(lead);
    const body=editing?'<div class="field-grid">'+fields.map(([key,label])=>{
      const value=values[key]||'',name='additional.'+key;
      if(['first_time','first_hike'].includes(key))return choices(label,name,value,[{value:'',label:'Non renseigné'},{value:'yes',label:'Oui'},{value:'no',label:'Non'}]);
      if(key==='activity_type')return choices(label,name,value,keepChoice((lead.activityTypeChoices||[]).map(value=>({value,label:value})),value));
      return inputField(label,name,value,key.startsWith('date_')?'date':key==='people'?'number':'text',key==='people'?'min="1" max="10000" step="1"':'maxlength="255"');
    }).join('')+'</div>':keyValues(Object.fromEntries(fields.map(([key,label])=>[label,['first_time','first_hike'].includes(key)?({yes:'Oui',no:'Non'}[values[key]]||'Non renseigné'):key.startsWith('date_')?date(values[key]):values[key]||'Non renseigné'])));
    return '<section class="card additional-card"><div class="card-heading"><h3>Données complémentaires</h3>'+blockActions('edit-additional','les données complémentaires',editing)+'</div>'+body+'</section>';
  }
  // How likely an open request is to be paid (#992), and why: every reason with its points.
  function scoreCard(lead){
    if(!lead.score)return '';
    const {score,points}=window.PrototypeLeadDetails;
    return '<section class="card score-card"><div class="card-heading"><h3>Score'+(lead.score.priority?' <span class="badge">À rappeler</span>':'')+'</h3><span class="score-value">'+score(lead.score,{amount:true})+'</span></div>'
      +'<dl class="score-reasons"><div><dt>Base</dt><dd>'+esc(lead.score.base)+'</dd></div>'+lead.score.reasons.map(reason=>'<div><dt>'+esc(reason.label)+'</dt><dd>'+points(reason.points)+'</dd></div>').join('')+'</dl></section>';
  }
  // Where the request came from (#706): readable origin, and the destinations and activities viewed with cookie consent.
  function originCard(lead){
    const rows=lead.origin?.rows||[],viewed=lead.origin?.viewed||[];
    if(!rows.length&&!viewed.length)return '';
    const pages=viewed.map(item=>safeHref(item.url)?'<a href="'+esc(safeHref(item.url))+'" target="_blank" rel="noopener">'+esc(item.title)+'</a>':esc(item.title)).join(', ');
    return '<section class="card origin-card"><div class="card-heading"><h3>Origine de la demande</h3></div><dl class="identity-read workspace-facts">'
      +rows.map(row=>'<div><dt>'+esc(row.label)+'</dt><dd>'+esc(row.value)+'</dd></div>').join('')
      +(viewed.length?'<div class="origin-viewed"><dt>Fiches consultées</dt><dd>'+pages+'</dd></div>':'')+'</dl></section>';
  }
  // B2C contacts show the status computed from their trips instead of the manual pipeline (#518).
  const clientStatus=record=>!!record.clientStats&&(record.types.includes('particulier')||!record.types.length&&record.contactType!=='entreprise');
  function contactOverview(record){
    const stats=record.clientStats,figures=stats?[['Réservations',stats.bookings],['Voyages',stats.trips],['Chiffre d’affaires',stats.revenue.toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD']]:[['Réservations',record.leadCount]];
    return '<dl class="contact-overview identity-read workspace-facts">'+[...figures,['Dernière réservation',record.lastLeadDate?date(record.lastLeadDate):'—'],['Doublons possibles',record.duplicatesCount],['Créé le',date(record.createdAt)],['Source',record.source]].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value==null||value===''?'—':value)+'</dd></div>').join('')+'</dl>';
  }
  function keepChoice(items,value,label=value){return items.some(item=>String(item.value)===String(value))?items:[...(value?[{value,label}]:[{value:'',label:'Choisir…'}]),...items];}
  /** Activity booking (#626): activity, date and option, like the classic panel; save_lead validates them. */
  function activityBookingFields(lead){
    const editor=currentEditor(),options=editor?.options||{},lock=!editor||editor.readOnly||editor.busy?' disabled':'';
    const activities=keepChoice(options.activities||[],lead.activityId==null?'':String(lead.activityId),lead.trip||'Activité actuelle'),choicesList=options.activityOptions||[];
    const option=choicesList.length||lead.option?choices('Option','option',lead.option,keepChoice(choicesList,lead.option),(choicesList.length?'required':'')+lock):'';
    const status=editor?.optionsLoading?'<p class="field-hint" role="status">Chargement des activités…</p>':editor?.optionsError?'<p class="field-hint" role="alert">'+esc(editor.optionsError)+'</p>':'';
    return '<div class="field-grid">'+choices('Activité','activityId',lead.activityId==null?'':String(lead.activityId),activities,'required'+lock)+inputField('Date','date',lead.date,'date','required'+lock)+option+(lead.departure?field('Lieu',lead.departure):'')+'</div>'+status;
  }
  /** Shop order (#627): server-priced product lines, delivery place and the trip it came from, as in the classic panel. */
  function productFields(lead){
    const lines=lead.productLines||[],thumb=line=>line.image&&safeHref(line.image)?'<img src="'+esc(safeHref(line.image))+'" alt="" width="32" height="32" loading="lazy">':'<span class="product-line-thumb" aria-hidden="true">'+icon('bag-shopping')+'</span>';
    const name=line=>line.url&&safeHref(line.url)?'<a href="'+esc(safeHref(line.url))+'" target="_blank" rel="noopener">'+esc(line.title||'Produit')+'</a>':esc(line.title||'Produit');
    const table=lines.length?'<table class="product-lines"><caption class="sr-only">Produits commandés</caption><thead><tr><th scope="col">Produit</th><th scope="col">Prix</th><th scope="col">Qté</th><th scope="col">Total</th></tr></thead><tbody>'
      +lines.map(line=>'<tr><td><span class="product-line-name">'+thumb(line)+name(line)+'</span></td><td>'+money(line.unitPrice)+'</td><td>'+esc(line.quantity??'—')+'</td><td>'+money(line.total)+'</td></tr>').join('')
      +'</tbody><tfoot><tr><th scope="row" colspan="3">Total</th><td>'+money(lead.productsTotal)+'</td></tr></tfoot></table>':'<p class="field-hint">Aucun produit enregistré sur cette commande.</p>';
    const trip=lead.relatedTripLeadId?'<button type="button" class="button compact" data-lead="'+Number(lead.relatedTripLeadId)+'">'+icon('suitcase-rolling')+'Voir le voyage</button>':'';
    return table+'<h4 class="record-subheading">Livraison</h4><div class="field-grid">'+field('Ville',lead.deliveryCity)+field('Adresse',lead.deliveryAddress)+'</div>'+trip;
  }
  // A YouVIP or Business request opens or creates its private trip (#512).
  const privateTripButton=lead=>{const type=({vip:['YouVIP','gem'],business:['Business','briefcase']})[lead.pipeline];return type&&config.creationTypes?.edition?'<button type="button" class="button compact" data-private-trip="'+Number(lead.id)+'" title="Créer le voyage '+type[0]+', ou l’ouvrir s’il existe déjà">'+icon(type[1])+'Voyage '+type[0]+'</button>':'';};
  // « Même expérience que » (#1442): its own block (lead-trip-link.js), read and written apart from the request's save.
  const tripLink='<div class="trip-link" data-next-trip-link></div>';
  /** YouVIP « Détails du séjour » (#628), as in the classic panel: destination and dates editable, saved as lead data. */
  function stayFields(lead){
    const editing=editingStay.has(W.selected()),values=lead.additional||{};
    const editable=[['city','Destination souhaitée','text'],['date_start','Date de départ','date'],['date_end','Date de retour','date'],['for','Pour','text'],['people','Nombre de personnes','number']];
    const body=editing?'<div class="field-grid">'+editable.map(([key,label,type])=>inputField(label,'additional.'+key,values[key]||'',type,type==='number'?'min="1" max="10000" step="1"':type==='text'?'maxlength="255"':'')).join('')+field('Type de séjour',lead.tripType)+'</div>'
      :'<div class="field-grid">'+field('Destination souhaitée',values.city)+field('Type de séjour',lead.tripType)+field('Pour',values.for)+field('Nombre de personnes',values.people)+field('Date de départ',values.date_start?date(values.date_start):'')+field('Date de retour',values.date_end?date(values.date_end):'')+'</div>';
    return body+tripLink+(lead.subject?'<div class="field stay-subject"><span>Sujet</span><span class="value-field">'+esc(lead.subject)+'</span></div>':'')+privateTripButton(lead);
  }
  /** Business « Demande » (#629), as the classic panel's « Demande initiale »: the request and its four editable fields. */
  function requestFields(lead){
    const editing=editingStay.has(W.selected()),values=lead.additional||{};
    const context=field('Organisation',lead.organisation)+field('Demande reçue le',lead.orderedAt?String(lead.orderedAt).slice(0,16):'');
    const body=editing?'<div class="field-grid">'+context+choices('Type d’activité','additional.activity_type',values.activity_type||'',keepChoice([{value:'',label:'Non renseigné'},...(lead.activityTypeChoices||[]).map(value=>({value,label:value}))],values.activity_type||''))
        +inputField('Nombre de participants','additional.people',values.people||'','number','min="1" max="10000" step="1"')+inputField('Durée','additional.duration',values.duration||'','text','maxlength="100" placeholder="Ex. : demi-journée, 2 jours"')
        +inputField('Date prévue','additional.date_start',values.date_start||'','date')+'</div>'
      :'<div class="field-grid">'+context+field('Type d’activité',values.activity_type)+field('Nombre de participants',values.people)+field('Durée',values.duration)+field('Date prévue',values.date_start?date(values.date_start):'')+'</div>';
    return body+tripLink+(lead.clientNote?'<div class="note-entry business-request">'+esc(lead.clientNote)+'<small>Message de la demande</small></div>':'')+privateTripButton(lead);
  }
  function reservationFields(lead){
    const editor=currentEditor(),options=editor?.options||{},group=lead.pipeline==='group';
    if(lead.pipeline==='product')return productFields(lead);
    if(lead.pipeline==='activity')return '<div data-activity-booking>'+activityBookingFields(lead)+'</div>';
    if(lead.pipeline==='vip')return stayFields(lead);
    if(lead.pipeline==='business')return requestFields(lead);
    if(!group)return '<div class="field-grid">'+field('Voyage',lead.trip)+field('Date de départ',date(lead.date))+field('Lieu de départ',lead.departure)+'</div>';
    const trips=keepChoice(options.trips||[],lead.trip),departures=keepChoice(options.departures||[],lead.departure);
    const lookup=' data-reservation-lookup data-include-unavailable="'+Boolean(editor?.includeUnavailable)+'" data-lookup-loading="'+Boolean(editor?.optionsLoading)+'"';
    const dateField=inputField('Date de départ','date',lead.date,'date','data-calendar'+lookup+(group?' data-departures="'+esc(JSON.stringify(options.editions||[]))+'"':'')+' required');
    return '<div class="field-grid">'+choices('Voyage','trip',lead.trip,trips,'required'+lookup)+dateField+choices('Lieu de départ','departure',lead.departure,departures)+(group?choices('Chambre single','singleStatus',lead.singleStatus,options.singleStatuses||singleStatuses):'')+'</div>';
  }
  function seatControl(lead){
    const editor=currentEditor(),allowed=!editor?.readOnly&&!editor?.dirty()&&!editor?.busy&&(lead.hold||lead.canBlock);
    return '<label class="field">Place bloquée<span class="switch-field"><span>'+(lead.hold==null?'—':lead.hold?'Oui':'Non')+'</span><input class="crm-toggle" type="checkbox" role="switch" data-seat-block aria-label="Place bloquée" '+(lead.hold?'checked ':'')+(allowed?'':'disabled')+'></span></label>';
  }
  async function setSeatBlock(active,key=W.selected()){
    const editor=editors.get(key);if(!editor)return;
    try{const saved=await editor.write('setSeatBlock',!!active);records.set(key,{...saved,detailsLoaded:true});if(W.selected()===key)renderRecord();window.PrototypeWorkspace.reload({reset:false});notify(saved.saveMessage||'Blocage de place mis à jour');}
    catch(error){notify(error.message);if(W.selected()===key)renderRecord();}
  }
  // The shop order bought with this trip, as the classic panel's cart chip (#632).
  function orderLink(lead){
    if(lead.pipeline!=='group'||!(lead.relatedProductLeadId>0))return '';
    const count=lead.relatedProductCount>0?lead.relatedProductCount:0;
    return '<button type="button" class="button soft" data-lead="'+Number(lead.relatedProductLeadId)+'" aria-label="Voir la commande boutique'+(count?' ('+count+' produit'+(count>1?'s':'')+')':'')+'">'+icon('cart-shopping')+' Voir la commande'+(count?' <span class="count" aria-hidden="true">'+count+'</span>':'')+'</button>';
  }
  // Coupon and WhatsApp group blocks (#632); the modules load and write their own state.
  function leadExtras(lead){
    if(lead.trashed)return '';
    return (['group','activity'].includes(lead.pipeline)&&lead.loyalty?'<section class="card" data-next-coupon></section>':'')
      +(lead.pipeline==='group'&&config.canManageRecords===true?'<section class="card" data-next-wa-group></section>':'');
  }
  function renderLead(lead){
    const related=lead.familySize>1?'<div class="related-leads" aria-label="Voyageurs liés">'+family(lead).map(row=>'<button class="related-person" data-lead="'+row.id+'" aria-current="'+(W.selected()===row.id)+'"><span class="avatar small">'+esc(initials(row.name))+'</span><span>'+esc(row.name)+'<small> · '+(row.id===lead.familyRootId?'Référent':'Voyageur lié')+'</small></span></button>').join('')+'</div>':'';
    return '<section class="card identity-card">'+'<div data-next-actions hidden></div>'+identity(lead,{kind:'Lead',line:[lead.trip,lead.familySize>1&&lead.familySize+' voyageurs liés'],between:related,
        actions:[{label:'Contact',out:true,attrs:'data-action="contact"',disabled:!lead.contactId},orderLink(lead),config.canManageRecords===true&&window.TriplanNextLeadLinks?.available(lead)&&'<div data-next-lead-links></div>']})+
      '<ol class="journey" aria-label="Événements de la réservation"><li><strong>Réservation</strong><span>'+esc(date(lead.reserved))+'</span></li><li'+(lead.paymentSlug==='paid'?'':' class="upcoming"')+'><strong>Paiement</strong><span>'+esc(lead.paymentLabel||'—')+'</span></li>'+(lead.pipeline==='business'?'<li class="upcoming"><strong>Date prévue</strong><span>'+esc(lead.additional?.date_start?date(lead.additional.date_start):'—')+'</span></li>':lead.pipeline==='product'?'<li class="'+(lead.statusSlug==='delivered'?'':'upcoming')+'"><strong>Livraison</strong><span>'+(lead.statusSlug==='delivered'?'Livrée':'À livrer')+'</span></li>':'<li class="upcoming"><strong>Départ prévu</strong><span>'+esc(date(lead.date))+'</span></li>')+'<li class="upcoming"><strong>Évaluation</strong><span>'+esc(lead.evaluationStatus||'—')+'</span></li></ol>'+
      '<div class="status-fields'+(lead.statusSlug==='past_trip'?'':' without-evaluation')+'">'+choices('Statut','statusSlug',lead.statusSlug,keepChoice(statusChoices(lead),lead.statusSlug,lead.status))+'<div class="field">Paiement<span class="value-field">'+badge(lead.paymentLabel)+'</span></div>'+seatControl(lead)+toggle('Liste noire','blacklisted',lead.blacklisted)+(lead.statusSlug==='past_trip'?'<div class="field"><span>Évaluation</span><span class="value-field evaluation-value">'+esc(lead.evaluationStatus||'En attente du client')+'</span></div>':'')+'</div>'+(lead.blacklisted?inputField('Motif de mise en liste noire','blacklistReason',lead.blacklistReason,'text','required'):'')+(lead.statusSlug==='canceled'?inputField('Motif d’annulation','cancelationReason',lead.cancelationReason,'text','required'):'')+'</section>'+
      '<div class="detail-grid lead-details"><div class="detail-column">'+card(lead.pipeline==='product'?'Commande':lead.pipeline==='vip'?'Détails du séjour':lead.pipeline==='business'?'Demande':'Réservation',reservationFields(lead),['vip','business'].includes(lead.pipeline)?blockActions('edit-stay',lead.pipeline==='vip'?'les détails du séjour':'la demande',editingStay.has(W.selected())):'<span class="workspace-edit-actions" data-reservation-actions hidden><button type="button" class="icon-button" data-action="save-reservation" aria-label="Enregistrer la réservation" title="Enregistrer la réservation">'+icon('check')+'</button><button type="button" class="icon-button" data-action="cancel-reservation" aria-label="Annuler les modifications de la réservation" title="Annuler la réservation modifiée">'+icon('xmark')+'</button></span>'+(lead.pipeline==='product'?'':lead.pipeline==='activity'?(lead.activityUrl&&safeHref(lead.activityUrl)?'<a class="icon-button" href="'+esc(safeHref(lead.activityUrl))+'" target="_blank" rel="noopener" aria-label="Voir la page de l’activité" title="Voir la page de l’activité">'+icon('arrow-up-right-from-square')+'</a>':''):'<button class="icon-button" data-action="trip" aria-label="Ouvrir l’édition">'+icon('arrow-up-right-from-square')+'</button>'))+
      paymentCard(lead)+scoreCard(lead)+(lead.pipeline==='business'?(lead.note?'<section class="card lead-notes"><div class="card-heading"><h3>Notes</h3></div><details class="previous-notes"><summary>Notes internes précédentes</summary><div class="note-entry">'+esc(lead.note)+'</div></details></section>':''):'<section class="card lead-notes"><div class="card-heading"><h3>Notes</h3></div>'+(lead.clientNote?'<div class="note-entry">'+esc(lead.clientNote)+'<small>Note client</small></div>':'')+'<label class="field"><span class="sr-only">Note interne</span><textarea data-record-edit name="note" aria-label="Note interne" placeholder="Ajouter une note…" rows="2">'+esc(lead.note)+'</textarea></label></section>')+
      '</div><section class="card messages-card"><div class="card-heading"><h3>Messages <span class="count">'+(lead.messagesLoaded?lead.messages.length:'—')+'</span></h3><button class="icon-button" data-action="new-message" aria-label="Nouveau message" aria-haspopup="menu" title="Nouveau message">'+icon('pen-to-square')+'</button></div><label class="search">'+icon('magnifying-glass')+'<input id="message-search" type="search" placeholder="Rechercher un message…" aria-label="Rechercher un message" value="'+esc(messageSearch)+'"></label><div class="message-filters">'+['','WhatsApp','Email'].map(type=>'<button class="chip" data-channel="'+type+'" aria-pressed="'+(channel===type)+'">'+(type||'Tout')+' · '+lead.messages.filter(item=>!type||item.channel===type).length+'</button>').join('')+'</div><div id="messages"></div></section></div>'+
      '<section data-next-linked-contact></section>'+additionalCard(lead)+originCard(lead)+leadExtras(lead)+'<section data-next-comments'+(lead.pipeline==='business'?' data-comments-title="Commentaires internes" data-comments-hint="Visible uniquement par l’équipe."':'')+'></section>'+
      (lead.metadataRows?.length?'<details class="card contact-disclosure"><summary>Métadonnées '+icon('chevron-down')+'</summary>'+keyValues(lead.metadata)+'</details>':'');
  }
  function historyResults(record){
    if(!record.history)return empty({title:record.historyError?'Historique indisponible':'Chargement des réservations…',detail:record.historyError||'',action:record.historyError?'retry-history':null,label:'Réessayer',glyph:'clock-rotate-left'});
    const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
    const query=normalize(historySearches.get(W.selected())),matches=record.history.filter(row=>normalize([row.id,row.trip,row.status,date(row.date)].join(' ')).includes(query));
    if(!matches.length)return '<div role="status">'+empty({title:query?'Aucune réservation trouvée':'Aucune réservation',detail:'',glyph:'clock-rotate-left'})+'</div>';
    return '<span class="sr-only" role="status">'+matches.length+' réservation'+(matches.length===1?'':'s')+'</span><div class="contact-history-list">'+matches.map(row=>'<button class="history-lead" data-lead="'+row.id+'"><span class="history-symbol">'+icon('suitcase-rolling')+'</span><span><strong>'+esc(row.trip)+'</strong><small>N° '+row.id+' · Réservé le '+esc(date(row.date))+'</small></span>'+badge(row.status)+icon('arrow-up-right-from-square')+'</button>').join('')+'</div>';
  }
  function renderContact(record){
    const editing=editingIdentity.has(W.selected()),types=[['particulier','B2C'],['entreprise','B2B'],['prestataire','Prestataire']];
    const identityFields=editing?'<div class="field-grid" data-resize-group>'+inputField('Prénom','firstName',record.firstName,'text','required maxlength="80" autocomplete="given-name"')+inputField('Nom','lastName',record.lastName,'text','maxlength="80" autocomplete="family-name"')+inputField('Date de naissance','birthday',record.birthday,'date')+choices('Genre','genderCode',record.genderCode,[{value:'',label:'Non renseigné'},{value:'M',label:'Homme'},{value:'F',label:'Femme'}])+inputField('CIN','cin',record.cin)+inputField('Ville','city',record.city)+inputField('Adresse','address',record.address)+inputField('Code postal','zip',record.zip)+'</div>':'<dl class="identity-read compact-facts workspace-facts">'+[['Prénom',record.firstName],['Nom',record.lastName],['Date de naissance',date(record.birthday)],['Genre',record.gender],['CIN',record.cin],['Ville',record.city],['Adresse',record.address],['Code postal',record.zip]].map(([label,value])=>'<div><dt>'+label+'</dt><dd'+(label==='Genre'?' class="gender-indicator--'+(value==='Femme'?'female':value==='Homme'?'male':'unknown')+'"':'')+'>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';
    const history='<label class="search contact-history-search">'+icon('magnifying-glass')+'<input data-history-search type="search" placeholder="Rechercher une réservation…" aria-label="Rechercher dans l’historique des réservations" value="'+esc(historySearches.get(W.selected())||'')+'"></label><div data-contact-history-results>'+historyResults(record)+'</div>';
    return '<section class="card contact-identity">'+'<div data-next-actions hidden></div>'+identity(record,{kind:'Contact',line:[record.city]})+'<div class="contact-status">'+(clientStatus(record)?'<div class="field">Statut client<span class="value-field"><span class="status-cell '+esc(record.clientStats.status)+'">'+esc(record.clientStats.label)+'</span></span></div>':choices('Statut','statusSlug',record.statusSlug,keepChoice([{value:'new',label:'Nouveau'},{value:'interested',label:'Intéressé'},{value:'client',label:'Client'}],record.statusSlug,record.status)))+toggle('Liste noire','blacklisted',record.blacklisted)+'</div>'+(record.blacklisted?inputField('Motif de mise en liste noire','blacklistReason',record.blacklistReason,'text','required'):'')+'</section><div class="contact-grid"><div class="detail-column">'+
      card('Identité',identityFields,blockActions('edit-contact-identity','l’identité',editing),'identity')+'<section data-contact-channels data-contact-block="channels"></section>'+
      card('Notes et suivi','<div class="contact-notes">'+noteField('Préférences','preferredNote',record.preferredNote)+noteField('Note commerciale','commercialNote',record.commercialNote)+'</div>','','notes')+'</div><div class="detail-column">'+card('Vue d’ensemble',contactOverview(record),'','overview')+card('Segmentation et consentement','<fieldset class="contact-types"><legend class="sr-only">Types de contact</legend>'+types.map(([value,label])=>'<label><input type="checkbox" data-record-type value="'+value+'" '+(record.types.includes(value)?'checked':'')+'>'+label+'</label>').join('')+'</fieldset>'+(record.types.includes('entreprise')?'<div class="field-grid">'+inputField('Entreprise','company',record.company)+inputField('Fonction','position',record.position)+'</div>':'')+'<div class="contact-switches">'+toggle('Consentement marketing','marketing',record.marketing)+toggle('Email vérifié','verified',record.verified)+'</div>','','segment')+'</div></div>'+card('Historique des réservations',history,'','history')+'<section class="card" data-next-contact-messages data-contact-block="messages" hidden></section><section class="card" data-next-contact-consent data-contact-block="consents" hidden></section><section class="card" data-next-contact-identities data-contact-block="identities" hidden></section><section class="card" data-next-contact-loyalty data-contact-block="wallet" hidden></section><section class="card" data-next-contact-duplicates data-contact-block="duplicates" hidden></section><section data-next-comments data-contact-block="comments"></section>';
  }
  function renderMessages(){
    const lead=currentRecord(),host=$('#messages');if(!host||!lead)return;
    const matches=lead.messages.filter(item=>(!channel||item.channel===channel)&&item.title.toLocaleLowerCase().includes(messageSearch.toLocaleLowerCase()));
    host.innerHTML=matches.length?matches.map(item=>window.TriplanNextMessageTimeline.row(item,{recordId:lead.id})).join(''):empty({title:lead.messagesLoaded?'Aucun message trouvé':'Messages non chargés',detail:lead.messagesLoaded?'':'Le suivi sera raccordé dans ce module.',glyph:'envelope'});
  }
  // Writing to a client (#631): WhatsApp and email open the user's own apps, like the classic
  // panel's links; prepared messages reuse the record actions (confirmation, lease, message log).
  function whatsAppUrl(value){
    // Same rule as the classic mobile list: a local Moroccan number gets +212.
    const raw=String(value||'').trim();if(!raw||/[^+\d\s().-]/.test(raw))return '';
    let digits=raw.replace(/\D/g,'');if(digits.startsWith('00'))digits=digits.slice(2);else if(/^0[5-7]\d{8}$/.test(digits))digits='212'+digits.slice(1);
    return /^[1-9]\d{7,14}$/.test(digits)?'https://wa.me/'+digits:'';
  }
  function openWhatsApp(record){
    const url=whatsAppUrl(record?.phone);
    if(!url){notify(record?.phone?'Numéro non utilisable pour WhatsApp : '+record.phone:'Téléphone non renseigné');return;}
    window.open(url,'_blank','noopener,noreferrer');
  }
  function writeEmail(record){
    const email=String(record?.email||'').trim();if(!/^[^\s@<>"]+@[^\s@<>"]+$/.test(email)){notify('Email non renseigné');return;}
    const link=document.createElement('a');link.href='mailto:'+encodeURIComponent(email).replace(/%40/g,'@');link.click();
  }
  function emailMenu(trigger,record){
    if(!record?.email){notify('Email non renseigné');return;}
    window.PrototypeRecords.openMenu(trigger,[{action:'write',label:'Écrire un email',icon:'pen-to-square'},{action:'copy',label:'Copier l’email',icon:'copy'}],choice=>{if(choice==='write')writeEmail(record);else void copy(record.email,trigger);},{label:'Email '+record.email});
  }
  function messageMenu(trigger){
    const key=W.selected(),record=currentRecord(),actions=recordModules.get(key)?.controllers.actions;
    const prepared=(actions?.items()||[]).filter(group=>['email','whatsapp'].includes(group.action)&&group.children).flatMap(group=>group.children.map(item=>({...item,label:(group.action==='email'?'Email':'WhatsApp')+' · '+item.label,...(group.action==='email'?{icon:'paper-plane'}:{iconClass:'fa-brands fa-whatsapp'})})));
    const items=[{action:'write-email',label:'Écrire un email',icon:'envelope',disabled:!record?.email},{action:'write-whatsapp',label:'Écrire sur WhatsApp',iconClass:'fa-brands fa-whatsapp',disabled:!whatsAppUrl(record?.phone)},...prepared];
    window.PrototypeRecords.openMenu(trigger,items,choice=>{if(W.selected()!==key)return;if(choice==='write-email')writeEmail(record);else if(choice==='write-whatsapp')openWhatsApp(record);else void actions?.run(choice);},{label:'Nouveau message',heading:'Nouveau message'});
  }
  async function more(trigger,id=W.selected()){
    if(!recordModules.get(id)?.controllers.actions){await openRecord(String(id).replace('contact:',''),String(id).startsWith('contact:')?'contact':'lead');}
    const actions=recordModules.get(id)?.controllers.actions;
    if(actions)actions.open(trigger.isConnected?trigger:$('#record-content [data-action="more"]'));
  }
  function setPriority(on){priority=on;$('[data-action="priority"]')?.setAttribute('aria-pressed',String(on));}
  function clearFilters(){status='';payment='';trash=false;setPriority(false);window.TriplanPipelineDropdown.set($('[data-pipe-field="status"]'),'');window.TriplanPipelineDropdown.set($('[data-pipe-field="payment"]'),'');$('[data-action="trash"]').setAttribute('aria-pressed','false');window.PrototypeWorkspace.clearFilters();window.PrototypeWorkspace.reload({reset:true});}
  function mergeEditions(next){
    for(const row of next||[]){editionRows.set(Number(row.id),row);const key='edition:'+row.id;if(!editors.has(key))records.set(key,row);}
  }
  async function editionLoad(id){const row=await window.TriplanNextEditions.edition(Number(id));mergeEditions([row]);return row;}
  async function editionSaved(next){
    window.PrototypeEditionPage?.invalidate?.();
    mergeEditions(next);
    await Promise.allSettled((next||[]).map(row=>{const editor=editors.get('edition:'+row.id);return editor&&!editor.busy?editor.refresh():null;}));
    window.PrototypeEditionPage?.refresh();
    if(kindOf(W.selected())==='edition'){if(interacting()||moduleBusy(W.selected()))W.defer();else renderRecord();}
  }
  async function editionGuardedAction(id,callback,options){
    const key='edition:'+Number(id);let editor=editors.get(key),temporary=false;
    if(!editor){editor=attachEditor(key,editionRows.get(Number(id))||await editionLoad(id));temporary=true;await editor.load();}
    try{const result=await editor.runAction(callback,options);try{await editionSaved(result?.editions?.length?result.editions:[editor.record]);}catch(error){error.saved=true;error.uncertain=true;throw error;}return result;}
    finally{if(temporary&&!W.opened().includes(key)){await editor.release();if(editors.get(key)===editor)editors.delete(key);}}
  }
  async function editionSale(id,value){
    const api=window.TriplanNextEditions,context=await api.context(id,'status');
    if((context.value==='available')===value)return false;
    if(!await confirmAction(value?'Mettre cette édition en vente ?':'Retirer cette édition de la vente ?',value?'Elle sera proposée aux clients avec ses tarifs et places disponibles actuels.':'Les nouvelles réservations en ligne seront fermées. Les réservations existantes seront conservées.'))return false;
    return editionGuardedAction(id,claims=>api.save(id,'status',{value:value?'available':'unavailable',confirmed:true,version:context.version},{claims}));
  }
  async function editionFeatured(id,value){
    const api=window.TriplanNextEditions,context=await api.settingsContext(id);
    if(context.featured===value)return false;
    const previous=(context.affectedEditions||[]).map(row=>(row.title||'Édition n° '+row.id)+(row.date?' · '+date(row.date):'')).join(', ');
    const message=value?(previous?'Cette édition remplacera l’édition phare actuelle : '+previous+'.':'Cette édition sera mise en avant comme édition phare.'):'Cette édition ne sera plus mise en avant comme édition phare.';
    if(!await confirmAction(value?'Définir comme édition phare ?':'Retirer l’édition phare ?',message))return false;
    return editionGuardedAction(id,claims=>api.saveSettings(id,{featured:value},{version:context.version,claims}),{ids:value?context.affectedIds||[]:[]});
  }
  async function openLeadEdition(record){
    if(!record)return;
    try{
      // Sparse list rows may omit the relationship. Resolve that record without
      // changing its collection, filters, URL, or opening an unrelated page.
      const lead=record.editionId?record:await data.lead(Number(record.id));
      if(lead.editionId)await openRecord(lead.editionId,'edition');else notify('Aucune édition liée à cette réservation.');
    }catch(error){notify(error.message);}
  }
  function assetStyle(name){crmHost.loadStyle(name);}
  function ensureDestinations(){
    return destinationTask ||= (async()=>{assetStyle('destinations-workspace.css');assetStyle('destination-preview.css');assetStyle('destination-photos.css');assetStyle('media-crop.css');for(const name of ['destination-data.js','device-preview.js','destination-preview.js','media-crop.js','destination-photos.js','destination-editor.js','destination-catalogues.js','destination-videos.js','product-providers.js','destinations.js'])await editionScript(name);})().catch(error=>{destinationTask=null;throw error;});
  }
  function ensureBookingForms(){
    return bookingFormsTask ||= (async()=>{assetStyle('booking-forms.css');assetStyle('destination-preview.css');for(const name of ['device-preview.js','destination-preview.js','booking-form-builder.js','booking-forms-page.js'])await editionScript(name);})().catch(error=>{bookingFormsTask=null;throw error;});
  }
  async function openBookingForm(record,kind){
    if(!record)return;const key=kind+':'+record.id;
    try{await ensureBookingForms();window.CrmBookingFormBuilder.open({scope:kind,productType:'group_trip',id:record.id},{guardedAction:callback=>guardedAction(key,callback),reconcile:async()=>{const editor=editors.get(key);if(!editor)throw Error('Cette fiche est fermée.');await editor.load();if(editor.readOnly)throw Error(editor.error||'Reprenez la main avant de modifier ce formulaire.');},onSaved:async()=>{await editors.get(key)?.refresh();W.defer();notify('Formulaire enregistré');}});}
    catch(error){notify(error.message);}
  }
  // Activities (#643) reuse the destination record styles; the catalogue page owns its own list script.
  function ensureActivities(){
    return activityTask ||= (async()=>{assetStyle('destinations-workspace.css');assetStyle('activities-workspace.css');for(const name of ['activity-data.js','product-providers.js','activities.js','destinations.js','destination-editor.js','activity-editor.js'])await editionScript(name);})().catch(error=>{activityTask=null;throw error;});
  }
  function ensureActivityPage(){
    return activityPageTask ||= (async()=>{await ensureActivities();assetStyle('destination-page.css');await editionScript('activity-page.js');window.PrototypeActivityPage.mount({list:options=>window.TriplanNextActivities.list(options),open:id=>openRecord(id,'activity'),modal,notice:notify,onIdle:()=>{W.idle();}});})().catch(error=>{activityPageTask=null;throw error;});
  }
  // Providers (#645) reuse the destination record styles; the directory page owns its own list script.
  function ensureProviders(){
    return providerTask ||= (async()=>{for(const name of ['destinations-workspace.css','vendor/prestataires-workspace.css','vendor/prestataire-applicability.css','providers-workspace.css','user-phone.css','room-map.css'])assetStyle(name);
      for(const name of ['provider-data.js','room-map.js','providers.js','user-phone.js','vendor/prestataire-pricing.js','vendor/prestataire-applicability.js','provider-editor.js'])await editionScript(name);})().catch(error=>{providerTask=null;throw error;});
  }
  function ensureProviderPage(){
    return providerPageTask ||= (async()=>{await ensureProviders();assetStyle('destination-page.css');await editionScript('provider-page.js');window.PrototypeProviderPage.mount({list:options=>window.TriplanNextProviders.list(options),open:id=>openRecord(id,'provider'),modal,notice:notify,onView:view=>prestatairesView?.(view),onIdle:()=>{W.idle();}});})().catch(error=>{providerPageTask=null;throw error;});
  }
  function ensureDestinationPage(){
    return destinationPageTask ||= (async()=>{await ensureDestinations();assetStyle('destination-page.css');await editionScript('destination-page.js');window.PrototypeDestinationPage.mount({open:id=>openRecord(id,'destination'),modal,notice:notify,confirm:confirmAction,visibility:destinationVisibility,blocked:destinationBulkBlocked,videos:library=>recordModules.forEach(modules=>void modules.controllers.destination?.videos?.(library)),onIdle:()=>{W.idle();}});})().catch(error=>{destinationPageTask=null;throw error;});
  }
  // #644: a destination written from the list, under its lease: the open record's session, or a temporary one.
  async function destinationGuardedAction(id,callback){
    const key='destination:'+Number(id);let editor=editors.get(key),temporary=false;
    if(!editor){editor=attachEditor(key,await window.TriplanNextDestinations.destination(id));temporary=true;await editor.load();}
    try{return await editor.runAction(claims=>callback(claims,editor.record),{refresh:!temporary});}
    finally{if(temporary&&!W.opened().includes(key)){await editor.release();if(editors.get(key)===editor)editors.delete(key);}}
  }
  // The classic rules (DestinationVisibility): public, or hidden with a draft kept as a draft.
  function destinationVisibility(id,publish){
    return destinationGuardedAction(id,(claims,record)=>{
      if(record.status==='trash'||record.canPublish!==true)throw Error('La visibilité de cette destination ne peut pas être modifiée.');
      const status=publish?'publish':record.status==='draft'?'draft':'private';
      return status===record.status?record:window.TriplanNextDestinations.saveSection(id,'publication',{status},{version:record.version,claims});
    });
  }
  function destinationBulkBlocked(ids){
    const held=ids.map(id=>'destination:'+Number(id)).filter(key=>W.opened().includes(key)&&(moduleDirty(key)||moduleBusy(key)||editors.get(key)?.busy));
    return held.length?'Enregistrez ou annulez les modifications '+(held.length>1?'des destinations ':'de la destination ')+held.map(key=>'#'+idOf(key)).join(', ')+' avant de changer leur visibilité.':'';
  }
  function ensureEvaluations(){
    return evaluationTask ||= (async()=>{assetStyle('evaluations.css');for(const name of ['evaluation-data.js','evaluations.js','evaluations-page.js'])await editionScript(name);window.PrototypeEvaluationPage.mount({open:id=>openRecord(id,'evaluation'),modal,notice:notify});})().catch(error=>{evaluationTask=null;throw error;});
  }
  // « Favoris clients » (#923): contacts and leads open in the record tabs of this page.
  function ensureWishlists(){
    return wishlistsTask ||= (async()=>{assetStyle('wishlists.css');await editionScript('wishlist-page.js');window.PrototypeWishlistPage.mount({openContact:id=>openRecord(id,'contact'),openLead:id=>openRecord(id),modal,notice:notify});})().catch(error=>{wishlistsTask=null;throw error;});
  }
  // « Newsletter » (#633): the classic cold-lead list; no record opens from it.
  function ensureNewsletter(){
    return newsletterTask ||= (async()=>{assetStyle('newsletter.css');await editionScript('newsletter-page.js');window.PrototypeNewsletterPage.mount({modal,notice:notify});})().catch(error=>{newsletterTask=null;throw error;});
  }
  // « Demandes de blacklist » (#634): clients open their contact and the edition its record. An approval bumps the
  // contacts' revisions; an open contact picks it up on the lease heartbeat, which reads the lease before the record.
  function ensureBlacklistRequests(){
    return blacklistTask ||= (async()=>{assetStyle('blacklist-requests.css');await editionScript('blacklist-requests-page.js');window.PrototypeBlacklistRequestsPage.mount({openContact:id=>openRecord(id,'contact'),openEdition:id=>openRecord(id,'edition'),modal,notice:notify});})().catch(error=>{blacklistTask=null;throw error;});
  }
  // « Évaluations équipe » (#648): the member opens the evaluation's record, the edition its record. The list's reread
  // keeps the open evaluations current, except one being edited or saved.
  function ensureTeamEvaluations(){
    return teamEvaluationsTask ||= (async()=>{assetStyle('team-evaluations.css');for(const name of ['team-evaluations-data.js','team-evaluations.js','team-evaluations-page.js'])await editionScript(name);
      window.PrototypeTeamEvaluationsPage?.mount({open:id=>openRecord(id,'team-evaluation'),openEdition:id=>openRecord(id,'edition'),remind:remindTeamEvaluation,listed:teamEvaluationsListed,
        removed:id=>{const key=crmHost.keyOf(id,'team-evaluation');if(W.opened().includes(key))closeRecord(key,true);},modal,notice:notify});})().catch(error=>{teamEvaluationsTask=null;throw error;});
  }
  function teamEvaluationsListed(list){
    let changed=false;
    for(const [key,entry] of recordModules){
      if(kindOf(key)!=='team-evaluation')continue;const fresh=list.find(row=>row.id===idOf(key)),controller=entry.controllers['team-evaluation'];
      if(!fresh||controller?.hasDraft?.()||controller?.busy?.())continue;const old=records.get(key);
      if(old?.version!==fresh.version||old?.canModerate!==fresh.canModerate){records.set(key,fresh);changed=true;}controller?.sync(fresh,{fresh:true});
    }
    if(changed)chrome();
  }
  // « Mes évaluations » (#649): the anonymous rows open a read-only record. Each reread of the list refreshes the open
  // records and closes those no longer listed (assignment removed), as the classic page's fresh detail read did.
  function ensureMyEvaluations(){
    return myEvaluationsTask ||= (async()=>{assetStyle('evaluations.css');assetStyle('my-evaluations.css');for(const name of ['my-evaluations-data.js','my-evaluations.js','my-evaluations-page.js'])await editionScript(name);
      window.PrototypeMyEvaluationsPage?.mount({open:key=>openRecord(key,'my-evaluation'),listed:myEvaluationsListed,modal,notice:notify});})().catch(error=>{myEvaluationsTask=null;throw error;});
  }
  // « Fidélité » (#652): a contact opens its record; a cancellation on the page reads that record's wallet again.
  function ensureLoyalty(){
    return loyaltyTask ||= (async()=>{assetStyle('loyalty-page.css');for(const name of ['loyalty-data.js','loyalty-page.js'])await editionScript(name);
      window.PrototypeLoyaltyPage?.mount({open:id=>openRecord(id,'contact'),changed:id=>{const key=crmHost.keyOf(id,'contact');if(W.opened().includes(key))void loadHistory(key,{quiet:true});},view:config.route.query?.tab,modal,notice:notify});})().catch(error=>{loyaltyTask=null;throw error;});
  }
  // « Codes promo » (#653): a code opens its record; the list's reread keeps the open codes current, except one being
  // edited or saved, and a change in a record or the list updates the other.
  function ensureTravelPromotions(){
    return travelPromotionsTask ||= (async()=>{assetStyle('travel-promotions.css');for(const name of ['travel-promotions-data.js','travel-promotions.js','travel-promotions-page.js'])await editionScript(name);
      window.PrototypeTravelPromotionsPage?.mount({open:id=>openRecord(id,'promotion'),listed:travelPromotionsListed,changed:fresh=>travelPromotionsListed([fresh]),modal,notice:notify});})().catch(error=>{travelPromotionsTask=null;throw error;});
  }
  // « Boutique » (#654): the classic tabs; a tab chosen on the page moves the address and the menu entry with it. A
  // catalogue product or a promotion opens its record; the page's reread keeps the open ones current, except one being edited.
  function ensureCommerce(){
    return commerceTask ||= (async()=>{assetStyle('commerce.css');for(const name of ['commerce-data.js','commerce-product.js','commerce-discount.js','commerce-page.js'])await editionScript(name);
      window.PrototypeCommercePage?.mount({tab:config.route.query?.tab,modal,notice:notify,open:(id,kind='product')=>openRecord(id,kind==='discount'?'discount':'product'),listed:commerceListed,
        tabChanged:tab=>{config.route.query={...(config.route.query||{}),tab};W.activeNav();}});})().catch(error=>{commerceTask=null;throw error;});
  }
  // « Emails » (#657): the classic centre's views; a view chosen on the page moves the address (?view=) with it.
  function ensureEmails(){
    return emailsTask ||= (async()=>{assetStyle('emails.css');await editionScript('emails-templates.js');await editionScript('emails-layouts.js');await editionScript('emails-page.js');
      window.PrototypeEmailsPage?.mount({view:config.route.query?.view,query:config.route.query||{},modal,notice:notify,viewChanged:view=>{config.route.query={...(config.route.query||{}),view};}});})().catch(error=>{emailsTask=null;throw error;});
  }
  // « WhatsApp » (#658): the classic page's journal; a view chosen on the page moves the address (?view=) with it.
  function ensureWhatsApp(){
    return whatsappTask ||= (async()=>{assetStyle('whatsapp.css');await editionScript('whatsapp-page.js');
      window.PrototypeWhatsAppPage?.mount({view:config.route.query?.view,modal,notice:notify,viewChanged:view=>{config.route.query={...(config.route.query||{}),view};}});})().catch(error=>{whatsappTask=null;throw error;});
  }
  // « Marketing › Modèles WhatsApp » (#966): the account's templates as Meta holds them.
  function ensureWaTemplates(){
    return waTemplatesTask ||= (async()=>{assetStyle('whatsapp-templates.css');await editionScript('whatsapp-templates-page.js');window.PrototypeWhatsAppTemplatesPage?.mount({modal,notice:notify});})().catch(error=>{waTemplatesTask=null;throw error;});
  }
  function commerceListed(list){
    let changed=false;
    for(const [key,entry] of recordModules){
      const kind=kindOf(key);if(kind!=='product'&&kind!=='discount')continue;const fresh=list.find(row=>row.kind===kind&&row.id===idOf(key)),controller=entry.controllers[kind];
      if(!fresh||controller?.hasDraft?.()||controller?.busy?.())continue;
      if(records.get(key)?.version!==fresh.version){records.set(key,fresh);changed=true;}controller?.sync(fresh,{fresh:true});
    }
    if(changed)chrome();
  }
  async function refreshCommerce(id,kind='product'){
    if(await window.PrototypeCommercePage?.reload({quiet:false}))return;
    commerceListed([await (kind==='discount'?window.TriplanNextCommerce.getDiscount(id):window.TriplanNextCommerce.get(id))]);
  }
  function travelPromotionsListed(list){
    let changed=false;
    for(const [key,entry] of recordModules){
      if(kindOf(key)!=='promotion')continue;const fresh=list.find(row=>row.id===idOf(key)),controller=entry.controllers.promotion;
      if(!fresh||controller?.hasDraft?.()||controller?.busy?.())continue;
      if(records.get(key)?.version!==fresh.version){records.set(key,fresh);changed=true;}controller?.sync(fresh,{fresh:true});
    }
    if(changed)chrome();
  }
  async function refreshTravelPromotions(){
    if(await window.PrototypeTravelPromotionsPage?.reload({quiet:false}))return;
    travelPromotionsListed((await window.TriplanNextTravelPromotions.list()).records);
  }
  function myEvaluationsListed(list){
    let changed=false,gone=false;
    for(const key of [...W.opened()]){
      if(kindOf(key)!=='my-evaluation'||!records.get(key)?.detailsLoaded)continue;const fresh=list.find(row=>row.key===idOf(key));
      if(!fresh){closeRecord(key,true);gone=true;continue;}
      if(JSON.stringify(records.get(key))!==JSON.stringify(fresh)){records.set(key,fresh);changed=true;if(W.selected()===key)renderRecord();}
    }
    if(gone)notify('Une évaluation n’est plus disponible : son onglet est fermé.');
    if(changed)chrome();
  }
  // « Rappel WhatsApp » is the edition's team evaluation resend (#642) limited to the member: the same signed preview,
  // then one confirmed send. Its module loads on first use; a send reads the list again for the WhatsApp state.
  async function remindTeamEvaluation(row){
    for(const name of ['edition-data.js','edition-record-actions.js'])await editionScript(name);
    if(await window.TriplanNextEditionRecordActions.resendEvaluation(row.edition_id,{notify,member:row.user_id}))await window.PrototypeTeamEvaluationsPage?.reload({quiet:false});
  }
  function ensureContacts(){
    return contactsTask ||= (async()=>{assetStyle('contacts.css');await editionScript('contact-segments.js');await editionScript('contacts-page.js');window.PrototypeContactsPage.mount({open:id=>openRecord(id,'contact'),modal,notice:notify});})().catch(error=>{contactsTask=null;throw error;});
  }
  // An edition bulk action (#640) waits for open editions to be saved or discarded, like the lead bar.
  function editionBulkBlocked(ids){
    const held=ids.map(Number).filter(id=>{const key='edition:'+id,editor=editors.get(key);return !!editor&&(editor.busy||editor.dirty()||moduleDirty(key)||editionHeaderPending.has(id)||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.busy?.()||controller?.hasDraft?.()));});
    return held.length?'Enregistrez ou annulez les modifications '+(held.length>1?'des éditions ':'de l’édition ')+held.map(id=>'#'+id).join(', ')+' avant cette action groupée.':'';
  }
  // « Renvoyer l’évaluation équipe », « Dupliquer » and « Annuler l’édition » (#642), from the record's « Autres actions ».
  // Their module loads on first use.
  async function editionRecordAction(id,action,key){
    await editionScript('edition-record-actions.js');const actions=window.TriplanNextEditionRecordActions;
    if(action==='duplicate'){const result=await actions.duplicate(id,{returnFocus:document.activeElement});if(result){await openRecord(Number(result.id),'edition');void refreshEditions({quiet:true});}return;}
    try{
      // The resend writes the members' evaluations, not the edition: no lease, and unsaved changes stay in the record.
      if(action==='evaluation-resend'){await actions.resendEvaluation(id,{notify});return;}
      if(moduleDirty(key))throw Error('Enregistrez ou annulez les modifications de cette fiche avant d’annuler l’édition.');
      if(await actions.cancel(id,{guardedAction:editionGuardedAction,notify}))await refreshEditions({quiet:true});
    }finally{
      // The record is drawn again before the dialog opens, so the dialog's opener is gone: focus the new « Autres actions ».
      const active=document.activeElement;if(W.selected()===key&&(!active||active===document.body))$('#record-content [data-context-header]')?.focus({preventScroll:true});
    }
  }
  async function editionTrash(id,restore=false){
    const api=window.TriplanNextEditions,context=await api.trashContext(id);
    return editionGuardedAction(id,claims=>api.trash(id,{version:context.version,restore,claims}));
  }
  function ensureEditions(){
    return editionTask ||= (async()=>{
      for(const name of ['editions-workspace.css','edition-calendar.css'])assetStyle(name);
      for(const name of ['edition-data.js','editions.js','edition-editor.js','edition-bulk-actions.js','edition-page.js','edition-settings.js','edition-whatsapp-group.js','edition-field-programme.js','edition-field-payments.js','edition-field-activities.js','edition-field-expenses.js','edition-field-calls.js','edition-field-bilan.js','edition-rooms.js','edition-placement.js','edition-rooming.js'])await editionScript(name);
      const api=window.TriplanNextEditions;
      window.PrototypeEditionPage.mount({
        records:()=>[...editionRows.values()],get:id=>editionRows.get(Number(id)),list:options=>api.list(options),merge:mergeEditions,
        load:editionLoad,open:id=>openRecord(id,'edition'),modal,notice:notify,confirm:confirmAction,guardedAction:editionGuardedAction,
        canEdit:id=>{const session=editors.get('edition:'+id);return !!session&&!session.readOnly&&!session.busy&&session.record.canEdit===true;},
        reconcile:async id=>{const session=editors.get('edition:'+id);if(!session)throw Error('Cette fiche est fermée.');await session.load();if(session.readOnly)throw Error(session.error||'Reprenez la main avant de modifier.');},
        request:(...args)=>api.request(...args),drivers:id=>api.drivers(id),publish:(...args)=>api.publish(...args),onSaved:editionSaved,
        createLookup:options=>api.createLookup(options),create:(payload,options)=>api.create(payload,options),canCreate:config.canCreateEditions===true,
        setSale:editionSale,trash:id=>editionTrash(id),restore:id=>editionTrash(id,true),blocked:editionBulkBlocked,
        onIdle:()=>{W.idle();}
      });
    })().catch(error=>{editionTask=null;throw error;});
  }
  async function refreshEditions(options){await ensureEditions();if(editionPage)return window.PrototypeEditionPage.reload(options);}
  async function loadTravelers(id){
    if(!id||travelerStates.get(id)?.travelersLoading)return;
    const state={...(travelerStates.get(id)||{}),travelersLoading:true,travelersError:''};travelerStates.set(id,state);
    const display=()=>{if(W.selected()!=='edition:'+id)return;const host=$('[data-edition-travelers]');if(host)host.innerHTML=window.PrototypeEditions.travelers(state.travelers,{loading:state.travelersLoading,error:state.travelersError});};display();
    try{const result=await window.TriplanNextEditions.travelers(id);state.travelers=result.leads;}
    catch(error){state.travelersError=error.message;}
    finally{state.travelersLoading=false;display();}
  }
  async function editionDialog(id,type){
    try{await ensureEditions();await window.TriplanNextEditionSettings.open(id,type,{data:window.TriplanNextEditions,guardedAction:editionGuardedAction,onSaved:editionSaved,notify,confirm:confirmAction,reconcile:async id=>{const editor=editors.get('edition:'+id);if(editor){await editor.load();if(editor.readOnly)throw Error(editor.error||'Reprenez la main avant de modifier.');}else await editionLoad(id);}});}
    catch(error){notify(error.message);}
  }
  async function openPrivateTrip(leadId,button){
    if(button.disabled)return;button.disabled=true;
    try{await ensureEditions();const result=await window.TriplanNextEditions.privateDefaults(leadId);
      if(Number(result.trip)>0){await openRecord(Number(result.trip),'edition');return;}
      await window.CrmCreate.open('edition',{defaults:{kind:result.kind,...result.defaults},returnFocus:button,onCreated:async created=>{await openRecord(Number(created.id),'edition');}});
    }catch(error){notify(error.message);}finally{if(button.isConnected)button.disabled=false;}
  }
  const editionSettings=id=>editionDialog(id,'settings'),editionWhatsApp=id=>editionDialog(id,'whatsapp');
  function editInput(target){
    const editor=currentEditor();if(!editor)return;
    if(target.hasAttribute('data-record-type')){editor.set('types',[...$('#record-content').querySelectorAll('[data-record-type]:checked')].map(input=>input.value));renderRecord();return;}
    if(!target.hasAttribute('data-record-edit'))return;
    target.setCustomValidity('');const value=target.type==='checkbox'?target.checked:target.value;
    try{Promise.resolve(target.name.startsWith('additional.')?editor.set('additional',{...editor.draft.additional,[target.name.slice(11)]:value}):editor.set(target.name,target.name==='activityId'?(Number(value)||null):value)).catch(error=>notify(error.message));if(target.type==='checkbox')target.closest('.switch-field')?.querySelector('[data-toggle-label]')?.replaceChildren(document.createTextNode(value?'Oui':'Non'));if(['blacklisted','statusSlug'].includes(target.name))renderRecord();}
    catch(error){notify(error.message);renderRecord();}
  }
  document.addEventListener('input',event=>{if(event.target.hasAttribute('data-history-search')){historySearches.set(W.selected(),event.target.value);const host=$('[data-contact-history-results]');if(host)host.innerHTML=historyResults(currentRecord());}else if(event.target.id==='message-search'){messageSearch=event.target.value;renderMessages();}else if(event.target.matches('[data-record-edit]:not(select):not([type="checkbox"]):not([type="date"])'))editInput(event.target);});
  document.addEventListener('change',event=>{
    if(event.target.matches('[data-edition-sale],[data-edition-featured]')){
      const control=event.target,sale=control.hasAttribute('data-edition-sale'),id=Number(sale?control.dataset.editionSale:control.dataset.editionFeatured),value=control.checked;
      const session=editors.get('edition:'+id),record=session?.record;
      control.checked=sale?!!record?.onSale:!!record?.featured;
      if(editionHeaderPending.has(id)||!session||session.readOnly||record?.canEdit!==true||record.trashed||sale&&(record.isPast||record.statusCategory==='canceled')){syncSaveState();return;}
      editionHeaderPending.add(id);syncSaveState();
      void (sale?editionSale(id,value):editionFeatured(id,value)).catch(error=>notify(error.message)).finally(()=>{
        editionHeaderPending.delete(id);
        const current=editors.get('edition:'+id)?.record||editionRows.get(id);
        $('#record-content').querySelectorAll('[data-edition-sale="'+id+'"],[data-edition-featured="'+id+'"]').forEach(input=>{input.checked=input.hasAttribute('data-edition-sale')?!!current?.onSale:!!current?.featured;input.dataset.initialChecked=String(input.checked);});
        syncSaveState();W.idle();
      });return;
    }
    if(event.target.hasAttribute('data-seat-block')){const active=event.target.checked;event.target.checked=!!currentRecord()?.hold;if(active){const key=W.selected();void window.CrmConfirm.open({title:'Bloquer la place',message:'La place sera bloquée selon les règles de la réservation. Un email de confirmation sera envoyé au client.',confirmLabel:'Bloquer la place'}).then(accepted=>{if(accepted)setSeatBlock(true,key);});}else setSeatBlock(false);return;}
    if(event.target.matches('select[data-record-edit],[data-record-edit][type="checkbox"],[data-record-edit][type="date"],[data-record-type]'))editInput(event.target);
  });
  document.addEventListener('triplan:pipeline-select',event=>{if(event.detail.group==='status')status=event.detail.value;else payment=event.detail.value;syncPipeline();window.PrototypeWorkspace.reload({reset:true});});
  // Lead, contact, edition and catalogue records: their blocks mount once and move back into each later render.
  function recordBlocks(record,api){
    const {key,kind}=api;
    const options={kind,notify,modal,openContact:id=>openRecord(id,'contact'),openLead:id=>openRecord(id),getSession:()=>editors.get(key),onContactSaved:async fresh=>{const contactKey='contact:'+fresh.id;for(const [otherKey,session] of editors)if(otherKey===contactKey||Number(session.draft.contactId)===fresh.id){await session.refresh();records.set(otherKey,{...session.draft,detailsLoaded:true});}W.defer();window.PrototypeWorkspace.reload({reset:false});},confirm:confirmAction,canEdit:()=>{const editor=editors.get(key);return !!editor&&!editor.readOnly&&!editor.dirty()&&(!scopedKind(kind)||editor.record.canEdit===true);},canEditContact:()=>{const editor=editors.get(key);return !!editor&&!editor.readOnly&&!editor.busy;},canRemove:()=>!moduleDirty(key),guardedAction:(callback,settings)=>guardedAction(key,callback,settings),leadAction:(id,callback)=>editors.has(Number(id))?guardedAction(Number(id),callback,{refresh:true}):callback(null),refresh:()=>editors.get(key)?.load(),duplicateGuard:(id,{leads=false}={})=>{const contactKey='contact:'+Number(id),held=[contactKey,...(leads?W.opened().filter(other=>kindOf(other)==='lead'&&Number(editors.get(other)?.draft.contactId)===Number(id)):[])].filter(other=>{const editor=editors.get(other);return !!editor&&(editor.busy||editor.dirty()||moduleDirty(other));});return {open:editors.has(contactKey),blocked:held.length?'Enregistrez ou annulez d’abord les modifications ouvertes du contact #'+Number(id)+(leads?' ou de ses réservations.':'.'):''};},onDuplicatesChanged:async({removed=0}={})=>{const removedKey='contact:'+Number(removed);if(removed&&W.opened().includes(removedKey))closeRecord(removedKey,true,false);await loadHistory(key);if(contactsPage)void window.PrototypeContactsPage?.reload({quiet:true});},onWalletChanged:()=>void loadHistory(key,{quiet:true}),onRemoved:()=>{pendingRecordRemovals.add(key);},onChange:()=>{if(pendingRecordRemovals.has(key)&&!moduleBusy(key)){pendingRecordRemovals.delete(key);closeRecord(key,true);window.PrototypeWorkspace.reload({reset:false});return;}if(W.pending()&&W.selected()===key&&!moduleBusy(key)&&!moduleDirty(key)&&!interacting()){queueMicrotask(()=>{if(W.pending()&&W.selected()===key&&!moduleBusy(key)&&!moduleDirty(key)&&!interacting())W.flush();});}}};
    for(const [name,selector,component] of [['channels','[data-contact-channels],[data-next-linked-contact]',window.TriplanContactChannels],['payments','[data-next-payments]',window.TriplanNextPayments],['comments','[data-next-comments]',window.TriplanNextComments],['actions','[data-next-actions]',window.TriplanNextActions],['coupon','[data-next-coupon]',window.TriplanNextLeadCoupon],['loyalty','[data-next-contact-loyalty]',window.TriplanNextContactLoyalty],['consents','[data-next-contact-consent]',window.TriplanNextContactConsent],['contactMessages','[data-next-contact-messages]',window.TriplanNextContactMessages],['identities','[data-next-contact-identities]',window.TriplanNextContactIdentities],['duplicates','[data-next-contact-duplicates]',window.TriplanNextContactDuplicates],['whatsappGroup','[data-next-wa-group]',window.TriplanNextWhatsAppGroup],['tripLink','[data-next-trip-link]',window.TriplanNextTripLink],['leadLinks','[data-next-lead-links]',window.TriplanNextLeadLinks],['editionWhatsApp','[data-next-edition-wa]',window.TriplanNextEditionWhatsApp],['editionCalls','[data-next-edition-calls]',window.TriplanNextEditionCalls],['editionProgramme','[data-next-edition-programme]',window.TriplanNextEditionProgramme],['editionCash','[data-next-edition-cash]',window.TriplanNextEditionPayments],['editionActivities','[data-next-edition-activities]',window.TriplanNextEditionActivities],['editionExpenses','[data-next-edition-expenses]',window.TriplanNextEditionExpenses],['editionBilan','[data-next-edition-bilan]',window.TriplanNextEditionBilan],['editionRooms','[data-next-edition-rooms]',window.TriplanNextEditionRooms],['editionPlacement','[data-next-edition-placement]',window.TriplanNextEditionPlacement],['editionRooming','[data-next-edition-rooming]',window.TriplanNextEditionRooming],['destination','.destination-workspace',window.PrototypeDestinations],['activity','.activity-workspace',window.PrototypeActivities],['provider','.provider-workspace',window.PrototypeProviders],['evaluation','.evaluation-workspace',window.PrototypeEvaluations]]){
      if(!component)continue;
      api.attach(name,selector,placeholder=>component.mount(placeholder,{...record,readOnly:!options.canEdit()},name==='payments'?{...options,confirm:spec=>window.CrmConfirm.open(spec)}:['destination','activity','evaluation','provider'].includes(name)?{...options,data:name==='evaluation'?window.TriplanNextEvaluations:name==='activity'?window.TriplanNextActivities:name==='provider'?window.TriplanNextProviders:window.TriplanNextDestinations,openLead:id=>openRecord(id),openEdition:id=>openRecord(id,'edition'),openDestination:id=>openRecord(id,'destination'),guardedAction:(_id,callback,settings)=>guardedAction(key,callback,settings),reconcile:async()=>{const editor=editors.get(key);await editor.load();if(editor.readOnly)throw Error(editor.error||'Reprenez la main avant de modifier.');},onSaved:fresh=>{records.set(key,{...fresh,detailsLoaded:true});W.defer();}}:options),
        controller=>{controller?.sync?.({...record,readOnly:!options.canEdit()});controller?.resume?.();});
    }
  }
  // A lead's or contact's action refreshes the other open leads it touched (family, linked travellers) and the list.
  async function leadActed(key,result,editor){
    const affected=new Set([...(result?.affected_lead_ids||[]),...(result?.family_lead_ids||[]),...(editor.record.familyMembers||[]).map(member=>member.id)]);
    for(const id of affected){const other=editors.get(Number(id));if(Number(id)!==key&&other&&!other.busy){try{await other.load();}catch(error){notify('Action enregistrée. Actualisation de la fiche #'+id+' impossible : '+error.message);}}}
    window.PrototypeWorkspace.reload({reset:false});
    // A contact's loyalty change on the loyalty page (#652) shows in the register.
    if(loyaltyPage)void window.PrototypeLoyaltyPage?.reload({quiet:true});
  }
  // A group lead moved to a past, full or closed departure asks first.
  function confirmDeparture(key,editor,fields){
    const dateValue=!fields||fields.includes('date')?editor.draft.date:editor.record.date,statusValue=!fields||fields.includes('statusSlug')?editor.draft.statusSlug:editor.record.statusSlug;
    if(editor.draft.pipeline==='group'&&(!fields||fields.some(field=>['date','statusSlug'].includes(field)))&&(dateValue!==editor.record.date||statusValue!==editor.record.statusSlug)){
      const departure=(!fields||fields.includes('trip')||editor.draft.trip===editor.record.trip)?editor.options.editions?.find(item=>item.date===dateValue):null,today=new Date().toLocaleDateString('en-CA');
      if((dateValue&&dateValue<today)||departure&&(departure.left<=0||!departure.onSale))return confirmAction('Départ hors disponibilité','Ce départ est passé, complet ou hors vente. Enregistrer cette affectation ?').then(accepted=>accepted&&W.selected()===key&&!editor.readOnly&&!editor.busy);
    }
  }
  const pipelineKind=()=>({group:'group_trip',activity:'activity',product:'product',vip:'youvip',business:'team_building'})[pipeline]||'group_trip';
  // Row context menu items of Triplan's kinds, after « Ouvrir » and « Copier » (workspace-host.js).
  function recordActionItems(record,ref){
    const items=[];
    if(['lead','contact','evaluation'].includes(ref.kind)){
      const controller=window.TriplanNextActions.mount(document.createElement('div'),record,{kind:ref.kind});items.push(...controller.items().filter(item=>item.action!=='none'));controller.destroy();
      if(ref.kind==='evaluation')items.push(...window.PrototypeEvaluations.actions(record));
    }else if(ref.kind==='edition'){
      if(record.destinationId)items.push({action:'destination',label:'Ouvrir la destination',icon:'map-location-dot'});
      // As the classic edition panel (#642): resend the team evaluation of an ended edition (the server checks the rest);
      // duplicate a saved edition; cancel one that is neither a draft nor already cancelled.
      if(record.published&&record.lifecycle_status==='ended')items.push({action:'evaluation-resend',label:'Renvoyer l’évaluation équipe',icon:'whatsapp'});
      if(config.canCreateEditions===true&&!record.trashed)items.push({action:'duplicate',label:'Dupliquer',icon:'clone'});
      if(config.canDeleteEditions&&record.canManage!==false&&!record.trashed&&record.statusCategory!=='draft'&&record.lifecycle_status!=='canceled')items.push({action:'cancel',label:'Annuler l’édition',icon:'calendar-xmark',tone:'danger'});
      if(config.canDeleteEditions&&record.canManage!==false){const action=record.trashed?'restore':'trash';items.push({action,label:record.trashed?'Restaurer':'Mettre à la corbeille',icon:record.trashed?'trash-arrow-up':'trash-can',tone:record.trashed?'default':'danger'});}
    }else if(ref.kind==='destination'){
      if(record.previewUrl&&record.status!=='trash'){ref.previewUrl=record.previewUrl;items.push({action:'preview',label:'Aperçu du site',icon:'arrow-up-right-from-square'});}
      // #644: the classic PDF; duplicate a saved destination; restore a trashed one.
      if(record.canExportPdf&&record.status!=='trash')items.push(window.TriplanNextDestinationPdf?.busy(ref.id)?{action:'pdf',label:'Génération du PDF…',icon:'file-pdf',disabled:true}:{action:'pdf',label:'Exporter PDF',icon:'file-pdf'});
      if(record.canDuplicate&&record.status!=='trash')items.push({action:'duplicate',label:'Dupliquer',icon:'clone'});
      if(record.canRestore&&record.status==='trash')items.push({action:'restore',label:'Restaurer',icon:'trash-arrow-up'});
      if(record.canTrash&&!record.trashed&&record.status!=='trash')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }else if(ref.kind==='activity'){
      // As the classic catalogue: public page, duplicate and trash (#643).
      if(record.publicUrl&&record.status!=='trash'){ref.previewUrl=record.publicUrl;items.push({action:'preview',label:'Page publique',icon:'arrow-up-right-from-square'});}
      if(record.canDuplicate)items.push({action:'duplicate',label:'Dupliquer',icon:'clone'});
      if(record.canTrash&&record.status!=='trash')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }else if(ref.kind==='provider'){
      if(record.canTrash&&record.status==='publish')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }
    return items;
  }
  // #644: the classic PDF of a destination; destination-pdf.js runs the classic generator on the classic markup.
  async function destinationPdf(id){
    try{
      await editionScript('destination-pdf.js');const pdf=window.TriplanNextDestinationPdf;
      if(pdf.busy(id)){notify('Le PDF de cette destination est déjà en préparation.');return;}
      notify('Génération du PDF…');await pdf.download(id);notify('PDF téléchargé.');
    }catch(error){console.error('[Triplan] PDF export failed',error);throw Error(error.status?error.message:'Impossible de générer le PDF. Réessayez.');}
  }
  // A context action on the open record of a Triplan kind (workspace-host.js opened it first).
  async function recordAction({key,action,ref,record,items}){
    const editor=editors.get(key);if(editor)await editor.load();
    if(W.selected()!==key||!records.get(key)?.detailsLoaded)return;
    if(ref.kind==='evaluation'){await recordModules.get(key)?.controllers.evaluation?.runAction(action);return;}
    if(['lead','contact'].includes(ref.kind)){await recordModules.get(key)?.controllers.actions?.run(action);return;}
    const fresh=await record(),available=await items();
    if(W.selected()!==key||!W.opened().includes(key))return;
    if(!available.some(item=>item.action===action))throw Error('Cette action n’est plus disponible.');
    if(action==='destination'){await openRecord(fresh.destinationId,'destination');return;}
    if(action==='pdf'){await destinationPdf(ref.id);return;}
    if(ref.kind==='edition'&&['duplicate','cancel','evaluation-resend'].includes(action)){await editionRecordAction(ref.id,action,key);return;}
    if(action==='duplicate'){
      // Destinations register their own dialog in destinations.js (#644); activities use the core one (#643).
      const destination=ref.kind==='destination',result=await window.CrmCreate.open(destination?'destination-duplicate':'activity',{defaults:destination?{duplicate_source:ref.id}:{duplicate_source:ref.id,source_title:fresh.name},returnFocus:document.activeElement});
      if(result){await openRecord(Number(result.id),ref.kind);void(destination?window.PrototypeDestinationPage:window.PrototypeActivityPage)?.reload({quiet:true});}return;
    }
    if(moduleDirty(key))throw Error('Terminez les modifications de cette fiche avant de la retirer.');
    // A restored destination takes back the status it had when it was trashed (#644).
    const restoreNote={publish:'Elle redeviendra publique sur le site.',private:'Elle redeviendra non publique.',draft:'Elle redeviendra un brouillon.'}[ref.kind==='destination'&&action==='restore'?fresh.restoreStatus:''];
    if(!await confirmAction(action==='restore'?(ref.kind==='destination'?'Restaurer cette destination ?':'Restaurer cette fiche ?'):'Mettre cette fiche à la corbeille ?',restoreNote||'Cette action est réversible.'))return;
    if(ref.kind==='edition'){await editionTrash(ref.id,action==='restore');await refreshEditions({quiet:true});}
    else if(ref.kind==='destination'){await guardedAction(key,claims=>action==='restore'?window.TriplanNextDestinations.restore(ref.id,{version:fresh.version,claims}):window.TriplanNextActions.request('crm_trash_catalogue',{kind:'destination',id:ref.id},claims),{refresh:false});await window.PrototypeDestinationPage?.reload({quiet:true});}
    else if(ref.kind==='activity'){await guardedAction(key,claims=>window.TriplanNextActions.request('crm_trash_catalogue',{kind:'activity',id:ref.id},claims),{refresh:false});await window.PrototypeActivityPage?.reload({quiet:true});}
    else if(ref.kind==='provider'){await guardedAction(key,claims=>window.TriplanNextActions.request('delete_prestataire',{id:ref.id},claims),{refresh:false});await window.PrototypeProviderPage?.reload({quiet:true});}
    closeRecord(key,true);notify(action==='restore'?'Fiche restaurée.':'Fiche mise à la corbeille.');
  }
  const recordKind={actions:recordActionItems,run:recordAction,mount:recordBlocks};
  Object.assign(crmHost.spec('lead'),recordKind,{load:(id,...rest)=>data.lead(Number(id),...rest),companions:leadCompanions,render:lead=>renderLead(lead),rendered:()=>renderMessages(),editor:()=>data,acted:leadActed,saveScope:leadDetailsScope,confirmSave:confirmDeparture,
    create:{target:['leads','lead_id'],defaults:()=>({kind:pipelineKind()}),url:(url,result)=>{const receipt=safeHref(result.url),tab=receipt?new URL(receipt).searchParams.get('tab'):'';url.searchParams.set('tab',['group_trip','activity','product','youvip','team_building'].includes(tab)?tab:pipelineKind());},created:()=>editionPage?undefined:window.PrototypeWorkspace.reload({reset:false})}});
  Object.assign(crmHost.spec('contact'),recordKind,{load:(id,...rest)=>data.contact(Number(id),...rest),render:record=>renderContact(record),editor:()=>data,editorLoaded:key=>{loadHistory(key);},heartbeat:key=>loadHistory(key,{quiet:true}),acted:leadActed,
    validate:(key,_editor,fields)=>{if(!fields||fields.some(field=>['contactPhones','contactEmails'].includes(field))){try{recordModules.get(key)?.controllers.channels?.validate?.();}catch(error){notify(error.message);return false;}}},
    create:{target:['leads','contact_id'],defaults:()=>contactsPage?{contact_types:[contactSegment]}:{},created:()=>{if(contactsPage)void window.PrototypeContactsPage?.reload();}}});
  Object.assign(crmHost.spec('edition'),recordKind,{ensure:ensureEditions,load:(id,...rest)=>window.TriplanNextEditions.edition(Number(id),...rest),loaded:record=>{editionRows.set(record.id,record);void loadTravelers(record.id);},
    render:record=>window.PrototypeEditions.render({...record,readOnly:currentEditor()?.readOnly},travelerStates.get(record.id)),editor:()=>({...data,...window.TriplanNextEditions}),headerMenu:true,free:['destination'],
    keep:()=>!!window.PrototypeEditionEditor?.isEditing?.(),dirty:()=>!!window.PrototypeEditionEditor?.hasDraft?.(),busy:key=>editionHeaderPending.has(idOf(key))||!!window.PrototypeEditionEditor?.hasPending?.(),leave:()=>window.PrototypeEditionEditor?.close?.(),
    guard:(key,callback,options)=>editionGuardedAction(idOf(key),callback,options),create:{target:['editions','edition_id'],created:()=>editionPage?refreshEditions({quiet:true}):undefined}});
  Object.assign(crmHost.spec('destination'),recordKind,{ensure:ensureDestinations,load:(id,...rest)=>window.TriplanNextDestinations.destination(Number(id),...rest),render:record=>window.PrototypeDestinations.render({...record,readOnly:currentEditor()?.readOnly}),editor:()=>({...data,...window.TriplanNextDestinations}),keep:true,headerMenu:true,
    acted:()=>{window.PrototypeDestinationPage?.invalidate?.();if(destinationPage)void window.PrototypeDestinationPage?.reload({quiet:true}).catch(error=>notify(error.message));},create:{target:['destination','destination_id']}});
  Object.assign(crmHost.spec('activity'),recordKind,{ensure:ensureActivities,load:(id,...rest)=>window.TriplanNextActivities.activity(Number(id),...rest),render:record=>window.PrototypeActivities.render({...record,readOnly:currentEditor()?.readOnly}),editor:()=>({...data,...window.TriplanNextActivities}),keep:true,headerMenu:true,
    acted:()=>{window.PrototypeActivityPage?.invalidate?.();if(activityPage)void window.PrototypeActivityPage?.reload({quiet:true}).catch(error=>notify(error.message));},create:{target:['activities','activity_id'],created:()=>{if(activityPage)void window.PrototypeActivityPage?.reload({quiet:true});}}});
  Object.assign(crmHost.spec('evaluation'),recordKind,{ensure:ensureEvaluations,load:(id,...rest)=>window.TriplanNextEvaluations.get(Number(id),...rest),render:record=>window.PrototypeEvaluations.render({...record,readOnly:currentEditor()?.readOnly}),editor:()=>({...data,...window.TriplanNextEvaluations}),keep:true,headerMenu:true,
    acted:()=>{window.PrototypeEvaluationPage?.invalidate();if(evaluationPage)void window.PrototypeEvaluationPage?.reload({quiet:true}).catch(error=>notify(error.message));}});
  // « Évaluations équipe » (#648): no record editor; the evaluation's version guards each change (team-evaluations.js).
  Object.assign(crmHost.spec('team-evaluation'),{ensure:ensureTeamEvaluations,load:(id,options)=>window.TriplanNextTeamEvaluations.get(Number(id),options),render:record=>window.PrototypeTeamEvaluations.render(record),keep:true,headerMenu:true,
    actions:record=>window.PrototypeTeamEvaluations.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),run:({key,action})=>recordModules.get(key)?.controllers['team-evaluation']?.run(action),
    mount(record,api){const key=api.key;api.attach('team-evaluation','.team-evaluation-workspace',placeholder=>window.PrototypeTeamEvaluations.mount(placeholder,record,{notify,remind:remindTeamEvaluation,refresh:()=>window.PrototypeTeamEvaluationsPage?.reload({quiet:false}),
      onSaved:fresh=>{records.set(key,fresh);chrome();window.PrototypeTeamEvaluationsPage?.update(fresh);},onRemoved:removed=>{closeRecord(key,true);window.PrototypeTeamEvaluationsPage?.drop(removed.id);},onChange:()=>syncSaveState()}),
      controller=>controller?.sync?.(record));}});
  // « Codes promo » (#653): the record is the classic editor; the code's version guards each change (travel-promotions.js).
  Object.assign(crmHost.spec('promotion'),{ensure:ensureTravelPromotions,load:(id,options)=>window.TriplanNextTravelPromotions.get(Number(id),options),render:record=>window.PrototypeTravelPromotion.render(record),keep:true,headerMenu:true,
    actions:record=>window.PrototypeTravelPromotion.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),run:({key,action})=>recordModules.get(key)?.controllers.promotion?.run(action),
    mount(record,api){const key=api.key;api.attach('promotion','.promotion-workspace',placeholder=>window.PrototypeTravelPromotion.mount(placeholder,record,{notify,refresh:refreshTravelPromotions,
      onSaved:fresh=>{records.set(key,fresh);chrome();window.PrototypeTravelPromotionsPage?.update(fresh);},onChange:()=>syncSaveState()}),
      controller=>controller?.sync?.(record));}});
  // « Boutique » product (#654): the classic product editor by section; the product's version guards each save
  // (commerce-product.js). « Ajuster le stock » is the list's dialog, offered when the « Stock » tab is.
  Object.assign(crmHost.spec('product'),{ensure:ensureCommerce,load:(id,options)=>window.TriplanNextCommerce.get(Number(id),options),render:record=>window.PrototypeCommerceProduct.render(record),keep:true,headerMenu:true,
    actions:record=>window.PrototypeCommerceProduct.actions(record,{canAdjust:!!window.PrototypeCommercePage?.canAdjust?.()}).map(item=>({...item,tone:item.danger?'danger':item.tone})),run:({key,action})=>recordModules.get(key)?.controllers.product?.run(action),
    mount(record,api){const key=api.key;api.attach('product','.commerce-product-workspace',placeholder=>window.PrototypeCommerceProduct.mount(placeholder,record,{notify,refresh:()=>refreshCommerce(record.id,'product'),
      adjust:id=>window.PrototypeCommercePage?.adjust(id),categories:()=>window.PrototypeCommercePage?.categories?.()||[],
      onSaved:fresh=>{records.set(key,fresh);chrome();window.PrototypeCommercePage?.update(fresh);},onChange:()=>syncSaveState()}),
      controller=>controller?.sync?.(record));}});
  // « Boutique » promotion (#654): the classic promotion editor by section; the promotion's version guards each save
  // (commerce-discount.js). Its targets are chosen among the products and categories the list read.
  Object.assign(crmHost.spec('discount'),{ensure:ensureCommerce,load:(id,options)=>window.TriplanNextCommerce.getDiscount(Number(id),options),render:record=>window.PrototypeCommerceDiscount.render(record),keep:true,headerMenu:true,
    actions:record=>window.PrototypeCommerceDiscount.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),run:({key,action})=>recordModules.get(key)?.controllers.discount?.run(action),
    mount(record,api){const key=api.key;api.attach('discount','.commerce-discount-workspace',placeholder=>window.PrototypeCommerceDiscount.mount(placeholder,record,{notify,refresh:()=>refreshCommerce(record.id,'discount'),
      products:()=>window.PrototypeCommercePage?.products?.()||[],categories:()=>window.PrototypeCommercePage?.categories?.()||[],
      onSaved:fresh=>{records.set(key,fresh);chrome();window.PrototypeCommercePage?.update(fresh);},onChange:()=>syncSaveState()}),
      controller=>controller?.sync?.(record));}});
  // « Mes évaluations » (#649): read only and anonymous; read from the server when its tab opens. No header menu, so no
  // copied identifier; the row context menu does not cover this page.
  Object.assign(crmHost.spec('my-evaluation'),{ensure:ensureMyEvaluations,load:(key,options)=>window.TriplanNextMyEvaluations.get(String(key),options),render:record=>window.PrototypeMyEvaluations.render(record)});
  Object.assign(crmHost.spec('provider'),recordKind,{ensure:ensureProviders,load:(id,...rest)=>window.TriplanNextProviders.provider(Number(id),...rest),render:record=>window.PrototypeProviders.render({...record,readOnly:currentEditor()?.readOnly}),editor:()=>({...data,...window.TriplanNextProviders}),keep:true,headerMenu:true,
    acted:()=>{window.PrototypeProviderPage?.invalidate?.();if(page==='prestataires')void window.PrototypeProviderPage?.reload({quiet:true}).catch(error=>notify(error.message));},create:{target:['prestataires','provider_id'],created:()=>{if(page==='prestataires')void window.PrototypeProviderPage?.reload({quiet:true});}}});
  // The personal pages module shows the personal edition calendar as « Mon calendrier ».
  // #646: « Accompagnateurs » is the users module's page as a directory of the field team (FieldTeamDirectory).
  window.CrmNextHooks.provide('usersDirectory',{page:'accompagnateurs',list:'accompagnateurs',skip:'Aller aux accompagnateurs',
    create:'Ajouter un accompagnateur',submit:'Ajouter',hint:'Aucun email n’est envoyé. Le membre définit son mot de passe depuis la page de connexion.',
    data:async()=>{await editionScript('field-team-data.js');assetStyle('experience.css');await editionScript('experience.js');return window.TriplanNextFieldTeam;}});
  window.CrmNextHooks.provide('personalPages',{route:()=>personalEdition?{page:'calendar',initialEditionId:Number(config.route.query.edition_id)}:null});
  const conflictLabels={activityId:'Activité',option:'Option',trip:'Voyage',date:'Date de départ',departure:'Lieu de départ',singleStatus:'Chambre single',note:'Note interne',firstName:'Prénom',lastName:'Nom',phone_national:'Téléphone',phone_country_code:'Indicatif',contactPhones:'Téléphones',contactEmails:'Emails',statusSlug:'Statut',blacklisted:'Liste noire'};
  // « Rôles » (#661) is the users page on its Rôles tab: the menu marks « Utilisateurs ».
  const canonicalPage=()=>page==='lead'?'leads':page==='edition'?'editions':page==='evaluation'?'evaluations':page==='destination-edit'?'destination':page==='roles'?'users':page;
  // Triplan's part of the shared workspace (workspace-host.js, #1094).
  W.extend({
    skip:'#lead-list',
    interacting:()=>!!window.PrototypeEditionEditor?.isEditing?.(),
    busy:()=>!!(window.PrototypeEditionPage?.hasPending?.()||window.PrototypeDestinationPage?.hasPending?.()||window.PrototypeActivityPage?.hasPending?.()||window.PrototypeProviderPage?.hasPending?.()||window.PrototypeEvaluationPage?.hasPending?.()),
    unsaved:()=>!!(clientDuplicates?.hasPending?.()||explicitSources?.hasPending?.()||dataRecovery?.hasPending?.()||objectHistory?.hasPending?.()||teamEvaluation?.hasDraft?.()||teamEvaluation?.hasPending?.()||window.PrototypeTeamEvaluationsPage?.hasPending?.()||window.PrototypeEditionPage?.hasPending?.()||window.PrototypeDestinationPage?.hasPending?.()||window.PrototypeActivityPage?.hasPending?.()||window.PrototypeProviderPage?.hasPending?.()||window.PrototypeEvaluationPage?.hasPending?.()||window.PrototypeWishlistPage?.hasPending?.()||window.PrototypeNewsletterPage?.hasPending?.()||window.PrototypeBlacklistRequestsPage?.hasPending?.()||window.PrototypeLoyaltyPage?.hasPending?.()||window.PrototypeTravelPromotionsPage?.hasPending?.()||window.PrototypeTravelPromotionsPage?.hasDraft?.()||window.PrototypeCommercePage?.hasPending?.()||window.PrototypeCommercePage?.hasDraft?.()||window.PrototypeEmailsPage?.hasPending?.()||window.PrototypeEmailsPage?.hasDraft?.()||window.PrototypeWhatsAppPage?.hasPending?.()),
    // Leads per pipeline and contacts per segment are one menu entry each.
    navigation:{key:navKey,current:()=>{const canonical=canonicalPage();return commercePage?'commerce:'+commerceTab(config.route.query?.tab):contactsPage?'contacts:'+contactSegment:canonical+(canonical==='leads'?':'+pipeline:'');},
      matches:node=>{const canonical=canonicalPage();return commercePage?node.dataset.nextPage==='commerce'&&node.dataset.nextTab===commerceTab(config.route.query?.tab):contactsPage?contactNav(node.dataset.nextPage)&&node.dataset.nextSegment===contactSegment:node.dataset.nextPage===canonical&&(canonical!=='leads'||node.dataset.nextPipeline===pipeline);},
      shell:()=>[page==='lead'?'leads':page,pipeline]},
    navAttributes:item=>' data-next-pipeline="'+(pipelineKeys[item.query?.tab]||'group')+'"'+(contactNav(item.page)?' data-next-segment="'+navSegment(item)+'"':'')+(item.page==='commerce'?' data-next-tab="'+commerceTab(item.query?.tab)+'"':''),
    boot(){pipelineMarkup();syncPipeline();},
    // The lead and contact phone field (#1187): filled before the shared pickers read it, checked before a full save.
    prepare(content,record){window.TriplanContactPhone.render(content,record||{});},
    validate:(_key,_editor,fields)=>!!fields||window.TriplanContactPhone.validate($('#record-content')),
    conflicts:{label:field=>conflictLabels[field],value:conflictValue},
    sync(editor,dirty){
      const reservationActions=$('[data-reservation-actions]');if(reservationActions){const changed=Boolean(editor?.dirty(reservationScope));reservationActions.hidden=!changed;reservationActions.querySelectorAll('button').forEach(button=>button.disabled=!editor||editor.busy||(button.dataset.action==='save-reservation'&&(editor.readOnly||editor.optionsLoading||!!editor.optionsError||!changed)));}
      const recordActions=$('[data-record-save-actions]');if(recordActions){const changed=Boolean(editor?.dirty(editor.kind==='lead'?leadDetailsScope:null));recordActions.hidden=!changed;recordActions.querySelectorAll('button').forEach(button=>button.disabled=!editor||editor.busy||(button.dataset.action!=='cancel'&&(editor.readOnly||!changed||editor.conflicts.length>0)));}
      document.querySelectorAll('[data-record-type],[data-action="edit-contact-identity"],[data-action="edit-additional"]').forEach(input=>{input.disabled=Boolean(!editor||editor.readOnly||editor.busy);});
      document.querySelectorAll('[data-action="cancel-edit-contact-identity"],[data-action="cancel-edit-additional"]').forEach(button=>button.disabled=!editor||editor.busy);
      const seat=$('[data-seat-block]');if(seat)seat.disabled=!editor||editor.readOnly||editor.busy||dirty||!(editor.draft.hold||editor.draft.canBlock);
      $('#record-content').querySelectorAll('[data-edition-sale],[data-edition-featured]').forEach(control=>{
        const sale=control.hasAttribute('data-edition-sale'),id=Number(sale?control.dataset.editionSale:control.dataset.editionFeatured),session=editors.get('edition:'+id),record=session?.record;
        control.disabled=!session||session.readOnly||session.busy||record?.canEdit!==true||record?.trashed||editionHeaderPending.has(id)||window.PrototypeEditionEditor?.isEditing?.()||sale&&(record?.isPast||record?.statusCategory==='canceled');
      });
      window.PrototypeEditionEditor?.sync?.();
    },
    options:session=>syncReservationOptions(session),
    background:(key,session)=>{recordModules.get(key)?.controllers.payments?.sync?.({...session.draft,readOnly:session.readOnly||session.dirty()});},
    refreshed:()=>editionPage?refreshEditions({quiet:true}):undefined,
    beforeOpen(){
      const leave=()=>!(window.PrototypeEditionEditor?.isEditing?.()&&!window.PrototypeEditionEditor.close());
      if(window.PrototypeEditionEditor?.hasDraft?.())return confirmAction('Fermer la modification ?','Les modifications non enregistrées de cette section seront perdues.').then(accepted=>accepted&&leave());
      return leave();
    },
    saving(key,saved,fields){
      if(!fields||fields.includes('firstName'))editingIdentity.delete(key);if(!fields||fields.includes('additional')){editingAdditional.delete(key);editingStay.delete(key);}
      // A saved contact refreshes the closed copies of its leads (unsaved leads keep their draft).
      const stale=(otherKey,other)=>otherKey!==key&&other.draft.contactId===saved.id&&!other.dirty();
      if(!String(key).startsWith('contact:')||![...editors].some(([otherKey,other])=>stale(otherKey,other)))return;
      return (async()=>{for(const [otherKey,other] of editors)if(stale(otherKey,other)){const cached={...other.draft,name:saved.name,firstName:saved.firstName,lastName:saved.lastName,email:saved.email,phone:saved.phone,gender:saved.gender,detailsLoaded:false};await other.release();editors.delete(otherKey);records.set(otherKey,cached);}})();
    },
    saved(key){if(String(key).startsWith('contact:'))loadHistory(key);if(contactsPage)void window.PrototypeContactsPage?.reload({quiet:true});if(page==='wishlists')void window.PrototypeWishlistPage?.reload({quiet:true});window.PrototypeWorkspace.reload({reset:false});data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});},
    selected(selected,opened){
      $('#lead-list').querySelectorAll('.lead-row').forEach(row=>{row.classList.toggle('is-open',opened.includes(Number(row.dataset.lead)));row.setAttribute('aria-current',String(selected===Number(row.dataset.lead)));});
      window.PrototypeWorkspace.selected(selected,opened);window.PrototypeEditionPage?.selected(selected,opened);window.PrototypeDestinationPage?.selected(selected,opened);window.PrototypeActivityPage?.selected(selected,opened);window.PrototypeEvaluationPage?.selected(selected,opened);window.PrototypeContactsPage?.selected(selected,opened);window.PrototypeWishlistPage?.selected(selected,opened);window.PrototypeBlacklistRequestsPage?.selected(selected,opened);window.PrototypeTeamEvaluationsPage?.selected(selected,opened);window.PrototypeMyEvaluationsPage?.selected(selected,opened);window.PrototypeLoyaltyPage?.selected(selected,opened);window.PrototypeTravelPromotionsPage?.selected(selected,opened);window.PrototypeCommercePage?.selected(selected,opened);
    },
    enhance(host,record,kind){if(kind==='edition'&&record?.detailsLoaded)window.PrototypeEditionEditor.enhance(host,record).catch(error=>notify(error.message));if(currentEditor()&&record?.pipeline==='group')syncReservationOptions(currentEditor());},
    // Elsewhere, the shared « Choisissez une fiche »: a saved tab group leaves the pane open without a record on any page (#1677).
    placeholder:()=>editionPage?empty({title:'Choisissez une édition',detail:'',glyph:'calendar-days'}):page==='leads'||page==='lead'?empty({title:'Choisissez un lead',detail:'',glyph:'address-book'}):null,
    forget(key){editingAdditional.delete(key);editingStay.delete(key);historySearches.delete(key);editingIdentity.delete(key);},
    step(){channel='';messageSearch='';},
    filters:()=>editionPage?window.PrototypeEditionPage:destinationPage?window.PrototypeDestinationPage:activityPage?window.PrototypeActivityPage:page==='prestataires'?window.PrototypeProviderPage:evaluationPage?window.PrototypeEvaluationPage:contactsPage?window.PrototypeContactsPage:newsletterPage?window.PrototypeNewsletterPage:blacklistPage?window.PrototypeBlacklistRequestsPage:teamEvaluationsPage?window.PrototypeTeamEvaluationsPage:myEvaluationsPage?window.PrototypeMyEvaluationsPage:loyaltyPage?window.PrototypeLoyaltyPage:travelPromotionsPage?window.PrototypeTravelPromotionsPage:commercePage?window.PrototypeCommercePage:emailsPage?window.PrototypeEmailsPage:whatsappPage?window.PrototypeWhatsAppPage:waTemplatesPage?window.PrototypeWhatsAppTemplatesPage:window.PrototypeWorkspace,
    // A dashboard page not built yet keeps the dashboard segments above its notice.
    pending(){const dashboard=page.startsWith('dashboard');return {toolbar:dashboard?window.PrototypeSegments.html('Tableaux de bord',[['dashboard-lead','Leads'],['dashboard-sales','Sales'],['dashboard-marketing','Marketing']].filter(([key])=>config.allowedPages.includes(key)),page==='dashboard'?'dashboard-lead':page,{attribute:'data-next-dashboard',controlled:true}):'',glyph:dashboard?'chart-column':'layer-group'};},
    click(target,event){
      if(target.dataset.nextDashboard){location.href=config.baseUrl+target.dataset.nextDashboard;return true;}
      if(target.hasAttribute('data-private-trip')){event.preventDefault();void openPrivateTrip(Number(target.dataset.privateTrip),target);return true;}
      if(target.hasAttribute('data-lead')){openRecord(Number(target.dataset.lead));return true;}
      if(target.hasAttribute('data-contact')){const id=Number(target.dataset.contact);if(id>0)openRecord(id,'contact');else unavailable();return true;}
      if(target.hasAttribute('data-lead-edition')){event.preventDefault();void openLeadEdition(records.get(Number(target.dataset.leadEdition))||rows.find(row=>row.id===Number(target.dataset.leadEdition)));return true;}
      if(target.hasAttribute('data-destination')){event.preventDefault();const id=Number(target.dataset.destination);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'destination');return true;}
      if(target.hasAttribute('data-edition')){event.preventDefault();const id=Number(target.dataset.edition);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'edition');return true;}
      if(target.hasAttribute('data-evaluation')){event.preventDefault();openRecord(Number(target.dataset.evaluation),'evaluation');return true;}
      if(target.hasAttribute('data-provider-contact')){const id=Number(target.dataset.providerContact);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'contact');return true;}
      if(target.hasAttribute('data-edition-lead')){openRecord(Number(target.dataset.editionLead));return true;}
      if(target.hasAttribute('data-related')){const lead=records.get(Number(target.dataset.related));if(lead)modal('Voyageurs liés',family(lead).map(member=>'<button class="related-person" data-family-lead="'+member.id+'">'+esc(member.name)+'<small>N° '+member.id+'</small>'+icon('arrow-up-right-from-square')+'</button>').join(''));return true;}
      if(target.hasAttribute('data-family-lead')){$('#modal').close();openRecord(Number(target.dataset.familyLead));return true;}
      if(target.dataset.rowAction){const id=Number(target.dataset.id);if(target.dataset.rowAction==='more')more(target,id);else if(target.dataset.rowAction==='phone')copy(records.get(id)?.phone||'',target);else if(target.dataset.rowAction==='whatsapp')openWhatsApp(records.get(id));else unavailable();return true;}
      // A journal message's steps (#962), on the lead's and the contact's « Messages » cards.
      if(target.hasAttribute('data-message-toggle')){void window.TriplanNextMessageTimeline.toggle(target);return true;}
      if(target.hasAttribute('data-message-lead')){openRecord(Number(target.dataset.messageLead));return true;}
      if(target.hasAttribute('data-channel')){channel=target.dataset.channel;document.querySelectorAll('[data-channel]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.channel===channel)));renderMessages();return true;}
      return false;
    },
    actions:{
      'save-reservation':()=>{void saveRecord(false,reservationScope);},
      'cancel-reservation':()=>{currentEditor()?.cancelFields(reservationScope);renderRecord();},
      'edit-contact-identity':()=>{const selected=W.selected();if(currentEditor()?.readOnly)return;if(editingIdentity.has(selected)){if(currentEditor().dirty(identityFields)){void saveRecord(false,identityFields);return;}editingIdentity.delete(selected);}else editingIdentity.add(selected);renderRecord();if(editingIdentity.has(selected))$('[name="firstName"]')?.focus();},
      'cancel-edit-contact-identity':()=>{editingIdentity.delete(W.selected());currentEditor()?.cancelFields(identityFields);renderRecord();},
      'retry-history':()=>{loadHistory(W.selected());},
      'clear-list-filters':()=>{clearFilters();},
      priority(){setPriority(!priority);if(priority){trash=false;$('[data-action="trash"]').setAttribute('aria-pressed','false');}window.PrototypeWorkspace.reload({reset:true});},
      trash:button=>{trash=!trash;button.setAttribute('aria-pressed',String(trash));if(trash)setPriority(false);window.PrototypeWorkspace.reload({reset:true});},
      contact:(_button,record)=>{if(record?.contactId)openRecord(record.contactId,'contact');},
      more:button=>{more(button);},
      phone:(button,record)=>{if(record?.phone)copy(record.phone,button);else notify('Téléphone non renseigné');},
      email:(button,record)=>{emailMenu(button,record);},
      whatsapp:(_button,record)=>{openWhatsApp(record);},
      'new-message':button=>{messageMenu(button);},
      trip:(_button,record)=>{void openLeadEdition(record);},
      'destination-form':(_button,record)=>{void openBookingForm(record,'destination');},
      'edition-form':(_button,record)=>{void openBookingForm(record,'edition');},
      'edition-settings':(_button,record)=>{void editionSettings(record?.id);},
      'edition-private':(_button,record)=>{void editionDialog(record?.id,'private');},
      'edition-pricing':(_button,record)=>{const task=window.PrototypeEditionEditor?.editPricing(record?.id);syncSaveState();void Promise.resolve(task).catch(error=>notify(error.message)).finally(syncSaveState);},
      'edition-whatsapp':(_button,record)=>{void editionWhatsApp(record?.id);},
      'edition-travelers-retry':(_button,record)=>{void loadTravelers(record?.id);},
      'edit-additional':()=>{const selected=W.selected();if(currentEditor()?.readOnly)return;if(editingAdditional.has(selected)){if(currentEditor().dirty(['additional'])){void saveRecord(false,['additional']);return;}editingAdditional.delete(selected);}else editingAdditional.add(selected);renderRecord();},
      'edit-stay':()=>{const selected=W.selected();if(currentEditor()?.readOnly)return;if(editingStay.has(selected)){if(currentEditor().dirty(['additional'])){void saveRecord(false,['additional']);return;}editingStay.delete(selected);}else editingStay.add(selected);renderRecord();if(editingStay.has(selected))$('#record-content [name^="additional."]')?.focus();},
      'cancel-edit-stay':()=>{editingStay.delete(W.selected());currentEditor()?.cancelFields(['additional']);renderRecord();},
      'cancel-edit-additional':()=>{editingAdditional.delete(W.selected());currentEditor()?.cancelFields(['additional']);renderRecord();},
    },
  });
  // Triplan pages on the shared host (host.js): the first page whose match() holds mounts; otherwise the pending page.
  // Without its record, a lead or contact address needs the list it showed: the server took it, and the right to open it,
  // from the record (#1713).
  crmHost.page('leads',{match:()=>(page==='leads'||page==='lead')&&!newsletterPage,list:'leads',width:326,storageKey:'triplan-next-layout',
    opens:route=>Number(route.contact_id||route.lead_id||route.id)>0?route.contact_id?'contact':'lead':null,
    closed:url=>{if(config.route.pipeline&&pipelineKeys[url.searchParams.get('tab')]!==pipeline)url.searchParams.set('tab',config.route.pipeline);},mount:()=>{
    window.PrototypeLayout.prepare('leads',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});
    window.PrototypeWorkspace.setProvider({load:request=>data.list({...request,pipeline,status:statusValue(status),payment,trash,priority}),onRows:next=>renderCards(next),onError:error=>notify(error.message)}).catch(error=>notify(error.message));
    window.PrototypeWorkspace.update([],W.selected(),id=>openRecord(id),W.opened());
    // Actions on the selected leads (#630): the classic bar's tools, through their existing endpoints.
    window.TriplanNextBulkActions?.mount({bar:$('#selection-bar'),config,pipeline:()=>pipeline,trash:()=>trash,table:()=>window.PrototypeWorkspace.table(),statuses:bulkStatuses,payments:()=>Object.entries(data.payments).filter(([slug])=>slug!=='pending_validation').map(([slug,label])=>({slug,label})),rows:()=>(window.PrototypeWorkspace.table()?.rows().data().toArray()||[]).map(row=>row.raw?row:data.mapLead(row,pipeline)),request:(action,values,claims,settings)=>window.TriplanNextActions.request(action,values,claims,settings),claims:()=>window.TriplanNextEditor.claims(),confirm:spec=>window.CrmConfirm.open(spec),blocked:bulkBlocked,settled:bulkSettled});
    window.PrototypeShell.setSearchProvider?.(async query=>(await data.list({pipeline,search:query,length:8})).rows,id=>openRecord(id));
    $('#global-search').placeholder='Rechercher un lead…';$('#global-search').setAttribute('aria-label','Rechercher dans les leads');
    data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});
    const initialContact=config.route.query?.contact_id,initialId=Number(initialContact||config.route.query?.lead_id||config.route.query?.id);if(Number.isSafeInteger(initialId)&&initialId>0)openRecord(initialId,initialContact?'contact':'lead');chrome();
  }}).page('editions',{match:()=>editionPage,list:'éditions',opens:route=>route.edition_id||route.id?'edition':null,mount:()=>{
    window.PrototypeLayout.prepare('editions',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href='#editions-page';$('.skip-link').textContent='Aller aux éditions';
    $('#global-search').placeholder='Rechercher une édition…';$('#global-search').setAttribute('aria-label','Rechercher dans les éditions');
    const ready=async()=>{try{await ensureEditions();await window.PrototypeEditionPage.activate();const initial=config.route.query?.edition_id||config.route.query?.id;if(initial&&!W.opened().length)await openRecord(Number(initial),'edition');chrome();}catch(error){W.clearLoading();$('#editions-page').innerHTML=empty({title:'Éditions indisponibles',detail:error.message,action:'retry-editions-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-editions-page':()=>{void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureEditions();return window.PrototypeEditionPage.search?.(query)||[];},id=>openRecord(id,'edition'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return refreshEditions({quiet:true});});
  }}).page('destinations',{match:()=>destinationPage,list:'destinations',opens:route=>route.destination_id||route.id?'destination':null,mount:()=>{
    window.PrototypeLayout.prepare('destinations',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href='#destinations-page';$('.skip-link').textContent='Aller aux destinations';
    $('#global-search').placeholder='Rechercher une destination…';$('#global-search').setAttribute('aria-label','Rechercher dans les destinations');
    const ready=async()=>{try{await ensureDestinationPage();await window.PrototypeDestinationPage.activate();const initial=config.route.query?.destination_id||config.route.query?.id;if(initial&&!W.opened().length)await openRecord(Number(initial),'destination');chrome();}catch(error){W.clearLoading();$('#destinations-page').innerHTML=empty({title:'Destinations indisponibles',detail:error.message,action:'retry-destinations-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-destinations-page':()=>{void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureDestinationPage();return window.PrototypeDestinationPage.search(query);},id=>openRecord(id,'destination'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeDestinationPage?.reload({quiet:true});});
  }}).page('activities',{match:()=>activityPage,list:'activités',opens:route=>route.activity_id||route.id?'activity':null,mount:()=>{
    window.PrototypeLayout.prepare('activities',{hasTabs:!!(config.route.query?.activity_id||config.route.query?.id)});$('.skip-link').href='#activities-page';$('.skip-link').textContent='Aller aux activités';
    $('#global-search').placeholder='Rechercher une activité…';$('#global-search').setAttribute('aria-label','Rechercher dans les activités');
    const ready=async()=>{try{await ensureActivityPage();await window.PrototypeActivityPage.activate();const initial=config.route.query?.activity_id||config.route.query?.id;if(initial&&!W.opened().length)await openRecord(Number(initial),'activity');chrome();}catch(error){W.clearLoading();$('#activities-page').innerHTML=empty({title:'Activités indisponibles',detail:error.message,action:'retry-activities-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-activities-page':()=>{void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureActivityPage();return window.PrototypeActivityPage.search(query);},id=>openRecord(id,'activity'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeActivityPage?.reload({quiet:true});});
  }}).page('evaluations',{match:()=>evaluationPage,list:'évaluations',opens:route=>route.evaluation_id||route.id?'evaluation':null,mount:()=>{
    window.PrototypeLayout.prepare('evaluations',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href=location.href.split('#')[0]+'#evaluations-page';$('.skip-link').textContent='Aller aux évaluations';
    $('#global-search').placeholder='Rechercher une évaluation…';$('#global-search').setAttribute('aria-label','Rechercher dans les évaluations');
    const ready=async()=>{try{await ensureEvaluations();await window.PrototypeEvaluationPage.activate();const initial=config.route.query?.evaluation_id||config.route.query?.id;if(initial&&!W.opened().length)await openRecord(Number(initial),'evaluation');chrome();}catch(error){W.clearLoading();$('#evaluations-page').innerHTML=empty({title:'Évaluations indisponibles',detail:error.message,action:'retry-evaluations-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-evaluations-page':()=>{void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureEvaluations();return window.PrototypeEvaluationPage.search(query);},id=>openRecord(id,'evaluation'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeEvaluationPage?.reload({quiet:true});});
  }}).page('contacts',{match:()=>contactsPage,list:'contacts',
    opens:route=>Number(route.contact_id||route.id)>0?'contact':Number(route.lead_id)>0?'lead':null,
    closed:url=>{if(!url.searchParams.get('segment'))url.searchParams.set('segment',contactSegment);},mount:()=>{
    window.PrototypeLayout.prepare('contacts',{hasTabs:!!(config.route.query?.contact_id||config.route.query?.lead_id||config.route.query?.id)});$('.skip-link').href=location.href.split('#')[0]+'#contacts-page';$('.skip-link').textContent='Aller aux contacts';
    $('#global-search').placeholder='Rechercher un contact…';$('#global-search').setAttribute('aria-label','Rechercher dans les contacts');
    const ready=async()=>{try{await ensureContacts();await window.PrototypeContactsPage.activate();const lead=Number(config.route.query?.lead_id),initial=Number(config.route.query?.contact_id||config.route.query?.id);if(!W.opened().length){if(Number.isSafeInteger(initial)&&initial>0)await openRecord(initial,'contact');else if(Number.isSafeInteger(lead)&&lead>0)await openRecord(lead);}chrome();}catch(error){W.clearLoading();$('#contacts-page').innerHTML=empty({title:'Contacts indisponibles',detail:error.message,action:'retry-contacts-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-contacts-page':()=>{void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureContacts();return window.PrototypeContactsPage.search(query);},id=>openRecord(id,'contact'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeContactsPage?.reload({quiet:true});});
  }}).page('wishlists',{match:()=>page==='wishlists',list:'favoris clients',mount:()=>{
    window.PrototypeLayout.prepare('wishlists',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#wishlists-page';$('.skip-link').textContent='Aller aux favoris clients';
    $('#global-search').placeholder='Rechercher un favori…';$('#global-search').setAttribute('aria-label','Rechercher dans les favoris clients');
    const ready=async()=>{try{await ensureWishlists();await window.PrototypeWishlistPage.activate();chrome();}catch(error){$('#wishlists-page').innerHTML=empty({title:'Favoris clients indisponibles',detail:error.message,action:'retry-wishlists-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-wishlists-page':()=>{wishlistsTask=null;void ready();}}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureWishlists();return window.PrototypeWishlistPage.search(query);},id=>openRecord(id,'contact'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeWishlistPage?.reload({quiet:true});});
  }}).page('newsletter',{match:()=>newsletterPage,list:'inscriptions newsletter',mount:()=>{
    window.PrototypeLayout.prepare('newsletter',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#newsletter-page';$('.skip-link').textContent='Aller à la newsletter';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureNewsletter();await window.PrototypeNewsletterPage.activate();chrome();}catch(error){$('#newsletter-page').innerHTML=empty({title:'Newsletter indisponible',detail:error.message,action:'retry-newsletter-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-newsletter-page':()=>{newsletterTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeNewsletterPage?.reload({quiet:true});});
  }}).page('blacklist-requests',{match:()=>blacklistPage,list:'demandes de blacklist',mount:()=>{
    window.PrototypeLayout.prepare('blacklist-requests',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#blacklist-requests-page';$('.skip-link').textContent='Aller aux demandes de blacklist';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureBlacklistRequests();await window.PrototypeBlacklistRequestsPage.activate();chrome();}catch(error){$('#blacklist-requests-page').innerHTML=empty({title:'Demandes de blacklist indisponibles',detail:error.message,action:'retry-blacklist-requests-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-blacklist-requests-page':()=>{blacklistTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeBlacklistRequestsPage?.reload({quiet:true});});
  }}).page('my-evaluations',{match:()=>myEvaluationsPage,list:'évaluations',mount:()=>{
    // « Mes évaluations » (#649): read only, no deep link (a row has no shareable identifier).
    W.region('my-evaluations','my-evaluations-page');
    window.PrototypeLayout.prepare('my-evaluations',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#my-evaluations-page';$('.skip-link').textContent='Aller à mes évaluations';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureMyEvaluations();await window.PrototypeMyEvaluationsPage.activate();chrome();}catch(error){W.clearLoading();$('#my-evaluations-page').innerHTML=empty({title:'Évaluations indisponibles',detail:error.message,action:'retry-my-evaluations-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-my-evaluations-page':()=>{myEvaluationsTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeMyEvaluationsPage?.reload({quiet:true});});
  }}).page('loyalty',{match:()=>loyaltyPage,list:'points de fidélité',opens:route=>route.contact_id?'contact':null,mount:()=>{
    // « Fidélité » (#652): the loyalty register; ?contact_id= opens that contact and ?tab= chooses the view, as the classic page.
    const initial=Number(config.route.query?.contact_id)||0;W.region('loyalty','loyalty-page');
    window.PrototypeLayout.prepare('loyalty',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#loyalty-page';$('.skip-link').textContent='Aller à la fidélité';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureLoyalty();await window.PrototypeLoyaltyPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'contact');chrome();}catch(error){W.clearLoading();$('#loyalty-page').innerHTML=empty({title:'Fidélité indisponible',detail:error.message,action:'retry-loyalty-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-loyalty-page':()=>{loyaltyTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeLoyaltyPage?.reload({quiet:true});});
  }}).page('travel-promotions',{match:()=>travelPromotionsPage,list:'codes promo',opens:route=>route.promotion_id?'promotion':null,mount:()=>{
    // « Codes promo » (#653): the travel codes; ?promotion_id= opens that code's record, as the classic editor link.
    const initial=Number(config.route.query?.promotion_id)||0;W.region('travel-promotions','travel-promotions-page');
    window.PrototypeLayout.prepare('travel-promotions',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#travel-promotions-page';$('.skip-link').textContent='Aller aux codes promo';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureTravelPromotions();await window.PrototypeTravelPromotionsPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'promotion');chrome();}catch(error){W.clearLoading();$('#travel-promotions-page').innerHTML=empty({title:'Codes promo indisponibles',detail:error.message,action:'retry-travel-promotions-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-travel-promotions-page':()=>{travelPromotionsTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeTravelPromotionsPage?.reload({quiet:true});});
  }}).page('commerce',{match:()=>commercePage,list:'éléments de la boutique',opens:route=>route.product_id?'product':null,mount:()=>{
    // « Boutique » (#654): the classic page's tabs, ?tab= as its menu entries; ?product_id= opens that product's record.
    const initial=Number(config.route.query?.product_id)||0;W.region('commerce','commerce-page');
    window.PrototypeLayout.prepare('commerce',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#commerce-page';$('.skip-link').textContent='Aller à la boutique';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureCommerce();await window.PrototypeCommercePage.activate();if(initial&&!W.opened().length)await openRecord(initial,'product');chrome();}catch(error){W.clearLoading();$('#commerce-page').innerHTML=empty({title:'Boutique indisponible',detail:error.message,action:'retry-commerce-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-commerce-page':()=>{commerceTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeCommercePage?.reload({quiet:true});});
  }}).page('emails',{match:()=>emailsPage,list:'envois',mount:()=>{
    // « Emails » (#657): the classic centre's views, ?view= as the classic page; « Suivi des envois » lists the outbox.
    W.region('emails','emails-page');window.PrototypeLayout.prepare('emails',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#emails-page';$('.skip-link').textContent='Aller aux emails';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureEmails();await window.PrototypeEmailsPage.activate();chrome();}catch(error){W.clearLoading();$('#emails-page').innerHTML=empty({title:'Emails indisponibles',detail:error.message,action:'retry-emails-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-emails-page':()=>{emailsTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeEmailsPage?.reload({quiet:true});});
  }}).page('whatsapp-templates',{match:()=>waTemplatesPage,list:'modèles WhatsApp',mount:()=>{
    // « Marketing › Modèles WhatsApp » (#966): Meta's templates on the shared table; « Synchroniser » reads them again.
    W.region('whatsapp-templates','whatsapp-templates-page');window.PrototypeLayout.prepare('whatsapp-templates',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#whatsapp-templates-page';$('.skip-link').textContent='Aller aux modèles WhatsApp';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureWaTemplates();await window.PrototypeWhatsAppTemplatesPage.activate();chrome();}catch(error){W.clearLoading();$('#whatsapp-templates-page').innerHTML=empty({title:'Modèles WhatsApp indisponibles',detail:error.message,action:'retry-whatsapp-templates-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-whatsapp-templates-page':()=>{waTemplatesTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeWhatsAppTemplatesPage?.reload({quiet:true});});
  }}).page('whatsapp',{match:()=>whatsappPage,list:'messages',mount:()=>{
    // « WhatsApp » (#658): the classic page; « Journal » lists the messages sent, ?view= keeps the open view.
    W.region('whatsapp','whatsapp-page');window.PrototypeLayout.prepare('whatsapp',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#whatsapp-page';$('.skip-link').textContent='Aller aux messages WhatsApp';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureWhatsApp();await window.PrototypeWhatsAppPage.activate();chrome();}catch(error){W.clearLoading();$('#whatsapp-page').innerHTML=empty({title:'WhatsApp indisponible',detail:error.message,action:'retry-whatsapp-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-whatsapp-page':()=>{whatsappTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeWhatsAppPage?.reload({quiet:true});});
  }}).page('team-evaluations',{match:()=>teamEvaluationsPage,list:'évaluations équipe',opens:route=>route.evaluation_id?'team-evaluation':null,mount:()=>{
    // « Évaluations équipe » (#648); ?evaluation_id= opens that evaluation, as the classic page.
    const initial=Number(config.route.query?.evaluation_id)||0;W.region('team-evaluations','team-evaluations-page');
    window.PrototypeLayout.prepare('team-evaluations',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#team-evaluations-page';$('.skip-link').textContent='Aller aux évaluations équipe';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureTeamEvaluations();await window.PrototypeTeamEvaluationsPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'team-evaluation');chrome();}catch(error){W.clearLoading();$('#team-evaluations-page').innerHTML=empty({title:'Évaluations équipe indisponibles',detail:error.message,action:'retry-team-evaluations-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-team-evaluations-page':()=>{teamEvaluationsTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeTeamEvaluationsPage?.reload({quiet:true});});
  }}).page('terrain',{match:()=>page==='terrain',mount:()=>{
    // Field app (#830): the accompagnateur's trips through the field API, phone first, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Terrain');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à mes voyages';
    const ready=async()=>{try{assetStyle('personal-pages.css');assetStyle('field-app.css');for(const name of ['field-sync.js','field-app.js'])await editionScript(name);fieldController?.destroy();fieldController=window.TriplanNextFieldApp.mount(host,{notice:notify});await fieldController.ready;}catch(error){host.innerHTML=empty({title:'Terrain indisponible',detail:error.message,action:'retry-field-app',label:'Réessayer'});}};
    W.extend({actions:{'retry-field-app':()=>{void ready();}}});void ready();window.TriplanNextEditor.watchHeartbeat?.(()=>fieldController?.heartbeat?.());
  }}).page('team-evaluation',{match:()=>page==='team-evaluation',mount:()=>{
    // Team evaluation form (#647): the signed-in member's own evaluation, full width; the server decides who may answer.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Évaluation équipe');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à l’évaluation';
    const ready=async()=>{try{assetStyle('team-evaluation.css');await editionScript('team-evaluation.js');teamEvaluation?.destroy();teamEvaluation=window.TriplanNextTeamEvaluation.mount(host,{id:config.route.query?.evaluation_id||'',preview:config.route.query?.preview==='1'});await teamEvaluation.ready;}catch(error){host.innerHTML=empty({title:'Évaluation indisponible',detail:error.message,action:'retry-team-evaluation-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-team-evaluation-page':()=>{void ready();}}});void ready();
  }}).page('prestataires',{match:()=>page==='prestataires',list:'prestataires',opens:route=>route.tab!=='tarifs-transport'&&(route.provider_id||route.id)?'provider':null,mount:()=>{
    // Prestataires (#645): the directory and its records in the split layout; « Tarifs transport » (#871) stays a full-width working table.
    const grid=$('#dashboards-page');let view=config.route.query?.tab==='tarifs-transport'?'tarifs-transport':'prestataires',deepLink=Number(config.route.query?.provider_id||config.route.query?.id),switching=Promise.resolve();
    const setTab=()=>{const url=new URL(location.href);if(view==='tarifs-transport')url.searchParams.set('tab',view);else url.searchParams.delete('tab');history.replaceState(history.state,'',url);};
    const listView=async()=>{
      view='prestataires';prestatairesView.current=view;setTab();grid.hidden=true;$('#split-layout').hidden=false;$('#global-search').disabled=false;
      $('#global-search').placeholder='Rechercher un prestataire…';$('#global-search').setAttribute('aria-label','Rechercher dans les prestataires');$('.skip-link').href=location.href.split('#')[0]+'#providers-page';$('.skip-link').textContent='Aller aux prestataires';
      window.PrototypeLayout.prepare('prestataires',{hasTabs:W.opened().length>0||Number.isSafeInteger(deepLink)&&deepLink>0});
      try{await ensureProviderPage();if(view!=='prestataires')return;await window.PrototypeProviderPage.activate();if(Number.isSafeInteger(deepLink)&&deepLink>0&&!W.opened().length){const id=deepLink;deepLink=0;await openRecord(id,'provider');}chrome();}
      catch(error){W.clearLoading();$('#providers-page').innerHTML=empty({title:'Prestataires indisponibles',detail:error.message,action:'retry-providers-page',label:'Réessayer'});}
    };
    const gridView=async()=>{
      if(window.PrototypeProviderPage?.hasPending?.()){notify('Attendez la fin de l’action en cours.');return;}
      window.PrototypeProviderPage?.deactivate();view='tarifs-transport';prestatairesView.current=view;setTab();
      $('#split-layout').hidden=true;grid.hidden=false;grid.setAttribute('aria-label','Tarifs transport');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux tarifs transport';
      if(prestatairesPage)return;
      try{assetStyle('prestataires.css');for(const name of ['vendor/transport-prices.js','prestataires-page.js'])await editionScript(name);prestatairesPage=window.TriplanNextPrestataires.mount(grid,{config,notice:notify,onView:next=>prestatairesView(next)});await prestatairesPage.ready;}
      catch(error){prestatairesPage?.destroy();prestatairesPage=null;grid.innerHTML=empty({title:'Tarifs transport indisponibles',detail:error.message,action:'retry-prestataires',label:'Réessayer'});}
    };
    // One switch at a time; each view keeps its state while the other is shown.
    prestatairesView=next=>{switching=switching.then(()=>next==='tarifs-transport'?gridView():listView());return switching;};
    prestatairesView.current=view;
    W.extend({actions:{'retry-prestataires':()=>{void prestatairesView('tarifs-transport');},'retry-providers-page':()=>{providerPageTask=null;void prestatairesView('prestataires');}}});
    void prestatairesView(view);
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureProviderPage();return window.PrototypeProviderPage.search(query);},id=>openRecord(id,'provider'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-prestatairesHeartbeat<30000)return;prestatairesHeartbeat=Date.now();return prestatairesView.current==='tarifs-transport'?prestatairesPage?.heartbeat():window.PrototypeProviderPage?.reload({quiet:true});});
  }}).page('client-duplicates',{match:()=>page==='client-duplicates',mount:()=>{
    // « Doublons clients » (#638): the DRY review, full width; a comparison holds its own 3-minute pair reservation, not a record lease.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Doublons clients');$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux doublons clients';$('#global-search').disabled=true;
    const ready=async()=>{try{assetStyle('contact-extras.css');assetStyle('client-duplicates.css');await editionScript('client-duplicates-page.js');clientDuplicates?.destroy();clientDuplicates=window.TriplanNextClientDuplicates.mount(host,{notice:notify});}catch(error){host.innerHTML=empty({title:'Doublons clients indisponibles',detail:error.message,action:'retry-client-duplicates',label:'Réessayer'});}};
    W.extend({actions:{'retry-client-duplicates':()=>{void ready();}}});void ready();
  }}).page('explicit-sources',{match:()=>page==='explicit-sources',mount:()=>{
    // « Sources explicites » (#635): the DRY merge of declared lead sources, its history and restoration, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Sources explicites');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux sources explicites';
    const ready=async()=>{try{assetStyle('client-duplicates.css');assetStyle('data-recovery.css');await editionScript('explicit-sources-page.js');explicitSources?.destroy();explicitSources=window.TriplanNextExplicitSources.mount(host,{notice:notify});await explicitSources.ready;}catch(error){host.innerHTML=empty({title:'Sources explicites indisponibles',detail:error.message,action:'retry-explicit-sources',label:'Réessayer'});}};
    W.extend({actions:{'retry-explicit-sources':()=>{void ready();}}});void ready();
  }}).page('data-recovery',{match:()=>page==='data-recovery',mount:()=>{
    // « Migrations & corrections techniques » (#668): the classic DRY / Recovery tools, one at a time, full width; #tool opens one.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Migrations & corrections techniques');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux migrations et corrections';
    const ready=async()=>{try{assetStyle('client-duplicates.css');assetStyle('data-recovery.css');await editionScript('data-recovery-evaluations.js');await editionScript('data-recovery-page.js');dataRecovery?.destroy();dataRecovery=window.TriplanNextDataRecovery.mount(host,{...(config.dataRecovery||{}),baseUrl:config.baseUrl,allowedPages:config.allowedPages||[],notice:notify,confirm:spec=>window.CrmConfirm.open(spec)});await dataRecovery.ready;}catch(error){host.innerHTML=empty({title:'Migrations & corrections techniques indisponibles',detail:error.message,action:'retry-data-recovery',label:'Réessayer'});}};
    W.extend({actions:{'retry-data-recovery':()=>{void ready();}}});void ready();
  }}).page('destination-form',{match:()=>page==='destination-form',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Formulaires de réservation');$('.skip-link').href='#dashboards-page';$('.skip-link').textContent='Aller aux formulaires';$('#global-search').disabled=true;
    const ready=async()=>{try{await ensureBookingForms();window.CrmBookingFormsPage.mount(host);}catch(error){host.innerHTML=empty({title:'Formulaires indisponibles',detail:error.message,action:'retry-booking-forms',label:'Réessayer'});}};
    W.extend({actions:{'retry-booking-forms':()=>{void ready();}}});void ready();
  }}).page('marketing-settings',{match:()=>page==='marketing-settings',mount:()=>{
    // « Marketing › Réglages » (#959): the module switch and the emergency stop, full width; MarketingGate decides each right.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Réglages marketing');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux réglages marketing';
    const ready=async()=>{try{assetStyle('marketing-settings.css');await editionScript('marketing-settings.js');marketingSettings?.destroy();marketingSettings=window.TriplanNextMarketingSettings.mount(host,{notice:notify});await marketingSettings.ready;}catch(error){host.innerHTML=empty({title:'Réglages marketing indisponibles',detail:error.message,action:'retry-marketing-settings',label:'Réessayer'});}};
    W.extend({actions:{'retry-marketing-settings':()=>{void ready();}}});void ready();
  }}).page('campaigns',{match:()=>page==='campaigns',mount:()=>{
    // « Marketing › Campagnes » (#968): WhatsApp campaigns, their preparation, test, launch and follow-up, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Campagnes');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux campagnes';
    const ready=async()=>{try{assetStyle('campaigns.css');assetStyle('fill-departures.css');assetStyle('journeys.css');await Promise.all([editionScript('fill-departures.js'),editionScript('journeys.js'),editionScript('campaigns-page.js')]);campaignsPage?.destroy();campaignsPage=window.TriplanNextCampaigns.mount(host,{notice:notify});await campaignsPage.ready;}catch(error){host.innerHTML=empty({title:'Campagnes indisponibles',detail:error.message,action:'retry-campaigns',label:'Réessayer'});}};
    W.extend({actions:{'retry-campaigns':()=>{void ready();}}});void ready();
  }}).page('marketing-emails',{match:()=>page==='marketing-emails',mount:()=>{
    // « Marketing › Emails marketing » (#972): the reputation of each sending sub-domain, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Emails marketing');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux emails marketing';
    const ready=async()=>{try{assetStyle('email-reputation.css');await editionScript('email-reputation-page.js');emailReputation?.destroy();emailReputation=window.TriplanNextEmailReputation.mount(host,{notice:notify});await emailReputation.ready;}catch(error){host.innerHTML=empty({title:'Emails marketing indisponibles',detail:error.message,action:'retry-email-reputation',label:'Réessayer'});}};
    W.extend({actions:{'retry-email-reputation':()=>{void ready();}}});void ready();
  }}).page('audiences',{match:()=>page==='audiences',mount:()=>{
    // « Marketing › Audiences » (#963): the saved audiences, their criteria and who each channel reaches, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Audiences');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux audiences';
    const ready=async()=>{try{assetStyle('audiences.css');await editionScript('audiences-page.js');audiencesPage?.destroy();audiencesPage=window.TriplanNextAudiences.mount(host,{notice:notify});await audiencesPage.ready;}catch(error){host.innerHTML=empty({title:'Audiences indisponibles',detail:error.message,action:'retry-audiences',label:'Réessayer'});}};
    W.extend({actions:{'retry-audiences':()=>{void ready();}}});void ready();
  }}).page('inbox',{match:()=>page==='inbox',mount:()=>{
    // « Marketing › Boîte de réception » (#977): the WhatsApp conversations beside the open one, full width; ?conversation= opens one.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Boîte de réception');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à la boîte de réception';
    const ready=async()=>{try{assetStyle('inbox.css');await editionScript('inbox-page.js');inboxPage?.destroy();inboxPage=window.TriplanNextInbox.mount(host,{notice:notify,conversation:config.route.query?.conversation});await inboxPage.ready;}catch(error){host.innerHTML=empty({title:'Boîte de réception indisponible',detail:error.message,action:'retry-inbox',label:'Réessayer'});}};
    W.extend({actions:{'retry-inbox':()=>{void ready();}}});void ready();
  }}).page('waitlist',{match:()=>page==='waitlist',mount:()=>{
    // « Listes d’attente » (#704, #989): the « Me prévenir » registrations, their follow-up and the automatic alerts, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Listes d’attente');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux listes d’attente';
    const ready=async()=>{try{assetStyle('waitlist.css');await editionScript('waitlist-page.js');waitlistPage?.destroy();waitlistPage=window.TriplanNextWaitlist.mount(host,{notice:notify});await waitlistPage.ready;}catch(error){host.innerHTML=empty({title:'Listes d’attente indisponibles',detail:error.message,action:'retry-waitlist',label:'Réessayer'});}};
    W.extend({actions:{'retry-waitlist':()=>{void ready();}}});void ready();
  }}).page('website-content',{match:()=>page==='website-content',mount:()=>{
    // « Contenu du site » (#665): the classic editor of the public pages' texts and images, full width; ?page_tab= opens a page.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Contenu du site');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au contenu du site';
    const ready=async()=>{try{assetStyle('website-content.css');await editionScript('website-content-page.js');websiteContent?.destroy();websiteContent=window.TriplanNextWebsiteContent.mount(host,{page:config.route.query?.page_tab,notice:notify});await websiteContent.ready;}catch(error){host.innerHTML=empty({title:'Contenu du site indisponible',detail:error.message,action:'retry-website-content',label:'Réessayer'});}};
    W.extend({actions:{'retry-website-content':()=>{void ready();}}});void ready();
  }}).page('seo',{match:()=>page==='seo',mount:()=>{
    // « Référencement (SEO) » (#665): the classic SEO overview and pages, full width; ?tab= opens a tab. Charts come from the dashboards' module.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Référencement (SEO)');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au référencement';
    const ready=async()=>{try{assetStyle('seo.css');await editionScript('dashboard-charts.js').catch(()=>{});await editionScript('seo-page.js');seoPage?.destroy();seoPage=window.TriplanNextSeo.mount(host,{tab:config.route.query?.tab,modal,notice:notify});await seoPage.ready;}catch(error){host.innerHTML=empty({title:'Référencement indisponible',detail:error.message,action:'retry-seo',label:'Réessayer'});}};
    W.extend({actions:{'retry-seo':()=>{void ready();}}});void ready();
  }}).page('ga4-loader',{match:()=>page==='ga4-loader',mount:()=>{
    // « Google Analytics 4 » (#666 part 2): the classic loader, full width, over its unchanged triplan_ga4_loader action.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Google Analytics 4');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à Google Analytics 4';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');await editionScript('ga4-loader-page.js');ga4Loader?.destroy();ga4Loader=window.TriplanNextGa4Loader.mount(host,{config:config.ga4Loader||{}});await ga4Loader.ready;}catch(error){host.innerHTML=empty({title:'Google Analytics 4 indisponible',detail:error.message,action:'retry-ga4-loader',label:'Réessayer'});}};
    W.extend({actions:{'retry-ga4-loader':()=>{void ready();}}});void ready();
  }}).page('meta-campaign-loader',{match:()=>page==='meta-campaign-loader',mount:()=>{
    // « Chargeur de campagnes Meta » (#666 part 2): the classic loader, full width, over its unchanged triplan_meta_campaign_loader action.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Chargeur de campagnes Meta');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au chargeur de campagnes Meta';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');await editionScript('meta-loader-page.js');metaLoader?.destroy();metaLoader=window.TriplanNextMetaLoader.mount(host,{config:config.metaLoader||{}});await metaLoader.ready;}catch(error){host.innerHTML=empty({title:'Chargeur de campagnes Meta indisponible',detail:error.message,action:'retry-meta-loader',label:'Réessayer'});}};
    W.extend({actions:{'retry-meta-loader':()=>{void ready();}}});void ready();
  }}).page('tracking-simulator',{match:()=>page==='tracking-simulator',mount:()=>{
    // « Simulateur de tracking » (#667): the classic tracking map and simulation, full width, over the unchanged tracking_diagnostics and tracking_simulate actions.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Simulateur de tracking');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au simulateur de tracking';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('tracking-simulator.css');await editionScript('tracking-simulator-page.js');trackingSimulator?.destroy();trackingSimulator=window.TriplanNextTrackingSimulator.mount(host,{confirm:spec=>window.CrmConfirm.open(spec),keysUrl:config.allowedPages.includes('api-keys')?config.baseUrl+'api-keys?tab=meta':''});await trackingSimulator.ready;}catch(error){host.innerHTML=empty({title:'Simulateur de tracking indisponible',detail:error.message,action:'retry-tracking-simulator',label:'Réessayer'});}};
    W.extend({actions:{'retry-tracking-simulator':()=>{void ready();}}});void ready();
  }}).page('cron-audit',{match:()=>page==='cron-audit',mount:()=>{
    // « Tâches planifiées » (#668): the classic scheduled-jobs audit, full width, read through triplan_next_cron_audit; « Exécuter » and « Tester » call the unchanged run_scheduled_action_now action.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Tâches planifiées');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux tâches planifiées';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('cron-audit.css');await editionScript('cron-audit-page.js');cronAudit?.destroy();cronAudit=window.TriplanNextCronAudit.mount(host,{notice:notify,confirm:spec=>window.CrmConfirm.open(spec),whatsappUrl:config.allowedPages.includes('whatsapp')?config.baseUrl+'whatsapp':''});await cronAudit.ready;}catch(error){host.innerHTML=empty({title:'Tâches planifiées indisponibles',detail:error.message,action:'retry-cron-audit',label:'Réessayer'});}};
    W.extend({actions:{'retry-cron-audit':()=>{void ready();}}});void ready();
 }}).page('evaluation-forms',{match:()=>page==='evaluation-forms',mount:()=>{
    // « Formulaires d’évaluation » (#650): the classic configuration of the six evaluation forms, full width; ?type= opens one.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Formulaires d’évaluation');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux formulaires d’évaluation';
    const ready=async()=>{try{assetStyle('evaluation-forms.css');await editionScript('evaluation-forms-page.js');evaluationForms?.destroy();evaluationForms=window.TriplanNextEvaluationForms.mount(host,{type:config.route.query?.type,notice:notify,confirm:spec=>window.CrmConfirm.open(spec)});await evaluationForms.ready;}catch(error){host.innerHTML=empty({title:'Formulaires d’évaluation indisponibles',detail:error.message,action:'retry-evaluation-forms',label:'Réessayer'});}};
    W.extend({actions:{'retry-evaluation-forms':()=>{void ready();}}});void ready();
  }}).page('lifecycle-workflows',{match:()=>page==='lifecycle-workflows',mount:()=>{
    // « Cycles de vie et workflows » (#664): the classic lifecycle and workflow manager, full width; ?type= opens a lead type, ?tab= a tab.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Cycles de vie et workflows');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux cycles de vie';
    const ready=async()=>{try{assetStyle('lifecycles.css');await editionScript('lifecycles-page.js');lifecyclesPage?.destroy();lifecyclesPage=window.TriplanNextLifecycles.mount(host,{type:config.route.query?.type,tab:config.route.query?.tab});await lifecyclesPage.ready;}catch(error){host.innerHTML=empty({title:'Cycles de vie indisponibles',detail:error.message,action:'retry-lifecycles',label:'Réessayer'});}};
    W.extend({actions:{'retry-lifecycles':()=>{void ready();}}});void ready();
  }}).page('notification-settings',{match:()=>page==='notification-settings',mount:()=>{
    // « Notifications push » (#659): the classic push subscriptions per user and lead type, the devices and the test push, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Notifications push');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux notifications push';
    const ready=async()=>{try{assetStyle('push-settings.css');await editionScript('push-settings-page.js');pushSettings?.destroy();pushSettings=window.TriplanNextPushSettings.mount(host,{notice:notify});await pushSettings.ready;}catch(error){host.innerHTML=empty({title:'Notifications push indisponibles',detail:error.message,action:'retry-push-settings',label:'Réessayer'});}};
    W.extend({actions:{'retry-push-settings':()=>{void ready();}}});void ready();
  }}).page('api-keys',{match:()=>page==='api-keys',mount:()=>{
    // « Clés API & intégrations » (#666): the classic integrations form, one tab per provider, full width; ?tab= opens a tab.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Clés API & intégrations');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux clés API';
    const ready=async()=>{try{assetStyle('api-keys.css');await editionScript('api-keys-page.js');apiKeysPage?.destroy();apiKeysPage=window.TriplanNextApiKeys.mount(host,{tab:config.route.query?.tab,notice:notify});await apiKeysPage.ready;}catch(error){host.innerHTML=empty({title:'Clés API indisponibles',detail:error.message,action:'retry-api-keys',label:'Réessayer'});}};
    W.extend({actions:{'retry-api-keys':()=>{void ready();}}});void ready();
  }}).page('triplan-options',{match:()=>page==='triplan-options',mount:()=>{
    // « Options Triplan » (#663): the classic options page, one tab per section, full width; ?tab= opens a tab. Saves through the classic handlers.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Options Triplan');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux options Triplan';
    const ready=async()=>{try{assetStyle('triplan-options.css');await editionScript('triplan-options-page.js');triplanOptionsPage?.destroy();triplanOptionsPage=window.TriplanNextTriplanOptions.mount(host,{tab:config.route.query?.tab,notice:notify});await triplanOptionsPage.ready;}catch(error){host.innerHTML=empty({title:'Options Triplan indisponibles',detail:error.message,action:'retry-triplan-options',label:'Réessayer'});}};
    W.extend({actions:{'retry-triplan-options':()=>{void ready();}}});void ready();
  }}).page('finance',{match:()=>page==='finance',mount:()=>{
    // « Finance » (#662): the classic payment methods and targets editor, full width, over its unchanged save_crm_finance_config action.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Finance');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à la configuration finance';
    const ready=async()=>{try{assetStyle('finance.css');await editionScript('finance-page.js');financePage?.destroy();financePage=window.TriplanNextFinance.mount(host,{config:config.finance,canEdit:!!config.financeEditor?.canEdit,notice:notify,confirm:spec=>window.CrmConfirm.open(spec)});await financePage.ready;}catch(error){host.innerHTML=empty({title:'Configuration finance indisponible',detail:error.message,action:'retry-finance',label:'Réessayer'});}};
    W.extend({actions:{'retry-finance':()=>{void ready();}}});void ready();
  }}).page('object-history',{match:()=>page==='object-history',mount:()=>{
    // « Historique des fiches » (#668): the classic record history (versions, comparison, restore), full width, over the unchanged triplan_object_history action.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Historique des fiches');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à l’historique des fiches';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('object-history.css');await editionScript('object-history-page.js');objectHistory?.destroy();objectHistory=window.TriplanNextObjectHistory.mount(host,{...(config.objectHistory||{}),canView:config.canViewRevisions===true,notice:notify});await objectHistory.ready;}catch(error){host.innerHTML=empty({title:'Historique des fiches indisponible',detail:error.message,action:'retry-object-history',label:'Réessayer'});}};
    W.extend({actions:{'retry-object-history':()=>{void ready();}}});void ready();
  }}).page('docs',{match:()=>page==='docs',mount:()=>{
    // « Docs » (#668): the classic guides list and, with ?doc=, one guide rendered from its classic partial, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Documentation');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à la documentation';
    const ready=async()=>{try{assetStyle('docs.css');await editionScript('docs-page.js');docsPage?.destroy();docsPage=window.TriplanNextDocs.mount(host,{doc:config.route.query?.doc,baseUrl:config.baseUrl});await docsPage.ready;}catch(error){host.innerHTML=empty({title:'Documentation indisponible',detail:error.message,action:'retry-docs',label:'Réessayer'});}};
    W.extend({actions:{'retry-docs':()=>{void ready();}}});void ready();
  }}).page('dashboard-marketing-costs',{match:()=>adCostsPage,mount:()=>{
    // « Coûts & publicités » (#651): the production costs page, full width, over its unchanged dashboard_* actions.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Coûts & publicités');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux coûts et publicités';
    const ready=async()=>{try{assetStyle('ad-costs.css');await editionScript('ad-costs-data.js');await editionScript('ad-costs-page.js');adCosts?.destroy();adCosts=window.PrototypeAdCostsPage.mount(host,{...(config.adCosts||{}),notice:notify,confirm:spec=>window.CrmConfirm.open(spec),dashboardUrl:config.allowedPages.includes('dashboard-marketing')?config.baseUrl+'dashboard-marketing':''});await adCosts.ready;}catch(error){host.innerHTML=empty({title:'Coûts & publicités indisponibles',detail:error.message,action:'retry-ad-costs',label:'Réessayer'});}};
    W.extend({actions:{'retry-ad-costs':()=>{void ready();}}});void ready();
  }});
  // « RH › Employés » (#1368): the private employee files through triplan_next_employees, which checks the HR right
  // (page rh.employees and action hr.files) on every request; ?user_id= opens that file. Holders of the right also get
  // « Fiche employé » on a user record (Utilisateurs, Accompagnateurs).
  let employeesTask;
  const employeeFiles=!!config.allowedPages?.includes('employees')&&config.recordActions?.['hr.files']!==false;
  function ensureEmployees(){
    return employeesTask ||= (async()=>{W.region('employees','employees-page');assetStyle('employees.css');for(const name of ['employees-data.js','employees.js','employees-page.js'])await editionScript(name);window.PrototypeEmployeesPage.mount({open:id=>openRecord(id,'employee'),notice:notify,modal});})().catch(error=>{employeesTask=null;throw error;});
  }
  crmHost.kind('employee',{icon:'id-card',label:'employé',shape:'contactWorkspace',keep:true,ensure:ensureEmployees,
    load:(id,options)=>window.TriplanNextEmployees.get(Number(id),options),render:record=>window.PrototypeEmployees.render(record),
    mount(record,api){const key=api.key;api.attach('employee','.employee-workspace',placeholder=>window.PrototypeEmployees.mount(placeholder,record,{notify,confirm:spec=>window.CrmConfirm.open(spec),
      onSaved:fresh=>{records.set(key,fresh);chrome();window.PrototypeEmployeesPage?.update(fresh);},onReconciled:fresh=>{records.set(key,fresh);chrome();window.PrototypeEmployeesPage?.update(fresh);},onChange:()=>syncSaveState()}),
      controller=>controller?.sync?.(record));}});
  crmHost.page('employees',{match:()=>page==='employees',list:'employés',opens:route=>route.user_id?'employee':null,mount:()=>{
    const initial=Number(config.route.query?.user_id)||0;W.region('employees','employees-page');
    window.PrototypeLayout.prepare('employees',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#employees-page';$('.skip-link').textContent='Aller aux employés';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureEmployees();await window.PrototypeEmployeesPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'employee');chrome();}catch(error){W.clearLoading();$('#employees-page').innerHTML=empty({title:'Employés indisponibles',detail:error.message,action:'retry-employees-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-employees-page':()=>{employeesTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of recordModules.values()){void entry.controllers.employee?.heartbeat?.().catch(()=>{});void entry.controllers.leave?.heartbeat?.();void entry.controllers['equipment-card']?.heartbeat?.();}if(document.hidden||interacting())return;return window.PrototypeEmployeesPage?.reload({quiet:true});});
  }});
  W.extend({selected(selected,opened){window.PrototypeEmployeesPage?.selected(selected,opened);}});
  // « RH › Caisses » (#1373): the accompagnateurs' cash through triplan_next_cash, which checks the cash right on every
  // request; ?user_id= opens that person's cash. « Avance » opens the shared dialog from the list or from the person.
  let cashTask;
  function cashSaved(fresh){const key='cash:'+fresh.id,entry=recordModules.get(key);if(!entry)return;records.set(key,fresh);entry.controllers.cash?.sync?.(fresh);chrome();}
  function ensureCash(){
    return cashTask ||= (async()=>{W.region('cash','cash-page');assetStyle('cash.css');for(const name of ['cash-data.js','cash.js','cash-page.js'])await editionScript(name);window.PrototypeCashPage.mount({open:id=>openRecord(id,'cash'),notice:notify,modal,confirm:spec=>window.CrmConfirm.open(spec),saved:cashSaved,reread:id=>void recordModules.get('cash:'+id)?.controllers.cash?.heartbeat?.().catch(()=>{})});})().catch(error=>{cashTask=null;throw error;});
  }
  crmHost.kind('cash',{icon:'cash-register',label:'caisse',shape:'contactWorkspace',keep:true,ensure:ensureCash,
    load:(id,options)=>window.TriplanNextCash.get(Number(id),options),render:record=>window.PrototypeCash.render(record),
    mount(record,api){const key=api.key;api.attach('cash','.cash-workspace',placeholder=>window.PrototypeCash.mount(placeholder,record,{notify,
      advance:current=>void window.PrototypeCashPage.advance({id:current.id,name:current.name}).catch(error=>notify(error.message)),
      onReconciled:fresh=>{records.set(key,fresh);chrome();window.PrototypeCashPage?.update(fresh);}}),
      controller=>controller?.sync?.(record));}});
  crmHost.page('cash',{match:()=>page==='cash',list:'caisses',opens:route=>route.user_id?'cash':null,mount:()=>{
    const initial=Number(config.route.query?.user_id)||0;W.region('cash','cash-page');
    window.PrototypeLayout.prepare('cash',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#cash-page';$('.skip-link').textContent='Aller aux caisses';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureCash();await window.PrototypeCashPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'cash');chrome();}catch(error){W.clearLoading();$('#cash-page').innerHTML=empty({title:'Caisses indisponibles',detail:error.message,action:'retry-cash-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-cash-page':()=>{cashTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of recordModules.values())void entry.controllers.cash?.heartbeat?.().catch(()=>{});if(document.hidden||interacting())return;return window.PrototypeCashPage?.reload({quiet:true});});
  }});
  W.extend({selected(selected,opened){window.PrototypeCashPage?.selected(selected,opened);}});
  const userKind=crmHost.spec('user');
  if(userKind&&employeeFiles){const actions=userKind.actions,run=userKind.run;Object.assign(userKind,{
    actions:(record,ref)=>[...(actions?.(record,ref)||[]),...((record.roles||[]).some(role=>role!=='content_creator')?[{action:'employee-file',label:'Fiche employé',icon:'id-card'}]:[])],
    run:context=>context.action==='employee-file'?location.assign(config.baseUrl+'employees?user_id='+encodeURIComponent(context.ref?.id??crmHost.idOf(context.key))):run?.(context)});}
  // « Expérience » (#1431) on an accompagnateur's record in « Accompagnateurs »: every destination done, below the users
  // module's sections, read through the directory's experience operation (organisers and administrators only).
  if(userKind&&page==='accompagnateurs'){const render=userKind.render,mount=userKind.mount;Object.assign(userKind,{
    render:record=>render(record)+((record.roles||[]).includes('accompagnateur')?'<section class="card exp-section" data-experience-section><div class="card-heading"><h3>Expérience</h3></div><div data-experience-body></div></section>':''),
    mount(record,api){mount?.call(this,record,api);api.attach('experience','[data-experience-section]',placeholder=>window.TriplanNextExperience?.section(placeholder,{id:record.id,load:(id,options)=>window.TriplanNextFieldTeam.experience(id,options)}),controller=>controller?.sync?.(record));}});}
  // « Congés » (#1377) on an employee file, administrators only: kept apart from the file's data and version (leave-card.js).
  const employeeKind=crmHost.spec('employee');
  if(employeeKind&&config.leave?.administrator){const ensure=employeeKind.ensure,render=employeeKind.render,mount=employeeKind.mount;Object.assign(employeeKind,{
    async ensure(...args){await ensure(...args);assetStyle('leave.css');assetStyle('analytics-loaders.css');for(const name of ['leave.js','leave-card.js'])await editionScript(name);},
    render:record=>render(record)+window.TriplanNextLeaveCard.render(),
    mount(record,api){mount.call(this,record,api);api.attach('leave','[data-leave-card]',placeholder=>window.TriplanNextLeaveCard.mount(placeholder,{id:record.id,notice:notify,onChange:()=>syncSaveState()}),controller=>controller?.sync?.(record));}});}
  // « Mes congés » (the signed-in office colleague's own) and « RH › Congés » (administrators: requests, balances, settings)
  // (#1377), full width, through triplan_next_leave, which checks every call. ?annee= and ?leave_id= open a year and a leave: WordPress keeps ?year= for its posts and answers 404.
  let leaveView;
  W.extend({unsaved:()=>!!leaveView?.hasDraft()});
  for(const [name,label,script] of [['my-leave','Mes congés','my-leave-page.js'],['leave','Congés','leave-page.js']])crmHost.page(name,{match:()=>page===name,mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label',label);$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux congés';
    const ready=async()=>{try{for(const style of ['analytics-loaders.css','trip-pay.css','leave.css'])assetStyle(style);await editionScript('leave.js');await editionScript(script);leaveView?.destroy();
      leaveView=(name==='leave'?window.TriplanNextLeavePage:window.TriplanNextMyLeave).mount(host,{year:config.route.query?.annee,leaveId:config.route.query?.leave_id,notice:notify,employeeUrl:config.baseUrl+'employees?user_id='});await leaveView.ready;}catch(error){host.innerHTML=empty({title:'Congés indisponibles',detail:error.message,action:'retry-leave',label:'Réessayer'});}};
    W.extend({actions:{'retry-leave':()=>{void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting())return;return leaveView?.reload();});
  }});
  // « Matériel » (#1587) on an employee file: what the person holds, read only, kept apart from the file's data and version.
  if(employeeKind){const ensure=employeeKind.ensure,render=employeeKind.render,mount=employeeKind.mount;Object.assign(employeeKind,{
    async ensure(...args){await ensure(...args);assetStyle('equipment.css');await editionScript('equipment.js');},
    render:record=>render(record)+window.TriplanNextEquipment.card.render(),
    mount(record,api){mount.call(this,record,api);api.attach('equipment-card','[data-equipment-card]',placeholder=>window.TriplanNextEquipment.card.mount(placeholder,{id:record.id,url:config.allowedPages.includes('equipment')?config.baseUrl+'equipment?equipment_id=':''}),controller=>controller?.sync?.(record));}});}
  // « RH › Matériel » (#1587): everything Triplan owns and who has it, for organisers and administrators, through
  // triplan_next_equipment, which checks every call; ?equipment_id= opens an object. Its version guards each change.
  let equipmentTask;
  function ensureEquipment(){
    return equipmentTask ||= (async()=>{W.region('equipment','equipment-page');assetStyle('equipment.css');for(const name of ['equipment.js','equipment-record.js','equipment-page.js'])await editionScript(name);window.PrototypeEquipmentPage.mount({open:id=>openRecord(id,'equipment'),notice:notify,modal,confirm:spec=>window.CrmConfirm.open(spec)});})().catch(error=>{equipmentTask=null;throw error;});
  }
  const equipmentRecord=record=>({...record,name:record.label,detailsLoaded:true});
  crmHost.kind('equipment',{icon:'toolbox',label:'objet',shape:'contactWorkspace',keep:true,headerMenu:true,ensure:ensureEquipment,
    load:async(id,options)=>equipmentRecord(await window.TriplanNextEquipment.client()('read',{equipment_id:Number(id)},options)),render:record=>window.PrototypeEquipment.render(record),
    actions:record=>window.PrototypeEquipment.actions(record),run:({key,action})=>recordModules.get(key)?.controllers.equipment?.act(action),
    mount(record,api){const key=api.key;api.attach('equipment','.eq-workspace',placeholder=>window.PrototypeEquipment.mount(placeholder,record,{notify,modal,confirm:spec=>window.CrmConfirm.open(spec),
      context:()=>({...window.PrototypeEquipmentPage?.context(),me:Number(config.user?.id)||0}),onSaved:fresh=>{records.set(key,equipmentRecord(fresh));chrome();window.PrototypeEquipmentPage?.update(fresh);}}),
      controller=>controller?.sync?.(record));}});
  crmHost.page('equipment',{match:()=>page==='equipment',list:'objets',opens:route=>route.equipment_id?'equipment':null,mount:()=>{
    const initial=Number(config.route.query?.equipment_id)||0;W.region('equipment','equipment-page');
    window.PrototypeLayout.prepare('equipment',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#equipment-page';$('.skip-link').textContent='Aller au matériel';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureEquipment();await window.PrototypeEquipmentPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'equipment');chrome();}catch(error){W.clearLoading();$('#equipment-page').innerHTML=empty({title:'Matériel indisponible',detail:error.message,action:'retry-equipment-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-equipment-page':()=>{equipmentTask=null;void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of recordModules.values())void entry.controllers.equipment?.heartbeat?.().catch(()=>{});if(document.hidden||interacting())return;return window.PrototypeEquipmentPage?.reload({quiet:true});});
  }});
  W.extend({selected(selected,opened){window.PrototypeEquipmentPage?.selected(selected,opened);}});
  // « Suppressions de compte » (#1751): the customers who delete their account, through triplan_next_account_deletions, which checks
  // every call; ?deletion_id= opens one. The bookings, records and suppliers to correct open in this page's own tabs.
  let deletionsTask;
  function ensureDeletions(){
    return deletionsTask ||= (async()=>{W.region('account-deletions','account-deletions-page');assetStyle('account-deletions.css');await editionScript('account-deletions.js');await Promise.all(['account-deletions-record.js','account-deletions-page.js'].map(editionScript));window.PrototypeAccountDeletionsPage.mount({open:id=>openRecord(id,'account-deletion'),notice:notify,modal});})().catch(error=>{deletionsTask=null;throw error;});
  }
  // The tab always says who, even when the deletion has no name any more.
  const deletionRecord=deletion=>({id:deletion.id,name:window.TriplanNextDeletions.who(deletion)[0],deletion,detailsLoaded:true});
  const allowedUrl=(page,query='')=>config.allowedPages.includes(page)?config.baseUrl+page+query:'';
  crmHost.kind('account-deletion',{icon:'user-slash',label:'suppression',shape:'contactWorkspace',keep:true,ensure:ensureDeletions,
    load:async(id,options)=>deletionRecord(await window.TriplanNextDeletions.client()('read',{deletion_id:Number(id)},options)),render:record=>window.PrototypeAccountDeletion.render(record.deletion),
    mount(record,api){const key=api.key;api.attach('deletion','.ad-workspace',placeholder=>window.PrototypeAccountDeletion.mount(placeholder,record.deletion,{notify,confirm:spec=>window.CrmConfirm.open(spec),open:(id,kind)=>openRecord(id,kind),
      urls:{duplicates:allowedUrl('client-duplicates'),conversation:id=>allowedUrl('inbox','?conversation='+id),bin:type=>config.ajaxUrl.replace(/admin-ajax\.php.*$/,'edit.php?post_status=trash&post_type='+type)},
      onSaved:fresh=>{records.set(key,deletionRecord(fresh));chrome();window.PrototypeAccountDeletionsPage?.update(fresh);}}),
      controller=>controller?.sync?.(record.deletion));}});
  crmHost.page('account-deletions',{match:()=>page==='account-deletions',list:'suppressions',opens:route=>route.deletion_id?'account-deletion':null,mount:()=>{
    const initial=Number(config.route.query?.deletion_id)||0;W.region('account-deletions','account-deletions-page');
    window.PrototypeLayout.prepare('account-deletions',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#account-deletions-page';$('.skip-link').textContent='Aller aux suppressions de compte';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureDeletions();await window.PrototypeAccountDeletionsPage.activate();if(initial&&!W.opened().length)await openRecord(initial,'account-deletion');chrome();}catch(error){W.clearLoading();$('#account-deletions-page').innerHTML=empty({title:'Suppressions indisponibles',detail:error.message,action:'retry-account-deletions-page',label:'Réessayer'});}};
    W.extend({actions:{'retry-account-deletions-page':()=>{deletionsTask=null;void ready();}}});void ready();
    // Somebody comes back from another window, where they corrected something.
    document.addEventListener('visibilitychange',()=>{if(document.hidden||interacting())return;void window.PrototypeAccountDeletionsPage?.reload({quiet:true});void recordModules.get(W.selected())?.controllers.deletion?.heartbeat().catch(()=>{});});
  }});
  // Or from another tab of the page.
  let deletionShown=null;
  W.extend({selected(selected,opened){window.PrototypeAccountDeletionsPage?.selected(selected,opened);if(selected===deletionShown)return;deletionShown=selected;void recordModules.get(selected)?.controllers.deletion?.heartbeat().catch(()=>{});}});
  // « Mon matériel » (#1587): what the signed-in person must confirm and what they hold, full width; ?equipment_id= points at one.
  let myEquipment;
  crmHost.page('my-equipment',{match:()=>page==='my-equipment',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Mon matériel');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à mon matériel';
    const ready=async()=>{try{for(const style of ['analytics-loaders.css','trip-pay.css','equipment.css'])assetStyle(style);await editionScript('equipment.js');await editionScript('my-equipment-page.js');myEquipment?.destroy();
      myEquipment=window.TriplanNextMyEquipment.mount(host,{equipmentId:config.route.query?.equipment_id,notice:notify,modal,confirm:spec=>window.CrmConfirm.open(spec)});await myEquipment.ready;}catch(error){host.innerHTML=empty({title:'Matériel indisponible',detail:error.message,action:'retry-my-equipment',label:'Réessayer'});}};
    W.extend({actions:{'retry-my-equipment':()=>{void ready();}}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting())return;return myEquipment?.reload();});
  }});
  // « RH › Paie des voyages » (#1371): each trip's accompagnateur pay by departure month and the pay settings, full width,
  // through triplan_next_trip_pay, which checks the HR right (page rh.trip-pay and action hr.trip-pay) on every request.
  let tripPay;
  crmHost.page('trip-pay',{match:()=>page==='trip-pay',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Paie des voyages');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à la paie des voyages';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('trip-pay.css');await editionScript('trip-pay-page.js');tripPay?.destroy();tripPay=window.TriplanNextTripPay.mount(host,{month:config.route.query?.month,notice:notify});await tripPay.ready;}catch(error){host.innerHTML=empty({title:'Paie des voyages indisponible',detail:error.message,action:'retry-trip-pay',label:'Réessayer'});}};
    W.extend({actions:{'retry-trip-pay':()=>{void ready();}}});void ready();
  }});
  // « RH › Relevés de paie » (#1372): each Freelance accompagnateur's monthly statement, bonuses and deductions, approval and
  // payment, full width, through triplan_next_pay_statements, which checks the approval right (page rh.pay-statements and action
  // hr.approve-pay) on every request. ?month= and ?user_id= open a month and a statement.
  let payStatements;
  crmHost.page('pay-statements',{match:()=>page==='pay-statements',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Relevés de paie');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux relevés de paie';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('trip-pay.css');assetStyle('pay-statements.css');await editionScript('pay-statements-page.js');payStatements?.destroy();payStatements=window.TriplanNextPayStatements.mount(host,{month:config.route.query?.month,userId:config.route.query?.user_id,notice:notify});await payStatements.ready;}catch(error){host.innerHTML=empty({title:'Relevés de paie indisponibles',detail:error.message,action:'retry-pay-statements',label:'Réessayer'});}};
    W.extend({actions:{'retry-pay-statements':()=>{void ready();}}});void ready();
  }});
  // « RH › Paie des salariés » (#1375): the salaried staff's monthly payroll, its approval and payment, and the payroll
  // settings, full width, through triplan_next_payroll, which checks the right (page rh.payroll and action hr.approve-pay) on
  // every request. ?month= and ?user_id= open a month and a person.
  let payroll;
  crmHost.page('payroll',{match:()=>page==='payroll',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Paie des salariés');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à la paie des salariés';
    const ready=async()=>{try{for(const style of ['analytics-loaders.css','trip-pay.css','pay-statements.css','payroll.css'])assetStyle(style);await editionScript('payroll-settings.js');await editionScript('payroll-page.js');payroll?.destroy();payroll=window.TriplanNextPayroll.mount(host,{month:config.route.query?.month,userId:config.route.query?.user_id,notice:notify});await payroll.ready;}catch(error){host.innerHTML=empty({title:'Paie des salariés indisponible',detail:error.message,action:'retry-payroll',label:'Réessayer'});}};
    W.extend({actions:{'retry-payroll':()=>{void ready();}}});void ready();
  }});
  // « Ma paie » (#1372): the signed-in person's approved statements, read only, through the personal operation my_pay, which
  // serves only the signed-in account. Open to every admitted account, like « Mon calendrier ».
  let myPay;
  crmHost.page('my-pay',{match:()=>page==='my-pay',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Ma paie');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à ma paie';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('trip-pay.css');assetStyle('pay-statements.css');await editionScript('my-pay-page.js');myPay?.destroy();myPay=window.TriplanNextMyPay.mount(host,{});await myPay.ready;}catch(error){host.innerHTML=empty({title:'Ma paie indisponible',detail:error.message,action:'retry-my-pay',label:'Réessayer'});}};
    W.extend({actions:{'retry-my-pay':()=>{void ready();}}});void ready();
  }});
  // « Mon expérience » (#1431): the signed-in person's own trips per destination, read only, through the personal operation
  // my_experience, which serves only the signed-in account.
  let myExperience;
  crmHost.page('my-experience',{match:()=>page==='my-experience',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Mon expérience');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à mon expérience';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('experience.css');await editionScript('experience.js');myExperience?.destroy();myExperience=window.TriplanNextExperience.mount(host,{});await myExperience.ready;}catch(error){host.innerHTML=empty({title:'Mon expérience indisponible',detail:error.message,action:'retry-my-experience',label:'Réessayer'});}};
    W.extend({actions:{'retry-my-experience':()=>{void ready();}}});void ready();
  }});
  // Availability (#1432): « Mes disponibilités » (an accompagnateur's own days) and « Disponibilités » (an organiser picks an
  // accompagnateur, ?user_id=), full width, over the REST routes triplan/v1/hr/disponibilites, which check every call.
  // « Disponibilités » without ?user_id= is the organisers' month grid of everyone (#1433, availability-grid.js).
  // Organisers also get « Demandes en attente » (#1434, availability-requests.js) in the slot under the grid's or the
  // person calendar's header.
  let availability,availabilityRequests;
  for(const [name,mode,label] of [['my-availability','mine','Mes disponibilités'],['availability','team','Disponibilités']])crmHost.page(name,{match:()=>page===name,mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label',label);$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux disponibilités';
    const ready=async()=>{try{assetStyle('analytics-loaders.css');assetStyle('trip-pay.css');assetStyle('pay-statements.css');assetStyle('availability.css');await editionScript('availability-page.js');const grid=mode==='team'&&!Number(config.route.query?.user_id);if(grid){assetStyle('availability-grid.css');await editionScript('availability-grid.js');}
      let slot=null;if(mode==='team'&&config.availability?.organiser){await editionScript('availability-requests.js');slot=document.createElement('div');slot.className='avr-slot';}
      availability?.destroy();availabilityRequests?.destroy();availabilityRequests=null;
      const view=availability=(grid?window.TriplanNextAvailabilityGrid:window.TriplanNextAvailability).mount(host,{mode,userId:config.route.query?.user_id,month:config.route.query?.month,rest:config.availability?.rest,notice:notify,slot});
      if(slot)availabilityRequests=window.TriplanNextAvailabilityRequests.mount(slot,{rest:config.availability?.rest,notice:notify,open:view.open?(id,month)=>view.open(id,month):null,changed:()=>{if(!view.dirty())void view.reload();}});
      await availability.ready;}catch(error){host.innerHTML=empty({title:'Impossible d’ouvrir '+label.toLowerCase(),detail:error.message,action:'retry-availability',label:'Réessayer'});}};
    W.extend({actions:{'retry-availability':()=>{void ready();}}});void ready();
  }});
  // An organiser opens an accompagnateur's days from the record (Utilisateurs, Accompagnateurs) through « Autres actions ».
  const availabilityKind=crmHost.spec('user');
  if(availabilityKind&&config.availability?.organiser){const actions=availabilityKind.actions,run=availabilityKind.run;Object.assign(availabilityKind,{
    actions:(record,ref)=>[...(actions?.(record,ref)||[]),...((record.roles||[]).includes('accompagnateur')?[{action:'availability',label:'Disponibilités',icon:'calendar-check'}]:[])],
    run:context=>context.action==='availability'?location.assign(config.baseUrl+'availability?user_id='+encodeURIComponent(context.ref?.id??crmHost.idOf(context.key))):run?.(context)});}
  crmHost.start();
  window.TriplanNextApp={readOnly:false,openRecord,refresh:()=>editionPage?refreshEditions({quiet:false}):destinationPage?window.PrototypeDestinationPage?.reload({quiet:false}):activityPage?window.PrototypeActivityPage?.reload({quiet:false}):page==='prestataires'?(prestatairesView?.current==='tarifs-transport'?prestatairesPage?.heartbeat():window.PrototypeProviderPage?.reload({quiet:false})):evaluationPage?window.PrototypeEvaluationPage?.reload({quiet:false}):contactsPage?window.PrototypeContactsPage?.reload({quiet:false}):page==='wishlists'?window.PrototypeWishlistPage?.reload({quiet:false}):newsletterPage?window.PrototypeNewsletterPage?.reload({quiet:false}):blacklistPage?window.PrototypeBlacklistRequestsPage?.reload({quiet:false}):teamEvaluationsPage?window.PrototypeTeamEvaluationsPage?.reload({quiet:false}):myEvaluationsPage?window.PrototypeMyEvaluationsPage?.reload({quiet:false}):loyaltyPage?window.PrototypeLoyaltyPage?.reload({quiet:false}):travelPromotionsPage?window.PrototypeTravelPromotionsPage?.reload({quiet:false}):commercePage?window.PrototypeCommercePage?.reload({quiet:false}):emailsPage?window.PrototypeEmailsPage?.reload({quiet:false}):whatsappPage?window.PrototypeWhatsAppPage?.reload({quiet:false}):waTemplatesPage?window.PrototypeWhatsAppTemplatesPage?.reload({quiet:false}):tasksPage?window.PrototypeTaskPage?.reload({quiet:false}):taskTypesPage?window.PrototypeTaskTypesPage?.reload({quiet:false}):adCostsPage?adCosts?.reload():page.startsWith('dashboard')?window.PrototypeDashboards?.heartbeat():window.PrototypeWorkspace.reload({reset:false})};
})();
