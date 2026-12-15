// Field app « Terrain » (#830) in the CRM Next shell: opened directly, the page loads every stylesheet it relies on.
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners,sessions,loadedScripts,field;

beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/terrain/',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessions=[];loadedScripts=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'integration-terrain-token';
  window.structuredClone=value=>JSON.parse(JSON.stringify(value));
  delete window.TriplanNextFieldApp;
  const presence=jest.fn(async()=>({records:{}}));
  window.TriplanNextData={statuses:{new:'Non traité'},payments:{unpaid:'Non payé'},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence};
  window.CrmCreate={configure:jest.fn(),open:jest.fn()};window.TriplanNextActions={request:jest.fn()};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};window.TriplanRowContextMenu={configure:jest.fn(),open:jest.fn()};
  field={mount:jest.fn(()=>({ready:Promise.resolve(),destroy:jest.fn(),heartbeat:jest.fn()}))};
  const append=document.head.append.bind(document.head);jest.spyOn(document.head,'append').mockImplementation(node=>{
    append(node);if(node.tagName!=='SCRIPT')return;const name=node.getAttribute('src');loadedScripts.push(name);
    if(name==='field-app.js')window.TriplanNextFieldApp=field;
    node.onload();
  });
});
async function boot(){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['terrain','leads'],baseUrl:'http://localhost/CRM/',route:{page:'terrain',pipeline:'group',query:{},title:'Terrain'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  const create=window.TriplanNextEditor.create;window.TriplanNextEditor.create=(...args)=>{const result=create(...args);sessions.push(result);return result;};
  loadApp();await flush();
}
afterEach(async()=>{await Promise.all(sessions.map(session=>session.release()));window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;delete window.TriplanRowContextMenu;delete window.TriplanNextFieldApp;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('opened directly, the field app loads the stylesheet that lets its page scroll',async()=>{
  await boot();
  expect(loadedScripts).toEqual(['field-sync.js','field-app.js']);
  expect(field.mount).toHaveBeenCalledWith(document.querySelector('#dashboards-page'),expect.any(Object));
  // The page is a `.personal-page`: its scrolling (the shell itself never scrolls) lives in personal-pages.css.
  const styles=[...document.head.querySelectorAll('link')].map(node=>node.getAttribute('href'));
  expect(styles).toEqual(expect.arrayContaining(['personal-pages.css','field-app.css']));
  expect(read('personal-pages.css')).toMatch(/\.personal-page \{[^}]*overflow:auto/);
  expect(document.querySelector('#split-layout').hidden).toBe(true);expect(document.querySelector('#dashboards-page').hidden).toBe(false);
});
