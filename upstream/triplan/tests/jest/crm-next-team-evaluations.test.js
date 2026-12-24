// « Évaluations équipe » (#648): the source over triplan_team_evaluations and the record (answers, scores, moderation with
// the evaluation's version, link and WhatsApp state of a pending evaluation, deletion).
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const QUESTIONS=[{name:'team_score',label:'Note globale',type:'rating',scope:'general',enabled:true},{name:'team_notes',label:'Commentaire',type:'text',scope:'general',enabled:true},
  {name:'retired',label:'Question retirée',type:'text',scope:'general',enabled:false},{name:'provider_score',label:'Note du prestataire',type:'rating',scope:'provider',enabled:true},
  {name:'driver_score',label:'Note du chauffeur',type:'rating',scope:'driver',enabled:true}];
const raw=(id,state,extra={})=>({id,edition_id:3006,edition:'Test — Atlas · 02/11/2026',member:'Test Membre',user_id:8001,version:'v'+id,url:'https://example.test/CRM/team-evaluation?evaluation_id='+id+'-t',state,
  form:{questions:QUESTIONS},answers:{},providers:[{id:8101,name:'Test — Transport',type:'transport'}],drivers:[{key:'8101_5101',provider_id:8101,contact_id:5101,name:'Test Chauffeur',provider:'Test — Transport'}],
  scores:{},driver_scores:{},provider_answers:{},driver_answers:{},ignored:false,ignored_providers:[],ignored_drivers:[],submitted_at:0,messages:{},...extra});
const answered=extra=>raw(7713,'submitted',{submitted_at:1793440800,answers:{team_score:'9',team_notes:'Test — groupe agréable.',retired:'Ancienne réponse'},scores:{8101:8},driver_scores:{'8101_5101':3},
  provider_answers:{8101:{provider_score:'8'}},driver_answers:{'8101_5101':{driver_score:'3'}},...extra});
const sent=call=>Object.fromEntries(call[1].body);

describe('team evaluations source',()=>{
  let api,fetchMock;
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.eval(read('team-evaluations-data.js'));api=window.TriplanNextTeamEvaluations;});
  afterEach(()=>{jest.useRealTimers();delete window.TriplanNextTeamEvaluations;});

  test('lists the evaluations with the enabled questions and the classic WhatsApp state',async()=>{
    fetchMock.mockResolvedValueOnce(response({rows:[answered(),raw(7712,'pending',{messages:{first:{phase:'sent'}}}),raw(7711,'pending')],can_moderate:true}));
    const result=await api.list();
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_team_evaluations',operation:'list',nonce:'n0nce'});
    expect(result.canModerate).toBe(true);
    expect(result.rows.map(row=>[row.id,row.kind,row.name,row.delivery,row.canModerate])).toEqual([[7713,'team-evaluation','Test Membre','Terminée',true],[7712,'team-evaluation','Test Membre','Envoyé',true],[7711,'team-evaluation','Test Membre','En attente du modèle ou de l’heure d’envoi',true]]);
    expect(result.rows[0].questions.map(question=>question.name)).toEqual(['team_score','team_notes','provider_score','driver_score']);
    fetchMock.mockResolvedValueOnce(response({rows:[{...answered(),state:'deleted'}]}));await expect(api.list()).rejects.toThrow('Une évaluation reçue est invalide.');
    fetchMock.mockResolvedValueOnce(response({message:'Accès refusé.'},403));await expect(api.list()).rejects.toMatchObject({message:'Accès refusé.',status:403});
  });

  test('WordPress titles arrive with HTML entities and are shown as text',()=>{
    const row=api.model(raw(7711,'pending',{edition:'Test Atlas &#8211; Imlil &#038; Tizi &lt;b&gt;',member:'Test O&#8217;Neil',
      providers:[{id:8101,name:'Test &#8211; Transport'}],drivers:[{key:'8101_5101',name:'Test Chauffeur',provider:'Test &#8211; Transport'}]}));
    expect([row.edition,row.member,row.providers[0].name,row.drivers[0].provider]).toEqual(['Test Atlas – Imlil & Tizi <b>','Test O’Neil','Test – Transport','Test – Transport']);
  });

  test('a record reads the list again after ten seconds; one no longer listed is not found',async()=>{
    jest.useFakeTimers({now:new Date('2026-12-08T10:00:00Z')});
    fetchMock.mockResolvedValue(response({rows:[answered()],can_moderate:false}));
    await api.list();expect((await api.get(7713)).canModerate).toBe(false);expect(fetchMock).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date('2026-12-08T10:00:11Z'));await api.get(7713);expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(api.get(7799)).rejects.toMatchObject({message:'Cette évaluation n’est plus dans la liste.',status:404});
  });

  test('moderation sends the choices with the version and answers the new record; a lost answer is uncertain',async()=>{
    fetchMock.mockResolvedValueOnce(response(answered({ignored_providers:[8101],version:'v2'})));
    const saved=await api.moderate(7713,{ignored:false,ignored_providers:[8101],ignored_drivers:['8101_5101'],version:'v7713'});
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_team_evaluations',operation:'moderate',nonce:'n0nce',id:'7713',payload:'{"ignored":false,"ignored_providers":[8101],"ignored_drivers":["8101_5101"],"version":"v7713"}'});
    expect(saved).toMatchObject({version:'v2',ignored_providers:[8101],canModerate:true});
    fetchMock.mockResolvedValueOnce(response({message:'Cette évaluation a changé. Rechargez-la.'},409));
    await expect(api.moderate(7713,{version:'old'})).rejects.toMatchObject({message:'Cette évaluation a changé. Rechargez-la.',status:409});
    fetchMock.mockRejectedValueOnce(TypeError('Failed to fetch'));await expect(api.moderate(7713,{version:'v2'})).rejects.toMatchObject({uncertain:true});
    fetchMock.mockResolvedValueOnce(response({message:'Erreur.'},500));await expect(api.remove(7713,'v2')).rejects.toMatchObject({uncertain:true});
    fetchMock.mockResolvedValueOnce(response({deleted:true}));await api.remove(7713,'v2');
    expect(sent(fetchMock.mock.calls.at(-1))).toEqual({action:'triplan_team_evaluations',operation:'delete',nonce:'n0nce',id:'7713',payload:'{"version":"v2"}'});
  });
});

describe('team evaluation record',()=>{
  let host,controller,data,options;
  const model=(value,canModerate=true)=>window.TriplanNextTeamEvaluations.model(value,canModerate);
  function mount(record){
    host=document.createElement('div');host.innerHTML=window.PrototypeTeamEvaluations.render(record);document.body.replaceChildren(host);
    const placeholder=host.querySelector('.team-evaluation-workspace');
    // The workspace adds « Autres actions » to the heading after the first render.
    const menu=document.createElement('button');menu.dataset.contextHeader='';placeholder.querySelector('.identity-actions').append(menu);
    controller=window.PrototypeTeamEvaluations.mount(placeholder,record,options);return placeholder;
  }
  beforeEach(()=>{
    window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.fetch=jest.fn();window.eval(read('team-evaluations-data.js'));window.eval(read('team-evaluations.js'));
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.CrmConfirm={open:jest.fn(async()=>true)};window.PrototypeCopy={write:jest.fn(async()=>{})};
    data={moderate:jest.fn(),remove:jest.fn(async()=>true)};
    options={data,notify:jest.fn(),remind:jest.fn(async()=>{}),refresh:jest.fn(async()=>{}),onSaved:jest.fn(),onRemoved:jest.fn(),onChange:jest.fn()};
  });
  afterEach(()=>{controller?.destroy();for(const name of ['TriplanNextTeamEvaluations','PrototypeTeamEvaluations'])delete window[name];});

  test('an answered evaluation shows its answers and scores; ignored answers stay readable',()=>{
    const root=mount(model(answered({ignored_drivers:['8101_5101']})));
    expect(root.querySelector('#record-name').textContent).toBe('Test Membre');
    expect([...root.querySelectorAll('.identity-name .status-cell')].map(node=>node.textContent)).toEqual(['Remplie','Incluse']);expect([...root.querySelectorAll('.identity-fact')].at(-1).textContent).toMatch(/^Réponse du \d{2}\/1[01]\/2026$/);
    expect(root.querySelector('.contact-actions [data-edition="3006"]').textContent).toBe('Édition');
    expect([...root.querySelectorAll('[data-team-evaluation-block="scores"] li')].map(node=>node.textContent)).toEqual(['Évaluation entièreIncluse','Test — Transport8 / 10Incluse','Test Chauffeur · Test — Transport3 / 10Ignorée']);
    expect([...root.querySelectorAll('[data-team-evaluation-block="general"] .team-evaluation-answer')].map(node=>node.textContent)).toEqual(['Note globale9 / 10','CommentaireTest — groupe agréable.']);
    expect(root.querySelector('[data-team-evaluation-block="driver-8101_5101"]').textContent).toBe('Test Chauffeur · Test — TransportIgnorée3 / 10Note du chauffeur3 / 10');
    expect(root.querySelector('[data-team-evaluation-block="driver-8101_5101"] .team-evaluation-score').dataset.tone).toBe('bad');
    expect(window.PrototypeTeamEvaluations.actions(model(answered())).map(item=>item.action)).toEqual(['edit','refresh','delete']);
    expect(window.PrototypeTeamEvaluations.actions(model(answered(),false)).map(item=>item.action)).toEqual(['refresh']);
    expect(root.querySelector('[data-team-evaluation-edit]')).not.toBeNull();
  });

  test('moderation edits the choices as one section and saves them with the version read',async()=>{
    const fresh=model(answered({ignored:true,ignored_providers:[8101],version:'v2'}));data.moderate.mockResolvedValue(fresh);
    const root=mount(model(answered()));
    controller.run('edit');expect(controller.hasDraft()).toBe(true);
    expect([...root.querySelectorAll('.team-evaluation-toggle')].map(node=>node.textContent)).toEqual(['Ignorer cette évaluation','Ignorer la note de Test — Transport 8 / 10','Ignorer la note de Test Chauffeur · Test — Transport 3 / 10']);
    const form=root.querySelector('[data-team-evaluation-form]');
    for(const selector of ['[name="ignored"]','[data-ignore-provider="8101"]']){const input=form.querySelector(selector);input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));}
    expect(root.querySelector('[data-context-header]')).not.toBeNull();
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
    expect(data.moderate).toHaveBeenCalledWith(7713,{ignored:true,ignored_providers:[8101],ignored_drivers:[],version:'v7713'});
    expect(options.onSaved).toHaveBeenCalledWith(fresh);expect(options.notify).toHaveBeenCalledWith('Scores mis à jour.');expect(controller.hasDraft()).toBe(false);
    expect(root.querySelector('[data-team-evaluation-block="scores"] li').textContent).toBe('Évaluation entièreIgnorée');
    // The workspace's « Autres actions » stays in the heading across redraws.
    expect(root.querySelector('.identity-actions [data-context-header]')).not.toBeNull();
  });

  test('a changed evaluation keeps the draft and says so; a lost answer locks the record until it is read again',async()=>{
    const root=mount(model(answered()));controller.edit();
    data.moderate.mockRejectedValueOnce(Object.assign(Error('Cette évaluation a changé. Rechargez-la.'),{status:409}));
    root.querySelector('[data-team-evaluation-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
    const alert=root.querySelector('[data-team-evaluation-form] [role="alert"]');expect(alert.hidden).toBe(false);expect(alert.textContent).toBe('Cette évaluation a changé. Rechargez-la.');expect(controller.hasDraft()).toBe(true);
    // A newer record read meanwhile keeps the draft (and its old version).
    controller.sync(model(answered({version:'v9'})),{fresh:true});expect(controller.hasDraft()).toBe(true);
    data.moderate.mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé.'),{uncertain:true}));
    root.querySelector('[data-team-evaluation-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();
    expect(data.moderate).toHaveBeenLastCalledWith(7713,expect.objectContaining({version:'v7713'}));
    expect(root.querySelector('[data-team-evaluation-save]').disabled).toBe(true);expect(root.querySelector('[data-team-evaluation-cancel]').disabled).toBe(false);
    root.querySelector('[data-team-evaluation-cancel]').click();expect(controller.hasDraft()).toBe(false);expect(root.querySelector('[data-team-evaluation-edit]').disabled).toBe(true);
    await controller.run('delete');expect(data.remove).not.toHaveBeenCalled();
    controller.sync(model(answered({version:'v10'})),{fresh:true});expect(root.querySelector('[data-team-evaluation-edit]').disabled).toBe(false);
  });

  test('a pending evaluation shows its link, WhatsApp state and reminder, and has nothing to moderate',async()=>{
    const record=model(raw(7711,'pending',{messages:{first:{phase:'accepted'}}}));const root=mount(record);
    expect([...root.querySelectorAll('.identity-name .status-cell')].map(node=>node.textContent)).toEqual(['En attente']);expect(root.querySelectorAll('.identity-fact')).toHaveLength(1);
    expect(root.querySelector('[data-team-evaluation-block="form"] dd').textContent).toBe('Accepté par WhatsApp');
    expect([...root.querySelectorAll('[data-team-evaluation-block="pending"] li')].map(node=>node.textContent)).toEqual(['Test — TransportNote en attente','Test Chauffeur · Test — TransportNote en attente']);
    expect(root.querySelector('[data-team-evaluation-block="scores"]')).toBeNull();
    expect(window.PrototypeTeamEvaluations.actions(record).map(item=>item.action)).toEqual(['remind','copy-link','refresh','delete']);
    root.querySelector('[data-team-evaluation-copy-link]').click();await settle();
    expect(window.PrototypeCopy.write).toHaveBeenCalledWith(root.querySelector('[data-team-evaluation-copy-link]'),record.url);expect(options.notify).toHaveBeenCalledWith('Lien copié.');
    root.querySelector('[data-team-evaluation-remind]').click();await settle();expect(options.remind).toHaveBeenCalledWith(record);
    controller.run('edit');expect(controller.hasDraft()).toBe(false);
  });

  test('« Supprimer » asks first, sends the version, then hands the removed record back; « Actualiser » waits for no draft',async()=>{
    mount(model(answered()));
    window.CrmConfirm.open.mockResolvedValueOnce(false);await controller.run('delete');expect(data.remove).not.toHaveBeenCalled();
    await controller.run('delete');
    expect(window.CrmConfirm.open).toHaveBeenLastCalledWith(expect.objectContaining({title:'Supprimer cette évaluation ?',details:[{label:'Membre',value:'Test Membre'},{label:'Édition',value:'Test — Atlas · 02/11/2026'}],danger:true}));
    expect(data.remove).toHaveBeenCalledWith(7713,'v7713');expect(options.notify).toHaveBeenCalledWith('Évaluation supprimée.');expect(options.onRemoved).toHaveBeenCalledWith(expect.objectContaining({id:7713}));
    controller.edit();await controller.run('refresh');expect(options.refresh).not.toHaveBeenCalled();
    controller.run('delete');expect(options.notify).toHaveBeenLastCalledWith('Enregistrez ou annulez les modifications avant cette action.');
    host.querySelector('[data-team-evaluation-cancel]').click();await controller.run('refresh');expect(options.refresh).toHaveBeenCalledTimes(1);
  });
});
