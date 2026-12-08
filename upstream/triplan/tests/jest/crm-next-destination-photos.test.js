const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-photos.js'),'utf8');
const image=(id=1)=>({id,url:'https://example.test/'+id+'.jpg',width:1200,height:800});
const record=extra=>({id:9,version:'v1',name:'Atlas',canEdit:true,image:image(),weekendImage:null,imageCrop:null,weekendImageCrop:null,...extra});
const settle=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
let root,editor,changed,error;
beforeEach(()=>{
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  window.ResizeObserver=jest.fn(()=>({observe:jest.fn(),disconnect:jest.fn()}));
  window.TriplanNextDestinations={photosPreview:jest.fn(async()=>({normal:'<main><article class="tp-gt-card"><div class="tp-gt-card__media"><img></div></article></main>',weekend:'<main><a class="tp-weekend-card"><div class="tp-weekend-card__image"><img></div></a></main>'}))};
  window.CrmMediaLibrary={pick:jest.fn(async()=>[image(2)])};
  window.CrmMediaCrop={pick:jest.fn(async()=>({attachmentId:2,x:25,y:60,zoom:1.5})),style:jest.fn(crop=>({objectPosition:crop?crop.x+'% '+crop.y+'%':'50% 50%',transformOrigin:'50% 50%',scale:String(crop?.zoom||1)}))};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.CrmDevicePreview={html:()=>'<div class=devices></div>',mount:()=>({destroy:jest.fn()}),modes:{desktop:{width:1024},tablet:{width:768},mobile:{width:375}}};
  window.eval(source);root=document.createElement('div');document.body.replaceChildren(root);changed=jest.fn();error=jest.fn();
});
afterEach(()=>{editor?.destroy();editor=null;delete window.CrmDestinationPhotos;delete window.CrmMediaLibrary;delete window.CrmMediaCrop;delete window.TriplanNextDestinations;document.body.replaceChildren();});
function mount(extra={}){editor=window.CrmDestinationPhotos.mount(root,{record:record(extra),onChange:changed,onError:error});}

test('selecting an image requires accepted framing before changing the independent draft',async()=>{
  mount();root.querySelector('[data-photo-change="normal"]').click();expect(editor.busy()).toBe(true);await settle();
  expect(window.CrmMediaLibrary.pick).toHaveBeenCalledWith(expect.objectContaining({scope:'destination',recordId:9,multiple:false,selectedIds:[1]}));
  expect(window.CrmMediaCrop.pick).toHaveBeenCalledWith(expect.objectContaining({image:image(2),variant:'normal'}));
  expect(editor.values()).toEqual({imageId:2,weekendImageId:0,imageCrop:{attachmentId:2,x:25,y:60,zoom:1.5},weekendImageCrop:null});
  expect(changed).toHaveBeenCalledTimes(1);expect(editor.busy()).toBe(false);
});

test('cancelling crop or media selection retains original image and framing without change feedback',async()=>{
  const crop={attachmentId:1,x:70,y:20,zoom:2};mount({imageCrop:crop});window.CrmMediaCrop.pick.mockResolvedValue(null);
  root.querySelector('[data-photo-change="normal"]').click();await settle();expect(editor.values().imageId).toBe(1);expect(editor.values().imageCrop).toEqual(crop);expect(changed).not.toHaveBeenCalled();
  window.CrmMediaLibrary.pick.mockResolvedValue(null);root.querySelector('[data-photo-change="weekend"]').click();await settle();expect(window.CrmMediaCrop.pick).toHaveBeenCalledTimes(1);expect(changed).not.toHaveBeenCalled();
});

test('rapid repeated image clicks cannot start multiple pickers and disposal ignores a late crop',async()=>{
  let resolve;const pending=new Promise(done=>{resolve=done;});pending.remove=jest.fn();window.CrmMediaCrop.pick.mockReturnValue(pending);mount();
  const button=root.querySelector('[data-photo-change="normal"]');button.click();button.click();await settle();expect(window.CrmMediaLibrary.pick).toHaveBeenCalledTimes(1);expect(window.CrmMediaCrop.pick).toHaveBeenCalledTimes(1);
  editor.destroy();expect(pending.remove).toHaveBeenCalledTimes(1);resolve({attachmentId:2,x:0,y:0,zoom:2});await settle();expect(changed).not.toHaveBeenCalled();expect(editor.values().imageId).toBe(1);
});

test('crop failures preserve selected draft and report an actionable error',async()=>{
  mount();window.CrmMediaCrop.pick.mockRejectedValue(Error('Image indisponible'));root.querySelector('[data-photo-change="normal"]').click();await settle();
  expect(error).toHaveBeenCalledWith('Image indisponible');expect(editor.values().imageId).toBe(1);expect(editor.busy()).toBe(false);expect(changed).not.toHaveBeenCalled();
});

test('reframing an inherited weekend photo starts from the currently displayed normal crop',async()=>{
  const crop={attachmentId:1,x:20,y:70,zoom:2};mount({imageCrop:crop});window.CrmMediaCrop.pick.mockResolvedValue(null);
  root.querySelector('[data-photo-reframe="weekend"]').click();await settle();expect(window.CrmMediaCrop.pick).toHaveBeenCalledWith(expect.objectContaining({image:image(),crop,variant:'weekend'}));expect(editor.values().weekendImageId).toBe(0);
});


test('image fields stay compact and load public documents only when preview is requested',async()=>{
  mount();expect(root.querySelectorAll('iframe')).toHaveLength(0);expect(window.TriplanNextDestinations.photosPreview).not.toHaveBeenCalled();
  expect(root.querySelector('[data-photo-variant="normal"]').textContent).toContain('1.jpg');
  expect(root.querySelector('[data-photo-variant="normal"]').querySelectorAll('button')).toHaveLength(4);
  root.querySelector('[data-photo-open="normal"]').click();await settle();
  const frame=document.querySelector('dialog iframe');expect(frame.getAttribute('sandbox')).toBe('allow-same-origin');
  frame.contentDocument.body.innerHTML=frame.srcdoc;frame.dispatchEvent(new Event('load'));
  expect(frame.contentDocument.querySelector('img').src).toBe(image().url);expect(window.TriplanNextDestinations.photosPreview).toHaveBeenCalledTimes(1);
  document.querySelector('[data-photo-close]').click();expect(document.querySelector('dialog')).toBeNull();
});

test('card previews use the actual public desktop viewport and measure the card rather than its wide wrapper',()=>{
  const controller=window.CrmDestinationPhotos.card(root,{record:record(),variant:'normal',html:'<main><article class="tp-gt-card"><div class="tp-gt-card__media"><img></div></article></main>'});
  const frame=controller.frame;expect(frame.style.width).toBe('1440px');expect(window.CrmDevicePreview.modes.desktop.width).toBe(1024);
  frame.contentDocument.body.innerHTML=frame.srcdoc;const publicCard=frame.contentDocument.querySelector('article');publicCard.getBoundingClientRect=()=>({left:144,top:0,width:270,height:430,bottom:430});frame.dispatchEvent(new Event('load'));
  const clip=root.querySelector('.destination-photo-viewport');expect(clip.style.width).toBe('270px');expect(clip.style.height).toBe('430px');expect(frame.style.left).toBe('-144px');
  controller.setDevice('tablet');expect(frame.style.width).toBe('768px');controller.setDevice('mobile');expect(frame.style.width).toBe('375px');controller.setDevice('desktop');expect(frame.style.width).toBe('1440px');
  controller.destroy();expect(window.ResizeObserver.mock.results[0].value.disconnect).toHaveBeenCalled();expect(root.querySelector('iframe')).toBeNull();
});

test('read-only preview uses latest heartbeat data without fetching an iframe eagerly',async()=>{
  const initial=record();root.innerHTML=window.CrmDestinationPhotos.render(initial);const controller=window.CrmDestinationPhotos.attach(root,initial);
  controller.sync(record({version:'v2',image:image(2)}));expect(window.TriplanNextDestinations.photosPreview).not.toHaveBeenCalled();
  root.querySelector('[data-photo-open="normal"]').click();await settle();const frame=document.querySelector('iframe');frame.contentDocument.body.innerHTML=frame.srcdoc;frame.dispatchEvent(new Event('load'));
  expect(frame.contentDocument.querySelector('img').src).toBe(image(2).url);controller.destroy();expect(document.querySelector('dialog')).toBeNull();
});

test('failed preview retries in place and restores focus on close',async()=>{
  mount();window.TriplanNextDestinations.photosPreview.mockRejectedValueOnce(Error('Connexion interrompue'));
  const button=root.querySelector('[data-photo-open="normal"]');button.click();await settle();expect(document.querySelector('[role=alert]').textContent).toContain('Connexion interrompue');
  [...document.querySelectorAll('dialog button')].find(node=>node.textContent==='Réessayer').click();await settle();expect(document.querySelector('dialog iframe')).not.toBeNull();
  document.querySelector('[data-photo-close]').click();expect(document.activeElement).toBe(button);
});

test('actual preview image failure releases its observer and retries the image without resurrecting stale frames',async()=>{
  mount();const button=root.querySelector('[data-photo-open="normal"]');button.click();await settle();
  const first=document.querySelector('dialog iframe');first.contentDocument.body.innerHTML=first.srcdoc;first.dispatchEvent(new Event('load'));
  const oldImage=first.contentDocument.querySelector('img'),lateError=oldImage.onerror,firstObserver=window.ResizeObserver.mock.results[0].value;
  oldImage.dispatchEvent(new Event('error'));expect(document.querySelector('dialog [role=alert]').textContent).toContain('L’image ne peut pas être chargée');expect(document.querySelector('dialog iframe')).toBeNull();expect(firstObserver.disconnect).toHaveBeenCalled();expect(oldImage.onerror).toBeNull();
  [...document.querySelectorAll('dialog button')].find(node=>node.textContent==='Réessayer').click();await settle();
  const second=document.querySelector('dialog iframe');expect(second).not.toBe(first);second.contentDocument.body.innerHTML=second.srcdoc;second.dispatchEvent(new Event('load'));expect(second.contentDocument.querySelector('img').src).toBe(image().url);
  lateError();expect(document.querySelector('dialog iframe')).toBe(second);expect(document.querySelector('dialog [role=alert]')).toBeNull();
  document.querySelector('[data-photo-close]').click();expect(document.activeElement).toBe(button);expect(document.querySelector('dialog')).toBeNull();lateError();expect(document.querySelector('dialog')).toBeNull();
});

test('deleting a photo clears its crop and preserves the other independent image',async()=>{
  mount({weekendImage:image(2),imageCrop:{attachmentId:1,x:10,y:20,zoom:2}});root.querySelector('[data-photo-remove="normal"]').click();
  expect(editor.values()).toEqual({imageId:0,imageCrop:null,weekendImageId:2,weekendImageCrop:null});expect(root.querySelector('[data-photo-open="normal"]').disabled).toBe(true);expect(changed).toHaveBeenCalledTimes(1);
});
