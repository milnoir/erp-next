/* Users module (#1094): the user and role record kinds and the « Utilisateurs et rôles » page, registered on the
   shared workspace. Users and roles have their own lease in users.js, not the record editor. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,query=config.route?.query||{};
  let usersTask,usersContext;
  function ensureUsers(){
    return usersTask ||= (async()=>{W.region('users','users-page');W.style('users.css');W.style('user-phone.css');for(const name of ['user-phone.js','user-data.js','users.js','users-page.js'])await W.script(name);usersContext=await window.TriplanNextUsers.context();window.PrototypeUsersPage.mount({open:(kind,id)=>W.open(id,kind),notice:W.notify,modal:W.modal,onContext:value=>{usersContext=value;}});})().catch(error=>{usersTask=null;throw error;});
  }
  const access=(kind,spec)=>host.kind(kind,{...spec,shape:'contactWorkspace',access:true,
    ensure:ensureUsers,load:(id,...rest)=>window.TriplanNextUsers.get(kind,id,...rest),render:record=>window.PrototypeUsers.render(record),keep:true,
    actions:record=>window.PrototypeUsers.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),
    run:({key,action})=>W.modules.get(key)?.controllers.user?.run(action),
    mount(record,api){
      // A created role is saved as role:new, then keeps its tab under its new id.
      let key=api.key;
      api.attach('user','.user-workspace',placeholder=>window.PrototypeUsers.mount(placeholder,record,{context:usersContext,notify:W.notify,modal:W.modal,confirm:W.confirm,onSaved:async fresh=>{const old=key;W.records.set(old,{...fresh,detailsLoaded:true});if(kind==='role'&&host.idOf(old)==='new'){const next='role:'+fresh.id;W.rekey(old,next);key=next;}W.chrome();await window.PrototypeUsersPage.reload?.({quiet:true});},onReconciled:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();},onRemoved:()=>{W.close(key,true);void window.PrototypeUsersPage.reload?.({quiet:true});},onChange:()=>W.sync(),reauthenticate:()=>{location.href=W.safeHref('login');}}),
        controller=>controller?.sync?.(record,usersContext));
    }});
  access('user',{icon:'user',label:t('utilisateur')});
  access('role',{textId:true,icon:'user-shield',label:t('rôle')});
  host.page('users',{match:()=>['users','roles'].includes(page),list:t('utilisateurs'),opens:route=>route.role_id?'role':route.user_id?'user':null,mount:()=>{
    W.region('users','users-page');
    window.PrototypeLayout.prepare('users',{hasTabs:!!(query.user_id||query.role_id)});$('.skip-link').href='#users-page';$('.skip-link').textContent=t('Aller aux utilisateurs');
    const ready=async()=>{try{await ensureUsers();await window.PrototypeUsersPage.activate(page==='roles'||query.tab==='roles'?'role':'user');const kind=query.role_id?'role':'user',id=query.role_id||query.user_id;if(id)await W.open(id,kind);W.chrome();}catch(error){W.clearLoading();$('#users-page').innerHTML=W.empty({title:t('Utilisateurs indisponibles'),detail:error.message,action:'retry-users-page',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-users-page"]'))void ready();});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of W.modules.values())void entry.controllers.user?.heartbeat?.().catch(()=>{});return window.PrototypeUsersPage?.heartbeat?.();});
  }});
  W.extend({
    selected(selected,opened){window.PrototypeUsersPage?.selected(selected,opened);},
    unsaved:()=>!!window.PrototypeUsersPage?.hasPending?.(),
  });
})();
