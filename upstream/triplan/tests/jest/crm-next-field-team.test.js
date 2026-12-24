// Accompagnateurs directory (#646): the field team source over triplan_field_team, and the users module's
// directory route (hook usersDirectory) on the shared host.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const member=extra=>({id:81004,name:'Test Équipe 04',first_name:'Test',last_name:'Équipe 04',email:'staff-04@example.test',username:'test-staff-04',phone:'',roles:['accompagnateur'],status:'team',
  last_login:null,last_login_label:'Non enregistrée',can_edit:true,identity_readonly:true,can_reset_password:false,can_change_password:false,version:'field-1',...extra});
const list=users=>({users,roles:{accompagnateur:'Accompagnateur',content_creator:'Créateur de contenu'},role_rows:[{id:'accompagnateur',name:'Accompagnateur',users_count:1,access:{allowed:true}}],
  statuses:{team:'Team',freelance:'Freelance',former:'Former',banned:'Banned'},can_manage_roles:false,phone_countries:[],directory:true});
const sent=call=>Object.fromEntries(call[1].body);

describe('field team source',()=>{
  let api,fetchMock;
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal'};window.eval(read('transport.js'));window.eval(read('user-data.js'));window.eval(read('field-team-data.js'));api=window.TriplanNextFieldTeam;});
  afterEach(()=>{for(const name of ['TriplanNextUsers','TriplanNextFieldTeam','TriplanNextConfig'])delete window[name];});

  test('lists the members as user records of the users module, without roles to manage',async()=>{
    fetchMock.mockResolvedValueOnce(response(list([member(),member({id:81005,can_edit:false,version:'field-2'})])));
    const context=await api.context();
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_field_team',operation:'list',nonce:'normal'});
    expect(context.users.map(row=>[row.kind,row.id,row.canEdit,row.identity_readonly,row.detailsLoaded])).toEqual([['user',81004,true,true,true],['user',81005,false,true,true]]);
    expect(context).toMatchObject({role_rows:[],can_invite:true,invite_roles:[],statuses:{former:'Former'}});
    fetchMock.mockResolvedValueOnce(response({users:null,roles:{},statuses:{}}));await expect(api.context()).rejects.toThrow('Liste des accompagnateurs incomplète.');
  });

  test('reads one member from the list; a member who left the directory is not found',async()=>{
    fetchMock.mockResolvedValue(response(list([member()])));
    expect((await api.get('user',81004)).version).toBe('field-1');
    await expect(api.get('user',81009)).rejects.toMatchObject({message:'Ce membre n’est plus dans l’annuaire.',status:404});
    await expect(api.get('role','accompagnateur')).rejects.toThrow('Fiche invalide.');
  });

  test('saves only roles and status with the member version, then reads the member again',async()=>{
    fetchMock.mockResolvedValueOnce(response({message:'Affectation et statut enregistrés.'})).mockResolvedValueOnce(response(list([member({roles:['accompagnateur','content_creator'],status:'freelance',version:'field-2'})])));
    const saved=await api.save('user',81004,{section:'access',values:{roles:['accompagnateur','content_creator'],status:'freelance'},version:'field-1'});
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_field_team',operation:'save',nonce:'normal',user_id:'81004',roles:'["accompagnateur","content_creator"]',status:'freelance',version:'field-1'});
    expect(saved).toMatchObject({status:'freelance',version:'field-2',roles:['accompagnateur','content_creator']});
    await expect(api.save('user',81004,{section:'identity',values:{first_name:'X'},version:'field-2'})).rejects.toThrow('Seuls les rôles et le statut se modifient ici.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test('a refused save says why; a save whose reread fails is uncertain',async()=>{
    fetchMock.mockResolvedValueOnce(response({message:'Ce compte a changé. Rechargez la fiche.'},409));
    await expect(api.save('user',81004,{section:'access',values:{roles:['accompagnateur'],status:'team'},version:'old'})).rejects.toMatchObject({message:'Ce compte a changé. Rechargez la fiche.',status:409});
    fetchMock.mockResolvedValueOnce(response({message:'Affectation et statut enregistrés.'})).mockRejectedValueOnce(Error('offline'));
    await expect(api.save('user',81004,{section:'access',values:{roles:['accompagnateur'],status:'team'},version:'field-1'})).rejects.toMatchObject({uncertain:true,saved:true});
  });

  test('creates a member from the names and email only, and names the new record',async()=>{
    fetchMock.mockResolvedValueOnce(response({id:81030,message:'Accompagnateur ajouté.'}));
    expect(await api.invite({first_name:'Test',last_name:'Nouveau',email:'nouveau@example.test',role:'administrator'})).toEqual({message:'Accompagnateur ajouté.',user:{id:81030}});
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_field_team',operation:'create',nonce:'normal',first_name:'Test',last_name:'Nouveau',email:'nouveau@example.test'});
    await expect(api.action('user',81004,'archive',{})).rejects.toThrow('Action indisponible dans l’annuaire.');
  });
});

describe('users module directory route',()=>{
  let W,source,page,spec;
  const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
  function boot(route){
    document.body.innerHTML='<a class="skip-link" href="#main">Aller au contenu</a><h1 class="page-title">Titre</h1><div id="users-page"></div>';
    window.TriplanNextConfig={route};
    window.eval(read('host.js'));
    W={region:jest.fn(),style:jest.fn(),script:jest.fn(async()=>{}),open:jest.fn(async()=>{}),chrome:jest.fn(),notify:jest.fn(),modal:jest.fn(),confirm:jest.fn(),clearLoading:jest.fn(),empty:()=>'',extend:jest.fn(),modules:new Map(),records:new Map()};
    window.CrmNextWorkspace=W;window.TriplanNextEditor={};window.PrototypeLayout={prepare:jest.fn()};
    page={mount:jest.fn(),activate:jest.fn(async()=>true)};window.CrmNextUsersPage=page;
    window.TriplanNextUsers={context:jest.fn(async()=>({users:[]})),get:jest.fn()};
    source={context:jest.fn(async()=>list([])),get:jest.fn(async()=>({id:81004}))};
    spec={page:'accompagnateurs',list:'accompagnateurs',skip:'Aller aux accompagnateurs',create:'Ajouter un accompagnateur',data:jest.fn(async()=>source)};
    window.CrmNextHooks.provide('usersDirectory',spec);
    window.eval(read('user-host.js'));
    return window.CrmNextHost;
  }
  afterEach(()=>{window.CrmNextHooks.provide('usersDirectory',undefined);for(const name of ['CrmNextHost','CrmNextWorkspace','TriplanNextEditor','PrototypeLayout','CrmNextUsersPage','TriplanNextUsers','TriplanNextConfig'])delete window[name];});

  test('the directory route mounts the users page on the application source, users only',async()=>{
    const host=boot({page:'accompagnateurs',query:{user_id:'81004',role_id:'administrator'}});
    expect(host.start()).toBe('users');await settle();
    expect(host.pageSpec('users').list).toBe('accompagnateurs');expect(document.querySelector('.skip-link').textContent).toBe('Aller aux accompagnateurs');expect(document.querySelector('.page-title').textContent).toBe('Titre');
    expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('users',{hasTabs:true});
    expect(spec.data).toHaveBeenCalledTimes(1);expect(source.context).toHaveBeenCalledTimes(1);expect(window.TriplanNextUsers.context).not.toHaveBeenCalled();
    expect(page.mount).toHaveBeenCalledWith(expect.objectContaining({data:source,directory:spec}));expect(page.activate).toHaveBeenCalledWith('user');
    expect(W.open).toHaveBeenCalledTimes(1);expect(W.open).toHaveBeenCalledWith('81004','user');
    expect(host.pageSpec('users').opens({role_id:'administrator'})).toBeNull();
    await host.spec('user').load(81004);expect(source.get).toHaveBeenCalledWith('user',81004);expect(window.TriplanNextUsers.get).not.toHaveBeenCalled();
  });

  test('the users route keeps the users module source and its roles',async()=>{
    const host=boot({page:'roles',query:{role_id:'crm_photo'}});
    expect(host.start()).toBe('users');await settle();
    expect(spec.data).not.toHaveBeenCalled();expect(window.TriplanNextUsers.context).toHaveBeenCalledTimes(1);
    expect(page.mount).toHaveBeenCalledWith(expect.objectContaining({data:window.TriplanNextUsers,directory:null}));expect(page.activate).toHaveBeenCalledWith('role');
    expect(W.open).toHaveBeenCalledWith('crm_photo','role');expect(host.pageSpec('users').list).toBe('rôles');
  });

  test('another route never mounts the users page',()=>{
    expect(boot({page:'editions',query:{}}).start()).toBeNull();
  });
});
