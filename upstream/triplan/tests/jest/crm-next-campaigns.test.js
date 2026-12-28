const fs=require('fs');
const path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/campaigns-page.js'),'utf8');
const variable=(key,slot,name,label,sources,source,extra={})=>({key,slot,name,index:null,label,example:'',max:1024,sources,source,value:'',...extra});
const desert={id:'m1',name:'promo_desert',language:'fr',category:'MARKETING',quality:'GREEN',header:{format:'IMAGE',text:''},body:'Bonjour {{1}}, -20 % sur {{2}}.',footer:'Triplan',
  buttons:[{type:'URL',text:'Réserver'},{type:'OPT_OUT',text:'Arrêter les promotions'}],opt_out:true,
  variables:[variable('body:1','body','1','Variable {{1}} du message',['first_name','last_name','city','preferences_url','literal'],'literal',{example:'Salma'}),
    variable('body:2','body','2','Variable {{2}} du message',['first_name','last_name','city','preferences_url','literal'],'literal'),
    variable('button:0','url','1','Fin du lien du bouton « Réserver »',['preferences_key','literal'],'literal',{index:0,max:2000})]};
const plain={id:'m2',name:'promo_simple',language:'fr',category:'MARKETING',quality:'',header:{format:''},body:'Le désert vous attend.',footer:'',buttons:[{type:'OPT_OUT',text:'Arrêter les promotions'}],opt_out:true,variables:[]};
// A carousel (#967): the message, then two cards, each with its content from the catalogue, its image and its text's variable.
const cardSources=['item_name','item_date','item_price','item_places','first_name','last_name','city','literal'];
const carousel={id:'c1',name:'carrousel',language:'fr',category:'MARKETING',quality:'',header:{format:''},body:'Bonjour {{1}}, nos départs.',footer:'',buttons:[],opt_out:true,
  variables:[variable('body:1','body','1','Variable {{1}} du message',['first_name','last_name','city','preferences_url','literal'],'first_name',{card:null}),
    ...[0,1].flatMap(card=>[variable('card:'+card+':item','card_item','','Contenu de la carte '+(card+1),['catalogue'],'catalogue',{card,max:40}),
      variable('card:'+card+':media','card_media','','Image de la carte '+(card+1),['item_photo','literal'],'item_photo',{card,max:2000}),
      variable('card:'+card+':body:1','card_body','1','Variable {{1}} de la carte '+(card+1),cardSources,'literal',{card,max:160})])]};
const catalogue={groups:[{kind:'edition',label:'Prochains départs',items:[{value:'edition:41',label:'Départ · 9 janv. 2027 · Merzouga · Plus que 4 places'}]},
  {kind:'destination',label:'Destinations',items:[{value:'destination:7',label:'Destination · Merzouga'}]},{kind:'activity',label:'Activités',items:[]}]};
const options={audiences:[{id:4,name:'Voyageurs',kind:'dynamic',count:2},{id:6,name:'Surf',kind:'dynamic',count:null}],templates:[desert,plain,carousel],
  others:[{id:'u1',name:'suivi',language:'fr',category:'UTILITY',quality:'',reason:'Modèle utilitaire : une campagne envoie un modèle marketing.'}],
  sources:{first_name:'Prénom du contact',last_name:'Nom du contact',city:'Ville du contact',preferences_url:'Lien « Mes préférences »',preferences_key:'Fin du lien « Mes préférences »',literal:'Texte fixe',
    catalogue:'Contenu du catalogue',item_photo:'Photo du contenu',item_name:'Nom du contenu',item_date:'Date du départ',item_price:'Prix du contenu',item_places:'Places restantes',item_link:'Lien du contenu, avec suivi'},
  topics:{group_trips:'Voyages en groupe',activities:'Activités'}};
const saved={'body:1':{source:'first_name',value:'voyageur'},'body:2':{source:'literal',value:'Merzouga'},'button:0':{source:'literal',value:'desert-hiver'}};
const campaign=(id,name,extra={})=>({id,name,channel:'whatsapp',channel_label:'WhatsApp',status:'draft',status_label:'Brouillon',note:'',audience_id:4,audience:'Voyageurs',topic:'group_trips',
  template_id:'m1',template:'promo_desert · fr',variables:saved,media:'https://cdn.triplan.ma/desert.jpg',recipients_count:0,scheduled_at:'',launched_at:'',launched_by:'',started_at:'',finished_at:'',
  paused_at:'',paused_by:'',stopped_at:'',stopped_by:'',created_at:'2026-12-13T09:00:00Z',created_by:'Admin Triplan',updated_at:'2026-12-13T09:00:00Z',updated_by:'Admin Triplan',
  tested:{at:'',by:'',to:'',sent:false,result:'',current:false},approved:{at:'',by:'',count:0,current:false},...extra});
const preview=(extra={})=>({count:2,contacts:6,reasons:[{reason:'no_address',label:'Sans adresse',count:3},{reason:'no_consent',label:'Sans consentement',count:1}],excluded:{},live:2,simulated:0,
  sample:{text:'[Image]\n\nBonjour Nadia, -20 % sur Merzouga.\n\n_Triplan_',media:'https://cdn.triplan.ma/desert.jpg',media_kind:'image',buttons:['Réserver','Arrêter les promotions'],contact:'Nadia Alaoui'},
  problems:[],limit:{limit:250,known:false,used:3,reserve:25,capacity:222},cost:null,threshold:100,...extra});
const stats={pending:0,accepted:1,delivered:1,read:1,replied:0,failed:0,skipped:1,simulated:0,uncertain:0,cancelled:0,skipped_reasons:[{label:'Désinscription',count:1}],failed_reasons:[],
  limit:{limit:250,known:false,used:4,reserve:25,capacity:221},cost:null};
let host,request,notice,confirm,list,rows;

beforeEach(()=>{
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  history.replaceState(null,'','/CRM/campaigns');
  window.TriplanNextConfig={baseUrl:'/CRM/'};
  rows=[campaign(3,'Désert hiver'),campaign(2,'Surf été',{status:'done',status_label:'Terminée',recipients_count:2,launched_at:'2026-12-10T08:00:00Z',launched_by:'Admin Triplan',counts:{sent:1,skipped:1}})];
  list={campaigns:rows,can_prepare:true,can_approve:true,can_send:true,sending:{enabled:true,paused:false},threshold:100,simulated:false,test_numbers:['212699000001'],statuses:{}};
  notice=jest.fn();confirm=jest.fn().mockResolvedValue(true);
  request=jest.fn(async(operation,signal,fields)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='catalogue')return catalogue;
    if(operation==='preview')return preview();
    if(operation==='save')return {...list,campaign:campaign(Number(fields.id)||9,fields.name,{template_id:fields.template_id,variables:JSON.parse(fields.variables),media:fields.media,updated_at:'2026-12-14T09:00:00Z'})};
    if(operation==='test')return {sent:true,notice:'Test envoyé au +212699000001.',text:'…',campaign:campaign(3,'Désert hiver',{tested:{at:'2026-12-14T09:05:00Z',by:'Admin Triplan',to:'212699000001',sent:true,result:'',current:true}})};
    if(operation==='launch')return {...list,notice:'Envoi lancé.',campaign:campaign(3,'Désert hiver',{status:'sending',status_label:'En cours',recipients_count:2,launched_at:'2026-12-14T09:06:00Z',launched_by:'Admin Triplan',counts:{queued:2}})};
    if(operation==='get')return {campaign:{...rows.find(row=>row.id===Number(fields.id)),stats}};
    if(operation==='pause')return {...list,notice:'Campagne en pause.',campaign:campaign(3,'Désert hiver',{status:'paused',status_label:'En pause',recipients_count:2,paused_at:'2026-12-14T09:07:00Z',paused_by:'Admin Triplan'})};
    throw Error('unexpected '+operation);
  });
  delete window.TriplanNextCampaigns;window.eval(source);
});
afterEach(()=>{jest.useRealTimers();});
const mount=async()=>{const page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm});await page.ready;await wait();return page;};
const wait=(ms=520)=>new Promise(resolve=>setTimeout(resolve,ms));
const q=selector=>host.querySelector(selector);
const text=node=>node.textContent.replace(/\s/g,' ').trim();
const texts=selector=>[...host.querySelectorAll(selector)].map(text);
const calls=operation=>request.mock.calls.filter(call=>call[0]===operation);
const change=(node,value)=>{node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));};

test('the first campaign opens as a draft with its message, recipients and send steps (#968)',async()=>{
  await mount();
  expect(texts('.campaign-item-name')).toEqual(['Désert hiver','Surf été']);
  expect(q('[data-campaign-open="3"]').getAttribute('aria-current')).toBe('true');
  expect(new URL(location.href).searchParams.get('campaign')).toBe('3');
  expect([q('input[name="name"]').value,q('select[name="audience"]').value,q('select[name="topic"]').value,q('select[name="template"]').value]).toEqual(['Désert hiver','4','group_trips','m1']);
  expect([...host.querySelectorAll('[data-variable-source]')].map(select=>select.value)).toEqual(['first_name','literal','literal']);
  expect(q('[data-variable="body:1"] [data-variable-value]').value).toBe('voyageur');
  expect(q('input[name="media"]').value).toBe('https://cdn.triplan.ma/desert.jpg');
  expect(text(q('.campaign-others summary'))).toBe('1 modèle approuvé non utilisable');
  // Preview of what is saved; the send panel shows who and what.
  expect(calls('preview')[0][2]).toEqual(expect.objectContaining({audience_id:'4',topic:'group_trips',template_id:'m1',media:'https://cdn.triplan.ma/desert.jpg'}));
  expect(JSON.parse(calls('preview')[0][2].variables)).toEqual(saved);
  expect(text(q('.campaign-total'))).toBe('2destinataires sur WhatsApp');
  expect(texts('.campaign-list-reasons li')).toEqual(['Sans adresse3','Sans consentement1']);
  expect(text(q('.campaign-cost'))).toBe('Coût estimé : indisponible');
  expect(text(q('.campaign-sample h4'))).toBe('Message de Nadia Alaoui');
  expect(q('.campaign-bubble p').innerHTML).toBe('Bonjour Nadia, -20 % sur Merzouga.<br><br><em>Triplan</em>');
  expect(texts('.campaign-bubble-buttons span')).toEqual(['Réserver','Arrêter les promotions']);
  expect(q('[data-test-number]').value).toBe('+212699000001');
  // Not tested yet: no launch; nothing changed: nothing to save.
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
  expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  expect(text(q('[data-panel-status]'))).toBe('2 destinataires sur WhatsApp.');
});

test('another template brings its own variables; saving sends them with the version read (#968)',async()=>{
  await mount();
  change(q('select[name="template"]'),'m2');
  expect(host.querySelectorAll('[data-variable]').length).toBe(0);
  expect(q('input[name="media"]')).toBeNull();
  expect(q('button[type="submit"]').hasAttribute('aria-disabled')).toBe(false);
  // Changed and not saved: no test.
  expect(q('[data-campaign="test"]').getAttribute('aria-disabled')).toBe('true');
  await wait();
  expect(calls('preview').at(-1)[2].template_id).toBe('m2');
  change(q('select[name="template"]'),'m1');
  change(q('[data-variable="body:1"] [data-variable-source]'),'preferences_url');
  expect(q('[data-variable="body:1"] [data-variable-value]').closest('.field').hidden).toBe(true);
  q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(0);
  const sent=calls('save')[0][2];
  expect(sent).toEqual(expect.objectContaining({id:'3',name:'Désert hiver',audience_id:'4',template_id:'m1',media:'',version:'2026-12-13T09:00:00Z'}));
  expect(JSON.parse(sent.variables)).toEqual({'body:1':{source:'preferences_url',value:''},'body:2':{source:'literal',value:''},'button:0':{source:'literal',value:''}});
  expect(notice).toHaveBeenCalledWith('Campagne enregistrée.');
  expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
});

test('a carousel shows one block per card: its content from the catalogue, its image and variables, saved and previewed with its link (#967)',async()=>{
  await mount();
  change(q('select[name="template"]'),'c1');
  await wait(0);
  expect(texts('.campaign-card legend')).toEqual(['Carte 1','Carte 2']);
  expect(calls('catalogue')).toHaveLength(1);
  // The content comes first in each card, grouped as the catalogue gives it; an empty group is left out.
  const item=q('[data-variable="card:0:item"] select[data-variable-value]');
  expect([text(item.closest('label')).startsWith('Contenu'),[...item.querySelectorAll('optgroup')].map(group=>group.label),[...item.options].map(option=>option.value)])
    .toEqual([true,['Prochains départs','Destinations'],['','edition:41','destination:7']]);
  // The image takes the content's photo; a typed link shows only once chosen.
  const media=q('[data-variable="card:1:media"]');
  expect([media.querySelector('[data-variable-source]').value,media.querySelector('[data-variable-value]').closest('.field').hidden]).toEqual(['item_photo',true]);
  change(media.querySelector('[data-variable-source]'),'literal');
  const link=media.querySelector('[data-variable-value]');
  expect([link.closest('.field').hidden,link.type,link.placeholder]).toEqual([false,'url','https://…']);
  link.value='https://cdn.triplan.ma/chefchaouen.jpg';link.dispatchEvent(new Event('input',{bubbles:true}));
  expect(text(q('[data-variable="card:0:body:1"] .campaign-variable-label'))).toBe('Variable {{1}}');
  change(item,'edition:41');
  change(q('[data-variable="card:0:body:1"] [data-variable-source]'),'item_name');
  expect(q('[data-variable="card:0:body:1"] [data-variable-value]').closest('.field').hidden).toBe(true);
  q('input[name="name"]').value='Départs d’hiver';q('input[name="name"]').dispatchEvent(new Event('input',{bubbles:true}));
  q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait(0);
  expect(JSON.parse(calls('save')[0][2].variables)).toEqual({'body:1':{source:'first_name',value:''},'card:0:item':{source:'catalogue',value:'edition:41'},
    'card:0:media':{source:'item_photo',value:''},'card:0:body:1':{source:'item_name',value:''},'card:1:item':{source:'catalogue',value:''},
    'card:1:media':{source:'literal',value:'https://cdn.triplan.ma/chefchaouen.jpg'},'card:1:body:1':{source:'literal',value:''}});

  // The preview gets the campaign's name for the links, and shows each card's photo and tracked link.
  const tracked='https://staging.triplan.ma/destination/merzouga/?edition_id=41&utm_source=msg_wa&utm_medium=social-media&utm_campaign=departs-dhiver&utm_content=carte-1';
  request.mockImplementation(async(operation)=>operation==='preview'?preview({sample:{text:'Bonjour Nadia, nos départs.',media:'',media_kind:'',buttons:[],contact:'',
    cards:[{media_kind:'image',media:'https://staging.triplan.ma/wp-content/uploads/merzouga.jpg',text:'Cap sur Merzouga',buttons:['Réserver','Arrêter les promotions'],links:[tracked,'']},
      {media_kind:'image',media:'',text:'',buttons:['Réserver'],links:['']}]}}):list);
  q('select[name="audience"]').dispatchEvent(new Event('change',{bubbles:true}));
  await wait();
  expect(calls('preview').at(-1)[2].name).toBe('Départs d’hiver');
  expect([...host.querySelectorAll('.campaign-sample-cards .campaign-card-photo')].map(img=>[img.getAttribute('src'),img.getAttribute('alt')]))
    .toEqual([['https://staging.triplan.ma/wp-content/uploads/merzouga.jpg','']]);
  expect(texts('.campaign-sample-cards .campaign-bubble-media span')).toEqual(['Carte 2 : image à choisir']);
  expect([texts('.campaign-sample-cards .campaign-card-link span'),q('.campaign-sample-cards .campaign-bubble-buttons span').title]).toEqual([[tracked],tracked]);
});

test('a card keeps a saved content the catalogue no longer offers, so the problem stays visible (#967)',async()=>{
  rows[0]=campaign(3,'Départs',{template_id:'c1',template:'carrousel · fr',variables:{'card:0:item':{source:'catalogue',value:'edition:99'}}});
  await mount();
  await wait(0);
  const item=q('[data-variable="card:0:item"] select[data-variable-value]');
  expect([item.value,item.selectedOptions[0].textContent]).toEqual(['edition:99','Plus proposé : edition:99']);
});

test('a template without the opt-out button says nothing about it, and what is missing locks the test and the launch',async()=>{
  const {opt_out,...bare}=desert;
  request.mockImplementation(async(operation)=>{
    if(operation==='list')return list;
    if(operation==='options')return {...options,templates:[bare]};
    if(operation==='preview')return preview({problems:['Remplissez variable {{2}} du message.']});
    throw Error('unexpected '+operation);
  });
  await mount();
  expect(text(host)).not.toContain('Arrêter les promotions »');
  expect(q('[data-campaign="test"]').getAttribute('aria-disabled')).toBe('true');
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
});

test('a test then a confirmed launch with the count read opens the follow-up (#968)',async()=>{
  await mount();
  q('[data-campaign="test"]').click();
  await wait(0);
  expect(calls('test')[0][2]).toEqual({id:'3',number:'+212699000001'});
  expect(notice).toHaveBeenCalledWith('Test envoyé au +212699000001.');
  expect(q('[data-campaign="launch"]').hasAttribute('aria-disabled')).toBe(false);
  q('[data-campaign="launch"]').click();
  await wait(0);
  expect(confirm.mock.calls[0][0]).toEqual(expect.objectContaining({title:'Lancer la campagne « Désert hiver » ?',confirmLabel:'Lancer'}));
  expect(confirm.mock.calls[0][0].details).toEqual([{label:'Destinataires',value:'2'},{label:'Audience',value:'Voyageurs'},{label:'Modèle',value:'promo_desert · fr'},{label:'Envoi',value:'Maintenant'}]);
  expect(calls('launch')[0][2]).toEqual({id:'3',when:'',expected:'2'});
  await wait(0);
  expect(notice).toHaveBeenCalledWith('Envoi lancé.');
  expect(text(q('.campaign-follow-head h3'))).toBe('Désert hiver');
  expect(text(q('.campaign-follow-head .campaign-status'))).toBe('En cours');
  expect(q('[data-campaign-form]')).toBeNull();
  expect(texts('.campaign-tile span')).toEqual(['Acceptés par Meta','Remis','Lus','Réponses','Désinscriptions','Échecs','Ignorés','En attente']);
  expect(texts('.campaign-reasons li')).toEqual(['Désinscription1']);
  expect(q('#campaign-panel-title').textContent).toBe('Suivi');

  q('[data-campaign="pause"]').click();
  await wait(0);
  expect(calls('pause')[0][2]).toEqual({id:'3'});
  expect(notice).toHaveBeenCalledWith('Campagne en pause.');
  expect(q('[data-campaign="resume"]')).not.toBeNull();
});

test('a failed test shows its reason in the panel; scheduling needs a date (#968)',async()=>{
  request.mockImplementation(async(operation)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return preview();
    if(operation==='test')return {sent:false,notice:'Numéro WhatsApp invalide.',text:'',campaign:campaign(3,'Désert hiver')};
    throw Error('unexpected '+operation);
  });
  await mount();
  q('[data-test-number]').value='';
  q('[data-campaign="test"]').click();
  await wait(0);
  expect(text(q('.campaign-panel .campaign-error'))).toBe('Saisissez le numéro qui reçoit le test.');
  q('[data-test-number]').value='+212600000000';
  q('[data-campaign="test"]').click();
  await wait(0);
  expect(text(q('.campaign-panel .campaign-error'))).toBe('Numéro WhatsApp invalide.');
  const later=q('input[name="when"][value="later"]');later.checked=true;later.dispatchEvent(new Event('change',{bubbles:true}));
  expect(q('[data-launch-at]').closest('.field').hidden).toBe(false);
  expect(text(q('[data-campaign="launch"]'))).toBe('Programmer');
});

test('above the threshold the approval step appears; without rights the page reads only (#968)',async()=>{
  request.mockImplementation(async(operation)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return preview({count:140});
    throw Error('unexpected '+operation);
  });
  await mount();
  const approval=[...host.querySelectorAll('.campaign-step')].find(step=>step.querySelector('h4').textContent.includes('Validation'));
  expect(text(approval.querySelector('.campaign-meta'))).toBe('Au-delà de 100 destinataires, une personne qui peut valider les campagnes valide celle-ci.');
  expect(q('[data-campaign="approve"]')).not.toBeNull();

  list={...list,can_prepare:false,can_approve:false,can_send:false};
  document.body.innerHTML='<div id="page"></div>';host=document.querySelector('#page');
  await mount();
  expect(q('input[name="name"]').disabled).toBe(true);
  expect(text(q('.campaign-note'))).toContain('Lecture seule');
  expect(q('[data-campaign="new"]')).toBeNull();
  expect(q('[data-campaign="approve"]')).toBeNull();
  expect(q('[data-campaign="test"]')).toBeNull();
  expect(text(q('.campaign-panel'))).toContain('Lancer demande le droit « Envoyer une campagne ».');
});

test('a finished campaign opens on its follow-up with its figures (#968)',async()=>{
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  await mount();
  expect(q('[data-campaign-open="2"]').getAttribute('aria-current')).toBe('true');
  expect(calls('get')[0][2]).toEqual({id:'2'});
  expect(texts('.campaign-progress-label span')).toEqual(['2 sur 2 destinataires traités','100 %']);
  expect(q('.campaign-bar').getAttribute('aria-valuenow')).toBe('100');
  expect(q('[data-campaign="stop"]')).toBeNull();
  expect(text(q('.campaign-panel .campaign-cost'))).toBe('Coût réel : indisponible');
});

// Email campaigns (#975, part 1): a new campaign's channel, the blocks of its message, its preview, test, launch and results.
const layouts=[{key:'global_default',name:'Layout global',default:true},{key:'promo',name:'Promotions',default:false}];
const blocks={title:'Titre',text:'Texte',image:'Image',button:'Bouton'};
const message={subject:'{{prenom}}, l’hiver au désert',preheader:'Départs de janvier',layout:'promo',first_name_default:'voyageur',
  blocks:[{type:'title',text:'Bonjour {{prenom}}'},{type:'button',label:'Réserver',url:'https://triplan.ma/destination/merzouga/'}]};
const emailPreview={count:2,contacts:3,reasons:[{reason:'no_consent',label:'Sans consentement',count:1}],excluded:{},live:1,simulated:1,problems:[],test_problems:[],threshold:100,
  sample:{subject:'Nadia, l’hiver au désert',preheader:'Départs de janvier',html:'<!DOCTYPE html><html lang="fr"><head><title>x</title></head><body><h2>Bonjour Nadia</h2></body></html>',contact:'Nadia Alaoui'}};
const emailCampaign=(id,extra={})=>campaign(id,'Newsletter janvier',{channel:'email',channel_label:'Email',template_id:'',template:'',variables:{},media:'',email:message,...extra});
const withEmail=()=>{
  Object.assign(options,{layouts,default_layout:'global_default',blocks});
  list={...list,simulated:true,test_email:'admin@triplan.ma'};
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='preview'&&fields.channel==='email')return emailPreview;
    if(operation==='save'&&fields.channel==='email')return {...list,campaign:emailCampaign(Number(fields.id)||11,{name:fields.name,email:JSON.parse(fields.email)})};
    if(operation==='test'&&fields.number.includes('@'))return {sent:true,notice:'Test envoyé à admin@triplan.ma.',text:'…',
      campaign:emailCampaign(5,{tested:{at:'2026-12-21T09:05:00Z',by:'Admin Triplan',to:'admin@triplan.ma',sent:true,result:'',current:true}})};
    return base(operation,signal,fields);
  });
};
const type=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};

test('a new email campaign: its channel, blocks added, moved and removed, text tools, then saved with its email (#975)',async()=>{
  withEmail();
  await mount();
  q('[data-campaign="new"]').click();
  await wait(0);
  expect([...host.querySelectorAll('input[name="channel"]')].map(radio=>[radio.value,radio.checked])).toEqual([['whatsapp',true],['email',false]]);
  const email=q('input[name="channel"][value="email"]');email.checked=true;email.dispatchEvent(new Event('change',{bubbles:true}));
  expect(q('[data-campaign-form]').dataset.channel).toBe('email');
  expect(q('select[name="template"]')).toBeNull();
  expect(q('select[name="layout"]').value).toBe('global_default');
  expect(texts('.email-block-title')).toEqual(['Bloc 1 · Texte']);
  expect(texts('[data-block-add]')).toEqual(['Titre','Texte','Image','Bouton']);
  type(q('input[name="name"]'),'Newsletter janvier');
  type(q('input[name="subject"]'),'{{prenom}}, l’hiver au désert');
  // Text tools: bold around the selection, the first name at the caret.
  const area=q('[data-block="0"] textarea');type(area,'Nos départs');area.setSelectionRange(4,11);
  q('[data-block="0"] [data-text-tool="bold"]').click();
  expect(area.value).toBe('Nos **départs**');
  area.setSelectionRange(0,0);q('[data-block="0"] [data-text-tool="name"]').click();
  expect(q('[data-block="0"] textarea').value).toBe('{{prenom}}Nos **départs**');
  q('[data-block-add="button"]').click();
  expect(document.activeElement).toBe(q('[data-block="1"] [data-block-field="label"]'));
  type(q('[data-block="1"] [data-block-field="label"]'),'Réserver');
  type(q('[data-block="1"] [data-block-field="url"]'),'https://triplan.ma/destination/merzouga/');
  q('[data-block="1"] [data-block-move="up"]').click();
  expect(texts('.email-block-title')).toEqual(['Bloc 1 · Bouton','Bloc 2 · Texte']);
  expect(q('[data-block="0"] [data-block-move="up"]').getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(q('[data-block="0"] [data-block-move="down"]'));
  q('[data-block-add="image"]').click();
  q('[data-block="2"] [data-block-remove]').click();
  await wait(0);
  expect(confirm).not.toHaveBeenCalled();
  expect(host.querySelectorAll('[data-block]').length).toBe(2);
  q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  await wait();
  const sent=calls('save')[0][2];
  expect(sent).toEqual(expect.objectContaining({id:'',name:'Newsletter janvier',channel:'email'}));
  expect(JSON.parse(sent.email)).toEqual({subject:'{{prenom}}, l’hiver au désert',preheader:'',layout:'global_default',first_name_default:'',
    blocks:[{type:'button',label:'Réserver',url:'https://triplan.ma/destination/merzouga/'},{type:'text',text:'{{prenom}}Nos **départs**'}]});
  expect(calls('preview').at(-1)[2]).toEqual(expect.objectContaining({channel:'email',name:'Newsletter janvier'}));
  expect(text(q('.campaign-item-meta'))).toContain('Email');
  expect(q('[data-channel-choice]')).toBeNull();
});

test('an email draft shows its first email in a sandboxed frame and is tested on one address before its launch (#975)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(5,{approved:{at:'',by:'',count:0,current:false}}));
  await mount();
  expect(q('input[name="channel"]')).toBeNull();
  expect([q('input[name="subject"]').value,q('select[name="layout"]').value,q('input[name="first_name_default"]').value]).toEqual(['{{prenom}}, l’hiver au désert','promo','voyageur']);
  expect(texts('.email-block-title')).toEqual(['Bloc 1 · Titre','Bloc 2 · Bouton']);
  expect(text(q('.campaign-total'))).toBe('2destinataires par email');
  expect(text(q('.campaign-note'))).toBe('Hors production : 1 adresse @triplan.ma recevrait l’email ; 1 envoi simulé.');
  expect(text(q('.campaign-email-subject'))).toBe('Objet Nadia, l’hiver au désert');
  const frame=q('.campaign-email-frame iframe');
  expect(frame.getAttribute('sandbox')).toBe('allow-popups allow-popups-to-escape-sandbox');
  expect(frame.getAttribute('srcdoc')).toContain('<head><base target="_blank"><title>x</title>');
  expect(frame.getAttribute('srcdoc')).toContain('<h2>Bonjour Nadia</h2>');
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
  expect(q('[data-test-email]').value).toBe('admin@triplan.ma');
  q('[data-campaign="test"]').click();
  await wait(0);
  expect(calls('test')[0][2]).toEqual({id:'5',number:'admin@triplan.ma'});
  expect(notice).toHaveBeenCalledWith('Test envoyé à admin@triplan.ma.');
  expect(text(q('.campaign-step .campaign-meta'))).toContain('Testé : le');
  expect(q('[data-campaign="launch"]').hasAttribute('aria-disabled')).toBe(false);
  // The larger preview: as wide as a computer, then a phone; it closes back on its button.
  const expand=q('[data-email-expand]');expand.focus();expand.click();
  const dialog=q('.campaign-email-dialog');
  expect(dialog.hasAttribute('open')).toBe(true);
  expect(dialog.querySelector('[data-frame-width="desktop"]').getAttribute('aria-pressed')).toBe('true');
  dialog.querySelector('[data-frame-width="mobile"]').click();
  expect(dialog.querySelector('.campaign-email-stage').dataset.width).toBe('mobile');
  expect(dialog.querySelector('[data-frame-width="desktop"]').getAttribute('aria-pressed')).toBe('false');
  dialog.querySelector('[data-dialog-close]').click();
  expect(q('.campaign-email-dialog')).toBeNull();
  expect(document.activeElement).toBe(expand);
});

const tested={at:'2026-12-21T09:05:00Z',by:'Admin Triplan',to:'admin@triplan.ma',sent:true,result:'',current:true};

test('a test email the mailbox refuses seconds later says so by itself and locks the launch again (#975)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(5));
  const base=request.getMockImplementation();
  let answer=tested,failing=false;
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='test')return {sent:true,notice:'Test envoyé à admin@triplan.ma.',text:'…',campaign:emailCampaign(5,{tested})};
    if(operation==='get'){ if(failing)throw Error('réseau'); return {campaign:emailCampaign(5,{tested:answer})}; }
    return base(operation,signal,fields);
  });
  const page=await mount();
  jest.useFakeTimers();
  const pass=ms=>jest.advanceTimersByTimeAsync(ms);
  const send=async()=>{q('[data-campaign="test"]').click();await pass(0);};
  await send();
  expect(q('[data-campaign="launch"]').hasAttribute('aria-disabled')).toBe(false);
  await pass(4900);expect(calls('get')).toHaveLength(0);
  // Nothing yet at the first look; a look that fails does not stop the next one.
  failing=true;await pass(200);
  expect(calls('get')).toHaveLength(1);
  expect(text(q('.campaign-step .campaign-meta'))).toContain('Testé : le');
  failing=false;answer={...tested,sent:false,result:'refusé par la messagerie du destinataire.',current:false};
  q('[data-test-email]').value='autre@triplan.ma';
  q('input[name="name"]').value='Nom en cours';
  q('[data-campaign="test"]').focus();
  await pass(10000);
  expect(calls('get')).toHaveLength(2);
  expect(text(q('.campaign-step .campaign-meta'))).toMatch(/^Test échoué : le .+ vers admin@triplan\.ma · refusé par la messagerie du destinataire\.$/);
  expect(text(q('.campaign-panel .campaign-error'))).toBe('Le test n’est pas arrivé : refusé par la messagerie du destinataire.');
  expect(q('.campaign-panel .campaign-error').getAttribute('role')).toBe('alert');
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
  // What was being typed stays, and so does the focus.
  expect([q('[data-test-email]').value,q('input[name="name"]').value]).toEqual(['autre@triplan.ma','Nom en cours']);
  expect(document.activeElement).toBe(q('[data-campaign="test"]'));
  await pass(60000);
  expect(calls('get')).toHaveLength(2);
  // A test that arrives is looked at three times, no more; leaving the page stops it.
  answer=tested;await send();await pass(150000);
  expect(calls('get')).toHaveLength(5);
  expect(q('.campaign-panel .campaign-error')).toBeNull();
  await send();page.destroy();await pass(60000);
  expect(calls('get')).toHaveLength(5);
});

test('a preview still on its way is dropped when another message or channel is opened (#990)',async()=>{
  const base=request.getMockImplementation(),waiting=[];
  request.mockImplementation((operation,signal,fields)=>operation==='preview'?new Promise(resolve=>waiting.push(resolve)):base(operation,signal,fields));
  rows.unshift(emailCampaign(5));rows.push(campaign(4,'Randonnée'));
  jest.useFakeTimers();
  const page=window.TriplanNextCampaigns.mount(host,{request,notice,confirm});await page.ready;
  const pass=()=>jest.advanceTimersByTimeAsync(0);
  const panel=()=>text(q('[data-panel-body]'));
  // The answer comes back after the click, before the next message's own preview is asked for.
  const late=async(selector,answer)=>{await pass();const send=waiting.at(-1);q(selector).click();for(let turn=0;turn<9;turn++)await Promise.resolve();send(answer);for(let turn=0;turn<9;turn++)await Promise.resolve();};
  await late('[data-campaign-open="3"]',emailPreview);
  expect([q('[data-campaign-open="3"]').getAttribute('aria-current'),panel()]).toEqual(['true','']);
  await late('[data-campaign-open="4"]',preview());
  expect([q('[data-campaign-open="4"]').getAttribute('aria-current'),panel()]).toEqual(['true','']);
  await pass();waiting.at(-1)(preview({sample:{text:'Bonjour Nadia, on marche ?',contact:'Nadia Alaoui'}}));await pass();
  expect(panel()).toContain('on marche ?');
  // A new campaign: WhatsApp first, then email.
  q('[data-campaign="new"]').click();
  await late('input[name="channel"][value="email"]',preview());
  expect([q('input[name="channel"]:checked').value,panel()]).toEqual(['email','']);
  await pass();waiting.at(-1)(emailPreview);await pass();
  expect(q('.campaign-email-sample')).not.toBeNull();
  page.destroy();
});

test('a WhatsApp test Meta refuses seconds later says so by itself (#990)',async()=>{
  const whatsapp={...tested,to:'212600000099'};
  const draft=changes=>campaign(3,'Désert hiver',{tested:whatsapp,...changes});
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='test')return {sent:true,notice:'Test envoyé au +212600000099.',text:'…',campaign:draft()};
    if(operation==='get')return {campaign:draft({tested:{...whatsapp,sent:false,result:'WhatsApp limite les messages marketing.',current:false}})};
    return base(operation,signal,fields);
  });
  await mount();
  jest.useFakeTimers();
  q('[data-campaign="test"]').click();await jest.advanceTimersByTimeAsync(0);
  expect(text(q('.campaign-step .campaign-meta'))).toContain('Testé : le');
  q('[data-test-number]').value='+212611111111';
  await jest.advanceTimersByTimeAsync(5000);
  expect(text(q('.campaign-step .campaign-meta'))).toMatch(/^Test échoué : le .+ vers \+212600000099 · WhatsApp limite/);
  expect(text(q('.campaign-panel .campaign-error'))).toBe('Le test n’est pas arrivé : WhatsApp limite les messages marketing.');
  expect(q('[data-test-number]').value).toBe('+212611111111');
  jest.useRealTimers();
});

const sesPreview=ready=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='preview')return {...emailPreview,ses_ready:ready};
    if(operation==='launch')return {...list,notice:'Envoi lancé.',campaign:emailCampaign(5,{status:'sending',status_label:'En cours',recipients_count:2,launched_at:'2026-12-21T09:06:00Z',launched_by:'Admin Triplan',counts:{queued:2}})};
    return base(operation,signal,fields);
  });
};

test('without Amazon SES carrying the site\'s email, a tested email campaign cannot launch (#975)',async()=>{
  withEmail();sesPreview(false);
  rows.unshift(emailCampaign(5,{tested}));
  await mount();
  expect(text(q('.campaign-step:last-child .campaign-note'))).toBe('Amazon SES ne porte pas encore les emails du site (« Réglages marketing › Service d’envoi des emails ») : la campagne ne peut pas partir.');
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
});

test('a tested email campaign launches after a confirmation that names its subject (#975)',async()=>{
  withEmail();sesPreview(true);
  rows.unshift(emailCampaign(5,{tested}));
  await mount();
  q('[data-campaign="launch"]').click();
  await wait(0);
  expect(confirm.mock.calls[0][0].details).toEqual([{label:'Destinataires',value:'2'},{label:'Audience',value:'Voyageurs'},{label:'Objet',value:'{{prenom}}, l’hiver au désert'},{label:'Envoi',value:'Maintenant'}]);
  expect(confirm.mock.calls[0][0].message).toContain('Hors production : seules les adresses @triplan.ma reçoivent l’email');
  expect(calls('launch')[0][2]).toEqual({id:'5',when:'',expected:'2'});
  await wait(0);
  expect(notice).toHaveBeenCalledWith('Envoi lancé.');
});

// The marketing emails' daily cap (#975 part 4).
test('the panel, the confirmation and the follow-up say what the daily cap changes (#975)',async()=>{
  withEmail();sesPreview(true);
  const base=request.getMockImplementation();let cap={cap:50,used:12,capacity:38,days:5};
  const note='Plafond quotidien atteint (50 emails marketing par 24 h) : reprise automatique.';
  const sending=emailCampaign(6,{status:'sending',status_label:'En cours',note,recipients_count:230,counts:{sent:50,queued:180},stats:{pending:180,accepted:50,cap:{cap:50,used:50,capacity:0,days:5}}});
  request.mockImplementation(async(operation,signal,fields)=>operation==='preview'?{...emailPreview,ses_ready:true,cap}:operation==='get'?{campaign:sending}:base(operation,signal,fields));
  rows.unshift(emailCampaign(5,{tested}),sending);
  history.replaceState(null,'','/CRM/campaigns?campaign=5');
  await mount();
  const panel=()=>text(q('.campaign-panel'));
  expect(panel()).toContain('Plafond quotidien : 12 / 50 emails sur 24 h, toutes campagnes confondues · envoi sur environ 5 jours. Au-delà, l’envoi reprend seul.');
  confirm.mockResolvedValueOnce(false);
  q('[data-campaign="launch"]').click();await wait(0);
  expect(confirm.mock.calls.at(-1)[0].details.at(-1)).toEqual({label:'Durée',value:'Environ 5 jours (plafond quotidien)'});
  q('[data-campaign-open="6"]').click();await wait(0);
  expect(text(q('.campaign-follow .campaign-note'))).toBe(note);
  expect(panel()).toContain('Plafond quotidien : 50 / 50 emails sur 24 h');

  // Enough room today: no number of days; without a cap, nothing.
  cap={cap:50,used:0,capacity:50,days:1};
  q('[data-campaign-open="5"]').click();await wait(0);await wait(0);
  expect(panel()).toContain('Plafond quotidien : 0 / 50 emails sur 24 h, toutes campagnes confondues. Au-delà');
  q('[data-campaign-open="6"]').click();await wait(0);
  cap={cap:0,used:0,capacity:0,days:0};
  q('[data-campaign-open="5"]').click();await wait(0);await wait(0);
  expect(panel()).not.toContain('Plafond');
});

test('resuming a campaign paused for its bounces asks first, any other pause does not (#975)',async()=>{
  withEmail();
  const paused=(id,extra)=>emailCampaign(id,{status:'paused',status_label:'En pause',recipients_count:20,counts:{queued:20},stats:{pending:20},...extra});
  rows.unshift(paused(6,{note:'Réputation d’envoi : 3 % de rebonds définitifs.',reputation_hold:true}),paused(7,{note:'',reputation_hold:false}));
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>['get','resume'].includes(operation)?{campaign:rows.find(row=>row.id===Number(fields.id))}:base(operation,signal,fields));
  history.replaceState(null,'','/CRM/campaigns?campaign=6');
  await mount();
  confirm.mockResolvedValueOnce(false);
  q('[data-campaign="resume"]').click();await wait(0);
  expect(confirm.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({title:'Reprendre malgré ces chiffres ?',confirmLabel:'Reprendre'}));
  expect(confirm.mock.calls.at(-1)[0].message).toMatch(/^Réputation d’envoi : 3 % .*pour toutes les campagnes email : la prochaine pause automatique attend 100 nouveaux emails\.$/);
  expect(calls('resume')).toHaveLength(0);
  q('[data-campaign="resume"]').click();await wait(0);
  expect(calls('resume')).toHaveLength(1);
  const asked=confirm.mock.calls.length;
  q('[data-campaign-open="7"]').click();await wait(0);
  q('[data-campaign="resume"]').click();await wait(0);
  expect([calls('resume').length,confirm.mock.calls.length]).toEqual([2,asked]);
});

test('an image block takes its picture from the media library (#975)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(5));
  const item={id:7,url:'https://staging.triplan.ma/wp-content/uploads/desert.jpg',alt:'Dunes',sizes:{large:{url:'https://staging.triplan.ma/wp-content/uploads/desert-1024x683.jpg'}}};
  window.CrmMediaLibrary={pick:jest.fn().mockResolvedValue([item])};
  // The email's light JPEG copy of the picked image; without one, its large size.
  const light='https://staging.triplan.ma/wp-content/uploads/triplan-email/7-0123456789ab.jpg';
  const base=request.getMockImplementation();
  const photo=jest.fn().mockResolvedValueOnce({url:light}).mockResolvedValueOnce({url:''}).mockRejectedValueOnce(Error('Image indisponible.'));
  request.mockImplementation(async(operation,signal,fields)=>operation==='photo'?photo(fields):base(operation,signal,fields));
  try {
    await mount();
    q('[data-block-add="image"]').click();
    const pick=q('[data-block="2"] [data-block-pick]');
    const url=()=>q('[data-block="2"] [data-block-field="url"]').value;
    pick.click();
    await wait(0);
    expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith({multiple:false,scope:'campaign',recordId:5,anchor:pick});
    expect(photo).toHaveBeenLastCalledWith({attachment:'7'});
    expect([url(),q('[data-block="2"] [data-block-field="alt"]').value]).toEqual([light,'Dunes']);
    expect(document.activeElement).toBe(q('[data-block="2"] [data-block-pick]'));
    for (let attempt=0;attempt<2;attempt++) {
      q('[data-block="2"] [data-block-pick]').click();
      await wait(0);
      expect(url()).toBe(item.sizes.large.url);
    }
    expect(photo).toHaveBeenCalledTimes(3);
  } finally { delete window.CrmMediaLibrary; request.mockImplementation(base); }
});

test('a sent email campaign counts what Amazon SES reported (#975)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(6,{status:'done',status_label:'Terminée',recipients_count:3,launched_at:'2026-12-21T09:06:00Z',launched_by:'Admin Triplan',counts:{sent:2,simulated:1}}));
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='get'&&fields.id==='6'
    ?{campaign:{...rows[0],stats:{pending:0,accepted:2,delivered:2,opened:1,clicked:1,bounced:0,complaints:0,failed:0,skipped:0,simulated:1,uncertain:0,cancelled:0,skipped_reasons:[],failed_reasons:[]}}}
    :base(operation,signal,fields));
  history.replaceState(null,'','/CRM/campaigns?campaign=6');
  await mount();
  expect(texts('.campaign-tile span')).toEqual(['Envoyés','Remis','Ouverts','Cliqués','Désinscriptions','Rebonds','Échecs','Ignorés','Simulés','En attente']);
  expect(texts('.campaign-tile strong')).toEqual(['2','2','1','1','0','0','0','0','1','0']);
  expect(text(q('.campaign-follow .campaign-meta'))).toBe('Email · Voyageurs · Voyages en groupe · {{prenom}}, l’hiver au désert');
  expect(text(q('.campaign-follow > .campaign-hint:last-child'))).toContain('événements d’Amazon SES');
  expect(q('.campaign-panel .campaign-cost')).toBeNull();
  expect(text(q('.campaign-panel'))).not.toContain('Limite WhatsApp');
});

// Email campaigns (#975, part 3): the A/B test of the subject.
const subjectSplit={shares:[10,20,30,50],hours:[1,2,4,8,24],share:20,wait:4};
const twoSubjects={...message,ab:{subject:'3 départs en janvier',share:20,hours:4}};
const withSplit=()=>{withEmail();Object.assign(options,{subject_split:subjectSplit});};
const flip=(node,on)=>{node.checked=on;node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}));};

test('the second subject is a switch in the editor: saved with its share and wait, absent when off (#975)',async()=>{
  withSplit();
  rows.unshift(emailCampaign(5));
  await mount();
  const toggle=q('input[name="ab"]'),fields=q('[data-split-fields]'),email=()=>JSON.parse(calls('save').at(-1)[2].email);
  const submit=async()=>{q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);};
  expect([toggle.getAttribute('role'),toggle.checked,fields.hidden,text(q('[data-split-state]')),text(q('[data-subject-label]'))]).toEqual(['switch',false,true,'Non','Objet']);
  expect([q('[name="ab_share"]').value,q('[name="ab_hours"]').value]).toEqual(['20','4']);
  flip(toggle,true);
  expect([fields.hidden,text(q('[data-split-state]')),text(q('[data-subject-label]'))]).toEqual([false,'Oui','Objet A']);
  type(q('[name="subject_b"]'),'3 départs en janvier');
  q('[name="ab_share"]').value='30';q('[name="ab_share"]').dispatchEvent(new Event('change',{bubbles:true}));
  await submit();
  expect(email().ab).toEqual({subject:'3 départs en janvier',share:30,hours:4});
  expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  // Off: nothing of the test is saved; on again, the typed subject is still there.
  flip(toggle,false);
  await submit();
  expect(email()).not.toHaveProperty('ab');
  flip(toggle,true);
  expect(q('[name="subject_b"]').value).toBe('3 départs en janvier');
});

test('the panel shows both subjects and who receives them, and the launch confirms them (#975)',async()=>{
  withSplit();
  const base=request.getMockImplementation();let each=2;
  request.mockImplementation(async(operation,signal,fields)=>operation==='preview'
    ?{...emailPreview,count:2*each+16,ses_ready:true,ab:{each,rest:16},sample:{...emailPreview.sample,subject_b:'3 départs en janvier'}}
    :operation==='launch'?{...list,notice:'Envoi lancé.',campaign:emailCampaign(5,{email:twoSubjects})}:base(operation,signal,fields));
  rows.unshift(emailCampaign(5,{tested,email:twoSubjects}));
  await mount();
  expect([q('input[name="ab"]').checked,q('[data-split-fields]').hidden,q('button[type="submit"]').getAttribute('aria-disabled')]).toEqual([true,false,'true']);
  expect(texts('.campaign-email-sample .campaign-email-subject')).toEqual(['Objet A Nadia, l’hiver au désert','Objet B 3 départs en janvier']);
  expect(text(q('.campaign-panel'))).toContain('Test A/B : 2 personnes reçoivent l’objet A, 2 l’objet B ; les 16 autres reçoivent le plus ouvert 4 heures après. Groupes petits');
  q('[data-campaign="launch"]').click();
  await wait(0);
  expect(confirm.mock.calls[0][0].details.slice(2)).toEqual([{label:'Objet A',value:'{{prenom}}, l’hiver au désert'},{label:'Objet B',value:'3 départs en janvier'},
    {label:'Test A/B',value:'20 % de l’audience, puis le plus ouvert 4 heures après'},{label:'Envoi',value:'Maintenant'}]);
});

test('during the wait the follow-up compares the subjects and a person may choose early (#975)',async()=>{
  withSplit();
  const ab={hours:4,until:'2026-12-22T14:05:00Z',winner:'',decided_at:'',decided_by:'',rest:16,a:{subject:'{{prenom}}, l’hiver au désert',total:2,sent:2,opened:1,clicked:0},
    b:{subject:'3 <départs> en janvier',total:3,sent:3,opened:2,clicked:1}};
  let state=emailCampaign(6,{status:'sending',status_label:'Test A/B',recipients_count:21,launched_at:'2026-12-22T10:00:00Z',email:twoSubjects,ab,counts:{sent:5,queued:16}});
  rows.unshift(state);
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation==='get'&&fields.id==='6')return {campaign:state};
    if(operation==='winner'){state={...state,status_label:'En cours',ab:{...ab,winner:fields.variant,decided_at:'2026-12-22T11:00:00Z',decided_by:'Admin Triplan'}};return {campaign:state,notice:'Objet B choisi : l’envoi continue.'};}
    return base(operation,signal,fields);
  });
  history.replaceState(null,'','/CRM/campaigns?campaign=6');
  await mount();
  expect(text(q('.campaign-follow-head .campaign-status'))).toBe('Test A/B');
  expect(text(q('.campaign-follow > .campaign-meta'))).toBe('Email · Voyageurs · Voyages en groupe');
  expect(text(q('.campaign-split > .campaign-meta'))).toMatch(/^L’objet le plus ouvert part le 22\/12\/2026.* à 16 autres personnes\.$/);
  expect(texts('.campaign-split-subject')).toEqual(['{{prenom}}, l’hiver au désert','3 <départs> en janvier']);
  expect(texts('.campaign-split-option .campaign-meta')).toEqual(['2 envoyés · 1 ouvert (50 %) · 0 cliqué','3 envoyés · 2 ouverts (66,7 %) · 1 cliqué']);
  const choose=q('[data-campaign="winner"][data-variant="b"]');
  expect(text(choose)).toBe('Choisir l’objet B');
  // A person who declines changes nothing.
  confirm.mockResolvedValueOnce(false);
  choose.click();await wait(0);
  expect(calls('winner')).toHaveLength(0);
  choose.click();await wait(0);
  expect(confirm.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({title:'Choisir l’objet B ?',details:[{label:'Objet B',value:'3 <départs> en janvier'},{label:'Destinataires',value:'16'}]}));
  expect(calls('winner')[0][2]).toEqual({id:'6',variant:'b'});
  await wait(0);
  expect(notice).toHaveBeenCalledWith('Objet B choisi : l’envoi continue.');
  expect(q('[data-campaign="winner"]')).toBeNull();
  expect(text(q('.campaign-split-option[data-kept]'))).toMatch(/^Objet B ?Retenu/);
  expect(text(q('.campaign-split > .campaign-meta'))).toMatch(/^Objet B choisi par Admin Triplan le 22\/12\/2026.*, pour 16 autres personnes\.$/);
});

test('without the send right the test only reads; stopped or decided alone it says so (#975)',async()=>{
  withSplit();
  list={...list,can_send:false};
  const group={total:2,sent:2,opened:0,clicked:0},ab={hours:4,until:'2026-12-22T14:05:00Z',winner:'',decided_at:'',decided_by:'',rest:1,a:{subject:'A',...group},b:{subject:'B',...group}};
  const states={6:['sending',ab],7:['stopped',ab],8:['done',{...ab,winner:'a',decided_at:'2026-12-22T14:05:00Z'}],9:['paused',ab],10:['sending',{...ab,until:''}]};
  for (const [id,[status,split]] of Object.entries(states)) rows.unshift(emailCampaign(Number(id),{status,status_label:status,recipients_count:5,email:twoSubjects,ab:split}));
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='get'?{campaign:rows.find(row=>row.id===Number(fields.id))}:base(operation,signal,fields));
  history.replaceState(null,'','/CRM/campaigns?campaign=6');
  await mount();
  const seen={};
  for (const id of Object.keys(states)) { q('[data-campaign-open="'+id+'"]').click(); await wait(0); seen[id]=text(q('.campaign-split > .campaign-meta')); expect(q('[data-campaign="winner"]')).toBeNull(); }
  expect(seen[6]).toMatch(/à 1 autre personne\.$/);
  expect(seen[7]).toBe('Campagne arrêtée avant le choix de l’objet.');
  expect(seen[8]).toMatch(/^Objet A retenu automatiquement le /);
  expect(seen[9]).toBe('En pause : 1 autre personne en attente de la reprise.');
  expect(seen[10]).toBe('Les deux objets partent d’abord ; le plus ouvert part 4 heures après à 1 autre personne.');
});

// Email campaigns (#975, part 2): departures, cards and a promo code, chosen as references and read when the email is built.
const dynamicBlocks={...blocks,departures:'Départs',cards:'Cartes',promo:'Code promo'};
const withDynamic=promos=>{
  withEmail();
  Object.assign(options,{blocks:dynamicBlocks});
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='catalogue'?{...catalogue,on_sale:[{value:'7',label:'Merzouga · 2 départs'}]}
    :operation==='promos'?{promos}:base(operation,signal,fields));
};

test('departures, cards and a promo code are chosen from the catalogue and « Codes promo », then saved as references (#975)',async()=>{
  withDynamic([{id:90,label:'HIVER27 · 10 % de réduction · jusqu’au 31 janvier 2027'}]);
  try {
    await mount();
    q('[data-campaign="new"]').click();
    await wait(0);
    const email=q('input[name="channel"][value="email"]');email.checked=true;email.dispatchEvent(new Event('change',{bubbles:true}));
    type(q('input[name="name"]'),'Départs de janvier');
    expect(texts('[data-block-add]')).toEqual(['Titre','Texte','Image','Bouton','Départs','Cartes','Code promo']);
    expect([calls('catalogue').length,calls('promos').length]).toEqual([0,0]);
    const add=q('[data-block-add="departures"]');add.focus();add.click();
    expect(q('[data-block="1"] [data-block-field="destination"]').disabled).toBe(true);
    await wait(0);
    // Read once a block needs it; the focus then reaches the destination.
    const destination=q('[data-block="1"] [data-block-field="destination"]');
    expect(calls('catalogue')).toHaveLength(1);
    expect(document.activeElement).toBe(destination);
    expect([...destination.options].map(option=>option.textContent)).toEqual(['Choisir…','Destination d’intérêt de chaque personne','Merzouga · 2 départs']);
    expect([...q('[data-block="1"] [data-block-field="count"]').options].map(option=>option.value)).toEqual(['1','2','3','4','5','6']);
    change(destination,'7');change(q('[data-block="1"] [data-block-field="count"]'),'2');
    q('[data-block-add="cards"]').click();
    await wait(0);
    expect(calls('catalogue')).toHaveLength(1);
    expect([...host.querySelectorAll('[data-block="2"] .field')].map(label=>label.firstChild.textContent)).toEqual(['Carte 1','Carte 2','Carte 3']);
    expect([...q('[data-block="2"] [data-item="0"]').querySelectorAll('optgroup')].map(group=>group.label)).toEqual(['Prochains départs','Destinations']);
    change(q('[data-block="2"] [data-item="1"]'),'destination:7');
    q('[data-block-add="promo"]').click();
    await wait(0);
    expect(calls('promos')).toHaveLength(1);
    expect(document.activeElement).toBe(q('[data-block="3"] [data-block-field="promo"]'));
    change(q('[data-block="3"] [data-block-field="promo"]'),'90');
    // A departures block with only its count goes without a question.
    q('[data-block-add="departures"]').click();
    q('[data-block="4"] [data-block-remove]').click();
    await wait(0);
    expect(confirm).not.toHaveBeenCalled();
    expect(text(q('[data-email-blocks] + .email-add ~ .campaign-hint:last-of-type'))).toContain('Départs et cartes sont lus à chaque envoi');
    q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    await wait();
    const stored=[{type:'text',text:''},{type:'departures',destination:'7',count:'2'},{type:'cards',items:['','destination:7','']},{type:'promo',promo:'90'}];
    expect(JSON.parse(calls('save')[0][2].email).blocks).toEqual(stored);
    expect(JSON.parse(calls('preview').at(-1)[2].email).blocks).toEqual(stored);
  } finally { Object.assign(options,{blocks}); }
});

// Part 5: each person's destination of interest, in the texts and the departures, with a default.
test('each person’s destination of interest asks for a default, then the preview and the test show the one chosen (#975)',async()=>{
  withDynamic([]);
  const base=request.getMockImplementation(),list=[{id:7,name:'Merzouga',count:218,default:true},{id:8,name:'Chefchaouen',count:12,default:false}];
  request.mockImplementation(async(operation,signal,fields)=>{
    if(operation!=='preview'||!fields.email.includes('{{destination}}'))return base(operation,signal,fields);
    const chosen=JSON.parse(fields.email).destination_default;
    return {...emailPreview,count:230,problems:chosen?[]:['Choisissez la destination par défaut, pour les personnes sans destination d’intérêt.'],
      destinations:{list:chosen?list:[{id:0,name:'',count:230,default:true}],own:chosen?12:0,shown:Number(fields.destination)||(chosen?8:0)}};
  });
  try {
    rows.unshift(emailCampaign(5,{email:{...message,blocks:[{type:'text',text:'Bonjour'},{type:'departures',destination:'interest',count:2}],destination_default:7},tested}));
    await mount();
    await wait(0);
    // A saved draft reads back as it was: not « modified » by its choices.
    const box=q('[data-destination-default]');
    expect([box.hidden,q('select[name="destination_default"]').value,q('[data-block="1"] [data-block-field="destination"]').value]).toEqual([false,'7','interest']);
    expect(q('[data-campaign-form] button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
    // Nothing speaks of it any more: the field goes, and its choice is not saved; back again, it returns.
    change(q('[data-block="1"] [data-block-field="destination"]'),'7');
    expect(q('[data-destination-default]').hidden).toBe(true);
    const area=q('[data-block="0"] textarea');area.setSelectionRange(7,7);
    q('[data-block="0"] [data-text-tool="destination"]').click();
    expect(area.value).toBe('Bonjour{{destination}}');
    expect([q('[data-destination-default]').hidden,q('select[name="destination_default"]').value]).toEqual([false,'7']);
    await wait();
    expect(JSON.parse(calls('preview').at(-1)[2].email)).toEqual({subject:message.subject,preheader:message.preheader,layout:'promo',first_name_default:'voyageur',
      blocks:[{type:'text',text:'Bonjour{{destination}}'},{type:'departures',destination:'7',count:'2'}],destination_default:'7'});
    // Who sees what, and any of them in the preview: the select keeps the focus.
    expect(text(q('.campaign-panel'))).toContain('12 personnes voient leur destination d’intérêt, 218 la destination par défaut.');
    const shown=q('[data-shown-destination]');
    expect([shown.value,...[...shown.options].map(option=>option.textContent)]).toEqual(['8','Merzouga (par défaut) · 218 personnes','Chefchaouen · 12 personnes']);
    shown.focus();change(shown,'7');
    await wait(0);
    expect(calls('preview').at(-1)[2].destination).toBe('7');
    expect([q('[data-shown-destination]').value,document.activeElement===q('[data-shown-destination]')]).toEqual(['7',true]);
    q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    await wait();
    q('[data-campaign="test"]').click();await wait(0);
    expect(calls('test')[0][2]).toEqual(expect.objectContaining({destination:'7'}));
  } finally { Object.assign(options,{blocks}); }
});

test('a saved choice no longer offered stays shown, the draft unchanged; without an active code the page says where to create one (#975)',async()=>{
  withDynamic([]);
  rows.unshift(emailCampaign(5,{email:{...message,blocks:[{type:'departures',destination:12,count:4},{type:'cards',items:['edition:99','destination:7']},{type:'promo',promo:91}]}}));
  try {
    await mount();
    await wait(0);
    const chosen=select=>select.options[select.selectedIndex].textContent;
    expect(chosen(q('[data-block="0"] [data-block-field="destination"]'))).toBe('Plus de départ en vente (12)');
    expect(q('[data-block="0"] [data-block-field="count"]').value).toBe('4');
    expect([chosen(q('[data-block="1"] [data-item="0"]')),chosen(q('[data-block="1"] [data-item="1"]')),q('[data-block="1"] [data-item="2"]').value]).toEqual(['Plus proposé : edition:99','Destination · Merzouga','']);
    expect(chosen(q('[data-block="2"] [data-block-field="promo"]'))).toBe('Plus accepté au paiement (91)');
    expect(text(q('[data-block="2"] .campaign-hint'))).toBe('Aucun code voyage actif : créez-en un dans « Codes promo ».');
    // Read back as saved: nothing to save.
    expect(q('[data-campaign-form] button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  } finally { Object.assign(options,{blocks}); }
});

// What a campaign brought in (#964).
const brought=(extra={})=>({days:30,rows:[{key:'link',leads:3,bookings:2,paid:2,received:3150.5},{key:'reply',leads:1,bookings:1,paid:0,received:0}],
  total:{leads:4,bookings:3,paid:2,received:3150.5},outside_report:0,other_currencies:0,cost:{label:'120,00 MAD',currency:'MAD'},return:26.25,...extra});
const withResults=(answer,id=2)=>{
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='results'&&fields.id===String(id)?{results:typeof answer==='function'?answer():answer}:base(operation,signal,fields));
};
const cells=()=>[...host.querySelectorAll('[data-campaign-results] tbody tr')].map(row=>[...row.children].map(text));

test('a launched campaign shows its requests, bookings, payments and money by origin, with its cost (#964)',async()=>{
  withResults(brought());
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  await mount();
  expect(texts('[data-campaign-results] thead th')).toEqual(['Résultat','Par le lien','Après une réponse','Total']);
  expect(cells()).toEqual([['Demandes','3','1','4'],['Réservations','2','1','3'],['Payés','2','0','2'],['Encaissé (MAD)','3 151','0','3 151']]);
  expect(texts('[data-campaign-results] .campaign-meta')).toEqual(['Coût : 120,00 MAD · 26,25 MAD encaissés pour 1 MAD dépensé.']);
  expect(calls('results').map(call=>call[2])).toEqual([{id:'2'}]);
  expect(q('[data-campaign-results] .campaign-reach')).toBeNull();
  // A draft has none: nothing is asked for it.
  q('[data-campaign-open="3"]').click();await wait(0);
  expect(q('[data-campaign-results]')).toBeNull();
  expect(calls('results')).toHaveLength(1);
});

test('a campaign prepared to fill a departure says the places it filled there (#988)',async()=>{
  withResults(brought({departure:{label:'Merzouga, 9 janvier 2027',seats:2}}));
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  await mount();
  expect(texts('[data-campaign-results] .campaign-reach')).toEqual(['2 places remplies sur le départ Merzouga, 9 janvier 2027.']);
});

test('an email campaign has one origin and no cost; what the report leaves out is said; without the right no money (#964)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(6,{status:'done',status_label:'Terminée',recipients_count:3,launched_at:'2026-12-21T09:06:00Z',counts:{sent:3}}));
  let answer=brought({rows:[{key:'link',leads:2,bookings:2,paid:1,received:350}],total:{leads:2,bookings:2,paid:1,received:350},outside_report:1,other_currencies:2,cost:null,return:null});
  withResults(()=>answer,6);
  history.replaceState(null,'','/CRM/campaigns?campaign=6');
  await mount();
  expect(cells()).toEqual([['Demandes','2'],['Réservations','2'],['Payés','1'],['Encaissé (MAD)','350']]);
  expect(texts('[data-campaign-results] .campaign-meta')).toEqual(['Coût des emails non suivi dans le CRM.','Dont 1 demande hors voyages de groupe, absente de « Rentabilité des campagnes ».',
    '2 encaissements dans une autre devise, non comptés.']);
  answer=brought({rows:[{key:'link',leads:2,bookings:2,paid:1,received:null}],total:{leads:2,bookings:2,paid:1,received:null},cost:null,return:null});
  q('[data-campaign-open="3"]').click();await wait(0);q('[data-campaign-open="6"]').click();await wait(0);await wait(0);
  expect(texts('[data-campaign-results] thead th')).toEqual(['Résultat','Par le lien']);
  expect(cells()).toEqual([['Demandes','2'],['Réservations','2'],['Payés','1']]);
});

test('results that cannot be read say so and are asked again; another currency gives no return (#964)',async()=>{
  let fail=true;
  withResults(()=>{if(fail)throw Error('Campagnes indisponibles. Réessayez.');return brought({cost:{label:'1,20 USD',currency:'USD'},return:null});});
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  await mount();
  expect(text(q('[data-campaign-results] [role="alert"]'))).toBe('Campagnes indisponibles. Réessayez.');
  expect(texts('.campaign-tile strong')).not.toHaveLength(0);
  // The keyboard keeps its place: on « Réessayer » after another failure, then on the title.
  q('[data-campaign="results"]').focus();q('[data-campaign="results"]').click();await wait(0);
  expect(document.activeElement).toBe(q('[data-campaign="results"]'));
  fail=false;q('[data-campaign="results"]').click();await wait(0);
  expect(document.activeElement.id).toBe('campaign-results-title');
  expect(q('[data-campaign-results] [role="alert"]')).toBeNull();
  expect(texts('[data-campaign-results] .campaign-meta')).toEqual(['Coût : 1,20 USD · autre devise que l’encaissé, sans rapport calculé.']);
});

// The comparison of the campaigns and of the channels (#964).
const compared=(id,name,channel,launched_at,figures={})=>({id,name,channel,launched_at,accepted:0,delivered:0,opened:0,clicked:0,replied:0,unsubscribed:0,complaints:0,leads:0,bookings:0,paid:0,received:0,cost:null,return:null,outside_report:0,...figures});
const email5={accepted:200,delivered:160,opened:80,clicked:8,replied:null,unsubscribed:1,complaints:0,leads:4,bookings:3,paid:2,received:3150.5};
const whats2={accepted:40,delivered:40,opened:30,clicked:null,replied:6,unsubscribed:0,complaints:null,leads:2,bookings:1,paid:1,received:900,cost:{total:20,currency:'MAD',label:'20,00 MAD'},return:45};
const comparison=(extra={})=>({days:90,window:30,campaigns:[compared(5,'Hiver','email','2026-12-20T08:00:00Z',email5),compared(2,'Surf été','whatsapp','2026-12-10T08:00:00Z',whats2),compared(7,'Vide','email','2026-12-01T08:00:00Z',{replied:null})],
  channels:[{channel:'whatsapp',label:'WhatsApp',campaigns:1,...whats2},{channel:'email',label:'Email',campaigns:2,...email5,cost:null,return:null}],outside_report:0,other_currencies:0,...extra});
const withComparison=answer=>{
  rows.push(campaign(5,'Hiver',{status:'done',status_label:'Terminée',recipients_count:200,launched_at:'2026-12-20T08:00:00Z',counts:{sent:200}}));
  list.periods=[{days:90,label:'3 derniers mois'},{days:365,label:'12 derniers mois'}];
  const base=request.getMockImplementation();
  request.mockImplementation(async(operation,signal,fields)=>operation==='compare'?(typeof answer==='function'?answer(fields):answer):operation==='results'?{results:brought()}:base(operation,signal,fields));
};
const table=()=>[...host.querySelectorAll('.campaign-compare tbody tr')].map(row=>[...row.children].map(text));
const names=()=>texts('.campaign-compare tbody:last-child [data-campaign-open]');
const sortBy=key=>q('[data-compare-sort="'+key+'"]').click();

test('the comparison shows each channel then each campaign, as rates, and says what is not known (#964)',async()=>{
  withComparison(comparison({outside_report:1}));
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  await mount();
  q('[data-campaign="compare"]').click();await wait(0);await wait(0);
  expect(q('.campaigns').dataset.view).toBe('compare');
  expect(location.search).toBe('?view=compare');
  expect(document.activeElement.id).toBe('campaign-compare-title');
  expect(calls('compare').map(call=>call[2])).toEqual([{days:'90'}]);
  const none='—Non disponible';
  expect(table()[0]).toEqual(['WhatsApp1 campagne','40','100 %40','75 %30',none,'15 %6','0 %0',none,'2','1','1','900','20,00 MAD','45']);
  expect(table()[1]).toEqual(['Email2 campagnes','200','80 %160','50 %80','5 %8',none,'0,63 %1','0 %0','4','3','2','3 151',none,none]);
  expect(table()[4].slice(1,5)).toEqual(['0',none,none,none]);
  expect(names()).toEqual(['Hiver','Surf été','Vide']);
  expect(texts('.campaign-compare .campaign-hint').at(-1)).toBe('Dont 1 demande hors voyages de groupe, absente de « Rentabilité des campagnes ».');
  // A name opens its campaign; the comparison is over.
  q('.campaign-compare [data-campaign-open="5"]').click();await wait(0);
  expect(q('.campaigns').dataset.view).toBeUndefined();
  expect(location.search).toBe('?campaign=5');
  expect(text(q('.campaign-follow h3'))).toBe('Hiver');
});

test('the comparison is sorted by rate, what is not known last, and keeps the focus (#964)',async()=>{
  withComparison(comparison());
  history.replaceState(null,'','/CRM/campaigns?view=compare');
  await mount();
  expect(q('.campaign-compare')).not.toBeNull();
  sortBy('opened');
  expect(names()).toEqual(['Surf été','Hiver','Vide']);
  expect(q('[data-compare-sort="opened"]').closest('th').getAttribute('aria-sort')).toBe('descending');
  expect(document.activeElement).toBe(q('[data-compare-sort="opened"]'));
  sortBy('opened');
  expect(names()).toEqual(['Hiver','Surf été','Vide']);
  sortBy('clicked');
  expect(names()).toEqual(['Hiver','Surf été','Vide']);
  sortBy('cost');sortBy('cost');
  expect(names()[0]).toBe('Surf été');
  sortBy('launched_at');
  expect(names()).toEqual(['Hiver','Surf été','Vide']);
  // « Campagnes » returns to the list.
  q('[data-campaign="back"]').click();await wait(0);
  expect(q('.campaigns').dataset.view).toBeUndefined();
  expect(location.search).toBe('?campaign=3');
});

test('another period is read again, a late answer is ignored, a failure can be retried, and money needs its right (#964)',async()=>{
  const waiting={};let fail=false;
  const bare=row=>({...row,received:null,return:null});
  withComparison(fields=>{
    if(fail)throw Error('Campagnes indisponibles. Réessayez.');
    if(fields.days==='365')return new Promise(resolve=>{waiting.year=()=>resolve(comparison());});
    const data=comparison();return {...data,campaigns:data.campaigns.slice(0,1).map(bare),channels:data.channels.map(bare)};
  });
  history.replaceState(null,'','/CRM/campaigns?view=compare');
  await mount();
  expect(texts('.campaign-compare thead th')).toEqual(['Campagne','Envoyés','Remis','Ouverts ou lus','Clics','Réponses','Désinscriptions','Plaintes','Demandes','Réservations','Payés','Coût']);
  const period=q('[data-compare-period]');period.focus();
  change(period,'365');await wait(0);
  expect(q('[data-compare-body]').getAttribute('aria-busy')).toBe('true');
  change(period,'90');await wait(0);
  waiting.year();await wait(0);
  expect(names()).toEqual(['Hiver']);
  expect(document.activeElement).toBe(period);
  fail=true;change(period,'365');await wait(0);
  expect(text(q('.campaign-compare [role="alert"]'))).toBe('Campagnes indisponibles. Réessayez.');
  fail=false;q('[data-campaign="comparison"]').click();await wait(0);waiting.year();await wait(0);
  expect(names()).toHaveLength(3);
  // Nothing launched on the period.
  withComparison({...comparison(),campaigns:[],channels:[]});
  change(period,'90');await wait(0);
  expect(text(q('.campaign-compare .campaign-empty'))).toBe('Aucune campagne lancée sur cette période.');
});

test('with fewer than two launched campaigns there is nothing to compare; the follow-up counts who left (#964)',async()=>{
  history.replaceState(null,'','/CRM/campaigns?campaign=2');
  stats.unsubscribed=3;
  await mount();
  delete stats.unsubscribed;
  expect(q('[data-campaign="compare"]')).toBeNull();
  expect(texts('.campaign-tile')).toContain('3Désinscriptionssous 30 jours');
});

// An email to companies (#1311): its own sender, B2B contacts only, the « Business » topic.
describe('the sender of an email (#1311)',()=>{
  const senders={marketing:'news@news.triplan.ma',business:'equipe@business.triplan.ma'};
  const pick=async value=>{const radio=q('input[name="sender"][value="'+value+'"]');radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));await wait();};
  const hint=()=>text(q('input[name="sender"]').closest('fieldset').querySelector('.campaign-hint'));
  beforeEach(()=>{withEmail();Object.assign(options,{senders,topics:{group_trips:'Voyages en groupe',activities:'Activités',business:'Business'}});rows[0]=emailCampaign(3);});

  test('choosing companies fixes the topic and says who receives; the public sender takes everything back',async()=>{
    await mount();
    expect([q('input[name="sender"]:checked').value,hint(),q('[name="topic"]').value]).toEqual(['marketing','Part de news@news.triplan.ma.','group_trips']);
    await pick('business');
    expect([hint(),q('[name="topic"]').value,q('[name="topic"]').disabled]).toEqual(['Part de equipe@business.triplan.ma.','business',true]);
    expect(text(q('.campaign-editor'))).toContain('Seuls les contacts B2B de l’audience');
    expect(document.activeElement).toBe(q('input[name="sender"][value="business"]'));
    const sent=calls('preview').at(-1)[2];
    expect([sent.topic,JSON.parse(sent.email).sender]).toEqual(['business','business']);
    expect(q('button[type="submit"]').hasAttribute('aria-disabled')).toBe(false);
    await pick('marketing');
    expect([q('[name="topic"]').value,q('[name="topic"]').disabled]).toEqual(['group_trips',false]);
    expect(JSON.parse(calls('preview').at(-1)[2].email)).not.toHaveProperty('sender');
    expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true'); // As it was saved: nothing to save.
  });

  test('a saved campaign to companies opens with its sender, and a missing address is said',async()=>{
    options.senders={...senders,business:''};
    rows[0]=emailCampaign(3,{channel_label:'Email entreprises',topic:'business',email:{...message,sender:'business'}});
    await mount();
    expect([q('input[name="sender"]:checked').value,hint(),q('[name="topic"]').disabled]).toEqual(['business','Adresse d’expédition à renseigner dans « Réglages marketing ».',true]);
    expect(texts('.campaign-item-meta')[0]).toContain('Email entreprises');
    expect(q('button[type="submit"]').getAttribute('aria-disabled')).toBe('true');
  });

  test('the sender stays while the message is typed, and is saved with it',async()=>{
    await mount();
    const subject=()=>q('[name="subject"]'),off=()=>q('button[type="submit"]').getAttribute('aria-disabled');
    await pick('business');
    type(subject(),'Séminaires 2027');
    q('[data-campaign-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await wait(0);
    const sent=calls('save')[0][2],email=JSON.parse(sent.email);
    expect([sent.topic,email.sender,email.subject]).toEqual(['business','business','Séminaires 2027']);
    // Opened again as saved: typing then undoing leaves nothing to save.
    rows[0]=emailCampaign(3,{topic:'business',email:{...message,sender:'business'}});
    await mount();
    type(subject(),'Autre');expect(off()).toBeNull();
    type(subject(),message.subject);expect(off()).toBe('true');
  });

  test('WhatsApp and the automatic journeys have no sender to choose',async()=>{
    rows[0]=campaign(3,'Désert hiver');
    await mount();
    expect(q('input[name="sender"]')).toBeNull();
  });
});
