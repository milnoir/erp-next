const fs=require('fs'),path=require('path');
// The dashboards module's transport (#1095): pages and context lists come from TriplanNextConfig.dashboards.
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/dashboard-transport.js'),'utf8');
// The shared transport (#1187) captures fetch when it loads: it is evaluated after the stub.
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
const pages=[['overview','dashboard','Vue d’ensemble'],['lead','dashboard-lead','Leads'],['sales','dashboard-sales','Ventes'],['marketing','dashboard-marketing','Marketing']].map(([key,page,label])=>({key,page,label}));
const result=(data,status=200,success=true)=>({ok:status<400,status,json:async()=>({success,data})});
beforeEach(()=>{window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'dashboard-nonce',user:{id:42},dashboards:{pages,context:['destinations','years']}};window.fetch=jest.fn(async()=>result({version:'v2',preferences:{layout:[],filters:{}},definitions:[],defaults:{layout:[],filters:{}},destinations:[],years:[2026],today:'2026-11-23'}));window.eval(transport);window.eval(source);});
afterEach(()=>{jest.useRealTimers();delete window.CrmNextDashboardData;});
test('dashboard requests use the real scoped action, same-origin credentials and account version',async()=>{
  const D=window.CrmNextDashboardData;await D.context('lead');await D.block('lead','leads_trend',{destinations:[9001],start:'2026-11-01'});await D.save('lead',{layout:[{id:'leads_trend',cols:3,rows:6}]},'v1');
  const calls=window.fetch.mock.calls.map(([url,options])=>({url,...options}));
  expect(calls.every(call=>new URL(call.url).origin===location.origin&&call.credentials==='same-origin'&&call.cache==='no-store'&&call.method==='POST')).toBe(true);
  expect(calls.map(call=>call.body.get('operation'))).toEqual(['context','block','save_preferences']);
  expect(calls.every(call=>call.body.get('action')==='triplan_next_dashboards'&&call.body.get('nonce')==='dashboard-nonce'&&call.body.get('page')==='lead')).toBe(true);
  expect(JSON.parse(calls[1].body.get('filters'))).toEqual({destinations:[9001],start:'2026-11-01'});
  expect(calls[2].body.get('user_id')).toBe('42');expect(calls[2].body.get('version')).toBe('v1');
});
test.each(['overview','lead','sales','marketing'])('admits canonical dashboard page %s',async page=>{await window.CrmNextDashboardData.context(page);expect(window.fetch.mock.calls[0][1].body.get('page')).toBe(page);});
test('unknown page, missing session and cross-origin endpoint never dispatch requests',async()=>{
  const D=window.CrmNextDashboardData;await expect(D.context('unknown')).rejects.toThrow();window.TriplanNextConfig.nonce='';await expect(D.context('lead')).rejects.toThrow();window.TriplanNextConfig.nonce='valid';window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(D.context('lead')).rejects.toThrow('Source de données invalide');expect(window.fetch).not.toHaveBeenCalled();
});
test('a version conflict preserves status/code without reporting an unconfirmed success',async()=>{
  window.fetch.mockResolvedValue(result({message:'Modifié ailleurs',code:'dashboard_conflict'},409,false));
  await expect(window.CrmNextDashboardData.save('sales',{layout:[]},'old')).rejects.toMatchObject({status:409,code:'dashboard_conflict',uncertain:false});
});
test.each(['network','invalid-json','server','missing-ack','array-ack'])('unconfirmed preference write (%s) blocks safe replay',async failure=>{
  if(failure==='network')window.fetch.mockRejectedValue(new TypeError('Network'));
  else if(failure==='invalid-json')window.fetch.mockResolvedValue({ok:true,status:200,json:async()=>{throw Error('Invalid JSON');}});
  else if(failure==='server')window.fetch.mockResolvedValue(result({message:'Unconfirmed'},500,false));
  else window.fetch.mockResolvedValue(result(failure==='array-ack'?[]:{}));
  await expect(window.CrmNextDashboardData.save('overview',{layout:[]},'v1')).rejects.toMatchObject({uncertain:true});expect(window.fetch).toHaveBeenCalledTimes(1);
});
test('caller cancellation aborts a read without transforming it into an actionable write failure',async()=>{
  const controller=new AbortController();window.fetch.mockImplementation((url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Cancelled'),{name:'AbortError'})))));
  const pending=window.CrmNextDashboardData.context('lead',{signal:controller.signal});controller.abort();await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(window.fetch.mock.calls[0][1].signal.aborted).toBe(true);
});
test('deadline failure releases its timer and never retries an uncertain preference mutation',async()=>{
  jest.useFakeTimers();window.fetch.mockImplementation((url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Timeout'),{name:'AbortError'})))));
  const pending=window.CrmNextDashboardData.save('marketing',{layout:[]},'v1');const assertion=expect(pending).rejects.toMatchObject({uncertain:true});jest.advanceTimersByTime(25001);await assertion;expect(window.fetch).toHaveBeenCalledTimes(1);expect(jest.getTimerCount()).toBe(0);
});
test('the page list and the context lists come from the configuration',async()=>{
  const D=window.CrmNextDashboardData;window.TriplanNextConfig.dashboards={pages:[{key:'stock',page:'dashboard-stock',label:'Stock'}],context:['warehouses']};
  await expect(D.context('lead')).rejects.toThrow('Session du tableau de bord indisponible.');expect(window.fetch).not.toHaveBeenCalled();
  await expect(D.context('stock')).rejects.toThrow('Connexion interrompue ou délai dépassé. Réessayez.');
  window.fetch.mockResolvedValue(result({version:'v1',preferences:{layout:[],filters:{}},definitions:[],defaults:{layout:[],filters:{}},warehouses:[{value:1,label:'Nord'}],today:'2026-12-08'}));
  await expect(D.context('stock')).resolves.toMatchObject({warehouses:[{value:1,label:'Nord'}]});
  expect(window.fetch.mock.calls.map(call=>call[1].body.get('page'))).toEqual(['stock','stock']);
  delete window.TriplanNextConfig.dashboards;await expect(D.context('stock')).rejects.toThrow('Session du tableau de bord indisponible.');expect(window.fetch).toHaveBeenCalledTimes(2);
});
test('each failure keeps the dashboards wording (#1187)',async()=>{
  const D=window.CrmNextDashboardData,lost={ok:true,status:200,json:async()=>{throw SyntaxError('HTML');}};
  window.fetch.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(lost).mockResolvedValueOnce(result({},403,false))
    .mockResolvedValueOnce(result(null)).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(result({},200)).mockResolvedValueOnce(result(null));
  await expect(D.context('lead')).rejects.toMatchObject({message:'Connexion interrompue ou délai dépassé. Réessayez.',uncertain:false});
  await expect(D.block('lead','leads_trend',{})).rejects.toMatchObject({message:'Connexion interrompue ou délai dépassé. Réessayez.',uncertain:false});
  await expect(D.context('lead')).rejects.toMatchObject({message:'Chargement impossible. Réessayez.',status:403,uncertain:false});
  await expect(D.block('lead','leads_trend',{})).rejects.toMatchObject({message:'Connexion interrompue ou délai dépassé. Réessayez.',uncertain:false});
  await expect(D.save('lead',{layout:[]},'v1')).rejects.toMatchObject({message:'L’enregistrement n’a pas pu être confirmé. Relisez la configuration avant de réessayer.',uncertain:true});
  await expect(D.save('lead',{layout:[]},'v1')).rejects.toMatchObject({message:'Réponse du tableau de bord incomplète.',uncertain:true});
  await expect(D.save('lead',{layout:[]},'v1')).rejects.toMatchObject({message:'Réponse du tableau de bord incomplète.',uncertain:true});
  window.TriplanNextConfig.nonce='';await expect(D.context('lead')).rejects.toThrow('Session du tableau de bord indisponible.');
});
