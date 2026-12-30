// « Suppressions de compte » (#1751): what the team reads and does. The server decides and answers with codes (DeletionOffice);
// these tests check each sentence, that each button sends the right call, and that nothing offers more than the server allows.
// Synthetic people, records and bookings only.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
const clean=node=>node?node.textContent.replace(/\s+/g,' ').trim():null;
const NOW='2026-12-29 11:00';
const line=(extra={})=>({id:7,account:10482,name:'Salma <Test>',gone:false,door:'app',asked:'2026-12-26 10:12',done:'',label:'running',view:'waiting',why:'',step:'',date:'',tries:0,...extra});
const gone={name:'',gone:true,done:'2026-12-27 10:12'};
const deletion=(extra={})=>({...line(),stopped:false,admin:true,now:NOW,progress:2,blockers:[],settle:[],keeps:[],review:[],...extra});
const work=(...items)=>({why:'work',items});
const supplier={id:81,kind:'provider',title:'Transport <Test>'},driver={id:3001,kind:'edition',title:'Imilchil · 12 décembre'};

let transport,answers,D;
beforeEach(()=>{
  document.body.innerHTML='';window.CrmNextI18n={t:value=>value,money:String};
  answers={};transport={read:jest.fn(async(action,{operation})=>{expect(action).toBe('triplan_next_account_deletions');const answer=answers[operation];if(answer===undefined)throw Error('unexpected '+operation);return JSON.parse(JSON.stringify(typeof answer==='function'?answer():answer));})};
  window.CrmNextTransport=transport;
  for(const name of ['records.js','account-deletions.js','account-deletions-record.js'])window.eval(read(name));
  D=window.TriplanNextDeletions;
});
const calls=operation=>transport.read.mock.calls.filter(call=>call[1].operation===operation).map(call=>call[1]);

describe('one line, in words',()=>{
  const say=extra=>{const {label,tone,text,next,detail}=D.say(line(extra),NOW);return [label,tone,text,next,detail].map(value=>value.replace(/\u00a0/g,' '));};
  const settle=(why,extra={})=>say({label:'settle',view:'todo',why,booking:220402,date:'',count:1,...extra});
  test.each([
    ['stopped for good by a supplier',{label:'blocked',why:'work',count:2,ready:false},['Bloquée','red','Travaille encore avec un fournisseur','Remplacer cette personne sur 2 fiches','Puis relancer']],
    ['the same since today',{label:'blocked',why:'work',count:1,date:'2026-12-29 15:40',tries:2},['Bloquée','red','Travaille encore avec un fournisseur','Remplacer cette personne sur 1 fiche','Corrigée aujourd’hui, elle reprend seule']],
    ['the same, too near the last try to promise it',{label:'blocked',why:'work',count:1,date:'2026-12-30 09:05',tries:25},['Bloquée','red','Travaille encore avec un fournisseur','Remplacer cette personne sur 1 fiche','Nouvel essai le 30 décembre à 09h05']],
    ['a booking left on the record',{label:'blocked',why:'booking',count:1,booking:221640,ready:false},['Bloquée','red','Une réservation est encore sur sa fiche','Mettre la réservation n° 221 640 sur la bonne fiche','Puis relancer']],
    ['several of them',{label:'blocked',why:'booking',count:3,booking:221640,ready:false},['Bloquée','red','3 réservations sont encore sur sa fiche','Les mettre sur la bonne fiche','Puis relancer']],
    ['a record merged meanwhile',{label:'blocked',why:'merged',count:1,ready:false},['Bloquée','red','Sa fiche a été fusionnée entre-temps','Annuler la fusion','Puis relancer']],
    ['nothing stops it any more',{label:'blocked',why:'fixed',ready:true},['Bloquée','red','Plus rien ne bloque','Relancer','']],
    ['a step that failed for good',{label:'error',step:'history',ready:true},['Erreur technique','red','Arrêtée à l’étape « Historique »','Relancer','Si l’erreur revient, prévenir l’équipe technique']],
    ['a later pass that keeps failing',{label:'error',step:'stage_two',date:'2026-12-29 15:40',tries:30},['Erreur technique','red','Erreur à l’étape « 30 jours après le retour »','Prévenir l’équipe technique','Nouvel essai à 15h40']],
    ['one that never started',{label:'late',why:'start',date:'2026-12-22 09:00'},['En retard','red','Prévue le 22 décembre, toujours pas commencée','Prévenir l’équipe technique','']],
    ['one that did not resume',{label:'late',why:'resume',date:'2026-12-01 09:00'},['En retard','red','Devait reprendre le 1er décembre','Prévenir l’équipe technique','']],
    ['one that cannot be read',{label:'unreadable'},['Lecture impossible','red','Cette suppression ne s’affiche pas','Prévenir l’équipe technique','']],
    ['planned after a trip',{label:'planned',why:'trip',trip:'Imilchil',date:'2027-02-08 00:00'},['Prévue','','Après son voyage « Imilchil »','8 février 2027','Annulable jusqu’à cette date']],
    ['planned, and still a supplier',{label:'planned',view:'todo',why:'work',count:1,date:'2027-02-08 00:00'},['Prévue','','Travaille encore avec un fournisseur','Remplacer cette personne sur 1 fiche','Avant le 8 février 2027']],
    ['going on',{},['En cours','blue','Suppression commencée','Elle avance seule','']],
    ['trying a step again',{why:'step',step:'sheets',date:'2026-12-29 15:40',tries:3},['En cours','blue','Erreur à l’étape « Google Sheets »','Nouvel essai à 15h40','3 essais sur 30']],
    ['corrected, and starting again by itself',{why:'fixed',step:'contact',date:'2026-12-29 15:40',tries:3},['En cours','blue','Plus rien ne bloque','Nouvel essai à 15h40','Elle reprend seule']],
    ['records and conversations to look at',{label:'review',count:3,seen:1,conversations:1,bookings:0},['À vérifier','amber','2 fiches et 1 conversation, peut-être à la même personne','Ouvrir et décider pour chacune','1 vue sur 3']],
    ['all three kinds',{label:'review',count:4,seen:2,conversations:1,bookings:2},['À vérifier','amber','1 fiche, 2 réservations et 1 conversation, peut-être à la même personne','Ouvrir et décider pour chacune','2 vues sur 4']],
    ['details kept for a trip',{label:'done',why:'kept',booking:220402,date:'2027-01-14 00:00'},['Supprimé','green','Garde les coordonnées jusqu’à 30 jours après le retour','14 janvier 2027','Réservation n° 220 402']],
    ['the last look',{label:'done',why:'check',date:'2026-12-31 10:00'},['Supprimé','green','Dernière vérification, 3 jours après','31 décembre 2026','']],
    ['the last look, failing',{label:'done',why:'step',step:'second_pass',date:'2026-12-30 08:00'},['Supprimé','green','Erreur à l’étape « Dernière vérification »','Nouvel essai le 30 décembre à 08h00','']],
    ['inside somebody else’s booking',{label:'done',why:'guest'},['Supprimé','green','Dans la réservation d’un proche, pas encore réglée','Elle avance seule','']],
    ['over',{label:'done',done:'2026-10-31 10:00'},['Supprimé','green','Le 31 octobre 2026','Rien à faire','']],
    ['called off',{label:'called_off'},['Annulée','','Par le client, avant le début','Rien à faire','']],
  ])('%s',(_name,extra,words)=>expect(say(extra)).toEqual(words));

  test('each thing to settle says what is wrong and what to do about which booking',()=>{
    expect(settle('refund',{date:'2027-01-14 00:00'})).toEqual(['À régler','amber','Un remboursement reste dû','Rembourser la réservation n° 220 402','Avant le 14 janvier : e-mail et téléphone partent ce jour-là']);
    expect(settle('refund',{date:'2027-01-14 00:00',count:3})[4]).toBe('Avant le 14 janvier : e-mail et téléphone partent ce jour-là. Et 2 autres à régler');
    expect([settle('bank')[4],settle('bank',{count:2})[4]]).toEqual(['','Et 1 autre à régler']);
    expect(Object.fromEntries(['charged','payment','bank','paid','confirmed','receipt','order','date','unreadable'].map(why=>[why,settle(why).slice(2,4)]))).toEqual({
      charged:['La banque a encaissé un paiement non enregistré','Vérifier le paiement de la réservation n° 220 402'],payment:['Un paiement est à vérifier','Vérifier le paiement de la réservation n° 220 402'],
      bank:['La banque n’a pas répondu','Vérifier le paiement de la réservation n° 220 402'],paid:['Une réservation a été payée entre-temps','Vérifier la réservation n° 220 402'],
      confirmed:['Réservation confirmée sans paiement','Enregistrer le paiement, ou annuler la réservation n° 220 402'],receipt:['Un reçu de virement n’est pas encore vérifié','Vérifier le reçu de la réservation n° 220 402'],
      order:['Une commande n’est pas marquée « livrée »','Mettre à jour la commande n° 220 402'],date:['La date du voyage est illisible','Corriger la date de la réservation n° 220 402'],unreadable:['Une réservation n’est pas lisible','Vérifier la réservation n° 220 402']});
  });
  test('every code the server can answer has its own words',()=>{
    const php=fs.readFileSync(path.resolve(__dirname,'../../includes/Website/Account/Deletion/DeletionOffice.php'),'utf8'),labels=[...new Set([...php.matchAll(/'label' => '(\w+)'/g)].map(found=>found[1]))].sort();
    expect(Object.keys(D.LABELS).sort()).toEqual(labels);
  });
  test('who it is: the name while something still has it, then the number',()=>{
    const who=extra=>D.who(line(extra)).map(value=>value.replace(/\u00a0/g,' '));
    expect(who()).toEqual(['Salma <Test>','Compte n° 10 482']);expect(who(gone)).toEqual(['Compte n° 10 482','Compte déjà supprimé']);expect(who({name:''})).toEqual(['Compte n° 10 482','Sans nom']);
  });
  test('how long ago counts days, not hours',()=>{
    const {ago}=D.view;expect([ago('2026-12-29 00:05',NOW),ago('2026-12-28 23:59',NOW),ago('2026-12-26 10:12',NOW)]).toEqual(['aujourd’hui','hier','il y a 3 jours']);
  });
});

describe('the record of a deletion',()=>{
  let host,controller,options;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const open=(extra={})=>{controller?.destroy();const record=deletion(extra);document.body.innerHTML='<main></main>';host=document.querySelector('main');host.innerHTML=window.PrototypeAccountDeletion.render(record);controller=window.PrototypeAccountDeletion.mount(host,record,options);return record;};
  const cards=()=>all('.ad-body .ad-card').map(card=>[clean(card.querySelector('h3')),...[...card.querySelectorAll('.ad-line')].map(clean)]);
  const steps=()=>all('.ad-journey li span').map(clean),press=async selector=>{q(selector).click();await flush();};
  beforeEach(()=>{
    controller=null;answers.read=()=>deletion();
    options={notify:jest.fn(),confirm:jest.fn(async()=>true),open:jest.fn(),onSaved:jest.fn(),urls:{duplicates:'/CRM/client-duplicates',conversation:id=>'/CRM/inbox?conversation='+id,bin:type=>'/wp-admin/edit.php?post_type='+type}};
  });
  afterEach(()=>controller?.destroy());

  test('blocked by a supplier: what to correct, where, and « Relancer » waits',async()=>{
    open({label:'blocked',view:'todo',why:'work',count:2,ready:false,blockers:[work(supplier,driver)]});
    expect(steps()).toEqual(['Fait','Fait','Bloquée ici','À venir']);expect(q('.ad-journey [aria-current="step"] strong').textContent).toBe('Fiche et compte');
    expect(clean(q('.ad-identity .identity-note'))).toBe('Le compte reste fermé tant que la suppression n’est pas terminée.');
    expect(cards()).toEqual([['À faire avant de relancer','Transport <Test>Fournisseur : elle est dans la liste des contactsOuvrir','Imilchil · 12 décembreElle est notée comme chauffeurOuvrir']]);
    expect(clean(q('.ad-hint'))).toBe('« Relancer » s’active quand tout est corrigé.');expect(q('test')).toBeNull(); /* A name never becomes a tag. */
    expect(all('[data-ad-restart]').map(button=>button.disabled)).toEqual([true,true]);
    await press('[data-ad-open="provider:81"]');await press('[data-ad-open="edition:3001"]');expect(options.open.mock.calls).toEqual([[81,'provider'],[3001,'edition']]);
    await press('[data-ad-restart]');expect(options.confirm).not.toHaveBeenCalled();
  });
  test('what was corrected elsewhere is ticked, then the restart opens',async()=>{
    open({label:'blocked',view:'todo',why:'work',count:2,ready:false,blockers:[work(supplier,driver)]});
    answers.read=()=>deletion({label:'blocked',view:'todo',why:'work',count:1,ready:false,blockers:[work(driver)]});
    await controller.heartbeat();expect(calls('read')).toHaveLength(0); // It has just been read.
    q('[data-ad-open="provider:81"]').focus();await controller.refresh();expect(calls('read')).toEqual([{operation:'read',deletion_id:7}]);
    expect(cards()[0].slice(1)).toEqual(['Transport <Test>Fournisseur : elle est dans la liste des contactsCorrigé','Imilchil · 12 décembreElle est notée comme chauffeurOuvrir']);expect(document.activeElement.id).toBe('record-name');
    answers.read=()=>deletion({label:'blocked',view:'todo',why:'fixed',ready:true});await controller.refresh();
    expect(clean(q('.ad-card > p'))).toBe('Plus rien ne bloque. Vous pouvez relancer.');expect(cards()[0].slice(1).every(text=>text.endsWith('Corrigé'))).toBe(true);expect(steps()[2]).toBe('À reprendre');
    expect(all('[data-ad-restart]').map(button=>button.disabled)).toEqual([false,false]);
  });
  test('coming back later reads it again',async()=>{
    open({label:'blocked',view:'todo',why:'work',count:1,ready:false,blockers:[work(supplier)]});const now=Date.now();jest.spyOn(Date,'now').mockReturnValue(now+60000);
    await controller.heartbeat();expect(calls('read')).toHaveLength(1);Date.now.mockRestore();
  });
  test('a booking put on the right record is ticked too, and somebody who cannot restart is not told to',async()=>{
    open({admin:false,label:'blocked',view:'todo',why:'booking',count:1,booking:221640,ready:false,blockers:[{why:'booking',items:[{id:221640,trash:false}]}]});
    answers.read=()=>deletion({admin:false,label:'blocked',view:'todo',why:'fixed',ready:true});await controller.refresh();
    expect(clean(q('.ad-line .ad-end'))).toBe('Corrigé');expect(clean(q('.ad-card > p'))).toBe('Plus rien ne bloque.');
  });
  test('« Relancer » says who and from where, asks first, then the record goes on',async()=>{
    open({label:'error',view:'todo',step:'history',ready:true});answers.restart=()=>deletion();
    expect(cards()).toEqual([['À faire']]);expect(clean(q('.ad-card'))).toBe('À faireArrêtée à l’étape « Historique ».RelancerSi l’erreur revient, prévenir l’équipe technique');
    options.confirm.mockResolvedValueOnce(false);await press('[data-ad-restart]');expect(calls('restart')).toHaveLength(0);
    expect(options.confirm.mock.calls[0][0]).toEqual({title:'Relancer cette suppression ?',message:'Elle reprend là où elle s’est arrêtée. Une fois terminée, rien ne peut être récupéré.',confirmLabel:'Relancer',details:[{label:'Compte',value:'Salma <Test>, n° 10\u00a0482'},{label:'Reprend à l’étape',value:'Fiche et compte'}]});
    await press('[data-ad-restart]');expect(calls('restart')).toEqual([{operation:'restart',deletion_id:7}]);expect(transport.read.mock.calls.at(-1)[4].write).toBe(true);
    expect(options.notify).toHaveBeenCalledWith('Suppression relancée.');expect(options.onSaved).toHaveBeenCalledTimes(1);expect(steps()[2]).toBe('En cours');expect(cards()).toEqual([]);expect(q('[data-ad-restart]')).toBeNull();
  });
  test('two clicks send one restart, and it cannot be closed meanwhile',async()=>{
    open({label:'error',view:'todo',step:'history',ready:true});let answer;transport.read.mockImplementationOnce(()=>new Promise(resolve=>{answer=resolve;}));
    await press('[data-ad-restart]');expect(q('[data-ad-restart]').disabled).toBe(true);expect(controller.busy()).toBe(true);expect(controller.destroy()).toBe(false);
    q('[data-ad-restart]').disabled=false;await press('[data-ad-restart]');expect(options.confirm).toHaveBeenCalledTimes(1);
    answer(deletion());await flush();expect(controller.busy()).toBe(false);expect(calls('restart')).toHaveLength(1);
  });
  test('a colleague was faster: it says so and shows today’s state',async()=>{
    open({label:'error',view:'todo',step:'history',ready:true});answers.restart=()=>{throw Object.assign(Error('Cette suppression a déjà été relancée. La liste est à jour.'),{status:409});};
    await press('[data-ad-restart]');expect(options.notify.mock.calls).toEqual([['Cette suppression a déjà été relancée. La liste est à jour.']]);expect(calls('read')).toHaveLength(1);expect(clean(q('.identity-name .status-cell,.identity-name .badge'))).toBe('En cours');
  });
  test('after a restart nothing tells to correct what was already corrected',async()=>{
    open({label:'blocked',view:'todo',why:'work',count:1,ready:false,blockers:[work(supplier)]});answers.read=()=>deletion({label:'blocked',view:'todo',why:'fixed',ready:true});await controller.refresh();
    answers.restart=()=>deletion();await press('[data-ad-restart]');expect(q('.ad-body').textContent).toBe('');
  });
  test('only an administrator restarts or deletes',()=>{
    const conversation={what:'conversation',id:4120,seen:null,channel:'whatsapp',message:901,last:'2026-12-15 18:40:00'};
    open({admin:false,label:'error',view:'todo',step:'history',ready:true});expect(q('[data-ad-restart]')).toBeNull();expect(clean(q('.ad-callout'))).toBe('Seul un administrateur peut relancer une suppression.');
    open({...gone,admin:false,label:'review',view:'todo',count:1,seen:0,conversations:1,bookings:0,progress:4,review:[conversation]});
    expect(q('[data-ad-delete]')).toBeNull();expect(q('[data-ad-seen]')).not.toBeNull();expect(q('.ad-callout')).toBeNull();
  });
  test('while the deletion is switched off, nothing promises that it goes on',()=>{
    open({stopped:true,label:'blocked',view:'todo',why:'work',count:1,date:'2026-12-29 15:40',tries:2,blockers:[work(supplier)]});
    expect(clean(q('.ad-callout'))).toBe('La suppression de compte est arrêtée. Rien n’avance tant qu’elle n’est pas réactivée. « Relancer » est bloqué.');expect(q('.ad-body').textContent).not.toMatch(/reprend seule|Nouvel essai/);
    open({stopped:true,why:'fixed',step:'contact',date:'2026-12-29 15:40',tries:3});expect(clean(q('.ad-card'))).toBe('À fairePlus rien ne bloque.');
    open({stopped:true,label:'blocked',view:'todo',why:'work',count:1,ready:false,blockers:[work(supplier)]});expect(q('.ad-hint')).toBeNull();expect(q('[data-ad-restart]').disabled).toBe(true);
  });
  test('blocked since today: it starts again by itself, without a button',()=>{
    open({label:'blocked',view:'todo',why:'work',count:1,date:'2026-12-29 15:40',tries:2,blockers:[work(supplier)]});
    expect(q('[data-ad-restart]')).toBeNull();expect(cards()[0][0]).toBe('À faire');expect(clean(q('.ad-callout'))).toBe('Nouvel essai à 15h40. Corrigez avant demain : elle reprend seule, sans « Relancer ».');
    open({label:'blocked',view:'todo',why:'work',count:1,date:'2026-12-30 09:05',tries:25,blockers:[work(supplier)]});expect(clean(q('.ad-callout'))).toBe('Nouvel essai le 30 décembre à 09h05. Ensuite, il faudra la relancer.');
    open({why:'fixed',step:'contact',date:'2026-12-29 15:40',tries:3});expect(clean(q('.ad-card'))).toBe('À fairePlus rien ne bloque. Elle reprend seule : nouvel essai à 15h40.');
  });
  test('planned: until when the customer can call it off, and what to correct before',()=>{
    open({label:'planned',view:'todo',why:'work',count:1,trip:'Imilchil',date:'2027-02-08 00:00',progress:0,blockers:[work(supplier)]});
    expect(clean(q('.identity-note'))).toBe('Elle commence le 8 février 2027, après son voyage « Imilchil ». Le client peut l’annuler jusque-là.');expect(steps()).toEqual(['À venir','À venir','À venir','À venir']);
    expect(cards()[0][0]).toBe('À faire avant le 8 février 2027');expect(q('.ad-hint,.ad-callout,[data-ad-restart]')).toBeNull();
    open({label:'called_off',view:'done',progress:0});expect(q('.ad-journey')).toBeNull();expect(clean(q('.identity-note'))).toBe('Le client l’a annulée avant le début. Son compte est ouvert.');
    open({label:'late',view:'todo',why:'start',date:'2026-12-22 09:00',progress:0});expect(steps()[0]).toBe('En retard');expect(q('.identity-note')).toBeNull();expect(clean(q('.ad-next'))).toBe('Prévenir l’équipe technique');
  });
  test('a booking on the wrong record opens beside it; one in the bin opens there',()=>{
    open({label:'blocked',view:'todo',why:'booking',count:2,booking:221640,ready:false,blockers:[{why:'booking',items:[{id:221640,trash:false},{id:221641,trash:true}]}]});
    expect(cards()[0].slice(1).map(text=>text.replace(/\u00a0/g,' '))).toEqual(['Réservation n° 221 640Encore sur la fiche de ce clientOuvrir','Réservation n° 221 641Dans la corbeille de WordPress : restaurez-la pour changer sa ficheOuvrir']);
    expect(q('[data-ad-open]').dataset.adOpen).toBe('lead:221640');const link=q('a.button');expect([link.getAttribute('href'),link.target,link.rel]).toEqual(['/wp-admin/edit.php?post_type=lead','_blank','noopener noreferrer']);
  });
  test('merged into another customer’s record: the order, and which one must never be deleted',()=>{
    open({label:'blocked',view:'todo',why:'merged',count:1,ready:false,blockers:[{why:'merged',items:[{from:{id:88120,name:'Salma Test'},into:{id:90001,name:'Karim Test'},at:'2026-12-28 09:00'}]}]});
    expect(cards().map(card=>card.map(text=>text.replace(/\u00a0/g,' ')))).toEqual([['À faire avant de relancer','Fusion du 28 décembre 2026Doublons clients : « Restaurer la fusion »Ouvrir'],
      ['Si la restauration est refusée','1Fiche n° 90 001 (l’autre client)Retirer l’e-mail et le téléphone de Salma <Test>Ouvrir','2Fiche n° 88 120 (Salma <Test>)La supprimer dans la corbeille de WordPressOuvrir']]);
    expect(clean(q('.ad-callout.is-amber'))).toBe('Ne supprimez jamais la fiche n° 90 001. C’est un autre client.');expect(all('a.button').map(link=>link.getAttribute('href'))).toEqual(['/CRM/client-duplicates','/wp-admin/edit.php?post_type=contact']);expect(q('[data-ad-open]').dataset.adOpen).toBe('contact:90001');
  });
  test('another record merged into the customer’s: it says nothing about deleting « the other customer »',()=>{
    open({label:'blocked',view:'todo',why:'merged',count:1,ready:false,blockers:[{why:'merged',items:[{from:{id:88120,name:'Karim Test'},into:null,at:''}]}]});
    expect(clean(q('.ad-card > p'))).toBe('La fiche d’un autre client a été fusionnée avec la sienne. Annulez la fusion.');expect(clean(q('.ad-line strong'))).toBe('Fusion');expect(q('.ad-callout')).toBeNull();
    expect(cards()[1][1].replace(/\u00a0/g,' ')).toBe('Fiche n° 88 120 (Karim Test)À quelqu’un d’autre : sortez-la de la corbeille de WordPress. À la même personne : supprimez-la là-bas.Ouvrir');
  });
  test('what is left to settle, until when, and the bookings that keep an address',()=>{
    open({...gone,label:'settle',view:'todo',why:'refund',booking:220402,date:'2027-01-14 00:00',count:2,progress:4,settle:[{why:'refund',booking:220402,before:'2027-01-14 00:00'},{why:'receipt',booking:220403,before:''}],keeps:[{booking:220402,until:'2027-01-14 00:00',blocked:true},{booking:220404,until:'2027-02-01 00:00',blocked:false}]});
    expect(clean(q('.identity-note'))).toBe('Le nom a été supprimé avec le compte.');expect(steps()).toEqual(['Fait','Fait','Fait','Fait']);
    expect(cards().map(card=>card.map(text=>text.replace(/\u00a0/g,' ')))).toEqual([
      ['À régler','Rembourser la réservation n° 220 402Un remboursement reste dû · avant le 14 janvier 2027Ouvrir','Vérifier le reçu de la réservation n° 220 403Un reçu de virement n’est pas encore vérifiéOuvrir'],
      ['Coordonnées gardées','Réservation n° 220 402Coordonnées gardées jusqu’au 14 janvier 2027Paiement en ligne bloquéOuvrir','Réservation n° 220 404Coordonnées gardées jusqu’au 1er février 2027Ouvrir']]);
    expect(clean(q('.ad-hint'))).toBe('Le 14 janvier 2027, l’e-mail et le téléphone partent de la réservation n° 220 402.');
  });

  describe('records and conversations that may be the same person’s',()=>{
    const alike=(extra={})=>({what:'look_alike',id:88121,seen:null,bookings:1,paid:1,...extra}),conversation=(extra={})=>({what:'conversation',id:4120,seen:null,channel:'whatsapp',message:901,last:'2026-12-15 18:40:00',...extra});
    const review=(items,extra={})=>({...gone,door:'site',label:'review',view:'todo',count:items.length,seen:items.filter(one=>one.seen).length,conversations:1,bookings:0,progress:4,review:items,...extra});
    test('each says why it is there and what hangs on it',()=>{
      open(review([alike(),alike({what:'other_record',id:88122,bookings:0,paid:0}),alike({what:'shared_contact',id:88123,bookings:3,paid:1}),alike({id:88124,bookings:2,paid:0}),alike({id:88125,bookings:2,paid:2}),alike({id:88126,bookings:1,paid:0}),{what:'linked_booking',id:220500,seen:null},conversation()]));
      expect(clean(q('.ad-count'))).toBe('0 vue sur 8');expect(all('.ad-body h3').map(clean)).toEqual(['Fiches qui se ressemblent','Réservations liées à la sienne','Conversations']);
      expect(all('.ad-words').map(node=>clean(node).replace(/\u00a0/g,' '))).toEqual(['Fiche n° 88 121Même e-mail, ou même nom et même téléphone · 1 réservation payée','Fiche n° 88 122Même nom et même e-mail · aucune réservation','Fiche n° 88 123Un autre compte se connecte avec cette fiche · 3 réservations, dont 1 payée',
        'Fiche n° 88 124Même e-mail, ou même nom et même téléphone · 2 réservations, aucune payée','Fiche n° 88 125Même e-mail, ou même nom et même téléphone · 2 réservations payées','Fiche n° 88 126Même e-mail, ou même nom et même téléphone · 1 réservation non payée','Réservation n° 220 500Réservation liée à la sienne','Conversation WhatsApp n° 4 120Dernier message le 15 décembre 2026']);
      expect(all('[data-ad-open]').map(node=>node.dataset.adOpen).slice(-2)).toEqual(['contact:88126','lead:220500']);expect(q('a.button').getAttribute('href')).toBe('/CRM/inbox?conversation=4120');expect(all('[data-ad-delete]')).toHaveLength(1);
    });
    test('« Vue, elle reste », and taking it back, keep the focus on the same line',async()=>{
      const seen={by:'Sara <Test>',at:'2026-12-29 11:00',deleted:false};open(review([alike(),conversation()]));answers.seen=()=>deletion(review([alike({seen}),conversation()]));answers.unseen=()=>deletion(review([alike(),conversation()]));
      q('[data-ad-seen]').focus();await press('[data-ad-seen]');expect(calls('seen')).toEqual([{operation:'seen',deletion_id:7,what:'look_alike',item:'88121'}]);
      expect(clean(q('.ad-by'))).toBe('Vue, elle reste · Sara <Test>, 29 décembre');expect(clean(q('.ad-count'))).toBe('1 vue sur 2');expect(document.activeElement.dataset.adUnseen).toBe('look_alike:88121');expect(q('test')).toBeNull(); /* A name never becomes a tag. */
      await press('[data-ad-unseen]');expect(calls('unseen')).toEqual([{operation:'unseen',deletion_id:7,what:'look_alike',item:'88121'}]);expect(document.activeElement.closest('[data-ad-line]').dataset.adLine).toBe('look_alike:88121');expect(options.notify.mock.calls.flat()).toEqual(['Noté : elle reste.','À vérifier de nouveau.']);
    });
    test('deleting a conversation says it is for ever, asks, and names the last message it showed',async()=>{
      open(review([conversation()]));answers.delete_conversation=()=>deletion({...gone,label:'done',view:'done',progress:4,review:[conversation({seen:{by:'Sara Test',at:'2026-12-29 11:00',deleted:true},channel:'',message:0,last:''})]});
      options.confirm.mockResolvedValueOnce(false);await press('[data-ad-delete]');expect(calls('delete_conversation')).toHaveLength(0);
      expect(options.confirm.mock.calls[0][0]).toEqual({title:'Supprimer cette conversation ?',message:'Ses messages et ses fichiers sont supprimés du CRM pour toujours. Rien ne peut être récupéré.',confirmLabel:'Supprimer',danger:true,details:[{label:'Conversation',value:'WhatsApp n° 4\u00a0120'},{label:'Dernier message',value:'15 décembre 2026'}]});
      await press('[data-ad-delete]');expect(calls('delete_conversation')).toEqual([{operation:'delete_conversation',deletion_id:7,item:4120,last:901}]);expect(transport.read.mock.calls.at(-1)[4].write).toBe(true);
      expect(clean(q('.ad-line')).replace(/\u00a0/g,' ')).toBe('Conversation n° 4 120Supprimée · Sara Test, 29 décembre');expect(q('.ad-line button,.ad-line a')).toBeNull();
    });
    test('an unclear answer to a deletion is read again before anything else is offered',async()=>{
      open(review([conversation()]));answers.delete_conversation=()=>{throw Object.assign(Error('Résultat inconnu. Vérifiez la fiche avant de réessayer.'),{uncertain:true});};answers.read=()=>deletion({...gone,label:'done',view:'done',progress:4});
      await press('[data-ad-delete]');expect(options.notify).toHaveBeenCalledWith('Résultat inconnu. Vérifiez la fiche avant de réessayer.');expect(calls('read')).toHaveLength(1);expect(q('[data-ad-delete]')).toBeNull();
    });
  });
});
