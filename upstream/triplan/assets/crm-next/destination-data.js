/* Live destination transport. Scoped patches never replace the booking configuration. */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const array=value=>Array.isArray(value)?value:[];
  const id=value=>{const number=Number(value);if(!Number.isSafeInteger(number)||number<1)throw Error('Destination invalide.');return number;};
  const numeric=value=>value==null||value===''||typeof value==='boolean'?null:Number.isFinite(Number(value))?Number(value):null;
  const failure=(message,extra={})=>Object.assign(Error(message),extra);
  async function request(action,input={},options={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session de destination indisponible. Reconnectez-vous.');
    // Files travel as a form, with the action in the address too: PHP drops the whole body of a form over its limit.
    const body=options.form?new FormData():new URLSearchParams();if(options.form)url.searchParams.set('action',action);
    Object.entries({action,nonce:options.nonce||config.nonce,...input}).forEach(([key,value])=>{if(value!==undefined)body.set(key,value instanceof Blob?value:typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await nativeFetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:options.signal,...(options.keepalive?{keepalive:true}:{})});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!options.write)throw error;throw failure(options.write?'Enregistrement non confirmé. Relisez la destination avant de réessayer.':'Destination indisponible. Réessayez.',{cause:error,...(options.write?{saved:true,uncertain:true}:{})});}
    if(!response.ok||result?.success!==true)throw failure(result?.data?.message||'Accès refusé ou réponse indisponible.',{status:response.status,code:result?.data?.code,...(options.write&&(response.status>=500||result?.data?.uncertain||typeof result?.success!=='boolean')?{saved:true,uncertain:true}:{})});
    if(!result.data||typeof result.data!=='object')throw failure('Réponse de destination incomplète.',options.write?{saved:true,uncertain:true}:{});
    return result.data;
  }
  function model(raw){
    if(!raw||typeof raw!=='object')throw Error('Destination incomplète.');
    const record=JSON.parse(JSON.stringify(raw)),key=id(record.id),revision=record.revisions?.[key];
    if(typeof record.version!=='string'||!record.version||revision==null||!Number.isSafeInteger(Number(revision)))throw Error('Version de la destination indisponible.');
    return {...record,id:key,name:String(record.name||record.shortTitle||'Destination n° '+key),published:record.status==='publish',
      canTrash:record.canTrash===true,canDuplicate:record.canDuplicate===true,canExportPdf:record.canExportPdf===true,canEditProviders:record.canEditProviders===true,canRestore:record.canRestore===true,restoreStatus:['publish','private','draft'].includes(record.restoreStatus)?record.restoreStatus:'',canManage:record.canManage===true,canEdit:record.canEdit===true,canPublish:record.canPublish===true,editionCounts:Object.fromEntries(['future','onSale','all'].map(key=>[key,numeric(record.editionCounts?.[key])])),price:numeric(record.price),advance:numeric(record.advance),duration:numeric(record.duration),
      days:array(record.days),qna:array(record.qna),customOptions:array(record.customOptions),classifications:array(record.classifications),providers:array(record.providers),transportBudget:object(record.transportBudget),transportCapacities:array(record.transportCapacities),editions:array(record.editions),
      departures:array(record.departures),activities:array(record.activities),highlights:array(record.highlights),included:array(record.included),excluded:array(record.excluded),checklist:array(record.checklist),goodToKnow:array(record.goodToKnow),fieldKit:array(record.fieldKit),fieldWelcome:String(record.fieldWelcome||''),fieldActivities:array(record.fieldActivities),fieldProgramme:array(record.fieldProgramme),fieldContacts:array(record.fieldContacts),fieldProviders:array(record.fieldProviders),clientVideos:array(record.clientVideos).map(String),clientVideoLibrary:array(record.clientVideoLibrary),tagIds:array(record.tagIds),
      difficulty:object(record.difficulty),difficultyChoices:object(record.difficultyChoices),hikeTagId:numeric(record.hikeTagId)||0,
      form:object(record.form),payment:object(record.payment),paymentOverride:object(record.paymentOverride),revisions:{[key]:Number(revision)}};
  }
  async function destination(key,options={}){return model((await request('triplan_next_destination',{operation:'read',id:id(key)},options)).destination);}
  async function presence(operation,values={},options={}){
    const nonce=window.TriplanNextConfig?.presenceNonce;if(!nonce)throw Error('Session de modification indisponible. Reconnectez-vous.');
    return request('triplan_record_presence',{operation,...values},{...options,nonce});
  }
  async function saveSection(key,section,patch,{version,claims,signal}={}){
    key=id(key);const claim=claims?.[key];
    if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision))||!version)throw failure('Reprenez la modification de cette destination.',{status:409});
    const result=await request('triplan_next_destination',{operation:'save',id:key,section,patch,version,_crm_presence:{[key]:claim}},{signal,write:true});
    try{return model(result.destination);}catch(error){throw failure('Enregistrement reçu, mais la destination doit être relue.',{saved:true,uncertain:true,cause:error});}
  }
  // #644: restore a trashed destination under its lease, with the version read before the confirmation.
  async function restore(key,{version,claims,signal}={}){
    key=id(key);const claim=claims?.[key];
    if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision))||!version)throw failure('Reprenez la modification de cette destination.',{status:409});
    const result=await request('triplan_next_destination',{operation:'restore',id:key,version,_crm_presence:{[key]:claim}},{signal,write:true});
    try{return model(result.destination);}catch(error){throw failure('Restauration reçue, mais la destination doit être relue.',{saved:true,uncertain:true,cause:error});}
  }
  // #644: « Dupliquer » sends the classic dialog's requests: the source, then triplan_create_object, where
  // ObjectDuplication keeps the copy rules and CreationService its durable receipt.
  const duplicateSource=(key,options={})=>request('triplan_creation_source',{type:'destination',source:id(key)},options);
  async function duplicate(payload,{requestId,signal}={}){
    if(!/^[a-zA-Z0-9-]{20,80}$/.test(requestId||''))throw failure('Conservez un identifiant unique pour cette création.');
    try{return await request('triplan_create_object',{type:'destination',payload,request_id:requestId},{signal,write:true});}
    // A refusal changed nothing, except a 409: the creation lock was busy or a receipt needs checking. Keep the key.
    catch(error){if(error.name==='AbortError')throw error;throw Object.assign(error,{uncertain:error.uncertain===true||error.status===409},error.status?{}:{message:'Duplication non confirmée. Réessayez la confirmation.'});}
  }
  const preview=(key,options={})=>request('triplan_next_destination',{operation:'preview',id:id(key)},options);
  const photosPreview=(key,options={})=>request('triplan_next_destination',{operation:'photos_preview',id:id(key)},options);
  // #644: provider applicability keeps the classic per-checkbox write on the provider (lock and version there).
  const providers=async(key,options={})=>array((await request('triplan_prestataire_applicability',{operation:'list',target:'destination:'+id(key)},options)).rows);
  const setProvider=(key,row,checked,options={})=>request('triplan_prestataire_applicability',{operation:'set',target:'destination:'+id(key),provider_id:id(row.id),checked:checked?'1':'0',version:String(row.version||'')},options);
  // #644: the classic PDF markup of one destination, for the classic generator (destination-pdf.js).
  async function pdf(key,options={}){
    const {html}=await request('triplan_next_destination',{operation:'pdf',id:id(key)},options);
    if(typeof html!=='string'||!html)throw Error('Le contenu PDF de cette destination est indisponible.');
    return html;
  }
  const catalogue=async(key,options={})=>(await request('triplan_next_destination',{operation:'catalogue',id:id(key)},options)).catalogue;
  const catalogueUsage=(key,kind,value,options={})=>request('triplan_next_destination',{operation:'catalogue_usage',id:id(key),kind,key:value},options);
  async function mutateCatalogue(key,input,{claims,signal}={}){
    key=id(key);const claim=claims?.[key];if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision)))throw failure('Reprenez la modification de cette destination.',{status:409});
    const saved=(await request('triplan_next_destination',{operation:'catalogue_mutate',id:key,input,_crm_presence:{[key]:claim}},{signal,write:true})).catalogue;
    if(!saved||!['string','number'].includes(typeof saved.version)||!String(saved.version)||!Number.isSafeInteger(Number(saved.revisions?.[key]))||Number(saved.revisions[key])<=Number(claim.revision))throw failure('Modification reçue, mais la bibliothèque doit être relue.',{saved:true,uncertain:true});
    return saved;
  }
  // #1859: what uses each departure, the names outside the list and the change that can be undone.
  const catalogueDepartures=async(key,options={})=>{const result=await request('triplan_next_destination',{operation:'catalogue_departures',id:id(key)},options);return {items:array(result.items),undo:result.undo||null};};
  // #1210: add one global question to other destinations in one step.
  const catalogueTargets=async(key,faqKey,options={})=>array((await request('triplan_next_destination',{operation:'catalogue_targets',id:id(key),key:faqKey},options)).items);
  async function assignCatalogue(key,input,{claims,signal}={}){
    key=id(key);const claim=claims?.[key];if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision)))throw failure('Reprenez la modification de cette destination.',{status:409});
    const assigned=(await request('triplan_next_destination',{operation:'catalogue_assign',id:key,input,_crm_presence:{[key]:claim}},{signal,write:true})).assigned;
    if(!assigned||!Number.isSafeInteger(assigned.added)||!Number.isSafeInteger(assigned.skipped)||!Array.isArray(assigned.failed))throw failure('Ajout reçu, mais le résultat doit être vérifié.',{saved:true,uncertain:true});
    return assigned;
  }
  // #1851: the customer videos shared by every programme. Each answer is the whole library.
  async function videos(operation='list',input={}){
    const {videos:rows,maxBytes}=await request('triplan_next_client_videos',{operation,...input},{form:true,write:operation!=='list'});
    return {videos:array(rows),maxBytes:Number(maxBytes)||0};
  }
  window.TriplanNextDestinations={videos,destination,read:destination,presence,saveSection,restore,duplicateSource,duplicate,model,preview,photosPreview,pdf,providers,setProvider,catalogue,catalogueUsage,catalogueDepartures,mutateCatalogue,catalogueTargets,assignCatalogue};
})();
