const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/evaluations-page.js'),'utf8');
const segments=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/segments.js'),'utf8');
const settle=async()=>{for(let i=0;i<18;i++)await Promise.resolve();};
const pending=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const row=(id,extra={})=>({id,full_name:'Voyageur '+id,destination:'Atlas',date:'23 novembre 2026',source_label:'CRM',kpi_status:'Incluse',ignored:false,score_globale:9,...extra});
const catalog=[{year:'2026',month:'11',guide:['7','8'],guide_labels:{7:'Amine',8:'Badr'},destination:'3',destination_label:'Atlas',edition:'12',edition_label:'23 novembre — Atlas'},{year:'2025',month:'8',guide:['8'],guide_labels:{8:'Badr'},destination:'4',destination_label:'Nord',edition:'13',edition_label:'17 août — Nord'}];
const report=()=>({catalog,current_period:{year:'2026',month:'11'},edition_count:2,evaluations_count:10,legacy_count:2,leads_count:20,completion_rate:40,questions:[{id:'score_globale',label:'Voyage',scores:{1:2,9:3,10:4},total:9,not_applicable_count:1},{id:'score_recommander',label:'Recommandation',scores:{1:1,7:2,9:4,10:3},total:10,not_applicable_count:0}]});
let page,adapter,dt,config,width,resize,chrome,draw,reportQuery;
beforeEach(()=>{
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  document.body.innerHTML='<section class="list-pane"><section id="evaluations-page"></section></section>';width=900;draw=0;
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});window.ResizeObserver=class{observe(){}disconnect(){}};window.MutationObserver=class{observe(){}disconnect(){}};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn(),capture:jest.fn(()=>[]),restore:jest.fn()};window.PrototypeLayout={onResize:fn=>{resize=fn;return jest.fn();}};window.PrototypeRecords={empty:({title})=>'<p>'+title+'</p>'};window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),filters:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},zoom:jest.fn()};window.setAdminDatatableBulkSelection=(table,ids)=>table._triplanSelectedIds=new Set(ids);window.clearAdminDatatableBulkSelection=table=>table._triplanSelectedIds.clear();window.eval(segments);window.PrototypeSegments=window.TriplanSegments;
  window.Chart=jest.fn(function(){this.resize=jest.fn();this.destroy=jest.fn();});window.PrototypeMotion={enabled:()=>false};
  adapter={list:jest.fn(async()=>({rows:[row(41),row(42)],total:350,filtered:24,requestPayload:{search:'',length:20}})),options:jest.fn(async()=>({destinations:[{value:'Atlas',label:'Atlas'}],accompagnateurs:[{value:'Amine',label:'Amine'}]})),report:jest.fn(async(_filters,opts)=>opts.guides?{...report(),guides:[{id:7,label:'Amine',scores:{9:3,10:2},total:5,overall:100,confidence_score:56.5517535}],unassigned_count:1,shared_guide_count:2}:report()),annual:jest.fn(async()=>({year:2026,labels:['Janvier'],rates:[40],evaluations:[2],travelers:[5]})),open:jest.fn(async()=>{}),notice:jest.fn(),modal:jest.fn((_title,body)=>{document.querySelector('#modal')?.remove();const dialog=document.createElement('dialog');dialog.id='modal';dialog.open=true;dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new Event('close'));};dialog.append(body);document.body.append(dialog);})};
  window.createAdminDatatableColumnFilterControl=jest.fn((field,value,config)=>{
    const controls=config.options.map(option=>{const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=option.value;input.checked=value.values.includes(option.value);label.append(input,option.label);field.append(label);return input;});
    return {getValue:()=>({values:controls.filter(input=>input.checked).map(input=>input.value)}),close:jest.fn()};
  });
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<thead><tr></tr></thead><tbody></tbody>';document.querySelector('#evaluation-datatable').append(element);let onDraw=()=>{};dt={data:[],_triplanSelectedIds:new Set(),_triplanColFilters:{},_triplanSortState:{col:'id',dir:'desc'},_triplanTableElement:element,columns:{adjust:jest.fn()},on:(_event,fn)=>{onDraw=fn;},row:node=>({data:()=>dt.data.find(item=>String(item.id)===node.dataset.id)}),ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:++draw,start:20,length:20,search:{value:dt.query||''}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'"><td>'+options.columns.find(col=>col.name==='full_name').render(item.full_name,'display',item)+'</td></tr>').join('');onDraw();callback?.();});})}};dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtres</button>';menu.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"><option>20</option></select></label><div class="crm-table-zoom-setting"></div></div>';footer.innerHTML='<div class="crm-table-pager"></div>';chrome={toolbar,menu,footer};return table._triplanChrome=chrome;}};
  window.eval(source);page=window.PrototypeEvaluationPage;page.mount(adapter);
});
afterEach(()=>{page.destroy();delete window.Chart;});
const click=selector=>document.querySelector(selector).click();
test('all 20 production columns use server pagination, shared selection, filters and canonical counts',async()=>{await page.activate();await settle();expect(config.mode).toBe('server');expect(config.columns.map(col=>col.name)).toEqual(['kpi_status','source_label','id','item_type_label','destination','date','full_name','accompagnateurs','score_globale','score_procedure','notes_procedure','score_accompagnateur','notes_accompagnateur','score_transport','score_accomodation','score_food','pros_trip','cons_trip','score_recommander','futur_plans']);expect(adapter.list).toHaveBeenCalledWith(expect.objectContaining({start:20,length:20,sort:{col:'id',dir:'desc'}}));expect(dt.response).toMatchObject({recordsTotal:350,recordsFiltered:24});expect(window.PrototypeCollectionTable.copyIds).toHaveBeenCalledWith(dt._triplanTableElement);expect(config.columns.find(col=>col.name==='id').render(42,'display')).toBe('42');click('.crm-table-filter-toggle');expect(window.PrototypeCollectionTable.filters).toHaveBeenCalledWith(expect.any(Function),dt);expect(dt._triplanFilterPayload.action).toBe('get_evaluations');});
test('compact view displays only the loaded server page, retains totals and typed open markers',async()=>{await page.activate();await settle();width=350;resize();expect(document.querySelectorAll('.evaluation-list-row')).toHaveLength(2);expect(dt.response.recordsFiltered).toBe(24);expect(document.querySelector('#evaluation-table-pagination.is-list')).not.toBeNull();page.selected('evaluation:42',['evaluation:41','evaluation:42','lead:42']);expect(document.querySelector('[data-id="41"].evaluation-list-row').classList.contains('is-open')).toBe(true);expect(document.querySelector('[data-id="42"].evaluation-list-row').classList.contains('is-selected')).toBe(true);click('.evaluation-list-open[data-evaluation-open="42"]');await settle();expect(adapter.open).toHaveBeenCalledWith(42);const check=document.querySelector('[data-evaluation-select="41"]');check.checked=true;check.dispatchEvent(new Event('change',{bubbles:true}));expect([...dt._triplanSelectedIds]).toEqual(['41']);});
test('stale and inactive table requests cannot replace the latest page or resurrect rows',async()=>{await page.activate();await settle();const old=pending(),fresh=pending();adapter.list.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);page.reload();await settle();page.reload();await settle();fresh.resolve({rows:[row(99)],total:350,filtered:1});await settle();old.resolve({rows:[row(98)],total:350,filtered:1});await settle();expect(dt.data[0].id).toBe(99);const later=pending();adapter.list.mockReturnValueOnce(later.promise);page.reload();await settle();page.deactivate();later.resolve({rows:[row(97)],total:350,filtered:1});await settle();expect(dt.data[0].id).toBe(99);});
test('field options stay within evaluation read scope and the shared footer never duplicates controls',async()=>{await page.activate();await settle();const dest=config.columns.find(col=>col.name==='destination'),guide=config.columns.find(col=>col.name==='accompagnateurs');expect(await dest.filterConfig.options()).toEqual([{value:'Atlas',label:'Atlas'}]);expect(await guide.filterConfig.options()).toEqual([{value:'Amine',label:'Amine'}]);expect(adapter.options).toHaveBeenCalledTimes(1);for(let i=0;i<3;i++){chrome.menu.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"><option>20</option></select></label></div>';document.querySelector('#evaluations-page').dispatchEvent(new Event('crm-table-settings'));await settle();}expect(chrome.footer.querySelectorAll('[aria-label="Lignes par page"]')).toHaveLength(1);expect(chrome.footer.querySelectorAll('.table-zoom')).toHaveLength(1);});
test('reports use actual dynamic questions/N/A, completion and recommendation denominators',async()=>{await page.activate();await settle();click('[data-evaluation-view="kpis"]');await settle();const reportHost=document.querySelector('.evaluation-report-results');expect(reportHost.textContent).toContain('40 %');expect(reportHost.textContent).toContain('Non applicable');expect(reportHost.textContent).toContain('78 %');expect(reportHost.textContent).toContain('60 %');expect(window.Chart).toHaveBeenCalledWith(expect.any(HTMLCanvasElement),expect.objectContaining({options:expect.objectContaining({animation:false})}));expect(document.querySelector('.evaluation-data-block').hidden).toBe(true);expect(adapter.report.mock.calls[0][1].guides).toBe(false);});
test('shared filter wizard intersects facets, stages changes, and retains independent report state',async()=>{
  const state={source:'all',year:['2026'],month:[],guide:['8'],destination:[],edition:[]};expect(page.filterOptions(catalog,state,'destination')).toEqual([{value:'3',label:'Atlas'}]);expect(page.filterOptions(catalog,state,'year').map(option=>option.value)).toEqual(['2026','2025']);
  await page.activate();await settle();click('[data-evaluation-view="kpis"]');await settle();click('[data-evaluation-report-open]');
  expect(document.querySelector('#modal').classList.contains('filters-dialog')).toBe(true);expect(document.querySelector('.filter-workbench')).not.toBeNull();
  const field=document.querySelector('.filter-field-control [value="2026"]');field.checked=true;field.dispatchEvent(new Event('change',{bubbles:true}));
  expect(adapter.report.mock.calls.at(-1)[0].year).toEqual([]);click('[data-evaluation-facet="destination"]');
  expect(window.createAdminDatatableColumnFilterControl.mock.calls.at(-1)[2].options).toEqual([{value:'3',label:'Atlas'}]);
  click('[data-filter-apply]');await settle();expect(adapter.report.mock.calls.at(-1)[0].year).toEqual(['2026']);
  click('[data-evaluation-view="guides"]');await settle();expect(adapter.report.mock.calls.at(-1)[0].year).toEqual([]);expect(document.querySelector('.evaluation-report-results').textContent).toContain('Amine');
  click('[data-evaluation-view="kpis"]');await settle();click('[data-evaluation-report-open]');expect(document.querySelector('.filter-field-control [value="2026"]').checked).toBe(true);
});
test('obsolete report response cannot overwrite newly selected guide report and errors offer retry without fabricated totals',async()=>{await page.activate();await settle();const old=pending();adapter.report.mockReturnValueOnce(old.promise);click('[data-evaluation-view="kpis"]');await settle();click('[data-evaluation-view="guides"]');await settle();old.resolve({...report(),evaluations_count:999});await settle();expect(document.querySelector('.evaluation-report-results').textContent).not.toContain('999');expect(document.querySelector('.evaluation-report-results').textContent).toContain('Amine');adapter.report.mockRejectedValueOnce(Error('Réseau indisponible'));await page.reload();expect(document.querySelector('.evaluation-load-error').textContent).toContain('Réseau indisponible');expect(document.querySelector('.evaluation-report-results').textContent).toContain('Amine');});
test('global search calls server with its query and returned identities open typed records',async()=>{await page.activate();await settle();const result=await page.search('Voyageur');expect(adapter.list).toHaveBeenLastCalledWith({search:'Voyageur',length:8});expect(result[0]).toMatchObject({id:41,name:'Voyageur 41',trip:'Atlas',pipelineLabel:'Évaluation'});});

test('annual chart uses semantic theme colors and stops motion immediately for keyboard input',async()=>{
  const instances=[];window.PrototypeMotion.enabled=()=>true;
  window.Chart=jest.fn(function(canvas,config){this.options=config.options;this.data=config.data;this.stop=jest.fn();this.update=jest.fn();this.resize=jest.fn();this.destroy=jest.fn();instances.push(this);});
  document.documentElement.style.setProperty('--muted','#cad5de');document.documentElement.style.setProperty('--border','#3a4d5a');
  await page.activate();await settle();click('[data-evaluation-view="kpis"]');await settle();const chart=instances[0];
  expect(chart.options.animation).toEqual({duration:180,easing:'easeOutQuart'});expect(chart.options.scales.y.ticks.color).toBe('#cad5de');expect(chart.options.scales.y.grid.color).toBe('#3a4d5a');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab'}));expect(chart.stop).toHaveBeenCalled();expect(chart.options.animation).toBe(false);expect(chart.update).toHaveBeenCalledWith('none');
  document.documentElement.style.setProperty('--muted','#586a78');document.dispatchEvent(new Event('crm:theme-change'));expect(chart.options.scales.y.ticks.color).toBe('#586a78');expect(chart.options.animation).toBe(false);document.documentElement.removeAttribute('style');
});

test('slow reports show matching metric and matrix skeletons, with stale cleanup unable to hide the current view',async()=>{
  await page.activate();await settle();
  const shapes=window.PrototypeSkeleton.shapes;
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn()};
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/ui.js'),'utf8'));
  Object.assign(window.PrototypeSkeleton.shapes,shapes);
  const first=pending(),second=pending();adapter.report.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const host=document.querySelector('.evaluation-report-results');click('[data-evaluation-view="kpis"]');await settle();
  expect(host.getAttribute('aria-busy')).toBe('true');expect(host.inert).toBe(true);
  expect(host.querySelectorAll('.skeleton-overlay .evaluation-kpis .card')).toHaveLength(5);
  expect(host.querySelectorAll('.skeleton-overlay .evaluation-matrix thead th')).toHaveLength(14);
  expect(host.querySelectorAll('.skeleton-overlay .evaluation-matrix tbody tr')).toHaveLength(7);
  expect(host.querySelector('.skeleton-overlay').textContent).toContain('Satisfaction');
  expect(host.querySelector('.skeleton-overlay').textContent).not.toMatch(/Réservation|Paiements|Messages/);
  click('[data-evaluation-view="guides"]');await settle();
  expect(host.querySelectorAll('.skeleton-overlay .evaluation-kpis .card')).toHaveLength(3);
  expect(host.querySelectorAll('.skeleton-overlay .evaluation-matrix thead th')).toHaveLength(14);
  expect(host.querySelector('.skeleton-overlay').textContent).toContain('Notes par accompagnateur');
  first.resolve(report());await settle();expect(host.getAttribute('aria-busy')).toBe('true');expect(host.querySelector('.skeleton-overlay')).not.toBeNull();
  second.resolve({...report(),guides:[{id:7,label:'Amine',scores:{9:1},total:1}],unassigned_count:0,shared_guide_count:0});await settle();
  expect(host.querySelector('.skeleton-overlay')).toBeNull();expect(host.hasAttribute('aria-busy')).toBe(false);expect(host.inert).not.toBe(true);expect(host.textContent).toContain('Amine');
});

test('type filter choices match every canonical production type and retain matching server rows',async()=>{
  await page.activate();await settle();
  const choices=config.columns.find(column=>column.name==='item_type_label').filterConfig.options;
  const canonical=['Voyages de groupe','Activités','YouVIP','Produits','Team Building','Équipe terrain'];
  expect(choices.map(choice=>choice.value)).toEqual(canonical);
  const records=canonical.map((label,index)=>row(100+index,{item_type_label:label}));
  adapter.list.mockImplementation(async input=>{const filtered=records.filter(record=>input.filters.item_type_label.values.includes(record.item_type_label));return {rows:filtered,total:records.length,filtered:filtered.length};});
  for(const choice of choices){
    dt._triplanColFilters={item_type_label:{type:'multi-select',values:[choice.value]}};
    await page.reload();await settle();
    expect(dt.response.recordsFiltered).toBe(1);expect(dt.data[0].item_type_label).toBe(choice.value);
  }
});

test('period shortcuts use server calendar, preserve other facets and reset source-dependent facets',async()=>{
  await page.activate();await settle();
  for(const view of ['kpis','guides']){
    click('[data-evaluation-view="'+view+'"]');await settle();click('[data-evaluation-report-open]');click('[data-evaluation-facet="guide"]');
    const guide=document.querySelector('.filter-field-control [value="8"]');guide.checked=true;guide.dispatchEvent(new Event('change',{bubbles:true}));click('[data-filter-apply]');await settle();
    click('[data-evaluation-period="month"]');await settle();expect(adapter.report.mock.calls.at(-1)[0]).toMatchObject({year:['2026'],month:['11'],guide:['8']});expect(document.querySelector('[data-evaluation-period="month"]').getAttribute('aria-pressed')).toBe('true');
    click('[data-evaluation-period="year"]');await settle();expect(adapter.report.mock.calls.at(-1)[0]).toMatchObject({year:['2026'],month:[],guide:['8']});
    click('[data-evaluation-period="all"]');await settle();expect(adapter.report.mock.calls.at(-1)[0]).toMatchObject({year:[],month:[],guide:['8']});
    const source=document.querySelector('[data-evaluation-report-filter="source"]');source.value='legacy';source.dispatchEvent(new Event('change',{bubbles:true}));await settle();expect(adapter.report.mock.calls.at(-1)[0]).toEqual({source:'legacy',year:[],month:[],guide:[],destination:[],edition:[]});
  }
});

test('closing filter wizard discards draft and immediately switching facets preserves unopened selections',async()=>{
  await page.activate();await settle();click('[data-evaluation-view="kpis"]');await settle();click('[data-evaluation-period="month"]');await settle();
  click('[data-evaluation-report-open]');click('[data-evaluation-field-clear]');document.querySelector('#modal').close();
  click('[data-evaluation-report-open]');click('[data-evaluation-facet="month"]');click('[data-evaluation-facet="edition"]');click('[data-filter-apply]');await settle();
  expect(adapter.report.mock.calls.at(-1)[0]).toMatchObject({year:['2026'],month:['11']});
});

test('guide table sorts every numeric column with missing values last, preserves precise score and leaves names unsortable',async()=>{
  const guides=[{id:7,label:'Amine',scores:{1:2,9:9,10:1},confidence_score:55.2},{id:8,label:'Badr',scores:{1:1,9:1,10:4},confidence_score:43.65},{id:9,label:'Empty',scores:{},confidence_score:null}];
  adapter.report.mockResolvedValue({...report(),guides});await page.activate();await settle();click('[data-evaluation-view="guides"]');await settle();
  const matrix=document.querySelector('.evaluation-matrix');expect(matrix.querySelector('thead th:first-child button')).toBeNull();expect(matrix.querySelectorAll('thead button')).toHaveLength(13);
  expect(document.querySelector('[data-evaluation-guide-sort="score"]').title).toContain('Wilson');expect(matrix.textContent).toContain('55,2 %');expect(matrix.querySelector('tbody tr:last-child td:last-child').textContent).toBe('—');
  for(const key of [...Array.from({length:10},(_,i)=>String(i+1)),'responses','csat','score']){
    click('[data-evaluation-guide-sort="'+key+'"]');expect(document.querySelector('[data-evaluation-guide-sort="'+key+'"]').closest('th').getAttribute('aria-sort')).toBe('descending');
    const label=()=>document.querySelector('.evaluation-matrix tbody th').textContent;expect(label()).toBe(key==='10'?'Badr':'Amine');
    click('[data-evaluation-guide-sort="'+key+'"]');expect(document.querySelector('[data-evaluation-guide-sort="'+key+'"]').closest('th').getAttribute('aria-sort')).toBe('ascending');
    if(['csat','score'].includes(key))expect(document.querySelector('.evaluation-matrix tbody tr:last-child th').textContent).toBe('Empty');
    expect(document.activeElement.dataset.evaluationGuideSort).toBe(key);
  }
});

test('recommendation tones and response curve retain missing-month gaps without interpolating fabricated values',async()=>{
  adapter.annual.mockResolvedValue({year:2026,labels:['Janvier','Février','Mars'],rates:[40,null,70],evaluations:[2,0,7],travelers:[5,0,10]});
  await page.activate();await settle();click('[data-evaluation-view="kpis"]');await settle();
  expect([...document.querySelectorAll('.evaluation-nps > div')].map(node=>node.dataset.tone)).toEqual(['promoters','passives','detractors','nps']);
  const config=window.Chart.mock.calls.at(-1)[1];expect(config.type).toBe('line');expect(config.data.datasets[0]).toMatchObject({data:[40,null,70],spanGaps:false,cubicInterpolationMode:'monotone',fill:false});
  expect(document.querySelector('[data-evaluation-annual] table').textContent).toContain('Février00—');
});
