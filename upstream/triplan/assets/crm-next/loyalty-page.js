/* « Fidélité » (#652): the classic /CRM/loyalty register on the shared collection table. One request reads the whole
   register (loyalty-data.js); the « Vue » choice shows the points journal, its spending entries or the ranking, as the
   classic tabs, and keeps it in the address (?tab=). A contact opens its record, whose « Fidélité » card is the classic
   contact panel. Administrators cancel an entry or a coupon unlock with a reason (tp_loyalty_manage); the server
   decides each right, computes every balance and expiry, and the register is read again after each change. */
(() => {
  'use strict';
  const root=document.querySelector('#loyalty-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const VIEWS=[['activity','Journal des points'],['spendings','Dépenses de points'],['contacts','Classement']],REASON_MAX=300;
  const TYPES=['Gain','Dépense','Restitution','Dépense historique','Recalcul','Annulation'];
  const number=value=>Number(value||0).toLocaleString('fr-FR');
  const signed=value=>(value>0?'+':value<0?'−':'')+number(Math.abs(value));
  const day=value=>{const parts=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);return parts?parts[3]+'/'+parts[2]+'/'+parts[1]+(parts[4]?' '+parts[4]+':'+parts[5]:''):'';};
  const dayOnly=value=>day(value).slice(0,10);
  let api,data,table,active=false,disposed=false,wide=false,register={activity:[],contacts:[],can_cancel:false,nonce:''},view='activity',kind='',signature='',loaded=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100;
  const pending=new Set(),events=new AbortController();
  const ranking=()=>view==='contacts';
  // The table's text and filter values, as the classic columns.
  const details=row=>[row.reference,row.reason,row.remaining!=null?number(row.remaining)+' pts disponibles':'',row.expiry?'Échéance : '+dayOnly(row.expiry):''].filter(Boolean).join(' · ');
  const entry=row=>({...row,date:row.created_at?row.created_at.replace(' ','T'):'',details:details(row)});
  const due=item=>dayOnly(item.date)+' : '+number(item.points)+' pts';
  const standing=row=>({...row,expires:row.schedule.map(due).join(' · ')});
  // Each expiry stays on one line; the list of them wraps between items.
  const expiries=row=>row.schedule.length?row.schedule.map(item=>'<span class="loyalty-due">'+esc(due(item))+'</span>').join(' · '):'—';
  const visible=()=>ranking()?register.contacts.map(standing):register.activity.filter(row=>view==='activity'||row.type==='spent').map(entry);
  const counts=()=>({activity:register.activity.length,spendings:register.activity.filter(row=>row.type==='spent').length,contacts:register.contacts.length});
  const contact=row=>'<button type="button" class="table-contact-link loyalty-contact" data-loyalty-contact="'+Number(row.contact_id)+'" data-admin-row-click-ignore>'+esc(row.contact_name||'Contact #'+row.contact_id)+'<i class="fa-solid fa-folder-open loyalty-open-marker" aria-hidden="true"></i></button>';
  const points=row=>'<span class="loyalty-points '+(row.points<0?'is-debit':'is-credit')+'">'+esc(signed(row.points))+'</span>';
  const when=row=>row.created_at?esc(day(row.created_at)):'<span class="loyalty-muted">Date inconnue</span>';
  function actions(row){
    if(!register.can_cancel||!row.cancel)return '';
    const title=row.cancel.coupon_id?'Annuler le déblocage du coupon':'Annuler la transaction de points',off=pending.has(row.id)?' disabled aria-busy="true"':'';
    return '<div class="table-actions"><button type="button" class="icon-button is-danger" data-loyalty-cancel="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc(title+' : '+(row.contact_name||'Contact #'+row.contact_id)+', '+signed(row.points)+' pts')+'" title="'+title+'"'+off+'>'+icon('ban')+'</button></div>';
  }
  function columns(){
    const column=(name,title,display=row=>esc(row[name]||'—'),extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
    const figure=(name,title,display,extra={})=>column(name,title,display,{filterConfig:{type:'number'},className:'loyalty-number-cell',width:'120px',...extra});
    if(ranking())return [
      figure('rank','Rang',row=>esc(row.rank),{width:'80px'}),
      column('contact_name','Contact',contact,{className:'loyalty-wrap-cell'}),
      figure('balance','Points disponibles',row=>esc(number(row.balance)),{width:'150px'}),
      column('expires','Expiration',expiries,{className:'loyalty-wrap-cell',width:'320px'}),
    ];
    // As the classic table, the actions column stays pinned on the right; it is there only for those who may cancel.
    return [
      column('date','Date',when,{filterConfig:{type:'date-range'},width:'140px'}),
      column('contact_name','Contact',contact,{className:'loyalty-wrap-cell'}),
      column('type_label','Mouvement',undefined,{filterConfig:{type:'multi-select',options:TYPES.map(value=>({value,label:value}))},width:'150px'}),
      figure('points','Points',points),
      column('source','Origine',undefined,{className:'loyalty-wrap-cell',width:'200px'}),
      column('details','Détails / expiration',undefined,{className:'loyalty-wrap-cell',width:'280px'}),
      ...(register.can_cancel?[{data:'id',name:'actions',title:'Actions',className:'table-actions-cell table-actions-1',defaultContent:'',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,filterable:false,orderable:false,searchable:false,render:(value,type,row)=>type==='display'?actions(row):''}]:[])
    ];
  }
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="loyalty-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="loyalty-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header loyalty-list-header"><div class="loyalty-pipeline crm-pipe-bar" data-lead-pipeline="loyalty">'+pipeField('view','Vue',VIEWS)+'</div><div id="loyalty-table-tools" class="table-tools"></div><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="loyalty-load-error" role="alert" hidden></div><div class="data-block loyalty-data-block"><div id="loyalty-table-region" class="table-region"><div id="loyalty-datatable"></div></div><div id="loyalty-list" class="loyalty-list" tabindex="-1" hidden></div></div><footer id="loyalty-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.loyalty-list-header'),{expand:'.pane-expand',tools:'#loyalty-table-tools',quick:'.loyalty-pipeline'});
  window.PrototypeSkeleton.shapes.loyaltyTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.loyaltyList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="loyalty-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:56%"></span><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:40%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="view"]'),view,loaded?counts():null);}
  function showError(error){const host=q('.loyalty-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Fidélité indisponible.')+'</span><button type="button" class="button" data-loyalty-retry>Réessayer</button>';}
  function highlight(){
    const keys=new Set(opened.map(String)),focused=String(selected);
    root.querySelectorAll('[data-loyalty-contact]').forEach(node=>{const key='contact:'+node.dataset.loyaltyContact;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll('tbody tr,.loyalty-list-row').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.is-open'));node.classList.toggle('is-selected',!!node.querySelector('[aria-current="true"]'));});
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucun résultat de fidélité',detail:filtered?'Aucun résultat ne correspond aux filtres.':ranking()?'Aucun contact n’a de points.':view==='spendings'?'Aucune dépense de points.':'Aucun mouvement de points.',action:null,glyph:'gem'});}
  function card(row){
    if(ranking())return '<article class="loyalty-list-row" data-contact="'+Number(row.contact_id)+'"><div class="loyalty-list-main"><strong><span class="loyalty-rank">'+esc(row.rank)+'</span>'+contact(row)+'</strong>'+(row.schedule.length?'<span class="loyalty-list-meta">'+expiries(row)+'</span>':'')+'</div><div class="loyalty-list-side"><strong>'+esc(number(row.balance))+'</strong><span>pts</span></div></article>';
    return '<article class="loyalty-list-row" data-entry="'+row.id+'"><div class="loyalty-list-main"><strong>'+contact(row)+'</strong><span class="loyalty-list-meta">'+when(row)+' · '+esc(row.type_label)+(row.source?' · '+esc(row.source):'')+'</span>'+(row.details?'<span class="loyalty-list-meta">'+esc(row.details)+'</span>':'')+'</div><div class="loyalty-list-side">'+points(row)+actions(row)+'</div></article>';
  }
  function draw(){
    if(!wide&&table){const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#loyalty-list').innerHTML=shown.length?shown.map(card).join(''):emptyState();}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#loyalty-table-region').hidden=!wide;q('#loyalty-list').hidden=wide;q('#loyalty-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-loyalty-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-loyalty-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-loyalty-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-loyalty-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  function teardown(){if(!table)return;const dt=table.getDatatable();dt?._triplanNextScrollbar?.destroy();table.destroy?.();table=null;kind='';q('#loyalty-table-tools').replaceChildren();q('#loyalty-table-pagination').replaceChildren();q('#loyalty-datatable').replaceChildren();}
  // The journal and its spending entries share one table; the ranking has its own columns and preferences.
  const layout=()=>(ranking()?'ranking':'journal')+(register.can_cancel?':cancel':'');
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active||table)return;
    const name=ranking()?'Ranking':'Journal';kind=layout();
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-loyalty-'+name.toLowerCase(),mode:'local',tableId:'loyalty-workspace-table',hostSelector:'#loyalty-datatable',container:root,data:visible(),columnPrefsKey:'nextLoyalty'+name+'Cols',pageSizePrefsKey:'nextLoyaltyPageSize',pageLength:20,rowIdPrefix:'loyalty-'+name.toLowerCase()+'-',localDataSort:true,selectable:false,columns:columns(),
      onRowClick:row=>open(row.contact_id),localDatatableOverrides:{language:{emptyTable:'Aucun résultat de fidélité.',zeroRecords:'Aucun résultat ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#loyalty-table-tools').append(chrome.toolbar);q('#loyalty-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&table&&footer(chrome)),{signal:events.signal});
    dt.on('draw.loyaltyPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#loyalty-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  // Local data: the journal views and every reread only swap the table's rows; the ranking builds its own table.
  async function repaint(resetPaging=false){
    syncPipeline();
    if(table&&kind!==layout())teardown();
    if(!table){await init();return;}
    table.currentData=visible();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(resetPaging);draw();
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||pending.size||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.loyalty-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.loyalty-data-block'):q('#loyalty-list'),wide?(table?'table':'loyaltyTable'):'loyaltyList'):null;
    try{
      const next=await data.register({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const fresh={activity:next.activity||[],contacts:next.contacts||[],can_cancel:!!next.can_cancel,nonce:String(next.nonce||'')},changed=JSON.stringify(fresh)!==signature;
      register=fresh;loaded=true;
      if(changed||!quiet||!table){signature=JSON.stringify(fresh);await repaint();}else{syncPipeline();highlight();}
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal('Filtres de la fidélité',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function open(id){if(Number(id)>0)Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  function choose(next,{remember=true}={}){
    view=VIEWS.some(([key])=>key===next)?next:'activity';
    // As the classic tabs, the choice stays in the address without a new page.
    if(remember)try{const url=new URL(location.href);url.searchParams.set('tab',view);history.replaceState(history.state,'',url.href);}catch{}
  }
  function lock(id,busy){if(busy)pending.add(id);else pending.delete(id);root.querySelectorAll('[data-loyalty-cancel="'+id+'"]').forEach(node=>{node.disabled=busy;if(busy)node.setAttribute('aria-busy','true');else node.removeAttribute('aria-busy');});}
  function reason(title,message,detailsList){
    const field=document.createElement('label'),label=document.createElement('span'),input=document.createElement('textarea');
    field.className='field loyalty-reason';label.textContent='Motif de l’annulation';
    input.name='reason';input.required=true;input.maxLength=REASON_MAX;input.rows=3;
    input.addEventListener('input',()=>input.dispatchEvent(new Event('change',{bubbles:true})));
    field.append(label,input);
    return Promise.resolve(window.CrmConfirm.open({title,message,content:field,details:detailsList,confirmLabel:'Confirmer l’annulation',cancelLabel:'Fermer',danger:true,canConfirm:()=>input.value.trim()!==''}))
      .then(approved=>approved?input.value.trim().slice(0,REASON_MAX):null);
  }
  // Asks for the reason, then cancels through the classic endpoint; the register is read again either way.
  async function cancel(row){
    if(!row?.cancel||!register.can_cancel||pending.has(row.id))return false;
    const coupon=!!row.cancel.coupon_id;
    const text=await reason(coupon?'Annuler le déblocage du coupon':'Annuler la transaction de points',
      coupon?'Le coupon sera désactivé et les points restitués selon leur validité d’origine.':'Une annulation sera ajoutée au journal. La transaction originale reste traçable.',
      [{label:'Contact',value:row.contact_name||'Contact #'+row.contact_id},{label:'Transaction',value:[row.source||row.type_label,signed(row.points)+' pts',day(row.created_at)].filter(Boolean).join(' · ')}]);
    if(!text||disposed||pending.has(row.id))return false;
    lock(row.id,true);
    try{await data.cancel(row,text,register.nonce);api.notice(coupon?'Déblocage annulé. Les points sont restitués.':'Transaction annulée.');api.changed?.(row.contact_id);return true;}
    catch(error){api.notice(error.message);return false;}
    finally{lock(row.id,false);await reload();}
  }
  // The root's choices are announced on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();
    if(event.detail.group==='view'){choose(String(event.detail.value||''));void repaint(true);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-loyalty-contact')){event.stopPropagation();open(button.dataset.loyaltyContact);}
    if(button.hasAttribute('data-loyalty-cancel')){event.stopPropagation();void cancel(register.activity.find(row=>row.id===Number(button.dataset.loyaltyCancel)));}
    if(button.hasAttribute('data-loyalty-retry'))void reload();
    if(button.hasAttribute('data-loyalty-zoom')&&table){zoom=button.dataset.loyaltyZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.loyaltyZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeLoyaltyPage={
    mount(adapter){if(api)return;api=adapter;data=adapter.data||window.TriplanNextLoyalty;choose(adapter.view,{remember:false});removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();syncPipeline();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,
    view:()=>view,
    selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    table:()=>table?.getDatatable(),hasPending:()=>pending.size>0,hasDraft:()=>false,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);teardown();}
  };
})();
