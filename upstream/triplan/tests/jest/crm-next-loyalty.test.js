// « Fidélité » in CRM Next (#652): the classic /CRM/loyalty register (points journal, spending entries, ranking with
// expiries) on the shared local table, over triplan_loyalty_register, and the classic cancellations with a reason over
// the unchanged tp_loyalty_manage.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const entry=(id,extra={})=>({id,contact_id:2001,contact_name:'Test Contact 01',created_at:'2026-12-07 10:30:00',type:'earned',type_label:'Gain',points:150,source:'Ajout manuel',
  reference:'Administrateur #1',reason:'',remaining:150,expiry:'2028-12-07',cancel:{event_id:'evt-1'},...extra});
const registerData=()=>({activity:[
  entry(1),
  entry(2,{created_at:'2026-11-21 08:45:00',type:'spent',type_label:'Dépense',points:-10000,source:'Échange de points',reference:'Coupon #9101',remaining:null,expiry:'',cancel:{coupon_id:9101}}),
  entry(3,{contact_id:2002,contact_name:'Test Contact 02',created_at:'',type:'spent',type_label:'Annulation',points:-75,source:'Annulation de transaction',reference:'',reason:'Test — doublon',remaining:null,expiry:'',cancel:null})],
  contacts:[{rank:1,contact_id:2001,contact_name:'Test Contact 01',balance:22400,schedule:[{date:'2027-03-02',points:18400},{date:'2028-11-20',points:9000}]},
    {rank:2,contact_id:2002,contact_name:'Test Contact 02',balance:0,schedule:[]}],can_cancel:true,nonce:'loyalty-n0nce'});
let page,adapter,mounts,dt,width,calls,register,cancelAnswer,confirmed,typed,documentSelections;
const registerCalls=()=>calls.filter(([action])=>action==='triplan_loyalty_register');
const cancelCalls=()=>calls.filter(([action])=>action==='tp_loyalty_manage');
const options=()=>mounts.at(-1);
const rowsShown=()=>[...document.querySelectorAll('#loyalty-datatable tbody tr')].map(tr=>Number(tr.dataset.id));
const caption=()=>document.querySelector('[data-pipe-field="view"] [data-pipe-caption]').textContent;
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="view"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const cells=id=>[...document.querySelector('#loyalty-datatable tbody tr[data-id="'+id+'"]').children].map(td=>td.textContent.replace(/\s+/g,' ').trim());
const choose=value=>document.querySelector('[data-pipe-field="view"] [data-pipe-value="'+value+'"]').click();
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="loyalty-page"></section></section>';width=900;mounts=[];calls=[];confirmed=true;typed='Test — erreur de saisie';documentSelections=0;
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  history.replaceState(null,'','/CRM/loyalty');register=registerData();cancelAnswer=null;
  window.TriplanNextActions={request:jest.fn(async(action,values,claims,settings)=>{calls.push([action,values,claims,settings]);
    if(action==='triplan_loyalty_register')return JSON.parse(JSON.stringify(register));if(cancelAnswer instanceof Error)throw cancelAnswer;return {contact_id:Number(values.contact_id)};})};
  // The dialog types the reason into the field the page hands it, then answers.
  window.CrmConfirm={open:jest.fn(async spec=>{const input=spec.content.querySelector('textarea');input.value=typed;return confirmed;})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{mounts.push(value);const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector(value.hostSelector).append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(row=>'<tr data-id="'+(row.id??row.contact_id)+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(read('assets/crm-next/loyalty-data.js'));window.eval(read('assets/crm-next/loyalty-page.js'));page=window.PrototypeLoyaltyPage;
  adapter={open:jest.fn(),changed:jest.fn(),modal:jest.fn(),notice:jest.fn()};
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>{page.destroy();delete window.TriplanNextLoyalty;});

test('the register loads once on a local table: the classic journal columns, the actions pinned right, the views counted',async()=>{
  page.mount(adapter);await page.activate();await settle();
  expect(registerCalls()).toEqual([['triplan_loyalty_register',{},undefined,{signal:expect.anything()}]]);
  expect(options()).toMatchObject({mode:'local',selectable:false,pageLength:20,key:'crm-next-loyalty-journal',columnPrefsKey:'nextLoyaltyJournalCols',localDatatableOverrides:{language:{emptyTable:'Aucun résultat de fidélité.'}}});
  expect(options().columns.map(column=>column.title)).toEqual(['Date','Contact','Mouvement','Points','Origine','Détails / expiration','Actions']);
  expect(options().columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['date','date-range'],['contact_name','text-multi'],['type_label','multi-select'],['points','number'],['source','text-multi'],['details','text-multi']]);
  expect(options().columns.at(-1)).toMatchObject({name:'actions',fixedRight:true,toggleable:false,orderable:false});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(rowsShown()).toEqual([1,2,3]);expect(caption()).toBe('Journal des points');expect(counts()).toEqual({activity:'3',spendings:'2',contacts:'2'});
  expect(cells(1).slice(0,6)).toEqual(['07/12/2026 10:30','Test Contact 01','Gain','+150','Ajout manuel','Administrateur #1 · 150 pts disponibles · Échéance : 07/12/2028']);
  expect(cells(2)[3]).toBe('−10 000');expect(cells(3)[0]).toBe('Date inconnue');expect(cells(3)[5]).toBe('Test — doublon');
  // Only the entries the server lets this user cancel carry the action, named for screen readers.
  expect([...document.querySelectorAll('[data-loyalty-cancel]')].map(node=>Number(node.dataset.loyaltyCancel))).toEqual([1,2]);
  expect(document.querySelector('[data-loyalty-cancel="2"]').getAttribute('aria-label')).toBe('Annuler le déblocage du coupon : Test Contact 01, −10 000 pts');
  // The plain values keep the column filters working; the date filters on the ISO date.
  const row=dt._triplanLocalSourceData.find(item=>item.id===1);
  expect([options().columns[0].render(row.date,'filter',row),options().columns[3].render(row.points,'filter',row)]).toEqual(['2026-12-07T10:30:00',150]);
});

test('« Dépenses de points » filters locally; « Classement » has its own table with the expiry schedule; the view stays in the address',async()=>{
  page.mount(adapter);await page.activate();await settle();
  choose('spendings');await settle();
  expect(rowsShown()).toEqual([2,3]);expect(caption()).toBe('Dépenses de points');expect(dt.lastReset).toBe(true);
  expect(new URL(location.href).searchParams.get('tab')).toBe('spendings');expect(mounts).toHaveLength(1);
  choose('contacts');await settle();
  expect(mounts).toHaveLength(2);expect(options()).toMatchObject({key:'crm-next-loyalty-ranking',columnPrefsKey:'nextLoyaltyRankingCols'});
  expect(options().columns.map(column=>column.title)).toEqual(['Rang','Contact','Points disponibles','Expiration']);
  expect(cells(2001)).toEqual(['1','Test Contact 01','22 400','02/03/2027 : 18 400 pts · 20/11/2028 : 9 000 pts']);
  expect(cells(2002)).toEqual(['2','Test Contact 02','0','—']);
  // Each expiry stays on one line; the list of them wraps between items.
  expect(document.querySelectorAll('tr[data-id="2001"] .loyalty-due')).toHaveLength(2);
  expect(new URL(location.href).searchParams.get('tab')).toBe('contacts');expect(page.view()).toBe('contacts');
  choose('activity');await settle();expect(mounts).toHaveLength(3);expect(rowsShown()).toEqual([1,2,3]);
  // One read serves every view, and the Leads workspace never hears this page's choice.
  expect(registerCalls()).toHaveLength(1);expect(documentSelections).toBe(0);
});

test('the opening view comes from the address; an unknown one falls back to the journal without rewriting it',async()=>{
  page.mount({...adapter,view:'contacts'});await page.activate();await settle();
  expect(caption()).toBe('Classement');expect(options().key).toBe('crm-next-loyalty-ranking');expect(location.search).toBe('');
  page.destroy();document.body.innerHTML='<section class="list-pane"><section id="loyalty-page"></section></section>';
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  window.eval(read('assets/crm-next/loyalty-page.js'));page=window.PrototypeLoyaltyPage;
  page.mount({...adapter,view:'unknown'});await page.activate();await settle();expect(page.view()).toBe('activity');expect(caption()).toBe('Journal des points');
});

test('a contact or a row opens the contact record; open contacts are marked',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('tr[data-id="3"] [data-loyalty-contact]').click();expect(adapter.open).toHaveBeenCalledWith(2002);
  options().onRowClick({contact_id:2001});expect(adapter.open).toHaveBeenLastCalledWith(2001);
  page.selected('contact:2001',['contact:2001']);
  const link=document.querySelector('tr[data-id="1"] [data-loyalty-contact]');expect(link.classList.contains('is-open')).toBe(true);expect(link.getAttribute('aria-current')).toBe('true');
  expect(link.closest('tr').classList.contains('is-selected')).toBe(true);expect(document.querySelector('tr[data-id="3"]').classList.contains('is-open')).toBe(false);
  adapter.open.mockRejectedValueOnce(Error('Contact introuvable.'));document.querySelector('tr[data-id="3"] [data-loyalty-contact]').click();await settle();
  expect(adapter.notice).toHaveBeenCalledWith('Contact introuvable.');
});

test('a coupon unlock is cancelled with a reason through tp_loyalty_manage, then the register is read again',async()=>{
  page.mount(adapter);await page.activate();await settle();
  confirmed=false;document.querySelector('[data-loyalty-cancel="2"]').click();await settle();
  const spec=window.CrmConfirm.open.mock.calls[0][0];
  expect(spec).toMatchObject({title:'Annuler le déblocage du coupon',message:'Le coupon sera désactivé et les points restitués selon leur validité d’origine.',confirmLabel:'Confirmer l’annulation',danger:true,
    details:[{label:'Contact',value:'Test Contact 01'},{label:'Transaction',value:'Échange de points · −10 000 pts · 21/11/2026 08:45'}]});
  // The reason is required and kept to the classic 300 characters.
  const input=spec.content.querySelector('textarea');expect(input.maxLength).toBe(300);input.value='  ';expect(spec.canConfirm()).toBe(false);input.value='Motif';expect(spec.canConfirm()).toBe(true);
  expect(cancelCalls()).toHaveLength(0);expect(registerCalls()).toHaveLength(1);
  confirmed=true;register.activity[1].cancel=null;
  document.querySelector('[data-loyalty-cancel="2"]').click();await settle();
  expect(cancelCalls()).toEqual([['tp_loyalty_manage',{operation:'cancel_unlock',contact_id:'2001',view:'data',reason:'Test — erreur de saisie',coupon_id:'9101'},undefined,{nonce:'loyalty-n0nce'}]]);
  expect(adapter.notice).toHaveBeenCalledWith('Déblocage annulé. Les points sont restitués.');expect(adapter.changed).toHaveBeenCalledWith(2001);
  expect(registerCalls()).toHaveLength(2);expect(document.querySelector('[data-loyalty-cancel="2"]')).toBeNull();expect(page.hasPending()).toBe(false);
});

test('a points entry is cancelled by its event; a refused cancellation shows the server message and rereads the register',async()=>{
  page.mount(adapter);await page.activate();await settle();
  document.querySelector('[data-loyalty-cancel="1"]').click();await settle();
  expect(window.CrmConfirm.open.mock.calls[0][0]).toMatchObject({title:'Annuler la transaction de points',message:'Une annulation sera ajoutée au journal. La transaction originale reste traçable.'});
  expect(cancelCalls()[0][1]).toEqual({operation:'cancel_points',contact_id:'2001',view:'data',reason:'Test — erreur de saisie',event_id:'evt-1'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Transaction annulée.');
  cancelAnswer=Error('Cette transaction a déjà été annulée.');adapter.changed.mockClear();
  document.querySelector('[data-loyalty-cancel="1"]').click();await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Cette transaction a déjà été annulée.');expect(adapter.changed).not.toHaveBeenCalled();
  expect(registerCalls()).toHaveLength(3);expect(document.querySelector('[data-loyalty-cancel="1"]').disabled).toBe(false);
});

test('without the cancel right there is no actions column; the table is rebuilt when the right changes',async()=>{
  register.can_cancel=false;register.nonce='';page.mount(adapter);await page.activate();await settle();
  expect(options().columns.map(column=>column.title)).not.toContain('Actions');expect(document.querySelectorAll('[data-loyalty-cancel]')).toHaveLength(0);
  register=registerData();await page.reload({quiet:true});await settle();
  expect(mounts).toHaveLength(2);expect(options().columns.at(-1).name).toBe('actions');expect(document.querySelectorAll('[data-loyalty-cancel]')).toHaveLength(2);
});

test('narrow panes show one card per entry or contact; a failed read offers a retry',async()=>{
  width=500;page.mount(adapter);await page.activate();await settle();
  const list=document.querySelector('#loyalty-list');expect(list.hidden).toBe(false);expect(document.querySelector('#loyalty-table-region').hidden).toBe(true);
  const card=list.querySelector('[data-entry="2"]');
  expect(card.querySelector('.loyalty-list-meta').textContent).toBe('21/11/2026 08:45 · Dépense · Échange de points');expect(card.querySelector('[data-loyalty-cancel="2"]')).not.toBeNull();
  choose('contacts');await settle();
  expect(list.querySelector('[data-contact="2001"]').textContent.replace(/\s+/g,' ').trim()).toBe('1Test Contact 0102/03/2027 : 18 400 pts · 20/11/2028 : 9 000 pts22 400pts');
  window.TriplanNextActions.request.mockRejectedValueOnce(Error('Erreur serveur.'));
  await page.reload();await settle();
  expect(document.querySelector('.loyalty-load-error').hidden).toBe(false);expect(document.querySelector('.loyalty-load-error').textContent).toContain('Erreur serveur.');
  document.querySelector('[data-loyalty-retry]').click();await settle();
  expect(registerCalls()).toHaveLength(2);expect(document.querySelector('.loyalty-load-error').hidden).toBe(true);
});
