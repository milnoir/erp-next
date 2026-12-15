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
  // options: nonce (instead of the page's), keepalive, write (an uncertain result is marked `uncertain`), timeout
  // (milliseconds, then the request aborts like its signal), object (the data must be an object) and messages, the
  // caller's wording for session, origin, offline, invalid, uncertain, denied, failed and incomplete (#1187). A refusal
  // is `confirmed` when the server answered under 500 with success false: nothing was saved; so is a request never sent.
  // A FormData is posted as it is (multipart, for files), with the action and nonce set on it. So is a copy of a
  // URLSearchParams (a table's own payload, whose keys may repeat), form-encoded.
  async function read(action,values={},signal,method='POST',options={}) {
    const say=(key,text)=>options.messages?.[key]||text;
    const config=window.CrmNextConfig || {};
    const unsent=message=>Object.assign(new Error(message),{confirmed:true});
    if(!config.ajaxUrl||!(options.nonce||config.nonce))throw unsent(say('session',t('Session indisponible. Rechargez la page pour vous reconnecter.')));
    const url=new URL(config.ajaxUrl,location.href);
    if(url.origin!==location.origin)throw unsent(say('origin',t('La source de données doit appartenir à cet environnement.')));
    const form=typeof FormData!=='undefined'&&values instanceof FormData,encoded=values instanceof URLSearchParams;
    const body=form?values:encoded?new URLSearchParams(values):new URLSearchParams({action,nonce:options.nonce||config.nonce});
    if(form||encoded){body.set('action',action);body.set('nonce',options.nonce||config.nonce);}
    else Object.entries(values).forEach(([key,value])=>{if(value!==undefined&&value!==null)body.set(key,String(value));});
    if(method==='GET')url.search=body.toString();
    const controller=options.timeout?new AbortController():null,cancel=()=>controller.abort(),timer=controller?setTimeout(cancel,options.timeout):null;
    if(controller){if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});}
    try {
      let response;
      try { response=await nativeFetch(url.toString(),{method,credentials:'same-origin',cache:'no-store',signal:controller?.signal||signal,...(options.keepalive?{keepalive:true}:{}),...(method==='POST'?{body}:{})}); }
      catch(error) { if(options.write){const failure=new Error(say('uncertain',t('Résultat de l’enregistrement inconnu. Relisez la fiche avant de poursuivre.')));failure.uncertain=true;throw failure;}if(error.name==='AbortError')throw error; throw new Error(say('offline',t('Connexion impossible. Réessayez.'))); }
      let envelope;
      try { envelope=await response.json(); }
      catch { const failure=new Error(say('invalid',t('Réponse invalide ou session expirée. Rechargez la page.')));if(options.write)failure.uncertain=true;throw failure; }
      if(options.write&&typeof envelope?.success!=='boolean'){const failure=new Error(say('uncertain',t('Résultat de l’enregistrement inconnu. Relisez la fiche avant de poursuivre.')));failure.uncertain=true;throw failure;}
      if(!response.ok||envelope?.success!==true) {
        const message=text(envelope?.data?.message||envelope?.message);
        const error=new Error(message || ([401,403].includes(response.status)?say('denied',t('Accès refusé ou session expirée. Rechargez la page.')):say('failed',t('Impossible de charger les données. Réessayez.'))));
        error.status=response.status;error.code=envelope?.data?.code;error.data=envelope?.data;error.confirmed=response.status<500&&envelope?.success===false;if(options.write&&(response.status>=500||envelope?.data?.uncertain))error.uncertain=true;throw error;
      }
      if(options.object&&(!envelope.data||typeof envelope.data!=='object')){const failure=new Error(say('incomplete',t('Réponse du serveur incomplète.')));if(options.write)failure.uncertain=true;throw failure;}
      const data=envelope.data??{};
      let revisions={};
      try { revisions=object(JSON.parse(response.headers?.get('X-Triplan-Record-Revisions')||'{}')); } catch {}
      if(data&&typeof data==='object')Object.defineProperty(data,'__revisions',{value:revisions,configurable:true});
      return data;
    } finally { if(controller){clearTimeout(timer);signal?.removeEventListener('abort',cancel);} }
  }
  async function presence(operation,payload={},options={}) {
    const nonce=window.CrmNextConfig?.presenceNonce;
    if(!nonce)throw new Error(t('Session de modification indisponible. Rechargez la page.'));
    if(!['acquire','takeover','release','poll'].includes(operation))throw new Error(t('Action de collaboration invalide.'));
    const values={operation,token:text(payload.token)};
    if(operation==='poll'){values.ids=JSON.stringify(array(payload.ids));values.renew=JSON.stringify(array(payload.renew));}
    else values.object_id=id(payload.object_id);
    return read('triplan_record_presence',values,options.signal,'POST',{nonce,keepalive:options.keepalive});
  }
  window.CrmNextTransport={read,presence,unavailable};
})();
