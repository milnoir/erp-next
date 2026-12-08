// « Demandes de blacklist » in CRM Next (#634): the classic list, status filter and decisions on the shared local table.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const person=(id,name)=>({lead_id:id-1000,contact_id:id,name});
const request=(id,status,extra={})=>({id,version:'v'+id,names:'',status,participants:[person(2000+id,'Test Client '+id)],reason:'Test — raison '+id,edition_id:3001,edition:'Test — Atlas',requester_id:8,requester:'Test Accompagnateur',requested_at:1764000000,
  reviewer_id:status==='pending'?0:5,reviewer:status==='pending'?'':'Test Responsable',reviewed_at:status==='pending'?0:1764100000,...extra});
let page,adapter,options,dt,width,requests,listing,answers,confirmed,documentSelections;
const bodies=operation=>requests.filter(body=>body.get('operation')===operation);
const rowsShown=()=>[...document.querySelectorAll('#blacklist-datatable tbody tr')].map(tr=>Number(tr.dataset.id));
const caption=()=>document.querySelector('[data-pipe-field="status"] [data-pipe-caption]').textContent;
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="status"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="blacklist-requests-page"></section></section>';width=900;requests=[];confirmed=true;documentSelections=0;answers=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={rows:[request(7105,'pending',{participants:[person(2045,'Test Client A'),person(2054,'Test Client B')],names:'Test Client A, Test Client B'}),request(7104,'pending'),request(7103,'approved'),request(7102,'rejected')],can_review:true,can_delete:true};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const result=body.get('operation')==='list'?{status:200,body:{success:true,data:JSON.parse(JSON.stringify(listing))}}:answers.shift();return {ok:result.status===200,status:result.status,json:async()=>result.body};});
  window.CrmConfirm={open:jest.fn(async()=>confirmed)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#blacklist-datatable').append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(row=>'<tr data-id="'+row.id+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(read('assets/crm-next/blacklist-requests-page.js'));page=window.PrototypeBlacklistRequestsPage;
  adapter={openContact:jest.fn(),openEdition:jest.fn(),modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>page.destroy());

test('the classic list loads once on a local table and opens on the pending requests',async()=>{
  await page.activate();await settle();
  expect(Object.fromEntries(bodies('list')[0])).toEqual({action:'triplan_blacklist_requests',nonce:'n0nce',operation:'list'});
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,rowIdPrefix:'blacklist-request-',localDatatableOverrides:{language:{emptyTable:'Aucune demande',zeroRecords:'Aucune demande ne correspond aux filtres'}}});
  expect(options.columns.map(column=>column.title)).toEqual(['Clients concernés','Édition','Demandeur','Raison','Décision']);
  expect(options.columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['names','text-multi'],['edition','text-multi'],['requester','text-multi'],['reason','text-multi']]);
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(rowsShown()).toEqual([7105,7104]);expect(caption()).toBe('En attente');
  expect(counts()).toEqual({pending:'2',approved:'1',rejected:'1',all:'4'});
  const first=document.querySelector('#blacklist-datatable tbody tr');
  expect([...first.querySelectorAll('[data-blacklist-contact]')].map(node=>node.textContent)).toEqual(['Test Client A','Test Client B']);
  expect(first.querySelector('[data-blacklist-decision="approved"]').getAttribute('aria-label')).toBe('Approuver la demande : Test Client A, Test Client B');
  expect(first.querySelector('[data-blacklist-delete]')).not.toBeNull();
  // The plain value keeps the column filters and table search working on names.
  expect(options.columns[0].render('Test Client A, Test Client B','filter',listing.rows[0])).toBe('Test Client A, Test Client B');
});

test('clients open their contact and the edition its record',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-blacklist-contact="2054"]').click();document.querySelector('[data-blacklist-edition="3001"]').click();
  expect(adapter.openContact).toHaveBeenCalledWith(2054);expect(adapter.openEdition).toHaveBeenCalledWith(3001);
  page.selected('contact:2054',['contact:2054']);
  const open=document.querySelector('[data-blacklist-contact="2054"]');expect(open.classList.contains('is-open')).toBe(true);expect(open.getAttribute('aria-current')).toBe('true');
  expect(open.closest('tr').classList.contains('is-selected')).toBe(true);
});

test('the status choice filters locally without reaching the Leads workspace',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="all"]').click();await settle();
  expect(documentSelections).toBe(0);expect(caption()).toBe('Toutes');expect(dt.lastReset).toBe(true);
  expect(rowsShown()).toEqual([7105,7104,7103,7102]);expect(bodies('list')).toHaveLength(1);
  const decided=[...document.querySelectorAll('#blacklist-datatable tbody tr')].slice(2).map(tr=>tr.querySelector('.blacklist-decision').textContent);
  expect(decided).toEqual(['ApprouvéeTest Responsable','RejetéeTest Responsable']);
  document.querySelector('[data-pipe-field="status"] [data-pipe-value="rejected"]').click();await settle();
  expect(rowsShown()).toEqual([7102]);
});

test('« Approuver » asks first, sends the version, then shows the classic notice',async()=>{
  await page.activate();await settle();
  confirmed=false;document.querySelector('[data-blacklist-decision="approved"][data-id="7105"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Approuver cette demande ?',confirmLabel:'Approuver',danger:true,details:[{label:'Clients',value:'Test Client A, Test Client B'},{label:'Raison',value:'Test — raison 7105'}]}));
  expect(bodies('decide')).toEqual([]);
  confirmed=true;let release;answers.push({status:200,body:{success:true,data:request(7105,'approved',{version:'v7105-2',participants:listing.rows[0].participants})}});
  window.fetch.mockImplementationOnce(async(_url,{body})=>{requests.push(body);await new Promise(resolve=>{release=resolve;});const result=answers.shift();return {ok:true,status:200,json:async()=>result.body};});
  document.querySelector('[data-blacklist-decision="approved"][data-id="7105"]').click();await settle();
  expect(page.hasPending()).toBe(true);expect(document.querySelector('[data-blacklist-decision="rejected"][data-id="7105"]').disabled).toBe(true);
  release();await settle();
  expect(Object.fromEntries(bodies('decide')[0])).toEqual({action:'triplan_blacklist_requests',nonce:'n0nce',operation:'decide',id:'7105',decision:'approved',version:'v7105'});
  expect(adapter.notice).toHaveBeenCalledWith('Demande approuvée. Les contacts sont sur liste noire.');
  expect(page.hasPending()).toBe(false);expect(rowsShown()).toEqual([7104]);expect(counts()).toEqual({pending:'1',approved:'2',rejected:'1',all:'4'});
});

test('« Rejeter » needs no confirmation, as in the classic page',async()=>{
  await page.activate();await settle();
  answers.push({status:200,body:{success:true,data:request(7104,'rejected')}});
  document.querySelector('[data-blacklist-decision="rejected"][data-id="7104"]').click();await settle();
  expect(window.CrmConfirm.open).not.toHaveBeenCalled();
  expect(Object.fromEntries(bodies('decide')[0])).toMatchObject({id:'7104',decision:'rejected',version:'v7104'});
  expect(adapter.notice).toHaveBeenCalledWith('Demande rejetée. Les contacts sont inchangés.');expect(rowsShown()).toEqual([7105]);
});

test('a request changed elsewhere shows the server message and reads the list again',async()=>{
  await page.activate();await settle();
  listing.rows[1]=request(7104,'approved');
  answers.push({status:409,body:{success:false,data:{message:'Cette demande a déjà changé. Actualisez la liste.'}}});
  document.querySelector('[data-blacklist-decision="rejected"][data-id="7104"]').click();await settle();
  expect(adapter.notice).toHaveBeenCalledWith('Cette demande a déjà changé. Actualisez la liste.');
  expect(bodies('list')).toHaveLength(2);expect(rowsShown()).toEqual([7105]);expect(counts()).toEqual({pending:'1',approved:'2',rejected:'1',all:'4'});
});

test('administrators delete a request after the classic warning; a blacklist already applied stays',async()=>{
  await page.activate();await settle();
  confirmed=false;document.querySelector('[data-blacklist-delete="7104"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Supprimer cette demande ?',message:'Une blacklist déjà approuvée restera appliquée au contact.',confirmLabel:'Supprimer',danger:true}));
  expect(bodies('delete')).toEqual([]);
  confirmed=true;answers.push({status:200,body:{success:true,data:{deleted:true}}});
  document.querySelector('[data-blacklist-delete="7104"]').click();await settle();
  expect(Object.fromEntries(bodies('delete')[0])).toEqual({action:'triplan_blacklist_requests',nonce:'n0nce',operation:'delete',id:'7104',version:'v7104'});
  expect(adapter.notice).toHaveBeenCalledWith('Demande supprimée.');expect(rowsShown()).toEqual([7105]);expect(counts().all).toBe('3');
});

test('without review or delete rights the requests are read only',async()=>{
  listing.can_review=false;listing.can_delete=false;
  await page.activate();await settle();
  expect(document.querySelector('[data-blacklist-decision],[data-blacklist-delete]')).toBeNull();
  expect([...document.querySelectorAll('#blacklist-datatable .blacklist-decision')].map(node=>node.textContent)).toEqual(['En attente','En attente']);
});

test('narrow panes list one card per request with the same actions',async()=>{
  width=500;await page.activate();await settle();
  expect(document.querySelector('#blacklist-table-region').hidden).toBe(true);expect(document.querySelector('#blacklist-list').hidden).toBe(false);
  const cards=[...document.querySelectorAll('.blacklist-list-row')];expect(cards.map(card=>Number(card.dataset.id))).toEqual([7105,7104]);
  expect(cards[1].querySelector('.blacklist-list-meta').textContent).toBe('Demandé par Test Accompagnateur');
  cards[1].querySelector('[data-blacklist-contact]').click();expect(adapter.openContact).toHaveBeenCalledWith(9104);
  answers.push({status:200,body:{success:true,data:request(7104,'rejected')}});
  cards[1].querySelector('[data-blacklist-decision="rejected"]').click();await settle();
  expect([...document.querySelectorAll('.blacklist-list-row')].map(card=>Number(card.dataset.id))).toEqual([7105]);
});

test('a failed list offers a retry',async()=>{
  window.fetch.mockImplementationOnce(async()=>({ok:false,status:403,json:async()=>({success:false,data:{message:'Accès refusé.'}})}));
  await page.activate();await settle();
  const error=document.querySelector('.blacklist-load-error');expect(error.hidden).toBe(false);expect(error.textContent).toContain('Accès refusé.');
  error.querySelector('[data-blacklist-retry]').click();await settle();
  expect(error.hidden).toBe(true);expect(rowsShown()).toEqual([7105,7104]);
});
