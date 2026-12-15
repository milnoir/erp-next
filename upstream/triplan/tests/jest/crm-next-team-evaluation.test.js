// Team evaluation form (#647): the member's form in CRM Next, answered through the classic submit.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<50;i++)await Promise.resolve();};
const survey=extra=>({id:7701,edition:'Test — Agafay · 28/11/2026',state:'pending',preview:false,
  form:{title:'Retour de l’équipe terrain',intro:'Partagez votre retour.',footer:'Réponses internes.',submitLabel:'Envoyer mon évaluation',successMessage:'Merci ! Votre évaluation a bien été enregistrée.',
    questions:[{name:'team_score',label:'Note globale',hint:'',type:'rating',required:true,scope:'general'},{name:'team_notes',label:'Commentaire',hint:'Organisation, groupe.',type:'text',required:false,scope:'general'},
      {name:'provider_score',label:'Note du prestataire',hint:'',type:'rating',required:true,scope:'provider'},{name:'provider_notes',label:'Commentaire',hint:'',type:'text',required:false,scope:'provider'},
      {name:'driver_score',label:'Note du chauffeur',hint:'',type:'rating',required:true,scope:'driver'}]},
  providers:[{id:8101,name:'Test — <b>Transport</b>'},{id:8102,name:'Test — Riad'}],drivers:[{key:'8101_5101',name:'Test Chauffeur',provider:'Test — Transport'}],
  participants:[{id:1001,name:'Test Contact 01'},{id:1002,name:'Test Contact 02'}],...extra});

describe('team evaluation page',()=>{
  let host,api,controller;
  const pick=(name,value)=>host.querySelector('input[name="'+name+'"][value="'+value+'"]').click();
  const type=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
  const send=async()=>{host.querySelector('[data-team-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  const answer=()=>{pick('te-g-team_score',8);pick('te-p-8101-provider_score',9);pick('te-p-8102-provider_score',6);pick('te-d-8101_5101-driver_score',7);};
  const mount=async(options={})=>{controller=window.TriplanNextTeamEvaluation.mount(host,{id:'7701',api,...options});await controller.ready;await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeRecords={empty:({title,detail,action})=>'<div class="empty-state"><strong>'+title+'</strong><p>'+detail+'</p>'+(action?'<button data-action="'+action+'">Réessayer</button>':'')+'</div>'};
    window.eval(read('team-evaluation.js'));
    api={read:jest.fn(async()=>survey()),submit:jest.fn(async()=>({state:'submitted'}))};
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextTeamEvaluation;delete window.PrototypeRecords;});

  test('shows the edition, one card per confirmed provider and driver, and escapes names',async()=>{
    await mount();
    expect(api.read).toHaveBeenCalledWith('7701',false);
    expect(host.querySelector('#team-evaluation-title').textContent).toBe('Retour de l’équipe terrain');
    expect(host.querySelector('.team-evaluation-edition').textContent).toBe('Test — Agafay · 28/11/2026');
    expect([...host.querySelectorAll('.team-evaluation-card-head h3')].map(node=>node.textContent)).toEqual(['L’édition','Test — <b>Transport</b>','Test — Riad','Test Chauffeur']);
    expect(host.querySelector('b')).toBeNull();
    expect(host.querySelectorAll('input[name="te-p-8101-provider_score"]')).toHaveLength(10);
    expect(host.querySelector('input[name="te-p-8101-provider_score"]').required).toBe(true);
    expect(host.querySelector('textarea[name="te-g-team_notes"]').getAttribute('aria-describedby')).toBe('te-g-team_notes-hint');
    expect(host.querySelector('[data-team-submit]').disabled).toBe(false);
  });

  test('a missing rating or an incomplete blacklist request never reaches the server',async()=>{
    await mount();await send();expect(api.submit).not.toHaveBeenCalled();
    answer();host.querySelector('[data-blacklist-toggle]').click();
    expect(host.querySelector('[data-blacklist-details]').hidden).toBe(false);expect(document.activeElement).toBe(host.querySelector('[data-blacklist-lead]'));
    await send();expect(api.submit).not.toHaveBeenCalled();
    expect(host.querySelector('[data-blacklist-lead]').validationMessage).toBe('Sélectionnez au moins un participant.');
    host.querySelector('[data-blacklist-lead][value="1002"]').click();await send();expect(api.submit).not.toHaveBeenCalled();
    expect(host.querySelector('[data-blacklist-reason]').validationMessage).toBe('Indiquez une raison.');
  });

  test('sends the classic payload, every provider and driver included, then shows the saved message',async()=>{
    await mount();answer();type(host.querySelector('textarea[name="te-g-team_notes"]'),'Test — bon groupe');
    host.querySelector('[data-blacklist-toggle]').click();host.querySelector('[data-blacklist-lead][value="1002"]').click();type(host.querySelector('[data-blacklist-reason]'),'  Test — retard répété ');
    expect(controller.hasDraft()).toBe(true);
    await send();
    expect(api.submit).toHaveBeenCalledWith(7701,{answers:{team_score:'8',team_notes:'Test — bon groupe'},
      providers:{8101:{provider_score:'9',provider_notes:''},8102:{provider_score:'6',provider_notes:''}},drivers:{'8101_5101':{driver_score:'7'}},
      blacklist:{enabled:true,lead_ids:[1002],reason:'Test — retard répété'}});
    expect(host.querySelector('[data-team-form]')).toBeNull();
    expect(host.querySelector('[data-team-done]').textContent).toBe('Merci ! Votre évaluation a bien été enregistrée.');
    expect(document.activeElement).toBe(host.querySelector('[data-team-done]'));expect(controller.hasDraft()).toBe(false);
  });

  test('without a blacklist request the switch is sent off; with no participant it cannot be turned on',async()=>{
    await mount();answer();await send();
    expect(api.submit.mock.calls[0][1].blacklist).toEqual({enabled:false,lead_ids:[],reason:''});
    api.read.mockResolvedValueOnce(survey({participants:[]}));controller.destroy();await mount();
    expect(host.querySelector('[data-blacklist-toggle]').disabled).toBe(true);expect(host.querySelector('.team-evaluation-blacklist').textContent).toContain('Aucun participant éligible');
  });

  test('a changed provider list (409) offers « Actualiser », which keeps every answer still asked',async()=>{
    api.submit.mockRejectedValueOnce(Object.assign(Error('Les prestataires de cette édition ont changé. Actualisez le formulaire pour les évaluer.'),{status:409}));
    await mount();answer();type(host.querySelector('textarea[name="te-p-8101-provider_notes"]'),'Test — ponctuel');
    host.querySelector('[data-blacklist-toggle]').click();host.querySelector('[data-blacklist-lead][value="1001"]').click();type(host.querySelector('[data-blacklist-reason]'),'Test — raison');
    await send();
    const feedback=host.querySelector('[data-team-feedback]');expect(feedback.getAttribute('role')).toBe('alert');expect(feedback.textContent).toContain('ont changé');
    api.read.mockResolvedValueOnce(survey({providers:[{id:8101,name:'Test — Transport'},{id:8103,name:'Test — Guide'}]}));
    feedback.querySelector('[data-team-refresh]').click();await flush();
    expect([...host.querySelectorAll('.team-evaluation-card-head h3')].map(node=>node.textContent)).toEqual(['L’édition','Test — Transport','Test — Guide','Test Chauffeur']);
    expect(host.querySelector('input[name="te-p-8101-provider_score"]:checked').value).toBe('9');expect(host.querySelector('input[name="te-g-team_score"]:checked').value).toBe('8');
    expect(host.querySelector('textarea[name="te-p-8101-provider_notes"]').value).toBe('Test — ponctuel');
    expect(host.querySelector('input[name="te-p-8103-provider_score"]:checked')).toBeNull();
    expect(host.querySelector('[data-blacklist-toggle]').checked).toBe(true);expect(host.querySelector('[data-blacklist-lead][value="1001"]').checked).toBe(true);
    expect(host.querySelector('[data-blacklist-reason]').value).toBe('Test — raison');
    expect(host.querySelector('[data-team-feedback]').textContent).toContain('Formulaire actualisé');
  });

  test('a server refusal keeps the draft and says why; the fields are locked only while sending',async()=>{
    let release;api.submit.mockImplementationOnce(()=>new Promise((_resolve,reject)=>{release=()=>reject(Object.assign(Error('Attribuez une note à Test — Riad.'),{status:422}));}));
    await mount();answer();host.querySelector('[data-team-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(host.querySelector('[data-team-fields]').disabled).toBe(true);expect(host.querySelector('[data-team-submit]').disabled).toBe(true);expect(controller.hasPending()).toBe(true);
    release();await flush();
    expect(host.querySelector('[data-team-fields]').disabled).toBe(false);expect(host.querySelector('[data-team-feedback]').textContent).toBe('Attribuez une note à Test — Riad.');
    expect(host.querySelector('[data-team-refresh]')).toBeNull();expect(host.querySelector('input[name="te-g-team_score"]:checked').value).toBe('8');
  });

  test('an answered evaluation shows only its message; a refused one says why without retry',async()=>{
    api.read.mockResolvedValueOnce(survey({state:'submitted',providers:[],drivers:[],participants:[],form:{...survey().form,questions:[]}}));await mount();
    expect(host.querySelector('[data-team-form]')).toBeNull();expect(host.querySelector('[data-team-done]').textContent).toContain('bien été enregistrée');
    controller.destroy();api.read.mockRejectedValueOnce(Object.assign(Error('Cette évaluation est réservée au membre affecté à cette édition.'),{status:403}));await mount();
    expect(host.textContent).toContain('Évaluation indisponible');expect(host.textContent).toContain('réservée au membre');expect(host.querySelector('[data-action="retry-team-evaluation"]')).toBeNull();
    controller.destroy();api.read.mockRejectedValueOnce(Object.assign(Error('Évaluation indisponible. Réessayez.'),{retry:true}));await mount();
    host.querySelector('[data-action="retry-team-evaluation"]').click();await flush();expect(host.querySelector('[data-team-form]')).not.toBeNull();
  });

  test('the administrator preview never sends an answer',async()=>{
    api.read.mockResolvedValueOnce(survey({id:0,preview:true}));await mount({id:'',preview:true});
    expect(api.read).toHaveBeenCalledWith('',true);expect(host.querySelector('.team-evaluation-preview').textContent).toContain('aucune réponse ne sera enregistrée');
    expect(host.querySelector('[data-team-submit]').disabled).toBe(true);answer();await send();expect(api.submit).not.toHaveBeenCalled();
  });

  test('the transport reads with the CRM nonce and submits to the classic action',async()=>{
    window.TriplanNextConfig={ajaxUrl:location.origin+'/wp-admin/admin-ajax.php',nonce:'n1'};
    const fetchMock=jest.fn(async()=>({ok:true,status:200,json:async()=>({success:true,data:{state:'submitted'}})}));window.fetch=fetchMock;
    await window.TriplanNextTeamEvaluation.request.read('7701-'+'a'.repeat(32),false);
    expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_team_evaluation',operation:'read',id:'7701-'+'a'.repeat(32),preview:'',nonce:'n1'});
    await window.TriplanNextTeamEvaluation.request.submit(7701,{answers:{}});
    expect(Object.fromEntries(fetchMock.mock.calls[1][1].body)).toEqual({action:'triplan_team_evaluations',operation:'submit',id:'7701',payload:'{"answers":{}}',nonce:'n1'});
    fetchMock.mockRejectedValueOnce(TypeError('offline'));
    await expect(window.TriplanNextTeamEvaluation.request.submit(7701,{})).rejects.toThrow('une évaluation déjà enregistrée n’est pas dupliquée');
    window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(window.TriplanNextTeamEvaluation.request.read('7701')).rejects.toThrow('Session indisponible');
    expect(fetchMock).toHaveBeenCalledTimes(3);delete window.TriplanNextConfig;
  });
});

describe('team evaluation route in the CRM Next shell',()=>{
  const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
  let listeners,loadedScripts,module;
  beforeEach(()=>{
    Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/team-evaluation/?evaluation_id=7701',origin:'http://localhost',assign:jest.fn()}});
    jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];loadedScripts=[];sessionStorage.clear();
    document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
    [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
    window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-team-evaluation-token';
    window.structuredClone=value=>JSON.parse(JSON.stringify(value));delete window.TriplanNextTeamEvaluation;
    window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
    window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
    window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
    window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
    window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
    let draft=false;module={draft:value=>{draft=value;},mount:jest.fn(()=>({ready:Promise.resolve(),destroy:jest.fn(),hasDraft:()=>draft,hasPending:()=>false}))};
    const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
      append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
      if(name==='team-evaluation.js')window.TriplanNextTeamEvaluation=module;
      node.onload();
    });
  });
  afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;delete window.TriplanNextTeamEvaluation;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});
  async function boot(query){
    window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['team-evaluation','leads'],baseUrl:'http://localhost/CRM/',route:{page:'team-evaluation',pipeline:'group',query,title:'Évaluation équipe'},navigation:{desktop:[]},creationTypes:{}};
    for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
    loadApp();for(let i=0;i<100;i++)await Promise.resolve();
  }

  test('opened from a link, the page loads its own module and stylesheet, full width, and guards an unsent draft',async()=>{
    await boot({evaluation_id:'7701'});
    expect(loadedScripts).toEqual(['team-evaluation.js']);
    expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toContain('team-evaluation.css');
    expect(module.mount).toHaveBeenCalledWith(document.querySelector('#dashboards-page'),{id:'7701',preview:false});
    expect(document.querySelector('#split-layout').hidden).toBe(true);expect(document.querySelector('#dashboards-page').hidden).toBe(false);
    expect(document.querySelector('.page-title').textContent).toBe('Évaluation équipe');
    const leave=()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;};
    expect(leave()).toBe(false);module.draft(true);expect(leave()).toBe(true);
  });

  test('the administrator preview route asks the module for the preview',async()=>{
    await boot({preview:'1'});
    expect(module.mount).toHaveBeenCalledWith(document.querySelector('#dashboards-page'),{id:'',preview:true});
  });
});
