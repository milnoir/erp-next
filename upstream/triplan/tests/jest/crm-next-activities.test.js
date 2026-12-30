// Activities catalogue (#643): transport model, read-only record and the classic catalogue columns.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const record=extra=>({id:4001,name:'Test — Parapente',shortTitle:'Parapente',status:'publish',publicUrl:'https://staging.example.test/activite/test/',price:'900',pricingMode:'per_person',version:'activity-v1',revisions:{4001:2},
  options:[{title:'Tandem',description:'<p onclick="x()">Vol <script>alert(1)</script>accompagné</p>',price:'900'},{title:'Solo',description:'',price:0}],providers:[{id:8101,name:'Test — Transport',group:'Transport',mode:'selected'}],...extra});

describe('activity data',()=>{
  let api,fetchMock;
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal',presenceNonce:'presence'};window.eval(read('activity-data.js'));api=window.TriplanNextActivities;});
  afterEach(()=>{delete window.TriplanNextActivities;delete window.TriplanNextConfig;});
  test('reads one activity with numeric money, a known pricing mode and only its own revision',async()=>{
    fetchMock.mockResolvedValue(response({activity:record({price:'',pricingMode:'other',multiActivated:1})}));
    const value=await api.activity(4001);
    expect(value).toMatchObject({id:4001,price:null,pricingMode:'per_person',multiActivated:false,revisions:{4001:2}});
    expect(value.options.map(row=>row.price)).toEqual([900,0]);
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_activity',nonce:'normal',operation:'read',id:'4001'});
  });
  test('the list uses the collection action and errors keep their status',async()=>{
    fetchMock.mockResolvedValueOnce(response({rows:[],total:0}));await api.list();
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_activity_collection',nonce:'normal',operation:'list'});
    fetchMock.mockResolvedValueOnce(response({message:'Accès refusé.',code:'activity_error'},403));await expect(api.activity(4001)).rejects.toMatchObject({status:403,message:'Accès refusé.'});
  });
  test('a section save needs the lease claim, sends only the scoped patch and marks unconfirmed writes',async()=>{
    const claims={4001:{token:'claim-token-12345678901234',revision:2}};
    await expect(api.saveSection(4001,'offer',{price:0},{version:'activity-v1',claims:{}})).rejects.toMatchObject({status:409});expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(response({activity:record({price:0,version:'activity-v2',canEditSeo:true,choices:{departures:['Rabat'],types:[]}})}));
    const saved=await api.saveSection(4001,'offer',{price:0},{version:'activity-v1',claims});
    expect(saved).toMatchObject({price:0,version:'activity-v2',canEditSeo:true,choices:{departures:['Rabat'],types:[]}});
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_activity',nonce:'normal',operation:'save',id:'4001',section:'offer',patch:'{"price":0}',version:'activity-v1',_crm_presence:JSON.stringify(claims)});
    fetchMock.mockResolvedValueOnce(response({message:'Le montant enregistré doit être vérifié.',uncertain:true},500));
    await expect(api.saveSection(4001,'offer',{price:1},{version:'activity-v2',claims})).rejects.toMatchObject({uncertain:true,saved:true,status:500});
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(api.saveSection(4001,'offer',{price:1},{version:'activity-v2',claims})).rejects.toMatchObject({uncertain:true,message:expect.stringContaining('non confirmé')});
  });
  test('provider applicability uses the classic endpoint for this activity, one provider at a time',async()=>{
    fetchMock.mockResolvedValueOnce(response({rows:[{id:8101,name:'Test',checked:true,version:'v1'}]}));
    expect(await api.providers(4001)).toHaveLength(1);
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_prestataire_applicability',nonce:'normal',operation:'list',target:'activity:4001'});
    fetchMock.mockResolvedValueOnce(response({checked:false,mode:'selected',version:'v2'}));
    await api.setProvider(4001,{id:8101,version:'v1'},false);
    expect(Object.fromEntries(fetchMock.mock.calls[1][1].body)).toEqual({action:'triplan_prestataire_applicability',nonce:'normal',operation:'set',target:'activity:4001',provider_id:'8101',checked:'0',version:'v1'});
  });
  test('invalid or unversioned records fail closed and a foreign endpoint is never called',async()=>{
    for(const value of [null,{},record({id:0}),record({version:''}),record({revisions:{}})])expect(()=>api.model(value)).toThrow();
    window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(api.list()).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('activity record',()=>{
  beforeEach(()=>{window.eval(read('activities.js'));});
  const render=extra=>{document.body.innerHTML=window.PrototypeActivities.render(record(extra));return document.body;};
  test('shows every section of the classic editor in order with the public page and overview',()=>{
    const host=render();
    expect([...host.querySelectorAll('[data-activity-block]')].map(node=>node.querySelector('h3').textContent)).toEqual(['Identité','Tarification','Options','Contenu','Programme','Questions fréquentes','Référencement','Prestataires applicables']);
    expect(host.querySelector('.identity-name .status-cell.green').textContent).toBe('Publiée');expect(host.querySelector('a[href="https://staging.example.test/activite/test/"]')).not.toBeNull();
    expect([...host.querySelectorAll('.workspace-overview strong')].map(node=>node.textContent)).toEqual(['900 MAD','2','1']);
    const options=host.querySelector('.activity-options-read');expect(options.querySelectorAll('tbody tr')).toHaveLength(2);expect(options.textContent).toContain('0 MAD');
  });
  test('rich text stays readable but never executable and names are escaped',()=>{
    const host=render({name:'<img src=x onerror=alert(1)>'});
    expect(host.querySelector('script')).toBeNull();expect(host.querySelector('[onclick]')).toBeNull();expect(host.querySelector('.activity-option-description').textContent).toContain('accompagné');
    expect(host.querySelector('#record-name').textContent).toBe('<img src=x onerror=alert(1)>');
  });
  test('custom unit pricing shows its unit; a trashed activity has no public link and empty lists say so',()=>{
    const host=render({pricingMode:'custom_unit',unitLabel:'quad',status:'trash',options:[],providers:[],days:[],qna:[]});
    const offer=host.querySelector('[data-activity-block="offer"]').textContent;expect(offer).toContain('Unité personnalisée');expect(offer).toContain('quad');
    expect(host.querySelector('.identity-name a')).toBeNull();expect(host.querySelector('[data-activity-block="options"]').textContent).toContain('le prix par défaut s’applique');
    expect(host.querySelector('[data-activity-block="providers"]').textContent).toContain('Aucun prestataire applicable');
  });
});

describe('activity record editing',()=>{
  let host,api,callbacks,base,sent,controller,editable,session;
  const claims={4001:{token:'claim-token-12345678901234',revision:2}};
  const open=async key=>{host.querySelector('[data-activity-edit="'+key+'"]').click();await flush();return host.querySelector('[data-activity-section="'+key+'"]');};
  const type=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
  const submit=async section=>{section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  beforeEach(()=>{
    sent=[];editable=true;session={error:'',busy:false,refresh:jest.fn(async()=>{})};for(const name of ['product-providers.js','destinations.js','destination-editor.js','activities.js','activity-editor.js'])window.eval(read(name));
    window.structuredClone=value=>JSON.parse(JSON.stringify(value));window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.CrmMediaLibrary={pick:jest.fn(async()=>null)};
    base=record({canEdit:true,canEditSeo:false,canEditProviders:true,location:'Agafay',duration:'Demi-journée',time:'9h',departures:['Marrakech'],types:['Parapente'],choices:{departures:['Marrakech','Rabat'],types:['Parapente','Karting']},
      included:['Encadrement'],highlights:[],excluded:[],description:'<p>Vol</p>',per:'personne',multiActivated:false,qna:[],days:[{title:'Matin',segments:[{activity:'<p>Accueil</p>',images:[]}]}],seo:{}});
    api={saveSection:jest.fn(async(_id,_section,patch)=>({...base,...patch,version:'activity-v2'})),activity:jest.fn(async()=>({...base,providers:[],version:'activity-v1'})),
      providers:jest.fn(async()=>[{id:8101,name:'Test — Transport',group:'Transport',checked:true,mode:'selected',active:true,version:'p1'},{id:8102,name:'Test — Riad',group:'Hébergement',checked:true,mode:'all',active:false,version:'p2'}]),
      setProvider:jest.fn(async(_id,row,checked)=>{sent.push([row.id,row.version,checked]);return {checked:false,mode:'selected',version:'p3'};})};
    callbacks={data:api,guardedAction:jest.fn(async(_id,run)=>run(claims)),confirm:jest.fn(async()=>true),onSaved:jest.fn(),notify:jest.fn(),reconcile:jest.fn(async()=>{}),canEdit:()=>editable,getSession:()=>session};
    document.body.innerHTML=window.PrototypeActivities.render(base);host=document.querySelector('.activity-workspace');controller=window.PrototypeActivities.mount(host,base,callbacks);
  });
  afterEach(()=>{for(const name of ['PrototypeDestinations','TriplanDestinationEditor','TriplanActivityEditor','TriplanNextProductProviders','CrmMediaLibrary'])delete window[name];});
  test('every classic section is editable; SEO only for administrators; a read-only record has no edit control',()=>{
    expect([...host.querySelectorAll('[data-activity-edit]')].map(node=>node.dataset.activityEdit)).toEqual(['identity','offer','options','content','program','faq']);
    expect(host.querySelector('[data-activity-providers]')).not.toBeNull();
    // The applicability endpoint answers the provider roles only (#644).
    document.body.innerHTML=window.PrototypeActivities.render({...base,canEditProviders:false});expect(document.querySelector('[data-activity-providers]')).toBeNull();
    document.body.innerHTML=window.PrototypeActivities.render({...base,canEditSeo:true});expect(document.querySelector('[data-activity-edit="seo"]')).not.toBeNull();
    document.body.innerHTML=window.PrototypeActivities.render({...base,readOnly:true});expect(document.querySelector('[data-activity-edit],[data-activity-providers]')).toBeNull();
  });
  test('a section saves only its changed fields with the lease claims and keeps an explicit zero price',async()=>{
    const section=await open('offer');expect(section.querySelector('[data-unit-field]').hidden).toBe(true);
    section.querySelector('[name=pricingMode][value=custom_unit]').click();expect(section.querySelector('[data-unit-field]').hidden).toBe(false);
    type(section.querySelector('[name=unitLabel]'),'quad');type(section.querySelector('[name=price]'),'0');await submit(section);
    expect(api.saveSection).toHaveBeenCalledWith(4001,'offer',{pricingMode:'custom_unit',unitLabel:'quad',price:0},{version:'activity-v1',claims});
    expect(callbacks.onSaved).toHaveBeenCalled();expect(section.querySelector('form')).toBeNull();expect(section.textContent).toContain('0 MAD');expect(callbacks.notify).toHaveBeenCalledWith('Activité enregistrée.','success');
  });
  test('a conflict keeps the draft and offers to reread; cancelling a changed draft asks first',async()=>{
    api.saveSection.mockRejectedValueOnce(Object.assign(Error('L’activité a changé. Relisez-la avant de réessayer.'),{status:409}));
    const section=await open('offer');type(section.querySelector('[name=per]'),'groupe');await submit(section);
    const error=section.querySelector('[data-activity-error]');expect(error.hidden).toBe(false);expect(error.textContent).toContain('a changé');expect(error.querySelector('[data-activity-retry]').hidden).toBe(false);
    expect(section.querySelector('[name=per]').value).toBe('groupe');expect(section.querySelector('[data-activity-save]').disabled).toBe(true);
    callbacks.confirm.mockResolvedValueOnce(false);section.querySelector('[data-activity-cancel]').click();await flush();expect(section.querySelector('form')).not.toBeNull();
    section.querySelector('[data-activity-cancel]').click();await flush();expect(callbacks.confirm).toHaveBeenCalledWith('Annuler les modifications ?',expect.any(String));expect(section.querySelector('form')).toBeNull();
  });
  test('a lost record session keeps an open draft, says why and « Relire » takes the record back',async()=>{
    const section=await open('offer'),per=section.querySelector('[name=per]'),message=()=>section.querySelector('[data-activity-error]');type(per,'groupe');
    editable=false;session.error='Activité indisponible. Réessayez.';controller.sync({...base,readOnly:true});
    expect(message().hidden).toBe(false);expect(message().querySelector('span').textContent).toBe('Activité indisponible. Réessayez.');
    expect(message().querySelector('[data-activity-retry]').hidden).toBe(false);expect(section.querySelector('[data-activity-save]').disabled).toBe(true);
    expect(per.disabled).toBe(true);expect(per.value).toBe('groupe');
    await submit(section);expect(api.saveSection).not.toHaveBeenCalled();expect(message().hidden).toBe(false);
    callbacks.reconcile.mockImplementation(async()=>{editable=true;session.error='';});
    message().querySelector('[data-activity-retry]').click();await flush();
    expect(callbacks.reconcile).toHaveBeenCalledWith(4001);expect(message().hidden).toBe(true);expect(per.disabled).toBe(false);expect(section.querySelector('[data-activity-save]').disabled).toBe(false);
    await submit(section);expect(api.saveSection).toHaveBeenCalledWith(4001,'offer',{per:'groupe'},{version:'activity-v1',claims});
  });
  test('a background read only disables an open draft for its duration, without a message',async()=>{
    const section=await open('offer');editable=false;session.busy=true;controller.sync(base);
    expect(section.querySelector('[data-activity-error]').hidden).toBe(true);expect(section.querySelector('[data-activity-save]').disabled).toBe(true);
    await submit(section);expect(section.querySelector('[data-activity-error]').hidden).toBe(true);expect(api.saveSection).not.toHaveBeenCalled();
    editable=true;session.busy=false;controller.sync(base);
    expect(section.querySelector('[data-activity-save]').disabled).toBe(false);expect(section.querySelector('[name=per]').disabled).toBe(false);
  });
  test('option rows are added, reordered and removed; a missing price blocks the save',async()=>{
    const section=await open('options');section.querySelector('[data-activity-action="add-row"]').click();await flush();
    let rows=section.querySelectorAll('[data-activity-row]');type(rows[2].querySelector('[name=option_title]'),'Duo');await submit(section);expect(api.saveSection).not.toHaveBeenCalled();
    type(rows[2].querySelector('[name=option_price]'),'50.5');rows[2].querySelector('[data-activity-action="up"]').click();await flush();
    expect([...section.querySelectorAll('[data-row-index]')].map(node=>node.textContent)).toEqual(['Option 1','Option 2','Option 3']);
    rows=section.querySelectorAll('[data-activity-row]');rows[2].querySelector('[data-activity-action="remove"]').click();await flush();
    expect(callbacks.confirm).toHaveBeenCalledWith('Supprimer cet élément ?',expect.any(String));await submit(section);
    const patch=api.saveSection.mock.calls[0][2];expect(Object.keys(patch)).toEqual(['options']);
    expect(patch.options.map(row=>[row.title,row.price])).toEqual([['Tandem',900],['Duo',50.5]]);
  });
  test('identity needs a city and accepts a new one, as the classic checkboxes do',async()=>{
    const section=await open('identity');section.querySelector('[name=departures][value=Marrakech]').click();await submit(section);expect(api.saveSection).not.toHaveBeenCalled();
    const group=section.querySelector('[data-activity-choices="departures"]');group.querySelector('[data-choice-new]').value='  Ouarzazate ';group.querySelector('[data-activity-action="add-choice"]').click();await flush();
    await submit(section);expect(api.saveSection).toHaveBeenCalledWith(4001,'identity',{departures:['Ouarzazate']},expect.any(Object));
  });
  test('content and programme reuse the destination editor with the activity lists and media scope',async()=>{
    const content=await open('content');expect([...content.querySelectorAll('legend')].map(node=>node.textContent)).toEqual(['Points forts','Inclus','Exclus']);
    const program=await open('program');expect(program.querySelector('[name=day_title]').value).toBe('Matin');
    program.querySelector('[data-author-action="gallery"]').click();await flush();expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith(expect.objectContaining({scope:'activity',recordId:4001}));
    type(program.querySelector('[name=day_title]'),'Matinée');await submit(program);
    expect(api.saveSection).toHaveBeenCalledWith(4001,'program',{days:[{title:'Matinée',segments:[{activity:'<p>Accueil</p>',images:[]}]}]},expect.any(Object));
  });
  test('providers are written one at a time on the provider, then the record is read again',async()=>{
    host.querySelector('[data-activity-providers]').click();await flush();const section=host.querySelector('[data-activity-section="providers"]');
    expect(section.textContent).toContain('Inactif · Applicable partout');expect(section.querySelector('[data-provider-count]').textContent).toBe('2 applicable(s) sur 2.');
    const box=section.querySelector('[data-provider-id="8101"]');box.checked=false;box.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(api.setProvider.mock.calls[0][0]).toBe(4001);expect(sent).toEqual([[8101,'p1',false]]);expect(section.querySelector('[data-provider-id="8101"]').checked).toBe(false);expect(section.querySelector('[data-provider-status]').textContent).toBe('Applicabilité enregistrée.');
    expect(callbacks.guardedAction).not.toHaveBeenCalled();
    section.querySelector('[data-activity-providers-done]').click();await flush();expect(api.activity).toHaveBeenCalledWith(4001);expect(callbacks.onSaved).toHaveBeenCalled();
    // The record's session re-reads its copy first, or the next render paints the old list back (#1851).
    expect(session.refresh.mock.invocationCallOrder[0]).toBeLessThan(callbacks.onSaved.mock.invocationCallOrder[0]);
    expect(section.querySelector('[data-activity-providers]')).not.toBeNull();
  });
});

describe('activity catalogue page',()=>{
  const row=(id,extra={})=>({id,title:'Activité '+id,short_title:'Court '+id,post_status:'publish',status_label:'',types:['Parapente'],price:900,duration:'Demi-journée',location:'Agafay',options_count:2,public_url:'https://staging.example.test/activite/'+id+'/',can_edit:true,...extra});
  let page,adapter,dt,config,width,resize;
  beforeEach(()=>{
    document.body.innerHTML='<section class="list-pane"><section id="activities-page" class="collection-page"></section></section>';
    sessionStorage.clear();width=900;
    Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
    window.ResizeObserver=class{observe(){}disconnect(){}};window.MutationObserver=class{observe(){}disconnect(){}};
    window.TriplanNextConfig={user:{id:7},nonce:'nonce',ajaxUrl:location.origin+'/api'};
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:callback=>{resize=callback;return jest.fn();}};
    window.PrototypeRecords={empty:({title})=>'<p>'+title+'</p>'};window.PrototypeSkeleton={show:jest.fn(()=>jest.fn()),shapes:{},table:jest.fn()};window.PrototypeTableReorder={mount:jest.fn()};
    window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},zoom:jest.fn()};
    window.userPrefs={};window.applyAdminDatatableColumnWidths=jest.fn();window.clearAdminDatatableBulkSelection=jest.fn(table=>table._triplanSelectedIds.clear());window.setAdminDatatableBulkSelection=jest.fn((table,ids)=>{table._triplanSelectedIds=new Set(ids);});
    window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{
      config=options;const element=document.createElement('table');element.innerHTML='<thead><tr></tr></thead><tbody></tbody>';document.querySelector('#activity-datatable').append(element);
      let onDraw=()=>{},pageIndex=0;const draw=()=>{element.querySelector('tbody').innerHTML=dt.data.map(row=>'<tr data-id="'+row.id+'"><td>'+config.columns[0].render(row.title,'display',row)+'</td></tr>').join('');onDraw();};
      const pageFn=value=>{pageIndex=value;return dt;};pageFn.info=()=>({page:pageIndex});
      dt={data:options.data,_triplanSelectedIds:new Set(),_triplanTableElement:element,_triplanColumnWidthPrefsKey:'activityWidths',columns:{adjust:jest.fn()},on:(_name,handler)=>{onDraw=handler;},rows:()=>({data:()=>({toArray:()=>dt.data})}),row:node=>({data:()=>dt.data.find(row=>String(row.id)===node.dataset.id)}),page:pageFn,draw,_triplanLocalReload:()=>{dt.data=dt._triplanLocalSourceData;draw();}};
      const table={getDatatable:()=>dt,currentData:options.data,destroy:jest.fn()};options.afterMount(dt,element);return table;
    })};
    window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtrer</button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';footer.innerHTML='<div class="crm-table-pager"></div>';return table._triplanChrome={toolbar,menu,footer};}};
    adapter={open:jest.fn(async()=>{}),modal:jest.fn(),notice:jest.fn(),onIdle:jest.fn(),list:jest.fn(async()=>({rows:[row(1),row(2,{post_status:'draft',status_label:'Brouillon',price:null,public_url:''})],total:2,canCreate:true}))};
    window.eval(read('activity-page.js'));page=window.PrototypeActivityPage;page.mount(adapter);
  });
  afterEach(()=>{page.destroy();jest.restoreAllMocks();delete window.CrmCreate;delete window.PrototypeActivityPage;});

  test('the table keeps the classic columns, badges only unpublished rows and filters by status',async()=>{
    await page.activate();
    expect(config.columns.map(column=>column.name)).toEqual(['title','id','types','price','duration','location','options_count']);
    expect(config.columns.map(column=>column.title)).toEqual(['Titre','ID','Type','Prix par défaut (MAD)','Durée','Localisation','Options']);
    expect(config.key).toBe('crm-next-activities');expect(config.columns.find(column=>column.name==='options_count').filterable).toBe(false);
    const price=config.columns.find(column=>column.name==='price');expect(price.render(null,'display')).toBe('—');expect(price.filterConfig.type).toBe('number');
    expect(document.querySelector('tr[data-id="1"] .status-cell')).toBeNull();expect(document.querySelector('tr[data-id="2"] .status-cell').textContent).toBe('Brouillon');
    expect(document.querySelector('[data-activity-status] option[value="draft"]').dataset.count).toBe('1');
    const select=document.querySelector('[data-activity-status]');select.querySelector('[value="draft"]').selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));
    expect(dt.data.map(item=>item.id)).toEqual([2]);expect(JSON.parse(sessionStorage.getItem('triplan-next-activities:7')).status).toEqual(['draft']);
    document.querySelector('[data-activity-open="2"]').click();await flush();expect(adapter.open).toHaveBeenCalledWith(2);
  });
  test('compact rows show facts and the public page; create follows the server permission',async()=>{
    width=360;await page.activate();
    const first=document.querySelector('.activity-list-row[data-id="1"]');expect(first.textContent).toContain('Agafay · Demi-journée');expect(first.textContent).toContain('900 MAD');expect(first.querySelector('a[target="_blank"]')).not.toBeNull();
    expect(document.querySelector('.activity-list-row[data-id="2"] a')).toBeNull();
    window.CrmCreate={open:jest.fn(async()=>({id:9}))};expect(document.querySelector('[data-activity-create]').hidden).toBe(false);document.querySelector('[data-activity-create]').click();await flush();
    expect(window.CrmCreate.open).toHaveBeenCalledWith('activity',expect.any(Object));
    adapter.list.mockResolvedValueOnce({rows:[row(1)],total:1,canCreate:false});await page.reload();expect(document.querySelector('[data-activity-create]').hidden).toBe(true);
    expect(page.search('agafay').map(item=>item.id)).toEqual([1]);
  });
  test('an incomplete list is an error, not an empty catalogue',async()=>{
    adapter.list.mockResolvedValue({rows:[row(1)],total:3,canCreate:true});await page.activate();
    expect(document.querySelector('.destination-load-error').hidden).toBe(false);expect(document.querySelector('.destination-load-error').textContent).toContain('incomplète');
  });
});
