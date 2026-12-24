const fs=require('fs');
const path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/inbox-page.js'),'utf8');
const NOW='2026-12-11 12:00:00';
const conversation=(id,name,extra={})=>({id,channel:'whatsapp',address:'2126000000'+id,phone:'+212 6 00 00 00 0'+id,name,contact:null,lead:null,status:'open',status_label:'Ouverte',
  unread:0,last_at:'2026-12-11 11:00:00',last_message_id:id*10,last_in_at:'2026-12-11 11:00:00',window:{open:true,ends_at:'2026-12-12 11:00:00'},
  preview:{direction:'in',text:'Bonjour',title:'Message',status:'received'},...extra});
const message=(id,direction,text,extra={})=>({id,channel:'whatsapp',direction,lead_id:0,title:direction==='in'?'Message':'relance_devis',text,source:'',source_label:'',
  status:direction==='in'?'received':'read',status_label:direction==='in'?'Reçu':'Lu',error:'',created_at:'2026-12-11 11:00:00',status_at:'',template:'',media:null,...extra});
const COMPOSER={live:true,text_max:4096,caption_max:1024,upload_max:0,simulated_note:'Mode simulé : hors production, seuls les numéros de test (« Clés API ») reçoivent les réponses.',
  files:{image:{types:['image/jpeg','image/png'],megabytes:5},document:{types:['application/pdf'],megabytes:100}}};
const TEMPLATES={hidden:1,live:true,note:'1 modèle avec image, vidéo, document, carrousel ou bouton spécial s’enverra avec les campagnes.',templates:[
  {id:'t1',name:'suivi_reservation',language:'fr',label:'Suivi de réservation',category:'UTILITY',category_label:'Utilitaire',header:'Votre voyage',
    body:'Bonjour {{first_name}}, votre réservation {{reference}} est confirmée.',footer:'Triplan',buttons:[{type:'URL',text:'Voir'}],blocked:'',cost:'Envoi ≈ 0,023 $ US',variables:[
      {key:'body:first_name',slot:'body',name:'first_name',index:null,label:'La variable {{first_name}} du message',value:'Salma',example:'Salma',max:1024},
      {key:'body:reference',slot:'body',name:'reference',index:null,label:'La variable {{reference}} du message',value:'',example:'TR-1',max:1024}]},
  {id:'t2',name:'promo_hiver',language:'fr',label:'promo_hiver',category:'MARKETING',category_label:'Marketing',header:'',body:'Bonjour {{1}}, -20 % cet hiver.',footer:'',buttons:[],
    blocked:'Les envois marketing sont désactivés dans les réglages.',variables:[{key:'body:1',slot:'body',name:'1',index:null,label:'La variable {{1}} du message',value:'Salma',example:'',max:1024}]}]};
let host,request,notice,list,threads,counts,composer,notes;
const PEOPLE=[{id:10,name:'Nadia Admin'},{id:32,name:'Salma Idrissi'},{id:33,name:'Samir Élaoui'}];

beforeEach(()=>{
  jest.useRealTimers();
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  localStorage.clear();
  history.replaceState(null,'','/CRM/inbox');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  counts={open:2,pending:1,resolved:0,unread:1,all:3};
  list=[conversation(1,'Salma Bennani',{unread:2,contact:{id:51,name:'Salma Bennani',url:'/CRM/crm-contacts?contact_id=51'},lead:{id:71,label:'Merzouga · Salma',url:'/CRM/leads?lead_id=71'},
    preview:{direction:'in',text:'Il reste des places ?',title:'Message',status:'received'}}),
    conversation(2,'+212 6 00 00 00 02',{last_at:'2026-12-10 18:00:00',last_in_at:'2026-12-09 10:00:00',window:{open:false,ends_at:'2026-12-10 10:00:00'},
      preview:{direction:'out',text:'',title:'Photo',status:'read'}})];
  threads={
    1:[message(11,'out','',{template:'relance_devis',title:'relance_devis',created_at:'2026-12-10 09:00:00',source_label:'Automatique'}),
      message(12,'in','*Bonjour*, voici le lien https://triplan.ma/voyage?x=1&y=2 <img src=x onerror=alert(1)>',{created_at:'2026-12-11 10:58:00'}),
      message(13,'in','Notre groupe',{created_at:'2026-12-11 11:00:00',media:{id:301,kind:'image',kind_label:'Photo',mime:'image/jpeg',name:'photo.jpg',size:182000,voice:false,
        state:'stored',state_label:'Disponible',error:'',inline:true,url:'/wp-admin/admin-ajax.php?action=triplan_marketing_inbox_media&id=301&nonce=n'}}),
      message(14,'in','',{created_at:'2026-12-11 11:01:00',media:{id:302,kind:'document',kind_label:'Document',mime:'application/pdf',name:'Programme.pdf',size:0,voice:false,
        state:'failed',state_label:'Téléchargement impossible',error:'Meta ne répond pas. Nouvel essai dans une heure.',inline:false,url:'/wp-admin/admin-ajax.php?id=302'}}),
      message(15,'out','Votre place est réservée.',{created_at:'2026-12-11 11:02:00',status:'failed',status_label:'Échec',error:'Numéro injoignable'})],
    2:[message(21,'in','Merci',{created_at:'2026-12-09 10:00:00'})],
  };
  notice=jest.fn();
  composer={...COMPOSER};
  notes={};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.open=false;this.dispatchEvent(new Event('close'));};
  request=jest.fn(async(operation,signal,fields)=>{
    if(operation==='list'){
      const owner=row=>row.assignee?.id||0;
      const rows=list.filter(row=>(fields.filter==='all'||row.status===fields.filter)&&(!fields.search||row.name.toLowerCase().includes(fields.search.toLowerCase()))
        &&(fields.scope!=='mine'||owner(row)===7)&&(fields.scope!=='unassigned'||owner(row)===0)&&(fields.scope!=='late'||row.waiting?.late));
      const open=list.filter(row=>row.status!=='resolved');
      return {conversations:rows.map(row=>({...row})),next:'',filter:fields.filter,counts,statuses:{},window_hours:24,now:NOW,scope:fields.scope,me:7,
        queues:{mine:open.filter(row=>owner(row)===7).length,unassigned:open.filter(row=>owner(row)===0).length,late:open.filter(row=>row.waiting?.late).length}};
    }
    if(operation==='thread'){
      const row=list.find(item=>item.id===Number(fields.id));
      if(!row)throw Error('Conversation introuvable.');
      if(fields.read==='1')row.unread=0;
      return {conversation:{...row},messages:threads[row.id].map(item=>({...item})),notes:(notes[row.id]||[]).map(item=>({...item})),before:'',now:NOW,composer:{...composer}};
    }
    if(operation==='reply'){
      const sent=message(90+threads[1].length,'out',fields.text,{source_label:'Boîte de réception',status:'accepted',status_label:'Envoyé',created_at:'2026-12-11 11:59:00'});
      threads[Number(fields.id)].push(sent);
      return {message:sent,notice:fields.file?'Fichier envoyé.':'Message envoyé.',sent:true};
    }
    if(operation==='templates')return JSON.parse(JSON.stringify(TEMPLATES));
    if(operation==='replying')return {replying:[]};
    if(operation==='mentions')return {people:PEOPLE.map(person=>({...person}))};
    if(operation==='note'){
      const ids=fields.mentions?fields.mentions.split(',').map(Number):[];
      const saved={id:900+Object.values(notes).flat().length,kind:'note',text:fields.text,created_at:'2026-12-11 11:59:30',by:'Karim Benali',mine:true,
        mentions:PEOPLE.filter(person=>ids.includes(person.id))};
      (notes[Number(fields.id)]=notes[Number(fields.id)]||[]).push(saved);
      return {note:saved};
    }
    if(operation==='template'){
      const sent=message(80,'out','*Votre voyage*\n\nBonjour Salma, votre réservation TR-42 est confirmée.',{template:'suivi_reservation',source_label:'Boîte de réception',created_at:'2026-12-11 11:59:00'});
      threads[Number(fields.id)].push(sent);
      return {message:sent,notice:'Modèle envoyé.',sent:true};
    }
    if(operation==='status'){const row=list.find(item=>item.id===Number(fields.id));row.status=fields.status;row.status_label={open:'Ouverte',pending:'En attente',resolved:'Résolue'}[fields.status];return {conversation:{...row}};}
    if(operation==='media')return {media:{...threads[1][3].media,state:'stored',state_label:'Disponible',error:'',size:96000,url:'/wp-admin/admin-ajax.php?action=triplan_marketing_inbox_media&id=302&nonce=n'}};
    throw Error('unexpected '+operation);
  });
  delete window.TriplanNextInbox;window.eval(source);
});
const pages=[];
afterEach(()=>{while(pages.length)pages.pop().destroy();});
const mount=async(options={})=>{const page=window.TriplanNextInbox.mount(host,{request,notice,...options});pages.push(page);await page.ready;await wait(0);return page;};
const wait=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const q=selector=>host.querySelector(selector);
const text=node=>node.textContent.replace(/\s+/g,' ').trim();
const texts=selector=>[...host.querySelectorAll(selector)].map(text);
const calls=operation=>request.mock.calls.filter(call=>call[0]===operation);
const click=async selector=>{q(selector).click();await wait(0);await wait(0);};

test('the list shows open conversations with their counts, preview and unread badge (#977)',async()=>{
  await mount();
  expect(calls('list')[0][2]).toEqual({filter:'open',search:'',scope:'all',after:''});
  expect(texts('[data-inbox-filter]')).toEqual(['Ouvertes 2','En attente 1','Résolues 0','Toutes 3']);
  expect(q('[data-inbox-filter="open"]').getAttribute('aria-pressed')).toBe('true');
  expect(texts('.inbox-name')).toEqual(['Salma Bennani','+212 6 00 00 00 02']);
  expect(texts('.inbox-item time')).toEqual(['11:00','Hier']);
  expect(text(q('.inbox-unread'))).toBe('2 non lus');
  expect(q('[data-inbox-open="1"]').classList.contains('is-unread')).toBe(true);
  // An unknown number shows WhatsApp's mark, a known contact their initials; what Triplan sent last reads « Vous : ».
  expect(text(q('[data-inbox-open="1"] .inbox-avatar'))).toBe('SB');
  expect(q('[data-inbox-open="2"] .inbox-avatar .fa-whatsapp')).not.toBeNull();
  expect(text(q('[data-inbox-open="2"] .inbox-preview'))).toBe('Vous : Photo');
  expect(text(q('.inbox-thread'))).toBe('Choisissez une conversation.');
  expect(q('.inbox').dataset.pane).toBe('list');
});

test('opening a conversation shows its messages by day, its links and window, and clears its unread count',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  expect(calls('thread')[0][2]).toEqual(expect.objectContaining({id:'1',before:''}));
  expect(new URL(location.href).searchParams.get('conversation')).toBe('1');
  expect(q('.inbox').dataset.pane).toBe('thread');
  expect(q('[data-inbox-open="1"]').getAttribute('aria-current')).toBe('true');
  expect(q('.inbox-unread')).toBeNull();
  expect(text(q('[data-inbox-title]'))).toBe('Salma Bennani');
  expect([...host.querySelectorAll('.inbox-links a')].map(link=>[link.getAttribute('href'),text(link)])).toEqual([['/CRM/crm-contacts?contact_id=51','Fiche contact'],['/CRM/leads?lead_id=71','Merzouga · Salma']]);
  expect(q('[data-inbox-status]').value).toBe('open');
  expect(texts('.inbox-day')).toEqual(['Hier','Aujourd’hui']);
  expect(q('[data-inbox-messages]').getAttribute('role')).toBe('log');
  expect([...host.querySelectorAll('.inbox-message')].map(node=>node.classList.contains('is-out')?'out':'in')).toEqual(['out','in','in','in','out']);
  // A template sent without its text shows its name; what Triplan sent shows WhatsApp's marks.
  expect(text(q('[data-message="11"] .inbox-text'))).toBe('Modèle « relance_devis »');
  expect(text(q('[data-message="11"] .inbox-source'))).toBe('Automatique');
  expect(q('[data-message="11"] .inbox-tick.is-read .fa-check-double')).not.toBeNull();
  expect(text(q('[data-message="15"] .inbox-error'))).toBe('Numéro injoignable');
  // WhatsApp formatting and links, never markup from the message.
  const body=q('[data-message="12"] .inbox-text');
  expect(body.querySelector('strong').textContent).toBe('Bonjour');
  expect(body.querySelector('img')).toBeNull();
  expect(body.textContent).toContain('<img src=x onerror=alert(1)>');
  const link=body.querySelector('a');
  expect([link.getAttribute('href'),link.getAttribute('rel'),link.target]).toEqual(['https://triplan.ma/voyage?x=1&y=2','noopener noreferrer nofollow','_blank']);
  // Media: a stored photo inline, a failed document with « Réessayer ».
  expect(q('[data-message="13"] img').getAttribute('src')).toContain('action=triplan_marketing_inbox_media');
  expect(q('[data-message="13"] img').alt).toBe('Photo reçue');
  expect(text(q('[data-message="14"] .inbox-file'))).toBe('DocumentMeta ne répond pas. Nouvel essai dans une heure.Réessayer');
  expect(text(q('.inbox-window'))).toBe('Fenêtre ouverte jusqu’à demain 11:00');
});

test('a closed window says only a template can be sent; « Réessayer » fetches the file again',async()=>{
  await mount();
  await click('[data-inbox-open="2"]');
  expect(text(q('.inbox-window'))).toBe('Fenêtre fermée : seul un modèle approuvé peut être envoyé');
  expect(q('.inbox-window').classList.contains('is-open')).toBe(false);
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-retry="302"]');
  expect(calls('media')[0][2]).toEqual({media_id:'302'});
  const file=q('[data-message="14"] a.inbox-file');
  expect([file.getAttribute('download'),text(file)]).toEqual(['Programme.pdf','Programme.pdf94 Ko']);
  expect(notice).not.toHaveBeenCalled();
});

test('the status changes from the conversation and a refused change goes back',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  const select=q('[data-inbox-status]');
  select.value='pending';select.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(0);await wait(0);
  expect(calls('status')[0][2]).toEqual({id:'1',status:'pending'});
  expect(notice).toHaveBeenCalledWith('Conversation en attente.');
  // The list is read again: it no longer holds the conversation among the open ones.
  expect(calls('list').length).toBe(2);
  expect(texts('.inbox-name')).toEqual(['+212 6 00 00 00 02']);
  request.mockImplementationOnce(async()=>{throw Error('Statut inconnu.');});
  select.value='resolved';select.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(0);await wait(0);
  expect([select.value,select.disabled]).toEqual(['pending',false]);
  expect(notice).toHaveBeenLastCalledWith('Statut inconnu.');
});

test('« Résolue » says the client will be asked for a score, only when they are (#995)',async()=>{
  const base=request.getMockImplementation();let minutes=2;
  request.mockImplementation(async(operation,signal,fields)=>({...await base(operation,signal,fields),...(operation==='status'?{survey_minutes:minutes}:{})}));
  await mount();
  await click('[data-inbox-open="1"]');
  const pick=async value=>{const select=q('[data-inbox-status]');select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);await wait(0);};
  await pick('resolved');
  expect(notice).toHaveBeenLastCalledWith('Conversation résolue. Le client pourra noter l’échange dans 2 minutes, sauf si vous la rouvrez.');
  minutes=0;await pick('open');
  expect(notice).toHaveBeenLastCalledWith('Conversation ouverte.');
});

test('« Associer » ties an unknown number to a contact and one of its leads; a refused choice says why (#977)',async()=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='contacts')return {items:fields.search.length<2?[]:[{id:52,label:'Karim Tazi',detail:'+212 6 00 00 00 02'},{id:53,label:'Nora Tazi',detail:''}],more:false};
    if(operation==='leads')return {items:Number(fields.contact_id)===52?[{id:72,label:'Ourika · Karim',detail:'Nouveau · pour le 15/01/2027 · n° 72'}]:[],more:false};
    if(operation==='link'){
      if(fields.contact_id==='53')throw Error('Choisissez un contact.');
      const row=list.find(item=>item.id===Number(fields.id));
      Object.assign(row,{name:'Karim Tazi',contact:{id:52,name:'Karim Tazi',url:'/CRM/crm-contacts?contact_id=52'},lead:fields.lead_id==='0'?null:{id:72,label:'Ourika · Karim',url:'/CRM/leads?lead_id=72'}});
      return {conversation:{...row}};
    }
    return base(operation,signal,fields);
  });
  await mount();
  await click('[data-inbox-open="2"]');
  expect(texts('.inbox-links > *')).toEqual(['Contact non identifié','Associer']);
  await click('[data-inbox-associate]');
  const dialog=document.querySelector('dialog.inbox-link-dialog');
  // The number is searched at once; no contact chosen yet, so nothing to save and no lead to pick.
  expect(dialog.querySelector('[data-link-search]').value).toBe('+212 6 00 00 00 02');
  expect(calls('contacts')[0][2]).toEqual({search:'+212 6 00 00 00 02'});
  expect([...dialog.querySelectorAll('[data-link-contacts] .inbox-link-label')].map(text)).toEqual(['Karim Tazi','Nora Tazi']);
  expect([dialog.querySelector('[data-link-save]').disabled,dialog.querySelector('[data-link-lead]').disabled,text(dialog.querySelector('[data-link-lead]'))]).toEqual([true,true,'Choisissez d’abord un contact']);
  // A refused contact keeps the dialog open with the reason.
  const choose=async(name,value)=>{const input=dialog.querySelector('input[name="'+name+'"][value="'+value+'"]');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);await wait(0);};
  await choose('contact',53);
  expect([[...dialog.querySelector('[data-link-lead]').options].map(text),text(dialog.querySelector('[data-link-leads] .field-hint'))]).toEqual([['Aucun lead'],'Ce contact n’a pas de lead.']);
  dialog.querySelector('[data-link-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);await wait(0);
  expect([dialog.open,dialog.querySelector('[data-link-error]').textContent,dialog.querySelector('[data-link-save]').disabled]).toEqual([true,'Choisissez un contact.',false]);
  // Karim and his lead.
  await choose('contact',52);
  expect(calls('leads').at(-1)[2]).toEqual({contact_id:'52'});
  expect([...dialog.querySelector('[data-link-lead]').options].map(text)).toEqual(['Aucun lead','Ourika · Karim · Nouveau · pour le 15/01/2027 · n° 72']);
  const pick=dialog.querySelector('[data-link-lead]');pick.value='72';pick.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.querySelector('[data-link-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);await wait(0);
  expect(calls('link').at(-1)[2]).toEqual({id:'2',contact_id:'52',lead_id:'72'});
  expect(dialog.open).toBe(false);
  expect([text(q('[data-inbox-title]')),...texts('.inbox-links > a')]).toEqual(['Karim Tazi','Fiche contact','Ourika · Karim']);
  expect(document.activeElement).toBe(q('[data-inbox-associate]'));
  expect(q('[data-inbox-associate]').getAttribute('aria-label')).toBe('Changer le contact ou le lead');
  expect(notice).toHaveBeenLastCalledWith('Conversation associée à Karim Tazi et à son lead.');
});
test('« Associer » on a linked conversation starts from its contact and lead',async()=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='leads'?{items:[{id:70,label:'Agafay · Salma',detail:''},{id:71,label:'Merzouga · Salma',detail:''}],more:false}
    :operation==='contacts'?{items:[],more:false}:base(operation,signal,fields));
  await mount();
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-associate]');
  const dialog=document.querySelector('dialog.inbox-link-dialog');
  expect(dialog.querySelector('input[name="contact"]:checked').value).toBe('51');
  expect(dialog.querySelector('[data-link-lead]').value).toBe('71');
  expect(dialog.querySelector('[data-link-save]').disabled).toBe(false);
  dialog.querySelector('[data-link-close]').click();
  expect(dialog.isConnected).toBe(false);
  expect(document.activeElement).toBe(q('[data-inbox-associate]'));
});
test('« Détacher » leaves the conversation without contact; the history says who did what (#980)',async()=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='leads')return {items:[{id:71,label:'Merzouga · Salma',detail:''}],more:false};
    if(operation==='contacts')return {items:[],more:false};
    if(operation==='history')return {items:[{action:'link',at:'2026-12-11 09:30:00',by:'Amina',contact:'Salma Bennani',lead:'n° 71'},
      {action:'detach',at:'2026-12-10 18:05:00',by:'',contact:'Salma Bennani',lead:''}]};
    if(operation==='detach'){const row=list.find(item=>item.id===Number(fields.id));Object.assign(row,{name:row.phone,contact:null,lead:null,detached:true});return {conversation:{...row}};}
    return base(operation,signal,fields);
  });
  await mount();
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-associate]');
  const dialog=document.querySelector('dialog.inbox-link-dialog');
  await wait(0);
  expect(dialog.querySelector('[data-link-history]').hidden).toBe(false);
  expect([...dialog.querySelectorAll('[data-link-steps] li span')].map(text)).toEqual(['Associée à Salma Bennani · lead n° 71','Détachée de Salma Bennani']);
  expect(text(dialog.querySelector('[data-link-steps] li small'))).toMatch(/^Amina · 11\/12\/2026 à 09:30$/);
  dialog.querySelector('[data-link-detach]').click();await wait(0);await wait(0);
  expect(calls('detach').at(-1)[2]).toEqual({id:'1'});
  expect(dialog.open).toBe(false);
  expect(texts('.inbox-links > *')).toEqual(['Détachée, sans contact','Associer']);
  expect(document.activeElement).toBe(q('[data-inbox-associate]'));
  expect(notice).toHaveBeenLastCalledWith('Conversation détachée : ses prochains messages ne seront associés à aucun contact.');
  // Without a contact there is nothing to detach; an Instagram person is searched by the name Meta gave.
  await click('[data-inbox-associate]');
  expect(document.querySelector('dialog.inbox-link-dialog [data-link-detach]')).toBeNull();
  document.querySelector('dialog.inbox-link-dialog [data-link-close]').click();
  list[1]=conversation(2,'Imane B. (@imane.travel)',{channel:'instagram',phone:'Imane B. (@imane.travel)',search_hint:'Imane B.'});
  await click('[data-inbox-open="2"]');
  await click('[data-inbox-associate]');
  expect(document.querySelector('dialog.inbox-link-dialog [data-link-search]').value).toBe('Imane B.');
  expect(calls('contacts').at(-1)[2]).toEqual({search:'Imane B.'});
});
test('« Nouveau contact » turns a new prospect into a contact and a lead in two clicks; « Nouveau lead » for a known contact (#980)',async()=>{
  const base=request.getMockImplementation();
  let known=1;
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='contacts')return {items:[],more:false};
    if(operation==='leads')return {items:[{id:71,label:'Merzouga · Salma',detail:''}],more:false};
    if(operation==='history')return {items:[]};
    if(operation==='creation')return {allowed:true,kinds:[{value:'group_trip',label:'Voyages de groupe'},{value:'activity',label:'Activités'}],first_name:'Nadia',last_name:'El Amrani',
      phone:'+212 600000002',known,origin:{label:'Publicité « Imsfrane » · WhatsApp',url:''}};
    if(operation==='create'){
      const row=list.find(item=>item.id===Number(fields.id));
      const contact=fields.contact_id?row.contact:{id:91,name:'Nadia El Amrani',url:'/CRM/crm-contacts?contact_id=91'};
      Object.assign(row,{name:contact.name,contact,lead:{id:92,label:'Imsfrane · Nadia',url:'/CRM/leads?lead_id=92'}});
      return {conversation:{...row},created:{contact_id:contact.id,lead_id:fields.contact_id?93:0,new_contact:!fields.contact_id,lead_error:fields.contact_id?'':'Lead refusé.'}};
    }
    return base(operation,signal,fields);
  });
  await mount();
  await click('[data-inbox-open="2"]');
  await click('[data-inbox-associate]');
  let dialog=document.querySelector('dialog.inbox-link-dialog');
  await wait(0);
  // No contact has the number: « Nouveau contact » is chosen, from the profile name, with a lead of the first pipeline.
  expect(dialog.querySelector('input[name="contact"]:checked').value).toBe('new');
  expect(dialog.querySelector('[data-link-new]').hidden).toBe(false);
  expect([dialog.querySelector('[data-new-first]').value,dialog.querySelector('[data-new-last]').value]).toEqual(['Nadia','El Amrani']);
  expect(text(dialog.querySelector('[data-new-meta]'))).toBe('+212 600000002 · Origine : Publicité « Imsfrane » · WhatsApp');
  expect([...dialog.querySelector('[data-link-lead]').options].map(text)).toEqual(['Aucun lead','Nouveau lead · Voyages de groupe','Nouveau lead · Activités']);
  expect(dialog.querySelector('[data-link-lead]').value).toBe('new:group_trip');
  expect(text(dialog.querySelector('[data-link-save]'))).toBe('Créer');
  // The number is already on a contact: the team confirms before a second one.
  expect(text(dialog.querySelector('[data-new-known]'))).toBe('Ce numéro est déjà sur 1 fiche. Créer quand même une nouvelle fiche');
  expect(dialog.querySelector('[data-link-save]').disabled).toBe(true);
  const confirm=dialog.querySelector('[data-new-confirm]');confirm.checked=true;confirm.dispatchEvent(new Event('change',{bubbles:true}));
  expect(dialog.querySelector('[data-link-save]').disabled).toBe(false);
  const first=dialog.querySelector('[data-new-first]');first.value=' ';first.dispatchEvent(new Event('input',{bubbles:true}));
  expect(dialog.querySelector('[data-link-save]').disabled).toBe(true);
  first.value='Nadia';first.dispatchEvent(new Event('input',{bubbles:true}));
  dialog.querySelector('[data-link-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);await wait(0);
  const sent=calls('create').at(-1)[2];
  expect(sent.request).toMatch(/^[A-Za-z0-9-]{20,60}$/);
  expect({...sent,request:''}).toEqual({id:'2',request:'',kind:'group_trip',first_name:'Nadia',last_name:'El Amrani',email:'',confirm:'1'});
  expect(dialog.open).toBe(false);
  expect(text(q('[data-inbox-title]'))).toBe('Nadia El Amrani');
  // The contact is made and tied even when its lead is refused, and the notice says so.
  expect(notice).toHaveBeenLastCalledWith('Contact créé et associé. Lead non créé : Lead refusé.');

  // A known contact: « Nouveau lead » in the lead list, and nothing else to fill.
  known=0;
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-associate]');
  dialog=document.querySelector('dialog.inbox-link-dialog');
  await wait(0);
  expect(dialog.querySelector('input[name="contact"]:checked').value).toBe('51');
  expect(dialog.querySelector('[data-link-new]').hidden).toBe(true);
  expect([...dialog.querySelector('[data-link-lead]').options].map(text)).toEqual(['Aucun lead','Merzouga · Salma','Nouveau lead · Voyages de groupe','Nouveau lead · Activités']);
  const pick=dialog.querySelector('[data-link-lead]');pick.value='new:activity';pick.dispatchEvent(new Event('change',{bubbles:true}));
  expect(text(dialog.querySelector('[data-link-save]'))).toBe('Créer');
  dialog.querySelector('[data-link-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);await wait(0);
  expect({...calls('create').at(-1)[2],request:''}).toEqual({id:'1',request:'',kind:'activity',contact_id:'51'});
  expect(notice).toHaveBeenLastCalledWith('Lead créé pour Salma Bennani ; la conversation lui est associée.');
});
test('« Nouveau contact » is never chosen by a search the team types; the history names creations (#980)',async()=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='contacts')return {items:fields.search.startsWith('+212')?[{id:52,label:'Karim Tazi',detail:''}]:[],more:false};
    if(operation==='leads')return {items:[],more:false};
    if(operation==='history')return {items:[{action:'new_lead',at:'2026-12-16 10:00:00',by:'Amina',contact:'Karim Tazi',lead:'n° 93'},
      {action:'new_contact',at:'2026-12-16 09:00:00',by:'Amina',contact:'Karim Tazi',lead:'n° 92'}]};
    if(operation==='creation')return {allowed:true,kinds:[{value:'group_trip',label:'Voyages de groupe'}],first_name:'',last_name:'',phone:'+212 600000002',known:0,
      origin:{label:'Publicité « Imsfrane » · WhatsApp',url:'https://fb.me/abc'}};
    return base(operation,signal,fields);
  });
  await mount();
  await click('[data-inbox-open="2"]');
  await click('[data-inbox-associate]');
  const dialog=document.querySelector('dialog.inbox-link-dialog');
  await wait(0);
  // The opening search finds Karim: nothing is chosen for the team.
  expect(dialog.querySelector('input[name="contact"]:checked')).toBeNull();
  expect([...dialog.querySelectorAll('[data-link-contacts] .inbox-link-label')].map(text)).toEqual(['Karim Tazi','Nouveau contact']);
  expect([...dialog.querySelectorAll('[data-link-steps] li span')].map(text)).toEqual(['Lead n° 93 créé pour Karim Tazi','Contact créé : Karim Tazi · lead n° 92']);
  // A search that finds nobody leaves the choice to the team.
  jest.useFakeTimers({doNotFake:['setImmediate','queueMicrotask','nextTick']});
  const search=dialog.querySelector('[data-link-search]');search.value='Zineb';search.dispatchEvent(new Event('input',{bubbles:true}));
  jest.advanceTimersByTime(1000);
  jest.useRealTimers();
  await wait(0);await wait(0);
  expect(calls('contacts').at(-1)[2]).toEqual({search:'Zineb'});
  expect(dialog.querySelector('input[name="contact"]:checked')).toBeNull();
  expect(dialog.querySelector('[data-link-new]').hidden).toBe(true);
  // Chosen by hand, the new contact shows the ad with a link to it.
  const fresh=dialog.querySelector('input[name="contact"][value="new"]');fresh.checked=true;fresh.dispatchEvent(new Event('change',{bubbles:true}));
  expect(text(dialog.querySelector('[data-new-meta]'))).toBe('+212 600000002 · Origine : Publicité « Imsfrane » · WhatsApp · Voir');
  expect(dialog.querySelector('[data-new-meta] a').getAttribute('href')).toBe('https://fb.me/abc');
  expect(dialog.querySelector('[data-link-save]').disabled).toBe(true);
});
test('filters and search read the list again; an empty result says so',async()=>{
  jest.useFakeTimers();
  const page=window.TriplanNextInbox.mount(host,{request,notice});pages.push(page);
  await jest.advanceTimersByTimeAsync(0);
  q('[data-inbox-filter="all"]').click();
  await jest.advanceTimersByTimeAsync(0);
  expect(calls('list')[1][2].filter).toBe('all');
  expect(q('[data-inbox-filter="all"]').getAttribute('aria-pressed')).toBe('true');
  const search=q('[data-inbox-search]');
  search.value='zz';search.dispatchEvent(new Event('input',{bubbles:true}));
  await jest.advanceTimersByTimeAsync(200);
  expect(calls('list').length).toBe(2);
  await jest.advanceTimersByTimeAsync(150);
  expect(calls('list')[2][2]).toEqual({filter:'all',search:'zz',scope:'all',after:''});
  expect(text(q('.inbox-empty'))).toBe('Aucune conversation ne correspond à « zz ».');
  jest.useRealTimers();
});

test('reading again adds new messages without redrawing the others, and the way back returns to the list',async()=>{
  history.replaceState(null,'','/CRM/inbox?conversation=1');
  const page=await mount();
  expect(calls('thread')[0][2].id).toBe('1');
  const first=q('[data-message="12"]');
  // A new message arrives and the sent one is now read.
  list[0]={...list[0],last_message_id:16,unread:1};
  threads[1]=[...threads[1].map(item=>item.id===15?{...item,status:'read',status_label:'Lu',error:''}:item),message(16,'in','Parfait, merci !',{created_at:'2026-12-11 11:30:00'})];
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});
  await page.refresh();await wait(0);
  expect(calls('thread').length).toBe(2);
  expect(q('[data-message="12"]')).toBe(first);
  expect(text(q('[data-message="16"] .inbox-text'))).toBe('Parfait, merci !');
  expect(q('[data-message="15"] .inbox-tick.is-read')).not.toBeNull();
  // Nothing changed: the conversation is not read again.
  await page.refresh();await wait(0);
  expect(calls('thread').length).toBe(2);
  await click('[data-inbox-back]');
  expect(q('.inbox').dataset.pane).toBe('list');
  expect(new URL(location.href).searchParams.has('conversation')).toBe(false);
  expect(document.activeElement).toBe(q('[data-inbox-open="1"]'));
  delete document.visibilityState;
});

test('a list that cannot load offers « Réessayer »; destroy stops reading',async()=>{
  request.mockImplementationOnce(async()=>{throw Error('Boîte de réception indisponible. Réessayez.');});
  const page=await mount();
  expect(text(q('.inbox-empty'))).toBe('Boîte de réception indisponible. Réessayez.Réessayer');
  await click('[data-inbox-reload]');
  expect(texts('.inbox-name')).toHaveLength(2);
  page.destroy();pages.length=0;
  expect(host.innerHTML).toBe('');
});

const type=(value,key)=>{
  const area=q('[data-inbox-text]');
  area.value=value;area.dispatchEvent(new Event('input',{bubbles:true}));
  if(key)area.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,shiftKey:key==='Shift+Enter'}));
  return area;
};

test('inside the window a text is sent with Entrée and joins the conversation; a draft stays with its conversation (#977 part 2)',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  expect(q('.inbox-simulated')).toBeNull();
  // Entrée with nothing written sends nothing and says why.
  type('   ','Enter');await wait(0);
  expect(calls('reply')).toHaveLength(0);
  expect([text(q('[data-inbox-hint]')),q('[data-inbox-hint]').classList.contains('is-error')]).toEqual(['Écrivez un message ou joignez un fichier.',true]);
  // A draft follows its conversation.
  type('Bonjour Salma');
  await click('[data-inbox-open="2"]');
  await click('[data-inbox-open="1"]');
  expect(q('[data-inbox-text]').value).toBe('Bonjour Salma');
  // Maj+Entrée goes to the line, Entrée sends.
  const area=type('Oui, 3 places.\nÀ bientôt','Shift+Enter');await wait(0);
  expect(calls('reply')).toHaveLength(0);
  area.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  await wait(0);await wait(0);
  expect(calls('reply')[0][2]).toEqual({id:'1',text:'Oui, 3 places.\nÀ bientôt',seen:'15'});
  expect(text(q('.inbox-message:last-child .inbox-text'))).toBe('Oui, 3 places.À bientôt');
  expect(text(q('.inbox-message:last-child .inbox-source'))).toBe('Boîte de réception');
  expect([area.value,area.readOnly,document.activeElement]).toEqual(['',false,area]);
  expect(notice).toHaveBeenCalledWith('Message envoyé.');
  expect(calls('list').length).toBeGreaterThan(1);
  // Near the limit a count shows; beyond it the message is not sent.
  type('a'.repeat(4000));
  expect(text(q('[data-inbox-hint]'))).toBe('4 000 / 4 096');
});

test('a file joins the reply with its caption; WhatsApp’s kinds and sizes are checked first',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  const input=q('[data-inbox-file]');
  expect(input.getAttribute('accept')).toBe('image/jpeg,image/png,application/pdf');
  const choose=file=>{Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new Event('change',{bubbles:true}));};
  choose(new File(['x'],'script.sh',{type:'application/x-sh'}));
  expect(notice).toHaveBeenLastCalledWith('WhatsApp n’accepte pas ce fichier : photo JPEG ou PNG, vidéo MP4, audio, PDF, Word, Excel, PowerPoint ou texte.');
  choose(new File([new Uint8Array(6*1048576)],'grande.png',{type:'image/png'}));
  expect(notice).toHaveBeenLastCalledWith('Fichier trop lourd : 5 Mo au plus pour WhatsApp.');
  expect(q('[data-inbox-attachment]').hidden).toBe(true);
  const photo=new File(['png'],'plan-camp.png',{type:'image/png'});
  choose(photo);
  expect([q('[data-inbox-attachment]').hidden,text(q('[data-inbox-attachment]')),q('[data-inbox-text]').placeholder]).toEqual([false,'plan-camp.png1 Ko','Légende…']);
  await click('[data-inbox-detach]');
  expect(q('[data-inbox-attachment]').hidden).toBe(true);
  choose(photo);
  type('Le plan du camp');
  q('[data-inbox-compose]').requestSubmit();
  await wait(0);await wait(0);
  expect(calls('reply')[0][2]).toEqual({id:'1',text:'Le plan du camp',seen:'15',file:photo});
  expect(notice).toHaveBeenLastCalledWith('Fichier envoyé.');
  expect(q('[data-inbox-attachment]').hidden).toBe(true);
});

test('a closed window offers only a template: a dialog with its variables prefilled and a preview',async()=>{
  await mount();
  await click('[data-inbox-open="2"]');
  expect(q('[data-inbox-text]')).toBeNull();
  const trigger=q('[data-inbox-templates]');
  expect(text(trigger)).toBe('Envoyer un modèle');
  await click('[data-inbox-templates]');
  const dialog=document.querySelector('dialog.inbox-template-dialog');
  expect([dialog.open,calls('templates')[0][2]]).toEqual([true,{id:'2'}]);
  expect([...dialog.querySelectorAll('optgroup')].map(group=>[group.label,[...group.querySelectorAll('option')].map(text)])).toEqual([
    ['Utilitaires',['Suivi de réservation (suivi_reservation) · Utilitaire']],['Marketing',['promo_hiver · Marketing']]]);
  expect(document.activeElement).toBe(dialog.querySelector('[data-template-pick]'));
  expect(text(dialog.querySelector('.field-hint'))).toBe(TEMPLATES.note);
  const inputs=[...dialog.querySelectorAll('[data-template-variable]')];
  expect(inputs.map(input=>[input.dataset.templateVariable,input.value])).toEqual([['body:first_name','Salma'],['body:reference','']]);
  expect(dialog.querySelector('[data-template-preview]').innerHTML).toBe('<strong>Votre voyage</strong><br><br>Bonjour Salma, votre réservation {{reference}} est confirmée.<br><br><em>Triplan</em>');
  // A missing value is named before anything is sent.
  dialog.querySelector('[data-template-form]').requestSubmit();await wait(0);
  expect([calls('template').length,text(dialog.querySelector('[data-template-error]')),inputs[1].getAttribute('aria-invalid'),document.activeElement]).toEqual([0,'Remplissez chaque variable du modèle.','true',inputs[1]]);
  inputs[1].value='TR-42';inputs[1].dispatchEvent(new Event('input',{bubbles:true}));
  expect(text(dialog.querySelector('[data-template-preview]'))).toContain('votre réservation TR-42 est confirmée.');
  expect(text(dialog.querySelector('.inbox-cost'))).toBe('Envoi ≈ 0,023 $ US');
  // A marketing template the module refuses shows why and cannot be sent.
  const pick=dialog.querySelector('[data-template-pick]');
  pick.value='t2';pick.dispatchEvent(new Event('change',{bubbles:true}));
  expect([text(dialog.querySelector('.inbox-template-blocked')),dialog.querySelector('[data-template-send]').disabled]).toEqual(['Les envois marketing sont désactivés dans les réglages.',true]);
  pick.value='t1';pick.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.querySelector('[data-template-variable="body:reference"]').value='TR-42';
  dialog.querySelector('[data-template-form]').requestSubmit();
  await wait(0);await wait(0);
  expect(calls('template')[0][2]).toEqual({id:'2',template:'t1',seen:'21','values[body:first_name]':'Salma','values[body:reference]':'TR-42'});
  expect([dialog.isConnected,document.activeElement]).toEqual([false,trigger]);
  expect(notice).toHaveBeenLastCalledWith('Modèle envoyé.');
  expect(text(q('.inbox-message:last-child .inbox-template'))).toBe('Modèle « suivi_reservation »');
});

test('off production the composer says replies stay unsent; the window opening switches to text without losing the draft',async()=>{
  composer={...COMPOSER,live:false};
  const page=await mount();
  await click('[data-inbox-open="2"]');
  expect(text(q('.inbox-simulated'))).toBe(COMPOSER.simulated_note);
  // Nothing about the cost when the server says nothing.
  expect(q('.inbox-cost')).toBeNull();
  composer={...composer,cost:'Réponse ≈ 0,023 $ US'};
  // The person writes again: the window opens.
  list[1]={...list[1],last_message_id:22,last_in_at:'2026-12-11 11:50:00',window:{open:true,ends_at:'2026-12-12 11:50:00'},unread:1};
  threads[2]=[...threads[2],message(22,'in','Encore là ?',{created_at:'2026-12-11 11:50:00'})];
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});
  await page.refresh();await wait(0);
  expect(q('[data-inbox-text]')).not.toBeNull();
  expect(text(q('.inbox-window'))).toBe('Fenêtre ouverte jusqu’à demain 11:50');
  // What a reply costs follows the window.
  expect([text(q('[data-inbox-state] .inbox-cost')),document.querySelectorAll('.inbox-cost').length]).toEqual(['Réponse ≈ 0,023 $ US',1]);
  expect(text(q('[data-message="22"] .inbox-text'))).toBe('Encore là ?');
  delete document.visibilityState;
});

test('a refused reply keeps the text and says why',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  request.mockImplementationOnce(async()=>{throw Error('La fenêtre de 24 heures est fermée : envoyez un modèle approuvé.');});
  const area=type('Bonjour','Enter');
  await wait(0);await wait(0);
  expect([area.value,text(q('[data-inbox-hint]'))]).toEqual(['Bonjour','La fenêtre de 24 heures est fermée : envoyez un modèle approuvé.']);
  expect(notice).toHaveBeenLastCalledWith('La fenêtre de 24 heures est fermée : envoyez un modèle approuvé.');
});

test('with several numbers each conversation names the number written to; a removed number blocks replies (#1242)',async()=>{
  list[0].line={id:'555000111',name:'Chat équipe',number:'+1 555-662-0000',role:'conversations',role_label:'Conversations',label:'Chat équipe · +1 555-662-0000',known:true};
  list[1].line={id:'777',name:'Numéro retiré',number:'',role:'',role_label:'',label:'Numéro retiré',known:false};
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    const data=await base(operation,signal,fields);
    if(operation==='list')data.numbers=2;
    if(operation==='thread'&&fields.id==='2')data.composer.blocked='Le numéro de cette conversation n’est plus relié au CRM : la réponse ne peut pas partir d’un autre numéro.';
    return data;
  });
  await mount();
  expect(texts('.inbox-line')).toEqual(['Numéro : Chat équipe','Numéro : Numéro retiré']);
  expect(q('[data-inbox-open="1"] .inbox-line').title).toBe('Écrit à Chat équipe · +1 555-662-0000');

  await click('[data-inbox-open="1"]');
  expect(text(q('.inbox-line-to'))).toBe('· écrit à Chat équipe · +1 555-662-0000');
  expect(q('[data-inbox-text]')).not.toBeNull();

  await click('[data-inbox-open="2"]');
  expect(text(q('.inbox-thread .inbox-simulated'))).toBe('Le numéro de cette conversation n’est plus relié au CRM : la réponse ne peut pas partir d’un autre numéro.');
  expect(q('[data-inbox-text]')).toBeNull();
  expect(q('[data-inbox-templates]')).toBeNull();
});

test('with one number the conversations carry no number label (#1242)',async()=>{
  list[0].line={id:'123456789',name:'Automatisations',number:'',role:'automations',role_label:'Automatisations',label:'Automatisations',known:true};
  await mount();
  expect(q('.inbox-line')).toBeNull();
  await click('[data-inbox-open="1"]');
  expect(q('.inbox-line-to')).toBeNull();
});

test('Instagram and Messenger conversations show their channel, the « agent humain » window and no templates (#979)',async()=>{
  const SOCIAL={live:true,text_max:1000,caption_max:1000,text_unit:'bytes',upload_max:0,templates:false,human_agent:true,simulated_note:'',
    file_refused:'Instagram n’accepte pas ce fichier : photo JPEG ou PNG, vidéo MP4 ou MOV, audio AAC, M4A ou WAV, PDF.',files:{image:{types:['image/jpeg','image/png'],megabytes:8}}};
  list.push(conversation(3,'Nadia (@nadia.travel)',{channel:'instagram',channel_label:'Instagram',address:'1790000000000979',phone:'Nadia (@nadia.travel)',
    last_in_at:'2026-12-10 09:00:00',window:{open:false,ends_at:'2026-12-11 09:00:00',human_agent:true,human_agent_ends_at:'2026-12-17 09:00:00'}}),
    conversation(4,'Personne Messenger',{channel:'messenger',channel_label:'Messenger',address:'7000000000000977',phone:'Messenger',
      contact:{id:52,name:'Omar Alaoui',url:'/CRM/crm-contacts?contact_id=52'},name:'Omar Alaoui',
      last_in_at:'2026-12-01 09:00:00',window:{open:false,ends_at:'2026-12-02 09:00:00',human_agent:false,human_agent_ends_at:'2026-12-08 09:00:00'}}));
  threads[3]=[message(31,'in','Trop beau ! C’est quand ?',{channel:'instagram',title:'Réponse à votre story'})];
  threads[4]=[message(41,'in','Bonjour',{channel:'messenger'})];
  const mounted=await mount();
  // The list marks each channel: its icon when no contact is known, a badge beside the initials otherwise.
  expect(q('[data-inbox-open="3"] .inbox-avatar > .fa-instagram')).not.toBeNull();
  expect([text(q('[data-inbox-open="3"] .inbox-name')),text(q('[data-inbox-open="3"] .inbox-item-top .sr-only'))]).toEqual(['Nadia (@nadia.travel)','Instagram']);
  expect([text(q('[data-inbox-open="4"] .inbox-avatar')),q('[data-inbox-open="4"] .inbox-channel.is-messenger .fa-facebook-messenger')!==null]).toEqual(['OA',true]);
  expect(q('[data-inbox-search]').placeholder).toBe('Chercher…');
  // After 24 hours, a reply still leaves for 7 days with the « agent humain » tag; templates are WhatsApp's.
  composer={...SOCIAL};
  await click('[data-inbox-open="3"]');
  // The title already holds the name Instagram gives: the line under it keeps the username whole.
  expect(text(q('.inbox-phone'))).toBe('Instagram · @nadia.travel');
  expect(text(q('.inbox-window'))).toBe('Après 24 heures : réponse avec l’étiquette « agent humain » jusqu’au jeudi 17 décembre à 09:00');
  expect([q('[data-inbox-text]')!==null,q('[data-inbox-templates]')]).toEqual([true,null]);
  // Instagram counts bytes: an accent takes two.
  const area=q('[data-inbox-text]');
  area.value='é'.repeat(501);area.dispatchEvent(new Event('input',{bubbles:true}));
  expect(text(q('[data-inbox-hint]'))).toBe('Message trop long : 1 002 / 1 000 octets.');
  const input=q('[data-inbox-file]');
  Object.defineProperty(input,'files',{configurable:true,value:[new File(['x'],'script.sh',{type:'application/x-sh'})]});
  input.dispatchEvent(new Event('change',{bubbles:true}));
  expect(notice).toHaveBeenLastCalledWith(SOCIAL.file_refused);
  // After 7 days nothing can leave: no composer, no template button.
  composer={...SOCIAL,human_agent:false};
  await click('[data-inbox-open="4"]');
  expect(text(q('.inbox-window'))).toBe('Fenêtre fermée : Messenger n’accepte plus de réponse 7 jours après le dernier message de la personne');
  expect([q('[data-inbox-text]'),q('[data-inbox-templates]')]).toEqual([null,null]);
  expect(text(q('.inbox-phone'))).toBe('Messenger');
  expect(mounted).toBeTruthy();
});

test('a file and its text sent on Instagram or Messenger join the conversation as two messages (#979)',async()=>{
  list[0]={...list[0],channel:'messenger',channel_label:'Messenger',phone:'Salma Bennani'};
  composer={...COMPOSER,templates:false,text_unit:'characters',text_max:2000,caption_max:2000};
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='list')return {conversations:list.map(row=>({...row})),next:'',filter:'open',counts,statuses:{},window_hours:24,now:NOW};
    if(operation==='thread')return {conversation:{...list[0]},messages:threads[1].map(item=>({...item})),before:'',now:NOW,composer:{...composer}};
    if(operation==='reply'){
      const file=message(96,'out','',{channel:'messenger',source_label:'Boîte de réception',status:'sent',status_label:'Envoyé',created_at:'2026-12-11 11:59:00',title:'Photo'});
      const words=message(97,'out',fields.text,{channel:'messenger',source_label:'Boîte de réception',status:'sent',status_label:'Envoyé',created_at:'2026-12-11 11:59:00'});
      return {message:words,messages:[file,words],notice:'Fichier envoyé.',sent:true};
    }
    throw Error('unexpected '+operation);
  });
  await mount();
  await click('[data-inbox-open="1"]');
  const input=q('[data-inbox-file]');
  Object.defineProperty(input,'files',{configurable:true,value:[new File(['png'],'plan.png',{type:'image/png'})]});
  input.dispatchEvent(new Event('change',{bubbles:true}));
  expect(q('[data-inbox-text]').placeholder).toBe('Message, envoyé après le fichier…');
  const area=q('[data-inbox-text]');
  area.value='Le plan';area.dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-inbox-compose]').requestSubmit();
  await wait(0);await wait(0);
  expect([q('[data-message="96"]')!==null,text(q('[data-message="97"] .inbox-text'))]).toEqual([true,'Le plan']);
});

test('« À moi » and « Non attribuées » show whose conversations they are and stay chosen in this browser (#981)',async()=>{
  list[0].assignee={id:7,name:'Karim Benali'};
  list.push(conversation(3,'Imane Tazi',{assignee:{id:8,name:'Salma Idrissi'}}));
  await mount();
  // Everyone's: each assigned conversation carries its assignee's initials; « À moi » and « Non attribuées » count what is still to answer.
  expect(q('[data-inbox-scope]').value).toBe('all');
  expect([...q('[data-inbox-scope]').options].map(option=>[option.value,option.textContent,option.dataset.count])).toEqual([['all','Toute l’équipe',undefined],['mine','À moi','1'],['unassigned','Non attribuées','1'],['late','En retard','0']]);
  expect([...host.querySelectorAll('.inbox-item')].map(item=>{const badge=item.querySelector('.inbox-assignee');return badge?[text(badge.querySelector('[aria-hidden]')),text(badge.querySelector('.sr-only')),badge.title]:null;}))
    .toEqual([['KB','Attribuée à vous','Attribuée à Karim Benali'],null,['SI','Attribuée à Salma Idrissi','Attribuée à Salma Idrissi']]);
  const select=q('[data-inbox-scope]');
  select.value='mine';select.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);await wait(0);
  expect(calls('list').at(-1)[2]).toEqual({filter:'open',search:'',scope:'mine',after:''});
  expect(texts('.inbox-name')).toEqual(['Salma Bennani']);
  // Under « À moi » the initials would only repeat the person.
  expect(q('.inbox-assignee')).toBeNull();
  select.value='unassigned';select.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);await wait(0);
  expect(texts('.inbox-name')).toEqual(['+212 6 00 00 00 02']);
  list[1].assignee={id:8,name:'Salma Idrissi'};
  await pages[0].refresh();
  expect(text(q('.inbox-empty'))).toBe('Aucune conversation ouverte non attribuée.');
  // A search stays within the choice, and says so.
  q('[data-inbox-search]').value='Salma';q('[data-inbox-search]').dispatchEvent(new Event('input',{bubbles:true}));await wait(350);await wait(0);
  expect(calls('list').at(-1)[2]).toEqual({filter:'open',search:'Salma',scope:'unassigned',after:''});
  expect(text(q('.inbox-empty'))).toBe('Aucune conversation non attribuée ne correspond à « Salma ».');
  // The next visit starts where the person left.
  pages.pop().destroy();
  await mount();
  expect(q('[data-inbox-scope]').value).toBe('unassigned');
  expect(calls('list').at(-1)[2].scope).toBe('unassigned');
});

test('« Attribuer » gives the conversation to a commercial with a note; a change made meanwhile is shown (#981)',async()=>{
  let people=[{id:7,name:'Karim Benali'},{id:8,name:'Salma Idrissi'}],conflict=false;
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    const row=list.find(item=>item.id===Number(fields?.id));
    if(operation==='assignees')return {people,assignee:row.assignee||null,me:7};
    if(operation==='history')return {items:[{action:'assign',at:'2026-12-11 09:30:00',by:'Amina',contact:'',lead:'',assignee:'Salma Idrissi',note:'Elle parle\nespagnol'},
      {action:'assign',at:'2026-12-10 18:05:00',by:'Amina',contact:'',lead:'',assignee:'',note:''},
      {action:'assign',at:'2026-12-10 09:00:00',by:'',contact:'',lead:'',assignee:'Karim Benali',note:'',rule:'tour de rôle'}]};
    if(operation==='assign'){
      if(conflict){conflict=false;row.assignee={id:8,name:'Salma Idrissi'};throw Error('L’attribution vient de changer. Vérifiez-la, puis réessayez.');}
      const person=people.find(item=>item.id===Number(fields.user_id))||null;row.assignee=person;return {conversation:{...row}};
    }
    return base(operation,signal,fields);
  });
  await mount();
  await click('[data-inbox-open="2"]');
  expect(text(q('[data-inbox-assign]'))).toBe('Attribuer');
  expect(q('[data-inbox-assign]').getAttribute('aria-label')).toBe('Non attribuée. Attribuer la conversation');
  await click('[data-inbox-assign]');
  let dialog=document.querySelector('dialog.inbox-assign-dialog');
  await wait(0);
  // No one has it: this person is offered first; « Personne » takes it off.
  const person=dialog.querySelector('[data-assign-person]');
  expect([...person.options].map(option=>[option.value,option.textContent])).toEqual([['0','Personne'],['7','Karim Benali (moi)'],['8','Salma Idrissi']]);
  expect(person.value).toBe('7');
  expect([...dialog.querySelectorAll('[data-link-steps] li')].map(item=>[...item.children].map(node=>node.textContent))).toEqual([
    ['Attribuée à Salma Idrissi','Elle parle\nespagnol','Amina · 11/12/2026 à 09:30'],['Attribution retirée','Amina · 10/12/2026 à 18:05'],['Attribuée à Karim Benali','Automatique (tour de rôle) · 10/12/2026 à 09:00']]);
  person.value='8';person.dispatchEvent(new Event('change',{bubbles:true}));
  dialog.querySelector('[data-assign-note]').value='  Client espagnol, rappeler demain  ';
  // Someone gave it to Salma meanwhile: the dialog says so, shows it and keeps the note.
  conflict=true;
  dialog.querySelector('[data-assign-save]').click();await wait(0);await wait(0);await wait(0);
  expect(calls('assign').at(-1)[2]).toEqual({id:'2',user_id:'8',expected:'0',note:'Client espagnol, rappeler demain'});
  expect(dialog.open).toBe(true);
  expect(text(dialog.querySelector('[data-assign-error]'))).toBe('L’attribution vient de changer. Vérifiez-la, puis réessayez.');
  expect(dialog.querySelector('[data-assign-save]').disabled).toBe(true);
  expect(dialog.querySelector('[data-assign-note]').value).toBe('  Client espagnol, rappeler demain  ');
  person.value='7';person.dispatchEvent(new Event('change',{bubbles:true}));
  expect(dialog.querySelector('[data-assign-save]').disabled).toBe(false);
  dialog.querySelector('[data-assign-save]').click();await wait(0);await wait(0);
  expect(calls('assign').at(-1)[2]).toEqual({id:'2',user_id:'7',expected:'8',note:'Client espagnol, rappeler demain'});
  expect(dialog.open).toBe(false);
  expect(notice).toHaveBeenLastCalledWith('La conversation vous est attribuée.');
  expect(text(q('[data-inbox-assign]'))).toBe('Moi');
  expect(document.activeElement).toBe(q('[data-inbox-assign]'));
  // Taken off: « Retirer l’attribution ».
  await click('[data-inbox-assign]');
  dialog=document.querySelector('dialog.inbox-assign-dialog');
  await wait(0);
  const again=dialog.querySelector('[data-assign-person]');
  expect(again.value).toBe('7');
  again.value='0';again.dispatchEvent(new Event('change',{bubbles:true}));
  expect(text(dialog.querySelector('[data-assign-save]'))).toBe('Retirer l’attribution');
  dialog.querySelector('[data-assign-save]').click();await wait(0);await wait(0);
  expect(notice).toHaveBeenLastCalledWith('Attribution retirée.');
  expect(text(q('[data-inbox-assign]'))).toBe('Attribuer');
  // A reassignment by someone else shows on the next reading.
  list[1].assignee={id:8,name:'Salma Idrissi'};
  await pages[0].refresh();
  expect(text(q('[data-inbox-assign]'))).toBe('Salma Idrissi');
  expect(q('[data-inbox-assign]').getAttribute('aria-label')).toBe('Attribuée à Salma Idrissi. Changer l’attribution');
});

test('« Attribuer » names who is on leave and still lets the team choose them (#981)',async()=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='assignees'
    ? {people:[{id:7,name:'Karim Benali',away:'absent ce matin'},{id:8,name:'Salma Idrissi',away:''},{id:9,name:'Omar <b>',away:'absent jusqu’au 28/12'}],assignee:{id:12,name:'Ancien'},me:7}
    : operation==='history' ? {items:[]} : base(operation,signal,fields));
  await mount();
  await click('[data-inbox-open="2"]');
  await click('[data-inbox-assign]');
  await wait(0);
  const options=[...document.querySelectorAll('dialog.inbox-assign-dialog [data-assign-person] option')];
  expect(options.map(option=>[option.textContent,option.disabled])).toEqual([['Personne',false],['Karim Benali (moi) (absent ce matin)',false],['Salma Idrissi',false],
    ['Omar <b> (absent jusqu’au 28/12)',false],['Ancien (inactif)',true]]);
});

test('a reply held because a colleague replied meanwhile shows theirs and can still go; replies name who sent them (#981 part 3)',async()=>{
  threads[1].push(message(16,'out','Je vous envoie le programme.',{source_label:'Boîte de réception',created_at:'2026-12-11 11:30:00',by:'Karim Benali'}));
  await mount();
  await click('[data-inbox-open="1"]');
  expect(texts('.inbox-message.is-out .inbox-by')).toEqual(['Karim Benali']);
  // Salma's reply arrives while Amina writes: the server holds Amina's, the thread shows it, her text stays.
  const reply=message(17,'out','Oui, il reste 3 places.',{source_label:'Boîte de réception',created_at:'2026-12-11 11:58:00',by:'Salma Idrissi'});
  request.mockImplementationOnce(async()=>{threads[1].push(reply);const failure=Error('Salma Idrissi a répondu à 11:58 pendant que vous écriviez. Relisez sa réponse avant d’envoyer la vôtre.');
    failure.conflict={by:'Salma Idrissi',at:'2026-12-11 11:58:00',message_id:17};throw failure;});
  const area=type('Bonjour, oui il reste des places','Enter');
  await wait(0);await wait(0);await wait(0);
  expect(calls('reply')[0][2]).toEqual({id:'1',text:'Bonjour, oui il reste des places',seen:'16'});
  expect([text(q('[data-inbox-held] p')),text(q('[data-inbox-held] [data-inbox-force]'))]).toEqual(['Salma Idrissi a répondu à 11:58 pendant que vous écriviez. Relisez sa réponse avant d’envoyer la vôtre.','Envoyer quand même']);
  expect(q('[data-inbox-held]').getAttribute('role')).toBe('alert');
  expect(area.value).toBe('Bonjour, oui il reste des places');
  expect(notice).not.toHaveBeenCalledWith(expect.stringContaining('Salma Idrissi a répondu'));
  expect(texts('.inbox-message.is-out .inbox-by')).toEqual(['Karim Benali','Salma Idrissi']);
  // « Envoyer quand même » sends it after all; the warning goes.
  await click('[data-inbox-force]');
  await wait(0);
  expect(calls('reply')[1][2]).toEqual({id:'1',text:'Bonjour, oui il reste des places',seen:'17',force:'1'});
  expect(q('[data-inbox-held]').hidden).toBe(true);
  expect(q('[data-inbox-text]').value).toBe('');
});

test('a colleague writing a reply shows under the conversation; one’s own writing is told to the others (#981 part 3)',async()=>{
  let names=['Karim Benali'];
  request.mockImplementation((original=>async(operation,signal,fields)=>operation==='replying'?{replying:names}:original(operation,signal,fields))(request.getMockImplementation()));
  jest.useFakeTimers({doNotFake:['queueMicrotask','nextTick','setImmediate']});
  const page=window.TriplanNextInbox.mount(host,{request,notice});pages.push(page);
  await jest.advanceTimersByTimeAsync(10);
  q('[data-inbox-open="1"]').click();
  await jest.advanceTimersByTimeAsync(10);
  expect(q('[data-inbox-replying]').hidden).toBe(true);
  await jest.advanceTimersByTimeAsync(5000);
  // A page that only reads writes nothing.
  expect(calls('replying').at(-1)[2]).toEqual({id:'1'});
  expect([q('[data-inbox-replying]').hidden,text(q('[data-inbox-replying]')),q('[data-inbox-replying]').getAttribute('role')]).toEqual([false,'Karim Benali est en train de répondre…','status']);
  names=['Karim Benali','Salma Idrissi'];
  // Writing is told within half a second, then renewed while the person types.
  const area=q('[data-inbox-text]');area.value='Bonjour';area.dispatchEvent(new Event('input',{bubbles:true}));
  await jest.advanceTimersByTimeAsync(500);
  expect(calls('replying').at(-1)[2]).toEqual({id:'1',typing:'1'});
  expect(text(q('[data-inbox-replying]'))).toBe('Karim Benali et Salma Idrissi sont en train de répondre…');
  // Ten seconds without a keystroke no longer count as writing; leaving the conversation takes the mark off at once.
  await jest.advanceTimersByTimeAsync(15000);
  expect(calls('replying').at(-1)[2]).toEqual({id:'1',typing:'0'});
  area.dispatchEvent(new Event('input',{bubbles:true}));
  await jest.advanceTimersByTimeAsync(500);
  names=[];
  q('[data-inbox-open="2"]').click();
  await jest.advanceTimersByTimeAsync(5000);
  expect(calls('replying').slice(-2).map(call=>call[2])).toEqual([{id:'1',typing:'0'},{id:'2'}]);
  expect(q('[data-inbox-replying]').hidden).toBe(true);
  jest.useRealTimers();
});

test('a colleague’s reply read in while a draft is written still holds it; emptying the draft forgets (#981 part 3)',async()=>{
  const page=await mount();
  await click('[data-inbox-open="1"]');
  type('Bonjour Salma');
  // The 20-second reading brings Karim's reply while Amina writes: her send still names what she saw first.
  threads[1].push(message(16,'out','Il reste 3 places.',{source_label:'Boîte de réception',created_at:'2026-12-11 11:59:00',by:'Karim Benali'}));
  list[0].last_message_id=16;
  await page.refresh();await wait(0);
  expect(texts('.inbox-message.is-out .inbox-by')).toEqual(['Karim Benali']);
  type('Bonjour Salma, oui','Enter');
  await wait(0);await wait(0);
  expect(calls('reply')[0][2].seen).toBe('15');
  // A new draft starts from what the page shows then: the reply just sent (96).
  type('Autre chose');type('');type('Encore','Enter');
  await wait(0);await wait(0);
  expect(calls('reply')[1][2].seen).toBe('96');
});

const writeNote=(value,key)=>{
  const area=q('[data-inbox-note-text]');
  area.focus();area.value=value;area.setSelectionRange(value.length,value.length);area.dispatchEvent(new Event('input',{bubbles:true}));
  if(key)area.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
};
const order=()=>[...q('[data-inbox-list]').querySelectorAll('[data-message],[data-note]')].map(node=>node.dataset.note?'n'+node.dataset.note:'m'+node.dataset.message);

test('internal notes sit between the messages, go through their own form and never reach the reply or its guard (#981 part 3)',async()=>{
  notes[1]=[{id:501,kind:'note',text:'@Salma Idrissi rappelle-la <img src=x onerror=alert(1)>\nMerci',created_at:'2026-12-11 10:59:00',by:'Nadia Admin',mine:false,
    mentions:[{id:32,name:'Salma Idrissi'}]}];
  await mount();
  await click('[data-inbox-open="1"]');
  expect(order()).toEqual(['m11','m12','n501','m13','m14','m15']);
  expect(text(q('.inbox-note-head'))).toBe('Note interne Nadia Admin 10:59');
  expect(texts('.inbox-note .inbox-mention')).toEqual(['@Salma Idrissi']);
  expect(q('.inbox-note img')).toBeNull();
  expect(q('.inbox-note .inbox-text').innerHTML).toContain('<br>');

  // A reply draft stays a reply draft; the note has its own.
  expect(q('[data-inbox-mode="reply"]').getAttribute('aria-pressed')).toBe('true');
  type('Brouillon de réponse');
  await click('[data-inbox-mode="note"]');
  expect(q('[data-inbox-mode="note"]').getAttribute('aria-pressed')).toBe('true');
  expect(q('[data-inbox-compose]')).toBeNull();
  expect(text(q('.inbox-note-info'))).toBe('Visible par l’équipe seulement : le client ne la reçoit pas.');
  expect(q('[data-inbox-note-text]').value).toBe('');
  expect(document.activeElement).toBe(q('[data-inbox-note-text]'));
  expect(calls('mentions')).toHaveLength(1);

  writeNote('Rappel demain matin','Enter');
  await wait(0);await wait(0);
  expect(calls('note')[0][2]).toEqual({id:'1',text:'Rappel demain matin',mentions:''});
  expect(calls('reply')).toHaveLength(0);
  expect(order()).toEqual(['m11','m12','n501','m13','m14','m15','n901']);
  expect(q('[data-inbox-note-text]').value).toBe('');
  expect(text(q('[data-inbox-hint]'))).toBe('Note ajoutée.');
  // An empty note is refused on the page.
  writeNote('   ','Enter');
  await wait(0);
  expect(calls('note')).toHaveLength(1);
  expect(text(q('[data-inbox-hint]'))).toBe('Écrivez la note.');

  // Back to the reply: its draft, and a note's id never counts as the last message shown.
  await click('[data-inbox-mode="reply"]');
  expect(q('[data-inbox-text]').value).toBe('Brouillon de réponse');
  type('Bonjour Salma','Enter');
  await wait(0);await wait(0);
  expect(calls('reply')[0][2]).toEqual(expect.objectContaining({text:'Bonjour Salma',seen:'15'}));
  expect(calls('note')).toHaveLength(1);
});

test('a note can be written when the window is closed, and a refresh keeps the note being written (#981 part 3)',async()=>{
  const page=await mount();
  await click('[data-inbox-open="2"]');
  expect(q('[data-inbox-compose]')).toBeNull();
  await click('[data-inbox-mode="note"]');
  writeNote('Le client attend un devis');
  const area=q('[data-inbox-note-text]');
  // The window opens meanwhile: the reply's composer would change, the note's form stays.
  list[1].window={open:true,ends_at:'2026-12-12 11:00:00'};
  await page.refresh();await wait(0);
  expect(q('[data-inbox-note-text]')).toBe(area);
  expect(area.value).toBe('Le client attend un devis');
  area.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  await wait(0);await wait(0);
  expect(calls('note')[0][2]).toEqual({id:'2',text:'Le client attend un devis',mentions:''});
  expect(calls('reply')).toHaveLength(0);
  // Typing a note is not replying: no « en train de répondre » mark.
  expect(calls('replying').filter(call=>call[2].typing==='1')).toHaveLength(0);
});

test('« @ » suggests the colleagues, the keyboard picks one, and one taken out of the text is not told (#981 part 3)',async()=>{
  await mount();
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-mode="note"]');
  const area=q('[data-inbox-note-text]'),listbox=q('[data-inbox-mentions]');
  writeNote('Merci @sa');
  await wait(0);
  expect(listbox.hidden).toBe(false);
  expect(texts('[data-inbox-mention-pick]')).toEqual(['Salma Idrissi','Samir Élaoui']);
  expect(area.getAttribute('aria-expanded')).toBe('true');
  expect(area.getAttribute('aria-activedescendant')).toBe(listbox.id+'-32');
  const key=name=>area.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true}));
  key('ArrowDown');
  expect(area.getAttribute('aria-activedescendant')).toBe(listbox.id+'-33');
  key('ArrowUp');
  // Entrée picks rather than sends; Échap closes the suggestions without leaving the conversation.
  key('Enter');
  expect(area.value).toBe('Merci @Salma Idrissi ');
  expect(listbox.hidden).toBe(true);
  expect(area.getAttribute('aria-expanded')).toBe('false');
  expect(calls('note')).toHaveLength(0);

  writeNote(area.value+'et @é');
  expect(texts('[data-inbox-mention-pick]')).toEqual(['Samir Élaoui']);
  key('Escape');
  expect(listbox.hidden).toBe(true);
  expect(q('.inbox').dataset.pane).toBe('thread');

  // The « @ » button offers everyone; a click picks.
  writeNote('Merci @Salma Idrissi ');
  await click('[data-inbox-mention]');
  expect(area.value).toBe('Merci @Salma Idrissi @');
  expect(texts('[data-inbox-mention-pick]')).toEqual(['Nadia Admin','Salma Idrissi','Samir Élaoui']);
  await click('[data-inbox-mention-pick="2"]');
  expect(area.value).toBe('Merci @Salma Idrissi @Samir Élaoui ');

  // Samir is taken out of the text before sending: only Salma is told.
  writeNote('Merci @Salma Idrissi, tu la rappelles ?','Enter');
  await wait(0);await wait(0);
  expect(calls('note')[0][2]).toEqual({id:'1',text:'Merci @Salma Idrissi, tu la rappelles ?',mentions:'32'});
  expect(texts('.inbox-note:last-child .inbox-mention')).toEqual(['@Salma Idrissi']);
  expect(calls('mentions')).toHaveLength(1);
});

test('the switch waits while a reply leaves, so the text sent never comes back into the box (#981 part 3)',async()=>{
  let release;
  const answer=request.getMockImplementation();
  request.mockImplementation((operation,signal,fields)=>operation==='reply'?new Promise(resolve=>{release=()=>resolve(answer(operation,signal,fields));}):answer(operation,signal,fields));
  await mount();
  await click('[data-inbox-open="1"]');
  type('Bonjour Salma','Enter');
  await wait(0);
  await click('[data-inbox-mode="note"]');
  await click('[data-inbox-mode="reply"]');
  expect(q('[data-inbox-note-text]')).toBeNull();
  release();
  await wait(0);await wait(0);
  expect(q('[data-inbox-text]').value).toBe('');
  expect(calls('reply')).toHaveLength(1);
  // Afterwards it switches, and back on « Répondre » the focus is in the reply.
  await click('[data-inbox-mode="note"]');
  await click('[data-inbox-mode="reply"]');
  expect(q('[data-inbox-text]').value).toBe('');
  expect(document.activeElement).toBe(q('[data-inbox-text]'));
});

/* #982 part 1. */
const change=async(node,value)=>{if(node.type==='checkbox')node.checked=value;else node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));await wait(0);await wait(0);};
const extend=handlers=>{const base=request.getMockImplementation();request.mockImplementation(async(operation,signal,fields)=>handlers[operation]?handlers[operation](fields,base):base(operation,signal,fields));};

test('the channel filter shows one channel for the visit, and says so when it is empty (#982)',async()=>{
  const channels=[{id:'whatsapp',label:'WhatsApp'},{id:'instagram',label:'Instagram'}];
  extend({list:async(fields,base)=>{const data=await base('list',null,fields);return {...data,channels,channel:fields.channel||'',conversations:data.conversations.filter(row=>!fields.channel||row.channel===fields.channel)};}});
  await mount();
  const select=q('[data-inbox-channel]');
  expect(select.closest('.inbox-by-channel').hidden).toBe(false);
  expect([...select.options].map(option=>[option.value,option.textContent])).toEqual([['','Canal : tous'],['whatsapp','WhatsApp'],['instagram','Instagram']]);
  expect(calls('list')[0][2]).not.toHaveProperty('channel');
  await change(select,'instagram');
  expect(calls('list').at(-1)[2]).toEqual({filter:'open',search:'',scope:'all',after:'',channel:'instagram'});
  expect(text(q('.inbox-empty'))).toBe('Aucune conversation ouverte sur Instagram.');
  await change(q('[data-inbox-scope]'),'unassigned');
  expect(text(q('.inbox-empty'))).toBe('Aucune conversation ouverte non attribuée sur Instagram.');
  // The next visit starts with every channel: no message is missed because of yesterday's choice.
  pages.pop().destroy();localStorage.clear();
  await mount();
  expect(q('[data-inbox-channel]').value).toBe('');
});

test('a person who reads one channel gets no channel filter; reading again keeps the older conversations loaded (#982)',async()=>{
  list=Array.from({length:45},(_,index)=>conversation(index+1,'Client '+(index+1)));
  extend({list:async(fields,base)=>{const data=await base('list',null,fields),size=Number(fields.size)||40,from=fields.after?40:0;
    return {...data,channels:[{id:'whatsapp',label:'WhatsApp'}],conversations:data.conversations.slice(from,from+size),next:from+size<45?'2026-12-11 10:00:00|40':''};}});
  const page=await mount();
  expect(q('.inbox-by-channel').hidden).toBe(true);
  await page.refresh();
  expect(calls('list').at(-1)[2]).not.toHaveProperty('size');
  await click('[data-inbox-more]');
  expect(host.querySelectorAll('.inbox-item')).toHaveLength(45);
  await page.refresh();
  expect(calls('list').at(-1)[2].size).toBe('45');
  expect(host.querySelectorAll('.inbox-item')).toHaveLength(45);
});

test('« Sélectionner » resolves several conversations at once; one with a new message stays selected (#982)',async()=>{
  extend({bulk:async()=>{list[0].status='resolved';return {notice:'1 conversation résolue. 1 a un nouveau message : vérifiez-la.',done:[1],keep:[2]};}});
  const page=await mount();
  expect(q('[data-inbox-selection]').hidden).toBe(true);
  expect(q('[data-inbox-select]')).toBeNull();
  await click('[data-inbox-select-mode]');
  expect([q('[data-inbox-selection]').hidden,q('[data-inbox-select-mode]').getAttribute('aria-pressed'),text(q('[data-inbox-selected]')),q('[data-inbox-bulk="status"]').disabled]).toEqual([false,'true','Tout sélectionner',true]);
  // The box is beside the row, not in it: the row still opens the conversation.
  expect(q('[data-inbox-select="1"]').closest('button')).toBeNull();
  expect(q('[data-inbox-select="1"]').getAttribute('aria-label')).toBe('Sélectionner Salma Bennani');
  await change(q('[data-inbox-select="1"]'),true);
  expect([text(q('[data-inbox-selected]')),q('[data-inbox-select-all]').indeterminate]).toEqual(['1 sélectionnée',true]);
  // Reading again keeps the choice and the focus.
  q('[data-inbox-select="1"]').focus();
  await page.refresh();
  expect(q('[data-inbox-select="1"]').checked).toBe(true);
  expect(document.activeElement).toBe(q('[data-inbox-select="1"]'));
  await change(q('[data-inbox-select-all]'),true);
  expect([text(q('[data-inbox-selected]')),q('[data-inbox-select-all]').checked]).toEqual(['2 sélectionnées',true]);
  await click('[data-inbox-bulk="status"]');
  // Each goes with the latest message the page showed.
  expect(calls('bulk')[0][2]).toEqual({change:'status',status:'resolved',items:'1:10,2:20'});
  expect(notice).toHaveBeenLastCalledWith('1 conversation résolue. 1 a un nouveau message : vérifiez-la.');
  expect(texts('.inbox-name')).toEqual(['+212 6 00 00 00 02']);
  expect([text(q('[data-inbox-selected]')),q('[data-inbox-select="2"]').checked]).toEqual(['1 sélectionnée',true]);
  // Échap ends the selection; another filter starts from none.
  q('[data-inbox-select="2"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect([q('[data-inbox-selection]').hidden,q('[data-inbox-select]'),document.activeElement===q('[data-inbox-select-mode]')]).toEqual([true,null,true]);
  await click('[data-inbox-select-mode]');
  await change(q('[data-inbox-select="2"]'),true);
  await click('[data-inbox-filter="resolved"]');
  expect([text(q('[data-inbox-selected]')),text(q('[data-inbox-bulk="status"]'))]).toEqual(['Tout sélectionner','Rouvrir']);
  // A conversation that leaves the list leaves the selection.
  await click('[data-inbox-filter="all"]');
  await change(q('[data-inbox-select="2"]'),true);
  list=list.filter(row=>row.id!==2);
  await page.refresh();
  expect(q('[data-inbox-bulk="status"]').disabled).toBe(true);
});

test('a refused group action keeps the selection; several conversations are assigned together with one note (#982)',async()=>{
  let refuse=true;
  list[1].assignee={id:8,name:'Salma Idrissi'};
  extend({bulk:async()=>{if(refuse){refuse=false;throw Error('Boîte de réception indisponible. Réessayez.');}return {notice:'2 conversations attribuées à Karim Benali.',done:[1,2],keep:[]};},
    assignees:async()=>({people:[{id:7,name:'Karim Benali',away:''},{id:8,name:'Salma Idrissi',away:''}],assignee:null,me:7})});
  await mount();
  await click('[data-inbox-select-mode]');
  await change(q('[data-inbox-select-all]'),true);
  await click('[data-inbox-bulk="status"]');
  expect(notice).toHaveBeenLastCalledWith('Boîte de réception indisponible. Réessayez.');
  expect([text(q('[data-inbox-selected]')),q('[data-inbox-bulk="status"]').disabled]).toEqual(['2 sélectionnées',false]);
  await click('[data-inbox-bulk="assign"]');
  const dialog=document.querySelector('dialog.inbox-assign-dialog'),person=dialog.querySelector('[data-assign-person]');
  await wait(0);
  expect(text(dialog.querySelector('h2'))).toBe('Attribuer 2 conversations');
  expect(calls('assignees')[0][2]).toEqual({});
  expect(calls('history')).toHaveLength(0);
  // They have not the same person: nothing is chosen for them.
  expect([person.value,dialog.querySelector('[data-assign-save]').disabled]).toEqual(['',true]);
  await change(person,'0');
  expect(text(dialog.querySelector('[data-assign-save]'))).toBe('Retirer l’attribution');
  await change(person,'7');
  dialog.querySelector('[data-assign-note]').value=' Départ du 27 ';
  dialog.querySelector('[data-assign-save]').click();await wait(0);await wait(0);
  expect(calls('bulk').at(-1)[2]).toEqual({change:'assign',user_id:'7',note:'Départ du 27',items:'1:0,2:8'});
  expect([dialog.open,q('[data-inbox-selection]').hidden]).toEqual([false,true]);
  expect(notice).toHaveBeenLastCalledWith('2 conversations attribuées à Karim Benali.');
  expect(document.activeElement).toBe(q('[data-inbox-select-mode]'));
});

test('the notice of several conversations opens « À moi » without changing the kept choice (#982)',async()=>{
  history.replaceState(null,'','/CRM/inbox?scope=mine');
  await mount();
  expect(calls('list')[0][2].scope).toBe('mine');
  expect([q('[data-inbox-scope]').value,location.search,localStorage.getItem('triplan.inbox.scope')]).toEqual(['mine','',null]);
});

const QUICK={variables:[{token:'{{prenom}}',label:'Prénom'},{token:'{{lien_paiement}}',label:'Lien de paiement'}],title_max:60,text_max:2000,
  replies:[{id:1,title:'Accueil',text:'Bonjour {{prenom}},',revision:1,by:'Karim Benali',at:'2026-12-20 09:00:00'},{id:2,title:'Payer <b>',text:'Pour payer : {{lien_paiement}}',revision:3,by:'Salma Idrissi',at:'2026-12-21 09:00:00'}]};
const quick=()=>document.querySelector('dialog.inbox-quick-dialog');
const press=async selector=>{quick().querySelector(selector).click();await wait(0);await wait(0);};

test('« Réponses rapides » puts a text filled for the conversation into the reply, as if typed, and sends nothing (#982)',async()=>{
  let filled={text:'Bonjour Salma,',missing:[]};
  extend({quick_replies:async()=>JSON.parse(JSON.stringify(QUICK)),quick_reply:async()=>filled});
  await mount();
  await click('[data-inbox-open="1"]');
  // Read only when the dialog opens.
  expect(calls('quick_replies')).toHaveLength(0);
  await click('[data-inbox-quick]');
  expect([...quick().querySelectorAll('.inbox-quick-name')].map(text)).toEqual(['Accueil','Payer <b>']);
  expect(quick().querySelector('.inbox-quick-list b')).toBeNull();
  expect(quick().querySelector('[data-quick-edit="1"]').title).toBe('Modifier. Modifiée par Karim Benali le 20/12/2026');
  await press('[data-quick-pick="1"]');
  expect(calls('quick_reply')[0][2]).toEqual({id:'1',reply_id:'1'});
  expect(quick()).toBeNull();
  const box=q('[data-inbox-text]');
  expect([box.value,document.activeElement]).toEqual(['Bonjour Salma,',box]);
  expect(calls('reply')).toHaveLength(0);
  // A second one goes on its own line, at the caret; a link that cannot be made stays, with the reason.
  filled={text:'Pour payer : {{lien_paiement}}',missing:[{token:'{{lien_paiement}}',label:'Lien de paiement',reason:'Le paiement ne peut pas être repris depuis ce dossier.',removed:false}]};
  await click('[data-inbox-quick]');await press('[data-quick-pick="2"]');
  expect(box.value).toBe('Bonjour Salma,\nPour payer : {{lien_paiement}}');
  expect(text(q('[data-inbox-hint]'))).toBe('Lien de paiement : Le paiement ne peut pas être repris depuis ce dossier. Remplacez ou retirez {{lien_paiement}} avant d’envoyer.');
  expect(q('[data-inbox-hint]').classList.contains('is-error')).toBe(true);
  // The draft stays with its conversation, and a colleague's reply read in since then still holds the send.
  threads[1].push(message(60,'out','Déjà répondu',{by:'Salma Idrissi'}));
  list[0].last_message_id=60;
  await pages[0].refresh();
  await click('[data-inbox-open="2"]');await click('[data-inbox-open="1"]');
  expect(q('[data-inbox-text]').value).toContain('Pour payer');
  q('[data-inbox-compose]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);
  expect(calls('reply')[0][2].seen).toBe('15');
});

test('quick replies are offered only where a text can be written, and a first name not known is said (#982)',async()=>{
  extend({quick_replies:async()=>({...QUICK,replies:[]}),quick_reply:async()=>({text:'Bonjour,',missing:[{token:'{{prenom}}',label:'Prénom',reason:'Prénom inconnu.',removed:true}]})});
  await mount();
  await click('[data-inbox-open="2"]');
  expect([q('[data-inbox-quick]'),texts('[data-inbox-templates]')]).toEqual([null,['Envoyer un modèle']]);
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-mode="note"]');
  expect(q('[data-inbox-quick]')).toBeNull();
  await click('[data-inbox-mode="reply"]');
  await click('[data-inbox-quick]');
  expect(text(quick().querySelector('.inbox-empty'))).toBe('Aucune réponse rapide. Ajoutez la première : toute l’équipe pourra l’utiliser.');
  quick().querySelector('[data-quick-close]').click();
  expect(document.activeElement).toBe(q('[data-inbox-quick]'));
  extend({quick_replies:async()=>JSON.parse(JSON.stringify(QUICK))});
  await click('[data-inbox-quick]');await press('[data-quick-pick="1"]');
  expect(text(q('[data-inbox-hint]'))).toBe('Prénom inconnu : le texte est sans prénom.');
  expect(q('[data-inbox-hint]').classList.contains('is-error')).toBe(false);
});

test('anyone adds, changes and deletes a quick reply; a colleague’s change is shown before it is replaced (#982)',async()=>{
  const store=JSON.parse(JSON.stringify(QUICK));let conflict=true;
  extend({quick_replies:async()=>JSON.parse(JSON.stringify(store)),
    quick_reply_save:async fields=>{
      if(fields.reply_id==='2'&&conflict){conflict=false;store.replies[1]={...store.replies[1],revision:4,text:'Lien : {{lien_paiement}}'};throw Error('Salma Idrissi vient de modifier cette réponse : « Payer », « Lien ».');}
      const saved=Number(fields.reply_id)||9,row={id:saved,title:fields.title,text:fields.text,revision:Number(fields.revision)+1,by:'Amina',at:'2026-12-23 09:00:00'};
      store.replies=[...store.replies.filter(reply=>reply.id!==saved),row];return {saved,...JSON.parse(JSON.stringify(store))};},
    quick_reply_delete:async fields=>{store.replies=store.replies.filter(reply=>reply.id!==Number(fields.reply_id));return JSON.parse(JSON.stringify(store));}});
  await mount();
  await click('[data-inbox-open="1"]');
  await click('[data-inbox-quick]');
  await press('[data-quick-new]');
  const field=name=>quick().querySelector('[data-quick-'+name+']');
  field('title').value='Horaires';field('text').value='Bonjour ';field('text').setSelectionRange(8,8);
  await press('[data-quick-variable="{{prenom}}"]');
  expect(field('text').value).toBe('Bonjour {{prenom}}');
  // A text being written is not lost by the cross or Échap.
  await press('[data-quick-close]');
  quick().dispatchEvent(new Event('cancel',{cancelable:true}));
  expect([quick().open,text(field('error'))]).toEqual([true,'Enregistrez la réponse ou choisissez « Annuler ».']);
  await press('[data-quick-save]');
  expect(calls('quick_reply_save')[0][2]).toEqual({reply_id:'0',revision:'0',title:'Horaires',text:'Bonjour {{prenom}}'});
  expect(notice).toHaveBeenLastCalledWith('Réponse enregistrée.');
  expect(document.activeElement).toBe(quick().querySelector('[data-quick-pick="9"]'));

  await press('[data-quick-edit="2"]');
  field('text').value='Mon texte';
  await press('[data-quick-save]');await wait(0);
  expect([text(field('error')),field('text').value]).toEqual(['Salma Idrissi vient de modifier cette réponse : « Payer », « Lien ».','Mon texte']);
  await press('[data-quick-save]');
  expect(calls('quick_reply_save').at(-1)[2]).toEqual({reply_id:'2',revision:'4',title:'Payer <b>',text:'Mon texte'});

  await press('[data-quick-edit="1"]');
  await press('[data-quick-delete]');
  expect([text(field('delete')),calls('quick_reply_delete').length]).toEqual(['Supprimer pour toute l’équipe ?',0]);
  await press('[data-quick-delete]');
  expect(calls('quick_reply_delete')[0][2]).toEqual({reply_id:'1',revision:'1'});
  expect([...quick().querySelectorAll('.inbox-quick-name')].map(text)).toEqual(['Horaires','Payer <b>']);
});

describe('response times (#982 part 2)',()=>{
  const line=(name,extra={})=>({name,replies:4,first:600,on_target:75,waiting:0,resolved:2,resolution:10800,...extra});
  const report=(extra={})=>({week:'2026-12-07',since:'2026-12-01',everyone:true,weeks:[{value:'2026-12-07',label:'Cette semaine'},{value:'2026-11-30',label:'Du 30/11 au 06/12'}],
    total:line('',{replies:9,first:1500}),agents:[line('Karim <Benali>'),line('Non attribuées',{replies:0,first:null,on_target:0,waiting:3,resolved:0,resolution:null})],channels:[line('WhatsApp')],
    waiting:3,late:2,closed:1,targets:[{name:'WhatsApp',seconds:900},{name:'Instagram',seconds:0}],...extra});
  let mounted,answer;
  const start=async()=>{
    const base=request;answer=jest.fn(async()=>report());
    request=jest.fn((operation,signal,fields)=>operation==='delays'?answer(fields):base(operation,signal,fields));
    window.eval(source);mounted=window.TriplanNextInbox.mount(host,{notice,request});await mounted.ready;
  };
  const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
  const dialog=()=>document.querySelector('.inbox-delays-dialog');
  afterEach(()=>{mounted?.destroy();dialog()?.remove();});

  test('a late row shows its waiting time in words, a row in time shows nothing',async()=>{
    list[0].waiting={since:'2026-12-11 10:40:00',late:true};list[1].waiting={since:'2026-12-11 11:55:00',late:false};
    await start();
    const tags=[...host.querySelectorAll('.inbox-late')];
    expect(tags.map(node=>node.textContent)).toEqual(['En retard, attend depuis 1 h 20']);
    expect(tags[0].closest('[data-inbox-open]').dataset.inboxOpen).toBe('1');
    expect(host.querySelector('[data-inbox-scope] option[value="late"]').dataset.count).toBe('1');
  });

  test('« En retard » lists the late ones, and the notice opens it without keeping the choice',async()=>{
    list[0].waiting={since:'2026-12-11 10:40:00',late:true};
    history.replaceState(null,'','/CRM/inbox?scope=late');
    await start();
    expect([...host.querySelectorAll('[data-inbox-open]')].map(node=>node.dataset.inboxOpen)).toEqual(['1']);
    expect([localStorage.getItem('triplan.inbox.scope'),location.search]).toEqual([null,'']);
    list[0].waiting=null;await mounted.refresh();
    expect(host.querySelector('.inbox-empty').textContent).toBe('Aucune conversation ouverte en retard.');
  });

  test('« Délais » is read when opened: the week by agent and by channel, then an earlier week',async()=>{
    await start();
    expect(answer).not.toHaveBeenCalled();
    const button=host.querySelector('[data-inbox-delays]');button.click();await settle();
    expect(answer).toHaveBeenCalledWith({});
    expect([...dialog().querySelectorAll('h3')].map(node=>node.textContent)).toEqual(['Toute l’équipe','Par agent','Par canal']);
    const cells=[...dialog().querySelectorAll('tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent));
    expect(cells[0]).toEqual(['Karim <Benali>','4','10 min','75 %','0','2','3 h']);
    expect(cells[1]).toEqual(['Non attribuées','0','—','0 %','3','0','—']);
    expect(dialog().querySelector('tbody td').dataset.label).toBe('Réponses');
    expect(dialog().querySelector('.inbox-delays-notes').textContent).toContain('En ce moment, 3 clients attendent une réponse, dont 2 en retard.');
    expect(dialog().querySelector('.inbox-delays-notes').textContent).toContain('Objectifs : WhatsApp 15 min, Instagram aucun. Mesuré depuis le 1 décembre 2026.');
    const [earlier,later]=dialog().querySelectorAll('[data-delays-week]');
    expect([earlier.disabled,later.disabled]).toEqual([false,true]);
    answer.mockResolvedValueOnce(report({week:'2026-11-30',agents:[],channels:[],waiting:0,closed:0}));
    earlier.click();await settle();
    expect(answer).toHaveBeenLastCalledWith({week:'2026-11-30'});
    expect(dialog().querySelector('.inbox-empty').textContent).toBe('Aucune réponse à mesurer cette semaine-là.');
    // The first week: its arrow stops, the choice of the week takes the focus.
    expect(dialog().querySelector('[data-delays-week]').disabled).toBe(true);
    expect(document.activeElement).toBe(dialog().querySelector('[data-delays-select]'));
    dialog().querySelector('[data-delays-close]').click();
    expect([dialog(),document.activeElement]).toEqual([null,button]);
  });

  test('the satisfaction column shows once clients are asked (#995)',async()=>{
    await start();
    answer.mockResolvedValueOnce(report({survey:true,asked:3,total:line('',{scores:2,score:3.5}),agents:[line('Karim',{scores:2,score:4}),line('Salma',{scores:0,score:null})]}));
    host.querySelector('[data-inbox-delays]').click();await settle();
    expect([...dialog().querySelectorAll('tbody tr')].slice(0,2).map(row=>[row.lastElementChild.textContent,row.lastElementChild.dataset.label])).toEqual([['4,0 / 5 (2)','Satisfaction'],['—','Satisfaction']]);
    expect(dialog().textContent).toContain('3,5 / 5 (2)');
    expect(dialog().querySelector('.inbox-delays-notes').textContent).toContain('3 questions envoyées par l’équipe cette semaine-là.');
    expect(dialog().querySelector('tbody tr').querySelectorAll('.is-late').length).toBe(0);
  });

  test('a commercial reads their own figures; a failure offers to try again',async()=>{
    await start();
    answer.mockRejectedValueOnce(Error('Boîte de réception indisponible. Réessayez.'));
    host.querySelector('[data-inbox-delays]').click();await settle();
    expect(dialog().textContent).toContain('Boîte de réception indisponible.');
    answer.mockResolvedValueOnce(report({everyone:false,agents:[line('Salma Idrissi')],waiting:1,late:0}));
    dialog().querySelector('[data-delays-reload]').click();await settle();
    expect([...dialog().querySelectorAll('h3')].map(node=>node.textContent)).toEqual(['Toute l’équipe','Vous','Vos réponses par canal']);
    expect(dialog().querySelector('.is-strong').textContent).toBe('En ce moment, 1 client attend votre réponse.');
  });
});

describe('emails (#978)',()=>{
  const file=(id,name,extra={})=>({id,kind:'document',kind_label:'Document',mime:'application/pdf',name,size:52000,voice:false,state:'stored',state_label:'Disponible',error:'',inline:false,url:'/f?id='+id,...extra});
  const email=(id,text,extra={})=>message(id,'in',text,{channel:'email',title:'Voyage à *Zanzibar*',source:'email_incoming',source_label:'Message reçu',quoted:'',files:[],...extra});
  const filtered=(id,extra={})=>({id,name:'Salma <Bennani>',address:'salma@example.com',subject:'Absence du bureau',text:'Je veux réserver',reason:'auto',reason_label:'Réponse automatique',at:'2026-12-11 09:00:00',releasable:true,...extra});
  let mounted,answers,composer;
  const start=async()=>{
    const base=request;answers={filtered:jest.fn(async()=>({items:[filtered(5),filtered(6,{name:'',address:'x@example.com',reason:'virus',reason_label:'Virus',releasable:false})],next:'',keep_days:30,health:null})),
      release:jest.fn(async()=>({notice:'Email remis dans la boîte.',conversation_id:3}))};
    request=jest.fn(async(operation,signal,fields)=>{
      if(answers[operation])return answers[operation](fields);
      const data=await base(operation,signal,fields);
      if(operation==='list')data.filtered=true;
      if(operation==='thread'&&fields.id==='3')data.composer={live:true,templates:false,blocked:'',text_max:20000,caption_max:20000,files:{document:{types:['application/pdf'],megabytes:15}},upload_max:0,file_refused:'Ce type de fichier ne peut pas être joint.',
        email:{from:'contact@triplan.ma',subject:'Re: Voyage <b>',signature:'Nadia Alaoui, Triplan'},...composer};
      return data;
    });
    window.eval(source);mounted=window.TriplanNextInbox.mount(host,{notice,request});await mounted.ready;
  };
  const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
  const dialog=()=>document.querySelector('.inbox-filtered-dialog');
  beforeEach(()=>{
    composer={};
    list.push(conversation(3,'Salma B.',{channel:'email',channel_label:'Email',phone:'salma@example.com',window:{open:true,ends_at:'',human_agent:false,human_agent_ends_at:''},preview:{direction:'in',text:'Voyage — Bonjour',title:'Voyage',status:'received'}}));
    threads[3]=[email(31,'Bonjour *vous*, voir https://example.com/a <img src=x onerror=alert(1)>',{quoted:'> Merci <b>',media:file(1,'passeport.pdf'),files:[file(2,'facture.pdf.exe',{state:'blocked',state_label:'Fichier non gardé',error:'Fichier bloqué : ce type de fichier peut être dangereux.'})]}),
      email(32,'',{title:'',source:'contact_form',source_label:'Formulaire de contact'})];
  });
  afterEach(()=>{mounted?.destroy();dialog()?.remove();});

  test('the score given by email shows under its question, as plain text (#995)',async()=>{
    const asked=(id,survey)=>message(id,'out','Comment notez-vous nos réponses ?',{channel:'email',title:'Re: Voyage',source:'survey',source_label:'Question de satisfaction',quoted:'',files:[],...(survey?{survey}:{})});
    threads[3].push(asked(41,{score:2,label:'2 · Décevant',comment:'Trop <b>lent</b>\nMerci',at:'2026-12-11 10:00:00'}),asked(42,{score:5,label:'5 · Excellent',comment:'',at:'2026-12-11 10:00:00'}),asked(43));
    await start();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    const [low,good]=host.querySelectorAll('.inbox-score');
    expect(host.querySelectorAll('.inbox-score').length).toBe(2);
    expect([low.classList.contains('is-low'),low.querySelector('strong').textContent,low.querySelector('b'),low.querySelector('[dir]').innerHTML]).toEqual([true,'Note : 2 · Décevant',null,'Trop &lt;b&gt;lent&lt;/b&gt;<br>Merci']);
    expect([good.classList.contains('is-low'),good.textContent.trim(),low.closest('[data-message]').dataset.message]).toEqual([false,'Note : 5 · Excellent','41']);
  });

  test('an email shows its subject, its text as written, every file and the quoted message folded',async()=>{
    await start();
    expect(host.querySelector('[data-inbox-open="3"] .fa-solid.fa-envelope')).not.toBeNull();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    const [first,second]=host.querySelectorAll('.inbox-message');
    expect(first.querySelector('.inbox-subject').textContent).toBe('Voyage à *Zanzibar*');
    expect(first.querySelector('.inbox-text').textContent).toBe('Bonjour *vous*, voir https://example.com/a <img src=x onerror=alert(1)>');
    expect([first.querySelector('strong'),first.querySelector('img'),first.querySelector('.inbox-text a').getAttribute('href')]).toEqual([null,null,'https://example.com/a']);
    expect([...first.querySelectorAll('.inbox-file-name')].map(node=>node.textContent)).toEqual(['passeport.pdf','facture.pdf.exe']);
    expect(first.querySelector('.is-missing').textContent).toContain('peut être dangereux');
    expect([first.querySelector('.is-missing button'),first.querySelector('.is-missing a')]).toEqual([null,null]);
    const quoted=first.querySelector('.inbox-quoted');
    expect([quoted.open,quoted.querySelector('p').textContent]).toEqual([false,'> Merci <b>']);
    expect([second.querySelector('.inbox-source').textContent,second.querySelector('.inbox-subject').textContent,second.querySelector('.is-label').textContent]).toEqual(['Formulaire de contact','Sans objet','Message sans texte']);
    // Under the title, the channel and the address; no reply window.
    expect(host.querySelector('.inbox-phone').textContent).toBe('Email · salma@example.com');
    expect(host.querySelector('[data-inbox-state]').hidden).toBe(true);
  });

  test('a reply shows its subject, sender and signature; Entrée goes to the line, Ctrl + Entrée sends',async()=>{
    await start();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    const mail=host.querySelector('[data-inbox-mail]'),text=host.querySelector('[data-inbox-text]');
    expect([mail.querySelector('.inbox-mail-subject').textContent,mail.querySelector('b'),mail.lastElementChild.textContent]).toEqual(['Re: Voyage <b>',null,'De contact@triplan.ma · Signé : Nadia Alaoui, Triplan']);
    expect([text.rows,text.maxLength,text.getAttribute('enterkeyhint')]).toEqual([4,20000,'enter']);
    // Quick replies fill an email too; it has no template.
    expect([host.querySelector('[data-inbox-quick]'),host.querySelector('[data-inbox-templates]')]).toEqual([expect.anything(),null]);

    const sent=jest.fn(async()=>({message:message(40,'out','Bonjour',{channel:'email',title:'Re: Voyage <b>',status:'sent',status_label:'Envoyé',source:'inbox',source_label:'Boîte de réception',quoted:'',files:[],by:'Nadia'}),notice:'Email envoyé.',sent:true}));
    answers.reply=sent;
    text.value='Bonjour';
    const press=extra=>{const event=new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...extra});text.dispatchEvent(event);return event.defaultPrevented;};
    expect(press({})).toBe(false);await settle();
    expect(sent).not.toHaveBeenCalled();
    expect(press({ctrlKey:true})).toBe(true);await settle();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0][0]).toMatchObject({id:'3',text:'Bonjour'});
    expect(notice).toHaveBeenLastCalledWith('Email envoyé.');
    const last=[...host.querySelectorAll('.inbox-message')].pop();
    expect([last.classList.contains('is-out'),last.querySelector('.inbox-subject').textContent,last.querySelector('.inbox-by').textContent]).toEqual([true,'Re: Voyage <b>','Nadia']);
  });

  test('a file joins the same email; one too heavy or of another kind is refused',async()=>{
    await start();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    const attach=given=>{const input=host.querySelector('[data-inbox-file]');Object.defineProperty(input,'files',{configurable:true,value:[given]});input.dispatchEvent(new Event('change',{bubbles:true}));};
    const heavy=new File(['x'],'gros.pdf',{type:'application/pdf'});Object.defineProperty(heavy,'size',{value:16*1048576});
    attach(heavy);
    expect(notice).toHaveBeenLastCalledWith('Fichier trop lourd : 15 Mo au plus pour un email.');
    attach(new File(['x'],'a.zip',{type:'application/zip'}));
    expect(notice).toHaveBeenLastCalledWith('Ce type de fichier ne peut pas être joint.');
    attach(new File(['x'],'devis.pdf',{type:'application/pdf'}));
    expect(host.querySelector('[data-inbox-attachment] .inbox-file-name').textContent).toBe('devis.pdf');
    expect(host.querySelector('[data-inbox-text]').placeholder).toBe('Message…');
  });

  test('an email that bounced says so in plain words, the server’s reason kept aside',async()=>{
    threads[3].push(message(33,'out','Bonjour',{channel:'email',title:'Re: Voyage',status:'bounced',status_label:'Rebond',error:'Permanent · smtp; 550 5.1.1 <x>',quoted:'',files:[]}));
    await start();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    const error=host.querySelector('[data-message="33"] .inbox-error');
    expect([error.textContent,error.title]).toEqual(['Email non remis : la messagerie du client l’a refusé.','Permanent · smtp; 550 5.1.1 <x>']);
  });

  test('without Amazon SES the box says why no email can leave',async()=>{
    composer={blocked:'Amazon SES n’est pas configuré.'};
    await start();
    host.querySelector('[data-inbox-open="3"]').click();await settle();
    expect(host.querySelector('[data-inbox-composer]').textContent).toContain('Amazon SES n’est pas configuré.');
    expect(host.querySelector('[data-inbox-text]')).toBeNull();
  });

  test('« Emails filtrés » is offered only where emails are received',async()=>{
    window.eval(source);mounted=window.TriplanNextInbox.mount(host,{notice,request});await mounted.ready;
    expect(host.querySelector('[data-inbox-filtered]').hidden).toBe(true);
  });

  test('a filtered email is put back, then opened; a virus never is',async()=>{
    await start();
    const button=host.querySelector('[data-inbox-filtered]');
    expect(button.hidden).toBe(false);
    button.click();await settle();
    const [mail,virus]=dialog().querySelectorAll('.inbox-filtered-item');
    expect([mail.querySelector('strong').textContent,mail.querySelector('.inbox-filtered-address').textContent,mail.querySelector('.inbox-filtered-reason').textContent]).toEqual(['Salma <Bennani>','salma@example.com','Réponse automatique']);
    expect([virus.querySelector('strong').textContent,virus.querySelector('button')]).toEqual(['x@example.com',null]);
    answers.release.mockRejectedValueOnce(Error('Cet email n’est plus conservé (30 jours).'));
    mail.querySelector('button').click();await settle();
    expect(notice).toHaveBeenLastCalledWith('Cet email n’est plus conservé (30 jours).');
    dialog().querySelector('[data-filtered-release="5"]').click();await settle();
    expect(answers.release).toHaveBeenLastCalledWith({id:'5'});
    expect(notice).toHaveBeenLastCalledWith('Email remis dans la boîte.');
    const open=dialog().querySelector('[data-filtered-open]');
    expect(document.activeElement).toBe(open);
    open.click();await settle();
    expect([dialog(),host.querySelector('[data-inbox-title]').textContent]).toEqual([null,'Salma B.']);
  });

  test('older ones follow, an administrator sees a receiving error, and an empty list says so',async()=>{
    await start();
    answers.filtered.mockResolvedValueOnce({items:[filtered(5)],next:'2026-12-11 09:00:00|5',keep_days:30,health:{configured:true,address:'contact@triplan.ma',error:'Amazon refuse la clé.',error_at:'2026-12-11 08:00:00'}});
    host.querySelector('[data-inbox-filtered]').click();await settle();
    expect(dialog().querySelector('.inbox-filtered-alert').textContent).toContain('Amazon refuse la clé. Depuis le 11 déc. à 08:00.');
    answers.filtered.mockResolvedValueOnce({items:[filtered(5),filtered(4)],next:'',keep_days:30,health:null});
    dialog().querySelector('[data-filtered-more]').click();await settle();
    expect(answers.filtered).toHaveBeenLastCalledWith({before:'2026-12-11 09:00:00|5'});
    expect([...dialog().querySelectorAll('[data-filtered-item]')].map(node=>node.dataset.filteredItem)).toEqual(['5','4']);
    expect([dialog().querySelector('.inbox-filtered-alert')!==null,dialog().querySelector('[data-filtered-more]')]).toEqual([true,null]);
    dialog().querySelector('[data-filtered-close]').click();
    answers.filtered.mockResolvedValueOnce({items:[],next:'',keep_days:30,health:null});
    host.querySelector('[data-inbox-filtered]').click();await settle();
    expect(dialog().querySelector('.inbox-empty').textContent).toBe('Aucun email filtré.');
  });
});
