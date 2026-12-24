/* Shared record presentation helpers: record headings, empty states, presence initials and anchored action menus. */
(() => {
  const {t}=window.CrmNextI18n;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
  const initials=name=>String(name||'').split(/\s+/).map(part=>part.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean).slice(0,2).join('').toUpperCase();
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
  /* The heading of every record (docs/DESIGN-CRM.md, « Record heading »): who it is, what to do, its figures.
     Texts are escaped here; `html` and `attrs` come ready. A part left out draws nothing.
     avatar {name|icon|iconClass|image, square} · name · after (html) · open {label, href|attrs} · kind · states [{label, tone}] ·
     line [text|{text|html, icon, tone}] · id (« N° … ») or code · edit, menu (html, beside the number) · between (html) · actions [button()|html] ·
     figures [{label, html, words, attrs}] · columns (narrow) · switches [{label, checked, disabled, attrs}] */
  const symbol=item=>item.iconClass?`<i class="${esc(item.iconClass)}" aria-hidden="true"></i>`:item.icon?icon(esc(item.icon)):'';
  const badge=({label,tone})=>`<span class="badge${tone===undefined?'':' status-cell '+esc(tone)}">${esc(label)}</span>`;
  function button({label,primary,code,out,href,attrs='',disabled,...item}){
    const mark=symbol(out?{icon:'arrow-up-right-from-square'}:item),text=`<span>${esc(label)}</span>`;
    const start=`class="button ${primary?'primary':'soft'}${code?' is-code':''}" ${attrs}${disabled?' disabled':''}`,body=out?text+mark:mark+text;
    return href?`<a href="${esc(href)}" ${start}>${body}</a>`:`<button type="button" ${start}>${body}</button>`;
  }
  function head({avatar={},name,after='',open,kind,states=[],line=[],id,code,edit='',menu='',between='',actions=[],figures=[],columns,switches=[]}){
    const value=code??id,known=value!=null&&value!=='';
    // The number stands beside the menu, or starts the grey line when the record is narrow: CSS shows one of the two.
    const number=known?`<span class="record-id"><span>${esc(code??t('N° {id}',{id}))}</span><button type="button" class="copy-id" data-record-copy-id="${esc(value)}" aria-label="${esc(t('Copier le numéro'))}" title="${esc(t('Copier le numéro'))}">${icon('copy')}</button></span>`:'';
    const facts=line.filter(Boolean).map(item=>typeof item==='object'?item:{text:item}).map(item=>`<span class="identity-fact${item.tone?' is-'+esc(item.tone):''}">${symbol(item)}<span>${item.html??esc(item.text)}</span></span>`).join(' ');
    const link=open?(open.href?`<a class="icon-button" href="${esc(open.href)}" target="_blank" rel="noopener noreferrer"`:`<button type="button" class="icon-button" ${open.attrs||''}`)+` aria-label="${esc(open.label)}" title="${esc(open.label)}">${icon('arrow-up-right-from-square')}</${open.href?'a':'button'}>`:'';
    const face=avatar.image?`<span class="avatar is-square"><img src="${esc(avatar.image)}" alt="" loading="lazy" decoding="async"></span>`:`<span class="avatar${avatar.square?' is-square':''}" aria-hidden="true">${avatar.icon||avatar.iconClass?symbol(avatar):esc(initials(avatar.name||name))}</span>`;
    const cells=figures.filter(Boolean).map(item=>`<div${item.words?' class="is-words"':''}${item.attrs?' '+item.attrs:''}><span>${esc(item.label)}</span>${item.html}</div>`);
    const toggles=switches.filter(Boolean).map(item=>`<label class="workspace-header-toggle"><span>${esc(item.label)}</span><input class="crm-toggle" type="checkbox" role="switch" aria-label="${esc(item.label)}" ${item.attrs||''}${item.checked?' checked':''}${item.disabled?' disabled':''}></label>`);
    const row=actions.filter(Boolean).map(item=>typeof item==='string'?item:button(item));
    return `<div class="identity-top">${face}<div class="identity-title"><div class="identity-name"><h2 id="record-name" tabindex="-1">${esc(name)}</h2>${after}${link}${kind?badge({label:kind}):''}${states.filter(Boolean).map(badge).join('')}</div>`+
      (facts||number?`<div class="subtitle identity-line${facts?'':' is-number'}">${[number,facts].filter(Boolean).join(' ')}</div>`:'')+`</div><div class="identity-actions">${edit}${number}${menu}</div></div>`+between+
      (row.length?`<div class="contact-actions">${row.join('')}</div>`:'')+
      (cells.length||toggles.length?`<div class="workspace-overview" data-resize-group>${cells.length?`<div class="identity-figures" data-figures="${Math.min(columns||cells.length,4)}">${cells.join('')}</div>`:''}${toggles.length?`<div class="workspace-header-toggles">${toggles.join('')}</div>`:''}</div>`:'');
  }
  const heads=new WeakMap();
  /** Draws an open record's heading again when it changed: « Autres actions » stays, and the focus where it was. */
  function paintHead(card,html){
    if(!card||heads.get(card)===html)return;
    const active=card.contains(document.activeElement)?document.activeElement:null,hook=active&&[...active.attributes].find(item=>item.name.startsWith('data-'));
    const twins=()=>hook?[...card.querySelectorAll('['+hook.name+']')].filter(node=>node.getAttribute(hook.name)===hook.value):[],place=twins().indexOf(active),more=card.querySelector('[data-context-header]');
    heads.set(card,html);card.innerHTML=html;if(more)card.querySelector('.identity-actions').append(more);
    if(active){const same=twins()[place];(same&&!same.disabled?same:card.querySelector('#record-name'))?.focus({preventScroll:true});}
  }
  window.CrmNextRecords={empty,presence,openMenu,closeMenu:close,head,paintHead};
})();
