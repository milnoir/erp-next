// « Marketing › Réglages » (#959): the module switch and the emergency stop, shown only as the server confirms them.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const state=extra=>({enabled:false,paused:false,sending:false,enabled_at:'',enabled_by:'',paused_at:'',paused_by:'',can_manage:true,can_stop:true,...extra});

describe('marketing settings page',()=>{
  let host,controller,request,confirm,notice;
  const mount=async()=>{controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm,notice});await controller.ready;await flush();};
  const toggle=()=>host.querySelector('[data-marketing="switch"]');
  const flip=async()=>{const input=toggle();input.checked=!input.checked;input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));
    request=jest.fn(async operation=>state());confirm=jest.fn(async()=>true);notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('starts switched off and says automatic messages do not depend on it',async()=>{
    await mount();
    expect(request).toHaveBeenCalledWith('read',expect.any(AbortSignal));
    expect(toggle().checked).toBe(false);
    expect(host.querySelector('[role="status"] .badge').textContent).toBe('Envois désactivés');
    expect(host.querySelector('h2')).toBeNull(); // The shell header holds the page title.
    expect(host.textContent).toContain('Les messages automatiques (confirmations, rappels, évaluations) n’en dépendent pas.');
    expect(host.querySelector('[data-marketing="pause"]').disabled).toBe(false);
  });

  test('turning sends on asks first and stays off when cancelled',async()=>{
    await mount();confirm.mockResolvedValueOnce(false);
    await flip();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Activer les envois marketing ?',confirmLabel:'Activer'}));
    expect(request).toHaveBeenCalledTimes(1);
    expect(toggle().checked).toBe(false);

    request.mockImplementation(async operation=>state({enabled:true,sending:true,enabled_at:'2026-12-08T13:00:00+00:00',enabled_by:'Admin Triplan'}));
    await flip();
    expect(request).toHaveBeenLastCalledWith('enable',expect.any(AbortSignal));
    expect(toggle().checked).toBe(true);
    expect(host.querySelector('.badge').textContent).toBe('Envois activés');
    expect(host.textContent).toContain('par Admin Triplan');
    expect(notice).toHaveBeenCalledWith('Envois marketing activés.');
  });

  test('the emergency stop acts at once; resuming asks first',async()=>{
    request.mockResolvedValueOnce(state({enabled:true,sending:true}));
    await mount();
    request.mockResolvedValueOnce(state({enabled:true,paused:true,paused_at:'2026-12-08T13:05:00+00:00',paused_by:'Admin Triplan'}));
    host.querySelector('[data-marketing="pause"]').click();await flush();
    expect(confirm).not.toHaveBeenCalled();
    expect(request).toHaveBeenLastCalledWith('pause',expect.any(AbortSignal));
    expect(host.querySelector('.badge').textContent).toBe('Envois arrêtés');
    expect(host.querySelector('.marketing-settings-card.is-stopped')).not.toBeNull();
    expect(host.textContent).toContain('Aucun envoi marketing ne part avant la reprise.');

    request.mockResolvedValueOnce(state({enabled:true,sending:true}));
    host.querySelector('[data-marketing="resume"]').click();await flush();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Reprendre les envois marketing ?'}));
    expect(request).toHaveBeenLastCalledWith('resume',expect.any(AbortSignal));
    expect(host.querySelector('[data-marketing="pause"]')).not.toBeNull();
  });

  test('a refused change keeps the saved state and shows why',async()=>{
    await mount();
    request.mockRejectedValueOnce(Error('Vous n’avez pas le droit de gérer les réglages marketing.'));
    await flip();
    expect(toggle().checked).toBe(false);
    expect(host.querySelector('[role="alert"]').textContent).toBe('Vous n’avez pas le droit de gérer les réglages marketing.');
    expect(notice).not.toHaveBeenCalled();
  });

  test('without the rights the controls are disabled and explain who can act',async()=>{
    request.mockResolvedValueOnce(state({enabled:true,paused:true,can_manage:false,can_stop:true}));
    await mount();
    expect(toggle().disabled).toBe(true);
    expect(host.querySelector('[data-marketing="resume"]').disabled).toBe(true);
    expect(host.textContent).toContain('Seule une personne qui gère les réglages marketing peut reprendre les envois.');
  });

  // Weekly cap (#960): its own part, so a typed value survives the switch.
  test('the weekly cap is saved on its own and a refused value stays typed with its reason',async()=>{
    request.mockImplementation(async operation=>state({weekly_cap:2}));
    await mount();
    const cap=()=>host.querySelector('[name="weekly_cap"]');
    expect(host.querySelector('#marketing-cap-title').textContent).toBe('Plafond de sollicitations');
    expect(host.textContent).toContain('Au plus 2 messages marketing par personne sur 7 jours, email et WhatsApp confondus.');
    expect(cap().value).toBe('2');
    cap().value='5';
    await flip(); // The switch redraws its own part only.
    expect(cap().value).toBe('5');

    request.mockImplementation(async operation=>{if(operation==='weekly_cap')throw Error('Choisissez un plafond entre 1 et 14 messages par semaine.');return state();});
    cap().value='20';host.querySelector('[data-cap-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(request).toHaveBeenLastCalledWith('weekly_cap',expect.any(AbortSignal),{weekly_cap:'20'});
    expect(host.querySelector('.marketing-cap [role="alert"]').textContent).toContain('entre 1 et 14');
    expect(cap().value).toBe('20');

    request.mockImplementation(async operation=>state({weekly_cap:3,weekly_cap_at:'2026-12-08T13:00:00+00:00',weekly_cap_by:'Admin Triplan'}));
    cap().value='3';host.querySelector('[data-cap-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(notice).toHaveBeenLastCalledWith('Plafond enregistré.');
    expect(host.textContent).toContain('Au plus 3 messages marketing');
    expect(host.querySelector('.marketing-cap .marketing-settings-meta').textContent).toMatch(/^Modifié le .+ par Admin Triplan$/);
    expect(host.querySelector('.marketing-cap [role="alert"]')).toBeNull();
    expect(document.activeElement).toBe(cap());
  });

  // The marketing emails' daily cap (#975 part 4): empty means none, so a typing mistake must never remove it.
  test('the daily email cap is saved apart from the weekly one, and removing it asks first',async()=>{
    await mount();
    const cap=()=>host.querySelector('[name="email_daily_cap"]'),card=()=>host.querySelector('[data-cap="email_daily_cap"]');
    const send=async value=>{cap().value=value;card().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
    expect(card().querySelector('h3').textContent).toBe('Plafond quotidien des emails');
    expect(card().textContent).toContain('Aucun plafond : une campagne email part sans limite par jour.');
    expect([cap().value,cap().placeholder,cap().required]).toEqual(['','Aucun plafond',false]);
    host.querySelector('[name="weekly_cap"]').value='5';
    request.mockImplementation(async()=>state({email_daily_cap:1500,email_daily_cap_at:'2026-12-22T13:00:00+00:00',email_daily_cap_by:'Admin Triplan'}));
    await send('1500');
    expect(request).toHaveBeenLastCalledWith('email_daily_cap',expect.any(AbortSignal),{email_daily_cap:'1500'});
    expect(notice).toHaveBeenLastCalledWith('Plafond des emails enregistré.');
    expect(card().textContent.replace(/\s/g,' ')).toContain('Au plus 1 500 emails marketing au grand public sur 24 heures, toutes campagnes confondues.');
    expect(card().querySelector('.marketing-settings-meta').textContent).toMatch(/^Modifié le .+ par Admin Triplan$/);
    expect(host.querySelector('[name="weekly_cap"]').value).toBe('5'); // Typed, not saved: still there.
    expect(document.activeElement).toBe(cap());

    // The browser gives '' for a number it cannot read.
    const calls=request.mock.calls.length;
    Object.defineProperty(cap(),'validity',{configurable:true,value:{badInput:true}});
    await send('');
    expect(card().querySelector('[role="alert"]').textContent).toBe('Saisissez un nombre entier.');
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(false);
    await send('');
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Retirer le plafond quotidien ?',confirmLabel:'Retirer'}));
    expect(request.mock.calls).toHaveLength(calls);
    expect(cap().value).toBe('1500');
    request.mockImplementation(async()=>state());
    await send('');
    expect(request).toHaveBeenLastCalledWith('email_daily_cap',expect.any(AbortSignal),{email_daily_cap:''});
    expect(card().textContent).toContain('Aucun plafond');
  });

  // The emails to companies (#1311) have their own cap.
  test('the companies’ daily cap is saved apart from the public one',async()=>{
    await mount();
    const card=()=>host.querySelector('[data-cap="business_daily_cap"]');
    expect(card().querySelector('h3').textContent).toBe('Plafond quotidien des emails aux entreprises');
    request.mockImplementation(async()=>state({business_daily_cap:20,business_daily_cap_at:'2026-12-25T13:00:00+00:00',business_daily_cap_by:'Admin Triplan'}));
    card().querySelector('input').value='20';card().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(request).toHaveBeenLastCalledWith('business_daily_cap',expect.any(AbortSignal),{business_daily_cap:'20'});
    expect(card().textContent).toContain('Au plus 20 emails aux entreprises sur 24 heures');
    expect(host.querySelector('[data-cap="email_daily_cap"]').textContent).toContain('Aucun plafond');
  });

  test('without the settings right the cap is shown, not editable',async()=>{
    request.mockResolvedValueOnce(state({can_manage:false,weekly_cap:1}));
    await mount();
    expect(host.querySelector('[data-cap-form]')).toBeNull();
    expect(host.textContent).toContain('Au plus 1 message marketing par personne');
  });

  test('a failed first read rejects so the page can offer a retry',async()=>{
    request.mockRejectedValueOnce(Error('Vous n’avez pas accès aux réglages marketing.'));
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm,notice});
    await expect(controller.ready).rejects.toThrow('Vous n’avez pas accès aux réglages marketing.');
  });

  // Email delivery service (#971): the site's server or Amazon SES, administrators only.
  describe('email delivery service',()=>{
    const admin=extra=>state({can_configure_delivery:true,...extra});
    const blank={from_email:'',from_name:'',reply_to:'',configuration_set:''};
    const view=extra=>({provider:'site',region:'eu-west-3',fallback:true,ready:false,username:'',password_set:false,
      regions:{'eu-west-3':'Europe (Paris)','eu-west-1':'Europe (Irlande)'},
      health:{ses_ok_at:'',ses_failed_at:'',ses_error:'',fallback_at:'',fallback_count:0,blocked_at:'',blocked_reason:''},
      streams:{transactional:{...blank},marketing:{...blank}},...extra});
    const routes=handlers=>jest.fn(async(operation,signal,fields)=>{if(!handlers[operation])throw Error('unexpected '+operation);return handlers[operation](fields);});
    const form=()=>host.querySelector('[data-delivery-form]');
    const type=(name,value)=>{form().elements[name].value=value;};
    const submit=async()=>{form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};

    test('shows only to administrators who configure it',async()=>{
      await mount();
      expect(request).not.toHaveBeenCalledWith('delivery',expect.anything());
      expect(host.querySelector('[data-part="delivery"]').innerHTML).toBe('');
    });

    test('moving to Amazon SES asks first; a refusal keeps the draft but never the password',async()=>{
      const save=jest.fn().mockRejectedValueOnce(Error('Pour utiliser Amazon SES, renseignez l’identifiant et le mot de passe SMTP et l’adresse d’expédition des messages automatiques.'));
      request=routes({read:()=>admin(),delivery:()=>view(),delivery_save:save});
      await mount();
      expect(host.querySelector('#marketing-delivery-title').textContent).toBe('Service d’envoi des emails');
      expect(host.textContent).toContain('Les emails partent par le serveur actuel du site.');
      type('provider','ses');type('username','AKIASMTPUSER');type('password','secret');type('marketing.from_email','bonjour@news.triplan.ma');
      confirm.mockResolvedValueOnce(false);
      await submit();
      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Faire partir tous les emails par Amazon SES ?'}));
      expect(save).not.toHaveBeenCalled();

      await submit();
      expect(save).toHaveBeenCalledWith(expect.objectContaining({provider:'ses',region:'eu-west-3',username:'AKIASMTPUSER',password:'secret',fallback:'1'}));
      expect(JSON.parse(save.mock.calls[0][0].streams).marketing.from_email).toBe('bonjour@news.triplan.ma');
      expect(save.mock.calls[0][0]).not.toHaveProperty('testStream');
      expect(host.querySelector('[data-part="delivery"] [role="alert"]').textContent).toContain('renseignez l’identifiant');
      expect([form().elements.provider.value,form().elements['marketing.from_email'].value,form().elements.password.value]).toEqual(['ses','bonjour@news.triplan.ma','']);
      expect(notice).not.toHaveBeenCalled();

      save.mockResolvedValueOnce(view({provider:'ses',ready:true,username:'AKIASMTPUSER',password_set:true}));
      type('password','secret');type('transactional.from_email','reservations@mail.triplan.ma');
      await submit();
      expect(notice).toHaveBeenCalledWith('Service d’envoi enregistré.');
      expect(host.querySelector('[data-part="delivery"] [role="alert"]')).toBeNull();
      expect(form().elements.password.value).toBe('');
      expect(form().elements.password.placeholder).toBe('Enregistré, laisser vide pour le garder');
    });

    test('a test says how it left and keeps what was typed',async()=>{
      const send=jest.fn(async()=>({sent:false,via:'blocked',error:'marketing_without_ses'}));
      request=routes({read:()=>admin(),delivery:()=>view(),delivery_test:send});
      await mount();
      type('transactional.from_name','Triplan Réservations');type('test_stream','marketing');
      host.querySelector('[data-delivery-test]').click();await flush();
      expect(send).toHaveBeenCalledWith({stream:'marketing'});
      expect(host.querySelector('.marketing-delivery-result').textContent).toBe('Test bloqué : Amazon SES n’est pas configuré.');
      expect([form().elements['transactional.from_name'].value,form().elements.test_stream.value]).toEqual(['Triplan Réservations','marketing']);
      expect(document.activeElement).toBe(host.querySelector('[data-delivery-test]'));

      send.mockResolvedValueOnce({sent:true,via:'fallback',error:'SMTP Error: Daily message quota exceeded'});
      type('test_stream','transactional');
      host.querySelector('[data-delivery-test]').click();await flush();
      expect(send).toHaveBeenLastCalledWith({stream:'transactional'});
      expect(host.querySelector('.marketing-delivery-result').textContent).toBe('Amazon SES a refusé le test (SMTP Error: Daily message quota exceeded) ; il est parti par le serveur actuel.');
    });

    test('the health lines make an outage visible',async()=>{
      request=routes({read:()=>admin(),delivery:()=>view({provider:'ses',ready:true,health:{ses_ok_at:'2026-12-08T10:00:00+00:00',
        ses_failed_at:'2026-12-08T11:00:00+00:00',ses_error:'SMTP Error: Throttling',fallback_at:'2026-12-08T11:00:00+00:00',fallback_count:2,
        blocked_at:'2026-12-08T12:00:00+00:00',blocked_reason:'marketing_stopped'}})});
      await mount();
      const text=host.querySelector('[data-part="delivery"]').textContent;
      expect(text).toContain('Dernier envoi par Amazon SES le');
      expect(text).toContain(' : SMTP Error: Throttling.');
      expect(text).toContain('2 envois de secours par le serveur actuel');
      expect(text).toContain('(envois marketing désactivés ou arrêtés)');
      expect(text).not.toContain('Les emails partent par le serveur actuel');
    });

    test('the events part gives the address to subscribe and what Amazon SES reported',async()=>{
      const save=jest.fn(async fields=>view({events_topic_arn:fields.events_topic_arn}));
      request=routes({read:()=>admin(),delivery:()=>view({events_url:'https://staging.triplan.ma/wp-admin/admin-post.php?action=triplan_ses_events'}),delivery_save:save});
      await mount();
      const address=form().elements.events_url;
      expect([address.value,address.readOnly]).toEqual(['https://staging.triplan.ma/wp-admin/admin-post.php?action=triplan_ses_events',true]);
      expect(host.textContent).not.toContain('Aucun événement reçu');

      type('events_topic_arn','arn:aws:sns:eu-west-3:123456789012:triplan-ses-events');
      await submit();
      expect(save).toHaveBeenCalledWith(expect.objectContaining({events_topic_arn:'arn:aws:sns:eu-west-3:123456789012:triplan-ses-events'}));
      expect(form().elements.events_topic_arn.value).toBe('arn:aws:sns:eu-west-3:123456789012:triplan-ses-events');
      expect(host.textContent).toContain('Aucun événement reçu pour l’instant.');

      controller.destroy();
      request=routes({read:()=>admin(),delivery:()=>view({events_topic_arn:'arn:aws:sns:eu-west-3:123456789012:triplan-ses-events',
        health:{...view().health,subscribed_at:'2026-12-08T09:00:00+00:00'},
        events:{last_received_at:'2026-12-08T10:00:00+00:00',counts:{delivery:1200,bounce:3,complaint:1,open:410,click:52}}})});
      await mount();
      const text=host.querySelector('[data-part="delivery"]').textContent;
      expect(text).toContain('Abonnement SNS confirmé le');
      expect(text).toContain('Dernier événement reçu le');
      expect(text.replace(/\s/g,' ')).toContain('30 derniers jours : 1 200 remis, 3 rebonds, 1 plainte, 410 ouvertures, 52 clics.');
    });

    test('a failed load offers a retry',async()=>{
      let fail=true;
      request=routes({read:()=>admin(),delivery:()=>{if(fail)throw Error('Réglages marketing indisponibles. Réessayez.');return view();}});
      await mount();
      expect(host.querySelector('[data-part="delivery"] [role="alert"]').textContent).toBe('Réglages marketing indisponibles. Réessayez.');
      fail=false;host.querySelector('[data-delivery-retry]').click();await flush();
      expect(form()).not.toBeNull();
    });
  });

  // WhatsApp numbers (#1242): the « Clés API » number for automations, added numbers for conversations.
  describe('WhatsApp numbers',()=>{
    const automation={id:'123456789',account:'111222333',name:'Automatisations',role:'automations',role_label:'Automatisations',source:'keys',number:'+1 555-662-5211'};
    const chat={id:'555000111',account:'2139466386614849',name:'Chat équipe',role:'conversations',role_label:'Conversations',source:'settings',number:'+1 555-662-0000'};
    const numbers=extra=>({numbers:[automation],roles:{conversations:'Conversations',automations:'Automatisations'},can_manage:true,max:10,automation_configured:true,unknown:null,...extra});
    const part=()=>host.querySelector('[data-part="numbers"]');

    test('the automation number comes from the keys; a number is added after the server checks it',async()=>{
      request.mockImplementation(async operation=>state({whatsapp_numbers:numbers()}));
      await mount();
      expect(request).toHaveBeenCalledTimes(1);
      expect(part().textContent).toContain('Défini dans « Clés API ».');
      expect(part().querySelector('[data-number-remove]')).toBeNull();
      const form=()=>part().querySelector('[data-number-form]');
      form().elements.id.value='555000111';form().elements.account.value='2139466386614849';form().elements.name.value='Chat équipe';

      request.mockImplementation(async operation=>{if(operation==='number_save')throw Error('Meta ne trouve pas ce numéro dans ce compte WhatsApp.');return state();});
      form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(request).toHaveBeenLastCalledWith('number_save',expect.any(AbortSignal),{id:'555000111',account:'2139466386614849',name:'Chat équipe'});
      expect(part().querySelector('[role="alert"]').textContent).toContain('Meta ne trouve pas ce numéro');
      expect(form().elements.id.value).toBe('555000111');

      request.mockImplementation(async operation=>({...numbers({numbers:[automation,chat]}),message:'Numéro ajouté.'}));
      form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(notice).toHaveBeenLastCalledWith('Numéro ajouté.');
      expect([...part().querySelectorAll('.marketing-number strong')].map(node=>node.textContent)).toEqual(['Automatisations','Chat équipe']);
      expect(part().textContent).toContain('+1 555-662-0000');
      expect(form().elements.id.value).toBe('');

      request.mockImplementation(async operation=>({...numbers(),message:'Numéro retiré.'}));
      part().querySelector('[data-number-remove="555000111"]').click();await flush();
      expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Retirer ce numéro ?'}));
      expect(request).toHaveBeenLastCalledWith('number_remove',expect.any(AbortSignal),{id:'555000111'});
      expect(part().querySelectorAll('.marketing-number')).toHaveLength(1);
    });

    test('an unknown number is reported; without the right the list is read only',async()=>{
      request.mockResolvedValueOnce(state({whatsapp_numbers:numbers({numbers:[automation,chat],can_manage:false,unknown:{id:'777000777',count:2,at:'14/12/2026 10:00'}})}));
      await mount();
      expect(part().textContent).toContain('Numéro inconnu ignoré : 777000777 (2 messages ou statuts), le dernier le 14/12/2026 10:00.');
      expect(part().querySelector('[data-number-form]')).toBeNull();
      expect(part().querySelector('[data-number-remove]')).toBeNull();
    });
  });
});

// Inbox assignment rules (#981 part 2): administrators choose the product, channel and turn people and the cap.
describe('inbox assignment rules',()=>{
  let host,controller,request,notice;
  const rules=extra=>({enabled:false,revision:3,can_manage:true,cap:0,turns:[32],updated_at:'',updated_by:'',
    people:[{id:31,name:'Karim Benali'},{id:32,name:'Salma Idrissi'}],former:[{id:33,name:'Omar Ancien'}],
    products:[{key:'group_trip',label:'Voyage de groupe',user:31},{key:'activity',label:'Activité',user:0}],
    channels:[{key:'whatsapp:555',label:'WhatsApp · Chat équipe',user:33},{key:'instagram',label:'Instagram',user:0}],...extra});
  const card=()=>host.querySelector('.marketing-inbox-rules');
  const mount=async data=>{
    request=jest.fn(async operation=>operation==='read'?{...state(),inbox_rules:data}:data);
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm:jest.fn(async()=>true),notice});await controller.ready;await flush();
  };
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('shows the order of the rules, the saved people and an inactive person still named',async()=>{
    await mount(rules());
    expect(card().querySelector('h3').textContent).toBe('Attribution des conversations Désactivée');
    expect(card().textContent).toContain('commercial responsable du lead, produit, canal, puis tour de rôle. Si la personne est absente (congé approuvé), un collègue présent prend le relais');
    expect(card().textContent).toContain('2 commerciaux peuvent être choisis');
    const form=card().querySelector('[data-rules-form]');
    expect(form.elements.enabled.checked).toBe(false);
    expect(form.elements['product.group_trip'].value).toBe('31');
    expect([...form.elements['channel.whatsapp:555'].options].map(o=>o.textContent)).toEqual(['Personne','Karim Benali','Salma Idrissi','Omar Ancien (inactif)']);
    expect(form.elements['channel.whatsapp:555'].value).toBe('33');
    expect([...form.querySelectorAll('[name="turn"]')].map(i=>[i.value,i.checked])).toEqual([['31',false],['32',true]]);
    expect(form.elements.cap.value).toBe('');
  });

  test('saving sends every rule with the revision; a refusal keeps what was chosen',async()=>{
    await mount(rules());
    const form=card().querySelector('[data-rules-form]');
    form.elements.enabled.checked=true;form.elements['product.activity'].value='32';form.elements['channel.instagram'].value='31';
    form.querySelector('[name="turn"][value="31"]').checked=true;form.elements.cap.value='0';
    request.mockRejectedValueOnce(Error('Plafond : un nombre de 1 à 500, ou vide pour aucun plafond.'));
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect(operation).toBe('inbox_rules_save');
    expect(fields.revision).toBe('3');
    expect(JSON.parse(fields.rules)).toEqual({enabled:true,products:{group_trip:31,activity:32},channels:{'whatsapp:555':33,instagram:31},turns:[31,32],cap:'0'});
    expect(card().querySelector('[role="alert"]').textContent).toBe('Plafond : un nombre de 1 à 500, ou vide pour aucun plafond.');
    expect(document.activeElement).toBe(card().querySelector('[role="alert"]'));
    const kept=card().querySelector('[data-rules-form]');
    expect([kept.elements.enabled.checked,kept.elements['product.activity'].value,kept.elements.cap.value]).toEqual([true,'32','0']);

    request.mockResolvedValueOnce(rules({enabled:true,revision:4,cap:12,turns:[31,32],updated_at:'2026-12-21T16:00:00+01:00',updated_by:'Nadia Admin'}));
    kept.elements.cap.value='12';kept.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(notice).toHaveBeenCalledWith('Règles d’attribution enregistrées.');
    expect(card().querySelector('h3 .badge').textContent).toBe('Activée');
    expect(card().textContent).toContain('par Nadia Admin');
    expect(card().querySelector('[data-rules-form]').elements.cap.value).toBe('12');
  });

  test('others read the rules without changing them, and an empty team says what to do',async()=>{
    await mount(rules({can_manage:false,people:[],former:[]}));
    const form=card().querySelector('[data-rules-form]');
    expect([...form.querySelectorAll('select,input')].every(control=>control.disabled)).toBe(true);
    expect(form.querySelector('[type="submit"]')).toBeNull();
    expect(card().textContent).toContain('Réservé aux administrateurs qui gèrent les réglages marketing.');
    expect(card().textContent).toContain('Aucun commercial ne peut être choisi : donnez la page « Boîte de réception » au rôle Commercial.');
  });
});

describe('inbox response times',()=>{
  let host,controller,request,notice;
  const targets=extra=>({escalation:4,revision:2,can_manage:true,updated_at:'',updated_by:'',
    targets:[{key:'whatsapp',label:'WhatsApp',minutes:15},{key:'instagram',label:'Instagram',minutes:60},{key:'messenger',label:'Messenger',minutes:0}],...extra});
  const card=()=>host.querySelector('.marketing-inbox-delays');
  const mount=async data=>{
    request=jest.fn(async operation=>operation==='read'?{...state(),inbox_delays:data}:data);
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm:jest.fn(async()=>true),notice});await controller.ready;await flush();
  };
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('shows a target per channel and saves them with the revision; a refusal keeps what was typed',async()=>{
    await mount(targets());
    let form=card().querySelector('[data-delays-form]');
    expect([...form.querySelectorAll('input')].map(input=>[input.name,input.value])).toEqual([['whatsapp','15'],['instagram','60'],['messenger','']]);
    expect(card().textContent).toContain('sans réponse après 4 fois ce délai, les administrateurs aussi');
    form.elements.whatsapp.value='0';
    request.mockRejectedValueOnce(Error('Objectif WhatsApp : de 1 à 10 080 minutes (7 jours), ou vide pour aucun.'));
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect([operation,fields.revision,JSON.parse(fields.targets)]).toEqual(['inbox_delays_save','2',{whatsapp:'0',instagram:'60',messenger:''}]);
    expect(document.activeElement).toBe(card().querySelector('[role="alert"]'));
    form=card().querySelector('[data-delays-form]');expect(form.elements.whatsapp.value).toBe('0');
    request.mockResolvedValueOnce(targets({revision:3,targets:[{key:'whatsapp',label:'WhatsApp',minutes:30}],updated_at:'2026-12-23T10:00:00+01:00',updated_by:'Nadia Admin'}));
    form.elements.whatsapp.value='30';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(notice).toHaveBeenCalledWith('Délais de réponse enregistrés.');
    expect([card().querySelector('input').value,card().querySelector('[role="alert"]')]).toEqual(['30',null]);
    expect(card().textContent).toContain('par Nadia Admin');
  });

  test('others read the targets without changing them',async()=>{
    await mount(targets({can_manage:false}));
    expect([...card().querySelectorAll('input')].every(input=>input.disabled)).toBe(true);
    expect(card().querySelector('[type="submit"]')).toBeNull();
    expect(card().textContent).toContain('Réservé aux administrateurs');
  });
});

describe('satisfaction question of a resolved conversation',()=>{
  let host,controller,request,notice;
  const survey=extra=>({enabled:false,revision:2,delay_minutes:2,period_days:30,test_minutes:0,can_manage:true,updated_at:'',updated_by:'',...extra});
  const card=()=>host.querySelector('.marketing-inbox-survey');
  const mount=async data=>{
    request=jest.fn(async operation=>operation==='read'?{...state(),inbox_survey:data}:data);
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm:jest.fn(async()=>true),notice});await controller.ready;await flush();
  };
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('turns it on; a refusal keeps the choice',async()=>{
    await mount(survey());
    const send=async()=>{card().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
    expect([card().querySelector('.badge').textContent,card().querySelector('[name="enabled"]').checked]).toEqual(['Désactivée',false]);
    expect(card().textContent).toContain('2 minutes après « Résolue »');
    expect(card().textContent).not.toContain('Hors production');
    card().querySelector('[name="enabled"]').checked=true;
    request.mockRejectedValueOnce(Error('Ces réglages ont changé.'));
    await send();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect([operation,fields.revision,JSON.parse(fields.survey)]).toEqual(['inbox_survey_save','2',{enabled:true}]);
    expect([document.activeElement,card().querySelector('[name="enabled"]').checked]).toEqual([card().querySelector('[role="alert"]'),true]);
    request.mockResolvedValueOnce(survey({enabled:true,revision:3,test_minutes:10,updated_at:'2026-12-24T10:00:00+01:00',updated_by:'Nadia <b>Admin</b>'}));
    await send();
    expect(notice).toHaveBeenCalledWith('Question de satisfaction activée.');
    expect([card().querySelector('.badge').textContent,card().querySelector('[role="alert"]'),card().querySelector('b')]).toEqual(['Activée',null,null]);
    expect(card().textContent).toContain('de nouveau après 10 minutes');
  });

  test('others read it without changing it',async()=>{
    await mount(survey({can_manage:false,enabled:true}));
    expect([card().querySelector('[name="enabled"]').disabled,card().querySelector('[type="submit"]')]).toEqual([true,null]);
    expect(card().textContent).toContain('Réservé aux administrateurs');
  });
});

describe('lead score',()=>{
  let host,controller,request,notice;
  const score=extra=>({base:50,threshold:60,wait_hours:1,revision:4,can_manage:true,updated_at:'',updated_by:'',kinds:{group_trip:'Voyages de groupe',activity:'Activités'},periods:{90:'90 jours',365:'12 mois'},
    groups:[{label:'Origine',rules:[{id:'loyal',label:'A déjà fait <b>2 voyages</b>',points:20,default:20,compared:true},{id:'ad',label:'Venu d’une publicité',points:-10,default:-10,compared:true}]},
      {label:'Engagement',rules:[{id:'replied',label:'Nous a écrit',points:10,default:10,compared:false}]}],...extra});
  const report=extra=>({days:90,kind:'group_trip',from:'2026-09-18',to:'2026-12-17',count:40,paid:20,bands:[{from:75,to:100,count:10,paid:9},{from:0,to:44,count:0,paid:0}],rules:{loyal:{count:8,paid:7}},...extra});
  const card=()=>host.querySelector('.marketing-lead-score'),field=name=>card().querySelector('[name="'+name+'"]'),text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const mount=async data=>{
    request=jest.fn(async operation=>operation==='read'?{...state(),lead_score:data}:operation==='lead_score_report'?report():data);
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm:jest.fn(async()=>true),notice});await controller.ready;await flush();
  };
  const submit=async()=>{card().querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('changes the points; an empty box is never sent as 0 and a refusal keeps what was typed',async()=>{
    await mount(score());
    expect([field('points.loyal').value,field('points.ad').value,field('threshold').value,field('wait_hours').value]).toEqual(['20','-10','60','1']);
    expect(card().querySelector('b')).toBeNull();
    field('points.ad').value='';await submit();
    expect(request).toHaveBeenCalledTimes(1);expect(text(card().querySelector('[role="alert"]'))).toBe('Saisissez un nombre entier dans chaque case.');
    field('points.ad').value='-15';field('threshold').value='65';request.mockRejectedValueOnce(Error('Le score a changé entre-temps.'));await submit();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect([operation,fields.revision,JSON.parse(fields.score)]).toEqual(['lead_score_save','4',{points:{loyal:'20',ad:'-15',replied:'10'},threshold:'65',wait_hours:'1'}]);
    expect([document.activeElement,field('points.ad').value,field('threshold').value]).toEqual([card().querySelector('[role="alert"]'),'-15','65']);
    await submit();
    expect(notice).toHaveBeenCalledWith('Score des leads enregistré.');expect(card().querySelector('[role="alert"]')).toBeNull();
  });

  test('compares the points on the page with the paid requests; a changed point removes the outdated table',async()=>{
    await mount(score());field('points.loyal').value='30';
    card().querySelector('[data-score-compare]').click();await flush();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect([operation,JSON.parse(fields.points).loyal,fields.kind,fields.days]).toEqual(['lead_score_report','30','group_trip','90']);
    expect([...card().querySelectorAll('tbody tr')].map(text)).toEqual(['75 à 1001090 %','0 à 440—']);
    expect(text(card().querySelector('tfoot'))).toBe('Toutes4050 %');
    expect([...card().querySelectorAll('.marketing-score-rule small')].map(text)).toEqual(['88 % payées sur 8']);
    expect(field('points.loyal').value).toBe('30');
    field('points.loyal').dispatchEvent(new Event('input',{bubbles:true}));
    expect([card().querySelector('table'),card().querySelectorAll('.marketing-score-rule small').length]).toEqual([null,1]);
    field('days').dispatchEvent(new Event('change',{bubbles:true}));
    expect(card().querySelectorAll('.marketing-score-rule small')).toHaveLength(0);
  });

  test('others read the rules without changing them',async()=>{
    await mount(score({can_manage:false}));
    expect([field('points.loyal').disabled,card().querySelector('[type="submit"]'),card().querySelector('[data-score-compare]')]).toEqual([true,null,null]);
    expect(card().textContent).toContain('Réservé aux administrateurs');
  });
});

describe('first automatic answer on WhatsApp',()=>{
  let host,controller,request,notice;
  const welcome=extra=>({enabled:false,text:'Bonjour {{prenom}}, que cherchez-vous ?',revision:4,choices:['Voyage en groupe','Parler à un conseiller'],text_max:600,silence_days:30,test_minutes:0,
    can_manage:true,updated_at:'',updated_by:'',...extra});
  const card=()=>host.querySelector('.marketing-inbox-welcome');
  const mount=async data=>{
    request=jest.fn(async operation=>operation==='read'?{...state(),inbox_welcome:data}:data);
    controller=window.TriplanNextMarketingSettings.mount(host,{request,confirm:jest.fn(async()=>true),notice});await controller.ready;await flush();
  };
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('marketing-settings.js'));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextMarketingSettings;});

  test('turns it on with its message; a refusal keeps what was typed',async()=>{
    await mount(welcome());
    let form=card().querySelector('[data-welcome-form]');
    expect([card().querySelector('.badge').textContent,form.elements.enabled.checked,form.elements.text.value]).toEqual(['Désactivée',false,'Bonjour {{prenom}}, que cherchez-vous ?']);
    expect(card().textContent).toContain('après 30 jours de silence');
    expect(card().textContent).toContain('avec 2 choix : Voyage en groupe, Parler à un conseiller.');
    expect(card().textContent).not.toContain('Hors production');
    form.elements.enabled.checked=true;form.elements.text.value='<b>Salam</b> {{nom}}';
    request.mockRejectedValueOnce(Error('Variable inconnue : {{nom}}. Seule {{prenom}} est possible.'));
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    const [operation,,fields]=request.mock.calls.at(-1);
    expect([operation,fields.revision,JSON.parse(fields.welcome)]).toEqual(['inbox_welcome_save','4',{enabled:true,text:'<b>Salam</b> {{nom}}'}]);
    expect(document.activeElement).toBe(card().querySelector('[role="alert"]'));
    form=card().querySelector('[data-welcome-form]');
    expect([form.elements.enabled.checked,form.elements.text.value,card().querySelector('b')]).toEqual([true,'<b>Salam</b> {{nom}}',null]);
    form.elements.text.value='Salam {{prenom}}';
    request.mockResolvedValueOnce(welcome({enabled:true,text:'Salam {{prenom}}',revision:5,test_minutes:10,updated_at:'2026-12-24T10:00:00+01:00',updated_by:'Nadia Admin'}));
    form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(notice).toHaveBeenCalledWith('Réponse automatique activée.');
    expect([card().querySelector('.badge').textContent,card().querySelector('[role="alert"]')]).toEqual(['Activée',null]);
    expect(card().textContent).toContain('par Nadia Admin');
    expect(card().textContent).toContain('de nouveau après 10 minutes de silence');
  });

  test('others read it without changing it',async()=>{
    await mount(welcome({can_manage:false,enabled:true}));
    expect([...card().querySelectorAll('input,textarea')].every(input=>input.disabled)).toBe(true);
    expect(card().querySelector('[type="submit"]')).toBeNull();
    expect(card().textContent).toContain('Réservé aux administrateurs');
  });

  const forms=(state,ready,problem='')=>({forms:[{title:'Votre voyage privé',account:'',ready,state},{title:'Votre projet <b>entreprise</b>',account:'',ready,state}],problem});
  const lines=()=>[...card().querySelectorAll('.marketing-request-forms li')].map(line=>line.textContent.replace(/\s+/g,' ').trim());

  test('creates the request forms at Meta, keeps the message being typed, and shows a refusal',async()=>{
    await mount(welcome({request_forms:forms('À créer',false)}));
    expect(lines()).toEqual(['Votre voyage privéÀ créer','Votre projet <b>entreprise</b>À créer']);
    card().querySelector('[name="text"]').value='Bonjour, un essai';
    request.mockResolvedValueOnce(forms('À créer',false,'Meta refuse le formulaire : <i>erreur</i>'));
    card().querySelector('[data-forms-sync]').click();
    expect(card().querySelector('[data-forms-sync]').disabled).toBe(true);
    await flush();
    expect(request.mock.calls.at(-1)[0]).toBe('inbox_forms_sync');
    expect(document.activeElement.textContent).toBe('Meta refuse le formulaire : <i>erreur</i>');
    expect(notice).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(forms('Prêt',true));
    card().querySelector('[data-forms-sync]').click();await flush();
    expect(notice).toHaveBeenCalledWith('Formulaires à jour.');
    expect([card().querySelector('[role="alert"]'),card().querySelector('[data-forms-sync]').textContent,card().querySelector('[name="text"]').value]).toEqual([null,'Vérifier chez Meta','Bonjour, un essai']);
    expect(document.activeElement).toBe(card().querySelector('[data-forms-sync]'));
  });

  test('others see the forms without the button',async()=>{
    await mount(welcome({can_manage:false,request_forms:forms('Prêt',true)}));
    expect(lines()).toHaveLength(2);
    expect(card().querySelector('[data-forms-sync]')).toBeNull();
  });
});
