const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const source=read('layout.js');
let app,layout,pane,handle,observers;
// A collection page's pane comes from its page registration (#1094): list, width and storageKey, as app.js and the
// users module register them.
const load=()=>{
  window.eval(read('host.js'));
  window.CrmNextHost.page('leads',{match:()=>false,mount(){},list:'leads',width:326,storageKey:'triplan-next-layout'})
    .page('evaluations',{match:()=>false,mount(){},list:'évaluations'})
    .page('users',{match:()=>false,mount(){},list:'utilisateurs'});
  window.eval(source);return window.PrototypeLayout;
};
beforeEach(()=>{
  sessionStorage.clear();document.body.innerHTML='<div id="app" data-layout-pending><div id="split-layout"><section class="list-pane"><section data-collection-page="leads"></section><section data-collection-page="evaluations" hidden></section><section data-collection-page="users" hidden></section></section><div id="pane-resizer" tabindex="0"></div><main id="workspace"></main></div></div>';
  app=document.querySelector('#app');layout=document.querySelector('#split-layout');pane=document.querySelector('.list-pane');handle=document.querySelector('#pane-resizer');observers=[];
  Object.defineProperty(layout,'clientWidth',{configurable:true,value:1400});Object.defineProperty(pane,'clientWidth',{configurable:true,get:()=>app.classList.contains('table-view')?1400:parseFloat(layout.style.getPropertyValue('--pane-width'))});
  window.ResizeObserver=class{constructor(callback){observers.push(callback);}observe(){}};
});
afterEach(()=>{delete window.PrototypeLayout;});

test('a page prepares its collection geometry before adapters can choose a skeleton',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({leads:{width:410,swapped:false},evaluations:{width:900,swapped:true}}));
  const api=load();
  expect(app.hasAttribute('data-layout-pending')).toBe(true);
  api.prepare('evaluations');
  expect(api.page()).toBe('evaluations');expect(app.classList.contains('table-view')).toBe(true);expect(pane.clientWidth).toBe(1400);
  expect(layout.style.getPropertyValue('--pane-width')).toBe('900px');expect(layout.classList.contains('is-swapped')).toBe(true);expect(app.hasAttribute('data-layout-pending')).toBe(false);
  expect(JSON.parse(sessionStorage.getItem('triplan-next-layouts')).leads.width).toBe(410);
  const saw=[];api.onResize(()=>saw.push({width:pane.clientWidth,table:app.classList.contains('table-view')}));api.prepare('leads',{hasTabs:true});
  expect(saw).toEqual([{width:410,table:false}]);expect(handle.getAttribute('aria-valuenow')).toBe('410');
});

test('direct record URLs restore their split profile without a full-width intermediate skeleton',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({evaluations:{width:590,swapped:true}}));
  load().prepare('evaluations',{hasTabs:true});
  expect(pane.clientWidth).toBe(590);expect(app.classList.contains('table-view')).toBe(false);expect(layout.classList.contains('is-swapped')).toBe(true);
});

test('the registry names the list and sets the default width; an unlisted page is a list of records',()=>{
  const api=load();
  api.prepare('leads',{hasTabs:true});
  expect(pane.clientWidth).toBe(326);expect(pane.getAttribute('aria-label')).toBe('Liste des leads');expect(handle.getAttribute('aria-label')).toBe('Largeur de la liste des leads');
  api.prepare('users',{hasTabs:true});
  expect(pane.clientWidth).toBe(720);expect(pane.getAttribute('aria-label')).toBe('Liste des utilisateurs');
  api.prepare('other',{hasTabs:true});
  expect(pane.clientWidth).toBe(720);expect(pane.getAttribute('aria-label')).toBe('Liste des fiches');expect(handle.getAttribute('aria-label')).toBe('Largeur de la liste des fiches');
  expect(document.querySelectorAll('[data-collection-page]:not([hidden])')).toHaveLength(0);
});

test('a page\'s storage key keeps its older saved width and receives the new one',()=>{
  sessionStorage.setItem('triplan-next-layout',JSON.stringify({width:450,swapped:true}));
  const api=load();
  api.prepare('leads',{hasTabs:true});
  expect(pane.clientWidth).toBe(450);expect(layout.classList.contains('is-swapped')).toBe(true);
  handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  expect(JSON.parse(sessionStorage.getItem('triplan-next-layout')).width).toBe(430);
  expect(JSON.parse(sessionStorage.getItem('triplan-next-layouts')).leads.width).toBe(430);
});

test('invalid saved widths recover and changing pages cannot overwrite an uninitialized profile',()=>{
  sessionStorage.setItem('triplan-next-layouts',JSON.stringify({leads:{width:410,swapped:true},evaluations:{width:'invalid',swapped:'false'}}));
  const api=load();api.prepare('evaluations',{hasTabs:true});expect(pane.clientWidth).toBe(720);expect(layout.classList.contains('is-swapped')).toBe(false);
  api.prepare('leads',{hasTabs:true});expect(pane.clientWidth).toBe(410);expect(layout.classList.contains('is-swapped')).toBe(true);
  api.prepare('users',{collectionOnly:true});expect(app.classList.contains('table-view')).toBe(true);expect(pane.getAttribute('aria-label')).toBe('Liste des utilisateurs');
});
