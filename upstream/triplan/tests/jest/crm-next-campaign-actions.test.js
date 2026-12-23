/* Status, budget and the three actions of a Meta campaign (#1602, ad-costs-campaign-actions.js), in the Marketing
   dashboard's « Campagnes » block. The rules and what reaches Meta: CampaignControlsTest (PHPUnit). */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/'+name),'utf8');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const helpers={id:'mkt_campaigns',title:'Campagnes',esc,empty:title=>title};
const spend=(campaign,campaign_id,extra={})=>({campaign,campaign_id,platform:'meta',platform_label:'Meta',spend:100,currency:'MAD',leads:0,bookings:0,meta_bookings:0,cpl:null,products:[],product_source:'manual',needs_product:false,destinations:[],...extra});
const meta=(id,extra={})=>({id,status:'ACTIVE',issues:false,ended:false,budget:'daily',amount:4000,currency:'USD',minimum:100,maximum:10000,actions:['pause','budget'],version:'ACTIVE|daily|4000',at:1,...extra});
const ROWS=[spend('IMILCHIL <2027>','120'),spend('TOUBKAL','121'),spend('ANCIENNE',''),spend('SEARCH','',{platform:'google'})];
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const text=node=>node.textContent.replace(/\s+/g,' ').trim();
let renderer,states,sent,answers,confirm,now;
const content=()=>document.querySelector('.dashboard-block-content'),line=id=>content().querySelector(`[data-campaign-state="${id}"]`),button=id=>content().querySelector(`[data-campaign-actions="${id}"]`);
const dialog=()=>document.querySelector('dialog'),inside=selector=>dialog().querySelector(selector);
const draw=async(rows=ROWS)=>{const payload={kind:'campaigns',currency:'MAD',rows,can_associate:true,range:{start:'2026-12-01',end:'2026-12-22'}};content().innerHTML=renderer.html(payload,helpers);const cleanup=renderer.bind(content(),{id:'mkt_campaigns',payload});await flush();return cleanup;};
const open=async id=>{button(id).focus();button(id).click();await flush();};
const press=async selector=>{inside(selector).click();await flush();};
const budget=async value=>{inside('[name="amount"]').value=value;inside('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
const refuse=(status,data)=>Object.assign(Error(),{status,data});
const operations=()=>sent.map(fields=>fields.operation);

beforeAll(()=>{window.eval(read('ad-costs-campaign-actions.js'));window.eval(read('ad-costs-campaigns.js'));renderer=window.CrmNextHooks.get('dashboardRenderers').campaigns;
  // jsdom has no dialog methods.
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};});
beforeEach(()=>{
  document.body.innerHTML='<div class="dashboard-block-content"></div>';
  // Each test is ten minutes after the previous one: nothing read before is fresh.
  now=(now||Date.now())+600000;jest.spyOn(Date,'now').mockImplementation(()=>now);
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};confirm=jest.fn(async()=>true);window.CrmConfirm={open:confirm};
  states={120:meta('120'),121:meta('121',{status:'PAUSED',amount:2550,actions:['resume','budget'],version:'PAUSED|daily|2550'})};sent=[];
  const details=(id,extra={})=>({state:states[id],link:'https://adsmanager.facebook.com/x?selected_campaign_ids='+id,history:[],simulated:false,...extra});
  answers={states:()=>({error:'',campaigns:Object.values(states),can_manage:true,simulated:false}),read:({campaign_id})=>details(campaign_id),
    pause:({campaign_id})=>{states[campaign_id]={...states[campaign_id],status:'PAUSED',actions:['resume','budget'],version:'PAUSED|daily|4000'};return details(campaign_id,{message:'Meta confirme : campagne en pause.',history:[{at:'22/12/2026 à 15:02',user:'Test <b>',action:'pause',old:'ACTIVE',new:'PAUSED',currency:'USD',outcome:'done',simulated:false}]});},
    budget:({campaign_id,amount})=>{states[campaign_id]={...states[campaign_id],amount:Math.round(Number(amount.replace(',','.'))*100),version:'new'};return details(campaign_id,{message:'Meta confirme : budget.'});}};
  window.fetch=jest.fn(async(url,{body})=>{const fields=Object.fromEntries(body);sent.push(fields);now+=5;const answer=await answers[fields.operation](fields);
    if(answer instanceof Error)return{ok:false,status:answer.status,json:async()=>({success:false,data:answer.data??null})};
    return{ok:true,status:200,json:async()=>({success:true,data:JSON.parse(JSON.stringify(answer))})};});
});
afterEach(()=>{dialog()?.close();document.querySelectorAll('dialog').forEach(node=>node.remove());jest.restoreAllMocks();for(const name of ['TriplanNextConfig','CrmConfirm','fetch'])delete window[name];});

test('status and budget show under the name, with the figures unchanged; a campaign without id says so',async()=>{
  await draw();
  expect(operations()).toEqual(['states']);expect(sent[0]).toEqual({operation:'states',ids:'120,121',action:'triplan_campaign_controls',nonce:'n0nce'});
  expect([text(line(120)),text(line(121))]).toEqual(['Active40 USD/jour','En pause25,50 USD/jour']);
  expect(button(120).getAttribute('aria-label')).toBe('Gérer la campagne IMILCHIL <2027> dans Meta');
  const rows=content().querySelectorAll('tr.ad-costs-campaign');expect([rows[2].cells[0].textContent,rows[3].cells[0].textContent]).toEqual(['ANCIENNE','SEARCH']);
  expect(rows[0].cells).toHaveLength(10);expect(rows[0].cells[3].textContent).toBe('100 MAD');
  expect([...content().querySelectorAll('[role="note"]')].map(text)).toEqual(['Sans statut ni budget : campagnes Meta enregistrées sans leur identifiant. Elles se gèrent dans Meta.']);
  expect(content().querySelector('.ad-costs-states').innerHTML).toBe('');
});

test('other budgets and states are named, never shown as a daily amount',async()=>{
  Object.assign(states,{120:meta('120',{budget:'adsets',amount:null,actions:['pause'],issues:true}),121:meta('121',{budget:'lifetime',amount:50000,actions:['pause']})});await draw();
  expect(text(line(120))).toBe('ActiveProblème signaléBudget par ensemble');expect(text(line(121))).toBe('Active500 USD au total');
  await open('120');expect(inside('form')).toBeNull();expect(text(inside('.campaign-actions-hint'))).toBe('Le budget est réglé sur les ensembles de publicités : modifiez-le dans Meta.');
  expect(inside('[data-change="pause"]')).not.toBeNull();expect(inside('[data-meta]').href).toBe('https://adsmanager.facebook.com/x?selected_campaign_ids=120');dialog().close();
  await open('121');expect(inside('form')).toBeNull();expect(text(inside('.campaign-actions-hint'))).toBe('Budget total de la campagne : modifiez-le dans Meta.');dialog().close();
  now+=600000;Object.assign(states,{120:meta('120',{ended:true,actions:[]}),121:meta('121',{currency:'JPY',amount:null,actions:['pause']})});await draw();
  expect(text(line(120))).toBe('Terminée40 USD/jour');expect(text(line(121))).toBe('ActiveBudget en JPY');
  await open('121');expect(inside('form')).toBeNull();expect(text(inside('.campaign-actions-hint'))).toBe('Le CRM change seulement un budget en USD : passez par Meta.');dialog().close();
  now+=600000;delete states[121];await draw();expect(text(line(121))).toBe('Archivée ou absente');
});

test('without the right to act: status and budget only; without the right to read: nothing',async()=>{
  answers.states=()=>({error:'',campaigns:Object.values(states),can_manage:false,simulated:false});await draw();
  expect(text(line(120))).toBe('Active40 USD/jour');expect(content().querySelector('[data-campaign-actions]')).toBeNull();
  now+=600000;answers.states=()=>refuse(403,{message:'Accès refusé.'});await draw();
  expect([text(line(120)),content().querySelector('.ad-costs-states').innerHTML]).toEqual(['','']);
});

test('the refresh every 30 seconds asks again after a minute, without a flash; Meta unavailable shows no old state',async()=>{
  (await draw())();now+=30000;(await draw())();expect(sent).toHaveLength(1);expect(text(line(120))).toBe('Active40 USD/jour');
  now+=31000;let release;answers.states=()=>new Promise(resolve=>{release=resolve;});const cleanup=await draw();
  expect(sent).toHaveLength(2);expect(text(line(120))).toBe('Active40 USD/jour');
  release({error:'Connexion à Meta impossible.',campaigns:[],can_manage:true,simulated:true});await flush();
  expect(text(line(120))).toBe('');expect(text(content().querySelector('.ad-costs-states'))).toBe('Site de test : Meta est simulé, aucune vraie campagne n’est modifiée.Des statuts Meta manquent. Connexion à Meta impossible.Réessayer');
  answers.states=()=>({error:'',campaigns:Object.values(states),can_manage:true,simulated:false});content().querySelector('[data-campaign-states-retry]').click();await flush();
  expect(text(line(120))).toBe('Active40 USD/jour');expect(content().querySelector('.ad-costs-states').innerHTML).toBe('');cleanup();
});

test('an action names the campaign, the old and the new value, then shows what Meta answered',async()=>{
  await draw();confirm.mockResolvedValueOnce(false);await open('120');await press('[data-change="pause"]');expect(operations()).toEqual(['states','read']);
  await press('[data-change="pause"]');
  expect(confirm.mock.calls[1][0]).toMatchObject({title:'Mettre la campagne en pause ?',confirmLabel:'Mettre en pause',details:[{label:'Campagne',value:'IMILCHIL <2027>'},{label:'Maintenant',value:'Active'},{label:'Après',value:'En pause'}]});
  expect(sent[2]).toMatchObject({operation:'pause',campaign_id:'120',expected:'ACTIVE|daily|4000'});
  expect(inside('[data-status]').textContent).toBe('Meta confirme : campagne en pause.');expect(inside('[data-change="resume"]')).not.toBeNull();expect(text(line(120))).toBe('En pause40 USD/jour');
  expect(text(inside('[data-history] li'))).toBe('Mise en pause : Active → En pauseConfirmé par Meta22/12/2026 à 15:02 · Test <b>');
  await budget('60,5');expect(confirm.mock.calls[2][0].details.slice(1)).toEqual([{label:'Maintenant',value:'40 USD par jour'},{label:'Après',value:'60,50 USD par jour'}]);
  expect(sent[3]).toMatchObject({operation:'budget',amount:'60,5',expected:'PAUSED|daily|4000'});expect(text(line(120))).toBe('En pause60,50 USD/jour');
  dialog().close();expect(dialog()).toBeNull();
});

test('turning a campaign back on shows the budget it will spend, even above the CRM’s limit',async()=>{
  states[121]=meta('121',{status:'PAUSED',amount:50000,actions:['resume','budget'],version:'p'});await draw();confirm.mockResolvedValueOnce(false);await open('121');await press('[data-change="resume"]');
  expect(confirm.mock.calls[0][0]).toMatchObject({title:'Réactiver la campagne ?',message:'Elle pourra dépenser dès maintenant.',details:[{label:'Campagne',value:'TOUBKAL'},{label:'Maintenant',value:'En pause'},{label:'Après',value:'Active'},{label:'Budget',value:'500 USD/jour'}]});
  expect(operations()).toEqual(['states','read']);
});

test('an amount out of the limit, unchanged or unreadable is stopped before the confirmation',async()=>{
  await draw();await open('120');
  for(const [value,message] of [['100,01','Choisissez un budget entre 1 USD et 100 USD par jour. Au-delà, passez par Meta.'],['0,5','Choisissez un budget entre 1 USD et 100 USD par jour. Au-delà, passez par Meta.'],['40,00','C’est déjà le budget de cette campagne.'],['4e1','Saisissez un montant, par exemple 40 ou 40,50.'],['','Saisissez un montant, par exemple 40 ou 40,50.']]){await budget(value);expect(inside('[data-error]').textContent).toBe(message);}
  expect(confirm).not.toHaveBeenCalled();expect(operations()).toEqual(['states','read']);
});

test('a refusal, a change made meanwhile and an unreadable campaign show Meta’s state, never the expected one',async()=>{
  await draw();await open('120');
  answers.budget=()=>refuse(422,{message:'Le changement n’a pas été fait.',state:states[120],history:[]});await budget('60');
  expect(inside('[data-error]').textContent).toBe('Le changement n’a pas été fait.');expect(inside('[name="amount"]').value).toBe('60');expect(text(line(120))).toBe('Active40 USD/jour');
  states[120]=meta('120',{amount:2000,version:'ACTIVE|daily|2000'});answers.budget=()=>refuse(409,{message:'La campagne a changé dans Meta entre-temps.',state:states[120]});await budget('60');
  expect(text(line(120))).toBe('Active20 USD/jour');
  answers.pause=()=>refuse(422,{message:'Meta ne répond plus.',state:null});await press('[data-change="pause"]');
  expect(text(line(120))).toBe('État inconnu');expect(text(inside('.ad-costs-state'))).toBe('État inconnu');expect(inside('[data-change]')).toBeNull();expect(inside('[data-error]').textContent).toBe('Meta ne répond plus.');
  await press('[data-read]');expect(text(line(120))).toBe('Active20 USD/jour');expect(inside('[data-error]').hidden).toBe(true);
});

test('when the CRM’s answer is lost, the campaign is read again; a refusal before Meta changes nothing',async()=>{
  await draw();await open('120');
  answers.pause=()=>{states[120]=meta('120',{status:'PAUSED',actions:['resume','budget'],version:'p'});throw Error('network');};await press('[data-change="pause"]');
  expect(operations()).toEqual(['states','read','pause','read']);expect(inside('[data-error]').textContent).toBe('La réponse du CRM n’est pas arrivée. Voici l’état lu à l’instant dans Meta.');expect(text(line(120))).toBe('En pause40 USD/jour');
  answers.resume=()=>refuse(504);answers.read=()=>refuse(503,{message:'Connexion à Meta impossible.'});await press('[data-change="resume"]');
  expect(inside('[data-error]').textContent).toBe('La réponse du CRM n’est pas arrivée : le changement est peut-être fait. Vérifiez la campagne dans Meta.');expect(text(line(120))).toBe('État inconnu');
  dialog().close();await open('121');expect(inside('[data-error]').textContent).toBe('Connexion à Meta impossible.');expect(inside('[data-change]')).toBeNull();expect(text(line(121))).toBe('En pause25,50 USD/jour');
  answers.read=({campaign_id})=>({state:states[campaign_id],history:[]});await press('[data-read]');
  answers.resume=()=>refuse(503,{message:'Une autre action est en cours sur cette campagne.'});await press('[data-change="resume"]');
  expect(inside('[data-error]').textContent).toBe('Une autre action est en cours sur cette campagne.');expect(text(line(121))).toBe('En pause25,50 USD/jour');
});

test('nothing can be sent twice, and an answer asked before the action does not replace its result',async()=>{
  await draw();await open('120');now+=61000;let release;answers.states=()=>new Promise(resolve=>{release=resolve;});await draw();
  const old=JSON.parse(JSON.stringify(Object.values(states))),pause=answers.pause;let finish;answers.pause=fields=>new Promise(resolve=>{finish=()=>resolve(pause(fields));});
  inside('[data-change="pause"]').click();await flush();
  expect([...dialog().querySelectorAll('button,input')].every(control=>control.disabled)).toBe(true);expect(inside('[data-status]').textContent).toBe('Envoi à Meta…');
  await budget('60');expect(operations().filter(name=>name==='pause'||name==='budget')).toEqual(['pause']);
  const escape=new Event('cancel',{cancelable:true});dialog().dispatchEvent(escape);expect(escape.defaultPrevented).toBe(true);
  finish();await flush();expect(text(line(120))).toBe('En pause40 USD/jour');
  release({error:'',campaigns:old,can_manage:true,simulated:false});await flush();expect(text(line(120))).toBe('En pause40 USD/jour');
});

test('a dialog being closed cannot act: the browser removes it a moment later',async()=>{
  await draw();await open('120');const first=dialog();first.open=false; // closed, its « close » event not sent yet
  first.querySelector('[data-change="pause"]').click();first.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(confirm).not.toHaveBeenCalled();expect(operations()).toEqual(['states','read']);
});

test('the focus stays on the campaign’s button across redraws and after the dialog',async()=>{
  const cleanup=await draw();button(121).focus();cleanup();await draw();expect(document.activeElement).toBe(button(121));
  await open('120');await draw();dialog().close();expect(document.activeElement).toBe(button(120));
});
