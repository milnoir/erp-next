const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next/'+name),'utf8');
const source=read('fill-departures.js'),campaignsSource=read('campaigns-page.js');
const steps=[{days:7,rate:40},{days:14,rate:20},{days:21,rate:10}];
const departure=(id,name,days,extra={})=>({id,name,date:'2027-01-09',days,occupied:3,objective:19,rate:15.8,step:steps[0],at_risk:true,url:'/CRM/editions?edition='+id,campaigns:[],...extra});
const draft={id:12,name:'Départ Merzouga, 9 janvier 2027',channel:'email',status:'draft',status_label:'Brouillon',seats:null};
const sent={id:9,name:'Relance Merzouga',channel:'whatsapp',status:'done',status_label:'Terminée',seats:2};
const listing=(extra={})=>({departures:[departure(41,'Merzouga',6,{campaigns:[sent]}),departure(43,'Chefchaouen',13,{step:steps[1]}),departure(44,'Paris',5,{at_risk:false,rate:52.6,occupied:10,campaigns:[{...sent,id:10,seats:1}]})],
  count:2,thresholds:{steps,destinations:[],choices:[{value:7,label:'Merzouga'},{value:10,label:'Paris'}],steps_max:3,days_max:120},can_prepare:true,can_manage:true,...extra});
const choices=(extra={})=>({name:'Départ Merzouga, 9 janvier 2027',near:[{value:8,label:'Chefchaouen'},{value:9,label:'Dakhla'}],channels:{email:'',whatsapp:''},template:'departs',promos:[{id:3,label:'HIVER20 · -20 %'}],
  reach:{contacts:120,email:28,whatsapp:1},...extra});
let host,request,notice,opened,prepared,counted,answers,view;

beforeEach(()=>{
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  opened=jest.fn();prepared=jest.fn();counted=jest.fn();notice=jest.fn();
  answers={fill:()=>listing(),fill_choices:()=>choices(),fill_reach:()=>({reach:{contacts:60,email:14,whatsapp:0}}),fill_prepare:()=>({campaign:draft}),fill_thresholds:()=>listing()};
  request=jest.fn(async(operation,signal,fields)=>answers[operation](fields));
  delete window.TriplanNextFillDepartures;window.eval(source);
});
afterEach(()=>view?.destroy());
const mount=async()=>{view=window.TriplanNextFillDepartures.mount(host,{request,notice,open:opened,prepared,counted});await view.ready;};
const wait=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
const q=selector=>host.querySelector(selector);
const text=node=>node.textContent.replace(/\s+/g,' ').trim();
const calls=operation=>request.mock.calls.filter(call=>call[0]===operation).map(call=>call[2]);
const click=async selector=>{q(selector).click();await wait();};
const change=(node,value)=>{if(value!==undefined)node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));};

test('each departure shows its days, its paid places against its threshold and what its campaigns filled (#988)',async()=>{
  await mount();
  expect(counted).toHaveBeenCalledWith(2);
  expect(text(q('.campaign-hint'))).toBe('Listés s’ils ont moins de 10 % à 21 jours, moins de 20 % à 14 jours, moins de 40 % à 7 jours avant le départ, en places payées.');
  const rows=[...host.querySelectorAll('.fill-item')];
  expect(rows.map(row=>text(row.querySelector('.fill-rate')))).toEqual(['15,8 % · 3 sur 19 places payéesSeuil : 40 %','15,8 % · 3 sur 19 places payéesSeuil : 20 %','52,6 % · 10 sur 19 places payées Au-dessus du seuil']);
  expect(rows.map(row=>row.hasAttribute('data-risk'))).toEqual([true,true,false]);
  expect(text(rows[0].querySelector('.fill-days .sr-only'))).toBe('Dans 6 jours');
  expect(rows[0].querySelector('.fill-name a').getAttribute('href')).toBe('/CRM/editions?edition=41');
  expect(rows.map(row=>text(row.querySelector('.fill-campaigns')))).toEqual(['WhatsAppTerminée · 2 places remplies','','WhatsAppTerminée · 1 place remplie']);
  await click('[data-fill-open="9"]');
  expect(opened).toHaveBeenCalledWith(9);
});

test('the form says who is reached, counts again without a nearby destination, then prepares the draft (#988)',async()=>{
  await mount();
  await click('[data-fill="prepare"][data-id="41"]');
  expect(calls('fill_choices')).toEqual([{id:'41'}]);
  expect(q('[data-fill="prepare"][data-id="41"]').getAttribute('aria-expanded')).toBe('true');
  expect(text(q('.fill-reach'))).toBe('28 personnes joignables par email sur 120 contacts');
  expect(document.activeElement).toBe(q('input[name="fill-channel"][value="email"]'));

  const near=q('[data-fill-near]');near.options[1].selected=false;change(near);
  expect(q('.fill-reach').classList.contains('is-stale')).toBe(true);
  await wait(350);
  expect(calls('fill_reach')).toEqual([{id:'41',near:'[8]'}]);
  expect(text(q('.fill-reach'))).toBe('14 personnes joignables par email sur 60 contacts');

  change(q('[data-fill-promo]'),'3');
  q('[data-fill-prepare]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  expect(q('[data-fill-prepare] [type="submit"]').getAttribute('aria-disabled')).toBe('true');
  await wait();
  expect(calls('fill_prepare')).toEqual([{id:'41',channel:'email',near:'[8]',promo:'3'}]);
  expect(prepared).toHaveBeenCalledWith({campaign:draft});
  expect(notice.mock.calls[0][0]).toBe('Brouillon prêt : relisez-le et testez-le avant de le lancer.');
});

test('a channel that cannot serve says why, an existing draft is offered, a refusal keeps the form (#988)',async()=>{
  answers.fill=()=>listing({departures:[departure(41,'Merzouga',6,{campaigns:[draft]})]});
  answers.fill_choices=()=>choices({channels:{email:'',whatsapp:'Aucun modèle carrousel approuvé.'},near:[],promos:[]});
  answers.fill_prepare=()=>{throw Error('Campagne impossible : ce départ est complet.');};
  await mount();
  await click('[data-fill="prepare"]');
  expect(q('input[value="whatsapp"]').disabled).toBe(true);
  expect(text(q('.fill-form'))).toContain('Aucun modèle carrousel approuvé.');
  expect(q('[data-fill-near]')).toBeNull();expect(q('[data-fill-promo]')).toBeNull();
  expect(text(q('.fill-form'))).toContain('Un brouillon existe déjà sur ce canal.');
  await click('.fill-form [data-fill-open]');
  expect(opened).toHaveBeenCalledWith(12);
  q('[data-fill-prepare]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait();
  expect(text(q('[data-fill-error]'))).toBe('Campagne impossible : ce départ est complet.');
  expect(prepared).not.toHaveBeenCalled();
  await click('[data-fill="cancel"]');
  expect(q('.fill-form')).toBeNull();
  expect(document.activeElement).toBe(q('[data-fill="prepare"]'));
});

test('the thresholds: three steps for all, one destination’s own, a refusal keeps what was typed (#988)',async()=>{
  await mount();
  await click('[data-fill="settings"]');
  const values=()=>[...host.querySelectorAll('[data-fill-step]')].map(input=>input.value);
  expect(values()).toEqual(['10','21','20','14','40','7']);
  await click('[data-fill="add"]');
  change(q('[data-fill-destination]'),'10');
  const type=(key,value)=>{const input=q('[data-fill-step="'+key+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
  type('0:0:rate','30');type('0:0:days','60');type('all:0:rate','15');
  answers.fill_thresholds=()=>{throw Error('Deux seuils ont le même nombre de jours.');};
  const submit=async()=>{q('[data-fill-thresholds]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait();};
  await submit();
  expect(text(q('[data-fill-thresholds] .campaign-error'))).toBe('Deux seuils ont le même nombre de jours.');
  expect(values()).toEqual(['15','21','20','14','40','7','30','60','','','','']);
  answers.fill_thresholds=()=>listing({count:1,thresholds:{...listing().thresholds,destinations:[{id:10,name:'Paris',steps:[{days:60,rate:30}]}]}});
  await submit();
  const last=calls('fill_thresholds').at(-1);
  expect(JSON.parse(last.steps)).toEqual([{days:'21',rate:'15'},{days:'14',rate:'20'},{days:'7',rate:'40'}]);
  expect(JSON.parse(last.destinations)).toEqual([{id:10,steps:[{days:'60',rate:'30'},{days:'',rate:''},{days:'',rate:''}]}]);
  expect(q('[data-fill-thresholds]')).toBeNull();
  expect(counted).toHaveBeenLastCalledWith(1);
  expect(text(q('.campaign-hint'))).toContain('Seuils particuliers : Paris.');
});

test('without the rights the page only reads; a failure can be asked again; nothing to fill says so (#988)',async()=>{
  answers.fill=()=>{throw Error('Service indisponible.');};
  await mount();
  expect(text(q('.campaign-error'))).toBe('Service indisponible.');
  answers.fill=()=>listing({can_prepare:false,can_manage:false,departures:[],count:0});
  await click('[data-fill="reload"]');
  expect(text(q('.campaign-empty'))).toBe('Aucun départ sous son seuil.');
  expect(q('[data-fill="settings"]')).toBeNull();
  answers.fill=()=>listing({can_prepare:false,can_manage:false});
  view.destroy();await mount();
  expect(q('[data-fill="prepare"]')).toBeNull();
  expect(q('[data-fill-open="9"]')).not.toBeNull();
});

test('« Campagnes » counts the departures to fill, shows them over its page and opens the draft prepared (#988)',async()=>{
  history.replaceState(null,'','/CRM/campaigns');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  delete window.TriplanNextCampaigns;window.eval(campaignsSource);
  const campaign={id:12,name:draft.name,channel:'email',status:'draft',status_label:'Brouillon',audience_id:3,audience:draft.name,topic:'group_trips',template:'',template_id:'',variables:{},media:'',version:'2026-12-23T10:00:00Z',edition_id:41,
    updated_at:'2026-12-23T10:00:00Z',counters:{},tests:[],email:{subject:'Merzouga',preheader:'',layout:'',first_name_default:'voyageur',destination_default:'',blocks:[]}};
  const old={...campaign,id:5,name:'Hiver'};
  answers.list=()=>({campaigns:[old],can_prepare:true,can_send:true});
  answers.options=()=>({audiences:[],topics:[{value:'group_trips',label:'Voyages en groupe'}],templates:[],others:[],sources:[],email:{layouts:[],promos:[]}});
  answers.preview=()=>{throw Error('Aperçu indisponible.');};
  answers.fill_prepare=()=>({campaigns:[campaign,old],campaign,can_prepare:true,can_send:true,audiences:[{id:3,name:draft.name,kind:'dynamic',count:28}]});
  const page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm:jest.fn()});await page.ready;await wait();
  expect(text(q('[data-campaign="fill"]'))).toBe('Départs à remplir2');
  await click('[data-campaign="fill"]');
  expect(new URL(location.href).searchParams.get('view')).toBe('fill');
  expect(document.activeElement).toBe(q('#fill-title'));
  await wait();
  await click('[data-fill="prepare"][data-id="41"]');
  q('[data-fill-prepare]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait();
  expect(q('.fill')).toBeNull();
  expect(new URL(location.href).searchParams.get('view')).toBeNull();
  expect(new URL(location.href).searchParams.get('campaign')).toBe('12');
  expect(q('input[name="name"]').value).toBe(draft.name);
  expect(q('select[name="audience"] option:checked,[data-campaign-audience] option:checked')?.value).toBe('3');
  page.destroy();
});
