// « Évaluations équipe » in CRM Next (#648): the classic list, status filter, « Rappel WhatsApp » and « Supprimer » on the
// shared local table, over the unchanged triplan_team_evaluations.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const QUESTIONS=[{name:'team_score',label:'Note globale',type:'rating',scope:'general',enabled:true}];
const evaluation=(id,state,extra={})=>({id,edition_id:3006,edition:'Test — Atlas · 02/11/2026',member:'Test Membre '+id,user_id:8000+id%10,version:'v'+id,url:'https://example.test/CRM/team-evaluation?evaluation_id='+id+'-t',state,
  form:{questions:QUESTIONS},answers:{},providers:[{id:8101,name:'Test — Transport'},{id:8102,name:'Test — Riad'}],drivers:[],scores:{},driver_scores:{},provider_answers:{},driver_answers:{},
  ignored:false,ignored_providers:[],ignored_drivers:[],submitted_at:0,messages:{},...extra});
let page,adapter,options,dt,width,requests,listing,answers,confirmed,documentSelections;
const bodies=operation=>requests.filter(body=>body.get('operation')===operation);
const rowsShown=()=>[...document.querySelectorAll('#team-evaluations-datatable tbody tr')].map(tr=>Number(tr.dataset.id));
const caption=()=>document.querySelector('[data-pipe-field="state"] [data-pipe-caption]').textContent;
const counts=()=>Object.fromEntries([...document.querySelectorAll('[data-pipe-field="state"] [data-pipe-value]')].map(node=>[node.dataset.pipeValue,node.querySelector('[data-pipe-count]').textContent]));
const cells=id=>[...document.querySelector('#team-evaluations-datatable tbody tr[data-id="'+id+'"]').children].map(td=>td.textContent);
beforeAll(()=>{HTMLElement.prototype.showPopover=function(){};HTMLElement.prototype.hidePopover=function(){};window.eval(read('assets/crm-next/vendor/pipeline-dropdown.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section class="list-pane"><section id="team-evaluations-page"></section></section>';width=900;requests=[];confirmed=true;documentSelections=0;answers=[];
  Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
  listing={rows:[
    evaluation(7715,'submitted',{submitted_at:1795687200,ignored:true,scores:{8101:3,8102:2}}),
    evaluation(7714,'submitted',{submitted_at:1795600800,scores:{8101:7,8102:4.5},ignored_providers:[8102]}),
    evaluation(7712,'pending',{messages:{first:{phase:'accepted'},reminder:{phase:'failed'}}}),
    evaluation(7711,'pending')],can_moderate:true};
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};
  window.fetch=jest.fn(async(_url,{body})=>{requests.push(body);const result=body.get('operation')==='list'?{status:200,body:{success:true,data:JSON.parse(JSON.stringify(listing))}}:answers.shift();return {ok:result.status===200,status:result.status,json:async()=>result.body};});
  window.CrmConfirm={open:jest.fn(async()=>confirmed)};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};window.PrototypeRecords={empty:({title,detail})=>'<p class="empty">'+title+' — '+detail+'</p>'};
  window.PrototypeSkeleton={shapes:{},table:jest.fn(),show:jest.fn(()=>jest.fn())};window.PrototypeTableReorder={mount:jest.fn()};
  window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),zoom:jest.fn()};
  // A local table that paints its source rows, as the shared framework does after _triplanLocalReload().
  window.TriplanAdminDatatableFramework={mount:jest.fn(value=>{options=value;const element=document.createElement('table');element.innerHTML='<tbody></tbody>';document.querySelector('#team-evaluations-datatable').append(element);let onDraw=()=>{};
    const paint=()=>{element.querySelector('tbody').innerHTML=dt._triplanLocalSourceData.map(row=>'<tr data-id="'+row.id+'">'+value.columns.map(column=>'<td>'+column.render(row[column.data],'display',row)+'</td>').join('')+'</tr>').join('');onDraw();};
    dt={_triplanLocalSourceData:value.data,_triplanColFilters:{},_triplanTableElement:element,columns:{adjust:jest.fn()},search:()=>'',on:(_event,fn)=>{onDraw=fn;},rows:()=>({data:()=>({toArray:()=>dt._triplanLocalSourceData})}),
      _triplanLocalReload:jest.fn(reset=>{dt.lastReset=reset;paint();})};
    queueMicrotask(paint);return {currentData:value.data,getDatatable:()=>dt,destroy:jest.fn()};})};
  window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle"></button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';return table._triplanChrome={toolbar,menu,footer};}};
  window.eval(read('assets/crm-next/team-evaluations-data.js'));window.eval(read('assets/crm-next/team-evaluations-page.js'));page=window.PrototypeTeamEvaluationsPage;
  adapter={open:jest.fn(),openEdition:jest.fn(),remind:jest.fn(async()=>{}),listed:jest.fn(),removed:jest.fn(),modal:jest.fn(),notice:jest.fn()};page.mount(adapter);
  document.addEventListener('triplan:pipeline-select',()=>documentSelections++);
});
afterEach(()=>{page.destroy();delete window.TriplanNextTeamEvaluations;});

test('the classic list loads once on a local table, every status shown, with the classic columns',async()=>{
  await page.activate();await settle();
  expect(Object.fromEntries(bodies('list')[0])).toEqual({action:'triplan_team_evaluations',operation:'list',nonce:'n0nce'});
  expect(options).toMatchObject({mode:'local',selectable:false,pageLength:20,rowIdPrefix:'team-evaluation-',localDatatableOverrides:{language:{emptyTable:'Aucune évaluation',zeroRecords:'Aucune évaluation ne correspond aux filtres'}}});
  expect(options.columns.map(column=>column.title)).toEqual(['ID','Membre','Édition','Date de réponse','Statut','Notes prestataires','Scores','WhatsApp','Actions']);
  expect(options.columns.filter(column=>column.filterable).map(column=>[column.name,column.filterConfig.type])).toEqual([['id','text-multi'],['member','text-multi'],['edition','text-multi'],['date','date-range'],['status','multi-select'],['providers_text','text-multi'],['inclusion','multi-select'],['delivery','text-multi']]);
  // As the classic table, the actions stay pinned on the right.
  expect(options.columns.at(-1)).toMatchObject({name:'actions',fixedRight:true,toggleable:false,orderable:false});
  expect(window.PrototypeCollectionTable.capabilities).toHaveBeenCalledWith(dt,{export:true});
  expect(rowsShown()).toEqual([7715,7714,7712,7711]);expect(caption()).toBe('Toutes');
  expect(counts()).toEqual({all:'4',pending:'2',submitted:'2'});
  expect(cells(7714).slice(4,8)).toEqual(['Remplie','Test — Transport : 7 / 10 · Test — Riad : 4,5 / 10 (ignorée)','Incluse','Terminée']);
  expect(cells(7715)[6]).toBe('Ignorée');
  // The WhatsApp state is the reminder's phase, else the first message's, else the wait for the template or the time.
  expect([cells(7712)[7],cells(7711)[7]]).toEqual(['Échec à vérifier','En attente du modèle ou de l’heure d’envoi']);
  // The plain values keep the column filters working; the date filters on the ISO date.
  const row=dt._triplanLocalSourceData.find(item=>item.id===7714);
  expect([options.columns[4].render(row.status,'filter',row),options.columns[3].render(row.date,'filter',row)]).toEqual(['Remplie','2026-11-25T10:00:00.000Z']);
  expect(adapter.listed).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({id:7714,kind:'team-evaluation',version:'v7714',canModerate:true})]));
});

test('the status choice filters locally without a request or the Leads workspace hearing it',async()=>{
  await page.activate();await settle();
  const field=document.querySelector('[data-pipe-field="state"]');field.querySelector('[data-pipe-value="pending"]').click();await settle();
  expect(rowsShown()).toEqual([7712,7711]);expect(caption()).toBe('En attente');expect(dt.lastReset).toBe(true);
  field.querySelector('[data-pipe-value="submitted"]').click();await settle();expect(rowsShown()).toEqual([7715,7714]);
  expect(bodies('list')).toHaveLength(1);expect(documentSelections).toBe(0);
});

test('the member opens the evaluation, the edition its record; the open row is marked',async()=>{
  await page.activate();await settle();
  document.querySelector('[data-team-evaluation-open="7714"]').click();document.querySelector('tr[data-id="7714"] [data-team-evaluation-edition="3006"]').click();
  expect(adapter.open).toHaveBeenCalledWith(7714);expect(adapter.openEdition).toHaveBeenCalledWith(3006);
  page.selected('team-evaluation:7714',['team-evaluation:7714']);
  const open=document.querySelector('[data-team-evaluation-open="7714"]');expect(open.classList.contains('is-open')).toBe(true);expect(open.getAttribute('aria-current')).toBe('true');
  expect(open.closest('tr').classList.contains('is-selected')).toBe(true);
});

test('« Rappel WhatsApp » is offered on pending evaluations and handed to the application with the row',async()=>{
  await page.activate();await settle();
  expect([...document.querySelectorAll('[data-team-evaluation-remind]')].map(node=>Number(node.dataset.teamEvaluationRemind))).toEqual([7712,7711]);
  let release;adapter.remind.mockImplementation(()=>new Promise(resolve=>{release=resolve;}));
  const button=document.querySelector('[data-team-evaluation-remind="7711"]');expect(button.getAttribute('aria-label')).toBe('Rappel WhatsApp : Test Membre 7711');
  button.click();await settle();
  expect(adapter.remind).toHaveBeenCalledWith(expect.objectContaining({id:7711,edition_id:3006,user_id:8001}));
  expect(document.querySelector('[data-team-evaluation-remind="7711"]').disabled).toBe(true);expect(page.hasPending()).toBe(true);
  button.click();await settle();expect(adapter.remind).toHaveBeenCalledTimes(1);
  release();await settle();expect(page.hasPending()).toBe(false);expect(document.querySelector('[data-team-evaluation-remind="7711"]').disabled).toBe(false);
  adapter.remind.mockRejectedValueOnce(Error('Publiez le planning équipe avant de renvoyer une évaluation.'));
  document.querySelector('[data-team-evaluation-remind="7712"]').click();await settle();
  expect(adapter.notice).toHaveBeenCalledWith('Publiez le planning équipe avant de renvoyer une évaluation.');
});

test('a click on the row opens the evaluation; its own buttons keep their role',async()=>{
  await page.activate();await settle();
  options.onRowClick(dt._triplanLocalSourceData.find(row=>row.id===7714));expect(adapter.open).toHaveBeenCalledWith(7714);
  expect([...document.querySelectorAll('#team-evaluations-datatable tbody button')].every(button=>button.closest('[data-admin-row-click-ignore]'))).toBe(true);
});

test('« Supprimer » asks first, sends the version, then drops the row and closes its tab',async()=>{
  await page.activate();await settle();
  confirmed=false;document.querySelector('[data-team-evaluation-delete="7714"]').click();await settle();
  expect(window.CrmConfirm.open).toHaveBeenCalledWith(expect.objectContaining({title:'Supprimer cette évaluation ?',message:'Ses notes sortent des scores. Les demandes de blacklist sont conservées.',confirmLabel:'Supprimer',danger:true}));
  expect(bodies('delete')).toHaveLength(0);
  confirmed=true;answers.push({status:200,body:{success:true,data:{deleted:true}}});
  document.querySelector('[data-team-evaluation-delete="7714"]').click();await settle();
  expect(Object.fromEntries(bodies('delete')[0])).toEqual({action:'triplan_team_evaluations',operation:'delete',nonce:'n0nce',id:'7714',payload:'{"version":"v7714"}'});
  expect(rowsShown()).toEqual([7715,7712,7711]);expect(counts()).toEqual({all:'3',pending:'2',submitted:'1'});
  expect(adapter.notice).toHaveBeenCalledWith('Évaluation supprimée.');expect(adapter.removed).toHaveBeenCalledWith(7714);
});

test('a changed evaluation refuses the deletion and the list is read again; non-administrators get no delete',async()=>{
  await page.activate();await settle();
  answers.push({status:409,body:{success:false,data:{message:'Cette évaluation a changé. Actualisez la liste.'}}});
  document.querySelector('[data-team-evaluation-delete="7715"]').click();await settle();
  expect(adapter.notice).toHaveBeenCalledWith('Cette évaluation a changé. Actualisez la liste.');expect(adapter.removed).not.toHaveBeenCalled();
  expect(bodies('list')).toHaveLength(2);expect(rowsShown()).toEqual([7715,7714,7712,7711]);
  listing.can_moderate=false;await page.reload();await settle();
  expect(document.querySelectorAll('[data-team-evaluation-delete]')).toHaveLength(0);expect(document.querySelectorAll('[data-team-evaluation-remind]')).toHaveLength(2);
});

test('a record saved elsewhere replaces its row; a dropped one leaves without a request',async()=>{
  await page.activate();await settle();
  const saved=window.TriplanNextTeamEvaluations.model(evaluation(7714,'submitted',{version:'v2',scores:{8101:7,8102:4.5},ignored:true}),true);
  page.update(saved);await settle();expect(cells(7714)[6]).toBe('Ignorée');
  page.drop(7715);await settle();expect(rowsShown()).toEqual([7714,7712,7711]);expect(bodies('list')).toHaveLength(1);
});

test('narrow panes show one card per evaluation with its actions; a failed list offers a retry',async()=>{
  width=500;await page.activate();await settle();
  const list=document.querySelector('#team-evaluations-list');expect(list.hidden).toBe(false);expect(document.querySelector('#team-evaluations-table-region').hidden).toBe(true);
  const card=list.querySelector('[data-id="7711"]');
  expect(card.querySelector('.team-evaluations-list-meta').textContent).toBe('En attenteWhatsApp : En attente du modèle ou de l’heure d’envoi');
  expect(card.querySelector('[data-team-evaluation-remind]')).not.toBeNull();expect(card.querySelector('[data-team-evaluation-delete]')).not.toBeNull();
  expect(list.querySelector('[data-id="7714"] .team-evaluations-list-meta').textContent).toMatch(/^RemplieRéponse du 2[56]\/11\/2026 \d{2}:\d{2}$/);
  window.fetch.mockImplementationOnce(async()=>({ok:false,status:500,json:async()=>({success:false,data:{message:'Erreur serveur.'}})}));
  await page.reload();await settle();
  expect(document.querySelector('.team-evaluations-load-error').hidden).toBe(false);expect(document.querySelector('[data-team-evaluations-retry]')).not.toBeNull();
});
