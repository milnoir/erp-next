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

test('without a way to leave, the test stays possible and the launch waits (#967)',async()=>{
  request.mockImplementation(async(operation)=>{
    if(operation==='list')return list;
    if(operation==='options')return options;
    if(operation==='preview')return preview({problems:['Le message doit permettre de se désinscrire.'],test_problems:[]});
    throw Error('unexpected '+operation);
  });
  await mount();
  expect(q('[data-campaign="test"]').hasAttribute('aria-disabled')).toBe(false);
  expect(q('[data-campaign="launch"]').getAttribute('aria-disabled')).toBe('true');
  expect(text(q('.campaign-panel'))).toContain('Un test vers un numéro de test reste possible ; le lancement attend la correction ci-dessus.');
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
  expect(texts('.campaign-tile span')).toEqual(['Acceptés par Meta','Remis','Lus','Réponses','Échecs','Ignorés','En attente']);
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

test('an image block takes its picture from the media library (#975)',async()=>{
  withEmail();
  rows.unshift(emailCampaign(5));
  const item={id:7,url:'https://staging.triplan.ma/wp-content/uploads/desert.jpg',alt:'Dunes',sizes:{large:{url:'https://staging.triplan.ma/wp-content/uploads/desert-1024x683.jpg'}}};
  window.CrmMediaLibrary={pick:jest.fn().mockResolvedValue([item])};
  try {
    await mount();
    q('[data-block-add="image"]').click();
    const pick=q('[data-block="2"] [data-block-pick]');
    pick.click();
    await wait(0);
    expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith({multiple:false,scope:'campaign',recordId:5,anchor:pick});
    expect([q('[data-block="2"] [data-block-field="url"]').value,q('[data-block="2"] [data-block-field="alt"]').value]).toEqual([item.sizes.large.url,'Dunes']);
    expect(document.activeElement).toBe(q('[data-block="2"] [data-block-pick]'));
  } finally { delete window.CrmMediaLibrary; }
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
  expect(texts('.campaign-tile span')).toEqual(['Envoyés','Remis','Ouverts','Cliqués','Rebonds','Échecs','Ignorés','Simulés','En attente']);
  expect(texts('.campaign-tile strong')).toEqual(['2','2','1','1','0','0','0','1','0']);
  expect(text(q('.campaign-follow .campaign-meta'))).toBe('Email · Voyageurs · Voyages en groupe · {{prenom}}, l’hiver au désert');
  expect(text(q('.campaign-follow > .campaign-hint:last-child'))).toContain('événements d’Amazon SES');
  expect(q('.campaign-panel .campaign-cost')).toBeNull();
  expect(text(q('.campaign-panel'))).not.toContain('Limite WhatsApp');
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
    expect([...destination.options].map(option=>option.textContent)).toEqual(['Choisir…','Merzouga · 2 départs']);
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
