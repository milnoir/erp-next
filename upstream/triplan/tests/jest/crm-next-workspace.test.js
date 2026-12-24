const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
let config,dt,currentRows=[],info,drawHandlers;

beforeEach(()=>{
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  sessionStorage.clear();currentRows=[];info={page:0,recordsDisplay:0,recordsTotal:0};drawHandlers=[];
  window.userPrefs={};window.currentUserPrefs={};
  window.PrototypeLayout={page:()=> 'leads',onResize:()=>{},refresh:()=>{}};
  window.PrototypeControls={enhance:()=>{}};
  window.PrototypeRecords={empty:()=>'<p>Aucun résultat</p>'};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),selection:jest.fn((bar,count)=>{bar.hidden=!count;}),dependencies:async()=>{},toolbar:()=>{},scrollbar:()=>{},capabilities:jest.fn()};
  window.updateUserPrefs=()=>{};window.setAdminDatatableZoomPref=()=>{};
  window.applyAdminDatatableColumnWidths=jest.fn();
  window.TriplanDatatableChrome={mount:()=>{
    const toolbar=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';
    const menu=document.createElement('div');menu.innerHTML='<div class="crm-table-display-settings"><label><select aria-label="Lignes par page"><option>20</option><option>50</option></select></label></div>';
    const footer=document.createElement('div');footer.innerHTML='<nav></nav>';
    return{toolbar,menu,footer,exportButton:document.createElement('button')};
  }};
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{
    config=options;
    const element=document.createElement('table');element.id='sample-leads-table';element.innerHTML='<thead><tr><th>Nom</th></tr></thead><tbody></tbody>';document.querySelector('#sample-datatable').append(element);
    const page=jest.fn(()=>dt);page.info=()=>info;page.len=()=>20;
    dt={_triplanTableElement:element,_triplanColumnWidthPrefsKey:'test-column-widths',_triplanColFilters:{},page,columns:{adjust:()=>{}},on:(event,handler)=>{if(event.startsWith('draw'))drawHandlers.push(handler);},rows:()=>({data:()=>({toArray:()=>currentRows})}),row:row=>({data:()=>currentRows.find(item=>String(item.id)===row.dataset.id)}),search:()=>'',ajax:{reload:jest.fn()},draw:()=>{}};
    return{getDatatable:()=>dt};
  })};
  window.eval(read('workspace.js'));
});
afterEach(()=>{document.body.replaceChildren();delete window.PrototypeWorkspace;delete window.TriplanNextConfig;delete window.TriplanNextFormat;delete window.TriplanNextData;delete window.resolveAdminDatatablePrefsKey;});

function apply(payload){
  currentRows=payload.data;info={page:2,recordsDisplay:payload.recordsFiltered,recordsTotal:payload.recordsTotal};
  config.onDraw();drawHandlers.forEach(callback=>callback());
}
function renderCards(rows){document.querySelector('#lead-list').innerHTML=rows.map(row=>`<li class="lead-row" data-lead="${row.id}">${row.name}</li>`).join('');window.PrototypeWorkspace.update(rows,null,()=>{});}

test('restoring a full-width live layout cannot mount a local table before the server provider',async()=>{
  let resize;window.TriplanNextConfig={user:{id:7},route:{page:'leads'}};
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,value:1100});
  window.PrototypeLayout={page:()=> 'leads',onResize:callback=>{resize=callback;},refresh:()=>resize()};
  window.TriplanAdminDatatableFramework.mount.mockClear();window.eval(read('workspace.js'));await Promise.resolve();
  expect(window.TriplanAdminDatatableFramework.mount).not.toHaveBeenCalled();
  await window.PrototypeWorkspace.setProvider({load:jest.fn(async()=>({rows:[],total:0,filtered:0}))});
  expect(window.TriplanAdminDatatableFramework.mount).toHaveBeenCalledTimes(1);expect(config.mode).toBe('server');
  expect(document.querySelector('#table-region').hidden).toBe(false);expect(document.querySelector('#lead-list').hidden).toBe(true);
});

test('server pagination keeps all current-page cards and displays the full result count',async()=>{
  const rows=[{id:41,name:'Lina',payment:'Payé'},{id:42,name:'Nora',payment:'En attente'}];
  const load=jest.fn(async()=>({rows,total:800,filtered:500}));
  await window.PrototypeWorkspace.setProvider({load,onRows:renderCards});
  expect(config.mode).toBe('server');
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(window.applyAdminDatatableColumnWidths).toHaveBeenCalledWith(dt._triplanTableElement,'test-column-widths');
  expect(window.userPrefs['test-column-widths'].name).toBe(190);
  expect(config.columns.filter(column=>column.orderable).map(column=>column.name)).toEqual(['name','date','score','phone','email','id','reserved','utm_source']);
  expect(config.columns.some(column=>column.name==='total')).toBe(false);
  expect(config.columns.find(column=>column.name==='trip').filterConfig).toMatchObject({type:'multi-select',options:expect.any(Function)});
  dt._triplanColFilters={status:{type:'multi-select',values:['Confirmé']}};dt._triplanSortState={col:'date',dir:'desc'};
  await config.serverDatatableOverrides.ajax({draw:3,start:40,length:20,search:{value:'Lina'}},apply);
  await Promise.resolve();
  expect(load).toHaveBeenCalledWith(expect.objectContaining({start:40,length:20,search:'Lina',filters:dt._triplanColFilters,sort:dt._triplanSortState}));
  expect(document.querySelector('#list-page-range').textContent).toBe('41 à 60 / 500');
  expect([...document.querySelectorAll('#lead-list .lead-row')].every(row=>!row.hidden)).toBe(true);
  expect(document.querySelector('#result-count').textContent).toBe('500 leads');
  expect(dt.ajax.reload).not.toHaveBeenCalled();
  await window.PrototypeWorkspace.reload({reset:true});expect(dt.ajax.reload).toHaveBeenCalledWith(null,true);
});

test.each(['Enter',' '])('server rows open with %p after mount without stealing nested controls',async key=>{
  const onOpen=jest.fn();currentRows=[{id:41,name:'Lina'}];
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:currentRows,total:1,filtered:1})});
  dt._triplanTableElement.tBodies[0].innerHTML='<tr data-id="41"><td>Lina</td><td><button>Contact</button><input type="checkbox"><a href="#contact">Contact</a><span contenteditable="true">Note</span></td></tr>';
  window.PrototypeWorkspace.update(currentRows,null,onOpen);
  const row=dt._triplanTableElement.tBodies[0].rows[0];expect(row.tabIndex).toBe(0);
  row.focus();const activate=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});row.dispatchEvent(activate);
  expect(onOpen).toHaveBeenCalledWith(41);expect(activate.defaultPrevented).toBe(true);onOpen.mockClear();
  for(const target of row.querySelectorAll('button,input,a,[contenteditable]')){
    const event=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});target.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);
  }
  row.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,repeat:true}));
  row.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,ctrlKey:true}));
  expect(onOpen).not.toHaveBeenCalled();
  currentRows=[];dt._triplanTableElement.tBodies[0].innerHTML='<tr><td class="dt-empty">Aucun résultat</td></tr>';
  window.PrototypeWorkspace.update([],null,onOpen);
  const empty=dt._triplanTableElement.tBodies[0].rows[0];expect(empty.tabIndex).toBe(-1);
  empty.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true}));expect(onOpen).not.toHaveBeenCalled();
});

test('unknown server totals show an unavailable state instead of a false zero count',async()=>{
  const onError=jest.fn(),onRows=jest.fn(renderCards);
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:null,filtered:null}),onRows,onError});
  await config.serverDatatableOverrides.ajax({draw:1,start:0,length:20},apply);await Promise.resolve();
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onRows.mock.calls[0][1]).toMatchObject({recordsTotal:null,recordsFiltered:null,error:expect.any(Error)});
  expect(document.querySelector('#result-count').textContent).toBe('Résultats indisponibles');
  expect(document.querySelector('#list-page-range').textContent).toBe('—');
});

test('a stale response cannot overwrite the page selected by the newer query',async()=>{
  const resolves=[],onRows=jest.fn(),first=jest.fn(),second=jest.fn();
  await window.PrototypeWorkspace.setProvider({load:()=>new Promise(resolve=>resolves.push(resolve)),onRows});
  const earlier=config.serverDatatableOverrides.ajax({draw:1,start:0,length:20},first);await Promise.resolve();
  const newer=config.serverDatatableOverrides.ajax({draw:2,start:0,length:20},second);await Promise.resolve();
  resolves[1]({rows:[{id:2}],total:12,filtered:12});await newer;
  resolves[0]({rows:[{id:1}],total:80,filtered:80});await earlier;
  expect(first).not.toHaveBeenCalled();expect(second).toHaveBeenCalledTimes(1);
  expect(onRows).toHaveBeenCalledTimes(1);expect(onRows.mock.calls[0][0]).toEqual([{id:2}]);
});

test('all 29 group columns are configurable, escaped, and exported from raw server rows',async()=>{
  window.fetch=jest.fn();window.eval(read('format.js'));window.eval(read('transport.js'));window.eval(read('live-data.js'));
  window.PrototypeRecords.presence=()=>'';window.PrototypeLeadDetails={gender:()=>'',badge:value=>value};
  window.TriplanNextConfig={finance:{methods:{transfer:{slug:'transfer',label:'Virement',enabled:true}}}};
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(config.columns).toHaveLength(29);
  expect(config.columns.map(column=>column.name)).toEqual(expect.arrayContaining(['age','reserved','reservationTime','custom_options','first_payment_method','real_payment_method','explicit_source','utm_source','last_ad','first_touch_at','last_ad_at','first_time','first_hike','client_note','sales_note','cancelation_reason','whatsapp_group']));
  expect(config.hiddenColumns).toBeUndefined();expect(window.userPrefs.prototypeLeadsCols).not.toContain('client_note');expect(window.userPrefs.prototypeLeadsCols).toContain('name');
  expect(window.userPrefs.prototypeLeadsCols).toContain('last_ad');
  const raw={id:42,first_name:'Test',last_name:'Person',date_key:'20261124',reservation_date_key:'20261106',reservation_time:'09:04',status:'confirmed',payment_status:'paid',sex:'F',first_payment_method:'transfer',real_payment_method:'transfer_automatic',sales_note:'<script>bad</script>',whatsapp_group:{label:'Présence confirmée manuellement',ok:true}};
  const cell=key=>config.columns.find(column=>column.name===key);
  expect(cell('name').exportValue(raw)).toBe('Test Person');expect(cell('date').exportValue(raw)).toBe('24 novembre 2026');
  expect(cell('reserved').render(undefined,'sort',raw)).toBe('2026-11-06');expect(cell('reservationTime').exportValue(raw)).toBe('09:04');
  expect(cell('payment').exportValue(raw)).toBe('Payé');expect(cell('gender').exportValue(raw)).toBe('Femme');
  const gender=document.createElement('div');gender.innerHTML=cell('gender').render(undefined,'display',raw);
  expect(gender.querySelector('.gender-value--female').textContent).toBe('Femme');expect(gender.querySelector('i').getAttribute('aria-hidden')).toBe('true');
  expect(cell('first_payment_method').exportValue(raw)).toBe('Virement');expect(cell('real_payment_method').exportValue(raw)).toBe('Virement automatique');
  expect(cell('sales_note').render(undefined,'display',raw)).toContain('&lt;script&gt;');
  expect(cell('whatsapp_group')).toMatchObject({filterable:false,orderable:false});expect(cell('whatsapp_group').exportValue(raw)).toBe('Présence confirmée manuellement');
  expect(cell('id').render(undefined,'display',raw)).toContain('data-copy-lead-id="42"');
  expect(await cell('first_payment_method').filterConfig.options()).toEqual([{value:'transfer',label:'Virement'}]);
});

test.each([['product',['count','ca','voyage','city']],['products',['count','ca','voyage','city']],['activities',['trip','date','first_payment_method']],['vip',['for','people','end_date']],['business',['organisation','activity_type','duration','requested_date']],['teambuilding',['organisation','activity_type','duration','requested_date']]])('%s collection exposes its real production fields without unrelated group fields',async(pipeline,fields)=>{
  window.TriplanNextConfig={route:{pipeline}};
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(config.columns.map(column=>column.name)).toEqual(expect.arrayContaining(fields));expect(config.columns.some(column=>column.name==='room')).toBe(false);
  if(pipeline==='vip')expect(config.columns.find(column=>column.name==='end_date').filterable).toBe(false);
});

test('the last ad clicked joins saved visible columns once, then stays the user\'s choice (#1276)',async()=>{
  const before=['name','trip','date','status','payment','gender','phone','email','id','departure','room','age','reserved','reservationTime','custom_options','first_payment_method','real_payment_method','explicit_source','utm_source','first_time','first_hike','client_note','sales_note','cancelation_reason','whatsapp_group'];
  window.userPrefs={prototypeLeadsCols:['name','phone'],prototypeLeadsColsSchema:before};
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(window.userPrefs.prototypeLeadsCols).toEqual(['name','phone','last_ad','first_touch_at','last_ad_at','score']);
  const cell=document.createElement('div');cell.innerHTML=config.columns.find(column=>column.name==='last_ad').render(undefined,'display',{last_ad:'Meta · <b>IMSFRANE</b>'});
  expect(cell.querySelector('b')).toBeNull();expect(cell.textContent).toBe('Meta · <b>IMSFRANE</b>');expect(cell.firstElementChild.title).toBe('Meta · <b>IMSFRANE</b>');
  expect(config.columns.find(column=>column.name==='last_ad')).toMatchObject({visibilityGroup:'Qualification',filterable:false});
});

test('a user who hid the last ad column keeps it hidden (#1276)',async()=>{
  const current=['name','trip','date','status','payment','score','gender','phone','email','id','departure','room','age','reserved','reservationTime','custom_options','first_payment_method','real_payment_method','explicit_source','utm_source','last_ad','first_touch_at','last_ad_at','first_time','first_hike','client_note','sales_note','cancelation_reason','whatsapp_group'];
  window.userPrefs={prototypeLeadsCols:['name','phone'],prototypeLeadsColsSchema:current};
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(config.columns.map(column=>column.name)).toEqual(current);
  expect(window.userPrefs.prototypeLeadsCols).toEqual(['name','phone']);
});

test('the first touch and last ad dates join once after #1276, while a hidden last ad column stays hidden (#1414)',async()=>{
  const after1276=['name','trip','date','status','payment','gender','phone','email','id','departure','room','age','reserved','reservationTime','custom_options','first_payment_method','real_payment_method','explicit_source','utm_source','last_ad','first_time','first_hike','client_note','sales_note','cancelation_reason','whatsapp_group'];
  window.userPrefs={prototypeLeadsCols:['name','phone'],prototypeLeadsColsSchema:after1276};
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(window.userPrefs.prototypeLeadsCols).toEqual(['name','phone','first_touch_at','last_ad_at','score']);
  const cell=name=>config.columns.find(column=>column.name===name);
  expect(cell('first_touch_at')).toMatchObject({title:'Premier contact',visibilityGroup:'Qualification',filterable:false});
  expect(cell('last_ad_at')).toMatchObject({title:'Dernière pub · date',visibilityGroup:'Qualification',filterable:false});
  expect(cell('last_ad_at').exportValue({last_ad_at:'16 December 2026 13:00'})).toBe('16 December 2026 13:00');
});

test.each([false,true])('column schema migration preserves reordered visible columns and pins with scoped=%s',async scoped=>{
  window.userPrefs={prototypeLeadsCols:[0,9,7,6],prototypeLeadsColsOrder:[9,0,7,1,2,3,4,5,6,8,10,11],prototypeLeadsColsPins:{left:['9','name'],right:['phone','total']},prototypeLeadsColsWidths:{name:250,7:180,total:120},prototypeLeadsColsSort:{col:'phone',dir:'desc'},prototypeLeadsColsColFilters:{phone:{type:'text',value:'060'},total:{type:'number',value:100}}};
  const prefix='prototypeLeadsCols',key=scoped?prefix+'__sample-leads-table':prefix;
  if(scoped){window.resolveAdminDatatablePrefsKey=jest.fn(()=>key);window.userPrefs=Object.fromEntries(Object.entries(window.userPrefs).map(([field,value])=>[field.replace(prefix,key),value]));}
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(config.columnPrefsKey).toBe(key);
  const prefs=Object.fromEntries(Object.entries(window.userPrefs).map(([field,value])=>[field.replace(key,prefix),value])),names=config.columns.map(column=>column.name);
  expect(prefs.prototypeLeadsCols).toEqual(['name','id','phone','last_ad','first_touch_at','last_ad_at','score']);
  expect(prefs.prototypeLeadsColsOrder.map(index=>names[index]).slice(0,4)).toEqual(['id','name','phone','trip']);
  expect(new Set(prefs.prototypeLeadsColsOrder).size).toBe(29);
  expect(prefs.prototypeLeadsColsPins).toEqual({left:['id','name'],right:['phone']});
  expect(prefs.prototypeLeadsColsWidths).toEqual({name:250,phone:180});expect(prefs.prototypeLeadsColsSort).toEqual({col:'phone',dir:'desc'});
  expect(prefs.prototypeLeadsColsColFilters).toEqual({phone:{type:'text',value:'060'}});expect(prefs.prototypeLeadsColsSchema).toEqual(names);
  // No hiddenByDefault flag may override the user selecting a newly added column.
  expect(config.hiddenColumns).toBeUndefined();expect(config.columns.find(column=>column.name==='custom_options').alwaysHidden).toBeUndefined();
});

test('real shared preference resolution and visibility allow newly added columns after migration',async()=>{
  const key='prototypeLeadsCols__sample-leads-table';
  window.userPrefs={[key]:['name','id','phone'],[key+'Order']:[9,0,7,1,2,3,4,5,6,8,10,11],[key+'Pins']:{left:['id'],right:['phone']}};
  const source=read('vendor/table-core.js').replace(/\r/g,''),extract=name=>source.slice(source.indexOf(`function ${name}(`)).split('\n}\n')[0]+'\n}';
  const functions=['sanitizeAdminDomId','getAdminDatatableDebugKey','getAdminDatatablePrefsScopeKey','cloneAdminUserPrefValue','resolveAdminDatatablePrefsKey','getAdminDatatableColumnId','getAdminDatatableColumnKey','getAdminDatatableColumnBooleanFlag','isAdminDatatableColumnToggleable','getAdminDatatableColumnTitle','isAdminDatatableColumnAlwaysHidden','normalizeAdminVisibleColumnPrefs','getAdminDatatableColumnsMeta','getAdminDatatableDesiredVisiblePrefs','getAdminDatatableDesiredVisibilitySnapshot'];
  const core=new Function('userPrefs',functions.map(extract).join('\n')+';return {resolve:resolveAdminDatatablePrefsKey,visibility:getAdminDatatableDesiredVisibilitySnapshot};')(window.userPrefs);
  window.resolveAdminDatatablePrefsKey=core.resolve;
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  expect(config.columnPrefsKey).toBe(key);expect(window.userPrefs[key+'Order']).toHaveLength(29);
  expect(window.userPrefs[key+'Order'].slice(0,3).map(index=>config.columns[index].name)).toEqual(['id','name','phone']);
  const actual={_triplanColumnPrefsKey:key,_triplanColumnsMeta:config.columns.map((column,index)=>({...column,columnId:column.name,columnKey:column.name,originalIndex:index,hiddenByDefault:config.hiddenColumns?.includes(column.name)||false}))};
  const visible=()=>core.visibility(actual).find(column=>column.columnKey==='client_note').shouldBeVisible;
  expect(visible()).toBe(false);window.userPrefs[key].push('client_note');expect(visible()).toBe(true);
  window.userPrefs[key]=window.userPrefs[key].filter(name=>name!=='client_note');expect(visible()).toBe(false);
});

test('the score is a sortable column with its reasons, exported as a number, for the products that have one (#992)',async()=>{
  window.eval(read('lead-details.js'));
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  const column=config.columns.find(item=>item.name==='score'),row={score:{value:72,level:'high',priority:true,amount:2400,base:50,reasons:[{label:'Voyage à <b>plusieurs</b>',points:10},{label:'Venu d’une publicité',points:-10}]}};
  expect(column).toMatchObject({title:'Score',orderable:true,filterable:false,visibilityGroup:'Qualification'});
  const cell=document.createElement('div');cell.innerHTML=column.render(undefined,'display',row);
  expect(cell.querySelector('b')).toBeNull();expect(cell.querySelector('.lead-score').dataset.level).toBe('high');expect(cell.querySelector('.sr-only').textContent).toBe('Score 72 sur 100');
  expect(cell.querySelector('.lead-score').title).toBe('Score 72 sur 100 : Voyage à <b>plusieurs</b> (+10), Venu d’une publicité (−10)');
  expect(cell.querySelector('.lead-score-amount').textContent.replace(/\s/g,' ')).toBe('2 400 MAD');
  expect([column.exportValue(row),column.exportValue({score:null}),column.render(undefined,'display',{score:null})]).toEqual([72,'','—']);
  delete window.PrototypeLeadDetails;
});

test('export payload stays tied to a successful read and is invalidated during loading or errors',async()=>{
  let finish;const load=jest.fn(()=>new Promise(resolve=>finish=resolve));
  await window.PrototypeWorkspace.setProvider({load});
  const first=config.serverDatatableOverrides.ajax({draw:1,start:0,length:20},apply);await Promise.resolve();
  expect(dt._triplanLastLoadFailed).toBe(true);expect(dt._triplanFilterPayload).toBeNull();
  finish({rows:[],total:200,filtered:200,requestPayload:'action=get_leads&search=one'});await first;
  expect(dt._triplanLastLoadFailed).toBe(false);expect(dt._triplanFilterPayload).toContain('search=one');
  load.mockRejectedValueOnce(Error('No access'));await config.serverDatatableOverrides.ajax({draw:2,start:0,length:20},apply);
  expect(dt._triplanLastLoadFailed).toBe(true);expect(dt._triplanFilterPayload).toBeNull();
});

test('shared export fetches every matching page with current filters and exports normalized fields',async()=>{
  expect(JSON.parse(read('bundle-manifest.json')).runtimeOwned).toContain('vendor/export.js');
  // The export reads its pages through the shared transport (#1187): it forwards to the stub each test installs.
  window.TriplanNextConfig={...window.TriplanNextConfig,ajaxUrl:'/wp-admin/admin-ajax.php'};
  window.fetch=(...args)=>window.fetch(...args);window.eval(read('format.js'));window.eval(read('transport.js'));window.fetch=jest.fn();window.eval(read('live-data.js'));window.eval(read('vendor/export.js'));
  await window.PrototypeWorkspace.setProvider({load:async()=>({rows:[],total:0,filtered:0})});
  dt._triplanServerSide=true;
  const first={id:41,first_name:'Zineb',last_name:'A',date_key:'20261106',reservation_date_key:'20261101',payment_status:'paid'},second={id:42,first_name:'Amina',last_name:'B',date_key:'20261124',payment_status:'unpaid'};
  window.fetch=jest.fn().mockResolvedValueOnce({ok:true,json:async()=>({success:true,data:{data:[first],recordsFiltered:2}})}).mockResolvedValueOnce({ok:true,json:async()=>({success:true,data:{data:[second],recordsFiltered:2}})});
  const state={payload:'action=get_leads&nonce=test&search=Test&col_filter_paid=paid&order_col=full_name&order_dir=ASC',sort:{col:'name',dir:'asc'},columns:config.columns,currentRows:[first],rowCounts:{all:2,current:1}};
  const exported=await window.TriplanTableExport.collectRows(dt,state);
  expect(exported).toHaveLength(2);expect(window.fetch).toHaveBeenCalledTimes(2);
  expect(window.fetch.mock.calls.map(([,options])=>options.body.get('start'))).toEqual(['0','1']);
  for(const [,options] of window.fetch.mock.calls){expect(options.body.get('search')).toBe('Test');expect(options.body.get('col_filter_paid')).toBe('paid');}
  const column=key=>config.columns.find(item=>item.name===key);
  // Backend full_name sorting uses surname; sorting the rendered full name here
  // would silently reverse the results and disagree with the table.
  expect(exported.map((row,index)=>window.TriplanTableExport.valueFor(dt,row,column('name'),index))).toEqual(['Zineb A','Amina B']);
  expect(window.TriplanTableExport.valueFor(dt,first,column('date'),0)).toBe('06 novembre 2026');
  window.fetch.mockClear();expect(await window.TriplanTableExport.collectRows(dt,state,{allRows:false})).toEqual([first]);expect(window.fetch).not.toHaveBeenCalled();
  delete window.TriplanTableExport;
});
