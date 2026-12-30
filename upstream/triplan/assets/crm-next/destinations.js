/* Destination workspace: real content, scoped inline editing and shared controls. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const titles={identity:'Identité',offer:'Offre et tarifs',classification:'Classement',logistics:'Départs et activités',content:'Contenu',program:'Programme',lists:'Informations pratiques',faq:'Questions fréquentes',videos:'Vidéos d’avis clients',providers:'Prestataires',field:'Terrain',editions:'Éditions',form:'Formulaire de réservation'};
  const fields={identity:{name:'Titre',shortTitle:'Titre court',weekendTitle:'Titre week-end',color:'Couleur',accommodation:'Hébergement',pension:'Pension',imageId:'Image principale',weekendImageId:'Image week-end',imageCrop:'Cadrage principal',weekendImageCrop:'Cadrage week-end'},content:{description:'Description courte',shortDescription:'Description expo / PDF',notes:'Notes internes'},logistics:{departures:'Lieux de départ',activities:'Activités'},lists:{highlights:'Points forts',included:'Inclus',excluded:'Exclus',checklist:'À emporter',goodToKnow:'Bon à savoir'},program:{days:'Programme'},classification:{categoryId:'Catégorie',levelId:'Niveau',tagIds:'Étiquettes',difficulty:'Difficulté'},faq:{qna:'Questions'},videos:{clientVideos:'Vidéos'},offer:{price:'Prix',duration:'Durée',advanceOverride:'Avance',singleOverride:'Single',departureTime:'Départ',paymentConfig:'Paiement'},providers:{transportBudget:'Budget transport'},field:{fieldProgramme:'Programme terrain',fieldActivities:'Activités et tarifs',fieldContacts:'Contacts importants',fieldKit:'Matériel accompagnateur',fieldWelcome:'Message de bienvenue WhatsApp'}};
  // The Prestataires pen edits the transport budget (#890); applicability has its own button (#644, product-providers.js).
  const subject=key=>key==='providers'?'le budget transport':titles[key].toLowerCase();
  const listFields=new Set(['departures','activities','highlights','included','excluded','checklist']);
  const richFields=new Set(['description','shortDescription','notes']);
  const known=value=>value!==null&&value!==undefined&&value!=='';
  const shown=value=>known(value)?esc(value):'—';
  const money=value=>known(value)&&Number.isFinite(Number(value))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(value))+' MAD':'—';
  const safeUrl=value=>{try{const url=new URL(value,location.href);return value&&['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  // Keep server rich content readable while rejecting executable/embedded markup.
  function rich(value){
    const root=document.createElement('template');root.innerHTML=String(value||'');
    root.content.querySelectorAll('script,style,iframe,object,embed,svg,math,form,input,button,link,meta').forEach(node=>node.remove());
    root.content.querySelectorAll('*').forEach(node=>{for(const attribute of [...node.attributes])if(!['href','src','alt','title','width','height','style'].includes(attribute.name))node.removeAttribute(attribute.name);
      if(node.hasAttribute('style')){const style=node.style;for(const key of Array.from(style))if(!['color','background-color','font-size','text-align','font-weight','font-style','text-decoration','padding-left','width','height','max-width'].includes(key)||/url|expression|var\(/i.test(style.getPropertyValue(key)))style.removeProperty(key);}
      if(node.hasAttribute('href')){const url=safeUrl(node.getAttribute('href'));if(url){node.setAttribute('href',url);node.setAttribute('rel','noopener noreferrer');node.setAttribute('target','_blank');}else node.removeAttribute('href');}
      if(node.tagName==='IMG'){const url=safeUrl(node.getAttribute('src'));if(url){node.src=url;node.loading='lazy';}else node.remove();}
    });return root.innerHTML;
  }
  const definition=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>';
  const facts=(rows,extra='')=>'<dl class="identity-read workspace-facts">'+rows.map(([label,value])=>definition(label,value)).join('')+extra+'</dl>';
  const list=values=>Array.isArray(values)&&values.length?'<ul class="destination-read-list">'+values.map(value=>'<li>'+esc(value)+'</li>').join('')+'</ul>':'<span class="destination-empty">Aucun élément</span>';
  const programPhoto=value=>'<a class="destination-program-photo" href="'+esc(safeUrl(value.url))+'" target="_blank" rel="noopener noreferrer" aria-label="Agrandir la photo"><img loading="lazy" decoding="async" src="'+esc(safeUrl(value.url))+'" alt="'+esc(value.alt||'Photo du programme')+'">'+icon('magnifying-glass-plus')+'</a>';
  function readProgram(days){
    if(!days?.length)return '<span class="destination-empty">Aucun programme renseigné</span>';
    return '<div class="destination-program-read">'+days.map((day,index)=>{
      const shots=new Map(),segments=(day.segments||[]).map(segment=>{
        const images=(segment.images||[]).filter(value=>safeUrl(value?.url));images.forEach(value=>shots.set(safeUrl(value.url),value));
        return {text:segment.activity?'<div class="destination-program-activity destination-rich-read">'+rich(segment.activity)+'</div>':'',images};
      });
      const flow=segments.map(segment=>'<div class="destination-program-segment">'+segment.text+(segment.images.length?'<div class="destination-program-gallery">'+segment.images.map(programPhoto).join('')+'</div>':'')+'</div>').join('');
      const split='<div class="destination-program-text">'+segments.map(segment=>segment.text).join('')+'</div>'+(shots.size?'<div class="destination-program-mosaic">'+[...shots.values()].map(programPhoto).join('')+'</div>':'');
      return '<details class="destination-program-day" '+(index===0?'open':'')+'><summary><span>'+esc(day.title||'Jour '+(index+1))+'</span>'+icon('chevron-right')+'</summary><div class="destination-program-body"><div class="destination-program-flow">'+flow+'</div><div class="destination-program-split'+(shots.size?'':' is-text-only')+'">'+split+'</div></div></details>';
    }).join('')+'</div>';
  }
  const providers=record=>record.providers?.length?'<div class="destination-table-scroll" tabindex="0" role="region" aria-label="Prestataires applicables"><table><thead><tr><th>Prestataire</th><th>Type</th><th>Applicabilité</th></tr></thead><tbody>'+record.providers.map(row=>'<tr><td>'+esc(row.name)+'</td><td>'+esc(row.group)+'</td><td>'+(row.mode==='all'?'Toutes les destinations':'Cette destination')+'</td></tr>').join('')+'</tbody></table></div>':'<span class="destination-empty">Aucun prestataire applicable</span>';
  function transportBudget(record){
    const rows=Object.entries(record.transportBudget||{}).filter(([,amount])=>known(amount)).sort(([a],[b])=>a-b);
    return '<div class="destination-transport-budget"><h4>Budget transport par véhicule</h4>'+(rows.length?facts(rows.map(([capacity,amount])=>[Number(capacity)+' places',money(amount)])):'<span class="destination-empty">Aucun budget</span>')+'</div>';
  }
  // Field mode (#1057): the programme template by day, and the activities offered on the spot with their prices.
  const fieldDay=value=>{const match=/^\s*(?:j(?:our)?\s*)?(\d{1,2})\s*$/i.exec(String(value??''));return match?'Jour '+Number(match[1]):String(value||'Jour non renseigné');};
  function fieldProgramme(steps){
    if(!steps?.length)return '<span class="destination-empty">Aucun programme</span>';
    const days=[];for(const step of steps){const last=days.at(-1);if(last&&last.jour===step.jour)last.steps.push(step);else days.push({jour:step.jour,steps:[step]});}
    return '<div class="destination-field-programme">'+days.map(day=>'<section><h4>'+esc(fieldDay(day.jour))+'</h4><ol>'+day.steps.map(step=>{
      const maps=/^https?:/i.test(step.lien_maps||'')?safeUrl(step.lien_maps):'';
      return '<li><span class="destination-field-time">'+shown(step.heure)+'</span><div><strong>'+esc(step.etape)+'</strong>'+(step.remarque?'<small>'+esc(step.remarque)+'</small>':'')
        +(step.consignes?.length?'<ul aria-label="Consignes">'+step.consignes.map(item=>'<li>'+esc(item.texte)+'</li>').join('')+'</ul>':'')+'</div>'
        +(maps?'<a class="icon-button" href="'+esc(maps)+'" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir dans Maps : '+esc(step.etape)+' (nouvel onglet)" title="Ouvrir dans Maps">'+icon('map-location-dot')+'</a>':'')+'</li>';
    }).join('')+'</ol></section>').join('')+'</div>';
  }
  // Each activity names the provider who runs it, when one is linked (2026-12-08).
  const fieldActivities=(rows,providers)=>rows?.length?'<ul class="destination-read-list destination-field-activities">'+rows.map(row=>{const provider=(providers||[]).find(item=>String(item.id)===String(row.prestataire_id??''));return '<li>'+esc(row.nom)+' · vente '+money(row.prix)+' · achat '+money(row.prix_achat)+(provider?' · '+icon('handshake')+' '+esc(provider.label):'')+'</li>';}).join('')+'</ul>':'<span class="destination-empty">Aucune activité</span>';
  // « Contacts importants » (2026-12-08): police, gendarmerie, emergencies, with a call link.
  const telHref=value=>'tel:'+String(value||'').replace(/[^\d+]/g,'');
  const fieldContacts=rows=>rows?.length?'<ul class="destination-read-list destination-field-contacts">'+rows.map(row=>'<li><strong>'+esc(row.nom)+'</strong> · <a href="'+esc(telHref(row.telephone))+'">'+esc(row.telephone)+'</a>'+(row.note?' · '+esc(row.note):'')+'</li>').join('')+'</ul>':'<span class="destination-empty">Aucun contact</span>';
  // The « Terrain » editor reuses the edition « Programme terrain » step editor, loaded on first use.
  let programmeScript=null;
  function programmeEditor(){
    if(window.TriplanNextEditionProgramme?.editor)return Promise.resolve();
    if(!window.CrmNextHost?.scriptLoader)return Promise.reject(Error('L’éditeur du programme est indisponible. Rechargez la page.'));
    programmeScript||=window.CrmNextHost.scriptLoader({error:'L’éditeur du programme est indisponible. Réessayez.'});
    return programmeScript('edition-field-programme.js');
  }
  // Customer videos (#1851): the programme's own, else the common selection.
  function clientVideos(record){
    const library=record.clientVideoLibrary||[],own=(record.clientVideos||[]).map(id=>library.find(video=>video.id===id)).filter(Boolean),shown=own.length?own:library.filter(video=>video.common);
    return shown.length?'<p class="destination-videos-origin">'+(own.length?'Vidéos propres à ce programme':'Sélection commune')+'</p>'+window.TriplanDestinationVideos.strip(shown):'<span class="destination-empty">Aucune vidéo : la section n’apparaît pas sur la page</span>';
  }
  // Hike difficulty (#1051): an empty criterion follows the Niveau on the public card.
  function difficulty(record){
    if(!record.hikeTagId||!record.difficultyChoices||!(record.tagIds||[]).map(Number).includes(Number(record.hikeTagId)))return [];
    return [['effort','Effort'],['technicite','Technicité'],['risque','Risque']].map(([key,label])=>[label,shown((record.difficultyChoices[key]||[]).find(choice=>Number(choice.value)===Number(record.difficulty?.[key]))?.label||'Selon le niveau')]);
  }
  function section(record,key){
    switch(key){
      case 'identity':return facts([['Titre',shown(record.name)],['Titre court',shown(record.shortTitle)],['Titre week-end',shown(record.weekendTitle)],['Adresse',shown(record.slug)],['Couleur',/^#[a-f0-9]{6}$/i.test(record.color||'')?'<span class="destination-color" style="--destination-color:'+record.color+'"></span>'+esc(record.color):'—'],['Hébergement',shown(record.accommodation)],['Pension',shown(record.pension)]],window.CrmDestinationPhotos?.fields(record)||'');
      case 'offer':return facts([['Prix',money(record.price)],['Avance',money(record.advance)],['Supplément single',money(record.singleSupplement?.amount)],['Durée',known(record.duration)?esc(record.duration)+' jours':'—'],['Heure de départ',shown(record.departureTime)],['Paiement',list(record.payment?.methods?.map(method=>({online:'En ligne',transfer:'Virement bancaire'}[method]||method)))],['Configuration',record.paymentOverride?.mode==='override'?'Personnalisée':'Héritée'],['Virement',({instant:'Instantané · justificatif',manual_followup:'Suivi commercial sans blocage'})[record.payment?.bank_transfer_mode]||'—']]);
      case 'classification':return facts([...(record.classifications||[]).map(row=>[row.label,list(row.values)]),...difficulty(record)]);
      case 'logistics':return facts([['Lieux de départ',list(record.departures)],['Activités',list(record.activities)]]);
      case 'content':return Object.entries(fields.content).map(([key,label])=>'<div class="destination-content-part"><h4>'+label+'</h4><div class="destination-rich-read">'+(record[key]?rich(record[key]):'<span class="destination-empty">Non renseigné</span>')+'</div></div>').join('');
      case 'program':return readProgram(record.days);
      case 'lists':return '<dl class="identity-read workspace-facts destination-practical-facts">'+Object.entries(fields.lists).map(([key,label])=>definition(label,list(record[key]))).join('')+'</dl>';
      case 'faq':return (record.qna?.length?record.qna.map(row=>'<details class="destination-program-day"><summary>'+esc(row.question||'Question')+'</summary><div class="destination-rich-read">'+rich(row.answer)+'</div></details>').join(''):'<span class="destination-empty">Aucune question</span>')+(record.customOptions?.length?facts(record.customOptions.map(row=>[row.label,list(row.options)])):'');
      case 'videos':return clientVideos(record);
      case 'providers':return providers(record)+transportBudget(record);
      // Field mode (#1057): the programme template, the activity catalogue, the destination's items on top of the common kit, and its WhatsApp welcome.
      case 'field':return '<dl class="identity-read workspace-facts destination-practical-facts">'+definition('Programme terrain',fieldProgramme(record.fieldProgramme))+definition('Activités et tarifs',fieldActivities(record.fieldActivities,record.fieldProviders))+definition('Contacts importants',fieldContacts(record.fieldContacts))+definition('Matériel accompagnateur',list(record.fieldKit))+definition('Message de bienvenue WhatsApp',record.fieldWelcome?'<span class="destination-welcome-read">'+esc(record.fieldWelcome)+'</span>':'<span class="destination-empty">Non renseigné</span>')+'</dl>';
      case 'editions':return record.editions?.length?'<div class="destination-editions" aria-label="Éditions disponibles">'+record.editions.map(row=>'<button type="button" data-edition="'+Number(row.id)+'"><span>'+esc(window.TriplanNextFormat?.date(row.date)||row.date)+'</span><span class="count" aria-label="Places disponibles">'+shown(row.available)+'</span>'+icon('arrow-up-right-from-square')+'</button>').join('')+'</div>':'<span class="destination-empty">Aucune édition disponible</span>';
      case 'form':return '<div data-destination-preview><div class="destination-editor-loading" role="status">Chargement de l’aperçu…</div></div>';
      default:return '';
    }
  }
  const programTools=()=>'<button type="button" class="icon-button" data-program-expand-all aria-label="Déplier tout le programme" title="Tout déplier">'+icon('angles-down')+'</button><button type="button" class="icon-button" data-program-collapse-all aria-label="Replier tout le programme" title="Tout replier">'+icon('angles-up')+'</button>';
  function card(record,key){const editable=Boolean(fields[key])&&record.canEdit&&!record.readOnly;return '<section class="card destination-live-section" data-destination-block="'+key+'" data-destination-section="'+key+'"><div class="card-heading"><h3>'+titles[key]+'</h3>'+(key==='program'?programTools():key==='form'?(window.TriplanDestinationPreview?.controls()||''):'')+(key==='form'?'<button type="button" class="icon-button" data-action="destination-form" aria-label="Modifier le formulaire de réservation" title="Modifier le formulaire de réservation"'+(!record.canEdit||record.readOnly?' disabled':'')+'>'+icon('pen')+'</button>':'')+(key==='providers'&&record.canEditProviders&&record.canEdit&&!record.readOnly?'<button type="button" class="icon-button" data-destination-providers aria-label="Modifier les prestataires applicables" title="Modifier les prestataires applicables">'+icon('list-check')+'</button>':'')+(editable?'<button type="button" class="icon-button" data-destination-edit="'+key+'" aria-label="Modifier '+subject(key)+'" title="Modifier '+subject(key)+'">'+icon('pen')+'</button>':'')+'</div><div data-destination-body>'+section(record,key)+'</div></section>';}
  function head(record){
    const rows=name=>(record.classifications||[]).find(row=>row.label===name)?.values||[],preview=safeUrl(record.previewUrl),counts=record.editionCounts||{},trashed=record.status==='trash';
    return window.PrototypeRecords.head({avatar:{icon:'map-location-dot'},name:record.name,kind:'Destination',id:Number(record.id),open:preview&&{label:'Aperçu de la destination sur le site',href:preview},
      // « Publique » says the rest: only a draft and the bin need a word.
      states:[!['publish','private'].includes(record.status)&&{label:{draft:'Brouillon',trash:'Corbeille'}[record.status]||record.status||'Statut non renseigné',tone:trashed?'red':'amber'}],line:[rows('Catégories').join(', '),...rows('Niveau').map(level=>'Niveau '+level.charAt(0).toLowerCase()+level.slice(1))],
      figures:[['future','À venir'],['onSale','En vente'],['all','Total éditions']].map(([key,label])=>({label,html:'<strong>'+shown(counts[key])+'</strong>'})),
      switches:[!trashed&&{label:'Publique',checked:record.status==='publish',disabled:record.canPublish!==true||record.readOnly,attrs:'data-destination-publication'}]});
  }
  function render(record){
    return '<div class="destination-workspace" data-destination-workspace="'+Number(record.id)+'" data-rich-record-id="'+Number(record.id)+'"><section class="card destination-identity"><div data-record-head>'+head(record)+'</div><div class="record-edit-state" data-publication-error role="alert" hidden><span></span><button type="button" class="button compact" data-destination-reload hidden>Relire</button></div></section><div class="destination-details destination-live-sections">'+Object.keys(titles).map(key=>card(record,key)).join('')+'</div></div>';
  }
  function mount(host,initial,callbacks={}){
    let record=initial,writing=false,uncertain=false,disposed=false,providers=null;
    const drafts=new Map(),controller=new AbortController(),api=callbacks.data||window.TriplanNextDestinations;
    const previewController=window.TriplanDestinationPreview?.mount(host,record,{data:api});
    const photoController=window.CrmDestinationPhotos?.attach(host,record,{data:api});
    const emit=()=>callbacks.onChange?.();
    const editable=()=>record.canEdit===true&&(callbacks.canEdit?callbacks.canEdit():!record.readOnly);
    const panel=key=>host.querySelector('[data-destination-section="'+key+'"]');
    const uploading=()=>[...drafts.values()].some(state=>state.editor?.busy?.()||[...panel(state.section)?.querySelectorAll('[data-wys-editor]')||[]].some(node=>window.TriplanRichEditor?.isUploading?.(node)));
    const busy=()=>writing||uploading()||[...drafts.values()].some(state=>state.loading)||Boolean(providers?.busy());
    const values=state=>state.editor?.values()||{};
    const source=(next,key)=>JSON.stringify(Object.fromEntries([...Object.keys(fields[key]||{}),...(key==='identity'?['image','weekendImage']:key==='offer'?['payment','paymentOverride','paymentInherited','advanceInherited','singleInherited']:[])].map(name=>[name,next[name]??null])));
    const formId=key=>'destination-'+Number(record.id)+'-'+key;
    function formMarkup(key){return '<form id="'+formId(key)+'" class="destination-edit-form" data-rich-scope="destination"><div data-author-host></div><div class="record-edit-state" data-destination-error role="alert" hidden><span></span><button type="button" class="button compact" data-destination-retry hidden>Relire</button></div></form>';}
    function toolbar(state){
      const heading=panel(state.section)?.querySelector('.card-heading');if(!heading||heading.querySelector('[data-destination-save]'))return;
      const edit=heading.querySelector('[data-destination-edit]'),wrap=document.createElement('span');wrap.className='workspace-edit-actions';
      wrap.innerHTML='<button type="submit" form="'+formId(state.section)+'" class="icon-button" data-destination-save aria-label="Enregistrer '+subject(state.section)+'" title="Enregistrer">'+icon('check')+'</button><button type="button" class="icon-button" data-destination-cancel aria-label="Annuler '+subject(state.section)+'" title="Annuler">'+icon('xmark')+'</button>';
      if(edit)edit.replaceWith(wrap);else heading.append(wrap);heading.querySelector('[data-destination-providers]')?.remove();
    }
    function error(state,message,retry=false){const node=state?panel(state.section)?.querySelector('[data-destination-error]'):host.querySelector('[data-publication-error]');if(node){node.hidden=false;node.querySelector('span').textContent=message;node.querySelector('[data-destination-retry],[data-destination-reload]').hidden=!retry;}}
    function lock(){
      const pendingMedia=uploading();
      for(const state of drafts.values()){
        const element=panel(state.section),form=element?.querySelector('form');if(!element)continue;
        const editorBusy=Boolean(state.editor?.busy?.()),disabled=writing||state.loading||editorBusy||!editable()||uncertain||state.conflict;
        element.querySelector('[data-destination-save]')?.toggleAttribute('disabled',Boolean(disabled||pendingMedia));
        element.querySelector('[data-destination-cancel]')?.toggleAttribute('disabled',writing||state.loading||editorBusy);
        if(!form)continue;form.setAttribute('aria-busy',String(writing||state.loading||editorBusy));
        form.querySelectorAll('input,select,textarea,button').forEach(node=>{node.disabled=node.matches('[data-destination-retry]')?writing||state.loading:Boolean(disabled);});state.editor?.lock?.(Boolean(disabled));
        form.querySelectorAll('[data-wys-editor]').forEach(node=>node.contentEditable=String(!disabled));window.PrototypeControls?.enhance(form);
      }
      const publication=host.querySelector('[data-destination-publication]');if(publication)publication.disabled=writing||uncertain||!editable()||record.canPublish!==true;
      const formEditor=host.querySelector('[data-action="destination-form"]');if(formEditor)formEditor.disabled=writing||uncertain||!editable();
      const applicability=host.querySelector('[data-destination-providers]');if(applicability)applicability.disabled=writing||uncertain||!editable();
      if(providers){providers.lock(!editable()||uncertain||writing);const done=panel('providers')?.querySelector('[data-destination-providers-done]');if(done)done.disabled=providers.busy();}
    }
    function sync(next){
      record=next;
      for(const state of drafts.values()){
        if(state.version===record.version||state.loading||state.saving)continue;
        if(source(record,state.section)===state.source&&!state.conflict&&!uncertain)state.version=record.version;
        else{state.conflict=true;error(state,'Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.',true);}
      }
      if(!uncertain)window.PrototypeRecords.paintHead(host.querySelector('[data-record-head]'),head({...record,readOnly:!editable()}));
      const template=document.createElement('template');template.innerHTML=render({...record,readOnly:!editable()});
      for(const selector of [...Object.keys(titles).map(key=>'[data-destination-block="'+key+'"]')]){
        const current=host.querySelector(selector),fresh=template.content.querySelector(selector);if(!current||!fresh||drafts.has(current.dataset.destinationBlock)||providers&&current.dataset.destinationBlock==='providers')continue;
        if(current.dataset.destinationBlock==='form'&&current.querySelector('iframe'))continue;
        const currentDetails=[...current.querySelectorAll('details')];fresh.querySelectorAll('details').forEach((node,index)=>{if(currentDetails[index])node.open=currentDetails[index].open;});
        if(current.innerHTML===fresh.innerHTML)continue;const focused=current.contains(document.activeElement)?document.activeElement:null,key=focused?.dataset.destinationEdit;current.replaceChildren(...fresh.childNodes);if(key)current.querySelector('[data-destination-edit="'+key+'"]')?.focus({preventScroll:true});else if(focused?.hasAttribute('data-destination-providers'))current.querySelector('[data-destination-providers]')?.focus({preventScroll:true});
      }lock();previewController?.sync(record);photoController?.sync(record);
    }
    function restore(key,focus='[data-destination-edit]'){
      const element=panel(key);if(!element)return;
      window.PrototypeControls?.release(element);const template=document.createElement('template');template.innerHTML=card({...record,readOnly:!editable()},key);element.replaceChildren(...template.content.firstElementChild.childNodes);element.querySelector(focus)?.focus({preventScroll:true});
    }
    function finish(state){
      state.editor?.destroy();drafts.delete(state.section);restore(state.section);
      if(uncertain&&!drafts.size)error(null,'Relisez la destination avant toute nouvelle modification.',true);photoController?.sync(record);lock();emit();
    }
    async function cancel(state){
      if(!state||writing||state.loading||state.editor?.busy?.()||[...panel(state.section).querySelectorAll('[data-wys-editor]')].some(node=>window.TriplanRichEditor?.isUploading?.(node)))return;
      if(JSON.stringify(values(state))!==JSON.stringify(state.original)&&callbacks.confirm&&!await callbacks.confirm('Annuler les modifications ?','Seules les modifications de cette section seront perdues.'))return;
      if(!disposed&&drafts.get(state.section)===state)finish(state);
    }
    async function save(state,event){
      event?.preventDefault();if(!state||state.loading||writing||uncertain||state.conflict||!editable()||uploading())return;
      const form=panel(state.section).querySelector('form');if(state.editor?.validate&&!state.editor.validate()||!form?.reportValidity())return;
      const next=values(state),patch=Object.fromEntries(Object.entries(next).filter(([key,value])=>JSON.stringify(value)!==JSON.stringify(state.original[key])));
      if(!Object.keys(patch).length){finish(state);return;}
      if(!callbacks.guardedAction){error(state,'La protection de la destination est indisponible. Réessayez.');return;}
      writing=true;state.saving=true;lock();emit();let accepted=false;
      try{
        const fresh=await callbacks.guardedAction(record.id,claims=>api.saveSection(record.id,state.section,patch,{version:state.version,claims}));accepted=true;await callbacks.onSaved?.(fresh);
        if(!disposed){record={...fresh,readOnly:false};finish(state);sync(record);callbacks.notify?.('Destination enregistrée.','success');}
      }catch(failure){if(!disposed){uncertain=accepted||failure.saved||failure.uncertain||false;state.conflict=failure.status===409;error(state,failure.message||'Enregistrement impossible. Votre brouillon est conservé.',uncertain||state.conflict);}}
      finally{writing=false;state.saving=false;if(!disposed){lock();emit();}}
    }
    async function retry(state){
      if(writing)return;writing=true;lock();emit();
      try{
        if(!callbacks.reconcile)throw Error('Rouvrez la destination pour vérifier son état avant de réessayer.');
        await callbacks.reconcile(record.id);const fresh=await api.destination(record.id);record={...fresh,readOnly:false};uncertain=false;
        for(const draft of drafts.values()){
          if(source(record,draft.section)!==draft.source){draft.conflict=true;error(draft,'Cette section a changé. Votre brouillon est conservé ; annulez pour consulter la nouvelle version.',true);}
          else{draft.version=record.version;draft.conflict=false;panel(draft.section).querySelector('[data-destination-error]').hidden=true;}
        }sync(record);
      }catch(failure){error(state,failure.message,true);uncertain=true;}finally{writing=false;lock();emit();}
    }
    async function startSection(key,photoVariant){
      if(!fields[key]||drafts.has(key)||key==='providers'&&providers||!editable()||writing||uncertain)return;
      const state={section:key,version:record.version,source:source(record,key),original:{},loading:true,conflict:false};drafts.set(key,state);toolbar(state);lock();emit();
      const element=panel(key);element.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));element.querySelector('[data-destination-body]').innerHTML='<div class="destination-editor-loading" role="status">Chargement…</div>';if(key==='photos')photoController?.sync(record);
      try{
        const catalogue=['logistics','classification','faq'].includes(key)?await api.catalogue(record.id):key==='videos'?await api.videos():null;if(key==='field')await programmeEditor();if(disposed||drafts.get(key)!==state)return;
        if(!window.TriplanDestinationEditor)throw Error('Éditeur indisponible. Rechargez la page.');
        state.version=record.version;state.source=source(record,key);element.querySelector('[data-destination-body]').innerHTML=formMarkup(key);
        state.editor=window.TriplanDestinationEditor.create(key,record,{catalogue,changed:emit,busy:()=>{if(!disposed){lock();emit();}},error:message=>error(state,message),confirm:callbacks.confirm,manage:(kind,item)=>kind==='videos'?manageVideos():manageCatalogue(state,kind,item)});
        element.querySelector('[data-author-host]').append(state.editor.root);state.original=structuredClone(values(state));
        window.PrototypeControls?.enhance(element);window.TriplanRichEditor?.init(element);(element.querySelector('input,select,textarea:not([hidden]),[contenteditable=true]')||element.querySelector('[data-author-host] button'))?.focus({preventScroll:true});
        if(photoVariant)element.querySelector('[data-photo-change="'+photoVariant+'"]')?.click();
      }catch(failure){if(!disposed&&drafts.get(key)===state){element.querySelector('[data-destination-body]').innerHTML=formMarkup(key);error(state,failure.message);state.conflict=true;}}
      finally{state.loading=false;lock();emit();}
    }
    // #644: applicability lives on each provider; every box is written at once (product-providers.js), as in the classic editor.
    // The transport budget stays readable below the list.
    function openProviders(){
      if(providers||drafts.has('providers')||!editable()||writing||uncertain)return;
      const element=panel('providers');if(!element)return;element.dispatchEvent(new CustomEvent('workspace-block-reveal',{bubbles:true}));
      const heading=element.querySelector('.card-heading'),done=document.createElement('span');done.className='workspace-edit-actions';
      done.innerHTML='<button type="button" class="icon-button" data-destination-providers-done aria-label="Terminer les prestataires applicables" title="Terminer">'+icon('check')+'</button>';
      heading.querySelector('[data-destination-edit]')?.remove();heading.querySelector('[data-destination-providers]')?.replaceWith(done);
      const body=element.querySelector('[data-destination-body]');body.innerHTML='<div data-destination-provider-editor></div>'+transportBudget(record);
      providers=window.TriplanNextProductProviders.open(body.firstElementChild,{load:()=>api.providers(record.id),save:(row,checked)=>api.setProvider(record.id,row,checked),
        allowed:()=>editable()&&!uncertain&&!writing,exception:'Exception pour cette destination',onChange:()=>{if(!disposed){lock();emit();}}});
      lock();emit();
    }
    // Written outside the record's guarded save: the session re-reads its own copy first, or the next render paints the old one back (#1851).
    async function adopt(fresh){
      await callbacks.getSession?.()?.refresh();await callbacks.onSaved?.(fresh);if(!disposed)sync({...fresh,readOnly:!editable()});
    }
    async function closeProviders(){
      if(!providers||providers.busy())return;
      const changed=providers.changed();providers.destroy();providers=null;restore('providers','[data-destination-providers]');lock();emit();
      if(!changed)return;
      try{const fresh=await api.destination(record.id);if(disposed)return;await adopt(fresh);}
      catch(failure){callbacks.notify?.('Prestataires enregistrés. Relisez la destination pour voir la liste à jour : '+failure.message);}
    }
    async function manageCatalogue(state,kind,item){
      if(!window.TriplanDestinationCatalogues?.open)throw Error('La gestion des choix globaux est indisponible.');
      const next=await window.TriplanDestinationCatalogues.open({id:record.id,kind,item,api,confirm:callbacks.confirm,guardedAction:callbacks.guardedAction});
      if(!next||disposed)return;
      for(const draft of drafts.values())draft.editor?.refreshCatalogue(next);
      if(next.renames?.length)await followRenames(next.renames);
      if(!disposed)emit();
    }
    // #1859: a renamed or merged departure changed this destination too. The open draft follows the name and keeps its other edits.
    async function followRenames(renames){
      const follow=list=>renames.reduce((names,[from,to])=>[...new Set(names.map(name=>name===from?to:name))],list||[]);
      try{
        const fresh=await api.destination(record.id);if(disposed)return;
        const draft=drafts.get('logistics');
        if(draft&&draft.version===record.version&&source({...record,departures:follow(record.departures)},'logistics')===source(fresh,'logistics')){draft.version=fresh.version;draft.source=source(fresh,'logistics');if(draft.original.departures)draft.original={...draft.original,departures:follow(draft.original.departures)};}
        await adopt(fresh);
      }catch(failure){callbacks.notify?.('Lieux de départ enregistrés. Relisez la destination : '+failure.message);}
    }
    // #1851: the shared library, opened from the open choice.
    async function manageVideos(){
      const library=await window.TriplanDestinationVideos.open({api,confirm:callbacks.confirm});if(library)await followVideos(library);
    }
    // The open choice keeps its videos, minus the deleted ones, and the page shows the new covers. Also called by the list's own button.
    async function followVideos(library){
      if(disposed)return;
      const state=drafts.get('videos');if(state&&!state.loading)state.editor?.refreshVideos(library);
      if(JSON.stringify(library.videos.map(({uses,...video})=>video))===JSON.stringify(record.clientVideoLibrary))return;
      try{
        const fresh=await api.destination(record.id);if(disposed)return;
        const kept=ids=>(ids||[]).filter(id=>library.videos.some(video=>video.id===id));
        // A chosen video deleted here is this person's own change, not a colleague's: the draft stays valid.
        if(state&&drafts.get('videos')===state&&!state.loading&&state.version===record.version&&source({clientVideos:kept(record.clientVideos)},'videos')===source(fresh,'videos')){state.version=fresh.version;state.source=source(fresh,'videos');state.original={clientVideos:kept(state.original.clientVideos)};}
        await adopt(fresh);
      }catch(failure){callbacks.notify?.('Bibliothèque vidéos enregistrée. Relisez la destination : '+failure.message);}
    }
    async function publication(input){
      const publish=input.checked;input.checked=record.status==='publish';if(writing||uncertain||!editable()||record.canPublish!==true||!callbacks.confirm||!callbacks.guardedAction)return;
      writing=true;lock();emit();let accepted=false;
      try{
        if(!await callbacks.confirm(publish?'Rendre cette destination publique ?':'Rendre cette destination privée ?',publish?'La destination et son contenu seront accessibles sur le site.':'La destination sera masquée du site public. Les réservations existantes sont conservées.'))return;
        if(disposed||!editable())return;
        const fresh=await callbacks.guardedAction(record.id,claims=>api.saveSection(record.id,'publication',{status:publish?'publish':'private'},{version:record.version,claims}));accepted=true;await callbacks.onSaved?.(fresh);if(!disposed)sync({...fresh,readOnly:false});
      }catch(failure){if(!disposed){uncertain=accepted||failure.saved||failure.uncertain||false;error(null,failure.message,uncertain||failure.status===409);}}
      finally{writing=false;if(!disposed){lock();emit();}}
    }
    host.addEventListener('click',event=>{
      const control=event.target.closest('[data-destination-photo-edit],[data-destination-edit],[data-destination-cancel],[data-destination-retry],[data-destination-reload],[data-destination-providers],[data-destination-providers-done],[data-program-expand-all],[data-program-collapse-all]');if(!control||control.disabled)return;
      event.preventDefault();const key=control.closest('[data-destination-section]')?.dataset.destinationSection,state=drafts.get(key);
      if(control.hasAttribute('data-destination-photo-edit'))void startSection('identity',control.dataset.destinationPhotoEdit);
      else if(control.hasAttribute('data-destination-edit'))void startSection(control.dataset.destinationEdit);
      else if(control.hasAttribute('data-destination-cancel'))void cancel(state);
      else if(control.hasAttribute('data-destination-retry')||control.hasAttribute('data-destination-reload'))void retry(state);
      else if(control.hasAttribute('data-destination-providers'))openProviders();
      else if(control.hasAttribute('data-destination-providers-done'))void closeProviders();
      else panel('program').querySelectorAll('[data-destination-body] details').forEach(node=>node.open=control.hasAttribute('data-program-expand-all'));
    },{signal:controller.signal});
    host.addEventListener('change',event=>{if(event.target.matches('[data-destination-publication]'))void publication(event.target);},{signal:controller.signal});
    host.addEventListener('submit',event=>void save(drafts.get(event.target.closest('[data-destination-section]')?.dataset.destinationSection),event),{signal:controller.signal});lock();
    return {sync,videos:followVideos,hasDraft:()=>drafts.size>0,busy,resume(){previewController?.resume();photoController?.sync(record);for(const state of drafts.values())window.TriplanRichEditor?.init(panel(state.section));lock();},destroy(){if(busy())return false;disposed=true;providers?.destroy();previewController?.destroy();photoController?.destroy();drafts.forEach(state=>state.editor?.destroy());controller.abort();return true;}};
  }
  window.PrototypeDestinations={render,mount,rich,providers};
  // #644: « Dupliquer la destination », as the classic dialog (assets/js/admin/creation/panels.js): a new title and
  // short title, both different from the original. The creation dialog keeps the busy state, the abandon confirmation
  // and the request key, so an unconfirmed answer is retried with the same key and returns the first copy.
  const data=window.TriplanNextDestinations;
  if(window.CrmCreate?.register&&data)window.CrmCreate.register('destination-duplicate',{
    title:'Dupliquer la destination',submit:'Dupliquer',
    defaults:()=>({duplicate_source:0,title:'',short_title:''}),
    async load(signal,values){
      const source=await data.duplicateSource(values.duplicate_source,{signal});
      if(!values.title)values.title=String(source.title||'')+' (copie)';
      if(!values.short_title)values.short_title=String(source.short_title||'')+' (copie)';
      return source;
    },
    render({state,body,node,field}){
      body.append(node('p','next-create-lookup-state','À partir de : '+state.metadata.title),node('p','next-create-lookup-state','Les informations enregistrées et le statut sont conservés. La fiche originale reste inchangée.'));
      field(body,'Nouveau titre','title',{required:true,maxlength:200,wide:true});
      field(body,'Nouveau titre court','short_title',{required:true,maxlength:200,wide:true});
    },
    payload({values,metadata}){
      if(values.title.trim()===String(metadata.title||'').trim())throw Error('Le nouveau titre doit être différent de l’original.');
      if(values.short_title.trim()===String(metadata.short_title||'').trim())throw Error('Le nouveau titre court doit être différent de l’original.');
      return {duplicate_source:Number(values.duplicate_source),title:values.title,short_title:values.short_title};
    },
    async create(payload,key){return {...await data.duplicate(payload,{requestId:key}),message:'Destination dupliquée.'};}
  });
})();
