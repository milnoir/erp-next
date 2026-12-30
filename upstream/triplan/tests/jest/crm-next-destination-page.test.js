const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const row=(id,extra={})=>({id,title:'Destination '+id,short_title:'Séjour '+id,post_status:'publish',types:['Nature'],scope:'National',hike:'Rando',price:850,duration:2,editions_sale:2,editions_total:12,accomodation:'Refuge',can_edit:true,preview_url:'https://staging.triplan.ma/?triplan_next_destination_preview='+id, ...extra});
let page,adapter,dt,config,width,resize,drawCount,observers,listeners;
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="destinations-page" class="collection-page"></section></section>';
  sessionStorage.clear();width=900;drawCount=0;observers=[];listeners=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  window.ResizeObserver=class{observe(){}disconnect(){}};window.MutationObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}disconnect(){}};
  window.TriplanNextConfig={user:{id:7},nonce:'nonce',ajaxUrl:location.origin+'/api'};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:callback=>{resize=callback;return jest.fn();}};
  window.PrototypeRecords={empty:({title})=>'<p>'+title+'</p>'};window.PrototypeSkeleton={show:jest.fn(()=>jest.fn()),shapes:{},table:jest.fn()};window.PrototypeCopy={write:jest.fn(async()=>{})};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},zoom:jest.fn((table,value)=>{table._triplanZoom=value;})};
  window.userPrefs={};window.applyAdminDatatableColumnWidths=jest.fn();window.scheduleAdminDatatableInteractionRefresh=jest.fn();
  window.clearAdminDatatableBulkSelection=jest.fn(table=>table._triplanSelectedIds.clear());window.setAdminDatatableBulkSelection=jest.fn((table,ids)=>{table._triplanSelectedIds=new Set(ids);});
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{
    config=options;const element=document.createElement('table');element.innerHTML='<thead><tr></tr></thead><tbody></tbody>';document.querySelector('#destination-datatable').append(element);
    let onDraw=()=>{},query='',pageIndex=0;const filtered=()=>dt.data.filter(row=>!query||row.title.toLowerCase().includes(query.toLowerCase()));
    const draw=()=>{drawCount++;element.querySelector('tbody').innerHTML=filtered().map(row=>'<tr data-id="'+row.id+'"><td>'+config.columns[0].render(row.title,'display',row)+'</td></tr>').join('');onDraw();};
    const pageFn=value=>{pageIndex=value;return dt;};pageFn.info=()=>({start:pageIndex*20,end:Math.min((pageIndex+1)*20,filtered().length),recordsTotal:dt.data.length,recordsDisplay:filtered().length,page:pageIndex,pages:Math.ceil(filtered().length/20)});
    dt={data:options.data,_triplanSelectedIds:new Set(),_triplanTableElement:element,_triplanColumnWidthPrefsKey:'destWidths',columns:{adjust:jest.fn()},on:(_name,handler)=>{onDraw=handler;},rows:options=>({data:()=>({toArray:()=>options?.page==='current'?filtered().slice(pageIndex*20,(pageIndex+1)*20):filtered()})}),row:node=>({data:()=>dt.data.find(row=>String(row.id)===node.dataset.id)}),page:pageFn,search:value=>{if(value===undefined)return query;query=value;return dt;},draw,_triplanLocalReload:reset=>{dt.data=dt._triplanLocalSourceData;if(reset)pageIndex=0;draw();}};
    const table={getDatatable:()=>dt,currentData:options.data,destroy:jest.fn()};options.afterMount(dt,element);return table;
  })};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtrer</button>';menu.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"><option>20</option></select></label><div class="crm-table-zoom-setting"></div></div>';footer.innerHTML='<div class="crm-table-pager"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  adapter={open:jest.fn(async()=>{}),modal:jest.fn(),notice:jest.fn(),onIdle:jest.fn(),list:jest.fn(async()=>({rows:[row(1,{price:0}),row(2,{post_status:'private',price:null})],total:2,canCreate:true}))};
  window.eval(read('destination-page.js'));page=window.PrototypeDestinationPage;page.mount(adapter);
});
afterEach(()=>{page.destroy();jest.restoreAllMocks();delete window.CrmCreate;});
const click=selector=>document.querySelector(selector).click();

test('all production columns and threshold filters use complete canonical data with zero preserved',async()=>{
  await page.activate();
  expect(config.columns.map(column=>column.name)).toEqual(['title','short_title','id','editions_sale','editions_total','scope','hike','types','price','duration','accomodation']);
  const column=name=>config.columns.find(column=>column.name===name);
  expect(column('price').render(0,'display')).toBe('0');expect(column('price').render(null,'display')).toBe('—');
  expect(column('editions_total').filterValue({editions_total:101})).toEqual(['positive','gt10','gt100']);expect(column('editions_sale').filterValue({editions_sale:0})).toEqual(['zero']);expect(column('editions_sale').filterValue({editions_sale:null})).toEqual([]);
  expect(column('types').filterConfig.options()).toEqual([{value:'Nature',label:'Nature'}]);expect(column('actions')).toBeUndefined();
  expect(column('title').render('<script>','display',row(1))).toContain('&lt;script&gt;');
  expect(dt.data).toHaveLength(2);expect(window.PrototypeTableReorder.mount).toHaveBeenCalled();expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(document.querySelector('[data-destination-status] option[value="private"]').dataset.count).toBe('1');expect(page.search('Destination')[0]).toMatchObject({pipelineLabel:'Destination',trip:'Séjour 1'});
  expect(window.PrototypeSkeleton.show).toHaveBeenCalledWith(document.querySelector('.destination-data-block'),'destinationTable');window.PrototypeSkeleton.shapes.destinationTable();expect(window.PrototypeSkeleton.table).toHaveBeenCalledWith(config.columns.map(column=>column.title));
});

test('compact list shares the exact filtered page, selection, typed open marker and footer',async()=>{
  adapter.list.mockResolvedValue({rows:Array.from({length:24},(_,i)=>row(i+1)),total:24,canCreate:true});await page.activate();dt.page(1);width=360;resize();
  expect(document.querySelector('#destination-table-region').hidden).toBe(true);expect(document.querySelectorAll('.destination-list-row')).toHaveLength(4);expect(document.querySelector('.destination-list-row').dataset.id).toBe('21');expect(document.querySelector('#destination-table-pagination.is-list')).not.toBeNull();
  page.selected('destination:22',['destination:21','destination:22','edition:21']);expect(document.querySelector('.destination-list-row[data-id="21"]').classList.contains('is-open')).toBe(true);expect(document.querySelector('.destination-list-row[data-id="22"]').classList.contains('is-selected')).toBe(true);
  const checkbox=document.querySelector('[data-destination-select="21"]');checkbox.checked=true;checkbox.dispatchEvent(new Event('change',{bubbles:true}));expect([...dt._triplanSelectedIds]).toEqual(['21']);expect(document.querySelector('.destination-selection').hidden).toBe(false);
  click('.destination-list-open[data-destination-open="22"]');await flush();expect(adapter.open).toHaveBeenCalledWith(22);click('[data-destination-open-selection]');await flush();expect(adapter.open).toHaveBeenCalledWith(21);
  const select=document.querySelector('[data-destination-status]');select.querySelector('[value="private"]').selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));expect(dt.page.info().page).toBe(0);expect(document.querySelector('#destination-list').textContent).toContain('Aucune destination');
  width=900;resize();expect(dt.columns.adjust).toHaveBeenCalled();expect(document.querySelector('#destination-list').hidden).toBe(true);
});

test('stale and aborted reads cannot overwrite newer rows, selection or reactivated collection',async()=>{
  await page.activate();const older=pending(),newer=pending();adapter.list.mockImplementationOnce(()=>older.promise).mockImplementationOnce(()=>newer.promise);
  const first=page.reload(),second=page.reload();newer.resolve({rows:[row(3)],total:1,canCreate:false});await second;older.resolve({rows:[row(4)],total:1,canCreate:true});await first;
  expect(dt.data.map(row=>row.id)).toEqual([3]);expect(document.querySelector('[data-destination-create]').hidden).toBe(true);
  const inactive=pending();adapter.list.mockImplementationOnce(()=>inactive.promise);const request=page.reload();page.deactivate();inactive.resolve({rows:[row(5)],total:1,canCreate:true});await request;expect(dt.data.map(row=>row.id)).toEqual([3]);
  await page.activate();expect(dt.data.map(row=>row.id)).toEqual([1,2]);
});

test('quiet unchanged refresh does not redraw or disturb filters and failed refresh retains rows with retry',async()=>{
  await page.activate();dt.search('Destination 1').draw();const count=drawCount;await page.reload({quiet:true});expect(drawCount).toBe(count);expect(dt.search()).toBe('Destination 1');expect(page.search('Destination').map(row=>row.id)).toEqual([1]);
  adapter.list.mockRejectedValueOnce(Error('Connexion interrompue'));await page.reload({quiet:true});expect(dt.data).toHaveLength(2);expect(document.querySelector('.destination-load-error').textContent).toContain('Connexion interrompue');
  click('[data-destination-retry]');await flush();expect(document.querySelector('.destination-load-error').hidden).toBe(true);
  click('.crm-table-filter-toggle');expect(window.PrototypeCollectionTable.filters).toHaveBeenCalledWith(expect.any(Function),dt);
});

test('creation uses global wizard, blocks navigation while pending and opens the returned destination once',async()=>{
  await page.activate();const pendingCreate=pending();window.CrmCreate={open:jest.fn(()=>pendingCreate.promise)};click('[data-destination-create]');expect(page.hasPending()).toBe(true);expect(page.deactivate()).toBe(false);
  expect(window.CrmCreate.open).toHaveBeenCalledWith('destination',expect.objectContaining({onCreated:expect.any(Function)}));await window.CrmCreate.open.mock.calls[0][1].onCreated({id:99});pendingCreate.resolve({id:99});await flush();expect(adapter.open).toHaveBeenCalledTimes(1);expect(adapter.open).toHaveBeenCalledWith(99);expect(page.hasPending()).toBe(false);
});

test('list transport uses the configured same-origin session and refuses incomplete totals',async()=>{
  delete adapter.list;window.fetch=jest.fn(async()=>({ok:true,json:async()=>({success:true,data:{rows:[row(1)],total:1,canCreate:true}})}));await page.activate();
  const [url,request]=window.fetch.mock.calls[0];expect(url).toBe(location.origin+'/api');expect(request.credentials).toBe('same-origin');expect(request.cache).toBe('no-store');expect(request.body.get('action')).toBe('triplan_next_destination_collection');expect(request.body.get('nonce')).toBe('nonce');
  window.fetch.mockResolvedValueOnce({ok:true,json:async()=>({success:true,data:{rows:[row(2)],total:50}})});expect(await page.reload()).toBe(false);expect(dt.data[0].id).toBe(1);expect(document.querySelector('.destination-load-error').textContent).toContain('incomplète');
});

test('rebuilt table settings replace the previous enhanced footer without duplicating page size or zoom',async()=>{
  await page.activate();const chrome=dt._triplanChrome;
  for(let index=0;index<5;index++){
    const previous=chrome.footer.querySelector('.crm-table-display-settings');
    chrome.menu.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"><option>20</option></select></label><div class="crm-table-zoom-setting"></div></div>';
    dt.draw();
    expect(window.PrototypeControls.release).toHaveBeenCalledWith(previous);
    expect(chrome.footer.querySelectorAll('select[aria-label="Lignes par page"]')).toHaveLength(1);
    expect(chrome.footer.querySelectorAll('.table-zoom')).toHaveLength(1);
  }
  // The shared table engine supplies the one reusable ID copy control.
  expect(config.columns.find(column=>column.name==='id').render(7,'display')).toBe('7');
});

test('the real DataTables engine accepts all catalogue columns, sparse values and type search',async()=>{
  await page.activate();const $=require('jquery'),previousDollar=window.$,previousJQuery=window.jQuery;
  window.$=window.jQuery=$;
  new Function('jQuery','define','exports','module',read('vendor/datatables.js'))($,undefined,undefined,undefined);
  const originalMode=$.fn.dataTable.ext.errMode;$.fn.dataTable.ext.errMode='throw';
  const element=document.createElement('table');document.body.append(element);let actual;
  try{
    expect(()=>{actual=$(element).DataTable({data:[row(1,{price:0}),row(2,{price:null,duration:null,types:[],short_title:null,accomodation:null})],columns:config.columns,paging:false,ordering:true,autoWidth:false,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null}});}).not.toThrow();
    expect(actual.rows().count()).toBe(2);actual.search('Nature').draw();expect(actual.rows({search:'applied'}).count()).toBe(1);
    actual.search('').order([config.columns.findIndex(column=>column.name==='price'),'asc']).draw();expect(actual.rows().count()).toBe(2);
    expect(element.textContent).not.toContain('null');
  }finally{actual?.destroy();element.remove();$.fn.dataTable.ext.errMode=originalMode;window.$=previousDollar;window.jQuery=previousJQuery;}
});

// #644: « Corbeille » and the bulk « Visibilité ».
const choose=async(ids)=>{for(const id of ids){const box=document.querySelector('[data-destination-select="'+id+'"]');box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));}await flush();};
test('trashed destinations stay hidden until « Corbeille » is chosen, then open read-only without a preview',async()=>{
  adapter.list.mockResolvedValue({rows:[row(1,{can_change_visibility:true}),row(3,{post_status:'trash',can_edit:false,can_change_visibility:false,preview_url:''})],total:2,canCreate:true});
  await page.activate();width=360;resize();
  expect(dt.data.map(row=>row.id)).toEqual([1]);expect(document.querySelector('[data-destination-status] option[value="trash"]').dataset.count).toBe('1');
  const select=document.querySelector('[data-destination-status]');select.querySelector('[value="trash"]').selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));
  expect(dt.data.map(row=>row.id)).toEqual([3]);const list=document.querySelector('#destination-list');
  expect(list.textContent).toContain('Corbeille');expect(list.innerHTML).not.toContain('triplan_next_destination_preview');expect(list.querySelector('.destination-row-actions [data-destination-open="3"]').getAttribute('aria-label')).toBe('Ouvrir Destination 3');
  adapter.visibility=jest.fn();await choose([3]);expect(document.querySelector('[data-destination-visibility]').hidden).toBe(true);
});
test('« Visibilité » keeps the classic rules, saves each destination in turn and stops on a lost answer',async()=>{
  const rows=[row(1),row(2),row(3,{post_status:'private'}),row(4,{post_status:'draft'}),row(5,{can_change_visibility:false}),row(6,{post_status:'private'})].map(item=>({can_change_visibility:true,...item}));
  adapter.list.mockResolvedValue({rows,total:6,canCreate:true});window.PrototypeRecords.openMenu=jest.fn();
  adapter.visibility=jest.fn(async()=>({}));adapter.confirm=jest.fn(async()=>true);adapter.blocked=jest.fn(()=>'');
  await page.activate();width=360;resize();await choose([1,2,3,4,5,6]);
  const button=document.querySelector('[data-destination-visibility]');expect(button.hidden).toBe(false);
  const menu=()=>{button.click();const [trigger,items,run]=window.PrototypeRecords.openMenu.mock.calls.at(-1);expect(trigger).toBe(button);expect(items.map(item=>item.label)).toEqual(['Rendre public','Rendre non public']);return run;};
  // Hidden: published ones become non-public, a draft stays a draft; the others are counted as ignored.
  const first=pending();adapter.visibility.mockImplementationOnce(()=>first.promise);menu()('private');await flush();
  expect(adapter.confirm).toHaveBeenLastCalledWith('Rendre 2 destinations non publiques ?','Les destinations seront masquées du site public. Un brouillon reste un brouillon. Les réservations existantes sont conservées. 4 ignorées : déjà dans cet état ou non modifiables.');
  expect(adapter.visibility.mock.calls).toEqual([[1,false]]);expect(page.hasPending()).toBe(true);expect(page.deactivate()).toBe(false);
  expect(document.querySelector('.destination-selection span').textContent).toBe('Enregistrement 1/2…');expect(button.disabled).toBe(true);
  first.resolve({});await flush();
  expect(adapter.visibility.mock.calls).toEqual([[1,false],[2,false]]);expect(page.hasPending()).toBe(false);expect([...dt._triplanSelectedIds].sort()).toEqual(['3','4','5','6']);
  expect(adapter.notice).toHaveBeenLastCalledWith('2 destinations rendues non publiques.');expect(adapter.onIdle).toHaveBeenCalled();expect(adapter.list).toHaveBeenCalledTimes(2);
  // A refusal is that destination's result; a lost answer stops the run before the next one.
  adapter.visibility.mockClear();adapter.visibility.mockRejectedValueOnce(Object.assign(Error('Refusée'),{status:403})).mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé.'),{saved:true,uncertain:true}));
  menu()('publish');await flush();
  expect(adapter.confirm).toHaveBeenLastCalledWith('Rendre 3 destinations publiques ?','Les destinations et leur contenu seront accessibles sur le site. 1 ignorée : déjà dans cet état ou non modifiable.');
  expect(adapter.visibility.mock.calls).toEqual([[3,true],[4,true]]);expect([...dt._triplanSelectedIds].sort()).toEqual(['3','4','5','6']);
  expect(adapter.notice).toHaveBeenLastCalledWith('Connexion interrompue après 2/3 : relisez la liste avant de reprendre. Destination 3 : Refusée');
  // An open destination with unsaved changes blocks the run; a cancelled confirmation changes nothing.
  adapter.visibility.mockClear();adapter.blocked.mockReturnValueOnce('Enregistrez ou annulez les modifications de la destination #3 avant de changer leur visibilité.');menu()('publish');await flush();
  expect(adapter.notice).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications de la destination #3 avant de changer leur visibilité.');expect(adapter.blocked).toHaveBeenLastCalledWith([3,4,6]);
  adapter.confirm.mockResolvedValueOnce(false);menu()('publish');await flush();expect(adapter.visibility).not.toHaveBeenCalled();
  await choose([]);dt._triplanSelectedIds=new Set(['1']);menu()('publish');await flush();expect(adapter.notice).toHaveBeenLastCalledWith('Les destinations sélectionnées sont déjà publiques.');
  dt._triplanSelectedIds=new Set(['1']);menu()('private');await flush();expect(adapter.confirm).toHaveBeenLastCalledWith('Rendre 1 destination non publique ?','La destination sera masquée du site public. Un brouillon reste un brouillon. Les réservations existantes sont conservées.');
});

test('the video library opens from the list and passes its last state to the open destinations (#1851)',async()=>{
  const library={videos:[],maxBytes:1};adapter.videos=jest.fn();adapter.confirm=jest.fn();window.TriplanDestinationVideos={open:jest.fn(async()=>library)};
  await page.activate();click('[data-destination-videos]');await flush();expect(window.TriplanDestinationVideos.open).toHaveBeenCalledWith(expect.objectContaining({confirm:adapter.confirm}));expect(adapter.videos).toHaveBeenCalledWith(library);
  window.TriplanDestinationVideos.open.mockResolvedValue(null);click('[data-destination-videos]');await flush();expect(adapter.videos).toHaveBeenCalledTimes(1);delete window.TriplanDestinationVideos;
});
