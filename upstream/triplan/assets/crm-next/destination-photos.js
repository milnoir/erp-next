/* Compact image fields; public renderers remain isolated in on-demand previews. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const variants={normal:{label:'Carte destination',image:'image',id:'imageId',crop:'imageCrop'},weekend:{label:'Carte week-end',image:'weekendImage',id:'weekendImageId',crop:'weekendImageCrop'}};
  // The public catalogue's desktop cards use a four-column 1440px viewport.
  // Form previews retain their separate 1024px desktop viewport.
  const cardWidths={desktop:1440,tablet:768,mobile:375};
  const cache=new Map();
  function documents(record,api){
    const key=record.id+':'+record.version;
    if(!cache.has(key)){
      const task=Promise.resolve().then(()=>api.photosPreview(record.id)).then(data=>{
        if(!data||typeof data.normal!=='string'||typeof data.weekend!=='string')throw Error('Aperçu des photos indisponible.');return data;
      }).catch(error=>{cache.delete(key);throw error;});
      cache.set(key,task);if(cache.size>8)cache.delete(cache.keys().next().value);
    }return cache.get(key);
  }
  const imageFor=(record,variant)=>record[variants[variant].image]||(variant==='weekend'?record.image:null);
  const cropFor=(record,variant)=>variant==='weekend'&&!record.weekendImage?record.imageCrop:record[variants[variant].crop];
  function imageName(image){
    if(!image)return 'Aucune image';
    if(image.filename||image.name||image.title)return image.filename||image.name||image.title;
    try{return decodeURIComponent(new URL(image.url,location.origin).pathname.split('/').pop())||'Image '+image.id;}catch{return 'Image '+image.id;}
  }
  function tools(variant,image,editing){
    const control=(action,name,label,disabled=false)=>'<button type="button" class="icon-button" data-photo-'+action+'="'+variant+'" aria-label="'+label+' · '+variants[variant].label.toLowerCase()+'" title="'+label+'"'+(disabled?' disabled':'')+'>'+icon(name)+'</button>';
    return (editing?control('change','image','Changer l’image')+control('reframe','crop-simple','Recadrer la photo',!image):'')+control('open','eye','Aperçu de la photo',!image)+(editing?control('remove','trash-can','Retirer la photo',!image):'');
  }
  function fields(record,editing=false){
    return Object.entries(variants).map(([variant,config])=>{
      const image=imageFor(record,variant);
      return '<div class="destination-photo-field" data-photo-variant="'+variant+'"><dt>'+config.label+'</dt><dd><span class="destination-photo-name" title="'+esc(imageName(image))+'">'+esc(imageName(image))+'</span><span class="destination-photo-tools">'+tools(variant,image,editing)+'</span></dd></div>';
    }).join('');
  }
  function render(record,editing=false){return '<dl class="identity-read workspace-facts destination-photo-fields'+(editing?' is-editing':'')+'">'+fields(record,editing)+'</dl>';}
  /** Keep a real device viewport, but expose only the public card's measured bounds. */
  function card(host,{record,variant,html,device='desktop',onReady,onError}={}){
    const frame=document.createElement('iframe'),clip=document.createElement('div');
    let observer,dead=false,showContent=true,current=record;
    frame.className='destination-photo-preview';frame.title='Aperçu public · '+variants[variant].label.toLowerCase();frame.setAttribute('sandbox','allow-same-origin');frame.tabIndex=-1;
    clip.className='destination-photo-viewport';clip.append(frame);host.replaceChildren(clip);
    const mediaSelector=variant==='weekend'?'.tp-weekend-card__image':'.tp-gt-card__media';
    const contents=variant==='weekend'?'.tp-weekend-card__content,.tp-weekend-card__badges,.tp-weekend-card__overlay':'.tp-gt-card__body,.tp-gt-card__dates-badge,.tp-gt-card__fav';
    function measure(){
      if(dead)return;const publicCard=frame.contentDocument?.querySelector('.tp-gt-card,.tp-weekend-card');if(!publicCard)return;
      const box=publicCard.getBoundingClientRect();if(!box.width||!box.height)return;
      clip.style.width=Math.ceil(box.width)+'px';clip.style.height=Math.ceil(box.height)+'px';
      frame.style.height=Math.ceil(box.bottom)+'px';frame.style.left=-box.left+'px';frame.style.top=-box.top+'px';
    }
    function paint(){
      const doc=frame.contentDocument,media=doc?.querySelector(mediaSelector);if(!media)return;
      const image=imageFor(current,variant),crop=cropFor(current,variant);let img=media.querySelector('img');
      if(!image?.url){img?.remove();return;}
      if(!img){img=doc.createElement('img');img.alt='';img.loading='eager';media.prepend(img);}
      img.onload=()=>{if(!dead){measure();onReady?.();}};img.onerror=()=>{if(!dead)onError?.();};
      if(img.getAttribute('src')!==image.url)img.src=image.url;
      Object.assign(img.style,window.CrmMediaCrop?.style(crop?.attachmentId===Number(image.id)?crop:null,device)||{});
      doc.querySelectorAll(contents).forEach(node=>{node.style.visibility=showContent?'':'hidden';});
      if(img.complete&&img.naturalWidth)onReady?.();measure();
    }
    function resize(next){device=next;frame.style.width=(cardWidths[device]||cardWidths.desktop)+'px';paint();measure();}
    function load(){
      if(dead)return;observer?.disconnect();const publicCard=frame.contentDocument?.querySelector('.tp-gt-card,.tp-weekend-card');
      if(publicCard&&typeof ResizeObserver==='function'){observer=new ResizeObserver(measure);observer.observe(publicCard);}paint();
    }
    frame.addEventListener('load',load);resize(device);frame.srcdoc=html;
    return {frame,setDevice:resize,update(next){current=next;paint();},setContent(show){showContent=show;paint();},
      geometry(){const img=frame.contentDocument?.querySelector(mediaSelector+' img'),media=img?.parentElement,box=media?.getBoundingClientRect();return box?{width:box.width,height:box.height,naturalWidth:img.naturalWidth,naturalHeight:img.naturalHeight}:null;},
      destroy(){dead=true;observer?.disconnect();frame.removeEventListener('load',load);const img=frame.contentDocument?.querySelector('img');if(img){img.onload=null;img.onerror=null;}clip.remove();}};
  }
  function preview(record,variant,{data=window.TriplanNextDestinations,anchor=document.activeElement}={}){
    const dialog=document.createElement('dialog');dialog.className='destination-photo-lightbox';dialog.setAttribute('aria-label',variants[variant].label);
    dialog.innerHTML='<header><h2>'+variants[variant].label+'</h2><div data-photo-device>'+window.CrmDevicePreview.html({label:'Format de l’aperçu photo'})+'</div><button type="button" class="icon-button" data-photo-close aria-label="Fermer l’aperçu">'+icon('xmark')+'</button></header><div class="destination-photo-lightbox-body" data-photo-stage><span class="skeleton-bar" role="status" aria-label="Chargement de l’aperçu"></span></div>';
    document.body.append(dialog);const stage=dialog.querySelector('[data-photo-stage]');let dead=false,viewer,device='desktop',entry,generation=0;
    const selector=window.CrmDevicePreview.mount(dialog.querySelector('[data-photo-device]'),{onChange(value){device=value;viewer?.setDevice(value);}});
    function close(){if(dead)return;dead=true;generation++;entry?.cancel();selector.destroy();viewer?.destroy();dialog.close();dialog.remove();if(anchor?.isConnected)anchor.focus({preventScroll:true});}
    dialog.querySelector('[data-photo-close]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    function failure(error,request){
      if(dead||request!==generation)return;viewer?.destroy();viewer=null;stage.replaceChildren();
      const message=document.createElement('p'),retry=document.createElement('button');message.textContent=error.message;message.setAttribute('role','alert');retry.type='button';retry.className='button soft';retry.textContent='Réessayer';retry.onclick=load;stage.append(message,retry);
    }
    async function load(){
      const request=++generation;viewer?.destroy();viewer=null;
      stage.innerHTML='<span class="skeleton-bar" role="status" aria-label="Chargement de l’aperçu"></span>';
      try{const docs=await documents(record,data);if(dead||request!==generation)return;viewer=card(stage,{record,variant,html:docs[variant],device,onError:()=>failure(Error('L’image ne peut pas être chargée. Réessayez.'),request)});}
      catch(error){failure(error,request);}
    }
    dialog.showModal();if(window.PrototypeMotion?.enabled())entry=window.PrototypeMotion.animate(dialog,[{opacity:0,transform:'translateY(5px) scale(.99)'},{opacity:1,transform:'none'}],{duration:180});void load();return {remove:close};
  }
  function attach(host,initial,{data=window.TriplanNextDestinations}={}){
    let record=initial,opened;
    const click=event=>{const button=event.target.closest('[data-photo-open]');if(!button||button.closest('form'))return;event.preventDefault();opened?.remove();opened=preview(record,button.dataset.photoOpen,{data,anchor:button});};
    host.addEventListener('click',click);
    return {sync(next){record=next;},destroy(){opened?.remove();host.removeEventListener('click',click);}};
  }
  function mount(host,{record:initial,onChange,onBusy,onError}={}){
    let record=structuredClone(initial),dead=false,working=false,picker=null,opened;
    host.innerHTML=render(record,true);
    const update=()=>{
      host.querySelectorAll('[data-photo-variant]').forEach(node=>{
        const image=imageFor(record,node.dataset.photoVariant),name=node.querySelector('.destination-photo-name');name.textContent=imageName(image);name.title=imageName(image);
        node.querySelectorAll('button').forEach(control=>{control.disabled=working||(!control.hasAttribute('data-photo-change')&&!image);});
      });
    };
    const values=()=>Object.fromEntries(Object.values(variants).flatMap(config=>[[config.id,Number(record[config.image]?.id||0)],[config.crop,record[config.crop]||null]]));
    async function choose(control){
      if(dead||working)return;const variant=control.dataset.photoChange||control.dataset.photoReframe||control.dataset.photoRemove||control.dataset.photoOpen,config=variants[variant];if(!config)return;
      if(control.hasAttribute('data-photo-open')){opened?.remove();opened=preview(record,variant,{anchor:control});return;}
      if(control.hasAttribute('data-photo-remove')){record[config.image]=null;record[config.crop]=null;update();onChange?.();return;}
      working=true;onBusy?.();update();
      try{
        let image=imageFor(record,variant);
        if(control.hasAttribute('data-photo-change')){
          if(!window.CrmMediaLibrary?.pick)throw Error('La médiathèque est indisponible. Réessayez.');
          picker=window.CrmMediaLibrary.pick({multiple:false,selectedIds:image?[image.id]:[],recordId:record.id,scope:'destination',anchor:control});
          const selected=await picker;picker=null;if(dead||!selected?.length)return;image=selected[0];
        }
        if(!image)return;if(!window.CrmMediaCrop?.pick)throw Error('Le cadrage est indisponible. Réessayez.');
        const docs=await documents(record,window.TriplanNextDestinations);if(dead)return;
        picker=window.CrmMediaCrop.pick({image,crop:cropFor(record,variant),variant,anchor:control,record,previewHtml:docs[variant]});
        const crop=await picker;picker=null;if(dead||crop===null)return;
        record[config.image]=image;record[config.crop]=crop;update();onChange?.();
      }catch(error){if(!dead)onError?.(error.message);}finally{working=false;if(!dead){update();onBusy?.();}}
    }
    const click=event=>{const control=event.target.closest('[data-photo-change],[data-photo-reframe],[data-photo-remove],[data-photo-open]');if(control){event.preventDefault();void choose(control);}};
    host.addEventListener('click',click);update();
    return {values,busy:()=>working,destroy(){dead=true;picker?.remove?.();opened?.remove();host.removeEventListener('click',click);}};
  }
  window.CrmDestinationPhotos={render,fields,attach,mount,card,preview};
  // The shared media crop dialog previews the public destination card while cropping.
  window.CrmNextHooks.provide('mediaCropPreview',card);
})();
