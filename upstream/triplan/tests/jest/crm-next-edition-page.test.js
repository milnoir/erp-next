const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/edition-page.js'),'utf8');
const day=value=>`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const row=(id,extra={})=>({id,trip:'Voyage '+id,tripLabel:'Voyage '+id,kind:'group_trip',date:'2027-03-15',end:'2027-03-17',places:24,available:12,confirmed:12,reservations:12,published:true,statusCategory:'available',statusLabel:'En vente',lifecycle_status:'upcoming',onSale:true,canEdit:true,canDelete:true,accompagnateur:[],accompagnateurReperage:[],...extra});
let bulkOptions,adapter,cache,dt,frameworkOptions,calendarOptions,calendarInstance,selectedDestination,page,resizes;
beforeEach(()=>{
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));
  document.body.innerHTML='<main id="app"><div class="list-pane"><section id="editions-page"></section></div></main><dialog id="modal"></dialog>';
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,value:900});
  Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  window.TriplanNextConfig={user:{id:7}};sessionStorage.clear();cache=new Map();
  resizes=[];window.ResizeObserver=class{constructor(callback){this.callback=callback;this.observe=jest.fn();this.disconnect=jest.fn();resizes.push(this);}};
  window.TriplanNextEditions={localDay:day,newRequestId:jest.fn().mockReturnValueOnce('request-11111111111111111111111').mockReturnValue('request-22222222222222222222222'),calendarPalette:()=>({backgroundColor:'#179aa5'}),tripKinds:{group_trip:{label:'Voyage en groupe',plural:'Voyages en groupe',icon:'people-group',color:'#1b98a2'},youvip:{label:'YouVIP',plural:'YouVIP',icon:'gem',color:'#7c5cc4'},business:{label:'Business',plural:'Business',icon:'briefcase',color:'#b45309'}}};
  window.TriplanNextFormat={date:value=>value};
  window.matchMedia=jest.fn(()=>({matches:false,addEventListener:jest.fn(),removeEventListener:jest.fn()}));
  window.PrototypeSegments={html:(label,items,current,options)=>`<div class="${options.className}">${items.map(([key,title])=>`<button data-edition-view="${key}" aria-pressed="${key===current}">${title}</button>`).join('')}</div>`,mount:jest.fn(),sync:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeCopy={write:jest.fn()};
  window.PrototypeRecords={empty:({title})=>`<p>${title}</p>`};window.PrototypeLayout={onResize:jest.fn(()=>jest.fn())};
  window.PrototypeMotion={enabled:()=>false,animate:jest.fn()};window.PrototypeSkeleton={show:jest.fn(()=>jest.fn())};
  const editor={isEditing:jest.fn(()=>false),hasPending:jest.fn(()=>false),close:jest.fn(()=>true),hasDraft:jest.fn(()=>false),preload:jest.fn(),scalar:()=>'',team:()=>'',resource:()=>'',status:()=>''};
  window.PrototypeEditionEditor={ensure:jest.fn(async()=>editor),mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  window.PrototypeTableReorder={mount:jest.fn()};window.userPrefs={};window.applyAdminDatatableColumnWidths=jest.fn();window.clearAdminDatatableBulkSelection=jest.fn(table=>table._triplanSelectedIds.clear());
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{
    frameworkOptions=options;let drawn=()=>{};const element=document.createElement('table');document.querySelector('#edition-datatable').append(element);
    dt={data:options.data,_triplanSelectedIds:new Set(),_triplanTableElement:element,_triplanColumnWidthPrefsKey:'widths',columns:{adjust:jest.fn()},on:(_name,fn)=>{drawn=fn;},rows:()=>({data:()=>({toArray:()=>dt.data})}),row:()=>({data:()=>null}),page:{info:()=>({start:0,end:20})},_triplanLocalReload:()=>{dt.data=dt._triplanLocalSourceData;drawn();}};
    const table={currentData:options.data,getDatatable:()=>dt};options.afterMount(dt,element);return table;
  })};
  window.TriplanDatatableChrome={mount:jest.fn(table=>{
    const toolbar=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtres</button>';
    const menu=document.createElement('div');menu.innerHTML='<div class="crm-table-display-settings"><label>Lignes<select aria-label="Lignes par page"></select></label></div>';
    const footer=document.createElement('div');footer.innerHTML='<div class="crm-table-pager"></div>';
    const chrome={toolbar,menu,footer};table._triplanChrome=chrome;return chrome;
  })};
  window.CrmNextHolidays={ready:async()=>[],mount:jest.fn(()=>({sync:jest.fn(),dayCellDidMount:jest.fn(),dayCellWillUnmount:jest.fn()}))};
  window.FullCalendar={Calendar:class{
    constructor(_host,options){calendarOptions=options;calendarInstance=this;this.month=options.initialDate;this.updateSize=jest.fn();this.removeAllEventSources=jest.fn();this.addEventSource=jest.fn();}
    dates(){const first=new Date(this.month+'T12:00:00'),start=new Date(first),end=new Date(first.getFullYear(),first.getMonth()+1,1,12);start.setDate(start.getDate()-(start.getDay()+6)%7);end.setDate(end.getDate()+(8-end.getDay())%7);calendarOptions.datesSet({start,end,view:{currentStart:first,title:this.month}});}
    render(){this.dates();}gotoDate(value){this.month=value;this.dates();}updateSize(){}batchRendering(fn){fn();}removeAllEventSources(){}addEventSource(){}destroy(){}
  }};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{append(node);if(node.tagName==='SCRIPT')node.onload();});
  window.TriplanReservationDropdown={create:jest.fn((_host,options)=>{selectedDestination=options.onSelect;return {destroy:jest.fn(),update:jest.fn()};})};
  const dialog=document.querySelector('#modal');dialog.close=jest.fn(()=>dialog.dispatchEvent(new Event('close')));
  adapter={list:jest.fn(async()=>[row(1),row(2)]),records:()=>[...cache.values()],get:id=>cache.get(Number(id)),merge:jest.fn(rows=>rows.forEach(row=>cache.set(row.id,row))),trips:()=>[],people:()=>[],notice:jest.fn(),confirm:jest.fn(async()=>true),open:jest.fn(async()=>{}),canCreate:true,modal:jest.fn((_title,html)=>{dialog.innerHTML=html;}),createLookup:jest.fn(async()=>({items:[],more:false})),create:jest.fn(async()=>({id:40,message:'Édition créée.'})),setSale:jest.fn(async()=>{}),trash:jest.fn(async()=>{}),restore:jest.fn(async()=>{})};
  window.TriplanNextEditionBulk={mount:jest.fn(options=>{bulkOptions=options;return {render:jest.fn(),destroy:jest.fn()};})};
  window.eval(source);page=window.PrototypeEditionPage;page.mount(adapter);
});
afterEach(()=>{page.destroy();jest.restoreAllMocks();jest.useRealTimers();delete window.ResizeObserver;delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;document.head.querySelectorAll('script').forEach(node=>node.remove());});
const click=selector=>document.querySelector(selector).click();
const period=async value=>{const select=document.querySelector('[data-edition-filter="period"]');select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));await flush();};

test('initial calendar loads its complete visible grid using the current month, with an explicit scoped count',async()=>{
  cache.set(900,row(900));await page.activate();
  expect(calendarOptions.initialDate).toBe('2027-03-01');
  expect(adapter.list).toHaveBeenCalledTimes(1);expect(adapter.list.mock.calls[0][0]).toMatchObject({start:'2027-03-01',end:'2027-04-04'});
  expect(dt.data.map(row=>row.id)).toEqual([1,2]);expect(document.querySelector('[data-edition-count]').textContent).toContain('2 éditions · 2027-03-01 – 2027-04-04');
  expect(frameworkOptions.columns.map(column=>column.name)).toEqual(expect.arrayContaining(['places','price','advanceOverride','singleSupplement','transports','hebergements','guides','statusLabel','saleStatus']));
});

test('calendar dependencies use the deployed asset version instead of cached unversioned URLs',async()=>{
  const previous=window.TriplanNextAssets;
  window.TriplanNextAssets={url:jest.fn(value=>'/assets/crm-next/'+value+'?v=release-test')};
  window.CrmNextHolidays.ready=load=>load('holidays/morocco.js');
  try{
    await page.activate();
    expect(window.TriplanNextAssets.url).toHaveBeenCalledWith('assets/fullcalendar/index.global.min.js');
    expect(window.TriplanNextAssets.url).toHaveBeenCalledWith('holidays/morocco.js');
    expect([...document.head.querySelectorAll('script')].every(script=>new URL(script.src).searchParams.get('v')==='release-test')).toBe(true);
  }finally{window.TriplanNextAssets=previous;}
});

test('WhatsApp column uses the production summary and never treats a missing field as a saved group',async()=>{
  await page.activate();const column=frameworkOptions.columns.find(item=>item.name==='whatsapp');
  expect(column.data).toBeNull();expect(column.orderable).toBe(false);
  const present=row(1,{whatsapp_group:{manual_mode:true,state:'ready',ok:true,label:'Lien du groupe enregistré'}});
  const absent=row(2,{whatsapp_group:{manual_mode:true,state:'missing',ok:false,label:'Lien du groupe à renseigner'}});
  expect(column.render(undefined,'display',present)).toContain('fa-circle-check');
  expect(column.render(undefined,'display',absent)).not.toContain('fa-circle-check');
  for(const type of ['filter','sort','type','export']){
    expect(column.render(undefined,type,present)).toBe('Lien du groupe enregistré');
    expect(column.render(undefined,type,absent)).toBe('Lien du groupe à renseigner');
    expect(column.render(undefined,type,row(3))).toBe('Non renseigné');
  }
});

test('provider orthogonal values resolve canonical IDs without assuming each resource has a name',async()=>{
  await page.activate();const column=frameworkOptions.columns.find(item=>item.name==='transports');
  adapter.providers=jest.fn(()=>[{id:8,name:'Transport du catalogue'}]);
  const record=row(1,{transports:[{ID:7,cost:'1500',capacity:17,status:'Traité'},{ID:8,cost:'2000',capacity:24},{ID:9,cost:'1200',capacity:8}],tableLabels:{providers:{7:'Transport enregistré'}}});
  for(const type of ['filter','sort','type','export'])expect(column.render(record.transports,type,record)).toBe('Transport enregistré, Transport du catalogue, Prestataire #9');
  expect(adapter.providers).toHaveBeenCalledWith('transport');
  expect(column.render([], 'export',record)).toBe('');
});

test('the bundled DataTables engine accepts sparse production editions without unknown-parameter warnings',async()=>{
  await page.activate();const previousData=window.TriplanNextEditions,previousFormat=window.TriplanNextFormat;
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/format.js'),'utf8'));
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/edition-data.js'),'utf8'));
  const records=[{id:1,start:'2027-03-15',post_status:'publish',whatsapp_group:{state:'ready',ok:true,label:'Lien du groupe enregistré'}},{id:2,start:'2027-03-16',post_status:'publish'}].map(window.TriplanNextEditions.model);
  window.TriplanNextEditions=previousData;window.TriplanNextFormat=previousFormat;
  for(const record of records)for(const column of frameworkOptions.columns)for(const type of ['display','sort','filter','type','export']){
    const rendered=column.render(column.data===null?record:record[column.data],type,record,{});
    expect(rendered).not.toBeUndefined();expect(rendered).not.toBeNull();
  }
  const $=require('jquery'),previousDollar=window.$,previousJQuery=window.jQuery;
  window.$=window.jQuery=$;
  new Function('jQuery','define','exports','module',fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/datatables.js'),'utf8'))($,undefined,undefined,undefined);
  const originalMode=$.fn.dataTable.ext.errMode;$.fn.dataTable.ext.errMode='throw';
  const element=document.createElement('table');document.body.append(element);let actual;
  try{
    // Exercise sort/search/type reads as well as HTML; no stub swallows warnings.
    expect(()=>{actual=$(element).DataTable({data:records,columns:frameworkOptions.columns,paging:false,ordering:true,autoWidth:false,layout:{topStart:null,topEnd:null,bottomStart:null,bottomEnd:null}});}).not.toThrow();
    expect(actual.rows().count()).toBe(2);actual.search('Lien du groupe enregistré').draw();expect(actual.rows({search:'applied'}).count()).toBe(1);
    actual.search('').order([frameworkOptions.columns.findIndex(column=>column.name==='newCount'),'asc']).draw();expect(actual.rows().count()).toBe(2);
  }finally{actual?.destroy();element.remove();$.fn.dataTable.ext.errMode=originalMode;window.$=previousDollar;window.jQuery=previousJQuery;}
});

test('table fetches every future edition and selected archive ranges, never advertises all dates',async()=>{
  await page.activate();click('[data-edition-view="table"]');await flush();
  expect(document.querySelector('.edition-calendar-footer').hidden).toBe(true);
  expect(adapter.list.mock.calls.at(-1)[0]).not.toHaveProperty('start');
  expect(document.querySelector('[data-edition-count]').textContent).toBe('2 éditions · À venir');
  await period('month');await flush();expect(adapter.list.mock.calls.at(-1)[0]).toMatchObject({start:'2027-03-01',end:'2027-03-31'});
  await period('year');await flush();expect(adapter.list.mock.calls.at(-1)[0]).toMatchObject({start:'2027-01-01',end:'2027-12-31'});
  expect(document.querySelector('.edition-calendar-footer').hidden).toBe(true);
  expect(document.querySelector('[data-edition-filter="period"]').textContent).not.toMatch(/Toutes les dates/);
  expect(window.PrototypeSkeleton.show).toHaveBeenCalledWith(dt._triplanTableElement,'table',expect.any(Object));
  expect(frameworkOptions.columns.find(column=>column.name==='trip').filterConfig.options()).toEqual([{value:'Voyage 1',label:'Voyage 1'},{value:'Voyage 2',label:'Voyage 2'}]);
  click('[data-edition-view="calendar"]');await flush();
  expect(document.querySelector('.edition-calendar-footer').hidden).toBe(false);
});

test('a newer period wins over late responses and inactive pages ignore in-flight rows',async()=>{
  await page.activate();click('[data-edition-view="table"]');await flush();
  const old=deferred(),latest=deferred();adapter.list.mockImplementationOnce(()=>old.promise).mockImplementationOnce(()=>latest.promise);
  await period('month');const oldSignal=adapter.list.mock.calls.at(-1)[0].signal;await period('year');expect(oldSignal.aborted).toBe(true);
  latest.resolve([row(8)]);await flush();old.resolve([row(9)]);await flush();expect(dt.data.map(row=>row.id)).toEqual([8]);expect(cache.has(9)).toBe(false);
  const pending=deferred();adapter.list.mockImplementationOnce(()=>pending.promise);const work=page.reload();page.deactivate();pending.resolve([row(12)]);await work;expect(cache.has(12)).toBe(false);
});

test('quiet heartbeat does not reload while editing, and failed reads preserve rows with retry',async()=>{
  await page.activate();const editor=await window.PrototypeEditionEditor.ensure();editor.isEditing.mockReturnValue(true);
  expect(await page.reload({quiet:true})).toBe(false);expect(adapter.list).toHaveBeenCalledTimes(1);
  editor.isEditing.mockReturnValue(false);adapter.list.mockRejectedValueOnce(Error('Connexion indisponible.'));await page.reload({quiet:true});
  expect(dt.data).toHaveLength(2);expect(document.querySelector('.edition-load-error').textContent).toContain('Connexion indisponible.');
  click('[data-edition-retry]');await flush();expect(document.querySelector('.edition-load-error').hidden).toBe(true);expect(adapter.list).toHaveBeenCalledTimes(3);
});

test('changing period clears invisible bulk selection but keeps open workspace indicators',async()=>{
  await page.activate();page.selected('edition:1',['edition:1','edition:2']);dt._triplanSelectedIds.add(1);dt._triplanSelectedIds.add(2);
  adapter.list.mockResolvedValueOnce([row(2)]);await page.reload();expect([...dt._triplanSelectedIds]).toEqual([2]);
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{value:400});click('[data-edition-view="table"]');await flush();expect(document.querySelector('[data-edition-record="2"]').classList.contains('is-open')).toBe(true);
});

test('the selection bar hands its actions to the bulk module and refreshes the list and open editions afterwards',async()=>{
  await page.activate();page.selected('edition:1',['edition:1']);
  expect(bulkOptions.bar).toBe(document.querySelector('.edition-selection'));expect(document.querySelector('.edition-selection .selection-tools [data-edition-selected-open]')).not.toBeNull();
  expect(document.querySelector('[data-edition-selected-trash],[data-edition-selected-sale]')).toBeNull();
  dt._triplanSelectedIds.add('1');expect(bulkOptions.table()).toBe(dt);expect(bulkOptions.get('1').id).toBe(1);
  // Trash and restore keep the adapter's lease-guarded path.
  await bulkOptions.trash(2);await bulkOptions.restore(2);expect(adapter.trash).toHaveBeenCalledWith(2);expect(adapter.restore).toHaveBeenCalledWith(2);
  // An inline table edit, then the app's open drafts, block the action.
  const editor=await window.PrototypeEditionEditor.ensure();editor.isEditing.mockReturnValue(true);expect(bulkOptions.blocked([1])).toContain('Terminez la modification');editor.isEditing.mockReturnValue(false);
  expect(bulkOptions.blocked([1])).toBe('');adapter.blocked=jest.fn(()=>'Enregistrez l’édition #1.');expect(bulkOptions.blocked([1])).toBe('Enregistrez l’édition #1.');expect(adapter.blocked).toHaveBeenCalledWith([1]);
  // A running action holds the page: no quiet reload, no leaving it.
  bulkOptions.busy(true);expect(page.hasPending()).toBe(true);expect(page.deactivate()).toBe(false);expect(await page.reload({quiet:true})).toBe(false);bulkOptions.busy(false);expect(page.hasPending()).toBe(false);
  // Settled editions reload the list, then refresh only the open ones through onSaved.
  adapter.load=jest.fn(async id=>row(id,{statusLabel:'Hors vente'}));adapter.onSaved=jest.fn(async()=>{});
  await bulkOptions.settled([1,2]);expect(adapter.list).toHaveBeenCalledTimes(2);expect(adapter.load.mock.calls.map(call=>call[0])).toEqual([1]);expect(adapter.onSaved).toHaveBeenCalledWith([expect.objectContaining({id:1,statusLabel:'Hors vente'})]);
  dt._triplanSelectedIds.add('2');click('[data-edition-selected-open]');await flush();expect(adapter.open.mock.calls.map(call=>call[0])).toEqual([1,2]);
  page.destroy();expect(window.TriplanNextEditionBulk.mount.mock.results[0].value.destroy).toHaveBeenCalled();
});

test('contextual creation uses the shared wizard and opens the created edition after releasing its guard',async()=>{
  const pending=deferred();window.CrmCreate={open:jest.fn(()=>pending.promise)};
  page.create('2027-03-22');expect(window.CrmCreate.open).toHaveBeenCalledWith('edition',expect.objectContaining({defaults:{date:'2027-03-22'}}));expect(page.hasPending()).toBe(true);expect(page.deactivate()).toBe(false);
  const options=window.CrmCreate.open.mock.calls[0][1];adapter.open.mockImplementation(async()=>{expect(page.hasPending()).toBe(false);});await options.onCreated({id:40});expect(adapter.open).toHaveBeenCalledWith(40);pending.resolve({id:40});await flush();expect(page.hasPending()).toBe(false);delete window.CrmCreate;
});

test('read-only users cannot start creation and cancel or failed loading releases the page guard',async()=>{
  window.CrmCreate={open:jest.fn().mockResolvedValue(null)};adapter.canCreate=false;expect(page.create()).toBe(false);expect(window.CrmCreate.open).not.toHaveBeenCalled();adapter.canCreate=true;
  page.create();await flush();expect(page.hasPending()).toBe(false);window.CrmCreate.open.mockRejectedValueOnce(Error('Unavailable'));page.create();await flush();expect(page.hasPending()).toBe(false);expect(adapter.notice).toHaveBeenCalledWith('Unavailable');delete window.CrmCreate;
});

test('view, period and month changes preserve an inline draft when discard is declined',async()=>{
  await page.activate();const editor=await window.PrototypeEditionEditor.ensure();editor.isEditing.mockReturnValue(true);editor.hasDraft.mockReturnValue(true);adapter.confirm.mockResolvedValue(false);editor.close.mockClear();
  click('[data-edition-view="table"]');await flush();expect(document.querySelector('[data-edition-view="calendar"]').getAttribute('aria-pressed')).toBe('true');
  click('[data-month-step="1"]');await flush();expect(adapter.list).toHaveBeenCalledTimes(1);
  await period('year');expect(document.querySelector('[data-edition-filter="period"]').value).toBe('future');expect(page.deactivate()).toBe(false);
  const marker=document.createElement('input');marker.value='Draft';document.querySelector('#edition-mobile-list').append(marker);window.PrototypeLayout.onResize.mock.calls[0][0]();expect(marker.isConnected).toBe(true);expect(editor.close).not.toHaveBeenCalled();
});

test('global search returns only rows in the loaded scope and filter actions reuse the shared wizard',async()=>{
  cache.set(900,row(900));await page.activate();expect(page.search('Voyage').map(record=>record.id)).toEqual([1,2]);expect(page.search('900')).toEqual([]);
  const open=jest.fn();page.filters(open);expect(window.PrototypeCollectionTable.filters).toHaveBeenCalledWith(open,dt);
});

test('a committed edit invalidates an older collection response before it can revert canonical values',async()=>{
  await page.activate();const response=deferred();adapter.list.mockReturnValueOnce(response.promise);const pending=page.reload({quiet:true});
  page.invalidate();adapter.merge([row(1,{trip:'Voyage enregistré'})]);page.refresh();
  response.resolve([row(1,{trip:'Ancienne valeur'})]);await pending;
  expect(cache.get(1).trip).toBe('Voyage enregistré');expect(dt.data[0].trip).toBe('Voyage enregistré');
  expect(document.querySelector('#editions-page').hasAttribute('aria-busy')).toBe(false);
});

test('changing surfaces releases the old loading mask even before an aborted response settles',async()=>{
  await page.activate();const old=deferred(),next=deferred();adapter.list.mockReturnValueOnce(old.promise).mockReturnValueOnce(next.promise);
  const pending=page.reload(),release=window.PrototypeSkeleton.show.mock.results.at(-1).value;click('[data-edition-view="table"]');await flush();
  expect(release).toHaveBeenCalledTimes(1);next.resolve([row(8)]);await flush();old.resolve([row(9)]);await pending;expect(dt.data.map(record=>record.id)).toEqual([8]);
});

function overflowPopup(){
  const calendar=document.querySelector('#edition-calendar'),day=document.createElement('div'),more=document.createElement('a');day.dataset.date='2027-03-22';more.className='fc-daygrid-more-link fc-more-link';more.tabIndex=0;more.textContent='+3';day.append(more);calendar.append(day);more.focus();more.click();
  const popup=document.createElement('div');popup.className='fc-more-popover fc-popover';popup.innerHTML='<div class="fc-popover-header"><span class="fc-popover-close fc-icon fc-icon-x" title="Close"></span></div><div class="fc-popover-body"><a href="#edition">Atlas</a></div>';
  const close=popup.querySelector('.fc-popover-close'),nativeClose=jest.fn(()=>popup.remove());close.addEventListener('click',nativeClose);calendar.append(popup);return {popup,more,close,nativeClose};
}

test.each(['Enter',' '])('calendar overflow close uses the native click for %p and returns focus to its +n link',async key=>{
  await page.activate();const {popup,more,close,nativeClose}=overflowPopup();await flush();
  expect(popup.querySelector('.fc-popover-close')).toBe(close);expect(close.getAttribute('role')).toBe('button');expect(close.tabIndex).toBe(0);expect(close.getAttribute('aria-label')).toBe('Fermer les éditions du jour');expect(close.title).toBe('Fermer les éditions du jour');
  close.focus();const event=new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true});close.dispatchEvent(event);jest.advanceTimersByTime(40);await flush();
  expect(event.defaultPrevented).toBe(true);expect(nativeClose).toHaveBeenCalledTimes(1);expect(popup.isConnected).toBe(false);expect(document.activeElement).toBe(more);
});

test('Escape closes the current calendar overflow without rerendering and pointer close also restores focus',async()=>{
  await page.activate();let {popup,more,nativeClose}=overflowPopup();await flush();
  const eventLink=popup.querySelector('a');eventLink.focus();eventLink.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));jest.advanceTimersByTime(40);await flush();
  expect(nativeClose).toHaveBeenCalledTimes(1);expect(document.activeElement).toBe(more);
  const next=overflowPopup();await flush();next.close.click();jest.advanceTimersByTime(40);await flush();expect(next.nativeClose).toHaveBeenCalledTimes(1);expect(document.activeElement).toBe(next.more);
});

test('destroy removes calendar overflow accessibility listeners and its bounded observer',async()=>{
  await page.activate();page.destroy();const {close,nativeClose}=overflowPopup();await flush();
  expect(close.hasAttribute('role')).toBe(false);close.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(nativeClose).not.toHaveBeenCalled();
});

test('calendar overflow close restores focus to the same day when FullCalendar replaces its +n link',async()=>{
  await page.activate();const {more,close,nativeClose}=overflowPopup();await flush();const replacement=more.cloneNode(true);
  close.addEventListener('click',()=>more.replaceWith(replacement));close.focus();close.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));jest.advanceTimersByTime(40);await flush();
  expect(nativeClose).toHaveBeenCalledTimes(1);expect(more.isConnected).toBe(false);expect(document.activeElement).toBe(replacement);
});

test('calendar focus restoration waits for a native frame-delayed close and is canceled on destroy',async()=>{
  await page.activate();const {popup,more,close,nativeClose}=overflowPopup();await flush();const replacement=more.cloneNode(true);
  nativeClose.mockImplementation(()=>requestAnimationFrame(()=>{popup.remove();more.replaceWith(replacement);}));
  close.focus();close.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await flush();expect(popup.isConnected).toBe(true);
  jest.advanceTimersByTime(40);await flush();expect(popup.isConnected).toBe(false);expect(document.activeElement).toBe(replacement);
  const next=overflowPopup();await flush();next.close.focus();next.close.click();page.destroy();jest.advanceTimersByTime(40);await flush();expect(document.activeElement).not.toBe(next.more);
});

test('calendar Escape owns the popup before competing bubble-phase closers can remove its focus context',async()=>{
  const host=document.querySelector('#edition-calendar'),competing=jest.fn(event=>{if(event.key==='Escape'){event.preventDefault();host.querySelector('.fc-popover')?.remove();}}),documentEscape=jest.fn();
  host.addEventListener('keydown',competing);document.addEventListener('keydown',documentEscape);
  try{
    await page.activate();const {more,close,nativeClose}=overflowPopup();await flush();close.focus();
    close.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));jest.advanceTimersByTime(40);await flush();
    expect(nativeClose).toHaveBeenCalledTimes(1);expect(competing).not.toHaveBeenCalled();expect(documentEscape).not.toHaveBeenCalled();expect(document.activeElement).toBe(more);
  }finally{host.removeEventListener('keydown',competing);document.removeEventListener('keydown',documentEscape);}
});

function calendarBox(width=900,height=600){
  const box=document.querySelector('.edition-data-block'),size={width,height};
  Object.defineProperty(box,'clientWidth',{configurable:true,get:()=>size.width});Object.defineProperty(box,'clientHeight',{configurable:true,get:()=>size.height});
  return size;
}
test('calendar allocation resize runs once before paint and ignores duplicate pane notifications',async()=>{
  const size=calendarBox();await page.activate();const observer=resizes[0];
  expect(calendarOptions.handleWindowResize).toBe(false);expect(observer.observe).toHaveBeenCalledWith(document.querySelector('.edition-data-block'));
  observer.callback([]);jest.advanceTimersByTime(20);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(1);
  calendarInstance.updateSize.mockClear();calendarInstance.removeAllEventSources.mockClear();calendarInstance.addEventSource.mockClear();adapter.list.mockClear();
  const notify=window.PrototypeLayout.onResize.mock.calls[0][0];
  size.width=720;for(let i=0;i<12;i++)notify();observer.callback([]);
  expect(calendarInstance.updateSize).toHaveBeenCalledTimes(1);jest.advanceTimersByTime(20);observer.callback([]);notify();jest.advanceTimersByTime(20);
  expect(calendarInstance.updateSize).toHaveBeenCalledTimes(1);expect(calendarInstance.removeAllEventSources).not.toHaveBeenCalled();expect(calendarInstance.addEventSource).not.toHaveBeenCalled();expect(adapter.list).not.toHaveBeenCalled();
  size.height=480;observer.callback([]);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(2);
});

test('calendar handles fullscreen, hidden collection and restored split sizes without altering an editor draft',async()=>{
  const size=calendarBox();await page.activate();resizes[0].callback([]);calendarInstance.updateSize.mockClear();
  const editor=await window.PrototypeEditionEditor.ensure();editor.isEditing.mockReturnValue(true);editor.hasDraft.mockReturnValue(true);editor.close.mockClear();
  size.width=1250;resizes[0].callback([]);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(1);
  size.width=0;resizes[0].callback([]);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(1);
  size.width=1250;resizes[0].callback([]);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(2);
  size.width=720;window.PrototypeLayout.onResize.mock.calls[0][0]();jest.advanceTimersByTime(20);expect(calendarInstance.updateSize).toHaveBeenCalledTimes(3);
  expect(editor.close).not.toHaveBeenCalled();expect(editor.hasDraft()).toBe(true);
  window.PrototypeLayout.onResize.mock.calls[0][0]();page.destroy();jest.advanceTimersByTime(20);expect(resizes[0].disconnect).toHaveBeenCalled();expect(calendarInstance.updateSize).toHaveBeenCalledTimes(3);
});

test('native overflow popup escapes clipping, clamps to viewport and flips above a low day link',async()=>{
  HTMLElement.prototype.showPopover=jest.fn();HTMLElement.prototype.hidePopover=jest.fn();
  Object.defineProperty(window,'innerHeight',{configurable:true,value:800});await page.activate();
  const {popup,more}=overflowPopup();
  jest.spyOn(more,'getBoundingClientRect').mockReturnValue({left:1380,right:1410,top:740,bottom:765,width:30,height:25});
  jest.spyOn(popup,'getBoundingClientRect').mockReturnValue({width:320,height:260});await flush();
  expect(popup.parentElement).toBe(document.querySelector('#edition-calendar'));expect(popup.getAttribute('popover')).toBe('manual');expect(popup.showPopover).toHaveBeenCalledTimes(1);
  expect(popup.style.getPropertyValue('--calendar-popup-left')).toBe('1112px');expect(popup.style.getPropertyValue('--calendar-popup-top')).toBe('474px');
  expect(popup.style.getPropertyValue('--calendar-popup-height')).toBe('784px');expect(popup.getAttribute('role')).toBe('dialog');
  Object.defineProperty(window,'innerWidth',{configurable:true,value:375});window.dispatchEvent(new Event('resize'));jest.advanceTimersByTime(20);
  expect(popup.style.getPropertyValue('--calendar-popup-width')).toBe('320px');expect(popup.style.getPropertyValue('--calendar-popup-left')).toBe('47px');
  page.deactivate();expect(popup.isConnected).toBe(false);
});

test('overflow placement coalesces scrolling and keeps tall popup inside a short viewport',async()=>{
  Object.defineProperty(window,'innerHeight',{configurable:true,value:300});await page.activate();const {popup,more}=overflowPopup();
  jest.spyOn(more,'getBoundingClientRect').mockReturnValue({left:20,right:50,top:240,bottom:265,width:30,height:25});
  const bounds=jest.spyOn(popup,'getBoundingClientRect').mockReturnValue({width:320,height:284});await flush();bounds.mockClear();
  for(let i=0;i<20;i++)window.dispatchEvent(new Event('scroll'));jest.advanceTimersByTime(20);
  expect(bounds).toHaveBeenCalledTimes(1);expect(popup.style.getPropertyValue('--calendar-popup-top')).toBe('8px');expect(popup.style.getPropertyValue('--calendar-popup-height')).toBe('284px');
  window.dispatchEvent(new Event('scroll'));page.destroy();jest.advanceTimersByTime(20);expect(bounds).toHaveBeenCalledTimes(1);
});

test('trip types: calendar switches hide a type and prefix an icon; the table pipeline filters by type with « Type - lieu » labels',async()=>{
  const youvip=row(2,{kind:'youvip',trip:'Merzouga',tripLabel:'YouVIP - Merzouga',privateTrip:true,onSale:false,statusCategory:'youvip',statusLabel:'YouVIP'});
  const business=row(3,{kind:'business',trip:'Agadir',tripLabel:'Business - Agadir',privateTrip:true,onSale:false,statusCategory:'business',statusLabel:'Business'});
  adapter.list=jest.fn(async()=>[row(1),youvip,business]);
  await page.activate();
  let events=calendarInstance.addEventSource.mock.calls.at(-1)[0];
  expect(events.map(event=>[event.id,event.title,event.extendedProps.kind])).toEqual([['1','Voyage 1','group_trip'],['2','Merzouga','youvip'],['3','Agadir','business']]);
  expect(events[1].classNames).toContain('is-private');expect(events[1].classNames).not.toContain('is-off-sale');
  const content=kind=>calendarOptions.eventContent({event:{title:'Merzouga',extendedProps:{kind,team:'',available:0}}}).html;
  expect(content('youvip')).toContain('fa-gem');expect(content('business')).toContain('fa-briefcase');expect(content('group_trip')).toContain('fa-people-group');
  expect(content('youvip')).not.toContain('YouVIP');
  const switches=[...document.querySelectorAll('[data-editions-kind-toggle]')];
  expect(switches.map(input=>[input.dataset.editionsKindToggle,input.checked,input.closest('label').style.getPropertyValue('--trip-kind-color')])).toEqual([['group_trip',true,'#1b98a2'],['youvip',true,'#7c5cc4'],['business',true,'#b45309']]);
  switches[2].checked=false;switches[2].dispatchEvent(new Event('change',{bubbles:true}));
  events=calendarInstance.addEventSource.mock.calls.at(-1)[0];
  expect(events.map(event=>event.id)).toEqual(['1','2']);
  expect(JSON.parse(sessionStorage.getItem('triplan-next-editions:7')).showKinds).toEqual({group_trip:true,youvip:true,business:false});
  expect(document.querySelector('[data-edition-filter="kind"]').closest('label').hidden).toBe(true);

  click('[data-edition-view="table"]');await flush();
  const kind=document.querySelector('[data-edition-filter="kind"]');
  expect(kind.closest('label').hidden).toBe(false);
  expect([...kind.options].map(option=>[option.value,option.textContent,option.dataset.count])).toEqual([['all','Tous les voyages','3'],['group_trip','Voyages en groupe','1'],['youvip','YouVIP','1'],['business','Business','1']]);
  expect(dt.data.map(record=>record.id)).toEqual([1,2,3]);
  kind.value='youvip';kind.dispatchEvent(new Event('change',{bubbles:true}));await flush();
  expect(dt.data.map(record=>record.id)).toEqual([2]);
  const trip=frameworkOptions.columns.find(column=>column.name==='trip');
  expect(trip.data).toBe('tripLabel');expect(trip.render('YouVIP - Merzouga','display',youvip)).toContain('YouVIP - Merzouga');
  expect(trip.filterConfig.options().map(option=>option.value)).toEqual(['Business - Agadir','Voyage 1','YouVIP - Merzouga']);
  expect(page.search('youvip').map(record=>record.id)).toEqual([2]);

  click('[data-edition-view="calendar"]');await flush();
  events=calendarInstance.addEventSource.mock.calls.at(-1)[0];
  expect(events.map(event=>event.id)).toEqual(['1','2']);
});
