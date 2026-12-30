/* Nested destination authoring, also used by activities (#643) through options.scope and options.lists. DOM nodes remain stable during moves and ownership changes. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const button=(action,label,glyph,extra='')=>'<button type="button" class="icon-button" data-author-action="'+action+'" aria-label="'+esc(label)+'" title="'+esc(label)+'" '+extra+'>'+icon(glyph)+'</button>';
  const difficultyLabels={effort:'Effort',technicite:'Technicité',risque:'Risque'};
  const lists={highlights:'Points forts',included:'Inclus',excluded:'Exclus',checklist:'À emporter',goodToKnow:'Bon à savoir'};
  const labels={name:'Titre',shortTitle:'Titre court',weekendTitle:'Titre week-end',color:'Couleur',accommodation:'Hébergement',pension:'Pension',description:'Description courte',shortDescription:'Description expo / PDF',notes:'Notes internes'};
  const text=(name,label,value,type='text')=>'<label class="field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+(name==='name'?'required':'')+' maxlength="500"></label>';
  const rich=(name,label,value,{images=true,mentions=name==='notes'}={})=>'<div class="destination-edit-rich" data-author-rich="'+name+'"><label>'+esc(label)+'</label><div data-wys-field '+(!images?'data-rich-images="false" ':'')+(!mentions?'data-rich-mentions="false"':'')+'><textarea hidden data-wys-input name="'+name+'">'+esc(value)+'</textarea><div data-wys-editor contenteditable="true" role="textbox" aria-multiline="true" aria-label="'+esc(label)+'">'+window.PrototypeDestinations.rich(value)+'</div></div></div>';
  const getRich=node=>window.TriplanRichEditor?.getContent(node.querySelector('[data-wys-editor]'))??node.querySelector('[data-wys-input]')?.value??'';
  const stepCaption=value=>{const node=document.createElement('div');node.innerHTML=window.PrototypeDestinations.rich(value);return node.textContent.replace(/\s+/g,' ').trim().slice(0,80)||'Nouvelle étape';};
  // Field mode activity catalogue (#1057): MAD amounts shown « 150,50 »; the server reads « , » or « . ».
  const MAX_ACTIVITIES=50,PRICE_PATTERN=String.raw`\s*\d{1,7}([.,]\d{1,2})?\s*`;
  // « Contacts importants » (2026-12-08): a number is digits, spaces, +, dots, dashes or brackets (« 19 » for the police).
  const MAX_CONTACTS=30,PHONE_PATTERN=String.raw`\s*\+?[0-9 \(\)\.\-]{2,30}\s*`;
  const amount=value=>value===''||value==null?'':Number.isFinite(Number(value))?Number(value).toFixed(2).replace(/\.00$/,'').replace('.',','):String(value);
  function create(section,record,options={}){
    const root=document.createElement('div');root.className='destination-author';root.dataset.authorSection=section;
    let catalogue=options.catalogue||{},busy=false,dead=false,drag=null,photoEditor=null,programmeEditor=null,paymentMode=record.paymentOverride?.mode||'inherit';
    const offerOverride={advanceOverride:record.advanceOverride!==null&&record.advanceOverride!==undefined&&record.advanceOverride!=='',singleOverride:record.singleOverride!==null&&record.singleOverride!==undefined&&record.singleOverride!==''};
    const changed=()=>options.changed?.();
    const enhance=()=>{window.PrototypeControls?.enhance(root);window.TriplanRichEditor?.init(root);};
    const dragHandle=kind=>button('drag','Déplacer '+kind+' · flèches pour réordonner','grip-vertical','data-author-drag');
    const rowActions=(kind,extra='',drag=true,trailing='')=>'<span class="destination-row-actions">'+(drag?dragHandle(kind):'')+extra+button('duplicate','Dupliquer '+kind,'clone')+button('remove','Supprimer '+kind,'trash-can')+trailing+'</span>';
    const insertAfter=kind=>'<button type="button" class="icon-button destination-insert-after" data-author-action="insert-after" aria-label="Ajouter '+kind+' après" title="Ajouter '+kind+' après">'+icon('plus')+'</button>';
    const optionMarkup=(items,selected,multiple=false,placeholder='Non renseigné')=>'<option value="">'+(multiple?'Ajouter…':esc(placeholder))+'</option>'+items.map(item=>'<option value="'+esc(item.id??item.value)+'" '+((multiple?selected: [selected]).map(String).includes(String(item.id??item.value))?'selected':'')+'>'+esc(item.label)+'</option>').join('');
    const choices=(kind,selected=[])=>{const source=kind==='departures'||kind==='activities'?catalogue[kind]||[]:catalogue.taxonomies?.[kind]||[];return [...source,...selected.filter(value=>!source.some(item=>String(item.value??item.id)===String(value))).map(value=>({value,label:String(value)}))];};
    function stringRow(value){const node=document.createElement('div');node.className='destination-string-row';node.dataset.sortItem='strings';node.innerHTML=dragHandle('cet élément')+'<label class="field"><span class="sr-only">Élément de la liste</span><input class="destination-row-title" data-list-value value="'+esc(value)+'" placeholder="Nouvel élément" maxlength="500"></label>'+rowActions('cet élément','',false)+insertAfter('un élément');return node;}
    // The provider who runs an activity (2026-12-08), optional: the field calls them and pays them its buy price.
    // Every active provider, « Activités » first; a deleted one is no longer offered, so the row shows « Aucun ».
    const providerOptions=selected=>'<option value="">Aucun</option>'+(record.fieldProviders||[]).map(item=>'<option value="'+esc(item.id)+'"'+(String(item.id)===String(selected??'')?' selected':'')+'>'+esc(item.label+' · '+item.group)+'</option>').join('');
    function activityRow(value={nom:'',prix:'',prix_achat:'',prestataire_id:null}){
      const node=document.createElement('div');node.className='destination-string-row destination-activity-row';node.dataset.sortItem='activities';
      const price=(key,label)=>'<label class="field destination-activity-price">'+label+'<input data-activity="'+key+'" inputmode="decimal" pattern="'+PRICE_PATTERN+'" title="Montant en MAD, 2 décimales au plus (ex. 150,50)" maxlength="12" required value="'+esc(amount(value[key]))+'"></label>';
      node.innerHTML=dragHandle('cette activité')+'<label class="field destination-activity-name">Nom<input data-activity="nom" maxlength="100" required value="'+esc(value.nom||'')+'" placeholder="Quad, kayak…"></label>'+price('prix','Prix de vente (MAD)')+price('prix_achat','Prix d’achat (MAD)')
        +'<label class="field destination-activity-provider">Prestataire (facultatif)<select data-activity="prestataire_id">'+providerOptions(value.prestataire_id)+'</select></label><span class="destination-row-actions">'+button('remove','Supprimer cette activité','trash-can')+'</span>';
      return node;
    }
    function contactRow(value={nom:'',telephone:'',note:''}){
      const node=document.createElement('div');node.className='destination-string-row destination-contact-row';node.dataset.sortItem='contacts';
      node.innerHTML=dragHandle('ce contact')+'<label class="field destination-contact-name">Nom<input data-contact="nom" maxlength="100" required value="'+esc(value.nom||'')+'" placeholder="Gendarmerie, hôpital…"></label>'
        +'<label class="field destination-contact-phone">Téléphone<input data-contact="telephone" type="tel" inputmode="tel" autocomplete="off" maxlength="30" required pattern="'+PHONE_PATTERN+'" title="Chiffres, espaces, +, points, tirets ou parenthèses (ex. +212 5 24 00 00 00)" value="'+esc(value.telephone||'')+'"></label>'
        +'<label class="field destination-contact-note">Note (facultatif)<input data-contact="note" maxlength="200" value="'+esc(value.note||'')+'"></label><span class="destination-row-actions">'+button('remove','Supprimer ce contact','trash-can')+'</span>';
      return node;
    }
    // The page lock enables every control: the row limits are applied again on top of it.
    function syncActivities(){
      for(const [kind,action,max] of [['activities','add-activity',MAX_ACTIVITIES],['contacts','add-contact',MAX_CONTACTS]]){const add=root.querySelector('[data-author-action="'+action+'"]');if(add)add.disabled=root.querySelectorAll('[data-sort-item="'+kind+'"]').length>=max;}
    }
    function gallery(node,images){node.__images=images.map(image=>typeof image==='object'?image:{id:Number(image),url:''});node.replaceChildren();for(const image of node.__images){const item=document.createElement('figure');if(image.url){const img=document.createElement('img');img.src=image.url;img.alt=image.alt||'';img.loading='lazy';item.append(img);}else item.textContent='Image #'+image.id;node.append(item);}const count=node.closest('[data-sort-item="items"]')?.querySelector('[data-step-photos]');if(count){count.hidden=!images.length;count.innerHTML=icon('image')+' '+images.length;count.setAttribute('aria-label',images.length+' photo'+(images.length>1?'s':''));}}
    function step(segment={activity:'',images:[]}){
      const node=document.createElement('details');node.className='destination-author-step';node.dataset.sortItem='items';node.open=true;
      node.innerHTML='<summary>'+dragHandle('cette étape')+'<span data-item-caption>'+esc(stepCaption(segment.activity))+'</span><span class="destination-step-photo-count" data-step-photos></span>'+rowActions('cette étape','',false,button('toggle-item','Replier cette étape','chevron-down'))+insertAfter('une étape')+'</summary><div class="destination-step-body">'+rich('activity','Description',segment.activity,{images:false})+'<div class="destination-step-gallery"></div><button type="button" class="button soft" data-author-action="gallery">'+icon('images')+' Galerie</button></div>';
      gallery(node.querySelector('.destination-step-gallery'),segment.images||[]);return node;
    }
    function day(value={title:'',segments:[]}){
      const node=document.createElement('details');node.className='destination-author-day';node.dataset.sortItem='days';node.open=true;
      node.innerHTML='<summary>'+dragHandle('ce jour')+'<input class="destination-day-title destination-row-title" name="day_title" aria-label="Titre du jour" placeholder="Titre du jour" maxlength="160" value="'+esc(value.title||'')+'">'+rowActions('ce jour',button('toggle-children','Replier les étapes de ce jour','angles-up')+button('add-step','Ajouter une étape','plus'),false,button('toggle-day','Replier ce jour','chevron-down'))+insertAfter('un jour')+'</summary><div class="destination-day-body"><div class="destination-program-items" data-sort-list="items" aria-label="Étapes du jour"></div></div>';
      for(const item of value.segments||[])node.querySelector('[data-sort-list]').append(step(item));return node;
    }
    function readStep(node){return {activity:getRich(node.querySelector('[data-author-rich]')),images:(node.querySelector('.destination-step-gallery').__images||[]).map(item=>Number(item.id))};}
    function readDay(node){return {title:node.querySelector('[name="day_title"]').value,segments:[...node.querySelector('[data-sort-list="items"]').children].filter(item=>item.dataset.sortItem==='items').map(readStep)};}
    function faq(row={question:'',answer:'',globalId:''}){
      const node=document.createElement('details');node.className='destination-author-faq';node.dataset.faqRow='';node.dataset.sortItem='faq';node.dataset.globalId=row.globalId||'';node.open=true;
      node.innerHTML='<summary>'+dragHandle('cette question')+'<span data-faq-caption>'+esc(row.question||'Nouvelle question')+'</span><span class="destination-row-actions">'+(row.globalId?'<span class="badge">Globale</span>':'')+button('duplicate','Dupliquer cette question','clone')+button('remove','Retirer cette question','trash-can')+'</span></summary><div class="destination-faq-body">'+(row.globalId?'<p>'+esc(row.question)+'</p><div class="crm-rich-content">'+window.PrototypeDestinations.rich(row.answer)+'</div><button type="button" class="button soft" data-author-action="global-faq">'+icon('pen')+' Modifier la question globale</button>':text('question','Question',row.question)+rich('answer','Réponse',row.answer)+'<button type="button" class="text-button" data-author-action="promote-faq">'+icon('globe')+' Rendre réutilisable</button>')+'</div>';
      node.__faq={...row};return node;
    }
    function readFaq(node){return node.dataset.globalId?{question:node.__faq.question,answer:node.__faq.answer,globalId:node.dataset.globalId}:{question:node.querySelector('[name="question"]').value,answer:getRich(node.querySelector('[data-author-rich]')),globalId:''};}
    // Customer videos (#1851): `ids` in order, or null for the common selection. A first choice starts from what the page shows today.
    const libraryVideos=()=>catalogue.videos||[],videoIds=()=>[...root.querySelectorAll('[data-sort-item="videos"]')].map(node=>node.dataset.videoId);
    function renderVideos(ids){
      const view=window.TriplanDestinationVideos,library=libraryVideos(),common=library.filter(video=>video.common),free=library.filter(video=>!ids?.includes(video.id));
      root.dataset.videosOwn=ids?'1':'';
      root.innerHTML='<p class="destination-videos-origin">'+(ids?'Vidéos propres à ce programme':'Sélection commune')+'</p>'
        +(ids?'<div class="destination-video-rows" data-sort-list="videos" aria-label="Vidéos de ce programme">'+ids.map(id=>library.find(video=>video.id===id)).map(video=>'<div class="destination-string-row destination-video-row" data-sort-item="videos" data-video-id="'+esc(video.id)+'">'+dragHandle(video.name)+view.thumb(video)+'<span class="destination-video-name"><strong>'+esc(video.name)+'</strong></span>'+button('remove-video','Retirer '+video.name,'minus')+'</div>').join('')+'</div>'
            +(ids.length?'':'<p class="destination-empty">Aucune vidéo choisie : la sélection commune s’affichera</p>')
            +(free.length?'<div class="destination-video-free"><h4>Ajouter depuis la bibliothèque</h4><div class="destination-inline-tools">'+free.map(video=>'<button type="button" class="button soft" data-author-action="add-video" data-video="'+esc(video.id)+'" aria-label="Ajouter '+esc(video.name)+'">'+view.thumb(video)+icon('plus')+' '+esc(video.name)+'</button>').join('')+'</div></div>':'')
          :common.length?view.strip(common):'<p class="destination-empty">Aucune vidéo commune : la section n’apparaît pas sur la page</p>')
        +'<div class="destination-inline-tools">'+(ids?'<button type="button" class="button soft" data-author-action="common-videos">'+icon('rotate-left')+' Reprendre la sélection commune</button>':library.length?'<button type="button" class="button soft" data-author-action="own-videos">'+icon('pen')+' Choisir d’autres vidéos pour ce programme</button>':'')
        +'<button type="button" class="button soft" data-author-action="manage-catalogue" data-catalogue-kind="videos">'+icon('circle-play')+' Bibliothèque vidéos</button></div>';
    }
    const focusAction=(action,id='')=>root.querySelector(id?'[data-video="'+id+'"],[data-video-id="'+id+'"] [data-author-action="'+action+'"]':'[data-author-action="'+action+'"]')?.focus({preventScroll:true});
    if(section==='program'){
      root.innerHTML='<div class="destination-program-days" data-sort-list="days" aria-label="Jours du programme"></div><button type="button" class="button soft" data-author-action="add-day">'+icon('plus')+' Ajouter un jour</button>';
      for(const value of record.days||[])root.firstElementChild.append(day(value));
    }else if(section==='lists'){
      for(const [key,label] of Object.entries(options.lists||lists)){const group=document.createElement('fieldset');group.className='destination-list-editor';group.dataset.listKey=key;group.innerHTML='<legend>'+label+'</legend><div data-sort-list="strings" aria-label="'+label+'"></div><button type="button" class="text-button" data-author-action="add-string">'+icon('plus')+' Ajouter</button>';for(const value of record[key]||[])group.querySelector('[data-sort-list]').append(stringRow(value));root.append(group);}
    }else if(section==='field'){
      // Field mode (#1057): the programme template, edited with the edition « Programme terrain » step editor,
      // the activities offered on the spot with their prices, the items added to the common kit, then the WhatsApp welcome.
      if(!window.TriplanNextEditionProgramme?.editor)throw Error('L’éditeur du programme est indisponible. Rechargez la page.');
      programmeEditor=window.TriplanNextEditionProgramme.editor({steps:record.fieldProgramme||[],onChange:changed});
      const plan=document.createElement('fieldset');plan.className='destination-list-editor destination-field-programme-editor';plan.innerHTML='<legend>Programme terrain</legend><p class="field-hint">Jour 1 = jour du départ. Les éditions sans programme propre suivent celui-ci.</p>';plan.append(programmeEditor.root);root.append(plan);
      const offer=document.createElement('fieldset');offer.className='destination-list-editor';offer.dataset.activityList='';offer.innerHTML='<legend>Activités et tarifs</legend><div class="destination-activity-rows" data-sort-list="activities" aria-label="Activités et tarifs"></div><button type="button" class="text-button" data-author-action="add-activity">'+icon('plus')+' Ajouter une activité</button>';
      for(const value of record.fieldActivities||[])offer.querySelector('[data-sort-list]').append(activityRow(value));root.append(offer);
      const contacts=document.createElement('fieldset');contacts.className='destination-list-editor';contacts.innerHTML='<legend>Contacts importants</legend><p class="field-hint">Police, gendarmerie, urgences, autorités locales… S’ajoutent aux contacts de tous les voyages (Réglages, Module Terrain).</p><div class="destination-contact-rows" data-sort-list="contacts" aria-label="Contacts importants"></div><button type="button" class="text-button" data-author-action="add-contact">'+icon('plus')+' Ajouter un contact</button>';
      for(const value of record.fieldContacts||[])contacts.querySelector('[data-sort-list]').append(contactRow(value));root.append(contacts);syncActivities();
      const group=document.createElement('fieldset');group.className='destination-list-editor';group.dataset.listKey='fieldKit';group.innerHTML='<legend>Matériel accompagnateur</legend><p class="field-hint">S’ajoute au matériel commun à tous les voyages (Réglages, Module Terrain).</p><div data-sort-list="strings" aria-label="Matériel accompagnateur"></div><button type="button" class="text-button" data-author-action="add-string">'+icon('plus')+' Ajouter</button>';for(const value of record.fieldKit||[])group.querySelector('[data-sort-list]').append(stringRow(value));root.append(group);
      const welcome=document.createElement('label');welcome.className='field destination-welcome-field';welcome.innerHTML='Message de bienvenue WhatsApp<textarea name="fieldWelcome" rows="7" maxlength="4000">'+esc(record.fieldWelcome||'')+'</textarea><span class="field-hint">Variables : {destination}, {date_depart}, {date_retour}, {accompagnateur}, {premier_rdv}.</span>';root.append(welcome);
    }else if(section==='logistics'){
      for(const [key,label] of [['departures','Lieux de départ'],['activities','Activités']]){const group=document.createElement('div');group.className='destination-linked-group';group.dataset.linkedKey=key;group.innerHTML='<div class="destination-field-heading"><h4>'+label+'</h4>'+button('manage-catalogue','Gérer les choix globaux','sliders','data-catalogue-kind="'+key+'"')+'</div><label class="field"><span class="sr-only">'+label+'</span><select data-linked-picker>'+optionMarkup(choices(key,record[key]||[]),[],false,key==='departures'?'Ajouter un lieu…':'Ajouter une activité…')+'</select></label><div data-linked-rows></div>';root.append(group);for(const value of record[key]||[])addLinked(group,value);}
    }else if(section==='classification'){
      root.innerHTML='<div class="field-grid" data-resize-group>'+[['categoryId','destination_cat','Catégorie'],['levelId','niveau','Niveau de randonnée'],['tagIds','destination_tag','Étiquettes']].map(([key,kind,label])=>'<div class="destination-classification-field"><label class="field">'+label+'<select name="'+key+'" '+(key==='tagIds'?'multiple':'')+'>'+optionMarkup(choices(kind),record[key]??(key==='tagIds'?[]:0),key==='tagIds')+'</select></label>'+button('manage-catalogue','Gérer '+label.toLowerCase(),'sliders','data-catalogue-kind="'+kind+'"')+'</div>').join('')+'</div>';
      // Hike difficulty (#1051): only while the hike tag is selected; empty follows the Niveau.
      if(record.hikeTagId&&record.difficultyChoices)root.insertAdjacentHTML('beforeend','<fieldset class="destination-difficulty-fields" data-hike-difficulty><legend>Difficulté de la randonnée</legend><div class="field-grid" data-resize-group>'+Object.entries(difficultyLabels).map(([key,label])=>'<label class="field">'+label+'<select name="'+key+'" data-difficulty>'+optionMarkup(record.difficultyChoices[key]||[],record.difficulty?.[key]??'',false,'Selon le niveau')+'</select></label>').join('')+'</div></fieldset>');
      syncDifficulty();
    }else if(section==='faq'){
      root.innerHTML='<div data-faq-rows data-sort-list="faq" aria-label="Questions fréquentes"></div><div class="destination-inline-tools"><button type="button" class="button soft" data-author-action="add-faq">'+icon('plus')+' Question propre à cette destination</button><label class="field"><span class="sr-only">Ajouter une question globale</span><select data-faq-picker>'+optionMarkup((catalogue.faq||[]).map(item=>({id:item.id,label:item.question})),[])+'</select></label>'+button('manage-catalogue','Gérer les questions globales','globe','data-catalogue-kind="faq"')+'</div>';
      for(const value of record.qna||[])root.firstElementChild.append(faq(value));
    }else if(section==='offer'){
      root.innerHTML='<div class="field-grid" data-resize-group>'+[['price','Prix',record.price],['duration','Durée en jours',record.duration],['departureTime','Heure de départ',record.departureTime]].map(([key,label,value])=>text(key,label,value,key==='departureTime'?'time':'number')).join('')+[['advanceOverride','Avance',record.advance,record.advanceInherited],['singleOverride','Supplément single',record.singleSupplement?.amount,record.singleInherited]].map(([key,label,value])=>'<div class="destination-offer-field"><label class="field">'+label+' <small data-offer-origin="'+key+'"></small><input type="number" name="'+key+'" min="0" step="'+(key==='advanceOverride'?'1':'0.01')+'" value="'+esc(value??'')+'"></label>'+button('inherit-offer','Hériter du réglage global','rotate-left','data-offer-reset="'+key+'"')+'</div>').join('')+'</div><fieldset class="destination-payment-fields"><legend>Moyens de paiement <small data-payment-origin></small>'+button('inherit-payment','Hériter du paiement global','rotate-left')+'</legend>'+['online','transfer'].map(method=>'<label class="edition-setting-check"><input class="crm-checkbox" type="checkbox" name="payment_methods" value="'+method+'" '+(record.payment?.methods?.includes(method)?'checked':'')+'>'+({online:'En ligne',transfer:'Virement bancaire'}[method])+'</label>').join('')+'<label class="field" data-transfer-field>Virement<select name="bank_transfer_mode"><option value="instant" '+(record.payment?.bank_transfer_mode==='instant'?'selected':'')+'>Instantané avec justificatif</option><option value="manual_followup" '+(record.payment?.bank_transfer_mode==='manual_followup'?'selected':'')+'>Suivi commercial</option></select></label></fieldset>';
      for(const name of ['price','duration']){const field=root.querySelector('[name="'+name+'"]');field.required=true;field.min=name==='duration'?'1':'0';field.step=name==='duration'?'1':'0.01';if(name==='duration')field.max='365';}syncOffer();
    }else if(section==='providers'){
      // Applicability stays read-only (managed from Prestataires); one budget per grid capacity, empty = none (#890).
      const budget=record.transportBudget||{},capacities=[...new Set([...(record.transportCapacities||[]),...Object.keys(budget)].map(Number))].filter(value=>Number.isSafeInteger(value)&&value>0).sort((a,b)=>a-b);
      root.innerHTML=window.PrototypeDestinations.providers(record)+'<fieldset class="destination-budget-fields"><legend>Budget transport par véhicule (MAD)</legend><p class="field-hint">Au-dessus, le tarif apparaît en rouge dans Tarifs transport. Vide : pas de budget.</p><div class="field-grid" data-resize-group>'+capacities.map(capacity=>'<label class="field">'+capacity+' places<input type="number" name="transport_budget_'+capacity+'" data-budget-capacity="'+capacity+'" min="0" max="999999999" step="0.01" inputmode="decimal" value="'+esc(budget[capacity]??'')+'"></label>').join('')+'</div></fieldset>';
    }else if(section==='content')root.innerHTML=['description','shortDescription','notes'].map(key=>rich(key,labels[key],record[key]||'')).join('');
    else if(section==='identity'){
      root.innerHTML='<div class="field-grid" data-resize-group>'+['name','shortTitle','weekendTitle','color','accommodation','pension'].map(key=>text(key,labels[key],record[key]||'',key==='color'?'color':'text')).join('')+'</div><div data-identity-photos></div>';
      if(!window.CrmDestinationPhotos?.mount)throw Error('L’éditeur de photos est indisponible. Réessayez.');
      photoEditor=window.CrmDestinationPhotos.mount(root.querySelector('[data-identity-photos]'),{record,onChange:changed,onBusy:()=>options.busy?.(),onError:message=>options.error?.(message)});
    }
    else if(section==='videos'){const own=(record.clientVideos||[]).filter(id=>libraryVideos().some(video=>video.id===id));renderVideos(own.length?own:null);}
    else if(section==='photos'){
      if(!window.CrmDestinationPhotos?.mount)throw Error('L’éditeur de photos est indisponible. Réessayez.');
      photoEditor=window.CrmDestinationPhotos.mount(root,{record,onChange:changed,onBusy:()=>options.busy?.(),onError:message=>options.error?.(message)});
    }
    function addLinked(group,value){if([...group.querySelectorAll('[data-linked-value]')].some(node=>node.dataset.linkedValue===String(value)))return;const item=choices(group.dataset.linkedKey,[value]).find(item=>String(item.value)===String(value));const row=document.createElement('div');row.className='destination-linked-row';row.dataset.linkedValue=value;row.innerHTML='<span>'+esc(item?.label||value)+'</span>'+button('remove-linked','Retirer de cette destination','minus');group.querySelector('[data-linked-rows]').append(row);}
    function values(){
      if(section==='photos')return photoEditor.values();
      if(section==='videos')return {clientVideos:videoIds()};
      if(section==='identity')return {...Object.fromEntries([...root.querySelectorAll('.field-grid input[name]')].map(input=>[input.name,input.value])),...photoEditor.values()};
      if(section==='offer')return {price:Number(root.querySelector('[name=price]').value),duration:Number(root.querySelector('[name=duration]').value),departureTime:root.querySelector('[name=departureTime]').value,advanceOverride:offerOverride.advanceOverride?Number(root.querySelector('[name=advanceOverride]').value):null,singleOverride:offerOverride.singleOverride?Number(root.querySelector('[name=singleOverride]').value):null,paymentConfig:{mode:paymentMode,methods:[...root.querySelectorAll('[name=payment_methods]:checked')].map(input=>input.value),bank_transfer_mode:root.querySelector('[name=bank_transfer_mode]').value}};
      if(section==='program')return {days:[...root.querySelector('[data-sort-list="days"]').children].filter(node=>node.dataset.sortItem==='days').map(readDay)};
      if(section==='lists')return Object.fromEntries([...root.querySelectorAll('[data-list-key]')].map(group=>[group.dataset.listKey,[...group.querySelectorAll('[data-list-value]')].map(input=>input.value).filter(value=>value.trim()!=='')]));
      if(section==='field')return {fieldKit:[...root.querySelectorAll('[data-list-key="fieldKit"] [data-list-value]')].map(input=>input.value).filter(value=>value.trim()!==''),fieldWelcome:root.querySelector('[name="fieldWelcome"]').value,
        fieldActivities:[...root.querySelectorAll('[data-sort-item="activities"]')].map(node=>({...Object.fromEntries(['nom','prix','prix_achat'].map(key=>[key,node.querySelector('[data-activity="'+key+'"]').value.trim()])),prestataire_id:Number(node.querySelector('[data-activity="prestataire_id"]').value)||null})).filter(row=>row.nom||row.prix||row.prix_achat),
        fieldContacts:[...root.querySelectorAll('[data-sort-item="contacts"]')].map(node=>Object.fromEntries(['nom','telephone','note'].map(key=>[key,node.querySelector('[data-contact="'+key+'"]').value.trim()]))).filter(row=>row.nom||row.telephone||row.note),
        fieldProgramme:programmeEditor.values()};
      if(section==='logistics')return Object.fromEntries([...root.querySelectorAll('[data-linked-key]')].map(group=>[group.dataset.linkedKey,[...group.querySelectorAll('[data-linked-value]')].map(node=>node.dataset.linkedValue)]));
      if(section==='classification'){
        const result={categoryId:Number(root.querySelector('[name=categoryId]').value),levelId:Number(root.querySelector('[name=levelId]').value),tagIds:[...root.querySelector('[name=tagIds]').selectedOptions].map(option=>Number(option.value)).filter(Boolean)};
        if(hike())result.difficulty=Object.fromEntries([...root.querySelectorAll('[data-difficulty]')].map(select=>[select.name,select.value===''?null:Number(select.value)]));
        return result;
      }
      if(section==='faq')return {qna:[...root.querySelector('[data-faq-rows]').children].filter(node=>node.hasAttribute('data-faq-row')).map(readFaq)};
      if(section==='providers')return {transportBudget:Object.fromEntries([...root.querySelectorAll('[data-budget-capacity]')].map(input=>[input.dataset.budgetCapacity,input.value.trim()]))};
      if(section==='content')return Object.fromEntries([...root.querySelectorAll('[data-author-rich]')].map(node=>[node.dataset.authorRich,getRich(node)]));
      return Object.fromEntries([...root.querySelectorAll('input[name]')].map(input=>[input.name,input.value]));
    }
    function hike(){const tags=root.querySelector('[name=tagIds]');return Boolean(tags&&root.querySelector('[data-hike-difficulty]')&&[...tags.selectedOptions].some(option=>Number(option.value)===Number(record.hikeTagId)));}
    function syncDifficulty(){const fields=root.querySelector('[data-hike-difficulty]');if(fields)fields.hidden=!hike();}
    function syncOffer(){if(section!=='offer')return;for(const name of ['advanceOverride','singleOverride']){root.querySelector('[data-offer-origin="'+name+'"]').textContent=offerOverride[name]?'Personnalisé':'Hérité';root.querySelector('[data-offer-reset="'+name+'"]').hidden=!offerOverride[name];root.querySelector('[name="'+name+'"]').required=offerOverride[name];}root.querySelector('[data-payment-origin]').textContent=paymentMode==='override'?'Personnalisé':'Hérité';root.querySelector('[data-author-action="inherit-payment"]').hidden=paymentMode!=='override';root.querySelector('[data-transfer-field]').hidden=!root.querySelector('[name=payment_methods][value=transfer]').checked;}
    root.addEventListener('input',event=>{if(section==='offer'){if(Object.hasOwn(offerOverride,event.target.name))offerOverride[event.target.name]=true;if(['payment_methods','bank_transfer_mode'].includes(event.target.name))paymentMode='override';syncOffer();}const caption=event.target.name==='day_title'?event.target.closest('[data-sort-item="days"]')?.querySelector('[data-day-caption]'):event.target.name==='question'?event.target.closest('[data-faq-row]')?.querySelector('[data-faq-caption]'):null;if(caption)caption.textContent=event.target.value||'Sans titre';changed();});
    root.addEventListener('input',event=>{const field=event.target.closest('[data-author-rich="activity"]');if(field)field.closest('[data-sort-item="items"]').querySelector('[data-item-caption]').textContent=stepCaption(getRich(field));});
    root.addEventListener('change',event=>{if(event.target.name==='tagIds')syncDifficulty();if(section==='offer'&&['payment_methods','bank_transfer_mode'].includes(event.target.name)){paymentMode='override';syncOffer();}if(event.target.matches('[data-linked-picker]')&&event.target.value){addLinked(event.target.closest('[data-linked-key]'),event.target.value);event.target.value='';}if(event.target.matches('[data-faq-picker]')&&event.target.value){const item=catalogue.faq.find(item=>String(item.id)===event.target.value);if(item)root.querySelector('[data-faq-rows]').append(faq({...item,globalId:String(item.id)}));event.target.value='';enhance();}changed();});
    root.addEventListener('click',async event=>{
      const control=event.target.closest('[data-author-action]');if(!control||control.disabled||root.closest('[inert]'))return;event.preventDefault();event.stopPropagation();const action=control.dataset.authorAction,item=control.closest('[data-sort-item],[data-faq-row]');
      try{
        if(action==='add-day')root.querySelector('[data-sort-list="days"]').append(day());
        else if(action==='insert-after'&&item){
          const kind=item.dataset.sortItem,created=kind==='days'?day():kind==='items'?step():stringRow('');item.after(created);enhance();
          created.querySelector(kind==='days'?'[name="day_title"]':kind==='items'?'[data-wys-editor]':'input')?.focus({preventScroll:true});changed();return;
        }
        else if(action==='inherit-offer'){const name=control.dataset.offerReset;offerOverride[name]=false;root.querySelector('[name="'+name+'"]').value=(name==='advanceOverride'?record.advanceInherited:record.singleInherited)??'';syncOffer();}
        else if(action==='inherit-payment'){if(!record.paymentInherited?.methods)throw Error('Le paiement hérité est indisponible. Relisez la fiche.');paymentMode='inherit';root.querySelectorAll('[name=payment_methods]').forEach(input=>input.checked=record.paymentInherited.methods.includes(input.value));root.querySelector('[name=bank_transfer_mode]').value=record.paymentInherited.bank_transfer_mode;syncOffer();}
        else if(action==='add-step'){const day=control.closest('[data-sort-item="days"]'),created=step();day.open=true;day.querySelector('[data-sort-list="items"]').append(created);enhance();created.querySelector('[data-wys-editor]')?.focus();}
        else if(action==='toggle-day'||action==='toggle-item'){item.open=!item.open;return;}
        else if(action==='toggle-children'){const children=[...item.querySelectorAll('[data-sort-item="items"]')],open=children.some(child=>!child.open);if(open)item.open=true;children.forEach(child=>child.open=open);return;}
        else if(action==='add-string')control.closest('[data-list-key]').querySelector('[data-sort-list]').append(stringRow(''));
        else if(action==='add-activity'){if(root.querySelectorAll('[data-sort-item="activities"]').length>=MAX_ACTIVITIES)return;const created=activityRow();root.querySelector('[data-sort-list="activities"]').append(created);syncActivities();created.querySelector('input').focus({preventScroll:true});}
        else if(action==='add-contact'){if(root.querySelectorAll('[data-sort-item="contacts"]').length>=MAX_CONTACTS)return;const created=contactRow();root.querySelector('[data-sort-list="contacts"]').append(created);syncActivities();created.querySelector('input').focus({preventScroll:true});}
        else if(action==='add-faq')root.querySelector('[data-faq-rows]').append(faq());
        else if(action==='duplicate'&&item){const next=item.dataset.faqRow!==undefined?faq({...readFaq(item),globalId:''}):item.dataset.sortItem==='days'?day(readDay(item)):item.dataset.sortItem==='items'?step({...readStep(item),images:item.querySelector('.destination-step-gallery').__images}):stringRow(item.querySelector('input').value);item.after(next);}
        else if(action==='remove'&&item){
          if(options.confirm&&!await options.confirm('Supprimer cet élément ?','Il sera retiré après l’enregistrement de la section.'))return;
          // An activity or contact row hands keyboard focus to its neighbour, else to its « Ajouter » button.
          const kind=item.dataset.sortItem,adder={activities:'add-activity',contacts:'add-contact'}[kind];
          const next=adder?[item.nextElementSibling,item.previousElementSibling].find(node=>node?.dataset.sortItem===kind)?.querySelector('input')||root.querySelector('[data-author-action="'+adder+'"]'):null;
          item.remove();syncActivities();next?.focus({preventScroll:true});
        }
        else if(action==='remove-linked')control.closest('[data-linked-value]').remove();
        else if(action==='own-videos'){renderVideos(libraryVideos().filter(video=>video.common).map(video=>video.id));focusAction('common-videos');}
        else if(action==='common-videos'){renderVideos(null);focusAction('own-videos');}
        else if(action==='add-video'){renderVideos([...videoIds(),control.dataset.video]);focusAction('remove-video',control.dataset.video);}
        else if(action==='remove-video'){const id=item.dataset.videoId;renderVideos(videoIds().filter(value=>value!==id));focusAction('add-video',id);}
        else if(action==='gallery'){
          if(!window.CrmMediaLibrary?.pick)throw Error('La médiathèque est indisponible. Réessayez.');const target=item.querySelector('.destination-step-gallery');busy=true;options.busy?.();
          const images=await window.CrmMediaLibrary.pick({multiple:true,selectedIds:(target.__images||[]).map(image=>image.id),recordId:record.id,scope:options.scope||'destination',anchor:control});if(!dead&&images)gallery(target,images);
        }else if(['manage-catalogue','global-faq','promote-faq'].includes(action)){
          busy=true;options.busy?.();await options.manage?.(control.dataset.catalogueKind||'faq',action==='global-faq'?readFaq(item):action==='promote-faq'?{...readFaq(item),promote:true}:null);return;
        }else return;
        enhance();changed();
      }catch(error){options.error?.(error.message);}finally{busy=false;options.busy?.();if(control.dataset.catalogueKind==='videos')focusAction('manage-catalogue');}
    });
    function move(node,target,before,animate=true){
      if(before===node||node.parentElement===target&&(before||null)===node.nextElementSibling)return;
      const motion=animate&&window.PrototypeMotion?.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Only direct peers move independently. Measuring descendants animates them
      // twice, and alternating rect reads/animation writes forces repeated layout.
      const peers=motion?[...new Set([...node.parentElement.children,...target.children])].filter(item=>item.dataset.sortItem===node.dataset.sortItem):[];
      const old=peers.map(item=>({item,rect:item.getBoundingClientRect()}));target.insertBefore(node,before||null);
      const moves=old.map(({item,rect})=>{const next=item.getBoundingClientRect();return {item,x:rect.left-next.left,y:rect.top-next.top};});
      for(const {item,x,y} of moves)if(x||y)window.PrototypeMotion.animate(item,[{transform:'translate('+x+'px,'+y+'px)'},{transform:'none'}],{duration:180});changed();
    }
    root.addEventListener('keydown',event=>{const handle=event.target.closest('[data-author-drag]');if(!handle||handle.disabled||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;const node=handle.closest('[data-sort-item]'),kind=node.dataset.sortItem;event.preventDefault();if(['ArrowUp','ArrowDown'].includes(event.key)){const sibling=event.key==='ArrowUp'?node.previousElementSibling:node.nextElementSibling;if(sibling?.dataset.sortItem===kind)move(node,node.parentElement,event.key==='ArrowUp'?sibling:sibling.nextSibling,false);}else if(kind==='items'){const current=node.closest('[data-sort-item="days"]'),other=event.key==='ArrowLeft'?current.previousElementSibling:current.nextElementSibling;if(other?.dataset.sortItem==='days'){other.open=true;move(node,other.querySelector('[data-sort-list="items"]'),null,false);}}handle.focus();});
    const clearDrag=()=>{if(!drag)return;drag.node.classList.remove('destination-drag-source');drag.ghost?.remove();drag.marker?.remove();if(drag.handle.hasPointerCapture?.(drag.id))drag.handle.releasePointerCapture(drag.id);drag=null;};
    root.addEventListener('pointerdown',event=>{const handle=event.target.closest('[data-author-drag]');if(!handle||handle.disabled||event.button!==0)return;const node=handle.closest('[data-sort-item]');drag={node,handle,x:event.clientX,y:event.clientY,id:event.pointerId};handle.setPointerCapture?.(event.pointerId);});
    root.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.id)return;if(!drag.ghost&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5)return;event.preventDefault();if(!drag.ghost){const rect=drag.node.getBoundingClientRect(),summary=drag.node.querySelector(':scope > summary');drag.ghost=drag.node.cloneNode(!summary);if(summary)drag.ghost.append(summary.cloneNode(true));drag.ghost.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));drag.ghost.querySelectorAll('.destination-insert-after').forEach(node=>node.remove());drag.ghost.inert=true;drag.ghost.setAttribute('aria-hidden','true');drag.ghost.classList.add('destination-drag-ghost');Object.assign(drag.ghost.style,{width:rect.width+'px',left:rect.left+'px',top:rect.top+'px'});document.body.append(drag.ghost);drag.node.classList.add('destination-drag-source');drag.marker=document.createElement('div');drag.marker.className='destination-drop-line';}
      drag.ghost.style.transform='translate('+(event.clientX-drag.x)+'px,'+(event.clientY-drag.y)+'px)';const hit=document.elementFromPoint(event.clientX,event.clientY);if(!hit||!root.contains(hit))return;const kind=drag.node.dataset.sortItem;
      if(kind==='items'){const day=hit.closest('[data-sort-item="days"]');if(day)day.open=true;}
      const list=hit.closest('[data-sort-list="'+kind+'"]')||(kind==='items'?hit.closest('[data-sort-item="days"]')?.querySelector('[data-sort-list="items"]'):null);if(!list||drag.node.contains(list)||kind==='strings'&&list!==drag.node.parentElement)return;
      // The insertion line adds a grid gap: a stationary pointer can then hit the
      // list itself. Resolve every gap against row geometry, never as an append.
      const before=[...list.children].find(item=>{if(item===drag.node||item.dataset.sortItem!==kind)return false;const rect=item.getBoundingClientRect();return event.clientY<rect.top+rect.height/2;})||null;if(drag.target!==list||drag.before!==before){drag.target=list;drag.before=before;list.insertBefore(drag.marker,before);}
    });
    root.addEventListener('pointerup',event=>{if(!drag||event.pointerId!==drag.id)return;const current=drag;clearDrag();if(current.target&&!current.handle.disabled)move(current.node,current.target,current.before?.isConnected?current.before:null);});
    root.addEventListener('pointercancel',clearDrag);
    function disclosureState(node){
      const kind=node.dataset.sortItem;if(!['days','items'].includes(kind))return;
      const toggle=node.querySelector(':scope > summary [data-author-action="toggle-'+(kind==='days'?'day':'item')+'"]');
      if(toggle){toggle.setAttribute('aria-expanded',String(node.open));toggle.setAttribute('aria-label',(node.open?'Replier ':'Déplier ')+(kind==='days'?'ce jour':'cette étape'));toggle.title=toggle.getAttribute('aria-label');}
      const day=kind==='days'?node:node.closest('[data-sort-item="days"]'),button=day?.querySelector(':scope > summary [data-author-action="toggle-children"]');
      if(button){const open=[...day.querySelectorAll('[data-sort-item="items"]')].some(item=>!item.open);button.innerHTML=icon(open?'angles-down':'angles-up');button.title=button.ariaLabel=(open?'Déplier':'Replier')+' les étapes de ce jour';}
    }
    root.addEventListener('toggle',event=>disclosureState(event.target),true);
    root.querySelectorAll('[data-sort-item]').forEach(disclosureState);
    // The programme template names its first invalid field (« Étape 2 : … ») before the browser checks the rest.
    enhance();return {root,values,validate:()=>programmeEditor?programmeEditor.validate():true,
      // The page lock enables every control; the step and activity limits are applied again on top of it.
      lock(locked){programmeEditor?.lock(locked);if(!locked)syncActivities();},busy:()=>busy||!!photoEditor?.busy(),
      refreshVideos(next){const ids=root.dataset.videosOwn?videoIds():null;catalogue=next;renderVideos(ids?.filter(id=>libraryVideos().some(video=>video.id===id))??null);enhance();changed();},refreshCatalogue(next){
      catalogue=next;window.PrototypeControls?.release(root);
      // #1859: a renamed or merged departure keeps its place in this draft, once.
      for(const [from,to] of next.renames||[]){const rows=[...root.querySelectorAll('[data-linked-key="departures"] [data-linked-value]')],old=rows.find(node=>node.dataset.linkedValue===from);if(old){if(rows.some(node=>node.dataset.linkedValue===to))old.remove();else old.dataset.linkedValue=to;}}
      root.querySelectorAll('[data-linked-key]').forEach(group=>{const key=group.dataset.linkedKey,selected=[...group.querySelectorAll('[data-linked-value]')].map(node=>node.dataset.linkedValue);group.querySelector('[data-linked-picker]').innerHTML=optionMarkup(choices(key,selected),[],false,key==='departures'?'Ajouter un lieu…':'Ajouter une activité…');group.querySelectorAll('[data-linked-value]').forEach(node=>{node.firstElementChild.textContent=choices(key,selected).find(item=>String(item.value)===node.dataset.linkedValue)?.label||node.dataset.linkedValue;});});
      for(const [name,kind] of [['categoryId','destination_cat'],['levelId','niveau'],['tagIds','destination_tag']]){const select=root.querySelector('[name="'+name+'"]');if(select){const selected=[...select.selectedOptions].map(item=>item.value);select.innerHTML=optionMarkup(choices(kind,selected),name==='tagIds'?selected:selected[0],name==='tagIds');}}
      const picker=root.querySelector('[data-faq-picker]');if(picker)picker.innerHTML=optionMarkup((next.faq||[]).map(item=>({id:item.id,label:item.question})),[]);
      root.querySelectorAll('[data-faq-row][data-global-id]').forEach(node=>{const row=(next.faq||[]).find(row=>String(row.id)===node.dataset.globalId);if(row){const replacement=faq({...row,globalId:String(row.id)});replacement.open=node.open;node.replaceWith(replacement);}});enhance();
    },destroy(){dead=true;clearDrag();photoEditor?.destroy();}};
  }
  window.TriplanDestinationEditor={create};
})();
