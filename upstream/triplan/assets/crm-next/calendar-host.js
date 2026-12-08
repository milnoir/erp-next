/* Calendar module (#1116, ERP Next phase 6): the « Agenda » page (route agenda), full width. Its items come from the
   server's sources (crm_next_calendar): the module's own events, then what other modules and the application register
   (docs/crm-next-core.md). */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  let controller;
  host.page('agenda',{match:()=>config.route?.page==='agenda',mount:()=>{
    $('#split-layout').hidden=true;const node=$('#dashboards-page');node.hidden=false;node.setAttribute('aria-label',t('Agenda'));$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=t('Aller à l’agenda');
    const ready=async()=>{try{W.style('calendar-page.css');for(const file of ['calendar-data.js','calendar-page.js'])await W.script(file);controller?.destroy();controller=window.CrmNextCalendar.mount(node,{notify:W.notify,modal:W.modal,script:W.script});await controller.ready;}catch(error){node.innerHTML=W.empty({title:t('Agenda indisponible'),detail:error.message,action:'retry-agenda',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-agenda"]'))void ready();});void ready();window.TriplanNextEditor.watchHeartbeat?.(()=>controller?.heartbeat?.());
  }});
  W.extend({unsaved:()=>!!controller?.dirty?.()});
})();
