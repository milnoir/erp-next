/* « RH › Caisses » (#1373): every accompagnateur's running cash balance on the shared collection table, largest first,
   with what waits for confirmation and the trip balances still open (RH-22). « À confirmer » lists the hand-ins
   addressed to the signed-in administrator (RH-21). The toolbar records an advance (RH-18) and shows the limit,
   which administrators change (RH-23). A row opens the person's cash. Every amount is the server's. */
(() => {
  'use strict';
  const root=document.querySelector('#cash-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',q=selector=>root.querySelector(selector);
  const money=value=>window.PrototypeCash.money(value),day=value=>window.PrototypeCash.day(value);
  const key='triplan-next-cash:'+String(window.TriplanNextConfig?.user?.id||'');
  let api,table,context=null,segment='balances',active=false,wide=false,disposed=false,fetching=false,confirming=false,generation=0,request,releaseSkeleton,removeResize,releaseSegments,selected=null,opened=[],zoom=100,signature='';
  const retries=new Map();
  try{const saved=JSON.parse(sessionStorage.getItem(key)||'{}');segment=saved.segment==='pending'?'pending':'balances';zoom=Math.max(50,Math.min(150,Math.round((Number(saved.zoom)||100)/5)*5));}catch{}
  const persist=()=>{try{sessionStorage.setItem(key,JSON.stringify({segment,zoom}));}catch{api?.notice('Préférences conservées en mémoire seulement.');}};
  const events=new AbortController(),rows=()=>context?.rows||[],pending=()=>context?.pending||[];
  const amount=(value,type)=>type==='display'?(Number(value)?esc(money(value)):'—'):Number(value)||0;
  const columns=()=>{
    const text=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type)=>type==='display'?esc(value==null||value===''?'—':value):value??'',...extra});
    const sum=(name,title)=>text(name,title,{className:'cash-number',filterConfig:{type:'number'},render:amount});
    return [
      text('name','Nom complet',{width:'220px',render:(value,type,row)=>type==='display'?'<button type="button" class="table-contact-link cash-table-name" data-cash-open="'+esc(row.id)+'" data-admin-row-click-ignore>'+esc(value)+'<i class="fa-solid fa-folder-open cash-open-marker" aria-hidden="true"></i></button>':value}),
      text('id','ID',{render:(value,type)=>type==='display'?'<span class="cell-copy-value">'+esc(value)+'<button type="button" class="copy-id" data-copy-lead-id="'+esc(value)+'" data-admin-row-click-ignore aria-label="Copier le numéro '+esc(value)+'">'+icon('copy')+'</button></span>':value}),
      sum('solde','Solde'),sum('entrant','À recevoir'),sum('sortant','À remettre'),
      text('voyages','Soldes de voyage',{className:'cash-number',filterConfig:{type:'number'},render:(value,type,row)=>type==='display'?(Number(value)?esc(money(row.voyages_total))+' <span class="cash-muted">('+esc(window.CrmNextI18n.tn(Number(value),'{count} voyage','{count} voyages'))+')</span>':'—'):Number(value)||0}),
      text('au_dessus','Plafond',{filterConfig:{type:'multi-select',options:[{value:'yes',label:'Au-dessus'},{value:'no',label:'Sous le plafond'}]},filterValue:row=>row.au_dessus?'yes':'no',render:(value,type)=>type==='display'?(value?'<span class="status-cell unpaid">Au-dessus</span>':'—'):(value?1:0)}),
    ];
  };
  root.innerHTML='<header class="list-header cash-list-header"><div data-cash-segments></div><div class="cash-collection-tools"><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button><div class="table-tools" id="cash-table-tools"></div>'
    +'<button type="button" class="icon-button" data-cash-limit hidden>'+icon('gauge-high')+'</button><button type="button" class="icon-button" data-cash-create aria-label="Enregistrer une avance" title="Enregistrer une avance" hidden>'+icon('plus')+'</button></div></header>'
    +'<div class="data-block cash-data-block"><div class="cash-load-error" role="alert" hidden></div><div class="table-region" id="cash-table-region"><div id="cash-datatable"></div></div><div class="cash-list" id="cash-list" tabindex="-1" hidden></div><ul class="cash-pending" id="cash-pending" hidden></ul></div><footer id="cash-table-pagination"></footer>';
  function drawSegments(){
    releaseSegments?.();const count=pending().length;
    q('[data-cash-segments]').innerHTML=window.PrototypeSegments.html('Caisses',[['balances','Soldes'],['pending',count?'À confirmer ('+count+')':'À confirmer']],segment,{name:'cash-collection'});
    releaseSegments=window.PrototypeSegments.mount(q('[data-cash-segments]'));
  }
  function toolbar(){window.PrototypeCollectionTable.arrangeToolbar(q('.cash-list-header'),{expand:'.pane-expand',tools:'#cash-table-tools',quick:'[data-cash-segments]',extras:'[data-cash-limit],[data-cash-create]'});}
  function chromeState(){
    const limit=q('[data-cash-limit]'),create=q('[data-cash-create]');
    // Administrators change the limit (RH-23); the others see it on each person's cash.
    limit.hidden=!context?.canEditLimit;create.hidden=!context;if(!context)return;
    const label='Plafond de caisse : '+(context.limite>0?money(context.limite):'aucun');limit.title=label;limit.setAttribute('aria-label',label+'. Modifier');
  }
  function highlight(){
    const ids=new Set(opened),mark=(node,id)=>{const value='cash:'+id;node.classList.toggle('is-open',ids.has(value));node.classList.toggle('is-selected',value===selected);node.setAttribute('aria-current',String(value===selected));};
    root.querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;mark(node,row.id);node.tabIndex=0;});
    q('#cash-list').querySelectorAll('[data-cash-row]').forEach(node=>mark(node,node.dataset.cashRow));
  }
  function drawPending(){
    const items=pending(),busy=confirming?' disabled aria-busy="true"':'';
    q('#cash-pending').innerHTML=items.length?items.map(item=>'<li class="cash-pending-row"><div class="cash-line-main"><strong>'+esc(money(item.montant))+' · '+esc(item.de?.nom||'—')+'</strong><span>Remise en espèces du '+esc(day(item.recorded_at))+(item.recorded_at?' à '+esc(item.recorded_at.slice(11,16)):'')+'</span>'+(item.note?'<span class="cash-note">'+esc(item.note)+'</span>':'')+'</div>'
      +'<button type="button" class="button primary" data-cash-confirm="'+esc(item.id)+'"'+busy+'>'+icon('check')+'<span>Confirmer la réception</span></button></li>').join('')
      :'<li class="cash-pending-empty">'+window.PrototypeRecords.empty({title:'Aucune remise à confirmer',detail:'Les remises d’espèces qui vous sont adressées apparaissent ici.',action:null,glyph:'hand-holding-dollar'})+'</li>';
  }
  function draw(){
    if(segment==='pending'){drawPending();return;}
    if(!table)return;
    if(!wide){const visible=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();q('#cash-list').innerHTML=visible.length?visible.map(row=>'<article class="cash-list-row" data-cash-row="'+esc(row.id)+'"><button type="button" class="cash-list-open" data-cash-open="'+esc(row.id)+'"><strong>'+esc(row.name)+'<i class="fa-solid fa-folder-open cash-open-marker" aria-hidden="true"></i></strong><span>'+esc([row.entrant?'À recevoir '+money(row.entrant):'',row.sortant?'À remettre '+money(row.sortant):'',row.voyages?window.CrmNextI18n.tn(row.voyages,'{count} solde de voyage','{count} soldes de voyage'):''].filter(Boolean).join(' · ')||'Rien en attente')+'</span></button><div class="cash-list-side"><span class="cash-amount">'+esc(money(row.solde))+'</span>'+(row.au_dessus?'<span class="status-cell unpaid">Au-dessus</span>':'')+'</div></article>').join(''):window.PrototypeRecords.empty({title:'Aucune caisse',detail:'Aucun résultat ne correspond aux filtres.',action:null,glyph:'cash-register'});}
    highlight();
  }
  function resize(){
    if(!active)return;const list=segment==='balances',next=list&&pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;
    pane.classList.toggle('is-datatable',wide);root.classList.toggle('cash-table-view',wide);
    q('#cash-table-region').hidden=!wide;q('#cash-list').hidden=!list||wide;q('#cash-pending').hidden=list;q('#cash-table-pagination').hidden=!list;q('#cash-table-pagination').classList.toggle('is-list',!wide);
    q('#cash-table-tools').hidden=!list;q('.pane-expand').hidden=!list;
    if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}else if(!list)draw();
  }
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.insertBefore(display,chrome.footer.querySelector('.crm-table-pager'));}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    let stepper=chrome.footer.querySelector('.table-zoom');
    if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-cash-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-cash-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-cash-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-cash-zoom="reset"]').textContent=zoom+' %';stepper.querySelector('[data-cash-zoom="-5"]').disabled=zoom<=50;stepper.querySelector('[data-cash-zoom="5"]').disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  function refresh(reset=false){if(!table)return;table.currentData=rows();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(reset);}
  function destroyTable(){table?.getDatatable()._triplanNextScrollbar?.destroy();window.PrototypeControls.release(q('#cash-table-pagination'));table?.destroy?.();table=null;q('#cash-datatable').replaceChildren();q('#cash-table-tools').replaceChildren();q('#cash-table-pagination').replaceChildren();q('#cash-table-region').querySelectorAll('.table-scrollbar').forEach(node=>node.remove());}
  async function init(ticket=generation){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active||ticket!==generation)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-cash',mode:'local',tableId:'cash-workspace-table',hostSelector:'#cash-datatable',container:root,data:rows(),columnPrefsKey:'nextCashCols',pageSizePrefsKey:'nextCashPageSize',pageLength:20,rowIdPrefix:'cash-',localDataSort:true,selectable:false,columns:columns(),onRowClick:row=>open(row.id),afterMount:(dt,element)=>{element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#cash-table-tools').append(chrome.toolbar);q('#cash-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:false});
    chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    dt.on('draw.cashPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#cash-table-region'));window.PrototypeCollectionTable.copyIds(root);toolbar();draw();
  }
  function errorView(error){const host=q('.cash-load-error');host.hidden=false;host.innerHTML='<p>'+esc(error.message||'Caisses indisponibles.')+'</p><button type="button" class="button" data-cash-retry>Réessayer</button>';}
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea,[contenteditable=true]')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open]');
    if(!active||disposed||quiet&&(fetching||confirming||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.cash-load-error').hidden=true;
    releaseSkeleton=!quiet&&segment==='balances'?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.cash-data-block'):q('#cash-list'),wide?(table?'table':'cashTable'):'cashList'):null;
    try{
      const next=await api.data.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const fresh=JSON.stringify(next),changed=fresh!==signature;context=next;
      if(changed||!quiet||!table){signature=fresh;drawSegments();chromeState();toolbar();if(!table)await init(ticket);else refresh(false);if(segment==='pending')drawPending();}else highlight();
      return ticket===generation&&active&&!disposed;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')errorView(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}
  function filters(){if(table)return window.PrototypeCollectionTable.filters(content=>api.modal('Filtres',content),table.getDatatable());}
  const people=()=>rows().filter(row=>row.accompagnateur).map(row=>({id:row.id,name:row.name}));
  async function advance(person=null){
    if(!context)return null;
    const result=await window.PrototypeCash.advanceDialog({people:people(),person,modal:api.modal,confirm:api.confirm,notify:api.notice,data:api.data});
    if(result){await api.saved?.(result.record);await reload({quiet:false});}
    return result;
  }
  async function confirmHandIn(id){
    const item=pending().find(entry=>entry.id===id);if(!item||confirming)return;
    if(!await api.confirm({title:'Confirmer la réception ?',message:'Vous confirmez avoir reçu '+money(item.montant)+' en espèces de '+(item.de?.nom||'cet accompagnateur')+'. Son solde baisse de ce montant.',confirmLabel:'Confirmer la réception'}))return;
    if(!retries.has(id))retries.set(id,api.data.entry());
    confirming=true;drawPending();
    try{const result=await api.data.confirm(retries.get(id),id);retries.delete(id);context.pending=result.pending||[];api.notice('Remise confirmée.');drawSegments();if(item.de?.id)api.reread?.(item.de.id);}
    catch(error){api.notice(error.message||'Confirmation impossible.');}
    finally{confirming=false;if(!disposed){drawPending();void reload({quiet:true});}}
  }
  function limitDialog(){
    if(!context?.canEditLimit)return;
    const form=document.createElement('form');form.noValidate=true;
    form.innerHTML='<label class="field">Plafond (MAD)<input name="limit" inputmode="decimal" autocomplete="off" maxlength="12" value="'+esc(context.limite>0?String(context.limite).replace('.',','):'')+'"></label>'
      +'<p class="field-hint">Au-dessus, les administrateurs reçoivent une tâche, une seule fois par dépassement. Vide ou 0 : aucun plafond.</p><p class="form-error" role="alert" hidden></p>'
      +'<div class="dialog-actions"><button type="button" class="button" data-action="close-modal">Annuler</button><button type="submit" class="button primary">Enregistrer</button></div>';
    form.addEventListener('submit',async event=>{
      event.preventDefault();const alert=form.querySelector('[role="alert"]'),save=form.querySelector('[type=submit]'),value=form.elements.limit.value.trim();alert.hidden=true;
      if(value&&!/^\d[\d\s]*([.,]\d{1,2})?$/.test(value)){alert.hidden=false;alert.textContent='Saisissez un montant en MAD, par exemple 10000.';return;}
      save.disabled=true;save.setAttribute('aria-busy','true');
      try{const result=await api.data.limit(value);document.getElementById('modal')?.close();api.notice(result.limite>0?'Plafond enregistré : '+money(result.limite)+'.'+(result.taches?' '+window.CrmNextI18n.tn(result.taches,'{count} tâche créée.','{count} tâches créées.'):''):'Plafond supprimé.');opened.filter(key=>String(key).startsWith('cash:')).forEach(key=>api.reread?.(String(key).slice(5)));await reload({quiet:false});}
      catch(error){alert.hidden=false;alert.textContent=error.message||'Enregistrement impossible.';}
      finally{save.disabled=false;save.removeAttribute('aria-busy');}
    });
    api.modal('Plafond de caisse',form);form.elements.limit.focus({preventScroll:true});
  }
  // A changed person updates their row without a full reread of the list.
  function update(record){if(!context)return;const row=context.rows.find(item=>String(item.id)===String(record.id));if(!row)return;const open=(record.voyages||[]);Object.assign(row,{solde:record.solde,entrant:record.en_attente?.entrant||0,sortant:record.en_attente?.sortant||0,voyages:open.length,voyages_total:open.reduce((sum,trip)=>sum+trip.solde,0),au_dessus:!!record.au_dessus});refresh(false);}
  root.addEventListener('segmentchange',event=>{if(event.detail.name!=='cash-collection'||event.detail.value===segment)return;segment=event.detail.value==='pending'?'pending':'balances';persist();resize();if(segment==='balances')refresh(true);},{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-cash-open')){event.stopPropagation();open(button.dataset.cashOpen);}
    if(button.hasAttribute('data-cash-retry'))void reload();
    if(button.hasAttribute('data-cash-create'))void advance();
    if(button.hasAttribute('data-cash-limit'))limitDialog();
    if(button.hasAttribute('data-cash-confirm'))void confirmHandIn(button.dataset.cashConfirm);
    if(button.hasAttribute('data-cash-zoom')&&table){zoom=button.dataset.cashZoom==='reset'?100:Math.max(50,Math.min(150,zoom+Number(button.dataset.cashZoom)));persist();window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>table&&footer(table.getDatatable()._triplanChrome)),{signal:events.signal});
  window.PrototypeSkeleton.shapes.cashTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.cashList=()=>'<div class="skeleton-list">'+Array.from({length:7},()=>'<div class="cash-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:70%"></span><span class="skeleton-bar" style="width:50%"></span></div><span class="skeleton-bar skeleton-control" style="width:72px"></span></div>').join('')+'</div>';
  drawSegments();toolbar();
  window.PrototypeCashPage={
    mount(adapter){if(api)return;api={data:window.TriplanNextCash,...adapter};removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();return reload();},deactivate(){active=false;invalidate();return true;},
    reload,update,advance,filters,context:()=>context,people,selected(id,ids=[]){selected=id;opened=ids;if(active)highlight();},
    hasPending:()=>confirming,heartbeat:()=>reload({quiet:true}),
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();releaseSegments?.();destroyTable();window.PrototypeControls.release(root);},
  };
})();
