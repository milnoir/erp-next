const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
let editor,root,record,options;
beforeEach(()=>{
  document.body.innerHTML='';window.structuredClone=value=>JSON.parse(JSON.stringify(value));window.matchMedia=()=>({matches:true});
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  window.TriplanRichEditor={getContent:node=>node.innerHTML,init:jest.fn(),setContent:(node,value)=>node.innerHTML=value};
  window.eval(read('destinations.js'));window.eval(read('destination-editor.js'));
  record={id:7,name:'Atlas',days:[{title:'Premier',segments:[{activity:'<p>A</p>',images:[{id:41,url:'https://example.test/a.jpg'}]},{activity:'<p>B</p>',images:[]}]},{title:'Second',segments:[{activity:'<p>C</p>',images:[]}]}],highlights:['A','B'],included:[],excluded:[],checklist:[],goodToKnow:[],departures:['Rabat'],activities:[],categoryId:4,levelId:8,tagIds:[12],qna:[],price:1200,duration:2,departureTime:'07:00',advance:350,advanceOverride:null,advanceInherited:350,singleSupplement:{amount:0},singleOverride:0,singleInherited:200,payment:{methods:['transfer'],bank_transfer_mode:'manual_followup'},paymentOverride:{mode:'inherit'},paymentInherited:{methods:['transfer'],bank_transfer_mode:'manual_followup'}};
  options={confirm:jest.fn(async()=>true),changed:jest.fn(),error:jest.fn(),catalogue:{departures:[{value:'Rabat',label:'Rabat Gare'},{value:'Fès',label:'Fès'}],activities:[{value:'hike',label:'Randonnée'}],taxonomies:{destination_cat:[{id:4,label:'Nature'}],niveau:[{id:8,label:'Facile'}],destination_tag:[{id:12,label:'Randonnée'},{id:13,label:'Nouveau'}]},faq:[{id:'g1',question:'Global ?',answer:'<p>Réponse</p>'}]}};
});
afterEach(()=>{editor?.destroy();delete window.CrmMediaLibrary;delete window.CrmDestinationPhotos;delete window.PrototypeMotion;jest.restoreAllMocks();document.body.innerHTML='';});
function mount(section){editor=window.TriplanDestinationEditor.create(section,record,options);root=editor.root;document.body.append(root);return root;}
const action=(node,name)=>node.querySelector('[data-author-action="'+name+'"]').click();
const key=(node,value)=>node.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));

test('program keyboard reorder moves actual rich nodes between days and preserves image IDs',()=>{
  mount('program');const first=root.querySelector('[data-sort-item=items]'),surface=first.querySelector('[data-wys-editor]'),handle=first.querySelector('[data-author-drag]');
  surface.innerHTML='<p>Draft A</p>';key(handle,'ArrowRight');
  expect(root.querySelectorAll('[data-sort-list=items]')[1].lastElementChild).toBe(first);
  expect(first.querySelector('[data-wys-editor]')).toBe(surface);
  expect(editor.values().days).toEqual([{title:'Premier',segments:[{activity:'<p>B</p>',images:[]}]},{title:'Second',segments:[{activity:'<p>C</p>',images:[]},{activity:'<p>Draft A</p>',images:[41]}]}]);
  key(handle,'ArrowUp');expect(editor.values().days[1].segments[0].activity).toBe('<p>Draft A</p>');
  expect(first.querySelector('[data-wys-field]').dataset.richImages).toBe('false');
  expect(first.querySelector('[data-wys-field]').dataset.richMentions).toBe('false');
});

test('program duplication deep-copies days and items; cancellation leaves source intact',async()=>{
  mount('program');const first=root.querySelector('[data-sort-item=days]');action(first,'duplicate');
  expect(editor.values().days).toHaveLength(3);const copy=root.querySelectorAll('[data-sort-item=days]')[1];copy.querySelector('[name=day_title]').value='Copie';
  expect(editor.values().days[0].title).toBe('Premier');expect(editor.values().days[1].segments[0].images).toEqual([41]);
  options.confirm.mockResolvedValueOnce(false);action(copy,'remove');await flush();expect(editor.values().days).toHaveLength(3);
  action(copy,'remove');await flush();expect(editor.values().days).toHaveLength(2);
});
test('day summaries retain editable titles, left drag handles, child controls and collapsed photo counts',()=>{
  mount('program');const day=root.querySelector('[data-sort-item=days]'),summary=day.querySelector(':scope > summary'),title=summary.querySelector('[name=day_title]');
  expect(summary.firstElementChild.matches('[data-author-drag]')).toBe(true);expect(day.querySelector('.destination-day-body [name=day_title]')).toBeNull();
  expect(summary.querySelector('.destination-row-actions').lastElementChild.dataset.authorAction).toBe('toggle-day');
  title.value='Jour renommé';title.dispatchEvent(new Event('input',{bubbles:true}));expect(editor.values().days[0].title).toBe('Jour renommé');
  const first=day.querySelector('[data-sort-item=items]');expect(first.querySelector('summary').firstElementChild.matches('[data-author-drag]')).toBe(true);expect(first.querySelector('[data-step-photos]').textContent.trim()).toBe('1');
  expect(first.querySelector('summary .destination-row-actions').lastElementChild.dataset.authorAction).toBe('toggle-item');
  action(day,'toggle-children');expect([...day.querySelectorAll('[data-sort-item=items]')].every(item=>!item.open)).toBe(true);
  action(day,'toggle-children');expect([...day.querySelectorAll('[data-sort-item=items]')].every(item=>item.open)).toBe(true);
  day.open=false;action(day,'add-step');expect(day.open).toBe(true);expect(editor.values().days[0].segments).toHaveLength(3);
});

test('edge insert controls add after the exact day or step while preserving existing rich drafts',()=>{
  mount('program');const firstDay=root.querySelector('[data-sort-item=days]'),firstStep=firstDay.querySelector('[data-sort-item=items]'),surface=firstStep.querySelector('[data-wys-editor]');surface.innerHTML='<p>Draft kept</p>';
  firstStep.querySelector(':scope > summary > [data-author-action=insert-after]').click();
  expect(editor.values().days[0].segments.map(item=>item.activity)).toEqual(['<p>Draft kept</p>','','<p>B</p>']);
  expect(firstStep.querySelector('[data-wys-editor]')).toBe(surface);expect(document.activeElement).toBe(firstStep.nextElementSibling.querySelector('[data-wys-editor]'));
  expect(firstStep.querySelectorAll(':scope > summary .fa-chevron-down')).toHaveLength(1);
  firstDay.querySelector(':scope > summary > [data-author-action=insert-after]').click();
  expect(editor.values().days.map(day=>day.title)).toEqual(['Premier','','Second']);expect(document.activeElement).toBe(firstDay.nextElementSibling.querySelector('[name=day_title]'));expect(root.querySelector('[data-wys-editor]')).toBe(surface);
});

test('nested step insert followed by a day keyboard move creates no extra day and keeps the inserted step with its day',()=>{
  record.days.forEach(day=>day.segments=day.segments.slice(0,1));mount('program');
  const days=root.querySelector('[data-sort-list=days]'),first=days.firstElementChild,second=days.lastElementChild,step=first.querySelector('[data-sort-item=items]'),rich=step.querySelector('[data-wys-editor]');
  rich.innerHTML='<p>Original draft</p>';
  root.querySelector('[aria-label="Ajouter une étape après"] i').click();
  expect([...days.children]).toEqual([first,second]);expect(root.querySelectorAll('[name=day_title]')).toHaveLength(2);
  const inserted=step.nextElementSibling;expect(inserted.dataset.sortItem).toBe('items');expect(inserted.querySelector('[name=day_title]')).toBeNull();expect(document.activeElement).toBe(inserted.querySelector('[data-wys-editor]'));
  key(first.querySelector(':scope > summary > [data-author-drag]'),'ArrowDown');
  expect([...days.children]).toEqual([second,first]);expect(editor.values().days).toEqual([{title:'Second',segments:[{activity:'<p>C</p>',images:[]}]},{title:'Premier',segments:[{activity:'<p>Original draft</p>',images:[41]},{activity:'',images:[]}]}]);
  expect(first.querySelector('[data-wys-editor]')).toBe(rich);
});

test('practical rows use the same insert position and title editing without an accordion',()=>{
  mount('lists');const list=root.querySelector('[data-list-key=highlights]'),first=list.querySelector('[data-sort-item]'),input=first.querySelector('input');
  expect(first.firstElementChild.matches('[data-author-drag]')).toBe(true);expect(first.querySelector('details,summary')).toBeNull();expect(input.classList.contains('destination-row-title')).toBe(true);
  action(first,'insert-after');expect(list.querySelectorAll('[data-sort-item]')).toHaveLength(3);expect(first.querySelector('input')).toBe(input);expect(document.activeElement).toBe(first.nextElementSibling.querySelector('input'));document.activeElement.value='Inserted';expect(editor.values().highlights).toEqual(['A','Inserted','B']);
});

test('day drop measures only affected peers and batches every read before animation writes',()=>{
  mount('program');window.matchMedia=()=>({matches:false});const operations=[];window.PrototypeMotion={animate:jest.fn(()=>operations.push('write'))};
  const list=root.querySelector('[data-sort-list=days]'),first=list.children[0],second=list.children[1],handle=second.querySelector('[data-author-drag]');
  const descendants=[...root.querySelectorAll('[data-sort-item=items]')];descendants.forEach(node=>jest.spyOn(node,'getBoundingClientRect').mockImplementation(()=>{operations.push('descendant');return {top:0,left:0,width:200,height:40};}));
  for(const node of [first,second])jest.spyOn(node,'getBoundingClientRect').mockImplementation(()=>{operations.push('read');return {top:[...list.children].filter(child=>child.dataset.sortItem==='days').indexOf(node)*100,left:0,width:300,height:80};});
  document.elementFromPoint=jest.fn(()=>first.querySelector('summary'));
  const pointer=(type,x,y)=>{const event=new MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:3});handle.dispatchEvent(event);};
  pointer('pointerdown',0,120);pointer('pointermove',20,10);expect(document.querySelector('.destination-drag-ghost [data-wys-editor]')).toBeNull();
  const marker=root.querySelector('.destination-drop-line'),insert=jest.spyOn(list,'insertBefore');pointer('pointermove',20,10);expect(root.querySelector('.destination-drop-line')).toBe(marker);expect(insert).not.toHaveBeenCalled();
  operations.length=0;pointer('pointerup',20,10);
  expect(editor.values().days.map(day=>day.title)).toEqual(['Second','Premier']);expect(operations).toEqual(['read','read','read','read','write','write']);
  for(const node of descendants)expect(node.getBoundingClientRect).not.toHaveBeenCalled();
});

test('keyboard and reduced-motion reorders skip animation geometry work',()=>{
  mount('program');window.PrototypeMotion={animate:jest.fn()};const rect=jest.spyOn(HTMLElement.prototype,'getBoundingClientRect');
  const days=root.querySelector('[data-sort-list=days]'),second=days.children[1];window.matchMedia=()=>({matches:false});key(second.querySelector('[data-author-drag]'),'ArrowUp');expect(rect).not.toHaveBeenCalled();expect(window.PrototypeMotion.animate).not.toHaveBeenCalled();
  window.matchMedia=()=>({matches:true});const handle=days.children[1].querySelector('[data-author-drag]');document.elementFromPoint=()=>days.firstElementChild.querySelector('summary');
  const pointer=type=>{const event=new MouseEvent(type,{clientX:type==='pointerdown'?0:20,clientY:type==='pointerdown'?0:20,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:4});handle.dispatchEvent(event);};
  pointer('pointerdown');pointer('pointermove');rect.mockClear();pointer('pointerup');expect(rect).not.toHaveBeenCalled();expect(window.PrototypeMotion.animate).not.toHaveBeenCalled();
});

test('identity integrates photo fields into one canonical draft and delegates media lifecycle',()=>{
  record.video='https://example.test/video';record.image={id:41,url:'https://example.test/a.jpg'};
  const values={imageId:41,weekendImageId:0,imageCrop:{attachmentId:41,x:50,y:40,zoom:2},weekendImageCrop:null};let busy=false;
  const delegated={values:()=>values,busy:()=>busy,destroy:jest.fn()};window.CrmDestinationPhotos={mount:jest.fn(()=>delegated)};mount('identity');
  const passed=window.CrmDestinationPhotos.mount.mock.calls[0][1];expect(passed.record).toBe(record);expect(window.CrmDestinationPhotos.mount.mock.calls[0][0]).toBe(root.querySelector('[data-identity-photos]'));
  expect(root.querySelector('[name=video]')).toBeNull();expect(editor.values()).not.toHaveProperty('video');expect(editor.values()).toEqual(expect.objectContaining({...values,name:'Atlas'}));
  root.querySelector('[name=name]').value='Edited title';values.imageCrop.mobile={x:20,y:30,zoom:1.5};expect(editor.values()).toEqual(expect.objectContaining({...values,name:'Edited title'}));
  passed.onChange();expect(options.changed).toHaveBeenCalled();passed.onError('Photo indisponible');expect(options.error).toHaveBeenCalledWith('Photo indisponible');busy=true;expect(editor.busy()).toBe(true);editor.destroy();editor=null;expect(delegated.destroy).toHaveBeenCalledTimes(1);
});

test('pointer dragging displays a drop line and moves an item across days without replacing its editor',()=>{
  mount('program');const source=root.querySelector('[data-sort-item=items]'),target=root.querySelectorAll('[data-sort-list=items]')[1],handle=source.querySelector('[data-author-drag]');
  const hit=target.firstElementChild;document.elementFromPoint=jest.fn(()=>hit);
  const pointer=(type,x,y)=>{const event=new MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:1});handle.dispatchEvent(event);};
  pointer('pointerdown',0,0);pointer('pointermove',20,20);expect(root.querySelector('.destination-drop-line')).not.toBeNull();expect(document.querySelector('.destination-drag-ghost')).not.toBeNull();
  pointer('pointerup',20,20);expect(source.parentElement).toBe(target);expect(document.querySelector('.destination-drag-ghost')).toBeNull();expect(editor.values().days[1].segments).toHaveLength(2);
});

test('dragging a collapsed day above another stays targeted when the insertion gap moves under the pointer',()=>{
  mount('program');const list=root.querySelector('[data-sort-list=days]'),first=list.children[0],second=list.children[1],handle=second.querySelector('[data-author-drag]');
  first.open=false;second.open=false;const richNode=second.querySelector('[data-wys-editor]');
  first.getBoundingClientRect=()=>({top:471+(list.firstElementChild.classList.contains('destination-drop-line')?12:0),left:320,width:1050,height:44});
  second.getBoundingClientRect=()=>({top:525,left:320,width:1050,height:44});
  document.elementFromPoint=jest.fn((_x,y)=>y<first.getBoundingClientRect().top?list:first.querySelector('summary'));
  const pointer=(type,x,y)=>{const event=new MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:2});handle.dispatchEvent(event);};
  pointer('pointerdown',1268,548);
  for(let move=0;move<4;move++)pointer('pointermove',990,478);
  expect(list.firstElementChild.classList.contains('destination-drop-line')).toBe(true);
  pointer('pointerup',990,478);
  expect(editor.values().days.map(day=>day.title)).toEqual(['Second','Premier']);
  expect(list.firstElementChild).toBe(second);expect(second.querySelector('[data-wys-editor]')).toBe(richNode);
  expect(second.open).toBe(false);expect(document.querySelector('.destination-drag-ghost')).toBeNull();
});

test('gallery selection is draft-only and blocks module navigation until it finishes',async()=>{
  mount('program');let resolve;window.CrmMediaLibrary={pick:jest.fn(()=>new Promise(done=>resolve=done))};const first=root.querySelector('[data-sort-item=items]');action(first,'gallery');expect(editor.busy()).toBe(true);
  expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith(expect.objectContaining({multiple:true,recordId:7,scope:'destination',selectedIds:[41]}));
  resolve([{id:52,url:'https://example.test/b.jpg'}]);await flush();expect(editor.busy()).toBe(false);expect(editor.values().days[0].segments[0].images).toEqual([52]);expect(record.days[0].segments[0].images[0].id).toBe(41);
});

test('practical lists add, duplicate, remove and reorder including additive good-to-know',async()=>{
  mount('lists');const list=root.querySelector('[data-list-key=highlights]');action(list.firstElementChild.nextElementSibling.firstElementChild,'duplicate');
  expect(editor.values().highlights).toEqual(['A','A','B']);const rows=list.querySelectorAll('[data-sort-item]');key(rows[2].querySelector('[data-author-drag]'),'ArrowUp');expect(editor.values().highlights).toEqual(['A','B','A']);
  const facts=root.querySelector('[data-list-key=goodToKnow]');action(facts,'add-string');facts.querySelector('input').value='Ne pas oublier';expect(editor.values().goodToKnow).toEqual(['Ne pas oublier']);
});

test('linked global values retain immutable keys; refreshing labels preserves the local selection',()=>{
  mount('logistics');const select=root.querySelector('[data-linked-key=departures] select');select.value='Fès';select.dispatchEvent(new Event('change',{bubbles:true}));expect(editor.values().departures).toEqual(['Rabat','Fès']);
  expect(root.querySelector('textarea')).toBeNull();editor.refreshCatalogue({...options.catalogue,departures:[{value:'Rabat',label:'Rabat nouveau libellé'},{value:'Fès',label:'Fès'}]});
  expect(editor.values().departures).toEqual(['Rabat','Fès']);expect(root.textContent).toContain('Rabat nouveau libellé');
});

test('#1859 a renamed departure keeps its place in the draft, and a merged one appears once',()=>{
  mount('logistics');const select=root.querySelector('[data-linked-key=departures] select');select.value='Fès';select.dispatchEvent(new Event('change',{bubbles:true}));
  editor.refreshCatalogue({...options.catalogue,departures:[{value:'Rabat Agdal',label:'Rabat Agdal'},{value:'Fès',label:'Fès'}],renames:[['Rabat','Rabat Agdal']]});
  expect(editor.values().departures).toEqual(['Rabat Agdal','Fès']);expect(root.textContent).toContain('Rabat Agdal');
  editor.refreshCatalogue({...options.catalogue,departures:[{value:'Fès',label:'Fès'}],renames:[['Rabat Agdal','Fès']]});expect(editor.values().departures).toEqual(['Fès']);
});

test('classification is single category and level, with a native multiple tag source for shared dropdown',()=>{
  mount('classification');expect(root.querySelector('[name=categoryId]').multiple).toBe(false);expect(root.querySelector('[name=levelId]').multiple).toBe(false);expect(root.querySelector('[name=tagIds]').multiple).toBe(true);
  root.querySelector('[name=tagIds] option[value="13"]').selected=true;expect(editor.values()).toEqual({categoryId:4,levelId:8,tagIds:[12,13]});
});

test('global FAQ references stay explicit and duplicating makes an independent local question',()=>{
  mount('faq');const picker=root.querySelector('[data-faq-picker]');picker.value='g1';picker.dispatchEvent(new Event('change',{bubbles:true}));const global=root.querySelector('[data-faq-row]');
  expect(global.querySelector('[name=answer]')).toBeNull();expect(editor.values().qna[0]).toMatchObject({globalId:'g1',question:'Global ?'});
  action(global,'duplicate');const local=root.querySelectorAll('[data-faq-row]')[1];local.querySelector('[name=question]').value='Spécifique ?';expect(editor.values().qna[1]).toEqual({globalId:'',question:'Spécifique ?',answer:'<p>Réponse</p>'});
});

test('FAQ reorders local and linked questions with pointer and keyboard while preserving answer drafts',()=>{
  record.qna=[{question:'Local',answer:'<p>Saved</p>'},{globalId:'g1',question:'Global ?',answer:'<p>Shared</p>'}];mount('faq');
  const list=root.querySelector('[data-sort-list=faq]'),local=list.firstElementChild,linked=list.lastElementChild,answer=local.querySelector('[data-wys-editor]');answer.innerHTML='<p>Local draft</p>';
  key(linked.querySelector('[data-author-drag]'),'ArrowUp');expect([...list.children]).toEqual([linked,local]);expect(editor.values().qna.map(row=>row.globalId)).toEqual(['g1','']);
  const handle=local.querySelector('[data-author-drag]');document.elementFromPoint=()=>linked.querySelector('summary');
  jest.spyOn(linked,'getBoundingClientRect').mockReturnValue({top:50,left:0,width:300,height:60});
  const pointer=(type,y)=>{const event=new MouseEvent(type,{clientX:20,clientY:y,button:0,bubbles:true,cancelable:true});Object.defineProperty(event,'pointerId',{value:7});handle.dispatchEvent(event);};
  pointer('pointerdown',140);pointer('pointermove',55);expect(editor.values().qna).toHaveLength(2);pointer('pointerup',55);
  expect([...list.children]).toEqual([local,linked]);expect(local.querySelector('[data-wys-editor]')).toBe(answer);expect(editor.values().qna).toEqual([{question:'Local',answer:'<p>Local draft</p>',globalId:''},{question:'Global ?',answer:'<p>Shared</p>',globalId:'g1'}]);
});

test('offer keeps explicit zero distinct from inheritance and payment changes create an override',()=>{
  mount('offer');expect(editor.values().advanceOverride).toBeNull();expect(editor.values().singleOverride).toBe(0);
  const advance=root.querySelector('[name=advanceOverride]');advance.value='0';advance.dispatchEvent(new Event('input',{bubbles:true}));expect(editor.values().advanceOverride).toBe(0);
  root.querySelector('[data-offer-reset=singleOverride]').click();expect(editor.values().singleOverride).toBeNull();expect(root.querySelector('[name=singleOverride]').value).toBe('200');
  root.querySelector('[name=payment_methods][value=online]').click();expect(editor.values().paymentConfig.mode).toBe('override');
  action(root,'inherit-payment');expect(editor.values().paymentConfig).toEqual({mode:'inherit',methods:['transfer'],bank_transfer_mode:'manual_followup'});
});
test('public content suppresses member semantics while internal notes keep them',()=>{
  mount('content');for(const name of ['description','shortDescription'])expect(root.querySelector('[data-author-rich="'+name+'"] [data-wys-field]').dataset.richMentions).toBe('false');
  expect(root.querySelector('[data-author-rich=notes] [data-wys-field]').hasAttribute('data-rich-mentions')).toBe(false);
});
test('transport budget lists the grid capacities plus any budgeted one, as bounded decimal inputs (#890)',()=>{
  record={...record,providers:[],transportBudget:{60:'9000'},transportCapacities:[8,17]};mount('providers');
  const inputs=[...root.querySelectorAll('[data-budget-capacity]')];
  expect(inputs.map(node=>[node.dataset.budgetCapacity,node.value])).toEqual([['8',''],['17',''],['60','9000']]);
  expect(inputs.every(node=>node.type==='number'&&node.min==='0'&&node.max==='999999999'&&node.step==='0.01')).toBe(true);
  expect(root.querySelector('legend').textContent).toBe('Budget transport par véhicule (MAD)');expect(root.textContent).toContain('Aucun prestataire applicable');
  inputs[1].value='4500.5';expect(editor.values()).toEqual({transportBudget:{8:'',17:'4500.5',60:'9000'}});
});

const hikeChoices=()=>Object.fromEntries(['effort','technicite','risque'].map(key=>[key,[1,2,3,4,5].map(value=>({value,label:value+' · '+key+' '+value}))]));
test('hike difficulty follows the hike tag and sends null for « Selon le niveau » (#1051)',()=>{
  record={...record,hikeTagId:12,difficulty:{effort:3,technicite:null,risque:2},difficultyChoices:hikeChoices()};mount('classification');
  const fields=root.querySelector('[data-hike-difficulty]'),tags=root.querySelector('[name=tagIds]'),toggle=selected=>{tags.querySelector('option[value="12"]').selected=selected;tags.dispatchEvent(new Event('change',{bubbles:true}));};
  expect(fields.hidden).toBe(false);expect(fields.querySelector('legend').textContent).toBe('Difficulté de la randonnée');
  expect([...fields.querySelectorAll('select')].map(select=>[select.name,select.value])).toEqual([['effort','3'],['technicite',''],['risque','2']]);
  expect([...fields.querySelectorAll('[name=effort] option')].map(option=>option.textContent)).toEqual(['Selon le niveau','1 · effort 1','2 · effort 2','3 · effort 3','4 · effort 4','5 · effort 5']);
  fields.querySelector('[name=effort]').value='5';fields.querySelector('[name=risque]').value='';
  expect(editor.values()).toEqual({categoryId:4,levelId:8,tagIds:[12],difficulty:{effort:5,technicite:null,risque:null}});
  toggle(false);expect(fields.hidden).toBe(true);expect(editor.values()).toEqual({categoryId:4,levelId:8,tagIds:[]});
  toggle(true);expect(fields.hidden).toBe(false);expect(editor.values().difficulty).toEqual({effort:5,technicite:null,risque:null});
});
test('hike difficulty starts hidden for other tags and is absent without a hike tag (#1051)',()=>{
  record={...record,tagIds:[13],hikeTagId:12,difficulty:{effort:null,technicite:null,risque:null},difficultyChoices:hikeChoices()};mount('classification');
  expect(root.querySelector('[data-hike-difficulty]').hidden).toBe(true);expect(editor.values()).toEqual({categoryId:4,levelId:8,tagIds:[13]});
  editor.destroy();record={...record,tagIds:[12],hikeTagId:0};mount('classification');
  expect(root.querySelector('[data-hike-difficulty]')).toBeNull();expect(editor.values()).toEqual({categoryId:4,levelId:8,tagIds:[12]});
});
test('classification read view lists the hike difficulty in the site wording (#1051)',()=>{
  const view=extra=>{const node=document.createElement('div');node.innerHTML=window.PrototypeDestinations.render({...record,classifications:[{label:'Étiquettes',values:['Randonnée']}],hikeTagId:12,difficulty:{effort:3,technicite:null,risque:2},difficultyChoices:hikeChoices(),...extra});return [...node.querySelectorAll('[data-destination-block="classification"] dt')].map(term=>[term.textContent,term.nextElementSibling.textContent]);};
  expect(view({})).toEqual([['Étiquettes','Randonnée'],['Effort','3 · effort 3'],['Technicité','Selon le niveau'],['Risque','2 · risque 2']]);
  expect(view({tagIds:[13]})).toEqual([['Étiquettes','Randonnée']]);
});
