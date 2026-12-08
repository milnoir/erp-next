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
});
