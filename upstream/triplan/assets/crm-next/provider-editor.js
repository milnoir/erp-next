/* Provider section editors (#645, part 2): the classic Prestataires dossier fields, one record section at a time. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const fold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('fr');
  // Same sizes as the record's read view (providers.js).
  const number=value=>new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value));
  const size=bytes=>bytes>=1048576?number(bytes/1048576)+' Mo':bytes>=1024?number(Math.round(bytes/1024))+' Ko':bytes+' o';
  const input=(name,label,value,{type='text',required=false,max=200,list='',autocomplete='off'}={})=>'<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value??'')+'" maxlength="'+max+'" autocomplete="'+autocomplete+'"'+(required?' required':'')+(list?' list="'+list+'"':'')+'></label>';
  const datalist=(id,values)=>'<datalist id="'+id+'">'+values.map(value=>'<option value="'+esc(value)+'"></option>').join('')+'</datalist>';
  const FILE_TYPES='.pdf,.jpg,.jpeg,.png,.docx,.xlsx';
  let sequence=0;
  function create(section,record,options={}){
    // « Plan des chambres » (#1164) has its own editor, with the same contract.
    if(section==='rooms'){if(!window.TriplanRoomMap)throw Error('Éditeur indisponible. Rechargez la page.');return window.TriplanRoomMap.editor(record,options);}
    const root=document.createElement('div');root.className='destination-author provider-author';root.dataset.authorSection=section;
    const prefix='provider-edit-'+(++sequence),changed=()=>options.changed?.();
    let busy=false,dead=false,searchTimer=0,searchToken=0;
    const field=name=>root.querySelector('[name="'+name+'"]');
    // Identity: name, type, place (known places suggested, as in the classic combobox), phone with its country code, e-mail.
    let phone=null;
    if(section==='identity'){
      const types=[...(record.choices?.types||[])];
      if(record.type&&!types.some(row=>row.value===record.type))types.push({value:record.type,label:record.typeLabel+' (ancien type)'});
      const select='<label class="field">Type<select name="type" required><option value="">Choisir un type</option>'+types.map(row=>'<option value="'+esc(row.value)+'"'+(row.value===record.type?' selected':'')+'>'+esc(row.label)+'</option>').join('')+'</select></label>';
      root.innerHTML='<div class="field-grid" data-resize-group>'+input('name','Nom',record.name,{required:true})+select+input('city','Lieu',record.city,{max:150,list:prefix+'-places'})+input('email','E-mail',record.email,{type:'email',max:200,autocomplete:'email'})+'</div>'+datalist(prefix+'-places',record.choices?.places||[])+'<div class="provider-phone" data-provider-phone>'+(window.TriplanNextUserPhone?window.TriplanNextUserPhone.render({name:'phone',value:record.phone}):input('phone','Téléphone',record.phone,{type:'tel',max:20}))+'</div>';
      const host=root.querySelector('[data-provider-phone]');
      phone={host,initial:JSON.stringify([...host.querySelectorAll('input,select')].map(node=>node.value))};
    }
    const touched=()=>Boolean(phone)&&JSON.stringify([...phone.host.querySelectorAll('input,select')].map(node=>node.value))!==phone.initial;
    const readPhone=()=>{
      // An untouched number keeps its stored value, even a legacy one without country code (classic panel rule).
      const number=root.querySelector('[data-user-phone-number]');
      if(!touched()){number?.setCustomValidity('');return record.phone;}
      if(!window.TriplanNextUserPhone)return field('phone').value.trim();
      // value() flags an invalid number on the input; the server repeats the check.
      return window.TriplanNextUserPhone.value(phone.host)??number.value.trim();
    };
    // Convention: agreed conditions (rich text, no images) and up to 10 private attachments.
    const kept=(record.files||[]).map(file=>({...file})),uploads=[];
    function paintFiles(){
      const list=root.querySelector('[data-provider-files]');if(!list)return;
      const rows=[...kept.map(file=>({file,saved:true})),...uploads.map(file=>({file,saved:false}))];
      list.innerHTML=rows.length?rows.map(({file,saved},index)=>'<li>'+icon('paperclip')+'<span><strong>'+esc(file.name)+'</strong><small>'+size(file.size)+(saved?'':' · À enregistrer')+'</small></span><button type="button" class="icon-button" data-provider-action="remove-file" data-index="'+index+'" aria-label="Retirer '+esc(file.name)+'" title="Retirer">'+icon('xmark')+'</button></li>').join(''):'<li class="destination-empty">Aucune pièce jointe</li>';
      root.querySelector('[data-provider-file-count]').textContent=rows.length+' / 10';
    }
    if(section==='convention'){
      root.innerHTML='<div class="destination-edit-rich" data-provider-rich="convention"><label>Conditions convenues</label><div data-wys-field data-rich-images="false" data-rich-mentions="false"><textarea hidden data-wys-input name="convention">'+esc(record.convention)+'</textarea><div data-wys-editor contenteditable="true" role="textbox" aria-multiline="true" aria-label="Conditions convenues">'+(window.PrototypeProviders?.rich?.(record.convention)??'')+'</div></div></div>'+
        '<div class="provider-file-editor"><div class="provider-file-head"><h4>Pièces jointes</h4><span class="count" data-provider-file-count></span></div><ul class="provider-files provider-file-list" data-provider-files></ul><label class="button soft provider-file-add">'+icon('plus')+' Ajouter des fichiers<input type="file" multiple accept="'+FILE_TYPES+'" data-provider-upload class="sr-only"></label><p class="field-hint">PDF, JPG, PNG, DOCX ou XLSX · 10 fichiers, 10 Mo chacun.</p></div>';
      paintFiles();
    }
    // Linked contacts: role per contact (known roles suggested), search the CRM, or create a supplier contact.
    const linked=(record.contacts||[]).map(row=>({id:row.id,name:row.name,phone:row.phone,email:row.email,role:row.role}));
    function paintContacts(){
      const list=root.querySelector('[data-provider-linked]');if(!list)return;
      const focused=list.contains(document.activeElement)?document.activeElement:null,focusKey=focused?.closest('[data-contact-id]')?.dataset.contactId,focusName=focused?.name||focused?.dataset.providerAction;
      list.innerHTML=linked.length?linked.map(row=>'<div class="provider-contact-row" data-contact-id="'+Number(row.id)+'"><span class="provider-contact-name"><strong>'+esc(row.name||'Contact n° '+row.id)+'</strong><small>'+esc([row.phone,row.email].filter(Boolean).join(' · ')||'Sans coordonnées')+'</small></span><label class="field"><span class="sr-only">Rôle de '+esc(row.name||'ce contact')+'</span><input name="role" value="'+esc(row.role)+'" maxlength="150" required placeholder="Rôle (ex. : Chauffeur)" list="'+prefix+'-roles"></label><button type="button" class="icon-button" data-provider-action="unlink" aria-label="Retirer '+esc(row.name||'ce contact')+'" title="Retirer">'+icon('xmark')+'</button></div>').join(''):'<span class="destination-empty">Aucun contact lié</span>';
      if(focusKey){const row=list.querySelector('[data-contact-id="'+focusKey+'"]');(focusName==='role'?row?.querySelector('[name=role]'):row?.querySelector('[data-provider-action="unlink"]'))?.focus();}
    }
    const canCreateContact=()=>Boolean(window.CrmCreate&&window.TriplanNextConfig?.creationTypes?.contact);
    if(section==='contacts'){
      root.innerHTML='<div class="provider-contact-list" data-provider-linked></div>'+datalist(prefix+'-roles',record.choices?.roles||[])+
        '<div class="provider-contact-add"><label class="field"><span>Ajouter un contact</span><input type="search" data-provider-contact-search placeholder="Nom, téléphone ou e-mail…" autocomplete="off" aria-describedby="'+prefix+'-search-status"></label>'+(canCreateContact()?'<button type="button" class="button soft" data-provider-action="create-contact">'+icon('user-plus')+' Créer un contact</button>':'')+'</div><p class="field-hint" id="'+prefix+'-search-status" data-provider-search-status role="status" aria-live="polite"></p><ul class="provider-contact-results" data-provider-results></ul>';
      paintContacts();
    }
    function syncRoles(){root.querySelectorAll('[data-contact-id]').forEach(row=>{const entry=linked.find(item=>String(item.id)===row.dataset.contactId);if(entry)entry.role=row.querySelector('[name=role]').value;});}
    function link(contact){
      if(linked.some(row=>row.id===contact.id)){root.querySelector('[data-contact-id="'+contact.id+'"] [name=role]')?.focus();return;}
      if(linked.length>=100){options.error?.('100 contacts maximum par prestataire.');return;}
      syncRoles();linked.push({id:contact.id,name:contact.name,phone:contact.phone,email:contact.email,role:''});paintContacts();
      root.querySelector('[data-contact-id="'+contact.id+'"] [name=role]')?.focus();changed();
    }
    async function search(term){
      const token=++searchToken,status=root.querySelector('[data-provider-search-status]'),results=root.querySelector('[data-provider-results]');
      results.replaceChildren();
      if(fold(term).length<2){status.textContent=term.trim()?'Saisissez au moins 2 caractères.':'';return;}
      status.textContent='Recherche…';
      try{
        const rows=await (options.searchContacts||window.TriplanNextProviders.searchContacts)(term);if(dead||token!==searchToken)return;
        status.textContent=rows.length?rows.length+' contact'+(rows.length>1?'s':'')+' trouvé'+(rows.length>1?'s':'')+'.':'Aucun contact trouvé.';
        results.innerHTML=rows.map(row=>{const already=linked.some(item=>item.id===row.id);return '<li><button type="button" class="provider-contact-result" data-provider-action="link" data-contact='+"'"+esc(JSON.stringify(row))+"'"+(already?' disabled':'')+'><span><strong>'+esc(row.name||'Contact n° '+row.id)+'</strong><small>'+esc([row.phone,row.email].filter(Boolean).join(' · ')||'Sans coordonnées')+'</small></span><span class="provider-contact-result-action">'+(already?'Déjà lié':icon('plus')+' Lier')+'</span></button></li>';}).join('');
      }catch(failure){if(!dead&&token===searchToken)status.textContent=failure.message;}
    }
    // Applicability and pricing mount the classic dossier's own editors (shared vendor modules), so rules and
    // prices keep the classic shape and validation. Capacities are part of the prices and are edited with them.
    let managed=null,invoice=null;
    const request=(action,data)=>action==='triplan_prestataire_applicability'&&data?.operation==='catalog'&&options.catalog?options.catalog():Promise.reject(Error('Catalogue indisponible.'));
    if(section==='applicability'){
      if(!window.TriplanApplicability?.provider)throw Error('Éditeur indisponible. Rechargez la page.');
      const host=document.createElement('div');root.append(host);
      managed=window.TriplanApplicability.provider(host,{value:record.edit?.applicability||{mode:'all',targets:[],exclusions:[]},request,onChange:changed});
    }
    if(section==='pricing'){
      if(!window.TriplanPrestatairePricing?.mount)throw Error('Éditeur indisponible. Rechargez la page.');
      const capacities=document.createElement('div'),host=document.createElement('div'),bill=document.createElement('div');
      bill.className='crm-presta-invoice';bill.innerHTML='<label class="crm-pricing-switch"><span><strong>Facturation</strong><small>Fournit des factures</small></span><input type="checkbox" role="switch" name="invoice"'+(record.invoice?' checked':'')+'></label>';
      capacities.hidden=true;root.append(capacities,host);
      managed=window.TriplanPrestatairePricing.mount(host,{value:record.edit?.pricing,company:record.company,request,getApplicability:()=>options.applicability?.()||record.edit?.applicability,
        getType:()=>options.type?.()??record.type,capacitiesHost:capacities,invoiceHost:bill,onChange:changed});
      invoice=bill.querySelector('input');
    }
    function values(){
      if(section==='identity')return {name:field('name').value.trim(),type:field('type').value,city:field('city').value.replace(/\s+/g,' ').trim(),phone:readPhone(),email:field('email').value.trim()};
      if(section==='convention')return {convention:window.TriplanRichEditor?.getContent(root.querySelector('[data-wys-editor]'))??field('convention').value,file_ids:kept.map(file=>file.id)};
      if(section==='contacts'){syncRoles();return {contacts:linked.map(row=>({contact_id:row.id,title:row.role.replace(/\s+/g,' ').trim()}))};}
      if(section==='applicability')return {applicability:managed.get()};
      if(section==='pricing')return {pricing:managed.get(),company:managed.company(),invoice:invoice.checked};
      return {};
    }
    // Runs before the form's reportValidity so the phone field carries its own message.
    function validate(){if(section==='identity')readPhone();}
    root.addEventListener('input',event=>{
      if(event.target.matches('[data-provider-contact-search]')){clearTimeout(searchTimer);const term=event.target.value;searchTimer=setTimeout(()=>void search(term),250);return;}
      if(event.target.closest('[data-provider-phone]'))readPhone();
      changed();
    });
    root.addEventListener('change',event=>{
      if(event.target.matches('[data-provider-upload]')){
        const selected=[...event.target.files];event.target.value='';
        if(kept.length+uploads.length+selected.length>10||selected.some(file=>!file.size||file.size>10485760)){options.error?.('10 fichiers maximum, de 1 octet à 10 Mo chacun.');return;}
        uploads.push(...selected);paintFiles();changed();return;
      }
      if(event.target.matches('[data-provider-contact-search]'))return;
      if(event.target.closest('[data-provider-phone]'))readPhone();
      changed();
    });
    root.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.matches('[data-provider-contact-search]')){event.preventDefault();clearTimeout(searchTimer);void search(event.target.value);}});
    root.addEventListener('click',async event=>{
      const control=event.target.closest('[data-provider-action]');if(!control||control.disabled||root.closest('[inert]'))return;
      event.preventDefault();event.stopPropagation();const action=control.dataset.providerAction;
      try{
        if(action==='remove-file'){
          const index=Number(control.dataset.index),name=index<kept.length?kept[index].name:uploads[index-kept.length]?.name;
          if(index<kept.length&&options.confirm&&!await options.confirm('Retirer « '+name+' » ?','La pièce jointe sera retirée de la convention après l’enregistrement de la section.'))return;
          if(index<kept.length)kept.splice(index,1);else uploads.splice(index-kept.length,1);paintFiles();
          (root.querySelector('[data-provider-action="remove-file"][data-index="'+Math.max(0,index-1)+'"]')||root.querySelector('[data-provider-upload]'))?.focus();changed();
        }else if(action==='unlink'){
          syncRoles();const row=control.closest('[data-contact-id]'),index=linked.findIndex(item=>String(item.id)===row.dataset.contactId);if(index<0)return;
          linked.splice(index,1);paintContacts();
          (root.querySelectorAll('[data-provider-action="unlink"]')[Math.min(index,linked.length-1)]||root.querySelector('[data-provider-contact-search]'))?.focus();changed();
        }else if(action==='link'){
          link(JSON.parse(control.dataset.contact));const results=root.querySelector('[data-provider-results]');results.replaceChildren();
          root.querySelector('[data-provider-search-status]').textContent='Contact ajouté. Précisez son rôle.';root.querySelector('[data-provider-contact-search]').value='';
        }else if(action==='create-contact'){
          if(!canCreateContact())return;busy=true;options.busy?.();
          const result=await window.CrmCreate.open('contact',{defaults:{contact_types:['prestataire']},returnFocus:control});
          if(dead||!result?.id)return;
          const identity=result.contact?.identity||{},name=[identity.first_name,identity.last_name].filter(Boolean).join(' ')||result.contact?.label||'Contact n° '+result.id;
          link({id:Number(result.id),name,phone:[identity.country_code,identity.phone].filter(Boolean).join(' '),email:identity.email||''});
        }
      }catch(failure){options.error?.(failure.message);}finally{if(busy){busy=false;options.busy?.();}}
    });
    window.PrototypeControls?.enhance(root);window.TriplanRichEditor?.init(root);
    return {root,values,validate,files:()=>[...uploads],busy:()=>busy,refresh:()=>managed?.refresh?.(),destroy(){dead=true;clearTimeout(searchTimer);managed?.destroy?.();}};
  }
  window.TriplanProviderEditor={create};
})();
