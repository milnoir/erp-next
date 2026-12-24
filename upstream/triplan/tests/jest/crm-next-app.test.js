const fs=require('fs');
const path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
let listeners=[],provider;
const lead=id=>({id,name:'Voyageur '+id,trip:'Séjour '+id,date:'2026-12-12',reserved:'2026-11-12',gender:'Femme',status:'Confirmé',paymentLabel:'Payé',pipeline:'group',contactId:id+100,transactions:[],messages:[],additional:{},metadata:{},familySize:1,phone:'0600000000',email:'test@example.com'});

beforeEach(()=>{
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  listeners=[];sessionStorage.clear();
  for(const name of ['TriplanNextEditions','PrototypeEditions','PrototypeEditionEditor','PrototypeEditionPage','TriplanNextDestinations','PrototypeDestinations'])delete window[name];
  [document,window].forEach(target=>{
    const add=target.addEventListener.bind(target);
    jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});
  });
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});
  window.ResizeObserver=class{observe(){}disconnect(){}};
  window.TriplanNextConfig={route:{page:'leads',pipeline:'group',title:'Leads'},baseUrl:location.origin+'/',environment:'Staging',user:{id:1,name:'Utilisateur réel',initials:'UR'},navigation:{desktop:[{type:'submenu',title:'CRM',children:[{title:'Leads',page:'leads',href:location.origin+'/leads',query:{tab:'groupTrip'}},{type:'action',title:'Nouveau lead',icon:'fa-solid fa-plus',target:'create:lead'}]}],header:[{type:'action',title:'Créer',icon:'fa-solid fa-plus',target:'create',show_title:true}],mobile:[{type:'url',title:'Leads',icon:'fa-solid fa-phone',show_title:false,page:'leads',href:location.origin+'/leads',query:{tab:'groupTrip'}},{type:'action',title:'Menu',icon:'fa-solid fa-bars',target:'toggle-nav',show_title:false},{type:'action',title:'Lead',icon:'fa-solid fa-plus',target:'create:lead',show_title:false}]},creationTypes:{lead:{label:'Lead',icon:'fa-user-plus'}}};
  window.TriplanNextData={statuses:{confirmed:'Confirmé'},payments:{paid:'Payé'},counts:async()=>({}),list:jest.fn(async()=>({rows:[lead(1),lead(2)],total:200,filtered:200})),lead:jest.fn(async id=>lead(id)),contact:jest.fn(async id=>({id,name:'Contact '+id,types:[]}))};
  window.PrototypeControls={enhance:()=>{},release:()=>{}};
  // These tests isolate shell/list/tab contracts. Editing and ownership use the
  // real controller in crm-next-app-editing.test.js and its dedicated suite.
  window.TriplanNextEditor={create:(_kind,record)=>({draft:record,record,readOnly:true,state:'forbidden',conflicts:[],options:{},dirty:()=>false,load:async()=>record,release:async()=>{}})};
  window.TriplanContactPhone={render:()=>{},validate:()=>true};
  window.TriplanNextData.contactHistory=async()=>({leads:[]});
  window.TriplanPipelineDropdown={set:()=>{}};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  window.PrototypeRecordActions={enhance:()=>{}};
  window.PrototypeLayout={workspaceState:()=>{},refresh:()=>{},setPage:jest.fn(),prepare:jest.fn(),swap:()=>{}};
  window.PrototypeWorkspace={setProvider:async next=>{provider=next;await window.PrototypeWorkspace.reload();},reload:async()=>{const response=await provider.load({start:0,length:20});provider.onRows(response.rows);},update:jest.fn(),selected:jest.fn(),filters:async open=>window.PrototypeCollectionTable.filters(open,{_triplanColFilters:{}})};
  const modal=document.querySelector('#modal');modal.showModal=()=>modal.setAttribute('open','');modal.close=()=>{modal.removeAttribute('open');modal.dispatchEvent(new Event('close'));};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.eval(read('ui.js'));window.eval(read('collection-table.js'));window.eval(read('records.js'));window.eval(read('lead-details.js'));window.eval(read('tabs.js'));window.eval(read('shell.js'));
  const host=document.querySelector('#record-tabs');host.setPointerCapture=()=>{};host.hasPointerCapture=()=>false;
  window.eval(read('format.js'));window.eval(read('menu-nav.js'));loadApp();
});
afterEach(()=>{window.PrototypeTabs.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.restoreAllMocks();document.body.replaceChildren();});

function pointer(target,type,x,y=10){const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{pointerId:1,button:0,clientX:x,clientY:y});target.dispatchEvent(event);}

test('real app tabs support pointer reorder, keyboard focus and close without new detail requests',async()=>{
  await settle();document.querySelector('[data-lead="1"].lead-open').click();await settle();
  document.querySelector('[data-lead="2"].lead-open').click();await settle();
  const host=document.querySelector('#record-tabs');
  expect([...host.querySelectorAll('[data-tab-id]')].map(tab=>tab.dataset.tabId)).toEqual(['1','2']);
  [...host.children].forEach((tab,index)=>tab.getBoundingClientRect=()=>({left:index*100,right:index*100+100,top:0,width:100,height:30}));
  host.getBoundingClientRect=()=>({left:0,right:300,top:0,width:300,height:30});
  pointer(host.querySelector('[data-open-key="1"]'),'pointerdown',10);pointer(document,'pointermove',240);pointer(document,'pointerup',240);
  await new Promise(resolve=>setTimeout(resolve,0));
  expect([...host.querySelectorAll('[data-tab-id]')].map(tab=>tab.dataset.tabId)).toEqual(['2','1']);
  host.querySelector('[data-open-key="2"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',altKey:true,bubbles:true}));
  expect([...host.querySelectorAll('[data-tab-id]')].map(tab=>tab.dataset.tabId)).toEqual(['1','2']);
  expect(document.activeElement.dataset.openKey).toBe('2');
  host.querySelector('[data-open-key="1"]').click();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');
  host.querySelector('[data-close="1"]').click();expect(host.querySelector('[data-tab-id="1"]')).toBeNull();
  expect(window.TriplanNextData.lead).toHaveBeenCalledTimes(2);
});

test('Triplan pages keep their list names, widths and the record each route opens (#1094)',()=>{
  const spec=name=>window.CrmNextHost.pageSpec(name),names=['leads','editions','destinations','activities','evaluations','contacts','prestataires','wishlists','newsletter','blacklist-requests'];
  expect(Object.fromEntries(names.map(name=>[name,spec(name).list]))).toEqual({leads:'leads',editions:'éditions',destinations:'destinations',activities:'activités',evaluations:'évaluations',contacts:'contacts',prestataires:'prestataires',wishlists:'favoris clients',newsletter:'inscriptions newsletter','blacklist-requests':'demandes de blacklist'});
  expect(spec('leads')).toMatchObject({width:326,storageKey:'triplan-next-layout'});expect(names.slice(1).map(name=>spec(name).width)).toEqual(names.slice(1).map(()=>undefined));
  expect(spec('editions').opens({edition_id:'3001'})).toBe('edition');expect(spec('editions').opens({})).toBeNull();expect(spec('destinations').opens({id:'9001'})).toBe('destination');
  expect(spec('activities').opens({activity_id:'4001'})).toBe('activity');expect(spec('evaluations').opens({evaluation_id:'120001'})).toBe('evaluation');
  expect(spec('prestataires').opens({provider_id:'8101'})).toBe('provider');expect(spec('prestataires').opens({tab:'tarifs-transport',provider_id:'8101'})).toBeNull();
  // A contact before a lead, as both pages open them; a number that is none opens nothing (#1713).
  expect(['leads','contacts'].map(name=>[{lead_id:'41'},{contact_id:'7'},{contact_id:'7',lead_id:'41'},{lead_id:'x'},{edition_id:'99'},{}].map(route=>spec(name).opens(route)))).toEqual([['lead','contact','contact',null,null,null],['lead','contact','contact',null,null,null]]);
  expect([spec('leads').opens({id:'41'}),spec('contacts').opens({id:'7'})]).toEqual(['lead','contact']);
});

test('saved menus drive the header, the dock and sidebar actions instead of a placeholder',async()=>{
  await settle();const previous=window.CrmCreate;window.CrmCreate={configure:()=>{},open:jest.fn(async()=>({}))};
  expect([...document.querySelectorAll('.header-actions .header-menu-item')].map(node=>node.dataset.action)).toEqual(['menu-create']);
  expect(document.querySelectorAll('.header-actions .global-create')).toHaveLength(1);
  const dock=document.querySelector('.mobile-dock');expect(dock.hidden).toBe(false);
  expect([...dock.children].map(node=>node.style.gridColumn)).toEqual(['2','3','4']);
  expect(dock.querySelector('a').getAttribute('aria-current')).toBe('page');
  document.querySelector('.expanded-nav [data-create-type="lead"]').click();
  expect(window.CrmCreate.open).toHaveBeenLastCalledWith('lead',expect.objectContaining({returnFocus:document.querySelector('.expanded-nav [data-create-type="lead"]')}));
  dock.querySelector('[data-create-type="lead"]').click();
  expect(window.CrmCreate.open).toHaveBeenCalledTimes(2);
  window.CrmCreate=previous;
});

test('shell searches the server, ignores stale results and preserves dynamic navigation highlight',async()=>{
  await settle();const shell=window.PrototypeShell,search=document.querySelector('#global-search'),resolves=[];
  shell.setSearchProvider(query=>new Promise(resolve=>resolves.push({query,resolve})),jest.fn());
  search.value='premier';search.dispatchEvent(new Event('input'));search.value='second';search.dispatchEvent(new Event('input'));
  expect(document.querySelector('#global-results').getAttribute('aria-busy')).toBe('true');
  resolves[1].resolve({rows:[lead(22)]});await settle();resolves[0].resolve({rows:[lead(11)]});await settle();
  expect(document.querySelector('[data-result="22"]')).not.toBeNull();expect(document.querySelector('[data-result="11"]')).toBeNull();
  expect(document.querySelector('#global-results').hasAttribute('aria-busy')).toBe(false);
  shell.syncActive('leads','group');shell.toggleNav();
  expect(document.querySelector('.expanded-nav [aria-current="page"]').dataset.nextPage).toBe('leads');
  expect(document.querySelector('.rail-button.active').dataset.rail).toBe('0');
  expect(document.querySelector('.expanded-nav .nav-selected').tagName).toBe('SUMMARY');
});

test('table contact buttons open the real contact ID using the promoted table selector',async()=>{
  await settle();const button=document.createElement('button');button.dataset.contact='101';document.querySelector('#sample-datatable').append(button);button.click();await settle();
  expect(window.TriplanNextData.contact).toHaveBeenCalledWith(101);
  expect(document.querySelector('#record-name').textContent).toBe('Contact 101');
});

test('switching away from a pending record clears the real skeleton busy and inert state',async()=>{
  await settle();document.querySelector('[data-lead="1"].lead-open').click();await settle();
  let resolve;window.TriplanNextData.lead.mockImplementationOnce(()=>new Promise(done=>resolve=done));
  document.querySelector('[data-lead="2"].lead-open').click();
  const host=document.querySelector('#record-content');
  expect(host.inert).toBe(true);expect(host.getAttribute('aria-busy')).toBe('true');expect(host.querySelector('.skeleton-overlay')).not.toBeNull();
  document.querySelector('[data-open-key="1"]').click();
  expect(host.inert).not.toBe(true);expect(host.hasAttribute('aria-busy')).toBe(false);expect(host.querySelector('.skeleton-overlay')).toBeNull();
  expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');
  resolve(lead(2));await settle();
  expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');expect(host.hasAttribute('aria-busy')).toBe(false);
});

test('filter wizard passes a real body into the modal and preopens its date-range calendar',async()=>{
  await settle();window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  const columns=[{columnKey:'status',filterable:true,title:'Statut',type:'multi-select'},{columnKey:'date',filterable:true,title:'Départ',type:'date-range'},{columnKey:'name',filterable:true,title:'Nom'}];
  const show=jest.fn(),hide=jest.fn(),picker={show,hide};
  window.getAdminDatatableColumnsMeta=()=>columns;window.getAdminDatatableColumnTitle=meta=>meta.title;
  window.getAdminDatatableColumnFilterConfig=meta=>meta.type?{type:meta.type}:null;window.isAdminDatatableColumnFilterActive=Boolean;
  window.createAdminDatatableColumnFilterControl=(host,value,config)=>{host.innerHTML=config.type==='date-range'?'<div class="crm-table-range-control"><input></div>':'<input type="text">';return{getValue:()=>null,bindEnter:()=>{},clear:()=>{},close:()=>{if(config.type==='date-range')picker.hide();}};};
  window.jQuery=()=>({data:()=>picker});
  document.querySelector('[data-action="list-filters"]').click();await settle();
  const modal=document.querySelector('#modal');expect(modal.open).toBe(true);expect(document.querySelector('#modal-title').textContent).toBe('Filtres');
  expect(document.querySelector('#modal-body > .list-filter-sheet')).not.toBeNull();
  [...document.querySelectorAll('.filter-categories button')].find(button=>button.textContent==='Nom').click();await settle();
  expect(document.querySelector('.filter-field-panel:not([hidden]) input').type).toBe('text');
  [...document.querySelectorAll('.filter-categories button')].find(button=>button.textContent==='Départ').click();await settle();
  expect(document.querySelector('.filter-inline-calendar')).not.toBeNull();expect(show).toHaveBeenCalled();
  picker.hide();expect(hide).not.toHaveBeenCalled();modal.close();expect(hide).toHaveBeenCalled();expect(modal.classList.contains('filters-dialog')).toBe(false);
});

test('remote export capability disables the actual exporter controls and survives toolbar recreation',async()=>{
  await settle();window.eval(read('vendor/export.js'));
  const host=document.createElement('div');document.body.append(host);const dt={_triplanContainer:host};
  window.TriplanTableExport.mount(dt,host);window.PrototypeCollectionTable.capabilities(dt,{export:false});
  expect(host.querySelector('.crm-table-export-toggle').disabled).toBe(true);
  expect(host.querySelector('.crm-table-export-toggle').hasAttribute('popovertarget')).toBe(false);
  expect([...host.querySelectorAll('.crm-table-export-format')].every(button=>button.disabled)).toBe(true);
  expect(window.TriplanTableExport.open(dt,'csv')).toBeNull();
  const recreated=document.createElement('div');window.TriplanTableExport.mount(dt,recreated);
  expect(recreated.querySelector('.crm-table-export-toggle').disabled).toBe(true);
});


test('the lead record shows its origin and the pages viewed before the request (#706)',async()=>{
  await settle();
  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(1),origin:{rows:[{label:'Canal d’arrivée',value:'Recherche (Google, Bing…)'},{label:'Appareil',value:'Mobile · iPhone · app Instagram'}],
    viewed:[{title:'Toubkal',url:location.origin+'/destination/toubkal/'},{title:'<b>Rafting</b>',url:'https://other.example/x'}]}});
  document.querySelector('[data-lead="1"].lead-open').click();await settle();
  const card=document.querySelector('.origin-card');
  expect(card.querySelector('h3').textContent).toBe('Origine de la demande');
  expect([...card.querySelectorAll('dt')].map(node=>node.textContent)).toEqual(['Canal d’arrivée','Appareil','Fiches consultées']);
  expect(card.querySelector('.origin-viewed dd').textContent).toBe('Toubkal, <b>Rafting</b>');
  const links=card.querySelectorAll('.origin-viewed a');
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute('href')).toBe(location.origin+'/destination/toubkal/');
  expect(links[0].getAttribute('rel')).toBe('noopener');
  expect(card.previousElementSibling.classList.contains('additional-card')).toBe(true);
  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(2),origin:{rows:[],viewed:[]}});
  document.querySelector('[data-lead="2"].lead-open').click();await settle();
  expect(document.querySelector('.origin-card')).toBeNull();
});

test('record presentation omits duplicate booking notes and ineligible evaluation and marks trash tabs',async()=>{
  await settle();
  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(1),statusSlug:'confirmed',trashed:true,clientNote:'Bring a jacket',additional:{client_note:'Bring a jacket',explicit_source:'Friend'}});
  document.querySelector('[data-lead="1"].lead-open').click();await settle();
  expect(document.querySelector('.status-fields').textContent).not.toContain('Évaluation');
  expect(document.querySelector('.additional-card').textContent).not.toContain('Note de réservation');
  expect(document.querySelector('.additional-card').textContent).not.toContain('Bring a jacket');
  expect(document.querySelector('.lead-notes').textContent).toContain('Bring a jacket');
  expect(document.querySelector('[data-tab-id="1"]').classList.contains('is-trash')).toBe(true);
  expect(document.querySelector('[data-action="workspace-layout"]')).toBeNull();
  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(2),statusSlug:'past_trip',evaluationStatus:'En attente'});
  document.querySelector('[data-lead="2"].lead-open').click();await settle();
  expect(document.querySelector('.status-fields').textContent).toContain('Évaluation');
  expect(document.querySelector('.evaluation-value').textContent).toBe('En attente');
  expect(document.querySelector('.journey').textContent).toContain('12 novembre 2026');
});

test('contact history search matches text without accents and survives tab switches',async()=>{
  await settle();
  window.TriplanNextData.contactHistory=async()=>({leads:[{id:7,trip:'Séjour dans le Nord',status:'Confirmé',date:'2026-11-17'},{id:8,trip:'Voyage au Sud',status:'Annulé',date:'2026-12-04'}]});
  const contact=document.createElement('button');contact.dataset.contact='101';document.body.append(contact);contact.click();await settle();await settle();
  const search=document.querySelector('[data-history-search]');search.value='sejour';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect(document.querySelectorAll('.history-lead')).toHaveLength(1);
  expect(document.querySelector('.history-lead').textContent).toContain('17 novembre 2026');
  search.value='aucun-resultat';search.dispatchEvent(new Event('input',{bubbles:true}));
  expect(document.querySelector('[data-contact-history-results]').textContent).toContain('Aucune réservation trouvée');
  document.querySelector('[data-lead="1"].lead-open').click();await settle();
  document.querySelector('[data-open-key="contact:101"]').click();
  expect(document.querySelector('[data-history-search]').value).toBe('aucun-resultat');
  expect(document.querySelectorAll('.history-lead')).toHaveLength(0);
});

function relatedModules(){
  const edition={id:91,name:'Édition Atlas',trip:'Atlas',destinationId:81,canManage:false,canEdit:false};
  window.TriplanNextEditions={edition:jest.fn(async()=>edition),travelers:async()=>({leads:[]})};
  window.PrototypeEditions={render:record=>'<h2 id="record-name">'+record.name+'</h2><button data-destination="81">Destination</button>',travelers:()=>''};
  window.PrototypeEditionEditor={enhance:async()=>{},isEditing:()=>false,hasDraft:()=>false,hasPending:()=>false};
  window.PrototypeEditionPage={mount:jest.fn(),selected:()=>{}};
  window.TriplanNextDestinations={destination:jest.fn(async()=>({id:81,name:'Destination Atlas',canManage:false,canEdit:false}))};
  let draft=false;
  window.PrototypeDestinations={render:()=>'<div class="destination-workspace"><h2 id="record-name">Destination Atlas</h2><input aria-label="Brouillon destination"></div>',mount:jest.fn(host=>{host.querySelector('input').oninput=()=>{draft=true;};return{sync:()=>{},busy:()=>false,hasDraft:()=>draft,destroy:()=>true};})};
  const append=document.head.append.bind(document.head);
  jest.spyOn(document.head,'append').mockImplementation(node=>{append(node);if(node.tagName==='SCRIPT')queueMicrotask(()=>node.onload());});
}

test('related edition opens as a typed tab without changing the Leads route or collection',async()=>{
  await settle();relatedModules();const url=location.href;
  window.TriplanNextData.lead.mockResolvedValue({...lead(1),editionId:91});
  document.querySelector('[data-lead="1"].lead-open').click();await settle();
  document.querySelector('[data-action="trip"]').click();for(let i=0;i<6;i++)await settle();
  expect(document.querySelector('#record-name').textContent).toBe('Édition Atlas');
  expect([...document.querySelectorAll('[data-tab-id]')].map(tab=>tab.dataset.tabId)).toEqual(['1','edition:91']);
  expect(location.href).toBe(url);expect(document.querySelector('.page-title').textContent).toBe('Leads');
  expect(window.PrototypeLayout.setPage).not.toHaveBeenCalledWith('editions');
  document.querySelector('[data-open-key="1"]').click();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');
});

test('sparse edition links resolve the lead and destination drafts survive sibling tabs',async()=>{
  await settle();relatedModules();window.TriplanNextData.lead.mockResolvedValue({...lead(1),editionId:91});
  const link=document.createElement('button');link.dataset.leadEdition='1';document.body.append(link);link.click();for(let i=0;i<6;i++)await settle();
  expect(window.TriplanNextData.lead).toHaveBeenCalledWith(1);
  document.querySelector('[data-destination]').click();for(let i=0;i<4;i++)await settle();
  expect(window.TriplanNextDestinations.destination).toHaveBeenCalledWith(81);
  const input=document.querySelector('[aria-label="Brouillon destination"]');input.value='Keep this draft';input.dispatchEvent(new Event('input',{bubbles:true}));
  document.querySelector('[data-open-key="edition:91"]').click();await settle();
  document.querySelector('[data-open-key="destination:81"]').click();await settle();
  expect(document.querySelector('[aria-label="Brouillon destination"]')).toBe(input);expect(input.value).toBe('Keep this draft');
  expect(window.PrototypeDestinations.mount).toHaveBeenCalledTimes(1);
  expect(document.querySelector('.save-bar').hidden).toBe(true);
});

test('a trip lead links its shop order and mounts the coupon and WhatsApp group blocks (#632)',async()=>{
  window.TriplanNextConfig.canManageRecords=true;
  const mounted=[];
  window.TriplanNextLeadCoupon={mount:(host,record)=>{mounted.push(['coupon',record.id]);return {sync:()=>{}};}};
  window.TriplanNextWhatsAppGroup={mount:(host,record)=>{mounted.push(['whatsapp',record.id]);return {sync:()=>{}};}};
  window.TriplanNextData.lead.mockImplementation(async id=>id===2?{...lead(2),relatedProductLeadId:7,relatedProductCount:2,loyalty:{coupons:[],applied:null}}:id===7?{...lead(7),pipeline:'product'}:lead(id));
  await settle();
  document.querySelector('[data-lead="2"].lead-open').click();await settle();
  const order=document.querySelector('#record-content .contact-actions [data-lead="7"]');
  expect(order.textContent.trim()).toBe('Voir la commande 2');
  expect(order.getAttribute('aria-label')).toBe('Voir la commande boutique (2 produits)');
  expect(document.querySelector('#record-content [data-next-coupon]')).not.toBeNull();
  expect(document.querySelector('#record-content [data-next-wa-group]')).not.toBeNull();
  expect(mounted).toEqual([['coupon',2],['whatsapp',2]]);
  order.click();await settle();
  expect(window.TriplanNextData.lead).toHaveBeenLastCalledWith(7);
  expect(document.querySelector('#record-content [data-next-coupon],#record-content [data-next-wa-group],#record-content .contact-actions [data-lead]')).toBeNull();
});

test('WhatsApp opens the client conversation and « Nouveau message » writes to the client (#631)',async()=>{
  const matches=HTMLElement.prototype.matches;
  jest.spyOn(HTMLElement.prototype,'matches').mockImplementation(function(selector){return selector===':popover-open'?Boolean(this.__open):matches.call(this,selector);});
  HTMLElement.prototype.showPopover=function(){this.__open=true;};HTMLElement.prototype.hidePopover=function(){this.__open=false;};
  const open=jest.spyOn(window,'open').mockImplementation(()=>null),mail=[];
  jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(){mail.push(this.href);});
  await settle();
  document.querySelector('[data-row-action="whatsapp"][data-id="1"]').click();
  expect(open).toHaveBeenCalledWith('https://wa.me/212600000000','_blank','noopener,noreferrer');

  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(2),phone:'+33 6 12 34 56 78',email:'client@example.test'});
  document.querySelector('[data-lead="2"].lead-open').click();await settle();
  document.querySelector('#record-content [data-action="whatsapp"]').click();
  expect(open).toHaveBeenLastCalledWith('https://wa.me/33612345678','_blank','noopener,noreferrer');
  document.querySelector('#record-content [data-action="new-message"]').click();
  const items=()=>[...document.querySelectorAll('#record-actions [role="menuitem"]')];
  expect(document.querySelector('#record-actions .record-actions-heading').textContent).toBe('Nouveau message');
  expect(items().map(item=>[item.textContent,item.disabled])).toEqual([['Écrire un email',false],['Écrire sur WhatsApp',false]]);
  items()[0].click();
  expect(mail).toEqual(['mailto:client@example.test']);
  document.querySelector('#record-content [data-action="email"]').click();
  expect(items().map(item=>item.textContent)).toEqual(['Écrire un email','Copier l’email']);

  window.TriplanNextData.lead.mockResolvedValueOnce({...lead(1),phone:'',email:''});
  document.querySelector('[data-lead="1"].lead-open').click();await settle();
  open.mockClear();document.querySelector('#record-content [data-action="whatsapp"]').click();
  expect(open).not.toHaveBeenCalled();
  expect(document.querySelector('#toast').textContent).toBe('Téléphone non renseigné');
  document.querySelector('#record-content [data-action="new-message"]').click();
  expect(items().map(item=>item.disabled)).toEqual([true,true]);
  delete HTMLElement.prototype.showPopover;delete HTMLElement.prototype.hidePopover;
});
