/* Live activity transport (#643): the catalogue list, a read of every activity field, section saves and provider applicability. */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  const array=value=>Array.isArray(value)?value:[];
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const id=value=>{const number=Number(value);if(!Number.isSafeInteger(number)||number<1)throw Error('Activité invalide.');return number;};
  const numeric=value=>value==null||value===''||typeof value==='boolean'?null:Number.isFinite(Number(value))?Number(value):null;
  const failure=(message,extra={})=>Object.assign(Error(message),extra);
  async function request(action,input={},options={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action,nonce:options.nonce||config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined)body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await nativeFetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:options.signal});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!options.write)throw error;throw failure(options.write?'Enregistrement non confirmé. Relisez l’activité avant de réessayer.':'Activité indisponible. Réessayez.',{cause:error,...(options.write?{saved:true,uncertain:true}:{})});}
    if(!response.ok||result?.success!==true)throw failure(result?.data?.message||'Accès refusé ou réponse indisponible.',{status:response.status,code:result?.data?.code,...(options.write&&(response.status>=500||result?.data?.uncertain||typeof result?.success!=='boolean')?{saved:true,uncertain:true}:{})});
    if(!result.data||typeof result.data!=='object')throw failure('Réponse incomplète.',options.write?{saved:true,uncertain:true}:{});
    return result.data;
  }
  function model(raw){
    if(!raw||typeof raw!=='object')throw Error('Activité incomplète.');
    const record=JSON.parse(JSON.stringify(raw)),key=id(record.id),revision=record.revisions?.[key];
    if(typeof record.version!=='string'||!record.version||revision==null||!Number.isSafeInteger(Number(revision)))throw Error('Version de l’activité indisponible.');
    const text=name=>String(record[name]??'');
    return {...record,id:key,name:text('name')||text('shortTitle')||'Activité n° '+key,shortTitle:text('shortTitle'),status:text('status'),
      price:numeric(record.price),pricingMode:['per_person','forfait','custom_unit'].includes(record.pricingMode)?record.pricingMode:'per_person',unitLabel:text('unitLabel'),
      multiActivated:record.multiActivated===true,canEdit:record.canEdit===true,canManage:record.canManage===true,canTrash:record.canTrash===true,canDuplicate:record.canDuplicate===true,
      options:array(record.options).map(row=>({title:String(row?.title??''),description:String(row?.description??''),price:numeric(row?.price)})),
      departures:array(record.departures),types:array(record.types),included:array(record.included),excluded:array(record.excluded),highlights:array(record.highlights),
      qna:array(record.qna),days:array(record.days),providers:array(record.providers),seo:object(record.seo),canEditSeo:record.canEditSeo===true,canEditProviders:record.canEditProviders===true,
      choices:{departures:array(record.choices?.departures).map(String),types:array(record.choices?.types).map(String)},revisions:{[key]:Number(revision)}};
  }
  async function activity(key,options={}){return model((await request('triplan_next_activity',{operation:'read',id:id(key)},options)).activity);}
  async function list(options={}){return request('triplan_next_activity_collection',{operation:'list'},options);}
  async function presence(operation,values={},options={}){
    const nonce=window.TriplanNextConfig?.presenceNonce;if(!nonce)throw Error('Session de modification indisponible. Reconnectez-vous.');
    return request('triplan_record_presence',{operation,...values},{...options,nonce});
  }
  async function saveSection(key,section,patch,{version,claims,signal}={}){
    key=id(key);const claim=claims?.[key];
    if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision))||!version)throw failure('Reprenez la modification de cette activité.',{status:409});
    const result=await request('triplan_next_activity',{operation:'save',id:key,section,patch,version,_crm_presence:{[key]:claim}},{signal,write:true});
    try{return model(result.activity);}catch(error){throw failure('Enregistrement reçu, mais l’activité doit être relue.',{saved:true,uncertain:true,cause:error});}
  }
  // Provider applicability keeps the classic per-checkbox write on the provider (lock and version there).
  const providers=async(key,options={})=>array((await request('triplan_prestataire_applicability',{operation:'list',target:'activity:'+id(key)},options)).rows);
  const setProvider=(key,row,checked,options={})=>request('triplan_prestataire_applicability',{operation:'set',target:'activity:'+id(key),provider_id:id(row.id),checked:checked?'1':'0',version:String(row.version||'')},options);
  window.TriplanNextActivities={activity,read:activity,list,presence,model,saveSection,providers,setProvider};
})();
