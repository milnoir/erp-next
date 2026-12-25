const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const source=read('dashboards.js'),copy=value=>JSON.parse(JSON.stringify(value)),tick=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
let headerNeed,measured,root,D,contexts,definitionRows,chart,motion,notice,observers,formatValue,formatText;
const definition=(id,kind='metrics',controls=[],defaults={},options={})=>({id,title:id,kind,cols:6,rows:6,controls,defaults,options});
const trend=()=>definition('leads_trend','chart',['range','destinations','granularity','type'],{start:'2026-11-01',end:'2026-11-23',destinations:[],granularity:'auto',type:'line'},{granularity:{auto:'Auto',day:'Jours'},type:{line:'Courbe',bar:'Histogramme'}});
const context=page=>({page,today:'2026-11-23',timezone:'Africa/Casablanca',userId:42,definitions:copy(definitionRows),defaults:{layout:definitionRows.map(({id,cols,rows})=>({id,cols,rows})),filters:Object.fromEntries(definitionRows.map(row=>[row.id,copy(row.defaults)]))},preferences:{layout:definitionRows.map(({id,cols,rows})=>({id,cols,rows})),filters:Object.fromEntries(definitionRows.map(row=>[row.id,copy(row.defaults)]))},version:'v1',destinations:[{value:9001,label:'Test Atlas'},{value:9002,label:'Test Mer'}],years:[2026,2025,2024]});
const payload=id=>id==='sales_product_statuses'?{kind:'pipeline',metrics:[],groups:[],rows:[{type:'group_trip',label:'Voyages de groupe',total:12,counts:{new:9,pending:3}}],statuses:[{key:'new',label:'Nouveaux',short:'Nouveaux'},{key:'pending',label:'En cours',short:'En cours'}],notices:[]}:id==='leads_trend'?{kind:'chart',metrics:[],groups:[],chart:{type:'line',labels:['Lundi','Mardi'],datasets:[{label:'Reçus',data:[4,6]},{label:'Départ',data:[1,3]}],format:'number',currency:null},notices:[]}:{kind:'metrics',metrics:[{key:'rate',label:'Taux',value:null,format:'percent'}],groups:[],notices:[]};
const click=selector=>{const button=root.querySelector(selector);if(!button)throw Error('Missing '+selector);button.click();};
const keyboard=(node,key)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
beforeAll(()=>{window.eval(read('vendor/segments.js'));window.matchMedia=()=>({matches:false,addEventListener(){}});window.eval(read('dashboard-charts.js'));formatValue=window.CrmNextDashboardCharts.format;window.eval(read('vendor/dashboard-motion.js'));formatText=window.CrmNextDashboardMotion.text;});
beforeEach(()=>{
  // jsdom has no layout: the measured copy of a header answers the width the test gives it.
  headerNeed=()=>620;measured=[];Object.defineProperty(HTMLElement.prototype,'offsetWidth',{configurable:true,get(){if(!this.matches('header.is-measured'))return 0;measured.push(this);return headerNeed(this);}});
  delete window.jQuery;delete window.$;delete window.moment;
  document.body.innerHTML='<section id="dashboards-page"></section>';root=document.querySelector('section');observers=[];
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  window.ResizeObserver=class{constructor(callback){this.callback=callback;this.nodes=[];observers.push(this);}observe(node){this.nodes.push(node);}disconnect(){}};
  window.CrmNextConfig={baseUrl:'/CRM/',allowedPages:['dashboard','dashboard-lead','dashboard-sales','dashboard-marketing'],user:{id:42},dashboards:{pages:[['overview','dashboard','Vue d’ensemble'],['lead','dashboard-lead','Leads'],['sales','dashboard-sales','Ventes'],['marketing','dashboard-marketing','Marketing']].map(([key,page,label])=>({key,page,label})),context:['destinations','years']}};
  window.CrmNextSegments=window.CrmNextUiSegments;window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextFormat={date:value=>value};
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/dashboard-layout.js'),'utf8'));window.CrmNextDashboardLayout=window.CrmNextDashboardLayout;
  chart=window.CrmNextDashboardCharts={render:jest.fn(),clear:jest.fn(),format:formatValue};motion=window.CrmNextDashboardMotion={text:formatText,count:jest.fn(),enter:jest.fn(()=>()=>{})};
  definitionRows=[trend(),definition('sales_product_statuses','pipeline'),definition('leads_loyalty_rate','metrics',['year'],{year:2026})];contexts={};notice=jest.fn();
  D=window.TriplanNextDashboards={context:jest.fn(async page=>copy(contexts[page]||(contexts[page]=context(page)))),block:jest.fn(async(page,id)=>payload(id)),save:jest.fn(async(page,patch,version)=>{const current=contexts[page];if(version!==current.version)throw Object.assign(Error('Conflict'),{status:409});current.preferences={...current.preferences,...copy(patch)};current.version='v'+(Number(version.slice(1))+1);return {version:current.version,preferences:copy(current.preferences)};})};
  window.CrmNextHooks.provide('dashboardData',D);window.eval(source);window.CrmNextDashboards.mount({notice,modal(title,html){const dialog=document.createElement('dialog');dialog.innerHTML=html;dialog.setAttribute('aria-label',title);document.body.append(dialog);dialog.showModal();}});
});
afterEach(async()=>{root?.querySelector('[data-dashboard-config=cancel]')?.click();await tick();window.CrmNextDashboards.deactivate();document.body.replaceChildren();delete window.CrmNextDashboards;delete window.TriplanNextDashboards;});
const activate=async(page='lead')=>{await window.CrmNextDashboards.activate(page);await tick();};
test.each(['overview','lead','sales','marketing'])('activates %s from live context and renders real-shaped pipeline, chart and unknown metric',async page=>{
  await activate(page);expect(D.context).toHaveBeenCalledWith(page);expect(root.querySelectorAll('[data-dashboard-block]')).toHaveLength(3);
  expect(chart.render).toHaveBeenCalledWith(expect.any(HTMLElement),expect.objectContaining({type:'line',labels:['Lundi','Mardi']}));
  const pipeline=root.querySelector('[data-dashboard-block=sales_product_statuses]');expect(pipeline.textContent).toContain('Voyages de groupe');expect(pipeline.textContent).toContain('Nouveaux');expect(pipeline.textContent).toContain('9');
  expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] .dashboard-metric strong').textContent).toBe('—');
  expect(root.querySelector('[data-dashboard-data]')).toBeNull();
});
test('context loading immediately shows a noninteractive dashboard skeleton then replaces it with actual definitions',async()=>{
  let finish;D.context.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));const pending=window.CrmNextDashboards.activate('overview');
  expect(D.context).toHaveBeenCalledWith('overview');const placeholder=root.querySelector('.dashboard-page-skeleton');expect(placeholder.getAttribute('role')).toBe('status');expect(placeholder.querySelector('.dashboard-toolbar')).not.toBeNull();expect(placeholder.querySelectorAll('.dashboard-block')).toHaveLength(4);expect(placeholder.querySelector('button,input,select,a')).toBeNull();expect(placeholder.textContent.trim()).toBe('');expect(D.block).not.toHaveBeenCalled();
  finish(context('overview'));await pending;await tick();expect(root.querySelector('.dashboard-page-skeleton')).toBeNull();expect(D.block).toHaveBeenCalledTimes(3);
});
test('failed context replaces the skeleton with an actionable error and retry',async()=>{
  D.context.mockRejectedValueOnce(Error('Accès indisponible'));await activate();expect(root.querySelector('.dashboard-page-skeleton')).toBeNull();expect(root.querySelector('[role=alert]').textContent).toContain('Accès indisponible');click('[data-dashboard-retry-page]');await tick();expect(root.querySelectorAll('[data-dashboard-block]')).toHaveLength(3);
});
test('real datepicker retains the inline calendar, refuses incomplete ranges and applies the selected dates',async()=>{
  for(const name of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js'])window.eval(read(name));
  await activate();click('[data-dashboard-filter=leads_trend]');const form=document.querySelector('.dashboard-filter-form'),dialog=form.closest('dialog'),input=form.querySelector('[name=range]'),picker=window.jQuery(input).data('daterangepicker');
  const day=value=>[...picker.container[0].querySelectorAll('.drp-calendar.left td.available:not(.off)')].find(node=>node.textContent===String(value));
  day(5).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));expect(picker.endDate).toBeNull();form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  expect(dialog.open).toBe(true);expect(input.getAttribute('aria-invalid')).toBe('true');expect(notice).toHaveBeenCalledWith('Choisissez une date de fin.');expect(D.save).not.toHaveBeenCalled();
  day(8).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));expect(picker.isShowing).toBe(true);expect(input.getAttribute('aria-invalid')).toBeNull();expect(input.value).toBe('2026-11-05 — 2026-11-08');
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();expect(dialog.open).toBe(false);expect(D.save.mock.calls.at(-1)[1].filters.leads_trend).toEqual({...trend().defaults,start:'2026-11-05',end:'2026-11-08'});
});
test('inline filter rebuild restores the actual shared dropdown query, open state and focused trigger',async()=>{
  const NativeObserver=window.MutationObserver;window.MutationObserver=class{observe(){}disconnect(){}};
  try{
    window.eval(read('vendor/reservation-dropdown.js'));window.eval(read('controls.js'));definitionRows[0].options.granularity={auto:'Auto',day:'Jours',week:'Semaines',month:'Mois',quarter:'Trimestres',year:'Années'};await activate();
    const card=root.querySelector('[data-dashboard-block=leads_trend]');Object.defineProperty(card,'clientWidth',{configurable:true,value:720});observers.find(observer=>observer.nodes.includes(card)).callback([{target:card}]);
    const host=card.querySelector('.dashboard-inline-filters');let select=host.querySelector('[name=granularity]'),choice=select.nextElementSibling,trigger=choice.querySelector('.dropdown-toggle');
    trigger.focus();select.value='day';select.dispatchEvent(new Event('change',{bubbles:true}));await tick();select=host.querySelector('[name=granularity]');choice=select.nextElementSibling;expect(document.activeElement).toBe(choice.querySelector('.dropdown-toggle'));
    choice.querySelector('.dropdown-toggle').click();const search=choice.querySelector('input[type=search]');search.value='Jour';search.dispatchEvent(new Event('input',{bubbles:true}));search.focus();
    select.value='auto';select.dispatchEvent(new Event('change',{bubbles:true}));await tick();const replacement=host.querySelector('[name=granularity]').nextElementSibling;expect(replacement.querySelector('.dropdown-toggle').getAttribute('aria-expanded')).toBe('true');expect(replacement.querySelector('input[type=search]').value).toBe('Jour');expect(document.activeElement).toBe(replacement.querySelector('input[type=search]'));
  }finally{window.CrmNextControls.release(document.body);window.MutationObserver=NativeObserver;}
});
test('layout edits are drafts; keyboard reorder and quarter widths save once and neighbour heights stay independent',async()=>{
  await activate();click('[data-dashboard-config=start]');
  const first=root.querySelector('[data-dashboard-block=leads_trend]'),second=root.querySelector('[data-dashboard-block=sales_product_statuses]');
  keyboard(first.querySelector('[data-drag-block]'),'End');expect(root.querySelector('.dashboard-grid').lastElementChild).toBe(first);expect(D.save).not.toHaveBeenCalled();
  const resize=second.querySelector('[data-resize=e]');for(let i=0;i<3;i++)keyboard(resize,'ArrowLeft');expect(second.style.getPropertyValue('--block-cols')).toBe('3');
  keyboard(second.querySelector('[data-resize=s]'),'ArrowDown');const neighbor=root.querySelector('[data-dashboard-block=leads_loyalty_rate]');expect(second.style.getPropertyValue('--block-rows')).toBe('7');expect(neighbor.style.getPropertyValue('--block-rows')).toBe('6');
  expect(window.CrmNextDashboards.deactivate()).toBe(false);click('[data-dashboard-config=save]');await tick();
  expect(D.save).toHaveBeenCalledTimes(1);expect(D.save.mock.calls[0][1].layout[0]).toEqual({id:'sales_product_statuses',cols:3,rows:7});expect(window.CrmNextDashboards.isEditing()).toBe(false);expect(notice).toHaveBeenCalledWith('Disposition enregistrée');
});
test('cancel restores the saved layout and leaves no preference mutation',async()=>{
  await activate();click('[data-dashboard-config=start]');keyboard(root.querySelector('[data-dashboard-block=leads_trend] [data-drag-block]'),'End');click('[data-dashboard-config=cancel]');
  expect(root.querySelector('.dashboard-grid').firstElementChild.dataset.dashboardBlock).toBe('leads_trend');expect(D.save).not.toHaveBeenCalled();expect(window.CrmNextDashboards.isEditing()).toBe(false);
});
test('desktop and mobile configurations keep separate drafts, save together and cancel together',async()=>{
  await activate();expect(root.querySelector('.dashboard-device-switch').hidden).toBe(true);click('[data-dashboard-config=start]');expect(root.querySelector('.dashboard-device-switch').hidden).toBe(false);
  const first=root.querySelector('[data-dashboard-block=leads_trend]');keyboard(first.querySelector('[data-drag-block]'),'End');
  click('.dashboard-device-switch [data-segment-value=mobile]');expect(root.dataset.dashboardDevice).toBe('mobile');expect(root.querySelector('.dashboard-grid').firstElementChild).toBe(first);
  keyboard(first.querySelector('[data-drag-block]'),'ArrowDown');const mobileOrder=[...root.querySelector('.dashboard-grid').children].map(node=>node.dataset.dashboardBlock);
  click('.dashboard-device-switch [data-segment-value=desktop]');expect(root.querySelector('.dashboard-grid').lastElementChild).toBe(first);expect(D.save).not.toHaveBeenCalled();
  click('[data-dashboard-config=save]');await tick();const patch=D.save.mock.calls.at(-1)[1];expect(patch.layout.at(-1).id).toBe('leads_trend');expect(patch.mobileLayout.map(row=>row.id)).toEqual(mobileOrder);expect(patch.mobileLayout.every(row=>row.cols===12)).toBe(true);expect(root.querySelector('.dashboard-device-switch').hidden).toBe(true);
  click('[data-dashboard-config=start]');click('.dashboard-device-switch [data-segment-value=mobile]');keyboard(first.querySelector('[data-drag-block]'),'Home');click('[data-dashboard-config=cancel]');click('[data-dashboard-config=start]');click('.dashboard-device-switch [data-segment-value=mobile]');expect([...root.querySelector('.dashboard-grid').children].map(node=>node.dataset.dashboardBlock)).toEqual(mobileOrder);expect(D.save).toHaveBeenCalledTimes(1);
});
test('« Disposition automatique » changes only the draft of the chosen device and saves nothing by itself (#1772)',async()=>{
  // The pipeline needs a tall box, the others little: jsdom answers heights by block.
  const tall=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetHeight');Object.defineProperty(HTMLElement.prototype,'offsetHeight',{configurable:true,get(){return this.parentElement?.matches('.dashboard-block-content')&&this.closest('[data-dashboard-block=sales_product_statuses]')?500:20;}});
  try{
    await activate();const auto=root.querySelector('[data-dashboard-config=auto]'),shape=()=>[...root.querySelectorAll('[data-dashboard-block]')].map(card=>[card.dataset.dashboardBlock,Number(card.style.getPropertyValue('--block-cols')),Number(card.style.getPropertyValue('--block-rows'))]);
    expect(auto.hidden).toBe(true);click('[data-dashboard-config=start]');click('[data-dashboard-config=cancel]');const before=shape();click('[data-dashboard-config=start]');expect(auto.hidden).toBe(false);expect(auto.disabled).toBe(false);auto.click();
    const after=shape();expect(after).not.toEqual(before);expect(after.map(row=>row[0])).toEqual(before.map(row=>row[0]));expect(D.save).not.toHaveBeenCalled();expect(notice).toHaveBeenCalledWith('Blocs adaptés à cet écran. Enregistrez pour garder cette disposition.');
    auto.click();expect(shape()).toEqual(after);
    click('[data-dashboard-config=cancel]');expect(shape()).toEqual(before);expect(D.save).not.toHaveBeenCalled();
    click('[data-dashboard-config=start]');auto.click();click('[data-dashboard-config=save]');await tick();const saved=D.save.mock.calls.at(-1)[1];
    expect(saved.layout.map(row=>[row.id,row.cols])).toEqual(after.map(row=>[row[0],row[1]]));expect(saved.mobileLayout.every(row=>row.cols===12&&row.rows===6)).toBe(true);
  }finally{tall?Object.defineProperty(HTMLElement.prototype,'offsetHeight',tall):delete HTMLElement.prototype.offsetHeight;}
});
test('« Disposition automatique » waits for every block, and a block that failed keeps its size (#1772)',async()=>{
  let finish;D.block.mockImplementation((page,id)=>id==='leads_loyalty_rate'?new Promise((resolve,reject)=>{finish=reject;}):Promise.resolve(payload(id)));
  await activate();click('[data-dashboard-config=start]');const auto=root.querySelector('[data-dashboard-config=auto]');expect(auto.disabled).toBe(true);
  finish(Error('Indisponible'));await tick();expect(auto.disabled).toBe(false);auto.click();
  const failed=root.querySelector('[data-dashboard-block=leads_loyalty_rate]');expect(failed.style.getPropertyValue('--block-cols')).toBe('6');
});
test('wide headers replace the filter icon with the complete filter controls and narrow headers restore it',async()=>{
  await activate();const card=root.querySelector('[data-dashboard-block=leads_trend]'),button=card.querySelector('[data-dashboard-filter]'),host=card.querySelector('.dashboard-inline-filters'),observer=observers.find(item=>item.nodes.includes(card));let width=720;Object.defineProperty(card,'clientWidth',{configurable:true,get:()=>width});observer.callback([{target:card}]);
  expect(button.hidden).toBe(true);expect(host.hidden).toBe(false);expect(host.closest('header')).not.toBeNull();expect(host.querySelector('[name=destinations]')).not.toBeNull();expect(host.querySelector('[name=range]')).not.toBeNull();
  width=300;observer.callback([{target:card}]);expect(button.hidden).toBe(false);expect(host.hidden).toBe(true);expect(host.childElementCount).toBe(0);
});
test('the filters share the title line only when the measured header fits, whatever the width of the box (#1759)',async()=>{
  headerNeed=()=>900;await activate();const card=root.querySelector('[data-dashboard-block=leads_trend]'),button=card.querySelector('[data-dashboard-filter]'),host=card.querySelector('.dashboard-inline-filters'),observer=observers.find(item=>item.nodes.includes(card));let width=899;Object.defineProperty(card,'clientWidth',{configurable:true,get:()=>width});
  observer.callback([{target:card}]);expect(host.hidden).toBe(true);expect(button.hidden).toBe(false);
  button.focus();width=900;observer.callback([{target:card}]);expect(host.hidden).toBe(false);expect(button.hidden).toBe(true);
  // title, filters, tools: the reading order is the visual order
  expect([...card.querySelector('header').children].map(node=>node.className)).toEqual(['icon-button dashboard-drag','dashboard-block-heading','dashboard-inline-filters','dashboard-block-tools']);
  // the copy counts the drag handle, not the filter button, and never stays in the page
  const copy=measured.find(node=>node.querySelector('#dashboard-title-leads_trend'));expect(copy.querySelector('[data-drag-block]').hidden).toBe(false);expect(copy.querySelector('[data-dashboard-filter]')).toBeNull();expect(copy.querySelector('[name=range]')).not.toBeNull();expect(root.querySelector('.is-measured')).toBeNull();
  const count=measured.length;click('[data-dashboard-config=start]');observer.callback([{target:card}]);expect(host.hidden).toBe(false);click('[data-dashboard-config=cancel]');expect(measured).toHaveLength(count);
});
test('a period that adds a wider filter sends the box back to the filter button and keeps the focus (#1759)',async()=>{
  definitionRows=[definition('mkt_comparison','chart',['period','axis','quarter','type'],{period:'year',axis:'month',quarter:1,type:'bar'},{period:{year:'Année',quarter:'Trimestre'},axis:{month:'Mois'},quarter:{1:'T1',2:'T2'}})];contexts={};
  headerNeed=node=>node.querySelector('[name=quarter]')?800:700;await activate('marketing');const card=root.querySelector('[data-dashboard-block=mkt_comparison]'),button=card.querySelector('[data-dashboard-filter]'),host=card.querySelector('.dashboard-inline-filters');Object.defineProperty(card,'clientWidth',{configurable:true,value:750});observers.find(item=>item.nodes.includes(card)).callback([{target:card}]);
  expect(host.hidden).toBe(false);const period=host.querySelector('[name=period]');period.focus();period.value='quarter';period.dispatchEvent(new Event('change',{bubbles:true}));await tick();
  expect(host.hidden).toBe(true);expect(button.hidden).toBe(false);expect(document.activeElement).toBe(button);expect(D.save.mock.calls.at(-1)[1].filters.mkt_comparison.period).toBe('quarter');
});
test('intrinsic content growth raises the rendered minimum without changing saved dimensions',async()=>{
  await activate();const card=root.querySelector('[data-dashboard-block=leads_loyalty_rate]'),metrics=card.querySelector('.dashboard-metrics'),observer=observers.find(item=>item.nodes.includes(metrics));
  expect(observer).toBeDefined();Object.defineProperty(metrics,'offsetHeight',{configurable:true,value:1000});Object.defineProperty(card.querySelector('header'),'offsetHeight',{configurable:true,value:40});
  let frame;const raf=jest.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{frame=callback;return 1;});try{observer.callback([{target:metrics}]);frame();}finally{raf.mockRestore();}
  expect(card.style.getPropertyValue('--block-rows')).toBe('30');click('[data-dashboard-config=start]');click('[data-dashboard-config=save]');await tick();expect(D.save.mock.calls.at(-1)[1].layout.find(row=>row.id==='leads_loyalty_rate').rows).toBe(6);
});
test('modal dropdowns normalize year and destination numeric filters before saving and reading',async()=>{
  await activate();click('[data-dashboard-filter=leads_loyalty_rate]');let form=document.querySelector('.dashboard-filter-form'),select=form.querySelector('[name=year]');select.value='2025';select.dispatchEvent(new Event('change',{bubbles:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  expect(D.block).toHaveBeenLastCalledWith('lead','leads_loyalty_rate',{year:2025},expect.any(Object));expect(D.save.mock.calls.at(-1)[1].filters.leads_loyalty_rate.year).toBe(2025);
  document.querySelectorAll('dialog').forEach(node=>node.remove());click('[data-dashboard-filter=leads_trend]');form=document.querySelector('.dashboard-filter-form');select=form.querySelector('[name=destinations]');select.options[0].selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  expect(D.block.mock.calls.at(-1)[2].destinations).toEqual([9001]);expect(D.save.mock.calls.at(-1)[1].filters.leads_trend.destinations).toEqual([9001]);
});
test('shared dropdown internal checkbox events never become dashboard filters',async()=>{
  await activate();click('[data-dashboard-filter=leads_trend]');const form=document.querySelector('.dashboard-filter-form'),select=form.querySelector('[name=destinations]');
  // The reusable choice control emits its own checkbox change before notifying
  // the original select. Only that canonical select belongs to this form API.
  const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.name='crm-choice-generated-21';checkbox.value='9002';checkbox.checked=true;form.querySelector('.field-grid').append(checkbox);checkbox.dispatchEvent(new Event('change',{bubbles:true}));
  select.options[1].selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  const filters=D.save.mock.calls.at(-1)[1].filters.leads_trend;expect(filters).toEqual({...trend().defaults,destinations:[9002]});expect(D.block.mock.calls.at(-1)[2]).toEqual(filters);
  document.querySelectorAll('dialog').forEach(node=>node.remove());const card=root.querySelector('[data-dashboard-block=leads_trend]');Object.defineProperty(card,'clientWidth',{configurable:true,value:720});observers.find(observer=>observer.nodes.includes(card)).callback([{target:card}]);
  const inline=card.querySelector('.dashboard-inline-filters'),internal=document.createElement('input');internal.type='checkbox';internal.name='crm-choice-generated-22';inline.append(internal);const writes=D.save.mock.calls.length,reads=D.block.mock.calls.length;
  internal.dispatchEvent(new Event('change',{bubbles:true}));await tick();expect(D.save).toHaveBeenCalledTimes(writes);expect(D.block).toHaveBeenCalledTimes(reads);
  const granularity=inline.querySelector('[name=granularity]');granularity.value='day';granularity.dispatchEvent(new Event('change',{bubbles:true}));await tick();expect(D.save.mock.calls.at(-1)[1].filters.leads_trend).toEqual({...trend().defaults,destinations:[9002],granularity:'day'});
});
test('filter writes serialize versions and latest block response wins',async()=>{
  await activate();const pending=[];D.block.mockImplementation((page,id,filters,options)=>new Promise(resolve=>pending.push({resolve,filters,options})));let finishSave;const actualSave=D.save.getMockImplementation();D.save.mockImplementationOnce((...args)=>new Promise(resolve=>{finishSave=async()=>resolve(await actualSave(...args));}));
  click('[data-dashboard-block=leads_trend] [data-segment-value=bar]');await tick();click('[data-dashboard-block=leads_trend] [data-segment-value=line]');await tick();expect(D.save).toHaveBeenCalledTimes(1);expect(pending[0].options.signal.aborted).toBe(true);
  pending[1].resolve({...payload('leads_trend'),chart:{...payload('leads_trend').chart,labels:['Newest']}});await tick();pending[0].resolve({...payload('leads_trend'),chart:{...payload('leads_trend').chart,labels:['Old']}});await tick();expect(chart.render.mock.calls.at(-1)[1].labels).toEqual(['Newest']);
  await finishSave();await tick();expect(D.save).toHaveBeenCalledTimes(2);expect(D.save.mock.calls[1][2]).toBe('v2');
});
test('unconfirmed layout save retains draft and cannot repeat until explicit preference reconciliation',async()=>{
  await activate();click('[data-dashboard-config=start]');keyboard(root.querySelector('[data-dashboard-block=leads_trend] [data-drag-block]'),'End');D.save.mockRejectedValueOnce(Object.assign(Error('Résultat non confirmé'),{uncertain:true}));click('[data-dashboard-config=save]');await tick();
  expect(root.querySelector('.dashboard-grid').lastElementChild.dataset.dashboardBlock).toBe('leads_trend');expect(window.CrmNextDashboards.isEditing()).toBe(true);expect(root.querySelector('[data-dashboard-config=save]').disabled).toBe(true);expect(notice).not.toHaveBeenCalledWith('Disposition enregistrée');
  click('[data-dashboard-config=save]');await tick();expect(D.save).toHaveBeenCalledTimes(1);contexts.lead.version='v8';click('[data-dashboard-reconcile]');await tick();expect(root.querySelector('[data-dashboard-config=save]').disabled).toBe(false);expect(root.querySelector('.dashboard-grid').lastElementChild.dataset.dashboardBlock).toBe('leads_trend');click('[data-dashboard-config=save]');await tick();expect(D.save.mock.calls.at(-1)[2]).toBe('v8');
});
test('failed filter persistence reconciles displayed values to canonical filters while retaining only the active layout draft',async()=>{
  await activate();D.save.mockRejectedValueOnce(Object.assign(Error('Conflit de préférences'),{status:409}));
  click('[data-dashboard-filter=leads_loyalty_rate]');const form=document.querySelector('.dashboard-filter-form'),year=form.querySelector('[name=year]');year.value='2025';year.dispatchEvent(new Event('change',{bubbles:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] [data-dashboard-period]').textContent).toBe('2025');
  click('[data-dashboard-config=start]');keyboard(root.querySelector('[data-dashboard-block=leads_trend] [data-drag-block]'),'End');const draftOrder=[...root.querySelector('.dashboard-grid').children].map(node=>node.dataset.dashboardBlock);
  contexts.lead.preferences.filters.leads_loyalty_rate={year:2024};contexts.lead.version='v9';const savedLayout=[contexts.lead.preferences.layout[2],contexts.lead.preferences.layout[0],contexts.lead.preferences.layout[1]];contexts.lead.preferences.layout=savedLayout;
  click('[data-dashboard-reconcile]');await tick();
  expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] [data-dashboard-period]').textContent).toBe('2024');
  expect(D.block.mock.calls.at(-1)[2]).toEqual({year:2024});expect(D.save).toHaveBeenCalledTimes(1);
  expect(root.querySelector('[data-dashboard-preference-error]').hidden).toBe(true);expect([...root.querySelector('.dashboard-grid').children].map(node=>node.dataset.dashboardBlock)).toEqual(draftOrder);
  click('[data-dashboard-config=cancel]');expect([...root.querySelector('.dashboard-grid').children].map(node=>node.dataset.dashboardBlock)).toEqual(savedLayout.map(row=>row.id));
});
test('accessible chart values and metric values retain currency precision and unknown data',async()=>{
  const actual=D.block.getMockImplementation();D.block.mockImplementation(async(page,id,...args)=>id==='leads_trend'?{...payload(id),chart:{...payload(id).chart,format:'money',currency:'EUR',datasets:[{label:'Coût / lead',data:[5.25,null]}]}}:id==='leads_loyalty_rate'?{kind:'metrics',groups:[],metrics:[{label:'Coût',value:0.05,format:'money',currency:'EUR'}]}:actual(page,id,...args));
  await activate();expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] .dashboard-metric .sr-only').textContent).toBe('0,05 EUR');
  const rows=[...root.querySelectorAll('#dashboard-values-leads_trend tbody tr')];expect(rows[0].cells[1].textContent).toBe('5,25 EUR');expect(rows[1].cells[1].textContent).toBe('—');
});
describe('figures (#1780)',()=>{
  const figure=(key,value,options={})=>({key,label:key,value,format:'number',currency:null,detail:'',...options}),lead={lead:true},share={share:true};
  const groups=(values={})=>[
    {key:'in',title:'Entrées',metrics:[figure('got',1213,lead),figure('seen',48642),figure('rate',2.49,{...share,format:'percent',detail:'Vus → reçus',...values.rate})]},
    {key:'sold',title:'Ventes',metrics:[figure('paid',412,{...lead,...values.paid}),figure('got',1213),figure('left',396,lead),figure('fill',112.5,{...share,format:'percent',detail:'9 / 8 places'})]},
    {key:'cost',title:'Budget',metrics:[figure('total',1218312.45,{format:'money',currency:'MAD'}),figure('each',4.5,{format:'money',currency:'MAD'}),figure('none',null,{format:'money',currency:'MAD'}),figure('zero',0,{format:'money',currency:'MAD'})]}];
  const show=async(next,row=definition('board','performance',['range'],{start:'2026-12-01',end:'2026-12-31'}))=>{definitionRows=[row];D.block.mockImplementation(async()=>({kind:row.kind,metrics:[],groups:[],notices:[],...next()}));await activate();return root.querySelector('[data-dashboard-block]');};
  const seen=node=>[...node.querySelectorAll('.dashboard-metric')].map(row=>(row.matches('.is-line')?'- ':'')+(row.querySelector(':scope > span')?.textContent||'')+' '+(row.querySelector('.dashboard-figure')||row.querySelector('strong')).textContent);
  test('each column has one big figure and its lines; the unit, the bar and the exact amount go with them',async()=>{
    const card=await show(()=>({groups:groups()})),tiles=[...card.querySelectorAll('.dashboard-performance > section')];
    expect(card.querySelector('.dashboard-performance').dataset.tileColumns).toBe('4');expect(tiles.map(tile=>tile.className)).toEqual(['','is-double','']);
    expect(seen(card)).toEqual(['got 1\u00a0213','- seen 48\u00a0642','- rate 2,5%','paid 412','- got 1\u00a0213','left 396','- fill 112,5%','total 1\u00a0218\u00a0312MAD','- each 4,50MAD','- none —','- zero 0MAD']);
    // Above 100 % the number stays true and the bar is full; a figure without `share` has no bar.
    expect([...card.querySelectorAll('[data-share]')].map(bar=>[bar.dataset.share,bar.style.transform])).toEqual([['2.49','translateX(-97.51%)'],['100','translateX(0%)']]);expect([...card.querySelectorAll('.dashboard-share small')].map(node=>node.textContent)).toEqual(['Vus → reçus','9 / 8 places']);
    const total=tiles[2].querySelector('strong');expect(total.title).toBe(formatValue(1218312.45,{format:'money',currency:'MAD'}));expect(total.querySelector('.sr-only').textContent).toBe(total.title);expect(total.querySelector('.dashboard-figure').getAttribute('aria-hidden')).toBe('true');expect(tiles[2].querySelectorAll('strong[title]')).toHaveLength(1);expect(total.className).toBe('is-long');expect(tiles[0].querySelector('.is-long')).toBeNull();
  });
  test('a loading block has the shape of its tiles, then keeps the height it had',async()=>{
    let answer;const row={...definition('board','performance',['range'],{start:'2026-12-01',end:'2026-12-31'}),skeleton:{tiles:[1,2,1],note:true}};
    definitionRows=[row];D.block.mockImplementation(()=>new Promise(resolve=>{answer=()=>resolve({kind:'performance',metrics:[],notices:['Source'],groups:groups()});}));
    await window.CrmNextDashboards.activate('overview');await tick();const card=root.querySelector('[data-dashboard-block]'),body=card.querySelector('.dashboard-block-content'),shape=()=>[...body.querySelectorAll('.dashboard-performance > section')].map(tile=>[tile.className,tile.querySelectorAll('.dashboard-figures').length]);
    const loading=body.querySelector('[role=status]');expect(loading.style.minHeight).toBe('');expect(loading.querySelector('.dashboard-performance').dataset.tileColumns).toBe('4');expect(loading.querySelector('.dashboard-data-note')).not.toBeNull();const expected=shape();
    answer();await tick();expect(body.querySelector('[role=status]')).toBeNull();expect(shape()).toEqual(expected);
    Object.defineProperty(body,'clientHeight',{configurable:true,value:280});body.style.padding='4px 16px 16px';card.querySelector('[data-dashboard-filter]').click();document.querySelector('.dashboard-filter-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
    expect(body.querySelector('[role=status]').style.minHeight).toBe('260px');answer();await tick();expect(body.querySelector('[role=status]')).toBeNull();
  });
  test('an unknown share is a dash without a bar, and a label that repeats the block’s title is left out',async()=>{
    const row=definition('loyal');let card=await show(()=>({metrics:[figure('rate',null,{...share,label:'loyal',format:'percent',detail:'0 / 0'})]}),row);
    expect(seen(card)).toEqual([' —']);expect(card.querySelector('.is-unknown')).not.toBeNull();expect(card.querySelector('.dashboard-track')).toBeNull();expect(card.querySelector('.dashboard-share').textContent).toBe('0 / 0');
  });
  test('a filter counts from the old figures, an automatic refresh does not count',async()=>{
    let values={};const card=await show(()=>({groups:groups(values)})),from=()=>[...card.querySelectorAll('[data-count]')].slice(0,4).map(node=>node.dataset.from);
    expect(from()).toEqual(['0','0','0','0']);const runs=motion.count.mock.calls.length;
    values={paid:{value:500}};const now=Date.now();jest.spyOn(Date,'now').mockReturnValue(now+31000);await window.CrmNextDashboards.heartbeat();await tick();Date.now.mockRestore();
    expect(seen(card)[3]).toBe('paid 500');expect(motion.count).toHaveBeenCalledTimes(runs);
    values={paid:{value:90},rate:{value:null}};card.querySelector('[data-dashboard-filter]').click();document.querySelector('.dashboard-filter-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
    expect(seen(card)[3]).toBe('paid 90');expect(from()).toEqual(['1213','48642','500','1213']);expect(motion.count).toHaveBeenCalledTimes(runs+1);
  });
});
test('quiet heartbeat preserves unchanged chart DOM and skips while editing or a dialog is open',async()=>{
  await activate();const node=root.querySelector('.dashboard-chart'),renders=chart.render.mock.calls.length,counts=motion.count.mock.calls.length,initial=D.block.mock.calls.length;
  await window.CrmNextDashboards.heartbeat();await tick();expect(D.block.mock.calls.length).toBe(initial+3);expect(root.querySelector('.dashboard-chart')).toBe(node);expect(chart.render).toHaveBeenCalledTimes(renders);expect(motion.count).toHaveBeenCalledTimes(counts);
  click('[data-dashboard-config=start]');await window.CrmNextDashboards.heartbeat();expect(D.block.mock.calls.length).toBe(initial+3);click('[data-dashboard-config=cancel]');click('[data-dashboard-filter=leads_trend]');await window.CrmNextDashboards.heartbeat();expect(D.block.mock.calls.length).toBe(initial+3);
});
test('page switch rejects stale context and block requests without flashing another dashboard',async()=>{
  let finish;D.context.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));const first=window.CrmNextDashboards.activate('lead');await window.CrmNextDashboards.activate('sales');await tick();finish({...context('lead'),definitions:[definition('old','metrics')]});await first;await tick();expect(root.getAttribute('aria-label')).toBe('Ventes');expect(root.querySelector('[data-dashboard-block=old]')).toBeNull();
  const pending=[];D.block.mockImplementation((page,id,filters,options)=>new Promise(resolve=>pending.push({resolve,options})));click('[data-dashboard-block=leads_trend] [data-segment-value=bar]');await tick();expect(window.CrmNextDashboards.deactivate()).toBe(true);expect(pending[0].options.signal.aborted).toBe(true);pending[0].resolve(payload('leads_trend'));await tick();expect(root.hidden).toBe(true);
});
test('one failed block has a scoped retry and does not prevent other blocks rendering',async()=>{
  const actual=D.block.getMockImplementation();D.block.mockImplementation(async(...args)=>{if(args[1]==='leads_trend')throw Error('Analytique indisponible');return actual(...args);});await activate();
  expect(root.querySelector('[data-dashboard-block=leads_trend] [role=alert]').textContent).toContain('Analytique indisponible');expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] .dashboard-metric')).not.toBeNull();D.block.mockImplementation(actual);click('[data-dashboard-retry=leads_trend]');await tick();expect(root.querySelector('[data-dashboard-block=leads_trend] .dashboard-chart')).not.toBeNull();
});
test('a block linked to a page shows « Détails » only when the account may open that page (#651)',async()=>{
  definitionRows[2].link={page:'dashboard-marketing-costs',label:'Détails',title:'Détails des coûts publicitaires'};
  await activate('marketing');expect(root.querySelector('[data-dashboard-block=leads_trend] .dashboard-block-link')).toBeNull();
  expect(root.querySelector('[data-dashboard-block=leads_loyalty_rate] .dashboard-block-link')).toBeNull();
  window.CrmNextDashboards.deactivate();window.CrmNextConfig.allowedPages=[...window.CrmNextConfig.allowedPages,'dashboard-marketing-costs'];await activate('marketing');
  const link=root.querySelector('[data-dashboard-block=leads_loyalty_rate] .dashboard-block-link');
  expect(link.getAttribute('href')).toBe('/CRM/dashboard-marketing-costs');expect(link.getAttribute('aria-label')).toBe('Détails des coûts publicitaires');expect(link.textContent.trim()).toBe('Détails');
  expect(link.closest('.dashboard-block-tools')).not.toBeNull();expect(root.querySelectorAll('.dashboard-block-link')).toHaveLength(1);
});
test('the dashboards navigation and page label come from the configured pages the account may open (#1095)',async()=>{
  await activate('sales');expect([...root.querySelectorAll('[data-dashboard-route]')].map(button=>[button.dataset.dashboardRoute,button.textContent.trim()])).toEqual([['overview','Vue d’ensemble'],['lead','Leads'],['sales','Ventes'],['marketing','Marketing']]);expect(root.getAttribute('aria-label')).toBe('Ventes');
  window.CrmNextDashboards.deactivate();window.CrmNextConfig.dashboards.pages=[{key:'stock',page:'dashboard-stock',label:'Stock'},{key:'lead',page:'dashboard-lead',label:'Leads'}];window.CrmNextConfig.allowedPages=['dashboard-stock'];
  await activate('stock');expect(D.context).toHaveBeenLastCalledWith('stock');expect([...root.querySelectorAll('[data-dashboard-route]')].map(button=>button.dataset.dashboardRoute)).toEqual(['stock']);expect(root.getAttribute('aria-label')).toBe('Stock');
});
test('upcoming fill: Voir plus opens every edition in the scrolling list; an optional period starts empty and clears (#1100)',async()=>{
  const row=id=>({id,title:'Édition '+id,date:'2026-12-'+String(id).padStart(2,'0'),fill_rate:40,occupied:4,objective:10});
  const upcoming=definition('ov_upcoming_fill','upcoming',['range','destinations'],{start:'',end:'',destinations:[]},{range:{min:'2026-11-23'}});
  definitionRows=[upcoming];D.block.mockImplementation(async(page,id,filters)=>filters.start?{kind:'upcoming',metrics:[],groups:[],notices:[],rows:[],more:[],total:0}:{kind:'upcoming',metrics:[],groups:[],notices:[],rows:[row(1),row(2)],more:[row(3),row(4),row(5)],total:5});
  for(const name of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js'])window.eval(read(name));
  await activate('overview');const card=root.querySelector('[data-dashboard-block=ov_upcoming_fill]'),titles=()=>[...card.querySelectorAll('.dashboard-fill-row a')].map(link=>link.textContent);
  expect(titles()).toEqual(['Édition 1','Édition 2']);expect(card.querySelector('[data-dashboard-period]').textContent).toBe('');
  click('[data-dashboard-more=ov_upcoming_fill]');expect(titles()).toHaveLength(5);expect(card.querySelector('.dashboard-fill-list').classList.contains('is-expanded')).toBe(true);
  let more=card.querySelector('[data-dashboard-more]');expect([more.textContent,more.getAttribute('aria-expanded'),document.activeElement]).toEqual(['Voir moins','true',more]);expect(D.block).toHaveBeenCalledTimes(1);
  click('[data-dashboard-more=ov_upcoming_fill]');expect(titles()).toHaveLength(2);expect(card.querySelector('[data-dashboard-more]').textContent).toBe('Voir plus (3)');
  click('[data-dashboard-filter=ov_upcoming_fill]');let form=document.querySelector('.dashboard-filter-form'),input=form.querySelector('[name=range]');
  expect([input.value,input.placeholder,form.querySelector('[data-dashboard-range-clear]').hidden]).toEqual(['','Toutes les dates',true]);
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();expect(D.save.mock.calls.at(-1)[1].filters.ov_upcoming_fill).toEqual({start:'',end:'',destinations:[]});
  document.querySelectorAll('dialog').forEach(node=>node.remove());click('[data-dashboard-filter=ov_upcoming_fill]');form=document.querySelector('.dashboard-filter-form');input=form.querySelector('[name=range]');const picker=window.jQuery(input).data('daterangepicker'),month=picker.leftCalendar.month.format('YYYY-MM');
  const day=value=>[...picker.container[0].querySelectorAll('.drp-calendar.left td.available:not(.off)')].find(node=>node.textContent===String(value));
  day(24).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));day(27).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));
  expect([input.value,form.querySelector('[data-dashboard-range-clear]').hidden]).toEqual([`${month}-24 — ${month}-27`,false]);
  form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();expect(D.save.mock.calls.at(-1)[1].filters.ov_upcoming_fill).toMatchObject({start:`${month}-24`,end:`${month}-27`});
  expect(card.querySelector('.dashboard-empty').textContent).toContain('Aucune édition pour ces filtres');
  document.querySelectorAll('dialog').forEach(node=>node.remove());click('[data-dashboard-filter=ov_upcoming_fill]');form=document.querySelector('.dashboard-filter-form');form.querySelector('[data-dashboard-range-clear]').click();
  expect(form.querySelector('[name=range]').value).toBe('');form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
  expect(D.save.mock.calls.at(-1)[1].filters.ov_upcoming_fill).toEqual({start:'',end:'',destinations:[]});expect(titles()).toEqual(['Édition 1','Édition 2']);
});
test('an application renderer draws its own block kind, binds each paint and releases on repaint and page close (#1238)',async()=>{
  const released=jest.fn(),html=jest.fn((data,helpers)=>`<table><caption>${helpers.esc(helpers.title)}</caption><tbody>${data.rows.map(row=>`<tr><td>${helpers.esc(row.name)}</td><td>${helpers.number(row.cpl)}</td></tr>`).join('')}</tbody></table><button type="button" aria-expanded="false">Même destination</button>`);
  const bind=jest.fn((content,{id})=>{const button=content.querySelector('button'),toggle=()=>button.setAttribute('aria-expanded','true');button.addEventListener('click',toggle);return()=>{button.removeEventListener('click',toggle);released(id);};});
  window.CrmNextHooks.provide('dashboardRenderers',{campaigns:{html,bind}});
  try{
    let rows=[{name:'<Hiver>',cpl:12.5}];definitionRows.push(definition('mkt_campaigns','campaigns',['range'],{start:'2026-11-01',end:'2026-11-23'}));
    const base=D.block.getMockImplementation();D.block.mockImplementation(async(page,id)=>id==='mkt_campaigns'?{kind:'campaigns',metrics:[],groups:[],notices:[],rows:copy(rows)}:base(page,id));
    await activate('marketing');const card=root.querySelector('[data-dashboard-block=mkt_campaigns]'),content=card.querySelector('.dashboard-block-content');
    expect(card.querySelector('caption').textContent).toBe('mkt_campaigns');expect(card.querySelector('td').textContent).toBe('<Hiver>');expect(card.querySelector('.dashboard-empty')).toBeNull();
    expect(html).toHaveBeenCalledWith(expect.objectContaining({kind:'campaigns'}),expect.objectContaining({id:'mkt_campaigns',title:'mkt_campaigns'}));
    expect(bind).toHaveBeenCalledTimes(1);expect(bind.mock.calls[0][0]).toBe(content);
    content.querySelector('button').click();expect(content.querySelector('button').getAttribute('aria-expanded')).toBe('true');
    await window.CrmNextDashboards.heartbeat();await tick();expect(bind).toHaveBeenCalledTimes(1);expect(released).not.toHaveBeenCalled();
    rows=[{name:'Été',cpl:9}];const now=Date.now();jest.spyOn(Date,'now').mockReturnValue(now+31000);await window.CrmNextDashboards.heartbeat();await tick();Date.now.mockRestore();
    expect(released).toHaveBeenCalledTimes(1);expect(bind).toHaveBeenCalledTimes(2);expect(content.querySelector('td').textContent).toBe('Été');
    window.CrmNextDashboards.deactivate();expect(released).toHaveBeenCalledTimes(2);
  }finally{window.CrmNextHooks.provide('dashboardRenderers',undefined);}
});
test('without a renderer an unknown block kind shows the empty state (#1238)',async()=>{
  definitionRows.push(definition('mkt_campaigns','campaigns'));const base=D.block.getMockImplementation();
  D.block.mockImplementation(async(page,id)=>id==='mkt_campaigns'?{kind:'campaigns',metrics:[],groups:[],notices:[],rows:[{name:'Hiver'}]}:base(page,id));
  await activate('marketing');expect(root.querySelector('[data-dashboard-block=mkt_campaigns] .dashboard-empty')).not.toBeNull();
});
