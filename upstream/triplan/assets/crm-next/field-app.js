/* « Terrain » (#830): the accompagnateur's trips on a phone, from the field API through
   field-sync.js. Money stays server-computed. Departure check-ins (#831), programme consignes
   (#832), cash collected from clients (#833), the activities they do (#834), the trip's expenses
   with their receipts (#835) and the calls before the trip (#836) go through the outbox. The trip's
   bilan is the server's; it is submitted to the office online, once every entry is sent (#837). */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const STATUS={preparation:'Préparation',terrain:'Sur le terrain',soumis:'Soumis au bureau',valide:'Validé',cloture:'Clôturé'};
  const ROLES={transport:'Transport',hebergement:'Hébergement',guide:'Guide',activite:'Activité',restaurant:'Restauration',chauffeur:'Chauffeur',autre:'Autre'};
  const ROOMS={double:'Double',triple:'Triple',twin:'Twin',suite:'Suite',double_single:'Double à usage single',autre:'Autre'};
  const REASONS={edition_cloturee:'voyage clôturé',acces_refuse:'accès retiré',unknown_type:'saisie inconnue',missing_uuid:'saisie invalide',voyageur_hors_voyage:'voyageur retiré du voyage',consigne_inconnue:'consigne retirée par le bureau',montant_invalide:'montant invalide',type_invalide:'type d’encaissement inconnu',mode_invalide:'mode de paiement inconnu',equipe_sans_encaissement:'pas d’encaissement pour l’équipe',raison_manquante:'raison manquante',cible_inconnue:'saisie introuvable',cible_bureau:'paiement du bureau',deja_annulee:'déjà annulée',activite_manquante:'activité sans nom',prix_invalide:'prix invalide',equipe_sans_activite:'pas d’activité pour l’équipe',categorie_invalide:'catégorie inconnue',libelle_manquant:'libellé manquant',prestataire_hors_voyage:'prestataire retiré du voyage',prestataire_invalide:'prestataire invalide'};
  const CASH_TYPES={reliquat:'Reste du voyage',acompte:'Acompte',activite:'Activité',extra:'Extra',ecom:'Paiement en ligne',virement:'Virement'};
  const CASH_MODES={espece:'Espèces',virement:'Virement',carte:'Carte',payzone:'En ligne',autre:'Autre'};
  const FIELD_TYPES=['reliquat','acompte','activite','extra'],FIELD_MODES=['espece','virement','carte','autre'];
  const CASH_FILTERS=[['owing','Reste à encaisser'],['all','Tous les clients']],CANCEL_REASONS=['Doublon','Erreur de montant','Mauvais client'];
  const ACTIVITY_REASONS=['Doublon','Erreur de prix','Mauvais client','Activité non faite'];
  /** Expense categories of shared-context 02 (#835), in display order. */
  const EXPENSE_CATEGORIES={hebergement:'Hébergement',restauration:'Restauration',transport:'Transport',pourboires:'Pourboires',activites:'Activités',autre:'Autre'};
  const EXPENSE_REASONS=['Doublon','Erreur de montant','Mauvaise catégorie','Dépense non faite'];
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
  const FILTERS=[['waiting','Pas encore arrivés'],['arrived','Arrivés'],['all','Tous']];
  const CALL_FILTERS=[['todo','À appeler'],['done','Appelés'],['all','Tous']];
  const fold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const byName=(a,b)=>String(a.nom_complet).localeCompare(String(b.nom_complet),'fr');
  const isStaff=row=>row.type==='staff';
  /** wa.me wants the international number without + or 00; a Moroccan 0X number gets 212. */
  const whatsappHref=value=>{let digits=String(value||'').replace(/\D/g,'');if(digits.startsWith('00'))digits=digits.slice(2);else if(/^0[5-7]\d{8}$/.test(digits))digits='212'+digits.slice(1);return digits.length>=10?'https://wa.me/'+digits:'';};
  const PREFETCH_DAYS=30,PREFETCH_EVERY=600000,REFRESH_EVERY=60000;
  const plural=(count,one,many)=>count+' '+(count>1?many:one);
  const money=value=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD';
  const localDay=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
  const shortDate=value=>{const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return match?match[3]+'/'+match[2]+'/'+match[1]:'—';};
  const range=(start,end)=>!end||end===start?shortDate(start):shortDate(start)+' → '+shortDate(end);
  const stamp=value=>{const date=new Date(value);return Number.isNaN(date.getTime())?'':String(date.getDate()).padStart(2,'0')+'/'+String(date.getMonth()+1).padStart(2,'0')+' à '+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');};
  const phoneHref=value=>{const digits=String(value||'').replace(/[^\d+]/g,'');return digits.length>=6?'tel:'+digits:'';};
  const webHref=value=>{try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
  const empty=(glyph,title,detail,action='')=>'<div class="empty-state field-empty"><span class="empty-symbol">'+icon(glyph)+'</span><strong>'+esc(title)+'</strong>'+(detail?'<p>'+esc(detail)+'</p>':'')+action+'</div>';
  /** En cours, à venir or terminé from the trip dates, in the device's local day. */
  function phase(trip,today){const start=String(trip.date_depart||''),end=String(trip.date_retour||start);return start&&start<=today&&today<=end?'current':start>today?'upcoming':'past';}
  /** « 08:30 », « 8h30 » or « 17h » → « 08:30 »; anything else has no time. */
  const clock=value=>{const match=/^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/.exec(String(value||''));if(!match)return '';const hour=Number(match[1]),minute=Number(match[2]||0);return hour<24&&minute<60?String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0'):'';};
  const weekday=iso=>{const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso||''));return match?new Date(+match[1],+match[2]-1,+match[3]).toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'}):'';};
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
    let destroyed=false,sync=provided,view='list',editionId=0,read=null,lastHeartbeat=0,lastPrefetch=0,signature='',unsubscribe=()=>{};
    let shownFailed=false,shownStep='';
    let checkFilter='waiting',checkQuery='',shownEntry=null,undoTimer=0;
    let cashFilter='owing',cashQuery='',clientId=0,clientFrom='trip',cancelling=null,cashPause=0,cashTimer=0;
    let activityQuery='',picked=new Set(),activityFrom=0,activityPause=0;
    let expenseCategory='',expensePause=0,receiptFile=null,receiptUrl='',receiptFor='';const preparing=new Set();
    let callFilter='todo';
    let bilanConfirm=false,bilanBusy=false,bilanError='';
    const tripView=()=>['trip','checkin','payments','client','activities','expenses','preparation','bilan'].includes(view);
    host.classList.add('personal-page','field-page');host.setAttribute('aria-label','Terrain');
    if(!settings.enabled&&!provided){
      host.innerHTML=empty('person-hiking','Module terrain désactivé','Le module terrain n’est pas activé sur ce site.');
      return {ready:Promise.resolve(),heartbeat(){},dirty:()=>false,destroy(){host.replaceChildren();}};
    }
    sync??=window.TriplanFieldSync.create({userId:config.user?.id,restUrl:settings.restUrl,restNonce:settings.restNonce,nonceUrl:settings.nonceUrl,appVersion:'web-'+String(config.assetVersion||'')});
    host.innerHTML='<div class="field-app"><header class="field-bar"><button type="button" class="icon-button field-back" data-field-back aria-label="Retour à mes voyages" hidden>'+icon('arrow-left')+'</button><div class="field-bar-title"><h2 data-field-title tabindex="-1">Mes voyages</h2><span data-field-subtitle></span></div><p class="field-sync" data-field-sync role="status" aria-live="polite"></p><button type="button" class="icon-button" data-field-refresh aria-label="Actualiser" title="Actualiser">'+icon('arrows-rotate')+'</button></header><div class="field-body" data-field-body></div></div>';
    const q=selector=>host.querySelector(selector),body=q('[data-field-body]');

    function syncStatus(state){
      const node=q('[data-field-sync]');if(!node)return;
      const waiting=state.pending?plural(state.pending,'saisie en attente','saisies en attente'):'';
      let tone='ok',glyph='circle-check',text='À jour'+(state.lastSync?' · '+stamp(state.lastSync):'');
      if(state.syncing){tone='pending';glyph='arrows-rotate';text='Envoi en cours…';}
      else if(state.session&&state.pending){tone='danger';glyph='user-lock';text='Reconnectez-vous pour envoyer '+waiting.replace(' en attente','');}
      else if(!state.online){tone='offline';glyph='wifi';text='Hors ligne'+(waiting?' · '+waiting:'');}
      else if(state.pending){tone='pending';glyph='clock';text=waiting;}
      else if(state.rejected){tone='danger';glyph='triangle-exclamation';text=plural(state.rejected,'saisie refusée','saisies refusées');}
      else if(state.error){tone='danger';glyph='triangle-exclamation';text=state.error;}
      node.dataset.tone=tone;node.innerHTML=icon(glyph)+'<span>'+esc(text)+'</span>';
    }
    function header(title,subtitle,back){q('[data-field-title]').textContent=title;q('[data-field-subtitle]').textContent=subtitle||'';q('[data-field-back]').hidden=!back;}
    function freshness(value,failed){return value&&failed?'<p class="field-freshness">'+icon('cloud-arrow-down')+' Données enregistrées sur cet appareil le '+esc(stamp(value.fetchedAt))+'.</p>':'';}

    // ── Trip list ──────────────────────────────────────────────────────────
    function tripCard(trip){
      const id=Number(trip.id),waiting=sync.pending(id).filter(row=>row.state==='pending').length,offline=!!sync.cached(id);
      return '<li><button type="button" class="card field-trip" data-field-open="'+id+'"><span class="field-trip-main"><strong>'+esc(trip.destination||'Voyage '+id)+'</strong><span>'+esc(range(trip.date_depart,trip.date_retour))+'</span></span><span class="field-trip-meta"><span>'+esc(plural(Number(trip.nb_participants||0),'voyageur','voyageurs'))+'</span><span class="badge neutral">'+esc(STATUS[trip.statut]||trip.statut||'Préparation')+'</span>'+(waiting?'<span class="badge amber">'+icon('clock')+esc(plural(waiting,'en attente','en attente'))+'</span>':'')+(offline?'<span class="field-offline-ready" title="Disponible sans réseau">'+icon('download')+'<span class="visually-hidden">Disponible sans réseau</span></span>':'')+'</span>'+icon('chevron-right')+'</button></li>';
    }
    function renderList(value,failed){
      const today=localDay(new Date()),rows=value?.rows||[],groups={current:[],upcoming:[],past:[]};
      for(const trip of rows)groups[phase(trip,today)].push(trip);
      groups.upcoming.sort((a,b)=>String(a.date_depart).localeCompare(String(b.date_depart)));groups.past.sort((a,b)=>String(b.date_depart).localeCompare(String(a.date_depart)));
      const section=(key,title,trips)=>trips.length?'<section class="field-section" aria-labelledby="field-'+key+'"><h3 id="field-'+key+'">'+esc(title)+' <span>'+trips.length+'</span></h3><ul class="field-trips">'+trips.map(tripCard).join('')+'</ul></section>':'';
      body.innerHTML=freshness(value,failed)+(rows.length?section('current','En cours',groups.current)+section('upcoming','À venir',groups.upcoming)+(groups.past.length?'<details class="field-section field-past"><summary><h3>Terminés <span>'+groups.past.length+'</span></h3></summary><ul class="field-trips">'+groups.past.map(tripCard).join('')+'</ul></details>':''):empty('route','Aucun voyage affecté','Vos voyages apparaissent ici dès que l’organisation vous affecte à une édition publiée.'));
    }
    async function prefetch(rows){
      const today=localDay(new Date()),limit=localDay(new Date(Date.now()+PREFETCH_DAYS*86400000));
      for(const trip of rows.filter(row=>{const kind=phase(row,today);return kind==='current'||kind==='upcoming'&&String(row.date_depart)<=limit;})){
        if(destroyed||view!=='list')return;
        try{await sync.packet(trip.id,events.signal);}catch{return;}
      }
      if(!destroyed&&view==='list')renderList(sync.cachedTrips(),false);
    }
    async function loadList(quiet=false){
      read?.abort();read=new AbortController();const signal=read.signal,cached=sync.cachedTrips();
      header('Mes voyages','',false);
      if(!quiet)body.innerHTML=cached?'':'<div class="field-loading" role="status" aria-label="Chargement de vos voyages">'+'<span class="skeleton-bar"></span>'.repeat(3)+'</div>';
      if(cached&&!quiet)renderList(cached,false);
      try{const value=await sync.trips(signal);if(destroyed||signal.aborted||view!=='list')return;const next=JSON.stringify(value.rows);if(!quiet||next!==signature){signature=next;renderList(value,false);}if(Date.now()-lastPrefetch>PREFETCH_EVERY){lastPrefetch=Date.now();void prefetch(value.rows);}}
      catch(error){
        if(error.name==='AbortError'||destroyed||view!=='list')return;
        if(cached)renderList(cached,true);
        else body.innerHTML=empty(error.offline?'wifi':'triangle-exclamation',error.offline?'Hors ligne':'Voyages indisponibles',error.offline?'Connectez-vous au réseau une première fois pour enregistrer vos voyages sur cet appareil.':error.message,'<button type="button" class="button" data-field-retry>Réessayer</button>');
      }
    }

    // ── Trip ───────────────────────────────────────────────────────────────
    const card=(key,title,count,content)=>'<section class="card field-card" data-field-block="'+key+'" aria-labelledby="field-block-'+key+'"><h3 id="field-block-'+key+'">'+esc(title)+(count!=null?' <span>'+count+'</span>':'')+'</h3>'+content+'</section>';
    const call=(phone,label)=>{const href=phoneHref(phone);return href?'<a class="icon-button field-call" href="'+esc(href)+'" aria-label="Appeler '+esc(label)+'" title="Appeler">'+icon('phone')+'</a>':'';};
    const maps=(url,label)=>{const href=webHref(url);return href?'<a class="icon-button" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Itinéraire : '+esc(label)+' (nouvel onglet)" title="Itinéraire">'+icon('map-location-dot')+'</a>':'';};
    const whatsapp=(phone,label)=>{const href=whatsappHref(phone);return href?'<a class="icon-button whatsapp-action" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('WhatsApp '+label)+' (nouvel onglet)" title="WhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i></a>':'';};
    function outboxBlock(id){
      const rows=sync.pending(id),waiting=rows.filter(row=>row.state==='pending').length,refused=rows.filter(row=>row.state==='rejected');
      if(!waiting&&!refused.length)return '';
      return '<section class="field-outbox" aria-label="Saisies de ce voyage">'+(waiting?'<p>'+icon('clock')+' '+esc(plural(waiting,'saisie en attente d’envoi','saisies en attente d’envoi'))+'.</p>':'')+refused.map(row=>'<p class="field-refused">'+icon('triangle-exclamation')+' Saisie refusée ('+esc(REASONS[row.reason]||row.reason||'refusée')+'), '+esc(stamp(row.recorded_at))+' <button type="button" class="text-button" data-field-dismiss="'+esc(row.uuid)+'">Retirer</button></p>').join('')+'</section>';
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
          +(current.done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'<span class="field-consigne-text">'+esc(item.texte)+(current.waiting?'<small>'+icon('clock')+' En attente d’envoi</small>':'')+'</span></button></li>';
      }).join('')+'</ul>';
    }
    function nowCard(packet,now){
      if(!now)return '';
      const rows=packet.programme||[],row=rows[now.index],next=rows[now.index+1],href=webHref(row.lien_maps);
      return card('maintenant',now.state==='next'?'Prochaine étape':'Étape en cours',null,
        '<p class="field-now-when">'+esc([row.heure,dayTitle(row.jour,row.date)].filter(Boolean).join(' · '))+'</p><p class="field-now-step">'+esc(row.etape)+'</p>'+(row.remarque?'<p class="field-now-note">'+esc(row.remarque)+'</p>':'')
        +consignes(row,consigneState(packet),closed(packet.edition),'now')
        +(href?'<a class="button full field-now-maps" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="Itinéraire : '+esc(row.etape)+' (nouvel onglet)">'+icon('map-location-dot')+' Itinéraire</a>':'')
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
    /** Paid for the trip and reste dû, as the server computed them. */
    const balance=row=>{const due=Number(row.reliquat_du||0);return '<span class="field-money">Payé '+esc(money(row.total_paye))+' · '+(due<0?'<b>Payé en trop '+esc(money(-due))+'</b>':'<b class="'+(due>0?'is-due':'')+'">Reste '+esc(money(due))+'</b>')+'</span>';};
    function travellers(rows){
      if(!rows.length)return '<p class="field-none">Aucun voyageur.</p>';
      const state=presence(rows);
      return '<ul class="field-rows">'+[...rows].sort(byName).map(row=>{
        const staff=isStaff(row),details=[row.ville_depart,row.chambre].filter(Boolean).join(' · '),arrived=state.get(Number(row.lead_id))?.arrived;
        const main='<span class="field-row-main"><strong>'+(arrived?'<span class="field-arrived" title="Arrivé au départ">'+icon('circle-check')+'<span class="visually-hidden">Arrivé au départ :</span></span> ':'')+esc(row.nom_complet)+(staff?' <span class="badge neutral">Équipe</span>':'')+'</strong>'+(details?'<span>'+esc(details)+'</span>':'')+(staff?'':balance(row))+'</span>';
        // A client opens their sheet: payments and a new encaissement (#833).
        return '<li>'+(staff?main:'<button type="button" class="field-row-open" data-field-client="'+Number(row.lead_id)+'">'+main+icon('chevron-right')+'</button>')+call(row.telephone,row.nom_complet)+'</li>';
      }).join('')+'</ul>';
    }

    // ── Departure check-in (#831) ──────────────────────────────────────────
    const closed=edition=>edition?.statut==='cloture';
    /** A traveller's check (arrived at departure, or called before the trip with `check_call`): the server's, then the entries still waiting on this device (the last one wins). */
    function presence(people,type='check_depart'){
      const state=new Map(people.map(row=>[Number(row.lead_id),{arrived:!!row[type],waiting:false}]));
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type===type){const id=Number(row.payload?.lead_id);if(state.has(id))state.set(id,{arrived:!!row.payload.value,waiting:true});}
      return state;
    }
    function tally(people,state){
      const total={clients:0,clientsIn:0,staff:0,staffIn:0};
      for(const row of people){const arrived=!!state.get(Number(row.lead_id))?.arrived;if(isStaff(row)){total.staff++;if(arrived)total.staffIn++;}else{total.clients++;if(arrived)total.clientsIn++;}}
      total.arrived=total.clientsIn+total.staffIn;total.waiting=people.length-total.arrived;return total;
    }
    function presenceCard(packet){
      const people=packet.participants||[];if(!people.length)return '';
      const total=tally(people,presence(people));
      return card('presences','Présences au départ',null,'<p class="field-presence"><strong>'+total.clientsIn+' / '+total.clients+'</strong> clients arrivés'+(total.staff?' · '+total.staffIn+' / '+total.staff+' équipe':'')+'</p>'
        +'<p class="field-presence-left'+(total.waiting?'':' is-done')+'">'+(total.waiting?esc('Pas encore arrivés : '+total.waiting):icon('circle-check')+' Tout le monde est arrivé.')+'</p>'
        +'<button type="button" class="button primary full" data-field-checkin-open>'+icon('clipboard-check')+' '+(closed(packet.edition)?'Voir les présences':'Pointer les arrivées')+'</button>');
    }
    function checkRow(row,state,locked){
      const id=Number(row.lead_id),mark=state.get(id)||{},arrived=!!mark.arrived,name=row.nom_complet||'Voyageur';
      return '<li class="field-check-row'+(arrived?' is-arrived':'')+'"><button type="button" class="field-check" data-field-check="'+id+'" aria-pressed="'+arrived+'" aria-label="'+esc('Arrivée de '+name)+'"'+(locked?' disabled':'')+'>'+(arrived?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(name)+(isStaff(row)?' <span class="badge neutral">Équipe</span>':'')+'</strong>'+(mark.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +call(row.telephone,name)+whatsapp(row.telephone,name)+'</li>';
    }
    /** Clients by departure point (the bus stops), then the team; search covers name, phone and point. */
    function checkGroups(people,state,locked){
      const query=fold(checkQuery.trim()),digits=checkQuery.replace(/\D/g,'');
      const rows=people.filter(row=>{
        const arrived=!!state.get(Number(row.lead_id))?.arrived;
        if(checkFilter!=='all'&&(checkFilter==='arrived')!==arrived)return false;
        return !query||fold(row.nom_complet).includes(query)||fold(row.ville_depart).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits);
      });
      if(!rows.length){
        if(query)return empty('magnifying-glass','Aucun voyageur trouvé','Aucun résultat pour « '+checkQuery.trim()+' ».');
        return checkFilter==='waiting'?empty('circle-check','Tout le monde est arrivé',''):empty('user-clock','Personne n’est encore arrivé','');
      }
      const TEAM='\u0002',NONE='\u0001',groups=new Map();
      for(const row of rows){const key=isStaff(row)?TEAM:String(row.ville_depart||'').trim()||NONE;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
      const keys=[...groups.keys()].sort((a,b)=>(a===TEAM)-(b===TEAM)||(a===NONE)-(b===NONE)||a.localeCompare(b,'fr'));
      return keys.map((key,index)=>{
        const list=groups.get(key).sort(byName),label=key===TEAM?'Équipe':key===NONE?'Point de départ non renseigné':key;
        return '<section class="field-check-group" aria-labelledby="field-check-'+index+'"><h3 id="field-check-'+index+'">'+icon(key===TEAM?'user-tie':'location-dot')+' '+esc(label)+' <span>'+list.length+'</span></h3><ul class="field-rows">'+list.map(row=>checkRow(row,state,locked)).join('')+'</ul></section>';
      }).join('');
    }
    function renderCheckin(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Présences au départ',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(!q('[data-field-checkin]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-checkin aria-label="Pointage des arrivées"><div class="field-checkin-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un voyageur</span><input type="search" data-field-search placeholder="Nom, téléphone ou point de départ" autocomplete="off" enterkeyhint="search"></label>'
          +'<div class="field-filters" role="group" aria-label="Voyageurs affichés">'+FILTERS.map(([key,label])=>'<button type="button" class="chip" data-field-filter="'+key+'" aria-pressed="false">'+esc(label)+' <span data-field-count></span></button>').join('')+'</div></div>'
          +'<p class="field-locked" data-field-locked hidden>'+icon('lock')+' Voyage clôturé : le pointage est fermé.</p><div class="field-check-list" data-field-checkin-list></div></section><div class="field-undo" data-field-undo-bar role="status" aria-live="polite" hidden></div>';
        q('[data-field-search]').value=checkQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updateCheckin();
    }
    /** Updates counts and rows in place, so the search field and the focused row keep their focus. */
    function updateCheckin(){
      const list=q('[data-field-checkin-list]');if(!list)return;
      const packet=packetNow(),people=packet.participants||[],state=presence(people),total=tally(people,state),locked=closed(packet.edition),counts={waiting:total.waiting,arrived:total.arrived,all:people.length};
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);q('[data-field-locked]').hidden=!locked;
      for(const chip of host.querySelectorAll('[data-field-filter]')){chip.setAttribute('aria-pressed',String(chip.dataset.fieldFilter===checkFilter));chip.querySelector('[data-field-count]').textContent=counts[chip.dataset.fieldFilter];}
      const focused=list.contains(document.activeElement)?document.activeElement.dataset.fieldCheck:'';
      list.innerHTML=people.length?checkGroups(people,state,locked):empty('users','Aucun voyageur','');
      if(focused)q('[data-field-check="'+focused+'"]')?.focus({preventScroll:true});
    }
    function toggleArrival(id){
      const packet=packetNow(),people=packet.participants||[],person=people.find(row=>Number(row.lead_id)===id);
      if(!person||closed(packet.edition))return;
      const before=[...host.querySelectorAll('[data-field-check]')],index=before.findIndex(button=>Number(button.dataset.fieldCheck)===id),arrived=!presence(people).get(id)?.arrived;
      try{sync.record(editionId,'check_depart',{lead_id:id,value:arrived});}catch(error){notice(error.message);return;}
      updateCheckin();
      // The row may leave the current filter: focus moves to the row that took its place.
      const after=[...host.querySelectorAll('[data-field-check]')];
      (q('[data-field-check="'+id+'"]')||after[Math.min(Math.max(index,0),after.length-1)]||q('[data-field-search]'))?.focus({preventScroll:true});
      offerUndo(id,arrived,person.nom_complet||'Voyageur');
    }
    function offerUndo(id,arrived,name,type='check_depart'){
      const bar=q('[data-field-undo-bar]');if(!bar)return;clearTimeout(undoTimer);
      const text=type==='check_call'?(arrived?'Appel noté : ':'Appel retiré : '):(arrived?'Arrivée notée : ':'Arrivée retirée : ');
      bar.innerHTML='<span>'+icon(arrived?'circle-check':'rotate-left')+' '+esc(text+name)+'</span><button type="button" class="text-button" data-field-undo="'+id+'" data-field-undo-type="'+type+'" data-field-value="'+(arrived?'0':'1')+'">Annuler</button>';
      bar.hidden=false;undoTimer=setTimeout(()=>{bar.hidden=true;bar.replaceChildren();},6000);
    }
    const linePrice=(row,label='')=>Number(row.prix_negocie)>0?'<span class="field-money">'+esc(label+money(row.prix_negocie)+(row.unite_prix?' '+row.unite_prix:''))+'</span>':'';
    /** What is left to pay the driver on a transport line, as the server computed it from what the office already paid (#511). */
    function driverDue(row){
      if(row.role!=='transport'||row.reste_a_payer==null)return '';
      const left=Number(row.reste_a_payer),paid=Number(row.deja_paye||0);
      if(left>0)return '<span class="field-money"><b class="is-due">'+esc('Reste à payer au chauffeur : '+money(left))+'</b>'+(paid>0?esc(' · déjà payé '+money(paid)):'')+'</span>';
      return paid>0?'<span class="field-money"><b class="is-settled">'+icon('circle-check')+' Déjà réglé</b></span>':'';
    }
    function providers(rows){
      if(!rows.length)return '<p class="field-none">Aucun prestataire engagé.</p>';
      return '<ul class="field-rows">'+rows.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.nom)+'</strong><span>'+esc([ROLES[row.role]||row.role,row.contact].filter(Boolean).join(' · '))+'</span>'+linePrice(row)+driverDue(row)+'</span>'+maps(row.lien_maps,row.nom)+call(row.telephone,row.nom)+'</li>').join('')+'</ul>';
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
      for(const row of sync.pending(editionId))if(row.state==='pending'&&row.type==='check_appel'){const firm=firms.get(String(row.payload?.role)+':'+Number(row.payload?.prestataire_id));if(firm){firm.done=!!row.payload.value;firm.waiting=true;}}
      return [...firms.values()];
    }
    function prepCard(packet){
      const clients=clientsOf(packet),firms=providerCalls(packet);if(!clients.length&&!firms.length)return '';
      const state=presence(clients,'check_call'),done=clients.filter(row=>state.get(Number(row.lead_id))?.arrived).length,firmsDone=firms.filter(firm=>firm.done).length,left=clients.length-done+firms.length-firmsDone;
      return card('preparation','Appels avant le départ',null,'<p class="field-presence"><strong>'+done+' / '+clients.length+'</strong> clients appelés'+(firms.length?' · '+firmsDone+' / '+firms.length+' prestataires':'')+'</p>'
        +'<p class="field-presence-left'+(left?'':' is-done')+'">'+(left?esc('Reste à appeler : '+left):icon('circle-check')+' Tout le monde a été appelé.')+'</p>'
        +'<button type="button" class="button primary full" data-field-prep-open>'+icon('phone')+' '+(left&&!closed(packet.edition)?'Appeler clients et prestataires':'Voir les appels')+'</button>');
    }
    function renderPreparation(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Appels avant le départ',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(!q('[data-field-prep]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-prep aria-label="Appels avant le départ"><p class="field-locked" data-field-prep-locked hidden>'+icon('lock')+' Voyage clôturé : les appels sont fermés.</p>'
          +'<section class="field-check-group" aria-labelledby="field-prep-providers"><h3 id="field-prep-providers" tabindex="-1">'+icon('handshake')+' Prestataires <span data-field-appel-count></span></h3><div data-field-appel-list></div></section>'
          +'<section class="field-check-group" aria-labelledby="field-prep-clients"><h3 id="field-prep-clients" tabindex="-1">'+icon('users')+' Clients <span data-field-call-count></span></h3>'
          +'<div class="field-filters" role="group" aria-label="Clients affichés">'+CALL_FILTERS.map(([key,label])=>'<button type="button" class="chip" data-field-call-filter="'+key+'" aria-pressed="false">'+esc(label)+' <span data-field-count></span></button>').join('')+'</div><div data-field-call-list></div></section>'
          +'</section><div class="field-undo" data-field-undo-bar role="status" aria-live="polite" hidden></div>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updatePreparation();
    }
    function callRow(row,state,locked){
      const id=Number(row.lead_id),mark=state.get(id)||{},done=!!mark.arrived,name=row.nom_complet||'Client',details=[row.telephone,row.ville_depart].filter(Boolean).join(' · ');
      return '<li class="field-check-row"><button type="button" class="field-check" data-field-call="'+id+'" aria-pressed="'+done+'" aria-label="'+esc('Client appelé : '+name)+'"'+(locked?' disabled':'')+'>'+(done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(name)+'</strong><span>'+esc(details||'Pas de téléphone')+'</span>'+(mark.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +call(row.telephone,name)+whatsapp(row.telephone,name)+'</li>';
    }
    function firmRow(firm,locked){
      const several=firm.lines.length>1;
      return '<li class="field-check-row"><button type="button" class="field-check" data-field-appel="'+esc(firm.key)+'" aria-pressed="'+firm.done+'" aria-label="'+esc('Prestataire appelé : '+firm.nom)+'"'+(firm.id&&!locked?'':' disabled')+'>'+(firm.done?icon('circle-check'):'<span class="field-check-ring" aria-hidden="true"></span>')+'</button>'
        +'<span class="field-row-main"><strong>'+esc(firm.nom)+'</strong><span>'+esc([ROLES[firm.role]||firm.role,firm.contact].filter(Boolean).join(' · '))+'</span>'
        +firm.lines.map((row,index)=>linePrice(row,several?'Ligne '+(index+1)+' : ':'')+driverDue(row)).join('')
        +(firm.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +maps(firm.lien_maps,firm.nom)+call(firm.telephone,firm.nom)+'</li>';
    }
    /** Updates counts and rows in place, so the focused row keeps its focus. */
    function updatePreparation(){
      const list=q('[data-field-call-list]');if(!list)return;
      const packet=packetNow(),clients=clientsOf(packet),state=presence(clients,'check_call'),firms=providerCalls(packet),locked=closed(packet.edition);
      const done=clients.filter(row=>state.get(Number(row.lead_id))?.arrived).length,counts={todo:clients.length-done,done,all:clients.length};
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);q('[data-field-prep-locked]').hidden=!locked;
      for(const chip of host.querySelectorAll('[data-field-call-filter]')){chip.setAttribute('aria-pressed',String(chip.dataset.fieldCallFilter===callFilter));chip.querySelector('[data-field-count]').textContent=counts[chip.dataset.fieldCallFilter];}
      q('[data-field-call-count]').textContent=done+' / '+clients.length;
      q('[data-field-appel-count]').textContent=firms.filter(firm=>firm.done).length+' / '+firms.length;
      const active=host.contains(document.activeElement)?document.activeElement.dataset:{},focused=active.fieldCall?'[data-field-call="'+active.fieldCall+'"]':active.fieldAppel?'[data-field-appel="'+active.fieldAppel+'"]':'';
      const rows=clients.filter(row=>callFilter==='all'||(callFilter==='done')===!!state.get(Number(row.lead_id))?.arrived).sort(byName);
      list.innerHTML=rows.length?'<ul class="field-rows">'+rows.map(row=>callRow(row,state,locked)).join('')+'</ul>':'<p class="field-none">'+(!clients.length?'Aucun client.':callFilter==='todo'?icon('circle-check')+' Tous les clients ont été appelés.':'Aucun client appelé pour l’instant.')+'</p>';
      q('[data-field-appel-list]').innerHTML=firms.length?'<ul class="field-rows">'+firms.map(firm=>firmRow(firm,locked)).join('')+'</ul>':'<p class="field-none">Aucun prestataire engagé.</p>';
      if(focused)q(focused)?.focus({preventScroll:true});
    }
    function toggleCall(id){
      const packet=packetNow(),clients=clientsOf(packet),person=clients.find(row=>Number(row.lead_id)===id);
      if(!person||closed(packet.edition))return;
      const before=[...host.querySelectorAll('[data-field-call]')],index=before.findIndex(button=>Number(button.dataset.fieldCall)===id),done=!presence(clients,'check_call').get(id)?.arrived;
      try{sync.record(editionId,'check_call',{lead_id:id,value:done});}catch(error){notice(error.message);return;}
      updatePreparation();
      // The row may leave the current filter: focus moves to the row that took its place.
      const after=[...host.querySelectorAll('[data-field-call]')];
      (q('[data-field-call="'+id+'"]')||after[Math.min(Math.max(index,0),after.length-1)]||q('#field-prep-clients'))?.focus({preventScroll:true});
      offerUndo(id,done,person.nom_complet||'Client','check_call');
    }
    function toggleFirm(key){
      const packet=packetNow(),firm=providerCalls(packet).find(row=>row.key===key);
      if(!firm?.id||closed(packet.edition))return;
      try{sync.record(editionId,'check_appel',{prestataire_id:firm.id,role:firm.role,value:!firm.done});}catch(error){notice(error.message);return;}
      updatePreparation();q('[data-field-appel="'+key+'"]')?.focus({preventScroll:true});
    }
    // ── Bilan and submission to the office (#837) ─────────────────────────
    const SENT={soumis:'Soumis au bureau',valide:'Validé par le bureau',cloture:'Voyage clôturé'};
    const decided=edition=>['valide','cloture'].includes(edition?.statut);
    const signed=value=>{const amount=Number(value||0);return (amount>0?'+':amount<0?'−':'')+money(Math.abs(amount));};
    /** Where the bilan stands: submitted, validated or closed by the office, with when. */
    function bilanState(edition,bilan){
      const statut=edition?.statut,at=stamp(statut==='soumis'?bilan?.soumis_at:bilan?.decide_at);
      if(SENT[statut])return '<p class="field-presence-left is-done">'+icon(statut==='cloture'?'lock':statut==='valide'?'circle-check':'paper-plane')+' '+esc(SENT[statut]+(at?' le '+at:''))+'</p>';
      return '<p class="field-presence-left">'+icon('paper-plane')+' Pas encore soumis au bureau.</p>';
    }
    function bilanCard(packet){
      const bilan=packet.bilan;if(!bilan)return '';
      return card('bilan','Bilan du voyage',null,'<p class="field-presence field-cash-count"><strong>'+esc(money(bilan.entrees))+'</strong> encaissés · <strong>'+esc(money(bilan.depenses))+'</strong> dépensés</p>'+bilanState(packet.edition,bilan)
        +'<button type="button" class="button primary full" data-field-bilan-open>'+icon('file-invoice-dollar')+' '+(decided(packet.edition)?'Voir le bilan':'Voir et soumettre le bilan')+'</button>');
    }
    function renderBilan(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Bilan du voyage',(edition.destination||'Voyage')+' · '+range(edition.date_depart,edition.date_retour),true);
      if(!q('[data-field-bilan]')){
        const section=(key,title,extra='')=>'<section class="card field-card" aria-labelledby="field-bilan-'+key+'" data-field-bilan-part="'+key+'"><h3 id="field-bilan-'+key+'"'+(key==='send'?' tabindex="-1"':'')+'>'+title+extra+'</h3><div data-field-bilan-'+key+'></div></section>';
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-bilan>'
          +section('totals','Totaux')+section('kinds','Dépenses par catégorie')+section('owing','Reste à encaisser',' <span data-field-bilan-count></span>')+section('send','Soumission au bureau')
          +'<p class="field-cash-error" data-field-bilan-error role="alert" hidden></p><p class="field-presence-left is-done" data-field-bilan-status role="status" aria-live="polite"></p></div>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updateBilan();
    }
    /** Updates the bilan in place: a sync keeps the focused button and the confirmation open. */
    function updateBilan(){
      const send=q('[data-field-bilan-send]');if(!send)return;
      const packet=packetNow(),edition=packet.edition||{},bilan=packet.bilan,rows=sync.pending(editionId),online=sync.state().online;
      const waiting=rows.filter(row=>row.state==='pending').length,refused=rows.filter(row=>row.state==='rejected').length,receipts=sync.receipts(editionId).filter(row=>row.state==='waiting').length;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      for(const part of host.querySelectorAll('[data-field-bilan-part="kinds"],[data-field-bilan-part="owing"]'))part.hidden=!bilan;
      if(!bilan){q('[data-field-bilan-totals]').innerHTML='<p class="field-none">Bilan pas encore chargé : actualisez ce voyage avec du réseau.</p>';send.innerHTML='';return;}
      q('[data-field-bilan-totals]').innerHTML='<dl class="workspace-facts field-cash-facts"><div><dt>Entrées</dt><dd>'+esc(money(bilan.entrees))+'</dd></div><div><dt>Dépenses</dt><dd>'+esc(money(bilan.depenses))+'</dd></div>'
        +'<div><dt>Différence</dt><dd'+(Number(bilan.difference)<0?' class="is-due"':'')+'>'+esc(signed(bilan.difference))+'</dd></div><div><dt>Reste à encaisser</dt><dd'+(Number(bilan.reste_a_encaisser)>0?' class="is-due"':'')+'>'+esc(money(bilan.reste_a_encaisser))+'</dd></div></dl>'
        +(waiting?'<p class="field-cash-wait">'+icon('clock')+' '+esc(waiting>1?waiting+' saisies ne sont pas encore comptées : elles attendent l’envoi.':'1 saisie n’est pas encore comptée : elle attend l’envoi.')+'</p>':'');
      const kinds=bilan.categories||[],owing=bilan.clients||[];
      q('[data-field-bilan-kinds]').innerHTML=kinds.length?'<ul class="field-rows">'+kinds.map(row=>'<li><span class="field-row-main"><strong>'+esc(row.libelle||EXPENSE_CATEGORIES[row.categorie]||'Autre')+'</strong><span>'+esc(plural(Number(row.nombre||0),'dépense','dépenses'))+'</span></span><span class="field-bilan-amount">'+esc(money(row.montant))+'</span></li>').join('')+'</ul>':'<p class="field-none">Aucune dépense notée.</p>';
      q('[data-field-bilan-count]').textContent=owing.length?String(owing.length):'';
      const active=host.contains(document.activeElement)?document.activeElement:null,client=active?.dataset.fieldClient||'',control=['fieldBilanSubmit','fieldBilanConfirm','fieldBilanCancel'].find(key=>active&&key in active.dataset)||'';
      q('[data-field-bilan-owing]').innerHTML=owing.length?'<ul class="field-rows">'+owing.map(row=>'<li><button type="button" class="field-row-open" data-field-client="'+Number(row.lead_id)+'"><span class="field-row-main"><strong>'+esc(row.nom)+'</strong><span class="field-money"><b class="is-due">Reste '+esc(money(row.reste_du))+'</b></span></span>'+icon('chevron-right')+'</button></li>').join('')+'</ul>':'<p class="field-presence-left is-done">'+icon('circle-check')+' Tous les clients ont payé le voyage.</p>';
      // Submitting needs the network and every entry of the trip on the server; the office's decision ends it.
      const blocked=decided(edition)?'decided':!online?'offline':waiting||receipts?'waiting':'',alerts=[];
      if(!decided(edition)){
        if(waiting)alerts.push(plural(waiting,'saisie attend','saisies attendent')+' l’envoi.');
        if(receipts)alerts.push(plural(receipts,'reçu attend','reçus attendent')+' l’envoi.');
        if(refused)alerts.push(plural(refused,'saisie refusée','saisies refusées')+' : voyez le voyage.');
        if((bilan.alertes||[]).includes('charges_vides'))alerts.push('Aucune dépense notée.');
        if(Number(bilan.clients_a_encaisser)>0)alerts.push(plural(Number(bilan.clients_a_encaisser),'client doit','clients doivent')+' encore '+money(bilan.reste_a_encaisser)+'.');
      }
      const why={decided:edition.statut==='cloture'?'Voyage clôturé : le bilan ne change plus.':'Le bureau a validé ce bilan.',offline:'Hors ligne : la soumission demande le réseau.',waiting:'Attendez l’envoi des saisies pour soumettre.'}[blocked]||'';
      if(blocked)bilanConfirm=false;
      const action=blocked==='decided'?''
        :bilanConfirm?'<div class="field-bilan-confirm" role="group" aria-labelledby="field-bilan-ask"><p id="field-bilan-ask"><strong>Soumettre ce bilan au bureau ?</strong> L’organisation est prévenue et vérifie les totaux.</p>'
          +'<button type="button" class="button primary full" data-field-bilan-confirm'+(bilanBusy?' disabled':'')+'>'+icon('paper-plane')+' '+(bilanBusy?'Envoi…':'Confirmer la soumission')+'</button><button type="button" class="button full" data-field-bilan-cancel'+(bilanBusy?' disabled':'')+'>Annuler</button></div>'
        :'<button type="button" class="button primary full" data-field-bilan-submit'+(blocked?' disabled aria-describedby="field-bilan-why"':'')+'>'+icon('paper-plane')+' '+(edition.statut==='soumis'?'Soumettre à nouveau':'Soumettre le bilan au bureau')+'</button>';
      send.innerHTML=bilanState(edition,bilan)
        +(alerts.length?'<ul class="field-bilan-alerts" aria-label="À vérifier avant de soumettre">'+alerts.map(text=>'<li>'+icon('triangle-exclamation')+'<span>'+esc(text)+'</span></li>').join('')+'</ul>':'')
        +(why?'<p class="field-locked" id="field-bilan-why">'+icon(blocked==='offline'?'wifi':blocked==='waiting'?'clock':'lock')+' '+esc(why)+'</p>':'')+action;
      if(client)q('[data-field-client="'+client+'"]')?.focus({preventScroll:true});
      else if(control){const key={fieldBilanSubmit:'data-field-bilan-submit',fieldBilanConfirm:'data-field-bilan-confirm',fieldBilanCancel:'data-field-bilan-cancel'}[control];(q('['+key+']:not([disabled])')||q('[data-field-bilan-confirm]:not([disabled])')||q('#field-bilan-send'))?.focus({preventScroll:true});}
    }
    function bilanSay(error,done=''){
      const alert=q('[data-field-bilan-error]'),status=q('[data-field-bilan-status]');
      if(alert){alert.textContent=error;alert.hidden=!error;}
      if(status)status.innerHTML=done?icon('circle-check')+' '+esc(done):'';
    }
    async function submitBilan(){
      if(bilanBusy||view!=='bilan')return;
      const id=editionId;bilanBusy=true;bilanError='';bilanSay('');updateBilan();
      try{
        await sync.flush();
        const result=await sync.submit(id);
        bilanConfirm=false;
        if(view==='bilan'&&editionId===id)await loadTrip(true);
        const left=(result?.warnings||[]).filter(code=>String(code).startsWith('reliquat_non_encaisse')).length;
        bilanSay('','Bilan soumis au bureau.'+(left?' '+plural(left,'client doit','clients doivent')+' encore de l’argent.':''));
      }catch(error){bilanError=error.message||'Soumission impossible. Réessayez.';bilanSay(bilanError);}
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
    function renderTrip(entry,failed){
      const packet=entry.packet||{},edition=packet.edition||{},people=packet.participants||[],clients=people.filter(row=>row.type!=='staff').length;
      const now=stepNow(packet.programme||[],edition,new Date());
      shownFailed=failed;shownStep=now?now.index+now.state:'';
      // Before the departure the calls come first; during and after the trip, after the day's work.
      // After the trip the bilan comes first; during it, after the expenses (#837).
      const when=phase(edition,localDay(new Date())),before=when==='upcoming',ended=when==='past';
      const bilan=before&&!SENT[edition.statut]?'':bilanCard(packet);
      header(edition.destination||'Voyage',range(edition.date_depart,edition.date_retour)+' · '+(STATUS[edition.statut]||'Préparation'),true);
      body.innerHTML=freshness(entry,failed)+changesBlock(entry.changes)+'<div data-field-outbox>'+outboxBlock(editionId)+'</div>'
        +'<dl class="workspace-facts field-facts"><div><dt>Voyageurs</dt><dd>'+esc(plural(clients,'client','clients'))+(people.length>clients?' · '+esc(people.length-clients)+' équipe':'')+'</dd></div><div><dt>Prix</dt><dd>'+esc(money(edition.prix))+'</dd></div><div><dt>Budget dépenses</dt><dd>'+(Number(edition.budget_charges)>0?esc(money(edition.budget_charges)):'—')+'</dd></div></dl>'
        +(before?prepCard(packet):'')
        +(ended?bilan:'')
        +nowCard(packet,now)
        +presenceCard(packet)
        +cashCard(packet)
        +activitiesCard(packet)
        +expensesCard(packet)
        +(ended?'':bilan)
        +(before?'':prepCard(packet))
        +(edition.notes_orga?card('notes','Notes de l’organisateur',null,'<p class="field-notes">'+esc(edition.notes_orga)+'</p>'):'')
        +card('programme','Programme',null,programme(packet,now))
        +card('voyageurs','Voyageurs',people.length,travellers(people))
        +card('prestataires','Prestataires',(packet.prestataires||[]).length,providers(packet.prestataires||[]))
        +card('chambres','Chambres',(packet.chambres||[]).length,rooms(packet.chambres||[],people));
    }
    const paint=(entry,failed)=>{shownEntry=entry;return ({checkin:renderCheckin,payments:renderPayments,client:renderClient,activities:renderActivities,expenses:renderExpenses,preparation:renderPreparation,bilan:renderBilan}[view]||renderTrip)(entry,failed);};
    async function loadTrip(quiet=false){
      read?.abort();read=new AbortController();const signal=read.signal,id=editionId,cached=sync.cached(id);
      if(!quiet){signature='';header({checkin:'Présences au départ',payments:'Encaissements',client:'Client',activities:'Activités',expenses:'Dépenses',preparation:'Appels avant le départ',bilan:'Bilan du voyage'}[view]||'Voyage','',true);if(cached){signature=JSON.stringify(cached.packet);paint(cached,false);}else body.innerHTML='<div class="field-loading" role="status" aria-label="Chargement du voyage">'+'<span class="skeleton-bar"></span>'.repeat(5)+'</div>';}
      try{
        const entry=await sync.packet(id,signal);if(destroyed||signal.aborted||!tripView()||id!==editionId)return;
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
    const clientsOf=packet=>(packet.participants||[]).filter(row=>!isStaff(row));
    const owes=row=>Number(row.reliquat_du||0)>0;
    const personOf=packet=>(packet.participants||[]).find(row=>Number(row.lead_id)===clientId);
    const waitingCash=id=>sync.pending(editionId).filter(row=>row.state==='pending'&&row.type==='encaissement'&&Number(row.payload?.lead_id)===Number(id)).length;
    /** A client's payments: the trip as downloaded, then this device's entries still waiting (cancellations applied), newest first. */
    function cashRows(person){
      const rows=(person.encaissements||[]).map(row=>({...row})),waiting=sync.pending(editionId).filter(row=>row.state==='pending');
      for(const row of waiting)if(row.type==='encaissement'&&Number(row.payload?.lead_id)===Number(person.lead_id))rows.push({id:row.uuid,source:'terrain',type:row.payload.type||'reliquat',montant:Number(row.payload.montant),mode:row.payload.mode||'espece',note:row.payload.note||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,waiting:true});
      for(const row of waiting)if(row.type==='annulation'){const target=rows.find(item=>item.id===String(row.payload?.target_uuid||''));if(target&&!target.annule)Object.assign(target,{annule:true,raison_annulation:row.payload.raison||null,cancelWaiting:true});}
      const time=row=>Date.parse(row.recorded_at||'')||0;
      return rows.sort((a,b)=>time(b)-time(a));
    }
    function cashCard(packet){
      const clients=clientsOf(packet);if(!clients.length)return '';
      const owing=clients.filter(owes).length;
      return card('encaissements','Encaissements',null,(owing?'<p class="field-presence field-cash-count"><strong>'+owing+'</strong> '+(owing>1?'clients doivent':'client doit')+' encore de l’argent</p>':'<p class="field-presence-left is-done">'+icon('circle-check')+' Tous les clients ont payé le voyage.</p>')
        +'<button type="button" class="button primary full" data-field-cash-open>'+icon('money-bill-wave')+' '+(owing?'Reste à encaisser':'Voir les encaissements')+'</button>');
    }
    function renderPayments(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Encaissements',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(!q('[data-field-payments]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><section class="field-checkin" data-field-payments aria-label="Encaissements des clients"><div class="field-checkin-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un client</span><input type="search" data-field-cash-search placeholder="Nom ou téléphone" autocomplete="off" enterkeyhint="search"></label>'
          +'<div class="field-filters" role="group" aria-label="Clients affichés">'+CASH_FILTERS.map(([key,label])=>'<button type="button" class="chip" data-field-cash-filter="'+key+'" aria-pressed="false">'+esc(label)+' <span data-field-count></span></button>').join('')+'</div></div><div data-field-cash-list></div></section>';
        q('[data-field-cash-search]').value=cashQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updatePayments();
    }
    /** Updates counts and rows in place, so the search field and the focused row keep their focus. */
    function updatePayments(){
      const list=q('[data-field-cash-list]');if(!list)return;
      const clients=clientsOf(packetNow()),owing=clients.filter(owes),query=fold(cashQuery.trim()),digits=cashQuery.replace(/\D/g,'');
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      for(const chip of host.querySelectorAll('[data-field-cash-filter]')){chip.setAttribute('aria-pressed',String(chip.dataset.fieldCashFilter===cashFilter));chip.querySelector('[data-field-count]').textContent=chip.dataset.fieldCashFilter==='owing'?owing.length:clients.length;}
      const rows=(cashFilter==='owing'?owing:clients).filter(row=>!query||fold(row.nom_complet).includes(query)||digits.length>=3&&String(row.telephone||'').replace(/\D/g,'').includes(digits)).sort(byName);
      const focused=list.contains(document.activeElement)?document.activeElement.dataset.fieldClient:'';
      list.innerHTML=rows.length?'<div class="field-check-group"><ul class="field-rows">'+rows.map(row=>{const waiting=waitingCash(row.lead_id);return '<li><button type="button" class="field-row-open" data-field-client="'+Number(row.lead_id)+'"><span class="field-row-main"><strong>'+esc(row.nom_complet)+'</strong>'+balance(row)+(waiting?'<span class="field-check-wait">'+icon('clock')+' '+esc(plural(waiting,'encaissement en attente d’envoi','encaissements en attente d’envoi'))+'</span>':'')+'</span>'+icon('chevron-right')+'</button>'+call(row.telephone,row.nom_complet)+'</li>';}).join('')+'</ul></div>'
        :query?empty('magnifying-glass','Aucun client trouvé','Aucun résultat pour « '+cashQuery.trim()+' ».'):cashFilter==='owing'?empty('circle-check','Tous les clients ont payé le voyage',''):empty('users','Aucun client','');
      if(focused)q('[data-field-client="'+focused+'"]')?.focus({preventScroll:true});
    }
    const choice=(name,legend,values,labels,checked)=>'<fieldset class="field-choice"><legend>'+legend+'</legend><div>'+values.map(value=>'<label class="field-option"><input type="radio" name="'+name+'" value="'+value+'"'+(value===checked?' checked':'')+'><span>'+esc(labels[value])+'</span></label>').join('')+'</div></fieldset>';
    function cashForm(){
      return '<form class="field-cash-form" data-field-cash novalidate><label class="field">Montant (MAD)<input name="montant" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" required aria-describedby="field-cash-error"></label>'
        +'<button type="button" class="chip field-fill" data-field-fill hidden></button>'
        +choice('type','Type',FIELD_TYPES,CASH_TYPES,'reliquat')+'<p class="field-hint">Activité et extra ne réduisent pas le reste dû du voyage.</p>'
        +choice('mode','Mode de paiement',FIELD_MODES,CASH_MODES,'espece')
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
      const office=row.source!=='terrain',meta=[CASH_TYPES[row.type]||row.type,CASH_MODES[row.mode]||row.mode,office?'Bureau':'Terrain',row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      const cancellable=!office&&!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='cash'&&cancelling.id===row.id;
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulé : </span>':'')+esc(money(row.montant))+'</strong><span>'+esc(meta)+'</span>'
        +(row.note?'<span>'+esc(row.note)+'</span>':'')
        +(row.annule?'<span class="field-void-reason">'+icon('ban')+' Annulé'+(row.raison_annulation?' : '+esc(row.raison_annulation):'')+(row.cancelWaiting?' · en attente d’envoi':'')+'</span>':'')
        +(row.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="cash" aria-label="'+esc('Annuler l’encaissement de '+money(row.montant))+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'cash','Annuler l’encaissement'):'')+'</li>';
    }
    function renderClient(entry,failed){
      const edition=entry.packet?.edition||{},person=(entry.packet?.participants||[]).find(row=>Number(row.lead_id)===clientId);
      if(!person){header('Client',edition.destination||'Voyage',true);body.innerHTML=empty('user-slash','Client introuvable','Ce client ne fait plus partie de ce voyage.');return;}
      header(person.nom_complet||'Client',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(q('[data-field-client-sheet]')?.dataset.fieldClientSheet!==String(clientId)){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-client-sheet="'+clientId+'"><section class="card field-card" data-field-client-summary aria-label="Paiements du client"></section>'
          +(isStaff(person)?'':'<section class="card field-card" aria-labelledby="field-cash-title"><h3 id="field-cash-title">Nouvel encaissement</h3><p class="field-locked" data-field-cash-locked hidden>'+icon('lock')+' Voyage clôturé : les encaissements sont fermés.</p>'+cashForm()+'</section>')
          +'<section class="card field-card" aria-labelledby="field-cash-history"><h3 id="field-cash-history" tabindex="-1">Paiements <span data-field-cash-count></span></h3><div data-field-cash-history></div></section>'
          // The client's activities (#834): their price is information, not a payment.
          +(isStaff(person)?'':'<section class="card field-card" aria-labelledby="field-activity-history"><h3 id="field-activity-history" tabindex="-1">Activités <span data-field-activity-count></span></h3><div data-field-client-activities></div><button type="button" class="button full field-activity-add" data-field-activities-open data-field-for="'+clientId+'">'+icon('plus')+' Noter une activité</button></section>')
          +'</div><p class="field-undo" data-field-cash-status role="status" aria-live="polite" hidden></p>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updateClient();
    }
    /** Updates the balance and the payments in place: a half-typed encaissement or cancellation reason survives a sync. */
    function updateClient(){
      if(!q('[data-field-client-sheet]'))return;
      const packet=packetNow(),person=personOf(packet);if(!person)return;
      const locked=closed(packet.edition),staff=isStaff(person),rows=cashRows(person),waiting=rows.filter(row=>row.waiting).length,due=Number(person.reliquat_du||0),name=person.nom_complet||'Client';
      const activities=activityRows(packet).filter(row=>row.lead_id===Number(person.lead_id));
      if(cancelling&&!(cancelling.kind==='activity'?activities:rows.filter(row=>row.source==='terrain')).some(row=>row.id===cancelling.id&&!row.annule))cancelling=null;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      q('[data-field-client-summary]').innerHTML=(staff?'<p class="field-none">'+icon('user-tie')+' Membre de l’équipe : pas d’encaissement.</p>'
        :'<dl class="workspace-facts field-cash-facts"><div><dt>Payé (voyage)</dt><dd>'+esc(money(person.total_paye))+'</dd></div><div><dt>'+(due<0?'Payé en trop':'Reste dû')+'</dt><dd'+(due>0?' class="is-due"':'')+'>'+esc(money(Math.abs(due)))+'</dd></div></dl>'
          +(waiting?'<p class="field-cash-wait">'+icon('clock')+' '+esc(plural(waiting,'encaissement en attente d’envoi','encaissements en attente d’envoi'))+' : le reste dû se met à jour après l’envoi.</p>':''))
        +'<div class="field-client-contact">'+call(person.telephone,name)+whatsapp(person.telephone,name)+'</div>';
      const form=q('[data-field-cash]');
      if(form){
        form.hidden=locked;q('[data-field-cash-locked]').hidden=!locked;
        // « Reste dû » fills the amount; hidden while entries wait, so the reste dû shown may be outdated.
        const fill=q('[data-field-fill]');fill.hidden=!(due>0)||waiting>0;fill.textContent='Reste dû : '+money(due);fill.dataset.amount=String(due);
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
    function cashStatus(text){
      const bar=q('[data-field-cash-status],[data-field-activity-status],[data-field-expense-status]');if(!bar)return;clearTimeout(cashTimer);
      bar.innerHTML='<span>'+icon('circle-check')+' '+esc(text)+'</span>';bar.hidden=false;cashTimer=setTimeout(()=>{bar.hidden=true;bar.replaceChildren();},6000);
    }
    function submitCash(form){
      const packet=packetNow(),person=personOf(packet),error=form.querySelector('.field-cash-error'),input=form.elements.montant;
      if(!person||isStaff(person)||closed(packet.edition)||Date.now()<cashPause)return;
      const amount=parseAmount(input.value);
      if(!(amount>0&&amount<=1000000)){error.textContent='Saisissez un montant en MAD, par exemple 690 ou 690,50.';error.hidden=false;input.setAttribute('aria-invalid','true');input.focus();return;}
      error.hidden=true;input.removeAttribute('aria-invalid');
      const type=form.querySelector('[name="type"]:checked')?.value||'reliquat',mode=form.querySelector('[name="mode"]:checked')?.value||'espece',note=form.elements.note.value.trim();
      try{sync.record(editionId,'encaissement',{lead_id:clientId,montant:amount,type,mode,...(note?{note}:{})});}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      // A second tap on « Enregistrer » right after the first is not a second payment.
      cashPause=Date.now()+1200;
      input.value='';form.elements.note.value='';form.querySelector('[name="type"][value="reliquat"]').checked=true;form.querySelector('[name="mode"][value="espece"]').checked=true;
      updateClient();cashStatus('Encaissement noté : '+money(amount)+' · '+CASH_MODES[mode]+'.');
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
      cashStatus('Encaissement de '+money(row.montant)+' annulé.');
    }

    // ── Activities of each client (#834) ──────────────────────────────────
    const refreshView=()=>view==='activities'?updateActivities():view==='expenses'?updateExpenses():updateClient();
    const providerName=(packet,id)=>id?String((packet.prestataires||[]).find(row=>String(row.engage_id)===String(id))?.nom||''):'';
    /** Every client's activities: the trip as downloaded, then this device's entries still waiting (cancellations applied), newest first. */
    function activityRows(packet){
      const people=new Map(clientsOf(packet).map(row=>[Number(row.lead_id),row])),rows=[],waiting=sync.pending(editionId).filter(row=>row.state==='pending');
      for(const person of people.values())for(const row of person.activites||[])rows.push({...row,lead_id:Number(person.lead_id),nom:person.nom_complet});
      for(const row of waiting){const person=people.get(Number(row.payload?.lead_id));if(row.type==='activite'&&person&&!rows.some(item=>item.id===row.uuid))rows.push({id:row.uuid,lead_id:Number(person.lead_id),nom:person.nom_complet,activite:String(row.payload.activite||''),prix:Number(row.payload.prix),engage_id:row.payload.engage_id||null,lot:row.payload.lot||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,waiting:true});}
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
    function activitiesCard(packet){
      if(!clientsOf(packet).length)return '';
      const live=activityRows(packet).filter(row=>!row.annule),people=new Set(live.map(row=>row.lead_id));
      return card('activites','Activités',null,(live.length?'<p class="field-presence field-cash-count"><strong>'+live.length+'</strong> '+(live.length>1?'activités notées':'activité notée')+' · '+esc(plural(people.size,'client','clients'))+'</p>':'<p class="field-none field-cash-count">Aucune activité notée.</p>')
        +'<button type="button" class="button primary full" data-field-activities-open>'+icon('person-hiking')+' '+(closed(packet.edition)?'Voir les activités':'Noter une activité')+'</button>');
    }
    const voidNote=(row,label)=>row.annule?'<span class="field-void-reason">'+icon('ban')+' '+label+(row.raison_annulation?' : '+esc(row.raison_annulation):'')+(row.cancelWaiting?' · en attente d’envoi':'')+'</span>':'';
    function activityRow(row,locked,packet){
      const cancellable=!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='activity'&&cancelling.id===row.id,meta=[providerName(packet,row.engage_id),row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulée : </span>':'')+esc(row.activite+' · '+money(row.prix))+'</strong>'+(meta?'<span>'+esc(meta)+'</span>':'')
        +voidNote(row,'Annulée')+(row.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="activity" aria-label="'+esc('Annuler '+row.activite+' ('+money(row.prix)+')')+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'activity','Annuler l’activité'):'')+'</li>';
    }
    function lotRow(lot,locked,packet){
      const first=lot.rows[0],live=lot.rows.filter(row=>!row.annule),names=live.map(row=>String(row.nom||'')).sort((a,b)=>a.localeCompare(b,'fr')),shown=names.slice(0,6),voided=lot.rows.length-live.length;
      const cancellable=!locked&&live.length>0&&safeId(lot.key)&&live.every(row=>safeId(row.id)),open=cancellable&&cancelling?.kind==='lot'&&cancelling.id===lot.key,label=first.activite+' · '+money(first.prix);
      const meta=[plural(live.length||lot.rows.length,'client','clients'),providerName(packet,first.engage_id),first.recorded_at?stamp(first.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(live.length?'':' is-void')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(live.length?'':'<span class="visually-hidden">Annulée : </span>')+esc(label)+'</strong><span>'+esc(meta)+'</span>'
        +(shown.length?'<span>'+esc(shown.join(', ')+(names.length>shown.length?' et '+(names.length-shown.length)+' autres':''))+'</span>':'')
        +(live.length?(voided?'<span class="field-void-reason">'+icon('ban')+' '+esc('Annulée pour '+plural(voided,'client','clients'))+'</span>':''):voidNote(first,'Annulée'))
        +(lot.rows.some(row=>row.waiting)?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'</span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(lot.key)+'" data-field-cancel-kind="lot" aria-label="'+esc('Annuler '+label+' pour '+plural(live.length,'client','clients'))+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(lot.key,'lot',live.length>1?'Annuler pour '+live.length+' clients':'Annuler l’activité'):'')+'</li>';
    }
    /** Names to tap: this trip's activities first, then the destination's (Quad, Surf…). */
    function suggestionsOf(packet,rows){
      const seen=new Set(),names=[];
      for(const name of [...rows.filter(row=>!row.annule).map(row=>row.activite),...(packet.edition?.activites_proposees||[])]){const text=String(name||'').trim(),key=fold(text);if(text&&!seen.has(key)){seen.add(key);names.push(text);}}
      return names.slice(0,12);
    }
    function renderActivities(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Activités',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(!q('[data-field-activities]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-activities>'
          +'<section class="card field-card" aria-labelledby="field-activity-title"><h3 id="field-activity-title">Nouvelle activité</h3><p class="field-locked" data-field-activity-locked hidden>'+icon('lock')+' Voyage clôturé : les activités sont fermées.</p>'
          +'<form class="field-cash-form field-activity-form" data-field-activity novalidate><label class="field">Activité<input name="activite" type="text" maxlength="100" autocomplete="off" enterkeyhint="next" required aria-describedby="field-activity-error"></label>'
          +'<div class="field-reasons" role="group" aria-label="Activités du voyage" data-field-suggestions></div>'
          +'<label class="field">Prix par client (MAD)<input name="prix" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" required aria-describedby="field-activity-error"></label>'
          +'<label class="field" data-field-provider-wrap>Prestataire (facultatif)<select name="engage_id" data-field-provider></select></label>'
          +'<button type="button" class="chip field-fill" data-field-price hidden></button>'
          +'<fieldset class="field-choice field-pick"><legend>Clients <span data-field-pick-count></span></legend><div class="field-pick-tools"><label class="field-search">'+icon('magnifying-glass')+'<span class="visually-hidden">Rechercher un client</span><input type="search" data-field-pick-search placeholder="Nom ou téléphone" autocomplete="off" enterkeyhint="search"></label><button type="button" class="button compact" data-field-pick-all></button></div><ul class="field-rows field-pick-list" data-field-pick-list></ul></fieldset>'
          +'<p class="field-cash-error" id="field-activity-error" role="alert" hidden></p><button type="submit" class="button primary full" data-field-activity-submit></button></form></section>'
          +'<section class="card field-card" aria-labelledby="field-activity-lots"><h3 id="field-activity-lots" tabindex="-1">Activités notées <span data-field-lot-count></span></h3><div data-field-lots></div></section></div>'
          +'<p class="field-undo" data-field-activity-status role="status" aria-live="polite" hidden></p>';
        q('[data-field-pick-search]').value=activityQuery;
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updateActivities();
    }
    /** Updates suggestions, providers, clients and the activities noted in place: a half-filled entry survives a sync. */
    function updateActivities(){
      const form=q('[data-field-activity]');if(!form)return;
      const packet=packetNow(),locked=closed(packet.edition),rows=activityRows(packet),lots=lotGroups(rows);
      if(cancelling&&!lots.some(lot=>lot.key===cancelling.id&&lot.rows.some(row=>!row.annule)))cancelling=null;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      form.hidden=locked;q('[data-field-activity-locked]').hidden=!locked;
      const box=q('[data-field-suggestions]'),names=suggestionsOf(packet,rows),focused=box.contains(document.activeElement)?document.activeElement.dataset.fieldSuggest:null;
      box.innerHTML=names.map(name=>'<button type="button" class="chip" data-field-suggest="'+esc(name)+'">'+esc(name)+'</button>').join('');box.hidden=!names.length;
      if(focused!=null)[...box.querySelectorAll('[data-field-suggest]')].find(button=>button.dataset.fieldSuggest===focused)?.focus({preventScroll:true});
      fillProviders(packet,q('[data-field-provider]'),q('[data-field-provider-wrap]'));
      priceHint();updatePick();
      q('[data-field-lot-count]').textContent=lots.length||'';
      repaint(q('[data-field-lots]'),lots.length?'<ul class="field-payments">'+lots.map(lot=>lotRow(lot,locked,packet)).join('')+'</ul>':'<p class="field-none">Aucune activité notée sur ce voyage.</p>');
    }
    /** The trip's engaged providers to choose from; the choice survives a sync. */
    function fillProviders(packet,select,wrap){
      const providers=packet.prestataires||[],signature=JSON.stringify(providers.map(row=>[row.engage_id,row.nom,row.role]));
      if(select.dataset.signature!==signature){const value=select.value;select.innerHTML='<option value="">Aucun</option>'+providers.map(row=>'<option value="'+esc(row.engage_id)+'">'+esc(row.nom+(ROLES[row.role]?' · '+ROLES[row.role]:''))+'</option>').join('');select.value=providers.some(row=>String(row.engage_id)===value)?value:'';select.dataset.signature=signature;}
      wrap.hidden=!providers.length;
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
        :'<li class="field-none">'+esc(query?'Aucun client pour « '+activityQuery.trim()+' ».':'Aucun client sur ce voyage.')+'</li>';
      if(focused)list.querySelector('[data-field-pick][value="'+Number(focused)+'"]')?.focus({preventScroll:true});
      pickCounts();
    }
    function pickCounts(){
      const boxes=[...host.querySelectorAll('[data-field-pick]')],all=boxes.length>0&&boxes.every(box=>box.checked),toggle=q('[data-field-pick-all]');if(!toggle)return;
      toggle.textContent=all?'Tout désélectionner':'Tout sélectionner';toggle.hidden=!boxes.length;
      q('[data-field-pick-count]').textContent=picked.size?'· '+plural(picked.size,'sélectionné','sélectionnés'):'';
      q('[data-field-activity-submit]').innerHTML=icon('check')+' '+esc(picked.size>1?'Noter pour '+picked.size+' clients':'Noter l’activité');
    }
    /** A provider priced per person offers its price; a package price is not a price per client. */
    function priceHint(){
      const button=q('[data-field-price]'),select=q('[data-field-provider]');if(!button||!select)return;
      const row=(packetNow().prestataires||[]).find(item=>String(item.engage_id)===select.value),price=Number(row?.prix_negocie||0),usable=price>0&&/personne/i.test(String(row?.unite_prix||''));
      button.hidden=!usable;button.textContent=usable?'Prix du prestataire : '+money(price)+' '+row.unite_prix:'';button.dataset.amount=usable?String(price):'';
    }
    function submitActivity(form){
      const packet=packetNow(),error=form.querySelector('.field-cash-error'),nameInput=form.elements.activite,priceInput=form.elements.prix;
      if(closed(packet.edition)||Date.now()<activityPause)return;
      const name=nameInput.value.replace(/\s+/g,' ').trim(),price=parseAmount(priceInput.value),clients=clientsOf(packet).filter(row=>picked.has(Number(row.lead_id)));
      for(const input of [nameInput,priceInput])input.removeAttribute('aria-invalid');
      const fail=(text,input)=>{error.textContent=text;error.hidden=false;if(input){input.setAttribute('aria-invalid','true');input.focus();}else q('[data-field-pick-search]')?.focus();};
      if(!name)return fail('Indiquez l’activité, par exemple Quad ou Surf.',nameInput);
      if(!(price>=0&&price<=1000000))return fail('Saisissez le prix par client en MAD, par exemple 150 ou 0.',priceInput);
      if(!clients.length)return fail('Cochez au moins un client.');
      error.hidden=true;
      const engage=form.elements.engage_id.value,lot=sync.newId();
      try{sync.recordAll(editionId,clients.map(row=>({type:'activite',payload:{lead_id:Number(row.lead_id),activite:name,prix:price,...(engage?{engage_id:engage}:{}),lot}})));}catch(failure){fail(failure.message);return;}
      // A second tap on « Noter » right after the first is not a second activity.
      activityPause=Date.now()+1200;
      form.reset();picked.clear();activityQuery='';
      updateActivities();cashStatus(name+' noté pour '+plural(clients.length,'client','clients')+'.');
    }
    /** One cancellation per client still in force: a client's activity, or every client of an entry (`lot`). */
    function cancelActivities(form,id,reason,error){
      const packet=packetNow(),kind=form.dataset.fieldCancelKind;
      const targets=activityRows(packet).filter(row=>!row.annule&&safeId(row.id)&&(kind==='lot'?String(row.lot||row.id)===id:row.id===id));
      if(!targets.length||closed(packet.edition)){cancelling=null;refreshView();return;}
      try{sync.recordAll(editionId,targets.map(row=>({type:'annulation',payload:{target_uuid:row.id,raison:reason}})));}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      cancelling=null;refreshView();q(view==='activities'?'#field-activity-lots':'#field-activity-history')?.focus({preventScroll:true});
      cashStatus(targets[0].activite+' annulée'+(targets.length>1?' pour '+plural(targets.length,'client','clients'):'')+'.');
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
    /** Spent as the server computed it, plus what still waits on this device; per category from the server's rows. */
    function expenseTotals(packet,rows){
      const categories=new Map(),edition=packet.edition||{};let waiting=0,waitingCount=0;
      for(const row of rows){if(row.annule)continue;if(row.waiting){waiting+=Number(row.montant||0);waitingCount++;continue;}const key=EXPENSE_CATEGORIES[row.categorie]?row.categorie:'autre';categories.set(key,(categories.get(key)||0)+Number(row.montant||0));}
      return {spent:Number(edition.total_charges||0),budget:Number(edition.budget_charges||0),waiting,waitingCount,categories:Object.keys(EXPENSE_CATEGORIES).filter(key=>categories.has(key)).map(key=>[key,categories.get(key)])};
    }
    /** The amount spent against the organiser's budget, with a bar that turns amber near the budget and red above it. */
    function budgetLine(total){
      if(!(total.budget>0))return '<p class="field-none field-budget-none">Pas de budget fixé par le bureau.</p>';
      const ratio=total.spent/total.budget,left=total.budget-total.spent,tone=ratio>1?'over':ratio>=0.9?'near':'ok';
      return '<div class="field-budget" data-tone="'+tone+'"><span class="field-budget-bar" aria-hidden="true"><span style="width:'+Math.min(100,Math.round(ratio*100))+'%"></span></span><p>'+(left<0?'<b>Budget dépassé de '+esc(money(-left))+'</b>':'Reste <b>'+esc(money(left))+'</b>')+' sur '+esc(money(total.budget))+'</p></div>';
    }
    function expensesCard(packet){
      const total=expenseTotals(packet,expenseRows(packet));
      return card('depenses','Dépenses',null,'<p class="field-presence field-cash-count"><strong>'+esc(money(total.spent))+'</strong> dépensés'+(total.waiting?' · +'+esc(money(total.waiting))+' en attente':'')+'</p>'+budgetLine(total)
        +'<button type="button" class="button primary full" data-field-expenses-open>'+icon('receipt')+' '+(closed(packet.edition)?'Voir les dépenses':'Noter une dépense')+'</button>');
    }
    function receiptPart(row,locked,local){
      const href=webHref(row.recu?.url),thumb=webHref(row.recu?.miniature)||href;
      if(href)return '<a class="field-receipt-link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc('Reçu : '+row.libelle+' (nouvel onglet)')+'"><img src="'+esc(thumb)+'" alt="" width="40" height="40" loading="lazy"><span>Voir le reçu</span></a>';
      if(row.annule)return '';
      if(preparing.has(row.id)||local?.state==='waiting')return '<span class="field-check-wait">'+icon('camera')+' Reçu en attente d’envoi</span>';
      const failed=local?.state==='failed'?'<span class="field-void-reason">'+icon('triangle-exclamation')+' Reçu non envoyé : '+esc(local.error||'photo refusée')+'</span>':'';
      return failed+(locked||!safeId(row.id)?'<span class="field-receipt-none">Sans reçu</span>':'<button type="button" class="button compact field-receipt-add" data-field-receipt-add="'+esc(row.id)+'" aria-label="'+esc('Ajouter le reçu : '+row.libelle)+'">'+icon('camera')+' '+(failed?'Autre photo':'Ajouter le reçu')+'</button>');
    }
    function expenseRow(row,locked,packet,local){
      const cancellable=!row.annule&&!locked&&safeId(row.id),open=cancellable&&cancelling?.kind==='expense'&&cancelling.id===row.id;
      const meta=[EXPENSE_CATEGORIES[row.categorie]||'Autre',providerName(packet,row.engage_id),row.recorded_at?stamp(row.recorded_at):''].filter(Boolean).join(' · ');
      return '<li class="field-payment'+(row.annule?' is-void':'')+'"><div class="field-payment-line"><span class="field-row-main"><strong>'+(row.annule?'<span class="visually-hidden">Annulée : </span>':'')+esc(row.libelle+' · '+money(row.montant))+'</strong><span>'+esc(meta)+'</span>'
        +(row.note?'<span>'+esc(row.note)+'</span>':'')
        +voidNote(row,'Annulée')+(row.waiting?'<span class="field-check-wait">'+icon('clock')+' En attente d’envoi</span>':'')+'<span class="field-receipt">'+receiptPart(row,locked,local)+'</span></span>'
        +(cancellable&&!open?'<button type="button" class="button compact" data-field-cancel="'+esc(row.id)+'" data-field-cancel-kind="expense" aria-label="'+esc('Annuler la dépense '+row.libelle+' ('+money(row.montant)+')')+'">Annuler</button>':'')+'</div>'
        +(open?cancelForm(row.id,'expense','Annuler la dépense'):'')+'</li>';
    }
    function renderExpenses(entry,failed){
      const edition=entry.packet?.edition||{};
      header('Dépenses',(edition.destination||'Voyage')+' · '+shortDate(edition.date_depart),true);
      if(!q('[data-field-expenses]')){
        body.innerHTML='<div data-field-fresh></div><div data-field-outbox></div><div class="field-client" data-field-expenses>'
          +'<section class="card field-card" aria-labelledby="field-expense-total"><h3 id="field-expense-total">Dépensé</h3><div data-field-expense-summary></div></section>'
          +'<section class="card field-card" aria-labelledby="field-expense-title"><h3 id="field-expense-title">Nouvelle dépense</h3><p class="field-locked" data-field-expense-locked hidden>'+icon('lock')+' Voyage clôturé : les dépenses sont fermées.</p>'
          +'<form class="field-cash-form field-expense-form" data-field-expense novalidate>'+choice('categorie','Catégorie',Object.keys(EXPENSE_CATEGORIES),EXPENSE_CATEGORIES,expenseCategory)
          +'<label class="field">Libellé<input name="libelle" type="text" maxlength="100" autocomplete="off" enterkeyhint="next" required aria-describedby="field-expense-error"></label>'
          +'<label class="field">Montant (MAD)<input name="montant" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" required aria-describedby="field-expense-error"></label>'
          +'<label class="field" data-field-expense-provider-wrap>Prestataire (facultatif)<select name="engage_id" data-field-expense-provider></select></label>'
          +'<div class="field-receipt-box"><label class="button full field-receipt-pick" data-field-receipt-pick>'+icon('camera')+' <span>Photo du reçu (facultatif)</span><input type="file" accept="image/*" class="visually-hidden" data-field-receipt></label>'
          +'<div class="field-receipt-preview" data-field-receipt-preview hidden><img alt="Reçu choisi" data-field-receipt-image><span data-field-receipt-name></span><button type="button" class="button compact" data-field-receipt-clear>Retirer la photo</button></div></div>'
          +'<label class="field">Note (facultatif)<input name="note" type="text" maxlength="300" autocomplete="off"></label>'
          +'<p class="field-cash-error" id="field-expense-error" role="alert" hidden></p><button type="submit" class="button primary full">'+icon('check')+' Enregistrer la dépense</button></form></section>'
          +'<section class="card field-card" aria-labelledby="field-expense-list"><h3 id="field-expense-list" tabindex="-1">Dépenses notées <span data-field-expense-count></span></h3><div data-field-expense-rows></div></section></div>'
          +'<input type="file" accept="image/*" hidden data-field-receipt-later>'
          +'<p class="field-undo" data-field-expense-status role="status" aria-live="polite" hidden></p>';
      }
      q('[data-field-fresh]').innerHTML=freshness(entry,failed);
      updateExpenses();
    }
    /** Updates the totals, the providers and the expenses noted in place: a half-filled expense survives a sync. */
    function updateExpenses(){
      const form=q('[data-field-expense]');if(!form)return;
      const packet=packetNow(),locked=closed(packet.edition),rows=expenseRows(packet),total=expenseTotals(packet,rows),local=new Map(sync.receipts(editionId).map(row=>[row.charge,row]));
      if(cancelling&&!rows.some(row=>row.id===cancelling.id&&!row.annule))cancelling=null;
      q('[data-field-outbox]').innerHTML=outboxBlock(editionId);
      form.hidden=locked;q('[data-field-expense-locked]').hidden=!locked;
      fillProviders(packet,q('[data-field-expense-provider]'),q('[data-field-expense-provider-wrap]'));
      q('[data-field-expense-summary]').innerHTML='<p class="field-expense-spent"><strong>'+esc(money(total.spent))+'</strong></p>'+budgetLine(total)
        +(total.waitingCount?'<p class="field-cash-wait">'+icon('clock')+' '+esc(plural(total.waitingCount,'dépense','dépenses')+' en attente d’envoi ('+money(total.waiting)+') : les totaux se mettent à jour après l’envoi.')+'</p>':'')
        +(total.categories.length?'<ul class="field-expense-categories" aria-label="Par catégorie">'+total.categories.map(([key,amount])=>'<li><span>'+esc(EXPENSE_CATEGORIES[key])+'</span><b>'+esc(money(amount))+'</b></li>').join('')+'</ul>':'');
      q('[data-field-expense-count]').textContent=rows.length||'';
      repaint(q('[data-field-expense-rows]'),rows.length?'<ul class="field-payments">'+rows.map(row=>expenseRow(row,locked,packet,local.get(row.id))).join('')+'</ul>':'<p class="field-none">Aucune dépense notée sur ce voyage.</p>');
    }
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
      const packet=packetNow(),error=form.querySelector('.field-cash-error'),labelInput=form.elements.libelle,amountInput=form.elements.montant;
      if(closed(packet.edition)||Date.now()<expensePause)return;
      const category=form.querySelector('[name="categorie"]:checked')?.value||'',label=labelInput.value.replace(/\s+/g,' ').trim(),amount=parseAmount(amountInput.value);
      for(const input of [labelInput,amountInput])input.removeAttribute('aria-invalid');
      const fail=(text,input)=>{error.textContent=text;error.hidden=false;if(input){input.setAttribute('aria-invalid','true');input.focus();}};
      if(!EXPENSE_CATEGORIES[category])return fail('Choisissez une catégorie.',form.querySelector('[name="categorie"]'));
      if(!label)return fail('Indiquez ce qui a été payé, par exemple Déjeuner du groupe.',labelInput);
      if(!(amount>0&&amount<=1000000))return fail('Saisissez un montant en MAD, par exemple 450 ou 450,50.',amountInput);
      error.hidden=true;
      const engage=form.elements.engage_id.value,note=form.elements.note.value.trim(),photo=receiptFile;
      let event;
      try{event=sync.record(editionId,'charge',{categorie:category,libelle:label,montant:amount,...(engage?{engage_id:engage}:{}),...(note?{note}:{})});}catch(failure){fail(failure.message);return;}
      // A second tap on « Enregistrer » right after the first is not a second expense.
      expensePause=Date.now()+1200;expenseCategory=category;
      labelInput.value='';amountInput.value='';form.elements.note.value='';form.elements.engage_id.value='';clearReceipt();
      if(photo)void queueReceipt(event.uuid,photo);
      updateExpenses();cashStatus(label+' : '+money(amount)+' noté'+(photo?', avec le reçu':'')+'.');
    }
    function cancelExpense(id,reason,error){
      const packet=packetNow(),row=expenseRows(packet).find(item=>item.id===id);
      if(!row||row.annule||closed(packet.edition)){cancelling=null;updateExpenses();return;}
      try{sync.record(editionId,'annulation',{target_uuid:id,raison:reason});}catch(failure){error.textContent=failure.message;error.hidden=false;return;}
      sync.dropReceipt(id);
      cancelling=null;updateExpenses();q('#field-expense-list')?.focus({preventScroll:true});
      cashStatus('Dépense de '+money(row.montant)+' annulée.');
    }

    // ── Navigation ─────────────────────────────────────────────────────────
    /** `?edition_id=` opens a trip; `&vue=presences` its departure check-in, `&vue=encaissements` the clients' cash, `&vue=activites` their activities, `&vue=depenses` the expenses, `&vue=appels` the calls before the trip, `&vue=bilan` the bilan to submit (#837), `&voyageur=` a client's sheet. */
    function show(id,{push=true,quiet=false,vue='',client=0,focus=true}={}){
      id=Number(id)||0;client=Number(client)||0;
      view=!id?'list':client?'client':vue==='presences'?'checkin':vue==='encaissements'?'payments':vue==='activites'?'activities':vue==='depenses'?'expenses':vue==='appels'?'preparation':vue==='bilan'?'bilan':'trip';
      editionId=id;clientId=view==='client'?client:0;cancelling=null;bilanConfirm=false;bilanError='';clearTimeout(undoTimer);clearTimeout(cashTimer);clearReceipt();
      if(push){
        const url=new URL(location.href),vues={checkin:'presences',payments:'encaissements',activities:'activites',expenses:'depenses',preparation:'appels',bilan:'bilan'};
        if(id)url.searchParams.set('edition_id',String(id));else url.searchParams.delete('edition_id');
        if(vues[view])url.searchParams.set('vue',vues[view]);else url.searchParams.delete('vue');
        if(view==='client')url.searchParams.set('voyageur',String(client));else url.searchParams.delete('voyageur');
        browser.pushState({fieldEdition:id},'',url.href);
      }
      if(!quiet)host.scrollTop=0;
      const ready=id?loadTrip():loadList();
      // The button that opened this screen is gone: keyboard and screen reader users start from the new title.
      if(focus)titleFocus();
      return ready;
    }
    const titleFocus=()=>q('[data-field-title]')?.focus({preventScroll:true});
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target||!host.contains(target))return;
      if(target.dataset.fieldOpen){void show(target.dataset.fieldOpen);}
      else if(target.hasAttribute('data-field-back')){if(view==='client'&&clientFrom==='payments')void show(editionId,{vue:'encaissements'});else if(view==='client'&&clientFrom==='bilan')void show(editionId,{vue:'bilan'});else if(view==='activities'&&activityFrom)void show(editionId,{client:activityFrom});else void show(['checkin','payments','client','activities','expenses','preparation','bilan'].includes(view)?editionId:0);}
      else if(target.hasAttribute('data-field-activities-open')){activityFrom=view==='client'?Number(target.dataset.fieldFor)||0:0;picked=new Set(activityFrom?[activityFrom]:[]);activityQuery='';void show(editionId,{vue:'activites'});}
      else if(target.hasAttribute('data-field-pick-all')){const boxes=[...host.querySelectorAll('[data-field-pick]')],all=boxes.every(box=>box.checked);for(const box of boxes){box.checked=!all;if(all)picked.delete(Number(box.value));else picked.add(Number(box.value));}pickCounts();}
      else if(target.dataset.fieldSuggest!=null){
        // A name already noted on this trip brings its last price when none is typed yet.
        const form=q('[data-field-activity]');if(!form)return;const name=target.dataset.fieldSuggest,price=form.elements.prix;
        form.elements.activite.value=name;form.elements.activite.removeAttribute('aria-invalid');
        if(!price.value.trim()){const last=activityRows(packetNow()).find(row=>!row.annule&&fold(row.activite)===fold(name));if(last)price.value=String(last.prix).replace('.',',');}
        price.focus();
      }
      else if(target.hasAttribute('data-field-price')){const input=q('[data-field-activity] [name="prix"]');if(input){input.value=String(target.dataset.amount||'').replace('.',',');input.removeAttribute('aria-invalid');input.focus();}}
      else if(target.hasAttribute('data-field-expenses-open')){void show(editionId,{vue:'depenses'});}
      else if(target.dataset.fieldReceiptAdd){if(!safeId(target.dataset.fieldReceiptAdd))return;receiptFor=target.dataset.fieldReceiptAdd;q('[data-field-receipt-later]')?.click();}
      else if(target.hasAttribute('data-field-receipt-clear')){clearReceipt();q('[data-field-receipt]')?.focus();}
      else if(target.hasAttribute('data-field-cash-open')){cashFilter='owing';cashQuery='';void show(editionId,{vue:'encaissements'});}
      else if(target.dataset.fieldClient){clientFrom=view==='payments'||view==='bilan'?view:'trip';void show(editionId,{client:target.dataset.fieldClient});}
      else if(target.dataset.fieldCashFilter){cashFilter=target.dataset.fieldCashFilter;updatePayments();}
      else if(target.hasAttribute('data-field-fill')){const input=q('[data-field-cash] [name="montant"]');if(input){input.value=String(target.dataset.amount||'').replace('.',',');input.focus();}}
      else if(target.dataset.fieldCancel){if(!safeId(target.dataset.fieldCancel))return;cancelling={id:target.dataset.fieldCancel,kind:target.dataset.fieldCancelKind||'cash',reason:''};refreshView();q('[data-field-cancel-form]')?.scrollIntoView?.({block:'nearest'});q('[data-field-cancel-form] [name="raison"]')?.focus({preventScroll:true});}
      else if(target.dataset.fieldReason){const input=q('[data-field-cancel-form] [name="raison"]');if(input&&cancelling){input.value=target.dataset.fieldReason;cancelling.reason=input.value;input.focus();}}
      else if(target.hasAttribute('data-field-cancel-close')){const id=cancelling?.id;cancelling=null;refreshView();if(id)q('[data-field-cancel="'+id+'"]')?.focus();}
      else if(target.hasAttribute('data-field-checkin-open')){checkFilter='waiting';checkQuery='';void show(editionId,{vue:'presences'});}
      else if(target.hasAttribute('data-field-bilan-open')){void show(editionId,{vue:'bilan'});}
      else if(target.hasAttribute('data-field-bilan-submit')){bilanConfirm=true;bilanSay('');updateBilan();q('[data-field-bilan-confirm]')?.focus({preventScroll:true});}
      else if(target.hasAttribute('data-field-bilan-cancel')){bilanConfirm=false;updateBilan();q('[data-field-bilan-submit]')?.focus({preventScroll:true});}
      else if(target.hasAttribute('data-field-bilan-confirm')){void submitBilan();}
      else if(target.hasAttribute('data-field-prep-open')){callFilter='todo';void show(editionId,{vue:'appels'});}
      else if(target.dataset.fieldCall){toggleCall(Number(target.dataset.fieldCall));}
      else if(target.dataset.fieldAppel){toggleFirm(target.dataset.fieldAppel);}
      else if(target.dataset.fieldCallFilter){callFilter=target.dataset.fieldCallFilter;updatePreparation();}
      else if(target.dataset.fieldCheck){toggleArrival(Number(target.dataset.fieldCheck));}
      else if(target.dataset.fieldConsigne){toggleConsigne(target.dataset.fieldConsigne,target.dataset.fieldScope||'programme');}
      else if(target.dataset.fieldFilter){checkFilter=target.dataset.fieldFilter;updateCheckin();}
      else if(target.dataset.fieldUndo){
        clearTimeout(undoTimer);const bar=q('[data-field-undo-bar]'),calls=target.dataset.fieldUndoType==='check_call';
        try{sync.record(editionId,calls?'check_call':'check_depart',{lead_id:Number(target.dataset.fieldUndo),value:target.dataset.fieldValue==='1'});}catch(error){notice(error.message);return;}
        if(calls)updatePreparation();else updateCheckin();
        if(bar){bar.innerHTML='<span>'+icon('rotate-left')+' '+(calls?'Appel annulé.':'Pointage annulé.')+'</span>';undoTimer=setTimeout(()=>{bar.hidden=true;bar.replaceChildren();},2000);}
      }
      else if(target.hasAttribute('data-field-refresh')||target.hasAttribute('data-field-retry')){void sync.flush();void (tripView()?loadTrip():loadList());if(target.hasAttribute('data-field-retry'))titleFocus();}
      else if(target.hasAttribute('data-field-seen')){sync.acknowledge(editionId);const cached=sync.cached(editionId);if(cached){signature=JSON.stringify(cached.packet)+JSON.stringify(cached.changes);renderTrip(cached,false);}}
      else if(target.dataset.fieldDismiss){try{sync.dismiss(target.dataset.fieldDismiss);}catch(error){notice(error.message);}const cached=sync.cached(editionId);if(cached)paint(cached,false);}
    },{signal:events.signal});
    host.addEventListener('input',event=>{
      if(event.target.matches?.('[data-field-search]')){checkQuery=event.target.value;updateCheckin();}
      else if(event.target.matches?.('[data-field-cash-search]')){cashQuery=event.target.value;updatePayments();}
      else if(event.target.matches?.('[data-field-pick-search]')){activityQuery=event.target.value;updatePick();}
      else if(event.target.name==='raison'&&cancelling)cancelling.reason=event.target.value;
    },{signal:events.signal});
    host.addEventListener('submit',event=>{
      const form=event.target;
      if(form.matches?.('[data-field-cash]')){event.preventDefault();submitCash(form);}
      else if(form.matches?.('[data-field-cancel-form]')){event.preventDefault();submitCancel(form);}
      else if(form.matches?.('[data-field-activity]')){event.preventDefault();submitActivity(form);}
      else if(form.matches?.('[data-field-expense]')){event.preventDefault();submitExpense(form);}
    },{signal:events.signal});
    host.addEventListener('change',event=>{
      if(event.target.matches?.('[data-field-pick]')){const id=Number(event.target.value);if(event.target.checked)picked.add(id);else picked.delete(id);pickCounts();}
      else if(event.target.matches?.('[data-field-provider]'))priceHint();
      else if(event.target.matches?.('[data-field-receipt]'))pickReceipt(event.target.files?.[0]||null);
      else if(event.target.matches?.('[data-field-receipt-later]')){
        // « Ajouter le reçu » on an expense already noted.
        const file=event.target.files?.[0],id=receiptFor;event.target.value='';receiptFor='';
        if(file&&id&&expenseRows(packetNow()).some(row=>row.id===id&&!row.annule)){void queueReceipt(id,file);updateExpenses();cashStatus('Reçu ajouté : il part dès que la dépense est envoyée.');}
      }
    },{signal:events.signal});
    // Enter in the activity and expense forms moves on instead of sending a half-filled entry.
    host.addEventListener('keydown',event=>{
      if(event.key!=='Enter'||!event.target.closest?.('[data-field-activity],[data-field-expense]')||!['activite','prix','libelle','montant'].includes(event.target.name))return;
      event.preventDefault();
      if(event.target.name==='activite')event.target.form.elements.prix.focus();else if(event.target.name==='libelle')event.target.form.elements.montant.focus();else event.target.blur();
    },{signal:events.signal});
    // A receipt photo lives in this page only: leaving before it is sent would lose it.
    window.addEventListener('beforeunload',event=>{if(sync.receipts().some(row=>row.state==='waiting')||preparing.size){event.preventDefault();event.returnValue='';}},{signal:events.signal});
    const route=()=>{const url=new URL(location.href);return {id:Number(url.searchParams.get('edition_id'))||0,vue:url.searchParams.get('vue')||'',client:Number(url.searchParams.get('voyageur'))||0};};
    window.addEventListener('popstate',()=>{const {id,vue,client}=route();void show(id,{push:false,vue,client});},{signal:events.signal});
    unsubscribe=sync.subscribe(state=>{
      syncStatus(state);
      if(destroyed||!tripView())return;
      if(view==='checkin')updateCheckin();
      else if(view==='payments')updatePayments();
      else if(view==='client')updateClient();
      else if(view==='activities')updateActivities();
      else if(view==='expenses')updateExpenses();
      else if(view==='preparation')updatePreparation();
      else if(view==='bilan')updateBilan();
      if(state.synced?.includes(editionId))void loadTrip(true);
      else if(view==='trip'){const node=q('[data-field-outbox]');if(node)node.innerHTML=outboxBlock(editionId);}
      // A tick that left the outbox (sent or refused) no longer waits: repaint from this device's copy.
      if(view==='trip'&&q('.field-consigne-text small')){const waiting=new Set(sync.pending(editionId).filter(row=>row.state==='pending'&&row.type==='consigne').map(row=>String(row.payload?.consigne_id)));if([...host.querySelectorAll('.field-consigne-text small')].some(node=>!waiting.has(node.closest('[data-field-consigne]').dataset.fieldConsigne)))refreshTrip();}
    });
    const initial=Number(config.route?.query?.edition_id)||0;
    const ready=show(initial,{push:false,vue:initial?route().vue:'',client:initial?route().client:0,focus:false});
    return {
      ready,
      dirty:()=>preparing.size>0||sync.receipts().some(row=>row.state==='waiting'),
      async heartbeat(){
        if(destroyed||document.hidden||Date.now()-lastHeartbeat<REFRESH_EVERY)return;lastHeartbeat=Date.now();await (tripView()?loadTrip(true):loadList(true));
        // The step under way moves with the clock, not only with new data (#832).
        const packet=view==='trip'?sync.cached(editionId)?.packet:null,now=packet&&stepNow(packet.programme||[],packet.edition,new Date());
        if(packet&&(now?now.index+now.state:'')!==shownStep)refreshTrip();
      },
      destroy(){destroyed=true;events.abort();read?.abort();clearTimeout(undoTimer);clearTimeout(cashTimer);clearReceipt();unsubscribe();if(!provided)sync.destroy();host.classList.remove('field-page');host.replaceChildren();}
    };
  }
  window.TriplanNextFieldApp={mount};
})();
