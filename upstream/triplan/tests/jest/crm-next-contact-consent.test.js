const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const consents=(extra={})=>({
  addresses:[
    {channel:'email',channel_label:'Email',address:'nadia@example.com',status:'granted',status_label:'Accordé',topics:['Voyages en groupe','Boutique'],
      source_label:'Formulaire de réservation',proof:'Case cochée',at:'2026-11-02T10:00:00+00:00',allowed:false,blocked_label:'Rebond définitif'},
    {channel:'whatsapp',channel_label:'WhatsApp',address:'+212612345678',status:'none',status_label:'Aucun',topics:[],source_label:'',proof:'',at:'',allowed:false,blocked_label:''},
  ],
  suppressions:[{channel_label:'Email',address:'nadia@example.com',reason:'hard_bounce',label:'Rebond définitif',source_label:'Service d’envoi des emails',detail:'NoEmail',at:'2026-11-20T08:00:00+00:00'}],
  history:[
    {channel_label:'Email',address:'nadia@example.com',action:'suppressed',label:'Ajout à la liste de suppression',reason_label:'Rebond définitif',topics:[],source_label:'Service d’envoi des emails',proof:'NoEmail',lead_id:0,by:'',at:'2026-11-20T08:00:00+00:00'},
    {channel_label:'Email',address:'nadia@example.com',action:'granted',label:'Consentement donné',reason_label:'',topics:['Voyages en groupe','Boutique'],source_label:'Formulaire de réservation',proof:'Case cochée',lead_id:55,by:'',at:'2026-11-02T10:00:00+00:00'},
  ],...extra});
let host,openLead;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';host=document.querySelector('[data-host]');
  openLead=jest.fn();
  delete window.TriplanNextContactConsent;window.eval(read('contact-consent.js'));
});
const mount=(value={id:7,consents:consents()})=>window.TriplanNextContactConsent.mount(host,value,{openLead});
const texts=selector=>[...host.querySelectorAll(selector)].map(node=>node.textContent.trim());

test('the card shows each address with its consent, why marketing is blocked, the suppression list and the history (#960)',()=>{
  mount();
  expect(host.hidden).toBe(false);
  expect(host.querySelector('h3').textContent).toBe('Consentements marketing');
  expect(texts('.consent-channel')).toEqual(['Emailnadia@example.com','WhatsApp+212612345678']);
  expect(texts('.consent-address-head > span:last-child')).toEqual(['Accordé','Aucun']);
  expect(host.querySelector('.consent-address-head .badge').className).toBe('badge');
  expect(host.querySelectorAll('.consent-address')[1].querySelector('.badge').className).toBe('badge neutral');
  expect(texts('.consent-meta')).toEqual(['Voyages en groupe, Boutique · Formulaire de réservation · 02/11/2026']);
  expect(texts('.consent-blocked')).toEqual(['Envois marketing bloqués : Rebond définitif']);
  expect(texts('.consent-suppressions li')).toEqual(['Rebond définitifEmail nadia@example.com · Service d’envoi des emails · NoEmail · 20/11/2026']);
  const history=host.querySelector('[data-consent-history]');
  expect(history.open).toBe(false);
  expect(history.querySelector('summary').textContent).toBe('Historique (2)');
  expect(texts('.consent-history li strong')).toEqual(['Ajout à la liste de suppression · Rebond définitif','Consentement donné']);
  expect(texts('.consent-history time')).toEqual(['20/11/2026','02/11/2026']);
  // A consent taken on a booking opens that booking.
  host.querySelector('[data-consent-lead]').click();
  expect(openLead).toHaveBeenCalledWith(55);
});

test('the card waits for the history read, keeps it through a record re-read and stays open across reads',()=>{
  const controller=mount({id:7});
  expect(host.hidden).toBe(true);
  controller.sync({id:7,consents:consents()});
  expect(host.hidden).toBe(false);
  const details=host.querySelector('[data-consent-history]');
  details.open=true;details.dispatchEvent(new Event('toggle'));
  // A save re-reads the record without consents: the card keeps the last ones, untouched.
  controller.sync({id:7,name:'Nadia'});
  expect(host.querySelector('[data-consent-history]')).toBe(details);
  // A new history read redraws only what changed, keeping the history open.
  controller.sync({id:7,consents:consents({suppressions:[]})});
  expect(host.querySelector('.consent-suppressions')).toBeNull();
  expect(host.querySelector('[data-consent-history]').open).toBe(true);
  expect(controller.busy()).toBe(false);expect(controller.hasDraft()).toBe(false);
});

test('a contact without addresses or history says so',()=>{
  mount({id:7,consents:{addresses:[],suppressions:[],history:[]}});
  expect(texts('.field-hint')).toEqual(['Aucune adresse email ni numéro WhatsApp.','Aucun consentement enregistré.']);
  expect(host.querySelector('[data-consent-history]')).toBeNull();
});

test('values are escaped',()=>{
  mount({id:7,consents:consents({addresses:[{channel:'email',channel_label:'Email',address:'<img src=x onerror=alert(1)>@x.com',status:'withdrawn',status_label:'Retiré',topics:[],source_label:'<b>x</b>',at:''}]})});
  expect(host.querySelector('img')).toBeNull();
  expect(host.querySelector('.consent-address .badge').className).toBe('badge is-danger');
  expect(texts('.consent-meta')).toEqual(['<b>x</b>']);
});
