// Provider directory (#645): transport model, record, section editors and the classic Prestataires columns.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const product=(id,name,group)=>({id,name,group});
const record=extra=>({id:8101,name:'Test &amp; Transport',type:'transport',typeLabel:'Transport',status:'publish',active:true,city:'Marrakech',email:'atlas@example.test',phone:'+212 600 000 101',invoice:true,
  notes:'',score:{value:8.4,editions:5,responses:31},commentsCount:2,convention:'<p onclick="x()">Paiement <script>alert(1)</script>à 30 jours</p>',
  contacts:[{id:3201,role:'Chauffeur',name:'Hassan',email:'',phone:'+212600003201',driverScore:{value:9.1,editions:4,responses:22}}],
  files:[{id:9101,name:'Convention.pdf',size:248000,url:'/wp-admin/admin-post.php?action=triplan_prestataire_file&id=9101'},{id:9102,name:'Script.pdf',size:10,url:'javascript:alert(1)'}],
  applicability:{mode:'selected',targets:[product('destination:10','Agafay','Destinations'),product('activity:4001','Parapente','Activités')],exclusions:[]},
  pricing:{type:'product',perPerson:false,fixed:'',default:'',approximate:'',maxCapacity:'',capacities:[17,20],conditions:[],products:[],
    capacityPrices:[{...product('destination:10','Agafay','Destinations'),prices:[{capacity:17,price:'5100'},{capacity:20,price:''},{capacity:30,price:'0'}]}]},
  company:{enabled:true,legalName:'Atlas SARL',ice:'0001',address:'12 rue\nMarrakech',rib:'',bank:'',rc:'',taxId:'',cnss:''},
  canEdit:true,canManage:true,canTrash:true,version:'fingerprint-v1',revisions:{8101:3},...extra});

describe('provider data',()=>{
  let api,fetchMock;
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal',presenceNonce:'presence'};window.eval(read('provider-data.js'));api=window.TriplanNextProviders;});
  afterEach(()=>{delete window.TriplanNextProviders;delete window.TriplanNextConfig;});
  test('reads one provider: unset amounts stay distinct from 0 and only its own revision is kept',async()=>{
    fetchMock.mockResolvedValue(response({provider:record({pricing:{...record().pricing,type:'other',fixed:'0',default:''}})}));
    const value=await api.provider(8101);
    expect(value).toMatchObject({id:8101,invoice:true,revisions:{8101:3},canTrash:true,pricing:{type:'fixed',fixed:0,default:null,maxCapacity:null,capacities:[17,20]}});
    expect(value.pricing.capacityPrices[0].prices.map(cell=>cell.price)).toEqual([5100,null,0]);
    expect(value.applicability.targets.map(row=>row.id)).toEqual(['destination:10','activity:4001']);
    expect(value.company).toMatchObject({enabled:true,legalName:'Atlas SARL',rib:''});
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_provider',nonce:'normal',operation:'read',id:'8101'});
  });
  test('the list uses the collection action and errors keep their status',async()=>{
    fetchMock.mockResolvedValueOnce(response({rows:[],total:0,types:[]}));await api.list();
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_provider_collection',nonce:'normal',operation:'list'});
    fetchMock.mockResolvedValueOnce(response({message:'Accès aux prestataires refusé.',code:'provider_error'},403));
    await expect(api.provider(8101)).rejects.toMatchObject({status:403,message:'Accès aux prestataires refusé.'});
  });
  test('invalid or unversioned records fail closed and a foreign endpoint is never called',async()=>{
    for(const value of [null,{},record({id:0}),record({version:''}),record({revisions:{}}),record({contacts:[{id:0}]})])expect(()=>api.model(value)).toThrow();
    window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(api.list()).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('provider record',()=>{
  beforeEach(()=>{window.eval(read('provider-data.js'));window.eval(read('providers.js'));});
  const render=extra=>{document.body.innerHTML=window.PrototypeProviders.render(window.TriplanNextProviders.model(record(extra)));return document.body;};
  test('shows the classic dossier sections in order with the header, overview and linked contacts',()=>{
    const host=render();
    expect([...host.querySelectorAll('[data-provider-block]')].map(node=>node.querySelector('h3')?.textContent??node.dataset.commentsTitle)).toEqual(['Informations générales','Applicabilité','Tarifs et facturation','Convention','Contacts liés','Commentaires de l’équipe']);
    expect(host.querySelector('[data-provider-block="comments"]').hasAttribute('data-provider-comments')).toBe(true);expect(host.querySelector('[data-next-comments]')).toBeNull();
    expect(host.querySelector('#record-name').textContent).toBe('Test &amp; Transport');
    expect(host.querySelector('.identity-name .badge').textContent).toBe('Transport');expect(host.querySelector('.identity-name .badge.neutral')).toBeNull();
    expect([...host.querySelectorAll('.workspace-overview strong')].map(node=>node.textContent)).toEqual(['8,4 / 10','1','2']);
    expect(host.querySelector('[data-provider-contact="3201"]').textContent).toBe('Hassan');
    expect(host.querySelector('[data-provider-block="contacts"]').textContent).toContain('9,1 / 10');
    expect(host.querySelector('[data-record-copy-id="8101"]')).not.toBeNull();
  });
  test('transport capacities and per-capacity prices keep NA for a price to enter and 0 as 0',()=>{
    const host=render(),pricing=host.querySelector('[data-provider-block="pricing"]'),rows=[...pricing.querySelectorAll('tbody tr')].map(row=>row.textContent);
    expect(pricing.textContent).toContain('17 places · 20 places');
    expect(rows[0]).toMatch(/Agafay17 places5\D?100 MAD/);expect(rows[1]).toContain('NA');expect(rows[2]).toContain('0 MAD');
    expect(pricing.textContent).toContain('Fournit des factures');expect(pricing.textContent).toContain('Atlas SARL');
    expect(pricing.querySelector('.provider-multiline').textContent).toBe('12 rue\nMarrakech');
  });
  test('a transporteur keeps its activity prices; destination prices stay in the capacity table',()=>{
    const pricing=record().pricing,host=render({pricing:{...pricing,products:[{...product('activity:4001','Parapente','Activités'),price:'350.50'},{...product('destination:10','Agafay','Destinations'),price:'5500'}]}});
    const block=host.querySelector('[data-provider-block="pricing"]'),tables=[...block.querySelectorAll('table')];
    expect(tables).toHaveLength(2);expect(tables[0].closest('[aria-label]').getAttribute('aria-label')).toBe('Tarifs par produit');
    expect([...tables[0].querySelectorAll('tbody tr')].map(row=>row.textContent)).toEqual(['ParapenteActivités350,50 MAD']);
    expect(block.textContent).not.toMatch(/5\D?500 MAD/);
    // Without activity prices, a transporteur shows no empty product table.
    expect(render().querySelector('[data-provider-block="pricing"] [aria-label="Tarifs par produit"]')).toBeNull();
  });
  test('applicable everywhere lists its exclusions; a conditional price shows its default and conditions',()=>{
    const host=render({type:'hebergement',typeLabel:'Hébergement',applicability:{mode:'all',targets:[],exclusions:[product('activity:4001','Parapente','Activités')]},
      pricing:{type:'conditional',perPerson:true,default:'450',approximate:'500',maxCapacity:'40',capacities:[],products:[],capacityPrices:[],conditions:[{condition:'Week-end',price:'520'},{condition:'Groupe',price:'0'}]},company:{enabled:false}});
    const rules=host.querySelector('[data-provider-block="applicability"]').textContent,pricing=host.querySelector('[data-provider-block="pricing"]').textContent;
    expect(rules).toContain('Applicable partout');expect(rules).toContain('Sauf');expect(rules).toContain('Parapente');expect(pricing).toContain('40 places');
    expect(pricing).toContain('Conditionnel');expect(pricing).toContain('MAD par personne');expect(pricing).toContain('450 MAD');expect(pricing).toContain('500 MAD');
    expect(pricing).toContain('Week-end');expect(pricing).not.toContain('Entreprise');
  });
  test('rich text and files stay readable but never executable; legacy notes stay apart from the comment count',()=>{
    const host=render({notes:'<p>Ancienne <img src=x onerror=alert(1)>note</p>',active:false,score:{value:null},contacts:[],commentsCount:0});
    expect(host.querySelector('script')).toBeNull();expect(host.querySelector('[onclick],[onerror]')).toBeNull();
    expect(host.querySelector('[data-provider-block="convention"] .destination-rich-read').textContent).toContain('Paiement à 30 jours');
    const links=[...host.querySelectorAll('.provider-files li')];expect(links[0].querySelector('a').getAttribute('href')).toContain('triplan_prestataire_file');expect(links[0].textContent).toContain('242 Ko');
    expect(links[1].querySelector('a')).toBeNull();
    expect(host.querySelector('.identity-name .badge.neutral').textContent).toBe('Inactif');expect(host.querySelector('[data-provider-block="identity"]').textContent).toContain('Pas encore évalué');
    expect(host.querySelector('.provider-comment-count').textContent).toBe('Aucun commentaire.');expect(host.querySelector('[data-provider-block="notes"]').textContent).toContain('Ancienne note');
    expect(host.querySelector('[data-provider-block="contacts"]').textContent).toBe('Contacts liésAucun contact lié');
    expect(render().querySelector('[data-provider-block="notes"]')).toBeNull();
  });
});

describe('provider section saves',()=>{
  let api,fetchMock;
  const claims={8101:{token:'provider-claim-token-0001',revision:3}};
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal'};window.eval(read('provider-data.js'));api=window.TriplanNextProviders;});
  afterEach(()=>{delete window.TriplanNextProviders;delete window.TriplanNextConfig;});
  test('a section posts its patch with the dossier version and only this provider claim',async()=>{
    fetchMock.mockResolvedValue(response({provider:record({name:'Atlas'})}));
    const value=await api.saveSection(8101,'identity',{name:'Atlas'},{version:'fingerprint-v1',claims:{...claims,9:{token:'other',revision:1}}});
    expect(value.name).toBe('Atlas');
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_provider',nonce:'normal',operation:'save',id:'8101',section:'identity',patch:'{"name":"Atlas"}',version:'fingerprint-v1',_crm_presence:JSON.stringify(claims)});
  });
  test('attachments travel as multipart convention_files[]; a lost answer stays uncertain',async()=>{
    fetchMock.mockResolvedValueOnce(response({provider:record()}));
    const file=new File(['%PDF'],'Convention 2027.pdf',{type:'application/pdf'});
    await api.saveSection(8101,'convention',{},{version:'fingerprint-v1',claims,files:[file]});
    const body=fetchMock.mock.calls[0][1].body;expect(body).toBeInstanceOf(FormData);expect(body.getAll('convention_files[]').map(item=>item.name)).toEqual(['Convention 2027.pdf']);expect(body.get('patch')).toBe('{}');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(api.saveSection(8101,'identity',{name:'X'},{version:'fingerprint-v1',claims})).rejects.toMatchObject({uncertain:true,saved:true,message:'Enregistrement non confirmé. Relisez le prestataire avant de réessayer.'});
    fetchMock.mockResolvedValueOnce(response({message:'Saisissez une adresse e-mail valide.',code:'provider_error'},422));
    await expect(api.saveSection(8101,'identity',{email:'x'},{version:'fingerprint-v1',claims})).rejects.not.toMatchObject({uncertain:true});
    await expect(api.saveSection(8101,'identity',{name:'X'},{version:'fingerprint-v1',claims:{}})).rejects.toMatchObject({status:409});expect(fetchMock).toHaveBeenCalledTimes(3);
  });
  test('contact search uses the classic prestataire_search_contacts action',async()=>{
    fetchMock.mockResolvedValue(response({contacts:[{contact_id:3301,name:'Test — Karim',email:'k@example.test',phone:'+212600003301'}]}));
    expect(await api.searchContacts('kar')).toEqual([{id:3301,name:'Test — Karim',email:'k@example.test',phone:'+212600003301'}]);
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'prestataire_search_contacts',nonce:'normal',q:'kar'});
  });
});

describe('provider record editing',()=>{
  let host,controller,callbacks,data,comments;
  const types=[{value:'transport',label:'Transport'},{value:'guide',label:'Guide'}];
  // The stored rules and prices as CrmNextProviders::read() hands them to the classic editors.
  const edit={applicability:{mode:'selected',targets:['activity:4001','destination:10'],exclusions:[]},
    pricing:{type:'product',perPerson:false,fixed:'',default:'',approximate:'',maxCapacity:'',capacities:[17,20],conditions:[],products:{'activity:4001':'350.50'},
      capacityPrices:{'destination:10':{17:'5100',20:'',30:'0'}},destinationDefaults:{'destination:10':{capacity:17}}}};
  const model=extra=>window.TriplanNextProviders.model(record({choices:{types,places:['Marrakech','Agafay'],roles:['Chauffeur','Gérant']},edit,...extra}));
  let rules,applicabilityChange,editable,session;
  beforeEach(()=>{
    window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal',phoneCountries:[{code:'+212',country:'Maroc'},{code:'+33',country:'France'}]};
    for(const name of ['provider-data.js','providers.js','user-phone.js','vendor/prestataire-pricing.js','provider-editor.js'])window.eval(read(name));
    // The classic applicability editor is a DataTables view; its contract here is get()/destroy() and onChange.
    rules=JSON.parse(JSON.stringify(edit.applicability));applicabilityChange=null;editable=true;session={busy:false,error:''};
    window.TriplanApplicability={provider:jest.fn((_root,options)=>{applicabilityChange=options.onChange;return {get:()=>JSON.parse(JSON.stringify(rules)),destroy:jest.fn()};})};
    window.structuredClone=value=>JSON.parse(JSON.stringify(value));
    comments={hasDraft:jest.fn(()=>false),busy:jest.fn(()=>false),refresh:jest.fn(async()=>{}),destroy:jest.fn(()=>true),count:2,loaded:true};
    window.TriplanNextComments={mount:jest.fn(()=>comments)};
    data={catalog:jest.fn(async()=>({rows:[product('destination:10','Agafay','Destinations'),product('activity:4001','Parapente','Activités'),product('teambuilding','Team building','Autre')]})),
      provider:jest.fn(async()=>model()),saveSection:jest.fn(async(_id,_section,patch)=>model({...patch,version:'fingerprint-v2'})),searchContacts:jest.fn(async()=>[{id:3301,name:'Test — Karim',email:'',phone:'+212600003301'},{id:3201,name:'Hassan',email:'',phone:''}])};
    callbacks={data,guardedAction:jest.fn(async(_id,run)=>run({8101:{token:'provider-claim-token-0001',revision:3}})),onSaved:jest.fn(),notify:jest.fn(),confirm:jest.fn(async()=>true),reconcile:jest.fn(async()=>{}),canEdit:()=>editable,getSession:()=>session,onChange:jest.fn()};
    document.body.innerHTML=window.PrototypeProviders.render(model());host=document.querySelector('.provider-workspace');
    controller=window.PrototypeProviders.mount(host,model(),callbacks);
  });
  afterEach(()=>{controller?.destroy();for(const name of ['TriplanNextProviders','PrototypeProviders','TriplanProviderEditor','TriplanNextUserPhone','TriplanNextComments','TriplanNextConfig','CrmCreate','TriplanApplicability','TriplanPrestatairePricing'])delete window[name];});
  const open=async key=>{host.querySelector('[data-provider-edit="'+key+'"]').click();await flush();return host.querySelector('[data-provider-section="'+key+'"]');};
  const submit=async section=>{section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  const set=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}));};
  test('every section has a pen; a read-only record shows none',()=>{
    expect([...host.querySelectorAll('[data-provider-edit]')].map(node=>node.dataset.providerEdit)).toEqual(['identity','applicability','pricing','convention','contacts']);
    document.body.innerHTML=window.PrototypeProviders.render({...model(),readOnly:true});expect(document.querySelector('[data-provider-edit]')).toBeNull();
    document.body.innerHTML=window.PrototypeProviders.render(model({canEdit:false}));expect(document.querySelector('[data-provider-edit]')).toBeNull();
  });
  test('the team thread mounts once with the provider kind and counts as a draft and as busy',()=>{
    expect(window.TriplanNextComments.mount).toHaveBeenCalledWith(host.querySelector('[data-provider-comments]'),expect.objectContaining({id:8101}),expect.objectContaining({kind:'provider'}));
    expect(controller.hasDraft()).toBe(false);comments.hasDraft.mockReturnValue(true);expect(controller.hasDraft()).toBe(true);
    comments.busy.mockReturnValue(true);expect(controller.busy()).toBe(true);expect(controller.destroy()).toBe(false);comments.busy.mockReturnValue(false);
    controller.sync(model({commentsCount:2}));expect(window.TriplanNextComments.mount).toHaveBeenCalledTimes(1);
    void controller.refresh();expect(comments.refresh).toHaveBeenCalled();
  });
  test('identity saves only the changed fields; an untouched legacy phone is kept as stored',async()=>{
    controller.destroy();document.body.innerHTML=window.PrototypeProviders.render(model({phone:'0600 000 101'}));host=document.querySelector('.provider-workspace');controller=window.PrototypeProviders.mount(host,model({phone:'0600 000 101'}),callbacks);
    const section=await open('identity');
    expect([...section.querySelectorAll('[name=type] option')].map(option=>option.value)).toEqual(['','transport','guide']);expect(section.querySelector('[name=city]').getAttribute('list')).toBeTruthy();
    set(section.querySelector('[name=name]'),'Atlas Transport');await submit(section);
    expect(data.saveSection).toHaveBeenCalledWith(8101,'identity',{name:'Atlas Transport'},{version:'fingerprint-v1',claims:{8101:{token:'provider-claim-token-0001',revision:3}},files:[]});
    expect(section.querySelector('form')).toBeNull();expect(section.textContent).toContain('Atlas Transport');expect(callbacks.notify).toHaveBeenCalledWith('Prestataire enregistré.','success');
  });
  test('a changed phone is sent in international form; an invalid one blocks the save',async()=>{
    const section=await open('identity'),number=section.querySelector('[data-user-phone-number]');
    set(number,'12');await submit(section);expect(data.saveSection).not.toHaveBeenCalled();expect(number.validationMessage).toContain('indicatif');
    set(number,'0661234567');await submit(section);
    expect(data.saveSection.mock.calls[0][2]).toEqual({phone:'+212661234567'});
  });
  test('a lost save answer keeps the draft and asks for a re-read; Relire reconciles first',async()=>{
    data.saveSection.mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé. Relisez le prestataire avant de réessayer.'),{uncertain:true,saved:true}));
    const section=await open('identity');set(section.querySelector('[name=name]'),'Atlas 2');await submit(section);
    expect(section.querySelector('[data-provider-error]').hidden).toBe(false);expect(section.querySelector('[data-provider-save]').disabled).toBe(true);expect(host.querySelector('[data-provider-edit="contacts"]').disabled).toBe(true);
    section.querySelector('[data-provider-retry]').click();await flush();
    expect(callbacks.reconcile).toHaveBeenCalledWith(8101);expect(data.provider).toHaveBeenCalledWith(8101);expect(section.querySelector('[data-provider-save]').disabled).toBe(false);
  });
  test('a record changed elsewhere marks the open section in conflict and keeps the draft',async()=>{
    const section=await open('identity');set(section.querySelector('[name=name]'),'Mon brouillon');
    controller.sync(model({name:'Changé ailleurs',version:'fingerprint-v9'}));
    expect(section.querySelector('[data-provider-error] span').textContent).toContain('Cette section a changé');expect(section.querySelector('[name=name]').value).toBe('Mon brouillon');expect(section.querySelector('[data-provider-save]').disabled).toBe(true);
    // Another section's change leaves an untouched section's draft valid.
    controller.destroy();document.body.innerHTML=window.PrototypeProviders.render(model());host=document.querySelector('.provider-workspace');controller=window.PrototypeProviders.mount(host,model(),callbacks);
    const contacts=await open('contacts');controller.sync(model({name:'Changé ailleurs',version:'fingerprint-v9'}));
    expect(contacts.querySelector('[data-provider-error]').hidden).toBe(true);expect(host.querySelector('[data-provider-section="identity"]').textContent).toContain('Changé ailleurs');
  });
  test('convention: removing a saved file asks first; new files wait for the save and keep the 10-file limit',async()=>{
    const section=await open('convention'),editorError=()=>section.querySelector('[data-provider-error] span').textContent;
    expect(section.querySelector('[data-provider-file-count]').textContent).toBe('2 / 10');
    section.querySelector('[data-provider-action="remove-file"][data-index="1"]').click();await flush();
    expect(callbacks.confirm).toHaveBeenCalledWith('Retirer « Script.pdf » ?',expect.any(String));
    const input=section.querySelector('[data-provider-upload]'),pdf=new File(['%PDF'],'Avenant.pdf',{type:'application/pdf'});
    Object.defineProperty(input,'files',{configurable:true,value:[pdf]});input.dispatchEvent(new Event('change',{bubbles:true}));
    expect(section.querySelector('[data-provider-files]').textContent).toContain('À enregistrer');
    Object.defineProperty(input,'files',{configurable:true,value:Array.from({length:9},(_,index)=>new File(['x'],'f'+index+'.pdf'))});input.dispatchEvent(new Event('change',{bubbles:true}));
    expect(editorError()).toBe('10 fichiers maximum, de 1 octet à 10 Mo chacun.');
    await submit(section);
    expect(data.saveSection).toHaveBeenCalledWith(8101,'convention',{file_ids:[9101]},expect.objectContaining({files:[pdf]}));
  });
  test('contacts: search from 2 characters, link once with a required role, unlink',async()=>{
    window.TriplanNextConfig.creationTypes={contact:{label:'Contact'}};window.CrmCreate={open:jest.fn(async()=>({id:3401,contact:{identity:{first_name:'Test',last_name:'Nadia',country_code:'+212',phone:'600003401',email:''}}}))};
    const section=await open('contacts'),search=section.querySelector('[data-provider-contact-search]');
    search.value='k';search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await flush();
    expect(data.searchContacts).not.toHaveBeenCalled();expect(section.querySelector('[data-provider-search-status]').textContent).toBe('Saisissez au moins 2 caractères.');
    search.value='kar';search.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await flush();
    expect(data.searchContacts).toHaveBeenCalledWith('kar');
    const results=[...section.querySelectorAll('[data-provider-action="link"]')];expect(results[1].disabled).toBe(true);
    results[0].click();await flush();
    const row=section.querySelector('[data-contact-id="3301"]');expect(document.activeElement).toBe(row.querySelector('[name=role]'));
    await submit(section);expect(data.saveSection).not.toHaveBeenCalled();
    set(row.querySelector('[name=role]'),'  Guide   local ');
    section.querySelector('[data-contact-id="3201"] [data-provider-action="unlink"]').click();await flush();
    section.querySelector('[data-provider-action="create-contact"]').click();await flush();
    expect(window.CrmCreate.open).toHaveBeenCalledWith('contact',expect.objectContaining({defaults:{contact_types:['prestataire']}}));
    set(section.querySelector('[data-contact-id="3401"] [name=role]'),'Gérant');
    await submit(section);
    expect(data.saveSection).toHaveBeenCalledWith(8101,'contacts',{contacts:[{contact_id:3301,title:'Guide local'},{contact_id:3401,title:'Gérant'}]},expect.any(Object));
  });
  test('pricing: an unchanged close saves nothing; a change sends the classic pricing as stored, plus the changed invoice',async()=>{
    data.saveSection.mockImplementation(async()=>model({version:'fingerprint-v2'}));
    let section=await open('pricing');await flush();
    expect(section.querySelector('[data-capacity-list]').textContent).toContain('17');expect(section.querySelector('[name=invoice]').checked).toBe(true);
    await submit(section);expect(data.saveSection).not.toHaveBeenCalled();expect(section.querySelector('form')).toBeNull();
    section=await open('pricing');await flush();
    section.querySelector('[data-capacity-input]').value='25';section.querySelector('[data-capacity-add]').click();
    const invoice=section.querySelector('[name=invoice]');invoice.checked=false;invoice.dispatchEvent(new Event('change',{bubbles:true}));
    await submit(section);
    const [id,key,patch]=data.saveSection.mock.calls[0];
    expect([id,key,Object.keys(patch).sort()]).toEqual([8101,'pricing',['invoice','pricing']]);expect(patch.invoice).toBe(false);
    // Untouched prices, the activity price with its cents and the destination defaults come back exactly as stored.
    expect(patch.pricing).toEqual({...edit.pricing,capacities:[17,20,25],capacityPrices:{'destination:10':{17:'5100',20:'',30:'0'}}});
  });

  test('pricing lists the products of the open applicability draft; applicability saves the classic rules',async()=>{
    data.saveSection.mockImplementation(async()=>model({version:'fingerprint-v2'}));
    const pricing=await open('pricing');await flush();
    const rows=()=>[...pricing.querySelectorAll('.crm-pricing-product-row>span>strong,.crm-pricing-destination>summary strong')].map(node=>node.textContent);
    expect(rows()).toEqual(['Agafay','Parapente']);
    const applicability=await open('applicability');expect(window.TriplanApplicability.provider).toHaveBeenCalledWith(expect.any(HTMLElement),expect.objectContaining({value:edit.applicability}));
    rules={mode:'selected',targets:['destination:10'],exclusions:[]};applicabilityChange();expect(rows()).toEqual(['Agafay']);
    data.saveSection.mockImplementation(async()=>model({edit:{...edit,applicability:rules},version:'fingerprint-v2'}));
    await submit(applicability);
    expect(data.saveSection).toHaveBeenCalledWith(8101,'applicability',{applicability:rules},expect.objectContaining({version:'fingerprint-v1'}));
    // Once saved, the open Tarifs draft keeps listing the saved rules, not the ones it opened with.
    expect(applicability.querySelector('form')).toBeNull();expect(rows()).toEqual(['Agafay']);
  });

  test('a lost record session keeps an open draft, says why and « Relire » takes the record back',async()=>{
    data.saveSection.mockImplementation(async()=>model({version:'fingerprint-v2'}));
    const section=await open('pricing');await flush();const message=()=>section.querySelector('[data-provider-error]');
    section.querySelector('[data-capacity-input]').value='40';section.querySelector('[data-capacity-add]').click();
    editable=false;session.error='Prestataire indisponible. Réessayez.';controller.sync(model({readOnly:true}));
    expect(message().hidden).toBe(false);expect(message().querySelector('span').textContent).toBe('Prestataire indisponible. Réessayez.');
    expect(section.querySelector('[data-provider-retry]').hidden).toBe(false);expect(section.querySelector('[data-provider-save]').disabled).toBe(true);
    expect(section.querySelector('[data-capacity-input]').disabled).toBe(true);expect(section.querySelector('[data-capacity-list]').textContent).toContain('40');
    await submit(section);expect(data.saveSection).not.toHaveBeenCalled();
    callbacks.reconcile.mockImplementation(async()=>{editable=true;session.error='';});
    section.querySelector('[data-provider-retry]').click();await flush();
    expect(callbacks.reconcile).toHaveBeenCalledWith(8101);expect(message().hidden).toBe(true);
    expect(section.querySelector('[data-provider-save]').disabled).toBe(false);expect(section.querySelector('[data-capacity-input]').disabled).toBe(false);expect(section.querySelector('[name=fixed]').disabled).toBe(true);
    await submit(section);expect(data.saveSection.mock.calls[0][2].pricing.capacities).toEqual([17,20,40]);
  });

  test('a background read only disables an open draft for its duration, without a message',async()=>{
    const section=await open('identity');editable=false;session.busy=true;controller.sync(model());
    expect(section.querySelector('[data-provider-error]').hidden).toBe(true);expect(section.querySelector('[data-provider-save]').disabled).toBe(true);
    await submit(section);expect(section.querySelector('[data-provider-error]').hidden).toBe(true);
    editable=true;session.busy=false;controller.sync(model());
    expect(section.querySelector('[data-provider-save]').disabled).toBe(false);expect(section.querySelector('[name=name]').disabled).toBe(false);
  });

  test('pricing follows the type being edited, as in the classic dossier: a guide has no capacities',async()=>{
    const pricing=await open('pricing');await flush();const capacities=pricing.querySelector('.crm-pricing-capacities');
    expect(capacities.hidden).toBe(false);
    const identity=await open('identity');set(identity.querySelector('[name=type]'),'guide');expect(capacities.hidden).toBe(true);
    set(identity.querySelector('[name=type]'),'transport');expect(capacities.hidden).toBe(false);
  });

  test('a lock cycle gives back only the controls it disabled: inactive price fields stay disabled',async()=>{
    const section=await open('pricing');await flush();
    expect(section.querySelector('[name=fixed]').disabled).toBe(true);expect(section.querySelector('[data-capacity-input]').disabled).toBe(false);
    data.saveSection.mockRejectedValueOnce(Object.assign(new Error('Saisissez un montant positif ou nul, avec deux décimales maximum.'),{status:422}));
    section.querySelector('[data-capacity-input]').value='40';section.querySelector('[data-capacity-add]').click();await submit(section);
    expect(section.querySelector('[data-provider-error] span').textContent).toContain('montant');
    expect(section.querySelector('[name=fixed]').disabled).toBe(true);expect(section.querySelector('[data-capacity-input]').disabled).toBe(false);
  });

  test('cancel asks only when the section changed',async()=>{
    let section=await open('identity');section.querySelector('[data-provider-cancel]').click();await flush();
    expect(callbacks.confirm).not.toHaveBeenCalled();expect(section.querySelector('form')).toBeNull();
    section=await open('identity');set(section.querySelector('[name=email]'),'nouveau@example.test');callbacks.confirm.mockResolvedValueOnce(false);
    section.querySelector('[data-provider-cancel]').click();await flush();expect(section.querySelector('form')).not.toBeNull();expect(controller.hasDraft()).toBe(true);
  });
});

describe('provider directory page',()=>{
  const row=(id,extra={})=>({id,name:'Prestataire '+id,type:'transport',type_label:'Transport',city:'Agafay',phone:'+212 600',email:'p'+id+'@example.test',invoice:false,convention_text:'',files:[],contacts:[{id:3201,name:'Hassan'}],comments_count:0,score:null,active:true,can_edit:true,readable:true,...extra});
  const types=[{value:'hebergement',label:'Hébergement'},{value:'transport',label:'Transport'},{value:'guide',label:'Guide'}];
  let page,adapter,dt,config,width;
  beforeAll(()=>{window.eval(read('vendor/segments.js'));window.eval(read('segments.js'));});
  beforeEach(()=>{
    document.body.innerHTML='<section class="list-pane"><section id="providers-page" class="collection-page"></section></section>';
    sessionStorage.clear();width=900;
    Object.defineProperty(document.querySelector('.list-pane'),'clientWidth',{configurable:true,get:()=>width});Object.defineProperty(window,'innerWidth',{configurable:true,value:1440});
    window.ResizeObserver=class{observe(){}disconnect(){}};window.MutationObserver=class{observe(){}disconnect(){}};
    window.TriplanNextConfig={user:{id:7},nonce:'nonce',ajaxUrl:location.origin+'/api'};
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeLayout={onResize:()=>jest.fn()};
    window.PrototypeRecords={empty:({title})=>'<p>'+title+'</p>'};window.PrototypeSkeleton={show:jest.fn(()=>jest.fn()),shapes:{},table:jest.fn()};window.PrototypeTableReorder={mount:jest.fn()};
    window.PrototypeCollectionTable={arrangeToolbar:jest.fn(),dependencies:jest.fn(async()=>{}),toolbar:jest.fn(),capabilities:jest.fn(),scrollbar:jest.fn(),filters:jest.fn(),selection:(bar,count)=>{bar.hidden=!count;},zoom:jest.fn()};
    window.userPrefs={};window.applyAdminDatatableColumnWidths=jest.fn();window.clearAdminDatatableBulkSelection=jest.fn(table=>table._triplanSelectedIds.clear());window.setAdminDatatableBulkSelection=jest.fn((table,ids)=>{table._triplanSelectedIds=new Set(ids);});
    window.TriplanAdminDatatableFramework={mount:jest.fn(options=>{
      config=options;const element=document.createElement('table');element.innerHTML='<thead><tr></tr></thead><tbody></tbody>';document.querySelector('#provider-datatable').append(element);
      let onDraw=()=>{};const draw=()=>{element.querySelector('tbody').innerHTML=dt.data.map(row=>'<tr data-id="'+row.id+'"><td>'+config.columns[0].render(row.name,'display',row)+'</td></tr>').join('');onDraw();};
      dt={data:options.data,_triplanSelectedIds:new Set(),_triplanTableElement:element,_triplanColumnWidthPrefsKey:'providerWidths',columns:{adjust:jest.fn()},on:(_name,handler)=>{onDraw=handler;},rows:()=>({data:()=>({toArray:()=>dt.data})}),row:node=>({data:()=>dt.data.find(row=>String(row.id)===node.dataset.id)}),draw,_triplanLocalReload:()=>{dt.data=dt._triplanLocalSourceData;draw();}};
      const table={getDatatable:()=>dt,currentData:options.data,destroy:jest.fn()};options.afterMount(dt,element);return table;
    })};
    window.TriplanDatatableChrome={mount:table=>{const toolbar=document.createElement('div'),menu=document.createElement('div'),footer=document.createElement('div');toolbar.innerHTML='<button class="crm-table-filter-toggle">Filtrer</button>';menu.innerHTML='<div class="crm-table-display-settings"></div>';footer.innerHTML='<div class="crm-table-pager"></div>';return table._triplanChrome={toolbar,menu,footer};}};
    adapter={open:jest.fn(async()=>{}),modal:jest.fn(),notice:jest.fn(),onView:jest.fn(),list:jest.fn(async()=>({rows:[row(1,{invoice:true,files:['Convention.pdf'],score:8.4}),row(2,{type:'hebergement',type_label:'Hébergement',active:false,contacts:[]})],total:2,types}))};
    window.eval(read('provider-page.js'));page=window.PrototypeProviderPage;page.mount(adapter);
  });
  afterEach(()=>{page.destroy();jest.restoreAllMocks();delete window.PrototypeProviderPage;});

  test('the table keeps the classic columns and badges only inactive providers',async()=>{
    await page.activate();
    expect(config.key).toBe('crm-next-providers');
    expect(config.columns.map(column=>column.title)).toEqual(['Prestataire','ID','Type','Lieu','Téléphone','E-mail','Facture','Convention','Pièces jointes','Contacts liés','Commentaires','Note']);
    expect(dt.data.find(item=>item.id===1)).toMatchObject({invoice_label:'Oui',files_text:'Convention.pdf',contacts_text:'Hassan',score:8.4});
    expect(config.columns.find(column=>column.name==='score').render(8.4,'display')).toBe('8,4 / 10');expect(config.columns.find(column=>column.name==='score').render(null,'display')).toBe('—');
    expect(document.querySelector('tr[data-id="1"] .status-cell')).toBeNull();expect(document.querySelector('tr[data-id="2"] .status-cell').textContent).toBe('Inactif');
    document.querySelector('[data-provider-open="2"]').click();await flush();expect(adapter.open).toHaveBeenCalledWith(2);
  });
  test('the type filter lists every type with its count and is remembered for the session',async()=>{
    await page.activate();
    const select=document.querySelector('[data-provider-type]');
    expect([...select.options].map(option=>[option.value,option.dataset.count])).toEqual([['hebergement','1'],['transport','1'],['guide','0']]);
    select.querySelector('[value="hebergement"]').selected=true;select.dispatchEvent(new Event('change',{bubbles:true}));
    expect(dt.data.map(item=>item.id)).toEqual([2]);expect(JSON.parse(sessionStorage.getItem('triplan-next-providers:7')).types).toEqual(['hebergement']);
    expect(page.search('hassan').map(item=>item.id)).toEqual([]);expect(page.search('prestataire 2').map(item=>item.id)).toEqual([2]);
  });
  test('compact rows show the facts; Tarifs transport hands over to the app and the list stays selected',async()=>{
    width=360;await page.activate();
    const first=document.querySelector('.provider-list-row[data-id="1"]');expect(first.textContent).toContain('Transport · Agafay');expect(first.textContent).toContain('1 contact');
    expect(document.querySelector('.provider-list-row[data-id="2"]').textContent).toContain('Inactif');
    document.querySelector('.prestataires-views [data-segment-value="tarifs-transport"]').click();
    expect(adapter.onView).toHaveBeenCalledWith('tarifs-transport');
    expect(document.querySelector('.prestataires-views [aria-pressed="true"]').dataset.segmentValue).toBe('prestataires');
  });
  test('an incomplete or invalid list is an error, not an empty directory',async()=>{
    adapter.list.mockResolvedValue({rows:[row(1)],total:3,types});await page.activate();
    expect(document.querySelector('.destination-load-error').hidden).toBe(false);expect(document.querySelector('.destination-load-error').textContent).toContain('incomplète');
    adapter.list.mockResolvedValue({rows:[row(0)],total:1,types});await page.reload();
    expect(document.querySelector('.destination-load-error').textContent).toContain('invalide');
  });
});
