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

    test('a failed load offers a retry',async()=>{
      let fail=true;
      request=routes({read:()=>admin(),delivery:()=>{if(fail)throw Error('Réglages marketing indisponibles. Réessayez.');return view();}});
      await mount();
      expect(host.querySelector('[data-part="delivery"] [role="alert"]').textContent).toBe('Réglages marketing indisponibles. Réessayez.');
      fail=false;host.querySelector('[data-delivery-retry]').click();await flush();
      expect(form()).not.toBeNull();
    });
  });
});
