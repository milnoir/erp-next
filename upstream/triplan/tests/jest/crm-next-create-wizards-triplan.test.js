/**
 * Triplan's creation forms (record-types.js, CrmCreate.register) on the shared creation dialog (create-wizards.js):
 * leads, contacts and drivers, editions, destinations, activities and providers (#1187 part 5). The dialog's own
 * contract, with neutral forms, is in crm-next-create-wizards.test.js.
 */
const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/create-wizards.js'),'utf8');
const types=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/record-types.js'),'utf8');
// The shared transport captures fetch when it loads (#1187): load it after each stub.
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
const segments=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/segments.js'),'utf8');
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const reply=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const metadata={kinds:[{value:'group_trip',label:'Groupe',multi:true,statuses:[{value:'new',label:'Nouveau'},{value:'pending',label:'En attente'}]},{value:'product',label:'Produit',multi:false,statuses:[{value:'new',label:'Nouveau'}]}],contactTypes:[{value:'particulier',label:'B2C'}],canCreateContact:true};
let confirm,notice,segmentListeners;
beforeAll(()=>{const add=jest.spyOn(document,'addEventListener');window.eval(segments);segmentListeners=add.mock.calls.slice();add.mockRestore();});
afterAll(()=>{for(const args of segmentListeners)document.removeEventListener(...args);delete window.TriplanSegments;});
beforeEach(()=>{
  jest.useFakeTimers();document.body.innerHTML='<button id="opener">Créer</button>';document.querySelector('#opener').focus();
  window.TriplanNextConfig={ajaxUrl:'/ajax',nonce:'nonce',user:{id:7},phoneCountries:[{code:'+212',label:'Maroc (+212)'}]};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=jest.fn(()=>({matches:false,addEventListener:jest.fn(),removeEventListener:jest.fn()}));
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeMotion={animate:jest.fn()};
  window.ResizeObserver=class{observe(){}disconnect(){}};
  window.fetch=jest.fn(async(_url,{body})=>{const operation=body.get('operation');return reply(operation==='config'?metadata:operation==='lookup'?body.get('kind')==='calendar'?{first_date:'',existing_dates:[]}:{items:[],more:false}:{id:40,type:body.get('type'),message:'Créé',contact:{id:40,label:'Aya Test'}});});
  window.eval(transport);window.eval(source);window.eval(types);confirm=jest.fn(async()=>true);notice=jest.fn();window.CrmCreate.configure({confirm,notify:notice});
});
afterEach(()=>{window.CrmCreate.destroy();delete window.CrmCreate;delete window.fetch;jest.useRealTimers();});
const input=(name,value)=>{const item=document.querySelector(`[name="${name}"]`);item.value=value;item.dispatchEvent(new Event('input',{bubbles:true}));item.dispatchEvent(new Event('change',{bubbles:true}));};
const submit=()=>document.querySelector('form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
const writes=()=>fetch.mock.calls.filter(call=>call[1].body.get('operation')==='create').map(call=>Object.fromEntries(call[1].body));
const searchFor=async(value,scope=document)=>{const search=scope.querySelector('[type="search"]');search.focus();search.value=value;search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(250);await flush();return search;};
const lookupReply=callback=>{const normal=fetch.getMockImplementation();fetch.mockImplementation((url,options)=>options.body.get('operation')==='lookup'&&options.body.get('kind')!=='calendar'?callback(options.body,options):normal(url,options));};

test('provider creation asks the classic required fields and sends one trimmed payload (#645)',async()=>{
  const normal=fetch.getMockImplementation();fetch.mockImplementation((url,options)=>options.body.get('operation')==='config'?Promise.resolve(reply({providerTypes:[{value:'transport',label:'Transport'},{value:'guide',label:'Guide'}],places:['Marrakech','Agafay']})):normal(url,options));
  const onCreated=jest.fn();const completion=window.CrmCreate.open('provider',{onCreated});await flush();
  expect(document.querySelector('#next-create-title').textContent).toBe('Créer un prestataire');
  expect([...document.querySelectorAll('[name="type"] option')].map(item=>item.value)).toEqual(['','transport','guide']);
  const city=document.querySelector('[name="city"]');expect([...document.getElementById(city.getAttribute('list')).options].map(item=>item.value)).toEqual(['Marrakech','Agafay']);
  input('name','  Test — Atlas Transport ');submit();await flush();expect(writes()).toHaveLength(0);
  input('type','transport');input('city','  Agafay   Desert ');submit();await flush();
  expect(JSON.parse(writes()[0].payload)).toEqual({name:'Test — Atlas Transport',type:'transport',city:'Agafay Desert'});expect(writes()[0].type).toBe('provider');
  expect(await completion).toMatchObject({id:40});expect(onCreated).toHaveBeenCalledTimes(1);
});

test('destination creation has one actual payload and returns focus before its caller opens the record',async()=>{
  const onCreated=jest.fn();const completion=window.CrmCreate.open('destination',{onCreated});await flush();input('title','Atlas');submit();await flush();
  expect(JSON.parse(writes()[0].payload)).toEqual({title:'Atlas'});expect(writes()[0]).toMatchObject({action:'triplan_next_creation',nonce:'nonce'});expect(await completion).toMatchObject({id:40});expect(onCreated).toHaveBeenCalledTimes(1);expect(document.activeElement.id).toBe('opener');expect(window.CrmCreate.isOpen()).toBe(false);
});
test('uncertain response freezes fields and reuses the identical payload and durable token',async()=>{
  const normal=fetch.getMockImplementation();let fail=true;fetch.mockImplementation((url,options)=>options.body.get('operation')==='create'&&fail?(fail=false,Promise.reject(Error('Network'))):normal(url,options));
  const completion=window.CrmCreate.open('destination');await flush();input('title','Atlas');submit();await flush();expect(document.querySelector('.next-create-body').inert).toBe(true);expect(document.querySelector('[type="submit"]').textContent).toContain('confirmation');
  input('title','Changed programmatically');submit();await flush();expect(writes()[1]).toEqual(writes()[0]);expect(await completion).toMatchObject({id:40});
});
test('safe validation failure preserves editable draft and uses a fresh token after correction',async()=>{
  const normal=fetch.getMockImplementation();let fail=true;fetch.mockImplementation((url,options)=>options.body.get('operation')==='create'&&fail?(fail=false,Promise.resolve(reply({message:'Titre refusé'},422))):normal(url,options));
  const completion=window.CrmCreate.open('destination');await flush();input('title','Atlas');submit();await flush();expect(document.querySelector('.next-create-body').inert).toBe(false);expect(document.querySelector('[name="title"]').value).toBe('Atlas');input('title','Sahara');submit();await flush();expect(writes()[1].request_id).not.toBe(writes()[0].request_id);expect(await completion).toMatchObject({id:40});
});
test('a creation answered 401 stays uncertain; a 403 refusal keeps the draft editable (#1187)',async()=>{
  const normal=fetch.getMockImplementation();let status=401;fetch.mockImplementation((url,options)=>options.body.get('operation')==='create'&&status?Promise.resolve(reply({},status)):normal(url,options));
  window.CrmCreate.open('destination');await flush();input('title','Atlas');submit();await flush();expect(document.querySelector('.next-create-body').inert).toBe(true);
  window.CrmCreate.destroy();delete window.CrmCreate;window.eval(source);window.eval(types);window.CrmCreate.configure({confirm,notify:notice});status=403;
  window.CrmCreate.open('destination');await flush();input('title','Atlas');submit();await flush();expect(document.querySelector('.next-create-body').inert).toBe(false);expect(document.body.textContent).toContain('La demande a échoué.');
});
test('a creation never sent (no session) is not uncertain (#1187)',async()=>{
  window.CrmCreate.open('destination');await flush();input('title','Atlas');window.TriplanNextConfig.nonce='';submit();await flush();
  expect(writes()).toHaveLength(0);expect(document.querySelector('.next-create-body').inert).toBe(false);
});
test('a failed follow-up cannot replay successful creation',async()=>{
  const completion=window.CrmCreate.open('destination',{onCreated:async()=>{throw Error('Lien refusé');}});await flush();input('title','Atlas');submit();await flush();expect(await completion).toMatchObject({id:40,followupError:'Lien refusé'});expect(writes()).toHaveLength(1);expect(notice).toHaveBeenLastCalledWith('Fiche créée. Lien refusé','error');
});
test('discard refusal keeps DOM and draft; busy submission cannot be closed',async()=>{
  const completion=window.CrmCreate.open('destination');await flush();input('title','Atlas');const original=document.querySelector('[name="title"]');confirm.mockResolvedValueOnce(false);expect(await window.CrmCreate.close()).toBe(false);expect(document.querySelector('[name="title"]')).toBe(original);
  let done;fetch.mockReturnValueOnce(new Promise(resolve=>{done=resolve;}));submit();await flush();expect(window.CrmCreate.hasPending()).toBe(true);expect(await window.CrmCreate.close()).toBe(false);done(reply({id:40}));await completion;
});
test('nested contact creation preserves parent status and travelers and selects the saved contact',async()=>{
  const completion=window.CrmCreate.open('lead',{defaults:{mode:'multi',status:'pending',travelers:[{contact_id:20},{contact_id:''}],_contacts:[{id:20,label:'First'}]}});await flush();
  [...document.querySelectorAll('.next-create-person')][1].querySelector(':scope > .text-button').click();await flush();input('first_name','Aya');input('last_name','Test');input('email','aya@example.test');submit();await flush();
  expect(document.querySelector('[name="status"]').value).toBe('pending');expect(document.querySelectorAll('.next-create-selected strong')[1].textContent).toBe('Aya Test');submit();await flush();expect(JSON.parse(writes()[1].payload)).toEqual({kind:'group_trip',mode:'multi',status:'pending',travelers:[{contact_id:20},{contact_id:40}]});await completion;
});
test('a driver from an edition transport keeps the Prestataire type, requires the phone and sends its provider',async()=>{
  metadata.contactTypes.push({value:'prestataire',label:'Prestataire'});
  try{
    const completion=window.CrmCreate.open('contact',{defaults:{contact_types:['prestataire'],driver_provider_id:30}});await flush();
    expect(document.querySelector('h2').textContent).toBe('Créer un chauffeur');expect(document.querySelector('[name="contact_types"]')).toBeNull();
    expect(document.querySelector('.next-create-body').textContent).toContain('rôle Chauffeur');expect(document.querySelector('[name="phone"]').required).toBe(true);
    input('first_name','Nadia');input('last_name','Test');input('email','nadia@example.test');submit();await flush();expect(writes()).toEqual([]);
    input('phone','612345678');submit();await flush();
    expect(JSON.parse(writes()[0].payload)).toEqual({first_name:'Nadia',last_name:'Test',email:'nadia@example.test',gender:'',country_code:'+212',phone:'612345678',birthday:'',contact_types:['prestataire'],driver_provider_id:30});
    expect(await completion).toMatchObject({id:40});
    // Without the Prestataire type the server would refuse: say so before any write.
    metadata.contactTypes.pop();
    window.CrmCreate.open('contact',{defaults:{contact_types:['prestataire'],driver_provider_id:30}});await flush();
    expect(document.querySelector('.next-create-error').textContent).toBe('Votre accès ne permet pas de créer un contact prestataire.');
    input('first_name','Nadia');input('last_name','Test');input('email','nadia@example.test');input('phone','612345678');submit();await flush();expect(writes()).toHaveLength(1);
  }finally{metadata.contactTypes.splice(1);}
});
test('duplicate travelers are rejected before mutation and nested cancel restores the parent',async()=>{
  const completion=window.CrmCreate.open('lead',{defaults:{mode:'multi',travelers:[{contact_id:20},{contact_id:20}]}});await flush();submit();await flush();expect(writes()).toHaveLength(0);expect(document.querySelector('[role="alert"]').textContent).toContain('différent');document.querySelector('.next-create-person > .text-button').click();await flush();await window.CrmCreate.close();await flush();expect(document.querySelector('h2').textContent).toBe('Créer un lead');await window.CrmCreate.close();await completion;
});
test('visible contact search supports paging and keyboard selection on mobile without losing the parent draft',async()=>{
  window.matchMedia.mockImplementation(()=>({matches:true,addEventListener:jest.fn(),removeEventListener:jest.fn()}));lookupReply(body=>Promise.resolve(reply({items:[{id:body.get('page')==='1'?20:21,label:body.get('page')==='1'?'First':'Second',identity:{email:'contact@example.test'}}],more:body.get('page')==='1'})));
  const completion=window.CrmCreate.open('lead',{defaults:{status:'pending'}});await flush();const search=await searchFor('Amina');
  expect(search.placeholder).toBe('Nom, téléphone ou email…');document.querySelector('.next-create-results>.text-button').click();await flush();expect(document.querySelectorAll('[data-lookup-id]')).toHaveLength(2);
  search.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));expect(document.activeElement.dataset.lookupId).toBe('20');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));expect(document.activeElement.dataset.lookupId).toBe('21');document.activeElement.click();
  expect(document.querySelector('.next-create-selected').textContent).toContain('Second');expect(document.querySelector('.next-create-selected').textContent).toContain('contact@example.test');expect(document.querySelector('[name=status]').value).toBe('pending');submit();await flush();expect(JSON.parse(writes()[0].payload).travelers).toEqual([{contact_id:21}]);await completion;
});
test('edition requires loaded existing dates, preserves explicit zero and delegates pricing to the server',async()=>{
  lookupReply(()=>Promise.resolve(reply({items:[{id:45,label:'Atlas'}],more:false})));const completion=window.CrmCreate.open('edition',{defaults:{date:'2027-04-04'}});await flush();await searchFor('Atlas');document.querySelector('[data-lookup-id="45"]').click();await flush();input('price','0');submit();await flush();expect(JSON.parse(writes()[0].payload)).toEqual({destination:45,mode:'single',date:'2027-04-04',places:'0',price:'0'});await completion;
});

test('shared mode keyboard control retains its node, focus and traveler selection through both modes',async()=>{
  const completion=window.CrmCreate.open('lead',{defaults:{status:'pending',travelers:[{contact_id:20},{contact_id:21}],_contacts:[{id:20,label:'First'},{id:21,label:'Second'}]}});await flush();
  const group=document.querySelector('.crm-segments'),first=group.querySelector('[data-segment-value=single]'),second=group.querySelector('[data-segment-value=multi]');first.focus();first.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  expect(document.querySelector('.crm-segments')).toBe(group);expect(document.activeElement).toBe(second);expect(second.getAttribute('aria-pressed')).toBe('true');expect(document.querySelectorAll('.next-create-person')).toHaveLength(2);
  second.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(first);expect(document.querySelectorAll('.next-create-person')).toHaveLength(1);first.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
  expect([...document.querySelectorAll('.next-create-selected strong')].map(item=>item.textContent)).toEqual(['First','Second']);submit();await flush();expect(JSON.parse(writes()[0].payload)).toMatchObject({mode:'multi',status:'pending',travelers:[{contact_id:20},{contact_id:21}]});await completion;
});

test('removing a traveler keeps each surviving selection paired with its stable contact',async()=>{
  const completion=window.CrmCreate.open('lead',{defaults:{mode:'multi',travelers:[{contact_id:20},{contact_id:21},{contact_id:22}],_contacts:[{id:20,label:'First'},{id:21,label:'Second'},{id:22,label:'Third'}]}});await flush();
  document.querySelectorAll('.next-create-person')[1].querySelector('[aria-label="Retirer ce voyageur"]').click();expect([...document.querySelectorAll('.next-create-selected strong')].map(item=>item.textContent)).toEqual(['First','Third']);submit();await flush();expect(JSON.parse(writes()[0].payload).travelers).toEqual([{contact_id:20},{contact_id:22}]);await completion;
});

test('edition mode switch retains dates, price and weekly exclusions with the shared date range engine',async()=>{
  window.jQuery=require('jquery');window.moment=require('moment');require('daterangepicker');
  const completion=window.CrmCreate.open('edition',{defaults:{destination:45,destinationLabel:'Atlas',date:'2027-04-04',start_date:'2027-04-04',end_date:'2027-04-18',dates:['2027-04-04','2027-04-18']}});await flush();input('price','230');
  const group=document.querySelector('.crm-segments');group.querySelector('[data-segment-value=multi]').click();expect(document.querySelector('.crm-segments')).toBe(group);expect(document.querySelector('[name=price]').value).toBe('230');expect(document.querySelector('.date-trigger').textContent).toContain('04/04/2027');
  expect([...document.querySelectorAll('.next-create-dates input:checked')].map(item=>item.value)).toEqual(['2027-04-04','2027-04-18']);group.querySelector('[data-segment-value=single]').click();expect(document.querySelector('[name=date]').value).toBe('2027-04-04');group.querySelector('[data-segment-value=multi]').click();
  expect([...document.querySelectorAll('.next-create-dates input:checked')].map(item=>item.value)).toEqual(['2027-04-04','2027-04-18']);expect(fetch.mock.calls.filter(call=>call[1].body.get('kind')==='calendar')).toHaveLength(1);submit();await flush();expect(JSON.parse(writes()[0].payload)).toMatchObject({mode:'multi',destination:45,price:'230',dates:['2027-04-04','2027-04-18']});await completion;
});

test('search cancels stale queries, retries errors, and Escape closes results without closing the wizard',async()=>{
  let oldResolve,oldSignal;lookupReply((body,options)=>{if(body.get('search')==='old'){oldSignal=options.signal;return new Promise(resolve=>{oldResolve=resolve;});}return Promise.resolve(reply({items:[{id:30,label:'Current'}],more:false}));});
  const completion=window.CrmCreate.open('lead');await flush();const search=await searchFor('old');await searchFor('current');expect(oldSignal.aborted).toBe(true);oldResolve(reply({items:[{id:29,label:'Stale'}],more:false}));await flush();expect(document.querySelector('[data-lookup-id="29"]')).toBeNull();
  search.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(search);expect(document.querySelector('.next-create-results').hidden).toBe(true);expect(window.CrmCreate.isOpen()).toBe(true);
  fetch.mockRejectedValueOnce(Error('Offline'));search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await flush();expect(document.querySelector('.next-create-lookup-state button').textContent).toBe('Réessayer');document.querySelector('.next-create-lookup-state button').click();await flush();expect(document.querySelector('[data-lookup-id="30"]')).not.toBeNull();expect(writes()).toHaveLength(0);await window.CrmCreate.close();await completion;
});

test('changing a selected contact clears only that traveler and aborts lookups removed by a mode switch',async()=>{
  let resolve,signal;lookupReply((_body,options)=>{signal=options.signal;return new Promise(done=>{resolve=done;});});
  const completion=window.CrmCreate.open('lead',{defaults:{mode:'multi',travelers:[{contact_id:20},{contact_id:21}],_contacts:[{id:20,label:'First'},{id:21,label:'Second'}]}});await flush();
  const second=document.querySelectorAll('.next-create-person')[1];second.querySelector('.next-create-selected button').click();expect(document.activeElement).toBe(second.querySelector('[type=search]'));await searchFor('Later',second);
  document.querySelector('[data-segment-value=single]').click();expect(signal.aborted).toBe(true);resolve(reply({items:[{id:99,label:'Late'}],more:false}));await flush();expect(document.querySelector('[data-lookup-id="99"]')).toBeNull();expect(document.querySelector('.next-create-selected strong').textContent).toBe('First');submit();await flush();expect(JSON.parse(writes()[0].payload).travelers).toEqual([{contact_id:20}]);await completion;
});

test('interrupted pagination can reload on focus and keyboard paging focuses the first new result',async()=>{
  let done,signal,hold=true;lookupReply((body,options)=>{if(body.get('page')==='2'&&hold){signal=options.signal;return new Promise(resolve=>{done=resolve;});}return Promise.resolve(reply({items:[{id:body.get('page')==='2'?21:20,label:'Contact'}],more:body.get('page')==='1'}));});
  const completion=window.CrmCreate.open('lead');await flush();const search=await searchFor('Contact'),more=document.querySelector('.next-create-results>.text-button');more.focus();more.click();const status=document.querySelector('[name=status]');status.focus();expect(signal.aborted).toBe(false);status.click();expect(signal.aborted).toBe(true);done(reply({items:[{id:99,label:'Late'}],more:false}));await flush();
  hold=false;search.focus();await flush();expect(more.hidden).toBe(false);expect(document.querySelector('.next-create-lookup-state').textContent).toBe('');more.focus();more.click();await flush();expect(document.activeElement.dataset.lookupId).toBe('21');expect(document.querySelector('[data-lookup-id="99"]')).toBeNull();await window.CrmCreate.close();await completion;
});

test.each(['close','cancel'])('search blur keeps the dialog geometry stable until the first %s click activates',async action=>{
  lookupReply(()=>Promise.resolve(reply({items:[{id:20,label:'Test contact'}],more:false})));
  const completion=window.CrmCreate.open('lead');await flush();const search=await searchFor('Test'),panel=document.querySelector('.next-create-results');
  const button=document.querySelector(action==='close'?'.next-create-header .icon-button':'.next-create-footer .button:not(.primary)');
  button.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));button.focus();
  expect(panel.hidden).toBe(false);expect(search.getAttribute('aria-expanded')).toBe('true');expect(window.CrmCreate.isOpen()).toBe(true);
  button.click();await flush();expect(await completion).toBeNull();expect(window.CrmCreate.isOpen()).toBe(false);
});

test('outside click dismisses results before target handlers measure anchors and removes listeners on rebuild and close',async()=>{
  lookupReply(()=>Promise.resolve(reply({items:[{id:20,label:'Test contact'}],more:false})));
  const completion=window.CrmCreate.open('lead'),dialog=document.querySelector('.next-create-dialog');
  const add=jest.spyOn(dialog,'addEventListener'),remove=jest.spyOn(dialog,'removeEventListener');
  try{
    await flush();const search=await searchFor('Test'),panel=document.querySelector('.next-create-results');const first=add.mock.calls.find(([event])=>event==='click')[1];expect(add).toHaveBeenCalledWith('click',first,true);
    const outside=document.querySelector('[name=status]'),measureAnchor=jest.fn(()=>panel.hidden);outside.addEventListener('click',measureAnchor);outside.focus();expect(panel.hidden).toBe(false);outside.click();expect(measureAnchor).toHaveReturnedWith(true);expect(panel.hidden).toBe(true);expect(search.getAttribute('aria-expanded')).toBe('false');
    document.querySelector('[data-segment-value=multi]').click();expect(remove).toHaveBeenCalledWith('click',first,true);
    const listeners=add.mock.calls.filter(([event])=>event==='click').map(([,listener])=>listener);expect(listeners).toHaveLength(3);
    await window.CrmCreate.close();await completion;for(const listener of listeners)expect(remove).toHaveBeenCalledWith('click',listener,true);
  }finally{add.mockRestore();remove.mockRestore();}
});
test('calendar weekly choices have inclusive exact dates and enforce the server ten-year bound',()=>{
  expect(window.CrmCreate.weekly('2027-03-01','2027-03-16')).toEqual(['2027-03-01','2027-03-08','2027-03-15']);expect(window.CrmCreate.weekly('2027-03-01','2038-03-01')).toEqual([]);expect(window.CrmCreate.weekly('2027-03-02','2027-03-01')).toEqual([]);
});
test('aborted metadata cannot repaint a closed wizard and failed loading offers retry only',async()=>{
  let done;fetch.mockReturnValueOnce(new Promise(resolve=>{done=resolve;}));const completion=window.CrmCreate.open('lead');await flush();await window.CrmCreate.close();done(reply(metadata));await completion;await flush();expect(window.CrmCreate.isOpen()).toBe(false);
  fetch.mockRejectedValueOnce(Error('Offline'));const next=window.CrmCreate.open('contact');await flush();expect(document.querySelector('[type="submit"]').disabled).toBe(true);expect(document.querySelector('.next-create-body button').textContent).toBe('Réessayer');await window.CrmCreate.close();await next;
});

test('activity creation sends its title; duplication starts from the source and refuses an unchanged title (#643)',async()=>{
  let completion=window.CrmCreate.open('activity');await flush();
  expect(document.querySelector('h2').textContent).toBe('Créer une activité');input('title','Kayak');submit();await flush();
  expect(JSON.parse(writes()[0].payload)).toEqual({title:'Kayak'});expect(writes()[0].type).toBe('activity');await completion;
  completion=window.CrmCreate.open('activity',{defaults:{duplicate_source:4001,source_title:'Parapente'}});await flush();
  expect(document.querySelector('h2').textContent).toBe('Dupliquer l’activité');expect(document.querySelector('[name="title"]').value).toBe('Parapente (copie)');
  expect(document.querySelector('[type="submit"]').textContent).toBe('Dupliquer');expect(document.querySelector('.next-create-body').textContent).toContain('À partir de : Parapente');
  input('title','Parapente');submit();await flush();expect(writes()).toHaveLength(1);expect(document.querySelector('.next-create-error').textContent).toBe('Le nouveau titre doit être différent de l’original.');
  input('title','Parapente Atlas');submit();await flush();expect(JSON.parse(writes()[1].payload)).toEqual({duplicate_source:4001,title:'Parapente Atlas'});
  expect(await completion).toMatchObject({id:40});
});

test('a required field whose native control is hidden is named in the error box instead of failing silently',async()=>{
  // As controls.js: the date picker and the choice list put their own button after the native control and hide it,
  // so the browser cannot show its message there. jsdom lays nothing out: a node is rendered unless it or a parent is hidden.
  window.PrototypeControls.enhance=jest.fn(root=>{for(const native of root.querySelectorAll('input[type="date"],select')){if(native.style.display==='none')continue;native.style.display='none';const trigger=document.createElement('button');trigger.type='button';native.after(trigger);}});
  const layout=jest.spyOn(Element.prototype,'getClientRects').mockImplementation(function(){for(let item=this;item;item=item.parentElement)if(getComputedStyle(item).display==='none')return [];return [{}];});
  const error=()=>document.querySelector('.next-create-error'),trigger=name=>document.querySelector(`[name="${name}"]`).nextElementSibling;
  try{
    let completion=window.CrmCreate.open('edition',{defaults:{kind:'youvip'}});await flush();
    // A visible empty field keeps the browser's own message.
    submit();await flush();expect(error().hidden).toBe(true);expect(writes()).toHaveLength(0);
    input('place','Merzouga');submit();await flush();
    expect(error().hidden).toBe(false);expect(error().textContent).toBe('Complétez « Date de début ».');expect(document.activeElement).toBe(trigger('date'));expect(writes()).toHaveLength(0);
    input('date','2027-03-01');submit();await flush();expect(error().textContent).toBe('Complétez « Date de fin ».');expect(document.activeElement).toBe(trigger('end_date'));
    input('end_date','2027-03-05');submit();await flush();
    expect(JSON.parse(writes()[0].payload)).toEqual({kind:'youvip',place:'Merzouga',date:'2027-03-01',end_date:'2027-03-05',places:'0'});await completion;
    // A choice list hides its select the same way.
    const normal=fetch.getMockImplementation();fetch.mockImplementation((url,options)=>options.body.get('operation')==='config'?Promise.resolve(reply({providerTypes:[{value:'transport',label:'Transport'}],places:[]})):normal(url,options));
    completion=window.CrmCreate.open('provider');await flush();input('name','Atlas Transport');submit();await flush();
    expect(error().textContent).toBe('Complétez « Type ».');expect(document.activeElement).toBe(trigger('type'));expect(writes()).toHaveLength(1);
    await window.CrmCreate.close();await completion;
  }finally{layout.mockRestore();}
});
