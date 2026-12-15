// « Formulaires d’évaluation » (#650): the classic configuration of the six evaluation forms in CRM Next — the type
// tabs, each type's journey (WhatsApp workflow and shared send time), the form editor with its questions and the live
// preview, every save through the classic actions and the shared transport.
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const question=(name,type,label,over={})=>({name,type,label,hint:'',required:type==='rating',enabled:true,include_in_kpi:false,kpi_label:label,allow_not_applicable:false,not_applicable_label:'Non concerné(e)',...over});
const form=(title,questions,revision=0)=>({title,intro:'Votre retour compte.',submit_label:'Envoyer',success_message:'Merci !',footer:'Confidentiel.',questions,revision,question_features_version:1});
const TYPES=[['group_trip','Voyages de groupe',true],['activity','Activités',true],['youvip','YouVIP',true],['product','Produits',false],['team_building','Team Building',false],['team','Équipe terrain',true]];
const payload=(over={})=>({canEdit:true,canEditTime:true,
  types:TYPES.map(([key,label,automatic])=>({key,label,automatic})),
  forms:{
    group_trip:form('Évaluez votre voyage',[question('score_globale','rating','Note globale ?',{include_in_kpi:true,kpi_label:'Note globale'}),
      question('custom_prebooking_communication','rating','Communication ?',{allow_not_applicable:true,not_applicable_label:'Aucun contact.'}),question('pros_trip','text','Points forts ?',{hint:'Ce que vous avez aimé.'}),
      question('score_food','rating','Nourriture ?',{enabled:false})],4),
    activity:form('Évaluez votre activité',[question('score_globale','rating','Note de l’activité ?'),question('cons_trip','text','À améliorer ?')]),
    youvip:form('Évaluez votre voyage YouVIP',[question('score_globale','rating','Note YouVIP ?')]),
    product:form('Évaluez votre achat',[question('score_globale','rating','Note de l’achat ?')]),
    team_building:form('Évaluez votre Team Building',[question('score_globale','rating','Note du Team Building ?')]),
    team:form('Retour de l’équipe terrain',[question('team_notes','text','Déroulé ?',{scope:'general'}),question('provider_score','rating','Ce prestataire ?',{scope:'provider'}),question('driver_score','rating','Ce chauffeur ?',{scope:'driver'})])},
  workflow:{enabled:true,first:'evaluation_request|fr',reminder:'evaluation_rappel|fr'},
  workflows:{activity:{enabled:false,first:'experience_review|fr',reminder:''},youvip:{enabled:false,first:'',reminder:''},team:{enabled:true,first:'team_review|fr',reminder:'team_review|fr'}},
  templates:[{key:'evaluation_request|fr',label:'Évaluation voyage',language:'fr',format:'points'},{key:'evaluation_rappel|fr',label:'Rappel voyage',language:'fr',format:'points'},
    {key:'experience_review|fr',label:'Avis expérience',language:'fr',format:'no_points'},{key:'team_review|fr',label:'Évaluation équipe',language:'fr',format:'no_points'},{key:'phone_code|fr',label:'Code',language:'fr',format:'otp'}],
  schedule:{time:'10:00',timezone:'Africa/Casablanca',endedAt:'14/12/2026 13:00',dueAt:'15/12/2026 10:00'},
  links:{responses:'https://staging.triplan.ma/CRM/evaluations/',teamEvaluations:'https://staging.triplan.ma/CRM/team-evaluations/',whatsappTemplates:'https://staging.triplan.ma/CRM/whatsapp/#whatsapp-templates',
    emails:'https://staging.triplan.ma/CRM/emails/',simulator:'https://staging.triplan.ma/CRM/booking-simulator',
    preview:Object.fromEntries(TYPES.map(([key])=>[key,key==='team'?'https://staging.triplan.ma/CRM/team-evaluation/?preview=1':'https://staging.triplan.ma/evaluation/?preview=1&type='+key]))},...over});

describe('Evaluation forms page',()=>{
  let host,controller,request,save,notice,confirm;
  const q=selector=>host.querySelector(selector),all=selector=>[...host.querySelectorAll(selector)];
  const text=node=>node.textContent.replace(/\s+/g,' ').trim();
  const mount=async(options={})=>{controller=window.TriplanNextEvaluationForms.mount(host,{request,save,notice,confirm,...options});await controller.ready;await flush();};
  const type=async(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));await flush();};
  const change=async(input,value)=>{if(input.type==='checkbox')input.checked=value;else input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));await flush();};
  const submit=async target=>{target.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await flush();};
  const row=index=>q('[data-eform-question="'+index+'"]'),field=(index,name)=>row(index).querySelector('[data-eform-field="'+name+'"]');
  const sent=action=>save.mock.calls.filter(call=>call[0]===action).map(call=>call[1]);
  beforeEach(()=>{
    document.body.innerHTML='<main id="dashboards-page"></main>';host=document.querySelector('#dashboards-page');
    Element.prototype.scrollIntoView=jest.fn();
    history.replaceState(null,'','/CRM/evaluation-forms');
    window.eval(read('evaluation-forms-page.js'));
    request=jest.fn(async()=>payload());save=jest.fn(async()=>({}));notice=jest.fn();confirm=jest.fn(async()=>true);
  });
  afterEach(()=>{controller?.destroy();delete window.TriplanNextEvaluationForms;delete window.CrmNextTransport;});

  test('opens on the asked type with the classic journey, editor and preview',async()=>{
    await mount({type:'group_trip'});
    expect(request).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(all('[data-eform-type]').map(text)).toEqual(['Voyages de groupe','Activités','YouVIP','Produits','Team Building','Équipe terrain']);
    expect(q('[data-eform-type][aria-selected="true"]').dataset.eformType).toBe('group_trip');
    expect(text(q('.eform-flow-line'))).toBe('Fin de l’expérience → Évaluation à remplir → Email et WhatsApp');
    expect(text(q('.eform-journey .eform-block-head .badge'))).toBe('Points fidélité conservés');
    const email=new URL(all('.eform-journey .eform-actions a')[0].href);
    expect([email.pathname,email.searchParams.get('group'),email.searchParams.get('template'),email.searchParams.get('view')]).toEqual(['/CRM/emails/','evaluation','evaluation_request','template']);
    // The group-trip workflow offers templates with or without points, never the phone code.
    expect([...q('[data-eform-flow] [name="first"]').options].map(option=>option.value)).toEqual(['evaluation_request|fr','evaluation_rappel|fr','experience_review|fr','team_review|fr']);
    expect([q('[data-eform-flow] [name="first"]').value,q('[data-eform-flow] [name="reminder"]').value,q('[data-eform-flow] [name="enabled"]').checked]).toEqual(['evaluation_request|fr','evaluation_rappel|fr',true]);
    expect(text(q('[data-eform-flow-state]'))).toBe('Rappel automatique activé');
    expect(q('[data-eform-clock] [name="send_time"]').value).toBe('10:00');
    expect(text(q('.eform-example'))).toContain('Fin simulée maintenant : 14/12/2026 13:00 → WhatsApp : 15/12/2026 10:00.');
    expect(q('#whatsapp-schedule a.button').href).toBe('https://staging.triplan.ma/CRM/booking-simulator');
    expect(q('[data-eform-copy="title"]').value).toBe('Évaluez votre voyage');
    expect(all('[data-eform-question] [data-eform-title]').map(text)).toEqual(['Note globale ?','Communication ?','Points forts ?','Nourriture ?']);
    expect(all('[data-eform-kind]').map(text)).toEqual(['Note / 10','Note / 10','Texte','Masquée']);
    expect(text(q('[data-eform-count]'))).toBe('3 actives / 4');
    // KPI and « non concerné » options on group-trip ratings; the hidden skip text is required only when allowed.
    expect(field(0,'include_in_kpi').checked).toBe(true);
    expect([row(0).querySelector('[data-eform-skip]').hidden,field(1,'not_applicable_label').required]).toEqual([true,true]);
    expect(field(2,'include_in_kpi')).toBeNull();
    // The preview shows the active questions only, required ones starred, and the saved version's link.
    expect(all('.eform-preview-question strong').map(text)).toEqual(['1. Note globale ? *','2. Communication ? *','3. Points forts ?']);
    expect(text(q('.eform-preview-question label'))).toBe('Aucun contact.');
    expect(q('.eform-preview > a').href).toBe('https://staging.triplan.ma/evaluation/?preview=1&type=group_trip');
    expect(q('.eform-readonly')).toBeNull();
  });

  test('each type shows its own journey: activity, team and a type without automation',async()=>{
    await mount({type:'activity'});
    expect(q('#eform-flow-title').textContent).toBe('Modèles WhatsApp et rappel');
    // Activity / YouVIP / team: templates without points only, or none yet.
    expect([...q('[data-eform-flow] [name="reminder"]').options].map(option=>[option.value,option.textContent])).toEqual([['','En attente d’un modèle Meta'],['experience_review|fr','Avis expérience · fr'],['team_review|fr','Évaluation équipe · fr']]);
    expect(text(q('.eform-journey .eform-block-head .badge'))).toBe('Sans points fidélité');
    expect(text(q('.eform-note'))).toContain('L’activité terminée déclenche l’évaluation');
    expect(field(0,'include_in_kpi')).toBeNull();
    expect(field(0,'allow_not_applicable')).not.toBeNull();

    q('[data-eform-type="team"]').click();await flush();
    expect(text(q('.eform-flow-line'))).toBe('Édition terminée → Évaluation équipe → WhatsApp');
    expect(all('.eform-journey > .eform-actions a').map(text)).toEqual(['Évaluations équipe']);
    expect(text(q('[data-eform-flow] .eform-hint'))).toContain('Le modèle équipe doit utiliser le lien d’évaluation');
    expect([field(1,'scope').value,field(1,'allow_not_applicable'),field(1,'include_in_kpi')]).toEqual(['provider',null,null]);
    expect(all('.eform-preview-question strong').map(text)).toEqual(['1. Déroulé ?','2. [Chaque prestataire] Ce prestataire ? *','3. [Chaque chauffeur] Ce chauffeur ? *']);
    expect(q('.eform-preview > a').href).toBe('https://staging.triplan.ma/CRM/team-evaluation/?preview=1');

    q('[data-eform-type="product"]').click();await flush();
    expect(text(q('.eform-flow-line'))).toBe('Formulaire prêt à personnaliser · Automatisation à définir');
    expect([q('.eform-subs'),q('.eform-journey > .eform-actions')]).toEqual([null,null]);
    expect(new URL(location.href).searchParams.get('type')).toBe('product');
  });

  test('editing updates the preview, the count and the save state; the draft survives another tab',async()=>{
    await mount();
    await type(q('[data-eform-copy="title"]'),'Votre avis compte');
    expect(text(q('.eform-preview-form h3'))).toBe('Votre avis compte');
    expect([text(q('[data-eform-state]')),q('[data-eform-discard]').disabled]).toEqual(['Modifications non enregistrées',false]);
    expect(text(q('[data-eform-type="group_trip"]'))).toBe('Voyages de groupe (modifications non enregistrées)');
    await type(field(2,'label'),'Vos coups de cœur ?');
    expect(text(row(2).querySelector('[data-eform-title]'))).toBe('Vos coups de cœur ?');
    await change(field(3,'enabled'),true);
    expect([text(row(3).querySelector('[data-eform-kind]')),text(q('[data-eform-count]'))]).toEqual(['Note / 10','4 actives / 4']);
    await change(field(0,'allow_not_applicable'),true);
    expect([row(0).querySelector('[data-eform-skip]').hidden,field(0,'not_applicable_label').required]).toEqual([false,true]);
    expect(all('.eform-preview-question')[0].querySelector('[data-eform-preview-skip]')).not.toBeNull();
    const skip=all('.eform-preview-question')[0].querySelector('[data-eform-preview-skip]');
    await change(skip,true);
    expect(all('.eform-scale')[0].classList.contains('is-skipped')).toBe(true);
    // Another type and back: the draft is kept, as each type was its own page in the classic CRM.
    q('[data-eform-type="activity"]').click();await flush();
    expect(q('[data-eform-copy="title"]').value).toBe('Évaluez votre activité');
    q('[data-eform-type="group_trip"]').click();await flush();
    expect([q('[data-eform-copy="title"]').value,field(2,'label').value,text(q('[data-eform-state]'))]).toEqual(['Votre avis compte','Vos coups de cœur ?','Modifications non enregistrées']);
    expect(controller.dirty()).toBe(true);
    // Arrow keys move between types.
    q('[data-eform-type="group_trip"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));await flush();
    expect(document.activeElement.dataset.eformType).toBe('team');
    // « Annuler » asks, then gives the saved version back.
    q('[data-eform-type="group_trip"]').click();await flush();
    q('[data-eform-discard]').click();await flush();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Annuler les modifications ?'}));
    expect([q('[data-eform-copy="title"]').value,text(q('[data-eform-state]')),controller.dirty()]).toEqual(['Évaluez votre voyage','Enregistré',false]);
  });

  test('questions move, are removed after a confirmation and are added up to the maximum',async()=>{
    await mount();
    row(0).querySelector('[data-eform-move="1"]').click();await flush();
    expect(all('[data-eform-title]').map(text).slice(0,2)).toEqual(['Communication ?','Note globale ?']);
    expect(document.activeElement).toBe(row(1).querySelector('[data-eform-move="1"]'));
    expect(row(0).querySelector('[data-eform-move="-1"]').disabled).toBe(true);
    confirm.mockResolvedValueOnce(false);
    row(1).querySelector('[data-eform-remove]').click();await flush();
    expect(all('[data-eform-question]')).toHaveLength(4);
    row(1).querySelector('[data-eform-remove]').click();await flush();
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Retirer cette question ?',confirmLabel:'Retirer la question',danger:true}));
    expect(all('[data-eform-title]').map(text)).toEqual(['Communication ?','Points forts ?','Nourriture ?']);
    expect(document.activeElement).toBe(row(1).querySelector('summary'));
    q('[data-eform-add="rating"]').click();await flush();
    const added=row(3);
    expect([added.open,document.activeElement,field(3,'label').value,text(added.querySelector('[data-eform-kind]'))]).toEqual([true,field(3,'label'),'Nouvelle question','Note / 10']);
    expect(added.querySelector('input[readonly]').value).toMatch(/^custom_[a-z0-9]+_[a-z0-9]{1,6}$/);
    q('[data-eform-add="text"]').click();await flush();
    expect(text(row(4).querySelector('[data-eform-kind]'))).toBe('Texte');
    // An opened question stays open through a redraw.
    row(4).querySelector('[data-eform-move="-1"]').click();await flush();
    expect(row(3).open).toBe(true);
  });

  test('a new team question is asked per provider; a form at its maximum takes no more',async()=>{
    const many=Array.from({length:40},(_,index)=>question('custom_q'+index,'text','Question '+index));
    request.mockResolvedValue(payload({forms:{...payload().forms,activity:form('Activité',many)}}));
    await mount({type:'team'});
    q('[data-eform-add="rating"]').click();await flush();
    expect(field(3,'scope').value).toBe('provider');
    q('[data-eform-type="activity"]').click();await flush();
    q('[data-eform-add="text"]').click();await flush();
    expect([all('[data-eform-question]').length,text(q('[data-eform-status="form"]'))]).toEqual([40,'40 questions maximum.']);
  });

  test('saves the whole form under its revision; a conflict keeps the draft and offers the saved version',async()=>{
    await mount();
    await type(q('[data-eform-copy="title"]'),'Votre avis');
    save.mockResolvedValueOnce({form:{...payload().forms.group_trip,title:'Votre avis',revision:5},message:'Formulaire enregistré. Les nouvelles réponses utiliseront cette version.'});
    await submit(q('[data-eform-editor]'));
    expect(save).toHaveBeenCalledWith('save_evaluation_form',{type:'group_trip',form:expect.any(String)},expect.any(AbortSignal));
    const posted=JSON.parse(sent('save_evaluation_form')[0].form);
    expect([posted.title,posted.revision,posted.questions.map(item=>item.name)]).toEqual(['Votre avis',4,['score_globale','custom_prebooking_communication','pros_trip','score_food']]);
    expect([text(q('[data-eform-status="form"]')),text(q('[data-eform-state]')),controller.dirty()]).toEqual(['Formulaire enregistré. Les nouvelles réponses utiliseront cette version.','Enregistré',false]);
    expect(notice).toHaveBeenCalledWith('Formulaire enregistré.');

    // Edited elsewhere: 409, the draft stays, a reload is offered and asks first.
    await type(q('[data-eform-copy="intro"]'),'Mon introduction');
    save.mockRejectedValueOnce(Object.assign(Error('Ce formulaire a été modifié ailleurs. Rechargez la page avant de réessayer.'),{status:409}));
    await submit(q('[data-eform-editor]'));
    expect(JSON.parse(sent('save_evaluation_form')[1].form).revision).toBe(5);
    expect([q('[data-eform-copy="intro"]').value,text(q('[data-eform-status="form"]')),document.activeElement]).toEqual(['Mon introduction','Ce formulaire a été modifié ailleurs. Rechargez la page avant de réessayer.',q('[data-eform-reload]')]);
    request.mockResolvedValueOnce(payload({forms:{...payload().forms,group_trip:form('Titre enregistré ailleurs',payload().forms.group_trip.questions,6)}}));
    q('[data-eform-reload]').click();await flush();
    expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({title:'Recharger la version enregistrée ?'}));
    expect([q('[data-eform-copy="title"]').value,q('[data-eform-copy="intro"]').value,q('[data-eform-reload]'),text(q('[data-eform-status="form"]'))]).toEqual(['Titre enregistré ailleurs','Votre retour compte.',null,'Version enregistrée rechargée.']);

    // An unknown result is treated the same way; a refusal only says why.
    await type(q('[data-eform-copy="footer"]'),'Pied');
    save.mockRejectedValueOnce(Object.assign(Error('Résultat inconnu.'),{uncertain:true}));
    await submit(q('[data-eform-editor]'));
    expect(q('[data-eform-reload]')).not.toBeNull();
    save.mockRejectedValueOnce(Object.assign(Error('Activez au moins une question.'),{status:422}));
    await submit(q('[data-eform-editor]'));
    expect([text(q('[data-eform-status="form"]')),q('[data-eform-copy="footer"]').value]).toEqual(['Activez au moins une question.','Pied']);
  });

  test('an empty required text is reported before any save',async()=>{
    await mount();
    await type(field(1,'label'),'');
    const report=jest.spyOn(HTMLInputElement.prototype,'reportValidity').mockReturnValue(false);
    await submit(q('[data-eform-editor]'));
    expect(save).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalled();
    expect(row(1).open).toBe(true);
    report.mockRestore();
  });

  test('saves the group-trip workflow and the other types’ workflows through their classic actions',async()=>{
    await mount();
    const flow=()=>q('[data-eform-flow]');
    await change(flow().elements.enabled,false);
    save.mockResolvedValueOnce({message:'Workflow WhatsApp enregistré.',settings:{enabled:false,first:'evaluation_request|fr',reminder:'evaluation_rappel|fr'}});
    await submit(flow());
    expect(sent('save_whatsapp_evaluation_workflow')).toEqual([{first:'evaluation_request|fr',reminder:'evaluation_rappel|fr',enabled:'0'}]);
    expect([text(q('[data-eform-status="flow"]')),text(q('[data-eform-flow-state]'))]).toEqual(['Workflow WhatsApp enregistré.','Rappel automatique désactivé']);

    q('[data-eform-type="activity"]').click();await flush();
    await change(flow().elements.enabled,true);
    save.mockRejectedValueOnce(Object.assign(Error('Choisissez les deux modèles pour activer le rappel.'),{status:422}));
    await submit(flow());
    expect(sent('save_evaluation_type_workflow')[0]).toEqual({type:'activity',first:'experience_review|fr',reminder:'',enabled:'1'});
    expect([text(q('[data-eform-status="flow"]')),flow().elements.enabled.checked]).toEqual(['Choisissez les deux modèles pour activer le rappel.',true]);
    await change(flow().elements.reminder,'experience_review|fr');
    save.mockResolvedValueOnce({message:'Workflow enregistré. Les demandes en attente seront reprises par le planificateur.',workflow:{enabled:true,enabled_at:1,first:'experience_review|fr',reminder:'experience_review|fr'}});
    await submit(flow());
    expect(sent('save_evaluation_type_workflow')[1]).toEqual({type:'activity',first:'experience_review|fr',reminder:'experience_review|fr',enabled:'1'});
    expect([text(q('[data-eform-flow-state]')),text(q('[data-eform-status="flow"]'))]).toEqual(['Rappel automatique activé','Workflow enregistré. Les demandes en attente seront reprises par le planificateur.']);
  });

  test('a group-trip step without a template is refused here',async()=>{
    request.mockResolvedValue(payload({workflow:{enabled:true,first:'removed|fr',reminder:'evaluation_rappel|fr'}}));
    await mount();
    expect(q('[data-eform-flow] [name="first"]').value).toBe('');
    await submit(q('[data-eform-flow]'));await new Promise(resolve=>setTimeout(resolve,0));
    expect([save.mock.calls.length,text(q('[data-eform-status="flow"]')),document.activeElement]).toEqual([0,'Choisissez un modèle disponible pour chaque étape.',q('[data-eform-flow] [name="first"]')]);
  });

  test('saves the shared send time and reads its example again',async()=>{
    await mount();
    const time=()=>q('[data-eform-clock] [name="send_time"]');
    await type(time(),'');
    await submit(q('[data-eform-clock]'));
    expect([save.mock.calls.length,text(q('[data-eform-status="clock"]'))]).toEqual([0,'Renseignez une heure valide au format HH:MM.']);
    await type(time(),'18:30');
    request.mockResolvedValueOnce(payload({schedule:{time:'18:30',timezone:'Africa/Casablanca',endedAt:'14/12/2026 13:00',dueAt:'14/12/2026 18:30'}}));
    save.mockResolvedValueOnce({message:'Heure quotidienne WhatsApp enregistree.',schedule:{changed:true,rescheduled_count:3,failed_count:1}});
    await submit(q('[data-eform-clock]'));
    expect(sent('save_whatsapp_evaluation_schedule')).toEqual([{send_time:'18:30'}]);
    expect(text(q('[data-eform-status="clock"]'))).toBe('Heure quotidienne WhatsApp enregistree. 3 première(s) tentative(s) en attente replanifiée(s). 1 replanification(s) en échec.');
    expect([time().value,text(q('#whatsapp-schedule .badge')),text(q('.eform-example'))]).toEqual(['18:30','18:30 · Africa/Casablanca',expect.stringContaining('→ WhatsApp : 14/12/2026 18:30.')]);
    expect(controller.dirty()).toBe(false);
  });

  test('read-only for non-administrators, as the classic saves',async()=>{
    request.mockResolvedValue(payload({canEdit:false,canEditTime:false}));
    await mount();
    expect(text(q('.eform-readonly'))).toBe('Lecture seule : seuls les administrateurs enregistrent les formulaires.');
    expect([q('[data-eform-save]'),q('[data-eform-add]'),q('[data-eform-remove]'),q('[data-eform-flow-save]'),q('[data-eform-clock-save]')]).toEqual([null,null,null,null,null]);
    expect([q('[data-eform-copy="title"]').readOnly,field(0,'enabled').disabled,q('[data-eform-flow] [name="first"]').disabled,q('[data-eform-clock] [name="send_time"]').disabled]).toEqual([true,true,true,true]);
    await submit(q('[data-eform-editor]'));
    expect(save).not.toHaveBeenCalled();
  });

  test('a failed read offers a retry; the default transport is CrmNextTransport',async()=>{
    request.mockRejectedValueOnce(Error('Formulaires d’évaluation indisponibles. Réessayez.'));
    await mount();
    expect(text(q('.eform-error'))).toContain('Formulaires d’évaluation indisponibles. Réessayez.');
    q('[data-eform-retry]').click();await flush();
    expect(q('[data-eform-editor]')).not.toBeNull();
    controller.destroy();

    const transport=jest.fn(async action=>action==='triplan_next_evaluation_forms'?payload():{message:'Heure enregistrée.',schedule:{rescheduled_count:0,failed_count:0}});
    window.CrmNextTransport={read:transport};
    controller=window.TriplanNextEvaluationForms.mount(host,{notice});await controller.ready;await flush();
    expect(transport).toHaveBeenCalledWith('triplan_next_evaluation_forms',{operation:'read'},expect.any(AbortSignal),'POST',expect.objectContaining({object:true,write:false}));
    await type(q('[data-eform-clock] [name="send_time"]'),'09:15');
    await submit(q('[data-eform-clock]'));
    expect(transport).toHaveBeenCalledWith('save_whatsapp_evaluation_schedule',{send_time:'09:15'},expect.any(AbortSignal),'POST',expect.objectContaining({object:true,write:true}));
  });

  test('the classic anchors scroll to their section',async()=>{
    history.replaceState(null,'','/CRM/evaluation-forms?type=youvip#whatsapp-schedule');
    await mount({type:'youvip'});
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({block:'start'});
    expect(Element.prototype.scrollIntoView.mock.instances[0]).toBe(q('#whatsapp-schedule'));
  });
});
