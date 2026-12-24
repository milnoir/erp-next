// « Codes promo » in CRM Next (#653): the classic /CRM/travel-promotions page (indicators, state choice, table, archive,
// « Nouveau code ») on the shared local table, and the code's record (the classic editor, section by section), over
// triplan_travel_promotions with each code's version.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const code=(id,extra={})=>({id,name:'Test — Code '+id,code:'TEST-'+id,type:'percent',value:10,scope:'both',start_date:'',end_date:'',usage_limit:0,usage_count:0,
  first_order_only:false,card_only:false,active:true,archived:false,state:'active',legacy:false,version:'v'+id,...extra});
const listing=()=>({records:[
  code(7101,{name:'Test — Été',value:12.5,end_date:'2027-02-07',usage_limit:50,usage_count:12}),
  code(7102,{type:'flat',value:150,scope:'activity',card_only:true,usage_count:4}),
  code(7103,{first_order_only:true,scope:'group_trip',usage_count:31,legacy:true}),
  code(7104,{state:'scheduled',start_date:'2027-01-10',end_date:'2027-02-01'}),
  code(7107,{active:false,archived:true,state:'archived',usage_count:9})],
  stats:{total:5,active:3,scheduled:1,used:56},scopes:{both:'Voyages de groupe et activités',group_trip:'Voyages de groupe uniquement',activity:'Activités uniquement'},loyalty:true});
let page,adapter,mounts,dt,width,calls,server,confirmed,dialogs;
const options=()=>mounts.at(-1);
const listCalls=()=>calls.filter(values=>values.operation==='list');
const rowsShown=()=>[...document.querySelectorAll('#travel-promotions-datatable tbody tr')].map(tr=>Number(tr.dataset.id));
// Each cell's text, its lines (name and note, amount and condition) separated by a space.
const cells=id=>[...document.querySelector('#travel-promotions-datatable tbody tr[data-id="'+id+'"]').children].map(td=>td.innerHTML.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim());
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="state"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const metrics=()=>Object.fromEntries([...document.querySelectorAll('[data-promotion-metric]')].map(node=>[node.dataset.promotionMetric,node.textContent]));
const refusal=(message,status,code='')=>Object.assign(Error(message),{status,code,confirmed:status<500});
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="travel-promotions-page"></section></section>';width=900;mounts=[];calls=[];confirmed=true;dialogs=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  // A server with the classic rules the tests need: a list, saves and archives answered with the code read again.
  server={list:listing(),answer:null};
  window.TriplanNextActions={request:jest.fn(async(action,values)=>{calls.push({action,...values});
    if(server.answer){const answer=server.answer;server.answer=null;if(answer instanceof Error)throw answer;return answer;}
    if(values.operation==='list')return JSON.parse(JSON.stringify(server.list));
    if(values.operation==='archive')return {record:{...server.list.records.find(row=>row.id===Number(values.id)),active:false,archived:true,state:'archived',version:'v-archived'}};
    return {record:code(Number(values.id)||7200,{name:values.promotion_name,code:values.promotion_code,type:values.promotion_type,value:Number(values.promotion_value),version:'v-saved'})};})};
  window.CrmConfirm={open:jest.fn(async()=>confirmed)};window.PrototypeCopy={write:jest.fn(async()=>{})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={...window.CrmNextRecords,empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{mounts.push(value);const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector(value.hostSelector).append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(row=>'<tr data-id="'+row.id+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.CrmNextI18n={t:value=>value};
  for(const file of ['travel-promotions-data.js','travel-promotions.js','travel-promotions-page.js'])window.eval(read('assets/crm-next/'+file));page=window.PrototypeTravelPromotionsPage;
  // The application's dialog: the body in an open <dialog>, closed by its close().
  adapter={open:jest.fn(),changed:jest.fn(),listed:jest.fn(),notice:jest.fn(),modal:jest.fn((title,body)=>{const dialog=document.createElement('dialog');dialog.dataset.title=title;dialog.append(body);dialog.open=true;
    dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new Event('close'));};document.body.append(dialog);dialogs.push(dialog);})};
});
afterEach(()=>{page.destroy();for(const name of ['TriplanNextTravelPromotions','PrototypeTravelPromotion','PrototypeTravelPromotionsPage'])delete window[name];});

test('the codes load once: the classic indicators and columns, the actions pinned right, the states counted',async()=>{
  page.mount(adapter);await page.activate();await settle();
  expect(listCalls()).toHaveLength(1);expect(calls[0]).toMatchObject({action:'triplan_travel_promotions',operation:'list'});
  expect(options()).toMatchObject({mode:'local',selectable:false,pageLength:20,key:'crm-next-travel-promotions',columnPrefsKey:'nextTravelPromotionsCols'});
  expect(options().columns.map(column=>column.title)).toEqual(['Campagne','Code','Remise','Application','Validité','Usage','État','Actions']);
  expect(options().columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['name','text-multi'],['code','text-multi'],['discount','text-multi'],['application','multi-select'],['validity','text-multi'],['usage_count','number'],['status','multi-select']]);
  expect(options().columns.at(-1)).toMatchObject({name:'actions',fixedRight:true,toggleable:false,orderable:false});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(metrics()).toEqual({total:'5',active:'3',scheduled:'1',used:'56'});
  expect(counts()).toEqual({all:'5',active:'3',scheduled:'1',inactive:'0',expired:'0',archived:'1'});
  expect(rowsShown()).toEqual([7101,7102,7103,7104,7107]);
  expect(cells(7101).slice(0,7)).toEqual(['Test — Été','TEST-7101','12,5 %','Voyages de groupe et activités','Jusqu’au 07/02/2027','12 / 50','Actif']);
  expect(cells(7102).slice(2,6)).toEqual(['150 Dhs Paiement en ligne','Activités uniquement','Sans limite','4 / illimité']);
  expect(cells(7103)[0]).toBe('Test — Code 7103 Code historique compatible');expect(cells(7103)[2]).toBe('10 % Première réservation');
  expect(cells(7104)[4]).toBe('Du 10/01/2027 au 01/02/2027');expect(cells(7107)[6]).toBe('Archivé');
  // Archived codes are not archived again; the others name their action for screen readers.
  expect([...document.querySelectorAll('[data-promotion-archive]')].map(node=>Number(node.dataset.promotionArchive))).toEqual([7101,7102,7103,7104]);
  expect(document.querySelector('[data-promotion-archive="7101"]').getAttribute('aria-label')).toBe('Archiver Test — Été');
  expect(document.querySelector('[data-promotion-loyalty]').hidden).toBe(false);
  // The open codes follow the list.
  expect(adapter.listed).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({id:7101,kind:'promotion',version:'v7101'})]));
});

test('the state choice filters locally; a code, its pen or its row opens the record; the code is copied',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-pipe-field="state"] [data-pipe-value="scheduled"]').click();await settle();
  expect(rowsShown()).toEqual([7104]);expect(dt.lastReset).toBe(true);expect(listCalls()).toHaveLength(1);
  document.querySelector('[data-pipe-field="state"] [data-pipe-value="all"]').click();await settle();
  document.querySelector('.promotion-open[data-promotion-open="7102"]').click();
  document.querySelector('.promotion-row-actions [data-promotion-open="7103"]').click();
  options().onRowClick({id:7104});
  expect(adapter.open.mock.calls).toEqual([[7102],[7103],[7104]]);
  const copy=document.querySelector('[data-promotion-copy="7101"]');copy.click();await settle();
  expect(window.PrototypeCopy.write).toHaveBeenCalledWith(copy,'TEST-7101');expect(adapter.notice).toHaveBeenCalledWith('Code TEST-7101 copié.');
  page.selected('promotion:7102',['promotion:7102']);
  expect(document.querySelector('tr[data-id="7102"]').classList.contains('is-selected')).toBe(true);
});

test('archiving asks first, sends the version, updates the row and the open record; a refusal reads the list again',async()=>{
  page.mount(adapter);await page.activate();await settle();
  confirmed=false;document.querySelector('[data-promotion-archive="7101"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Archiver et désactiver ce code promo ?',danger:true,details:[{label:'Code',value:'TEST-7101'},{label:'Campagne',value:'Test — Été'}]}));
  expect(calls.filter(values=>values.operation==='archive')).toEqual([]);
  confirmed=true;document.querySelector('[data-promotion-archive="7101"]').click();await settle();
  expect(calls.find(values=>values.operation==='archive')).toEqual({action:'triplan_travel_promotions',operation:'archive',id:'7101',version:'v7101'});
  expect(cells(7101)[6]).toBe('Archivé');expect(metrics()).toMatchObject({active:'2'});expect(counts()).toMatchObject({archived:'2'});
  expect(adapter.changed).toHaveBeenCalledWith(expect.objectContaining({id:7101,state:'archived',version:'v-archived'}));
  expect(adapter.notice).toHaveBeenLastCalledWith('Le code promo a été archivé et désactivé.');expect(listCalls()).toHaveLength(1);
  server.answer=refusal('Ce code promo a changé depuis son ouverture. Actualisez-le avant de réessayer.',409,'conflict');
  document.querySelector('[data-promotion-archive="7102"]').click();await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Ce code promo a changé depuis son ouverture. Actualisez-le avant de réessayer.');
  expect(listCalls()).toHaveLength(2);expect(page.hasPending()).toBe(false);
});

test('« Nouveau code » is the classic form: a generated or typed code is cleaned, the code is created and opened',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-promotion-create]').click();await settle();
  const dialog=dialogs.at(-1),form=dialog.querySelector('form');
  expect(dialog.dataset.title).toBe('Nouveau code');expect(page.hasDraft()).toBe(true);
  expect([...form.querySelectorAll('legend')].map(node=>node.textContent)).toEqual(['Code et remise','Validité et limites']);
  expect([...form.querySelectorAll('[name^="promotion_"]')].map(node=>node.name)).toEqual(window.TriplanNextTravelPromotions.FIELDS);
  expect(form.querySelector('[name="promotion_active"]').checked).toBe(true);expect(form.querySelector('[name="promotion_usage_limit"]').value).toBe('0');
  expect([...form.querySelector('[name="promotion_scope"]').options].map(option=>option.textContent)).toEqual(['Voyages de groupe et activités','Voyages de groupe uniquement','Activités uniquement']);
  form.querySelector('[data-promotion-generate]').click();expect(form.querySelector('[name="promotion_code"]').value).toMatch(/^TRIP-[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{7}$/);
  const input=form.querySelector('[name="promotion_code"]');input.value='hiver-été 27!';input.dispatchEvent(new Event('input',{bubbles:true}));expect(input.value).toBe('HIVER-ETE27');
  // Empty required fields: the browser's check, nothing sent.
  form.querySelector('[data-promotion-create-submit]').click();await settle();expect(calls.filter(values=>values.operation==='save')).toEqual([]);
  form.querySelector('[name="promotion_name"]').value='Test — Hiver';form.querySelector('[name="promotion_value"]').value='15';form.querySelector('[name="promotion_card_only"]').checked=true;
  form.querySelector('[data-promotion-create-submit]').click();await settle();
  expect(calls.find(values=>values.operation==='save')).toEqual({action:'triplan_travel_promotions',operation:'save',promotion_name:'Test — Hiver',promotion_code:'HIVER-ETE27',promotion_type:'percent',promotion_value:'15',
    promotion_scope:'both',promotion_start_date:'',promotion_end_date:'',promotion_usage_limit:'0',promotion_first_order_only:'',promotion_card_only:'1',promotion_active:'1'});
  expect(dialog.open).toBe(false);expect(adapter.notice).toHaveBeenCalledWith('Le code promo a été enregistré.');expect(listCalls()).toHaveLength(2);
  expect(adapter.open).toHaveBeenCalledWith(7200);expect(page.hasDraft()).toBe(false);
});

test('a refused new code keeps the form with the classic message; a lost answer reads the list again on closing',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-promotion-create]').click();await settle();
  const dialog=dialogs.at(-1),form=dialog.querySelector('form');
  form.querySelector('[name="promotion_name"]').value='Test — Doublon';form.querySelector('[name="promotion_code"]').value='TEST-7101';form.querySelector('[name="promotion_value"]').value='5';
  server.answer=refusal('Ce code existe déjà. Choisissez un code unique.',422,'duplicate');
  form.querySelector('[data-promotion-create-submit]').click();await settle();
  expect(dialog.open).toBe(true);expect(form.querySelector('[data-promotion-create-error]').hidden).toBe(false);
  expect(form.querySelector('[data-promotion-create-error]').textContent).toBe('Ce code existe déjà. Choisissez un code unique.');
  server.answer=Object.assign(TypeError('Failed to fetch'),{});
  form.querySelector('[data-promotion-create-submit]').click();await settle();
  expect(form.querySelector('[data-promotion-create-error]').textContent).toBe('Enregistrement non confirmé. Actualisez les codes avant de réessayer.');
  expect(listCalls()).toHaveLength(1);form.querySelector('[data-promotion-create-cancel]').click();await settle();
  expect(dialog.open).toBe(false);expect(listCalls()).toHaveLength(2);expect(adapter.open).not.toHaveBeenCalled();
});

test('narrow panes show one card per code; a failed read offers a retry; without the loyalty right there is no link',async()=>{
  width=500;server.list.loyalty=false;page.mount(adapter);await page.activate();await settle();
  const list=document.querySelector('#travel-promotions-list');
  expect(list.hidden).toBe(false);expect(list.querySelectorAll('.promotion-list-row')).toHaveLength(5);
  expect(list.querySelector('[data-id="7102"]').textContent.replace(/\s+/g,' ')).toContain('150 Dhs · Paiement en ligne · Activités uniquement');
  expect(document.querySelector('[data-promotion-loyalty]').hidden).toBe(true);
  server.answer=refusal('Codes promo indisponibles. Réessayez.',500);await page.reload();await settle();
  expect(document.querySelector('.promotion-load-error').hidden).toBe(false);
  document.querySelector('[data-promotion-retry]').click();await settle();expect(document.querySelector('.promotion-load-error').hidden).toBe(true);
});

describe('the record',()=>{
  let host,controller,saved,P;
  const mountRecord=async(record=window.TriplanNextTravelPromotions.model(code(7101,{name:'Test — Été',end_date:'2027-02-07',usage_limit:50,usage_count:12})))=>{
    await window.TriplanNextTravelPromotions.list();host=document.createElement('div');document.body.append(host);saved=[];
    controller=P.mount(host,record,{notify:adapter.notice,refresh:jest.fn(),onSaved:fresh=>saved.push(fresh),onChange:jest.fn()});return record;
  };
  const facts=key=>[...host.querySelectorAll('[data-promotion-block="'+key+'"] dd')].map(node=>node.textContent);
  beforeEach(()=>{P=window.PrototypeTravelPromotion;});
  afterEach(()=>controller?.destroy());

  test('it reads as the classic editor: identity, « Code et remise », « Validité et limites »',async()=>{
    await mountRecord();
    expect(host.querySelector('#record-name').textContent).toBe('Test — Été');
    expect(host.querySelector('.contact-actions [data-promotion-copy]').textContent).toBe('TEST-7101');
    expect(facts('code')).toEqual(['Test — Été','TEST-7101','10 % · Pourcentage','Voyages de groupe et activités']);
    expect(facts('limits')).toEqual(['Jusqu’au 07/02/2027','12 / 50','Non','Non','Oui · Actif']);
    expect(P.actions(window.TriplanNextTravelPromotions.model(code(1))).map(item=>item.label)).toEqual(['Modifier','Copier le code','Actualiser','Archiver']);
    expect(P.actions(window.TriplanNextTravelPromotions.model(code(1,{archived:true,state:'archived'}))).map(item=>item.action)).not.toContain('archive');
  });

  test('a section is edited on its own and saved with every classic field and the version it was opened with',async()=>{
    await mountRecord();
    host.querySelector('[data-promotion-edit="limits"]').click();
    expect(controller.hasDraft()).toBe(true);expect(host.querySelector('[data-promotion-edit="code"]').disabled).toBe(true);
    const form=host.querySelector('[data-promotion-form]');
    expect([...form.querySelectorAll('[name]')].map(node=>node.name)).toEqual(['promotion_start_date','promotion_end_date','promotion_usage_limit','promotion_first_order_only','promotion_card_only','promotion_active']);
    expect(form.querySelector('.promotion-usage').textContent).toBe('12 utilisation(s) enregistrée(s)');
    // A newer version read meanwhile keeps the draft and its version: the server will answer 409.
    controller.sync(window.TriplanNextTravelPromotions.model(code(7101,{name:'Test — Été',version:'v-other'})),{fresh:true});
    form.querySelector('[name="promotion_first_order_only"]').checked=true;form.querySelector('[name="promotion_end_date"]').value='2027-03-01';
    host.querySelector('[data-promotion-save]').click();await settle();
    expect(calls.at(-1)).toEqual({action:'triplan_travel_promotions',operation:'save',id:'7101',version:'v7101',promotion_name:'Test — Été',promotion_code:'TEST-7101',promotion_type:'percent',promotion_value:'10',
      promotion_scope:'both',promotion_start_date:'',promotion_end_date:'2027-03-01',promotion_usage_limit:'50',promotion_first_order_only:'1',promotion_card_only:'',promotion_active:'1'});
    expect(controller.hasDraft()).toBe(false);expect(saved).toHaveLength(1);expect(adapter.notice).toHaveBeenCalledWith('Le code promo a été enregistré.');
  });

  test('a refusal stays in the section; a lost answer locks the record until it is read again; cancel leaves the read view',async()=>{
    await mountRecord();
    host.querySelector('[data-promotion-edit="code"]').click();
    let form=host.querySelector('[data-promotion-form]');form.querySelector('[name="promotion_value"]').value='120';
    server.answer=refusal('Une remise en pourcentage ne peut pas dépasser 100 %.',422,'percent');host.querySelector('[data-promotion-save]').click();await settle();
    expect(form.querySelector('[role="alert"]').textContent).toBe('Une remise en pourcentage ne peut pas dépasser 100 %.');expect(controller.hasDraft()).toBe(true);
    server.answer=TypeError('Failed to fetch');host.querySelector('[data-promotion-save]').click();await settle();
    expect(form.querySelector('[role="alert"]').textContent).toBe('Enregistrement non confirmé. Actualisez les codes avant de réessayer.');
    expect(host.querySelector('[data-promotion-save]').disabled).toBe(true);
    host.querySelector('[data-promotion-cancel]').click();expect(controller.hasDraft()).toBe(false);expect(host.querySelector('[data-promotion-edit="code"]').disabled).toBe(true);
    controller.sync(window.TriplanNextTravelPromotions.model(code(7101,{version:'v2'})),{fresh:true});expect(host.querySelector('[data-promotion-edit="code"]').disabled).toBe(false);
    // Escape leaves the section too.
    host.querySelector('[data-promotion-edit="code"]').click();form=host.querySelector('[data-promotion-form]');
    form.querySelector('[name="promotion_name"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(controller.hasDraft()).toBe(false);
  });

  test('« Archiver » asks first and sends the version; « Copier le code » and « Actualiser » are in the menu',async()=>{
    await mountRecord();
    confirmed=false;await controller.run('archive');expect(calls.filter(values=>values.operation==='archive')).toEqual([]);
    confirmed=true;await controller.run('archive');await settle();
    expect(calls.at(-1)).toEqual({action:'triplan_travel_promotions',operation:'archive',id:'7101',version:'v7101'});
    expect(host.querySelector('.identity-name .status-cell').textContent).toBe('Archivé');expect(saved.at(-1)).toMatchObject({archived:true});
    await controller.run('copy');await settle();expect(window.PrototypeCopy.write).toHaveBeenCalledWith(null,'TEST-7101');
    host.querySelector('[data-promotion-edit="code"]').click();await controller.run('refresh');
    expect(adapter.notice).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications avant d’actualiser.');
  });

  test('a code the server sends without a version is refused',()=>{
    expect(()=>window.TriplanNextTravelPromotions.model({id:4,name:'Test'})).toThrow('Un code promo reçu est invalide.');
    expect(window.TriplanNextTravelPromotions.model(code(4,{state:'unknown',start_date:'01/02/2027'}))).toMatchObject({state:'inactive',start_date:''});
  });
});
