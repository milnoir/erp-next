const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const rows=()=>[
  {id:'message-9',messageId:9,channel:'WhatsApp',incoming:true,title:'Bonjour,\nje confirme',date:'2026-11-17 10:00:00',source:'Message reçu',status:'Reçu'},
  {id:'message-7',messageId:7,channel:'Email',incoming:false,title:'Confirmation',date:'2026-11-15 09:00:00',source:'CRM manuel',status:'Ouvert'},
];
const steps={message:{id:7,channel:'email',direction:'out',lead_id:42,address:'nadia@example.com',text:'Bonjour Nadia,\nvotre place est confirmée.',error:'Boîte pleine'},
  events:[{event:'sent',label:'Envoyé',detail:'',at:'2026-11-15 09:00:00'},{event:'opened',label:'Ouvert',detail:'Ouverture 2',at:'2026-11-15 10:05:00'}]};
let read$;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';
  read$=jest.fn().mockResolvedValue(steps);
  window.CrmNextTransport={read:read$};
  delete window.TriplanNextMessageTimeline;delete window.TriplanNextContactMessages;
  window.eval(read('message-timeline.js'));window.eval(read('contact-messages.js'));
});
const host=()=>document.querySelector('[data-host]');
const button=id=>document.querySelector('[data-message-toggle="'+id+'"]');
const panel=id=>document.getElementById(button(id).getAttribute('aria-controls'));

test('a journal row is a button that opens its steps: text, address, error and each step with its time (#962)',async()=>{
  document.body.innerHTML='<div id="messages">'+rows().map(item=>window.TriplanNextMessageTimeline.row(item,{recordId:42})).join('')+'</div>';
  expect(button(7).getAttribute('aria-expanded')).toBe('false');
  expect(panel(7).hidden).toBe(true);
  expect(button(7).querySelector('.message-title').textContent).toBe('Confirmation');
  await window.TriplanNextMessageTimeline.toggle(button(7));
  expect(read$).toHaveBeenCalledWith('triplan_message_events',{message_id:7,record_id:42});
  expect(button(7).getAttribute('aria-expanded')).toBe('true');
  expect(panel(7).hidden).toBe(false);
  expect(panel(7).querySelector('.message-detail-text').textContent).toBe('Bonjour Nadia,\nvotre place est confirmée.');
  expect(panel(7).querySelector('.message-detail-meta').textContent).toBe('À : nadia@example.com');
  expect(panel(7).querySelector('.message-detail-error').textContent).toBe('Boîte pleine');
  expect([...panel(7).querySelectorAll('.message-steps li')].map(node=>node.textContent)).toEqual(['15/11/2026 09:00Envoyé','15/11/2026 10:05OuvertOuverture 2']);
  // The lead's own card links to no reservation.
  expect(panel(7).querySelector('[data-message-lead]')).toBeNull();
  await window.TriplanNextMessageTimeline.toggle(button(7));
  expect(panel(7).hidden).toBe(true);
  // A record redraw keeps an open row open, from the steps already read.
  await window.TriplanNextMessageTimeline.toggle(button(7));
  document.querySelector('#messages').innerHTML=rows().map(item=>window.TriplanNextMessageTimeline.row(item,{recordId:42})).join('');
  expect(button(7).getAttribute('aria-expanded')).toBe('true');
  expect(panel(7).querySelectorAll('.message-steps li')).toHaveLength(2);
  expect(read$).toHaveBeenCalledTimes(1);
});

test('a received email shows its subject, then its text with its steps (#978)',async()=>{
  read$.mockResolvedValueOnce({message:{id:10,channel:'email',direction:'in',lead_id:42,address:'nadia@example.com',text:'Bonjour,\nil reste <b>des places</b> ?',error:''},
    events:[{event:'received',label:'Reçu',detail:'',at:'2026-12-23 10:00:00'}],conversation_url:'/CRM/inbox?conversation=5'});
  document.body.innerHTML=window.TriplanNextMessageTimeline.row({id:'message-10',messageId:10,channel:'Email',incoming:true,title:'Voyage à Zanzibar',date:'2026-12-23 10:00:00',source:'Message reçu',status:'Reçu'},{recordId:42});
  await window.TriplanNextMessageTimeline.toggle(button(10));
  expect(button(10).querySelector('.message-title').textContent).toBe('Voyage à Zanzibar');
  expect(panel(10).querySelector('.message-detail-text').textContent).toBe('Bonjour,\nil reste <b>des places</b> ?');
  expect(panel(10).querySelector('.message-detail-meta').textContent).toBe('De : nadia@example.com');
  expect(panel(10).querySelector('a.message-detail-lead').getAttribute('href')).toBe('/CRM/inbox?conversation=5');
});

test('a received message shows who sent it; a failed read is retried on the next opening; old log rows stay plain (#962)',async()=>{
  read$.mockRejectedValueOnce(new Error('Réseau')).mockResolvedValueOnce({message:{id:9,channel:'whatsapp',direction:'in',lead_id:42,address:'212612345678',text:'Bonjour,\nje confirme',error:''},
    events:[{event:'received',label:'Reçu',detail:'',at:'2026-11-17 10:00:00'}]});
  document.body.innerHTML='<div id="messages">'+window.TriplanNextMessageTimeline.row(rows()[0],{recordId:42})
    +window.TriplanNextMessageTimeline.row({id:'email-3',channel:'Email',title:'Ancien',date:'',source:'',status:'Envoyé'},{recordId:42})+'</div>';
  expect(document.querySelectorAll('button.message')).toHaveLength(1);
  expect(document.querySelector('div.message').textContent).toContain('Ancien');
  await window.TriplanNextMessageTimeline.toggle(button(9));
  expect(panel(9).textContent).toBe('Étapes indisponibles. Cliquez de nouveau pour réessayer.');
  await window.TriplanNextMessageTimeline.toggle(button(9));
  await window.TriplanNextMessageTimeline.toggle(button(9));
  expect(read$).toHaveBeenCalledTimes(2);
  // The person's own words are the row's title: the panel shows the number and the steps, not the text again.
  expect(panel(9).querySelector('.message-detail-text')).toBeNull();
  expect(panel(9).querySelector('.message-detail-meta').textContent).toBe('De : +212612345678');
  expect(panel(9).querySelector('.message-steps').textContent).toBe('17/11/2026 10:00Reçu');
});

test('the contact card lists the contact\'s messages with channel chips and a link to each message\'s reservation (#962)',async()=>{
  const controller=window.TriplanNextContactMessages.mount(host(),{id:8,messageJournal:{total:140,ready:true,rows:rows()}});
  expect(host().hidden).toBe(false);
  expect(host().querySelector('h3').textContent).toBe('Messages 140');
  expect([...host().querySelectorAll('[data-contact-message-channel]')].map(node=>node.textContent)).toEqual(['Tout · 2','WhatsApp · 1','Email · 1']);
  expect(host().querySelector(':scope > .field-hint').textContent).toBe('Les 2 messages les plus récents sont affichés.');
  host().querySelector('[data-contact-message-channel="Email"]').focus();
  host().querySelector('[data-contact-message-channel="Email"]').click();
  expect([...host().querySelectorAll('button.message .message-title')].map(node=>node.textContent)).toEqual(['Confirmation']);
  // The chip keeps the focus after the redraw.
  expect(document.activeElement).toBe(host().querySelector('[data-contact-message-channel="Email"]'));
  expect(host().querySelector('[data-contact-message-channel="Email"]').getAttribute('aria-pressed')).toBe('true');
  await window.TriplanNextMessageTimeline.toggle(button(7));
  expect(read$).toHaveBeenCalledWith('triplan_message_events',{message_id:7,record_id:8});
  expect(panel(7).querySelector('[data-message-lead="42"]').textContent).toBe('Réservation #42');
  // A record re-read after a save carries no messages: the card keeps the last ones, and the open row stays open.
  controller.sync({id:8});
  expect(host().hidden).toBe(false);
  expect(button(7).getAttribute('aria-expanded')).toBe('true');
  // One channel only (WhatsApp reserved): no chips. Not taken over yet: hidden.
  controller.sync({id:8,messageJournal:{total:1,ready:true,rows:[rows()[1]]}});
  expect(host().querySelector('.message-filters')).toBeNull();
  expect(host().querySelector('.field-hint')).toBeNull();
  controller.sync({id:8,messageJournal:{total:0,ready:true,rows:[]}});
  expect(host().textContent).toContain('Aucun message envoyé ni reçu.');
  controller.sync({id:8,messageJournal:{total:3,ready:false,rows:[]}});
  expect(host().hidden).toBe(true);
  controller.sync({id:8,messageJournal:null});
  expect(host().hidden).toBe(true);
  await flush();
});
test('a message of an inbox conversation opens it, for those who may open the inbox (#980)',async()=>{
  read$.mockResolvedValueOnce({...steps,conversation_url:'https://staging.triplan.ma/CRM/inbox?conversation=5'}).mockResolvedValueOnce({...steps,conversation_url:''});
  document.body.innerHTML='<div id="messages">'+rows().map(item=>window.TriplanNextMessageTimeline.row(item,{recordId:43})).join('')+'</div>';
  await window.TriplanNextMessageTimeline.toggle(button(7));
  const link=panel(7).querySelector('a.message-detail-lead');
  expect([link.textContent,link.getAttribute('href')]).toEqual(['Ouvrir la conversation','https://staging.triplan.ma/CRM/inbox?conversation=5']);
  // No conversation, or no access to the inbox: no link.
  await window.TriplanNextMessageTimeline.toggle(button(9));
  expect(panel(9).querySelector('a.message-detail-lead')).toBeNull();
});
