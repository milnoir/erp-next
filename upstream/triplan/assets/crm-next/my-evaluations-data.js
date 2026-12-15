/* « Mes évaluations » (#649): the signed-in accompagnateur's anonymous customer evaluations, read from the classic
   triplan_my_evaluations request (MyEvaluations): `list` and `detail` with the opaque key of a row. The server scopes both
   to the session's own assigned editions and returns the anonymous projection only (no reviewer, record ID or link).
   Read only: nothing here writes. */
(() => {
  'use strict';
  const KEY=/^[a-f0-9]{64}$/;
  const fail=(message,extra={})=>Object.assign(new Error(message),extra);
  const text=value=>typeof value==='string'?value:value==null?'':String(value);
  async function request(operation,values={},{signal}={}){
    const config=window.TriplanNextConfig||{};let response,result;
    try{response=await fetch(config.ajaxUrl,{method:'POST',credentials:'same-origin',cache:'no-store',signal,body:new URLSearchParams({action:'triplan_my_evaluations',operation,nonce:config.nonce||'',...values})});}
    catch(error){if(error.name==='AbortError')throw error;throw fail('Connexion impossible. Réessayez.');}
    try{result=await response.json();}catch{result=null;}
    if(!response.ok||result?.success!==true)throw fail(text(result?.data?.message)||'Chargement impossible. Réessayez.',{status:response.status});
    if(!result.data||typeof result.data!=='object')throw fail('Réponse incomplète.');
    return result.data;
  }
  // The anonymous projection shared by list and detail; anything else the server might add is dropped here.
  function model(raw){
    const key=text(raw?.key);if(!KEY.test(key))throw fail('Une évaluation reçue est invalide.');
    const answers=(Array.isArray(raw.answers)?raw.answers:[]).filter(answer=>answer&&['rating','text'].includes(answer.type)&&text(answer.key))
      .map(answer=>({key:text(answer.key),label:text(answer.label)||text(answer.key),type:answer.type,value:text(answer.value),not_applicable:answer.not_applicable===true,not_applicable_label:text(answer.not_applicable_label)}));
    const trip=text(raw.trip)||'Voyage',ignored=raw.ignored===true;
    return {id:key,key,kind:'my-evaluation',name:trip,trip,date:text(raw.date),date_key:/^\d{4}-\d{2}-\d{2}$/.test(raw.date_key)?raw.date_key:'',
      source_label:raw.source_label==='Legacy'?'Legacy':'CRM',item_type_label:text(raw.item_type_label),accompagnateurs:text(raw.accompagnateurs),
      ignored,kpi_status:ignored?'Ignorée':'Incluse',answers,detailsLoaded:true};
  }
  async function list(options={}){const data=await request('list',{},options);return {rows:(Array.isArray(data.rows)?data.rows:[]).map(model)};}
  // Every record read asks the server again: a removed assignment closes access at once (classic behaviour).
  async function get(key,options={}){
    if(!KEY.test(text(key)))throw fail('Évaluation indisponible.',{status:404});
    return model(await request('detail',{key:text(key)},options));
  }
  window.TriplanNextMyEvaluations={list,get,model};
})();
