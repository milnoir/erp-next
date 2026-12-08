/* Triplan: the contact cards of its records (#1117). A contact's own card is the contacts module's card
   (CrmNextContactChannels); a lead's « Contact lié » is its linked card with Triplan's transport and picker, which
   searches, creates and links another contact to the lead. */
(() => {
  'use strict';
  const channels=window.CrmNextContactChannels;
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  function mount(host,initial,options={}) {
    if(options.kind!=='lead')return channels.mount(host,initial,options);
    const api=window.TriplanNextData,search={timer:null,abort:null};
    async function chooseContact(card,target) {
      if(card.locked()||card.dirty())return;
      if(!await options.confirm?.('Changer le contact lié ?','Cette réservation sera liée à '+target.label+'. Les autres réservations restent inchangées.'))return;
      if(card.dead()||card.locked()||card.dirty())return;
      await card.run(async()=>{
        let targetSession=null;
        try {
          const record=await api.contact(Number(target.id));targetSession=window.TriplanNextEditor.create('contact',record,api);await targetSession.load();
          if(targetSession.readOnly)throw Error(targetSession.error||'Le contact choisi est utilisé par un autre collègue.');
          await targetSession.runAction(targetClaims=>options.guardedAction(claims=>api.relinkContact(card.record(),record.id,{claims:{...claims,...targetClaims}}),{refresh:false}),{refresh:false});
          await options.refresh?.();options.notify?.('Contact lié mis à jour');
        }finally{await targetSession?.release();}
      });
    }
    function picker(card) {
      const panel=document.createElement('div');panel.className='contact-link-picker';
      panel.innerHTML='<div class="contact-link-toolbar"><label class="search">'+icon('magnifying-glass')+'<input type="search" aria-label="Rechercher un contact" placeholder="Nom, téléphone ou email…" autocomplete="off"></label>'+((window.TriplanNextConfig?.creationTypes?.contact&&window.CrmCreate)?'<button type="button" class="icon-button" data-contact-create-link aria-label="Créer un contact et le lier" title="Créer un contact et le lier">'+icon('user-plus')+'</button>':'')+'</div><div class="contact-link-results" role="status">Saisissez au moins deux caractères.</div>';
      options.modal?.('Changer le contact lié',panel);const input=panel.querySelector('input'),results=panel.querySelector('.contact-link-results');let ticket=0;
      panel.querySelector('[data-contact-create-link]')?.addEventListener('click',async event=>{
        if(card.locked()||card.dirty()){options.notify?.('Enregistrez ou annulez les modifications avant de changer le contact lié.');return;}
        const button=event.currentTarget;button.disabled=true;
        try{await window.CrmCreate.open('contact',{returnFocus:button,onCreated:async result=>{
          if(card.dead()||!panel.isConnected)return;
          panel.closest('dialog')?.close();await chooseContact(card,result.contact||{id:result.id,label:'Contact n° '+result.id});
        }});}catch(error){options.notify?.(error.message);}finally{button.disabled=false;}
      });
      async function fetchPage(query,current,page=1) {
        search.abort=new AbortController();
        try {
          const lead=card.record(),response=await api.searchContacts(lead.id,query,{signal:search.abort.signal,page});
          if(card.dead()||current!==ticket||!panel.isConnected)return;
          if(!Array.isArray(response.items))throw Error('Résultats de recherche indisponibles.');
          const items=response.items.filter(item=>Number(item.id)!==Number(lead.contactId));
          if(page===1)results.replaceChildren();else results.querySelector('[data-contact-more]')?.remove();
          for(const item of items){
            const button=document.createElement('button'),identity=item.identity;
            const name=identity&&typeof identity==='object'?[identity.first_name,identity.last_name].filter(Boolean).join(' ')||item.label:item.label;
            const detail=typeof identity==='string'?identity:[identity?.email,identity?.phone,'N° '+item.id].filter(Boolean).join(' · ');
            button.type='button';button.className='contact-link-option';button.innerHTML='<span><strong>'+esc(name)+'</strong><small>'+esc(detail)+'</small></span>'+icon('arrow-right');
            button.onclick=()=>{panel.closest('dialog')?.close();void chooseContact(card,item);};results.append(button);
          }
          if(response.more){const more=document.createElement('button');more.type='button';more.className='button';more.dataset.contactMore='';more.textContent='Voir plus';more.onclick=()=>{more.disabled=true;void fetchPage(query,current,page+1);};results.append(more);}
          else if(!results.children.length)results.textContent='Aucun contact trouvé.';
        }catch(error){if(error.name!=='AbortError'&&current===ticket){if(page===1)results.textContent=error.message;else{const more=results.querySelector('[data-contact-more]');if(more){more.disabled=false;more.textContent='Réessayer';}options.notify?.(error.message);}}}
      }
      input.focus();input.addEventListener('input',()=>{
        clearTimeout(search.timer);search.abort?.abort();const current=++ticket,query=input.value.trim();
        if(query.length<2){results.textContent='Saisissez au moins deux caractères.';return;}
        results.innerHTML='<div class="contact-channels-skeleton" aria-label="Recherche en cours"><span></span><span></span></div>';
        search.timer=setTimeout(()=>void fetchPage(query,current),200);
      });
    }
    const controller=channels.mount(host,initial,{...options,api,linked:{link:picker}});
    return {...controller,destroy(){clearTimeout(search.timer);search.abort?.abort();controller.destroy();}};
  }
  window.TriplanContactChannels={...channels,mount};
})();
