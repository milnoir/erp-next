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
  const editionPage=!personalEdition&&(page==='editions'||page==='edition'),destinationPage=page==='destination'||page==='destination-edit',activityPage=page==='activities',evaluationPage=page==='evaluations'||page==='evaluation',usersPage=['users','roles'].includes(page),tasksPage=page==='tasks',taskTypesPage=page==='task-types',blacklistPage=page==='blacklist-requests';
  // Every contact segment has its collection (#636); the server resolves a missing segment.
  const contactsPage=['crm-contacts','contacts'].includes(page),contactSegment=['entreprise','prestataire'].includes(config.route.query?.segment)?config.route.query.segment:'particulier';
  // Triplan record kinds on the shared host (host.js): tab key prefix, tab icon, workspace label and loading skeleton.
  const crmHost=window.CrmNextHost
    .kind('lead',{default:true,icon:'plane',label:'lead',shape:'workspace'})
    .kind('user',{icon:'user',label:'utilisateur',shape:'contactWorkspace',access:true})
    .kind('role',{textId:true,icon:'user-shield',label:'rôle',shape:'contactWorkspace',access:true})
    .kind('contact',{icon:'address-card',label:'contact',shape:'contactWorkspace'})
    .kind('edition',{icon:'calendar-days',label:'édition',shape:'editionWorkspace',scoped:true})
    .kind('destination',{icon:'map-location-dot',label:'destination',shape:'destinationWorkspace',scoped:true})
    .kind('activity',{icon:'person-hiking',label:'activité',shape:'activityWorkspace',scoped:true})
    .kind('evaluation',{icon:'star',label:'évaluation',shape:'evaluationWorkspace',scoped:true})
    .kind('provider',{icon:'handshake',label:'prestataire',shape:'providerWorkspace',scoped:true})
    .kind('task',{icon:'list-check',label:'tâche',shape:'contactWorkspace'})
    .kind('task-type',{textId:true,icon:'sliders',label:'type de tâche',shape:'contactWorkspace'});
  const accessKind=kind=>!!crmHost.spec(kind)?.access;
  const kindOf=key=>crmHost.kindOf(key);
  const idOf=key=>crmHost.idOf(key);
  const scopedKind=kind=>!!crmHost.spec(kind)?.scoped;
  const workspaceShape=kind=>crmHost.spec(kind)?.shape||'workspace';
  const openKey=key=>openRecord(idOf(key),kindOf(key));
  let selected=null,opened=[],rows=[],fullList=false,fullRecord=false,channel='',messageSearch='',status='',payment='',trash=false;
  let requestSequence=0,renderedKey=null,pipelineCounts=null,clearRecordLoading=()=>{};
  const records=new Map(),scrollStates=new Map(),editors=new Map(),editingIdentity=new Set(),editingAdditional=new Set(),editingStay=new Set(),recordModules=new Map(),controlSnapshots=new Map(),pendingRecordRemovals=new Set(),historySearches=new Map(),recordRequests=new Map();
  let pendingModuleRender=false;
  const heartbeatAt=new Map();
  const editionRows=new Map(),travelerStates=new Map();
  const editionHeaderPending=new Set();
  let usersTask,usersContext,personalController,fieldController,teamEvaluation;
  let currentNavKey='',menuEditor=null,clientDuplicates=null,prestatairesPage=null,prestatairesHeartbeat=0,prestatairesView=null,providerTask,providerPageTask,editionTask,destinationTask,destinationPageTask,activityTask,activityPageTask,bookingFormsTask,evaluationTask,contactsTask,wishlistsTask,newsletterTask,blacklistTask,tasksTask,taskTypesTask,tasksReady=false,taskConfig={},dashboardTask,editionCollectionHeartbeat=0;
  const interacting=()=>window.PrototypeEditionEditor?.isEditing?.()||!!document.querySelector('dialog[open],.dropdown-menu.show,.daterangepicker.show-calendar[style*="display: block"]')||!!document.activeElement?.closest('#record-content input,#record-content textarea,#record-content select,#record-content [contenteditable="true"]');
  const currentEditor=()=>editors.get(selected);
  const currentRecord=()=>currentEditor()?.draft||records.get(selected);
  const choices=(label,name,value,items,extra='')=>'<label class="field">'+esc(label)+'<select data-record-edit name="'+name+'" aria-label="'+esc(label)+'" '+extra+'>'+items.map(item=>{const option=typeof item==='string'?{value:item,label:item}:item;return '<option value="'+esc(option.value)+'"'+(String(option.value)===String(value??'')?' selected':'')+(option.disabled?' disabled':'')+'>'+esc(option.label||'Non renseigné')+'</option>';}).join('')+'</select></label>';
  const inputField=(label,name,value,type='text',extra='')=>'<label class="field">'+esc(label)+'<input data-record-edit name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  const noteField=(label,name,value)=>'<label class="field">'+esc(label)+'<textarea data-record-edit name="'+name+'" rows="3">'+esc(value)+'</textarea></label>';
  const toggle=(label,name,checked)=>'<label class="field">'+esc(label)+'<span class="switch-field"><span data-toggle-label>'+(checked?'Oui':'Non')+'</span><input class="crm-toggle" type="checkbox" role="switch" data-record-edit name="'+name+'" aria-label="'+esc(label)+'" '+(checked?'checked':'')+'></span></label>';
  function notify(message){crmHost.notify(message);}
  window.CrmCreate?.configure({confirm:spec=>window.CrmConfirm.open(spec),notify});
  function createMenu(button){
    const choices=Object.entries(config.creationTypes||{}).map(([kind,value])=>({action:kind,label:value.label,icon:String(value.icon||'fa-plus').replace(/^fa-/, '')}));
    window.PrototypeRecords.openMenu(button,choices,kind=>openCreate(kind,button),{label:'Créer'});
  }
  function openCreate(kind,button){
    if(!config.creationTypes?.[kind]){notify('Ce type de fiche ne peut pas être créé ici.');return;}
    // A task's composer loads with the task scripts (#655).
    if(kind==='task'&&!tasksReady){void ensureTasks().then(()=>openCreate(kind,button)).catch(error=>notify(error.message));return;}
    void window.CrmCreate.open(kind,{defaults:kind==='lead'?{kind:({group:'group_trip',activity:'activity',product:'product',vip:'youvip',business:'team_building'})[pipeline]||'group_trip'}:kind==='contact'&&contactsPage?{contact_types:[contactSegment]}:{},returnFocus:button,onCreated:async result=>{
      const id=Number(result?.id),target={lead:['leads','lead_id'],contact:['leads','contact_id'],edition:['editions','edition_id'],destination:['destination','destination_id'],activity:['activities','activity_id'],provider:['prestataires','provider_id'],task:['tasks','task_id']}[kind];
      if(!/^[1-9]\d*$/.test(String(result?.id))||!Number.isSafeInteger(id)||!target)throw Error('L’ouverture de la fiche créée est indisponible.');
      if($('#split-layout').hidden){
        const href=safeHref(target[0]);if(!href)throw Error('Le lien de la fiche créée est indisponible.');
        const url=new URL(href);url.searchParams.set(target[1],id);
        if(kind==='lead'){
          const receipt=safeHref(result.url),tab=receipt?new URL(receipt).searchParams.get('tab'):'';
          url.searchParams.set('tab',['group_trip','activity','product','youvip','team_building'].includes(tab)?tab:({group:'group_trip',activity:'activity',product:'product',vip:'youvip',business:'team_building'})[pipeline]||'group_trip');
        }
        // A normal navigation keeps the dashboard/form beforeunload draft guards.
        location.assign(url.href);return;
      }
      if(kind==='lead'&&!editionPage)await window.PrototypeWorkspace.reload({reset:false});
      if(kind==='edition'&&editionPage)await refreshEditions({quiet:true});
      if(kind==='contact'&&contactsPage)void window.PrototypeContactsPage?.reload();
      if(kind==='activity'&&activityPage)void window.PrototypeActivityPage?.reload({quiet:true});
      if(kind==='provider'&&page==='prestataires')void window.PrototypeProviderPage?.reload({quiet:true});
      if(kind==='task'&&tasksPage)void window.PrototypeTaskPage?.reload({quiet:true});
      await openRecord(id,kind);
    }}).catch(error=>notify(error.message));
  }
  /** A saved menu action chosen in a header or mobile submenu; the trigger anchors any follow-up menu. */
  function runMenuAction(item,anchor){
    const target=String(item?.target||'');
    if(target==='toggle-nav'){window.PrototypeShell.toggleNav();activeNav();}
    else if(target==='logout')location.href=config.logoutUrl;
    else if(target==='create')createMenu(anchor);
    else if(target.startsWith('create:'))openCreate(target.slice(7),anchor);
  }
  // Contact pages are one entry per segment, like Leads per pipeline.
  const contactNav=key=>['contacts','crm-contacts'].includes(key),navSegment=item=>['entreprise','prestataire'].includes(item.query?.segment)?item.query.segment:'particulier';
  const navKey=item=>item.page?(contactNav(item.page)?'contacts:'+navSegment(item):item.page+(item.page==='leads'?':'+(pipelineKeys[item.query?.tab]||'group'):'')):'';
  function unavailable(){notify('Action en cours de raccordement. Aucune modification enregistrée.');}
  function modal(title,content){crmHost.modal(title,content);}
  crmHost.bindModal();
  function safeHref(value){return crmHost.safeHref(value,config.baseUrl);}
  function navItem(item){
    const symbol='<i class="'+esc(item.icon||'fa-solid fa-circle')+'" aria-hidden="true"></i>';
    if(item.type==='submenu')return '<details class="nav-group"><summary>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span><i class="fa-solid fa-chevron-right nav-chevron" aria-hidden="true"></i></summary><div class="nav-children">'+(item.children||[]).map(navItem).join('')+'</div></details>';
    if(item.href&&safeHref(item.href))return '<a class="nav-item" href="'+esc(safeHref(item.href))+'" data-next-page="'+esc(item.page||'')+'" data-next-pipeline="'+(pipelineKeys[item.query?.tab]||'group')+'"'+(contactNav(item.page)?' data-next-segment="'+navSegment(item)+'"':'')+'>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span></a>';
    return '<button class="nav-item"'+(window.TriplanNextMenuNav?.actionAttributes(item)||(item.target==='logout'?' data-action="logout"':''))+'>'+symbol+'<span class="nav-label">'+esc(item.title)+'</span></button>';
  }
  function activeNav(){
    const nav=$('.expanded-nav');nav.querySelectorAll('.nav-selected,[aria-current]').forEach(node=>{node.classList.remove('nav-selected');node.removeAttribute('aria-current');});
    const canonical=page==='lead'?'leads':page==='edition'?'editions':page==='evaluation'?'evaluations':page==='destination-edit'?'destination':page;currentNavKey=contactsPage?'contacts:'+contactSegment:canonical+(canonical==='leads'?':'+pipeline:'');window.TriplanNextMenuNav?.sync();const leaf=[...nav.querySelectorAll('[data-next-page]')].find(node=>contactsPage?contactNav(node.dataset.nextPage)&&node.dataset.nextSegment===contactSegment:node.dataset.nextPage===canonical&&(canonical!=='leads'||node.dataset.nextPipeline===pipeline));if(!leaf)return;
    leaf.setAttribute('aria-current','page');let target=leaf,parent=leaf.closest('details');
    while(parent){if(!parent.open)target=parent.querySelector('summary');parent=parent.parentElement.closest('details');}target.classList.add('nav-selected');
  }
  function navigation(){
    $('.expanded-nav').innerHTML=(config.navigation?.desktop||[]).map(navItem).join('');
    const groups=[...$('.expanded-nav').querySelectorAll(':scope > .nav-group')];
    $('.rail-nav').innerHTML=groups.map((group,index)=>{const heading=group.querySelector('summary');return '<button class="rail-button" data-rail="'+index+'" aria-label="'+esc(heading.textContent.trim())+'" title="'+esc(heading.textContent.trim())+'" aria-expanded="false" aria-controls="rail-menu">'+heading.querySelector('i').outerHTML+'</button>';}).join('');
    [...$('.expanded-nav').children].filter(node=>!node.matches('details')).forEach(node=>{const copy=node.cloneNode(true);copy.className='rail-button';copy.setAttribute('aria-label',node.textContent.trim());copy.title=node.textContent.trim();copy.querySelectorAll('span').forEach(span=>span.remove());$('.rail-nav').append(copy);});
    $('.expanded-nav').querySelectorAll('details').forEach(group=>group.addEventListener('toggle',activeNav));
    $('.brand').href=config.baseUrl+'home';$('.prototype-mark').innerHTML='<span></span>'+esc(config.environment);
    $('.profile-copy').innerHTML=esc(config.user.name)+'<small>CRM</small>';
    document.querySelectorAll('.profile .avatar,.header-profile .avatar').forEach(node=>window.TriplanNextAvatar?window.TriplanNextAvatar.paint(node):node.textContent=config.user.initials);
    document.querySelectorAll('.profile,.header-profile').forEach(node=>node.setAttribute('aria-label','Compte '+config.user.name));
    document.querySelectorAll('.notification-dot,.nav-count').forEach(node=>node.remove());$('.header-task')?.setAttribute('aria-label','Mes tâches');window.PrototypeShell.syncActive(page==='lead'?'leads':page,pipeline);activeNav();
    window.TriplanNextMenuNav?.mount({navigation:config.navigation||{},safeHref,key:navKey,current:()=>currentNavKey,run:runMenuAction});
    // Header tools must never stop the workspace from loading.
    try{window.TriplanNextTaskCenter?.mount({ajaxUrl:config.ajaxUrl,nonce:config.nonce,taskCenter:config.taskCenter===true,confirm:spec=>window.CrmConfirm.open(spec)});}catch(error){console.error(error);}
  }
  function pipelineMarkup(){
    $('#pipeline-filters').innerHTML=[['status','Statut',statuses],['payment','Paiement',payments]].map(([key,label,items])=>
      '<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+label+'"><button class="crm-pipe-trigger" popovertarget="pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+label+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="pipe-'+key+'" popover="auto" role="menu" aria-label="'+label+'">'+
      [['',key==='status'?'Tous les statuts':'Tous les paiements',''],...items.map(([text,slug])=>[text,text,slug])].map(([value,text,slug])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label class="'+(slug?'status-cell '+slug:'')+'">'+esc(text)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>'
    ).join('')+'<button class="crm-pipe-trash" data-action="trash" aria-pressed="false" title="Corbeille">'+icon('trash-can')+'<span class="sr-only">Corbeille</span></button>';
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
  }
  const family=lead=>lead.familyMembers||lead.familyNames||[{id:lead.id,name:lead.name}];
  function renderCards(next){
    rows=next.map(row=>({...row,payment:row.paymentLabel||'—'}));
    rows.forEach(row=>{if(!records.get(row.id)?.detailsLoaded)records.set(row.id,row);});
    const host=$('#lead-list'),expanded=new Set([...host.querySelectorAll('details[open]')].map(node=>node.closest('[data-lead]').dataset.lead));window.PrototypeControls.release(host);
    host.innerHTML=rows.length?rows.map(lead=>
      '<article class="lead-row'+(opened.includes(lead.id)?' is-open':'')+'" data-lead="'+lead.id+'" aria-current="'+(selected===lead.id)+'">'+
      '<div class="lead-card-main"><button class="lead-open" data-lead="'+lead.id+'" aria-label="Ouvrir le lead '+esc(lead.name)+'"><span class="lead-name">'+esc(lead.name)+window.PrototypeLeadDetails.gender(lead.gender)+'<span class="open-marker">'+icon('folder-open')+'<span class="sr-only">Fiche ouverte</span></span></span><span class="lead-person-meta">'+(lead.age==null?'':esc(lead.age)+' ans · ')+'N° '+lead.id+'</span><span class="lead-trip">'+icon('location-dot')+' '+esc(lead.trip)+'<span class="lead-date">'+esc(date(lead.date))+'</span></span></button><div class="lead-quick-actions"><button class="icon-button" data-row-action="phone" data-id="'+lead.id+'" aria-label="Copier le téléphone de '+esc(lead.name)+'">'+icon('phone')+'</button><button class="icon-button whatsapp-action" data-row-action="whatsapp" data-id="'+lead.id+'" aria-label="Écrire sur WhatsApp à '+esc(lead.name)+'"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></button><button class="icon-button" data-row-action="more" data-id="'+lead.id+'" aria-label="Autres actions pour '+esc(lead.name)+'">'+icon('ellipsis')+'</button></div></div>'+
      '<div class="lead-state-line">'+badge(lead.status)+badge(lead.paymentLabel)+'</div><div class="lead-reservation">'+icon('clock')+' Réservé le '+esc(date(lead.reserved))+(lead.hold?' <span>'+icon('lock')+' Place bloquée</span>':'')+'</div>'+
      (lead.familySize>1?'<details class="lead-family"'+(expanded.has(String(lead.id))?' open':'')+'><summary>'+icon('users')+' '+lead.familySize+' voyageurs liés '+icon('chevron-down')+'</summary><div>'+family(lead).filter(row=>row.id!==lead.id).map(row=>'<button data-lead="'+row.id+'" class="related-person"><span>'+esc(row.name)+'<small>'+(row.id===lead.familyRootId?'Référent':'Voyageur lié')+' · N° '+row.id+'</small></span>'+icon('arrow-up-right-from-square')+'</button>').join('')+'</div></details>':'')+'</article>'
    ).join(''):empty({title:trash?'La corbeille est vide':'Aucun résultat',detail:'Aucun lead ne correspond à cette recherche.',action:'clear-list-filters',label:'Effacer les filtres'});
    window.PrototypeWorkspace.update(rows,selected,id=>openRecord(id),opened);chrome();
  }
  function rememberScroll(){if(renderedKey!=null)scrollStates.set(renderedKey,$('#record-scroll').scrollTop);}
  function syncSaveState(){
    const editor=currentEditor(),dirty=editor?.dirty();
    $('.save-bar').hidden=true;
    $('#save-state').textContent=!selected?'':editor?.state==='saving'?'Enregistrement…':editor?.busy?'Chargement…':editor?.error||editor?.optionsError|| (dirty?'Modifications non enregistrées':editor?.readOnly?'Consultation':'À jour');
    document.querySelectorAll('.save-actions button').forEach(button=>{button.disabled=!editor||editor.busy||(button.dataset.action!=='cancel'&&(editor.readOnly||!dirty||editor.conflicts.length>0||editor.optionsLoading));button.removeAttribute('title');});
    $('#cancel-edit').hidden=!dirty;
    const reservationActions=$('[data-reservation-actions]');if(reservationActions){const changed=Boolean(editor?.dirty(reservationScope));reservationActions.hidden=!changed;reservationActions.querySelectorAll('button').forEach(button=>button.disabled=!editor||editor.busy||(button.dataset.action==='save-reservation'&&(editor.readOnly||editor.optionsLoading||!!editor.optionsError||!changed)));}
    const recordActions=$('[data-record-save-actions]');if(recordActions){const changed=Boolean(editor?.dirty(editor.kind==='lead'?leadDetailsScope:null));recordActions.hidden=!changed;recordActions.querySelectorAll('button').forEach(button=>button.disabled=!editor||editor.busy||(button.dataset.action!=='cancel'&&(editor.readOnly||!changed||editor.conflicts.length>0)));}
    document.querySelectorAll('[data-record-edit],[data-record-type],[data-action="edit-contact-identity"],[data-action="edit-additional"]').forEach(input=>{
      const disabled=Boolean(!editor||editor.readOnly||editor.busy);
      if(input.hasAttribute('data-lookup-managed'))input.dataset.lookupDisabled=String(disabled);
      input.disabled=disabled||input.tagName==='SELECT'&&!input.multiple&&window.matchMedia?.('(max-width: 767px)')?.matches&&(input.dataset.lookupLoading==='true'||!!input.dataset.lookupError);
    });
    document.querySelectorAll('[data-action="cancel-edit-contact-identity"],[data-action="cancel-edit-additional"]').forEach(button=>button.disabled=!editor||editor.busy);
    const seat=$('[data-seat-block]');if(seat)seat.disabled=!editor||editor.readOnly||editor.busy||dirty||!(editor.draft.hold||editor.draft.canBlock);
    $('#record-content').querySelectorAll('[data-edition-sale],[data-edition-featured]').forEach(control=>{
      const sale=control.hasAttribute('data-edition-sale'),id=Number(sale?control.dataset.editionSale:control.dataset.editionFeatured),session=editors.get('edition:'+id),record=session?.record;
      control.disabled=!session||session.readOnly||session.busy||record?.canEdit!==true||record?.trashed||editionHeaderPending.has(id)||window.PrototypeEditionEditor?.isEditing?.()||sale&&(record?.isPast||record?.statusCategory==='canceled');
    });
    window.PrototypeEditionEditor?.sync?.();
    for(const controller of Object.values(recordModules.get(selected)?.controllers||{}))controller?.syncLock?.();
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
  function editorNotice(){
    const editor=currentEditor();if(!editor)return '';
    const conflictLabels={activityId:'Activité',option:'Option',trip:'Voyage',date:'Date de départ',departure:'Lieu de départ',singleStatus:'Chambre single',note:'Note interne',firstName:'Prénom',lastName:'Nom',phone_national:'Téléphone',phone_country_code:'Indicatif',contactPhones:'Téléphones',contactEmails:'Emails',statusSlug:'Statut',blacklisted:'Liste noire'};
    let body='';
    if(editor.readOnly&&editor.state!=='saving'){
      const owner=editor.ownership?.owner?.name||editor.ownership?.owner_name||'';
      const label=editor.error||({loading:'Chargement des droits de modification…',blocked:owner?owner+' modifie cette fiche.':'Cette fiche est en cours de modification.',stale:'La fiche a changé. Réconciliez vos modifications.',conflict:'Choisissez les valeurs à conserver.',uncertain:'Enregistrement effectué. Actualisez la fiche.',offline:'Connexion interrompue. Votre brouillon est conservé.',forbidden:'Vous ne pouvez pas modifier cette fiche.'}[editor.state]||'Modification indisponible.');
      body+='<div class="record-edit-state" data-state="locked" role="status"><span>'+esc(label)+'</span>'+(editor.state==='blocked'?'<button class="button" data-action="takeover">Prendre la main</button>':['offline','stale','uncertain'].includes(editor.state)?'<button class="button" data-action="retry-editor">Réessayer</button>':'')+'</div>';
    }
    if(editor.error&&!editor.readOnly)body+='<div class="record-edit-state" data-state="error" role="alert"><span>'+esc(editor.error)+'</span><button class="button" data-action="retry-editor">Réessayer</button></div>';
    if(editor.conflicts.length)body+='<div class="record-conflicts">'+editor.conflicts.map(conflict=>'<div><strong>'+esc(conflictLabels[conflict.field]||conflict.field)+'</strong><span>Votre valeur : '+esc(conflictValue(conflict.local))+'</span><span>Valeur serveur : '+esc(conflictValue(conflict.server))+'</span><button class="button" data-resolve-field="'+esc(conflict.field)+'" data-choice="local">Garder ma valeur</button><button class="button" data-resolve-field="'+esc(conflict.field)+'" data-choice="server">Utiliser la valeur serveur</button></div>').join('')+'</div>';
    return body;
  }
  function attachEditor(key,record){
    if(editors.has(key))return editors.get(key);
    const kind=kindOf(key),api=kind==='edition'?{...data,...window.TriplanNextEditions}:kind==='destination'?{...data,...window.TriplanNextDestinations}:kind==='activity'?{...data,...window.TriplanNextActivities}:kind==='evaluation'?{...data,...window.TriplanNextEvaluations}:kind==='provider'?{...data,...window.TriplanNextProviders}:data;
    const editor=window.TriplanNextEditor.create(kind,record,api,{onHeartbeat:session=>refreshWorkspace(key,session),onChange:(session,reason)=>{
      if(!opened.includes(key))return;
      if(reason!=='field')records.set(key,{...session.record,detailsLoaded:true});
      if(kind==='edition'&&window.PrototypeEditionEditor?.isEditing?.()||['destination','activity','evaluation','provider'].includes(kind)&&moduleDirty(key)){pendingModuleRender=true;if(['destination','activity','evaluation','provider'].includes(kind))recordModules.get(key)?.controllers[kind]?.sync?.({...session.draft,readOnly:session.readOnly||session.dirty()});syncSaveState();return;}
      if(selected===key){if(reason==='options')syncReservationOptions(session);else if(reason==='field')syncSaveState();else if(['background','ownership'].includes(reason)&&interacting()){pendingModuleRender=true;recordModules.get(key)?.controllers.payments?.sync?.({...session.draft,readOnly:session.readOnly||session.dirty()});syncSaveState();}else renderRecord();}
    }});
    editors.set(key,editor);return editor;
  }
  async function refreshWorkspace(key,editor){
    if(document.hidden||selected!==key||editor.busy||moduleBusy(key)||interacting())return;
    const now=Date.now();if(now-(heartbeatAt.get(key)||0)<30000&&editor.state!=='stale')return;
    heartbeatAt.set(key,now);
    // Reuse the lease heartbeat; no polling timer per block or background tab.
    await Promise.allSettled([editor.refresh?.(),...Object.values(recordModules.get(key)?.controllers||{}).map(controller=>controller.refresh?.())]);
    if(selected===key&&kindOf(key)==='contact'&&!interacting())await loadHistory(key,{quiet:true});
    if(editionPage&&!interacting())await refreshEditions({quiet:true});
  }
  async function loadHistory(key,{quiet=false}={}){
    const editor=editors.get(key);if(!editor)return;
    const signature=()=>JSON.stringify([editor.draft.history,editor.draft.historyError,editor.draft.duplicates,editor.draft.duplicatesCount,editor.draft.wallet,editor.draft.leadCount,editor.draft.lastLeadDate]);
    const previous=signature();
    try{const history=await data.contactHistory(editor.draft.id);if(editors.get(key)!==editor)return;editor.draft.history=history.leads;editor.draft.historyError='';editor.draft.duplicates=history.duplicates;editor.draft.wallet=history.wallet;editor.draft.duplicatesCount=history.duplicatesCount??history.duplicates?.length??0;editor.draft.leadCount=history.leadCount??history.leads.length;editor.draft.lastLeadDate=history.lastLeadDate||editor.draft.lastLeadDate;}
    catch(error){editor.draft.historyError=error.message;}
    if(selected===key&&(!quiet||previous!==signature())){if(quiet&&interacting())pendingModuleRender=true;else renderRecord();}
  }
  function confirmDiscard(callback){return crmHost.confirmDiscard(callback);}
  function confirmAction(title,message){return crmHost.confirm(title,message);}
  const moduleDirty=key=>(key===selected&&kindOf(key)==='edition'&&window.PrototypeEditionEditor?.hasDraft?.())||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.hasDraft?.());
  const moduleBusy=key=>window.PrototypeEditionPage?.hasPending?.()||window.PrototypeDestinationPage?.hasPending?.()||window.PrototypeActivityPage?.hasPending?.()||window.PrototypeProviderPage?.hasPending?.()||window.PrototypeEvaluationPage?.hasPending?.()||(kindOf(key)==='edition'&&(editionHeaderPending.has(idOf(key))||window.PrototypeEditionEditor?.hasPending?.()))||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.busy?.());
  // Moving a module host blurs its focused control; the record re-render puts the same node back.
  let moduleFocus=null;
  function detachModules(){
    const modules=recordModules.get(renderedKey);moduleFocus=null;if(!modules)return true;
    if(modules.controllers.comments?.detach?.()===false)return false;
    const active=document.activeElement;
    for(const host of Object.values(modules.hosts))if(host.isConnected){if(active&&active!==host&&host.contains(active))moduleFocus={host,element:active};host.remove();}
    return true;
  }
  function reattachModule(placeholder,host){
    placeholder.replaceWith(host);const saved=moduleFocus;if(saved?.host!==host)return;moduleFocus=null;
    if(host.contains(saved.element)&&(!document.activeElement||document.activeElement===document.body))saved.element.focus({preventScroll:true});
  }
  async function guardedAction(key,callback,options){
    if(kindOf(key)==='edition')return editionGuardedAction(idOf(key),callback,options);
    const editor=editors.get(key);if(!editor)throw Error('Cette fiche est fermée.');
    const result=await editor.runAction(callback,options);
    if(kindOf(key)==='destination'){window.PrototypeDestinationPage?.invalidate?.();if(destinationPage)void window.PrototypeDestinationPage?.reload({quiet:true}).catch(error=>notify(error.message));return result;}
    if(kindOf(key)==='activity'){window.PrototypeActivityPage?.invalidate?.();if(activityPage)void window.PrototypeActivityPage?.reload({quiet:true}).catch(error=>notify(error.message));return result;}
    if(kindOf(key)==='provider'){window.PrototypeProviderPage?.invalidate?.();if(page==='prestataires')void window.PrototypeProviderPage?.reload({quiet:true}).catch(error=>notify(error.message));return result;}
    if(kindOf(key)==='evaluation'){window.PrototypeEvaluationPage?.invalidate();if(evaluationPage)void window.PrototypeEvaluationPage?.reload({quiet:true}).catch(error=>notify(error.message));return result;}
    const affected=new Set([...(result?.affected_lead_ids||[]),...(result?.family_lead_ids||[]),...(editor.record.familyMembers||[]).map(member=>member.id)]);
    for(const id of affected){const other=editors.get(Number(id));if(Number(id)!==key&&other&&!other.busy){try{await other.load();}catch(error){notify('Action enregistrée. Actualisation de la fiche #'+id+' impossible : '+error.message);}}}
    window.PrototypeWorkspace.reload({reset:false});
    return result;
  }
  // The pipeline's own enabled statuses, worded as the list's pipeline bar (#630).
  const bulkStatuses=()=>(config.bulkStatuses||statusChoices({pipeline}).map(choice=>({slug:choice.value,label:choice.label}))).filter(row=>row.slug!=='trash').map(row=>({slug:row.slug,label:pipeline==='product'?row.label:data.statuses[row.slug]||row.label}));
  const bulkMembers=(key,editor)=>[Number(key),...(editor.record.familyMembers||[]).map(member=>Number(member.id))];
  // A bulk write must not land under an open draft of the same lead or of its linked travellers.
  function bulkBlocked(ids){
    const wanted=new Set(ids.map(Number)),held=opened.filter(key=>{const editor=kindOf(key)==='lead'?editors.get(key):null;return !!editor&&bulkMembers(key,editor).some(id=>wanted.has(id))&&(editor.busy||editor.dirty()||moduleDirty(key)||moduleBusy(key));});
    return held.length?'Enregistrez ou annulez les modifications '+(held.length>1?'des fiches ':'de la fiche ')+held.map(key=>'#'+key).join(', ')+' avant cette action groupée.':'';
  }
  async function bulkSettled(ids){
    const wanted=new Set(ids.map(Number));
    window.PrototypeWorkspace.reload({reset:false}).catch(()=>{});data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});
    for(const key of [...opened]){const editor=kindOf(key)==='lead'?editors.get(key):null;if(!editor||editor.busy||editor.dirty()||!bulkMembers(key,editor).some(id=>wanted.has(id)))continue;try{await editor.load();}catch(error){notify('Action enregistrée. Actualisation de la fiche #'+key+' impossible : '+error.message);}}
    chrome();
  }
  function mountModules(key,record){
    let modules=recordModules.get(key);if(!modules){modules={hosts:{},controllers:{}};recordModules.set(key,modules);}
    const kind=kindOf(key);
    // Tasks (#655) have no record lease: the record module guards its writes with the service's version.
    if(kind==='task'){
      const placeholder=$('#record-content').querySelector('.task-workspace');
      if(modules.hosts.task){reattachModule(placeholder,modules.hosts.task);modules.controllers.task.sync?.(record,taskConfig);modules.controllers.task.resume?.();}
      else{modules.hosts.task=placeholder;modules.controllers.task=window.PrototypeTasks.mount(placeholder,record,{config:taskConfig,data:window.TriplanNextTasks,notify,confirm:confirmAction,openRecord:(type,id)=>openRecord(id,type),onSaved:fresh=>{records.set(key,{...fresh,detailsLoaded:true});chrome();void window.PrototypeTaskPage?.reload({quiet:true});},onReconciled:fresh=>{records.set(key,{...fresh,detailsLoaded:true});chrome();},onChange:()=>syncSaveState()});}
      return;
    }
    // Task types (#656): read in part 1; the list's newer versions repaint the record.
    if(kind==='task-type'){
      const placeholder=$('#record-content').querySelector('.task-type-workspace');
      if(modules.hosts.taskType){reattachModule(placeholder,modules.hosts.taskType);modules.controllers.taskType.sync?.(record);}
      else{modules.hosts.taskType=placeholder;modules.controllers.taskType=window.PrototypeTaskTypes.mount(placeholder,record,{notify,onReconciled:fresh=>{records.set(key,{...fresh,detailsLoaded:true});chrome();},onSaved:fresh=>{records.set(key,{...fresh,detailsLoaded:true});chrome();void window.PrototypeTaskTypesPage?.reload({quiet:true});},onChange:()=>syncSaveState()});}
      return;
    }
    if(accessKind(kind)){
      const placeholder=$('#record-content').querySelector('.user-workspace');
      if(modules.hosts.user){reattachModule(placeholder,modules.hosts.user);modules.controllers.user.sync?.(record,usersContext);}
      else{modules.hosts.user=placeholder;modules.controllers.user=window.PrototypeUsers.mount(placeholder,record,{context:usersContext,notify,modal,confirm:confirmAction,onSaved:async fresh=>{const old=key;records.set(old,{...fresh,detailsLoaded:true});if(kind==='role'&&idOf(old)==='new'){const next='role:'+fresh.id;records.set(next,records.get(old));records.delete(old);opened=opened.map(value=>value===old?next:value);if(selected===old)selected=next;if(renderedKey===old)renderedKey=next;if(scrollStates.has(old)){scrollStates.set(next,scrollStates.get(old));scrollStates.delete(old);}controlSnapshots.delete(old);recordModules.set(next,modules);recordModules.delete(old);key=next;}chrome();await window.PrototypeUsersPage.reload?.({quiet:true});},onReconciled:fresh=>{records.set(key,{...fresh,detailsLoaded:true});chrome();},onRemoved:()=>{closeRecord(key,true);void window.PrototypeUsersPage.reload?.({quiet:true});},onChange:()=>syncSaveState(),reauthenticate:()=>{location.href=safeHref('login');}});}
      return;
    }
    const options={kind,notify,modal,openContact:id=>openRecord(id,'contact'),getSession:()=>editors.get(key),onContactSaved:async fresh=>{const contactKey='contact:'+fresh.id;for(const [otherKey,session] of editors)if(otherKey===contactKey||Number(session.draft.contactId)===fresh.id){await session.refresh();records.set(otherKey,{...session.draft,detailsLoaded:true});}pendingModuleRender=true;window.PrototypeWorkspace.reload({reset:false});},confirm:confirmAction,canEdit:()=>{const editor=editors.get(key);return !!editor&&!editor.readOnly&&!editor.dirty()&&(!scopedKind(kind)||editor.record.canEdit===true);},canEditContact:()=>{const editor=editors.get(key);return !!editor&&!editor.readOnly&&!editor.busy;},canRemove:()=>!moduleDirty(key),guardedAction:(callback,settings)=>guardedAction(key,callback,settings),leadAction:(id,callback)=>editors.has(Number(id))?guardedAction(Number(id),callback,{refresh:true}):callback(null),refresh:()=>editors.get(key)?.load(),duplicateGuard:(id,{leads=false}={})=>{const contactKey='contact:'+Number(id),held=[contactKey,...(leads?opened.filter(other=>kindOf(other)==='lead'&&Number(editors.get(other)?.draft.contactId)===Number(id)):[])].filter(other=>{const editor=editors.get(other);return !!editor&&(editor.busy||editor.dirty()||moduleDirty(other));});return {open:editors.has(contactKey),blocked:held.length?'Enregistrez ou annulez d’abord les modifications ouvertes du contact #'+Number(id)+(leads?' ou de ses réservations.':'.'):''};},onDuplicatesChanged:async({removed=0}={})=>{const removedKey='contact:'+Number(removed);if(removed&&opened.includes(removedKey))closeRecord(removedKey,true,false);await loadHistory(key);if(contactsPage)void window.PrototypeContactsPage?.reload({quiet:true});},onWalletChanged:()=>void loadHistory(key,{quiet:true}),onRemoved:()=>{pendingRecordRemovals.add(key);},onChange:()=>{if(pendingRecordRemovals.has(key)&&!moduleBusy(key)){pendingRecordRemovals.delete(key);closeRecord(key,true);window.PrototypeWorkspace.reload({reset:false});return;}if(pendingModuleRender&&selected===key&&!moduleBusy(key)&&!moduleDirty(key)&&!interacting()){queueMicrotask(()=>{if(pendingModuleRender&&selected===key&&!moduleBusy(key)&&!moduleDirty(key)&&!interacting()){pendingModuleRender=false;renderRecord();}});}}};
    for(const [name,selector,component] of [['channels','[data-contact-channels],[data-next-linked-contact]',window.TriplanContactChannels],['payments','[data-next-payments]',window.TriplanNextPayments],['comments','[data-next-comments]',window.TriplanNextComments],['actions','[data-next-actions]',window.TriplanNextActions],['coupon','[data-next-coupon]',window.TriplanNextLeadCoupon],['loyalty','[data-next-contact-loyalty]',window.TriplanNextContactLoyalty],['duplicates','[data-next-contact-duplicates]',window.TriplanNextContactDuplicates],['whatsappGroup','[data-next-wa-group]',window.TriplanNextWhatsAppGroup],['editionWhatsApp','[data-next-edition-wa]',window.TriplanNextEditionWhatsApp],['editionCalls','[data-next-edition-calls]',window.TriplanNextEditionCalls],['editionProgramme','[data-next-edition-programme]',window.TriplanNextEditionProgramme],['editionCash','[data-next-edition-cash]',window.TriplanNextEditionPayments],['editionActivities','[data-next-edition-activities]',window.TriplanNextEditionActivities],['editionExpenses','[data-next-edition-expenses]',window.TriplanNextEditionExpenses],['editionBilan','[data-next-edition-bilan]',window.TriplanNextEditionBilan],['destination','.destination-workspace',window.PrototypeDestinations],['activity','.activity-workspace',window.PrototypeActivities],['provider','.provider-workspace',window.PrototypeProviders],['evaluation','.evaluation-workspace',window.PrototypeEvaluations]]){
      const placeholder=$('#record-content').querySelector(selector);if(!placeholder||!component)continue;
      if(modules.hosts[name]){reattachModule(placeholder,modules.hosts[name]);modules.controllers[name]?.sync?.({...record,readOnly:!options.canEdit()});modules.controllers[name]?.resume?.();}
      else{modules.hosts[name]=placeholder;modules.controllers[name]=component.mount(placeholder,{...record,readOnly:!options.canEdit()},name==='payments'?{...options,confirm:spec=>window.CrmConfirm.open(spec)}:['destination','activity','evaluation','provider'].includes(name)?{...options,data:name==='evaluation'?window.TriplanNextEvaluations:name==='activity'?window.TriplanNextActivities:name==='provider'?window.TriplanNextProviders:window.TriplanNextDestinations,openLead:id=>openRecord(id),openEdition:id=>openRecord(id,'edition'),openDestination:id=>openRecord(id,'destination'),guardedAction:(_id,callback,settings)=>guardedAction(key,callback,settings),reconcile:async()=>{const editor=editors.get(key);await editor.load();if(editor.readOnly)throw Error(editor.error||'Reprenez la main avant de modifier.');},onSaved:fresh=>{records.set(key,{...fresh,detailsLoaded:true});pendingModuleRender=true;}}:options);}
    }
  }
  async function saveRecord(close=false,fields=null){
    const key=selected,editor=currentEditor();if(!editor||editor.readOnly||editor.busy||!editor.dirty())return;
    if(editor.kind==='contact'&&(!fields||fields.some(field=>['contactPhones','contactEmails'].includes(field)))){try{recordModules.get(key)?.controllers.channels?.validate?.();}catch(error){notify(error.message);return;}}
    if(!fields&&!window.TriplanContactPhone.validate($('#record-content')))return;
    // Required selects sit behind the shared picker, whose native bubble may not show: name the field.
    for(const input of $('#record-content').querySelectorAll('[data-record-edit]'))if((!fields||fields.includes(input.name.split('.')[0]))&&!input.reportValidity()){notify('Complétez « '+(input.getAttribute('aria-label')||input.closest('label')?.childNodes[0]?.textContent?.trim()||'ce champ')+' » avant d’enregistrer.');return;}
    const dateValue=!fields||fields.includes('date')?editor.draft.date:editor.record.date,statusValue=!fields||fields.includes('statusSlug')?editor.draft.statusSlug:editor.record.statusSlug;
    if(editor.kind==='lead'&&editor.draft.pipeline==='group'&&(!fields||fields.some(field=>['date','statusSlug'].includes(field)))&&(dateValue!==editor.record.date||statusValue!==editor.record.statusSlug)){
      const departure=(!fields||fields.includes('trip')||editor.draft.trip===editor.record.trip)?editor.options.editions?.find(item=>item.date===dateValue):null,today=new Date().toLocaleDateString('en-CA');
      if((dateValue&&dateValue<today)||departure&&(departure.left<=0||!departure.onSale)){
        if(!await confirmAction('Départ hors disponibilité','Ce départ est passé, complet ou hors vente. Enregistrer cette affectation ?'))return;
        if(selected!==key||editor.readOnly||editor.busy)return;
      }
    }
    try{
      const saved=await (fields?editor.saveFields(fields):editor.save());records.set(key,{...saved,detailsLoaded:true});if(!fields||fields.includes('firstName'))editingIdentity.delete(key);if(!fields||fields.includes('additional')){editingAdditional.delete(key);editingStay.delete(key);}
      if(String(key).startsWith('contact:')){
        for(const [otherKey,other] of editors)if(otherKey!==key&&other.draft.contactId===saved.id&&!other.dirty()){const cached={...other.draft,name:saved.name,firstName:saved.firstName,lastName:saved.lastName,email:saved.email,phone:saved.phone,gender:saved.gender,detailsLoaded:false};await other.release();editors.delete(otherKey);records.set(otherKey,cached);}
      }
      if(selected===key)renderRecord();if(String(key).startsWith('contact:'))loadHistory(key);if(contactsPage)void window.PrototypeContactsPage?.reload({quiet:true});if(page==='wishlists')void window.PrototypeWishlistPage?.reload({quiet:true});window.PrototypeWorkspace.reload({reset:false});data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});
      notify('Modifications enregistrées');if(close)closeRecord(key);return true;
    }catch(error){notify(error.message);if(selected===key)renderRecord();}
  }
  function chrome({newKey=null}={}){
    window.PrototypeLayout.workspaceState(fullList,opened.length>0,fullRecord);$('#app').classList.toggle('table-view',fullList||!selected);$('#app').classList.toggle('record-view',fullRecord&&!fullList&&!!selected);
    const host=$('#record-tabs'),existing=new Map([...host.children].map(tab=>[tab.dataset.tabId,tab]));
    const reordered=[...existing.keys()].join(',')!==opened.map(String).join(',');
    if(reordered)window.PrototypeTabs.cancel();
    const tabs=opened.map(key=>{
      const record=records.get(key),name=record?.name||String(key),trashed=record?.trashed||record?.statusSlug==='trash';
      let tab=existing.get(String(key));
      if(!tab){tab=document.createElement('div');tab.className='record-tab';tab.dataset.tabId=String(key);tab.innerHTML='<button data-open-key="'+key+'"></button><button class="icon-button" data-close="'+key+'">'+icon('xmark')+'</button>';}
      tab.classList.toggle('current',selected===key);tab.classList.toggle('is-trash',!!trashed);
      const primary=tab.firstElementChild,label=icon(crmHost.spec(kindOf(key))?.icon||'plane')+' '+esc(name);
      if(primary.innerHTML!==label)primary.innerHTML=label;
      primary.setAttribute('aria-current',String(selected===key));primary.title=name+(trashed?' · Corbeille':'')+' · Glisser pour réordonner';
      tab.lastElementChild.setAttribute('aria-label','Fermer '+name);return tab;
    });
    if(reordered){const scroll=host.scrollLeft;host.replaceChildren(...tabs);host.scrollLeft=scroll;}
    const index=opened.indexOf(selected);$('#position').textContent=opened.length?(index+1)+' / '+opened.length:'';$('[data-action="previous"]').disabled=index<=0;$('[data-action="next"]').disabled=index<0||index>=opened.length-1;
    window.PrototypeTabs.sync?.({selected,newKey,onSelect:openKey});
    document.querySelectorAll('[data-action="view"]').forEach(button=>{button.setAttribute('aria-pressed',String(fullList));button.disabled=!selected;});$('[data-action="record-view"]').setAttribute('aria-pressed',String(fullRecord));
    syncSaveState();$('#workspace').setAttribute('aria-label','Fiche '+(crmHost.spec(kindOf(selected))?.label||''));
    $('.mobile-workspace-head').innerHTML='<button class="icon-button" data-action="mobile-back" aria-label="Retour à la liste">'+icon('chevron-left')+'</button><strong>'+esc(records.get(selected)?.name||'Fiche')+'</strong><button class="icon-button" data-close="'+selected+'" aria-label="Fermer la fiche">'+icon('xmark')+'</button>';
    $('#lead-list').querySelectorAll('.lead-row').forEach(row=>{row.classList.toggle('is-open',opened.includes(Number(row.dataset.lead)));row.setAttribute('aria-current',String(selected===Number(row.dataset.lead)));});
    window.PrototypeWorkspace.selected(selected,opened);window.PrototypeEditionPage?.selected(selected,opened);window.PrototypeDestinationPage?.selected(selected,opened);window.PrototypeActivityPage?.selected(selected,opened);window.PrototypeEvaluationPage?.selected(selected,opened);window.PrototypeContactsPage?.selected(selected,opened);window.PrototypeWishlistPage?.selected(selected,opened);window.PrototypeUsersPage?.selected(selected,opened);window.PrototypeTaskPage?.selected(selected,opened);window.PrototypeTaskTypesPage?.selected(selected,opened);window.PrototypeBlacklistRequestsPage?.selected(selected,opened);activeNav();
  }
  function identity(record,kind){
    return '<div class="identity-top"><span class="avatar">'+esc(initials(record.name))+'</span><div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2>'+window.PrototypeLeadDetails.gender(record.gender)+'<span class="badge">'+kind+'</span></div><div class="subtitle">'+(record.age==null?'':esc(record.age)+' ans · ')+esc(record.trip||record.status||'')+'</div></div><div class="identity-actions"><span class="workspace-edit-actions" data-record-save-actions hidden><button type="button" class="icon-button" data-action="save" aria-label="Enregistrer les modifications de la fiche" title="Enregistrer la fiche">'+icon('check')+'</button><button type="button" class="icon-button" data-action="cancel" aria-label="Annuler les modifications de la fiche" title="Annuler les modifications">'+icon('xmark')+'</button></span><span class="record-id">N° '+record.id+'<button class="copy-id" data-action="copy-id" aria-label="Copier le numéro">'+icon('copy')+'</button></span><button class="icon-button" data-action="more" aria-label="Autres actions" aria-haspopup="menu">'+icon('ellipsis')+'</button></div></div>';
  }
  function contactActions(record,withContact=true,extra=''){
    return '<div class="contact-actions"><button class="button primary" data-action="whatsapp" aria-label="Écrire sur WhatsApp à '+esc(record.name||'ce contact')+'" title="Ouvrir la conversation WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp</button><button class="button soft" data-action="phone" aria-label="Copier le téléphone">'+icon('phone')+' '+esc(record.phone||'Non renseigné')+'</button><button class="button soft email" data-action="email" aria-label="Écrire ou copier l’email" aria-haspopup="menu">'+icon('envelope')+' '+esc(record.email||'Non renseigné')+'</button>'+(withContact?'<button class="button soft" data-action="contact"'+(!record.contactId?' disabled':'')+'>Contact '+icon('arrow-up-right-from-square')+'</button>':'')+extra+'</div>';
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
    const editing=editingAdditional.has(selected),values=lead.additional||{},fields=additionalFields(lead);
    const body=editing?'<div class="field-grid">'+fields.map(([key,label])=>{
      const value=values[key]||'',name='additional.'+key;
      if(['first_time','first_hike'].includes(key))return choices(label,name,value,[{value:'',label:'Non renseigné'},{value:'yes',label:'Oui'},{value:'no',label:'Non'}]);
      if(key==='activity_type')return choices(label,name,value,keepChoice((lead.activityTypeChoices||[]).map(value=>({value,label:value})),value));
      return inputField(label,name,value,key.startsWith('date_')?'date':key==='people'?'number':'text',key==='people'?'min="1" max="10000" step="1"':'maxlength="255"');
    }).join('')+'</div>':keyValues(Object.fromEntries(fields.map(([key,label])=>[label,['first_time','first_hike'].includes(key)?({yes:'Oui',no:'Non'}[values[key]]||'Non renseigné'):key.startsWith('date_')?date(values[key]):values[key]||'Non renseigné'])));
    return '<section class="card additional-card"><div class="card-heading"><h3>Données complémentaires</h3>'+blockActions('edit-additional','les données complémentaires',editing)+'</div>'+body+'</section>';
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
  /** YouVIP « Détails du séjour » (#628), as in the classic panel: destination and dates editable, saved as lead data. */
  function stayFields(lead){
    const editing=editingStay.has(selected),values=lead.additional||{};
    const editable=[['city','Destination souhaitée','text'],['date_start','Date de départ','date'],['date_end','Date de retour','date'],['for','Pour','text'],['people','Nombre de personnes','number']];
    const body=editing?'<div class="field-grid">'+editable.map(([key,label,type])=>inputField(label,'additional.'+key,values[key]||'',type,type==='number'?'min="1" max="10000" step="1"':type==='text'?'maxlength="255"':'')).join('')+field('Type de séjour',lead.tripType)+'</div>'
      :'<div class="field-grid">'+field('Destination souhaitée',values.city)+field('Type de séjour',lead.tripType)+field('Pour',values.for)+field('Nombre de personnes',values.people)+field('Date de départ',values.date_start?date(values.date_start):'')+field('Date de retour',values.date_end?date(values.date_end):'')+'</div>';
    return body+(lead.subject?'<div class="field stay-subject"><span>Sujet</span><span class="value-field">'+esc(lead.subject)+'</span></div>':'')+privateTripButton(lead);
  }
  /** Business « Demande » (#629), as the classic panel's « Demande initiale »: the request and its four editable fields. */
  function requestFields(lead){
    const editing=editingStay.has(selected),values=lead.additional||{};
    const context=field('Organisation',lead.organisation)+field('Demande reçue le',lead.orderedAt?String(lead.orderedAt).slice(0,16):'');
    const body=editing?'<div class="field-grid">'+context+choices('Type d’activité','additional.activity_type',values.activity_type||'',keepChoice([{value:'',label:'Non renseigné'},...(lead.activityTypeChoices||[]).map(value=>({value,label:value}))],values.activity_type||''))
        +inputField('Nombre de participants','additional.people',values.people||'','number','min="1" max="10000" step="1"')+inputField('Durée','additional.duration',values.duration||'','text','maxlength="100" placeholder="Ex. : demi-journée, 2 jours"')
        +inputField('Date prévue','additional.date_start',values.date_start||'','date')+'</div>'
      :'<div class="field-grid">'+context+field('Type d’activité',values.activity_type)+field('Nombre de participants',values.people)+field('Durée',values.duration)+field('Date prévue',values.date_start?date(values.date_start):'')+'</div>';
    return body+(lead.clientNote?'<div class="note-entry business-request">'+esc(lead.clientNote)+'<small>Message de la demande</small></div>':'')+privateTripButton(lead);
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
  async function setSeatBlock(active,key=selected){
    const editor=editors.get(key);if(!editor)return;
    try{const saved=await editor.setSeatBlock(active);records.set(key,{...saved,detailsLoaded:true});if(selected===key)renderRecord();window.PrototypeWorkspace.reload({reset:false});notify(saved.saveMessage||'Blocage de place mis à jour');}
    catch(error){notify(error.message);if(selected===key)renderRecord();}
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
    const related=lead.familySize>1?'<div class="related-leads" aria-label="Voyageurs liés">'+family(lead).map(row=>'<button class="related-person" data-lead="'+row.id+'" aria-current="'+(selected===row.id)+'"><span class="avatar small">'+esc(initials(row.name))+'</span><span>'+esc(row.name)+'<small>'+(row.id===lead.familyRootId?'Référent':'Voyageur lié')+'</small></span></button>').join('')+'</div>':'';
    return '<section class="card identity-card">'+'<div data-next-actions hidden></div>'+identity(lead,lead.familySize>1?lead.familySize+' voyageurs liés':'Lead')+related+contactActions(lead,true,orderLink(lead))+
      '<ol class="journey" aria-label="Événements de la réservation"><li><strong>Réservation</strong><span>'+esc(date(lead.reserved))+'</span></li><li><strong>Paiement</strong><span>'+esc(lead.paymentLabel||'—')+'</span></li>'+(lead.pipeline==='business'?'<li class="upcoming"><strong>Date prévue</strong><span>'+esc(lead.additional?.date_start?date(lead.additional.date_start):'—')+'</span></li>':lead.pipeline==='product'?'<li class="'+(lead.statusSlug==='delivered'?'':'upcoming')+'"><strong>Livraison</strong><span>'+(lead.statusSlug==='delivered'?'Livrée':'À livrer')+'</span></li>':'<li class="upcoming"><strong>Départ prévu</strong><span>'+esc(date(lead.date))+'</span></li>')+'<li class="upcoming"><strong>Évaluation</strong><span>'+esc(lead.evaluationStatus||'—')+'</span></li></ol>'+
      '<div class="status-fields'+(lead.statusSlug==='past_trip'?'':' without-evaluation')+'">'+choices('Statut','statusSlug',lead.statusSlug,keepChoice(statusChoices(lead),lead.statusSlug,lead.status))+'<div class="field">Paiement<span class="value-field">'+badge(lead.paymentLabel)+'</span></div>'+seatControl(lead)+toggle('Liste noire','blacklisted',lead.blacklisted)+(lead.statusSlug==='past_trip'?'<div class="field"><span>Évaluation</span><span class="value-field evaluation-value">'+esc(lead.evaluationStatus||'En attente du client')+'</span></div>':'')+'</div>'+(lead.blacklisted?inputField('Motif de mise en liste noire','blacklistReason',lead.blacklistReason,'text','required'):'')+(lead.statusSlug==='canceled'?inputField('Motif d’annulation','cancelationReason',lead.cancelationReason,'text','required'):'')+'</section>'+
      '<div class="detail-grid lead-details"><div class="detail-column">'+card(lead.pipeline==='product'?'Commande':lead.pipeline==='vip'?'Détails du séjour':lead.pipeline==='business'?'Demande':'Réservation',reservationFields(lead),['vip','business'].includes(lead.pipeline)?blockActions('edit-stay',lead.pipeline==='vip'?'les détails du séjour':'la demande',editingStay.has(selected)):'<span class="workspace-edit-actions" data-reservation-actions hidden><button type="button" class="icon-button" data-action="save-reservation" aria-label="Enregistrer la réservation" title="Enregistrer la réservation">'+icon('check')+'</button><button type="button" class="icon-button" data-action="cancel-reservation" aria-label="Annuler les modifications de la réservation" title="Annuler la réservation modifiée">'+icon('xmark')+'</button></span>'+(lead.pipeline==='product'?'':lead.pipeline==='activity'?(lead.activityUrl&&safeHref(lead.activityUrl)?'<a class="icon-button" href="'+esc(safeHref(lead.activityUrl))+'" target="_blank" rel="noopener" aria-label="Voir la page de l’activité" title="Voir la page de l’activité">'+icon('arrow-up-right-from-square')+'</a>':''):'<button class="icon-button" data-action="trip" aria-label="Ouvrir l’édition">'+icon('arrow-up-right-from-square')+'</button>'))+
      paymentCard(lead)+(lead.pipeline==='business'?(lead.note?'<section class="card lead-notes"><div class="card-heading"><h3>Notes</h3></div><details class="previous-notes"><summary>Notes internes précédentes</summary><div class="note-entry">'+esc(lead.note)+'</div></details></section>':''):'<section class="card lead-notes"><div class="card-heading"><h3>Notes</h3></div>'+(lead.clientNote?'<div class="note-entry">'+esc(lead.clientNote)+'<small>Note client</small></div>':'')+'<label class="field"><span class="sr-only">Note interne</span><textarea data-record-edit name="note" aria-label="Note interne" placeholder="Ajouter une note…" rows="2">'+esc(lead.note)+'</textarea></label></section>')+
      '</div><section class="card messages-card"><div class="card-heading"><h3>Messages <span class="count">'+(lead.messagesLoaded?lead.messages.length:'—')+'</span></h3><button class="icon-button" data-action="new-message" aria-label="Nouveau message" aria-haspopup="menu" title="Nouveau message">'+icon('pen-to-square')+'</button></div><label class="search">'+icon('magnifying-glass')+'<input id="message-search" type="search" placeholder="Rechercher un message…" aria-label="Rechercher un message" value="'+esc(messageSearch)+'"></label><div class="message-filters">'+['','WhatsApp','Email'].map(type=>'<button class="chip" data-channel="'+type+'" aria-pressed="'+(channel===type)+'">'+(type||'Tout')+' · '+lead.messages.filter(item=>!type||item.channel===type).length+'</button>').join('')+'</div><div id="messages"></div></section></div>'+
      '<section data-next-linked-contact></section>'+additionalCard(lead)+originCard(lead)+leadExtras(lead)+'<section data-next-comments'+(lead.pipeline==='business'?' data-comments-title="Commentaires internes" data-comments-hint="Visible uniquement par l’équipe."':'')+'></section>'+
      (lead.metadataRows?.length?'<details class="card contact-disclosure"><summary>Métadonnées '+icon('chevron-down')+'</summary>'+keyValues(lead.metadata)+'</details>':'');
  }
  function historyResults(record){
    if(!record.history)return empty({title:record.historyError?'Historique indisponible':'Chargement des réservations…',detail:record.historyError||'',action:record.historyError?'retry-history':null,label:'Réessayer',glyph:'clock-rotate-left'});
    const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();
    const query=normalize(historySearches.get(selected)),matches=record.history.filter(row=>normalize([row.id,row.trip,row.status,date(row.date)].join(' ')).includes(query));
    if(!matches.length)return '<div role="status">'+empty({title:query?'Aucune réservation trouvée':'Aucune réservation',detail:'',glyph:'clock-rotate-left'})+'</div>';
    return '<span class="sr-only" role="status">'+matches.length+' réservation'+(matches.length===1?'':'s')+'</span><div class="contact-history-list">'+matches.map(row=>'<button class="history-lead" data-lead="'+row.id+'"><span class="history-symbol">'+icon('suitcase-rolling')+'</span><span><strong>'+esc(row.trip)+'</strong><small>N° '+row.id+' · Réservé le '+esc(date(row.date))+'</small></span>'+badge(row.status)+icon('arrow-up-right-from-square')+'</button>').join('')+'</div>';
  }
  function renderContact(record){
    const editing=editingIdentity.has(selected),types=[['particulier','B2C'],['entreprise','B2B'],['prestataire','Prestataire']];
    const identityFields=editing?'<div class="field-grid" data-resize-group>'+inputField('Prénom','firstName',record.firstName,'text','required maxlength="80" autocomplete="given-name"')+inputField('Nom','lastName',record.lastName,'text','maxlength="80" autocomplete="family-name"')+inputField('Date de naissance','birthday',record.birthday,'date')+choices('Genre','genderCode',record.genderCode,[{value:'',label:'Non renseigné'},{value:'M',label:'Homme'},{value:'F',label:'Femme'}])+inputField('CIN','cin',record.cin)+inputField('Ville','city',record.city)+inputField('Adresse','address',record.address)+inputField('Code postal','zip',record.zip)+'</div>':'<dl class="identity-read compact-facts workspace-facts">'+[['Prénom',record.firstName],['Nom',record.lastName],['Date de naissance',date(record.birthday)],['Genre',record.gender],['CIN',record.cin],['Ville',record.city],['Adresse',record.address],['Code postal',record.zip]].map(([label,value])=>'<div><dt>'+label+'</dt><dd'+(label==='Genre'?' class="gender-indicator--'+(value==='Femme'?'female':value==='Homme'?'male':'unknown')+'"':'')+'>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';
    const history='<label class="search contact-history-search">'+icon('magnifying-glass')+'<input data-history-search type="search" placeholder="Rechercher une réservation…" aria-label="Rechercher dans l’historique des réservations" value="'+esc(historySearches.get(selected)||'')+'"></label><div data-contact-history-results>'+historyResults(record)+'</div>';
    return '<section class="card contact-identity">'+'<div data-next-actions hidden></div>'+identity(record,'Contact')+contactActions(record,false)+'<div class="contact-status">'+(clientStatus(record)?'<div class="field">Statut client<span class="value-field"><span class="status-cell '+esc(record.clientStats.status)+'">'+esc(record.clientStats.label)+'</span></span></div>':choices('Statut','statusSlug',record.statusSlug,keepChoice([{value:'new',label:'Nouveau'},{value:'interested',label:'Intéressé'},{value:'client',label:'Client'}],record.statusSlug,record.status)))+toggle('Liste noire','blacklisted',record.blacklisted)+'</div>'+(record.blacklisted?inputField('Motif de mise en liste noire','blacklistReason',record.blacklistReason,'text','required'):'')+'</section><div class="contact-grid"><div class="detail-column">'+
      card('Identité',identityFields,blockActions('edit-contact-identity','l’identité',editing),'identity')+'<section data-contact-channels data-contact-block="channels"></section>'+
      card('Notes et suivi','<div class="contact-notes">'+noteField('Préférences','preferredNote',record.preferredNote)+noteField('Note commerciale','commercialNote',record.commercialNote)+'</div>','','notes')+'</div><div class="detail-column">'+card('Vue d’ensemble',contactOverview(record),'','overview')+card('Segmentation et consentement','<fieldset class="contact-types"><legend class="sr-only">Types de contact</legend>'+types.map(([value,label])=>'<label><input type="checkbox" data-record-type value="'+value+'" '+(record.types.includes(value)?'checked':'')+'>'+label+'</label>').join('')+'</fieldset>'+(record.types.includes('entreprise')?'<div class="field-grid">'+inputField('Entreprise','company',record.company)+inputField('Fonction','position',record.position)+'</div>':'')+'<div class="contact-switches">'+toggle('Consentement marketing','marketing',record.marketing)+toggle('Email vérifié','verified',record.verified)+'</div>','','segment')+'</div></div>'+card('Historique des réservations',history,'','history')+'<section class="card" data-next-contact-loyalty data-contact-block="wallet" hidden></section><section class="card" data-next-contact-duplicates data-contact-block="duplicates" hidden></section><section data-next-comments data-contact-block="comments"></section>';
  }
  function renderMessages(){
    const lead=currentRecord(),host=$('#messages');if(!host||!lead)return;
    const matches=lead.messages.filter(item=>(!channel||item.channel===channel)&&item.title.toLocaleLowerCase().includes(messageSearch.toLocaleLowerCase()));
    host.innerHTML=matches.length?matches.map(item=>'<div class="message"><span class="message-symbol '+(item.channel==='WhatsApp'?'wa':'')+'">'+(item.channel==='WhatsApp'?'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>':icon('envelope'))+'</span><span><span class="message-title">'+esc(item.title)+'</span><span class="message-meta">'+esc([date(item.date),item.source].filter(Boolean).join(' · '))+'</span></span><span class="message-state">'+esc(item.status)+'</span></div>').join(''):empty({title:lead.messagesLoaded?'Aucun message trouvé':'Messages non chargés',detail:lead.messagesLoaded?'':'Le suivi sera raccordé dans ce module.',glyph:'envelope'});
  }
  function renderRecord(){
    if(renderedKey===selected&&(moduleBusy(selected)||kindOf(selected)==='edition'&&window.PrototypeEditionEditor?.isEditing?.()||['destination','activity','evaluation','provider','user','role','task','task-type'].includes(kindOf(selected))&&moduleDirty(selected))){pendingModuleRender=true;syncSaveState();return;}
    clearRecordLoading();rememberScroll();const record=currentRecord(),host=$('#record-content'),controlState=renderedKey===selected?window.PrototypeControls.capture?.(host):null;if(controlState?.length)controlSnapshots.set(selected,controlState);if(renderedKey!==selected)controlSnapshots.clear();if(!detachModules()){pendingModuleRender=true;return;}window.PrototypeControls.release(host);
    window.TriplanResponsiveWorkspace?.detach();
    const loading=recordRequests.has(selected)&&!record?.detailsLoaded,kind=kindOf(selected);
    host.innerHTML=loading?'':record?.detailsLoaded?editorNotice()+(accessKind(kind)?window.PrototypeUsers.render(record):kind==='contact'?renderContact(record):kind==='edition'?window.PrototypeEditions.render({...record,readOnly:currentEditor()?.readOnly},travelerStates.get(record.id)):kind==='destination'?window.PrototypeDestinations.render({...record,readOnly:currentEditor()?.readOnly}):kind==='activity'?window.PrototypeActivities.render({...record,readOnly:currentEditor()?.readOnly}):kind==='evaluation'?window.PrototypeEvaluations.render({...record,readOnly:currentEditor()?.readOnly}):kind==='provider'?window.PrototypeProviders.render({...record,readOnly:currentEditor()?.readOnly}):kind==='task'?window.PrototypeTasks.render(record):kind==='task-type'?window.PrototypeTaskTypes.render(record):renderLead(record)):record?empty({title:'Fiche non chargée',detail:'',action:'retry-record',label:'Charger la fiche',glyph:'address-book'}):empty({title:editionPage?'Choisissez une édition':'Choisissez un lead',detail:'',glyph:editionPage?'calendar-days':'address-book'});
    renderedKey=loading?null:selected;if(loading)clearRecordLoading=window.PrototypeSkeleton.show(host,workspaceShape(kind));if(record?.detailsLoaded)mountModules(selected,record);if(record?.detailsLoaded&&kind==='lead')renderMessages();
    if(record?.detailsLoaded&&['edition','destination','activity','provider'].includes(kind)){const heading=host.querySelector('.identity-top');if(heading&&!heading.querySelector('[data-context-header]')){const button=document.createElement('button');button.type='button';button.className='icon-button';button.dataset.contextHeader='';button.setAttribute('aria-label','Autres actions');button.setAttribute('aria-haspopup','menu');button.innerHTML=icon('ellipsis');const key=selected;button.onclick=()=>window.TriplanRowContextMenu.open({row:button,kind:kindOf(key),id:idOf(key)});(heading.querySelector('.identity-actions')||heading).append(button);}}
    window.TriplanResponsiveWorkspace?.attach(host,{kind:record?.detailsLoaded?kind:null,recordKey:selected});
    syncSaveState();window.TriplanContactPhone.render(host,record||{});window.PrototypeRecordActions.enhance(host);window.PrototypeControls.enhance(host);if(kind==='edition'&&record?.detailsLoaded)window.PrototypeEditionEditor.enhance(host,record).catch(error=>notify(error.message));if(currentEditor()&&record?.pipeline==='group')syncReservationOptions(currentEditor());if(controlSnapshots.has(selected)&&window.PrototypeControls.restore?.(host,controlSnapshots.get(selected)))controlSnapshots.delete(selected);$('#record-scroll').scrollTop=host.classList.contains('workspace-block-mode')?0:scrollStates.get(selected)||0;chrome();
  }
  async function openRecord(id,kind='lead'){

    if(moduleBusy(selected)){notify('Attendez la fin de l’action en cours.');return;}
    if(window.PrototypeEditionEditor?.hasDraft?.()&&!await confirmAction('Fermer la modification ?','Les modifications non enregistrées de cette section seront perdues.'))return;
    if(window.PrototypeEditionEditor?.isEditing?.()&&!window.PrototypeEditionEditor.close())return;
    const key=crmHost.keyOf(id,kind),token=++requestSequence;rememberScroll();
    const previous=selected,previousIndex=opened.indexOf(previous),isNew=!opened.includes(key);
    const direction=isNew||opened.indexOf(key)>=previousIndex?1:-1;
    const reveal=()=>{if(previous!=null&&previous!==key)window.PrototypeMotion.animate($('#record-content'),[{opacity:.78,transform:'translateX('+direction*24+'px)'},{opacity:1,transform:'none'}],{duration:180});};
    if(records.get(key)?.detailsLoaded&&!isNew){const show=()=>{selected=key;fullList=false;renderRecord();};if(fullList)changeView(show);else show();reveal();return;}
    if(!records.has(key))records.set(key,{id:crmHost.recordId(id,kind),name:'Chargement…'});
    let clear;const show=()=>{
      selected=key;if(isNew)opened.splice(previousIndex<0?opened.length:previousIndex+1,0,key);fullList=false;chrome({newKey:isNew?key:null});detachModules();window.PrototypeControls.release($('#record-content'));window.TriplanResponsiveWorkspace?.detach();$('#record-content').replaceChildren();renderedKey=null;$('#record-scroll').scrollTop=0;
    clearRecordLoading();clear=window.PrototypeSkeleton.show($('#record-content'),workspaceShape(kind));clearRecordLoading=clear;recordRequests.set(key,token);
    };if(previous==null||fullList)changeView(show);else show();
    try{
      if(kind==='edition')await ensureEditions();
      if(kind==='destination')await ensureDestinations();
      if(kind==='activity')await ensureActivities();
      if(kind==='evaluation')await ensureEvaluations();
      if(kind==='provider')await ensureProviders();
      if(accessKind(kind))await ensureUsers();
      if(kind==='task'){await ensureTasks();taskConfig=await window.TriplanNextTasks.config();}
      if(kind==='task-type')await ensureTaskTypes();
      const record=accessKind(kind)?await window.TriplanNextUsers.get(kind,id):kind==='contact'?await data.contact(Number(id)):kind==='edition'?await window.TriplanNextEditions.edition(Number(id)):kind==='destination'?await window.TriplanNextDestinations.destination(Number(id)):kind==='activity'?await window.TriplanNextActivities.activity(Number(id)):kind==='evaluation'?await window.TriplanNextEvaluations.get(Number(id)):kind==='provider'?await window.TriplanNextProviders.provider(Number(id)):kind==='task'?await window.TriplanNextTasks.get(Number(id)):kind==='task-type'?await window.TriplanNextTaskTypes.get(String(id)):await data.lead(Number(id));if(!opened.includes(key)||recordRequests.get(key)!==token)return;record.detailsLoaded=true;records.set(key,record);if(kind==='edition'){editionRows.set(record.id,record);void loadTravelers(record.id);}if(!accessKind(kind)&&kind!=='task'&&kind!=='task-type'){const editor=attachEditor(key,record);editor.load().then(()=>{if(kind==='contact')loadHistory(key);}).catch(error=>{if(selected===key)notify(error.message);});}
      if(selected!==key)return;clear();renderRecord();
      reveal();
      if(document.documentElement.dataset.input==='keyboard')$('#record-name')?.focus({preventScroll:true});
    }catch(error){if(selected!==key||recordRequests.get(key)!==token)return;clearRecordLoading();$('#record-content').innerHTML=empty({title:'Impossible d’ouvrir la fiche',detail:error.message,action:'retry-record',label:'Réessayer',glyph:'circle-exclamation'});notify(error.message);}
    finally{if(recordRequests.get(key)===token)recordRequests.delete(key);clear();}
  }
  function closeRecord(key,discard=false,animate=true){if(editors.get(key)?.busy||moduleBusy(key))return;if(!discard&&(editors.get(key)?.dirty()||moduleDirty(key)))return confirmDiscard(()=>closeRecord(key,true));const closingCurrent=selected===key;const close=()=>{if(closingCurrent){if(kindOf(key)==='edition'&&window.PrototypeEditionEditor?.close?.()===false)return;++requestSequence;rememberScroll();}for(const controller of Object.values(recordModules.get(key)?.controllers||{}))controller?.destroy?.();recordModules.delete(key);window.TriplanResponsiveWorkspace?.forget?.(key);controlSnapshots.delete(key);editingAdditional.delete(key);editingStay.delete(key);editors.get(key)?.release();editors.delete(key);records.delete(key);recordRequests.delete(key);scrollStates.delete(key);historySearches.delete(key);editingIdentity.delete(key);opened=opened.filter(item=>item!==key);if(closingCurrent){selected=opened.at(-1)||null;renderRecord();}else chrome();};if(animate&&closingCurrent&&opened.length===1)changeView(close);else close();}
  async function copy(value,button){
    if(value==null||value===''){notify('Valeur non renseignée');return;}
    try{await window.PrototypeCopy.write(button,String(value));notify('Copié');}catch{notify('Copie impossible. Réessayez.');}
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
    const key=selected,record=currentRecord(),actions=recordModules.get(key)?.controllers.actions;
    const prepared=(actions?.items()||[]).filter(group=>['email','whatsapp'].includes(group.action)&&group.children).flatMap(group=>group.children.map(item=>({...item,label:(group.action==='email'?'Email':'WhatsApp')+' · '+item.label,...(group.action==='email'?{icon:'paper-plane'}:{iconClass:'fa-brands fa-whatsapp'})})));
    const items=[{action:'write-email',label:'Écrire un email',icon:'envelope',disabled:!record?.email},{action:'write-whatsapp',label:'Écrire sur WhatsApp',iconClass:'fa-brands fa-whatsapp',disabled:!whatsAppUrl(record?.phone)},...prepared];
    window.PrototypeRecords.openMenu(trigger,items,choice=>{if(selected!==key)return;if(choice==='write-email')writeEmail(record);else if(choice==='write-whatsapp')openWhatsApp(record);else void actions?.run(choice);},{label:'Nouveau message',heading:'Nouveau message'});
  }
  async function more(trigger,id=selected){
    if(!recordModules.get(id)?.controllers.actions){await openRecord(String(id).replace('contact:',''),String(id).startsWith('contact:')?'contact':'lead');}
    const actions=recordModules.get(id)?.controllers.actions;
    if(actions)actions.open(trigger.isConnected?trigger:$('#record-content [data-action="more"]'));
  }
  function changeView(change){window.PrototypeMotion.layout([$('.list-pane'),$('#workspace')],()=>{change();chrome();window.PrototypeLayout.refresh();});}
  function clearFilters(){status='';payment='';trash=false;window.TriplanPipelineDropdown.set($('[data-pipe-field="status"]'),'');window.TriplanPipelineDropdown.set($('[data-pipe-field="payment"]'),'');$('[data-action="trash"]').setAttribute('aria-pressed','false');window.PrototypeWorkspace.clearFilters();window.PrototypeWorkspace.reload({reset:true});}
  function action(name,button){
    const record=currentRecord();
    switch(name){
      case 'toggle-nav':window.PrototypeShell.toggleNav();activeNav();return;
      case 'swap-panes':window.PrototypeLayout.swap();return;
      case 'view':changeView(()=>{fullList=!fullList;fullRecord=false;});return;
      case 'record-view':changeView(()=>{fullRecord=!fullRecord;fullList=false;});return;
      case 'restore-workspace':changeView(()=>{fullList=false;fullRecord=false;});return;
      case 'mobile-back':case 'back':fullList=true;chrome();return;
      case 'previous':case 'next':{const key=opened[opened.indexOf(selected)+(name==='next'?1:-1)];if(key!=null){channel='';messageSearch='';openKey(key);}return;}
      case 'close-all':{const close=()=>{if([...editors.values()].some(editor=>editor.busy)||opened.some(moduleBusy))return;changeView(()=>[...opened].forEach(key=>closeRecord(key,true,false)));};if([...editors.values()].some(editor=>editor.dirty())||opened.some(moduleDirty))confirmDiscard(close);else close();return;}
      case 'close-modal':$('#modal').close();return;
      case 'save':case 'save-close':void saveRecord(name==='save-close',currentEditor()?.kind==='lead'&&button?.closest('[data-record-save-actions]')?leadDetailsScope:null);return;
      case 'cancel':if(currentEditor()?.kind==='lead'&&button?.closest('[data-record-save-actions]'))currentEditor().cancelFields(leadDetailsScope);else currentEditor()?.cancel();return;
      case 'save-reservation':void saveRecord(false,reservationScope);return;
      case 'cancel-reservation':currentEditor()?.cancelFields(reservationScope);renderRecord();return;
      case 'edit-contact-identity':if(currentEditor()?.readOnly)return;if(editingIdentity.has(selected)){if(currentEditor().dirty(identityFields)){void saveRecord(false,identityFields);return;}editingIdentity.delete(selected);}else editingIdentity.add(selected);renderRecord();if(editingIdentity.has(selected))$('[name="firstName"]')?.focus();return;
      case 'cancel-edit-contact-identity':editingIdentity.delete(selected);currentEditor()?.cancelFields(identityFields);renderRecord();return;
      case 'takeover':currentEditor()?.takeover().catch(error=>notify(error.message));return;
      case 'retry-editor':currentEditor()?.load().catch(error=>notify(error.message));return;
      case 'retry-history':loadHistory(selected);return;
      case 'list-filters':Promise.resolve((editionPage?window.PrototypeEditionPage:destinationPage?window.PrototypeDestinationPage:activityPage?window.PrototypeActivityPage:page==='prestataires'?window.PrototypeProviderPage:evaluationPage?window.PrototypeEvaluationPage:contactsPage?window.PrototypeContactsPage:newsletterPage?window.PrototypeNewsletterPage:blacklistPage?window.PrototypeBlacklistRequestsPage:window.PrototypeWorkspace)?.filters(body=>modal('Filtres',body))).catch(error=>notify(error.message));return;
      case 'clear-list-filters':clearFilters();return;
      case 'trash':trash=!trash;button.setAttribute('aria-pressed',String(trash));window.PrototypeWorkspace.reload({reset:true});return;
      case 'copy-id':if(record)copy(record.id,button);return;
      case 'contact':if(record?.contactId)openRecord(record.contactId,'contact');return;
      case 'more':more(button);return;
      case 'retry-record':{const key=selected;opened=opened.filter(item=>item!==key);openKey(key);return;}
      case 'phone':if(record?.phone)copy(record.phone,button);else notify('Téléphone non renseigné');return;
      case 'email':emailMenu(button,record);return;
      case 'whatsapp':openWhatsApp(record);return;
      case 'new-message':messageMenu(button);return;
      case 'trip':void openLeadEdition(record);return;
      case 'destination-form':case 'edition-form':void openBookingForm(record,name==='edition-form'?'edition':'destination');return;
      case 'edition-settings':void editionSettings(record?.id);return;
      case 'edition-private':void editionDialog(record?.id,'private');return;
      case 'edition-pricing':{const task=window.PrototypeEditionEditor?.editPricing(record?.id);syncSaveState();void Promise.resolve(task).catch(error=>notify(error.message)).finally(syncSaveState);return;}
      case 'edition-whatsapp':void editionWhatsApp(record?.id);return;
      case 'edition-travelers-retry':void loadTravelers(record?.id);return;
      case 'retry-editions-page':case 'retry-client-duplicates':return;
      case 'create':createMenu(button);return;
      case 'menu-create':if(button.dataset.createType)openCreate(button.dataset.createType,button);else createMenu(button);return;
      case 'edit-additional':if(currentEditor()?.readOnly)return;if(editingAdditional.has(selected)){if(currentEditor().dirty(['additional'])){void saveRecord(false,['additional']);return;}editingAdditional.delete(selected);}else editingAdditional.add(selected);renderRecord();return;
      case 'edit-stay':if(currentEditor()?.readOnly)return;if(editingStay.has(selected)){if(currentEditor().dirty(['additional'])){void saveRecord(false,['additional']);return;}editingStay.delete(selected);}else editingStay.add(selected);renderRecord();if(editingStay.has(selected))$('#record-content [name^="additional."]')?.focus();return;
      case 'cancel-edit-stay':editingStay.delete(selected);currentEditor()?.cancelFields(['additional']);renderRecord();return;
      case 'cancel-edit-additional':editingAdditional.delete(selected);currentEditor()?.cancelFields(['additional']);renderRecord();return;
      case 'about':location.href=config.baseUrl+'profile';return;
      case 'logout':location.href=config.logoutUrl;return;
      default:unavailable();
    }
  }
  const editionScript=crmHost.scriptLoader({error:'Module des éditions indisponible. Réessayez.'});
  function mergeEditions(next){
    for(const row of next||[]){editionRows.set(Number(row.id),row);const key='edition:'+row.id;if(!editors.has(key))records.set(key,row);}
  }
  async function editionLoad(id){const row=await window.TriplanNextEditions.edition(Number(id));mergeEditions([row]);return row;}
  async function editionSaved(next){
    window.PrototypeEditionPage?.invalidate?.();
    mergeEditions(next);
    await Promise.allSettled((next||[]).map(row=>{const editor=editors.get('edition:'+row.id);return editor&&!editor.busy?editor.refresh():null;}));
    window.PrototypeEditionPage?.refresh();
    if(kindOf(selected)==='edition'){if(interacting()||moduleBusy(selected))pendingModuleRender=true;else renderRecord();}
  }
  async function editionGuardedAction(id,callback,options){
    const key='edition:'+Number(id);let editor=editors.get(key),temporary=false;
    if(!editor){editor=attachEditor(key,editionRows.get(Number(id))||await editionLoad(id));temporary=true;await editor.load();}
    try{const result=await editor.runAction(callback,options);try{await editionSaved(result?.editions?.length?result.editions:[editor.record]);}catch(error){error.saved=true;error.uncertain=true;throw error;}return result;}
    finally{if(temporary&&!opened.includes(key)){await editor.release();if(editors.get(key)===editor)editors.delete(key);}}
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
    return destinationTask ||= (async()=>{assetStyle('destinations-workspace.css');assetStyle('destination-preview.css');assetStyle('destination-photos.css');assetStyle('media-crop.css');for(const name of ['destination-data.js','device-preview.js','destination-preview.js','media-crop.js','destination-photos.js','destination-editor.js','destination-catalogues.js','destinations.js'])await editionScript(name);})().catch(error=>{destinationTask=null;throw error;});
  }
  function ensureBookingForms(){
    return bookingFormsTask ||= (async()=>{assetStyle('booking-forms.css');assetStyle('destination-preview.css');for(const name of ['device-preview.js','destination-preview.js','booking-form-builder.js','booking-forms-page.js'])await editionScript(name);})().catch(error=>{bookingFormsTask=null;throw error;});
  }
  async function openBookingForm(record,kind){
    if(!record)return;const key=kind+':'+record.id;
    try{await ensureBookingForms();window.CrmBookingFormBuilder.open({scope:kind,productType:'group_trip',id:record.id},{guardedAction:callback=>guardedAction(key,callback),reconcile:async()=>{const editor=editors.get(key);if(!editor)throw Error('Cette fiche est fermée.');await editor.load();if(editor.readOnly)throw Error(editor.error||'Reprenez la main avant de modifier ce formulaire.');},onSaved:async()=>{await editors.get(key)?.refresh();pendingModuleRender=true;notify('Formulaire enregistré');}});}
    catch(error){notify(error.message);}
  }
  // Activities (#643) reuse the destination record styles; the catalogue page owns its own list script.
  function ensureActivities(){
    return activityTask ||= (async()=>{assetStyle('destinations-workspace.css');assetStyle('activities-workspace.css');for(const name of ['activity-data.js','activities.js','destinations.js','destination-editor.js','activity-editor.js'])await editionScript(name);})().catch(error=>{activityTask=null;throw error;});
  }
  function ensureActivityPage(){
    return activityPageTask ||= (async()=>{await ensureActivities();assetStyle('destination-page.css');await editionScript('activity-page.js');window.PrototypeActivityPage.mount({list:options=>window.TriplanNextActivities.list(options),open:id=>openRecord(id,'activity'),modal,notice:notify,onIdle:()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}}});})().catch(error=>{activityPageTask=null;throw error;});
  }
  // Providers (#645) reuse the destination record styles; the directory page owns its own list script.
  function ensureProviders(){
    return providerTask ||= (async()=>{for(const name of ['destinations-workspace.css','vendor/prestataires-workspace.css','vendor/prestataire-applicability.css','providers-workspace.css','user-phone.css'])assetStyle(name);
      for(const name of ['provider-data.js','providers.js','user-phone.js','vendor/prestataire-pricing.js','vendor/prestataire-applicability.js','provider-editor.js'])await editionScript(name);})().catch(error=>{providerTask=null;throw error;});
  }
  function ensureProviderPage(){
    return providerPageTask ||= (async()=>{await ensureProviders();assetStyle('destination-page.css');await editionScript('provider-page.js');window.PrototypeProviderPage.mount({list:options=>window.TriplanNextProviders.list(options),open:id=>openRecord(id,'provider'),modal,notice:notify,onView:view=>prestatairesView?.(view),onIdle:()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}}});})().catch(error=>{providerPageTask=null;throw error;});
  }
  function ensureDestinationPage(){
    return destinationPageTask ||= (async()=>{await ensureDestinations();assetStyle('destination-page.css');await editionScript('destination-page.js');window.PrototypeDestinationPage.mount({open:id=>openRecord(id,'destination'),modal,notice:notify,onIdle:()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}}});})().catch(error=>{destinationPageTask=null;throw error;});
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
  function ensureContacts(){
    return contactsTask ||= (async()=>{assetStyle('contacts.css');await editionScript('contacts-page.js');window.PrototypeContactsPage.mount({open:id=>openRecord(id,'contact'),modal,notice:notify});})().catch(error=>{contactsTask=null;throw error;});
  }
  // « Tâches » (#655): the list and record over the classic triplan_assignments endpoint.
  function ensureTasks(){
    return tasksTask ||= (async()=>{assetStyle('tasks.css');for(const name of ['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-page.js','task-create.js'])await editionScript(name);window.PrototypeTaskPage.mount({open:id=>openRecord(id,'task'),create:button=>openCreate('task',button),modal,notice:notify});tasksReady=true;})().catch(error=>{tasksTask=null;throw error;});
  }
  // « Types de tâches » (#656): the catalogue from the same endpoint; the type form renders the preview.
  function ensureTaskTypes(){
    return taskTypesTask ||= (async()=>{assetStyle('tasks.css');for(const name of ['task-data.js','vendor/task-fields.js','vendor/task-titles.js','tasks.js','task-types.js','task-type-editor.js','task-types-page.js'])await editionScript(name);window.PrototypeTaskTypesPage.mount({open:id=>openRecord(id,'task-type'),modal,notice:notify,onTypes:syncTaskTypes});})().catch(error=>{taskTypesTask=null;throw error;});
  }
  // A type changed elsewhere repaints its open record; open sections keep their drafts (task-types.js).
  function syncTaskTypes(types){
    for(const key of opened){if(kindOf(key)!=='task-type')continue;const fresh=types.find(type=>type.id===idOf(key)),current=records.get(key);if(!fresh||!current?.detailsLoaded||fresh.version===current.version)continue;records.set(key,{...fresh,detailsLoaded:true});recordModules.get(key)?.controllers.taskType?.sync?.(fresh);}
    chrome();
  }
  function ensureUsers(){
    return usersTask ||= (async()=>{assetStyle('users.css');assetStyle('user-phone.css');for(const name of ['user-phone.js','user-data.js','users.js','users-page.js'])await editionScript(name);usersContext=await window.TriplanNextUsers.context();window.PrototypeUsersPage.mount({open:(kind,id)=>openRecord(id,kind),notice:notify,modal,onContext:value=>{usersContext=value;}});})().catch(error=>{usersTask=null;throw error;});
  }
  function ensureDashboards(){
    return dashboardTask ||= (async()=>{assetStyle('dashboards.css');for(const name of ['vendor/dashboard-layout.js','vendor/dashboard-motion.js','dashboard-layout.js','dashboard-motion.js','dashboard-charts.js','dashboard-live-data.js','dashboards.js'])await editionScript(name);window.PrototypeDashboards.mount({modal,notice:notify});})().catch(error=>{dashboardTask=null;throw error;});
  }
  // An edition bulk action (#640) waits for open editions to be saved or discarded, like the lead bar.
  function editionBulkBlocked(ids){
    const held=ids.map(Number).filter(id=>{const key='edition:'+id,editor=editors.get(key);return !!editor&&(editor.busy||editor.dirty()||moduleDirty(key)||editionHeaderPending.has(id)||Object.values(recordModules.get(key)?.controllers||{}).some(controller=>controller?.busy?.()||controller?.hasDraft?.()));});
    return held.length?'Enregistrez ou annulez les modifications '+(held.length>1?'des éditions ':'de l’édition ')+held.map(id=>'#'+id).join(', ')+' avant cette action groupée.':'';
  }
  // « Dupliquer » and « Annuler l’édition » (#642), from the record's « Autres actions ». Their module loads on first use.
  async function editionRecordAction(id,action,key){
    await editionScript('edition-record-actions.js');const actions=window.TriplanNextEditionRecordActions;
    if(action==='duplicate'){const result=await actions.duplicate(id,{returnFocus:document.activeElement});if(result){await openRecord(Number(result.id),'edition');void refreshEditions({quiet:true});}return;}
    if(moduleDirty(key))throw Error('Enregistrez ou annulez les modifications de cette fiche avant d’annuler l’édition.');
    if(await actions.cancel(id,{guardedAction:editionGuardedAction,notify}))await refreshEditions({quiet:true});
  }
  async function editionTrash(id,restore=false){
    const api=window.TriplanNextEditions,context=await api.trashContext(id);
    return editionGuardedAction(id,claims=>api.trash(id,{version:context.version,restore,claims}));
  }
  function ensureEditions(){
    return editionTask ||= (async()=>{
      for(const name of ['editions-workspace.css','edition-calendar.css'])assetStyle(name);
      for(const name of ['edition-data.js','editions.js','edition-editor.js','edition-bulk-actions.js','edition-page.js','edition-settings.js','edition-whatsapp-group.js','edition-field-programme.js','edition-field-payments.js','edition-field-activities.js','edition-field-expenses.js','edition-field-calls.js','edition-field-bilan.js'])await editionScript(name);
      const api=window.TriplanNextEditions;
      window.PrototypeEditionPage.mount({
        records:()=>[...editionRows.values()],get:id=>editionRows.get(Number(id)),list:options=>api.list(options),merge:mergeEditions,
        load:editionLoad,open:id=>openRecord(id,'edition'),modal,notice:notify,confirm:confirmAction,guardedAction:editionGuardedAction,
        canEdit:id=>{const session=editors.get('edition:'+id);return !!session&&!session.readOnly&&!session.busy&&session.record.canEdit===true;},
        reconcile:async id=>{const session=editors.get('edition:'+id);if(!session)throw Error('Cette fiche est fermée.');await session.load();if(session.readOnly)throw Error(session.error||'Reprenez la main avant de modifier.');},
        request:(...args)=>api.request(...args),drivers:id=>api.drivers(id),publish:(...args)=>api.publish(...args),onSaved:editionSaved,
        createLookup:options=>api.createLookup(options),create:(payload,options)=>api.create(payload,options),canCreate:config.canCreateEditions===true,
        setSale:editionSale,trash:id=>editionTrash(id),restore:id=>editionTrash(id,true),blocked:editionBulkBlocked,
        onIdle:()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}}
      });
    })().catch(error=>{editionTask=null;throw error;});
  }
  async function refreshEditions(options){await ensureEditions();if(editionPage)return window.PrototypeEditionPage.reload(options);}
  async function loadTravelers(id){
    if(!id||travelerStates.get(id)?.travelersLoading)return;
    const state={...(travelerStates.get(id)||{}),travelersLoading:true,travelersError:''};travelerStates.set(id,state);
    const display=()=>{if(selected!=='edition:'+id)return;const host=$('[data-edition-travelers]');if(host)host.innerHTML=window.PrototypeEditions.travelers(state.travelers,{loading:state.travelersLoading,error:state.travelersError});};display();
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
  const ACCESS_DENIED='Vous n’avez pas accès à ce module.',accessDenied=Object.hasOwn(config.route.query||{},'access_denied');
  function pendingPage(){
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label',config.route.title);const dashboard=page.startsWith('dashboard');
    const segments=dashboard?window.PrototypeSegments.html('Tableaux de bord',[['dashboard-lead','Leads'],['dashboard-sales','Sales'],['dashboard-marketing','Marketing']].filter(([key])=>config.allowedPages.includes(key)),page==='dashboard'?'dashboard-lead':page,{attribute:'data-next-dashboard',controlled:true}):'';
    host.innerHTML='<header class="dashboard-toolbar">'+segments+'</header><div class="dashboard-scroll"><section class="card">'+empty({title:config.route.title,detail:'Ce module sera raccordé à ses données et actions dans cette nouvelle interface.',glyph:dashboard?'chart-column':'layer-group'})+'</section></div>';
    window.PrototypeSegments.mount(host);$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au contenu';$('#global-search').disabled=true;activeNav();
  }
  // « Accueil » (#625): the classic home page (welcome, Mon profil, Mon calendrier), also where CrmAccess::deniedUrl()
  // sends a refused page with `access_denied`, shown here as the classic header did.
  function homePage(){
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Accueil');$('#global-search').disabled=true;
    $('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au contenu';
    host.innerHTML='<div class="dashboard-scroll"><section class="card home-card" aria-labelledby="home-title">'
      +(accessDenied?'<p class="home-denied" role="alert">'+icon('triangle-exclamation')+'<span>'+ACCESS_DENIED+'</span></p>':'')
      +'<div class="empty-state"><span class="empty-symbol">'+icon('house')+'</span><h2 id="home-title">Bienvenue dans votre espace CRM</h2><p>Retrouvez vos modules dans le menu.</p>'
      +'<div class="home-actions"><a class="button primary" href="'+esc(config.baseUrl+'profile')+'">'+icon('user')+'Mon profil</a><a class="button soft" href="'+esc(config.baseUrl+'calendar')+'">'+icon('calendar-days')+'Mon calendrier</a></div></div></section></div>';
    activeNav();
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest('button,a');if(!target)return;
    if(target.dataset.nextDashboard){location.href=config.baseUrl+target.dataset.nextDashboard;return;}
    if(target.dataset.resolveField){currentEditor()?.resolve(target.dataset.resolveField,target.dataset.choice);return;}
    if(target.dataset.openKey){event.preventDefault();openKey(target.dataset.openKey);return;}
    if(target.dataset.close){closeRecord(kindOf(target.dataset.close)==='lead'?Number(target.dataset.close):target.dataset.close);return;}
    if(target.hasAttribute('data-private-trip')){event.preventDefault();void openPrivateTrip(Number(target.dataset.privateTrip),target);return;}
    if(target.hasAttribute('data-lead')){openRecord(Number(target.dataset.lead));return;}
    if(target.hasAttribute('data-contact')){const id=Number(target.dataset.contact);if(id>0)openRecord(id,'contact');else unavailable();return;}
    if(target.hasAttribute('data-lead-edition')){event.preventDefault();void openLeadEdition(records.get(Number(target.dataset.leadEdition))||rows.find(row=>row.id===Number(target.dataset.leadEdition)));return;}
    if(target.hasAttribute('data-destination')){event.preventDefault();const id=Number(target.dataset.destination);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'destination');return;}
    if(target.hasAttribute('data-edition')){event.preventDefault();const id=Number(target.dataset.edition);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'edition');return;}
    if(target.hasAttribute('data-evaluation')){event.preventDefault();openRecord(Number(target.dataset.evaluation),'evaluation');return;}
    if(target.hasAttribute('data-provider-contact')){const id=Number(target.dataset.providerContact);if(Number.isSafeInteger(id)&&id>0)openRecord(id,'contact');return;}
    if(target.hasAttribute('data-edition-lead')){openRecord(Number(target.dataset.editionLead));return;}
    if(target.hasAttribute('data-copy')){void copy(target.dataset.copy,target);return;}
    if(target.hasAttribute('data-record-copy-id')){void copy(target.dataset.recordCopyId,target);return;}
    if(target.hasAttribute('data-related')){const lead=records.get(Number(target.dataset.related));if(lead)modal('Voyageurs liés',family(lead).map(member=>'<button class="related-person" data-family-lead="'+member.id+'">'+esc(member.name)+'<small>N° '+member.id+'</small>'+icon('arrow-up-right-from-square')+'</button>').join(''));return;}
    if(target.hasAttribute('data-family-lead')){$('#modal').close();openRecord(Number(target.dataset.familyLead));return;}
    if(target.dataset.rowAction){const id=Number(target.dataset.id);if(target.dataset.rowAction==='more')more(target,id);else if(target.dataset.rowAction==='phone')copy(records.get(id)?.phone||'',target);else if(target.dataset.rowAction==='whatsapp')openWhatsApp(records.get(id));else unavailable();return;}
    if(target.hasAttribute('data-channel')){channel=target.dataset.channel;document.querySelectorAll('[data-channel]').forEach(node=>node.setAttribute('aria-pressed',String(node.dataset.channel===channel)));renderMessages();return;}
    if(target.dataset.previewPage){unavailable();return;}
    if(target.dataset.action){event.preventDefault();action(target.dataset.action,target);}
  });
  function editInput(target){
    const editor=currentEditor();if(!editor)return;
    if(target.hasAttribute('data-record-type')){editor.set('types',[...$('#record-content').querySelectorAll('[data-record-type]:checked')].map(input=>input.value));renderRecord();return;}
    if(!target.hasAttribute('data-record-edit'))return;
    target.setCustomValidity('');const value=target.type==='checkbox'?target.checked:target.value;
    try{Promise.resolve(target.name.startsWith('additional.')?editor.set('additional',{...editor.draft.additional,[target.name.slice(11)]:value}):editor.set(target.name,target.name==='activityId'?(Number(value)||null):value)).catch(error=>notify(error.message));if(target.type==='checkbox')target.closest('.switch-field')?.querySelector('[data-toggle-label]')?.replaceChildren(document.createTextNode(value?'Oui':'Non'));if(['blacklisted','statusSlug'].includes(target.name))renderRecord();}
    catch(error){notify(error.message);renderRecord();}
  }
  document.addEventListener('input',event=>{if(event.target.hasAttribute('data-history-search')){historySearches.set(selected,event.target.value);const host=$('[data-contact-history-results]');if(host)host.innerHTML=historyResults(currentRecord());}else if(event.target.id==='message-search'){messageSearch=event.target.value;renderMessages();}else if(event.target.matches('[data-record-edit]:not(select):not([type="checkbox"]):not([type="date"])'))editInput(event.target);});
  document.addEventListener('focusout',()=>{queueMicrotask(()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}});});
  document.addEventListener('close',()=>{queueMicrotask(()=>{if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}});},true);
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
        syncSaveState();if(pendingModuleRender&&!interacting()&&!moduleBusy(selected)){pendingModuleRender=false;renderRecord();}
      });return;
    }
    if(event.target.hasAttribute('data-seat-block')){const active=event.target.checked;event.target.checked=!!currentRecord()?.hold;if(active){const key=selected;void window.CrmConfirm.open({title:'Bloquer la place',message:'La place sera bloquée selon les règles de la réservation. Un email de confirmation sera envoyé au client.',confirmLabel:'Bloquer la place'}).then(accepted=>{if(accepted)setSeatBlock(true,key);});}else setSeatBlock(false);return;}
    if(event.target.matches('select[data-record-edit],[data-record-edit][type="checkbox"],[data-record-edit][type="date"],[data-record-type]'))editInput(event.target);
  });
  document.addEventListener('crm:include-unavailable',event=>{if($('#record-content').contains(event.target))currentEditor()?.set('includeUnavailable',event.detail.value);});
  document.addEventListener('crm:lookup-retry',event=>{if($('#record-content').contains(event.target))currentEditor()?.loadOptions();});
  document.addEventListener('triplan:pipeline-select',event=>{if(event.detail.group==='status')status=event.detail.value;else payment=event.detail.value;syncPipeline();window.PrototypeWorkspace.reload({reset:true});});
  document.addEventListener('prototype:open-filters',()=>action('list-filters'));
  document.addEventListener('prototype:notice',event=>notify(event.detail));
  document.addEventListener('prototype:tabs-reorder',event=>{opened=event.detail;chrome();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector('dialog[open]'))window.PrototypeRecords.closeMenu();});
  window.addEventListener('beforeunload',event=>{if(personalController?.dirty?.()||clientDuplicates?.hasPending?.()||teamEvaluation?.hasDraft?.()||teamEvaluation?.hasPending?.()||window.PrototypeUsersPage?.hasPending?.()||window.PrototypeEditionPage?.hasPending?.()||window.PrototypeDestinationPage?.hasPending?.()||window.PrototypeActivityPage?.hasPending?.()||window.PrototypeProviderPage?.hasPending?.()||window.PrototypeEvaluationPage?.hasPending?.()||window.PrototypeWishlistPage?.hasPending?.()||window.PrototypeNewsletterPage?.hasPending?.()||window.PrototypeBlacklistRequestsPage?.hasPending?.()||opened.some(key=>moduleDirty(key)||moduleBusy(key))){event.preventDefault();event.returnValue='';}});
  window.addEventListener('pagehide',rememberScroll);
  document.querySelectorAll('[data-action="create"]').forEach(button=>{button.hidden=!Object.keys(config.creationTypes||{}).length;});
  navigation();pipelineMarkup();syncPipeline();$('.page-title').textContent=config.route.title;$('.skip-link').href=location.href.split('#')[0]+'#lead-list';
  syncSaveState();
  const initialWorkspace=tasksPage?(Number(config.route.query?.task_id)>0?'task':null):taskTypesPage?(/^[a-z0-9_]+$/.test(config.route.query?.type_id||'')?'task-type':null):usersPage?(config.route.query?.role_id?'role':config.route.query?.user_id?'user':null):editionPage&&(config.route.query?.edition_id||config.route.query?.id)?'edition':destinationPage&&(config.route.query?.destination_id||config.route.query?.id)?'destination':activityPage&&(config.route.query?.activity_id||config.route.query?.id)?'activity':evaluationPage&&(config.route.query?.evaluation_id||config.route.query?.id)?'evaluation':page==='prestataires'&&config.route.query?.tab!=='tarifs-transport'&&(config.route.query?.provider_id||config.route.query?.id)?'provider':null;
  if(initialWorkspace)clearRecordLoading=window.PrototypeSkeleton.show($('#record-content'),workspaceShape(initialWorkspace));
  // Triplan pages on the shared host (host.js): the first page whose match() holds mounts; otherwise the pending page.
  crmHost.page('leads',{match:()=>(page==='leads'||page==='lead')&&!newsletterPage,mount:()=>{
    window.PrototypeLayout.prepare('leads',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});
    window.PrototypeWorkspace.setProvider({load:request=>data.list({...request,pipeline,status:statusValue(status),payment,trash}),onRows:next=>renderCards(next),onError:error=>notify(error.message)}).catch(error=>notify(error.message));
    window.PrototypeWorkspace.update([],selected,id=>openRecord(id),opened);
    // Actions on the selected leads (#630): the classic bar's tools, through their existing endpoints.
    window.TriplanNextBulkActions?.mount({bar:$('#selection-bar'),config,pipeline:()=>pipeline,trash:()=>trash,table:()=>window.PrototypeWorkspace.table(),statuses:bulkStatuses,payments:()=>Object.entries(data.payments).filter(([slug])=>slug!=='pending_validation').map(([slug,label])=>({slug,label})),rows:()=>(window.PrototypeWorkspace.table()?.rows().data().toArray()||[]).map(row=>row.raw?row:data.mapLead(row,pipeline)),request:(action,values,claims,settings)=>window.TriplanNextActions.request(action,values,claims,settings),claims:()=>window.TriplanNextEditor.claims(),confirm:spec=>window.CrmConfirm.open(spec),blocked:bulkBlocked,settled:bulkSettled});
    window.PrototypeShell.setSearchProvider?.(async query=>(await data.list({pipeline,search:query,length:8})).rows,id=>openRecord(id));
    $('#global-search').placeholder='Rechercher un lead…';$('#global-search').setAttribute('aria-label','Rechercher dans les leads');
    data.counts({pipeline}).then(value=>{pipelineCounts=value;syncPipeline();}).catch(()=>{});
    const initialContact=config.route.query?.contact_id,initialId=Number(initialContact||config.route.query?.lead_id||config.route.query?.id);if(Number.isSafeInteger(initialId)&&initialId>0)openRecord(initialId,initialContact?'contact':'lead');chrome();
  }}).page('editions',{match:()=>editionPage,mount:()=>{
    window.PrototypeLayout.prepare('editions',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href='#editions-page';$('.skip-link').textContent='Aller aux éditions';
    $('#global-search').placeholder='Rechercher une édition…';$('#global-search').setAttribute('aria-label','Rechercher dans les éditions');
    const ready=async()=>{try{await ensureEditions();await window.PrototypeEditionPage.activate();const initial=config.route.query?.edition_id||config.route.query?.id;if(initial&&!opened.length)await openRecord(Number(initial),'edition');chrome();}catch(error){clearRecordLoading();$('#editions-page').innerHTML=empty({title:'Éditions indisponibles',detail:error.message,action:'retry-editions-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-editions-page"]'))void ready();});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureEditions();return window.PrototypeEditionPage.search?.(query)||[];},id=>openRecord(id,'edition'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return refreshEditions({quiet:true});});
  }}).page('destinations',{match:()=>destinationPage,mount:()=>{
    window.PrototypeLayout.prepare('destinations',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href='#destinations-page';$('.skip-link').textContent='Aller aux destinations';
    $('#global-search').placeholder='Rechercher une destination…';$('#global-search').setAttribute('aria-label','Rechercher dans les destinations');
    const ready=async()=>{try{await ensureDestinationPage();await window.PrototypeDestinationPage.activate();const initial=config.route.query?.destination_id||config.route.query?.id;if(initial&&!opened.length)await openRecord(Number(initial),'destination');chrome();}catch(error){clearRecordLoading();$('#destinations-page').innerHTML=empty({title:'Destinations indisponibles',detail:error.message,action:'retry-destinations-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-destinations-page"]'))void ready();});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureDestinationPage();return window.PrototypeDestinationPage.search(query);},id=>openRecord(id,'destination'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeDestinationPage?.reload({quiet:true});});
  }}).page('activities',{match:()=>activityPage,mount:()=>{
    window.PrototypeLayout.prepare('activities',{hasTabs:!!(config.route.query?.activity_id||config.route.query?.id)});$('.skip-link').href='#activities-page';$('.skip-link').textContent='Aller aux activités';
    $('#global-search').placeholder='Rechercher une activité…';$('#global-search').setAttribute('aria-label','Rechercher dans les activités');
    const ready=async()=>{try{await ensureActivityPage();await window.PrototypeActivityPage.activate();const initial=config.route.query?.activity_id||config.route.query?.id;if(initial&&!opened.length)await openRecord(Number(initial),'activity');chrome();}catch(error){clearRecordLoading();$('#activities-page').innerHTML=empty({title:'Activités indisponibles',detail:error.message,action:'retry-activities-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-activities-page"]'))void ready();});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureActivityPage();return window.PrototypeActivityPage.search(query);},id=>openRecord(id,'activity'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeActivityPage?.reload({quiet:true});});
  }}).page('evaluations',{match:()=>evaluationPage,mount:()=>{
    window.PrototypeLayout.prepare('evaluations',{hasTabs:!!(config.route.query?.lead_id||config.route.query?.contact_id||config.route.query?.edition_id||config.route.query?.destination_id||config.route.query?.evaluation_id||config.route.query?.id)});$('.skip-link').href=location.href.split('#')[0]+'#evaluations-page';$('.skip-link').textContent='Aller aux évaluations';
    $('#global-search').placeholder='Rechercher une évaluation…';$('#global-search').setAttribute('aria-label','Rechercher dans les évaluations');
    const ready=async()=>{try{await ensureEvaluations();await window.PrototypeEvaluationPage.activate();const initial=config.route.query?.evaluation_id||config.route.query?.id;if(initial&&!opened.length)await openRecord(Number(initial),'evaluation');chrome();}catch(error){clearRecordLoading();$('#evaluations-page').innerHTML=empty({title:'Évaluations indisponibles',detail:error.message,action:'retry-evaluations-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-evaluations-page"]'))void ready();});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureEvaluations();return window.PrototypeEvaluationPage.search(query);},id=>openRecord(id,'evaluation'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeEvaluationPage?.reload({quiet:true});});
  }}).page('contacts',{match:()=>contactsPage,mount:()=>{
    window.PrototypeLayout.prepare('contacts',{hasTabs:!!(config.route.query?.contact_id||config.route.query?.lead_id||config.route.query?.id)});$('.skip-link').href=location.href.split('#')[0]+'#contacts-page';$('.skip-link').textContent='Aller aux contacts';
    $('#global-search').placeholder='Rechercher un contact…';$('#global-search').setAttribute('aria-label','Rechercher dans les contacts');
    const ready=async()=>{try{await ensureContacts();await window.PrototypeContactsPage.activate();const lead=Number(config.route.query?.lead_id),initial=Number(config.route.query?.contact_id||config.route.query?.id);if(!opened.length){if(Number.isSafeInteger(initial)&&initial>0)await openRecord(initial,'contact');else if(Number.isSafeInteger(lead)&&lead>0)await openRecord(lead);}chrome();}catch(error){clearRecordLoading();$('#contacts-page').innerHTML=empty({title:'Contacts indisponibles',detail:error.message,action:'retry-contacts-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-contacts-page"]'))void ready();});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureContacts();return window.PrototypeContactsPage.search(query);},id=>openRecord(id,'contact'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeContactsPage?.reload({quiet:true});});
  }}).page('wishlists',{match:()=>page==='wishlists',mount:()=>{
    window.PrototypeLayout.prepare('wishlists',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#wishlists-page';$('.skip-link').textContent='Aller aux favoris clients';
    $('#global-search').placeholder='Rechercher un favori…';$('#global-search').setAttribute('aria-label','Rechercher dans les favoris clients');
    const ready=async()=>{try{await ensureWishlists();await window.PrototypeWishlistPage.activate();chrome();}catch(error){$('#wishlists-page').innerHTML=empty({title:'Favoris clients indisponibles',detail:error.message,action:'retry-wishlists-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-wishlists-page"]')){wishlistsTask=null;void ready();}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureWishlists();return window.PrototypeWishlistPage.search(query);},id=>openRecord(id,'contact'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeWishlistPage?.reload({quiet:true});});
  }}).page('newsletter',{match:()=>newsletterPage,mount:()=>{
    window.PrototypeLayout.prepare('newsletter',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#newsletter-page';$('.skip-link').textContent='Aller à la newsletter';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureNewsletter();await window.PrototypeNewsletterPage.activate();chrome();}catch(error){$('#newsletter-page').innerHTML=empty({title:'Newsletter indisponible',detail:error.message,action:'retry-newsletter-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-newsletter-page"]')){newsletterTask=null;void ready();}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeNewsletterPage?.reload({quiet:true});});
  }}).page('blacklist-requests',{match:()=>blacklistPage,mount:()=>{
    window.PrototypeLayout.prepare('blacklist-requests',{hasTabs:false});$('.skip-link').href=location.href.split('#')[0]+'#blacklist-requests-page';$('.skip-link').textContent='Aller aux demandes de blacklist';
    $('#global-search').disabled=true;
    const ready=async()=>{try{await ensureBlacklistRequests();await window.PrototypeBlacklistRequestsPage.activate();chrome();}catch(error){$('#blacklist-requests-page').innerHTML=empty({title:'Demandes de blacklist indisponibles',detail:error.message,action:'retry-blacklist-requests-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-blacklist-requests-page"]')){blacklistTask=null;void ready();}});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeBlacklistRequestsPage?.reload({quiet:true});});
  }}).page('tasks',{match:()=>tasksPage,mount:()=>{
    // « Tâches » (#655): tasks open in this page's tabs; a bell notification links here with task_id.
    window.PrototypeLayout.prepare('tasks',{hasTabs:Number(config.route.query?.task_id)>0});$('.skip-link').href=location.href.split('#')[0]+'#tasks-page';$('.skip-link').textContent='Aller aux tâches';
    $('#global-search').placeholder='Rechercher une tâche…';$('#global-search').setAttribute('aria-label','Rechercher dans les tâches');
    const ready=async()=>{try{await ensureTasks();await window.PrototypeTaskPage.activate();const initial=Number(config.route.query?.task_id);if(initial>0&&!opened.includes('task:'+initial))await openRecord(initial,'task');chrome();}catch(error){clearRecordLoading();$('#tasks-page').innerHTML=empty({title:'Tâches indisponibles',detail:error.message,action:'retry-tasks-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-tasks-page"]')){tasksTask=null;void ready();}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureTasks();return window.PrototypeTaskPage.search(query);},id=>openRecord(id,'task'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();for(const entry of recordModules.values())void entry.controllers.task?.heartbeat?.().catch(()=>{});return window.PrototypeTaskPage?.reload({quiet:true});});
  }}).page('task-types',{match:()=>taskTypesPage,mount:()=>{
    // « Types de tâches » (#656): administrators read each type in this page's tabs; type_id opens one.
    const initial=/^[a-z0-9_]+$/.test(config.route.query?.type_id||'')?config.route.query.type_id:'';
    window.PrototypeLayout.prepare('task-types',{hasTabs:!!initial});$('.skip-link').href=location.href.split('#')[0]+'#task-types-page';$('.skip-link').textContent='Aller aux types de tâches';
    $('#global-search').placeholder='Rechercher un type de tâche…';$('#global-search').setAttribute('aria-label','Rechercher dans les types de tâches');
    const ready=async()=>{try{await ensureTaskTypes();await window.PrototypeTaskTypesPage.activate();if(initial&&!opened.includes('task-type:'+initial))await openRecord(initial,'task-type');chrome();}catch(error){clearRecordLoading();$('#task-types-page').innerHTML=empty({title:'Types de tâches indisponibles',detail:error.message,action:'retry-task-types-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-task-types-page"]')){taskTypesTask=null;void ready();}});void ready();
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureTaskTypes();return window.PrototypeTaskTypesPage.search(query);},id=>openRecord(id,'task-type'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-editionCollectionHeartbeat<30000)return;editionCollectionHeartbeat=Date.now();return window.PrototypeTaskTypesPage?.reload({quiet:true});});
  }}).page('users',{match:()=>usersPage,mount:()=>{
    window.PrototypeLayout.prepare('users',{hasTabs:!!(config.route.query?.user_id||config.route.query?.role_id)});$('.skip-link').href='#users-page';$('.skip-link').textContent='Aller aux utilisateurs';
    const ready=async()=>{try{await ensureUsers();await window.PrototypeUsersPage.activate(page==='roles'||config.route.query?.tab==='roles'?'role':'user');const kind=config.route.query?.role_id?'role':'user',id=config.route.query?.role_id||config.route.query?.user_id;if(id)await openRecord(id,kind);chrome();}catch(error){clearRecordLoading();$('#users-page').innerHTML=empty({title:'Utilisateurs indisponibles',detail:error.message,action:'retry-users-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-users-page"]'))void ready();});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of recordModules.values())void entry.controllers.user?.heartbeat?.().catch(()=>{});return window.PrototypeUsersPage?.heartbeat?.();});
  }}).page('personal',{match:()=>['profile','calendar'].includes(page)||personalEdition,mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label',page==='profile'?'Mon profil':'Mon calendrier');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=page==='profile'?'Aller à mon profil':'Aller à mon calendrier';
    const ready=async()=>{try{assetStyle('personal-pages.css');assetStyle('user-phone.css');if(page==='calendar'||personalEdition)assetStyle('edition-calendar.css');for(const name of page==='profile'?['user-phone.js','profile-avatar.js','personal-pages.js']:['user-phone.js','personal-pages.js'])await editionScript(name);personalController?.destroy();personalController=window.TriplanNextPersonalPage.mount(host,{page:personalEdition?'calendar':page,initialEditionId:personalEdition?Number(config.route.query.edition_id):undefined,notice:notify});await personalController.ready;}catch(error){host.innerHTML=empty({title:'Espace personnel indisponible',detail:error.message,action:'retry-personal-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-personal-page"]'))void ready();});void ready();window.TriplanNextEditor.watchHeartbeat?.(()=>personalController?.heartbeat?.());
  }}).page('terrain',{match:()=>page==='terrain',mount:()=>{
    // Field app (#830): the accompagnateur's trips through the field API, phone first, full width.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Terrain');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à mes voyages';
    const ready=async()=>{try{assetStyle('personal-pages.css');assetStyle('field-app.css');for(const name of ['field-sync.js','field-app.js'])await editionScript(name);fieldController?.destroy();fieldController=window.TriplanNextFieldApp.mount(host,{notice:notify});await fieldController.ready;}catch(error){host.innerHTML=empty({title:'Terrain indisponible',detail:error.message,action:'retry-field-app',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-field-app"]'))void ready();});void ready();window.TriplanNextEditor.watchHeartbeat?.(()=>fieldController?.heartbeat?.());
  }}).page('team-evaluation',{match:()=>page==='team-evaluation',mount:()=>{
    // Team evaluation form (#647): the signed-in member's own evaluation, full width; the server decides who may answer.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Évaluation équipe');$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à l’évaluation';
    const ready=async()=>{try{assetStyle('team-evaluation.css');await editionScript('team-evaluation.js');teamEvaluation?.destroy();teamEvaluation=window.TriplanNextTeamEvaluation.mount(host,{id:config.route.query?.evaluation_id||'',preview:config.route.query?.preview==='1'});await teamEvaluation.ready;}catch(error){host.innerHTML=empty({title:'Évaluation indisponible',detail:error.message,action:'retry-team-evaluation-page',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-team-evaluation-page"]'))void ready();});void ready();
  }}).page('dashboards',{match:()=>['dashboard','dashboard-lead','dashboard-sales','dashboard-marketing'].includes(page),mount:()=>{
    $('#split-layout').hidden=true;$('#dashboards-page').hidden=false;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller au tableau de bord';$('#global-search').disabled=true;
    const ready=async()=>{try{await ensureDashboards();await window.PrototypeDashboards.activate(({dashboard:'overview','dashboard-lead':'lead','dashboard-sales':'sales','dashboard-marketing':'marketing'})[page]);}catch(error){$('#dashboards-page').innerHTML=empty({title:'Tableau de bord indisponible',detail:error.message,action:'retry-dashboards',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-dashboards"]'))void ready();});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>window.PrototypeDashboards?.heartbeat());
  }}).page('menu-builder',{match:()=>page==='menu-builder',mount:()=>{
    // Live menu editor (#660): full width, like the booking-form editor, to show the real navigation.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Menus');$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller à l’éditeur de menus';$('#global-search').disabled=true;
    const ready=async()=>{try{assetStyle('menu-editor.css');for(const name of ['menu-data.js','menu-editor.js'])await editionScript(name);menuEditor?.destroy();menuEditor=window.TriplanNextMenuEditor.mount(host,{notice:notify});await menuEditor.ready;}catch(error){host.innerHTML=empty({title:'Menus indisponibles',detail:error.message,action:'retry-menu-editor',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-menu-editor"]'))void ready();});void ready();
  }}).page('prestataires',{match:()=>page==='prestataires',mount:()=>{
    // Prestataires (#645): the directory and its records in the split layout; « Tarifs transport » (#871) stays a full-width working table.
    const grid=$('#dashboards-page');let view=config.route.query?.tab==='tarifs-transport'?'tarifs-transport':'prestataires',deepLink=Number(config.route.query?.provider_id||config.route.query?.id),switching=Promise.resolve();
    const setTab=()=>{const url=new URL(location.href);if(view==='tarifs-transport')url.searchParams.set('tab',view);else url.searchParams.delete('tab');history.replaceState(history.state,'',url);};
    const listView=async()=>{
      view='prestataires';prestatairesView.current=view;setTab();grid.hidden=true;$('#split-layout').hidden=false;$('#global-search').disabled=false;
      $('#global-search').placeholder='Rechercher un prestataire…';$('#global-search').setAttribute('aria-label','Rechercher dans les prestataires');$('.skip-link').href=location.href.split('#')[0]+'#providers-page';$('.skip-link').textContent='Aller aux prestataires';
      window.PrototypeLayout.prepare('prestataires',{hasTabs:opened.length>0||Number.isSafeInteger(deepLink)&&deepLink>0});
      try{await ensureProviderPage();if(view!=='prestataires')return;await window.PrototypeProviderPage.activate();if(Number.isSafeInteger(deepLink)&&deepLink>0&&!opened.length){const id=deepLink;deepLink=0;await openRecord(id,'provider');}chrome();}
      catch(error){clearRecordLoading();$('#providers-page').innerHTML=empty({title:'Prestataires indisponibles',detail:error.message,action:'retry-providers-page',label:'Réessayer'});}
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
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-prestataires"]'))void prestatairesView('tarifs-transport');if(event.target.closest('[data-action="retry-providers-page"]')){providerPageTask=null;void prestatairesView('prestataires');}});
    void prestatairesView(view);
    window.PrototypeShell.setSearchProvider?.(async query=>{await ensureProviderPage();return window.PrototypeProviderPage.search(query);},id=>openRecord(id,'provider'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||interacting()||Date.now()-prestatairesHeartbeat<30000)return;prestatairesHeartbeat=Date.now();return prestatairesView.current==='tarifs-transport'?prestatairesPage?.heartbeat():window.PrototypeProviderPage?.reload({quiet:true});});
  }}).page('client-duplicates',{match:()=>page==='client-duplicates',mount:()=>{
    // « Doublons clients » (#638): the DRY review, full width; a comparison holds its own 3-minute pair reservation, not a record lease.
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Doublons clients');$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent='Aller aux doublons clients';$('#global-search').disabled=true;
    const ready=async()=>{try{assetStyle('contact-extras.css');assetStyle('client-duplicates.css');await editionScript('client-duplicates-page.js');clientDuplicates?.destroy();clientDuplicates=window.TriplanNextClientDuplicates.mount(host,{notice:notify});}catch(error){host.innerHTML=empty({title:'Doublons clients indisponibles',detail:error.message,action:'retry-client-duplicates',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-client-duplicates"]'))void ready();});void ready();
  }}).page('destination-form',{match:()=>page==='destination-form',mount:()=>{
    $('#split-layout').hidden=true;const host=$('#dashboards-page');host.hidden=false;host.setAttribute('aria-label','Formulaires de réservation');$('.skip-link').href='#dashboards-page';$('.skip-link').textContent='Aller aux formulaires';$('#global-search').disabled=true;
    const ready=async()=>{try{await ensureBookingForms();window.CrmBookingFormsPage.mount(host);}catch(error){host.innerHTML=empty({title:'Formulaires indisponibles',detail:error.message,action:'retry-booking-forms',label:'Réessayer'});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-booking-forms"]'))void ready();});void ready();
  }}).page('home',{match:()=>page==='home',mount:homePage});
  crmHost.start(pendingPage);
  // A refused page also lands on the dashboard (CrmAccess::deniedUrl()); home shows the notice in its card.
  if(accessDenied&&page!=='home')notify(ACCESS_DENIED);
  async function contextRecord(ref,options={}){
    if(ref.kind==='task'){await ensureTasks();return window.TriplanNextTasks.get(ref.id,options);}
    if(accessKind(ref.kind)){await ensureUsers();return window.TriplanNextUsers.get(ref.kind,ref.id,options);}
    if(ref.kind==='edition'){await ensureEditions();return window.TriplanNextEditions.edition(ref.id,options);}
    if(ref.kind==='destination'){await ensureDestinations();return window.TriplanNextDestinations.destination(ref.id,options);}
    if(ref.kind==='activity'){await ensureActivities();return window.TriplanNextActivities.activity(ref.id,options);}
    if(ref.kind==='evaluation'){await ensureEvaluations();return window.TriplanNextEvaluations.get(ref.id,options);}
    if(ref.kind==='provider'){await ensureProviders();return window.TriplanNextProviders.provider(ref.id,options);}
    return ref.kind==='contact'?data.contact(ref.id,options):data.lead(ref.id,options);
  }
  async function contextItems(ref,options={}){
    const record=await contextRecord(ref,options),items=[{action:'open',label:'Ouvrir la fiche',icon:'folder-open'},{action:'copy',label:'Copier l’identifiant',icon:'copy'}];
    if(accessKind(ref.kind))items.push(...window.PrototypeUsers.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})));
    else if(['lead','contact','evaluation'].includes(ref.kind)){
      const controller=window.TriplanNextActions.mount(document.createElement('div'),record,{kind:ref.kind});items.push(...controller.items().filter(item=>item.action!=='none'));controller.destroy();
      if(ref.kind==='evaluation')items.push(...window.PrototypeEvaluations.actions(record));
    }else if(ref.kind==='edition'){
      if(record.destinationId)items.push({action:'destination',label:'Ouvrir la destination',icon:'map-location-dot'});
      // As the classic edition panel (#642): duplicate a saved edition; cancel one that is neither a draft nor already cancelled.
      if(config.canCreateEditions===true&&!record.trashed)items.push({action:'duplicate',label:'Dupliquer',icon:'clone'});
      if(config.canDeleteEditions&&record.canManage!==false&&!record.trashed&&record.statusCategory!=='draft'&&record.lifecycle_status!=='canceled')items.push({action:'cancel',label:'Annuler l’édition',icon:'calendar-xmark',tone:'danger'});
      if(config.canDeleteEditions&&record.canManage!==false){const action=record.trashed?'restore':'trash';items.push({action,label:record.trashed?'Restaurer':'Mettre à la corbeille',icon:record.trashed?'trash-arrow-up':'trash-can',tone:record.trashed?'default':'danger'});}
    }else if(ref.kind==='destination'){
      if(record.previewUrl){ref.previewUrl=record.previewUrl;items.push({action:'preview',label:'Aperçu du site',icon:'arrow-up-right-from-square'});}
      if(record.canTrash&&!record.trashed&&record.status!=='trash')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }else if(ref.kind==='activity'){
      // As the classic catalogue: public page, duplicate and trash (#643).
      if(record.publicUrl&&record.status!=='trash'){ref.previewUrl=record.publicUrl;items.push({action:'preview',label:'Page publique',icon:'arrow-up-right-from-square'});}
      if(record.canDuplicate)items.push({action:'duplicate',label:'Dupliquer',icon:'clone'});
      if(record.canTrash&&record.status!=='trash')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }else if(ref.kind==='provider'){
      if(record.canTrash&&record.status==='publish')items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can',tone:'danger'});
    }
    return items.filter(item=>['open','copy','destination','preview'].includes(item.action)||config.recordActions?.[ref.kind+'.'+item.action]!==false);
  }
  async function runContext(ref,action){
    try{
      if(action==='retry'){window.TriplanRowContextMenu.open(ref);return;}
      if(action==='copy'){await copy(ref.id,ref.row.querySelector('[data-record-copy-id],.copy-id,.table-copy')||null);return;}
      if(action==='preview'){const url=new URL(ref.previewUrl||'',location.href);if(!ref.previewUrl||!['http:','https:'].includes(url.protocol))throw Error('Aperçu indisponible.');window.open(url.href,'_blank','noopener,noreferrer');return;}
      if(action==='open'){await openRecord(ref.id,ref.kind);return;}
      await openRecord(ref.id,ref.kind);
      const key=crmHost.keyOf(ref.id,ref.kind);
      if(selected!==key||!records.get(key)?.detailsLoaded)return;
      if(accessKind(ref.kind)){await recordModules.get(key)?.controllers.user?.run(action);return;}
      const editor=editors.get(key);if(editor)await editor.load();
      if(selected!==key||!records.get(key)?.detailsLoaded)return;
      if(ref.kind==='evaluation'){await recordModules.get(key)?.controllers.evaluation?.runAction(action);return;}
      if(['lead','contact','evaluation'].includes(ref.kind)){await recordModules.get(key)?.controllers.actions?.run(action);return;}
      const fresh=await contextRecord(ref),available=await contextItems(ref);
      if(selected!==key||!opened.includes(key))return;
      if(!available.some(item=>item.action===action))throw Error('Cette action n’est plus disponible.');
      if(action==='destination'){await openRecord(fresh.destinationId,'destination');return;}
      if(ref.kind==='edition'&&['duplicate','cancel'].includes(action)){await editionRecordAction(ref.id,action,key);return;}
      if(action==='duplicate'){const result=await window.CrmCreate.open('activity',{defaults:{duplicate_source:ref.id,source_title:fresh.name},returnFocus:document.activeElement});if(result){await openRecord(Number(result.id),'activity');void window.PrototypeActivityPage?.reload({quiet:true});}return;}
      if(moduleDirty(key))throw Error('Terminez les modifications de cette fiche avant de la retirer.');
      if(!await confirmAction(action==='restore'?'Restaurer cette fiche ?':'Mettre cette fiche à la corbeille ?','Cette action est réversible.'))return;
      if(ref.kind==='edition'){await editionTrash(ref.id,action==='restore');await refreshEditions({quiet:true});}
      else if(ref.kind==='destination'){await guardedAction(key,claims=>window.TriplanNextActions.request('crm_trash_catalogue',{kind:'destination',id:ref.id},claims),{refresh:false});await window.PrototypeDestinationPage?.reload({quiet:true});}
      else if(ref.kind==='activity'){await guardedAction(key,claims=>window.TriplanNextActions.request('crm_trash_catalogue',{kind:'activity',id:ref.id},claims),{refresh:false});await window.PrototypeActivityPage?.reload({quiet:true});}
      else if(ref.kind==='provider'){await guardedAction(key,claims=>window.TriplanNextActions.request('delete_prestataire',{id:ref.id},claims),{refresh:false});await window.PrototypeProviderPage?.reload({quiet:true});}
      closeRecord(key,true);notify(action==='restore'?'Fiche restaurée.':'Fiche mise à la corbeille.');
    }catch(error){notify(error.message);}
  }
  window.TriplanRowContextMenu?.configure({items:contextItems,run:runContext,notice:notify});
  $('#app').removeAttribute('data-layout-pending');
  window.TriplanNextApp={readOnly:false,openRecord,refresh:()=>editionPage?refreshEditions({quiet:false}):destinationPage?window.PrototypeDestinationPage?.reload({quiet:false}):activityPage?window.PrototypeActivityPage?.reload({quiet:false}):page==='prestataires'?(prestatairesView?.current==='tarifs-transport'?prestatairesPage?.heartbeat():window.PrototypeProviderPage?.reload({quiet:false})):evaluationPage?window.PrototypeEvaluationPage?.reload({quiet:false}):contactsPage?window.PrototypeContactsPage?.reload({quiet:false}):page==='wishlists'?window.PrototypeWishlistPage?.reload({quiet:false}):newsletterPage?window.PrototypeNewsletterPage?.reload({quiet:false}):blacklistPage?window.PrototypeBlacklistRequestsPage?.reload({quiet:false}):tasksPage?window.PrototypeTaskPage?.reload({quiet:false}):taskTypesPage?window.PrototypeTaskTypesPage?.reload({quiet:false}):page.startsWith('dashboard')?window.PrototypeDashboards?.heartbeat():window.PrototypeWorkspace.reload({reset:false})};
})();
