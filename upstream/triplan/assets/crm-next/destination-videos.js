/* « Bibliothèque vidéos » (#1851): the customer videos shared by every programme page. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  // The cover is decorative: the file name is always written next to it.
  const thumb=video=>'<span class="destination-video-thumb">'+(video.cover?'<img src="'+esc(video.cover)+'" alt="" loading="lazy" decoding="async">':'')+icon('play')+'</span>';
  const strip=videos=>'<ul class="destination-video-strip">'+videos.map(video=>'<li>'+thumb(video)+'<span>'+esc(video.name)+'</span></li>').join('')+'</ul>';

  /** Above this, a phone on a mobile network waits. A 720 × 1280 reel needs 2 to 3 Mbit/s. */
  const HEAVY_MEGABITS=4;
  /** The image on screen in a video, taken in the browser as in the classic library: the server has no video tool. */
  const grab=video=>new Promise((resolve,reject)=>{
    const canvas=document.createElement('canvas'),scale=Math.min(1,1080/video.videoWidth);
    canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    canvas.toBlob(blob=>(blob?resolve:reject)(blob),'image/jpeg',.85);
  });
  /** First image of the chosen file, with what the team should know about the file. */
  function firstFrame(file){
    return new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(file),video=document.createElement('video');
      const finish=(settle,value)=>{clearTimeout(timer);video.onerror=null;video.removeAttribute('src');URL.revokeObjectURL(url);settle(value);};
      const timer=setTimeout(()=>finish(reject),15000);
      video.muted=true;video.playsInline=true;video.preload='auto';video.onerror=()=>finish(reject);
      // Slightly after the start: the very first image is often black.
      video.onloadeddata=()=>{video.currentTime=Math.min(.1,(video.duration||0)/2);};
      video.onseeked=()=>grab(video).then(blob=>finish(resolve,{blob,vertical:video.videoHeight>video.videoWidth,megabits:file.size*8/video.duration/1e6}),()=>finish(reject));
      video.src=url;video.load();
    });
  }

  /** Resolves with the library as last read once the dialog closes, or null when it was never read. */
  function open({api,confirm}){
    const dialog=document.createElement('dialog'),anchor=document.activeElement;
    dialog.className='destination-catalogue-dialog destination-videos-dialog';dialog.setAttribute('aria-labelledby','destination-videos-title');
    dialog.innerHTML='<div class="dialog-header"><h2 id="destination-videos-title">Bibliothèque vidéos</h2><button type="button" class="icon-button" data-videos-close aria-label="Fermer">'+icon('xmark')+'</button></div>'
      +'<div class="dialog-body"><form data-videos-form></form><p class="destination-videos-status" data-videos-status role="status" hidden></p><div data-videos-lists><div class="destination-editor-loading" role="status">Chargement…</div></div></div>';
    document.body.append(dialog);
    const q=selector=>dialog.querySelector(selector),form=q('[data-videos-form]'),lists=q('[data-videos-lists]');
    let library=null,editing=null,video=null,cover=null,ownCover=false,picked=false,working=false,reading=0,done;
    const result=new Promise(resolve=>{done=resolve;});
    const say=(message,error=false)=>{const node=q('[data-videos-status]');node.textContent=message;node.hidden=!message;node.classList.toggle('is-error',error);};
    // A video is sent with its cover; a video already in the library can take a new cover alone.
    const ready=()=>Boolean(cover&&(video||editing));
    const megabytes=()=>Math.floor((library?.maxBytes||0)/1048576);
    const lock=()=>{
      dialog.setAttribute('aria-busy',String(working));
      dialog.querySelectorAll('button,input').forEach(node=>{node.disabled=working||node.dataset.edge==='1';});
      const submit=form.querySelector('[type=submit]');if(submit)submit.disabled=working||!ready();
    };
    function showCover(source,label){
      const image=form.querySelector('[data-videos-preview] img');if(image.src.startsWith('blob:'))URL.revokeObjectURL(image.src);
      image.src=source instanceof Blob?URL.createObjectURL(source):source;image.hidden=!source;form.querySelector('[data-videos-cover-label]').textContent=label;
    }
    const scene=()=>form.querySelector('[data-videos-picker] video');
    // The picker plays the file just chosen, else the saved one.
    function setScene(source){
      const picker=form.querySelector('[data-videos-picker]'),old=scene().dataset.source||'';if(old.startsWith('blob:'))URL.revokeObjectURL(old);
      togglePicker(false);scene().removeAttribute('src');scene().dataset.source=source;picker.querySelector('input').value=0;form.querySelector('[data-videos-pick]').hidden=!source;
    }
    function togglePicker(open){
      const picker=form.querySelector('[data-videos-picker]');picker.hidden=!open;form.querySelector('[data-videos-pick]').setAttribute('aria-expanded',String(open));
      if(!open)return;if(!scene().hasAttribute('src'))scene().src=scene().dataset.source;picker.querySelector('input').focus();
    }
    // Each stop of the slider becomes the cover. It is sent with « Enregistrer ».
    async function pickImage(video){
      const source=video.src;
      try{
        const blob=await grab(video);if(video!==scene()||video.src!==source||video.seeking||working)return;
        const at=Math.floor(video.currentTime);cover=new File([blob],'couverture.jpg',{type:'image/jpeg'});ownCover=false;picked=true;
        showCover(cover,'image choisie à '+Math.floor(at/60)+':'+String(at%60).padStart(2,'0'));say('');lock();
      }catch{say('Cette image n’a pas pu être prise dans la vidéo. Importez une image.',true);}
    }
    function edit(row){
      if(scene()?.dataset.source?.startsWith('blob:'))URL.revokeObjectURL(scene().dataset.source);
      picked=false;editing=row;video=cover=null;ownCover=false;reading++;
      const picker=(name,label,accept,glyph)=>'<label class="button soft destination-video-file">'+icon(glyph)+' '+label+'<input type="file" class="sr-only" name="'+name+'" accept="'+accept+'"></label>';
      form.innerHTML='<h3>'+(row?'Modifier la vidéo':'Ajouter une vidéo')+'</h3><div class="destination-video-form"><span class="destination-video-thumb" data-videos-preview><img alt="" hidden></span><div>'
        +'<strong data-videos-name>'+esc(row?.name||'')+'</strong><div class="destination-inline-tools">'+picker('video',row?'Remplacer le fichier':'Choisir une vidéo','video/mp4','arrow-up-from-bracket')+'</div>'
        +'<div class="destination-inline-tools" role="group" aria-label="Image de couverture"><button type="button" class="button soft" data-videos-pick aria-expanded="false" aria-controls="destination-videos-picker">'+icon('film')+' Choisir dans la vidéo</button>'+picker('cover','Importer une image','image/jpeg,image/png,image/webp','image')+'</div>'
        +'<div class="destination-video-picker" id="destination-videos-picker" data-videos-picker hidden><video muted playsinline preload="auto" aria-hidden="true"></video><label>Faites glisser jusqu’à la bonne image<input type="range" name="moment" min="0" max="1000" value="0"></label></div>'
        +'<p class="field-hint">MP4 vertical, format reel (9:16), '+megabytes()+' Mo maximum. Couverture : <span data-videos-cover-label></span>.'+(row?' La nouvelle vidéo s’affiche partout où l’ancienne est choisie.':'')+'</p>'
        +(row?'':'<label class="edition-setting-check"><input class="crm-checkbox" type="checkbox" name="common" checked> Afficher sur toutes les pages programme</label>')
        +'<div class="destination-inline-tools"><button type="submit" class="button primary">'+icon('check')+' Enregistrer</button>'+(row?'<button type="button" class="button" data-videos-cancel>Annuler</button>':'')+'</div></div></div>';
      showCover(row?.cover||'',row?'image actuelle':'première image de la vidéo');setScene(row?.url||'');
      const view=scene();view.muted=true;view.addEventListener('seeked',()=>void pickImage(view));
      view.addEventListener('error',()=>{if(!view.hasAttribute('src'))return;togglePicker(false);say('La vidéo ne peut pas être lue ici. Importez une image.',true);});
      window.PrototypeControls?.enhance(form);lock();
    }
    function row(item,index,total){
      const uses=item.uses>1?item.uses+' programmes':'1 programme',name=esc(item.name);
      const action=(operation,label,glyph,edge=false)=>'<button type="button" class="icon-button" data-videos-action="'+operation+'" aria-label="'+label+' '+name+'" title="'+label+'"'+(edge?' data-edge="1"':'')+'>'+icon(glyph)+'</button>';
      return '<div class="destination-video-row" data-video-id="'+esc(item.id)+'">'+thumb(item)+'<span class="destination-video-name"><strong>'+name+'</strong>'+(item.uses||!item.common?'<small>'+(item.uses?'Choisie sur '+uses:'Pas utilisée')+'</small>':'')+'</span><span class="destination-row-actions">'
        +(item.common?action('up','Monter','chevron-up',index===0)+action('down','Descendre','chevron-down',index===total-1):'')
        +'<button type="button" class="text-button" data-videos-action="'+(item.common?'unshare':'share')+'" aria-label="'+(item.common?'Retirer '+name+' de la sélection commune':'Ajouter '+name+' à la sélection commune')+'">'+icon(item.common?'minus':'plus')+(item.common?' Retirer':' Sélection commune')+'</button>'
        +action('edit','Modifier','pen')+action('delete','Supprimer','trash-can')+'</span></div>';
    }
    function render(){
      const list=(title,rows,empty)=>'<section><h3>'+title+'</h3>'+(rows.length?rows.map((item,index)=>row(item,index,rows.length)).join(''):'<p class="destination-empty">'+empty+'</p>')+'</section>';
      lists.innerHTML=list('Sélection commune',library.videos.filter(item=>item.common),'Aucune vidéo commune : la section n’apparaît que sur les programmes qui ont leurs propres vidéos')
        +list('Autres vidéos',library.videos.filter(item=>!item.common),library.videos.length?'Toutes les vidéos sont dans la sélection commune':'Aucune vidéo pour l’instant');
    }
    async function run(operation,input,busyMessage=''){
      if(working)return false;working=true;lock();say(busyMessage);
      try{library=await api.videos(operation,input);render();say('');return true;}
      catch(error){
        say(error.uncertain?'Enregistrement non confirmé. Vérifiez la liste avant de réessayer.':error.message,true);
        if(error.uncertain)try{library=await api.videos();render();}catch{}
        return false;
      }finally{working=false;lock();}
    }
    async function load(){
      if(await run('list')){edit(null);form.querySelector('input')?.focus();return;}
      lists.innerHTML='<button type="button" class="button" data-videos-retry>Réessayer</button>';
    }
    async function chooseVideo(input){
      const file=input.files[0],turn=++reading;input.value='';if(!file)return;
      if(file.type!=='video/mp4'||file.size>library.maxBytes){say(file.type!=='video/mp4'?'Choisissez une vidéo au format MP4.':'La vidéo doit peser au maximum '+megabytes()+' Mo.',true);return;}
      video=file;form.querySelector('[data-videos-name]').textContent=file.name;if(!ownCover)cover=null;picked=false;setScene(URL.createObjectURL(file));say('');lock();
      try{
        const frame=await firstFrame(file);if(turn!==reading)return;
        if(!ownCover&&!picked){cover=new File([frame.blob],'couverture.jpg',{type:'image/jpeg'});showCover(cover,'première image de la vidéo');}
        if(!frame.vertical)say('Cette vidéo n’est pas verticale : sa couverture sera recadrée sur la page.');
        else if(frame.megabits>HEAVY_MEGABITS)say('Cette vidéo est lourde : elle démarrera lentement sur téléphone. Exportez-la plutôt en 720 × 1280.');
      }catch{if(turn===reading&&!ownCover)say('L’image de couverture n’a pas pu être créée. Choisissez-la avec « Importer une image ».',true);}
      if(turn===reading)lock();
    }
    async function save(){
      if(working||!ready())return;
      const input={id:editing?.id||'',video_file:video||undefined,video_cover:cover||undefined,common:form.elements.common?.checked?1:undefined},added=!editing;
      if(await run('save',input,video?'Envoi de la vidéo… Gardez cette fenêtre ouverte.':'Enregistrement…')){edit(null);say(added?'Vidéo ajoutée.':'Vidéo modifiée.');form.querySelector('input').focus();}
    }
    async function act(button){
      const id=button.closest('[data-video-id]').dataset.videoId,operation=button.dataset.videosAction,item=library.videos.find(entry=>entry.id===id);
      if(operation==='edit'){if(!await leaveForm())return;say('');edit(item);form.scrollIntoView({block:'nearest'});form.querySelector('input').focus();return;}
      if(operation==='delete'){
        const pages=item.uses>1?'des '+item.uses+' programmes qui l’ont choisie':'du programme qui l’a choisie';
        if(!await confirm('Supprimer '+item.name+' ?',item.common?'Elle disparaîtra de toutes les pages programme.':item.uses?'Elle disparaîtra '+pages+'.':'Elle n’est affichée sur aucune page.'))return;
      }
      if(!await run(operation,{id}))return;
      if(operation==='delete'&&editing?.id===id)edit(null);
      const moved=[...lists.querySelectorAll('[data-video-id]')].find(node=>node.dataset.videoId===id);
      ((moved?.querySelector('[data-videos-action="'+operation+'"]:not(:disabled)')||moved?.querySelector('button:not(:disabled)'))||lists.querySelector('button:not(:disabled)')||form.querySelector('input'))?.focus({preventScroll:!moved});
    }
    const leaveForm=async()=>!video&&!ownCover&&!picked||await confirm('Abandonner cette vidéo ?','Elle n’est pas encore enregistrée.');
    async function close(){if(!working&&await leaveForm())dialog.close();}
    dialog.addEventListener('click',event=>{
      const button=event.target.closest('button');if(!button||button.disabled)return;
      if(button.hasAttribute('data-videos-close'))void close();
      else if(button.hasAttribute('data-videos-pick'))togglePicker(form.querySelector('[data-videos-picker]').hidden);
      else if(button.hasAttribute('data-videos-cancel')){say('');edit(null);form.querySelector('input').focus();}
      else if(button.hasAttribute('data-videos-retry'))void load();
      else if(button.dataset.videosAction)void act(button);
    });
    dialog.addEventListener('change',event=>{
      if(event.target.name==='video')void chooseVideo(event.target);
      else if(event.target.name==='cover'&&event.target.files[0]){cover=event.target.files[0];event.target.value='';ownCover=true;picked=false;togglePicker(false);showCover(cover,cover.name);say('');lock();}
    });
    dialog.addEventListener('input',event=>{
      // The very last image of a file is often empty.
      if(event.target.name==='moment'&&scene().duration)scene().currentTime=event.target.value/1000*Math.max(0,scene().duration-.1);
    });
    form.addEventListener('submit',event=>{event.preventDefault();void save();});
    // Escape follows the close button: never during an upload, and never over an unsaved file without asking.
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape'&&working)event.preventDefault();});
    dialog.addEventListener('cancel',event=>{if(event.target===dialog){event.preventDefault();void close();}});
    dialog.addEventListener('close',()=>{if(scene()?.dataset.source?.startsWith('blob:'))URL.revokeObjectURL(scene().dataset.source);const image=form.querySelector('img');if(image?.src.startsWith('blob:'))URL.revokeObjectURL(image.src);window.PrototypeControls?.release(dialog);dialog.remove();if(anchor?.isConnected)anchor.focus({preventScroll:true});done(library);});
    dialog.showModal();void load();
    return result;
  }
  window.TriplanDestinationVideos={open,thumb,strip};
})();
