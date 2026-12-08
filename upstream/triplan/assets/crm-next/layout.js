/* Shared collection/workspace geometry. Page adapters own data, never pane behavior. A collection page's pane
   comes from its CrmNextHost.page() entry (#1094): list (« Liste des … »), width (default pane width) and
   storageKey (an older session key its saved width also lives under). */
(() => {
  const {t}=window.CrmNextI18n;
  const layout=document.querySelector('#split-layout'),pane=document.querySelector('.list-pane'),handle=document.querySelector('#pane-resizer');
  const returnTabs=document.createElement('button');returnTabs.type='button';returnTabs.className='workspace-return';returnTabs.hidden=true;returnTabs.dataset.action='restore-workspace';returnTabs.setAttribute('aria-label',t('Revenir aux fiches ouvertes'));returnTabs.title=t('Revenir aux fiches ouvertes');returnTabs.innerHTML='<i class="fa-solid fa-folder-open" aria-hidden="true"></i>';layout.append(returnTabs);
  const returnCollection=document.createElement('button');returnCollection.type='button';returnCollection.className='workspace-return collection-return';returnCollection.hidden=true;returnCollection.dataset.action='restore-workspace';returnCollection.setAttribute('aria-label',t('Revenir à la liste'));returnCollection.title=t('Revenir à la liste');returnCollection.innerHTML='<i class="fa-solid fa-table-list" aria-hidden="true"></i>';layout.append(returnCollection);
  let width=326,swapped=false,activePage=null,profiles={},callbacks=new Set();
  try{const saved=JSON.parse(sessionStorage.getItem('triplan-next-layouts')||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))profiles=saved;}catch{}
  const pageSpec=page=>window.CrmNextHost?.pageSpec?.(page);
  function persist(){if(!activePage)return;profiles[activePage]={width,swapped};try{sessionStorage.setItem('triplan-next-layouts',JSON.stringify(profiles));const key=pageSpec(activePage)?.storageKey;if(key)sessionStorage.setItem(key,JSON.stringify(profiles[activePage]));}catch{}}
  function notify(){callbacks.forEach(fn=>fn());}
  const maximumWidth=()=>Math.max(300,layout.clientWidth-380-(parseFloat(getComputedStyle(layout).getPropertyValue('--workspace-gap'))||12));
  function apply() {
    const maximum=maximumWidth(), actual=Math.min(width,maximum);
    layout.style.setProperty('--pane-width',actual+'px');layout.classList.toggle('is-swapped',swapped);
    handle.setAttribute('aria-valuemax',String(Math.round(maximum)));handle.setAttribute('aria-valuenow',String(Math.round(actual)));
    handle.setAttribute('aria-valuetext',`${Math.round(actual)} pixels`);
  }
  handle.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;event.preventDefault();handle.setPointerCapture(event.pointerId);handle.focus();
    window.PrototypeMotion?.stop();
    const start=event.clientX, original=pane.clientWidth;document.body.classList.add('resizing-panes');
    const move=event=>{width=Math.max(300,Math.min(original+(event.clientX-start)*(swapped?-1:1),maximumWidth()));apply();};
    const end=()=>{handle.removeEventListener('pointermove',move);document.body.classList.remove('resizing-panes');persist();};
    handle.addEventListener('pointermove',move);handle.addEventListener('lostpointercapture',end,{once:true});
  });
  handle.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();
    const max=maximumWidth();width=event.key==='Home'?300:event.key==='End'?max:Math.max(300,Math.min(max,pane.clientWidth+(event.key==='ArrowRight'?1:-1)*(swapped?-1:1)*(event.shiftKey?80:20)));apply();persist();
  });
  new ResizeObserver(()=>{apply();notify();}).observe(layout);
  new ResizeObserver(notify).observe(pane);

  function setPage(page){
    const spec=pageSpec(page);
    if(activePage!==page){
      persist();activePage=page;
      if(spec?.storageKey&&!profiles[page])try{profiles[page]=JSON.parse(sessionStorage.getItem(spec.storageKey)||'null');}catch{}
      const profile=profiles[page],fallback=spec?.width??720;width=Number.isFinite(profile?.width)&&profile.width>=300?profile.width:fallback;swapped=profile?.swapped===true;
    }
    layout.dataset.page=page;
    document.querySelectorAll('[data-collection-page]').forEach(node=>node.hidden=node.dataset.collectionPage!==page);
    const items=spec?.list??t('fiches');pane.setAttribute('aria-label',t('Liste des {items}',{items}));handle.setAttribute('aria-label',t('Largeur de la liste des {items}',{items}));
    apply();notify();
  }
  function prepare(page,{hasTabs=false,collectionOnly=false,recordOnly=false}={}){
    // Geometry is synchronous: adapters must see the final pane width before
    // selecting their table/list skeleton or starting a request.
    const app=document.querySelector('#app');
    app?.classList.toggle('table-view',collectionOnly||!hasTabs);
    app?.classList.toggle('record-view',recordOnly&&!collectionOnly&&hasTabs);
    setPage(page);
    app?.removeAttribute('data-layout-pending');
  }
  window.PrototypeLayout={workspaceState(fullscreen,hasTabs,recordFullscreen=false){returnTabs.hidden=!fullscreen||!hasTabs;returnCollection.hidden=!recordFullscreen||fullscreen||!hasTabs;},page:()=>activePage,onResize:fn=>{callbacks.add(fn);return()=>callbacks.delete(fn);},setPage,prepare,refresh(){apply();notify();},
    swap(){const change=()=>{swapped=!swapped;apply();persist();};window.PrototypeMotion?window.PrototypeMotion.layout([pane,document.querySelector('#workspace')],change):change();}
  };
  // Each page's mount prepares its own pane (prepare()); until then the shell keeps its saved geometry.
  apply();
})();
