// « Simulateur de tracking » (#667): the classic tracking map and simulation over the unchanged tracking_diagnostics
// and tracking_simulate actions, with the shell's nonce.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const submit=form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
const KEYS=['source','cookies','visit','ga4','lead','capi_meta','capi_tiktok','spend','cpl'];

describe('Tracking simulator page',()=>{
  let host,controller,transport,confirm,snapshot,steps;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const calls=action=>transport.read.mock.calls.filter(call=>call[0]===action);
  const node=key=>q('[data-node="'+key+'"]');
  const mount=async(options={})=>{controller=window.TriplanNextTrackingSimulator.mount(host,{transport,confirm,...options});await controller.ready;await flush();};
  const run=async()=>{submit(q('[data-ts-form]'));await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('tracking-simulator-page.js'));
    snapshot={nodes:KEYS.map(key=>({key,label:key,icon:'x',status:key==='capi_tiktok'?'warning':key==='cpl'?'idle':'active',detail:'detail '+key}))};
    steps=[['Capture source & UTM','ok','utm_source=simulation'],["Cookies d'attribution",'ok','c'],['Visite enregistree (beacon)','ok','v'],['Lead + attribution persistee','ok','l'],
      ['CAPI Meta · Pixel','ok','Pixel 753306825491737 renseigné · aucun événement envoyé à Meta'],['CAPI Meta · Jeton','warning','Joignable, reponse: <b>Invalid</b>'],['CAPI TikTok · Lead','error','Reseau: down'],['Cout par lead (30j)','idle','Aucune depense']]
      .map(([label,status,detail])=>({label,status,detail}));
    transport={read:jest.fn(async action=>action==='tracking_simulate'?{steps}:snapshot)};
    confirm=jest.fn(async()=>true);
  });
  afterEach(()=>controller?.destroy());

  test('draws the nine classic nodes, then reads the live status of each with the shell nonce',async()=>{
    controller=window.TriplanNextTrackingSimulator.mount(host,{transport,confirm});
    expect(all('.ts-node').map(item=>item.dataset.node)).toEqual(KEYS);
    expect(node('capi_meta').querySelector('h3').textContent).toBe('CAPI Meta');
    expect(node('cpl').querySelector('.ts-node-desc').textContent).toContain('CPL = dépense / leads');
    expect(q('[data-ts-map]').getAttribute('aria-busy')).toBe('true');
    expect(node('source').querySelector('[data-ts-state]').textContent).toBe('Lecture…');
    await controller.ready;await flush();
    const [action,values,,method,options]=transport.read.mock.calls[0];
    expect([action,values,method,options.nonce,options.object,options.write]).toEqual(['tracking_diagnostics',{},'POST',undefined,true,undefined]);
    expect(q('[data-ts-map]').getAttribute('aria-busy')).toBe('false');
    expect(['source','capi_tiktok','cpl'].map(key=>node(key).querySelector('[data-ts-state]').textContent)).toEqual(['Actif','À vérifier','En attente']);
    expect(node('capi_tiktok').querySelector('.ts-state').classList.contains('is-warning')).toBe(true);
    expect(node('visit').querySelector('[data-ts-detail]').textContent).toBe('detail visit');
    expect(all('[data-ts-test]').every(item=>item.hidden)).toBe(true);
    expect(q('[data-ts-results]').hidden).toBe(true);
    expect(q('[data-ts-map-error]').hidden).toBe(true);
  });

  test('asks first, says nothing goes to Meta, and sends nothing when cancelled',async()=>{
    await mount({keysUrl:'/CRM/api-keys?tab=meta'});
    expect(q('.ts-page a').getAttribute('href')).toBe('/CRM/api-keys?tab=tiktok');
    expect(q('#ts-sim-title').closest('section').textContent).toContain('sans rien envoyer à Meta');
    expect(q('#ts-sim-title').closest('section').textContent).toContain('code d’événement de test TikTok');
    confirm.mockResolvedValueOnce(false);
    q('[name="utm_source"]').value='  meta_leadgen ';
    await run();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({confirmLabel:'Lancer la simulation',
      details:[{label:'utm_source',value:'meta_leadgen'},{label:'utm_campaign',value:'—'}]}));
    expect(confirm.mock.calls[0][0].message).toContain('Meta : aucun envoi');
    expect(calls('tracking_simulate')).toHaveLength(0);
    expect(q('[data-ts-results]').hidden).toBe(true);
  });

  test('runs the classic simulation, lists the steps as text and marks their nodes, then reads the map again',async()=>{
    await mount();
    q('[name="utm_campaign"]').value='rafting_2026';
    await run();
    const sent=calls('tracking_simulate')[0];
    expect([sent[1],sent[3],sent[4].write,sent[4].object]).toEqual([{utm_source:'',utm_campaign:'rafting_2026'},'POST',true,true]);
    expect(confirm.mock.calls[0][0].details[0]).toEqual({label:'utm_source',value:'simulation'});
    expect(all('.ts-step').map(item=>item.dataset.status)).toEqual(['ok','ok','ok','ok','ok','warning','error','idle']);
    expect(all('.ts-step')[5].querySelector('.ts-step-detail').textContent).toBe('Joignable, reponse: <b>Invalid</b>');
    expect(q('.ts-steps b')).toBeNull();
    expect(q('[data-ts-status]').textContent).toBe('Simulation terminée : 8 étapes · 5 OK · 1 à vérifier · 1 en attente · 1 échec.');
    expect(KEYS.map(key=>node(key).querySelector('[data-ts-test]').hidden?'':node(key).querySelector('[data-ts-test]').textContent))
      .toEqual(['Test : OK','Test : OK','Test : OK','','Test : OK','Test : À vérifier','Test : Échec','','Test : En attente']);
    expect(calls('tracking_diagnostics')).toHaveLength(2);
    expect(node('capi_meta').querySelector('[data-ts-state]').textContent).toBe('Actif');
  });

  test('keeps the button focusable while the simulation runs and refuses a second run',async()=>{
    let finish;
    await mount();
    transport.read.mockImplementation(action=>action==='tracking_simulate'?new Promise(resolve=>{finish=()=>resolve({steps});}):Promise.resolve(snapshot));
    const button=q('[data-ts-run]');button.focus();
    await run();
    expect([button.disabled,button.getAttribute('aria-disabled'),q('[name="utm_source"]').readOnly,document.activeElement]).toEqual([false,'true',true,button]);
    expect(q('[data-ts-status]').textContent).toBe('Simulation en cours…');
    await run();
    expect(confirm).toHaveBeenCalledTimes(1);
    finish();await flush();
    expect([button.getAttribute('aria-disabled'),q('[name="utm_source"]').readOnly]).toEqual(['false',false]);
  });

  test('says a TikTok test lead may have left when the answer is lost',async()=>{
    await mount();
    transport.read.mockImplementation(async action=>{if(action==='tracking_simulate')throw Object.assign(new Error('x'),{uncertain:true});return snapshot;});
    await run();
    expect(q('[data-ts-status]').textContent).toContain('un Lead de test a peut-être été envoyé à TikTok');
    expect(q('[data-ts-status]').classList.contains('is-error')).toBe(true);
    expect(all('.ts-step')).toHaveLength(0);
    expect(calls('tracking_diagnostics')).toHaveLength(1);
  });

  test('shows a failed map read with a retry, and the refusal of a non-administrator without one',async()=>{
    transport.read.mockRejectedValueOnce(Object.assign(new Error('Lecture du suivi impossible.'),{status:500}));
    await mount();
    expect([q('[data-ts-map-error]').hidden,q('[data-ts-map-message]').textContent,q('[data-ts-retry]').hidden]).toEqual([false,'Lecture du suivi impossible.',false]);
    expect(node('source').querySelector('[data-ts-state]').textContent).toBe('Inconnu');
    q('[data-ts-retry]').click();await flush();
    expect(q('[data-ts-map-error]').hidden).toBe(true);
    expect(node('source').querySelector('[data-ts-state]').textContent).toBe('Actif');
    controller.destroy();
    transport.read.mockRejectedValueOnce(Object.assign(new Error('Acces refuse'),{status:403}));
    await mount();
    expect([q('[data-ts-map-message]').textContent,q('[data-ts-retry]').hidden,q('[data-ts-run]').disabled]).toEqual(['Accès réservé aux administrateurs.',true,true]);
    await run();
    expect(confirm).not.toHaveBeenCalled();
  });

  test('stops its requests when the page leaves',async()=>{
    let signal;
    transport.read.mockImplementation((action,values,given)=>{signal=given;return new Promise(()=>{});});
    controller=window.TriplanNextTrackingSimulator.mount(host,{transport,confirm});
    controller.destroy();
    expect(signal.aborted).toBe(true);
  });
});
