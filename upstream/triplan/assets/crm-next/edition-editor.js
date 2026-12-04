/* Shared live edition cells and domain wizards. Business writes keep server guards. */
(() => {
  'use strict';
  let api, settings={}, editor, task, listeners, teamTask, publishing=false, pricingEdit;
  const scripts=new Map();
  const pricingReads=new WeakMap();
  const data=()=>window.TriplanNextEditions;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const priceLabels={price:'Prix',advance:'Avance',singleSupplement:'Supplément single'};
  const notice=(message,tone='error')=>api?.notice?.(message,tone);
  const saved=async rows=>{await settings.onSaved?.(rows);};
  const script=src=>{
    if(scripts.has(src))return scripts.get(src);
    const promise=new Promise((resolve,reject)=>{const node=document.createElement('script');node.src=window.TriplanNextAssets?.url(src)||src;node.onload=resolve;node.onerror=()=>{scripts.delete(src);node.remove();reject(Error('Éditeur indisponible. Réessayez.'));};document.head.append(node);});
    scripts.set(src,promise);return promise;
  };
  async function request(id,field,operation='read',input={}){
    const send=options=>(api.request||data()?.request)(Number(id),field,operation,input,options);
    if(operation!=='save')return send({});
    if(!api.guardedAction)throw Error('La protection de cette édition est indisponible. Rechargez la page.');
    return api.guardedAction(Number(id),claims=>send({claims}),{ids:input.editionIds||[]});
  }
  function ensure(){
    if(editor)return Promise.resolve(editor);
    return task ||= (async()=>{
      if(!api)throw Error('Éditeur non initialisé.');
      for(const name of ['edition-editor'])if(!document.querySelector('[data-edition-style="'+name+'"]')){
        const link=document.createElement('link');link.rel='stylesheet';link.href=window.TriplanNextAssets?.url('vendor/'+name+'.css')||'vendor/'+name+'.css';link.dataset.editionStyle=name;document.head.insertBefore(link,document.querySelector('#theme'));
      }
      if(!window.TriplanConfirm)await script('vendor/confirmations.js');
      if(!window.TriplanProviderLinkControls)await script('vendor/provider-link.js');
      if(!window.TriplanEditionTableEditor)await script('vendor/edition-editor.js');
      editor=window.TriplanEditionTableEditor({
        root:document.querySelector('#app'),canEdit:record=>record.canEdit===true,allowMobile:true,
        getEdition:id=>api.get(Number(id)),getPeople:()=>api.people?.()||[],getProviders:kind=>api.providers?.(kind)||[],request,
        getDrivers:id=>api.drivers?api.drivers(id):data().drivers(id),
        createDriver:window.TriplanNextConfig?.creationTypes?.contact?createDriver:null,
        skipConfirmations:()=>!!settings.skipConfirmations?.(),onConfirmationsChange:value=>settings.onConfirmationsChange?.(value),
        onSaved:saved,onIdle:()=>settings.onIdle?.(),onPublishPlanning:id=>publish(id).catch(error=>notice(error.message)),notify:notice
      });
      return editor;
    })().catch(error=>{task=null;throw error;});
  }
  // « + » next to Chauffeur (#641), as the classic edition dialog: the contact wizard creates a Prestataire
  // contact and the server links it to the transport provider as Chauffeur in the same transaction.
  function createDriver(providerId,trigger){
    if(!window.CrmCreate?.open)return Promise.reject(Error('Création indisponible. Rechargez la page.'));
    return window.CrmCreate.open('contact',{defaults:{contact_types:['prestataire'],driver_provider_id:Number(providerId)},returnFocus:trigger});
  }
  async function publish(id){
    const record=api.get(Number(id));
    if(publishing||!record?.canEdit||!record.teamPlanning?.canManage) return false;
    const published=record.teamPlanning.published!==true;
    if(!await window.TriplanConfirm.ask({title:published?'Publier le planning à l’équipe ?':'Remettre le planning en brouillon ?',note:published?'Les affectations enregistrées seront visibles par les membres concernés. Aucun message ne sera envoyé.':'Les affectations seront masquées aux membres concernés.',confirmLabel:published?'Publier':'Remettre en brouillon',cancelLabel:'Annuler'}))return false;
    publishing=true;
    try{
      if(!api.guardedAction)throw Error('La protection de cette édition est indisponible.');
      await api.guardedAction(Number(id),claims=>(api.publish||data().publish)(Number(id),published,record.teamPlanning.version,{claims}));
      const fresh=await (api.load||data().edition)(Number(id));await saved([fresh]);
      notice(published?'Planning publié.':'Planning remis en brouillon.','success');return true;
    }finally{publishing=false;settings.onIdle?.();}
  }
  async function teamWizard(trigger,id){
    await ensure();if(teamTask||!editor.close({focus:false}))return;
    teamTask=window.TriplanProviderLinkControls.linkTeam(trigger,{
      load:()=>request(id,'team'),
      add:async(person,role,context)=>{
        if(person.busy?.length&&!await window.TriplanConfirm.ask({title:'Déplacer cet accompagnateur ?',note:person.name+' sera retiré de : '+person.busy.map(row=>row.label).join(', ')+'.',confirmLabel:'Déplacer',cancelLabel:'Annuler'}))return false;
        const result=await request(id,'team','save',{action:'add',user:person.id,role,confirmed:true,editionIds:(person.busy||[]).map(row=>row.id),version:context.version});
        await saved(result.editions||[]);const fresh=await request(id,'team');return fresh.teamOptions||[];
      }
    });
    try{await teamTask;}finally{teamTask=null;settings.onIdle?.();}
  }
  async function refreshPricing(host,record){
    const section=host.querySelector('[data-edition-block="pricing"]'),read=api.settingsContext||data()?.settingsContext;
    if(!section||!read||!record.canEdit||record.trashed||pricingEdit?.id===Number(record.id))return;
    const current=()=>host.isConnected&&api.get(Number(record.id))===record&&pricingEdit?.id!==Number(record.id);
    let pending=pricingReads.get(record);
    if(!pending){pending=Promise.resolve().then(()=>read(Number(record.id)));pricingReads.set(record,pending);}
    section.setAttribute('aria-busy','true');
    try{
      const context=await pending;if(!current())return;
      section.querySelectorAll('[data-workspace-price]').forEach(node=>{
        const price=context.pricing?.[node.dataset.workspacePrice];if(!price)return;
        const number=price.override?price.value:price.inherited;
        node.textContent=number!==null&&number!==undefined&&Number.isFinite(Number(number))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(number))+' MAD':'—';
        const origin=section.querySelector('[data-workspace-price-origin="'+node.dataset.workspacePrice+'"]');if(origin)origin.textContent=price.override?'Personnalisé':'Hérité';
      });
      section.querySelector('[data-workspace-pricing-error]')?.remove();
    }catch(error){
      pricingReads.delete(record);if(!current())return;
      let state=section.querySelector('[data-workspace-pricing-error]');
      if(!state){state=document.createElement('div');state.dataset.workspacePricingError='';state.className='edition-section-error';section.append(state);}
      const message=document.createElement('span');message.setAttribute('role','alert');message.textContent=error.message||'Tarifs indisponibles.';
      const retry=document.createElement('button');retry.className='button compact';retry.type='button';retry.textContent='Réessayer';retry.onclick=()=>refreshPricing(host,record);state.replaceChildren(message,retry);
    }finally{if(current())section.removeAttribute('aria-busy');}
  }
  async function editPricing(id){
    id=Number(id);const record=api.get(id),workspace=document.querySelector('[data-edition-workspace="'+id+'"]'),host=workspace?.querySelector('[data-edition-pricing-content]');
    const canEdit=()=>api.get(id)?.canEdit===true&&!api.get(id)?.trashed&&(api.canEdit?.(id)??true);
    if(pricingEdit){pricingEdit.host.querySelector('input,button')?.focus();return false;}
    if(!host||!canEdit()||editor?.hasPending())return false;
    const section=host.closest('[data-edition-block]'),pen=section.querySelector('[data-action="edition-pricing"]'),original=[...host.childNodes],controller=new AbortController();
    const state={id,host,dirty:false,busy:false,loading:false,closed:false,uncertain:false,blocked:false,context:null,sync:()=>{},close:finish};pricingEdit=state;
    const toolbar=document.createElement('span');toolbar.className='workspace-edit-actions';toolbar.innerHTML='<button type="submit" form="edition-pricing-'+id+'" class="icon-button" data-pricing-save aria-label="Enregistrer la réservation et les tarifs" title="Enregistrer" disabled><i class="fa-solid fa-check" aria-hidden="true"></i></button><button type="button" class="icon-button" data-pricing-cancel aria-label="Annuler la modification des tarifs" title="Annuler"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>';
    if(pen){pen.hidden=true;pen.before(toolbar);}else section.querySelector('.card-heading').append(toolbar);
    toolbar.querySelector('[data-pricing-cancel]').onclick=()=>finish();
    host.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));
    function finish({focus=true}={}){
      if(state.busy)return false;
      state.closed=true;controller.abort();window.PrototypeControls?.release?.(host);host.replaceChildren(...original);section.removeAttribute('aria-busy');
      pricingEdit=null;toolbar.remove();if(pen){pen.hidden=false;pen.disabled=!canEdit();if(focus&&pen.isConnected)pen.focus({preventScroll:true});}
      settings.onIdle?.();return true;
    }
    function show(context){
      state.context=context;state.dirty=false;state.uncertain=false;state.blocked=false;
      const overrides=Object.fromEntries(Object.keys(priceLabels).map(name=>[name,context.pricing[name].override]));
      const options=context.customOptions||[],optionOverrides=Object.fromEntries(options.map(option=>[option.slug,option.overridden===true]));
      let paymentMode=context.payment_config_mode;
      const paymentInitial=context.paymentEffective,paymentInherited=context.paymentInherited;
      const reset=(name,label)=>'<button type="button" class="icon-button edition-inherit-reset" data-inherit-reset="'+esc(name)+'" aria-label="Hériter de la destination : '+esc(label)+'" title="Hériter de la destination">'+ '<i class="fa-solid fa-rotate-left" aria-hidden="true"></i></button>';
      const prices=Object.entries(priceLabels).map(([name,label])=>{const value=context.pricing[name],effective=value.override?value.value:value.inherited;return '<div class="edition-inline-field" data-pricing-field="'+name+'"><label class="field"><span>'+label+' <span class="edition-value-origin" data-price-origin="'+name+'"></span></span><span class="edition-amount-input"><input type="number" name="'+name+'" aria-label="'+label+' en MAD" min="0" step="'+(name==='advance'?'1':'0.01')+'" inputmode="decimal" value="'+esc(effective??'')+'"><span aria-hidden="true">MAD</span></span></label>'+reset(name,label)+'</div>';}).join('');
      const payment='<div class="field-grid edition-inline-payment" data-resize-group><div class="edition-payment-heading"><span>Moyens de paiement <span class="edition-value-origin" data-payment-origin></span></span>'+reset('payment','moyens de paiement')+'</div><fieldset aria-label="Moyens de paiement" data-payment-methods>'+['online','transfer'].map(value=>'<label class="edition-setting-check"><input class="crm-checkbox" type="checkbox" name="payment_methods" value="'+value+'" '+(paymentInitial.methods.includes(value)?'checked':'')+'><span>'+({online:'En ligne',transfer:'Virement bancaire'}[value])+'</span></label>').join('')+'</fieldset><label class="field" data-transfer-mode>Virement<select name="bank_transfer_mode"><option value="instant"'+(paymentInitial.bank_transfer_mode==='instant'?' selected':'')+'>Instantané avec justificatif</option><option value="manual_followup"'+(paymentInitial.bank_transfer_mode==='manual_followup'?' selected':'')+'>Suivi commercial</option></select></label></div>';
      const custom=options.map((option,index)=>'<div class="edition-inline-field edition-inline-option" data-custom-option="'+esc(option.slug)+'"><label class="field"><span>'+esc(option.label||option.slug)+' <span class="edition-value-origin" data-option-origin></span></span><textarea name="option_'+index+'" rows="2" aria-label="'+esc(option.label||option.slug)+' — une valeur par ligne">'+esc((option.values||[]).join('\n'))+'</textarea></label>'+reset('option:'+option.slug,option.label||option.slug)+'</div>').join('');
      window.PrototypeControls?.release?.(host);
      host.innerHTML='<form id="edition-pricing-'+id+'" class="edition-inline-pricing"><div class="field-grid edition-inline-prices" data-resize-group>'+prices+'</div>'+payment+custom+'<p role="alert" data-pricing-error hidden></p><p class="edition-section-state" data-pricing-readonly hidden>Modification indisponible. Votre brouillon est conservé.</p><div class="edition-inline-actions"><button type="button" class="button" data-pricing-reload hidden>Relire les valeurs enregistrées</button></div></form>';
      const form=host.querySelector('form'),error=host.querySelector('[data-pricing-error]'),reload=host.querySelector('[data-pricing-reload]');
      const payload=()=>({pricing:Object.fromEntries(Object.keys(priceLabels).map(name=>[name,{override:overrides[name],value:overrides[name]?Number(form.elements.namedItem(name).value):null}])),payment_config_mode:paymentMode,payment_methods:[...form.querySelectorAll('[name="payment_methods"]:checked')].map(node=>node.value),bank_transfer_mode:form.elements.bank_transfer_mode.value,custom_option_values:Object.fromEntries(options.map((option,index)=>[option.slug,optionOverrides[option.slug]?form.elements.namedItem('option_'+index).value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean):[]]))});
      const baseline=JSON.stringify(payload());
      function sync(){
        if(state.closed)return;
        const locked=state.busy||state.uncertain||state.blocked||!canEdit();
        form.querySelectorAll('input,select,textarea,button').forEach(node=>node.disabled=locked);
        toolbar.querySelector('[data-pricing-cancel]').disabled=state.busy;reload.disabled=state.busy;
        toolbar.querySelector('[data-pricing-save]').disabled=locked||!state.dirty;
        form.querySelector('[data-pricing-readonly]').hidden=canEdit()||state.busy;
        form.querySelector('[data-payment-origin]').textContent=paymentMode==='override'?'Personnalisé':'Hérité';
        form.querySelector('[data-inherit-reset="payment"]').hidden=paymentMode!=='override';
        form.querySelector('[data-transfer-mode]').hidden=!form.querySelector('[name="payment_methods"][value="transfer"]').checked;
        for(const name of Object.keys(priceLabels)){form.querySelector('[data-price-origin="'+name+'"]').textContent=overrides[name]?'Personnalisé':'Hérité';form.elements.namedItem(name).required=overrides[name];form.querySelector('[data-inherit-reset="'+name+'"]').hidden=!overrides[name];}
        options.forEach(option=>{const node=[...form.querySelectorAll('[data-custom-option]')].find(node=>node.dataset.customOption===option.slug);node.querySelector('[data-option-origin]').textContent=optionOverrides[option.slug]?'Personnalisé':'Hérité';node.querySelector('[data-inherit-reset]').hidden=!optionOverrides[option.slug];});
        section.setAttribute('aria-busy',String(state.busy));window.PrototypeControls?.enhance(host);
      }
      state.sync=sync;
      const changed=event=>{const name=event.target.name;if(Object.hasOwn(overrides,name))overrides[name]=true;if(['payment_methods','bank_transfer_mode'].includes(name))paymentMode='override';const option=event.target.closest('[data-custom-option]');if(option)optionOverrides[option.dataset.customOption]=true;state.dirty=JSON.stringify(payload())!==baseline;sync();};
      form.addEventListener('input',changed);form.addEventListener('change',changed);
      form.querySelectorAll('[data-inherit-reset]').forEach(button=>button.onclick=()=>{if(button.disabled)return;const name=button.dataset.inheritReset;if(Object.hasOwn(overrides,name)){overrides[name]=false;form.elements.namedItem(name).value=context.pricing[name].inherited??'';}else if(name==='payment'){paymentMode='inherit';form.querySelectorAll('[name="payment_methods"]').forEach(input=>input.checked=paymentInherited.methods.includes(input.value));form.elements.bank_transfer_mode.value=paymentInherited.bank_transfer_mode;}else{const slug=name.slice(7),index=options.findIndex(option=>option.slug===slug);optionOverrides[slug]=false;form.elements.namedItem('option_'+index).value=(options[index].inheritedValues||[]).join('\n');}state.dirty=JSON.stringify(payload())!==baseline;sync();});
      reload.onclick=async()=>{if(state.busy)return;if(state.dirty&&!await api.confirm('Relire les tarifs ?','Votre brouillon sera remplacé par les valeurs enregistrées.'))return;state.busy=true;sync();try{await api.reconcile?.(id);if(!canEdit())throw Error('Reprenez la main avant de modifier.');await read();}catch(failure){error.hidden=false;error.textContent=failure.message;}finally{state.busy=false;state.sync();}};
      form.onsubmit=async event=>{
        event.preventDefault();if(state.busy||state.uncertain||state.blocked||!canEdit()||!state.dirty||!form.reportValidity())return;
        const patch=payload();if(!patch.payment_methods.length){error.hidden=false;error.textContent='Sélectionnez au moins un moyen de paiement.';form.querySelector('[name="payment_methods"]')?.focus();return;}state.busy=true;sync();error.hidden=true;let accepted=false;
        try{
          if(!api.guardedAction)throw Error('La protection de cette édition est indisponible.');
          const result=await api.guardedAction(id,claims=>(api.saveSettings||data().saveSettings)(id,patch,{version:context.version,claims}));accepted=true;
          await saved(result?.editions||[]);state.dirty=false;pricingReads.delete(record);state.busy=false;finish();notice('Réservation et tarifs enregistrés.','success');
        }catch(failure){state.uncertain=accepted||!!(failure.saved||failure.uncertain);state.blocked=state.uncertain||[401,403,409].includes(failure.status);error.hidden=false;error.textContent=state.uncertain?'Le résultat n’est pas confirmé. Relisez les valeurs enregistrées avant tout nouvel envoi.':failure.message;reload.hidden=false;}
        finally{state.busy=false;if(!state.closed)sync();}
      };
      sync();form.querySelector('input:not(:disabled)')?.focus({preventScroll:true});
    }
    async function read(){
      if(state.loading||state.closed)return;
      state.loading=true;section.setAttribute('aria-busy','true');
      if(!host.querySelector('form'))host.innerHTML='<div class="edition-settings-loading" role="status"><span class="sr-only">Chargement des tarifs…</span><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div>';
      try{const context=await (api.settingsContext||data().settingsContext)(id,{signal:controller.signal});if(state.closed)return;if(!context.version||Object.keys(priceLabels).some(name=>typeof context.pricing?.[name]?.override!=='boolean'))throw Error('Les tarifs de cette édition sont incomplets. Réessayez.');if(!['inherit','override'].includes(context.payment_config_mode)||[context.paymentInherited,context.paymentEffective].some(value=>!Array.isArray(value?.methods)||!value.methods.length||value.methods.some(method=>!['online','transfer'].includes(method))||!['instant','manual_followup'].includes(value.bank_transfer_mode)))throw Error('Les moyens de paiement sont incomplets. Réessayez.');show(context);}
      catch(failure){if(state.closed)return;if(host.querySelector('form'))throw failure;host.innerHTML='<p role="alert">'+esc(failure.message)+'</p><div class="edition-inline-actions"><button type="button" class="button" data-pricing-retry>Réessayer</button></div>';host.querySelector('[data-pricing-retry]').onclick=read;}
      finally{state.loading=false;if(!state.closed)section.setAttribute('aria-busy',String(state.busy));}
    }
    await read();return true;
  }
  function mount(adapter,options={}){
    if(pricingEdit||editor?.isEditing()||editor?.hasPending()||teamTask||publishing)throw Error('Terminez l’édition en cours.');
    editor?.destroy();listeners?.abort();editor=null;task=null;api=adapter;settings=options;listeners=new AbortController();
    document.querySelector('#app').addEventListener('click',event=>{
      const planning=event.target.closest('[data-edition-planning]');
      if(planning){event.preventDefault();event.stopImmediatePropagation();if(!planning.disabled)publish(Number(planning.dataset.editionPlanning)).catch(error=>notice(error.message));return;}
      const trigger=event.target.closest('[data-cell-edit]'),cell=trigger?.closest('[data-edition-cell="team"]');
      if(!cell||trigger.disabled)return;
      const id=Number(cell.dataset.editionId),record=api.get(id);if(!record?.canEdit||record.teamPlanning?.visible===false)return;
      event.preventDefault();event.stopImmediatePropagation();teamWizard(trigger,id).catch(error=>notice(error.message));
    },{capture:true,signal:listeners.signal});
  }
  async function enhance(root,record){
    const host=root.querySelector('[data-edition-workspace]');if(!host)return;
    try{
      const cells=await ensure();if(!host.isConnected||host.dataset.editionWorkspace!==String(record.id))return;
      const current=api.get(Number(record.id))||record;
      const fill=(node,html)=>{if(node&&!node.querySelector('[data-edition-id="'+Number(record.id)+'"]'))node.innerHTML=html;};
      host.querySelectorAll('[data-workspace-scalar]').forEach(node=>fill(node,cells.scalar(current,node.dataset.workspaceScalar)));
      fill(host.querySelector('[data-workspace-team]'),cells.team(current,{showPlanning:false}));
      host.querySelectorAll('[data-workspace-resource]').forEach(node=>fill(node,cells.resource(current,node.dataset.workspaceResource)));
      cells.repaint([Number(record.id)]);
      window.PrototypeControls?.enhance(host);
      await Promise.all([cells.preload(),refreshPricing(host,current)]);
    }catch(error){if(!host.isConnected)return;host.querySelectorAll('[data-workspace-team],[data-workspace-resource],[data-workspace-scalar]').forEach(node=>{node.replaceChildren();const message=document.createElement('span');message.textContent=error.message;message.setAttribute('role','alert');const retry=document.createElement('button');retry.type='button';retry.className='button compact';retry.textContent='Réessayer';retry.onclick=()=>enhance(root,record);node.append(message,retry);});}
  }
  const isEditing=()=>!!pricingEdit||!!teamTask||publishing||!!editor?.isEditing();
  const close=options=>{if(teamTask||publishing||editor?.hasPending())return false;if(pricingEdit&&!pricingEdit.close(options))return false;return editor?.close(options)??true;};
  window.addEventListener('beforeunload',event=>{if(pricingEdit&&(pricingEdit.dirty||pricingEdit.busy||pricingEdit.uncertain)){event.preventDefault();event.returnValue='';}});
  window.PrototypeEditionEditor={mount,ensure,enhance,request,publish,editPricing,sync:()=>pricingEdit?.sync(),close,isEditing,hasPending:()=>!!pricingEdit?.busy||publishing||!!editor?.hasPending(),hasDraft:()=>!!(pricingEdit?.dirty||pricingEdit?.uncertain)||!!teamTask||!!editor?.hasDraft(),destroy(){if(isEditing()||editor?.hasPending())return false;listeners?.abort();editor?.destroy();editor=null;task=null;return true;}};
})();
