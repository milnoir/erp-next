// « Listes d’attente » (#989): the registrations, their follow-up, the automatic alert's switch and the history, as the server words them.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const chan=(label,tone,reason='')=>({label,tone,reason});
const row=(id,name,extra={})=>({id,name,phone:'+21260000000'+id,email:'',people:2,at:'20/12/2026 18:04',source:'',state:'waiting',contacted:'',alert:null,...extra});
const told={id:12,registration_id:4,at:'23/12/2026 14:05',kind:'Place libérée',name:'Mehdi',phone:'+212600000004',destination:'Tidghine',details:'vendredi 16 janvier (2 places libres)',
  whatsapp:chan('Lu','good'),email:chan('Échec','bad','Adresse refusée'),result:{lead_id:5001,seated:true,label:'Réservé'}};
const templates=[{id:'w1',name:'liste_attente',language:'fr',preview:'Bonjour Samira\nDépart'},{id:'w2',name:'courte',language:'fr',preview:'Court'}];
const listing=(extra={})=>({total:4,can_open_editions:true,
  dates:[{key:'7-41',edition_id:41,destination_id:7,destination:'Tidghine',label:'9 janvier 2027',state:'full',remaining:0,people:4,waiting:2,rows:[row(1,'Salma',{email:'salma@example.test',source:'instagram / paid'}),row(2,'<b>Yassine</b>')]},
    {key:'7-42',edition_id:42,destination_id:7,destination:'Tidghine',label:'16 janvier 2027',state:'open',remaining:2,people:2,waiting:0,rows:[row(4,'Mehdi',{state:'told',alert:told})]},
    {key:'8-0',edition_id:0,destination_id:8,destination:'Merzouga',label:'Prochaine date',state:'next',remaining:0,people:2,waiting:0,rows:[row(6,'Omar',{state:'contacted',contacted:'Contacté le 21/12 (Agent)'})]}],
  destinations:[{id:7,title:'Tidghine',registrations:3,people:6,waiting:2},{id:8,title:'Merzouga',registrations:1,people:2,waiting:0}],
  alerts:{enabled:false,since:'',by:'',template:'w1',problem:'',checked:'',can_manage:true,templates,others:[{id:'x',name:'carrousel',language:'fr',reason:'Un carrousel ne convient pas à cette alerte.'}]},
  history:{total:2,more:true,rows:[told]},...extra});

describe('waiting lists page',()=>{
  let host,controller,request,notice,confirm,data;
  const mount=async()=>{controller=window.TriplanNextWaitlist.mount(host,{request,notice,confirm,baseUrl:'https://staging.triplan.ma/CRM/'});await controller.ready;await flush();};
  const card=title=>[...host.querySelectorAll('.waitlist-card')].find(node=>node.querySelector('h3')?.textContent.includes(title));
  const change=async(selector,value)=>{const field=host.querySelector(selector);if(field.type==='checkbox')field.checked=value;else field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
  const tab=async value=>{host.querySelector('.waitlist-tabs [data-segment-value="'+value+'"]').click();await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('assets/crm-next/vendor/segments.js'));window.eval(read('assets/crm-next/waitlist-page.js'));
    data=listing();request=jest.fn(async()=>data);notice=jest.fn();confirm=jest.fn(async()=>true);
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextWaitlist;});

  test('shows each date with who waits, how to reach them, what they were told and the booking',async()=>{
    await mount();
    expect(request).toHaveBeenCalledWith({operation:'list'},expect.any(AbortSignal));
    expect([...host.querySelectorAll('.waitlist-tabs [data-segment-value]')].map(node=>node.textContent)).toEqual(['En attente (4)','Historique (2)']);
    const full=card('9 janvier 2027');
    expect(full.querySelector('.waitlist-head').textContent).toContain('Complet');
    expect(full.querySelector('.waitlist-head').textContent).toContain('2 inscrits · 4 personnes · 2 à contacter');
    expect(full.querySelector('.waitlist-head a').href).toBe('https://staging.triplan.ma/CRM/edition?edition_id=41');
    const [salma,yassine]=full.querySelectorAll('.waitlist-row');
    expect([...salma.querySelectorAll('.waitlist-reach a')].map(node=>node.getAttribute('href'))).toEqual(['https://wa.me/212600000001','mailto:salma@example.test']);
    expect(salma.textContent).toContain('instagram / paid');expect(salma.textContent).toContain('À contacter');
    expect(yassine.querySelector('b')).toBeNull();expect(yassine.querySelector('strong').textContent).toBe('<b>Yassine</b>');
    const mehdi=card('16 janvier 2027').querySelector('.waitlist-row');
    expect(card('16 janvier 2027').querySelector('.waitlist-head').textContent).toContain('2 places dispo');
    expect(mehdi.textContent).toContain('Prévenu le 23/12/2026 14:05');expect(mehdi.textContent).toContain('WhatsApp : Lu');
    expect(mehdi.querySelector('[data-tone="bad"]').textContent).toBe('Email : Échec');expect(mehdi.textContent).toContain('Adresse refusée');
    expect(mehdi.querySelector('a.waitlist-tone').href).toBe('https://staging.triplan.ma/CRM/leads?lead_id=5001');
    expect(card('Prochaine date').querySelector('.waitlist-head a')).toBeNull();
    expect(card('Prochaine date').textContent).toContain('Contacté le 21/12 (Agent)');
  });

  test('the destination filter keeps its dates, and the history adds its older alerts',async()=>{
    await mount();
    await change('[data-waitlist="destination"]','8');
    expect(host.querySelectorAll('.waitlist-rows')).toHaveLength(1);expect(card('Merzouga')).toBeTruthy();
    await tab('history');
    expect(host.querySelector('[data-waitlist="destination"]')).toBeNull();
    expect(host.querySelector('.waitlist-row').textContent).toContain('Place libérée · vendredi 16 janvier (2 places libres)');
    request.mockResolvedValueOnce({total:2,more:false,rows:[{...told,id:3,name:'Karim',email:null,result:null}]});
    host.querySelector('[data-waitlist="more"]').click();await flush();
    expect(request).toHaveBeenLastCalledWith({operation:'history',before:'12'},expect.any(AbortSignal));
    expect([...host.querySelectorAll('.waitlist-row strong')].map(node=>node.textContent)).toEqual(['Mehdi','Karim']);
    expect(host.querySelector('[data-waitlist="more"]')).toBeNull();
  });

  test('the follow-up is saved by the server and a removal can be undone',async()=>{
    await mount();
    const without={...data,total:3,message:'Inscription retirée.',dates:data.dates.map(entry=>({...entry,rows:entry.rows.filter(item=>item.id!==1)}))};
    request.mockResolvedValueOnce(without);
    host.querySelector('[data-waitlist-change="remove"][data-id="1"]').click();await flush();
    expect(request).toHaveBeenLastCalledWith({operation:'update',registration_id:'1',change:'remove'},expect.any(AbortSignal));
    expect(notice).toHaveBeenCalledWith('Inscription retirée.');expect(card('9 janvier').textContent).not.toContain('Salma');
    const undo=host.querySelector('[data-waitlist-change="restore"]');expect(document.activeElement).toBe(undo);
    request.mockResolvedValueOnce({...data,message:'Inscription remise.'});undo.click();await flush();
    expect(card('9 janvier').textContent).toContain('Salma');expect(host.querySelector('[data-waitlist-change="restore"]')).toBeNull();

    request.mockRejectedValueOnce(Error('Cette inscription n’a pas changé. Rechargez la page.'));
    host.querySelector('[data-waitlist-change="contacted"][data-id="2"]').click();await flush();
    expect(host.querySelector('[role="alert"]').textContent).toContain('n’a pas changé');expect(card('9 janvier').textContent).toContain('Salma');
  });

  test('turning the alert on asks first, turning it off does not, and a template is saved alone',async()=>{
    await mount();
    const answer=alerts=>({alerts:{...data.alerts,...alerts},message:'ok'});
    confirm.mockResolvedValueOnce(false);
    await change('[data-waitlist="switch"]',true);
    expect(request).toHaveBeenCalledTimes(1);expect(host.querySelector('[data-waitlist="switch"]').checked).toBe(false);
    request.mockResolvedValueOnce(answer({enabled:true,since:'23/12/2026 21:00',by:'Admin',checked:'23/12/2026 21:00',problem:'Arrêt d’urgence de tous les envois marketing.'}));
    await change('[data-waitlist="switch"]',true);
    expect(request).toHaveBeenLastCalledWith({operation:'configure',enabled:'1',template:'w1'},expect.any(AbortSignal));
    expect(card('Alerte automatique').textContent).toContain('Activée le 23/12/2026 21:00 · Admin');
    expect(card('Alerte automatique').textContent).toContain('Rien ne part pour le moment : Arrêt d’urgence');
    request.mockResolvedValueOnce(answer({enabled:true,template:'w2'}));
    await change('[data-waitlist="template"]','w2');
    expect(request).toHaveBeenLastCalledWith({operation:'configure',enabled:'1',template:'w2'},expect.any(AbortSignal));
    expect(host.querySelector('.waitlist-preview').textContent).toBe('Court');
    request.mockResolvedValueOnce(answer({enabled:false,template:'w2'}));
    await change('[data-waitlist="switch"]',false);
    expect(confirm).toHaveBeenCalledTimes(2);expect(request).toHaveBeenLastCalledWith({operation:'configure',enabled:'0',template:'w2'},expect.any(AbortSignal));
  });

  test('without a template that fits the switch waits; without the right the settings are only read',async()=>{
    data=listing({alerts:{...listing().alerts,template:'',templates:[]}});await mount();
    expect(host.querySelector('[data-waitlist="switch"]').disabled).toBe(true);
    expect(card('Alerte automatique').querySelector('a').href).toBe('https://staging.triplan.ma/CRM/whatsapp-templates');
    controller.destroy();
    const {templates:_templates,others:_others,...plain}=listing().alerts;
    data=listing({alerts:{...plain,enabled:true,since:'23/12/2026 21:00',can_manage:false}});await mount();
    expect(host.querySelector('[data-waitlist="switch"]').disabled).toBe(true);expect(host.querySelector('[data-waitlist="template"]')).toBeNull();
    expect(card('Alerte automatique').textContent).toContain('Réservé aux personnes qui gèrent les réglages marketing.');
  });

  test('an empty list and an unreadable one say so',async()=>{
    data=listing({total:0,dates:[],destinations:[],history:{total:0,more:false,rows:[]}});await mount();
    expect(host.textContent).toContain('Aucune inscription « Me prévenir » pour le moment.');await tab('history');expect(host.textContent).toContain('Aucune alerte envoyée pour le moment.');
    controller.destroy();request.mockRejectedValueOnce(Error('Listes d’attente indisponibles. Réessayez.'));
    controller=window.TriplanNextWaitlist.mount(host,{request,notice});await expect(controller.ready).rejects.toThrow('indisponibles');
  });
});
