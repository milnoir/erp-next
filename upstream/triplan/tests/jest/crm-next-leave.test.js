// Leave (#1377): « Mes congés » shows the balance, counts a request before it is sent and sends it once; « RH › Congés »
// answers, shortens and cancels against the version it read, warns over the balance and saves the settings; the « Congés »
// card of an employee file edits the person's own settings and the carried days. Synthetic people, dates and numbers only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const clean=node=>node.textContent.replace(/\s+/g,' ').trim();
const none={decide:false,withdraw:false,ask_cancel:false,answer_cancel:false,change:false,certificate:false};
const leave=(overrides={})=>({id:11,user:{id:21,name:'Nadia <Test>'},from:'2026-11-09',from_half:'am',to:'2026-11-13',to_half:'am',kind:'paye',kind_label:'Congé payé',event:'',event_days:null,granted:null,
  reason:'',status:'en_attente',status_label:'En attente',cancellation:'',days:4.5,certificate:null,over:[],history:[{at:'2026-10-01T09:00:00+00:00',by:'Nadia Test',action:'demande',detail:''}],version:'v1',...overrides,can:{...none,...overrides.can}});
const balance=(overrides={})=>({year:2026,allowance:{days:77,full:77,months:12,source:'general'},carry:null,start:null,granted:77,used:5,pending:1.5,balance:72,...overrides});
const lists={today:'2026-10-15',kinds:{paye:'Congé payé',maladie:'Congé maladie',special:'Congé spécial',sans_solde:'Congé sans solde'},events:[{id:'e1',label:'Mariage',days:7}],weekdays:{1:'Lundi',2:'Mardi',3:'Mercredi',4:'Jeudi',5:'Vendredi',6:'Samedi',7:'Dimanche'},year:2026};

describe('Leave',()=>{
  let host,controller,answers,transport,notice,confirm;
  const q=selector=>host.querySelector(selector),calls=operation=>transport.read.mock.calls.filter(call=>(call[1] instanceof FormData?call[1].get('operation'):call[1].operation)===operation);
  const set=async(selector,value,type='change')=>{const input=q(selector);input.value=value;input.dispatchEvent(new Event(type,{bubbles:true}));await flush();};
  const press=async selector=>{q(selector).click();await flush();};
  const wait=async()=>{jest.advanceTimersByTime(300);await flush();};
  beforeEach(()=>{
    jest.useFakeTimers();document.body.innerHTML='<main id="host"></main>';host=document.querySelector('#host');Element.prototype.scrollIntoView=jest.fn();
    window.crypto.randomUUID||=()=>'11111111-2222-3333-4444-555555555555';
    for(const name of ['leave.js','my-leave-page.js','leave-page.js','leave-card.js'])window.eval(read(name));
    answers={};notice=jest.fn();confirm=jest.fn(async()=>true);
    transport={read:jest.fn(async(action,values)=>{expect(action).toBe('triplan_next_leave');const operation=values instanceof FormData?values.get('operation'):values.operation;const answer=answers[operation];if(answer===undefined)throw Error('unexpected '+operation);return typeof answer==='function'?answer(values):JSON.parse(JSON.stringify(answer));})};
  });
  afterEach(()=>{controller?.destroy();jest.useRealTimers();});

  describe('Mes congés',()=>{
    const preview=(overrides={})=>({days:3.5,weekdays:[1,2,3,4,5],holidays:[{date:'2026-11-18',name:'Fête de l’Indépendance',provisional:false}],balances:[{year:2026,days:3.5,balance:72,pending:1.5,after:67}],over:[],clash:null,...overrides});
    beforeEach(async()=>{answers.mine={...lists,balance:balance(),ready:true,leaves:[leave({can:{withdraw:true}})]};answers.preview=preview();controller=window.TriplanNextMyLeave.mount(host,{transport,notice,confirm,year:'2026'});await controller.ready;await flush();});

    test('shows the balance, the half days and what the person may do',()=>{
      expect(calls('mine')[0][1]).toEqual({operation:'mine',year:2026});
      expect(clean(q('.lv-metrics'))).toBe('Solde72 joursDroit de l’année77 joursPris ou approuvés5 joursEn attente1,5 jour');
      expect(clean(q('.lv-when'))).toBe('lun. 9 nov. – ven. 13 nov. 2026 (matin) · 4,5 jours');
      expect([...host.querySelectorAll('[data-lv-act]')].map(clean)).toEqual(['Retirer la demande']);
      expect(host.innerHTML).not.toContain('<Test>');
    });

    test('counts the days while the dates change, then sends the request once with its half day',async()=>{
      await set('[name="from"]','2026-11-16');await set('[name="to"]','2026-11-20');await set('[name="to_half"]','am');await wait();
      expect(calls('preview')).toHaveLength(1);
      expect(JSON.parse(calls('preview')[0][1].values)).toEqual({kind:'paye',event:'',from:'2026-11-16',from_half:'am',to:'2026-11-20',to_half:'am'});
      expect(clean(q('[data-lv-preview]'))).toContain('3,5 jours décomptés');
      expect(clean(q('[data-lv-preview]'))).toContain('Fête de l’Indépendance (mer. 18 nov.)');
      expect(clean(q('[data-lv-preview]'))).toContain('Solde 2026 : 72 jours, dont 1,5 jour en attente. Après ce congé : 67 jours.');
      // An uncertain answer keeps the same request id: sending again cannot create a second leave.
      let attempt=0;answers.create=()=>{if(!attempt++)throw Object.assign(Error('Enregistrement non confirmé.'),{uncertain:true});return leave({id:30,can:{withdraw:true}});};
      q('[data-lv-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(clean(q('[data-lv-ask] [role="alert"]'))).toBe('Enregistrement non confirmé.');
      expect(q('[name="from"]').value).toBe('2026-11-16');
      q('[data-lv-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      const [first,second]=calls('create').map(call=>call[1]);
      expect(second.uuid).toBe(first.uuid);expect(first.user_id).toBeUndefined();
      expect(notice).toHaveBeenCalledWith('Demande envoyée.');expect(q('[name="from"]').value).toBe('');
    });

    test('typing a date on the keyboard keeps the field being typed, and counts only a whole date',async()=>{
      const from=q('[name="from"]');
      for(const value of ['0002-03-15','0020-03-15','0202-03-15'])await set('[name="from"]',value);
      await wait();expect(calls('preview')).toHaveLength(0);expect(q('[name="to"]').value).toBe('');
      await set('[name="from"]','2027-03-15');const to=q('[name="to"]');expect(to.value).toBe('2027-03-15');
      // « 16 » arrives digit after digit; the half days follow without touching the dates.
      await set('[name="to"]','2027-03-01');await set('[name="to"]','2027-03-16');await wait();
      expect(q('[name="from"]')).toBe(from);expect(q('[name="to"]')).toBe(to);expect(q('[name="single"]')).toBeNull();expect(q('[name="to_half"]')).not.toBeNull();
      expect(JSON.parse(calls('preview').pop()[1].values)).toMatchObject({from:'2027-03-15',to:'2027-03-16'});
    });

    test('a request refused because the first one arrived takes a new id and reads the list again; a draft is announced',async()=>{
      expect(controller.hasDraft()).toBe(false);await set('[name="from"]','2026-11-16');expect(controller.hasDraft()).toBe(true);
      answers.create=()=>{throw Object.assign(Error('Une première demande est déjà enregistrée.'),{status:409});};
      let id=0;window.crypto.randomUUID=()=>'new-uuid-'+(++id);
      const send=async()=>{q('[data-lv-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
      await send();expect(clean(q('[data-lv-ask] [role="alert"]'))).toContain('Une première demande');expect(calls('mine')).toHaveLength(2);expect(q('[name="from"]').value).toBe('2026-11-16');
      await send();const [first,second]=calls('create').map(call=>call[1].uuid);expect(second).not.toBe(first);
    });

    test('one day offers the whole day, the morning or the afternoon',async()=>{
      await set('[name="from"]','2026-11-16');
      expect(q('[name="to"]').value).toBe('2026-11-16');expect(q('[name="to_half"]')).toBeNull();
      await set('[name="single"]','pm');await wait();
      expect(JSON.parse(calls('preview').pop()[1].values)).toMatchObject({from:'2026-11-16',from_half:'pm',to:'2026-11-16',to_half:'pm'});
    });

    test('warns over the balance without blocking, and says when the counted days are not set',async()=>{
      answers.preview=preview({balances:[{year:2026,days:80,balance:72,pending:0,after:-8}],over:[{year:2026,days:80,balance:72,pending:0,after:-8}]});
      await set('[name="from"]','2026-11-16');await wait();
      expect(clean(q('.lv-warn'))).toBe('Dépasse le solde 2026 de 8 jours. Vous pouvez quand même envoyer la demande : un administrateur décidera.');
      expect(q('[type="submit"]').disabled).toBe(false);
      answers.preview=preview({days:0,weekdays:[]});await set('[name="kind"]','sans_solde');await wait();
      expect(clean(q('[data-lv-preview]'))).toContain('un administrateur doit les choisir');
    });

    test('a family event outside the list needs its name; a sick leave takes a certificate later',async()=>{
      await set('[name="kind"]','special');await set('[name="from"]','2026-11-16');
      q('[data-lv-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('create')).toHaveLength(0);expect(clean(q('[data-lv-ask] [role="alert"]'))).toBe('Indiquez l’événement familial.');
      expect(document.activeElement.name).toBe('reason');
      await set('[name="kind"]','maladie');expect(q('[data-lv-ask] [name="file"]')).not.toBeNull();
      answers.mine.leaves=[leave({kind:'maladie',kind_label:'Congé maladie',status:'approuve',status_label:'Approuvé',certificate:false,can:{ask_cancel:true,certificate:true}})];await controller.reload();await flush();
      expect(clean(q('[data-lv-item]'))).toContain('Sans certificat');
      const input=q('[data-lv-certificate]'),big=new File(['x'],'certificat.exe');Object.defineProperty(input,'files',{value:[big],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));await flush();
      expect(clean(q('[data-lv-item] [role="alert"]'))).toBe('Certificat : PDF, JPG ou PNG.');expect(calls('certificate')).toHaveLength(0);
      answers.certificate=()=>leave({kind:'maladie',certificate:{added:'2026-10-15'}});
      const again=q('[data-lv-certificate]');Object.defineProperty(again,'files',{value:[new File(['x'],'certificat.pdf',{type:'application/pdf'})],configurable:true});again.dispatchEvent(new Event('change',{bubbles:true}));await flush();
      const sent=calls('certificate')[0][1];expect(sent.get('leave_id')).toBe('11');expect(sent.get('version')).toBe('v1');expect(sent.get('file').name).toBe('certificat.pdf');
    });
  });

  describe('RH › Congés',()=>{
    const settings=(overrides={})=>({allowance:77,weekdays:[1,2,3,4,5],events:[{id:'e1',label:'Mariage',days:7}],version:'s1',...overrides});
    const waiting=leave({over:[{year:2026,days:4.5,balance:3,pending:0,after:-1.5}],can:{decide:true}});
    const approved=leave({id:12,user:{id:22,name:'Karim Test'},status:'approuve',status_label:'Approuvé',from:'2026-08-03',to:'2026-08-07',to_half:'pm',days:5,can:{change:true}});
    beforeEach(async()=>{
      answers.board={...lists,me:1,to_answer:[waiting],leaves:[waiting,approved],settings:settings(),people:[{id:1,name:'Admin Test',ready:true,carry_due:false,balance:balance()},{id:21,name:'Nadia Test',ready:false,carry_due:true,balance:balance({balance:-1.5})}]};
      controller=window.TriplanNextLeavePage.mount(host,{transport,notice,confirm,year:'2026',employeeUrl:'/CRM/employees?user_id='});await controller.ready;await flush();
    });

    test('lists what waits, everyone’s balance and what is still to set',()=>{
      expect(clean(q('#lv-waiting'))).toBe('À traiter 1');
      expect(clean(q('[data-lv-waiting]'))).toContain('Dépasse le solde 2026 de 1,5 jour.');
      const row=host.querySelectorAll('.lv-people tbody tr')[1];
      expect(clean(row)).toContain('Jours décomptés à régler');expect(clean(row)).toContain('Report de 2025 à choisir');expect(clean(row)).toContain('-1,5 jour');
      expect(row.querySelector('a').getAttribute('href')).toBe('/CRM/employees?user_id=21');
    });

    test('approves over the balance after a warning, with the version read; the second administrator gets the message',async()=>{
      confirm.mockResolvedValueOnce(false);await press('[data-lv-act="approve"]');expect(calls('approve')).toHaveLength(0);
      expect(confirm.mock.calls[0][0]).toMatchObject({title:'Approuver malgré le solde ?',message:'Le solde 2026 de Nadia <Test> passera à -1,5 jour.'});
      answers.approve=()=>{throw Object.assign(Error('Ce congé a changé entre-temps (approuvé, Autre Admin). Relisez-le avant de réessayer.'),{status:409});};
      await press('[data-lv-act="approve"]');
      expect(calls('approve')[0][1]).toEqual({operation:'approve',leave_id:11,version:'v1'});
      expect(clean(q('[data-lv-waiting] [role="alert"]'))).toContain('Ce congé a changé entre-temps');
      expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('Ce congé a changé entre-temps'));
      expect(calls('board')).toHaveLength(2);
      answers.approve=()=>leave({status:'approuve',status_label:'Approuvé',version:'v2',can:{change:true}});await press('[data-lv-act="approve"]');
      expect(notice).toHaveBeenCalledWith('Congé approuvé.');
    });

    test('names the other waiting requests instead of announcing their days as taken',async()=>{
      const over=[{year:2026,days:3,balance:4,pending:3,after:-2}];
      answers.board.to_answer=[leave({over,can:{decide:true}})];await controller.reload();await flush();
      expect(clean(q('[data-lv-waiting] .lv-warn'))).toBe('Dépasse le solde 2026 de 2 jours, en comptant les autres demandes en attente (3 jours).');
      confirm.mockResolvedValueOnce(false);await press('[data-lv-waiting] [data-lv-act="approve"]');
      expect(confirm.mock.calls[0][0]).toMatchObject({title:'Approuver cette demande ?',message:'Le solde 2026 de Nadia <Test> passera à 1 jour, puis à -2 jours si ses autres demandes sont approuvées.'});
    });

    test('the second administrator is told when the leave has already left the list, and the page keeps refreshing',async()=>{
      answers.board.to_answer=[leave({kind:'special',kind_label:'Congé spécial',event:'Mariage',event_days:7,can:{decide:true}})];await controller.reload();await flush();
      await set('[data-lv-granted]','6','input');expect(controller.hasDraft()).toBe(true);
      answers.approve=()=>{answers.board.to_answer=[];throw Object.assign(Error('Ce congé a changé entre-temps.'),{status:409});};
      await press('[data-lv-waiting] [data-lv-act="approve"]');
      expect(clean(q('[data-lv-waiting]'))).toBe('Aucune demande en attente.');expect(notice).toHaveBeenCalledWith('Ce congé a changé entre-temps.');
      expect(controller.hasDraft()).toBe(false);const before=calls('board').length;await controller.reload();expect(calls('board')).toHaveLength(before+1);
    });

    test('the entry never closes while it is sent, and asks before dropping what was typed',async()=>{
      const shut=()=>q('#lv-entry-card').hidden;
      await press('[data-lv-new]');await press('[data-lv-new]');expect(shut()).toBe(true);expect(confirm).not.toHaveBeenCalled();
      answers.preview={days:1,weekdays:[1],holidays:[],balances:[],over:[],clash:null};
      await press('[data-lv-new]');await set('[data-lv-ask] [name="user_id"]','21');await set('[data-lv-ask] [name="from"]','2026-11-16');
      confirm.mockResolvedValueOnce(false);await press('[data-lv-new]');expect(shut()).toBe(false);expect(confirm.mock.calls[0][0]).toMatchObject({title:'Abandonner cette saisie ?'});
      let finish;answers.create=()=>new Promise(resolve=>{finish=()=>resolve(leave({id:40,status:'approuve'}));});
      q('[data-lv-ask] form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      await press('[data-lv-new]');expect(shut()).toBe(false);expect(confirm).toHaveBeenCalledTimes(1);
      finish();await flush();expect(shut()).toBe(true);expect(notice).toHaveBeenCalledWith('Congé enregistré.');
    });

    test('grants a family event its own number of days',async()=>{
      answers.board.to_answer=[leave({kind:'special',kind_label:'Congé spécial',event:'Mariage',event_days:7,can:{decide:true}})];await controller.reload();await flush();
      expect(q('[data-lv-granted]').value).toBe('7');await set('[data-lv-granted]','6,5','input');
      answers.approve=()=>leave({status:'approuve',granted:6.5});await press('[data-lv-waiting] [data-lv-act="approve"]');
      expect(calls('approve')[0][1]).toMatchObject({granted:'6,5'});
    });

    test('shortens and cancels an approved leave, inside its dates',async()=>{
      await press('[data-lv-act="shorten"]');
      expect(q('[data-lv-shorten] [name="from"]').min).toBe('2026-08-03');expect(q('[data-lv-shorten] [name="to"]').max).toBe('2026-08-07');
      await set('[data-lv-shorten] [name="to"]','2026-08-05');await set('[data-lv-shorten] [name="to_half"]','am');
      answers.shorten=()=>leave({...approved,to:'2026-08-05',to_half:'am',days:2.5,version:'v2',can:{change:true}});
      q('[data-lv-shorten]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('shorten')[0][1]).toMatchObject({leave_id:12,version:'v1',values:JSON.stringify({from:'2026-08-03',from_half:'am',to:'2026-08-05',to_half:'am'})});
      answers.cancel=()=>leave({...approved,status:'annule',status_label:'Annulé'});await press('[data-lv-act="cancel"]');
      expect(calls('cancel')).toHaveLength(1);expect(notice).toHaveBeenCalledWith('Congé annulé : les jours reviennent.');
    });

    test('filters by person and enters a leave for someone else, never for the administrator',async()=>{
      await set('[name="person"]','22');expect([...host.querySelectorAll('[data-lv-leaves] [data-lv-item]')].map(node=>node.dataset.lvItem)).toEqual(['12']);
      await press('[data-lv-new]');expect([...q('[data-lv-ask] [name="user_id"]').options].map(option=>option.value)).toEqual(['','21']);
      answers.preview={days:2,weekdays:[1],holidays:[],balances:[],over:[],clash:null};
      await set('[data-lv-ask] [name="user_id"]','21');await set('[data-lv-ask] [name="kind"]','special');await set('[data-lv-ask] [name="event"]','e1');await set('[data-lv-ask] [name="from"]','2026-11-16');await set('[data-lv-ask] [name="granted"]','5','input');await wait();
      expect(calls('preview').pop()[1].user_id).toBe('21');
      answers.create=()=>leave({id:40,status:'approuve'});q('[data-lv-ask] form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('create')[0][1].user_id).toBe('21');expect(JSON.parse(calls('create')[0][1].values)).toMatchObject({kind:'special',event:'e1',granted:'5'});
      expect(q('#lv-entry-card').hidden).toBe(true);
    });

    test('saves the settings together, and keeps the draft when someone else changed them',async()=>{
      await set('[name="allowance"]','18','input');await press('[data-lv-add]');await set('[name="label-1"]','Naissance','input');await set('[name="days-1"]','3','input');
      q('[name="weekday"][value="6"]').click();await flush();
      await controller.reload();await flush();expect(q('[name="allowance"]').value).toBe('18');expect(controller.hasDraft()).toBe(true);
      answers.settings=()=>{throw Object.assign(Error('Ces réglages ont changé entre-temps.'),{status:409});};
      q('[data-lv-setup]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('settings')[0][1]).toEqual({operation:'settings',version:'s1',values:JSON.stringify({allowance:'18',weekdays:[1,2,3,4,5,6],events:[{id:'e1',label:'Mariage',days:'7'},{id:'',label:'Naissance',days:'3'}]})});
      expect(clean(q('[data-lv-setup] [role="alert"]'))).toBe('Ces réglages ont changé entre-temps.');expect(q('[name="allowance"]').value).toBe('18');
    });
  });

  describe('Employee card',()=>{
    const person=(overrides={})=>({user_id:21,office:true,weekdays:[],general_weekdays:[1,2,3,4,5],allowance:null,general_allowance:77,start:null,updated_label:'',canEdit:true,version:'p1',
      years:[2025,2026,2027].map(year=>({...balance({year,balance:72}),carry_open:year===2027,carry_range:year===2027?[0,72]:[0,0]})),...overrides});
    const open=async data=>{answers.person=data;host.innerHTML=window.TriplanNextLeaveCard.render();controller=window.TriplanNextLeaveCard.mount(q('[data-leave-card]'),{id:21,transport,notice});await flush();};

    test('saves the starting balance and the carried days with the version read',async()=>{
      await open(person());
      expect(clean(q('[data-leave-body]'))).toContain('Report de 2026 à choisir');
      await press('[data-leave-edit]');await set('[name="start_days"]','-2,5','input');await set('[name="start_date"]','2026-12-22','input');q('[name="weekday"][value="6"]').click();await flush();
      expect(controller.hasDraft()).toBe(true);
      answers.save_person=()=>person({version:'p2',start:{days:-2.5,date:'2026-12-22'}});q('[data-leave-form]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('save_person')[0][1]).toEqual({operation:'save_person',user_id:'21',version:'p1',values:JSON.stringify({weekdays:[6],allowance:'',start_days:'-2,5',start_date:'2026-12-22'})});
      expect(clean(q('[data-leave-body]'))).toContain('-2,5 jours au 22 déc. 2026');
      await press('[data-leave-cell="carry"][data-leave-year="2027"]');await set('[name="days"]','4','input');
      answers.save_carry=()=>person({version:'p3'});q('[data-leave-form="cell"]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
      expect(calls('save_carry')[0][1]).toEqual({operation:'save_carry',user_id:'21',version:'p2',year:2027,days:'4'});expect(notice).toHaveBeenLastCalledWith('Report enregistré.');
    });

    test('a Freelance contract shows 0 paid days, not the general number',async()=>{
      const data=person({freelance:true});data.years=data.years.map(row=>({...row,allowance:{days:0,full:0,months:12,source:'freelance'}}));await open(data);
      const text=clean(q('[data-leave-body]'));
      expect(text).toContain('Jours par an0 jour (contrat Freelance)');expect(text).toContain('Droit : 0 jour (contrat Freelance)');expect(text).not.toContain('77');
      await press('[data-leave-edit]');expect(q('[name="allowance"]').placeholder).toBe('0');
    });

    test('says when leaves took the carried days after the choice, and edits the days chosen',async()=>{
      const data=person();data.years[2]={...data.years[2],carry:3,carry_chosen:6,carry_range:[0,3]};await open(data);
      expect(clean(q('[data-leave-body]'))).toContain('Reportés de 2026 : 3 jours (6 choisis, mais des congés les ont pris depuis)');
      await press('[data-leave-cell="carry"][data-leave-year="2027"]');expect(q('[name="days"]').value).toBe('6');
    });

    test('stays hidden for an accompagnateur and read only once the person left',async()=>{
      await open(person({office:false}));expect(q('[data-leave-card]').hidden).toBe(true);
      controller.destroy();await open(person({canEdit:false}));
      expect(q('[data-leave-card]').hidden).toBe(false);expect(q('[data-leave-edit]').hidden).toBe(true);expect(q('[data-leave-cell]')).toBeNull();
    });
  });
});
