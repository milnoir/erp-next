/* « Dupliquer » and « Annuler l’édition » from a CRM Next edition record (#642): the classic panel's checks and copy, sent to the
   unchanged triplan_create_object (with the creation dialog's request key) and triplan_cancel_edition (preview, then cancel). */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const reply=(value,status=200)=>({ok:status<400,status,headers:{get:()=>'{}'},json:async()=>{const data=JSON.parse(JSON.stringify(value));return status<400?{success:true,data}:{success:false,data};}});
const SOURCE={id:91,title:'Test — Atlas · 24/11/2026',short_title:'',date:'2026-11-24',featured:true};
const PREVIEW={id:91,edition:'Test — Atlas · 24/11/2026',canceled:false,completed:false,leads:18,confirmed:12,version:'cancel-v1'};
let requests,answers,notify,actions;

beforeEach(()=>{
  document.body.innerHTML='<button id="opener">Autres actions</button>';document.querySelector('#opener').focus();
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeMotion={animate:jest.fn()};
  let keys=0;window.crypto.randomUUID=jest.fn(()=>'duplicate-key-'+String(++keys).padStart(6,'0'));
  requests=[];answers=[];
  window.fetch=jest.fn(async(_url,{body})=>{const values=Object.fromEntries(body);requests.push(values);const next=answers.shift();return typeof next==='function'?next(values):next;});
  delete window.TriplanConfirm;window.eval(fs.readFileSync(path.join(__dirname,'../../assets/js/admin/confirmations.js'),'utf8'));window.eval(read('confirmation.js'));
  for(const name of ['create-wizards.js','edition-data.js','edition-record-actions.js'])window.eval(read(name));
  notify=jest.fn();window.CrmCreate.configure({confirm:jest.fn(async()=>true),notify});actions=window.TriplanNextEditionRecordActions;
});
afterEach(()=>{window.CrmCreate.destroy();document.querySelectorAll('dialog').forEach(node=>node.remove());for(const name of ['CrmCreate','TriplanNextEditions','PrototypeEditionData','TriplanNextEditionRecordActions','fetch'])delete window[name];});
const submit=async()=>{document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));await flush();};
const error=()=>document.querySelector('.next-create-error').textContent;
const submitLabel=()=>document.querySelector('.next-create-form button[type="submit"]').textContent;
const pick=value=>{const input=document.querySelector('.next-create-body [name="date"]');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));};
const creates=()=>requests.filter(row=>row.action==='triplan_create_object');
const answer=async choice=>{document.querySelector('.crm-confirm').querySelector(choice==='confirm'?'[data-confirm-yes]':'[data-confirm-no]').click();await flush();};

test('duplicate reads the saved source, asks for a different departure date and sends the classic payload with the dialog key',async()=>{
  answers.push(reply(SOURCE));
  const completion=actions.duplicate(91,{returnFocus:document.querySelector('#opener')});await flush();
  expect(requests[0]).toMatchObject({action:'triplan_creation_source',type:'edition',source:'91',nonce:'n'});
  expect(document.querySelector('#next-create-title').textContent).toBe('Dupliquer une édition');expect(submitLabel()).toBe('Dupliquer');
  const text=document.querySelector('.next-create-body').textContent;
  expect(text).toContain('À partir de : Test — Atlas · 24/11/2026');
  expect(text).toContain('Les réservations, paiements, dépenses et historiques restent sur l’original. L’original reste l’édition phare.');
  expect(document.querySelector('.next-create-body .field > span').textContent).toBe('Nouvelle date de départ *');
  // The date control hides its native input, so the dialog names a missing date itself.
  expect(document.querySelector('.next-create-body [name="date"]').required).toBe(false);
  await submit();expect(error()).toBe('Choisissez une date de départ.');
  pick('2026-11-24');await submit();expect(error()).toBe('Choisissez une date différente de celle de l’original.');expect(creates()).toHaveLength(0);
  answers.push(reply({type:'edition',id:120,ids:[120],url:'/CRM/editions?edition_id=120',message:'Fiche enregistrée.',duplicated_from:91}));
  pick('2027-01-09');await submit();
  expect(creates()).toHaveLength(1);expect(creates()[0]).toMatchObject({type:'edition',request_id:expect.stringMatching(/^duplicate-key-\d{6}$/)});
  expect(JSON.parse(creates()[0].payload)).toEqual({duplicate_source:91,date:'2027-01-09'});
  await expect(completion).resolves.toMatchObject({id:120,duplicated_from:91});expect(notify).toHaveBeenCalledWith('Édition dupliquée.','success');
  expect(document.activeElement.id).toBe('opener');
});

test('an unconfirmed or locked duplication is retried with the same key; a refusal starts a new one',async()=>{
  answers.push(reply({...SOURCE,featured:false}));
  const completion=actions.duplicate(91);await flush();
  expect(document.querySelector('.next-create-body').textContent).not.toContain('édition phare');
  pick('2027-01-09');answers.push(reply({message:'La création n’a pas pu être confirmée.'},500));await submit();
  expect(submitLabel()).toBe('Réessayer la confirmation');expect(error()).toBe('La création n’a pas pu être confirmée.');
  answers.push(reply({message:'Une création est en cours. Réessayez dans un instant.'},409));await submit();
  expect(submitLabel()).toBe('Réessayer la confirmation');
  answers.push(reply({type:'edition',id:121,ids:[121],message:'Fiche enregistrée.',duplicated_from:91}));await submit();
  const key=creates()[0].request_id;expect(creates().map(row=>row.request_id)).toEqual([key,key,key]);
  expect(new Set(creates().map(row=>row.payload)).size).toBe(1);
  await expect(completion).resolves.toMatchObject({id:121});

  answers.push(reply(SOURCE));actions.duplicate(91);await flush();pick('2027-02-06');
  answers.push(reply({message:'La fiche à dupliquer est introuvable ou indisponible.'},422));await submit();
  expect(submitLabel()).toBe('Dupliquer');expect(error()).toBe('La fiche à dupliquer est introuvable ou indisponible.');
  answers.push(reply({type:'edition',id:122,ids:[122],message:'Fiche enregistrée.'}));await submit();
  const [refused,accepted]=creates().slice(-2).map(row=>row.request_id);expect(new Set([key,refused,accepted]).size).toBe(3);
});

test('cancel shows the classic impact and rules, then cancels under the guarded action with the preview version',async()=>{
  const guardedAction=jest.fn(async(id,callback)=>callback({91:{token:'lease-token-1234567890',revision:3}}));
  answers.push(reply(PREVIEW));
  let done=actions.cancel(91,{guardedAction,notify});await flush();
  expect(requests[0]).toMatchObject({action:'triplan_cancel_edition',id:'91',operation:'preview'});
  const dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Annuler cette édition ?');
  expect(dialog.querySelector('.crm-confirm__note').textContent).toBe('12 leads confirmés passeront à « En cours » sur 18 leads liés.');
  expect([...dialog.querySelectorAll('.edition-cancel-notes p')].map(node=>node.textContent)).toEqual(['Le motif « Plan annulé » sera renseigné sur chaque lead lié. Les autres statuts et les paiements seront conservés.','La vente et le paiement seront fermés pour cette édition.']);
  expect([...dialog.querySelectorAll('dt,dd')].map(node=>node.textContent)).toEqual(['Édition','Test — Atlas · 24/11/2026']);
  expect([...dialog.querySelectorAll('button')].map(node=>node.textContent)).toEqual(['Retour','Annuler l’édition']);
  await answer('cancel');await expect(done).resolves.toBe(false);expect(guardedAction).not.toHaveBeenCalled();expect(requests).toHaveLength(1);

  answers.push(reply(PREVIEW),reply({...PREVIEW,canceled:true,completed:true,confirmed:0,moved:12,message:'Édition annulée. Les réservations confirmées sont en cours de réorientation.'}));
  done=actions.cancel(91,{guardedAction,notify});await flush();await answer('confirm');
  await expect(done).resolves.toBe(true);
  expect(guardedAction).toHaveBeenCalledWith(91,expect.any(Function));
  expect(requests.at(-1)).toMatchObject({action:'triplan_cancel_edition',id:'91',operation:'cancel',version:'cancel-v1',confirmed:'1'});
  expect(notify).toHaveBeenCalledWith('Édition annulée. Les réservations confirmées sont en cours de réorientation.');
});

test('cancel finishes a cancellation stopped part way, refuses a completed one and words each impact',async()=>{
  const guardedAction=jest.fn(async(id,callback)=>callback({}));
  answers.push(reply({...PREVIEW,canceled:true,completed:true}));
  await expect(actions.cancel(91,{guardedAction,notify})).resolves.toBe(false);
  expect(notify).toHaveBeenCalledWith('Cette édition est déjà annulée.');expect(document.querySelector('.crm-confirm')).toBeNull();

  answers.push(reply({...PREVIEW,canceled:true,confirmed:1,leads:1}));
  let done=actions.cancel(91,{guardedAction,notify});await flush();
  const dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Terminer l’annulation ?');
  expect(dialog.querySelector('.crm-confirm__note').textContent).toBe('1 lead confirmé passera à « En cours » sur 1 lead lié.');
  expect(dialog.querySelector('[data-confirm-yes]').textContent).toBe('Terminer l’annulation');
  await answer('cancel');await done;

  for(const [counts,impact,notes] of [[{leads:3,confirmed:0},'3 leads liés, aucun confirmé.',2],[{leads:0,confirmed:0},'Aucun lead n’est lié à cette édition.',1]]){
    answers.push(reply({...PREVIEW,...counts}));done=actions.cancel(91,{guardedAction,notify});await flush();
    expect(document.querySelector('.crm-confirm__note').textContent).toBe(impact);
    expect(document.querySelectorAll('.edition-cancel-notes p')).toHaveLength(notes);
    await answer('cancel');await done;
  }
  expect(guardedAction).not.toHaveBeenCalled();
});

test('a changed edition or reservation set surfaces the server refusal without a second request',async()=>{
  const guardedAction=jest.fn(async(id,callback)=>callback({}));
  answers.push(reply(PREVIEW),reply({message:'L’édition ou ses réservations ont changé. Rouvrez l’action pour vérifier.'},409));
  const done=actions.cancel(91,{guardedAction,notify});await flush();await answer('confirm');
  await expect(done).rejects.toThrow('L’édition ou ses réservations ont changé. Rouvrez l’action pour vérifier.');
  expect(requests.filter(row=>row.operation==='cancel')).toHaveLength(1);
});
