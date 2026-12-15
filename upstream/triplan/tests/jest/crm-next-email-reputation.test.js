// « Marketing › Emails marketing » (#972): the reputation of each sending sub-domain and the DMARC reports, as the server computes them.
const fs=require('fs'),path=require('path');
const read=file=>fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const auth=(extra={})=>({dmarc:{state:'none',host:'_dmarc.triplan.ma',record:'v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com',policy:'none',reports:true},
  mail_from:{state:'ok',host:'bounce.news.triplan.ma',mx:true,spf:true},...extra});
const news={domain:'news.triplan.ma',configured:true,streams:['marketing'],status:'bad',low_volume:false,
  totals:{sent:209,delivered:200,hard:6,soft:3,complaints:1,rejects:0},rates:{delivery:95.694,bounce:2.871,complaint:0.5},tones:{bounce:'watch',complaint:'bad'},
  days:[{day:'2026-12-14',sent:126,delivered:120,hard:6,soft:0,complaints:1,rejects:0},{day:'2026-12-13',sent:83,delivered:80,hard:0,soft:3,complaints:0,rejects:0}],auth:auth()};
const quiet={domain:'notifications.triplan.ma',configured:true,streams:['transactional'],status:'none',low_volume:false,
  totals:{sent:0,delivered:0,hard:0,soft:0,complaints:0,rejects:0},rates:{delivery:null,bounce:null,complaint:null},tones:{bounce:'none',complaint:'none'},days:[],
  auth:auth({dmarc:{state:'missing',host:'_dmarc.notifications.triplan.ma',record:'',policy:'',reports:false},mail_from:{state:'partial',host:'bounce.notifications.triplan.ma',mx:false,spf:true}})};
const view=(extra={})=>({days:30,periods:[7,30,90],since:'2026-11-15',thresholds:{bounce:[2,5],complaint:[0.1,0.3]},low_volume:100,
  provider:'ses',ses_ready:true,events_connected:true,settings_url:'https://staging.triplan.ma/CRM/marketing-settings',domains:[quiet,news],...extra});

describe('email reputation page',()=>{
  let host,controller,request,notice;
  const mount=async()=>{controller=window.TriplanNextEmailReputation.mount(host,{request,notice});await controller.ready;await flush();};
  const card=domain=>[...host.querySelectorAll('.email-reputation-domain')].find(node=>node.querySelector('h3').textContent===domain);
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    window.eval(read('assets/crm-next/vendor/segments.js'));
    window.eval(read('assets/crm-next/email-reputation-page.js'));
    request=jest.fn(async fields=>view({days:Number(fields.days)}));notice=jest.fn();
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextEmailReputation;});

  test('shows each sending domain with its rates, their tone in words and the DNS state',async()=>{
    await mount();
    expect(request).toHaveBeenCalledWith({operation:'read',days:'30'},expect.any(AbortSignal));
    expect([...host.querySelectorAll('.email-reputation-domain h3')].map(node=>node.textContent)).toEqual(['notifications.triplan.ma','news.triplan.ma']);
    const busy=card('news.triplan.ma');
    expect(busy.querySelector('.email-reputation-domain-head .email-reputation-tone').textContent).toBe('Critique');
    const metrics=[...busy.querySelectorAll('.email-reputation-metric')].map(node=>[node.querySelector('dt').textContent,node.querySelector('strong').textContent,node.dataset.tone||'']);
    expect(metrics).toEqual([['Envoyés','209',''],['Taux de remise','95,7\u00a0%',''],['Rebonds définitifs','2,9\u00a0%','watch'],['Plaintes','0,50\u00a0%','bad']]);
    expect(busy.querySelector('[data-tone="watch"] .email-reputation-metric-tone').textContent).toBe('À surveiller');
    expect(busy.textContent).toContain('6 · seuils 2\u00a0% / 5\u00a0%');
    expect(busy.textContent).toContain('3 rebonds temporaires');
    expect(busy.querySelectorAll('.email-reputation-table tbody tr')).toHaveLength(2);
    expect(busy.querySelector('.email-reputation-auth').textContent).toContain('Surveillance (p=none), rapports demandés');

    const idle=card('notifications.triplan.ma');
    expect(idle.querySelector('.email-reputation-tone').textContent).toBe('Aucun envoi');
    expect(idle.querySelector('.email-reputation-metrics')).toBeNull();
    expect(idle.textContent).toContain('Aucun envoi sur la période.');
    expect(idle.querySelector('.email-reputation-auth').textContent).toContain('MX vers Amazon SES manquant');
    expect(idle.querySelector('.email-reputation-days')).toBeNull();
  });

  test('the period changes the read and a failure keeps the figures with a retry',async()=>{
    await mount();
    host.querySelector('.email-reputation-period [data-segment-value="7"]').click();await flush();
    expect(request).toHaveBeenLastCalledWith({operation:'read',days:'7'},expect.any(AbortSignal));
    expect(host.querySelector('.email-reputation-period [aria-pressed="true"]').textContent).toBe('7 jours');

    request.mockRejectedValueOnce(new Error('Réputation des envois indisponible. Réessayez.'));
    host.querySelector('.email-reputation-period [data-segment-value="90"]').click();await flush();
    expect(host.querySelector('[role="alert"]').textContent).toContain('Réputation des envois indisponible.');
    expect(host.querySelector('.email-reputation-period [aria-pressed="true"]').textContent).toBe('7 jours');
    expect(host.querySelectorAll('.email-reputation-domain')).toHaveLength(2);
    host.querySelector('[data-reputation-retry]').click();await flush();
    expect(request).toHaveBeenLastCalledWith({operation:'read',days:'7'},expect.any(AbortSignal));
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  test('« Revérifier le DNS » reads the DNS again',async()=>{
    await mount();
    host.querySelector('[data-reputation-recheck]').click();await flush();
    expect(request).toHaveBeenLastCalledWith({operation:'read',days:'30',recheck:'1'},expect.any(AbortSignal));
    expect(notice).toHaveBeenCalledWith('DNS vérifié.');
  });

  test('lists the DMARC reports per sender, failures first, and says when none arrived',async()=>{
    const reports={reports:8,reporters:3,messages:417,passed:412,rate:98.801,last:'2026-12-13',more:2,sources:[
      {from:'triplan.ma',dkim:'',spf:'spammer.example',messages:4,passed:0,failed:4,ips:1,reporters:1,status:'bad'},
      {from:'triplan.ma',dkim:'triplan.ma',spf:'sendinblue.com',messages:13,passed:12,failed:1,ips:3,reporters:2,status:'watch'},
      {from:'news.triplan.ma',dkim:'news.triplan.ma',spf:'bounce.news.triplan.ma',messages:400,passed:400,failed:0,ips:2,reporters:2,status:'good'}]};
    request.mockResolvedValueOnce(view({dmarc_reports:reports}));
    await mount();
    const section=host.querySelector('.email-reputation-dmarc');
    expect(section.querySelector('h3').textContent).toBe('Rapports DMARC');
    expect(section.querySelector('.email-reputation-dmarc-rate').textContent).toBe('98,8\u00a0% conformes');
    expect(section.querySelector('.email-reputation-meta').textContent).toMatch(/^8 rapports de 3 fournisseurs · 417 messages · dernier le \S/);
    const rows=[...section.querySelectorAll('tbody tr')].map(row=>[...row.children].map(cell=>cell.textContent));
    expect(rows).toEqual([
      ['triplan.ma1 adresse IP','Non authentifié','4','4','—','spammer.example'],
      ['triplan.ma3 adresses IP','Échecs partiels','13','1','triplan.ma','sendinblue.com'],
      ['news.triplan.ma2 adresses IP','Conforme','400','0','news.triplan.ma','bounce.news.triplan.ma']]);
    expect(section.querySelector('tbody tr:first-child .email-reputation-tone').dataset.tone).toBe('bad');
    expect(section.textContent).toContain('2 autres expéditeurs non affichés.');

    request.mockResolvedValueOnce(view({days:7,dmarc_reports:{reports:0,reporters:0,messages:0,passed:0,rate:null,last:'',sources:[],more:0}}));
    host.querySelector('.email-reputation-period [data-segment-value="7"]').click();await flush();
    const empty=host.querySelector('.email-reputation-dmarc');
    expect(empty.querySelector('.email-reputation-empty').textContent).toContain('Aucun rapport reçu sur la période.');
    expect(empty.querySelector('table')).toBeNull();
    expect(empty.querySelector('.email-reputation-dmarc-rate')).toBeNull();
  });

  test('says when Amazon SES carries nothing yet and when no sender is set',async()=>{
    request.mockResolvedValueOnce(view({provider:'site',ses_ready:false,domains:[]}));
    await mount();
    expect(host.querySelector('.email-reputation-note').textContent).toContain('Les emails partent encore par le serveur actuel du site');
    expect(host.querySelector('.email-reputation-empty').textContent).toContain('Aucun domaine d’envoi');
    expect(host.querySelector('.email-reputation-empty a').getAttribute('href')).toBe('https://staging.triplan.ma/CRM/marketing-settings');
    expect(host.querySelector('[data-reputation-recheck]')).toBeNull();
  });

  test('a first read that fails lets the shell show its error',async()=>{
    request.mockRejectedValueOnce(new Error('Accès refusé ou session expirée.'));
    controller=window.TriplanNextEmailReputation.mount(host,{request,notice});
    await expect(controller.ready).rejects.toThrow('Accès refusé');
  });
});
