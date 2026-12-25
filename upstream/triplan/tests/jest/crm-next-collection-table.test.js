const fs=require('fs');
const path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/collection-table.js'),'utf8');
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
let scroll,table,region,dt,frames,resizes,mutations,handlers;
const flush=()=>{const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());};
const metric=(node,key,value)=>Object.defineProperty(node,key,{configurable:true,get:()=>typeof value==='function'?value():value});

beforeEach(()=>{
  document.body.innerHTML='<section><div class="dt-layout-cell"><table><thead><tr><th class="dt-select-col"></th><th data-column-pin="left">Nom</th><th>Voyage</th><th data-column-pin="right">Actions</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div></section>';
  region=document.querySelector('section');scroll=document.querySelector('.dt-layout-cell');table=document.querySelector('table');
  metric(scroll,'clientWidth',800);metric(scroll,'scrollWidth',1500);
  [...table.querySelectorAll('th')].forEach((cell,index)=>metric(cell,'offsetWidth',[36,180,600,60][index]));
  frames=new Map();resizes=[];mutations=[];handlers={};let frameId=0;
  window.requestAnimationFrame=jest.fn(fn=>{frames.set(++frameId,fn);return frameId;});
  window.cancelAnimationFrame=jest.fn(id=>frames.delete(id));
  window.ResizeObserver=class {constructor(callback){this.callback=callback;this.observe=jest.fn();this.unobserve=jest.fn();this.disconnect=jest.fn();resizes.push(this);}};
  window.MutationObserver=class {constructor(callback){this.callback=callback;this.observe=jest.fn();this.disconnect=jest.fn();mutations.push(this);}};
  window.getAdminDatatableScrollCell=()=>scroll;
  dt={_triplanTableElement:table,on:jest.fn((events,fn)=>events.split(' ').forEach(event=>handlers[event]=fn)),off:jest.fn()};
  window.eval(source);
});

afterEach(()=>{dt._triplanNextScrollbar?.destroy();window.CrmNextCollectionTable=undefined;});

test('selection entrance runs once, count changes retain focus, and clearing cancels pending motion',()=>{
  document.body.innerHTML='<section class="collection-page"><div class="selection-bar" hidden><button>Effacer</button></div><div class="data-block"><input type="checkbox"></div></section>';
  const bar=document.querySelector('.selection-bar'),cancel=jest.fn();window.CrmNextMotion={animate:jest.fn(()=>({cancel}))};
  window.CrmNextCollectionTable.selection(bar,2);expect(bar.hidden).toBe(false);expect(window.CrmNextMotion.animate).toHaveBeenCalledWith(bar,expect.any(Array),{duration:180});bar.querySelector('button').focus();
  window.CrmNextCollectionTable.selection(bar,3);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(1);expect(document.activeElement).toBe(bar.querySelector('button'));
  window.CrmNextCollectionTable.selection(bar,0);expect(cancel).toHaveBeenCalledTimes(1);expect(bar.hidden).toBe(true);expect(document.activeElement).toBe(document.querySelector('input'));
  window.CrmNextCollectionTable.selection(bar,1);expect(window.CrmNextMotion.animate).toHaveBeenCalledTimes(2);window.CrmNextMotion=undefined;
});

test('on phones the list page returns to the top when the pager changes page or page size (#1053)',()=>{
  document.body.innerHTML='<section class="collection-page"><div class="data-block"></div><footer><nav class="crm-table-pager"><button>Suivant</button></nav><label class="crm-table-page-size"><select><option>20</option><option>50</option></select></label><label class="crm-table-page-size crm-table-zoom-setting"><select><option>100</option></select></label></footer></section>';
  const page=document.querySelector('.collection-page'),[size,zoom]=document.querySelectorAll('select');let phone=true;
  window.matchMedia=jest.fn(()=>({matches:phone}));
  page.scrollTop=900;document.querySelector('.crm-table-pager button').click();expect(page.scrollTop).toBe(0);
  page.scrollTop=900;size.dispatchEvent(new Event('change',{bubbles:true}));expect(page.scrollTop).toBe(0);
  page.scrollTop=900;zoom.dispatchEvent(new Event('change',{bubbles:true}));expect(page.scrollTop).toBe(900);
  phone=false;document.querySelector('.crm-table-pager button').click();expect(page.scrollTop).toBe(900);
  delete window.matchMedia;
});

test('the middle scrollbar preserves native scroll range without a layout read after geometry writes',()=>{
  window.CrmNextCollectionTable.scrollbar(dt,region);
  const bar=region.querySelector('.table-scrollbar');
  metric(bar,'clientWidth',()=>{throw Error('Reading the updated scrollbar width forces layout');});
  flush();
  expect(bar.style.marginLeft).toBe('216px');expect(bar.style.marginRight).toBe('60px');
  expect(bar.firstChild.style.width).toBe('1224px');expect(bar.hidden).toBe(false);
  expect(bar.getAttribute('aria-label')).toBe('Défilement horizontal des colonnes');
  expect(scroll.classList.contains('collection-table-host')).toBe(true);
  metric(scroll,'scrollWidth',800);resizes[0].callback([]);flush();expect(bar.hidden).toBe(true);
  scroll.scrollLeft=120;bar.scrollLeft=0;bar.dispatchEvent(new Event('scroll'));expect(scroll.scrollLeft).toBe(120);
});

test('a delayed mirrored scroll event cannot rewind newer native scrolling',()=>{
  window.CrmNextCollectionTable.scrollbar(dt,region);flush();const bar=region.querySelector('.table-scrollbar');
  scroll.scrollLeft=80;scroll.dispatchEvent(new Event('scroll'));expect(bar.scrollLeft).toBe(80);
  // The browser updates the scroll offset before dispatching its next scroll event.
  scroll.scrollLeft=150;bar.dispatchEvent(new Event('scroll'));expect(scroll.scrollLeft).toBe(150);
  scroll.dispatchEvent(new Event('scroll'));expect(bar.scrollLeft).toBe(150);
  bar.scrollLeft=220;bar.dispatchEvent(new Event('scroll'));expect(scroll.scrollLeft).toBe(220);
  bar.scrollLeft=300;scroll.dispatchEvent(new Event('scroll'));expect(bar.scrollLeft).toBe(300);
  bar.dispatchEvent(new Event('scroll'));expect(scroll.scrollLeft).toBe(300);
});

test('scrolling does not measure headers; pin and size changes coalesce into one geometry update',()=>{
  const width=jest.fn(()=>180);metric(table.querySelector('th[data-column-pin="left"]'),'offsetWidth',width);
  window.CrmNextCollectionTable.scrollbar(dt,region);flush();width.mockClear();
  for(let i=1;i<=100;i++){scroll.scrollLeft=i*3;scroll.dispatchEvent(new Event('scroll'));}
  expect(width).not.toHaveBeenCalled();expect(frames.size).toBe(0);
  resizes[0].callback([]);resizes[0].callback([]);mutations[0].callback([{type:'attributes'}]);
  expect(frames.size).toBe(1);flush();expect(width).toHaveBeenCalledTimes(1);
  // Carry transforms are intentionally absent; ResizeObserver still tracks real widths.
  expect(mutations[0].observe.mock.calls[0][1].attributeFilter).toEqual(['data-column-pin']);
  expect(resizes[0].observe).toHaveBeenCalledWith(table.querySelector('thead th'));
});

test('a wide table shows its empty message under the header: the page\'s, or the table\'s text (#1158)',()=>{
  window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next/records.js'),'utf8'));
  const language={sEmptyTable:'Aucune promotion',sZeroRecords:'Aucune promotion ne correspond aux filtres',sLoadingRecords:'Chargement...'};
  dt.settings=()=>[{oLanguage:language}];metric(table.tHead,'offsetHeight',38);
  const body=text=>{table.tBodies[0].innerHTML=text===null?'<tr><td>1</td></tr>':'<tr><td colspan="4" class="dt-empty">'+text+'</td></tr>';};
  const overlay=()=>region.querySelector(':scope > .table-empty-state');
  // Before the first answer of a server table, no message: the page shows its skeleton.
  body('Chargement...');window.CrmNextCollectionTable.scrollbar(dt,region);expect(overlay()).toBeNull();
  body('Aucune promotion');handlers['draw.prototypeEmpty']();
  expect(overlay().style.top).toBe('38px');expect(overlay().querySelector('.empty-state').getAttribute('role')).toBe('status');
  expect(overlay().textContent).toBe('Aucune promotion');expect(overlay().querySelector('.fa-inbox')).not.toBeNull();expect(overlay().querySelector('button')).toBeNull();
  // A search or filter that leaves nothing says so, with the core hint.
  body('Aucune promotion ne correspond aux filtres');handlers['draw.prototypeEmpty']();
  expect(overlay().textContent).toBe('Aucune promotion ne correspond aux filtresEssayez un autre filtre ou une autre recherche.');expect(overlay().querySelector('.fa-magnifying-glass')).not.toBeNull();
  // The same message is not rewritten (no repeated announcement); rows take the overlay away.
  const shown=overlay().firstElementChild;handlers['draw.prototypeEmpty']();expect(overlay().firstElementChild).toBe(shown);
  body(null);handlers['draw.prototypeEmpty']();expect(overlay()).toBeNull();
  // A failed answer leaves an empty body too: the page shows its error, not « Aucune promotion » (#1694).
  body('Aucune promotion');dt._triplanLastLoadFailed=true;handlers['draw.prototypeEmpty']();expect(overlay()).toBeNull();
  dt._triplanLastLoadFailed=false;handlers['draw.prototypeEmpty']();expect(overlay().textContent).toBe('Aucune promotion');
  // A page gives its cards' message; one that draws its own overlay opts out; a remount keeps one set of handlers.
  dt._triplanNextScrollbar.destroy();body('Aucune promotion');const empty=jest.fn(()=>'<div class="empty-state" role="status"><strong>Créez une promotion</strong></div>');
  window.CrmNextCollectionTable.scrollbar(dt,region,{empty});expect(overlay().textContent).toBe('Créez une promotion');expect(region.querySelectorAll('.table-empty-state')).toHaveLength(1);
  expect(dt.off).toHaveBeenCalledWith('.prototypeEmpty');handlers['destroy.prototypeEmpty']();expect(overlay()).toBeNull();
  dt._triplanNextScrollbar.destroy();window.CrmNextCollectionTable.scrollbar(dt,region,{empty:false});expect(overlay()).toBeNull();
  window.CrmNextRecords=undefined;
});

test('keyboard scrolling and destroy/remount preserve controls without stale observers',()=>{
  const first=window.CrmNextCollectionTable.scrollbar(dt,region);flush();const oldBar=region.querySelector('.table-scrollbar');
  oldBar.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',cancelable:true}));oldBar.dispatchEvent(new Event('scroll'));
  expect(scroll.scrollLeft).toBe(80);
  window.CrmNextCollectionTable.scrollbar(dt,region);flush();expect(region.querySelectorAll('.table-scrollbar')).toHaveLength(1);
  expect(resizes[0].disconnect).toHaveBeenCalled();expect(mutations[0].disconnect).toHaveBeenCalled();
  oldBar.scrollLeft=500;oldBar.dispatchEvent(new Event('scroll'));expect(scroll.scrollLeft).toBe(80);
  first.destroy();handlers['destroy.prototypeScroll']();resizes[1].callback([]);
  expect(frames.size).toBe(0);expect(region.querySelector('.table-scrollbar')).toBeNull();
  expect(scroll.classList.contains('table-scroll-owner')).toBe(false);
  expect(scroll.classList.contains('collection-table-host')).toBe(false);
});

test('collection tools use canonical keyboard order and preserve live controls across pipeline hydration',()=>{
  document.body.innerHTML='<header><div class="quick"><select><option value="open">En cours</option></select></div><div class="tools"><button id="config">Configurer</button></div><div class="old-pane-actions"><button id="expand">Agrandir</button></div></header>';
  const host=document.querySelector('header'),quick=host.querySelector('.quick'),expand=host.querySelector('#expand'),config=host.querySelector('#config'),click=jest.fn();config.addEventListener('click',click);
  const options={expand,tools:'.tools',quick,trash:'.trash'};
  window.CrmNextCollectionTable.arrangeToolbar(host,options);
  expect([...host.querySelectorAll('button:not([hidden]),select')].map(node=>node.id||node.tagName)).toEqual(['SELECT','config','expand']);
  expect(host.querySelector('.collection-toolbar-start > .collection-toolbar-quick')).not.toBeNull();expect(host.querySelector('.collection-toolbar-end > .collection-toolbar-expand #expand')).not.toBeNull();
  expect(host.querySelector('.old-pane-actions')).toBeNull();
  quick.insertAdjacentHTML('beforeend','<button class="trash">Corbeille</button>');
  window.CrmNextCollectionTable.arrangeToolbar(host,options);
  expect(host.querySelector('.collection-toolbar-trash > .trash')).not.toBeNull();
  expect(host.querySelectorAll('.collection-toolbar-start')).toHaveLength(1);
  config.click();expect(click).toHaveBeenCalledTimes(1);expect(host.querySelector('select').value).toBe('open');
  config.focus();window.CrmNextCollectionTable.arrangeToolbar(host,options);expect(document.activeElement).toBe(config);
});

// U80: layout itself is measured in a browser (tests/browser/crm-next-golden/strip.py); jsdom gives every box a size of 0.
describe('one row above the table',()=>{
  const page=()=>{
    document.body.innerHTML='<header><div class="quick"><select></select></div><div class="tools"><div class="crm-table-toolbar"><div class="crm-table-filter-group"><button class="crm-table-filter-toggle">Filtres</button></div><button id="config">Configurer</button></div></div><button id="create">Créer</button><button id="expand">Agrandir</button></header>';
    const host=document.querySelector('header');host.querySelectorAll('button').forEach(node=>{node.getClientRects=()=>[{}];});
    window.CrmNextCollectionTable.arrangeToolbar(host,{expand:'#expand',tools:'.tools',quick:'.quick',extras:'#create'});
    const quick=host.querySelector('.collection-toolbar-quick'),panel=host.querySelector('.collection-toolbar-more'),more=host.querySelector('.collection-toolbar-more-button');
    panel.matches=selector=>selector.includes(':popover-open')?panel.open===true:Element.prototype.matches.call(panel,selector);
    metric(host,'clientWidth',326);metric(host,'scrollWidth',326);metric(quick,'clientWidth',100);
    // What each part takes from the filters while it stands in the row.
    const taken=()=>(panel.hasAttribute('popover')?0:60)+(panel.contains(host.querySelector('#create'))?0:30);
    return {host,quick,panel,more,fit:needed=>{metric(quick,'scrollWidth',()=>needed+taken()-(quick.classList.contains('is-tight')?20:0));resizes[0].callback([]);flush();},where:id=>panel.contains(host.querySelector(id))?'more':'row'};
  };
  test('hides the table tools first, then the page buttons, and brings them back',()=>{
    const {panel,more,fit,where}=page();
    fit(10);expect([more.hidden,where('#config'),where('#create'),panel.hasAttribute('popover')]).toEqual([true,'more','row',false]);
    fit(60);expect([more.hidden,where('#create'),panel.hasAttribute('popover')]).toEqual([false,'row',true]);
    fit(90);expect([more.hidden,where('#create')]).toEqual([false,'more']);
    fit(10);expect([more.hidden,where('#create'),panel.hasAttribute('popover')]).toEqual([true,'row',false]);
  });
  test('shortens the filters when that is enough, else keeps them whole and shows there is more',()=>{
    const {quick,fit}=page();
    fit(110);expect(quick.classList.contains('is-tight')).toBe(true);expect(quick.classList.contains('has-after')).toBe(false);
    fit(300);expect(quick.classList.contains('is-tight')).toBe(false);expect(quick.classList.contains('has-after')).toBe(true);
    quick.scrollLeft=200;quick.dispatchEvent(new Event('scroll'));expect([quick.classList.contains('has-before'),quick.classList.contains('has-after')]).toEqual([true,false]);
  });
  test('keeps « Filtres » in the row and never moves anything while « … » is open',()=>{
    const {host,panel,fit,where}=page();
    fit(90);expect(host.querySelector('.collection-toolbar-filter .crm-table-filter-toggle')).not.toBeNull();
    panel.open=true;fit(10);expect(where('#create')).toBe('more');
    panel.open=false;fit(10);expect(where('#create')).toBe('row');
  });
  test('page stylesheets never size or lay out the row themselves',()=>{
    const root=path.resolve(__dirname,'../../assets/crm-next'),found=[];
    for(const name of fs.readdirSync(root).filter(file=>file.endsWith('.css')&&file!=='styles.css')){
      const css=fs.readFileSync(path.join(root,name),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
      for(const [,selector,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))
        if(/-list-header\b|-collection-tools\b|\.collection-toolbar|\.page-toolbar/.test(selector)&&/(^|[;\s])(flex-wrap|height|min-height|padding|gap)\s*:/.test(body))found.push(name+': '+selector.trim());
    }
    expect(found).toEqual([]);
  });
});

test('copy uses the reusable feedback helper and cannot activate the lead row',async()=>{
  table.tBodies[0].innerHTML='<tr><td><span class="table-lead-id"><button type="button" data-copy-lead-id="42" data-admin-row-click-ignore><i></i></button><span data-copy-lead-status role="status"></span></span></td></tr>';
  const open=jest.fn(),write=jest.fn().mockResolvedValue();window.CrmNextCopy={write};
  table.addEventListener('click',open);table.tBodies[0].rows[0].addEventListener('click',open);
  window.CrmNextCollectionTable.copyIds(table);window.CrmNextCollectionTable.copyIds(table);
  const button=table.querySelector('button');button.querySelector('i').click();await Promise.resolve();
  expect(write).toHaveBeenCalledTimes(1);expect(write).toHaveBeenCalledWith(button,'42');expect(open).not.toHaveBeenCalled();
  expect(table.querySelector('[role=status]').textContent).toBe('ID copié');
  write.mockRejectedValueOnce(Error('Clipboard denied'));button.click();await Promise.resolve();
  expect(table.querySelector('[role=status]').textContent).toBe('Copie impossible');
});

test('catalog failures preserve applied filters and expose retry without an empty-success state',async()=>{
  const saved={type:'multi-select',values:['Rabat']},options=jest.fn().mockRejectedValueOnce(Error('Session expirée')).mockResolvedValueOnce([{value:'Rabat',label:'Rabat'}]);
  const control={getValue:()=>saved,clear:jest.fn(),bindEnter:jest.fn()},create=jest.fn(()=>control),body=document.createElement('div');document.body.append(body);
  const pending=window.CrmNextCollectionTable.optionsControl(create,body,saved,{type:'multi-select',options},{columnKey:'departure'});
  expect(pending.getValue()).toEqual(saved);await Promise.resolve();await Promise.resolve();
  expect(body.querySelector('[role=alert]').textContent).toBe('Session expirée');expect(create).not.toHaveBeenCalled();expect(pending.getValue()).toEqual(saved);
  body.querySelector('button').click();await Promise.resolve();await Promise.resolve();
  expect(create).toHaveBeenCalledWith(body,saved,expect.objectContaining({options:[{value:'Rabat',label:'Rabat'}]}),expect.objectContaining({filterConfig:expect.objectContaining({options:[{value:'Rabat',label:'Rabat'}]})}));
  expect(body.querySelector('[role=alert]')).toBeNull();
});

test('closing a catalog before its response prevents detached UI recreation',async()=>{
  let resolve;const create=jest.fn(),body=document.createElement('div');
  const control=window.CrmNextCollectionTable.optionsControl(create,body,null,{options:()=>new Promise(done=>resolve=done)},{});
  control.close();resolve([{value:'Rabat',label:'Rabat'}]);await Promise.resolve();expect(create).not.toHaveBeenCalled();
});

test('shared column filters pass nullable configurations through for ordinary unfiltered columns',async()=>{
  const control={getValue:()=>null},create=jest.fn(()=>control),body=document.createElement('div');
  window.createAdminDatatableColumnFilterControl=create;
  const append=jest.spyOn(document.head,'append').mockImplementation(node=>node.onload());
  try{
    await window.CrmNextCollectionTable.dependencies();
    expect(window.createAdminDatatableColumnFilterControl(body,null,null,{columnKey:'whatsapp'})).toBe(control);
    expect(create).toHaveBeenCalledWith(body,null,null,expect.objectContaining({columnKey:expect.stringContaining('whatsapp')}));
  }finally{append.mockRestore();}
});

test('the real local table framework forwards explicit missing-value defaults without changing other columns',()=>{
  const host=document.createElement('div');host.id='optional-edition-columns';document.body.append(host);
  window.isAdminDatatableColumnAlwaysHidden=()=>false;window.renderColumnDropdown=()=>{};
  const captured=new Error('DataTables boundary captured');window.createAdminDatatable=jest.fn(()=>{throw captured;});
  window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next/vendor/table-framework.js'),'utf8'));
  expect(()=>window.CrmNextTableFramework.mount({key:'optional-editions',tableId:'optional-editions',mode:'local',hostSelector:'#optional-edition-columns',data:[{id:4}],columns:[{data:'id',title:'N°'},{data:'whatsapp',title:'WhatsApp',defaultContent:''},{data:'available',title:'Disponibles',defaultContent:'—'}]})).toThrow(captured);
  const config=window.createAdminDatatable.mock.calls[0][1];expect(config.columns[0]).not.toHaveProperty('defaultContent');expect(config.columns[1].defaultContent).toBe('');expect(config.columns[2].defaultContent).toBe('—');
});

test('CRM Next table layouts save changed keys to the account, apart from legacy preferences',async()=>{
  jest.useFakeTimers();
  const requests=[],notices=[];let fail=false;
  window.fetch=jest.fn(async(_url,{body,keepalive})=>{requests.push({patch:JSON.parse(body.get('patch')),action:body.get('action'),user:body.get('user_id'),keepalive:keepalive===true});if(fail)throw new Error('offline');return {ok:true,json:async()=>({success:true,data:{saved:true}})};});
  document.addEventListener('prototype:notice',event=>notices.push(event.detail));
  window.CrmNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n',user:{id:7},prefs:{nextEditionsCols:[0,1],nextEditionsColsSort:{col:'id',dir:'asc'}}};
  window.currentUser='7';window.eval(transport);window.eval(source);
  const append=jest.spyOn(document.head,'append').mockImplementation(node=>node.onload());
  try{await window.CrmNextCollectionTable.dependencies();}finally{append.mockRestore();}
  const scoped='nextContactsEntrepriseCols__contacts-workspace-tableOrder';
  window.userPrefs={nextEditionsCols:[0,1],leadsCols:[1],[scoped]:[1,0],datatableZoom:{nextEditionsCols:90}};
  window.updateUserPrefs();window.updateUserPrefs();
  expect(JSON.parse(sessionStorage.getItem('triplan-next-table-7'))).toEqual(window.userPrefs);
  expect(window.fetch).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(400);
  // One debounced save: only changed CRM Next keys, removals as null, never the classic leadsCols.
  expect(requests).toEqual([{action:'triplan_next_table_preferences',user:'7',keepalive:false,patch:{[scoped]:[1,0],datatableZoom:{nextEditionsCols:90},nextEditionsColsSort:null}}]);
  window.updateUserPrefs();await jest.advanceTimersByTimeAsync(400);expect(requests).toHaveLength(1);
  fail=true;window.userPrefs.nextEditionsPageSize=50;window.updateUserPrefs();await jest.advanceTimersByTimeAsync(400);
  window.updateUserPrefs();await jest.advanceTimersByTimeAsync(400);
  expect(notices.filter(text=>text.includes('non enregistrée'))).toHaveLength(1);
  // Leaving the page flushes a pending change without waiting for the debounce.
  fail=false;window.userPrefs.nextEditionsPageSize=100;window.updateUserPrefs();window.dispatchEvent(new Event('pagehide'));await jest.advanceTimersByTimeAsync(0);
  expect(requests.at(-1)).toEqual(expect.objectContaining({keepalive:true,patch:{nextEditionsPageSize:100}}));
  jest.useRealTimers();delete window.fetch;delete window.userPrefs;delete window.CrmNextConfig;sessionStorage.clear();
});

// One look for row actions (#1743): a column pinned on the right is the shared actions column, its buttons in .table-actions.
test('every column pinned on the right uses the shared actions column',()=>{
  const dir=path.resolve(__dirname,'../../assets/crm-next'),pages=fs.readdirSync(dir).filter(file=>file.endsWith('.js')).map(file=>[file,fs.readFileSync(path.join(dir,file),'utf8')]);
  pages.forEach(([file,source])=>source.split('\n').filter(line=>line.includes('fixedRight:true')).forEach(line=>{
    expect([file,/className:'table-actions-cell table-actions-[123]'/.test(line)]).toEqual([file,true]);
    expect([file,source.includes('<div class="table-actions">')]).toEqual([file,true]);
  }));
  const styles=fs.readFileSync(path.join(dir,'styles.css'),'utf8');
  expect(styles).toMatch(/\.table-region :is\(th,td\)\.table-actions-cell \{[^}]*width:/);
});

// The shell page bootstrap (Triplan's index.html) is tested in crm-next-triplan.test.js (#1096).
