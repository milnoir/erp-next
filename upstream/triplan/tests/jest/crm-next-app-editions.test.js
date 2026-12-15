const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
let listeners,sessions,editionApi,destinationApi,destinationPdf,destination,pageAdapter,destinationPageAdapter,commentMounts,inline,edition,leadApi,loadedScripts,collectionBusy,collectionHeartbeats,whatsappMounts,contextMenu,recordActions,roomingMounts,roomsMounts,placementMounts;
const lead=()=>({id:41,contactId:7,name:'Voyageuse réelle',firstName:'Voyageuse',lastName:'Réelle',pipeline:'group',trip:'Atlas',date:'2027-03-22',editionId:99,departure:'Rabat',statusSlug:'new',status:'Non traité',paymentSlug:'unpaid',paymentLabel:'Non payé',phone:'+212600000000',email:'test@example.test',gender:'Femme',familySize:1,messages:[],transactions:[],additional:{},metadata:{},note:'Note conservée',revisions:{41:1,7:1}});

beforeEach(()=>{
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];commentMounts=[];whatsappMounts=[];roomingMounts=[];roomsMounts=[];placementMounts=[];loadedScripts=[];collectionBusy=false;collectionHeartbeats=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');this.dispatchEvent(new Event('close'));};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=> 'integration-edition-token';
  window.structuredClone=clone;
  contextMenu=null;window.TriplanRowContextMenu={configure:jest.fn(options=>{contextMenu=options;}),open:jest.fn()};
  recordActions={duplicate:jest.fn(async()=>({id:100})),cancel:jest.fn(async()=>true),resendEvaluation:jest.fn(async()=>true)};
  for(const name of ['PrototypeEditionPage','PrototypeEditionEditor','PrototypeEditions','TriplanNextEditionSettings','TriplanNextEditionRecordActions','TriplanNextPayments','TriplanNextActions','PrototypeDestinations','TriplanNextDestinations','PrototypeDestinationPage','CrmBookingFormBuilder'])delete window[name];
  edition={id:99,name:'Atlas',trip:'Atlas',date:'2027-03-22',start:'2027-03-22',end:'2027-03-24',statusCategory:'available',statusLabel:'En vente',onSale:true,published:true,places:24,reservations:12,confirmed:10,available:14,notes:'Organisation initiale',canManage:true,canEdit:true,canDelete:true,teamPlanning:{},customOptions:[],revisions:{99:1}};
  edition.featured=false;edition.destinationId=501;
  destination={id:501,name:'Destination Atlas',status:'publish',canManage:true,canEdit:true,version:'destination-v1',revisions:{501:1},editions:[{id:99,date:'2027-03-22',available:14}]};
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:id===99?edition.revisions[99]:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(async()=>lead()),contact:jest.fn(async()=>({id:7,name:'Voyageuse réelle',types:['particulier'],revisions:{7:1}})),counts:async()=>({}),list:jest.fn(async()=>({rows:[lead()],total:1,filtered:1})),contactHistory:async()=>({leads:[]}),presence};
  editionApi={edition:jest.fn(async id=>Number(id)===100?{...clone(edition),id:100,name:'Sahara',revisions:{100:4}}:clone(edition)),list:jest.fn(async()=>[clone(edition)]),presence,travelers:jest.fn(async()=>({leads:[]})),request:jest.fn(),drivers:jest.fn(),publish:jest.fn(),context:jest.fn(async()=>({value:edition.onSale?'available':'unavailable',version:'edition-version-1'})),save:jest.fn(async(id,field,input)=>{edition={...edition,...(field==='status'?{onSale:input.value==='available',saleStatus:input.value,statusCategory:input.value}:{notes:input.value}),revisions:{99:2}};return {editions:[clone(edition)]};}),trashContext:jest.fn(async()=>({version:'trash-version'})),trash:jest.fn(),createLookup:jest.fn(),create:jest.fn(),settingsContext:jest.fn(async()=>({featured:edition.featured,affectedIds:[100],affectedEditions:[{id:100,title:'Sahara réel',date:'2027-03-20'}],version:'featured-version-1'})),saveSettings:jest.fn(async(id,patch)=>{edition={...edition,...patch,revisions:{99:2}};return {editions:[clone(edition)]};})};
  destinationApi={destination:jest.fn(async()=>clone(destination)),presence,saveSection:jest.fn()};
  destinationPdf={download:jest.fn(async()=>true),busy:jest.fn(()=>false)};
  window.TriplanNextData=leadApi;
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  let provider;window.PrototypeWorkspace={setProvider:jest.fn(async value=>{provider=value;await window.PrototypeWorkspace.reload();}),reload:jest.fn(async()=>{if(provider){const result=await provider.load({start:0,length:20});provider.onRows(result.rows);}}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  inline={enhance:jest.fn(async()=>{}),isEditing:jest.fn(()=>false),hasDraft:jest.fn(()=>false),hasPending:jest.fn(()=>false),close:jest.fn(()=>true)};
  window.TriplanNextComments={mount:jest.fn((host,record,options)=>{const entry={record,options,controller:{busy:()=>false,hasDraft:()=>false,detach:()=>true,resume:()=>{},destroy:()=>{},refresh:async()=>{},sync:next=>{entry.record=next;}}};commentMounts.push(entry);host.textContent='Conversation';return entry.controller;})};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='edition-data.js')window.TriplanNextEditions=editionApi;
    else if(name==='editions.js')window.eval(read(name));
    else if(name==='edition-editor.js')window.PrototypeEditionEditor=inline;
    else if(name==='edition-page.js')window.PrototypeEditionPage={mount:adapter=>{pageAdapter=adapter;},activate:jest.fn(async()=>{pageAdapter.merge(await pageAdapter.list({}));}),selected:jest.fn(),refresh:jest.fn(),reload:jest.fn(async()=>{}),hasPending:()=>collectionBusy,hasDraft:()=>false,search:query=>pageAdapter.records().filter(row=>row.trip.includes(query)),filters:jest.fn(),create:jest.fn()};
    else if(name==='edition-settings.js')window.TriplanNextEditionSettings={open:jest.fn()};
    else if(name==='edition-record-actions.js')window.TriplanNextEditionRecordActions=recordActions;
    else if(name==='edition-whatsapp-group.js')window.TriplanNextEditionWhatsApp={mount:jest.fn((host,record,options)=>{const entry={record,options};whatsappMounts.push(entry);host.textContent='Groupe WhatsApp';return {sync:next=>{entry.record=next;},refresh:async()=>{},busy:()=>false,hasDraft:()=>false,destroy:()=>true};})};
    else if(name==='edition-placement.js')window.TriplanNextEditionPlacement={mount:jest.fn((host,record,options)=>{const entry={record,options};placementMounts.push(entry);host.textContent='Placement';return {sync:next=>{entry.record=next;}};})};
    else if(name==='edition-rooms.js')window.TriplanNextEditionRooms={mount:jest.fn((host,record,options)=>{const entry={record,options};roomsMounts.push(entry);host.textContent='Chambres';return {sync:next=>{entry.record=next;}};})};
    else if(name==='edition-rooming.js')window.TriplanNextEditionRooming={mount:jest.fn((host,record,options)=>{const entry={record,options};roomingMounts.push(entry);host.textContent='Rooming';return {sync:next=>{entry.record=next;},refresh:async()=>{},busy:()=>false,hasDraft:()=>false,destroy:()=>true};})};
    else if(name==='booking-form-builder.js')window.CrmBookingFormBuilder={open:jest.fn()};
    else if(name==='destination-data.js')window.TriplanNextDestinations=destinationApi;
    else if(name==='destination-pdf.js')window.TriplanNextDestinationPdf=destinationPdf;
    else if(name==='destination-page.js')window.PrototypeDestinationPage={mount:adapter=>{destinationPageAdapter=adapter;},activate:jest.fn(async()=>{}),selected:jest.fn(),invalidate:jest.fn(),reload:jest.fn(async()=>{}),hasPending:()=>collectionBusy,hasDraft:()=>false,search:jest.fn(()=>[destination]),filters:jest.fn(),create:jest.fn()};
    else if(['destination-photos.js','destination-editor.js','destination-catalogues.js','destinations.js'].includes(name))window.eval(read(name));
    node.onload();
  });
});
async function boot({page='editions',canManage=true,initial=true,canEditEditions=false}={}){
  edition.canManage=canManage;edition.canEdit=canManage;
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,canEditEditions,canCreateEditions:canManage,baseUrl:'http://localhost/CRM/',route:{page,pipeline:'group',query:initial?(page==='editions'?{edition_id:99}:page==='destination'?{destination_id:501}:{lead_id:41}):{},title:page==='editions'?'Éditions':page==='destination'?'Destinations':'Leads'},navigation:{desktop:[]}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  const watch=window.TriplanNextEditor.watchHeartbeat;window.TriplanNextEditor.watchHeartbeat=callback=>{collectionHeartbeats.push(callback);return watch(callback);};
  jest.spyOn(window.PrototypeShell,'setSearchProvider');
  loadApp();await flush();
}
afterEach(async()=>{delete window.CrmCreate;await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();document.head.querySelectorAll('script,[data-next-edition-style]').forEach(node=>node.remove());document.body.replaceChildren();});
const click=selector=>document.querySelector(selector).click();
const answer=async value=>{const dialog=document.querySelector('.crm-confirm');expect(dialog).not.toBeNull();dialog.querySelector(value==='confirm'?'[data-confirm-yes]':'[data-confirm-no]').click();await flush();};

test('Editions route lazily mounts its collection and typed workspace, with scoped footer and real ownership',async()=>{
  await boot();expect(loadedScripts).toEqual(['edition-data.js','editions.js','edition-editor.js','edition-bulk-actions.js','edition-page.js','edition-settings.js','edition-whatsapp-group.js','edition-field-programme.js','edition-field-payments.js','edition-field-activities.js','edition-field-expenses.js','edition-field-calls.js','edition-field-bilan.js','edition-rooms.js','edition-placement.js','edition-rooming.js']);expect(window.PrototypeEditionPage.activate).toHaveBeenCalledTimes(1);
  // Bulk actions (#640) wait for an open edition's unsaved changes, never for a closed one.
  expect(pageAdapter.blocked([5])).toBe('');inline.hasDraft.mockReturnValue(true);expect(pageAdapter.blocked([5,99])).toContain('de l’édition #99');inline.hasDraft.mockReturnValue(false);
  expect(document.querySelector('[data-tab-id="edition:99"]')).not.toBeNull();expect(document.querySelector('#record-name').textContent).toBe('Atlas');expect(document.querySelector('.save-bar').hidden).toBe(true);
  expect(sessions.find(session=>session.kind==='edition').readOnly).toBe(false);expect(editionApi.presence).toHaveBeenCalledWith('acquire',expect.objectContaining({object_id:99}),expect.any(Object));
  expect(commentMounts.at(-1).options.kind).toBe('edition');expect(commentMounts.at(-1).record.readOnly).toBe(false);expect(inline.enhance).toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  // #639: the live WhatsApp group block mounts in the edition workspace with the edition lease.
  expect(whatsappMounts.at(-1).record).toEqual(expect.objectContaining({id:99,readOnly:false}));expect(document.querySelector('[data-edition-block="communication"]').textContent).toBe('Groupe WhatsApp');
  const lent=jest.fn(async claims=>claims);await expect(whatsappMounts.at(-1).options.leadAction(555,lent)).resolves.toBeNull();expect(lent).toHaveBeenCalledWith(null);
});

test('« Placement » then the rooming follow « Voyageurs »; both save through the edition lease and open a traveller (#642, #1166)',async()=>{
  await boot();
  const blocks=[...document.querySelectorAll('.edition-details > [data-edition-block]')].map(node=>node.dataset.editionBlock);
  expect(blocks.indexOf('placement')).toBe(blocks.indexOf('travelers')+1);expect(blocks.indexOf('rooming')).toBe(blocks.indexOf('placement')+1);
  const placement=placementMounts.at(-1);
  expect(placement.record).toEqual(expect.objectContaining({id:99,readOnly:false}));expect(placement.options.getSession()).toBe(sessions.find(session=>session.kind==='edition'));
  const place=jest.fn(async claims=>({context:{providers:[]},claims}));
  await placement.options.guardedAction(place);
  expect(place).toHaveBeenCalledWith({99:expect.objectContaining({token:expect.any(String),revision:1})});
  expect(typeof placement.options.openLead).toBe('function');
  expect(document.querySelector('[data-edition-block="rooming"]').textContent).toBe('Rooming');
  const entry=roomingMounts.at(-1),editor=sessions.find(session=>session.kind==='edition');
  expect(entry.record).toEqual(expect.objectContaining({id:99,readOnly:false}));expect(entry.options.getSession()).toBe(editor);
  const save=jest.fn(async claims=>({rooming:{rooms:[]},claims}));
  await entry.options.guardedAction(save);
  expect(save).toHaveBeenCalledWith({99:expect.objectContaining({token:expect.any(String),revision:1})});
  entry.options.openLead(41);await flush();
  expect([...document.querySelectorAll('[data-tab-id]')].map(node=>node.dataset.tabId)).toEqual(['edition:99','41']);
});

test('« Chambres » follows « Hébergement » for edition editors and chooses rooms through the edition lease (#1165)',async()=>{
  await boot();
  expect(document.querySelector('[data-edition-block="chambres"]')).toBeNull();expect(roomsMounts).toEqual([]);
  await boot({canEditEditions:true});
  const blocks=[...document.querySelectorAll('.edition-details > [data-edition-block]')].map(node=>node.dataset.editionBlock);
  expect(blocks.indexOf('chambres')).toBe(blocks.indexOf('hebergement')+1);
  const entry=roomsMounts.at(-1),editor=sessions.findLast(session=>session.kind==='edition');
  expect(entry.record).toEqual(expect.objectContaining({id:99,readOnly:false}));expect(entry.options.getSession()).toBe(editor);
  const save=jest.fn(async claims=>({context:{providers:[]},claims}));
  await entry.options.guardedAction(save);
  expect(save).toHaveBeenCalledWith({99:expect.objectContaining({token:expect.any(String),revision:1})});
});

test('opening an edition from a lead preserves the lead draft and restores its header save controls on return',async()=>{
  await boot({page:'leads'});const note=document.querySelector('[name="note"]');note.value='Brouillon durable';note.dispatchEvent(new Event('input',{bubbles:true}));click('[data-action="trip"]');await flush();
  expect([...document.querySelectorAll('[data-tab-id]')].map(node=>node.dataset.tabId)).toEqual(['41','edition:99']);expect(window.PrototypeEditionPage.activate).not.toHaveBeenCalled();expect(document.querySelector('.save-bar').hidden).toBe(true);
  click('[data-open-key="41"]');await flush();expect(document.querySelector('[name="note"]').value).toBe('Brouillon durable');expect(document.querySelector('.save-bar').hidden).toBe(true);expect(document.querySelector('[data-record-save-actions]').hidden).toBe(false);
});

test('inline edition drafts block tab replacement when discard is declined, and pending collection actions block unload without tabs',async()=>{
  await boot({page:'leads'});click('[data-action="trip"]');await flush();inline.hasDraft.mockReturnValue(true);inline.isEditing.mockReturnValue(true);click('[data-open-key="41"]');await flush();
  const dialog=document.querySelector('.crm-confirm');expect(dialog).not.toBeNull();dialog.querySelector('[data-confirm-no]').click();await flush();expect(document.querySelector('[data-open-key="edition:99"]').getAttribute('aria-current')).toBe('true');
  inline.hasDraft.mockReturnValue(false);inline.isEditing.mockReturnValue(false);click('[data-close="edition:99"]');await flush();click('[data-close="41"]');await flush();expect(document.querySelectorAll('[data-tab-id]')).toHaveLength(0);
  collectionBusy=true;const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);expect(event.defaultPrevented).toBe(true);
});

test('versioned edition actions receive lease claims and onSaved refreshes the actual workspace',async()=>{
  await boot();await pageAdapter.guardedAction(99,claims=>editionApi.save(99,'notes',{value:'Organisation enregistrée',version:'edition-version-1'},{claims}));await flush();
  const options=editionApi.save.mock.calls[0][3];expect(options.claims[99]).toMatchObject({token:'integration-edition-token',revision:1});expect(document.querySelector('[data-edition-block="notes"]').textContent).toContain('Organisation enregistrée');
  expect(window.PrototypeEditionPage.refresh).toHaveBeenCalled();expect(pageAdapter.get(99).notes).toBe('Organisation enregistrée');
});

test('a record re-render keeps keyboard focus inside a module it moves back into place',async()=>{
  await boot();const host=document.querySelector('[data-next-edition-wa]');
  const control=document.createElement('button');control.textContent='Modifier';host.append(control);control.focus();
  await pageAdapter.guardedAction(99,claims=>editionApi.save(99,'notes',{value:'Organisation enregistrée',version:'edition-version-1'},{claims}));await flush();
  expect(document.querySelector('[data-edition-block="notes"]').textContent).toContain('Organisation enregistrée');
  expect(document.querySelector('[data-next-edition-wa]')).toBe(host);expect(document.activeElement).toBe(control);
});

test('edition form recovery reloads its existing shared session and cannot clear a failed ownership reread',async()=>{
  await boot();click('[data-action="edition-form"]');await flush();
  const [scope,options]=window.CrmBookingFormBuilder.open.mock.calls[0];expect(scope).toEqual({scope:'edition',productType:'group_trip',id:99});
  const session=sessions.find(item=>item.kind==='edition'),action=jest.fn(async claims=>{expect(claims[99].revision).toBe(1);return {version:'saved-form-version'};});
  editionApi.edition.mockRejectedValueOnce(Error('Lecture après écriture indisponible'));
  await expect(options.guardedAction(action)).rejects.toMatchObject({saved:true});expect(session.state).toBe('uncertain');
  editionApi.edition.mockRejectedValueOnce(Error('Lecture toujours indisponible'));await expect(options.reconcile()).rejects.toThrow('Lecture toujours indisponible');expect(session.readOnly).toBe(true);
  await options.reconcile();expect(session.state).toBe('owned');expect(action).toHaveBeenCalledTimes(1);expect(sessions.filter(item=>item.kind==='edition')).toHaveLength(1);
});

test('assignment-only edition readers neither acquire an editing lease nor mount office comments',async()=>{
  await boot({canManage:false});const session=sessions.find(session=>session.kind==='edition');expect(session.state).toBe('forbidden');expect(session.readOnly).toBe(true);
  expect(editionApi.presence.mock.calls.filter(([operation])=>operation==='acquire')).toHaveLength(0);expect(document.querySelector('[data-next-comments]')).toBeNull();expect(commentMounts).toHaveLength(0);expect(document.querySelector('[data-action="edition-settings"]')).toBeNull();
});

test('a complete traveler response never advertises unsupported pagination when reservation totals differ',async()=>{
  await boot();const html=window.PrototypeEditions.travelers([{id:41,name:'Voyageuse'}],{total:12});
  expect(html).toContain('data-lead="41"');expect(html).not.toContain('edition-travelers-more');
});

test('the office sees departure check-ins from the field app once one exists (#831)',async()=>{
  await boot();
  expect(window.PrototypeEditions.travelers([{id:41,name:'Voyageuse',checkedIn:false}])).not.toContain('arrivés au départ');
  const html=window.PrototypeEditions.travelers([{id:41,name:'Voyageuse',checkedIn:true},{id:42,name:'Autre',checkedIn:false},{id:43,name:'Sans module'}]);
  expect(html).toContain('1 / 3 arrivés au départ');expect(html.match(/Arrivé au départ/g)).toHaveLength(1);
});

test.each([true,false])('canceling a header sale change restores its saved %s state without a write',async initial=>{
  edition.onSale=initial;edition.saleStatus=initial?'available':'unavailable';await boot();
  const control=document.querySelector('[data-edition-sale="99"]');expect(control.checked).toBe(initial);expect(control.disabled).toBe(false);
  control.click();await flush();expect(control.checked).toBe(initial);expect(control.disabled).toBe(true);
  expect(document.querySelector('.crm-confirm h2').textContent).toBe(initial?'Retirer cette édition de la vente ?':'Mettre cette édition en vente ?');
  await answer('cancel');expect(document.querySelector('[data-edition-sale="99"]').checked).toBe(initial);expect(document.querySelector('[data-edition-sale="99"]').disabled).toBe(false);
  expect(editionApi.save).not.toHaveBeenCalled();expect(editionApi.saveSettings).not.toHaveBeenCalled();
});

test('confirmed sale change uses the displayed context version and lease; uncertain outcomes lock the switches',async()=>{
  await boot();click('[data-edition-sale="99"]');await flush();await answer('confirm');
  expect(editionApi.save).toHaveBeenCalledWith(99,'status',{value:'unavailable',confirmed:true,version:'edition-version-1'},{claims:{99:{token:'integration-edition-token',revision:1}}});
  expect(document.querySelector('[data-edition-sale="99"]').checked).toBe(false);
  editionApi.save.mockRejectedValueOnce(Object.assign(Error('Résultat incertain'),{uncertain:true}));
  click('[data-edition-sale="99"]');await flush();await answer('confirm');
  expect(sessions.find(session=>session.kind==='edition').state).toBe('uncertain');
  expect(document.querySelector('[data-edition-sale="99"]').disabled).toBe(true);expect(document.querySelector('[data-edition-featured="99"]').disabled).toBe(true);
  expect(document.querySelector('[data-edition-sale="99"]').checked).toBe(false);
});

test('featured confirmation identifies the replaced edition and claims every affected record before saving',async()=>{
  await boot();click('[data-edition-featured="99"]');await flush();
  const dialog=document.querySelector('.crm-confirm');expect(dialog.textContent).toContain('Sahara réel');expect(dialog.textContent).toContain('20 mars 2027');
  expect(editionApi.saveSettings).not.toHaveBeenCalled();expect(editionApi.presence.mock.calls.filter(([op,payload])=>op==='acquire'&&payload.object_id===100)).toHaveLength(0);
  await answer('confirm');
  expect(editionApi.presence).toHaveBeenCalledWith('acquire',expect.objectContaining({object_id:100}),expect.any(Object));
  expect(editionApi.saveSettings).toHaveBeenCalledWith(99,{featured:true},{version:'featured-version-1',claims:{99:{token:'integration-edition-token',revision:1},100:{token:'integration-edition-token',revision:4}}});
  expect(document.querySelector('[data-edition-featured="99"]').checked).toBe(true);
  expect(editionApi.presence).toHaveBeenCalledWith('release',expect.objectContaining({object_id:100}),expect.any(Object));
});

test('canceling featured replacement leaves both switches unchanged and acquires no related lease',async()=>{
  await boot();click('[data-edition-featured="99"]');await flush();await answer('cancel');
  expect(document.querySelector('[data-edition-featured="99"]').checked).toBe(false);expect(document.querySelector('[data-edition-sale="99"]').checked).toBe(true);
  expect(editionApi.saveSettings).not.toHaveBeenCalled();expect(editionApi.presence.mock.calls.filter(([op,payload])=>op==='acquire'&&payload.object_id===100)).toHaveLength(0);
});

test('removing the featured edition requires confirmation and writes only its own scoped claim',async()=>{
  edition.featured=true;await boot();click('[data-edition-featured="99"]');await flush();
  expect(document.querySelector('.crm-confirm h2').textContent).toBe('Retirer l’édition phare ?');
  await answer('cancel');expect(document.querySelector('[data-edition-featured="99"]').checked).toBe(true);expect(editionApi.saveSettings).not.toHaveBeenCalled();
  click('[data-edition-featured="99"]');await flush();await answer('confirm');
  expect(editionApi.saveSettings).toHaveBeenCalledWith(99,{featured:false},{version:'featured-version-1',claims:{99:{token:'integration-edition-token',revision:1}}});
  expect(editionApi.presence.mock.calls.filter(([op,payload])=>op==='acquire'&&payload.object_id===100)).toHaveLength(0);
});

test('a pending header context read prevents duplicate requests and tab closure until cancellation',async()=>{
  let resolve;editionApi.settingsContext.mockReturnValueOnce(new Promise(done=>{resolve=done;}));await boot();
  const control=document.querySelector('[data-edition-featured="99"]');control.click();await flush();
  expect(control.disabled).toBe(true);expect(document.querySelector('[data-edition-sale="99"]').disabled).toBe(true);
  control.checked=true;control.dispatchEvent(new Event('change',{bubbles:true}));click('[data-close="edition:99"]');await flush();
  expect(editionApi.settingsContext).toHaveBeenCalledTimes(1);expect(document.querySelector('[data-tab-id="edition:99"]')).not.toBeNull();
  resolve({featured:false,affectedIds:[],affectedEditions:[],version:'featured-version-1'});await flush();await answer('cancel');expect(document.querySelector('[data-edition-featured="99"]').disabled).toBe(false);
});

test('lead to edition to destination keeps the Leads collection and lead draft, and preserves an active destination form',async()=>{
  await boot({page:'leads'});const leadLoads=leadApi.list.mock.calls.length;
  const note=document.querySelector('[name=note]');note.value='Brouillon du lead';note.dispatchEvent(new Event('input',{bubbles:true}));click('[data-action="trip"]');await flush();
  click('[data-destination="501"]');await flush();
  expect([...document.querySelectorAll('[data-tab-id]')].map(node=>node.dataset.tabId)).toEqual(['41','edition:99','destination:501']);
  expect(window.PrototypeEditionPage.activate).not.toHaveBeenCalled();expect(leadApi.list).toHaveBeenCalledTimes(leadLoads);expect(document.querySelector('.page-title').textContent).toBe('Leads');
  click('[data-destination-edit="identity"]');await flush();const name=document.querySelector('.destination-edit-form [name=name]');name.value='Brouillon destination';name.dispatchEvent(new Event('input',{bubbles:true}));
  click('[data-open-key="destination:501"]');await flush();expect(document.querySelector('.destination-edit-form [name=name]')).toBe(name);expect(name.value).toBe('Brouillon destination');
  click('[data-open-key="41"]');await flush();expect(document.querySelector('[name=note]').value).toBe('Brouillon du lead');
  click('[data-open-key="destination:501"]');await flush();expect(document.querySelector('.destination-edit-form [name=name]')).toBe(name);expect(name.value).toBe('Brouillon destination');
});

test('ownership loss locks an active destination form without replacing its draft',async()=>{
  await boot();click('[data-destination="501"]');await flush();click('[data-destination-edit="identity"]');await flush();
  const input=document.querySelector('.destination-edit-form [name=name]');input.value='Nom à préserver';input.dispatchEvent(new Event('input',{bubbles:true}));
  const session=sessions.find(row=>row.kind==='destination');session.connectionError(Error('Connexion interrompue'));await flush();
  expect(document.querySelector('.destination-edit-form [name=name]')).toBe(input);expect(input.value).toBe('Nom à préserver');expect(input.disabled).toBe(true);
  expect(document.querySelector('[data-destination-save]').disabled).toBe(true);expect(destinationApi.saveSection).not.toHaveBeenCalled();
});

test('Destinations route mounts its own collection and real typed workspace without loading lead or edition collections',async()=>{
  await boot({page:'destination'});
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('destinations',expect.objectContaining({hasTabs:true}));expect(window.PrototypeDestinationPage.activate).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-tab-id="destination:501"]')).not.toBeNull();expect(document.querySelector('.page-title').textContent).toBe('Destinations');
  expect(sessions.find(session=>session.kind==='destination').readOnly).toBe(false);expect(leadApi.list).not.toHaveBeenCalled();expect(editionApi.list).not.toHaveBeenCalled();expect(window.PrototypeEditionPage).toBeUndefined();
  expect(window.PrototypeDestinationPage.selected).toHaveBeenLastCalledWith('destination:501',['destination:501']);
  const [search,choose]=window.PrototypeShell.setSearchProvider.mock.calls.at(-1);expect(await search('Atlas')).toEqual([destination]);expect(window.PrototypeDestinationPage.search).toHaveBeenCalledWith('Atlas');await choose(501);await flush();expect(document.querySelectorAll('[data-tab-id]')).toHaveLength(1);
  const searchInput=document.querySelector('#global-search');searchInput.value='Atlas';searchInput.dispatchEvent(new Event('input',{bubbles:true}));await flush();expect(document.querySelector('.global-result small').textContent).toBe('');
  window.PrototypeDestinationPage.search.mockReturnValueOnce([]);searchInput.value='Aucun match';searchInput.dispatchEvent(new Event('input',{bubbles:true}));await flush();expect(document.querySelector('#global-results').textContent).toContain('Aucun résultat');expect(document.querySelector('#global-results').textContent).not.toContain('lead');
  await window.TriplanNextApp.refresh();expect(window.PrototypeDestinationPage.reload).toHaveBeenCalledWith({quiet:false});
});

test('destination save uses scoped version and claims then refreshes its collection without dropping workspace content',async()=>{
  destinationApi.saveSection.mockImplementation(async(_id,_section,patch)=>{destination={...destination,...patch,version:'destination-v2',revisions:{501:2}};return clone(destination);});
  await boot({page:'destination'});click('[data-destination-edit="identity"]');await flush();const input=document.querySelector('.destination-edit-form [name=name]');input.value='Atlas renommé';input.dispatchEvent(new Event('input',{bubbles:true}));click('[data-destination-save]');await flush();
  expect(destinationApi.saveSection).toHaveBeenCalledWith(501,'identity',expect.objectContaining({name:'Atlas renommé'}),expect.objectContaining({version:'destination-v1',claims:{501:{token:'integration-edition-token',revision:1}}}));
  expect(window.PrototypeDestinationPage.invalidate).toHaveBeenCalled();expect(window.PrototypeDestinationPage.reload).toHaveBeenCalledWith({quiet:true});expect(document.querySelector('.destination-workspace').textContent).toContain('Atlas renommé');
});

test('destination creation with no tabs protects unload and collection heartbeat refresh stays quiet',async()=>{
  await boot({page:'destination',initial:false});expect(document.querySelectorAll('[data-tab-id]')).toHaveLength(0);collectionBusy=true;
  const blocked=new Event('beforeunload',{cancelable:true});window.dispatchEvent(blocked);expect(blocked.defaultPrevented).toBe(true);collectionBusy=false;
  const clear=new Event('beforeunload',{cancelable:true});window.dispatchEvent(clear);expect(clear.defaultPrevented).toBe(false);
  Object.defineProperty(document,'hidden',{configurable:true,value:false});for(const heartbeat of collectionHeartbeats)await heartbeat();
  expect(window.PrototypeDestinationPage.reload).toHaveBeenCalledWith({quiet:true});
});

// #644: « Dupliquer » and « Restaurer » in the destination's « Autres actions », and the bulk « Visibilité » saved
// through each destination's record lease.
const destinationRef=(id=501)=>({kind:'destination',id,row:document.createElement('tr')});
test('destination actions: duplicate a live destination, restore a trashed one to the status it had',async()=>{
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>({id:502}))};
  destinationApi.destination.mockImplementation(async id=>({...clone(destination),id:Number(id),revisions:{[id]:1}}));
  destination={...destination,canDuplicate:true,canTrash:true};await boot({page:'destination'});
  expect((await contextMenu.items(destinationRef())).map(item=>item.action)).toEqual(['open','copy','duplicate','trash']);
  await contextMenu.run(destinationRef(),'duplicate');await flush();
  expect(window.CrmCreate.open).toHaveBeenCalledWith('destination-duplicate',expect.objectContaining({defaults:{duplicate_source:501}}));
  expect(document.querySelector('[data-tab-id="destination:502"]')).not.toBeNull();expect(window.PrototypeDestinationPage.reload).toHaveBeenCalledWith({quiet:true});
  destination={...destination,status:'trash',canDuplicate:true,canTrash:true,canRestore:true,restoreStatus:'private',canEdit:false};
  expect((await contextMenu.items(destinationRef())).map(item=>item.action)).toEqual(['open','copy','restore']);
  destinationApi.restore=jest.fn(async()=>({...clone(destination),status:'private',canRestore:false,restoreStatus:'',revisions:{501:2}}));window.PrototypeDestinationPage.reload.mockClear();
  let done=contextMenu.run(destinationRef(),'restore');await flush();
  expect(document.querySelector('.crm-confirm').textContent).toContain('Restaurer cette destination ?');expect(document.querySelector('.crm-confirm').textContent).toContain('Elle redeviendra non publique.');
  await answer('cancel');await done;expect(destinationApi.restore).not.toHaveBeenCalled();
  done=contextMenu.run(destinationRef(),'restore');await flush();await answer('confirm');await done;await flush();
  expect(destinationApi.restore).toHaveBeenCalledWith(501,{version:'destination-v1',claims:{501:{token:'integration-edition-token',revision:1}}});
  expect(document.querySelector('[data-tab-id="destination:501"]')).toBeNull();expect(window.PrototypeDestinationPage.reload).toHaveBeenCalledWith({quiet:true});
});

test('destination PDF: « Exporter PDF » runs the classic generator once per destination and reports a failure',async()=>{
  destinationApi.destination.mockImplementation(async id=>({...clone(destination),id:Number(id),revisions:{[id]:1}}));
  destination={...destination,canExportPdf:true,canTrash:true};await boot({page:'destination'});
  expect((await contextMenu.items(destinationRef())).map(item=>item.action)).toEqual(['open','copy','pdf','trash']);
  await contextMenu.run(destinationRef(),'pdf');await flush();
  expect(loadedScripts).toContain('destination-pdf.js');expect(destinationPdf.download).toHaveBeenCalledWith(501);
  expect(document.querySelector('#toast').textContent).toBe('PDF téléchargé.');
  // While it runs, the item is disabled and another request does not start a second export.
  destinationPdf.busy.mockReturnValue(true);
  expect((await contextMenu.items(destinationRef())).find(item=>item.action==='pdf')).toMatchObject({label:'Génération du PDF…',disabled:true});
  await contextMenu.run(destinationRef(),'pdf');await flush();
  expect(destinationPdf.download).toHaveBeenCalledTimes(1);expect(document.querySelector('#toast').textContent).toBe('Le PDF de cette destination est déjà en préparation.');
  destinationPdf.busy.mockReturnValue(false);jest.spyOn(console,'error').mockImplementation(()=>{});
  destinationPdf.download.mockRejectedValueOnce(Error('canvas'));await contextMenu.run(destinationRef(),'pdf');await flush();
  expect(document.querySelector('#toast').textContent).toBe('Impossible de générer le PDF. Réessayez.');
  destinationPdf.download.mockRejectedValueOnce(Object.assign(Error('Export PDF indisponible pour cette destination.'),{status:403}));await contextMenu.run(destinationRef(),'pdf');await flush();
  expect(document.querySelector('#toast').textContent).toBe('Export PDF indisponible pour cette destination.');
  // No PDF for a trashed destination or without the image export rule.
  destination={...destination,status:'trash'};expect((await contextMenu.items(destinationRef())).map(item=>item.action)).not.toContain('pdf');
  destination={...destination,status:'publish',canExportPdf:false};expect((await contextMenu.items(destinationRef())).map(item=>item.action)).not.toContain('pdf');
});

test('bulk visibility saves the publication under the open record lease, or a temporary one released afterwards',async()=>{
  destination={...destination,canPublish:true};destinationApi.destination.mockImplementation(async id=>({...clone(destination),id:Number(id),revisions:{[id]:1}}));
  destinationApi.saveSection.mockImplementation(async(id,_section,patch)=>{destination={...destination,...patch};return {...clone(destination),id,version:'destination-v2',revisions:{[id]:2}};});
  await boot({page:'destination'});const session=sessions.find(row=>row.kind==='destination');
  await destinationPageAdapter.visibility(501,false);
  expect(destinationApi.saveSection).toHaveBeenLastCalledWith(501,'publication',{status:'private'},{version:'destination-v1',claims:{501:{token:'integration-edition-token',revision:1}}});
  expect(session.record.status).toBe('private');expect(document.querySelector('[data-tab-id="destination:501"]')).not.toBeNull();
  // A closed destination is read, leased, saved and released without opening a tab; a draft stays a draft.
  destination={...destination,status:'draft'};destinationApi.presence.mockClear();
  await destinationPageAdapter.visibility(503,false);expect(destinationApi.saveSection).toHaveBeenCalledTimes(1);
  await destinationPageAdapter.visibility(503,true);
  expect(destinationApi.saveSection).toHaveBeenLastCalledWith(503,'publication',{status:'publish'},expect.objectContaining({version:'destination-v1'}));
  expect(new Set(destinationApi.presence.mock.calls.filter(([operation])=>operation==='acquire').map(([,input])=>input.object_id))).toEqual(new Set([503]));
  expect(destinationApi.presence.mock.calls.filter(([operation])=>operation==='release').length).toBeGreaterThan(0);
  expect(document.querySelector('[data-tab-id="destination:503"]')).toBeNull();
  destination={...destination,canPublish:false};await expect(destinationPageAdapter.visibility(504,true)).rejects.toThrow('La visibilité de cette destination ne peut pas être modifiée.');
  // An open destination with unsaved changes blocks the run until it is saved or cancelled.
  expect(destinationPageAdapter.blocked([501,503])).toBe('');
  click('[data-destination-edit="identity"]');await flush();const input=document.querySelector('.destination-edit-form [name=name]');input.value='Brouillon';input.dispatchEvent(new Event('input',{bubbles:true}));
  expect(destinationPageAdapter.blocked([503,501])).toBe('Enregistrez ou annulez les modifications de la destination #501 avant de changer leur visibilité.');
});

// #642: « Renvoyer l’évaluation équipe », « Dupliquer » and « Annuler l’édition » in the record's « Autres actions », as the classic edition panel.
const editionRef=()=>({kind:'edition',id:99,row:document.createElement('tr')});
const editionActions=async()=>(await contextMenu.items(editionRef())).map(item=>item.action);

test('edition « Autres actions » offer duplicate and cancel only where the classic panel does',async()=>{
  await boot();window.TriplanNextConfig.canDeleteEditions=true;edition.lifecycle_status='upcoming';
  expect(await editionActions()).toEqual(['open','copy','destination','duplicate','cancel','trash']);
  expect(loadedScripts).not.toContain('edition-record-actions.js');
  edition.lifecycle_status='canceled';expect(await editionActions()).toEqual(['open','copy','destination','duplicate','trash']);
  edition.lifecycle_status='upcoming';edition.statusCategory='draft';expect(await editionActions()).toEqual(['open','copy','destination','duplicate','trash']);
  edition.statusCategory='trash';edition.trashed=true;expect(await editionActions()).toEqual(['open','copy','destination','restore']);
  edition.statusCategory='available';edition.trashed=false;window.TriplanNextConfig.recordActions={'edition.cancel':false};
  expect(await editionActions()).toEqual(['open','copy','destination','duplicate','trash']);
  window.TriplanNextConfig.recordActions={};window.TriplanNextConfig.canCreateEditions=false;window.TriplanNextConfig.canDeleteEditions=false;
  expect(await editionActions()).toEqual(['open','copy','destination']);
});

test('the team evaluation resend is offered for an ended published edition and runs without the lease, even with a draft',async()=>{
  await boot();window.TriplanNextConfig.canDeleteEditions=true;edition.lifecycle_status='ended';
  expect(await editionActions()).toEqual(['open','copy','destination','evaluation-resend','duplicate','cancel','trash']);
  const item=(await contextMenu.items(editionRef())).find(entry=>entry.action==='evaluation-resend');
  expect(item).toMatchObject({label:'Renvoyer l’évaluation équipe',icon:'whatsapp'});
  edition.published=false;expect(await editionActions()).not.toContain('evaluation-resend');
  edition.published=true;edition.lifecycle_status='current';expect(await editionActions()).not.toContain('evaluation-resend');
  edition.lifecycle_status='ended';
  // The resend writes the members' evaluations, not the edition: another module's draft stays and no lease is asked.
  commentMounts.at(-1).controller.hasDraft=()=>true;
  await contextMenu.run(editionRef(),'evaluation-resend');await flush();
  expect(recordActions.resendEvaluation).toHaveBeenCalledWith(99,expect.objectContaining({notify:expect.any(Function)}));
  expect(recordActions.resendEvaluation.mock.calls[0][1].guardedAction).toBeUndefined();expect(editionApi.trash).not.toHaveBeenCalled();
  // The record was drawn again under the dialog: focus returns to its new « Autres actions » button.
  expect(document.activeElement).toBe(document.querySelector('#record-content [data-context-header]'));
});

test('cancel runs the module under the edition lease and refreshes the list; unsaved changes stop it first',async()=>{
  await boot();window.TriplanNextConfig.canDeleteEditions=true;edition.lifecycle_status='upcoming';let claims=null;
  recordActions.cancel.mockImplementation(async(id,{guardedAction})=>{await guardedAction(id,async granted=>{claims=granted;return {};});return true;});
  window.PrototypeEditionPage.reload.mockClear();
  await contextMenu.run(editionRef(),'cancel');await flush();
  expect(recordActions.cancel).toHaveBeenCalledWith(99,expect.objectContaining({guardedAction:expect.any(Function),notify:expect.any(Function)}));
  expect(claims[99]).toMatchObject({token:'integration-edition-token'});expect(window.PrototypeEditionPage.reload).toHaveBeenCalledWith({quiet:true});
  // An inline draft first meets the record's discard question; keeping it stops the cancellation.
  recordActions.cancel.mockClear();inline.hasDraft.mockReturnValue(true);inline.isEditing.mockReturnValue(true);
  let run=contextMenu.run(editionRef(),'cancel');await flush();
  expect(document.querySelector('.crm-confirm h2').textContent).toBe('Fermer la modification ?');await answer('cancel');await run;
  expect(recordActions.cancel).not.toHaveBeenCalled();
  // Another module's unsaved change (a comment, a field block) is named before any preview.
  inline.hasDraft.mockReturnValue(false);inline.isEditing.mockReturnValue(false);commentMounts.at(-1).controller.hasDraft=()=>true;
  run=contextMenu.run(editionRef(),'cancel');await flush();await run;
  expect(recordActions.cancel).not.toHaveBeenCalled();
  expect(document.querySelector('#toast').textContent).toBe('Enregistrez ou annulez les modifications de cette fiche avant d’annuler l’édition.');
});

test('duplicate opens the copy returned by the module dialog and refreshes the list; a closed dialog opens nothing',async()=>{
  await boot();window.PrototypeEditionPage.reload.mockClear();
  await contextMenu.run(editionRef(),'duplicate');await flush();
  expect(recordActions.duplicate).toHaveBeenCalledWith(99,expect.objectContaining({returnFocus:expect.anything()}));
  expect(loadedScripts.filter(name=>name==='edition-record-actions.js')).toHaveLength(1);
  expect(document.querySelector('[data-tab-id="edition:100"]')).not.toBeNull();expect(window.PrototypeEditionPage.reload).toHaveBeenCalledWith({quiet:true});
  expect(editionApi.trash).not.toHaveBeenCalled();
  window.PrototypeEditionPage.reload.mockClear();recordActions.duplicate.mockResolvedValueOnce(null);
  await contextMenu.run(editionRef(),'duplicate');await flush();expect(window.PrototypeEditionPage.reload).not.toHaveBeenCalled();
});
