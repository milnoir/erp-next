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
afterEach(()=>{workspace.destroy();document.body.replaceChildren();delete window.PrototypeDestinations;delete window.TriplanRichEditor;delete window.CrmDestinationPhotos;delete window.CrmMediaLibrary;delete window.CrmMediaCrop;});
const click=selector=>host.querySelector(selector).click();
const input=(name,value)=>{const node=host.querySelector('[name="'+name+'"]');node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));return node;};
const submit=()=>host.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
test('renders real data, unknowns, safe rich content and scoped authoring controls',()=>{
  expect(host.textContent).toContain('0 MAD');expect(host.textContent).toContain('Transport');expect(host.querySelector('[data-destination-edit="offer"]')).not.toBeNull();
  expect(window.PrototypeDestinations.rich('<script>alert(1)</script><img src="javascript:x" onerror="x"><a href="https://example.test" onclick="x">link</a>')).not.toMatch(/script|onerror|onclick|javascript/);
  expect(host.querySelector('.destination-rich-read img').src).toBe('https://example.test/photo.jpg');expect(host.querySelectorAll('[data-destination-block]')).toHaveLength(12);expect(host.querySelector('[data-destination-block="field"]')).not.toBeNull();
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
  expect(host.querySelector('.identity-actions a').href).toBe('https://example.test/destination/atlas/?preview=true');expect(host.querySelector('.identity-actions a').rel).toContain('noopener');
  expect(host.querySelector('[data-destination-block=photos]')).toBeNull();click('[data-destination-edit=identity]');input('name','Renamed');
  photoValues={...photoValues,imageCrop:{attachmentId:41,x:45,y:55,zoom:1,mobile:{x:10,y:80,zoom:2}}};submit();await settle();
  expect(callbacks.data.saveSection).toHaveBeenCalledWith(7,'identity',{name:'Renamed',imageCrop:photoValues.imageCrop},{version:'v1',claims:{7:{token:'claim',revision:3}}});expect(workspace.hasDraft()).toBe(false);
  workspace.sync(record({previewUrl:'javascript:alert(1)'}));expect(host.querySelector('.identity-actions a')).toBeNull();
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
