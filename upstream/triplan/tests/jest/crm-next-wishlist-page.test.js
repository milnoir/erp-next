// « Favoris clients » in CRM Next (#923): the classic page's stages, destination filter, search, columns and removal buttons.
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/wishlist-page.js'),'utf8');
const dropdown=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/pipeline-dropdown.js'),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const row=(user,place,extra={})=>({id:user+'-'+place,user_id:user,destination_id:place,contact_id:900+user,client:'Salma Idrissi '+user,phone:'+212 600-000000',email:'s'+user+'@example.test',destination:'Test — Merzouga',stage:'never',trip:null,request:null,action:'ask',...extra});
const stages=[{value:'all',label:'Tous',count:3},{value:'never',label:'Jamais voyagé',count:2},{value:'travelled',label:'A voyagé ou va voyager',count:1},{value:'removed',label:'Retirés',count:4}];
let page,adapter,dt,config,width,resize,requests,documentSelections,listing,answer;
const bodyOf=operation=>requests.filter(body=>body.get('operation')===operation);
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(dropdown);});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="wishlists-page"></section></section>';width=900;requests=[];documentSelections=0;
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={data:[row(41,7),row(42,7,{contact_id:0,client:'Compte #42',stage:'travelled',trip:{lead_id:5001,status:'past_trip',count:2,label:'Voyage passé ×2'},request:{status:'pending',source:'team',label:'Demandé le 03/12/2026 (Nora)'},action:'cancel'})],
    recordsTotal:3,recordsFiltered:2,stage:'all',stages,destinations:[{id:7,title:'Test — Merzouga',count:2},{id:8,title:'Test — Chefchaouen',count:1}],empty:false};
  answer={done:true,change:'ask',message:'Demande envoyée : le client la voit dans « Mes favoris ».'};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);return {ok:true,json:async()=>({success:true,data:body.get('operation')==='list'?JSON.parse(JSON.stringify(listing)):answer})};});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:fn=>{resize=fn;return jest.fn();}};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#wishlist-datatable').append(element);let onDraw=()=>{};let search='';
    dt={data:[],_triplanTableElement:element,columns:{adjust:jest.fn()},search:value=>{if(value===undefined)return search;search=value;return dt;},on:(_event,fn)=>{onDraw=fn;},row:node=>({data:()=>dt.data.find(item=>item.id===node.dataset.id)}),
      ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:1,start:0,length:20,search:{value:search}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'">'+options.columns.map(column=>'<td>'+column.render(item[column.data],'display',item)+'</td>').join('')+'</tr>').join('');onDraw();});})}};
    dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(source);page=window.PrototypeWishlistPage;adapter={openContact:jest.fn(),openLead:jest.fn(),modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>page.destroy());

test('the list asks the service for one page of a stage and keeps an exportable request',async()=>{
  await page.activate();await settle();
  expect(config.mode).toBe('server');expect(config.serverSort).toBe(false);
  expect(config.columns.map(column=>column.title)).toEqual(['Client','Téléphone','E-mail','Destination','Voyage','Retrait des favoris']);
  expect(config.columns.every(column=>column.orderable===false&&column.filterable===false)).toBe(true);
  expect(Object.fromEntries(bodyOf('list').at(-1))).toEqual({action:'triplan_next_wishlists',nonce:'n0nce',operation:'list',stage:'all',start:'0',length:'20'});
  expect(dt._triplanFilterPayload).toMatchObject({action:'triplan_next_wishlists',operation:'list',stage:'all'});
  expect(dt.response).toMatchObject({recordsTotal:3,recordsFiltered:2});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
});

test('stage and destination pipelines show the service counts and filter on the server',async()=>{
  await page.activate();await settle();
  const counts=field=>[...document.querySelectorAll('[data-pipe-field="'+field+'"] [data-pipe-count]')].map(node=>node.textContent);
  expect(counts('stage')).toEqual(['3','2','1','4']);
  expect([...document.querySelectorAll('[data-pipe-field="stage"] [data-pipe-label]')].map(node=>node.textContent)).toEqual(['Tous','Jamais voyagé','A voyagé ou va voyager','Retirés']);
  expect(counts('destination')).toEqual(['3','2','1']);
  expect(document.querySelector('[data-pipe-field="stage"] [data-pipe-caption]').textContent).toBe('Tous');
  document.querySelector('[data-pipe-field="stage"] [data-pipe-value="travelled"]').click();await settle();
  expect(documentSelections).toBe(0);expect(dt.lastReset).toBe(true);
  expect(bodyOf('list').at(-1).get('stage')).toBe('travelled');
  document.querySelector('[data-pipe-field="destination"] [data-pipe-value="8"]').click();await settle();
  expect(bodyOf('list').at(-1).get('destination')).toBe('8');expect(bodyOf('list').at(-1).get('stage')).toBe('travelled');
  expect(document.querySelector('[data-pipe-field="destination"] [data-pipe-caption]').textContent).toBe('Test — Chefchaouen');
});

test('the table search goes to the service with the stage and destination',async()=>{
  await page.activate();await settle();
  dt.search('salma merzouga');dt.ajax.reload(null,true);await settle();
  expect(Object.fromEntries(bodyOf('list').at(-1))).toMatchObject({search:'salma merzouga',stage:'all'});
  // A destination that no longer has a favourite leaves the filter, as it leaves the classic select.
  document.querySelector('[data-pipe-field="destination"] [data-pipe-value="8"]').click();await settle();
  listing.destinations=[{id:7,title:'Test — Merzouga',count:2}];dt.ajax.reload(null,false);await settle();
  expect(bodyOf('list').at(-1).has('destination')).toBe(false);
});

test('cells keep the classic columns, links and buttons; exports stay readable',async()=>{
  await page.activate();await settle();
  const column=title=>config.columns.find(item=>item.title===title),[known,unknown]=listing.data;
  expect(column('Client').render(known.client,'display',known)).toContain('data-wishlist-contact="941"');
  expect(column('Client').render(unknown.client,'display',unknown)).toContain('sans fiche contact');
  expect(column('Client').render(unknown.client,'export',unknown)).toBe('Compte #42 (sans fiche contact)');
  expect(column('Téléphone').render(known.phone,'display',known)).toContain('href="https://wa.me/212600000000"');
  expect(column('E-mail').render(known.email,'display',known)).toContain('href="mailto:s41@example.test"');
  expect(column('Voyage').render(null,'display',known)).toContain('Aucun');
  expect(column('Voyage').render(unknown.trip,'display',unknown)).toContain('data-wishlist-lead="5001"');
  expect(column('Voyage').render(unknown.trip,'export',unknown)).toBe('Voyage passé ×2');
  const ask=column('Retrait des favoris').render(null,'display',known),cancel=column('Retrait des favoris').render(unknown.request,'display',unknown);
  expect(ask).toContain('>Demander le retrait</button>');expect(ask).toContain('aria-label="Demander à Salma Idrissi 41 de retirer Test — Merzouga de ses favoris"');
  expect(cancel).toContain('Demandé le 03/12/2026 (Nora)');expect(cancel).toContain('>Annuler la demande</button>');
  expect(column('Retrait des favoris').render(null,'display',row(43,7,{request:{status:'kept',label:'Gardé par le client le 04/12/2026'},action:'reask'}))).toContain('>Redemander le retrait</button>');
  const removed=column('Retrait des favoris').render(null,'display',row(44,7,{stage:'removed',request:{status:'removed',label:'Retiré par le client le 04/12/2026'},action:''}));
  expect(removed).toContain('Retiré par le client');expect(removed).not.toContain('<button');
});

test('buttons ask or cancel through the service, announce its notice and reload the same page',async()=>{
  await page.activate();await settle();
  const reloads=dt.ajax.reload.mock.calls.length;
  document.querySelector('[data-wishlist-change="ask"]').click();
  expect(document.querySelector('[data-wishlist-change="ask"]').disabled).toBe(true);expect(page.hasPending()).toBe(true);
  await settle();
  expect(Object.fromEntries(bodyOf('ask').at(-1))).toEqual({action:'triplan_next_wishlists',nonce:'n0nce',operation:'ask',user_id:'41',destination_id:'7'});
  expect(adapter.notice).toHaveBeenCalledWith('Demande envoyée : le client la voit dans « Mes favoris ».');
  expect(dt.ajax.reload.mock.calls.length).toBe(reloads+1);expect(dt.lastReset).toBe(false);expect(page.hasPending()).toBe(false);
  answer={done:false,change:'cancel',message:'Rien n’a changé : une demande existe déjà ou la destination n’est plus en favori.'};
  document.querySelector('[data-wishlist-change="cancel"]').click();await settle();
  expect(Object.fromEntries(bodyOf('cancel').at(-1))).toMatchObject({operation:'cancel',user_id:'42',destination_id:'7'});
  expect(adapter.notice).toHaveBeenLastCalledWith(answer.message);
});

test('client and trip open their records in this page; the compact list keeps the same rows and buttons',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-wishlist-contact="941"]').click();expect(adapter.openContact).toHaveBeenCalledWith(941);
  document.querySelector('[data-wishlist-lead="5001"]').click();expect(adapter.openLead).toHaveBeenCalledWith(5001);
  config.onRowClick(listing.data[1]);expect(adapter.openContact).toHaveBeenCalledTimes(1);
  width=350;resize();
  const cards=document.querySelectorAll('.wishlist-list-row');
  expect(cards).toHaveLength(2);expect(cards[1].textContent).toContain('Voyage passé ×2');expect(cards[1].querySelector('[data-wishlist-change="cancel"]')).not.toBeNull();
  page.selected('contact:941',['contact:941']);
  expect(cards[0].classList.contains('is-selected')).toBe(true);expect(cards[1].classList.contains('is-open')).toBe(false);
  const found=await page.search('Salma');
  expect(bodyOf('list').at(-1).get('search')).toBe('Salma');expect(found).toEqual([expect.objectContaining({id:941,title:'Salma Idrissi 41',pipelineLabel:'Test — Merzouga'})]);
});

test('empty and failed lists say so instead of inventing rows',async()=>{
  listing={data:[],recordsTotal:0,recordsFiltered:0,stage:'all',stages:stages.map(item=>({...item,count:0})),destinations:[],empty:true};
  width=350;await page.activate();await settle();
  expect(document.querySelector('#wishlist-list').textContent).toContain('Aucun client n’a de destination en favori.');
  window.fetch.mockImplementation(async(_url,{body})=>{requests.push(body);return {ok:false,status:403,json:async()=>({success:false,data:{message:'Accès aux favoris clients refusé.'}})};});
  await page.reload();await settle();
  expect(document.querySelector('.wishlist-load-error').hidden).toBe(false);expect(document.querySelector('.wishlist-load-error').textContent).toContain('Accès aux favoris clients refusé.');
  expect(dt._triplanLastLoadFailed).toBe(true);
});
