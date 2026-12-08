/* Shared, non-destructive framing for the public destination cards. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const node=(tag,text,cls)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(cls)element.className=cls;return element;};
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  const normalized=(crop,id)=>({attachmentId:Number(id),x:clamp(Number.isFinite(Number(crop?.x))?Number(crop.x):50,0,100),y:clamp(Number.isFinite(Number(crop?.y))?Number(crop.y):50,0,100),zoom:clamp(Number(crop?.zoom)||1,1,4)});
  function style(crop,device='desktop'){const value=normalized(device==='desktop'?crop:crop?.[device]||crop,crop?.attachmentId);return {objectPosition:value.x+'% '+value.y+'%',transformOrigin:value.x+'% '+value.y+'%',scale:String(value.zoom)};}
  function open(options={}){
    const image=options.image||{},id=Number(image.id),anchor=options.anchor||document.activeElement;
    if(!Number.isInteger(id)||id<1)throw new Error(t('Choisissez une image avant de la cadrer.'));
    let url;try{url=new URL(image.url,location.origin);if(!['http:','https:'].includes(url.protocol))throw new Error();}catch{throw new Error(t('Cette image ne peut pas être chargée.'));}
    const original=options.crop?.attachmentId===id?options.crop:null;
    const crops=Object.fromEntries(['desktop','tablet','mobile'].map(device=>[device,normalized(device==='desktop'?original:original?.[device]||original,id)]));
    const overrides=new Set(['tablet','mobile'].filter(device=>original&&Object.hasOwn(original,device)));
    let device='desktop',value=crops.desktop,closed=false,loaded=false,drag=null,entry,viewer,selector,contentVisible=true;
    const dialog=node('dialog',undefined,'crm-media-crop'),heading=node('h2',options.variant==='weekend'?t('Cadrer la photo du week-end'):t('Cadrer la photo')),header=node('header'),stage=node('div',undefined,'crm-media-crop-stage'),photo=node('img'),status=node('p',undefined,'crm-media-crop-status'),controls=node('div',undefined,'crm-media-crop-controls'),footer=node('footer');
    const button=(text,action,cls='button soft')=>{const element=node('button',text,cls);element.type='button';element.onclick=action;return element;};
    const iconButton=(label,name,action)=>{const control=button('',action,'icon-button');control.setAttribute('aria-label',label);control.title=label;const icon=node('i',undefined,'fa-solid fa-'+name);icon.setAttribute('aria-hidden','true');control.append(icon);return control;};
    dialog.setAttribute('aria-label',heading.textContent);header.append(heading,iconButton(t('Fermer le cadrage'),'xmark',()=>finish(null)));
    stage.tabIndex=0;stage.setAttribute('role','group');stage.setAttribute('aria-label',t('Déplacer la photo avec les flèches. Majuscule : déplacement plus grand.'));photo.alt=image.alt||'';photo.draggable=false;photo.decoding='async';stage.append(photo);status.setAttribute('role','status');
    const toolbar=node('div',undefined,'crm-media-crop-toolbar'),formats=node('div');
    if(window.CrmDevicePreview){formats.innerHTML=window.CrmDevicePreview.html({label:t('Cadrage par appareil')});toolbar.append(formats);selector=window.CrmDevicePreview.mount(formats,{onChange(next){stop();device=next;if(device!=='desktop'&&!overrides.has(device))Object.assign(crops[device],crops.desktop);value=crops[device];viewer?.setDevice(device);paint();}});}
    const contentButton=iconButton(t('Masquer le contenu'),'eye',()=>{contentVisible=!contentVisible;contentButton.setAttribute('aria-pressed',String(contentVisible));contentButton.setAttribute('aria-label',contentVisible?t('Masquer le contenu'):t('Afficher le contenu'));contentButton.title=contentVisible?t('Masquer le contenu'):t('Afficher le contenu');contentButton.firstChild.className='fa-solid fa-'+(contentVisible?'eye':'eye-slash');viewer?.setContent(contentVisible);});contentButton.setAttribute('aria-pressed','true');if(options.previewHtml)toolbar.append(contentButton);
    const zoom=node('input'),label=node('label',t('Zoom')),output=node('output'),minus=iconButton(t('Réduire le zoom'),'minus',()=>changeZoom(value.zoom-.1)),plus=iconButton(t('Augmenter le zoom'),'plus',()=>changeZoom(value.zoom+.1));zoom.type='range';zoom.min='1';zoom.max='4';zoom.step='.01';zoom.setAttribute('aria-label',t('Zoom de la photo'));label.append(output);controls.append(label,minus,zoom,plus,button(t('Recentrer'),()=>edit(()=>Object.assign(value,normalized(null,id)))));
    const accept=button(t('Utiliser ces cadrages'),()=>{if(loaded)finish(result());},'button primary');accept.disabled=true;footer.append(button(t('Annuler'),()=>finish(null)),accept);dialog.append(header,toolbar,stage,controls,status,footer);document.body.append(dialog);
    function round(number){return Math.round(number*1000)/1000;}
    function result(){const coords=crop=>({x:round(crop.x),y:round(crop.y),zoom:round(crop.zoom)});return {attachmentId:id,...coords(crops.desktop),...Object.fromEntries([...overrides].map(device=>[device,coords(crops[device])]))};}
    function draftRecord(){const key=options.variant==='weekend'?'weekendImage':'image';return {...options.record,[key]:image,[key+'Crop']:result()};}
    function paint(){Object.assign(photo.style,style(value));viewer?.update(draftRecord());zoom.value=String(value.zoom);output.textContent=Math.round(value.zoom*100)+' %';minus.disabled=value.zoom<=1;plus.disabled=value.zoom>=4;}
    function edit(change){const before={...value};change();if(device!=='desktop'&&['x','y','zoom'].some(key=>value[key]!==before[key]))overrides.add(device);paint();}
    function changeZoom(next){edit(()=>{value.zoom=clamp(round(next),1,4);});}
    zoom.oninput=()=>changeZoom(Number(zoom.value));
    function finish(result){if(closed)return;closed=true;entry?.cancel();stop();viewer?.destroy();selector?.destroy();dialog.close();dialog.remove();if(anchor?.isConnected)anchor.focus({preventScroll:true});options.onSelect?.(result);}
    function stop(){if(!drag)return;const previous=drag;drag=null;stage.classList.remove('is-dragging');if(stage.hasPointerCapture?.(previous.id))stage.releasePointerCapture(previous.id);}
    stage.addEventListener('pointerdown',event=>{if(event.button!==0||event.isPrimary===false||drag||!loaded)return;const box=viewer?.geometry()||stage.getBoundingClientRect();if(!box?.width||!box.height)return;const width=box.naturalWidth||photo.naturalWidth||image.width,height=box.naturalHeight||photo.naturalHeight||image.height;if(!width||!height)return;const cover=Math.max(box.width/width,box.height/height);drag={id:event.pointerId,x:event.clientX,y:event.clientY,value:{...value},overridden:overrides.has(device),overflowX:Math.max(0,width*cover*value.zoom-box.width),overflowY:Math.max(0,height*cover*value.zoom-box.height)};stage.setPointerCapture?.(event.pointerId);stage.classList.add('is-dragging');stage.focus({preventScroll:true});});
    stage.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.id)return;event.preventDefault();edit(()=>{if(drag.overflowX>0)value.x=clamp(drag.value.x-(event.clientX-drag.x)/drag.overflowX*100,0,100);if(drag.overflowY>0)value.y=clamp(drag.value.y-(event.clientY-drag.y)/drag.overflowY*100,0,100);});});
    stage.addEventListener('pointerup',event=>{if(drag&&event.pointerId===drag.id)stop();});
    stage.addEventListener('pointercancel',event=>{if(!drag||event.pointerId!==drag.id)return;Object.assign(value,drag.value);if(!drag.overridden)overrides.delete(device);stop();paint();});stage.addEventListener('lostpointercapture',()=>stop());
    stage.onkeydown=event=>{const delta=event.shiftKey?10:1;if(!loaded)return;if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();edit(()=>{if(event.key==='ArrowLeft')value.x=clamp(value.x+delta,0,100);if(event.key==='ArrowRight')value.x=clamp(value.x-delta,0,100);if(event.key==='ArrowUp')value.y=clamp(value.y+delta,0,100);if(event.key==='ArrowDown')value.y=clamp(value.y-delta,0,100);});}else if(event.key==='+'||event.key==='='){event.preventDefault();changeZoom(value.zoom+.1);}else if(event.key==='-'){event.preventDefault();changeZoom(value.zoom-.1);}};
    const ready=()=>{if(closed)return;loaded=true;accept.disabled=false;status.textContent='';stage.classList.add('is-ready');};
    const failed=()=>{if(closed)return;loaded=false;accept.disabled=true;status.textContent=t('L’image ne peut pas être chargée. Fermez le cadrage et réessayez.');status.setAttribute('role','alert');};
    status.textContent=t('Chargement de la photo…');
    const preview=window.CrmNextHooks.get('mediaCropPreview');
    if(options.previewHtml&&preview){stage.classList.add('has-public-card');viewer=preview(stage,{record:draftRecord(),variant:options.variant||'normal',html:options.previewHtml,onReady:ready,onError:failed});}
    else{photo.onload=ready;photo.onerror=failed;photo.src=url.href;}
    paint();dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});dialog.showModal();if(window.PrototypeMotion?.enabled())entry=window.PrototypeMotion.animate(dialog,[{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:180});stage.focus({preventScroll:true});
    return {remove:()=>finish(null),element:dialog};
  }
  function pick(options={}){let controller;const pending=new Promise((resolve,reject)=>{try{controller=open({...options,onSelect:value=>resolve(value)});}catch(error){reject(error);}});pending.remove=()=>controller?.remove();return pending;}
  window.CrmMediaCrop={open,pick,style};
})();
