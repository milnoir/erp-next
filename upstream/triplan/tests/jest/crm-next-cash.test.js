// « RH › Caisses » (#1373): the cash transport, a person's cash and the advance dialog. Synthetic values only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
const answer=(status,body)=>({ok:status<400,status,json:async()=>body});

const line=(id,extra={})=>({id,source:'caisse',type:'avance',montant:2000,statut:'confirme',caisse:'personnelle',voyage:null,voyage_nom:null,avec:{id:1,nom:'Admin Test'},libelle:null,note:null,recorded_at:'2026-12-01T09:00:00+01:00',confirme_at:'2026-12-01T09:05:00+01:00',raison_annulation:null,...extra});
function person(extra={}){
  return {kind:'cash',id:21,name:'Ali <Test>',accompagnateur:true,solde:3500,en_attente:{entrant:600,sortant:1000},voyages:[{edition_id:720,nom:'Test — Merzouga',solde:-300}],au_dessus:true,limite:3000,
    a_confirmer:[{id:'adv-2',type:'avance',montant:600,de:{id:1,nom:'Admin Test'},voyage:720,voyage_nom:'Test — Merzouga',note:'Carburant',recorded_at:'2026-12-15T08:30:00+01:00'}],
    historique:{mouvements:[line('m-3',{type:'depense',montant:-1500,source:'terrain',libelle:'Minibus',avec:null}),line('m-2',{type:'depense',montant:-400,statut:'annule',raison_annulation:'Doublon',avec:null}),line('m-1')],suivant:3},
    version:'v1',detailsLoaded:true,...extra};
}

describe('cash transport',()=>{
  let fetchMock,api;
  beforeEach(()=>{
    window.CrmNextConfig=window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'page'};
    fetchMock=jest.fn();window.fetch=fetchMock;
    window.eval(read('transport.js'));window.eval(read('cash-data.js'));api=window.TriplanNextCash;
  });
  afterEach(()=>{delete window.TriplanNextCash;delete window.CrmNextTransport;});

  test('each operation posts to triplan_next_cash; a write sends the entry’s uuid and a retry is answered duplicate',async()=>{
    fetchMock.mockResolvedValueOnce(answer(200,{success:true,data:{rows:[],pending:[],limite:0,canEditLimit:true}}))
      .mockResolvedValueOnce(answer(200,{success:true,data:person()}))
      .mockResolvedValueOnce(answer(200,{success:true,data:{mouvements:[],suivant:null}}))
      .mockResolvedValueOnce(answer(200,{success:true,data:{voyages:[{id:720,nom:'Test — Merzouga',depart:'2027-01-12'}]}}))
      .mockResolvedValueOnce(answer(200,{success:true,data:{result:'duplicate',movement:{id:'u-1'},record:person()}}))
      .mockResolvedValueOnce(answer(200,{success:true,data:{result:'accepted',movement:{id:'h-1'},pending:[]}}))
      .mockResolvedValueOnce(answer(200,{success:true,data:{limite:10000,taches:1}}));
    await api.list();await api.get(21);await api.history(21,30);
    expect(await api.trips(21)).toEqual([{id:720,nom:'Test — Merzouga',depart:'2027-01-12'}]);
    expect((await api.advance({uuid:'u-1',user_id:21,amount:'2000,50',edition_id:'720',note:'Avance'})).record.detailsLoaded).toBe(true);
    await api.confirm('c-1','h-1');
    expect(await api.limit('10 000')).toEqual({limite:10000,taches:1});
    const bodies=fetchMock.mock.calls.map(call=>Object.fromEntries(call[1].body));
    expect(bodies.map(body=>body.operation)).toEqual(['list','read','history','trips','advance','confirm','limit']);
    expect(bodies.every(body=>body.action==='triplan_next_cash'&&body.nonce==='page')).toBe(true);
    expect(bodies[2]).toMatchObject({user_id:'21',offset:'30'});
    expect(bodies[4]).toMatchObject({uuid:'u-1',user_id:'21',amount:'2000,50',edition_id:'720',note:'Avance'});
    expect(bodies[5]).toMatchObject({uuid:'c-1',movement:'h-1'});expect(bodies[6]).toMatchObject({limit:'10 000'});
    expect(api.entry()).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('refusals keep the server wording; an unclear write may be retried with the same entry; a bad id never leaves',async()=>{
    fetchMock.mockResolvedValueOnce(answer(403,{success:false,data:{message:'Accès aux caisses refusé.'}}));
    await expect(api.get(21)).rejects.toMatchObject({message:'Accès aux caisses refusé.',status:403});
    fetchMock.mockResolvedValueOnce(answer(200,{success:true,data:{result:'rejected'}}));
    await expect(api.advance({uuid:'u-2',user_id:21,amount:'5'})).rejects.toMatchObject({uncertain:true,retry:true});
    fetchMock.mockResolvedValueOnce(answer(500,{success:false,data:{message:'Erreur serveur. Réessayez.',uncertain:true}}));
    await expect(api.confirm('c-2','h-2')).rejects.toMatchObject({uncertain:true,retry:true});
    await expect(api.get('21 OR 1')).rejects.toThrow('Caisse invalide.');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('a person’s cash',()=>{
  let host,data,options,controller;
  const q=selector=>host.querySelector(selector);
  const mount=row=>{controller?.destroy();host.innerHTML=window.PrototypeCash.render(row);controller=window.PrototypeCash.mount(host,row,options);};
  beforeEach(()=>{
    window.CrmNextI18n={money:value=>value.toFixed(2)+' MAD',tn:(count,one,other)=>(count<2?one:other).replace('{count}',count)};
    window.eval(read('cash.js'));document.body.innerHTML='<main></main>';host=document.querySelector('main');
    data={history:jest.fn(),get:jest.fn()};options={data,notify:jest.fn(),advance:jest.fn(),onReconciled:jest.fn()};mount(person());
  });
  afterEach(()=>{controller?.destroy();controller=null;delete window.PrototypeCash;});

  test('shows the balance, what waits, the open trip balances and the movements, escaped',()=>{
    expect(q('#record-name').textContent).toBe('Ali <Test>');expect(host.innerHTML).not.toContain('<Test>');
    const facts=q('.identity-figures').textContent;
    expect(facts).toContain('3500.00 MAD');expect(q('.identity-name .status-cell').textContent).toBe('Au-dessus du plafond');expect(facts).toContain('600.00 MAD');expect(facts).toContain('1000.00 MAD');
    expect([...host.querySelectorAll('.identity-fact')].map(node=>node.textContent)).toEqual(['Accompagnateur','Plafond 3000.00 MAD']);
    expect(q('[data-cash-pending]').textContent).toContain('de Admin Test · Test — Merzouga');expect(q('[data-cash-pending-count]').textContent).toBe('1');
    expect(q('[data-cash-trips]').textContent).toContain('−300.00 MAD');
    const rows=[...host.querySelectorAll('[data-cash-history] [data-cash-line]')];
    expect(rows.map(row=>row.dataset.cashLine)).toEqual(['m-3','m-2','m-1']);
    expect(rows[1].textContent).toContain('Annulé : Doublon');expect(rows[1].querySelector('.cash-amount').classList.contains('is-void')).toBe(true);
    expect(rows[0].querySelector('.cash-amount').textContent).toBe('−1500.00 MAD');expect(rows[2].querySelector('.cash-amount').textContent).toBe('+2000.00 MAD');
  });

  test('« Voir plus » appends the next page once, without repeating a line, and keeps a failure on screen',async()=>{
    data.history.mockResolvedValueOnce({mouvements:[line('m-1'),line('m-0',{montant:500})],suivant:null});
    q('[data-cash-more]').click();q('[data-cash-more]').click();await settle();
    expect(data.history).toHaveBeenCalledTimes(1);expect(data.history).toHaveBeenCalledWith(21,3);
    expect([...host.querySelectorAll('[data-cash-line]')].map(row=>row.dataset.cashLine)).toEqual(['m-3','m-2','m-1','m-0']);expect(q('[data-cash-more]').hidden).toBe(true);
    data.get.mockResolvedValueOnce(person({limite:20000,au_dessus:false}));await controller.heartbeat();
    expect(host.querySelectorAll('[data-cash-line]')).toHaveLength(4);expect(q('.identity-line').textContent).toContain('20000.00 MAD');expect(options.onReconciled).not.toHaveBeenCalled();
    mount(person());data.history.mockRejectedValueOnce(new Error('Mouvements indisponibles.'));q('[data-cash-more]').click();await settle();
    expect(q('.cash-error').hidden).toBe(false);expect(q('.cash-error').textContent).toBe('Mouvements indisponibles.');expect(q('[data-cash-more]').hidden).toBe(false);
  });

  test('« Avance » is offered for an accompagnateur only; a changed version is reported after a reread',async()=>{
    q('[data-cash-advance]').click();expect(options.advance).toHaveBeenCalledWith(expect.objectContaining({id:21}));
    mount(person({accompagnateur:false}));expect(q('[data-cash-advance]')).toBeNull();
    data.get.mockResolvedValueOnce(person({version:'v2',solde:0,au_dessus:false,a_confirmer:[]}));await controller.heartbeat();
    expect(options.onReconciled).toHaveBeenCalledWith(expect.objectContaining({version:'v2'}));
    expect(q('.identity-name').textContent).not.toContain('Au-dessus');expect(q('[data-cash-pending]').textContent).toBe('Rien en attente.');
  });
});

describe('the advance dialog',()=>{
  let data,modal,confirm,notify,dialog;
  const form=()=>document.querySelector('[data-cash-advance-form]');
  const set=(name,value)=>{const field=form().elements[name];field.value=value;field.dispatchEvent(new Event(name==='user_id'?'change':'input',{bubbles:true}));};
  const submit=()=>form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  const open=(extra={})=>window.PrototypeCash.advanceDialog({people:[{id:22,name:'Sara Test'},{id:21,name:'Ali Test'}],modal,confirm,notify,data,...extra});
  beforeEach(()=>{
    window.CrmNextI18n={money:value=>value.toFixed(2)+' MAD'};window.eval(read('cash.js'));
    document.body.innerHTML='<dialog id="modal"><h2 id="modal-title"></h2><button type="button" data-action="close-modal">Fermer</button><div id="modal-body"></div></dialog>';dialog=document.querySelector('#modal');
    modal=jest.fn((title,content)=>{document.querySelector('#modal-title').textContent=title;document.querySelector('#modal-body').replaceChildren(content);dialog.showModal();});
    confirm=jest.fn(async()=>true);notify=jest.fn();
    data={entry:jest.fn(()=>'entry-1'),trips:jest.fn(async()=>[{id:720,nom:'Test — Merzouga',depart:'2027-01-12'}]),advance:jest.fn()};
  });
  afterEach(()=>{if(dialog.open)dialog.close();delete window.PrototypeCash;});

  test('one entry, its trips, then a retry after an unclear answer sends the same uuid with the values locked',async()=>{
    const done=open({person:{id:21,name:'Ali Test'}});await settle();
    expect(modal.mock.calls[0][0]).toBe('Enregistrer une avance');expect(form().elements.user_id.value).toBe('21');
    expect([...form().elements.user_id.options].map(option=>option.textContent)).toEqual(['Choisir','Ali Test','Sara Test']);
    expect(data.trips).toHaveBeenCalledWith('21');expect(form().elements.edition_id.options[1].textContent).toBe('Test — Merzouga · 12/01/2027');
    set('amount','abc');submit();await settle();expect(form().querySelector('[role="alert"]').textContent).toContain('Saisissez un montant');expect(data.advance).not.toHaveBeenCalled();
    set('amount','2000,50');form().elements.edition_id.value='720';
    data.advance.mockRejectedValueOnce(Object.assign(new Error('Enregistrement non confirmé.'),{uncertain:true,retry:true}));submit();await settle();
    expect(form().elements.amount.disabled).toBe(true);expect(form().querySelector('[data-cash-save]').textContent).toBe('Réessayer');
    data.advance.mockResolvedValueOnce({result:'duplicate',record:{id:21,name:'Ali Test'}});submit();
    const saved=await done;
    expect(data.advance.mock.calls.map(call=>call[0])).toEqual([{uuid:'entry-1',user_id:'21',amount:'2000,50',edition_id:'720',note:''},{uuid:'entry-1',user_id:'21',amount:'2000,50',edition_id:'720',note:''}]);
    expect(data.entry).toHaveBeenCalledTimes(1);expect(saved.result).toBe('duplicate');expect(dialog.open).toBe(false);
    expect(notify).toHaveBeenCalledWith('Avance enregistrée. Elle comptera après la confirmation de Ali Test.');
  });

  test('closing with an unfinished entry asks first, from Annuler, the close button and Escape',async()=>{
    const done=open();await settle();expect(data.trips).not.toHaveBeenCalled();
    set('amount','300');confirm.mockResolvedValueOnce(false);
    document.querySelector('[data-action="close-modal"]').click();await settle();expect(confirm).toHaveBeenCalledTimes(1);expect(dialog.open).toBe(true);
    confirm.mockResolvedValueOnce(false);dialog.dispatchEvent(new Event('cancel',{cancelable:true}));await settle();expect(confirm).toHaveBeenCalledTimes(2);expect(dialog.open).toBe(true);
    form().querySelector('[data-cash-dismiss]').click();await settle();
    expect(await done).toBeNull();expect(confirm).toHaveBeenCalledTimes(3);expect(dialog.open).toBe(false);
    submit();expect(data.advance).not.toHaveBeenCalled();
  });

  test('an empty entry closes at once and a missing accompagnateur is refused before sending',async()=>{
    let done=open();await settle();submit();await settle();
    expect(form().querySelector('[role="alert"]').textContent).toBe('Choisissez un accompagnateur.');
    form().querySelector('[data-cash-dismiss]').click();expect(await done).toBeNull();expect(confirm).not.toHaveBeenCalled();
  });
});
