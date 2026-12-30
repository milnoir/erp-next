// « Suppressions de compte » (#1751), the list: it opens on what waits for the team, the most urgent first, and follows what is
// done in a record without reading everything again. The words of a line are tested in crm-next-account-deletions.test.js.
// Synthetic people only.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const row=(id,label,view,extra={})=>({id,account:10000+id,name:'Test Client '+id,gone:false,door:'app',asked:'2026-12-20 10:00',done:'',label,view,why:'',step:'',date:'',tries:0,...extra});
let page,adapter,options,dt,width,board,transport,element;
const q=selector=>document.querySelector(selector),shown=()=>[...document.querySelectorAll('tbody tr')].map(tr=>Number(tr.dataset.id));
const caption=()=>q('[data-pipe-caption]').textContent,choose=async value=>{q('[data-pipe-value="'+value+'"]').click();await settle();};
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const start=async()=>{await page.activate();await settle();};
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="account-deletions-page"></section></section>';width=900;
  Object.defineProperty(q('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  board={rows:[row(9,'settle','todo',{why:'refund',booking:220402,count:1}),row(8,'done','done',{gone:true,name:'',done:'2026-12-01 10:00'}),row(7,'running','waiting'),row(6,'blocked','todo',{why:'work',count:1,ready:false,asked:'2026-12-22 10:00'}),row(5,'blocked','todo',{why:'work',count:1,ready:false}),
    row(4,'error','todo',{step:'history',ready:true,name:'Salma <Test>'})],stopped:false,admin:true,now:'2026-12-29 11:00'};
  transport=window.CrmNextTransport={read:jest.fn(async()=>JSON.parse(JSON.stringify(board)))};
  window.CrmNextI18n={t:value=>value,money:String};window.userPrefs={};window.applyAdminDatatableColumnWidths=jest.fn();
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;element=document.createElement('table');element.innerHTML='<thead><tr>'+value.columns.map(column=>'<th data-name="'+column.name+'"><span class="dt-column-title">'+column.title+'</span></th>').join('')+'</tr></thead><tbody></tbody>';q('#account-deletions-datatable').append(element);let onDraw=()=>{};
    const byId=id=>dt._triplanLocalSourceData.find(one=>one.id===Number(id));
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(one=>'<tr data-id="'+one.id+'">'+value.columns.map(column=>'<td>'+column.render(one[column.data],'display',one)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,_triplanColumnWidthPrefsKey:'widths',columns:{adjust:jest.fn()},column:name=>({header:()=>element.querySelector('[data-name="'+name.replace(':name','')+'"]')}),search:()=>'',on:(_event,fn)=>{onDraw=fn;},
      row:node=>({data:()=>byId(node.dataset.id)}),rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),_triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    value.afterMount(dt,element);queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const [toolbar,menu,footer]=['div','div','div'].map(name=>document.createElement(name));toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  for(const name of ['records.js','account-deletions.js','account-deletions-page.js'])window.eval(read('assets/crm-next/'+name));
  page=window.PrototypeAccountDeletionsPage;adapter={open:jest.fn(async()=>{}),notice:jest.fn(),modal:jest.fn()};page.mount(adapter);
});
afterEach(()=>page.destroy());

test('it opens on what waits for the team: errors first, then the oldest of each kind',async()=>{
  await start();
  expect(transport.read.mock.calls.map(call=>[call[0],call[1].operation])).toEqual([['triplan_next_account_deletions','board']]);
  expect(shown()).toEqual([4,5,6,9]);expect(caption()).toBe('À traiter · 4');expect(counts()).toEqual({todo:'4',waiting:'1',done:'1',all:'6'});
  expect(options.columns.map(column=>column.title)).toEqual(['Compte','Situation','À faire','Demandée le']);expect(options.columns.every(column=>column.filterable)).toBe(true);
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,columnPrefsKey:'nextAccountDeletionsCols',pageSizePrefsKey:'nextAccountDeletionsPageSize'});
  expect(q('tbody tr').textContent.replace(/\s+/g,' ')).toBe('Salma <Test>Compte n° 10 004Erreur techniqueArrêtée à l’étape « Historique »RelancerSi l’erreur revient, prévenir l’équipe technique20 décembre 2026il y a 9 jours');
  expect(q('test')).toBeNull();expect(q('.ad-list-stopped').hidden).toBe(true);
});
test('the list of deletions is never offered as a file',async()=>{
  await start();expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:false});
});
test('the other views, where the third column says what comes next; the newest first where all is mixed',async()=>{
  await start();const third=()=>q('th[data-name="next"]').textContent;expect(third()).toBe('À faire');
  await choose('waiting');expect([shown(),caption(),third(),dt.lastReset]).toEqual([[7],'En attente · 1','Suite',true]);
  await choose('done');expect([shown(),caption()]).toEqual([[8],'Terminées · 1']);await choose('all');expect(shown()).toEqual([9,8,7,6,5,4]);
  await choose('todo');expect(third()).toBe('À faire');expect(transport.read).toHaveBeenCalledTimes(1);
});
test('a filter reads plain words, and the number is found with or without its space',async()=>{
  await start();const [account,situation,next,asked]=options.columns.map(column=>column.filterValue(board.rows[3]).replace(/\u00a0/g,' '));
  expect(account).toBe('Test Client 6 Compte n° 10 006 10006');expect([situation,next,asked]).toEqual(['Bloquée','Remplacer cette personne sur 1 fiche','2026-12-22']);
  expect(options.columns[1].filterConfig.options.map(one=>one.value)).toEqual(expect.arrayContaining(['Bloquée','Erreur technique','À régler','Annulée']));
});
test('a line opens its record by its name, its row or the Enter key, and stays marked while it is open',async()=>{
  await start();q('[data-ad-record="5"]').click();options.onRowClick(board.rows[0]);
  q('tbody tr[data-id="6"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));expect(adapter.open.mock.calls).toEqual([[5],[9],[6]]);expect(q('tbody tr').tabIndex).toBe(0);
  page.selected('account-deletion:5',['account-deletion:5','account-deletion:6']);const marks=id=>[...q('tr[data-id="'+id+'"]').classList].sort();
  expect([marks(5),marks(6),marks(9)]).toEqual([['is-open','is-selected'],['is-open'],[]]);expect(q('tr[data-id="5"]').getAttribute('aria-current')).toBe('true');
  adapter.open.mockRejectedValueOnce(Error('Fiche introuvable.'));q('[data-ad-record="9"]').click();await settle();expect(adapter.notice).toHaveBeenCalledWith('Fiche introuvable.');
});
test('what is done in a record moves its line at once, without reading the list again',async()=>{
  await start();const {stopped,admin,now}=board,record={...row(4,'running','waiting',{name:'Salma <Test>'}),stopped,admin,now,progress:2,blockers:[],settle:[],keeps:[],review:[]};
  page.update(record);expect(shown()).toEqual([5,6,9]);expect(counts()).toMatchObject({todo:'3',waiting:'2'});expect(transport.read).toHaveBeenCalledTimes(1);
  page.update({...record,id:777,stopped:true});expect(counts().all).toBe('6');expect(q('.ad-list-stopped').hidden).toBe(true);
  page.update({...record,stopped:true});expect(q('.ad-list-stopped').hidden).toBe(false);
});
test('coming back reads the list quietly; nothing moves when nothing changed, or while somebody types',async()=>{
  await start();const painted=dt._triplanLocalReload.mock.calls.length;board.now='2026-12-29 11:05';
  await page.reload({quiet:true});expect(transport.read).toHaveBeenCalledTimes(2);expect(dt._triplanLocalReload.mock.calls.length).toBe(painted);expect(window.PrototypeSkeleton.show).toHaveBeenCalledTimes(1);
  board.rows.pop();await page.reload({quiet:true});expect(shown()).toEqual([5,6,9]);
  const field=document.createElement('input');q('#account-deletions-page').append(field);field.focus();expect(await page.reload({quiet:true})).toBe(false);expect(transport.read).toHaveBeenCalledTimes(3);
  field.blur();page.deactivate();expect(await page.reload()).toBe(false);expect(transport.read).toHaveBeenCalledTimes(3);
});
test('it says when it cannot be read, tries again, and says when there is nothing',async()=>{
  transport.read.mockRejectedValueOnce(Error('Accès refusé.'));await start();expect(q('.ad-load-error').hidden).toBe(false);expect(q('.ad-load-error').textContent).toBe('Suppressions indisponiblesAccès refusé.Réessayer');
  board={...board,rows:[],stopped:true};q('[data-ad-retry]').click();await settle();expect(q('.ad-load-error').hidden).toBe(true);expect(caption()).toBe('À traiter · 0');
  const none=window.PrototypeCollectionTable.scrollbar.mock.calls[0][2].empty,text=()=>{const host=document.createElement('div');host.innerHTML=none();return host.textContent;};
  expect(text()).toContain('Rien à traiter');expect(q('.ad-list-stopped').hidden).toBe(true); // Switched off and empty: nothing is stopped.
});
test('on a phone, one card per deletion with the same words',async()=>{
  width=380;await start();expect(q('#account-deletions-table-region').hidden).toBe(true);expect(q('#account-deletions-list').hidden).toBe(false);
  const cards=[...document.querySelectorAll('[data-ad-row]')];expect(cards.map(card=>Number(card.dataset.adRow))).toEqual([4,5,6,9]);
  expect(cards[0].textContent.replace(/\s+/g,' ')).toBe('Salma <Test>Compte n° 10 004Erreur techniqueArrêtée à l’étape « Historique »Relancer. Si l’erreur revient, prévenir l’équipe technique');expect(q('test')).toBeNull();
  cards[1].querySelector('button').click();expect(adapter.open).toHaveBeenCalledWith(5);
});
test('it opens with « À faire » in view, and leaves the widths somebody chose',async()=>{
  await start();expect(window.applyAdminDatatableColumnWidths).toHaveBeenCalledWith(element,'widths');expect(Object.keys(window.userPrefs.widths)).toEqual(['account','situation','next','asked']);
  const mine={account:99};window.userPrefs.widths=mine;options.afterMount(dt,element);expect(window.userPrefs.widths).toBe(mine);
});
