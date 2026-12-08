const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const source=read('destination-preview.js');
const publicSource=fs.readFileSync(path.resolve(__dirname,'../../assets/js/public/website/containers/destination-page.js'),'utf8');
// Execute the public implementation as the parity oracle, without its booking controller.
const publicPacking=publicSource.slice(publicSource.indexOf('  function numericPercent('),publicSource.indexOf('  function panelField('));
const record=extra=>({id:7,name:'Atlas',status:'publish',canEdit:false,version:'v1',days:[],qna:[],classifications:[],providers:[],editions:[],...extra});
const flush=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
const field=(id,desktop='',mobile='',extra='')=>'<label data-tp-reservation-field-wrap id="'+id+'" style="'+(desktop?'--tp-field-desktop-width:'+desktop+';':'')+(mobile?'--tp-field-mobile-width:'+mobile+';':'')+'" '+extra+'><input value="Preserved draft"></label>';
let host,workspace,api,observers,frames,width,nextFrame;
const tick=()=>{const tasks=[...frames.values()];frames.clear();tasks.forEach(task=>task());};
const frameObserver=frame=>observers.find(observer=>observer.observe.mock.calls.some(([node])=>node===frame));
const styleValues=panel=>[...panel.querySelectorAll('[data-tp-reservation-field-wrap]')].map(node=>[node.style.getPropertyValue('--tp-field-flow-width'),node.style.getPropertyValue('--tp-field-gap-offset')]);
function documentFor(frame,body){
  frame.contentDocument.body.innerHTML='<main data-tp-reservation-preview><form data-tp-reservation-panel style="column-gap:12px">'+body+'</form></main>';
  frame.contentWindow.matchMedia=query=>({matches:query==='(max-width: 767px)'&&width<=767});
  return frame.contentDocument.querySelector('form');
}
function publicValues(frame,panel){
  const copy=panel.cloneNode(true);panel.after(copy);
  const apply=new Function('window',publicPacking+'\nreturn applyFlexibleReservationLayout;')(frame.contentWindow);apply(copy);
  const expected=styleValues(copy);copy.remove();return expected;
}
beforeAll(()=>{window.eval(read('vendor/segments.js'));window.eval(read('device-preview.js'));});
beforeEach(()=>{
  width=1000;nextFrame=0;frames=new Map();observers=[];
  jest.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{const id=++nextFrame;frames.set(id,callback);return id;});
  jest.spyOn(window,'cancelAnimationFrame').mockImplementation(id=>frames.delete(id));
  window.ResizeObserver=jest.fn(callback=>{const item={callback,observe:jest.fn(),unobserve:jest.fn(),disconnect:jest.fn()};observers.push(item);return item;});
  window.eval(source);host=document.createElement('div');host.innerHTML='<div class="card-heading">'+window.TriplanDestinationPreview.controls()+'</div><div data-destination-preview></div>';document.body.replaceChildren(host);
  api={preview:jest.fn(async()=>({html:'<!doctype html><html><body></body></html>'}))};
  workspace=window.TriplanDestinationPreview.mount(host,record(),{data:api});
});
afterEach(()=>{workspace.destroy();document.body.replaceChildren();jest.restoreAllMocks();delete window.ResizeObserver;delete window.TriplanDestinationPreview;});

test('preview packs pairs, incomplete rows and hidden fields exactly like the public form',async()=>{
  await flush();const frame=host.querySelector('iframe');
  const panel=documentFor(frame,field('first','50%','100%')+field('last','50%','100%')+field('email','35%')+field('hidden','60%','','hidden')+field('phone','35%')+field('full','','','class="tp-destination-reservation__field--full"'));
  const hidden=panel.querySelector('#hidden');hidden.style.setProperty('--tp-field-flow-width','60%');hidden.style.setProperty('--tp-field-gap-offset','7px');
  const expected=publicValues(frame,panel),input=panel.querySelector('input');
  frame.dispatchEvent(new Event('load'));tick();
  expect(styleValues(panel)).toEqual(expected);expect(styleValues(panel).slice(0,2)).toEqual([['50%','6px'],['50%','6px']]);
  expect(styleValues(panel).slice(2,5)).toEqual([['35%','4.199999999999999px'],['',''],['65%','7.800000000000001px']]);
  // The pair consumes precisely the panel width after adding its 12px gap.
  const occupied=styleValues(panel).slice(0,2).reduce((sum,[percent,offset])=>sum+1000*parseFloat(percent)/100-parseFloat(offset),12);
  expect(occupied).toBe(1000);expect(panel.querySelector('input')).toBe(input);expect(input.value).toBe('Preserved draft');
  expect(frame.getAttribute('sandbox')).toBe('allow-same-origin');expect(frame.contentDocument.querySelector('script')).toBeNull();
});

test('iframe width changes use its mobile widths and coalesce without replacing fields',async()=>{
  await flush();const frame=host.querySelector('iframe'),panel=documentFor(frame,field('first','50%','100%')+field('last','50%','100%')+field('fallback'));
  frame.dispatchEvent(new Event('load'));tick();const input=panel.querySelector('input');input.value='Still editing';
  width=375;const expected=publicValues(frame,panel);frameObserver(frame).callback();frameObserver(frame).callback();
  expect(frames.size).toBe(1);tick();expect(styleValues(panel)).toEqual(expected);expect(styleValues(panel)).toEqual([['100%','0px'],['100%','0px'],['100%','0px']]);expect(panel.querySelector('input')).toBe(input);expect(input.value).toBe('Still editing');
  width=1000;frameObserver(frame).callback();tick();expect(styleValues(panel).slice(0,2)).toEqual([['50%','6px'],['50%','6px']]);
});

test('superseded or destroyed previews cannot retain observers or queued layout work',async()=>{
  await flush();const old=host.querySelector('iframe'),oldPanel=documentFor(old,field('old','50%')+field('other','50%'));
  old.dispatchEvent(new Event('load'));expect(frames.size).toBe(1);const oldRequest=[...frames.keys()][0];
  workspace.sync(record({name:'Renamed',version:'v2'}));await flush();
  expect(frameObserver(old).disconnect).toHaveBeenCalledTimes(1);expect(window.cancelAnimationFrame).toHaveBeenCalledWith(oldRequest);expect(frames.has(oldRequest)).toBe(false);tick();const current=host.querySelector('iframe');expect(current).not.toBe(old);
  old.dispatchEvent(new Event('load'));frameObserver(old).callback();expect(frames.size).toBe(0);expect(styleValues(oldPanel)).toEqual([['',''],['','']]);
  documentFor(current,field('new','50%')+field('second','50%'));current.dispatchEvent(new Event('load'));expect(frames.size).toBe(1);
  workspace.destroy();expect(frameObserver(current).disconnect).toHaveBeenCalledTimes(1);expect(frames.size).toBe(0);current.dispatchEvent(new Event('load'));frameObserver(current).callback();expect(frames.size).toBe(0);
});

test('shared device modes keep literal viewport widths and both travelers without refetching or replacing draft fields',async()=>{
  await flush();const frame=host.querySelector('iframe');
  documentFor(frame,field('first','50%','100%'));
  const second=frame.contentDocument.createElement('form');second.dataset.tpReservationPanel='';second.innerHTML=field('second','50%','100%');frame.contentDocument.querySelector('main').append(second);
  frame.dispatchEvent(new Event('load'));tick();const input=frame.contentDocument.querySelector('input');input.value='Draft stays';
  expect(frame.style.width).toBe('1024px');
  for(const [mode,expected] of [['tablet','768px'],['mobile','375px'],['desktop','1024px']]){
    host.querySelector('[data-segment-value='+mode+']').click();tick();
    expect(frame.style.width).toBe(expected);expect(frame.contentDocument.querySelector('input')).toBe(input);expect(input.value).toBe('Draft stays');expect(frame.contentDocument.querySelectorAll('form')).toHaveLength(2);
  }
  const desktop=host.querySelector('[data-segment-value=desktop]');desktop.focus();desktop.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));tick();
  expect(document.activeElement.dataset.segmentValue).toBe('tablet');expect(frame.style.width).toBe('768px');
  workspace.sync(record({version:'heartbeat-only'}));workspace.resume();tick();
  expect(host.querySelector('iframe')).toBe(frame);expect(frame.style.width).toBe('768px');expect(api.preview).toHaveBeenCalledTimes(1);
  expect(frame.parentElement.getAttribute('tabindex')).toBe('0');expect(frame.parentElement.getAttribute('role')).toBe('region');expect(frame.parentElement.getAttribute('aria-label')).toContain('768');
});

test('traveler selector displays one real panel at a time and retains both drafts through device and heartbeat changes',async()=>{
  await flush();const frame=host.querySelector('iframe');
  frame.contentDocument.body.innerHTML='<main data-tp-reservation-preview>'+[0,1].map(index=>'<section class="tp-destination-reservation__form-card"><h2>Voyageur '+index+'</h2><form data-tp-reservation-panel data-traveler-index="'+index+'">'+field('traveler-'+index,'50%','100%')+'</form></section>').join('')+'</main>';
  frame.contentWindow.matchMedia=()=>({matches:false});frame.dispatchEvent(new Event('load'));tick();
  const cards=[...frame.contentDocument.querySelectorAll('section')],first=cards[0].querySelector('input'),second=cards[1].querySelector('input');
  first.value='Principal draft';second.value='Secondaire draft';expect(cards.map(node=>node.hidden)).toEqual([false,true]);
  host.querySelector('[data-segment-value=secondary]').click();tick();expect(cards.map(node=>node.hidden)).toEqual([true,false]);expect(frame.title).toContain('secondaire');
  host.querySelector('[data-segment-value=mobile]').click();workspace.sync(record({version:'heartbeat'}));workspace.resume();tick();expect(cards.map(node=>node.hidden)).toEqual([true,false]);expect(frame.style.width).toBe('375px');
  host.querySelector('[data-segment-value=primary]').click();tick();expect(cards.map(node=>node.hidden)).toEqual([false,true]);expect(first.value).toBe('Principal draft');expect(second.value).toBe('Secondaire draft');expect(host.querySelector('iframe')).toBe(frame);expect(api.preview).toHaveBeenCalledTimes(1);
  for(const button of host.querySelectorAll('.crm-device-preview button')){expect(button.textContent.trim()).toBe('');expect(button.getAttribute('aria-label')).toBeTruthy();expect(button.title).toBe(button.getAttribute('aria-label'));}
});

test('parent-only field conditions stay traveler-specific and submission stays blocked',async()=>{
  await flush();const frame=host.querySelector('iframe');
  const fields='<fieldset data-tp-reservation-field-wrap><label><input type="radio" value="Oui" data-tp-reservation-field="first_time">Oui</label><label><input type="radio" value="Non" data-tp-reservation-field="first_time">Non</label></fieldset><label hidden data-tp-reservation-field-wrap data-tp-condition-rule=\'{"source":"field","target":"first_time","operator":"equals","value":"Oui"}\'><input data-tp-reservation-field="source"></label>';
  const first=documentFor(frame,fields),second=first.cloneNode(true);first.after(second);frame.dispatchEvent(new Event('load'));tick();
  expect(first.querySelector('input').name).not.toBe(second.querySelector('input').name);
  first.querySelector('input').click();tick();expect(first.querySelector('[data-tp-condition-rule]').hidden).toBe(false);expect(second.querySelector('[data-tp-condition-rule]').hidden).toBe(true);
  const submit=new Event('submit',{bubbles:true,cancelable:true});first.dispatchEvent(submit);expect(submit.defaultPrevented).toBe(true);
});
test('empty and false conditions match blank visible fields while unavailable or unanswered equality targets stay hidden',async()=>{
  await flush();const frame=host.querySelector('iframe');
  const conditional=(id,operator,target='answer')=>'<label id="'+id+'" data-tp-reservation-field-wrap data-tp-condition-rule=\''+JSON.stringify({source:'field',target,operator,value:'Oui'})+'\'><input data-tp-reservation-field="'+id+'"></label>';
  const panel=documentFor(frame,'<input data-tp-reservation-field="answer">'+conditional('blank','empty')+conditional('false','is_false')+conditional('filled','filled')+conditional('different','not_equals')+conditional('missing','empty','absent')+'<div hidden data-tp-condition-rule=\'{"source":"field","target":"absent","operator":"equals","value":"1"}\'><input data-tp-reservation-field="unavailable"></div>'+conditional('hidden-target','empty','unavailable')+'<div data-tp-secondary-hidden="1"><input data-tp-reservation-field=primary-configured-answer></div><input data-tp-reservation-field=disabled-answer disabled><div data-tp-secondary-hidden-active="1"><input data-tp-reservation-field=secondary-hidden-answer></div>'+conditional('primary-configured-target','empty','primary-configured-answer')+conditional('disabled-target','empty','disabled-answer')+conditional('secondary-hidden-target','is_false','secondary-hidden-answer'));
  frame.dispatchEvent(new Event('load'));tick();
  const hidden=id=>panel.querySelector('#'+id).hidden;expect(['blank','false','filled','different','missing','hidden-target','primary-configured-target','disabled-target','secondary-hidden-target'].map(hidden)).toEqual([false,false,true,true,true,true,false,true,true]);
  const input=panel.querySelector('[data-tp-reservation-field=answer]');
  const publicCompare=new Function(publicSource.slice(publicSource.indexOf('  function compareConditionValue('),publicSource.indexOf('  function conditionVisible('))+'\nreturn compareConditionValue;')();
  for(const value of ['0','false','Non','1','Oui','hello','']){
    input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));tick();
    for(const [id,operator] of [['blank','empty'],['false','is_false'],['filled','filled']])expect(!hidden(id)).toBe(publicCompare(value,operator,''));
  }
});

test('content height can shrink and repeated observations coalesce',async()=>{
  await flush();const frame=host.querySelector('iframe');documentFor(frame,field('first'));
  const bounds=jest.spyOn(frame.contentDocument.querySelector('main'),'getBoundingClientRect').mockReturnValue({height:1400});frame.dispatchEvent(new Event('load'));tick();expect(frame.style.height).toBe('1400px');
  bounds.mockReturnValue({height:650});for(let index=0;index<20;index++)frameObserver(frame).callback();expect(frames.size).toBe(1);tick();expect(frame.style.height).toBe('650px');
});

test('viewport-sized body padding cannot feed back into iframe height at any device width',async()=>{
  await flush();const frame=host.querySelector('iframe');documentFor(frame,field('first','50%','100%'));
  const root=frame.contentDocument.querySelector('main'),bounds=jest.spyOn(root,'getBoundingClientRect');
  const bodyBounds=jest.spyOn(frame.contentDocument.body,'getBoundingClientRect').mockImplementation(()=>({height:parseFloat(frame.style.height||'560')+82}));
  const viewport=jest.spyOn(frame.contentDocument.documentElement,'getBoundingClientRect').mockImplementation(()=>({height:parseFloat(frame.style.height||'560')}));
  frame.dispatchEvent(new Event('load'));
  const observer=frameObserver(frame);expect(observer.observe.mock.calls.map(([node])=>node)).toContain(root);expect(observer.observe.mock.calls.map(([node])=>node)).not.toContain(frame.contentDocument.body);
  for(const [mode,height] of [['mobile',1138.5],['tablet',806.25],['desktop',713.75],['mobile',1138.5]]){
    bounds.mockReturnValue({height});host.querySelector('[data-segment-value='+mode+']').click();
    for(let iteration=0;iteration<8;iteration++){observer.callback();tick();expect(frame.style.height).toBe(Math.ceil(height)+'px');}
  }
  expect(bodyBounds).not.toHaveBeenCalled();expect(viewport).not.toHaveBeenCalled();workspace.destroy();expect(observer.unobserve).toHaveBeenCalledWith(root);
});

test('Escape from a preview field reaches shared fullscreen handling and is released on disposal',async()=>{
  await flush();const frame=host.querySelector('iframe');documentFor(frame,field('first'));frame.dispatchEvent(new Event('load'));tick();
  const input=frame.contentDocument.querySelector('input'),parentEscape=jest.fn(event=>{if(event.key==='Escape')event.preventDefault();});document.addEventListener('keydown',parentEscape);
  try{
    const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});input.dispatchEvent(escape);
    expect(parentEscape).toHaveBeenCalledTimes(1);expect(escape.defaultPrevented).toBe(true);expect(parentEscape.mock.calls[0][0].target).toBe(frame);expect(typeof parentEscape.mock.calls[0][0].target.closest).toBe('function');
    const consumed=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});consumed.preventDefault();input.dispatchEvent(consumed);expect(parentEscape).toHaveBeenCalledTimes(1);
    workspace.destroy();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));expect(parentEscape).toHaveBeenCalledTimes(1);
  }finally{document.removeEventListener('keydown',parentEscape);}
});

test('late responses cannot overwrite a new destination and failure retries remain explicit',async()=>{
  await flush();let resolveOld;api.preview.mockImplementationOnce(()=>new Promise(resolve=>resolveOld=resolve)).mockRejectedValueOnce(Error('Réseau indisponible')).mockResolvedValueOnce({html:'<p>Current</p>'});
  workspace.sync(record({name:'Old request'}));await flush();workspace.sync(record({id:8,name:'New destination'}));await flush();
  expect(host.querySelector('[role=alert]').textContent).toBe('Réseau indisponible');
  resolveOld({html:'<p>Stale</p>'});await flush();expect(host.querySelector('iframe')).toBeNull();
  workspace.sync(record({id:8,name:'New destination',version:'heartbeat'}));await flush();expect(api.preview).toHaveBeenCalledTimes(3);
  host.querySelector('button.button').click();await flush();expect(api.preview).toHaveBeenCalledTimes(4);expect(host.querySelector('iframe').srcdoc).toBe('<p>Current</p>');
});
