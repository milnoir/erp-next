/* Shared collection/workspace geometry. Page adapters own data, never pane behavior. */
(() => {
  const {t}=window.CrmNextI18n;
  const layout=document.querySelector('#split-layout'),pane=document.querySelector('.list-pane'),handle=document.querySelector('#pane-resizer');
  const returnTabs=document.createElement('button');returnTabs.type='button';returnTabs.className='workspace-return';returnTabs.hidden=true;returnTabs.dataset.action='restore-workspace';returnTabs.setAttribute('aria-label',t('Revenir aux fiches ouvertes'));returnTabs.title=t('Revenir aux fiches ouvertes');returnTabs.innerHTML='<i class="fa-solid fa-folder-open" aria-hidden="true"></i>';layout.append(returnTabs);
  const returnCollection=document.createElement('button');returnCollection.type='button';returnCollection.className='workspace-return collection-return';returnCollection.hidden=true;returnCollection.dataset.action='restore-workspace';returnCollection.setAttribute('aria-label',t('Revenir à la liste'));returnCollection.title=t('Revenir à la liste');returnCollection.innerHTML='<i class="fa-solid fa-table-list" aria-hidden="true"></i>';layout.append(returnCollection);
  let width=326,swapped=false,activePage=null,profiles={},callbacks=new Set();
  try{const saved=JSON.parse(sessionStorage.getItem('triplan-next-layouts')||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))profiles=saved;profiles.leads ||= JSON.parse(sessionStorage.getItem('triplan-next-layout')||'null');}catch{}
  function persist(){if(!activePage)return;profiles[activePage]={width,swapped};try{sessionStorage.setItem('triplan-next-layouts',JSON.stringify(profiles));if(activePage==='leads')sessionStorage.setItem('triplan-next-layout',JSON.stringify(profiles.leads));}catch{}}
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
    if(activePage!==page){persist();activePage=page;const profile=profiles[page],fallback=page==='leads'?326:720;width=Number.isFinite(profile?.width)&&profile.width>=300?profile.width:fallback;swapped=profile?.swapped===true;}
    layout.dataset.page=page;
    document.querySelectorAll('[data-collection-page]').forEach(node=>node.hidden=node.dataset.collectionPage!==page);
    const entity=({editions:'éditions',destinations:'destinations',activities:'activités',evaluations:'évaluations',contacts:'contacts',users:'utilisateurs',roles:'rôles',prestataires:'prestataires',wishlists:'favoris clients',newsletter:'inscriptions newsletter','blacklist-requests':'demandes de blacklist',tasks:'tâches','task-types':'types de tâches'})[page]||'leads';pane.setAttribute('aria-label',t('Liste des {items}',{items:t(entity)}));handle.setAttribute('aria-label',t('Largeur de la liste des {items}',{items:t(entity)}));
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
  // Every contact segment shares the contacts pane profile (#636).
  const route=window.TriplanNextConfig?.route,routed=({lead:'leads',roles:'users','crm-contacts':'contacts'})[route?.page]||route?.page||'leads';
  // « Newsletter » (#633) is the cold-lead tab of Leads with its own collection.
  const page=routed==='leads'&&route?.query?.tab==='cold'?'newsletter':routed;
  // « Tarifs transport » is a full-width grid outside the split layout (#645, #871).
  if(['leads','editions','destinations','activities','evaluations','contacts','users','roles','prestataires','wishlists','newsletter','blacklist-requests','tasks','task-types'].includes(page)&&!(page==='prestataires'&&route?.query?.tab==='tarifs-transport')){
    const keys=({leads:['lead_id','contact_id','id'],editions:['edition_id','id'],destinations:['destination_id','id'],activities:['activity_id','id'],evaluations:['evaluation_id','id'],contacts:['contact_id','lead_id','id'],users:['user_id','id'],roles:['role_id','id'],prestataires:['provider_id','id'],wishlists:[],newsletter:[],'blacklist-requests':[],tasks:['task_id'],'task-types':[]})[page];
    const hasRole=(page==='users'||page==='roles')&&/^[a-z0-9_-]+$/.test(route?.query?.role_id||'');
    const hasType=page==='task-types'&&/^[a-z0-9_]+$/.test(route?.query?.type_id||'');
    prepare(page,{hasTabs:hasRole||hasType||keys.some(key=>Number(route?.query?.[key])>0)});
  }else{apply();}
})();
