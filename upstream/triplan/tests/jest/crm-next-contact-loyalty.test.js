const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
const wallet=(extra={})=>({contact_id:7,nonce:'n-1',balance:12400,can_add_points:true,can_cancel:true,
  offers:[{cost:5000,label:'Parapente'},{cost:10000,label:'1000 Dhs'}],
  coupons:[{id:91,label:'1000 Dhs',scope:'Voyages de groupe',available:true,auto_use:true,expiry:'15/06/2027',can_cancel:true},
    {id:92,label:'Parapente',scope:'Activité offerte',available:false,auto_use:false,expiry:'01/10/2026',can_cancel:false}],
  events:[{id:1,created_at:'2025-03-02 09:00:00',source:'Réservation',points:18400,reference:'Réservation #1001',expiry:'2027-03-02 09:00:00',cancel:{event_id:'lot:a'}},
    {id:2,created_at:'2026-11-21 08:45:00',source:'Échange de points',points:-10000,reference:'Coupon #91',expiry:'',cancel:{coupon_id:91}},
    {id:3,created_at:'',source:'Débit historique',points:-6000,reference:'',expiry:'',cancel:null}],...extra});
const record=(extra={})=>({id:7,name:'Nadia Test',readOnly:false,wallet:wallet(),...extra});
let host,request,guarded,confirm,notify,changed,openMenu;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';host=document.querySelector('[data-host]');
  request=jest.fn(async(action,values)=>({message:'Fidélité mise à jour.',balance:1,contact:wallet({balance:values.operation==='add_points'?12500:2400})}));
  guarded=jest.fn(async callback=>callback({7:{token:'lease',revision:3}}));
  confirm=jest.fn(async()=>true);window.CrmConfirm={open:confirm};
  openMenu=jest.fn();window.PrototypeRecords={openMenu};
  notify=jest.fn();changed=jest.fn();
  Object.defineProperty(window,'crypto',{value:{randomUUID:jest.fn(()=>'uuid-1')},configurable:true});
  delete window.TriplanNextContactLoyalty;window.eval(read('contact-loyalty.js'));
});
const mount=(value=record(),extra={})=>window.TriplanNextContactLoyalty.mount(host,value,{request,guardedAction:guarded,notify,onWalletChanged:changed,...extra});
const texts=selector=>[...host.querySelectorAll(selector)].map(node=>node.textContent);

test('the card shows the classic wallet: balance, coupons, used ones and the journal newest first (#637)',()=>{
  mount();
  expect(host.hidden).toBe(false);
  expect(host.querySelector('h3').textContent).toBe('Fidélité');
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe((12400).toLocaleString('fr-FR'));
  expect(texts('.loyalty-coupons .loyalty-coupon small')).toEqual(['Voyages de groupe · Valable jusqu’au 15/06/2027']);
  expect(host.querySelector('[data-loyalty-auto="91"]').checked).toBe(true);
  expect(host.querySelector('[data-loyalty-archive] summary').textContent).toBe('Utilisés / expirés 1');
  expect(texts('[data-loyalty-archive] .loyalty-coupon small')).toEqual(['Utilisé, expiré ou annulé · 01/10/2026']);
  expect(host.querySelector('[data-loyalty-auto="92"]')).toBeNull();
  expect(texts('[data-loyalty-journal] article strong')).toEqual(['Échange de points','Réservation','Débit historique']);
  expect(texts('[data-loyalty-journal] article small')).toEqual(['21/11/2026 · Coupon #91','02/03/2025 · Réservation #1001 · Expire le 02/03/2027']);
  expect(texts('[data-loyalty-journal] article b')).toEqual(['−'+(10000).toLocaleString('fr-FR'),'+'+(18400).toLocaleString('fr-FR'),'−'+(6000).toLocaleString('fr-FR')]);
  // Administrators: manual points and the two cancellations, as in the classic panel.
  expect(host.querySelector('[data-loyalty-add]').hidden).toBe(false);
  expect(host.querySelectorAll('[data-loyalty-cancel-event]')).toHaveLength(2);
  expect(host.querySelectorAll('[data-loyalty-cancel-coupon]')).toHaveLength(1);
});

test('no wallet or no access hides the card; a commercial sees no administrator control; few points disable the unlock',()=>{
  const controller=mount(record({wallet:undefined}));
  expect(host.hidden).toBe(true);
  controller.sync(record({wallet:null}));expect(host.hidden).toBe(true);
  controller.sync(record({wallet:wallet({can_add_points:false,can_cancel:false,offers:[],coupons:[{...wallet().coupons[0],can_cancel:false}]})}));
  expect(host.hidden).toBe(false);
  expect(host.querySelector('[data-loyalty-add]').hidden).toBe(true);
  expect(host.querySelector('[data-loyalty-cancel-event],[data-loyalty-cancel-coupon]')).toBeNull();
  const unlock=host.querySelector('.loyalty-summary .button');
  expect(unlock.textContent).toBe('Points insuffisants');expect(unlock.disabled).toBe(true);
  expect(host.querySelector('[data-loyalty-auto="91"]').disabled).toBe(false);
});

test('unlocking asks first, then sends the offer and shows the fresh wallet',async()=>{
  mount();
  host.querySelector('[data-loyalty-unlock]').click();
  expect(openMenu).toHaveBeenCalledWith(host.querySelector('[data-loyalty-unlock]'),[{action:'5000',label:'Parapente · '+(5000).toLocaleString('fr-FR')+' pts',icon:'ticket'},{action:'10000',label:'1000 Dhs · '+(10000).toLocaleString('fr-FR')+' pts',icon:'ticket'}],expect.any(Function),{label:'Coupons à débloquer',heading:'Débloquer un coupon'});
  openMenu.mock.calls[0][2]('10000');await settle();
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Débloquer ce coupon ?',confirmLabel:'Débloquer'}));
  expect(guarded).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenCalledWith('tp_loyalty_manage',{operation:'unlock',contact_id:7,view:'data',offer:10000},{7:{token:'lease',revision:3}},{nonce:'n-1'});
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe((2400).toLocaleString('fr-FR'));
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Coupon débloqué.');
  confirm.mockResolvedValueOnce(false);request.mockClear();
  openMenu.mock.calls[0][2]('5000');await settle();
  expect(request).not.toHaveBeenCalled();
});

test('manual points keep one request id until they are saved, so a retry never adds twice',async()=>{
  mount();
  host.querySelector('[data-loyalty-add]').click();
  const form=()=>host.querySelector('[data-loyalty-credit]');
  expect(document.activeElement).toBe(form().elements.points);
  form().elements.points.value='0';form().requestSubmit();await settle();
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Saisissez un nombre entier de points positif.');
  expect(request).not.toHaveBeenCalled();
  guarded.mockRejectedValueOnce(Object.assign(Error('Réseau indisponible.'),{status:0}));
  form().elements.points.value='100';form().requestSubmit();await settle();
  expect(host.querySelector('[data-loyalty-feedback]').dataset.tone).toBe('error');
  expect(form().elements.points.value).toBe('100');
  form().requestSubmit();await settle();
  expect(request).toHaveBeenLastCalledWith('tp_loyalty_manage',{operation:'add_points',contact_id:7,view:'data',points:'100',request_id:'uuid-1'},expect.anything(),{nonce:'n-1'});
  expect(window.crypto.randomUUID).toHaveBeenCalledTimes(1);
  expect(form()).toBeNull();
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Points ajoutés.');
});

test('the automatic use switch saves at once and comes back when the server refuses',async()=>{
  mount();
  const toggle=host.querySelector('[data-loyalty-auto="91"]');
  guarded.mockRejectedValueOnce(Object.assign(Error('Ce coupon n’est plus disponible.'),{status:422}));
  toggle.checked=false;toggle.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(request).not.toHaveBeenCalled();
  expect(host.querySelector('[data-loyalty-auto="91"]').checked).toBe(true);
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Ce coupon n’est plus disponible.');
  request.mockResolvedValueOnce({contact:wallet({coupons:[{...wallet().coupons[0],auto_use:false},wallet().coupons[1]]})});
  host.querySelector('[data-loyalty-auto="91"]').checked=false;host.querySelector('[data-loyalty-auto="91"]').dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(request).toHaveBeenCalledWith('tp_loyalty_manage',{operation:'auto',contact_id:7,view:'data',coupon_id:91,enabled:'0'},expect.anything(),{nonce:'n-1'});
  expect(host.querySelector('[data-loyalty-auto="91"]').checked).toBe(false);
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Utilisation automatique désactivée.');
});

test('administrator cancellations need a reason; a coupon unlock in the journal cancels the unlock',async()=>{
  let content,canConfirm;
  confirm.mockImplementation(async spec=>{content=spec.content;canConfirm=spec.canConfirm;const input=content.querySelector('textarea');expect(canConfirm()).toBe(false);input.value='  Erreur de saisie  ';return canConfirm();});
  mount();
  host.querySelector('[data-loyalty-cancel-event="1"]').click();await settle();
  expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Annuler la transaction de points',confirmLabel:'Confirmer l’annulation',danger:true,
    details:[{label:'Transaction',value:'Réservation · +'+(18400).toLocaleString('fr-FR')+' pts · 02/03/2025'}]}));
  expect(content.querySelector('textarea').maxLength).toBe(300);
  expect(request).toHaveBeenLastCalledWith('tp_loyalty_manage',{operation:'cancel_points',contact_id:7,view:'data',event_id:'lot:a',reason:'Erreur de saisie'},expect.anything(),{nonce:'n-1'});
  host.querySelector('[data-loyalty-cancel-event="2"]').click();await settle();
  expect(request).toHaveBeenLastCalledWith('tp_loyalty_manage',{operation:'cancel_unlock',contact_id:7,view:'data',coupon_id:91,reason:'Erreur de saisie'},expect.anything(),{nonce:'n-1'});
  host.querySelector('[data-loyalty-cancel-coupon="91"]').click();await settle();
  expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Annuler le déblocage du coupon',details:[{label:'Coupon',value:'1000 Dhs'}]}));
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Déblocage annulé. Les points sont restitués.');
  confirm.mockResolvedValueOnce(false);request.mockClear();
  host.querySelector('[data-loyalty-cancel-coupon="91"]').click();await settle();
  expect(request).not.toHaveBeenCalled();
});

test('a read-only record disables every write; the journal search filters rows; a re-read keeps the wallet',()=>{
  const controller=mount(record({readOnly:true}));
  expect(host.querySelector('.field-hint').textContent).toBe('Reprenez la main sur cette fiche pour modifier la fidélité.');
  expect([...host.querySelectorAll('[data-loyalty-add],[data-loyalty-unlock],[data-loyalty-auto],[data-loyalty-cancel-event],[data-loyalty-cancel-coupon]')].every(node=>node.disabled)).toBe(true);
  const search=host.querySelector('[data-loyalty-search]');
  search.value='coupon #91';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect([...host.querySelectorAll('[data-loyalty-entry]')].filter(row=>!row.hidden).map(row=>row.querySelector('strong').textContent)).toEqual(['Échange de points']);
  search.value='zzz';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect(host.querySelector('[data-loyalty-no-match]').hidden).toBe(false);
  // The classic journal sorts by column: the same orders are offered.
  search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
  const sort=host.querySelector('[data-loyalty-sort]');
  expect([...sort.options].map(option=>option.textContent)).toEqual(['Plus récentes','Plus anciennes','Points décroissants','Points croissants','Expiration proche']);
  const order=value=>{const node=host.querySelector('[data-loyalty-sort]');node.focus();node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));return [...host.querySelectorAll('[data-loyalty-entry] b')].map(node=>node.textContent);};
  expect(order('oldest')).toEqual(['+'+(18400).toLocaleString('fr-FR'),'−'+(10000).toLocaleString('fr-FR'),'−'+(6000).toLocaleString('fr-FR')]);
  expect(order('points-asc')).toEqual(['−'+(10000).toLocaleString('fr-FR'),'−'+(6000).toLocaleString('fr-FR'),'+'+(18400).toLocaleString('fr-FR')]);
  expect(order('expiry')[0]).toBe('+'+(18400).toLocaleString('fr-FR'));
  expect(document.activeElement).toBe(host.querySelector('[data-loyalty-sort]'));
  host.querySelector('[data-loyalty-search]').value='zzz';host.querySelector('[data-loyalty-search]').dispatchEvent(new Event('input',{bubbles:true}));
  controller.sync(record({wallet:undefined,readOnly:false}));
  expect(host.hidden).toBe(false);
  expect(host.querySelector('[data-loyalty-search]').value).toBe('zzz');
  expect(host.querySelector('[data-loyalty-no-match]').hidden).toBe(false);
  controller.sync(record({wallet:wallet({balance:3,coupons:[{...wallet().coupons[0],label:'<img src=x>'}]})}));
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe('3');
  expect(host.querySelector('.loyalty-coupons strong').innerHTML).toBe('&lt;img src=x&gt;');
  expect(controller.hasDraft()).toBe(false);
});

test('a history read older than the wallet a write returned is ignored (#637, found on staging)',async()=>{
  request.mockResolvedValueOnce({contact:wallet({balance:0,read_at:20})});
  const controller=mount(record({wallet:wallet({read_at:10})}));
  host.querySelector('[data-loyalty-unlock]').click();openMenu.mock.calls[0][2]('5000');await settle();
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe('0');
  // The heartbeat's history read started before the write and answers after it.
  controller.sync(record({wallet:wallet({read_at:15})}));
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe('0');
  controller.sync(record({wallet:wallet({balance:7,read_at:25})}));
  expect(host.querySelector('.loyalty-summary strong').textContent).toBe('7');
  controller.sync(record({wallet:null}));
  expect(host.hidden).toBe(true);
});

test('a write saved but not re-read asks the history for the wallet again',async()=>{
  mount();
  guarded.mockRejectedValueOnce(Object.assign(Error('Action enregistrée. Actualisez la fiche avant de poursuivre.'),{saved:true}));
  host.querySelector('[data-loyalty-unlock]').click();openMenu.mock.calls[0][2]('5000');await settle();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-loyalty-feedback]').textContent).toBe('Action enregistrée. Actualisez la fiche avant de poursuivre.');
});
