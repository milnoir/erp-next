/* Shared core transport (#1017): the WordPress admin-ajax envelope and record presence.
   Application data adapters (live-data.js, …) build their requests on read(). */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const nativeFetch = window.fetch.bind(window);
  const text = value => value == null ? '' : String(value);
  const array = value => Array.isArray(value) ? value : [];
  const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const id = value => { const result=Number(value); if(!Number.isSafeInteger(result)||result<=0)throw new Error(t('Identifiant invalide.')); return result; };
  function unavailable() {
    const error=new Error(t('Cette action n’est pas encore raccordée dans la nouvelle interface. Aucune modification n’a été enregistrée.'));
    error.code='NEXT_WRITE_UNAVAILABLE'; throw error;
  }
  async function read(action,values={},signal,method='POST',options={}) {
    const config=window.TriplanNextConfig || {};
    if(!config.ajaxUrl||!config.nonce)throw new Error(t('Session indisponible. Rechargez la page pour vous reconnecter.'));
    const url=new URL(config.ajaxUrl,location.href);
    if(url.origin!==location.origin)throw new Error(t('La source de données doit appartenir à cet environnement.'));
    const body=new URLSearchParams({action,nonce:options.nonce||config.nonce});
    Object.entries(values).forEach(([key,value])=>{if(value!==undefined&&value!==null)body.set(key,String(value));});
    if(method==='GET')url.search=body.toString();
    let response;
    try { response=await nativeFetch(url.toString(),{method,credentials:'same-origin',cache:'no-store',signal,...(options.keepalive?{keepalive:true}:{}),...(method==='POST'?{body}:{})}); }
    catch(error) { if(options.write){const failure=new Error(t('Résultat de l’enregistrement inconnu. Relisez la fiche avant de poursuivre.'));failure.uncertain=true;throw failure;}if(error.name==='AbortError')throw error; throw new Error(t('Connexion impossible. Réessayez.')); }
    let envelope;
    try { envelope=await response.json(); }
    catch { const failure=new Error(t('Réponse invalide ou session expirée. Rechargez la page.'));if(options.write)failure.uncertain=true;throw failure; }
    if(options.write&&typeof envelope?.success!=='boolean'){const failure=new Error(t('Résultat de l’enregistrement inconnu. Relisez la fiche avant de poursuivre.'));failure.uncertain=true;throw failure;}
    if(!response.ok||envelope?.success!==true) {
      const message=text(envelope?.data?.message||envelope?.message);
      const error=new Error(message || ([401,403].includes(response.status)?t('Accès refusé ou session expirée. Rechargez la page.'):t('Impossible de charger les données. Réessayez.')));
      error.status=response.status;error.code=envelope?.data?.code;error.data=envelope?.data;if(options.write&&(response.status>=500||envelope?.data?.uncertain))error.uncertain=true;throw error;
    }
    const data=envelope.data??{};
    let revisions={};
    try { revisions=object(JSON.parse(response.headers?.get('X-Triplan-Record-Revisions')||'{}')); } catch {}
    if(data&&typeof data==='object')Object.defineProperty(data,'__revisions',{value:revisions});
    return data;
  }
  async function presence(operation,payload={},options={}) {
    const nonce=window.TriplanNextConfig?.presenceNonce;
    if(!nonce)throw new Error(t('Session de modification indisponible. Rechargez la page.'));
    if(!['acquire','takeover','release','poll'].includes(operation))throw new Error(t('Action de collaboration invalide.'));
    const values={operation,token:text(payload.token)};
    if(operation==='poll'){values.ids=JSON.stringify(array(payload.ids));values.renew=JSON.stringify(array(payload.renew));}
    else values.object_id=id(payload.object_id);
    return read('triplan_record_presence',values,options.signal,'POST',{nonce,keepalive:options.keepalive});
  }
  window.CrmNextTransport={read,presence,unavailable};
})();
