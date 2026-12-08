/* Contacts module (#1117): the module's own contact record. Identity, phones and e-mail addresses (the channel card,
   contact-channels.js) and notes, each block edited in place and saved alone under the record's lease (the core
   record editor, kind contact). A trashed contact is read only. window.CrmNextContactRecord: render(record) and
   mount(placeholder, block, record, options) for the identity and notes blocks. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const date=value=>value?window.TriplanNextFormat?.numericDate?.(value)||value:'';
  const initials=name=>String(name||'').split(/\s+/).filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase()||'?';
  const genders=()=>[['',t('Non renseigné')],['M',t('Homme')],['F',t('Femme')]];
  const BLOCKS={
    identity:{fields:['firstName','lastName','statusSlug','genderCode','birthday','city','address'],title:()=>t('Identité'),label:()=>t('l’identité')},
    notes:{fields:['notes'],title:()=>t('Notes'),label:()=>t('les notes')},
  };
  const statusLabel=(record,statuses)=>statuses.find(([value])=>value===record.statusSlug)?.[1]||record.status||'';
  const input=(label,name,value,type='text',extra='')=>'<label class="field">'+esc(label)+'<input data-contact-field name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  const select=(label,name,value,choices)=>'<label class="field">'+esc(label)+'<select data-contact-field name="'+name+'" aria-label="'+esc(label)+'">'+choices.map(([choice,text])=>'<option value="'+esc(choice)+'"'+(String(choice)===String(value??'')?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
  const facts=items=>'<dl class="identity-read compact-facts workspace-facts">'+items.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value||'—')+'</dd></div>').join('')+'</dl>';
  function view(name,record,statuses){
    if(name==='notes')return record.notes?'<p class="crm-contact-notes">'+esc(record.notes)+'</p>':'<p class="crm-contact-notes is-empty">'+t('Aucune note.')+'</p>';
    return facts([[t('Prénom'),record.firstName],[t('Nom'),record.lastName],...(statuses.length?[[t('Statut'),statusLabel(record,statuses)]]:[]),[t('Genre'),genders().find(([code])=>code===record.genderCode)?.[1]],[t('Date de naissance'),date(record.birthday)],[t('Ville'),record.city],[t('Adresse'),record.address]]);
  }
  function form(name,draft,statuses){
    if(name==='notes')return '<label class="field">'+t('Notes')+'<textarea data-contact-field name="notes" rows="5" maxlength="5000">'+esc(draft.notes)+'</textarea></label>';
    return '<div class="field-grid" data-resize-group>'+input(t('Prénom'),'firstName',draft.firstName,'text','required maxlength="80" autocomplete="off"')+input(t('Nom'),'lastName',draft.lastName,'text','maxlength="80" autocomplete="off"')+
      (statuses.length?select(t('Statut'),'statusSlug',draft.statusSlug,statuses.map(([value,label])=>[value,label])):'')+select(t('Genre'),'genderCode',draft.genderCode,genders())+
      input(t('Date de naissance'),'birthday',draft.birthday,'date')+input(t('Ville'),'city',draft.city,'text','maxlength="80"')+input(t('Adresse'),'address',draft.address,'text','maxlength="200"')+'</div>';
  }
  function render(record){
    const subtitle=record.trashed?t('Dans la corbeille'):record.status;
    return '<div class="identity-top"><span class="avatar">'+esc(initials(record.name))+'</span><div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><span class="badge">'+t('Contact')+'</span></div><div class="subtitle">'+esc(subtitle||'')+'</div></div><div class="identity-actions"><span class="record-id">'+esc(t('N° {id}',{id:record.id}))+'<button class="copy-id" data-action="copy-id" aria-label="'+t('Copier le numéro')+'">'+icon('copy')+'</button></span></div></div>'+
      (record.trashed?'<div class="record-edit-state" data-state="locked" role="status"><span>'+t('Ce contact est dans la corbeille. Restaurez-le pour le modifier.')+'</span></div>':'')+
      '<div class="contact-grid"><div class="detail-column"><section class="card" data-contact-block="identity" data-contact-identity></section><section data-contact-channels data-contact-block="channels"></section></div><div class="detail-column"><section class="card" data-contact-block="notes" data-contact-notes></section></div></div>';
  }
  /** One block (identity or notes) of the open record. options: getSession(), statuses, notify, onSaved(fresh), onChange(). */
  function mount(host,name,initial,options){
    const spec=BLOCKS[name],statuses=options.statuses||[];
    let record=initial,editing=false,working=false,dead=false;
    const session=()=>options.getSession?.();
    const locked=()=>{const current=session();return !current||current.readOnly||working||record.trashed;};
    function syncLock(){
      const current=session(),button=host.querySelector('[data-block-edit]'),cancel=host.querySelector('[data-block-cancel]');
      if(button)button.disabled=locked()||!!current?.busy;
      if(cancel)cancel.disabled=working||!!current?.busy;
      host.querySelectorAll('[data-contact-field]').forEach(field=>{field.disabled=locked();});
    }
    function draw(){
      if(dead)return;
      const draft=session()?.draft||record,label=spec.label(),title=editing?t('Enregistrer {label}',{label}):t('Modifier {label}',{label});
      window.PrototypeControls?.release?.(host);
      host.innerHTML='<div class="card-heading"><h3>'+esc(spec.title())+'</h3><span class="workspace-edit-actions"><button type="button" class="icon-button" data-block-edit aria-pressed="'+editing+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+icon(editing?'check':'pen')+'</button>'+(editing?'<button type="button" class="icon-button" data-block-cancel aria-label="'+esc(t('Annuler la modification de {label}',{label}))+'" title="'+t('Annuler')+'">'+icon('xmark')+'</button>':'')+'</span></div>'+(editing?form(name,draft,statuses):view(name,draft,statuses));
      syncLock();window.PrototypeControls?.enhance?.(host);
    }
    function change(event){
      const field=event.target.closest?.('[data-contact-field]');if(!field||!editing)return;
      try{session()?.set(field.name,field.value);}catch(error){options.notify?.(error.message);}
      syncLock();options.onChange?.();
    }
    async function save(){
      const current=session();if(!current||locked())return;
      if(!current.dirty(spec.fields)){editing=false;draw();options.onChange?.();return;}
      if([...host.querySelectorAll('[data-contact-field]')].some(field=>!field.reportValidity()))return;
      working=true;syncLock();
      try{const fresh=await current.saveFields(spec.fields);editing=false;await options.onSaved?.(fresh);options.notify?.(t('Modifications enregistrées'));}
      catch(error){options.notify?.(error.message);}
      finally{working=false;draw();options.onChange?.();}
    }
    async function click(event){
      const button=event.target.closest('button');if(!button||!host.contains(button))return;
      if(button.hasAttribute('data-block-cancel')){session()?.cancelFields(spec.fields);editing=false;draw();options.onChange?.();return;}
      if(!button.hasAttribute('data-block-edit'))return;
      if(editing){await save();return;}
      if(locked())return;
      editing=true;draw();host.querySelector('[data-contact-field]')?.focus();options.onChange?.();
    }
    host.addEventListener('input',change);host.addEventListener('change',change);host.addEventListener('click',click);
    draw();
    return {
      sync(next){record=next;if(!editing)draw();else syncLock();},
      syncLock,hasDraft:()=>editing&&!!session()?.dirty(spec.fields),busy:()=>working,
      destroy(){dead=true;window.PrototypeControls?.release?.(host);host.removeEventListener('input',change);host.removeEventListener('change',change);host.removeEventListener('click',click);},
    };
  }
  window.CrmNextContactRecord={render,mount,blocks:Object.fromEntries(Object.entries(BLOCKS).map(([name,spec])=>[name,spec.fields]))};
})();
