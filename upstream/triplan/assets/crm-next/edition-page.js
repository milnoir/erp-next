/* Editions collection adapter for the shared list/workspace shell. */
(() => {
  const root=document.querySelector('#editions-page'),pane=document.querySelector('.list-pane'),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  if(!root||!pane)return;
  // The editions list and table while they load (#1187 part 5: Triplan's shapes, out of the core's ui.js).
  const skeleton=window.CrmNextSkeleton;
  if(skeleton?.shapes)Object.assign(skeleton.shapes,{
    editionList:()=>`<div class="skeleton-list">${Array.from({length:7},()=>`<div class="skeleton-list-row"><div class="skeleton-line"><span class="skeleton-bar " style="width:62%"></span><span class="skeleton-bar " style="width:24%"></span></div><div class="skeleton-line"><span class="skeleton-bar skeleton-control" style="width:24%"></span><span class="skeleton-bar " style="width:22%"></span></div><span class="skeleton-bar " style="width:48%"></span></div>`).join('')}</div>`,
    editionTable:()=>skeleton.table(['Destination','Départ','N° édition','Confirmés','Équipe','Objectif','Prix'],10)
  });
  const icon=name=>`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
  const data=()=>window.TriplanNextEditions;
  const date=value=>window.TriplanNextFormat?.date(value)||value||'—';
  const localDay=value=>data().localDay(value);
  const firstOfMonth=()=>localDay(new Date()).slice(0,7)+'-01';
  const preferenceKey='triplan-next-editions:'+String(window.TriplanNextConfig?.user?.id||'');
  let api,table,editor,bulkActions,calendar,loading,active=false,selected,opened=[],mode='calendar',month=firstOfMonth(),filters={status:[],sale:[],period:'future',kind:'all'},skipConfirmations=false,renderPending=false,calendarTask,viewSequence=0,tableZoom=100,holidays,showHolidays=true,showKinds={group_trip:true,youvip:true,business:true};
  let loadedRows=[],loadedScope='',calendarRange,request,requestSequence=0,fetching=false,mutating=false,creationBusy=false,creationCleanup,selectionObserver,removeResize,calendarReady=false,releaseLoading,calendarPopupCleanup;
  let calendarResizeObserver,calendarResizeFrame=null,calendarSize='',calendarForceResize=false,calendarPopupLayout=()=>{},calendarPopupClose=()=>{};
  const scripts=new Map();
  // Trip types (#512): table pipeline « Tous / Voyages en groupe / YouVIP / Business » and calendar switches.
  const kinds=['all','group_trip','youvip','business'],tripKinds=()=>data().tripKinds;
  function load(src){if(scripts.has(src))return scripts.get(src);const promise=new Promise((resolve,reject)=>{const node=document.createElement('script');node.src=window.TriplanNextAssets?.url(src)||src;node.onload=resolve;node.onerror=()=>{scripts.delete(src);node.remove();reject(Error('Module indisponible. Réessayez.'));};document.head.append(node);});scripts.set(src,promise);return promise;}
  try{const prefs=JSON.parse(sessionStorage.getItem(preferenceKey)||'{}');mode=prefs.mode==='table'?'table':'calendar';month=/^\d{4}-\d{2}-01$/.test(prefs.month)?prefs.month:month;filters={status:Array.isArray(prefs.filters?.status)?prefs.filters.status:[],sale:Array.isArray(prefs.filters?.sale)?prefs.filters.sale:[],period:['future','next15','next30','month','year'].includes(prefs.filters?.period)?prefs.filters.period:'future',kind:kinds.includes(prefs.filters?.kind)?prefs.filters.kind:'all'};skipConfirmations=!!prefs.skipConfirmations;showHolidays=prefs.showHolidays!==false;for(const kind of Object.keys(showKinds))showKinds[kind]=prefs.showKinds?.[kind]!==false;tableZoom=Math.max(50,Math.min(150,Math.round((Number(prefs.zoom)||100)/5)*5));}catch{}
  function persist(){try{sessionStorage.setItem(preferenceKey,JSON.stringify({mode,month,filters,skipConfirmations,showHolidays,showKinds,zoom:tableZoom}));}catch{api?.notice('Préférences conservées en mémoire seulement.');}}
  const choose=(label,key,options,multiple=false)=>`<label class="edition-quick-filter"><span class="sr-only">${label}</span><select data-edition-filter="${key}" aria-label="${label}" ${multiple?'multiple':''} data-placeholder="${label}">${options.map(([value,label])=>`<option value="${value}" ${(multiple?filters[key].includes(value):filters[key]===value)?'selected':''}>${label}</option>`).join('')}</select></label>`;
  root.innerHTML=`<header class="list-header edition-list-header"><div class="edition-collection-tools"><div class="edition-pipelines">${choose('Statut','status',[['upcoming','À venir'],['current','En cours'],['ended','Terminées'],['draft','Brouillons'],['canceled','Annulées'],['trash','Corbeille']],true)}${choose('Type de voyage','kind',[['all','Tous les voyages'],['group_trip','Voyages en groupe'],['youvip','YouVIP'],['business','Business']])}${choose('Vente','sale',[['available','En vente'],['unavailable','Hors vente']],true)}${choose('Période','period',[['future','À venir'],['next15','15 prochains jours'],['next30','30 prochains jours'],['month','Mois choisi'],['year','Année choisie']])}</div><div id="edition-table-tools" class="table-tools"></div>${window.PrototypeSegments.html('Vue des éditions',[['calendar','Calendrier','calendar-days'],['table','Tableau','table-list']],mode,{className:'edition-view-switch',attribute:'data-edition-view',controlled:true})}<button class="icon-button" data-edition-create aria-label="Créer une édition" title="Créer une édition">${icon('plus')}</button><button class="pane-expand" data-action="view" aria-label="Afficher la liste en grand" title="Agrandir la liste">${icon('expand')}<span>Agrandir</span></button></div></header><div class="edition-selection selection-bar" hidden><span role="status"></span><div class="selection-tools"><button type="button" data-edition-selected-open>Ouvrir</button><button type="button" data-edition-selected-clear aria-label="Effacer la sélection">${icon('xmark')}</button></div></div><div class="data-block edition-data-block"><div id="edition-calendar" class="edition-calendar"></div><div id="edition-table-region" class="table-region" hidden><div id="edition-datatable"></div></div><div id="edition-mobile-list" class="edition-mobile-list" hidden></div><div class="edition-empty" hidden></div><div class="edition-load-error" role="alert" hidden></div></div><footer id="edition-table-pagination"></footer><footer class="edition-calendar-footer"><div class="edition-calendar-tools"><nav class="edition-month" aria-label="Navigation du calendrier"><button class="icon-button" data-month-step="-1" aria-label="Mois précédent">${icon('chevron-left')}</button><button class="button month-title" data-month-choose aria-label="Choisir le mois"></button><button class="icon-button" data-month-step="1" aria-label="Mois suivant">${icon('chevron-right')}</button></nav><button class="text-button" data-month-today>Aujourd’hui</button><button class="icon-button" data-editions-calendar-settings-toggle popovertarget="calendar-settings" aria-expanded="false" aria-label="Options du calendrier" title="Options du calendrier">${icon('sliders')}</button></div><span data-edition-count></span></footer>`;
  root.insertAdjacentHTML('beforeend',`<section id="calendar-settings" class="calendar-popover" popover data-editions-calendar-settings aria-label="Options du calendrier"><header><h2>Calendrier</h2><button class="icon-button" aria-label="Fermer les options">${icon('xmark')}</button></header><label class="holiday-option">Jours fériés au Maroc<input class="crm-toggle" type="checkbox" role="switch" data-editions-holidays-toggle></label><p data-editions-holidays-help>Les dates religieuses prévisionnelles restent marquées « Prévu ».</p><fieldset class="calendar-kind-options"><legend>Voyages affichés</legend>${Object.entries(data().tripKinds).map(([kind,type])=>`<label class="holiday-option calendar-kind-option" style="--trip-kind-color:${type.color}"><span>${icon(type.icon)}${type.plural}</span><input class="crm-toggle" type="checkbox" role="switch" data-editions-kind-toggle="${kind}" ${showKinds[kind]?'checked':''}></label>`).join('')}</fieldset></section><section id="holiday-details" class="calendar-popover" popover data-editions-holiday-details role="dialog" aria-label="Jour férié"><header><h2></h2><button class="icon-button" aria-label="Fermer le jour férié">${icon('xmark')}</button></header><ul data-editions-holiday-list></ul></section>`);
  // FullCalendar begins date-click gestures on pointer/mouse down, before click.
  for(const type of ['pointerdown','mousedown'])root.addEventListener(type,event=>{if(event.target.closest('[data-editions-holiday-label]'))event.stopPropagation();},true);
  const q=selector=>root.querySelector(selector);
  window.PrototypeCollectionTable.arrangeToolbar(q('.edition-collection-tools'),{expand:'.pane-expand',tools:'#edition-table-tools',quick:'.edition-pipelines',extras:['.edition-view-switch','[data-edition-create]']});
  const allRows=()=>loadedRows.map(row=>api.get(row.id)||row);
  // Private YouVIP and Business trips (#512) are never on sale, so no sale choice matches them.
  const saleKey=row=>row.privateTrip?'private':row.onSale?'available':'unavailable';
  const lifecycle=row=>row.trashed?'trash':row.statusCategory==='canceled'?'canceled':!row.published?'draft':row.lifecycle_status||row.lifecycleStatus||(['current','ended'].includes(row.statusCategory)?row.statusCategory:'upcoming');
  const matches=(row,{kind=true}={})=>{
    const status=lifecycle(row);
    if(filters.status.length?!filters.status.includes(status):row.trashed)return false;
    if(filters.sale.length&&!filters.sale.includes(saleKey(row)))return false;
    // The type pipeline belongs to the table; the calendar uses its own type switches.
    return !kind||mode!=='table'||filters.kind==='all'||row.kind===filters.kind;
  };
  function rows(){return allRows().filter(row=>matches(row));}
  const trips=()=>[...new Set(allRows().map(row=>row.tripLabel).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
  function scope(){
    const day=new Date(month+'T12:00:00'),last=new Date(day.getFullYear(),day.getMonth()+1,0,12);
    if(mode==='calendar'){
      if(calendarRange)return calendarRange;
      day.setDate(day.getDate()-((day.getDay()+6)%7));last.setDate(last.getDate()+((7-last.getDay())%7));
      return {start:localDay(day),end:localDay(last)};
    }
    if(filters.period==='future')return {};
    if(filters.period==='year')return {start:month.slice(0,4)+'-01-01',end:month.slice(0,4)+'-12-31'};
    if(filters.period==='month')return {start:month,end:localDay(last)};
    const start=localDay(new Date()),end=new Date(start+'T12:00:00');end.setDate(end.getDate()+(filters.period==='next15'?14:29));
    return {start,end:localDay(end)};
  }
  function scopeLabel(){
    const range=scope(),label=range.start?`${date(range.start)} – ${date(range.end)}`:'À venir';
    q('[data-edition-count]').textContent=`${filteredRows().length} éditions · ${label}`;
    q('[data-edition-count]').title='Total dans la période chargée, après les filtres';
    if(!calendar)q('.month-title').textContent=new Date(month+'T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
  }
  function syncTools(){
    q('[data-edition-filter="period"]').closest('label').hidden=mode==='calendar';
    q('[data-edition-filter="kind"]').closest('label').hidden=mode==='calendar';
    q('.edition-calendar-footer').hidden=mode!=='calendar';
    q('[data-editions-calendar-settings-toggle]').hidden=mode!=='calendar';
    q('#edition-table-pagination').hidden=mode!=='table';
    q('[data-edition-create]').hidden=api?.canCreate!==true;
    scopeLabel();
  }
  function invalidate(){requestSequence++;request?.abort();releaseLoading?.();releaseLoading=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    if(!active||!api)return false;
    if(quiet&&(fetching||mutating||creationBusy||editor?.isEditing()||editor?.hasPending?.()))return false;
    const range=scope(),key=JSON.stringify(range),ticket=++requestSequence;
    request?.abort();releaseLoading?.();releaseLoading=null;request=new AbortController();fetching=true;
    q('.edition-load-error').hidden=true;root.setAttribute('aria-busy','true');
    const narrow=pane.clientWidth<620||innerWidth<768,target=mode==='calendar'?q('#edition-calendar'):narrow?q('#edition-mobile-list'):table?.getDatatable()._triplanTableElement||q('#edition-table-region');
    const release=!quiet?window.PrototypeSkeleton?.show(target,mode==='calendar'?'calendar':narrow?'editionList':table?'table':'editionTable',{month}):null;releaseLoading=release;
    try{
      const next=await (api.list||data().list)({...range,signal:request.signal});
      if(ticket!==requestSequence||!active)return false;
      if(!Array.isArray(next))throw Error('La liste des éditions est incomplète.');
      loadedRows=next;loadedScope=key;api.merge?.(next);
      // A new period keeps open workspaces but drops only invisible bulk selection.
      const ids=table?.getDatatable()._triplanSelectedIds;
      if(ids){const visible=new Set(next.map(row=>String(row.id)));for(const id of ids)if(!visible.has(String(id)))ids.delete(id);}
      refresh();syncTools();return true;
    }catch(error){if(ticket===requestSequence&&error.name!=='AbortError')errorView(error);return false;}
    finally{release?.();if(releaseLoading===release)releaseLoading=null;if(ticket===requestSequence){fetching=false;root.removeAttribute('aria-busy');}}
  }
  function filteredRows(){return table?table.getDatatable().rows({search:'applied',order:'applied'}).data().toArray():rows();}
  function highlight(){
    const ids=new Set(opened.map(String));q('#edition-table-region').querySelectorAll('tbody tr').forEach(tr=>{const row=table?.getDatatable().row(tr).data();if(!row)return;tr.classList.toggle('is-selected',String(selected)==='edition:'+row.id);tr.classList.toggle('is-open',ids.has('edition:'+row.id));tr.tabIndex=0;tr.setAttribute('aria-current',String(String(selected)==='edition:'+row.id));});
    root.querySelectorAll('[data-edition-record]').forEach(node=>{node.classList.toggle('is-selected',String(selected)==='edition:'+node.dataset.editionRecord);node.classList.toggle('is-open',ids.has('edition:'+node.dataset.editionRecord));});
  }
  function pipelineCounts(){
    const records=allRows(),tones={upcoming:'new',current:'current_trip',ended:'past_trip',draft:'unpaid',canceled:'canceled',trash:'canceled',available:'confirmed',unavailable:'canceled'};
    root.querySelectorAll('select[multiple] option').forEach(option=>{option.dataset.tone=tones[option.value];option.dataset.count=records.filter(row=>option.closest('select').dataset.editionFilter==='sale'?saleKey(row)===option.value:lifecycle(row)===option.value).length;});
    // Type counts follow the status and sale filters, so each count is what choosing it shows.
    const visible=records.filter(row=>matches(row,{kind:false}));
    q('[data-edition-filter="kind"]').querySelectorAll('option').forEach(option=>{if(option.value!=='all')option.dataset.tone=option.value;option.dataset.count=option.value==='all'?visible.length:visible.filter(row=>row.kind===option.value).length;});
    window.PrototypeControls.enhance(q('.edition-pipelines'));
  }
  function refresh(){if(!active||!table)return;if(editor?.isEditing()||editor?.hasPending?.()){renderPending=true;return;}renderPending=false;pipelineCounts();const dt=table.getDatatable();table.currentData=rows();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(false);}
  function mobileList(){const dt=table.getDatatable(),page=dt.page.info(),items=filteredRows().slice(page.start,page.end);q('#edition-mobile-list').innerHTML=items.map(row=>`<article class="edition-list-row"><button data-edition-record="${row.id}" aria-label="Ouvrir l’édition ${esc(row.tripLabel)} du ${row.date}"><span class="edition-list-heading"><strong>${esc(row.tripLabel)} <i class="fa-solid fa-folder-open edition-open-marker" aria-hidden="true"></i></strong><span>${date(row.date)}</span></span><span class="edition-list-meta"><span>${statusBadge(row)}</span><span>${row.available??'—'} / ${row.places??'—'} places</span></span><span class="edition-list-team">${esc(rolesText(row))}</span></button><div class="edition-list-sale">${editor.status(row)}</div></article>`).join('')||window.PrototypeRecords.empty({title:'Aucune édition',detail:'Aucune édition ne correspond à ces filtres.',action:null,glyph:'calendar-days'});highlight();}
  const rolesText=row=>{const people=api.people?.()||[],names=[...(row.accompagnateur||[]),...(row.accompagnateurReperage||[])].map(id=>row.tableLabels?.people?.[id]||people.find(person=>Number(person.id)===Number(id))?.name).filter(Boolean);return names.join(' · ')||row.teamLabel||row.guids||((row.accompagnateur||[]).length?'Équipe affectée':'Équipe à affecter');};
  const statusBadge=row=>`<span class="status-cell ${row.privateTrip&&!row.trashed?row.kind:row.statusCategory==='available'?'confirmed':row.statusCategory==='unavailable'||row.statusCategory==='canceled'||row.trashed?'canceled':row.statusCategory==='ended'?'past_trip':row.statusCategory==='current'?'current_trip':'unpaid'}">${esc(row.statusLabel)}</span>`;
  function syncSelection(){const ids=table?.getDatatable()._triplanSelectedIds||new Set();bulkActions?.render();window.PrototypeCollectionTable.selection(q('.edition-selection'),ids.size);q('.edition-selection > span').textContent=`${ids.size} sélectionnée${ids.size>1?'s':''}`;}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();
    editor=await window.PrototypeEditionEditor.ensure();
    const text=(key,title,extra={})=>{
      const render=extra.render||((value,type)=>type==='display'?(value===null||value===undefined||value===''?'—':esc(value)):value);
      return {data:key,name:key,title,defaultContent:'',filterable:true,...extra,render:(value,type,row,meta)=>render(value,type,row,meta)??(type==='display'?'—':'')};
    };
    const scalar=(key,title,field=key)=>text(key,title,{width:field==='notes'?'230px':'125px',filterConfig:field==='notes'?{type:'text'}:{type:'number'},render:(value,type,row)=>type==='display'?editor.scalar(row,field):value});
    const resources=(key,title,field)=>text(key,title,{width:'245px',filterable:false,render:(value,type,row)=>{
      if(type==='display')return editor.resource(row,field);
      const providers=new Map((api.providers?.(field)||[]).map(provider=>[String(provider.id),provider.name]));
      return (value||[]).map(resource=>row.tableLabels?.providers?.[resource.ID]||providers.get(String(resource.ID))||resource.name||`Prestataire #${resource.ID}`).join(', ');
    }});
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-editions',mode:'local',tableId:'editions-workspace-table',hostSelector:'#edition-datatable',container:root,data:rows(),columnPrefsKey:'nextEditionsCols',pageSizePrefsKey:'nextEditionsPageSize',pageLength:20,localDataSort:true,selectable:true,columns:[
      text('trip','Destination',{data:'tripLabel',width:'200px',filterConfig:{type:'multi-select',options:()=>trips().map(value=>({value,label:value}))},render:(value,type,row)=>type==='display'?`<button class="table-contact-link" data-admin-row-click-ignore data-edition-record="${row.id}" aria-label="Ouvrir l’édition ${esc(value)} du ${row.date}">${esc(value)}<i class="fa-solid fa-folder-open edition-open-marker" aria-hidden="true"></i></button>`:value}),
      text('date','Départ',{width:'130px',filterConfig:{type:'date-range'},render:(value,type)=>type==='display'?date(value):value}),text('id','N° édition',{width:'110px',render:(value,type)=>type==='display'?`<span class="record-id">${value}<button class="copy-id" data-edition-copy="${value}" data-record-copy-id="${value}" data-admin-row-click-ignore aria-label="Copier le numéro ${value}">${icon('copy')}</button></span>`:value}),
      text('confirmed','Confirmés',{width:'105px',filterConfig:{type:'number'}}),text('accompagnateur','Équipe',{width:'225px',filterable:false,render:(value,type,row)=>type==='display'?editor.team(row):rolesText(row)}),
      text('whatsapp','WhatsApp',{data:null,width:'115px',orderable:false,filterable:false,render:(_value,type,row)=>{
        const group=row.whatsapp_group,ready=group?.ok===true||group?.state==='ready',label=group?.label||(ready?'Lien du groupe enregistré':group?.state==='missing'?'Lien du groupe à renseigner':'Non renseigné');
        return type==='display'?`<span title="${esc(label)}">${icon(ready?'circle-check':'minus')}<span class="sr-only">${esc(label)}</span></span>`:label;
      }}),
      scalar('places','Objectif'),scalar('price','Prix'),scalar('advanceOverride','Avance','advance'),scalar('singleSupplement','Supplément single'),text('available','Disponibles',{width:'110px',filterConfig:{type:'number'}}),resources('transports','Transport','transport'),resources('hebergements','Hébergement','hebergement'),resources('guides','Guide','guide'),scalar('notes','Remarques orga'),
      text('statusLabel','Statut',{width:'115px',filterConfig:{type:'multi-select',options:['En vente','Hors vente','YouVIP','Business','En cours','Terminée','Brouillon','Annulée','Corbeille'].map(value=>({value,label:value}))},render:(value,type,row)=>type==='display'?statusBadge(row):value}),text('saleStatus','Vente',{width:'140px',filterable:false,render:(value,type,row)=>type==='display'?editor.status(row):value}),text('reservations','Réservations',{width:'115px',filterConfig:{type:'number'}}),text('newCount','Non traitées',{width:'115px',filterConfig:{type:'number'}}),text('notPaid','Non payées',{width:'115px',filterConfig:{type:'number'}})
    ],onRowClick:row=>api.open(row.id),afterMount:(dt,element)=>{userPrefs[dt._triplanColumnWidthPrefsKey] ||= {trip:195,date:125,id:100,confirmed:95,accompagnateur:225,whatsapp:80,places:110,price:115,advanceOverride:110,singleSupplement:135,available:110,transports:245,hebergements:245,guides:245,notes:230,statusLabel:115,saleStatus:135,reservations:110,newCount:110,notPaid:110};applyAdminDatatableColumnWidths(element,dt._triplanColumnWidthPrefsKey);element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))api.open(dt.row(event.target).data().id);});}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);
    dt._triplanZoom=tableZoom;dt._triplanTableElement.style.setProperty('--crm-table-scale',tableZoom/100);q('#edition-table-tools').append(chrome.toolbar);q('#edition-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();window.PrototypeCollectionTable.filters(body=>api.modal('Filtres des éditions',body),dt);},true);
    const footer=()=>{
      const confirmations=chrome.menu.querySelector('.crm-edition-confirmations-setting');
      if(confirmations){chrome.footer.querySelector('.crm-edition-confirmations-setting')?.remove();chrome.footer.insertBefore(confirmations,chrome.footer.querySelector('.crm-table-pager'));confirmations.querySelector('small').classList.add('sr-only');confirmations.title='Sans confirmation, sauf la mise en vente';}
      const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){chrome.footer.querySelector('.crm-table-display-settings')?.remove();chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
      const zoom=chrome.footer.querySelector('.crm-table-zoom-setting');if(zoom){window.PrototypeControls.release(zoom);zoom.remove();}
      chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
      mountZoom(dt,chrome.footer);window.PrototypeControls.enhance(chrome.footer);
    };
    root.addEventListener('crm-table-settings',()=>queueMicrotask(footer));dt.on('draw.editionPage',()=>{footer();draw();});footer();
    window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#edition-table-region'));
    selectionObserver=new MutationObserver(syncSelection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});
    window.PrototypeControls.enhance(root);draw();
  }
  function mountZoom(dt,footer){
    let stepper=footer.querySelector('.table-zoom');
    if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button data-zoom-step="-5" aria-label="Réduire le zoom de 5 %"><i class="fa-solid fa-minus" aria-hidden="true"></i></button><button data-zoom-reset aria-label="Rétablir le zoom à 100 %"></button><button data-zoom-step="5" aria-label="Augmenter le zoom de 5 %"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>';footer.querySelector('.crm-table-display-settings')?.append(stepper);stepper.addEventListener('click',event=>{const b=event.target.closest('button');if(!b)return;dt._triplanZoom=b.hasAttribute('data-zoom-reset')?100:Math.max(50,Math.min(150,(dt._triplanZoom||100)+Number(b.dataset.zoomStep)));window.PrototypeCollectionTable.zoom(dt,dt._triplanZoom);tableZoom=dt._triplanZoom;persist();mountZoom(dt,footer);});}
    const zoom=dt._triplanZoom||100;stepper.querySelector('[data-zoom-reset]').textContent=zoom+' %';stepper.querySelector('[data-zoom-step="-5"]').disabled=zoom<=50;stepper.querySelector('[data-zoom-step="5"]').disabled=zoom>=150;
  }
  function draw(){if(!table)return;const blank=q('.edition-empty');blank.hidden=mode!=='table'||(pane.clientWidth<620||innerWidth<768)||filteredRows().length>0;if(!blank.hidden)blank.innerHTML=window.PrototypeRecords.empty({title:'Aucune édition',detail:'Aucune édition ne correspond à ces filtres.',action:null,glyph:'calendar-days'});highlight();syncSelection();if(!active)return;if(mode==='calendar')renderCalendar();else if((pane.clientWidth<620||innerWidth<768))mobileList();if(mode==='table'&&pane.clientWidth>=620&&innerWidth>=768)editor.preload(table.getDatatable().rows({page:'current'}).data().toArray().map(row=>row.id));scopeLabel();}
  function accessibleCalendarPopups(){
    if(calendarPopupCleanup)return;
    const host=q('#edition-calendar'),listeners=new AbortController(),openers=new WeakMap();let moreLink,restoreFrame=null,restoreSequence=0,positionFrame=null;
    const cancelRestore=()=>{restoreSequence++;if(restoreFrame!==null)cancelAnimationFrame(restoreFrame);restoreFrame=null;};
    const position=()=>{
      positionFrame=null;
      const popup=host.querySelector('.next-calendar-popover');if(!popup||!active||mode!=='calendar')return;
      const view=window.visualViewport,left=(view?.offsetLeft||0)+8,top=(view?.offsetTop||0)+8;
      const width=(view?.width||document.documentElement.clientWidth||innerWidth)-16,height=(view?.height||innerHeight)-16;
      popup.style.setProperty('--calendar-popup-width',Math.min(320,width)+'px');popup.style.setProperty('--calendar-popup-height',height+'px');
      const bounds=popup.getBoundingClientRect(),anchor=(moreLink?.element?.isConnected?moreLink.element:host).getBoundingClientRect();
      const below=anchor.bottom+6,above=anchor.top-bounds.height-6;
      const y=below+bounds.height<=top+height?below:above>=top?above:Math.max(top,Math.min(below,top+height-bounds.height));
      popup.style.setProperty('--calendar-popup-left',Math.max(left,Math.min(anchor.left,left+width-bounds.width))+'px');
      popup.style.setProperty('--calendar-popup-top',y+'px');
    };
    calendarPopupLayout=()=>{if(positionFrame===null&&host.querySelector('.next-calendar-popover'))positionFrame=requestAnimationFrame(position);};
    calendarPopupClose=()=>{host.querySelector('.fc-popover-close')?.click();cancelRestore();};
    const enhance=node=>{
      if(node.nodeType!==1)return;
      const buttons=node.matches('.fc-popover-close')?[node]:node.querySelectorAll('.fc-popover-close');
      for(const button of buttons){
        button.setAttribute('role','button');button.tabIndex=0;button.setAttribute('aria-label','Fermer les éditions du jour');button.title='Fermer les éditions du jour';openers.set(button,moreLink);
        const popup=button.closest('.fc-popover');if(!popup||popup.classList.contains('next-calendar-popover'))continue;
        popup.classList.add('next-calendar-popover');popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Éditions du jour');
        // The top layer escapes the rounded calendar's overflow without moving native event nodes.
        if(popup.showPopover){popup.setAttribute('popover','manual');popup.showPopover();}
        position();
      }
    };
    // Keep FullCalendar's own click/close behavior. Only augment its dynamic span.
    host.addEventListener('click',event=>{
      const trigger=event.target.closest?.('.fc-more-link');if(trigger){cancelRestore();moreLink={element:trigger,date:trigger.closest('[data-date]')?.dataset.date};}
      const button=event.target.closest?.('.fc-popover-close');if(!button)return;
      cancelRestore();const opener=openers.get(button)||moreLink,ticket=restoreSequence,initialFocus=document.activeElement;let frames=0,lastTarget;
      const restore=()=>{
        if(ticket!==restoreSequence)return;restoreFrame=null;
        if(!button.isConnected){
          // FullCalendar can commit removal and replace the day link after click.
          const target=opener?.element?.isConnected?opener.element:opener?.date?[...host.querySelectorAll('[data-date]')].find(day=>day.dataset.date===opener.date)?.querySelector('.fc-more-link'):null;
          const focused=document.activeElement;
          if(target&&[document.body,button,initialFocus,lastTarget].includes(focused)){target.focus({preventScroll:true});lastTarget=target;}
        }
        // One frame for the native commit, one to recover a replaced focus node.
        if(++frames<2&&ticket===restoreSequence)restoreFrame=requestAnimationFrame(restore);
      };
      restoreFrame=requestAnimationFrame(restore);
    },{capture:true,signal:listeners.signal});
    host.addEventListener('keydown',event=>{
      if(!active||mode!=='calendar')return;
      const button=event.key==='Escape'?host.querySelector('.fc-popover-close'):event.target.closest?.('.fc-popover-close');
      if(!button||!['Enter',' ','Escape'].includes(event.key))return;
      event.preventDefault();event.stopImmediatePropagation();button.click();
    },{capture:true,signal:listeners.signal});
    const observer=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)enhance(node);});
    observer.observe(host,{childList:true,subtree:true});enhance(host);
    window.addEventListener('resize',calendarPopupLayout,{passive:true,signal:listeners.signal});
    window.addEventListener('scroll',calendarPopupLayout,{capture:true,passive:true,signal:listeners.signal});
    window.visualViewport?.addEventListener('resize',calendarPopupLayout,{passive:true,signal:listeners.signal});
    window.visualViewport?.addEventListener('scroll',calendarPopupLayout,{passive:true,signal:listeners.signal});
    calendarPopupCleanup=()=>{cancelRestore();if(positionFrame!==null)cancelAnimationFrame(positionFrame);host.querySelector('.next-calendar-popover')?.hidePopover?.();observer.disconnect();listeners.abort();calendarPopupLayout=calendarPopupClose=()=>{};calendarPopupCleanup=null;};
  }
  function sizeCalendar(){
    if(calendarResizeFrame!==null)cancelAnimationFrame(calendarResizeFrame);calendarResizeFrame=null;
    const block=q('.edition-data-block'),width=block.clientWidth,height=block.clientHeight;
    if(!active||mode!=='calendar'||!calendarReady||!width||!height){calendarSize='';return;}
    const size=width+'x'+height;
    if(calendarForceResize||size!==calendarSize){calendarForceResize=false;calendarSize=size;calendar.updateSize();}
    calendarPopupLayout();
  }
  function scheduleCalendarSize(force=false){calendarForceResize ||= force;if(calendarResizeFrame===null)calendarResizeFrame=requestAnimationFrame(sizeCalendar);}
  async function ensureCalendar(){
    if(calendar)return;calendarTask ||= Promise.all([load('assets/fullcalendar/index.global.min.js'),(window.CrmNextHolidays?Promise.resolve():load('holidays.js')).then(()=>window.CrmNextHolidays.ready(load))]).catch(error=>{calendarTask=null;throw error;});await calendarTask;if(calendar)return;
    holidays=window.CrmNextHolidays.mount({root,enabled:showHolidays,onChange:value=>{showHolidays=value;persist();},onLayout:()=>scheduleCalendarSize(true)});
    calendar=new FullCalendar.Calendar(q('#edition-calendar'),{initialView:'dayGridMonth',initialDate:month,locale:'fr',firstDay:1,height:'100%',handleWindowResize:false,headerToolbar:false,fixedWeekCount:false,dayMaxEvents:2,eventDisplay:'block',editable:false,selectable:true,buttonText:{today:'Aujourd’hui'},moreLinkText:n=>'+'+n,moreLinkHint:n=>'Afficher '+n+' autres éditions',datesSet:info=>{month=localDay(info.view.currentStart);const end=new Date(info.end);end.setDate(end.getDate()-1);calendarRange={start:localDay(info.start),end:localDay(end)};q('.month-title').textContent=info.view.title;persist();if(calendarReady&&active&&mode==='calendar')void reload();},dayCellDidMount:info=>holidays.dayCellDidMount(info),dayCellWillUnmount:info=>holidays.dayCellWillUnmount(info),dateClick:info=>{if(api.canCreate===true&&!info.jsEvent?.target.closest('[data-editions-holiday-label]'))create(info.dateStr);},eventClick:info=>api.open(Number(info.event.id)),eventContent:info=>({html:`<strong>${eventIcon(info.event.extendedProps.kind)}${esc(info.event.title)}</strong><i class="fa-solid fa-folder-open edition-open-marker" aria-hidden="true"></i><span>${esc(info.event.extendedProps.team)}</span><small>${info.event.extendedProps.available??'—'} places</small>`}),eventDidMount:info=>{info.el.dataset.editionRecord=info.event.id;const type=tripKinds()[info.event.extendedProps.kind]?.label||'Voyage en groupe';info.el.setAttribute('aria-label',`Ouvrir ${type} ${info.event.title}, ${date(info.event.startStr.slice(0,10))}`);info.el.title=type+' · '+info.event.title+' · '+info.event.extendedProps.team;},noEventsContent:'Aucune édition'});
    accessibleCalendarPopups();calendar.render();calendarReady=true;
    if(window.ResizeObserver){calendarResizeObserver=new ResizeObserver(sizeCalendar);calendarResizeObserver.observe(q('.edition-data-block'));}
  }
  window.PrototypeSegments.mount(q('.edition-view-switch'));
  const eventIcon=kind=>`<i class="fa-solid fa-${tripKinds()[kind]?.icon||tripKinds().group_trip.icon} edition-kind-icon" aria-hidden="true"></i>`;
  function renderCalendar(){if(!calendar||!active||mode!=='calendar')return;calendar.batchRendering(()=>{calendar.removeAllEventSources();calendar.addEventSource(filteredRows().filter(row=>showKinds[row.kind]!==false).map(row=>({id:String(row.id),title:row.trip,start:row.date,end:row.end,allDay:true,...data().calendarPalette(row),classNames:['edition-event',row.privateTrip?'is-private':row.onSale?'is-on-sale':'is-off-sale',row.statusCategory==='canceled'||row.trashed?'is-canceled':''],extendedProps:{team:rolesText(row),available:row.available,kind:row.kind}})));});highlight();}
  async function closeEditor(){
    if(editor?.hasPending?.()||mutating||creationBusy)return false;
    if(editor?.hasDraft?.()&&!await api.confirm('Fermer la modification ?','Les modifications non enregistrées de cette section seront perdues.'))return false;
    return editor?.close({focus:false})??true;
  }
  async function setView(next,animate=true){
    if(next!==mode&&!await closeEditor())return;
    const ticket=++viewSequence,old=q('.edition-view-switch [aria-pressed=true]');mode=next;persist();
    if(mode!=='calendar'){calendarPopupClose();calendarSize='';}root.dataset.view=mode;root.querySelectorAll('[data-edition-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.editionView===mode)));window.PrototypeSegments.sync(q('.edition-view-switch'),mode);
    const narrow=(pane.clientWidth<620||innerWidth<768);root.classList.toggle('edition-narrow',narrow);
    q('#edition-calendar').hidden=mode!=='calendar';q('#edition-table-region').hidden=mode!=='table'||narrow;q('#edition-mobile-list').hidden=mode!=='table'||!narrow;
    syncTools();
    if(mode==='calendar'){await ensureCalendar();if(ticket!==viewSequence||!active||mode!=='calendar')return;scheduleCalendarSize(true);renderCalendar();}else{if(narrow)mobileList();else table?.getDatatable().columns.adjust();}
    if(animate&&old&&window.PrototypeMotion?.enabled()){const surface=mode==='calendar'?q('#edition-calendar'):narrow?q('#edition-mobile-list'):q('#edition-table-region');window.PrototypeMotion.animate(surface,[{transform:`translateY(${mode==='calendar'?-8:8}px) scale(.985)`,opacity:.55},{transform:'none',opacity:1}],{duration:200});}
    holidays?.sync(mode);if(active&&loadedScope!==JSON.stringify(scope()))await reload();else if(filters.kind!=='all')refresh();draw();
  }
  function resize(){if(!active||!table)return;if(mode==='calendar'){scheduleCalendarSize();return;}if(editor?.isEditing()||editor?.hasPending?.()){renderPending=true;return;}q('.edition-empty').hidden=mode!=='table'||(pane.clientWidth<620||innerWidth<768)||filteredRows().length>0;const narrow=(pane.clientWidth<620||innerWidth<768);root.classList.toggle('edition-narrow',narrow);q('#edition-table-region').hidden=mode!=='table'||narrow;q('#edition-mobile-list').hidden=mode!=='table'||!narrow;if(narrow)mobileList();else table.getDatatable().columns.adjust();}
  async function changeMonth(target,direction=1){
    if(!await closeEditor())return;
    month=target;calendarRange=null;persist();
    if(calendar){calendar.gotoDate(month);if(mode==='table')void reload();}
    else {scopeLabel();void reload();}
    if(mode==='calendar')window.PrototypeMotion?.animate(q('#edition-calendar'),[{transform:`translateX(${direction*28}px)`,opacity:.55},{transform:'none',opacity:1}],{duration:180});
  }
  function create(day=localDay(new Date())){
    if(api.canCreate!==true||creationBusy)return false;
    if(!window.CrmCreate){api.notice('La création n’est pas disponible. Rechargez la page.');return false;}
    creationBusy=true;
    void window.CrmCreate.open('edition',{defaults:{date:day},returnFocus:document.activeElement,onCreated:async result=>{
      creationBusy=false;await api.open(Number(result.id));void reload({quiet:true});
    }}).catch(error=>api.notice(error.message)).finally(()=>{creationBusy=false;api.onIdle?.();});
    return true;
  }
  async function openSelection(){
    if(mutating||fetching)return;
    for(const id of [...(table?.getDatatable()._triplanSelectedIds||[])].map(Number))await api.open(id);
  }
  // Schedule, sale, team evaluation and trash for the selection (#640), in edition-bulk-actions.js.
  function blocked(ids){
    if(mutating||fetching)return 'Chargement des éditions en cours. Réessayez dans un instant.';
    if(editor?.isEditing()||editor?.hasPending?.())return 'Terminez la modification en cours dans le tableau avant cette action groupée.';
    return api.blocked?.(ids)||'';
  }
  async function bulkSettled(ids){
    invalidate();await reload({quiet:true});
    const open=ids.filter(id=>opened.includes('edition:'+id));if(!open.length)return;
    const rows=(await Promise.allSettled(open.map(id=>api.load(id)))).filter(result=>result.status==='fulfilled').map(result=>result.value);
    if(rows.length)await api.onSaved?.(rows);
  }
  root.addEventListener('change',event=>{const toggle=event.target.closest('[data-editions-kind-toggle]');if(!toggle)return;showKinds[toggle.dataset.editionsKindToggle]=toggle.checked;persist();renderCalendar();});
  root.addEventListener('change',async event=>{const select=event.target.closest('[data-edition-filter]');if(!select)return;const key=select.dataset.editionFilter,next=select.multiple?[...select.selectedOptions].map(o=>o.value):select.value;if(!await closeEditor()){for(const option of select.options)option.selected=select.multiple?filters[key].includes(option.value):filters[key]===option.value;window.PrototypeControls.enhance(select.closest('label'));return;}filters[key]=next;persist();if(key==='period'){syncTools();void reload();}else refresh();});
  root.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.dataset.editionView){try{await setView(button.dataset.editionView);}catch(error){errorView(error);}return;}
    if(button.dataset.editionRecord){event.stopPropagation();api.open(Number(button.dataset.editionRecord));return;}
    if(button.dataset.editionCopy){event.stopPropagation();window.PrototypeCopy.write(button,button.dataset.editionCopy).catch(()=>api.notice('Copie impossible.'));return;}
    if(button.dataset.editionSale){const id=Number(button.dataset.editionSale),record=api.get(id);if(mutating||!record||record.canEdit!==true||record.trashed||record.isPast||record.privateTrip||record.statusCategory==='canceled')return;try{mutating=true;await api.setSale(id,!record.onSale);refresh();}catch(error){api.notice(error.message);}finally{mutating=false;}return;}
    if(button.hasAttribute('data-edition-create'))return create();
    if(button.dataset.monthStep){const step=Number(button.dataset.monthStep),next=new Date(month+'T12:00:00');next.setMonth(next.getMonth()+step);changeMonth(localDay(next),step);return;}
    if(button.hasAttribute('data-month-today')){changeMonth(firstOfMonth());return;}
    if(button.hasAttribute('data-month-choose')){api.modal('Choisir le mois',`<form id="edition-month-form"><label class="field">Mois<input type="month" name="month" value="${month.slice(0,7)}" required></label><div class="dialog-actions"><button class="button primary">Afficher</button></div></form>`);document.querySelector('#edition-month-form').onsubmit=event=>{event.preventDefault();changeMonth(new FormData(event.target).get('month')+'-01');document.querySelector('#modal').close();};return;}

    if(button.hasAttribute('data-edition-selected-open'))void openSelection();if(button.hasAttribute('data-edition-selected-clear'))window.clearAdminDatatableBulkSelection(table.getDatatable());
  });
  function errorView(error){q('.edition-load-error').hidden=false;q('.edition-load-error').innerHTML=`<p>${esc(error.message)}</p><button class="button" data-edition-retry>Réessayer</button>`;q('[data-edition-retry]').onclick=()=>table&&(mode!=='calendar'||calendar)?reload():activate();}
  async function activate(){
    active=true;q('.edition-load-error').hidden=true;syncTools();
    const release=!table?window.PrototypeSkeleton?.show(q('.edition-data-block'),mode==='calendar'?'calendar':pane.clientWidth<620?'editionList':'editionTable',{month}):null;
    try{loading ||= init().catch(error=>{loading=null;throw error;});await loading;if(!active)return false;await setView(mode,false);refresh();return true;}catch(error){errorView(error);return false;}finally{release?.();}
  }
  window.PrototypeEditionPage={
    mount(adapter){
      if(api)return;
      api=adapter;
      window.PrototypeEditionEditor.mount(adapter,{skipConfirmations:()=>skipConfirmations,onConfirmationsChange:value=>{skipConfirmations=value;persist();},onSaved:async rows=>{invalidate();api.merge?.(rows);await api.onSaved?.(rows);renderPending=true;},onIdle:()=>{resize();if(renderPending&&table)refresh();api.onIdle?.();}});
      removeResize=window.PrototypeLayout.onResize(resize);syncTools();
      bulkActions=window.TriplanNextEditionBulk?.mount({bar:q('.edition-selection'),table:()=>table?.getDatatable()||null,get:id=>api.get(Number(id)),confirm:spec=>api.confirm(spec),
        blocked,busy:state=>{mutating=state;if(!state)api.onIdle?.();},settled:bulkSettled,trash:id=>api.trash(id),restore:id=>api.restore(id)})||null;
    },
    activate,
    deactivate(){if(mutating||creationBusy||editor?.hasDraft?.()||editor&&!editor.close())return false;calendarPopupClose();active=false;calendarSize='';viewSequence++;invalidate();return true;},
    refresh,reload,invalidate,
    filters(open=body=>api.modal('Filtres des éditions',body)){if(table)return window.PrototypeCollectionTable.filters(open,table.getDatatable());},
    search(query){const normalized=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');const term=normalized(query);return filteredRows().filter(row=>normalized(`${row.id} ${row.tripLabel} ${row.date}`).includes(term)).slice(0,8);},
    focusSearch(){const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input').focus();}},
    selected(id,ids){selected=id;opened=ids;if(active)highlight();},
    calendarView:()=>setView('calendar'),create,table:()=>table?.getDatatable(),
    hasPending:()=>mutating||creationBusy||!!editor?.hasPending?.(),hasDraft:()=>!!editor?.hasDraft?.(),
    destroy(){invalidate();bulkActions?.destroy();bulkActions=null;if(calendarResizeFrame!==null)cancelAnimationFrame(calendarResizeFrame);calendarResizeObserver?.disconnect();selectionObserver?.disconnect();calendarPopupCleanup?.();removeResize?.();creationCleanup?.();calendar?.destroy();active=false;}
  };
})();
