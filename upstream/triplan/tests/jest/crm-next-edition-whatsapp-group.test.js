const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const claims={91:{token:'lease',revision:4}};
const people=()=>[
  {id:501,name:'Amal Test',label:'Lien cliqué · adhésion présumée',ok:true,state:'clicked',error:'',clicked_at:1795000000,can_confirm:true,
    invitation:{can_send:false,token:'tok-501',label:'Envoyer le lien',reason:'Lien déjà cliqué ou présence confirmée.',warning:'Ce message sera envoyé uniquement au numéro de ce lead.'}},
  {id:502,name:'Badr Test',label:'À inviter',ok:false,state:'missing',error:'',clicked_at:0,can_confirm:true,
    invitation:{can_send:true,token:'tok-502',label:'Envoyer le lien',reason:'',warning:'Ce message sera envoyé uniquement au numéro de ce lead.'}},
  {id:503,name:'Chama Test',label:'À inviter',ok:false,state:'missing',error:'Téléphone manquant ou invalide.',clicked_at:0,can_confirm:false,
    invitation:{can_send:false,token:'',label:'Envoyer le lien',reason:'Téléphone manquant ou invalide.',warning:''}},
];
const group=(extra={})=>({manual_mode:true,kind:'edition',id:91,
  status:{manual_mode:true,state:'ready',ok:true,label:'Lien du groupe enregistré',error:''},
  organiser:{id:3,name:'Salma Test',choices:[{id:3,name:'Salma Test'},{id:4,name:'Karim Test'}],can_manage:true},
  sales:{value:0,id:5,name:'Nadia Test',choices:[{id:5,name:'Nadia Test'}],inherited:true,can_manage:true,reason:''},
  overview:{manual_mode:true,active:true,ready:true,link:'https://chat.whatsapp.com/TestGroup123',version:'v-1',token:'aud-1',
    late_invitations:{started:false,enabled:false},
    customer:{counts:{total:3,accepted:1,pending:0,errors:1,clicked:1,confirmed:0,follow_up:2},phones:2,approved:true,people:people()}},
  can_manage_leads:true,can_link:true,can_retry:false,
  logs:{rows:[{id:12,created_at:'01/12/2026 10:00:00',operation:'save_link',state:'done',actor:'Salma Test',http_code:0,duration_ms:0,detail:''}],has_more:true,before:12},...extra});
const record=(extra={})=>({id:91,canManage:true,trashed:false,readOnly:false,revisions:{91:4},...extra});
let host,request,guarded,confirm,menu,copied;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  request=jest.fn(async(action,values)=>action==='triplan_wa_group_read'?(values.operation==='copy'?{message:'Bonjour Badr'}:values.before?{...group(),logs:{rows:[{id:7,created_at:'30/11/2026 09:00:00',operation:'invite_customer',state:'queued',actor:'Automatisation',http_code:200,duration_ms:312,detail:'Meta'}],has_more:false,before:7}}:group()):group());
  guarded=jest.fn(async callback=>callback(claims));
  confirm=jest.fn(async()=>true);window.CrmConfirm={open:confirm};
  menu=jest.fn();window.PrototypeRecords={openMenu:menu};
  copied=jest.fn(async()=>{});window.PrototypeCopy={write:copied};
  delete window.TriplanNextEditionWhatsApp;window.eval(read('vendor/segments.js'));window.PrototypeSegments=window.TriplanSegments;
  window.eval(read('edition-whatsapp-group.js'));
});
const mount=(extra={},options={})=>window.TriplanNextEditionWhatsApp.mount(host,record(extra),{request,guardedAction:guarded,...options});
const action=(name,lead)=>host.querySelector('[data-ewa-action="'+name+'"]'+(lead?'[data-ewa-lead="'+lead+'"]':''));
const openPeople=()=>{const node=host.querySelector('[data-ewa-disclosure="people"]');node.open=true;node.dispatchEvent(new Event('toggle'));};

test('the edition block reads the manual group and shows every production report (#639)',async()=>{
  mount();expect(host.querySelector('.edition-pool-loading')).not.toBeNull();await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:91},undefined);
  expect(host.querySelector('.edition-wa-link').textContent).toBe('https://chat.whatsapp.com/TestGroup123');expect(host.querySelector('.card-heading .wa-group-state')).toBeNull();
  expect(host.querySelector('a[aria-label="Ouvrir le groupe WhatsApp"]').href).toBe('https://chat.whatsapp.com/TestGroup123');
  expect(host.querySelector('[data-action="edition-whatsapp"]')).not.toBeNull();
  expect(action('organiser').textContent).toBe('Salma Test');expect(action('sales').textContent).toBe('Automatique si un seul commercial');
  expect(host.textContent).toContain('Affectation automatique : Nadia Test.');
  expect(host.textContent).toContain('invitez l’équipe, attribuez ses droits administrateur');
  expect(host.querySelector('.edition-wa-metric').textContent).toBe('1 / 3invitations acceptées par Meta');
  expect(host.textContent).toContain('2 numéro(s) distinct(s). Les invitations déjà acceptées ne sont pas renvoyées.');
  expect(host.textContent).toContain('Le premier envoi groupé active les invitations automatiques');
  expect(action('invite-all').disabled).toBe(false);
  expect([...host.querySelectorAll('.edition-wa-panel')[1].querySelectorAll('li')].map(node=>node.textContent)).toEqual(['1 lien(s) cliqué(s)','0 présence(s) confirmée(s)','2 à relancer']);
  // The follow-up view lists only travelers still to check, with their lead link and actions.
  expect([...host.querySelectorAll('.edition-wa-person [data-lead]')].map(node=>node.dataset.lead)).toEqual(['502','503']);
  expect(action('joined',503).disabled).toBe(true);expect(action('invite',503).title).toBe('Téléphone manquant ou invalide.');
  expect(host.querySelector('.edition-wa-error').textContent).toBe('Téléphone manquant ou invalide.');
  openPeople();host.querySelector('[data-ewa-filter="all"]').click();
  expect([...host.querySelectorAll('.edition-wa-person [data-lead]')].map(node=>node.dataset.lead)).toEqual(['501','502','503']);
  expect(host.querySelector('[data-ewa-disclosure="people"]').open).toBe(true);
  expect(action('invite',501).disabled).toBe(true);expect(action('invite',502).getAttribute('aria-label')).toBe('Envoyer le lien à Badr Test');
  expect(host.querySelectorAll('.edition-wa-log tbody tr')).toHaveLength(1);expect(host.querySelector('.edition-wa-log td:nth-child(3)').textContent).toBe('Terminé');
});

test('the bulk invitation confirms its recipients and writes under the edition lease',async()=>{
  const onChange=jest.fn();mount({}, {onChange});await settle();
  confirm.mockResolvedValueOnce(false);action('invite-all').click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Envoyer les invitations WhatsApp à 2 numéro(s) de clients confirmés et payés ?',confirmLabel:'Envoyer les invitations'}));
  expect(guarded).not.toHaveBeenCalled();
  action('invite-all').click();await settle();
  expect(guarded).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenCalledWith('triplan_wa_group_action',{record_id:91,operation:'invite_customer',expected:'aud-1'},claims);
  expect(host.querySelector('[data-ewa-feedback]').textContent).toBe('Demande enregistrée. Les invitations non encore traitées seront envoyées via Meta.');
  expect(onChange).toHaveBeenCalled();
});

test('per-traveler actions use the lead record, borrow an open lead lease and reload the report',async()=>{
  const leadAction=jest.fn((lead,send)=>send({[lead]:{token:'lead-lease',revision:2}}));
  mount({}, {leadAction});await settle();request.mockClear();
  action('joined',502).click();await settle();
  expect(leadAction).toHaveBeenCalledWith(502,expect.any(Function));
  expect(request).toHaveBeenCalledWith('triplan_wa_group_action',{record_id:502,operation:'joined',expected:'v-1'},{502:{token:'lead-lease',revision:2}});
  expect(request).toHaveBeenLastCalledWith('triplan_wa_group_read',{record_id:91},undefined);expect(guarded).not.toHaveBeenCalled();
  expect(host.querySelector('[data-ewa-feedback]').textContent).toBe('Présence mise à jour.');
  request.mockClear();action('invite',502).click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Envoyer le lien à Badr Test (#502) ?',message:'Ce message sera envoyé uniquement au numéro de ce lead.'}));
  expect(request).toHaveBeenCalledWith('triplan_wa_group_action',{record_id:502,operation:'invite_customer',expected:'tok-502'},{502:{token:'lead-lease',revision:2}});
});

test('without an open lead tab a traveler write is sent without claims',async()=>{
  mount();await settle();request.mockClear();
  action('absent',502).click();await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_action',{record_id:502,operation:'absent',expected:'v-1'},undefined);
});

test('organiser and sales owner change through the shared menu with their expected values',async()=>{
  mount();await settle();
  action('organiser').click();
  const [trigger,items,choose,settings]=menu.mock.calls[0];
  expect(trigger).toBe(action('organiser'));expect(items.map(item=>[item.action,item.icon])).toEqual([['3','check'],['4','user']]);expect(settings.label).toBe('Organisateur de l’édition');
  choose('3');await settle();expect(guarded).not.toHaveBeenCalled();
  choose('4');await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_organiser',{record_id:91,organiser_id:'4',expected:3},claims);
  expect(host.querySelector('[data-ewa-feedback]').textContent).toBe('Organisateur enregistré.');
  action('sales').click();const sales=menu.mock.calls[1];
  expect(sales[1][0]).toEqual(expect.objectContaining({action:'0',label:'Automatique si un seul commercial',icon:'check'}));
  sales[2]('5');await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_sales',{record_id:91,user_id:'5',expected:0},claims);
});

test('read-only, organiser-only and missing-link states expose no unauthorized write',async()=>{
  mount({readOnly:true});await settle();
  expect([...host.querySelectorAll('[data-ewa-action]:not([data-ewa-action="copy"]):not([data-ewa-action="more"])')].every(node=>node.disabled)).toBe(true);
  expect(host.querySelector('[data-action="edition-whatsapp"]')).toBeNull();
  host.replaceChildren();request.mockResolvedValue(group({can_manage_leads:false,can_link:true,organiser:{...group().organiser,can_manage:false}}));
  mount();await settle();
  expect(host.querySelector('.edition-wa-person-actions')).toBeNull();expect(action('invite-all').disabled).toBe(true);
  expect(host.textContent).toContain('Envoi réservé aux commerciaux et administrateurs.');expect(action('organiser').disabled).toBe(true);
  host.replaceChildren();request.mockResolvedValue(group({status:{state:'missing',ok:false,label:'Lien du groupe à renseigner'},overview:{...group().overview,ready:false,link:'',version:''}}));
  mount();await settle();
  expect(host.querySelector('.edition-wa-facts .wa-group-state').textContent).toBe('Lien du groupe à renseigner');expect(host.querySelector('.edition-wa-facts .wa-group-state').dataset.tone).toBe('waiting');expect(host.querySelector('a[aria-label="Ouvrir le groupe WhatsApp"]')).toBeNull();
  expect(action('invite-all').disabled).toBe(true);expect(host.textContent).toContain('Enregistrez d’abord le lien du groupe.');expect(action('copy',502)).toBeNull();
});

test('journal paging appends older calls and a heartbeat refresh keeps them',async()=>{
  const controller=mount();await settle();
  action('more').click();await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:91,before:12},undefined);
  expect([...host.querySelectorAll('.edition-wa-log tbody tr td:first-child')].map(node=>node.textContent)).toEqual(['01/12/2026 10:00:00','30/11/2026 09:00:00']);
  expect(action('more')).toBeNull();
  await controller.refresh();await settle();
  expect(host.querySelectorAll('.edition-wa-log tbody tr')).toHaveLength(2);expect(action('more')).toBeNull();
});

test('message copy reads the lead message and uses the shared copy feedback',async()=>{
  mount();await settle();
  action('copy',502).click();await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:502,operation:'copy'},undefined);
  expect(copied).toHaveBeenCalledWith(action('copy',502),'Bonjour Badr');
  expect(host.querySelector('[data-ewa-feedback]').textContent).toBe('Message copié. Collez-le dans la conversation WhatsApp du client.');
  copied.mockRejectedValueOnce(Object.assign(Error('denied'),{name:'NotAllowedError'}));action('copy',502).click();await settle();
  expect(host.querySelector('[data-ewa-feedback]').textContent).toContain('Copie refusée par le navigateur');
});

test('a failed read offers a retry and an uncertain write reloads the report',async()=>{
  request.mockRejectedValueOnce(Error('Accès refusé.'));mount();await settle();
  expect(host.querySelector('[role="alert"]').textContent).toBe('Accès refusé.');
  action('retry').click();await settle();expect(host.querySelector('.edition-wa-metric')).not.toBeNull();
  guarded.mockRejectedValueOnce(Object.assign(Error('L’enregistrement n’a pas pu être confirmé.'),{saved:true}));request.mockClear();
  action('organiser').click();menu.mock.calls.at(-1)[2]('4');await settle();
  expect(host.querySelector('[data-ewa-feedback]').dataset.tone).toBe('error');
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:91},undefined);
});

test('the block stays hidden and silent for readers without edition rights',async()=>{
  mount({canManage:false});await settle();
  expect(host.hidden).toBe(true);expect(request).not.toHaveBeenCalled();
});

test('a record revision change refreshes the report quietly',async()=>{
  const controller=mount();await settle();request.mockClear();
  controller.sync(record({revisions:{91:4}}));await settle();expect(request).not.toHaveBeenCalled();
  controller.sync(record({revisions:{91:5}}));await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:91},undefined);
  expect(host.querySelector('.edition-pool-loading')).toBeNull();
});
