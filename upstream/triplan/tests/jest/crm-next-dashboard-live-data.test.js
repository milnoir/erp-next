const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/dashboard-live-data.js'),'utf8');
const result=(data,status=200,success=true)=>({ok:status<400,status,json:async()=>({success,data})});
beforeEach(()=>{window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'dashboard-nonce',user:{id:42}};window.fetch=jest.fn(async()=>result({version:'v2',preferences:{layout:[],filters:{}},definitions:[],defaults:{layout:[],filters:{}},destinations:[],years:[2026],today:'2026-11-23'}));window.eval(source);});
afterEach(()=>{jest.useRealTimers();delete window.TriplanNextDashboards;});
test('dashboard requests use the real scoped action, same-origin credentials and account version',async()=>{
  const D=window.TriplanNextDashboards;await D.context('lead');await D.block('lead','leads_trend',{destinations:[9001],start:'2026-11-01'});await D.save('lead',{layout:[{id:'leads_trend',cols:3,rows:6}]},'v1');
  const calls=window.fetch.mock.calls.map(([url,options])=>({url,...options}));
  expect(calls.every(call=>new URL(call.url).origin===location.origin&&call.credentials==='same-origin'&&call.cache==='no-store'&&call.method==='POST')).toBe(true);
  expect(calls.map(call=>call.body.get('operation'))).toEqual(['context','block','save_preferences']);
  expect(calls.every(call=>call.body.get('action')==='triplan_next_dashboards'&&call.body.get('nonce')==='dashboard-nonce'&&call.body.get('page')==='lead')).toBe(true);
  expect(JSON.parse(calls[1].body.get('filters'))).toEqual({destinations:[9001],start:'2026-11-01'});
  expect(calls[2].body.get('user_id')).toBe('42');expect(calls[2].body.get('version')).toBe('v1');
});
test.each(['overview','lead','sales','marketing'])('admits canonical dashboard page %s',async page=>{await window.TriplanNextDashboards.context(page);expect(window.fetch.mock.calls[0][1].body.get('page')).toBe(page);});
test('unknown page, missing session and cross-origin endpoint never dispatch requests',async()=>{
  const D=window.TriplanNextDashboards;await expect(D.context('unknown')).rejects.toThrow();window.TriplanNextConfig.nonce='';await expect(D.context('lead')).rejects.toThrow();window.TriplanNextConfig.nonce='valid';window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(D.context('lead')).rejects.toThrow('Source de données invalide');expect(window.fetch).not.toHaveBeenCalled();
});
test('a version conflict preserves status/code without reporting an unconfirmed success',async()=>{
  window.fetch.mockResolvedValue(result({message:'Modifié ailleurs',code:'dashboard_conflict'},409,false));
  await expect(window.TriplanNextDashboards.save('sales',{layout:[]},'old')).rejects.toMatchObject({status:409,code:'dashboard_conflict',uncertain:false});
});
test.each(['network','invalid-json','server','missing-ack','array-ack'])('unconfirmed preference write (%s) blocks safe replay',async failure=>{
  if(failure==='network')window.fetch.mockRejectedValue(new TypeError('Network'));
  else if(failure==='invalid-json')window.fetch.mockResolvedValue({ok:true,status:200,json:async()=>{throw Error('Invalid JSON');}});
  else if(failure==='server')window.fetch.mockResolvedValue(result({message:'Unconfirmed'},500,false));
  else window.fetch.mockResolvedValue(result(failure==='array-ack'?[]:{}));
  await expect(window.TriplanNextDashboards.save('overview',{layout:[]},'v1')).rejects.toMatchObject({uncertain:true});expect(window.fetch).toHaveBeenCalledTimes(1);
});
test('caller cancellation aborts a read without transforming it into an actionable write failure',async()=>{
  const controller=new AbortController();window.fetch.mockImplementation((url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Cancelled'),{name:'AbortError'})))));
  const pending=window.TriplanNextDashboards.context('lead',{signal:controller.signal});controller.abort();await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(window.fetch.mock.calls[0][1].signal.aborted).toBe(true);
});
test('deadline failure releases its timer and never retries an uncertain preference mutation',async()=>{
  jest.useFakeTimers();window.fetch.mockImplementation((url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Object.assign(Error('Timeout'),{name:'AbortError'})))));
  const pending=window.TriplanNextDashboards.save('marketing',{layout:[]},'v1');const assertion=expect(pending).rejects.toMatchObject({uncertain:true});jest.advanceTimersByTime(25001);await assertion;expect(window.fetch).toHaveBeenCalledTimes(1);expect(jest.getTimerCount()).toBe(0);
});
