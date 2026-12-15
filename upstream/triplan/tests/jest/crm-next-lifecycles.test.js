// « Cycles de vie et workflows » (#664): one lead type at a time, its advance states and statuses, the built-in
// automations, the workflow editor with its simulation and the journal, every change kept in one draft saved or
// published through the classic triplan_journey operation.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const clone=value=>JSON.parse(JSON.stringify(value));
const NATIVE=[['lead_notification','Notification de nouveau lead'],['sheets_creation','Création de la ligne Google Sheets'],['email_payment','Emails de paiement'],
  ['email_hold','Email après expiration de réservation'],['lifecycle_start','Passage automatique en cours'],['evaluation','Ouverture automatique de l’évaluation']];
const STATES=[['new','Non traités'],['pending','En cours'],['confirmed','Confirmés'],['custom_group_trip_old','Ancien'],['custom_group_trip_vip','VIP'],['past_trip','Voyage terminé']];
const FLOW={id:'wf_relance',name:'Relance du paiement',enabled:true,statuses:['confirmed'],cancel_on_status_change:true,nodes:[
  {id:'start',kind:'trigger',data:{event:'status_changed'},next:{next:'note'},x:40,y:100},{id:'note',kind:'action',data:{action:'add_note',value:'Relancer.'},next:{},x:370,y:100}]};
const CATALOG={events:{status_changed:'Statut modifié',manual:'Action manuelle depuis le lead'},
  conditions:{status:'Statut du lead',payment_status:'Statut du paiement',evaluation_status:'Évaluation',has_email:'Email disponible'},
  actions:{set_status:'Changer le statut',add_note:'Ajouter une note commerciale',open_evaluation:'Ouvrir l’évaluation',send_email:'Envoyer un email',send_whatsapp:'Envoyer une évaluation WhatsApp'},
  emails:{booking_customer:'Réservation / commande',evaluation_request:'Demande d’évaluation'}};
const journeyDoc=()=>({states:STATES.map(([slug,label],order)=>({slug,label,enabled:slug!=='custom_group_trip_old',show_in_filters:true,show_in_editor:true,show_in_pipeline:true,order})),
  payment_states:[['paid','Payé'],['unpaid','En attente'],['refunded','Remboursé'],['pending_validation','Paiement à valider']].map(([slug,label],order)=>({slug,label,order})),
  native:Object.fromEntries(NATIVE.map(([key])=>[key,key!=='email_hold'])),workflows:[clone(FLOW)]});
const PUBLISHED_AT=1797000000;
const payload=(over={})=>{const published=journeyDoc(),draft=journeyDoc();draft.states[1].label='En discussion';
  return {canEdit:true,staging:true,type:'group_trip',types:[{key:'group_trip',label:'Voyages de groupe'},{key:'activity',label:'Activités'}],
    journey:{revision:4,published_at:PUBLISHED_AT,published_by:3,published,draft},catalog:clone(CATALOG),
    native:NATIVE.map(([key,label])=>({key,label})),counts:{new:42,pending:18,confirmed:63,custom_group_trip_vip:2},
    links:{emails:'/CRM/emails',whatsapp:'/CRM/whatsapp',evaluationForms:'/CRM/evaluation-forms?type=group_trip',finance:'/CRM/finance'},...over};};
const run=(id,over={})=>({id,lead_id:4100+id%3,name:'Relance du paiement',status:'completed',due_at:0,created_at:PUBLISHED_AT+id*60,actor:0,event:'Statut modifié',
  trace:[{minutes:0,message:'Note commerciale ajoutée.'}],message:'',...over});
const RUNS=Array.from({length:53},(_,index)=>run(999-index,index===0?{status:'waiting',due_at:PUBLISHED_AT+86400,actor:3}:{}));
const runsFor=({lead_id,before})=>{const list=RUNS.filter(item=>(!lead_id||String(item.lead_id)===String(lead_id))&&(!Number(before)||item.id<Number(before)));return {runs:list.slice(0,50)};};
const date=seconds=>new Date(seconds*1000).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'});

describe('Lifecycles page',()=>{
  let host,controller,request,journey,confirm,saved;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const mount=async(options={})=>{controller=window.TriplanNextLifecycles.mount(host,{request,journey,confirm,type:'group_trip',...options});await controller.ready;await flush();};
  const click=async node=>{node.click();await flush();};
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const toggle=async input=>{input.checked=!input.checked;input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
  const calls=operation=>journey.mock.calls.filter(call=>call[0]===operation);
  const feedback=()=>q('[data-lc-feedback]');
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    history.replaceState(null,'','/CRM/lifecycle-workflows');
    window.eval(read('lifecycles-page.js'));
    saved=null;
    request=jest.fn(async({type})=>payload(type&&type!=='group_trip'?{type}:{}));
    journey=jest.fn(async(operation,fields)=>{
      if(operation==='save'){const current=payload().journey,draft=JSON.parse(fields.document),publish=fields.publish==='1';
        saved={...current,revision:current.revision+1,draft,published:publish?draft:current.published,published_at:publish?PUBLISHED_AT+600:current.published_at};return {journey:saved};}
      if(operation==='history')return runsFor(fields);
      if(operation==='cancel')return {message:'Exécution arrêtée. Les actions déjà réalisées sont conservées.'};
      throw new Error('unexpected '+operation);
    });
    confirm=jest.fn(async()=>true);
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextLifecycles;delete window.CrmNextTransport;});

  test('opens on « Cycle de vie »: the lead types, the four advance states and the statuses with their counts and rights',async()=>{
    await mount();
    expect(request).toHaveBeenCalledWith({type:'group_trip'},expect.any(AbortSignal));
    expect(location.search).toBe('?type=group_trip&tab=lifecycle');
    expect(text(q('h1'))).toBe('Cycles de vie et workflows');
    expect(text(q('.lc-version'))).toBe('Publié le '+date(PUBLISHED_AT));
    expect(all('[data-lc-type]').map(node=>[text(node),node.getAttribute('aria-pressed')])).toEqual([['Voyages de groupe','true'],['Activités','false']]);
    expect(all('[data-lc-tab]').map(node=>[text(node),node.getAttribute('aria-selected'),node.tabIndex])).toEqual([['Cycle de vie','true',0],['Workflows','false',-1],['Journal','false',-1]]);
    // The stored draft differs from the published journey.
    expect(text(q('[data-lc-draft]'))).toBe('Brouillon enregistré · non publié');
    expect(text(q('[data-lc-publish]'))).toBe('Appliquer à staging');
    expect(all('[data-lc-payment]').map(input=>[input.dataset.lcPayment,input.value])).toEqual([['paid','Payé'],['unpaid','En attente'],['refunded','Remboursé'],['pending_validation','Paiement à valider']]);
    expect(q('[data-lc-payment-move="paid"][data-step="-1"]').disabled).toBe(true);
    expect(q('[data-lc-payment-move="pending_validation"][data-step="1"]').disabled).toBe(true);
    // The order strip lists the active statuses only; the inactive « Ancien » is in the table.
    expect(all('[data-lc-track] li').map(text)).toEqual(['Non traités','En discussion','Confirmés','VIP','Voyage terminé']);
    const rows=all('[data-lc-state]');
    expect(rows.map(row=>[row.dataset.lcState,row.querySelector('[data-lc-label]').value,text(row.querySelector('.lc-number'))])).toEqual([['new','Non traités','42'],['pending','En discussion','18'],
      ['confirmed','Confirmés','63'],['custom_group_trip_old','Ancien','0'],['custom_group_trip_vip','VIP','2'],['past_trip','Voyage terminé','0']]);
    // « new » and every status still used by leads stay active; only an unused custom status can be removed.
    expect(rows.map(row=>row.querySelector('[data-lc-flag="enabled"]').disabled)).toEqual([true,true,true,false,true,false]);
    expect(q('[data-lc-flag="enabled"][data-slug="new"]').getAttribute('aria-describedby')).toBe('lc-states-kept');
    expect(all('[data-lc-remove]').map(node=>node.dataset.lcRemove)).toEqual(['custom_group_trip_old']);
    expect(q('[data-lc-flag="show_in_editor"][data-slug="pending"]').getAttribute('aria-label')).toBe('Panneau du lead · En discussion');
    expect(q('.lc-readonly')).toBeNull();
    expect(controller.busy()).toBe(false);
  });

  test('edits the draft: labels, flags, order, a new status and removing an unused one, then saves it without effect',async()=>{
    await mount();
    await type(q('[data-lc-label="pending"]'),'En échange');
    expect(text(q('[data-lc-draft]'))).toBe('Modifications non enregistrées');
    expect(all('[data-lc-track] li').map(text)[1]).toBe('En échange');
    await toggle(q('[data-lc-flag="show_in_pipeline"][data-slug="pending"]'));
    expect(document.activeElement).toBe(q('[data-lc-flag="show_in_pipeline"][data-slug="pending"]'));
    await type(q('[data-lc-payment="refunded"]'),'Rendu');
    await click(q('[data-lc-payment-move="unpaid"][data-step="-1"]'));
    expect(all('[data-lc-payment]').map(input=>input.dataset.lcPayment)).toEqual(['unpaid','paid','refunded','pending_validation']);
    expect(text(feedback())).toBe('En attente : position 1 sur 4.');
    // At the top the « up » button is disabled: the focus goes to the field.
    expect(document.activeElement).toBe(q('[data-lc-payment="unpaid"]'));
    await click(q('[data-lc-move="past_trip"][data-step="-1"]'));
    expect(all('[data-lc-state]').map(row=>row.dataset.lcState).slice(-2)).toEqual(['past_trip','custom_group_trip_vip']);
    expect(document.activeElement).toBe(q('[data-lc-move="past_trip"][data-step="-1"]'));
    await click(q('[data-lc-add-state]'));
    const added=all('[data-lc-state]').at(-1).dataset.lcState;
    expect(added).toMatch(/^custom_group_trip_[0-9a-f]{16}$/);
    expect(document.activeElement).toBe(q('[data-lc-label="'+added+'"]'));
    await type(q('[data-lc-label="'+added+'"]'),'À rappeler');
    await click(q('[data-lc-remove="custom_group_trip_old"]'));
    expect(q('[data-lc-state="custom_group_trip_old"]')).toBeNull();
    // The focus goes to the status now at the removed one's place.
    expect(document.activeElement).toBe(q('[data-lc-label="past_trip"]'));
    expect(controller.busy()).toBe(true);
    const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);expect(leave.defaultPrevented).toBe(true);

    await click(q('[data-lc-save]'));
    expect(confirm).not.toHaveBeenCalled();
    const [operation,fields,signal,write]=calls('save')[0];
    expect([operation,fields.type,fields.revision,fields.publish,signal instanceof AbortSignal,write]).toEqual(['save','group_trip',4,'0',true,true]);
    const document_=JSON.parse(fields.document);
    expect(document_.states.slice().sort((a,b)=>a.order-b.order).map(state=>[state.slug.startsWith('custom_group_trip_')&&state.slug!=='custom_group_trip_vip'?'added':state.slug,state.label,state.order,state.show_in_pipeline]))
      .toEqual([['new','Non traités',0,true],['pending','En échange',1,false],['confirmed','Confirmés',2,true],['past_trip','Voyage terminé',3,true],['custom_group_trip_vip','VIP',4,true],['added','À rappeler',5,true]]);
    expect(document_.payment_states.map(state=>[state.slug,state.label,state.order])).toEqual([['paid','Payé',1],['unpaid','En attente',0],['refunded','Rendu',2],['pending_validation','Paiement à valider',3]]);
    // The workflows and native switches go back untouched.
    expect(document_.workflows).toEqual([FLOW]);
    expect(document_.native).toEqual(payload().journey.draft.native);
    expect(text(feedback())).toBe('Brouillon enregistré. Le parcours actif est inchangé.');
    expect(feedback().dataset.tone).toBe('success');
    expect(text(q('[data-lc-draft]'))).toBe('Brouillon enregistré · non publié');
    expect(document.activeElement).toBe(q('[data-lc-save]'));
    expect(controller.busy()).toBe(false);
  });

  test('publishes after a confirmation that sums up the changes, with the wording of staging or production',async()=>{
    await mount();
    await click(q('[data-lc-tab="workflows"]'));
    await toggle(q('[data-lc-native="email_hold"]'));
    await click(q('[data-lc-tab="lifecycle"]'));
    await click(q('[data-lc-payment-move="unpaid"][data-step="-1"]'));
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-publish]'));
    expect(calls('save')).toHaveLength(0);
    const spec=confirm.mock.calls[0][0];
    expect([spec.title,spec.confirmLabel]).toEqual(['Appliquer ce parcours à staging ?','Appliquer à staging']);
    expect([...spec.content.querySelectorAll('p')].map(text)[0]).toContain('uniquement à staging');
    expect([...spec.content.querySelectorAll('li')].map(text)).toEqual(['1 statut(s) ajouté(s) ou modifié(s).','Avance : « En attente » → « En attente » · position 1.',
      'Avance : « Payé » → « Payé » · position 2.','Email après expiration de réservation : activer','Relance du paiement : actif · 2 étapes']);
    await click(q('[data-lc-publish]'));
    expect(calls('save')[0][1].publish).toBe('1');
    expect(text(feedback())).toBe('Parcours appliqué à staging. La production est inchangée.');
    expect(text(q('[data-lc-draft]'))).toBe('À jour avec la version publiée');
    expect(text(q('.lc-version'))).toBe('Publié le '+date(PUBLISHED_AT+600));
    expect(document.activeElement).toBe(q('[data-lc-publish]'));

    controller.destroy();confirm.mockClear();request.mockImplementation(async()=>payload({staging:false}));
    await mount();
    expect(text(q('[data-lc-publish]'))).toBe('Publier');
    await click(q('[data-lc-publish]'));
    expect(confirm.mock.calls[0][0].title).toBe('Publier ce parcours ?');
    expect(text(feedback())).toBe('Parcours publié. Les nouveaux événements utilisent cette version.');
  });

  test('keeps the draft on a conflict or an unknown result and offers to reload the journey',async()=>{
    await mount();
    await type(q('[data-lc-label="pending"]'),'Modifié');
    journey.mockRejectedValueOnce(Object.assign(new Error('Une autre personne a modifié ce parcours. Rechargez la page.'),{status:409}));
    await click(q('[data-lc-save]'));
    expect(text(feedback())).toBe('Une autre personne a modifié ce parcours. Rechargez la page. Recharger le parcours');
    expect(feedback().dataset.tone).toBe('danger');
    expect([q('[data-lc-label="pending"]').value,text(q('[data-lc-draft]')),q('[data-lc-save]').disabled]).toEqual(['Modifié','Modifications non enregistrées',false]);
    // Reloading asks first while changes are unsaved, then reads the journey again.
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-reload]'));
    expect(request).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0]).toEqual(expect.objectContaining({title:'Recharger le parcours ?',danger:true}));
    await click(q('[data-lc-reload]'));
    expect(request).toHaveBeenCalledTimes(2);
    expect([q('[data-lc-label="pending"]').value,text(feedback())]).toEqual(['En discussion','']);

    // A save without a journey in its answer is an unknown result.
    journey.mockResolvedValueOnce({});
    await type(q('[data-lc-label="pending"]'),'Encore');
    await click(q('[data-lc-save]'));
    expect(text(feedback())).toBe('Résultat de l’enregistrement inconnu. Rechargez le parcours avant de poursuivre. Recharger le parcours');
    // An invalid document is said without a reload.
    journey.mockRejectedValueOnce(Object.assign(new Error('Un texte est vide ou trop long.'),{status:422}));
    await click(q('[data-lc-save]'));
    expect([text(feedback()),q('[data-lc-reload]')]).toEqual(['Un texte est vide ou trop long.',null]);
  });

  test('puts the published version back in the draft after a confirmation',async()=>{
    await mount();
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-reset]'));
    expect(q('[data-lc-label="pending"]').value).toBe('En discussion');
    await click(q('[data-lc-reset]'));
    expect(confirm.mock.calls[1][0].title).toBe('Reprendre la version publiée ?');
    expect([q('[data-lc-label="pending"]').value,text(q('[data-lc-draft]')),text(feedback())]).toEqual(['En cours','Modifications non enregistrées','Version publiée reprise dans le brouillon. Enregistrez-le pour la conserver.']);
    await click(q('[data-lc-save]'));
    expect(JSON.parse(calls('save')[0][1].document)).toEqual(payload().journey.published);
  });

  test('switches the lead type, asking first when the draft has unsaved changes, and keeps it on a failed read',async()=>{
    await mount();
    await click(q('[data-lc-type="activity"]'));
    expect(confirm).not.toHaveBeenCalled();
    expect(request).toHaveBeenLastCalledWith({type:'activity'},expect.any(AbortSignal));
    expect([q('[data-lc-type="activity"]').getAttribute('aria-pressed'),location.search]).toEqual(['true','?type=activity&tab=lifecycle']);
    await type(q('[data-lc-label="pending"]'),'Changé');
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-type="group_trip"]'));
    expect(confirm.mock.calls[0][0]).toEqual(expect.objectContaining({title:'Changer de type sans enregistrer ?',danger:true}));
    expect([request.mock.calls.length,q('[data-lc-type="activity"]').getAttribute('aria-pressed')]).toEqual([2,'true']);
    request.mockRejectedValueOnce(new Error('Cycles de vie indisponibles. Réessayez.'));
    await click(q('[data-lc-type="group_trip"]'));
    expect([q('[data-lc-type="activity"]').getAttribute('aria-pressed'),q('[data-lc-label="pending"]').value,text(feedback()),location.search])
      .toEqual(['true','Changé','Cycles de vie indisponibles. Réessayez.','?type=activity&tab=lifecycle']);
  });

  test('groups the built-in automations of the type, marks a changed switch and opens the workflow editor',async()=>{
    await mount({tab:'workflows'});
    expect(all('.lc-stage legend').map(text)).toEqual(['01Création','02Paiement & suivi','03Déroulement','04Évaluation']);
    const switchText=node=>[...node.querySelector('.lc-switch-text').children].map(text);
    expect(all('.lc-stage .lc-switch').map(switchText)).toEqual([['Notification de nouveau lead','Activée'],['Création de la ligne Google Sheets','Activée'],['Emails de paiement','Activée'],
      ['Email après expiration de réservation','En pause'],['Passage automatique en cours','Activée'],['Ouverture automatique de l’évaluation','Activée']]);
    expect(all('[data-lc-native]').every(input=>input.getAttribute('role')==='switch'&&input.classList.contains('crm-toggle'))).toBe(true);
    await toggle(q('[data-lc-native="email_hold"]'));
    expect(switchText(q('[data-lc-native="email_hold"]').closest('.lc-switch'))).toEqual(['Email après expiration de réservation','Activée · brouillon modifié']);
    expect(document.activeElement).toBe(q('[data-lc-native="email_hold"]'));
    expect(text(q('[data-lc-draft]'))).toBe('Modifications non enregistrées');
    expect(all('.lc-links a').map(link=>link.getAttribute('href'))).toEqual(['http://localhost/CRM/emails','http://localhost/CRM/whatsapp','http://localhost/CRM/evaluation-forms?type=group_trip','http://localhost/CRM/finance']);
    // The editor: the first workflow, its diagram (cards placed from the stored positions), its steps and the trigger's settings.
    expect([...q('[data-lc-flow]').options].map(option=>[option.value,option.text,option.selected])).toEqual([['wf_relance','Relance du paiement',true]]);
    expect([q('[data-lc-flow-name]').value,q('[data-lc-flow-enabled]').checked,q('[data-lc-flow-enabled]').getAttribute('role')]).toEqual(['Relance du paiement',true,'switch']);
    expect(all('[data-lc-entry-status]').map(input=>[input.dataset.lcEntryStatus,input.checked])).toEqual([['new',false],['pending',false],['confirmed',true],['custom_group_trip_vip',false],['past_trip',false]]);
    expect(q('[data-lc-flow-cancel]').checked).toBe(true);
    expect(all('[data-lc-node]').map(node=>[node.dataset.lcNode,node.style.left,node.style.top,text(node.querySelector('strong'))])).toEqual([['start','80px','140px','Statut modifié'],['note','410px','140px','Ajouter une note commerciale']]);
    expect(all('[data-lc-edges] [data-edge]').map(path=>path.dataset.edge)).toEqual(['start:next']);
    expect(q('[data-lc-canvas]').getAttribute('aria-label')).toBe('Diagramme du workflow');
    expect(all('[data-lc-step]').map(text)).toEqual(['1. Statut modifié','2. Ajouter une note commerciale']);
    expect(text(q('#lc-inspector-title'))).toBe('Statut modifié');
    expect([...q('[data-lc-node-field="event"]').options].map(option=>option.text)).toEqual(['Statut modifié','Action manuelle depuis le lead']);
    expect([...q('[data-lc-node-field="next:next"]').options].map(option=>[option.text,option.selected])).toEqual([['Fin de cette branche',false],['Ajouter une note commerciale',true]]);
    expect(q('[data-lc-remove-node]')).toBeNull();
    await click(q('[data-lc-step="note"]'));
    expect([text(q('#lc-inspector-title')),q('textarea[data-lc-node-field="value"]').value,q('[data-lc-step="note"]').getAttribute('aria-pressed')]).toEqual(['Ajouter une note commerciale','Relancer.','true']);
    expect(q('[data-lc-node="note"]').classList.contains('is-selected')).toBe(true);
    expect(document.activeElement).toBe(q('[data-lc-step="note"]'));
    await click(q('[data-lc-save]'));
    const sent=JSON.parse(calls('save')[0][1].document);
    expect([sent.native.email_hold,sent.workflows]).toEqual([true,[FLOW]]);
  });

  test('edits a workflow: settings, start conditions, steps and their connections, then saves the draft',async()=>{
    await mount({tab:'workflows'});
    await type(q('[data-lc-flow-name]'),'Relance avance');
    expect(q('[data-lc-flow] option[value="wf_relance"]').textContent).toBe('Relance avance');
    await toggle(q('[data-lc-flow-enabled]'));
    expect(text(q('[data-lc-flow-enabled-text]'))).toBe('Non');
    await toggle(q('[data-lc-entry-status="pending"]'));
    await toggle(q('[data-lc-entry-status="confirmed"]'));
    await toggle(q('[data-lc-flow-cancel]'));
    expect(text(q('[data-lc-draft]'))).toBe('Modifications non enregistrées');

    // A condition beside the selected trigger, moved below the card already there; its field and operator.
    await click(q('[data-lc-add="condition"]'));
    const condition=q('.lc-node.is-selected').dataset.lcNode;
    expect(condition).toMatch(/^n_[a-z0-9]{16}$/);
    expect([q('[data-lc-node="'+condition+'"]').style.left,q('[data-lc-node="'+condition+'"]').style.top]).toEqual(['400px','270px']);
    expect(document.activeElement).toBe(q('[data-lc-select="'+condition+'"]'));
    expect(text(q('[data-lc-flow-status]'))).toBe('Étape ajoutée : Évaluation = À remplir. Reliez-la depuis l’étape précédente.');
    expect([...q('[data-lc-node-field="value"]').options].map(option=>option.text)).toEqual(['Pas encore ouverte','À remplir','Remplie']);
    expect(all('[data-lc-node="'+condition+'"] [data-lc-port]').map(port=>port.dataset.lcPort)).toEqual(['yes','no']);
    const choose=async(key,value)=>{const select=q('[data-lc-node-field="'+key+'"]');select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
    await choose('field','payment_status');
    expect([text(q('#lc-inspector-title')),q('[data-lc-node-field="value"]').value]).toEqual(['Statut du paiement = Payé','paid']);
    expect([...q('[data-lc-node-field="value"]').options].map(option=>option.text)).toEqual(['Payé','En attente','Remboursé','Paiement à valider']);
    await choose('operator','not_equals');
    expect(text(q('[data-lc-node="'+condition+'"] strong'))).toBe('Statut du paiement ≠ Payé');
    expect(all('.lc-next .field > span').map(text)).toEqual(['Si oui','Si non']);
    await choose('next:yes','note');
    // The trigger now goes to the condition; an exit back to where it started is refused.
    await click(q('[data-lc-step="start"]'));
    await choose('next:next',condition);
    expect(all('[data-lc-edges] [data-edge]').map(path=>path.dataset.edge)).toEqual(['start:next',condition+':yes']);
    expect(all('.lc-edge-label').map(text)).toEqual(['Oui']);
    await click(q('[data-lc-step="note"]'));
    await choose('next:next',condition);
    expect([text(q('[data-lc-flow-status]')),q('[data-lc-flow-status]').dataset.tone,q('[data-lc-node-field="next:next"]').value]).toEqual(['Cette connexion créerait une boucle.','danger','']);

    // A delay after the note, then an action whose value follows the action chosen.
    await click(q('[data-lc-add="delay"]'));
    const delay=q('.lc-node.is-selected').dataset.lcNode;
    expect(q('[data-lc-node-field="minutes"]').value).toBe('1440');
    await type(q('[data-lc-node-field="minutes"]'),'60');
    expect([text(q('#lc-inspector-title')),text(q('[data-lc-step="'+delay+'"]'))]).toEqual(['Attendre 60 min','4. Attendre 60 min']);
    await click(q('[data-lc-step="note"]'));
    await choose('next:next',delay);
    await click(q('[data-lc-step="'+delay+'"]'));
    await click(q('[data-lc-add="action"]'));
    const action=q('.lc-node.is-selected').dataset.lcNode;
    expect(q('textarea[data-lc-node-field="value"]').value).toBe('Suivi commercial à effectuer.');
    await choose('action','send_email');
    expect([q('[data-lc-node-field="value"]').value,[...q('[data-lc-node-field="value"]').options].map(option=>option.text)]).toEqual(['booking_customer',['Réservation / commande','Demande d’évaluation']]);
    expect(text(q('.lc-inspector'))).toContain('Vérifiez les étapes intégrées pour éviter un double envoi.');
    await choose('action','send_whatsapp');
    expect([...q('[data-lc-node-field="value"]').options].map(option=>[option.value,option.text])).toEqual([['first','Premier modèle du type de lead'],['reminder','Modèle de rappel du type de lead']]);
    await choose('action','set_status');
    expect([q('[data-lc-node-field="value"]').value,[...q('[data-lc-node-field="value"]').options].map(option=>option.value)]).toEqual(['new',['new','pending','confirmed','custom_group_trip_vip','past_trip']]);
    await choose('action','open_evaluation');
    expect(q('[data-lc-node-field="value"]')).toBeNull();
    await choose('action','add_note');
    await type(q('textarea[data-lc-node-field="value"]'),'Appeler le client.');
    expect(text(q('[data-lc-node="'+action+'"] small'))).toBe('Appeler le client.');

    // Removing a step removes the connections that reached it.
    await click(q('[data-lc-step="'+delay+'"]'));
    await click(q('[data-lc-remove-node]'));
    expect(text(q('[data-lc-flow-status]'))).toBe('Étape retirée : Attendre 60 min.');
    expect(document.activeElement).toBe(q('[data-lc-step]'));
    expect(all('[data-lc-step]').map(text)).toEqual(['1. Statut modifié','2. Ajouter une note commerciale','3. Statut du paiement ≠ Payé','4. Ajouter une note commerciale']);

    await click(q('[data-lc-save]'));
    const flow=JSON.parse(calls('save')[0][1].document).workflows[0],byId=Object.fromEntries(flow.nodes.map(node=>[node.id,node]));
    expect([flow.name,flow.enabled,flow.statuses,flow.cancel_on_status_change,flow.nodes.length]).toEqual(['Relance avance',false,['pending'],false,4]);
    expect([byId.start.next,byId.note.next,byId[condition].data,byId[condition].next,byId[action].data]).toEqual([{next:condition},{},{field:'payment_status',operator:'not_equals',value:'paid'},
      {yes:'note'},{action:'add_note',value:'Appeler le client.'}]);
    expect(text(feedback())).toBe('Brouillon enregistré. Le parcours actif est inchangé.');
  });

  test('creates, switches and deletes workflows, and sums the deletion up before publishing',async()=>{
    await mount({tab:'workflows'});
    await click(q('[data-lc-new-flow]'));
    expect([...q('[data-lc-flow]').options].map(option=>[option.text,option.selected])).toEqual([['Relance du paiement',false],['Nouveau workflow',true]]);
    expect(document.activeElement).toBe(q('[data-lc-flow-name]'));
    expect([q('[data-lc-flow-enabled]').checked,all('[data-lc-entry-status]').some(input=>input.checked),q('[data-lc-flow-cancel]').checked]).toEqual([false,false,true]);
    expect(all('[data-lc-step]').map(text)).toEqual(['1. Action manuelle depuis le lead','2. Ajouter une note commerciale']);
    expect(all('[data-lc-edges] [data-edge]')).toHaveLength(1);
    const created=q('[data-lc-flow]').value;
    expect(created).toMatch(/^wf_[a-z0-9]{16}$/);
    const select=q('[data-lc-flow]');select.value='wf_relance';select.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect([q('[data-lc-flow-name]').value,all('[data-lc-step]').map(text)]).toEqual(['Relance du paiement',['1. Statut modifié','2. Ajouter une note commerciale']]);
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-delete-flow]'));
    expect(confirm.mock.calls[0][0]).toEqual(expect.objectContaining({title:'Supprimer ce workflow ?',message:'La suppression prendra effet à la publication. Les exécutions en attente de ce workflow seront arrêtées.',danger:true}));
    expect(q('[data-lc-flow]').options).toHaveLength(2);
    await click(q('[data-lc-delete-flow]'));
    expect([...q('[data-lc-flow]').options].map(option=>option.value)).toEqual([created]);
    expect(text(q('[data-lc-flow-status]'))).toBe('« Relance du paiement » retiré du brouillon. La suppression prendra effet à la publication.');
    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-publish]'));
    expect([...confirm.mock.calls.at(-1)[0].content.querySelectorAll('li')].map(text).slice(-2)).toEqual(['Nouveau workflow : désactivé · 2 étapes','Relance du paiement : supprimé']);
    await click(q('[data-lc-delete-flow]'));
    expect([...q('.lc-flow-empty').children].map(text).filter(Boolean)).toEqual(['Dessinez votre premier workflow','Commencez avec une action manuelle, puis ajoutez les étapes dont votre équipe a besoin.','Créer un workflow']);
    expect(document.activeElement).toBe(q('[data-lc-new-flow]'));
    await click(q('[data-lc-save]'));
    expect(JSON.parse(calls('save')[0][1].document).workflows).toEqual([]);
  });

  test('connects and moves cards with the pointer or the keyboard, zooms and arranges the diagram',async()=>{
    await mount({tab:'workflows'});
    await click(q('[data-lc-add="condition"]'));
    const condition=q('.lc-node.is-selected').dataset.lcNode;
    const pointer=(target,type,x=0,y=0)=>target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y}));
    const drop=async(port,card)=>{document.elementFromPoint=jest.fn(()=>card);pointer(port,'pointerdown');pointer(window,'pointermove',120,40);pointer(window,'pointerup',120,40);await flush();};
    await drop(q('[data-lc-port="next"][data-node="start"]'),q('[data-lc-node="'+condition+'"] strong'));
    expect(text(q('[data-lc-flow-status]'))).toBe('Statut modifié · Continuer vers : Évaluation = À remplir.');
    expect(all('[data-lc-edges] [data-edge]').map(path=>path.dataset.edge)).toEqual(['start:next']);
    expect(q('[data-lc-draft-edge]').getAttribute('d')).toBe('');
    await drop(q('[data-lc-port="no"][data-node="'+condition+'"]'),q('[data-lc-node="start"]'));
    expect([text(q('[data-lc-flow-status]')),q('[data-lc-flow-status]').dataset.tone]).toEqual(['Le déclencheur démarre le workflow : il ne reçoit pas de connexion.','danger']);
    await drop(q('[data-lc-port="no"][data-node="'+condition+'"]'),q('[data-lc-node="note"]'));
    expect(all('[data-lc-edges] [data-edge]').map(path=>path.dataset.edge)).toEqual(['start:next',condition+':no']);
    expect(all('.lc-edge-label').map(text)).toEqual(['Non']);
    await drop(q('[data-lc-port="next"][data-node="note"]'),q('[data-lc-node="'+condition+'"]'));
    expect(text(q('[data-lc-flow-status]'))).toBe('Cette connexion créerait une boucle.');

    // Dragging a card moves it by the pointer's distance; the click that ends the drag does not select it.
    const card=q('[data-lc-node="note"]');
    pointer(card.querySelector('[data-lc-select]'),'pointerdown',10,10);pointer(window,'pointermove',110,50);
    expect([card.style.left,card.style.top,card.classList.contains('is-dragging')]).toEqual(['510px','180px',true]);
    pointer(window,'pointerup',110,50);q('[data-lc-select="note"]').click();await flush();
    expect(q('[data-lc-node="note"]').classList.contains('is-selected')).toBe(false);
    // The arrow keys move the focused card (Shift: farther) and keep it focused.
    q('[data-lc-select="note"]').focus();
    q('[data-lc-select="note"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',shiftKey:true,bubbles:true}));await flush();
    expect([q('[data-lc-node="note"]').style.top,document.activeElement]).toEqual(['240px',q('[data-lc-select="note"]')]);
    q('[data-lc-select="note"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));await flush();
    expect(q('[data-lc-node="note"]').style.left).toBe('490px');

    await click(q('[data-lc-zoom="in"]'));
    expect(q('.lc-plane').style.transform).toBe('scale(1.1)');
    for(let i=0;i<12;i++)await click(q('[data-lc-zoom="out"]'));
    expect([q('.lc-plane').style.transform,q('[data-lc-zoom="out"]').disabled]).toEqual(['scale(0.3)',true]);
    await click(q('[data-lc-arrange]'));
    expect(text(q('[data-lc-flow-status]'))).toBe('Diagramme organisé de gauche à droite.');
    await click(q('[data-lc-save]'));
    const nodes=JSON.parse(calls('save')[0][1].document).workflows[0].nodes.map(node=>[node.id,node.x,node.y]);
    expect(nodes).toEqual([['start',40,50],['note',680,50],[condition,360,50]]);
  });

  test('simulates the workflow of the draft with a lead, without effect',async()=>{
    journey.mockImplementation(async(operation,fields)=>{
      if(operation!=='simulate')throw new Error('unexpected '+operation);
      if(fields.lead_id==='5203')throw new Error('Choisissez un lead de ce type.');
      if(fields.lead_id==='4102')return {eligible:false,trace:[],message:'Le statut actuel ne permet pas le démarrage.'};
      return {eligible:true,trace:[{node:'start',message:'Statut modifié',minutes:0},{node:'note',message:'Ajouter une note commerciale · Relancer.',minutes:1440}],
        message:'Simulation uniquement. Aucun envoi ni modification. Les conditions seront revérifiées au moment de chaque étape.'};
    });
    await mount({tab:'workflows'});
    const form=q('[data-lc-sim-form]'),submit=async value=>{form.elements.lead.value=value;form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
    expect([text(form.querySelector('.field span')),text(q('[data-lc-simulate]')),text(form.querySelector('.lc-hint'))]).toEqual(['Tester le parcours avec un lead','Simuler sans exécuter','Aucun message n’est envoyé. Aucun lead n’est modifié.']);
    await submit('abc');
    expect([text(q('[data-lc-sim]')),calls('simulate').length,document.activeElement]).toEqual(['Indiquez un ID de lead valide.',0,form.elements.lead]);
    await type(q('[data-lc-flow-name]'),'Relance avance');
    await submit('4101');
    const [operation,fields,signal,write]=calls('simulate')[0];
    expect([operation,fields.type,fields.workflow_id,fields.lead_id,signal instanceof AbortSignal,write]).toEqual(['simulate','group_trip','wf_relance','4101',true,undefined]);
    expect(JSON.parse(fields.document).workflows[0].name).toBe('Relance avance');
    expect(all('.lc-sim-trace li').map(text)).toEqual(['Statut modifié','+1 440 min · Ajouter une note commerciale · Relancer.']);
    expect(text(q('[data-lc-sim] .lc-hint'))).toBe('Simulation uniquement. Aucun envoi ni modification. Les conditions seront revérifiées au moment de chaque étape.');
    await submit('4102');
    expect([all('.lc-sim-trace li').length,text(q('[data-lc-sim]'))]).toEqual([0,'Le statut actuel ne permet pas le démarrage.']);
    await submit('5203');
    expect([text(q('[data-lc-sim]')),q('[data-lc-sim] .lc-status').dataset.tone]).toEqual(['Choisissez un lead de ce type.','danger']);
    expect(calls('save')).toHaveLength(0);
  });

  test('refuses a connection to the trigger, to the same step or that would loop',()=>{
    window.eval(read('lifecycles-page.js'));
    const {canConnect}=window.TriplanNextLifecycles;
    const nodes=[{id:'t',kind:'trigger',next:{next:'c'}},{id:'c',kind:'condition',next:{yes:'a'}},{id:'a',kind:'action',next:{}},{id:'b',kind:'action',next:{}}];
    expect([canConnect(nodes,'c','b','no'),canConnect(nodes,'a','b','next'),canConnect(nodes,'a','t','next'),canConnect(nodes,'a','a','next'),canConnect(nodes,'a','c','next'),
      canConnect(nodes,'c','b','next'),canConnect(nodes,'a','x','next')]).toEqual([true,true,false,false,false,false,false]);
  });

  test('reads the journal fifty runs at a time, filters it by lead and stops a waiting run after a confirmation',async()=>{
    await mount();
    expect(calls('history')).toHaveLength(0);
    await click(q('[data-lc-tab="history"]'));
    expect(calls('history')[0].slice(0,2)).toEqual(['history',{type:'group_trip',lead_id:'',before:0}]);
    expect(all('[data-lc-run]')).toHaveLength(50);
    const first=q('[data-lc-run="999"]');
    expect([...first.querySelector('.lc-run-name').children].map(text)).toEqual(['Relance du paiement','En attente']);
    expect(text(first.querySelector('.lc-run-meta'))).toBe('#999 · Statut modifié · '+date(PUBLISHED_AT+999*60));
    expect([...first.querySelector('.lc-run-body').children].map(text)).toEqual(['Lead #4100 · Utilisateur #3','Reprise prévue : '+date(PUBLISHED_AT+86400),'Note commerciale ajoutée.','Arrêter les étapes restantes']);
    expect(first.querySelector('a').getAttribute('href')).toBe('/CRM/leads?lead_id=4100');
    expect(q('[data-lc-run="998"] [data-lc-cancel]')).toBeNull();
    await click(q('[data-lc-history-more]'));
    expect(calls('history')[1][1]).toEqual({type:'group_trip',lead_id:'',before:950});
    expect([all('[data-lc-run]').length,q('[data-lc-history-more]')]).toEqual([53,null]);

    const form=q('[data-lc-history-form]');
    form.elements.lead.value='-3';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect([calls('history').length,text(q('[data-lc-runs] [role="alert"]'))]).toEqual([2,'Indiquez un ID de lead valide.']);
    form.elements.lead.value='4101';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();
    expect(calls('history')[2][1]).toEqual({type:'group_trip',lead_id:'4101',before:0});
    expect(all('[data-lc-run]').every(node=>text(node).includes('Lead #4101'))).toBe(true);
    form.elements.lead.value='';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();

    confirm.mockResolvedValueOnce(false);
    await click(q('[data-lc-cancel="999"]'));
    expect(calls('cancel')).toHaveLength(0);
    await click(q('[data-lc-cancel="999"]'));
    expect(confirm.mock.calls[1][0]).toEqual(expect.objectContaining({title:'Arrêter cette exécution ?',danger:true}));
    expect(calls('cancel')[0]).toEqual(['cancel',{type:'group_trip',run_id:'999'},expect.any(AbortSignal),true]);
    expect(text(feedback())).toBe('Exécution arrêtée. Les actions déjà réalisées sont conservées.');
    expect(calls('history')).toHaveLength(5);
    expect(q('[data-lc-run="999"]').open).toBe(true);
    expect(document.activeElement).toBe(q('[data-lc-run="999"] summary'));

    // A failed read offers a retry.
    journey.mockRejectedValueOnce(new Error('Cycles de vie indisponibles. Réessayez.'));
    await click(q('[data-lc-history-refresh]'));
    expect(text(q('[data-lc-runs]'))).toBe('Cycles de vie indisponibles. Réessayez. Réessayer');
    await click(q('[data-lc-history-retry]'));
    expect(all('[data-lc-run]')).toHaveLength(50);
  });

  test('moves between tabs with the arrow keys and opens the tab of the address',async()=>{
    await mount({tab:'history'});
    expect([q('[data-lc-tab="history"]').getAttribute('aria-selected'),calls('history').length]).toEqual(['true',1]);
    const key=async name=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true}));await flush();};
    q('[data-lc-tab="history"]').focus();
    await key('ArrowRight');
    expect([document.activeElement.dataset.lcTab,location.search]).toEqual(['lifecycle','?type=group_trip&tab=lifecycle']);
    await key('End');
    expect(document.activeElement.dataset.lcTab).toBe('history');
    await key('Home');await key('ArrowRight');
    expect(document.activeElement.dataset.lcTab).toBe('workflows');
    expect(q('#lc-panel-workflows').hidden).toBe(false);
    expect(q('#lc-panel-lifecycle').hidden).toBe(true);
  });

  test('is read-only without the administrator right, and offers a retry when the page cannot load',async()=>{
    request.mockImplementation(async()=>payload({canEdit:false}));
    await mount();
    expect(text(q('.lc-readonly'))).toBe('Lecture seule : seuls les administrateurs enregistrent et publient le parcours.');
    expect([q('.lc-actions'),q('[data-lc-add-state]'),q('[data-lc-move]'),q('[data-lc-payment-move]')]).toEqual([null,null,null,null]);
    expect(all('.lc-page input').every(input=>input.disabled)).toBe(true);
    await click(q('[data-lc-tab="workflows"]'));
    expect(all('[data-lc-native]').every(input=>input.disabled)).toBe(true);
    expect([q('[data-lc-add]'),q('[data-lc-new-flow]'),q('[data-lc-delete-flow]'),q('[data-lc-arrange]'),q('[data-lc-sim-form]'),q('[data-lc-port]'),q('[data-lc-remove-node]')]).toEqual([null,null,null,null,null,null,null]);
    expect([q('[data-lc-flow-name]').disabled,q('[data-lc-flow-enabled]').disabled,q('[data-lc-flow-cancel]').disabled,q('[data-lc-node-field="event"]').disabled,q('[data-lc-flow]').disabled]).toEqual([true,true,true,true,false]);
    await click(q('[data-lc-step="note"]'));
    expect([text(q('#lc-inspector-title')),q('textarea[data-lc-node-field="value"]').disabled]).toEqual(['Ajouter une note commerciale',true]);
    await click(q('[data-lc-zoom="in"]'));
    expect(q('.lc-plane').style.transform).toBe('scale(1.1)');
    await click(q('[data-lc-tab="history"]'));
    expect([text(q('#lc-panel-history .lc-empty')),calls('history').length]).toEqual(['Le journal est réservé aux administrateurs.',0]);

    controller.destroy();
    request.mockRejectedValueOnce(new Error('Accès aux cycles de vie refusé.'));
    request.mockImplementation(async()=>payload());
    await mount();
    expect([...q('.lc-error').children].map(text).filter(Boolean)).toEqual(['Cycles de vie indisponibles','Accès aux cycles de vie refusé.','Réessayer']);
    await click(q('[data-lc-retry]'));
    expect(q('.lc-page')).not.toBeNull();
  });

  test('reads and saves through the shared transport when no request is given',async()=>{
    window.CrmNextTransport={read:jest.fn(async(action,values)=>action==='triplan_next_lifecycles'?payload():{journey:{...payload().journey,revision:5,draft:JSON.parse(values.document)}})};
    controller=window.TriplanNextLifecycles.mount(host,{type:'group_trip',confirm});await controller.ready;await flush();
    expect(window.CrmNextTransport.read).toHaveBeenCalledWith('triplan_next_lifecycles',{operation:'read',type:'group_trip'},expect.any(AbortSignal),'POST',
      expect.objectContaining({object:true,write:false,messages:expect.objectContaining({uncertain:'Résultat de l’enregistrement inconnu. Rechargez le parcours avant de poursuivre.'})}));
    await click(q('[data-lc-save]'));
    const [action,values,,method,options]=window.CrmNextTransport.read.mock.calls[1];
    expect([action,values.operation,values.publish,values.revision,method,options.write]).toEqual(['triplan_journey','save','0',4,'POST',true]);
    expect(text(feedback())).toBe('Brouillon enregistré. Le parcours actif est inchangé.');
  });
});
