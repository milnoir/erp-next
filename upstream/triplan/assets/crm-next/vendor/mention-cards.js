/* Published mentions: on-demand staff badges, keyboard and touch included. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const selector='[data-mention-id]',cache=new Map();let active,card,revision=0,closeTimer,observer;
  const published=node=>node?.matches?.(selector)&&!node.closest('[contenteditable="true"],[data-booking-terms-editor],.mce-content-body,[data-revision-copy] [contenteditable]');
  function init(root=document){
    const nodes=[...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll(selector)];
    nodes.filter(published).forEach(node=>{node.tabIndex=0;node.setAttribute('role','button');node.setAttribute('aria-label',t('Profil de {name}',{name:node.textContent.replace(/^@/,'')}));});
  }
  function close(){clearTimeout(closeTimer);revision++;active?.removeAttribute('aria-describedby');active=null;card?.remove();card=null;}
  function position(){if(!card||!active?.isConnected){close();return;}const box=active.getBoundingClientRect(),rect=card.getBoundingClientRect();card.style.left=Math.max(8,Math.min(box.left,(document.documentElement.clientWidth||innerWidth)-rect.width-8))+'px';card.style.top=Math.max(8,box.bottom+rect.height+8>innerHeight?box.top-rect.height-6:box.bottom+6)+'px';}
  async function profile(id){
    const existing=cache.get(id);if(existing&&Date.now()-existing.at<60000)return existing.value;
    const config=window.triplanRichEditorConfig||{},body=new FormData();body.append('action','triplan_rich_profile');body.append('nonce',config.nonce||'');body.append('user_id',id);
    const response=await fetch(config.ajaxUrl,{method:'POST',credentials:'same-origin',body});const result=await response.json();
    if(!response.ok||!result.success)throw new Error(result.data?.message||t('Profil indisponible.'));
    cache.set(id,{at:Date.now(),value:result.data});return result.data;
  }
  async function show(node){
    clearTimeout(closeTimer);if(!published(node)||node===active)return;close();active=node;const current=++revision;
    card=document.createElement('aside');card.className='crm-mention-card';card.id='crm-mention-profile';card.setAttribute('role','dialog');card.setAttribute('aria-label',t('Profil du membre'));card.textContent=t('Chargement du profil…');node.setAttribute('aria-describedby',card.id);
    (node.closest('dialog[open]')||document.body).append(card);card.addEventListener('pointerenter',()=>clearTimeout(closeTimer));card.addEventListener('pointerleave',scheduleClose);position();
    try{const data=await profile(node.dataset.mentionId);if(current!==revision)return;card.replaceChildren();
      const name=document.createElement('strong');name.textContent=data.name;
      const roles=document.createElement('p');roles.textContent=(data.roles||[]).join(' · ');
      const status=document.createElement('span');status.className='crm-mention-card-status';status.textContent=data.status_label||data.status;
      const phone=document.createElement(data.phone?'a':'p');phone.textContent=data.phone||t('Téléphone non renseigné');if(data.phone)phone.href='tel:'+String(data.phone).replace(/[^+\d]/g,'');
      card.append(name,roles,status,phone);position();
    }catch(error){if(current===revision){card.textContent=error.message;position();}}
  }
  function scheduleClose(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(card?.contains(document.activeElement)||active===document.activeElement)return;close();},180);}
  document.addEventListener('pointerover',event=>{const node=event.target.closest?.(selector);if(published(node))void show(node);});
  document.addEventListener('pointerout',event=>{if(event.target.closest?.(selector)===active&&!card?.contains(event.relatedTarget))scheduleClose();});
  document.addEventListener('focusin',event=>{const node=event.target.closest?.(selector);if(published(node))void show(node);else if(!card?.contains(event.target))close();});
  document.addEventListener('click',event=>{const node=event.target.closest?.(selector);if(published(node)){event.preventDefault();void show(node);}else if(!card?.contains(event.target))close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){close();}else if(['Enter',' '].includes(event.key)&&published(event.target)){event.preventDefault();void show(event.target);}});
  window.addEventListener('resize',position);window.addEventListener('scroll',position,true);
  function ready(){init();observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>{if(node.nodeType===1)init(node);})));observer.observe(document.body,{childList:true,subtree:true});}
  window.TriplanMentionCards={init,close,destroy:()=>{observer?.disconnect();close();cache.clear();}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
})();
