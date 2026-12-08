/* User administration transport. Existing WordPress capabilities and services remain authoritative. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const identity=(kind,id)=>{if(!['user','role'].includes(kind)||!(kind==='user'?/^[1-9]\d*$/:/^[a-z0-9_-]+$/).test(String(id)))throw Error(t('Fiche invalide.'));return {kind,id};};
  async function request(operation,input={},options={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error(t('Session indisponible. Reconnectez-vous.'));
    const body=new URLSearchParams({action:options.action||'triplan_next_users',operation,nonce:config.nonce});
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined)body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:options.signal});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!options.write)throw error;throw fail(options.write?t('Enregistrement non confirmé. Relisez la fiche avant de réessayer.'):t('Utilisateurs indisponibles.'),{cause:error,...(options.write?{uncertain:true,saved:true}:{})});}
    if(!response.ok||result?.success!==true)throw fail(result?.data?.message||t('Réponse indisponible.'),{status:response.status,...(options.write&&(response.status>=500||result?.data?.uncertain||typeof result?.success!=='boolean')?{uncertain:true,saved:true}:{})});
    if(!result.data||typeof result.data!=='object')throw fail(t('Réponse incomplète.'),options.write?{uncertain:true,saved:true}:{});
    return result.data;
  }
  function model(row){identity(row?.kind,row?.id);if(typeof row.version!=='string'||!row.version)throw Error(t('Version de la fiche indisponible.'));return {...row,detailsLoaded:true};}
  async function context(options={}){const value=await request('context',{},options);if(!Array.isArray(value.users)||!Array.isArray(value.role_rows)||!value.roles||!value.statuses)throw Error(t('Liste des utilisateurs incomplète.'));return {...value,users:value.users.map(model),role_rows:value.role_rows.map(model)};}
  const get=async(kind,id,options={})=>model(await request('read',identity(kind,id),options));
  async function save(kind,id,patch,options={}){const result=await request('save',{...identity(kind,id),patch},{...options,write:true});try{return model(result);}catch(error){throw fail(t('Modification reçue. Relisez la fiche pour confirmer son état.'),{uncertain:true,saved:true,cause:error});}}
  const action=(kind,id,operation,patch,options={})=>request(operation,{...identity(kind,id),patch},{...options,write:true});
  // request() also serves an application directory's source (hook usersDirectory) on its own endpoint.
  window.TriplanNextUsers={context,get,save,action,model,request,
    invite:values=>request('',values,{action:'crm_invite_user',write:true}),
    conflicts:(role,menu)=>request('',{role_id:role==='new'?'new':role,menu_id:menu},{action:'crm_menus_conflicts'}),
    resolveConflict:(key,menu,revision)=>request('',{key,menu_id:menu,revision},{action:'crm_menus_resolve',write:true})};
})();
