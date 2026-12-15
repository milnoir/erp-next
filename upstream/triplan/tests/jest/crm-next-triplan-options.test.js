// « Options Triplan » (#663): the WhatsApp message saved through the classic triplan_wa_group_message, the four other
// sections posted as their classic forms (unchanged admin-post handlers), the handler's flag read back and removed.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const form=(action,saved,over={})=>({canEdit:true,url:location.origin+'/wp-admin/admin-post.php',
  fields:{_wpnonce:'n-'+action,action,redirect_to:location.origin+'/CRM/triplan-options'},saved,error:'',...over});
const payload=(over={})=>({
  links:{editions:'/CRM/editions',destinations:'/CRM/destination'},
  whatsapp:{canEdit:true,message:'Bonjour {lead_first_name} : {group_link}',variables:[{key:'lead_first_name',label:'Prénom'},{key:'group_link',label:'Lien'}]},
  payment:{...form('triplan_save_booking_advance_options','booking_advance_saved',{error:'booking_advance_error'}),methods:['transfer'],transferMode:'manual_followup',
    singleSupplement:'0',avance:'350',avanceInternational:'',bank:{bank_name:'Banque',account_holder:'Triplan',rib:'0011',iban:'MA0011',reference_prefix:'TP'}},
  variables:{...form('triplan_save_site_variables','site_variables_saved'),groups:[{label:'Société',fields:[{key:'company_name',label:'Raison sociale',multiline:false,value:'Triplan SARL'},
    {key:'company_address',label:'Adresse',multiline:true,value:'1, rue X'}]}]},
  terms:{...form('triplan_save_booking_terms','booking_terms_saved'),content:'<p>CGV</p>'},
  legal:{...form('triplan_save_legal_notice','legal_notice_saved'),content:'<p>Mentions</p>'},...over});

describe('Triplan options page',()=>{
  let host,controller,transport,notice,confirm,post,state;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const mount=async(options={})=>{controller=window.TriplanNextTriplanOptions.mount(host,{transport,notice,confirm,post,...options});await controller.ready;await flush();};
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const save=async key=>{q('[data-opt-form="'+key+'"] [data-opt-save]').click();await flush();};
  const sent=()=>[...new FormData(post.mock.calls.at(-1)[0]).entries()];
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    history.replaceState(null,'','/CRM/triplan-options');
    window.eval(read('triplan-options-page.js'));
    state=payload();notice=jest.fn();confirm=jest.fn(async()=>true);post=jest.fn();
    transport={read:jest.fn(async(action,values)=>{
      if(action==='triplan_wa_group_message')return {message:values.message.trim()};
      return state;
    })};
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextTriplanOptions;delete window.TriplanRichEditor;});

  test('shows the five classic sections with their values as strings and the classic forms',async()=>{
    await mount({tab:'paiement'});
    expect(transport.read).toHaveBeenCalledWith('triplan_next_triplan_options',{operation:'read'},expect.any(AbortSignal),'POST',expect.objectContaining({object:true}));
    expect(all('[data-opt-tab]').map(tab=>text(tab.querySelector('span')))).toEqual(['WhatsApp','Paiement','Variables du site','CGV','Mentions légales']);
    expect(all('[data-opt-dirty]').every(marker=>marker.hidden)).toBe(true);
    expect(q('[data-opt-tab="paiement"]').getAttribute('aria-selected')).toBe('true');
    expect(q('#opt-panel-whatsapp').hidden).toBe(true);
    const pay=q('[data-opt-form="paiement"]');
    expect([pay.getAttribute('method'),pay.getAttribute('action')]).toEqual(['post',location.origin+'/wp-admin/admin-post.php']);
    expect(Object.fromEntries(all('[data-opt-form="paiement"] input[type="hidden"]').map(input=>[input.name,input.value])))
      .toEqual({_wpnonce:'n-triplan_save_booking_advance_options',action:'triplan_save_booking_advance_options',redirect_to:location.origin+'/CRM/triplan-options'});
    // « 0 » (free single room) and a blank international advance stay what they are.
    expect(q('#opt-single').value).toBe('0');
    expect(q('#opt-advance-international').value).toBe('');
    expect(q('[name="payment_methods[0]"]').checked).toBe(false);
    expect(q('[name="payment_methods[1]"]').checked).toBe(true);
    expect(q('[name="bank_transfer_mode"]:checked').value).toBe('manual_followup');
    expect(q('[name="bank_transfer[iban]"]').value).toBe('MA0011');
    // The classic form's browser checks (CrmNextTriplanOptionsTest asserts the classic side).
    expect(Object.fromEntries(all('[data-opt-form="paiement"] input:not([type="hidden"],[type="checkbox"],[type="radio"])')
      .map(input=>[input.name,[input.getAttribute('type'),input.getAttribute('min')??'',input.getAttribute('step')??'',input.required]]))).toEqual({
      group_trip_single_supplement:['number','0','0.01',false],avance:['number','0','1',true],avance_international:['number','0','1',false],
      'bank_transfer[bank_name]':['text','','',false],'bank_transfer[account_holder]':['text','','',false],'bank_transfer[rib]':['text','','',false],
      'bank_transfer[iban]':['text','','',false],'bank_transfer[reference_prefix]':['text','','',false]});
    expect([q('#opt-wa-message').maxLength,q('#opt-wa-message').required]).toEqual([4000,true]);
    expect(all('.opt-links a').map(link=>link.getAttribute('href'))).toEqual([location.origin+'/CRM/editions',location.origin+'/CRM/destination']);
    expect(q('[name="vars[company_address]"]').tagName).toBe('TEXTAREA');
    expect(text(q('[data-opt-form="variables"]'))).toContain('{{company_name}}');
    expect(q('[name="triplan_booking_terms_cgv"]').value).toBe('<p>CGV</p>');
    expect(q('[data-opt-form="mentions-legales"] [data-booking-terms-surface]').getAttribute('contenteditable')).toBe('true');
    expect(all('[data-opt-form] :disabled')).toHaveLength(0);
    q('[data-opt-tab="cgv"]').click();
    expect(location.search).toBe('?tab=cgv');
    expect(q('#opt-panel-cgv').hidden).toBe(false);
    q('[data-opt-tab="cgv"]').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}));
    expect(document.activeElement.dataset.optTab).toBe('mentions-legales');
    q('[data-opt-tab="mentions-legales"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
    expect(document.activeElement.dataset.optTab).toBe('whatsapp');
  });

  test('checks the WhatsApp message as the classic handler does, then saves it there',async()=>{
    await mount();
    const field=q('#opt-wa-message');
    await type(field,'Salut {inconnu} {group_link}');
    expect(q('[data-opt-tab="whatsapp"] [data-opt-dirty]').hidden).toBe(false);
    await save('whatsapp');
    expect(transport.read).toHaveBeenCalledTimes(1);
    expect(text(q('#opt-wa-error'))).toBe('Variable inconnue : {inconnu}.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    await type(field,'  Salut {lead_first_name} : {group_link}  ');
    expect(q('#opt-wa-error').hidden).toBe(true);
    await save('whatsapp');
    expect(transport.read).toHaveBeenLastCalledWith('triplan_wa_group_message',{message:'  Salut {lead_first_name} : {group_link}  '},undefined,'POST',expect.objectContaining({write:true,object:true}));
    expect(field.value).toBe('Salut {lead_first_name} : {group_link}');
    expect(text(q('[data-opt-form="whatsapp"] [data-opt-status]'))).toBe('Message enregistré.');
    expect(notice).toHaveBeenCalledWith('Message enregistré.','success');
    expect(controller.dirty()).toBe(false);
    transport.read.mockImplementationOnce(async()=>{throw Object.assign(new Error('Variable inconnue : {x}.'),{status:422});});
    await type(field,'Salut {group_link} !');
    await save('whatsapp');
    expect(text(q('#opt-wa-error'))).toBe('Variable inconnue : {x}.');
    expect(controller.dirty()).toBe(true);
    expect(window.TriplanNextTriplanOptions.messageProblem('Sans lien',['group_link'])).toBe('Le message doit contenir {group_link} et ne pas dépasser 4 000 caractères.');
  });

  test('posts the whole payment form as the classic page does, after checking it',async()=>{
    await mount({tab:'paiement'});
    await type(q('#opt-advance'),'');
    await save('paiement');
    expect(post).not.toHaveBeenCalled();
    await type(q('#opt-advance'),'600');
    expect(text(q('[data-opt-form="paiement"] [data-opt-status]'))).toBe('Modifications non enregistrées.');
    await save('paiement');
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe(q('[data-opt-form="paiement"]'));
    expect(sent()).toEqual([['_wpnonce','n-triplan_save_booking_advance_options'],['action','triplan_save_booking_advance_options'],['redirect_to',location.origin+'/CRM/triplan-options'],
      ['payment_methods[1]','transfer'],['bank_transfer_mode','manual_followup'],['group_trip_single_supplement','0'],['avance','600'],['avance_international',''],
      ['bank_transfer[bank_name]','Banque'],['bank_transfer[account_holder]','Triplan'],['bank_transfer[rib]','0011'],['bank_transfer[iban]','MA0011'],['bank_transfer[reference_prefix]','TP']]);
    const button=q('[data-opt-form="paiement"] [data-opt-save]');
    expect([button.getAttribute('aria-disabled'),text(button)]).toEqual(['true','Enregistrement…']);
    expect(controller.busy()).toBe(true);
    // The page leaves: the unsaved-changes guard stays quiet for this post.
    const leaving=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    await save('paiement');
    expect(post).toHaveBeenCalledTimes(1);
  });

  test('asks before a save reloads the page over another tab\'s draft',async()=>{
    await mount({tab:'variables'});
    await type(q('#opt-wa-message'),'Nouveau {group_link}');
    await type(q('[name="vars[company_name]"]'),'Triplan SA');
    confirm.mockResolvedValueOnce(false);
    await save('variables');
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Enregistrer cet onglet seulement ?',message:expect.stringContaining('« WhatsApp »')}));
    expect(post).not.toHaveBeenCalled();
    await save('variables');
    expect(sent()).toEqual(expect.arrayContaining([['vars[company_name]','Triplan SA'],['vars[company_address]','1, rue X']]));
  });

  test('copies the rich text before posting, asks before an empty one and refuses an unreadable one',async()=>{
    await mount({tab:'cgv'});
    const surface=q('[data-opt-form="cgv"] [data-booking-terms-surface]');
    window.TriplanRichEditor={init:jest.fn(),getContent:jest.fn(()=>'<p>Nouvelles CGV</p>'),isUploading:()=>false};
    surface.dispatchEvent(new Event('input',{bubbles:true}));await flush();
    expect(controller.dirty()).toBe(true);
    await save('cgv');
    expect(sent()).toEqual(expect.arrayContaining([['action','triplan_save_booking_terms'],['triplan_booking_terms_cgv','<p>Nouvelles CGV</p>']]));
    controller.destroy();post.mockClear();
    window.TriplanRichEditor.getContent=()=>'<p>&nbsp;</p>';
    await mount({tab:'mentions-legales'});
    confirm.mockResolvedValueOnce(false);
    await save('mentions-legales');
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Rétablir le texte par défaut ?'}));
    expect(post).not.toHaveBeenCalled();
    window.TriplanRichEditor.getContent=()=>{throw new Error('détruit');};
    await save('mentions-legales');
    expect(post).not.toHaveBeenCalled();
    expect(text(q('[data-opt-form="mentions-legales"] [data-opt-status]'))).toBe('Le texte n’a pas pu être lu. Rechargez la page avant d’enregistrer.');
  });

  test('reads the classic handler\'s flag on return, then removes it from the address',async()=>{
    history.replaceState(null,'','/CRM/triplan-options?booking_advance_saved=1');
    await mount();
    expect(q('[data-opt-tab="paiement"]').getAttribute('aria-selected')).toBe('true');
    expect(text(q('[data-opt-form="paiement"] [data-opt-status]'))).toBe('Les options de paiement ont été enregistrées.');
    expect(notice).toHaveBeenCalledWith('Les options de paiement ont été enregistrées.','success');
    expect(location.search).toBe('?tab=paiement');
    controller.destroy();
    history.replaceState(null,'','/CRM/triplan-options?tab=cgv&booking_advance_error=invalid');
    await mount();
    expect(text(q('[data-opt-form="paiement"] [data-opt-status]'))).toBe('Merci de saisir des montants valides pour les avances.');
    expect(q('[data-opt-form="paiement"] [data-opt-status]').dataset.tone).toBe('danger');
    expect(location.search).toBe('?tab=paiement');
    controller.destroy();
    history.replaceState(null,'','/CRM/triplan-options?legal_notice_saved=1');
    await mount();
    expect(q('[data-opt-tab="mentions-legales"]').getAttribute('aria-selected')).toBe('true');
    expect(location.search).toBe('?tab=mentions-legales');
  });

  test('keeps each section read-only without its handler\'s right or a same-origin address',async()=>{
    state=payload({whatsapp:{...payload().whatsapp,canEdit:false},
      payment:{...payload().payment,canEdit:false,url:'',fields:{}},
      variables:{...payload().variables,url:'https://ailleurs.example/wp-admin/admin-post.php'}});
    await mount();
    expect(q('#opt-wa-message').disabled).toBe(true);
    expect(q('[data-opt-form="whatsapp"] [data-opt-save]')).toBeNull();
    const pay=q('[data-opt-form="paiement"]');
    expect([pay.hasAttribute('action'),pay.hasAttribute('method')]).toEqual([false,false]);
    expect(pay.querySelectorAll('input[type="hidden"]')).toHaveLength(0);
    expect(all('[data-opt-form="paiement"] input:not(:disabled)')).toHaveLength(0);
    expect(text(pay.querySelector('.opt-readonly'))).toBe('Lecture seule. Votre rôle ne permet pas de modifier le paiement.');
    expect(q('[data-opt-form="variables"]').hasAttribute('action')).toBe(false);
    expect(text(q('[data-opt-form="variables"] .opt-readonly'))).toBe('Lecture seule. Seuls les administrateurs modifient cette section.');
    expect(q('[data-opt-form="cgv"] [data-opt-save]')).not.toBeNull();
    pay.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(post).not.toHaveBeenCalled();
  });

  test('shows a read failure and retries',async()=>{
    transport.read.mockRejectedValueOnce(new Error('Options Triplan indisponibles. Réessayez.'));
    await mount();
    expect(text(host)).toContain('Options Triplan indisponibles. Réessayez.');
    q('[data-opt-retry]').click();await controller.ready;await flush();
    expect(transport.read).toHaveBeenCalledTimes(2);
    expect(all('[data-opt-tab]')).toHaveLength(5);
  });
});
