/* Accompagnateurs directory (#646): the users module's source contract over the unchanged triplan_field_team
   endpoint (FieldTeamDirectory: list, save, create). Identity stays read-only; only roles and status are saved,
   with the member's version. */
(() => {
  'use strict';
  const users=window.TriplanNextUsers,endpoint={action:'triplan_field_team'};
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const model=row=>users.model({...row,kind:'user',canEdit:row.can_edit===true});
  async function context(options={}){
    const value=await users.request('list',{},{...endpoint,signal:options.signal});
    if(!Array.isArray(value.users)||!value.roles||!value.statuses)throw Error('Liste des accompagnateurs incomplète.');
    return {...value,users:value.users.map(model),role_rows:[],can_invite:true,invite_roles:[]};
  }
  async function get(kind,id,options={}){
    if(kind!=='user')throw Error('Fiche invalide.');
    const row=(await context(options)).users.find(item=>String(item.id)===String(id));
    if(!row)throw fail('Ce membre n’est plus dans l’annuaire.',{status:404});
    return row;
  }
  async function save(kind,id,patch,options={}){
    if(kind!=='user'||patch?.section!=='access')throw Error('Seuls les rôles et le statut se modifient ici.');
    await users.request('save',{user_id:id,roles:patch.values?.roles,status:patch.values?.status,version:patch.version},{...endpoint,...options,write:true});
    try{return await get(kind,id);}catch(error){throw fail('Modification reçue. Relisez la fiche pour confirmer son état.',{uncertain:true,saved:true,cause:error});}
  }
  async function invite(values){
    const result=await users.request('create',{first_name:values.first_name,last_name:values.last_name,email:values.email},{...endpoint,write:true});
    return {message:result.message,user:result.id?{id:result.id}:null};
  }
  window.TriplanNextFieldTeam={context,get,save,invite,model,action:async()=>{throw Error('Action indisponible dans l’annuaire.');}};
})();
