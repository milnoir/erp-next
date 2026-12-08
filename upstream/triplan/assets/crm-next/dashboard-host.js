/* Dashboards module (#1094): the dashboards page, full width. Its route pages and the dashboard each one shows come
   from the module's configuration (TriplanNextConfig.dashboards.pages: [{key, page, label}], #1095). */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,dashboard=()=>(config.dashboards?.pages||[]).find(entry=>entry.page===page)?.key;
  let task;
  function ensureDashboards(){
    return task ||= (async()=>{W.style('dashboards.css');for(const name of ['vendor/dashboard-layout.js','vendor/dashboard-motion.js','dashboard-layout.js','dashboard-motion.js','dashboard-charts.js','dashboard-transport.js','dashboards.js'])await W.script(name);window.PrototypeDashboards.mount({modal:W.modal,notice:W.notify});})().catch(error=>{task=null;throw error;});
  }
  host.page('dashboards',{match:()=>!!dashboard(),mount:()=>{
    $('#split-layout').hidden=true;$('#dashboards-page').hidden=false;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=t('Aller au tableau de bord');$('#global-search').disabled=true;
    const ready=async()=>{try{await ensureDashboards();await window.PrototypeDashboards.activate(dashboard());}catch(error){$('#dashboards-page').innerHTML=W.empty({title:t('Tableau de bord indisponible'),detail:error.message,action:'retry-dashboards',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-dashboards"]'))void ready();});void ready();
    window.TriplanNextEditor.watchHeartbeat?.(()=>window.PrototypeDashboards?.heartbeat());
  }});
})();
