/* Account actions and a reusable, local-only theme preference. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const config=window.TriplanNextConfig||{},storageKey='triplan-next-theme';
  let theme='light';try{if(localStorage.getItem(storageKey)==='dark')theme='dark';}catch{}
  function setTheme(value){
    theme=value==='dark'?'dark':'light';document.documentElement.dataset.theme=theme;
    document.querySelectorAll('[data-theme-toggle]').forEach(input=>{input.checked=theme==='dark';input.setAttribute('aria-checked',String(input.checked));});
    try{localStorage.setItem(storageKey,theme);}catch{}
    document.dispatchEvent(new CustomEvent('crm:theme-change',{detail:{theme}}));
  }
  window.TriplanTheme={set:setTheme,get:()=>theme,toggle:()=>setTheme(theme==='dark'?'light':'dark')};
  setTheme(theme);
  const panel=document.createElement('section');panel.id='crm-account-menu';panel.className='account-menu';panel.setAttribute('popover','auto');panel.setAttribute('role','dialog');panel.setAttribute('aria-label',t('Mon compte'));
  const identity=document.createElement('div');identity.className='account-menu-identity';
  const avatarNodes='.profile .avatar,.header-profile .avatar,.account-menu-identity .avatar';
  // Paints the account picture, falling back to initials when absent or unreadable.
  function paintAvatar(node,url=config.user?.avatarUrl||''){
    if(!node)return;const initials=config.user?.initials||'';node.replaceChildren();node.classList.toggle('has-image',!!url);
    if(!url){node.textContent=initials;return;}
    const image=document.createElement('img');image.alt='';image.decoding='async';image.src=url;image.onerror=()=>{node.classList.remove('has-image');node.textContent=initials;};node.append(image);
  }
  window.TriplanNextAvatar={paint:paintAvatar,set(url){if(config.user)config.user.avatarUrl=url||'';document.querySelectorAll(avatarNodes).forEach(node=>paintAvatar(node));}};
  const avatar=document.createElement('span');avatar.className='avatar';avatar.setAttribute('aria-hidden','true');paintAvatar(avatar);
  const copy=document.createElement('div'),name=document.createElement('strong');name.textContent=config.user?.name||'';copy.append(name);
  if(config.user?.roleLabel){const role=document.createElement('small');role.textContent=config.user.roleLabel;copy.append(role);}identity.append(avatar,copy);panel.append(identity);
  const navigation=document.createElement('nav');navigation.setAttribute('aria-label',t('Compte'));panel.append(navigation);
  function link(label,href,glyph,extra=''){
    let url;try{url=new URL(href,config.baseUrl||location.href);if(url.origin!==location.origin||!/^https?:$/.test(url.protocol))return;}catch{return;}
    const anchor=document.createElement('a');anchor.className='account-menu-action '+extra;anchor.href=url.href;
    const icon=document.createElement('i');icon.className='fa-solid fa-'+glyph;icon.setAttribute('aria-hidden','true');const text=document.createElement('span');text.textContent=label;anchor.append(icon,text);navigation.append(anchor);
  }
  link(t('Mon profil'),config.account?.profileUrl||(config.baseUrl||'/')+'profile','user');
  link(t('Mon calendrier'),config.account?.calendarUrl||(config.baseUrl||'/')+'calendar','calendar-days');
  const row=document.createElement('label');row.className='account-menu-action account-theme';const moon=document.createElement('i');moon.className='fa-solid fa-moon';moon.setAttribute('aria-hidden','true');const text=document.createElement('span');text.textContent=t('Mode sombre');const toggle=document.createElement('input');toggle.type='checkbox';toggle.className='crm-toggle';toggle.dataset.themeToggle='';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',t('Mode sombre'));toggle.checked=theme==='dark';toggle.setAttribute('aria-checked',String(toggle.checked));row.append(moon,text,toggle);navigation.append(row);
  if(config.logoutUrl)link(t('Se déconnecter'),config.logoutUrl,'right-from-bracket','account-logout');
  document.body.append(panel);
  const selector='.profile,.header-profile,.mobile-dock [data-action="about"]';let trigger,opened=false;
  function position(){if(!trigger)return;const rect=trigger.getBoundingClientRect(),width=Math.min(280,innerWidth-24);panel.style.width=width+'px';panel.style.left=Math.max(12,Math.min(rect.right-width,innerWidth-width-12))+'px';panel.style.top=Math.max(12,Math.min(rect.bottom+6,innerHeight-panel.offsetHeight-12))+'px';}
  function close(focus=false){opened=false;panel.hidePopover?.();panel.classList.remove('is-open');trigger?.setAttribute('aria-expanded','false');if(focus&&trigger?.isConnected)trigger.focus({preventScroll:true});}
  function open(button,keyboard=false){if(opened&&trigger===button){close();return;}close();trigger=button;trigger.setAttribute('aria-controls',panel.id);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','true');opened=true;panel.classList.add('is-open');panel.showPopover?.();position();if(keyboard)navigation.querySelector('a,input')?.focus({preventScroll:true});}
  document.querySelectorAll(selector).forEach(button=>{button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',panel.id);button.setAttribute('aria-expanded','false');});
  document.addEventListener('click',event=>{const button=event.target.closest(selector);if(!button)return;event.preventDefault();event.stopImmediatePropagation();open(button,event.detail===0||document.documentElement.dataset.input==='keyboard');},true);
  document.addEventListener('change',event=>{if(event.target.matches('[data-theme-toggle]'))setTheme(event.target.checked?'dark':'light');});
  document.addEventListener('pointerdown',event=>{if(opened&&!panel.contains(event.target)&&!event.target.closest(selector))close();});
  document.addEventListener('focusin',event=>{if(opened&&!panel.contains(event.target)&&!event.target.closest(selector))close();});
  document.addEventListener('keydown',event=>{
    const button=event.target.closest(selector);if(button&&event.key==='ArrowDown'){event.preventDefault();event.stopImmediatePropagation();open(button,true);return;}
    if(!opened)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close(true);return;}
    if(!panel.contains(event.target)||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    const targets=[...navigation.querySelectorAll('a,input')],index=targets.indexOf(document.activeElement);event.preventDefault();targets[event.key==='Home'?0:event.key==='End'?targets.length-1:(index+(event.key==='ArrowDown'?1:-1)+targets.length)%targets.length]?.focus({preventScroll:true});
  },true);
  panel.addEventListener('toggle',event=>{if(event.newState==='closed'){opened=false;panel.classList.remove('is-open');trigger?.setAttribute('aria-expanded','false');}});
  window.addEventListener('resize',()=>{if(opened)position();});
  window.addEventListener('storage',event=>{if(event.key===storageKey)setTheme(event.newValue);});
  document.querySelectorAll(avatarNodes).forEach(node=>paintAvatar(node));
  window.TriplanAccountMenu={open,close};
})();
