const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-videos.js'),'utf8');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const video=(id,common,uses=0)=>({id,name:id+'.mp4',common,cover:'https://example.test/'+id+'.jpg',uses});
let api,confirm,library,dialog,done,frame;
beforeEach(()=>{
  document.body.innerHTML='<button id="anchor">Bibliothèque vidéos</button>';document.querySelector('button').focus();
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  Element.prototype.scrollIntoView=jest.fn();URL.createObjectURL=jest.fn(()=>'blob:test');URL.revokeObjectURL=jest.fn();
  // The browser reads the clip: a vertical image, or a refusal.
  frame={width:720,height:1280,fails:false};
  jest.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(function(){setTimeout(()=>{if(frame.fails)return this.onerror?.();Object.defineProperty(this,'videoWidth',{value:frame.width});Object.defineProperty(this,'duration',{value:12});Object.defineProperty(this,'videoHeight',{value:frame.height});this.onloadeddata();this.onseeked();});});
  jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({drawImage:jest.fn()});
  HTMLCanvasElement.prototype.toBlob=function(callback){callback(new Blob(['image'],{type:'image/jpeg'}));};
  library={videos:[video('un',true),video('deux',true,1),video('trois',false,2)],maxBytes:1048576};
  api={videos:jest.fn(async()=>library)};confirm=jest.fn(async()=>true);window.eval(source);
});
afterEach(()=>{jest.restoreAllMocks();document.body.replaceChildren();delete window.TriplanDestinationVideos;});
async function open(){done=window.TriplanDestinationVideos.open({api,confirm});await tick();dialog=document.querySelector('dialog');}
const q=selector=>dialog.querySelector(selector),status=()=>q('[data-videos-status]').textContent,rowOf=id=>q('[data-video-id="'+id+'"]');
const press=async(id,action)=>{rowOf(id).querySelector('[data-videos-action="'+action+'"]').click();await tick();};
async function choose(name,file){Object.defineProperty(q('[name='+name+']'),'files',{configurable:true,value:[file]});q('[name='+name+']').dispatchEvent(new Event('change',{bubbles:true}));await tick();await tick();}
const submit=async()=>{q('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();};
const clip=(size=10,type='video/mp4')=>{const file=new File(['x'],'avis.mp4',{type});Object.defineProperty(file,'size',{value:size});return file;};

test('lists the common selection, then the others, with where each one is chosen',async()=>{
  await open();const [common,others]=dialog.querySelectorAll('[data-videos-lists] section');
  expect([...common.querySelectorAll('strong')].map(node=>node.textContent)).toEqual(['un.mp4','deux.mp4']);expect(others.textContent).toContain('trois.mp4Choisie sur 2 programmes');
  expect(rowOf('un').querySelector('[data-videos-action=up]').disabled).toBe(true);expect(rowOf('deux').querySelector('[data-videos-action=down]').disabled).toBe(true);expect(rowOf('trois').querySelector('[data-videos-action=up]')).toBeNull();
  expect(q('[type=submit]').disabled).toBe(true);await submit();expect(api.videos).toHaveBeenCalledTimes(1);
});
test('a new video is sent with the cover taken from it, then the form is ready for the next one',async()=>{
  await open();await choose('video',clip());expect(q('[type=submit]').disabled).toBe(false);expect(status()).toBe('');
  await submit();const [operation,input]=api.videos.mock.calls[1];expect(operation).toBe('save');expect(input).toMatchObject({id:'',common:1});expect(input.video_file.name).toBe('avis.mp4');expect(input.video_cover.type).toBe('image/jpeg');
  expect(status()).toBe('Vidéo ajoutée.');expect(q('[data-videos-name]').textContent).toBe('');expect(document.activeElement.name).toBe('video');
});
test('wrong or heavy files are refused before any upload, and a flat clip only warns',async()=>{
  await open();await choose('video',clip(10,'video/quicktime'));expect(status()).toContain('MP4');await choose('video',clip(2097152));expect(status()).toContain('1 Mo');expect(q('[type=submit]').disabled).toBe(true);
  frame.width=1920;frame.height=1080;await choose('video',clip());expect(status()).toContain('pas verticale');expect(q('[type=submit]').disabled).toBe(false);
  frame.width=720;frame.height=1280;library.maxBytes=104857600;await choose('video',clip(20*1048576));expect(status()).toContain('lourde');expect(q('[type=submit]').disabled).toBe(false);
});
test('when the browser cannot read the clip, a chosen cover completes it',async()=>{
  await open();frame.fails=true;await choose('video',clip());expect(status()).toContain('Importer une image');expect(q('[type=submit]').disabled).toBe(true);
  await choose('cover',new File(['x'],'photo.png',{type:'image/png'}));expect(q('[type=submit]').disabled).toBe(false);await submit();expect(api.videos.mock.calls[1][1].video_cover.name).toBe('photo.png');
});
test('a video in the library can take a new cover alone, or a new file',async()=>{
  await open();await press('trois','edit');expect(dialog.textContent).toContain('Modifier la vidéo');expect(q('[name=common]')).toBeNull();
  await choose('cover',new File(['x'],'photo.png',{type:'image/png'}));await submit();expect(api.videos.mock.calls[1][1]).toMatchObject({id:'trois',video_file:undefined});expect(status()).toBe('Vidéo modifiée.');expect(dialog.textContent).toContain('Ajouter une vidéo');
});
test('the cover can be any image of the saved video, or of the file just chosen',async()=>{
  library.videos[2].url='/trois.mp4';await open();expect(q('[data-videos-pick]').hidden).toBe(true);
  await press('trois','edit');const pick=q('[data-videos-pick]'),scene=q('[data-videos-picker] video');expect(pick.hidden).toBe(false);
  pick.click();expect(q('[data-videos-picker]').hidden).toBe(false);expect(pick.getAttribute('aria-expanded')).toBe('true');expect(scene.getAttribute('src')).toBe('/trois.mp4');
  Object.defineProperties(scene,{duration:{value:30.1},videoWidth:{value:720},videoHeight:{value:1280}});
  q('[name=moment]').value=500;q('[name=moment]').dispatchEvent(new Event('input',{bubbles:true}));expect(scene.currentTime).toBeCloseTo(15);
  scene.dispatchEvent(new Event('seeked'));await tick();expect(q('[data-videos-cover-label]').textContent).toBe('image choisie à 0:15');
  confirm.mockResolvedValueOnce(false);q('[data-videos-close]').click();await tick();expect(dialog.open).toBe(true);
  await submit();expect(api.videos.mock.calls[1][1]).toMatchObject({id:'trois',video_file:undefined});expect(api.videos.mock.calls[1][1].video_cover.name).toBe('couverture.jpg');
  await choose('video',clip());q('[data-videos-pick]').click();expect(q('[data-videos-picker] video').getAttribute('src')).toBe('blob:test');
});
test('order and selection act at once; deleting says where the video disappears',async()=>{
  await open();await press('deux','up');expect(api.videos).toHaveBeenLastCalledWith('up',{id:'deux'});await press('trois','share');expect(api.videos).toHaveBeenLastCalledWith('share',{id:'trois'});await press('un','unshare');expect(api.videos).toHaveBeenLastCalledWith('unshare',{id:'un'});
  confirm.mockResolvedValueOnce(false);await press('trois','delete');expect(confirm).toHaveBeenLastCalledWith('Supprimer trois.mp4 ?','Elle disparaîtra des 2 programmes qui l’ont choisie.');expect(api.videos).toHaveBeenCalledTimes(4);
  await press('un','delete');expect(confirm).toHaveBeenLastCalledWith('Supprimer un.mp4 ?','Elle disparaîtra de toutes les pages programme.');expect(api.videos).toHaveBeenLastCalledWith('delete',{id:'un'});
});
test('the window stays open during an upload and asks before losing a chosen file',async()=>{
  await open();await choose('video',clip());confirm.mockResolvedValueOnce(false);q('[data-videos-close]').click();await tick();expect(confirm).toHaveBeenCalledWith('Abandonner cette vidéo ?',expect.any(String));expect(dialog.open).toBe(true);
  let finish;api.videos.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));await submit();expect(status()).toContain('Gardez cette fenêtre ouverte');expect(q('[data-videos-close]').disabled).toBe(true);
  const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});dialog.dispatchEvent(escape);expect(escape.defaultPrevented).toBe(true);dialog.dispatchEvent(new Event('cancel',{cancelable:true}));await tick();expect(dialog.open).toBe(true);
  finish(library);await tick();q('[data-videos-close]').click();await tick();await expect(done).resolves.toBe(library);expect(document.querySelector('dialog')).toBeNull();expect(document.activeElement.id).toBe('anchor');
});
test('a refusal keeps the chosen file; an unknown outcome reads the list again and never repeats the upload',async()=>{
  await open();await choose('video',clip());api.videos.mockRejectedValueOnce(Error('Vidéo illisible.'));await submit();expect(status()).toBe('Vidéo illisible.');expect(q('[data-videos-name]').textContent).toBe('avis.mp4');expect(q('[type=submit]').disabled).toBe(false);
  api.videos.mockRejectedValueOnce(Object.assign(Error('x'),{uncertain:true}));await submit();expect(status()).toContain('non confirmé');expect(api.videos).toHaveBeenLastCalledWith();expect(api.videos.mock.calls.filter(call=>call[0]==='save')).toHaveLength(2);
});
test('a library that cannot be read offers a retry',async()=>{
  api.videos.mockRejectedValueOnce(Error('Indisponible.'));await open();expect(status()).toBe('Indisponible.');q('[data-videos-retry]').click();await tick();expect(rowOf('un')).not.toBeNull();expect(status()).toBe('');
});
test('file names are shown as text',async()=>{
  library.videos=[{...video('x',true),name:'<img src=x onerror=alert(1)>.mp4'}];await open();expect(q('[data-videos-lists] strong').textContent).toBe('<img src=x onerror=alert(1)>.mp4');expect(q('[data-videos-lists] strong img')).toBeNull();
});
