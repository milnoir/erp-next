/* Contacts module (#1117): the channel card on its own, as any CRM Next application runs it (no Triplan file). */
const fs=require('fs');
const path=require('path');
const bundle=name=>window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8'));
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const clone=value=>JSON.parse(JSON.stringify(value));
let host,record,session,controller;
function makeSession(initial) {
  let draft=clone(initial),dirty=false;
  const api={record:clone(initial),get draft(){return draft;},readOnly:false,busy:false,error:'',conflicts:[],
    dirty:()=>dirty,set:jest.fn((key,value)=>{draft[key]=clone(value);dirty=true;}),load:jest.fn(async()=>draft),refresh:jest.fn(),release:jest.fn(async()=>{}),
    saveFields:jest.fn(async()=>{api.record=clone(draft);dirty=false;return clone(draft);}),cancelFields:jest.fn(()=>{draft=clone(api.record);dirty=false;}),resolve:jest.fn()};
  return api;
}
function load(settings={}) {
  window.TriplanNextConfig={phoneCountries:[{code:'+33',country:'France'},{code:'+212',country:'Maroc'}],...settings};
  if(settings.i18n){bundle('i18n.js');bundle('i18n/en/core.js');bundle('i18n/en/contacts.js');}
  bundle('contact-channels.js');
}
beforeEach(()=>{
  window.crypto.randomUUID=()=>'new-1';
  document.body.innerHTML='<section></section>';host=document.querySelector('section');
  record={id:8,firstName:'Amina',lastName:'Test',genderCode:'F',gender:'Femme',birthday:'1990-01-01',
    contactPhones:[{id:'p1',label:'Mobile',country_code:'+212',number:'600000000',whatsapp:true}],
    contactEmails:[{id:'e1',label:'',email:'a@example.test',primary:true}]};
  session=makeSession(record);
  window.TriplanNextEditor={create:jest.fn(()=>session)};window.TriplanNextFormat={date:value=>value};window.PrototypeControls={enhance(){},release(){}};
  load();
});
afterEach(()=>{controller?.destroy();controller=null;});
const click=selector=>host.querySelector(selector).click();

test('a contact\'s own card edits its channels in the open record\'s session, new phones in the first country', () => {
  controller=window.CrmNextContactChannels.mount(host,record,{getSession:()=>session,canEdit:()=>true});
  expect(host.querySelector('h3').textContent).toBe('Contact');
  expect(host.querySelectorAll('.contact-channel')).toHaveLength(2);
  expect(host.querySelector('.contact-channel-primary').textContent).toBe('WhatsApp');
  expect(host.querySelector('[data-contact-identity],[data-contact-link],[data-contact-open]')).toBeNull();
  click('[data-contact-edit]');click('[data-contact-add=phones]');
  expect(session.draft.contactPhones[1]).toEqual({id:'new-1',label:'',country_code:'+33',number:'',whatsapp:false});
  expect(host.querySelector('[data-channel-id="new-1"] select').selectedOptions[0].textContent).toBe('France · +33');
  expect(()=>controller.validate()).toThrow('Saisissez un numéro de 9 à 10 chiffres et son indicatif.');
});

test('a linked card opens the linked contact\'s own session; links and opening come only from the application', async () => {
  const api={contact:jest.fn(async id=>({...clone(record),id}))};
  controller=window.CrmNextContactChannels.mount(host,{id:5,contactId:8},{linked:{},api,canEdit:()=>true});
  await flush();
  expect(api.contact).toHaveBeenCalledWith(8);
  expect(window.TriplanNextEditor.create).toHaveBeenCalledWith('contact',expect.objectContaining({id:8}),api,expect.any(Object));
  expect(host.querySelector('h3').textContent).toBe('Contact lié');
  expect(host.querySelector('.contact-quick-summary dd.gender-indicator--female').textContent).toBe('Femme');
  expect(host.querySelector('[data-contact-link],[data-contact-open]')).toBeNull();
  click('[data-contact-edit]');
  expect(host.querySelector('[data-contact-identity=firstName]').value).toBe('Amina');
  controller.destroy();controller=null;
  expect(session.release).toHaveBeenCalledTimes(1);
});

test('the application\'s picker gets the card, whose work keeps it busy and shows its error', async () => {
  const link=jest.fn(),openContact=jest.fn(),notify=jest.fn(),api={contact:jest.fn(async id=>({...clone(record),id}))};
  controller=window.CrmNextContactChannels.mount(host,{id:5,contactId:8},{linked:{link},api,openContact,notify,canEdit:()=>true});
  await flush();
  click('[data-contact-open]');expect(openContact).toHaveBeenCalledWith(8);
  click('[data-contact-link]');
  const card=link.mock.calls[0][0];
  expect(card.record()).toEqual({id:5,contactId:8});
  expect([card.locked(),card.dirty(),card.dead()]).toEqual([false,false,false]);
  await card.run(async()=>{expect(host.querySelector('[data-contact-link]').disabled).toBe(true);throw Error('Refusé');});
  expect(host.querySelector('.contact-inline-status').textContent).toBe('Refusé');
  expect(notify).toHaveBeenCalledWith('Refusé');
  expect(host.querySelector('[data-contact-link]').disabled).toBe(false);
  session.set('firstName','Brouillon');click('[data-contact-link]');
  expect(link).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications du contact.');
});

test('the card speaks the user\'s language', () => {
  load({i18n:{locale:'en'}});
  controller=window.CrmNextContactChannels.mount(host,record,{getSession:()=>session,canEdit:()=>true});
  expect(host.querySelector('[data-contact-edit]').getAttribute('aria-label')).toBe('Edit the contact details');
  expect(host.querySelector('[data-copy]').getAttribute('aria-label')).toBe('Copy the number');
  click('[data-contact-edit]');
  expect(host.querySelector('[data-contact-add=phones]').textContent.trim()).toBe('Add a number');
  expect(host.querySelector('[data-channel-id=p1] [data-channel-field=label]').getAttribute('aria-label')).toBe('Label Phones 1');
  const duplicate={...clone(record),contactEmails:[...record.contactEmails,{id:'e2',email:'A@example.test',primary:false}]};
  expect(()=>window.CrmNextContactChannels.validate(duplicate)).toThrow('This email is already in the contact.');
});
