// « Rôles » (#661): /CRM/roles is the users page on its Rôles tab, so the menu marks « Utilisateurs », as /CRM/edition
// marks « Éditions ». The page itself (user-host.js) is the users module's; this suite only checks Triplan's menu key.
const fs=require('fs');
const path=require('path');
const { loadApp } = require('./helpers/crm-next-entry');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
let listeners=[];

function boot(page){
  document.body.innerHTML=read('index.html').split('<body>')[1].split('</body>')[0];
  [document,window].forEach(target=>{
    const add=target.addEventListener.bind(target);
    jest.spyOn(target,'addEventListener').mockImplementation((type,callback,options)=>{listeners.push([target,type,callback,options]);add(type,callback,options);});
  });
  window.matchMedia=()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}});
  window.ResizeObserver=class{observe(){}disconnect(){}};
  const link=(title,target)=>({type:'url',title,page:target,href:location.origin+'/CRM/'+target,query:{}});
  window.TriplanNextConfig={route:{page,pipeline:'groupTrip',title:'Rôles',query:{}},baseUrl:location.origin+'/CRM/',environment:'Staging',user:{id:1,name:'Utilisateur réel',initials:'UR'},
    navigation:{desktop:[{type:'submenu',title:'Configuration',children:[link('Types de tâches','task-types'),link('Utilisateurs','users')]}],header:[],mobile:[link('Utilisateurs','users')]},creationTypes:{}};
  window.TriplanNextData={statuses:{},payments:{},counts:async()=>({}),list:jest.fn(async()=>({rows:[],total:0,filtered:0})),lead:jest.fn(),contact:jest.fn(),contactHistory:async()=>({leads:[]})};
  window.TriplanNextEditor={create:(_kind,record)=>({draft:record,record,readOnly:true,state:'forbidden',conflicts:[],options:{},dirty:()=>false,load:async()=>record,release:async()=>{}})};
  window.TriplanContactPhone={render:()=>{},validate:()=>true};window.TriplanPipelineDropdown={set:()=>{}};
  window.PrototypeControls={enhance:()=>{},release:()=>{}};
  window.TriplanUiMotion={enabled:()=>false,animate:jest.fn(),layout:(_nodes,change)=>change()};
  window.PrototypeRecordActions={enhance:()=>{}};
  window.PrototypeLayout={workspaceState:()=>{},refresh:()=>{},setPage:jest.fn(),prepare:jest.fn(),swap:()=>{}};
  window.PrototypeWorkspace={setProvider:async()=>{},reload:async()=>{},update:jest.fn(),selected:jest.fn()};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  window.eval(read('ui.js'));window.eval(read('collection-table.js'));window.eval(read('records.js'));window.eval(read('lead-details.js'));window.eval(read('tabs.js'));window.eval(read('shell.js'));
  const host=document.querySelector('#record-tabs');host.setPointerCapture=()=>{};host.hasPointerCapture=()=>false;
  window.eval(read('format.js'));window.eval(read('menu-nav.js'));loadApp();
}

afterEach(()=>{window.PrototypeTabs?.destroy?.();listeners.forEach(([target,type,callback,options])=>target.removeEventListener(type,callback,options));listeners=[];jest.restoreAllMocks();document.body.replaceChildren();});

test.each(['roles','users'])('/CRM/%s marks the « Utilisateurs » menu entry',async page=>{
  boot(page);await settle();
  const navigation=window.CrmNextWorkspace.setting('navigation');
  expect(navigation.current()).toBe('users');
  window.CrmNextWorkspace.activeNav();
  expect([...document.querySelectorAll('.expanded-nav [aria-current="page"]')].map(node=>node.dataset.nextPage)).toEqual(['users']);
  expect([...document.querySelectorAll('.mobile-dock [aria-current="page"]')].map(node=>node.textContent.trim())).toEqual(['Utilisateurs']);
});
