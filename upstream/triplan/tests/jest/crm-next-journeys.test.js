const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next/'+name),'utf8');
const source=read('journeys.js'),campaignsSource=read('campaigns-page.js');
const figures=(extra={})=>({sent:0,failed:0,skipped:0,simulated:0,uncertain:0,opened:0,clicked:0,replied:0,unsubscribed:0,leads:0,bookings:0,paid:0,received:null,cost:null,...extra});
const journey=(id,label,extra={})=>({id,label,when:'Le jour de l’anniversaire, à 10 h.',months:null,enabled:false,since:'',by:'',checked_at:'',problem:'',waits:false,
  messages:[{channel:'email',id:0,subject:'',missing:'À relire et à tester.',on:false,problem:''}],figures:figures(),...extra});
const tested={channel:'email',id:31,subject:'Il y a un an : {{voyage}}',missing:'',on:false,problem:''};
const listing=(extra={})=>({journeys:[journey('birthday','Anniversaire du client'),
  journey('trip_anniversary','Anniversaire du voyage',{messages:[tested]}),
  journey('win_back','Retour des anciens voyageurs',{months:12,enabled:true,since:'2026-12-20T10:00:00Z',by:'Admin Triplan',checked_at:'2026-12-24T09:15:00Z',messages:[{...tested,id:32,subject:'On repart ?',on:true}],
    figures:figures({sent:1240,opened:300,clicked:41,leads:6,bookings:2,received:5400,skipped:3})})],
  window:30,other_currencies:0,can_turn:true,can_stop:true,can_prepare:true,sending:{enabled:true,paused:false},...extra});
let host,request,notice,confirm,opened,answers,view;

beforeEach(()=>{
  jest.useFakeTimers();
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  opened=jest.fn();notice=jest.fn();confirm=jest.fn().mockResolvedValue(false);
  answers={journeys:()=>listing()};
  request=jest.fn(async(operation,signal,fields)=>answers[operation](fields));
  delete window.TriplanNextJourneys;window.eval(source);
});
// Also after a failure: a page left open would go on in the next test, with its answers.
afterEach(()=>{view?.destroy();view=null;jest.useRealTimers();});
const mount=async()=>{view=window.TriplanNextJourneys.mount(host,{request,notice,confirm,open:opened});await view.ready;};
// The page's own time, not the machine's: a slow redraw cannot make a test look too early.
const wait=(ms=0)=>jest.advanceTimersByTimeAsync(ms);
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
    .toEqual(['Envoyés 1 240','Ouverts ou lus 300','Cliqués 41','Demandes 6','Réservations 2','Payés 0','Encaissé (MAD) 5 400','Désinscriptions 0','Ignorés 3']);
  expect(q(row('birthday')+'.auto-journey-figures')).toBeNull();
  expect(text(q(row('birthday')))).toContain('Aucun envoi pour l’instant.');
  expect(q(row('win_back')+'[data-journey-months]').value).toBe('12');
  expect(q(row('birthday')+'[data-journey-months]')).toBeNull();
  expect(text(q('[data-journeys-status]'))).toBe('1 parcours en marche.');
});

test('a journey shows its WhatsApp message and its email, and adds the one that is not on yet (#990)',async()=>{
  const data=listing(),row2=data.journeys[2];
  row2.messages=[{channel:'whatsapp',id:41,subject:'Bonjour …, on repart ensemble ?',missing:'',on:false,problem:''},{...tested,id:32,subject:'On repart ?',on:true}];
  Object.assign(row2.figures,{replied:4,cost:'12,40 MAD'});
  answers.journeys=()=>data;
  await mount();
  const lines=()=>[...host.querySelectorAll(row('win_back')+'.auto-journey-message')].map(text);
  expect(lines()).toEqual(['Bonjour …, on repart ensemble ? Message testé, pas encore en marcheMettre en marcheModifier','On repart ? Message testéModifier']);
  expect(text(q(row('win_back')+'.auto-journey-figures'))).toContain('Réponses4');
  expect(text(q(row('win_back')+'.auto-journey-figures'))).toContain('Coût WhatsApp12,40 MAD');
  answers.journey_turn=()=>({...listing(),notice:'Parcours en marche.'});
  await click(row('win_back')+'[data-journey-action="again"]');
  expect(calls('journey_turn')).toEqual([{journey:'win_back',on:'1'}]);

  // One that Meta paused says so on its own line, while the other leaves.
  Object.assign(row2.messages[0],{problem:'Le modèle « retour » n’est plus approuvé par Meta (paused).'});
  view.destroy();await mount();
  expect(lines()[0]).toContain('n’est plus approuvé par Meta');
  answers.journey_message=()=>({id:41});
  await click(row('win_back')+'[data-journey-action="message"][data-channel="whatsapp"]');
  expect(calls('journey_message')).toEqual([{journey:'win_back',channel:'whatsapp'}]);
  expect(opened).toHaveBeenCalledWith(41);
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
  answers.journey_forecast=()=>({forecast:{id:'win_back',days:30,past:false,people:214,reached:2,channels:[{label:'WhatsApp',count:1},{label:'Email',count:1}],reasons:[{label:'Sans consentement',count:212}]}});
  await click(row('win_back')+'[data-journey-action="forecast"]');
  expect(text(q(row('win_back')+'[data-journey-forecast]'))).toBe('2 personnes joignables sur 214 concernées dans les 30 prochains joursWhatsApp : 1 · Email : 1Sans consentement212');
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

test('a journey’s WhatsApp message offers its own text to Meta, then its own templates and values (#990)',async()=>{
  history.replaceState(null,'','/CRM/campaigns?campaign=41');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  delete window.TriplanNextCampaigns;window.eval(campaignsSource);
  const proposal={name:'parcours_anniversaire_client',text:'Bonjour Samira, joyeux anniversaire ! Notre idée pour vous : Imilchil.',buttons:['Voir les départs'],status:'',can_submit:true};
  const variable=(key,label,source,extra={})=>({key,slot:'body',name:'1',index:null,card:null,label,example:'',max:1024,sources:['first_name','literal','destination'],source,value:'',...extra});
  const template={id:'101',name:'parcours_anniversaire_client',language:'fr',header:{},opt_out:true,variables:[variable('body:1','Variable {{1}} du message','first_name',{value:'voyageur'}),variable('body:2','Variable {{2}} du message','destination')]};
  let message={id:41,name:'Anniversaire du client',journey:'birthday',channel:'whatsapp',channel_label:'WhatsApp',status:'draft',status_label:'Brouillon',audience_id:0,audience:'',topic:'',template:'',template_id:'',variables:{},media:'',
    updated_at:'2026-12-24T10:00:00Z',tested:{at:'',to:'',sent:false,current:false},approved:{at:'',count:0,current:false},email:null,choices:{templates:[],others:[]},proposal};
  Object.assign(answers,{list:()=>({campaigns:[],can_prepare:true,can_approve:true,can_send:true,sending:{enabled:true,paused:false},test_numbers:['212600000099']}),
    options:()=>({audiences:[],topics:{},templates:[{...template,id:'7',name:'promo_hiver'}],others:[],sources:{first_name:'Prénom du contact',literal:'Texte fixe',destination:'Destination proposée'},layouts:[],blocks:{}}),
    preview:fields=>({count:0,contacts:0,reasons:[],problems:fields.template_id?[]:['Choisissez un modèle approuvé.'],test_problems:fields.template_id?[]:['Choisissez un modèle approuvé.'],live:0,simulated:0,
      sample:fields.template_id?{contact:'',text:'Bonjour voyageur. Notre idée pour vous : Paris.',buttons:['Voir les départs']}:null,limit:{limit:2000,used:1,known:true,capacity:1799}}),
    get:()=>({campaign:message}),
    journey_template:()=>{message={...message,proposal:{...proposal,status:'PENDING',can_submit:false}};return {notice:'Modèle envoyé à Meta pour validation.',campaign:message};},
    save:fields=>{message={...message,template_id:fields.template_id,template:'x',variables:JSON.parse(fields.variables)};return {campaigns:[],campaign:message};},
    test:()=>{message={...message,tested:{at:'2026-12-24T10:01:00Z',to:'212600000099',sent:true,current:true}};return {sent:true,notice:'Test envoyé.',campaign:message};}});
  const ask=jest.fn().mockResolvedValue(false);
  view=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:ask});await view.ready;await wait(20);
  expect(text(q('.campaign-proposal'))).toContain('Notre idée pour vous : Imilchil.');
  expect(['select[name="audience"]','[data-campaign="launch"]','[data-campaign="delete"]','.campaign-total','.campaign-cost'].filter(selector=>q(selector))).toEqual([]);
  expect(q('.campaigns').textContent).not.toContain('promo_hiver');
  await click('[data-campaign="submit-template"]');
  expect(ask.mock.calls[0][0].details.map(item=>item.value)).toEqual([proposal.name,proposal.text,'Voir les départs']);
  expect(calls('journey_template')).toEqual([]);
  ask.mockResolvedValue(true);
  await click('[data-campaign="submit-template"]');await wait();
  expect(calls('journey_template')).toEqual([{id:'41'}]);
  expect(notice).toHaveBeenLastCalledWith('Modèle envoyé à Meta pour validation.');
  expect(q('[data-campaign="submit-template"]')).toBeNull();
  expect(text(q('.campaign-proposal'))).toContain('Meta relit ce texte.');
  view.destroy();

  message={...message,choices:{templates:[template],others:[{id:'9',name:'liste',language:'fr',reason:'Un carrousel ne convient pas à un parcours.'}]},proposal:{...proposal,status:'APPROVED',can_submit:false}};
  view=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:ask});await view.ready;await wait(20);
  expect(q('.campaign-proposal')).toBeNull();
  expect(text(q('.campaign-others'))).toContain('Un carrousel ne convient pas à un parcours.');
  const select=q('select[name="template"]');select.value='101';select.dispatchEvent(new Event('change',{bubbles:true}));
  expect([...host.querySelectorAll('[data-variable-source]')].map(node=>node.value)).toEqual(['first_name','destination']);
  expect([...host.querySelectorAll('[data-variable-value]')].map(node=>node.closest('.field').hidden)).toEqual([false,true]);
  q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(20);
  expect(JSON.parse(calls('save')[0].variables)).toEqual({'body:1':{source:'first_name',value:'voyageur'},'body:2':{source:'destination',value:''}});
  expect(calls('preview').at(-1)).toMatchObject({journey:'birthday',template_id:'101'});
  expect(text(q('.campaign-sample'))).toContain('Notre idée pour vous : Paris.');
  await click('[data-campaign="test"]');await wait();
  expect(calls('test')).toEqual([{id:'41',number:'+212600000099'}]);
  expect(text(q('[data-ready]'))).toContain('mettez le parcours en marche');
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
  view=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await view.ready;await wait(20);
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
  view.destroy();

  // The message's own address opens it again; one that no longer exists opens the list.
  history.replaceState(null,'','/CRM/campaigns?campaign=31');
  view=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await view.ready;
  expect(text(q('.campaign-journey h3'))).toBe('Anniversaire du voyage');
  view.destroy();
  history.replaceState(null,'','/CRM/campaigns?campaign=99');answers.get=()=>{throw Error('Campagne introuvable.');};
  view=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await view.ready;
  expect(q('input[name="name"]').value).toBe('Hiver');
});
