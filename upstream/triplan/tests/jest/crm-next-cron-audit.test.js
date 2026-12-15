// « Tâches planifiées » (#668): the classic scheduled-jobs audit read through triplan_next_cron_audit, and « Exécuter » /
// « Tester » over the unchanged run_scheduled_action_now action, with the shell's nonce.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};

const job=(key,mode,extra={})=>({key,label:'Job '+key,hook:'triplan_'+key,owner:'Equipe',scheduler:'action_scheduler',cadence:'Chaque heure.',
  runtime:{status:'empty',next:'',message:'File Action Scheduler.',pending:0,capped:false,samples:[]},latest:null,parameters:[],logic:'Logique '+key,
  logs:'Journal.',sources:['includes/A.php'],notes:'',manual:{mode,description:mode==='none'?'Nettoyage destructif.':'Description '+key},...extra});

describe('Scheduled jobs page',()=>{
  let host,controller,transport,confirm,notice,snapshot;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const calls=action=>transport.read.mock.calls.filter(call=>call[0]===action);
  const row=key=>q('[data-ca-toggle="'+key+'"]').closest('tr');
  const mount=async(options={})=>{controller=window.TriplanNextCronAudit.mount(host,{transport,confirm,notice,...options});await controller.ready;await flush();};
  const click=async element=>{element.click();await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    Element.prototype.scrollIntoView=jest.fn();
    window.eval(read('cron-audit-page.js'));
    snapshot={canRun:true,
      metrics:{documented_jobs:3,pending_actions:101,wp_cron_events:1,action_scheduler_events:2,failures_24h:2,stale_running:1,failed_actions:0,overdue_actions:0},
      jobs:[
        job('sync','job',{runtime:{status:'queued',next:'15/12/2026 11:00:00',message:'File Action Scheduler.',pending:100,capped:true,samples:['{"edition_id":12}','']},
          latest:{status:'failed',started:'15/12/2026 10:30:00',success:2,failed:1},parameters:[{name:'edition_id',description:'Edition a valider.'}],notes:'Note <b>brute</b>'}),
        job('start','clone',{latest:{status:'mystery',started:'',success:1,failed:0}}),
        job('prune','none',{scheduler:'server_cron_fallback',runtime:{status:'external',next:'',message:'Fallback cron serveur borne.',pending:null,capped:false,samples:[]}}),
      ],
      wpCron:[{next:'15/12/2026 12:00:00',hook:'wp_version_check',schedule:'twicedaily',interval:43200,args:''}],
      actionScheduler:[{id:41,next:'15/12/2026 10:00:00',status:'failed',hook:'triplan_start',group:'',args:'{"edition_id":9}',canClone:true,description:'Copie immediate.'},
        {id:42,next:'',status:'in-progress',hook:'triplan_start',group:'g',args:'',canClone:false,description:''}],
      logs:Array.from({length:120},(_,index)=>({started:'15/12/2026 10:'+String(index%60).padStart(2,'0')+':00',action:'sync',scheduler:index%2?'crm_manual':'odd_scheduler',
        status:'success',success:1,failed:0,duration:'0,05 s',diagnostic:index===0?'<script>x</script>':''})),
    };
    transport={read:jest.fn(async action=>action==='run_scheduled_action_now'?{action_id:7201,action_key:'sync',hook:'triplan_sync',message:'Action mise en file. Le resultat apparaitra dans l historique.'}:JSON.parse(JSON.stringify(snapshot)))};
    confirm=jest.fn(async()=>true);
    notice=jest.fn();
  });
  afterEach(()=>controller?.destroy());

  test('reads the snapshot once with the shell nonce, then shows the counters, the registry and the three paged tables',async()=>{
    controller=window.TriplanNextCronAudit.mount(host,{transport,confirm,notice,whatsappUrl:'/CRM/whatsapp'});
    expect(q('[data-ca-page]').getAttribute('aria-busy')).toBe('true');
    expect(q('.skeleton-bar')).not.toBeNull();
    await controller.ready;await flush();
    const [action,values,,method,options]=transport.read.mock.calls[0];
    expect([action,values,method,options.nonce,options.object,options.write]).toEqual(['triplan_next_cron_audit',{operation:'read'},'POST',undefined,true,undefined]);
    expect(q('[data-ca-page]').getAttribute('aria-busy')).toBe('false');
    expect(q('h1').textContent).toBe('Tâches planifiées');
    expect(q('a[href="/CRM/whatsapp"]').textContent).toBe('Gestion WhatsApp');
    expect(all('.ca-metrics > div').map(tile=>[tile.querySelector('dt').textContent,tile.querySelector('dd').textContent,tile.className]))
      .toEqual([['Jobs documentés','3',''],['Actions en attente','101','is-info'],['Événements WP-Cron','1',''],['Actions AS visibles','2',''],
        ['Échecs 24 h','2','is-warning'],['Exécutions bloquées','1','is-danger'],['Actions AS en échec','0','is-success'],['Actions AS en retard','0','is-success']]);
    // A warning tile carries an icon besides its colour.
    expect(all('.ca-metrics > .is-warning dt i, .ca-metrics > .is-danger dt i')).toHaveLength(2);
    const sync=row('sync');
    expect(sync.querySelector('[data-label="Planification"]').textContent).toBe('Action SchedulerChaque heure.');
    expect(sync.querySelector('[data-label="État"]').textContent).toBe('En fileProchaine : 15/12/2026 11:00:00100+ en attente');
    expect(sync.querySelector('[data-label="Dernière exécution"]').textContent).toBe('Échec15/12/2026 10:30:002 succès / 1 échec');
    expect(sync.querySelector('[data-label="Dernière exécution"] .ca-badge').className).toContain('is-danger');
    expect(row('start').querySelector('[data-label="Dernière exécution"] .ca-badge').textContent).toBe('Mystery');
    expect(row('prune').querySelector('[data-label="Planification"]').textContent).toContain('Fallback cron serveur');
    expect(row('prune').querySelector('[data-label="État"]').textContent).toBe('ExterneFallback cron serveur borne.');
    expect(q('[data-ca-section="logs"] tbody tr [data-label="Planificateur"]').textContent).toBe('Odd scheduler');
    expect(q('[data-ca-section="logs"] .ca-diag').textContent).toBe('<script>x</script>');
    expect(q('[data-ca-section="logs"] script')).toBeNull();
    expect(q('[data-ca-section="wpCron"] [data-label="Planification"]').textContent).toMatch(/^twicedaily43\s200 s$/);
    expect(q('[data-ca-section="actionScheduler"] [data-label="Action"]').textContent).toBe('triplan_start#41');
    expect(calls('triplan_next_cron_audit')).toHaveLength(1);
  });

  test('shows the three classic test states and the details on demand, with every value as text',async()=>{
    await mount();
    expect(row('sync').querySelector('[data-ca-run="job:sync"]').textContent).toBe('Exécuter');
    expect(row('start').querySelector('.ca-test').textContent).toBe('Test disponible sur une action en file.');
    expect(row('prune').querySelector('.ca-test').textContent).toBe('ProtégéNettoyage destructif.');
    const toggle=q('[data-ca-toggle="sync"]'),detail=q('#'+toggle.getAttribute('aria-controls'));
    expect([toggle.getAttribute('aria-expanded'),detail.hidden]).toEqual(['false',true]);
    await click(toggle);
    expect([toggle.getAttribute('aria-expanded'),detail.hidden]).toEqual(['true',false]);
    expect([...detail.querySelectorAll('dt')].map(item=>item.textContent)).toEqual(['Paramètres','Logique','Journaux','Fichiers source','Notes','Arguments en file']);
    expect(detail.querySelector('.ca-params').textContent).toBe('edition_id Edition a valider.');
    expect(detail.textContent).toContain('Note <b>brute</b>');
    expect(detail.querySelector('b')).toBeNull();
    expect([...detail.querySelectorAll('.ca-codes')].pop().textContent).toBe('{"edition_id":12}—');
    // The queued action of a cloning job can be tested; the one in progress cannot.
    expect(q('[data-ca-run="pending:41"]').textContent).toBe('Tester');
    expect(q('[data-ca-run="pending:42"]')).toBeNull();
  });

  test('pages the history 50 lines at a time and keeps focus on the pager',async()=>{
    await mount();
    const history=q('[data-ca-section="logs"]');
    expect(history.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(history.querySelector('.ca-range').textContent).toBe('1–50 sur 120');
    expect(q('[data-ca-section="wpCron"] .ca-pager')).toBeNull();
    const next=history.querySelector('[data-ca-step="1"]');
    next.focus();await click(next);
    expect(q('[data-ca-section="logs"] .ca-range').textContent).toBe('51–100 sur 120');
    expect(document.activeElement.dataset.caFocus).toBe('page:logs:1');
    await click(q('[data-ca-section="logs"] [data-ca-step="1"]'));
    expect(q('[data-ca-section="logs"]').querySelectorAll('tbody tr')).toHaveLength(20);
    // Last page: « Suivant » is disabled, so focus moves to « Précédent ».
    expect(document.activeElement.dataset.caFocus).toBe('page:logs:-1');
    q('[data-ca-jump]').click();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement.id).toBe('ca-logs-title');
  });

  test('asks first with the job description and sends nothing when cancelled',async()=>{
    await mount();
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-ca-run="job:sync"]'));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Exécuter « Job sync » maintenant ?',confirmLabel:'Exécuter',
      details:[{label:'Job',value:'sync'},{label:'Hook',value:'triplan_sync'}]}));
    expect(confirm.mock.calls[0][0].message).toContain('Description sync');
    expect(confirm.mock.calls[0][0].message).toContain('la planification d’origine ne change pas');
    expect(calls('run_scheduled_action_now')).toHaveLength(0);
    expect(q('[data-ca-run="job:sync"]').getAttribute('aria-disabled')).toBe('false');
  });

  test('queues a registry job through the classic action, locks it and reads the page again',async()=>{
    await mount();
    let finish;
    transport.read.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    q('[data-ca-run="job:sync"]').focus();
    await click(q('[data-ca-run="job:sync"]'));
    const sent=calls('run_scheduled_action_now')[0];
    expect([sent[1],sent[3],sent[4].write,sent[4].object,sent[4].nonce]).toEqual([{mode:'job',action_key:'sync'},'POST',true,true,undefined]);
    expect(q('[data-ca-run="job:sync"]').textContent).toBe('Mise en file…');
    expect(q('[data-ca-run="job:sync"]').getAttribute('aria-busy')).toBe('true');
    // One run at a time: the other buttons are locked meanwhile.
    expect(q('[data-ca-run="pending:41"]').getAttribute('aria-disabled')).toBe('true');
    await click(q('[data-ca-run="pending:41"]'));
    expect(confirm).toHaveBeenCalledTimes(1);
    finish({action_id:7201,message:'Action mise en file. Le resultat apparaitra dans l historique.'});
    await flush();
    expect(notice).toHaveBeenCalledWith('Action mise en file. Le resultat apparaitra dans l historique. Action Scheduler #7201.');
    expect(calls('triplan_next_cron_audit')).toHaveLength(2);
    const button=q('[data-ca-run="job:sync"]');
    expect([button.textContent,button.getAttribute('aria-disabled')]).toEqual(['En file','true']);
    expect(button.closest('.ca-run-wrap').querySelector('.ca-outcome').textContent).toContain('#7201');
    expect(document.activeElement).toBe(button);
    expect(q('[data-ca-run="pending:41"]').getAttribute('aria-disabled')).toBe('false');
    await click(button);
    expect(calls('run_scheduled_action_now')).toHaveLength(1);
  });

  test('tests a copy of a queued action with its id',async()=>{
    await mount();
    await click(q('[data-ca-run="pending:41"]'));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Tester une copie de l’action #41 ?',confirmLabel:'Tester',
      details:[{label:'Action',value:'triplan_start'},{label:'Paramètres',value:'{"edition_id":9}'}]}));
    expect(calls('run_scheduled_action_now')[0][1]).toEqual({mode:'pending',action_id:'41'});
    expect(q('[data-ca-run="pending:41"]').textContent).toBe('En file');
  });

  test('a confirmed refusal shows the server message and lets the person try again',async()=>{
    await mount();
    transport.read.mockRejectedValueOnce(Object.assign(new Error('Action Scheduler a refuse la mise en file.'),{status:400,confirmed:true}));
    await click(q('[data-ca-run="job:sync"]'));
    const button=q('[data-ca-run="job:sync"]');
    expect([button.textContent,button.getAttribute('aria-disabled')]).toEqual(['Exécuter','false']);
    expect(button.closest('.ca-run-wrap').querySelector('.ca-outcome.is-failed').textContent).toBe('Action Scheduler a refuse la mise en file.');
    expect(notice).toHaveBeenCalledWith('Action Scheduler a refuse la mise en file.');
    expect(calls('triplan_next_cron_audit')).toHaveLength(1);
    await click(button);
    expect(calls('run_scheduled_action_now')).toHaveLength(2);
  });

  test('an uncertain result locks the button and never invites a blind retry',async()=>{
    await mount();
    transport.read.mockRejectedValueOnce(Object.assign(new Error('Erreur serveur.'),{status:500,uncertain:true}));
    await click(q('[data-ca-run="job:sync"]'));
    const button=q('[data-ca-run="job:sync"]');
    expect([button.textContent,button.getAttribute('aria-disabled')]).toEqual(['À vérifier','true']);
    expect(button.closest('.ca-run-wrap').querySelector('.ca-outcome.is-uncertain').textContent).toContain('Vérifiez l’historique avant de relancer');
    expect(calls('triplan_next_cron_audit')).toHaveLength(2);
    await click(button);
    expect(calls('run_scheduled_action_now')).toHaveLength(1);
  });

  test('without manage_options the page is read-only: no run button',async()=>{
    snapshot.canRun=false;
    await mount();
    expect(q('.ca-readonly').textContent).toContain('seuls les administrateurs');
    expect(q('[data-ca-run]')).toBeNull();
    expect(row('sync').querySelector('.ca-test').textContent).toContain('Réservé aux administrateurs');
    expect(q('[data-ca-section="actionScheduler"] .ca-test').textContent).toContain('Réservé aux administrateurs');
  });

  test('empty queues and history say so; a failed read offers a retry',async()=>{
    Object.assign(snapshot,{jobs:[],wpCron:[],actionScheduler:[],logs:[]});
    await mount();
    expect(all('.ca-empty').map(cell=>cell.textContent)).toEqual(['Aucun job documenté.','Aucun événement WP-Cron détecté.','Aucune action Action Scheduler visible.','Aucune exécution enregistrée pour le moment.']);
    controller.destroy();
    transport.read.mockRejectedValueOnce(Object.assign(new Error('Accès aux tâches planifiées refusé.'),{status:403}));
    await mount();
    expect(q('.ca-error').textContent).toContain('Accès aux tâches planifiées refusé.');
    await click(q('[data-ca-retry]'));
    expect(q('.ca-error')).toBeNull();
    expect(q('h1').textContent).toBe('Tâches planifiées');
  });
});
