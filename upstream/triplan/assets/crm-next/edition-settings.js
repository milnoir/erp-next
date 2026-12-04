/* Versioned edition settings use the shared guarded action boundary. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toggle=(label,name,checked)=>'<label class="edition-setting-switch"><span>'+esc(label)+'</span><input class="crm-toggle" role="switch" type="checkbox" name="'+name+'" '+(checked?'checked':'')+'></label>';
  const priceLabels={price:'Prix',advance:'Avance',singleSupplement:'Supplément single'};
  const amount=value=>value!==null&&value!==undefined&&Number.isFinite(Number(value))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value))+' MAD':'Non renseigné';
  function pricingFields(pricing){
    return '<div class="edition-settings-prices">'+Object.entries(priceLabels).map(([name,label])=>{
      const field=pricing[name];
      return '<fieldset class="edition-price-setting" data-pricing-field="'+name+'"><legend>'+label+'</legend><label class="edition-setting-check"><input class="crm-checkbox" type="checkbox" name="'+name+'_override" aria-label="Personnaliser '+label.toLowerCase()+'" '+(field.override?'checked':'')+'><span>Personnaliser</span></label><label class="field" data-pricing-input><span class="sr-only">'+label+' en MAD</span><input type="number" min="0" step="'+(name==='advance'?'1':'0.01')+'" inputmode="decimal" name="'+name+'_value" value="'+esc(field.value??field.inherited??'')+'"></label><span class="edition-inherited-value" data-pricing-inherited>Destination : '+esc(amount(field.inherited))+'</span></fieldset>';
    }).join('')+'</div>';
  }
  async function open(id,kind,api){
    if(!Number.isSafeInteger(Number(id))||Number(id)<1)throw Error('Édition invalide.');
    const whatsapp=kind==='whatsapp',pricing=kind==='pricing',privateTrip=kind==='private',dialog=document.createElement('dialog'),focus=document.activeElement;
    dialog.className='edition-settings-dialog';
    dialog.innerHTML='<header class="dialog-header"><h2>'+ (whatsapp?'Groupe WhatsApp':pricing?'Réservation et tarifs':privateTrip?'Voyage privé':'Paramètres de l’édition')+'</h2><button type="button" class="icon-button" data-settings-close aria-label="Fermer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></header><div data-settings-content aria-live="polite"></div>';
    document.body.append(dialog);dialog.showModal();
    const host=dialog.querySelector('[data-settings-content]');
    let context,busy=false,dirty=false,closed=false,uncertain=false,syncFields=()=>{},controller=new AbortController();
    const close=async()=>{if(busy)return;if(dirty&&!await api.confirm('Fermer les paramètres ?','Les modifications non enregistrées seront perdues.'))return;dialog.close();};
    dialog.querySelector('[data-settings-close]').onclick=close;
    dialog.addEventListener('cancel',event=>{event.preventDefault();void close();});
    dialog.addEventListener('close',()=>{closed=true;controller.abort();window.PrototypeControls?.release(dialog);dialog.remove();if(focus?.isConnected)focus.focus();},{once:true});
    const guardUnload=event=>{if(busy||dirty){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guardUnload);dialog.addEventListener('close',()=>window.removeEventListener('beforeunload',guardUnload),{once:true});
    function lock(value){
      busy=value;dialog.querySelectorAll('button,input,select,textarea').forEach(node=>node.disabled=value);dialog.setAttribute('aria-busy',String(value));
      if(!value){
        const readOnly=whatsapp&&context?.can_link!==true;
        if(readOnly)dialog.querySelectorAll('input,select,textarea').forEach(node=>node.disabled=true);
        const submit=dialog.querySelector('[type="submit"]');if(submit)submit.disabled=uncertain||readOnly;
      }
      syncFields();
    }
    function render(){
      window.PrototypeControls?.release(host);
      let fields='';
      if(privateTrip){
        // Private YouVIP or Business trip (#512): place, dates and people; the type and request link are kept as is.
        dialog.querySelector('.dialog-header h2').textContent='Voyage '+(context.label||'privé');
        fields='<label class="field">Lieu<input type="text" name="place" required maxlength="120" value="'+esc(context.place||'')+'"></label><div class="field-grid"><label class="field">Date de début<input type="date" name="date" required value="'+esc(context.start||'')+'"></label><label class="field">Date de fin<input type="date" name="end_date" required value="'+esc(context.end||'')+'"></label></div><label class="field">Nombre de personnes<input type="number" name="places" required min="0" max="1000" step="1" value="'+esc(context.people??0)+'"></label>'+(context.lead?'<p>Demande liée : '+esc(context.leadLabel||'Lead')+' (n° '+Number(context.lead)+')</p>':'');
      }else if(whatsapp){
        fields='<label class="field">Lien du groupe<input type="url" name="link" value="'+esc(context.overview?.link||'')+'" placeholder="https://chat.whatsapp.com/…" autocomplete="off"></label><p>Enregistrer le lien n’envoie aucune invitation.</p>';
      }else{
        fields=(pricing?pricingFields(context.pricing):toggle('Édition phare','featured',context.featured))+'<label class="field">Configuration du paiement<select name="payment_config_mode"><option value="inherit"'+(context.payment_config_mode==='inherit'?' selected':'')+'>Hériter de la destination</option><option value="override"'+(context.payment_config_mode==='override'?' selected':'')+'>Personnaliser pour cette édition</option></select></label><fieldset data-payment-override><legend>Moyens de paiement</legend>'+['online','transfer'].map(value=>'<label class="edition-setting-check"><input class="crm-checkbox" type="checkbox" name="payment_methods" value="'+value+'" '+(context.payment_methods?.includes(value)?'checked':'')+'><span>'+({online:'En ligne',transfer:'Virement bancaire'}[value])+'</span></label>').join('')+'<label class="field" data-transfer-mode>Mode du virement<select name="bank_transfer_mode"><option value="instant"'+(context.bank_transfer_mode==='instant'?' selected':'')+'>Instantané avec justificatif</option><option value="manual_followup"'+(context.bank_transfer_mode==='manual_followup'?' selected':'')+'>Suivi commercial</option></select></label></fieldset>';
        fields+=(context.customOptions||[]).map((option,index)=>'<fieldset data-custom-option="'+esc(option.slug)+'">'+toggle(option.label||option.slug,'override_'+index,option.overridden)+'<label class="field" data-custom-values>Valeurs proposées, une par ligne<textarea name="values_'+index+'" rows="3">'+esc((option.values||[]).join('\n'))+'</textarea></label></fieldset>').join('');
      }
      host.innerHTML='<form class="edition-settings-form">'+fields+'<p role="alert" data-settings-error hidden></p><div class="modal-actions"><button class="button" type="button" data-settings-reload hidden>Relire les valeurs enregistrées</button><button class="button primary" type="submit">Enregistrer</button></div></form>';
      const form=host.querySelector('form'),error=host.querySelector('[data-settings-error]'),reload=host.querySelector('[data-settings-reload]');
      function visibility(){if(whatsapp||privateTrip)return;form.querySelector('[data-payment-override]').hidden=form.elements.payment_config_mode.value!=='override';form.querySelector('[data-transfer-mode]').hidden=!form.querySelector('[name="payment_methods"][value="transfer"]').checked;form.querySelectorAll('[data-custom-option]').forEach(node=>node.querySelector('[data-custom-values]').hidden=!node.querySelector('[role="switch"]').checked);form.querySelectorAll('[data-pricing-field]').forEach(node=>{const override=node.querySelector('[type=checkbox]').checked,input=node.querySelector('[type=number]');node.querySelector('[data-pricing-input]').hidden=!override;input.disabled=busy||!override;input.required=override;});}
      syncFields=visibility;
      form.addEventListener('input',()=>{dirty=true;});form.addEventListener('change',()=>{dirty=true;visibility();});visibility();
      reload.onclick=async()=>{if(dirty&&!await api.confirm('Relire les paramètres ?','Les valeurs affichées seront remplacées par celles enregistrées sur le serveur.'))return;lock(true);try{await api.reconcile?.(Number(id));dirty=false;uncertain=false;await read();}catch(failure){error.hidden=false;error.textContent=failure.message;}finally{if(!closed)lock(false);}};
      form.onsubmit=async event=>{
        event.preventDefault();if(busy||uncertain||!form.reportValidity())return;
        if(whatsapp&&context.can_link!==true)return;
        if(privateTrip&&form.elements.end_date.value<form.elements.date.value){error.hidden=false;error.textContent='La date de fin doit suivre la date de début.';return;}
        const values=new FormData(form),patch=privateTrip?{place:String(values.get('place')||'').trim(),date:values.get('date'),end_date:values.get('end_date'),places:values.get('places')}:whatsapp?String(values.get('link')||'').trim():{...(pricing?{pricing:Object.fromEntries([...form.querySelectorAll('[data-pricing-field]')].map(node=>{const override=node.querySelector('[type=checkbox]').checked;return [node.dataset.pricingField,{override,value:override?Number(node.querySelector('[type=number]').value):null}];}))}:{featured:values.has('featured')}),payment_config_mode:values.get('payment_config_mode'),payment_methods:values.getAll('payment_methods'),bank_transfer_mode:values.get('bank_transfer_mode'),custom_option_values:Object.fromEntries([...form.querySelectorAll('[data-custom-option]')].map(node=>[node.dataset.customOption,node.querySelector('[role="switch"]').checked?node.querySelector('textarea').value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean):[]]))};
        error.hidden=true;lock(true);let accepted=false;
        try{
          if(!whatsapp&&!pricing&&!privateTrip&&patch.featured!==context.featured){
            const replaced=(context.affectedIds||[]).map(value=>{const edition=(context.affectedEditions||[]).find(row=>Number(row.id)===Number(value));return edition?(edition.title||'Édition n° '+value)+(edition.date?' · '+(window.TriplanNextFormat?.date(edition.date)||edition.date):''):'Édition n° '+value;});
            const title=patch.featured?'Choisir cette édition phare ?':'Retirer cette édition phare ?';
            const note=patch.featured?(replaced.length?'Elle remplacera : '+replaced.join(', ')+'.':'Elle deviendra l’édition mise en avant.'):'Cette édition ne sera plus mise en avant.';
            if(!await api.confirm(title,note))return;
          }
          // Same consequence as the classic panel: replacing or removing the link revokes its tracked links.
          if(whatsapp&&context.overview?.link&&patch!==context.overview.link&&!await api.confirm(patch?'Remplacer le lien du groupe ?':'Retirer le lien du groupe ?','Les anciens liens suivis seront révoqués. Les nouvelles invitations devront être envoyées manuellement.'))return;
          const result=await api.guardedAction(Number(id),claims=>privateTrip?api.data.savePrivate(id,patch,{version:context.version,claims}):whatsapp?api.data.saveWhatsApp(id,patch,context.overview.version,{claims}):api.data.saveSettings(id,patch,{version:context.version,claims}),{ids:!whatsapp&&patch.featured?context.affectedIds||[]:[]});
          accepted=true;
          await api.onSaved?.(result?.editions||[]);dirty=false;api.notify(privateTrip?'Voyage '+(context.label||'privé')+' enregistré.':whatsapp?'Lien WhatsApp enregistré.':'Paramètres enregistrés.');dialog.close();
        }catch(failure){
          uncertain=accepted||!!(failure.saved||failure.uncertain);error.hidden=false;error.textContent=uncertain?'Le résultat n’est pas confirmé. Relisez les valeurs enregistrées avant toute nouvelle modification.':failure.message;
          reload.hidden=false;
        }finally{if(!closed)lock(false);}
      };
      window.PrototypeControls?.enhance(host);
      if(whatsapp&&!context.can_link){form.querySelectorAll('input,button[type="submit"]').forEach(node=>node.disabled=true);error.hidden=false;error.textContent='Vous pouvez consulter ce lien sans le modifier.';}
    }
    async function read(){
      busy=false;dialog.setAttribute('aria-busy','true');host.innerHTML='<div class="edition-settings-loading" role="status"><span class="sr-only">Chargement des paramètres…</span><span class="skeleton-bar"></span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      try{context=await (privateTrip?api.data.privateContext:whatsapp?api.data.whatsappContext:api.data.settingsContext)(id,{signal:controller.signal});if(pricing&&Object.keys(priceLabels).some(name=>!context.pricing?.[name]||typeof context.pricing[name].override!=='boolean'))throw Error('Les tarifs de cette édition ne sont pas disponibles. Réessayez.');if(!closed)render();}
      catch(error){if(!closed){host.innerHTML='<p role="alert">'+esc(error.message)+'</p><button class="button" data-settings-retry>Réessayer</button>';host.querySelector('button').onclick=read;}}
      finally{if(!closed)dialog.setAttribute('aria-busy','false');}
    }
    await read();return dialog;
  }
  window.TriplanNextEditionSettings={open};
})();
