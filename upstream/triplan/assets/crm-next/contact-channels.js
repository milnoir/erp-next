/* Contacts module (#1117): a contact's labeled phones and e-mail addresses in a record card. The contact's own card
   edits them in the open record's session (options.getSession); options.readOnly() locks it (a trashed contact).
   A linked card (options.linked) shows the contact of another record (record.contactId): it opens that contact's own
   session through options.api and also edits its identity; the application may add a picker that links another
   contact (options.linked.link). See docs/crm-next-core.md. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const copy=value=>JSON.parse(JSON.stringify(value));
  let sequence=0;
  const countries=window.TriplanNextConfig?.phoneCountries||[];
  function field(label,key,value,type='text',extra='') {
    return '<label class="field">'+esc(label)+'<input data-contact-identity="'+key+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  }
  function rowView(row,type) {
    const phone=type==='phones',value=phone?[row.country_code,row.number].filter(Boolean).join(' '):row.email,selected=phone?row.whatsapp:row.primary;
    return '<div class="contact-channel"><dt><span class="contact-channel-label"><span class="contact-channel-symbol">'+(selected&&phone?'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>':icon(phone?'phone':'envelope'))+'</span>'+esc(row.label||(phone?t('Téléphone'):t('Email')))+'</span>'+(selected?'<span class="contact-channel-primary">'+(phone?'WhatsApp':t('Principal'))+'</span>':'')+'</dt><dd><span class="contact-channel-value">'+esc(value)+'</span><button type="button" class="icon-button" data-copy="'+esc(value)+'" aria-label="'+(phone?t('Copier le numéro'):t('Copier l’email'))+'">'+icon('copy')+'</button></dd></div>';
  }
  function rowsView(record) {
    const phones=record.contactPhones||[],emails=record.contactEmails||[];
    return '<dl class="identity-read workspace-facts contact-channels-read">'+(phones.length?phones.map(row=>rowView(row,'phones')).join(''):'<div class="contact-channel"><dt>'+t('Téléphone')+'</dt><dd>—</dd></div>')+(emails.length?emails.map(row=>rowView(row,'emails')).join(''):'<div class="contact-channel"><dt>'+t('Email')+'</dt><dd>—</dd></div>')+'</dl>';
  }
  function identityView(record) {
    const gender='gender-indicator--'+(record.genderCode==='F'?'female':record.genderCode==='M'?'male':'unknown');
    return '<dl class="identity-read workspace-facts contact-quick-summary">'+[[t('Prénom'),record.firstName],[t('Nom'),record.lastName],[t('Date de naissance'),record.birthday?window.TriplanNextFormat.date(record.birthday):''],[t('Genre'),record.gender,gender]].map(([label,value,css])=>'<div><dt>'+label+'</dt><dd'+(css?' class="'+css+'"':'')+'>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';
  }
  function rowsEdit(rows,type,uid) {
    const phone=type==='phones',heading=phone?t('Téléphones'):t('Emails'),selection=phone?'whatsapp':'primary';
    return '<fieldset class="contact-channel-group"><legend>'+heading+'<span class="channel-selection-hint">'+(phone?'<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp':t('Principal'))+'</span></legend><div class="contact-channel-rows">'+rows.map((row,index)=>{
      const n=index+1,prefix=heading+' '+n,options=countries.some(item=>item.code===row.country_code)?countries:[{code:row.country_code,country:''},...countries];
      return '<div class="contact-channel-edit" data-channel-type="'+type+'" data-channel-id="'+esc(row.id)+'"><label class="contact-channel-select" title="'+(phone?t('Utiliser pour WhatsApp'):t('Utiliser pour les emails'))+'"><input type="radio" name="'+uid+'-'+type+'" data-channel-field="'+selection+'" '+(row[selection]?'checked':'')+' aria-label="'+(phone?t('Numéro WhatsApp {n}',{n}):t('Email principal {n}',{n}))+'"><span class="sr-only">'+(phone?'WhatsApp':t('Principal'))+'</span></label><div class="contact-channel-inputs"><label class="field channel-label"><span class="sr-only">'+t('Libellé {row}',{row:prefix})+'</span><input data-channel-field="label" value="'+esc(row.label)+'" maxlength="80" placeholder="'+t('Libellé (personnel, travail…)')+'" aria-label="'+t('Libellé {row}',{row:prefix})+'"></label>'+(phone?'<div class="contact-phone-pair"><label class="field"><span class="sr-only">'+t('Indicatif {row}',{row:prefix})+'</span><select data-channel-field="country_code" aria-label="'+t('Indicatif {row}',{row:prefix})+'">'+options.map(item=>'<option value="'+esc(item.code)+'"'+(item.code===row.country_code?' selected':'')+'>'+esc([item.country,item.code].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label><label class="field"><span class="sr-only">'+t('Numéro {n}',{n})+'</span><input type="tel" data-channel-field="number" value="'+esc(row.number)+'" autocomplete="tel-national" inputmode="tel" required maxlength="24" pattern="[0-9 \\(\\)\\-]{9,24}" aria-label="'+t('Numéro {n}',{n})+'" placeholder="6 00 00 00 00"></label></div>':'<label class="field"><span class="sr-only">'+t('Email {n}',{n})+'</span><input type="email" data-channel-field="email" value="'+esc(row.email)+'" autocomplete="email" required aria-label="'+t('Email {n}',{n})+'" placeholder="'+t('nom@exemple.ma')+'"></label>')+'</div><button type="button" class="icon-button channel-remove" data-contact-remove="'+esc(row.id)+'" aria-label="'+t('Supprimer {row}',{row:prefix})+'">'+icon('minus')+'</button></div>';
    }).join('')+'</div><button type="button" class="text-button contact-channel-add" data-contact-add="'+type+'" '+(rows.length>=20?'disabled':'')+'>'+icon('plus')+' '+(phone?t('Ajouter un numéro'):t('Ajouter un email'))+'</button></fieldset>';
  }
  function validate(record) {
    for(const [key,selected] of [['contactPhones','whatsapp'],['contactEmails','primary']]) {
      const rows=record[key]||[],phone=key==='contactPhones';
      if(rows.length&&rows.filter(row=>row[selected]===true).length!==1)throw Error(phone?t('Sélectionnez le numéro WhatsApp.'):t('Sélectionnez l’email principal.'));
      if(rows.length>20)throw Error(phone?t('Vous pouvez enregistrer au maximum 20 numéros.'):t('Vous pouvez enregistrer au maximum 20 emails.'));
      const values=new Set();
      for(const row of rows){
        const value=phone?row.country_code+String(row.number||'').replace(/[\s()-]/g,'').replace(/^0(?=\d{9}$)/,''):String(row.email||'').trim().toLowerCase();
        if(phone&&(!/^\+[1-9]\d{0,3}$/.test(row.country_code)||!/^\d{9,10}$/.test(String(row.number||'').replace(/[\s()-]/g,''))))throw Error(t('Saisissez un numéro de 9 à 10 chiffres et son indicatif.'));
        if(!phone&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error(t('Saisissez un email valide.'));
        if(values.has(value))throw Error(phone?t('Ce numéro figure déjà dans le contact.'):t('Cet email figure déjà dans le contact.'));
        values.add(value);
      }
    }
    return true;
  }
  function mount(host,initial,options={}) {
    const linked=!!options.linked,api=options.api,uid='channels-'+(++sequence);
    let record=initial,session=linked?null:options.getSession?.(),editing=false,loading=false,working=false,dead=false,generation=0,failure='',shown='';
    const get=()=>session?.draft;
    const locked=()=>!session||session.readOnly||loading||working||!!options.readOnly?.()||(linked&&!(options.canEditContact||options.canEdit)?.());
    const linkLocked=()=>locked()||(linked&&!options.canEdit?.());
    const scope=linked?['firstName','lastName','birthday','genderCode','contactPhones','contactEmails']:['contactPhones','contactEmails'];
    // What the open editor shows: a record re-render redraws it only when that changed (a cancel, an error), so a
    // button pressed while the focused field blurs keeps its node and its click.
    const snapshot=()=>JSON.stringify([scope.map(name=>get()?.[name]??null),session?.error||'']);
    const editLabel=()=>editing?(linked?t('Enregistrer le contact lié'):t('Enregistrer les coordonnées')):(linked?t('Modifier le contact lié'):t('Modifier les coordonnées'));
    host.classList.add('card','contact-channels-card');
    host.innerHTML='<div class="card-heading"><h3>'+(linked?t('Contact lié'):t('Contact'))+'</h3><div class="contact-block-actions workspace-edit-actions">'+(linked&&options.linked.link?'<button type="button" class="icon-button" data-contact-link aria-label="'+t('Changer le contact lié')+'">'+icon('link')+'</button>':'')+(linked&&options.openContact?'<button type="button" class="icon-button" data-contact-open aria-label="'+t('Ouvrir le contact')+'">'+icon('arrow-up-right-from-square')+'</button>':'')+'<button type="button" class="icon-button" data-contact-edit aria-label="'+editLabel()+'" aria-pressed="false">'+icon('pen')+'</button><button type="button" class="icon-button" data-contact-cancel hidden aria-label="'+t('Annuler la modification du contact')+'" title="'+t('Annuler')+'">'+icon('xmark')+'</button></div></div><div class="contact-editor-body"></div>';
    const body=host.querySelector('.contact-editor-body');
    function syncLock() {
      host.querySelectorAll('input,select,[data-contact-edit],[data-contact-add],[data-contact-remove],[data-contact-save],[data-contact-link]').forEach(input=>{input.disabled=locked()||(input.hasAttribute('data-contact-add')&&(get()?.[input.dataset.contactAdd==='phones'?'contactPhones':'contactEmails']||[]).length>=20);});
      const link=host.querySelector('[data-contact-link]');if(link)link.disabled=linkLocked();
      const cancel=host.querySelector('[data-contact-cancel]');if(cancel){cancel.disabled=loading||working||session?.busy;cancel.hidden=!editing;}
      const edit=host.querySelector('[data-contact-edit]'),label=editLabel();
      // Redraw the icon only when it changes. A field's change event fires on the mousedown that moves focus to ✓ and
      // runs this function: a new icon would detach the pressed node, and the browser would then drop the click (#1300).
      const glyph=editing?'check':'pen';edit.setAttribute('aria-pressed',String(editing));edit.setAttribute('aria-label',label);if(!edit.querySelector(':scope > .fa-'+glyph))edit.innerHTML=icon(glyph);edit.title=label;
      const save=host.querySelector('[data-contact-save]');if(save)save.disabled=locked()||!session?.dirty();
      if(body.children.length)window.PrototypeControls?.enhance?.(body);
    }
    function render() {
      if(dead)return;
      const draft=get();window.PrototypeControls?.release?.(body);
      if(loading||!draft){shown='';body.innerHTML='<div class="contact-channels-skeleton" role="status" aria-label="'+t('Chargement du contact')+'"><span></span><span></span><span></span></div>'+(failure?'<p class="contact-inline-error" role="status">'+esc(failure)+'</p><button type="button" class="button" data-contact-recover>'+t('Réessayer')+'</button>':'');syncLock();return;}
      const identity=linked?(editing?'<div class="field-grid contact-quick-identity" data-resize-group>'+field(t('Prénom'),'firstName',draft.firstName,'text','required maxlength="80" autocomplete="given-name"')+field(t('Nom'),'lastName',draft.lastName,'text','maxlength="80" autocomplete="family-name"')+field(t('Date de naissance'),'birthday',draft.birthday,'date','data-calendar')+'<label class="field">'+t('Genre')+'<select data-contact-identity="genderCode"><option value="">'+t('Non renseigné')+'</option><option value="M"'+(draft.genderCode==='M'?' selected':'')+'>'+t('Homme')+'</option><option value="F"'+(draft.genderCode==='F'?' selected':'')+'>'+t('Femme')+'</option></select></label></div>':identityView(draft)):'';
      const labels={contactPhones:t('Téléphones'),contactEmails:t('Emails'),firstName:t('Prénom'),lastName:t('Nom'),birthday:t('Date de naissance'),genderCode:t('Genre')};
      body.innerHTML=identity+(editing?'<div class="contact-channel-editor" data-resize-group>'+rowsEdit(draft.contactPhones||[],'phones',uid)+rowsEdit(draft.contactEmails||[],'emails',uid)+'</div>':rowsView(draft))+'<div class="contact-inline-status" role="status">'+esc(failure||session.error||'')+'</div>'+(linked&&session.readOnly&&!working?'<button type="button" class="button" data-contact-recover>'+t('Reprendre le contact')+'</button>':'')+(linked&&session.conflicts?.length?'<div class="contact-inline-conflicts">'+session.conflicts.map(conflict=>'<div><span>'+esc(labels[conflict.field]||conflict.field)+'</span><button type="button" data-contact-resolve="'+esc(conflict.field)+'" data-choice="server">'+t('Garder la version enregistrée')+'</button><button type="button" data-contact-resolve="'+esc(conflict.field)+'" data-choice="local">'+t('Garder mon brouillon')+'</button></div>').join('')+'</div>':'');
      shown=snapshot();syncLock();window.PrototypeControls?.enhance?.(body);
    }
    async function connect(id) {
      const ticket=++generation;loading=true;failure='';render();
      const previous=session;session=null;if(previous)await previous.release();
      try {
        const contact=await api.contact(id);if(dead||ticket!==generation)return;
        session=window.TriplanNextEditor.create('contact',contact,api,{onChange:(_value,reason)=>{if(dead)return;if(reason==='field'||reason==='ownership')syncLock();else if(!body.contains(document.activeElement)||reason!=='background')render();options.onChange?.();}});
        await session.load();
      }catch(error){if(ticket===generation)failure=error.message;}
      finally{if(ticket===generation){loading=false;render();options.onChange?.();}}
    }
    function change(event) {
      const input=event.target;if(!input.matches('[data-channel-field],[data-contact-identity]')||locked())return;
      try {
        if(input.dataset.contactIdentity){session.set(input.dataset.contactIdentity,input.value);shown=snapshot();syncLock();return;}
        const row=input.closest('[data-channel-type]'),key=row.dataset.channelType==='phones'?'contactPhones':'contactEmails',name=input.dataset.channelField,rows=copy(get()[key]||[]);
        for(const item of rows)if(name==='whatsapp'||name==='primary')item[name]=item.id===row.dataset.channelId;else if(item.id===row.dataset.channelId)item[name]=input.value;
        session.set(key,rows);shown=snapshot();syncLock();
      }catch(error){options.notify?.(error.message);}
    }
    async function save() {
      if(locked())return;
      if([...body.querySelectorAll('input,select')].some(input=>!input.reportValidity()))return;
      try{validate(get());working=true;syncLock();const fresh=await session.saveFields(scope);editing=false;failure='';await options.onContactSaved?.(fresh);options.notify?.(t('Contact enregistré'));}
      catch(error){failure=error.message;}
      finally{working=false;render();options.onChange?.();}
    }
    // The application's work on the linked contact (options.linked.link): the card stays busy and shows its error.
    async function run(action) {
      working=true;syncLock();
      try{await action();}
      catch(error){failure=error.message;options.notify?.(error.message);}
      finally{working=false;render();options.onChange?.();}
    }
    function link() {
      if(linkLocked())return;
      if(session.dirty()){options.notify?.(t('Enregistrez ou annulez les modifications du contact.'));return;}
      options.linked.link({record:()=>record,locked:linkLocked,dirty:()=>!!session?.dirty(),dead:()=>dead,run});
    }
    async function click(event) {
      const button=event.target.closest('button');if(!button||!host.contains(button))return;
      try {
        if(button.hasAttribute('data-contact-open')){options.openContact?.(Number(record.contactId));return;}
        if(button.hasAttribute('data-contact-recover')){if(session){loading=true;await session.load();loading=false;render();}else await connect(Number(record.contactId));return;}
        if(button.hasAttribute('data-contact-resolve')){session.resolve(button.dataset.contactResolve,button.dataset.choice);render();return;}
        if(button.hasAttribute('data-contact-save')){await save();return;}
        if(button.hasAttribute('data-contact-cancel')){editing=false;session.cancelFields(scope);failure='';render();return;}
        if(button.hasAttribute('data-contact-link')){link();return;}
        if(locked())return;
        if(button.hasAttribute('data-contact-edit')){
          if(editing){if(session.dirty(scope)){await save();return;}if([...body.querySelectorAll('input,select')].some(input=>!input.reportValidity()))return;validate(get());}
          editing=!editing;render();if(editing){host.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));body.querySelector('input:not([type="radio"])')?.focus({preventScroll:true});}return;
        }
        if(button.hasAttribute('data-contact-add')){
          const phone=button.dataset.contactAdd==='phones',key=phone?'contactPhones':'contactEmails',rows=copy(get()[key]||[]);if(rows.length>=20)return;
          rows.push(phone?{id:crypto.randomUUID(),label:'',country_code:countries[0]?.code||'',number:'',whatsapp:rows.length===0}:{id:crypto.randomUUID(),label:'',email:'',primary:rows.length===0});session.set(key,rows);render();body.querySelector('[data-channel-id="'+rows.at(-1).id+'"] input[data-channel-field="label"]')?.focus();return;
        }
        if(button.hasAttribute('data-contact-remove')){
          const phone=button.closest('[data-channel-type]').dataset.channelType==='phones',key=phone?'contactPhones':'contactEmails',selector=phone?'whatsapp':'primary',rows=copy(get()[key]||[]).filter(row=>row.id!==button.dataset.contactRemove);
          if(rows.length&&!rows.some(row=>row[selector]))rows[0][selector]=true;session.set(key,rows);render();body.querySelector('[data-contact-add="'+(phone?'phones':'emails')+'"]')?.focus();
        }
      }catch(error){loading=false;failure=error.message;render();options.notify?.(error.message);}
    }
    host.addEventListener('input',change);host.addEventListener('change',change);host.addEventListener('click',click);
    if(linked)void connect(Number(initial.contactId));else render();
    return {
      sync(next){record=next;if(!linked)session=options.getSession?.();if(linked&&session&&Number(next.contactId)!==Number(session.record.id)){editing=false;void connect(Number(next.contactId));return;}if(!loading&&(!editing||!linked&&snapshot()!==shown))render();else syncLock();},
      syncLock,hasDraft:()=>linked&&!!session?.dirty(),busy:()=>loading||working||!!(linked&&session?.busy),
      validate:()=>{if(!session)return true;validate(get());return true;},
      refresh:async()=>{if(linked&&session&&!session.busy&&!working&&!body.contains(document.activeElement))await session.refresh();},
      destroy(){dead=true;++generation;window.PrototypeControls?.release?.(body);host.removeEventListener('input',change);host.removeEventListener('change',change);host.removeEventListener('click',click);if(linked)void session?.release();},
    };
  }
  window.CrmNextContactChannels={mount,validate,rowsView};
})();
