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
  window.CrmNextConfig={phoneCountries:[{code:'+33',country:'France'},{code:'+212',country:'Maroc'}],...settings};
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
  window.CrmNextEditor={create:jest.fn(()=>session)};window.CrmNextFormat={date:value=>value};window.CrmNextControls={enhance(){},release(){}};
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
  // #1299: the example names no country.
  expect(host.querySelector('[data-channel-field=email]').placeholder).toBe('nom@exemple.com');
  expect(()=>controller.validate()).toThrow('Saisissez un numéro de 9 à 10 chiffres et son indicatif.');
});

test('a linked card opens the linked contact\'s own session; links and opening come only from the application', async () => {
  const api={contact:jest.fn(async id=>({...clone(record),id}))};
  controller=window.CrmNextContactChannels.mount(host,{id:5,contactId:8},{linked:{},api,canEdit:()=>true});
  await flush();
  expect(api.contact).toHaveBeenCalledWith(8);
  expect(window.CrmNextEditor.create).toHaveBeenCalledWith('contact',expect.objectContaining({id:8}),api,expect.any(Object));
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
  expect(host.querySelector('[data-channel-field=email]').placeholder).toBe('name@example.com');
  const duplicate={...clone(record),contactEmails:[...record.contactEmails,{id:'e2',email:'A@example.test',primary:false}]};
  expect(()=>window.CrmNextContactChannels.validate(duplicate)).toThrow('This email is already in the contact.');
});

describe('the module\'s own contacts (#1117)', () => {
  const ROW={id:60001,first_name:'Amina',last_name:'Test',gender:'F',birthday:'1990-01-01',city:'Lyon',address:'1 rue A',notes:'Rappeler\nlundi',status:'active',status_label:'Actif',trashed:false,created:'2026-12-01',
    contact_phones:[{id:'p1',label:'',country_code:'+33',number:'612345678',whatsapp:true}],contact_emails:[],channels_version:'v9',email:'',phone:'612345678',country_code:'+33'};
  const STATUSES=[['active','Actif','#17613d'],['new','Nouveau','#586a78']];
  // The suite's earlier English test leaves English loaded: back to French.
  beforeEach(()=>load({i18n:{locale:'fr'}}));
  afterEach(()=>{delete window.CrmNextTransport;delete window.CrmNextContactData;delete window.CrmNextContactRecord;});

  test('requests use crm_next_contacts and a contact becomes the record editor\'s contact', async () => {
    const read=jest.fn(async(action,values)=>{
      if(values.operation==='list')return {rows:[ROW],total:3,filtered:1};
      if(values.operation==='create')return {id:60002};
      return Object.defineProperty({contact:{...ROW}},'__revisions',{value:{60001:4}});
    });
    window.CrmNextTransport={read,presence:jest.fn()};bundle('contact-data.js');
    const api=window.CrmNextContactData,signal=new AbortController().signal,claims={60001:{token:'t'.repeat(24),revision:4}};
    const contact=await api.contact(60001,{signal});
    expect(contact).toMatchObject({id:60001,name:'Amina Test',firstName:'Amina',genderCode:'F',statusSlug:'active',status:'Actif',notes:'Rappeler\nlundi',channelsVersion:'v9',revisions:{60001:4},trashed:false});
    expect(await api.list({start:20,length:10,search:'ami',filters:{city:'Lyon'},sort:{col:'full_name',dir:'asc'},status:'active',trash:true},signal)).toEqual({rows:[ROW],total:3,filtered:1,
      requestPayload:{action:'crm_next_contacts',operation:'list',start:20,length:10,search:'ami',status:'active',trash:1,order:'full_name',dir:'asc',filters:'{"city":"Lyon"}'}});
    await api.updateContact(contact,{firstName:'Amira',notes:'',contactPhones:[]},{claims});
    await api.trash(60001);
    expect(await api.create({first_name:'A'},'key-12345678')).toEqual({id:60002});
    expect(read.mock.calls.slice(2)).toEqual([
      ['crm_next_contacts',{operation:'save',id:60001,patch:JSON.stringify({first_name:'Amira',notes:'',contact_phones:[],contact_emails:[],channels_version:'v9'}),_crm_presence:JSON.stringify(claims)},undefined,'POST',{write:true}],
      ['crm_next_contacts',{operation:'trash',id:60001,_crm_presence:''},undefined,'POST',{write:true}],
      ['crm_next_contacts',{operation:'create',payload:'{"first_name":"A"}',request_key:'key-12345678'},undefined,'POST',{write:true}]]);
    await expect(api.contact(0)).rejects.toThrow('Identifiant invalide.');
    await expect(api.updateContact({...contact,channelsVersion:''},{contactEmails:[]})).rejects.toThrow('Rechargez le contact avant de modifier ses coordonnées.');
  });

  test('the record edits identity and notes block by block in the open record\'s session; a trashed contact is read only', async () => {
    window.CrmNextTransport={read:jest.fn(),presence:jest.fn()};bundle('contact-data.js');bundle('contact-record.js');
    const contact=window.CrmNextContactData.model(ROW),onSaved=jest.fn(),notify=jest.fn();
    host.innerHTML=window.CrmNextContactRecord.render(contact);
    expect(host.querySelector('#record-name').textContent).toBe('Amina Test');
    expect(host.querySelector('[data-contact-channels]')).not.toBeNull();
    expect(host.querySelector('.record-edit-state')).toBeNull();
    session=makeSession(contact);
    const options={getSession:()=>session,statuses:STATUSES,notify,onSaved};
    const identity=window.CrmNextContactRecord.mount(host.querySelector('[data-contact-identity]'),'identity',contact,options);
    const notes=window.CrmNextContactRecord.mount(host.querySelector('[data-contact-notes]'),'notes',contact,options);
    expect([...host.querySelectorAll('[data-contact-identity] dd')].map(node=>node.textContent)).toEqual(['Amina','Test','Actif','Femme','1990-01-01','Lyon','1 rue A']);
    expect(host.querySelector('[data-contact-notes] .crm-contact-notes').textContent).toBe('Rappeler\nlundi');
    host.querySelector('[data-contact-identity] [data-block-edit]').click();
    const first=host.querySelector('[data-contact-identity] input[name=firstName]');
    first.value='Amira';first.dispatchEvent(new Event('input',{bubbles:true}));
    expect(session.set).toHaveBeenCalledWith('firstName','Amira');
    expect(identity.hasDraft()).toBe(true);
    expect(host.querySelector('[data-contact-notes] textarea')).toBeNull();
    host.querySelector('[data-contact-identity] [data-block-edit]').click();await flush();
    expect(session.saveFields).toHaveBeenCalledWith(window.CrmNextContactRecord.blocks.identity);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({firstName:'Amira'}));
    expect(notify).toHaveBeenCalledWith('Modifications enregistrées');
    expect(host.querySelector('[data-contact-identity] input')).toBeNull();
    identity.destroy();notes.destroy();
    const trashed=window.CrmNextContactData.model({...ROW,trashed:true});
    host.innerHTML=window.CrmNextContactRecord.render(trashed);
    expect(host.querySelector('.record-edit-state').textContent).toBe('Ce contact est dans la corbeille. Restaurez-le pour le modifier.');
    const block=window.CrmNextContactRecord.mount(host.querySelector('[data-contact-notes]'),'notes',trashed,options);
    expect(host.querySelector('[data-contact-notes] [data-block-edit]').disabled).toBe(true);
    block.destroy();
  });
});
