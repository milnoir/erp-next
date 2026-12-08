/* Evaluation collection and edition-scoped reports, backed by the production services. */

(() => {

  'use strict';

  const root=document.querySelector('#evaluations-page'),pane=document.querySelector('.list-pane');if(!root||!pane)return;

  const q=selector=>root.querySelector(selector),esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>',percent=(n,d)=>d?Math.round(100*n/d)+' %':'—';

  const scoreNames={score_globale:'Évaluation globale',score_procedure:'Procédure de réservation',score_accompagnateur:'Accompagnateur',score_transport:'Transport',score_accomodation:'Hébergement',score_food:'Nourriture',score_recommander:'Recommandation'};

  const noteNames={notes_procedure:'Note sur la réservation',notes_accompagnateur:'Note sur l’accompagnateur',pros_trip:'Points forts',cons_trip:'Améliorations',futur_plans:'Destinations souhaitées'};

  const filterNames={year:'Années',month:'Mois',guide:'Accompagnateurs',destination:'Destinations',edition:'Éditions'},filterKeys=Object.keys(filterNames),months=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

  const initialFilters=()=>({source:'all',...Object.fromEntries(filterKeys.map(key=>[key,[]]))});

  const reportStates={kpis:initialFilters(),guides:initialFilters()},reports={},catalogs={};

  const guideSort={key:null,direction:'desc'},scoreHelp='Borne basse de l’intervalle Wilson à 95 % : notes 9–10 et nombre de réponses. Plus prudent avec peu de réponses ; le CSAT reste inchangé.';

  let api,table,initializing,active=false,disposed=false,view='table',wide=false,rows=[],selected=null,opened=[],request,reportRequest,generation=0,reportGeneration=0,fetching=false,reportLoading=false,releaseLoading,removeResize,selectionObserver,zoom=100,chart,annualData,chartLoad,optionTask;

  const events=new AbortController();

  const badge=row=>'<span class="status-cell '+(row.ignored?'unpaid':'confirmed')+'">'+(row.ignored?'Ignorée':'Incluse')+'</span>';

  const score=value=>!Number.isInteger(Number(value))||Number(value)<1||Number(value)>10?'—':'<span class="evaluation-score-badge" data-tone="'+(Number(value)<=4?'bad':Number(value)<=7?'mid':'good')+'">'+esc(value)+'</span>';

  const remoteOptions=key=>async()=>{optionTask ||=api.options().catch(error=>{optionTask=null;throw error;});return (await optionTask)[key]||[];};

  function schema(){

    const text=(name,title,extra={})=>({data:name,name,title,defaultContent:'',filterable:true,filterConfig:{type:'text-multi'},render:(value,type)=>type==='display'?esc(value==null||value===''?'—':value):value??'',...extra});

    const multi=(name,title,choices)=>text(name,title,{filterConfig:{type:'multi-select',options:choices}});

    const rating=name=>multi(name,scoreNames[name],Array.from({length:10},(_,i)=>({value:String(i+1),label:String(i+1)})));

    return [multi('kpi_status','KPI',[{value:'Incluse',label:'Incluse',color:'#247b5e'},{value:'Ignorée',label:'Ignorée',color:'#a76b18'}]),multi('source_label','Origine',[{value:'CRM',label:'CRM'},{value:'Legacy',label:'Legacy'}]),text('id','ID'),multi('item_type_label','Type',['Voyages de groupe','Activités','YouVIP','Produits','Team Building','Équipe terrain'].map(value=>({value,label:value}))),text('destination','Destination / Article',{filterConfig:{type:'multi-select',options:remoteOptions('destinations')}}),text('date','Date',{filterConfig:{type:'date-range'}}),text('full_name','Nom complet',{filterConfig:{type:'name-multi'},render:(value,type,row)=>type==='display'?'<button type="button" class="table-contact-link" data-evaluation-open="'+Number(row.id)+'" data-admin-row-click-ignore>'+esc(value||'Évaluation #'+row.id)+'<i class="fa-solid fa-folder-open evaluation-open-marker" aria-hidden="true"></i></button>':value}),text('accompagnateurs','Accompagnateurs',{filterConfig:{type:'multi-select',options:remoteOptions('accompagnateurs')}}),rating('score_globale'),rating('score_procedure'),text('notes_procedure',noteNames.notes_procedure,{filterConfig:{type:'has-value'}}),rating('score_accompagnateur'),text('notes_accompagnateur',noteNames.notes_accompagnateur,{filterConfig:{type:'has-value'}}),rating('score_transport'),rating('score_accomodation'),rating('score_food'),text('pros_trip',noteNames.pros_trip,{filterConfig:{type:'has-value'}}),text('cons_trip',noteNames.cons_trip,{filterConfig:{type:'has-value'}}),rating('score_recommander'),text('futur_plans',noteNames.futur_plans,{filterConfig:{type:'has-value'}})].map(column=>column.name==='kpi_status'?{...column,render:(value,type,row)=>type==='display'?badge(row):value}:column.name in scoreNames?{...column,render:(value,type)=>type==='display'?score(value):value}:column);

  }

  window.PrototypeSkeleton.shapes.evaluationTable=()=>window.PrototypeSkeleton.table(schema().map(column=>column.title));

  window.PrototypeSkeleton.shapes.evaluationList=()=>'<div class="skeleton-list">'+Array.from({length:6},()=>'<div class="evaluation-list-row"><span class="skeleton-bar skeleton-control" style="width:18px"></span><div class="skeleton-stack"><span class="skeleton-bar" style="width:72%"></span><span class="skeleton-bar" style="width:48%"></span><span class="skeleton-bar" style="width:86%"></span></div><span class="skeleton-bar skeleton-control" style="width:40px"></span></div>').join('')+'</div>';

  window.PrototypeSkeleton.shapes.evaluationReport=({guides=false}={})=>{
    const bar=(width='70%')=>'<span class="skeleton-bar" style="width:'+width+'"></span>';
    const metrics=guides?['Évaluations','Éditions','Legacy']:['Évaluations','Éditions','Voyageurs','Taux de réponse','Legacy'];
    const headers=[guides?'Accompagnateur':'Critère',...Array.from({length:10},(_,index)=>String(index+1)),'Réponses','CSAT',guides?'Score':'Non applicable'];
    return '<div class="evaluation-kpis">'+metrics.map(label=>'<section class="card"><span>'+label+'</span>'+bar('48%')+'</section>').join('')+'</div><section class="card"><div class="card-heading"><h3>'+(guides?'Notes par accompagnateur':'Satisfaction')+'</h3></div><div class="evaluation-matrix-scroll"><table class="evaluation-matrix"><thead><tr>'+headers.map(label=>'<th scope="col">'+label+'</th>').join('')+'</tr></thead><tbody>'+Array.from({length:guides?5:7},()=>'<tr><th scope="row">'+bar('84%')+'</th>'+headers.slice(1).map(()=>'<td>'+bar()+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>';
  };

  root.innerHTML='<header class="list-header evaluation-list-header">'+window.PrototypeSegments.html('Vue des évaluations',[['table','Tableau'],['kpis','KPIs'],['guides','Accompagnateurs']],'table',{attribute:'data-evaluation-view',controlled:true})+'<div class="evaluation-collection-tools"><div id="evaluation-table-tools" class="table-tools"></div><button class="pane-expand" data-action="view" aria-label="Agrandir la liste" title="Agrandir la liste">'+icon('expand')+'<span>Agrandir</span></button></div></header><div class="selection-bar evaluation-selection" hidden><span role="status"></span><button type="button" data-evaluation-open-selection>Ouvrir</button><button type="button" data-evaluation-clear-selection aria-label="Effacer la sélection">'+icon('xmark')+'</button></div><div class="evaluation-load-error" role="alert" hidden></div><div class="data-block evaluation-data-block"><div id="evaluation-table-region" class="table-region"><div id="evaluation-datatable"></div></div><div id="evaluation-list" class="evaluation-list" tabindex="-1" hidden></div></div><footer id="evaluation-table-pagination"></footer><section class="evaluation-report" hidden><div class="evaluation-report-filters"></div><div class="evaluation-report-results"></div></section>';

  window.PrototypeCollectionTable.arrangeToolbar(q('.evaluation-list-header'),{expand:'.pane-expand',tools:'#evaluation-table-tools',quick:'.crm-segments'});

  function showError(error){const host=q('.evaluation-load-error');host.hidden=false;host.innerHTML='<span>'+esc(error.message||'Évaluations indisponibles.')+'</span><button type="button" class="button" data-evaluation-retry>Réessayer</button>';}

  function selection(){const ids=table?.getDatatable()._triplanSelectedIds||new Set(),bar=q('.evaluation-selection');bar.querySelector('span').textContent=ids.size+' sélectionnée'+(ids.size>1?'s':'');window.PrototypeCollectionTable.selection(bar,view==='table'?ids.size:0);q('#evaluation-list').querySelectorAll('[data-evaluation-select]').forEach(input=>{input.checked=ids.has(String(input.dataset.evaluationSelect));});}

  function highlight(){const ids=new Set(opened),focused=String(selected);q('#evaluation-table-region').querySelectorAll('tbody tr').forEach(node=>{const row=table?.getDatatable().row(node).data();if(!row)return;node.classList.toggle('is-open',ids.has('evaluation:'+row.id));node.classList.toggle('is-selected',focused==='evaluation:'+row.id);node.setAttribute('aria-current',String(focused==='evaluation:'+row.id));node.tabIndex=0;});q('#evaluation-list').querySelectorAll('.evaluation-list-row').forEach(node=>{node.classList.toggle('is-open',ids.has('evaluation:'+node.dataset.id));node.classList.toggle('is-selected',focused==='evaluation:'+node.dataset.id);node.setAttribute('aria-current',String(focused==='evaluation:'+node.dataset.id));});}

  function draw(){if(!wide)q('#evaluation-list').innerHTML=rows.length?rows.map(row=>'<article class="evaluation-list-row" data-id="'+Number(row.id)+'"><label><span class="sr-only">Sélectionner '+esc(row.full_name)+'</span><input type="checkbox" data-evaluation-select="'+Number(row.id)+'"></label><button type="button" class="evaluation-list-open" data-evaluation-open="'+Number(row.id)+'"><strong>'+esc(row.full_name||'Évaluation #'+row.id)+'<i class="fa-solid fa-folder-open evaluation-open-marker" aria-hidden="true"></i></strong><span>'+esc(row.destination||row.item_type_label||'—')+'</span><span>'+esc(row.date||'—')+' · #'+Number(row.id)+'</span></button><div class="evaluation-list-score">'+badge(row)+score(row.score_globale)+'</div></article>').join(''):window.PrototypeRecords.empty({title:'Aucune évaluation',detail:'Aucune évaluation ne correspond à ces filtres.',action:null,glyph:'star'});highlight();selection();}

  function resize(){if(!active)return;const next=pane.clientWidth>=620&&innerWidth>=768,changed=wide!==next;wide=next;pane.classList.toggle('is-datatable',view==='table'&&wide);q('#evaluation-table-region').hidden=!wide;q('#evaluation-list').hidden=wide;q('#evaluation-table-pagination').classList.toggle('is-list',!wide);if(changed){if(wide)table?.getDatatable().columns.adjust();else draw();}chart?.resize();}

  function footer(chrome){const display=chrome.menu.querySelector('.crm-table-display-settings');if(display){const previous=chrome.footer.querySelector('.crm-table-display-settings');if(previous){window.PrototypeControls.release(previous);previous.remove();}chrome.footer.prepend(display);}const old=chrome.footer.querySelector('.crm-table-zoom-setting');if(old){window.PrototypeControls.release(old);old.remove();}chrome.footer.querySelector(`select[aria-label="${CrmNextI18n.t('Lignes par page')}"]`)?.closest('label').childNodes.forEach(node=>{if(node.nodeType===3)node.textContent='';});let stepper=chrome.footer.querySelector('.table-zoom');if(!stepper){stepper=document.createElement('div');stepper.className='table-zoom';stepper.setAttribute('role','group');stepper.setAttribute('aria-label','Zoom du tableau');stepper.innerHTML='<button type="button" data-evaluation-zoom="-5" aria-label="Réduire le zoom de 5 %">'+icon('minus')+'</button><button type="button" data-evaluation-zoom="reset" aria-label="Rétablir le zoom à 100 %"></button><button type="button" data-evaluation-zoom="5" aria-label="Augmenter le zoom de 5 %">'+icon('plus')+'</button>';chrome.footer.querySelector('.crm-table-display-settings')?.append(stepper);}stepper.querySelector('[data-evaluation-zoom="reset"]').textContent=zoom+' %';stepper.firstElementChild.disabled=zoom<=50;stepper.lastElementChild.disabled=zoom>=150;window.PrototypeControls.enhance(chrome.footer);}

  async function loadRemote(input,callback){

    const ticket=++generation;request?.abort();request=new AbortController();fetching=true;await Promise.resolve();if(!active||disposed)return;

    const dt=table?.getDatatable();releaseLoading?.();const clear=window.PrototypeSkeleton.show(wide?q('#evaluation-table-region'):q('#evaluation-list'),wide?'table':'evaluationList');releaseLoading=clear;q('.evaluation-load-error').hidden=true;

    if(dt){dt._triplanLastLoadFailed=true;dt._triplanFilterPayload=null;}

    try{const result=await api.list({start:input.start||0,length:input.length||20,search:input.search?.value||'',filters:structuredClone(dt?._triplanColFilters||{}),sort:{...(dt?._triplanSortState||{})},signal:request.signal});if(ticket!==generation||!active||disposed)return;rows=result.rows;if(dt){dt._triplanLastLoadFailed=false;dt._triplanFilterPayload={action:'get_evaluations',datatable_mode:1,...result.requestPayload};}callback({draw:input.draw,data:rows,recordsTotal:result.total,recordsFiltered:result.filtered});draw();}

    catch(error){if(ticket!==generation||error.name==='AbortError')return;showError(error);rows=[];callback({draw:input.draw,data:[],recordsTotal:0,recordsFiltered:0});draw();}

    finally{clear();if(ticket===generation){fetching=false;releaseLoading=null;}}

  }

  async function init(){await window.PrototypeCollectionTable.dependencies();if(disposed)return;table=window.TriplanAdminDatatableFramework.mount({key:'crm-next-evaluations',mode:'server',tableId:'evaluations-workspace-table',hostSelector:'#evaluation-datatable',container:root,columnPrefsKey:'nextEvaluationsCols',pageSizePrefsKey:'nextEvaluationsPageSize',pageLength:20,rowIdPrefix:'evaluation-',selectable:true,serverSort:true,columns:schema(),serverDatatableOverrides:{ajax:loadRemote,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null},language:{emptyTable:'Aucune évaluation disponible',zeroRecords:'Aucune évaluation ne correspond aux filtres'}},onRowClick:row=>open(row.id),afterMount:(dt,element)=>{element.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('tbody tr'))open(dt.row(event.target).data().id);},{signal:events.signal});}});const dt=table.getDatatable(),chrome=window.TriplanDatatableChrome.mount(dt);window.PrototypeCollectionTable.copyIds?.(dt._triplanTableElement);dt._triplanTableElement.addEventListener('keydown',event=>{if(!event.defaultPrevented&&!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('tbody tr')){event.preventDefault();open(dt.row(event.target).data().id);}},{signal:events.signal});dt._triplanLocalReload=reset=>dt.ajax.reload(null,reset);q('#evaluation-table-tools').append(chrome.toolbar);q('#evaluation-table-pagination').append(chrome.footer);window.PrototypeCollectionTable.toolbar(chrome);window.PrototypeCollectionTable.capabilities(dt,{export:true});chrome.toolbar.querySelector('.crm-table-filter-toggle').addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();filters();},{capture:true,signal:events.signal});root.addEventListener('crm-table-settings',()=>queueMicrotask(()=>!disposed&&footer(chrome)),{signal:events.signal});dt.on('draw.evaluationPage',()=>{footer(chrome);draw();});footer(chrome);window.PrototypeCollectionTable.zoom(dt,zoom);window.PrototypeTableReorder.mount(dt,root);window.PrototypeCollectionTable.scrollbar(dt,q('#evaluation-table-region'));selectionObserver=new MutationObserver(selection);selectionObserver.observe(root,{attributes:true,attributeFilter:['data-selected-count']});window.PrototypeControls.enhance(root);window.PrototypeSegments.mount(root);}

  function filterOptions(catalog,state,key){const map=new Map();for(const row of catalog){if(!filterKeys.every(other=>other===key||!state[other].length||(other==='guide'?row.guide||[]:[row[other]]).some(value=>state[other].includes(String(value)))))continue;for(const raw of key==='guide'?row.guide||[]:[row[key]]){const value=String(raw),label=key==='guide'?row.guide_labels?.[value]||'Accompagnateur #'+value:key==='month'?months[Number(value)-1]:row[key+'_label']||value;map.set(value,{value,label});}}const list=[...map.values()];if(key==='year')list.sort((a,b)=>Number(b.value)-Number(a.value));if(key==='month')list.sort((a,b)=>Number(a.value)-Number(b.value));if(['guide','destination'].includes(key))list.sort((a,b)=>a.label.localeCompare(b.label,'fr'));return list;}

  function period(state,current){if(!state.year.length&&!state.month.length)return 'all';if(current&&state.year.length===1&&state.year[0]===String(current.year)){if(!state.month.length)return 'year';if(state.month.length===1&&Number(state.month[0])===Number(current.month))return 'month';}return '';}

  function reportFilters(){
    const host=q('.evaluation-report-filters'),openState=window.PrototypeControls.capture(host),focused=document.activeElement?.closest('[data-evaluation-period]')?.dataset.evaluationPeriod,state=reportStates[view],current=reports[view]?.current_period,count=filterKeys.filter(key=>state[key].length).length,activePeriod=period(state,current);
    window.PrototypeControls.release(host);
    host.innerHTML='<button type="button" class="collection-filter-button crm-table-filter-toggle" data-evaluation-report-open aria-label="Filtres personnalisés" title="Filtres personnalisés">'+icon('filter')+'<span>Filtres</span><span class="crm-table-filter-count" '+(!count?'hidden':'')+'>'+count+'</span></button><label><span class="sr-only">Origine</span><select name="evaluation-source" data-evaluation-report-filter="source" aria-label="Origine">'+[['all','Toutes les origines'],['crm','CRM'],['legacy','Legacy']].map(([value,label])=>'<option value="'+value+'" '+(state.source===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="evaluation-period-shortcuts" role="group" aria-label="Période">'+[['all','Toutes dates'],['month','Ce mois'],['year','Cette année']].map(([value,label])=>'<button type="button" class="button" data-evaluation-period="'+value+'" aria-pressed="'+(activePeriod===value)+'" '+(!current&&value!=='all'?'disabled':'')+'>'+label+'</button>').join('')+'</div><button type="button" class="icon-button" data-evaluation-report-reset aria-label="Réinitialiser tous les filtres" title="Réinitialiser" '+(!count&&state.source==='all'?'hidden':'')+'>'+icon('filter-circle-xmark')+'</button>';
    window.PrototypeControls.enhance(host);window.PrototypeControls.restore(host,openState);if(focused)host.querySelector('[data-evaluation-period="'+focused+'"]')?.focus({preventScroll:true});
  }

  function reportFilterWizard(openModal){
    const target=view,body=document.createElement('div'),catalog=catalogs[target]||[];
    let draft=structuredClone(reportStates[target]),key=null,control;
    body.className='list-filter-sheet';
    body.innerHTML='<label class="filter-find">'+icon('magnifying-glass')+'<input type="search" aria-label="Rechercher un filtre" placeholder="Rechercher un filtre…"></label><div class="filter-workbench"><nav class="filter-categories" aria-label="Champs à filtrer"></nav><div class="filter-editor"><section class="filter-field-panel"><div class="filter-field-heading"><h3></h3><button type="button" class="text-button" data-evaluation-field-clear>Effacer</button></div><div class="filter-field-control"></div></section></div></div><footer class="filter-footer"><span class="filter-summary" role="status"></span><div><button type="button" class="button" data-filter-reset>Tout effacer</button><button type="button" class="button primary" data-filter-apply>Appliquer</button></div></footer>';
    const nav=body.querySelector('nav'),field=body.querySelector('.filter-field-control');
    // The shared multi-select resolves its options in a microtask. Only read after
    // user input, so a fast category switch cannot erase still-loading selections.
    const read=()=>{if(key&&control)draft[key]=control.getValue()?.values?.map(String)||[];};
    const refresh=()=>{const count=filterKeys.filter(name=>draft[name].length).length;body.querySelector('.filter-summary').textContent=count?count+' filtre'+(count>1?'s':'')+' sélectionné'+(count>1?'s':''):'Aucun filtre';nav.querySelectorAll('[data-evaluation-facet]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.evaluationFacet===key));button.querySelector('.filter-active-dot').hidden=!draft[button.dataset.evaluationFacet].length;});};
    const render=name=>{
      control?.close?.();window.PrototypeControls.release(field);field.replaceChildren();key=name;
      body.querySelector('h3').textContent=filterNames[key];body.querySelector('[data-evaluation-field-clear]').setAttribute('aria-label','Effacer le filtre '+filterNames[key]);
      const options=filterOptions(catalog,draft,key),present=new Set(options.map(option=>option.value)),labels=new Map(filterOptions(catalog,initialFilters(),key).map(option=>[option.value,option.label]));
      for(const value of draft[key])if(!present.has(value))options.push({value,label:labels.get(value)||value});
      const config={type:'multi-select',options,label:filterNames[key]};
      control=window.createAdminDatatableColumnFilterControl(field,{type:'multi-select',values:draft[key]},config,{columnKey:'evaluation-report-'+key,filterConfig:config});
      window.PrototypeControls.enhance(field);refresh();
    };
    for(const name of filterKeys){const button=document.createElement('button');button.type='button';button.dataset.evaluationFacet=name;button.innerHTML='<span>'+filterNames[name]+'</span><span class="filter-active-dot" hidden aria-label="Filtre actif"></span>'+icon('chevron-right');button.onclick=()=>render(name);nav.append(button);}
    const empty=document.createElement('p');empty.className='filter-no-match';empty.textContent='Aucun champ correspondant';empty.hidden=true;nav.append(empty);
    body.querySelector('.filter-find input').addEventListener('input',event=>{nav.querySelectorAll('button').forEach(button=>button.hidden=!button.textContent.toLocaleLowerCase('fr').includes(event.target.value.toLocaleLowerCase('fr')));empty.hidden=[...nav.querySelectorAll('button')].some(button=>!button.hidden);});
    field.addEventListener('change',()=>{read();refresh();});
    body.querySelector('[data-evaluation-field-clear]').onclick=()=>{draft[key]=[];render(key);};
    body.querySelector('[data-filter-reset]').onclick=()=>{for(const name of filterKeys)draft[name]=[];render(key);};
    body.querySelector('[data-filter-apply]').onclick=()=>{reportStates[target]=structuredClone(draft);document.querySelector('#modal').close();if(view===target&&active){reportFilters();void loadReport();}};
    openModal(body);const modal=document.querySelector('#modal');modal.classList.add('filters-dialog');modal.addEventListener('close',()=>{control?.close?.();window.PrototypeControls.release(body);modal.classList.remove('filters-dialog');},{once:true});render(filterKeys.find(name=>draft[name].length)||'year');
  }

  function guideValue(item,key){const counts=Array.from({length:10},(_,i)=>Number(item.scores?.[i+1])||0),total=counts.reduce((a,b)=>a+b,0);if(key==='responses')return total;if(key==='csat')return total?(counts[8]+counts[9])/total:null;if(key==='score')return total&&Number.isFinite(item.confidence_score)?item.confidence_score:null;return counts[Number(key)-1];}

  function sortedGuides(items){if(!guideSort.key)return items;return items.map((item,index)=>({item,index,value:guideValue(item,guideSort.key)})).sort((a,b)=>a.value==null?(b.value==null?a.index-b.index:1):b.value==null?-1:(guideSort.direction==='asc'?a.value-b.value:b.value-a.value)||a.index-b.index).map(entry=>entry.item);}

  function matrix(items,{guides=false}={}){
    const heading=(key,label)=>!guides?'<th scope="col">'+label+'</th>':'<th scope="col" aria-sort="'+(guideSort.key===key?(guideSort.direction==='asc'?'ascending':'descending'):'none')+'"><button type="button" data-evaluation-guide-sort="'+key+'" '+(key==='score'?'title="'+esc(scoreHelp)+'" aria-describedby="evaluation-score-help"':'')+'>'+label+icon(guideSort.key===key?(guideSort.direction==='asc'?'arrow-up':'arrow-down'):'sort')+'</button></th>';
    return '<div class="evaluation-matrix-scroll" tabindex="0" role="region" aria-label="'+(guides?'Notes par accompagnateur':'Répartition des notes')+'"><table class="evaluation-matrix"><thead><tr><th scope="col">'+(guides?'Accompagnateur':'Critère')+'</th>'+Array.from({length:10},(_,i)=>heading(String(i+1),String(i+1))).join('')+heading('responses','Réponses')+heading('csat','CSAT')+(guides?heading('score','Score'):'<th scope="col">Non applicable</th>')+'</tr></thead><tbody>'+(guides?sortedGuides(items):items).map(item=>{const counts=Array.from({length:10},(_,i)=>Number(item.scores?.[i+1])||0),total=counts.reduce((a,b)=>a+b,0),max=Math.max(...counts),confidence=guideValue(item,'score');return '<tr><th scope="row">'+esc(item.label)+'</th>'+counts.map((count,i)=>'<td data-tone="'+(i<4?'bad':i<7?'mid':'good')+'" class="'+(count?'has-count':'')+'" style="--evaluation-weight:'+(max?count/max:0)+'">'+count+'</td>').join('')+'<td>'+total+'</td><td>'+percent(counts[8]+counts[9],total)+'</td>'+(guides?'<td class="evaluation-confidence-score">'+(confidence==null?'—':confidence.toLocaleString('fr-FR',{minimumFractionDigits:1,maximumFractionDigits:1})+' %')+'</td>':'<td>'+Number(item.not_applicable_count||0)+'</td>')+'</tr>';}).join('')+'</tbody></table></div>';
  }

  function reportResults(data){const host=q('.evaluation-report-results');chart?.destroy();chart=null;const guide=view==='guides',counts=[['Évaluations',data.evaluations_count],['Éditions',data.edition_count],['Legacy',data.legacy_count]];if(!guide)counts.splice(2,0,['Voyageurs',data.leads_count],['Taux de réponse',data.completion_rate==null?'—':data.completion_rate+' %']);host.innerHTML='<div class="evaluation-kpis">'+counts.map(([label,value])=>'<section class="card"><span>'+label+'</span><strong>'+esc(value??'—')+'</strong></section>').join('')+'</div>';

    if(guide){host.insertAdjacentHTML('beforeend','<section class="card"><div class="card-heading"><h3>Notes par accompagnateur</h3></div>'+(data.guides?.length?matrix(data.guides,{guides:true}):'<p class="muted">Aucune note pour cette sélection.</p>')+'<p id="evaluation-score-help" class="sr-only">'+scoreHelp+'</p><p class="evaluation-report-footnote">'+Number(data.unassigned_count||0)+' réponse(s) sans accompagnateur · '+Number(data.shared_guide_count||0)+' réponse(s) avec plusieurs accompagnateurs</p></section>');return;}

    const items=Array.isArray(data.questions)?data.questions:Object.entries(scoreNames).map(([id,label],index)=>({id,label,scores:data.csat?.['qst_'+(index+1)]||{}}));const recommendation=items.find(item=>item.id==='score_recommander'),scores=recommendation?.scores||data.csat?.qst_7||{},total=Object.values(scores).reduce((a,b)=>a+Number(b||0),0),promoters=Number(scores[9]||0)+Number(scores[10]||0),passives=Number(scores[7]||0)+Number(scores[8]||0),detractors=Array.from({length:6},(_,i)=>Number(scores[i+1]||0)).reduce((a,b)=>a+b,0);

    host.insertAdjacentHTML('beforeend','<section class="card"><div class="card-heading"><h3>Satisfaction</h3></div>'+matrix(items)+'<p class="evaluation-report-footnote">CSAT : notes 9 et 10 parmi les réponses notées. Les réponses « non applicable » sont exclues.</p></section><section class="card"><div class="card-heading"><h3>Recommandation</h3></div><dl class="evaluation-nps">'+[['Promoteurs',percent(promoters,total),'promoters'],['Passifs',percent(passives,total),'passives'],['Détracteurs',percent(detractors,total),'detractors'],['NPS',percent(promoters-detractors,total),'nps']].map(([label,value,tone])=>'<div data-tone="'+tone+'"><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl></section><section class="card evaluation-annual"><div class="card-heading"><h3>Taux de réponse · année en cours</h3></div><div data-evaluation-annual></div></section>');void annual();

  }

  const reduced=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;

  function chartOptions(){

    const style=getComputedStyle(document.documentElement),muted=style.getPropertyValue('--muted').trim()||'#586a78',border=style.getPropertyValue('--border').trim()||'#dce5eb',surface=style.getPropertyValue('--surface').trim()||'#fff',text=style.getPropertyValue('--text').trim()||'#182f42';

    const enabled=!reduced?.matches&&window.PrototypeMotion?.enabled();

    return {

      responsive:true,maintainAspectRatio:false,locale:'fr-FR',animation:enabled?{duration:180,easing:'easeOutQuart'}:false,

      transitions:{active:{animation:{duration:enabled?160:0}},resize:{animation:{duration:0}}},

      plugins:{legend:{display:false},tooltip:{backgroundColor:surface,titleColor:text,bodyColor:text,borderColor:border,borderWidth:1}},

      scales:{

        y:{beginAtZero:true,border:{display:false},grid:{color:border},ticks:{color:muted,callback:value=>value+' %',font:{family:'Inter',size:11}}},

        x:{border:{display:false},grid:{display:false},ticks:{color:muted,maxRotation:0,font:{family:'Inter',size:11}}}

      }

    };

  }

  function settleChart(){if(chart?.options?.animation){chart.stop();chart.options.animation=false;chart.options.transitions.active.animation.duration=0;chart.update('none');}}

  document.addEventListener('keydown',settleChart,{signal:events.signal});reduced?.addEventListener?.('change',settleChart,{signal:events.signal});

  document.addEventListener('crm:theme-change',()=>{if(!chart)return;chart.options=chartOptions();chart.options.animation=false;const color=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#2fb5c0';chart.data.datasets[0].backgroundColor=color;chart.data.datasets[0].borderColor=color;chart.update('none');},{signal:events.signal});

  async function annual(){const host=q('[data-evaluation-annual]');if(!host)return;try{annualData ||=await api.annual();if(!active||view!=='kpis'||disposed||!host.isConnected)return;if(!window.Chart){chartLoad ||=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=window.TriplanNextAssets.url('vendor/chartjs.min.js');script.onload=resolve;script.onerror=()=>{chartLoad=null;script.remove();reject(Error('Graphique indisponible.'));};document.head.append(script);});await chartLoad;}if(!host.isConnected||view!=='kpis')return;host.innerHTML='<div class="evaluation-chart"><canvas aria-label="Taux de réponse mensuel '+Number(annualData.year)+'" role="img"></canvas></div><details><summary>Données mensuelles</summary><div class="evaluation-matrix-scroll"><table class="evaluation-matrix"><thead><tr><th>Mois</th><th>Évaluations</th><th>Voyageurs</th><th>Taux</th></tr></thead><tbody>'+annualData.labels.map((label,i)=>'<tr><th>'+esc(label)+'</th><td>'+Number(annualData.evaluations[i])+'</td><td>'+Number(annualData.travelers[i])+'</td><td>'+(annualData.rates[i]==null?'—':annualData.rates[i]+' %')+'</td></tr>').join('')+'</tbody></table></div></details>';const color=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#2fb5c0';chart=new window.Chart(host.querySelector('canvas'),{type:'line',data:{labels:annualData.labels,datasets:[{label:'Taux de réponse (%)',data:annualData.rates,borderColor:color,backgroundColor:color,borderWidth:2,pointRadius:3,pointHoverRadius:5,pointHitRadius:12,fill:false,spanGaps:false,cubicInterpolationMode:'monotone'}]},options:chartOptions()});}catch(error){if(host.isConnected)host.innerHTML='<p class="muted">'+esc(error.message||'Graphique indisponible.')+'</p><button type="button" class="button" data-evaluation-annual-retry>Réessayer</button>';}}

  async function loadReport({quiet=false}={}){const target=view;if(target==='table'||quiet&&reportLoading)return;const ticket=++reportGeneration;reportRequest?.abort();reportRequest=new AbortController();reportLoading=true;q('.evaluation-load-error').hidden=true;const clear=!reports[target]?window.PrototypeSkeleton.show(q('.evaluation-report-results'),'evaluationReport',{guides:target==='guides'}):null;try{const data=await api.report(reportStates[target],{guides:target==='guides',signal:reportRequest.signal});if(ticket!==reportGeneration||!active||view!==target||disposed)return;const changed=JSON.stringify(data)!==JSON.stringify(reports[target]),catalogChanged=JSON.stringify(data.catalog)!==JSON.stringify(catalogs[target]);reports[target]=data;catalogs[target]=data.catalog||[];if(catalogChanged||!quiet)reportFilters();if(changed||!q('.evaluation-report-results').children.length)reportResults(data);}catch(error){if(ticket===reportGeneration&&error.name!=='AbortError')showError(error);}finally{clear?.();if(ticket===reportGeneration)reportLoading=false;}}

  function setView(next){if(!['table','kpis','guides'].includes(next)||next===view)return;view=next;window.PrototypeSegments.sync(q('.crm-segments'),view);q('.evaluation-data-block').hidden=view!=='table';q('#evaluation-table-tools').hidden=view!=='table';q('#evaluation-table-pagination').hidden=view!=='table';q('.evaluation-report').hidden=view==='table';q('.evaluation-load-error').hidden=true;selection();resize();reportGeneration++;reportRequest?.abort();reportLoading=false;if(view==='table')void reload();else{reportFilters();q('.evaluation-report-results').replaceChildren();if(reports[view])reportResults(reports[view]);void loadReport();}}

  function open(id){Promise.resolve(api.open(Number(id))).catch(error=>api.notice(error.message));}

  function filters(openModal=body=>api.modal('Filtres des évaluations',body)){if(view!=='table')return reportFilterWizard(openModal);if(table)return window.PrototypeCollectionTable.filters(openModal,table.getDatatable());}

  function invalidate(){generation++;request?.abort();reportGeneration++;reportRequest?.abort();fetching=false;reportLoading=false;releaseLoading?.();releaseLoading=null;annualData=null;optionTask=null;}

  async function reload({quiet=false}={}){if(!active||disposed)return false;if(view!=='table'){await loadReport({quiet});return true;}if(!table||quiet&&fetching)return false;table.getDatatable().ajax.reload(null,false);return true;}

  async function activate(){active=true;resize();q('.evaluation-load-error').hidden=true;const existed=!!table,clear=!table?window.PrototypeSkeleton.show(q('.evaluation-data-block'),wide?'evaluationTable':'evaluationList'):null;try{initializing ||=init().catch(error=>{initializing=null;throw error;});await initializing;if(!active||disposed)return false;resize();if(existed)await reload();return true;}catch(error){showError(error);return false;}finally{clear?.();}}

  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||view==='table')return;
    if(button.hasAttribute('data-evaluation-report-open'))filters();
    if(button.hasAttribute('data-evaluation-period')){
      const value=button.dataset.evaluationPeriod,current=reports[view]?.current_period;if(value!=='all'&&!current)return;
      reportStates[view].year=value==='all'?[]:[String(current.year)];reportStates[view].month=value==='month'?[String(Number(current.month))]:[];reportFilters();void loadReport();
    }
    if(button.hasAttribute('data-evaluation-guide-sort')){
      const key=button.dataset.evaluationGuideSort;guideSort.direction=guideSort.key===key&&guideSort.direction==='desc'?'asc':'desc';guideSort.key=key;
      const scroll=button.closest('.evaluation-matrix-scroll'),rendered=document.createElement('div');rendered.innerHTML=matrix(reports.guides?.guides||[],{guides:true});scroll.replaceChildren(...rendered.firstElementChild.childNodes);scroll.querySelector('[data-evaluation-guide-sort="'+key+'"]')?.focus({preventScroll:true});
    }
  },{signal:events.signal});

  root.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;if(button.hasAttribute('data-evaluation-view'))setView(button.dataset.evaluationView);if(button.hasAttribute('data-evaluation-open')){event.stopPropagation();open(button.dataset.evaluationOpen);}if(button.hasAttribute('data-evaluation-annual-retry'))void annual();if(button.hasAttribute('data-evaluation-retry'))void(table?reload():activate());if(button.hasAttribute('data-evaluation-clear-selection')){window.clearAdminDatatableBulkSelection(table.getDatatable());selection();}if(button.hasAttribute('data-evaluation-open-selection'))void(async()=>{for(const id of table.getDatatable()._triplanSelectedIds||[])await api.open(Number(id));})().catch(error=>api.notice(error.message));if(button.hasAttribute('data-evaluation-zoom')){zoom=button.dataset.evaluationZoom==='reset'?100:Math.min(150,Math.max(50,zoom+Number(button.dataset.evaluationZoom)));window.PrototypeCollectionTable.zoom(table.getDatatable(),zoom);footer(table.getDatatable()._triplanChrome);}if(button.hasAttribute('data-evaluation-report-reset')){reportStates[view]=initialFilters();reportFilters();void loadReport();}},{signal:events.signal});

  root.addEventListener('change',event=>{const field=event.target;if(field.hasAttribute('data-evaluation-select')){const dt=table.getDatatable(),ids=new Set(dt._triplanSelectedIds||[]);field.checked?ids.add(field.dataset.evaluationSelect):ids.delete(field.dataset.evaluationSelect);window.setAdminDatatableBulkSelection(dt,[...ids]);selection();}if(field.hasAttribute('data-evaluation-report-filter')){const key=field.dataset.evaluationReportFilter;reportStates[view][key]=key==='source'?field.value:[...field.selectedOptions].map(option=>option.value);if(key==='source')for(const name of filterKeys)reportStates[view][name]=[];void loadReport();}},{signal:events.signal});

  window.PrototypeEvaluationPage={mount(adapter){if(api)return;api={...window.TriplanNextEvaluations,...adapter};removeResize=window.PrototypeLayout.onResize(resize);},activate,reload,invalidate,filters,setView,selected(key,keys=[]){selected=key;opened=keys;if(active)highlight();},async search(query){const result=await api.list({search:query,length:8});return result.rows.map(row=>({...row,name:row.full_name||'Évaluation #'+row.id,trip:row.destination,pipelineLabel:'Évaluation'}));},focusSearch(){if(view!=='table')setView('table');const chrome=table?.getDatatable()._triplanChrome;if(chrome){if(chrome.searchWrap.hidden)chrome.searchButton.click();chrome.searchWrap.querySelector('input')?.focus();}},deactivate(){active=false;invalidate();return true;},hasPending:()=>false,hasDraft:()=>false,table:()=>table?.getDatatable(),destroy(){active=false;disposed=true;invalidate();events.abort();removeResize?.();selectionObserver?.disconnect();chart?.destroy();window.PrototypeControls.release(root);table?.getDatatable()._triplanNextScrollbar?.destroy();table?.destroy?.();},filterOptions};

})();

