/* Dashboards module transport (#1095): real analytics and account-scoped, versioned preferences over
   triplan_next_dashboards. The pages and the lists the context adds come from TriplanNextConfig.dashboards. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const settings=()=>window.TriplanNextConfig?.dashboards||{};
  function failure(message, extra = {}) { return Object.assign(new Error(message), extra); }
  // Through the shared transport (#1187), 25 s at most. A preference save left without a usable answer, or refused
  // with 500 or more, is uncertain; a read its caller cancels stays an abort; any other lost read is « interrompue ».
  async function request(page, operation, values = {}, {signal} = {}) {
    const config = window.TriplanNextConfig || {};
    if (!(settings().pages||[]).some(item=>item.key===page) || !config.ajaxUrl || !config.nonce) throw failure(t('Session du tableau de bord indisponible.'));
    const fields = {page,operation}, write = operation === 'save_preferences', incomplete = t('Réponse du tableau de bord incomplète.'), failed = t('Chargement impossible. Réessayez.');
    for (const [key,value] of Object.entries(values)) if (value !== undefined) fields[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
    try {
      const data = await window.CrmNextTransport.read('triplan_next_dashboards', fields, signal, 'POST', {timeout:25000, object:true, messages:{origin:t('Source de données invalide.'), denied:failed, failed, incomplete}});
      const object=value=>value&&typeof value==='object'&&!Array.isArray(value),lists=settings().context||[];
      if (!object(data) || (write||operation==='context')&&(!data.version||typeof data.version!=='string'||!object(data.preferences)||!Array.isArray(data.preferences.layout)||!object(data.preferences.filters)) || operation==='context'&&(!Array.isArray(data.definitions)||!object(data.defaults)||!object(data.defaults.filters)||lists.some(key=>!Array.isArray(data[key]))||typeof data.today!=='string')) throw failure(t('Réponse du tableau de bord incomplète.'),{uncertain:write});
      return data;
    } catch (error) {
      if (error.status) throw Object.assign(error,{uncertain:write&&error.status>=500});
      if (error.message === incomplete) error.uncertain = write;
      if (error.uncertain || error.confirmed) throw error;
      if (signal?.aborted && !write) throw Object.assign(error,{name:'AbortError'});
      throw failure(write?t('L’enregistrement n’a pas pu être confirmé. Relisez la configuration avant de réessayer.'):t('Connexion interrompue ou délai dépassé. Réessayez.'),{cause:error,uncertain:write});
    }
  }
  // The dashboards canvas (dashboards.js) uses this source unless the application provides hook dashboardData.
  window.CrmNextDashboardData = {
    context:(page,options)=>request(page,'context',{},options),
    block:(page,block,filters,options)=>request(page,'block',{block,filters},options),
    save:(page,patch,version,options)=>request(page,'save_preferences',{patch,version,user_id:window.TriplanNextConfig?.user?.id},options)
  };
})();
