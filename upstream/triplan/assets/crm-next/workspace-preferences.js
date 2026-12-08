/* Only explicit section choices are account preferences; drafts and fullscreen stay local. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  let account=null,values={},pending=new Map(),timer=null,inflight=null,generation=0,abort=null,notified=false;
  const notice=()=>{if(!notified){notified=true;document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Préférence non enregistrée. Votre affichage est conservé pour cette session.')}));}};
  function current(){
    const config=window.TriplanNextConfig||{},id=Number(config.user?.id)||0;
    if(id!==account){
      clearTimeout(timer);timer=null;abort?.abort();abort=null;inflight=null;generation++;account=id;values={};pending=new Map();notified=false;
      for(const [kind,sections] of Object.entries(config.workspaceSections||{}))if(sections&&typeof sections==='object'){
        values[kind]={};for(const [name,collapsed] of Object.entries(sections))if(typeof collapsed==='boolean')values[kind][name]=collapsed;
      }
    }
    return config;
  }
  function get(kind,name){current();return values[kind]?.[name]??name==='metadata';}
  function set(kind,name,collapsed){
    current();if(typeof collapsed!=='boolean'||get(kind,name)===collapsed)return;
    (values[kind]||={})[name]=collapsed;pending.set(kind+'.'+name,{kind,name,collapsed});
    clearTimeout(timer);timer=setTimeout(()=>{timer=null;flush();},300);
  }
  async function flush({keepalive=false}={}){
    const config=current();clearTimeout(timer);timer=null;
    if(inflight){await inflight;if(pending.size)return flush({keepalive});return;}
    if(!pending.size)return;
    if(!account||!config.ajaxUrl||!config.nonce){notice();return;}
    const batch=pending;pending=new Map();const revision=generation,user=account,patch={};
    for(const {kind,name,collapsed} of batch.values())(patch[kind]||={})[name]=collapsed;
    const body=new URLSearchParams({action:'triplan_next_workspace_preferences',operation:'save',nonce:config.nonce,user_id:String(user),patch:JSON.stringify(patch)});
    const controller=new AbortController();abort=controller;let succeeded=false;
    const task=Promise.resolve().then(async()=>{
      try{
        if(revision!==generation)return;
        const response=await fetch(config.ajaxUrl,{method:'POST',credentials:'same-origin',body,signal:controller.signal,keepalive});
        const result=await response.json();if(!response.ok||result.success!==true)throw new Error(result.data?.message||'Preference save failed');
        if(revision===generation){notified=false;succeeded=true;}
      }catch(error){
        if(revision!==generation)return;
        for(const [key,value] of batch)if(!pending.has(key))pending.set(key,value);
        notice();
      }finally{
        if(revision===generation){inflight=null;abort=null;if(succeeded&&pending.size)timer=setTimeout(()=>{timer=null;flush();},0);}
      }
    });inflight=task;await task;
  }
  const leave=()=>{flush({keepalive:true});};
  const hidden=()=>{if(document.visibilityState==='hidden')leave();};
  window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',hidden);
  window.TriplanWorkspacePreferences={get,set,flush,destroy(){clearTimeout(timer);generation++;abort?.abort();window.removeEventListener('pagehide',leave);document.removeEventListener('visibilitychange',hidden);}};
})();
