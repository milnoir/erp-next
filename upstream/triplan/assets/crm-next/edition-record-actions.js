/* « Dupliquer », « Annuler l’édition » and « Renvoyer l’évaluation équipe » from a CRM Next edition record (#642), as the
   classic edition panel (assets/js/admin/creation/panels.js, assets/js/admin/editions/cancellation.js and
   team-evaluation-resend.js). The requests are unchanged: triplan_create_object, where ObjectDuplication keeps the copy
   rules and CreationService its durable receipt; triplan_cancel_edition, where EditionCancellation keeps the edition lock,
   the version check and the lead reorientation; triplan_team_evaluation_resend, where TeamEvaluationResend keeps the
   eligibility rules and records each send before calling WhatsApp. */
(() => {
  'use strict';
  if(window.TriplanNextEditionRecordActions||!window.CrmCreate?.register||!window.TriplanNextEditions)return;
  const data=window.TriplanNextEditions,DUPLICATE='edition-duplicate';
  // French plural: 0 and 1 are singular.
  const count=(value,one,many)=>{const number=Number(value)||0;return number+' '+(number>1?many:one);};
  const element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};

  // The creation dialog keeps the busy state, the abandon confirmation and the request key: an unconfirmed answer is
  // retried with the same key, so the server's receipt returns the first copy instead of making a second one.
  window.CrmCreate.register(DUPLICATE,{
    title:'Dupliquer une édition',submit:'Dupliquer',
    defaults:()=>({duplicate_source:0,date:''}),
    load:(signal,values)=>data.duplicateSource(values.duplicate_source,{signal}),
    render({state,body,node,field}){
      const source=state.metadata;
      body.append(node('p','next-create-lookup-state','À partir de : '+source.title),
        node('p','next-create-lookup-state','Les informations enregistrées et le statut sont conservés. Les réservations, paiements, dépenses et historiques restent sur l’original.'+(source.featured?' L’original reste l’édition phare.':'')));
      const grid=node('div','field-grid');body.append(grid);
      // A missing date is named by the dialog, whose check reaches the native input the date control hides.
      field(grid,'Nouvelle date de départ','date',{type:'date',required:true});
    },
    payload({values,metadata}){
      if(values.date===metadata.date)throw Error('Choisissez une date différente de celle de l’original.');
      return {duplicate_source:Number(values.duplicate_source),date:values.date};
    },
    async create(payload,key){
      try{const result=await data.create(payload,{requestId:key});return {...result,message:'Édition dupliquée.'};}
      // A refusal changed nothing, except a 409: the creation lock was busy or a receipt needs checking. Keep the key.
      catch(error){if(error.name==='AbortError')throw error;throw Object.assign(error,{uncertain:error.uncertain===true||error.status===409});}
    }
  });
  const duplicate=(id,{returnFocus}={})=>window.CrmCreate.open(DUPLICATE,{defaults:{duplicate_source:Number(id)},returnFocus});

  function impact(preview){
    if(!Number(preview.leads))return 'Aucun lead n’est lié à cette édition.';
    if(!Number(preview.confirmed))return count(preview.leads,'lead lié','leads liés')+', aucun confirmé.';
    return count(preview.confirmed,'lead confirmé passera','leads confirmés passeront')+' à « En cours » sur '+count(preview.leads,'lead lié','leads liés')+'.';
  }
  // The preview counts the linked and confirmed leads and returns the version the cancellation must match. A cancellation
  // stopped part way (cancelled, not completed) is finished by the same request.
  async function cancel(id,{guardedAction,notify}){
    const preview=await data.cancelPreview(id);
    if(preview.completed){notify('Cette édition est déjà annulée.');return false;}
    const content=element('div','edition-cancel-notes');
    if(Number(preview.leads))content.append(element('p','','Le motif « Plan annulé » sera renseigné sur chaque lead lié. Les autres statuts et les paiements seront conservés.'));
    content.append(element('p','','La vente et le paiement seront fermés pour cette édition.'));
    const finishing=preview.canceled===true;
    if(!await window.CrmConfirm.open({title:finishing?'Terminer l’annulation ?':'Annuler cette édition ?',message:impact(preview),content,
      details:[{label:'Édition',value:String(preview.edition||'#'+id)}],cancelLabel:'Retour',confirmLabel:finishing?'Terminer l’annulation':'Annuler l’édition',danger:true}))return false;
    const result=await guardedAction(id,()=>data.cancel(id,{version:preview.version}));
    notify(result?.message||'Édition annulée.');
    return true;
  }

  // The preview is read-only and signed for ten minutes. Each member is then sent separately; the server stores the attempt
  // before calling WhatsApp and answers a replay of the same preview with it, so « Reprendre » never sends a message twice.
  const list=value=>Array.isArray(value)?value:[];
  const phone=value=>value?'+'+value:'Sans téléphone';
  function recipients(preview,results,fallback){
    const items=list(preview.items),excluded=list(preview.excluded),box=element('div','edition-bulk-preview'),rows=element('ul');
    box.append(element('p','',count(items.length,'message à envoyer','messages à envoyer')+(excluded.length?' · '+count(excluded.length,'exclu','exclus'):'')));
    const row=(item,note,className)=>{const li=element('li',className);li.append(element('strong','',String(item.name||'')),element('span','',phone(item.phone)),element('small','',note));rows.append(li);};
    items.forEach(item=>row(item,results.get(Number(item.user_id))?.message||fallback,''));
    excluded.forEach(item=>row(item,String(item.reason||''),'is-skipped'));
    box.append(rows);return box;
  }
  function summary(results,total,interrupted){
    let accepted=0,skipped=0,uncertain=0,failed=0;
    for(const result of results.values()){if(result.phase==='accepted')accepted++;else if(result.phase==='skipped')skipped++;else if(result.phase==='sending')uncertain++;else failed++;}
    const parts=[accepted?count(accepted,'envoi accepté','envois acceptés')+'.':'Aucun envoi confirmé.'];
    if(skipped)parts.push(count(skipped,'ignoré','ignorés')+'.');
    if(uncertain)parts.push(count(uncertain,'envoi à vérifier','envois à vérifier')+' dans les journaux WhatsApp.');
    if(failed)parts.push(count(failed,'échec','échecs')+'.');
    if(interrupted)parts.push('Connexion interrompue après '+results.size+'/'+total+'. Reprenez : les messages déjà traités ne seront pas renvoyés.');
    return {text:parts.join(' '),clean:!interrupted&&accepted===total};
  }
  const leaving=event=>{event.preventDefault();event.returnValue='';};
  let sending=false;
  async function sendAll(preview,results,notify){
    const items=list(preview.items);
    window.addEventListener('beforeunload',leaving);
    try{
      for(const item of items){
        const member=Number(item.user_id);if(results.has(member))continue;
        notify('WhatsApp : '+(results.size+1)+'/'+items.length+'…');
        try{const result=await data.evaluationResend(preview,member);results.set(member,{phase:String(result.phase||''),message:String(result.message||'')});}
        catch(error){
          // A refusal is that member's result. A lost answer stops here: the same preview is replayed by « Reprendre ».
          if(error.uncertain)return true;
          results.set(member,{phase:'failed',message:String(error.message||'Envoi refusé.')});
        }
      }
      return false;
    }finally{window.removeEventListener('beforeunload',leaving);}
  }
  // member (« Rappel WhatsApp » of the team evaluations page, #648): the same signed preview, showing and sending that member only.
  async function resendEvaluation(id,{notify,member=0}){
    if(sending){notify('Un renvoi est déjà en cours.');return false;}
    const preview=await data.evaluationResendPreview(id),results=new Map();
    if(member)for(const name of ['items','excluded'])preview[name]=list(preview[name]).filter(item=>Number(item.user_id)===Number(member));
    const total=list(preview.items).length;
    const message=String(preview.edition||'#'+id)+' · Modèle : '+String(preview.template||'');
    if(!total){await window.CrmConfirm.open({title:member?'Rappel impossible':'Aucun membre à relancer',message,content:recipients(preview,results,''),cancelLabel:'Fermer',choices:[]});return false;}
    const content=element('div');
    content.append(element('p','edition-resend-note','Le message part maintenant, même si un précédent a déjà été envoyé. Les membres ayant répondu sont exclus.'),recipients(preview,results,'À envoyer'));
    if(!await window.CrmConfirm.open({title:member?'Envoyer le rappel WhatsApp ?':'Renvoyer l’évaluation équipe ?',message,content,cancelLabel:'Retour',confirmLabel:'Envoyer'}))return false;
    sending=true;
    try{
      for(;;){
        const interrupted=await sendAll(preview,results,notify),result=summary(results,total,interrupted);
        if(result.clean){notify((member?'Rappel WhatsApp : ':'Évaluation équipe : ')+result.text);return true;}
        if(!await window.CrmConfirm.open({title:interrupted?'Renvoi interrompu':'Résultat du renvoi',message:result.text,content:recipients(preview,results,'Non traité'),
          cancelLabel:'Fermer',...(interrupted?{confirmLabel:'Reprendre'}:{choices:[]})}))return true;
      }
    }finally{sending=false;}
  }

  window.TriplanNextEditionRecordActions={duplicate,cancel,resendEvaluation};
})();
