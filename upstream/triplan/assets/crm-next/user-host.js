/* Users module (#1094): the user and role record kinds and the « Utilisateurs et rôles » page, registered on the
   shared workspace. Users and roles have their own lease in users.js, not the record editor.
   An application may show a directory of some users on its own route (hook usersDirectory): {page, list, skip,
   create, submit, hint, data()}, where data() resolves to a source with TriplanNextUsers' contract (context, get,
   save, action, invite). The page then lists that source's users only, without roles. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,query=config.route?.query||{};
  const directory=()=>{const spec=window.CrmNextHooks?.get('usersDirectory');return spec&&spec.page===page?spec:null;};
  let usersTask,usersContext,source;
  function ensureUsers(){
    return usersTask ||= (async()=>{W.region('users','users-page');W.style('users.css');W.style('user-phone.css');for(const name of ['user-phone.js','user-data.js','users.js','users-page.js'])await W.script(name);const scoped=directory();source=scoped?await scoped.data():window.TriplanNextUsers;usersContext=await source.context();window.PrototypeUsersPage.mount({data:source,directory:scoped,open:(kind,id)=>W.open(id,kind),notice:W.notify,modal:W.modal,onContext:value=>{usersContext=value;}});})().catch(error=>{usersTask=null;throw error;});
  }
  const access=(kind,spec)=>host.kind(kind,{...spec,shape:'contactWorkspace',access:true,
    ensure:ensureUsers,load:(id,...rest)=>(source||window.TriplanNextUsers).get(kind,id,...rest),render:record=>window.PrototypeUsers.render(record),keep:true,
    actions:record=>window.PrototypeUsers.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),
    run:({key,action})=>W.modules.get(key)?.controllers.user?.run(action),
    mount(record,api){
      // A created role is saved as role:new, then keeps its tab under its new id.
      let key=api.key;
      api.attach('user','.user-workspace',placeholder=>window.PrototypeUsers.mount(placeholder,record,{data:source,context:usersContext,notify:W.notify,modal:W.modal,confirm:W.confirm,onSaved:async fresh=>{const old=key;W.records.set(old,{...fresh,detailsLoaded:true});if(kind==='role'&&host.idOf(old)==='new'){const next='role:'+fresh.id;W.rekey(old,next);key=next;}W.chrome();await window.PrototypeUsersPage.reload?.({quiet:true});},onReconciled:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();},onRemoved:()=>{W.close(key,true);void window.PrototypeUsersPage.reload?.({quiet:true});},onChange:()=>W.sync(),reauthenticate:()=>{location.href=W.safeHref('login');}}),
        controller=>controller?.sync?.(record,usersContext));
    }});
  access('user',{icon:'user',label:t('utilisateur')});
  access('role',{textId:true,icon:'user-shield',label:t('rôle')});
  host.page('users',{match:()=>['users','roles'].includes(page)||!!directory(),list:t('utilisateurs'),opens:route=>route.role_id&&!directory()?'role':route.user_id?'user':null,mount:()=>{
    const scoped=directory();if(scoped)host.page('users',{...host.pageSpec('users'),list:scoped.list});
    W.region('users','users-page');
    window.PrototypeLayout.prepare('users',{hasTabs:!!(query.user_id||!scoped&&query.role_id)});$('.skip-link').href='#users-page';$('.skip-link').textContent=scoped?.skip??t('Aller aux utilisateurs');
    const ready=async()=>{try{await ensureUsers();await window.PrototypeUsersPage.activate(!scoped&&(page==='roles'||query.tab==='roles')?'role':'user');const kind=!scoped&&query.role_id?'role':'user',id=kind==='role'?query.role_id:query.user_id;if(id)await W.open(id,kind);W.chrome();}catch(error){W.clearLoading();$('#users-page').innerHTML=W.empty({title:t('Utilisateurs indisponibles'),detail:error.message,action:'retry-users-page',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-users-page"]'))void ready();});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>{for(const entry of W.modules.values())void entry.controllers.user?.heartbeat?.().catch(()=>{});return window.PrototypeUsersPage?.heartbeat?.();});
  }});
  W.extend({
    selected(selected,opened){window.PrototypeUsersPage?.selected(selected,opened);},
    unsaved:()=>!!window.PrototypeUsersPage?.hasPending?.(),
  });
})();
