const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next/payments.js'), 'utf8');
const response = (data, revisions = {}) => ({ok:true,status:200,headers:{get:()=>JSON.stringify(revisions)},json:async()=>({success:true,data})});
const failure = (status, message) => ({ok:false,status,json:async()=>({success:false,data:{message}})});
const claims = {42:{token:'test-token',revision:6}};
const payment = (extra={}) => ({net_amount:500,transactions:[],totals_by_target:[],bank_transfer:{upload:{can_upload:false}},...extra});
const record = (extra={}) => ({id:42,familySize:2,serverPayment:payment(),...extra});
const context = (extra={}) => ({lead_id:42,configuration_error:'',has_related_leads:true,charges:[{id:'test-charge',currency:'MAD',blocked:false,duplicate_capture:false,requests:[],leads:[{lead_id:42,name:'Test Current',available:300,selectable:true,current:true},{lead_id:43,name:'Test Related',available:200,selectable:true,current:false}]}],...extra});
const panel = (extra={}) => ({context:context(),lead:{id:42},payment:payment(),affected_lead_ids:[42,43],request_registered:false,...extra});
let host, transport, controller, confirm, guardedAction;
const settle = async () => { for(let i=0;i<30;i++)await Promise.resolve(); };
const find = selector => host.querySelector(selector)||document.querySelector('.next-payment-entry')?.querySelector(selector)||null;
const click = async action => { const node=find('[data-pay-action="'+action+'"]');expect(node).not.toBeNull();node.click();await settle(); };
const input = (field,value) => {const node=find('[data-pay-field="'+field+'"]');expect(node).not.toBeNull();if(node.type==='checkbox')node.checked=value;else node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
const submit = async kind => {find('[data-pay-form="'+kind+'"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();};
const body = index => transport.mock.calls[index][1].body;
const mount = (lead=record(), options={}) => {controller=window.TriplanNextPayments.mount(host,lead,{guardedAction,confirm,...options});return controller;};
const manualDraft = async (direction='incoming') => {await click(direction);input('amount','125,50');input('method','test_cash');input('target','test_account');input('note','Test payment note');};

beforeEach(()=>{
  sessionStorage.clear();document.body.innerHTML='<div id="payment-host"></div>';host=document.querySelector('#payment-host');
  transport=jest.fn();window.fetch=transport;
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'test-payment-nonce',user:{id:7},finance:{methods:[{slug:'test_cash',label:'Test cash method',enabled:true},{slug:'disabled',label:'Disabled method',enabled:false}],targets:[{slug:'test_account',label:'Test destination',enabled:true}]}};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  window.PrototypeCopy={write:jest.fn().mockResolvedValue(undefined)};
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  confirm=jest.fn().mockResolvedValue(true);guardedAction=jest.fn(task=>task(claims));
  window.eval(source);
});
afterEach(()=>{controller?.destroy();controller=null;delete window.TriplanNextPayments;delete window.TriplanNextFormat;delete window.PrototypeControls;delete window.PrototypeCopy;delete window.PrototypeRecordActions;jest.useRealTimers();});

test('renders authoritative totals and configured labels, escapes values, and gates deletion per transaction',()=>{
  mount(record({serverPayment:payment({net_amount:null,totals_by_target:[{slug:'test_account',label:'Test <account>',amount:19.3}],transactions:[{id:1,amount:19.3,provider:'crm_manual',payment_method:'test_cash',target_account:'test_account',can_delete:true,note:'<img src=x onerror=alert(1)>',transaction_ref:'test-reference',status:'recorded'},{id:2,amount:-10,provider:'payzone_refund',can_delete:false}],bank_transfer:{proof_attachment_id:3,proof_url:'javascript:alert(1)',status:'approved',upload:{can_upload:false}}})}));
  expect(find('.payment-net strong').textContent).toBe('—');
  expect(host.textContent).toContain('Test <account>');expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toContain('Test cash method');expect(host.textContent).toContain('Test destination');
  expect(host.querySelectorAll('[data-pay-action="remove"]')).toHaveLength(1);
  expect(host.querySelector('a[href^="javascript"]')).toBeNull();expect(transport).not.toHaveBeenCalled();
});

test('manual receipt carries exact amount, configured method/destination, claims, stable request ID and server revisions',async()=>{
  transport.mockResolvedValue(response({transaction_id:91,transaction_replay:false,payment:payment({net_amount:625.5}),lead:{id:42},message:'Test receipt'}, {42:7}));
  mount();await manualDraft();input('sendMail',true);await submit('manual');
  expect(transport).toHaveBeenCalledTimes(1);
  expect(Object.fromEntries(body(0))).toEqual(expect.objectContaining({action:'record_lead_payment_transaction',nonce:'test-payment-nonce',lead_id:'42',amount:'125.50',payment_method:'test_cash',target_account:'test_account',direction:'in',send_mail:'1',note:'Test payment note',_crm_presence:JSON.stringify(claims)}));
  expect(body(0).get('request_id')).toMatch(/^[a-z0-9-]{16,96}$/);
  expect(confirm.mock.calls[0][0].details).toContainEqual({label:'Destination',value:'Test destination'});
  expect(find('.payment-net').textContent).toContain('625,50');expect(controller.hasDraft()).toBe(false);expect(sessionStorage.length).toBe(0);
  expect(await guardedAction.mock.results[0].value).toEqual(expect.objectContaining({revisions:{42:7}}));
  expect(transport.mock.calls[0][0]).toBe('http://localhost/wp-admin/admin-ajax.php');
});

test('an unknown manual outcome persists an immutable payload across remount and retries that same request only',async()=>{
  transport.mockRejectedValueOnce(new TypeError('connection lost'));
  mount();await manualDraft('outgoing');await submit('manual');
  const first=Object.fromEntries(body(0));expect(controller.hasDraft()).toBe(true);expect(sessionStorage.length).toBe(1);
  expect(confirm.mock.calls[0][0].message).toContain('ne renvoie pas d’argent');
  controller.destroy();host.innerHTML='';mount();expect(transport).toHaveBeenCalledTimes(1);
  transport.mockResolvedValueOnce(response({transaction_id:92,transaction_replay:true,payment:payment({net_amount:374.5}),lead:{id:42},message:'Replay'}));
  await click('retry');expect(Object.fromEntries(body(1))).toEqual(first);expect(sessionStorage.length).toBe(0);expect(controller.hasDraft()).toBe(false);
});

test('preflight rejection and explicit validation failure keep editable drafts without fabricating a receipt',async()=>{
  guardedAction.mockRejectedValueOnce(new Error('Takeover required'));mount();await manualDraft();await submit('manual');
  expect(transport).not.toHaveBeenCalled();expect(sessionStorage.length).toBe(0);expect(controller.hasDraft()).toBe(true);
  expect(find('[role="alert"]').textContent).toContain('Takeover required');
  guardedAction.mockImplementation(task=>task(claims));transport.mockResolvedValueOnce(failure(400,'Invalid target'));
  await submit('manual');expect(sessionStorage.length).toBe(0);expect(find('[data-pay-field="amount"]').value).toBe('125,50');
  expect(find('[data-pay-field="amount"]').disabled).toBe(false);expect(find('[role="alert"]').textContent).toContain('Invalid target');
});

test('an incomplete HTTP success stays uncertain and cannot become a second new payment',async()=>{
  transport.mockResolvedValueOnce(response({}));mount();await manualDraft();await submit('manual');
  expect(controller.hasDraft()).toBe(true);expect(sessionStorage.length).toBe(1);
  expect(find('[data-pay-action="incoming"]').disabled).toBe(true);expect(find('[role="alert"]').textContent).toContain('résultat complet');
});

test('success followed by a failed workspace refresh clears retry identity and reports the accepted receipt',async()=>{
  guardedAction.mockImplementation(async task=>{await task(claims);throw Object.assign(new Error('Refresh failed'),{saved:true});});
  transport.mockResolvedValueOnce(response({transaction_id:5,lead:{id:42},payment:payment(),message:'Payment accepted'}));
  mount();await manualDraft();await submit('manual');expect(sessionStorage.length).toBe(0);expect(controller.hasDraft()).toBe(false);
  expect(find('[role="alert"]').textContent).toContain('Payment accepted');expect(find('[role="alert"]').textContent).toContain('Refresh failed');
  expect(find('[data-pay-form="manual"]')).toBeNull();
});

test('canceling confirmation and repeated submits while pending never send additional payment writes',async()=>{
  confirm.mockResolvedValueOnce(false);mount();await manualDraft();await submit('manual');expect(transport).not.toHaveBeenCalled();
  let resolve;transport.mockReturnValueOnce(new Promise(done=>resolve=done));await submit('manual');await submit('manual');expect(transport).toHaveBeenCalledTimes(1);expect(controller.busy()).toBe(true);
  resolve(response({transaction_id:5,lead:{id:42},payment:payment()}));await settle();expect(controller.busy()).toBe(false);
});

test('manual amounts require positive two-decimal values and active configured options',async()=>{
  mount();await manualDraft();
  for(const value of ['0','-2','1.234','1e2','Infinity']){input('amount',value);await submit('manual');}
  expect(transport).not.toHaveBeenCalled();expect(host.textContent).not.toContain('Disabled method');
  input('amount','2');input('target','');await submit('manual');expect(transport).not.toHaveBeenCalled();
});

test('Payzone selects only the current traveler by default and rejects over-allocation before gateway submission',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');
  expect(find('[data-pay-allocation="0:0"]').checked).toBe(true);expect(find('[data-pay-allocation="0:1"]').checked).toBe(false);
  const current=find('[data-pay-allocation-amount="0:0"]');current.value='301';current.dispatchEvent(new Event('input',{bubbles:true}));await submit('refund');
  expect(transport).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('dépasse le solde');
  const amountNode=find('[data-pay-allocation-amount="0:0"]');amountNode.value='100.10';amountNode.dispatchEvent(new Event('input',{bubbles:true}));
  transport.mockResolvedValueOnce(response(panel({results:[{charge_id:'test-charge',status:'pending',message:'Test gateway pending'}]})));
  await submit('refund');expect(body(1).get('action')).toBe('record_lead_payzone_refund');expect(JSON.parse(body(1).get('allocations'))).toEqual([{charge_id:'test-charge',lead_id:42,amount:'100.10'}]);
  expect(find('[role="status"]').textContent).toContain('Test gateway pending');expect(find('[role="status"]').textContent).not.toContain('réussi');
});

test('Payzone not_submitted is an editable failure even when the AJAX envelope is successful',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');input('note','Keep refund draft');
  transport.mockResolvedValueOnce(response(panel({not_submitted:true,results:[],message:'No new refund sent'})));await submit('refund');
  expect(find('[role="alert"]').textContent).toContain('No new refund sent');expect(controller.hasDraft()).toBe(true);expect(sessionStorage.length).toBe(0);
  expect(find('[data-pay-field="note"]').value).toBe('Keep refund draft');
});

test('unknown Payzone submission checks the snapshot first and replays exactly the same batch if not registered',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');transport.mockRejectedValueOnce(new TypeError('lost'));await submit('refund');
  const original=Object.fromEntries(body(1));expect(sessionStorage.length).toBe(1);
  transport.mockResolvedValueOnce(response(panel({request_registered:false}))).mockResolvedValueOnce(response(panel({results:[{charge_id:'test-charge',status:'pending',message:'Pending'}]})));
  await click('retry');expect(body(2).get('action')).toBe('get_lead_payzone_refunds');expect(body(2).get('request_id')).toBe(original.request_id);expect(Object.fromEntries(body(3))).toEqual(original);
});

test('snapshot confirmation settles an unknown refund without replaying the gateway request',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');transport.mockRejectedValueOnce(new TypeError('lost'));await submit('refund');
  transport.mockResolvedValueOnce(response(panel({request_registered:true})));await click('retry');
  expect(transport).toHaveBeenCalledTimes(3);expect(sessionStorage.length).toBe(0);expect(controller.hasDraft()).toBe(false);
});

test('automatic Payzone polling uses only snapshots and stops on destroy',async()=>{
  jest.useFakeTimers();const pendingContext=context();pendingContext.charges[0].blocked=true;pendingContext.charges[0].requests=[{status:'pending',applied:false,message:'Pending',amount:10}];
  transport.mockResolvedValue(response(panel({context:pendingContext})));mount();await click('refund');
  jest.advanceTimersByTime(30000);await settle();expect(transport).toHaveBeenCalledTimes(2);
  expect(transport.mock.calls.map(([,args])=>args.body.get('action'))).toEqual(['get_lead_payzone_refunds','get_lead_payzone_refunds']);
  controller.destroy();jest.advanceTimersByTime(120000);await settle();expect(transport).toHaveBeenCalledTimes(2);
});

test('proof upload is multipart, confirms actual family advance, and reuses file and request ID after an unknown outcome',async()=>{
  const bank={proof_attachment_id:20,reference:'Test reference',status:'rejected',upload:{can_upload:true,family_count:3,amount:900}};
  mount(record({serverPayment:payment({bank_transfer:bank})}));const file=new File(['test proof'],'test-proof.pdf',{type:'application/pdf',lastModified:123});
  const upload=find('[data-pay-file]');Object.defineProperty(upload,'files',{value:[file]});upload.dispatchEvent(new Event('change',{bubbles:true}));
  transport.mockRejectedValueOnce(new TypeError('lost'));await submit('upload');
  const initialBody=body(0);expect(initialBody).toBeInstanceOf(FormData);expect(initialBody.get('proof')).toBe(file);expect(initialBody.get('expected_proof_id')).toBe('20');expect(initialBody.get('_crm_presence')).toBe(JSON.stringify(claims));
  expect(confirm.mock.calls[0][0].details).toContainEqual({label:'Voyageurs',value:3});expect(confirm.mock.calls[0][0].message).toContain('confirmées');
  transport.mockResolvedValueOnce(response({message:'Uploaded',family_lead_ids:[42,43,44],lead:{id:42},payment:payment()}));await click('retry');
  expect(body(1).get('proof')).toBe(file);expect(body(1).get('request_id')).toBe(initialBody.get('request_id'));expect(sessionStorage.length).toBe(0);
});

test('proof format/size is validated before writes, and a family-root receipt never replaces a child balance',async()=>{
  mount(record({serverPayment:payment({bank_transfer:{proof_attachment_id:20,status:'pending',amount:900,upload:{can_upload:true,family_count:3,amount:900}}})}));
  let node=find('[data-pay-file]');Object.defineProperty(node,'files',{value:[new File(['bad'],'test.exe',{type:'application/octet-stream'})]});node.dispatchEvent(new Event('change',{bubbles:true}));await submit('upload');expect(transport).not.toHaveBeenCalled();
  transport.mockResolvedValueOnce(response({message:'Validated',family_lead_ids:[40,42,43],lead:{id:40},payment:payment({net_amount:900})}));await click('validate-proof');
  expect(body(0).get('expected_proof_id')).toBe('20');expect(body(0).get('decision')).toBe('validate');expect(find('.payment-net strong').textContent).toContain('500,00');
});

test('a stale snapshot cannot overwrite the payment received while the snapshot was in flight',async()=>{
  let resolveSnapshot;transport.mockReturnValueOnce(new Promise(resolve=>resolveSnapshot=resolve));mount();
  find('[data-pay-action="refund"]').click();await settle();await manualDraft();
  transport.mockResolvedValueOnce(response({transaction_id:11,lead:{id:42},payment:payment({net_amount:625.5})}));await submit('manual');
  resolveSnapshot(response(panel({payment:payment({net_amount:10})})));await settle();expect(find('.payment-net strong').textContent).toContain('625,50');
});

test('sync preserves an unsent manual draft, and read-only mode prevents financial controls',async()=>{
  mount();await manualDraft();controller.sync(record({serverPayment:payment({net_amount:750})}));
  expect(find('[data-pay-field="amount"]').value).toBe('125,50');expect(find('[data-pay-field="note"]').value).toBe('Test payment note');expect(controller.hasDraft()).toBe(true);
  controller.destroy();mount(record(),{canEdit:()=>false});expect(find('[data-pay-action="incoming"]').disabled).toBe(true);expect(find('[data-pay-action="outgoing"]').disabled).toBe(true);expect(transport).not.toHaveBeenCalled();
});

test('payment links are explicitly requested, copied with the shared helper, and never automatically opened',async()=>{
  window.PrototypeCopy.write.mockImplementation(async button=>button.classList.add('is-copied'));
  transport.mockResolvedValueOnce(response({url:'https://example.test/booking/test'}));mount(record({serverPayment:payment({booking_payment:{can_resume:true}})}));expect(transport).not.toHaveBeenCalled();await click('payment-link');
  expect(body(0).get('action')).toBe('get_lead_payment_link');expect(window.PrototypeCopy.write).toHaveBeenCalledWith(expect.any(HTMLElement),'https://example.test/booking/test');
  expect(find('[data-pay-action="payment-link"]').classList.contains('is-copied')).toBe(true);
});

test('the actual PHP finance export uses keyed objects and historical aliases retain configured labels',async()=>{
  window.TriplanNextConfig.finance={methods:{cash:{slug:'cash',label:'Espèces configurées',enabled:true,aliases:['COD']},online:{slug:'online',label:'Carte configurée',enabled:true,aliases:['credit_card']}},targets:{custom:{slug:'custom',label:'Compte réel',enabled:true,aliases:['Ancien compte']}}};
  mount(record({serverPayment:payment({transactions:[{id:1,amount:10,payment_method:'Credit Card',target_account:'ancien_compte'}]})}));
  expect(host.textContent).toContain('Carte configurée');expect(host.textContent).toContain('Compte réel');
  await click('incoming');expect(find('[data-pay-field="method"] option[value="cash"]').textContent).toBe('Espèces configurées');expect(find('[data-pay-field="target"] option[value="custom"]').textContent).toBe('Compte réel');
});

test('single-traveler Payzone refunds use a direct amount; selecting all remains explicit for a family',async()=>{
  const single=context({has_related_leads:false});single.charges[0].leads.splice(1);transport.mockResolvedValueOnce(response(panel({context:single})));mount();await click('refund');
  expect(find('[data-pay-allocation]')).toBeNull();expect(find('[data-pay-form="refund"]').textContent).toContain('Montant à rembourser (MAD)');
  controller.destroy();host.innerHTML='';transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');
  const checkbox=find('[data-pay-allocation="0:1"]');await click('select-all-refunds');expect(checkbox.checked).toBe(true);expect(find('[data-pay-allocation="0:1"]')).toBe(checkbox);expect(find('[data-pay-refund-total]').textContent).toContain('500,00');
});

test('partial multi-charge attention retains the original immutable batch for explicit continuation',async()=>{
  const current=context();current.charges.push({...current.charges[0],id:'test-charge-2',leads:[{lead_id:42,name:'Test Current',available:50,selectable:true,current:true}]});
  transport.mockResolvedValueOnce(response(panel({context:current})));mount();await click('refund');
  transport.mockResolvedValueOnce(response(panel({context:current,results:[{charge_id:'test-charge',status:'pending',message:'First charge pending'},{charge_id:'test-charge-2',status:'attention',message:'Second charge locked'}]})));
  await submit('refund');const sent=Object.fromEntries(body(1));expect(sessionStorage.length).toBe(1);expect(find('[role="status"]').textContent).toContain('Second charge locked');
  transport.mockResolvedValueOnce(response(panel({context:current,request_registered:false}))).mockResolvedValueOnce(response(panel({context:current,results:[{charge_id:'test-charge',status:'pending',message:'First charge pending'},{charge_id:'test-charge-2',status:'pending',message:'Second charge pending'}]})));
  await click('retry');expect(Object.fromEntries(body(3))).toEqual(sent);expect(sessionStorage.length).toBe(0);
});

test('unavailable Payzone configuration never disables the independent manual workflow',async()=>{
  transport.mockResolvedValueOnce(response(panel({context:context({configuration_error:'Test credentials unavailable'})})));mount();await click('refund');expect(find('[data-pay-form="refund"]').textContent).toContain('Test credentials unavailable');
  expect(find('[data-pay-form="refund"] fieldset').disabled).toBe(true);await click('outgoing');expect(find('[data-pay-form="manual"] fieldset').disabled).toBe(false);
});

test('payment permissions from PHP cannot be bypassed by an editable record lease',()=>{
  window.TriplanNextConfig.canManageRecords=false;mount(record(),{canEdit:()=>true});expect(find('[data-pay-action="incoming"]').disabled).toBe(true);expect(find('[data-pay-action="outgoing"]').disabled).toBe(true);
});

test('hidden or detached tabs pause snapshot polling, and exhausted server verification stops the timer',async()=>{
  jest.useFakeTimers();const pendingContext=context();pendingContext.charges[0].requests=[{status:'pending',applied:false,message:'Pending',amount:10}];
  transport.mockResolvedValue(response(panel({context:pendingContext})));mount();await click('refund');Object.defineProperty(document,'hidden',{configurable:true,value:true});jest.advanceTimersByTime(30000);await settle();expect(transport).toHaveBeenCalledTimes(1);
  Object.defineProperty(document,'hidden',{configurable:true,value:false});host.remove();jest.advanceTimersByTime(30000);await settle();expect(transport).toHaveBeenCalledTimes(1);document.body.append(host);
  const exhausted=context();exhausted.charges[0].requests=[{status:'pending',applied:false,verification_exhausted:true,message:'Reconciliation required',amount:10}];transport.mockResolvedValueOnce(response(panel({context:exhausted})));jest.advanceTimersByTime(30000);await settle();expect(transport).toHaveBeenCalledTimes(2);jest.advanceTimersByTime(90000);await settle();expect(transport).toHaveBeenCalledTimes(2);
});

test('unchanged heartbeat sync retains active controls and focus',async()=>{
  const lead=record();mount(lead);await manualDraft();const field=find('[data-pay-field="amount"]');field.focus();controller.sync(lead);expect(find('[data-pay-field="amount"]')).toBe(field);expect(document.activeElement).toBe(field);
});

test('copying a payment link preserves a separate unsent manual draft',async()=>{
  transport.mockResolvedValueOnce(response({url:'https://example.test/booking/test'}));mount(record({serverPayment:payment({booking_payment:{can_resume:true}})}));await manualDraft();await click('payment-link');
  expect(find('[data-pay-field="amount"]').value).toBe('125,50');expect(find('[data-pay-field="note"]').value).toBe('Test payment note');expect(controller.hasDraft()).toBe(true);
});

test('missing proof URLs do not link to the CRM page, and empty payment link receipts are never copied',async()=>{
  mount(record({serverPayment:payment({booking_payment:{can_resume:true},bank_transfer:{proof_attachment_id:1,proof_url:'',status:'pending',upload:{can_upload:false}}})}));expect(host.querySelector('a')).toBeNull();
  transport.mockResolvedValueOnce(response({}));await click('payment-link');expect(window.PrototypeCopy.write).not.toHaveBeenCalled();expect(sessionStorage.length).toBe(1);
});

test('background refund updates replace outdated pending feedback with actual server confirmation',async()=>{
  jest.useFakeTimers();const pendingContext=context();pendingContext.charges[0].requests=[{status:'pending',message:'Test pending confirmation',amount:10}];transport.mockResolvedValueOnce(response(panel({context:pendingContext})));mount();await click('refund');expect(find('[role="status"]').textContent).toContain('Test pending confirmation');
  const completed=context();completed.charges[0].requests=[{status:'approved',applied:true,message:'Test gateway confirmed',amount:10}];transport.mockResolvedValueOnce(response(panel({context:completed})));jest.advanceTimersByTime(30000);await settle();expect(find('[role="status"]').textContent).toContain('Test gateway confirmed');expect(find('[role="status"]').textContent).not.toContain('Test pending confirmation');
});

test('oversized uploads never submit and a selected unsent proof can be removed without discarding another draft',async()=>{
  mount(record({serverPayment:payment({bank_transfer:{upload:{can_upload:true,amount:500,family_count:2}}})}));
  const tooLarge=new File(['test'],'large.pdf',{type:'application/pdf'});Object.defineProperty(tooLarge,'size',{value:10*1024*1024+1});
  let node=find('[data-pay-file]');Object.defineProperty(node,'files',{value:[tooLarge]});node.dispatchEvent(new Event('change',{bubbles:true}));await submit('upload');expect(transport).not.toHaveBeenCalled();
  await manualDraft();const file=new File(['test'],'test.pdf',{type:'application/pdf'});node=find('[data-pay-file]');Object.defineProperty(node,'files',{value:[file]});node.dispatchEvent(new Event('change',{bubbles:true}));await click('cancel-upload');
  expect(host.textContent).not.toContain('test.pdf');expect(find('[data-pay-field="amount"]').value).toBe('125,50');expect(controller.hasDraft()).toBe(true);
});

test('transaction deletion uses the exact authorized row, warns about family scope, and preserves unrelated drafts',async()=>{
  const lead=record({serverPayment:payment({transactions:[{id:17,provider:'payzone',amount:500,can_delete:true,transaction_ref:'test-family-charge'}]})});mount(lead);await manualDraft();transport.mockResolvedValueOnce(response({deleted_count:2,payment:payment({net_amount:0}),lead:{id:42},message:'Test rows removed'}));await click('remove');
  expect(body(0).get('action')).toBe('delete_lead_payment_transaction');expect(body(0).get('transaction_id')).toBe('17');expect(body(0).get('_crm_presence')).toBe(JSON.stringify(claims));expect(confirm.mock.calls[0][0].message).toContain('voyageurs liés');expect(find('[data-pay-field="amount"]').value).toBe('125,50');expect(controller.hasDraft()).toBe(true);
});

test('missing history is distinct from a verified empty server history',async()=>{
  mount(record({serverPayment:{}}));expect(host.textContent).toContain('Historique non chargé.');expect(host.textContent).not.toContain('Aucune transaction enregistrée.');
  transport.mockResolvedValueOnce(response({lead_id:42,transactions:[]}));await controller.refresh();expect(host.textContent).toContain('Aucune transaction enregistrée.');
});

test('clipboard denial exposes the actual payment URL for manual copying without discarding a draft',async()=>{
  window.PrototypeCopy.write.mockRejectedValueOnce(new Error('Clipboard denied'));transport.mockResolvedValueOnce(response({url:'https://example.test/booking/test'}));
  mount(record({serverPayment:payment({booking_payment:{can_resume:true}})}));await manualDraft();await click('payment-link');const fallback=find('[data-pay-link-fallback] input');expect(fallback.readOnly).toBe(true);expect(fallback.value).toBe('https://example.test/booking/test');expect(document.activeElement).toBe(fallback);expect(controller.hasDraft()).toBe(true);expect(find('[data-pay-field="amount"]').value).toBe('125,50');
});

test('shared workspace enhancement retains distinct supported payment icons and accessible labels after redraws',async()=>{
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/record-actions.js'),'utf8'));
  mount();
  for(const [action,glyph,label] of [['incoming','fa-arrow-down','Encaissement'],['outgoing','fa-arrow-up','Remboursement manuel'],['refund','fa-credit-card','Payzone']]) {
    const control=find('[data-pay-action="'+action+'"]');expect(control.querySelector('i').classList.contains(glyph)).toBe(true);expect(control.getAttribute('aria-label')).toBe(label);expect(control.title).toBe(label);
  }
  await click('incoming');expect(find('[data-pay-action="incoming"] i').classList.contains('fa-arrow-down')).toBe(true);
  expect(find('[data-pay-form="manual"] [data-pay-action="cancel"] i').classList.contains('fa-xmark')).toBe(true);
  expect(find('[data-pay-form="manual"] .button.primary i').classList.contains('fa-check')).toBe(true);
  expect(host.querySelector('.fa-plus')).toBeNull();
});

test('manual entry opens a named modal and heartbeat changes preserve its exact controls and caret',async()=>{
  mount();await manualDraft();
  const dialog=document.querySelector('.next-payment-entry'),field=find('[data-pay-field="amount"]');
  expect(dialog.open).toBe(true);expect(dialog.getAttribute('aria-labelledby')).toBe(dialog.querySelector('h2').id);expect(host.contains(dialog)).toBe(false);expect(host.querySelector('[data-pay-form="manual"]')).toBeNull();
  field.focus();field.setSelectionRange(1,3);controller.sync(record({serverPayment:payment({net_amount:700})}));
  expect(find('[data-pay-field="amount"]')).toBe(field);expect(document.activeElement).toBe(field);expect([field.selectionStart,field.selectionEnd]).toEqual([1,3]);expect(find('.payment-net strong').textContent).toContain('700,00');
  transport.mockResolvedValueOnce(response({lead_id:42,transactions:[{id:3,amount:50,provider:'crm_manual'}]}));expect(await controller.refresh()).toEqual({changed:true,skipped:false});
  expect(document.querySelector('.next-payment-entry')).toBe(dialog);expect(find('[data-pay-field="amount"]')).toBe(field);expect(document.activeElement).toBe(field);expect(controller.hasDraft()).toBe(true);expect(body(0).get('action')).toBe('get_lead_transactions');
});

test('Escape and close use the discard guard, preserve rejected drafts, then restore the launcher focus',async()=>{
  mount();await manualDraft();const dialog=document.querySelector('.next-payment-entry'),field=find('[data-pay-field="amount"]');
  confirm.mockResolvedValueOnce(false);const escape=new Event('cancel',{cancelable:true});dialog.dispatchEvent(escape);await settle();expect(escape.defaultPrevented).toBe(true);expect(dialog.open).toBe(true);expect(find('[data-pay-field="amount"]')).toBe(field);expect(controller.hasDraft()).toBe(true);
  confirm.mockResolvedValueOnce(true);await click('close-entry');expect(document.querySelector('.next-payment-entry')).toBeNull();expect(controller.hasDraft()).toBe(false);expect(document.activeElement.dataset.payAction).toBe('incoming');
});

test('pending writes block dismissal and heartbeat reads, and accepted receipts close the modal',async()=>{
  let resolve;transport.mockReturnValueOnce(new Promise(done=>resolve=done));mount();await manualDraft();await submit('manual');
  const dialog=document.querySelector('.next-payment-entry');expect(find('[data-pay-action="close-entry"]').disabled).toBe(true);dialog.dispatchEvent(new Event('cancel',{cancelable:true}));await settle();expect(dialog.open).toBe(true);expect(controller.busy()).toBe(true);
  expect(await controller.refresh()).toEqual({changed:false,skipped:true});expect(transport).toHaveBeenCalledTimes(1);
  resolve(response({transaction_id:70,lead:{id:42},payment:payment({net_amount:625.5})}));await settle();expect(document.querySelector('.next-payment-entry')).toBeNull();expect(controller.hasDraft()).toBe(false);expect(document.activeElement.dataset.payAction).toBe('incoming');
});

test('ownership loss locks an open transaction without replacing or discarding its draft',async()=>{
  let owned=true;mount(record(),{canEdit:()=>owned});await manualDraft();
  const dialog=document.querySelector('.next-payment-entry'),field=find('[data-pay-field="amount"]');
  owned=false;controller.sync(record());
  expect(document.querySelector('.next-payment-entry')).toBe(dialog);expect(find('[data-pay-field="amount"]')).toBe(field);expect(field.value).toBe('125,50');expect(find('[data-pay-form="manual"] fieldset').disabled).toBe(true);expect(controller.hasDraft()).toBe(true);
  await submit('manual');expect(transport).not.toHaveBeenCalled();
  owned=true;controller.sync(record());expect(find('[data-pay-form="manual"] fieldset').disabled).toBe(false);expect(find('[data-pay-field="amount"]')).toBe(field);
});

test('closing an uncertain transaction preserves its immutable retry and detaching an unsent form preserves its draft',async()=>{
  transport.mockRejectedValueOnce(new TypeError('lost'));mount();await manualDraft();await submit('manual');const original=body(0).get('request_id');
  await click('close-entry');expect(document.querySelector('.next-payment-entry')).toBeNull();expect(controller.hasDraft()).toBe(true);expect(JSON.parse(sessionStorage.getItem(sessionStorage.key(0))).values.request_id).toBe(original);
  controller.destroy();sessionStorage.clear();mount();await manualDraft();expect(controller.detach()).toBe(true);expect(document.querySelector('.next-payment-entry')).toBeNull();expect(controller.hasDraft()).toBe(true);controller.resume();expect(document.querySelector('.next-payment-entry')).toBeNull();await click('incoming');expect(find('[data-pay-field="amount"]').value).toBe('125,50');
});

test('heartbeat refresh is read-only, bounded to visible surfaces, and ignores stale history after a write',async()=>{
  mount();Object.defineProperty(document,'hidden',{configurable:true,value:true});expect((await controller.refresh()).skipped).toBe(true);Object.defineProperty(document,'hidden',{configurable:true,value:false});host.remove();expect((await controller.refresh()).skipped).toBe(true);document.body.append(host);expect(transport).not.toHaveBeenCalled();
  let resolveHistory;transport.mockReturnValueOnce(new Promise(done=>resolveHistory=done));const updating=controller.refresh();expect((await controller.refresh()).skipped).toBe(true);
  await manualDraft();transport.mockResolvedValueOnce(response({transaction_id:71,lead:{id:42},payment:payment({net_amount:625.5,transactions:[{id:71,amount:125.5}]})}));await submit('manual');resolveHistory(response({lead_id:42,transactions:[{id:1,amount:5}]}));await updating;
  expect(find('.payment-net strong').textContent).toContain('625,50');expect(find('[data-pay-transaction="71"]')).not.toBeNull();expect(find('[data-pay-transaction="1"]')).toBeNull();expect(transport.mock.calls.map(([,args])=>args.body.get('action'))).toEqual(['get_lead_transactions','record_lead_payment_transaction']);
});

test('manual refresh controls are absent while explicit provider verification and error retries remain',async()=>{
  mount();expect(host.querySelector('[data-pay-action="reload"]')).toBeNull();expect(host.textContent).not.toContain('Actualiser');
  transport.mockResolvedValueOnce(response(panel()));await click('refund');expect(find('[data-pay-action="verify-gateway"]')).not.toBeNull();expect(find('[data-pay-action="load-refunds"]')).toBeNull();expect(host.textContent).not.toContain('Actualiser');
});

test('Payzone opens a named modal with loading and retry states, without adding inline content or financial writes',async()=>{
  let reject;transport.mockReturnValueOnce(new Promise((resolve,fail)=>reject=fail));mount();await click('refund');
  const dialog=document.querySelector('.next-payzone-entry');expect(dialog.open).toBe(true);expect(dialog.getAttribute('aria-labelledby')).toBe(dialog.querySelector('h2').id);expect(dialog.getAttribute('aria-busy')).toBe('true');expect(dialog.querySelector('.next-payzone-loading')).not.toBeNull();expect(host.querySelector('[data-pay-form="refund"]')).toBeNull();
  reject(new TypeError('offline'));await settle();expect(document.querySelector('.next-payzone-entry')).toBe(dialog);expect(dialog.querySelector('[data-payment-error]').textContent).toContain('connexion');
  transport.mockResolvedValueOnce(response(panel()));dialog.querySelector('[data-pay-action="load-refunds"]').click();await settle();expect(dialog.querySelector('[data-pay-form="refund"]')).not.toBeNull();expect(dialog.getAttribute('aria-busy')).toBe('false');expect(confirm).not.toHaveBeenCalled();expect(transport.mock.calls.map(([,args])=>args.body.get('action'))).toEqual(['get_lead_payzone_refunds','get_lead_payzone_refunds']);
});

test('Payzone snapshots preserve dialog, allocation identity, caret, notes and scroll when the server reorders travelers',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');
  const dialog=document.querySelector('.next-payzone-entry'),field=find('[data-pay-allocation-amount="0:0"]'),checkbox=find('[data-pay-allocation="0:0"]');
  field.value='125,50';field.dispatchEvent(new Event('input',{bubbles:true}));input('note','Refund draft');field.focus();field.setSelectionRange(1,4);dialog.querySelector('.next-payment-entry-body').scrollTop=90;
  const updated=context();updated.charges[0].leads.reverse();updated.charges[0].leads[1].available=280;updated.charges[0].requests=[{status:'approved',applied:true,amount:20,message:'Server refund recorded'}];
  transport.mockResolvedValueOnce(response(panel({context:updated}))).mockResolvedValueOnce(response({lead_id:42,transactions:[]}));await controller.refresh();
  expect(document.querySelector('.next-payzone-entry')).toBe(dialog);expect(find('[data-pay-allocation-amount="0:1"]')).toBe(field);expect(find('[data-pay-allocation="0:1"]')).toBe(checkbox);expect(checkbox.checked).toBe(true);expect(field.value).toBe('125,50');expect(document.activeElement).toBe(field);expect([field.selectionStart,field.selectionEnd]).toEqual([1,4]);expect(dialog.querySelector('.next-payment-entry-body').scrollTop).toBe(90);expect(find('[data-pay-field="note"]').value).toBe('Refund draft');expect(find('[data-pay-refund-total]').textContent).toContain('125,50');expect(dialog.textContent).toContain('Server refund recorded');
  confirm.mockResolvedValueOnce(false);await submit('refund');expect(confirm.mock.calls.at(-1)[0].details).toContainEqual({label:'Test Current',value:'125,50 MAD · test-charge'});expect(transport).toHaveBeenCalledTimes(3);
});

test('Payzone closing protects drafts, restores its trigger and ignores late loads after dismissal',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');input('note','Keep this refund');const dialog=document.querySelector('.next-payzone-entry');
  confirm.mockResolvedValueOnce(false);dialog.dispatchEvent(new Event('cancel',{cancelable:true}));await settle();expect(dialog.open).toBe(true);expect(find('[data-pay-field="note"]').value).toBe('Keep this refund');
  confirm.mockResolvedValueOnce(true);await click('close-entry');expect(document.querySelector('.next-payzone-entry')).toBeNull();expect(controller.hasDraft()).toBe(false);expect(document.activeElement.dataset.payAction).toBe('refund');
  let resolve;transport.mockReturnValueOnce(new Promise(done=>resolve=done));await click('refund');await click('close-entry');resolve(response(panel()));await settle();expect(document.querySelector('.next-payzone-entry')).toBeNull();expect(document.activeElement.dataset.payAction).toBe('refund');
});

test('Payzone retains uncertain request identity through dismissal and reopening without repeating a refund',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');transport.mockRejectedValueOnce(new TypeError('lost'));await submit('refund');const original=Object.fromEntries(body(1));
  expect(document.querySelector('.next-payzone-entry [data-pay-action="retry"]')).not.toBeNull();await click('close-entry');expect(controller.hasDraft()).toBe(true);expect(document.activeElement.dataset.payAction).toBe('refund');
  transport.mockResolvedValueOnce(response(panel({request_registered:false})));await click('refund');expect(document.querySelector('.next-payzone-entry').open).toBe(true);expect(body(2).get('request_id')).toBe(original.request_id);expect(JSON.parse(sessionStorage.getItem(sessionStorage.key(0))).values.request_id).toBe(original.request_id);expect(transport.mock.calls.map(([,args])=>args.body.get('action'))).toEqual(['get_lead_payzone_refunds','record_lead_payzone_refund','get_lead_payzone_refunds']);
});

test('Payzone ownership loss locks allocations and verification without dropping the dialog or draft',async()=>{
  let owned=true;transport.mockResolvedValueOnce(response(panel()));mount(record(),{canEdit:()=>owned});await click('refund');input('note','Ownership draft');const dialog=document.querySelector('.next-payzone-entry'),field=find('[data-pay-allocation-amount="0:0"]');
  owned=false;controller.sync(record());expect(document.querySelector('.next-payzone-entry')).toBe(dialog);expect(find('[data-pay-allocation-amount="0:0"]')).toBe(field);expect(field.disabled).toBe(true);expect(find('[data-pay-allocation="0:0"]').disabled).toBe(true);expect(find('[data-pay-action="verify-gateway"]').disabled).toBe(true);await submit('refund');expect(transport).toHaveBeenCalledTimes(1);expect(controller.hasDraft()).toBe(true);
  owned=true;controller.sync(record());expect(field.disabled).toBe(false);expect(find('[data-pay-field="note"]').value).toBe('Ownership draft');
});

test('Payzone pending writes block dismissal, then preserve the dialog for the authoritative result',async()=>{
  transport.mockResolvedValueOnce(response(panel()));mount();await click('refund');let resolve;transport.mockReturnValueOnce(new Promise(done=>resolve=done));await submit('refund');const dialog=document.querySelector('.next-payzone-entry');
  expect(find('[data-pay-action="close-entry"]').disabled).toBe(true);dialog.dispatchEvent(new Event('cancel',{cancelable:true}));await settle();expect(dialog.open).toBe(true);expect((await controller.refresh()).skipped).toBe(true);
  resolve(response(panel({results:[{charge_id:'test-charge',status:'pending',message:'Waiting for gateway'}]})));await settle();expect(document.querySelector('.next-payzone-entry')).toBe(dialog);expect(dialog.querySelector('[data-payment-message]').textContent).toContain('Waiting for gateway');expect(find('[data-pay-action="close-entry"]').disabled).toBe(false);expect(controller.hasDraft()).toBe(false);
});

test('payment history uses the shared production date-time format and keeps invalid dates unknown',()=>{
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/format.js'),'utf8'));
  mount(record({serverPayment:payment({transactions:[{id:1,amount:10,created_at:'2026-11-17 09:05:00'},{id:2,amount:20,created_at:'not-a-date'}]})}));
  expect(find('[data-pay-transaction="1"] summary small').textContent).toBe('17/11/2026 09:05');expect(find('[data-pay-transaction="1"] dl').textContent).toContain('17/11/2026 09:05');expect(find('[data-pay-transaction="2"] summary small').textContent).toBe('—');expect(host.textContent).not.toContain('not-a-date');
});

test.each([{charges:[]},{charges:[{id:'settled-charge',blocked:false,currency:'MAD',requests:[{status:'approved',amount:500,message:'Refund already recorded'}],leads:[{lead_id:42,name:'Test Current',current:true,available:0,selectable:false}]}]}])('Payzone without refundable allocations hides entry fields and retains verification and close',async ({charges})=>{
  transport.mockResolvedValueOnce(response(panel({context:context({charges})})));mount();await click('refund');const dialog=document.querySelector('.next-payzone-entry');
  expect(dialog.textContent).toContain('Aucun paiement Payzone remboursable');expect(dialog.querySelector('[data-pay-form="refund"]')).toBeNull();expect(dialog.querySelector('[data-pay-field]')).toBeNull();expect(dialog.querySelector('[data-pay-refund-total]')).toBeNull();expect(dialog.querySelector('[data-pay-allocation-amount]')).toBeNull();expect(dialog.querySelector('[data-pay-action="verify-gateway"]').disabled).toBe(false);expect(dialog.querySelector('[data-pay-action="close-entry"]').getAttribute('aria-label')).toBe('Fermer Payzone');
  if(charges.length)expect(dialog.textContent).toContain('Refund already recorded');
  confirm.mockResolvedValueOnce(false);dialog.querySelector('[data-pay-action="verify-gateway"]').click();await settle();expect(confirm.mock.calls.at(-1)[0].title).toBe('Vérifier les remboursements Payzone');expect(transport).toHaveBeenCalledTimes(1);
  dialog.querySelector('[data-pay-action="cancel"]').click();await settle();expect(document.querySelector('.next-payzone-entry')).toBeNull();expect(document.activeElement.dataset.payAction).toBe('refund');expect(controller.hasDraft()).toBe(false);
});

describe('payment transfer to another lead (#1574)',()=>{
  const receiver={id:43,name:'Test <b>Receiver</b>',trip:'Test trip',payment_label:'En attente'};
  const field=(name,value)=>{const node=find('[data-pay-transfer="'+name+'"]');node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
  const choose=async()=>{jest.useFakeTimers();transport.mockResolvedValueOnce(response({leads:[receiver]}));await click('transfer');field('search','Receiver');jest.advanceTimersByTime(300);await settle();find('[data-pay-transfer-lead="43"]').click();};
  const done=(extra={})=>response({reference:'lead_transfer:42:test',payment:payment({net_amount:0}),lead:{id:42},other_lead:{id:43},affected_lead_ids:[42,43],message:'Test transfer',...extra});

  test('is offered only while the lead holds money',()=>{
    mount(record({serverPayment:payment({net_amount:0})}));expect(find('[data-pay-action="transfer"]')).toBeNull();
    controller.destroy();mount();expect(find('[data-pay-action="transfer"]')).not.toBeNull();
  });
  test('confirms the effect on both leads, then sends one request under both leases',async()=>{
    mount();await choose();expect(find('[data-pay-transfer-leads] b')).toBeNull();expect(find('[data-pay-transfer="amount"]').value).toBe('500.00');
    transport.mockResolvedValueOnce(done());await submit('transfer');
    expect(confirm.mock.calls[0][0].message).toContain('Ce lead repassera « En attente ». Test <b>Receiver</b> sera « Payé ».');
    expect(guardedAction).toHaveBeenCalledWith(expect.any(Function),{ids:[43]});
    expect(Object.fromEntries(body(1))).toEqual(expect.objectContaining({action:'transfer_lead_payment',lead_id:'42',target_lead_id:'43',amount:'500.00',note:'',_crm_presence:JSON.stringify(claims)}));
    expect(find('.payment-net strong').textContent).toContain('0,00');expect(document.querySelector('.next-payment-entry')).toBeNull();expect(controller.hasDraft()).toBe(false);
    expect(document.activeElement.dataset.payAction).toBe('incoming');
  });
  test('a partial amount says what stays; an excessive one or a missing receiver is refused locally',async()=>{
    mount();await click('transfer');await submit('transfer');expect(find('[data-payment-error]').textContent).toContain('Choisissez le lead');
    await choose();field('amount','500,01');await submit('transfer');expect(find('[data-payment-error]').textContent).toContain('dépasse le solde');
    expect(find('[data-pay-transfer-lead="43"]').checked).toBe(true);
    confirm.mockResolvedValueOnce(false);field('amount','200');await submit('transfer');
    expect(confirm.mock.calls[0][0].message).toMatch(/restera « Payé » avec 300,00 MAD/);expect(transport).toHaveBeenCalledTimes(1);
  });
  test('a lost answer is retried with the same reference and both leases; a refusal frees the panel',async()=>{
    mount();await choose();transport.mockRejectedValueOnce(new Error('network'));await submit('transfer');
    const first=body(1).get('request_id');expect(controller.hasDraft()).toBe(true);
    transport.mockResolvedValueOnce(failure(422,'Test refusal'));await click('retry');
    expect(body(2).get('request_id')).toBe(first);expect(guardedAction.mock.calls[1][1]).toEqual({ids:[43]});
    expect(find('[data-payment-error]').textContent).toContain('Test refusal');expect(find('[data-pay-action="retry"]')).toBeNull();
  });
  test('a lost answer that did move the money is settled by the replay',async()=>{
    mount();await choose();transport.mockRejectedValueOnce(new Error('network'));await submit('transfer');
    transport.mockResolvedValueOnce(done({replay:true}));await click('retry');
    expect(body(2).get('request_id')).toBe(body(1).get('request_id'));expect(find('.payment-net strong').textContent).toContain('0,00');
    expect(find('[data-pay-action="retry"]')).toBeNull();expect(controller.hasDraft()).toBe(false);
  });
  test('a transfer is labelled as such and cancelled on both leads',async()=>{
    mount(record({serverPayment:payment({transactions:[{id:9,amount:-300,direction:'out',provider:'lead_transfer',can_delete:true,note:'Transfert vers le lead n° 43'}]})}));
    expect(find('[data-pay-transaction="9"] strong').textContent).toBe('Transfert envoyé');
    transport.mockResolvedValueOnce(response({deleted_count:2,payment:payment(),lead:{id:42},affected_lead_ids:[42,43]}));await click('remove');
    expect(confirm.mock.calls[0][0]).toEqual(expect.objectContaining({title:'Annuler ce transfert',confirmLabel:'Annuler le transfert'}));
    expect(body(0).get('action')).toBe('delete_lead_payment_transaction');
  });
});
