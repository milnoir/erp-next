/* Shared shell with authenticated search and dynamic staging navigation. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const $=selector=>document.querySelector(selector), app=$('#app');
  const mobile=matchMedia('(max-width:1000px)'), reduced=matchMedia('(prefers-reduced-motion:reduce)');
  const rail=$('#rail-menu'), results=$('#global-results'), search=$('#global-search');
  let currentPage=window.CrmNextConfig?.route?.page||'leads',currentPipeline='group',highlight,highlightKey;
  const preferences=window.CrmNextWorkspacePreferences;
  let collapsed=!!preferences?.get('navigation','minimized'), railTrigger, searchRows=[], chooseResult, resizeTimer;
  let searchProvider=null,searchVersion=0;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalize=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function closeRail() {rail.hidePopover?.();railTrigger?.setAttribute('aria-expanded','false');}
  function closeSearch() {searchVersion++;results.hidePopover?.();search.setAttribute('aria-expanded','false');results.removeAttribute('aria-busy');}
  // Submenus stay open from page to page (#1535), so the current page's link may be further down a long menu.
  function revealActive() {
    const nav=$('.expanded-nav'),link=nav.querySelector('.nav-selected');if(!link)return;
    const box=nav.getBoundingClientRect(),row=link.getBoundingClientRect();
    if(row.top<box.top||row.bottom>box.bottom)nav.scrollTop+=row.top-box.top-(box.height-row.height)/2;
  }
  function syncNav() {
    const compact=collapsed&&!mobile.matches, open=app.classList.contains('nav-open');
    app.classList.toggle('nav-collapsed',compact);
    $('.expanded-nav').hidden=compact;$('.rail-nav').hidden=!compact;syncActive();
    $('.nav-backdrop').hidden=!open;
    $('.main-shell').inert=mobile.matches&&open;
    document.querySelectorAll('[data-action="toggle-nav"][aria-controls]').forEach(button=>{
      const label=mobile.matches?(open?t('Fermer le menu'):t('Ouvrir le menu')):(compact?t('Développer le menu'):t('Réduire le menu'));
      button.setAttribute('aria-expanded',String(mobile.matches?open:!compact));button.setAttribute('aria-label',label);button.title=label;
    });
    revealActive();
  }
  function syncActive(page=currentPage,pipeline=currentPipeline){
    if(!window.document)return;
    currentPage=page;currentPipeline=pipeline;
    const nav=$('.expanded-nav'),dynamic=[...nav.querySelectorAll('[data-next-page]')].find(node=>node.dataset.nextPage===page&&(page!=='leads'||node.dataset.nextPipeline===pipeline));
    const leaf=dynamic||(page.startsWith('dashboard-')?nav.querySelector(`[data-dashboard="${page.slice(10)}"]`):page==='editions'?nav.querySelector('[data-preview-page="Éditions"]'):nav.querySelector(`[data-pipeline="${pipeline}"]`));
    nav.querySelectorAll('.nav-selected,[aria-current]').forEach(node=>{node.classList.remove('nav-selected');node.removeAttribute('aria-current');});
    if(!leaf)return;leaf.setAttribute('aria-current','page');let target=leaf,group=leaf.closest('details');
    while(group){if(!group.open)target=group.querySelector('summary');group=group.parentElement.closest('details');}
    const nextKey=target.tagName+':'+target.textContent.trim(),old=highlight?.isConnected?highlight.getBoundingClientRect():null;
    target.classList.add('nav-selected');if(highlightKey&&highlightKey!==nextKey&&document.documentElement.dataset.input!=='keyboard'&&!reduced.matches){const rect=target.getBoundingClientRect(),dy=old?Math.max(-12,Math.min(12,old.top-rect.top)):0;window.CrmNextMotion?.animate(target,[{opacity:.5,transform:`translateY(${dy}px) scale(.98)`},{opacity:1,transform:'none'}],{duration:180});}highlight=target;highlightKey=nextKey;
    const dynamicGroup=dynamic?[...nav.querySelectorAll(':scope > .nav-group')].findIndex(group=>group.contains(dynamic)):-1;
    document.querySelectorAll('[data-rail]').forEach(button=>button.classList.toggle('active',dynamic?Number(button.dataset.rail)===dynamicGroup:!page.startsWith('dashboard-')&&Number(button.dataset.rail)===(page==='editions'?1:0)));
    document.querySelectorAll('.rail-nav [data-next-page]').forEach(link=>{const active=link.dataset.nextPage===page&&(page!=='leads'||link.dataset.nextPipeline===pipeline);link.classList.toggle('active',active);if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
    $('[data-dashboard-rail]')?.classList.toggle('active',page.startsWith('dashboard-'));
  }
  $('.expanded-nav').addEventListener('toggle',()=>syncActive(),true);
  function toggleNav() {
    closeRail();closeSearch();
    if(mobile.matches) {
      app.classList.toggle('nav-open');syncNav();
      const dockToggle=$('.mobile-dock [data-action="toggle-nav"]');
      (app.classList.contains('nav-open')?$('.nav-toggle'):dockToggle?.getClientRects().length?dockToggle:$('.mobile-nav-toggle')).focus({preventScroll:true});
    } else {
      collapsed=!collapsed;syncNav();
      preferences?.set('navigation','minimized',collapsed);
    }
  }
  function positionPanel(panel,anchor,width) {
    const rect=anchor.getBoundingClientRect();
    panel.style.width=Math.min(width,innerWidth-16)+'px';
    panel.style.left=Math.max(8,Math.min(panel===rail?rect.right+16:rect.left,innerWidth-panel.offsetWidth-8))+'px';
    panel.style.top=Math.max(8,Math.min(panel===rail?rect.top:rect.bottom+8,innerHeight-panel.offsetHeight-8))+'px';
  }
  function openRail(button) {
    if(railTrigger===button&&rail.matches(':popover-open'))return closeRail();
    closeRail();railTrigger=button;
    const dynamic=!!document.querySelector('.expanded-nav [data-next-page]');
    const group=button.hasAttribute('data-dashboard-rail')?$('.dashboard-nav-group'):document.querySelectorAll(dynamic?'.expanded-nav > .nav-group':'.expanded-nav > .nav-group:not(.dashboard-nav-group)')[Number(button.dataset.rail)];
    if(!group)return;
    const source=group.querySelector(':scope > .nav-children'),content=source.cloneNode(true);
    // The panel is a copy: a submenu opened in it opens in the menu too, which remembers it.
    const originals=source.querySelectorAll('details');
    content.querySelectorAll('details').forEach((node,index)=>node.addEventListener('toggle',()=>{originals[index].open=node.open;}));
    content.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
    const heading=document.createElement('h2');heading.textContent=button.getAttribute('aria-label');
    rail.replaceChildren(heading,content);rail.setAttribute('aria-label',heading.textContent);
    rail.showPopover?.();button.setAttribute('aria-expanded','true');positionPanel(rail,button,248);
    if(document.documentElement.dataset.input==='keyboard')rail.querySelector('summary,button,a')?.focus();
  }
  rail.addEventListener('toggle',event=>{if(event.newState==='closed')railTrigger?.setAttribute('aria-expanded','false');});
  rail.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeRail();railTrigger?.focus();}});
  rail.addEventListener('click',event=>{if(event.target.closest('button,a'))closeRail();});
  document.addEventListener('click',event=>{const button=event.target.closest('[data-rail],[data-dashboard-rail]');if(button)openRail(button);});
  function renderSearch(matches){
    results.innerHTML=matches.length?matches.map(row=>`<button type="button" class="global-result" data-result="${row.id}"><span class="result-symbol"><i class="fa-solid fa-address-book" aria-hidden="true"></i></span><span><strong>${escape(row.name)}</strong><small>${escape([row.pipelineLabel,row.trip].filter(Boolean).join(' · '))}</small></span><span class="result-id">${row.id}</span></button>`).join(''):window.CrmNextRecords.empty({title:t('Aucun résultat'),detail:t('Aucun résultat ne correspond à cette recherche.'),action:'clear-global-search',label:t('Effacer la recherche')});
  }
  async function showSearch() {
    const query=search.value.trim(),version=++searchVersion;
    if(!query||search.disabled){closeSearch();return;}
    if(searchProvider){results.setAttribute('aria-busy','true');results.innerHTML=window.CrmNextRecords.empty({title:t('Recherche…'),detail:'',action:null,glyph:'magnifying-glass'});}
    else renderSearch(searchRows.filter(row=>normalize(`${row.name} ${row.id} ${row.trip} ${row.pipelineLabel}`).includes(normalize(query))).slice(0,8));
    results.showPopover?.();search.setAttribute('aria-expanded','true');positionPanel(results,$('.global-search'),460);
    if(!searchProvider)return;
    try{const response=await searchProvider(query);if(version!==searchVersion)return;renderSearch((Array.isArray(response)?response:response.rows||[]).slice(0,8));}
    catch(error){if(version!==searchVersion)return;results.innerHTML=window.CrmNextRecords.empty({title:t('Recherche indisponible'),detail:error.message,action:'retry-global-search',label:t('Réessayer'),glyph:'rotate-right'});}
    finally{if(version===searchVersion){results.removeAttribute('aria-busy');positionPanel(results,$('.global-search'),460);}}
  }
  search.addEventListener('input',showSearch);
  search.addEventListener('click',showSearch);
  search.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'){event.preventDefault();results.querySelector('button')?.focus();}
    if(event.key==='Enter'){event.preventDefault();results.querySelector('button')?.click();}
    if(event.key==='Escape'){event.preventDefault();closeSearch();search.blur();}
  });
  results.addEventListener('click',event=>{
    if(event.target.closest('[data-action="retry-global-search"]')){event.stopPropagation();showSearch();return;}
    if(event.target.closest('[data-action="clear-global-search"]')){event.stopPropagation();search.value='';closeSearch();search.focus();return;}
    const button=event.target.closest('[data-result]');if(!button)return;
    closeSearch();search.value='';chooseResult?.(Number(button.dataset.result));
  });
  results.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();closeSearch();search.focus();return;}
    if(!['ArrowDown','ArrowUp'].includes(event.key))return;
    event.preventDefault();const buttons=[...results.querySelectorAll('button')],index=buttons.indexOf(document.activeElement)+(event.key==='ArrowDown'?1:-1);
    if(index<0)search.focus();else buttons[Math.min(index,buttons.length-1)]?.focus();
  });
  document.addEventListener('pointerdown',event=>{if(!event.target.closest('.global-search,#global-results'))closeSearch();});
  document.addEventListener('focusin',event=>{if(!event.target.closest('.global-search,#global-results'))closeSearch();});
  document.addEventListener('keydown',event=>{
    document.documentElement.dataset.input='keyboard';
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){event.preventDefault();search.focus();}
    if(event.key==='Escape'&&app.classList.contains('nav-open')){event.preventDefault();toggleNav();}
    if(event.key==='Tab'&&app.classList.contains('nav-open')){
      const controls=[...$('#sidebar').querySelectorAll('a,button,summary')].filter(node=>node.getClientRects().length);
      if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1).focus();}
      else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0].focus();}
    }
  });
  document.addEventListener('pointerdown',()=>document.documentElement.dataset.input='pointer');
  const syncMotion=()=>document.documentElement.classList.toggle('reduce-motion',reduced.matches);
  reduced.addEventListener('change',syncMotion);syncMotion();
  mobile.addEventListener('change',()=>{app.classList.remove('nav-open');closeRail();syncNav();});
  window.addEventListener('resize',()=>{
    closeSearch();closeRail();
    document.documentElement.classList.add('layout-resizing');
    clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>document.documentElement.classList.remove('layout-resizing'),220);
  });
  window.CrmNextShell={syncActive,revealActive,toggleNav,closeRail,setSearchProvider(load,choose){searchProvider=load;chooseResult=choose;closeSearch();},bindSearch(rows,choose){searchRows=rows;if(!searchProvider)chooseResult=choose;}};
  syncNav();
})();
