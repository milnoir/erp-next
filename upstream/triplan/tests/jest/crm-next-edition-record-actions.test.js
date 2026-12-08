/* « Dupliquer », « Annuler l’édition » and « Renvoyer l’évaluation équipe » from a CRM Next edition record (#642): the classic
   panel's checks and copy, sent to the unchanged triplan_create_object (with the creation dialog's request key),
   triplan_cancel_edition (preview, then cancel) and triplan_team_evaluation_resend (preview, then one send per member). */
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
  // The date control hides its native input: the creation dialog names the missing date in its error box.
  expect(document.querySelector('.next-create-body [name="date"]').required).toBe(true);
  await submit();expect(error()).toBe('Complétez « Nouvelle date de départ ».');expect(creates()).toHaveLength(0);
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

// « Renvoyer l’évaluation équipe » (#642): the classic triplan_team_evaluation_resend preview, then one send per member.
const RESEND={edition:'Test — Atlas 01/10',template:'team_manual',payload:'{"operation":"op-1"}',signature:'sig-1',
  items:[{user_id:7,name:'Membre 7',phone:'212612345678',evaluation_id:80},{user_id:8,name:'Membre 8',phone:'212698765432',evaluation_id:0}],
  excluded:[{user_id:9,name:'Membre 9',phone:'',evaluation_id:81,reason:'Évaluation déjà remplie'}]};
const sends=()=>requests.filter(row=>row.operation==='send');
const lines=()=>[...document.querySelectorAll('.crm-confirm .edition-bulk-preview li')].map(node=>node.textContent);

test('resend previews the eligible and excluded members, sends nothing on « Retour », then one send per member',async()=>{
  answers.push(reply(RESEND));
  let done=actions.resendEvaluation(91,{notify});await flush();
  expect(requests[0]).toMatchObject({action:'triplan_team_evaluation_resend',operation:'preview',edition_id:'91',nonce:'n'});
  const dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Renvoyer l’évaluation équipe ?');
  expect(dialog.querySelector(':scope > .crm-confirm__note').textContent).toBe('Test — Atlas 01/10 · Modèle : team_manual');
  expect(dialog.querySelector('.edition-bulk-preview > p').textContent).toBe('2 messages à envoyer · 1 exclu');
  expect(lines()).toEqual(['Membre 7+212612345678À envoyer','Membre 8+212698765432À envoyer','Membre 9Sans téléphoneÉvaluation déjà remplie']);
  expect([...dialog.querySelectorAll('.crm-confirm__actions button')].map(node=>node.textContent)).toEqual(['Retour','Envoyer']);
  await answer('cancel');await expect(done).resolves.toBe(false);expect(sends()).toHaveLength(0);

  answers.push(reply(RESEND),reply({phase:'accepted',message:'Accepté par WhatsApp.'}),reply({phase:'accepted',message:'Accepté par WhatsApp.'}));
  done=actions.resendEvaluation(91,{notify});await flush();await answer('confirm');
  await expect(done).resolves.toBe(true);
  expect(sends()).toEqual([7,8].map(user=>expect.objectContaining({action:'triplan_team_evaluation_resend',payload:RESEND.payload,signature:'sig-1',user_id:String(user)})));
  expect(notify).toHaveBeenCalledWith('WhatsApp : 2/2…');
  expect(notify).toHaveBeenLastCalledWith('Évaluation équipe : 2 envois acceptés.');
  expect(document.querySelector('.crm-confirm')).toBeNull();
});

test('a refusal is that member’s result; a lost answer stops and « Reprendre » replays the same preview for the rest',async()=>{
  const items=[...RESEND.items,{user_id:10,name:'Membre 10',phone:'212600000010',evaluation_id:0}];
  answers.push(reply({...RESEND,items}),reply({message:'Le téléphone a changé. Rouvrez l’action.'},409),()=>{throw new TypeError('Failed to fetch');});
  const done=actions.resendEvaluation(91,{notify});await flush();await answer('confirm');
  let dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Renvoi interrompu');
  expect(dialog.querySelector(':scope > .crm-confirm__note').textContent).toBe('Aucun envoi confirmé. 1 échec. Connexion interrompue après 1/3. Reprenez : les messages déjà traités ne seront pas renvoyés.');
  expect(lines().slice(0,3)).toEqual(['Membre 7+212612345678Le téléphone a changé. Rouvrez l’action.','Membre 8+212698765432Non traité','Membre 10+212600000010Non traité']);
  expect([...dialog.querySelectorAll('.crm-confirm__actions button')].map(node=>node.textContent)).toEqual(['Fermer','Reprendre']);

  answers.push(reply({phase:'sending',message:'Résultat incertain. Vérifiez les journaux WhatsApp avant un nouveau renvoi.'}),reply({phase:'skipped',message:'Évaluation déjà remplie ou indisponible.'}));
  await answer('confirm');
  // The interrupted member is sent again with the same signed preview: the server answers with the attempt it stored.
  expect(sends().map(row=>[row.user_id,row.payload,row.signature])).toEqual([['7',RESEND.payload,'sig-1'],['8',RESEND.payload,'sig-1'],['8',RESEND.payload,'sig-1'],['10',RESEND.payload,'sig-1']]);
  dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Résultat du renvoi');
  expect(dialog.querySelector(':scope > .crm-confirm__note').textContent).toBe('Aucun envoi confirmé. 1 ignoré. 1 envoi à vérifier dans les journaux WhatsApp. 1 échec.');
  expect([...dialog.querySelectorAll('.crm-confirm__actions button')].map(node=>node.textContent)).toEqual(['Fermer']);
  dialog.querySelector('[data-confirm-no]').click();await expect(done).resolves.toBe(true);
});

test('« Rappel WhatsApp » (#648) shows and sends the chosen member only, with the same signed preview',async()=>{
  answers.push(reply(RESEND),reply({phase:'accepted',message:'Accepté par WhatsApp.'}));
  let done=actions.resendEvaluation(91,{notify,member:8});await flush();
  const dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Envoyer le rappel WhatsApp ?');
  expect(dialog.querySelector('.edition-bulk-preview > p').textContent).toBe('1 message à envoyer');
  expect(lines()).toEqual(['Membre 8+212698765432À envoyer']);
  await answer('confirm');await expect(done).resolves.toBe(true);
  expect(sends().map(row=>[row.user_id,row.payload,row.signature])).toEqual([['8',RESEND.payload,'sig-1']]);
  expect(notify).toHaveBeenLastCalledWith('Rappel WhatsApp : 1 envoi accepté.');
  // A member who already answered is only listed with the reason.
  answers.push(reply(RESEND));
  done=actions.resendEvaluation(91,{notify,member:9});await flush();
  expect(document.querySelector('.crm-confirm h2').textContent).toBe('Rappel impossible');
  expect(lines()).toEqual(['Membre 9Sans téléphoneÉvaluation déjà remplie']);
  await answer('cancel');await expect(done).resolves.toBe(false);expect(sends()).toHaveLength(1);
});

test('no eligible member shows the exclusions with « Fermer » only; a refused preview surfaces the server message',async()=>{
  answers.push(reply({...RESEND,items:[]}));
  const done=actions.resendEvaluation(91,{notify});await flush();
  const dialog=document.querySelector('.crm-confirm');
  expect(dialog.querySelector('h2').textContent).toBe('Aucun membre à relancer');
  expect(lines()).toEqual(['Membre 9Sans téléphoneÉvaluation déjà remplie']);
  expect([...dialog.querySelectorAll('.crm-confirm__actions button')].map(node=>node.textContent)).toEqual(['Fermer']);
  await answer('cancel');await expect(done).resolves.toBe(false);expect(sends()).toHaveLength(0);

  answers.push(reply({message:'Publiez le planning équipe avant de renvoyer une évaluation.'},409));
  await expect(actions.resendEvaluation(91,{notify})).rejects.toThrow('Publiez le planning équipe avant de renvoyer une évaluation.');
  expect(sends()).toHaveLength(0);
});
