// « Mes évaluations » in CRM Next (#649): the classic anonymous list on the shared local table, one column per question,
// over the unchanged triplan_my_evaluations.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const key=n=>String(n).repeat(64).slice(0,64),CUSTOM='question_'+'c'.repeat(64);
const answer=(name,type,value,extra={})=>({key:name,label:'Question '+name,type,value,not_applicable:false,not_applicable_label:'Non concerné(e)',...extra});
const row=(n,extra={})=>({key:key(n),trip:'Test — Voyage '+n,date:'0'+n+'/12/2026',date_key:'2026-12-0'+n,source_label:'CRM',item_type_label:'Voyage en groupe',accompagnateurs:'Test Accompagnateur',ignored:false,kpi_status:'Incluse',
  answers:[answer('score_globale','rating',String(n+5)),answer('score_transport','rating','',{not_applicable:true}),answer('pros_trip','text','Test — points forts '+n)],...extra});
let page,adapter,options,dt,width,requests,listing;
const cells=n=>[...document.querySelector('#my-evaluations-datatable tbody tr[data-id="'+key(n)+'"]').children].map(td=>td.textContent);
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="my-evaluations-page"></section></section>';width=900;requests=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={rows:[row(2,{ignored:true,kpi_status:'Ignorée'}),row(1)]};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);return listing instanceof Error?{ok:false,status:403,json:async()=>({success:false,data:{message:listing.message}})}:{ok:true,status:200,json:async()=>({success:true,data:JSON.parse(JSON.stringify(listing))})};});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#my-evaluations-datatable').append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(item=>'<tr data-id="'+item.id+'">'+value.columns.map(column=>'<td>'+column.render(item[column.data],'display',item)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(()=>paint())};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(read('assets/crm-next/my-evaluations-data.js'));window.eval(read('assets/crm-next/my-evaluations.js'));window.eval(read('assets/crm-next/my-evaluations-page.js'));page=window.PrototypeMyEvaluationsPage;
  adapter={open:jest.fn(),listed:jest.fn(),modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
});
afterEach(()=>{page.destroy();for(const name of ['TriplanNextMyEvaluations','PrototypeMyEvaluations','PrototypeMyEvaluationsPage'])delete window[name];});

test('the classic columns load once on a local table: context, then one column per standard question',async()=>{
  await page.activate();await settle();
  expect(requests.map(body=>Object.fromEntries(body))).toEqual([{action:'triplan_my_evaluations',operation:'list',nonce:'n0nce'}]);
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,rowIdPrefix:'my-evaluation-',columnPrefsKey:'nextMyEvaluationsCols'});
  expect(options.columns.map(column=>column.title)).toEqual(['Voyage','Date','KPIs','Origine','Type','Accompagnateurs','Score global','Score procédure','Notes procédure','Score accompagnateur','Notes accompagnateur',
    'Score transport','Score hébergement','Score nourriture','Points positifs du voyage','Points négatifs du voyage','Score recommander','Plans futurs']);
  expect(options.columns.slice(0,7).map(column=>[column.name,column.filterConfig.type])).toEqual([['trip','text-multi'],['date_key','date-range'],['kpi_status','multi-select'],['source_label','multi-select'],['item_type_label','text-multi'],['accompagnateurs','text-multi'],['score_globale','multi-select']]);
  expect(options.columns.find(column=>column.name==='pros_trip').filterConfig).toEqual({type:'has-value'});
  expect(options.columns[6].filterConfig.options.map(option=>option.value)).toEqual(['1','2','3','4','5','6','7','8','9','10']);
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  // An allowed skip reads « Non applicable », never a score; an unanswered question is a dash.
  expect(cells(1).slice(0,7)).toEqual(['Test — Voyage 1','01/12/2026','Incluse','CRM','Voyage en groupe','Test Accompagnateur','6']);
  expect([cells(1)[7],cells(1)[11],cells(1)[14]]).toEqual(['—','Non applicable','Test — points forts 1']);
  expect(cells(2)[2]).toBe('Ignorée');
  const item=dt._triplanLocalSourceData.find(entry=>entry.key===key(1));
  expect([options.columns[1].render(item.date_key,'filter',item),options.columns[6].render(item.score_globale,'filter',item),item.score_transport]).toEqual(['2026-12-01','6','Non applicable']);
  // The rows hold the anonymous projection only, for search and export.
  expect(Object.keys(item)).not.toContain('reviewer');
  expect(adapter.listed).toHaveBeenCalledWith([expect.objectContaining({key:key(2),kind:'my-evaluation'}),expect.objectContaining({key:key(1)})]);
});

test('a custom question adds its column; the next reread that brings a new one builds the table again',async()=>{
  listing.rows[0].answers.push(answer(CUSTOM,'rating','8'));
  await page.activate();await settle();
  expect(options.columns.at(-1)).toMatchObject({name:CUSTOM,title:'Question '+CUSTOM});
  const first=window.TriplanAdminDatatableFramework.mount.mock.results[0].value;
  await page.reload({quiet:true});await settle();expect(window.TriplanAdminDatatableFramework.mount).toHaveBeenCalledTimes(1);
  listing.rows[1].answers.push(answer('question_'+'d'.repeat(64),'text','Test — réponse'));
  await page.reload({quiet:true});await settle();
  expect(first.destroy).toHaveBeenCalled();expect(window.TriplanAdminDatatableFramework.mount).toHaveBeenCalledTimes(2);
  expect(options.columns.slice(-2).map(column=>[column.name.slice(0,10),column.filterConfig.type])).toEqual([['question_c','multi-select'],['question_d','has-value']]);
});

test('the trip opens the read-only record with the row key; the open row is marked',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-my-evaluation-open="'+key(1)+'"]').click();
  expect(adapter.open).toHaveBeenCalledWith(key(1));
  options.onRowClick(dt._triplanLocalSourceData[0]);expect(adapter.open).toHaveBeenLastCalledWith(key(2));
  page.selected('my-evaluation:'+key(1),['my-evaluation:'+key(1)]);
  expect(document.querySelector('tbody tr[data-id="'+key(1)+'"]').classList.contains('is-selected')).toBe(true);
  expect(page.hasPending()).toBe(false);expect(page.hasDraft()).toBe(false);
});

test('with no evaluation at all, the empty card replaces the wide table until rows arrive',async()=>{
  listing={rows:[]};await page.activate();await settle();
  expect(document.querySelector('#my-evaluations-table-region').hidden).toBe(true);expect(document.querySelector('#my-evaluations-list').hidden).toBe(false);
  expect(document.querySelector('#my-evaluations-list').textContent).toBe('Aucune évaluation — Aucune évaluation disponible pour vos voyages.');
  listing={rows:[row(1)]};await page.reload();await settle();
  expect(document.querySelector('#my-evaluations-table-region').hidden).toBe(false);expect(document.querySelector('#my-evaluations-list').hidden).toBe(true);
  expect(dt.columns.adjust).toHaveBeenCalled();expect(cells(1)[0]).toBe('Test — Voyage 1');
});

test('narrow panes show one card per evaluation with its global score; a failed list offers a retry',async()=>{
  width=500;await page.activate();await settle();
  expect([...document.querySelectorAll('.my-evaluations-list-row')].map(node=>node.textContent)).toEqual(['Test — Voyage 202/12/2026 · CRMIgnorée7','Test — Voyage 101/12/2026 · CRMIncluse6']);
  expect(document.querySelector('#my-evaluations-table-region').hidden).toBe(true);
  listing=new Error('Accès refusé.');await page.reload();await settle();
  const error=document.querySelector('.my-evaluations-load-error');expect(error.hidden).toBe(false);expect(error.textContent).toBe('Accès refusé.Réessayer');
  listing={rows:[]};error.querySelector('[data-my-evaluations-retry]').click();await settle();
  expect(error.hidden).toBe(true);expect(document.querySelector('#my-evaluations-list').textContent).toBe('Aucune évaluation — Aucune évaluation disponible pour vos voyages.');
});
