/* User administration transport. Existing WordPress capabilities and services remain authoritative. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const identity=(kind,id)=>{if(!['user','role'].includes(kind)||!(kind==='user'?/^[1-9]\d*$/:/^[a-z0-9_-]+$/).test(String(id)))throw Error(t('Fiche invalide.'));return {kind,id};};
  // Through the shared transport (#1187), with the users' own wording. Objects (null included) travel as JSON; an
  // uncertain write is also `saved`: the page treats it as possibly saved and asks for a re-read.
  async function request(operation,input={},options={}){
    const values={operation};
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined)values[key]=typeof value==='object'?JSON.stringify(value):value;});
    const unknown=t('Enregistrement non confirmé. Relisez la fiche avant de réessayer.'),lost=options.write?unknown:t('Utilisateurs indisponibles.'),session=t('Session indisponible. Reconnectez-vous.'),refused=t('Réponse indisponible.');
    try{return await window.CrmNextTransport.read(options.action||'triplan_next_users',values,options.signal,'POST',{write:!!options.write,object:true,messages:{session,origin:session,offline:lost,invalid:lost,uncertain:unknown,denied:refused,failed:refused,incomplete:t('Réponse incomplète.')}});}
    catch(error){if(error.uncertain)error.saved=true;throw error;}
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
