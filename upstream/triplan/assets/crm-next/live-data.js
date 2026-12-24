/* Lead and contact data over the shared transport (transport.js). Existing server workflows remain authoritative for all writes. */
(() => {
  'use strict';
  const {read,presence,unavailable} = window.CrmNextTransport;
  const pipelines = {group:'group_trip',activity:'activity',product:'product',vip:'youvip',business:'team_building'};
  const statuses = {new:'Non traité',pending:'En cours',no_answer:'Pas de réponse',confirmed:'Confirmé',canceled:'Annulé',current_trip:'Voyage en cours',past_trip:'Voyage terminé',trash:'Corbeille'};
  // Labels for statuses that exist in one pipeline only, kept out of the shared filter list.
  const extraStatusLabels = {delivered:'Livré'};
  const statusAliases = {interested:'pending',lost:'no_answer',client:'confirmed',paid_overflow:'pending',current_activity:'current_trip',past_activity:'past_trip'};
  const payments = {paid:'Payé',unpaid:'En attente',refunded:'Remboursé',pending_validation:'Paiement à valider'};
  const roomLabels = {not_requested:'Non demandée',requested:'Demandée',confirmed:'Confirmée',unavailable:'Indisponible',cancelled:'Annulée'};
  const filterNames = {name:'full_name',trip:'short_title',payment:'paid',gender:'sex',reserved:'reservation_date',reservationTime:'reservation_time',room:'single_status'};
  const filterKeys = new Set(['id','full_name','first_name','last_name','email','phone','age','sex','short_title','reservation_date','reservation_time','date','departure','single_status','status','paid','first_payment_method','paiment_method','real_payment_method','explicit_source','utm_source','first_time','first_hike','client_note','sales_note','cancelation_reason','city','for','people','end_date','count','ca','voyage','organisation','activity_type','duration','requested_date']);
  const sortKeys = new Set(['id','full_name','first_name','last_name','email','phone','date','reservation_date','utm_source','city','for','people','organisation','activity_type','duration','requested_date','score']);
  const text = value => value == null ? '' : String(value);
  const array = value => Array.isArray(value) ? value : [];
  const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const clone = value => JSON.parse(JSON.stringify(value));
  // How likely an open request is to be paid (#992): from 0 to 100, with the reasons; null once nobody can pay it.
  const leadScore = value => {
    const score=object(value);
    return number(score.value)===null?null:{value:number(score.value),level:['high','medium'].includes(score.level)?score.level:'low',priority:score.priority===true,amount:number(score.amount)||0,base:number(score.base)||0,
      reasons:array(score.reasons).map(reason=>({label:text(reason.label),points:number(reason.points)||0}))};
  };
  // Readable origin of a lead and the pages viewed before its request (#706).
  const leadOrigin = value => ({
    rows: array(object(value).rows).map(row => ({label: text(object(row).label), value: text(object(row).value)})).filter(row => row.label && row.value),
    viewed: array(object(value).viewed).map(item => ({title: text(object(item).title), url: /^https?:\/\//.test(text(object(item).url)) ? text(item.url) : ''})).filter(item => item.title),
  });
  const number = value => value === null || value === undefined || (typeof value === 'string' && !value.trim()) || typeof value === 'boolean' ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  const bool = value => value === true || value === 1 || value === '1' || value === 'true';
  const id = value => { const result=Number(value); if(!Number.isSafeInteger(result)||result<=0)throw new Error('Identifiant invalide.'); return result; };
  const name = row => text(row.full_name || [row.first_name,row.last_name].filter(Boolean).join(' ')).trim();
  function isoDate(value) {
    if(window.TriplanNextFormat)return window.TriplanNextFormat.isoDate(value);
    const source=text(value).trim();
    if (/^\d{4}-\d{2}-\d{2}(?:[ T].*)?$/.test(source)) return source.slice(0,10);
    if (/^\d{8}$/.test(source)) return source.slice(0,4)+'-'+source.slice(4,6)+'-'+source.slice(6);
    const parts=source.match(/^(\d{2})\/(\d{2})\/(\d{4})(?: .*)?$/);
    return parts ? parts[3]+'-'+parts[2]+'-'+parts[1] : '';
  }
  const slug = (value,labels) => Object.keys(labels).find(key=>key===value||labels[key]===value) || text(value);
  const selection = (value,labels) => (Array.isArray(value)?value:text(value).split(',')).map(item=>slug(item,labels)).filter(Boolean).join(',');
  const genderLabel = value => ({m:'Homme',mr:'Homme',monsieur:'Homme',male:'Homme',homme:'Homme',f:'Femme',mme:'Femme',madame:'Femme',mlle:'Femme',mademoiselle:'Femme',female:'Femme',femme:'Femme'}[text(value).trim().toLowerCase().replace(/\.$/,'')]||text(value));
  // Server coupon state (LoyaltyAdmin::leadData); null when the user may not manage it.
  function loyaltyState(value) {
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const used=object(value.applied),points=object(used.points);
    return {contactId:number(value.contact_id),nonce:text(value.nonce),canApply:value.can_apply===true,
      coupons:array(value.coupons).map(item=>({id:number(item?.id),label:text(item?.label)})).filter(item=>item.id>0),
      applied:Object.keys(used).length?{label:text(used.label),redeemedAt:text(used.redeemed_at),gross:number(used.gross),discount:number(used.discount),total:number(used.total),
        points:Object.keys(points).length?{before:number(points.before),after:number(points.after)}:null}:null};
  }
  const genderCode = value => ({Homme:'M',Femme:'F'}[genderLabel(value)]||'');
  function filterValue(key,value) {
    const labels={status:statuses,paid:payments,sex:{M:'Homme',F:'Femme'},single_status:roomLabels}[key];
    if(!labels)return value;
    if(Array.isArray(value))return {type:'multi-select',values:value.map(item=>slug(item,labels))};
    if(value&&typeof value==='object')return {...value,...(Array.isArray(value.values)?{values:value.values.map(item=>slug(item,labels))}:{}),...(Object.hasOwn(value,'value')?{value:slug(value.value,labels)}:{})};
    return selection(value,labels);
  }
  function mapTransaction(row) {
    const method=text(row.method||row.payment_method),target=text(row.target||row.target_account||row.receiver);
    const methodLabels={cash:'Espèces',transfer:'Virement',online:'Carte bancaire',check:'Chèque',other:'Autre'};
    return {id:row.id,amount:number(row.amount),currency:text(row.currency),direction:text(row.direction),method,methodLabel:text(row.method_label||row.payment_method_label||methodLabels[method]||method),target,targetLabel:text(row.target_label||row.receiver_label||(target==='triplan'?'Triplan':target)),status:text(row.status),statusLabel:text(row.status_label||row.status),provider:text(row.provider),date:text(row.created_at||row.date),reference:text(row.reference||row.transaction_ref||row.transaction_id),author:text(row.author_name||row.user_name||row.author||row.executer),note:text(row.note||row.notes)};
  }
  // The unified message journal (#962) once its takeover of the old logs is done; the two logs until then.
  function journal(row) {
    const source=object(row.message_journal);
    return source.ready===true?source:null;
  }
  // A journal row; messageId opens its steps (message-timeline.js).
  const journalRows=log=>array(log.rows).map(item=>{const incoming=item.direction==='in';return {id:'message-'+item.id,messageId:number(item.id),channel:({whatsapp:'WhatsApp',instagram:'Instagram',messenger:'Messenger'})[item.channel]||'Email',incoming,title:text(incoming&&item.channel!=='email'?(item.text||item.title):item.title)||(({whatsapp:'Message WhatsApp',instagram:'Message Instagram',messenger:'Message Messenger'})[item.channel]||'Email'),date:text(item.created_at),source:text(item.source_label||item.source),status:text(item.status_label||item.status)};});
  function messages(row) {
    const log=journal(row);
    if(log)return journalRows(log);
    return [
      ...array(row.related_email_logs).map(log=>({id:'email-'+log.id,channel:'Email',title:text(log.subject||log.template_title),date:text(log.created_at),source:text(log.source_label||log.source),status:text(log.delivery_label||log.status_label||log.status)})),
      ...array(row.whatsapp_history?.rows).map(log=>({id:'whatsapp-'+log.id,channel:'WhatsApp',title:text(log.template_name||log.message_type),date:text(log.created_at),source:text(log.trigger_source),status:text(log.status)}))
    ].sort((a,b)=>b.date.localeCompare(a.date));
  }
  function mapLead(row,pipeline='group') {
    if(!row||typeof row!=='object')throw new Error('Format de lead invalide.');
    const raw=clone(row),rawData=object(row.lead_data),values=object(rawData.values),table=object(rawData.table);
    // The panel includes the current contact-aware table projection. Legacy top-level
    // values can be stale (especially age, gender and departure dates).
    row={...row,...table};
    ['first_name','last_name','email','phone','cin'].forEach(key=>{if(Object.hasOwn(values,key))row[key]=values[key];});
    const leadId=id(row.id),payment=object(row.payment),manual=object(row.manual_seat_block),family=object(row.family);
    const sourceStatus=text(row.status?.slug||row.status),statusSlug=statusAliases[sourceStatus]||sourceStatus,paymentSlug=text(table.payment_status??payment.payment_status??row.payment_status);
    const related=array(row.related_records);
    const familyRoot=number(family.root_id??row.related_root_id??related[0]?.related_root_id) || leadId;
    const familySize=number(family.size??row.related_group_size) ?? (Object.hasOwn(row,'related_records')?related.length+1:1);
    const familyNames=[{id:leadId,name:name(row),firstName:text(row.first_name)},...related.map(member=>({id:id(member.id),name:name(member),firstName:text(member.first_name),trashed:member.post_status==='trash'}))];
    if(family.primary_name&&!familyNames.some(member=>member.id===familyRoot))familyNames.unshift({id:familyRoot,name:text(family.primary_name)});
    const detail=Object.hasOwn(raw,'payment');
    const transactions=Object.hasOwn(payment,'transactions')?array(payment.transactions):array(row.transactions);
    const amount=number(payment.net_amount??row.amount_paid??row.amout);
    return {
      id:leadId,name:name(row),contactId:number(row.contact_id??rawData.contact_id),age:number(row.age),gender:genderLabel(values.gender??row.sex??row.gender),genderCode:genderCode(values.gender??row.sex??row.gender),
      firstName:text(row.first_name),lastName:text(row.last_name),birthday:isoDate(values.birthday??raw.birthday),cin:text(row.cin),
      pipeline:Object.keys(pipelines).find(key=>pipelines[key]===row.item_type)||pipeline,trip:text(row.short_title||row.voyage),
      // Activity bookings (#626): the detail payload carries the activity post as `edition`.
      activityId:(row.item_type==='activity'||pipeline==='activity')?number(raw.edition):null,option:text(raw.option),activityUrl:text(raw.item_link),
      // Shop orders (#627): server-priced lines, delivery place and the trip lead they came from.
      productLines:array(raw.product_lines).map(line=>({id:number(line.product_id),title:text(line.title),url:text(line.url),image:text(line.image),quantity:number(line.quantity),unitPrice:number(line.unit_price),total:number(line.total)})),
      // YouVIP stay details (#628): read-only request context next to the editable lead data.
      tripType:text(raw.trip_type),subject:text(raw.subject),
      productsTotal:number(raw.products_total),deliveryCity:text(raw.city),deliveryAddress:text(raw.adress),orderedAt:text(raw.date_and_time),relatedTripLeadId:number(raw.related_trip_lead_id),
      // Lead record extras (#632): the shop order bought with this trip and the coupon state.
      relatedProductLeadId:number(raw.related_product_lead_id),relatedProductCount:number(raw.related_product_count),loyalty:loyaltyState(raw.loyalty),
      date:isoDate(Object.hasOwn(table,'date_key')?table.date_key:row.date_key||row.unformatted_date||row.date||row.activity_date||row.requested_date_key),dateLabel:text(row.date),
      reserved:isoDate(row.reservation_date_key||row.date_and_time||row.reservation_date),reservationTime:text(row.reservation_time),
      ageSegment:text(row.age_segment),first_payment_method:text(row.first_payment_method),real_payment_method:text(row.real_payment_method),
      explicit_source:text(values.explicit_source??row.explicit_source),utm_source:text(row.utm_source),last_ad:text(row.last_ad),first_touch_at:text(row.first_touch_at),last_ad_at:text(row.last_ad_at),first_time:text(values.first_time??row.first_time),first_hike:text(values.first_hike??row.first_hike),
      custom_options:text(row.custom_options),customOptionRows:array(row.custom_option_rows),client_note:text(values.client_note??row.client_note??raw.notes),sales_note:text(row.sales_note??raw.inside_notes),cancelation_reason:text(row.cancelation_reason),
      whatsapp_group:Object.keys(object(row.whatsapp_group)).length?clone(row.whatsapp_group):null,
      city:text(row.city),for:text(row.for),people:text(row.people),end_date:isoDate(row.end_date),count:number(row.count),ca:number(row.ca),
      voyage:text(row.voyage),voyage_date:isoDate(row.voyage_date),voyage_id:number(row.voyage_id),voyage_edition_id:number(row.voyage_edition_id),
      organisation:text(row.organisation),activity_type:text(row.activity_type),duration:text(row.duration),requested_date:isoDate(row.requested_date_key||row.requested_date),
      departure:text(row.departure||row.lieu_depart||row.city),room:roomLabels[row.single_status]||text(row.single_status),singleStatus:text(row.single_status),
      status:statuses[statusSlug]||extraStatusLabels[statusSlug]||text(row.status?.name||statusSlug),statusSlug,payment:payments[paymentSlug]||paymentSlug,paymentLabel:payments[paymentSlug]||paymentSlug,paymentSlug,
      total:number(row.total_amount??row.total),paid:amount,serverPayment:detail?payment:null,transactions:transactions.map(mapTransaction),transactionsLoaded:Object.hasOwn(payment,'transactions')||Object.hasOwn(row,'transactions'),
      email:text(row.email),phone:text(row.phone),hold:Object.hasOwn(manual,'active')?bool(manual.active):null,canBlock:bool(manual.can_block),manualSeat:Object.keys(manual).length?manual:null,
      familyRootId:familyRoot,familySize,family:familySize,familyNames,familyMembers:familyNames,familyRootAvailable:family.root_available!==false,
      blacklisted:bool(row.blacklist),blacklistReason:text(row.blacklist_reason),trashed:row.post_status==='trash',
      note:text(table.sales_note??raw.inside_notes??row.sales_note),clientNote:text(values.client_note??table.client_note??raw.notes??row.client_note),pendingNote:'',cancelationReason:text(row.cancelation_reason),
      messages:messages(row),messagesLoaded:Boolean(journal(row))||Object.hasOwn(row,'related_email_logs')||Object.hasOwn(row,'whatsapp_history'),messageTotal:journal(row)?(number(journal(row).total)??array(journal(row).rows).length):(array(row.related_email_logs).length+(number(row.whatsapp_history?.total)??array(row.whatsapp_history?.rows).length)),
      additional:Object.fromEntries(['explicit_source','first_time','first_hike','client_note','city','people','for','date_start','date_end','duration','activity_type'].filter(key=>Object.hasOwn(values,key)).map(key=>[key,text(values[key])])),additionalLoaded:Object.hasOwn(rawData,'values'),isHikeDestination:rawData.is_hike_destination===true,activityTypeChoices:array(rawData.activity_type_choices),
      metadata:Object.fromEntries(array(rawData.metadata).map(item=>[text(item.label||item.key),item.value])),metadataRows:array(rawData.metadata),origin:leadOrigin(rawData.origin),score:leadScore(Object.hasOwn(rawData,'score')?rawData.score:row.score),
      editionId:number(Object.hasOwn(table,'whatsapp_edition_id')?table.whatsapp_edition_id:row.edition??row.whatsapp_edition_id),evaluationStatus:text(row.evaluation_status_label||row.evaluation_status),detailsLoaded:detail,
      raw,editData:raw,revisions:{},internalComments:[],commentsLoaded:false,commentDraft:'',commentReply:null,readOnly:!detail
    };
  }
  function attachFamilies(rows) {
    rows.forEach(row=>{
      const members=new Map(row.familyNames.map(member=>[member.id,member]));
      rows.filter(other=>other.familyRootId===row.familyRootId).forEach(other=>members.set(other.id,{id:other.id,name:other.name}));
      row.familyNames=[...members.values()].sort((a,b)=>(a.id===row.familyRootId?-1:b.id===row.familyRootId?1:0));
      row.familyMembers=row.familyNames;
    });return rows;
  }
  async function list({pipeline='group',draw=1,start=0,length=20,search='',status='',payment='',trash=false,priority=false,filters={},sort={},orderCol='',orderDir,signal}={}) {
    if(!pipelines[pipeline])throw new Error('Ce module n’est pas encore raccordé aux données.');
    if(!Number.isInteger(start)||start<0||!Number.isInteger(length)||length<1||length>200)throw new Error('Pagination invalide.');
    const values={lead_type:pipelines[pipeline],datatable_mode:1,draw:Number.isSafeInteger(draw)&&draw>=0?draw:1,start,length,search,status:trash?'trash':selection(status,statuses),paiment:selection(payment,payments),payment_status:selection(payment,payments)};
    if(priority)values.score_priority=1;
    Object.entries(filters).forEach(([key,value])=>{const target=filterNames[key]||key;if(!filterKeys.has(target))throw new Error('Filtre indisponible : '+key);if(value!==null&&value!==undefined&&value!==''){const mapped=filterValue(target,value);values['col_filter_'+target]=typeof mapped==='object'?JSON.stringify(mapped):String(mapped);}});
    const sortColumn=orderCol||sort?.col;
    if(sortColumn){const target=filterNames[sortColumn]||sortColumn;if(!sortKeys.has(target))throw new Error('Tri indisponible pour cette colonne.');values.order_col=target;values.order_dir=String(orderDir||sort?.dir||'DESC').toUpperCase()==='ASC'?'ASC':'DESC';}
    const data=await read('get_leads',values,signal);
    if(!Array.isArray(data?.data)||number(data.recordsTotal)===null||number(data.recordsFiltered)===null||Number(data.recordsTotal)<0||Number(data.recordsFiltered)<0)throw new Error('Réponse de la liste invalide. Réessayez.');
    // The shared export wizard replays the exact successful filter request. It
    // must not mistake the loaded page for the complete matching collection.
    const requestPayload=new URLSearchParams({action:'get_leads',nonce:window.TriplanNextConfig.nonce,...values}).toString();
    return {rows:attachFamilies(data.data.map(row=>mapLead(row,pipeline))),total:Number(data.recordsTotal),filtered:Number(data.recordsFiltered),requestPayload};
  }
  async function filterOptions(source,{pipeline='group',signal}={}) {
    const contracts={destinations:['get_short_titles','short_titles',{only_available:'false',date:''}],activities:['get_activity_short_titles','short_titles',{}],departures:['get_lead_departure_options','departures',{}],utm:['get_lead_utm_source_options','utm_sources',{}]};
    if(!contracts[source])throw new Error('Options de filtre indisponibles.');
    if(!pipelines[pipeline])throw new Error('Ce module n’est pas encore raccordé aux données.');
    const [action,key,values]=contracts[source],data=await read(action,{...values,lead_type:pipelines[pipeline]},signal);
    if(!Array.isArray(data[key]))throw new Error('Options de filtre invalides. Réessayez.');
    return [...new Set(data[key].map(text).filter(Boolean))].map(value=>({value,label:value}));
  }
  async function counts({pipeline='group',signal}={}) {
    if(!pipelines[pipeline])throw new Error('Ce module n’est pas encore raccordé aux données.');
    const data=await read('get_leads',{lead_type:pipelines[pipeline],pipeline_counts:1},signal);
    if(!data?.matrix||typeof data.matrix!=='object'||(Array.isArray(data.matrix)&&data.matrix.length)||number(data.trash)===null||Number(data.trash)<0)throw new Error('Compteurs indisponibles.');
    return {matrix:Array.isArray(data.matrix)?{}:data.matrix,trash:Number(data.trash),toCall:number(data.to_call)??undefined};
  }
  async function lead(leadId,{signal}={}) {
    const data=await read('get_single_lead',{lead_id:id(leadId)},signal);
    if(!data?.lead)throw new Error('Le lead demandé est indisponible.');
    return {...mapLead(data.lead),revisions:data.__revisions||{}};
  }
  function mapContact(row) {
    const raw=clone(row);
    const contactPhones=array(row.contact_phones),contactEmails=array(row.contact_emails),channelsVersion=text(row.channels_version);
    return {contactPhones,contactEmails,channelsVersion,id:id(row.id),name:name(row),firstName:text(row.first_name),lastName:text(row.last_name),email:text(row.email),phone:text(row.phone),phone_national:text(row.phone_national),phone_country_code:text(row.phone_country_code||row.country_code),gender:genderLabel(row.gender||row.sex),genderCode:genderCode(row.gender||row.sex),age:number(row.age),birthday:isoDate(row.birthday),cin:text(row.cin),city:text(row.city),address:text(row.address??row.adress),zip:text(row.zip_code),status:text(row.status_label||row.status),statusSlug:text(row.status),types:array(row.contact_types),contactType:text(row.contact_type),company:text(row.company),position:text(row.position),marketing:bool(row.marketing_consent),verified:bool(row.email_verified),blacklisted:bool(row.blacklist),blacklistReason:text(row.blacklist_reason),preferredNote:text(row.notes),commercialNote:text(row.inside_notes),rewardPoints:number(row.reward_points),createdAt:isoDate(row.created_at),lastLeadDate:isoDate(row.last_lead_date),leadCount:number(row.lead_count),source:text(row.utm_src),duplicatesCount:number(row.duplicates_count),clientStats:row.client_stats&&typeof row.client_stats==='object'?{status:text(row.client_stats.client_status)||'prospect',label:text(row.client_stats.client_status_label)||'Prospect',bookings:number(row.client_stats.booking_count)??0,trips:number(row.client_stats.trip_count)??0,revenue:number(row.client_stats.revenue)??0}:null,raw,editData:raw,revisions:{},comments:[],commentsLoaded:false,pendingComment:'',readOnly:false};
  }
  async function contact(contactId,{signal}={}) {
    const data=await read('get_single_contact',{contact_id:id(contactId)},signal);
    if(!data?.contact)throw new Error('Le contact demandé est indisponible.');
    return {...mapContact(data.contact),revisions:data.__revisions||{}};
  }
  async function contactHistory(contactId,{signal}={}) {
    const data=await read('get_single_contact_tables',{contact_id:id(contactId),loyalty_view:'data'},signal);
    if(!Array.isArray(data?.leads))throw new Error('Historique du contact indisponible.');
    return {leads:data.leads.map(row=>({id:id(row.id),trip:text(row.designation||row.destination),date:isoDate(row.date),reserved:isoDate(row.date),dateKind:'reservation',status:statuses[statusAliases[row.status]||row.status]||text(row.status_label||row.status),statusSlug:statusAliases[row.status]||text(row.status),pipeline:Object.keys(pipelines).find(key=>pipelines[key]===row.lead_type)||text(row.lead_type),paid:number(row.amount)})),duplicates:array(data.duplicates),wallet:data.loyalty&&typeof data.loyalty==='object'?data.loyalty:null,consents:data.consents&&typeof data.consents==='object'?data.consents:null,identities:data.identities&&typeof data.identities==='object'?data.identities:null,messageJournal:data.messages&&typeof data.messages==='object'?{rows:journalRows(data.messages),total:number(data.messages.total)??array(data.messages.rows).length,ready:data.messages.ready===true}:null,rewardLog:array(data.reward_log),leadCount:number(data.lead_count),lastLeadDate:isoDate(data.last_lead_date),duplicatesCount:number(data.duplicates_count)};
  }
  function checkedPatch(patch,keys) {
    if(!patch||typeof patch!=='object'||Array.isArray(patch))throw new Error('Modifications invalides.');
    for(const key of Object.keys(patch))if(!keys.includes(key))throw new Error('Champ non modifiable : '+key);
    return patch;
  }
  function claimsPayload(record,claims,withContact=false) {
    const ids=[id(record.id),...(withContact&&record.contactId?[id(record.contactId)]:[])];
    for(const key of ids)if(!claims?.[key]?.token||!Number.isInteger(claims[key].revision)||claims[key].revision<0) {
      const error=new Error('Reprenez la fiche avant de l’enregistrer.');error.code='record_presence_conflict';throw error;
    }
    return JSON.stringify(Object.fromEntries(ids.map(key=>[key,{token:String(claims[key].token),revision:claims[key].revision}])));
  }
  async function refreshSavedLead(record,result,signal) {
    try { const updated=await lead(record.id,{signal});return {...updated,revisions:{...result.__revisions,...updated.revisions},saveMessage:text(result.message),paymentEmailHandoff:result.payment_email_handoff??null,emailSent:result.email_sent??null}; }
    catch(cause) { const error=new Error('Modifications enregistrées. Impossible d’actualiser la fiche ; rechargez-la sans renvoyer l’enregistrement.');error.code='NEXT_SAVED_REFRESH_FAILED';error.saved=true;error.revisions=result.__revisions||{};error.cause=cause;throw error; }
  }
  async function updateLead(record,patch,{claims,signal}={}) {
    checkedPatch(patch,['trip','date','departure','editionId','singleStatus','activityId','option','statusSlug','paymentSlug','note','blacklisted','blacklistReason','cancelationReason','additional']);
    const raw=object(record.editData||record.raw);
    if(!Object.hasOwn(raw,'payment')||!Object.hasOwn(raw,'blacklist')||!Object.hasOwn(raw,'cancelation_reason'))throw new Error('Rechargez la fiche complète avant de l’enregistrer.');
    const current=mapLead(raw),next={...current,...patch};
    // The payment panel can infer a state from historical transactions. The table
    // uses the saved financial status; a pending proof overlays only unpaid leads.
    const savedPayment=text(raw.lead_data?.table?.payment_status);
    if(!['paid','unpaid','refunded','pending_validation'].includes(savedPayment))throw new Error('Statut de paiement enregistré indisponible. Rechargez la fiche.');
    if(Object.hasOwn(patch,'paymentSlug')&&!['paid','unpaid','refunded'].includes(patch.paymentSlug))throw new Error('Ce statut de paiement est calculé par le serveur.');
    const activityBooking=current.pipeline==='activity'&&['activityId','option','date'].some(key=>Object.hasOwn(patch,key));
    if(!activityBooking&&current.pipeline!=='group'&&['trip','date','departure','editionId','singleStatus','activityId','option'].some(key=>Object.hasOwn(patch,key)))throw new Error('La réservation de ce type de lead n’est pas encore modifiable ici.');
    if(activityBooking&&(!Number.isSafeInteger(Number(next.activityId))||Number(next.activityId)<=0||!/^\d{4}-\d{2}-\d{2}$/.test(next.date)))throw new Error('Choisissez une activité et une date valides.');
    if(current.pipeline==='group'&&['trip','date','editionId'].some(key=>Object.hasOwn(patch,key))&&(!next.trip||!/^\d{4}-\d{2}-\d{2}$/.test(next.date)||!Number.isSafeInteger(Number(next.editionId))||Number(next.editionId)<=0))throw new Error('Choisissez un voyage et un départ valides.');
    const values={lead_id:id(record.id),short_title:next.trip,date:next.date,depart:next.departure,
      payment_status:Object.hasOwn(patch,'paymentSlug')?patch.paymentSlug:savedPayment==='pending_validation'?'unpaid':savedPayment,status:next.statusSlug,reason:next.cancelationReason,
      blacklist:bool(Object.hasOwn(patch,'blacklisted')?patch.blacklisted:raw.blacklist)?'1':'0',
      blacklist_reason:Object.hasOwn(patch,'blacklistReason')?patch.blacklistReason:text(raw.blacklist_reason),
      user_id:window.TriplanNextConfig?.user?.id||0,_crm_presence:claimsPayload(record,claims,true)};
    if(current.pipeline==='group'&&next.editionId&&next.date&&next.trip)values.edition_id=next.editionId;
    // save_lead validates the activity, its date and option server-side (ActivityLeadBooking).
    if(activityBooking)Object.assign(values,{activity:String(next.activityId),activity_date:next.date,option:text(next.option)});
    if(Object.hasOwn(patch,'note'))values.notes=text(patch.note);
    if(Object.hasOwn(patch,'singleStatus')&&patch.singleStatus!==current.singleStatus){if(!Object.hasOwn(roomLabels,patch.singleStatus))throw new Error('Statut de chambre invalide.');values.single_status=patch.singleStatus;values.previous_single_status=current.singleStatus;}
    if(Object.hasOwn(patch,'additional')) {
      const editable=['explicit_source','first_time','first_hike','client_note','city','people','for','date_start','date_end','duration','activity_type'];
      checkedPatch(patch.additional,editable);
      const changes={};for(const [key,value] of Object.entries(patch.additional)){if(typeof value!=='string')throw new Error('Valeur invalide : '+key);if(value!==text(current.additional[key]))changes[key]=value;}
      if(Object.keys(changes).length)values.lead_data_changes=JSON.stringify(changes);
    }
    const result=await read('save_lead',values,signal);
    return refreshSavedLead(record,result,signal);
  }
  async function updateContact(record,patch,{claims,signal}={}) {
    checkedPatch(patch,['firstName','lastName','email','phone_national','phone_country_code','contactPhones','contactEmails','genderCode','birthday','cin','city','address','zip','statusSlug','types','company','position','preferredNote','commercialNote','marketing','verified','blacklisted','blacklistReason']);
    const raw=object(record.editData||record.raw);
    if(!['first_name','last_name','blacklist','notes','birthday','contact_types'].every(key=>Object.hasOwn(raw,key)))throw new Error('Rechargez la fiche complète avant de l’enregistrer.');
    const current=mapContact(raw),next={...current,...patch};
    const values={contact_id:id(record.id),status:next.statusSlug,notes:next.preferredNote,inside_notes:next.commercialNote,
      first_name:next.firstName,last_name:next.lastName,email:next.email,city:next.city,adress:next.address,cin:next.cin,
      birthday:Object.hasOwn(patch,'birthday')?patch.birthday:text(raw.birthday),zip_code:next.zip,company:next.company,position:next.position,
      blacklist:bool(next.blacklisted)?'1':'0',blacklist_reason:next.blacklistReason,contact_types:JSON.stringify(next.types),
      _crm_presence:claimsPayload(record,claims)};
    if(Object.hasOwn(patch,'contactPhones')||Object.hasOwn(patch,'contactEmails')){
      if(!current.channelsVersion)throw Error('Rechargez le contact avant de modifier ses coordonnées.');
      values.contact_phones=JSON.stringify(next.contactPhones);values.contact_emails=JSON.stringify(next.contactEmails);values.channels_version=current.channelsVersion;
    }
    if(Object.hasOwn(patch,'phone_national')||Object.hasOwn(patch,'phone_country_code')){values.phone=next.phone_national;values.country_code=next.phone_country_code;}
    if(Object.hasOwn(patch,'genderCode')){if(!['','M','F'].includes(patch.genderCode))throw new Error('Genre invalide.');values.gender=patch.genderCode;if(patch.genderCode==='')values.clear_gender='1';}
    if(Object.hasOwn(patch,'marketing'))values.marketing_consent=bool(patch.marketing)?'1':'0';
    if(Object.hasOwn(patch,'verified'))values.email_verified=bool(patch.verified)?'1':'0';
    const result=await read('save_contact',values,signal,'POST',{write:true});
    if(!result.contact){const error=new Error('Contact enregistré. Rechargez la fiche pour afficher les données actualisées.');error.saved=true;error.code='NEXT_SAVED_REFRESH_FAILED';error.revisions=result.__revisions||{};throw error;}
    return {...mapContact(result.contact),revisions:result.__revisions||{}};
  }
  async function searchContacts(leadId,query,{signal,page=1}={}) {
    return read('triplan_next_lead_contact',{operation:'search',lead_id:id(leadId),query:text(query),page},signal);
  }
  async function relinkContact(record,targetId,{claims,signal}={}) {
    const affected=[id(record.id),id(record.contactId),id(targetId)];
    for(const key of affected)if(!claims?.[key]?.token||!Number.isInteger(claims[key].revision))throw Error('Reprenez les fiches concernées avant de modifier le contact.');
    return read('triplan_next_lead_contact',{operation:'save',lead_id:id(record.id),contact_id:id(targetId),expected_contact_id:id(record.contactId),_crm_presence:JSON.stringify(Object.fromEntries(affected.map(key=>[key,claims[key]])))},signal,'POST',{write:true});
  }
  async function setSeatBlock(record,active,{claims,signal}={}) {
    if(typeof active!=='boolean'||!record.manualSeat)throw new Error('État de blocage indisponible. Rechargez la fiche.');
    const result=await read('set_manual_seat_block',{lead_id:id(record.id),blocked:active?'1':'0',cycle:text(record.manualSeat.cycle),_crm_presence:claimsPayload(record,claims)},signal);
    return refreshSavedLead(record,result,signal);
  }
  async function reservationOptions(record,{trip=record.trip,includeUnavailable=false,signal}={}) {
    if(record.pipeline!=='group')throw new Error('Options de réservation indisponibles pour ce type de lead.');
    const sameTrip=trip===record.trip,only_available=includeUnavailable?'false':'true';
    const [titles,dates,places]=await Promise.all([
      read('get_short_titles',{only_available,date:''},signal),
      read('get_edition_dates',{short_title:trip,only_available,...(sameTrip?{current_edition_id:record.editionId||0,current_date:record.date}:{})},signal),
      read('get_destination_departs',{short_title:trip},signal)
    ]);
    if(!Array.isArray(titles.short_titles)||!Array.isArray(dates.dates)||!Array.isArray(places.departs))throw new Error('Options de réservation invalides.');
    const choices=items=>[...new Set(items.filter(Boolean).map(text))].map(value=>({value,label:value}));
    return {trips:choices([record.trip,...titles.short_titles]),departures:choices([...(sameTrip?[record.departure]:[]),...places.departs]),
      editions:dates.dates.map(item=>({id:id(item.edition_id),date:isoDate(item.date),left:number(item.places),onSale:item.status==='available',published:null,label:text(item.formated||item.date),status:text(item.status),isCurrent:bool(item.is_current)})),
      singleStatuses:Object.entries(roomLabels).map(([value,label])=>({value,label}))};
  }
  /** Choices for an activity booking: published activities and the options of the chosen one. */
  async function activityOptions(record,{activityId=record.activityId,signal}={}) {
    if(record.pipeline!=='activity')throw new Error('Options d’activité indisponibles pour ce type de lead.');
    const [list,choices]=await Promise.all([read('get_activities_express',{},signal),Number(activityId)>0?read('get_activity_options',{activity_id:String(activityId)},signal):Promise.resolve({options:[]})]);
    if(!Array.isArray(list.activities)||!Array.isArray(choices.options))throw new Error('Options d’activité invalides.');
    const activities=list.activities.map(row=>({value:String(id(row.id)),label:text(row.title)})).filter(row=>row.label);
    if(Number(record.activityId)>0&&!activities.some(row=>row.value===String(record.activityId)))activities.unshift({value:String(record.activityId),label:record.trip||'Activité actuelle'});
    return {activities,activityOptions:[...new Set(choices.options.map(text).filter(Boolean))].map(value=>({value,label:value}))};
  }
  async function editions({start='',end='',signal}={}) {
    if((start||end)&&(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end)))throw new Error('Période invalide.');
    const data=await read(start?'get_editions_by_date_range':'get_future_editions',start?{start_date:start,end_date:end}:{},signal,'GET');
    if(!Array.isArray(data))throw new Error('Liste des éditions indisponible.');
    return data.map(row=>({id:id(row.id),trip:text(row.short_title),date:isoDate(row.start),end:isoDate(row.end),destinationId:number(row.destination_id),color:text(row.color),capacity:number(row.places),available:number(row.available),availableForSale:number(row.available_insite),confirmed:number(row.confirmed),reservations:number(row.reservations),status:text(row.lifecycle_status||row.status),saleStatus:row.sale_status??null,published:row.post_status==='publish',canceled:row.lifecycle_status==='canceled'||row.status==='canceled',price:number(row.price),destinationPrice:number(row.destination_price),notes:text(row.notes),transports:array(row.transports),accommodations:array(row.hebergements),guides:array(row.guides),teamAssignments:object(row.teamAssignments),readOnly:true}));
  }
  window.TriplanNextData={list,counts,filterOptions,lead,contact,contactHistory,editions,reservationOptions,activityOptions,updateLead,updateContact,searchContacts,relinkContact,presence,setSeatBlock,mapLead,mapContact,unavailable,mutate:async()=>unavailable(),statuses,payments};
})();
