/* Explicitly scoped global choices. A destination draft is never replayed by this dialog. */
(() => {
  'use strict';
  const names={departures:'Lieux de départ',activities:'Activités',destination_cat:'Catégories',niveau:'Niveaux de randonnée',destination_tag:'Étiquettes',faq:'Questions globales'};
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function open({id,kind,item,api,confirm,guardedAction}){
    const dialog=document.createElement('dialog');dialog.className='destination-catalogue-dialog';dialog.innerHTML='<div class="dialog-header"><h2>'+esc(names[kind]||'Choix globaux')+'</h2><button type="button" class="icon-button" data-catalogue-close aria-label="Fermer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><div class="dialog-body"><p class="destination-catalogue-scope">Bibliothèque partagée entre les destinations.</p><div data-catalogue-list></div><form data-catalogue-form><label class="field">'+(kind==='faq'?'Question':'Libellé')+'<input name="label" required maxlength="500"></label>'+(kind==='faq'?'<div data-rich-scope="destination" data-rich-record-id="'+id+'"><div data-wys-field data-rich-images="false" data-rich-mentions="false"><textarea hidden name="answer" data-wys-input></textarea><div data-wys-editor contenteditable="true" role="textbox" aria-label="Réponse globale" aria-multiline="true"></div></div></div>':'')+'<div class="modal-actions"><button type="button" class="button" data-catalogue-new>Nouveau</button><button type="submit" class="button primary">Créer</button></div></form><p role="alert" data-catalogue-error hidden></p><button type="button" class="button" data-catalogue-reload hidden>Relire les choix enregistrés</button></div>';
    dialog.setAttribute('aria-label',names[kind]||'Choix globaux');document.body.append(dialog);const anchor=document.activeElement,form=dialog.querySelector('form'),list=dialog.querySelector('[data-catalogue-list]'),error=dialog.querySelector('[data-catalogue-error]'),reload=dialog.querySelector('[data-catalogue-reload]');
    let catalogue=null,editing=null,working=false,dirty=false,uncertain=false,dead=false,resolve;
    const result=new Promise(done=>resolve=done);
    const rows=()=>kind==='faq'?catalogue.faq||[]:catalogue.taxonomies?.[kind]||catalogue[kind]||[];
    const lock=()=>{form.querySelectorAll('input,textarea,button').forEach(node=>node.disabled=working||uncertain||catalogue?.canManage!==true);form.querySelector('[data-wys-editor]')?.setAttribute('contenteditable',String(!working&&!uncertain&&catalogue?.canManage===true));list.querySelectorAll('button').forEach(node=>node.disabled=working||uncertain||catalogue?.canManage!==true);reload.disabled=working;dialog.querySelector('[data-catalogue-close]').disabled=working;};
    const select=value=>{editing=value;form.elements.label.value=value?.label||value?.question||'';const surface=form.querySelector('[data-wys-editor]');if(surface){window.TriplanRichEditor?.setContent(surface,value?.answer||'');form.elements.answer.value=value?.answer||'';}form.querySelector('[type=submit]').textContent=value&&!value.promote?'Enregistrer globalement':'Créer';dirty=false;form.elements.label.focus();};
    function render(){list.replaceChildren();for(const row of rows()){const node=document.createElement('div');node.className='destination-catalogue-row';const title=document.createElement('button');title.type='button';title.className='text-button';title.textContent=row.label||row.question;title.onclick=()=>{if(dirty){void confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.').then(yes=>yes&&select(row));}else select(row);};const remove=document.createElement('button');remove.type='button';remove.className='icon-button';remove.setAttribute('aria-label','Supprimer '+title.textContent);remove.innerHTML='<i class="fa-solid fa-trash-can" aria-hidden="true"></i>';remove.onclick=()=>save('delete',row);node.append(title,remove);list.append(node);}lock();}
    async function load(){working=true;lock();try{const next=await api.catalogue(id);if(dead)return;catalogue=next;uncertain=false;error.hidden=true;reload.hidden=true;render();select(null);}catch(failure){if(!dead){error.hidden=false;error.textContent=failure.message;reload.hidden=false;}}finally{working=false;lock();}}
    async function save(operation,row=editing){
      if(working||uncertain||catalogue?.canManage!==true)return;if(operation!=='delete'&&!form.reportValidity())return;
      working=true;lock();error.hidden=true;
      try{
        const key=row?.id??row?.globalId??row?.value??row?.key;const usage=key&&!row?.promote?await api.catalogueUsage(id,kind,key):{count:0,items:[]};
        const affected=Number(usage.count)||0,title=operation==='delete'?'Supprimer ce choix global ?':'Enregistrer ce choix global ?';
        const message=affected?affected+' destination'+(affected>1?'s':'')+' utilise'+(affected>1?'nt':'')+' ce choix. '+(usage.items||[]).map(item=>item.title).join(', ')+'.':'Ce choix sera disponible dans la bibliothèque partagée.';
        if(!await confirm(title,message))return;
        const input={kind,operation,version:catalogue.version,...(key&&!row?.promote?{key}:{}),...(kind==='faq'?{question:form.elements.label.value,answer:window.TriplanRichEditor?.getContent(form.querySelector('[data-wys-editor]'))??form.elements.answer.value}:{label:form.elements.label.value})};
        const next=await guardedAction(id,claims=>api.mutateCatalogue(id,input,{claims}));if(dead)return;catalogue=next;dirty=false;select(null);render();
      }catch(failure){if(!dead){uncertain=!!(failure.saved||failure.uncertain)||failure.status===409;error.hidden=false;error.textContent=failure.message;reload.hidden=false;}}
      finally{working=false;lock();}
    }
    async function close(){if(working)return;if(dirty&&!await confirm('Fermer sans enregistrer ?','Votre brouillon global sera perdu.'))return;dead=true;dialog.close();dialog.remove();window.PrototypeControls?.release(dialog);anchor?.isConnected&&anchor.focus();resolve(catalogue);}
    form.addEventListener('input',()=>dirty=true);form.onsubmit=event=>{event.preventDefault();void save(editing&&!editing.promote?'update':'create');};
    form.querySelector('[data-catalogue-new]').onclick=()=>{if(!dirty)select(null);else void confirm('Abandonner ce brouillon ?','Le brouillon de ce choix global sera perdu.').then(yes=>yes&&select(null));};
    dialog.querySelector('[data-catalogue-close]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();void close();});reload.onclick=async()=>{if(dirty&&!await confirm('Relire la bibliothèque ?','Votre brouillon sera remplacé par les valeurs enregistrées.'))return;await load();};
    dialog.showModal();window.TriplanRichEditor?.init(dialog);await load();if(item&&!dead)select(item);return result;
  }
  window.TriplanDestinationCatalogues={open};
})();
