/* Users module (#1094): the user and role record kinds and the « Utilisateurs et rôles » page, registered on the
   shared workspace. Users and roles have their own lease in users.js, not the record editor.
   An application may show a directory of some users on its own route (hook usersDirectory): {page, list, skip,
   create, submit, hint, data()}, where data() resolves to a source with CrmNextUserData' contract (context, get,
   save, action, invite). The page then lists that source's users only, without roles. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.CrmNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,query=config.route?.query||{};
  const directory=()=>{const spec=window.CrmNextHooks?.get('usersDirectory');return spec&&spec.page===page?spec:null;};
  const shown=()=>['users','roles'].includes(page)||!!directory();
  // The record an address names: a role before a user; a directory has no roles.
  const named=params=>{const kind=!directory()&&params.role_id?'role':'user',id=params[kind+'_id'];return id?{kind,id}:null;};
  const brand=document.title;
  let usersTask,usersContext,source;
  // The page heading, the browser tab, the list and the skip link name the tab shown (#1388).
  function label(kind){
    const title=kind==='role'?t('Rôles'):t('Utilisateurs');
    $('.page-title').textContent=title;document.title=[title,brand].filter(Boolean).join(' — ');
    host.page('users',{...host.pageSpec('users'),list:kind==='role'?t('rôles'):t('utilisateurs')});
    $('.skip-link').textContent=kind==='role'?t('Aller aux rôles'):t('Aller aux utilisateurs');
  }
  // The skip link holds the whole address: the page has a <base>, so « #users-page » alone would leave it.
  function address(change){
    const url=new URL(location.href);change?.(url);
    if(url.href!==location.href)history.replaceState(history.state,'',url.href);
    $('.skip-link').href=url.href.split('#')[0]+'#users-page';
  }
  // An application may not serve /CRM/roles: only a page opened there uses it; elsewhere the tab is ?tab=roles.
  function follow(kind){
    label(kind);window.CrmNextLayout.setPage('users');
    address(url=>{
      const route=page==='roles'&&W.safeHref(kind==='role'?'roles':'users');if(route)url.pathname=new URL(route).pathname;
      if(kind==='role'&&!route)url.searchParams.set('tab','roles');else url.searchParams.delete('tab');
    });
  }
  function ensureUsers(){
    return usersTask ||= (async()=>{W.region('users','users-page');W.style('users.css');W.style('user-phone.css');for(const name of ['user-phone.js','user-data.js','users.js','users-page.js'])await W.script(name);const scoped=directory();source=scoped?await scoped.data():window.CrmNextUserData;usersContext=await source.context();window.CrmNextUsersPage.mount({data:source,directory:scoped,open:(kind,id)=>W.open(id,kind),notice:W.notify,modal:W.modal,onMode:follow,onContext:value=>{usersContext=value;}});})().catch(error=>{usersTask=null;throw error;});
  }
  const access=(kind,spec)=>host.kind(kind,{...spec,shape:'contactWorkspace',access:true,
    ensure:ensureUsers,load:(id,...rest)=>(source||window.CrmNextUserData).get(kind,id,...rest),render:record=>window.CrmNextUsers.render(record),keep:true,
    actions:record=>window.CrmNextUsers.actions(record).map(item=>({...item,tone:item.danger?'danger':item.tone})),
    run:({key,action})=>W.modules.get(key)?.controllers.user?.run(action),
    mount(record,api){
      // A created role is saved as role:new, then keeps its tab under its new id.
      let key=api.key;
      api.attach('user','.user-workspace',placeholder=>window.CrmNextUsers.mount(placeholder,record,{data:source,context:usersContext,notify:W.notify,modal:W.modal,confirm:W.confirm,onSaved:async fresh=>{const old=key;W.records.set(old,{...fresh,detailsLoaded:true});if(kind==='role'&&host.idOf(old)==='new'){const next='role:'+fresh.id;W.rekey(old,next);key=next;}W.chrome();await window.CrmNextUsersPage.reload?.({quiet:true});},onReconciled:fresh=>{W.records.set(key,{...fresh,detailsLoaded:true});W.chrome();},onRemoved:()=>{W.close(key,true);void window.CrmNextUsersPage.reload?.({quiet:true});},onChange:()=>W.sync(),reauthenticate:()=>{location.href=W.safeHref('login');}}),
        controller=>controller?.sync?.(record,usersContext));
    }});
  access('user',{icon:'user',label:t('utilisateur')});
  access('role',{textId:true,icon:'user-shield',label:t('rôle')});
  host.page('users',{match:shown,list:t('utilisateurs'),opens:route=>named(route)?.kind??null,mount:()=>{
    const scoped=directory(),tab=!scoped&&(page==='roles'||query.tab==='roles')?'role':'user',record=named(query);
    if(scoped){host.page('users',{...host.pageSpec('users'),list:scoped.list});$('.skip-link').textContent=scoped.skip??t('Aller aux utilisateurs');}else label(tab);
    W.region('users','users-page');
    window.CrmNextLayout.prepare('users',{hasTabs:!!record});address();
    const ready=async()=>{try{await ensureUsers();await window.CrmNextUsersPage.activate(tab);if(record)await W.open(record.id,record.kind);W.chrome();}catch(error){W.clearLoading();$('#users-page').innerHTML=W.empty({title:t('Utilisateurs indisponibles'),detail:error.message,action:'retry-users-page',label:t('Réessayer')});}};
    W.extend({actions:{'retry-users-page':()=>{void ready();}}});void ready();
    window.CrmNextEditor.watchHeartbeat?.(()=>{for(const entry of W.modules.values())void entry.controllers.user?.heartbeat?.().catch(()=>{});return window.CrmNextUsersPage?.heartbeat?.();});
  }});
  W.extend({
    selected(selected,opened){window.CrmNextUsersPage?.selected(selected,opened);},
    // A closed record leaves the address, so that reloading the page does not open it again (#1388).
    forget(key){
      if(!shown())return;
      const record=named(Object.fromEntries(new URL(location.href).searchParams));
      if(record&&host.keyOf(record.id,record.kind)===key)address(url=>{url.searchParams.delete('user_id');url.searchParams.delete('role_id');});
    },
    unsaved:()=>!!window.CrmNextUsersPage?.hasPending?.(),
  });
})();
