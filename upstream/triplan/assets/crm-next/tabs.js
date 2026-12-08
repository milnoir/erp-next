/* Reorder the same open tabs with pointer drag or Alt + arrows; navigation keeps their order. */
(() => {
  const {t}=window.CrmNextI18n;
  const host=document.querySelector('#record-tabs');
  if(!host)return;
  let drag,suppressClick=false,selected,onSelect,overflow,menu,frame,scrollFrame,pop,centerPending=false,destroyed=false,known=new Set(),signature='';
  const removeListeners=[],mobile=matchMedia('(max-width:767px)');
  const listen=(target,type,callback,options)=>{target.addEventListener(type,callback,options);removeListeners.push(()=>target.removeEventListener(type,callback,options));};
  const tabs=()=>[...host.querySelectorAll('.record-tab')];
  const key=tab=>tab.dataset.tabId.includes(':')?tab.dataset.tabId:Number(tab.dataset.tabId);
  const chosen=()=>tabs().find(tab=>String(key(tab))===String(selected));
  const publish=()=>document.dispatchEvent(new CustomEvent('prototype:tabs-reorder',{detail:tabs().map(tab=>tab.dataset.tabId.includes(':')?tab.dataset.tabId:Number(tab.dataset.tabId))}));
  function stopMotion(clearCenter=false){
    if(scrollFrame!=null)cancelAnimationFrame(scrollFrame);scrollFrame=null;
    pop?.cancel();pop=null;if(clearCenter)centerPending=false;
  }
  function closeMenu(focus=false){
    if(menu?.matches(':popover-open'))menu.hidePopover();
    overflow?.setAttribute('aria-expanded','false');if(focus&&!overflow?.hidden)overflow?.focus({preventScroll:true});
  }
  function center(animate=false){
    const tab=chosen();if(!tab||!host.clientWidth||mobile.matches||drag)return;
    if(scrollFrame!=null)cancelAnimationFrame(scrollFrame);scrollFrame=null;
    const target=Math.max(0,Math.min(host.scrollWidth-host.clientWidth,tab.offsetLeft+(tab.offsetWidth-host.clientWidth)/2));
    const start=host.scrollLeft,delta=target-start;
    if(!animate||!window.PrototypeMotion?.enabled()||Math.abs(delta)<1){host.scrollLeft=target;centerPending=false;return;}
    centerPending=true;let started;
    const tick=time=>{
      if(started===undefined)started=time;
      const progress=Math.min(1,(time-started)/180);
      host.scrollLeft=start+delta*(1-Math.pow(1-progress,3));
      if(progress<1)scrollFrame=requestAnimationFrame(tick);else{scrollFrame=null;centerPending=false;}
    };
    scrollFrame=requestAnimationFrame(tick);
  }
  function measure(recenter=false){
    if(!overflow)return;
    overflow.hidden=mobile.matches||host.clientWidth===0||host.scrollWidth<=host.clientWidth+1;
    overflow.setAttribute('aria-label',t('Afficher les {count} fiches ouvertes',{count:tabs().length}));
    if(overflow.hidden)closeMenu();
    if(recenter)center();
  }
  function scheduleMeasure(){
    if(frame!=null)return;
    frame=requestAnimationFrame(()=>{frame=null;measure(true);});
  }
  function openMenu(){
    if(overflow?.hidden)return;
    if(menu?.matches(':popover-open')){closeMenu(true);return;}
    stopMotion(true);
    if(!menu){
      menu=document.createElement('div');menu.id='record-tabs-overflow';menu.className='record-actions-menu next-tabs-menu';menu.setAttribute('popover','auto');menu.setAttribute('role','menu');menu.setAttribute('aria-label',t('Fiches ouvertes'));document.body.append(menu);
      listen(menu,'toggle',()=>{if(!menu.matches(':popover-open'))overflow.setAttribute('aria-expanded','false');});
      listen(menu,'click',event=>{
        const button=event.target.closest('[data-tab-choice]');if(!button)return;
        const tab=tabs().find(tab=>String(key(tab))===button.dataset.tabChoice);if(!tab)return;
        const target=key(tab);closeMenu(true);
        Promise.resolve(onSelect?.(target)).then(()=>{if(!destroyed&&String(selected)===String(target))chosen()?.querySelector('[data-open-key],[data-lead]')?.focus({preventScroll:true});});
      });
      listen(menu,'keydown',event=>{
        if(event.key==='Escape'||event.key==='Tab'){if(event.key==='Escape')event.preventDefault();closeMenu(true);return;}
        if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
        event.preventDefault();const buttons=[...menu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
        buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length]?.focus();
      });
    }
    menu.replaceChildren(...tabs().map(tab=>{
      const button=document.createElement('button'),label=document.createElement('span'),caption=document.createElement('small'),check=document.createElement('i');
      const opener=tab.querySelector('[data-open-key],[data-lead]'),current=String(key(tab))===String(selected);
      button.type='button';button.tabIndex=-1;button.dataset.tabChoice=String(key(tab));button.setAttribute('role','menuitemradio');button.setAttribute('aria-checked',String(current));
      button.classList.toggle('is-current',current);button.classList.toggle('is-trash',tab.classList.contains('is-trash'));
      const icon=opener?.querySelector('i')?.cloneNode(true);if(icon)button.append(icon);
      label.className='next-tabs-menu-label';label.append(document.createTextNode(opener?.textContent.trim()||String(key(tab))));
      const parts=String(key(tab)).split(':');caption.textContent=(parts.length>1?t('Contact'):t('Lead'))+' · '+parts.at(-1)+(tab.classList.contains('is-trash')?' · '+t('Corbeille'):'');label.append(caption);
      check.className='fa-solid fa-check';check.setAttribute('aria-hidden','true');check.classList.add('next-tabs-menu-check');check.hidden=!current;
      button.append(label,check);return button;
    }));
    overflow.setAttribute('aria-expanded','true');menu.showPopover();
    const rect=overflow.getBoundingClientRect(),bounds=menu.getBoundingClientRect();
    menu.style.left=Math.max(8,Math.min(rect.right-bounds.width,innerWidth-bounds.width-8))+'px';
    menu.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-bounds.height-8))+'px';
    const focused=menu.querySelector('[aria-checked="true"]')||menu.querySelector('button');
    focused?.focus({preventScroll:true});focused?.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'instant'});
  }
  function sync(options={}){
    if(destroyed)return;
    if(frame!=null)cancelAnimationFrame(frame);frame=null;
    const changed=String(selected)!==String(options.selected),isNew=options.newKey!=null&&!known.has(String(options.newKey));selected=options.selected;onSelect=options.onSelect||onSelect;
    known=new Set(tabs().map(tab=>String(key(tab))));
    const nextSignature=JSON.stringify(tabs().map(tab=>[key(tab),tab.textContent,tab.classList.contains('is-trash')]));
    if(changed||signature!==nextSignature)closeMenu();signature=nextSignature;
    if(!overflow){
      const previous=host.parentElement?.querySelector('[data-action="previous"]');if(previous){
        overflow=document.createElement('button');overflow.type='button';overflow.className='icon-button next-tabs-overflow';overflow.hidden=true;overflow.title=t('Fiches ouvertes');overflow.setAttribute('aria-haspopup','menu');overflow.setAttribute('aria-controls','record-tabs-overflow');overflow.setAttribute('aria-expanded','false');overflow.innerHTML='<i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';previous.before(overflow);listen(overflow,'click',openMenu);
      }
    }
    measure();if(changed||centerPending||options.newKey!=null)center(true);
    if(isNew){
      const tab=tabs().find(tab=>String(key(tab))===String(options.newKey));
      if(tab&&!mobile.matches&&window.PrototypeMotion?.enabled()){pop?.cancel();pop=window.PrototypeMotion.animate(tab,[{opacity:0,transform:'translateY(4px) scale(.96)'},{opacity:1,transform:'none'}],{duration:180});}
    }
  }
  function cancel(commit=false){
    if(!drag)return;
    const state=drag;drag=null;
    state.ghost?.remove();state.tab.classList.remove('tab-lifted');document.body.classList.remove('dragging-tabs');
    if(!commit)state.order.forEach(tab=>host.append(tab));
    if(host.hasPointerCapture?.(state.pointerId))host.releasePointerCapture(state.pointerId);
    if(state.moved&&commit){suppressClick=true;publish();setTimeout(()=>suppressClick=false,0);}
  }
  listen(host,'pointerdown',event=>{
    stopMotion(true);
    const button=event.target.closest('[data-open-key],[data-lead]');if(!button||event.button!==0||drag)return;
    cancel();const tab=button.closest('.record-tab');
    drag={tab,button,pointerId:event.pointerId,start:event.clientX,y:event.clientY,order:tabs(),rect:tab.getBoundingClientRect(),moved:false};
  });
  listen(document,'pointermove',event=>{
    if(!drag||event.pointerId!==drag.pointerId)return;
    if(!drag.moved&&Math.hypot(event.clientX-drag.start,event.clientY-drag.y)<6)return;
    if(!drag.moved){
      host.setPointerCapture(event.pointerId);
      drag.moved=true;drag.ghost=drag.tab.cloneNode(true);drag.ghost.classList.add('tab-carry');drag.ghost.setAttribute('aria-hidden','true');drag.ghost.inert=true;
      Object.assign(drag.ghost.style,{width:drag.rect.width+'px',height:drag.rect.height+'px',left:drag.rect.left+'px',top:drag.rect.top+'px'});
      document.body.append(drag.ghost);drag.tab.classList.add('tab-lifted');document.body.classList.add('dragging-tabs');
    }
    event.preventDefault();drag.ghost.style.transform=`translate(${event.clientX-drag.start}px, ${event.clientY-drag.y}px) rotate(-1deg)`;
    const bounds=host.getBoundingClientRect();if(event.clientX<bounds.left+24)host.scrollLeft-=12;else if(event.clientX>bounds.right-24)host.scrollLeft+=12;
    const others=tabs().filter(tab=>tab!==drag.tab),next=others.find(tab=>{const rect=tab.getBoundingClientRect();return event.clientX<rect.left+rect.width/2;});
    if((next||null)===drag.tab.nextElementSibling)return;
    const before=new Map(others.map(tab=>[tab,tab.getBoundingClientRect().left]));host.insertBefore(drag.tab,next||null);
    others.forEach(tab=>{const delta=before.get(tab)-tab.getBoundingClientRect().left;if(delta)window.PrototypeMotion?.animate(tab,[{transform:`translateX(${delta}px)`},{transform:'none'}],{duration:160});});
  });
  listen(document,'pointerup',event=>{if(drag&&event.pointerId===drag.pointerId)cancel(true);});
  listen(host,'pointercancel',()=>cancel());
  listen(host,'lostpointercapture',()=>cancel());
  listen(host,'click',event=>{if(suppressClick){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
  listen(host,'keydown',event=>{
    if(event.key==='Escape'){cancel();return;}
    const tab=event.target.closest('.record-tab');if(!tab||!event.altKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();const list=tabs(),index=list.indexOf(tab),target=list[index+(event.key==='ArrowRight'?1:-1)];if(!target)return;
    const id=tab.dataset.tabId;host.insertBefore(tab,event.key==='ArrowRight'?target.nextSibling:target);publish();host.querySelector(`[data-tab-id="${id}"]`)?.querySelector("[data-open-key],[data-lead]")?.focus();
  });
  listen(window,'blur',()=>{cancel();stopMotion(true);closeMenu();});
  listen(window,'resize',()=>{cancel();stopMotion(true);closeMenu();scheduleMeasure();});
  listen(host,'wheel',()=>stopMotion(true),{passive:true});
  listen(document,'keydown',()=>{stopMotion();if(centerPending)center();});
  listen(document,'scroll',event=>{if(menu&&!menu.contains(event.target))closeMenu();},true);
  const observer=new ResizeObserver(scheduleMeasure);observer.observe(host);
  listen(mobile,'change',()=>{stopMotion(true);measure(true);});
  window.PrototypeTabs={sync,cancel:()=>{cancel();stopMotion();closeMenu();},destroy:()=>{destroyed=true;cancel();stopMotion(true);closeMenu();if(frame!=null)cancelAnimationFrame(frame);observer.disconnect();removeListeners.forEach(remove=>remove());overflow?.remove();menu?.remove();}};
})();
