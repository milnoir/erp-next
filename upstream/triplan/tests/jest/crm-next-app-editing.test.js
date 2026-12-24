const fs = require('fs');
const path = require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read = name => fs.readFileSync(path.join(__dirname, '../../assets/crm-next', name), 'utf8');
const flush = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };

test('workspace edits save real drafts, survive tabs, validate contacts and retain errors', async () => {
  jest.useFakeTimers();
  const visible=jest.spyOn(document,'hidden','get').mockReturnValue(false),intervals=jest.spyOn(window,'setInterval');
  document.body.innerHTML = read('index.html').split('<body>')[1].split('</body>')[0];
  document.querySelector('#modal').showModal = function () { this.open = true; };
  document.querySelector('#modal').close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.crypto.randomUUID = () => 'test-editor-token';
  const clone = value => JSON.parse(JSON.stringify(value));
  let lead = {id:41, contactId:7, name:'Test Contact', firstName:'Test', lastName:'Contact',
    pipeline:'group', trip:'Atlas', date:'2026-12-01', departure:'Rabat', editionId:99,
    singleStatus:'not_requested', statusSlug:'new', status:'Non traité', paymentSlug:'paid', paymentLabel:'Payé',
    phone:'+212600000000', email:'test@example.test', gender:'Homme', familySize:1, transactions:[], messages:[],
    transactionsLoaded:true, messagesLoaded:true, additional:{}, metadata:{}, familyMembers:[{id:41,name:'Test Contact'},{id:42,name:'Lié'}], note:'Note serveur', blacklisted:false,
    blacklistReason:'', cancelationReason:'', revisions:{41:1,7:1}};
  let contact = {id:7,name:'Test Contact',firstName:'Test',lastName:'Contact',status:'Nouveau',statusSlug:'new',
    gender:'Homme',genderCode:'M',types:['particulier'],phone_country_code:'+212',phone_national:'600000000',
    phone:'+212600000000',email:'test@example.test',preferredNote:'Préférence',commercialNote:'Suivi',
    blacklisted:false,blacklistReason:'',birthday:'1990-04-10',revisions:{7:1}};
  // Direct heartbeat callbacks below advance the clock without running the lease timer.
  const owned = id => ({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  const api = {
    statuses:{new:'Non traité',confirmed:'Confirmé',canceled:'Annulé'},payments:{paid:'Payé'},
    lead:jest.fn(async id => clone({...lead,id,revisions:{[id]:1,7:1}})),contact:jest.fn(async () => clone(contact)),
    counts:async()=>({matrix:{},trash:0}),contactHistory:async()=>({leads:[]}),
    presence:jest.fn(async (operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)}),
    reservationOptions:async (_record,{trip})=>({trips:[{value:'Atlas',label:'Atlas'},{value:'Nord',label:'Nord'}],
      departures:[{value:'Rabat',label:'Rabat'},{value:'Fès',label:'Fès'}],
      editions:[{id:trip==='Nord'?100:99,date:'2026-12-01',left:4,onSale:true,published:null}],
      singleStatuses:[{value:'not_requested',label:'Non demandée'},{value:'requested',label:'Demandée'}]}),
    updateLead:jest.fn(async (_record,patch)=>{lead={...lead,...patch};return clone(lead);}),
    updateContact:jest.fn(async (_record,patch)=>{contact={...contact,...patch,name:[patch.firstName||contact.firstName,contact.lastName].join(' ')};return clone(contact);})
  };
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n',user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,baseUrl:'http://localhost/CRM/',route:{page:'leads',pipeline:'group',query:{lead_id:41},title:'Leads'},navigation:{desktop:[]}};
  window.TriplanNextData=api;
  window.PrototypeLeadDetails={tone:()=>'',gender:()=>''};
  window.PrototypeControls={release:()=>{},enhance:()=>{},updateLookup:(input,{items,value})=>{
    if(input.tagName==='SELECT')input.replaceChildren(...items.map(item=>{const option=document.createElement('option');option.value=item.value;option.textContent=item.label;return option;}));
    input.value=value??'';
  }};
  window.PrototypeRecords={...window.CrmNextRecords,empty:({title})=>'<p>'+title+'</p>',closeMenu:()=>{}};
  window.PrototypeTabs={cancel:()=>{}};
  window.PrototypeLayout={prepare:jest.fn(),workspaceState:()=>{},setPage:()=>{},refresh:()=>{}};
  window.PrototypeShell={syncActive:()=>{},setSearchProvider:()=>{}};
  window.TriplanPipelineDropdown={set:()=>{}};
  window.PrototypeWorkspace={setProvider:async()=>{},update:()=>{},selected:()=>{},reload:jest.fn()};
  window.PrototypeRecordActions={enhance:()=>{}};
  window.PrototypeSkeleton={show:()=>()=>{}};
  window.PrototypeMotion={animate:()=>{},layout:(_nodes,change)=>change()};
  const paymentOptions=new Map(),paymentControllers=new Map(),sessions=new Map();
  window.TriplanNextPayments={mount:(host,record,options)=>{host.innerHTML='<section class="card next-payments">Paiements</section>';paymentOptions.set(record.id,options);const controller={busy:()=>false,hasDraft:()=>false,sync:()=>{},refresh:jest.fn(async()=>{}),destroy:()=>{}};paymentControllers.set(record.id,controller);return controller;}};
  window.TriplanRichEditor={init:()=>{},getContent:surface=>surface.innerHTML,setContent:(surface,value)=>{surface.innerHTML=value;},isUploading:()=>false};
  let resolveComment;
  window.fetch=jest.fn(async (_url,{body})=>body.get('operation')==='create'?new Promise(resolve=>{resolveComment=()=>resolve({ok:true,status:200,json:async()=>({success:true,data:{comment:{id:1,author:'Agent',html:body.get('html')},count:1}})});}):({ok:true,status:200,json:async()=>({success:true,data:{rows:[],count:0,before:0,has_more:false}})}));
  window.eval(read('vendor/contact-phone.js'));
  window.eval(read('record-editor.js'));window.eval(read('record-types.js'));
  const createEditor=window.TriplanNextEditor.create;
  window.TriplanNextEditor.create=(kind,record,...args)=>{const session=createEditor(kind,record,...args);sessions.set(kind+':'+record.id,session);return session;};
  window.eval(read('transport.js')); // after the fetch stub (#1187)
  window.eval(read('comments.js'));
  window.eval(read('format.js'));loadApp();
  const click = selector => document.querySelector(selector).click();
  const input = (name,value,event='input') => { const field=document.querySelector('[name="'+name+'"]');field.value=value;field.dispatchEvent(new Event(event,{bubbles:true})); };
  await flush();
  expect(document.querySelector('[name="note"]').disabled).toBe(false);
  expect(document.querySelector('[name="note"]').value).toBe('Note serveur');
  expect(document.querySelector('[data-next-payments]').classList.contains('card')).toBe(false);
  // The shared ownership heartbeat refreshes only the visible active workspace.
  const session=sessions.get('lead:41'),paymentController=paymentControllers.get(41);
  const initialReads=api.lead.mock.calls.length;await session.onHeartbeat();await flush();
  expect(api.lead).toHaveBeenCalledTimes(initialReads+1);expect(paymentController.refresh).toHaveBeenCalledTimes(1);
  expect(intervals).toHaveBeenCalledTimes(1);expect(intervals).toHaveBeenCalledWith(expect.any(Function),15000);
  await session.onHeartbeat();expect(paymentController.refresh).toHaveBeenCalledTimes(1);
  jest.setSystemTime(Date.now()+31000);visible.mockReturnValue(true);await session.onHeartbeat();visible.mockReturnValue(false);
  expect(paymentController.refresh).toHaveBeenCalledTimes(1);
  const modal=document.querySelector('#modal');modal.showModal();await session.onHeartbeat();expect(paymentController.refresh).toHaveBeenCalledTimes(1);modal.close();await flush();
  let finishLead,finishPayment;
  api.lead.mockImplementationOnce(()=>new Promise(resolve=>{finishLead=resolve;}));
  paymentController.refresh.mockImplementationOnce(()=>new Promise(resolve=>{finishPayment=()=>{paymentOptions.get(41).onChange();resolve();};}));
  const refreshing=session.onHeartbeat();await flush();
  const focusedNote=document.querySelector('[name="note"]');focusedNote.focus();input('note','Heartbeat draft');
  finishLead(clone({...lead,name:'Background identity'}));await flush();
  expect(document.querySelector('[name="note"]')).toBe(focusedNote);expect(document.activeElement).toBe(focusedNote);
  finishPayment();await refreshing;await flush();jest.runAllTicks();await flush();
  expect(document.querySelector('[name="note"]')).toBe(focusedNote);expect(document.activeElement).toBe(focusedNote);expect(focusedNote.value).toBe('Heartbeat draft');
  jest.setSystemTime(Date.now()+31000);const readsWhileTyping=api.lead.mock.calls.length;await session.onHeartbeat();expect(api.lead).toHaveBeenCalledTimes(readsWhileTyping);
  focusedNote.blur();jest.runAllTicks();await flush();expect(document.querySelector('[name="note"]').value).toBe('Heartbeat draft');
  const compose=html=>{const surface=document.querySelector('[data-wys-editor]');surface.innerHTML=html;surface.dispatchEvent(new Event('input'));};
  compose('<p>Brouillon de conversation</p>');
  input('note','Brouillon conservé');
  click('[data-action="contact"]');await flush();
  expect(document.querySelector('[data-action="edit-contact-identity"]')).not.toBeNull();
  jest.setSystemTime(Date.now()+31000);const inactiveReads=api.lead.mock.calls.length;await session.onHeartbeat();expect(api.lead).toHaveBeenCalledTimes(inactiveReads);
  click('[data-open-key="41"]');await flush();
  expect(document.querySelector('[name="note"]').value).toBe('Brouillon conservé');
  expect(document.querySelector('[data-wys-editor]').innerHTML).toBe('<p>Brouillon de conversation</p>');
  click('[data-close="41"]');expect(document.querySelector('.crm-confirm').open).toBe(true);click('.crm-confirm [data-confirm-no]');await flush();
  const comments=document.querySelector('[data-next-comments]').__nextComments;
  const publish=comments.submit();await flush();click('[data-action="contact"]');await flush();
  expect(document.querySelector('[data-open-key="41"]').getAttribute('aria-current')).toBe('true');
  resolveComment();await publish;await flush();expect(comments.hasDraft()).toBe(false);
  input('trip','Nord','change');await flush();
  expect(document.querySelector('[name="date"]').value).toBe('');
  input('date','2026-12-01','change');input('departure','Fès','change');input('singleStatus','requested','change');
  click('[data-action="save"]');await flush();
  expect(api.updateLead.mock.calls.at(-1)[1]).toEqual({note:'Brouillon conservé'});expect(document.querySelector('[data-record-save-actions]').hidden).toBe(true);expect(document.querySelector('[data-reservation-actions]').hidden).toBe(false);expect(document.querySelector('[name="trip"]').value).toBe('Nord');
  click('[data-action="save-reservation"]');await flush();
  expect(api.updateLead.mock.calls.at(-1)[1]).toEqual({trip:'Nord',editionId:100,departure:'Fès',singleStatus:'requested'});
  expect(document.querySelector('#save-state').textContent).toBe('À jour');
  click('[data-open-key="contact:7"]');await flush();click('[data-action="edit-contact-identity"]');
  expect(document.querySelector('[data-contact-channels]')).not.toBeNull();
  expect(document.querySelector('[name="phone_national"]')).toBeNull();
  input('firstName','Corrigé');click('[data-action="save"]');await flush();
  expect(api.updateContact).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({firstName:'Corrigé'}),expect.anything());
  expect(document.querySelector('#record-name').textContent).toBe('Corrigé Contact');
  click('[data-open-key="41"]');await flush();expect(paymentOptions.get(41).canEdit()).toBe(true);
  await paymentOptions.get(41).refresh();await flush();expect(paymentOptions.get(41).canEdit()).toBe(true);
  const related=document.createElement('button');related.dataset.lead='42';document.body.append(related);related.click();await flush();click('[data-open-key="41"]');await flush();
  const relatedReads=api.lead.mock.calls.filter(args=>args[0]===42).length;
  await paymentOptions.get(41).guardedAction(async()=>({message:'Écriture supprimée'}));await flush();
  expect(api.lead.mock.calls.filter(args=>args[0]===42).length).toBeGreaterThan(relatedReads);
  click('[data-open-key="contact:7"]');await flush();
  input('preferredNote','Autre préférence');click('[data-action="cancel"]');await flush();
  expect(document.querySelector('[name="preferredNote"]').value).toBe('Préférence');
  api.updateContact.mockRejectedValueOnce(new Error('Validation serveur refusée'));
  input('preferredNote','Conserver après erreur');click('[data-action="save"]');await flush();
  expect(document.querySelector('#save-state').textContent).toContain('Validation serveur refusée');
  expect(document.querySelector('[name="preferredNote"]').value).toBe('Conserver après erreur');
  click('[data-close="contact:7"]');
  expect(document.querySelector('.crm-confirm').open).toBe(true);
  click('.crm-confirm [data-confirm-yes]');await flush();
  click('[data-open-key="41"]');await flush();
  input('note','Note indépendante');input('departure','Rabat','change');
  const reservation=document.querySelector('[data-reservation-actions]');expect(reservation.hidden).toBe(false);expect(reservation.closest('.card').querySelector('h3').textContent).toBe('Réservation');
  click('[data-action="save-reservation"]');await flush();
  expect(api.updateLead.mock.calls.at(-1)[1]).toEqual({departure:'Rabat'});expect(document.querySelector('[name="note"]').value).toBe('Note indépendante');expect(document.querySelector('[data-reservation-actions]').hidden).toBe(true);
  input('trip','Atlas','change');await flush();expect(document.querySelector('[name="date"]').value).toBe('');
  click('[data-action="cancel-reservation"]');await flush();
  expect(document.querySelector('[name="trip"]').value).toBe('Nord');expect(document.querySelector('[name="date"]').value).toBe('2026-12-01');expect(document.querySelector('[name="departure"]').value).toBe('Rabat');expect(document.querySelector('[name="note"]').value).toBe('Note indépendante');
  window.dispatchEvent(new Event('pagehide'));await flush();
  visible.mockRestore();intervals.mockRestore();
  jest.useRealTimers();
});
