/* « Évaluations équipe » (#648): the classic /CRM/team-evaluations list on the shared collection table.
   Same endpoint as the classic page (team-evaluations-data.js): every evaluation loads at once, the status dropdown and
   column filters work locally. The row or the member opens the evaluation's record, the edition its record. « Rappel WhatsApp »
   (pending evaluations) uses the edition's team evaluation resend for that member; « Supprimer » (administrators)
   sends the evaluation's version: an evaluation changed elsewhere answers 409 and the list is read again. */
(() => {
  'use strict';
  const root=document.querySelector('#team-evaluations-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',whatsapp='<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>';
  const STATES=[['all','Toutes'],['pending','En attente'],['submitted','Remplies']],LABELS={pending:'En attente',submitted:'Remplie'};
  const score=value=>value==null||value===''?'—':Number(value).toLocaleString('fr-FR',{maximumFractionDigits:2})+' / 10';
  const day=seconds=>seconds?new Date(seconds*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'—';
  let api,data,table,active=false,disposed=false,wide=false,rows=[],state='all',canModerate=false,signature='',loaded=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100;
  const pending=new Set(),events=new AbortController();
  // The table's text and filter values, as the classic columns.
  const view=row=>({...row,status:LABELS[row.state],inclusion:row.state==='submitted'?row.ignored?'Ignorée':'Incluse':'',date:row.submitted_at?new Date(row.submitted_at*1000).toISOString():'',
    providers_text:row.providers.map(item=>item.name+' : '+score(row.scores[item.id])+(row.ignored_providers.includes(item.id)?' (ignorée)':'')).join(' · ')});
  const visible=()=>rows.filter(row=>state==='all'||row.state===state).map(view);
  const counts=()=>({all:rows.length,pending:rows.filter(row=>row.state==='pending').length,submitted:rows.filter(row=>row.state==='submitted').length});
  const member=row=>'<button type="button" class="table-contact-link team-evaluation-member" data-team-evaluation-open="'+row.id+'" data-admin-row-click-ignore>'+esc(row.member)+'<i class="fa-solid fa-folder-open team-evaluation-open-marker" aria-hidden="true"></i></button>';
  const edition=row=>row.edition_id?'<button type="button" class="table-contact-link team-evaluation-edition" data-team-evaluation-edition="'+row.edition_id+'" data-admin-row-click-ignore>'+esc(row.edition||'Édition #'+row.edition_id)+'</button>':esc(row.edition||'—');
  const badge=row=>'<span class="status-cell '+(row.state==='submitted'?'confirmed':'new')+'">'+LABELS[row.state]+'</span>';
  function actions(row){
    const off=pending.has(row.id)?' disabled aria-busy="true"':'';
    return '<div class="table-actions">'+(row.state==='pending'?'<button type="button" class="icon-button" data-team-evaluation-remind="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Rappel WhatsApp : '+row.member)+'" title="Rappel WhatsApp"'+off+'>'+whatsapp+'</button>':'')
      +(canModerate?'<button type="button" class="icon-button is-danger" data-team-evaluation-delete="'+row.id+'" data-admin-row-click-ignore aria-label="'+esc('Supprimer l’évaluation de '+row.member)+'" title="Supprimer l’évaluation"'+off+'>'+icon('trash')+'</button>':'')+'</div>';
  }
  function columns(){
    const column=(name,title,display=row=>esc(row[name]||'—'),extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
    const choice=(name,title,values,display,extra={})=>column(name,title,display,{filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))},...extra});
    // As the classic table, the actions column stays pinned on the right.
    return [
      column('id','ID',row=>String(row.id),{width:'90px'}),
      column('member','Membre',member,{className:'team-evaluation-wrap-cell'}),
      column('edition','Édition',edition,{className:'team-evaluation-wrap-cell',width:'200px'}),
      column('date','Date de réponse',row=>esc(day(row.submitted_at)),{filterConfig:{type:'date-range'},width:'140px'}),
      choice('status','Statut',['Remplie','En attente'],badge,{width:'120px'}),
      column('providers_text','Notes prestataires',undefined,{className:'team-evaluation-wrap-cell',width:'240px'}),
      choice('inclusion','Scores',['Incluse','Ignorée'],row=>row.inclusion?'<span class="status-cell '+(row.ignored?'unpaid':'confirmed')+'">'+row.inclusion+'</span>':'—',{width:'110px'}),
      column('delivery','WhatsApp',undefined,{className:'team-evaluation-wrap-cell'}),
      {data:'id',name:'actions',title:'Actions',className:'table-actions-cell table-actions-'+(canModerate?2:1),defaultContent:'',fixedRight:true,pinnable:false,toggleable:false,reorderable:false,resizable:false,filterable:false,orderable:false,searchable:false,render:(value,type,row)=>type==='display'?actions(row):''}
    ];
  }
  const pipeField=(key,caption,items)=>'<div class="crm-pipe-field" data-pipe-field="'+key+'" data-caption="'+caption+'"><button class="crm-pipe-trigger" popovertarget="team-evaluations-pipe-'+key+'" aria-expanded="false" aria-haspopup="menu"><span data-pipe-caption>'+caption+'</span>'+icon('chevron-down')+'</button><div class="crm-pipe-menu" id="team-evaluations-pipe-'+key+'" popover="auto" role="menu" aria-label="'+caption+'">'+items.map(([value,label])=>'<button role="menuitemradio" aria-checked="false" data-pipe-value="'+esc(value)+'"><span data-pipe-label>'+esc(label)+'</span><span data-pipe-count>—</span></button>').join('')+'</div></div>';
  root.innerHTML='<header class="list-header team-evaluations-list-header"><div class="team-evaluations-pipeline crm-pipe-bar" data-lead-pipeline="team-evaluations">'+pipeField('state','Statut',STATES)+'</div><div id="team-evaluations-table-tools" class="table-tools"></div><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="team-evaluations-load-error" role="alert" hidden></div><div class="data-block team-evaluations-data-block"><div id="team-evaluations-table-region" class="table-region"><div id="team-evaluations-datatable"></div></div><div id="team-evaluations-list" class="team-evaluations-list" tabindex="-1" hidden></div></div><footer id="team-evaluations-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.team-evaluations-list-header'),{expand:'.pane-expand',tools:'#team-evaluations-table-tools',quick:'.team-evaluations-pipeline'});
  window.PrototypeSkeleton.shapes.teamEvaluationsTable=()=>window.PrototypeSkeleton.table(columns().map(column=>column.title));
  window.PrototypeSkeleton.shapes.teamEvaluationsList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="team-evaluations-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:56%"></span><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:40%"></span></div><span class="skeleton-bar skeleton-control" style="width:44px"></span></div>').join('')+'</div>';
  function syncPipeline(){window.TriplanPipelineDropdown.set(q('[data-pipe-field="state"]'),state,loaded?counts():null);}
  function showError(error){const host=q('.team-evaluations-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Évaluations équipe indisponibles.')+'</span><button type="button" class="button" data-team-evaluations-retry>Réessayer</button>';}
  function highlight(){
    const keys=new Set(opened.map(String)),focused=String(selected);
    root.querySelectorAll('[data-team-evaluation-open],[data-team-evaluation-edition]').forEach(node=>{const key=node.dataset.teamEvaluationOpen?'team-evaluation:'+node.dataset.teamEvaluationOpen:'edition:'+node.dataset.teamEvaluationEdition;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll('tbody tr,.team-evaluations-list-row').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.is-open'));node.classList.toggle('is-selected',!!node.querySelector('[aria-current="true"]'));});
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucune évaluation',detail:filtered?'Aucun résultat ne correspond aux filtres.':state==='pending'?'Aucune évaluation en attente de réponse.':'Aucune évaluation dans ce statut.',action:null,glyph:'clipboard-check'});}
  function draw(){
    if(!wide&&table){const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();
      q('#team-evaluations-list').innerHTML=shown.length?shown.map(row=>'<article class="team-evaluations-list-row" data-id="'+row.id+'"><div class="team-evaluations-list-main"><strong>'+member(row)+'</strong><span class="team-evaluations-list-edition">'+edition(row)+'</span><span class="team-evaluations-list-meta">'+badge(row)+'<span>'+esc(row.state==='submitted'?'Réponse du '+day(row.submitted_at):'WhatsApp : '+row.delivery)+'</span></span>'+(row.providers_text?'<span class="team-evaluations-list-scores">'+esc(row.providers_text)+'</span>':'')+'</div><div class="team-evaluations-list-action">'+actions(row)+'</div></article>').join(''):emptyState();}
    highlight();
  }
  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',wide);q('#team-evaluations-table-region').hidden=!wide;q('#team-evaluations-list').hidden=wide;q('#team-evaluations-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}}
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-team-evaluations-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-team-evaluations-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-team-evaluations-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-team-evaluations-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  // Local data: the status choice and every change only swap the table's rows.
  function repaint(resetPaging=false){syncPipeline();if(!table)return;table.currentData=visible();const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(resetPaging);draw();}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active)return;
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-team-evaluations',mode:'local',tableId:'team-evaluations-workspace-table',hostSelector:'#team-evaluations-datatable',container:root,data:visible(),columnPrefsKey:'nextTeamEvaluationsCols',pageSizePrefsKey:'nextTeamEvaluationsPageSize',pageLength:20,rowIdPrefix:'team-evaluation-',localDataSort:true,selectable:false,columns:columns(),onRowClick:row=>open('team-evaluation',row.id),
      localDatatableOverrides:{language:{emptyTable:'Aucune évaluation',zeroRecords:'Aucune évaluation ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#team-evaluations-table-tools').append(chrome.toolbar);q('#team-evaluations-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});
    dt.on('draw.teamEvaluationsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#team-evaluations-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||pending.size||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.team-evaluations-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.team-evaluations-data-block'):q('#team-evaluations-list'),wide?(table?'table':'teamEvaluationsTable'):'teamEvaluationsList'):null;
    try{
      const next=await data.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const changed=JSON.stringify([next.rows,next.canModerate])!==signature;rows=next.rows;canModerate=next.canModerate;loaded=true;
      if(changed||!quiet||!table){signature=JSON.stringify([rows,canModerate]);if(!table){syncPipeline();await init();}else repaint();}else{syncPipeline();highlight();}
      // The open records follow the list (one request for both).
      api.listed?.(rows);
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal('Filtres des évaluations équipe',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function open(kind,id){Promise.resolve(kind==='edition'?api.openEdition(Number(id)):api.open(Number(id))).catch(error=>api.notice(error.message));}
  // A change answered while the list is on screen: the row's buttons stay disabled until the answer (table and compact list).
  function lock(id,busy){if(busy)pending.add(id);else pending.delete(id);root.querySelectorAll('[data-team-evaluation-remind="'+id+'"],[data-team-evaluation-delete="'+id+'"]').forEach(node=>{node.disabled=busy;if(busy)node.setAttribute('aria-busy','true');else node.removeAttribute('aria-busy');});}
  async function remind(button){
    const row=rows.find(item=>item.id===Number(button.dataset.teamEvaluationRemind));if(!row||row.state!=='pending'||pending.has(row.id))return;
    lock(row.id,true);
    // The application reads the list again after a send.
    try{await api.remind(row);}catch(error){api.notice(error.message);}finally{lock(row.id,false);}
  }
  // Asks first, then removes the row and closes its tab (the record's « Supprimer » does the same, then drops the row).
  async function remove(row){
    if(!row||!canModerate||pending.has(row.id))return false;
    if(!await window.CrmConfirm.open({title:'Supprimer cette évaluation ?',message:'Ses notes sortent des scores. Les demandes de blacklist sont conservées.',details:[{label:'Membre',value:row.member},{label:'Édition',value:row.edition||'—'}],confirmLabel:'Supprimer',danger:true}))return false;
    if(disposed||pending.has(row.id))return false;
    lock(row.id,true);
    try{await data.remove(row.id,row.version);rows=rows.filter(item=>item.id!==row.id);signature='';api.notice('Évaluation supprimée.');lock(row.id,false);repaint();api.removed?.(row.id);return true;}
    catch(error){lock(row.id,false);repaint();api.notice(error.message);if([404,409].includes(error.status)||error.uncertain)await reload();return false;}
  }
  // The root's choices are announced on the document; keep this page's choice from reloading the Leads workspace.
  root.addEventListener('triplan:pipeline-select',event=>{
    event.stopPropagation();const value=String(event.detail.value||'');
    if(event.detail.group==='state'){state=STATES.some(([key])=>key===value)?value:'all';repaint(true);}
  },{signal:events.signal});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-team-evaluation-open')){event.stopPropagation();open('team-evaluation',button.dataset.teamEvaluationOpen);}
    if(button.hasAttribute('data-team-evaluation-edition')){event.stopPropagation();open('edition',button.dataset.teamEvaluationEdition);}
    if(button.hasAttribute('data-team-evaluation-remind')){event.stopPropagation();void remind(button);}
    if(button.hasAttribute('data-team-evaluation-delete')){event.stopPropagation();void remove(rows.find(item=>item.id===Number(button.dataset.teamEvaluationDelete)));}
    if(button.hasAttribute('data-team-evaluations-retry'))void reload();
    if(button.hasAttribute('data-team-evaluations-zoom')&&table){zoom=button.dataset.teamEvaluationsZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.teamEvaluationsZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeTeamEvaluationsPage={
    mount(adapter){if(api)return;api=adapter;data=adapter.data||window.TriplanNextTeamEvaluations;removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();syncPipeline();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,
    // A record saved or read again replaces its row without a new request.
    update(row){if(!rows.some(item=>item.id===row.id))return;rows=rows.map(item=>item.id===row.id?{...row,canModerate}:item);signature='';repaint();},
    drop(id){if(!rows.some(item=>item.id===Number(id)))return;rows=rows.filter(item=>item.id!==Number(id));signature='';repaint();},
    selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    table:()=>table?.getDatatable(),hasPending:()=>pending.size>0,hasDraft:()=>false,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();}
  };
})();
