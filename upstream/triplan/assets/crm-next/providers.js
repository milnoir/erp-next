/* Provider record (#645): every field the classic Prestataires dossier stores, scoped section editing (provider-editor.js)
   and the team comments thread. An accommodation also shows its room map (#1164, room-map.js). */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const titles={identity:'Informations générales',applicability:'Applicabilité',pricing:'Tarifs et facturation',rooms:'Plan des chambres',convention:'Convention',contacts:'Contacts liés',comments:'Commentaires de l’équipe'};
  // Only an accommodation has a room map.
  const blocks=record=>Object.keys(titles).filter(key=>key!=='rooms'||record.type==='hebergement');
  const icons={hebergement:'hotel',transport:'bus',activite:'person-running',restaurant:'utensils',guide:'person-hiking'};
  const formulas={fixed:'Prix fixe',product:'Par produit',conditional:'Conditionnel'};
  const company=[['legalName','Raison sociale'],['ice','ICE'],['rc','Registre de commerce'],['taxId','Identifiant fiscal'],['cnss','CNSS'],['bank','Banque'],['rib','RIB'],['address','Adresse']];
  const known=value=>value!==null&&value!==undefined&&value!=='';
  const shown=value=>known(value)?esc(value):'—';
  const number=value=>new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value));
  // Unset stays distinct from 0, as in the classic dossier (NA for a case price to enter).
  // Amounts show their cents as stored (« 6 000,50 »); whole amounts stay without decimals.
  const cents=value=>new Intl.NumberFormat('fr-MA',{minimumFractionDigits:Number.isInteger(Number(value))?0:2,maximumFractionDigits:2}).format(Number(value));
  const money=(value,unset='—')=>known(value)&&Number.isFinite(Number(value))?cents(value)+' MAD':unset;
  const safeUrl=value=>{try{const url=new URL(value,location.href);return value&&['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  const empty=text=>'<span class="destination-empty">'+esc(text)+'</span>';
  const definition=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>';
  const facts=rows=>'<dl class="identity-read workspace-facts">'+rows.map(([label,value])=>definition(label,value)).join('')+'</dl>';
  // Same rule as the destination and activity records: server rich text stays readable, never executable.
  function rich(value){
    const root=document.createElement('template');root.innerHTML=String(value||'');
    root.content.querySelectorAll('script,style,iframe,object,embed,svg,math,form,input,button,link,meta').forEach(node=>node.remove());
    root.content.querySelectorAll('*').forEach(node=>{for(const attribute of [...node.attributes])if(!['href','src','alt','title','width','height'].includes(attribute.name))node.removeAttribute(attribute.name);
      if(node.hasAttribute('href')){const url=safeUrl(node.getAttribute('href'));if(url){node.setAttribute('href',url);node.setAttribute('rel','noopener noreferrer');node.setAttribute('target','_blank');}else node.removeAttribute('href');}
      if(node.tagName==='IMG'){const url=safeUrl(node.getAttribute('src'));if(url){node.src=url;node.loading='lazy';}else node.remove();}
    });return root.innerHTML;
  }
  const score=value=>value?.value==null?'Pas encore évalué':number(value.value)+' / 10 · '+value.editions+' édition'+(value.editions>1?'s':'');
  const mail=value=>value?'<a href="mailto:'+esc(value)+'">'+esc(value)+'</a>':'—';
  const tel=value=>value?'<a href="tel:'+esc(String(value).replace(/[^+\d]/g,''))+'">'+esc(value)+'</a>':'—';
  const size=bytes=>bytes>=1048576?number(bytes/1048576)+' Mo':bytes>=1024?number(Math.round(bytes/1024))+' Ko':bytes+' o';
  function grouped(products){
    const groups=new Map();products.forEach(row=>{const group=row.group||'Autre';if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row.name||row.id);});
    return '<div class="provider-product-groups">'+[...groups].map(([group,names])=>'<div><h4>'+esc(group)+' <span class="count">'+names.length+'</span></h4><ul class="destination-read-list">'+names.map(name=>'<li>'+esc(name)+'</li>').join('')+'</ul></div>').join('')+'</div>';
  }
  function applicability(record){
    const rules=record.applicability,rows=[];
    rows.push(['Produits',rules.mode==='all'?'Applicable partout, y compris les futurs produits':rules.targets.length?rules.targets.length+' produit'+(rules.targets.length>1?'s':'')+' sélectionné'+(rules.targets.length>1?'s':''):empty('Aucun produit sélectionné')]);
    const list=rules.mode==='all'?(rules.exclusions.length?'<h4 class="provider-subtitle">Sauf</h4>'+grouped(rules.exclusions):''):(rules.targets.length?grouped(rules.targets):'');
    return facts(rows)+list;
  }
  function pricing(record){
    const value=record.pricing,unit=value.perPerson?'MAD par personne':'MAD pour la prestation',rows=[];
    if(record.type==='transport')rows.push(['Capacités disponibles',value.capacities.length?value.capacities.map(item=>esc(number(item))+' places').join(' · '):empty('Aucune capacité renseignée')]);
    if(record.type==='hebergement')rows.push(['Capacité maximale',known(value.maxCapacity)?esc(number(value.maxCapacity))+' places':'Non renseignée']);
    rows.push(['Facturation',record.invoice?'Fournit des factures':'Pas de facture']);
    rows.push(['Formule',esc(formulas[value.type]||formulas.fixed)],['Unité',esc(unit)]);
    if(value.type==='fixed')rows.push(['Prix fixe',money(value.fixed)]);
    if(value.type==='conditional'){rows.push(['Prix par défaut',money(value.default)]);if(value.perPerson)rows.push(['Prix approximatif par personne',money(value.approximate)]);}
    let tables='';
    if(value.type==='conditional')tables+=value.conditions.length?'<div class="destination-table-scroll" tabindex="0" role="region" aria-label="Conditions tarifaires"><table><thead><tr><th>Condition</th><th>Prix</th></tr></thead><tbody>'+value.conditions.map(row=>'<tr><td class="provider-condition">'+esc(row.condition)+'</td><td>'+money(row.price)+'</td></tr>').join('')+'</tbody></table></div>':empty('Aucune condition');
    if(value.type==='product'){
      // As in the classic dossier, a transporteur prices destinations per capacity (table below) and other products once.
      const transport=record.type==='transport',rows=transport?value.products.filter(row=>!String(row.id).startsWith('destination:')):value.products;
      tables+=rows.length?(transport?'<h4 class="provider-subtitle">Tarifs par produit</h4>':'')+'<div class="destination-table-scroll" tabindex="0" role="region" aria-label="Tarifs par produit"><table><thead><tr><th>Produit</th><th>Type</th><th>Prix</th></tr></thead><tbody>'+rows.map(row=>'<tr><td>'+esc(row.name)+'</td><td>'+esc(row.group)+'</td><td>'+money(row.price,'NA')+'</td></tr>').join('')+'</tbody></table></div>':transport?'':empty('Aucun tarif par produit');
    }
    if(record.type==='transport'){const cells=value.capacityPrices.flatMap(row=>row.prices.map(cell=>({...cell,name:row.name})));tables+=cells.length?'<h4 class="provider-subtitle">Tarifs par destination et capacité</h4><div class="destination-table-scroll" tabindex="0" role="region" aria-label="Tarifs par destination et capacité"><table><thead><tr><th>Destination</th><th>Capacité</th><th>Prix</th></tr></thead><tbody>'+cells.map(cell=>'<tr><td>'+esc(cell.name)+'</td><td>'+esc(number(cell.capacity))+' places</td><td>'+money(cell.price,'NA')+'</td></tr>').join('')+'</tbody></table></div>':'';}
    const coords=record.company.enabled?'<h4 class="provider-subtitle">Entreprise</h4>'+facts(company.map(([key,label])=>[label,key==='address'&&record.company[key]?'<span class="provider-multiline">'+esc(record.company[key])+'</span>':shown(record.company[key])])):'';
    return facts(rows)+tables+coords;
  }
  function convention(record){
    const files=record.files.length?'<ul class="provider-files">'+record.files.map(file=>{const url=safeUrl(file.url);return '<li>'+icon('paperclip')+(url?'<a href="'+esc(url)+'" download>'+esc(file.name)+'</a>':esc(file.name))+'<span>'+esc(size(file.size))+'</span></li>';}).join('')+'</ul>':empty('Aucune pièce jointe');
    return '<div class="destination-content-part"><h4>Conditions convenues</h4><div class="destination-rich-read">'+(record.convention?rich(record.convention):empty('Non renseignées'))+'</div></div><div class="destination-content-part"><h4>Pièces jointes</h4>'+files+'</div>';
  }
  function contacts(record){
    if(!record.contacts.length)return empty('Aucun contact lié');
    return '<div class="destination-table-scroll" tabindex="0" role="region" aria-label="Contacts liés"><table><thead><tr><th>Nom</th><th>Rôle</th><th>Téléphone</th><th>E-mail</th><th>Note chauffeur</th></tr></thead><tbody>'+record.contacts.map(row=>'<tr><td><button type="button" class="table-contact-link" data-provider-contact="'+row.id+'">'+esc(row.name||'Contact n° '+row.id)+'</button></td><td>'+shown(row.role)+'</td><td>'+tel(row.phone)+'</td><td>'+mail(row.email)+'</td><td>'+(row.driverScore.value==null?'—':esc(number(row.driverScore.value))+' / 10')+'</td></tr>').join('')+'</tbody></table></div>';
  }
  // Notes written before the comment thread stay readable, as in the classic dossier.
  const notes=record=>record.notes?'<section class="card destination-live-section provider-live-section provider-legacy-notes" data-provider-block="notes"><div class="card-heading"><h3>Notes existantes</h3></div><div class="destination-rich-read">'+rich(record.notes)+'</div></section>':'';
  function section(record,key){
    switch(key){
      case 'identity':return facts([['Nom',shown(record.name)],['Type',shown(record.typeLabel)],['Lieu',shown(record.city)],['E-mail',mail(record.email)],['Téléphone',tel(record.phone)],['Statut',record.active?'Actif':'Inactif'],['Note de l’équipe',esc(score(record.score))]]);
      case 'applicability':return applicability(record);
      case 'pricing':return pricing(record);
      case 'convention':return convention(record);
      case 'contacts':return contacts(record);
      case 'rooms':return window.TriplanRoomMap?window.TriplanRoomMap.render(record.rooms):empty('Plan des chambres indisponible. Rechargez la page.');
      default:return '';
    }
  }
  // Record fields each editable section shows: a draft conflicts only when its own fields changed.
  const sources={identity:['name','type','city','phone','email'],applicability:['applicability'],pricing:['pricing','company','invoice'],rooms:['rooms'],convention:['convention','files'],contacts:['contacts']};
  const editable=(record,key)=>record.canEdit===true&&!record.readOnly&&Boolean(sources[key]);
  function card(record,key){
    // The comments module renders its own card in this block (TriplanNextComments, classic prestataire thread).
    if(key==='comments')return '<section class="provider-comments" data-provider-block="comments" data-provider-section="comments" data-provider-comments data-comments-title="'+esc(titles.comments)+'"><p class="provider-comment-count">'+esc(record.commentsCount?record.commentsCount+' commentaire'+(record.commentsCount>1?'s':'')+'.':'Aucun commentaire.')+'</p></section>';
    const label=titles[key].toLowerCase(),edit=editable(record,key)?'<button type="button" class="icon-button" data-provider-edit="'+key+'" aria-label="Modifier '+esc(label)+'" title="Modifier '+esc(label)+'">'+icon('pen')+'</button>':'';
    return '<section class="card destination-live-section provider-live-section" data-provider-block="'+key+'" data-provider-section="'+key+'"><div class="card-heading"><h3>'+titles[key]+'</h3>'+edit+'</div><div data-provider-body>'+section(record,key)+'</div></section>';
  }
  function render(record){
    const overview='<div class="destination-stats workspace-overview" data-resize-group>'+[['Note de l’équipe',record.score.value==null?'—':number(record.score.value)+' / 10'],['Contacts',String(record.contacts.length)],['Commentaires',String(record.commentsCount)]].map(([label,value])=>'<div><span>'+label+'</span><strong'+(label==='Commentaires'?' data-provider-comment-total':'')+'>'+esc(value)+'</strong></div>').join('')+'</div>';
    const badges='<span class="badge">'+esc(record.typeLabel)+'</span>'+(record.active?'':'<span class="badge neutral">Inactif</span>');
    return '<div class="provider-workspace" data-provider-workspace="'+Number(record.id)+'"><section class="card destination-identity"><div class="identity-top"><span class="avatar">'+icon(icons[record.type]||'handshake')+'</span><div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2>'+badges+'</div></div><div class="identity-actions"><span class="record-id">N° '+Number(record.id)+'<button type="button" class="copy-id" data-record-copy-id="'+Number(record.id)+'" aria-label="Copier le numéro du prestataire">'+icon('copy')+'</button></span></div></div>'+overview+'</section><div class="destination-live-sections provider-details">'+blocks(record).map(key=>card(record,key)).join('')+notes(record)+'</div></div>';
  }
  function mount(host,initial,callbacks={}){
    let record=initial,writing=false,uncertain=false,disposed=false,comments=null,rooms=null;
    const drafts=new Map(),controller=new AbortController(),api=callbacks.data||window.TriplanNextProviders;
    const emit=()=>callbacks.onChange?.();
    const canEdit=()=>record.canEdit===true&&(callbacks.canEdit?callbacks.canEdit():!record.readOnly);
    const panel=key=>host.querySelector('[data-provider-section="'+key+'"]');
    const uploading=()=>[...drafts.values()].some(state=>state.editor?.busy?.()||[...panel(state.section)?.querySelectorAll('[data-wys-editor]')||[]].some(node=>window.TriplanRichEditor?.isUploading?.(node)));
    const busy=()=>writing||uploading()||[...drafts.values()].some(state=>state.loading)||Boolean(comments?.busy())||Boolean(rooms?.busy());
    const values=state=>state.editor?.values()||{};
    // The room map has its own version: a new comment on a room does not make the plan draft stale.
    const source=(next,key)=>JSON.stringify(key==='rooms'?next.rooms?.version??null:(sources[key]||[]).map(name=>next[name]??null));
    const formId=key=>'provider-'+Number(record.id)+'-'+key;
    const changedMessage='Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.';
    const lostMessage=()=>callbacks.getSession?.()?.error||'Reprenez la main avant de modifier ce prestataire.';
    // A background read or lease renewal briefly makes the session busy: only a settled session explains itself.
    const lost=()=>!canEdit()&&!callbacks.getSession?.()?.busy;
    const formMarkup=key=>'<form id="'+formId(key)+'" class="destination-edit-form provider-edit-form" data-rich-scope="prestataire"><div data-author-host></div><div class="record-edit-state" data-provider-error role="alert" hidden><span></span><button type="button" class="button compact" data-provider-retry hidden>Relire</button></div></form>';
    function toolbar(state){
      const heading=panel(state.section)?.querySelector('.card-heading');if(!heading||heading.querySelector('[data-provider-save]'))return;
      const edit=heading.querySelector('[data-provider-edit]'),wrap=document.createElement('span'),label=titles[state.section].toLowerCase();wrap.className='workspace-edit-actions';
      wrap.innerHTML='<button type="submit" form="'+formId(state.section)+'" class="icon-button" data-provider-save aria-label="Enregistrer '+esc(label)+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-provider-cancel aria-label="Annuler '+esc(label)+'" title="Annuler">'+icon('xmark')+'</button>';
      if(edit)edit.replaceWith(wrap);else heading.append(wrap);
    }
    function error(state,message,retry=false){const node=panel(state.section)?.querySelector('[data-provider-error]');if(node){node.hidden=false;node.querySelector('span').textContent=message;node.querySelector('[data-provider-retry]').hidden=!retry;}}
    function lock(){
      const pendingMedia=uploading();
      for(const state of drafts.values()){
        const element=panel(state.section),form=element?.querySelector('form');if(!element)continue;
        const editorBusy=Boolean(state.editor?.busy?.()),disabled=writing||state.loading||editorBusy||!canEdit()||uncertain||state.conflict;
        // A lost or unreadable record session keeps the draft and says why; « Relire » takes the record back.
        if(lost()&&!writing&&!state.loading&&!state.saving&&!uncertain&&!state.conflict){state.lost=true;error(state,lostMessage(),true);}
        else if(state.lost&&canEdit()){state.lost=false;if(!uncertain&&!state.conflict&&element.querySelector('[data-provider-error]'))element.querySelector('[data-provider-error]').hidden=true;}
        element.querySelector('[data-provider-save]')?.toggleAttribute('disabled',Boolean(disabled||pendingMedia));
        element.querySelector('[data-provider-cancel]')?.toggleAttribute('disabled',writing||state.loading||editorBusy);
        if(!form)continue;form.setAttribute('aria-busy',String(writing||state.loading||editorBusy));
        form.querySelectorAll('input,select,textarea,button').forEach(node=>{
          if(node.matches('[data-provider-retry]')){node.disabled=writing||state.loading;return;}
          // Only controls this lock disabled come back: editors keep their own states (« Déjà lié », inactive price fields).
          if(disabled){if(!node.disabled){node.disabled=true;node.dataset.providerLocked='';}}
          else if('providerLocked' in node.dataset){node.disabled=false;delete node.dataset.providerLocked;}
        });
        form.querySelectorAll('[data-wys-editor]').forEach(node=>node.contentEditable=String(!disabled));window.PrototypeControls?.enhance(form);
      }
      host.querySelectorAll('[data-provider-edit]').forEach(node=>{node.disabled=writing||uncertain||!canEdit();});
    }
    // Pricing follows the open applicability draft and the type being edited, as in the classic dossier.
    // A type change repaints it once; applicability changes always do.
    let pricedType=null;
    const draftType=()=>drafts.get('identity')?.editor?.root.querySelector('[name=type]')?.value||record.type;
    function refreshPricing(force){const editor=drafts.get('pricing')?.editor,type=draftType();if(!editor||!force&&type===pricedType)return;pricedType=type;editor.refresh?.();}
    function sync(next){
      record=next;
      for(const state of drafts.values()){
        if(state.version===record.version||state.loading||state.saving)continue;
        if(source(record,state.section)===state.source&&!state.conflict&&!uncertain)state.version=record.version;
        else{state.conflict=true;error(state,changedMessage,true);}
      }
      const template=document.createElement('template');template.innerHTML=render({...record,readOnly:!canEdit()});
      // The comments and room map blocks keep their live threads; notes and the room map appear or go with the record.
      for(const selector of ['.destination-identity',...Object.keys(titles).filter(key=>key!=='comments'&&key!=='rooms').map(key=>'[data-provider-block="'+key+'"]')]){
        const current=host.querySelector(selector),fresh=template.content.querySelector(selector),key=current?.dataset.providerBlock;
        if(!current||!fresh||drafts.has(key))continue;
        if(current.innerHTML===fresh.innerHTML)continue;
        const focused=current.contains(document.activeElement)?document.activeElement:null;current.replaceChildren(...fresh.childNodes);
        if(focused?.dataset.providerEdit)current.querySelector('[data-provider-edit]')?.focus({preventScroll:true});
      }
      const currentNotes=host.querySelector('[data-provider-block="notes"]'),freshNotes=template.content.querySelector('[data-provider-block="notes"]');
      if(currentNotes&&!freshNotes)currentNotes.remove();
      else if(freshNotes&&!currentNotes)host.querySelector('.provider-details')?.append(freshNotes);
      else if(currentNotes&&freshNotes&&currentNotes.innerHTML!==freshNotes.innerHTML)currentNotes.replaceChildren(...freshNotes.childNodes);
      const currentRooms=panel('rooms'),freshRooms=template.content.querySelector('[data-provider-block="rooms"]');
      if(freshRooms&&!currentRooms){host.querySelector('[data-provider-block="pricing"]')?.after(freshRooms);attachRooms();}
      else if(!freshRooms&&currentRooms&&!drafts.has('rooms')&&rooms?.destroy()!==false){rooms=null;currentRooms.remove();}
      else if(!drafts.has('rooms')){roomsPen();rooms?.update(record);}
      refreshPricing(false);total();lock();
    }
    function restore(key){
      const element=panel(key);if(!element)return;window.PrototypeControls?.release(element);
      const template=document.createElement('template');template.innerHTML=card({...record,readOnly:!canEdit()},key);
      element.replaceChildren(...template.content.firstElementChild.childNodes);element.querySelector('[data-provider-edit]')?.focus({preventScroll:true});
      if(key==='rooms')attachRooms();
    }
    function finish(state){state.editor?.destroy();drafts.delete(state.section);restore(state.section);if(state.section==='applicability'||state.section==='identity')refreshPricing(state.section==='applicability');lock();emit();}
    async function cancel(state){
      if(!state||writing||state.loading||state.editor?.busy?.()||[...panel(state.section).querySelectorAll('[data-wys-editor]')].some(node=>window.TriplanRichEditor?.isUploading?.(node)))return;
      if((JSON.stringify(values(state))!==JSON.stringify(state.original)||state.editor?.files?.().length)&&callbacks.confirm&&!await callbacks.confirm('Annuler les modifications ?','Seules les modifications de cette section seront perdues.'))return;
      if(!disposed&&drafts.get(state.section)===state)finish(state);
    }
    async function save(state,event){
      event?.preventDefault();if(!state||state.loading||writing||uncertain||state.conflict||uploading())return;
      if(!canEdit()){if(lost()){state.lost=true;error(state,lostMessage(),true);}return;}
      const form=panel(state.section).querySelector('form');state.editor?.validate?.();if(!form?.reportValidity())return;
      const next=values(state),files=state.editor?.files?.()||[],patch=Object.fromEntries(Object.entries(next).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(state.original[key])));
      if(!Object.keys(patch).length&&!files.length){finish(state);return;}
      if(!callbacks.guardedAction){error(state,'La protection du prestataire est indisponible. Réessayez.');return;}
      writing=true;state.saving=true;lock();emit();let accepted=false;
      try{
        const fresh=await callbacks.guardedAction(record.id,claims=>api.saveSection(record.id,state.section,patch,{version:state.version,claims,files}));accepted=true;await callbacks.onSaved?.(fresh);
        if(!disposed){record={...fresh,readOnly:false};finish(state);sync(record);callbacks.notify?.('Prestataire enregistré.','success');}
      }catch(failure){if(!disposed){uncertain=accepted||failure.saved||failure.uncertain||false;state.conflict=failure.status===409;error(state,failure.message||'Enregistrement impossible. Votre brouillon est conservé.',uncertain||state.conflict);}}
      finally{writing=false;state.saving=false;if(!disposed){lock();emit();}}
    }
    async function retry(state){
      if(writing)return;writing=true;lock();emit();
      try{
        if(!callbacks.reconcile)throw Error('Rouvrez le prestataire pour vérifier son état avant de réessayer.');
        await callbacks.reconcile(record.id);const fresh=await api.provider(record.id);record={...fresh,readOnly:false};uncertain=false;
        for(const draft of drafts.values()){
          if(source(record,draft.section)!==draft.source){draft.conflict=true;error(draft,changedMessage,true);}
          else{draft.version=record.version;draft.conflict=false;panel(draft.section).querySelector('[data-provider-error]').hidden=true;}
        }
        sync(record);
      }catch(failure){if(state)error(state,failure.message,true);uncertain=true;}finally{writing=false;lock();emit();}
    }
    function startSection(key){
      if(!sources[key]||drafts.has(key)||!editable({...record,readOnly:!canEdit()},key)||writing||uncertain)return;
      // The plan editor replaces the read view, with the room thread open in it.
      if(key==='rooms'&&rooms){if(rooms.busy()||rooms.hasDraft()||rooms.destroy()===false){callbacks.notify?.('Publiez ou annulez le commentaire en cours avant de modifier le plan.');return;}rooms=null;}
      const state={section:key,version:record.version,source:source(record,key),original:{},loading:true,conflict:false};drafts.set(key,state);toolbar(state);
      const element=panel(key);element.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));element.querySelector('[data-provider-body]').innerHTML=formMarkup(key);
      try{
        if(!window.TriplanProviderEditor)throw Error('Éditeur indisponible. Rechargez la page.');
        state.editor=window.TriplanProviderEditor.create(key,record,{changed:()=>{if(key==='applicability'||key==='identity')refreshPricing(key==='applicability');emit();},busy:()=>{if(!disposed){lock();emit();}},error:message=>error(state,message),confirm:callbacks.confirm,
          searchContacts:term=>api.searchContacts(term),catalog:()=>api.catalog(),type:draftType,
          // Pricing lists the products of the applicability draft when both sections are open, as the classic dossier does.
          applicability:()=>drafts.get('applicability')?.editor?.values().applicability||record.edit?.applicability});
        element.querySelector('[data-author-host]').append(state.editor.root);if(key==='pricing')pricedType=draftType();state.original=structuredClone(values(state));
        window.PrototypeControls?.enhance(element);window.TriplanRichEditor?.init(element);element.querySelector('input:not([type=hidden]):not([type=file]),select,textarea:not([hidden]),[contenteditable=true]')?.focus({preventScroll:true});
      }catch(failure){error(state,failure.message);state.conflict=true;}
      finally{state.loading=false;lock();emit();}
    }
    // Team comments: the classic prestataire thread, mounted once in this persistent workspace.
    function total(){const node=host.querySelector('[data-provider-comment-total]');if(node&&comments?.loaded)node.textContent=String(comments.count);}
    function attachComments(){
      const element=host.querySelector('[data-provider-comments]');if(!element||comments||!window.TriplanNextComments)return;
      try{comments=window.TriplanNextComments.mount(element,record,{kind:'provider',notify:callbacks.notify,confirm:callbacks.confirm,onChange:()=>{if(!disposed){total();emit();}}});}
      catch(failure){element.querySelector('.provider-comment-count')?.replaceChildren(document.createTextNode(failure.message));}
    }
    // The room map block is not redrawn on a sync (its thread stays open): only its pen follows the edit rights.
    function roomsPen(){
      const heading=panel('rooms')?.querySelector('.card-heading'),pen=heading?.querySelector('[data-provider-edit="rooms"]'),allowed=editable({...record,readOnly:!canEdit()},'rooms');
      if(!heading||allowed===Boolean(pen))return;
      if(pen){pen.remove();return;}
      const template=document.createElement('template');template.innerHTML=card({...record,readOnly:false},'rooms');heading.querySelector('h3')?.after(template.content.querySelector('[data-provider-edit]'));
    }
    // Room map read view: each group or room opens its description and team thread.
    function attachRooms(){
      const element=panel('rooms');if(!element||rooms||drafts.has('rooms')||!window.TriplanRoomMap)return;
      rooms=window.TriplanRoomMap.view(element,record,{notify:callbacks.notify,confirm:callbacks.confirm,onChange:()=>{if(!disposed)emit();}});
    }
    host.addEventListener('click',event=>{
      const control=event.target.closest('[data-provider-edit],[data-provider-cancel],[data-provider-retry]');if(!control||control.disabled)return;
      event.preventDefault();const key=control.closest('[data-provider-section]')?.dataset.providerSection,state=drafts.get(key);
      // The applicability editor is a table: its shared table engine loads first when no directory table did.
      if(control.hasAttribute('data-provider-edit')){const edit=control.dataset.providerEdit;if(edit==='applicability'&&!window.TriplanAdminDatatableFramework&&window.PrototypeCollectionTable?.dependencies)void window.PrototypeCollectionTable.dependencies().then(()=>{if(!disposed)startSection(edit);},failure=>callbacks.notify?.(failure.message));else startSection(edit);}
      else if(control.hasAttribute('data-provider-cancel'))void cancel(state);
      else void retry(state);
    },{signal:controller.signal});
    host.addEventListener('submit',event=>void save(drafts.get(event.target.closest('[data-provider-section]')?.dataset.providerSection),event),{signal:controller.signal});
    attachComments();attachRooms();lock();
    return {sync,hasDraft:()=>drafts.size>0||Boolean(comments?.hasDraft())||Boolean(rooms?.hasDraft()),busy,refresh:()=>Promise.all([comments?.refresh(),rooms?.refresh()]),
      resume(){for(const state of drafts.values())window.TriplanRichEditor?.init(panel(state.section));host.querySelectorAll('[data-provider-comments],[data-room-comments]').forEach(thread=>window.TriplanRichEditor?.init(thread));lock();},
      destroy(){if(busy())return false;disposed=true;drafts.forEach(state=>state.editor?.destroy());comments?.destroy();rooms?.destroy();controller.abort();return true;}};
  }
  window.PrototypeProviders={render,mount,rich,titles,sections:Object.keys(titles)};
})();
