/* Dashboards module transport (#1095): real analytics and account-scoped, versioned preferences over
   triplan_next_dashboards. The pages and the lists the context adds come from TriplanNextConfig.dashboards. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const settings=()=>window.TriplanNextConfig?.dashboards||{};
  function failure(message, extra = {}) { return Object.assign(new Error(message), extra); }
  async function request(page, operation, values = {}, {signal} = {}) {
    const config = window.TriplanNextConfig || {};
    if (!(settings().pages||[]).some(item=>item.key===page) || !config.ajaxUrl || !config.nonce) throw failure(t('Session du tableau de bord indisponible.'));
    const url = new URL(config.ajaxUrl, location.href);
    if (url.origin !== location.origin) throw failure(t('Source de données invalide.'));
    const body = new URLSearchParams({action:'triplan_next_dashboards',nonce:config.nonce,page,operation});
    for (const [key,value] of Object.entries(values)) if (value !== undefined) body.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    const controller = new AbortController(), abort = () => controller.abort(), timer = setTimeout(abort, 25000);
    if (signal?.aborted) abort(); else signal?.addEventListener('abort',abort,{once:true});
    const write = operation === 'save_preferences';
    try {
      const response = await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:controller.signal});
      const envelope = await response.json();
      if (!response.ok || envelope?.success !== true) throw failure(envelope?.data?.message || t('Chargement impossible. Réessayez.'),{status:response.status,code:envelope?.data?.code,uncertain:write&&response.status>=500});
      const data=envelope.data,object=value=>value&&typeof value==='object'&&!Array.isArray(value),lists=settings().context||[];
      if (!object(data) || (write||operation==='context')&&(!data.version||typeof data.version!=='string'||!object(data.preferences)||!Array.isArray(data.preferences.layout)||!object(data.preferences.filters)) || operation==='context'&&(!Array.isArray(data.definitions)||!object(data.defaults)||!object(data.defaults.filters)||lists.some(key=>!Array.isArray(data[key]))||typeof data.today!=='string')) throw failure(t('Réponse du tableau de bord incomplète.'),{uncertain:write});
      return envelope.data;
    } catch (error) {
      if (error.status || error.uncertain) throw error;
      if (signal?.aborted && !write) throw Object.assign(error,{name:'AbortError'});
      throw failure(write?t('L’enregistrement n’a pas pu être confirmé. Relisez la configuration avant de réessayer.'):t('Connexion interrompue ou délai dépassé. Réessayez.'),{cause:error,uncertain:write});
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); }
  }
  // The dashboards canvas (dashboards.js) uses this source unless the application provides hook dashboardData.
  window.CrmNextDashboardData = {
    context:(page,options)=>request(page,'context',{},options),
    block:(page,block,filters,options)=>request(page,'block',{block,filters},options),
    save:(page,patch,version,options)=>request(page,'save_preferences',{patch,version,user_id:window.TriplanNextConfig?.user?.id},options)
  };
})();
