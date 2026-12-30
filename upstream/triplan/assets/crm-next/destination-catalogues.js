/* Explicitly scoped global choices. A destination draft is never replayed by this dialog. */
(() => {
  'use strict';
  const names={departures:'Lieux de départ',activities:'Activités',destination_cat:'Catégories',niveau:'Niveaux de randonnée',destination_tag:'Étiquettes',faq:'Questions globales'};
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function open({id,kind,item,api,confirm,guardedAction}){
    const dialog=document.createElement('dialog');dialog.className='destination-catalogue-dialog';dialog.innerHTML='<div class="dialog-header"><h2>'+esc(names[kind]||'Choix globaux')+'</h2><button type="button" class="icon-button" data-catalogue-close aria-label="Fermer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><div class="dialog-body"><p class="destination-catalogue-scope">Bibliothèque partagée entre les destinations.</p><div data-catalogue-list></div><form data-catalogue-form><label class="field">'+(kind==='faq'?'Question':'Libellé')+'<input name="label" required maxlength="500"></label>'+(kind==='faq'?'<div data-rich-scope="destination" data-rich-record-id="'+id+'"><div data-wys-field data-rich-images="false" data-rich-mentions="false"><textarea hidden name="answer" data-wys-input></textarea><div data-wys-editor contenteditable="true" role="textbox" aria-label="Réponse globale" aria-multiline="true"></div></div></div>':'')+'<div class="modal-actions"><button type="button" class="button" data-catalogue-new>Nouveau</button><button type="submit" class="button primary">Créer</button></div></form><p role="alert" data-catalogue-error hidden></p><button type="button" class="button" data-catalogue-reload hidden>Relire les choix enregistrés</button></div>';
    dialog.setAttribute('aria-label',names[kind]||'Choix globaux');document.body.append(dialog);const anchor=document.activeElement,form=dialog.querySelector('form'),list=dialog.querySelector('[data-catalogue-list]'),error=dialog.querySelector('[data-catalogue-error]'),reload=dialog.querySelector('[data-catalogue-reload]');const assignView=document.createElement('div');assignView.className='destination-catalogue-assign';assignView.hidden=true;dialog.querySelector('.dialog-body').append(assignView);
    let catalogue=null,editing=null,working=false,dirty=false,uncertain=false,dead=false,resolve,assigning=null,departures=null;const renames=[];
    const result=new Promise(done=>resolve=done);
    const rows=()=>kind==='faq'?catalogue.faq||[]:catalogue.taxonomies?.[kind]||catalogue[kind]||[];
    const lock=()=>{form.querySelectorAll('input,textarea,button').forEach(node=>node.disabled=working||uncertain||catalogue?.canManage!==true);form.querySelector('[data-wys-editor]')?.setAttribute('contenteditable',String(!working&&!uncertain&&catalogue?.canManage===true));list.querySelectorAll('button').forEach(node=>node.disabled=working||uncertain||catalogue?.canManage!==true);reload.disabled=working;dialog.querySelector('[data-catalogue-close]').disabled=working;assignView.querySelectorAll('input,select,button').forEach(node=>node.disabled=working||uncertain||node.dataset.has==='1');};
    const select=value=>{editing=value;form.elements.label.value=value?.label||value?.question||'';const surface=form.querySelector('[data-wys-editor]');if(surface){window.TriplanRichEditor?.setContent(surface,value?.answer||'');form.elements.answer.value=value?.answer||'';}form.querySelector('[type=submit]').textContent=value&&!value.promote?'Enregistrer globalement':'Créer';dirty=false;form.elements.label.focus();};
    // #1859: departures show what uses them, can be merged, and the latest change can be undone.
    const uses=item=>[[item?.destinations,'destination'],[item?.bookings,'réservation'],[item?.contacts,'client']].filter(([count])=>count>0).map(([count,word])=>Number(count).toLocaleString('fr-FR')+'\u00a0'+word+(count>1?'s':'')).join(' · ')||'Non utilisé';
    async function readDepartures(){departures=kind==='departures'&&api.catalogueDepartures&&catalogue?.canManage===true?await api.catalogueDepartures(id):null;}
    function renderDepartures(){
      if(!departures)return;const used=new Map(departures.items.map(item=>[String(item.value),item])),others=departures.items.filter(item=>!item.listed);
      const mergeButton=value=>{const node=document.createElement('button');node.type='button';node.className='text-button destination-catalogue-share';node.innerHTML='<i class="fa-solid fa-code-merge" aria-hidden="true"></i> Fusionner';node.setAttribute('aria-label','Fusionner '+value);node.onclick=async()=>{if(dirty&&!await confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.'))return;openMerge(value);};return node;};
      const usage=item=>{const node=document.createElement('small');node.className='destination-catalogue-usage';node.textContent=uses(item);return node;};
      for(const node of list.querySelectorAll('.destination-catalogue-row')){const value=node.dataset.key;node.firstElementChild.after(usage(used.get(value)),mergeButton(value));}
      if(others.length){const heading=document.createElement('h3');heading.className='destination-catalogue-others';heading.textContent='Hors liste';list.append(heading);for(const item of others){const node=document.createElement('div'),name=document.createElement('span');node.className='destination-catalogue-row';node.dataset.key=item.value;name.textContent=item.value;node.append(name,usage(item),mergeButton(item.value));list.append(node);}}
      if(departures.undo){const {id:change,from,to}=departures.undo,node=document.createElement('button');node.type='button';node.className='text-button destination-catalogue-undo';node.innerHTML='<i class="fa-solid fa-rotate-left" aria-hidden="true"></i> '+esc('Annuler : « '+from+' » '+(to===null?'supprimé':'→ « '+to+' »'));node.onclick=()=>void changeDeparture({operation:'undo',key:change},'Annuler cette modification ?','Les fiches reprennent « '+from+' ».');list.prepend(node);}
    }
    async function changeDeparture(input,title,message){
      if(working||uncertain||catalogue?.canManage!==true)return;working=true;lock();error.hidden=true;
      try{if(!await confirm(title,message))return;const next=await guardedAction(id,claims=>api.mutateCatalogue(id,{kind,...input,version:catalogue.version},{claims}));if(dead)return;await saved(next);}
      catch(failure){if(!dead)refused(failure);}finally{working=false;lock();}
    }
    async function saved(next){catalogue=next;if(next.renamed)renames.push(next.renamed);if(assigning)closeAssign();dirty=false;await readDepartures().catch(()=>{departures=null;});if(!dead){select(null);render();}}
    function refused(failure){uncertain=!!(failure.saved||failure.uncertain)||failure.status===409;error.hidden=false;error.textContent=failure.message;reload.hidden=false;}
    function openMerge(value,used=false){
      if(uncertain||catalogue?.canManage!==true)return;const item=departures?.items.find(entry=>entry.value===value);assigning={row:{id:value}};
      assignView.innerHTML='<h3>Fusionner « '+esc(value)+' »</h3><p class="destination-catalogue-scope">'+(used?'Ce lieu est encore utilisé. Choisissez son remplaçant. ':'')+esc(uses(item))+'.</p><label class="field">Remplacer partout par<select data-merge-target><option value="">Choisir un lieu de départ</option>'+rows().filter(row=>row.value!==value).map(row=>'<option value="'+esc(row.value)+'">'+esc(row.label)+'</option>').join('')+'</select></label><p role="status" data-assign-result hidden></p><div class="modal-actions"><button type="button" class="button" data-assign-back>Retour</button><button type="button" class="button primary" data-merge-submit>Fusionner</button></div>';
      list.hidden=form.hidden=true;assignView.hidden=false;lock();assignView.querySelector('select').focus();
    }
    function submitMerge(){
      const to=assignView.querySelector('[data-merge-target]').value,value=assigning?.row.id;if(!to){assignResult('Choisissez un lieu de départ.');return;}
      void changeDeparture({operation:'merge',key:value,to},'Fusionner « '+value+' » avec « '+to+' » ?',uses(departures?.items.find(item=>item.value===value))+'.');
    }
    function render(){list.replaceChildren();for(const row of rows()){const node=document.createElement('div');node.className='destination-catalogue-row';node.dataset.key=String(row.id??row.value??row.key??'');const title=document.createElement('button');title.type='button';title.className='text-button';title.textContent=row.label||row.question;title.onclick=()=>{if(dirty){void confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.').then(yes=>yes&&select(row));}else select(row);};const remove=document.createElement('button');remove.type='button';remove.className='icon-button';remove.setAttribute('aria-label','Supprimer '+title.textContent);remove.innerHTML='<i class="fa-solid fa-trash-can" aria-hidden="true"></i>';remove.onclick=()=>save('delete',row);if(kind==='faq'&&api.assignCatalogue){const share=document.createElement('button');share.type='button';share.className='text-button destination-catalogue-share';share.innerHTML='<i class="fa-solid fa-share-nodes" aria-hidden="true"></i> Ajouter aux destinations';share.setAttribute('aria-label','Ajouter aux destinations : '+title.textContent);share.onclick=()=>void openAssign(row);node.append(title,share,remove);}else node.append(title,remove);list.append(node);}renderDepartures();lock();}
    async function load(){if(assigning){assigning=null;assignView.hidden=true;assignView.replaceChildren();list.hidden=form.hidden=false;}working=true;lock();try{const next=await api.catalogue(id);if(dead)return;catalogue=next;await readDepartures();if(dead)return;uncertain=false;error.hidden=true;reload.hidden=true;render();select(null);}catch(failure){if(!dead){error.hidden=false;error.textContent=failure.message;reload.hidden=false;}}finally{working=false;lock();}}
    async function save(operation,row=editing){
      if(working||uncertain||catalogue?.canManage!==true)return;if(operation!=='delete'&&!form.reportValidity())return;
      working=true;lock();error.hidden=true;
      try{
        const key=row?.id??row?.globalId??row?.value??row?.key;const usage=key&&!row?.promote?await api.catalogueUsage(id,kind,key):{count:0,items:[]};
        if(kind==='departures'&&operation==='delete'&&Number(usage.count)){openMerge(key,true);return;}
        const affected=Number(usage.count)||0,kept=kind==='departures'?uses({bookings:usage.bookings,contacts:usage.contacts}):'Non utilisé',title=operation==='delete'?'Supprimer ce choix global ?':'Enregistrer ce choix global ?';
        const message=affected?affected+' destination'+(affected>1?'s':'')+' utilise'+(affected>1?'nt':'')+' ce choix. '+(usage.items||[]).map(item=>item.title).join(', ')+'.':kind==='departures'&&operation==='delete'?'Il ne sera plus proposé.':'Ce choix sera disponible dans la bibliothèque partagée.';
        if(!await confirm(title,message+(kept==='Non utilisé'?'':operation==='delete'?' Gardent ce nom : '+kept+'.':' Changent aussi : '+kept+'.')))return;
        const input={kind,operation,version:catalogue.version,...(key&&!row?.promote?{key}:{}),...(kind==='faq'?{question:form.elements.label.value,answer:window.TriplanRichEditor?.getContent(form.querySelector('[data-wys-editor]'))??form.elements.answer.value}:{label:form.elements.label.value})};
        const next=await guardedAction(id,claims=>api.mutateCatalogue(id,input,{claims}));if(dead)return;await saved(next);
      }catch(failure){if(!dead)refused(failure);}
      finally{working=false;lock();}
    }
    // #1210: add one global question, linked, to all other destinations or to chosen ones.
    const fold=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
    const statusLabel=status=>({draft:'Brouillon',pending:'En attente',private:'Privée',future:'Planifiée'})[status]||'';
    const assignResult=message=>{const node=assignView.querySelector('[data-assign-result]');if(node){node.textContent=message;node.hidden=!message;}};
    function renderAssign(message=''){
      const {row,items}=assigning,free=items.filter(item=>!item.has).length,scope=assignView.querySelector('input[name="assign-scope"]:checked')?.value||'all';
      assignView.innerHTML='<h3>Ajouter aux destinations</h3><p class="destination-catalogue-assign__question">'+esc(row.question)+'</p><fieldset class="destination-catalogue-assign__scope"><legend class="sr-only">Destinations</legend><label><input type="radio" name="assign-scope" value="all"'+(scope==='all'?' checked':'')+'> Toutes les autres destinations ('+free+')</label><label><input type="radio" name="assign-scope" value="selected"'+(scope==='selected'?' checked':'')+'> Destinations choisies</label></fieldset><div class="destination-catalogue-assign__picker" data-assign-picker'+(scope==='selected'?'':' hidden')+'><label class="field"><span class="sr-only">Filtrer les destinations</span><input type="search" placeholder="Filtrer les destinations" data-assign-filter></label><ul class="destination-catalogue-assign__list">'+items.map(item=>'<li data-search="'+esc(fold(item.title))+'"><label><input type="checkbox" value="'+esc(item.id)+'"'+(item.has?' checked data-has="1" disabled':'')+'> <span>'+esc(item.title)+'</span>'+(item.has?'<small>Déjà présente</small>':statusLabel(item.status)?'<small>'+esc(statusLabel(item.status))+'</small>':'')+'</label></li>').join('')+'</ul></div><p class="destination-catalogue-scope">Ajoutée à la fin de leur FAQ, liée à la question globale. Une destination qui a déjà cette question garde sa version. Pour cette destination-ci, utilisez « Ajouter une question globale ».</p><p role="status" data-assign-result hidden></p><div class="modal-actions"><button type="button" class="button" data-assign-back>Retour</button><button type="button" class="button primary" data-assign-submit>Ajouter</button></div>';
      list.hidden=form.hidden=true;assignView.hidden=false;assignResult(message);lock();
    }
    async function openAssign(row){
      if(working||uncertain||catalogue?.canManage!==true)return;
      if(dirty&&!await confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.'))return;
      working=true;lock();error.hidden=true;
      try{const items=await api.catalogueTargets(id,row.id);if(dead)return;assigning={row,items};select(null);renderAssign();assignView.querySelector('input[name="assign-scope"]:checked')?.focus();}
      catch(failure){if(!dead){error.hidden=false;error.textContent=failure.message;}}
      finally{working=false;lock();}
    }
    function closeAssign(){const key=assigning?.row?.id;assigning=null;assignView.hidden=true;assignView.replaceChildren();list.hidden=form.hidden=false;render();[...list.querySelectorAll('.destination-catalogue-share')].find(node=>node.closest('.destination-catalogue-row')?.dataset.key===String(key))?.focus();}
    async function submitAssign(){
      if(working||uncertain||!assigning)return;
      const scope=assignView.querySelector('input[name="assign-scope"]:checked')?.value||'all';
      const ids=[...assignView.querySelectorAll('.destination-catalogue-assign__list input:checked:not([data-has])')].map(node=>Number(node.value));
      const count=scope==='all'?assigning.items.filter(item=>!item.has).length:ids.length;
      if(!count){assignResult(scope==='all'?'Toutes les autres destinations ont déjà cette question.':'Choisissez au moins une destination.');return;}
      if(!await confirm('Ajouter cette question à '+count+' destination'+(count>1?'s':'')+' ?','Elle sera ajoutée à la fin de leur FAQ et suivra la question globale. Les fiches ouvertes devront être relues.'))return;
      working=true;lock();assignResult('');
      try{
        const done=await guardedAction(id,claims=>api.assignCatalogue(id,{key:assigning.row.id,scope,ids,version:catalogue.version},{claims}));if(dead)return;
        const parts=[done.added?'Ajoutée à '+done.added+' destination'+(done.added>1?'s':'')+'.':'Aucune destination modifiée.'];
        if(done.skipped)parts.push(done.skipped+' l’avai'+(done.skipped>1?'ent':'t')+' déjà.');
        if(done.failed.length)parts.push('Échec sur : '+done.failed.map(item=>item.title||('#'+item.id)).join(', ')+'. Réessayez.');
        try{assigning.items=await api.catalogueTargets(id,assigning.row.id);}catch(_){}
        if(!dead)renderAssign(parts.join(' '));
      }catch(failure){if(!dead){uncertain=!!(failure.saved||failure.uncertain);assignResult(failure.message);if(uncertain){reload.hidden=false;}}}
      finally{working=false;lock();}
    }
    assignView.addEventListener('change',event=>{if(event.target.name==='assign-scope'){const picker=assignView.querySelector('[data-assign-picker]');if(picker)picker.hidden=event.target.value!=='selected';assignResult('');}});
    assignView.addEventListener('input',event=>{if(event.target.matches('[data-assign-filter]')){const needle=fold(event.target.value).trim();assignView.querySelectorAll('.destination-catalogue-assign__list li').forEach(item=>item.hidden=!!needle&&!item.dataset.search.includes(needle));}});
    assignView.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('[data-assign-filter]'))event.preventDefault();});
    assignView.addEventListener('click',event=>{if(event.target.closest('[data-assign-back]'))closeAssign();else if(event.target.closest('[data-assign-submit]'))void submitAssign();else if(event.target.closest('[data-merge-submit]'))submitMerge();});
    async function close(){if(working)return;if(dirty&&!await confirm('Fermer sans enregistrer ?','Votre brouillon global sera perdu.'))return;dead=true;dialog.close();dialog.remove();window.PrototypeControls?.release(dialog);anchor?.isConnected&&anchor.focus();resolve(catalogue&&{...catalogue,renames});}
    form.addEventListener('input',()=>dirty=true);form.onsubmit=event=>{event.preventDefault();void save(editing&&!editing.promote?'update':'create');};
    form.querySelector('[data-catalogue-new]').onclick=()=>{if(!dirty)select(null);else void confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.').then(yes=>yes&&select(null));};
    dialog.querySelector('[data-catalogue-close]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();void close();});reload.onclick=async()=>{if(dirty&&!await confirm('Relire la bibliothèque ?','Votre brouillon sera remplacé par les valeurs enregistrées.'))return;await load();};
    dialog.showModal();window.TriplanRichEditor?.init(dialog);await load();if(item&&!dead)select(item);return result;
  }
  window.TriplanDestinationCatalogues={open};
})();
