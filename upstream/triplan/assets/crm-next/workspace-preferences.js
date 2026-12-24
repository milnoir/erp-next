/* Only explicit section choices, the navigation menu's state (kind « navigation », #1535) and the groups of open tabs
   (kind « tabs », #1677) are account preferences; drafts and fullscreen stay local. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  let account=null,values={},pending=new Map(),sending=new Map(),timer=null,inflight=null,generation=0,abort=null,notified=false;
  const notice=()=>{if(!notified){notified=true;document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Préférence non enregistrée. Votre affichage est conservé pour cette session.')}));}};
  // A page opened before the save ends is rendered with the old choices: the page left hands it the unsaved ones,
  // which it shows and saves again. Refused choices are not handed over, and a tab opened again later ignores old ones.
  const handoff=()=>'triplan-next-sections-'+account;
  function handOver(){
    current();const rows=notified?[]:[...sending.values(),...pending.values()];
    try{if(rows.length)sessionStorage.setItem(handoff(),JSON.stringify({at:Date.now(),rows}));else sessionStorage.removeItem(handoff());}catch{}
  }
  function takeOver(){
    try{
      const {at,rows}=JSON.parse(sessionStorage.getItem(handoff())||'{}');sessionStorage.removeItem(handoff());
      if(Date.now()-at<60000)for(const {kind,name,collapsed} of rows){(values[kind]||={})[name]=collapsed;pending.set(kind+'.'+name,{kind,name,collapsed});}
    }catch{}
    if(pending.size)schedule();
  }
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{timer=null;flush();},300);};
  function current(){
    const config=window.CrmNextConfig||{},id=Number(config.user?.id)||0;
    if(id!==account){
      clearTimeout(timer);timer=null;abort?.abort();abort=null;inflight=null;generation++;account=id;values={};pending=new Map();sending=new Map();notified=false;
      for(const [kind,sections] of Object.entries(config.workspaceSections||{}))if(sections&&typeof sections==='object'){
        values[kind]={};for(const [name,collapsed] of Object.entries(sections))if(typeof collapsed==='boolean')values[kind][name]=collapsed;
      }
      values.tabs={...config.tabGroups};
      takeOver();
    }
    return config;
  }
  function get(kind,name){current();return values[kind]?.[name]??name==='metadata';}
  function set(kind,name,collapsed){
    current();if(typeof collapsed!=='boolean'||get(kind,name)===collapsed)return;
    put(kind,name,collapsed);
  }
  function put(kind,name,collapsed){(values[kind]||={})[name]=collapsed;pending.set(kind+'.'+name,{kind,name,collapsed});schedule();}
  // Tab groups: id => {name, color, order, tabs: [{key, name}]}, or null once removed. The record names come with the
  // page and are never sent: the account keeps the keys only.
  const groups=()=>{current();return Object.fromEntries(Object.entries(values.tabs).filter(([,group])=>group));};
  const setGroup=(id,group)=>{current();put('tabs',id,group);};
  const sent=(kind,value)=>kind==='tabs'&&value?{...value,tabs:value.tabs.map(tab=>tab.key)}:value;
  async function flush({keepalive=false}={}){
    const config=current();clearTimeout(timer);timer=null;
    if(inflight){await inflight;if(pending.size)return flush({keepalive});return;}
    if(!pending.size)return;
    if(!account||!config.ajaxUrl||!config.nonce){notice();return;}
    const batch=sending=pending;pending=new Map();const revision=generation,user=account,patch={};
    for(const {kind,name,collapsed} of batch.values())(patch[kind]||={})[name]=sent(kind,collapsed);
    const values={operation:'save',user_id:String(user),patch:JSON.stringify(patch)};
    const controller=new AbortController();abort=controller;let succeeded=false;
    const task=Promise.resolve().then(async()=>{
      try{
        if(revision!==generation)return;
        await window.CrmNextTransport.read('triplan_next_workspace_preferences',values,controller.signal,'POST',{keepalive});
        if(revision===generation){notified=false;succeeded=true;}
      }catch(error){
        if(revision!==generation)return;
        for(const [key,value] of batch)if(!pending.has(key))pending.set(key,value);
        notice();
      }finally{
        if(revision===generation){inflight=null;abort=null;sending=new Map();if(succeeded&&pending.size)timer=setTimeout(()=>{timer=null;flush();},0);}
      }
    });inflight=task;await task;
  }
  const leave=()=>{flush({keepalive:true});};
  const hidden=()=>{if(document.visibilityState==='hidden')leave();};
  const quit=()=>{handOver();leave();};
  window.addEventListener('pagehide',quit);document.addEventListener('visibilitychange',hidden);
  window.CrmNextWorkspacePreferences={get,set,groups,setGroup,flush,destroy(){clearTimeout(timer);generation++;abort?.abort();window.removeEventListener('pagehide',quit);document.removeEventListener('visibilitychange',hidden);}};
})();
