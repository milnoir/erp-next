/* Shared collection table services. Entity adapters supply their own table and data. */
(() => {
  const {t,tn}=window.CrmNextI18n;
  const loadedScripts=new Set();
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let exportGuardInstalled=false;
  // CRM Next table layouts are saved to the account (CrmNextTablePreferences), never to legacy _admin_prefs.
  const tablePrefKey=key=>key==='datatableZoom'||/^(?:next[A-Z][A-Za-z0-9]*|prototypeLeads)PageSize$/.test(key)||/^(?:next[A-Z][A-Za-z0-9]*Cols|prototypeLeadsCols(?:-[a-z0-9_]+)?)(?:__[A-Za-z0-9_-]+)?(?:Order|Widths|Sort|ColFilters|Pins|Schema)?$/.test(key);
  const savedPrefs=Object.fromEntries(Object.entries(window.CrmNextConfig?.prefs||{}).map(([key,value])=>[key,JSON.stringify(value)]));
  let prefsTimer=null,prefsSaving=null,prefsNoticed=false;
  async function saveTablePrefs({keepalive=false}={}){
    clearTimeout(prefsTimer);prefsTimer=null;
    if(prefsSaving){await prefsSaving;return saveTablePrefs({keepalive});}
    const config=window.CrmNextConfig||{},prefs=typeof userPrefs==='object'&&userPrefs?userPrefs:{},current={},patch={};
    for(const [key,value] of Object.entries(prefs))if(tablePrefKey(key))current[key]=JSON.stringify(value);
    for(const [key,value] of Object.entries(current))if(savedPrefs[key]!==value)patch[key]=prefs[key];
    for(const key of Object.keys(savedPrefs))if(!(key in current))patch[key]=null;
    if(!Object.keys(patch).length||!config.ajaxUrl||!config.nonce||!config.user?.id)return;
    const values={operation:'save',user_id:String(config.user.id),patch:JSON.stringify(patch)};
    prefsSaving=(async()=>{
      try{
        await window.CrmNextTransport.read('triplan_next_table_preferences',values,undefined,'POST',{keepalive});
        for(const key of Object.keys(patch))if(patch[key]===null)delete savedPrefs[key];else savedPrefs[key]=current[key];
        prefsNoticed=false;
      }catch{
        if(!prefsNoticed){prefsNoticed=true;document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Préférence du tableau non enregistrée. Elle reste active dans cet onglet.')}));}
      }finally{prefsSaving=null;}
    })();
    return prefsSaving;
  }
  const flushTablePrefs=()=>{if(prefsTimer)void saveTablePrefs({keepalive:true});};
  window.addEventListener('pagehide',flushTablePrefs);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushTablePrefs();});
  const selectionMotion=new WeakMap();
  function selection(bar,count){
    if(!bar)return;
    const wasHidden=bar.hidden;bar.hidden=!count;
    if(!count){selectionMotion.get(bar)?.cancel();selectionMotion.delete(bar);if(bar.contains(document.activeElement))bar.parentElement.querySelector('.data-block input[type="checkbox"],.data-block [tabindex]')?.focus({preventScroll:true});return;}
    if(wasHidden){selectionMotion.get(bar)?.cancel();const animation=window.CrmNextMotion?.animate(bar,[{opacity:0,transform:'translateY(7px) scale(.985)'},{opacity:1,transform:'none'}],{duration:180});if(animation)selectionMotion.set(bar,animation);}
  }
  function exportControls(dt,host){
    if(!dt._triplanExportDisabled||!host)return;
    host.querySelectorAll('.crm-table-export-toggle,.crm-table-export-format').forEach(button=>{button.disabled=true;button.setAttribute('aria-disabled','true');button.title=t('L’export sera raccordé dans une prochaine étape.');button.removeAttribute('popovertarget');});
    host.querySelectorAll('.crm-table-export-menu').forEach(menu=>{menu.hidePopover?.();menu.hidden=true;menu.inert=true;});
  }
  function capabilities(dt,options){
    dt._triplanExportDisabled=options.export===false;
    const exporter=window.CrmNextTableExport;
    if(exporter&&!exportGuardInstalled){
      const mount=exporter.mount,open=exporter.open;
      exporter.mount=(table,host)=>{const cleanup=mount(table,host);exportControls(table,host);return cleanup;};
      exporter.open=(table,...args)=>table._triplanExportDisabled?null:open(table,...args);
      exportGuardInstalled=true;
    }
    exportControls(dt,dt._triplanChrome?.toolbar||dt._triplanContainer);
  }
  function copyIds(host){
    if(host.dataset.copyIdsBound)return;host.dataset.copyIdsBound='1';
    host.addEventListener('click',async event=>{
      const button=event.target.closest('[data-copy-lead-id]');if(!button||!host.contains(button))return;
      event.preventDefault();event.stopImmediatePropagation();
      const status=button.parentElement.querySelector('[data-copy-lead-status]');
      try{await window.CrmNextCopy.write(button,button.dataset.copyLeadId);if(status)status.textContent=t('ID copié');}
      catch{if(status)status.textContent=t('Copie impossible');document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Copie impossible. Réessayez.')}));}
    },true);
  }
  function optionsControl(create,body,value,config,meta){
    let control=null,remembered=value,enter,closed=false;
    const mount=async()=>{
      body.replaceChildren();const loading=document.createElement('p');loading.setAttribute('role','status');loading.textContent=t('Chargement des options…');body.append(loading);
      try{
        const options=await config.options();if(closed)return;
        body.replaceChildren();const resolved={...config,options};
        control=create(body,remembered,resolved,{...meta,filterConfig:resolved});control.bindEnter?.(enter);
        window.CrmNextControls?.enhance(body);
      }catch(error){
        if(closed)return;body.replaceChildren();const message=document.createElement('p'),retry=document.createElement('button');
        message.setAttribute('role','alert');message.textContent=error.message||t('Options indisponibles.');
        retry.type='button';retry.className='button';retry.textContent=t('Réessayer');retry.onclick=mount;body.append(message,retry);
      }
    };
    mount();
    return {getValue:()=>control?control.getValue():remembered,clear(){remembered=null;control?.clear();},bindEnter(callback){enter=callback;control?.bindEnter?.(callback);},close(){closed=true;control?.close?.();}};
  }
  let dependencyTask;
  function tableDependencies(){return dependencyTask ||= loadTableDependencies().catch(error=>{dependencyTask=null;throw error;});}
  async function loadTableDependencies() {
    for(const path of ['vendor/date-range-presets.js','vendor/table-range-filters.js','vendor/datatables.js','vendor/table-core.js','vendor/export.js','vendor/table-chrome.js','vendor/table-framework.js']) {
      if(loadedScripts.has(path))continue;
      await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=window.CrmNextAssets?.url(path)||path;script.onload=()=>{loadedScripts.add(path);resolve();};script.onerror=()=>{script.remove();reject(new Error(t('Le tableau ne peut pas être chargé.')));};document.head.append(script);});
    }
    const createFilter=window.createAdminDatatableColumnFilterControl;let filterInstance=0;
    window.createAdminDatatableColumnFilterControl=(body,value,config,meta)=>{
      if(/status|payment/i.test(meta.columnKey))body.dataset.statusOptions=/statusLabel$/.test(meta.columnKey)?'edition':'lead';
      // Several collections and dialog editors coexist; labels must target their own checkbox.
      const unique={...meta,columnKey:'prototype-filter-'+(++filterInstance)+'-'+meta.columnKey};
      return typeof config?.options==='function'?optionsControl(createFilter,body,value,config,unique):createFilter(body,value,config,unique);
    };
    // Replace the production preference transport before mounting any table.
    updateUserPrefs = function() { try { sessionStorage.setItem('triplan-next-table-'+currentUser,JSON.stringify(userPrefs)); } catch { document.dispatchEvent(new CustomEvent('prototype:notice',{detail:t('Préférences du tableau conservées en mémoire seulement.')})); } clearTimeout(prefsTimer); prefsTimer=setTimeout(()=>{void saveTablePrefs();},400); return Promise.resolve(); };
    scheduleAdminUserPrefsSync = updateUserPrefs;
    window.logAdminDatatableDebug = () => {};
    window.CrmNextAlerts={notify:(_container,{message})=>document.dispatchEvent(new CustomEvent('prototype:notice',{detail:message}))};
  }
  // The shared table hides its empty row (styles.css): a wide table shows its empty message under the header
  // instead (#1158), the page's own (`empty`, the markup its cards show) or else the table's text: emptyTable, or
  // zeroRecords once a search or filter leaves nothing. A page that draws this overlay itself passes empty:false.
  function emptyMessage(dt,region,empty){
    dt.off?.('.prototypeEmpty');if(empty===false)return;
    let last='';
    const update=()=>{
      const element=dt._triplanTableElement,cell=element?.querySelector('tbody .dt-empty'),language=dt.settings?.()[0]?.oLanguage||{},text=cell?.textContent.trim()||'';
      let overlay=region.querySelector(':scope > .table-empty-state');
      // Before the first answer of a server table, the row says « Chargement... »: the page shows its skeleton.
      // After a failed one, the page shows the error: the table may not be empty.
      if(!text||text===language.sLoadingRecords||dt._triplanLastLoadFailed){overlay?.remove();last='';return;}
      const filtered=text!==language.sEmptyTable;
      const markup=typeof empty==='function'?empty():window.CrmNextRecords.empty({title:text,detail:filtered?t('Essayez un autre filtre ou une autre recherche.'):'',action:null,glyph:filtered?'magnifying-glass':'inbox'});
      if(!overlay){overlay=document.createElement('div');overlay.className='table-empty-state';region.append(overlay);last='';}
      if(markup!==last){overlay.innerHTML=markup;last=markup;}
      overlay.style.top=(element.tHead?.offsetHeight||42)+'px';
    };
    dt.on('draw.prototypeEmpty column-visibility.prototypeEmpty',update);
    dt.on('destroy.prototypeEmpty',()=>{dt.off?.('.prototypeEmpty');region.querySelector(':scope > .table-empty-state')?.remove();});
    update();
  }
  // Every table region gets its scrollbar and its empty message here; `empty` is described above.
  function mountTableScrollbar(dt,region,{empty}={}) {
    dt._triplanNextScrollbar?.destroy();emptyMessage(dt,region,empty);
    const element=dt._triplanTableElement, scroll=window.getAdminDatatableScrollCell(element);
    // Every entity must give the table a bounded flex host. Without it, a long
    // table pushes this scrollbar below the clipped collection viewport.
    const host=[...region.children].find(node=>node.contains(element));
    host?.classList.add('collection-table-host');
    const bar=document.createElement('div'), spacer=document.createElement('div');
    bar.className='table-scrollbar';bar.tabIndex=0;bar.setAttribute('role','region');bar.setAttribute('aria-label',t('Défilement horizontal des colonnes'));
    bar.append(spacer);region.append(bar);
    scroll.classList.add('table-scroll-owner');
    let frame=null,disposed=false,heads=[],lastScroll=scroll.scrollLeft,lastBar=0;
    const events=new AbortController();
    const setStyle=(node,key,value)=>{if(node.style[key]!==value)node.style[key]=value;};
    const update=()=>{
      frame=null;if(disposed)return;
      const width=scroll.clientWidth;if(!width)return;
      let left=0,right=0;
      for(const cell of heads){
        if(cell.dataset.columnPin==='right')right+=cell.offsetWidth;
        else if(cell.dataset.columnPin==='left'||(cell.matches('.dt-select-col')&&!cell.dataset.columnPin))left+=cell.offsetWidth;
      }
      const range=scroll.scrollWidth-width,middle=Math.max(0,width-left-right),position=scroll.scrollLeft;
      // Read geometry once, then write. Reading bar.clientWidth after changing margins
      // forced another layout on every resize/pin update (and while carrying columns).
      setStyle(bar,'marginLeft',left+'px');setStyle(bar,'marginRight',right+'px');
      const hidden=range<=1||middle<=0;if(bar.hidden!==hidden)bar.hidden=hidden;
      setStyle(spacer,'width',Math.max(0,middle+range)+'px');
      lastScroll=position;lastBar=position;
      bar.scrollLeft=position;
    };
    const schedule=()=>{if(!disposed&&frame===null)frame=requestAnimationFrame(update);};
    // Ignore the scroll event produced by our own mirrored write. A delayed echo
    // must not pull a newer native scroll position back to the previous frame.
    scroll.addEventListener('scroll',()=>{
      const position=scroll.scrollLeft;if(Math.abs(position-lastScroll)<=.5)return;
      lastScroll=position;lastBar=position;bar.scrollLeft=position;
    },{passive:true,signal:events.signal});
    bar.addEventListener('scroll',()=>{
      if(bar.hidden)return;
      const position=bar.scrollLeft;if(Math.abs(position-lastBar)<=.5)return;
      lastBar=position;lastScroll=position;scroll.scrollLeft=position;
    },{passive:true,signal:events.signal});
    bar.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();bar.scrollLeft=event.key==='Home'?0:event.key==='End'?bar.scrollWidth:bar.scrollLeft+(event.key==='ArrowRight'?1:-1)*(event.shiftKey?bar.clientWidth:80);
    },{signal:events.signal});
    const resize=new ResizeObserver(schedule);resize.observe(scroll);resize.observe(element);
    const observeHeaders=()=>{
      heads.forEach(cell=>resize.unobserve(cell));heads=[...element.querySelectorAll('thead th')];heads.forEach(cell=>resize.observe(cell));
    };
    observeHeaders();
    const mutations=new MutationObserver(records=>{if(records.some(record=>record.type==='childList'))observeHeaders();schedule();});
    // ResizeObserver covers actual width changes; drag transforms are deliberately
    // excluded so carrying a column does not remeasure every header on every frame.
    mutations.observe(element.tHead,{subtree:true,attributes:true,attributeFilter:['data-column-pin'],childList:true});
    const destroy=()=>{if(disposed)return;disposed=true;events.abort();resize.disconnect();mutations.disconnect();if(frame!==null)cancelAnimationFrame(frame);dt.off?.('.prototypeScroll');bar.remove();scroll.classList.remove('table-scroll-owner');host?.classList.remove('collection-table-host');};
    dt._triplanNextScrollbar={destroy};
    dt.on('draw.prototypeScroll column-visibility.prototypeScroll',schedule);dt.on('destroy.prototypeScroll',destroy);schedule();
    return dt._triplanNextScrollbar;
  }
  // `tones` maps a status column key to its label tone; Leads status and payment use the lead palette.
  function filters(openModal,dt,{tones={}}={}){
      const leadTone=value=>window.CrmNextHooks.get('tone')?.(value),toneOf={status:leadTone,payment:leadTone,...tones};
      const controls=new Map(),inlineDates=new Map(),body=document.createElement('div');body.className='list-filter-sheet';
      let draft=structuredClone(dt._triplanColFilters||{});
      body.innerHTML='<label class="filter-find"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" aria-label="'+esc(t('Rechercher un filtre'))+'" placeholder="'+esc(t('Rechercher un filtre…'))+'"></label><div class="filter-workbench"><nav class="filter-categories" aria-label="'+esc(t('Champs à filtrer'))+'"></nav><div class="filter-editor"></div></div><footer class="filter-footer"><span class="filter-summary" role="status"></span><div><button class="button" type="button" data-filter-reset>'+esc(t('Tout effacer'))+'</button><button class="button primary" type="button" data-filter-apply>'+esc(t('Appliquer'))+'</button></div></footer>';
      const nav=body.querySelector('nav'),editor=body.querySelector('.filter-editor'),entries=[];
      const columns=window.getAdminDatatableColumnsMeta(dt).filter(meta=>meta.filterable===true&&window.getAdminDatatableColumnTitle(meta));
      const readDraft=()=>controls.forEach((control,key)=>{const value=control.getValue();if(value)draft[key]=value;else delete draft[key];});
      const refresh=()=>{readDraft();const count=Object.keys(draft).length;body.querySelector('.filter-summary').textContent=count?tn(count,'{count} filtre sélectionné','{count} filtres sélectionnés'):t('Aucun filtre');entries.forEach(({key,button})=>button.querySelector('.filter-active-dot').hidden=!window.isAdminDatatableColumnFilterActive(draft[key]));};
      const apply=()=>{readDraft();dt._triplanColFilters=draft;window.persistAdminDatatableColumnFiltersPrefs(dt);dt._triplanLocalReload(true);document.querySelector('#modal').close();};
      for(const meta of columns){
        const title=window.getAdminDatatableColumnTitle(meta),key=meta.columnKey,button=document.createElement('button'),panel=document.createElement('section');
        button.type='button';button.innerHTML=`<span>${esc(title)}</span><span class="filter-active-dot" hidden aria-label="${esc(t('Filtre actif'))}"></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i>`;button.setAttribute('aria-pressed','false');nav.append(button);
        panel.className='filter-field-panel';panel.hidden=true;panel.innerHTML=`<div class="filter-field-heading"><h3>${esc(title)}</h3><button type="button" class="text-button" aria-label="${esc(t('Effacer le filtre {title}',{title}))}">${esc(t('Effacer'))}</button></div><div class="filter-field-control"></div>`;editor.append(panel);entries.push({key,button,panel});
        button.onclick=async()=>{
          entries.forEach(entry=>{entry.panel.hidden=entry.button!==button;entry.button.setAttribute('aria-pressed',String(entry.button===button));});
          if(!controls.has(key)){
            const field=panel.querySelector('.filter-field-control'),config={...window.getAdminDatatableColumnFilterConfig(meta),label:title};
            const control=window.createAdminDatatableColumnFilterControl(field,draft[key],config,{...meta,columnKey:'sample-list-'+key});controls.set(key,control);
            control.bindEnter?.(config.type==='date-range'?refresh:apply);
            field.querySelectorAll('input,select').forEach(input=>{if(!input.getAttribute('aria-label')&&!input.labels?.length)input.setAttribute('aria-label',title);});
            window.CrmNextControls?.enhance(field);field.addEventListener('change',refresh);field.addEventListener('input',refresh);
          }
          await Promise.resolve();
          panel.querySelectorAll('.col-menu-filter-option').forEach(option=>{const label=option.querySelector('span');if(toneOf[key])label.className='status-cell '+toneOf[key](option.querySelector('input').value);});
          if(window.getAdminDatatableColumnFilterConfig(meta)?.type==='date-range'){
            const field=panel.querySelector('.filter-field-control'),input=field.querySelector('.crm-table-range-control > input');
            if(input&&!inlineDates.has(key)){
              field.classList.add('filter-inline-calendar');
              if(!field.dataset.inlineKeys){field.dataset.inlineKeys='1';field.addEventListener('keydown',event=>{if(event.key==='Escape'&&!document.querySelector(':popover-open')){event.preventDefault();event.stopImmediatePropagation();document.querySelector('#modal').close();}},true);}
              input.click();const picker=window.jQuery(input).data('daterangepicker');
              if(picker){const hide=picker.hide;picker.hide=function(){if(panel.isConnected&&document.querySelector('#modal').open)return;return hide.call(this);};inlineDates.set(key,picker);}
            }
            inlineDates.get(key)?.show();
          }
          refresh();
        };
        panel.querySelector('.text-button').onclick=()=>{controls.get(key)?.clear();inlineDates.delete(key);delete draft[key];button.click();};
      }
      const noMatch=document.createElement('p');noMatch.className='filter-no-match';noMatch.textContent=t('Aucun champ correspondant');noMatch.hidden=true;nav.append(noMatch);
      body.querySelector('input[type=search]').addEventListener('input',event=>{entries.forEach(entry=>entry.button.hidden=!entry.button.textContent.toLocaleLowerCase().includes(event.target.value.toLocaleLowerCase()));noMatch.hidden=entries.some(entry=>!entry.button.hidden);});
      body.querySelector('[data-filter-reset]').onclick=()=>{draft={};controls.forEach(control=>control.clear());inlineDates.clear();entries.find(entry=>!entry.panel.hidden)?.button.click();refresh();};
      body.querySelector('[data-filter-apply]').onclick=apply;
      openModal(body);document.querySelector('#modal').classList.add('filters-dialog');
      document.querySelector('#modal').addEventListener('close',()=>{controls.forEach(control=>control.close?.());document.querySelector('#modal').classList.remove('filters-dialog');},{once:true});
      (entries.find(entry=>draft[entry.key])||entries.find(entry=>entry.key==='status')||entries[0])?.button.click();

      }
  function zoom(dt,value){dt._triplanZoom=value;dt._triplanTableElement.style.setProperty('--crm-table-scale',value/100);dt.columns.adjust();window.scheduleAdminDatatableInteractionRefresh(dt);}
  function toolbar(chrome){
    const filter=chrome.filterButton||chrome.toolbar.querySelector('.crm-table-filter-toggle');
    filter.classList.add('collection-filter-button');filter.setAttribute('aria-label',t('Filtres personnalisés'));filter.title=t('Filtres personnalisés');
    chrome.toolbar.querySelector('.crm-table-settings-toggle')?.setAttribute('title',t('Configurer le tableau'));
    // One frame later: the page first adds its own listener to the button, found in the table's toolbar.
    requestAnimationFrame(()=>{const host=chrome.toolbar.closest('.collection-toolbar');if(host)fitToolbar(host);});
  }
  // Values are Elements, host-relative selectors, or arrays of either. Move the
  // original controls so listeners, focus, popovers and form state are retained.
  function arrangeToolbar(host,{expand,tools,quick,trash,extras}={}){
    if(!host)return;
    const nodes=value=>(Array.isArray(value)?value:[value]).flatMap(item=>typeof item==='string'?[...host.querySelectorAll(item)]:item?[item]:[]);
    const slots={expand:nodes(expand),tools:nodes(tools),quick:nodes(quick),trash:nodes(trash),extras:nodes(extras)};
    let left=host.querySelector(':scope > .collection-toolbar-start'),right=host.querySelector(':scope > .collection-toolbar-end');
    const group=name=>{const node=document.createElement('div');node.className='collection-toolbar-'+name;return node;};
    if(!left){left=group('start');right=group('end');host.append(left,right);}
    host.classList.add('collection-toolbar');
    const slot=(group,name,items)=>{let target=host.querySelector('.collection-toolbar-'+name);if(!target){target=document.createElement('div');target.className='collection-toolbar-'+name;group.append(target);}for(const item of items)if(item.parentElement!==target)target.append(item);return target;};
    // Left: pipeline/quick filters | trash. Right: filters, table configuration, view/create buttons | fullscreen.
    slot(left,'quick',slots.quick);slot(left,'trash',slots.trash);
    const filters=slots.tools.filter(item=>item.classList.contains('list-filter-button'));
    slot(right,'filter',filters);
    slot(moreTools(host,right),'tools',slots.tools.filter(item=>!filters.includes(item)));slot(right,'extras',slots.extras);slot(right,'expand',slots.expand);
    // A second call can fill a quick-filter host after its pipeline is loaded.
    // Keep the groups in their canonical keyboard order, without cloning nodes.
    for(const child of [...host.children])if(child!==left&&child!==right&&child.tagName==='DIV'&&!child.children.length&&!child.textContent.trim())child.remove();
    if(host.lastElementChild!==right||right.previousElementSibling!==left)host.append(left,right);
    keepOneRow(host);
    return {start:left,end:right};
  }
  // One row at any width (U80), so the table and the record always start level. What does not fit waits behind « … »:
  // the table tools first, then the page's own buttons. Then the quick filters shorten their labels if that is enough,
  // or keep them and scroll sideways.
  let toolbarSequence=0;
  function moreTools(host,right){
    let panel=host.querySelector('.collection-toolbar-more');if(panel)return panel;
    const button=document.createElement('button');
    panel=document.createElement('div');panel.className='collection-toolbar-more';panel.id='collection-toolbar-more-'+(++toolbarSequence);
    button.type='button';button.className='icon-button collection-toolbar-more-button';button.hidden=true;button.title=t('Autres outils');
    button.innerHTML='<i class="fa-solid fa-ellipsis" aria-hidden="true"></i>';
    for(const [name,value] of Object.entries({'aria-label':t('Autres outils'),'aria-expanded':'false','aria-controls':panel.id,popovertarget:panel.id}))button.setAttribute(name,value);
    panel.addEventListener('beforetoggle',event=>{
      if(event.target!==panel)return;
      button.setAttribute('aria-expanded',String(event.newState==='open'));if(event.newState!=='open')return;
      const rect=button.getBoundingClientRect();panel.style.top=rect.bottom+4+'px';panel.style.right=Math.max(8,document.documentElement.clientWidth-rect.right)+'px';
    });
    panel.addEventListener('toggle',event=>{if(event.target===panel&&event.newState==='closed')fitToolbar(host);});
    right.append(button,panel);
    return panel;
  }
  function fitToolbar(host){
    const part=name=>host.querySelector('.collection-toolbar-'+name),quick=part('quick'),panel=part('more'),button=part('more-button'),extras=part('extras');
    if(!panel||!host.isConnected||!host.clientWidth||panel.matches('[popover]:popover-open'))return;
    // « Filtres » stays visible when the other table tools wait behind « … », unless the page has its own filter button.
    const filter=panel.querySelector('.crm-table-filter-group');if(filter&&!part('filter').querySelector('.list-filter-button'))part('filter').append(filter);
    const focused=document.activeElement,shown=node=>[...node.querySelectorAll('button,a,input,select')].some(item=>item.getClientRects().length);
    const collapse=(tools,own)=>{
      button.hidden=!tools&&!own;
      if(button.hidden)panel.removeAttribute('popover');else if(!panel.hasAttribute('popover'))panel.setAttribute('popover','auto');
      if(own)panel.append(extras);else if(extras.parentElement===panel)panel.after(extras);
    };
    const fits=()=>quick.scrollWidth<=quick.clientWidth+1&&host.scrollWidth<=host.clientWidth+1;
    collapse(false,false);quick.classList.remove('is-tight');
    if(!fits()){
      const tools=shown(panel),own=shown(extras);
      if(tools)collapse(true,false);
      if(own&&!fits())collapse(tools,true);
      if(!fits()){quick.classList.add('is-tight');if(!fits())quick.classList.remove('is-tight');}
    }
    fadeQuick(quick);
    if(focused!==document.activeElement&&host.contains(focused))focused.focus({preventScroll:true});
  }
  // A faded edge says that more filters are on that side.
  function fadeQuick(quick){
    quick.classList.toggle('has-before',quick.scrollLeft>1);
    quick.classList.toggle('has-after',quick.scrollLeft<quick.scrollWidth-quick.clientWidth-1);
  }
  const fittedToolbars=new WeakMap();
  function keepOneRow(host){
    if(typeof ResizeObserver==='undefined')return;
    let observer=fittedToolbars.get(host);
    if(!observer){
      let frame=0;const observed=new Set();
      const resize=new ResizeObserver(()=>{frame||=requestAnimationFrame(()=>{frame=0;fitToolbar(host);});});
      observer={watch:()=>{const nodes=new Set([host,...host.querySelectorAll('.collection-toolbar-end,.collection-toolbar-quick,.collection-toolbar-quick > *')]);
        for(const node of observed)if(!nodes.has(node)){resize.unobserve(node);observed.delete(node);}
        for(const node of nodes)if(!observed.has(node)){resize.observe(node);observed.add(node);}
      }};
      fittedToolbars.set(host,observer);
      const quick=host.querySelector('.collection-toolbar-quick');
      quick.addEventListener('scroll',()=>fadeQuick(quick),{passive:true});
      quick.addEventListener('wheel',event=>{
        const before=quick.scrollLeft;if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
        quick.scrollLeft+=event.deltaY;if(quick.scrollLeft!==before)event.preventDefault();
      },{passive:false});
    }
    observer.watch();
  }
  // Phone lists scroll as one page under the dock (#1053) with the pager at its end: a new page starts at the top.
  function pageTop(event){const page=event.target.closest('.collection-page');if(page&&window.matchMedia?.('(max-width:767px)').matches)page.scrollTop=0;}
  document.addEventListener('click',event=>{if(event.target.closest?.('.crm-table-pager button,[data-list-page]'))pageTop(event);});
  document.addEventListener('change',event=>{if(event.target.closest?.('.crm-table-page-size:not(.crm-table-zoom-setting),#list-page-size'))pageTop(event);});
  window.CrmNextCollectionTable={zoom,toolbar,arrangeToolbar,dependencies:tableDependencies,scrollbar:mountTableScrollbar,filters,capabilities,copyIds,optionsControl,selection};
})();
