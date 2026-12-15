/* CRM Next « Accueil » (#625): the classic home page, and the access-refused notice of CrmAccess::deniedUrl(). */
const fs=require('fs'),path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<100;i++)await Promise.resolve();};
const originalLocation=Object.getOwnPropertyDescriptor(window,'location');
let listeners;
beforeEach(()=>{
  Object.defineProperty(window,'location',{configurable:true,value:{href:'http://localhost/CRM/home',origin:'http://localhost',assign:jest.fn()}});
  jest.useFakeTimers().setSystemTime(new Date('2027-03-15T12:00:00Z'));listeners=[];sessionStorage.clear();
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{const add=target.addEventListener.bind(target);jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});});
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});window.ResizeObserver=class{observe(){}disconnect(){}};window.crypto.randomUUID=()=>'home-key';
  window.TriplanNextData={statuses:{},payments:{},lead:jest.fn(),contact:jest.fn(),counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),contactHistory:async()=>({leads:[]}),presence:jest.fn(async()=>({records:{}}))};
  window.CrmCreate={configure:jest.fn(),open:jest.fn(async()=>{})};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.TriplanPipelineDropdown={set:jest.fn()};window.TriplanContactPhone={render:jest.fn(),validate:()=>true};
  window.PrototypeRecordActions={enhance:jest.fn()};window.PrototypeLayout={prepare:jest.fn(),workspaceState:jest.fn(),setPage:jest.fn(),refresh:jest.fn(),swap:jest.fn()};
  window.PrototypeWorkspace={setProvider:jest.fn(),reload:jest.fn(async()=>{}),update:jest.fn(),selected:jest.fn(),filters:jest.fn()};
  window.PrototypeSegments={html:()=>'',mount:jest.fn()};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
});
async function boot(page,query={}){
  window.TriplanNextConfig={user:{id:9,name:'Agent',initials:'A'},canManageRecords:true,allowedPages:['home','profile','calendar'],baseUrl:'http://localhost/CRM/',route:{page,pipeline:'group',query,title:page==='home'?'Accueil':'Documentation'},navigation:{desktop:[]},creationTypes:{}};
  for(const name of ['format.js','ui.js','records.js','lead-details.js','tabs.js','shell.js','record-editor.js','record-types.js'])window.eval(read(name));
  loadApp();await flush();
}
afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));jest.clearAllTimers();jest.restoreAllMocks();jest.useRealTimers();Object.defineProperty(window,'location',originalLocation);delete window.CrmCreate;document.head.querySelectorAll('script,link').forEach(node=>node.remove());document.body.replaceChildren();});

test('home welcomes the user and links to Mon profil and Mon calendrier, as the classic page',async()=>{
  await boot('home');
  const host=document.querySelector('#dashboards-page');
  expect(host.hidden).toBe(false);expect(document.querySelector('#split-layout').hidden).toBe(true);expect(host.getAttribute('aria-label')).toBe('Accueil');
  expect(host.querySelector('h2').textContent).toBe('Bienvenue dans votre espace CRM');
  expect([...host.querySelectorAll('.home-actions a')].map(link=>[link.textContent,link.getAttribute('href')])).toEqual([['Mon profil','http://localhost/CRM/profile'],['Mon calendrier','http://localhost/CRM/calendar']]);
  expect(host.querySelector('[role="alert"]')).toBeNull();expect(document.querySelector('#toast').textContent).toBe('');
  expect(document.querySelector('.skip-link').getAttribute('href')).toBe('http://localhost/CRM/home#dashboards-page');
});

test('a refused page lands on home with the classic notice',async()=>{
  await boot('home',{access_denied:'1'});
  expect(document.querySelector('.home-card [role="alert"]').textContent).toBe('Vous n’avez pas accès à ce module.');
  expect(document.querySelector('#toast').textContent).toBe('');
});

test('another landing page shows the notice as a message',async()=>{
  await boot('docs',{access_denied:'1'});
  expect(document.querySelector('.home-card')).toBeNull();
  expect(document.querySelector('#toast').textContent).toBe('Vous n’avez pas accès à ce module.');
});
