/* Field app data (#830). Trips and trip packets come from the field REST API (triplan/v1)
   that the mobile app will also use, and stay on this device for weak or missing network.
   Field entries wait in an outbox and are sent as idempotent event batches: a resend never
   creates a duplicate, and an entry is only dropped once the server accepted it. Expense receipts
   (#835) are photos: they wait in this page's memory and are sent once their expense is accepted.
   Cash steps (#1374: « Ma caisse », the trip's treasurer) follow a person, not a trip: they wait in the
   same outbox under trip 0 and go to `field/caisse/events`. */
(() => {
  'use strict';
  const BATCH=50,RETRY=[5000,15000,30000,60000,120000];
  /** Field events that set a traveller's check, and the packet field they set (#831). */
  const CHECKS={check_depart:'check_depart',check_call:'check_call'};
  const pad=value=>String(value).padStart(2,'0');
  /** Device time with its UTC offset, as the field contract expects (2026-08-07T19:02:11+01:00). */
  function localIso(date){
    const offset=-date.getTimezoneOffset(),abs=Math.abs(offset);
    return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes())+':'+pad(date.getSeconds())+(offset<0?'-':'+')+pad(Math.floor(abs/60))+':'+pad(abs%60);
  }
  function randomUuid(){
    if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID();
    const bytes=new Uint8Array(16);globalThis.crypto.getRandomValues(bytes);bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128;
    const hex=[...bytes].map(byte=>byte.toString(16).padStart(2,'0')).join('');
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  const money=value=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD';
  const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
  /**
   * Office changes between the packet the accompagnateur last saw and a fresh one, in French.
   * The packet version only moves with money recomputes, so the content itself is compared.
   * Field-owned facts (presence and call checks, providers called, consignes, cash collected, activities)
   * are the accompagnateur's own and are ignored.
   */
  function diff(before,after){
    if(!before||!after)return [];
    const changes=[],was=before.edition||{},now=after.edition||{};
    if(was.date_depart!==now.date_depart||was.date_retour!==now.date_retour)changes.push('Dates du voyage modifiées');
    // Submitting the bilan is the accompagnateur's own act; the office's decisions are reported (#837).
    if(was.statut!==now.statut&&now.statut!=='soumis')changes.push(now.statut==='valide'?'Bilan validé par le bureau':now.statut==='cloture'?'Voyage clôturé par le bureau : plus aucune saisie':'Statut du voyage modifié');
    // A private trip (#1500) has no price or budget: a missing value is 0, never a change.
    if(Number(was.prix||0)!==Number(now.prix||0))changes.push('Prix du voyage : '+money(was.prix)+' → '+money(now.prix));
    if(Number(was.budget_charges||0)!==Number(now.budget_charges||0))changes.push('Budget des dépenses : '+money(was.budget_charges)+' → '+money(now.budget_charges));
    if('nb_personnes' in was&&'nb_personnes' in now&&Number(was.nb_personnes)!==Number(now.nb_personnes))changes.push('Nombre de personnes : '+Number(was.nb_personnes)+' → '+Number(now.nb_personnes));
    if(Array.isArray(before.equipe)&&Array.isArray(after.equipe)&&!same(before.equipe.map(row=>[row.id,row.role]),after.equipe.map(row=>[row.id,row.role])))changes.push('Équipe du voyage modifiée');
    if((was.notes_orga||'')!==(now.notes_orga||''))changes.push('Notes de l’organisateur mises à jour');
    const people=rows=>new Map((rows||[]).map(row=>[Number(row.lead_id),row]));
    // The office's payments of a traveller; null for a packet saved before #833 (no payment list).
    const office=row=>Array.isArray(row.encaissements)?JSON.stringify(row.encaissements.filter(item=>item.source!=='terrain').map(item=>[item.id,Number(item.montant),!!item.annule])):null;
    const old=people(before.participants),fresh=people(after.participants);
    for(const [id,row] of fresh){
      const previous=old.get(id);
      if(!previous){changes.push('Voyageur ajouté : '+row.nom_complet);continue;}
      if(previous.nom_complet!==row.nom_complet||previous.telephone!==row.telephone||previous.ville_depart!==row.ville_depart||previous.type!==row.type)changes.push('Coordonnées modifiées : '+row.nom_complet);
      if((previous.chambre||'')!==(row.chambre||''))changes.push('Chambre de '+row.nom_complet+' : '+(previous.chambre||'aucune')+' → '+(row.chambre||'aucune'));
      // Cash the field collected moves the balance too (#833): only an office payment is an office change.
      if(Number(previous.reliquat_du)!==Number(row.reliquat_du)&&(office(previous)===null||office(previous)!==office(row)))changes.push('Reste dû de '+row.nom_complet+' : '+money(previous.reliquat_du)+' → '+money(row.reliquat_du));
    }
    for(const [id,row] of old)if(!fresh.has(id))changes.push('Voyageur retiré : '+row.nom_complet);
    // What the team ticked is not an office change (#832).
    const plan=rows=>(rows||[]).map(({consignes,...row})=>({...row,consignes:(consignes||[]).map(({fait,fait_at,...item})=>item)}));
    if(!same(plan(before.programme),plan(after.programme)))changes.push('Programme modifié');
    // A provider called is the field's own (#836); what is left to pay a provider has its own line (#511, 2026-12-08).
    const providers=rows=>new Map((rows||[]).map(({check_appel,prestataire_id,deja_paye,reste_a_payer,...row})=>[String(row.engage_id),row]));
    const lines=rows=>new Map((rows||[]).map(row=>[String(row.engage_id),row]));
    const oldProviders=providers(before.prestataires),newProviders=providers(after.prestataires),oldLines=lines(before.prestataires),newLines=lines(after.prestataires);
    const left=value=>value==null?'non calculé':money(value);
    for(const [id,row] of newProviders){
      if(!oldProviders.has(id)){changes.push('Prestataire ajouté : '+row.nom);continue;}
      if(!same(oldProviders.get(id),row))changes.push('Prestataire modifié : '+row.nom);
      // A packet saved before #511 has no balance: no change to report.
      const was=oldLines.get(id),now=newLines.get(id);
      // The hotel and the guide got theirs on 2026-12-08: their first amount is not an office change.
      if((row.role==='transport'||was.reste_a_payer!=null)&&'reste_a_payer' in was&&'reste_a_payer' in now&&!same(was.reste_a_payer,now.reste_a_payer))changes.push('Reste à payer à '+row.nom+' : '+left(was.reste_a_payer)+' → '+left(now.reste_a_payer));
    }
    for(const [id,row] of oldProviders)if(!newProviders.has(id))changes.push('Prestataire retiré : '+row.nom);
    if(!same(before.chambres,after.chambres))changes.push('Chambres modifiées');
    // Who sleeps where (#1167), by hébergement; a packet saved before it has none and reports nothing.
    if(before.rooming&&after.rooming){
      const rooms=hotel=>(hotel?.chambres||[]).map(room=>[room.id,room.groupe,room.nom,room.description,room.places,(room.occupants||[]).map(person=>person.lead_id?'lead:'+person.lead_id:'user:'+person.user_id)]);
      const hotels=packet=>new Map((packet.rooming.hebergements||[]).map(hotel=>[Number(hotel.id),hotel])),was=hotels(before),now=hotels(after);
      for(const [id,hotel] of new Map([...was,...now]))if(!same(rooms(was.get(id)),rooms(now.get(id)))||!same(was.get(id)?.groupes||[],now.get(id)?.groupes||[]))changes.push('Chambres modifiées : '+hotel.nom);
      if(!same(rooms({chambres:before.rooming.chambres_libres}),rooms({chambres:after.rooming.chambres_libres}))&&!changes.includes('Chambres modifiées'))changes.push('Chambres modifiées');
    }
    return changes;
  }
  function message(status,data){
    if(status===401)return 'Session expirée. Reconnectez-vous.';
    if(status===403)return 'Accès refusé à ce voyage.';
    if(status===404)return 'Voyage introuvable ou module terrain désactivé.';
    if(status>=500)return 'Service indisponible. Réessayez dans un instant.';
    return typeof data?.message==='string'&&data.message?data.message:'Réponse inattendue du serveur.';
  }
  /**
   * The CRM page calls create() with its own session. The mobile shell (#1633) bundles this file and also passes
   * `origin`, the only server its own `fetch` may reach, and `photos`, a Map that keeps receipts through a restart.
   */
  function create(options){
    const userId=Number(options.userId),restUrl=new URL(options.restUrl,location.href),nonceUrl=options.nonceUrl?new URL(options.nonceUrl,location.href):null;
    if(!userId||restUrl.origin!==(options.fetch&&options.origin||location.origin))throw Error('Session indisponible. Reconnectez-vous.');
    const storage=options.storage||window.localStorage,send=options.fetch||((...args)=>window.fetch(...args)),now=options.now||(()=>new Date()),uuid=options.uuid||randomUuid;
    const isOnline=options.online||(()=>navigator.onLine!==false),locks=options.locks===undefined?navigator.locks:options.locks,appVersion=options.appVersion||'web';
    const prefix='triplan-field:v1:'+userId+':',listeners=new Set();
    let nonce=options.restNonce||'',flushing=null,queued=null,timer=0,attempt=0,destroyed=false;
    const read=(key,fallback)=>{try{const value=storage.getItem(prefix+key);return value==null?fallback:JSON.parse(value);}catch{return fallback;}};
    const write=(key,value)=>{try{storage.setItem(prefix+key,JSON.stringify(value));return true;}catch{return false;}};
    const remove=key=>{try{storage.removeItem(prefix+key);}catch{}};
    const state={online:isOnline(),syncing:false,session:false,error:'',lastSync:read('lastSync',null),pending:0,rejected:0};
    /** Receipt photos waiting for their expense to reach the server (#835): too heavy for localStorage, lost on reload unless the shell keeps them. */
    const photos=options.photos||new Map();
    const outbox=()=>{const rows=read('outbox',[]);return Array.isArray(rows)?rows:[];};
    function saveOutbox(rows){if(!write('outbox',rows))throw Error('Mémoire de l’appareil pleine : la saisie n’a pas été enregistrée.');}
    function snapshot(){const rows=outbox();state.pending=rows.filter(row=>row.state==='pending').length+[...photos.values()].filter(row=>row.state==='waiting').length;state.rejected=rows.filter(row=>row.state==='rejected').length;return {...state};}
    function emit(detail={}){const value={...snapshot(),...detail};for(const listener of listeners)listener(value);}
    function setOnline(value){if(state.online!==value){state.online=value;emit();}}
    function deviceId(){let id=read('device','');if(!id){id=uuid();write('device',id);}return id;}
    async function renewNonce(){
      if(!nonceUrl)return false;
      try{const response=await send(nonceUrl.href,{credentials:'same-origin',cache:'no-store'}),text=String(await response.text()).trim();if(response.ok&&/^[a-f0-9]{10}$/i.test(text)){nonce=text;return true;}}catch{}
      return false;
    }
    async function api(path,{method='GET',body,signal,retry=true}={}){
      const url=new URL(path,restUrl),form=typeof FormData!=='undefined'&&body instanceof FormData;let response,data=null;
      try{response=await send(url.href,{method,credentials:'same-origin',cache:'no-store',signal,headers:{'X-WP-Nonce':nonce,...(body&&!form?{'Content-Type':'application/json'}:{})},body:form?body:body?JSON.stringify(body):undefined});}
      catch(error){if(error.name==='AbortError')throw error;setOnline(false);throw Object.assign(Error('Réseau indisponible.'),{offline:true});}
      setOnline(true);try{data=await response.json();}catch{}
      // A page left open overnight keeps its session but its REST nonce expires.
      if(response.status===403&&data?.code==='rest_cookie_invalid_nonce'){
        if(retry&&await renewNonce())return api(path,{method,body,signal,retry:false});
        state.session=true;throw Object.assign(Error(message(401)),{status:401,code:data.code,data});
      }
      if(response.status===401)state.session=true;
      if(!response.ok)throw Object.assign(Error(message(response.status,data)),{status:response.status,code:data?.code||'',data});
      state.session=false;return data;
    }
    const cachedTrips=()=>read('trips',null),cachedPacket=id=>read('packet:'+Number(id),null),cachedCash=()=>read('caisse',null);
    /** « Ma caisse » (#1374): the first page is kept on this device for weak network; a later page of history is not. */
    async function cash(signal,offset=0){
      offset=Math.max(0,Number(offset)||0);
      const data=await api('field/caisse'+(offset?'?offset='+offset:''),{signal});
      if(offset)return {data,fetchedAt:now().toISOString()};
      const value={data,fetchedAt:now().toISOString()};write('caisse',value);markSynced();return value;
    }
    /** « À jour · time » is the last exchange with the office: a download counts as much as a send. */
    function markSynced(){state.lastSync=now().toISOString();write('lastSync',state.lastSync);emit();}
    async function trips(signal){
      const rows=await api('field/editions',{signal}),value={rows:Array.isArray(rows)?rows:[],fetchedAt:now().toISOString()};
      write('trips',value);markSynced();
      // A trip no longer assigned leaves this device, unless entries for it still wait.
      const keep=new Set([...value.rows.map(row=>Number(row.id)),...outbox().map(row=>row.editionId)]);
      const stored=read('packets',[]);for(const id of stored)if(!keep.has(id))remove('packet:'+id);
      write('packets',stored.filter(id=>keep.has(id)));
      return value;
    }
    /**
     * The fresh packet, with the office changes since the accompagnateur last acknowledged it.
     * With nothing to report, the baseline moves to the fresh packet: a baseline saved before a
     * packet key existed would otherwise hide every later change of that key.
     */
    async function packet(id,signal){
      id=Number(id);const fresh=await api('field/editions/'+id+'/packet',{signal}),previous=cachedPacket(id);
      const entry={packet:fresh,fetchedAt:now().toISOString(),seen:previous?.seen&&diff(previous.seen,fresh).length?previous.seen:fresh};
      const stored=write('packet:'+id,entry);markSynced();
      if(stored){const ids=new Set(read('packets',[]));ids.add(id);write('packets',[...ids]);}
      return {...entry,stored,changes:diff(entry.seen,fresh)};
    }
    /** A scanned ticket's traveller, their trip and its leaders (#1283); asked each time, never kept on the device. */
    const ticket=(id,signal)=>api('field/billets/'+Number(id),{signal});
    function acknowledge(id){const entry=cachedPacket(id);if(entry){entry.seen=entry.packet;write('packet:'+Number(id),entry);}}
    function cached(id){const entry=cachedPacket(id);return entry?{...entry,stored:true,changes:diff(entry.seen,entry.packet)}:null;}
    /** Keeps a field entry on this device first; it is sent as soon as the network allows. */
    function record(editionId,type,payload){
      const event={uuid:uuid(),editionId:Number(editionId),type:String(type),payload:payload||{},recorded_at:localIso(now()),state:'pending'};
      const rows=outbox();rows.push(event);saveOutbox(rows);emit();void flush();return event;
    }
    /** Several entries at once (one activity for several clients, #834): all are kept, or none. */
    function recordAll(editionId,entries){
      const at=localIso(now()),events=entries.map(({type,payload})=>({uuid:uuid(),editionId:Number(editionId),type:String(type),payload:payload||{},recorded_at:at,state:'pending'}));
      if(!events.length)return events;
      const rows=outbox();rows.push(...events);saveOutbox(rows);emit();void flush();return events;
    }
    const pending=editionId=>outbox().filter(row=>row.editionId===Number(editionId));
    function dismiss(id){saveOutbox(outbox().filter(row=>!(row.uuid===id&&row.state==='rejected')));emit();}
    /**
     * Accepted checks, providers called (#836), consignes (#832), cash entries (#833), activities (#834),
     * expenses (#835) with their cancellations, kit ticks (#1057), traveller states and departure places (#1059) also update this device's copy of the trip, so it never shows the old state until the next
     * download. The paid, reste dû and amount spent move as the server moves them (2026-12-08), so an entry once sent
     * keeps its effect on the screen; the next download replaces them with the server's.
     */
    function project(rows){
      const editions=new Map();
      for(const row of rows){if(!CHECKS[row.type]&&!['check_appel','consigne','encaissement','activite','charge','annulation','check_materiel','etat','ville_depart'].includes(row.type))continue;if(!editions.has(row.editionId))editions.set(row.editionId,[]);editions.get(row.editionId).push(row);}
      for(const [id,changes] of editions){
        const entry=cachedPacket(id);if(!entry?.packet)continue;
        const edition=entry.packet.edition||{},people=entry.packet.participants||[];
        for(const row of changes){
          const payload=row.payload||{},field=CHECKS[row.type];
          if(field){for(const person of entry.packet.participants||[])if(Number(person.lead_id)===Number(payload.lead_id))person[field]=!!payload.value;continue;}
          // One call reaches the provider: every line of that provider in that role is called.
          if(row.type==='check_appel'){for(const line of [...(entry.packet.prestataires||[]),...(entry.packet.prestataires_activites||[])])if(line.role===payload.role&&Number(line.prestataire_id)===Number(payload.prestataire_id))line.check_appel=!!payload.value;continue;}
          if(row.type==='encaissement'){
            const person=(entry.packet.participants||[]).find(item=>Number(item.lead_id)===Number(payload.lead_id));
            if(Array.isArray(person?.encaissements)&&!person.encaissements.some(item=>item.id===row.uuid)){person.encaissements.push({id:row.uuid,source:'terrain',type:payload.type||'reliquat',montant:Number(payload.montant),mode:payload.mode||'espece',compte:payload.compte||null,note:payload.note||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null});moveCash(person,payload.type||'reliquat',Number(payload.montant));}
            continue;
          }
          if(row.type==='activite'){
            const person=(entry.packet.participants||[]).find(item=>Number(item.lead_id)===Number(payload.lead_id));
            if(Array.isArray(person?.activites)&&!person.activites.some(item=>item.id===row.uuid)){person.activites.push({id:row.uuid,activite:String(payload.activite||''),prix:Number(payload.prix),prix_achat:payload.prix_achat==null?null:Number(payload.prix_achat),engage_id:payload.engage_id||null,lot:payload.lot||null,recorded_at:row.recorded_at,annule:false,raison_annulation:null});moveActivity(person,Number(payload.prix));}
            continue;
          }
          if(row.type==='charge'){
            if(Array.isArray(entry.packet.charges)&&!entry.packet.charges.some(item=>item.id===row.uuid)){entry.packet.charges.push({id:row.uuid,categorie:String(payload.categorie||'autre'),libelle:String(payload.libelle||''),montant:Number(payload.montant),engage_id:payload.engage_id||null,note:payload.note||null,recu:null,recorded_at:row.recorded_at,annule:false,raison_annulation:null});moveCharges(edition,Number(payload.montant));}
            continue;
          }
          if(row.type==='check_materiel'){for(const item of entry.packet.preparation?.materiel||[])if(item.id===String(payload.materiel_id)){item.fait=!!payload.value;item.fait_at=payload.value?row.recorded_at:null;}continue;}
          if(row.type==='etat'){for(const person of entry.packet.participants||[])if(Number(person.lead_id)===Number(payload.lead_id)){
            // The mark's time, as the server keeps it (#1338): the same mark keeps its first time.
            const value=String(payload.value||'');person.etat_depuis=!value?null:person.etat===value&&person.etat_depuis?person.etat_depuis:(payload.depuis||row.recorded_at||null);person.etat=value;}continue;}
          // The departure place is the field's own change: the office-change baseline moves with it.
          if(row.type==='ville_depart'){for(const person of [...(entry.packet.participants||[]),...(entry.seen?.participants||[])])if(Number(person.lead_id)===Number(payload.lead_id))person.ville_depart=String(payload.value||'');continue;}
          if(row.type==='annulation'){
            const target=String(payload.target_uuid),cancel=item=>{if(item.id!==target||item.annule)return false;item.annule=true;item.raison_annulation=payload.raison||null;return true;};
            for(const person of people){for(const item of person.encaissements||[])if(cancel(item))moveCash(person,item.type,-Number(item.montant));for(const item of person.activites||[])if(cancel(item))moveActivity(person,-Number(item.prix));}
            for(const item of entry.packet.charges||[])if(cancel(item))moveCharges(edition,-Number(item.montant));
            continue;
          }
          for(const step of entry.packet.programme||[])for(const item of step.consignes||[])if(item.id&&item.id===String(payload.consigne_id)){item.fait=!!payload.value;item.fait_at=payload.value?row.recorded_at:null;}
        }
        write('packet:'+id,entry);
      }
    }
    const round=value=>Math.round(Number(value||0)*100)/100;
    /** A payment moves the traveller's balances as MoneyService does: an activity payment the activities, an extra nothing, anything else the trip. */
    function moveCash(person,type,amount){
      if(!Number.isFinite(amount)||!('reliquat_du' in person))return;
      const staff=person.type==='staff';
      if(type==='activite'){person.activites_paye=round(Number(person.activites_paye||0)+amount);if(!staff)person.activites_du=round(Number(person.activites_du||0)-amount);}
      else if(type!=='extra'){person.total_paye=round(Number(person.total_paye||0)+amount);if(!staff)person.reliquat_du=round(Number(person.reliquat_du||0)-amount);}
      person.reste_total=round(Number(person.reliquat_du||0)+Number(person.activites_du||0));
    }
    /** An activity noted (or cancelled) adds its price to what the traveller owes for activities. */
    function moveActivity(person,price){
      if(!Number.isFinite(price)||!('activites_du' in person))return;
      person.activites_total=round(Number(person.activites_total||0)+price);
      if(person.type!=='staff')person.activites_du=round(Number(person.activites_du||0)+price);
      person.reste_total=round(Number(person.reliquat_du||0)+Number(person.activites_du||0));
    }
    function moveCharges(edition,amount){if(Number.isFinite(amount)&&'total_charges' in edition)edition.total_charges=round(Number(edition.total_charges||0)+amount);}
    /** Re-reads the outbox before each write, so entries recorded meanwhile (or in another tab) stay. */
    function settle(batch,result,fallback){
      const done=new Set([...(result?.accepted||[]),...(result?.duplicates||[])].map(String)),reasons=new Map((result?.rejected||[]).filter(row=>row?.uuid).map(row=>[String(row.uuid),String(row.reason||fallback||'refusé')]));
      if(fallback)for(const event of batch)if(!done.has(event.uuid)&&!reasons.has(event.uuid))reasons.set(event.uuid,fallback);
      const rows=outbox();project(rows.filter(row=>done.has(row.uuid)));
      saveOutbox(rows.flatMap(row=>done.has(row.uuid)?[]:reasons.has(row.uuid)?[{...row,state:'rejected',reason:reasons.get(row.uuid)}]:[row]));
      return done.size>0;
    }
    function retryLater(){clearTimeout(timer);if(destroyed)return;timer=setTimeout(()=>{timer=0;void flush();},RETRY[Math.min(attempt,RETRY.length-1)]);attempt++;}
    async function sendPending(){
      const synced=new Set(),events=outbox().filter(row=>row.state==='pending');
      if(!events.length)return synced;
      if(!isOnline()){state.online=false;return synced;}
      state.syncing=true;emit();
      const editions=new Map();for(const event of events){if(!editions.has(event.editionId))editions.set(event.editionId,[]);editions.get(event.editionId).push(event);}
      for(const [editionId,rows] of editions)for(let start=0;start<rows.length;start+=BATCH){
        const batch=rows.slice(start,start+BATCH);let result;
        // Trip 0 holds the cash steps (#1374), sent to the person's own route.
        const path=editionId?'field/editions/'+editionId+'/events':'field/caisse/events';
        try{result=await api(path,{method:'POST',body:{device_id:deviceId(),app_version:appVersion,events:batch.map(({uuid,type,recorded_at,payload})=>({uuid,type,recorded_at,payload}))}});}
        catch(error){
          if(error.status===409){if(settle(batch,error.data,'edition_cloturee'))synced.add(editionId);continue;}
          if(error.status===403||error.status===404){settle(batch,null,'acces_refuse');continue;}
          // Network, session or server trouble: the entries stay and are sent later.
          state.error=error.offline||state.session?'':error.message;retryLater();return synced;
        }
        if(settle(batch,result))synced.add(editionId);
      }
      attempt=0;state.error='';state.lastSync=now().toISOString();write('lastSync',state.lastSync);
      return synced;
    }
    /** Keeps a receipt photo for an expense; it is sent once the expense is on the server. A new photo replaces one not sent yet. */
    function attachReceipt(editionId,chargeId,photo,name){
      photos.set(String(chargeId),{editionId:Number(editionId),charge:String(chargeId),photo,name:String(name||photo?.name||'recu.jpg'),state:'waiting',error:''});
      emit();void flush();
    }
    /** Receipts of a trip (all trips without an id) still on this device: `waiting` to be sent, or `failed` with the server's reason. */
    const receipts=editionId=>[...photos.values()].filter(row=>editionId==null||row.editionId===Number(editionId)).map(({photo,...row})=>row);
    function dropReceipt(chargeId){if(photos.delete(String(chargeId)))emit();}
    /** A sent receipt shows on this device's copy of the trip until the next download. */
    function receiptSent(row,recu){
      const entry=cachedPacket(row.editionId),charge=Array.isArray(entry?.packet?.charges)?entry.packet.charges.find(item=>item.id===row.charge):null;
      if(charge&&recu){charge.recu=recu;write('packet:'+row.editionId,entry);}
    }
    /** Sends the receipts whose expense the server accepted; one whose expense was refused is dropped. */
    async function sendReceipts(synced){
      const events=new Map(outbox().map(row=>[row.uuid,row.state])),ready=[];
      for(const row of photos.values()){if(row.state!=='waiting'||events.get(row.charge)==='pending')continue;if(events.get(row.charge)==='rejected')photos.delete(row.charge);else ready.push(row);}
      if(!ready.length)return synced;
      if(!isOnline()){state.online=false;return synced;}
      state.syncing=true;emit();
      for(const row of ready){
        const body=new FormData();body.append('charge_uuid',row.charge);body.append('photo',row.photo,row.name);
        try{const result=await api('field/editions/'+row.editionId+'/charge-photo',{method:'POST',body});photos.delete(row.charge);receiptSent(row,result?.recu);synced.add(row.editionId);}
        catch(error){
          // A cancelled expense needs no receipt; a refused photo waits for another one.
          if(error.status===409){photos.delete(row.charge);continue;}
          if([400,404,413,415].includes(error.status)){Object.assign(row,{state:'failed',error:error.message});continue;}
          state.error=error.offline||state.session?'':error.message;retryLater();return synced;
        }
      }
      attempt=0;state.error='';
      return synced;
    }
    /** A flush asked for during another one runs right after it, so no new entry waits for the timer. */
    function flush(){
      if(flushing)return queued??=flushing.then(()=>{queued=null;return flush();});
      const run=async()=>{const tries=attempt,synced=await sendPending();return attempt>tries?synced:sendReceipts(synced);};
      flushing=(async()=>{
        let synced=new Set();
        try{synced=await (locks?.request?locks.request('triplan-field-sync:'+userId,run):run());}
        catch(error){state.error=error.message;}
        finally{state.syncing=false;flushing=null;emit({synced:[...synced]});}
        return synced;
      })();
      return flushing;
    }
    /**
     * Closes the trip for the office (#837, #1063) with what was paid to each provider and a comment. Online only,
     * once every entry and receipt of the trip has left this device: the office then reads the totals the
     * accompagnateur saw. Returns the server's alerts.
     */
    async function submit(editionId,body={}){
      editionId=Number(editionId);
      // A cash step of this trip still waiting (a transfer to the treasurer, #1374) also waits for the network.
      if(outbox().some(row=>row.state==='pending'&&(row.editionId===editionId||!row.editionId&&Number(row.payload?.edition_id)===editionId))||[...photos.values()].some(row=>row.editionId===editionId&&row.state==='waiting'))throw Object.assign(Error('Des saisies de ce voyage attendent encore l’envoi.'),{code:'saisies_en_attente'});
      const result=await api('field/editions/'+editionId+'/soumettre',{method:'POST',body:body||{}});
      markSynced();return result;
    }
    function subscribe(listener){listeners.add(listener);listener(snapshot());return ()=>listeners.delete(listener);}
    const online=()=>{state.online=true;attempt=0;clearTimeout(timer);timer=0;void flush();},offline=()=>{state.online=false;emit();},visible=()=>{if(!document.hidden)void flush();};
    const storageEvent=event=>{if(event.key===prefix+'outbox')emit();};
    window.addEventListener('online',online);window.addEventListener('offline',offline);window.addEventListener('storage',storageEvent);document.addEventListener('visibilitychange',visible);
    const heartbeat=setInterval(()=>{if(snapshot().pending&&!flushing&&!timer)void flush();},30000);
    function destroy(){destroyed=true;clearTimeout(timer);clearInterval(heartbeat);listeners.clear();window.removeEventListener('online',online);window.removeEventListener('offline',offline);window.removeEventListener('storage',storageEvent);document.removeEventListener('visibilitychange',visible);}
    return {state:snapshot,subscribe,trips,cachedTrips,cash,cachedCash,packet,ticket,cached,acknowledge,record,recordAll,newId:()=>uuid(),pending,dismiss,attachReceipt,receipts,dropReceipt,flush,submit,destroy};
  }
  window.TriplanFieldSync={create,diff,localIso};
})();
