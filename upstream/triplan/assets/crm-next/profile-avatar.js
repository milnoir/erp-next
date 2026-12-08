/* Profile picture editor: choose, frame (drag + zoom) and export a square image. The server re-encodes it. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const TYPES=['image/jpeg','image/png','image/webp'],MAX_SOURCE=15*1024*1024,OUTPUT=512,MAX_ZOOM=3;
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function exportBlob(canvas){
    return new Promise(resolve=>canvas.toBlob(blob=>{
      if(blob&&blob.type==='image/webp')resolve(blob);else canvas.toBlob(resolve,'image/jpeg',.9);
    },'image/webp',.9));
  }

  /**
   * open({host,current,initials,upload(blob),remove()}) resolves with the saved URL ('' when removed)
   * or undefined when cancelled. upload/remove must reject with an Error carrying a user-facing message.
   */
  function open({host=document.body,current='',initials='',upload,remove}={}){
    return new Promise(resolve=>{
      const trigger=document.activeElement,dialog=document.createElement('dialog');
      dialog.className='avatar-editor';dialog.setAttribute('aria-labelledby','avatar-editor-title');
      dialog.innerHTML='<form method="dialog"><header class="personal-card-heading"><h2 id="avatar-editor-title">'+t('Photo de profil')+'</h2><button type="button" class="icon-button" data-avatar-close aria-label="'+t('Fermer')+'">'+icon('xmark')+'</button></header>'
        +'<div class="avatar-stage" data-avatar-stage tabindex="-1" aria-label="'+t('Recadrage de la photo. Glissez ou utilisez les flèches pour déplacer, + et − pour zoomer.')+'">'
        +'<img data-avatar-image alt="" draggable="false" hidden><span class="avatar avatar-stage-placeholder" data-avatar-placeholder>'+(current?'<img alt="" src="'+esc(current)+'">':esc(initials))+'</span><span class="avatar-stage-ring" aria-hidden="true"></span></div>'
        +'<div class="avatar-zoom" data-avatar-zoom hidden><button type="button" class="icon-button" data-avatar-step="-1" aria-label="'+t('Dézoomer')+'">'+icon('magnifying-glass-minus')+'</button><input type="range" min="1" max="'+MAX_ZOOM+'" step="0.01" value="1" aria-label="'+t('Zoom')+'" data-avatar-range><button type="button" class="icon-button" data-avatar-step="1" aria-label="'+t('Zoomer')+'">'+icon('magnifying-glass-plus')+'</button></div>'
        +'<label class="button avatar-pick">'+icon('image')+'<span data-avatar-pick-label>'+(current?t('Choisir une autre image'):t('Choisir une image'))+'</span><input type="file" accept="'+TYPES.join(',')+'" data-avatar-file></label>'
        +'<p class="personal-help">'+t('JPEG, PNG ou WebP. Vous pouvez aussi déposer une image dans le cercle.')+'</p><p class="personal-error" role="alert" hidden></p>'
        +'<footer class="avatar-editor-actions">'+(current&&remove?'<button type="button" class="text-button avatar-remove" data-avatar-remove>'+icon('trash-can')+' '+t('Supprimer la photo')+'</button>':'<span></span>')
        +'<div><button type="button" class="button" data-avatar-close>'+t('Annuler')+'</button><button type="submit" class="button primary" data-avatar-save disabled>'+t('Enregistrer')+'</button></div></footer></form>';
      host.append(dialog);window.PrototypeControls?.enhance(dialog);
      const q=selector=>dialog.querySelector(selector),stage=q('[data-avatar-stage]'),image=q('[data-avatar-image]'),range=q('[data-avatar-range]'),error=q('[role="alert"]'),save=q('[data-avatar-save]');
      let source=null,objectUrl='',zoom=1,x=0,y=0,drag=null,busy=false,result;
      const size=()=>stage.clientWidth||260;
      const scale=()=>source?size()/Math.min(source.naturalWidth,source.naturalHeight)*zoom:1;
      function clamp(){const s=size(),k=scale(),w=source.naturalWidth*k,h=source.naturalHeight*k;x=Math.min(0,Math.max(s-w,x));y=Math.min(0,Math.max(s-h,y));}
      function paint(){if(!source)return;clamp();const k=scale();image.style.width=source.naturalWidth*k+'px';image.style.height=source.naturalHeight*k+'px';image.style.transform='translate('+x+'px,'+y+'px)';range.value=String(zoom);}
      function setZoom(next){if(!source)return;const s=size(),before=scale(),cx=(s/2-x)/before,cy=(s/2-y)/before;zoom=Math.min(MAX_ZOOM,Math.max(1,next));const after=scale();x=s/2-cx*after;y=s/2-cy*after;paint();}
      function fail(message){error.textContent=message||'';error.hidden=!message;}
      function setBusy(value){busy=value;dialog.querySelectorAll('button,input').forEach(node=>{if(node!==q('[data-avatar-close]'))node.disabled=value;});save.disabled=value||!source;}
      function load(file){
        fail('');
        if(!file)return;
        if(!TYPES.includes(file.type)){fail(t('Format accepté : JPEG, PNG ou WebP.'));return;}
        if(file.size>MAX_SOURCE){fail(t('Choisissez une image de moins de 15 Mo.'));return;}
        const next=new Image(),url=URL.createObjectURL(file);
        next.onload=()=>{
          if(Math.min(next.naturalWidth,next.naturalHeight)<64){URL.revokeObjectURL(url);fail(t('L’image doit mesurer au moins 64 px de côté.'));return;}
          if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=url;source=next;image.src=url;image.hidden=false;q('[data-avatar-placeholder]').hidden=true;q('[data-avatar-zoom]').hidden=false;
          q('[data-avatar-pick-label]').textContent=t('Choisir une autre image');
          zoom=1;const s=size(),k=scale();x=(s-next.naturalWidth*k)/2;y=(s-next.naturalHeight*k)/2;paint();save.disabled=busy;stage.tabIndex=0;stage.focus({preventScroll:true});
        };
        next.onerror=()=>{URL.revokeObjectURL(url);fail(t('Image illisible. Essayez un autre fichier.'));};
        next.src=url;
      }
      async function submit(){
        if(busy||!source||!upload)return;setBusy(true);fail('');
        try{
          const canvas=document.createElement('canvas'),k=scale(),side=size()/k;canvas.width=canvas.height=OUTPUT;
          const context=canvas.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(source,-x/k,-y/k,side,side,0,0,OUTPUT,OUTPUT);
          const blob=await exportBlob(canvas);if(!blob)throw Error(t('Export de l’image impossible.'));
          result=await upload(blob);dialog.close();
        }catch(failure){fail(failure?.message||t('Enregistrement impossible. Réessayez.'));}
        finally{if(dialog.open)setBusy(false);}
      }
      async function erase(){
        if(busy||!remove)return;setBusy(true);fail('');
        try{result=await remove();dialog.close();}catch(failure){fail(failure?.message||t('Suppression impossible. Réessayez.'));}
        finally{if(dialog.open)setBusy(false);}
      }
      q('[data-avatar-file]').addEventListener('change',event=>{load(event.target.files?.[0]);event.target.value='';});
      range.addEventListener('input',()=>setZoom(Number(range.value)));
      dialog.addEventListener('click',event=>{
        const button=event.target.closest('button');if(!button||button.disabled)return;
        if(button.hasAttribute('data-avatar-close')){if(!busy)dialog.close();}
        else if(button.hasAttribute('data-avatar-step'))setZoom(zoom+Number(button.dataset.avatarStep)*.25);
        else if(button.hasAttribute('data-avatar-remove'))void erase();
      });
      dialog.addEventListener('submit',event=>{event.preventDefault();void submit();});
      dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
      stage.addEventListener('pointerdown',event=>{if(!source||busy)return;drag={id:event.pointerId,x:event.clientX-x,y:event.clientY-y};stage.setPointerCapture?.(event.pointerId);stage.classList.add('is-dragging');});
      stage.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.id)return;x=event.clientX-drag.x;y=event.clientY-drag.y;paint();});
      const end=()=>{drag=null;stage.classList.remove('is-dragging');};
      stage.addEventListener('pointerup',end);stage.addEventListener('pointercancel',end);
      stage.addEventListener('wheel',event=>{if(!source)return;event.preventDefault();setZoom(zoom-Math.sign(event.deltaY)*.1);},{passive:false});
      stage.addEventListener('keydown',event=>{
        if(!source)return;const step=event.shiftKey?40:10,moves={ArrowLeft:[step,0],ArrowRight:[-step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
        if(moves[event.key]){event.preventDefault();x+=moves[event.key][0];y+=moves[event.key][1];paint();}
        else if(event.key==='+'||event.key==='='){event.preventDefault();setZoom(zoom+.1);}
        else if(event.key==='-'){event.preventDefault();setZoom(zoom-.1);}
      });
      stage.addEventListener('dragover',event=>{if(busy)return;event.preventDefault();stage.classList.add('is-drop');});
      stage.addEventListener('dragleave',()=>stage.classList.remove('is-drop'));
      stage.addEventListener('drop',event=>{event.preventDefault();stage.classList.remove('is-drop');if(!busy)load(event.dataTransfer?.files?.[0]);});
      dialog.addEventListener('close',()=>{
        if(objectUrl)URL.revokeObjectURL(objectUrl);window.PrototypeControls?.release(dialog);dialog.remove();
        if(trigger?.isConnected)trigger.focus({preventScroll:true});resolve(result);
      },{once:true});
      dialog.showModal();
    });
  }
  window.TriplanNextAvatarEditor={open};
})();
