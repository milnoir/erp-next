/* Tasks (#655): the classic triplan_assignments contract (TaskModule::ajax), unchanged. The services keep every
   rule: membership, related-record access, lifecycle, expected version and request receipts. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const ACTION='triplan_assignments',UNCERTAIN=t('Confirmation non reçue. Réessayez la même action pour vérifier l’enregistrement sans doublon.');
  let configTask=null;
  async function call(operation,payload={},extra={},{signal,write=false}={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Object.assign(Error(t('Session indisponible. Reconnectez-vous.')),{confirmed:true});
    const body=new URLSearchParams({action:ACTION,nonce:config.nonce,operation,payload:JSON.stringify(payload)});
    Object.entries(extra).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,String(value));});
    let response,result=null;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});}
    catch(error){if(error.name==='AbortError')throw error;throw Object.assign(Error(write?UNCERTAIN:t('Tâches indisponibles. Réessayez.')),{confirmed:!write,retry:true});}
    try{result=await response.json();}catch{result=null;}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object'){
      // As the classic page: a refusal under 500 changed nothing; anything else may have been saved.
      const confirmed=response.status<500&&result?.success===false;
      throw Object.assign(Error(confirmed?String(result?.data?.message||t('Action refusée.')):write?UNCERTAIN:t('Tâches indisponibles. Réessayez.')),{status:response.status,confirmed,retry:!confirmed});
    }
    return {data:result.data,body};
  }
  const int=value=>{const number=Number(value);return Number.isSafeInteger(number)?number:0;};
  const text=value=>value==null?'':String(value);
  function member(row){return {id:int(row?.id),name:text(row?.name)||t('Ancien membre')};}
  function row(value){
    const id=int(value?.id);if(id<1)throw Error(t('Une tâche reçue est invalide.'));
    return {id,title:text(value.title),type:text(value.type),status:text(value.status),priority:text(value.priority),due_at:int(value.due_at),updated_at:int(value.updated_at),
      assignees:(Array.isArray(value.assignees)?value.assignees:[]).map(member),owner_id:int(value.owner_id),creator_id:int(value.creator_id),reviewer_id:int(value.reviewer_id),
      overdue:value.overdue===true,outcome:text(value.outcome),progress:{resolved:int(value.progress?.resolved),total:int(value.progress?.total)},version:int(value.version)};
  }
  // The full record keeps the service's presentation as is; the tab label reads `name`.
  function task(value){const base=row(value);return {...value,...base,kind:'task',name:base.title||t('Tâche #{id}',{id:base.id}),
    permissions:{manage:value.permissions?.manage===true,work:value.permissions?.work===true,review:value.permissions?.review===true,validate:value.permissions?.validate===true},
    relations:Array.isArray(value.relations)?value.relations:[],items:Array.isArray(value.items)?value.items:[],watcher_ids:Array.isArray(value.watcher_ids)?value.watcher_ids.map(int):[],
    assignee_ids:Array.isArray(value.assignee_ids)?value.assignee_ids.map(int):[],instructions:text(value.instructions),status_reason:text(value.status_reason)};}
  async function config({fresh=false,signal}={}){
    if(fresh)configTask=null;
    configTask ||= call('config',{}, {}, {signal}).then(({data})=>data).catch(error=>{configTask=null;throw error;});
    return configTask;
  }
  async function list(filters,{signal}={}){
    const {data}=await call('list',filters,{start:filters.start,length:filters.length},{signal});
    if(!Array.isArray(data.rows)||!Number.isFinite(Number(data.total)))throw Error(t('Nombre de tâches indisponible.'));
    const payload={action:ACTION,nonce:window.TriplanNextConfig?.nonce||'',operation:'list',payload:JSON.stringify(filters)};
    return {rows:data.rows.map(row),total:Number(data.total),counts:Object.fromEntries(Object.entries(data.counts||{}).map(([key,value])=>[key,Math.max(0,int(value))])),payload};
  }
  async function get(id,{signal}={}){const {data}=await call('read',{}, {id},{signal});if(!data.task)throw Error(t('Tâche indisponible.'));return task(data.task);}
  async function history(id,before=0){const {data}=await call('history',{before},{id});return (Array.isArray(data.rows)?data.rows:[]).map(item=>({...item,id:int(item.id),actor_id:int(item.actor_id),created_at:int(item.created_at)}));}
  // A frozen request (same key, same payload) is replayed after an uncertain answer; the server returns the result once.
  async function mutate(record,request){const {data}=await call(request.operation,request.payload,{id:record.id,version:record.version,request_key:request.key},{write:true});if(!data.task)throw Error(t('Tâche indisponible.'));return task(data.task);}
  // Permission-checked picker catalogue (TaskCatalogue::lookup), in the shape the type form's dropdowns load.
  // The edition's current capacity and version (TaskService::edition), read before calls are logged against it.
  async function edition(id,editionId,{signal}={}){const {data}=await call('edition',{edition_id:editionId},{id},{signal});return {id:int(data.id),label:text(data.label),capacity:int(data.capacity),version:text(data.version)};}
  async function lookup(type,search='',page=1,signal){const {data}=await call('lookup',{type,search,page},{}, {signal});return {items:Array.isArray(data.rows)?data.rows:[],more:data.more===true};}
  window.TriplanNextTasks={call,config,list,get,history,mutate,lookup,edition,row,task};
})();
