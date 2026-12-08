/* Menus module (#660, #1094): the live menu editor page, full width, like the booking-form editor, to show the
   real navigation. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  let editor;
  host.page('menu-builder',{match:()=>config.route?.page==='menu-builder',mount:()=>{
    $('#split-layout').hidden=true;const node=$('#dashboards-page');node.hidden=false;node.setAttribute('aria-label',t('Menus'));$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=t('Aller à l’éditeur de menus');$('#global-search').disabled=true;
    const ready=async()=>{try{W.style('menu-editor.css');for(const name of ['menu-data.js','menu-editor.js'])await W.script(name);editor?.destroy();editor=window.TriplanNextMenuEditor.mount(node,{notice:W.notify});await editor.ready;}catch(error){node.innerHTML=W.empty({title:t('Menus indisponibles'),detail:error.message,action:'retry-menu-editor',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-menu-editor"]'))void ready();});void ready();
  }});
})();
