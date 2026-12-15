// « Clés API & intégrations » (#666 part 1): one tab per provider and « Avis Google », all in one form saved as the classic
// form (ApiKeysAdmin::apply through triplan_next_api_keys), secrets never shown, Meta's named keys, the Payzone test.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const field=(key,label,over={})=>({key,label,secret:false,editable:true,source:'none',note:'',pattern:'',title:'',upper:false,hasOption:false,hasFallback:false,value:'',placeholder:'',...over});
const secret=(key,label,over={})=>{const item=field(key,label,{secret:true,...over});delete item.value;delete item.placeholder;return item;};
const payload=(over={})=>({canEdit:true,webhookUrl:'https://staging.triplan.ma/wp-json/triplan/v1/whatsapp/webhook',
  links:{ga4Loader:'https://staging.triplan.ma/CRM/ga4-loader',metaLoader:'https://staging.triplan.ma/CRM/meta-campaign-loader'},
  providers:[
    {name:'Google',icon:'fa-brands fa-google',description:'Connexion au site.',count:3,sections:[
      {name:'Google Analytics',description:'Mesure des visites.',context:'analytics',fields:[
        field('GOOGLE_ANALYTICS_MEASUREMENT_ID','ID de mesure GA4',{pattern:'[Gg]-[A-Za-z0-9]+',title:'Utilisez un ID de mesure GA4 au format G-XXXXXXXXXX.',upper:true,source:'option',hasOption:true,value:'G-OLD1'}),
        secret('GOOGLE_ANALYTICS_API_SECRET','Secret API',{source:'secrets',hasFallback:true})]},
      {name:'Google Cloud',description:'',context:'',fields:[field('GOOGLE_MAPS_API_KEY','Clé Maps',{source:'secrets',hasFallback:true,placeholder:'AIzaFallback'})]}]},
    {name:'Meta',icon:'fa-brands fa-meta',description:'Pixel et Marketing API.',count:4,sections:[
      {name:'Marketing API',description:'Dépenses.',context:'meta-ads',fields:[]},
      {name:'WhatsApp Cloud API',description:'',context:'webhook',fields:[secret('META_WHATSAPP_VERIFY_TOKEN','Verify token',{source:'option',hasOption:true}),
        field('META_WHATSAPP_VERIFICATION_TEMPLATE','Modèle',{editable:false,source:'secrets',hasFallback:true,value:'triplan_verification'})]}]},
    {name:'Payzone',icon:'fa-solid fa-credit-card',description:'Checkout et remboursements.',count:4,sections:[
      {name:'Paiement',description:'',context:'',fields:[secret('PAYZONE_SECRET_KEY','Secret Key',{editable:false,source:'secrets',hasFallback:true})]},
      {name:'Remboursements',description:'',context:'payzone',fields:[field('PAYZONE_API_URL','URL API',{source:'option',hasOption:true,value:'https://payment-sandbox.payzone.ma'}),
        secret('PAYZONE_API_SECRET','Caller Password',{source:'option',hasOption:true})]}]}],
  metaAds:{frequency:'weekly',frequencies:[{key:'daily',label:'Quotidienne'},{key:'weekly',label:'Hebdomadaire'}],nextRun:'15 décembre 2026 - 02:00',revision:'rev1',
    keys:[{id:'main',label:'Compte principal',account_id:'act_1',primary:true,configured:true},{id:'events',label:'Événements',account_id:'act_2',primary:false,configured:true}]},
  audiences:{enabled:true,production:false,scheduled:false,nextRun:'',last:{at:'2 décembre 2026 - 04:00',ok:true,message:'',counts:{past_travellers:1840,booked_customers:312}}},
  reviews:{apiKey:'',placeId:'',defaultPlaceId:'ChIJdefault',language:'',region:'',frequency:'weekly',frequencies:[{key:'weekly',label:'Hebdomadaire'}],nextRun:'',
    status:{connected:true,hasKey:true,count:3,rating:4.9,total:1284,lastFetch:'8 décembre 2026 - 03:00'},
    items:[{key:'rv-1',author:'Salma',rating:5,excerpt:'Parfait.',relative:'il y a 1 semaine'},{key:'rv-2',author:'Omar',rating:4,excerpt:'Très bien.',relative:''},{key:'rv-3',author:'Lina',rating:5,excerpt:'Super.',relative:''}],
    layers:{site:['rv-1'],'product_type:destination':['rv-2','rv-3']},destinations:[{id:101,title:'Merzouga'}],activities:[{id:201,title:'Quad'}]},
  payzone:{nonce:'pz-nonce'},...over});

describe('API keys page',()=>{
  let host,controller,transport,notice,state;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const mount=async(options={})=>{controller=window.TriplanNextApiKeys.mount(host,{transport,notice,...options});await controller.ready;await flush();};
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const tick=async input=>{input.click();await flush();};
  const saves=()=>transport.read.mock.calls.filter(call=>call[1].operation==='save').map(call=>JSON.parse(call[1].payload));
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    history.replaceState(null,'','/CRM/api-keys');
    window.eval(read('api-keys-page.js'));
    state=payload();notice=jest.fn();
    transport={read:jest.fn(async(action,values)=>{
      if(action==='triplan_test_payzone_connection')return {connected:true,environment:'Sandbox',message:'Connexion Payzone Sandbox confirmée. Authentification valide.'};
      if(values.operation==='read')return state;
      return {tested:null,state};
    })};
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextApiKeys;});

  test('shows one tab per provider, where each value comes from, and never a secret',async()=>{
    await mount();
    expect(transport.read).toHaveBeenCalledWith('triplan_next_api_keys',{operation:'read'},expect.any(AbortSignal),'POST',expect.objectContaining({object:true}));
    expect(all('[data-ak-tab]').map(text)).toEqual(['Google','Meta','Payzone','Avis Google']);
    expect(q('[data-ak-tab="google"]').getAttribute('aria-selected')).toBe('true');
    expect(q('#ak-panel-meta').hidden).toBe(true);
    const ga4=q('[data-ak-field="GOOGLE_ANALYTICS_MEASUREMENT_ID"]');
    expect(text(ga4.querySelector('.ak-source'))).toBe('CRM prioritaire');
    expect(ga4.querySelector('input').value).toBe('G-OLD1');
    expect(text(q('[data-ak-field="GOOGLE_MAPS_API_KEY"]'))).toContain('Valeur de secours active depuis secrets.php.');
    expect(q('[data-ak-key="GOOGLE_MAPS_API_KEY"]').placeholder).toBe('AIzaFallback');
    // Secrets: a blank password field whose placeholder says where the value comes from; « Effacer » only for a CRM value.
    expect(q('[data-ak-key="GOOGLE_ANALYTICS_API_SECRET"]').type).toBe('password');
    expect(q('[data-ak-key="GOOGLE_ANALYTICS_API_SECRET"]').placeholder).toBe('valeur de secours dans secrets.php');
    expect(q('[data-ak-clear="GOOGLE_ANALYTICS_API_SECRET"]')).toBeNull();
    expect(q('[data-ak-key="PAYZONE_API_SECRET"]').placeholder).toBe('•••••••• (valeur CRM active)');
    expect(q('[data-ak-clear="PAYZONE_API_SECRET"]')).not.toBeNull();
    all('[data-ak-secret]').forEach(input=>expect(input.value).toBe(''));
    expect(text(q('[data-ak-field="PAYZONE_SECRET_KEY"]'))).toContain('Défini dans secrets.php · valeur masquée.');
    expect(text(q('[data-ak-field="META_WHATSAPP_VERIFICATION_TEMPLATE"]'))).toContain('triplan_verification');
    expect(text(q('#ak-panel-meta'))).toContain(state.webhookUrl);
    expect(text(q('#ak-panel-meta'))).toContain('Indisponible hors production');
    expect(q('[data-ak-audiences]').disabled).toBe(true);
    expect(all('[data-ak-meta-key]').map(row=>row.dataset.akMetaKey)).toEqual(['main','events']);
    expect(q('[name="ak-meta-primary"]:checked').value).toBe('main');
    expect(text(q('.ak-review-status'))).toContain('Connecté — 3 avis conservés · note 4.9/5 · 1 284 avis Google');
  });

  test('follows ?tab=, switches by click or arrow keys and keeps typed values across tabs',async()=>{
    await mount({tab:'payzone'});
    expect(q('#ak-panel-payzone').hidden).toBe(false);
    await type(q('[data-ak-key="PAYZONE_API_URL"]'),'https://payment-sandbox.payzone.ma/x');
    q('[data-ak-tab="payzone"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    expect(q('#ak-panel-avis-google').hidden).toBe(false);
    expect(document.activeElement).toBe(q('[data-ak-tab="avis-google"]'));
    expect(location.search).toBe('?tab=avis-google');
    expect(q('[data-ak-save="test"]').hidden).toBe(false);
    q('[data-ak-tab="google"]').click();
    expect(q('[data-ak-save="test"]').hidden).toBe(true);
    expect(q('[data-ak-key="PAYZONE_API_URL"]').value).toBe('https://payment-sandbox.payzone.ma/x');
    expect(text(q('[data-ak-status]'))).toBe('Modifications non enregistrées.');
  });

  test('saves the whole form as the classic form posts it and shows the saved state',async()=>{
    await mount();
    await type(q('[data-ak-key="GOOGLE_ANALYTICS_MEASUREMENT_ID"]'),'g-new2');
    await type(q('[data-ak-key="GOOGLE_ANALYTICS_API_SECRET"]'),'nouveau-secret');
    await tick(q('[data-ak-clear="PAYZONE_API_SECRET"]'));
    expect(q('[data-ak-key="PAYZONE_API_SECRET"]').disabled).toBe(true);
    // Meta: the second key becomes the primary one, the first is removed (only its removal is sent), a new key is added.
    await tick(all('[name="ak-meta-primary"]')[1]);
    await tick(q('[data-ak-meta-key="main"] [data-ak-meta-remove]'));
    expect(q('[data-ak-meta-key="main"]').classList.contains('is-removed')).toBe(true);
    q('[data-ak-meta-add]').click(); await flush();
    const fresh=all('[data-ak-meta-key]').at(-1);
    expect(document.activeElement).toBe(fresh.querySelector('[data-ak-meta="label"]'));
    await type(fresh.querySelector('[data-ak-meta="label"]'),'Nouveau compte');
    await type(fresh.querySelector('[data-ak-meta="account_id"]'),'778899');
    await type(fresh.querySelector('[data-ak-meta="token"]'),'jeton');
    const frequency=q('[data-ak-meta-frequency]');frequency.value='daily';frequency.dispatchEvent(new Event('change',{bubbles:true}));
    state=payload({metaAds:{...payload().metaAds,revision:'rev2'}});
    q('[data-ak-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    const [form]=saves();
    expect(transport.read.mock.calls.find(call=>call[1].operation==='save')[4]).toEqual(expect.objectContaining({write:true,object:true}));
    expect(form.keys).toEqual({GOOGLE_ANALYTICS_MEASUREMENT_ID:'G-NEW2',GOOGLE_ANALYTICS_API_SECRET:'nouveau-secret',GOOGLE_MAPS_API_KEY:'',META_WHATSAPP_VERIFY_TOKEN:'',PAYZONE_API_URL:'https://payment-sandbox.payzone.ma'});
    expect(form.keys_clear).toEqual({PAYZONE_API_SECRET:'1'});
    expect(form.meta_keys_revision).toBe('rev1');
    expect(form.meta_profiles.main).toEqual({remove:'1'});
    expect(form.meta_profiles.events).toEqual({label:'Événements',account_id:'act_2',token:''});
    expect(Object.values(form.meta_profiles).at(-1)).toEqual({label:'Nouveau compte',account_id:'778899',token:'jeton'});
    expect([form.meta_primary,form.meta_ads_frequency,form.meta_audiences_enabled,form.tp_google_action]).toEqual(['events','daily',undefined,'save']);
    expect([form.google_review_scope,form.google_review_keys,form.google_api_key,form.google_reviews_frequency]).toEqual(['site',['rv-1'],'','weekly']);
    expect(text(q('[data-ak-status]'))).toBe('Intégrations enregistrées. Les valeurs CRM sont maintenant prioritaires.');
    expect(notice).toHaveBeenCalledWith('Intégrations enregistrées. Les valeurs CRM sont maintenant prioritaires.');
    expect(document.activeElement).toBe(q('[data-ak-save="save"]'));
  });

  test('checks the classic formats and Meta keys before sending, and shows the field the server refuses',async()=>{
    await mount({tab:'payzone'});
    await type(q('[data-ak-key="GOOGLE_ANALYTICS_MEASUREMENT_ID"]'),'XYZ');
    q('[data-ak-save="save"]').click();await flush();
    expect(saves()).toHaveLength(0);
    expect(q('#ak-panel-google').hidden).toBe(false);
    expect(document.activeElement).toBe(q('[data-ak-key="GOOGLE_ANALYTICS_MEASUREMENT_ID"]'));
    expect(document.activeElement.getAttribute('aria-invalid')).toBe('true');
    expect(text(q('[data-ak-field="GOOGLE_ANALYTICS_MEASUREMENT_ID"] .ak-field-error'))).toBe('Utilisez un ID de mesure GA4 au format G-XXXXXXXXXX.');
    await type(q('[data-ak-key="GOOGLE_ANALYTICS_MEASUREMENT_ID"]'),'G-OK1');
    expect(q('[data-ak-field="GOOGLE_ANALYTICS_MEASUREMENT_ID"] .ak-field-error').hidden).toBe(true);
    q('[data-ak-meta-add]').click();await flush();
    const fresh=all('[data-ak-meta-key]').at(-1);
    await type(fresh.querySelector('[data-ak-meta="label"]'),'Test');
    await type(fresh.querySelector('[data-ak-meta="account_id"]'),'abc');
    q('[data-ak-save="save"]').click();await flush();
    expect(text(fresh.querySelector('.ak-field-error'))).toBe('Compte publicitaire invalide : act_ suivi de chiffres, ou les chiffres seuls.');
    await type(fresh.querySelector('[data-ak-meta="account_id"]'),'act_5');
    q('[data-ak-save="save"]').click();await flush();
    expect(document.activeElement).toBe(fresh.querySelector('[data-ak-meta="token"]'));
    await tick(fresh.querySelector('[data-ak-meta-remove]'));
    // The server refuses the Payzone address: the page opens Payzone and focuses that field; nothing was saved.
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Adresse API Payzone invalide. Sur staging, utilisez https://payment-sandbox.payzone.ma.'),{confirmed:true,data:{code:'invalid_payzone_api_url',field:'PAYZONE_API_URL'}});});
    q('[data-ak-save="save"]').click();await flush();
    expect(saves()).toHaveLength(1);
    expect(q('#ak-panel-payzone').hidden).toBe(false);
    expect(document.activeElement).toBe(q('[data-ak-key="PAYZONE_API_URL"]'));
    expect(text(q('[data-ak-field="PAYZONE_API_URL"] .ak-field-error'))).toContain('Adresse API Payzone invalide.');
    expect(q('[data-ak-save="save"]').disabled).toBe(false);
  });

  test('tests Payzone with its saved credentials only, and saves then tests the Google reviews',async()=>{
    await mount({tab:'payzone'});
    await type(q('[data-ak-key="PAYZONE_API_URL"]'),'https://autre.example');
    q('[data-ak-payzone]').click();await flush();
    expect(text(q('[data-ak-payzone-status]'))).toBe('Enregistrez les modifications Payzone, puis relancez le test de connexion.');
    expect(transport.read.mock.calls.some(call=>call[0]==='triplan_test_payzone_connection')).toBe(false);
    await type(q('[data-ak-key="PAYZONE_API_URL"]'),'https://payment-sandbox.payzone.ma');
    q('[data-ak-payzone]').click();await flush();
    expect(transport.read).toHaveBeenCalledWith('triplan_test_payzone_connection',{},undefined,'POST',expect.objectContaining({nonce:'pz-nonce',timeout:15000}));
    expect(text(q('[data-ak-payzone-status]'))).toBe('Connexion Payzone Sandbox confirmée. Authentification valide.');
    expect(q('[data-ak-payzone-status]').dataset.tone).toBe('success');
    transport.read.mockImplementationOnce(async()=>{throw new Error('offline');});
    q('[data-ak-payzone]').click();await flush();
    expect(text(q('[data-ak-payzone-status]'))).toBe('Connexion non confirmée. Réessayez le test ; aucune opération financière n’a été envoyée.');

    q('[data-ak-tab="avis-google"]').click();
    transport.read.mockImplementationOnce(async()=>({tested:0,state}));
    q('[data-ak-save="test"]').click();await flush();
    expect(saves().at(-1).tp_google_action).toBe('test');
    expect(text(q('[data-ak-status]'))).toContain('Aucun avis récupéré. Vérifiez la clé (API Places activée), le Place ID, et les restrictions de la clé.');
    expect(document.activeElement).toBe(q('[data-ak-save="test"]'));
  });

  test('loads each level’s reviews, explains inheritance and keeps the level after a save',async()=>{
    await mount({tab:'avis-google'});
    const scope=q('[data-ak-scope]'),checked=()=>all('[data-ak-review-key]:checked').map(input=>input.value);
    const pick=async value=>{scope.value=value;scope.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
    expect([checked(),text(q('[data-ak-inheritance]'))]).toEqual([['rv-1'],'1 avis choisi pour ce niveau.']);
    expect([...scope.options].map(option=>option.textContent)).toEqual(['Tout le site','Type · Voyages de groupe','Type · Activités','Destination · Merzouga','Activité · Quad']);
    await pick('destination:101');
    expect([checked(),text(q('[data-ak-inheritance]'))]).toEqual([[],'Hérite actuellement de la sélection Voyages de groupe.']);
    await pick('activity:201');
    expect(text(q('[data-ak-inheritance]'))).toBe('Hérite actuellement de la sélection du site.');
    await tick(all('[data-ak-review-key]')[2]);
    expect(text(q('[data-ak-inheritance]'))).toBe('1 avis sélectionné à ce niveau. Enregistrez pour appliquer ce choix.');
    state=payload({reviews:{...payload().reviews,layers:{...payload().reviews.layers,'activity:201':['rv-3']}}});
    q('[data-ak-save="save"]').click();await flush();
    expect([saves()[0].google_review_scope,saves()[0].google_review_keys]).toEqual(['activity:201',['rv-3']]);
    expect([q('[data-ak-scope]').value,checked(),text(q('[data-ak-inheritance]'))]).toEqual(['activity:201',['rv-3'],'1 avis choisi pour ce niveau.']);
  });

  test('is read-only without the administrator right, and offers a retry when the page cannot load',async()=>{
    state=payload({canEdit:false,payzone:{nonce:''}});
    await mount();
    expect(text(q('.ak-readonly-note'))).toBe('Lecture seule : seuls les administrateurs enregistrent les intégrations.');
    expect(q('.ak-savebar')).toBeNull();
    expect(q('[data-ak-payzone]')).toBeNull();
    expect(q('[data-ak-meta-add]')).toBeNull();
    expect(all('#ak-panel-google input, #ak-panel-meta input').every(input=>input.disabled)).toBe(true);
    controller.destroy();
    transport.read.mockRejectedValueOnce(new Error('Clés API indisponibles. Réessayez.'));
    await mount();
    expect(text(q('.ak-error'))).toContain('Clés API indisponibles. Réessayez.');
    q('[data-ak-retry]').click();await flush();
    expect(all('[data-ak-tab]')).toHaveLength(4);
  });
});
