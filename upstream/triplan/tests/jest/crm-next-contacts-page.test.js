const fs=require('fs'),path=require('path');
// Triplan describes its segments (contact-segments.js) right before the contacts module's list, as app.js loads them.
const source=['contact-segments.js','contacts-page.js'].map(name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8')).join(';');
const dropdown=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/pipeline-dropdown.js'),'utf8');
const settle=async()=>{for(let i=0;i<18;i++)await Promise.resolve();};
const row=(id,extra={})=>({id,first_name:'Salma',last_name:'Idrissi '+id,full_name:'Salma Idrissi '+id,phone:'+212600000000',email:'s'+id+'@example.test',gender:'F',age:36,birthday:'1990-03-15',booking_count:3,trip_count:2,revenue:12500.5,reward_points:1200,source:'instagram',client_status:'client_fidele',client_status_label:'Client fidèle',...extra});
let page,adapter,dt,config,width,resize,requests,documentSelections;
const bodyOf=action=>requests.filter(body=>body.get('action')===action);
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(dropdown);});
beforeEach(()=>{
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  document.body.innerHTML='<section class="list-pane"><section id="contacts-page"></section></section><dialog id="modal"></dialog>';width=900;requests=[];documentSelections=0;
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});window.MutationObserver=class{observe(){}disconnect(){}};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.TriplanNextFormat={numericDate:value=>value.split('-').reverse().join('/')};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const action=body.get('action');return {ok:true,json:async()=>action==='get_contacts_pipeline_counts'?{success:true,data:{counts:{prospect:6404,client:8839,client_fidele:982,all:16225,trash:3,email_verified:7100,marketing_consent:5200,new:40,interested:12}}}:{success:true,data:{draw:1,recordsTotal:16225,recordsFiltered:2,data:[row(41),row(42,{trip_count:1,client_status:'client',client_status_label:'Client'})]}}};});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:fn=>{resize=fn;return jest.fn();}};window.PrototypeRecords={empty:({title})=>'<p>'+title+'</p>'};window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),copyIds:jest.fn(),filters:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},zoom:jest.fn()};
  window.setAdminDatatableBulkSelection=(table,ids)=>table._triplanSelectedIds=new Set(ids);window.clearAdminDatatableBulkSelection=table=>table._triplanSelectedIds.clear();
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#contact-datatable').append(element);let onDraw=()=>{};dt={data:[],_triplanSelectedIds:new Set(),_triplanColFilters:{},_triplanSortState:{col:'revenue',dir:'asc'},_triplanTableElement:element,columns:{adjust:jest.fn()},on:(_event,fn)=>{onDraw=fn;},row:node=>({data:()=>dt.data.find(item=>String(item.id)===node.dataset.id)}),ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:1,start:0,length:20,search:{value:''}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'"></tr>').join('');onDraw();});})}};dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtres</button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(source);page=window.PrototypeContactsPage;adapter={open:jest.fn(),modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>page.destroy());

test('B2C list asks the server for computed figures and keeps an exportable request',async()=>{
  await page.activate();await settle();
  expect(config.mode).toBe('server');
  expect(config.columns.map(col=>col.name)).toEqual(['client_status','id','full_name','gender','age','birthday','phone','email','city','booking_count','trip_count','revenue','reward_points','last_lead_date','source']);
  const body=bodyOf('get_contacts').at(-1);
  expect(Object.fromEntries(body)).toMatchObject({action:'get_contacts',nonce:'n0nce',contact_type:'particulier',client_stats:'1',datatable_mode:'1',order_col:'revenue',order_dir:'asc'});
  expect(body.has('status')).toBe(false);expect(body.has('client_status')).toBe(false);
  expect(dt._triplanFilterPayload).toMatchObject({action:'get_contacts',nonce:'n0nce',contact_type:'particulier',client_stats:'1'});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
});

test('status pills show server counts and filter without reloading the Leads workspace',async()=>{
  await page.activate();await settle();
  const counts=[...document.querySelectorAll('[data-pipe-count]')].map(node=>node.textContent);
  expect(counts).toEqual(['16225','6404','8839','982','16225','7100','5200']);
  expect(Object.fromEntries(bodyOf('get_contacts_pipeline_counts')[0])).toMatchObject({contact_type:'particulier',client_stats:'1'});
  document.querySelector('[data-pipe-value="client_fidele"]').click();await settle();
  expect(documentSelections).toBe(0);expect(dt.lastReset).toBe(true);
  expect(bodyOf('get_contacts').at(-1).get('client_status')).toBe('client_fidele');
  expect(document.querySelector('[data-pipe-caption]').textContent).toBe('Client fidèle');
  document.querySelector('[data-contacts-trash]').click();await settle();
  expect(bodyOf('get_contacts').at(-1).get('status')).toBe('trash');
  expect(document.querySelector('[data-contacts-trash]').getAttribute('aria-pressed')).toBe('true');
});

test('cells render computed status, figures and identity; exports keep readable values',async()=>{
  await page.activate();await settle();
  const column=name=>config.columns.find(col=>col.name===name),item=row(41);
  expect(column('client_status').render(item.client_status,'display',item)).toBe('<span class="status-cell client_fidele">Client fidèle</span>');
  expect(column('client_status').render(item.client_status,'export',item)).toBe('Client fidèle');
  expect(column('client_status').filterConfig.options.map(option=>option.value)).toEqual(['prospect','client','client_fidele']);
  expect(column('full_name').render(item.full_name,'display',item)).toContain('data-contact="41"');
  expect(column('revenue').render(item.revenue,'export',item)).toBe((12500.5).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD');
  expect(column('revenue').render(item.revenue,'sort',item)).toBe(12500.5);
  expect(column('gender').render('','export',{})).toBe('Non renseigné');
  expect(column('birthday').render('1990-03-15','export',item)).toBe('15/03/1990');
  for(const name of ['gender','age','birthday','source'])expect(column(name).orderable).toBe(false);
  for(const name of ['trip_count','revenue'])expect(column(name).filterable).toBe(false);
  expect(column('booking_count').filterConfig.options.map(option=>option.value)).toEqual(['0','1','2-5','5-10','10+']);
  expect(column('last_lead_date').filterConfig.type).toBe('date-range');
});

test('compact view lists the loaded page and global search returns openable contacts',async()=>{
  await page.activate();await settle();width=350;resize();
  const rows=document.querySelectorAll('.contact-list-row');
  expect(rows).toHaveLength(2);expect(rows[0].querySelector('[data-contact="41"]')).not.toBeNull();expect(rows[1].textContent).toContain('Client');
  page.selected('contact:42',['contact:41','contact:42']);
  expect(rows[1].classList.contains('is-selected')).toBe(true);expect(rows[0].classList.contains('is-open')).toBe(true);
  const result=await page.search('Salma');
  expect(bodyOf('get_contacts').at(-1).get('search')).toBe('Salma');
  expect(result[0]).toMatchObject({id:41,name:'Salma Idrissi 41',pipelineLabel:'Client fidèle'});
});

test('server errors offer a retry instead of fabricated rows',async()=>{
  window.fetch.mockImplementation(async(_url,{body})=>{requests.push(body);return {ok:false,status:403,json:async()=>({success:false,data:{message:'Acces refuse'}})};});
  await page.activate();await settle();
  expect(document.querySelector('.contact-load-error').hidden).toBe(false);
  expect(document.querySelector('.contact-load-error').textContent).toContain('Acces refuse');
  expect(dt.response).toMatchObject({data:[],recordsTotal:0,recordsFiltered:0});
});

const remount=(segment,extra={})=>{
  page.destroy();window.TriplanNextConfig={...window.TriplanNextConfig,route:{query:{segment}},...extra};
  window.eval(source);page=window.PrototypeContactsPage;page.mount(adapter);
};

test('B2B list keeps the contact pipeline, company and production filters (#636)',async()=>{
  remount('entreprise');await page.activate();await settle();
  expect(page.segment).toBe('entreprise');
  expect(config.columns.map(col=>col.name)).toEqual(['status','id','full_name','phone','email','city','company','reward_points','lead_count','last_lead_date']);
  expect(config.columnPrefsKey).toBe('nextContactsEntrepriseCols');expect(config.key).toBe('crm-next-contacts-entreprise');
  const body=Object.fromEntries(bodyOf('get_contacts').at(-1));
  expect(body).toMatchObject({contact_type:'entreprise',datatable_mode:'1'});expect(body.client_stats).toBeUndefined();
  expect(bodyOf('get_contacts_pipeline_counts').at(-1).has('client_stats')).toBe(false);
  expect([...document.querySelectorAll('[data-pipe-field="status"] [data-pipe-count]')].map(node=>node.textContent)).toEqual(['16225','40','12','8839']);
  const column=name=>config.columns.find(col=>col.name===name),item={id:7,first_name:'Amal',last_name:'Bennani',status:'interested',company:'Atlas',position:'RH',lead_count:3};
  expect(column('status').render('interested','display',item)).toBe('<span class="status-cell interested">Intéressé</span>');
  expect(column('status').orderable).toBe(false);
  expect(column('full_name').render(undefined,'export',item)).toBe('Amal Bennani');
  expect(column('company').render('Atlas','display',item)).toContain('<span class="table-secondary">RH</span>');
  expect(column('company').render('Atlas','export',item)).toBe('Atlas · RH');
  expect(column('lead_count').filterConfig.options.map(option=>option.value)).toEqual(['0','1','2-5','5-10','10+']);
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="new"]').click();await settle();
  expect(bodyOf('get_contacts').at(-1).get('status')).toBe('new');
  // The contact pipeline and trash share one server filter: choosing one clears the other.
  document.querySelector('[data-contacts-trash]').click();await settle();
  expect(bodyOf('get_contacts').at(-1).get('status')).toBe('trash');
  expect(document.querySelector('[data-pipe-field="status"] .crm-pipe-trigger').dataset.selection).toBe('');
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="client"]').click();await settle();
  expect(bodyOf('get_contacts').at(-1).get('status')).toBe('client');
  expect(document.querySelector('[data-contacts-trash]').getAttribute('aria-pressed')).toBe('false');
  page.filters(jest.fn());
  expect(window.PrototypeCollectionTable.filters.mock.calls.at(-1)[2].tones.status('interested')).toBe('interested');
});

test('email and consent filters combine with the status and show their counts',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-pipe-value="client_fidele"]').click();await settle();
  document.querySelector('[data-pipe-field="contact_flag"] [data-pipe-value="marketing_consent"]').click();await settle();
  const body=bodyOf('get_contacts').at(-1);
  expect(body.get('marketing_consent')).toBe('1');expect(body.get('client_status')).toBe('client_fidele');expect(body.has('email_verified')).toBe(false);
  expect(document.querySelector('[data-pipe-field="contact_flag"] [data-pipe-caption]').textContent).toBe('Consentement marketing');
  document.querySelector('[data-pipe-field="contact_flag"] [data-pipe-value=""]').click();await settle();
  expect(bodyOf('get_contacts').at(-1).has('marketing_consent')).toBe(false);
  expect(documentSelections).toBe(0);
});

test('provider list has no company column and city choices come from the server',async()=>{
  remount('prestataire');await page.activate();await settle();
  expect(config.columns.map(col=>col.name)).not.toContain('company');
  window.fetch.mockImplementationOnce(async(_url,{body})=>{requests.push(body);return {ok:true,json:async()=>({success:true,data:{cities:['Fès','','Rabat']}})};});
  const options=await config.columns.find(col=>col.name==='city').filterConfig.options();
  expect(options).toEqual([{value:'Fès',label:'Fès'},{value:'Rabat',label:'Rabat'}]);
  expect(Object.fromEntries(bodyOf('get_contact_city_options')[0])).toMatchObject({contact_type:'prestataire'});
  width=350;resize();window.fetch.mockImplementation(async(_url,{body})=>{requests.push(body);return {ok:true,json:async()=>({success:true,data:{draw:1,recordsTotal:0,recordsFiltered:0,data:[],counts:{}}})};});
  document.querySelector('[data-contacts-trash]').click();await settle();
  expect(document.querySelector('#contact-list').textContent).toContain('Corbeille vide');
});

test('create opens the shared wizard in this segment, then the new contact',async()=>{
  await page.activate();await settle();
  expect(document.querySelector('[data-contacts-create]').hidden).toBe(true);
  let onCreated;window.CrmCreate={open:jest.fn(async(_kind,options)=>{onCreated=options.onCreated;})};
  remount('entreprise',{creationTypes:{contact:{label:'Contact'}}});await page.activate();await settle();
  const button=document.querySelector('[data-contacts-create]');
  expect(button.hidden).toBe(false);expect(button.getAttribute('aria-label')).toBe('Créer un contact B2B');
  button.click();
  expect(window.CrmCreate.open).toHaveBeenCalledWith('contact',expect.objectContaining({defaults:{contact_types:['entreprise']},returnFocus:button}));
  const loads=bodyOf('get_contacts').length;await onCreated({id:'905'});await settle();
  expect(adapter.open).toHaveBeenCalledWith(905);expect(bodyOf('get_contacts').length).toBeGreaterThan(loads);
  await expect(onCreated({id:'x'})).rejects.toThrow('L’ouverture de la fiche créée est indisponible.');
  delete window.CrmCreate;
});
