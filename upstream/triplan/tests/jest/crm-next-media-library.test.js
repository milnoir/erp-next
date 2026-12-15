const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/media-library.js'),'utf8');
const reducedMotion={matches:false,addEventListener:jest.fn()};
beforeAll(()=>{
  window.matchMedia=jest.fn(()=>reducedMotion);
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/segments.js'),'utf8'));
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/vendor/motion.js'),'utf8'));
});
const item=(id=7,patch={})=>({id,title:'Photo '+id,alt:'Vue',caption:'Légende',description:'Description',url:'https://example.test/'+id+'.jpg',width:800,height:600,mime:'image/jpeg',folders:[],version:'v1',canEdit:true,...patch});
const tick=async()=>{for(let i=0;i<25;i++)await Promise.resolve();};
let library,api,rows,requests,confirm;
const click=text=>{const b=[...library.element.querySelectorAll('button')].find(node=>(node.textContent===text||node.getAttribute('aria-label')===text)&&!node.hidden);if(!b)throw Error('Missing '+text);b.click();};
const organize=name=>library.element.querySelector('.crm-media-folders [aria-label="'+name+'"]').dispatchEvent(new KeyboardEvent('keydown',{key:'m',altKey:true,bubbles:true,cancelable:true}));
const edit=(name,value)=>{const node=library.element.querySelector('[name="'+name+'"]');node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));return node;};
const submit=()=>library.element.querySelector('.crm-media-detail form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
const response=data=>({ok:true,status:200,json:async()=>({success:true,data})});
const pointer=(type,x=60,y=120,extra={})=>{const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{button:0,pointerId:71,pointerType:'mouse',clientX:x,clientY:y,...extra});return event;};
const dragImage=(targetId=5)=>{const image=library.element.querySelector('[data-image-id="7"]'),target=library.element.querySelector('.crm-media-folders [data-folder-id="'+targetId+'"]');document.elementFromPoint=()=>target;image.dispatchEvent(pointer('pointerdown',0,0));document.dispatchEvent(pointer('pointermove'));return {image,target};};
beforeEach(()=>{
  localStorage.clear();reducedMotion.matches=false;document.documentElement.dataset.input='keyboard';document.documentElement.classList.remove('reduce-motion');
  document.body.replaceChildren();window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:jest.fn(()=> 'test-uuid-12345678901234567890')});
  window.TriplanNextConfig={ajaxUrl:'/ajax',nonce:'test-nonce'};rows=[item(7),item(8)];requests=[];confirm=jest.fn(async()=>true);
  api=jest.fn(async(op,body)=>op==='list'?{items:rows,folders:[{id:3,name:'Montagne',parent:0,count:2},{id:4,name:'Atlas',parent:3,count:0},{id:5,name:'Mer',parent:0,count:0}],foldersVersion:'tree-v1',folderTotals:{all:2,unfiled:0},page:1,pages:1,total:rows.length,canUpload:true,canOrganize:true,drive:{configured:false,canConfigure:false}}:op==='items'?{items:JSON.parse(body.get('ids')).map(id=>rows.find(row=>row.id===id))}:{});
  window.fetch=jest.fn(async(url,options)=>{requests.push(options.body);return response(await api(options.body.get('operation'),options.body));});
  window.eval(fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8')); // after the fetch stub (#1187)
  window.eval(source);
});
afterEach(async()=>{await library?.remove?.();window.TriplanUiMotion.stop();document.body.replaceChildren();delete window.CrmMediaLibrary;delete window.google;delete window.gapi;delete window.PrototypeControls;});
const open=async options=>{library=window.CrmMediaLibrary.open({scope:'destination',recordId:42,confirm,...options});await tick();};
test('list rows show server-local update time and verified editor as literal accessible text',async()=>{
  rows=[item(7,{lastUpdate:{at:'2026-11-23T13:30:00Z',formatted:'23/11/2026 14:30',editor:{id:2,name:'Amina <équipe>'}}})];
  await open();click('Liste');const image=library.element.querySelector('[data-image-id="7"]'),update=image.querySelector('.crm-media-image-update');
  expect(update.textContent).toBe('Modifiée le 23/11/2026 14:30 · Amina <équipe>');expect(update.querySelector('time').dateTime).toBe('2026-11-23T13:30:00Z');
  expect(update.children).toHaveLength(1);expect(image.getAttribute('aria-describedby')).toBe(update.id);
  click('Grille');expect(library.element.querySelector('[data-image-id="7"]')).toBe(image);
});
test('unknown historical editors never fall back to the uploader and missing dates stay explicit',async()=>{
  rows=[item(7,{authorName:'Uploader',lastUpdate:{at:'2026-11-18T10:00:00Z',formatted:'18/11/2026 11:00',editor:null}}),item(8)];
  await open();click('Liste');const updates=[...library.element.querySelectorAll('.crm-media-image-update')];
  expect(updates[0].textContent).toBe('Modifiée le 18/11/2026 11:00 · Auteur non renseigné');expect(updates[1].textContent).toBe('Date non renseignée · Auteur non renseigné');
  expect(updates[1].querySelector('time').hasAttribute('datetime')).toBe(false);
});
test('shared view segments preserve selected nodes and metadata drafts, and remember only the view',async()=>{
  rows=[item(7,{title:'Atlas <été>',folders:[3],filesizeHumanReadable:'84 Ko'}),item(8)];
  await open({multiple:true,selectedIds:[8]});
  const image=library.element.querySelector('[data-image-id="7"]');image.click();await tick();
  const draft=edit('alt','Texte non enregistré'),before=requests.length;
  click('Liste');
  expect(library.element.querySelector('.crm-media-grid').dataset.view).toBe('list');
  expect(library.element.querySelector('[data-image-id="7"]')).toBe(image);
  expect(library.element.querySelector('[name=alt]')).toBe(draft);expect(draft.value).toBe('Texte non enregistré');
  expect(library.hasDraft()).toBe(true);expect(requests).toHaveLength(before);expect(confirm).not.toHaveBeenCalled();
  expect(image.getAttribute('aria-pressed')).toBe('true');expect(image.querySelector('.crm-media-image-name').textContent).toBe('Atlas <été>');
  expect(image.querySelector('.crm-media-image-meta').textContent).toBe('800 × 600 · 84 Ko');expect(image.querySelector('.crm-media-image-folder').textContent).toBe('Montagne');
  expect(localStorage.getItem('triplan-next-media-view')).toBe('list');expect(localStorage.length).toBe(1);
  await library.remove();await open();expect(library.element.querySelector('.crm-media-grid').dataset.view).toBe('list');
  const list=library.element.querySelector('[data-segment-value=list]');list.focus();list.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
  expect(document.activeElement.dataset.segmentValue).toBe('grid');expect(library.element.querySelector('.crm-media-grid').dataset.view).toBe('grid');
});
test('view switching retains the current search, folder and page without rereading the catalogue',async()=>{
  const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{const result=await original(op,body);return op==='list'?{...result,pages:3}:result;});
  await open();click('Montagne');await tick();jest.useFakeTimers();
  try{
    const search=library.element.querySelector('[type=search]');search.value='Atlas';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(201);await tick();
    click('Suivant');await tick();const before=requests.length;click('Liste');expect(requests).toHaveLength(before);expect(search.value).toBe('Atlas');
    expect(library.element.querySelector('.crm-media-pager').textContent).toContain('2 / 3');
    click('Suivant');await tick();expect(requests.at(-1).get('folder')).toBe('3');expect(requests.at(-1).get('search')).toBe('Atlas');expect(requests.at(-1).get('page')).toBe('3');
    expect(library.element.querySelector('.crm-media-grid').dataset.view).toBe('list');
  }finally{jest.useRealTimers();}
});
test('invalid or unavailable preference storage does not prevent media selection',async()=>{
  localStorage.setItem('triplan-next-media-view','unexpected');await open();expect(library.element.querySelector('.crm-media-grid').dataset.view).toBe('grid');await library.remove();
  const get=jest.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error('Storage disabled');}),set=jest.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error('Storage disabled');});
  try{await open();click('Liste');library.element.querySelector('[data-image-id="7"]').click();await tick();expect(library.element.querySelector('[data-image-id="7"]').getAttribute('aria-pressed')).toBe('true');}finally{get.mockRestore();set.mockRestore();}
});
function mockDropAnimation(){
  const animations=[],previous=Element.prototype.animate;
  Element.prototype.animate=jest.fn(function(frames,options){let finish,reject;const animation={node:this,frames,options,finished:new Promise((resolve,no)=>{finish=resolve;reject=no;}),cancel:jest.fn(()=>reject(Error('cancelled'))),finish:()=>finish()};animations.push(animation);return animation;});
  return {animations,restore:()=>{Element.prototype.animate=previous;}};
}
test.each(['Grille','Liste'])('image drag in %s follows the pointer with an inert icon and cancels without writes',async view=>{
  await open();click(view);const before=requests.length;
  const {image}=dragImage(),ghost=library.element.querySelector('.crm-media-folder-ghost');
  expect(ghost.querySelector('.fa-solid.fa-image')).not.toBeNull();
  expect(ghost.matches('.crm-media-image')).toBe(false);expect(ghost.querySelector('img,button')).toBeNull();
  expect(ghost.getAttribute('aria-hidden')).toBe('true');expect(ghost.inert).toBe(true);
  expect(ghost.style.transform).toBe('translate3d(70px,130px,0)');
  document.dispatchEvent(pointer('pointermove',180,240));expect(ghost.style.transform).toBe('translate3d(190px,250px,0)');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await tick();
  expect(ghost.isConnected).toBe(false);expect(library.element.querySelector('[data-drop]')).toBeNull();
  expect(library.element.querySelector('[data-image-id="7"]')).toBe(image);expect(requests).toHaveLength(before);
});
function dropWithGeometry(){
  const {target}=dragImage(),ghost=library.element.querySelector('.crm-media-folder-ghost');
  target.getBoundingClientRect=()=>({left:20,top:200,width:170,height:40});ghost.getBoundingClientRect=()=>({left:70,top:130,width:140,height:150});
  document.dispatchEvent(pointer('pointerup'));return {target,ghost};
}
test('drop travels to the folder then waits for server confirmation before settling; success never blocks interaction',async()=>{
  await open();const motion=mockDropAnimation(),original=api.getMockImplementation();let finishSave;
  api.mockImplementation(async(op,body)=>op==='save'?new Promise(resolve=>{finishSave=resolve;}):original(op,body));
  try{
    const {ghost,target}=dropWithGeometry();await tick();
    expect(motion.animations).toHaveLength(1);expect(motion.animations[0].options).toMatchObject({duration:200,easing:'ease-out'});
    expect(motion.animations[0].frames[1]).toMatchObject({transform:'translate3d(35px,145px,0) scale(.16)',opacity:0});
    expect(target.dataset.imageDrop).toBe('pending');expect(library.element.querySelector('[data-image-drop=success]')).toBeNull();expect(library.busy()).toBe(true);
    motion.animations[0].finish();await tick();expect(ghost.isConnected).toBe(false);expect(target.dataset.imageDrop).toBe('pending');
    finishSave({item:item(7,{folders:[5],version:'v2'})});await tick();
    expect(library.element.querySelector('[data-image-drop=success] .fa-check')).not.toBeNull();expect(motion.animations.slice(1).every(animation=>animation.options.duration===180)).toBe(true);expect(library.busy()).toBe(false);
    const success=motion.animations.slice(1);dragImage();expect(success.every(animation=>animation.cancel.mock.calls.length===1)).toBe(true);
    document.dispatchEvent(pointer('pointercancel'));await tick();expect(library.element.querySelector('[data-image-drop]')).toBeNull();expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();
  }finally{motion.restore();}
});
test.each(['class','system'])('reduced motion (%s) keeps pending and confirmed feedback without spatial animation',async mode=>{
  await open();if(mode==='class')document.documentElement.classList.add('reduce-motion');else reducedMotion.matches=true;
  const motion=mockDropAnimation(),original=api.getMockImplementation();let finishSave;
  api.mockImplementation(async(op,body)=>op==='save'?new Promise(resolve=>{finishSave=resolve;}):original(op,body));
  try{dropWithGeometry();await tick();expect(library.element.querySelector('[data-image-drop=pending]')).not.toBeNull();expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();finishSave({item:item(7,{folders:[5]})});await tick();expect(motion.animations).toHaveLength(0);expect(library.element.querySelector('[data-image-drop=success] .fa-check')).not.toBeNull();}finally{motion.restore();document.documentElement.classList.remove('reduce-motion');reducedMotion.matches=false;}
});
test('keyboard interruption cancels an in-flight drop and server completion stays immediate',async()=>{
  await open();const motion=mockDropAnimation(),original=api.getMockImplementation();let finishSave;
  api.mockImplementation(async(op,body)=>op==='save'?new Promise(resolve=>{finishSave=resolve;}):original(op,body));
  try{const {ghost}=dropWithGeometry();await tick();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));await tick();expect(motion.animations[0].cancel).toHaveBeenCalled();expect(ghost.isConnected).toBe(false);finishSave({item:item(7,{folders:[5]})});await tick();expect(motion.animations).toHaveLength(1);expect(library.element.querySelector('[data-image-drop=success] .fa-check')).not.toBeNull();}finally{motion.restore();}
});
test('a rejected or uncertain move removes pending animation and never acknowledges success',async()=>{
  await open();const motion=mockDropAnimation(),original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{if(op==='save')throw Error('Lost response');return original(op,body);});
  try{dropWithGeometry();await tick();expect(motion.animations[0].cancel).toHaveBeenCalled();expect(library.element.querySelector('[data-image-drop]')).toBeNull();expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(library.element.querySelector('.crm-media-status').getAttribute('role')).toBe('alert');expect(library.busy()).toBe(false);}finally{motion.restore();}
});
test('disposal cancels drop motion and late write completion cannot repaint the removed picker',async()=>{
  await open();const motion=mockDropAnimation(),original=api.getMockImplementation();let finishSave;
  api.mockImplementation(async(op,body)=>op==='save'?new Promise(resolve=>{finishSave=resolve;}):original(op,body));
  try{dropWithGeometry();await tick();await library.remove();expect(motion.animations[0].cancel).toHaveBeenCalled();finishSave({item:item(7,{folders:[5]})});await tick();expect(document.querySelector('.crm-media-library')).toBeNull();expect(requests.filter(body=>body.get('operation')==='list')).toHaveLength(1);expect(motion.animations).toHaveLength(1);}finally{motion.restore();}
});
test('confirmed move with a failed catalogue refresh preserves success and offers a read-only retry',async()=>{
  await open();const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{if(op==='save')return {item:item(7,{folders:[5]})};if(op==='list')throw Error('Read unavailable');return original(op,body);});
  dragImage();document.dispatchEvent(pointer('pointerup'));await tick();expect(library.element.querySelector('.crm-media-status').textContent).toBe('Image déplacée. Actualisez la liste.');expect(library.element.querySelector('[data-image-drop=success]')).not.toBeNull();
  api.mockImplementation(original);click('Réessayer');await tick();expect(requests.filter(body=>body.get('operation')==='save')).toHaveLength(1);expect(library.busy()).toBe(false);
});
test('explorer shows only immediate child folders, retains counts and navigates with a separate move action',async()=>{
  await open();expect(library.element.querySelector('.crm-media-folder-handle')).toBeNull();const children=()=>[...library.element.querySelectorAll('.crm-media-child-folder')].map(node=>Number(node.dataset.folderId));expect(children()).toEqual([3,5]);library.element.querySelector('.crm-media-child-folder [aria-label="Montagne"]').click();await tick();expect(children()).toEqual([4]);expect(requests.at(-1).get('folder')).toBe('3');click('Déplacer le dossier « Montagne »');expect(library.element.querySelector('.crm-media-folder-organizer')).not.toBeNull();click('Dossier parent');await tick();expect(children()).toEqual([3,5]);expect(requests.at(-1).get('page')).toBe('1');
});
test('child-folder navigation cannot discard a metadata draft silently',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('alt','Keep');confirm.mockResolvedValue(false);library.element.querySelector('.crm-media-child-folder [aria-label="Montagne"]').click();await tick();expect(library.hasDraft()).toBe(true);expect(library.element.querySelector('[name=alt]').value).toBe('Keep');expect(requests.filter(body=>body.get('operation')==='list')).toHaveLength(1);
});
test('touch movement before the hold remains scrolling, and a held cancelled drag never writes',async()=>{
  await open();jest.useFakeTimers();const label=library.element.querySelector('.crm-media-folders [aria-label="Atlas"]'),target=library.element.querySelector('[data-folder-id="5"]');target.getBoundingClientRect=()=>({top:100,height:40});document.elementFromPoint=()=>target;const event=(type,x,y)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.assign(e,{button:0,pointerId:7,pointerType:'touch',clientX:x,clientY:y});return e;};try{label.dispatchEvent(event('pointerdown',0,0));document.dispatchEvent(event('pointermove',5,30));jest.advanceTimersByTime(210);expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();label.dispatchEvent(event('pointerdown',0,0));jest.advanceTimersByTime(210);document.dispatchEvent(event('pointermove',60,120));expect(target.dataset.drop).toBe('inside');document.dispatchEvent(event('pointercancel',60,120));expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(requests.some(body=>body.get('operation')==='folder_move')).toBe(false);}finally{jest.useRealTimers();}
});
test('loads the scoped library without loading Google scripts or automatically authorizing',async()=>{
  await open();expect(requests[0].get('scope')).toBe('destination');expect(requests[0].get('record_id')).toBe('42');expect(requests[0].get('nonce')).toBe('test-nonce');expect(document.querySelector('script[src*="google"]')).toBeNull();expect(library.element.querySelectorAll('[data-image-id]')).toHaveLength(2);expect(library.element.querySelector('[type=file]').multiple).toBe(false);
});
test('image drop preserves freshly read metadata and uses the authoritative version and folder scope',async()=>{
  await open({selectedIds:[7]});const original=api.getMockImplementation();
  api.mockImplementation(async(op,body)=>op==='items'?{items:[item(7,{title:'Updated elsewhere',alt:'Fresh alt',caption:'Fresh caption',description:'Fresh description',version:'v9'})]}:op==='save'?{item:item(7,{folders:[5],version:'v10'})}:original(op,body));
  const {target}=dragImage();expect(target.dataset.drop).toBe('inside');document.dispatchEvent(pointer('pointerup'));await tick();
  const save=requests.find(body=>body.get('operation')==='save');expect(JSON.parse(save.get('input'))).toEqual({title:'Updated elsewhere',alt:'Fresh alt',caption:'Fresh caption',description:'Fresh description',version:'v9',folder:5});expect(save.get('scope')).toBe('destination');expect(save.get('record_id')).toBe('42');
  expect(requests.map(body=>body.get('operation'))).toEqual(['list','items','save','list']);expect(library.element.querySelector('[data-drop]')).toBeNull();expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(library.element.querySelector('[data-image-id="7"]').getAttribute('aria-pressed')).toBe('true');expect(library.busy()).toBe(false);
});
test('image drop into Sans dossier clears assignment, while Toutes les images is not a writable folder',async()=>{
  await open();dragImage(0);document.dispatchEvent(pointer('pointerup'));await tick();expect(requests.some(body=>body.get('operation')==='save')).toBe(false);
  const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>op==='save'?{item:item(7)}:original(op,body));dragImage(-1);document.dispatchEvent(pointer('pointerup'));await tick();expect(JSON.parse(requests.find(body=>body.get('operation')==='save').get('input')).folder).toBe(0);
});
test.each(['pointercancel','Escape','outside'])('image drag %s leaves assignment and metadata unchanged',async ending=>{
  await open();dragImage();if(ending==='Escape')document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));else if(ending==='pointercancel')document.dispatchEvent(pointer('pointercancel'));else{document.elementFromPoint=()=>null;document.dispatchEvent(pointer('pointermove',700,700));document.dispatchEvent(pointer('pointerup',700,700));}await tick();expect(requests.map(body=>body.get('operation'))).toEqual(['list']);expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(library.element.querySelector('[data-drop]')).toBeNull();
});
test('image drag respects declined metadata-discard confirmation and fresh write permissions',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('alt','My draft');confirm.mockResolvedValue(false);dragImage();document.dispatchEvent(pointer('pointerup'));await tick();expect(requests.some(body=>body.get('operation')==='save')).toBe(false);expect(library.element.querySelector('[name=alt]').value).toBe('My draft');
  confirm.mockResolvedValue(true);api.mockResolvedValueOnce({items:[item(7,{canEdit:false})]});dragImage();document.dispatchEvent(pointer('pointerup'));await tick();expect(library.element.textContent).toContain('ne peut pas être déplacée');expect(requests.some(body=>body.get('operation')==='save')).toBe(false);
});
test('uncertain image move blocks replay and retry only rereads before permitting another move',async()=>{
  await open();const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{if(op==='save')throw Error('Lost response');return original(op,body);});dragImage();document.dispatchEvent(pointer('pointerup'));await tick();expect(requests.filter(body=>body.get('operation')==='save')).toHaveLength(1);
  dragImage();document.dispatchEvent(pointer('pointerup'));await tick();expect(requests.filter(body=>body.get('operation')==='save')).toHaveLength(1);click('Réessayer');await tick();expect(requests.filter(body=>body.get('operation')==='save')).toHaveLength(1);expect(requests.filter(body=>body.get('operation')==='items')).toHaveLength(2);expect(library.busy()).toBe(false);
});
test('closing after the pre-move read prevents a late response from initiating an image write',async()=>{
  await open();let finish;api.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));dragImage();document.dispatchEvent(pointer('pointerup'));await tick();await library.remove();finish({items:[item(7)]});await tick();expect(requests.some(body=>body.get('operation')==='save')).toBe(false);
});
test('folder tree shows actual direct counts, nested structure, plus and Drive brand icons',async()=>{
  await open();expect(library.element.querySelector('[data-folder-id="3"] .crm-media-folder-count').textContent).toBe('2');expect(library.element.querySelector('[data-folder-id="3"]').parentElement.querySelector('ul [data-folder-id="4"]')).not.toBeNull();expect(library.element.querySelector('[aria-label="Nouveau dossier"] .fa-plus')).not.toBeNull();expect(library.element.querySelector('.fa-google-drive')).not.toBeNull();
});
test('keyboard folder organizer excludes descendants and submits an exact versioned move',async()=>{
  await open();organize('Montagne');const form=library.element.querySelector('.crm-media-folder-organizer'),selects=form.querySelectorAll('select');expect([...selects[0].options].map(option=>option.value)).toEqual(['0','5']);selects[0].value='5';selects[0].dispatchEvent(new Event('change'));const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>op==='folder_move'?{folders:[{id:5,name:'Mer',parent:0},{id:3,name:'Montagne',parent:5},{id:4,name:'Atlas',parent:3}],foldersVersion:'tree-v2'}:original(op,body));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();expect(JSON.parse(requests.find(body=>body.get('operation')==='folder_move').get('input'))).toEqual({id:3,parent:5,before:0,version:'tree-v1'});expect(library.element.querySelector('[data-folder-id="5"]').parentElement.querySelector('ul [data-folder-id="3"]')).not.toBeNull();expect(document.activeElement.getAttribute('aria-label')).toBe('Montagne');
});
test('uncertain folder move blocks replay until explicit organization reread',async()=>{
  await open();organize('Atlas');api.mockRejectedValueOnce(Error('Lost'));library.element.querySelector('.crm-media-folder-organizer').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();expect(requests.filter(body=>body.get('operation')==='folder_move')).toHaveLength(1);organize('Atlas');expect(library.element.querySelector('.crm-media-folder-organizer')).toBeNull();click('Réessayer');await tick();expect(library.element.querySelector('[aria-label="Atlas"]').disabled).toBe(false);
});
test('thumbnail candidates stay bounded and decode asynchronously without eager original downloads',async()=>{
  rows=[item(7,{sizes:{thumbnail:{url:'https://example.test/thumb.jpg',width:150},medium:{url:'https://example.test/medium.jpg',width:300},large:{url:'https://example.test/large.jpg',width:1024},full:{url:'https://example.test/full.jpg',width:4000}}})];await open();const image=library.element.querySelector('[data-image-id] img');expect(image.src).toContain('thumb.jpg');expect(image.srcset).toBe('https://example.test/thumb.jpg 150w, https://example.test/medium.jpg 300w');expect(image.loading).toBe('lazy');expect(image.decoding).toBe('async');expect(image.getAttribute('fetchpriority')).toBe('low');
});
test('pointer drag shows an insertion line, reparents on drop and clears its ghost',async()=>{
  await open();const handle=library.element.querySelector('[aria-label="Atlas"]'),target=library.element.querySelector('[data-folder-id="5"]');target.getBoundingClientRect=()=>({top:100,height:40});document.elementFromPoint=jest.fn(()=>target);window.matchMedia=jest.fn(()=>({matches:false}));const event=(type,x,y)=>{const value=new Event(type,{bubbles:true,cancelable:true});Object.assign(value,{pointerId:1,button:0,clientX:x,clientY:y});return value;};const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>op==='folder_move'?{folders:[{id:3,name:'Montagne',parent:0},{id:4,name:'Atlas',parent:0},{id:5,name:'Mer',parent:0}],foldersVersion:'tree-v2'}:original(op,body));handle.dispatchEvent(event('pointerdown',10,20));document.dispatchEvent(event('pointermove',60,102));expect(target.dataset.drop).toBe('before');expect(library.element.querySelector('.crm-media-folder-ghost')).not.toBeNull();document.dispatchEvent(event('pointerup',60,102));await tick();expect(JSON.parse(requests.find(body=>body.get('operation')==='folder_move').get('input'))).toEqual({id:4,parent:0,before:5,version:'tree-v1'});expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(library.element.querySelector('[data-drop]')).toBeNull();
});
test('a late catalogue read cannot replace a successful folder move',async()=>{
  await open();let finish;const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>op==='list'?new Promise(resolve=>{finish=resolve;}):op==='folder_move'?{folders:[{id:3,name:'Montagne',parent:0},{id:5,name:'Mer',parent:0},{id:4,name:'Atlas',parent:5}],foldersVersion:'tree-v2'}:original(op,body));jest.useFakeTimers();try{const search=library.element.querySelector('[type=search]');search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(201);await tick();organize('Atlas');const form=library.element.querySelector('.crm-media-folder-organizer'),parent=form.querySelector('select');parent.value='5';parent.dispatchEvent(new Event('change'));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();finish(await original('list',new FormData()));await tick();expect(library.element.querySelector('[data-folder-id="5"]').parentElement.querySelector('ul [data-folder-id="4"]')).not.toBeNull();}finally{jest.useRealTimers();}
});
test.each(['pointercancel','Escape','outside'])('drag %s never dispatches a folder write',async ending=>{
  await open();const handle=library.element.querySelector('[aria-label="Atlas"]'),target=library.element.querySelector('[data-folder-id="5"]');target.getBoundingClientRect=()=>({top:100,height:40});document.elementFromPoint=jest.fn(()=>target);const event=(type,x=60,y=120)=>{const value=new Event(type,{bubbles:true,cancelable:true});Object.assign(value,{pointerId:2,button:0,clientX:x,clientY:y});return value;};handle.dispatchEvent(event('pointerdown',0,0));document.dispatchEvent(event('pointermove'));expect(target.dataset.drop).toBe('inside');if(ending==='Escape')document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));else if(ending==='pointercancel')document.dispatchEvent(event('pointercancel'));else{document.elementFromPoint.mockReturnValue(null);document.dispatchEvent(event('pointermove',500,500));document.dispatchEvent(event('pointerup',500,500));}await tick();expect(requests.some(body=>body.get('operation')==='folder_move')).toBe(false);expect(library.element.querySelector('.crm-media-folder-ghost')).toBeNull();expect(library.element.querySelector('[data-drop]')).toBeNull();expect(library.element.isConnected).toBe(true);
});
test('center drop reparents while reduced motion skips position animation',async()=>{
  await open();document.documentElement.classList.add('reduce-motion');const handle=library.element.querySelector('[aria-label="Atlas"]'),target=library.element.querySelector('[data-folder-id="5"]');target.getBoundingClientRect=()=>({top:100,height:40});document.elementFromPoint=()=>target;const animate=jest.fn(),previousAnimate=Element.prototype.animate;Element.prototype.animate=animate;const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>op==='folder_move'?{folders:[{id:3,name:'Montagne',parent:0},{id:5,name:'Mer',parent:0},{id:4,name:'Atlas',parent:5}],foldersVersion:'tree-v2'}:original(op,body));const event=(type,x,y)=>{const value=new Event(type,{bubbles:true,cancelable:true});Object.assign(value,{pointerId:3,button:0,clientX:x,clientY:y});return value;};try{handle.dispatchEvent(event('pointerdown',0,0));document.dispatchEvent(event('pointermove',60,120));expect(target.dataset.drop).toBe('inside');document.dispatchEvent(event('pointerup',60,120));await tick();expect(JSON.parse(requests.find(body=>body.get('operation')==='folder_move').get('input'))).toEqual({id:4,parent:5,before:0,version:'tree-v1'});expect(animate).not.toHaveBeenCalled();}finally{document.documentElement.classList.remove('reduce-motion');Element.prototype.animate=previousAnimate;}
});
test('single selection rereads authoritative selected IDs before invoking its caller',async()=>{
  const onSelect=jest.fn();await open({onSelect});library.element.querySelector('[data-image-id="7"]').click();await tick();library.element.querySelector('[data-image-id="8"]').click();await tick();click('Utiliser la sélection');await tick();expect(onSelect).toHaveBeenCalledWith([item(8)]);expect(document.querySelector('.crm-media-library')).toBeNull();
});
test('multiple selection toggles items and returns all selected IDs',async()=>{
  const onSelect=jest.fn();await open({multiple:true,onSelect,selectedIds:[7]});library.element.querySelector('[data-image-id="8"]').click();await tick();expect(library.element.querySelector('[data-image-id="7"]').getAttribute('aria-pressed')).toBe('true');click('Utiliser la sélection');await tick();expect(onSelect.mock.calls[0][0].map(row=>row.id)).toEqual([7,8]);
});
test('metadata save captures enabled fields before locking and preserves literal text',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('title','Montagne \\ Atlas');edit('alt','Vue réelle');edit('folder','3');
  api.mockImplementation(async(op,body)=>op==='save'?{item:item(7,{...JSON.parse(body.get('input')),folders:[3],version:'v2'})}:{items:rows,folders:[],pages:1,total:2,canUpload:true});submit();await tick();
  const body=requests.find(row=>row.get('operation')==='save');expect(JSON.parse(body.get('input'))).toEqual({title:'Montagne \\ Atlas',alt:'Vue réelle',caption:'Légende',description:'Description',folder:3,version:'v1'});expect(library.hasDraft()).toBe(false);
});
test('generated shared-dropdown radio fields never enter the SEO payload',async()=>{
  window.PrototypeControls={enhance:root=>{const radio=document.createElement('input');radio.type='radio';radio.name='generated-choice-22';radio.value='100';radio.checked=true;root.querySelector('form').append(radio);}};await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('alt','Browser metadata');api.mockImplementationOnce(async(op,body)=>({item:item(7,{...JSON.parse(body.get('input')),version:'v2'})}));submit();await tick();const body=requests.find(row=>row.get('operation')==='save');expect(Object.keys(JSON.parse(body.get('input'))).sort()).toEqual(['alt','caption','description','folder','title','version']);
});
test('compact detail view returns to images without losing its metadata draft',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();const node=edit('alt','Mobile draft');expect(library.element.querySelector('.crm-media-layout').classList.contains('is-detail')).toBe(true);click('Images');await tick();expect(library.element.querySelector('.crm-media-layout').classList.contains('is-detail')).toBe(false);library.element.querySelector('[data-image-id="7"]').click();await tick();expect(library.element.querySelector('[name=alt]')).toBe(node);expect(node.value).toBe('Mobile draft');expect(library.hasDraft()).toBe(true);
});
test('uncertain metadata write preserves draft, blocks replay, and offers explicit reread',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('title','Draft');api.mockRejectedValueOnce(new TypeError('network'));submit();await tick();expect(library.hasDraft()).toBe(true);expect(library.element.querySelector('[name=title]').value).toBe('Draft');expect(library.element.querySelector('[type=submit]').disabled).toBe(true);submit();await tick();expect(requests.filter(row=>row.get('operation')==='save')).toHaveLength(1);
  click('Réessayer');await tick();expect(confirm).toHaveBeenCalled();expect(library.element.querySelector('[name=title]').value).toBe('Photo 7');expect(library.hasDraft()).toBe(false);
});
test('a conflict keeps draft and never invents a successful save',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('title','Draft');window.fetch.mockResolvedValueOnce({ok:false,status:409,json:async()=>({success:false,data:{message:'Version modifiée'}})});submit();await tick();expect(library.hasDraft()).toBe(true);expect(library.element.textContent).toContain('Version modifiée');expect(library.element.querySelector('[name=title]').value).toBe('Draft');
});
test('dirty image cannot be discarded by selection or close without confirmation',async()=>{
  const onClose=jest.fn();await open({onClose});library.element.querySelector('[data-image-id="7"]').click();await tick();edit('alt','Draft');confirm.mockResolvedValue(false);library.element.querySelector('[data-image-id="8"]').click();await tick();await library.close();expect(library.hasDraft()).toBe(true);expect(library.element.querySelector('[name=alt]').value).toBe('Draft');expect(onClose).not.toHaveBeenCalled();
});
test('confirmed folder navigation discards the form even when the same image remains visible',async()=>{
  await open();library.element.querySelector('[data-image-id="7"]').click();await tick();edit('alt','Discard this');click('Toutes les images');await tick();expect(confirm).toHaveBeenCalled();expect(library.hasDraft()).toBe(false);expect(library.element.querySelector('[name=alt]')).toBeNull();expect(library.element.querySelector('[data-image-id="7"]')).not.toBeNull();library.element.querySelector('[data-image-id="7"]').click();await tick();expect(library.element.querySelector('[name=alt]').value).toBe('Vue');expect(requests.filter(body=>body.get('operation')==='save')).toHaveLength(0);
});
test('selection failure keeps the dialog open and never calls onSelect',async()=>{
  const onSelect=jest.fn();await open({onSelect,selectedIds:[7]});api.mockRejectedValueOnce(Error('gone'));click('Utiliser la sélection');await tick();expect(onSelect).not.toHaveBeenCalled();expect(library.element.isConnected).toBe(true);expect(library.busy()).toBe(false);
});
test('stale list responses cannot replace a newer folder result',async()=>{
  let release;api.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));library=window.CrmMediaLibrary.open({scope:'destination',confirm});await tick();const search=library.element.querySelector('[type=search]');jest.useFakeTimers();search.value='Atlas';search.dispatchEvent(new Event('input'));jest.advanceTimersByTime(201);await tick();release({items:[item(90)],folders:[],pages:1,total:1,canUpload:true});await tick();expect(library.element.querySelector('[data-image-id="90"]')).toBeNull();expect(library.element.querySelector('[data-image-id="7"]')).not.toBeNull();jest.useRealTimers();
});
test('read-only image metadata is disabled while selection remains available',async()=>{
  rows=[item(7,{canEdit:false})];await open();library.element.querySelector('[data-image-id="7"]').click();await tick();expect(library.element.querySelector('[name=alt]').disabled).toBe(true);expect(library.element.querySelector('[type=submit]').disabled).toBe(true);expect([...library.element.querySelectorAll('button')].find(b=>b.textContent==='Utiliser la sélection').disabled).toBe(false);
});
test('failed upload retries with the same idempotency key',async()=>{
  await open();const image=new File(['image'],'sample.png',{type:'image/png'});let count=0;const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{if(op==='upload'){if(++count===1)throw Error('Lost');return {item:item(9)};}return original(op,body);});const input=library.element.querySelector('[type=file]');Object.defineProperty(input,'files',{value:[image]});input.dispatchEvent(new Event('change'));await tick();click('Réessayer');await tick();const bodies=requests.filter(row=>row.get('operation')==='upload');expect(bodies).toHaveLength(2);expect(bodies[0].get('request_id')).toBe(bodies[1].get('request_id'));expect(library.busy()).toBe(false);
});
test('Drive setup is honest when configuration is missing and never grants OAuth',async()=>{
  await open();click('Google Drive');await tick();expect(library.element.textContent).toContain('configuré par un administrateur');expect(document.querySelector('script[src*="google"]')).toBeNull();
});
test('a stalled Google SDK load times out and releases the dialog without authorizing',async()=>{
  const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{const result=await original(op,body);if(op==='list')result.drive={configured:true,clientId:'client',developerKey:'key',appId:'123'};return result;});await open();jest.useFakeTimers();try{click('Google Drive');await tick();expect(library.busy()).toBe(true);jest.advanceTimersByTime(20001);await tick();expect(library.busy()).toBe(false);expect(library.element.textContent).toContain('Google Drive ne peut pas être chargé');expect(document.querySelector('script[src*="google"]')).toBeNull();}finally{jest.useRealTimers();}
});
test('pasted initial file waits for explicit upload and removable promise cancels selection',async()=>{
  const file=new File(['image'],'paste.png',{type:'image/png'}),onSelect=jest.fn();const promise=window.CrmMediaLibrary.pick({scope:'destination',initialFile:file,onSelect});await tick();library={element:document.querySelector('.crm-media-library')};expect(requests.map(body=>body.get('operation'))).toEqual(['list']);expect(library.element.textContent).toContain('Téléverser cette image');await promise.remove();expect(await promise).toBeNull();expect(onSelect).not.toHaveBeenCalled();
});
test('forced editor disposal ignores an in-flight selected-item response',async()=>{
  let finish;const onSelect=jest.fn();await open({selectedIds:[7],onSelect});api.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));click('Utiliser la sélection');await tick();await library.remove();finish({items:[item(7)]});await tick();expect(onSelect).not.toHaveBeenCalled();expect(document.querySelector('.crm-media-library')).toBeNull();
});
test('Google configuration saves typed values rather than disabled empty FormData',async()=>{
  const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{const result=await original(op,body);if(op==='list')result.drive={configured:false,canConfigure:true};if(op==='drive_config_save')return {drive:{configured:true,canConfigure:true,...JSON.parse(body.get('input'))}};return result;});await open();click('Configurer Google Drive');await tick();edit('clientId','client.apps.googleusercontent.com');edit('developerKey','restricted-key');edit('appId','12345');submit();await tick();expect(JSON.parse(requests.find(body=>body.get('operation')==='drive_config_save').get('input'))).toEqual({clientId:'client.apps.googleusercontent.com',developerKey:'restricted-key',appId:'12345'});
});
test('private Drive import uses drive.file, explicit public-copy confirmation, and POST-only token',async()=>{
  let tokenOptions,pickerCallback;const picker={setVisible:jest.fn(),dispose:jest.fn()},chain={};['setDeveloperKey','setAppId','setOAuthToken','setOrigin','addView','setTitle','enableFeature'].forEach(name=>chain[name]=jest.fn(()=>chain));chain.setCallback=callback=>{pickerCallback=callback;return chain;};chain.build=()=>picker;
  window.google={accounts:{oauth2:{initTokenClient:jest.fn(options=>{tokenOptions=options;return {requestAccessToken:jest.fn()};})}},picker:{DocsView:jest.fn(()=>({setMimeTypes:jest.fn().mockReturnThis()})),ViewId:{DOCS:'docs'},PickerBuilder:jest.fn(()=>chain),Action:{PICKED:'picked',CANCEL:'cancel'},Feature:{MULTISELECT_ENABLED:'multi'}}};
  const original=api.getMockImplementation();api.mockImplementation(async(op,body)=>{if(op==='drive')return {item:item(9)};const result=await original(op,body);if(op==='list')result.drive={configured:true,canConfigure:false,clientId:'client',developerKey:'key',appId:'123'};return result;});await open();click('Google Drive');await tick();expect(window.google.accounts.oauth2.initTokenClient).not.toHaveBeenCalled();click('Google Drive');await tick();expect(tokenOptions.scope).toBe('https://www.googleapis.com/auth/drive.file');expect(tokenOptions.include_granted_scopes).toBe(false);
  tokenOptions.callback({access_token:'ephemeral-secret'});await pickerCallback({action:'picked',docs:[{id:'chosen-image',name:'Photo privée',resourceKey:'resource-key'}]});await tick();expect(confirm).toHaveBeenCalledWith('Importer dans la médiathèque publique ?',expect.stringContaining('accessibles publiquement'));
  const body=requests.find(row=>row.get('operation')==='drive');expect(body.get('access_token')).toBe('ephemeral-secret');expect(body.get('file_id')).toBe('chosen-image');expect(body.get('resource_key')).toBe('resource-key');expect(window.fetch.mock.calls.every(call=>!call[0].includes('ephemeral-secret'))).toBe(true);expect(library.element.textContent).not.toContain('ephemeral-secret');expect(library.busy()).toBe(false);expect(picker.dispose).toHaveBeenCalled();
});
