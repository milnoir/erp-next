/* Shared contact channels and the lead's canonical contact quick editor. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const copy=value=>JSON.parse(JSON.stringify(value));
  let sequence=0;
  const countries=window.TriplanNextConfig?.phoneCountries||[['+212','Maroc'],['+33','France'],['+34','Espagne'],['+32','Belgique'],['+41','Suisse'],['+44','Royaume-Uni'],['+49','Allemagne'],['+39','Italie'],['+31','Pays-Bas'],['+1','États-Unis / Canada'],['+971','Émirats arabes unis'],['+966','Arabie saoudite'],['+974','Qatar'],['+216','Tunisie'],['+213','Algérie'],['+222','Mauritanie'],['+221','Sénégal']].map(([code,country])=>({code,country}));
  function field(label,key,value,type='text',extra='') {
    return '<label class="field">'+esc(label)+'<input data-contact-identity="'+key+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  }
  function rowView(row,type) {
    const phone=type==='phones',value=phone?[row.country_code,row.number].filter(Boolean).join(' '):row.email,selected=phone?row.whatsapp:row.primary;
    return '<div class="contact-channel"><dt><span class="contact-channel-label"><span class="contact-channel-symbol">'+(selected&&phone?'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>':icon(phone?'phone':'envelope'))+'</span>'+esc(row.label||(phone?'Téléphone':'Email'))+'</span>'+(selected?'<span class="contact-channel-primary">'+(phone?'WhatsApp':'Principal')+'</span>':'')+'</dt><dd><span class="contact-channel-value">'+esc(value)+'</span><button type="button" class="icon-button" data-copy="'+esc(value)+'" aria-label="Copier '+(phone?'le numéro':'l’email')+'">'+icon('copy')+'</button></dd></div>';
  }
  function rowsView(record) {
    const phones=record.contactPhones||[],emails=record.contactEmails||[];
    return '<dl class="identity-read workspace-facts contact-channels-read">'+(phones.length?phones.map(row=>rowView(row,'phones')).join(''):'<div class="contact-channel"><dt>Téléphone</dt><dd>—</dd></div>')+(emails.length?emails.map(row=>rowView(row,'emails')).join(''):'<div class="contact-channel"><dt>Email</dt><dd>—</dd></div>')+'</dl>';
  }
  function identityView(record) {
    return '<dl class="identity-read workspace-facts contact-quick-summary">'+[['Prénom',record.firstName],['Nom',record.lastName],['Date de naissance',record.birthday?window.TriplanNextFormat.date(record.birthday):''],['Genre',record.gender]].map(([label,value])=>'<div><dt>'+label+'</dt><dd'+(label==='Genre'?' class="gender-indicator--'+(record.genderCode==='F'?'female':record.genderCode==='M'?'male':'unknown')+'"':'')+'>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';
  }
  function rowsEdit(rows,type,uid) {
    const phone=type==='phones',heading=phone?'Téléphones':'Emails',selection=phone?'whatsapp':'primary';
    return '<fieldset class="contact-channel-group"><legend>'+heading+'<span class="channel-selection-hint">'+(phone?'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp':'Principal')+'</span></legend><div class="contact-channel-rows">'+rows.map((row,index)=>{
      const prefix=heading+' '+(index+1),options=countries.some(item=>item.code===row.country_code)?countries:[{code:row.country_code,country:''},...countries];
      return '<div class="contact-channel-edit" data-channel-type="'+type+'" data-channel-id="'+esc(row.id)+'"><label class="contact-channel-select" title="'+(phone?'Utiliser pour WhatsApp':'Utiliser pour les emails')+'"><input type="radio" name="'+uid+'-'+type+'" data-channel-field="'+selection+'" '+(row[selection]?'checked':'')+' aria-label="'+(phone?'Numéro WhatsApp':'Email principal')+' '+(index+1)+'"><span class="sr-only">'+(phone?'WhatsApp':'Principal')+'</span></label><div class="contact-channel-inputs"><label class="field channel-label"><span class="sr-only">Libellé '+prefix+'</span><input data-channel-field="label" value="'+esc(row.label)+'" maxlength="80" placeholder="Libellé (personnel, travail…)" aria-label="Libellé '+prefix+'"></label>'+(phone?'<div class="contact-phone-pair"><label class="field"><span class="sr-only">Indicatif '+prefix+'</span><select data-channel-field="country_code" aria-label="Indicatif '+prefix+'">'+options.map(item=>'<option value="'+esc(item.code)+'"'+(item.code===row.country_code?' selected':'')+'>'+esc([item.country,item.code].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label><label class="field"><span class="sr-only">Numéro '+(index+1)+'</span><input type="tel" data-channel-field="number" value="'+esc(row.number)+'" autocomplete="tel-national" inputmode="tel" required maxlength="24" pattern="[0-9 ()-]{9,24}" aria-label="Numéro '+(index+1)+'" placeholder="6 00 00 00 00"></label></div>':'<label class="field"><span class="sr-only">Email '+(index+1)+'</span><input type="email" data-channel-field="email" value="'+esc(row.email)+'" autocomplete="email" required aria-label="Email '+(index+1)+'" placeholder="nom@exemple.ma"></label>')+'</div><button type="button" class="icon-button channel-remove" data-contact-remove="'+esc(row.id)+'" aria-label="Supprimer '+prefix+'">'+icon('minus')+'</button></div>';
    }).join('')+'</div><button type="button" class="text-button contact-channel-add" data-contact-add="'+type+'" '+(rows.length>=20?'disabled':'')+'>'+icon('plus')+' Ajouter '+(phone?'un numéro':'un email')+'</button></fieldset>';
  }
  function validate(record) {
    for(const [key,selected,label] of [['contactPhones','whatsapp','numéros'],['contactEmails','primary','emails']]) {
      const rows=record[key]||[];
      if(rows.length&&rows.filter(row=>row[selected]===true).length!==1)throw Error('Sélectionnez '+(key==='contactPhones'?'le numéro WhatsApp.':'l’email principal.'));
      if(rows.length>20)throw Error('Vous pouvez enregistrer au maximum 20 '+label+'.');
      const values=new Set();
      for(const row of rows){
        const value=key==='contactPhones'?row.country_code+String(row.number||'').replace(/[\s()-]/g,'').replace(/^0(?=\d{9}$)/,''):String(row.email||'').trim().toLowerCase();
        if(key==='contactPhones'&&(!/^\+[1-9]\d{0,3}$/.test(row.country_code)||!/^\d{9,10}$/.test(String(row.number||'').replace(/[\s()-]/g,''))))throw Error('Saisissez un numéro de 9 à 10 chiffres et son indicatif.');
        if(key==='contactEmails'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Saisissez un email valide.');
        if(values.has(value))throw Error('Ce '+(key==='contactPhones'?'numéro':'email')+' figure déjà dans le contact.');
        values.add(value);
      }
    }
    return true;
  }
  function mount(host,initial,options={}) {
    const quick=options.kind==='lead',api=window.TriplanNextData,uid='channels-'+(++sequence);
    let lead=initial,session=quick?null:options.getSession?.(),editing=false,loading=false,working=false,dead=false,generation=0,failure='',searchAbort=null,searchTimer=null;
    const get=()=>session?.draft;
    const locked=()=>!session||session.readOnly||loading||working||(quick&&!(options.canEditContact||options.canEdit)?.());
    const linkLocked=()=>locked()||(quick&&!options.canEdit?.());
    const heading=quick?'Contact lié':'Contact';
    const scope=quick?['firstName','lastName','birthday','genderCode','contactPhones','contactEmails']:['contactPhones','contactEmails'];
    host.classList.add('card','contact-channels-card');
    host.innerHTML='<div class="card-heading"><h3>'+heading+'</h3><div class="contact-block-actions workspace-edit-actions">'+(quick?'<button type="button" class="icon-button" data-contact-link aria-label="Changer le contact lié">'+icon('link')+'</button><button type="button" class="icon-button" data-contact-open aria-label="Ouvrir le contact">'+icon('arrow-up-right-from-square')+'</button>':'')+'<button type="button" class="icon-button" data-contact-edit aria-label="Modifier '+(quick?'le contact lié':'les coordonnées')+'" aria-pressed="false">'+icon('pen')+'</button><button type="button" class="icon-button" data-contact-cancel hidden aria-label="Annuler la modification du contact" title="Annuler">'+icon('xmark')+'</button></div></div><div class="contact-editor-body"></div>';
    const body=host.querySelector('.contact-editor-body');
    function syncLock() {
      host.querySelectorAll('input,select,[data-contact-edit],[data-contact-add],[data-contact-remove],[data-contact-save],[data-contact-link]').forEach(input=>{input.disabled=locked()||(input.hasAttribute('data-contact-add')&&(get()?.[input.dataset.contactAdd==='phones'?'contactPhones':'contactEmails']||[]).length>=20);});
      const link=host.querySelector('[data-contact-link]');if(link)link.disabled=linkLocked();
      const cancel=host.querySelector('[data-contact-cancel]');if(cancel){cancel.disabled=loading||working||session?.busy;cancel.hidden=!editing;}
      host.querySelector('[data-contact-edit]').setAttribute('aria-pressed',String(editing));
      host.querySelector('[data-contact-edit]').setAttribute('aria-label',editing?(quick?'Enregistrer le contact lié':'Enregistrer les coordonnées'):'Modifier '+(quick?'le contact lié':'les coordonnées'));
      host.querySelector('[data-contact-edit]').innerHTML=icon(editing?'check':'pen');
      host.querySelector('[data-contact-edit]').title=host.querySelector('[data-contact-edit]').getAttribute('aria-label');
      const save=host.querySelector('[data-contact-save]');if(save)save.disabled=locked()||!session?.dirty();
      if(body.children.length)window.PrototypeControls?.enhance?.(body);
    }
    function render() {
      if(dead)return;
      const record=get();window.PrototypeControls?.release?.(body);
      if(loading||!record){body.innerHTML='<div class="contact-channels-skeleton" role="status" aria-label="Chargement du contact"><span></span><span></span><span></span></div>'+(failure?'<p class="contact-inline-error" role="status">'+esc(failure)+'</p><button type="button" class="button" data-contact-recover>Réessayer</button>':'');syncLock();return;}
      const identity=quick?(editing?'<div class="field-grid contact-quick-identity" data-resize-group>'+field('Prénom','firstName',record.firstName,'text','required maxlength="80" autocomplete="given-name"')+field('Nom','lastName',record.lastName,'text','maxlength="80" autocomplete="family-name"')+field('Date de naissance','birthday',record.birthday,'date','data-calendar')+'<label class="field">Genre<select data-contact-identity="genderCode"><option value="">Non renseigné</option><option value="M"'+(record.genderCode==='M'?' selected':'')+'>Homme</option><option value="F"'+(record.genderCode==='F'?' selected':'')+'>Femme</option></select></label></div>':identityView(record)):'';
      body.innerHTML=identity+(editing?'<div class="contact-channel-editor" data-resize-group>'+rowsEdit(record.contactPhones||[],'phones',uid)+rowsEdit(record.contactEmails||[],'emails',uid)+'</div>':rowsView(record))+'<div class="contact-inline-status" role="status">'+esc(failure||session.error||'')+'</div>'+(quick&&session.readOnly&&!working?'<button type="button" class="button" data-contact-recover>Reprendre le contact</button>':'')+(quick&&session.conflicts?.length?'<div class="contact-inline-conflicts">'+session.conflicts.map(conflict=>'<div><span>'+esc(({contactPhones:'Téléphones',contactEmails:'Emails',firstName:'Prénom',lastName:'Nom',birthday:'Date de naissance',genderCode:'Genre'})[conflict.field]||conflict.field)+'</span><button type="button" data-contact-resolve="'+esc(conflict.field)+'" data-choice="server">Garder la version enregistrée</button><button type="button" data-contact-resolve="'+esc(conflict.field)+'" data-choice="local">Garder mon brouillon</button></div>').join('')+'</div>':'');
      syncLock();window.PrototypeControls?.enhance?.(body);
    }
    async function connect(id) {
      const ticket=++generation;loading=true;failure='';render();
      const previous=session;session=null;if(previous)await previous.release();
      try {
        const record=await api.contact(id);if(dead||ticket!==generation)return;
        session=window.TriplanNextEditor.create('contact',record,api,{onChange:(_value,reason)=>{if(dead)return;if(reason==='field'||reason==='ownership')syncLock();else if(!body.contains(document.activeElement)||reason!=='background')render();options.onChange?.();}});
        await session.load();
      }catch(error){if(ticket===generation)failure=error.message;}
      finally{if(ticket===generation){loading=false;render();options.onChange?.();}}
    }
    function change(event) {
      const input=event.target;if(!input.matches('[data-channel-field],[data-contact-identity]')||locked())return;
      try {
        if(input.dataset.contactIdentity){session.set(input.dataset.contactIdentity,input.value);syncLock();return;}
        const row=input.closest('[data-channel-type]'),key=row.dataset.channelType==='phones'?'contactPhones':'contactEmails',field=input.dataset.channelField,rows=copy(get()[key]||[]);
        for(const item of rows)if(field==='whatsapp'||field==='primary')item[field]=item.id===row.dataset.channelId;else if(item.id===row.dataset.channelId)item[field]=input.value;
        session.set(key,rows);syncLock();
      }catch(error){options.notify?.(error.message);}
    }
    async function save() {
      if(locked())return;
      if([...body.querySelectorAll('input,select')].some(input=>!input.reportValidity()))return;
      try{validate(get());working=true;syncLock();const fresh=await session.saveFields(scope);editing=false;failure='';await options.onContactSaved?.(fresh);options.notify?.('Contact enregistré');}
      catch(error){failure=error.message;}
      finally{working=false;render();options.onChange?.();}
    }
    async function chooseContact(target) {
      if(linkLocked()||session.dirty())return;
      if(!await options.confirm?.('Changer le contact lié ?','Cette réservation sera liée à '+target.label+'. Les autres réservations restent inchangées.'))return;
      if(dead||linkLocked()||session.dirty())return;
      working=true;syncLock();let targetSession=null;
      try {
        const record=await api.contact(Number(target.id));targetSession=window.TriplanNextEditor.create('contact',record,api);await targetSession.load();
        if(targetSession.readOnly)throw Error(targetSession.error||'Le contact choisi est utilisé par un autre collègue.');
        await targetSession.runAction(targetClaims=>options.guardedAction(claims=>api.relinkContact(lead,record.id,{claims:{...claims,...targetClaims}}),{refresh:false}),{refresh:false});
        await options.refresh?.();options.notify?.('Contact lié mis à jour');
      }catch(error){failure=error.message;options.notify?.(error.message);}
      finally{await targetSession?.release();working=false;render();options.onChange?.();}
    }
    function searchDialog() {
      if(linkLocked())return;
      if(session.dirty()){options.notify?.('Enregistrez ou annulez les modifications du contact.');return;}
      const panel=document.createElement('div');panel.className='contact-link-picker';
      panel.innerHTML='<div class="contact-link-toolbar"><label class="search">'+icon('magnifying-glass')+'<input type="search" aria-label="Rechercher un contact" placeholder="Nom, téléphone ou email…" autocomplete="off"></label>'+((window.TriplanNextConfig?.creationTypes?.contact&&window.CrmCreate)?'<button type="button" class="icon-button" data-contact-create-link aria-label="Créer un contact et le lier" title="Créer un contact et le lier">'+icon('user-plus')+'</button>':'')+'</div><div class="contact-link-results" role="status">Saisissez au moins deux caractères.</div>';
      options.modal?.('Changer le contact lié',panel);const input=panel.querySelector('input'),results=panel.querySelector('.contact-link-results');let ticket=0;
      panel.querySelector('[data-contact-create-link]')?.addEventListener('click',async event=>{
        if(linkLocked()||session.dirty()){options.notify?.('Enregistrez ou annulez les modifications avant de changer le contact lié.');return;}
        const button=event.currentTarget;button.disabled=true;
        try{await window.CrmCreate.open('contact',{returnFocus:button,onCreated:async result=>{
          if(dead||!panel.isConnected)return;
          panel.closest('dialog')?.close();await chooseContact(result.contact||{id:result.id,label:'Contact n° '+result.id});
        }});}catch(error){options.notify?.(error.message);}finally{button.disabled=false;}
      });
      async function fetchPage(query,current,page=1) {
        searchAbort=new AbortController();
        try {
          const response=await api.searchContacts(lead.id,query,{signal:searchAbort.signal,page});
          if(dead||current!==ticket||!panel.isConnected)return;
          if(!Array.isArray(response.items))throw Error('Résultats de recherche indisponibles.');
          const items=response.items.filter(item=>Number(item.id)!==Number(lead.contactId));
          if(page===1)results.replaceChildren();else results.querySelector('[data-contact-more]')?.remove();
          for(const item of items){
            const button=document.createElement('button'),identity=item.identity;
            const name=identity&&typeof identity==='object'?[identity.first_name,identity.last_name].filter(Boolean).join(' ')||item.label:item.label;
            const detail=typeof identity==='string'?identity:[identity?.email,identity?.phone,'N° '+item.id].filter(Boolean).join(' · ');
            button.type='button';button.className='contact-link-option';button.innerHTML='<span><strong>'+esc(name)+'</strong><small>'+esc(detail)+'</small></span>'+icon('arrow-right');
            button.onclick=()=>{panel.closest('dialog')?.close();void chooseContact(item);};results.append(button);
          }
          if(response.more){const more=document.createElement('button');more.type='button';more.className='button';more.dataset.contactMore='';more.textContent='Voir plus';more.onclick=()=>{more.disabled=true;void fetchPage(query,current,page+1);};results.append(more);}
          else if(!results.children.length)results.textContent='Aucun contact trouvé.';
        }catch(error){if(error.name!=='AbortError'&&current===ticket){if(page===1)results.textContent=error.message;else{const more=results.querySelector('[data-contact-more]');if(more){more.disabled=false;more.textContent='Réessayer';}options.notify?.(error.message);}}}
      }
      input.focus();input.addEventListener('input',()=>{
        clearTimeout(searchTimer);searchAbort?.abort();const current=++ticket,query=input.value.trim();
        if(query.length<2){results.textContent='Saisissez au moins deux caractères.';return;}
        results.innerHTML='<div class="contact-channels-skeleton" aria-label="Recherche en cours"><span></span><span></span></div>';
        searchTimer=setTimeout(()=>void fetchPage(query,current),200);
      });
    }
    async function click(event) {
      const button=event.target.closest('button');if(!button||!host.contains(button))return;
      try {
        if(button.hasAttribute('data-contact-open')){options.openContact?.(Number(lead.contactId));return;}
        if(button.hasAttribute('data-contact-recover')){if(session){loading=true;await session.load();loading=false;render();}else await connect(Number(lead.contactId));return;}
        if(button.hasAttribute('data-contact-resolve')){session.resolve(button.dataset.contactResolve,button.dataset.choice);render();return;}
        if(button.hasAttribute('data-contact-save')){await save();return;}
        if(button.hasAttribute('data-contact-cancel')){editing=false;session.cancelFields(scope);failure='';render();return;}
        if(button.hasAttribute('data-contact-link')){searchDialog();return;}
        if(locked())return;
        if(button.hasAttribute('data-contact-edit')){
          if(editing){if(session.dirty(scope)){await save();return;}if([...body.querySelectorAll('input,select')].some(input=>!input.reportValidity()))return;validate(get());}
          editing=!editing;render();if(editing){host.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));body.querySelector('input:not([type="radio"])')?.focus({preventScroll:true});}return;
        }
        if(button.hasAttribute('data-contact-add')){
          const phone=button.dataset.contactAdd==='phones',key=phone?'contactPhones':'contactEmails',rows=copy(get()[key]||[]);if(rows.length>=20)return;
          rows.push(phone?{id:crypto.randomUUID(),label:'',country_code:'+212',number:'',whatsapp:rows.length===0}:{id:crypto.randomUUID(),label:'',email:'',primary:rows.length===0});session.set(key,rows);render();body.querySelector('[data-channel-id="'+rows.at(-1).id+'"] input[data-channel-field="label"]')?.focus();return;
        }
        if(button.hasAttribute('data-contact-remove')){
          const phone=button.closest('[data-channel-type]').dataset.channelType==='phones',key=phone?'contactPhones':'contactEmails',selector=phone?'whatsapp':'primary',rows=copy(get()[key]||[]).filter(row=>row.id!==button.dataset.contactRemove);
          if(rows.length&&!rows.some(row=>row[selector]))rows[0][selector]=true;session.set(key,rows);render();body.querySelector('[data-contact-add="'+(phone?'phones':'emails')+'"]')?.focus();
        }
      }catch(error){loading=false;failure=error.message;render();options.notify?.(error.message);}
    }
    host.addEventListener('input',change);host.addEventListener('change',change);host.addEventListener('click',click);
    if(quick)void connect(Number(initial.contactId));else render();
    return {
      sync(record){lead=record;if(!quick)session=options.getSession?.();if(quick&&session&&Number(record.contactId)!==Number(session.record.id)){editing=false;void connect(Number(record.contactId));return;}if(!loading&&(!quick||!editing))render();else syncLock();},
      syncLock,hasDraft:()=>quick&&!!session?.dirty(),busy:()=>loading||working||!!(quick&&session?.busy),
      validate:()=>{if(!session)return true;validate(get());return true;},
      refresh:async()=>{if(quick&&session&&!session.busy&&!working&&!body.contains(document.activeElement))await session.refresh();},
      destroy(){dead=true;++generation;clearTimeout(searchTimer);searchAbort?.abort();window.PrototypeControls?.release?.(body);host.removeEventListener('input',change);host.removeEventListener('change',change);host.removeEventListener('click',click);if(quick)void session?.release();},
    };
  }
  window.TriplanContactChannels={mount,validate,rowsView};
})();
