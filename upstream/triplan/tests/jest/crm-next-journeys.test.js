const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next/'+name),'utf8');
const source=read('journeys.js'),campaignsSource=read('campaigns-page.js');
const figures=(extra={})=>({sent:0,failed:0,skipped:0,simulated:0,uncertain:0,opened:0,clicked:0,unsubscribed:0,leads:0,bookings:0,paid:0,received:null,...extra});
const journey=(id,label,extra={})=>({id,label,when:'Le jour de l’anniversaire, à 10 h.',months:null,enabled:false,since:'',by:'',checked_at:'',problem:'',waits:false,
  messages:[{channel:'email',id:0,subject:'',missing:'À relire et à tester.'}],figures:figures(),...extra});
const tested={channel:'email',id:31,subject:'Il y a un an : {{voyage}}',missing:''};
const listing=(extra={})=>({journeys:[journey('birthday','Anniversaire du client'),
  journey('trip_anniversary','Anniversaire du voyage',{messages:[tested]}),
  journey('win_back','Retour des anciens voyageurs',{months:12,enabled:true,since:'2026-12-20T10:00:00Z',by:'Admin Triplan',checked_at:'2026-12-24T09:15:00Z',messages:[{...tested,id:32,subject:'On repart ?'}],
    figures:figures({sent:1240,opened:300,clicked:41,leads:6,bookings:2,received:5400,skipped:3})})],
  window:30,other_currencies:0,can_turn:true,can_stop:true,can_prepare:true,sending:{enabled:true,paused:false},...extra});
let host,request,notice,confirm,opened,answers,view;

beforeEach(()=>{
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  opened=jest.fn();notice=jest.fn();confirm=jest.fn().mockResolvedValue(false);
  answers={journeys:()=>listing()};
  request=jest.fn(async(operation,signal,fields)=>answers[operation](fields));
  delete window.TriplanNextJourneys;window.eval(source);
});
afterEach(()=>view?.destroy());
const mount=async()=>{view=window.TriplanNextJourneys.mount(host,{request,notice,confirm,open:opened});await view.ready;};
const wait=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const q=selector=>host.querySelector(selector);
const text=node=>node.textContent.replace(/\s+/g,' ').trim();
const calls=operation=>request.mock.calls.filter(call=>call[0]===operation).map(call=>call[2]);
const click=async selector=>{q(selector).click();await wait();};
const row=id=>'[data-journey="'+id+'"] ';

test('each journey shows its switch, its message and what it brought in (#990)',async()=>{
  await mount();
  const switches=[...host.querySelectorAll('[data-journey-switch]')];
  expect(switches.map(node=>[node.checked,node.disabled])).toEqual([[false,true],[false,false],[true,false]]);
  expect(text(q(row('birthday')+'.auto-journey-message'))).toBe('Email déjà rédigéÀ relire et à tester.Ouvrir le message');
  expect(text(q(row('win_back')+'.auto-journey-message'))).toBe('On repart ? Message testéModifier');
  expect([...host.querySelectorAll(row('win_back')+'.auto-journey-figures > div')].map(node=>text(node.querySelector('dt'))+' '+text(node.querySelector('dd'))))
    .toEqual(['Envoyés 1 240','Ouverts 300','Cliqués 41','Demandes 6','Réservations 2','Payés 0','Encaissé (MAD) 5 400','Désinscriptions 0','Ignorés 3']);
  expect(q(row('birthday')+'.auto-journey-figures')).toBeNull();
  expect(text(q(row('birthday')))).toContain('Aucun envoi pour l’instant.');
  expect(q(row('win_back')+'[data-journey-months]').value).toBe('12');
  expect(q(row('birthday')+'[data-journey-months]')).toBeNull();
  expect(text(q('[data-journeys-status]'))).toBe('1 parcours en marche.');
});

test('one click turns a journey on or off, and a refusal is said on it (#990)',async()=>{
  await mount();
  const on=listing();on.journeys[1].enabled=true;
  answers.journey_turn=()=>({...on,notice:'Parcours en marche.'});
  await click(row('trip_anniversary')+'[data-journey-switch]');
  expect(calls('journey_turn')).toEqual([{journey:'trip_anniversary',on:'1'}]);
  expect(q(row('trip_anniversary')+'[data-journey-switch]').checked).toBe(true);
  expect(document.activeElement).toBe(q(row('trip_anniversary')+'[data-journey-switch]'));
  expect(notice).toHaveBeenLastCalledWith('Parcours en marche.');
  answers.journey_turn=()=>{throw Error('Arrêt refusé.');};
  await click(row('win_back')+'[data-journey-switch]');
  expect(calls('journey_turn')[1]).toEqual({journey:'win_back',on:'0'});
  expect([q(row('win_back')+'[data-journey-switch]').checked,text(q(row('win_back')+'.campaign-error'))]).toEqual([true,'Arrêt refusé.']);
});

test('a journey that waits says why and can be turned on again; a stop of every send says so once (#990)',async()=>{
  const data=listing({sending:{enabled:true,paused:true}});
  Object.assign(data.journeys[2],{problem:'Le message a changé : testez-le, puis remettez le parcours en marche.',waits:true});
  answers.journeys=()=>data;
  await mount();
  expect(text(q('.campaign-note'))).toBe('Arrêt d’urgence : aucun envoi marketing ne part.');
  expect(text(q(row('win_back')+'.campaign-note > span'))).toContain('Le message a changé');
  answers.journey_turn=()=>({...listing(),notice:'Parcours en marche.'});
  await click('[data-journey-action="again"]');
  expect(calls('journey_turn')).toEqual([{journey:'win_back',on:'1'}]);
  expect(q('[data-journey-action="again"]')).toBeNull();
  expect(confirm).not.toHaveBeenCalled();

  // Held for its bounces: accepting the figures is asked first.
  Object.assign(data.journeys[2],{problem:'Réputation d’envoi : 3 % de rebonds définitifs.',reputation_hold:true});
  view.destroy();await mount();
  await click('[data-journey-action="again"]');
  expect(confirm.mock.calls[0][0].message).toContain('3 % de rebonds définitifs');
  expect(calls('journey_turn').length).toBe(1);
  confirm.mockResolvedValue(true);
  await click('[data-journey-action="again"]');
  expect(calls('journey_turn').length).toBe(2);
});

test('the delay of the former travellers is saved when chosen, and the forecast counts on demand (#990)',async()=>{
  await mount();
  const months=listing();months.journeys[2].months=18;
  answers.journey_months=()=>({...months,notice:'Délai enregistré.'});
  const select=q('[data-journey-months]');select.value='18';select.dispatchEvent(new Event('change',{bubbles:true}));await wait();
  expect(calls('journey_months')).toEqual([{journey:'win_back',months:'18'}]);
  expect(q('[data-journey-months]').value).toBe('18');
  answers.journey_forecast=()=>({forecast:{id:'win_back',days:30,past:false,people:214,reached:2,reasons:[{label:'Sans consentement',count:212}]}});
  await click(row('win_back')+'[data-journey-action="forecast"]');
  expect(text(q(row('win_back')+'[data-journey-forecast]'))).toBe('2 personnes joignables sur 214 concernées dans les 30 prochains joursSans consentement212');
  answers.journey_forecast=()=>{throw Error('Calcul impossible.');};
  await click(row('birthday')+'[data-journey-action="forecast"]');
  expect(text(q(row('birthday')+'.campaign-error'))).toBe('Calcul impossible.');
  expect(q(row('birthday')+'[data-journey-action="forecast"]')).not.toBeNull();
});

test('without the rights the page only reads; a failure can be asked again (#990)',async()=>{
  answers.journeys=()=>{throw Error('Service indisponible.');};
  await mount();
  expect(text(q('.campaign-error'))).toBe('Service indisponible.');
  answers.journeys=()=>listing({can_turn:false,can_stop:false,can_prepare:false});
  await click('[data-journey-action="reload"]');
  expect([...host.querySelectorAll('[data-journey-switch], [data-journey-months]')].every(node=>node.disabled)).toBe(true);
  expect(q('[data-journey-action="message"]')).toBeNull();
});

test('« Campagnes » opens a journey’s message without audience, A/B test, launch nor deletion, and goes back (#990)',async()=>{
  history.replaceState(null,'','/CRM/campaigns');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  delete window.TriplanNextCampaigns;window.eval(campaignsSource);
  const email={subject:'Il y a un an : {{voyage}}',preheader:'',layout:'promo',first_name_default:'voyageur',destination_default:'next',blocks:[{type:'text',text:'Bonjour {{destination}}'}]};
  const campaign={id:5,name:'Hiver',journey:'',channel:'email',channel_label:'Email',status:'draft',status_label:'Brouillon',audience_id:3,audience:'Tous',topic:'group_trips',template:'',template_id:'',variables:{},media:'',
    updated_at:'2026-12-23T10:00:00Z',tested:{at:'',to:'',sent:false,current:false},approved:{at:'',count:0,current:false},email:{...email,subject:'Hiver'}};
  let message={...campaign,id:31,name:'Anniversaire du voyage',journey:'trip_anniversary',audience_id:0,audience:'',email};
  Object.assign(answers,{list:()=>({campaigns:[campaign],can_prepare:true,can_approve:true,can_send:true,sending:{enabled:true,paused:false},test_email:'equipe@triplan.ma'}),
    options:()=>({audiences:[{id:3,name:'Tous',count:9}],topics:{group_trips:'Voyages en groupe'},templates:[],others:[],sources:{},layouts:[{key:'promo',name:'Promotions'}],default_layout:'promo',
      blocks:{text:'Texte'},subject_split:{shares:[20],hours:[4],share:20,wait:4}}),
    catalogue:()=>({groups:[],on_sale:[{value:'7',label:'Merzouga'}]}),
    preview:()=>({count:0,contacts:0,reasons:[],problems:[],test_problems:[],live:0,simulated:0,sample:{subject:'Il y a un an : Merzouga',preheader:'',html:'<head></head><p>Bonjour</p>',contact:''},threshold:100}),
    get:()=>({campaign:message}),journey_message:()=>({id:31}),
    save:fields=>{message={...message,email:JSON.parse(fields.email),updated_at:'2026-12-24T10:00:00Z'};return {campaigns:[campaign],campaign:message};},
    test:()=>{message={...message,tested:{at:'2026-12-24T10:01:00Z',to:'equipe@triplan.ma',sent:true,current:true}};return {sent:true,notice:'Test envoyé.',campaign:message};}});
  let page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await page.ready;await wait(20);
  await click('[data-campaign="journeys"]');await wait();
  expect(new URL(location.href).searchParams.get('view')).toBe('journeys');
  expect(document.activeElement).toBe(q('#journeys-title'));
  await click(row('trip_anniversary')+'[data-journey-action="message"]');await wait(20);
  expect(calls('journey_message')).toEqual([{journey:'trip_anniversary',channel:'email'}]);
  expect(new URL(location.href).searchParams.get('campaign')).toBe('31');
  expect(document.activeElement).toBe(q('.campaign-journey h3'));
  expect(text(q('.campaign-journey h3'))).toBe('Anniversaire du voyage');
  expect(['input[name="name"]','select[name="audience"]','select[name="topic"]','input[name="ab"]','[data-campaign="delete"]','[data-campaign="launch"]','.campaign-total'].filter(selector=>q(selector))).toEqual([]);
  expect(host.querySelectorAll('.campaign-item').length).toBe(1);
  expect(calls('preview').at(-1)).toMatchObject({channel:'email',journey:'trip_anniversary'});
  expect(q('select[name="destination_default"]').value).toBe('next');
  expect(text(q('select[name="destination_default"] option:checked'))).toBe('Celle du prochain départ en vente');

  const area=q('[data-block="0"] textarea');area.focus();area.setSelectionRange(0,0);
  await click('[data-text-tool="trip"]');
  expect(area.value).toBe('{{voyage}}Bonjour {{destination}}');
  q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(20);
  expect(calls('save')[0]).toMatchObject({id:'31',name:'Anniversaire du voyage'});
  expect(JSON.parse(calls('save')[0].email).blocks[0].text).toBe('{{voyage}}Bonjour {{destination}}');
  expect(notice).toHaveBeenLastCalledWith('Message enregistré.');
  expect(q('[data-ready]')).toBeNull();
  await click('[data-campaign="test"]');await wait();
  expect(text(q('[data-ready]'))).toContain('mettez le parcours en marche');
  await click('.campaign-journey [data-campaign="journeys"]');await wait();
  expect(q('.journeys')).not.toBeNull();
  await click('[data-campaign="back"]');
  expect(q('[data-campaign-open="5"]').getAttribute('aria-current')).toBe('true');
  expect(document.activeElement).toBe(q('.campaign-list [data-campaign="journeys"]'));
  page.destroy();

  // The message's own address opens it again; one that no longer exists opens the list.
  history.replaceState(null,'','/CRM/campaigns?campaign=31');
  page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await page.ready;
  expect(text(q('.campaign-journey h3'))).toBe('Anniversaire du voyage');
  page.destroy();
  history.replaceState(null,'','/CRM/campaigns?campaign=99');answers.get=()=>{throw Error('Campagne introuvable.');};
  page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await page.ready;
  expect(q('input[name="name"]').value).toBe('Hiver');
  page.destroy();
});
