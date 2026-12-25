// « WhatsApp » in CRM Next (#658): part 1, « Journal », the classic message log on the shared server table with the
// classic column filters, sort, Excel filter and message diagnostic; part 2, the resend of selected messages with its
// preview, its retry-safe confirmation and « Mes relances »; part 3, « Modèles », the CRM template library and the
// templates of the driver sharing, the phone verification and the edition groups; part 4, « Test d’envoi », the
// classic test card (hello_world or a library template with test values).
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/whatsapp-page.js'),'utf8');
const dropdown=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/pipeline-dropdown.js'),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const TOKEN='3aa5e13f-f8f9-4f5d-8532-89c94f64a5b3';
const row=(id,extra={})=>({id:String(id),created_at:'2026-12-10 09:30:00',lead_id:String(5000+id),lead_label:'Salma Test',lead_url:'/CRM/leads?lead_id='+(5000+id)+'&tab=groupTrip',contact_phone:'+212 6 00 0000',
  status:'delivered',evaluation:'pending',destination_id:'7101',destination_label:'Désert de Merzouga',edition_id:'8101',edition_label:'Merzouga · 5 déc.',departure_date:'2026-12-05',message_type:'evaluation',
  attempt:'1',trigger_source:'scheduled_action',error_message:'',site_host:'staging.triplan.ma',recipient_phone:'*******0000',template_name:'evaluation_request_fr',scheduled_at:'2026-12-10 10:00:00',
  provider_message_id:'wamid.1',response_json:'{"messages":[]}',action_id:'4401',correlation_key:'evaluation:5001:1',...extra});
let page,adapter,dt,config,width,requests,listing,answers,dialogs,recovery;
const bodyOf=action=>requests.filter(body=>body.get('action')===action),ops=op=>bodyOf('whatsapp_log_recovery').filter(body=>body.get('op')===op);
const cells=()=>[...document.querySelectorAll('tbody tr')].map(tr=>[...tr.cells].map(cell=>cell.textContent));
const pick=file=>{const input=document.querySelector('[data-whatsapp-excel-input]');Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new Event('change',{bubbles:true}));};
function setup({url='/CRM/whatsapp',view,whatsapp}={}){
  history.replaceState(null,'',url);
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce',whatsapp:whatsapp||{facets:{statuses:{delivered:'delivered',failed:'failed'},destinations:{7101:'Désert de Merzouga'},types:{evaluation:'evaluation'},sources:{crm_test:'crm_test'},sites:{'staging.triplan.ma':'staging.triplan.ma'}},departureDates:{8101:'2026-12-05'},excel:null}};
  window.eval(source);page=window.PrototypeWhatsAppPage;
  adapter={view,notice:jest.fn(),viewChanged:jest.fn(),modal:jest.fn((title,content)=>{const dialog=document.createElement('dialog');dialog.close=jest.fn(()=>dialog.remove());dialog.dataset.title=title;dialog.append(content);document.body.append(dialog);dialogs.push(dialog);})};
  page.mount(adapter);
}
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(dropdown);});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="whatsapp-page"></section></section>';width=900;requests=[];dialogs=[];sessionStorage.clear();
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={draw:1,recordsTotal:3,recordsFiltered:3,data:[row(1),row(2,{status:'failed',error_message:'(#131026) Message undeliverable',evaluation:'done',lead_url:'https://evil.example/x'}),row(3,{lead_id:'0',destination_id:'0',departure_date:'',site_host:'www.triplan.ma',contact_phone:''})]};
  // The classic recovery operations, answered by op; « jobs » loads with the journal.
  recovery={import:{success:true,data:{token:TOKEN,count:3,duplicates:1,ignored:2}},jobs:{success:true,data:{jobs:[]}}};
  answers={whatsapp_logs_datatable:()=>({success:true,data:JSON.parse(JSON.stringify(listing))}),whatsapp_log_recovery:body=>{const answer=recovery[body.get('op')];return typeof answer==='function'?answer(body):answer||{success:false,data:{message:'Action inconnue.'}};}};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const answer=answers[body.get('action')];const result=typeof answer==='function'?answer(body):answer;return {ok:result.success,status:result.status||(result.success?200:400),json:async()=>result};});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;}};
  // The shared bulk selection: its IDs, and the count it writes on the page for the selection bar.
  window.setAdminDatatableBulkSelection=(table,ids)=>{table._triplanSelectedIds=new Set(ids.map(String));document.querySelector('#whatsapp-page').dataset.selectedCount=String(ids.length);};
  window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{config=options;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#whatsapp-datatable').append(element);let onDraw=()=>{};let search='';
    dt={data:[],_triplanColFilters:{},_triplanSortState:{col:'',dir:'none'},_triplanTableElement:element,_triplanSelectedIds:new Set(),columns:{adjust:jest.fn()},page:{info:()=>({recordsDisplay:dt.response?.recordsFiltered||0})},search:value=>{if(value===undefined)return search;search=value;return dt;},on:(_event,fn)=>{onDraw=fn;},
      row:node=>({data:()=>dt.data.find(item=>String(item.id)===node.dataset.id)}),
      ajax:{reload:jest.fn((callback,reset)=>{dt.lastReset=reset;return options.serverDatatableOverrides.ajax({draw:1,start:0,length:20,search:{value:search}},response=>{dt.response=response;dt.data=response.data;element.querySelector('tbody').innerHTML=dt.data.map(item=>'<tr data-id="'+item.id+'">'+options.columns.map(column=>'<td>'+column.render(item[column.data],'display',item)+'</td>').join('')+'</tr>').join('');onDraw();});})}};
    dt.ajax.reload();return {getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.CrmNextI18n={t:text=>text};
});
afterEach(()=>page?.destroy());

test('« Journal » opens by default and asks the classic endpoint for one page with the classic columns',async()=>{
  setup();await page.activate();await settle();
  expect(page.view()).toBe('logs');expect(config.mode).toBe('server');expect(config.serverSort).toBe(true);expect(config.pageLength).toBe(20);
  expect(config.columns.map(column=>column.title)).toEqual(['Date du message','Lead','Téléphone du contact','Statut du message','Évaluation du lead','Voyage','Date de départ','Message','Tentative','Origine','Diagnostic','Site','ID du message','Actions']);
  expect(config.hiddenColumns).toEqual(['trigger_source','site_host','id','error_message']);
  expect(config.columns.filter(column=>column.orderable).map(column=>column.name)).toEqual(['created_at','status','message_type','attempt','trigger_source','error_message','site_host','id']);
  const status=config.columns.find(column=>column.name==='status').filterConfig;
  expect(status).toEqual({type:'multi-select',options:[{value:'delivered',label:'Livré'},{value:'failed',label:'Échec'}]});
  const departure=config.columns.find(column=>column.name==='departure_date').filterConfig;
  expect([departure.type,departure.highlightLeads,departure.calendarAction,departure.table]).toEqual(['date-range',true,'whatsapp_departure_calendar',dt]);
  expect(Object.fromEntries(bodyOf('whatsapp_logs_datatable').at(-1))).toEqual({action:'whatsapp_logs_datatable',nonce:'n0nce',draw:'1',start:'0',length:'20'});
  expect(cells()[0].slice(0,9)).toEqual(['10/12/2026 09:30','#5001Salma Test','+212 6 00 0000','Livré','Non évalué','Désert de Merzouga','5 déc. 2026','Évaluation · premier message','1']);
  expect(cells()[2].slice(1,3)).toEqual(['—','—']);
  // A lead link leaves the page only for this site.
  expect(document.querySelector('tbody tr[data-id="1"] a.whatsapp-lead').getAttribute('href')).toBe('http://localhost/CRM/leads?lead_id=5001&tab=groupTrip');
  expect(document.querySelector('tbody tr[data-id="2"] a.whatsapp-lead')).toBeNull();
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:false});
  // The departure calendar reads the journal's filters from the last request.
  expect(new URLSearchParams(dt._triplanFilterPayload).get('action')).toBe('whatsapp_logs_datatable');
});

test('Column filters go as the classic JSON values, and only the classic sortable columns sort',async()=>{
  setup();await page.activate();await settle();
  dt._triplanColFilters={status:{type:'multi-select',values:['failed']},created_at:{type:'date-range',start:'2026-12-01',end:'2026-12-10'}};dt._triplanSortState={col:'status',dir:'asc'};dt.search('Salma');
  dt.ajax.reload(null,true);await settle();
  let body=bodyOf('whatsapp_logs_datatable').at(-1);
  expect(JSON.parse(body.get('col_filter_status'))).toEqual({type:'multi-select',values:['failed']});
  expect(JSON.parse(body.get('col_filter_created_at'))).toMatchObject({start:'2026-12-01',end:'2026-12-10'});
  expect([body.get('order_col'),body.get('order_dir'),body.get('search')]).toEqual(['status','ASC','Salma']);
  dt._triplanSortState={col:'lead',dir:'desc'};dt.ajax.reload(null,false);await settle();
  body=bodyOf('whatsapp_logs_datatable').at(-1);expect([body.has('order_col'),body.has('order_dir')]).toEqual([false,false]);
  answers.whatsapp_logs_datatable={success:false,status:400,data:{message:'Période invalide.'}};dt.ajax.reload(null,false);await settle();
  expect(document.querySelector('.whatsapp-load-error').hidden).toBe(false);expect(document.querySelector('.whatsapp-load-error').textContent).toContain('Période invalide.');
});

test('A row opens its diagnostic as the classic « Détail »',async()=>{
  setup();await page.activate();await settle();
  document.querySelector('tbody tr[data-id="2"] [data-whatsapp-open]').click();
  const dialog=dialogs.at(-1);expect(dialog.dataset.title).toBe('Message #2');
  expect(dialog.querySelector('.whatsapp-detail-error').textContent).toBe('(#131026) Message undeliverable');
  const facts=Object.fromEntries([...dialog.querySelectorAll('.whatsapp-detail-facts div')].map(node=>[node.querySelector('dt').textContent,node.querySelector('dd').textContent]));
  expect(facts).toMatchObject({Journal:'#2','Statut du message':'Échec','Évaluation du lead':'Évalué',Lead:'#5002 · Salma Test','Destinataire utilisé':'*******0000',Modèle:'evaluation_request_fr','Envoi prévu':'10/12/2026 10:00','ID Meta':'wamid.1'});
  expect(dialog.querySelector('.whatsapp-detail-response pre').textContent).toBe('{"messages":[]}');
  // Another site's lead link is not offered.
  expect(dialog.querySelector('a.button')).toBeNull();
  dialog.querySelector('[data-whatsapp-detail-close]').click();expect(dialog.close).toHaveBeenCalled();
  config.onRowClick({id:1});expect(dialogs.at(-1).querySelector('a.button').getAttribute('href')).toBe('http://localhost/CRM/leads?lead_id=5001&tab=groupTrip');
});

test('« Filtre Excel » imports the file as the classic one, keeps it in the address and removes it',async()=>{
  setup();await page.activate();await settle();
  pick(new File(['x'],'notes.csv'));await settle();
  expect(ops('import')).toHaveLength(0);expect(adapter.notice).toHaveBeenLastCalledWith('Choisissez un fichier .xlsx de 5 Mo maximum.');
  pick(new File(['PK'],'rapport-dry.xlsx'));await settle();
  const upload=ops('import').at(-1);
  expect(upload).toBeInstanceOf(FormData);expect([upload.get('op'),upload.get('nonce'),upload.get('workbook').name]).toEqual(['import','n0nce','rapport-dry.xlsx']);
  expect(new URL(location.href).searchParams.get('wa_excel')).toBe(TOKEN);
  expect(document.querySelector('[data-whatsapp-excel-row]').hidden).toBe(false);
  expect(document.querySelector('[data-whatsapp-excel-label]').textContent).toBe('rapport-dry.xlsx · 3 IDs uniques');
  expect(adapter.notice).toHaveBeenLastCalledWith('Filtre Excel chargé : 3 IDs uniques, 1 doublons, 2 valeurs ignorées.');
  expect(dt.lastReset).toBe(true);expect(bodyOf('whatsapp_logs_datatable').at(-1).get('wa_excel')).toBe(TOKEN);
  document.querySelector('[data-whatsapp-excel-remove]').click();await settle();
  expect(new URL(location.href).searchParams.has('wa_excel')).toBe(false);expect(document.querySelector('[data-whatsapp-excel-row]').hidden).toBe(true);
  expect(bodyOf('whatsapp_logs_datatable').at(-1).has('wa_excel')).toBe(false);
  expect(document.activeElement).toBe(document.querySelector('[data-whatsapp-excel-input]'));
  recovery.import={success:false,status:400,data:{message:'Choisissez un fichier Excel .xlsx de 5 Mo maximum.'}};
  pick(new File(['PK'],'autre.xlsx'));await settle();
  expect(adapter.notice).toHaveBeenLastCalledWith('Choisissez un fichier Excel .xlsx de 5 Mo maximum.');expect(new URL(location.href).searchParams.has('wa_excel')).toBe(false);
  expect(page.hasPending()).toBe(false);
});

test('An Excel filter of the address keeps its label, and one the server refused never widens the journal',async()=>{
  setup({url:'/CRM/whatsapp?wa_excel='+TOKEN,whatsapp:{facets:{},departureDates:{},excel:{token:TOKEN,label:'rapport.xlsx · 12 IDs uniques'}}});await page.activate();await settle();
  expect(document.querySelector('[data-whatsapp-excel-label]').textContent).toBe('rapport.xlsx · 12 IDs uniques');
  expect(bodyOf('whatsapp_logs_datatable').at(-1).get('wa_excel')).toBe(TOKEN);
  page.destroy();document.body.innerHTML='<section class="list-pane"><section id="whatsapp-page"></section></section>';
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});requests=[];
  answers.whatsapp_logs_datatable={success:false,status:400,data:{message:'Filtre Excel expiré ou indisponible pour ce compte. Importez le fichier à nouveau.'}};
  setup({url:'/CRM/whatsapp?wa_excel='+TOKEN,whatsapp:{facets:{},departureDates:{},excel:null}});await page.activate();await settle();
  expect(document.querySelector('[data-whatsapp-excel-label]').textContent).toBe('Filtre Excel indisponible');
  expect(bodyOf('whatsapp_logs_datatable').at(-1).get('wa_excel')).toBe(TOKEN);
  expect(document.querySelector('.whatsapp-load-error').textContent).toContain('Filtre Excel expiré');expect(document.querySelectorAll('tbody tr')).toHaveLength(0);
});

test('« Vue » keeps the open view in the address; the classic anchors open theirs; narrow panes list cards',async()=>{
  setup({url:'/CRM/whatsapp#whatsapp-templates'});await page.activate();await settle();
  expect(page.view()).toBe('templates');expect(window.TriplanAdminDatatableFramework.mount).not.toHaveBeenCalled();
  expect(document.querySelector('[data-whatsapp-view="templates"]').hidden).toBe(false);expect(document.querySelector('[data-whatsapp-view="templates"]').textContent).toContain('Bibliothèque');
  expect(document.querySelector('[data-whatsapp-view="test"]').hidden).toBe(true);
  expect(document.querySelector('[data-whatsapp-excel]').hidden).toBe(true);expect(document.querySelector('#whatsapp-table-pagination').hidden).toBe(true);
  page.select('test');expect(new URL(location.href).searchParams.get('view')).toBe('test');expect(location.hash).toBe('');expect(adapter.viewChanged).toHaveBeenLastCalledWith('test');
  expect(document.querySelector('[data-whatsapp-view="test"]').hidden).toBe(false);expect(document.querySelector('[data-whatsapp-view="test"]').textContent).toContain('Envoyer un message de test');
  width=500;page.select('logs');await settle();
  expect(document.querySelector('#whatsapp-list').hidden).toBe(false);expect(document.querySelector('#whatsapp-table-tools').hidden).toBe(false);
  const cards=[...document.querySelectorAll('.whatsapp-list-row')];expect(cards).toHaveLength(3);
  expect(cards[0].textContent).toContain('Désert de Merzouga, départ le 5 déc. 2026');expect(cards[1].querySelector('.whatsapp-error').textContent).toBe('(#131026) Message undeliverable');
  cards[1].click();expect(dialogs.at(-1).dataset.title).toBe('Message #2');
});

/* ---------- Part 2: resends of selected messages ---------- */
const PREVIEW={items:[{lead_id:5002,name:'Salma Test',recipient:'212600000002',edition_id:8101,ended_at:0,source_log_id:2,previous_status:'failed'}],
  excluded:[{log_id:1,lead_id:5002,reason:'Ce lead est déjà inclus : un seul message sera renvoyé'}],payload:'{"run_id":"r1","items":[]}',signature:'sig'};
const JOB=(state,finished)=>({id:'1-job',total:1,pending:finished?0:1,finished,items:[{lead_id:5002,state,detail:finished?'Message accepté par Meta':'En attente',log_id:0}]});
const bar=()=>document.querySelector('.whatsapp-selection');
const choose=async ids=>{window.setAdminDatatableBulkSelection(dt,ids);await settle();};

test('« Tout sélectionner » takes every page of the current filters; « Renvoyer » previews, and a failed confirmation retries with its request ID',async()=>{
  setup();await page.activate();await settle();
  expect(ops('jobs')).toHaveLength(1);expect(bar().hidden).toBe(true);
  await choose(['1']);
  expect([bar().hidden,bar().querySelector('[role="status"]').textContent,bar().querySelector('[data-whatsapp-resend]').textContent]).toEqual([false,'1 message sélectionné','Renvoyer (1)']);
  expect(bar().querySelector('[data-whatsapp-select-all]').textContent).toBe('Sélectionner les 3 messages');
  expect(JSON.parse(sessionStorage.getItem('crm-next-wa-selection:n0nce'))).toEqual(['1']);
  // The classic select reads the journal's own filters; one changed meanwhile is refused.
  dt._triplanColFilters={status:{type:'multi-select',values:['failed']}};dt.search('Salma');
  recovery.select=()=>{dt._triplanColFilters={};return {success:true,data:{ids:[9],total:1}};};
  bar().querySelector('[data-whatsapp-select-all]').click();await settle();
  expect(JSON.parse(ops('select').at(-1).get('filters'))).toEqual({search:'Salma',wa_excel:'',col_filter_status:'{"type":"multi-select","values":["failed"]}'});
  expect(adapter.notice).toHaveBeenLastCalledWith('Les filtres ont changé. Sélectionnez à nouveau les résultats.');expect([...dt._triplanSelectedIds]).toEqual(['1']);
  recovery.select={success:true,data:{ids:[1,2,3],total:3}};
  bar().querySelector('[data-whatsapp-select-all]').click();await settle();
  expect([...dt._triplanSelectedIds]).toEqual(['1','2','3']);expect(adapter.notice).toHaveBeenLastCalledWith('3 messages sélectionnés, toutes pages comprises.');
  expect(bar().querySelector('[data-whatsapp-select-all]').hidden).toBe(true);
  // Nothing leaves before the confirmation: the preview lists who receives the message and why the others do not.
  recovery.preview={success:true,data:PREVIEW};bar().querySelector('[data-whatsapp-resend]').click();await settle();
  expect(ops('preview').at(-1).get('ids')).toBe('["1","2","3"]');expect(ops('start')).toHaveLength(0);
  const confirm=dialogs.at(-1);expect(confirm.dataset.title).toBe('Confirmer le renvoi WhatsApp');
  expect(confirm.querySelector('.whatsapp-resend-summary').textContent).toBe('1 destinataire · 1 message exclu');
  expect(confirm.querySelector('.whatsapp-resend-list li').textContent).toBe('#5002 · Salma Test+212600000002Message sélectionné : Échec');
  expect(confirm.querySelector('.whatsapp-resend-excluded li').textContent).toBe('Message #1 · lead #5002 : Ce lead est déjà inclus : un seul message sera renvoyé');
  recovery.start={success:false,status:400,data:{message:'Une fiche ou son historique a changé.'}};
  confirm.querySelector('[data-whatsapp-resend-confirm]').click();await settle();
  expect(confirm.querySelector('[data-whatsapp-resend-error]').textContent).toBe('Une fiche ou son historique a changé. Vous pouvez réessayer cette confirmation : la même sélection ne sera pas envoyée deux fois.');
  expect(confirm.querySelector('[data-whatsapp-resend-confirm]').textContent).toBe('Réessayer la confirmation');expect(page.hasPending()).toBe(false);
  const first=ops('start').at(-1);expect([first.get('payload'),first.get('signature')]).toEqual([PREVIEW.payload,'sig']);expect(first.get('request_id')).toMatch(/^[a-zA-Z0-9-]{16,64}$/);
  expect(JSON.parse(sessionStorage.getItem('wa-log-confirmation:n0nce')).requestId).toBe(first.get('request_id'));
  // The retry sends the same request ID, then the follow-up opens and refreshes while the resend runs.
  jest.useFakeTimers({doNotFake:['queueMicrotask','nextTick']});
  try{
    recovery.start={success:true,data:JOB('queued',false)};recovery.jobs={success:true,data:{jobs:[JOB('queued',false)]}};
    confirm.querySelector('[data-whatsapp-resend-confirm]').click();await settle();
    expect(ops('start').map(body=>body.get('request_id'))).toEqual([first.get('request_id'),first.get('request_id')]);
    expect(sessionStorage.getItem('wa-log-confirmation:n0nce')).toBeNull();expect(dt._triplanSelectedIds.size).toBe(0);expect(bar().hidden).toBe(true);
    expect(adapter.notice).toHaveBeenLastCalledWith('Renvois mis en file. Le suivi affiche leur résultat.');
    const follow=dialogs.at(-1);expect(follow.dataset.title).toBe('Suivi de mes relances');
    expect(follow.querySelector('.whatsapp-job').open).toBe(true);expect(follow.querySelector('.whatsapp-job summary').textContent).toBe('Relance · 1 lead1 En attente');
    expect(follow.querySelector('.whatsapp-job li a').getAttribute('href')).toBe('/CRM/leads?lead_id=5002');
    expect(document.querySelector('[data-whatsapp-jobs-count]').textContent).toBe('1');expect(document.querySelector('[data-whatsapp-jobs-count]').hidden).toBe(false);
    recovery.jobs={success:true,data:{jobs:[JOB('sent',true)]}};const reads=ops('jobs').length;
    jest.advanceTimersByTime(15000);await settle();
    expect(ops('jobs')).toHaveLength(reads+1);expect(follow.querySelector('.whatsapp-job summary').textContent).toBe('Relance · 1 lead1 Envoyé');
    expect(document.querySelector('[data-whatsapp-jobs-count]').hidden).toBe(true);
    jest.advanceTimersByTime(30000);await settle();expect(ops('jobs')).toHaveLength(reads+1);
  }finally{jest.useRealTimers();}
});

test('An unanswered confirmation is offered again with its request ID, and the dialog stays open while it starts',async()=>{
  sessionStorage.setItem('wa-log-confirmation:n0nce',JSON.stringify({preview:PREVIEW,requestId:'abcdef0123456789abcd'}));
  setup();await page.activate();await settle();
  const confirm=dialogs.at(-1);expect(confirm.dataset.title).toBe('Confirmer le renvoi WhatsApp');
  expect(confirm.querySelector('[data-whatsapp-resend-error]').textContent).toBe('Une confirmation précédente n’a pas reçu de réponse. Réessayez cette même confirmation pour retrouver son suivi.');
  let release;const answer=window.fetch;
  window.fetch=jest.fn((url,init)=>init.body.get('op')==='start'?new Promise(resolve=>{release=()=>resolve(answer(url,init));}):answer(url,init));
  recovery.start={success:true,data:JOB('queued',false)};
  confirm.querySelector('[data-whatsapp-resend-confirm]').click();await settle();
  expect(confirm.querySelector('[data-whatsapp-resend-confirm]').textContent).toBe('Mise en file…');expect(page.hasPending()).toBe(true);
  const escape=new Event('cancel',{cancelable:true});confirm.dispatchEvent(escape);expect(escape.defaultPrevented).toBe(true);
  confirm.querySelector('[data-whatsapp-resend-cancel]').click();expect(confirm.close).not.toHaveBeenCalled();
  release();await settle();
  expect(ops('start').at(-1).get('request_id')).toBe('abcdef0123456789abcd');expect(sessionStorage.getItem('wa-log-confirmation:n0nce')).toBeNull();
  expect(dialogs.at(-1).dataset.title).toBe('Suivi de mes relances');expect(page.hasPending()).toBe(false);
  // A stored confirmation that is not one (no request ID) opens nothing.
  page.destroy();document.body.innerHTML='<section class="list-pane"><section id="whatsapp-page"></section></section>';dialogs=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  sessionStorage.setItem('wa-log-confirmation:n0nce',JSON.stringify({preview:PREVIEW,requestId:''}));
  setup();await page.activate();await settle();expect(dialogs).toHaveLength(0);
});

test('Narrow panes select from the cards; the selection survives a reload of the tab and clears from the bar',async()=>{
  sessionStorage.setItem('crm-next-wa-selection:n0nce',JSON.stringify(['2','x']));width=500;
  setup();await page.activate();await settle();
  expect([...dt._triplanSelectedIds]).toEqual(['2']);
  const boxes=()=>[...document.querySelectorAll('[data-whatsapp-select]')];
  expect(boxes().map(box=>box.checked)).toEqual([false,true,false]);expect(bar().querySelector('[role="status"]').textContent).toBe('1 message sélectionné');
  boxes()[0].click();await settle();
  expect([...dt._triplanSelectedIds].sort()).toEqual(['1','2']);expect(dialogs).toHaveLength(0);
  expect(JSON.parse(sessionStorage.getItem('crm-next-wa-selection:n0nce')).sort()).toEqual(['1','2']);
  // A preview where nobody can receive the message says why and cannot be confirmed.
  recovery.preview={success:true,data:{...PREVIEW,items:[]}};bar().querySelector('[data-whatsapp-resend]').click();await settle();
  const confirm=dialogs.at(-1);expect(confirm.querySelector('.whatsapp-resend-excluded').open).toBe(true);expect(confirm.querySelector('[data-whatsapp-resend-confirm]').disabled).toBe(true);
  bar().querySelector('[data-whatsapp-clear]').click();await settle();
  expect(dt._triplanSelectedIds.size).toBe(0);expect(bar().hidden).toBe(true);expect(sessionStorage.getItem('crm-next-wa-selection:n0nce')).toBeNull();
  // Another view hides the selection and « Mes relances ».
  await choose(['3']);page.select('templates');await settle();
  expect(bar().hidden).toBe(true);expect(document.querySelector('[data-whatsapp-jobs]').hidden).toBe(true);
});


/* ---------- « Modèles » ---------- */
const body=(variable,source,extra={})=>({component:'body',variable,source,...extra});
const LIBRARY=()=>({first:'evaluation_request|fr',reminder:'evaluation_request|fr',workflows:{youvip:{first:'evaluation_request|fr',reminder:''}},revision:'rev-1',profile_phone:'phone_otp|fr',driver_sharing:'driver_contact|fr',edition_groups:'group_invite|fr',
  templates:{'evaluation_request|fr':{name:'evaluation_request',language:'fr',label:'Demande d’évaluation',body_format:'points',parameter_format:'named',mapping:[body('first_name','first_name'),body('points','points')]},
    'phone_otp|fr':{name:'phone_otp',language:'fr',label:'',body_format:'otp',parameter_format:'positional',mapping:[body('1','otp'),{component:'button',index:'0',variable:'1',source:'otp'}]},
    'driver_contact|fr':{name:'driver_contact',language:'fr',label:'Chauffeur',body_format:'custom',parameter_format:'positional',mapping:[body('1','driver_first_name_prestataire'),body('2','driver_phone')]},
    'group_invite|fr':{name:'group_invite',language:'fr',label:'Invitation',body_format:'no_points',parameter_format:'positional',mapping:[body('1','first_name'),{component:'button',index:'0',variable:'1',source:'edition_group_token'}]},
    'promo|en_US':{name:'promo',language:'en_US',label:'',body_format:'custom',parameter_format:'positional',mapping:[body('1','literal',{value:'Hello'})]}}});
const CRM_DATA={first_name:'Prénom',points:'Points fidélité',driver_first_name_prestataire:'Chauffeur et prestataire',driver_phone:'Téléphone du chauffeur',edition_group_token:'Jeton du lien suivi Triplan (suffixe du bouton URL)',lead_id:'ID du lead (suffixe du lien)',otp:'Code OTP généré',literal:'Texte fixe'};
function templatesPage({groups={approved:true,inviteUrl:'https://staging.triplan.ma/?tp_wa_invite={{1}}'}}={}){
  window.CrmConfirm={open:jest.fn(async()=>true)};
  setup({url:'/CRM/whatsapp?view=templates',view:'templates',whatsapp:{facets:{},departureDates:{},excel:null,library:LIBRARY(),sources:CRM_DATA,groups}});
}
const libraryRows=()=>[...document.querySelectorAll('[data-whatsapp-library-rows] tr')];
const usage=name=>document.querySelector('[data-whatsapp-usage="'+name+'"]');
const options=name=>[...usage(name).elements.template.options].map(option=>option.value);
const changeValue=(field,value)=>{field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));};

test('« Modèles » lists the library with what uses each template; driver sharing and phone verification offer only their compatible templates',async()=>{
  templatesPage();await page.activate();await settle();
  expect(page.view()).toBe('templates');expect(document.querySelector('[data-whatsapp-view="templates"]').hidden).toBe(false);expect(bodyOf('whatsapp_logs_datatable')).toHaveLength(0);
  expect(document.querySelector('[data-whatsapp-library-count]').textContent).toBe('5');
  const evaluation=libraryRows().find(tr=>tr.dataset.template==='evaluation_request|fr');
  expect([...evaluation.querySelectorAll('.whatsapp-use')].map(use=>[use.textContent,use.getAttribute('href')])).toEqual([
    ['Premier message','/CRM/evaluation-forms/?type=group_trip#whatsapp-evaluation-workflow'],['Rappel à 24 h','/CRM/evaluation-forms/?type=group_trip#whatsapp-evaluation-workflow'],['YouVIP · Premier message','/CRM/evaluation-forms/?type=youvip']]);
  expect(evaluation.querySelector('small').textContent).toBe('evaluation_request');
  const promo=libraryRows().find(tr=>tr.dataset.template==='promo|en_US');
  expect(promo.querySelector('strong').textContent).toBe('promo');expect(promo.querySelector('small')).toBeNull();expect(promo.querySelector('.whatsapp-use').textContent).toBe('Disponible');
  // A used template cannot be removed until its usage is reassigned.
  expect(Object.fromEntries([...document.querySelectorAll('[data-whatsapp-template-delete]')].map(button=>[button.dataset.whatsappTemplateDelete,button.disabled]))).toEqual({'evaluation_request|fr':true,'phone_otp|fr':true,'driver_contact|fr':true,'group_invite|fr':true,'promo|en_US':false});
  expect(options('driver')).toEqual(['','driver_contact|fr']);expect(options('phone')).toEqual(['','phone_otp|fr']);expect(options('groups')).toEqual(['',...Object.keys(LIBRARY().templates)]);
  expect([usage('driver').elements.template.value,usage('phone').elements.template.value,usage('groups').elements.template.value,usage('groups').elements.customer_approved.checked]).toEqual(['driver_contact|fr','phone_otp|fr','group_invite|fr',true]);
  expect(usage('groups').textContent).toContain('https://staging.triplan.ma/?tp_wa_invite={{1}}');
  expect([...document.querySelectorAll('[data-whatsapp-usage] [type="submit"]')].every(button=>button.disabled)).toBe(true);
  page.destroy();document.body.innerHTML='<section class="list-pane"><section id="whatsapp-page"></section></section>';
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});
  // The edition groups' invitation is shown only to those the classic page shows it to.
  templatesPage({groups:null});await page.activate();await settle();
  expect(usage('groups')).toBeNull();expect(usage('driver')).not.toBeNull();
});

test('Adding a template maps its variables as the classic editor and saves under the revision it was read at',async()=>{
  templatesPage();await page.activate();await settle();
  answers.manage_whatsapp_templates=input=>{const settings=LIBRARY();settings.revision='rev-2';settings.templates['welcome|fr']={name:'welcome',language:'fr',label:'Bienvenue',body_format:'custom',parameter_format:'positional',mapping:JSON.parse(input.get('mapping'))};return {success:true,data:{message:'Modèle et variables enregistrés dans le CRM.',settings}};};
  document.querySelector('[data-whatsapp-template-add]').click();
  const dialog=dialogs.at(-1),form=dialog.querySelector('form');expect(dialog.dataset.title).toBe('Ajouter un modèle');
  expect([form.elements.name.readOnly,form.elements.language.value,form.elements.parameter_format.value]).toEqual([false,'fr','positional']);
  form.elements.name.value='welcome';form.elements.label.value='Bienvenue';form.dispatchEvent(new Event('input',{bubbles:true}));expect(page.hasPending()).toBe(true);
  const add=()=>form.querySelector('[data-whatsapp-mapping-add]').click(),mapRows=()=>[...form.querySelectorAll('.whatsapp-mapping-row')];
  add();add();add();
  expect(mapRows().map(node=>node.querySelector('[data-map="variable"]').value)).toEqual(['1','2','3']);
  // A button takes variable 1 and an index; a fixed text asks for its text.
  const [first,second,third]=mapRows();
  changeValue(third.querySelector('[data-map="component"]'),'button');changeValue(third.querySelector('[data-map="source"]'),'lead_id');
  expect([third.querySelector('[data-map="variable"]').value,third.querySelector('[data-map-field="index"]').hidden,third.querySelector('[data-map-field="value"]').hidden]).toEqual(['1',false,true]);
  changeValue(second.querySelector('[data-map="source"]'),'literal');second.querySelector('[data-map="value"]').value='Merci';
  expect(second.querySelector('[data-map-field="value"]').hidden).toBe(false);
  // Named variables take the CRM data's name; back to numbered, the body variables follow each other again.
  changeValue(form.elements.parameter_format,'named');
  expect(mapRows().map(node=>node.querySelector('[data-map="variable"]').value)).toEqual(['first_name','literal','1']);
  changeValue(form.elements.parameter_format,'positional');
  expect(mapRows().map(node=>node.querySelector('[data-map="variable"]').value)).toEqual(['1','2','1']);
  first.querySelector('[data-whatsapp-mapping-remove]').click();expect(mapRows()).toHaveLength(2);
  form.dispatchEvent(new Event('submit',{cancelable:true}));await settle();
  const sent=bodyOf('manage_whatsapp_templates').at(-1);
  expect(Object.fromEntries([...sent].filter(([key])=>key!=='mapping'))).toEqual({action:'manage_whatsapp_templates',nonce:'n0nce',name:'welcome',language:'fr',label:'Bienvenue',parameter_format:'positional',operation:'add',revision:'rev-1'});
  expect(JSON.parse(sent.get('mapping'))).toEqual([{component:'body',variable:'2',source:'literal',value:'Merci'},{component:'button',variable:'1',source:'lead_id',index:'0'}]);
  expect(dialog.close).toHaveBeenCalled();expect(adapter.notice).toHaveBeenCalledWith('Modèle et variables enregistrés dans le CRM.');
  expect(document.querySelector('[data-whatsapp-library-count]').textContent).toBe('6');expect(libraryRows().some(tr=>tr.dataset.template==='welcome|fr')).toBe(true);
  // The next write carries the revision the server answered.
  document.querySelector('[data-whatsapp-template-delete="welcome|fr"]').click();await settle();
  expect(bodyOf('manage_whatsapp_templates').at(-1).get('revision')).toBe('rev-2');
});

test('Editing keeps the name and language; a conflict stays in the editor, and leaving with changes asks first',async()=>{
  templatesPage();await page.activate();await settle();
  answers.manage_whatsapp_templates={success:false,status:409,data:{message:'La bibliothèque a changé. Actualisez la page avant d’enregistrer.'}};
  document.querySelector('[data-whatsapp-template-edit="driver_contact|fr"]').click();
  const dialog=dialogs.at(-1),form=dialog.querySelector('form');expect(dialog.dataset.title).toBe('Modifier le modèle');
  expect([form.elements.name.value,form.elements.name.readOnly,form.elements.language.readOnly,form.elements.label.value]).toEqual(['driver_contact',true,true,'Chauffeur']);
  expect([...form.querySelectorAll('[data-map="source"]')].map(select=>select.value)).toEqual(['driver_first_name_prestataire','driver_phone']);
  form.elements.label.value='Chauffeur et contact';form.dispatchEvent(new Event('input',{bubbles:true}));
  form.dispatchEvent(new Event('submit',{cancelable:true}));await settle();
  const sent=bodyOf('manage_whatsapp_templates').at(-1);expect([sent.get('operation'),sent.get('key'),sent.get('revision')]).toEqual(['edit','driver_contact|fr','rev-1']);
  expect(form.querySelector('[data-whatsapp-editor-error]').textContent).toBe('La bibliothèque a changé. Actualisez la page avant d’enregistrer.');
  expect(dialog.close).not.toHaveBeenCalled();expect(form.elements.label.disabled).toBe(false);expect(form.elements.name.readOnly).toBe(true);expect(page.hasPending()).toBe(true);
  // Escape or « Annuler » with changes asks; keeping them leaves the editor open.
  window.CrmConfirm.open.mockResolvedValueOnce(false);
  const escape=new Event('cancel',{cancelable:true});dialog.dispatchEvent(escape);expect(escape.defaultPrevented).toBe(true);await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Abandonner les modifications ?'}));expect(dialog.close).not.toHaveBeenCalled();
  form.querySelector('[data-whatsapp-editor-cancel]').click();await settle();expect(dialog.close).toHaveBeenCalled();
});

test('Removing a free template confirms first; the three usages save only what changed',async()=>{
  templatesPage();await page.activate();await settle();
  answers.manage_whatsapp_templates=input=>{const settings=LIBRARY();if(input.get('operation')==='delete')delete settings.templates[input.get('key')];if(input.get('operation')==='assign_phone')settings.profile_phone=input.get('key')||'';return {success:true,data:{message:'ok',settings}};};
  window.CrmConfirm.open.mockResolvedValueOnce(false);
  document.querySelector('[data-whatsapp-template-delete="promo|en_US"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Retirer ce modèle ?',danger:true,message:expect.stringMatching(/^promo · en_US\. /)}));
  expect(bodyOf('manage_whatsapp_templates')).toHaveLength(0);
  document.querySelector('[data-whatsapp-template-delete="promo|en_US"]').click();await settle();
  expect(Object.fromEntries(bodyOf('manage_whatsapp_templates').at(-1))).toMatchObject({operation:'delete',key:'promo|en_US',revision:'rev-1'});
  expect(libraryRows().some(tr=>tr.dataset.template==='promo|en_US')).toBe(false);
  // Driver sharing: no template stops the automatic message.
  answers.triplan_driver_sharing_settings=()=>({success:true,data:{template:''}});
  const driver=usage('driver');changeValue(driver.elements.template,'');expect(driver.querySelector('[type="submit"]').disabled).toBe(false);expect(page.hasPending()).toBe(true);
  driver.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(Object.fromEntries(bodyOf('triplan_driver_sharing_settings').at(-1))).toEqual({action:'triplan_driver_sharing_settings',nonce:'n0nce'});
  expect(libraryRows().find(tr=>tr.dataset.template==='driver_contact|fr').querySelector('.whatsapp-use').textContent).toBe('Disponible');
  expect(driver.querySelector('[type="submit"]').disabled).toBe(true);expect(page.hasPending()).toBe(false);
  // Phone verification: an OTP template, under the library's revision.
  const phone=usage('phone');changeValue(phone.elements.template,'');phone.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(Object.fromEntries(bodyOf('manage_whatsapp_templates').at(-1))).toMatchObject({operation:'assign_phone',revision:'rev-1'});
  // Edition groups: another template unchecks the approval, as the classic form; a refusal stays in the form.
  const groups=usage('groups');changeValue(groups.elements.template,'');
  expect([groups.elements.customer_approved.checked,groups.elements.customer_approved.disabled]).toEqual([false,true]);
  changeValue(groups.elements.template,'group_invite|fr');groups.elements.customer_approved.checked=true;groups.elements.customer_approved.dispatchEvent(new Event('change',{bubbles:true}));
  expect(groups.querySelector('[type="submit"]').disabled).toBe(true);
  groups.elements.customer_approved.checked=false;groups.elements.customer_approved.dispatchEvent(new Event('change',{bubbles:true}));
  answers.triplan_edition_groups={success:false,status:400,data:{message:'Associez le bouton du modèle au lien suivi ou au jeton d’invitation Triplan.'}};
  groups.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(Object.fromEntries(bodyOf('triplan_edition_groups').at(-1))).toEqual({action:'triplan_edition_groups',nonce:'n0nce',operation:'save',customer_template:'group_invite|fr'});
  expect(groups.querySelector('[data-whatsapp-usage-error]').textContent).toBe('Associez le bouton du modèle au lien suivi ou au jeton d’invitation Triplan.');
  answers.triplan_edition_groups={success:true,data:{settings:{customer_template:'group_invite|fr',customer_fingerprint:''}}};
  groups.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect([groups.elements.customer_approved.checked,groups.dataset.dirty,groups.querySelector('[data-whatsapp-usage-error]').textContent]).toEqual([false,'false','']);
  expect(adapter.notice).toHaveBeenLastCalledWith('Modèle enregistré. Aucun message envoyé.');
});


/* ---------- « Test d’envoi » ---------- */
function testPage({test={configured:true,simulator:false}}={}){
  setup({url:'/CRM/whatsapp?view=test',view:'test',whatsapp:{facets:{},departureDates:{},excel:null,library:LIBRARY(),sources:CRM_DATA,groups:null,test}});
}
const testForm=()=>document.querySelector('[data-whatsapp-test-form]');
const feedback=()=>document.querySelector('[data-whatsapp-test-feedback]');
const submitTest=async()=>{testForm().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();};

test('« Test d’envoi » sends Meta’s hello_world to the number typed, as the classic card, and links back to the journal',async()=>{
  testPage();await page.activate();await settle();
  expect(page.view()).toBe('test');expect(bodyOf('whatsapp_logs_datatable')).toHaveLength(0);
  expect(document.querySelector('.whatsapp-test-notice').textContent).toBe('La configuration d’envoi Meta est disponible.');
  expect([...document.querySelectorAll('.whatsapp-test-links a')].map(link=>[link.textContent,link.getAttribute('href')])).toEqual([['Configuration Meta','/CRM/api-keys/']]);
  const form=testForm();
  expect([form.elements.test_mode.value,document.querySelector('[data-whatsapp-test-template]').hidden,form.elements.template_key.disabled]).toEqual(['hello_world',true,true]);
  expect(document.querySelector('[data-whatsapp-test-description]').textContent).toBe('Modèle Meta fixe hello_world, langue en_US, sans variable.');
  // An empty number is not sent.
  await submitTest();expect(bodyOf('test_evaluation_whatsapp')).toHaveLength(0);
  let release;answers.test_evaluation_whatsapp=()=>({success:true,data:{message:'Message hello_world accepte par Meta.',provider_message_id:'wamid.42',recipient_phone:'212612345678'}});
  const answer=window.fetch;window.fetch=jest.fn((url,init)=>init.body.get('action')==='test_evaluation_whatsapp'?new Promise(resolve=>{release=()=>resolve(answer(url,init));}):answer(url,init));
  form.elements.recipient_phone.value=' 06 12 34 56 78 ';await submitTest();
  expect(page.hasPending()).toBe(true);expect(form.querySelector('[data-whatsapp-test-submit]').disabled).toBe(true);expect(form.querySelector('[data-whatsapp-test-submit]').textContent).toBe('Envoi en cours…');
  await submitTest();release();await settle();
  expect(bodyOf('test_evaluation_whatsapp')).toHaveLength(1);
  expect(Object.fromEntries(bodyOf('test_evaluation_whatsapp')[0])).toEqual({action:'test_evaluation_whatsapp',nonce:'n0nce',test_mode:'hello_world',recipient_phone:'06 12 34 56 78'});
  expect([feedback().hidden,feedback().className,feedback().querySelector('span').textContent]).toEqual([false,'whatsapp-test-feedback is-success','Message hello_world accepte par Meta. Destinataire : 212612345678. ID Meta : wamid.42.']);
  expect(page.hasPending()).toBe(false);expect(form.querySelector('[data-whatsapp-test-submit]').disabled).toBe(false);
  // « Voir le journal » opens the journal, where the crm_test message appears.
  feedback().querySelector('[data-whatsapp-test-journal]').click();await settle();
  expect(page.view()).toBe('logs');expect(bodyOf('whatsapp_logs_datatable').length).toBeGreaterThan(0);
});

test('A library template asks for a test value per CRM data it uses; a refusal is shown, and an incomplete setup is said',async()=>{
  testPage({test:{configured:false,simulator:true}});await page.activate();await settle();
  expect(document.querySelector('.whatsapp-test-notice').textContent).toBe('La configuration WhatsApp est incomplète. Le test indiquera la clé manquante.');
  expect([...document.querySelectorAll('.whatsapp-test-links a')].map(link=>link.getAttribute('href'))).toEqual(['/CRM/api-keys/','/CRM/booking-simulator/']);
  const form=testForm();changeValue(form.elements.test_mode,'template');
  expect([document.querySelector('[data-whatsapp-test-template]').hidden,form.elements.template_key.disabled,form.elements.template_key.required]).toEqual([false,false,true]);
  expect([...form.elements.template_key.options].map(option=>option.value)).toEqual(['',...Object.keys(LIBRARY().templates)]);
  expect(document.querySelector('[data-whatsapp-test-description]').textContent).toBe('Les valeurs saisies servent uniquement à ce test. Un test OTP ne valide aucun numéro.');
  // A fixed text needs no test value; each other CRM data gets one field, kept while it is still used.
  changeValue(form.elements.template_key,'promo|en_US');expect(form.querySelector('[data-whatsapp-test-variables]').hidden).toBe(true);
  changeValue(form.elements.template_key,'group_invite|fr');
  expect([...form.querySelectorAll('[data-test-source]')].map(input=>[input.dataset.testSource,input.closest('label').textContent])).toEqual([['first_name','Prénom'],['edition_group_token','Jeton du lien suivi Triplan (suffixe du bouton URL)']]);
  form.querySelector('[data-test-source="first_name"]').value='Salma';
  changeValue(form.elements.template_key,'evaluation_request|fr');
  expect([...form.querySelectorAll('[data-test-source]')].map(input=>[input.dataset.testSource,input.value])).toEqual([['first_name','Salma'],['points','']]);
  // The OTP code takes six digits, as the server checks.
  changeValue(form.elements.template_key,'phone_otp|fr');const otp=form.querySelector('[data-test-source="otp"]');
  expect([otp.pattern,otp.maxLength,otp.inputMode,otp.autocomplete]).toEqual(['[0-9]{6}',6,'numeric','off']);
  otp.value='123456';form.elements.recipient_phone.value='+212 600 000 000';
  answers.test_evaluation_whatsapp={success:false,status:502,data:{message:'Meta a refuse le message: (#131026) Message undeliverable'}};
  await submitTest();
  expect(Object.fromEntries(bodyOf('test_evaluation_whatsapp').at(-1))).toEqual({action:'test_evaluation_whatsapp',nonce:'n0nce',test_mode:'template',recipient_phone:'+212 600 000 000',template_key:'phone_otp|fr',test_variables:'{"otp":"123456"}'});
  expect([feedback().className,feedback().querySelector('span').textContent,feedback().querySelector('[data-whatsapp-test-journal]').hidden]).toEqual(['whatsapp-test-feedback is-danger','Meta a refuse le message: (#131026) Message undeliverable',true]);
  expect([form.elements.template_key.disabled,otp.isConnected&&otp.disabled]).toEqual([false,false]);
});
