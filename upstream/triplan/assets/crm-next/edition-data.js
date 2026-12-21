/* Office edition transport. Existing services own capacity, prices and assignments. */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const array=value=>Array.isArray(value)?value:[];
  const clone=value=>JSON.parse(JSON.stringify(value));
  const text=value=>value==null?'':String(value);
  const number=value=>value==null||value===''||typeof value==='boolean'?null:Number.isFinite(Number(value))?Number(value):null;
  const bool=value=>value===true||value===1||value==='1'||value==='true';
  const id=value=>{const result=Number(value);if(!Number.isSafeInteger(result)||result<=0)throw new Error('Identifiant d’édition invalide.');return result;};
  const localDay=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const date=value=>window.TriplanNextFormat?.isoDate(value)||(/^\d{4}-\d{2}-\d{2}$/.test(text(value))?text(value):'');
  const uuid=()=>window.crypto.randomUUID?.()||[...window.crypto.getRandomValues(new Uint8Array(16))].map(value=>value.toString(16).padStart(2,'0')).join('');
  const readToken=uuid();
  const fields=new Set(['places','price','advance','singleSupplement','notes','status','team','transport','hebergement','guide']);
  // Trip types (#512): group trips keep their destination colour; private YouVIP and Business trips use their own.
  const tripKinds={group_trip:{label:'Voyage en groupe',plural:'Voyages en groupe',icon:'people-group',color:'#1b98a2'},youvip:{label:'YouVIP',plural:'YouVIP',icon:'gem',color:'#7c5cc4'},business:{label:'Business',plural:'Business',icon:'briefcase',color:'#b45309'}};
  const kindOf=row=>Object.hasOwn(tripKinds,row?.kind)?row.kind:'group_trip';
  const statusLabels={youvip:'YouVIP',business:'Business',available:'En vente',unavailable:'Hors vente',current:'En cours',ended:'Terminée',canceled:'Annulée',trash:'Corbeille',draft:'Brouillon',upcoming:'À venir'};
  function failure(message,properties={}) {return Object.assign(new Error(message),properties);}
  async function transport(action,values={},options={}) {
    const config=window.TriplanNextConfig||{};
    if(!config.ajaxUrl||!config.nonce)throw failure('Session indisponible. Reconnectez-vous.');
    const url=new URL(config.ajaxUrl,location.href);
    if(url.origin!==location.origin)throw failure('La source de données doit appartenir à cet environnement.');
    const body=new URLSearchParams({action,nonce:options.nonce||config.nonce});
    Object.entries(values).forEach(([key,value])=>{if(value!==undefined&&value!==null)body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    const method=options.method||'POST';if(method==='GET')url.search=body.toString();
    let response,envelope;
    try {
      response=await nativeFetch(url.href,{method,credentials:'same-origin',cache:'no-store',signal:options.signal,...(options.keepalive?{keepalive:true}:{}),...(method==='POST'?{body}:{})});
      envelope=await response.json();
    } catch(error) {
      if(error.name==='AbortError'&&!options.write)throw error;
      throw failure(options.write?'L’enregistrement n’a pas pu être confirmé. Vérifiez la fiche avant de réessayer.':'Connexion ou réponse indisponible. Réessayez.',{cause:error,...(options.write?{saved:true,uncertain:true}:{})});
    }
    if(!response.ok||envelope?.success!==true)throw failure(text(envelope?.data?.message)||([401,403].includes(response.status)?'Accès refusé ou session expirée. Reconnectez-vous.':'Impossible de charger les éditions. Réessayez.'),{status:response.status,code:envelope?.data?.code,data:envelope?.data,...(options.write&&response.status>=500?{saved:true,uncertain:true}:{})});
    const data=envelope.data;
    if(!data||typeof data!=='object')throw failure('Réponse des éditions incomplète.',options.write?{saved:true,uncertain:true}:{});
    let revisions={};try {revisions=object(JSON.parse(response.headers?.get('X-Triplan-Record-Revisions')||'{}'));}catch{}
    Object.defineProperty(data,'__revisions',{value:revisions});return data;
  }
  function claimsFor(ids,claims) {
    const selected={};
    [...new Set(ids.map(id))].forEach(key=>{
      const claim=object(claims?.[key]);
      if(typeof claim.token!=='string'||!claim.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision))||Number(claim.revision)<0)throw failure('Reprenez la modification de chaque édition concernée avant d’enregistrer.',{status:409});
      selected[key]={token:claim.token,revision:Number(claim.revision)};
    });return selected;
  }
  function model(raw,revisions={}) {
    if(!raw||typeof raw!=='object')throw failure('Édition incomplète.');
    const row=clone(raw),snapshot=raw.editData?clone(raw.editData):clone(raw),editionId=id(row.id),start=date(row.start||row.date),lifecycle=text(row.lifecycle_status);
    delete row.editData;
    const sale=Object.hasOwn(row,'sale_status')?row.sale_status:(Object.hasOwn(row,'saleStatus')?row.saleStatus:null);
    const kind=kindOf(row),privateTrip=kind!=='group_trip';
    // Private YouVIP and Business trips (#512) are never on sale: their status shows the trip type instead.
    const category=row.post_status==='trash'?'trash':['draft','private','pending'].includes(row.post_status)?'draft':privateTrip?kind:['current','ended','canceled'].includes(lifecycle)?lifecycle:text(sale||row.status||lifecycle);
    const trip=text(row.short_title||row.trip||row.title);
    // Tables show « YouVIP - lieu » / « Business - lieu »; calendars show the place after the type icon.
    const tripLabel=privateTrip?tripKinds[kind].label+' - '+(text(row.place)||trip):trip;
    // The calendar end is exclusive, the day after the trip's last day: departure + duration for a group trip, the
    // recorded end + 1 for a private one. The record shows the last day (7 → 9 January for 3 days from the 7th, D-16, #1463).
    const end=date(row.end)||start,lastDay=end>start?localDay(new Date(new Date(end+'T12:00:00').getTime()-864e5)):end;
    return {...row,id:editionId,trip,tripLabel,name:trip,date:start,start,end,lastDay,destinationId:number(row.destination_id),
      capacity:number(row.places),places:number(row.places),reservations:number(row.reservations),confirmed:number(row.confirmed),available:number(row.available),availableForSale:number(row.available_insite),newCount:number(row.newCount??row.new),notPaid:number(row.notPaid??row.not_paid),
      statusCategory:category,statusLabel:statusLabels[category]||category,kind,privateTrip,kindLabel:tripKinds[kind].label,place:text(row.place),tripLead:number(row.tripLead),tripLeadLabel:text(row.tripLeadLabel),saleStatus:sale,isPast:bool(row.is_past),onSale:sale==='available',published:row.post_status==='publish',trashed:row.post_status==='trash',
      price:row.price??null,singleSupplement:row.singleSupplement??null,differentPrice:bool(row.differentPrice??row.different_price),destinationPrice:number(row.destinationPrice??row.destination_price),destinationAdvance:number(row.destinationAdvance),advanceOverride:row.advanceOverride??row.advance_override??'',
      notes:text(row.notes),featured:bool(row.featured),teamPlanning:object(row.teamPlanning),teamAssignments:object(row.teamAssignments),
      transports:array(row.transports),hebergements:array(row.hebergements),guides:array(row.guides),customOptions:array(row.customOptions),whatsapp_group:row.whatsapp_group?object(row.whatsapp_group):null,
      canManage:window.TriplanNextConfig?.canEditEditions===true,canEdit:window.TriplanNextConfig?.canEditEditions===true&&row.post_status!=='trash',canDelete:window.TriplanNextConfig?.canDeleteEditions===true,
      editData:snapshot,revisions:{...object(row.revisions),...revisions}};
  }
  async function list({start,end,signal}={}) {
    if((start&&!date(start))||(end&&!date(end))||(start&&end&&start>end))throw failure('Période des éditions invalide.');
    if(Boolean(start)!==Boolean(end))throw failure('Choisissez le début et la fin de la période.');
    const result=await transport(start?'get_editions_by_date_range':'get_future_editions',start?{start_date:start,end_date:end}:{},{method:'GET',signal});
    if(!Array.isArray(result))throw failure('La liste des éditions est incomplète.');return result.map(row=>model(row));
  }
  async function presence(operation,values={},options={}) {
    const nonce=window.TriplanNextConfig?.presenceNonce;if(!nonce)throw failure('Session de modification indisponible. Reconnectez-vous.');
    return transport('triplan_record_presence',{operation,...values},{...options,nonce});
  }
  async function edition(editionId,{signal,token=readToken}={}) {
    const result=await presence('edition',{object_id:id(editionId),token},{signal});
    if(!result.edition||result.revision==null||!Number.isSafeInteger(Number(result.revision)))throw failure('La version de cette édition est indisponible.');
    return model(result.edition,{[editionId]:Number(result.revision)});
  }
  function fieldName(field) {if(!fields.has(field))throw failure('Ce champ d’édition n’est pas modifiable ici.');return field;}
  async function context(editionId,field,{signal,reconcile=false}={}) {
    const result=await transport('triplan_edition_table_context',{id:id(editionId),field:fieldName(field),operation:'read',input:{reconcile}},{signal});
    if(!result.version||!Object.hasOwn(result,'value'))throw failure('Le contexte de modification est incomplet.');
    if(result.editions)result.editions=result.editions.map(row=>model(row));return result;
  }
  async function preload(ids,{signal}={}) {
    const selected=[...new Set(ids.map(id))];if(!selected.length||selected.length>12)throw failure('Chargez de 1 à 12 éditions à la fois.');
    const result=await transport('triplan_edition_table_context',{operation:'preload',input:{ids:selected}},{signal});
    if(!Array.isArray(result.contexts))throw failure('Les contextes des éditions sont incomplets.');return result;
  }
  async function save(editionId,field,input,{claims,signal}={}) {
    editionId=id(editionId);fieldName(field);if(!input||typeof input.version!=='string'||!input.version)throw failure('Rouvrez le champ pour charger sa version actuelle.');
    const ids=[...new Set([editionId,...array(input.editionIds).map(id)])];
    const result=await transport('triplan_edition_table',{id:editionId,field,operation:'save',input,edition_ids:ids,_crm_presence:claimsFor(ids,claims)},{signal,write:true});
    if(!Array.isArray(result.editions)||!result.context?.version)throw failure('Enregistrement reçu, mais la fiche doit être relue.',{saved:true,uncertain:true});
    return {...result,editions:result.editions.map(row=>model(row,result.__revisions)),revisions:result.__revisions};
  }
  async function publish(editionId,published,version,{claims,signal}={}) {
    if(typeof published!=='boolean'||!version)throw failure('Publication du planning invalide.');
    const result=await transport('triplan_next_edition',{operation:'planning',id:id(editionId),published:published?'1':'0',version,_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    return {...result,revisions:{...result.__revisions,...object(result.revisions)}};
  }
  const request=(editionId,field,operation='read',input={},options={})=>operation==='preload'?preload(input.ids,options):operation==='save'?save(editionId,field,input,options):context(editionId,field,{...options,reconcile:input.reconcile===true});
  const createLookup=({kind='destination',search='',parent=0,page=1,signal}={})=>transport('triplan_creation_lookup',{type:'edition',kind,search,parent,page},{signal});
  async function create(payload,{requestId,signal}={}) {
    if(!/^[a-zA-Z0-9-]{20,80}$/.test(requestId||''))throw failure('Conservez un identifiant unique pour cette création.');
    return transport('triplan_create_object',{type:'edition',payload,request_id:requestId},{signal,write:true});
  }
  const settingsContext=(editionId,options={})=>transport('triplan_next_edition',{operation:'settings_context',id:id(editionId)},options);
  async function saveSettings(editionId,patch,{version,claims,signal}={}) {
    const result=await transport('triplan_next_edition',{operation:'settings_save',id:id(editionId),input:{...patch,version},_crm_presence:claimsFor([editionId,...Object.keys(claims||{})],claims)},{signal,write:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  const privateContext=(editionId,options={})=>transport('triplan_next_edition',{operation:'private_context',id:id(editionId)},options);
  const privateDefaults=(leadId,options={})=>transport('triplan_next_edition',{operation:'private_defaults',lead_id:id(leadId)},options);
  async function savePrivate(editionId,patch,{version,claims,signal}={}) {
    const result=await transport('triplan_next_edition',{operation:'private_save',id:id(editionId),input:{...patch,version},_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  // Field programme steps and consignes (#832); the version ignores what the field ticked.
  const programmeContext=(editionId,options={})=>transport('triplan_next_edition',{operation:'programme_context',id:id(editionId)},options);
  /** Cash the field collected on the trip, each client's paid and reste dû (#833); read-only. */
  const fieldPayments=(editionId,options={})=>transport('triplan_next_edition',{operation:'field_payments',id:id(editionId)},options);
  const fieldActivities=(editionId,options={})=>transport('triplan_next_edition',{operation:'field_activities',id:id(editionId)},options);
  const fieldCalls=(editionId,options={})=>transport('triplan_next_edition',{operation:'field_calls',id:id(editionId)},options);
  /** The trip's expenses with their receipts, per category, against the budget (#835); only the budget is written. */
  const fieldExpenses=(editionId,options={})=>transport('triplan_next_edition',{operation:'field_expenses',id:id(editionId)},options);
  /** The trip's bilan: entrées, expenses by category, difference, reste à encaisser, alerts and statut (#837). */
  const fieldBilan=(editionId,options={})=>transport('triplan_next_edition',{operation:'field_bilan',id:id(editionId)},options);
  /** The organisation validates the submitted bilan (`valide`), then closes the trip (`cloture`); the version is the bilan read. */
  async function saveFieldStatut(editionId,statut,{version,claims,signal}={}) {
    if(typeof version!=='string'||!version)throw failure('Relisez le bilan avant de décider.');
    const result=await transport('triplan_next_edition',{operation:'field_statut_save',id:id(editionId),input:{statut,version},_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    if(!result.context?.statut)throw failure('Décision enregistrée, mais le bilan doit être relu.',{saved:true,uncertain:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  async function saveFieldBudget(editionId,budget,{version,claims,signal}={}) {
    if(typeof version!=='string'||!version)throw failure('Relisez les dépenses pour charger le budget actuel.');
    const result=await transport('triplan_next_edition',{operation:'field_budget_save',id:id(editionId),input:{budget,version},_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    if(!result.context?.totaux)throw failure('Budget enregistré, mais il doit être relu.',{saved:true,uncertain:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  async function saveProgramme(editionId,steps,{version,claims,signal}={}) {
    if(!Array.isArray(steps)||typeof version!=='string'||!version)throw failure('Rouvrez le programme pour charger sa version actuelle.');
    const result=await transport('triplan_next_edition',{operation:'programme_save',id:id(editionId),input:{steps,version},_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    if(!Array.isArray(result.context?.steps))throw failure('Programme enregistré, mais il doit être relu.',{saved:true,uncertain:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  const trashContext=(editionId,options={})=>transport('triplan_next_edition',{operation:'trash_context',id:id(editionId)},options);
  async function trash(editionId,{version,restore=false,claims,signal}={}) {
    const result=await transport('triplan_next_edition',{operation:restore?'restore':'trash',id:id(editionId),version,_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  // « Annuler l’édition » and « Dupliquer » (#642): the classic panel's unchanged EditionCancellation and ObjectDuplication requests.
  const cancelPreview=(editionId,options={})=>transport('triplan_cancel_edition',{id:id(editionId),operation:'preview'},options);
  const cancel=(editionId,{version,signal}={})=>transport('triplan_cancel_edition',{id:id(editionId),operation:'cancel',version,confirmed:'1'},{signal,write:true});
  const duplicateSource=(editionId,options={})=>transport('triplan_creation_source',{type:'edition',source:id(editionId)},options);
  // « Renvoyer l’évaluation équipe » (#642): the classic TeamEvaluationResend preview, then one signed send per member.
  const evaluationResendPreview=(editionId,options={})=>transport('triplan_team_evaluation_resend',{operation:'preview',edition_id:id(editionId)},options);
  const evaluationResend=(preview,member,{signal}={})=>transport('triplan_team_evaluation_resend',{operation:'send',payload:preview.payload,signature:preview.signature,user_id:Number(member)},{signal,write:true});
  // Rooming (#642): the classic leads page's requests. The read can repair stale assignments; the save sends every room.
  // The rooms chosen in each linked hébergement's plan (#1165); each hébergement's choice has its own version.
  const rooms=(editionId,options={})=>transport('triplan_next_edition',{operation:'rooms',id:id(editionId)},options);
  async function saveRooms(editionId,provider,roomIds,{version,claims,signal}={}) {
    if(typeof version!=='string'||!version)throw failure('Relisez les chambres avant de les modifier.');
    const result=await transport('triplan_next_edition',{operation:'rooms_save',id:id(editionId),input:{provider:id(provider),rooms:array(roomIds).map(id),version},_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    if(!Array.isArray(result.context?.providers))throw failure('Chambres enregistrées, mais elles doivent être relues.',{saved:true,uncertain:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  const placement=(editionId,options={})=>transport('triplan_next_edition',{operation:'placement',id:id(editionId)},options);
  /** One hébergement's placement (#1166): [{room, people}] for the rooms holding someone, against its own version. */
  async function savePlacement(editionId,provider,rooms,{version,claims,signal}={}) {
    if(typeof version!=='string'||!version)throw failure('Relisez le placement avant de le modifier.');
    const input={provider:id(provider),rooms:array(rooms).map(row=>({room:id(row?.room),people:array(row?.people).map(String)})),version};
    const result=await transport('triplan_next_edition',{operation:'placement_save',id:id(editionId),input,_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
    if(!Array.isArray(result.context?.providers))throw failure('Placement enregistré, mais il doit être relu.',{saved:true,uncertain:true});
    return {...result,editions:array(result.editions).map(row=>model(row,result.revisions||result.__revisions))};
  }
  const rooming=(editionId,options={})=>transport('get_edition_rooming',{edition_id:id(editionId)},options);
  const saveRooming=(editionId,rooms,{claims,signal}={})=>transport('save_edition_rooming',{edition_id:id(editionId),rooms,_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
  const whatsappContext=(editionId,options={})=>transport('triplan_wa_group_read',{record_id:id(editionId)},options);
  const saveWhatsApp=(editionId,link,expected,{claims,signal}={})=>transport('triplan_wa_group_action',{record_id:id(editionId),operation:'save_link',link,expected,_crm_presence:claimsFor([editionId],claims)},{signal,write:true});
  const drivers=(providerId,options={})=>transport('triplan_provider_drivers',{provider_id:id(providerId),operation:'list'},options);
  async function travelers(editionId,options={}) {
    const result=await transport('get_leads_for_edition',{edition_id:id(editionId)},options);
    if(!Array.isArray(result.leads))throw failure('La liste des voyageurs est incomplète.');
    return {leads:result.leads.map(row=>({id:id(row.id),name:text(row.full_name),...(typeof row.checked_in==='boolean'?{checkedIn:row.checked_in}:{}),...(typeof row.field_state==='string'?{fieldState:row.field_state}:{})}))};
  }
  function calendarPalette(row) {
    const category=row.statusCategory||model(row).statusCategory;
    const color=category==='canceled'?'#cf5148':category==='ended'?'#2c9564':/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(row.color)?row.color:'#1b98a2';
    return {backgroundColor:color,borderColor:color,textColor:'#fff'};
  }
  window.TriplanNextEditions=window.PrototypeEditionData={install(){},model,mapEdition:model,list,edition,read:edition,presence,context,preload,save,request,publish,createLookup,create,settingsContext,saveSettings,privateContext,privateDefaults,savePrivate,tripKinds,kindOf,trashContext,trash,cancelPreview,cancel,duplicateSource,evaluationResendPreview,evaluationResend,rooms,saveRooms,placement,savePlacement,rooming,saveRooming,programmeContext,saveProgramme,fieldPayments,fieldActivities,fieldExpenses,fieldCalls,saveFieldBudget,fieldBilan,saveFieldStatut,whatsappContext,saveWhatsApp,drivers,travelers,localDay,calendarPalette,newRequestId:uuid};
  // Edition colours for the shared personal calendar.
  window.CrmNextHooks.provide('calendarPalette',calendarPalette);
})();
