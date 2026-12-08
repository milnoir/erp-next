/* Shared record presentation helpers: empty states, presence initials and anchored action menus. */
(() => {
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
  const initials=name=>name.split(' ').slice(0,2).map(part=>part[0]).join('');
  function empty({title=t('Aucun résultat'),detail=t('Essayez un autre filtre ou une autre recherche.'),action='clear-list-filters',label=t('Effacer les filtres'),glyph='magnifying-glass'}={}) {
    return `<div class="empty-state" role="status"><span class="empty-symbol">${icon(glyph)}</span><strong>${esc(title)}</strong>${detail?`<p>${esc(detail)}</p>`:''}${action?`<button class="button soft" data-action="${esc(action)}">${esc(label)}</button>`:''}</div>`;
  }
  function presence(owner) {
    return owner?`<span class="presence-initials" title="${esc(t('{name} — modification en cours',{name:owner}))}" aria-label="${esc(t('{name} — modification en cours',{name:owner}))}">${esc(initials(owner))}</span>`:'';
  }
  let menu,anchor,choose;const focusable='button:not(:disabled),a[href]';
  function close(restore=false){if(!menu)return;menu.hidePopover();anchor?.setAttribute('aria-expanded','false');if(restore&&anchor?.isConnected)anchor.focus();}
  function position(){
    if(!menu?.matches(':popover-open')||!anchor?.isConnected)return close();
    const rect=anchor.getBoundingClientRect(),bounds=menu.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(rect.right-bounds.width,innerWidth-bounds.width-8))+'px';
    menu.style.top=Math.max(8,rect.bottom+bounds.height+6>innerHeight?rect.top-bounds.height-6:rect.bottom+6)+'px';
  }
  /** Anchored menu. Items: {action,label,icon|iconClass,disabled,href,submenu,current}; options: {label,heading}. */
  function openMenu(trigger,items,onChoose,options={}){
    if(!trigger)return;
    if(anchor===trigger&&menu?.matches(':popover-open'))return close(true);
    close();anchor=trigger;choose=onChoose;
    if(!menu){
      menu=document.createElement('div');menu.id='record-actions';menu.className='record-actions-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','menu');document.body.append(menu);
      menu.addEventListener('toggle',()=>{if(!menu.matches(':popover-open'))anchor?.setAttribute('aria-expanded','false');});
      menu.addEventListener('click',event=>{if(event.target.closest('a[href]')){close();return;}const button=event.target.closest('[data-menu-action]');if(!button||button.disabled)return;const callback=choose;close(true);callback(button.dataset.menuAction,anchor);});
      menu.addEventListener('keydown',event=>{
        const buttons=[...menu.querySelectorAll(focusable)],index=buttons.indexOf(document.activeElement);
        if(event.key==='Escape'){event.preventDefault();close(true);return;}
        if(event.key==='Tab'){close(true);return;}
        if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
        event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus();
      });
      window.addEventListener('resize',()=>close());document.addEventListener('scroll',event=>{if(!menu.contains(event.target))close();},true);
    }
    const symbol=item=>item.iconClass?`<i class="${esc(item.iconClass)}" aria-hidden="true"></i>`:icon(item.icon);
    menu.setAttribute('aria-label',options.label||t('Actions de la fiche'));
    menu.innerHTML=(options.heading?`<div class="record-actions-heading" role="presentation">${esc(options.heading)}</div>`:'')+items.map(item=>{
      const content=`${symbol(item)}<span>${esc(item.label)}</span>${item.submenu?icon('chevron-right'):''}`,current=item.current?' aria-current="page"':'';
      return item.href?`<a role="menuitem" tabindex="-1" href="${esc(item.href)}"${current}>${content}</a>`:`<button role="menuitem" tabindex="-1" data-menu-action="${esc(item.action)}"${item.submenu?' aria-haspopup="menu"':''}${current} ${item.disabled?'disabled':''}>${content}</button>`;
    }).join('');
    trigger.setAttribute('aria-controls',menu.id);trigger.setAttribute('aria-haspopup','menu');trigger.setAttribute('aria-expanded','true');menu.showPopover();position();
    menu.querySelector(focusable)?.focus({preventScroll:true});
  }
  window.PrototypeRecords={empty,presence,openMenu,closeMenu:close};
})();
