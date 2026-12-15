const fs=require('fs'),path=require('path');
// The core's table files (#1187): the export's pages, the departure calendar highlights and the lead form's edition
// choices send through the shared transport, with the table's own payload (repeated keys kept) and its own nonce.
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const ok=data=>({ok:true,status:200,json:async()=>({success:true,data})});
const answer=(status,body)=>({ok:status<400,status,json:async()=>body});
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const aborted=(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Cancelled'),{name:'AbortError'}))));
for(const name of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/date-range-presets.js','vendor/export.js','vendor/reservation-dropdown.js'])window.eval(read(name));
const core=read('vendor/table-core.js'),helpers=['splitAdminDatatableFilterValues','getAdminDatatableColumnFilterValues','isAdminDatatableColumnFilterActive','serializeAdminDatatableColumnFilter','getAdminDatatableDateRangeBounds'];
Object.assign(window,new Function(helpers.map(name=>{const start=core.indexOf(`function ${name}(`);return core.slice(start,core.indexOf('\n}\n',start)+2);}).join('\n')+`\nreturn {${helpers.join(',')}}`)());
window.eval(read('vendor/table-range-filters.js'));
let controls=[];
beforeEach(()=>{
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'next-nonce'};
  window.fetch=jest.fn(async()=>ok({dates:{}}));window.eval(read('transport.js'));controls=[];
});
afterEach(()=>controls.forEach(control=>control.close?.()));

describe('export pages',()=>{
  const dt={_triplanServerSide:true},collect=options=>window.CrmNextTableExport.collectRows(dt,{payload:'action=get_leads&nonce=table-nonce&destinations[]=1&destinations[]=2&start=40',currentRows:[],columns:[],sort:{}},options);
  test('are read with the table payload, its repeated filters and its own nonce',async()=>{
    window.fetch.mockResolvedValueOnce(ok({data:[{id:1}],recordsFiltered:2})).mockResolvedValueOnce(ok({data:[{id:2}],recordsFiltered:2}));
    await expect(collect()).resolves.toEqual([{id:1},{id:2}]);
    const calls=window.fetch.mock.calls;expect(calls.every(([url,options])=>new URL(String(url),location.href).href===new URL('/wp-admin/admin-ajax.php',location.href).href&&options.method==='POST')).toBe(true);
    expect(calls.map(([,{body}])=>[body.get('action'),body.get('nonce'),body.getAll('destinations[]').join(),body.get('start'),body.get('length')])).toEqual([['get_leads','table-nonce','1,2','0','200'],['get_leads','table-nonce','1,2','1','200']]);
  });
  test('a refused or malformed page keeps the export wording',async()=>{
    window.fetch.mockResolvedValueOnce(answer(500,{success:false,data:{message:'Erreur SQL'}})).mockResolvedValueOnce(answer(403,{success:false,data:{}}))
      .mockResolvedValueOnce(answer(200,{success:false,data:{message:'Filtre refusé.'}})).mockResolvedValueOnce(answer(200,{success:false,data:{}})).mockResolvedValueOnce(ok({rows:[]}));
    await expect(collect()).rejects.toThrow('Le chargement de l’export a échoué. Réessayez.');
    await expect(collect()).rejects.toThrow('Le chargement de l’export a échoué. Réessayez.');
    await expect(collect()).rejects.toThrow('Filtre refusé.');
    await expect(collect()).rejects.toThrow('Réponse de tableau invalide. Actualisez puis réessayez.');
    await expect(collect()).rejects.toThrow('Réponse de tableau invalide. Actualisez puis réessayez.');
  });
  test('a lost or unreadable page is said plainly',async()=>{
    window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ok:true,status:200,json:async()=>{throw SyntaxError('HTML');}});
    await expect(collect()).rejects.toThrow('Connexion impossible. Réessayez.');
    await expect(collect()).rejects.toThrow('Le chargement de l’export a échoué. Réessayez.');
  });
  test('a cancelled export stays an abort',async()=>{
    const controller=new AbortController();window.fetch.mockImplementation(aborted);
    const pending=collect({signal:controller.signal});await settle();controller.abort();
    await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(window.fetch).toHaveBeenCalledTimes(1);
  });
});

describe('departure calendar highlights',()=>{
  const create=()=>{
    document.body.innerHTML='<div class="col-menu-dropdown"><div id="filter"></div></div>';
    document.querySelector('.col-menu-dropdown')._triplanDatatable={_triplanFilterPayload:'action=get_leads&nonce=table-nonce&status=confirmed&destinations[]=1&destinations[]=2&start=100&length=20'};
    controls.push(window.CrmNextTableRangeFilters.dateControl(document.querySelector('#filter'),{start:'2026-09-01',end:'2026-09-01'},{highlightLeads:true}));
    document.querySelector('#filter input').click();
  };
  test('read the table filters and nonce without pagination, then mark the dates',async()=>{
    window.fetch.mockResolvedValue(ok({dates:{'2026-09-12':7}}));create();await settle();
    const body=window.fetch.mock.calls[0][1].body;
    expect([body.get('action'),body.get('nonce'),body.get('status'),body.getAll('destinations[]').join(),body.has('start'),body.has('length')]).toEqual(['get_lead_departure_calendar','table-nonce','confirmed','1,2',false,false]);
    expect(document.querySelector('td[aria-label="12/09/2026, 7 leads"]')?.classList.contains('crm-date-has-leads')).toBe(true);
  });
  test.each([['a lost',()=>Promise.reject(new TypeError('Failed to fetch'))],['a refused',async()=>answer(500,{success:false,data:{message:'Erreur'}})],['an empty',async()=>ok(null)]])('%s answer says the dates are unavailable',async(name,reply)=>{
    window.fetch.mockImplementation(reply);create();await settle();
    expect(document.querySelector('[role="status"]').textContent).toBe('Dates indisponibles. Rouvrez le calendrier pour réessayer.');
  });
});

describe('edition choices of the lead form',()=>{
  const setup=()=>{document.body.innerHTML='<div id="lead"><div class="lead_trip_dropdown"><ul><li class="search-li"></li></ul></div></div>';return document.querySelector('#lead');};
  const choose=(root,render)=>window.CrmNextReservationScope.fetch(root,'trips',new URLSearchParams({action:'get_trip_choices',nonce:'table-nonce',lead_id:'9'}),render);
  test('are read with the form payload and nonce, then rendered',async()=>{
    const root=setup(),render=jest.fn();window.fetch.mockResolvedValue(ok({trips:[{id:7}]}));await choose(root,render);
    const body=window.fetch.mock.calls[0][1].body;
    expect([body.get('action'),body.get('nonce'),body.get('lead_id'),body.get('only_available')]).toEqual(['get_trip_choices','table-nonce','9','true']);
    expect(render).toHaveBeenCalledWith({trips:[{id:7}]});expect(root.querySelector('.lead_trip_dropdown').hasAttribute('aria-busy')).toBe(false);
  });
  test.each([['a lost',()=>Promise.reject(new TypeError('Failed to fetch'))],['a refused',async()=>answer(200,{success:false,data:{message:'Refusé'}})]])('%s answer shows the selector notice',async(name,reply)=>{
    const root=setup(),render=jest.fn();window.fetch.mockImplementation(reply);await choose(root,render);
    expect(root.querySelector('.crm-edition-scope-error').textContent).toBe('Chargement impossible. Réessayez avec le sélecteur.');expect(render).not.toHaveBeenCalled();
  });
  test('a newer request cancels the older one quietly',async()=>{
    const root=setup(),render=jest.fn();window.fetch.mockImplementationOnce(aborted).mockResolvedValueOnce(ok({trips:[]}));
    const first=choose(root,render);await settle();await choose(root,render);await first;
    expect(window.fetch.mock.calls[0][1].signal.aborted).toBe(true);expect(render).toHaveBeenCalledTimes(1);expect(root.querySelector('.crm-edition-scope-error')).toBeNull();
  });
});

describe('table core',()=>{
  // The functions under test, extracted with the caches and globals they read (the whole file would start a table).
  const source=read('vendor/table-core.js').replace(/\r/g,'');
  const extract=name=>{const at=source.indexOf(`function ${name}(`),start=source.slice(at-6,at)==='async '?at-6:at;return source.slice(start).split('\n}\n')[0]+'\n}';};
  const names=['updateUserPrefs','getAdminDatatableColumnFilterConfig','resolveAdminDatatableFilterOptions'];
  let api;
  beforeEach(()=>{
    window.triplanAdminData={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'table-nonce'};jest.spyOn(console,'error').mockImplementation(()=>{});
    api=new Function('triplanAdminData',`let adminUserPrefsWrite=null,adminUserPrefsDirty=false;const currentUser=42,userPrefs={leadsPageSize:50},persistAdminLocalPanelTablePrefs=()=>{};
      ${names.map(extract).join('\n')}
      return {${names.join(',')}};`)(window.triplanAdminData);
  });
  afterEach(()=>{console.error.mockRestore();});
  const sent=index=>Object.fromEntries(window.fetch.mock.calls[index][1].body);
  test('table preferences are saved with the table nonce, kept alive, and a failure is only logged',async()=>{
    await api.updateUserPrefs();expect(window.fetch.mock.calls[0][1].keepalive).toBe(true);
    expect(sent(0)).toMatchObject({action:'set_user_prefs',nonce:'table-nonce',user_id:'42',prefs:'{"leadsPageSize":50}'});
    window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));await expect(api.updateUserPrefs()).resolves.toBeUndefined();expect(console.error).toHaveBeenCalled();
  });
  test('a column gives its own filter options; the core has no named server lists',async()=>{
    expect(await api.resolveAdminDatatableFilterOptions({filterConfig:{options:()=>[{value:'a',label:'A'}]}})).toEqual([{value:'a',label:'A'}]);
    expect(await api.resolveAdminDatatableFilterOptions({filterConfig:{options:[{value:'b',label:'B'}]}})).toEqual([{value:'b',label:'B'}]);
    expect(await api.resolveAdminDatatableFilterOptions({filterConfig:{optionsSource:'destinations'}})).toEqual([]);
    expect(await api.resolveAdminDatatableFilterOptions({})).toEqual([]);
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe('table core hooks (#1187)',()=>{
  // Triplan's classic adapters reach the table core only as hooks; without them the table keeps its own loader.
  const source=read('vendor/table-core.js').replace(/\r/g,'');
  const extract=name=>{const at=source.indexOf(`function ${name}(`);return source.slice(at).split('\n}\n')[0]+'\n}';};
  const api=new Function(`${['getAdminDatatableHook','setAdminDatatableState'].map(extract).join('\n')}; return {setAdminDatatableState};`)();
  const page=()=>{document.body.innerHTML='<div class="loading"></div><table id="datatable"></table>';return {loader:document.querySelector('.loading'),table:document.querySelector('#datatable')};};
  afterEach(()=>{delete window.CrmNextHooks;});
  test('without a hook the table shows its own loader',()=>{
    const {loader,table}=page();
    api.setAdminDatatableState({isLoading:true});expect([loader.style.display,table.style.display]).toEqual(['block','none']);
    api.setAdminDatatableState({isLoading:false});expect([loader.style.display,table.style.display]).toEqual(['none','initial']);
  });
  test.each(['tableDecorator','mobileTable'])('a %s hook that shows the loading state itself replaces the loader',name=>{
    const {loader,table}=page(),setLoading=jest.fn(()=>true);window.CrmNextHooks={get:hook=>hook===name?{setLoading}:undefined};
    api.setAdminDatatableState({isLoading:true});
    expect(setLoading).toHaveBeenCalledWith(table,true);expect([loader.style.display,table.style.display]).toEqual(['none','initial']);
  });
});
