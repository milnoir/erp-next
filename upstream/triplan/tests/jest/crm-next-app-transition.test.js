const fs=require('fs'),path=require('path');
const { APP_ENTRY } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let index=0;index<12;index++)await Promise.resolve();};
const clone=value=>JSON.parse(JSON.stringify(value));
const lead=id=>({id,name:'Voyageur '+id,pipeline:'group',trip:'Atlas',date:'2026-12-01',status:'Confirmé',statusSlug:'confirmed',paymentLabel:'Payé',messages:[],messagesLoaded:true,additional:{},metadata:{},familySize:1,note:'Note '+id});
const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
let listeners,provider,sessions,animations,reduced;
function click(selector){document.querySelector(selector).click();}
function open(id){click('.lead-open[data-lead="'+id+'"]');}
function contentAnimations(){return animations.mock.calls.filter((_call,index)=>animations.mock.contexts[index]===document.querySelector('#record-content'));}
beforeEach(()=>{
  jest.useFakeTimers();listeners=[];sessions=new Map();reduced=false;
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];sessionStorage.clear();document.documentElement.dataset.input='pointer';document.documentElement.classList.remove('reduce-motion');
  for(const target of [document,window]){const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});}
  window.matchMedia=query=>({get matches(){return query.includes('prefers-reduced-motion')&&reduced;},addEventListener:()=>{},removeEventListener:()=>{}});
  window.ResizeObserver=jest.fn(()=>({observe:()=>{},disconnect:()=>{}}));
  animations=jest.fn(()=>({cancel:jest.fn(),finished:Promise.resolve()}));HTMLElement.prototype.animate=animations;
  window.TriplanNextConfig={route:{page:'leads',pipeline:'group',title:'Leads'},baseUrl:location.origin+'/',environment:'Staging',user:{id:1,name:'Utilisateur',initials:'U'},navigation:{desktop:[]}};
  window.TriplanNextData={statuses:{confirmed:'Confirmé'},payments:{paid:'Payé'},counts:async()=>({}),list:jest.fn(async()=>({rows:[lead(1),lead(2),lead(3)],total:3,filtered:3})),lead:jest.fn(async id=>lead(id)),contact:jest.fn(async id=>({id,name:'Contact '+id,types:[]})),contactHistory:async()=>({leads:[]})};
  window.TriplanNextEditor={create:(kind,record,_api,options)=>{
    let dirty=false;const session={draft:clone(record),record,readOnly:false,state:'owned',conflicts:[],options:{},dirty:()=>dirty,load:jest.fn(async()=>record),release:jest.fn(async()=>{}),notify:reason=>options.onChange(session,reason),set:(field,value)=>{session.draft[field]=value;dirty=true;options.onChange(session,'field');}};
    sessions.set(kind+':'+record.id,session);return session;
  }};
  window.PrototypeControls={enhance:()=>{},release:jest.fn()};window.TriplanContactPhone={render:()=>{},validate:()=>true};window.TriplanPipelineDropdown={set:()=>{}};
  window.PrototypeRecordActions={enhance:()=>{}};window.PrototypeLayout={prepare:jest.fn(),workspaceState:()=>{},refresh:()=>{},setPage:()=>{},swap:()=>{}};
  window.PrototypeWorkspace={setProvider:async next=>{provider=next;await window.PrototypeWorkspace.reload();},reload:async()=>{const response=await provider.load({start:0,length:20});provider.onRows(response.rows);},update:jest.fn(),selected:jest.fn()};
  window.PrototypeShell={syncActive:()=>{},setSearchProvider:()=>{}};
  window.TriplanResponsiveWorkspace={attach:jest.fn(),detach:jest.fn()};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  for(const name of ['vendor/motion.js','ui.js','records.js','lead-details.js','tabs.js','format.js',...APP_ENTRY])window.eval(read(name));
});
afterEach(()=>{window.PrototypeTabs.destroy();window.TriplanUiMotion.stop();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.restoreAllMocks();jest.useRealTimers();delete HTMLElement.prototype.animate;});

test('new records insert next to focus and cached switching reuses tabs with directional motion',async()=>{
  await settle();open(1);await settle();open(2);await settle();click('[data-open-key="1"]');
  const first=document.querySelector('[data-tab-id="1"]'),second=document.querySelector('[data-tab-id="2"]');open(3);await settle();
  expect([...document.querySelector('#record-tabs').children].map(tab=>tab.dataset.tabId)).toEqual(['1','3','2']);
  expect(document.querySelector('[data-tab-id="1"]')).toBe(first);expect(document.querySelector('[data-tab-id="2"]')).toBe(second);
  const requests=window.TriplanNextData.lead.mock.calls.length;animations.mockClear();click('[data-open-key="1"]');
  expect(window.TriplanNextData.lead).toHaveBeenCalledTimes(requests);expect(contentAnimations().at(-1)).toEqual([[{opacity:.78,transform:'translateX(-24px)'},{opacity:1,transform:'none'}],expect.objectContaining({duration:180})]);
  const firstMotion=animations.mock.results.at(-1).value;click('[data-open-key="2"]');expect(contentAnimations().at(-1)[0][0].transform).toBe('translateX(24px)');expect(firstMotion.cancel).toHaveBeenCalled();
});

test('fast detail and ownership updates retain the entering tab DOM and its one-time animation',async()=>{
  await settle();open(1);const tab=document.querySelector('[data-tab-id="1"]');
  const index=animations.mock.contexts.indexOf(tab),entrance=animations.mock.results[index].value;
  await settle();sessions.get('lead:1').notify('ownership');
  expect(document.querySelector('[data-tab-id="1"]')).toBe(tab);expect(entrance.cancel).not.toHaveBeenCalled();expect(animations.mock.contexts.filter(node=>node===tab)).toHaveLength(1);
});

test('loading another record preserves the previous draft and scroll even when empty DOM clamps scroll',async()=>{
  await settle();open(1);await settle();const scroll=document.querySelector('#record-scroll'),note=document.querySelector('[name="note"]');
  note.value='Brouillon local';note.dispatchEvent(new Event('input',{bubbles:true}));scroll.scrollTop=430;
  const read=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>read.promise);open(2);
  const host=document.querySelector('#record-content');expect(host.getAttribute('aria-busy')).toBe('true');expect(host.querySelector('.skeleton-workspace')).not.toBeNull();
  // jsdom does not clamp scrolling after a DOM clear; emulate the browser's new height.
  scroll.scrollTop=0;read.resolve(lead(2));await settle();scroll.scrollTop=120;click('[data-open-key="1"]');
  expect(scroll.scrollTop).toBe(430);expect(document.querySelector('[name="note"]').value).toBe('Brouillon local');
  click('[data-open-key="2"]');expect(scroll.scrollTop).toBe(120);
});

test('closing a background tab keeps the active loading skeleton until that request finishes',async()=>{
  await settle();open(1);await settle();const read=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>read.promise);open(2);
  const host=document.querySelector('#record-content'),skeleton=host.querySelector('.skeleton-overlay');click('[data-close="1"]');
  expect(host.querySelector('.skeleton-overlay')).toBe(skeleton);expect(host.inert).toBe(true);expect(host.getAttribute('aria-busy')).toBe('true');
  read.resolve(lead(2));await settle();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 2');expect(host.hasAttribute('aria-busy')).toBe(false);expect(host.inert).not.toBe(true);
});

test('closing the active pending record prevents a late read from reopening it or removing another skeleton',async()=>{
  await settle();const first=pending(),second=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>first.promise).mockImplementationOnce(()=>second.promise);
  open(1);click('[data-close="1"]');open(2);const host=document.querySelector('#record-content'),skeleton=host.querySelector('.skeleton-overlay');first.resolve(lead(1));await settle();
  expect(document.querySelector('[data-tab-id="1"]')).toBeNull();expect(sessions.has('lead:1')).toBe(false);expect(host.querySelector('.skeleton-overlay')).toBe(skeleton);expect(host.getAttribute('aria-busy')).toBe('true');
  second.resolve(lead(2));await settle();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 2');
});

test('closing a pending tab restores loading feedback for the still-pending fallback and accepts its result',async()=>{
  await settle();const first=pending(),second=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>first.promise).mockImplementationOnce(()=>second.promise);
  open(1);open(2);click('[data-close="2"]');const host=document.querySelector('#record-content');
  expect(host.getAttribute('aria-busy')).toBe('true');expect(host.querySelector('.skeleton-workspace')).not.toBeNull();
  first.resolve(lead(1));await settle();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');expect(host.hasAttribute('aria-busy')).toBe(false);
  second.resolve(lead(2));await settle();expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');expect(document.querySelector('[data-tab-id="2"]')).toBeNull();
});

test('late data for a closed and reopened key cannot replace its newer tab label or restart its editor',async()=>{
  await settle();const old=pending(),fresh=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>old.promise).mockImplementationOnce(()=>fresh.promise);
  open(1);click('[data-close="1"]');open(1);fresh.resolve({...lead(1),name:'Version récente'});await settle();
  const session=sessions.get('lead:1'),loads=session.load.mock.calls.length;old.resolve({...lead(1),name:'Version ancienne'});await settle();
  await window.PrototypeWorkspace.reload();expect(document.querySelector('[data-open-key="1"]').textContent).toContain('Version récente');expect(session.load).toHaveBeenCalledTimes(loads);
});

test('a failed active read clears the skeleton and retry keeps one tab with usable content',async()=>{
  await settle();window.TriplanNextData.lead.mockRejectedValueOnce(new Error('Connexion interrompue'));open(1);await settle();
  const host=document.querySelector('#record-content');expect(host.inert).not.toBe(true);expect(host.hasAttribute('aria-busy')).toBe(false);expect(host.textContent).toContain('Connexion interrompue');
  click('[data-action="retry-record"]');await settle();expect(document.querySelectorAll('[data-tab-id="1"]')).toHaveLength(1);expect(document.querySelector('#record-name').textContent).toBe('Voyageur 1');
});

test('keyboard and reduced-motion tab selection never start content or new-tab animations',async()=>{
  await settle();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));open(1);await settle();expect(animations).not.toHaveBeenCalled();expect(document.activeElement.id).toBe('record-name');
  reduced=true;document.documentElement.dataset.input='pointer';open(2);await settle();click('[data-open-key="1"]');expect(animations).not.toHaveBeenCalled();
});

test('first open, last close and close-all share the fullscreen pane transition without replay on data arrival',async()=>{
  await settle();const layout=jest.spyOn(window.PrototypeMotion,'layout');
  const read=pending();window.TriplanNextData.lead.mockImplementationOnce(()=>read.promise);open(1);
  expect(layout).toHaveBeenCalledTimes(1);expect(layout.mock.calls[0][0]).toEqual([document.querySelector('.list-pane'),document.querySelector('#workspace')]);
  read.resolve(lead(1));await settle();expect(layout).toHaveBeenCalledTimes(1);
  click('[data-close="1"]');expect(layout).toHaveBeenCalledTimes(2);expect(document.querySelector('#app').classList.contains('table-view')).toBe(true);
  open(1);await settle();open(2);await settle();const before=layout.mock.calls.length;
  click('[data-action="close-all"]');expect(layout).toHaveBeenCalledTimes(before+1);expect(document.querySelector('#record-tabs').childElementCount).toBe(0);expect(document.querySelector('#app').classList.contains('table-view')).toBe(true);
});
