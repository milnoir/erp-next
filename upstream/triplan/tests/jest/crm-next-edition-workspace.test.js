const fs=require('fs');
const path=require('path');
const load=name=>window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8'));
const settle=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
let row,api,transport,guarded,saved,editor;
beforeEach(async()=>{
  document.body.innerHTML='<main id="app"><div id="record-content"></div></main>';
  window.matchMedia=()=>({matches:false});
  window.PrototypeControls={enhance:jest.fn()};window.TriplanConfirm.ask=jest.fn().mockResolvedValue(true);
  row={id:12,canEdit:true,trip:'Atlas',date:'2026-12-12',end:'2026-12-14',published:true,featured:false,statusCategory:'unavailable',statusLabel:'Hors vente',saleStatus:'unavailable',places:24,reservations:9,confirmed:5,available:11,price:'',differentPrice:false,destinationPrice:900,advanceOverride:0,destinationAdvance:300,singleSupplement:'',singleSupplementInherited:{amount:120},notes:'Note réelle',accompagnateur:[7],accompagnateurReperage:[],contentCreators:[],transports:[],hebergements:[],guides:[],teamPlanning:{published:false,visible:true,canManage:true,version:'planning-v1'},tableLabels:{people:{7:'Karim'}},payment_config_mode:'inherit',effective_payment_methods:['online','transfer'],effective_bank_transfer_mode:'manual_followup'};
  row.canManage=true;
  row.destinationId=71;
  transport=jest.fn(async(id,field,operation,input)=>operation==='save'?{editions:[{...row,places:28}]}:{id,field,value:field==='places'?row.places:'',version:'v1'});
  guarded=jest.fn((id,callback)=>callback({token:'lease',revision:'r1'}));
  saved=jest.fn(async rows=>{if(rows.length)row=rows[0];});
  api={get:()=>row,request:transport,guardedAction:guarded,notice:jest.fn(),drivers:jest.fn(async()=>({drivers:[]})),load:jest.fn(async()=>row),publish:jest.fn(async()=>({published:true}))};
  api.settingsContext=jest.fn(async()=>({pricing:{price:{override:row.differentPrice,value:row.price,inherited:row.destinationPrice},advance:{override:row.advanceOverride!=='',value:row.advanceOverride,inherited:row.destinationAdvance},singleSupplement:{override:row.singleSupplement!=='',value:row.singleSupplement,inherited:row.singleSupplementInherited?.amount}}}));
  load('format.js');load('vendor/provider-link.js');load('vendor/edition-editor.js');load('edition-editor.js');load('editions.js');
  window.PrototypeEditionEditor.mount(api,{onSaved:saved,onIdle:jest.fn()});editor=await window.PrototypeEditionEditor.ensure();
});
afterEach(()=>{window.PrototypeEditionEditor.close({force:true,focus:false});editor?.close({force:true,focus:false});window.PrototypeEditionEditor.destroy();});

test('workspace displays server totals and unknown values without synthetic counts, prices or people',async()=>{
  const host=document.querySelector('#record-content');
  host.innerHTML=window.PrototypeEditions.render({...row,available:null,destinationPrice:null},{travelers:[{id:91,name:'Voyageur réel',statusSlug:'confirmed',status:'Confirmé'}]});
  expect([...host.querySelectorAll('[data-edition-block]')].map(block=>block.dataset.editionBlock)).toEqual(['pricing','team','transport','hebergement','guide','communication','form','notes','travelers','comments']);
  expect(host.querySelector('[data-edition-block="form"] [data-action="edition-form"]').disabled).toBe(false);
  expect(host.querySelector('.identity-figures').textContent).toContain('Réservations9');
  expect(host.querySelector('.identity-figures').textContent).toContain('Restantes—');
  expect(host.textContent).not.toMatch(/850|Aït|Mouna|Atlas Mobilité|Gîte des Cimes/);
  expect(host.querySelectorAll('[data-lead]')).toHaveLength(1);
  expect(host.querySelector('[data-lead]').dataset.lead).toBe('91');
  expect(host.querySelector('[data-next-comments]')).not.toBeNull();
  expect(host.querySelector('[data-action="edition-pricing"]')).not.toBeNull();
  await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-workspace-price="advance"]').textContent).toContain('0');
  expect(host.querySelector('[data-workspace-team]').textContent).toContain('Karim');
});

test('read-only and private team states do not expose editing controls',async()=>{
  row={...row,canEdit:false,canManage:false,teamPlanning:{visible:false,published:false,canManage:false}};
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-action="edition-settings"]')).toBeNull();
  expect(host.querySelector('[data-edition-planning]')).toBeNull();
  expect(host.querySelector('[data-cell-edit]:not(:disabled)')).toBeNull();
  expect(host.querySelector('[data-workspace-team]').textContent).toContain('Planning en brouillon');
  expect(host.querySelector('[data-next-comments]')).toBeNull();
});

test('only saved WhatsApp invitation links expose an open action and complete traveler lists have no fake pagination',()=>{
  const host=document.querySelector('#record-content'),reader={...row,canManage:false,canEdit:false};
  host.innerHTML=window.PrototypeEditions.render({...reader,whatsapp:'https://chat.whatsapp.com/RealSavedGroup'},{travelers:[{id:91,name:'Voyageur'}]});
  const link=host.querySelector('a[aria-label="Ouvrir le groupe WhatsApp"]');expect(link.href).toBe('https://chat.whatsapp.com/RealSavedGroup');expect(link.rel).toBe('noopener noreferrer');
  expect(host.querySelector('[data-action="edition-whatsapp"]')).toBeNull();
  expect(host.querySelector('[data-action="edition-travelers-more"]')).toBeNull();
  host.innerHTML=window.PrototypeEditions.render({...reader,whatsapp:'javascript:alert(1)'});expect(host.querySelector('a[aria-label="Ouvrir le groupe WhatsApp"]')).toBeNull();
  // Managers get the live group block (#639); a trashed edition keeps the read-only facts.
  host.innerHTML=window.PrototypeEditions.render(row);expect(host.querySelector('[data-edition-block="communication"][data-next-edition-wa]').childElementCount).toBe(0);
  host.innerHTML=window.PrototypeEditions.render({...row,trashed:true});expect(host.querySelector('[data-next-edition-wa]')).toBeNull();expect(host.querySelector('[data-edition-block="communication"]').textContent).toContain('Lien non renseigné');
});

test('scalar save uses the live injected transport and ownership claims, then canonical response',async()=>{
  const host=document.querySelector('#record-content');host.innerHTML=editor.scalar(row,'places');host.querySelector('[data-cell-edit]').click();await settle();
  host.querySelector('input').value='28';host.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(guarded).toHaveBeenCalledWith(12,expect.any(Function),{ids:[]});
  expect(transport).toHaveBeenCalledWith(12,'places','save',{value:'28',version:'v1'},{claims:{token:'lease',revision:'r1'}});
  expect(saved).toHaveBeenCalledWith([expect.objectContaining({places:28})]);expect(host.textContent).toContain('28');
});

test('ownership failure retains the typed scalar and never sends a write',async()=>{
  const failure=Object.assign(Error('Fiche occupée'),{code:'record_locked',status:409});guarded.mockRejectedValueOnce(failure);
  const host=document.querySelector('#record-content');host.innerHTML=editor.scalar(row,'places');host.querySelector('[data-cell-edit]').click();await settle();
  host.querySelector('input').value='32';host.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
  expect(transport.mock.calls.some(call=>call[2]==='save')).toBe(false);
  expect(host.querySelector('[data-cell-retry]')).not.toBeNull();host.querySelector('[data-cell-retry]').click();await settle();
  expect(host.querySelector('input').value).toBe('32');expect(host.querySelector('[role=alert]').textContent).toContain('échoué');
});

test('enhancing an already mounted workspace preserves the open scalar draft and focus',async()=>{
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  host.querySelector('[data-workspace-scalar="places"] [data-cell-edit]').click();await settle();
  const input=host.querySelector('[data-workspace-scalar="places"] input');input.value='31';input.focus();
  await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-workspace-scalar="places"] input')).toBe(input);expect(input.value).toBe('31');expect(document.activeElement).toBe(input);
});

test('unknown inherited advance is shown from its real preload context when available',async()=>{
  row.destinationAdvance=null;row.advanceOverride='';
  transport.mockImplementation(async(id,field,operation)=>operation==='preload'?{contexts:[{id:12,field:'advance',version:'v1',value:'',inherited:350},{id:12,field:'team',version:'v1',value:{},options:[]}]}:{});
  const host=document.querySelector('#record-content');host.innerHTML=editor.scalar(row,'advance');expect(host.textContent).toContain('—');
  await editor.preload([12]);expect(host.textContent).toContain('350');
});

test('calendar-opened workspace loads inherited advance and keeps one planning action after repaint',async()=>{
  row.destinationAdvance=null;row.advanceOverride='';
  api.settingsContext.mockResolvedValueOnce({pricing:{advance:{override:false,value:null,inherited:350}}});
  transport.mockImplementation(async(id,field,operation)=>operation==='preload'?{contexts:[{id:12,field:'advance',version:'v1',value:'',inherited:350},{id:12,field:'team',version:'v1',value:{},options:[]}]}:{});
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);
  await window.PrototypeEditionEditor.enhance(host,row);editor.repaint([12]);
  expect(transport).toHaveBeenCalledWith(0,'','preload',{ids:[12]},{});
  expect(host.querySelector('[data-workspace-price="advance"]').textContent).toContain('350');
  expect(host.querySelectorAll('[data-edition-planning],[data-planning-publish]')).toHaveLength(1);
  const tableCell=document.createElement('div');tableCell.innerHTML=editor.team(row);document.querySelector('#app').append(tableCell);editor.repaint([12]);
  expect(tableCell.querySelector('[data-planning-publish]')).not.toBeNull();
  await editor.preload([21]);
  expect(host.querySelector('[data-workspace-price="advance"]').textContent).toContain('350');
});

test('edition header owns dates and shared switches; pricing has one edit entry and comments own their surface',async()=>{
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-edition-block="details"]')).toBeNull();
  expect([...host.querySelectorAll('.edition-date-range time')].map(node=>node.dateTime)).toEqual(['2026-12-12','2026-12-14']);
  expect(host.querySelector('[data-destination="71"]').getAttribute('aria-label')).toBe('Ouvrir la destination');
  expect(host.querySelectorAll('.edition-identity input.crm-toggle[role=switch]')).toHaveLength(2);
  expect(host.querySelector('[data-edition-sale="12"]').checked).toBe(false);
  expect(host.querySelector('[data-edition-featured="12"]').checked).toBe(false);
  expect(host.querySelectorAll('[data-edition-block="pricing"] button')).toHaveLength(1);
  expect(host.querySelector('[data-edition-block="pricing"] [data-cell-edit]')).toBeNull();
  expect(host.querySelector('[data-next-comments]').classList.contains('card')).toBe(false);
  await window.PrototypeEditionEditor.enhance(host,row);expect(api.settingsContext).toHaveBeenCalledTimes(1);
});

test('pricing context errors stay scoped and explicit retry fills only display values',async()=>{
  api.settingsContext.mockRejectedValueOnce(Error('Lecture interrompue'));
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-workspace-pricing-error]').textContent).toContain('Lecture interrompue');
  expect(api.notice).not.toHaveBeenCalled();host.querySelector('[data-workspace-pricing-error] button').click();await settle();
  expect(host.querySelector('[data-workspace-pricing-error]')).toBeNull();expect(host.querySelector('[data-workspace-price="price"]').textContent).toContain('900');
  expect(host.querySelector('[data-edition-block="pricing"] [data-cell-edit]')).toBeNull();
});

test('late pricing context cannot update another edition or a refreshed record',async()=>{
  let resolve;api.settingsContext.mockReturnValueOnce(new Promise(done=>{resolve=done;}));
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);
  const pending=window.PrototypeEditionEditor.enhance(host,row);await settle();
  row={...row,id:13,destinationAdvance:600};host.innerHTML=window.PrototypeEditions.render(row);
  await window.PrototypeEditionEditor.enhance(host,row);resolve({pricing:{advance:{override:true,value:9999,inherited:300}}});await pending;
  expect(host.querySelector('[data-workspace-price="advance"]').textContent).toContain('0');
  expect(host.textContent).not.toContain('9999');
});

test('a canonical record refresh keeps real assigned-member names even when the add picker excludes them',async()=>{
  const host=document.querySelector('#record-content');
  // A collection row may have labels, while the presence read supplies only IDs.
  host.innerHTML=editor.team(row);expect(host.textContent).toContain('Karim');
  row={...row,tableLabels:undefined,guids:'Karim'};
  transport.mockImplementation(async(id,field,operation)=>operation==='preload'?{contexts:[
    {id:12,field:'team',version:'team-v1',value:{accompagnateur:[7]},options:[]},
    {id:12,field:'transport',version:'transport-v1',value:[],options:[],teamOptions:[{id:7,name:'Karim'}]}
  ]}:{});
  host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  expect(host.querySelector('[data-workspace-team]').textContent).toContain('Karim');
  expect(host.querySelector('[data-workspace-team]').textContent).not.toContain('Accompagnateur #7');
  // Cached identities must never restore an assignment removed by a fresh read.
  row={...row,accompagnateur:[],teamAssignments:{accompagnateur:[]}};editor.repaint([12]);
  expect(host.querySelector('[data-workspace-team]').textContent).toContain('Aucune équipe');
  expect(host.querySelector('[data-workspace-team]').textContent).not.toContain('Karim');
});

test('include-missing-capacity uses the shared switch and updates provider choices in place',async()=>{
  const quoted={id:30,name:'Transport disponible',capacities:[24],capacityQuotes:{24:{amount:2000}},cost:2000};
  const missing={id:31,name:'Transport sans capacité',capacities:[17],capacityQuotes:{17:{amount:1500}},cost:1500};
  transport.mockImplementation(async(id,field)=>({id,field,version:'transport-v1',value:[],options:[quoted,missing],teamOptions:[]}));
  const host=document.querySelector('#record-content');host.innerHTML=editor.resource(row,'transport');host.querySelector('[data-cell-edit]').click();await settle();
  document.querySelector('[data-transport-capacity="24"]').click();
  const toggle=document.querySelector('[data-include-missing-capacity]'),surface=toggle.closest('.crm-edition-cell-popup');
  expect(toggle.matches('input.crm-toggle[role=switch]')).toBe(true);
  expect(document.querySelector('[aria-label="Choisir Transport sans capacité"]')).toBeNull();
  toggle.click();expect(toggle.checked).toBe(true);expect(document.querySelector('[aria-label="Choisir Transport sans capacité"]')).not.toBeNull();
  expect(toggle.closest('.crm-edition-cell-popup')).toBe(surface);toggle.click();expect(toggle.checked).toBe(false);
  expect(document.querySelector('[aria-label="Choisir Transport sans capacité"]')).toBeNull();
});

test('workspace-only context preloads remain bounded to the focused edition across calendar tabs',async()=>{
  const host=document.querySelector('#record-content');
  transport.mockImplementation(async(id,field,operation,input)=>({contexts:input.ids.map(value=>({id:value,field:'team',version:'v1',value:{},options:[]}))}));
  for(const id of [12,13,14]){
    row={...row,id};host.innerHTML=window.PrototypeEditions.render(row);
    await window.PrototypeEditionEditor.enhance(host,row);
  }
  expect(transport.mock.calls.filter(call=>call[2]==='preload').map(call=>call[3].ids)).toEqual([[12],[13],[14]]);
});

test('moving a team member forwards every affected edition to the ownership guard',async()=>{
  transport.mockImplementation(async(id,field,operation)=>operation==='save'?{editions:[row]}:{id,field,version:'team-v1',value:{accompagnateur:[7],accompagnateurReperage:[],contentCreators:[]},teamOptions:[{id:9,name:'Sara'}],options:[{id:9,name:'Sara',roles:['accompagnateur'],busy:[{id:21,label:'Autre départ'}]}]});
  const host=document.querySelector('#record-content');host.innerHTML=editor.team(row);host.querySelector('[data-cell-edit]').click();await settle();
  document.querySelector('[aria-label="Ajouter Sara · Accomp."]').click();await settle();
  expect(guarded).toHaveBeenCalledWith(12,expect.any(Function),{ids:[21]});
  expect(transport).toHaveBeenCalledWith(12,'team','save',expect.objectContaining({user:9,role:'accompagnateur',editionIds:[21],version:'team-v1',confirmed:true}),expect.objectContaining({claims:expect.any(Object)}));
  expect(document.querySelector('.crm-provider-team-dialog')).toBeNull();
});

test('provider draft survives nested team assignment and uses native dispatching switch',async()=>{
  let teamAssigned=false;
  const accommodation={id:12,field:'hebergement',version:'provider-v1',value:[],teamOptions:[],options:[{id:30,name:'Riad réel',cost:'250',pricing:{amount:'250',version:'quote-v1',perPerson:true},maxCapacity:20,canUpdateProvider:false}]};
  transport.mockImplementation(async(id,field,operation)=>{
    if(field==='team'){
      if(operation==='save'){teamAssigned=true;return {editions:[row]};}
      return {id,field,version:'team-v1',value:{accompagnateur:[],accompagnateurReperage:[],contentCreators:[]},options:[{id:9,name:'Sara',roles:['accompagnateur'],busy:[]}],teamOptions:teamAssigned?[{id:9,name:'Sara'}]:[]};
    }
    return {...accommodation,version:teamAssigned?'provider-v2':'provider-v1',teamOptions:teamAssigned?[{id:9,name:'Sara'}]:[]};
  });
  const host=document.querySelector('#record-content');host.innerHTML=editor.resource(row,'hebergement');host.querySelector('[data-cell-edit]').click();await settle();document.querySelector('[aria-label="Choisir Riad réel"]').click();
  const cost=document.querySelector('[name=cost]'),note=document.querySelector('[name=organizerNote]'),form=cost.closest('form');cost.value='275';note.value='Conserver ma note';
  const dispatch=document.querySelector('[name=dispatchingSent]');expect(dispatch.matches('input.crm-toggle[role=switch]')).toBe(true);dispatch.click();
  document.querySelector('.crm-provider-person-add').click();await settle();document.querySelector('[aria-label="Ajouter Sara · Accomp."]').click();await settle();
  expect(form.isConnected).toBe(true);expect(document.querySelector('[name=cost]')).toBe(cost);expect(cost.value).toBe('275');expect(note.value).toBe('Conserver ma note');expect(dispatch.checked).toBe(true);expect(form.textContent).toContain('Sara');
});

test('planning publication is explicit, guarded and restricted to authorized managers',async()=>{
  await window.PrototypeEditionEditor.publish(12);
  expect(window.TriplanConfirm.ask).toHaveBeenCalledWith(expect.objectContaining({title:'Publier le planning à l’équipe ?'}));
  expect(api.publish).toHaveBeenCalledWith(12,true,'planning-v1',{claims:{token:'lease',revision:'r1'}});
  row.teamPlanning.canManage=false;await window.PrototypeEditionEditor.publish(12);expect(api.publish).toHaveBeenCalledTimes(1);
});

test('sale uses the shared native switch and still requires explicit on-sale confirmation',async()=>{
  const host=document.querySelector('#record-content');host.innerHTML=editor.status(row);transport.mockImplementation(async(id,field,operation)=>operation==='save'?{editions:[{...row,statusCategory:'available',saleStatus:'available'}]}:{id,field,value:'unavailable',version:'sale-v1'});
  const toggle=host.querySelector('input.crm-toggle[role=switch]');expect(toggle.checked).toBe(false);toggle.click();await settle();
  expect(window.TriplanConfirm.ask).toHaveBeenCalledWith(expect.objectContaining({title:'Mettre cette édition en vente ?'}));
  expect(transport).toHaveBeenCalledWith(12,'status','save',{value:'available',confirmed:true,version:'sale-v1'},expect.objectContaining({claims:expect.any(Object)}));
  expect(host.querySelector('input.crm-toggle').checked).toBe(true);
});

test('driver lookup is injected and sharing uses the shared switch; creation needs the contact wizard',async()=>{
  const host=document.createElement('div');document.body.append(host);
  const drivers=jest.fn(async()=>({drivers:[{contact_id:41,name:'Chauffeur réel',driver_score:{value:8}}]}));
  const read=window.TriplanProviderLinkControls.mount(host,{providerId:30,type:'transport',loadDrivers:drivers,values:{driverId:41},teamOptions:[{id:7,name:'Karim'}]});await settle();
  expect(drivers).toHaveBeenCalledWith(30);expect(host.textContent).toContain('Chauffeur réel');
  const toggle=host.querySelector('[data-share-driver]');expect(toggle.matches('input.crm-toggle')).toBe(true);toggle.click();expect(read().shareDriver).toBe(true);
  const plus=host.querySelector('.crm-provider-person-add');expect(plus.disabled).toBe(true);expect(plus.getAttribute('aria-label')).toBe('Création de contact non autorisée pour votre compte');
});

test('the + next to Chauffeur creates a driver with the contact wizard and selects it without losing the draft (#641)',async()=>{
  const quoted={id:30,name:'Transport disponible',capacities:[24],capacityQuotes:{24:{amount:2000}},cost:2000};
  transport.mockImplementation(async(id,field)=>({id,field,version:'transport-v1',value:[],options:[quoted],teamOptions:[{id:7,name:'Karim'}]}));
  const open=async()=>{const host=document.querySelector('#record-content');host.innerHTML=editor.resource(row,'transport');host.querySelector('[data-cell-edit]').click();await settle();
    document.querySelector('[data-transport-capacity="24"]').click();document.querySelector('[aria-label="Choisir Transport disponible"]').click();await settle();return document.querySelector('[data-driver-create]');};
  // Without contact creation rights the editor passes no creator.
  expect((await open()).disabled).toBe(true);editor.close({force:true,focus:false});
  window.TriplanNextConfig={creationTypes:{contact:{label:'Contact'}}};
  window.CrmCreate={open:jest.fn(async()=>({id:52,contact:{id:52,label:'Nadia Test'},drivers:[{contact_id:52,name:'Nadia Test'}]}))};
  try{
    window.PrototypeEditionEditor.mount(api,{onSaved:saved,onIdle:jest.fn()});editor=await window.PrototypeEditionEditor.ensure();
    const plus=await open(),cost=document.querySelector('[name=cost]'),section=plus.closest('.crm-provider-person-field');cost.value='2100';
    expect(plus.disabled).toBe(false);expect(plus.getAttribute('aria-label')).toBe('Créer et affecter un chauffeur');
    plus.click();await settle();
    expect(window.CrmCreate.open).toHaveBeenCalledWith('contact',{defaults:{contact_types:['prestataire'],driver_provider_id:30},returnFocus:plus});
    expect(section.querySelector('[data-choice-value]').textContent).toBe('Nadia Test');expect(section.querySelector('[data-share-driver]').disabled).toBe(false);
    expect(document.querySelector('[name=cost]')).toBe(cost);expect(cost.value).toBe('2100');expect(document.activeElement).toBe(plus);
    // An abandoned creation changes nothing; a refusal is shown next to the picker.
    window.CrmCreate.open.mockResolvedValueOnce(null);plus.click();await settle();expect(section.querySelector('[data-choice-value]').textContent).toBe('Nadia Test');
    window.CrmCreate.open.mockRejectedValueOnce(Error('Choisissez un prestataire de transport.'));plus.click();await settle();
    expect(section.querySelector('[data-choice-hint]').textContent).toBe('Choisissez un prestataire de transport.');
  }finally{delete window.CrmCreate;delete window.TriplanNextConfig;}
});


const pricingContext=()=>({version:'pricing-v1',payment_config_mode:'override',payment_methods:['online','transfer'],bank_transfer_mode:'manual_followup',paymentInherited:{methods:['transfer'],bank_transfer_mode:'instant',source:'destination'},paymentEffective:{methods:['online','transfer'],bank_transfer_mode:'manual_followup',source:'edition'},customOptions:[{slug:'hotel',label:'Hôtel',values:['Standard'],inheritedValues:['Standard'],overridden:false},{slug:'repas',label:'Repas',values:['Végétarien'],inheritedValues:['Classique','Végétarien'],overridden:true}],pricing:{price:{override:false,value:null,inherited:900},advance:{override:true,value:0,inherited:300},singleSupplement:{override:true,value:150,inherited:120}}});
async function inlinePricing(context=pricingContext()){
  api.settingsContext.mockResolvedValue(context);api.canEdit=jest.fn(()=>true);api.reconcile=jest.fn(async()=>{});api.confirm=jest.fn(async()=>true);api.saveSettings=jest.fn(async()=>({editions:[{...row,price:1000,differentPrice:true}]}));
  const host=document.querySelector('#record-content');host.innerHTML=window.PrototypeEditions.render(row);await window.PrototypeEditionEditor.enhance(host,row);
  await window.PrototypeEditionEditor.editPricing(row.id);return host.querySelector('form.edition-inline-pricing');
}
const editInput=(form,name,value)=>{const input=form.elements.namedItem(name);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));return input;};
const submitPricing=form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));

test('pricing header actions leave a separate notes editor usable and cancel only pricing',async()=>{
  const form=await inlinePricing();editInput(form,'price','1234');
  const section=form.closest('[data-edition-block]');
  expect(section.querySelector('.card-heading [data-pricing-save]').getAttribute('form')).toBe(form.id);
  expect(form.querySelector('[data-pricing-cancel]')).toBeNull();
  const notes=document.querySelector('[data-workspace-scalar="notes"]');notes.querySelector('[data-cell-edit]').click();await settle();
  expect(editor.isEditing()).toBe(true);expect(document.querySelector('form.edition-inline-pricing')).toBe(form);expect(form.elements.price.value).toBe('1234');
  section.querySelector('[data-pricing-cancel]').click();
  expect(document.querySelector('form.edition-inline-pricing')).toBeNull();expect(editor.isEditing()).toBe(true);
  expect(transport.mock.calls.some(call=>call[2]==='save')).toBe(false);
});

test('header switch visibility follows server lifecycle rather than a browser interpretation of trip dates',()=>{
  const host=document.querySelector('#record-content');
  for(const variant of [{isPast:true,statusCategory:'canceled'},{isPast:false,statusCategory:'ended'},{isPast:false,lifecycle_status:'ended'}]){
    host.innerHTML=window.PrototypeEditions.render({...row,...variant});expect(host.querySelector('[data-edition-sale]')).toBeNull();expect(host.querySelector('[data-edition-featured]')).toBeNull();
  }
  host.innerHTML=window.PrototypeEditions.render({...row,date:'2020-01-01',end:'2020-01-03',isPast:false,statusCategory:'current'});
  expect(host.querySelector('[data-edition-sale]').disabled).toBe(true);expect(host.querySelector('[data-edition-featured]')).not.toBeNull();
  const switches=host.querySelector('.workspace-overview[data-resize-group] > .workspace-header-toggles');
  expect(switches.querySelectorAll('.workspace-header-toggle')).toHaveLength(2);
  expect(switches.querySelector('[data-edition-sale]')).toBe(host.querySelector('[data-edition-sale]'));
  expect(switches.querySelector('[data-edition-featured]')).toBe(host.querySelector('[data-edition-featured]'));
});

test('inline pricing shows effective amounts and saves overrides, explicit zero and inheritance atomically',async()=>{
  const form=await inlinePricing(),host=document.querySelector('#record-content'),section=form.closest('[data-edition-block]');
  expect(document.querySelector('dialog')).toBeNull();expect(form.elements.price.value).toBe('900');expect(form.elements.advance.value).toBe('0');expect(form.querySelector('[data-price-origin="price"]').textContent).toBe('Hérité');
  expect(form.querySelector('[name="price_override"]')).toBeNull();expect(window.PrototypeEditionEditor.hasDraft()).toBe(false);
  editInput(form,'price','0');expect(form.querySelector('[data-price-origin="price"]').textContent).toBe('Personnalisé');form.querySelector('[data-inherit-reset="singleSupplement"]').click();
  expect(form.elements.singleSupplement.value).toBe('120');expect(form.querySelector('[data-price-origin="singleSupplement"]').textContent).toBe('Hérité');
  submitPricing(form);await settle();
  expect(api.saveSettings).toHaveBeenCalledWith(12,{pricing:{price:{override:true,value:0},advance:{override:true,value:0},singleSupplement:{override:false,value:null}},payment_config_mode:'override',payment_methods:['online','transfer'],bank_transfer_mode:'manual_followup',custom_option_values:{hotel:[],repas:['Végétarien']}},{version:'pricing-v1',claims:{token:'lease',revision:'r1'}});
  expect(host.querySelector('[data-edition-block="pricing"]')).toBe(section);expect(host.querySelector('form.edition-inline-pricing')).toBeNull();expect(window.PrototypeEditionEditor.hasDraft()).toBe(false);expect(window.PrototypeEditionEditor.isEditing()).toBe(false);
});

test('inherited payment values remain visible and actual choice changes create an override without a mode selector',async()=>{
  const inherited={methods:['transfer'],bank_transfer_mode:'manual_followup',source:'global'};
  const form=await inlinePricing({...pricingContext(),payment_config_mode:'inherit',payment_methods:[],bank_transfer_mode:'instant',paymentInherited:inherited,paymentEffective:inherited});
  const online=form.querySelector('[name="payment_methods"][value="online"]'),transfer=form.querySelector('[name="payment_methods"][value="transfer"]'),reset=form.querySelector('[data-inherit-reset="payment"]');
  expect(form.querySelector('[name="payment_config_mode"]')).toBeNull();
  expect(form.querySelector('[data-payment-methods]').hidden).toBe(false);expect(online.checked).toBe(false);expect(transfer.checked).toBe(true);
  expect(form.elements.bank_transfer_mode.value).toBe('manual_followup');expect(form.querySelector('[data-payment-origin]').textContent).toBe('Hérité');expect(reset.hidden).toBe(true);
  online.click();expect(form.querySelector('[data-payment-origin]').textContent).toBe('Personnalisé');expect(reset.hidden).toBe(false);expect(window.PrototypeEditionEditor.hasDraft()).toBe(true);
  reset.click();expect(online.checked).toBe(false);expect(transfer.checked).toBe(true);expect(form.elements.bank_transfer_mode.value).toBe('manual_followup');expect(window.PrototypeEditionEditor.hasDraft()).toBe(false);
  editInput(form,'bank_transfer_mode','instant');expect(form.querySelector('[data-payment-origin]').textContent).toBe('Personnalisé');
  submitPricing(form);await settle();expect(api.saveSettings.mock.calls[0][1]).toMatchObject({payment_config_mode:'override',payment_methods:['transfer'],bank_transfer_mode:'instant'});
});

test('resetting a payment override saves true inheritance and missing inherited data never creates fake choices',async()=>{
  const form=await inlinePricing();form.querySelector('[data-inherit-reset="payment"]').click();
  expect(form.querySelector('[name="payment_methods"][value="online"]').checked).toBe(false);expect(form.elements.bank_transfer_mode.value).toBe('instant');
  submitPricing(form);await settle();expect(api.saveSettings.mock.calls[0][1]).toMatchObject({payment_config_mode:'inherit',payment_methods:['transfer'],bank_transfer_mode:'instant'});
  const context=pricingContext();delete context.paymentInherited;api.settingsContext.mockResolvedValue(context);await window.PrototypeEditionEditor.editPricing(row.id);
  expect(document.querySelector('form.edition-inline-pricing')).toBeNull();expect(document.querySelector('[data-edition-pricing-content] [role="alert"]').textContent).toContain('moyens de paiement');
});

test('clearing the last payment method reports validation without silently saving a different method',async()=>{
  const form=await inlinePricing();form.querySelectorAll('[name="payment_methods"]').forEach(input=>input.click());
  submitPricing(form);await settle();expect(api.saveSettings).not.toHaveBeenCalled();
  expect(form.querySelector('[data-pricing-error]').textContent).toBe('Sélectionnez au moins un moyen de paiement.');
  expect(document.activeElement).toBe(form.querySelector('[name="payment_methods"]'));
});

test('inline cancel restores the original section nodes and reset-to-inherit clears a draft without writing',async()=>{
  const form=await inlinePricing(),host=document.querySelector('#record-content'),section=form.closest('[data-edition-block]'),pen=section.querySelector('[data-action="edition-pricing"]');
  editInput(form,'price','1100');expect(window.PrototypeEditionEditor.hasDraft()).toBe(true);form.querySelector('[data-inherit-reset="price"]').click();
  expect(form.elements.price.value).toBe('900');expect(window.PrototypeEditionEditor.hasDraft()).toBe(false);editInput(form,'price','1200');
  document.querySelector('[data-pricing-cancel]').click();expect(host.querySelector('[data-edition-block="pricing"]')).toBe(section);expect(document.activeElement).toBe(pen);expect(host.querySelector('[data-workspace-price="price"]').textContent).toContain('900');expect(api.saveSettings).not.toHaveBeenCalled();expect(window.PrototypeEditionEditor.isEditing()).toBe(false);
});

test('ownership changes lock inline fields without replacing the focused draft and recovery keeps guarded writes',async()=>{
  const form=await inlinePricing(),input=editInput(form,'price','1234');input.focus();api.canEdit.mockReturnValue(false);window.PrototypeEditionEditor.sync();
  expect(input.disabled).toBe(true);expect(form.querySelector('[data-pricing-readonly]').hidden).toBe(false);expect(document.querySelector('[name="price"]')).toBe(input);expect(input.value).toBe('1234');submitPricing(form);await settle();expect(api.saveSettings).not.toHaveBeenCalled();
  api.canEdit.mockReturnValue(true);window.PrototypeEditionEditor.sync();expect(input.disabled).toBe(false);expect(input.value).toBe('1234');
  guarded.mockRejectedValueOnce(Object.assign(Error('Version différente'),{status:409}));submitPricing(form);await settle();expect(api.saveSettings).not.toHaveBeenCalled();expect(form.querySelector('[role=alert]').textContent).toContain('Version différente');expect(document.querySelector('[data-pricing-save]').disabled).toBe(true);expect(input.value).toBe('1234');
});

test('uncertain inline save preserves its draft and blocks duplicate writes until explicit versioned reread',async()=>{
  let form=await inlinePricing();editInput(form,'price','1000');api.saveSettings.mockRejectedValueOnce(Object.assign(Error('Réponse perdue'),{saved:true,uncertain:true}));submitPricing(form);await settle();
  expect(window.PrototypeEditionEditor.hasDraft()).toBe(true);expect(form.elements.price.value).toBe('1000');expect(document.querySelector('[data-pricing-save]').disabled).toBe(true);submitPricing(form);await settle();expect(api.saveSettings).toHaveBeenCalledTimes(1);
  api.confirm.mockResolvedValueOnce(false);form.querySelector('[data-pricing-reload]').click();await settle();expect(api.reconcile).not.toHaveBeenCalled();expect(form.elements.price.value).toBe('1000');
  api.settingsContext.mockResolvedValue({...pricingContext(),version:'pricing-v2'});form.querySelector('[data-pricing-reload]').click();await settle();form=document.querySelector('form.edition-inline-pricing');
  expect(api.reconcile).toHaveBeenCalledWith(12);expect(form.elements.price.value).toBe('900');editInput(form,'price','1050');submitPricing(form);await settle();expect(api.saveSettings.mock.calls[1][2].version).toBe('pricing-v2');
});

test('pending inline saves cannot close or double-submit and a late initial read cannot resurrect a cancelled form',async()=>{
  let form=await inlinePricing();editInput(form,'price','1000');let resolve;api.saveSettings.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));submitPricing(form);
  expect(window.PrototypeEditionEditor.hasPending()).toBe(true);expect(window.PrototypeEditionEditor.close()).toBe(false);submitPricing(form);expect(api.saveSettings).toHaveBeenCalledTimes(1);
  resolve({editions:[row]});await settle();expect(window.PrototypeEditionEditor.hasPending()).toBe(false);
  api.settingsContext.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));const opening=window.PrototypeEditionEditor.editPricing(12);await settle();expect(document.querySelector('.edition-settings-loading')).not.toBeNull();
  expect(window.PrototypeEditionEditor.close()).toBe(true);resolve(pricingContext());await opening;expect(document.querySelector('form.edition-inline-pricing')).toBeNull();expect(window.PrototypeEditionEditor.isEditing()).toBe(false);
});

test('incomplete pricing context and read failures remain local and retry does not create fabricated defaults',async()=>{
  const form=await inlinePricing();document.querySelector('[data-pricing-cancel]').click();api.settingsContext.mockResolvedValueOnce({version:'broken'});await window.PrototypeEditionEditor.editPricing(12);
  expect(document.querySelector('form.edition-inline-pricing')).toBeNull();expect(document.querySelector('[data-edition-pricing-content] [role=alert]').textContent).toContain('incomplets');
  document.querySelector('[data-pricing-retry]').click();await settle();expect(document.querySelector('form.edition-inline-pricing').elements.price.value).toBe('900');expect(api.saveSettings).not.toHaveBeenCalled();
});

test('transport links show and edit what was already paid, with the server balance (#511)',async()=>{
  const line={index:0,ID:30,name:'Bus réel',capacity:17,cost:2500,status:'Traité',paid:1000,balance:{paid:1000,remaining:1500,overpaid:0}};
  row={...row,transports:[line]};
  transport.mockImplementation(async(id,field,operation)=>operation==='save'?{editions:[row]}:{id,field,version:'transport-v1',value:[line],teamOptions:[],options:[]});
  const host=document.querySelector('#record-content');host.innerHTML=editor.resource(row,'transport');
  expect(host.textContent).toMatch(/2[\s.]500 MAD · Reste 1[\s.]500 MAD/);
  host.querySelector('[data-resource-edit]').click();await settle();
  const paid=document.querySelector('[name=paid]'),balance=document.querySelector('[data-transport-balance]');
  expect(paid.closest('label').textContent).toBe('Déjà payé (MAD)');expect(paid.value).toBe('1000');
  expect(balance.textContent).toMatch(/^Reste à payer : 1[\s.]500 MAD$/);
  paid.value='2500';paid.dispatchEvent(new Event('input',{bubbles:true}));expect(balance.textContent).toBe('Reste recalculé à l’enregistrement');
  paid.closest('form').requestSubmit();await settle();
  expect(guarded).toHaveBeenCalled();
  expect(transport).toHaveBeenCalledWith(12,'transport','save',expect.objectContaining({action:'update',index:0,cost:'2500',paid:'2500'}),expect.anything());
});
