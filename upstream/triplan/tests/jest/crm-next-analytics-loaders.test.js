// « Google Analytics 4 » and « Chargeur de campagnes Meta » (#666 part 2): the classic loader pages over their unchanged
// actions (triplan_ga4_loader, triplan_meta_campaign_loader) with the nonce the shell gives on each page.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const submit=form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));

describe('GA4 loader page',()=>{
  let host,controller,transport,state;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation);
  const config=(over={})=>({property_id:'412345678',stream_id:'7654321098',timezone:'Africa/Casablanca',history_start:'2025-01-01',hosts:['triplan.ma','www.triplan.ma'],
    sync_enabled:true,dashboard_enabled:false,native_from:'',native_visitors_factor:0,native_views_factor:0,revision:'r1',configured:true,service_account_email:'reader@example.iam.gserviceaccount.com',...over});
  const mount=async(options={})=>{controller=window.TriplanNextGa4Loader.mount(host,{transport,config:{nonce:'ga4-nonce',yesterday:'2026-12-13'},...options});await controller.ready;await flush();};
  beforeEach(()=>{
    jest.useFakeTimers();
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('ga4-loader-page.js'));
    state={config:config(),job:{status:'completed',message:'Chargement terminé.',days:30,total_days:30,processed:4280,missing:1,limited:0,active:false,id:'job1'},
      last_sync:{start:'2026-11-01',end:'2026-11-30',at:'2026-12-01T04:12:00+00:00'}};
    transport={read:jest.fn(async(action,values)=>{
      if(values.operation==='preview')return {...state,preview:{total:150,rows:[{dimensions:{date:'2026-11-01',sessionDefaultChannelGroup:'Organic Search'},metrics:{totalUsers:1234,sessions:1500}}],flags:['thresholding'],missing_dates:['2026-11-17']}};
      if(values.operation==='test')return {...state,test:{message:'Connexion GA4 confirmée.',flags:[]}};
      return state;})};
  });
  afterEach(()=>{controller?.destroy();jest.useRealTimers();});

  test('reads the classic state with the page nonce and fills the three cards',async()=>{
    await mount();
    const [action,values,,method,options]=transport.read.mock.calls[0];
    expect([action,values.operation,method,options.nonce,options.object]).toEqual(['triplan_ga4_loader','status','POST','ga4-nonce',true]);
    const form=q('[data-ga4-config]');
    expect([form.elements.property_id.value,form.elements.hosts.value,form.elements.sync_enabled.checked,form.elements.dashboard_enabled.checked,form.elements.revision.value])
      .toEqual(['412345678','triplan.ma, www.triplan.ma',true,false,'r1']);
    expect(q('[data-ga4-credential]').textContent).toContain('reader@example.iam.gserviceaccount.com');
    expect(form.elements.service_account_json.value).toBe('');
    expect([q('[data-ga4-import]').elements.start.value,q('[data-ga4-import]').elements.end.value,q('[data-ga4-import]').elements.end.max]).toEqual(['2025-01-01','2026-12-13','2026-12-13']);
    expect(all('[data-ga4-count]').map(node=>node.textContent.replace(/\s/g,' '))).toEqual(['30','4 280','1','0']);
    expect(q('[data-ga4-progress]').value).toBe(100);
    expect(q('[data-ga4-last-sync]').textContent).toContain('2026-11-01 → 2026-11-30');
    expect(q('[data-ga4-visitors]').textContent).toContain('utilisateurs distincts');
    expect(q('[data-ga4-op="cancel"]').hidden).toBe(true);
    expect(q('[data-ga4-op="resume"]').hidden).toBe(true);
    expect(q('.al-table').hidden).toBe(true);
  });

  test('the native counter notice follows the classic wording',async()=>{
    state.config=config({native_from:'2026-10-01',native_visitors_factor:2.35,native_views_factor:1.8});
    await mount();
    expect(q('[data-ga4-visitors]').textContent).toContain('GA4 jusqu’au 30/09/2026, puis compteur interne × 2,350 (pages vues × 1,800)');
  });

  test('saves the classic form fields, keeps typed values on later reads and warns when the configuration changed elsewhere',async()=>{
    await mount();
    const form=q('[data-ga4-config]');
    form.elements.property_id.value='499999999';form.elements.service_account_json.value='{"client_email":"x@y"}';form.elements.sync_enabled.checked=false;
    submit(form);await flush();
    const sent=calls('save')[0];
    expect(sent[1]).toMatchObject({operation:'save',job_id:'job1',revision:'r1',property_id:'499999999',hosts:'triplan.ma, www.triplan.ma',service_account_json:'{"client_email":"x@y"}'});
    expect(['sync_enabled' in sent[1],'dashboard_enabled' in sent[1]]).toEqual([false,false]);
    expect(sent[4].write).toBe(true);
    expect(form.elements.service_account_json.value).toBe('');
    expect(q('[data-ga4-notice]').textContent).toBe('Configuration enregistrée. Testez la connexion avant de charger l’historique.');
    form.elements.stream_id.value='typed';
    state.config=config({revision:'r2'});
    jest.advanceTimersByTime(20000);await flush();
    expect(form.elements.stream_id.value).toBe('typed');
    expect(q('[data-ga4-notice]').textContent).toBe('La configuration a changé ailleurs. Rechargez la page avant d’enregistrer vos modifications.');
    expect(q('[data-ga4-notice]').classList.contains('is-error')).toBe(true);
  });

  test('starts, follows, stops and resumes a load with the classic controls',async()=>{
    state.config=config({configured:false});
    await mount();
    expect(q('[data-ga4-start]').disabled).toBe(true);
    expect(q('[data-ga4-op="test"]').disabled).toBe(true);
    expect(q('[data-ga4-credential]').textContent).toContain('Aucun compte de service');
    state.config=config();
    jest.advanceTimersByTime(20000);await flush();
    expect(q('[data-ga4-start]').disabled).toBe(false);
    q('[data-ga4-import]').elements.start.value='2026-06-01';q('[data-ga4-import]').elements.end.value='2026-12-13';
    state.job={id:'job2',status:'running',active:true,days:31,total_days:196,processed:4340,message:'Import des rapports GA4 : 2026-06-01 → 2026-06-30.'};
    submit(q('[data-ga4-import]'));await flush();
    expect(calls('start')[0][1]).toMatchObject({operation:'start',start:'2026-06-01',end:'2026-12-13'});
    expect(q('[data-ga4-start]').disabled).toBe(true);
    expect(q('[data-ga4-config] input[name="property_id"]').disabled).toBe(true);
    expect(q('[data-ga4-op="cancel"]').hidden).toBe(false);
    expect(q('[data-ga4-progress]').value).toBeCloseTo(100*31/196);
    const before=transport.read.mock.calls.length;
    jest.advanceTimersByTime(4999);await flush();expect(transport.read.mock.calls.length).toBe(before);
    jest.advanceTimersByTime(1);await flush();expect(transport.read.mock.calls.length).toBe(before+1);
    state.job={id:'job2',status:'failed',active:false,days:62,total_days:196,message:'Import GA4 interrompu. La progression est conservée.'};
    q('[data-ga4-op="cancel"]').click();await flush();
    expect(calls('cancel')[0][1]).toMatchObject({operation:'cancel',job_id:'job2'});
    expect(q('[data-ga4-op="cancel"]').hidden).toBe(true);
    expect(q('[data-ga4-op="resume"]').hidden).toBe(false);
    q('[data-ga4-op="resume"]').click();await flush();
    expect(calls('resume')[0][1]).toMatchObject({operation:'resume',job_id:'job2'});
  });

  test('tests the saved connection and previews the imported reports 100 lines a page',async()=>{
    await mount();
    q('[data-ga4-op="test"]').click();await flush();
    expect(calls('test')[0][4].timeout).toBe(90000);
    expect(q('[data-ga4-notice]').textContent).toBe('Connexion GA4 confirmée.');
    q('[data-ga4-kind]').value='acquisition';q('[data-ga4-kind]').dispatchEvent(new Event('change',{bubbles:true}));
    q('[data-ga4-preview]').click();await flush();
    expect(calls('preview')[0][1]).toMatchObject({operation:'preview',kind:'acquisition',offset:'0',start:'2025-01-01',end:'2026-12-13'});
    expect(all('[data-ga4-head] th').map(th=>th.textContent)).toEqual(['Date','Canal','Utilisateurs','Sessions']);
    expect(all('[data-ga4-body] td').map(td=>td.textContent.replace(/\s/g,' '))).toEqual(['2026-11-01','Organic Search','1 234','1 500']);
    expect(q('[data-ga4-preview-status]').textContent).toBe('1–1 sur 150 lignes. Rapport soumis à des restrictions Google : thresholding. Dates sans données : 2026-11-17.');
    expect(q('.al-table').hidden).toBe(false);
    expect(q('[data-ga4-page="-1"]').disabled).toBe(true);
    q('[data-ga4-page="1"]').click();await flush();
    expect(calls('preview')[1][1].offset).toBe('100');
    expect(q('[data-ga4-page="1"]').disabled).toBe(true);
    expect(q('[data-ga4-page="-1"]').disabled).toBe(false);
  });

  test('refusals, a first failure, a missing nonce and the teardown',async()=>{
    transport.read.mockRejectedValueOnce(new Error('Accès refusé.'));
    await mount();
    expect(q('.al-error').textContent).toContain('Accès refusé.');
    expect(jest.getTimerCount()).toBe(0);
    q('[data-ga4-retry]').click();await flush();
    expect(q('[data-ga4-config]')).not.toBeNull();
    transport.read.mockRejectedValueOnce(new Error('ID de propriété GA4 invalide.'));
    submit(q('[data-ga4-config]'));await flush();
    expect(q('[data-ga4-notice]').textContent).toBe('ID de propriété GA4 invalide.');
    expect(q('[data-ga4-notice]').classList.contains('is-error')).toBe(true);
    controller.destroy();
    const count=transport.read.mock.calls.length;
    jest.advanceTimersByTime(60000);await flush();
    expect(transport.read.mock.calls.length).toBe(count);
    controller=window.TriplanNextGa4Loader.mount(host,{transport,config:{}});await controller.ready;
    expect(q('.al-error').textContent).toContain('Accès réservé aux administrateurs');
  });
});

describe('Meta campaign loader page',()=>{
  let host,controller,transport,state;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation);
  const mount=async(options={})=>{controller=window.TriplanNextMetaLoader.mount(host,{transport,config:{nonce:'meta-nonce',keysUrl:'/CRM/api-keys?tab=meta'},...options});await controller.ready;await flush();};
  beforeEach(()=>{
    jest.useFakeTimers();
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('meta-loader-page.js'));
    state={job:{campaigns:0,active:false},profiles:[{id:'main',label:'Compte principal',account_id:'act_1',primary:true,configured:true},
      {id:'todo',label:'Nouveau <b>',account_id:'act_2',primary:false,configured:false}]};
    transport={read:jest.fn(async()=>state)};
  });
  afterEach(()=>{controller?.destroy();jest.useRealTimers();});

  test('lists the saved keys as the classic select and starts only with a configured key',async()=>{
    await mount();
    const [action,values,,,options]=transport.read.mock.calls[0];
    expect([action,values.operation,options.nonce]).toEqual(['triplan_meta_campaign_loader','status','meta-nonce']);
    expect(all('[data-meta-profile] option').map(option=>[option.textContent,option.disabled])).toEqual([['Choisir une clé Meta',false],['Compte principal · act_1 · Principale',false],['Nouveau <b> · act_2 · À compléter',true]]);
    expect(q('[data-meta-message]').textContent).toBe('Aucun chargement lancé. Choisissez une clé pour commencer.');
    expect(q('.al-link').getAttribute('href')).toBe('/CRM/api-keys?tab=meta');
    expect(q('[data-meta-start]').disabled).toBe(true);
    q('[data-meta-profile]').value='main';q('[data-meta-profile]').dispatchEvent(new Event('change',{bubbles:true}));
    expect(q('[data-meta-start]').disabled).toBe(false);
    state.job={id:'m1',status:'waiting',active:true,percent:40,label:'Compte principal',account_id:'act_1',created_at:'2026-12-14 09:00:00',campaigns:0,message:'Meta prépare le rapport.'};
    submit(q('[data-meta-form]'));await flush();
    expect(calls('start')[0][1]).toMatchObject({operation:'start',profile_id:'main',job_id:''});
    expect(calls('start')[0][4].write).toBe(true);
    expect(q('[data-meta-profile]').disabled).toBe(true);
    expect(q('[data-meta-cancel]').hidden).toBe(false);
    expect([q('[data-meta-progress]').hidden,q('[data-meta-progress]').value,q('[data-meta-progress-label]').textContent]).toEqual([false,40,'Préparation du rapport Meta : 40 %']);
    expect(q('[data-meta-context]').textContent).toBe('Compte principal · act_1 · Démarré le 2026-12-14 09:00:00');
  });

  test('follows the import, polls every 5 s while active and 15 s otherwise, and stops it',async()=>{
    state.job={id:'m1',status:'importing',active:true,percent:100,processed:1840,inserted:212,skipped:1628,campaigns:7,first_date:'2024-03-01',last_date:'2026-12-13',current_day_skipped:3,message:'Import.'};
    await mount();
    expect(q('[data-meta-progress]').hidden).toBe(true);
    expect(all('[data-meta-count]').map(node=>node.textContent.replace(/\s/g,' '))).toEqual(['1 840','212','1 628','7']);
    expect(q('[data-meta-period]').textContent).toBe('Journées examinées : 2024-03-01 → 2026-12-13. Journée en cours ignorée : 3 ligne(s).');
    const before=transport.read.mock.calls.length;
    jest.advanceTimersByTime(5000);await flush();expect(transport.read.mock.calls.length).toBe(before+1);
    state.job={id:'m1',status:'cancelled',active:false,campaigns:7,message:'Chargement arrêté.'};
    q('[data-meta-cancel]').click();await flush();
    expect(calls('cancel')[0][1]).toMatchObject({operation:'cancel',job_id:'m1'});
    expect(q('[data-meta-cancel]').hidden).toBe(true);
    const after=transport.read.mock.calls.length;
    jest.advanceTimersByTime(14999);await flush();expect(transport.read.mock.calls.length).toBe(after);
    jest.advanceTimersByTime(1);await flush();expect(transport.read.mock.calls.length).toBe(after+1);
  });

  test('shows a refusal under the form, keeps polling and stops on teardown',async()=>{
    await mount();
    transport.read.mockRejectedValueOnce(new Error('Choisissez une clé Meta configurée.'));
    q('[data-meta-profile]').value='main';q('[data-meta-profile]').dispatchEvent(new Event('change',{bubbles:true}));
    submit(q('[data-meta-form]'));await flush();
    expect([q('[data-meta-error]').hidden,q('[data-meta-error]').textContent]).toEqual([false,'Choisissez une clé Meta configurée.']);
    expect(jest.getTimerCount()).toBe(1);
    controller.destroy();
    expect(jest.getTimerCount()).toBe(0);
    controller=window.TriplanNextMetaLoader.mount(host,{transport,config:{}});await controller.ready;
    expect(q('.al-error').textContent).toContain('Accès réservé aux administrateurs');
  });
});
