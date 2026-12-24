/* « Terrain » (#830): the accompagnateur's trips on a phone, from the field API through field-sync.js. Money stays
   server-computed. Opening a trip enters field mode (#1056): the CRM menu and header give way to the trip's header
   (short name, dates, the sync icon and « Clôturer ») and five icon tabs: Préparation (kit, provider calls and the
   WhatsApp welcome message, #836, #1057), Présences (#831, #1059), Programme (#832), Activités (#834, #1060) and
   Paiements (#833, #1062); a floating button opens the expenses (#835). Entries go through the outbox and show at once
   (2026-12-08): a toast over the tabs offers to undo them. A sideways swipe moves between tabs; a traveller swiped to
   the left shows their options. The closure (#837, #1063) is sent online, once every entry is sent, with what was
   paid to each provider. A private YouVIP or Business trip linked to a destination (#1500) carries fewer `modules`: only
   Préparation (its kit) and Programme (the destination's programme, its team and the important contacts). */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const STATUS={preparation:'Préparation',terrain:'Sur le terrain',soumis:'Clôture à valider',valide:'Validé',cloture:'Clôturé'};
  const ROLES={transport:'Transport',hebergement:'Hébergement',guide:'Guide',activite:'Activités',restaurant:'Restauration',chauffeur:'Chauffeur',autre:'Autre'};
  const ROOMS={double:'Double',triple:'Triple',twin:'Twin',suite:'Suite',double_single:'Double à usage single',autre:'Autre'};
  const REASONS={edition_cloturee:'voyage clôturé',acces_refuse:'accès retiré',unknown_type:'saisie inconnue',missing_uuid:'saisie invalide',voyageur_hors_voyage:'voyageur retiré du voyage',voyage_prive:'fermé sur un voyage privé',consigne_inconnue:'consigne retirée par le bureau',montant_invalide:'montant invalide',type_invalide:'type d’encaissement inconnu',mode_invalide:'mode de paiement inconnu',equipe_sans_encaissement:'pas d’encaissement pour l’équipe',raison_manquante:'raison manquante',cible_inconnue:'saisie introuvable',cible_bureau:'paiement du bureau',deja_annulee:'déjà annulée',activite_manquante:'activité sans nom',prix_invalide:'prix invalide',equipe_sans_activite:'pas d’activité pour l’équipe',categorie_invalide:'catégorie inconnue',libelle_manquant:'libellé manquant',prestataire_hors_voyage:'prestataire retiré du voyage',prestataire_invalide:'prestataire invalide',ville_invalide:'point de départ invalide',compte_invalide:'destinataire inconnu',etat_invalide:'état inconnu',materiel_invalide:'matériel invalide',materiel_inconnu:'matériel retiré par le bureau',non_autorise:'non autorisé',administrateur_invalide:'administrateur invalide',accompagnateur_invalide:'accompagnateur invalide',destinataire_invalide:'destinataire invalide',hors_voyage:'pas dans ce voyage',edition_invalide:'voyage invalide',pas_accompagnateur_du_voyage:'réservé aux accompagnateurs du voyage',tresorier_existant:'trésorerie déjà prise',pas_tresorier:'vous ne tenez pas la trésorerie',passation_en_attente:'une passation attend déjà',mouvement_inconnu:'mouvement introuvable',mouvement_annule:'mouvement annulé',date_invalide:'date invalide',uuid_invalide:'saisie invalide',refuse:'refusée'};
  const CASH_TYPES={reliquat:'Reste du voyage',acompte:'Acompte',activite:'Activité',extra:'Extra',ecom:'Paiement en ligne',virement:'Virement'};
  const CASH_MODES={espece:'Espèces',virement:'Virement',carte:'Carte',payzone:'En ligne',autre:'Autre'};
  /** The field takes cash or a bank transfer (2026-12-08); the type follows what is owed, the trip first. */
  const FIELD_MODES=['espece','virement'];
  /** The reason sent when « Annuler » on the toast cancels an entry just noted. */
  const UNDO_REASON='Annulé à la saisie';
  const CANCEL_REASONS=['Doublon','Erreur de montant','Mauvais client'];
  const ACTIVITY_REASONS=['Doublon','Erreur de prix','Mauvais client','Activité non faite'];
  /** Expense categories of shared-context 02 (#835), in display order. */
  const EXPENSE_CATEGORIES={hebergement:'Hébergement',restauration:'Restauration',transport:'Transport',pourboires:'Pourboires',activites:'Activités',autre:'Charges extra'};
  const CATEGORY_ICONS={hebergement:'bed',restauration:'utensils',transport:'van-shuttle',pourboires:'hand-holding-heart',activites:'person-swimming',autre:'receipt'};
  const EXPENSE_REASONS=['Doublon','Erreur de montant','Mauvaise catégorie','Dépense non faite'];
  /** Field mode (#1056): where the trip stands by its dates, and its five tabs from left to right. */
  const PHASES={upcoming:'À venir',current:'En cours',past:'Terminé'};
  const TABS=[['preparation','Préparation','list-check'],['checkin','Présences','user-check'],['trip','Programme','route'],['activities','Activités','person-swimming'],['payments','Paiements','wallet']];
  /** What a trip carries (#1500); a trip row or packet saved before then has no list and carries everything. */
  const GROUP_MODULES=['preparation','presences','programme','activites','paiements','depenses','cloture','caisse','prestataires','bienvenue'];
  const modulesOf=trip=>Array.isArray(trip?.modules)?trip.modules:GROUP_MODULES;
  /** The module each screen needs: a private trip linked to a destination has only Préparation and Programme. */
  const VIEW_MODULE={preparation:'preparation',checkin:'presences',trip:'programme',activities:'activites',payments:'paiements',client:'paiements',expenses:'depenses',bilan:'cloture'};
  const KINDS={youvip:'YouVIP',business:'Business'};
  /** The `vue` of each screen in the address; the names used before field mode still open their screen. */
  const VUES={preparation:'preparation',checkin:'presences',trip:'programme',activities:'activites',payments:'paiements',expenses:'depenses',bilan:'cloture'};
  const VIEW_OF={...Object.fromEntries(Object.entries(VUES).map(([key,value])=>[value,key])),appels:'preparation',encaissements:'payments',bilan:'bilan'};
  /** The tab a screen belongs to: a traveller's payments are under Paiements. */
  const TAB_OF={preparation:'preparation',checkin:'checkin',trip:'trip',activities:'activities',payments:'payments',client:'payments'};
  /** A traveller marked in the field (#1059); the lead's CRM status does not change. */
  const ETATS={ne_repond_pas:'Ne répond pas',abandon:'Abandon'};
  const ETAT_ICONS={ne_repond_pas:'phone-slash',abandon:'ban'};
  /** A traveller's gender as a colored icon (2026-12-08), as the CRM shows it. */
  const GENDERS={F:['venus','Femme','female'],M:['mars','Homme','male']};
  /** The expense category of what was paid to a provider at the closure (#1063). */
  const PROVIDER_CATEGORY={transport:'transport',chauffeur:'transport',hebergement:'hebergement',restaurant:'restauration',activite:'activites'};
  /** Receipts above 10 MB are refused by the server; a photo is shrunk to about 1600 px first. */
  const RECEIPT_BYTES=10485760,RECEIPT_SIDE=1600;
  async function shrink(file){
    if(typeof createImageBitmap!=='function')return file;
    try{
      const image=await createImageBitmap(file),scale=Math.min(1,RECEIPT_SIDE/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
      canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close?.();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.72));
      return blob&&blob.size<file.size?blob:file;
    }catch{return file;}
  }
  /** « 690 », « 690,50 » or « 1 200 » → 690, 690.5, 1200; anything else → NaN. */
  const parseAmount=value=>{const text=String(value??'').replace(/[\s\u00a0\u202f]/g,'').replace(',','.');return /^\d{1,7}(\.\d{1,2})?$/.test(text)?Number(text):NaN;};
  const safeId=value=>/^[\w-]+$/.test(String(value||''));
  const fold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const byName=(a,b)=>String(a.nom_complet).localeCompare(String(b.nom_complet),'fr');
  const isStaff=row=>row.type==='staff';
  /** wa.me wants the international number without + or 00; a Moroccan 0X number gets 212. */
  const whatsappHref=value=>{let digits=String(value||'').replace(/\D/g,'');if(digits.startsWith('00'))digits=digits.slice(2);else if(/^0[5-7]\d{8}$/.test(digits))digits='212'+digits.slice(1);return digits.length>=10?'https://wa.me/'+digits:'';};
  const PREFETCH_DAYS=30,PREFETCH_EVERY=600000,REFRESH_EVERY=60000;
  const plural=(count,one,many)=>count+' '+(count>1?many:one);
  const money=value=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD';
  const cents=value=>Math.round(Number(value||0)*100)/100;
  /** Reduced motion, from the system or the CRM's own setting. */
  const calm=()=>document.documentElement.classList.contains('reduce-motion')||!!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const localDay=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
  const shortDate=value=>{const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return match?match[3]+'/'+match[2]+'/'+match[1]:'—';};
  const range=(start,end)=>!end||end===start?shortDate(start):shortDate(start)+' → '+shortDate(end);
  /** « 12/12 → 15/12 » in the trip's header; the year only for a trip in another year. */
  const briefRange=(start,end)=>{const year=String(new Date().getFullYear()),cut=value=>String(value||'').startsWith(year)?shortDate(value).slice(0,5):shortDate(value);return !end||end===start?cut(start):cut(start)+' → '+cut(end);};
  /** « 12/12 à 18:30 », or nothing without a date: `new Date(null)` is 1 January 1970. */
  const stamp=value=>{const date=new Date(value||NaN);return Number.isNaN(date.getTime())?'':String(date.getDate()).padStart(2,'0')+'/'+String(date.getMonth()+1).padStart(2,'0')+' à '+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');};
  const phoneHref=(value,min=6)=>{const digits=String(value||'').replace(/[^\d+]/g,'');return digits.length>=min?'tel:'+digits:'';};
  const webHref=value=>{try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  const empty=(glyph,title,detail,action='')=>'<div class="empty-state field-empty"><span class="empty-symbol">'+icon(glyph)+'</span><strong>'+esc(title)+'</strong>'+(detail?'<p>'+esc(detail)+'</p>':'')+action+'</div>';
  /** En cours, à venir or terminé from the trip dates, in the device's local day. */
  function phase(trip,today){const start=String(trip.date_depart||''),end=String(trip.date_retour||start);return start&&start<=today&&today<=end?'current':start>today?'upcoming':'past';}
  /** « 08:30 », « 8h30 » or « 17h » → « 08:30 »; anything else has no time. */
  const clock=value=>{const match=/^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/.exec(String(value||''));if(!match)return '';const hour=Number(match[1]),minute=Number(match[2]||0);return hour<24&&minute<60?String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0'):'';};
  const weekday=iso=>{const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||''));return match?new Date(+match[1],+match[2]-1,+match[3]).toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'}):'';};
  const longDate=iso=>{const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||''));return match?new Date(+match[1],+match[2]-1,+match[3]).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'}):'';};
  /** « Jour 2 · sam. 13/12 » when the step has a day number and a date; a legacy text day as written. */
  const dayTitle=(jour,date)=>{const match=/^\s*(?:j(?:our)?\s*)?(\d{1,2})\s*$/i.exec(String(jour||''));const label=match?'Jour '+Number(match[1]):String(jour||'Programme');return date?label+' · '+weekday(date):label;};
  /**
   * The step under way during the trip (#832): the last one started, by its date and time in the
   * device's local time. A step without a time starts with the step before it, which stays the
   * step under way (its start is not known). Before the first step of the departure day, that
   * step is the next one.
   */
  function stepNow(rows,edition,now){
    const today=localDay(now);if(phase(edition||{},today)!=='current')return null;
    const key=today+'T'+String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    let day='',time='00:00',current=-1,started='',upcoming=-1;
    rows.forEach((row,index)=>{
      if(!row.date)return;
      if(row.date!==day){day=row.date;time='00:00';}
      time=clock(row.heure)||time;
      const start=row.date+'T'+time;
      if(start<=key){if(start>started){current=index;started=start;}}else if(upcoming<0)upcoming=index;
    });
    if(current>=0)return {index:current,state:'current'};
    return upcoming>=0&&rows[upcoming].date===today?{index:upcoming,state:'next'}:null;
  }

  function mount(host,{notice=()=>{},sync:provided=null,config=window.TriplanNextConfig||{},history:browser=window.history}={}){
    const settings=config.fieldApp||{},events=new AbortController();
    /** The staff phone app (#1635) shows these same screens without the CRM or a browser around them: only these words change. */
    const words=settings.app?{trips:'Retour à mes voyages',outside:' (autre application)',settings:'du téléphone'}:{trips:'Retour au CRM',outside:' (nouvel onglet)',settings:'du navigateur'};
    let destroyed=false,sync=provided,view='list',editionId=0,read=null,lastHeartbeat=0,lastPrefetch=0,signature='',unsubscribe=()=>{};
    let shownFailed=false,shownStep='';
    let placeFilter='',checkQuery='',shownEntry=null,swipeOpen=0,noteOpen=0,lastTab='trip',autoTab=false,roomingHotel=0,checkinView='list';
    let cashQuery='',clientId=0,clientFrom='payments',cancelling=null,cashPause=0;
    let activityQuery='',picked=new Set(),activityFrom=0,activityPause=0;
    let activityMode='activity',activityPerson=0,personQuery='',personError='';
    /** Activities ticked in each form, its list open or not, and an activity typed in the field with its prices (2026-12-08). */
    const optionPicks={activity:new Set(),person:new Set()},pickerOpen={activity:false,person:true},newActivity={activity:null,person:null};let customActivities=[];
    let expenseStep=null,shownExpenseStep='',expensePause=0,receiptFile=null,receiptUrl='',receiptFor='';const preparing=new Set();
    let toastTimer=0,toastLeft=0,toastAt=0,undoAction=null,drag=null,swipeQuiet=0;
    let bilanConfirm=false,bilanBusy=false,bilanError='',closureSeeded=0,closureNote='';const closureDraft=new Map(),painted=new WeakMap();
    /** « Ma caisse » and the trip's treasury (#1374): a hand-in or transfer being written, a confirmation asked, history pages. */
    let cashStep=null,cashConfirm='',treasuryStep=null,cashRead=null,cashDenied=false;const cashPages={rows:[],next:undefined,busy:false};
    const tripView=()=>['trip','checkin','payments','client','activities','expenses','preparation','bilan'].includes(view);
    host.classList.add('personal-page','field-page');host.setAttribute('aria-label','Terrain');
    if(!settings.enabled&&!provided){
      host.innerHTML=empty('person-hiking','Module terrain désactivé','Le module terrain n’est pas activé sur ce site.');
      return {ready:Promise.resolve(),heartbeat(){},dirty:()=>false,destroy(){host.replaceChildren();}};
    }
    sync??=window.TriplanFieldSync.create({userId:config.user?.id,restUrl:settings.restUrl,restNonce:settings.restNonce,nonceUrl:settings.nonceUrl,appVersion:'web-'+String(config.assetVersion||'')});
    host.innerHTML='<div class="field-app"><header class="field-bar"><button type="button" class="icon-button field-back" data-field-back aria-label="Retour à mes voyages" hidden>'+icon('arrow-left')+'</button><div class="field-bar-title"><h2 data-field-title tabindex="-1">Mes voyages</h2><span data-field-subtitle></span></div>'
      // One thin line (2026-12-08): the sync state as an icon (a tap says it and sends what waits) and « Clôturer » as an icon.
      +'<button type="button" class="icon-button field-sync" data-field-sync></button>'
      +'<button type="button" class="icon-button field-close-trip" data-field-close-open aria-disabled="true" hidden>'+icon('flag-checkered')+'</button></header>'
      +'<p class="visually-hidden" data-field-sync-text role="status" aria-live="polite"></p><div class="field-body" data-field-body></div>'
      +'<button type="button" class="field-fab" data-field-fab data-field-expenses-open aria-label="Dépenses" title="Dépenses" hidden>'+icon('money-bill-wave')+'</button>'
      // The edition's organiser, one tap away (2026-12-08): above the bill button, shown with it, when the office gave a phone.
      +'<a class="field-fab field-fab-call" data-field-organiser hidden>'+icon('headset')+'</a>'
      // The ticket scanner (#1284): on Présences, right above the expenses button.
      +'<button type="button" class="field-fab field-fab-scan" data-field-scan-open aria-label="Scanner un billet" title="Scanner un billet" hidden>'+icon('qrcode')+'</button>'
      +'<div class="field-scanner" data-field-scanner role="dialog" aria-modal="true" aria-labelledby="field-scanner-title" hidden><video class="field-scanner-video" data-field-scanner-video playsinline muted></video>'
      +'<div class="field-scanner-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div><h2 class="field-scanner-title" id="field-scanner-title">Scanner un billet</h2>'
      +'<p class="field-scanner-hint" data-field-scanner-status role="status" aria-live="polite"></p><button type="button" class="field-scanner-close" data-field-scan-close>Fermer</button></div>'
      +'<nav class="field-tabs" data-field-tabs aria-label="Mode terrain" hidden><span class="field-tab-indicator" aria-hidden="true"></span>'+TABS.map(([key,label,glyph])=>'<button type="button" class="field-tab" data-field-tab="'+key+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph)+'</button>').join('')+'</nav>'
      +'<div class="field-toast" data-field-toast role="status" aria-live="polite"></div></div>';
    const q=selector=>host.querySelector(selector),body=q('[data-field-body]');

    function syncStatus(state){
      const node=q('[data-field-sync]');if(!node)return;
      const waiting=state.pending?plural(state.pending,'saisie en attente','saisies en attente'):'';
      let tone='ok',glyph='circle-check',text='À jour',when=state.lastSync?' · '+stamp(state.lastSync):'',count=0;
      if(state.syncing){tone='pending';glyph='arrows-rotate';text='Envoi en cours…';when='';}
      else if(state.session&&state.pending){tone='danger';glyph='user-lock';text='Reconnectez-vous pour envoyer '+waiting.replace(' en attente','');when='';count=state.pending;}
      else if(!state.online){tone='offline';glyph='wifi';text='Hors ligne'+(waiting?' · '+waiting:'');when='';count=state.pending;}
      else if(state.pending){tone='pending';glyph='clock';text=waiting;when='';count=state.pending;}
      else if(state.rejected){tone='danger';glyph='triangle-exclamation';text=plural(state.rejected,'saisie refusée','saisies refusées');when='';count=state.rejected;}
      else if(state.error){tone='danger';glyph='triangle-exclamation';text=state.error;when='';}
      node.dataset.tone=tone;node.innerHTML=icon(tone==='offline'?'wifi':glyph)+(count?'<span class="field-sync-count" aria-hidden="true">'+(count>99?'99+':count)+'</span>':'');
      node.setAttribute('aria-label',text+when);node.title=text+when;
      // Screen readers hear the state when it changes, not each time the clock moves.
      const live=q('[data-field-sync-text]');if(live&&live.textContent!==text)live.textContent=text;
    }
    function header(title,subtitle,back){q('[data-field-title]').textContent=title;q('[data-field-subtitle]').textContent=subtitle||'';const button=q('[data-field-back]');button.hidden=!back;button.setAttribute('aria-label',backLabel());}
    /** Where the back arrow leads: in field mode, a tab goes back to the CRM (#1056). */
    function backLabel(){
      if(view==='cash')return 'Retour à mes voyages';
      if(view==='client')return clientFrom==='bilan'?'Retour à la clôture':'Retour aux paiements';
      if(view==='activities'&&activityFrom)return 'Retour au voyageur';
      if(view==='expenses'||view==='bilan')return 'Retour au voyage';
      return view==='list'?'Retour à mes voyages':words.trips;
    }
    /** Field mode header (#1056): the destination's short name, then the dates and whether the trip is ahead, under way or over. */
    function tripHeader(edition){
      const when=edition.date_depart?PHASES[phase(edition,localDay(new Date()))]:'';
      header(edition.destination_court||edition.destination||'Voyage',[edition.date_depart?briefRange(edition.date_depart,edition.date_retour):'',when].filter(Boolean).join(' · '),true);
    }
    /** A screen inside the trip: its own title, the trip under it. */
    function subHeader(title,edition){header(title,[edition.destination_court||edition.destination||'Voyage',edition.date_depart?briefRange(edition.date_depart,edition.date_retour):''].filter(Boolean).join(' · '),true);}
    /** While a trip not yet on this device loads: its name from the trip list. */
    function loadingHeader(id){const trip=(sync.cachedTrips()?.rows||[]).find(row=>Number(row.id)===id)||{};if(TAB_OF[view]&&view!=='client')tripHeader(trip);else subHeader({client:'Voyageur',expenses:'Dépenses',bilan:'Clôture du voyage'}[view]||'Voyage',trip);}
    function freshness(value,failed){return value&&failed?'<p class="field-freshness">'+icon('cloud-arrow-down')+' Données enregistrées sur cet appareil le '+esc(stamp(value.fetchedAt))+'.</p>':'';}

    // ── Trip list ──────────────────────────────────────────────────────────
    function tripCard(trip){
      const id=Number(trip.id),waiting=sync.pending(id).filter(row=>row.state==='pending').length,offline=!!sync.cached(id),kind=KINDS[trip.type];
      // A private trip (#1500) counts the people the office expects and shows its kind instead of a closure status.
      const count=kind?plural(Number(trip.nb_personnes||0),'personne','personnes'):plural(Number(trip.nb_participants||0),'voyageur','voyageurs');
      return '<li><button type="button" class="card field-trip" data-field-open="'+id+'"><span class="field-trip-main"><strong>'+esc(trip.destination||'Voyage '+id)+'</strong><span>'+esc(range(trip.date_depart,trip.date_retour))+'</span></span><span class="field-trip-meta"><span>'+esc(count)+'</span><span class="badge neutral">'+esc(kind||STATUS[trip.statut]||trip.statut||'Préparation')+'</span>'+(waiting?'<span class="badge amber">'+icon('clock')+esc(plural(waiting,'en attente','en attente'))+'</span>':'')+(offline?'<span class="field-offline-ready" title="Disponible sans réseau">'+icon('download')+'<span class="visually-hidden">Disponible sans réseau</span></span>':'')+'</span>'+icon('chevron-right')+'</button></li>';
    }
    function renderList(value,failed){
      const today=localDay(new Date()),rows=value?.rows||[],groups={current:[],upcoming:[],past:[]};
      for(const trip of rows)groups[phase(trip,today)].push(trip);
      groups.upcoming.sort((a,b)=>String(a.date_depart).localeCompare(String(b.date_depart)));groups.past.sort((a,b)=>String(b.date_depart).localeCompare(String(a.date_depart)));
      const section=(key,title,trips)=>trips.length?'<section class="field-section" aria-labelledby="field-'+key+'"><h3 id="field-'+key+'">'+esc(title)+' <span>'+trips.length+'</span></h3><ul class="field-trips">'+trips.map(tripCard).join('')+'</ul></section>':'';
      body.innerHTML=freshness(value,failed)+'<div data-field-cash-entry>'+cashEntry()+'</div>'+(rows.length?section('current','En cours',groups.current)+section('upcoming','À venir',groups.upcoming)+(groups.past.length?'<details class="field-section field-past"><summary><h3>Terminés <span>'+groups.past.length+'</span></h3></summary><ul class="field-trips">'+groups.past.map(tripCard).join('')+'</ul></details>':''):empty('route','Aucun voyage affecté','Vos voyages apparaissent ici dès que l’organisation vous affecte à une édition publiée.'));
    }
    async function prefetch(rows){
      const today=localDay(new Date()),limit=localDay(new Date(Date.now()+PREFETCH_DAYS*86400000));
      for(const trip of rows.filter(row=>{const kind=phase(row,today);return kind==='current'||kind==='upcoming'&&String(row.date_depart)<=limit;})){
        if(destroyed||view!=='list')return;
        try{await sync.packet(trip.id,events.signal);keepJsqr();}catch{return;}
      }
      if(!destroyed&&view==='list')renderList(sync.cachedTrips(),false);
    }
    async function loadList(quiet=false){
      read?.abort();read=new AbortController();const signal=read.signal,cached=sync.cachedTrips();
      header('Mes voyages','',false);
      if(!quiet)body.innerHTML=cached?'':'<div class="field-loading" role="status" aria-label="Chargement de vos voyages">'+'<span class="skeleton-bar"></span>'.repeat(3)+'</div>';
      if(cached&&!quiet)renderList(cached,false);
      void refreshCash();
      try{const value=await sync.trips(signal);if(destroyed||signal.aborted||view!=='list')return;const next=JSON.stringify(value.rows);if(!quiet||next!==signature){signature=next;renderList(value,false);}if(Date.now()-lastPrefetch>PREFETCH_EVERY){lastPrefetch=Date.now();void prefetch(value.rows);}}
      catch(error){
        if(error.name==='AbortError'||destroyed||view!=='list')return;
        if(cached)renderList(cached,true);
        else body.innerHTML=empty(error.offline?'wifi':'triangle-exclamation',error.offline?'Hors ligne':'Voyages indisponibles',error.offline?'Connectez-vous au réseau une première fois pour enregistrer vos voyages sur cet appareil.':error.message,'<button type="button" class="button" data-field-retry>Réessayer</button>');
      }
    }

    // ── Trip ───────────────────────────────────────────────────────────────
    const card=(key,title,count,content)=>'<section class="card field-card" data-field-block="'+key+'" aria-labelledby="field-block-'+key+'"><h3 id="field-block-'+key+'">'+esc(title)+(count!=null?' <span>'+count+'</span>':'')+'</h3>'+content+'</section>';
    const call=(phone,label,min)=>{const href=phoneHref(phone,min);return href?'<a class="icon-button field-call" href="'+esc(href)+'" aria-label="Appeler '+esc(label)+'" title="Appeler">'+icon('phone')+'</a>':'';};
    const maps=(url,label)=>{const href=webHref(url);return href?'<a class="icon-button" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Itinéraire : '+esc(label)+words.outside+'" title="Itinéraire">'+icon('map-location-dot')+'</a>':'';};
    const whatsapp=(phone,label)=>{const href=whatsappHref(phone);return href?'<a class="icon-button whatsapp-action" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('WhatsApp '+label)+words.outside+'" title="WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></a>':'';};
    /** Entries waiting to be sent show on the header's sync icon (2026-12-08); a refused one stays here until removed. */
    function outboxBlock(id){
      const refused=sync.pending(id).filter(row=>row.state==='rejected');
      if(!refused.length)return '';
      return '<section class="field-outbox" aria-label="Saisies refusées">'+refused.map(row=>'<p class="field-refused">'+icon('triangle-exclamation')+' Saisie refusée ('+esc(REASONS[row.reason]||row.reason||'refusée')+'), '+esc(stamp(row.recorded_at))+' <button type="button" class="text-button" data-field-dismiss="'+esc(row.uuid)+'">Retirer</button></p>').join('')+'</section>';
    }
    function changesBlock(changes){
      if(!changes?.length)return '';const shown=changes.slice(0,6);
      return '<section class="field-changes" role="status" aria-labelledby="field-changes-title"><h3 id="field-changes-title">'+icon('bell')+' Le bureau a modifié ce voyage</h3><ul>'+shown.map(change=>'<li>'+esc(change)+'</li>').join('')+(changes.length>shown.length?'<li>'+esc(plural(changes.length-shown.length,'autre changement','autres changements'))+'</li>':'')+'</ul><button type="button" class="button compact" data-field-seen>J’ai vu</button></section>';
    }
    // ── Programme and consignes (#832) ────────────────────────────────────
    /** Done state of each consigne: the trip as downloaded, then the ticks still waiting to be sent. */
    function consigneState(packet){
      const state=new Map();
      for(const row of packet.programme||[])for(const item of row.consignes||[])if(item.id)state.set(item.id,{done:!!item.fait,waiting:false});
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='consigne'){const id=String(row.payload?.consigne_id||'');if(state.has(id))state.set(id,{done:!!row.payload.value,waiting:true});}
      return state;
    }
    function consignes(row,state,locked,scope){
      if(!(row.consignes||[]).length)return '';
      return '<ul class="field-consignes" aria-label="Consignes">'+row.consignes.map(item=>{
        const current=state.get(item.id)||{done:!!item.fait,waiting:false},usable=!!item.id&&!locked;
        return '<li><button type="button" class="field-consigne'+(current.done?' is-done':'')+'" data-field-consigne="'+esc(item.id||'')+'" data-field-scope="'+scope+'" aria-pressed="'+current.done+'"'+(usable?'':' disabled')+'>'
          +(current.done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'<span class="field-consigne-text">'+esc(item.texte)+'</span></button></li>';
      }).join('')+'</ul>';
    }
    function nowCard(packet,now){
      if(!now)return '';
      const rows=packet.programme||[],row=rows[now.index],next=rows[now.index+1],href=webHref(row.lien_maps);
      return card('maintenant',now.state==='next'?'Prochaine étape':'Étape en cours',null,
        '<p class="field-now-when">'+esc([row.heure,dayTitle(row.jour,row.date)].filter(Boolean).join(' · '))+'</p><p class="field-now-step">'+esc(row.etape)+'</p>'+(row.remarque?'<p class="field-now-note">'+esc(row.remarque)+'</p>':'')
        +consignes(row,consigneState(packet),closed(packet.edition),'now')
        +(href?'<a class="button full field-now-maps" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Itinéraire : '+esc(row.etape)+words.outside+'">'+icon('map-location-dot')+' Itinéraire</a>':'')
        +(next?'<p class="field-now-next">Ensuite'+(next.heure?' à '+esc(next.heure):'')+' : '+esc(next.etape)+'</p>':''));
    }
    function programme(packet,now){
      const rows=packet.programme||[];
      if(!rows.length)return '<p class="field-none">Programme non renseigné.</p>';
      const state=consigneState(packet),locked=closed(packet.edition),at=now?now.index:-1,days=[];
      rows.forEach((row,index)=>{const last=days.at(-1);if(last&&last.day===row.jour)last.rows.push([row,index]);else days.push({day:row.jour,date:row.date,rows:[[row,index]]});});
      return days.map(day=>'<div class="field-day"><h4>'+esc(dayTitle(day.day,day.date))+'</h4><ol>'+day.rows.map(([row,index])=>'<li'+(index===at?' class="is-current" aria-current="step"':'')+'><span class="field-time">'+esc(row.heure||'—')+'</span><span class="field-step"><strong>'+esc(row.etape)+'</strong>'+(index===at?'<span class="field-now-badge">'+(now.state==='next'?'Prochaine':'En cours')+'</span>':'')+(row.remarque?'<span>'+esc(row.remarque)+'</span>':'')+consignes(row,state,locked,'programme')+'</span>'+maps(row.lien_maps,row.etape)+'</li>').join('')+'</ol></div>').join('');
    }
    function toggleConsigne(id,scope){
      const entry=sync.cached(editionId),packet=entry?.packet;if(!packet||closed(packet.edition)||!/^[\w-]+$/.test(id))return;
      if(!(packet.programme||[]).some(row=>(row.consignes||[]).some(item=>item.id===id)))return;
      const done=!consigneState(packet).get(id)?.done;
      try{sync.record(editionId,'consigne',{consigne_id:id,value:done});}catch(error){notice(error.message);return;}
      refreshTrip({consigne:id,scope});
    }
    /** Repaint the trip from this device's copy, keeping the scroll position and the focused consigne. */
    function refreshTrip(focus={}){
      const entry=sync.cached(editionId);if(!entry||view!=='trip')return;
      const active=document.activeElement,consigne=focus.consigne||active?.dataset?.fieldConsigne,scope=focus.scope||active?.dataset?.fieldScope,scroll=host.scrollTop;
      renderTrip(entry,shownFailed);host.scrollTop=scroll;
      if(consigne)q('[data-field-consigne="'+consigne+'"][data-field-scope="'+scope+'"]')?.focus({preventScroll:true});
    }

    // ── Présences (#831, #1059) ───────────────────────────────────────────
    const closed=edition=>edition?.statut==='cloture';
    /** A traveller's check (present, or called before the trip with `check_call`): the server's, then the entries still waiting on this device (the last one wins). */
    function presence(people,type='check_depart'){
      const state=new Map(people.map(row=>[Number(row.lead_id),{arrived:!!row[type],waiting:false}]));
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type===type){const id=Number(row.payload?.lead_id);if(state.has(id))state.set(id,{arrived:!!row.payload.value,waiting:true});}
      return state;
    }
    /** « Ne répond pas » or « Abandon » (#1059) and since when (#1338): the server's mark, then the marks still waiting on this device. */
    function etatOf(people){
      const state=new Map(people.map(row=>[Number(row.lead_id),{value:String(row.etat||''),since:row.etat?String(row.etat_depuis||''):'',waiting:false}]));
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='etat'){
        const id=Number(row.payload?.lead_id),was=state.get(id),value=String(row.payload.value||'');
        if(was)state.set(id,{value,since:!value?'':was.value===value&&was.since?was.since:String(row.payload.depuis||row.recorded_at||''),waiting:true});
      }
      return state;
    }
    /** Time since a mark: « 4:07 » within the hour, then « 1 h 05 », then days; '' without a readable time. */
    function sinceText(iso){
      const at=Date.parse(iso||'');if(!Number.isFinite(at))return '';
      const seconds=Math.max(0,Math.floor((Date.now()-at)/1000)),pad=value=>String(value).padStart(2,'0');
      return seconds<3600?Math.floor(seconds/60)+':'+pad(seconds%60):seconds<86400?Math.floor(seconds/3600)+' h '+pad(Math.floor(seconds%3600/60)):plural(Math.floor(seconds/86400),'jour','jours');
    }
    /** The mark beside the name: « Ne répond pas » as its icon with the time since (2026-12-15, #1338), « Abandon » as text. */
    function etatBadge(mark){
      const etat=mark?.value||'';if(!ETATS[etat])return '';
      if(etat!=='ne_repond_pas')return ' <span class="badge neutral">'+esc(ETATS[etat])+'</span>';
      const time=sinceText(mark.since);
      return ' <span class="badge amber field-etat-badge" title="'+esc(ETATS[etat])+'">'+icon(ETAT_ICONS[etat])+'<span class="visually-hidden">'+esc(ETATS[etat])+(time?' depuis ':'')+'</span>'
        +(time?'<span class="field-etat-timer" data-field-since="'+esc(mark.since)+'">'+esc(time)+'</span>':'')+'</span>';
    }
    /** The counters tick every second, on Présences only, without repainting the list. */
    let etatTimer=0;
    function tickEtats(){
      const nodes=view==='checkin'&&!document.hidden&&!destroyed?host.querySelectorAll('[data-field-since]'):[];
      if(!nodes.length){clearInterval(etatTimer);etatTimer=0;return;}
      for(const node of nodes){const text=sinceText(node.dataset.fieldSince);if(node.textContent!==text)node.textContent=text;}
    }
    function startEtats(){if(!etatTimer&&view==='checkin'&&!document.hidden&&host.querySelector('[data-field-since]'))etatTimer=setInterval(tickEtats,1000);}
    /** Each traveller's departure place, with a change still waiting on this device (#1059). */
    function placesOf(people){
      const state=new Map(people.map(row=>[Number(row.lead_id),String(row.ville_depart||'').trim()]));
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='ville_depart'){const id=Number(row.payload?.lead_id);if(state.has(id))state.set(id,String(row.payload.value||'').trim());}
      return state;
    }
    /** A woman's or a man's colored icon and the age on the departure day (2026-12-08), from the reservation, else the contact. */
    function personTag(row){
      const gender=GENDERS[row.genre],age=Number.isInteger(row.age)&&row.age>=0?row.age:null;
      if(!gender&&age==null)return '';
      return '<span class="field-person-tag'+(gender?' is-'+gender[2]:'')+'">'+(gender?icon(gender[0])+'<span class="visually-hidden">'+gender[1]+(age!=null?', ':'')+'</span>':'')+(age!=null?esc(plural(age,'an','ans')):'')+'</span>';
    }
    /** What the client wrote when booking and the office's remark for the accompagnateur, behind a badge (2026-12-08). */
    const notesOf=row=>[row.note_client?['Note du client',row.note_client]:null,row.remarques?['Remarque du bureau',row.remarques]:null].filter(Boolean);
    /** The edition's departure places, then the other places travellers already have; the traveller's own is selected. */
    function placeSelect(row,place,names,packet){
      const id=Number(row.lead_id),options=[...new Set([...(packet.edition?.departs_proposes||[]),...names,place].map(value=>String(value||'').replace(/\s+/g,' ').trim()).filter(Boolean))];
      return '<label class="field-swipe-action field-swipe-place" title="Point de départ">'+icon('location-dot')+'<span class="visually-hidden">'+esc('Point de départ de '+(row.nom_complet||'Voyageur'))+'</span><select data-field-place-select="'+id+'">'
        +(place?'':'<option value="" selected disabled>Non renseigné</option>')+options.map(value=>'<option value="'+esc(value)+'"'+(value===place?' selected':'')+'>'+esc(value)+'</option>').join('')+'</select></label>';
    }
    function checkRow(row,state,marks,places,locked,names,packet){
      const id=Number(row.lead_id),arrived=!!state.get(id)?.arrived,etat=marks.get(id)?.value||'',name=row.nom_complet||'Voyageur',place=places.get(id)||'',notes=notesOf(row),open=noteOpen===id&&notes.length>0;
      const details=[place||'Point de départ non renseigné',row.chambre].filter(Boolean).join(' · ');
      // Swiped to the left (2026-12-08): « Ne répond pas », « Abandon » and the departure place. The keyboard reaches them after the row.
      const actions=locked?[]:[...(isStaff(row)?[]:Object.entries(ETATS).map(([key,label])=>'<button type="button" class="field-swipe-action is-'+key+'" data-field-etat="'+key+'" data-field-lead="'+id+'" aria-pressed="'+(etat===key)+'" aria-label="'+esc(label+' : '+name)+'" title="'+esc(label)+'">'+icon(ETAT_ICONS[key])+'</button>')),placeSelect(row,place,names,packet)];
      return '<li class="field-presence-row'+(arrived?' is-arrived':'')+(etat==='abandon'?' is-out':'')+'" data-field-row="'+id+'"><div class="field-swipe'+(swipeOpen===id&&actions.length?' is-open':'')+'" style="--field-swipe:'+(actions.length*52)+'px">'
        +'<div class="field-presence-line"'+(actions.length?' data-field-swipe="'+id+'"':'')+'><button type="button" class="field-check" data-field-check="'+id+'" aria-pressed="'+arrived+'" aria-label="'+esc('Présent : '+name)+'"'+(locked?' disabled':'')+'>'+(arrived?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(name)+(isStaff(row)?' <span class="badge neutral">Équipe</span>':'')+etatBadge(marks.get(id))+'</strong><span class="field-row-meta">'+personTag(row)+'<span>'+esc(details)+'</span></span></span>'
        +(notes.length?'<button type="button" class="icon-button field-note-badge" data-field-note="'+id+'" aria-expanded="'+open+'"'+(open?' aria-controls="field-note-'+id+'"':'')+' aria-label="'+esc('Note : '+name)+'" title="Note">'+icon('comment-dots')+'</button>':'')
        +call(row.telephone,name)+whatsapp(row.telephone,name)+'</div>'
        +(actions.length?'<div class="field-swipe-actions" role="group" aria-label="'+esc('Options : '+name)+'">'+actions.join('')+'</div>':'')+'</div>'
        +(open?'<div class="field-row-note" id="field-note-'+id+'">'+notes.map(([title,text])=>'<p><b>'+esc(title)+'</b>'+esc(text)+'</p>').join('')+'</div>':'')+'</li>';
    }
    // ── Présences › Chambres (#1167): who sleeps where, each traveller with the presence tick ──
    const TEAM_ROLES={accompagnateur:'Accompagnateur',reperage:'Repérage'};
    const roomCount=hotel=>(hotel.chambres||[]).length;
    /** The hébergement chosen in the switch, else the first one with chosen rooms. */
    const hotelShown=hotels=>hotels.find(hotel=>Number(hotel.id)===roomingHotel)||hotels.find(roomCount)||hotels[0];
    /** A placement, the free rooms (#642) or the field module's rooms: the « Chambres » view has something to show. */
    const hasRooms=packet=>(packet.rooming?.hebergements||[]).some(roomCount)||(packet.rooming?.chambres_libres||[]).length>0||(packet.chambres||[]).length>0;
    /** A traveller with the list's tick and marks; the team, which the field does not check by room, with its role. */
    function roomPerson(person,ctx){
      const id=Number(person.lead_id)||0,row=id?ctx.byId.get(id):null;
      if(!row)return '<li class="field-presence-row field-room-person"><div class="field-presence-line"><span class="field-room-member" aria-hidden="true">'+icon('user')+'</span><span class="field-row-main"><strong>'+esc(person.nom)+(person.role?' <span class="badge">'+esc(TEAM_ROLES[person.role]||person.role)+'</span>':'')+'</strong></span></div></li>';
      const arrived=!!ctx.state.get(id)?.arrived,etat=ctx.marks.get(id)?.value||'',name=row.nom_complet||person.nom||'Voyageur';
      return '<li class="field-presence-row field-room-person'+(arrived?' is-arrived':'')+(etat==='abandon'?' is-out':'')+'" data-field-row="'+id+'"><div class="field-presence-line">'
        +'<button type="button" class="field-check" data-field-check="'+id+'" aria-pressed="'+arrived+'" aria-label="'+esc('Présent : '+name)+'"'+(ctx.locked?' disabled':'')+'>'+(arrived?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(name)+(isStaff(row)?' <span class="badge neutral">Équipe</span>':'')+etatBadge(ctx.marks.get(id))+'</strong></span></div></li>';
    }
    /** A room: its name, places left and travellers present, its description, then who sleeps there. */
    function roomBlock(room,ctx){
      const people=room.occupants||[],places=Number(room.places)||0,travellers=people.filter(person=>ctx.byId.has(Number(person.lead_id)));
      const present=travellers.filter(person=>ctx.state.get(Number(person.lead_id))?.arrived).length;
      const left=!people.length?'Libre · '+plural(places,'place','places'):people.length>=places?'Complète':plural(places-people.length,'place libre','places libres');
      const facts=[left,travellers.length?present+' / '+travellers.length+' présent'+(travellers.length>1?'s':''):''].filter(Boolean).join(' · ');
      return '<div class="field-room"><h4 class="field-room-head">'+esc(room.nom)+' <span>'+esc(facts)+'</span></h4>'+(room.description?'<p class="field-room-note">'+esc(room.description)+'</p>':'')
        +(people.length?'<ul class="field-rows">'+people.map(person=>roomPerson(person,ctx)).join('')+'</ul>':'')+'</div>';
    }
    /** One hébergement's rooms under their building or floor; a group's description shows once, at its first rooms. */
    function hotelRooms(hotel,ctx){
      if(!roomCount(hotel))return '<section class="field-check-group"><p class="field-none">Chambres pas encore choisies par l’organisateur.</p></section>';
      const groups=new Map((hotel.groupes||[]).map(group=>[Number(group.id),group])),told=new Set(),sections=[];
      const pathOf=id=>{const out=[];for(let group=groups.get(id);group&&out.length<10;group=groups.get(Number(group.parent)))out.unshift(group);return out;};
      for(const room of hotel.chambres){const key=Number(room.groupe)||0;let section=sections.at(-1);if(!section||section.key!==key)sections.push(section={key,path:pathOf(key),rooms:[]});section.rooms.push(room);}
      return sections.map(section=>{
        const notes=section.path.filter(group=>group.description&&!told.has(group.id)).map(group=>{told.add(group.id);return '<p class="field-rooming-note">'+(section.path.length>1?'<b>'+esc(group.nom)+'</b> ':'')+esc(group.description)+'</p>';}).join('');
        return '<section class="field-check-group field-room-group">'+(section.path.length?'<h3>'+esc(section.path.map(group=>group.nom).join(' › '))+'</h3>':'')+notes+section.rooms.map(room=>roomBlock(room,ctx)).join('')+'</section>';
      }).join('');
    }
    /** The placement of the hébergement shown; until one has chosen rooms, the free rooms; else the field module's rooms. */
    function roomsView(packet,state,marks,locked){
      const hotels=packet.rooming?.hebergements||[],free=packet.rooming?.chambres_libres||[],people=packet.participants||[];
      const ctx={byId:new Map(people.map(row=>[Number(row.lead_id),row])),state,marks,locked};
      if(hotels.some(roomCount))return hotelRooms(hotelShown(hotels),ctx);
      if(free.length)return '<section class="field-check-group field-room-group">'+free.map(room=>roomBlock(room,ctx)).join('')+'</section>';
      return '<section class="field-check-group">'+rooms(packet.chambres||[],people)+'</section>';
    }
    /** A switch between the hébergements with chosen rooms (one shows its name). */
    function hotelSwitch(packet){
      const hotels=packet.rooming?.hebergements||[];
      if(!hotels.some(roomCount))return '';
      const current=hotelShown(hotels);
      return hotels.length>1?'<div class="field-segment field-rooming-switch" role="group" aria-label="Hébergement">'+hotels.map(hotel=>'<button type="button" data-field-rooming-hotel="'+Number(hotel.id)+'" aria-pressed="'+(hotel===current)+'">'+esc(hotel.nom)+'</button>').join('')+'</div>'
        :'<p class="field-rooming-hotel">'+icon('hotel')+' '+esc(current.nom)+'</p>';
    }
    /** To check first, then present, then in abandon (#1059): a check moves the row down, as in a checklist. */
    function checkList(people,state,marks,places,locked,names,packet){
      const query=fold(checkQuery.trim()),digits=checkQuery.replace(/\D/g,'');
      const rows=people.filter(row=>{
        const id=Number(row.lead_id);
        if(placeFilter&&places.get(id)!==placeFilter)return false;
        return !query||fold(row.nom_complet).includes(query)||fold(places.get(id)).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits);
      });
      if(!rows.length)return query?empty('magnifying-glass','Aucun voyageur trouvé','Aucun résultat pour « '+checkQuery.trim()+' ».'):empty('users','Aucun voyageur','');
      const parts=[[],[],[]];
      for(const row of rows){const id=Number(row.lead_id);parts[marks.get(id)?.value==='abandon'?2:state.get(id)?.arrived?1:0].push(row);}
      const titles=['À pointer','Présents','Abandons'],order=(a,b)=>isStaff(a)-isStaff(b)||byName(a,b);
      return (parts[0].length?'':'<p class="field-presence-left is-done">'+icon('circle-check')+' Tout le monde est pointé.</p>')
        +parts.map((list,index)=>list.length?'<section class="field-check-group" aria-labelledby="field-check-'+index+'"><h3 id="field-check-'+index+'">'+esc(titles[index])+' <span>'+list.length+'</span></h3><ul class="field-rows">'+list.sort(order).map(row=>checkRow(row,state,marks,places,locked,names,packet)).join('')+'</ul></section>':'').join('');
    }
    function renderCheckin(entry,failed){
      tripHeader(entry.packet?.edition||{});
      if(!q('[data-field-checkin]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-checkin aria-label="Présences">'
          // Two views (#1167): the list to check, or the rooms with the same ticks.
          +'<div class="field-segment" role="group" aria-label="Affichage" data-field-checkin-views hidden><button type="button" data-field-checkin-view="list" aria-pressed="true">'+icon('list-check')+' Présences</button><button type="button" data-field-checkin-view="rooms" aria-pressed="false">'+icon('bed')+' Chambres</button></div>'
          +'<p class="field-presence" data-field-presence-count></p><div class="field-checkin-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un voyageur</span><input type="search" data-field-search placeholder="Nom, téléphone ou point de départ" autocomplete="off" enterkeyhint="search"></label>'
          // The departure places as tabs (2026-12-08): the highlight slides to the place chosen.
          +'<div class="field-place-tabs" data-field-places hidden><span class="field-place-indicator" aria-hidden="true"></span><div class="field-place-buttons" role="group" aria-label="Point de départ" data-field-place-buttons></div></div><div data-field-room-hotels></div></div>'
          +'<p class="field-locked" data-field-locked hidden>'+icon('lock')+' Voyage clôturé : le pointage est fermé.</p><div class="field-check-list" data-field-checkin-list></div></section>';
        q('[data-field-search]').value=checkQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updateCheckin();
    }
    /** Where each row stands before a check moves it (#1059). */
    const rowTops=list=>new Map([...list.querySelectorAll('[data-field-row]')].map(row=>[row.dataset.fieldRow,row.getBoundingClientRect().top]));
    /** Slides each moved row from its old place to its new one, as a checklist does; nothing with reduced motion. */
    function slide(list,before){
      if(calm())return;
      for(const row of list.querySelectorAll('[data-field-row]')){
        const top=before.get(row.dataset.fieldRow);if(top==null||typeof row.animate!=='function')continue;
        const shift=top-row.getBoundingClientRect().top;
        if(Math.abs(shift)>1)row.animate([{transform:'translateY('+shift+'px)'},{transform:'translateY(0)'}],{duration:200,easing:'cubic-bezier(0.23, 1, 0.32, 1)'});
      }
    }
    /** Updates counts, places and rows in place: the search and the focused control survive a sync. `moved` slides the rows (a tap, not a key). */
    function updateCheckin(moved=false){
      const list=q('[data-field-checkin-list]');if(!list)return;
      const packet=packetNow(),people=packet.participants||[],state=presence(people),marks=etatOf(people),places=placesOf(people),locked=closed(packet.edition);
      if(swipeOpen&&(locked||!people.some(row=>Number(row.lead_id)===swipeOpen)))swipeOpen=0;
      if(noteOpen&&!people.some(row=>Number(row.lead_id)===noteOpen))noteOpen=0;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);q('[data-field-locked]').hidden=!locked;
      const isOut=row=>marks.get(Number(row.lead_id))?.value==='abandon',isIn=row=>!!state.get(Number(row.lead_id))?.arrived;
      const clients=people.filter(row=>!isStaff(row)),team=people.filter(isStaff),out=clients.filter(isOut).length,present=clients.filter(row=>!isOut(row)&&isIn(row)).length;
      q('[data-field-presence-count]').innerHTML='<strong>'+present+' / '+(clients.length-out)+'</strong> présents'+(out?' · '+esc(plural(out,'abandon','abandons')):'')+(team.length?' · équipe '+team.filter(isIn).length+' / '+team.length:'');
      // The departure places to filter on, each with who is still to check there.
      const names=[...new Set([...places.values()].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
      if(placeFilter&&!names.includes(placeFilter))placeFilter='';
      const left=place=>people.filter(row=>(!place||places.get(Number(row.lead_id))===place)&&!isOut(row)&&!isIn(row)).length;
      // The rooms view (#1167) shows once the trip has rooms; it trades the search and places for the hébergements.
      const view=hasRooms(packet)?checkinView:'list',views=q('[data-field-checkin-views]');
      views.hidden=!hasRooms(packet);
      for(const button of views.querySelectorAll('[data-field-checkin-view]'))button.setAttribute('aria-pressed',String(button.dataset.fieldCheckinView===view));
      q('[data-field-search]').closest('.field-search').hidden=view==='rooms';
      keep(q('[data-field-room-hotels]'),view==='rooms'?hotelSwitch(packet):'');
      const tabs=q('[data-field-places]'),buttons=q('[data-field-place-buttons]'),chipFocus=buttons.contains(document.activeElement)?document.activeElement.dataset.fieldPlaceFilter:null;
      tabs.hidden=names.length<2||view==='rooms';
      keep(buttons,names.length<2?'':['',...names].map(place=>'<button type="button" data-field-place-filter="'+esc(place)+'" aria-pressed="'+(place===placeFilter)+'">'+esc(place||'Tous')+' <span>'+left(place)+'<span class="visually-hidden"> à pointer</span></span></button>').join(''));
      if(chipFocus!=null)[...buttons.querySelectorAll('[data-field-place-filter]')].find(chip=>chip.dataset.fieldPlaceFilter===chipFocus)?.focus({preventScroll:true});
      placeIndicator();
      const active=list.contains(document.activeElement)?document.activeElement:null,data=active?.dataset||{};
      const focus=!active?'':data.fieldCheck?'[data-field-check="'+data.fieldCheck+'"]':data.fieldEtat?'[data-field-etat="'+data.fieldEtat+'"][data-field-lead="'+data.fieldLead+'"]':data.fieldPlaceSelect?'[data-field-place-select="'+data.fieldPlaceSelect+'"]':data.fieldNote?'[data-field-note="'+data.fieldNote+'"]':'';
      const before=moved?rowTops(list):null;
      list.innerHTML=view==='rooms'?roomsView(packet,state,marks,locked):people.length?checkList(people,state,marks,places,locked,names,packet):empty('users','Aucun voyageur','');
      if(focus)q(focus)?.focus({preventScroll:true});
      if(before)slide(list,before);
      startEtats();
    }
    /** The departure places as tabs (2026-12-08): the indicator slides under the place chosen, as the CRM's segmented controls. */
    function placeIndicator(){
      const group=q('[data-field-places]'),selected=group?.querySelector('[aria-pressed="true"]'),indicator=group?.querySelector('.field-place-indicator');
      if(!selected||!indicator||group.hidden)return;
      indicator.style.width=selected.offsetWidth+'px';indicator.style.transform='translateX('+selected.offsetLeft+'px)';
    }
    /** Present or not (#831); present also clears « Ne répond pas » and « Abandon »: the traveller came (#1059). */
    function toggleArrival(id,moved,tone=''){
      const packet=packetNow(),people=packet.participants||[],person=people.find(row=>Number(row.lead_id)===id);
      if(!person||closed(packet.edition))return;
      const arrived=!presence(people).get(id)?.arrived,mark=etatOf(people).get(id),was=mark?.value||'',wasSince=mark?.since||'',entries=[{type:'check_depart',payload:{lead_id:id,value:arrived}}];
      if(arrived&&was)entries.push({type:'etat',payload:{lead_id:id,value:''}});
      // The ticked row moves down: the focus goes on to the next traveller to check.
      const buttons=[...host.querySelectorAll('[data-field-check]')],next=arrived?buttons[buttons.findIndex(button=>Number(button.dataset.fieldCheck)===id)+1]?.dataset.fieldCheck:'';
      try{sync.recordAll(editionId,entries);}catch(error){notice(error.message);return;}
      updateCheckin(moved);
      if(document.activeElement?.dataset?.fieldCheck===String(id)&&next)q('[data-field-check="'+next+'"]')?.focus({preventScroll:true});
      toast((arrived?'Présent : ':'Présence retirée : ')+(person.nom_complet||'Voyageur'),{glyph:arrived?'circle-check':'rotate-left',tone:arrived?tone:'',ms:arrived&&tone?7000:undefined,undo:()=>{
        const back=[{type:'check_depart',payload:{lead_id:id,value:!arrived}}];
        // Undoing « présent » also brings back the mark it cleared (#1059).
        if(arrived&&ETATS[was])back.push({type:'etat',payload:{lead_id:id,value:was,...(wasSince?{depuis:wasSince}:{})}});
        if(record(back))toast('Pointage annulé.',{glyph:'rotate-left'});
      }});
    }
    // ── Tickets (#1283): a ticket's QR code holds /CRM/terrain/?billet=<lead id> ───────────────────────
    const TICKET_UNKNOWN='Billet non reconnu : réservation introuvable ou annulée.';
    /** A ticket's outcome in the big toast (2026-12-15): green newly present, Triplan blue another trip, red no ticket, dark otherwise. */
    const ticketToast=(text,tone,glyph,options={})=>toast(text,{tone,glyph,ms:5000,...options});
    /** The trip saved on this device where the ticket's traveller is, or 0. */
    function ticketTrip(leadId){
      for(const trip of sync.cachedTrips()?.rows||[])if((sync.cached(trip.id)?.packet?.participants||[]).some(row=>Number(row.lead_id)===leadId))return Number(trip.id);
      return 0;
    }
    /**
     * A ticket opened by its link or scanned: a traveller of one of my trips is marked present on its Présences, as a
     * tap would, with « Annuler »; one of another trip gets which trip and with whom. A ticket never marks absent.
     */
    async function openTicket(raw){
      const leadId=Number(raw)||0;
      if(!(leadId>0)){ticketToast(TICKET_UNKNOWN,'invalid','circle-xmark');return;}
      let tripId=ticketTrip(leadId);
      if(!tripId){
        let found=null;
        try{found=await sync.ticket(leadId,events.signal);}
        catch(error){
          if(destroyed||error.name==='AbortError')return;
          if(error.status===404)ticketToast(TICKET_UNKNOWN,'invalid','circle-xmark');
          else if(error.offline)ticketToast('Hors ligne : voyageur absent de vos voyages enregistrés. Réessayez avec du réseau.','info','wifi');
          else notice(error.message);
          return;
        }
        if(destroyed)return;
        if(!found?.mine){otherTrip(found||{});return;}
        tripId=Number(found.edition?.id)||0;
      }
      if(editionId!==tripId||view!=='checkin')await show(tripId,{vue:VUES.checkin,focus:false});
      if(destroyed||editionId!==tripId)return;
      const packet=packetNow(),people=packet.participants||[],person=people.find(row=>Number(row.lead_id)===leadId);
      if(!person){ticketToast(TICKET_UNKNOWN,'invalid','circle-xmark');return;}
      if(closed(packet.edition)){ticketToast('Voyage clôturé : le pointage est fermé.','info','lock');return;}
      if(presence(people).get(leadId)?.arrived){ticketToast('Déjà présent : '+(person.nom_complet||'Voyageur'),'info','user-check');return;}
      toggleArrival(leadId,false,'present');
    }
    /** The traveller of another trip, in the blue toast: which trip, its dates and its leaders, with a call to the first one who has a phone. */
    function otherTrip(found){
      const edition=found.edition||{},leaders=(found.accompagnateurs||[]).filter(row=>String(row.nom||'').trim());
      const trip=[edition.destination||'un autre voyage',edition.date_depart?range(edition.date_depart,edition.date_retour):''].filter(Boolean).join(' · ');
      const names=leaders.map(row=>String(row.nom).trim()),caller=leaders.find(row=>phoneHref(row.telephone));
      const text=(found.nom||'Ce voyageur')+' voyage sur '+trip+(names.length?' avec '+names.join(' et ')+'.':' (pas encore d’accompagnateur).');
      const action=caller?{label:'Appeler '+String(caller.nom).trim().split(/\s+/)[0],run:()=>{if(!destroyed)window.location.assign(phoneHref(caller.telephone));}}:null;
      ticketToast(text,'trip','route',{ms:9000,action});
    }

    // ── Ticket scanner on Présences (#1284): the back camera reads one code, then closes until the button again ──
    const SCAN_HINT='Placez le QR code du billet dans le cadre.',SCAN_EVERY=200;
    let scanner=null,jsqrLoading=null;
    const canScan=()=>!!navigator.mediaDevices?.getUserMedia;
    /** The lead id in a ticket's link (…/CRM/terrain/?billet=<id>), or 0 for any other code. */
    function ticketOf(text){
      try{const url=new URL(String(text||'')),id=url.searchParams.get('billet')||'';return /\/CRM\/terrain\/?$/i.test(url.pathname)&&/^\d+$/.test(id)?Number(id):0;}catch{return 0;}
    }
    function loadJsqr(){
      if(window.jsQR)return Promise.resolve(window.jsQR);
      jsqrLoading??=new Promise((resolve,reject)=>{const node=document.createElement('script');node.src=window.CrmNextAssets?.url('vendor/jsqr.js')||'vendor/jsqr.js';
        node.onload=()=>window.jsQR?resolve(window.jsQR):reject(Error('jsqr'));node.onerror=()=>{jsqrLoading=null;node.remove();reject(Error('jsqr'));};document.head.append(node);});
      return jsqrLoading;
    }
    /** jsQR comes with a downloaded trip, so the first scan needs no network; a failed download is asked for again later. */
    function keepJsqr(){if(canScan())loadJsqr().catch(()=>{});}
    /**
     * jsQR on a frame cut down to 640 px. The browser's own reader only reads until jsQR is there: on an Android
     * phone without Google's barcode module it says it knows QR codes, then never finds one.
     */
    async function qrReader(){
      let detector=null;
      if(!window.jsQR&&'BarcodeDetector' in window){
        try{const formats=await window.BarcodeDetector.getSupportedFormats?.();if(!formats||formats.includes('qr_code'))detector=new window.BarcodeDetector({formats:['qr_code']});}catch{}
      }
      if(detector)keepJsqr();else await loadJsqr();
      const canvas=document.createElement('canvas'),context=canvas.getContext('2d',{willReadFrequently:true});
      return async video=>{
        if(!window.jsQR)return (await detector.detect(video))[0]?.rawValue||'';
        const width=video.videoWidth,height=video.videoHeight;if(!width||!height||!context)return '';
        const scale=Math.min(1,640/Math.max(width,height));canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
        context.drawImage(video,0,0,canvas.width,canvas.height);const image=context.getImageData(0,0,canvas.width,canvas.height);
        return window.jsQR(image.data,image.width,image.height,{inversionAttempts:'dontInvert'})?.data||'';
      };
    }
    function scanStatus(text){const node=q('[data-field-scanner-status]');if(node&&node.textContent!==text)node.textContent=text;}
    /** The page under the camera leaves the focus order; the toast stays reachable for « Annuler ». */
    function scanInert(on){for(const node of host.querySelectorAll('.field-bar,.field-body,.field-tabs,.field-fab'))node.inert=on;}
    const stopStream=session=>{for(const track of session?.stream?.getTracks?.()||[])track.stop();};
    async function openScanner(){
      if(scanner||!canScan())return;
      const session={stream:null,timer:0,read:null};scanner=session;
      q('[data-field-scanner]').hidden=false;q('.field-app').classList.add('is-scanning');scanInert(true);scanStatus(SCAN_HINT);
      q('[data-field-scan-close]').focus({preventScroll:true});
      try{
        session.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
        if(scanner!==session){stopStream(session);return;}
        const video=q('[data-field-scanner-video]');video.srcObject=session.stream;await video.play?.();
        session.read=await qrReader();
        if(scanner===session)scanLoop(session);
      }catch(error){
        stopStream(session);if(scanner!==session)return;
        const name=error?.name||'';
        scanStatus(name==='NotAllowedError'||name==='SecurityError'?'Accès à la caméra refusé : autorisez-le dans les réglages '+words.settings+'.'
          :name==='NotFoundError'||name==='OverconstrainedError'?'Aucune caméra disponible sur cet appareil.'
          :error?.message==='jsqr'?'Le lecteur de QR code n’a pas pu se charger. Réessayez avec du réseau.':'La caméra n’a pas pu démarrer.');
      }
    }
    /** A frame every 200 ms until a code is read. */
    function scanLoop(session){
      session.timer=setTimeout(async()=>{
        if(scanner!==session)return;
        let text='';try{text=await session.read(q('[data-field-scanner-video]'));}catch{}
        if(scanner!==session)return;
        if(text){await scanned(text);return;}
        scanLoop(session);
      },SCAN_EVERY);
    }
    /** Any code read closes the camera first, so it is read once; the big toast then says what it was (2026-12-15). */
    async function scanned(text){
      closeScanner();
      const id=ticketOf(text);navigator.vibrate?.(id?40:[60,50,60]);
      if(!id){ticketToast('Ce code n’est pas un billet Triplan.','invalid','circle-xmark');return;}
      await openTicket(id);
    }
    function closeScanner(){
      const session=scanner;if(!session)return;
      scanner=null;clearTimeout(session.timer);stopStream(session);
      const video=q('[data-field-scanner-video]');if(video){video.pause?.();video.srcObject=null;}
      q('[data-field-scanner]').hidden=true;q('.field-app').classList.remove('is-scanning');scanInert(false);
      const button=q('[data-field-scan-open]');if(button&&!button.hidden)button.focus({preventScroll:true});
    }
    /** « Ne répond pas » or « Abandon », or no mark when the same one is tapped again; abandon also takes the traveller off the present (#1059). */
    function setEtat(id,value,moved){
      const packet=packetNow(),people=packet.participants||[],person=people.find(row=>Number(row.lead_id)===id);
      if(!person||isStaff(person)||closed(packet.edition)||!ETATS[value])return;
      const mark=etatOf(people).get(id),was=mark?.value||'',wasSince=mark?.since||'',here=!!presence(people).get(id)?.arrived,next=was===value?'':value,entries=[{type:'etat',payload:{lead_id:id,value:next}}];
      if(next==='abandon'&&here)entries.push({type:'check_depart',payload:{lead_id:id,value:false}});
      const keyboard=!!document.activeElement?.closest?.('.field-swipe-actions');
      try{sync.recordAll(editionId,entries);}catch(error){notice(error.message);return;}
      // The focus leaves the options first: put back on them by the repaint, it would open the row again.
      swipeOpen=0;if(keyboard)q('[data-field-check="'+id+'"]')?.focus({preventScroll:true});
      updateCheckin(moved);
      toast((next?ETATS[next]+' : ':'Plus de marque : ')+(person.nom_complet||'Voyageur'),{glyph:next?ETAT_ICONS[next]:'rotate-left',undo:()=>{
        const back=[{type:'etat',payload:{lead_id:id,value:was,...(was&&wasSince?{depuis:wasSince}:{})}}];
        if(next==='abandon'&&here)back.push({type:'check_depart',payload:{lead_id:id,value:true}});
        if(record(back))toast('Marque annulée.',{glyph:'rotate-left'});
      }});
    }
    /** A departure place picked from the edition's places (2026-12-08); the row closes and the choice can be undone. */
    function changePlace(id,raw){
      const packet=packetNow(),people=packet.participants||[],person=people.find(row=>Number(row.lead_id)===id);
      if(!person||closed(packet.edition))return;
      const was=placesOf(people).get(id)||'',value=String(raw||'').replace(/\s+/g,' ').trim(),name=person.nom_complet||'Voyageur';
      if(!value||value.length>100||value===was)return;
      try{sync.record(editionId,'ville_depart',{lead_id:id,value});}catch(error){notice(error.message);updateCheckin();return;}
      swipeOpen=0;q('[data-field-check="'+id+'"]')?.focus({preventScroll:true});updateCheckin();
      // The server needs a place: one that had none cannot go back to none.
      toast('Point de départ de '+name+' : '+value+'.',{glyph:'location-dot',undo:was?()=>{if(record([{type:'ville_depart',payload:{lead_id:id,value:was}}]))toast('Point de départ rétabli : '+was+'.',{glyph:'rotate-left'});}:null});
    }
    const linePrice=(row,label='')=>Number(row.prix_negocie)>0?'<span class="field-money">'+esc(label+money(row.prix_negocie)+(row.unite_prix?' '+row.unite_prix:''))+'</span>':'';
    /** What is left to pay a provider line, as the server computed it from what the office already paid (#511; the hotel and the guide since 2026-12-08). */
    function providerDue(row){
      if(row.reste_a_payer==null)return '';
      const left=Number(row.reste_a_payer),paid=Number(row.deja_paye||0);
      if(left>0)return '<span class="field-money"><b class="is-due">'+esc((row.role==='transport'?'Reste à payer au chauffeur : ':'Reste à payer : ')+money(left))+'</b>'+(paid>0?esc(' · déjà payé '+money(paid)):'')+'</span>';
      return paid>0?'<span class="field-money"><b class="is-settled">'+icon('circle-check')+' Déjà réglé</b></span>':'';
    }
    /** The activities a provider of the destination's activities runs (2026-12-08). */
    const activitiesOf=row=>Array.isArray(row.activites)&&row.activites.length?'<span>'+esc(row.activites.join(', '))+'</span>':'';
    /** « Contacts importants » (2026-12-08): the destination's, then those of every trip, each with its call link. */
    function contacts(rows){
      if(!rows.length)return '<p class="field-none">Aucun contact renseigné.</p>';
      return '<ul class="field-rows">'+rows.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.nom)+'</strong><span>'+esc([row.telephone,row.note].filter(Boolean).join(' · '))+'</span></span>'+call(row.telephone,row.nom,2)+'</li>').join('')+'</ul>';
    }
    function providers(rows){
      if(!rows.length)return '<p class="field-none">Aucun prestataire engagé.</p>';
      return '<ul class="field-rows">'+rows.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.nom)+'</strong><span>'+esc([ROLES[row.role]||row.role,row.contact].filter(Boolean).join(' · '))+'</span>'+activitiesOf(row)+linePrice(row)+providerDue(row)+'</span>'+maps(row.lien_maps,row.nom)+call(row.telephone,row.nom)+'</li>').join('')+'</ul>';
    }

    // ── Calls before the trip (#836) ───────────────────────────────────────
    /**
     * One entry per provider and role, its lines together: one call reaches the company, so its lines share the
     * tick. The server's tick, then the ticks still waiting on this device (the last one wins). A trip saved on
     * this device before #836 has no provider id: its lines show, without a tick.
     */
    function providerCalls(packet){
      const firms=new Map();
      for(const row of packet.prestataires||[]){
        const id=Number(row.prestataire_id)||0,key=id?row.role+':'+id:'ligne:'+row.engage_id;
        if(!firms.has(key))firms.set(key,{key,id,role:row.role,nom:row.nom,contact:row.contact,telephone:row.telephone,lien_maps:row.lien_maps,lines:[],done:!!row.check_appel,waiting:false});
        firms.get(key).lines.push(row);
      }
      // The providers of the destination's activities (2026-12-08): no engagement line, their activities instead.
      for(const row of packet.prestataires_activites||[]){const id=Number(row.prestataire_id)||0,key='activite:'+id;if(id&&!firms.has(key))firms.set(key,{key,id,role:'activite',nom:row.nom,contact:row.contact,telephone:row.telephone,lien_maps:row.lien_maps,lines:[],activites:row.activites||[],done:!!row.check_appel,waiting:false});}
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='check_appel'){const firm=firms.get(String(row.payload?.role)+':'+Number(row.payload?.prestataire_id));if(firm){firm.done=!!row.payload.value;firm.waiting=true;}}
      return [...firms.values()];
    }
    // ── Préparation (#836, #1057): the kit, the provider calls and the welcome message ──
    function renderPreparation(entry,failed){
      tripHeader(entry.packet?.edition||{});
      // A private trip (#1500) has only its kit: no treasury, provider calls or welcome message.
      const mods=modulesOf(entry.packet?.edition),shape=mods.join(' ');
      if(q('[data-field-prep]')?.dataset.fieldPrep!==shape){
        // The client calls left this tab on 2026-12-08; the welcome message is written per destination.
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-prep="'+esc(shape)+'" aria-label="Préparation"><p class="field-locked" data-field-prep-locked hidden>'+icon('lock')+' Voyage clôturé : la préparation est fermée.</p>'
          // The trip's treasurer (#1374): taken before the departure, needed by the closure.
          +(mods.includes('caisse')?'<section class="field-check-group" aria-labelledby="field-prep-treasury"><h3 id="field-prep-treasury" tabindex="-1">'+icon('vault')+' Trésorerie</h3><div data-field-treasury></div></section>':'')
          +'<section class="field-check-group" aria-labelledby="field-prep-kit"><h3 id="field-prep-kit" tabindex="-1">'+icon('suitcase-medical')+' Matériel à emporter <span data-field-kit-count></span></h3><div data-field-kit-list></div></section>'
          +(mods.includes('prestataires')?'<section class="field-check-group" aria-labelledby="field-prep-providers"><h3 id="field-prep-providers" tabindex="-1">'+icon('handshake')+' Appels prestataires <span data-field-appel-count></span></h3><div data-field-appel-list></div></section>':'')
          +(mods.includes('bienvenue')?'<section class="field-check-group" aria-labelledby="field-prep-welcome"><h3 id="field-prep-welcome">'+icon('comment-dots')+' Message de bienvenue</h3><div data-field-welcome></div></section>':'')
          +'</section>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updatePreparation();
    }
    function firmRow(firm,locked){
      const several=firm.lines.length>1;
      return '<li class="field-check-row"><button type="button" class="field-check" data-field-appel="'+esc(firm.key)+'" aria-pressed="'+firm.done+'" aria-label="'+esc('Prestataire appelé : '+firm.nom)+'"'+(firm.id&&!locked?'':' disabled')+'>'+(firm.done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(firm.nom)+'</strong><span>'+esc([ROLES[firm.role]||firm.role,firm.contact].filter(Boolean).join(' · '))+'</span>'
        +activitiesOf(firm)+firm.lines.map((row,index)=>linePrice(row,several?'Ligne '+(index+1)+' : ':'')+providerDue(row)).join('')+'</span>'
        +maps(firm.lien_maps,firm.nom)+call(firm.telephone,firm.nom)+'</li>';
    }
    /** Updates the kit, the calls and the welcome message in place, so the focused row keeps its focus. */
    function updatePreparation(){
      const list=q('[data-field-kit-list]');if(!list)return;
      const packet=packetNow(),firms=providerCalls(packet),locked=closed(packet.edition),kit=kitState(packet);
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);q('[data-field-prep-locked]').hidden=!locked;
      const appelCount=q('[data-field-appel-count]'),appelList=q('[data-field-appel-list]'),welcome=q('[data-field-welcome]'),treasury=q('[data-field-treasury]');
      if(appelCount)appelCount.textContent=firms.filter(firm=>firm.done).length+' / '+firms.length;
      q('[data-field-kit-count]').textContent=kit.length?kit.filter(item=>item.done).length+' / '+kit.length:'';
      const active=host.contains(document.activeElement)?document.activeElement.dataset:{},focused=active.fieldAppel?'[data-field-appel="'+active.fieldAppel+'"]':active.fieldKit?'[data-field-kit="'+active.fieldKit+'"]':'';
      if(appelList)appelList.innerHTML=firms.length?'<ul class="field-rows">'+firms.map(firm=>firmRow(firm,locked)).join('')+'</ul>':'<p class="field-none">Aucun prestataire engagé.</p>';
      // The kit (#1057): one tap per item, as the consignes of the programme.
      list.innerHTML=kit.length?'<ul class="field-consignes field-kit">'+kit.map(item=>'<li><button type="button" class="field-consigne'+(item.done?' is-done':'')+'" data-field-kit="'+esc(item.id)+'" aria-pressed="'+item.done+'"'+(locked?' disabled':'')+'>'+(item.done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'<span class="field-consigne-text">'+esc(item.texte)+'</span></button></li>').join('')+'</ul>'
        :'<p class="field-none">'+(packet.preparation?'Aucun matériel listé pour ce voyage.':'Actualisez ce voyage avec du réseau pour voir le matériel.')+'</p>';
      if(welcome)keep(welcome,welcomeBlock(packet));
      if(treasury)keep(treasury,treasuryBlock(packet));
      if(focused)q(focused)?.focus({preventScroll:true});
    }
    function toggleFirm(key){
      const packet=packetNow(),firm=providerCalls(packet).find(row=>row.key===key);
      if(!firm?.id||closed(packet.edition))return;
      try{sync.record(editionId,'check_appel',{prestataire_id:firm.id,role:firm.role,value:!firm.done});}catch(error){notice(error.message);return;}
      updatePreparation();q('[data-field-appel="'+key+'"]')?.focus({preventScroll:true});
    }
    // ── Kit to take and the welcome message (#1057) ───────────────────────
    /** The office's kit list with its ticks, then the ticks still waiting on this device (the last one wins). */
    function kitState(packet){
      const rows=(packet.preparation?.materiel||[]).map(item=>({id:String(item.id||''),texte:String(item.texte||''),done:!!item.fait,waiting:false})).filter(item=>safeId(item.id)),byId=new Map(rows.map(item=>[item.id,item]));
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='check_materiel'){const item=byId.get(String(row.payload?.materiel_id||''));if(item){item.done=!!row.payload.value;item.waiting=true;}}
      return rows;
    }
    function toggleKit(id){
      const packet=packetNow(),item=kitState(packet).find(row=>row.id===id);
      if(!item||closed(packet.edition))return;
      try{sync.record(editionId,'check_materiel',{materiel_id:id,value:!item.done});}catch(error){notice(error.message);return;}
      updatePreparation();q('[data-field-kit="'+id+'"]')?.focus({preventScroll:true});
    }
    /** The destination's WhatsApp welcome message, with this trip's details in its {variables}. */
    function welcomeText(packet){
      const template=String(packet.preparation?.message_bienvenue||'').trim();if(!template)return '';
      const edition=packet.edition||{},first=(packet.programme||[]).find(row=>row.etape),guide=String(config.user?.name||'').trim().split(/\s+/)[0]||'';
      const values={destination:edition.destination_court||edition.destination||'',date_depart:longDate(edition.date_depart),date_retour:longDate(edition.date_retour),accompagnateur:guide,premier_rdv:first?[longDate(first.date),clock(first.heure)||String(first.heure||''),first.etape].filter(Boolean).join(' · '):''};
      return template.replace(/\{(\w+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?values[key]:match);
    }
    function welcomeBlock(packet){
      const text=welcomeText(packet);
      if(!text)return '<p class="field-none">'+(packet.preparation?'Pas de message de bienvenue pour cette destination.':'Actualisez ce voyage avec du réseau pour voir le message.')+'</p>';
      return '<p class="field-welcome-text">'+esc(text)+'</p><div class="field-welcome-actions"><button type="button" class="button primary" data-field-welcome-copy>'+icon('copy')+' Copier le message</button><a class="button" href="https://wa.me/?text='+esc(encodeURIComponent(text))+'" target="_blank" rel="noopener noreferrer"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Ouvrir WhatsApp<span class="visually-hidden">'+words.outside+'</span></a></div>';
    }
    async function copyWelcome(){
      const text=welcomeText(packetNow());if(!text)return;
      let done=false;
      try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);done=true;}}catch{}
      if(!done){
        // Without the clipboard API (plain http, older browsers): a hidden text area and the copy command.
        const area=document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.className='visually-hidden';document.body.append(area);area.select();
        try{done=document.execCommand('copy');}catch{}
        area.remove();q('[data-field-welcome-copy]')?.focus({preventScroll:true});
      }
      if(!destroyed&&view==='preparation')toast(done?'Message copié.':'Copie impossible : sélectionnez le texte du message.',{glyph:done?'copy':'triangle-exclamation'});
    }
    // ── Closure (#837, #1063) ──────────────────────────────────────────────
    const SENT={soumis:'Clôture envoyée au bureau',valide:'Validé par le bureau',cloture:'Voyage clôturé'};
    const decided=edition=>['valide','cloture'].includes(edition?.statut);
    const signed=value=>{const amount=Number(value||0);return (amount>0?'+':amount<0?'−':'')+money(Math.abs(amount));};
    /** Field mode (#1056): inside a trip, its header, tabs and expenses button replace the CRM menu and header. */
    function fieldChrome(){
      const inTrip=tripView()&&editionId>0;
      document.documentElement.classList.toggle('field-mode',inTrip);
      // A private trip (#1500) has no expenses and no closure.
      const mods=inTrip?tripModules():GROUP_MODULES;
      q('[data-field-tabs]').hidden=!inTrip||!mods.length;q('[data-field-fab]').hidden=!inTrip||view==='expenses'||view==='bilan'||!mods.includes('depenses');q('[data-field-close-open]').hidden=!inTrip||!mods.includes('cloture');
      const organiser=inTrip?packetNow().edition?.organisateur:null,organiserHref=phoneHref(organiser?.telephone),organiserButton=q('[data-field-organiser]');
      organiserButton.hidden=!organiserHref||q('[data-field-fab]').hidden;q('.field-app').classList.toggle('has-organiser',!organiserButton.hidden);
      const scan=q('[data-field-scan-open]');scan.hidden=!inTrip||view!=='checkin'||!canScan()||closed(packetNow().edition);
      q('.field-app').classList.toggle('has-scanner',!scan.hidden);if(scan.hidden)closeScanner();
      if(organiserHref){const label='Appeler l’organisateur : '+String(organiser.nom||'');organiserButton.href=organiserHref;organiserButton.setAttribute('aria-label',label);organiserButton.title=label;}else organiserButton.removeAttribute('href');
      if(!inTrip)return;
      const active=TAB_OF[view]||'',shown=tabsShown(),index=shown.findIndex(([key])=>key===active),bar=q('[data-field-tabs]');if(active)lastTab=active;
      for(const tab of host.querySelectorAll('[data-field-tab]')){tab.hidden=!shown.some(([key])=>key===tab.dataset.fieldTab);if(tab.dataset.fieldTab===active)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');}
      // The highlight slides to the tab opened, as the CRM's segmented controls (2026-12-08).
      bar.style.setProperty('--field-tab',String(Math.max(index,0)));bar.style.setProperty('--field-tab-count',String(shown.length||TABS.length));bar.classList.toggle('has-current',index>=0);
      closeButton();
    }
    /** Who still blocks the closure: clients neither present nor in abandon, and clients not in abandon who still owe (#1063). */
    function closureState(packet){
      const clients=clientsOf(packet),here=presence(clients),marks=etatOf(clients),dues=balancesOf(packet),out=row=>marks.get(Number(row.lead_id))?.value==='abandon';
      const missing=clients.filter(row=>!out(row)&&!here.get(Number(row.lead_id))?.arrived),owing=clients.filter(row=>!out(row)&&dues.get(Number(row.lead_id)).total>0);
      // The trip's cash (#1374, RH-25): a treasurer, and nobody else still holding trip cash.
      const cash=cashState(packet);
      return {missing,owing,cash,ready:!!packet.edition&&!missing.length&&!owing.length&&cash.treasurer&&!cash.holders.length};
    }
    const closureWhy=state=>[state.missing.length?plural(state.missing.length,'voyageur ni présent ni en abandon','voyageurs ni présents ni en abandon'):'',state.owing.length?plural(state.owing.length,'voyageur doit','voyageurs doivent')+' encore de l’argent':'',
      state.cash&&!state.cash.treasurer?'personne ne tient la trésorerie':'',state.cash?.holders?.length?plural(state.cash.holders.length,'membre de l’équipe a','membres de l’équipe ont')+' encore de l’argent du voyage':''].filter(Boolean).join(' · ')||'voyage pas encore chargé';
    /** « Clôturer » opens the closure once every client is present or in abandon and nobody else owes anything; until then a tap says why. */
    function closeButton(){
      const button=q('[data-field-close-open]');if(!button||button.hidden)return;
      const packet=packetNow(),statut=packet.edition?.statut,state=closureState(packet),open=!!SENT[statut]||state.ready;
      const label={soumis:'Clôture envoyée',valide:'Validé par le bureau',cloture:'Voyage clôturé'}[statut]||'Clôturer le voyage';
      button.setAttribute('aria-disabled',String(!open));button.classList.toggle('is-ready',state.ready&&!SENT[statut]);
      button.setAttribute('aria-label',label);button.title=label;
      if(view==='bilan')button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    }
    /** Where the closure stands: sent, validated or closed by the office, with when. */
    function bilanState(edition,bilan){
      const statut=edition?.statut,at=stamp(statut==='soumis'?bilan?.soumis_at:bilan?.decide_at);
      if(SENT[statut])return '<p class="field-presence-left is-done">'+icon(statut==='cloture'?'lock':statut==='valide'?'circle-check':'paper-plane')+' '+esc(SENT[statut]+(at?' le '+at:''))+'</p>';
      return '<p class="field-presence-left">'+icon('flag-checkered')+' Voyage pas encore clôturé.</p>';
    }
    /** A closure sent before starts from what the accompagnateur sent. */
    function seedClosure(packet){
      if(closureSeeded===editionId)return;
      closureSeeded=editionId;closureDraft.clear();closureNote=String(packet.bilan?.commentaire||'');
      for(const row of packet.bilan?.confirmations||[])closureDraft.set(String(row.engage_id),{montant:String(row.montant).replace('.',','),commentaire:String(row.commentaire||'')});
    }
    /** Travellers present: neither in abandon nor still to check. */
    function presentCount(packet){
      const clients=clientsOf(packet),here=presence(clients),marks=etatOf(clients);
      return clients.filter(row=>marks.get(Number(row.lead_id))?.value!=='abandon'&&here.get(Number(row.lead_id))?.arrived).length;
    }
    /**
     * What is left to pay a provider line on site: the server's balance (#511, 2026-12-08), else its price per person
     * × the travellers present, less what the office already paid; null when it cannot be known.
     */
    function lineDue(line,present){
      if(line.reste_a_payer!=null)return cents(line.reste_a_payer);
      const price=Number(line.prix_negocie||0),paid=Number(line.deja_paye||0);if(!(price>0))return null;
      return Math.max(0,cents((/personne/i.test(String(line.unite_prix||''))?price*present:price)-paid));
    }
    /** Each provider line of the trip (#1063): what was agreed, what the expenses already say, and what the accompagnateur enters. */
    function closureLines(packet){
      const charges=expenseRows(packet).filter(row=>!row.annule),present=presentCount(packet);
      return (packet.prestataires||[]).map(line=>{
        const key=String(line.engage_id),noted=cents(charges.filter(row=>String(row.engage_id||'')===key).reduce((sum,row)=>sum+Number(row.montant||0),0));
        const perPerson=/personne/i.test(String(line.unite_prix||''));
        return {line,key,noted,expected:lineDue(line,present),perPerson,present,draft:closureDraft.get(key)||{montant:noted>0?String(noted).replace('.',','):'',commentaire:''}};
      });
    }
    function closureLine({line,key,noted,expected,perPerson,present,draft}){
      const agreed=line.reste_a_payer!=null?(line.role==='transport'?'reste à payer au chauffeur ':'reste à payer ')+money(line.reste_a_payer):Number(line.prix_negocie)>0?money(line.prix_negocie)+(line.unite_prix?' '+line.unite_prix:'')+(perPerson?' × '+plural(present,'présent','présents'):''):'';
      return '<li class="field-closure-line"><span class="field-row-main"><strong>'+esc(line.nom)+'</strong><span>'+esc([ROLES[line.role]||line.role,agreed].filter(Boolean).join(' · '))+'</span>'+(noted>0?'<span>'+icon('receipt')+' '+esc('Déjà noté en dépenses : '+money(noted))+'</span>':'')+'</span>'
        +'<div class="field-closure-inputs"><label class="field">Payé sur place (MAD)<input type="text" inputmode="decimal" autocomplete="off" data-field-closure-amount="'+esc(key)+'" value="'+esc(draft.montant)+'"></label>'
        +(expected!=null?'<button type="button" class="chip field-fill" data-field-closure-fill="'+esc(key)+'" data-amount="'+expected+'">'+esc('Prévu : '+money(expected))+'</button>':'')
        +'<label class="field">Commentaire<input type="text" maxlength="300" autocomplete="off" data-field-closure-comment="'+esc(key)+'" value="'+esc(draft.commentaire)+'" placeholder="Obligatoire si 0"></label></div></li>';
    }
    /**
     * What the closure sends: one confirmation per provider line, and an expense for what was paid on site beyond the
     * expenses already noted for that provider. Returns the first mistake instead, with the field to fix.
     */
    function closurePlan(packet){
      const charges=[],confirmations=[];
      for(const {line,key,noted,draft} of closureLines(packet)){
        const amount=parseAmount(draft.montant),note=String(draft.commentaire||'').replace(/\s+/g,' ').trim(),name=String(line.nom||'ce prestataire');
        if(!(amount>=0&&amount<=1000000))return {error:'Indiquez ce qui a été payé à '+name+' sur place, 0 si rien.',focus:'[data-field-closure-amount="'+key+'"]'};
        if(amount===0&&!note)return {error:'Expliquez en commentaire pourquoi rien n’a été payé à '+name+'.',focus:'[data-field-closure-comment="'+key+'"]'};
        if(amount<noted-0.005)return {error:'Pour '+name+', les dépenses déjà notées font '+money(noted)+' : corrigez le montant ou annulez la dépense en trop.',focus:'[data-field-closure-amount="'+key+'"]'};
        const extra=cents(amount-noted);
        if(extra>0)charges.push({type:'charge',payload:{categorie:PROVIDER_CATEGORY[line.role]||'autre',libelle:name.slice(0,100),montant:extra,engage_id:key,note:('Clôture'+(note?' : '+note:'')).slice(0,300),cloture:true}});
        confirmations.push({engage_id:key,montant:amount,commentaire:note});
      }
      return {charges,confirmations,commentaire:closureNote.trim().slice(0,2000)};
    }
    /**
     * Focuses a control. A select is shown by the CRM's shared dropdown (controls.js), which hides it once its own
     * mutation observer has run: the dropdown's button then takes the focus (#1374).
     */
    function focusField(node){
      if(!node)return;
      node.focus({preventScroll:true});
      if(node.tagName==='SELECT')queueMicrotask(()=>{const button=node.nextElementSibling?.matches?.('.choice-control')?node.nextElementSibling.querySelector('button'):null;if(button&&node.isConnected)button.focus({preventScroll:true});});
    }
    /** Re-renders a block only when it changed, keeping the focused field (and its caret) by its data attribute. */
    function keep(node,html){
      if(!node||painted.get(node)===html)return;
      // The focused control is found again by all its data-field-* attributes (two fill chips differ only by their type);
      // a shared dropdown stands for the select just before it.
      let active=node.contains(document.activeElement)?document.activeElement:null;
      const dropdown=active?.closest?.('.choice-control');if(dropdown&&dropdown.previousElementSibling?.tagName==='SELECT')active=dropdown.previousElementSibling;
      const attrs=active?[...active.attributes].filter(item=>item.name.startsWith('data-field-')).map(item=>[item.name,item.value]):[];
      let caret=null;if(active?.tagName==='INPUT')try{caret=[active.selectionStart,active.selectionEnd];}catch{}
      node.innerHTML=html;painted.set(node,html);
      if(attrs.length){const target=[...node.querySelectorAll('['+attrs[0][0]+']')].find(item=>attrs.every(([name,value])=>item.getAttribute(name)===value));if(target){focusField(target);if(caret)try{target.setSelectionRange(...caret);}catch{}}}
    }
    function renderBilan(entry,failed){
      subHeader('Clôture du voyage',entry.packet?.edition||{});
      if(!q('[data-field-bilan]')){
        const section=(key,title,extra='')=>'<section class="card field-card" aria-labelledby="field-bilan-'+key+'" data-field-bilan-part="'+key+'"><h3 id="field-bilan-'+key+'"'+(key==='send'?' tabindex="-1"':'')+'>'+title+extra+'</h3><div data-field-bilan-'+key+'></div></section>';
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-bilan>'
          +section('checks','Avant de clôturer')+section('providers','Payé aux prestataires')+section('totals','Totaux')+section('kinds','Dépenses par catégorie')
          +'<section class="card field-card" aria-labelledby="field-bilan-note" data-field-bilan-part="note"><h3 id="field-bilan-note">Commentaires et remarques</h3><label class="field field-closure-note" data-field-closure-note-wrap><span class="visually-hidden">Commentaires et remarques pour le bureau</span><textarea data-field-closure-note rows="4" maxlength="2000" placeholder="Incidents, retards, remarques sur les prestataires…"></textarea></label><div data-field-bilan-note-read></div></section>'
          +section('send','Envoi au bureau')
          +'<p class="field-cash-error" data-field-bilan-error role="alert" hidden></p><p class="field-presence-left is-done" data-field-bilan-status role="status" aria-live="polite"></p></div>';
      }
      seedClosure(entry.packet||{});
      const note=q('[data-field-closure-note]');if(note&&document.activeElement!==note)note.value=closureNote;
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updateBilan();
    }
    /** Updates the closure in place: a sync keeps what was typed, the focused field and the confirmation open. */
    function updateBilan(){
      const send=q('[data-field-bilan-send]');if(!send)return;
      const packet=packetNow(),edition=packet.edition||{},bilan=packet.bilan,rows=[...sync.pending(editionId),...tripCashAll()],online=sync.state().online,locked=decided(edition)||closed(edition);
      const waiting=rows.filter(row=>row.state==='pending').length,refused=rows.filter(row=>row.state==='rejected').length,receipts=sync.receipts(editionId).filter(row=>row.state==='waiting').length;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      for(const part of host.querySelectorAll('[data-field-bilan-part]')){const key=part.dataset.fieldBilanPart;part.hidden=!bilan&&key!=='totals'||locked&&key==='checks';}
      if(!bilan){q('[data-field-bilan-totals]').innerHTML='<p class="field-none">Bilan pas encore chargé : actualisez ce voyage avec du réseau.</p>';send.innerHTML='';return;}
      const state=closureState(packet),lines=closureLines(packet);
      const check=(ok,text,go='',label='')=>'<li class="'+(ok?'is-done':'is-due')+'">'+icon(ok?'circle-check':'circle-exclamation')+'<span>'+esc(text)+'</span>'+(!ok&&go?'<button type="button" class="button compact" data-field-go="'+go+'">'+esc(label)+'</button>':'')+'</li>';
      keep(q('[data-field-bilan-checks]'),'<ul class="field-closure-checks">'
        +check(!state.missing.length,state.missing.length?closureWhy({missing:state.missing,owing:[]})+'.':'Chaque voyageur est présent ou en abandon.','checkin','Présences')
        +check(!state.owing.length,state.owing.length?closureWhy({missing:[],owing:state.owing})+'.':'Tout est encaissé.','payments','Paiements')
        +(state.cash.known?check(state.cash.treasurer,state.cash.treasurer?'Trésorerie tenue par '+(state.cash.name||'un accompagnateur')+'.':'Personne ne tient la trésorerie.','preparation','Trésorerie')
          +check(!state.cash.holders.length,state.cash.holders.length?state.cash.holders.map(row=>row.nom+' ('+signedMoney(row.solde)+')').join(', ')+' : argent du voyage à régler avec le trésorier.':'L’argent du voyage est chez le trésorier.','preparation','Trésorerie'):'')
        +check(!waiting&&!receipts,waiting||receipts?plural(waiting+receipts,'saisie attend','saisies attendent')+' l’envoi.':'Toutes les saisies sont envoyées.')
        +'</ul>');
      q('[data-field-bilan-totals]').innerHTML='<dl class="workspace-facts field-cash-facts"><div><dt>Entrées</dt><dd>'+esc(money(bilan.entrees))+'</dd></div><div><dt>Dépenses</dt><dd>'+esc(money(bilan.depenses))+'</dd></div>'
        +'<div><dt>Différence</dt><dd'+(Number(bilan.difference)<0?' class="is-due"':'')+'>'+esc(signed(bilan.difference))+'</dd></div><div><dt>Reste à encaisser</dt><dd'+(Number(bilan.reste_a_encaisser)>0?' class="is-due"':'')+'>'+esc(money(bilan.reste_a_encaisser))+'</dd></div></dl>'
        +(waiting?'<p class="field-cash-wait">'+icon('clock')+' '+esc(waiting>1?waiting+' saisies ne sont pas encore comptées : elles attendent l’envoi.':'1 saisie n’est pas encore comptée : elle attend l’envoi.')+'</p>':'');
      const kinds=bilan.categories||[];
      keep(q('[data-field-bilan-kinds]'),(kinds.length?'<ul class="field-rows">'+kinds.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.libelle||EXPENSE_CATEGORIES[row.categorie]||'Autre')+'</strong><span>'+esc(plural(Number(row.nombre||0),'dépense','dépenses'))+'</span></span><span class="field-bilan-amount">'+esc(money(row.montant))+'</span></li>').join('')+'</ul>':'<p class="field-none">Aucune dépense notée.</p>')
        +(locked?'':'<button type="button" class="button full field-bilan-expenses" data-field-expenses-open>'+icon('receipt')+' Voir les dépenses</button>'));
      // What was paid on site to each provider, with a comment (#1063); read-only once the office decided.
      keep(q('[data-field-bilan-providers]'),locked
        ?((bilan.confirmations||[]).length?'<ul class="field-rows">'+bilan.confirmations.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.nom)+'</strong>'+(row.commentaire?'<span>'+esc(row.commentaire)+'</span>':'')+'</span><span class="field-bilan-amount">'+esc(money(row.montant))+'</span></li>').join('')+'</ul>':'<p class="field-none">Aucun montant confirmé.</p>')
        :lines.length?'<p class="field-hint">Ce que vous avez payé sur place à chacun ; 0 avec un commentaire si rien.</p><ul class="field-closure-lines">'+lines.map(closureLine).join('')+'</ul>':'<p class="field-none">Aucun prestataire engagé sur ce voyage.</p>');
      q('[data-field-closure-note-wrap]').hidden=locked;
      q('[data-field-bilan-note-read]').innerHTML=locked?(bilan.commentaire?'<p class="field-notes">'+esc(bilan.commentaire)+'</p>':'<p class="field-none">Aucun commentaire.</p>'):'';
      // Closing needs every client present or in abandon, everything collected, the network and every entry sent.
      // While the closure sends, its own provider expenses wait too: they do not cancel the confirmation.
      const blocked=locked?'decided':!state.ready?'conditions':!online?'offline':(waiting||receipts)&&!bilanBusy?'waiting':'',alerts=[];
      if(!locked&&refused)alerts.push(plural(refused,'saisie refusée','saisies refusées')+' : voyez le voyage.');
      if(!locked&&!lines.length&&(bilan.alertes||[]).includes('charges_vides'))alerts.push('Aucune dépense notée.');
      const why={decided:edition.statut==='cloture'?'Voyage clôturé : plus rien ne change.':'Le bureau a validé ce voyage.',conditions:'Clôture possible quand chaque voyageur est présent ou en abandon, que tout est encaissé et que l’argent du voyage est chez le trésorier.',offline:'Hors ligne : la clôture demande le réseau.',waiting:'Attendez l’envoi des saisies pour clôturer.'}[blocked]||'';
      if(blocked&&!bilanBusy)bilanConfirm=false;
      const active=host.contains(document.activeElement)?document.activeElement:null,control=['fieldBilanSubmit','fieldBilanConfirm','fieldBilanCancel'].find(key=>active&&key in active.dataset)||'';
      const action=blocked==='decided'?''
        :bilanConfirm?'<div class="field-bilan-confirm" role="group" aria-labelledby="field-bilan-ask"><p id="field-bilan-ask"><strong>Clôturer ce voyage ?</strong> Le bureau reçoit vos montants et vos remarques, puis vérifie le voyage.</p>'
          +'<button type="button" class="button primary full" data-field-bilan-confirm'+(bilanBusy?' disabled':'')+'>'+icon('flag-checkered')+' '+(bilanBusy?'Envoi…':'Confirmer la clôture')+'</button><button type="button" class="button full" data-field-bilan-cancel'+(bilanBusy?' disabled':'')+'>Annuler</button></div>'
        :'<button type="button" class="button primary full" data-field-bilan-submit'+(blocked?' disabled aria-describedby="field-bilan-why"':'')+'>'+icon('flag-checkered')+' '+(edition.statut==='soumis'?'Clôturer à nouveau':'Clôturer le voyage')+'</button>';
      send.innerHTML=bilanState(edition,bilan)
        +(alerts.length?'<ul class="field-bilan-alerts" aria-label="À vérifier avant de clôturer">'+alerts.map(text=>'<li>'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></li>').join('')+'</ul>':'')
        +(why?'<p class="field-locked" id="field-bilan-why">'+icon(blocked==='offline'?'wifi':blocked==='waiting'?'clock':'lock')+' '+esc(why)+'</p>':'')+action;
      if(control){const key={fieldBilanSubmit:'data-field-bilan-submit',fieldBilanConfirm:'data-field-bilan-confirm',fieldBilanCancel:'data-field-bilan-cancel'}[control];(q('['+key+']:not([disabled])')||q('[data-field-bilan-confirm]:not([disabled])')||q('#field-bilan-send'))?.focus({preventScroll:true});}
    }
    function bilanSay(error,done=''){
      const alert=q('[data-field-bilan-error]'),status=q('[data-field-bilan-status]');
      if(alert){alert.textContent=error;alert.hidden=!error;}
      if(status)status.innerHTML=done?icon('circle-check')+' '+esc(done):'';
    }
    function closureError(plan){
      bilanConfirm=false;bilanError=plan.error;updateBilan();bilanSay(plan.error);
      const node=q(plan.focus);if(node){node.setAttribute('aria-invalid','true');node.focus();}
    }
    /** « Clôturer le voyage »: the amounts are checked first, then a confirmation is asked. */
    function askClosure(){
      const plan=closurePlan(packetNow());
      if(plan.error){closureError(plan);return;}
      bilanConfirm=true;bilanError='';bilanSay('');updateBilan();q('[data-field-bilan-confirm]')?.focus({preventScroll:true});
    }
    async function submitBilan(){
      if(bilanBusy||view!=='bilan')return;
      const id=editionId,plan=closurePlan(packetNow());
      if(plan.error){closureError(plan);return;}
      bilanBusy=true;bilanError='';bilanSay('');updateBilan();
      try{
        // What was paid on site beyond the expenses already noted becomes that provider's expense first.
        if(plan.charges.length)sync.recordAll(id,plan.charges);
        await sync.flush();
        const result=await sync.submit(id,{prestataires:plan.confirmations,commentaire:plan.commentaire});
        bilanConfirm=false;
        if(view==='bilan'&&editionId===id)await loadTrip(true);
        bilanSay('','Voyage clôturé : le bureau va vérifier.'+((result?.warnings||[]).includes('charges_vides')?' Aucune dépense notée.':''));
      }catch(error){bilanError=error.message||'Clôture impossible. Réessayez.';bilanSay(bilanError);}
      finally{
        bilanBusy=false;
        if(!destroyed&&view==='bilan'&&editionId===id){
          updateBilan();
          // A refusal leaves the focus on the button to try again; a success on the section that says so.
          const target=bilanError?q('[data-field-bilan-confirm]:not([disabled])')||q('[data-field-bilan-submit]:not([disabled])'):q('#field-bilan-send');
          target?.focus({preventScroll:true});
        }
      }
    }
    function rooms(rows,people){
      if(!rows.length)return '<p class="field-none">Chambres non renseignées.</p>';
      return '<ul class="field-rows">'+rows.map(room=>{const guests=people.filter(person=>person.chambre&&person.chambre===room.nom).map(person=>person.nom_complet);return '<li><span class="field-row-main"><strong>'+esc(room.nom)+'</strong><span>'+esc([ROOMS[room.type]||room.type,room.capacite?plural(Number(room.capacite),'place','places'):''].filter(Boolean).join(' · '))+'</span>'+(guests.length?'<span>'+esc(guests.join(', '))+'</span>':'')+'</span></li>';}).join('')+'</ul>';
    }
    /** A private trip's team and the people it expects (#1500); the organiser one tap away, as the headset button of a group trip. */
    function team(packet){
      const edition=packet.edition||{},people=Number(edition.nb_personnes||0),me=Number(config.user?.id||0),organiser=edition.organisateur;
      const rows=(packet.equipe||[]).map(row=>{const self=Number(row.id)===me;return '<li><span class="field-row-main"><strong>'+esc(row.nom)+'</strong><span>'+esc((row.role==='reperage'?'Repérage':'Accompagnateur')+(self?' · vous':''))+'</span></span>'+(self?'':call(row.telephone,row.nom))+'</li>';});
      if(organiser?.nom)rows.push('<li><span class="field-row-main"><strong>'+esc(organiser.nom)+'</strong><span>Organisateur</span></span>'+call(organiser.telephone,organiser.nom)+'</li>');
      return '<p class="field-people">'+icon('users')+' '+esc(people?plural(people,'personne','personnes'):'Nombre de personnes non renseigné')+'</p>'
        +(rows.length?'<ul class="field-rows">'+rows.join('')+'</ul>':'<p class="field-none">Aucun membre d’équipe.</p>');
    }
    /** Programme (#832, #1056): the step under way, the organiser's notes, the programme, then the providers; the rooms are in Présences (#1167). */
    function renderTrip(entry,failed){
      const packet=entry.packet||{},edition=packet.edition||{},mods=modulesOf(edition);
      const now=stepNow(packet.programme||[],edition,new Date());
      shownFailed=failed;shownStep=now?now.index+now.state:'';
      tripHeader(edition);
      body.innerHTML=freshness(entry,failed)+changesBlock(entry.changes)+'<div data-field-outbox>'+outboxBlock(editionId)+'</div>'
        +nowCard(packet,now)
        +(edition.notes_orga?card('notes','Notes de l’organisateur',null,'<p class="field-notes">'+esc(edition.notes_orga)+'</p>'):'')
        // A private trip (#1500) follows its linked destination's programme and shows its team instead of providers.
        +card('programme','Programme',null,(edition.reference?'<p class="field-reference">'+icon('route')+' Programme de '+esc(edition.reference)+'</p>':'')+programme(packet,now))
        +(mods.includes('equipe')?card('equipe','Équipe',null,team(packet)):'')
        +(mods.includes('prestataires')?card('prestataires','Prestataires',(packet.prestataires||[]).length+(packet.prestataires_activites||[]).length,providers([...(packet.prestataires||[]),...(packet.prestataires_activites||[])])):'')
        +card('contacts','Contacts importants',(packet.contacts_importants||[]).length||null,contacts(packet.contacts_importants||[]));
    }
    const paint=(entry,failed)=>{shownEntry=entry;
      // A trip opened on a screen it does not carry (an old link to a private trip, #1500) shows its programme.
      if(VIEW_MODULE[view]&&!modulesOf(entry.packet?.edition).includes(VIEW_MODULE[view])){view='trip';const url=new URL(location.href);url.searchParams.set('vue',VUES.trip);url.searchParams.delete('voyageur');browser.replaceState?.(browser.state??null,'',url.href);}
      ({checkin:renderCheckin,payments:renderPayments,client:renderClient,activities:renderActivities,expenses:renderExpenses,preparation:renderPreparation,bilan:renderBilan}[view]||renderTrip)(entry,failed);fieldChrome();};
    async function loadTrip(quiet=false){
      read?.abort();read=new AbortController();const signal=read.signal,id=editionId,cached=sync.cached(id);
      if(!quiet){signature='';if(cached){signature=JSON.stringify(cached.packet);paint(cached,false);}else{loadingHeader(id);body.innerHTML='<div class="field-loading" role="status" aria-label="Chargement du voyage">'+'<span class="skeleton-bar"></span>'.repeat(5)+'</div>';}}
      try{
        const entry=await sync.packet(id,signal);keepJsqr();if(destroyed||signal.aborted||!tripView()||id!==editionId)return;
        // The treasury card shows the transfers waiting for this person's confirmation (#1374).
        if(view==='preparation'&&tripModules().includes('caisse'))void refreshCash();
        if(autoTab){
          autoTab=false;const tab=defaultTab(id);
          if(tab&&tab!==view){view=tab;signature='';const url=new URL(location.href);url.searchParams.set('vue',VUES[view]);browser.replaceState?.(browser.state??null,'',url.href);}
        }
        const next=JSON.stringify(entry.packet)+JSON.stringify(entry.changes);if(next===signature&&quiet)return;signature=next;
        const scroll=host.scrollTop;paint(entry,false);host.scrollTop=scroll;
        if(!entry.stored)notice('Mémoire de l’appareil pleine : ce voyage ne sera pas disponible sans réseau.');
      }catch(error){
        if(error.name==='AbortError'||destroyed||!tripView()||id!==editionId)return;
        if(cached){if(!quiet)paint(cached,true);return;}
        body.innerHTML=empty(error.offline?'wifi':'triangle-exclamation',error.offline?'Voyage non enregistré sur cet appareil':'Voyage indisponible',error.offline?'Ouvrez ce voyage une fois avec du réseau pour le consulter ensuite sans connexion.':error.message,'<button type="button" class="button" data-field-retry>Réessayer</button>');
      }
    }

    // ── Cash collected from clients (#833) ────────────────────────────────
    const packetNow=()=>(sync.cached(editionId)||shownEntry)?.packet||{};
    /** The open trip's modules (#1500): from its packet, else from its row in the trip list. None while this device knows neither (#1635): a private trip must not show a group trip's tabs. */
    const tripModules=()=>{const trip=packetNow().edition||(sync.cachedTrips()?.rows||[]).find(row=>Number(row.id)===editionId);return trip?modulesOf(trip):[];};
    const tabsShown=()=>{const mods=tripModules();return TABS.filter(([key])=>mods.includes(VIEW_MODULE[key]));};
    const clientsOf=packet=>(packet.participants||[]).filter(row=>!isStaff(row));
    const personOf=packet=>(packet.participants||[]).find(row=>Number(row.lead_id)===clientId);
    /** A client's payments: the trip as downloaded, then this device's entries still waiting (cancellations applied), newest first. An entry already in the download, its answer lost on the way, counts once (#1635). */
    function cashRows(person){
      const rows=(person.encaissements||[]).map(row=>({...row})),waiting=sync.pending(editionId).filter(row=>row.state==='pending');
      for(const row of waiting)if(row.type==='encaissement'&&Number(row.payload?.lead_id)===Number(person.lead_id)&&!rows.some(item=>item.id===row.uuid))rows.push({id:row.uuid,source:'terrain',type:row.payload.type||'reliquat',montant:Number(row.payload.montant),mode:row.payload.mode||'espece',compte:row.payload.compte||null,note:row.payload.note||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,waiting:true});
      for(const row of waiting)if(row.type==='annulation'){const target=rows.find(item=>item.id===String(row.payload?.target_uuid||''));if(target&&!target.annule)Object.assign(target,{annule:true,raison_annulation:row.payload.raison||null,cancelWaiting:true});}
      const time=row=>Date.parse(row.recorded_at||'')||0;
      return rows.sort((a,b)=>time(b)-time(a));
    }
    /**
     * What a traveller still owes (#1062): the trip's reste dû and the activities' (their prices minus the activity
     * payments) as the server computed them, moved by this device's entries still waiting. `acts` saves a reread.
     */
    function balances(person,acts=activityRows(packetNow())){
      let trip=Number(person.reliquat_du||0),activities=Number(person.activites_du||0);
      for(const row of cashRows(person)){
        const sign=row.waiting&&!row.annule?-1:!row.waiting&&row.cancelWaiting?1:0;if(!sign)continue;
        if(row.type==='reliquat'||row.type==='acompte')trip+=sign*Number(row.montant||0);else if(row.type==='activite')activities+=sign*Number(row.montant||0);
      }
      for(const row of acts)if(row.lead_id===Number(person.lead_id)){const sign=row.waiting&&!row.annule?1:!row.waiting&&row.cancelWaiting?-1:0;activities+=sign*Number(row.prix||0);}
      return {trip:cents(trip),activities:cents(activities),total:cents(trip+activities)};
    }
    function balancesOf(packet){const acts=activityRows(packet);return new Map(clientsOf(packet).map(row=>[Number(row.lead_id),balances(row,acts)]));}
    function renderPayments(entry,failed){
      tripHeader(entry.packet?.edition||{});
      if(!q('[data-field-payments]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-payments aria-label="Paiements des voyageurs"><p class="field-presence" data-field-cash-total></p><div class="field-checkin-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un voyageur</span><input type="search" data-field-cash-search placeholder="Nom ou téléphone" autocomplete="off" enterkeyhint="search"></label></div><div class="field-check-list" data-field-cash-list></div></section>';
        q('[data-field-cash-search]').value=cashQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updatePayments();
    }
    /** Who still owes first, then who paid everything (#1062); the search and the focused row survive a sync. */
    function updatePayments(){
      const list=q('[data-field-cash-list]');if(!list)return;
      const packet=packetNow(),clients=clientsOf(packet),dues=balancesOf(packet),marks=etatOf(clients),locked=closed(packet.edition),query=fold(cashQuery.trim()),digits=cashQuery.replace(/\D/g,'');
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      const owed=row=>dues.get(Number(row.lead_id)).total,owing=clients.filter(row=>owed(row)>0),left=cents(owing.reduce((sum,row)=>sum+owed(row),0));
      q('[data-field-cash-total]').innerHTML=owing.length?'<strong>'+esc(money(left))+'</strong> à encaisser · '+esc(plural(owing.length,'voyageur','voyageurs')):icon('circle-check')+' Tout le monde a tout payé.';
      const match=row=>!query||fold(row.nom_complet).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits);
      const line=person=>{
        const id=Number(person.lead_id),value=dues.get(id),out=marks.get(id)?.value==='abandon',name=person.nom_complet||'Voyageur';
        const detail=value.total>0?'<b class="is-due">Reste '+esc(money(value.total))+'</b>'+(value.trip>0&&value.activities>0?esc(' · voyage '+money(value.trip)+' · activités '+money(value.activities)):value.activities>0?' · activités':''):value.total<0?'<b>Payé en trop '+esc(money(-value.total))+'</b>':'<b class="is-settled">'+icon('circle-check')+' Tout payé</b>';
        // A WhatsApp reminder and « Tout payé » in one tap, without opening the traveller (2026-12-08).
        const actions=value.total>0?whatsappReminder(person,value.total,packet)+(locked||out?'':'<button type="button" class="icon-button field-paid-all" data-field-paid-all="'+id+'" aria-label="'+esc('Tout payé en espèces : '+name+' ('+money(value.total)+')')+'" title="Tout payé">'+icon('check-double')+'</button>'):call(person.telephone,name);
        return '<li><button type="button" class="field-row-open" data-field-client="'+id+'"><span class="field-row-main"><strong>'+esc(name)+(out?' <span class="badge neutral">Abandon</span>':'')+'</strong><span class="field-money">'+detail+'</span></span>'+icon('chevron-right')+'</button>'+actions+'</li>';
      };
      const section=(key,title,rows)=>rows.length?'<section class="field-check-group" aria-labelledby="field-cash-'+key+'"><h3 id="field-cash-'+key+'">'+esc(title)+' <span>'+rows.length+'</span></h3><ul class="field-rows">'+rows.sort(byName).map(line).join('')+'</ul></section>':'';
      const due=clients.filter(row=>match(row)&&owed(row)>0),paid=clients.filter(row=>match(row)&&!(owed(row)>0));
      const active=list.contains(document.activeElement)?document.activeElement.dataset:{},focused=active.fieldClient?'[data-field-client="'+active.fieldClient+'"]':active.fieldPaidAll?'[data-field-client="'+active.fieldPaidAll+'"]':'';
      list.innerHTML=due.length||paid.length?section('due','À encaisser',due)+section('paid','Tout payé',paid):query?empty('magnifying-glass','Aucun voyageur trouvé','Aucun résultat pour « '+cashQuery.trim()+' ».'):empty('users','Aucun voyageur','');
      if(focused)q(focused)?.focus({preventScroll:true});
    }
    /** The traveller's WhatsApp with a reminder of what is left to pay, in French. */
    function whatsappReminder(person,amount,packet){
      const href=whatsappHref(person.telephone);if(!href)return '';
      const first=String(person.nom_complet||'').trim().split(/\s+/)[0]||'',edition=packet.edition||{},trip=edition.destination_court||edition.destination||'';
      const text='Bonjour'+(first?' '+first:'')+', il reste '+money(amount)+' à régler pour votre voyage'+(trip?' '+trip:'')+'. Vous pouvez le régler auprès de votre accompagnateur. Merci !';
      return '<a class="icon-button whatsapp-action" href="'+esc(href+'?text='+encodeURIComponent(text))+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Rappel WhatsApp : '+(person.nom_complet||'Voyageur'))+words.outside+'" title="Rappel WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></a>';
    }
    const choice=(name,legend,values,labels,checked)=>'<fieldset class="field-choice"><legend>'+legend+'</legend><div>'+values.map(value=>'<label class="field-option"><input type="radio" name="'+name+'" value="'+value+'"'+(value===checked?' checked':'')+'><span>'+esc(labels[value])+'</span></label>').join('')+'</div></fieldset>';
    /** The office's payment destinations a transfer can go to (2026-12-08), as for a lead's payments. */
    const accountsOf=packet=>(Array.isArray(packet.comptes)?packet.comptes:[]).filter(row=>safeId(row?.id)&&String(row?.nom||'').trim());
    const accountName=id=>String(accountsOf(packetNow()).find(row=>row.id===id)?.nom||id||'');
    /** The amount only (2026-12-08): cash or a transfer with its destination; the trip is paid first, then the activities. */
    function cashForm(accounts){
      return '<form class="field-cash-form" data-field-cash novalidate><label class="field">Montant (MAD)<input name="montant" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" required aria-describedby="field-cash-error"></label>'
        +'<div class="field-fills" role="group" aria-label="Montant dû" data-field-fills></div>'
        +choice('mode','Mode de paiement',FIELD_MODES,CASH_MODES,'espece')
        +(accounts.length?'<label class="field" data-field-account hidden>Destinataire<select name="compte"><option value="">Choisir le destinataire</option>'+accounts.map(row=>'<option value="'+esc(row.id)+'">'+esc(row.nom)+'</option>').join('')+'</select></label>':'')
        +'<p class="field-hint">Le reste du voyage est réglé d’abord, puis les activités.</p>'
        +'<label class="field">Note (facultatif)<input name="note" type="text" maxlength="300" autocomplete="off"></label>'
        +'<p class="field-cash-error" id="field-cash-error" role="alert" hidden></p>'
        +'<button type="submit" class="button primary full">'+icon('check')+' Enregistrer l’encaissement</button></form>';
    }
    /** The reason form under the entry being cancelled: a payment (`cash`), a client's activity, an activity noted for several clients (`lot`) or an expense. */
    function cancelForm(id,kind,submit){
      return '<form class="field-cancel" data-field-cancel-form="'+esc(id)+'" data-field-cancel-kind="'+kind+'" novalidate><label class="field">Raison de l’annulation<input name="raison" type="text" maxlength="200" required autocomplete="off" value="'+esc(cancelling?.reason||'')+'"></label>'
        +'<div class="field-reasons" role="group" aria-label="Raisons fréquentes">'+(kind==='cash'?CANCEL_REASONS:kind==='expense'?EXPENSE_REASONS:ACTIVITY_REASONS).map(reason=>'<button type="button" class="chip" data-field-reason="'+esc(reason)+'">'+esc(reason)+'</button>').join('')+'</div>'
        +'<p class="field-cash-error" role="alert" data-field-cancel-error hidden></p>'
        +'<div class="field-cancel-actions"><button type="button" class="button" data-field-cancel-close>Garder</button><button type="submit" class="button is-danger">'+esc(submit)+'</button></div></form>';
    }
    /** Re-renders a list in place: a half-typed cancellation reason keeps its focus and caret, an « Annuler » button its focus. */
    function repaint(node,html){
      if(!node)return;
      const active=document.activeElement,typing=node.contains(active)&&active.name==='raison',cancel=node.contains(active)?active.dataset.fieldCancel:'',caret=typing?[active.selectionStart,active.selectionEnd]:null;
      node.innerHTML=html;
      if(typing){const input=node.querySelector('[data-field-cancel-form] [name="raison"]');if(input){input.focus({preventScroll:true});try{input.setSelectionRange(...caret);}catch{}}}
      else if(cancel)node.querySelector('[data-field-cancel="'+cancel+'"]')?.focus({preventScroll:true});
    }
    function paymentRow(row,locked){
      const office=row.source!=='terrain',mode=CASH_MODES[row.mode]||row.mode,meta=[CASH_TYPES[row.type]||row.type,row.mode==='virement'&&row.compte?mode+' → '+accountName(row.compte):mode,office?'Bureau':'Terrain',row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      const cancellable=!office&&!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='cash'&&cancelling.id===row.id;
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulé : </span>':'')+esc(money(row.montant))+'</strong><span>'+esc(meta)+'</span>'
        +(row.note?'<span>'+esc(row.note)+'</span>':'')
        +(row.annule?'<span class="field-void-reason">'+icon('ban')+' Annulé'+(row.raison_annulation?' : '+esc(row.raison_annulation):'')+'</span>':'')+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="cash" aria-label="'+esc('Annuler l’encaissement de '+money(row.montant))+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'cash','Annuler l’encaissement'):'')+'</li>';
    }
    function renderClient(entry,failed){
      const edition=entry.packet?.edition||{},person=(entry.packet?.participants||[]).find(row=>Number(row.lead_id)===clientId);
      if(!person){subHeader('Voyageur',edition);body.innerHTML=empty('user-slash','Client introuvable','Ce client ne fait plus partie de ce voyage.');return;}
      subHeader(person.nom_complet||'Voyageur',edition);
      if(q('[data-field-client-sheet]')?.dataset.fieldClientSheet!==String(clientId)){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-client-sheet="'+clientId+'"><section class="card field-card" data-field-client-summary aria-label="Paiements du client"></section>'
          +(isStaff(person)?'':'<section class="card field-card" aria-labelledby="field-cash-title"><h3 id="field-cash-title">Nouvel encaissement</h3><p class="field-locked" data-field-cash-locked hidden>'+icon('lock')+' Voyage clôturé : les encaissements sont fermés.</p>'+cashForm(accountsOf(entry.packet||{}))+'</section>')
          +'<section class="card field-card" aria-labelledby="field-cash-history"><h3 id="field-cash-history" tabindex="-1">Paiements <span data-field-cash-count></span></h3><div data-field-cash-history></div></section>'
          // The client's activities (#834): their price is information, not a payment.
          +(isStaff(person)?'':'<section class="card field-card" aria-labelledby="field-activity-history"><h3 id="field-activity-history" tabindex="-1">Activités <span data-field-activity-count></span></h3><div data-field-client-activities></div><button type="button" class="button full field-activity-add" data-field-activities-open data-field-for="'+clientId+'">'+icon('plus')+' Noter une activité</button></section>')
          +'</div>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updateClient();
    }
    /** Updates the balance and the payments in place: a half-typed encaissement or cancellation reason survives a sync. */
    function updateClient(){
      if(!q('[data-field-client-sheet]'))return;
      const packet=packetNow(),person=personOf(packet);if(!person)return;
      const locked=closed(packet.edition),staff=isStaff(person),rows=cashRows(person),name=person.nom_complet||'Client';
      const acts=activityRows(packet),activities=acts.filter(row=>row.lead_id===Number(person.lead_id)),value=staff?null:balances(person,acts);
      if(cancelling&&!(cancelling.kind==='activity'?activities:rows.filter(row=>row.source==='terrain')).some(row=>row.id===cancelling.id&&!row.annule))cancelling=null;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      // What is owed for the trip and for the activities, then the total (#1062).
      const fact=(label,amount)=>'<div><dt>'+esc(amount<0?label+' · payé en trop':label)+'</dt><dd'+(amount>0?' class="is-due"':'')+'>'+esc(money(Math.abs(amount)))+'</dd></div>';
      q('[data-field-client-summary]').innerHTML=(staff?'<p class="field-none">'+icon('user-tie')+' Membre de l’équipe : pas d’encaissement.</p>'
        :'<dl class="workspace-facts field-cash-facts">'+fact('Reste voyage',value.trip)+fact('Reste activités',value.activities)+fact('Total dû',value.total)+'</dl>'
          +'<p class="field-cash-detail">'+esc('Voyage payé : '+money(person.total_paye)+' · Activités : '+money(person.activites_total)+', payé '+money(person.activites_paye))+'</p>')
        +'<div class="field-client-contact">'+call(person.telephone,name)+whatsapp(person.telephone,name)+'</div>';
      const form=q('[data-field-cash]');
      if(form&&value){
        form.hidden=locked;q('[data-field-cash-locked]').hidden=!locked;
        // What is owed fills the amount; the trip is paid first, then the activities (2026-12-08).
        keep(q('[data-field-fills]'),value.total>0?'<button type="button" class="chip field-fill" data-field-fill data-amount="'+value.total+'">'+esc('Reste dû : '+money(value.total))+'</button>':'');
      }
      q('[data-field-cash-count]').textContent=rows.length||'';
      repaint(q('[data-field-cash-history]'),rows.length?'<ul class="field-payments">'+rows.map(row=>paymentRow(row,locked)).join('')+'</ul>':'<p class="field-none">Aucun paiement enregistré.</p>');
      const list=q('[data-field-client-activities]');
      if(list){
        const live=activities.filter(row=>!row.annule),total=live.reduce((sum,row)=>sum+Number(row.prix||0),0);
        q('[data-field-activity-count]').textContent=activities.length||'';q('[data-field-activities-open]').hidden=locked;
        repaint(list,(live.length?'<p class="field-activity-total">Total des activités : <strong>'+esc(money(total))+'</strong></p>':'')+(activities.length?'<ul class="field-payments">'+activities.map(row=>activityRow(row,locked,packet)).join('')+'</ul>':'<p class="field-none">Aucune activité notée.</p>'));
      }
    }
    /**
     * Records a payment split as decided on 2026-12-08: the trip's balance first, then the activities, anything beyond
     * on the trip (paid in excess). Each part is its own encaissement; « Annuler » on the toast cancels them all.
     */
    function collect(person,amount,mode,compte='',note='',value=balances(person)){
      const first=cents(Math.min(amount,Math.max(0,value.trip))),second=cents(Math.min(amount-first,Math.max(0,value.activities))),rest=cents(amount-first-second);
      const base={lead_id:Number(person.lead_id),mode,...(mode==='virement'&&compte?{compte}:{}),...(note?{note}:{})};
      const parts=[['reliquat',cents(first+rest)],['activite',second]].filter(([,montant])=>montant>0).map(([type,montant])=>({type:'encaissement',payload:{...base,type,montant}}));
      const events=sync.recordAll(editionId,parts);
      // A second tap right after the first is not a second payment.
      cashPause=Date.now()+1200;
      toast((person.nom_complet||'Voyageur')+' : '+money(amount)+' encaissé · '+CASH_MODES[mode]+(mode==='virement'&&compte?' → '+accountName(compte):'')+'.',{undo:()=>cancelEntries(events.map(event=>event.uuid),'Encaissement annulé.')});
      return events;
    }
    /** « Tout payé » (2026-12-08): what the traveller still owes, received in cash. */
    function paidAll(id){
      const packet=packetNow(),person=clientsOf(packet).find(row=>Number(row.lead_id)===id);
      if(!person||closed(packet.edition)||Date.now()<cashPause)return;
      const value=balances(person);if(!(value.total>0))return;
      const focus=document.activeElement?.dataset?.fieldPaidAll===String(id);
      try{collect(person,value.total,'espece','','',value);}catch(error){notice(error.message);return;}
      refreshAny();
      if(focus)q('[data-field-client="'+id+'"]')?.focus({preventScroll:true});
    }
    function submitCash(form){
      const packet=packetNow(),person=personOf(packet),error=form.querySelector('.field-cash-error'),input=form.elements.montant,select=form.elements.compte;
      if(!person||isStaff(person)||closed(packet.edition)||Date.now()<cashPause)return;
      const amount=parseAmount(input.value);
      for(const node of [input,select])node?.removeAttribute('aria-invalid');
      if(!(amount>0&&amount<=1000000)){error.textContent='Saisissez un montant en MAD, par exemple 690 ou 690,50.';error.hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;}
      const mode=form.querySelector('[name="mode"]:checked')?.value==='virement'?'virement':'espece',compte=mode==='virement'&&select?select.value:'',note=form.elements.note.value.trim();
      if(mode==='virement'&&select&&!compte){error.textContent='Choisissez le destinataire du virement.';error.hidden=false;select.setAttribute('aria-invalid','true');select.focus();return;}
      error.hidden=true;
      try{collect(person,amount,mode,compte,note);}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      input.value='';form.elements.note.value='';form.querySelector('[name="mode"][value="espece"]').checked=true;if(select){select.value='';q('[data-field-account]').hidden=true;}
      updateClient();
    }
    function submitCancel(form){
      const id=form.dataset.fieldCancelForm,input=form.elements.raison,reason=input.value.trim(),error=form.querySelector('[data-field-cancel-error]');
      if(!reason){error.textContent='Indiquez la raison de l’annulation.';error.hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;}
      if(form.dataset.fieldCancelKind==='expense'){cancelExpense(id,reason,error);return;}
      if(form.dataset.fieldCancelKind!=='cash'){cancelActivities(form,id,reason,error);return;}
      const packet=packetNow(),person=personOf(packet),row=person&&cashRows(person).find(item=>item.id===id);
      if(!row||row.annule||row.source!=='terrain'||closed(packet.edition)){cancelling=null;updateClient();return;}
      try{sync.record(editionId,'annulation',{target_uuid:id,raison:reason});}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      cancelling=null;updateClient();q('#field-cash-history')?.focus({preventScroll:true});
      toast('Encaissement de '+money(row.montant)+' annulé.',{glyph:'rotate-left'});
    }

    // ── Activities of each client (#834) ──────────────────────────────────
    const refreshView=()=>view==='activities'?updateActivities():view==='expenses'?updateExpenses():updateClient();
    const providerName=(packet,id)=>id?String([...(packet.prestataires||[]),...(packet.prestataires_activites||[])].find(row=>String(row.engage_id)===String(id))?.nom||''):'';
    /** Every client's activities: the trip as downloaded, then this device's entries still waiting (cancellations applied), newest first. */
    function activityRows(packet){
      const people=new Map(clientsOf(packet).map(row=>[Number(row.lead_id),row])),rows=[],waiting=sync.pending(editionId).filter(row=>row.state==='pending');
      for(const person of people.values())for(const row of person.activites||[])rows.push({...row,lead_id:Number(person.lead_id),nom:person.nom_complet});
      for(const row of waiting){const person=people.get(Number(row.payload?.lead_id));if(row.type==='activite'&&person&&!rows.some(item=>item.id===row.uuid))rows.push({id:row.uuid,lead_id:Number(person.lead_id),nom:person.nom_complet,activite:String(row.payload.activite||''),prix:Number(row.payload.prix),prix_achat:row.payload.prix_achat==null?null:Number(row.payload.prix_achat),engage_id:row.payload.engage_id||null,lot:row.payload.lot||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,waiting:true});}
      for(const row of waiting)if(row.type==='annulation'){const target=rows.find(item=>item.id===String(row.payload?.target_uuid||''));if(target&&!target.annule)Object.assign(target,{annule:true,raison_annulation:row.payload.raison||null,cancelWaiting:true});}
      const time=row=>Date.parse(row.recorded_at||'')||0;
      return rows.sort((a,b)=>time(b)-time(a));
    }
    /** Activities noted together for several clients share a `lot`; an older row stands alone. */
    function lotGroups(rows){
      const groups=new Map();
      for(const row of rows){const key=String(row.lot||row.id);if(!groups.has(key))groups.set(key,{key,rows:[]});groups.get(key).rows.push(row);}
      return [...groups.values()];
    }
    const voidNote=(row,label)=>row.annule?'<span class="field-void-reason">'+icon('ban')+' '+label+(row.raison_annulation?' : '+esc(row.raison_annulation):'')+'</span>':'';
    function activityRow(row,locked,packet){
      const cancellable=!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='activity'&&cancelling.id===row.id,meta=[providerName(packet,row.engage_id),row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulée : </span>':'')+esc(row.activite+' · '+money(row.prix))+'</strong>'+(meta?'<span>'+esc(meta)+'</span>':'')
        +voidNote(row,'Annulée')+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="activity" aria-label="'+esc('Annuler '+row.activite+' ('+money(row.prix)+')')+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'activity','Annuler l’activité'):'')+'</li>';
    }
    function lotRow(lot,locked,packet){
      const first=lot.rows[0],live=lot.rows.filter(row=>!row.annule),names=live.map(row=>String(row.nom||'')).sort((a,b)=>a.localeCompare(b,'fr')),shown=names.slice(0,6),voided=lot.rows.length-live.length;
      const cancellable=!locked&&live.length>0&&safeId(lot.key)&&live.every(row=>safeId(row.id)),open=cancellable&&cancelling?.kind==='lot'&&cancelling.id===lot.key,label=first.activite+' · '+money(first.prix);
      const meta=[plural(live.length||lot.rows.length,'client','clients'),providerName(packet,first.engage_id),first.recorded_at?stamp(first.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(live.length?'':' is-void')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(live.length?'':'<span class="visually-hidden">Annulée : </span>')+esc(label)+'</strong><span>'+esc(meta)+'</span>'
        +(shown.length?'<span>'+esc(shown.join(', ')+(names.length>shown.length?' et '+(names.length-shown.length)+' autres':''))+'</span>':'')
        +(live.length?(voided?'<span class="field-void-reason">'+icon('ban')+' '+esc('Annulée pour '+plural(voided,'client','clients'))+'</span>':''):voidNote(first,'Annulée'))+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(lot.key)+'" data-field-cancel-kind="lot" aria-label="'+esc('Annuler '+label+' pour '+plural(live.length,'client','clients'))+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(lot.key,'lot',live.length>1?'Annuler pour '+live.length+' clients':'Annuler l’activité'):'')+'</li>';
    }
    // ── The activities to pick (2026-12-08) ───────────────────────────────
    const optionKey=name=>fold(String(name||'').replace(/\s+/g,' ').trim());
    /**
     * The destination's activities with their sale and buy prices per traveller, then those this trip noted that the
     * destination does not have, then those typed here and not noted yet. Without a known price, a name is not offered.
     */
    function activityOptions(packet,rows=activityRows(packet)){
      const options=new Map(),known=value=>value!==''&&value!=null&&Number(value)>=0;
      const add=(nom,prix,achat,engage)=>{const name=String(nom||'').replace(/\s+/g,' ').trim(),key=optionKey(name);if(!name||options.has(key)||!known(prix))return;options.set(key,{key,nom:name,prix:cents(prix),prix_achat:known(achat)?cents(achat):null,engage:engage?String(engage):'',prestataire:providerName(packet,engage)});};
      // The provider linked to an activity (2026-12-08) goes with it: the office and « Dépenses » see who runs it.
      for(const item of Array.isArray(packet.edition?.activites_catalogue)?packet.edition.activites_catalogue:[])add(item?.nom,item?.prix,item?.prix_achat,item?.engage_id);
      for(const row of rows)if(!row.annule)add(row.activite,row.prix,row.prix_achat,row.engage_id);
      for(const item of customActivities)add(item.nom,item.prix,item.prix_achat);
      return [...options.values()];
    }
    const activityPayload=(person,item,lot)=>({lead_id:Number(person.lead_id),activite:item.nom,prix:item.prix,...(item.prix_achat!=null?{prix_achat:item.prix_achat}:{}),...(item.engage?{engage_id:item.engage}:{}),...(lot?{lot}:{})});
    /** A list that opens to tick several activities, with another one to add; `noted` counts what the traveller already has. */
    function picker(scope,options,noted=null){
      const picks=optionPicks[scope],open=pickerOpen[scope],chosen=options.filter(item=>picks.has(item.key)),draft=newActivity[scope];
      return '<div class="field-dropdown'+(open?' is-open':'')+'"><button type="button" class="field-dropdown-button" data-field-picker="'+scope+'" aria-expanded="'+open+'" aria-controls="field-picker-'+scope+'"><span class="field-row-main"><strong>Activités'+(chosen.length?' · '+chosen.length:'')+'</strong><span>'+esc(chosen.length?chosen.map(item=>item.nom).join(', '):'Choisir une ou plusieurs activités')+'</span></span>'+icon(open?'chevron-up':'chevron-down')+'</button>'
        +'<div class="field-dropdown-panel" id="field-picker-'+scope+'"'+(open?'':' hidden')+'>'
        +(options.length?'<ul class="field-rows field-pick-list">'+options.map(item=>{const count=noted?.get(item.key)||0;return '<li><label class="field-pick-row"><input type="checkbox" data-field-option="'+scope+'" data-field-option-key="'+esc(item.key)+'" value="'+esc(item.key)+'"'+(picks.has(item.key)?' checked':'')+'><span class="field-row-main"><strong>'+esc(item.nom)+'</strong><span>'+esc([money(item.prix)+' par voyageur',item.prestataire,count?(count>1?'déjà notée '+count+' fois':'déjà notée'):''].filter(Boolean).join(' · '))+'</span></span></label></li>';}).join('')+'</ul>'
          :'<p class="field-none">Aucune activité prévue pour cette destination.</p>')
        +(draft?newActivityForm(scope,draft):'<button type="button" class="button full field-new-open" data-field-new-open="'+scope+'">'+icon('plus')+' Autre activité</button>')
        +'</div></div>';
    }
    /** « Autre activité »: one the destination does not have, with what the traveller pays and what Triplan pays. */
    function newActivityForm(scope,draft){
      const input=(part,label,extra)=>'<label class="field">'+label+'<input type="text" autocomplete="off" data-field-new="'+scope+'" data-field-new-part="'+part+'" value="'+esc(draft[part])+'"'+(draft.invalid===part?' aria-invalid="true"':'')+extra+'></label>';
      return '<div class="field-new-activity" role="group" aria-label="Autre activité">'+input('name','Activité',' maxlength="100" enterkeyhint="next"')
        +'<div class="field-new-prices">'+input('prix','Prix de vente (MAD)',' inputmode="decimal" enterkeyhint="next"')+input('achat','Prix d’achat (MAD)',' inputmode="decimal" enterkeyhint="done"')+'</div>'
        +(draft.error?'<p class="field-cash-error" role="alert">'+esc(draft.error)+'</p>':'')
        +'<div class="field-cancel-actions"><button type="button" class="button" data-field-new-close="'+scope+'">Fermer</button><button type="button" class="button primary" data-field-new-add="'+scope+'">'+icon('plus')+' Ajouter</button></div></div>';
    }
    /** Checks « Autre activité »; it is then ticked, and offered for the rest of the trip once noted. */
    function addCustom(scope){
      const draft=newActivity[scope];if(!draft)return;
      const name=draft.name.replace(/\s+/g,' ').trim(),price=parseAmount(draft.prix),cost=parseAmount(draft.achat);
      const fail=(text,part)=>{draft.error=text;draft.invalid=part;updateActivities();host.querySelector('[data-field-new="'+scope+'"][data-field-new-part="'+part+'"]')?.focus();};
      if(!name)return fail('Indiquez l’activité, par exemple Quad.','name');
      if(!(price>=0&&price<=1000000))return fail('Saisissez le prix de vente par voyageur, par exemple 150.','prix');
      if(!(cost>=0&&cost<=1000000))return fail('Saisissez le prix d’achat par voyageur, par exemple 100 ou 0.','achat');
      const key=optionKey(name);
      if(!activityOptions(packetNow()).some(item=>item.key===key))customActivities.push({nom:name,prix:price,prix_achat:cost});
      optionPicks[scope].add(key);newActivity[scope]=null;
      updateActivities();q('[data-field-new-open="'+scope+'"]')?.focus({preventScroll:true});
    }
    function renderActivities(entry,failed){
      const edition=entry.packet?.edition||{};
      tripHeader(edition);
      if(!q('[data-field-activities]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-activities>'
          // Activités (#1060): one activity for several travellers, or one traveller and each activity they do.
          +'<div class="field-segment" role="group" aria-label="Saisie des activités"><button type="button" data-field-activity-mode="activity" aria-pressed="true">'+icon('person-swimming')+' Par activité</button><button type="button" data-field-activity-mode="person" aria-pressed="false">'+icon('user')+' Par voyageur</button></div>'
          +'<section class="card field-card" aria-labelledby="field-activity-title" data-field-activity-by="activity"><h3 id="field-activity-title">Nouvelle activité</h3><p class="field-locked" data-field-activity-locked hidden>'+icon('lock')+' Voyage clôturé : les activités sont fermées.</p>'
          // The destination sets each activity's prices (2026-12-08): pick the activities, then the travellers.
          +'<form class="field-cash-form field-activity-form" data-field-activity novalidate><div data-field-picker-box="activity"></div>'
          +'<fieldset class="field-choice field-pick"><legend>Voyageurs <span data-field-pick-count></span></legend><div class="field-pick-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un voyageur</span><input type="search" data-field-pick-search placeholder="Nom ou téléphone" autocomplete="off" enterkeyhint="search"></label><button type="button" class="button compact" data-field-pick-all></button></div><ul class="field-rows field-pick-list" data-field-pick-list></ul></fieldset>'
          +'<p class="field-cash-error" id="field-activity-error" role="alert" hidden></p><button type="submit" class="button primary full" data-field-activity-submit></button></form></section>'
          +'<section class="card field-card" aria-labelledby="field-person-title" data-field-activity-by="person" hidden><h3 id="field-person-title" tabindex="-1">Activités d’un voyageur</h3><p class="field-locked" data-field-person-locked hidden>'+icon('lock')+' Voyage clôturé : les activités sont fermées.</p><div data-field-person></div></section>'
          +'<section class="card field-card" aria-labelledby="field-activity-lots"><h3 id="field-activity-lots" tabindex="-1">Activités notées <span data-field-lot-count></span></h3><div data-field-lots></div></section></div>';
        q('[data-field-pick-search]').value=activityQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updateActivities();
    }
    /** Updates the activities to pick, the travellers and the activities noted in place: a half-filled entry survives a sync. */
    function updateActivities(){
      const form=q('[data-field-activity]');if(!form)return;
      const packet=packetNow(),locked=closed(packet.edition),rows=activityRows(packet),lots=lotGroups(rows),options=activityOptions(packet,rows);
      if(cancelling&&!lots.some(lot=>lot.key===cancelling.id&&lot.rows.some(row=>!row.annule)))cancelling=null;
      for(const scope of ['activity','person'])for(const key of [...optionPicks[scope]])if(!options.some(item=>item.key===key))optionPicks[scope].delete(key);
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      form.hidden=locked;q('[data-field-activity-locked]').hidden=!locked;
      for(const button of host.querySelectorAll('[data-field-activity-mode]'))button.setAttribute('aria-pressed',String(button.dataset.fieldActivityMode===activityMode));
      for(const part of host.querySelectorAll('[data-field-activity-by]'))part.hidden=part.dataset.fieldActivityBy!==activityMode;
      q('[data-field-person-locked]').hidden=!locked;q('[data-field-person]').hidden=locked;
      keep(q('[data-field-picker-box="activity"]'),picker('activity',options));
      updatePick();updatePerson(options,rows);
      q('[data-field-lot-count]').textContent=lots.length||'';
      repaint(q('[data-field-lots]'),lots.length?'<ul class="field-payments">'+lots.map(lot=>lotRow(lot,locked,packet)).join('')+'</ul>':'<p class="field-none">Aucune activité notée sur ce voyage.</p>');
    }
    /** The clients to tick, filtered by the search; the ticks survive a search or a sync. */
    function updatePick(){
      const list=q('[data-field-pick-list]');if(!list)return;
      const packet=packetNow(),clients=clientsOf(packet),ids=new Set(clients.map(row=>Number(row.lead_id))),query=fold(activityQuery.trim()),digits=activityQuery.replace(/\D/g,''),done=new Map();
      for(const id of [...picked])if(!ids.has(id))picked.delete(id);
      for(const row of activityRows(packet))if(!row.annule)done.set(row.lead_id,(done.get(row.lead_id)||0)+1);
      const shown=clients.filter(row=>!query||fold(row.nom_complet).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits)).sort(byName);
      const focused=list.contains(document.activeElement)?document.activeElement.value:'';
      list.innerHTML=shown.length?shown.map(row=>{const id=Number(row.lead_id),count=done.get(id)||0,details=[row.ville_depart,count?plural(count,'activité','activités'):''].filter(Boolean).join(' · ');return '<li><label class="field-pick-row"><input type="checkbox" value="'+id+'" data-field-pick'+(picked.has(id)?' checked':'')+'><span class="field-row-main"><strong>'+esc(row.nom_complet)+'</strong>'+(details?'<span>'+esc(details)+'</span>':'')+'</span></label></li>';}).join('')
        :'<li class="field-none">'+esc(query?'Aucun voyageur pour « '+activityQuery.trim()+' ».':'Aucun voyageur sur ce voyage.')+'</li>';
      if(focused)list.querySelector('[data-field-pick][value="'+Number(focused)+'"]')?.focus({preventScroll:true});
      pickCounts();
    }
    function pickCounts(){
      const boxes=[...host.querySelectorAll('[data-field-pick]')],all=boxes.length>0&&boxes.every(box=>box.checked),toggle=q('[data-field-pick-all]');if(!toggle)return;
      toggle.textContent=all?'Tout désélectionner':'Tout sélectionner';toggle.hidden=!boxes.length;
      q('[data-field-pick-count]').textContent=picked.size?'· '+plural(picked.size,'sélectionné','sélectionnés'):'';
      const count=optionPicks.activity.size;
      q('[data-field-activity-submit]').innerHTML=icon('check')+' '+esc(count>1||picked.size>1?'Noter '+plural(Math.max(count,1),'activité','activités')+' pour '+plural(Math.max(picked.size,1),'voyageur','voyageurs'):'Noter l’activité');
    }
    /** One entry per activity and traveller, at the destination's prices; the activities noted together share a lot. */
    function submitActivity(form){
      const packet=packetNow(),error=form.querySelector('#field-activity-error');
      if(closed(packet.edition)||Date.now()<activityPause)return;
      const options=activityOptions(packet).filter(item=>optionPicks.activity.has(item.key)),clients=clientsOf(packet).filter(row=>picked.has(Number(row.lead_id)));
      const fail=(text,target)=>{error.textContent=text;error.hidden=false;target?.focus();};
      if(!options.length)return fail('Choisissez au moins une activité.',q('[data-field-picker="activity"]'));
      if(!clients.length)return fail('Cochez au moins un voyageur.',q('[data-field-pick-search]'));
      error.hidden=true;
      let events;
      try{events=sync.recordAll(editionId,options.flatMap(item=>{const lot=sync.newId();return clients.map(row=>({type:'activite',payload:activityPayload(row,item,lot)}));}));}catch(failure){return fail(failure.message);}
      // A second tap on « Noter » right after the first is not a second activity.
      activityPause=Date.now()+1200;
      picked.clear();optionPicks.activity.clear();pickerOpen.activity=false;activityQuery='';const search=q('[data-field-pick-search]');if(search)search.value='';
      updateActivities();
      toast(plural(options.length,'activité notée','activités notées')+' pour '+plural(clients.length,'voyageur','voyageurs')+' : '+options.map(item=>item.nom).join(', ')+'.',{undo:()=>cancelEntries(events.map(event=>event.uuid),'Activités annulées.')});
    }
    /** One cancellation per client still in force: a client's activity, or every client of an entry (`lot`). */
    function cancelActivities(form,id,reason,error){
      const packet=packetNow(),kind=form.dataset.fieldCancelKind;
      const targets=activityRows(packet).filter(row=>!row.annule&&safeId(row.id)&&(kind==='lot'?String(row.lot||row.id)===id:row.id===id));
      if(!targets.length||closed(packet.edition)){cancelling=null;refreshView();return;}
      try{sync.recordAll(editionId,targets.map(row=>({type:'annulation',payload:{target_uuid:row.id,raison:reason}})));}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      cancelling=null;refreshView();q(view==='activities'?'#field-activity-lots':'#field-activity-history')?.focus({preventScroll:true});
      toast(targets[0].activite+' annulée'+(targets.length>1?' pour '+plural(targets.length,'client','clients'):'')+'.',{glyph:'rotate-left'});
    }

    // ── Activities of one traveller (#1060) ───────────────────────────────
    function resetPerson(){optionPicks.person.clear();newActivity.person=null;pickerOpen.person=true;personError='';const box=q('[data-field-person]');if(box){box.replaceChildren();painted.delete(box);}}
    function personChooser(clients,rows){
      const query=fold(personQuery.trim()),digits=personQuery.replace(/\D/g,''),done=new Map();
      for(const row of rows)if(!row.annule)done.set(row.lead_id,(done.get(row.lead_id)||0)+1);
      const shown=clients.filter(row=>!query||fold(row.nom_complet).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits)).sort(byName);
      return '<label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un voyageur</span><input type="search" data-field-person-search data-field-person-key="search" placeholder="Nom ou téléphone" autocomplete="off" enterkeyhint="search" value="'+esc(personQuery)+'"></label>'
        +(shown.length?'<ul class="field-rows">'+shown.map(row=>{const id=Number(row.lead_id),count=done.get(id)||0;return '<li><button type="button" class="field-row-open" data-field-person-choose="'+id+'" data-field-person-key="choose:'+id+'"><span class="field-row-main"><strong>'+esc(row.nom_complet)+'</strong><span>'+esc(count?plural(count,'activité notée','activités notées'):'Aucune activité')+'</span></span>'+icon('chevron-right')+'</button></li>';}).join('')+'</ul>'
          :'<p class="field-none">'+esc(query?'Aucun voyageur pour « '+personQuery.trim()+' ».':'Aucun voyageur sur ce voyage.')+'</p>');
    }
    /** The traveller, the activities to tick at the destination's prices (2026-12-08), then « Noter ». */
    function personForm(person,rows){
      const mine=rows.filter(row=>row.lead_id===activityPerson&&!row.annule);
      return '<div class="field-person-head"><span class="field-row-main"><strong>'+esc(person.nom_complet)+'</strong><span>'+esc(mine.length?plural(mine.length,'activité notée','activités notées'):'Aucune activité notée')+'</span></span><button type="button" class="button compact" data-field-person-choose="0" data-field-person-key="change">Changer</button></div>'
        +'<form class="field-cash-form" data-field-person-form novalidate><div data-field-picker-box="person"></div>'
        +'<p class="field-cash-error" role="alert"'+(personError?'':' hidden')+'>'+esc(personError)+'</p><button type="submit" class="button primary full" data-field-person-key="submit">'+icon('check')+' '+esc('Noter pour '+person.nom_complet)+'</button></form>';
    }
    /** Repaints « Par voyageur » in place: the ticks, an activity being typed and the focused field survive a sync. */
    function updatePerson(options,rows){
      const box=q('[data-field-person]');if(!box)return;
      const packet=packetNow(),clients=clientsOf(packet);rows??=activityRows(packet);options??=activityOptions(packet,rows);
      if(activityPerson&&!clients.some(row=>Number(row.lead_id)===activityPerson))activityPerson=0;
      const person=clients.find(row=>Number(row.lead_id)===activityPerson);
      keep(box,person?personForm(person,rows):personChooser(clients,rows));
      const holder=box.querySelector('[data-field-picker-box="person"]');
      if(holder){const noted=new Map();for(const row of rows)if(row.lead_id===activityPerson&&!row.annule)noted.set(optionKey(row.activite),(noted.get(optionKey(row.activite))||0)+1);keep(holder,picker('person',options,noted));}
    }
    function submitPerson(form){
      const packet=packetNow(),person=clientsOf(packet).find(row=>Number(row.lead_id)===activityPerson);
      if(!person||closed(packet.edition)||Date.now()<activityPause)return;
      const options=activityOptions(packet).filter(item=>optionPicks.person.has(item.key));
      // Painted with the form, the message goes away with the next tick.
      const fail=text=>{personError=text;updatePerson();q('[data-field-picker="person"]')?.focus();};
      if(!options.length)return fail('Cochez au moins une activité.');
      let events;
      try{events=sync.recordAll(editionId,options.map(item=>({type:'activite',payload:activityPayload(person,item,'')})));}catch(failure){return fail(failure.message);}
      // A second tap on « Noter » right after the first is not a second set of activities.
      activityPause=Date.now()+1200;resetPerson();
      updateActivities();q('[data-field-person-key="change"]')?.focus({preventScroll:true});
      toast(plural(options.length,'activité notée','activités notées')+' pour '+person.nom_complet+' : '+options.map(item=>item.nom).join(', ')+'.',{undo:()=>cancelEntries(events.map(event=>event.uuid),'Activités annulées.')});
    }

    // ── Expenses with their receipts (#835) ───────────────────────────────
    /** The trip's expenses: the trip as downloaded, then this device's entries still waiting (cancellations applied), newest first. */
    function expenseRows(packet){
      const rows=(Array.isArray(packet.charges)?packet.charges:[]).map(row=>({...row})),waiting=sync.pending(editionId).filter(row=>row.state==='pending');
      for(const row of waiting)if(row.type==='charge'&&!rows.some(item=>item.id===row.uuid))rows.push({id:row.uuid,categorie:String(row.payload?.categorie||'autre'),libelle:String(row.payload?.libelle||''),montant:Number(row.payload?.montant),engage_id:row.payload?.engage_id||null,note:row.payload?.note||null,recu:null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,waiting:true});
      for(const row of waiting)if(row.type==='annulation'){const target=rows.find(item=>item.id===String(row.payload?.target_uuid||''));if(target&&!target.annule)Object.assign(target,{annule:true,raison_annulation:row.payload.raison||null,cancelWaiting:true});}
      const time=row=>Date.parse(row.recorded_at||'')||0;
      return rows.sort((a,b)=>time(b)-time(a));
    }
    /** Spent, at once (2026-12-08): the server's total moved by this device's entries still waiting; per category from every expense in force. */
    function expenseTotals(packet,rows){
      const categories=new Map(),edition=packet.edition||{};let spent=Number(edition.total_charges||0);
      for(const row of rows){
        if(row.waiting&&!row.annule)spent+=Number(row.montant||0);else if(!row.waiting&&row.cancelWaiting)spent-=Number(row.montant||0);
        if(row.annule)continue;
        const key=EXPENSE_CATEGORIES[row.categorie]?row.categorie:'autre';categories.set(key,(categories.get(key)||0)+Number(row.montant||0));
      }
      return {spent:cents(spent),budget:Number(edition.budget_charges||0),categories:Object.keys(EXPENSE_CATEGORIES).filter(key=>categories.has(key)).map(key=>[key,categories.get(key)])};
    }
    /** The amount spent against the organiser's budget, with a bar that turns amber near the budget and red above it. */
    function budgetLine(total){
      if(!(total.budget>0))return '<p class="field-none field-budget-none">Pas de budget fixé par le bureau.</p>';
      const ratio=total.spent/total.budget,left=total.budget-total.spent,tone=ratio>1?'over':ratio>=0.9?'near':'ok';
      return '<div class="field-budget" data-tone="'+tone+'"><span class="field-budget-bar" aria-hidden="true"><span style="width:'+Math.min(100,Math.round(ratio*100))+'%"></span></span><p>'+(left<0?'<b>Budget dépassé de '+esc(money(-left))+'</b>':'Reste <b>'+esc(money(left))+'</b>')+' sur '+esc(money(total.budget))+'</p></div>';
    }
    /**
     * What is still to pay on site (2026-12-08): each provider line with something left once the office's payments and
     * the expenses already noted for it are counted (a transport Triplan prepaid is not there), then each activity done
     * at its buy price × the travellers, less the expenses « Activités » already noted under its name.
     */
    function linesToPay(packet){
      const charges=expenseRows(packet).filter(row=>!row.annule),present=presentCount(packet),out=[];
      for(const line of packet.prestataires||[]){
        const key=String(line.engage_id||''),due=lineDue(line,present);if(!key||due==null)continue;
        const noted=charges.filter(row=>String(row.engage_id||'')===key).reduce((sum,row)=>sum+Number(row.montant||0),0),left=cents(due-noted);
        if(left>0.005)out.push({key:'line:'+key,engage:key,nom:String(line.nom||'Prestataire'),categorie:PROVIDER_CATEGORY[line.role]||'autre',left,what:[ROLES[line.role]||line.role,Number(line.deja_paye)>0?'déjà payé '+money(line.deja_paye):''].filter(Boolean).join(' · ')});
      }
      // An activity is paid to the provider linked to it (2026-12-08): the one noted with it, else the destination's.
      const activities=new Map(),linked=new Map((Array.isArray(packet.edition?.activites_catalogue)?packet.edition.activites_catalogue:[]).filter(item=>item?.engage_id).map(item=>[optionKey(item.nom),String(item.engage_id)]));
      for(const row of activityRows(packet)){if(row.annule||!(Number(row.prix_achat)>0))continue;const key=optionKey(row.activite),item=activities.get(key)||{nom:String(row.activite||'').trim(),total:0,count:0,engage:''};item.total+=Number(row.prix_achat);item.count++;item.engage||=String(row.engage_id||'');activities.set(key,item);}
      for(const [key,item] of activities){
        const noted=charges.filter(row=>row.categorie==='activites'&&optionKey(row.libelle)===key).reduce((sum,row)=>sum+Number(row.montant||0),0),left=cents(item.total-noted),engage=item.engage||linked.get(key)||'';
        if(left>0.005)out.push({key:'activite:'+key,engage,nom:item.nom,categorie:'activites',left,what:['Activité · '+plural(item.count,'voyageur','voyageurs'),providerName(packet,engage)].filter(Boolean).join(' · ')});
      }
      return out;
    }
    const steps=current=>'<ol class="field-steps" aria-label="Étapes">'+['Choisir','Payer'].map((label,index)=>'<li'+(index===current?' aria-current="step"':'')+(index<current?' class="is-done"':'')+'><span>'+(index+1)+'</span>'+esc(label)+'</li>').join('')+'</ol>';
    /** Step 1: what is still to pay, then another expense by category. */
    function expenseChoices(lines){
      return steps(0)+'<section class="card field-card" aria-labelledby="field-expense-due"><h3 id="field-expense-due" tabindex="-1">À payer <span>'+(lines.length||'')+'</span></h3>'
        +(lines.length?'<ul class="field-rows">'+lines.map(line=>'<li><button type="button" class="field-row-open" data-field-pay-line="'+esc(line.key)+'"><span class="field-row-main"><strong>'+esc(line.nom)+'</strong><span>'+esc(line.what)+'</span></span><span class="field-bilan-amount is-due">'+esc(money(line.left))+'</span>'+icon('chevron-right')+'</button></li>').join('')+'</ul>'
          :'<p class="field-none">'+icon('circle-check')+' Rien à payer aux prestataires pour l’instant.</p>')
        +'</section><section class="card field-card" aria-labelledby="field-expense-other"><h3 id="field-expense-other">Autre dépense</h3><div class="field-expense-kinds">'
        +Object.entries(EXPENSE_CATEGORIES).map(([key,label])=>'<button type="button" class="field-expense-kind" data-field-expense-category="'+key+'">'+icon(CATEGORY_ICONS[key])+'<span>'+esc(label)+'</span></button>').join('')+'</div></section>';
    }
    /** Step 2: the amount (what is left, for a line to pay), the receipt and a note. */
    function expenseForm(step){
      const line=step.kind==='line'?step.line:null,title=line?line.nom:EXPENSE_CATEGORIES[step.category];
      return steps(1)+'<section class="card field-card" aria-labelledby="field-expense-title"><div class="field-step-head"><button type="button" class="icon-button" data-field-expense-back aria-label="Retour au choix de la dépense" title="Retour">'+icon('arrow-left')+'</button><span class="field-row-main"><h3 id="field-expense-title" tabindex="-1">'+esc(title)+'</h3>'
        +'<span>'+esc(line?line.what+' · reste '+money(line.left):'Catégorie : '+EXPENSE_CATEGORIES[step.category])+'</span></span></div>'
        +'<form class="field-cash-form field-expense-form" data-field-expense novalidate>'
        +(line?'':'<label class="field">Libellé<input name="libelle" type="text" maxlength="100" autocomplete="off" enterkeyhint="next" required aria-describedby="field-expense-error"></label>')
        +'<label class="field">Montant (MAD)<input name="montant" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" required aria-describedby="field-expense-error" value="'+(line?esc(String(line.left).replace('.',',')):'')+'"></label>'
        +'<div class="field-receipt-box"><label class="button full field-receipt-pick" data-field-receipt-pick>'+icon('camera')+' <span>Photo du reçu (facultatif)</span><input type="file" accept="image/*" class="visually-hidden" data-field-receipt></label>'
        +'<div class="field-receipt-preview" data-field-receipt-preview hidden><img alt="Reçu choisi" data-field-receipt-image><span data-field-receipt-name></span><button type="button" class="button compact" data-field-receipt-clear>Retirer la photo</button></div></div>'
        +'<label class="field">Note (facultatif)<input name="note" type="text" maxlength="300" autocomplete="off"></label>'
        +'<p class="field-cash-error" id="field-expense-error" role="alert" hidden></p><button type="submit" class="button primary full">'+icon('check')+' Enregistrer la dépense</button></form></section>';
    }
    function receiptPart(row,locked,local){
      const href=webHref(row.recu?.url),thumb=webHref(row.recu?.miniature)||href;
      if(href)return '<a class="field-receipt-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Reçu : '+row.libelle+words.outside)+'"><img src="'+esc(thumb)+'" alt="" width="40" height="40" loading="lazy"><span>Voir le reçu</span></a>';
      if(row.annule)return '';
      // The photo lives in this page until it is sent: it says so, as leaving the page would lose it.
      if(preparing.has(row.id)||local?.state==='waiting')return '<span class="field-receipt-wait">'+icon('camera')+' Reçu en cours d’envoi</span>';
      const failed=local?.state==='failed'?'<span class="field-void-reason">'+icon('triangle-exclamation')+' Reçu non envoyé : '+esc(local.error||'photo refusée')+'</span>':'';
      return failed+(locked||!safeId(row.id)?'<span class="field-receipt-none">Sans reçu</span>':'<button type="button" class="button compact field-receipt-add" data-field-receipt-add="'+esc(row.id)+'" aria-label="'+esc('Ajouter le reçu : '+row.libelle)+'">'+icon('camera')+' '+(failed?'Autre photo':'Ajouter le reçu')+'</button>');
    }
    function expenseRow(row,locked,packet,local){
      const cancellable=!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='expense'&&cancelling.id===row.id;
      const meta=[EXPENSE_CATEGORIES[row.categorie]||EXPENSE_CATEGORIES.autre,providerName(packet,row.engage_id),row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulée : </span>':'')+esc(row.libelle+' · '+money(row.montant))+'</strong><span>'+esc(meta)+'</span>'
        +(row.note?'<span>'+esc(row.note)+'</span>':'')
        +voidNote(row,'Annulée')+'<span class="field-receipt">'+receiptPart(row,locked,local)+'</span></span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="expense" aria-label="'+esc('Annuler la dépense '+row.libelle+' ('+money(row.montant)+')')+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'expense','Annuler la dépense'):'')+'</li>';
    }
    function renderExpenses(entry,failed){
      const edition=entry.packet?.edition||{};
      subHeader('Dépenses',edition);
      if(!q('[data-field-expenses]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-expenses>'
          +'<section class="card field-card" aria-labelledby="field-expense-total"><h3 id="field-expense-total">Dépensé</h3><div data-field-expense-summary></div></section>'
          +'<p class="field-locked" data-field-expense-locked hidden>'+icon('lock')+' Voyage clôturé : les dépenses sont fermées.</p>'
          // Step by step (2026-12-08): what to pay, then its amount and receipt.
          +'<div class="field-expense-step" data-field-expense-step></div>'
          +'<section class="card field-card" aria-labelledby="field-expense-list"><h3 id="field-expense-list" tabindex="-1">Dépenses notées <span data-field-expense-count></span></h3><div data-field-expense-rows></div></section></div>'
          +'<input type="file" accept="image/*" hidden data-field-receipt-later>';
        shownExpenseStep='';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed)+changesBlock(entry.changes);
      updateExpenses();
    }
    /** Updates the totals, the lines to pay and the expenses noted in place: an expense being entered survives a sync. */
    function updateExpenses(){
      const holder=q('[data-field-expense-step]');if(!holder)return;
      const packet=packetNow(),locked=closed(packet.edition),rows=expenseRows(packet),total=expenseTotals(packet,rows),local=new Map(sync.receipts(editionId).map(row=>[row.charge,row]));
      if(cancelling&&!rows.some(row=>row.id===cancelling.id&&!row.annule))cancelling=null;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      q('[data-field-expense-locked]').hidden=!locked;
      if(locked&&expenseStep){expenseStep=null;clearReceipt();}
      if(locked){shownExpenseStep='';keep(holder,'');}
      else if(!expenseStep){shownExpenseStep='';keep(holder,expenseChoices(linesToPay(packet)));}
      else{const id=expenseStep.kind+':'+(expenseStep.key||expenseStep.category);if(shownExpenseStep!==id){shownExpenseStep=id;holder.innerHTML=expenseForm(expenseStep);painted.delete(holder);}}
      q('[data-field-expense-summary]').innerHTML='<p class="field-expense-spent"><strong>'+esc(money(total.spent))+'</strong></p>'+budgetLine(total)
        +(total.categories.length?'<ul class="field-expense-categories" aria-label="Par catégorie">'+total.categories.map(([key,amount])=>'<li><span>'+esc(EXPENSE_CATEGORIES[key])+'</span><b>'+esc(money(amount))+'</b></li>').join('')+'</ul>':'');
      q('[data-field-expense-count]').textContent=rows.length||'';
      repaint(q('[data-field-expense-rows]'),rows.length?'<ul class="field-payments">'+rows.map(row=>expenseRow(row,locked,packet,local.get(row.id))).join('')+'</ul>':'<p class="field-none">Aucune dépense notée sur ce voyage.</p>');
    }
    /** Opens step 2 for a line to pay or a category. */
    function openExpense(step){
      if(closed(packetNow().edition))return;
      expenseStep=step;clearReceipt();updateExpenses();q('#field-expense-title')?.focus();
    }
    function closeExpense(){expenseStep=null;clearReceipt();updateExpenses();q('#field-expense-due')?.focus({preventScroll:true});}
    /** The photo chosen in the form, shown before the expense is saved. */
    function pickReceipt(file){
      clearReceipt();
      if(!file)return;
      const preview=q('[data-field-receipt-preview]');if(!preview)return;
      receiptFile=file;receiptUrl=typeof URL.createObjectURL==='function'?URL.createObjectURL(file):'';
      const image=q('[data-field-receipt-image]');image.hidden=!receiptUrl;if(receiptUrl)image.src=receiptUrl;
      q('[data-field-receipt-name]').textContent=file.name||'Photo';preview.hidden=false;q('[data-field-receipt-pick] span').textContent='Changer la photo';
    }
    function clearReceipt(){
      if(receiptUrl&&typeof URL.revokeObjectURL==='function')URL.revokeObjectURL(receiptUrl);
      receiptFile=null;receiptUrl='';
      const preview=q('[data-field-receipt-preview]');if(!preview)return;
      preview.hidden=true;q('[data-field-receipt-image]').removeAttribute('src');q('[data-field-receipt]').value='';q('[data-field-receipt-pick] span').textContent='Photo du reçu (facultatif)';
    }
    /** Shrinks the photo, then hands it to the outbox: it is sent once the expense is on the server. */
    async function queueReceipt(id,file){
      const trip=editionId;preparing.add(id);
      try{
        const photo=await shrink(file);
        if(destroyed)return;
        if(photo.size>RECEIPT_BYTES){notice('Photo du reçu trop lourde (plus de 10 Mo) : choisissez-en une autre.');return;}
        sync.attachReceipt(trip,id,photo,photo===file?file.name||'recu.jpg':'recu.jpg');
      }finally{preparing.delete(id);if(!destroyed&&view==='expenses'&&trip===editionId)updateExpenses();}
    }
    function submitExpense(form){
      const packet=packetNow(),step=expenseStep,error=form.querySelector('.field-cash-error'),labelInput=form.elements.libelle,amountInput=form.elements.montant;
      if(!step||closed(packet.edition)||Date.now()<expensePause)return;
      const line=step.kind==='line'?step.line:null,category=line?line.categorie:step.category,label=(line?line.nom:labelInput.value).replace(/\s+/g,' ').trim().slice(0,100),amount=parseAmount(amountInput.value);
      for(const input of [labelInput,amountInput])input?.removeAttribute('aria-invalid');
      const fail=(text,input)=>{error.textContent=text;error.hidden=false;if(input){input.setAttribute('aria-invalid','true');input.focus();}};
      if(!EXPENSE_CATEGORIES[category])return fail('Choisissez une catégorie.');
      if(!label)return fail('Indiquez ce qui a été payé, par exemple Déjeuner du groupe.',labelInput);
      if(!(amount>0&&amount<=1000000))return fail('Saisissez un montant en MAD, par exemple 450 ou 450,50.',amountInput);
      error.hidden=true;
      const note=form.elements.note.value.trim(),photo=receiptFile;
      let event;
      // A line to pay names its provider, so the closure counts it (#1063); an activity's cost goes by its name.
      try{event=sync.record(editionId,'charge',{categorie:category,libelle:label,montant:amount,...(line?.engage?{engage_id:line.engage}:{}),...(note?{note}:{})});}catch(failure){fail(failure.message);return;}
      // A second tap on « Enregistrer » right after the first is not a second expense.
      expensePause=Date.now()+1200;receiptFile=null;
      if(photo)void queueReceipt(event.uuid,photo);
      closeExpense();
      toast(label+' : '+money(amount)+' noté'+(photo?', avec le reçu':'')+'.',{undo:()=>cancelEntries([event.uuid],'Dépense annulée.')});
    }
    function cancelExpense(id,reason,error){
      const packet=packetNow(),row=expenseRows(packet).find(item=>item.id===id);
      if(!row||row.annule||closed(packet.edition)){cancelling=null;updateExpenses();return;}
      try{sync.record(editionId,'annulation',{target_uuid:id,raison:reason});}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      sync.dropReceipt(id);
      cancelling=null;updateExpenses();q('#field-expense-list')?.focus({preventScroll:true});
      toast('Dépense de '+money(row.montant)+' annulée.',{glyph:'rotate-left'});
    }

    // ── Toast (2026-12-08): what was just done, over the tabs, with « Annuler » and a ring that empties until it goes ──
    function toast(text,{undo=null,action=undo&&{label:'Annuler',run:undo},glyph='circle-check',tone='',ms=action?6000:3500}={}){
      const node=q('[data-field-toast]');if(!node||destroyed)return;
      clearTimeout(toastTimer);undoAction=action?.run||null;toastLeft=ms;toastAt=Date.now();
      node.classList.remove('is-held');
      // A ticket's outcome is bigger and coloured by its tone; every other toast stays the small dark one.
      node.classList.toggle('is-ticket',!!tone);if(tone)node.dataset.tone=tone;else delete node.dataset.tone;
      node.innerHTML='<span class="field-toast-text">'+icon(glyph)+'<span>'+esc(text)+'</span></span>'
        +(action?'<button type="button" class="field-toast-undo" data-field-toast-undo>'+esc(action.label)+'</button>':'')
        +'<svg class="field-toast-timer" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"></circle><circle class="field-toast-ring" cx="10" cy="10" r="8" pathLength="100" style="animation-duration:'+ms+'ms"></circle></svg>';
      node.classList.add('is-open');
      liftFabs(tone?node:null);
      toastTimer=setTimeout(closeToast,ms);
    }
    /** An open ticket toast lifts the scan and call buttons above it, so the next traveller can be scanned at once. */
    function liftFabs(node){
      const app=q('.field-app');if(!app)return;
      if(!node){app.classList.remove('has-ticket-toast');app.style.removeProperty('--field-toast-lift');return;}
      app.style.setProperty('--field-toast-lift',Math.ceil((parseFloat(getComputedStyle(node).bottom)||0)+node.offsetHeight+12)+'px');
      app.classList.add('has-ticket-toast');
    }
    function closeToast(){liftFabs(null);clearTimeout(toastTimer);toastTimer=0;undoAction=null;const node=q('[data-field-toast]');if(node){node.classList.remove('is-open','is-held');node.replaceChildren();}}
    /** The toast waits while a finger, the pointer or the keyboard is on it, then takes up where it was. */
    function holdToast(hold){
      const node=q('[data-field-toast]');if(!node?.classList.contains('is-open'))return;
      if(hold){if(!toastTimer)return;clearTimeout(toastTimer);toastTimer=0;toastLeft=Math.max(0,toastLeft-(Date.now()-toastAt));node.classList.add('is-held');}
      else if(!toastTimer&&!node.contains(document.activeElement)){toastAt=Date.now();node.classList.remove('is-held');toastTimer=setTimeout(closeToast,Math.max(toastLeft,1500));}
    }
    /** Records entries for this trip and repaints the screen; false, with the reason shown, when they cannot be kept. */
    function record(entries){
      if(closed(packetNow().edition))return false;
      try{sync.recordAll(editionId,entries);}catch(error){notice(error.message);return false;}
      refreshAny();return true;
    }
    /** « Annuler » on the toast: the entries just noted are cancelled, sent or not; the office sees both. */
    function cancelEntries(ids,message){
      const targets=ids.filter(safeId);
      if(!targets.length||!record(targets.map(id=>({type:'annulation',payload:{target_uuid:id,raison:UNDO_REASON}}))))return;
      for(const id of targets)sync.dropReceipt(id);
      toast(message,{glyph:'rotate-left'});
    }
    function refreshAny(){
      ({checkin:updateCheckin,payments:updatePayments,client:updateClient,activities:updateActivities,expenses:updateExpenses,preparation:updatePreparation,bilan:updateBilan,cash:updateCash}[view]||(()=>{}))();
      closeButton();
    }
    // ── Ma caisse and the trip's treasurer (#1374) ────────────────────────
    /** What a confirmation sends for each kind of movement waiting (HR cash ledger, #1373). */
    const CONFIRM_EVENTS={avance:['avance_confirmee','avance_id'],transfert:['transfert_confirme','transfert_id'],remise:['remise_confirmee','remise_id'],tresorier:['tresorerie_acceptee','passation_id']};
    const CONFIRM_KEYS=Object.values(CONFIRM_EVENTS).map(([,key])=>key);
    const me=()=>Number(config.user?.id)||0;
    const cashData=()=>sync.cachedCash()?.data||null;
    const signedMoney=value=>{const amount=cents(value);return (amount<0?'−':'')+money(Math.abs(amount));};
    /** Cash steps waiting on this device: they live under trip 0 of the outbox. */
    const cashWaiting=()=>sync.pending(0).filter(row=>row.state==='pending');
    /** This trip's cash steps on this device (each carries the trip's id): its treasury, transfers inside it. */
    const tripCashAll=()=>sync.pending(0).filter(row=>Number(row.payload?.edition_id)===editionId);
    const tripCashRows=()=>tripCashAll().filter(row=>row.state==='pending');
    const confirmationWaiting=id=>cashWaiting().some(row=>CONFIRM_KEYS.some(key=>String(row.payload?.[key]??'')===String(id)));
    /** Records a cash step on this device; false, with the reason shown, when it cannot be kept. */
    function recordCash(type,payload){
      try{sync.record(0,type,payload);}catch(error){notice(error.message);return false;}
      return true;
    }
    /** « Ma caisse » on the trip list: the balance and what waits for a confirmation. */
    function cashEntry(){
      if(cashDenied)return '';
      const data=cashData(),count=(data?.a_confirmer||[]).filter(item=>!confirmationWaiting(item.id)).length;
      return '<button type="button" class="card field-trip field-cash-entry" data-field-cash-open><span class="field-cash-glyph" aria-hidden="true">'+icon('wallet')+'</span><span class="field-trip-main"><strong>Ma caisse</strong><span>'+(data?'Solde '+esc(signedMoney(data.solde)):'Votre argent du terrain')+'</span></span>'
        +'<span class="field-trip-meta">'+(count?'<span class="badge amber">'+esc(plural(count,'à confirmer','à confirmer'))+'</span>':'')+'</span>'+icon('chevron-right')+'</button>';
    }
    /** Refreshes « Ma caisse » without showing it: the trip list's balance and the confirmations of a trip. */
    async function refreshCash(){
      if(cashDenied||destroyed)return;
      cashRead?.abort();cashRead=new AbortController();
      try{await sync.cash(cashRead.signal);}catch(error){if(error.status===403||error.status===404){cashDenied=true;keep(q('[data-field-cash-entry]'),'');}return;}
      if(destroyed)return;
      if(view==='list')keep(q('[data-field-cash-entry]'),cashEntry());
      else if(view==='preparation')updatePreparation();
      else if(view==='cash')updateCash();
    }
    function cashLoading(){header('Ma caisse','',true);body.innerHTML='<div class="field-loading" role="status" aria-label="Chargement de votre caisse">'+'<span class="skeleton-bar"></span>'.repeat(4)+'</div>';}
    async function loadCash(quiet=false){
      read?.abort();read=new AbortController();const signal=read.signal,cached=sync.cachedCash();
      if(!quiet){if(cached)renderCash(cached,false);else cashLoading();}
      try{const value=await sync.cash(signal);if(destroyed||signal.aborted||view!=='cash')return;renderCash(value,false);}
      catch(error){
        if(error.name==='AbortError'||destroyed||view!=='cash')return;
        if(cached){if(!quiet)renderCash(cached,true);return;}
        header('Ma caisse','',true);
        body.innerHTML=empty(error.offline?'wifi':'triangle-exclamation',error.offline?'Hors ligne':'Caisse indisponible',error.offline?'Ouvrez votre caisse une fois avec du réseau pour la consulter ensuite sans connexion.':error.message,'<button type="button" class="button" data-field-retry>Réessayer</button>');
      }
    }
    function renderCash(value,failed){
      header('Ma caisse','',true);
      if(!q('[data-field-cash-page]')){
        const section=(key,title,extra='')=>'<section class="card field-card" aria-labelledby="field-cash-'+key+'" data-field-cash-part="'+key+'"><h3 id="field-cash-'+key+'">'+title+extra+'</h3><div data-field-cash-'+key+'></div></section>';
        body.innerHTML='<div data-field-fresh></div><div class="field-client field-cash-page" data-field-cash-page>'+section('balance','Solde')+'<div data-field-cash-refused></div>'
          +section('confirm','À confirmer',' <span data-field-cash-count></span>')+section('give','Remettre de l’argent')+section('history','Historique')+'</div>';
      }
      q('[data-field-fresh]').innerHTML=freshness(value,failed);
      updateCash();
    }
    /** What a waiting movement asks: who gives what, on which trip. */
    function confirmText(item){
      const from=String(item.de?.nom||'Quelqu’un'),amount=money(item.montant);
      return {tresorier:from+' vous passe la trésorerie'+(item.voyage_nom?' de '+item.voyage_nom:''),remise:from+' vous remet '+amount,avance:from+' vous donne une avance de '+amount}[item.type]||from+' vous passe '+amount;
    }
    /** One movement waiting for the signed-in person: « Confirmer », then « Oui » (nothing can undo it afterwards). */
    function confirmItem(item){
      const id=String(item.id||'');if(!safeId(id)||!CONFIRM_EVENTS[item.type])return '';
      const treasury=item.type==='tresorier',meta=[treasury?'':item.voyage_nom,stamp(item.recorded_at),item.note].filter(Boolean).join(' · ');
      const action=confirmationWaiting(id)?'<span class="badge neutral">'+icon('clock')+' Envoi en attente</span>'
        :cashConfirm===id?'<div class="field-cash-ask" role="group" aria-labelledby="field-cash-ask-'+esc(id)+'"><p id="field-cash-ask-'+esc(id)+'">'+(treasury?'Vous prenez la trésorerie de ce voyage ?':'Vous avez bien reçu '+esc(money(item.montant))+' ?')+'</p><div class="field-cash-actions"><button type="button" class="button primary" data-field-cash-yes="'+esc(id)+'">'+(treasury?'Oui, j’accepte':'Oui, reçu')+'</button><button type="button" class="button" data-field-cash-no="'+esc(id)+'">Annuler</button></div></div>'
        :'<button type="button" class="button compact primary" data-field-cash-confirm="'+esc(id)+'">'+(treasury?'Accepter':'Confirmer')+'</button>';
      return '<li class="field-cash-item"><span class="field-row-main"><strong>'+esc(confirmText(item))+'</strong>'+(meta?'<span>'+esc(meta)+'</span>':'')+'</span>'+action+'</li>';
    }
    function confirmCash(id){
      const item=(cashData()?.a_confirmer||[]).find(row=>String(row.id)===id),event=item&&CONFIRM_EVENTS[item.type];
      if(!event||confirmationWaiting(id)||!recordCash(event[0],{[event[1]]:id}))return;
      cashConfirm='';
      toast(item.type==='tresorier'?'Trésorerie acceptée.':'Réception confirmée : '+money(item.montant)+'.',{glyph:item.type==='tresorier'?'vault':'circle-check'});
      refreshCashViews();
    }
    function refreshCashViews(){if(view==='cash')updateCash();else if(view==='preparation')updatePreparation();else if(view==='bilan')updateBilan();closeButton();}
    const HISTORY_TITLES={avance:'Avance',encaissement:'Encaissement',depense:'Dépense',remise:'Remise au bureau',transfert:'Transfert'};
    function historyRow(row){
      const amount=cents(row.montant),who=String(row.avec?.nom||''),label=String(row.libelle||'');
      const title=row.type==='transfert'?(amount<0?'Passé à ':'Reçu de ')+(who||'un collègue'):row.type==='remise'?'Remis à '+(who||'l’administrateur'):row.type==='avance'?'Avance'+(who?' de '+who:''):(HISTORY_TITLES[row.type]||'Mouvement')+(label?' · '+label:'');
      const meta=[row.voyage_nom,row.caisse==='voyage'?'argent du voyage':'',stamp(row.recorded_at)].filter(Boolean).join(' · ');
      const state=row.statut==='envoi'?'<span class="badge neutral">'+icon('clock')+' Envoi en attente</span>':row.statut==='attente'?'<span class="badge amber">À confirmer</span>':row.statut==='annule'?'<span class="badge neutral">Annulé</span>':'';
      return '<li><span class="field-row-main"><strong>'+esc(title)+'</strong>'+(meta||state?'<span class="field-row-meta">'+state+(meta?'<span>'+esc(meta)+'</span>':'')+'</span>':'')+'</span><span class="field-bilan-amount field-cash-amount'+(amount<0?' is-out':' is-in')+(row.statut==='confirme'?'':' is-muted')+'">'+esc((amount>0?'+':'')+signedMoney(amount))+'</span></li>';
    }
    /** A hand-in or transfer still on this device, as a line of history. */
    function waitingRow(row,data){
      const remise=row.type==='remise',id=Number(remise?row.payload?.administrateur_id:row.payload?.destinataire_id),people=[...(data?.administrateurs||[]),...(data?.collegues||[]),...(packetNow().caisse?.equipe||[])];
      return {type:row.type,montant:-Number(row.payload?.montant||0),avec:{nom:people.find(person=>Number(person.id)===id)?.nom||''},statut:'envoi',recorded_at:row.recorded_at,caisse:row.payload?.edition_id?'voyage':'personnelle'};
    }
    /** What a refused cash step was, in a few words. */
    const CASH_STEPS={remise:row=>'Remise de '+money(row.payload?.montant),transfert:row=>'Transfert de '+money(row.payload?.montant),tresorerie_prise:()=>'Trésorerie prise',tresorerie_passee:()=>'Trésorerie passée',tresorerie_acceptee:()=>'Trésorerie acceptée'};
    function cashRefused(){
      const refused=sync.pending(0).filter(row=>row.state==='rejected');if(!refused.length)return '';
      return '<section class="field-outbox" aria-label="Saisies de caisse refusées">'+refused.map(row=>'<p class="field-refused">'+icon('triangle-exclamation')+' '+esc(CASH_STEPS[row.type]?.(row)||'Confirmation')+' refusée ('+esc(REASONS[row.reason]||row.reason||'refusée')+'), '+esc(stamp(row.recorded_at))+' <button type="button" class="text-button" data-field-dismiss="'+esc(row.uuid)+'">Retirer</button></p>').join('')+'</section>';
    }
    function giveBlock(data){
      if(!cashStep)return '<div class="field-cash-give"><button type="button" class="button" data-field-cash-step="remise">'+icon('building')+' Remettre au bureau</button><button type="button" class="button" data-field-cash-step="transfert">'+icon('people-arrows')+' Passer à un collègue</button></div>';
      const remise=cashStep.kind==='remise',people=(remise?data?.administrateurs:data?.collegues)||[],who=people.find(person=>String(person.id)===cashStep.person)?.nom||'';
      if(cashStep.confirm)return '<div class="field-cash-ask" role="group" aria-labelledby="field-give-ask"><p id="field-give-ask"><strong>'+esc((remise?'Remettre ':'Passer ')+money(cashStep.amount)+' à '+who+' ?')+'</strong> '+esc(remise?'Votre solde baisse quand '+who+' confirme la réception.':'Les deux soldes changent quand '+who+' confirme.')+'</p>'
        +'<div class="field-cash-actions"><button type="button" class="button primary" data-field-cash-send>'+icon('paper-plane')+' Confirmer</button><button type="button" class="button" data-field-cash-edit>Modifier</button></div></div>';
      return '<form class="field-cash-form" data-field-give novalidate><label class="field">'+(remise?'Administrateur':'Collègue')+'<select name="personne" data-field-give-part="person" required aria-describedby="field-give-error"><option value="">Choisir…</option>'
        +people.map(person=>'<option value="'+esc(person.id)+'"'+(String(person.id)===cashStep.person?' selected':'')+'>'+esc(person.nom)+'</option>').join('')+'</select></label>'
        +'<label class="field">Montant (MAD)<input name="montant" data-field-give-part="montant" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" required aria-describedby="field-give-error" value="'+esc(cashStep.montant)+'"></label>'
        +'<label class="field">Note (facultatif)<input name="note" data-field-give-part="note" type="text" maxlength="300" autocomplete="off" enterkeyhint="done" value="'+esc(cashStep.note)+'"></label>'
        +'<p class="field-cash-error" id="field-give-error" role="alert"'+(cashStep.error?'':' hidden')+'>'+esc(cashStep.error)+'</p>'
        +'<div class="field-cash-actions"><button type="submit" class="button primary">Continuer</button><button type="button" class="button" data-field-cash-step-close>Annuler</button></div></form>';
    }
    function updateCash(){
      const balance=q('[data-field-cash-balance]');if(!balance)return;
      const data=cashData()||{},pending=data.en_attente||{},trips=data.voyages||[],items=(data.a_confirmer||[]).map(confirmItem).filter(Boolean);
      keep(balance,'<p class="field-cash-total'+(Number(data.solde)<0?' is-due':'')+'">'+esc(signedMoney(data.solde))+'</p>'
        +(Number(pending.entrant)>0||Number(pending.sortant)>0?'<p class="field-hint">'+icon('clock')+' En attente de confirmation : '+esc([Number(pending.entrant)>0?'+'+money(pending.entrant):'',Number(pending.sortant)>0?'−'+money(pending.sortant):''].filter(Boolean).join(' · '))+'</p>':'')
        +(trips.length?'<ul class="field-rows field-cash-trips">'+trips.map(trip=>'<li><span class="field-row-main"><strong>'+esc(trip.nom||'Voyage')+'</strong><span>Argent du voyage, à régler avec le trésorier</span></span><span class="field-bilan-amount">'+esc(signedMoney(trip.solde))+'</span></li>').join('')+'</ul>':''));
      q('[data-field-cash-refused]').innerHTML=cashRefused();
      const confirmCard=q('[data-field-cash-part="confirm"]');confirmCard.hidden=!items.length;q('[data-field-cash-count]').textContent=items.length||'';
      keep(q('[data-field-cash-confirm]'),'<ul class="field-rows">'+items.join('')+'</ul>');
      keep(q('[data-field-cash-give]'),giveBlock(data));
      const known=[...(data.historique?.mouvements||[]),...cashPages.rows],rows=[...cashWaiting().filter(row=>(row.type==='remise'||row.type==='transfert')&&!known.some(item=>item.id===row.uuid)).reverse().map(row=>waitingRow(row,data)),...known],next=cashPages.next===undefined?data.historique?.suivant:cashPages.next;
      keep(q('[data-field-cash-history]'),(rows.length?'<ul class="field-rows field-cash-history">'+rows.map(historyRow).join('')+'</ul>':'<p class="field-none">Aucun mouvement pour l’instant.</p>')
        +(next!=null?'<button type="button" class="button full" data-field-cash-more'+(cashPages.busy?' disabled':'')+'>'+(cashPages.busy?'Chargement…':'Voir plus')+'</button>':''));
    }
    async function moreHistory(){
      const data=cashData(),next=cashPages.next===undefined?data?.historique?.suivant:cashPages.next;
      if(next==null||cashPages.busy)return;
      cashPages.busy=true;updateCash();
      try{const value=await sync.cash(events.signal,next);cashPages.rows.push(...(value.data?.historique?.mouvements||[]));cashPages.next=value.data?.historique?.suivant??null;}
      catch(error){if(error.name!=='AbortError')notice(error.offline?'Hors ligne : l’historique complet demande le réseau.':error.message);}
      finally{cashPages.busy=false;if(!destroyed&&view==='cash')updateCash();}
    }
    function submitGive(form){
      if(!cashStep)return;
      const data=cashData()||{},people=(cashStep.kind==='remise'?data.administrateurs:data.collegues)||[],amount=parseAmount(form.elements.montant.value);
      cashStep.person=form.elements.personne.value;cashStep.montant=form.elements.montant.value;cashStep.note=form.elements.note.value;
      const fail=(text,input)=>{cashStep.error=text;updateCash();const node=q('[data-field-give] [name="'+input+'"]');if(node){node.setAttribute('aria-invalid','true');focusField(node);}};
      if(!people.some(person=>String(person.id)===cashStep.person))return fail(cashStep.kind==='remise'?'Choisissez l’administrateur qui reçoit l’argent.':'Choisissez le collègue qui reçoit l’argent.','personne');
      if(!(amount>0&&amount<=1000000))return fail('Saisissez un montant en MAD, par exemple 1000 ou 1 000,50.','montant');
      Object.assign(cashStep,{amount,error:'',confirm:true});updateCash();q('[data-field-cash-send]')?.focus({preventScroll:true});
    }
    function sendGive(){
      if(!cashStep?.confirm)return;
      const step=cashStep,remise=step.kind==='remise',data=cashData()||{},who=((remise?data.administrateurs:data.collegues)||[]).find(person=>String(person.id)===step.person)?.nom||'';
      const note=String(step.note||'').replace(/\s+/g,' ').trim().slice(0,300);
      if(!recordCash(step.kind,{[remise?'administrateur_id':'destinataire_id']:Number(step.person),montant:step.amount,...(note?{note}:{})}))return;
      cashStep=null;updateCash();q('[data-field-cash-step="'+step.kind+'"]')?.focus({preventScroll:true});
      toast((remise?'Remise enregistrée : elle compte quand ':'Transfert enregistré : il compte quand ')+who+' confirme.',{glyph:'paper-plane'});
    }
    /** Where the trip's cash stands for « Clôturer »: a treasurer, and nobody else holding trip cash (RH-24, RH-25). */
    function cashState(packet){
      const cash=packet.caisse;if(!cash)return {known:false,treasurer:true,holders:[]};
      const taken=tripCashRows().some(row=>row.type==='tresorerie_prise');
      return {known:true,treasurer:!!cash.tresorier||taken,name:cash.tresorier?.nom||(taken?String(config.user?.name||''):''),holders:(cash.soldes||[]).filter(row=>Math.abs(Number(row.solde))>=0.005)};
    }
    /**
     * The trip's treasury in Préparation: who holds it (an accompagnateur of the trip takes it before the departure),
     * a handover waiting, and each other member's trip cash, settled with the treasurer before the closure.
     */
    function treasuryBlock(packet){
      const cash=packet.caisse;
      if(!cash)return '<p class="field-none">Actualisez ce voyage avec du réseau pour voir la trésorerie.</p>';
      const self=me(),locked=closed(packet.edition),team=cash.equipe||[],name=id=>team.find(person=>Number(person.id)===Number(id))?.nom||'',local=tripCashRows();
      const taking=local.find(row=>row.type==='tresorerie_prise'),accepting=local.find(row=>row.type==='tresorerie_acceptee'),handing=local.find(row=>row.type==='tresorerie_passee');
      const holder=accepting?self:Number(cash.tresorier?.id)||(taking?self:0),holderName=holder===self?String(config.user?.name||''):String(cash.tresorier?.nom||name(holder));
      const handover=accepting?null:cash.passation||(handing?{id:'',vers:{id:Number(handing.payload?.destinataire_id),nom:name(handing.payload?.destinataire_id)}}:null);
      const others=team.filter(person=>person.tresorerie&&Number(person.id)!==self),parts=[];
      // A treasury step or transfer the server refused stays visible here until removed.
      const refused=tripCashAll().filter(row=>row.state==='rejected');
      if(refused.length)parts.push('<div class="field-outbox">'+refused.map(row=>'<p class="field-refused">'+icon('triangle-exclamation')+' '+esc(CASH_STEPS[row.type]?.(row)||'Saisie')+' refusée ('+esc(REASONS[row.reason]||row.reason||'refusée')+') <button type="button" class="text-button" data-field-dismiss="'+esc(row.uuid)+'">Retirer</button></p>').join('')+'</div>');
      if(!holder){
        parts.push('<p class="field-treasury-state is-due">'+icon('circle-exclamation')+' Personne ne tient la trésorerie : la clôture l’attend.</p>');
        if(team.some(person=>person.tresorerie&&Number(person.id)===self)&&!locked)parts.push('<button type="button" class="button primary full" data-field-treasury-take>'+icon('vault')+' Prendre la trésorerie</button>');
        else parts.push('<p class="field-hint">Un accompagnateur du voyage la prend avant le départ.</p>');
      }else if(holder===self){
        parts.push('<p class="field-treasury-state is-done">'+icon('circle-check')+' Vous tenez la trésorerie'+(taking||accepting?' (envoi en attente)':'')+'.</p>');
        if(handover)parts.push('<p class="field-hint">'+icon('clock')+' '+esc((handover.vers?.nom||'Le nouveau trésorier')+' doit accepter la trésorerie'+(handover.id?'':' (envoi en attente)')+'.')+'</p>');
        else if(!locked&&others.length)parts.push(treasuryStep?.kind==='handover'
          ?'<form class="field-cash-form" data-field-handover novalidate><label class="field">Passer la trésorerie à<select name="personne" data-field-handover-select required><option value="">Choisir…</option>'+others.map(person=>'<option value="'+esc(person.id)+'"'+(String(person.id)===treasuryStep.person?' selected':'')+'>'+esc(person.nom)+'</option>').join('')+'</select></label>'
            +'<p class="field-hint">Elle change de main quand cette personne accepte.</p><div class="field-cash-actions"><button type="submit" class="button primary">Passer</button><button type="button" class="button" data-field-treasury-cancel>Annuler</button></div></form>'
          :'<button type="button" class="button full" data-field-treasury-hand>'+icon('people-arrows')+' Passer la trésorerie</button>');
      }else{
        parts.push('<p class="field-treasury-state">'+icon('user-shield')+' Trésorier : <strong>'+esc(holderName)+'</strong></p>');
        if(handover?.id&&Number(handover.vers?.id)===self&&!locked)parts.push(confirmationWaiting(handover.id)?'<p class="field-hint">'+icon('clock')+' Envoi en attente.</p>'
          :'<div class="field-cash-ask" role="group" aria-labelledby="field-treasury-ask"><p id="field-treasury-ask">'+esc(holderName+' vous passe la trésorerie.')+'</p><div class="field-cash-actions"><button type="button" class="button primary" data-field-treasury-accept="'+esc(handover.id)+'">Accepter</button></div></div>');
      }
      // Each other member's trip cash: what they collected minus what they spent, settled with the treasurer.
      const sending=local.filter(row=>row.type==='transfert'),rows=(cash.soldes||[]).filter(row=>Math.abs(Number(row.solde))>=0.005||Math.abs(Number(row.en_attente))>=0.005);
      const lines=rows.map(row=>{
        const id=Number(row.user_id),amount=cents(row.solde),waiting=Math.abs(Number(row.en_attente))>=0.005||(id===self?sending.length>0:sending.some(item=>Number(item.payload?.destinataire_id)===id));
        let text,action='';
        if(id===self){
          text=amount>0?'Vous avez '+money(amount)+' du voyage.':amount<0?'Le trésorier vous doit '+money(-amount)+'.':'Argent du voyage réglé.';
          if(amount>0&&holder&&holder!==self&&!waiting&&!locked)action=treasuryStep?.kind==='give'?'':'<button type="button" class="button compact primary" data-field-treasury-give>Remettre au trésorier</button>';
        }else if(holder===self){
          text=amount>0?(row.nom||'Un membre')+' : '+money(amount)+' à vous remettre.':amount<0?(row.nom||'Un membre')+' : vous lui devez '+money(-amount)+'.':(row.nom||'Un membre')+' : réglé.';
          if(amount<0&&!waiting&&!locked)action=treasuryStep?.kind==='refund'&&treasuryStep.user===id?'':'<button type="button" class="button compact" data-field-treasury-refund="'+id+'">Rembourser</button>';
        }else text=(row.nom||'Un membre')+' : '+signedMoney(amount)+' du voyage.';
        return '<li><span class="field-row-main"><strong>'+esc(text)+'</strong>'+(waiting?'<span>'+icon('clock')+' En attente de confirmation</span>':'')+'</span>'+action+'</li>';
      });
      if(lines.length)parts.push('<ul class="field-rows field-treasury-balances" aria-label="Argent du voyage">'+lines.join('')+'</ul>');
      if(treasuryStep&&(treasuryStep.kind==='give'||treasuryStep.kind==='refund')){
        const target=treasuryStep.kind==='give'?{id:holder,nom:holderName}:{id:treasuryStep.user,nom:name(treasuryStep.user)||(rows.find(row=>Number(row.user_id)===treasuryStep.user)?.nom||'')};
        parts.push('<div class="field-cash-ask" role="group" aria-labelledby="field-treasury-send"><p id="field-treasury-send"><strong>'+esc((treasuryStep.kind==='give'?'Remettre ':'Rembourser ')+money(treasuryStep.amount)+' à '+target.nom+' ?')+'</strong> '+esc('Cela compte quand '+target.nom+' confirme.')+'</p>'
          +'<div class="field-cash-actions"><button type="button" class="button primary" data-field-treasury-yes>'+icon('paper-plane')+' Confirmer</button><button type="button" class="button" data-field-treasury-cancel>Annuler</button></div></div>');
      }
      // Cash a colleague passed to me inside this trip, waiting for my confirmation.
      const mine=(cashData()?.a_confirmer||[]).filter(item=>Number(item.voyage)===editionId&&item.type==='transfert').map(confirmItem).filter(Boolean);
      if(mine.length)parts.push('<ul class="field-rows">'+mine.join('')+'</ul>');
      return parts.join('');
    }
    function takeTreasury(){
      const packet=packetNow();if(closed(packet.edition)||!packet.caisse||packet.caisse.tresorier||tripCashRows().some(row=>row.type==='tresorerie_prise'))return;
      if(!recordCash('tresorerie_prise',{edition_id:editionId}))return;
      updatePreparation();closeButton();q('#field-prep-treasury')?.focus({preventScroll:true});toast('Vous tenez la trésorerie du voyage.',{glyph:'vault'});
    }
    function handOver(form){
      const packet=packetNow(),person=Number(form.elements.personne.value)||0,target=(packet.caisse?.equipe||[]).find(row=>Number(row.id)===person&&row.tresorerie);
      if(!target||closed(packet.edition)){form.elements.personne.setAttribute('aria-invalid','true');focusField(form.elements.personne);return;}
      if(!recordCash('tresorerie_passee',{edition_id:editionId,destinataire_id:person}))return;
      treasuryStep=null;updatePreparation();q('#field-prep-treasury')?.focus({preventScroll:true});toast('Trésorerie passée : elle change de main quand '+target.nom+' accepte.',{glyph:'people-arrows'});
    }
    function acceptTreasury(id){
      const packet=packetNow();if(closed(packet.edition)||String(packet.caisse?.passation?.id||'')!==id||confirmationWaiting(id))return;
      if(!recordCash('tresorerie_acceptee',{passation_id:id,edition_id:editionId}))return;
      updatePreparation();closeButton();q('#field-prep-treasury')?.focus({preventScroll:true});toast('Vous tenez la trésorerie du voyage.',{glyph:'vault'});
    }
    /** « Remettre au trésorier » or « Rembourser »: the trip balance as it stands, after a confirmation. */
    function askTreasuryTransfer(kind,user=0){
      const packet=packetNow(),self=me(),row=(packet.caisse?.soldes||[]).find(item=>Number(item.user_id)===(kind==='give'?self:user)),amount=row?Math.abs(cents(row.solde)):0;
      if(!(amount>0)||closed(packet.edition))return;
      treasuryStep={kind,user,amount};updatePreparation();q('[data-field-treasury-yes]')?.focus({preventScroll:true});
    }
    function sendTreasuryTransfer(){
      const packet=packetNow(),step=treasuryStep;if(!step||closed(packet.edition))return;
      const to=step.kind==='give'?Number(packet.caisse?.tresorier?.id)||0:step.user;if(!to)return;
      if(!recordCash('transfert',{destinataire_id:to,montant:step.amount,edition_id:editionId}))return;
      const who=step.kind==='give'?String(packet.caisse?.tresorier?.nom||'le trésorier'):String((packet.caisse?.soldes||[]).find(row=>Number(row.user_id)===to)?.nom||'cette personne');
      treasuryStep=null;updatePreparation();q('#field-prep-treasury')?.focus({preventScroll:true});
      toast((step.kind==='give'?'Remise au trésorier enregistrée : elle compte':'Remboursement enregistré : il compte')+' quand '+who+' confirme.',{glyph:'paper-plane'});
    }
    // ── Pages that slide (2026-12-08) ─────────────────────────────────────
    const depth=key=>key==='list'?0:['client','expenses','bilan'].includes(key)?2:1;
    /** 1 when the page comes from the right (the next tab, a deeper screen), −1 from the left. */
    function direction(from,to){
      const a=depth(from),b=depth(to);if(a!==b)return b>a?1:-1;
      const i=TABS.findIndex(([key])=>key===TAB_OF[from]),j=TABS.findIndex(([key])=>key===TAB_OF[to]);return j>i?1:j<i?-1:0;
    }
    /** A page arrives from the side it was swiped from; nothing with reduced motion. */
    function slideIn(side){
      body.style.transform='';
      if(!side||calm()||typeof body.animate!=='function')return;
      body.animate([{transform:'translateX('+(side*32)+'px)',opacity:.35},{transform:'translateX(0)',opacity:1}],{duration:200,easing:'cubic-bezier(0.23, 1, 0.32, 1)'});
    }
    /** A traveller's options open or close without repainting the list. */
    function setSwipe(id,open){
      const box=q('[data-field-row="'+id+'"] .field-swipe');if(!box)return;
      box.classList.toggle('is-open',open);box.classList.remove('is-dragging');box.querySelector('.field-presence-line').style.transform='';
    }
    const swipeWidth=line=>line?.parentElement?.querySelector('.field-swipe-actions')?.offsetWidth||0;

    // ── Navigation ─────────────────────────────────────────────────────────
    /**
     * `?edition_id=` opens a trip in field mode (#1056) on one of its tabs: `&vue=preparation`, `presences`,
     * `programme`, `activites` or `paiements`; `&vue=depenses` the expenses, `&vue=cloture` the closure (#1063)
     * and `&voyageur=` a traveller's payments. Without `vue`, the tab follows the trip's dates.
     */
    function show(id,{push=true,quiet=false,vue='',client=0,focus=true}={}){
      id=Number(id)||0;client=Number(client)||0;
      const from=view;
      if(id!==editionId){shownEntry=null;roomingHotel=0;checkinView='list';placeFilter='';checkQuery='';cashQuery='';activityMode='activity';activityPerson=0;personQuery='';resetPerson();optionPicks.activity.clear();newActivity.activity=null;pickerOpen.activity=false;customActivities=[];lastTab='trip';closeToast();}
      const guess=id&&!client&&!VIEW_OF[vue]?defaultTab(id):'';
      // `?vue=caisse` without a trip is « Ma caisse » (#1374).
      view=!id?(vue==='caisse'?'cash':'list'):client?'client':VIEW_OF[vue]||guess||'trip';
      // A trip opened by its link before this device knows its dates takes its tab once it loads.
      autoTab=!!id&&!client&&!VIEW_OF[vue]&&!guess;
      editionId=id;clientId=view==='client'?client:0;cancelling=null;bilanConfirm=false;bilanError='';swipeOpen=0;noteOpen=0;drag=null;
      cashConfirm='';treasuryStep=null;if(view!=='cash'||from!=='cash'){cashStep=null;Object.assign(cashPages,{rows:[],next:undefined,busy:false});}
      if(view!=='expenses'){expenseStep=null;clearReceipt();}
      if(push){
        const url=new URL(location.href);
        if(id)url.searchParams.set('edition_id',String(id));else url.searchParams.delete('edition_id');
        if(VUES[view])url.searchParams.set('vue',VUES[view]);else if(view==='cash')url.searchParams.set('vue','caisse');else url.searchParams.delete('vue');
        if(view==='client')url.searchParams.set('voyageur',String(client));else url.searchParams.delete('voyageur');
        browser.pushState({fieldEdition:id},'',url.href);
      }
      if(!quiet)host.scrollTop=0;
      fieldChrome();
      const ready=id?loadTrip():view==='cash'?loadCash():loadList();
      // The page slides in from the side of where it is (2026-12-08): the next tab from the right.
      if(!quiet)slideIn(from===view?0:direction(from,view));
      // The button that opened this screen is gone: keyboard and screen reader users start from the new title.
      if(focus)titleFocus();
      return ready;
    }
    /** Before the trip its preparation, during it the programme, after it the payments; '' while its dates are unknown. */
    function defaultTab(id){
      const edition=sync.cached(id)?.packet?.edition||(sync.cachedTrips()?.rows||[]).find(row=>Number(row.id)===id);
      const tab=edition?.date_depart?{upcoming:'preparation',current:'trip',past:'payments'}[phase(edition,localDay(new Date()))]||'trip':'';
      // A private trip (#1500) has no payments: after it, its programme.
      return tab&&!modulesOf(edition).includes(VIEW_MODULE[tab])?'trip':tab;
    }
    const titleFocus=()=>q('[data-field-title]')?.focus({preventScroll:true});
    /** Downloads the screen shown again: « Ma caisse », the trip or the trip list. */
    const reload=quiet=>view==='cash'?loadCash(quiet):tripView()?loadTrip(quiet):loadList(quiet);
    host.addEventListener('click',event=>{
      // A swipe ends without a tap on what was under the finger (2026-12-08).
      if(Date.now()<swipeQuiet){event.preventDefault();event.stopPropagation();return;}
      const target=event.target.closest('button');
      // A tap outside an open traveller's options closes them; in the list, that tap does nothing else.
      if(swipeOpen&&!event.target.closest?.('.field-swipe-actions')){const id=swipeOpen;swipeOpen=0;setSwipe(id,false);if(!target||target.closest('[data-field-checkin-list]'))return;}
      if(!target||!host.contains(target))return;
      // A tap slides the checked row down; a key does not move it under the reader (#1059).
      const tapped=event.detail>0;
      if(target.hasAttribute('data-field-scan-open')){void openScanner();return;}
      if(target.hasAttribute('data-field-scan-close')){closeScanner();return;}
      if(target.hasAttribute('data-field-toast-undo')){const action=undoAction;closeToast();action?.();}
      else if(target.dataset.fieldOpen){void show(target.dataset.fieldOpen);}
      // « Ma caisse » and the trip's treasury (#1374).
      else if(target.hasAttribute('data-field-cash-open')){void show(0,{vue:'caisse'});}
      else if(target.dataset.fieldCashConfirm){if(!safeId(target.dataset.fieldCashConfirm))return;cashConfirm=target.dataset.fieldCashConfirm;refreshCashViews();q('[data-field-cash-yes="'+cashConfirm+'"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldCashYes){confirmCash(target.dataset.fieldCashYes);}
      else if(target.dataset.fieldCashNo){const id=target.dataset.fieldCashNo;cashConfirm='';refreshCashViews();if(safeId(id))q('[data-field-cash-confirm="'+id+'"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldCashStep){cashStep={kind:target.dataset.fieldCashStep==='transfert'?'transfert':'remise',person:'',montant:'',note:'',amount:0,error:'',confirm:false};updateCash();focusField(q('[data-field-give] select'));}
      else if(target.hasAttribute('data-field-cash-step-close')){const kind=cashStep?.kind;cashStep=null;updateCash();if(kind)q('[data-field-cash-step="'+kind+'"]')?.focus({preventScroll:true});}
      else if(target.hasAttribute('data-field-cash-edit')){if(cashStep){cashStep.confirm=false;updateCash();q('[data-field-give] [name="montant"]')?.focus({preventScroll:true});}}
      else if(target.hasAttribute('data-field-cash-send')){sendGive();}
      else if(target.hasAttribute('data-field-cash-more')){void moreHistory();}
      else if(target.hasAttribute('data-field-treasury-take')){takeTreasury();}
      else if(target.hasAttribute('data-field-treasury-hand')){treasuryStep={kind:'handover',person:''};updatePreparation();focusField(q('[data-field-handover-select]'));}
      else if(target.hasAttribute('data-field-treasury-cancel')){treasuryStep=null;updatePreparation();q('#field-prep-treasury')?.focus({preventScroll:true});}
      else if(target.dataset.fieldTreasuryAccept){acceptTreasury(target.dataset.fieldTreasuryAccept);}
      else if(target.hasAttribute('data-field-treasury-give')){askTreasuryTransfer('give');}
      else if(target.dataset.fieldTreasuryRefund){askTreasuryTransfer('refund',Number(target.dataset.fieldTreasuryRefund)||0);}
      else if(target.hasAttribute('data-field-treasury-yes')){sendTreasuryTransfer();}
      else if(target.hasAttribute('data-field-back')){
        if(view==='client')void show(editionId,{vue:clientFrom==='bilan'?'cloture':'paiements'});
        else if(view==='activities'&&activityFrom)void show(editionId,{client:activityFrom});
        else if(view==='expenses'||view==='bilan')void show(editionId,{vue:VUES[lastTab]});
        // A tab goes back to the CRM: the trip list with the CRM menu and header (#1056).
        else void show(0);
      }
      else if(target.dataset.fieldTab||target.dataset.fieldGo){
        const key=target.dataset.fieldTab||target.dataset.fieldGo;activityFrom=0;
        // The tab already open goes back to its top.
        if(key===view){host.scrollTo?.({top:0,behavior:calm()?'auto':'smooth'});return;}
        void show(editionId,{vue:VUES[key],focus:!target.dataset.fieldTab});
      }
      else if(target.hasAttribute('data-field-close-open')){
        if(target.getAttribute('aria-disabled')==='true'){notice('Clôture impossible : '+closureWhy(closureState(packetNow()))+'.');return;}
        if(view!=='bilan')void show(editionId,{vue:'cloture'});
      }
      else if(target.hasAttribute('data-field-sync')){
        // The sync icon says where the entries stand and sends what waits.
        toast(target.getAttribute('aria-label')||'',{glyph:'arrows-rotate'});void sync.flush();void reload(true);
      }
      else if(target.hasAttribute('data-field-activities-open')){
        activityFrom=view==='client'?Number(target.dataset.fieldFor)||0:0;picked=new Set(activityFrom?[activityFrom]:[]);activityQuery='';
        // From a traveller's sheet, their activities are noted one by one (#1060).
        if(activityFrom){activityMode='person';activityPerson=activityFrom;resetPerson();}
        void show(editionId,{vue:'activites'});
      }
      else if(target.dataset.fieldActivityMode){activityMode=target.dataset.fieldActivityMode==='person'?'person':'activity';updateActivities();}
      else if(target.dataset.fieldRoomingHotel){roomingHotel=Number(target.dataset.fieldRoomingHotel)||0;updateCheckin();}
      else if(target.dataset.fieldCheckinView){checkinView=target.dataset.fieldCheckinView==='rooms'?'rooms':'list';updateCheckin();}
      else if('fieldPersonChoose' in target.dataset){activityPerson=Number(target.dataset.fieldPersonChoose)||0;resetPerson();updateActivities();q(activityPerson?'[data-field-picker="person"]':'[data-field-person-search]')?.focus({preventScroll:true});}
      else if(target.hasAttribute('data-field-pick-all')){const boxes=[...host.querySelectorAll('[data-field-pick]')],all=boxes.every(box=>box.checked);for(const box of boxes){box.checked=!all;if(all)picked.delete(Number(box.value));else picked.add(Number(box.value));}pickCounts();}
      else if(target.dataset.fieldPicker){const scope=target.dataset.fieldPicker;pickerOpen[scope]=!pickerOpen[scope];updateActivities();}
      else if(target.dataset.fieldNewOpen){const scope=target.dataset.fieldNewOpen;newActivity[scope]={name:'',prix:'',achat:'',error:'',invalid:''};updateActivities();q('[data-field-new="'+scope+'"][data-field-new-part="name"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldNewClose){const scope=target.dataset.fieldNewClose;newActivity[scope]=null;updateActivities();q('[data-field-new-open="'+scope+'"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldNewAdd){addCustom(target.dataset.fieldNewAdd);}
      else if(target.hasAttribute('data-field-expenses-open')){void show(editionId,{vue:'depenses'});}
      else if(target.dataset.fieldPayLine){const line=linesToPay(packetNow()).find(item=>item.key===target.dataset.fieldPayLine);if(line)openExpense({kind:'line',key:line.key,line});}
      else if(target.dataset.fieldExpenseCategory){if(EXPENSE_CATEGORIES[target.dataset.fieldExpenseCategory])openExpense({kind:'category',category:target.dataset.fieldExpenseCategory});}
      else if(target.hasAttribute('data-field-expense-back')){closeExpense();}
      else if(target.dataset.fieldReceiptAdd){if(!safeId(target.dataset.fieldReceiptAdd))return;receiptFor=target.dataset.fieldReceiptAdd;q('[data-field-receipt-later]')?.click();}
      else if(target.hasAttribute('data-field-receipt-clear')){clearReceipt();q('[data-field-receipt]')?.focus();}
      else if(target.dataset.fieldClient){clientFrom=view==='bilan'?'bilan':'payments';void show(editionId,{client:target.dataset.fieldClient});}
      else if(target.dataset.fieldPaidAll){paidAll(Number(target.dataset.fieldPaidAll));}
      else if(target.hasAttribute('data-field-fill')){const input=q('[data-field-cash] [name="montant"]');if(input){input.value=String(target.dataset.amount||'').replace('.',',');input.removeAttribute('aria-invalid');input.focus();}}
      else if(target.dataset.fieldClosureFill){const key=target.dataset.fieldClosureFill,row=closureLines(packetNow()).find(item=>item.key===key);if(row){closureDraft.set(key,{...row.draft,montant:String(target.dataset.amount||'').replace('.',',')});updateBilan();q('[data-field-closure-amount="'+key+'"]')?.focus({preventScroll:true});}}
      else if(target.dataset.fieldCancel){if(!safeId(target.dataset.fieldCancel))return;cancelling={id:target.dataset.fieldCancel,kind:target.dataset.fieldCancelKind||'cash',reason:''};refreshView();q('[data-field-cancel-form]')?.scrollIntoView?.({block:'nearest'});q('[data-field-cancel-form] [name="raison"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldReason){const input=q('[data-field-cancel-form] [name="raison"]');if(input&&cancelling){input.value=target.dataset.fieldReason;cancelling.reason=input.value;input.focus();}}
      else if(target.hasAttribute('data-field-cancel-close')){const id=cancelling?.id;cancelling=null;refreshView();if(id)q('[data-field-cancel="'+id+'"]')?.focus();}
      else if(target.hasAttribute('data-field-bilan-submit')){askClosure();}
      else if(target.hasAttribute('data-field-bilan-cancel')){bilanConfirm=false;updateBilan();q('[data-field-bilan-submit]')?.focus({preventScroll:true});}
      else if(target.hasAttribute('data-field-bilan-confirm')){void submitBilan();}
      else if(target.hasAttribute('data-field-welcome-copy')){void copyWelcome();}
      else if(target.dataset.fieldKit){toggleKit(target.dataset.fieldKit);}
      else if(target.dataset.fieldAppel){toggleFirm(target.dataset.fieldAppel);}
      else if(target.dataset.fieldCheck){toggleArrival(Number(target.dataset.fieldCheck),tapped);}
      else if(target.dataset.fieldEtat){setEtat(Number(target.dataset.fieldLead),target.dataset.fieldEtat,tapped);}
      else if(target.dataset.fieldNote){const id=Number(target.dataset.fieldNote);noteOpen=noteOpen===id?0:id;updateCheckin();}
      else if('fieldPlaceFilter' in target.dataset){placeFilter=target.dataset.fieldPlaceFilter;updateCheckin();q('[data-field-places] [aria-pressed="true"]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});}
      else if(target.dataset.fieldConsigne){toggleConsigne(target.dataset.fieldConsigne,target.dataset.fieldScope||'programme');}
      else if(target.hasAttribute('data-field-retry')){void sync.flush();void reload(false);titleFocus();}
      else if(target.hasAttribute('data-field-seen')){sync.acknowledge(editionId);const cached=sync.cached(editionId);if(cached){signature=JSON.stringify(cached.packet)+JSON.stringify(cached.changes);paint(cached,false);}}
      else if(target.dataset.fieldDismiss){try{sync.dismiss(target.dataset.fieldDismiss);}catch(error){notice(error.message);}if(view==='cash'){updateCash();return;}const cached=sync.cached(editionId);if(cached)paint(cached,false);}
    },{signal:events.signal});
    host.addEventListener('input',event=>{
      const target=event.target;
      if(target.matches?.('[data-field-search]')){checkQuery=target.value;updateCheckin();}
      else if(target.matches?.('[data-field-cash-search]')){cashQuery=target.value;updatePayments();}
      else if(target.matches?.('[data-field-pick-search]')){activityQuery=target.value;updatePick();}
      else if(target.matches?.('[data-field-person-search]')){personQuery=target.value;updatePerson();}
      else if(target.matches?.('[data-field-new]')){const draft=newActivity[target.dataset.fieldNew];if(draft&&['name','prix','achat'].includes(target.dataset.fieldNewPart)){draft[target.dataset.fieldNewPart]=target.value;if(draft.invalid===target.dataset.fieldNewPart){draft.invalid='';target.removeAttribute('aria-invalid');}}}
      else if(target.matches?.('[data-field-closure-amount],[data-field-closure-comment]')){
        // The closure keeps what is typed per provider line (#1063), so a sync repaints it as it is.
        const amount='fieldClosureAmount' in target.dataset,key=amount?target.dataset.fieldClosureAmount:target.dataset.fieldClosureComment,row=closureLines(packetNow()).find(item=>item.key===key);
        if(row){closureDraft.set(key,{...row.draft,[amount?'montant':'commentaire']:target.value});target.removeAttribute('aria-invalid');}
      }
      else if(target.matches?.('[data-field-closure-note]'))closureNote=target.value;
      else if(target.name==='raison'&&cancelling)cancelling.reason=target.value;
      else if(target.matches?.('[data-field-give-part]')&&cashStep){cashStep[target.dataset.fieldGivePart]=target.value;target.removeAttribute('aria-invalid');}
      else if(target.matches?.('[data-field-handover-select]')&&treasuryStep)treasuryStep.person=target.value;
    },{signal:events.signal});
    host.addEventListener('submit',event=>{
      const form=event.target;
      if(form.matches?.('[data-field-cash]')){event.preventDefault();submitCash(form);}
      else if(form.matches?.('[data-field-cancel-form]')){event.preventDefault();submitCancel(form);}
      else if(form.matches?.('[data-field-activity]')){event.preventDefault();submitActivity(form);}
      else if(form.matches?.('[data-field-expense]')){event.preventDefault();submitExpense(form);}
      else if(form.matches?.('[data-field-person-form]')){event.preventDefault();submitPerson(form);}
      else if(form.matches?.('[data-field-give]')){event.preventDefault();submitGive(form);}
      else if(form.matches?.('[data-field-handover]')){event.preventDefault();handOver(form);}
    },{signal:events.signal});
    host.addEventListener('change',event=>{
      const target=event.target;
      if(target.matches?.('[data-field-pick]')){const id=Number(target.value);if(target.checked)picked.add(id);else picked.delete(id);pickCounts();}
      else if(target.matches?.('[data-field-option]')){const picks=optionPicks[target.dataset.fieldOption];if(picks){if(target.checked)picks.add(target.value);else picks.delete(target.value);personError='';updateActivities();}}
      else if(target.matches?.('[data-field-place-select]'))changePlace(Number(target.dataset.fieldPlaceSelect),target.value);
      else if(target.matches?.('[data-field-cash] [name="mode"]')){const wrap=q('[data-field-account]');if(wrap){wrap.hidden=target.value!=='virement';if(target.value==='virement')wrap.querySelector('select')?.focus();}}
      else if(target.matches?.('[data-field-receipt]'))pickReceipt(target.files?.[0]||null);
      else if(target.matches?.('[data-field-give-part]')&&cashStep){cashStep[target.dataset.fieldGivePart]=target.value;target.removeAttribute('aria-invalid');}
      else if(target.matches?.('[data-field-handover-select]')&&treasuryStep){treasuryStep.person=target.value;target.removeAttribute('aria-invalid');}
      else if(target.matches?.('[data-field-receipt-later]')){
        // « Ajouter le reçu » on an expense already noted.
        const file=target.files?.[0],id=receiptFor;target.value='';receiptFor='';
        if(file&&id&&expenseRows(packetNow()).some(row=>row.id===id&&!row.annule)){void queueReceipt(id,file);updateExpenses();toast('Reçu ajouté : il part dès que la dépense est envoyée.',{glyph:'camera'});}
      }
    },{signal:events.signal});
    host.addEventListener('keydown',event=>{
      const target=event.target;
      if(event.key==='Escape'){
        if(scanner){event.preventDefault();closeScanner();return;}
        // Escape closes a traveller's options, then a list of activities, and gives the focus back.
        if(swipeOpen&&target.closest?.('[data-field-row="'+swipeOpen+'"]')){const id=swipeOpen;swipeOpen=0;setSwipe(id,false);q('[data-field-check="'+id+'"]')?.focus({preventScroll:true});return;}
        const panel=target.closest?.('.field-dropdown-panel');
        if(panel){const scope=panel.id.replace('field-picker-','');if(pickerOpen[scope]){pickerOpen[scope]=false;updateActivities();q('[data-field-picker="'+scope+'"]')?.focus({preventScroll:true});}}
        return;
      }
      if(event.key!=='Enter')return;
      // « Autre activité »: Enter moves to the next price, then adds it.
      if(target.matches?.('[data-field-new]')){event.preventDefault();const next={name:'prix',prix:'achat'}[target.dataset.fieldNewPart];if(next)q('[data-field-new="'+target.dataset.fieldNew+'"][data-field-new-part="'+next+'"]')?.focus();else addCustom(target.dataset.fieldNew);return;}
      // A search inside a form filters; it does not send the form.
      if(target.matches?.('[data-field-pick-search]')){event.preventDefault();return;}
      // Enter in the expense form moves on instead of sending a half-filled entry.
      if(!target.closest?.('[data-field-expense]')||!['libelle','montant'].includes(target.name))return;
      event.preventDefault();
      if(target.name==='libelle')target.form.elements.montant.focus();else target.blur();
    },{signal:events.signal});
    // Keyboard and screen reader users reach a traveller's options after the row: focusing one opens them.
    host.addEventListener('focusin',event=>{
      const actions=event.target.closest?.('.field-swipe-actions'),id=actions?Number(actions.closest('[data-field-row]')?.dataset.fieldRow)||0:0;
      if(id&&swipeOpen!==id){if(swipeOpen)setSwipe(swipeOpen,false);swipeOpen=id;setSwipe(id,true);}
      else if(!id&&swipeOpen&&!event.target.closest?.('[data-field-row="'+swipeOpen+'"]')){setSwipe(swipeOpen,false);swipeOpen=0;}
      if(event.target.closest?.('[data-field-toast]'))holdToast(true);
    },{signal:events.signal});
    host.addEventListener('focusout',event=>{if(event.target.closest?.('[data-field-toast]')&&!event.relatedTarget?.closest?.('[data-field-toast]'))setTimeout(()=>holdToast(false));},{signal:events.signal});
    const toastNode=q('[data-field-toast]');
    toastNode.addEventListener('pointerenter',()=>holdToast(true),{signal:events.signal});toastNode.addEventListener('pointerleave',()=>holdToast(false),{signal:events.signal});
    // ── Gestures (2026-12-08): a traveller swiped to the left shows their options; the page swiped sideways goes to the next tab. ──
    host.addEventListener('pointerdown',event=>{
      drag=null;
      if(!tripView()||event.pointerType==='mouse'&&event.button!==0)return;
      if(event.target.closest?.('input,select,textarea,label.field-swipe-action,.field-swipe-actions,.field-place-tabs,.field-tabs,.field-bar,.field-toast,.field-fab'))return;
      const line=event.target.closest?.('[data-field-swipe]');
      // The page follows a finger only, on a tab: a mouse drags a traveller's row, never the page.
      if(!line&&(event.pointerType!=='touch'||!TAB_OF[view]||view==='client'))return;
      const id=line?Number(line.dataset.fieldSwipe):0;
      drag={id,x:event.clientX,y:event.clientY,at:Date.now(),axis:'',dx:0,base:id&&swipeOpen===id?-swipeWidth(line):0,pointer:event.pointerId};
    },{signal:events.signal});
    host.addEventListener('pointermove',event=>{
      if(!drag)return;
      const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
      if(!drag.axis){if(Math.abs(dx)<8&&Math.abs(dy)<8)return;drag.axis=Math.abs(dx)>Math.abs(dy)?'x':'y';if(drag.axis==='y'){drag=null;return;}try{event.target.setPointerCapture?.(drag.pointer);}catch{}}
      drag.dx=dx;
      if(drag.id){const line=q('[data-field-swipe="'+drag.id+'"]');if(!line)return;line.parentElement.classList.add('is-dragging');line.style.transform='translateX('+Math.min(0,Math.max(-swipeWidth(line)-24,drag.base+dx))+'px)';}
      else if(!calm())body.style.transform='translateX('+Math.round(dx*.25)+'px)';
    },{signal:events.signal});
    const endDrag=event=>{
      if(!drag)return;const current=drag;drag=null;
      if(current.axis!=='x')return;
      // The click that follows a swipe is not a tap.
      swipeQuiet=Date.now()+350;
      const cancelled=event.type==='pointercancel';
      if(current.id){
        const line=q('[data-field-swipe="'+current.id+'"]'),open=!cancelled&&!!line&&current.base+current.dx<-swipeWidth(line)/2;
        if(swipeOpen&&swipeOpen!==current.id)setSwipe(swipeOpen,false);
        swipeOpen=open?current.id:0;setSwipe(current.id,open);return;
      }
      const shown=tabsShown(),index=shown.findIndex(([key])=>key===TAB_OF[view]),next=index>=0?shown[index+(current.dx<0?1:-1)]:null;
      if(!cancelled&&next&&Math.abs(current.dx)>=70&&Date.now()-current.at<900){activityFrom=0;void show(editionId,{vue:VUES[next[0]],focus:false});}
      else slideIn(0);
    };
    host.addEventListener('pointerup',endDrag,{signal:events.signal});host.addEventListener('pointercancel',endDrag,{signal:events.signal});
    // A receipt photo lives in this page only: leaving before it is sent would lose it.
    window.addEventListener('beforeunload',event=>{if(sync.receipts().some(row=>row.state==='waiting')||preparing.size){event.preventDefault();event.returnValue='';}},{signal:events.signal});
    // The camera is free again as soon as the app leaves the screen.
    document.addEventListener('visibilitychange',()=>{if(document.hidden)closeScanner();else startEtats();},{signal:events.signal});
    const route=()=>{const url=new URL(location.href);return {id:Number(url.searchParams.get('edition_id'))||0,vue:url.searchParams.get('vue')||'',client:Number(url.searchParams.get('voyageur'))||0};};
    window.addEventListener('popstate',()=>{const {id,vue,client}=route();void show(id,{push:false,vue,client});},{signal:events.signal});
    unsubscribe=sync.subscribe(state=>{
      syncStatus(state);
      if(destroyed)return;
      // A cash step reached the server (#1374): balances and the trip's treasury come from it.
      const cashSent=!!state.synced?.includes(0);
      if(view==='cash'){updateCash();if(cashSent)void loadCash(true);return;}
      if(view==='list'){if(cashSent)void refreshCash();else keep(q('[data-field-cash-entry]'),cashEntry());return;}
      if(!tripView())return;
      if(view==='checkin')updateCheckin();
      else if(view==='payments')updatePayments();
      else if(view==='client')updateClient();
      else if(view==='activities')updateActivities();
      else if(view==='expenses')updateExpenses();
      else if(view==='preparation')updatePreparation();
      else if(view==='bilan')updateBilan();
      closeButton();
      if(state.synced?.includes(editionId)||cashSent)void loadTrip(true);
      else if(view==='trip'){const node=q('[data-field-outbox]');if(node)node.innerHTML=outboxBlock(editionId);}
    });
    const initial=Number(config.route?.query?.edition_id)||0;
    // A ticket's link (#1283) points once: the address loses `billet` before anything else, so a reload does not point again.
    const start=new URL(location.href),billet=start.searchParams.get('billet');
    if(billet!==null){start.searchParams.delete('billet');browser.replaceState?.(browser.state??null,'',start.href);}
    const shown=show(initial,{push:false,vue:route().vue,client:initial?route().client:0,focus:false});
    const ready=billet===null?shown:shown.then(()=>openTicket(billet));
    return {
      ready,
      dirty:()=>preparing.size>0||sync.receipts().some(row=>row.state==='waiting'),
      async heartbeat(){
        if(destroyed||document.hidden||Date.now()-lastHeartbeat<REFRESH_EVERY)return;lastHeartbeat=Date.now();await reload(true);
        // The step under way moves with the clock, not only with new data (#832).
        const packet=view==='trip'?sync.cached(editionId)?.packet:null,now=packet&&stepNow(packet.programme||[],packet.edition,new Date());
        if(packet&&(now?now.index+now.state:'')!==shownStep)refreshTrip();
      },
      destroy(){closeScanner();clearInterval(etatTimer);destroyed=true;document.documentElement.classList.remove('field-mode');events.abort();read?.abort();clearTimeout(toastTimer);clearReceipt();unsubscribe();if(!provided)sync.destroy();host.classList.remove('field-page');host.replaceChildren();}
    };
  }
  window.TriplanNextFieldApp={mount};
})();
