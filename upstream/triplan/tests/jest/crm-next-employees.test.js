// « RH › Employés » (#1368, exits #1369): the private employee file's transport and record. Synthetic values only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const answer=(status,body)=>({ok:status<400,status,json:async()=>body});

// The size is declared, not built: a real 10 MB file takes seconds in jsdom on a busy server.
const fileOf=(name,type,bytes=12)=>Object.defineProperty(new File(['x'],name,{type}),'size',{value:bytes});
function employee(extra={}){
  return {kind:'employee',id:44,name:'Salma <Test>',roles:['accompagnateur'],role_labels:['Accompagnateur'],status:'freelance',status_label:'Freelance',former:false,
    personal:{cin:'AB123456',birth_date:'1996-05-14',address:'12 rue Exemple\nVille',emergency_name:'Contact Test',emergency_phone:'+212 600 000 000'},
    contract:{type:'freelance',job_title:'Accompagnatrice',start_date:'2025-03-01',end_date:''},tax:{auto_entrepreneur:'',ice:'',tax_id:''},
    pay:{rib:'011780000012345678901234',cnss:'123456789',daily_rate:'450.00'},
    salaries:[{from:'2099-01-01',amount:'9000.00',state:'coming',added_label:'15/12/2026 · Admin <Test>'},{from:'',amount:'8000.00',state:'current',added_label:''}],
    documents:[{id:'a'.repeat(48),kind:'contract',kind_label:'Contrat signé',name:'contrat.pdf',size:245760,uploaded_label:'02/03/2025',uploaded_by:'Admin Test',url:'/wp-admin/admin-ajax.php?action=triplan_hr_document&user_id=44&document_id=aaa&nonce=n1'}],
    updated_label:'15/12/2026 10:30 · Admin Test',contracts:{cdi:'CDI',cdd:'CDD',freelance:'Freelance',stage:'Stage'},
    document_kinds:{contract:'Contrat signé',cin:'CIN',rib:'RIB',diploma:'Diplôme',certificate:'Attestation',other:'Autre'},version:'v1',canEdit:true,
    exit:{date:'',reason:'',reason_label:'',state:'none',can_change:true,today:'2026-12-15'},exit_reasons:{demission:'Démission',fin_contrat:'Fin de contrat',licenciement:'Licenciement'},...extra};
}

describe('employee transport',()=>{
  let fetchMock,api;
  beforeEach(()=>{
    window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'page'};
    fetchMock=jest.fn();window.fetch=fetchMock;
    window.eval(read('transport.js'));window.eval(read('employees-data.js'));api=window.TriplanNextEmployees;
  });
  afterEach(()=>{delete window.TriplanNextEmployees;delete window.CrmNextTransport;});

  test('each operation posts to triplan_next_employees with the version; the upload is multipart',async()=>{
    fetchMock.mockResolvedValue(answer(200,{success:true,data:employee({version:'v2'})}));
    await api.get(44);
    await api.save(44,'pay',{rib:'1',cnss:'',daily_rate:''},'v1');
    await api.upload(44,'cin',fileOf('cin.png','image/png'),'v1');
    await api.remove(44,'b'.repeat(48),'v1');
    const bodies=fetchMock.mock.calls.map(call=>call[1].body);
    expect(Object.fromEntries(bodies[0])).toEqual({action:'triplan_next_employees',nonce:'page',operation:'read',user_id:'44'});
    expect(Object.fromEntries(bodies[1])).toEqual({action:'triplan_next_employees',nonce:'page',operation:'save',user_id:'44',section:'pay',values:'{"rib":"1","cnss":"","daily_rate":""}',version:'v1'});
    expect(bodies[2]).toBeInstanceOf(FormData);
    expect([bodies[2].get('action'),bodies[2].get('operation'),bodies[2].get('user_id'),bodies[2].get('document_kind'),bodies[2].get('version'),bodies[2].get('file').name]).toEqual(['triplan_next_employees','upload','44','cin','v1','cin.png']);
    expect(Object.fromEntries(bodies[3])).toEqual({action:'triplan_next_employees',nonce:'page',operation:'remove',user_id:'44',document_id:'b'.repeat(48),version:'v1'});
    await api.exit(44,'2026-12-31','demission','v1');await api.exit(44,'','','v2');
    expect(Object.fromEntries(fetchMock.mock.calls[4][1].body)).toEqual({action:'triplan_next_employees',nonce:'page',operation:'exit',user_id:'44',exit_date:'2026-12-31',exit_reason:'demission',version:'v1'});
    expect(Object.fromEntries(fetchMock.mock.calls[5][1].body)).toMatchObject({operation:'exit',exit_date:'',exit_reason:'',version:'v2'});
    await api.salary(44,'2026-01-01','9 000','v1');await api.removeSalary(44,'','v2');
    expect(Object.fromEntries(fetchMock.mock.calls[6][1].body)).toEqual({action:'triplan_next_employees',nonce:'page',operation:'salary',user_id:'44',from:'2026-01-01',amount:'9 000',version:'v1'});
    expect(Object.fromEntries(fetchMock.mock.calls[7][1].body)).toEqual({action:'triplan_next_employees',nonce:'page',operation:'remove_salary',user_id:'44',from:'',version:'v2'});
  });

  test('refusals keep the server wording; an unreadable write is possibly saved; a bad id never leaves',async()=>{
    fetchMock.mockResolvedValueOnce(answer(403,{success:false,data:{message:'Accès aux fiches employés refusé.'}}));
    await expect(api.get(44)).rejects.toMatchObject({message:'Accès aux fiches employés refusé.',status:403});
    fetchMock.mockResolvedValueOnce(answer(200,{success:true,data:{kind:'employee',id:44}}));
    await expect(api.save(44,'pay',{},'v1')).rejects.toMatchObject({uncertain:true,saved:true});
    fetchMock.mockResolvedValueOnce(answer(500,{success:false,data:{message:'Erreur serveur. Réessayez.',uncertain:true}}));
    await expect(api.remove(44,'c'.repeat(48),'v1')).rejects.toMatchObject({uncertain:true,saved:true});
    await expect(api.get('44 OR 1')).rejects.toThrow('Fiche employé invalide.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('employee record',()=>{
  let host,data,options,controller,record;
  const q=selector=>host.querySelector(selector);
  const mount=row=>{controller?.destroy();record=row;host.innerHTML=window.PrototypeEmployees.render(row);controller=window.PrototypeEmployees.mount(host,row,options);};
  const edit=(section,values)=>{q('[data-employee-edit="'+section+'"]').click();for(const [name,value] of Object.entries(values)){const input=q('[data-employee-form="'+section+'"] [name="'+name+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}};
  const submit=selector=>q(selector).dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  const choose=file=>{const input=q('[data-employee-upload] [name="file"]');Object.defineProperty(input,'files',{value:file?[file]:[],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));};
  beforeEach(()=>{
    document.body.innerHTML='<div id="host"></div>';host=document.querySelector('#host');
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeCopy={write:jest.fn(async()=>{})};
    data={save:jest.fn(async(id,section,values)=>employee({[section]:{...record[section],...values},version:'v2'})),upload:jest.fn(async()=>employee({version:'v3'})),remove:jest.fn(async()=>employee({documents:[],version:'v4'})),get:jest.fn(async()=>employee({version:'v9'}))};
    options={data,notify:jest.fn(),confirm:jest.fn(async()=>true),onSaved:jest.fn(),onReconciled:jest.fn(),onChange:jest.fn()};
    window.eval(read('employees.js'));controller=null;mount(employee());
  });
  afterEach(()=>controller?.destroy());

  test('shows the file formatted and escaped, with download links and no public address',()=>{
    expect(q('h2').textContent).toBe('Salma <Test>');expect(q('Test')).toBeNull();
    const text=q('[data-employee-block="pay"]').textContent;
    expect(text).toContain('011 780 0000123456789012 34');expect(text).toContain('450');expect(q('[data-employee-block="personal"]').textContent).toContain('14/05/1996');
    expect(q('[data-employee-block="contract"]').textContent).toContain('Freelance');
    const link=q('[data-employee-documents] a');expect(link.getAttribute('href')).toContain('admin-ajax.php?action=triplan_hr_document');expect(link.hasAttribute('download')).toBe(true);
    expect(host.innerHTML).not.toContain('wp-content/uploads');
  });

  test('a section saves with its version; another draft opened on that version moves to the new one',async()=>{
    edit('personal',{cin:'CD654321'});edit('pay',{rib:'011 780 0000123456789012 34'});
    expect(controller.hasDraft()).toBe(true);
    submit('[data-employee-form="personal"]');await settle();
    expect(data.save).toHaveBeenCalledWith(44,'personal',expect.objectContaining({cin:'CD654321'}),'v1');
    submit('[data-employee-form="pay"]');await settle();
    expect(data.save).toHaveBeenLastCalledWith(44,'pay',expect.objectContaining({rib:'011 780 0000123456789012 34'}),'v2');
    expect(controller.hasDraft()).toBe(false);expect(options.notify).toHaveBeenCalledWith('Modifications enregistrées');
  });

  test('a refused save keeps the draft and shows the reason; an uncertain one locks writes until a reread',async()=>{
    data.save.mockRejectedValueOnce(Object.assign(Error('Le RIB doit compter 24 chiffres.'),{status:422}));
    Element.prototype.scrollIntoView=jest.fn();
    edit('pay',{rib:'123'});submit('[data-employee-form="pay"]');await settle();
    expect(q('[data-employee-form="pay"] [role="alert"]').textContent).toBe('Le RIB doit compter 24 chiffres.');expect(controller.hasDraft()).toBe(true);
    data.save.mockRejectedValueOnce(Object.assign(Error('Enregistrement non confirmé.'),{uncertain:true,saved:true}));
    submit('[data-employee-form="pay"]');await settle();
    expect(q('[data-employee-form="pay"] [name="rib"]').disabled).toBe(true);expect(q('[data-employee-edit="personal"]').disabled).toBe(true);
    q('[data-employee-cancel="pay"]').click();await settle();
    expect(data.get).toHaveBeenCalledWith(44);expect(q('[data-employee-edit="personal"]').disabled).toBe(false);
  });

  test('the ICE and the IF show and are required with « Oui » only; other staff have no tax status',async()=>{
    const field=name=>q('[data-employee-form="tax"] [name="'+name+'"]'),choose=value=>{field('auto_entrepreneur').value=value;field('auto_entrepreneur').dispatchEvent(new Event('change',{bubbles:true}));};
    expect(q('[data-employee-block="tax"]').textContent).toContain('Auto-entrepreneur—');expect(q('[data-employee-block="tax"]').textContent).not.toContain('ICE');
    q('[data-employee-edit="tax"]').click();
    for(const name of ['ice','tax_id']){expect(field(name).closest('label').hidden).toBe(true);expect(field(name).required).toBe(false);}
    choose('yes');
    for(const name of ['ice','tax_id']){expect(field(name).closest('label').hidden).toBe(false);expect(field(name).required).toBe(true);}
    for(const [name,value] of [['ice','000000000000000'],['tax_id','00000000']]){field(name).value=value;field(name).dispatchEvent(new Event('input',{bubbles:true}));}
    choose('no');expect(field('ice').closest('label').hidden).toBe(true);expect(field('ice').required).toBe(false);
    choose('yes');expect(field('ice').value).toBe('000000000000000');
    submit('[data-employee-form="tax"]');await settle();
    expect(data.save).toHaveBeenCalledWith(44,'tax',{auto_entrepreneur:'yes',ice:'000000000000000',tax_id:'00000000'},'v1');
    const text=q('[data-employee-block="tax"]').textContent;expect(text).toContain('Oui');expect(text).toContain('000000000000000');expect(text).toContain('00000000');
    mount(employee({roles:['commercial'],role_labels:['Commercial']}));
    expect(q('[data-employee-block="tax"]')).toBeNull();expect(q('[data-employee-block="pay"]')).not.toBeNull();
  });

  test('the salaries show newest first; one is added from its date, a same date is confirmed, and a removal too',async()=>{
    const clean=node=>node.textContent.replace(/\s+/g,' ');
    expect([...host.querySelectorAll('.employee-salaries li')].map(clean)).toEqual([expect.stringMatching(/^9.?000.*à partir du 01\/01\/2099Saisi le 15\/12\/2026 · Admin <Test>$/),expect.stringMatching(/^8.?000.*depuis le début du contrat · en vigueur$/)]);
    data.salary=jest.fn(async()=>employee({version:'v2'}));data.removeSalary=jest.fn(async()=>employee({version:'v3',salaries:[]}));
    const field=name=>q('[data-employee-form="salary"] [name="'+name+'"]');
    edit('salary',{amount:'9 500'});
    expect(field('from').value).toBe('');expect(q('[data-employee-salary-remove]')).toBeNull();
    submit('[data-employee-form="salary"]');await settle();
    expect(q('[data-employee-form="salary"] [role="alert"]').textContent).toBe('Indiquez la date de début.');expect(data.salary).not.toHaveBeenCalled();
    field('from').value='2099-01-01';field('from').dispatchEvent(new Event('input',{bubbles:true}));
    options.confirm.mockResolvedValueOnce(false);submit('[data-employee-form="salary"]');await settle();
    expect(options.confirm.mock.calls[0][0].message).toContain('commence déjà le 01/01/2099');expect(data.salary).not.toHaveBeenCalled();expect(controller.hasDraft()).toBe(true);
    submit('[data-employee-form="salary"]');await settle();
    expect(data.salary).toHaveBeenCalledWith(44,'2099-01-01','9 500','v1');expect(controller.hasDraft()).toBe(false);
    q('[data-employee-salary-remove=""]').click();await settle();
    expect(options.confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Supprimer ce salaire ?',danger:true}));
    expect(data.removeSalary).toHaveBeenCalledWith(44,'','v2');expect(q('[data-employee-block="salary"]').textContent).toContain('Aucun salaire saisi.');
    // The first salary is offered from the contract's start.
    q('[data-employee-edit="salary"]').click();expect(field('from').value).toBe('2025-03-01');
    mount(employee({canEdit:false}));expect(q('[data-employee-salary-remove]')).toBeNull();expect(q('[data-employee-edit="salary"]').hidden).toBe(true);
  });

  test('an upload is checked here first, then sent with the version; a removal is confirmed',async()=>{
    choose(fileOf('notes.docx','application/msword'));submit('[data-employee-upload]');await settle();
    expect(q('[data-employee-upload] [role="alert"]').textContent).toBe('Formats acceptés : PDF, JPG et PNG.');
    choose(fileOf('scan.pdf','application/pdf',10*1024*1024+1));submit('[data-employee-upload]');await settle();
    expect(q('[data-employee-upload] [role="alert"]').textContent).toBe('Le fichier doit faire 10 Mo au maximum.');
    expect(data.upload).not.toHaveBeenCalled();expect(controller.hasDraft()).toBe(true);
    edit('contract',{job_title:'Guide'});
    const file=fileOf('attestation.pdf','application/pdf');choose(file);q('[data-employee-upload] [name="document_kind"]').value='certificate';
    submit('[data-employee-upload]');await settle();
    expect(data.upload).toHaveBeenCalledWith(44,'certificate',file,'v1');expect(options.notify).toHaveBeenCalledWith('Document ajouté');
    q('[data-employee-remove]').click();await settle();
    expect(options.confirm).toHaveBeenCalledWith(expect.objectContaining({danger:true}));
    expect(data.remove).toHaveBeenCalledWith(44,'a'.repeat(48),'v3');
    submit('[data-employee-form="contract"]');await settle();
    expect(data.save).toHaveBeenLastCalledWith(44,'contract',expect.objectContaining({job_title:'Guide'}),'v4');
  });

  test('nothing of the file goes to browser storage; inputs ask for no autocomplete',()=>{
    const set=jest.spyOn(Storage.prototype,'setItem');
    edit('pay',{rib:'011780000012345678901234'});edit('salary',{amount:'8000'});edit('personal',{cin:'ZZ999999'});
    expect(set).not.toHaveBeenCalled();
    expect([...host.querySelectorAll('[data-employee-form] :is(input,select,textarea)')].every(input=>input.getAttribute('autocomplete')==='off')).toBe(true);
    set.mockRestore();
  });

  test('an exit is confirmed, then sent with its version; a date already reached says the account closes now',async()=>{
    data.exit=jest.fn(async(id,date,reason)=>employee({exit:{date,reason,reason_label:'Démission',state:'pending',can_change:true,today:'2026-12-15'},version:'v2'}));
    expect(q('[data-employee-block="exit"]').textContent).toContain('Aucun départ enregistré.');
    edit('exit',{date:'',reason:'demission'});submit('[data-employee-form="exit"]');await settle();
    expect(q('[data-employee-form="exit"] [role="alert"]').textContent).toBe('Indiquez la date de départ.');expect(options.confirm).not.toHaveBeenCalled();
    q('[data-employee-form="exit"] [name="date"]').value='2026-12-31';q('[data-employee-form="exit"] [name="date"]').dispatchEvent(new Event('input',{bubbles:true}));
    submit('[data-employee-form="exit"]');await settle();
    expect(options.confirm).toHaveBeenCalledWith(expect.objectContaining({danger:true,message:expect.stringContaining('passera en Former le 31/12/2026')}));
    expect(data.exit).toHaveBeenCalledWith(44,'2026-12-31','demission','v1');
    expect(q('[data-employee-block="exit"]').textContent).toContain('31/12/2026');expect(q('[data-employee-block="exit"]').textContent).toContain('Le compte passera en Former le 31/12/2026.');
    expect(options.notify).toHaveBeenCalledWith('Départ enregistré');
    // Today: the account closes at once. A refused confirmation sends nothing.
    options.confirm.mockResolvedValueOnce(false);
    edit('exit',{date:'2026-12-15',reason:'licenciement'});submit('[data-employee-form="exit"]');await settle();
    expect(options.confirm).toHaveBeenLastCalledWith(expect.objectContaining({message:expect.stringContaining('dès maintenant')}));expect(data.exit).toHaveBeenCalledTimes(1);
    // A pending exit can be cancelled.
    q('[data-employee-exit-clear]').click();await settle();
    expect(data.exit).toHaveBeenLastCalledWith(44,'','','v2');
  });

  test('an exit names what the person still has (#1587), and never refuses for it',async()=>{
    const exit={date:'',reason:'',reason_label:'',state:'none',can_change:true,today:'2026-12-15',equipment:['Talkie <03>','Enceinte 01']};data.exit=jest.fn(async(id,date,reason)=>employee({exit:{...exit,date,reason,state:'pending'},version:'v2'}));
    mount(employee({exit}));expect(q('[data-employee-block="exit"]').textContent).not.toContain('Matériel');
    edit('exit',{date:'2026-12-31',reason:'demission'});expect(q('[data-employee-block="exit"] .employee-warn').textContent).toBe('Matériel à récupérer : Talkie <03>, Enceinte 01');
    submit('[data-employee-form="exit"]');await settle();
    expect(options.confirm).toHaveBeenLastCalledWith(expect.objectContaining({message:expect.stringContaining('Matériel à récupérer : Talkie <03>, Enceinte 01. Les administrateurs reçoivent une tâche.')}));
    expect(data.exit).toHaveBeenCalledWith(44,'2026-12-31','demission','v1');expect(q('[data-employee-block="exit"] .employee-warn')).not.toBeNull();
  });

  test('an effective exit leaves the file read only: no edit, upload, removal or exit change; documents still download',()=>{
    mount(employee({canEdit:false,status:'former',status_label:'Former',former:true,exit:{date:'2026-12-01',reason:'demission',reason_label:'Démission',state:'effective',can_change:false,today:'2026-12-15'}}));
    expect([...host.querySelectorAll('[data-employee-edit]')].every(button=>button.hidden)).toBe(true);
    expect(q('[data-employee-upload]').hidden).toBe(true);expect(q('[data-employee-remove]')).toBeNull();
    expect(q('[data-employee-documents] a')).not.toBeNull();
    expect(q('[data-employee-readonly]').textContent).toContain('Lecture seule : départ effectif le 01/12/2026.');
    expect(q('[data-employee-block="exit"]').textContent).toContain('Compte fermé depuis le 01/12/2026. Fiche en lecture seule.');
    controller.edit('personal');controller.edit('exit');expect(controller.hasDraft()).toBe(false);
  });

  test('busy while a write runs: it cannot be destroyed, and a reread waits',async()=>{
    let finish;data.save.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
    edit('pay',{cnss:'123456'});submit('[data-employee-form="pay"]');await settle();
    expect(controller.busy()).toBe(true);expect(controller.destroy()).toBe(false);
    await controller.heartbeat();expect(data.get).not.toHaveBeenCalled();
    finish(employee({version:'v2'}));await settle();
    expect(controller.busy()).toBe(false);
  });
});
