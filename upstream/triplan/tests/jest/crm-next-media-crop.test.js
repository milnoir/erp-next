const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/media-crop.js'),'utf8');
const image={id:7,url:'https://example.test/photo.jpg',width:1200,height:800};
let picker;
const button=text=>[...document.querySelectorAll('button')].find(node=>node.textContent===text||node.getAttribute('aria-label')===text);
const ready=()=>document.querySelector('.crm-media-crop img').dispatchEvent(new Event('load'));
beforeEach(()=>{document.body.innerHTML='<button id="origin">Photo</button>';document.querySelector('#origin').focus();window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};window.fetch=jest.fn();window.eval(source);});
afterEach(()=>{picker?.remove();picker=null;document.body.replaceChildren();delete window.CrmMediaCrop;delete window.PrototypeMotion;delete window.CrmDevicePreview;delete window.CrmDestinationPhotos;window.CrmNextHooks.provide('mediaCropPreview',undefined);});
test.each([true,false])('entry obeys shared motion permission %s and cancels on disposal',async enabled=>{
  const cancel=jest.fn();window.PrototypeMotion={enabled:()=>enabled,animate:jest.fn(()=>({cancel}))};picker=window.CrmMediaCrop.pick({image});expect(document.querySelector('.fa-xmark')).not.toBeNull();expect(document.querySelector('.fa-minus')).not.toBeNull();expect(document.querySelector('.fa-plus')).not.toBeNull();expect(window.PrototypeMotion.animate).toHaveBeenCalledTimes(enabled?1:0);if(enabled)expect(window.PrototypeMotion.animate.mock.calls[0][2]).toEqual({duration:180});picker.remove();await expect(picker).resolves.toBeNull();expect(cancel).toHaveBeenCalledTimes(enabled?1:0);
});
test('crop accepts only the current attachment and keeps original inputs immutable',async()=>{
  const crop={attachmentId:7,x:20,y:65,zoom:1.4};picker=window.CrmMediaCrop.pick({image,crop});expect(button('Utiliser ces cadrages').disabled).toBe(true);ready();const zoom=document.querySelector('input');zoom.value='2';zoom.dispatchEvent(new Event('input'));button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({attachmentId:7,x:20,y:65,zoom:2});expect(crop).toEqual({attachmentId:7,x:20,y:65,zoom:1.4});expect(window.fetch).not.toHaveBeenCalled();expect(document.activeElement.id).toBe('origin');
});
test('an old attachment crop is discarded and keyboard adjustments are immediate',async()=>{
  picker=window.CrmMediaCrop.pick({image,crop:{attachmentId:8,x:5,y:5,zoom:3}});ready();const stage=document.querySelector('.crm-media-crop-stage');stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true,cancelable:true}));stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}));button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({attachmentId:7,x:40,y:51,zoom:1});
});
test('pointer displacement uses cover overflow, clamps and rolls back pointer cancellation',async()=>{
  picker=window.CrmMediaCrop.pick({image});ready();const stage=document.querySelector('.crm-media-crop-stage');stage.getBoundingClientRect=()=>({width:400,height:400});const event=(type,x,y)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.assign(e,{button:0,pointerId:1,clientX:x,clientY:y});stage.dispatchEvent(e);};event('pointerdown',100,100);event('pointermove',150,150);expect(document.querySelector('.crm-media-crop img').style.objectPosition).toBe('25% 50%');event('pointercancel',150,150);expect(document.querySelector('.crm-media-crop img').style.objectPosition).toBe('50% 50%');event('pointerdown',100,100);event('pointermove',1000,100);event('pointerup',1000,100);button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({attachmentId:7,x:0,y:50,zoom:1});
});
test('load failure cannot accept and forced removal resolves cancellation once',async()=>{
  picker=window.CrmMediaCrop.pick({image});document.querySelector('.crm-media-crop img').dispatchEvent(new Event('error'));expect(button('Utiliser ces cadrages').disabled).toBe(true);expect(document.querySelector('[role=alert]').textContent).toContain('réessayez');picker.remove();picker.remove();await expect(picker).resolves.toBeNull();expect(document.querySelector('dialog')).toBeNull();expect(window.fetch).not.toHaveBeenCalled();
});
test('escape and reset never modify a shared attachment',async()=>{
  picker=window.CrmMediaCrop.pick({image,crop:{attachmentId:7,x:0,y:0,zoom:4},variant:'weekend'});ready();button('Recentrer').click();expect(window.CrmMediaCrop.style(null)).toEqual({objectPosition:'50% 50%',transformOrigin:'50% 50%',scale:'1'});document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}));await expect(picker).resolves.toBeNull();expect(window.fetch).not.toHaveBeenCalled();
});
test('unsafe image URLs fail before adding a dialog',async()=>{
  picker=window.CrmMediaCrop.pick({image:{...image,url:'javascript:alert(1)'}});await expect(picker).rejects.toThrow('chargée');expect(document.querySelector('dialog')).toBeNull();
});

test('device crops remain independent, preserve prior overrides and reset only the selected device',async()=>{
  let change;window.CrmDevicePreview={html:()=>'<div></div>',mount:(_,options)=>{change=options.onChange;return {destroy:jest.fn()};}};
  const crop={attachmentId:7,x:20,y:60,zoom:1.2,tablet:{x:80,y:10,zoom:2},mobile:{x:30,y:40,zoom:1.5}};
  picker=window.CrmMediaCrop.pick({image,crop});ready();change('tablet');expect(document.querySelector('input').value).toBe('2');
  document.querySelector('.crm-media-crop-stage').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  change('mobile');button('Recentrer').click();change('desktop');expect(document.querySelector('input').value).toBe('1.2');
  button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({attachmentId:7,x:20,y:60,zoom:1.2,tablet:{x:79,y:10,zoom:2},mobile:{x:50,y:50,zoom:1}});
  expect(crop.tablet.x).toBe(80);expect(window.CrmMediaCrop.style(crop,'tablet').objectPosition).toBe('80% 10%');
});

test('visiting inherited devices preserves flat metadata and follows later desktop edits',async()=>{
  let change;window.CrmDevicePreview={html:()=>'<div></div>',mount:(_,options)=>{change=options.onChange;return {destroy:jest.fn()};}};
  const crop={attachmentId:7,x:20,y:60,zoom:1.2};picker=window.CrmMediaCrop.pick({image,crop});ready();
  change('mobile');change('tablet');change('desktop');const zoom=document.querySelector('input');zoom.value='2';zoom.dispatchEvent(new Event('input'));
  change('mobile');expect(zoom.value).toBe('2');change('tablet');expect(zoom.value).toBe('2');button('Utiliser ces cadrages').click();
  await expect(picker).resolves.toEqual({attachmentId:7,x:20,y:60,zoom:2});expect(crop).toEqual({attachmentId:7,x:20,y:60,zoom:1.2});
});

test('only actually edited devices acquire overrides, even after switching and boundary no-ops',async()=>{
  let change;window.CrmDevicePreview={html:()=>'<div></div>',mount:(_,options)=>{change=options.onChange;return {destroy:jest.fn()};}};
  picker=window.CrmMediaCrop.pick({image,crop:{attachmentId:7,x:0,y:50,zoom:1}});ready();const stage=document.querySelector('.crm-media-crop-stage');
  change('tablet');stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
  change('mobile');stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));
  change('desktop');button('Augmenter le zoom').click();change('tablet');expect(document.querySelector('input').value).toBe('1.1');change('mobile');expect(document.querySelector('input').value).toBe('1');
  button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({attachmentId:7,x:0,y:50,zoom:1.1,mobile:{x:1,y:50,zoom:1}});
});

test.each([false,true])('pointer cancellation restores inherited/explicit device state (original override %s)',async overridden=>{
  let change;window.CrmDevicePreview={html:()=>'<div></div>',mount:(_,options)=>{change=options.onChange;return {destroy:jest.fn()};}};
  const crop={attachmentId:7,x:50,y:50,zoom:1,...(overridden?{mobile:{x:30,y:40,zoom:2}}:{})};picker=window.CrmMediaCrop.pick({image,crop});ready();change('mobile');
  const stage=document.querySelector('.crm-media-crop-stage');stage.getBoundingClientRect=()=>({width:400,height:400});
  const event=(type,x)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.assign(e,{button:0,pointerId:1,clientX:x,clientY:100});stage.dispatchEvent(e);};
  event('pointerdown',100);event('pointermove',150);event('pointercancel',150);change('desktop');button('Augmenter le zoom').click();change('mobile');
  expect(document.querySelector('input').value).toBe(overridden?'2':'1.1');button('Utiliser ces cadrages').click();await expect(picker).resolves.toEqual({...crop,zoom:1.1});
});

test('public content visibility changes only the preview and releases it on cancel',async()=>{
  const viewer={update:jest.fn(),setContent:jest.fn(),destroy:jest.fn(),setDevice:jest.fn()};window.CrmDestinationPhotos={card:jest.fn(()=>viewer)};window.CrmNextHooks.provide('mediaCropPreview',window.CrmDestinationPhotos.card);
  picker=window.CrmMediaCrop.pick({image,record:{id:9},variant:'weekend',previewHtml:'<main>Real public card</main>'});
  expect(window.CrmDestinationPhotos.card).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({variant:'weekend',html:'<main>Real public card</main>'}));
  button('Masquer le contenu').click();expect(viewer.setContent).toHaveBeenLastCalledWith(false);button('Afficher le contenu').click();expect(viewer.setContent).toHaveBeenLastCalledWith(true);
  picker.remove();await expect(picker).resolves.toBeNull();expect(viewer.destroy).toHaveBeenCalledTimes(1);expect(window.fetch).not.toHaveBeenCalled();
});
