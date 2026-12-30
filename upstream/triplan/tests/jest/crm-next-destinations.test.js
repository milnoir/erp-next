const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destinations.js'),'utf8');
const editorSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-editor.js'),'utf8');
const previewSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-preview.js'),'utf8');
const segmentSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/segments.js'),'utf8');
const record=extra=>({id:7,name:'Test destination',shortTitle:'Test',weekendTitle:'Week-end',color:'#40a1b7',status:'publish',canEdit:true,canManage:true,version:'v1',revisions:{7:3},price:1200,advance:0,duration:2,description:'<p>Long content<img src="https://example.test/photo.jpg"></p>',shortDescription:'<p>Short content</p>',notes:'<p>Saved note</p>',days:[],qna:[],customOptions:[],classifications:[],providers:[],editions:[],departures:['Rabat'],activities:['Marche'],highlights:['Vue'],included:['Transport'],excluded:[],checklist:[],payment:{methods:['transfer'],bank_transfer_mode:'manual_followup'},paymentOverride:{mode:'inherit'},form:{fields:{name:{label:'Nom',enabled:true,required:true,type:'text'}}},...extra});
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
let host,workspace,callbacks,initial;
beforeAll(()=>{window.eval(segmentSource);window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/device-preview.js'),'utf8'));});
beforeEach(()=>{window.structuredClone=value=>JSON.parse(JSON.stringify(value));window.matchMedia=()=>({matches:true});window.eval(previewSource);window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-photos.js'),'utf8'));window.eval(source);window.eval(editorSource);initial=record();host=document.createElement('div');host.innerHTML=window.PrototypeDestinations.render(initial);document.body.replaceChildren(host);callbacks={data:{catalogue:jest.fn(async()=>({departures:[{value:'Rabat',label:'Rabat'},{value:'Casablanca',label:'Casablanca'}],activities:[{value:'Marche',label:'Marche'}],faq:[],taxonomies:{},version:'global-1'})),saveSection:jest.fn(async()=>record({version:'v2'})),destination:jest.fn(async()=>record())},guardedAction:jest.fn(async(id,callback)=>callback({7:{token:'claim',revision:3}})),onSaved:jest.fn(),onChange:jest.fn(),confirm:jest.fn(async()=>true),reconcile:jest.fn(),notify:jest.fn()};workspace=window.PrototypeDestinations.mount(host,initial,callbacks);});
afterEach(()=>{workspace.destroy();document.body.replaceChildren();delete window.PrototypeDestinations;delete window.TriplanRichEditor;delete window.CrmDestinationPhotos;delete window.CrmMediaLibrary;delete window.CrmMediaCrop;delete window.TriplanNextEditionProgramme;delete window.CrmNextHost;});
const click=selector=>host.querySelector(selector).click();
const input=(name,value)=>{const node=host.querySelector('[name="'+name+'"]');node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));return node;};
const submit=()=>host.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
test('renders real data, unknowns, safe rich content and scoped authoring controls',()=>{
  expect(host.textContent).toContain('0 MAD');expect(host.textContent).toContain('Transport');expect(host.querySelector('[data-destination-edit="offer"]')).not.toBeNull();
  expect(window.PrototypeDestinations.rich('<script>alert(1)</script><img src="javascript:x" onerror="x"><a href="https://example.test" onclick="x">link</a>')).not.toMatch(/script|onerror|onclick|javascript/);
  expect(host.querySelector('.destination-rich-read img').src).toBe('https://example.test/photo.jpg');expect(host.querySelectorAll('[data-destination-block]')).toHaveLength(13);expect(host.querySelector('[data-destination-block="field"]')).not.toBeNull();
});
test('program read mode follows public flow and deduplicated mosaic without losing segment order or safe links',()=>{
  const image={url:'https://example.test/atlas.jpg',alt:'Atlas'},other={url:'https://example.test/lake.jpg',alt:'Lac'};
  const node=document.createElement('div');node.innerHTML=window.PrototypeDestinations.render(record({days:[{title:'Jour <1>',segments:[{activity:'<p>Départ</p>',images:[image]},{activity:'<p>Marche</p>',images:[image,other,{url:'javascript:alert(1)'}]}]},{title:'Retour',segments:[{activity:'<p>Retour</p>',images:[]}]}]}));
  const days=node.querySelectorAll('.destination-program-read > details');expect(days).toHaveLength(2);expect(days[0].open).toBe(true);expect(days[1].open).toBe(false);expect(days[0].querySelector('summary').textContent).toBe('Jour <1>');
  expect([...days[0].querySelectorAll('.destination-program-flow .destination-program-activity')].map(value=>value.textContent)).toEqual(['Départ','Marche']);expect(days[0].querySelectorAll('.destination-program-flow img')).toHaveLength(3);expect(days[0].querySelectorAll('.destination-program-mosaic img')).toHaveLength(2);expect(days[1].querySelector('.destination-program-split').classList.contains('is-text-only')).toBe(true);
  expect(node.querySelector('[href^="javascript:"]')).toBeNull();expect(days[0].querySelector('a').rel).toBe('noopener noreferrer');expect(node.querySelector('.destination-practical-facts').children).toHaveLength(5);
});
test('lease arrival adds pens without replacing responsive wrappers or unchanged sections',()=>{
  workspace.destroy();initial=record({readOnly:true});host.innerHTML=window.PrototypeDestinations.render(initial);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  const grid=document.createElement('div');grid.className='responsive-record-grid';const sections=host.querySelector('.destination-details');grid.append(...sections.children);sections.append(grid);const offer=host.querySelector('[data-destination-block="offer"]'),identity=host.querySelector('[data-destination-block="identity"]');identity.dataset.workspaceBlock='identity';identity.style.gridColumn='span 2';
  expect(host.querySelector('[data-destination-edit]')).toBeNull();workspace.sync(record());expect(host.querySelector('[data-destination-edit="identity"]')).not.toBeNull();expect(host.querySelector('.responsive-record-grid')).toBe(grid);expect(host.querySelector('[data-destination-block="offer"]')).toBe(offer);expect(host.querySelector('[data-destination-block="identity"]')).toBe(identity);expect(identity.dataset.workspaceBlock).toBe('identity');expect(identity.style.gridColumn).toBe('span 2');
});
test('form builder permission follows lease acquisition and loss while retaining the preview iframe',()=>{
  workspace.destroy();initial=record({readOnly:true});host.innerHTML=window.PrototypeDestinations.render(initial);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  const frame=document.createElement('iframe');host.querySelector('[data-destination-preview]').append(frame);const button=host.querySelector('[data-action=destination-form]');expect(button.disabled).toBe(true);
  workspace.sync(record());expect(host.querySelector('[data-action=destination-form]')).toBe(button);expect(button.disabled).toBe(false);expect(frame.isConnected).toBe(true);
  workspace.sync(record({readOnly:true}));expect(button.disabled).toBe(true);expect(frame.isConnected).toBe(true);
});
test('save sends only touched fields and preserves unrelated identity and financial data',async()=>{
  click('[data-destination-edit="identity"]');input('shortTitle','Changed');submit();await settle();expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'identity',{shortTitle:'Changed'},{version:'v1',claims:{7:{token:'claim',revision:3}}});expect(callbacks.onSaved).toHaveBeenCalled();expect(workspace.hasDraft()).toBe(false);
});
test('untouched rich content is not normalized into an unrelated notes save',async()=>{
  window.TriplanRichEditor={getContent:node=>node.innerHTML,init:jest.fn()};click('[data-destination-edit="content"]');const notes=host.querySelector('[data-author-rich="notes"] [data-wys-editor]');notes.innerHTML='<p>Changed</p>';notes.dispatchEvent(new Event('input',{bubbles:true}));submit();await settle();expect(callbacks.data.saveSection.mock.calls[0][2]).toEqual({notes:'<p>Changed</p>'});
});
test('background sync preserves dirty nodes, focus and value while applying lost permission',()=>{
  click('[data-destination-edit="identity"]');const node=input('name','Local draft');node.focus();workspace.sync(record({name:'Server changed',readOnly:true}));expect(host.querySelector('[name="name"]')).toBe(node);expect(node.value).toBe('Local draft');expect(node.disabled).toBe(true);expect(workspace.hasDraft()).toBe(true);submit();expect(callbacks.guardedAction).not.toHaveBeenCalled();
});
test('pending save blocks duplicate submit and cancel; uncertain outcome cannot be replayed',async()=>{
  let reject;callbacks.data.saveSection.mockImplementation(()=>new Promise((resolve,fail)=>{reject=fail;}));click('[data-destination-edit="identity"]');input('name','Change');submit();submit();click('[data-destination-cancel]');expect(workspace.busy()).toBe(true);expect(callbacks.guardedAction).toHaveBeenCalledTimes(1);
  reject(Object.assign(Error('Unknown result'),{uncertain:true}));await settle();expect(workspace.hasDraft()).toBe(true);expect(host.querySelector('[type="submit"]').disabled).toBe(true);submit();expect(callbacks.guardedAction).toHaveBeenCalledTimes(1);
});
test('accepted save with failed refresh is uncertain, and changed version preserves draft',async()=>{
  callbacks.onSaved.mockRejectedValue(Error('Refresh failed'));click('[data-destination-edit="identity"]');input('name','Changed');submit();await settle();expect(host.querySelector('[type="submit"]').disabled).toBe(true);
  callbacks.data.destination.mockResolvedValue(record({version:'v2',name:'Server value'}));click('[data-destination-retry]');await settle();expect(callbacks.reconcile).toHaveBeenCalledWith(7);expect(host.querySelector('[name="name"]').value).toBe('Changed');expect(host.querySelector('[type="submit"]').disabled).toBe(true);
});
test('cancel asks before discarding, keeps unchanged section expansion, and returns keyboard focus',async()=>{
  const section=host.querySelector('[data-destination-block="logistics"]');section.dataset.workspaceBlock='logistics';click('[data-destination-edit="logistics"]');await settle();const select=host.querySelector('[data-linked-key=departures] select');select.value='Casablanca';select.dispatchEvent(new Event('change',{bubbles:true}));click('[data-destination-cancel]');await settle();expect(callbacks.confirm).toHaveBeenCalledTimes(1);expect(workspace.hasDraft()).toBe(false);expect(document.activeElement).toBe(host.querySelector('[data-destination-edit="logistics"]'));expect(callbacks.data.saveSection).not.toHaveBeenCalled();expect(host.querySelector('[data-workspace-block="logistics"]')).toBe(section);
});
test('#1859 a departure renamed from the open section updates the page and the draft still saves only its own edits',async()=>{
  window.TriplanDestinationCatalogues={open:jest.fn(async()=>({version:'c2',departures:[{value:'Rabat Agdal',label:'Rabat Agdal'},{value:'Casablanca',label:'Casablanca'}],activities:[{value:'Marche',label:'Marche'}],renames:[['Rabat','Rabat Agdal']]}))};
  callbacks.data.destination.mockResolvedValue(record({version:'v2',revisions:{7:4},departures:['Rabat Agdal']}));callbacks.data.saveSection.mockResolvedValue(record({version:'v3',departures:['Rabat Agdal','Casablanca']}));
  click('[data-destination-edit="logistics"]');await settle();const select=host.querySelector('[data-linked-key=departures] select');select.value='Casablanca';select.dispatchEvent(new Event('change',{bubbles:true}));
  click('[data-author-action="manage-catalogue"][data-catalogue-kind="departures"]');await settle();await settle();
  expect(callbacks.onSaved).toHaveBeenCalledWith(expect.objectContaining({version:'v2'}));expect(host.querySelector('[type="submit"]').disabled).toBe(false);
  submit();await settle();expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'logistics',{departures:['Rabat Agdal','Casablanca']},expect.objectContaining({version:'v2'}));delete window.TriplanDestinationCatalogues;
});
test('booking preview uses an isolated document and survives background lease updates',async()=>{
  workspace.destroy();callbacks.data.preview=jest.fn(async()=>({html:'<!doctype html><form><input name="name"></form>'}));workspace=window.PrototypeDestinations.mount(host,initial,callbacks);await settle();
  const preview=host.querySelector('iframe');expect(preview).not.toBeNull();expect(preview.getAttribute('sandbox').split(/\s+/)).toEqual(['allow-same-origin']);expect(preview.srcdoc).toContain('<form>');
  for(const capability of ['allow-scripts','allow-forms','allow-popups','allow-top-navigation'])expect(preview.getAttribute('sandbox').split(/\s+/)).not.toContain(capability);
  workspace.sync(record({revisions:{7:4}}));await settle();expect(host.querySelector('iframe')).toBe(preview);expect(callbacks.data.preview).toHaveBeenCalledTimes(1);
});

test('changed reservation dependencies refresh the preview and older responses cannot replace it',async()=>{
  workspace.destroy();let oldResolve,newResolve;
  callbacks.data.preview=jest.fn().mockImplementationOnce(()=>new Promise(resolve=>{oldResolve=resolve;})).mockImplementationOnce(()=>new Promise(resolve=>{newResolve=resolve;}));
  workspace=window.PrototypeDestinations.mount(host,initial,callbacks);await settle();
  workspace.sync(record({version:'v2',departures:['Casablanca']}));await settle();expect(callbacks.data.preview).toHaveBeenCalledTimes(2);
  newResolve({html:'<!doctype html><form>Casablanca</form>'});await settle();const current=host.querySelector('iframe');expect(current.srcdoc).toContain('Casablanca');expect(current.getAttribute('sandbox')).toBe('allow-same-origin');
  oldResolve({html:'<!doctype html><form>Rabat</form>'});await settle();expect(host.querySelector('iframe')).toBe(current);expect(current.srcdoc).not.toContain('Rabat');
  workspace.sync(record({version:'v3',departures:['Casablanca'],notes:'Unrelated change'}));await settle();expect(host.querySelector('iframe')).toBe(current);expect(callbacks.data.preview).toHaveBeenCalledTimes(2);
});
test('two sections retain independent drafts and nodes while each saves against the latest compatible version',async()=>{
  window.TriplanRichEditor={getContent:node=>node.innerHTML,init:jest.fn()};
  click('[data-destination-edit="identity"]');const title=input('shortTitle','New short title');
  click('[data-destination-edit="content"]');const note=host.querySelector('[data-author-rich="notes"] [data-wys-editor]');note.innerHTML='<p>Other draft</p>';note.dispatchEvent(new Event('input',{bubbles:true}));
  expect(title.disabled).toBe(false);expect(host.querySelectorAll('.workspace-edit-actions')).toHaveLength(2);expect(host.querySelector('.destination-edit-form .modal-actions')).toBeNull();
  callbacks.data.saveSection.mockResolvedValueOnce(record({version:'v2',shortTitle:'New short title',revisions:{7:4}}));
  click('[data-destination-section="identity"] [data-destination-save]');await settle();
  expect(host.querySelector('[data-author-rich="notes"] [data-wys-editor]')).toBe(note);expect(note.innerHTML).toBe('<p>Other draft</p>');expect(workspace.hasDraft()).toBe(true);
  callbacks.data.saveSection.mockResolvedValueOnce(record({version:'v3',shortTitle:'New short title',notes:'<p>Other draft</p>',revisions:{7:5}}));
  click('[data-destination-section="content"] [data-destination-save]');await settle();
  expect(callbacks.data.saveSection.mock.calls[1]).toEqual([7,'content',{notes:'<p>Other draft</p>'},{version:'v2',claims:{7:{token:'claim',revision:3}}}]);expect(workspace.hasDraft()).toBe(false);
});
test('cancel discards only its own section, while changed server fields freeze only the conflicting draft',async()=>{
  click('[data-destination-edit="identity"]');input('name','Local name');click('[data-destination-edit="content"]');
  const note=host.querySelector('[data-author-rich="notes"] [data-wys-editor]');note.innerHTML='<p>Local note</p>';note.dispatchEvent(new Event('input',{bubbles:true}));
  workspace.sync(record({version:'v2',name:'External name'}));
  expect(host.querySelector('[data-destination-section="identity"] [data-destination-save]').disabled).toBe(true);
  expect(host.querySelector('[data-destination-section="content"] [data-destination-save]').disabled).toBe(false);
  click('[data-destination-section="identity"] [data-destination-cancel]');await settle();
  expect(host.querySelector('[name=name]')).toBeNull();expect(host.querySelector('[data-author-rich="notes"] [data-wys-editor]')).toBe(note);expect(workspace.hasDraft()).toBe(true);
});
test('publication requires confirmation and guarded scoped save, cancellation restores the real status',async()=>{
  workspace.sync(record({canPublish:true,editionCounts:{future:3,onSale:2,all:12}}));
  callbacks.confirm.mockResolvedValueOnce(false);click('[data-destination-publication]');await settle();
  expect(callbacks.data.saveSection).not.toHaveBeenCalled();expect(host.querySelector('[data-destination-publication]').checked).toBe(true);
  callbacks.data.saveSection.mockResolvedValueOnce(record({status:'private',canPublish:true,version:'v2'}));click('[data-destination-publication]');await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'publication',{status:'private'},{version:'v1',claims:{7:{token:'claim',revision:3}}});expect(host.querySelector('[data-destination-publication]').checked).toBe(false);
});

test('photo crop completion unlocks both section actions immediately and keeps another section draft',async()=>{
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-photos.js'),'utf8'));
  window.TriplanNextDestinations={photosPreview:jest.fn(async()=>({normal:'<main><article></article></main>',weekend:'<main><article></article></main>'}))};
  const initial=record({image:{id:41,url:'https://example.test/41.jpg'},imageCrop:null});workspace.sync(initial);
  click('[data-destination-edit="content"]');const note=host.querySelector('[data-author-rich=notes] [data-wys-editor]');note.innerHTML='<p>Keep this draft</p>';
  let finishCrop;window.CrmMediaLibrary={pick:jest.fn(async()=>[{id:42,url:'https://example.test/42.jpg'}])};window.CrmMediaCrop={pick:jest.fn(()=>new Promise(resolve=>finishCrop=resolve))};
  click('[data-destination-edit="identity"]');click('[data-photo-change="normal"]');await settle();
  const section=host.querySelector('[data-destination-section="identity"]'),save=section.querySelector('[data-destination-save]'),cancel=section.querySelector('[data-destination-cancel]');
  expect(workspace.busy()).toBe(true);expect(save.disabled).toBe(true);expect(cancel.disabled).toBe(true);expect(section.querySelector('form').getAttribute('aria-busy')).toBe('true');
  workspace.sync(initial);finishCrop({attachmentId:42,x:20,y:30,zoom:1.5});await settle();
  expect(workspace.busy()).toBe(false);expect(save.disabled).toBe(false);expect(cancel.disabled).toBe(false);expect(section.querySelector('form').getAttribute('aria-busy')).toBe('false');
  expect(host.querySelector('[data-author-rich=notes] [data-wys-editor]')).toBe(note);expect(note.innerHTML).toBe('<p>Keep this draft</p>');
  cancel.click();await settle();expect(section.querySelector('form')).toBeNull();expect(workspace.hasDraft()).toBe(true);expect(callbacks.data.saveSection).not.toHaveBeenCalled();
});

test('identity saves touched title and photo crop together and never exposes an unsafe public preview link',async()=>{
  let photoValues={imageId:41,weekendImageId:0,imageCrop:null,weekendImageCrop:null};
  window.CrmDestinationPhotos.mount=jest.fn(()=>({values:()=>photoValues,busy:()=>false,destroy:jest.fn()}));
  workspace.sync(record({image:{id:41,url:'https://example.test/41.jpg'},previewUrl:'https://example.test/destination/atlas/?preview=true'}));
  expect(host.querySelector('.identity-name a').href).toBe('https://example.test/destination/atlas/?preview=true');expect(host.querySelector('.identity-name a').rel).toContain('noopener');
  expect(host.querySelector('[data-destination-block=photos]')).toBeNull();click('[data-destination-edit=identity]');input('name','Renamed');
  photoValues={...photoValues,imageCrop:{attachmentId:41,x:45,y:55,zoom:1,mobile:{x:10,y:80,zoom:2}}};submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'identity',{name:'Renamed',imageCrop:photoValues.imageCrop},{version:'v1',claims:{7:{token:'claim',revision:3}}});expect(workspace.hasDraft()).toBe(false);
  workspace.sync(record({previewUrl:'javascript:alert(1)'}));expect(host.querySelector('.identity-name a')).toBeNull();
});

test('gallery completion restores section actions without waiting for a heartbeat',async()=>{
  const initial=record({days:[{title:'Jour 1',segments:[{activity:'<p>Walk</p>',images:[]}]}]});workspace.sync(initial);
  let finishGallery;window.CrmMediaLibrary={pick:jest.fn(()=>new Promise(resolve=>finishGallery=resolve))};
  click('[data-destination-edit="program"]');click('[data-author-action="gallery"]');
  const section=host.querySelector('[data-destination-section="program"]'),save=section.querySelector('[data-destination-save]'),cancel=section.querySelector('[data-destination-cancel]');
  expect(save.disabled).toBe(true);expect(cancel.disabled).toBe(true);expect(workspace.busy()).toBe(true);
  finishGallery([{id:43,url:'https://example.test/43.jpg'}]);await settle();
  expect(save.disabled).toBe(false);expect(cancel.disabled).toBe(false);expect(workspace.busy()).toBe(false);expect(section.querySelector('.destination-step-gallery img').src).toBe('https://example.test/43.jpg');
  expect(callbacks.data.saveSection).not.toHaveBeenCalled();
});
test('Prestataires keeps applicability read-only and saves the transport budget per capacity through the section save (#890)',async()=>{
  workspace.destroy();initial=record({providers:[{name:'Bus Atlas',group:'Transport',mode:'all'}],transportBudget:{17:'5000',20:'4500.50'},transportCapacities:[8,17,20]});
  host.innerHTML=window.PrototypeDestinations.render(initial);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  const section=host.querySelector('[data-destination-block="providers"]');
  expect([...section.querySelectorAll('.destination-transport-budget dt')].map(node=>node.textContent)).toEqual(['17 places','20 places']);
  expect(section.querySelector('.destination-transport-budget dd').textContent).toMatch(/^5.000 MAD$/);
  const pen=section.querySelector('[data-destination-edit="providers"]');expect(pen.getAttribute('aria-label')).toBe('Modifier le budget transport');
  pen.click();await settle();
  expect(section.querySelector('form table').textContent).toContain('Bus Atlas');expect(section.querySelector('[data-destination-save]').getAttribute('aria-label')).toBe('Enregistrer le budget transport');
  expect([...section.querySelectorAll('[data-budget-capacity]')].map(node=>[node.dataset.budgetCapacity,node.value])).toEqual([['8',''],['17','5000'],['20','4500.50']]);
  expect(document.activeElement).toBe(section.querySelector('[data-budget-capacity="8"]'));
  input('transport_budget_8','3000');input('transport_budget_17','');submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'providers',{transportBudget:{8:'3000',17:'',20:'4500.50'}},{version:'v1',claims:{7:{token:'claim',revision:3}}});expect(workspace.hasDraft()).toBe(false);
});
const loadProviders=()=>window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/product-providers.js'),'utf8'));
test('Prestataires: applicability is written box by box on the provider, then the destination is read again (#644)',async()=>{
  loadProviders();workspace.destroy();
  const budget={transportBudget:{17:'5000'},transportCapacities:[17]},sent=[];
  initial=record({canEditProviders:true,providers:[{name:'Bus Atlas',group:'Transport',mode:'all'}],...budget});host.innerHTML=window.PrototypeDestinations.render(initial);
  callbacks.data.providers=jest.fn(async()=>[{id:8101,name:'Bus Atlas',group:'Transport',checked:true,mode:'all',active:true,version:'p1'},{id:8102,name:'Riad Ifrane',group:'Hébergement',checked:false,mode:'selected',active:true,version:'p2'}]);
  callbacks.data.setProvider=jest.fn(async(_id,row,checked)=>{sent.push([row.id,row.version,checked]);return {checked,mode:'selected',version:'p3'};});
  callbacks.data.destination=jest.fn(async()=>record({canEditProviders:true,providers:[{name:'Bus Atlas',group:'Transport',mode:'all'},{name:'Riad Ifrane',group:'Hébergement',mode:'selected'}],...budget}));
  workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  const section=host.querySelector('[data-destination-block="providers"]'),button=section.querySelector('[data-destination-providers]');
  expect(button.getAttribute('aria-label')).toBe('Modifier les prestataires applicables');expect(button.disabled).toBe(false);
  button.click();await settle();
  expect(callbacks.data.providers).toHaveBeenCalledWith(7);expect(section.querySelector('[data-destination-edit="providers"]')).toBeNull();
  expect(section.querySelector('.destination-transport-budget dd').textContent).toMatch(/^5.000 MAD$/);
  expect(section.querySelector('[data-provider-count]').textContent).toBe('1 applicable(s) sur 2.');expect(section.textContent).toContain('Applicable partout');
  const box=section.querySelector('[data-provider-id="8102"]');box.checked=true;box.dispatchEvent(new Event('change',{bubbles:true}));
  expect(workspace.busy()).toBe(true);expect(section.querySelector('[data-destination-providers-done]').disabled).toBe(true);
  await settle();
  expect(callbacks.data.setProvider.mock.calls[0][0]).toBe(7);expect(sent).toEqual([[8102,'p2',true]]);expect(callbacks.guardedAction).not.toHaveBeenCalled();
  expect(section.querySelector('[data-provider-status]').textContent).toBe('Applicabilité enregistrée.');expect(section.querySelector('[data-provider-count]').textContent).toBe('2 applicable(s) sur 2.');
  expect(workspace.busy()).toBe(false);workspace.sync(record({canEditProviders:true,version:'v2',...budget}));expect(section.querySelector('[data-provider-list]')).not.toBeNull();
  section.querySelector('[data-destination-providers-done]').click();await settle();
  expect(callbacks.data.destination).toHaveBeenCalledWith(7);expect(callbacks.onSaved).toHaveBeenCalled();expect(section.textContent).toContain('Riad Ifrane');
  expect(document.activeElement).toBe(section.querySelector('[data-destination-providers]'));expect(section.querySelector('[data-destination-edit="providers"]')).not.toBeNull();
});
test('Prestataires: applicability needs the provider roles and waits while the transport budget is edited',async()=>{
  loadProviders();expect(host.querySelector('[data-destination-providers]')).toBeNull();
  const locked=document.createElement('div');locked.innerHTML=window.PrototypeDestinations.render(record({canEditProviders:true,readOnly:true}));expect(locked.querySelector('[data-destination-providers]')).toBeNull();
  workspace.destroy();initial=record({canEditProviders:true,transportBudget:{},transportCapacities:[17]});host.innerHTML=window.PrototypeDestinations.render(initial);
  callbacks.data.providers=jest.fn(async()=>[]);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  click('[data-destination-edit="providers"]');await settle();expect(host.querySelector('[data-destination-providers]')).toBeNull();
  click('[data-destination-cancel]');await settle();expect(host.querySelector('[data-destination-providers]')).not.toBeNull();
  click('[data-destination-providers]');await settle();expect(callbacks.data.providers).toHaveBeenCalledTimes(1);expect(host.querySelector('[data-destination-edit="providers"]')).toBeNull();
  click('[data-destination-providers-done]');await settle();expect(callbacks.data.destination).not.toHaveBeenCalled();expect(host.querySelector('[data-provider-list]')).toBeNull();
});
test('transport budget: empty and read-only states, unchanged draft saves nothing, and a server change freezes the draft',async()=>{
  const section=host.querySelector('[data-destination-block="providers"]');
  expect(section.querySelector('.destination-transport-budget').textContent).toBe('Budget transport par véhiculeAucun budget');expect(section.textContent).toContain('Aucun prestataire applicable');
  const locked=document.createElement('div');locked.innerHTML=window.PrototypeDestinations.render(record({readOnly:true}));expect(locked.querySelector('[data-destination-edit="providers"]')).toBeNull();
  workspace.destroy();initial=record({transportBudget:{17:'5000'},transportCapacities:[17]});host.innerHTML=window.PrototypeDestinations.render(initial);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);
  click('[data-destination-edit="providers"]');await settle();submit();await settle();expect(callbacks.guardedAction).not.toHaveBeenCalled();expect(workspace.hasDraft()).toBe(false);
  click('[data-destination-edit="providers"]');await settle();input('transport_budget_17','5500');
  workspace.sync(record({version:'v2',transportBudget:{17:'6000'},transportCapacities:[17]}));
  expect(host.querySelector('[data-destination-error]').hidden).toBe(false);expect(host.querySelector('[name="transport_budget_17"]').value).toBe('5500');
  submit();await settle();expect(callbacks.guardedAction).not.toHaveBeenCalled();
});
// Field mode « Terrain » (#1057): programme template edited with the edition step editor, activity catalogue with prices.
const programmeSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/edition-field-programme.js'),'utf8');
const terrain=extra=>record({fieldProgramme:[
  {id:'s-1',jour:'1',heure:'06:30',etape:'Départ de Rabat',remarque:'Parking de la gare',lien_maps:'https://maps.example.test/rabat',consignes:[{id:'c-1',texte:'Vérifier les passeports'}]},
  {id:'s-2',jour:'1',heure:'',etape:'Déjeuner <b>libre</b>',remarque:'',lien_maps:'',consignes:[]},
  {id:'s-3',jour:'2',heure:'09:00',etape:'Kayak',remarque:'',lien_maps:'',consignes:[]}],
  fieldActivities:[{nom:'Kayak',prix:150.5,prix_achat:90},{nom:'Quad',prix:1200,prix_achat:800}],fieldKit:['Trousse de secours'],fieldWelcome:'Bienvenue {accompagnateur}',...extra});
const unsafeMaps=()=>terrain({fieldProgramme:terrain().fieldProgramme.map(step=>step.id==='s-2'?{...step,lien_maps:'javascript:alert(1)'}:step)});
const remount=next=>{workspace.destroy();initial=next;host.innerHTML=window.PrototypeDestinations.render(initial);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);return host.querySelector('[data-destination-block="field"]');};
const openTerrain=async(next=terrain())=>{window.eval(programmeSource);const section=remount(next);section.querySelector('[data-destination-edit="field"]').click();await settle();return section;};
const type=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));return node;};
const activityRows=section=>[...section.querySelectorAll('[data-sort-item="activities"]')];
test('Terrain read view: programme by day with only web Maps links, activities with both prices, then empty states',()=>{
  const section=remount(unsafeMaps());
  expect([...section.querySelectorAll('dt')].map(node=>node.textContent)).toEqual(['Programme terrain','Activités et tarifs','Contacts importants','Matériel accompagnateur','Message de bienvenue WhatsApp']);
  expect([...section.querySelectorAll('.destination-field-programme h4')].map(node=>node.textContent)).toEqual(['Jour 1','Jour 2']);
  expect([...section.querySelectorAll('.destination-field-programme > section:first-child > ol > li strong')].map(node=>node.textContent)).toEqual(['Départ de Rabat','Déjeuner <b>libre</b>']);
  expect(section.querySelector('.destination-field-programme b')).toBeNull();expect(section.querySelector('.destination-field-time').textContent).toBe('06:30');
  const links=section.querySelectorAll('.destination-field-programme a');expect(links).toHaveLength(1);
  expect(links[0].getAttribute('href')).toBe('https://maps.example.test/rabat');expect(links[0].getAttribute('aria-label')).toBe('Ouvrir dans Maps : Départ de Rabat (nouvel onglet)');
  expect(section.querySelector('[aria-label="Consignes"]').textContent).toBe('Vérifier les passeports');
  const prices=[...section.querySelectorAll('.destination-field-activities li')].map(node=>node.textContent);
  expect(prices[0]).toMatch(/^Kayak · vente 150,5\sMAD · achat 90\sMAD$/);expect(prices[1]).toMatch(/^Quad · vente 1.200\sMAD · achat 800\sMAD$/);
  const empty=remount(record());
  expect([...empty.querySelectorAll('dd')].map(node=>node.textContent)).toEqual(['Aucun programme','Aucune activité','Aucun contact','Aucun élément','Non renseigné']);
  const locked=document.createElement('div');locked.innerHTML=window.PrototypeDestinations.render(terrain({readOnly:true}));expect(locked.querySelector('[data-destination-edit="field"]')).toBeNull();
});
test('Terrain editor reuses the step editor, keeps step ids and saves only the catalogue and programme that changed',async()=>{
  const section=await openTerrain();
  expect([...section.querySelectorAll('.destination-list-editor > legend')].map(node=>node.textContent)).toEqual(['Programme terrain','Activités et tarifs','Contacts importants','Matériel accompagnateur']);
  expect([...section.querySelectorAll('[data-epg-step]')].map(node=>node.dataset.epgStep)).toEqual(['s-1','s-2','s-3']);
  expect([...section.querySelectorAll('input[data-activity]')].map(node=>node.value)).toEqual(['Kayak','150,50','90','Quad','1200','800']);
  expect(document.activeElement).toBe(section.querySelector('[name="jour"]'));
  section.querySelector('[data-author-action="add-activity"]').click();await settle();
  const row=activityRows(section)[2];expect(document.activeElement).toBe(row.querySelector('[data-activity="nom"]'));
  type(row.querySelector('[data-activity="nom"]'),' Tyrolienne ');type(row.querySelector('[data-activity="prix"]'),'200');type(row.querySelector('[data-activity="prix_achat"]'),'120,5');
  type(section.querySelectorAll('[name="etape"]')[2],'Kayak de mer');
  callbacks.data.saveSection.mockResolvedValueOnce(terrain({version:'v2',fieldActivities:[...terrain().fieldActivities,{nom:'Tyrolienne',prix:200,prix_achat:120.5}]}));
  submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'field',{
    fieldActivities:[{nom:'Kayak',prix:'150,50',prix_achat:'90',prestataire_id:null},{nom:'Quad',prix:'1200',prix_achat:'800',prestataire_id:null},{nom:'Tyrolienne',prix:'200',prix_achat:'120,5',prestataire_id:null}],
    fieldProgramme:[
      {id:'s-1',jour:'1',heure:'06:30',etape:'Départ de Rabat',remarque:'Parking de la gare',lien_maps:'https://maps.example.test/rabat',consignes:[{id:'c-1',texte:'Vérifier les passeports'}]},
      {id:'s-2',jour:'1',heure:'',etape:'Déjeuner <b>libre</b>',remarque:'',lien_maps:'',consignes:[]},
      {id:'s-3',jour:'2',heure:'09:00',etape:'Kayak de mer',remarque:'',lien_maps:'',consignes:[]}]},
    {version:'v1',claims:{7:{token:'claim',revision:3}}});
  expect(workspace.hasDraft()).toBe(false);
  expect(section.querySelectorAll('.destination-field-activities li')[2].textContent).toMatch(/^Tyrolienne · vente 200\sMAD · achat 120,5\sMAD$/);
});
test('Terrain save is blocked by an invalid step or price, the step editor naming the step at fault',async()=>{
  const section=await openTerrain(unsafeMaps());
  type(section.querySelector('[data-activity="prix"]'),'12,345');
  submit();await settle();
  expect(section.querySelector('[data-epg-error]').textContent).toMatch(/^Étape 2 : /);
  expect(document.activeElement).toBe(section.querySelectorAll('[name="lien_maps"]')[1]);
  type(document.activeElement,'https://maps.example.test/dejeuner');
  submit();await settle();
  expect(section.querySelector('[data-epg-error]').hidden).toBe(true);expect(section.querySelector('[data-activity="prix"]').validity.patternMismatch).toBe(true);
  expect(callbacks.guardedAction).not.toHaveBeenCalled();
  type(section.querySelector('[data-activity="prix"]'),'150,5');submit();await settle();
  expect(callbacks.data.saveSection.mock.calls[0][2].fieldActivities[0]).toEqual({nom:'Kayak',prix:'150,5',prix_achat:'90',prestataire_id:null});
});
test('removing an activity asks first, then hands focus to the next row or to « Ajouter une activité »',async()=>{
  const section=await openTerrain();
  callbacks.confirm.mockResolvedValueOnce(false);
  activityRows(section)[0].querySelector('[data-author-action="remove"]').click();await settle();
  expect(activityRows(section)).toHaveLength(2);
  activityRows(section)[0].querySelector('[data-author-action="remove"]').click();await settle();
  expect(callbacks.confirm).toHaveBeenLastCalledWith('Supprimer cet élément ?','Il sera retiré après l’enregistrement de la section.');
  expect(activityRows(section).map(row=>row.querySelector('[data-activity="nom"]').value)).toEqual(['Quad']);
  expect(document.activeElement).toBe(activityRows(section)[0].querySelector('[data-activity="nom"]'));
  activityRows(section)[0].querySelector('[data-author-action="remove"]').click();await settle();
  expect(activityRows(section)).toHaveLength(0);expect(document.activeElement).toBe(section.querySelector('[data-author-action="add-activity"]'));
  submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'field',{fieldActivities:[]},expect.any(Object));
});
test('the catalogue stops at 50 activities after the section lock pass, and frees a place when one is removed',async()=>{
  const section=await openTerrain(terrain({fieldActivities:Array.from({length:50},(_,index)=>({nom:'Activité '+index,prix:index,prix_achat:0}))}));
  const add=section.querySelector('[data-author-action="add-activity"]');
  expect(add.disabled).toBe(true);
  add.disabled=false;add.click();await settle();expect(activityRows(section)).toHaveLength(50);
  activityRows(section)[0].querySelector('[data-author-action="remove"]').click();await settle();
  expect(activityRows(section)).toHaveLength(49);expect(add.disabled).toBe(false);
});
// 2026-12-08: an activity may name the provider who runs it; « Contacts importants » per destination.
const providers=[{id:900,label:'Atlas Quad',group:'Activités'},{id:901,label:'Riad Imlil',group:'Hébergement'}];
test('Terrain read view names an activity’s provider and lists the important contacts with a call link',()=>{
  const section=remount(terrain({fieldProviders:providers,fieldActivities:[{nom:'Quad',prix:350,prix_achat:200,prestataire_id:900},{nom:'Kayak',prix:150,prix_achat:90,prestataire_id:null}],
    fieldContacts:[{nom:'Gendarmerie d’Imlil',telephone:'+212 5 24 48 56 12',note:'Poste à l’entrée'},{nom:'Police',telephone:'19',note:''}]}));
  const activities=[...section.querySelectorAll('.destination-field-activities li')].map(node=>node.textContent);
  expect(activities[0]).toMatch(/^Quad · vente 350\sMAD · achat 200\sMAD ·  Atlas Quad$/);expect(activities[1]).toMatch(/^Kayak · vente 150\sMAD · achat 90\sMAD$/);
  expect([...section.querySelectorAll('.destination-field-contacts li')].map(node=>node.textContent)).toEqual(['Gendarmerie d’Imlil · +212 5 24 48 56 12 · Poste à l’entrée','Police · 19']);
  expect([...section.querySelectorAll('.destination-field-contacts a')].map(node=>node.getAttribute('href'))).toEqual(['tel:+212524485612','tel:19']);
});
test('Terrain editor links an activity to a provider and saves the destination’s important contacts',async()=>{
  const section=await openTerrain(terrain({fieldProviders:providers,fieldActivities:[{nom:'Quad',prix:350,prix_achat:200,prestataire_id:900},{nom:'Kayak',prix:150,prix_achat:90,prestataire_id:null}]}));
  const selects=[...section.querySelectorAll('select[data-activity="prestataire_id"]')];
  expect(selects.map(select=>select.value)).toEqual(['900','']);
  expect([...selects[1].options].map(option=>option.textContent)).toEqual(['Aucun','Atlas Quad · Activités','Riad Imlil · Hébergement']);
  selects[1].value='901';selects[1].dispatchEvent(new Event('change',{bubbles:true}));
  section.querySelector('[data-author-action="add-contact"]').click();await settle();
  const contact=section.querySelector('[data-sort-item="contacts"]');expect(document.activeElement).toBe(contact.querySelector('[data-contact="nom"]'));
  type(contact.querySelector('[data-contact="nom"]'),' Gendarmerie ');type(contact.querySelector('[data-contact="telephone"]'),'appeler');
  submit();await settle();
  expect(contact.querySelector('[data-contact="telephone"]').validity.patternMismatch).toBe(true);expect(callbacks.guardedAction).not.toHaveBeenCalled();
  type(contact.querySelector('[data-contact="telephone"]'),'+212 5 24 48 56 12');
  submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'field',{
    fieldActivities:[{nom:'Quad',prix:'350',prix_achat:'200',prestataire_id:900},{nom:'Kayak',prix:'150',prix_achat:'90',prestataire_id:901}],
    fieldContacts:[{nom:'Gendarmerie',telephone:'+212 5 24 48 56 12',note:''}]},expect.any(Object));
});
test('important contacts stop at 30 and a removed one hands focus to « Ajouter un contact »',async()=>{
  const section=await openTerrain(terrain({fieldContacts:Array.from({length:30},(_,index)=>({nom:'Contact '+index,telephone:'19',note:''}))}));
  const add=section.querySelector('[data-author-action="add-contact"]'),rows=()=>[...section.querySelectorAll('[data-sort-item="contacts"]')];
  expect(add.disabled).toBe(true);
  rows()[29].querySelector('[data-author-action="remove"]').click();await settle();
  expect(rows()).toHaveLength(29);expect(add.disabled).toBe(false);expect(document.activeElement).toBe(rows()[28].querySelector('[data-contact="nom"]'));
});
test('the step editor is loaded once on first use; a failed load is shown and a new attempt loads it',async()=>{
  const load=jest.fn().mockRejectedValueOnce(Error('L’éditeur du programme est indisponible. Réessayez.')).mockImplementation(async()=>{window.eval(programmeSource);});
  window.CrmNextHost={scriptLoader:jest.fn(()=>load)};
  const section=remount(terrain());
  section.querySelector('[data-destination-edit="field"]').click();await settle();
  expect(window.CrmNextHost.scriptLoader).toHaveBeenCalledWith({error:'L’éditeur du programme est indisponible. Réessayez.'});expect(load).toHaveBeenCalledWith('edition-field-programme.js');
  expect(section.querySelector('[data-destination-error] span').textContent).toBe('L’éditeur du programme est indisponible. Réessayez.');
  expect(section.querySelector('[data-destination-save]').disabled).toBe(true);
  section.querySelector('[data-destination-cancel]').click();await settle();
  section.querySelector('[data-destination-edit="field"]').click();await settle();
  expect(window.CrmNextHost.scriptLoader).toHaveBeenCalledTimes(1);expect(load).toHaveBeenCalledTimes(2);
  expect(section.querySelectorAll('[data-epg-step]')).toHaveLength(3);expect(section.querySelector('[data-destination-save]').disabled).toBe(false);
});

const videoSource=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-videos.js'),'utf8');
describe('customer videos (#1851)',()=>{
  const video=(id,common)=>({id,name:id+'.mp4',common,cover:'https://example.test/'+id+'.jpg'}),library=[video('un',true),video('deux',true),video('trois',false)];
  const videos=extra=>record({clientVideos:[],clientVideoLibrary:library,...extra});
  const section=()=>host.querySelector('[data-destination-block="videos"]'),names=()=>[...section().querySelectorAll('[data-video-id] strong')].map(node=>node.textContent);
  const mountVideos=value=>{workspace.destroy();initial=value;host.innerHTML=window.PrototypeDestinations.render(initial);callbacks.data.videos=jest.fn(async()=>({videos:library.map(item=>({...item,uses:0})),maxBytes:1048576}));callbacks.data.destination.mockResolvedValue(value);workspace=window.PrototypeDestinations.mount(host,initial,callbacks);};
  beforeEach(()=>window.eval(videoSource));afterEach(()=>{delete window.TriplanDestinationVideos;});
  test('the section names its origin and shows the covers in order',()=>{
    mountVideos(videos());expect(section().textContent).toContain('Sélection commune');expect([...section().querySelectorAll('img')].map(node=>node.src)).toEqual(['https://example.test/un.jpg','https://example.test/deux.jpg']);
    mountVideos(videos({clientVideos:['trois','un']}));expect(section().textContent).toContain('Vidéos propres à ce programme');expect([...section().querySelectorAll('img')].map(node=>node.src)).toEqual(['https://example.test/trois.jpg','https://example.test/un.jpg']);
  });
  test('a programme starts from the common selection, then keeps its own order',async()=>{
    mountVideos(videos());click('[data-destination-edit="videos"]');await settle();expect(names()).toEqual([]);
    click('[data-author-action="own-videos"]');expect(names()).toEqual(['un.mp4','deux.mp4']);
    click('[data-author-action="add-video"]');expect(names()).toEqual(['un.mp4','deux.mp4','trois.mp4']);
    section().querySelector('[data-author-action="remove-video"]').click();expect(names()).toEqual(['deux.mp4','trois.mp4']);
    section().querySelector('[data-author-drag]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
    submit();await settle();expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'videos',{clientVideos:['trois','deux']},expect.objectContaining({version:'v1'}));
  });
  test('returning to the common selection saves an empty choice',async()=>{
    mountVideos(videos({clientVideos:['trois']}));click('[data-destination-edit="videos"]');await settle();click('[data-author-action="common-videos"]');
    submit();await settle();expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'videos',{clientVideos:[]},expect.anything());
  });
  test('a video deleted in the library leaves the open choice, and a new one can be added at once',async()=>{
    mountVideos(videos({clientVideos:['trois','un']}));click('[data-destination-edit="videos"]');await settle();
    window.TriplanDestinationVideos.open=jest.fn(async()=>({videos:[video('un',true),video('quatre',false)].map(item=>({...item,uses:0})),maxBytes:1048576}));
    callbacks.data.destination.mockResolvedValue(videos({version:'v2',clientVideos:['un'],clientVideoLibrary:[video('un',true),video('quatre',false)]}));
    click('[data-catalogue-kind="videos"]');await settle();await settle();
    expect(names()).toEqual(['un.mp4']);expect(section().querySelector('.destination-video-free').textContent).toContain('quatre.mp4');
    click('[data-author-action="add-video"]');submit();await settle();expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'videos',{clientVideos:['un','quatre']},expect.objectContaining({version:'v2'}));
  });
  test('the record session re-reads its copy before the page takes a change made outside its save',async()=>{
    mountVideos(videos({clientVideos:['trois','un']}));const refresh=jest.fn(async()=>{});callbacks.getSession=()=>({refresh});
    const fresh=videos({version:'v2',clientVideos:['un'],clientVideoLibrary:[video('un',true)]});callbacks.data.destination.mockResolvedValue(fresh);
    await workspace.videos({videos:[{...video('un',true),uses:1}],maxBytes:1});await settle();
    expect(refresh).toHaveBeenCalledTimes(1);expect(callbacks.onSaved).toHaveBeenCalledWith(fresh);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(callbacks.onSaved.mock.invocationCallOrder[0]);
  });
  test('the library opened from the list refreshes the open destination and its draft, and an unchanged library reads nothing',async()=>{
    mountVideos(videos({clientVideos:['trois','un']}));await workspace.videos({videos:library.map(item=>({...item,uses:1})),maxBytes:1});expect(callbacks.data.destination).not.toHaveBeenCalled();
    click('[data-destination-edit="identity"]');await settle();input('shortTitle','Brouillon');
    callbacks.data.destination.mockResolvedValue(videos({clientVideos:['un'],clientVideoLibrary:[{...video('un',true),cover:'https://example.test/new.jpg'}]}));
    await workspace.videos({videos:[{...video('un',true),cover:'https://example.test/new.jpg',uses:1}],maxBytes:1});
    expect([...section().querySelectorAll('img')].map(node=>node.src)).toEqual(['https://example.test/new.jpg']);expect(host.querySelector('[name="shortTitle"]').value).toBe('Brouillon');expect(workspace.hasDraft()).toBe(true);
    callbacks.data.destination.mockRejectedValue(Error('Hors ligne.'));await workspace.videos({videos:[],maxBytes:1});expect(callbacks.notify).toHaveBeenLastCalledWith(expect.stringContaining('Hors ligne.'));
  });
  test('a choice changed by a colleague meanwhile still blocks the save',async()=>{
    mountVideos(videos({clientVideos:['un']}));click('[data-destination-edit="videos"]');await settle();
    window.TriplanDestinationVideos.open=jest.fn(async()=>({videos:[...library,video('quatre',false)],maxBytes:1048576}));callbacks.data.destination.mockResolvedValue(videos({version:'v2',clientVideos:['trois']}));
    click('[data-catalogue-kind="videos"]');await settle();await settle();click('[data-author-action="add-video"]');submit();await settle();
    expect(callbacks.data.saveSection).not.toHaveBeenCalled();expect(section().querySelector('[data-destination-error]').textContent).toContain('Cette section a changé');
  });
});
