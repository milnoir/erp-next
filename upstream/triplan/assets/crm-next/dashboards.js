/* Real analytics on the approved, configurable dashboard canvas. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const root=document.querySelector('#dashboards-page'),D=window.CrmNextHooks.get('dashboardData')||window.CrmNextDashboardData,L=window.CrmNextDashboardLayout,C=window.CrmNextDashboardCharts,S=window.CrmNextSegments,M=window.CrmNextDashboardMotion;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<i class="fa-solid fa-${name}" aria-hidden="true"></i>`,clone=value=>JSON.parse(JSON.stringify(value));
  // The application's dashboards (CrmNextConfig.dashboards.pages): key, CRM page and label, in order.
  const pages=()=>window.CrmNextConfig.dashboards?.pages||[],entry=key=>pages().find(item=>item.key===key);
  const numeric=value=>value==null||value===''?'—':window.CrmNextI18n.number(Number(value),{maximumFractionDigits:1});
  const date=value=>window.CrmNextFormat?.date(value)||value;
  // A block's link to its detail page (definition.link: {page, label, title}), for those who may open that page.
  const link=item=>{const target=item.link,config=window.CrmNextConfig;return target&&config.allowedPages?.includes(target.page)?`<a class="dashboard-block-link" href="${esc((config.baseUrl||'')+target.page)}" title="${esc(target.title||target.label)}" aria-label="${esc(target.title||target.label)}"><span>${esc(target.label)}</span>${icon('arrow-right')}</a>`:'';};
  const pipelineRows=payload=>(payload.groups?.length?payload.groups:payload.rows||[]).map(group=>({...group,rows:group.rows||group.metrics||(payload.statuses||[]).map(status=>({status:status.key,label:status.label,value:group.counts?.[status.key]??0}))}));
  let api,page,context,definitions=[],layout=[],layouts={},savedLayouts={},device='desktop',filters={},canvas,headerObserver,disposeSegments,disposeEntrance,layoutFrame,epoch=0,editing=false,saving=false,prefsError='',prefsTask=Promise.resolve(),lastHeartbeat=0,active=false;
  const mobileViewport=matchMedia('(max-width: 767px)');
  const requests=new Map(),payloads=new Map(),headerCleanup=new Map(),headerWidths=new Map(),contentNodes=new Map(),expanded=new Set(),renderCleanup=new Map();
  // Block kinds the application renders itself (hook dashboardRenderers: {[kind]: {html(payload, helpers), bind?(content, {id, payload})}}).
  // html returns the block's markup; bind may attach listeners and return a cleanup, called before the next paint and when the page closes.
  const renderer=kind=>{const renderers=window.CrmNextHooks.get('dashboardRenderers');return kind&&renderers&&Object.hasOwn(renderers,kind)?renderers[kind]:null;};
  const release=id=>{const dispose=renderCleanup.get(id);renderCleanup.delete(id);if(typeof dispose==='function')dispose();};
  const def=id=>definitions.find(row=>row.id===id),filter=id=>({...context.defaults.filters[id],...filters[id]}),controls=id=>def(id)?.controls||[];
  const optionalRange=id=>context.defaults.filters[id]?.start==='',rangeText=values=>values.start?`${date(values.start)} — ${date(values.end)}`:'';
  const blank=(title,detail='')=>`<div class="dashboard-empty"><i class="fa-solid fa-chart-simple" aria-hidden="true"></i><strong>${esc(title)}</strong>${detail?`<span>${esc(detail)}</span>`:''}</div>`;
  const pageSkeleton=()=>`<div class="dashboard-page-skeleton" role="status" aria-label="${t('Chargement du tableau de bord')}"><div class="dashboard-toolbar page-toolbar" aria-hidden="true"><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div><div class="dashboard-scroll" aria-hidden="true"><div class="dashboard-grid">${Array.from({length:4},()=>'<div class="dashboard-block"><header><span class="skeleton-bar"></span></header><div class="dashboard-block-content"><div class="dashboard-content-skeleton"><div><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div><div><span class="skeleton-bar"></span><span class="skeleton-bar"></span></div></div></div></div>').join('')}</div></div></div>`;
  // Figures (#1780). A metric with `lead` starts a column with the big number, the next ones are its lines; `share` marks a
  // part of a whole, drawn as a bar with its detail under it. Without a hint the first metric leads and no bar is drawn.
  const columnsOf=items=>items.reduce((columns,item)=>{if(item.lead||!columns.length)columns.push([]);columns.at(-1).push(item);return columns;},[]);
  const tileSpan=group=>Math.min(2,columnsOf(group.metrics||[]).length||1),tileColumns=spans=>{const total=spans.reduce((sum,span)=>sum+span,0);return Math.min(4,total>4&&total%4?3:total);};
  const figureKey=(item,group)=>(group?.key||'')+'/'+item.key+'/'+(item.currency||'');
  const figureValues=payload=>new Map([...(payload?.groups||[]).flatMap(group=>(group.metrics||[]).map(item=>[figureKey(item,group),item.value])),...(payload?.metrics||[]).map(item=>[figureKey(item),item.value])]);
  // The unit stays smaller beside the number. An amount from 100 leaves out its cents: the exact one is its title and the
  // text a screen reader says. A missing value is a dash, never zero.
  function figure(item,from,order){
    const exact=C.format(item.value,item);if(exact==='—')return `<strong class="is-unknown">${exact}</strong>`;
    const value=Number(item.value),money=item.format==='money',whole=money&&(!value||Math.abs(value)>=100),decimals=money?(whole?0:2):Number(!Number.isInteger(Math.round(value*10)/10)),text=M.text(value,decimals),unit=item.format==='percent'?'%':money?item.currency||'':'';
    return `<strong${text.length+unit.length>10?' class="is-long"':''}${whole&&value?` title="${esc(exact)}"`:''}><span class="dashboard-figure" aria-hidden="true"><b data-final-value="${esc(text)}" data-count="${value}" data-from="${Number(from)||0}" data-decimals="${decimals}" data-order="${order}">${esc(text)}</b>${unit?`<small>${esc(unit)}</small>`:''}</span><span class="sr-only">${esc(exact)}</span></strong>`;
  }
  const barWidth=value=>Math.min(100,Math.max(0,Number(value)||0));
  const share=(item,from,order)=>`<div class="dashboard-share">${item.value==null?'':`<span class="dashboard-track" aria-hidden="true"><span data-share="${barWidth(item.value)}" data-from="${barWidth(from)}" data-order="${order}" style="transform:translateX(${barWidth(item.value)-100}%)"></span></span>`}${item.detail?`<small>${esc(item.detail)}</small>`:''}</div>`;
  const figures=(items,order,before,group,title)=>`<div class="dashboard-figures">${items.map((item,index)=>{const detail=item.detail&&!item.share?`<small>${esc(item.detail)}</small>`:'',label=item.label===title?'':`<span>${esc(item.label)}${index?detail:''}</span>`;return `<div class="dashboard-metric${index?' is-line':''}">${label}${figure(item,before.get(figureKey(item,group)),order)}${index?'':detail}</div>`;}).join('')}${items.filter(item=>item.share).map(item=>share(item,before.get(figureKey(item,group)),order)).join('')}</div>`;
  function tiles(groups,before){
    let order=0;
    return `<div class="dashboard-performance" data-tile-columns="${tileColumns(groups.map(tileSpan))}">${groups.map(group=>`<section${tileSpan(group)>1?' class="is-double"':''}><h3>${esc(group.title)}</h3><div class="dashboard-tile-columns">${columnsOf(group.metrics||[]).map(items=>figures(items,order++,before,group)).join('')}</div></section>`).join('')}</div>`;
  }
  function period(id){const f=filter(id),keys=controls(id);return keys.includes('range')?rangeText(f):keys.includes('year')?String(f.year):keys.includes('period')?`${context.today.slice(0,4)} / ${Number(context.today.slice(0,4))-1}`:'';}
  // While a block loads it keeps the height it had. The first time, definition.skeleton ({tiles: [columns of each tile], note})
  // gives it the shape of its tiles, so the figures arrive without moving the blocks below.
  function skeleton(id,height=0){
    const {kind,title,skeleton:shape}=def(id)||{},bar='<span class="skeleton-bar"></span>',held=height>0?` style="min-height:${height}px"`:'',open=name=>`<div class="${name}" role="status" aria-label="${esc(t('Chargement de {title}',{title}))}"${held}>`;
    if(shape?.tiles)return `${open('dashboard-tiles-skeleton')}<div class="dashboard-performance" data-tile-columns="${tileColumns(shape.tiles)}">${shape.tiles.map(columns=>`<section${columns>1?' class="is-double"':''}><h3>${bar}</h3><div class="dashboard-tile-columns">${`<div class="dashboard-figures">${bar.repeat(5)}</div>`.repeat(columns)}</div></section>`).join('')}</div>${shape.note?`<p class="dashboard-data-note">${bar}</p>`:''}</div>`;
    return `${open('dashboard-content-skeleton')}${kind==='chart'?'<div class="dashboard-chart-loading">'+Array.from({length:5},()=>'<span></span>').join('')+'</div>':Array.from({length:kind==='metrics'?2:4},()=>'<div>'+bar+bar+'</div>').join('')}</div>`;
  }
  function content(id,payload,before=new Map()){
    let html='';const custom=renderer(payload.kind);
    if(custom)html=custom.html(payload,{id,title:def(id)?.title||'',esc,t,number:numeric,date,empty:blank})||blank(t('Aucune donnée sur cette période'));
    else if(payload.groups?.length&&payload.kind!=='pipeline')html=tiles(payload.groups,before);
    else if(payload.metrics?.length)html=`<div class="dashboard-metrics${payload.metrics.length>3?' dashboard-metrics-many':''}">${payload.metrics.map((item,index)=>figures([item],index,before,null,def(id)?.title)).join('')}</div>`;
    else if(payload.chart){const chart=payload.chart,values=chart.datasets?.flatMap(set=>set.data)||[],present=values.some(value=>value!=null)&&(!['pie','doughnut'].includes(chart.type)||values.some(value=>Number(value)>0));html=present?`<div class="dashboard-chart"><canvas role="img" aria-label="${esc(def(id).title)}" aria-describedby="dashboard-values-${id}"></canvas></div><div class="sr-only" id="dashboard-values-${id}"><table><caption>${esc(def(id).title)} · ${esc(period(id))}</caption><thead><tr><th scope="col">${t('Période')}</th>${chart.datasets.map(set=>`<th scope="col">${esc(set.label)}</th>`).join('')}</tr></thead><tbody>${chart.labels.map((label,index)=>`<tr><th scope="row">${esc(label)}</th>${chart.datasets.map(set=>`<td>${esc(C.format(set.data[index],chart))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:blank(t('Aucune donnée sur cette période'));}
    else if(payload.kind==='pipeline')html=`<div class="dashboard-pipelines">${pipelineRows(payload).map(group=>`<section><h3>${esc(group.title||group.label)}</h3>${group.rows.map(row=>`<div><span class="status-cell ${esc(row.status||'')}">${esc(row.label)}</span><strong>${esc(numeric(row.value??row.count))}</strong></div>`).join('')}</section>`).join('')}</div>`;
    else if(payload.kind==='upcoming'){const more=payload.more||[],open=expanded.has(id)&&more.length>0,f=filter(id);html=(payload.rows||[]).length||more.length?`<div class="dashboard-fill-list${open?' is-expanded':''}" id="dashboard-fill-${id}">${(open?(payload.rows||[]).concat(more):payload.rows||[]).map(row=>{const rate=Number(row.rate??row.fill_rate??0),tone=rate>=100?'full':rate>=80?'normal':rate>=50?'fair':'low';return `<div class="dashboard-fill-row"><div><a href="${esc(window.CrmNextConfig.baseUrl)}edition/?edition_id=${Number(row.id)}">${esc(row.title||row.trip)}</a><span>${esc(date(row.date))}</span></div><div class="dashboard-fill-progress"><span class="dashboard-track"><span class="fill-${tone}" style="width:${Math.min(100,Math.max(0,rate))}%"></span></span><span><strong>${esc(numeric(rate))} %</strong> · ${esc(row.occupied??row.filled??row.confirmed??0)} / ${esc(row.capacity??row.objective??0)}</span></div></div>`;}).join('')}</div>${more.length?`<button type="button" class="button dashboard-fill-more" data-dashboard-more="${id}" aria-controls="dashboard-fill-${id}" aria-expanded="${open}">${open?t('Voir moins'):esc(t('Voir plus ({count})',{count:more.length}))}</button>`:''}`:blank(f.start||f.destinations?.length?t('Aucune édition pour ces filtres'):t('Aucune édition à venir'));}
    else html=blank(t('Aucune donnée sur cette période'));
    return html+(payload.notices||[]).map(note=>`<p class="dashboard-data-note" role="note">${esc(typeof note==='string'?note:note.message)}</p>`).join('');
  }
  function paint(id,payload,{quiet=false}={}){
    const card=root.querySelector(`[data-dashboard-block="${id}"]`);if(!card)return;
    card.removeAttribute('aria-busy');
    if(quiet&&JSON.stringify(payloads.get(id))===JSON.stringify(payload))return;
    const scrolled=quiet?card.querySelector('.dashboard-fill-list')?.scrollTop||0:0;const before=quiet?undefined:figureValues(payloads.get(id));payloads.set(id,payload);C.clear(card);release(id);card.querySelector('.dashboard-block-content').innerHTML=content(id,payload,before);if(scrolled)card.querySelector('.dashboard-fill-list').scrollTop=scrolled;
    const bind=renderer(payload.kind)?.bind;if(bind)renderCleanup.set(id,bind(card.querySelector('.dashboard-block-content'),{id,payload}));
    const host=card.querySelector('.dashboard-chart');if(host){const f=filter(id);C.render(host,{...payload.chart,type:['line','bar'].includes(f.type)?f.type:payload.chart.type||'bar',animate:!quiet});}
    watchContent(card);if(!quiet)M.count(card);queueLayout();
  }
  async function loadBlock(id,{quiet=false}={}){
    requests.get(id)?.abort();const controller=new AbortController(),ticket=epoch;requests.set(id,controller);
    const card=root.querySelector(`[data-dashboard-block="${id}"]`);if(!card)return;
    if(!quiet){C.clear(card);release(id);card.setAttribute('aria-busy','true');const body=card.querySelector('.dashboard-block-content'),style=getComputedStyle(body),height=payloads.has(id)?body.clientHeight-parseFloat(style.paddingTop||0)-parseFloat(style.paddingBottom||0):0;body.innerHTML=skeleton(id,Math.floor(height));watchContent(card);queueLayout();}
    try{const result=await D.block(page,id,filter(id),{signal:controller.signal});if(ticket!==epoch||requests.get(id)!==controller||!active)return;paint(id,result,{quiet});}
    catch(error){if(error.name==='AbortError'||ticket!==epoch||requests.get(id)!==controller)return;card.removeAttribute('aria-busy');if(quiet&&payloads.has(id))return;release(id);card.querySelector('.dashboard-block-content').innerHTML=`<div class="dashboard-empty" role="alert"><strong>${t('Données indisponibles')}</strong><span>${esc(error.message)}</span><button class="button" data-dashboard-retry="${id}">${t('Réessayer')}</button></div>`;}
    finally{if(requests.get(id)===controller)requests.delete(id);if(card.isConnected)watchContent(card);queueLayout();const auto=root.querySelector('[data-dashboard-config=auto]');if(auto)auto.disabled=saving||loading();}
  }
  async function loadAll(quiet=false,ids=definitions.map(row=>row.id)){const ticket=epoch,pending=[...ids];await Promise.all(Array.from({length:3},async()=>{while(pending.length&&ticket===epoch&&active)await loadBlock(pending.shift(),{quiet});}));}
  const choice=(label,name,items,value,multiple=false,text=label)=>`<label class="field">${esc(text)}<select name="${name}" aria-label="${esc(label)}" ${multiple?'multiple':''}>${items.map(item=>{const key=item.value??item[0],text=item.label??item[1];return `<option value="${esc(key)}" ${(multiple?(value||[]).map(String).includes(String(key)):String(key)===String(value))?'selected':''}>${esc(text)}</option>`;}).join('')}</select></label>`;
  const fieldLabels={sex:t('Sexe'),destinations:t('Destinations'),granularity:t('Axe X'),year:t('Année'),period:t('Période'),axis:t('Axe X'),month:t('Mois'),quarter:t('Trimestre'),metric:t('Donnée')};
  // The filters shown for these values: a period adds its month, its quarter or its axis.
  const shown=(id,values=filter(id))=>controls(id).filter(key=>key!=='type'&&!(key==='month'&&values.period!=='month'||key==='quarter'&&values.period!=='quarter'||key==='axis'&&values.period!=='year'));
  function fields(id,inline=false,values=filter(id)){
    const keys=controls(id),items=[];
    if(keys.includes('range'))items.push(`<label class="${inline?'dashboard-header-date':'field dashboard-date-range'}">${inline?'':t('Période')}<span><i class="fa-solid fa-calendar" aria-hidden="true"></i><input readonly name="range" aria-label="${esc(t('Période · {title}',{title:def(id).title}))}" value="${esc(rangeText(values))}"${optionalRange(id)?` placeholder="${esc(t('Toutes les dates'))}"`:''}></span></label>${optionalRange(id)?`<button type="button" class="icon-button dashboard-range-clear" data-dashboard-range-clear aria-label="${esc(t('Effacer les dates'))}" title="${esc(t('Effacer les dates'))}"${values.start?'':' hidden'}>${icon('xmark')}</button>`:''}`);
    for(const key of shown(id,values)){
      if(key==='range')continue;
      const options=key==='destinations'?context.destinations:key==='year'?context.years.map(year=>[year,year]):def(id).options?.[key]||[];
      const entries=Array.isArray(options)?options:Object.entries(options);
      if(key==='audience'||key==='date_basis'||key==='metric'&&!keys.includes('period'))items.push(S.html(key==='audience'?t('Population'):key==='metric'?t('Calcul'):t('Date de référence'),entries.map(item=>[String(item.value??item[0]),item.label??item[1]]),String(values[key]),{name:key}));
      else if(entries.length)items.push(choice(fieldLabels[key]||key,key,entries,values[key],key==='destinations',inline&&key==='destinations'?'':undefined));
    }
    return items.join('');
  }
  function mountFields(host,id,values,change){
    const input=host.querySelector('[name="range"]'),dialog=host.closest('dialog');let picker,calendar;
    if(input&&window.jQuery?.fn.daterangepicker){
      if(dialog){calendar=document.createElement('div');calendar.className='filter-inline-calendar';calendar.id='dashboard-filter-calendar';input.closest('label').after(calendar);dialog.classList.add('dashboard-filter-dialog');}
      const min=def(id).options?.range?.min;window.jQuery(input).daterangepicker({...(values.start?{startDate:values.start,endDate:values.end}:{}),...(min?{minDate:min}:{}),autoApply:true,autoUpdateInput:false,showDropdowns:true,opens:'left',...(calendar?{parentEl:'#dashboard-filter-calendar'}:{}),locale:{format:'YYYY-MM-DD',firstDay:1,daysOfWeek:[t('Di',null,'jour'),t('Lu',null,'jour'),t('Ma',null,'jour'),t('Me',null,'jour'),t('Je',null,'jour'),t('Ve',null,'jour'),t('Sa',null,'jour')],monthNames:[t('Janvier'),t('Février'),t('Mars'),t('Avril'),t('Mai'),t('Juin'),t('Juillet'),t('Août'),t('Septembre'),t('Octobre'),t('Novembre'),t('Décembre')]}},(start,end)=>change({start:start.format('YYYY-MM-DD'),end:end.format('YYYY-MM-DD')}));picker=window.jQuery(input).data('daterangepicker');
      if(calendar){const hide=picker.hide;picker.hide=function(){if(dialog.open&&host.isConnected)return;return hide.call(this);};window.jQuery(input).on('apply.daterangepicker.dashboard',()=>{if(!picker.endDate)return;input.removeAttribute('aria-invalid');change({start:picker.startDate.format('YYYY-MM-DD'),end:picker.endDate.format('YYYY-MM-DD')});});picker.show();}
    }
    const clear=host.querySelector('[data-dashboard-range-clear]'),cleared=()=>{if(input)input.value='';clear.hidden=true;change({start:'',end:''});const next=host.querySelector('[name="range"]');next?.focus({preventScroll:true});if(next&&!dialog)window.jQuery?.(next).data('daterangepicker')?.hide();};clear?.addEventListener('click',cleared);
    window.CrmNextControls.enhance(host);const dispose=S.mount(host);
    const changed=event=>{const el=event.target;if(el.matches('select')&&controls(id).includes(el.name))change({[el.name]:el.multiple?[...el.selectedOptions].map(option=>Number(option.value)):['year','month','quarter'].includes(el.name)?Number(el.value):el.value});},segmented=event=>{if(event.detail.name)change({[event.detail.name]:event.detail.value});};
    host.addEventListener('change',changed);host.addEventListener('segmentchange',segmented);
    return()=>{clear?.removeEventListener('click',cleared);if(picker)window.jQuery(input).off('.dashboard');picker?.remove();calendar?.remove();dialog?.classList.remove('dashboard-filter-dialog');dispose();window.CrmNextControls.release(host);host.removeEventListener('change',changed);host.removeEventListener('segmentchange',segmented);};
  }
  // The width a block needs to hold its title, all its filters and its tools on one line. Measured once on a copy of the
  // header, with the drag handle and the button that clears the dates: neither « Configurer » nor a date moves the filters.
  function headerWidth(card){
    const id=card.dataset.dashboardBlock,key=shown(id).join()+mobileViewport.matches,known=headerWidths.get(id);if(known?.key===key)return known.width;
    const copy=card.querySelector('header').cloneNode(true),host=copy.querySelector('.dashboard-inline-filters');copy.classList.add('is-measured');copy.querySelector('[data-dashboard-filter]')?.remove();
    host.innerHTML=fields(id,true);[host,...copy.querySelectorAll('[data-drag-block],[data-dashboard-range-clear]')].forEach(node=>{node.hidden=false;});
    card.append(copy);const width=copy.offsetWidth;copy.remove();if(!width)return Infinity;headerWidths.set(id,{key,width});return width;
  }
  // Two states only (#1759): the filters on the title's line when everything fits there, else the filter button and its popup.
  function inlineHeader(card,force=false){const id=card.dataset.dashboardBlock,host=card.querySelector('.dashboard-inline-filters'),wide=shown(id).length>0&&card.clientWidth>0&&card.clientWidth>=headerWidth(card),button=card.querySelector('[data-dashboard-filter]'),opener=button&&document.activeElement===button;if(button){button.hidden=wide;button.disabled=editing||saving;}if(!force&&host.hidden===!wide)return;const active=host.contains(document.activeElement)?document.activeElement:null,choice=active?.closest('.choice-control')?.previousElementSibling,focused=choice?.matches('select')?choice.name:active?.name,state=window.CrmNextControls.capture?.(host)||[];headerCleanup.get(id)?.();headerCleanup.delete(id);host.innerHTML='';host.hidden=!wide;if(!wide){if(active)button?.focus({preventScroll:true});return;}host.innerHTML=fields(id,true);headerCleanup.set(id,mountFields(host,id,filter(id),patch=>updateFilter(id,patch)));host.querySelectorAll('button,input,select').forEach(node=>node.disabled=editing||saving);if(focused){const field=[...host.querySelectorAll('[name]')].find(node=>node.name===focused);(choice?field?.nextElementSibling?.querySelector('.dropdown-toggle')||field:field)?.focus({preventScroll:true});}else if(opener)host.querySelector('.dropdown-toggle,.crm-segments button')?.focus({preventScroll:true});window.CrmNextControls.restore?.(host,state);}
  function minimumRows(id){
    const card=root.querySelector(`[data-dashboard-block="${id}"]`);if(!card)return 6;inlineHeader(card);
    const header=card.querySelector('header'),body=card.querySelector('.dashboard-block-content'),style=getComputedStyle(body),chart=payloads.get(id)?.chart;
    let needed=header.offsetHeight+parseFloat(style.paddingTop||0)+parseFloat(style.paddingBottom||0)+2;
    for(const child of body.children){if(child.classList.contains('sr-only'))continue;const childStyle=getComputedStyle(child);let height=child.offsetHeight;
      if(child.classList.contains('dashboard-chart')){const labels=['pie','doughnut'].includes(chart?.type)?chart.labels:chart?.datasets?.map(set=>set.label)||[],legendRows=Math.ceil(labels.length/Math.max(1,Math.floor((card.clientWidth-32)/130)));height=Math.max(220,chart?.horizontal?(chart.labels.length*26+72):190+legendRows*20);child.style.setProperty('--dashboard-chart-min-height',height+'px');}
      needed+=height+parseFloat(childStyle.marginTop||0)+parseFloat(childStyle.marginBottom||0);
    }return Math.max(6,Math.ceil((needed+12)/36));
  }
  // What a block's content makes good use of, in pixels: [narrowest, widest, tallest]. Without a tallest, its own height is enough.
  function comfort(id,card){
    const payload=payloads.get(id),chart=payload?.chart,width=card.clientWidth,screen=root.querySelector('.dashboard-scroll').clientHeight*.6,between=(value,least,most)=>Math.max(least,Math.min(most,value));
    if(chart){const count=chart.labels?.length||0,chosen=filter(id).type,type=['line','bar'].includes(chosen)?chosen:chart.type;
      if(['pie','doughnut'].includes(type))return[300,520,Math.min(screen,width*.8+110)];
      if(chart.horizontal)return[360,820,count*64+130];
      return type==='line'?[between(count*22+90,440,900),Infinity,Math.min(screen,width*.55+110)]:[between(count*36+90,320,900),Math.max(520,count*110+90),Math.min(screen,width*.55+110)];}
    if(payload?.groups?.length){const columns=tileColumns(payload.groups.map(tileSpan));return[columns>3?960:columns*215,Infinity,0];}
    if(payload?.metrics?.length)return[Math.min(900,payload.metrics.length*130+32),payload.metrics.length*340+32,0];
    // A table wider than its block scrolls sideways: it asks for that much more.
    const hidden=Math.max(0,...[...card.querySelectorAll('.dashboard-block-content *')].filter(node=>node.scrollWidth>node.clientWidth&&['auto','scroll'].includes(getComputedStyle(node).overflowX)).map(node=>node.scrollWidth-node.clientWidth));
    return[Math.max(320,hidden&&width+hidden),renderer(payload?.kind)?Infinity:900,0];
  }
  // « Disposition automatique » (#1772): every width is tried on the real blocks, then the engine keeps the best bands.
  // Only this device's draft changes; « Enregistrer » and « Annuler » stay the boundary.
  function autoLayout(){
    const grid=root.querySelector('.dashboard-grid'),scroll=root.querySelector('.dashboard-scroll'),preferred=scroll.clientHeight*.4;canvas.cancel();
    const next=L.arrange(layout,grid.clientWidth||1200,(id,span)=>{
      const card=root.querySelector(`[data-dashboard-block="${id}"]`),{rows:height,cols}=layout.find(row=>row.id===id);if(!payloads.has(id)||card.hasAttribute('aria-busy'))return{rows:height,most:Infinity,cost:12*Math.abs(span-cols)}; // nothing to measure: keep its size
      card.style.gridColumn=`1 / span ${span}`;
      let rows=minimumRows(id);const width=card.clientWidth||1,[least,most,tallest]=comfort(id,card),chart=payloads.get(id)?.chart;
      if(chart&&!chart.horizontal&&!['pie','doughnut'].includes(chart.type))rows=Math.max(rows,Math.round((Math.min(preferred,width/4)+90)/36));
      const cost=(width<least?150*(least/width-1):0)+(width>most?span*rows*(1-most/width)/2:0)+(shown(id).length&&card.querySelector('.dashboard-inline-filters').hidden?3:0)+(card.querySelector('.dashboard-block-heading').offsetHeight>44?6:0);
      return{rows,most:Math.max(rows,tallest/36),cost};
    });
    canvas.apply();scroll.scrollTop=0;canvas.change(next);queueLayout();api.notice(t('Blocs adaptés à cet écran. Enregistrez pour garder cette disposition.'));
  }
  const loading=()=>!!root.querySelector('[data-dashboard-block][aria-busy]');
  function queueLayout(){cancelAnimationFrame(layoutFrame);layoutFrame=requestAnimationFrame(()=>{if(active)canvas?.apply();});}
  function watchContent(card){if(!headerObserver)return;const id=card.dataset.dashboardBlock;for(const node of contentNodes.get(id)||[])headerObserver.unobserve?.(node);const nodes=[...card.querySelector('.dashboard-block-content').children].filter(node=>!node.matches('.dashboard-chart,.sr-only'));contentNodes.set(id,nodes);nodes.forEach(node=>headerObserver.observe(node));}
  function readLayouts(preferences){return{desktop:L.normalize(preferences.layout,definitions),mobile:L.normalize(preferences.mobileLayout||context.defaults.mobileLayout,definitions.map(row=>({...row,cols:12})))};}
  function applyDevice(next){canvas?.cancel();device=next;layout=layouts[device];root.dataset.dashboardDevice=device;root.dataset.dashboardEditing=String(editing);const switcher=root.querySelector('.dashboard-device-switch');if(switcher)S.sync(switcher,device);canvas?.apply();queueLayout();}
  function noticePreferences(){const host=root.querySelector('[data-dashboard-preference-error]');if(!host)return;host.hidden=!prefsError;host.innerHTML=prefsError?`<span>${esc(prefsError)}</span><button class="button" data-dashboard-reconcile>${t('Vérifier la configuration')}</button>`:'';}
  function persist(patch){
    const ticket=epoch,targetPage=page;
    const task=prefsTask.catch(()=>{}).then(async()=>{if(ticket!==epoch)throw Error(t('La page a changé.'));if(prefsError)throw Error(prefsError);try{const result=await D.save(targetPage,patch,context.version);if(ticket===epoch){context.version=result.version;context.preferences=result.preferences;}return result;}catch(error){if(ticket===epoch){prefsError=error.message;noticePreferences();}throw error;}});prefsTask=task;return task;
  }
  function updateFilter(id,patch){
    if(editing||saving)return;filters[id]={...filter(id),...patch};
    const card=root.querySelector(`[data-dashboard-block="${id}"]`);card.querySelector('[data-dashboard-period]').textContent=period(id);const type=card.querySelector('.dashboard-chart-switch');if(type)S.sync(type,filters[id].type);
    inlineHeader(card,true);void persist({filters:{[id]:clone(filters[id])}}).catch(()=>{});void loadBlock(id);
  }
  function filterDialog(id){
    api.modal(t('Filtres · {title}',{title:def(id).title}),'<form class="dashboard-filter-form"><div class="field-grid"></div><div class="dialog-actions"><button type="button" class="button" data-dashboard-reset-filters>'+t('Réinitialiser')+'</button><button class="button primary">'+t('Appliquer')+'</button></div></form>');
    const form=document.querySelector('.dashboard-filter-form'),dialog=form.closest('dialog');let draft=filter(id),dispose;
    const setup=()=>{dispose?.();form.querySelector('.field-grid').innerHTML=fields(id,false,draft);dispose=mountFields(form,id,draft,patch=>{draft={...draft,...patch};if(patch.start){form.querySelector('[name="range"]').value=rangeText(patch);const clear=form.querySelector('[data-dashboard-range-clear]');if(clear)clear.hidden=false;}if(patch.period)setup();});};
    setup();dialog.addEventListener('close',()=>dispose?.(),{once:true});
    form.querySelector('[data-dashboard-reset-filters]').onclick=()=>{draft=clone(context.defaults.filters[id]);dialog.close();updateFilter(id,draft);};
    form.onsubmit=event=>{event.preventDefault();const input=form.querySelector('[name="range"]'),picker=input&&window.jQuery?.(input).data('daterangepicker');if(picker){if(!picker.endDate){input.setAttribute('aria-invalid','true');input.focus({preventScroll:true});api.notice(t('Choisissez une date de fin.'));return;}if(input.value)draft={...draft,start:picker.startDate.format('YYYY-MM-DD'),end:picker.endDate.format('YYYY-MM-DD')};}dialog.close();updateFilter(id,draft);};
  }
  function setEditing(value){editing=value;canvas.setEditing(value&&!saving);root.dataset.dashboardEditing=String(value);root.querySelector('.dashboard-mode-hint').hidden=!value;root.querySelector('.dashboard-device-switch').hidden=!value;root.querySelectorAll('.dashboard-device-switch button').forEach(button=>button.disabled=saving);root.querySelectorAll('[data-dashboard-config]').forEach(button=>{button.hidden=(button.dataset.dashboardConfig==='start')===value;button.disabled=saving||!!prefsError&&button.dataset.dashboardConfig==='save'||button.dataset.dashboardConfig==='auto'&&loading();});root.querySelectorAll('[data-dashboard-block]').forEach(card=>inlineHeader(card));root.querySelectorAll('[data-dashboard-route],.dashboard-inline-filters button,.dashboard-inline-filters input,.dashboard-inline-filters select,.dashboard-chart-switch button').forEach(button=>button.disabled=value||saving);if(!value)applyDevice(mobileViewport.matches?'mobile':'desktop');queueLayout();}
  function cleanup(){++epoch;expanded.clear();cancelAnimationFrame(layoutFrame);requests.forEach(controller=>controller.abort());requests.clear();payloads.clear();headerObserver?.disconnect();contentNodes.clear();disposeSegments?.();disposeEntrance?.();headerCleanup.forEach(dispose=>dispose());headerCleanup.clear();headerWidths.clear();[...renderCleanup.keys()].forEach(release);canvas?.destroy();C.clear(root);}
  function build(){
    const nav=pages().filter(item=>window.CrmNextConfig.allowedPages.includes(item.page)).map(item=>[item.key,item.label]);
    root.innerHTML=`<div class="dashboard-toolbar page-toolbar">${S.html(t('Tableaux de bord'),nav,page,{className:'dashboard-nav',attribute:'data-dashboard-route',controlled:true})}<div class="dashboard-config">${S.html(t('Disposition'),[['desktop',t('Ordinateur'),'desktop'],['mobile',t('Mobile'),'mobile-screen-button']],device,{name:'device',className:'dashboard-device-switch',controlled:true})}<button class="button" data-dashboard-config="start">${icon('sliders')}<span>${t('Configurer')}</span></button><button class="button" data-dashboard-config="auto" hidden aria-label="${t('Disposition automatique')}" title="${t('Adapter les blocs à cet écran et à leur contenu')}">${icon('wand-magic-sparkles')}<span>${t('Disposition automatique')}</span></button><button class="icon-button" data-dashboard-config="reset" hidden aria-label="${t('Disposition par défaut')}" title="${t('Disposition par défaut')}">${icon('rotate-left')}</button><button class="button" data-dashboard-config="cancel" hidden>${t('Annuler')}</button><button class="button primary" data-dashboard-config="save" hidden>${t('Enregistrer')}</button></div></div><div class="record-edit-state" data-dashboard-preference-error role="alert" hidden></div><div class="dashboard-mode-hint" hidden>${t('Glissez les blocs et leurs bords.')}<span>${t('Au clavier : flèches sur les poignées.')}</span></div><div class="dashboard-scroll"><div class="dashboard-grid"></div></div><span class="sr-only" role="status" aria-live="polite" id="dashboard-announcement"></span>`;
    const grid=root.querySelector('.dashboard-grid');
    grid.innerHTML=definitions.map(item=>`<article class="dashboard-block" data-dashboard-block="${item.id}" aria-labelledby="dashboard-title-${item.id}" aria-busy="true"><header><button class="icon-button dashboard-drag" data-drag-block hidden aria-label="${esc(t('Déplacer {title}',{title:item.title}))}" title="${t('Glisser · flèches pour déplacer')}">${icon('grip-vertical')}</button><div class="dashboard-block-heading"><h2 id="dashboard-title-${item.id}">${esc(item.title)}</h2><span data-dashboard-period>${esc(period(item.id))}</span></div><div class="dashboard-inline-filters" hidden></div><div class="dashboard-block-tools">${link(item)}${item.controls.includes('type')?S.html(t('Type de graphique'),[['line',t('Courbe'),'chart-line'],['bar',t('Histogramme'),'chart-column']],filter(item.id).type,{name:'type',className:'dashboard-chart-switch'}):''}${item.controls.some(key=>key!=='type')?`<button class="list-filter-button" data-dashboard-filter="${item.id}" aria-label="${esc(t('Filtres · {title}',{title:item.title}))}" title="${t('Filtres')}">${icon('filter')}</button>`:''}</div></header><div class="dashboard-block-content">${skeleton(item.id)}</div>${['n','e','s','w','se'].map(edge=>`<button class="dashboard-resize edge-${edge}" data-resize="${edge}" hidden aria-label="${esc({n:t('Redimensionner {title} · bord haut',{title:item.title}),e:t('Redimensionner {title} · bord droit',{title:item.title}),s:t('Redimensionner {title} · bord bas',{title:item.title}),w:t('Redimensionner {title} · bord gauche',{title:item.title}),se:t('Redimensionner {title} · bord inférieur droit',{title:item.title})}[edge])}" title="${t('Glisser · flèches au clavier')}"></button>`).join('')}</article>`).join('');
    canvas=L.mount(grid,{independent:true,minimumRows,getLayout:()=>layout,onChange:value=>{layout=value;layouts[device]=value;},announce:text=>root.querySelector('#dashboard-announcement').textContent=text});canvas.apply();setEditing(false);disposeSegments=S.mount(root);disposeEntrance=M.enter(grid);
    headerObserver=new ResizeObserver(entries=>{entries.forEach(({target})=>{if(target.matches('[data-dashboard-block]'))inlineHeader(target);});queueLayout();});grid.querySelectorAll('[data-dashboard-block]').forEach(card=>{headerObserver.observe(card);headerObserver.observe(card.querySelector('header'));watchContent(card);});
    // The first widths may have been read before the page's font arrived.
    const ticket=epoch;document.fonts?.ready.then(()=>{if(ticket!==epoch||!active)return;headerWidths.clear();grid.querySelectorAll('[data-dashboard-block]').forEach(card=>inlineHeader(card));queueLayout();});
  }
  async function activate(next){cleanup();page=next;active=true;root.hidden=false;root.setAttribute('aria-label',entry(page)?.label);root.innerHTML=pageSkeleton();const ticket=epoch;try{context=await D.context(page);if(ticket!==epoch)return;definitions=context.definitions;filters=clone(context.preferences.filters||context.defaults.filters);layouts=readLayouts(context.preferences);savedLayouts=clone(layouts);device=mobileViewport.matches?'mobile':'desktop';layout=layouts[device];prefsError='';prefsTask=Promise.resolve();build();void loadAll();}catch(error){if(ticket===epoch)root.innerHTML=`<div class="card dashboard-empty" role="alert"><strong>${t('Tableau de bord indisponible')}</strong><span>${esc(error.message)}</span><button class="button" data-dashboard-retry-page>${t('Réessayer')}</button></div>`;}}
  root.addEventListener('segmentchange',event=>{if(event.target.matches('.dashboard-device-switch')){if(editing&&!saving)applyDevice(event.detail.value);return;}if(!event.target.matches('.dashboard-chart-switch'))return;const card=event.target.closest('[data-dashboard-block]');if(card)updateFilter(card.dataset.dashboardBlock,{type:event.detail.value});});
  root.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;const action=button.dataset.dashboardConfig;
    if(button.closest('.dashboard-device-switch')){if(editing&&!saving)applyDevice(button.dataset.segmentValue);return;}
    if(button.dataset.dashboardRoute){if(!editing&&!saving)location.href=window.CrmNextConfig.baseUrl+entry(button.dataset.dashboardRoute)?.page;return;}
    if(button.hasAttribute('data-dashboard-retry-page')){void activate(page);return;}
    if(button.dataset.dashboardRetry){void loadBlock(button.dataset.dashboardRetry);return;}
    if(button.dataset.dashboardMore){const id=button.dataset.dashboardMore;if(!expanded.delete(id))expanded.add(id);if(payloads.has(id))paint(id,payloads.get(id));root.querySelector(`[data-dashboard-more="${id}"]`)?.focus({preventScroll:true});return;}
    if(button.dataset.dashboardFilter){filterDialog(button.dataset.dashboardFilter);return;}
    if(button.hasAttribute('data-dashboard-reconcile')){
      button.disabled=true;const ticket=epoch,targetPage=page;
      try{
        await prefsTask.catch(()=>{});const fresh=await D.context(targetPage);if(ticket!==epoch||!active)return;
        const previous=new Map(definitions.map(row=>[row.id,JSON.stringify(filter(row.id))]));
        context=fresh;filters=clone(fresh.preferences.filters||fresh.defaults.filters);savedLayouts=readLayouts(fresh.preferences);
        if(!editing){layouts=clone(savedLayouts);applyDevice(device);}
        const changed=[];for(const row of definitions){const card=root.querySelector(`[data-dashboard-block="${row.id}"]`);card.querySelector('[data-dashboard-period]').textContent=period(row.id);const type=card.querySelector('.dashboard-chart-switch');if(type)S.sync(type,filter(row.id).type);inlineHeader(card,true);if(previous.get(row.id)!==JSON.stringify(filter(row.id)))changed.push(row.id);}
        prefsError='';noticePreferences();setEditing(editing);api.notice(editing?t('Filtres relus. Votre disposition en cours est conservée.'):t('Configuration relue.'));void loadAll(false,changed);
      }catch(error){if(ticket===epoch){prefsError=error.message;noticePreferences();}}
      return;
    }
    if(action==='start'){setEditing(true);return;}
    if(action==='cancel'){canvas.cancel();layouts=clone(savedLayouts);setEditing(false);root.querySelector('[data-dashboard-config=start]').focus();return;}
    if(action==='auto'){autoLayout();return;}
    if(action==='reset'){canvas.cancel();layouts[device]=readLayouts(context.defaults)[device];applyDevice(device);return;}
    if(action==='save'&&!saving){canvas.cancel();saving=true;setEditing(true);button.textContent=t('Enregistrement…');try{await persist({layout:clone(layouts.desktop),mobileLayout:clone(layouts.mobile)});savedLayouts=clone(layouts);saving=false;setEditing(false);api.notice(t('Disposition enregistrée'));root.querySelector('[data-dashboard-config=start]').focus();}catch{saving=false;setEditing(true);}finally{button.textContent=t('Enregistrer');}}
  });
  mobileViewport.addEventListener?.('change',()=>{if(active&&!editing)applyDevice(mobileViewport.matches?'mobile':'desktop');});
  window.addEventListener('beforeunload',event=>{if(active&&(editing||saving)){event.preventDefault();event.returnValue='';}});
  window.CrmNextDashboards={mount:options=>{api=options;},activate,deactivate(){if(editing||saving)return false;active=false;cleanup();root.hidden=true;return true;},isEditing:()=>editing,heartbeat(){if(!active||editing||saving||document.hidden||requests.size||document.querySelector('dialog[open],.dropdown-menu.show')||Date.now()-lastHeartbeat<30000)return;lastHeartbeat=Date.now();return loadAll(true);}};
})();
