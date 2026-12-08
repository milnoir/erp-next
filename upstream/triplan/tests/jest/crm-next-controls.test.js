const fs=require('fs');
const path=require('path');
const source=fs.readFileSync(path.join(__dirname,'../../assets/crm-next/controls.js'),'utf8');
let calendarOptions,picker,dropdown,media;

beforeEach(()=>{
  document.body.replaceChildren();
  media={matches:false,addEventListener:()=>{}};window.matchMedia=()=>media;
  window.MutationObserver=class{observe(){}disconnect(){}};
  dropdown={update:jest.fn(),destroy:jest.fn(),close:jest.fn()};
  window.TriplanReservationDropdown={create:jest.fn(()=>dropdown)};
  picker={hide:jest.fn(),remove:jest.fn(),container:{on(){return this;}}};
  window.jQuery=()=>({daterangepicker(options){calendarOptions=options;return this;},data:()=>picker,off(){return this;},on(){return this;}});
  window.moment=()=> '2026-11-16';
  window.eval(source);
});

test('lookup updates the same open dropdown while loading, switching scope again, failing and retrying',()=>{
  load('vendor/reservation-dropdown.js');
  document.body.innerHTML='<label>Voyage<select name="trip" data-reservation-lookup><option value="atlas">Atlas</option><option value="rabat">Rabat</option></select></label>';
  window.PrototypeControls.enhance(document.body);
  const input=document.querySelector('select'),host=document.querySelector('.choice-control'),menu=host.querySelector('.crm-choice-menu'),search=menu.querySelector('input[type="search"]'),scope=menu.querySelector('.lookup-availability input'),list=menu.querySelector('.crm-choice-options');
  const close=jest.spyOn(host.__reservationDropdown,'close'),values=[];
  input.addEventListener('crm:include-unavailable',event=>{values.push(event.detail.value);window.PrototypeControls.updateLookup(input,{includeUnavailable:event.detail.value,loading:true,error:'',disabled:false});});
  host.querySelector('button').click();search.value='Atlas';search.dispatchEvent(new Event('input',{bubbles:true}));scope.focus();scope.click();
  expect(scope.checked).toBe(true);expect(scope.disabled).toBe(false);expect(document.activeElement).toBe(scope);expect(list.inert).toBe(true);
  expect(menu.querySelector('.lookup-skeleton')).not.toBeNull();expect(list.contains(search)).toBe(false);expect(search.closest('.search-li').parentElement).toBe(menu);
  expect([...list.querySelectorAll('input')].every(node=>node.disabled)).toBe(true);
  scope.click();expect(values).toEqual([true,false]);expect(scope.checked).toBe(false);expect(menu).toBe(host.querySelector('.crm-choice-menu'));expect(host.querySelector('button').getAttribute('aria-expanded')).toBe('true');
  search.focus();list.scrollTop=30;
  window.PrototypeControls.updateLookup(input,{items:[{value:'atlas',label:'Atlas actualisé'},{value:'rabat',label:'Rabat'}],value:'atlas',loading:false,error:'',disabled:false,includeUnavailable:false});
  expect(document.activeElement).toBe(search);expect(search.value).toBe('Atlas');expect(list.scrollTop).toBe(30);expect(list.inert).toBe(false);expect(list.textContent).toContain('Atlas actualisé');
  window.PrototypeControls.updateLookup(input,{loading:false,error:'Réseau indisponible',disabled:false});
  expect(list.inert).toBe(true);expect(menu.querySelector('[role="alert"]').textContent).toBe('Réseau indisponible');
  const retry=jest.fn(()=>window.PrototypeControls.updateLookup(input,{loading:true,error:'',disabled:false}));input.addEventListener('crm:lookup-retry',retry);menu.querySelector('.lookup-state button').click();
  expect(retry).toHaveBeenCalledTimes(1);expect(document.activeElement).toBe(search);
  window.PrototypeControls.updateLookup(input,{loading:false,error:'',disabled:false});expect(menu.querySelector('.lookup-state').hidden).toBe(true);expect(close).not.toHaveBeenCalled();
});

test('phone single selects stay native and unavailable scope remains usable during loading',()=>{
  load('vendor/reservation-dropdown.js');media.matches=true;
  document.body.innerHTML='<label>Voyage<select name="trip" data-reservation-lookup><option value="atlas">Atlas</option></select></label>';
  window.PrototypeControls.enhance(document.body);const input=document.querySelector('select'),scope=document.querySelector('.lookup-native .lookup-availability input');
  window.PrototypeControls.updateLookup(input,{includeUnavailable:false,loading:true,error:'',disabled:false});
  expect(input.classList.contains('choice-native-hidden')).toBe(false);expect(input.disabled).toBe(true);expect(document.querySelector('.choice-control').hidden).toBe(true);expect(scope.disabled).toBe(false);
  const listener=jest.fn();input.addEventListener('crm:include-unavailable',listener);scope.click();expect(listener.mock.calls[0][0].detail.value).toBe(true);
  window.PrototypeControls.updateLookup(input,{includeUnavailable:true,loading:false,error:'',disabled:false});expect(input.disabled).toBe(false);
  window.PrototypeControls.updateLookup(input,{disabled:true});expect(input.disabled).toBe(true);expect(scope.disabled).toBe(true);
});

test('departure refresh keeps the calendar instance, month and scope focus without a close or reopen',()=>{
  for(const file of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/reservation-dropdown.js','calendar.js'])load(file);
  const input=document.createElement('input');input.type='date';input.value='2026-12-12';input.dataset.reservationLookup='';input.dataset.departures=JSON.stringify([{date:'2026-12-12',onSale:true,left:4}]);document.body.append(input);window.PrototypeControls.enhance(document.body);document.querySelector('.date-trigger').click();
  const instance=window.jQuery(document.querySelector('.date-trigger')).data('daterangepicker'),calendar=instance.container[0],hide=jest.spyOn(instance,'hide'),show=jest.spyOn(instance,'show');
  instance.leftCalendar.month=window.moment('2027-01-01');instance.updateCalendars();
  const scope=calendar.querySelector('.lookup-availability input');scope.focus();input.addEventListener('crm:include-unavailable',event=>window.PrototypeControls.updateLookup(input,{includeUnavailable:event.detail.value,loading:true,error:'',disabled:false}));scope.click();
  expect(instance.isShowing).toBe(true);expect(document.activeElement).toBe(scope);expect(calendar.dataset.lookupState).toBe('loading');expect(calendar.querySelector('tbody').inert).toBe(true);expect(scope.disabled).toBe(false);
  expect(instance.isInvalidDate(window.moment('2026-12-12'))).toBe(true);
  window.PrototypeControls.updateLookup(input,{departures:[{date:'2026-12-12',onSale:true,left:4},{date:'2027-01-22',onSale:false,left:0}],loading:false,error:'',disabled:false,includeUnavailable:true});
  expect(instance.leftCalendar.month.format('YYYY-MM')).toBe('2027-01');expect(document.activeElement).toBe(scope);expect(instance.container[0]).toBe(calendar);expect(calendar.querySelector('tbody').inert).toBe(false);
  expect(instance.isInvalidDate(window.moment('2027-01-22'))).toBe(false);expect(calendar.querySelector('td[aria-label^="22/01/2027"] .calendar-capacity').textContent).toBe('0');expect(hide).not.toHaveBeenCalled();expect(show).not.toHaveBeenCalled();
});

test('async departure options can arrive before the real datepicker has ever opened',()=>{
  for(const file of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/reservation-dropdown.js','calendar.js'])load(file);
  const input=document.createElement('input');input.type='date';input.value='2026-12-12';input.dataset.reservationLookup='';input.dataset.departures='[]';input.dataset.lookupLoading='true';document.body.append(input);window.PrototypeControls.enhance(document.body);
  const button=document.querySelector('.date-trigger'),instance=window.jQuery(button).data('daterangepicker');
  expect(instance.leftCalendar.month).toBeUndefined();expect(instance.isShowing).toBe(false);
  expect(()=>window.PrototypeControls.updateLookup(input,{departures:[{date:'2026-12-12',onSale:true,left:6}],value:'2026-12-12',loading:false,error:'',disabled:false,includeUnavailable:false})).not.toThrow();
  expect(instance.isShowing).toBe(false);expect(instance.leftCalendar.month).toBeUndefined();
  button.click();expect(instance.isShowing).toBe(true);expect(instance.leftCalendar.month.format('YYYY-MM')).toBe('2026-12');expect(instance.container[0].querySelector('td[aria-label^="12/12/2026"] .calendar-capacity').textContent).toBe('6');
});

test('departure list and calendar share one selection, scoped availability and in-place refresh',()=>{
  for(const file of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/reservation-dropdown.js','vendor/segments.js','calendar.js'])load(file);
  window.ResizeObserver=class{observe(){}disconnect(){}};
  const motion=jest.fn();window.PrototypeMotion={animate:motion};
  const input=document.createElement('input');input.type='date';input.name='departureDate';input.value='2026-12-12';input.dataset.reservationLookup='';
  const departures=[{id:1,date:'2026-12-12',onSale:true,left:4},{id:2,date:'2027-01-22',onSale:false,left:0},{id:3,date:'2027-01-28',onSale:true,left:2}];
  input.dataset.departures=JSON.stringify(departures);document.body.append(input);window.PrototypeControls.enhance(document.body);
  const trigger=document.querySelector('.date-trigger');trigger.click();const instance=window.jQuery(trigger).data('daterangepicker'),calendar=instance.container[0];
  expect(motion).toHaveBeenCalledWith(calendar,expect.any(Array),{duration:180});expect(calendar.style.position).toBe('fixed');
  const switcher=calendar.querySelector('.departure-view-switch');switcher.querySelector('[data-segment-value="list"]').click();
  expect(calendar.dataset.departureView).toBe('list');expect(calendar.querySelector('.drp-calendar.left').hidden).toBe(true);
  expect([...calendar.querySelectorAll('[data-departure-date]')].map(node=>node.dataset.departureDate)).toEqual(['2026-12-12','2027-01-28']);
  expect(input.value).toBe('2026-12-12');expect(instance.leftCalendar.month.format('YYYY-MM')).toBe('2026-12');
  const list=calendar.querySelector('.departure-list'),choice=list.querySelector('[data-departure-date="2027-01-28"]');choice.focus();const snapshot=window.PrototypeControls.capture(document.body);
  expect(snapshot[0]).toMatchObject({view:'list',departure:'2027-01-28'});
  window.PrototypeControls.updateLookup(input,{loading:true,includeUnavailable:true});expect(list.inert).toBe(true);expect(list.querySelector('.lookup-skeleton')).not.toBeNull();
  window.PrototypeControls.updateLookup(input,{departures,loading:false,error:'',includeUnavailable:true});expect(calendar.querySelector('.departure-list')).toBe(list);expect(calendar.dataset.departureView).toBe('list');expect(list.querySelector('[data-departure-date="2027-01-22"] .departure-option-capacity').textContent).toBe('0');
  const changed=jest.fn();input.addEventListener('change',changed);list.querySelector('[data-departure-date="2027-01-28"]').click();
  expect(input.value).toBe('2027-01-28');expect(changed).toHaveBeenCalledTimes(1);expect(instance.isShowing).toBe(false);expect(document.activeElement).toBe(trigger);
  trigger.click();expect(calendar.dataset.departureView).toBe('list');expect(document.activeElement.dataset.departureDate).toBe('2027-01-28');
  switcher.querySelector('[data-segment-value="list"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}));expect(calendar.dataset.departureView).toBe('calendar');expect(input.value).toBe('2027-01-28');
  delete window.PrototypeMotion;
});
afterEach(()=>window.PrototypeControls.release(document.body));

test('workspace resize closes only its open choices without rebuilding or clearing drafts and query',()=>{
  load('vendor/reservation-dropdown.js');
  const select=name=>`<label>Voyage<select name="${name}" data-reservation-lookup><option value="atlas">Atlas</option><option value="rabat">Rabat</option></select></label>`;
  document.body.innerHTML=`<section id="workspace">${select('trip')}${select('closed')}<textarea>Note non enregistrée</textarea></section><dialog open>${select('outside')}</dialog>`;
  window.PrototypeControls.enhance(document.body);
  const root=document.querySelector('#workspace'),input=root.querySelector('select'),host=root.querySelector('.choice-control'),api=host.__reservationDropdown,menu=host.querySelector('.crm-choice-menu'),search=menu.querySelector('input[type="search"]'),list=menu.querySelector('.crm-choice-options'),trigger=host.querySelector('.dropdown-toggle');
  const outsideHost=document.querySelector('dialog .choice-control'),outside=outsideHost.__reservationDropdown,closed=root.querySelectorAll('.choice-control')[1].__reservationDropdown;
  api.open();outside.open();search.value='Atlas';search.dispatchEvent(new Event('input',{bubbles:true}));list.scrollTop=28;search.focus();
  const close=jest.spyOn(api,'close'),open=jest.spyOn(api,'open'),destroy=jest.spyOn(api,'destroy'),outsideClose=jest.spyOn(outside,'close'),closedClose=jest.spyOn(closed,'close');
  window.PrototypeControls.beforeResize(root);window.PrototypeControls.beforeResize(root);
  expect(close).toHaveBeenCalledTimes(1);expect(open).not.toHaveBeenCalled();expect(destroy).not.toHaveBeenCalled();expect(outsideClose).not.toHaveBeenCalled();expect(closedClose).not.toHaveBeenCalled();
  expect(host.__reservationDropdown).toBe(api);expect(host.querySelector('.crm-choice-menu')).toBe(menu);expect(trigger.getAttribute('aria-expanded')).toBe('false');expect(outsideHost.querySelector('.dropdown-toggle').getAttribute('aria-expanded')).toBe('true');
  expect(document.activeElement).toBe(trigger);expect(search.value).toBe('Atlas');expect(list.scrollTop).toBe(28);expect(input.value).toBe('atlas');expect(root.querySelector('textarea').value).toBe('Note non enregistrée');
  api.open();expect(search.value).toBe('Atlas');expect(host.querySelector('.crm-choice-menu')).toBe(menu);
  outsideHost.querySelector('input[type="search"]').focus();window.PrototypeControls.beforeResize(root);expect(document.activeElement).toBe(outsideHost.querySelector('input[type="search"]'));
});

test('workspace resize hides only its open calendars and retains the instance, month and date',()=>{
  for(const file of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/reservation-dropdown.js','calendar.js'])load(file);
  document.body.innerHTML='<section id="workspace"><input type="date" value="2026-12-12"><input type="date" value="2026-12-15"></section><dialog open><input type="date" value="2026-11-20"></dialog>';
  window.PrototypeControls.enhance(document.body);
  const root=document.querySelector('#workspace'),input=root.querySelector('input'),button=root.querySelector('.date-trigger'),instance=window.jQuery(button).data('daterangepicker'),closed=window.jQuery(root.querySelectorAll('.date-trigger')[1]).data('daterangepicker'),outside=window.jQuery(document.querySelector('dialog .date-trigger')).data('daterangepicker');
  button.click();outside.show();instance.leftCalendar.month=window.moment('2027-01-01');instance.updateCalendars();
  const calendar=instance.container[0];calendar.querySelector('td.available').focus();
  const hide=jest.spyOn(instance,'hide'),show=jest.spyOn(instance,'show'),remove=jest.spyOn(instance,'remove'),outsideHide=jest.spyOn(outside,'hide'),closedHide=jest.spyOn(closed,'hide');
  window.PrototypeControls.beforeResize(root);window.PrototypeControls.beforeResize(root);
  expect(hide).toHaveBeenCalledTimes(1);expect(show).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled();expect(outsideHide).not.toHaveBeenCalled();expect(closedHide).not.toHaveBeenCalled();
  expect(instance.isShowing).toBe(false);expect(outside.isShowing).toBe(true);expect(instance.container[0]).toBe(calendar);expect(window.jQuery(button).data('daterangepicker')).toBe(instance);expect(instance.leftCalendar.month.format('YYYY-MM')).toBe('2027-01');expect(instance.startDate.format('YYYY-MM-DD')).toBe('2026-12-12');expect(input.value).toBe('2026-12-12');expect(document.activeElement).toBe(button);
});

test('reusable dropdown refresh follows disabled ownership changes',()=>{
  document.body.innerHTML='<label class="field">Statut<select name="status"><option value="new">Nouveau</option></select></label>';
  window.PrototypeControls.enhance(document.body);
  expect(window.TriplanReservationDropdown.create.mock.calls[0][1].disabled).toBe(false);
  const select=document.querySelector('select');select.disabled=true;window.PrototypeControls.enhance(document.body);
  expect(dropdown.update).toHaveBeenLastCalledWith(expect.objectContaining({disabled:true}));
  select.disabled=false;window.PrototypeControls.enhance(document.body);
  expect(dropdown.update).toHaveBeenLastCalledWith(expect.objectContaining({disabled:false}));
});

test('departure calendar accepts server-listed sale dates with unknown publication and refreshes its disabled state',()=>{
  const input=document.createElement('input');input.type='date';input.value='2026-12-12';input.dataset.departures=JSON.stringify([
    {date:'2026-12-12',onSale:true,published:null,left:4},
    {date:'2026-12-13',onSale:true,published:false,left:4},
    {date:'2026-12-14',onSale:false,published:true,left:4},
    {date:'2026-12-15',onSale:true,published:true,left:0}
  ]);document.body.append(input);window.PrototypeControls.enhance(document.body);
  expect(calendarOptions.isInvalidDate({format:()=> '2026-12-12'})).toBe(false);
  for(const date of ['2026-12-13','2026-12-14','2026-12-15'])expect(calendarOptions.isInvalidDate({format:()=>date})).toBe(true);
  expect(picker.prototypeDepartures).toHaveLength(4);
  const button=document.querySelector('.date-trigger');expect(button.disabled).toBe(false);
  input.disabled=true;window.PrototypeControls.enhance(document.body);expect(button.disabled).toBe(true);expect(picker.hide).toHaveBeenCalled();
  input.disabled=false;window.PrototypeControls.enhance(document.body);expect(button.disabled).toBe(false);
});

test('unavailable departures are selectable on request, canceled editions remain forbidden',()=>{
  const input=document.createElement('input');input.type='date';input.dataset.includeUnavailable='true';
  input.dataset.departures=JSON.stringify([
    {date:'2026-10-01',onSale:false,published:false,left:0},
    {date:'2026-12-20',onSale:true,published:true,left:0},
    {date:'2026-12-21',onSale:false,left:3,canceled:true},
    {date:'2026-12-22',onSale:false,left:3,status:'canceled'}
  ]);document.body.append(input);window.PrototypeControls.enhance(document.body);
  for(const date of ['2026-10-01','2026-12-20'])expect(calendarOptions.isInvalidDate({format:()=>date})).toBe(false);
  for(const date of ['2026-12-21','2026-12-22'])expect(calendarOptions.isInvalidDate({format:()=>date})).toBe(true);
});

function load(name){window.eval(fs.readFileSync(path.join(__dirname,'../../assets/crm-next/',name),'utf8'));}

test('real dropdown colors its selected status and enforces refreshed ownership state',()=>{
  load('vendor/reservation-dropdown.js');
  document.body.innerHTML='<label>Statut<select name="statusSlug"><option value="new">Nouveau</option><option value="client" selected>Client</option></select></label>';
  window.PrototypeControls.enhance(document.body);
  const select=document.querySelector('select'),trigger=document.querySelector('.dropdown-toggle');
  expect(trigger.classList.contains('client')).toBe(true);
  expect(document.querySelector('.crm-choice-item input[value="client"]').closest('li').querySelector('label span').classList.contains('client')).toBe(true);
  select.disabled=true;window.PrototypeControls.enhance(document.body);expect(trigger.disabled).toBe(true);trigger.click();expect(trigger.getAttribute('aria-expanded')).toBe('false');
  select.disabled=false;select.value='new';window.PrototypeControls.enhance(document.body);expect(trigger.disabled).toBe(false);expect(trigger.classList.contains('client')).toBe(false);expect(trigger.classList.contains('new')).toBe(true);
});

test('lookup scope emits one preference event and restores open query and focus after options rerender',()=>{
  load('vendor/reservation-dropdown.js');
  const markup='<label>Voyage<select id="lookup-trip" name="trip" data-reservation-lookup data-include-unavailable="false">'+['Atlas','Sahara','Tanger','Fès','Meknès','Rabat'].map(value=>'<option>'+value+'</option>').join('')+'</select></label>';
  document.body.innerHTML=markup;window.PrototypeControls.enhance(document.body);
  const input=document.querySelector('select'),trigger=document.querySelector('.dropdown-toggle'),listener=jest.fn();input.addEventListener('crm:include-unavailable',listener);trigger.click();
  const toggle=document.querySelector('.crm-choice-menu .lookup-availability input');toggle.click();
  expect(listener).toHaveBeenCalledTimes(1);expect(listener.mock.calls[0][0].detail).toEqual({value:true,input});
  const search=document.querySelector('.crm-choice-menu input[type="search"]');search.value='Atlas';search.dispatchEvent(new Event('input',{bubbles:true}));search.focus();
  const saved=window.PrototypeControls.capture(document.body);expect(saved).toEqual([expect.objectContaining({kind:'choice',query:'Atlas',focus:'search'})]);
  window.PrototypeControls.release(document.body);document.body.innerHTML=markup;document.querySelector('select').disabled=true;window.PrototypeControls.enhance(document.body);
  expect(window.PrototypeControls.restore(document.body,saved)).toBe(false);
  document.querySelector('select').disabled=false;window.PrototypeControls.enhance(document.body);expect(window.PrototypeControls.restore(document.body,saved)).toBe(true);
  expect(document.querySelector('.dropdown-toggle').getAttribute('aria-expanded')).toBe('true');expect(document.activeElement.value).toBe('Atlas');
  expect([...document.querySelectorAll('.crm-choice-item')].filter(node=>!node.hidden)).toHaveLength(1);
});

test('real departure calendar shows exact seats, zero and unknown, and keeps its displayed month after rerender',()=>{
  for(const file of ['vendor/jquery.js','vendor/moment.js','vendor/daterangepicker.js','vendor/reservation-dropdown.js','calendar.js'])load(file);
  function markup(){
    const input=document.createElement('input');input.id='departure';input.type='date';input.value='2026-12-12';input.dataset.reservationLookup='';input.dataset.includeUnavailable='true';
    input.dataset.departures=JSON.stringify([{date:'2026-12-12',onSale:true,left:4},{date:'2026-12-13',onSale:true,left:0},{date:'2026-12-14',onSale:false,left:null}]);document.body.append(input);window.PrototypeControls.enhance(document.body);return input;
  }
  const input=markup();document.querySelector('.date-trigger').click();
  const calendar=document.querySelector('.departure-picker');
  for(const [day,count] of [['12','4'],['13','0'],['14','—']])expect([...calendar.querySelectorAll('.left .calendar-day')].find(node=>node.firstChild.textContent===day)?.querySelector('.calendar-capacity')?.textContent).toBe(count);
  const toggle=calendar.querySelector('.lookup-availability input');expect(toggle.checked).toBe(true);const listener=jest.fn();input.addEventListener('crm:include-unavailable',listener);
  toggle.click();expect(toggle.checked).toBe(false);expect(listener).toHaveBeenCalledTimes(1);expect(listener.mock.calls[0][0].detail.value).toBe(false);
  toggle.click();expect(toggle.checked).toBe(true);expect(listener).toHaveBeenCalledTimes(2);expect(listener.mock.calls[1][0].detail.value).toBe(true);
  const activePicker=window.jQuery(document.querySelector('.date-trigger')).data('daterangepicker');activePicker.leftCalendar.month=window.moment('2027-01-01');activePicker.updateCalendars();
  const saved=window.PrototypeControls.capture(document.body);expect(saved[0].month).toBe('2027-01-01');
  window.PrototypeControls.release(document.body);document.body.replaceChildren();markup();window.PrototypeControls.restore(document.body,saved);
  expect(window.jQuery(document.querySelector('.date-trigger')).data('daterangepicker').leftCalendar.month.format('YYYY-MM')).toBe('2027-01');
});
