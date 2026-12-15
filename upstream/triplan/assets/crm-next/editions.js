/* Edition workspace renderer. Every value comes from the canonical server record.
   Managers get the live WhatsApp group block (edition-whatsapp-group.js, #639); the field
   programme block (edition-field-programme.js, #832), the field cash block (edition-field-payments.js,
   #833), the field activities block (edition-field-activities.js, #834), the field expenses block
   (edition-field-expenses.js, #835), the calls before the trip (edition-field-calls.js, #836) and the trip's
   bilan with its validation and closing (edition-field-bilan.js, #837) show when the field module is on. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const known=value=>value!==null&&value!==undefined&&value!=='';
  const value=number=>known(number)?esc(number):'—';
  const amount=number=>known(number)&&Number.isFinite(Number(number))?new Intl.NumberFormat('fr-MA',{maximumFractionDigits:2}).format(Number(number))+' MAD':'—';
  const date=day=>window.TriplanNextFormat?.date(day)||value(day);
  const action=(name,label,enabled)=>enabled?'<button type="button" class="icon-button" data-action="'+name+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon('pen')+'</button>':'';
  const heading=(label,extra='')=>'<div class="card-heading"><h3>'+label+'</h3>'+extra+'</div>';
  const definition=(label,content)=>'<div><dt>'+esc(label)+'</dt><dd>'+content+'</dd></div>';
  const cell=(name,content)=>'<div data-workspace-scalar="'+name+'">'+content+'</div>';
  const price=(name,number,overridden)=>'<strong data-workspace-price="'+name+'">'+amount(number)+'</strong><small class="edition-value-origin" data-workspace-price-origin="'+name+'">'+(overridden?'Personnalisé':'Hérité')+'</small>';
  const toggle=(name,label,record,checked,enabled)=>'<label class="field edition-header-toggle workspace-header-toggle"><span>'+label+'</span><input class="crm-toggle" type="checkbox" role="switch" data-edition-'+name+'="'+Number(record.id)+'" data-initial-checked="'+String(checked)+'" aria-label="'+label+'" '+(checked?'checked ':'')+(enabled?'':'disabled')+'></label>';
  const pending=()=>'<div class="edition-pool-loading" role="status"><span class="sr-only">Chargement de la section…</span><span class="skeleton-bar" aria-hidden="true"></span><span class="skeleton-bar" aria-hidden="true"></span></div>';
  const status=record=>'<span class="status-cell '+({youvip:'youvip',business:'business',available:'confirmed',unavailable:'canceled',current:'current_trip',ended:'past_trip',canceled:'canceled',trash:'canceled',draft:'unpaid'}[record.statusCategory]||'new')+'">'+esc(record.statusLabel||'Statut non renseigné')+'</span>';
  function travelers(rows,{loading=false,error=''}={}){
    if(loading)return pending();
    if(error)return '<p role="alert">'+esc(error)+'</p><button type="button" class="button compact" data-action="edition-travelers-retry">Réessayer</button>';
    if(!Array.isArray(rows))return '<p class="edition-section-state">Les voyageurs n’ont pas encore été chargés.</p>';
    if(!rows.length)return window.PrototypeRecords?.empty({title:'Aucun voyageur',detail:'',action:null,glyph:'users'})||'<p>Aucun voyageur</p>';
    // Departure check-ins from the field app (#831), once the accompagnateur has started them.
    const arrived=rows.filter(row=>row.checkedIn===true).length;
    const summary=arrived?'<p class="edition-checkins">'+icon('circle-check')+' '+arrived+' / '+rows.length+' arrivés au départ</p>':'';
    const rendered=rows.map(row=>'<button type="button" class="history-lead" data-lead="'+Number(row.id)+'" aria-label="Ouvrir le lead '+Number(row.id)+'"><span class="history-symbol">'+icon('user')+'</span><span><strong>'+esc(row.name||row.full_name||'Nom non renseigné')+'</strong><small>N° '+Number(row.id)+(row.checkedIn===true?' · <span class="edition-arrived">'+icon('circle-check')+' Arrivé au départ</span>':'')+(row.fieldState==='abandon'?' · <span class="edition-field-state">'+icon('person-walking-arrow-right')+' Abandon (terrain)</span>':row.fieldState==='ne_repond_pas'?' · <span class="edition-field-state">'+icon('phone-slash')+' Ne répond pas (terrain)</span>':'')+'</small></span>'+(row.statusLabel||row.status?'<span class="status-cell '+esc(row.statusSlug||'new')+'">'+esc(row.statusLabel||row.status)+'</span>':'')+icon('arrow-up-right-from-square')+'</button>').join('');
    return summary+rendered;
  }
  function render(record,options={}){
    const canEdit=record.canEdit===true&&!record.trashed,planning=record.teamPlanning||{},methods=Array.isArray(record.effective_payment_methods)?record.effective_payment_methods:[],transfer=record.effective_bank_transfer_mode;
    const methodsLabel=Array.isArray(methods)?methods.map(method=>({online:'En ligne',transfer:'Virement bancaire'}[method]||method)).join(' · '):'';
    const planningState=planning.visible===false?'Planning privé':planning.published===true?'Publié':planning.published===false?'Brouillon':'Non renseigné';
    const planningAction=canEdit&&planning.canManage?'<button type="button" class="icon-button" data-edition-planning="'+Number(record.id)+'" aria-label="'+(planning.published?'Remettre le planning en brouillon':'Publier le planning à l’équipe')+'" title="'+(planning.published?'Remettre en brouillon':'Publier le planning')+'">'+icon(planning.published?'eye-slash':'paper-plane')+'</button>':'';
    const custom=Array.isArray(record.customOptions)?record.customOptions:[];
    const customMarkup=custom.length?'<details class="edition-options"><summary>Options de la destination</summary><dl class="identity-read workspace-facts">'+custom.map(option=>definition(option.label||option.slug,esc((option.values||[]).join(' · '))||'—')).join('')+'</dl></details>':'';
    const settings=action('edition-pricing','Modifier la réservation et les tarifs',canEdit);
    const start=record.date||record.start,end=record.lastDay||record.end;
    const dates='<span class="edition-date-range"><time datetime="'+esc(start||'')+'">'+date(start)+'</time><span aria-hidden="true">→</span><span class="sr-only">au</span><time datetime="'+esc(end||'')+'">'+date(end)+'</time></span>';
    const destination=Number(record.destinationId)>0?'<button type="button" class="icon-button" data-destination="'+Number(record.destinationId)+'" aria-label="Ouvrir la destination" title="Ouvrir la destination">'+icon('arrow-up-right-from-square')+'</button>':'';
    const group=record.whatsapp_group||{},whatsapp=record.whatsapp||group.link||'';
    const whatsappLink=/^https:\/\/chat\.whatsapp\.com\/[^\s]+$/i.test(whatsapp)?'<a class="icon-button" href="'+esc(whatsapp)+'" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir le groupe WhatsApp" title="Ouvrir le groupe WhatsApp">'+icon('arrow-up-right-from-square')+'</a>':'';
    const travelerTotal=record.reservations??null;
    const past=record.isPast===true||record.lifecycle_status==='ended'||record.statusCategory==='ended';
    // Private YouVIP and Business trips (#512) have no sale, featured flag, booking form or travelers.
    const privateTrip=record.privateTrip===true,type=window.TriplanNextEditions?.tripKinds?.[record.kind]||{label:'YouVIP',icon:'gem'};
    // The rooms the trip uses in each linked hébergement's plan (#1165), after « Hébergement »; filled by edition-rooms.js.
    const rooms=!privateTrip&&!record.trashed&&window.TriplanNextConfig?.canEditEditions===true?'<section class="card" data-edition-block="chambres" data-next-edition-rooms></section>':'';
    const controls=past||privateTrip?'':toggle('sale','En vente',record,record.onSale===true||record.saleStatus==='available',canEdit&&record.statusCategory!=='canceled'&&record.statusCategory!=='current')+toggle('featured','Édition phare',record,record.featured===true,canEdit);
    return '<div class="edition-workspace" data-edition-workspace="'+Number(record.id)+'">'+
      '<section class="card edition-identity"><div class="identity-top"><span class="avatar">'+icon(privateTrip?type.icon:'calendar-days')+'</span><div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">'+esc(record.trip||record.short_title||'Édition n° '+record.id)+'</h2>'+destination+status(record)+'</div><div class="subtitle">'+dates+'</div></div><div class="identity-actions"><span class="record-id">N° '+Number(record.id)+'<button type="button" class="copy-id" data-record-copy-id="'+Number(record.id)+'" aria-label="Copier le numéro de l’édition">'+icon('copy')+'</button></span></div></div><div class="edition-stats workspace-overview" data-resize-group>'+(privateTrip?'<div class="edition-objective"><span>Personnes</span>'+cell('places','<strong>'+value(record.places??record.capacity)+'</strong>')+'</div><div><span>Demande</span><strong>'+(record.tripLead?'<button type="button" class="table-contact-link" data-lead="'+Number(record.tripLead)+'">N° '+Number(record.tripLead)+'</button>':'Aucune')+'</strong></div>':'<div class="edition-objective"><span>Objectif</span>'+cell('places','<strong>'+value(record.places??record.capacity)+'</strong>')+'</div><div><span>Réservations</span><strong>'+value(travelerTotal)+'</strong></div><div><span>Confirmés</span><strong>'+value(record.confirmed)+'</strong></div><div><span>Restantes</span><strong>'+value(record.available)+'</strong></div>')+(controls?'<div class="workspace-header-toggles">'+controls+'</div>':'')+'</div></section>'+
      '<div class="edition-details">'+
      (privateTrip?'<section class="card" data-edition-block="private">'+heading('Voyage '+type.label,action('edition-private','Modifier le voyage '+type.label,canEdit))+'<dl class="identity-read workspace-facts">'+definition('Lieu',esc(record.place)||'—')+definition('Dates',dates)+definition('Personnes',value(record.places))+definition('Demande',record.tripLead?'<button type="button" class="table-contact-link" data-lead="'+Number(record.tripLead)+'">'+esc(record.tripLeadLabel||'Lead n° '+record.tripLead)+'</button>':'Aucune')+'</dl><p class="edition-section-state">Voyage privé : jamais mis en vente ni affiché sur le site.</p></section>':'')+
      (privateTrip?'':'<section class="card" data-edition-block="pricing">'+heading('Réservation et tarifs',settings)+'<div data-edition-pricing-content><dl class="workspace-facts edition-pricing" data-resize-group>'+definition('Prix',price('price',record.differentPrice?record.price:record.destinationPrice,record.differentPrice))+definition('Avance',price('advance',known(record.advanceOverride)?record.advanceOverride:record.destinationAdvance,known(record.advanceOverride)))+definition('Supplément single',price('singleSupplement',known(record.singleSupplement)?record.singleSupplement:record.singleSupplementInherited?.amount,known(record.singleSupplement)))+'</dl><dl class="identity-read workspace-facts edition-payment-summary">'+definition('Paiement',esc(methodsLabel)||'—')+definition('Configuration',record.payment_config_mode==='override'?'Personnalisée':record.payment_config_mode==='inherit'?'Héritée':'—')+(methods.includes('transfer')?definition('Virement',transfer==='instant'?'Instantané · blocage avec justificatif':transfer==='manual_followup'?'Suivi commercial sans blocage':'—'):'')+'</dl>'+customMarkup+'</div></section>')+
      '<section class="card edition-team" data-edition-block="team">'+heading('Équipe','<span class="badge">'+planningState+'</span>'+planningAction)+'<div class="edition-team-pool" data-workspace-team>'+pending()+'</div></section>'+
      [['transport','Transport'],['hebergement','Hébergement'],['guide','Guides']].map(([kind,title])=>('<section class="card edition-resources" data-edition-block="'+kind+'">'+heading(title)+'<div class="edition-resource-pool" data-workspace-resource="'+kind+'">'+pending()+'</div></section>')+(kind==='hebergement'?rooms:'')).join('')+
      (record.canManage===true&&!record.trashed?'<section class="card" data-edition-block="communication" data-next-edition-wa></section>':'<section class="card" data-edition-block="communication">'+heading('Groupe WhatsApp',whatsappLink)+'<dl class="identity-read workspace-facts">'+definition('Groupe WhatsApp',esc(group.label|| (whatsapp?'Lien enregistré':'Lien non renseigné')))+(whatsapp?definition('Lien',esc(whatsapp)):'')+'</dl></section>')+
      (privateTrip?'':'<section class="card" data-edition-block="form">'+heading('Formulaire de réservation',action('edition-form','Configurer le formulaire de cette édition',canEdit))+'<dl class="identity-read workspace-facts">'+definition('Héritage','Destination')+definition('Niveau','Cette édition')+'</dl></section>')+
      '<section class="card edition-notes" data-edition-block="notes">'+heading('Notes opérationnelles')+cell('notes',known(record.notes)?'<p class="edition-note-text">'+esc(record.notes)+'</p>':'<span class="edition-section-state">Aucune note</span>')+'</section>'+
      // The accompagnateur's calls before the trip (#836), filled by edition-field-calls.js when the field module is on.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed?'<section class="card" data-edition-block="appels" data-next-edition-calls></section>':'')+
      // Field programme and consignes (#832), filled by edition-field-programme.js when the field module is on.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed?'<section class="card" data-edition-block="programme" data-next-edition-programme></section>':'')+
      // Cash the field collected from each client (#833), filled by edition-field-payments.js.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed&&!privateTrip?'<section class="card" data-edition-block="encaissements" data-next-edition-cash></section>':'')+
      // Activities the field noted for each client (#834), filled by edition-field-activities.js.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed&&!privateTrip?'<section class="card" data-edition-block="activites" data-next-edition-activities></section>':'')+
      // What the accompagnateur spent, against the budget the office sets here (#835), filled by edition-field-expenses.js.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed&&!privateTrip?'<section class="card" data-edition-block="depenses" data-next-edition-expenses></section>':'')+
      // The trip's bilan, validated then closed by the organisation (#837), filled by edition-field-bilan.js.
      (window.TriplanNextConfig?.fieldProgramme===true&&!record.trashed&&!privateTrip?'<section class="card" data-edition-block="bilan" data-next-edition-bilan></section>':'')+
      (privateTrip?'':'<section class="card contact-history" data-edition-block="travelers">'+heading('Voyageurs <span class="count">'+value(travelerTotal)+'</span>')+'<div class="edition-travelers" data-edition-travelers>'+travelers(options.travelers,{loading:options.travelersLoading,error:options.travelersError,total:travelerTotal})+'</div></section>')+
      // Who sleeps where in the rooms chosen in « Chambres » (#1166), filled by edition-placement.js; hidden while none is chosen.
      (!privateTrip&&record.canEdit===true&&window.TriplanNextConfig?.canManageRecords===true?'<section class="card" data-edition-block="placement" data-next-edition-placement hidden></section>':'')+
      (!privateTrip&&record.canEdit===true&&window.TriplanNextConfig?.canManageRecords===true?'<section class="card" data-edition-block="rooming" data-next-edition-rooming></section>':'')+
      (record.canManage===true?'<section data-edition-block="comments" data-next-comments></section>':'')+'</div></div>';
  }
  window.PrototypeEditions={render,travelers};
})();
