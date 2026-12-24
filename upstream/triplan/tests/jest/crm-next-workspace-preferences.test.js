const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/workspace-preferences.js'),'utf8');
// The shared transport captures fetch when it loads (#1187): load it after each stub.
const transport=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/transport.js'),'utf8');
const ok=()=>({ok:true,json:async()=>({success:true,data:{sections:{}}})});
const tick=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();};
const payload=call=>JSON.parse(call[1].body.get('patch'));
beforeEach(()=>{jest.useFakeTimers();sessionStorage.clear();window.CrmNextConfig={user:{id:7},ajaxUrl:'/ajax',nonce:'nonce',workspaceSections:{lead:{notes:true,metadata:false}}};window.fetch=jest.fn().mockResolvedValue(ok());window.eval(transport);window.eval(source);});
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

// #1535: the next page is rendered while the last choices are still being saved.
const nextPage=sections=>{window.CrmNextWorkspacePreferences.destroy();window.CrmNextConfig={...window.CrmNextConfig,workspaceSections:sections};window.eval(source);return window.CrmNextWorkspacePreferences;};
test('a page left before its saves end hands every unsaved choice to the next page, which saves them again',async()=>{
  fetch.mockImplementation(()=>new Promise(()=>{}));let prefs=window.CrmNextWorkspacePreferences;
  prefs.set('navigation','open.docs',true);jest.advanceTimersByTime(300);await tick();expect(fetch).toHaveBeenCalledTimes(1);
  prefs.set('navigation','open.guides',true);prefs.set('lead','notes',false);window.dispatchEvent(new Event('pagehide'));
  fetch.mockReset().mockResolvedValue(ok());prefs=nextPage({lead:{notes:true}});
  expect(prefs.get('navigation','open.docs')).toBe(true);expect(prefs.get('navigation','open.guides')).toBe(true);expect(prefs.get('lead','notes')).toBe(false);
  jest.advanceTimersByTime(300);await tick();
  expect(payload(fetch.mock.calls[0])).toEqual({navigation:{'open.docs':true,'open.guides':true},lead:{notes:false}});
  // Taken once: the page after that one shows what the account holds.
  window.dispatchEvent(new Event('pagehide'));expect(nextPage({}).get('navigation','open.docs')).toBe(false);
});
test('only the same account takes the unsaved choices, and refused ones are not handed over',async()=>{
  let prefs=window.CrmNextWorkspacePreferences;prefs.set('navigation','minimized',true);window.dispatchEvent(new Event('pagehide'));
  window.CrmNextConfig={...window.CrmNextConfig,user:{id:8}};prefs=nextPage({});expect(prefs.get('navigation','minimized')).toBe(false);
  fetch.mockReset().mockRejectedValue(new Error('Refused'));prefs.set('lead','unknown',true);await prefs.flush();window.dispatchEvent(new Event('pagehide'));
  expect(nextPage({}).get('lead','unknown')).toBe(false);
});
test('a tab that comes back later ignores the choices it had left',()=>{
  window.CrmNextWorkspacePreferences.set('navigation','minimized',true);window.dispatchEvent(new Event('pagehide'));
  jest.setSystemTime(Date.now()+61000);expect(nextPage({}).get('navigation','minimized')).toBe(false);expect(sessionStorage).toHaveLength(0);
});
test('nothing is handed over once everything is saved',async()=>{
  const prefs=window.CrmNextWorkspacePreferences;prefs.set('navigation','minimized',true);await prefs.flush();window.dispatchEvent(new Event('pagehide'));
  expect(sessionStorage).toHaveLength(0);
});
test('a changed tab group is sent alone, by keys, and the next page shows it with its names (#1677)',async()=>{
  const prefs=window.CrmNextWorkspacePreferences,group={name:'Équipe',color:'amber',order:0,tabs:[{key:'12',name:'Sara'}]};
  expect(prefs.groups()).toEqual({});prefs.setGroup('gteam',group);prefs.setGroup('gdocs',null);expect(prefs.groups()).toEqual({gteam:group});await prefs.flush();
  expect(payload(fetch.mock.calls[0])).toEqual({tabs:{gteam:{name:'Équipe',color:'amber',order:0,tabs:['12']},gdocs:null}});
  // Left before the save is answered: the page opened next gets the group, names included.
  prefs.setGroup('gteam',{...group,name:'Alami'});window.dispatchEvent(new Event('pagehide'));prefs.destroy();window.CrmNextConfig={...window.CrmNextConfig,tabGroups:{gteam:group}};window.eval(source);
  expect(window.CrmNextWorkspacePreferences.groups()).toEqual({gteam:{...group,name:'Alami'}});
});
