/* « Mes évaluations » (#649): the classic /CRM/my-evaluations list on the shared collection table. Same request as the
   classic page (my-evaluations-data.js): every row loads at once and the column filters, search, settings and export work
   locally on the anonymous projection. One column per question: the twelve standard ones, then each custom question
   found in the rows. A row opens its read-only record. Nothing on this page writes. */
(() => {
  'use strict';
  const root=document.querySelector('#my-evaluations-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;
  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  // The classic page's columns, in its order.
  const STANDARD=[['score_globale','Score global','rating'],['score_procedure','Score procédure','rating'],['notes_procedure','Notes procédure','text'],
    ['score_accompagnateur','Score accompagnateur','rating'],['notes_accompagnateur','Notes accompagnateur','text'],['score_transport','Score transport','rating'],
    ['score_accomodation','Score hébergement','rating'],['score_food','Score nourriture','rating'],['pros_trip','Points positifs du voyage','text'],
    ['cons_trip','Points négatifs du voyage','text'],['score_recommander','Score recommander','rating'],['futur_plans','Plans futurs','text']];
  const CUSTOM=/^question_[a-f0-9]{64}$/;
  let api,data,table,active=false,disposed=false,wide=false,rows=[],questions=[],signature='',layout='',loaded=false;
  let request,generation=0,fetching=false,releaseSkeleton,removeResize,selected=null,opened=[],zoom=100,shownEmpty=false;
  const events=new AbortController();
  function questionsOf(list){
    const found=new Map(STANDARD.map(([key,label,type])=>[key,{key,label,type}]));
    for(const row of list)for(const answer of row.answers)if(CUSTOM.test(answer.key)&&!found.has(answer.key))found.set(answer.key,{key:answer.key,label:answer.label,type:answer.type});
    return [...found.values()];
  }
  // The table's values: an allowed skip reads « Non applicable », never a score.
  const view=row=>{const values=new Map(row.answers.map(answer=>[answer.key,answer.not_applicable?'Non applicable':answer.value]));return {...row,...Object.fromEntries(questions.map(question=>[question.key,values.get(question.key)||'']))};};
  const scoreBadge=value=>value===''?'—':Number.isInteger(Number(value))&&Number(value)>=1&&Number(value)<=10?'<span class="evaluation-score-badge" data-tone="'+window.PrototypeMyEvaluations.tone(value)+'">'+esc(value)+'</span>':esc(value);
  const kpi=row=>'<span class="status-cell '+(row.ignored?'unpaid':'confirmed')+'">'+row.kpi_status+'</span>';
  const trip=row=>'<button type="button" class="table-contact-link my-evaluation-open" data-my-evaluation-open="'+esc(row.key)+'" data-admin-row-click-ignore>'+esc(row.trip)+'<i class="fa-solid fa-folder-open my-evaluation-open-marker" aria-hidden="true"></i></button>';
  function columns(){
    const column=(name,title,display=row=>esc(row[name]||'—'),extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi',placeholder:'Rechercher…'},render:(value,type,row)=>type==='display'?display(row):value??'',...extra});
    const choice=(name,title,values,display,extra={})=>column(name,title,display,{filterConfig:{type:'multi-select',options:values.map(value=>({value,label:value}))},...extra});
    return [
      column('trip','Voyage',trip,{className:'my-evaluations-wrap-cell',width:'200px'}),
      column('date_key','Date',row=>esc(row.date||'—'),{filterConfig:{type:'date-range'},width:'110px'}),
      choice('kpi_status','KPIs',['Incluse','Ignorée'],kpi,{width:'110px'}),
      choice('source_label','Origine',['CRM','Legacy'],undefined,{width:'100px'}),
      column('item_type_label','Type',undefined,{width:'140px'}),
      column('accompagnateurs','Accompagnateurs',undefined,{className:'my-evaluations-wrap-cell',width:'180px'}),
      ...questions.map(question=>question.type==='rating'
        ?choice(question.key,question.label,Array.from({length:10},(_,index)=>String(index+1)),row=>scoreBadge(row[question.key]),{width:'110px'})
        :column(question.key,question.label,row=>row[question.key]?'<span class="my-evaluations-text" title="'+esc(row[question.key])+'">'+esc(row[question.key])+'</span>':'—',{filterConfig:{type:'has-value'},orderable:false,className:'truncate-text',width:'220px'}))
    ];
  }
  root.innerHTML='<header class="list-header my-evaluations-list-header"><div id="my-evaluations-table-tools" class="table-tools"></div><button type="button" class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></header><div class="my-evaluations-load-error" role="alert" hidden></div><div class="data-block my-evaluations-data-block"><div id="my-evaluations-table-region" class="table-region"><div id="my-evaluations-datatable"></div></div><div id="my-evaluations-list" class="my-evaluations-list" tabindex="-1" hidden></div></div><footer id="my-evaluations-table-pagination"></footer>';
  window.PrototypeCollectionTable.arrangeToolbar(q('.my-evaluations-list-header'),{expand:'.pane-expand',tools:'#my-evaluations-table-tools'});
  window.PrototypeSkeleton.shapes.myEvaluationsTable=()=>window.PrototypeSkeleton.table(['Voyage','Date','KPIs','Origine','Type','Accompagnateurs','Score global']);
  window.PrototypeSkeleton.shapes.myEvaluationsList=()=>'<div class="skeleton-list">'+Array.from({length:5},()=>'<div class="my-evaluations-list-row"><div class="skeleton-stack"><span class="skeleton-bar" style="width:56%"></span><span class="skeleton-bar" style="width:36%"></span><span class="skeleton-bar" style="width:48%"></span></div><span class="skeleton-bar skeleton-control" style="width:36px"></span></div>').join('')+'</div>';
  function showError(error){const host=q('.my-evaluations-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Évaluations indisponibles.')+'</span><button type="button" class="button" data-my-evaluations-retry>Réessayer</button>';}
  function highlight(){
    const keys=new Set(opened.map(String)),focused=String(selected);
    root.querySelectorAll('[data-my-evaluation-open]').forEach(node=>{const key='my-evaluation:'+node.dataset.myEvaluationOpen;node.classList.toggle('is-open',keys.has(key));node.setAttribute('aria-current',String(key===focused));});
    root.querySelectorAll('tbody tr,.my-evaluations-list-row').forEach(node=>{node.classList.toggle('is-open',!!node.querySelector('.is-open'));node.classList.toggle('is-selected',!!node.querySelector('[aria-current="true"]'));});
  }
  function emptyState(){const dt=table?.getDatatable(),filtered=dt?.search()||Object.keys(dt?._triplanColFilters||{}).length;return window.PrototypeRecords.empty({title:'Aucune évaluation',detail:filtered?'Aucun résultat ne correspond aux filtres.':'Aucune évaluation disponible pour vos voyages.',action:null,glyph:'star'});}
  // No evaluation at all: the empty card replaces the wide table, whose centred message would sit off-screen.
  const blank=()=>loaded&&!rows.length;
  function draw(){
    if((!wide||blank())&&table){const shown=table.getDatatable().rows({search:'applied',order:'applied',page:'current'}).data().toArray();
      q('#my-evaluations-list').innerHTML=shown.length?shown.map(row=>'<article class="my-evaluations-list-row" data-key="'+esc(row.key)+'"><div class="my-evaluations-list-main"><strong>'+trip(row)+'</strong><span class="my-evaluations-list-meta">'+esc([row.date,row.source_label].filter(Boolean).join(' · '))+'</span><span class="my-evaluations-list-meta">'+kpi(row)+'</span></div><div class="my-evaluations-list-score" aria-label="Score global">'+scoreBadge(row.score_globale||'')+'</div></article>').join(''):emptyState();}
    highlight();
  }
  function resize(){
    if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,empty=blank(),changed=wide!==next||empty!==shownEmpty;wide=next;shownEmpty=empty;
    pane.classList.toggle('is-datatable',wide);q('#my-evaluations-table-region').hidden=!wide||empty;q('#my-evaluations-list').hidden=wide&&!empty;q('#my-evaluations-table-pagination').classList.toggle('is-list',!wide||empty);
    if(changed){if(wide&&!empty)table?.getDatatable().columns.adjust();else draw();}
  }
  function footer(chrome){
    const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}
    const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}
    chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});
    let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-my-evaluations-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-my-evaluations-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-my-evaluations-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}
    stepper.querySelector('[data-my-evaluations-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);
  }
  function teardown(){if(!table)return;const dt=table.getDatatable();dt?._triplanNextScrollbar?.destroy();table.destroy?.();table=null;q('#my-evaluations-table-tools').replaceChildren();q('#my-evaluations-table-pagination').replaceChildren();q('#my-evaluations-datatable').replaceChildren();}
  async function init(){
    await window.PrototypeCollectionTable.dependencies();if(disposed||!active)return;
    layout=JSON.stringify(questions.map(question=>question.key));
    table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-my-evaluations',mode:'local',tableId:'my-evaluations-workspace-table',hostSelector:'#my-evaluations-datatable',container:root,data:rows.map(view),columnPrefsKey:'nextMyEvaluationsCols',pageSizePrefsKey:'nextMyEvaluationsPageSize',pageLength:20,rowIdPrefix:'my-evaluation-',localDataSort:true,selectable:false,columns:columns(),
      onRowClick:row=>open(row.key),localDatatableOverrides:{language:{emptyTable:'Aucune évaluation disponible pour vos voyages.',zeroRecords:'Aucune évaluation ne correspond aux filtres'}}});
    const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);q('#my-evaluations-table-tools').append(chrome.toolbar);q('#my-evaluations-table-pagination').append(chrome.footer);
    window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});
    chrome.toolbar.querySelector('.crm-table-filter-toggle')?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});
    root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&table&&footer(chrome)),{signal:events.signal});
    dt.on('draw.myEvaluationsPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#my-evaluations-table-region'),{empty:emptyState});window.PrototypeControls.enhance(root);draw();
  }
  function repaint(){if(!table)return;table.currentData=rows.map(view);const dt=table.getDatatable();dt._triplanLocalSourceData=table.currentData;dt._triplanLocalReload(false);draw();}
  function invalidate(){generation++;request?.abort();releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');}
  async function reload({quiet=false}={}){
    const focused=document.activeElement,interacting=focused&&root.contains(focused)&&focused.matches('input,select,textarea')||root.querySelector('[aria-expanded="true"]')||document.querySelector('#modal[open],dialog.crm-confirm[open]');
    if(!active||disposed||quiet&&(fetching||interacting))return false;
    invalidate();const ticket=generation;request=new AbortController();fetching=true;root.setAttribute('aria-busy','true');q('.my-evaluations-load-error').hidden=true;
    releaseSkeleton=!quiet?window.PrototypeSkeleton.show(wide?table?.getDatatable()._triplanTableElement||q('.my-evaluations-data-block'):q('#my-evaluations-list'),wide?(table?'table':'myEvaluationsTable'):'myEvaluationsList'):null;
    try{
      const next=await data.list({signal:request.signal});if(ticket!==generation||!active||disposed)return false;
      const changed=JSON.stringify(next.rows)!==signature;rows=next.rows;questions=questionsOf(rows);loaded=true;
      // A new custom question adds a column: the table is built again with it.
      if(table&&JSON.stringify(questions.map(question=>question.key))!==layout)teardown();
      if(changed||!quiet||!table){signature=JSON.stringify(rows);if(!table)await init();else repaint();}else highlight();
      // The open records follow the list: one no longer listed (assignment removed) closes.
      api.listed?.(rows);
      return true;
    }catch(error){if(ticket===generation&&error.name!=='AbortError')showError(error);return false;}
    finally{if(ticket===generation){releaseSkeleton?.();releaseSkeleton=null;fetching=false;root.removeAttribute('aria-busy');resize();}}
  }
  function filters(openModal=body=>api.modal('Filtres de mes évaluations',body)){if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}
  function open(key){Promise.resolve(api.open(String(key))).catch(error=>api.notice(error.message));}
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-my-evaluation-open')){event.stopPropagation();open(button.dataset.myEvaluationOpen);}
    if(button.hasAttribute('data-my-evaluations-retry'))void reload();
    if(button.hasAttribute('data-my-evaluations-zoom')&&table){zoom=button.dataset.myEvaluationsZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.myEvaluationsZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}
  },{signal:events.signal});
  window.PrototypeMyEvaluationsPage={
    mount(adapter){if(api)return;api=adapter;data=adapter.data||window.TriplanNextMyEvaluations;removeResize=window.PrototypeLayout.onResize(resize);},
    async activate(){active=true;resize();return reload();},deactivate(){active=false;invalidate();return true;},reload,invalidate,filters,
    loaded:()=>loaded,
    selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},
    table:()=>table?.getDatatable(),hasPending:()=>false,hasDraft:()=>false,
    destroy(){disposed=true;active=false;invalidate();events.abort();removeResize?.();window.PrototypeControls.release(root);teardown();}
  };
})();
