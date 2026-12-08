const fs=require('fs');
const source=fs.readFileSync(require('path').resolve(__dirname,'../../assets/crm-next/edition-settings.js'),'utf8');
const settle=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const claims={91:{token:'settings-test-token-123456',revision:3},92:{token:'settings-test-token-123456',revision:7}};
const settings=()=>({featured:false,payment_config_mode:'override',payment_methods:['online','transfer'],bank_transfer_mode:'manual_followup',affectedIds:[92],affectedEditions:[{id:92,title:'Atlas précédent',date:'2026-12-12'}],version:'settings-v1',pricing:{price:{override:false,value:null,inherited:900},advance:{override:true,value:0,inherited:300},singleSupplement:{override:true,value:150,inherited:120}},customOptions:[{slug:'hotel',label:'Hôtel',values:['Standard','Premium'],inheritedValues:['Standard','Premium'],overridden:false},{slug:'repas',label:'Repas',values:['Végétarien'],inheritedValues:['Classique','Végétarien'],overridden:true}]});
let api;
beforeEach(()=>{
  document.body.innerHTML='<button id="opener">Paramètres</button>';
  document.querySelector('#opener').focus();
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};
  api={data:{settingsContext:jest.fn().mockResolvedValue(settings()),saveSettings:jest.fn().mockResolvedValue({editions:[{id:91}]}),whatsappContext:jest.fn().mockResolvedValue({can_link:true,overview:{link:'https://chat.whatsapp.com/TestExisting1234',version:'link-v1'}}),saveWhatsApp:jest.fn().mockResolvedValue({overview:{version:'link-v2'}})},guardedAction:jest.fn((id,callback)=>callback(claims)),onSaved:jest.fn().mockResolvedValue(),confirm:jest.fn().mockResolvedValue(true),notify:jest.fn(),reconcile:jest.fn().mockResolvedValue()};
  window.eval(source);
});
afterEach(()=>{document.querySelectorAll('dialog').forEach(node=>node.close());delete window.TriplanNextEditionSettings;delete window.PrototypeControls;});
const open=(kind='settings')=>window.TriplanNextEditionSettings.open(91,kind,api);
const change=node=>node.dispatchEvent(new Event('change',{bubbles:true}));
const submit=dialog=>dialog.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));

test('a slow initial settings read can be closed and its late result cannot reopen the dialog',async()=>{
  const pending=deferred();api.data.settingsContext.mockReturnValueOnce(pending.promise);
  const opening=open();await settle();const dialog=document.querySelector('dialog');
  dialog.querySelector('[data-settings-close]').click();await settle();
  expect(api.data.settingsContext.mock.calls[0][1].signal.aborted).toBe(true);expect(dialog.isConnected).toBe(false);
  pending.resolve(settings());await opening;expect(document.querySelector('dialog')).toBeNull();expect(api.data.saveSettings).not.toHaveBeenCalled();
});

test('settings use saved values and send explicit option inheritance, version and every affected lease',async()=>{
  const dialog=await open(),form=dialog.querySelector('form');
  expect(form.elements.bank_transfer_mode.value).toBe('manual_followup');
  expect(form.querySelector('[data-custom-option="hotel"] [data-custom-values]').hidden).toBe(true);
  form.elements.featured.checked=true;change(form.elements.featured);
  const hotel=form.querySelector('[data-custom-option="hotel"]');hotel.querySelector('[role="switch"]').checked=true;change(hotel.querySelector('input'));hotel.querySelector('textarea').value='Premium\nSuite\n';
  const meal=form.querySelector('[data-custom-option="repas"] input');meal.checked=false;change(meal);
  submit(dialog);await settle();
  expect(api.guardedAction).toHaveBeenCalledWith(91,expect.any(Function),{ids:[92]});
  expect(api.data.saveSettings).toHaveBeenCalledWith(91,{featured:true,payment_config_mode:'override',payment_methods:['online','transfer'],bank_transfer_mode:'manual_followup',custom_option_values:{hotel:['Premium','Suite'],repas:[]}},{version:'settings-v1',claims});
  expect(api.onSaved).toHaveBeenCalledWith([{id:91}]);expect(dialog.isConnected).toBe(false);expect(document.activeElement.id).toBe('opener');
});

test('an open draft needs explicit discard permission before closing',async()=>{
  const dialog=await open(),field=dialog.querySelector('textarea');field.value='Draft to preserve';field.dispatchEvent(new Event('input',{bubbles:true}));
  api.confirm.mockResolvedValueOnce(false);dialog.querySelector('[data-settings-close]').click();await settle();
  expect(dialog.isConnected).toBe(true);expect(field.value).toBe('Draft to preserve');expect(api.data.saveSettings).not.toHaveBeenCalled();
  api.confirm.mockResolvedValueOnce(true);dialog.querySelector('[data-settings-close]').click();await settle();expect(dialog.isConnected).toBe(false);
});

test('pending write blocks close, escape and duplicate submits until its outcome is known',async()=>{
  const pending=deferred();api.data.saveSettings.mockReturnValueOnce(pending.promise);
  const dialog=await open();submit(dialog);await settle();
  expect(dialog.getAttribute('aria-busy')).toBe('true');expect(dialog.querySelector('[data-settings-close]').disabled).toBe(true);
  const escape=new Event('cancel',{cancelable:true});dialog.dispatchEvent(escape);submit(dialog);await settle();
  expect(escape.defaultPrevented).toBe(true);expect(dialog.isConnected).toBe(true);expect(api.data.saveSettings).toHaveBeenCalledTimes(1);
  pending.resolve({editions:[{id:91}]});await settle();expect(dialog.isConnected).toBe(false);
});

test('uncertain outcomes keep the draft and block writes until explicit read recovery',async()=>{
  api.data.saveSettings.mockRejectedValueOnce(Object.assign(Error('Connection lost'),{saved:true,uncertain:true}));
  const dialog=await open(),field=dialog.querySelector('[data-custom-option="repas"] textarea');field.value='Mon choix';field.dispatchEvent(new Event('input',{bubbles:true}));submit(dialog);await settle();
  expect(dialog.querySelector('[type="submit"]').disabled).toBe(true);expect(field.value).toBe('Mon choix');expect(api.notify).not.toHaveBeenCalled();
  submit(dialog);await settle();expect(api.data.saveSettings).toHaveBeenCalledTimes(1);
  api.data.settingsContext.mockResolvedValueOnce({...settings(),version:'settings-v2'});dialog.querySelector('[data-settings-reload]').click();await settle();
  expect(api.confirm).toHaveBeenCalled();expect(api.reconcile).toHaveBeenCalledWith(91);expect(api.data.settingsContext).toHaveBeenCalledTimes(2);expect(api.data.saveSettings).toHaveBeenCalledTimes(1);
  expect(dialog.querySelector('[type="submit"]').disabled).toBe(false);
});

test('failed ownership reconciliation keeps an uncertain draft and submit visibly disabled',async()=>{
  api.data.saveSettings.mockRejectedValueOnce(Object.assign(Error('Lost response'),{saved:true}));
  const dialog=await open(),field=dialog.querySelector('[data-custom-option="repas"] textarea');field.value='Still my draft';field.dispatchEvent(new Event('input',{bubbles:true}));submit(dialog);await settle();
  api.reconcile.mockRejectedValueOnce(Error('Fiche occupée'));dialog.querySelector('[data-settings-reload]').click();await settle();
  expect(field.value).toBe('Still my draft');expect(dialog.querySelector('[type="submit"]').disabled).toBe(true);
  expect(api.data.settingsContext).toHaveBeenCalledTimes(1);expect(api.data.saveSettings).toHaveBeenCalledTimes(1);
});

test('accepted mutation followed by failed refresh cannot be retried as a new mutation',async()=>{
  api.onSaved.mockRejectedValueOnce(Error('Refresh failed'));
  const dialog=await open();submit(dialog);await settle();
  expect(dialog.isConnected).toBe(true);expect(dialog.querySelector('[type="submit"]').disabled).toBe(true);
  expect(dialog.querySelector('[data-settings-error]').textContent).toContain('pas confirmé');
  submit(dialog);await settle();expect(api.data.saveSettings).toHaveBeenCalledTimes(1);expect(api.notify).not.toHaveBeenCalled();
});

test('WhatsApp read-only context never invokes a mutation or an invitation',async()=>{
  api.data.whatsappContext.mockResolvedValueOnce({can_link:false,overview:{link:'https://chat.whatsapp.com/TestExisting1234',version:'link-v1'}});
  const dialog=await open('whatsapp');expect(dialog.querySelector('[name="link"]').disabled).toBe(true);expect(dialog.querySelector('[type="submit"]').disabled).toBe(true);
  submit(dialog);await settle();expect(api.guardedAction).not.toHaveBeenCalled();expect(api.data.saveWhatsApp).not.toHaveBeenCalled();expect(api.data.saveSettings).not.toHaveBeenCalled();
});

test('WhatsApp editing saves only the manual link against its exact version and scoped claims',async()=>{
  const dialog=await open('whatsapp'),field=dialog.querySelector('[name="link"]');field.value='https://chat.whatsapp.com/NewTestLink12345';field.dispatchEvent(new Event('input',{bubbles:true}));submit(dialog);await settle();
  expect(api.data.saveWhatsApp).toHaveBeenCalledWith(91,'https://chat.whatsapp.com/NewTestLink12345','link-v1',{claims});
  expect(api.data.saveSettings).not.toHaveBeenCalled();expect(api.guardedAction).toHaveBeenCalledWith(91,expect.any(Function),{ids:[]});
});

test('replacing or removing the WhatsApp link asks first, like the classic panel (#639)',async()=>{
  let dialog=await open('whatsapp'),field=dialog.querySelector('[name="link"]');
  field.value='https://chat.whatsapp.com/NewTestLink12345';field.dispatchEvent(new Event('input',{bubbles:true}));api.confirm.mockResolvedValueOnce(false);submit(dialog);await settle();
  expect(api.confirm).toHaveBeenCalledWith('Remplacer le lien du groupe ?',expect.stringContaining('révoqués'));expect(api.data.saveWhatsApp).not.toHaveBeenCalled();
  expect(dialog.querySelector('[type="submit"]').disabled).toBe(false);
  field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));submit(dialog);await settle();
  expect(api.confirm).toHaveBeenLastCalledWith('Retirer le lien du groupe ?',expect.any(String));expect(api.data.saveWhatsApp).toHaveBeenCalledWith(91,'','link-v1',{claims});
  api.confirm.mockClear();api.data.whatsappContext.mockResolvedValueOnce({can_link:true,overview:{link:'',version:''}});
  dialog=await open('whatsapp');field=dialog.querySelector('[name="link"]');field.value='https://chat.whatsapp.com/FirstTestLink1234';field.dispatchEvent(new Event('input',{bubbles:true}));submit(dialog);await settle();
  expect(api.confirm).not.toHaveBeenCalled();expect(api.data.saveWhatsApp).toHaveBeenLastCalledWith(91,'https://chat.whatsapp.com/FirstTestLink1234','',{claims});
});

test('recovery that loses WhatsApp editing permission keeps refreshed controls read-only',async()=>{
  api.data.saveWhatsApp.mockRejectedValueOnce(Object.assign(Error('Lost response'),{saved:true}));
  const dialog=await open('whatsapp');submit(dialog);await settle();
  api.data.whatsappContext.mockResolvedValueOnce({can_link:false,overview:{link:'https://chat.whatsapp.com/TestExisting1234',version:'link-v2'}});
  dialog.querySelector('[data-settings-reload]').click();await settle();
  expect(dialog.querySelector('[name="link"]').disabled).toBe(true);expect(dialog.querySelector('[type="submit"]').disabled).toBe(true);expect(api.data.saveWhatsApp).toHaveBeenCalledTimes(1);
});

test('failed context read shows recovery without a writable fabricated form',async()=>{
  api.data.settingsContext.mockRejectedValueOnce(Error('Accès refusé'));
  const dialog=await open();expect(dialog.querySelector('form')).toBeNull();expect(dialog.querySelector('[role="alert"]').textContent).toBe('Accès refusé');
  expect(api.data.saveSettings).not.toHaveBeenCalled();dialog.querySelector('[data-settings-retry]').click();await settle();expect(dialog.querySelector('form')).not.toBeNull();
});

test('one pricing form saves the complete price and payment section without writing featured',async()=>{
  const dialog=await open('pricing'),form=dialog.querySelector('form');
  expect(dialog.querySelector('h2').textContent).toBe('Réservation et tarifs');
  expect(form.elements.featured).toBeUndefined();
  expect(form.elements.price_value.disabled).toBe(true);
  form.elements.price_override.click();form.elements.price_value.value='950.50';
  form.elements.singleSupplement_override.click();
  form.elements.payment_config_mode.value='inherit';change(form.elements.payment_config_mode);
  submit(dialog);await settle();
  expect(api.data.saveSettings).toHaveBeenCalledTimes(1);
  expect(api.data.saveSettings).toHaveBeenCalledWith(91,{pricing:{price:{override:true,value:950.5},advance:{override:true,value:0},singleSupplement:{override:false,value:null}},payment_config_mode:'inherit',payment_methods:['online','transfer'],bank_transfer_mode:'manual_followup',custom_option_values:{hotel:[],repas:['Végétarien']}},{version:'settings-v1',claims});
  expect(api.guardedAction).toHaveBeenCalledWith(91,expect.any(Function),{ids:[]});expect(dialog.isConnected).toBe(false);
});

test('inheritance switching preserves a typed amount and failed ownership retains the whole pricing draft',async()=>{
  const dialog=await open('pricing'),form=dialog.querySelector('form');
  form.elements.price_override.click();form.elements.price_value.value='1234';form.elements.price_value.dispatchEvent(new Event('input',{bubbles:true}));
  form.elements.price_override.click();expect(form.elements.price_value.disabled).toBe(true);
  form.elements.price_override.click();expect(form.elements.price_value.value).toBe('1234');
  form.elements.singleSupplement_override.click();
  api.guardedAction.mockRejectedValueOnce(Error('Fiche occupée'));
  submit(dialog);await settle();
  expect(api.data.saveSettings).not.toHaveBeenCalled();expect(form.elements.price_value.value).toBe('1234');expect(form.elements.singleSupplement_value.disabled).toBe(true);
  expect(dialog.querySelector('[type=submit]').disabled).toBe(false);expect(dialog.querySelector('[data-settings-error]').textContent).toBe('Fiche occupée');
});

test('uncertain combined pricing writes block resubmission until versioned recovery',async()=>{
  api.data.saveSettings.mockRejectedValueOnce(Object.assign(Error('Réponse perdue'),{uncertain:true}));
  const dialog=await open('pricing');submit(dialog);await settle();submit(dialog);await settle();
  expect(api.data.saveSettings).toHaveBeenCalledTimes(1);expect(dialog.querySelector('[type=submit]').disabled).toBe(true);
  api.data.settingsContext.mockResolvedValueOnce({...settings(),version:'settings-v2'});
  dialog.querySelector('[data-settings-reload]').click();await settle();
  expect(api.reconcile).toHaveBeenCalledWith(91);expect(dialog.querySelector('[type=submit]').disabled).toBe(false);
  submit(dialog);await settle();expect(api.data.saveSettings.mock.calls[1][2].version).toBe('settings-v2');
});

test('pricing cannot create an editable form from missing authoritative prices',async()=>{
  api.data.settingsContext.mockResolvedValueOnce({...settings(),pricing:undefined});
  const dialog=await open('pricing');expect(dialog.querySelector('form')).toBeNull();expect(dialog.querySelector('[role=alert]').textContent).toContain('tarifs');
  expect(api.guardedAction).not.toHaveBeenCalled();
});

test('featured replacement names the current edition and cancellation cannot acquire or save',async()=>{
  const dialog=await open(),form=dialog.querySelector('form');form.elements.featured.click();api.confirm.mockResolvedValueOnce(false);submit(dialog);await settle();
  expect(api.confirm).toHaveBeenCalledWith('Choisir cette édition phare ?',expect.stringContaining('Atlas précédent'));
  expect(api.guardedAction).not.toHaveBeenCalled();expect(api.data.saveSettings).not.toHaveBeenCalled();expect(dialog.isConnected).toBe(true);expect(form.querySelector('[type=submit]').disabled).toBe(false);
});
