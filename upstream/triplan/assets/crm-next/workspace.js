/* The approved collection UI with an explicit server-data provider. */
(() => {
  'use strict';
  const pane=document.querySelector('.list-pane');
  const collection=document.querySelector('[data-collection-page=leads]');
  const arrangeToolbar=()=>window.PrototypeCollectionTable.arrangeToolbar(collection.querySelector('.list-controls'),{expand:'.pane-expand',tools:['#list-filter-button','#table-tools'],quick:'.filters',trash:'.crm-pipe-trash'});
  arrangeToolbar();
  let table, rows=[], currentId, openIds=new Set(), onOpen, wide=false, signature='', tableLoading, focusSearchPending=false;
  let pendingClear=false;
  const remoteSortColumns=new Set(['name','date','phone','email','id','reserved','utm_source','city','for','people','organisation','activity_type','duration','requested_date','score']);
  let provider=null,requestVersion=0,remoteError=null,remoteMeta={recordsTotal:0,recordsFiltered:0,start:0,length:20};
  async function loadRemote(request,callback){
    const version=++requestVersion;
    await Promise.resolve();
    const dt=table?.getDatatable(),clear=window.PrototypeSkeleton?.show(document.querySelector(wide?'#table-region':'#lead-list'),wide?'table':'list');
    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}
    try{
      const result=await provider.load({draw:request.draw,start:request.start||0,length:request.length||cardSize,search:request.search?.value||'',filters:structuredClone(dt?._triplanColFilters||{}),sort:{...(dt?._triplanSortState||{})}});
      if(version!==requestVersion)return;
      rows=Array.isArray(result.rows)?result.rows:Array.isArray(result.data)?result.data:[];
      const total=result.recordsTotal??result.total,filtered=result.recordsFiltered??result.filtered??total;
      if(total==null||filtered==null||!Number.isFinite(Number(total))||!Number.isFinite(Number(filtered)))throw Error('Le nombre de résultats est indisponible. Réessayez.');
      remoteError=null;remoteMeta={recordsTotal:Number(total),recordsFiltered:Number(filtered),start:request.start||0,length:request.length||cardSize};
      if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload=result.requestPayload||null;}
      provider.onRows?.(rows,remoteMeta);
      callback({draw:request.draw,data:rows,recordsTotal:remoteMeta.recordsTotal,recordsFiltered:remoteMeta.recordsFiltered});
    }catch(error){
      if(version!==requestVersion)return;
      rows=[];remoteError=error;remoteMeta={recordsTotal:null,recordsFiltered:null,start:0,length:cardSize,error};provider.onRows?.([],remoteMeta);provider.onError?.(error);
      callback({draw:request.draw,data:[],recordsTotal:0,recordsFiltered:0});
    }finally{clear?.();}
  }
  const rememberedFilters=()=>Object.entries(window.currentUserPrefs||{}).some(([key,value])=>key.startsWith('prototypeLeadsCols')&&key.endsWith('ColFilters')&&Object.keys(value||{}).length);
  let cardPage=0,cardSize=Number(window.currentUserPrefs?.prototypeLeadsPageSize)||20,cardZoom=Number(window.currentUserPrefs?.datatableZoom?.prototypeLeadsCols)||100;
  try{const prefs=JSON.parse(sessionStorage.getItem('triplan-next-list')||'{}');cardSize=[20,50,100,200].includes(prefs.size)?prefs.size:cardSize;cardZoom=Number.isFinite(prefs.zoom)?Math.max(50,Math.min(150,Math.round(prefs.zoom/5)*5)):cardZoom;cardPage=Math.max(0,prefs.page||0);}catch{}
  function saveList(){try{sessionStorage.setItem('triplan-next-list',JSON.stringify({page:cardPage,size:cardSize,zoom:cardZoom}));}catch{}}
  function cardPaging(ids) {
    const dt=table?.getDatatable();
    if(dt){cardSize=dt.page.len();cardPage=dt.page.info().page;cardZoom=Math.round(Number(dt._triplanTableElement.style.getPropertyValue('--crm-table-scale')||1)*100);}
    const total=provider?(dt?.page.info().recordsDisplay??remoteMeta.recordsFiltered):ids.length;
    if(!provider)cardPage=Math.min(cardPage,Math.max(0,Math.ceil(total/cardSize)-1));
    const visible=new Set(provider?ids:ids.slice(cardPage*cardSize,(cardPage+1)*cardSize));
    document.querySelectorAll('#lead-list .lead-row').forEach(row=>row.hidden=!visible.has(Number(row.dataset.lead)));
    document.querySelector('#lead-list').style.setProperty('--list-scale',1);
    document.querySelector('#list-page-size').value=String(cardSize);
    document.querySelector('#list-page-range').textContent=remoteError?'—':total?`${cardPage*cardSize+1} à ${Math.min(total,(cardPage+1)*cardSize)} / ${total}`:'0 / 0';
    document.querySelector('[data-list-page="previous"]').disabled=!cardPage;
    document.querySelector('[data-list-page="next"]').disabled=(cardPage+1)*cardSize>=total;
    window.PrototypeControls?.enhance(document.querySelector('#list-pagination'));saveList();
  }
  function currentCardIds(){return table?table.getDatatable().rows({search:'applied',order:'applied'}).data().toArray().map(row=>row.id):rows.map(row=>row.id);}
  document.querySelector('#list-page-size').addEventListener('change',event=>{cardSize=Number(event.target.value);cardPage=0;if(provider&&table)table.getDatatable().page.len(cardSize).draw();else cardPaging(currentCardIds());});
  document.querySelectorAll('[data-list-page]').forEach(button=>button.addEventListener('click',()=>{if(provider&&table)table.getDatatable().page(button.dataset.listPage==='next'?'next':'previous').draw('page');else{cardPage+=button.dataset.listPage==='next'?1:-1;cardPaging(currentCardIds());}document.querySelector('#lead-list').scrollTop=0;}));
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=value=>value==null?'—':Number(value).toLocaleString('fr-MA',{minimumFractionDigits:2,maximumFractionDigits:2});
  const payment=row=>row.paid>=row.total?'Payé':row.paid?'Acompte':'À régler';
  function prepareColumnPrefs(key,columns,pipeline){
    const names=columns.map(column=>column.name),schemaKey=key+'Schema';
    const old=['name','trip','date','status','payment','gender','total','phone','email','id','departure','room'];
    const prior=Array.isArray(userPrefs[schemaKey])?userPrefs[schemaKey]:pipeline==='group'&&userPrefs[key+'Order']?.length!==names.length?old:names;
    const resolve=value=>typeof value==='number'||/^\d+$/.test(String(value))?prior[Number(value)]:String(value);
    const present=value=>names.includes(value);
    if(prior.join('|')!==names.join('|')){
      if(userPrefs[key]==='all')userPrefs[key]=prior.filter(present);
      else if(Array.isArray(userPrefs[key]))userPrefs[key]=userPrefs[key].map(resolve).filter(present);
      const savedOrder=userPrefs[key+'Order'];
      if(Array.isArray(savedOrder)&&savedOrder.length===prior.length){const migrated=[...new Set(savedOrder.map(resolve).filter(present))];userPrefs[key+'Order']=[...migrated,...names.filter(name=>!migrated.includes(name))].map(name=>names.indexOf(name));}
      const pins=userPrefs[key+'Pins'];
      if(pins&&typeof pins==='object')userPrefs[key+'Pins']=Object.fromEntries(['left','right'].map(edge=>[edge,(Array.isArray(pins[edge])?pins[edge]:pins[edge]!=null?[pins[edge]]:[]).map(resolve).filter(present)]));
      for(const suffix of ['Widths','ColFilters']){const saved=userPrefs[key+suffix];if(saved&&typeof saved==='object')userPrefs[key+suffix]=Object.fromEntries(Object.entries(saved).map(([name,value])=>[resolve(name),value]).filter(([name])=>present(name)));}
      // #1276, #1414, #992: the last ad clicked, the first touch / last ad dates and the score join saved visible columns once.
      for(const name of ['last_ad','first_touch_at','last_ad_at','score'])if(Array.isArray(userPrefs[key])&&present(name)&&!prior.includes(name)&&!userPrefs[key].includes(name))userPrefs[key].push(name);
      const sort=userPrefs[key+'Sort'];if(sort?.col){const col=resolve(sort.col);if(present(col)&&remoteSortColumns.has(col))userPrefs[key+'Sort']={...sort,col};else delete userPrefs[key+'Sort'];}
    }
    if(!Object.hasOwn(userPrefs,key))userPrefs[key]=pipeline==='group'?['name','trip','date','status','payment','score','gender','phone','email','id','departure','room','last_ad','first_touch_at','last_ad_at']:'all';
    userPrefs[schemaKey]=names;window.updateUserPrefs?.();
  }
  function highlight() {document.querySelectorAll('#sample-leads-table tbody tr').forEach(tr=>{const id=table?.getDatatable()?.row(tr).data()?.id;tr.classList.toggle('is-selected',id!=null&&id===currentId);tr.classList.toggle('is-open',id!=null&&openIds.has(id));if(id==null)tr.removeAttribute('aria-current');else tr.setAttribute('aria-current',String(id===currentId));tr.tabIndex=id==null?-1:0;tr.querySelector('.dt-select-checkbox')?.setAttribute('aria-label',`Sélectionner le lead ${id}`);});}
  function mountTable() {
    if(table)return;
    const text=(key,title,extra={})=>({data:key,name:key,title,filterable:true,render:(value,type)=>type==='display'?esc(value):value,...extra});
    const pick=values=>({type:'multi-select',options:values.filter(Boolean).map(value=>({value,label:value}))});
    const selectValues=selector=>[...document.querySelector(selector).options].map(option=>option.value);
    const route=window.TriplanNextConfig?.route?.pipeline||'group',pipeline=({groupTrip:'group',group_trip:'group',activities:'activity',products:'product',youVIP:'vip',youvip:'vip',teamBuilding:'business',teambuilding:'business',team_building:'business'}[route]||route);
    const date=(key,title)=>text(key,title,{width:'165px',filterConfig:{type:'date-range'},render:(value,type)=>type==='sort'||type==='type'?value:(window.TriplanNextFormat?.date(value)||value||'—')});
    const catalog=source=>({type:'multi-select',options:()=>window.TriplanNextData.filterOptions(source,{pipeline})});
    const yesNo={type:'multi-select',options:[{value:'yes',label:'Oui'},{value:'no',label:'Non'}]};
    const configuredMethods=()=>Object.values(window.TriplanNextConfig?.finance?.methods||{});
    const methodLabel=(value,type)=>{const label=({transfer_automatic:'Virement automatique',transfer_manual:'Virement manuel'}[value]||configuredMethods().find(method=>method.slug===value)?.label||value||'—');return type==='display'?esc(label):label;};
    const methodOptions=actual=>()=>{
      const configured=configuredMethods();
      return [...configured.filter(method=>!actual||method.slug!=='transfer').map(method=>({value:method.slug,label:method.label})),...(actual?[{value:'transfer_automatic',label:'Virement automatique'},{value:'transfer_manual',label:'Virement manuel'}]:[])];
    };
    const multiline=(key,title,extra={})=>text(key,title,{width:'230px',render:(value,type)=>type==='display'?`<span class="table-multiline">${esc(value||'—')}</span>`:value,...extra});
    const columns=[
      {data:'name',name:'name',title:'Nom complet',width:'220px',toggleable:false,filterable:true,visibilityGroup:'Contact',filterConfig:{type:'name-multi'},render:(value,type,row)=>type==='display'?`<span class="table-identity"><span class="table-person">${window.PrototypeRecords.presence(row.processingOwner)}<button class="table-contact-link" data-admin-row-click-ignore data-contact="${row.contactId}" ${row.contactId?'':'disabled'} aria-label="Ouvrir le contact ${esc(value)}">${esc(value)}</button>${window.PrototypeLeadDetails.gender(row.gender)} <span class="open-marker" title="Fiche ouverte"><i class="fa-solid fa-folder-open" aria-hidden="true"></i><span class="sr-only">Fiche ouverte</span></span></span>${(row.familySize||row.familyMembers?.length)>1?`<button class="table-family" data-admin-row-click-ignore data-related="${row.id}" aria-label="Voir les voyageurs liés à ${esc(value)}"><i class="fa-solid fa-users" aria-hidden="true"></i> ${row.familySize||row.familyMembers.length} liés · ${row.familyMembers?.[0]?.id===row.id?'Référent':esc(row.familyMembers?.[0]?.name||'Voyageurs liés')}</button>`:''}</span>`:value},
      text('trip',pipeline==='activity'?'Activité':'Voyage',{width:'190px',filterConfig:provider?catalog(pipeline==='activity'?'activities':'destinations'):pick(selectValues('#trip-filter')),render:(value,type,row)=>type==='display'&&row.pipeline==='group'?`<button class="table-contact-link table-edition-link" data-admin-row-click-ignore data-lead-edition="${row.id}" aria-label="Ouvrir l’édition ${esc(value)} du ${esc(window.TriplanNextFormat?.date(row.date)||row.date)}">${esc(value)}</button>`:type==='display'?esc(value||'—'):value}),
      date('date','Date de départ'),text('status','Statut',{width:'120px',filterConfig:pick(selectValues('#status-filter')),render:(value,type)=>type==='display'?window.PrototypeLeadDetails.badge(value):value}),
      text('payment','Avance payée',{width:'130px',filterConfig:pick(selectValues('#payment-filter')),render:(value,type)=>type==='display'?window.PrototypeLeadDetails.badge(value):value}),
      text('score','Score',{width:'150px',filterable:false,render:(value,type)=>type==='display'?window.PrototypeLeadDetails.score(value,{amount:true})||'—':value?.value??''}),
      text('gender','Sexe',{width:'95px',filterConfig:pick(['Femme','Homme']),render:(value,type)=>type==='display'?`<span class="gender-value gender-value--${value==='Femme'?'female':value==='Homme'?'male':'unknown'}"><i class="fa-solid fa-${value==='Femme'?'venus':value==='Homme'?'mars':'genderless'}" aria-hidden="true"></i><span>${esc(value||'—')}</span></span>`:value}),
      text('phone','Téléphone',{width:'150px'}),text('email','E-mail',{width:'220px'}),text('id','ID',{width:'105px',render:(value,type)=>type==='display'?`<span class="table-lead-id"><span>${esc(value)}</span><button type="button" class="table-copy" data-copy-lead-id="${esc(value)}" data-admin-row-click-ignore aria-label="Copier l’ID ${esc(value)}" title="Copier l’ID ${esc(value)}"><i class="fa-solid fa-copy" aria-hidden="true"></i></button><span class="sr-only" role="status" data-copy-lead-status></span></span>`:value}),
      text('departure','Départ',{width:'190px',filterConfig:provider?catalog('departures'):{type:'text-multi'}}),text('room','Chambre single',{width:'140px',filterConfig:pick(['Non demandée','Demandée','Confirmée','Indisponible','Annulée'])}),
      text('age','Âge',{width:'80px',filterConfig:pick(['1-17','18-24','25-34','35-44','45-54','55-64','65+'])}),
      date('reserved',pipeline==='product'?'Date de commande':'Date de réservation'),text('reservationTime','Heure de réservation',{width:'125px',filterConfig:{type:'time-range'},render:(value)=>window.TriplanNextFormat?.time(value)||value||'—'}),
      multiline('custom_options','Options',{filterable:false}),
      text('first_payment_method','Méthode de paiement',{width:'180px',filterConfig:{type:'multi-select',options:methodOptions(false)},render:methodLabel}),
      text('real_payment_method','Méthode de paiement réelle',{width:'190px',filterConfig:{type:'multi-select',options:methodOptions(true)},render:methodLabel}),
      text('explicit_source','Source explicite',{width:'180px'}),text('utm_source','UTM Source',{width:'150px',filterConfig:provider?catalog('utm'):{type:'text-multi'}}),
      text('last_ad','Dernière pub cliquée',{width:'220px',filterable:false,render:(value,type)=>type==='display'&&value?`<span title="${esc(value)}">${esc(value)}</span>`:value||''}),
      text('first_touch_at','Premier contact',{width:'170px',filterable:false}),text('last_ad_at','Dernière pub · date',{width:'170px',filterable:false}),
      text('first_time','Première fois',{width:'125px',filterConfig:yesNo,render:value=>({yes:'Oui',no:'Non'}[value]||'—')}),text('first_hike','Première randonnée',{width:'150px',filterConfig:yesNo,render:value=>({yes:'Oui',no:'Non'}[value]||'—')}),
      multiline('client_note','Note client',{filterConfig:{type:'has-value',checkboxLabel:'Avec une note client'}}),multiline('sales_note','Note commerciale',{filterConfig:{type:'has-value',checkboxLabel:'Avec une note commerciale'}}),
      text('cancelation_reason','Raison d’annulation',{width:'200px',filterConfig:window.TriplanNextConfig?.cancelationReasons?pick(window.TriplanNextConfig.cancelationReasons):{type:'text-multi'}}),
      text('whatsapp_group','Groupe WhatsApp',{width:'240px',filterable:false,render:(value,type)=>type==='display'?value?`<span class="table-whatsapp-state" data-state="${value.error?'error':value.ok?'complete':'pending'}" title="${esc(value.error||value.label)}"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i>${esc(value.label||'—')}</span>`:'—':value?.label||''}),
      text('city',pipeline==='vip'?'Destination':'Ville',{width:'170px'}),text('for','Pour',{width:'140px'}),text('people',pipeline==='business'?'Nombre de participants':'Nombre de personnes',{width:'145px'}),{...date('end_date','Date de retour'),filterable:false},
      text('count','Nbs de produits',{filterable:false,width:'120px'}),text('ca','CA (MAD)',{filterable:false,width:'125px',render:(value,type)=>type==='display'?money(value):value}),
      text('voyage','Voyage',{width:'210px',render:(value,type,row)=>{
        if(type!=='display')return value;
        const content=`${esc(value||'—')}${row.voyage_date?`<br><span class="muted">${esc(window.TriplanNextFormat?.date(row.voyage_date)||row.voyage_date)}</span>`:''}`;
        return row.voyage_edition_id?`<button class="table-contact-link" data-admin-row-click-ignore data-open-key="edition:${Number(row.voyage_edition_id)}" aria-label="Ouvrir l’édition ${esc(value)}">${content}</button>`:content;
      }}),
      text('organisation','Organisation',{width:'180px'}),text('activity_type','Type d’activité',{width:'180px'}),text('duration','Durée',{width:'140px'}),date('requested_date','Date prévue')
    ];
    const fields={group:['id','name','email','phone','age','gender','trip','reserved','reservationTime','date','departure','room','custom_options','status','payment','score','first_payment_method','real_payment_method','explicit_source','utm_source','last_ad','first_touch_at','last_ad_at','first_time','first_hike','client_note','sales_note','cancelation_reason','whatsapp_group'],activity:['id','name','trip','reserved','date','status','payment','score','first_payment_method','real_payment_method','gender'],product:['id','name','city','count','ca','voyage','reserved','status','first_payment_method','real_payment_method','gender'],vip:['id','name','city','for','people','reserved','date','end_date','status','first_payment_method','real_payment_method','gender'],business:['id','name','email','phone','organisation','activity_type','people','duration','requested_date','reserved','reservationTime','status','payment','real_payment_method','utm_source','last_ad','first_touch_at','last_ad_at','gender']};
    const allowed=new Set(fields[pipeline]||fields.group),normalized=new WeakMap();
    const record=row=>{if(!provider||row.raw||!window.TriplanNextData?.mapLead)return row;if(!normalized.has(row))normalized.set(row,window.TriplanNextData.mapLead(row,pipeline));return normalized.get(row);};
    const tableColumns=columns.filter(column=>allowed.has(column.name)).map(column=>{
      const render=column.render;
      const group=['name','email','phone','age','gender'].includes(column.name)?'Contact':['payment','first_payment_method','real_payment_method','ca'].includes(column.name)?'Paiement':['explicit_source','utm_source','last_ad','first_touch_at','last_ad_at','first_time','first_hike','score'].includes(column.name)?'Qualification':['client_note','sales_note','cancelation_reason'].includes(column.name)?'Suivi commercial':'Réservation';
      return {...column,visibilityGroup:group,defaultContent:'',filterConfig:column.filterConfig||{type:'text-multi'},orderable:provider?remoteSortColumns.has(column.name):column.orderable,
        render:(_value,type,row)=>{const item=record(row);return render(item[column.name],type,item);},
        exportValue:row=>{const item=record(row);return render(item[column.name],'export',item);}};
    });
    const rawPrefsKey='prototypeLeadsCols'+(pipeline==='group'?'':'-'+pipeline);
    const columnPrefsKey=window.resolveAdminDatatablePrefsKey?.(rawPrefsKey,{key:'prototype-leads',tableId:'sample-leads-table',hostSelector:'#sample-datatable'})||rawPrefsKey;
    // Match the framework's real scoped key before migrating. Older sessions
    // may still have its unscoped defaults and derived settings.
    if(columnPrefsKey!==rawPrefsKey)for(const suffix of ['','Order','Widths','Sort','ColFilters','Pins','Schema']){
      if(!Object.hasOwn(userPrefs,columnPrefsKey+suffix)&&Object.hasOwn(userPrefs,rawPrefsKey+suffix))userPrefs[columnPrefsKey+suffix]=structuredClone(userPrefs[rawPrefsKey+suffix]);
    }
    prepareColumnPrefs(columnPrefsKey,tableColumns,pipeline);
    table=window.TriplanAdminDatatableFramework.mount({key:'prototype-leads',mode:provider?'server':'local',tableId:'sample-leads-table',hostSelector:'#sample-datatable',container:collection,data:rows,
      serverSort:!!provider,serverDatatableOverrides:provider?{ajax:loadRemote,pageLength:cardSize,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null}}:{},
      columnPrefsKey,pageSizePrefsKey:'prototypeLeadsPageSize',pageLength:cardSize,localDataSort:true,selectable:true,
      columns:tableColumns,
      onRowClick:row=>onOpen?.(row.id),onDraw:()=>{queueMicrotask(()=>{highlight();syncCards();});}
    });
    const dt=table.getDatatable();
    const element=dt._triplanTableElement;
    window.PrototypeCollectionTable.copyIds?.(element);
    // The shared framework's afterMount callback runs only for local tables.
    // Bind required behavior here, once both server and local mounts are complete.
    userPrefs[dt._triplanColumnWidthPrefsKey] ||= {name:190,trip:190,date:125,status:120,payment:110,total:120,phone:160,email:220,id:110,departure:190,room:150};
    window.applyAdminDatatableColumnWidths?.(element,dt._triplanColumnWidthPrefsKey);
    element.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['Enter',' '].includes(event.key))return;
      if(event.target.closest('button,a,input,select,textarea,summary,[contenteditable="true"],[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="combobox"],[data-admin-row-click-ignore]'))return;
      const row=event.target.closest('tbody tr');
      if(!row||row.closest('table')!==element)return;
      const id=dt.row(row).data()?.id;if(id==null||!onOpen)return;
      event.preventDefault();event.stopPropagation();onOpen(id);
    });
    if(provider)dt._triplanLocalReload=(reset=false)=>dt.ajax.reload(null,reset);
    if(pendingClear){dt._triplanColFilters={};userPrefs[dt._triplanColumnFiltersPrefsKey]={};dt._triplanLocalReload(true);updateUserPrefs();pendingClear=false;}
    if(!provider){dt.page.len(cardSize);dt.page(cardPage).draw(false);}
    dt._triplanTableElement.style.setProperty('--crm-table-scale',cardZoom/100);
    dt._triplanZoom=cardZoom;window.setAdminDatatableZoomPref?.(dt,cardZoom);
    dt.on('draw.prototype',()=>{highlight();syncCards();});
    const restoredZoom=cardZoom,chrome=window.TriplanDatatableChrome.mount(dt);
    cardZoom=restoredZoom;dt._triplanZoom=restoredZoom;dt._triplanTableElement.style.setProperty('--crm-table-scale',restoredZoom/100);
    window.PrototypeCollectionTable.toolbar(chrome);
    if(provider)window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();document.dispatchEvent(new Event('prototype:open-filters'));},true);
    document.querySelector('#table-tools').append(chrome.toolbar);
    document.querySelector('#table-pagination').append(chrome.footer);
    function moveDisplaySettings() {
      const display=chrome.menu.querySelector('.crm-table-display-settings');
      if(display){chrome.footer.querySelector('.crm-table-display-settings')?.remove();chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
      const pageSize=chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`);
      if(pageSize)pageSize.value=String(dt.page.len());
      const zoom=chrome.footer.querySelector('.crm-table-zoom-setting');if(zoom){window.PrototypeControls?.release(zoom);zoom.remove();}
      pageSize?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
      let stepper=chrome.footer.querySelector('.table-zoom');
      if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-zoom-step="-5" aria-label="Réduire le zoom de 5 %"><i class="fa-solid fa-minus" aria-hidden="true"></i></button><button type="button" data-zoom-reset aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-zoom-step="5" aria-label="Augmenter le zoom de 5 %"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);stepper.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;cardZoom=button.hasAttribute('data-zoom-reset')?100:Math.max(50,Math.min(150,dt._triplanZoom+Number(button.dataset.zoomStep)));dt._triplanZoom=cardZoom;window.PrototypeCollectionTable.zoom(dt,cardZoom);saveList();moveDisplaySettings();});}
      stepper.querySelector('[data-zoom-reset]').textContent=dt._triplanZoom+' %';stepper.querySelector('[data-zoom-step="-5"]').disabled=dt._triplanZoom<=50;stepper.querySelector('[data-zoom-step="5"]').disabled=dt._triplanZoom>=150;
      window.PrototypeControls.enhance(chrome.footer);
    }
    collection.addEventListener('crm-table-settings',()=>queueMicrotask(moveDisplaySettings));
    dt.on('draw.prototypeFooter',moveDisplaySettings);moveDisplaySettings();
    window.PrototypeTableReorder?.mount(dt,collection);
    window.PrototypeCollectionTable.scrollbar(dt,document.querySelector('#table-region'),{empty:false});
    new MutationObserver(()=>cardPaging(currentCardIds())).observe(dt._triplanTableElement,{attributes:true,attributeFilter:['style']});
    window.PrototypeControls.enhance(collection);
    highlight();
    new MutationObserver(selectionState).observe(collection,{attributes:true,attributeFilter:['data-selected-count']});
    if(focusSearchPending){focusSearchPending=false;window.PrototypeWorkspace.focusSearch();}
  }
  function selectionState() {
    const ids=table?.getDatatable()?._triplanSelectedIds||new Set();
    const bar=document.querySelector('#selection-bar');bar.querySelector('span').textContent=ids.size+' sélectionné'+(ids.size>1?'s':'');window.PrototypeCollectionTable.selection(bar,ids.size);
    document.querySelectorAll('#lead-list .lead-row').forEach(row=>row.classList.toggle('bulk-selected',ids.has(row.dataset.lead)));
  }
  document.querySelector('#open-selection').addEventListener('click',()=>{const ids=[...(table?.getDatatable()?._triplanSelectedIds||[])];ids.forEach(id=>onOpen?.(Number(id)));});
  document.querySelector('#clear-selection').addEventListener('click',()=>{if(table)window.clearAdminDatatableBulkSelection(table.getDatatable());selectionState();});
  function syncCards() {
    if(!table)return;
    // Both views retain the table's sort, search and column filters.
    const dt=table.getDatatable(), ids=dt.rows({search:'applied',order:'applied'}).data().toArray().map(x=>x.id);
    document.querySelector('#clear-filters').hidden=true;
    document.querySelector('#result-count').textContent=remoteError?'Résultats indisponibles':(provider?dt.page.info().recordsDisplay:ids.length)+' leads';
    const host=document.querySelector('#lead-list'), byId=new Map([...host.querySelectorAll('.lead-row')].map(row=>[Number(row.dataset.lead),row]));
    byId.forEach((row,id)=>row.hidden=!ids.includes(id)); ids.forEach(id=>{const row=byId.get(id);if(row)host.append(row);});
    cardPaging(ids);
    const count=Object.keys(dt._triplanColFilters||{}).length+(dt.search()?1:0),filterButton=document.querySelector('#list-filter-button');
    filterButton.setAttribute('aria-label',`Filtres personnalisés : ${count}`);filterButton.querySelector('.filter-count').textContent=count;filterButton.querySelector('.filter-count').hidden=!count;
    host.querySelector('.table-empty')?.remove();
    const emptyMarkup=()=>window.PrototypeRecords.empty(remoteError?{title:'Chargement impossible',detail:remoteError.message,action:'retry-lead-load',label:'Réessayer',glyph:'rotate-right'}:{});
    if(remoteError){host.innerHTML=emptyMarkup();}
    else if(!ids.length && byId.size){const empty=document.createElement('div');empty.className='table-empty';empty.innerHTML=emptyMarkup();host.append(empty);}
    const region=document.querySelector('#table-region'),emptyCell=document.querySelector('#sample-leads-table .dt-empty');
    let tableEmpty=region.querySelector('.table-empty-state');
    if(emptyCell){
      if(!tableEmpty){tableEmpty=document.createElement('div');tableEmpty.className='table-empty-state';region.append(tableEmpty);}
      tableEmpty.innerHTML=emptyMarkup();
      tableEmpty.style.top=(document.querySelector('#sample-leads-table thead')?.offsetHeight||42)+'px';
    }else tableEmpty?.remove();
    if(remoteError){const chrome=dt._triplanChrome;if(chrome?.total)chrome.total.textContent='Total : —';if(chrome?.range)chrome.range.textContent='—';}
    selectionState();
    document.dispatchEvent(new Event('prototype:table-view'));
  }
  function ensureTable() {
    if(table)return Promise.resolve();
    if(!tableLoading){
      const host=document.querySelector('#sample-datatable');host.innerHTML=window.PrototypeSkeleton?.table(['Nom complet','Voyage','Départ','Statut','Paiement'])||'<div class="table-loading" role="status">Chargement du tableau…</div>';
      tableLoading=window.PrototypeCollectionTable.dependencies().then(()=>{host.replaceChildren();mountTable();updateMode();}).catch(error=>{tableLoading=null;host.innerHTML='<div class="table-loading" role="alert">Le tableau ne peut pas être chargé. <button type="button" class="text-button">Réessayer</button></div>';host.querySelector('button').onclick=()=>ensureTable().catch(()=>{});throw error;});
    }
    return tableLoading;
  }
  function updateMode() {
    // FLIP changes visual bounds temporarily; presentation follows the actual layout width.
    if(window.PrototypeLayout?.page()!=='leads'&&window.PrototypeLayout)return;
    // Live pages restore their geometry before the provider is wired. Do not
    // eagerly mount a local table during that synchronous initialization gap.
    if(window.TriplanNextConfig&&!provider)return;
    const next=pane.clientWidth>=620;
    const changed=wide!==next;
    if((provider||next||rememberedFilters())&&!table&&!tableLoading){
      const clear=!next?window.PrototypeSkeleton?.show(document.querySelector('#lead-list'),'list'):null;
      ensureTable().catch(()=>{}).finally(()=>clear?.());
    }
    wide=next; pane.classList.toggle('is-datatable',wide);
    document.querySelector('#table-region').hidden=!wide;
    document.querySelector('#lead-list').hidden=wide;
    document.querySelector('#table-tools').hidden=!wide;
    document.querySelector('#table-pagination').hidden=!table;
    document.querySelector('#list-pagination').hidden=!!table;
    // CSS owns pane animation; avoid recalculating the table on every transition frame.
    if(table&&wide&&changed)table.getDatatable().columns.adjust();
    if(!wide&&changed)syncCards();
  }
  window.PrototypeLayout?.onResize(updateMode);
  collection.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-lead-load"]')){event.preventDefault();event.stopPropagation();window.PrototypeWorkspace.reload().catch(error=>provider?.onError?.(error));}});
  window.PrototypeWorkspace={
    arrangeToolbar,
    setProvider(next){if(table)throw Error('Le fournisseur doit être défini avant le chargement du tableau.');provider=next;updateMode();return ensureTable();},
    async reload({reset=false}={}){await ensureTable();return table.getDatatable().ajax.reload(null,reset);},
    update(next,selected,open,opened=[]){
      rows=next.map(row=>({...row,payment:row.payment||(provider?'':payment(row))}));currentId=selected;onOpen=open;openIds=new Set(opened);
      const nextSignature=JSON.stringify(rows);
      if(!provider&&table&&nextSignature!==signature){const dt=table.getDatatable();table.currentData=rows;dt._triplanLocalSourceData=rows;dt._triplanLocalReload(false);}
      signature=nextSignature;updateMode();highlight();if(table)syncCards();else cardPaging(rows.map(row=>row.id));
    },
    clearFilters(){cardPage=0;if(!table){pendingClear=true;for(const key of Object.keys(window.currentUserPrefs||{}))if(key.startsWith('prototypeLeadsCols')&&key.endsWith('ColFilters'))window.currentUserPrefs[key]={};try{sessionStorage.setItem('triplan-next-table',JSON.stringify(window.currentUserPrefs||{}));}catch{}return;}const dt=table.getDatatable();dt._triplanColFilters={};userPrefs[dt._triplanColumnFiltersPrefsKey]={};dt.search('');const chrome=dt._triplanChrome,search=chrome?.searchWrap.querySelector('input');if(search){search.value='';search.dispatchEvent(new Event('input'));chrome.searchButton.classList.remove('is-active');}dt._triplanLocalReload(true);updateUserPrefs();},
    clearColumns(keys){if(!table)return;const dt=table.getDatatable();keys.forEach(key=>delete dt._triplanColFilters[key]);window.persistAdminDatatableColumnFiltersPrefs(dt);},
    firstPage(){cardPage=0;if(table)table.getDatatable().page('first');},
    async filters(openModal){
      const trigger=document.querySelector('#list-filter-button');trigger.disabled=true;
      try{await ensureTable();return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}finally{trigger.disabled=false;}
    },
    selected(id,opened=[]){currentId=id;openIds=new Set(opened);highlight();},
    focusSearch(){const chrome=table?.getDatatable()?._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input').focus();}else{focusSearchPending=true;const host=document.querySelector('#sample-datatable');host.tabIndex=-1;host.focus();}},
    visibleIds(){return table?.getDatatable().rows({search:'applied',order:'applied'}).data().toArray().map(row=>row.id);},
    swap:()=>window.PrototypeLayout.swap(),
    refresh:()=>window.PrototypeLayout.refresh(),
    table:()=>table?.getDatatable()
  };
  window.PrototypeLayout?.refresh();
})();
