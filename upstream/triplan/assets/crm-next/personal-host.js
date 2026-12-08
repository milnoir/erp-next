/* Personal pages module (#1094): « Mon profil » and « Mon calendrier », full width, with their links on the home
   page. The application may show another route as one of them (hook personalPages: route() returns the
   mount options {page, ...} or null; styles: {page: [stylesheets]} added to that page). */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const page=config.route?.page,extra=()=>window.CrmNextHooks.get('personalPages')||{};
  const route=()=>['profile','calendar'].includes(page)?{page}:extra().route?.()||null;
  let controller;
  host.page('personal',{match:()=>!!route(),mount:()=>{
    const view=route(),name=view.page;
    $('#split-layout').hidden=true;const node=$('#dashboards-page');node.hidden=false;node.setAttribute('aria-label',name==='profile'?t('Mon profil'):t('Mon calendrier'));$('#global-search').disabled=true;$('.skip-link').href=location.href.split('#')[0]+'#dashboards-page';$('.skip-link').textContent=name==='profile'?t('Aller à mon profil'):t('Aller à mon calendrier');
    const ready=async()=>{try{W.style('personal-pages.css');W.style('user-phone.css');for(const style of extra().styles?.[name]||[])W.style(style);for(const file of name==='profile'?['user-phone.js','profile-avatar.js','personal-pages.js']:['user-phone.js','personal-pages.js'])await W.script(file);controller?.destroy();controller=window.TriplanNextPersonalPage.mount(node,{...view,notice:W.notify});await controller.ready;}catch(error){node.innerHTML=W.empty({title:t('Espace personnel indisponible'),detail:error.message,action:'retry-personal-page',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-personal-page"]'))void ready();});void ready();window.TriplanNextEditor.watchHeartbeat?.(()=>controller?.heartbeat?.());
  }});
  W.extend({
    home:()=>'<a class="button primary" href="'+esc(config.baseUrl+'profile')+'">'+icon('user')+esc(t('Mon profil'))+'</a><a class="button soft" href="'+esc(config.baseUrl+'calendar')+'">'+icon('calendar-days')+esc(t('Mon calendrier'))+'</a>',
    // The account buttons of the shell open the profile.
    actions:{about:()=>{location.href=config.baseUrl+'profile';}},
    unsaved:()=>!!controller?.dirty?.(),
  });
})();
