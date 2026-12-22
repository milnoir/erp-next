const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/personal-pages.js'),'utf8');
const phone=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/user-phone.js'),'utf8');
let host,controller,api,profile,navigate;
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const click=selector=>host.querySelector(selector).click();
beforeEach(()=>{
  document.body.innerHTML='<main id="personal"></main>';host=document.querySelector('main');
  window.CrmNextConfig={user:{id:17},ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'crm-nonce',route:{query:{}}};
  window.CrmNextControls={enhance:jest.fn(),release:jest.fn()};window.CrmNextMotion={animate:jest.fn()};window.CrmNextSkeleton={show:jest.fn(()=>jest.fn())};
  profile={id:17,firstName:'Sara',lastName:'<Test>',login:'sara',name:'Sara Test',passwordNonce:'password-nonce',phoneCountries:[{code:'+212',country:'Maroc'},{code:'+39',country:'Italie'}],channels:{email:{value:'sara@example.test',verified:true,pending:{}},phone:{value:'+212612345678',verified:true,pending:{}}}};
  api=jest.fn(async operation=>operation==='profile'?JSON.parse(JSON.stringify(profile)):{message:'Enregistré'});navigate=jest.fn();window.eval(phone);window.eval(source);
});
afterEach(()=>{controller?.destroy();controller=null;delete window.FullCalendar;delete window.CrmNextHolidays;});
async function mount(){controller=window.CrmNextPersonalPage.mount(host,{api,navigate});await controller.ready;}
test('read-only identity is escaped, profile fields edit independently and heartbeat preserves drafts',async()=>{
  await mount();expect(host.textContent).toContain('<Test>');expect(host.querySelector('test')).toBeNull();expect(host.querySelector('[name="first_name"]')).toBeNull();
  click('[data-profile-edit="email"]');const input=host.querySelector('[name="value"]');input.value='draft@example.test';click('[data-profile-edit="phone"]');expect(host.querySelector('[name="value"]')).toBe(input);await controller.heartbeat();expect(input.value).toBe('draft@example.test');expect(api).toHaveBeenCalledTimes(1);click('[data-profile-cancel-edit="phone"]');expect(controller.dirty()).toBe(true);
});
test('saving email requests proof without writing active identity and retains neighbouring phone draft',async()=>{
  await mount();click('[data-profile-edit="email"]');click('[data-profile-edit="phone"]');const number=host.querySelector('[data-user-phone-number]');number.value='699999999';const form=host.querySelector('[data-profile-form="email"]');form.elements.value.value='new@example.test';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();expect(api).toHaveBeenCalledWith('crm_profile_request',{channel:'email',value:'new@example.test'});expect(host.querySelector('[data-user-phone-number]')).toBe(number);expect(number.value).toBe('699999999');expect(host.querySelector('[data-profile-channel="email"]').textContent).toContain('sara@example.test');
});
test('phone proof includes the exact challenge, countdown locks resend and failed proof displays authoritative attempts',async()=>{
  profile.channels.phone.pending={value:'+212600000000',state:'sent',challenge:'proof-a',expires:Math.floor(Date.now()/1000)+120,resend_at:Math.floor(Date.now()/1000)+45,attempts_remaining:5};await mount();expect(host.querySelector('[data-profile-resend]').disabled).toBe(true);const form=host.querySelector('[data-profile-otp]');form.elements.code.value='123456';api.mockImplementation(async operation=>{if(operation==='crm_profile_confirm_phone')throw Object.assign(Error('Code incorrect'),{pending:{...profile.channels.phone.pending,attempts_remaining:4}});return JSON.parse(JSON.stringify(profile));});form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();expect(api).toHaveBeenCalledWith('crm_profile_confirm_phone',{challenge:'proof-a',code:'123456',channel:'phone'});expect(host.querySelector('[data-profile-countdown]').textContent).toContain('4 essais');expect(host.querySelector('[data-profile-error="phone"]').textContent).toContain('Code incorrect');
});
test('password change requires matching confirmation, dedicated proof, and redirects only after success',async()=>{
  await mount();click('[data-profile-password]');const form=host.querySelector('dialog form');form.elements.current_password.value='OldPassword123';form.elements.password.value='NewPassword123';form.elements.confirmation.value='NewPassword123';api.mockResolvedValueOnce({redirect:'http://localhost/CRM/login'});form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();expect(api).toHaveBeenLastCalledWith('password',{current_password:'OldPassword123',password:'NewPassword123',confirmation:'NewPassword123',password_nonce:'password-nonce'});expect(navigate).toHaveBeenCalledWith('http://localhost/CRM/login');expect(form.elements.password.value).toBe('');
});
test('uncertain password response blocks replay and never persists or redirects credentials',async()=>{
  await mount();click('[data-profile-password]');const form=host.querySelector('dialog form');form.elements.current_password.value='OldPassword123';form.elements.password.value=form.elements.confirmation.value='NewPassword123';api.mockRejectedValueOnce(Object.assign(Error('Réponse perdue'),{uncertain:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();expect(api.mock.calls.filter(([op])=>op==='password')).toHaveLength(1);expect(form.querySelector('[type="submit"]').disabled).toBe(true);expect(navigate).not.toHaveBeenCalled();
});
test('the language row appears only when the application offers several languages and reloads after saving (#1047)',async()=>{
  const i18n=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/i18n.js'),'utf8');
  await mount();expect(host.querySelector('[data-profile-locale]')).toBeNull();expect(host.textContent).not.toContain('Préférences');controller.destroy();controller=null;
  window.CrmNextConfig.i18n={locale:'fr',locales:['fr','en']};window.eval(i18n);
  await mount();const select=host.querySelector('[data-profile-locale]');
  expect([...select.options].map(option=>[option.value,option.textContent,option.defaultSelected])).toEqual([['fr','Français',true],['en','English',false]]);expect(select.value).toBe('fr');
  expect(host.querySelector('#profile-preferences-title').textContent).toBe('Préférences');
  api.mockRejectedValueOnce(Error('Langue indisponible.'));select.value='en';select.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(api).toHaveBeenCalledWith('locale',{locale:'en'});expect(select.value).toBe('fr');expect(select.disabled).toBe(false);expect(host.querySelector('[data-personal-status]').textContent).toBe('Langue indisponible.');expect(navigate).not.toHaveBeenCalled();
  select.value='en';select.dispatchEvent(new Event('change',{bubbles:true}));await settle();
  expect(navigate).toHaveBeenCalledWith(location.href);
  delete window.CrmNextConfig.i18n;window.eval(i18n);
});
test('staff phone helper preserves pasted prefixes, Italian significant zero, and rejects malformed full numbers',()=>{
  const helper=window.CrmNextUserPhone;host.innerHTML=helper.render({countries:profile.phoneCountries,value:'+390612345678',required:true});expect(helper.value(host)).toBe('+390612345678');const number=host.querySelector('[data-user-phone-number]');number.value='0033612345678';expect(helper.value(host)).toBe('+33612345678');number.value='wrong';expect(helper.value(host)).toBeNull();expect(number.validity.customError).toBe(true);
});
test('calendar loads only personal API, restores month before calendar creation and has no mutation or view-switch controls',async()=>{
  sessionStorage.setItem('triplan-next-personal-calendar:17',JSON.stringify({month:'2027-02-01',holidays:false}));let options;
  window.ResizeObserver=class{observe(){}disconnect(){}};window.CrmNextHolidays={ready:async()=>[],mount:jest.fn(()=>({sync:jest.fn(),dayCellDidMount:jest.fn(),dayCellWillUnmount:jest.fn()}))};window.FullCalendar={Calendar:class{constructor(node,opts){options=opts;}render(){options.datesSet({view:{currentStart:new Date('2027-02-01T12:00:00'),title:'février 2027'},start:new Date('2027-02-01T12:00:00'),end:new Date('2027-03-01T12:00:00')});}batchRendering(fn){fn();}removeAllEvents(){}addEventSource(){}destroy(){}updateSize(){}}};api.mockResolvedValue({rows:[]});controller=window.CrmNextPersonalPage.mount(host,{page:'calendar',api});await controller.ready;expect(options.initialDate).toBe('2027-02-01');expect(options.editable).toBe(false);expect(options.selectable).toBe(false);expect(api).toHaveBeenCalledWith('calendar',{start:'2027-02-01',end:'2027-02-28'},expect.any(AbortSignal));expect(host.querySelector('[data-edition-view],[data-edition-create]')).toBeNull();expect(host.querySelector('.personal-calendar-empty').hidden).toBe(false);
});


test('personal edition refresh preserves unchanged content; revocation clears details and never opens an editor',async()=>{
  let options,painted;window.ResizeObserver=class{observe(){}disconnect(){}};window.CrmNextHolidays={ready:async()=>[],mount:()=>({sync(){},dayCellDidMount(){},dayCellWillUnmount(){}})};window.CrmNextResponsiveWorkspace={attach:jest.fn(),detach:jest.fn()};
  window.FullCalendar={Calendar:class{constructor(node,opts){options=opts;}render(){options.datesSet({view:{currentStart:new Date('2027-02-01T12:00:00'),title:'février 2027'},start:new Date('2027-02-01T12:00:00'),end:new Date('2027-03-01T12:00:00')});}batchRendering(fn){fn();}removeAllEvents(){}addEventSource(events){painted=events;}destroy(){}updateSize(){}}};
  const row={id:42,title:'Atlas',start:'2027-02-03',end:'2027-02-05',price:0,advance_override:500,singleSupplement:250,effective_payment_methods:['online'],customOptions:[{label:'Départ',values:['Rabat']}],readOnlyDetails:{Guides:'Sara'},canReadParticipants:false,color:'#147c8b'};
  api.mockImplementation(async operation=>operation==='calendar'?{rows:[row]}:row);controller=window.CrmNextPersonalPage.mount(host,{page:'calendar',api});await controller.ready;expect(painted[0].textColor).toBe('#fff');expect(painted[0].backgroundColor).toBe('#147c8b');options.eventClick({event:{id:'42'}});await settle();const content=host.querySelector('.personal-edition-content');expect(content.textContent).toContain('500');expect(content.textContent).toContain('Rabat');expect(host.querySelector('[data-personal-participants]')).toBeNull();expect(window.CrmNextResponsiveWorkspace.attach).toHaveBeenCalledWith(expect.any(HTMLElement),{kind:'edition',recordKey:'personal-edition:42'});
  await controller.heartbeat();expect(host.querySelector('.personal-edition-content')).toBe(content);api.mockImplementation(async operation=>{if(operation==='edition')throw Error('Affectation retirée');return {rows:[]};});options.eventClick({event:{id:'42'}});await settle();expect(host.querySelector('.personal-edition-pane').textContent).toContain('Affectation retirée');expect(host.querySelector('.personal-edition-pane').textContent).not.toContain('Rabat');delete window.CrmNextResponsiveWorkspace;
});
test('Escape leaves a section in fullscreen before it closes the edition pane (#1600)',async()=>{
  let options;window.ResizeObserver=class{observe(){}disconnect(){}};window.CrmNextHolidays={ready:async()=>[],mount:()=>({sync(){},dayCellDidMount(){},dayCellWillUnmount(){}})};window.CrmNextResponsiveWorkspace={attach:jest.fn(),detach:jest.fn()};
  window.FullCalendar={Calendar:class{constructor(node,opts){options=opts;}render(){options.datesSet({view:{currentStart:new Date('2027-02-01T12:00:00'),title:'février 2027'},start:new Date('2027-02-01T12:00:00'),end:new Date('2027-03-01T12:00:00')});}batchRendering(fn){fn();}removeAllEvents(){}addEventSource(){}destroy(){}updateSize(){}}};
  // jsdom has no popover state: only that selector is answered here.
  const query=Element.prototype.querySelector,spy=jest.spyOn(Element.prototype,'querySelector').mockImplementation(function(selector){return selector===':popover-open'?null:query.call(this,selector);});
  const row={id:42,title:'Atlas',start:'2027-02-03',end:'2027-02-05',readOnlyDetails:{},canReadParticipants:false,color:'#147c8b'};
  api.mockImplementation(async operation=>operation==='calendar'?{rows:[row]}:row);controller=window.CrmNextPersonalPage.mount(host,{page:'calendar',api});await controller.ready;options.eventClick({event:{id:'42'}});await settle();
  const pane=host.querySelector('.personal-edition-pane'),escape=()=>{const event=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});pane.querySelector('button').dispatchEvent(event);return event;};
  pane.classList.add('workspace-block-mode');expect(escape().defaultPrevented).toBe(false);expect(pane.hidden).toBe(false);
  pane.classList.remove('workspace-block-mode');expect(escape().defaultPrevented).toBe(true);expect(pane.hidden).toBe(true);
  spy.mockRestore();delete window.CrmNextResponsiveWorkspace;
});
