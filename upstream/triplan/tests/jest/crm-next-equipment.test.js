// Equipment (#1587): the forms and their calls, an object's record on « RH › Matériel », « Mon matériel » and the « Matériel »
// card of an employee file. The server decides (`can`); these tests check that each screen shows and sends no more than that.
// Synthetic people and objects only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const clean=node=>node.textContent.replace(/\s+/g,' ').trim();
const facts=(extra={})=>({id:33,label:'Talkie 03',type:'Talkie',number:3,brand:'Radio <Test>',serial:'SN-3',state:'service',status:'remis',status_label:'Remis',due:'2026-12-20',late:false,offer:null,...extra});
const none={offer:false,cancel:false,return:false,due:false,panne:false,perdu:false,retire:false,service:false};
const object=(extra={})=>({kind:'equipment',...facts(),note:'Chargeur dans la pochette',photo:'',holder:{id:21,name:'Salma <Test>',closed:false},last:null,version:'4',history:[{at:'2026-12-15T09:30:00+00:00',by:'Salma Test',action:'recu',person:'',detail:''},{at:'2026-12-14T09:30:00+00:00',by:'Nadia Test',action:'remis',person:'Salma Test',detail:''}],...extra,can:{...none,offer:true,return:true,due:true,panne:true,perdu:true,...extra.can}});
const mineCard=(extra={})=>({...facts(),note:'',photo:'',version:'4',...extra,can:{confirm:false,pass:true,cancel:false,...extra.can}});

describe('Equipment',()=>{
  let host,controller,answers,transport,notice,confirm,modal,dialog;
  const q=selector=>host.querySelector(selector),form=()=>document.querySelector('.eq-form');
  const calls=operation=>transport.read.mock.calls.filter(call=>(call[1] instanceof FormData?call[1].get('operation'):call[1].operation)===operation);
  const press=async node=>{node.click();await flush();};
  const set=(name,value)=>{form().elements[name].value=value;};
  const submit=async()=>{form().dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  beforeEach(()=>{
    document.body.innerHTML='<main></main><dialog id="modal"><h2 id="modal-title"></h2><button type="button" data-action="close-modal">Fermer</button><div id="modal-body"></div></dialog>';
    host=document.querySelector('main');dialog=document.querySelector('#modal');Element.prototype.scrollIntoView=jest.fn();
    let made=0;Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=>'uuid-'+(++made)});
    window.CrmNextI18n={money:(value,options)=>value.toLocaleString('fr-FR',options)+' MAD'};
    for(const name of ['equipment.js','equipment-record.js','my-equipment-page.js'])window.eval(read(name));
    answers={};notice=jest.fn();confirm=jest.fn(async()=>true);
    modal=jest.fn((title,content)=>{document.querySelector('#modal-title').textContent=title;document.querySelector('#modal-body').replaceChildren(content);dialog.showModal();});
    transport={read:jest.fn(async(action,values)=>{expect(action).toBe('triplan_next_equipment');const operation=values instanceof FormData?values.get('operation'):values.operation;const answer=answers[operation];if(answer===undefined)throw Error('unexpected '+operation);return typeof answer==='function'?answer(values):answer;})};
    window.CrmNextTransport=transport;
  });
  afterEach(()=>{controller?.destroy();controller=null;if(dialog.open)dialog.close();for(const name of ['TriplanNextEquipment','PrototypeEquipment','TriplanNextMyEquipment','CrmNextTransport'])delete window[name];});

  describe('the form of an object',()=>{
    const open=(extra={})=>window.TriplanNextEquipment.dialogs.details({call:window.TriplanNextEquipment.client(),types:['Talkie'],modal,confirm,...extra});
    test('an unclear answer keeps the same uuid and the same values, so a retry cannot add a second object',async()=>{
      const done=open();expect(clean(document.querySelector('#modal-title'))).toBe('Ajouter un objet');
      await submit();expect(form().querySelector('[role="alert"]').textContent).toBe('Indiquez le type d’objet.');expect(transport.read).not.toHaveBeenCalled();
      set('type','Talkie');set('brand','Radio');let attempt=0;
      answers.create=()=>{if(!attempt++)throw Object.assign(Error('Enregistrement non confirmé.'),{uncertain:true});return object();};
      await submit();expect(form().elements.type.disabled).toBe(true);expect(form().querySelector('[data-eq-save]').textContent).toBe('Réessayer');
      await submit();expect((await done).label).toBe('Talkie 03');expect(dialog.open).toBe(false);
      const [first,second]=calls('create').map(call=>call[1]);expect(second).toEqual(first);
      expect(JSON.parse(first.values)).toEqual({type:'Talkie',number:'',brand:'Radio',serial:'',note:''});expect(calls('create')[0][4].write).toBe(true);
    });
    test('the purchase is asked of administrators only',()=>{
      void open();expect(form().elements.price).toBeUndefined();expect(form().elements.bought_on).toBeUndefined();
      void open({administrator:true,row:object({purchase:{date:'2026-03-02',price:450.5}})});expect(form().elements.price.value).toBe('450,5');expect(form().elements.bought_on.value).toBe('2026-03-02');
    });
    test('another type takes the next number of that type, unless one was typed',async()=>{
      answers.edit=object();
      let done=open({row:object()});set('type','Enceinte');await submit();await done;
      done=open({row:object()});set('type','Enceinte');set('number','7');await submit();await done;
      done=open({row:object()});set('note','Autre note');await submit();await done;
      expect(calls('edit').map(call=>JSON.parse(call[1].values).number)).toEqual(['','7','3']);expect(calls('edit')[0][1]).toMatchObject({equipment_id:33,version:'4'});
    });
    test('closing with something typed asks first',async()=>{
      const done=open();set('type','Sac');confirm.mockResolvedValueOnce(false);
      await press(document.querySelector('[data-action="close-modal"]'));expect(dialog.open).toBe(true);
      await press(form().querySelector('[data-eq-dismiss]'));expect(await done).toBeNull();expect(dialog.open).toBe(false);
    });
  });

  describe('an object’s record',()=>{
    let options;
    const open=record=>{controller?.destroy();host.innerHTML=window.PrototypeEquipment.render(record);controller=window.PrototypeEquipment.mount(host,record,options);};
    const buttons=()=>[...host.querySelectorAll('.eq-identity .contact-actions button')].map(clean);
    beforeEach(()=>{options={notify:notice,confirm,modal,onSaved:jest.fn(),context:()=>({people:[{id:21,name:'Salma Test'},{id:22,name:'Karim Test'},{id:9,name:'Admin Test'}],types:['Talkie'],today:'2026-12-15',administrator:false,me:9})};open(object());});

    test('says who has it, until when and what happened, and shows a purchase only when the server sends one',()=>{
      expect(clean(q('.eq-identity .identity-figures'))).toBe('AvecSalma <Test>Retour prévu20 déc. 2026');expect([...host.querySelectorAll('.identity-name .badge')].map(clean)).toEqual(['Matériel','Remis']);expect(host.innerHTML).not.toContain('<Test>');
      expect([...host.querySelectorAll('[data-eq-history] strong')].map(clean)).toEqual(['Reçu par Salma Test','Remis à Salma Test, à confirmer']);
      expect(clean(q('[data-eq-details]'))).not.toContain('Prix');
      open(object({purchase:{date:'',price:450.5}}));expect(clean(q('[data-eq-details]'))).toContain('Prix d’achat450,50 MAD');
    });
    test('offers only what the server allows',()=>{
      expect(buttons()).toEqual(['Remettre à quelqu’un d’autre','Noter le retour']);
      expect(window.PrototypeEquipment.actions(object()).map(item=>item.label)).toEqual(['Modifier les détails','Date de retour','Noter une panne','Noter une perte']);
      const lost=object({state:'perdu',status:'perdu',status_label:'Perdu',holder:null,last:{id:21,name:'Salma Test'},due:'',can:{offer:false,return:false,due:false,panne:false,perdu:false,retire:true,service:true}});open(lost);
      expect(buttons()).toEqual(['Retrouvé']);expect(clean(q('.eq-identity .identity-figures'))).toBe('AvecSalma Test l’avait');expect(clean(q('.identity-name .status-cell'))).toBe('Perdu');expect(window.PrototypeEquipment.actions(lost).map(item=>item.label)).toEqual(['Modifier les détails','Retrouvé','Retirer de l’inventaire']);
    });
    test('a hand-over names the person, the return date and the version it read',async()=>{
      void press([...host.querySelectorAll('[data-eq-act="offer"]')][0]);await flush();
      // The one who already has it is not proposed.
      expect([...form().elements.to.options].map(option=>option.textContent)).toEqual(['Choisir…','Karim Test','Admin Test (moi)']);
      await submit();expect(form().querySelector('[role="alert"]').textContent).toBe('Choisissez une personne.');
      set('to','22');set('due','2026-12-30');
      answers.offer=object({version:'5',status:'a_confirmer',status_label:'À confirmer',offer:{to:{id:22,name:'Karim Test'},by:{id:9,name:'Admin Test'},due:'2026-12-30'},can:{offer:false,cancel:true}});await submit();
      expect(calls('offer')[0][1]).toEqual({operation:'offer',equipment_id:33,version:'4',to:'22',due:'2026-12-30'});
      expect(notice).toHaveBeenCalledWith('Remis : Karim Test doit confirmer.');expect(options.onSaved).toHaveBeenCalledWith(expect.objectContaining({version:'5'}));
      expect(clean(q('.eq-identity .identity-figures'))).toContain('Confirmation de Karim TestÀ rendre le 30 déc. 2026');expect(buttons()).toEqual(['Annuler la remise','Noter le retour']);
    });
    test('a return date can be taken away: the person keeps the object',async()=>{
      void controller.act('due');await flush();const clear=form().querySelector('[data-eq-clear]');expect(form().elements.due.value).toBe('2026-12-20');expect(clear.hidden).toBe(false);
      await press(clear);expect(form().elements.due.value).toBe('');expect(clear.hidden).toBe(true);answers.due=object({version:'5',due:''});await submit();
      expect(calls('due')[0][1]).toEqual({operation:'due',equipment_id:33,version:'4',due:''});expect(clean(q('.eq-identity .identity-figures'))).toContain('Sans date');
    });
    test('lost needs its reason; a refusal keeps the form open and rereads the object behind it',async()=>{
      void controller.act('perdu');await flush();await submit();expect(form().querySelector('[role="alert"]').textContent).toBe('Indiquez le motif.');
      set('reason','Oublié au bivouac');answers.state=()=>{throw Object.assign(Error('Cet objet a changé entre-temps (Nadia Test).'),{status:409});};answers.read=object({version:'6',holder:null,status:'bureau',status_label:'Au bureau',can:{return:false,due:false}});
      await submit();expect(form().querySelector('[role="alert"]').textContent).toContain('Nadia Test');expect(form().elements.reason.value).toBe('Oublié au bivouac');
      expect(calls('state')[0][1]).toEqual({operation:'state',equipment_id:33,version:'4',state:'perdu',reason:'Oublié au bivouac'});expect(clean(q('.eq-identity .identity-figures'))).toContain('AvecAu bureau');
    });
    test('after a refusal, the next try starts from the object just read; the details must be opened again',async()=>{
      const refuse=()=>{throw Object.assign(Error('Talkie 03 a changé entre-temps (Nadia Test).'),{status:409});};
      void controller.act('perdu');await flush();set('reason','Oublié');answers.state=refuse;answers.read=object({version:'6'});await submit();
      answers.state=object({version:'7',state:'perdu',status:'perdu',status_label:'Perdu',holder:null,last:{id:21,name:'Salma Test'}});await submit();
      expect(calls('state').map(call=>call[1].version)).toEqual(['4','6']);expect(dialog.open).toBe(false);
      open(object());void controller.act('edit');await flush();set('note','Longue note');answers.edit=refuse;await submit();
      expect(form().querySelector('[role="alert"]').textContent).toBe('Talkie 03 a changé entre-temps (Nadia Test). Fermez cette fenêtre et rouvrez-la pour partir des détails à jour.');
      await submit();expect(calls('edit').map(call=>call[1].version)).toEqual(['4','4']);expect(form().elements.note.value).toBe('Longue note');
    });
    test('the focus stays on the action, or goes to the name when the action is gone',async()=>{
      q('[data-eq-act="return"]').focus();answers.read=object({version:'5'});await controller.heartbeat();expect(document.activeElement).toBe(q('[data-eq-act="return"]'));
      answers.return=object({version:'6',holder:null,status:'bureau',status_label:'Au bureau',due:'',can:{return:false,due:false}});await controller.act('return');await flush();
      expect(q('[data-eq-act="return"]')).toBeNull();expect(document.activeElement).toBe(q('#record-name'));
    });
    test('says when the person asked to confirm can no longer sign in',()=>{
      open(object({status:'a_confirmer',status_label:'À confirmer',offer:{to:{id:22,name:'Karim Test'},by:{id:9,name:'Admin Test'},due:'',closed:true}}));expect(clean(q('.eq-identity .identity-figures'))).toContain('Confirmation de Karim Test Compte fermé');
    });
    test('the return is confirmed first; nothing is sent when the object changed meanwhile',async()=>{
      let accept;confirm.mockReturnValueOnce(new Promise(resolve=>{accept=resolve;}));void controller.act('return');await flush();
      answers.read=object({version:'5'});await controller.heartbeat();accept(true);await flush();
      expect(calls('return')).toHaveLength(0);expect(notice).toHaveBeenCalledWith('Cet objet a changé entre-temps. Vérifiez avant de réessayer.');
      answers.return=object({version:'6',holder:null,status:'bureau',status_label:'Au bureau',due:'',can:{return:false,due:false}});await controller.act('return');await flush();
      expect(calls('return')[0][1]).toEqual({operation:'return',equipment_id:33,version:'5'});expect(notice).toHaveBeenCalledWith('Retour noté.');
    });
    test('a photo travels as a file; a wrong one never leaves',async()=>{
      const pick=async file=>{const input=q('[data-eq-upload]');Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
      await pick(new File(['x'],'photo.pdf',{type:'application/pdf'}));expect(q('[data-eq-photo] [role="alert"]').textContent).toBe('Photo : JPG ou PNG.');expect(transport.read).not.toHaveBeenCalled();
      answers.photo=object({version:'5',photo:'/photo?id=33'});await pick(new File(['x'],'photo.jpg',{type:'image/jpeg'}));
      const body=calls('photo')[0][1];expect(body.get('equipment_id')).toBe('33');expect(body.get('version')).toBe('4');expect(body.get('file').name).toBe('photo.jpg');expect(q('.eq-photo').getAttribute('src')).toBe('/photo?id=33');expect(q('[data-eq-photo] [role="alert"]').hidden).toBe(true);
    });
  });

  describe('« Mon matériel »',()=>{
    const waiting=mineCard({id:34,label:'Talkie 04',version:'2',status:'a_confirmer',status_label:'À confirmer',offer:{to:{id:9,name:'Admin Test'},by:{id:21,name:'Salma <Test>'},due:''},can:{confirm:true,pass:false}});
    const mine=(extra={})=>({to_confirm:[waiting],held:[mineCard()],today:'2026-12-15',people:[{id:21,name:'Salma Test'}],...extra});
    const open=async(extra={})=>{controller=window.TriplanNextMyEquipment.mount(host,{notice,confirm,modal,...extra});await controller.ready;await flush();};
    test('« Reçu » is one press; the object moves to the person’s own',async()=>{
      answers.mine=mine();await open({equipmentId:'34'});
      expect(clean(q('[data-eq-confirm]'))).toContain('De Salma <Test>Sans date de retour');expect(host.innerHTML).not.toContain('<Test>');expect(document.activeElement).toBe(q('[data-eq-item="34"]'));
      answers.confirm=mine({to_confirm:[],held:[mineCard(),mineCard({id:34,label:'Talkie 04'})]});await press(q('[data-eq-act="confirm"]'));
      expect(calls('confirm')[0][1]).toEqual({operation:'confirm',equipment_id:34,version:'2'});expect(confirm).not.toHaveBeenCalled();
      expect(q('[data-eq-waiting]').hidden).toBe(true);expect(host.querySelectorAll('[data-eq-held] li')).toHaveLength(2);expect(notice).toHaveBeenCalledWith('Talkie 04 est à votre nom.');
    });
    test('opened from the bell, the object is shown once: the quiet reloads never move the reader',async()=>{
      answers.mine=mine();await open({equipmentId:'34'});q('[data-eq-act="pass"]').focus();Element.prototype.scrollIntoView.mockClear();
      await controller.reload();await flush();expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();expect(document.activeElement).toBe(q('[data-eq-act="pass"]'));expect(q('[data-eq-item="34"]').classList.contains('is-target')).toBe(true);
    });
    test('« Pas reçu » asks first; a refusal is said and the list is read again',async()=>{
      answers.mine=mine();await open();confirm.mockResolvedValueOnce(false);await press(q('[data-eq-act="decline"]'));expect(calls('decline')).toHaveLength(0);
      answers.decline=()=>{throw Error('Cette remise a été annulée.');};answers.mine=mine({to_confirm:[]});await press(q('[data-eq-act="decline"]'));await flush();
      expect(notice).toHaveBeenCalledWith('Cette remise a été annulée.');expect(q('[data-eq-waiting]').hidden).toBe(true);
    });
    test('passing an object keeps it here until the colleague confirms',async()=>{
      answers.mine=mine({to_confirm:[]});await open();void press(q('[data-eq-act="pass"]'));await flush();expect(clean(form())).toContain('L’objet reste à votre nom');
      set('to','21');answers.pass=mine({to_confirm:[],held:[mineCard({status:'a_confirmer',status_label:'À confirmer',offer:{to:{id:21,name:'Salma Test'},by:{id:9,name:'Admin Test'},due:''},can:{pass:false,cancel:true}})]});await submit();
      expect(calls('pass')[0][1]).toEqual({operation:'pass',equipment_id:33,version:'4',to:'21'});expect(clean(q('[data-eq-held]'))).toContain('Attend la confirmation de Salma Test');expect(q('[data-eq-act="cancel_pass"]')).not.toBeNull();expect(document.activeElement).toBe(q('#eq-held'));
    });
    test('nothing held, and a failed load that can be tried again',async()=>{
      answers.mine=()=>{throw Error('Matériel indisponible. Réessayez.');};await open();expect(clean(q('[data-eq-held]'))).toBe('Matériel indisponible. Réessayez.Réessayer');
      answers.mine=mine({to_confirm:[],held:[]});await press(q('[data-eq-retry]'));expect(clean(q('[data-eq-held]'))).toBe('Aucun objet de Triplan à votre nom.');
    });
  });

  test('the « Matériel » card lists what the person holds, with links only for who may open the inventory',async()=>{
    const {card}=window.TriplanNextEquipment;answers.person={user_id:21,items:[facts({late:true,status:'panne',status_label:'En panne',state:'panne'})]};
    host.innerHTML=card.render();controller=card.mount(q('[data-equipment-card]'),{id:21});await flush();
    expect(calls('person')[0][1]).toEqual({operation:'person',user_id:'21'});expect(clean(q('.eq-lines'))).toBe('Talkie 03Radio <Test> · N° de série SN-3 · À rendre le 20 déc. 2026En panne En retard');expect(q('a')).toBeNull();
    controller.destroy();host.innerHTML=card.render();controller=card.mount(q('[data-equipment-card]'),{id:21,url:'/CRM/equipment?equipment_id='});await flush();
    expect(q('a').getAttribute('href')).toBe('/CRM/equipment?equipment_id=33');expect(q('button')).toBeNull();
  });
});
