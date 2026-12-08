const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const status={manual_mode:true,state:'missing',label:'À inviter',ok:false,error:'',confirmed_at:0};
const group=(extra={})=>({manual_mode:true,kind:'lead',id:42,edition_id:9,status,group_version:'v-1',can_confirm:true,can_copy:true,can_retry:false,
  sales:{value:0,id:5,name:'Nadia Test',choices:[{id:5,name:'Nadia Test'},{id:6,name:'Omar Test'}],inherited:true,can_manage:true,reason:''},
  invitation:{can_send:true,token:'tok-1',label:'Envoyer le lien',reason:'',warning:'Ce message sera envoyé uniquement au numéro de ce lead.'},...extra});
const record=(extra={})=>({id:42,pipeline:'group',trashed:false,readOnly:false,...extra});
let host,request,guarded,confirm,menu;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={canManageRecords:true};
  request=jest.fn(async action=>action==='triplan_wa_group_read'?group():{});
  guarded=jest.fn(async callback=>callback({42:{token:'lease',revision:3}}));
  confirm=jest.fn(async()=>true);window.CrmConfirm={open:confirm};
  menu=jest.fn();window.PrototypeRecords={openMenu:menu};
  delete window.TriplanNextWhatsAppGroup;delete window.TriplanNextLeadCoupon;
  window.eval(read('lead-whatsapp-group.js'));window.eval(read('lead-coupon.js'));
});

test('the WhatsApp group block reads the lead status and offers the classic actions (#632)',async()=>{
  window.TriplanNextWhatsAppGroup.mount(host,record(),{request,guardedAction:guarded});
  expect(host.textContent).toContain('Chargement du groupe…');
  await settle();
  expect(request).toHaveBeenCalledWith('triplan_wa_group_read',{record_id:42},undefined);
  expect(host.querySelector('.wa-group-state').textContent).toBe('À inviter');
  expect(host.querySelector('.wa-group-state').dataset.tone).toBe('waiting');
  expect(host.querySelector('[data-wa-action="sales"]').textContent).toBe('Hériter de l’édition');
  expect(host.textContent).toContain('Affectation automatique : Nadia Test.');
  expect([...host.querySelectorAll('.wa-group-actions button')].map(button=>[button.dataset.waAction,button.disabled])).toEqual([['invite',false],['joined',false],['absent',false],['copy',false]]);
});

test('presence and sales writes carry the record lease and refresh the record',async()=>{
  const onChange=jest.fn();
  window.TriplanNextWhatsAppGroup.mount(host,record(),{request,guardedAction:guarded,onChange});await settle();
  request.mockResolvedValueOnce(group({status:{...status,state:'joined',label:'Présence confirmée manuellement',ok:true}}));
  host.querySelector('[data-wa-action="joined"]').click();await settle();
  expect(guarded).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenLastCalledWith('triplan_wa_group_action',{record_id:42,operation:'joined',expected:'v-1'},{42:{token:'lease',revision:3}});
  expect(host.querySelector('.wa-group-state').dataset.tone).toBe('success');
  expect(host.querySelector('[data-wa-feedback]').textContent).toBe('Présence confirmée.');
  expect(onChange).toHaveBeenCalled();

  host.querySelector('[data-wa-action="sales"]').click();
  const [trigger,items,choose,settings]=menu.mock.calls[0];
  expect(trigger.dataset.waAction).toBe('sales');expect(settings.heading).toBe('Commercial responsable');
  expect(items.map(item=>[item.action,item.label,item.icon])).toEqual([['0','Hériter de l’édition','check'],['5','Nadia Test','user'],['6','Omar Test','user']]);
  choose('0');await settle();expect(guarded).toHaveBeenCalledTimes(1);
  choose('6');await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_wa_group_sales',{record_id:42,user_id:'6',expected:0},{42:{token:'lease',revision:3}});
});

test('the invitation asks for confirmation and sends only the server token',async()=>{
  window.TriplanNextWhatsAppGroup.mount(host,record(),{request,guardedAction:guarded});await settle();
  confirm.mockResolvedValueOnce(false);
  host.querySelector('[data-wa-action="invite"]').click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Envoyer le lien à ce lead (#42) ?',message:'Ce message sera envoyé uniquement au numéro de ce lead.'}));
  expect(guarded).not.toHaveBeenCalled();
  host.querySelector('[data-wa-action="invite"]').click();await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_wa_group_action',{record_id:42,operation:'invite_customer',expected:'tok-1'},{42:{token:'lease',revision:3}});
});

test('a read-only record keeps reading and copying but cannot write; errors stay escaped',async()=>{
  const clipboard=navigator.clipboard;clipboard.writeText=jest.fn(async()=>{});
  request.mockImplementation(async(action,values)=>values.operation==='copy'?{message:'Bonjour, voici le lien'}:group({status:{...status,error:'<img src=x onerror=alert(1)> Téléphone manquant'},invitation:{...group().invitation,can_send:false,reason:'Téléphone manquant ou invalide.'}}));
  window.TriplanNextWhatsAppGroup.mount(host,record({readOnly:true}),{request,guardedAction:guarded});await settle();
  expect(host.querySelector('img')).toBeNull();expect(host.textContent).toContain('Téléphone manquant ou invalide.');
  expect([...host.querySelectorAll('[data-wa-action]')].filter(button=>button.disabled).map(button=>button.dataset.waAction)).toEqual(['sales','invite','joined','absent']);
  host.querySelector('[data-wa-action="copy"]').click();await settle();
  expect(request).toHaveBeenLastCalledWith('triplan_wa_group_read',{record_id:42,operation:'copy'},undefined);
  expect(clipboard.writeText).toHaveBeenCalledWith('Bonjour, voici le lien');
  expect(host.querySelector('[data-wa-feedback]').textContent).toContain('Message copié');
  expect(guarded).not.toHaveBeenCalled();
});

test('a failed read offers a retry; other pipelines and users without lead rights read nothing',async()=>{
  request.mockRejectedValueOnce(Error('Accès refusé.'));
  window.TriplanNextWhatsAppGroup.mount(host,record(),{request,guardedAction:guarded});await settle();
  expect(host.querySelector('[role="alert"]').textContent).toBe('Accès refusé.');
  host.querySelector('[data-wa-action="retry"]').click();await settle();
  expect(host.querySelector('.wa-group-state').textContent).toBe('À inviter');

  request.mockClear();const other=document.createElement('section');document.body.append(other);
  window.TriplanNextWhatsAppGroup.mount(other,record({pipeline:'activity'}),{request});await settle();
  expect(other.hidden).toBe(true);
  window.TriplanNextConfig.canManageRecords=false;
  window.TriplanNextWhatsAppGroup.mount(document.body.appendChild(document.createElement('section')),record(),{request});await settle();
  expect(request).not.toHaveBeenCalled();
});

const loyalty=(extra={})=>({contactId:901,nonce:'loyalty-nonce',canApply:true,coupons:[{id:77,label:'100 Dhs'}],applied:null,...extra});

test('the coupon block applies one activated coupon through the classic endpoint after confirmation',async()=>{
  const settings=[];request=jest.fn(async(...args)=>{settings.push(args[3]);return {message:'Fidélité mise à jour.'};});
  window.TriplanNextLeadCoupon.mount(host,record({loyalty:loyalty()}),{request,guardedAction:guarded});
  expect(host.textContent).toContain('Aucun coupon utilisé sur cette réservation.');
  host.querySelector('[data-coupon-apply]').click();await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Appliquer ce coupon ?',confirmLabel:'Appliquer'}));
  expect(confirm.mock.calls[0][0].message).toContain('100 Dhs sur la réservation #42');
  expect(guarded).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenCalledWith('tp_loyalty_manage',{operation:'apply',contact_id:901,lead_id:42,coupon_id:77},{42:{token:'lease',revision:3}},{nonce:'loyalty-nonce'});
  expect(host.querySelector('[data-coupon-feedback]').textContent).toBe('Coupon appliqué. Le CA a été recalculé.');
});

test('several coupons open a menu; a used coupon shows the server amounts; read-only and other pipelines stay inert',async()=>{
  const view=window.TriplanNextLeadCoupon.mount(host,record({loyalty:loyalty({coupons:[{id:77,label:'100 Dhs'},{id:78,label:'Parapente'}]})}),{request,guardedAction:guarded});
  host.querySelector('[data-coupon-choose]').click();
  expect(menu.mock.calls[0][1].map(item=>[item.action,item.label])).toEqual([['77','100 Dhs'],['78','Parapente']]);
  view.sync(record({readOnly:true,loyalty:loyalty({coupons:[{id:77,label:'100 Dhs'},{id:78,label:'Parapente'}]})}));
  expect(host.querySelector('[data-coupon-choose]').disabled).toBe(true);
  view.sync(record({loyalty:loyalty({canApply:false,coupons:[],applied:{label:'100 Dhs',redeemedAt:'2026-11-20 14:05:00',gross:1290,discount:100,total:1190,points:{before:1290,after:1190}}})}));
  expect(host.querySelector('[data-coupon-count]').textContent).toBe('1 coupon utilisé');
  expect(host.textContent).toContain('Utilisé le 20/11/2026 à 14:05');
  expect(host.textContent).toContain('Points d’évaluation : 1290 → 1190 pts');
  expect([...host.querySelectorAll('.coupon-amounts dt')].map(node=>node.textContent)).toEqual(['Avant coupon','Remise fidélité','CA après coupon']);
  expect(host.querySelector('[data-coupon-apply],[data-coupon-choose]')).toBeNull();
  view.sync(record({pipeline:'product',loyalty:loyalty()}));expect(host.hidden).toBe(true);
  view.sync(record({loyalty:null}));expect(host.hidden).toBe(true);
});
