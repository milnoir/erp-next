// « Mes évaluations » (#649): the source over triplan_my_evaluations (list and detail with the row's opaque key) and the
// read-only anonymous record.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
const KEY='a'.repeat(64),OTHER='b'.repeat(64);
const answer=(key,type,value,extra={})=>({key,label:'Question '+key,type,value,not_applicable:false,not_applicable_label:'Non concerné(e)',...extra});
const raw=(key=KEY,extra={})=>({key,trip:'Test — Atlas Imlil – Toubkal',date:'06/12/2026',date_key:'2026-12-06',source_label:'CRM',item_type_label:'Voyage en groupe',
  accompagnateurs:'Test Accompagnateur',ignored:false,kpi_status:'Incluse',answers:[answer('score_globale','rating','9'),answer('score_transport','rating','',{not_applicable:true,not_applicable_label:'Pas de transport'}),
    answer('pros_trip','text','Test — <b>les paysages</b>'),answer('futur_plans','text','')],...extra});
const sent=call=>Object.fromEntries(call[1].body);

describe('my evaluations source',()=>{
  let api,fetchMock;
  beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n0nce'};window.eval(read('my-evaluations-data.js'));api=window.TriplanNextMyEvaluations;});
  afterEach(()=>{delete window.TriplanNextMyEvaluations;});

  test('lists the anonymous rows with the classic request, without cache, keeping only the projection',async()=>{
    fetchMock.mockResolvedValueOnce(response({rows:[raw(KEY,{reviewer:'Test Client',id:4242,lead_id:9}),raw(OTHER,{ignored:true,source_label:'Legacy'})]}));
    const result=await api.list();
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_my_evaluations',operation:'list',nonce:'n0nce'});
    expect(fetchMock.mock.calls[0][1]).toMatchObject({method:'POST',cache:'no-store',credentials:'same-origin'});
    expect(Object.keys(result.rows[0]).sort()).toEqual(['accompagnateurs','answers','date','date_key','detailsLoaded','id','ignored','item_type_label','key','kind','kpi_status','name','source_label','trip']);
    expect(result.rows.map(row=>[row.id,row.kind,row.name,row.kpi_status,row.source_label])).toEqual([[KEY,'my-evaluation','Test — Atlas Imlil – Toubkal','Incluse','CRM'],[OTHER,'my-evaluation','Test — Atlas Imlil – Toubkal','Ignorée','Legacy']]);
    expect(result.rows[0].answers[1]).toEqual({key:'score_transport',label:'Question score_transport',type:'rating',value:'',not_applicable:true,not_applicable_label:'Pas de transport'});
    fetchMock.mockResolvedValueOnce(response({rows:[raw('42')]}));await expect(api.list()).rejects.toThrow('Une évaluation reçue est invalide.');
    fetchMock.mockResolvedValueOnce(response({message:'Accès refusé.'},403));await expect(api.list()).rejects.toMatchObject({message:'Accès refusé.',status:403});
  });

  test('a record is read again from the server with its key; an unknown or malformed key is unavailable',async()=>{
    fetchMock.mockResolvedValueOnce(response(raw()));
    expect((await api.get(KEY)).trip).toBe('Test — Atlas Imlil – Toubkal');
    expect(sent(fetchMock.mock.calls[0])).toEqual({action:'triplan_my_evaluations',operation:'detail',key:KEY,nonce:'n0nce'});
    fetchMock.mockResolvedValueOnce(response({message:'Évaluation indisponible.'},404));await expect(api.get(OTHER)).rejects.toMatchObject({message:'Évaluation indisponible.',status:404});
    await expect(api.get('4242')).rejects.toMatchObject({status:404});expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));await expect(api.get(KEY)).rejects.toThrow('Connexion impossible. Réessayez.');
  });
});

describe('my evaluations record',()=>{
  beforeEach(()=>{window.eval(read('my-evaluations-data.js'));window.eval(read('my-evaluations.js'));});
  afterEach(()=>{for(const name of ['TriplanNextMyEvaluations','PrototypeMyEvaluations'])delete window[name];document.body.replaceChildren();});
  const show=value=>{document.body.innerHTML=window.PrototypeMyEvaluations.render(window.TriplanNextMyEvaluations.model(value));return document.body;};

  test('shows the trip, date, KPI status, context, scores and comments; no number, copy, link or action',()=>{
    const root=show(raw());
    expect(root.querySelector('#record-name').textContent).toBe('Test — Atlas Imlil – Toubkal');
    expect(root.querySelector('.evaluation-identity .identity-fact').textContent).toBe('06/12/2026');
    expect(root.querySelector('.status-cell').textContent).toBe('Incluse dans les KPIs');
    expect([...root.querySelectorAll('[data-my-evaluation-block]')].map(node=>node.dataset.myEvaluationBlock)).toEqual(['context','scores','answers']);
    expect([...root.querySelectorAll('dt')].map(node=>node.textContent+' '+node.nextElementSibling.textContent)).toEqual(['Origine CRM','Type Voyage en groupe','Accompagnateurs Test Accompagnateur']);
    expect([...root.querySelectorAll('.evaluation-score')].map(node=>[node.dataset.tone,node.querySelector('strong').textContent])).toEqual([['good','9/10'],['neutral','Non applicablePas de transport']]);
    // Text is escaped; an empty comment reads « Aucune réponse ».
    expect([...root.querySelectorAll('.evaluation-answer p')].map(node=>node.textContent)).toEqual(['Test — <b>les paysages</b>','Aucune réponse']);
    expect(root.querySelectorAll('button,a,input,textarea,[data-context-header]')).toHaveLength(0);expect(root.textContent).not.toMatch(/#/);
  });

  test('an ignored evaluation says so; one without answers shows « Aucune réponse »',()=>{
    expect(show(raw(KEY,{ignored:true})).querySelector('.status-cell').textContent).toBe('Ignorée dans les KPIs');
    const root=show(raw(KEY,{answers:[]}));
    expect([...root.querySelectorAll('[data-my-evaluation-block]')].map(node=>node.dataset.myEvaluationBlock)).toEqual(['context','answers']);
    expect(root.querySelector('[data-my-evaluation-block="answers"] p').textContent).toBe('Aucune réponse');
  });
});
