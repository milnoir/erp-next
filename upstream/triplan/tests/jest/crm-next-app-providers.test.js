// Provider directory (#645): deep link, lazy assets, lease, section saves, creation, the « Tarifs transport » switch and the classic trash in the CRM Next shell.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,loadedScripts,provider,providerApi,leadApi,actions,contextMenu,grid,replaced;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/prestataires',origin:'http://localhost',assign:jest.fn()}});
  replaced=[];jest.spyOn(history,'replaceState').mockImplementation((_state,_title,url)=>{replaced.push(String(url));window.location.href=String(url);});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loadedScripts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-provider-token';
  window.structuredClone=clone;window.open=jest.fn();
  for(const name of ['TriplanNextProviders','PrototypeProviders','PrototypeProviderPage','TriplanNextActions','TriplanNextPrestataires','TriplanTransportPriceGrid','TriplanProviderEditor','TriplanNextUserPhone','TriplanRoomMap'])delete window[name];
  provider={id:8101,name:'Test — Atlas Transport',type:'transport',typeLabel:'Transport',status:'publish',active:true,city:'Marrakech',email:'',phone:'',invoice:false,notes:'',score:{value:null},commentsCount:0,
    contacts:[{id:3201,role:'Chauffeur',name:'Test — Hassan',email:'',phone:'',driverScore:{value:null}}],convention:'',files:[],applicability:{mode:'all',targets:[],exclusions:[]},
    pricing:{type:'fixed',fixed:'4600'},company:{enabled:false},canManage:true,canEdit:true,canTrash:true,version:'fingerprint-v1',revisions:{8101:1}};
  const owned=id=>({id,owned:true,owner_id:9,owner_name:'Agent',expires_in:600,revision:1});
  const presence=jest.fn(async(operation,payload)=>operation==='poll'?{records:Object.fromEntries(payload.ids.map(id=>[id,owned(id)]))}:{record:owned(payload.object_id)});
  leadApi={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(async()=>{throw Error('Test : contact non simulé.');}),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence};
  window.TriplanNextData=leadApi;
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};
  actions={request:jest.fn(async()=>({message:'Prestataire placé dans la corbeille.',id:8101}))};window.TriplanNextActions=actions;
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  contextMenu=null;window.TriplanRowContextMenu={configure:jest.fn(options=>{contextMenu=options;}),open:jest.fn()};
  grid=null;
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='provider-data.js'){window.eval(read(name));const model=window.TriplanNextProviders.model,get=jest.fn(async id=>model({...clone(provider),id:Number(id),revisions:{[id]:1}}));providerApi=window.TriplanNextProviders={...window.TriplanNextProviders,provider:get,read:get,list:jest.fn(async()=>({rows:[],total:0,types:[]})),presence,
      saveSection:jest.fn(async(id,_section,patch)=>model({...clone(provider),...patch,id,version:'fingerprint-v2',revisions:{[id]:2}}))};}
    else if(['providers.js','user-phone.js','provider-editor.js','room-map.js'].includes(name))window.eval(read(name));
    else if(name==='provider-page.js')window.PrototypeProviderPage={mount:jest.fn(),activate:jest.fn(async()=>true),deactivate:jest.fn(()=>true),reload:jest.fn(async()=>{}),selected:jest.fn(),invalidate:jest.fn(),hasPending:()=>false,hasDraft:()=>false,search:jest.fn(()=>[]),filters:jest.fn()};
    else if(name==='prestataires-page.js')window.TriplanNextPrestataires={mount:jest.fn((_host,options)=>{grid={options,heartbeat:jest.fn(async()=>{}),destroy:jest.fn(),ready:Promise.resolve()};return grid;})};
    node.onload();
  });
});
async function boot(query={provider_id:8101}){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['prestataires','leads'],baseUrl:'http://localhost/CRM/',route:{page:'prestataires',pipeline:'group',query,title:'Prestataires'},navigation:{desktop:[]}};
  window.TriplanNextConfig.creationTypes={};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});
const answer=async value=>{const dialog=document.querySelector('.crm-confirm');expect(dialog).not.toBeNull();dialog.querySelector(value==='confirm'?'[data-confirm-yes]':'[data-confirm-no]').click();await flush();};
const ref=(id=8101)=>({kind:'provider',id,row:document.createElement('tr')});

test('provider deep link loads the directory and the record with its section editors, leasing only that provider',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['provider-data.js','room-map.js','providers.js','user-phone.js','vendor/prestataire-pricing.js','vendor/prestataire-applicability.js','provider-editor.js','provider-page.js']);
  expect([...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'))).toEqual(expect.arrayContaining(['destinations-workspace.css','providers-workspace.css','destination-page.css','room-map.css']));
  expect(window.PrototypeLayout.prepare).toHaveBeenCalledWith('prestataires',{hasTabs:true});
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(window.PrototypeProviderPage.mount).toHaveBeenCalledTimes(1);expect(window.PrototypeProviderPage.activate).toHaveBeenCalledTimes(1);
  expect(document.querySelector('[data-tab-id="provider:8101"]')).not.toBeNull();
  const workspace=document.querySelector('.provider-workspace');expect(workspace.dataset.providerWorkspace).toBe('8101');
  expect([...workspace.querySelectorAll('[data-provider-block]')].map(node=>node.dataset.providerBlock)).toEqual(['identity','applicability','pricing','convention','contacts','comments']);
  expect(workspace.querySelector('form')).toBeNull();expect([...workspace.querySelectorAll('[data-provider-edit]')].map(node=>node.dataset.providerEdit)).toEqual(['identity','applicability','pricing','convention','contacts']);
  expect(new Set(providerApi.presence.mock.calls.filter(([operation])=>operation==='acquire').map(([,input])=>input.object_id))).toEqual(new Set([8101]));
  expect(leadApi.lead).not.toHaveBeenCalled();expect(leadApi.list).not.toHaveBeenCalled();
  expect(document.querySelector('.save-bar').hidden).toBe(true);
  // A linked contact opens its contact record.
  workspace.querySelector('[data-provider-contact="3201"]').click();await flush();
  expect(leadApi.contact).toHaveBeenCalledWith(3201);
});

test('a record section save runs under the provider lease, then refreshes the directory',async()=>{
  await boot();window.PrototypeProviderPage.reload.mockClear();
  const section=document.querySelector('[data-provider-section="identity"]');section.querySelector('[data-provider-edit="identity"]').click();await flush();
  const name=section.querySelector('[name=name]');name.value='Test — Atlas Transport 2';name.dispatchEvent(new Event('input',{bubbles:true}));
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(providerApi.saveSection).toHaveBeenCalledWith(8101,'identity',{name:'Test — Atlas Transport 2'},{version:'fingerprint-v1',claims:{8101:{token:'integration-provider-token',revision:1}},files:[]});
  expect(window.PrototypeProviderPage.reload).toHaveBeenCalledWith({quiet:true});expect(section.querySelector('form')).toBeNull();expect(section.textContent).toContain('Test — Atlas Transport 2');
});

test('an accommodation edits its room map as one section under the lease, and the plan reads back',async()=>{
  provider={...provider,type:'hebergement',typeLabel:'Hébergement',rooms:{version:'rooms-v1',nodes:[{id:500,parent:0,kind:'group',title:'Bâtiment A',description:'',places:0,comments:1},{id:501,parent:500,kind:'room',title:'Chambre 1',description:'',places:2,comments:0}]}};
  await boot();
  const workspace=document.querySelector('.provider-workspace');
  expect([...workspace.querySelectorAll('[data-provider-block]')].map(node=>node.dataset.providerBlock)).toEqual(['identity','applicability','pricing','rooms','convention','contacts','comments']);
  const section=workspace.querySelector('[data-provider-section="rooms"]');expect(section.querySelector('[data-room-summary]').textContent).toBe('1\u00a0chambre · 2\u00a0places · 1\u00a0groupe');
  // As the server: new nodes get their post ids, and the map a new version.
  providerApi.saveSection.mockImplementationOnce(async(id,_section,patch)=>window.TriplanNextProviders.model({...clone(provider),id,version:'fingerprint-v1',revisions:{[id]:2},
    rooms:{version:'rooms-v2',nodes:patch.rooms.nodes.map((node,index)=>({...node,id:typeof node.id==='number'?node.id:900+index,comments:0}))}}));
  section.querySelector('[data-provider-edit="rooms"]').click();await flush();
  section.querySelector('[data-room-key="500"] [data-room-add="room"]').click();
  expect(section.querySelector('[data-room-key="500"]').querySelectorAll('[data-room-kind="room"]')).toHaveLength(2);
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(providerApi.saveSection).toHaveBeenCalledWith(8101,'rooms',{rooms:{version:'rooms-v1',nodes:[
    {id:500,parent:0,kind:'group',title:'Bâtiment A',description:'',places:0},{id:501,parent:500,kind:'room',title:'Chambre 1',description:'',places:2},{id:'new-1',parent:500,kind:'room',title:'Chambre 2',description:'',places:2}]}},
    {version:'fingerprint-v1',claims:{8101:{token:'integration-provider-token',revision:1}},files:[]});
  // The read view shows the saved plan again, with its room threads.
  expect(section.querySelector('form')).toBeNull();expect([...section.querySelectorAll('.room-tile strong')].map(node=>node.textContent)).toEqual(['Chambre 1','Chambre 2']);
  expect(section.querySelector('[data-provider-edit="rooms"]')).not.toBeNull();
});

test('a refused section save keeps the draft and the record editable for a corrected save',async()=>{
  await boot();
  providerApi.saveSection.mockRejectedValueOnce(Object.assign(new Error('Formats acceptés : PDF, JPG, PNG, DOCX et XLSX.'),{status:422}));
  const section=document.querySelector('[data-provider-section="identity"]');section.querySelector('[data-provider-edit="identity"]').click();await flush();
  const name=section.querySelector('[name=name]');name.value='Test — Atlas Transport 3';name.dispatchEvent(new Event('input',{bubbles:true}));
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(section.querySelector('[data-provider-error]').hidden).toBe(false);expect(section.querySelector('[data-provider-error] span').textContent).toContain('Formats acceptés');
  expect(section.querySelector('[data-provider-retry]').hidden).toBe(true);expect(name.disabled).toBe(false);expect(name.value).toBe('Test — Atlas Transport 3');
  expect(section.querySelector('[data-provider-save]').disabled).toBe(false);
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(providerApi.saveSection).toHaveBeenCalledTimes(2);expect(section.querySelector('form')).toBeNull();expect(section.textContent).toContain('Test — Atlas Transport 3');
});

test('a session lost while a section is open locks it and says why; « Relire » takes the record back',async()=>{
  await boot();
  const section=document.querySelector('[data-provider-section="identity"]');section.querySelector('[data-provider-edit="identity"]').click();await flush();
  const name=section.querySelector('[name=name]');name.value='Test — Nom à préserver';name.dispatchEvent(new Event('input',{bubbles:true}));
  const session=sessions.find(row=>row.kind==='provider');session.connectionError(Error('Connexion interrompue'));await flush();
  expect(section.querySelector('[name=name]')).toBe(name);expect(name.value).toBe('Test — Nom à préserver');expect(name.disabled).toBe(true);
  expect(section.querySelector('[data-provider-save]').disabled).toBe(true);
  expect(section.querySelector('[data-provider-error] span').textContent).toBe('Connexion interrompue');expect(section.querySelector('[data-provider-retry]').hidden).toBe(false);
  section.querySelector('[data-provider-retry]').click();await flush();
  expect(name.disabled).toBe(false);expect(section.querySelector('[data-provider-error]').hidden).toBe(true);
  section.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
  expect(providerApi.saveSection).toHaveBeenCalledWith(8101,'identity',{name:'Test — Nom à préserver'},expect.objectContaining({version:'fingerprint-v1'}));
});

test('a provider draft holds closing its tab until the user confirms',async()=>{
  await boot();
  const section=document.querySelector('[data-provider-section="identity"]');section.querySelector('[data-provider-edit="identity"]').click();await flush();
  const city=section.querySelector('[name=city]');city.value='Agafay';city.dispatchEvent(new Event('input',{bubbles:true}));
  const close=document.querySelector('[data-close="provider:8101"]');expect(close).not.toBeNull();close.click();await flush();
  await answer('cancel');expect(document.querySelector('[data-tab-id="provider:8101"]')).not.toBeNull();expect(section.querySelector('[name=city]').value).toBe('Agafay');
  close.click();await flush();await answer('confirm');expect(document.querySelector('[data-tab-id="provider:8101"]')).toBeNull();
});

test('« Créer un prestataire » from the create menu opens the new record and refreshes the directory',async()=>{
  window.CrmCreate.open=jest.fn(async(_kind,options)=>{await options.onCreated({id:8102,type:'provider'});return {id:8102};});
  await boot();window.TriplanNextConfig.creationTypes={provider:{label:'Prestataire',icon:'fa-handshake'}};window.PrototypeProviderPage.reload.mockClear();
  const button=document.createElement('button');button.dataset.action='menu-create';button.dataset.createType='provider';document.body.append(button);button.click();await flush();
  expect(window.CrmCreate.open).toHaveBeenCalledWith('provider',expect.objectContaining({returnFocus:button}));
  expect(window.PrototypeProviderPage.reload).toHaveBeenCalledWith({quiet:true});expect(providerApi.provider).toHaveBeenCalledWith(8102);
  expect(document.querySelector('[data-tab-id="provider:8102"]')).not.toBeNull();
});

test('Tarifs transport swaps to the full-width grid and back, keeping the open records',async()=>{
  await boot();
  const onView=window.PrototypeProviderPage.mount.mock.calls[0][0].onView;
  await onView('tarifs-transport');await flush();
  expect(window.PrototypeProviderPage.deactivate).toHaveBeenCalled();
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(document.querySelector('#dashboards-page').hidden).toBe(false);
  expect(window.TriplanNextPrestataires.mount).toHaveBeenCalledTimes(1);expect(replaced.at(-1)).toContain('tab=tarifs-transport');
  expect(document.querySelector('#global-search').disabled).toBe(true);
  await grid.options.onView('prestataires');await flush();
  expect(document.querySelector('#split-layout').hidden).toBe(false);expect(document.querySelector('#dashboards-page').hidden).toBe(true);
  expect(replaced.at(-1)).not.toContain('tab=');expect(window.PrototypeProviderPage.activate).toHaveBeenCalledTimes(2);
  expect(document.querySelector('[data-tab-id="provider:8101"]')).not.toBeNull();
  // The grid stays mounted for the next switch.
  await onView('tarifs-transport');await flush();expect(window.TriplanNextPrestataires.mount).toHaveBeenCalledTimes(1);
});

test('the tarifs-transport tab opens the grid first without loading the directory',async()=>{
  await boot({tab:'tarifs-transport'});
  expect(loadedScripts).toEqual(['vendor/transport-prices.js','prestataires-page.js']);
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(window.TriplanNextPrestataires.mount).toHaveBeenCalledTimes(1);
  expect(window.PrototypeLayout.prepare).not.toHaveBeenCalled();
});

test('context menu offers trash only when allowed; trash asks first and sends the provider claim to delete_prestataire',async()=>{
  await boot();
  expect((await contextMenu.items(ref())).map(item=>item.action)).toEqual(['open','copy','trash']);
  provider={...provider,canTrash:false};
  expect((await contextMenu.items(ref())).map(item=>item.action)).toEqual(['open','copy']);
  provider={...provider,canTrash:true};
  let done=contextMenu.run(ref(),'trash');await flush();await answer('cancel');await done;expect(actions.request).not.toHaveBeenCalled();
  done=contextMenu.run(ref(),'trash');await flush();await answer('confirm');await done;await flush();
  expect(actions.request).toHaveBeenCalledWith('delete_prestataire',{id:8101},{8101:{token:'integration-provider-token',revision:1}});
  expect(document.querySelector('[data-tab-id="provider:8101"]')).toBeNull();expect(window.PrototypeProviderPage.reload).toHaveBeenCalledWith({quiet:true});
});
