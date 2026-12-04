/* Activity record (#643): every saved activity field, scoped section editing (activity-editor.js) and provider applicability. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const titles={identity:'Identité',offer:'Tarification',options:'Options',content:'Contenu',program:'Programme',faq:'Questions fréquentes',seo:'Référencement',providers:'Prestataires applicables'};
  const modes={per_person:'Par personne',forfait:'Forfait (prix fixe)',custom_unit:'Unité personnalisée'};
  const statuses={publish:'Publiée',draft:'Brouillon',pending:'En attente',private:'Privée',trash:'Corbeille'};
  const known=value=>value!==null&&value!==undefined&&value!=='';
  const shown=value=>known(value)?esc(value):'—';
  const money=value=>known(value)&&Number.isFinite(Number(value))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value))+' MAD':'—';
  const safeUrl=value=>{try{const url=new URL(value,location.href);return value&&['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  // Same rule as the destination record: keep server rich content readable, never executable.
  function rich(value){
    const root=document.createElement('template');root.innerHTML=String(value||'');
    root.content.querySelectorAll('script,style,iframe,object,embed,svg,math,form,input,button,link,meta').forEach(node=>node.remove());
    root.content.querySelectorAll('*').forEach(node=>{for(const attribute of [...node.attributes])if(!['href','src','alt','title','width','height'].includes(attribute.name))node.removeAttribute(attribute.name);
      if(node.hasAttribute('href')){const url=safeUrl(node.getAttribute('href'));if(url){node.setAttribute('href',url);node.setAttribute('rel','noopener noreferrer');node.setAttribute('target','_blank');}else node.removeAttribute('href');}
      if(node.tagName==='IMG'){const url=safeUrl(node.getAttribute('src'));if(url){node.src=url;node.loading='lazy';}else node.remove();}
    });return root.innerHTML;
  }
  const definition=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>';
  const facts=rows=>'<dl class="identity-read workspace-facts">'+rows.map(([label,value])=>definition(label,value)).join('')+'</dl>';
  const list=values=>Array.isArray(values)&&values.length?'<ul class="destination-read-list">'+values.map(value=>'<li>'+esc(value)+'</li>').join('')+'</ul>':'<span class="destination-empty">Aucun élément</span>';
  const empty=text=>'<span class="destination-empty">'+esc(text)+'</span>';
  const image=(value,label)=>value&&safeUrl(value.url)?'<figure><img loading="lazy" decoding="async" src="'+esc(safeUrl(value.url))+'" alt="'+esc(label)+'"></figure>':empty('Aucune image');
  const richPart=(label,value)=>'<div class="destination-content-part"><h4>'+esc(label)+'</h4><div class="destination-rich-read">'+(value?rich(value):empty('Non renseigné'))+'</div></div>';
  const programPhoto=value=>'<a class="destination-program-photo" href="'+esc(safeUrl(value.url))+'" target="_blank" rel="noopener noreferrer" aria-label="Agrandir la photo"><img loading="lazy" decoding="async" src="'+esc(safeUrl(value.url))+'" alt="Photo du programme">'+icon('magnifying-glass-plus')+'</a>';
  function program(days){
    if(!days?.length)return empty('Aucun programme renseigné');
    return '<div class="destination-program-read">'+days.map((day,index)=>{
      const segments=(day.segments||[]).map(segment=>'<div class="destination-program-segment">'+(segment.activity?'<div class="destination-program-activity destination-rich-read">'+rich(segment.activity)+'</div>':'')+((segment.images||[]).some(value=>safeUrl(value?.url))?'<div class="destination-program-gallery">'+segment.images.filter(value=>safeUrl(value?.url)).map(programPhoto).join('')+'</div>':'')+'</div>').join('');
      return '<details class="destination-program-day" '+(index===0?'open':'')+'><summary><span>'+esc(day.title||'Jour '+(index+1))+'</span>'+icon('chevron-right')+'</summary><div class="destination-program-body">'+segments+'</div></details>';
    }).join('')+'</div>';
  }
  function section(record,key){
    switch(key){
      case 'identity':return facts([['Titre',shown(record.name)],['Titre court',shown(record.shortTitle)],['Adresse',shown(record.slug)],['Localisation',shown(record.location)],['Villes',list(record.departures)],['Types d’activité',list(record.types)],['Durée',shown(record.duration)],['Horaire',shown(record.time)],['Image principale',image(record.image,'Image principale')],['Affiche « Activité populaire »',image(record.popularImage,'Affiche activité populaire')],['Titre « populaire »',shown(record.popularTitle)]]);
      case 'offer':return facts([['Mode de prix',esc(modes[record.pricingMode]||modes.per_person)],...(record.pricingMode==='custom_unit'?[['Unité',shown(record.unitLabel)]]:[]),['Prix par défaut',money(record.price)],['Vendu par',shown(record.per)],['Réservations multiples',record.multiActivated?'Acceptées':'Non acceptées']]);
      case 'options':return record.options?.length?'<div class="destination-table-scroll activity-options-read" tabindex="0" role="region" aria-label="Options de l’activité"><table><thead><tr><th>Option</th><th>Prix</th><th>Description</th></tr></thead><tbody>'+record.options.map(row=>'<tr><td>'+shown(row.title)+'</td><td>'+money(row.price)+'</td><td class="activity-option-description"><div class="destination-rich-read">'+(row.description?rich(row.description):'—')+'</div></td></tr>').join('')+'</tbody></table></div>':empty('Aucune option : le prix par défaut s’applique.');
      case 'content':return richPart('Description',record.description)+'<dl class="identity-read workspace-facts destination-practical-facts">'+[['Points forts',record.highlights],['Inclus',record.included],['Exclus',record.excluded]].map(([label,values])=>definition(label,list(values))).join('')+'</dl>';
      case 'program':return program(record.days);
      case 'faq':return record.qna?.length?record.qna.map(row=>'<details class="destination-program-day"><summary>'+esc(row.question||'Question')+'</summary><div class="destination-rich-read">'+rich(row.answer)+'</div></details>').join(''):empty('Aucune question');
      case 'seo':{const seo=record.seo||{},og=safeUrl(seo.ogImage),canonical=safeUrl(seo.canonical);return facts([['Titre SEO',shown(seo.title)],['Méta description',shown(seo.description)],['Image de partage',og?'<a href="'+esc(og)+'" target="_blank" rel="noopener noreferrer">'+esc(og)+'</a>':'—'],['URL canonique',canonical?'<a href="'+esc(canonical)+'" target="_blank" rel="noopener noreferrer">'+esc(canonical)+'</a>':'—'],['Moteurs de recherche',seo.noindex?'Exclue (noindex)':'Indexée']]);}
      case 'providers':return record.providers?.length?'<div class="destination-table-scroll" tabindex="0" role="region" aria-label="Prestataires applicables"><table><thead><tr><th>Prestataire</th><th>Type</th><th>Applicabilité</th></tr></thead><tbody>'+record.providers.map(row=>'<tr><td>'+esc(row.name)+'</td><td>'+esc(row.group)+'</td><td>'+(row.mode==='all'?'Toutes les activités':'Cette activité')+'</td></tr>').join('')+'</tbody></table></div>':empty('Aucun prestataire applicable');
      default:return '';
    }
  }
  // Record fields each section shows: a draft conflicts only when its own fields changed.
  const sources={identity:['name','shortTitle','location','departures','types','duration','time','image','popularImage','popularTitle'],offer:['pricingMode','unitLabel','price','per','multiActivated'],options:['options'],content:['description','highlights','included','excluded'],program:['days'],faq:['qna'],seo:['seo']};
  const editable=(record,key)=>record.canEdit===true&&!record.readOnly&&(key==='seo'?record.canEditSeo===true:Boolean(sources[key]||key==='providers'));
  function card(record,key){
    const label=titles[key].toLowerCase(),edit=editable(record,key)?'<button type="button" class="icon-button" '+(key==='providers'?'data-activity-providers':'data-activity-edit="'+key+'"')+' aria-label="Modifier '+esc(label)+'" title="Modifier '+esc(label)+'">'+icon('pen')+'</button>':'';
    return '<section class="card destination-live-section activity-live-section" data-activity-block="'+key+'" data-activity-section="'+key+'"><div class="card-heading"><h3>'+titles[key]+'</h3>'+edit+'</div><div data-activity-body>'+section(record,key)+'</div></section>';
  }
  function render(record){
    const status=statuses[record.status]||record.status||'Statut non renseigné',url=safeUrl(record.publicUrl);
    const publicLink=url&&record.status!=='trash'?'<a class="icon-button" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="Page publique de l’activité (nouvel onglet)" title="Page publique">'+icon('arrow-up-right-from-square')+'</a>':'';
    const overview='<div class="destination-stats workspace-overview" data-resize-group>'+[['Prix par défaut (MAD)',known(record.price)&&Number.isFinite(Number(record.price))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(record.price)):'—'],['Options',String(record.options?.length||0)],['Prestataires',String(record.providers?.length||0)]].map(([label,value])=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div>';
    return '<div class="activity-workspace" data-activity-workspace="'+Number(record.id)+'" data-rich-record-id="'+Number(record.id)+'"><section class="card destination-identity"><div class="identity-top"><span class="avatar">'+icon('person-hiking')+'</span><div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><span class="badge">'+esc(status)+'</span></div></div><div class="identity-actions">'+publicLink+'<span class="record-id">N° '+Number(record.id)+'<button type="button" class="copy-id" data-record-copy-id="'+Number(record.id)+'" aria-label="Copier le numéro de l’activité">'+icon('copy')+'</button></span></div></div>'+overview+'</section><div class="destination-live-sections activity-details">'+Object.keys(titles).map(key=>card(record,key)).join('')+'</div></div>';
  }
  function mount(host,initial,callbacks={}){
    let record=initial,writing=false,uncertain=false,disposed=false,providers=null;
    const drafts=new Map(),controller=new AbortController(),api=callbacks.data||window.TriplanNextActivities;
    const emit=()=>callbacks.onChange?.();
    const canEdit=()=>record.canEdit===true&&(callbacks.canEdit?callbacks.canEdit():!record.readOnly);
    const panel=key=>host.querySelector('[data-activity-section="'+key+'"]');
    const lostMessage=()=>callbacks.getSession?.()?.error||'Reprenez la main avant de modifier cette activité.';
    // A background read or lease renewal briefly makes the session busy: only a settled session explains itself.
    const lost=()=>!canEdit()&&!callbacks.getSession?.()?.busy;
    const uploading=()=>[...drafts.values()].some(state=>state.editor?.busy?.()||[...panel(state.section)?.querySelectorAll('[data-wys-editor]')||[]].some(node=>window.TriplanRichEditor?.isUploading?.(node)));
    const busy=()=>writing||uploading()||[...drafts.values()].some(state=>state.loading)||Boolean(providers?.pending||providers?.loading);
    const values=state=>state.editor?.values()||{};
    const source=(next,key)=>JSON.stringify((sources[key]||[]).map(name=>next[name]??null));
    const formId=key=>'activity-'+Number(record.id)+'-'+key;
    const changedMessage='Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.';
    const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
    const formMarkup=key=>'<form id="'+formId(key)+'" class="destination-edit-form activity-edit-form" data-rich-scope="activity"><div data-author-host></div><div class="record-edit-state" data-activity-error role="alert" hidden><span></span><button type="button" class="button compact" data-activity-retry hidden>Relire</button></div></form>';
    function toolbar(state){
      const heading=panel(state.section)?.querySelector('.card-heading');if(!heading||heading.querySelector('[data-activity-save]'))return;
      const edit=heading.querySelector('[data-activity-edit]'),wrap=document.createElement('span'),label=titles[state.section].toLowerCase();wrap.className='workspace-edit-actions';
      wrap.innerHTML='<button type="submit" form="'+formId(state.section)+'" class="icon-button" data-activity-save aria-label="Enregistrer '+esc(label)+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-activity-cancel aria-label="Annuler '+esc(label)+'" title="Annuler">'+icon('xmark')+'</button>';
      if(edit)edit.replaceWith(wrap);else heading.append(wrap);
    }
    function error(state,message,retry=false){const node=panel(state.section)?.querySelector('[data-activity-error]');if(node){node.hidden=false;node.querySelector('span').textContent=message;node.querySelector('[data-activity-retry]').hidden=!retry;}}
    function lock(){
      const pendingMedia=uploading();
      for(const state of drafts.values()){
        const element=panel(state.section),form=element?.querySelector('form');if(!element)continue;
        const editorBusy=Boolean(state.editor?.busy?.()),disabled=writing||state.loading||editorBusy||!canEdit()||uncertain||state.conflict;
        if(lost()&&!writing&&!state.loading&&!state.saving&&!uncertain&&!state.conflict){state.lost=true;error(state,lostMessage(),true);}
        else if(state.lost&&canEdit()){state.lost=false;const node=element.querySelector('[data-activity-error]');if(node&&!uncertain&&!state.conflict)node.hidden=true;}
        element.querySelector('[data-activity-save]')?.toggleAttribute('disabled',Boolean(disabled||pendingMedia));
        element.querySelector('[data-activity-cancel]')?.toggleAttribute('disabled',writing||state.loading||editorBusy);
        if(!form)continue;form.setAttribute('aria-busy',String(writing||state.loading||editorBusy));
        form.querySelectorAll('input,select,textarea,button').forEach(node=>{node.disabled=node.matches('[data-activity-retry]')?writing||state.loading:Boolean(disabled);});
        form.querySelectorAll('[data-wys-editor]').forEach(node=>node.contentEditable=String(!disabled));window.PrototypeControls?.enhance(form);
      }
      if(providers){const off=!canEdit()||uncertain||writing;panel('providers')?.querySelectorAll('[data-provider-id]').forEach(node=>{node.disabled=off||Boolean(providers.rows.find(row=>String(row.id)===node.dataset.providerId)?.busy);});}
      host.querySelectorAll('[data-activity-edit],[data-activity-providers]').forEach(node=>{node.disabled=writing||uncertain||!canEdit();});
    }
    function sync(next){
      record=next;
      for(const state of drafts.values()){
        if(state.version===record.version||state.loading||state.saving)continue;
        if(source(record,state.section)===state.source&&!state.conflict&&!uncertain)state.version=record.version;
        else{state.conflict=true;error(state,changedMessage,true);}
      }
      const template=document.createElement('template');template.innerHTML=render({...record,readOnly:!canEdit()});
      for(const selector of ['.destination-identity',...Object.keys(titles).map(key=>'[data-activity-block="'+key+'"]')]){
        const current=host.querySelector(selector),fresh=template.content.querySelector(selector),key=current?.dataset.activityBlock;
        if(!current||!fresh||drafts.has(key)||key==='providers'&&providers)continue;
        const open=[...current.querySelectorAll('details')];fresh.querySelectorAll('details').forEach((node,index)=>{if(open[index])node.open=open[index].open;});
        if(current.innerHTML===fresh.innerHTML)continue;
        const focused=current.contains(document.activeElement)?document.activeElement:null;current.replaceChildren(...fresh.childNodes);
        if(focused?.dataset.activityEdit)current.querySelector('[data-activity-edit]')?.focus({preventScroll:true});
      }
      lock();
    }
    function restore(key){
      const element=panel(key);if(!element)return;window.PrototypeControls?.release(element);
      const template=document.createElement('template');template.innerHTML=card({...record,readOnly:!canEdit()},key);
      element.replaceChildren(...template.content.firstElementChild.childNodes);element.querySelector('[data-activity-edit],[data-activity-providers]')?.focus({preventScroll:true});
    }
    function finish(state){state.editor?.destroy();drafts.delete(state.section);restore(state.section);lock();emit();}
    async function cancel(state){
      if(!state||writing||state.loading||state.editor?.busy?.()||[...panel(state.section).querySelectorAll('[data-wys-editor]')].some(node=>window.TriplanRichEditor?.isUploading?.(node)))return;
      if(JSON.stringify(values(state))!==JSON.stringify(state.original)&&callbacks.confirm&&!await callbacks.confirm('Annuler les modifications ?','Seules les modifications de cette section seront perdues.'))return;
      if(!disposed&&drafts.get(state.section)===state)finish(state);
    }
    async function save(state,event){
      event?.preventDefault();if(!state||state.loading||writing||uncertain||state.conflict||uploading())return;
      if(!canEdit()){if(lost()){state.lost=true;error(state,lostMessage(),true);}return;}
      const form=panel(state.section).querySelector('form');if(!form?.reportValidity())return;
      const next=values(state),patch=Object.fromEntries(Object.entries(next).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(state.original[key])));
      if(!Object.keys(patch).length){finish(state);return;}
      if(!callbacks.guardedAction){error(state,'La protection de l’activité est indisponible. Réessayez.');return;}
      writing=true;state.saving=true;lock();emit();let accepted=false;
      try{
        const fresh=await callbacks.guardedAction(record.id,claims=>api.saveSection(record.id,state.section,patch,{version:state.version,claims}));accepted=true;await callbacks.onSaved?.(fresh);
        if(!disposed){record={...fresh,readOnly:false};finish(state);sync(record);callbacks.notify?.('Activité enregistrée.','success');}
      }catch(failure){if(!disposed){uncertain=accepted||failure.saved||failure.uncertain||false;state.conflict=failure.status===409;error(state,failure.message||'Enregistrement impossible. Votre brouillon est conservé.',uncertain||state.conflict);}}
      finally{writing=false;state.saving=false;if(!disposed){lock();emit();}}
    }
    async function retry(state){
      if(writing)return;writing=true;lock();emit();
      try{
        if(!callbacks.reconcile)throw Error('Rouvrez l’activité pour vérifier son état avant de réessayer.');
        await callbacks.reconcile(record.id);const fresh=await api.activity(record.id);record={...fresh,readOnly:false};uncertain=false;
        for(const draft of drafts.values()){
          if(source(record,draft.section)!==draft.source){draft.conflict=true;error(draft,changedMessage,true);}
          else{draft.version=record.version;draft.conflict=false;panel(draft.section).querySelector('[data-activity-error]').hidden=true;}
        }
        sync(record);
      }catch(failure){if(state)error(state,failure.message,true);uncertain=true;}finally{writing=false;lock();emit();}
    }
    function startSection(key){
      if(!sources[key]||drafts.has(key)||!editable({...record,readOnly:!canEdit()},key)||writing||uncertain)return;
      const state={section:key,version:record.version,source:source(record,key),original:{},loading:true,conflict:false};drafts.set(key,state);toolbar(state);
      const element=panel(key);element.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));element.querySelector('[data-activity-body]').innerHTML=formMarkup(key);
      try{
        if(!window.TriplanActivityEditor)throw Error('Éditeur indisponible. Rechargez la page.');
        state.editor=window.TriplanActivityEditor.create(key,record,{changed:emit,busy:()=>{if(!disposed){lock();emit();}},error:message=>error(state,message),confirm:callbacks.confirm});
        element.querySelector('[data-author-host]').append(state.editor.root);state.original=structuredClone(values(state));
        window.PrototypeControls?.enhance(element);window.TriplanRichEditor?.init(element);element.querySelector('input:not([type=hidden]),select,textarea:not([hidden]),[contenteditable=true]')?.focus({preventScroll:true});
      }catch(failure){error(state,failure.message);state.conflict=true;}
      finally{state.loading=false;lock();emit();}
    }
    // Applicability lives on each provider: every box is written at once, as in the classic editor.
    function paintProviders(){
      const element=panel('providers'),list=element?.querySelector('[data-provider-list]');if(!list)return;
      const focused=list.contains(document.activeElement)?document.activeElement.dataset.providerId:null,query=fold(providers.query);
      const rows=providers.rows.filter(row=>fold(row.name+' '+row.group).includes(query)),groups=[...new Set(rows.map(row=>row.group))];
      list.innerHTML=groups.length?groups.map(group=>'<fieldset><legend>'+esc(group)+'</legend>'+rows.filter(row=>row.group===group).map(row=>'<label class="activity-check activity-provider-row"><input class="crm-checkbox" type="checkbox" data-provider-id="'+Number(row.id)+'"'+(row.checked?' checked':'')+'><span><strong>'+esc(row.name)+'</strong><small>'+(row.active===false?'Inactif · ':'')+(row.mode==='all'?(row.checked?'Applicable partout':'Exception pour cette activité'):'Sélection de produits')+'</small></span></label>').join('')+'</fieldset>').join(''):'<span class="destination-empty">Aucun prestataire trouvé.</span>';
      element.querySelector('[data-provider-count]').textContent=providers.rows.filter(row=>row.checked).length+' applicable(s) sur '+providers.rows.length+'.';
      if(focused)list.querySelector('[data-provider-id="'+focused+'"]')?.focus();lock();
    }
    async function openProviders(){
      if(providers||!canEdit()||writing||uncertain)return;
      providers={rows:[],query:'',pending:0,loading:true,changed:false};const element=panel('providers');
      element.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));
      const done=document.createElement('span');done.className='workspace-edit-actions';done.innerHTML='<button type="button" class="icon-button" data-activity-providers-done aria-label="Terminer les prestataires applicables" title="Terminer">'+icon('check')+'</button>';
      element.querySelector('[data-activity-providers]')?.replaceWith(done);
      element.querySelector('[data-activity-body]').innerHTML='<div class="activity-providers-editor"><p class="field-hint">Chaque case est enregistrée immédiatement sur le prestataire. <span data-provider-count></span></p><label class="field"><span class="sr-only">Rechercher un prestataire</span><input type="search" data-provider-search placeholder="Rechercher un prestataire ou un type…"></label><div class="activity-provider-list" data-provider-list role="group" aria-label="Prestataires"><div class="destination-editor-loading" role="status">Chargement des prestataires…</div></div><p class="activity-provider-status" data-provider-status role="status" aria-live="polite"></p></div>';
      emit();
      try{providers.rows=await api.providers(record.id);if(!disposed&&providers){providers.loading=false;paintProviders();element.querySelector('[data-provider-search]')?.focus({preventScroll:true});}}
      catch(failure){if(!disposed&&providers){providers.loading=false;const status=element.querySelector('[data-provider-status]');status.setAttribute('role','alert');status.textContent=failure.message;element.querySelector('[data-provider-list]').replaceChildren();}}
      finally{if(!disposed){lock();emit();}}
    }
    async function toggleProvider(input){
      const row=providers?.rows.find(item=>String(item.id)===input.dataset.providerId),status=panel('providers').querySelector('[data-provider-status]');
      if(!row||row.busy||!canEdit()||uncertain){input.checked=Boolean(row?.checked);return;}
      const checked=input.checked;row.busy=true;providers.pending++;status.setAttribute('role','status');status.textContent='Enregistrement…';lock();emit();
      try{Object.assign(row,await api.setProvider(record.id,row,checked));providers.changed=true;status.textContent='Applicabilité enregistrée.';}
      catch(failure){status.setAttribute('role','alert');status.textContent=failure.message;}
      finally{row.busy=false;providers.pending--;if(!disposed){paintProviders();emit();}}
    }
    async function closeProviders(){
      if(!providers||providers.pending||providers.loading)return;
      const changed=providers.changed;providers=null;restore('providers');lock();emit();
      if(!changed)return;
      try{const fresh=await api.activity(record.id);if(disposed)return;await callbacks.onSaved?.(fresh);sync({...fresh,readOnly:false});}
      catch(failure){callbacks.notify?.('Prestataires enregistrés. Relisez l’activité pour voir la liste à jour : '+failure.message);}
    }
    host.addEventListener('click',event=>{
      const control=event.target.closest('[data-activity-edit],[data-activity-cancel],[data-activity-retry],[data-activity-providers],[data-activity-providers-done]');if(!control||control.disabled)return;
      event.preventDefault();const key=control.closest('[data-activity-section]')?.dataset.activitySection,state=drafts.get(key);
      if(control.hasAttribute('data-activity-edit'))startSection(control.dataset.activityEdit);
      else if(control.hasAttribute('data-activity-cancel'))void cancel(state);
      else if(control.hasAttribute('data-activity-retry'))void retry(state);
      else if(control.hasAttribute('data-activity-providers'))void openProviders();
      else void closeProviders();
    },{signal:controller.signal});
    host.addEventListener('change',event=>{if(event.target.matches('[data-provider-id]'))void toggleProvider(event.target);},{signal:controller.signal});
    host.addEventListener('input',event=>{if(event.target.matches('[data-provider-search]')&&providers){providers.query=event.target.value;paintProviders();}},{signal:controller.signal});
    host.addEventListener('submit',event=>void save(drafts.get(event.target.closest('[data-activity-section]')?.dataset.activitySection),event),{signal:controller.signal});lock();
    return {sync,hasDraft:()=>drafts.size>0,busy,resume(){for(const state of drafts.values())window.TriplanRichEditor?.init(panel(state.section));lock();},destroy(){if(busy())return false;disposed=true;drafts.forEach(state=>state.editor?.destroy());controller.abort();return true;}};
  }
  window.PrototypeActivities={render,mount,rich,sections:Object.keys(titles),titles};
})();
