const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/layout.js'),'utf8');
let app,layout,pane,handle,observers;
const load=(route={page:'leads',query:{}})=>{window.TriplanNextConfig={route};window.eval(source);return window.PrototypeLayout;};
beforeEach(()=>{
  sessionStorage.clear();document.body.innerHTML='<div id="app" data-layout-pending><div id="split-layout"><section class="list-pane"><section data-collection-page="leads"></section><section data-collection-page="evaluations" hidden></section><section data-collection-page="users" hidden></section></section><div id="pane-resizer" tabindex="0"></div><main id="workspace"></main></div></div>';
  app=document.querySelector('#app');layout=document.querySelector('#split-layout');pane=document.querySelector('.list-pane');handle=document.querySelector('#pane-resizer');observers=[];
  Object.defineProperty(layout,'clientWidth',{configurable:true,value:1400});Object.defineProperty(pane,'clientWidth',{configurable:true,get:()=>app.classList.contains('table-view')?1400:parseFloat(layout.style.getPropertyValue('--pane-width'))});
  window.ResizeObserver=class{constructor(callback){observers.push(callback);}observe(){}};
});
afterEach(()=>{delete window.PrototypeLayout;delete window.TriplanNextConfig;});

test('initial collection geometry is ready before adapters can choose a skeleton',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({leads:{width:410,swapped:false},evaluations:{width:900,swapped:true}}));
  const api=load({page:'evaluations',query:{}});
  expect(api.page()).toBe('evaluations');expect(app.classList.contains('table-view')).toBe(true);expect(pane.clientWidth).toBe(1400);
  expect(layout.style.getPropertyValue('--pane-width')).toBe('900px');expect(layout.classList.contains('is-swapped')).toBe(true);expect(app.hasAttribute('data-layout-pending')).toBe(false);
  expect(JSON.parse(sessionStorage.getItem('triplan-next-layouts')).leads.width).toBe(410);
  const saw=[];api.onResize(()=>saw.push({width:pane.clientWidth,table:app.classList.contains('table-view')}));api.prepare('leads',{hasTabs:true});
  expect(saw).toEqual([{width:410,table:false}]);expect(handle.getAttribute('aria-valuenow')).toBe('410');
});

test('direct record URLs restore their split profile without a full-width intermediate skeleton',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({evaluations:{width:590,swapped:true}}));
  load({page:'evaluations',query:{evaluation_id:'42'}});
  expect(pane.clientWidth).toBe(590);expect(app.classList.contains('table-view')).toBe(false);expect(layout.classList.contains('is-swapped')).toBe(true);
});

test('role slugs reserve the user-management workspace before loading',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({users:{width:530,swapped:false}}));
  load({page:'roles',query:{role_id:'chef_equipe'}});
  expect(pane.clientWidth).toBe(530);expect(app.classList.contains('table-view')).toBe(false);
});

test('invalid saved widths recover and changing pages cannot overwrite an uninitialized profile',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({leads:{width:410,swapped:true},evaluations:{width:'invalid',swapped:'false'}}));
  const api=load({page:'evaluations',query:{evaluation_id:'42'}});expect(pane.clientWidth).toBe(720);expect(layout.classList.contains('is-swapped')).toBe(false);
  api.prepare('leads',{hasTabs:true});expect(pane.clientWidth).toBe(410);expect(layout.classList.contains('is-swapped')).toBe(true);
  api.prepare('users',{collectionOnly:true});expect(app.classList.contains('table-view')).toBe(true);expect(pane.getAttribute('aria-label')).toBe('Liste des utilisateurs');
});
