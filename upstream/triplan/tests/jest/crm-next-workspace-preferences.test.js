const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/workspace-preferences.js'),'utf8');
// The shared transport captures fetch when it loads (#1187): load it after each stub.
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
const ok=()=>({ok:true,json:async()=>({success:true,data:{sections:{}}})});
const tick=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();};
const payload=call=>JSON.parse(call[1].body.get('patch'));
beforeEach(()=>{jest.useFakeTimers();window.CrmNextConfig={user:{id:7},ajaxUrl:'/ajax',nonce:'nonce',workspaceSections:{lead:{notes:true,metadata:false}}};window.fetch=jest.fn().mockResolvedValue(ok());window.eval(transport);window.eval(source);});
afterEach(()=>{window.CrmNextWorkspacePreferences.destroy();delete window.CrmNextWorkspacePreferences;delete window.CrmNextConfig;delete window.fetch;jest.useRealTimers();});
test('server defaults are user/kind scoped and metadata defaults collapsed without storing business data',()=>{
  const prefs=window.CrmNextWorkspacePreferences;expect(prefs.get('lead','notes')).toBe(true);expect(prefs.get('lead','metadata')).toBe(false);expect(prefs.get('contact','notes')).toBe(false);expect(prefs.get('contact','metadata')).toBe(true);expect(fetch).not.toHaveBeenCalled();
});
test('rapid section choices debounce one minimal explicit patch',async()=>{
  const prefs=window.CrmNextWorkspacePreferences;prefs.set('lead','notes',false);prefs.set('contact','history',true);prefs.set('contact','history',false);
  jest.advanceTimersByTime(299);await tick();expect(fetch).not.toHaveBeenCalled();jest.advanceTimersByTime(1);await tick();
  expect(fetch).toHaveBeenCalledTimes(1);expect(payload(fetch.mock.calls[0])).toEqual({lead:{notes:false},contact:{history:false}});expect(fetch.mock.calls[0][1].body.get('user_id')).toBe('7');expect(fetch.mock.calls[0][1].body.get('action')).toBe('triplan_next_workspace_preferences');
});
test('writes serialize and an older response cannot overwrite a newer local choice',async()=>{
  let resolve;fetch.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));const prefs=window.CrmNextWorkspacePreferences;
  prefs.set('lead','notes',false);jest.advanceTimersByTime(300);await tick();prefs.set('lead','notes',true);prefs.set('edition','pricing',true);jest.advanceTimersByTime(300);await tick();expect(fetch).toHaveBeenCalledTimes(1);
  resolve(ok());await tick();jest.advanceTimersByTime(0);await tick();expect(fetch).toHaveBeenCalledTimes(2);expect(payload(fetch.mock.calls[1])).toEqual({lead:{notes:true},edition:{pricing:true}});expect(prefs.get('lead','notes')).toBe(true);
});
test('failure retains the latest choices for retry and emits honest feedback once',async()=>{
  const notice=jest.fn();document.addEventListener('prototype:notice',notice);fetch.mockRejectedValueOnce(new Error('Offline'));const prefs=window.CrmNextWorkspacePreferences;
  prefs.set('lead','notes',false);await prefs.flush();expect(prefs.get('lead','notes')).toBe(false);expect(notice).toHaveBeenCalledTimes(1);
  prefs.set('contact','history',true);await prefs.flush();expect(payload(fetch.mock.calls[1])).toEqual({lead:{notes:false},contact:{history:true}});document.removeEventListener('prototype:notice',notice);
});
test('account changes discard pending state and ignore a late previous-account response',async()=>{
  let resolve;fetch.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));const prefs=window.CrmNextWorkspacePreferences;
  prefs.set('lead','notes',false);const first=prefs.flush();await tick();const oldSignal=fetch.mock.calls[0][1].signal;
  window.CrmNextConfig={...window.CrmNextConfig,user:{id:8},workspaceSections:{contact:{history:true}}};expect(prefs.get('lead','notes')).toBe(false);expect(oldSignal.aborted).toBe(true);
  prefs.set('lead','metadata',false);resolve(ok());await first;await prefs.flush();expect(fetch.mock.calls[1][1].body.get('user_id')).toBe('8');expect(payload(fetch.mock.calls[1])).toEqual({lead:{metadata:false}});expect(prefs.get('contact','history')).toBe(true);
});
test('account changes before the transport microtask prevent the previous user write',async()=>{
  const prefs=window.CrmNextWorkspacePreferences;prefs.set('lead','notes',false);const previous=prefs.flush();
  window.CrmNextConfig={...window.CrmNextConfig,user:{id:8},workspaceSections:{}};prefs.get('lead','notes');await previous;
  expect(fetch).not.toHaveBeenCalled();prefs.set('contact','history',true);await prefs.flush();expect(fetch).toHaveBeenCalledTimes(1);expect(fetch.mock.calls[0][1].body.get('user_id')).toBe('8');expect(payload(fetch.mock.calls[0])).toEqual({contact:{history:true}});
});
test('page exit flushes a pending preference with keepalive',async()=>{
  window.CrmNextWorkspacePreferences.set('lead','notes',false);window.dispatchEvent(new Event('pagehide'));await tick();expect(fetch.mock.calls[0][1].keepalive).toBe(true);
});
