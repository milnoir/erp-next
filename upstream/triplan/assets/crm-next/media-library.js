/* Shared public-site media library. Private record uploads keep their scoped owner. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const config=window.TriplanNextConfig||{},mime=['image/jpeg','image/png','image/gif','image/webp'],viewKey='triplan-next-media-view';
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
  const button=(label,action,cls='button')=>{const b=el('button',label,cls);b.type='button';b.onclick=action;return b;};
  const icon=name=>{const i=el('i',undefined,name);i.setAttribute('aria-hidden','true');return i;};
  const iconButton=(label,name,action)=>{const b=button('',action,'icon-button');b.title=label;b.setAttribute('aria-label',label);b.append(icon(name));return b;};
  const imageURL=value=>{try{const url=new URL(value,location.origin);return ['https:','http:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  function imageSource(image,item,detail=false){
    const candidates=Object.values(item.sizes||{}).filter(size=>imageURL(size.url)&&size.width>0).sort((a,b)=>a.width-b.width),limit=detail?768:480;
    const bounded=candidates.filter(size=>size.width<=limit),fallback=bounded[0]||candidates[0];image.decoding='async';image.loading=detail?'eager':'lazy';image.setAttribute('fetchpriority',detail?'auto':'low');
    image.src=imageURL(fallback?.url||item.url);const unique=[...new Map(bounded.map(size=>[size.width,size])).values()];if(unique.length>1){image.srcset=unique.map(size=>imageURL(size.url)+' '+size.width+'w').join(', ');image.sizes=detail?'(max-width:767px) calc(100vw - 64px), 240px':'(max-width:767px) 120px, 160px';}
  }
  let serial=0,sdk;
  function googleSDK(){
    if(window.google?.picker&&window.google?.accounts?.oauth2)return Promise.resolve();
    if(sdk)return sdk;
    const script=src=>new Promise((resolve,reject)=>{const node=el('script'),timeout=setTimeout(failed,20000);function failed(){clearTimeout(timeout);node.remove();reject(new Error(t('Google Drive ne peut pas être chargé. Vérifiez votre connexion.')));}node.src=src;node.async=true;node.onload=()=>{clearTimeout(timeout);resolve();};node.onerror=failed;document.head.append(node);});
    sdk=Promise.all([window.google?.accounts?.oauth2?null:script('https://accounts.google.com/gsi/client'),window.gapi?null:script('https://apis.google.com/js/api.js')]).then(()=>new Promise((resolve,reject)=>window.gapi.load('picker',{callback:resolve,onerror:()=>reject(new Error(t('Google Picker indisponible.'))),timeout:15000,ontimeout:()=>reject(new Error(t('Google Picker n’a pas répondu.')))}))).catch(error=>{sdk=null;throw error;});return sdk;
  }
  function open(options={}){
    let view='grid';try{if(localStorage.getItem(viewKey)==='list')view='list';}catch{}
    const context=options.context||{scope:options.scope||'destination',record_id:options.recordId||0};
    const origin=options.anchor||document.activeElement,selected=new Map((options.selected||options.selectedIds||[]).map(value=>[Number(value.id||value),typeof value==='object'?value:null]));
    const dialog=el('dialog',undefined,'crm-media-library'),header=el('header',undefined,'crm-media-header'),title=el('h2',t('Médiathèque'));title.id='crm-media-title-'+(++serial);dialog.setAttribute('aria-labelledby',title.id);
    const close=button(t('Fermer'),()=>void exit(),'icon-button');close.setAttribute('aria-label',t('Fermer la médiathèque'));close.innerHTML='<i class="fa-solid fa-xmark" aria-hidden="true"></i>';header.append(title,close);
    const toolbar=el('div',undefined,'crm-media-toolbar'),search=el('input');search.type='search';search.placeholder=t('Rechercher une image');search.setAttribute('aria-label',t('Rechercher une image'));
    const upload=button(t('Téléverser'),()=>file.click(),'button soft'),file=el('input');file.type='file';file.accept=mime.join(',');file.multiple=!!options.multiple;file.hidden=true;
    const drive=button('Google Drive',()=>void googlePick(),'button soft'),settings=button(t('Configurer Google Drive'),()=>driveSettings(),'button soft');settings.hidden=true;
    drive.prepend(icon('fa-brands fa-google-drive'));
    const viewSwitch=el('div',undefined,'crm-media-view');viewSwitch.innerHTML=window.TriplanSegments.html(t('Affichage des images'),[['grid',t('Grille'),'table-cells'],['list',t('Liste'),'list']],view);
    toolbar.append(search,viewSwitch,upload,drive,settings,file);
    const main=el('div',undefined,'crm-media-layout'),nav=el('nav',undefined,'crm-media-folders');nav.setAttribute('aria-label',t('Dossiers de la médiathèque'));
    const library=el('section',undefined,'crm-media-results'),grid=el('div',undefined,'crm-media-grid');grid.setAttribute('aria-label',t('Images'));grid.dataset.view=view;
    const status=el('p',undefined,'crm-media-status');status.setAttribute('role','status');const retry=button(t('Réessayer'),()=>void load(),'button soft');retry.hidden=true;
    const previous=button(t('Précédent'),()=>{page--;void load();}),next=button(t('Suivant'),()=>{page++;void load();}),counter=el('span'),pager=el('div',undefined,'crm-media-pager');pager.append(previous,counter,next);
    const children=el('div',undefined,'crm-media-child-folders');children.setAttribute('aria-label',t('Sous-dossiers'));library.append(children,grid,pager);const detail=el('aside',undefined,'crm-media-detail');detail.setAttribute('aria-label',t('Informations de l’image'));detail.append(el('p',t('Sélectionnez une image.'),'empty-copy'));
    main.append(nav,library,detail);const footer=el('footer',undefined,'crm-media-footer'),count=el('span'),accept=button(t('Utiliser la sélection'),()=>void choose(),'button primary'),cancel=button(t('Annuler'),()=>void exit());footer.append(count,cancel,accept);dialog.append(header,toolbar,status,retry,main,footer);document.body.append(dialog);
    let page=1,folder=0,folders=[],rows=[],current=null,dirty=false,busy=false,closed=false,uncertain=false,sequence=0,timer,abort,driveConfig={},picker=null,pickerActive=false,googleReady=false,pendingUpload=null;
    const driveRequests=new Map(),imageUncertain=new Set();let listScroll=0,foldersVersion='',folderTotals={},canOrganize=false,folderUncertain=false,folderEpoch=0,drag=null,dropFeedback=null;
    const releaseSegments=window.TriplanSegments.mount(viewSwitch);
    viewSwitch.addEventListener('segmentchange',event=>{const next=event.detail.value;if(!['grid','list'].includes(next))return;stopDrag();if(dropFeedback?.phase==='success')clearDropFeedback();view=next;grid.dataset.view=view;try{localStorage.setItem(viewKey,view);}catch{}});
    const confirm=(heading,text)=>options.confirm?.(heading,text)??window.CrmConfirm?.open({title:heading,message:text})??window.TriplanConfirm?.ask({title:heading,message:text,cancelLabel:t('Annuler'),confirmLabel:t('Confirmer')})??Promise.resolve(false);
    function feedback(message,error=false){status.textContent=message;status.setAttribute('role',error?'alert':'status');}
    function lock(value){if(closed){busy=false;return;}busy=value;children.querySelectorAll('button').forEach(node=>node.disabled=value);options.onBusy?.(value);dialog.setAttribute('aria-busy',String(value));close.disabled=cancel.disabled=settings.disabled=search.disabled=value;upload.disabled=drive.disabled=value||!canUpload;accept.disabled=value||!selected.size;nav.querySelectorAll('input,select,button').forEach(node=>node.disabled=value||(folderUncertain&&node.matches('.crm-media-folder-move,.crm-media-folder-heading .icon-button')));detail.querySelectorAll('input,textarea,select,button').forEach(node=>node.disabled=value||(!node.classList.contains('crm-media-back')&&(uncertain||(!current?.canEdit&&!node.closest('.crm-media-drive-config')))));if(!value)paintSelection();}
    let canUpload=false;
    async function request(operation,data={},signal){
      const body=data instanceof FormData?data:new FormData();if(!(data instanceof FormData))Object.entries(data).forEach(([key,value])=>body.append(key,typeof value==='object'?JSON.stringify(value):String(value)));
      body.set('action','triplan_next_media');body.set('nonce',config.nonce||'');body.set('operation',operation);body.set('scope',context.scope);body.set('record_id',String(context.record_id||0));
      const mutation=!['list','items'].includes(operation),controller=new AbortController(),forward=()=>controller.abort();if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',forward,{once:true});const timeout=setTimeout(()=>controller.abort(),operation==='drive'?120000:60000);
      try{let response;try{response=await fetch(config.ajaxUrl,{method:'POST',credentials:'same-origin',body,signal:controller.signal});}catch(error){if(error.name==='AbortError'&&!mutation&&signal?.aborted)throw error;throw Object.assign(new Error(mutation?t('Résultat non confirmé. Vérifiez la médiathèque avant de réessayer.'):t('Connexion interrompue. Réessayez.')),{uncertain:mutation});}let result;try{result=await response.json();}catch{throw Object.assign(new Error(t('Réponse non confirmée. Vérifiez la médiathèque avant de réessayer.')),{uncertain:mutation});}
        if(!response.ok||result.success!==true)throw Object.assign(new Error(result.data?.message||t('Opération impossible. Réessayez.')),{uncertain:!!result.data?.uncertain,status:response.status});return result.data;
      }finally{clearTimeout(timeout);signal?.removeEventListener('abort',forward);}
    }
    async function discard(){return !dirty||await confirm(t('Abandonner les modifications ?'),t('Les informations non enregistrées de cette image seront perdues.'));}
    async function exit(force=false){if(closed||(!force&&busy))return;if(!force&&!await discard())return;stopDrag();clearDropFeedback();releaseSegments();closed=true;sequence++;abort?.abort();clearTimeout(timer);picker?.setVisible(false);picker?.dispose?.();dialog.close();dialog.remove();options.onBusy?.(false);options.onClose?.();if(origin?.isConnected)origin.focus({preventScroll:true});}
    function paintSelection(){count.textContent=selected.size?tn(selected.size,'{count} sélectionnée','{count} sélectionnées'):'';accept.disabled=busy||!selected.size;grid.querySelectorAll('[data-image-id]').forEach(node=>{const on=selected.has(Number(node.dataset.imageId));node.setAttribute('aria-pressed',String(on));node.classList.toggle('is-focused',Number(node.dataset.imageId)===current?.id);});}
    function folderOptions(select,includeRoot=true){select.replaceChildren();if(includeRoot){const o=el('option',t('Sans dossier'));o.value='0';select.append(o);}folders.forEach(row=>{const o=el('option',row.name);o.value=String(row.id);select.append(o);});}
    async function navigateFolder(id){
      if(busy||drag||!await discard())return;clearDropFeedback();dirty=false;uncertain=false;current=null;main.classList.remove('is-detail');detail.replaceChildren(el('p',t('Sélectionnez une image.'),'empty-copy'));folder=id;page=1;nav.classList.remove('is-open');library.scrollTop=0;void load();
    }
    function folderButton(row,cls='crm-media-folder'){
      const label=button('',()=>{if(label._dragged){label._dragged=false;return;}void navigateFolder(row.id);},cls);label.setAttribute('aria-label',row.name);label.title=row.name;label.setAttribute('aria-current',row.id===folder?'page':'false');label.append(icon('fa-solid '+(row.id===0?'fa-images':row.id===-1?'fa-folder-minus':'fa-folder')),el('span',row.name,'crm-media-folder-name'));const count=el('span',row.count===undefined?'—':String(row.count),'crm-media-folder-count');count.setAttribute('aria-label',t('{count} images',{count:row.count??'—'}));label.append(count);
      if(row.id>0&&canOrganize){label.setAttribute('aria-keyshortcuts','Alt+m');label.addEventListener('pointerdown',event=>startDrag(event,row,label));label.addEventListener('keydown',event=>{if(event.altKey&&event.key.toLowerCase()==='m'){event.preventDefault();organize(row);}});label.addEventListener('contextmenu',event=>{event.preventDefault();stopDrag();organize(row);});}return label;
    }
    function paintChildren(){
      children.replaceChildren();if(folder<0){children.hidden=true;return;}const currentFolder=folders.find(row=>row.id===folder),items=folders.filter(row=>row.parent===folder);children.hidden=!items.length&&!currentFolder;
      if(currentFolder){const up=button(t('Dossier parent'),()=>void navigateFolder(currentFolder.parent),'button soft crm-media-folder-up');up.prepend(icon('fa-solid fa-arrow-up'));children.append(up);}
      items.forEach(row=>{const card=el('div',undefined,'crm-media-folder-line crm-media-child-folder');card.dataset.folderId=String(row.id);card.append(folderButton(row));children.append(card);});
    }
    function paintFolders(){
      stopDrag();nav.replaceChildren();const heading=el('div',undefined,'crm-media-folder-heading'),toggle=button(t('Dossiers'),()=>{nav.classList.toggle('is-open');toggle.setAttribute('aria-expanded',String(nav.classList.contains('is-open')));},'crm-media-folder-toggle');toggle.prepend(icon('fa-solid fa-folder-tree'));toggle.setAttribute('aria-expanded',String(nav.classList.contains('is-open')));heading.append(toggle);nav.append(heading);
      if(canOrganize)heading.append(iconButton(t('Nouveau dossier'),'fa-solid fa-plus',()=>{if(busy||folderUncertain)return;nav.querySelector('.crm-media-folder-form')?.remove();const form=el('form',undefined,'crm-media-folder-form'),name=el('input');name.required=true;name.maxLength=80;name.setAttribute('aria-label',t('Nom du dossier'));const save=el('button',t('Créer'),'button');save.type='submit';form.append(name,save,button(t('Annuler'),()=>form.remove(),'button soft'));heading.after(form);nav.classList.add('is-open');name.focus();form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity()||busy)return;const value=name.value;folderEpoch++;lock(true);try{const result=await request('folder',{name:value,parent:Math.max(0,folder)});if(closed)return;folders=result.folders;foldersVersion=result.foldersVersion;folder=result.id;page=1;await load();}catch(error){folderUncertain=!!error.uncertain;feedback(error.message,true);if(folderUncertain)folderRecovery();}finally{lock(false);}};}));
      const active=folders.find(row=>row.id===folder);if(canOrganize&&active){const move=iconButton(t('Déplacer le dossier « {name} »',{name:active.name}),'fa-solid fa-ellipsis',()=>organize(active));move.classList.add('crm-media-folder-move');move.disabled=folderUncertain;heading.append(move);}
      const tree=el('ul',undefined,'crm-media-folder-tree');nav.append(tree);
      function rowNode(row,list,ancestors=[]){
        if(ancestors.includes(row.id))return;const li=el('li'),line=el('div',undefined,'crm-media-folder-line');line.dataset.folderId=String(row.id);line.append(folderButton(row));li.append(line);list.append(li);
        const children=row.id>0?folders.filter(value=>value.parent===row.id):[];if(children.length){const group=el('ul');li.append(group);children.forEach(child=>rowNode(child,group,[...ancestors,row.id]));}
      }
      rowNode({id:0,name:t('Toutes les images'),count:folderTotals.all},tree);rowNode({id:-1,name:t('Sans dossier'),count:folderTotals.unfiled},tree);folders.filter(row=>!row.parent).forEach(row=>rowNode(row,tree));paintChildren();paintDropFeedback();
    }
    function folderRecovery(){retry.hidden=false;retry.onclick=()=>void load();}
    function descendants(id){const ids=new Set([id]);for(let i=0;i<folders.length;i++)folders.forEach(row=>{if(ids.has(row.parent))ids.add(row.id);});return ids;}
    function organize(row){
      if(busy||folderUncertain)return;nav.querySelector('.crm-media-folder-organizer')?.remove();const form=el('form',undefined,'crm-media-folder-organizer'),parent=el('select'),before=el('select'),excluded=descendants(row.id);form.setAttribute('aria-label',t('Déplacer {name}',{name:row.name}));
      const field=(text,input)=>{const label=el('label',text);label.append(input);form.append(label);};field(t('Dans le dossier'),parent);field(t('Avant'),before);
      [{id:0,name:t('Racine')},...folders.filter(value=>!excluded.has(value.id))].forEach(value=>{const option=el('option',value.name);option.value=String(value.id);parent.append(option);});parent.value=String(row.parent);
      function positions(){before.replaceChildren();folders.filter(value=>value.parent===Number(parent.value)&&value.id!==row.id).forEach(value=>{const option=el('option',value.name);option.value=String(value.id);before.append(option);});const end=el('option',t('En dernier'));end.value='0';before.append(end);before.value='0';}parent.onchange=()=>{positions();window.PrototypeControls?.enhance(form);};positions();const save=el('button',t('Déplacer'),'button primary');save.type='submit';form.append(save,button(t('Annuler'),()=>{form.remove();nav.querySelector('[data-folder-id="'+row.id+'"] .crm-media-folder')?.focus();},'button soft'));form.onsubmit=event=>{event.preventDefault();if(!busy)void moveFolder(row.id,Number(parent.value),Number(before.value),false);};nav.append(form);nav.classList.add('is-open');window.PrototypeControls?.enhance(form);(form.querySelector('.choice-control:not([hidden]) .dropdown-toggle')||parent).focus();
    }
    async function moveFolder(id,parent,before,pointer){
      if(busy||folderUncertain||!foldersVersion)return;const positions=new Map([...nav.querySelectorAll('.crm-media-folder-line')].map(node=>[node.dataset.folderId,node.getBoundingClientRect().top]));folderEpoch++;lock(true);
      try{const result=await request('folder_move',{input:{id,parent,before,version:foldersVersion}});if(closed)return;const counts=new Map(folders.map(row=>[row.id,row.count]));folders=result.folders.map(row=>({...row,count:counts.get(row.id)}));foldersVersion=result.foldersVersion;paintFolders();if(pointer&&!document.documentElement.classList.contains('reduce-motion')&&!matchMedia('(prefers-reduced-motion: reduce)').matches)nav.querySelectorAll('.crm-media-folder-line').forEach(node=>{const from=positions.get(node.dataset.folderId),delta=from-node.getBoundingClientRect().top;if(Number.isFinite(delta)&&delta)node.animate?.([{transform:'translateY('+delta+'px)'},{transform:'none'}],{duration:180,easing:'ease-out'});});feedback(t('Dossier déplacé.'));nav.querySelector('[data-folder-id="'+id+'"] .crm-media-folder')?.focus({preventScroll:true});}
      catch(error){folderUncertain=!!error.uncertain||error.status===409;feedback(error.message,true);if(folderUncertain){paintFolders();folderRecovery();}}
      finally{lock(false);}
    }
    function imageRecovery(id){
      retry.hidden=false;retry.onclick=async()=>{
        if(busy)return;lock(true);
        try{const result=await request('items',{ids:[id]}),item=result.items?.find(value=>value.id===id);if(closed)return;if(!item)throw Error(t('Image indisponible.'));imageUncertain.delete(id);if(selected.has(id))selected.set(id,item);if(current?.id===id)paintDetail(item);await load(false);feedback(t('Informations actualisées.'));}
        catch(error){feedback(error.message,true);imageRecovery(id);}finally{lock(false);}
      };
    }
    function clearDropFeedback(){
      const state=dropFeedback;dropFeedback=null;if(state){clearTimeout(state.timer);state.animations.forEach(animation=>animation.cancel());state.ghost?.remove();}
      dialog.querySelectorAll('[data-image-drop]').forEach(node=>{delete node.dataset.imageDrop;node.querySelector('.crm-media-drop-mark')?.remove();});
    }
    function paintDropFeedback(){
      if(!dropFeedback)return;const state=dropFeedback;
      dialog.querySelectorAll('.crm-media-folder-line[data-folder-id="'+(state.folder||-1)+'"]').forEach(node=>{
        node.dataset.imageDrop=state.phase;let mark=node.querySelector('.crm-media-drop-mark');if(!mark){mark=icon('');mark.classList.add('crm-media-drop-mark');node.append(mark);}
        mark.className='crm-media-drop-mark fa-solid '+(state.phase==='success'?'fa-check':'fa-hourglass-half');
      });
    }
    function dropMotion(state,node,frames,duration,done=()=>{}){
      const animation=window.TriplanUiMotion?.animate(node,frames,{duration,easing:'ease-out'});
      if(!animation){done();return;}state.animations.add(animation);
      Promise.resolve(animation.finished).catch(()=>{}).then(()=>{state.animations.delete(animation);done();});
    }
    function beginDropFeedback(state,target){
      clearDropFeedback();const ghost=state.ghost;state.ghost=null;
      const feedbackState={folder:target.folder,phase:'pending',ghost,animations:new Set()};dropFeedback=feedbackState;paintDropFeedback();
      if(ghost){
        const from=ghost.getBoundingClientRect(),to=state.targetNode.getBoundingClientRect();
        if(from.width&&from.height&&to.width&&to.height){
          const transform='translate3d('+(to.left+to.width/2-from.width/2)+'px,'+(to.top+to.height/2-from.height/2)+'px,0) scale(.16)';
          dropMotion(feedbackState,ghost,[{transform:ghost.style.transform,opacity:.94},{transform,opacity:0}],200,()=>{ghost.remove();if(feedbackState.ghost===ghost)feedbackState.ghost=null;});
        }else{ghost.remove();feedbackState.ghost=null;}
      }
      return feedbackState;
    }
    function finishDropFeedback(state){
      if(closed||dropFeedback!==state)return;state.phase='success';paintDropFeedback();
      dialog.querySelectorAll('[data-image-drop=success] .crm-media-drop-mark').forEach(node=>dropMotion(state,node,[{transform:'scale(.7)',opacity:.5},{transform:'scale(1.12)',opacity:1,offset:.7},{transform:'scale(1)',opacity:1}],180));
      state.timer=setTimeout(()=>{if(dropFeedback===state)clearDropFeedback();},1100);
    }
    async function moveImage(id,target,dropState){
      if(closed||busy||imageUncertain.has(id)||!await discard()||closed||busy||dropFeedback!==dropState){if(dropFeedback===dropState)clearDropFeedback();return;}
      // Read before writing: dragging a thumbnail must never overwrite newer SEO metadata.
      if(dirty){dirty=false;current=null;detail.replaceChildren(el('p',t('Sélectionnez une image.'),'empty-copy'));}
      lock(true);feedback(t('Déplacement de l’image…'));
      try{
        const result=await request('items',{ids:[id]}),item=result.items?.find(value=>value.id===id);if(closed)return;
        if(!item?.canEdit||!item.version)throw Error(t('Cette image ne peut pas être déplacée.'));
        const input={title:item.title||'',alt:item.alt||'',caption:item.caption||'',description:item.description||'',folder:target,version:item.version};
        const saved=await request('save',{id,input});if(closed)return;
        if(saved.item?.id!==id)throw Object.assign(Error(t('Déplacement non confirmé. Actualisez les informations de l’image.')),{uncertain:true});
        if(selected.has(id))selected.set(id,saved.item);if(current?.id===id)paintDetail(saved.item);
        const refreshed=await load(false);if(closed)return;finishDropFeedback(dropState);feedback(refreshed===false?t('Image déplacée. Actualisez la liste.'):t('Image déplacée.'),refreshed===false);
        (grid.querySelector('[data-image-id="'+id+'"]')||nav.querySelector('[data-folder-id="'+(target||-1)+'"] button'))?.focus({preventScroll:true});
      }catch(error){if(closed)return;if(dropFeedback===dropState)clearDropFeedback();if(error.uncertain||error.status===409)imageUncertain.add(id);feedback(error.message,true);if(imageUncertain.has(id))imageRecovery(id);}
      finally{lock(false);}
    }
    function stopDrag(){if(!drag)return;const current=drag;drag=null;clearTimeout(current.hold);current.ghost?.remove();current.handle.classList.remove('is-held');dialog.querySelectorAll('[data-drop]').forEach(node=>delete node.dataset.drop);document.removeEventListener('pointermove',current.move);document.removeEventListener('pointerup',current.end);document.removeEventListener('pointercancel',current.cancel);document.removeEventListener('keydown',current.key,true);document.removeEventListener('touchmove',current.touchmove);window.removeEventListener('blur',current.cancel);if(current.handle.hasPointerCapture?.(current.pointerId))current.handle.releasePointerCapture(current.pointerId);}
    function startDrag(event,row,handle,isImage=false){
      if(event.button!==0||busy||folderUncertain||isImage&&!row.canEdit)return;
      if(isImage&&imageUncertain.has(row.id)){feedback(t('Actualisez les informations avant de déplacer cette image.'),true);imageRecovery(row.id);return;}
      clearDropFeedback();stopDrag();const state={id:row.id,handle,pointerId:event.pointerId,x:event.clientX,y:event.clientY,excluded:isImage?new Set():descendants(row.id),touch:event.pointerType==='touch',ready:event.pointerType!=='touch'};drag=state;
      if(state.touch)state.hold=setTimeout(()=>{if(drag===state){state.ready=true;handle.classList.add('is-held');if(isImage){nav.classList.add('is-open');nav.querySelector('.crm-media-folder-toggle')?.setAttribute('aria-expanded','true');}}},200);
      state.touchmove=e=>{if(drag===state&&state.ready&&state.touch)e.preventDefault();};
      state.move=e=>{
        if(e.pointerId!==state.pointerId)return;const distance=Math.hypot(e.clientX-state.x,e.clientY-state.y);
        if(!state.ready){if(distance>6)stopDrag();return;}if(!state.ghost&&distance<6)return;e.preventDefault();handle._dragged=true;
        if(!state.ghost){
          handle.setPointerCapture?.(event.pointerId);
          if(isImage){state.ghost=el('span','','crm-media-image-ghost');state.ghost.append(icon('fa-solid fa-image'));}
          else{const source=handle.closest('.crm-media-folder-line');state.ghost=source.cloneNode(true);state.ghost.style.width=source.getBoundingClientRect().width+'px';}
          state.ghost.classList.add('crm-media-folder-ghost');state.ghost.setAttribute('aria-hidden','true');state.ghost.inert=true;state.ghost.querySelectorAll('button').forEach(node=>node.tabIndex=-1);dialog.append(state.ghost);
        }
        state.ghost.style.transform='translate3d('+(e.clientX+10)+'px,'+(e.clientY+10)+'px,0)';dialog.querySelectorAll('[data-drop]').forEach(node=>delete node.dataset.drop);state.target=null;
        const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.crm-media-folder-line');if(!target||(!nav.contains(target)&&!children.contains(target)))return;
        const targetId=Number(target.dataset.folderId);
        if(isImage){
          // “Toutes les images” is a view, not a destination folder.
          if(targetId===0)return;target.dataset.drop='inside';state.target={folder:Math.max(0,targetId)};state.targetNode=target;
        }else{
          if(targetId===-1||state.excluded.has(targetId))return;
          const targetRow=folders.find(value=>value.id===targetId),box=target.getBoundingClientRect(),fraction=(e.clientY-box.top)/box.height,position=targetId===0?'inside':fraction<.25?'before':fraction>.75?'after':'inside';let parent,before;
          if(position==='inside'){parent=targetId;before=0;}else{parent=targetRow.parent;const siblings=folders.filter(value=>value.parent===parent&&value.id!==row.id),index=siblings.findIndex(value=>value.id===targetId);before=position==='before'?targetId:(siblings[index+1]?.id||0);}
          if(state.excluded.has(parent))return;target.dataset.drop=position;state.target={parent,before};
        }
        const scroller=nav.contains(target)?nav:library,box=scroller.getBoundingClientRect();if(e.clientY<box.top+30)scroller.scrollTop-=12;else if(e.clientY>box.bottom-30)scroller.scrollTop+=12;
      };
      state.end=e=>{if(e.pointerId!==state.pointerId)return;const target=state.target,dropState=target&&isImage?beginDropFeedback(state,target):null;stopDrag();setTimeout(()=>{handle._dragged=false;},0);if(target){if(isImage)void moveImage(row.id,target.folder,dropState);else void moveFolder(row.id,target.parent,target.before,true);}};
      state.cancel=()=>{handle._dragged=false;stopDrag();};state.key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();state.cancel();}};
      document.addEventListener('pointermove',state.move,{passive:false});document.addEventListener('pointerup',state.end);document.addEventListener('pointercancel',state.cancel);document.addEventListener('touchmove',state.touchmove,{passive:false});document.addEventListener('keydown',state.key,true);window.addEventListener('blur',state.cancel);
    }
    function paintDetail(item){
      current=item;dirty=false;uncertain=false;detail.replaceChildren();showDetail();const preview=el('img');preview.alt=item.alt||'';imageSource(preview,item,true);detail.append(preview,el('p',`${item.width||'—'} × ${item.height||'—'} · ${item.filesizeHumanReadable||item.mime||''}`,'field-hint'));
      const form=el('form');[['title',t('Titre'),200],['alt',t('Texte alternatif'),1000],['caption',t('Légende'),4000],['description',t('Description'),10000]].forEach(([key,label,max])=>{const wrapper=el('label',label),input=el(key==='caption'||key==='description'?'textarea':'input');input.name=key;input.value=item[key]||'';input.maxLength=max;input.disabled=!item.canEdit;wrapper.append(input);form.append(wrapper);});
      const folderLabel=el('label',t('Dossier')),select=el('select');select.name='folder';folderOptions(select);select.value=String(item.folders?.[0]||0);select.disabled=!item.canEdit;folderLabel.append(select);form.append(folderLabel);
      const save=el('button',t('Enregistrer'),'button primary');save.type='submit';save.disabled=!item.canEdit;const reread=button(t('Réessayer'),async()=>{if(busy||!await discard())return;try{const data=await request('items',{ids:[item.id]});paintDetail(data.items[0]);feedback('');}catch(error){feedback(error.message,true);}},'button soft');reread.hidden=true;
      const fields=['title','alt','caption','description','folder'];form.append(el('p',t('Ces informations sont partagées partout où l’image est utilisée.'),'field-hint'),save,reread);form.oninput=form.onchange=event=>{if(fields.includes(event.target.name))dirty=true;};
      form.onsubmit=async event=>{event.preventDefault();if(busy||uncertain||!item.canEdit)return;const input=Object.fromEntries(fields.map(key=>[key,form.querySelector('[name="'+key+'"]').value]));input.folder=Number(input.folder);input.version=item.version;lock(true);try{const result=await request('save',{id:item.id,input});if(closed)return;selected.has(item.id)&&selected.set(item.id,result.item);paintDetail(result.item);feedback(t('Informations enregistrées.'));await load(false);}catch(error){uncertain=!!error.uncertain;reread.hidden=false;feedback(error.message,true);}finally{lock(false);reread.disabled=false;}};
      detail.append(form);window.PrototypeControls?.enhance(detail);
    }
    function showDetail(){if(!main.classList.contains('is-detail'))listScroll=main.scrollTop;main.classList.add('is-detail');const back=button(t('Images'),()=>{main.classList.remove('is-detail');main.scrollTop=listScroll;grid.querySelector('[data-image-id="'+current?.id+'"]')?.focus({preventScroll:true});},'button soft crm-media-back');detail.prepend(back);main.scrollTop=0;detail.scrollTop=0;if(innerWidth<768)back.focus({preventScroll:true});}
    async function selectItem(item){if(busy)return;if(current?.id===item.id&&dirty){main.classList.add('is-detail');main.scrollTop=0;return;}if(!await discard())return;if(options.multiple){if(selected.has(item.id))selected.delete(item.id);else selected.set(item.id,item);}else{selected.clear();selected.set(item.id,item);}paintDetail(item);paintSelection();}
    function imageRow(item){
      if(!imageURL(item.url))return;
      const b=button('',()=>{if(b._dragged){b._dragged=false;return;}void selectItem(item);},'crm-media-image');
      if(item.canEdit){b.dataset.movable='true';b.addEventListener('pointerdown',event=>startDrag(event,item,b,true));b.addEventListener('dragstart',event=>event.preventDefault());}
      const name=item.title||t('Image n° {id}',{id:item.id});b.dataset.imageId=String(item.id);b.setAttribute('aria-label',name);b.title=name;
      const img=el('img');imageSource(img,item);img.alt='';img.width=160;img.height=120;
      const dimensions=item.width&&item.height?`${item.width} × ${item.height}`:'',format=item.mime?.replace('image/','').toUpperCase(),metadata=[dimensions,item.filesizeHumanReadable||format].filter(Boolean).join(' · ');
      const names=(item.folders||[]).map(id=>folders.find(row=>row.id===Number(id))?.name).filter(Boolean),folderName=names.length?names.join(', '):(item.folders?.length?t('Dossier'):t('Sans dossier'));
      const location=el('span',folderName,'crm-media-image-folder');location.title=folderName;
      const update=el('small',undefined,'crm-media-image-update'),date=el('time',item.lastUpdate?.formatted?t('Modifiée le {date}',{date:item.lastUpdate.formatted}):t('Date non renseignée'));
      if(item.lastUpdate?.at)date.dateTime=item.lastUpdate.at;
      update.append(date,document.createTextNode(' · '+(item.lastUpdate?.editor?.name||t('Auteur non renseigné'))));update.id=title.id+'-update-'+item.id;update.title=update.textContent;b.setAttribute('aria-describedby',update.id);
      b.append(img,el('span',name,'crm-media-image-name'),el('small',metadata,'crm-media-image-meta'),location,update);grid.append(b);if(selected.has(item.id))selected.set(item.id,item);
    }
    async function load(clearDetail=true){
      if(closed)return;
      const version=++sequence,treeEpoch=folderEpoch;abort?.abort();abort=new AbortController();retry.hidden=true;retry.onclick=()=>void load();grid.setAttribute('aria-busy','true');feedback(t('Chargement des images…'));previous.disabled=next.disabled=true;
      grid.inert=true;grid.replaceChildren();for(let index=0;index<12;index++){const placeholder=el('div',undefined,'crm-media-image crm-media-skeleton');placeholder.setAttribute('aria-hidden','true');placeholder.append(el('i'),el('span'));grid.append(placeholder);}
      try{const result=await request('list',{page,folder,search:search.value},abort.signal);if(closed||version!==sequence)return;rows=result.items;if(treeEpoch===folderEpoch){folders=result.folders;foldersVersion=result.foldersVersion||'';folderTotals=result.folderTotals||{};folderUncertain=false;}canOrganize=!!result.canOrganize;canUpload=!!result.canUpload;driveConfig=result.drive||{};settings.hidden=!driveConfig.canConfigure;upload.disabled=drive.disabled=busy||!canUpload;paintFolders();grid.replaceChildren();rows.forEach(imageRow);feedback(rows.length?'':t('Aucune image à afficher.'));counter.textContent=t('{page} / {pages} · {total} images',{page,pages:Math.max(1,result.pages||1),total:result.total});previous.disabled=page<=1;next.disabled=page>=(result.pages||1);paintSelection();if(clearDetail&&!dirty&&current&&!rows.some(item=>item.id===current.id)){current=null;detail.replaceChildren(el('p',t('Sélectionnez une image.'),'empty-copy'));}return true;}
      catch(error){if(!closed&&version===sequence&&error.name!=='AbortError'){grid.replaceChildren();feedback(error.message,true);retry.hidden=false;}return false;}
      finally{if(version===sequence){grid.removeAttribute('aria-busy');grid.inert=false;}}
    }
    async function choose(){if(closed||busy||!selected.size||!await discard())return;lock(true);try{const result=await request('items',{ids:[...selected.keys()]});if(closed)return;await options.onSelect?.(result.items);dirty=false;await exit(true);}catch(error){feedback(error.message,true);}finally{if(!closed)lock(false);}}
    async function uploadFiles(files){
      if(closed||busy||!await discard())return;lock(true);try{for(const image of (options.multiple?files:files.slice(0,1))){if(closed)break;if(!mime.includes(image.type)||image.size>10485760)throw new Error(t('JPG, PNG, GIF ou WebP · 10 Mo maximum.'));const key=pendingUpload?.file===image?pendingUpload.key:crypto.randomUUID();pendingUpload={file:image,key};const body=new FormData();body.append('image',image,image.name);body.append('request_id',key);body.append('folder',String(Math.max(0,folder)));feedback(t('Téléversement de {name}…',{name:image.name}));const result=await request('upload',body);pendingUpload=null;if(closed)break;if(!options.multiple)selected.clear();selected.set(result.item.id,result.item);paintDetail(result.item);}await load(false);}
      catch(error){feedback(error.message,true);if(pendingUpload){retry.hidden=false;retry.onclick=()=>void uploadFiles([pendingUpload.file]);}}
      finally{file.value='';lock(false);}
    }
    async function driveSettings(){
      if(busy||!driveConfig.canConfigure||!await discard())return;const form=el('form',undefined,'crm-media-drive-config'),heading=el('h3',t('Connexion Google Drive'));form.append(heading);dirty=false;uncertain=false;
      [['clientId',t('ID client OAuth Web')],['developerKey',t('Clé API Google Picker')],['appId',t('Numéro du projet Google Cloud')]].forEach(([key,label])=>{const wrap=el('label',label),input=el('input');input.name=key;input.value=driveConfig[key]||'';input.required=true;input.autocomplete='off';wrap.append(input);form.append(wrap);});
      form.append(el('p',t('Activez Google Drive API et Google Picker API dans le même projet. Ajoutez {origin} aux origines OAuth. Limitez la clé API à cette origine et https://docs.google.com/*, pour Google Picker API.',{origin:location.origin}),'field-hint'));
      const save=el('button',t('Enregistrer la connexion'),'button primary');save.type='submit';form.append(save,button(t('Annuler'),async()=>{if(busy||!await discard())return;dirty=false;main.classList.remove('is-detail');detail.replaceChildren(el('p',t('Sélectionnez une image.'),'empty-copy'));}));detail.replaceChildren(form);current=null;showDetail();form.oninput=()=>{dirty=true;};
      form.onsubmit=async event=>{event.preventDefault();if(busy||!form.reportValidity())return;const input=Object.fromEntries(new FormData(form));lock(true);try{const result=await request('drive_config_save',{input});driveConfig=result.drive;dirty=false;detail.replaceChildren(el('p',t('Connexion enregistrée. Utilisez Google Drive pour choisir vos images.')));feedback('');}catch(error){feedback(error.message,true);}finally{lock(false);}};
    }
    async function googlePick(){
      if(busy)return;if(!driveConfig.configured){feedback(t('Google Drive doit être configuré par un administrateur avant la première connexion.'),true);if(driveConfig.canConfigure)driveSettings();return;}
      if(!googleReady){lock(true);try{await googleSDK();googleReady=true;feedback(t('Google Drive est prêt. Cliquez à nouveau pour choisir votre compte.'));drive.focus();}catch(error){feedback(error.message,true);}finally{lock(false);}return;}
      if(dirty&&!await discard())return;
      lock(true);let accessToken='';
      const finish=()=>{accessToken='';pickerActive=false;picker?.dispose?.();picker=null;if(closed)return;if(!dialog.open)dialog.showModal();lock(false);drive.focus();};
      try{const client=window.google.accounts.oauth2.initTokenClient({client_id:driveConfig.clientId,scope:'https://www.googleapis.com/auth/drive.file',include_granted_scopes:false,error_callback:()=>{feedback(t('Connexion Google annulée ou indisponible.'),true);finish();},callback:response=>{
        if(closed){finish();return;}
        if(response.error||!response.access_token){feedback(t('Autorisation Google Drive non accordée.'),true);finish();return;}accessToken=response.access_token;
        try{
        const view=new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes(mime.join(','));
        let builder=new google.picker.PickerBuilder().setDeveloperKey(driveConfig.developerKey).setAppId(driveConfig.appId).setOAuthToken(accessToken).setOrigin(location.origin).addView(view).setTitle(t('Choisir des images à importer')).setCallback(async result=>{
          if(result.action===google.picker.Action.CANCEL){finish();return;}if(result.action!==google.picker.Action.PICKED)return;
          const images=result.docs||[];picker?.setVisible(false);pickerActive=false;if(!closed&&!dialog.open)dialog.showModal();
          try{if(closed)return;if(images.length>20)throw new Error(t('Importez au maximum 20 images à la fois.'));if(!images.length)return;
            const approved=await confirm(t('Importer dans la médiathèque publique ?'),t('{names}. Les copies importées seront accessibles publiquement sur le site. Les fichiers Drive restent inchangés.',{names:images.map(image=>image.name||t('Image')).join(', ')}));if(!approved||closed)return;
            for(const image of (options.multiple?images:images.slice(0,1))){if(closed)break;feedback(image.name?t('Import de {name}…',{name:image.name}):t('Import de l’image…'));const key=driveRequests.get(image.id)||crypto.randomUUID();driveRequests.set(image.id,key);const imported=await request('drive',{file_id:image.id,resource_key:image.resourceKey||'',access_token:accessToken,request_id:key,folder:Math.max(0,folder)});driveRequests.delete(image.id);if(closed)break;if(!options.multiple)selected.clear();selected.set(imported.item.id,imported.item);paintDetail(imported.item);}await load(false);
          }catch(error){feedback(error.message,true);}finally{finish();}
        });
        if(options.multiple)builder=builder.enableFeature(google.picker.Feature.MULTISELECT_ENABLED);picker=builder.build();pickerActive=true;dialog.close();picker.setVisible(true);
        }catch(error){feedback(t('Le sélecteur Google Drive ne peut pas être ouvert.'),true);finish();}
      }});client.requestAccessToken({prompt:'select_account'});}catch(error){feedback(t('La connexion Google Drive ne peut pas être ouverte.'),true);finish();}
    }
    file.onchange=()=>void uploadFiles([...file.files]);search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{page=1;void load();},200);};dialog.addEventListener('cancel',event=>{event.preventDefault();void exit();});dialog.addEventListener('close',()=>{if(!pickerActive&&!closed&&!dialog.open)dialog.showModal();});
    dialog.showModal();search.focus();void load().then(()=>{if(!closed&&canUpload&&options.initialFile){feedback(t('Image à téléverser : {name}',{name:options.initialFile.name}));const start=button(t('Téléverser cette image'),()=>{start.remove();void uploadFiles([options.initialFile]);},'button soft');status.after(start);}});
    return {close:()=>exit(),remove:()=>exit(true),hasDraft:()=>dirty,busy:()=>busy,element:dialog};
  }
  function pick(options={}){let controller;const result=new Promise(resolve=>{let chosen=false;controller=open({...options,onSelect:async items=>{await options.onSelect?.(items);chosen=true;resolve(items);},onClose:()=>{options.onClose?.();if(!chosen)resolve(null);}});});result.remove=()=>controller.remove();return result;}
  window.CrmMediaLibrary={open,pick};
})();
