/* Customer evaluation transport. Submission workflows are never replayed. */
(() => {
  'use strict';
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const validId=value=>{const id=Number(value);if(!Number.isSafeInteger(id)||id<1)throw Error('Évaluation invalide.');return id;};
  async function request(operation,input={},options={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action:'triplan_next_evaluations',operation,nonce:config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined)body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:options.signal});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!options.write)throw error;throw fail(options.write?'Enregistrement non confirmé. Relisez cette évaluation avant de réessayer.':'Évaluations indisponibles. Réessayez.',{cause:error,...(options.write?{saved:true,uncertain:true}:{})});}
    if(!response.ok||result?.success!==true)throw fail(result?.data?.message||'Réponse indisponible.',{status:response.status,code:result?.data?.code,...(options.write&&(response.status>=500||result?.data?.uncertain||typeof result?.success!=='boolean')?{saved:true,uncertain:true}:{})});
    if(!result.data||typeof result.data!=='object')throw fail('Réponse incomplète.',options.write?{saved:true,uncertain:true}:{});
    return result.data;
  }
  function model(raw){
    const id=validId(raw?.id),revision=raw.revisions?.[id];
    if(!Number.isSafeInteger(Number(revision))||revision==null||typeof raw.version!=='string')throw Error('Version de l’évaluation indisponible.');
    return {...raw,id,name:String(raw.name||raw.full_name||'Évaluation #'+id),canManage:raw.canManage===true,canEdit:raw.canEdit===true,survey_answers:Array.isArray(raw.survey_answers)?raw.survey_answers:[],revisions:{[id]:Number(revision)},detailsLoaded:true};
  }
  async function get(id,options={}){return model(await request('read',{id:validId(id)},options));}
  async function save(id,patch,{claims,signal}={}){
    id=validId(id);const claim=claims?.[id];if(!claim?.token||!Number.isSafeInteger(Number(claim.revision))||!patch.version)throw fail('Reprenez la main sur cette évaluation.',{status:409});
    const result=await request('save',{id,patch,_crm_presence:{[id]:claim}},{signal,write:true});
    try{return model(result);}catch(error){throw fail('Modification reçue. Relisez l’évaluation pour confirmer son état.',{saved:true,uncertain:true,cause:error});}
  }
  async function list({start=0,length=20,search='',filters={},sort={},signal}={}){
    const input={start,length,search,order_col:sort.col||sort.column||sort.key||sort.name,order_dir:sort.dir};
    Object.entries(filters).forEach(([key,value])=>{if(value)input['col_filter_'+key]=JSON.stringify(value);});
    const result=await request('list',input,{signal});if(!Array.isArray(result.rows)||!Number.isFinite(result.total)||!Number.isFinite(result.filtered))throw Error('Nombre de résultats indisponible.');return {...result,requestPayload:input};
  }
  const report=(filters={},options={})=>request('report',{...Object.fromEntries(Object.entries(filters).map(([key,value])=>[key,Array.isArray(value)?value.join(','):value])),include_catalog:'1',guides:options.guides?'1':'0'},options);
  window.TriplanNextEvaluations={get,evaluation:get,save,list,report,options:options=>request('options',{},options),annual:options=>request('annual',{},options),model,presence:(...args)=>window.TriplanNextData.presence(...args)};
})();
