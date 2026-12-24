/* Prototype presentation adapters over the CRM's existing choice and calendar engines. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  const mobile = matchMedia('(max-width: 767px)');
  const choices = new Map(), dates = new Map();
  const labelFor = input => input.getAttribute('aria-label') || input.closest('label')?.childNodes[0]?.textContent.trim() || (input.previousElementSibling?.tagName==='LABEL' ? input.previousElementSibling.textContent.trim() : '') || input.name || t('Choisir');
  const statusTone=value=>({'À venir':'new','En vente':'confirmed','Hors vente':'canceled','En cours':'pending','Terminée':'past_trip','Terminées':'past_trip','Brouillon':'unpaid','Brouillons':'unpaid','Annulée':'canceled','Annulées':'canceled','Corbeille':'canceled','À confirmer':'pending','Traité':'confirmed','Non traité':'new'}[value] || window.CrmNextHooks.get('tone')?.(value) || 'new');
  // The neutral tones, then the aliases Triplan's statuses use (#1301, styles.css).
  const tones=new Set(['grey','green','amber','red','blue','cyan','violet','orange','teal','new','pending','no_answer','confirmed','current_trip','past_trip','canceled','paid','unpaid','refunded','pending_validation','interested','client']);
  const optionTone=option=>option?.dataset.tone||(tones.has(option?.value)?option.value:statusTone(option?.textContent));
  const managedLookup=input=>input.hasAttribute('data-lookup-managed')||input.hasAttribute('data-reservation-lookup');
  const lookupBlocked=input=>input.dataset.lookupLoading==='true'||!!input.dataset.lookupError;
  const lookupDisabled=input=>input.hasAttribute('data-lookup-disabled')?input.dataset.lookupDisabled==='true':input.disabled;
  function lookupState(container,input,calendar=false){
    if(!container||!managedLookup(input))return;
    const loading=input.dataset.lookupLoading==='true',error=input.dataset.lookupError||'';
    container.dataset.lookupState=loading?'loading':error?'error':'ready';
    let status=container.querySelector(':scope > .lookup-state');
    if(!status){status=document.createElement('div');status.className='lookup-state';container.append(status);}
    status.hidden=!loading&&!error;
    const state=loading?'loading':error;
    if(status.dataset.state===state)return;status.dataset.state=state;status.replaceChildren();
    const message=document.createElement('span');message.setAttribute('role',loading?'status':'alert');message.textContent=loading?t('Chargement des options…'):error;
    if(loading){message.className='sr-only';status.append(message);if(!calendar){const skeleton=document.createElement('div');skeleton.className='lookup-skeleton';skeleton.setAttribute('aria-hidden','true');for(let i=0;i<5;i++){const row=document.createElement('span');row.className='skeleton-bar';skeleton.append(row);}status.append(skeleton);}}
    else if(error){const retry=document.createElement('button');retry.type='button';retry.className='button compact';retry.textContent=t('Réessayer');retry.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();const scope=container.closest('.crm-choice-menu,.daterangepicker,.lookup-native');(scope?.querySelector('input[type="search"]')||scope?.querySelector('.lookup-availability input'))?.focus({preventScroll:true});input.dispatchEvent(new CustomEvent('crm:lookup-retry',{bubbles:true,detail:{input}}));});status.append(message,retry);}
  }
  function availability(container,input){
    if(!input.hasAttribute('data-reservation-lookup'))return;
    let label=container.querySelector(':scope > .lookup-availability');
    if(!label){
      label=document.createElement('label');label.className='lookup-availability';
      const text=document.createElement('span');text.textContent=t('Inclure sans disponibilité');
      const toggle=document.createElement('input');toggle.type='checkbox';toggle.className='crm-toggle';toggle.setAttribute('role','switch');toggle.setAttribute('aria-label',t('Inclure sans disponibilité'));label.append(text,toggle);container.append(label);
      toggle.addEventListener('change',event=>{event.stopPropagation();input.dispatchEvent(new CustomEvent('crm:include-unavailable',{bubbles:true,detail:{value:toggle.checked,input}}));});
    }
    const toggle=label.querySelector('input');toggle.checked=input.dataset.includeUnavailable==='true';toggle.disabled=lookupDisabled(input);
  }
  function paintOptions(root){
    const rows=root.matches?.('.col-menu-filter-option')?[root]:root.querySelectorAll('.col-menu-filter-option');
    rows.forEach(row=>{if(row.closest('[data-status-options]'))row.querySelector('span')?.classList.add('status-cell',row.closest('[data-status-options]').dataset.statusOptions==='edition'&&row.querySelector('input').value==='En cours'?'current_trip':statusTone(row.querySelector('input').value));});
  }
  function choice(select) {
    if (choices.has(select) || select.hidden || select.dataset.enhanced==='1' || select.hasAttribute('data-skip-choice')) return;
    const statusOptions=select.hasAttribute('data-row-status') || /status|payment/.test(select.name) || ['status','sale'].includes(select.dataset.editionFilter);
    if(statusOptions)[...select.options].forEach(option=>option.dataset.tone ||= optionTone(option));
    const host = document.createElement('div'); host.className = 'choice-control';
    if(select.classList.contains('monthselect'))host.dataset.calendarPart='month';
    if(select.classList.contains('yearselect'))host.dataset.calendarPart='year';
    select.after(host);
    const signature=()=>JSON.stringify([select.disabled,select.multiple,select.dataset.lookupLoading,select.dataset.lookupError,select.dataset.includeUnavailable,[...select.options].map(x=>[x.value,x.textContent,x.selected,x.disabled,x.dataset.count,x.dataset.tone])]);
    let painted=signature();
    const options = () => ({
      label: labelFor(select), value: select.value, values: [...select.selectedOptions].map(x => x.value),
      multiple: select.multiple, floating: true, searchable: !statusOptions && (select.options.length > 5||select.hasAttribute('data-reservation-lookup')),
      placeholder: select.dataset.placeholder || labelFor(select), disabled: managedLookup(select)?lookupDisabled(select):select.disabled,
      items: [...select.options].map(x => ({value: x.value, label: x.textContent, disabled: x.disabled||lookupBlocked(select)})),
      onRender:decorate,
      onSelect: row => { select.value = row.value; changed(); },
      onChange: rows => { const selected = new Set(rows.map(x => x.value)); [...select.options].forEach(x => x.selected = selected.has(x.value)); changed(); }
    });
    function decorate(){
      const byValue=new Map([...select.options].map(option=>[option.value,option]));
      const trigger=host.querySelector('.dropdown-toggle'),selected=select.selectedOptions[0];
      if(trigger){trigger.disabled=managedLookup(select)?lookupDisabled(select):select.disabled;trigger.setAttribute('aria-disabled',String(trigger.disabled));if(statusOptions){trigger.classList.add('status-cell');for(const tone of tones)trigger.classList.toggle(tone,tone===optionTone(selected));}}
      if(statusOptions){select.classList.add('status-cell');for(const tone of tones)select.classList.toggle(tone,tone===optionTone(selected));}
      const search=host.querySelector('.search-li');
      if(search&&select.hasAttribute('data-reservation-lookup')){search.hidden=false;search.querySelector('.search-container')?.toggleAttribute('hidden',statusOptions);availability(search,select);}
      const list=host.querySelector('.crm-choice-options');if(list&&managedLookup(select)){list.inert=lookupBlocked(select);list.setAttribute('aria-busy',String(select.dataset.lookupLoading==='true'));lookupState(list.parentElement,select);}
      host.querySelectorAll('.crm-choice-item').forEach(row=>{const input=row.querySelector('input'),option=byValue.get(input?.value),label=row.querySelector('label');if(!option||!label)return;
        if(option.dataset.tone)label.querySelector('span')?.classList.add('status-cell',option.dataset.tone);
        if(option.dataset.count!==undefined){let count=label.querySelector('.crm-choice-count');if(!count){count=document.createElement('span');count.className='crm-choice-count';label.append(count);}count.textContent=option.dataset.count;}
      });
    }
    function changed() {
      painted=signature();
      select.dispatchEvent(new Event('input', {bubbles:true}));
      select.dispatchEvent(new Event('change', {bubbles:true}));decorate();
    }
    const control = {api:window.CrmNextReservationDropdown.create(host, options()), host, refresh() {
      const native = mobile.matches && !select.multiple;
      if(managedLookup(select)&&select.hasAttribute('data-lookup-disabled'))select.disabled=lookupDisabled(select)||(native&&lookupBlocked(select));
      select.classList.toggle('choice-native-hidden', !native);
      host.hidden = native;
      if(managedLookup(select)){
        let nativeScope=host.previousElementSibling?.classList.contains('lookup-native')?host.previousElementSibling:null;
        if(!nativeScope){nativeScope=document.createElement('div');nativeScope.className='lookup-native';host.before(nativeScope);}
        nativeScope.hidden=!native;availability(nativeScope,select);lookupState(nativeScope,select);control.nativeScope=nativeScope;
      }
      if(painted!==signature()) {
        painted=signature();
        control.api.update(options());
      }
      decorate();
    }};
    choices.set(select, control); select.addEventListener('change', () => control.refresh()); control.refresh();
  }
  function date(input) {
    if (dates.has(input)) {dates.get(input).refresh();return;}
    const button = document.createElement('button'); button.type = 'button'; button.className = 'date-trigger'; button.disabled=input.disabled;
    button.setAttribute('aria-label', labelFor(input)); button.setAttribute('aria-haspopup', 'dialog');
    input.classList.add('date-native'); input.after(button);
    const update = () => { button.disabled=input.disabled;button.innerHTML = `<span>${input.value ? input.value.split('-').reverse().join('/') : t('Choisir une date')}</span><i class="fa-solid fa-calendar-days" aria-hidden="true"></i>`; };
    update(); input.addEventListener('change', update);
    const $ = window.jQuery;
    let departures,available;
    function readDepartures(){departures=input.dataset.departures?JSON.parse(input.dataset.departures):null;const includeUnavailable=input.dataset.includeUnavailable==='true';available=departures?.filter(day=>!day.canceled&&!/cancel|annul/i.test(day.status||'')&&(includeUnavailable||day.isCurrent||day.onSale&&day.published!==false&&day.left>0))||[];}
    readDepartures();
    const options={isInvalidDate:day=>lookupBlocked(input)||(departures&&!available.some(item=>item.date===day.format('YYYY-MM-DD')))};
    $(button).daterangepicker({...options, parentEl:input.closest('dialog')||document.body, singleDatePicker:true, showDropdowns:true, autoApply:true, autoUpdateInput:false,
      startDate: input.value || available[0]?.date || window.moment(), opens:'right', drops:'auto',
      locale:{format:'YYYY-MM-DD', firstDay:1, applyLabel:t('Appliquer'), cancelLabel:t('Annuler'),
        daysOfWeek:[t('Di',null,'jour'),t('Lu',null,'jour'),t('Ma',null,'jour'),t('Me',null,'jour'),t('Je',null,'jour'),t('Ve',null,'jour'),t('Sa',null,'jour')], monthNames:[t('Janvier'),t('Février'),t('Mars'),t('Avril'),t('Mai'),t('Juin'),t('Juillet'),t('Août'),t('Septembre'),t('Octobre'),t('Novembre'),t('Décembre')]}
    });
    const picker = $(button).data('daterangepicker');picker.prototypeDepartures=departures||[];
    let paintedDates=JSON.stringify([input.dataset.departures,input.dataset.includeUnavailable]),wasBlocked=lookupBlocked(input),view='calendar',listSignature='',entryMotion,viewMotion,unmountSegments;
    function departureViews(node){
      if(!departures)return;
      let switcher=node.querySelector('.departure-view-switch'),list=node.querySelector('.departure-list');
      if(!switcher&&window.CrmNextUiSegments){
        node.insertAdjacentHTML('afterbegin',window.CrmNextUiSegments.html(t('Afficher les départs'),[['calendar',t('Calendrier'),'calendar-days'],['list',t('Liste'),'list']],view,{className:'departure-view-switch'}));
        switcher=node.querySelector('.departure-view-switch');unmountSegments=window.CrmNextUiSegments.mount(switcher);
        switcher.addEventListener('segmentchange',event=>{
          if(view===event.detail.value)return;view=event.detail.value;decorate();
          viewMotion?.cancel();const surface=view==='list'?list:node.querySelector('.drp-calendar.left');
          viewMotion=window.CrmNextMotion?.animate(surface,[{opacity:.6,transform:'translateY(5px) scale(.985)'},{opacity:1,transform:'none'}],{duration:180});
        });
      }
      if(!list){list=document.createElement('div');list.className='departure-list';list.setAttribute('role','group');list.setAttribute('aria-label',t('Départs disponibles'));node.append(list);
        list.addEventListener('click',event=>{const choice=event.target.closest('[data-departure-date]');if(!choice||lookupBlocked(input)||!available.some(day=>day.date===choice.dataset.departureDate))return;picker.setStartDate(choice.dataset.departureDate);picker.setEndDate(choice.dataset.departureDate);picker.clickApply();});
      }
      const signature=JSON.stringify([available,input.value,lookupBlocked(input),input.dataset.lookupLoading]);
      if(signature!==listSignature){
        listSignature=signature;const focused=document.activeElement?.dataset.departureDate,scroll=list.scrollTop;list.replaceChildren();
        if(input.dataset.lookupLoading==='true'){list.innerHTML='<div class="lookup-skeleton" aria-hidden="true">'+Array.from({length:5},()=>'<span class="skeleton-bar"></span>').join('')+'</div>';}
        else if(!lookupBlocked(input))for(const day of [...available].sort((a,b)=>a.date.localeCompare(b.date))){
          const choice=document.createElement('button'),label=document.createElement('span'),count=document.createElement('span');choice.type='button';choice.className='departure-option';choice.dataset.departureDate=day.date;choice.setAttribute('aria-pressed',String(day.date===input.value));label.textContent=window.moment(day.date).format('DD/MM/YYYY');count.className='departure-option-capacity';count.textContent=day.left==null?'—':String(day.left);count.classList.toggle('is-empty',day.left===0);choice.setAttribute('aria-label',day.left==null?t('{date}, disponibilité non renseignée',{date:label.textContent}):t('{date}, {count} places disponibles',{date:label.textContent,count:day.left}));choice.append(label,count);list.append(choice);
        }
        if(!list.childElementCount&&!lookupBlocked(input)){const empty=document.createElement('p');empty.className='departure-empty';empty.setAttribute('role','status');empty.textContent=t('Aucun départ disponible');list.append(empty);}
        if(focused)[...list.querySelectorAll('[data-departure-date]')].find(choice=>choice.dataset.departureDate===focused)?.focus({preventScroll:true});list.scrollTop=scroll;
      }
      node.dataset.departureView=view;list.hidden=view!=='list';list.inert=lookupBlocked(input);list.setAttribute('aria-busy',String(input.dataset.lookupLoading==='true'));
      node.querySelectorAll('.drp-calendar').forEach(calendar=>calendar.hidden=view==='list');window.CrmNextUiSegments?.sync(switcher,view);
    }
    function seats(){
      const root=picker.container[0];if(!root||!departures)return;
      root.querySelectorAll('td[data-title]').forEach(cell=>{
        const match=cell.dataset.title.match(/r(\d)c(\d)/);if(!match)return;
        const side=cell.closest('.drp-calendar')?.classList.contains('right')?'rightCalendar':'leftCalendar';
        const day=picker[side]?.calendar?.[+match[1]]?.[+match[2]],edition=day&&departures.find(item=>item.date===day.format('YYYY-MM-DD'));if(!edition)return;
        const count=edition.left==null?'—':String(edition.left),bubble=cell.querySelector('.calendar-day');if(!bubble)return;
        let badge=bubble.querySelector('.calendar-capacity');if(!badge){badge=document.createElement('small');badge.className='calendar-capacity';bubble.append(badge);}badge.textContent=count;
        badge.classList.toggle('is-empty',edition.left===0);cell.setAttribute('aria-label',edition.left==null?t('{date}, disponibilité non renseignée',{date:day.format('DD/MM/YYYY')}):t(edition.left===1?'{date}, {count} place disponible':'{date}, {count} places disponibles',{date:day.format('DD/MM/YYYY'),count}));
      });
    }
    if(picker.updateCalendars){const updateCalendars=picker.updateCalendars;picker.updateCalendars=function(...args){const result=updateCalendars.apply(this,args);seats();return result;};}
    $(button).off('click.daterangepicker focus.daterangepicker keydown.daterangepicker keyup.daterangepicker');
    function decorate() {
      const node = picker.container[0];if(!node)return;node.classList.toggle('departure-picker',!!departures); node.setAttribute('role','dialog'); node.setAttribute('aria-label',t('Choisir : {label}',{label:labelFor(input)}));
      picker.container.find('td.available').attr({tabindex:0,role:'button'}).each(function() {
        const match = this.dataset.title?.match(/r(\d)c(\d)/);
        if (match) {
          const day=picker.leftCalendar.calendar[+match[1]][+match[2]], edition=available.find(item=>item.date===day.format('YYYY-MM-DD'));
          this.setAttribute('aria-label',edition?tn(edition.left,'{date}, {count} place disponible','{date}, {count} places disponibles',{date:day.format('DD/MM/YYYY')}):day.format('DD/MM/YYYY'));

        }
      });
      picker.container.find('th.prev,th.next').attr({tabindex:0,role:'button'}).each(function(){ this.setAttribute('aria-label',this.classList.contains('prev')?t('Mois précédent'):t('Mois suivant')); });
      picker.container.find('.monthselect').attr('aria-label',t('Mois')); picker.container.find('.yearselect').attr('aria-label',t('Année'));
      window.CrmNextCalendarPicker?.decorate(picker);
      seats();departureViews(node);availability(node,input);node.querySelector(':scope > .lookup-availability')?.classList.add('calendar-availability');
      lookupState(node,input,true);node.querySelectorAll('tbody').forEach(body=>{body.inert=lookupBlocked(input);body.setAttribute('aria-busy',String(input.dataset.lookupLoading==='true'));});
      const rect = button.getBoundingClientRect();
      Object.assign(node.style,{position:'fixed',left:Math.max(8,Math.min(rect.left,innerWidth-node.offsetWidth-8))+'px',right:'auto',top:Math.max(8,Math.min(rect.bottom+6,innerHeight-node.offsetHeight-8))+'px'});
    }
    button.addEventListener('click', () => { picker.isShowing ? picker.hide() : picker.show(); if(picker.isShowing) { decorate(); const focus=view==='list'?(picker.container[0].querySelector('.departure-option[aria-pressed="true"]')||picker.container[0].querySelector('.departure-option')):picker.container.find('td.start-date.available')[0];focus?.focus({preventScroll:true}); } });
    $(button).on('apply.daterangepicker', (_event, calendar) => { if(lookupBlocked(input)||departures&&!available.some(day=>day.date===calendar.startDate.format('YYYY-MM-DD')))return; input.value=calendar.startDate.format('YYYY-MM-DD'); update(); input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); button.focus(); });
    $(button).on('show.daterangepicker showCalendar.daterangepicker', event => { button.setAttribute('aria-expanded','true'); decorate();if(event.type==='show'){entryMotion?.cancel();entryMotion=window.CrmNextMotion?.animate(picker.container[0],[{opacity:0,transform:'translateY(-5px) scale(.98)'},{opacity:1,transform:'none'}],{duration:180});} });
    $(button).on('hide.daterangepicker', () => {button.setAttribute('aria-expanded','false');entryMotion?.cancel();viewMotion?.cancel();});
    picker.container.on('keydown.workshop', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); picker.hide(); button.focus(); }
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&event.target.matches('td.available')) {
        event.preventDefault();const cells=[...picker.container[0].querySelectorAll('td.available')];const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];cells[cells.indexOf(event.target)+step]?.focus();
      }
      if (['Enter',' '].includes(event.key) && event.target.matches('td.available,th.prev,th.next')) {event.preventDefault(); $(event.target).trigger('mousedown').trigger('click'); if(picker.isShowing)decorate();}
    }).on('click.workshop change.workshop', event => {
      // Native checkbox activation changes checked before change; preserve it until the preference handler runs.
      if(picker.isShowing&&!event.target.closest('.lookup-availability,.lookup-state'))decorate();
    });
    picker.container[0]?.addEventListener('mousedown',event=>{if(lookupBlocked(input)&&event.target.closest('td[data-title]')){event.preventDefault();event.stopImmediatePropagation();}},true);
    dates.set(input,{picker,button,get view(){return view;},setView(value){if(['calendar','list'].includes(value)){view=value;if(picker.isShowing)decorate();}},destroy(){entryMotion?.cancel();viewMotion?.cancel();unmountSegments?.();picker.remove();button.remove();},refresh(){
      update();if(input.disabled){picker.hide();return;}
      const signature=JSON.stringify([input.dataset.departures,input.dataset.includeUnavailable]),changed=paintedDates!==signature,blocked=lookupBlocked(input),unblocked=wasBlocked&&!blocked;wasBlocked=blocked;
      readDepartures();picker.prototypeDepartures=departures||[];
      if((changed||unblocked)&&!blocked){
        paintedDates=signature;
        // The engine initializes both months on first show. Refresh data now, render only an initialized calendar.
        if(picker.leftCalendar?.month&&picker.rightCalendar?.month){const active=document.activeElement,day=active?.dataset.title;picker.updateCalendars?.();if(day&&picker.isShowing)[...picker.container[0].querySelectorAll('td[data-title]')].find(cell=>cell.dataset.title===day)?.focus({preventScroll:true});}
      }
      if(picker.isShowing)decorate();
    },open(){picker.show();decorate();}});
  }
  function enhance(root=document) {
    root.querySelectorAll('input[type="checkbox"][role="switch"]').forEach(input=>input.classList.add('crm-toggle'));
    root.querySelectorAll('select').forEach(select => choices.has(select) ? choices.get(select).refresh() : choice(select));
    root.querySelectorAll('input[type="date"]').forEach(date);
  }
  function release(root) {
    for (const [input, control] of choices) if(root.contains(input)||!input.isConnected) {control.api.destroy();control.nativeScope?.remove();control.host.remove();choices.delete(input);}
    for (const [input, control] of dates) if(root.contains(input)||!input.isConnected) {control.destroy();dates.delete(input);}
  }
  function beforeResize(root) {
    for(const [input,control] of choices)if(root.contains(input)&&control.host.querySelector('.dropdown-toggle')?.getAttribute('aria-expanded')==='true'){
      control.api.close(!!control.host.querySelector('.crm-choice-menu')?.contains(document.activeElement));
    }
    for(const [input,control] of dates)if(root.contains(input)&&control.picker.isShowing){
      const focused=control.picker.container[0]?.contains(document.activeElement);
      control.picker.hide();
      if(focused)control.button.focus({preventScroll:true});
    }
  }
  mobile.addEventListener('change', () => choices.forEach(x=>{x.api.close();x.refresh();}));
  window.addEventListener('resize', () => dates.forEach(x=>x.picker.hide()));
  document.addEventListener('scroll', event => {
    // Close only when the anchor's scroll container moves, not when a floating menu scrolls.
    if(event.target instanceof Element) dates.forEach(x=>{if(event.target.contains(x.button))x.picker.hide();});
  },true);
  // Table/export controls are created on demand by the production component.
  new MutationObserver(records => {
    for(const [select,control] of choices) if(!select.isConnected){control.api.destroy();choices.delete(select);}
    for(const [input,control] of dates) if(!input.isConnected){control.picker.remove();control.button.remove();dates.delete(input);}
    for(const record of records) for(const node of record.addedNodes) if(node.nodeType===1 && node.isConnected && !node.closest('.choice-control,.daterangepicker')) {
      paintOptions(node);
      if(node.matches('input[type="checkbox"][role="switch"]'))node.classList.add('crm-toggle');
      node.querySelectorAll('input[type="checkbox"][role="switch"]').forEach(input=>input.classList.add('crm-toggle'));
      if(node.matches('select')) choice(node);
      node.querySelectorAll('select').forEach(choice);
      if(node.matches('input[type="date"]')) date(node);
      node.querySelectorAll('input[type="date"]').forEach(date);
    }
  }).observe(document.body,{childList:true,subtree:true});
  function capture(root){
    const result=[];
    for(const [input,control] of choices)if(root.contains(input)&&control.host.querySelector('.dropdown-toggle')?.getAttribute('aria-expanded')==='true'){
      const menu=control.host.querySelector('.crm-choice-menu'),search=menu.querySelector('input[type="search"]'),active=document.activeElement;
      result.push({kind:'choice',name:input.name,id:input.id,query:search?.value||'',scroll:(menu.querySelector('.crm-choice-options')||menu).scrollTop,focus:active===search?'search':active?.matches('.lookup-availability input')?'scope':'option',value:active?.value});
    }
    for(const [input,control] of dates)if(root.contains(input)&&control.picker.isShowing)result.push({kind:'date',name:input.name,id:input.id,view:control.view,month:control.picker.leftCalendar?.month?.format('YYYY-MM-DD'),focus:document.activeElement?.matches('.lookup-availability input')?'scope':document.activeElement?.dataset.title,departure:document.activeElement?.dataset.departureDate});
    return result;
  }
  function restore(root,state=[]){
    let restored=true;
    for(const item of state){
      const input=[...root.querySelectorAll(item.kind==='date'?'input[type="date"]':'select')].find(node=>item.id?node.id===item.id:node.name===item.name);
      if(!input||input.disabled){restored=false;continue;}
      if(item.kind==='choice'){
        const control=choices.get(input);if(!control||control.host.hidden)continue;
        const menu=control.host.querySelector('.crm-choice-menu'),search=menu.querySelector('input[type="search"]');control.api.open();search.value=item.query;search.dispatchEvent(new Event('input',{bubbles:true}));
        if(item.focus==='scope')menu.querySelector('.lookup-availability input')?.focus({preventScroll:true});
        else if(item.focus==='search'&&!search.closest('[hidden]'))search.focus({preventScroll:true});
        else [...menu.querySelectorAll('.crm-choice-item input')].find(node=>node.value===item.value)?.focus({preventScroll:true});(menu.querySelector('.crm-choice-options')||menu).scrollTop=item.scroll||0;
      }else{
        const control=dates.get(input);if(!control)continue;control.setView(item.view);control.open();
        if(item.month&&control.picker.leftCalendar?.month){control.picker.leftCalendar.month=window.moment(item.month);control.picker.updateCalendars();}
        const calendar=control.picker.container[0];if(item.departure)[...calendar.querySelectorAll('[data-departure-date]')].find(choice=>choice.dataset.departureDate===item.departure)?.focus({preventScroll:true});else if(item.focus==='scope')calendar.querySelector('.lookup-availability input')?.focus({preventScroll:true});else if(item.focus)[...calendar.querySelectorAll('td[data-title]')].find(cell=>cell.dataset.title===item.focus)?.focus({preventScroll:true});
      }
    }
    return restored;
  }
  function updateLookup(input,state){
    if(!input?.isConnected)return false;
    input.dataset.lookupManaged='true';
    for(const [key,attribute] of [['loading','lookupLoading'],['includeUnavailable','includeUnavailable'],['disabled','lookupDisabled']])if(key in state)input.dataset[attribute]=String(!!state[key]);
    if('disabled' in state)input.disabled=!!state.disabled;
    if('error' in state)input.dataset.lookupError=state.error||'';
    if('departures' in state)input.dataset.departures=JSON.stringify(state.departures||[]);
    if('items' in state&&input.tagName==='SELECT'){
      const value='value' in state?state.value:input.value;
      input.replaceChildren(...state.items.map(item=>{const option=document.createElement('option');option.value=String(item.value??'');option.textContent=item.label??option.value;option.disabled=!!item.disabled;if(item.tone)option.dataset.tone=item.tone;if(item.count!=null)option.dataset.count=String(item.count);return option;}));input.value=value;
    }
    if('value' in state)input.value=state.value??'';
    if(input.tagName==='SELECT'){if(!choices.has(input))choice(input);choices.get(input)?.refresh();}
    else if(input.type==='date'){date(input);}
    return true;
  }
  window.CrmNextControls={enhance,release,beforeResize,capture,restore,updateLookup};
})();
