const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/lead-bulk-actions.js'),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
let dt,menu,options,requests,responses,config;

function mount(extra={}){
  window.eval(source);
  options={bar:document.querySelector('#selection-bar'),config,pipeline:()=>'group',trash:()=>false,table:()=>dt,
    statuses:()=>[{slug:'confirmed',label:'Confirmé'},{slug:'canceled',label:'Annulé'}],
    payments:()=>[{slug:'paid',label:'Payé'},{slug:'unpaid',label:'En attente'}],
    rows:()=>[{id:11,familyRootId:11,familySize:3},{id:12,familyRootId:12,familySize:1}],
    request:jest.fn(async(action,values,claims,settings)=>{requests.push({action,values,claims,settings});const answer=responses[action];if(!answer)throw Object.assign(Error('Action non raccordée'),{status:405,code:'missing'});return answer(values,claims);}),
    claims:jest.fn(async()=>({11:{token:'tab',revision:4}})),confirm:jest.fn(async()=>true),blocked:jest.fn(()=>''),settled:jest.fn(),...extra};
  return window.TriplanNextBulkActions.mount(options);
}
const select=ids=>{dt._triplanSelectedIds=new Set(ids.map(String));document.querySelector('#selection-bar span').textContent=ids.length+' sélectionnés';};
const labels=()=>[...document.querySelectorAll('.selection-actions button')].map(button=>button.textContent);
const feedback=()=>document.querySelector('.selection-feedback');
async function choose(kind,action){
  document.querySelector('[data-bulk-action="'+kind+'"]').click();
  expect(menu).not.toBeNull();
  const item=menu.items.find(entry=>entry.action===action);expect(item).toBeDefined();
  menu.choose(action);await settle();
}

beforeEach(()=>{
  document.body.innerHTML='<div class="collection-page"><div class="selection-bar" id="selection-bar"><span role="status">2 sélectionnés</span><button id="open-selection" type="button">Ouvrir</button><button id="clear-selection" type="button">Effacer</button></div></div>';
  dt={_triplanSelectedIds:new Set(['11','12'])};menu=null;requests=[];responses={};
  config={canManageRecords:true,recordActions:{},cancelationReasons:['Prix','Programme'],taskCenter:true};
  window.setAdminDatatableBulkSelection=jest.fn((table,ids)=>{table._triplanSelectedIds=new Set(ids.map(String));});
  window.clearAdminDatatableBulkSelection=jest.fn(table=>{if(!table._triplanBulkCommunicationRunning)table._triplanSelectedIds=new Set();});
  window.PrototypeRecords={openMenu:jest.fn((trigger,items,onChoose,settings)=>{menu={trigger,items,choose:onChoose,settings};})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
});
afterEach(()=>{jest.useRealTimers();jest.restoreAllMocks();});

test('the bar offers the classic actions allowed for the pipeline, and only « Restaurer » in the trash',()=>{
  mount();
  expect(labels()).toEqual(['Statut','Paiement','Envoyer','Plus']);
  expect([...document.querySelector('#selection-bar').children].map(node=>node.className||node.tagName)).toEqual(['SPAN','selection-actions','selection-tools']);
  expect(document.querySelector('.selection-tools #open-selection')).not.toBeNull();
  document.querySelector('[data-bulk-action="send"]').click();
  expect(menu.items.map(item=>item.label)).toEqual(['Email · Réservation reçue','Email · Paiement reçu','Email · Demande d’évaluation','WhatsApp · Demande d’évaluation']);
  expect(menu.settings.heading).toBe('Envoyer à la sélection');
  document.querySelector('[data-bulk-action="more"]').click();
  expect(menu.items.map(item=>item.action)).toEqual(['sheets','trash']);

  document.body.innerHTML='<div class="selection-bar" id="selection-bar"><span role="status">1 sélectionné</span><button id="open-selection">Ouvrir</button><button id="clear-selection">Effacer</button></div>';
  config.recordActions={'lead.email':false,'lead.sheet':false};
  mount({pipeline:()=>'product'});
  document.querySelector('[data-bulk-action="send"]')?.click();
  expect(labels()).toEqual(['Statut','Paiement','Plus']);
  document.querySelector('[data-bulk-action="more"]').click();
  expect(menu.items.map(item=>item.action)).toEqual(['trash']);

  document.body.innerHTML='<div class="selection-bar" id="selection-bar"><span role="status">1 sélectionné</span><button id="open-selection">Ouvrir</button><button id="clear-selection">Effacer</button></div>';
  config={canManageRecords:true,recordActions:{}};
  mount({trash:()=>true});
  expect(labels()).toEqual(['Restaurer']);

  document.body.innerHTML='<div class="selection-bar" id="selection-bar"><span role="status">1 sélectionné</span><button id="open-selection">Ouvrir</button><button id="clear-selection">Effacer</button></div>';
  config={canManageRecords:false};
  mount();
  expect(labels()).toEqual([]);
  expect(document.querySelector('.selection-actions').hidden).toBe(true);
});

test('cancelling asks for a reason, carries this page’s leases and keeps failed leads selected',async()=>{
  responses.change_lead_status=values=>{if(values.lead_id==='12')throw Object.assign(Error('Cette fiche est en cours de modification.'),{status:409,code:'record_presence_conflict'});return {affected_lead_ids:[11,13,14]};};
  options=null;mount();
  options.confirm.mockImplementation(async spec=>{
    expect(spec.title).toBe('Passer 2 leads sur « Annulé » ?');
    expect(spec.message).toBe('Les voyageurs liés de chaque lead passent aussi sur ce statut.');
    expect(spec.canConfirm()).toBe(false);
    const reason=spec.content.querySelector('select');expect([...reason.options].map(option=>option.value)).toEqual(['','Prix','Programme']);
    reason.value='Prix';expect(spec.canConfirm()).toBe(true);return true;
  });
  await choose('status','status:canceled');
  expect(requests.map(request=>request.values)).toEqual([
    {lead_id:'11',status:'canceled',action_scope:'group',cancelation_reason:'Prix',require_cancelation_reason:'1'},
    {lead_id:'12',status:'canceled',action_scope:'group',cancelation_reason:'Prix',require_cancelation_reason:'1'}]);
  expect(requests[0].claims).toEqual({11:{token:'tab',revision:4}});
  expect(options.settled).toHaveBeenCalledWith(['11','13','14']);
  expect([...dt._triplanSelectedIds]).toEqual(['12']);
  expect(feedback().className).toBe('selection-feedback is-warning');
  expect(feedback().querySelector('p').textContent).toBe('1 lead passé sur « Annulé ». 1 échec : ce lead reste sélectionné.');
  expect(feedback().querySelector('li').textContent).toBe('#12 — Cette fiche est en cours de modification.');
  expect(dt._triplanBulkCommunicationRunning).toBe(false);
  expect(document.querySelector('#selection-bar').getAttribute('aria-busy')).toBe('false');
});

test('a refused confirmation or an open draft sends nothing',async()=>{
  mount();
  options.confirm.mockResolvedValue(false);
  await choose('status','status:confirmed');
  await choose('payment','payment:paid');
  expect(requests).toEqual([]);
  options.blocked.mockReturnValue('Enregistrez ou annulez les modifications de la fiche #11 avant cette action groupée.');
  await choose('status','status:confirmed');
  expect(options.confirm).toHaveBeenCalledTimes(2);
  expect(feedback().textContent).toContain('fiche #11');
  expect(feedback().className).toBe('selection-feedback is-error');
});

test('a payment change states the client email and reports success',async()=>{
  responses.change_lead_paied=()=>({message:'ok'});
  mount();
  await choose('payment','payment:paid');
  expect(options.confirm.mock.calls[0][0]).toMatchObject({title:'Passer le paiement de 2 leads en « Payé » ?',message:'Pour un virement suivi manuellement, le client reçoit l’email « Paiement reçu ».'});
  expect(requests.map(request=>request.values)).toEqual([{lead_id:'11',paied:'true',payment_status:'paid'},{lead_id:'12',paied:'true',payment_status:'paid'}]);
  expect(window.clearAdminDatatableBulkSelection).toHaveBeenCalled();
  expect(dt._triplanSelectedIds.size).toBe(0);
  expect(feedback().querySelector('p').textContent).toBe('2 leads mis à jour (« Payé »).');
  expect(feedback().className).toBe('selection-feedback is-success');
});

test('messages count family deliveries once and replay uncertain leads with the same batch',async()=>{
  select([11,12,13,14]);
  let fail14=true;
  responses.resend_lead_email=values=>{
    if(values.lead_id==='13')throw Object.assign(Error('Non disponible'),{status:400,code:'action_unavailable'});
    if(values.lead_id==='14'&&fail14)throw Object.assign(Error('Erreur serveur'),{status:500});
    return {effective_lead_id:values.lead_id==='12'?11:Number(values.lead_id),deduplicated:false,queued:true,outbox_id:values.lead_id==='12'?71:70+Number(values.lead_id)};
  };
  mount();
  await choose('send','email:booking_customer');
  expect(options.confirm.mock.calls[0][0]).toMatchObject({title:'Envoyer « Réservation reçue » par email à 4 leads sélectionnés ?',message:'Seuls les leads éligibles seront contactés. Cette action ne peut pas être annulée.',confirmLabel:'Envoyer'});
  const first=requests.map(request=>request.values);
  expect(first.map(values=>values.email_action)).toEqual(['booking_customer','booking_customer','booking_customer','booking_customer']);
  expect(new Set(first.map(values=>values.bulk_batch_id)).size).toBe(1);
  expect(first[0].bulk_batch_id).toMatch(/^[a-f0-9]{32}$/);
  expect(feedback().querySelector('p').textContent).toBe('Email : 1 envoi accepté, 2 en file d’envoi, 1 déjà traité ou regroupé, 1 non éligible, 1 échec. 2 leads restent sélectionnés. Relancez le même envoi : les réponses incertaines seront rejouées avec le même identifiant, sans double envoi.');
  expect([...dt._triplanSelectedIds]).toEqual(['13','14']);

  requests=[];fail14=false;select([14,15]);
  await choose('send','email:booking_customer');
  expect(requests[0].values.bulk_batch_id).toBe(first[3].bulk_batch_id);
  expect(requests[1].values.bulk_batch_id).not.toBe(first[3].bulk_batch_id);
  expect(feedback().className).toBe('selection-feedback is-success');
});

test('WhatsApp evaluation is offered for group trips and activities only',async()=>{
  responses.resend_lead_whatsapp=()=>({deduplicated:false});
  mount({pipeline:()=>'activity'});
  await choose('send','whatsapp:evaluation_request');
  expect(requests.map(request=>[request.action,request.values.whatsapp_action])).toEqual([['resend_lead_whatsapp','evaluation_request'],['resend_lead_whatsapp','evaluation_request']]);
  expect(feedback().querySelector('p').textContent).toBe('WhatsApp : 2 envois acceptés.');
});

test('trash runs the background job, asks about linked travellers and reports the CRM result',async()=>{
  jest.useFakeTimers();
  let turns=0;
  const job=(done)=>({job_id:'j',operation:'trash',ids:['11','12','13'],total:3,crm_completed:done,crm_finished:done===3,results:[{id:'11',success:true},{id:'12',success:true},{id:'13',success:false,error:{message:'Verrouillé'}}].slice(0,done)});
  responses.queue_lead_trash_job=()=>job(0);
  responses.process_lead_trash_job=()=>job(Math.min(3,turns+=2));
  mount();
  options.confirm.mockResolvedValue('group');
  await choose('more','trash');
  expect(options.confirm.mock.calls[0][0]).toMatchObject({title:'Mettre les leads sélectionnés à la corbeille ?',choices:[{value:'single',label:'La sélection uniquement'},{value:'group',label:'Avec les voyageurs liés',danger:true}]});
  expect(requests[0].action).toBe('queue_lead_trash_job');
  expect(requests[0].values).toMatchObject({operation:'trash',action_scope:'group',lead_ids:'["11","12"]'});
  expect(requests[0].values.job_id).toMatch(/^[a-f0-9]{32}$/);
  expect(feedback().textContent).toBe('Corbeille : 0/3…');
  await jest.advanceTimersByTimeAsync(1600);
  expect(feedback().textContent).toBe('Corbeille : 2/3…');
  await jest.advanceTimersByTimeAsync(1600);
  expect(requests.filter(request=>request.action==='process_lead_trash_job')).toHaveLength(2);
  expect(feedback().querySelector('p').textContent).toBe('2 leads mis à la corbeille. 1 échec. Google Sheets se met à jour en arrière-plan (suivi dans « Mes tâches »).');
  expect([...dt._triplanSelectedIds]).toEqual(['13']);
  expect(options.settled).toHaveBeenCalledWith(['11','12','13']);
});

test('a lost queue receipt reads the same job instead of submitting it again',async()=>{
  jest.useFakeTimers();
  responses.queue_lead_trash_job=()=>{throw new TypeError('Failed to fetch');};
  responses.get_lead_trash_job=values=>({job_id:values.job_id,operation:'restore',ids:['11','12'],total:2,crm_completed:2,crm_finished:true,results:[{id:'11',success:true},{id:'12',success:true}]});
  mount({trash:()=>true});
  document.querySelector('[data-bulk-action="restore"]').click();await settle();
  expect(options.confirm.mock.calls[0][0]).toMatchObject({title:'Restaurer 2 leads ?',message:'Les voyageurs liés à un lead principal sélectionné sont aussi restaurés.'});
  expect(requests.map(request=>request.action)).toEqual(['queue_lead_trash_job','get_lead_trash_job']);
  expect(requests[1].values.job_id).toBe(requests[0].values.job_id);
  expect(requests[0].values.action_scope).toBe('group');
  expect(feedback().querySelector('p').textContent).toBe('2 leads restaurés. Google Sheets se met à jour en arrière-plan (suivi dans « Mes tâches »).');
});

test('Google Sheets recovery is one batch, keeps failures selected and flags an uncertain answer',async()=>{
  jest.useFakeTimers();
  responses.recover_google_sheet_rows=values=>({results:JSON.parse(values.lead_ids).map(id=>id==='12'?{lead_id:12,success:false,message:'Ligne introuvable'}:{lead_id:Number(id),success:true,operation:'recovered',formulas_preserved:2})});
  mount();
  await choose('more','sheets');
  expect(requests).toHaveLength(1);
  expect(requests[0].values).toMatchObject({lead_ids:'["11","12"]'});
  expect(requests[0].settings).toEqual({timeout:150000});
  expect(feedback().querySelector('p').textContent).toBe('Google Sheets : 1 ligne récupérée, 2 cellules avec formule conservées. 1 échec : ce lead reste sélectionné.');
  expect([...dt._triplanSelectedIds]).toEqual(['12']);

  responses.recover_google_sheet_rows=()=>{throw Object.assign(new Error('aborted'),{name:'AbortError'});};
  await choose('more','sheets');
  expect(feedback().querySelector('p').textContent).toBe('Réponse du lot incertaine. Des lignes peuvent déjà avoir été corrigées : vérifiez Google Sheets avant de réessayer.');
  expect([...dt._triplanSelectedIds]).toEqual(['12']);

  requests=[];select(Array.from({length:201},(_,index)=>index+1));
  await choose('more','sheets');
  expect(requests).toEqual([]);
  expect(feedback().textContent).toContain('au maximum 200 leads');
});

test('a report disappears once the selection changes',async()=>{
  responses.change_lead_paied=()=>({});
  responses.change_lead_status=values=>{if(values.lead_id==='12')throw Object.assign(Error('Refusé'),{status:400,code:'invalid'});return {};};
  mount();
  await choose('status','status:confirmed');
  expect(feedback().hidden).toBe(false);
  document.querySelector('#selection-bar span').textContent='1 sélectionné';await settle();
  expect(feedback().hidden).toBe(false);
  select([12,15]);await settle();
  expect(feedback().hidden).toBe(true);
});
