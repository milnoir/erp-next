const fs=require('fs');
const path=require('path');
// Triplan's contact cards (#1117): the contacts module's card and Triplan's lead « Contact lié » picker around it.
const source=['contact-channels.js','lead-contact-link.js'].map(name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8')).join('\n');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const clone=value=>JSON.parse(JSON.stringify(value));
let host,record,session,options,controller;
function makeSession(initial) {
  let draft=clone(initial),dirty=false;
  const api={record:clone(initial),get draft(){return draft;},readOnly:false,busy:false,error:'',conflicts:[],
    dirty:()=>dirty,set:jest.fn((key,value)=>{draft[key]=clone(value);dirty=true;}),
    load:jest.fn(async()=>draft),refresh:jest.fn(),release:jest.fn(async()=>{}),
    cancel:jest.fn(()=>{draft=clone(api.record);dirty=false;}),
    save:jest.fn(async()=>{api.record=clone(draft);dirty=false;return clone(draft);}),
    runAction:jest.fn(async callback=>callback({[initial.id]:{token:'token',revision:1}})),resolve:jest.fn()};
  api.saveFields=jest.fn(scope=>api.save(scope));
  api.cancelFields=jest.fn(scope=>api.cancel(scope));
  return api;
}
beforeEach(()=>{
  let id=0;window.crypto.randomUUID=()=>`new-${++id}`;
  document.body.innerHTML='<section data-contact-channels></section><dialog></dialog>';host=document.querySelector('section');
  record={id:8,firstName:'Amina',lastName:'Test',genderCode:'F',gender:'Femme',birthday:'1990-01-01',
    contactPhones:[{id:'p1',label:'Personnel',country_code:'+212',number:'600000000',whatsapp:true},{id:'p2',label:'Travail',country_code:'+33',number:'611111111',whatsapp:false}],
    contactEmails:[{id:'e1',label:'Personnel',email:'a@example.test',primary:true}]};
  session=makeSession(record);options={kind:'contact',getSession:()=>session,notify:jest.fn(),canEdit:()=>true,onChange:jest.fn(),onContactSaved:jest.fn(),confirm:jest.fn(async()=>true)};
  window.TriplanNextData={contact:jest.fn(async()=>clone(record)),searchContacts:jest.fn(),relinkContact:jest.fn(async()=>({contact_id:9}))};
  window.TriplanNextConfig={phoneCountries:[{code:'+212',country:'Maroc'},{code:'+33',country:'France'}]};
  window.TriplanNextEditor={create:jest.fn(()=>session)};window.TriplanNextFormat={date:value=>value};window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  window.eval(source);
});
afterEach(()=>{controller?.destroy();controller=null;jest.useRealTimers();});
function mount(quick=false){controller=window.TriplanContactChannels.mount(host,quick?{id:42,contactId:8}:record,{...options,kind:quick?'lead':'contact'});return controller;}
function click(selector){host.querySelector(selector).click();}
function input(selector,value,event='input'){const node=host.querySelector(selector);node.value=value;node.dispatchEvent(new Event(event,{bubbles:true}));}
test('separate contact block shows every label, communication selection and safe copy value',()=>{
  record.contactEmails[0].label='<img src=x onerror=alert(1)>';mount();
  expect(host.querySelectorAll('.contact-channel')).toHaveLength(3);
  expect(host.querySelectorAll('.contact-channel-primary')).toHaveLength(2);
  expect(host.querySelector('[data-copy]').dataset.copy).toBe('+212 600000000');
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('[data-contact-identity]')).toBeNull();
});

test('channel labels use semantic definition rows and selected phone codes retain their country labels',()=>{
  mount();const list=host.querySelector('dl.contact-channels-read');expect(list).not.toBeNull();for(const row of list.children){expect(row.querySelector(':scope > dt')).not.toBeNull();expect(row.querySelector(':scope > dd')).not.toBeNull();}
  click('[data-contact-edit]');const code=host.querySelector('[data-channel-id="p1"] select');expect(code.value).toBe('+212');expect(code.selectedOptions[0].textContent).toContain('Maroc');expect(code.selectedOptions[0].textContent).toContain('+212');
});
test('one WhatsApp radio, labels and added emails update the shared parent draft',()=>{
  mount();click('[data-contact-edit]');click('[data-channel-id="p2"] [type=radio]');
  expect(session.draft.contactPhones.map(row=>row.whatsapp)).toEqual([false,true]);
  input('[data-channel-id="p2"] [data-channel-field=label]','Bureau');
  click('[data-contact-add=emails]');input('[data-channel-id="new-1"] [data-channel-field=email]','work@example.test');
  click('[data-channel-id="new-1"] [type=radio]');
  expect(session.draft.contactEmails.map(row=>row.primary)).toEqual([false,true]);
  expect(session.save).not.toHaveBeenCalled();expect(session.draft.contactPhones[1].label).toBe('Bureau');
});
test('removing a selected channel chooses the next row and clearing all stays explicit',()=>{
  mount();click('[data-contact-edit]');click('[data-contact-remove=p1]');
  expect(session.draft.contactPhones).toEqual([expect.objectContaining({id:'p2',whatsapp:true})]);
  click('[data-contact-remove=p2]');expect(session.draft.contactPhones).toEqual([]);
  expect(controller.validate()).toBe(true);
});

test('channel row edits stay attached to their IDs after reordering and removing another row',()=>{
  mount();click('[data-contact-edit]');input('[data-channel-id=p2] [data-channel-field=label]','Bureau');input('[data-channel-id=p2] [data-channel-field=number]','622222222');
  session.set('contactPhones',[...session.draft.contactPhones].reverse());controller.sync(record);
  expect([...host.querySelectorAll('[data-channel-type=phones]')].map(row=>row.dataset.channelId)).toEqual(['p2','p1']);click('[data-contact-remove=p1]');
  expect(host.querySelector('[data-channel-id=p2] [data-channel-field=label]').value).toBe('Bureau');expect(host.querySelector('[data-channel-id=p2] [data-channel-field=number]').value).toBe('622222222');expect(host.querySelector('[data-channel-id=p2] [data-channel-field=country_code]').value).toBe('+33');expect(host.querySelector('[data-channel-id=p2] [type=radio]').checked).toBe(true);expect(session.save).not.toHaveBeenCalled();
});

test('a record re-render keeps the open editor and its buttons until its channels change',()=>{
  mount();click('[data-contact-edit]');input('[data-channel-id=p2] [data-channel-field=label]','Bureau');
  const add=host.querySelector('[data-contact-add=emails]');controller.sync(record);
  expect(host.querySelector('[data-contact-add=emails]')).toBe(add);expect(host.querySelector('[data-channel-id=p2] [data-channel-field=label]').value).toBe('Bureau');
  session.cancel();controller.sync(record);
  expect(host.querySelector('[data-contact-add=emails]')).not.toBe(add);expect(host.querySelector('[data-channel-id=p2] [data-channel-field=label]').value).toBe('Travail');
});
test.each([
  ['a phone','[data-channel-id=p1] [data-channel-field=number]','622222222'],
  ['an e-mail','[data-channel-id=e1] [data-channel-field=email]','b@example.test'],
])('typing %s then pressing ✓ once saves the contact (#1300)',async(_kind,selector,value)=>{
  mount();click('[data-contact-edit]');input(selector,value);
  const pressed=host.querySelector('[data-contact-edit] i');
  // The mousedown on the icon moves focus: the field fires change, then the record re-renders around the card.
  input(selector,value,'change');controller.sync(record);
  // A browser sends the click only if the pressed node is still in the document at mouseup.
  expect(pressed.isConnected).toBe(true);pressed.click();await flush();
  expect(session.saveFields).toHaveBeenCalledTimes(1);
  expect(host.querySelector('[data-contact-edit]').getAttribute('aria-pressed')).toBe('false');
  expect(host.querySelector('[data-contact-edit] .fa-pen')).not.toBeNull();
});
test('the application locks the card (options.readOnly, a trashed contact)',()=>{
  let trashed=true;options.readOnly=()=>trashed;mount();
  expect(host.querySelector('[data-contact-edit]').disabled).toBe(true);
  trashed=false;controller.syncLock();expect(host.querySelector('[data-contact-edit]').disabled).toBe(false);
});
test('contact header saves and cancels channel fields only, retaining unrelated parent drafts',async()=>{
  const fields=['contactPhones','contactEmails'];session.set('firstName','Unrelated draft');
  session.saveFields.mockImplementation(async scope=>{const fresh=clone(session.record);for(const key of scope)fresh[key]=clone(session.draft[key]);session.record=fresh;return fresh;});
  session.cancelFields.mockImplementation(scope=>{for(const key of scope)session.set(key,session.record[key]);});
  mount();click('[data-contact-edit]');expect(host.querySelector('.card-heading [data-contact-edit]').getAttribute('aria-label')).toBe('Enregistrer les coordonnées');expect(host.querySelector('.contact-inline-footer')).toBeNull();input('[data-channel-id=p2] [data-channel-field=label]','Saved label');click('[data-contact-edit]');await flush();
  expect(session.saveFields).toHaveBeenCalledWith(fields);expect(session.save).not.toHaveBeenCalled();expect(session.draft.firstName).toBe('Unrelated draft');expect(session.record.firstName).toBe('Amina');
  click('[data-contact-edit]');input('[data-channel-id=p2] [data-channel-field=label]','Discarded label');click('[data-contact-cancel]');
  expect(session.cancelFields).toHaveBeenCalledWith(fields);expect(session.cancel).not.toHaveBeenCalled();expect(session.draft.firstName).toBe('Unrelated draft');expect(session.draft.contactPhones[1].label).toBe('Saved label');expect(host.querySelector('[data-contact-cancel]').hidden).toBe(true);expect(host.querySelector('[data-contact-edit]').getAttribute('aria-pressed')).toBe('false');
});
test('validation rejects duplicate recipients, invalid phone and ambiguous radio selection',()=>{
  const validate=window.TriplanContactChannels.validate;
  const invalid=clone(record);invalid.contactPhones[1].whatsapp=true;expect(()=>validate(invalid)).toThrow('WhatsApp');
  invalid.contactPhones[1].whatsapp=false;invalid.contactPhones[1].number='123';expect(()=>validate(invalid)).toThrow('9 à 10');
  invalid.contactPhones=record.contactPhones;invalid.contactEmails.push({id:'e2',email:'A@example.test',primary:false});expect(()=>validate(invalid)).toThrow('déjà');
});
test('parent save/cancel reconciles retained channel editor without stale values',()=>{
  mount();click('[data-contact-edit]');input('[data-channel-id=p1] [data-channel-field=number]','622222222');
  session.cancel();controller.sync(record);
  expect(host.querySelector('[data-channel-id=p1] [data-channel-field=number]').value).toBe('600000000');
  session.readOnly=true;controller.syncLock();expect(host.querySelector('[data-contact-add]').disabled).toBe(true);
});
test('quick editor reads the canonical contact and saves identity plus channels independently',async()=>{
  mount(true);expect(host.querySelector('[role=status]').getAttribute('aria-label')).toContain('Chargement');await flush();
  click('[data-contact-edit]');input('[data-contact-identity=firstName]','Nouvelle');input('[data-channel-id=p1] [data-channel-field=number]','622222222');
  expect(controller.hasDraft()).toBe(true);click('[data-contact-edit]');await flush();
  expect(session.save).toHaveBeenCalledTimes(1);expect(options.onContactSaved).toHaveBeenCalledWith(expect.objectContaining({firstName:'Nouvelle',contactPhones:expect.arrayContaining([expect.objectContaining({number:'622222222'})])}));
  expect(host.querySelector('[data-contact-edit]').getAttribute('aria-pressed')).toBe('false');expect(controller.hasDraft()).toBe(false);
});

test('an unrelated lead draft still permits quick contact editing but blocks relink and creation',async()=>{
  options.canEdit=jest.fn(()=>false);options.canEditContact=()=>true;options.modal=jest.fn();
  mount(true);await flush();
  expect(host.querySelector('[data-contact-link]').disabled).toBe(true);
  expect(host.querySelector('[data-contact-edit]').disabled).toBe(false);
  click('[data-contact-link]');expect(options.modal).not.toHaveBeenCalled();
  click('[data-contact-edit]');input('[data-contact-identity=firstName]','Independent contact draft');click('[data-contact-edit]');await flush();
  expect(session.saveFields).toHaveBeenCalledTimes(1);expect(session.record.firstName).toBe('Independent contact draft');
  expect(window.TriplanNextData.relinkContact).not.toHaveBeenCalled();
});

test('a picker opened before a lead becomes dirty cannot create or relink a contact',async()=>{
  jest.useFakeTimers();let clean=true;options.canEdit=()=>clean;options.canEditContact=()=>true;
  const modal=document.querySelector('dialog');modal.close=jest.fn();options.modal=(_title,panel)=>modal.replaceChildren(panel);
  window.TriplanNextConfig={creationTypes:{contact:true}};window.CrmCreate={open:jest.fn()};
  window.TriplanNextData.searchContacts.mockResolvedValue({items:[{id:9,label:'Other contact'}]});
  mount(true);await flush();click('[data-contact-link]');const search=modal.querySelector('input');search.value='Other';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(200);await flush();
  clean=false;controller.syncLock();modal.querySelector('[data-contact-create-link]').click();await flush();
  expect(window.CrmCreate.open).not.toHaveBeenCalled();expect(options.notify).toHaveBeenCalledWith(expect.stringContaining('avant de changer'));
  modal.querySelector('.contact-link-option').click();await flush();
  expect(options.confirm).not.toHaveBeenCalled();expect(window.TriplanNextData.relinkContact).not.toHaveBeenCalled();
  delete window.CrmCreate;delete window.TriplanNextConfig;
});
test('quick save failures preserve fields and draft, and cannot silently close or resend',async()=>{
  session.save.mockRejectedValueOnce(Error('Conflit de version'));mount(true);await flush();click('[data-contact-edit]');input('[data-contact-identity=lastName]','À conserver');click('[data-contact-edit]');await flush();
  expect(controller.hasDraft()).toBe(true);expect(host.textContent).toContain('Conflit de version');expect(host.querySelector('[data-contact-identity=lastName]').value).toBe('À conserver');
  session.readOnly=true;controller.syncLock();expect(host.querySelector('[data-contact-edit]').disabled).toBe(true);
});
test('destroy releases only the embedded session, not the parent Contact session',async()=>{
  mount();controller.destroy();expect(session.release).not.toHaveBeenCalled();controller=null;
  mount(true);await flush();controller.destroy();expect(session.release).toHaveBeenCalledTimes(1);controller=null;
});
test('link picker requires a clean draft and merges target plus lead claims on save',async()=>{
  jest.useFakeTimers();const target=makeSession({...record,id:9});window.TriplanNextEditor.create.mockReturnValueOnce(session).mockReturnValueOnce(target);
  const modal=document.querySelector('dialog');modal.close=jest.fn(()=>{modal.open=false;});options.modal=(_title,panel)=>{modal.replaceChildren(panel);modal.open=true;};
  options.guardedAction=jest.fn(async callback=>callback({42:{token:'token',revision:1},8:{token:'token',revision:1}}));options.refresh=jest.fn(async()=>{});
  window.TriplanNextData.searchContacts.mockResolvedValue({items:[{id:9,label:'Autre contact',identity:'contact@example.test'}]});
  window.TriplanNextData.contact.mockImplementation(async id=>({...clone(record),id}));
  mount(true);await flush();click('[data-contact-link]');const search=modal.querySelector('input');search.value='Autre';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(200);await flush();
  modal.querySelector('.contact-link-option').click();await flush();
  expect(window.TriplanNextData.relinkContact).toHaveBeenCalledWith(expect.objectContaining({id:42,contactId:8}),9,{claims:expect.objectContaining({42:expect.anything(),8:expect.anything(),9:expect.anything()})});
  expect(options.refresh).toHaveBeenCalled();expect(target.release).toHaveBeenCalled();
});
