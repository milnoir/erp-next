// « Doublons clients » in CRM Next (#638): the classic DRY review over the unchanged data_recovery_client_duplicates endpoint.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const TAB='f'.repeat(32);
const contact=(id,first,last,extra={})=>({id,first_name:first,last_name:last,email:'test'+id+'@example.test',phone:'+212 600-0000'+id,trip_count:1,reservation_count:1,email_not_owner:false,...extra});
const match=(level,extra={})=>({level,names:true,swapped:false,email:false,phone:false,first_distance:0,last_distance:1,email_distance:null,...extra});
const FIELDS=[{key:'first_name',label:'Prénom'},{key:'last_name',label:'Nom'},{key:'email',label:'Email'},{key:'birthday',label:'Date de naissance'},{key:'blacklist',label:'Blacklist',boolean:true}];
let host,page,calls,handlers,report,notice,confirm;
const click=selector=>{const node=host.querySelector(selector);if(!node)throw new Error('missing '+selector);node.click();return node;};
const text=selector=>host.querySelector(selector).textContent;
const sent=mode=>calls.filter(([name])=>name===mode).map(([,values])=>values);
const groupIds=()=>[...host.querySelectorAll('[data-dry-group]')].map(node=>Number(node.dataset.dryGroup));
const change=(selector,value)=>{const node=host.querySelector(selector);if(typeof value==='boolean')node.checked=value;else node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));return node;};
function reviewOf(target,source,extra={}){
  const find=id=>({...report.contacts.find(item=>item.id===id),birthday:'',blacklist:false});
  return {plan:'plan-'+target+'-'+source,signature:'sig-'+target+'-'+source,same_email:false,target:find(target),source:{...find(source),birthday:'12/03/1990'},fields:FIELDS,
    reservation_expires:1180,server_now:1000,reservations:[{contact_id:target,name:'Test Agent',mine:true},{contact_id:source,name:'Test Agent',mine:true}],...extra};
}
function mount(){
  page=window.TriplanNextClientDuplicates.mount(host,{notice,confirm,tabId:TAB,request:async(mode,values)=>{calls.push([mode,values]);if(!handlers[mode])throw new Error('unexpected '+mode);return handlers[mode](values);}});
}
const analyse=async()=>{click('[data-dry-run]');await settle();};
const compare=async target=>{click('[data-dry-compare="'+target+'"]');await settle();};

beforeAll(()=>{window.eval(read('assets/crm-next/vendor/segments.js'));window.eval(read('assets/crm-next/client-duplicates-page.js'));});
beforeEach(()=>{
  document.body.innerHTML='<section id="dashboards-page"></section>';host=document.querySelector('#dashboards-page');calls=[];notice=jest.fn();confirm=jest.fn(async()=>true);
  report={clients:50,revision:'r1',reservations:[{contact_id:21,name:'Test Collègue',mine:false}],
    contacts:[contact(11,'Test Ana','Lima'),contact(12,'Test Anna','Lima'),contact(13,'Test Ana','Lyma'),contact(21,'Test Omar','Tazi'),contact(22,'Test Omar','Tazy'),contact(31,'Test Rita','Saadi'),contact(32,'Test Rita','')],
    pairs:[{target:31,source:32,match:match('low',{names:false,last_distance:null})},{target:21,source:22,match:match('medium')},{target:11,source:13,match:match('medium')},{target:11,source:12,match:match('high',{email:true,email_distance:0})}]};
  handlers={dry:()=>JSON.parse(JSON.stringify(report)),review:values=>reviewOf(Number(values.target),Number(values.source)),release:()=>({released:true}),
    presence:()=>({reservations:[],revision:'r1',reservation_valid:null}),bookings:()=>({items:[{destination:'Test Destination',date:'12/05/2027',accompagnateurs:['Test Guide']}]})};
  mount();
});
afterEach(()=>{page.destroy();jest.useRealTimers();});

test('the analysis lists each kept contact with its most likely duplicate first',async()=>{
  expect(text('[data-dry-intro]')).toContain('L’analyse ne modifie aucune donnée');
  await analyse();
  expect(sent('dry')).toEqual([{tab_id:TAB,distance:'1',test_email:'1'}]);
  expect(host.querySelector('[data-dry-intro]').hidden).toBe(true);expect(host.querySelector('[data-dry-workspace]').hidden).toBe(false);
  expect(text('[data-dry-summary]')).toBe('50 clients analysés · 7 contacts concernés · 4 paires à vérifier (1 très probable, 2 probables, 1 à vérifier) · distance ≤ 1 · noms, email et téléphone');
  expect(text('[data-dry-status]')).toBe('Analyse terminée. Aucune donnée modifiée. Comparez une paire pour choisir une action.');
  expect(groupIds()).toEqual([11,21,31]);
  const first=host.querySelector('[data-dry-group="11"]');
  expect([...first.querySelectorAll('[data-dry-candidate] option')].map(option=>option.value)).toEqual(['12','13']);
  expect(first.querySelector('.dry-level').textContent).toBe('Très probable');
  expect(first.querySelector('.dry-reason span:last-child').textContent).toBe('Prénom identique · nom 1 écart · même email');
  expect(host.querySelector('[data-dry-group="31"] .dry-reason span:last-child').textContent).toBe('Même prénom (identique), nom différent');
  // A pair a colleague is reviewing cannot be compared.
  const held=host.querySelector('[data-dry-compare="21"]');
  expect([held.disabled,held.textContent,held.title]).toEqual([true,'Indisponible','En cours de traitement par Test Collègue']);
  expect(host.querySelector('[data-dry-lock="21"]').hidden).toBe(false);expect(host.querySelector('[data-dry-lock="21"]').textContent).toBe('En cours de traitement par Test Collègue');
  change('[data-dry-candidate="11"]','13');
  expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('13');expect(host.querySelector('[data-dry-candidate="11"]').value).toBe('13');
  // Reservations load when their list first opens.
  const details=host.querySelector('[data-dry-bookings="11"]');details.open=true;details.dispatchEvent(new Event('toggle'));await settle();
  expect(sent('bookings')).toEqual([{tab_id:TAB,contact:'11'}]);
  expect(details.querySelector('.dry-bookings-body').textContent).toBe('Test Destination12/05/2027 · Test Guide');
});

test('a row shows its most likely duplicate again once it returns, and keeps a duplicate the user picked',async()=>{
  await analyse();await compare(11);
  const original=JSON.parse(JSON.stringify(report));
  handlers.apply=()=>{report.contacts=report.contacts.filter(item=>item.id!==12);report.pairs=report.pairs.filter(pair=>pair.source!==12);return {decision:'merge',contact_id:11,duplicate_id:12,removed_contact_id:12,email_not_owner_id:0,replayed:false};};
  click('[data-dry-save]');await settle();
  expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('13');
  // A restoration brings #12 back: the row shows it, not the fallback it used meanwhile.
  report=original;await page.reload();await settle();
  expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('12');expect(host.querySelector('[data-dry-candidate="11"]').value).toBe('12');
  change('[data-dry-candidate="11"]','13');await page.reload();await settle();
  expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('13');
});

test('search, level and pages narrow the rows, and an empty search clears back',async()=>{
  await analyse();
  const search=host.querySelector('[data-dry-search]');
  search.value='lyma';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect(groupIds()).toEqual([11]);expect(host.querySelector('[data-dry-candidate]')).toBeNull();
  expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('13');
  search.value='aucun';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect(host.querySelector('[data-dry-rows]').hidden).toBe(true);expect(text('[data-dry-empty]')).toContain('Aucun résultat');
  click('[data-dry-clear]');
  expect(search.value).toBe('');expect(groupIds()).toEqual([11,21,31]);
  change('[data-dry-level]','low');expect(groupIds()).toEqual([31]);
  report.pairs=Array.from({length:25},(_,index)=>({target:100+index*2,source:101+index*2,match:match('medium')}));
  report.contacts=report.pairs.flatMap(pair=>[contact(pair.target,'Test Client',String(pair.target)),contact(pair.source,'Test Cliente',String(pair.target))]);
  change('[data-dry-level]','');await analyse();
  expect(groupIds().length).toBe(20);expect(text('[data-dry-page]')).toBe('1–20 sur 25 lignes');
  expect(host.querySelector('[data-dry-previous]').disabled).toBe(true);
  click('[data-dry-next]');
  expect(groupIds().length).toBe(5);expect(text('[data-dry-page]')).toBe('21–25 sur 25 lignes');expect(host.querySelector('[data-dry-next]').disabled).toBe(true);
});

test('changing a criterion asks for a new analysis with it',async()=>{
  await analyse();
  change('[data-dry-distance]','2');
  expect(host.querySelector('[data-dry-workspace]').hidden).toBe(true);expect(host.querySelector('[data-dry-intro]').hidden).toBe(false);
  expect(text('[data-dry-status]')).toBe('Distance modifiée. Relancez l’analyse pour appliquer ce seuil.');
  change('[data-dry-channels]',false);
  expect(text('[data-dry-channels-help]')).toBe('Seuls le prénom et le nom sont comparés ; chacun doit respecter la distance choisie.');
  await analyse();
  expect(sent('dry')[1]).toEqual({tab_id:TAB,distance:'2',test_email:'0'});
  expect(text('[data-dry-summary]')).toMatch(/distance ≤ 2 · prénom et nom uniquement$/);
});

test('a comparison reserves the pair, defaults empty fields to the other record and merges with the choices',async()=>{
  await analyse();await compare(11);
  expect(sent('review')).toEqual([{tab_id:TAB,target:'11',source:'12',distance:'1',test_email:'1'}]);
  const box=host.querySelector('[data-dry-review="11"]');
  expect(box.hidden).toBe(false);expect(box.closest('.dry-group').classList.contains('is-reviewing')).toBe(true);
  expect(host.querySelector('[data-dry-lock="11"]').textContent).toBe('Réservé pour votre vérification');
  expect(text('[data-dry-sync]')).toBe('Les deux contacts sont réservés pour votre vérification.');
  expect([...box.querySelectorAll('.dry-attributes > .merge-field legend')].map(node=>node.textContent)).toEqual(['Prénom','Email','Date de naissance']);
  expect(box.querySelector('.dry-identical summary').textContent).toBe('Afficher les 2 champs identiques');
  expect(box.querySelector('[data-dry-field="birthday"]:checked').value).toBe('source');expect(box.querySelector('[data-dry-field="first_name"]:checked').value).toBe('target');
  expect(box.querySelector('[data-dry-consequence]').textContent).toBe('La fiche #11 est conservée et reprend les leads et l’historique de récompenses de #12, qui est mise à la corbeille.');
  expect(box.querySelector('[data-dry-ownership]')).toBeNull();
  // The decision switches the form; merge stays the default.
  click('[data-dry-decision="ignore"]');
  expect(box.querySelector('[data-dry-attributes]').hidden).toBe(true);expect(text('[data-dry-save]')).toBe('Ignorer cette paire');
  click('[data-dry-decision="merge"]');expect(text('[data-dry-save]')).toBe('Enregistrer la fusion');
  // Comparing the open pair again reserves nothing more.
  await compare(11);expect(sent('review')).toHaveLength(1);
  box.querySelector('[data-dry-field="first_name"][value="source"]').checked=true;
  handlers.apply=()=>{report.contacts=report.contacts.filter(item=>item.id!==12);report.pairs=report.pairs.filter(pair=>pair.source!==12);return {decision:'merge',contact_id:11,duplicate_id:12,removed_contact_id:12,email_not_owner_id:0,replayed:false};};
  click('[data-dry-save]');await settle();
  const [payload]=sent('apply');
  expect({...payload,choices:JSON.parse(payload.choices)}).toEqual({tab_id:TAB,plan:'plan-11-12',signature:'sig-11-12',decision:'merge',confirmed:'1',email_not_owner_id:'0',
    choices:{first_name:'source',email:'target',birthday:'source',last_name:'target',blacklist:'target'}});
  expect(notice).toHaveBeenCalledWith('Fusion enregistrée.');
  expect(text('[data-dry-status]')).toBe('Fusion enregistrée. La fiche #12 a été retirée de la liste.');
  expect(sent('dry')).toHaveLength(2);expect(sent('release')).toHaveLength(0);
  expect(host.querySelector('[data-dry-review="11"]').hidden).toBe(true);
  expect(host.querySelector('[data-dry-candidate="11"]')).toBeNull();expect(host.querySelector('[data-dry-compare="11"]').dataset.drySource).toBe('13');
  expect(host.querySelector('[data-dry-lock="11"]').hidden).toBe(true);
});

test('an ignored pair with the same email marks the chosen contact as not the owner',async()=>{
  handlers.review=values=>reviewOf(Number(values.target),Number(values.source),{same_email:true});
  await analyse();await compare(11);
  const box=host.querySelector('[data-dry-review="11"]'),ownership=box.querySelector('[data-dry-ownership]');
  expect(ownership.hidden).toBe(true);
  click('[data-dry-decision="ignore"]');
  expect(ownership.hidden).toBe(false);expect(box.querySelector('[data-dry-not-owner]').checked).toBe(true);expect(box.querySelector('[data-dry-not-owner-contact]').value).toBe('11');
  change('[data-dry-not-owner]',false);expect(box.querySelector('[data-dry-not-owner-contact]').disabled).toBe(true);
  change('[data-dry-not-owner]',true);expect(box.querySelector('[data-dry-not-owner-contact]').disabled).toBe(false);
  change('[data-dry-not-owner-contact]','12');
  handlers.apply=()=>({decision:'ignore',contact_id:11,duplicate_id:12,removed_contact_id:0,email_not_owner_id:12,replayed:false});
  click('[data-dry-save]');await settle();
  expect(sent('apply')[0]).toMatchObject({decision:'ignore',email_not_owner_id:'12',confirmed:'1'});
  expect(notice).toHaveBeenCalledWith('Paire ignorée.');
  expect(text('[data-dry-status]')).toBe('Paire ignorée. Ce choix est enregistré pour les prochaines analyses. Le contact #12 est signalé comme non-propriétaire de cet email.');
});

test('a failed save retries the same request and a lost reservation stops the form',async()=>{
  await analyse();await compare(11);
  let finish;const failures=[new Error('Réseau indisponible.')];
  handlers.apply=()=>failures.length?Promise.reject(failures.shift()):new Promise(resolve=>{finish=resolve;});
  click('[data-dry-save]');await settle();
  const box=host.querySelector('[data-dry-review="11"]');
  expect(text('[data-dry-review-feedback]')).toBe('Réseau indisponible.');expect(text('[data-dry-save]')).toBe('Réessayer l’enregistrement');
  expect(host.querySelector('[data-dry-status]').dataset.tone).toBe('error');
  // The choices cannot change between the attempts: the server recognises the request it already recorded.
  expect(box.querySelector('[data-dry-field="first_name"]').disabled).toBe(true);
  click('[data-dry-save]');await settle();
  expect(page.hasPending()).toBe(true);
  expect(sent('apply')[1]).toEqual(sent('apply')[0]);
  finish({decision:'merge',contact_id:11,duplicate_id:12,removed_contact_id:12,email_not_owner_id:0,replayed:true});await settle();
  expect(page.hasPending()).toBe(false);expect(notice).toHaveBeenCalledWith('Fusion enregistrée.');

  await compare(11);
  handlers.apply=()=>Promise.reject(Object.assign(new Error('Votre réservation a expiré. Ouvrez à nouveau la paire.'),{code:'reservation_lost'}));
  click('[data-dry-save]');await settle();
  expect(text('[data-dry-review-feedback]')).toBe('Votre réservation a expiré. Ouvrez à nouveau la paire.');
  expect(host.querySelector('[data-dry-save]').disabled).toBe(true);
  expect(host.querySelector('[data-dry-review="11"] [data-dry-decision="ignore"]').disabled).toBe(true);
});

test('presence renews the comparison, refreshes the list and stops a lost reservation',async()=>{
  page.destroy();jest.useFakeTimers();mount();
  await analyse();
  // A colleague's decision: the revision changes and their reservation is gone.
  handlers.presence=()=>{report.reservations=[];return {reservations:[],revision:'r2',reservation_valid:null};};
  jest.advanceTimersByTime(20000);await settle();
  expect(sent('presence')[0]).toEqual({tab_id:TAB});
  expect(sent('dry')).toHaveLength(2);expect(text('[data-dry-sync]')).toBe('Liste actualisée avec les décisions de l’équipe.');
  expect(host.querySelector('[data-dry-compare="21"]').disabled).toBe(false);
  await compare(11);
  handlers.presence=()=>({reservations:[],revision:'r2',reservation_valid:false,message:'La réservation de cette paire a expiré.'});
  jest.advanceTimersByTime(20000);await settle();
  expect(sent('presence')[1]).toEqual({tab_id:TAB,plan:'plan-11-12',signature:'sig-11-12'});
  expect(text('[data-dry-sync]')).toBe('La réservation de cette paire a expiré.');
  expect(host.querySelector('[data-dry-save]').disabled).toBe(true);
  // Closing releases the pair and returns to its row.
  click('[data-dry-close]');await settle();
  expect(sent('release')).toEqual([{tab_id:TAB,plan:'plan-11-12',signature:'sig-11-12'}]);
  expect(host.querySelector('[data-dry-review="11"]').hidden).toBe(true);
});

test('keeping the other record reviews the pair in the other direction',async()=>{
  await analyse();await compare(11);
  click('[data-dry-swap]');await settle();
  expect(sent('review')[1]).toMatchObject({target:'12',source:'11'});
  const box=host.querySelector('[data-dry-review="11"]');
  expect(box.querySelector('.merge-side strong').textContent).toBe('Test Anna Lima');
  expect(box.querySelector('[data-dry-consequence]').textContent).toContain('La fiche #12 est conservée');
});

test('the history shows archived actions and restores one after a confirmation',async()=>{
  const before=(id,first,extra={})=>({...contact(id,first,'Lima'),status:'client',birthday:'',reservations:[{destination:'Test Destination',date:'12/05/2027',accompagnateurs:[]}],...extra});
  let events=[
    {id:5,at:'2027-03-15T10:00:00+00:00',actor:{id:7,name:'Test Collègue'},decision:'ignore',origin:'contact',before:[before(41,'Test Leila'),before(42,'Test Leïla')],choices:{},result:{email_not_owner_id:42},restored:null,restore:{available:true,reason:''}},
    {id:4,at:'2027-03-14T10:00:00+00:00',actor:{id:7,name:'Test Collègue'},decision:'merge',origin:'dry',before:[before(43,'Test Hamza'),before(44,'Test Hamza',{reservations:undefined})],choices:{email:'source'},result:{},restored:null,restore:{available:false,reason:'Ancienne fusion : restauration impossible.'}}];
  handlers.history=()=>({items:JSON.parse(JSON.stringify(events)),total:events.length,page:1,pages:1});
  await analyse();
  click('[data-dry-view="history"]');await settle();
  expect(sent('history')).toEqual([{tab_id:TAB,decision:'',search:'',page:'1'}]);
  expect(host.querySelector('[data-dry-pane="pairs"]').hidden).toBe(true);
  expect(text('[data-dry-history-status]')).toBe('2 actions archivées');
  const ignored=host.querySelector('[data-dry-event="5"]'),merged=host.querySelector('[data-dry-event="4"]');
  expect(ignored.querySelector('.dry-event-action').textContent).toBe('Paire ignoréeFiche contact');
  const toggle=click('[data-dry-event-toggle="5"]');
  expect([toggle.getAttribute('aria-expanded'),toggle.textContent,host.querySelector('#dry-event-5').hidden]).toEqual(['true','Masquer les détails',false]);
  expect(host.querySelector('#dry-event-5').textContent).toContain('Contact #42 signalé comme non-propriétaire de cet email lors de cette action.');
  expect(merged.querySelectorAll('.dry-snapshot')[1].querySelector('.is-chosen dt').textContent).toBe('Email');
  expect(merged.textContent).toContain('Réservations non archivées');
  expect(merged.querySelector('[data-dry-restore]').disabled).toBe(true);expect(merged.textContent).toContain('Ancienne fusion : restauration impossible.');

  handlers.restore_preview=()=>({decision:'ignore',contact_ids:[41,42],moved_reservations:0,message:'Cette paire pourra à nouveau être proposée comme doublon.'});
  handlers.restore=()=>{events[0]={...events[0],restored:{at:'2027-03-15T12:00:00+00:00',actor:{id:999,name:'Test Agent'}},restore:{available:false,reason:'Action déjà restaurée.'}};return {restored:events[0].restored,replayed:false};};
  confirm.mockResolvedValueOnce(false);
  click('[data-dry-restore="5"]');await settle();
  expect(confirm).toHaveBeenCalledWith({title:'Annuler cette exclusion ?',message:'Cette paire pourra à nouveau être proposée comme doublon.',details:[{label:'Fiches',value:'#41 et #42'}],
    confirmLabel:'Annuler l’exclusion',cancelLabel:'Fermer',danger:false});
  expect(sent('restore')).toHaveLength(0);expect(text('[data-dry-history-status]')).toBe('2 actions archivées');
  click('[data-dry-restore="5"]');await settle();
  expect(sent('restore')).toEqual([{tab_id:TAB,history_id:'5',confirmed:'1'}]);
  expect(text('[data-dry-history-status]')).toBe('Action restaurée. L’auteur et la date de restauration sont enregistrés dans l’historique.');
  expect(notice).toHaveBeenCalledWith('Action restaurée.');
  expect(host.querySelector('[data-dry-event="5"] .dry-restored strong').textContent).toBe('Action restaurée');
  // The details stay open and the analysis reads the restored pair again.
  expect(host.querySelector('#dry-event-5').hidden).toBe(false);expect(sent('dry')).toHaveLength(2);

  change('[data-dry-history-decision]','merge');await settle();
  expect(sent('history').at(-1)).toEqual({tab_id:TAB,decision:'merge',search:'',page:'1'});
  host.querySelector('[data-dry-history-search]').value=' Hamza ';host.querySelector('[data-dry-history-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(sent('history').at(-1)).toEqual({tab_id:TAB,decision:'merge',search:'Hamza',page:'1'});
});

test('a merge restoration confirms the reservations it moves back',async()=>{
  handlers.history=()=>({items:[{id:9,at:'2027-03-15T10:00:00+00:00',actor:{id:999,name:'Test Agent'},decision:'merge',origin:'dry',before:[],choices:{},result:{},restored:null,restore:{available:true,reason:''}}],total:1,page:1,pages:1});
  handlers.restore_preview=()=>({decision:'merge',contact_ids:[11,12],moved_reservations:3,message:'Les deux fiches seront séparées.'});
  click('[data-dry-view="history"]');await settle();
  confirm.mockResolvedValueOnce(false);
  click('[data-dry-restore="9"]');await settle();
  expect(confirm.mock.calls[0][0]).toMatchObject({title:'Restaurer cette fusion ?',confirmLabel:'Restaurer',details:[{label:'Fiches',value:'#11 et #12'},{label:'Réservations à réaffecter',value:'3'}]});
});
