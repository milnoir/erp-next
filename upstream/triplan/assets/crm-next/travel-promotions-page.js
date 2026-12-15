/* « Codes promo » (#653): the classic /CRM/travel-promotions page on the shared collection table. One request reads every
   travel code (travel-promotions-data.js); the four indicators, the « État » choice, the search and the column filters
   work locally. A code opens its record (travel-promotions.js), which edits it; « Archiver » asks first, as the classic
   button. « Nouveau code » opens the classic form in a dialog, then the new code's record. The server validates every
   change, keeps codes unique and applies discounts at booking time. */
(() => {
  'use strict';
  const root=document.querySelector('#travel-promotions-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',P=()=>window.PrototypeTravelPromotion;
  const VIEWS=[['all','Tous'],['active','Actifs'],['scheduled','Planifiés'],['inactive','Inactifs'],['expired','Expirés'],['archived','Archivés']];
  const METRICS=[['total','Codes voyages','ticket-simple'],['active','Actifs maintenant','circle-check'],['scheduled','Planifiés','clock'],['used','Utilisations','chart-line']];
  let api,data,table,active=false,disposed=false,wide=false,records=[],scopes={},loyalty=false,view='all',signature='',loaded=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100,creating=false;
  const pending=new Set(),events=new AbortController();
  const number=value=>Number(value||0).toLocaleString('fr-FR');
  // The indicators of the classic page, from the codes read.
  const stats=()=>({total:records.length,active:records.filter(row=>row.state==='active').length,scheduled:records.filter(row=>row.state==='scheduled').length,used:records.reduce((sum,row)=>sum+row.usage_count,0)});
  const counts=()=>Object.fromEntries(VIEWS.map(([key])=>[key,key==='all'?records.length:records.filter(row=>row.state===key).length]));
  // The table's text and filter values, as the classic columns.
  const row=record=>({...record,discount:P().discount(record),application:P().scope(record,scopes),validity:P().validity(record),status:P().STATES[record.state]||''});
  const visible=()=>records.filter(record=>view==='all'||record.state===view).map(row);
  // Table cells lay out in a row: a cell with a note stacks its lines in one block.
  const name=record=>'<span class="promotion-stack"><button type="button" class="table-contact-link promotion-open" data-promotion-open="'+record.id+'" data-admin-row-click-ignore>'+esc(record.name)+'<i class="fa-solid fa-folder-open promotion-open-marker" aria-hidden="true"></i></button>'+(record.legacy?'<small class="promotion-note">Code historique compatible</small>':'')+'</span>';
  const code=record=>'<span class="promotion-code"><code>'+esc(record.code)+'</code><button type="button" class="icon-button" data-promotion-copy="'+record.id+'" data-admin-row-click-ignore aria-label="Copier le code '+esc(record.code)+'" title="Copier le code">'+icon('copy')+'</button></span>';
  const notes=record=>[record.first_order_only&&'Première réservation',record.card_only&&'Paiement en ligne'].filter(Boolean);
  const discount=record=>'<span class="promotion-stack"><strong>'+esc(record.discount)+'</strong>'+notes(record).map(note=>'<small class="promotion-note">'+note+'</small>').join('')+'</span>';
  function actions(record){
    const off=pending.has(record.id)?' disabled aria-busy="true"':'';
    return '<div class="promotion-row-actions"><button type="button" class="icon-button" data-promotion-open="'+record.id+'" data-admin-row-click-ignore aria-label="'+esc('Modifier '+record.name)+'" title="Modifier">'+icon('pen')+'</button>'
      +(record.state!=='archived'?'<button type="button" class="icon-button promotion-archive" data-promotion-archive="'+record.id+'" data-admin-row-click-ignore aria-label="'+esc('Archiver '+record.name)+'" title="Archiver"'+off+'>'+icon('box-archive')+'</button>':'')+'</div>';
  }
  function columns(){
    const column=(key,title,display=record=>esc(record[key]||'—'),extra={})=>({data:key,name:key,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,record)=>type==='display'?display(record):value??'',...extra});
    const choice=(key,title,values,display,extra={})=>column(key,title,display,{filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))},...extra});
    // As the classic table, the actions column stays pinned on the right.
    return [
      column('name','Campagne',name,{className:'promotion-wrap-cell'}),
      column('code','Code',code,{width:'170px'}),
      column('discount','Remise',discount,{width:'140px'}),
      choice('application','Application',Object.values(Object.keys(scopes).length?scopes:P().SCOPES),undefined,{className:'promotion-wrap-cell',width:'180px'}),
      column('validity','Validité',undefined,{className:'promotion-wrap-cell',width:'170px'}),
      column('usage_count','Usage',record=>esc(P().usage(record)),{filterConfig:{type:'number'},className:'promotion-number-cell',width:'110px'}),
      choice('status','État',Object.values(P().STATES),record=>P().state(record),{width:'110px'}),
      {data:'id',name:'actions',title:'Actions',className:'promotion-actions-cell',width:'96px',defaultContent:'',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,filterable:false,orderable:false,searchable:false,render:(value,type,record)=>type==='display'?actions(record):''}
    ];
  }
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="travel-promotions-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="travel-promotions-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';
  const base=()=>window.TriplanNextConfig?.baseUrl||'/CRM/';
  root.innerHTML='<header class="list-header promotion-list-header"><div class="promotion-pipeline crm-pipe-bar" data-lead-pipeline="travel-promotions">'+pipeField('state','État',VIEWS)+'</div><div id="travel-promotions-table-tools" class="table-tools"></div>'
    +'<a class="icon-button" data-promotion-loyalty href="'+esc(base()+'loyalty')+'" aria-label="Fidélité" title="Fidélité" hidden>'+icon('gem')+'</a><button type="button" class="icon-button" data-promotion-create aria-label="Nouveau code" title="Nouveau code">'+icon('plus')+'</button>'
    +'<button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header>'
    +'<section class="promotion-kpis" aria-label="Résumé des codes promo">'+METRICS.map(([key,label,glyph])=>'<div class="promotion-kpi">'+icon(glyph)+'<div><strong data-promotion-metric="'+key+'">—</strong><span>'+label+'</span></div></div>').join('')+'</section>'
    +'<div class="promotion-load-error" role="alert" hidden></div><div class="data-block promotion-data-block"><div id="travel-promotions-table-region" class="table-region"><div id="travel-promotions-datatable"></div></div><div id="travel-promotions-list" class="promotion-list" tabindex="-1" hidden></div></div><footer id="travel-promotions-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.promotion-list-header'),{expand:'.pane-expand',tools:'#travel-promotions-table-tools',quick:'.promotion-pipeline',extras:'[data-promotion-loyalty],[data-promotion-create]'});
  window.PrototypeSkeleton.shapes.travelPromotionsTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.travelPromotionsList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="promotion-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:56%"></span><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:40%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="state"]'),view,loaded?counts():null);}
  function syncMetrics(){const values=stats();root.querySelectorAll('[data-promotion-metric]').forEach(node=>{node.textContent=loaded?number(values[node.dataset.promotionMetric]):'—';});q('[data-promotion-loyalty]').hidden=!loyalty;}
  function showError(error){const host=q('.promotion-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Codes promo indisponibles.')+'</span><button type="button" class="button" data-promotion-retry>Réessayer</button>';}
  function highlight(){
    const keys=new Set(opened.map(String)),focused=String(selected);
    root.querySelectorAll('.promotion-open[data-promotion-open]').forEach(node=>{const key='promotion:'+node.dataset.promotionOpen;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll('tbody tr,.promotion-list-row').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.is-open'));node.classList.toggle('is-selected',!!node.querySelector('[aria-current="true"]'));});
  }
  function emptyState(){
    const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;
    if(!records.length)return window.PrototypeRecords.empty({title:'Aucun code voyage',detail:'Créez votre premier code pour les voyages de groupe, les activités, ou les deux.',action:null,glyph:'ticket'});
    return window.PrototypeRecords.empty({title:'Aucun code promo',detail:filtered?'Aucun résultat ne correspond aux filtres.':'Aucun code dans cet état.',action:null,glyph:'ticket'});
  }
  function card(record){
    return '<article class="promotion-list-row" data-id="'+record.id+'"><div class="promotion-list-main"><strong>'+name(record)+'</strong><span class="promotion-list-meta">'+code(record)+P().state(record)+'</span>'
      +'<span class="promotion-list-meta">'+esc([record.discount,...notes(record),record.application].join(' · '))+'</span><span class="promotion-list-meta">'+esc(record.validity+' · Usage '+P().usage(record))+'</span></div><div class="promotion-list-side">'+actions(record)+'</div></article>';
  }
  function draw(){
    if(!wide&&table){const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#travel-promotions-list').innerHTML=shown.length?shown.map(card).join(''):emptyState();}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#travel-promotions-table-region').hidden=!wide;q('#travel-promotions-list').hidden=wide;q('#travel-promotions-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-promotion-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-promotion-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-promotion-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-promotion-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  // Local data: the state choice and every change only swap the table's rows.
  function repaint(resetPaging=false){syncPipeline();syncMetrics();if(!table)return;table.currentData=visible();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(resetPaging);draw();}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active||table)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-travel-promotions',mode:'local',tableId:'travel-promotions-workspace-table',hostSelector:'#travel-promotions-datatable',container:root,data:visible(),columnPrefsKey:'nextTravelPromotionsCols',pageSizePrefsKey:'nextTravelPromotionsPageSize',pageLength:20,rowIdPrefix:'travel-promotion-',localDataSort:true,selectable:false,columns:columns(),
      onRowClick:record=>open(record.id),localDatatableOverrides:{language:{emptyTable:'Aucun code voyage',zeroRecords:'Aucun code ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#travel-promotions-table-tools').append(chrome.toolbar);q('#travel-promotions-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&table&&footer(chrome)),{signal:events.signal});
    dt.on('draw.travelPromotionsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#travel-promotions-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||pending.size||creating||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.promotion-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.promotion-data-block'):q('#travel-promotions-list'),wide?(table?'table':'travelPromotionsTable'):'travelPromotionsList'):null;
    try{
      const next=await data.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const fresh=JSON.stringify([next.records,next.scopes,next.loyalty]),changed=fresh!==signature;records=next.records;scopes=next.scopes;loyalty=next.loyalty;loaded=true;
      if(changed||!quiet||!table){signature=fresh;if(!table){syncPipeline();syncMetrics();await init();}else repaint();}else{syncPipeline();syncMetrics();highlight();}
      // The open codes follow the list (one request for both).
      api.listed?.(records);
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal('Filtres des codes promo',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  function copy(button){const record=records.find(item=>item.id===Number(button.dataset.promotionCopy));if(record)window.PrototypeCopy?.write(button,record.code).then(()=>api.notice('Code '+record.code+' copié.')).catch(()=>api.notice('Copie impossible.'));}
  // An archive answered while the list is on screen: the row's button stays disabled until the answer.
  function lock(id,busy){if(busy)pending.add(id);else pending.delete(id);root.querySelectorAll('[data-promotion-archive="'+id+'"]').forEach(node=>{node.disabled=busy;if(busy)node.setAttribute('aria-busy','true');else node.removeAttribute('aria-busy');});}
  // As the classic button: asks first; the code is deactivated and archived, its open record follows.
  async function archive(record){
    if(!record||record.state==='archived'||pending.has(record.id))return false;
    if(!await window.CrmConfirm.open({title:'Archiver et désactiver ce code promo ?',message:'Le code ne sera plus accepté. Pour le réutiliser, modifiez-le et réactivez-le.',details:[{label:'Code',value:record.code},{label:'Campagne',value:record.name}],confirmLabel:'Archiver',danger:true}))return false;
    if(disposed||pending.has(record.id))return false;
    lock(record.id,true);let done=false;
    try{const fresh=await data.archive(record);done=true;lock(record.id,false);update(fresh);api.changed?.(fresh);api.notice('Le code promo a été archivé et désactivé.');}
    catch(error){api.notice(error.message);}
    finally{lock(record.id,false);}
    // A refusal (changed elsewhere, already gone) or a lost answer: the list is read again.
    if(!done)await reload();
    return done;
  }
  // « Nouveau code »: the classic form; the new code opens in its tab. A lost answer reads the list again on closing.
  async function create(){
    if(!api||creating)return;
    const form=document.createElement('form'),prefix='promotion-new';form.className='promotion-form promotion-create';form.noValidate=true;
    form.innerHTML='<div class="record-edit-state is-error promotion-wide" data-promotion-create-error role="alert" hidden><span></span></div>'
      +'<fieldset class="promotion-fieldset"><legend>Code et remise</legend>'+P().fields('code',P().values(null),{scopes,prefix})+'</fieldset>'
      +'<fieldset class="promotion-fieldset"><legend>Validité et limites</legend>'+P().fields('limits',P().values(null),{scopes,prefix})+'</fieldset>'
      +'<div class="dialog-actions promotion-wide"><button type="button" class="button" data-promotion-create-cancel>Annuler</button><button class="button primary" data-promotion-create-submit>Créer le code</button></div>';
    const signal=new AbortController();creating=true;api.modal('Nouveau code',form);P().bind(form,signal.signal);window.PrototypeControls?.enhance(form);form.querySelector('[name="promotion_name"]')?.focus();
    const dialog=form.closest('dialog'),feedback=form.querySelector('[data-promotion-create-error]'),submit=form.querySelector('[data-promotion-create-submit]'),cancel=form.querySelector('[data-promotion-create-cancel]');
    let busy=false,unsure=false;
    const lockForm=()=>{form.querySelectorAll('input,select,[data-promotion-generate]').forEach(node=>{node.disabled=busy;});submit.disabled=busy;cancel.disabled=busy;submit.setAttribute('aria-busy',String(busy));submit.textContent=busy?'Création…':'Créer le code';window.PrototypeControls?.enhance(form);};
    const show=(message='')=>{feedback.hidden=!message;feedback.querySelector('span').textContent=message;};
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;if(!form.reportValidity())return;
      busy=true;show();lockForm();
      // A retry after a lost answer is safe: the server refuses a second code with the same text.
      try{const record=await data.save(P().read(form,P().values(null)));unsure=false;busy=false;dialog?.close();api.notice('Le code promo a été enregistré.');await reload();open(record.id);}
      catch(error){if(error.uncertain)unsure=true;busy=false;show(error.message);lockForm();}
    });
    cancel.addEventListener('click',()=>dialog?.close());
    dialog?.addEventListener('close',()=>{creating=false;signal.abort();if(unsure)void reload();},{once:true});
    if(!dialog)creating=false;
  }
  // A code saved in its record replaces its row without a new request.
  function update(record){if(!records.some(item=>item.id===record.id))return;records=records.map(item=>item.id===record.id?record:item);signature='';repaint();}
  // The root's choices are announced on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='state'){view=VIEWS.some(([key])=>key===value)?value:'all';repaint(true);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.hasAttribute('data-promotion-open')){event.stopPropagation();open(button.dataset.promotionOpen);}
    if(button.hasAttribute('data-promotion-copy')){event.stopPropagation();copy(button);}
    if(button.hasAttribute('data-promotion-archive')){event.stopPropagation();void archive(records.find(item=>item.id===Number(button.dataset.promotionArchive)));}
    if(button.hasAttribute('data-promotion-create'))void create();
    if(button.hasAttribute('data-promotion-retry'))void reload();
    if(button.hasAttribute('data-promotion-zoom')&&table){zoom=button.dataset.promotionZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.promotionZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeTravelPromotionsPage={
    mount(adapter){if(api)return;api=adapter;data=adapter.data||window.TriplanNextTravelPromotions;removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();syncPipeline();syncMetrics();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,update,create,
    scopes:()=>scopes,
    selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    table:()=>table?.getDatatable(),hasPending:()=>pending.size>0,hasDraft:()=>creating,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}
  };
})();
