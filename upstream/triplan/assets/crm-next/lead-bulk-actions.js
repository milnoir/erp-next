/* Lead list bulk actions (#630): the classic selection bar's status, payment, messages, trash and
   Google Sheets tools. Existing endpoints keep every write, permission and eligibility rule. */
(() => {
  'use strict';
  const node=(tag,text,className)=>{const element=document.createElement(tag);if(text!=null)element.textContent=text;if(className)element.className=className;return element;};
  const glyph=name=>{const element=node('i',null,'fa-solid fa-'+name);element.setAttribute('aria-hidden','true');return element;};
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
  const count=(value,one,many)=>value+' '+(value>1?many:one);
  // Same catalogue as the classic bar; the server still decides each lead's eligibility.
  const EMAILS={
    group:[['booking_customer','Réservation reçue'],['payment_received_customer','Paiement reçu'],['evaluation_request','Demande d’évaluation']],
    activity:[['payment_received_customer','Paiement reçu'],['evaluation_request','Demande d’évaluation']],
    product:[['booking_customer','Commande reçue'],['payment_received_customer','Paiement reçu']],
    vip:[['booking_customer','Commande reçue'],['payment_received_customer','Paiement reçu']],
    business:[['booking_customer','Commande reçue'],['payment_received_customer','Paiement reçu']],
  };
  const WHATSAPP=new Set(['group','activity']);
  const STATUS_ICONS={new:'phone',pending:'spinner',no_answer:'phone-slash',confirmed:'check',delivered:'truck',canceled:'ban',current_trip:'route',past_trip:'flag-checkered'};
  const PAYMENT_ICONS={paid:'circle-check',unpaid:'hourglass-half',refunded:'rotate-left'};
  const MENUS={status:['Changer le statut','Changer le statut de la sélection'],payment:['Changer le paiement','Changer le paiement de la sélection'],send:['Envoyer à la sélection','Envoyer un message à la sélection'],more:['','Autres actions sur la sélection']};
  const SHEETS_LIMIT=200;
  // A lost connection or an untyped server error may follow a hand-off: replay that lead
  // with the same batch identifier so the server can deduplicate, as the classic bar does.
  const uncertain=error=>!error?.code&&(!error?.status||error.status>=500);

  function mount(options){
    const bar=options.bar;if(!bar||bar.dataset.bulkActions!==undefined)return null;bar.dataset.bulkActions='';
    const config=options.config||{},counter=bar.querySelector('span');
    const actions=node('div',null,'selection-actions');actions.setAttribute('role','group');actions.setAttribute('aria-label','Actions sur la sélection');
    // « Ouvrir » and « Effacer » wrap together after the actions in a narrow pane.
    const tools=node('div',null,'selection-tools');tools.append(...[bar.querySelector('#open-selection'),bar.querySelector('#clear-selection')].filter(Boolean));
    bar.append(actions,tools);
    const feedback=node('div',null,'selection-feedback');feedback.hidden=true;feedback.setAttribute('role','status');bar.after(feedback);
    const retries=new Map();
    let running=false,settledSelection=null;
    const manage=()=>config.canManageRecords===true;
    const allowed=key=>manage()&&config.recordActions?.['lead.'+key]!==false;
    const table=()=>options.table?.()||null;
    const selection=()=>[...new Set([...(table()?._triplanSelectedIds||[])].map(String))].filter(id=>/^[1-9]\d*$/.test(id));
    const signature=ids=>[...ids].sort().join(',');

    const statusItems=()=>manage()?(options.statuses?.()||[]).map(row=>({action:'status:'+row.slug,label:row.label,icon:STATUS_ICONS[row.slug]||'circle-dot'})):[];
    const paymentItems=()=>manage()?(options.payments?.()||[]).map(row=>({action:'payment:'+row.slug,label:row.label,icon:PAYMENT_ICONS[row.slug]||'circle-dot'})):[];
    function sendItems(){
      const pipeline=options.pipeline(),items=[];
      if(allowed('email'))for(const [key,label] of EMAILS[pipeline]||[])items.push({action:'email:'+key,label:'Email · '+label,icon:'envelope'});
      if(allowed('whatsapp')&&WHATSAPP.has(pipeline))items.push({action:'whatsapp:evaluation_request',label:'WhatsApp · Demande d’évaluation',iconClass:'fa-brands fa-whatsapp'});
      return items;
    }
    function moreItems(){
      const items=[];
      if(allowed('sheet'))items.push({action:'sheets',label:'Récupérer les lignes Google Sheets',icon:'table'});
      if(allowed('trash'))items.push({action:'trash',label:'Mettre à la corbeille',icon:'trash-can'});
      return items;
    }
    const menuItems={status:statusItems,payment:paymentItems,send:sendItems,more:moreItems};

    function button(label,action,menu){
      const control=node('button',null,'selection-action');control.type='button';control.dataset.bulkAction=action;control.disabled=running;control.append(node('span',label));
      if(menu){control.setAttribute('aria-haspopup','menu');control.setAttribute('aria-expanded','false');control.append(glyph('chevron-down'));}
      return control;
    }
    function render(){
      const controls=[];
      if(options.trash()){if(allowed('restore'))controls.push(button('Restaurer','restore',false));}
      else for(const [kind,label] of [['status','Statut'],['payment','Paiement'],['send','Envoyer'],['more','Plus']])if(menuItems[kind]().length)controls.push(button(label,kind,true));
      // The record actions menu is shared: keep the open trigger instead of replacing it under the menu.
      const current=[...actions.children].map(control=>control.dataset.bulkAction).join(),next=controls.map(control=>control.dataset.bulkAction).join();
      if(current!==next)actions.replaceChildren(...controls);
      actions.hidden=!controls.length;
    }

    // The report sits above the floating bar while a selection remains.
    function place(){feedback.style.setProperty('--selection-offset',bar.hidden?'0px':bar.offsetHeight+8+'px');}
    function clearFeedback(){feedback.hidden=true;feedback.replaceChildren();feedback.className='selection-feedback';settledSelection=null;}
    function progress(label,done,total){feedback.hidden=false;feedback.className='selection-feedback is-progress';feedback.replaceChildren(node('p',label+' : '+done+'/'+total+'…'));place();}
    function show(message,tone,failures=[]){
      const body=node('div'),close=node('button',null,'icon-button');
      body.append(node('p',message));
      if(failures.length){
        const details=node('details'),list=node('ul');details.append(node('summary','Voir les leads concernés'));
        failures.forEach(item=>list.append(node('li','#'+item.id+' — '+(item.error?.message||'Action non confirmée.'))));details.append(list);body.append(details);
      }
      close.type='button';close.setAttribute('aria-label','Fermer le message');close.title='Fermer';close.append(glyph('xmark'));close.addEventListener('click',clearFeedback);
      feedback.className='selection-feedback is-'+tone;feedback.replaceChildren(body,close);feedback.hidden=false;place();
      settledSelection=signature(selection());
    }
    function select(ids){
      const dt=table();if(!dt)return;
      if(ids.length)window.setAdminDatatableBulkSelection?.(dt,ids);else window.clearAdminDatatableBulkSelection?.(dt);
    }
    function leaving(event){event.preventDefault();event.returnValue='';}
    function busy(state){
      running=state;const dt=table();if(dt)dt._triplanBulkCommunicationRunning=state;
      bar.setAttribute('aria-busy',String(state));bar.querySelectorAll('button').forEach(control=>{control.disabled=state;});
      if(state)window.addEventListener('beforeunload',leaving);else window.removeEventListener('beforeunload',leaving);
    }

    async function perLead(ids,{label,concurrency,claims=false,send}){
      const results=[];progress(label,0,ids.length);
      for(let index=0;index<ids.length;index+=concurrency){
        const chunk=ids.slice(index,index+concurrency);
        // Presence-guarded writes carry this page's leases, as the classic presence wrapper does.
        let leases={};
        if(claims)try{leases=await options.claims?.()||{};}catch{/* The server reports a held record as that lead's failure. */}
        const outcomes=await Promise.allSettled(chunk.map(id=>send(id,leases)));
        outcomes.forEach((outcome,offset)=>results.push({id:chunk[offset],success:outcome.status==='fulfilled',data:outcome.value,error:outcome.reason}));
        progress(label,results.length,ids.length);
      }
      return results;
    }
    function settle(results,extra=[]){
      const affected=new Set(extra.map(String));
      results.filter(result=>result.success).forEach(result=>{affected.add(result.id);(result.data?.affected_lead_ids||[]).forEach(id=>affected.add(String(id)));});
      if(affected.size)void Promise.resolve(options.settled?.([...affected])).catch(error=>console.error(error));
    }

    async function changeStatus(ids,slug){
      const row=(options.statuses?.()||[]).find(item=>item.slug===slug);if(!row)return;
      const scope=options.pipeline()==='group'?'Les voyageurs liés de chaque lead passent aussi sur ce statut.':'';
      let reason;
      if(slug==='canceled'){reason=await cancellationReason(ids.length,row.label,scope);if(reason==null)return;}
      else if(!await options.confirm({title:'Passer '+count(ids.length,'lead','leads')+' sur « '+row.label+' » ?',message:scope,confirmLabel:'Appliquer'}))return;
      busy(true);let results;
      try{results=await perLead(ids,{label:'Statut',concurrency:6,claims:true,send:(id,claims)=>options.request('change_lead_status',{lead_id:id,status:slug,action_scope:'group',...(reason!=null?{cancelation_reason:reason,require_cancelation_reason:'1'}:{})},claims)});}
      finally{busy(false);}
      finish(results,ok=>count(ok,'lead passé','leads passés')+' sur « '+row.label+' ».');
    }
    async function changePayment(ids,slug){
      const row=(options.payments?.()||[]).find(item=>item.slug===slug);if(!row)return;
      const note=slug==='paid'?'Pour un virement suivi manuellement, le client reçoit l’email « Paiement reçu ».':'';
      if(!await options.confirm({title:'Passer le paiement de '+count(ids.length,'lead','leads')+' en « '+row.label+' » ?',message:note,confirmLabel:'Appliquer'}))return;
      busy(true);let results;
      try{results=await perLead(ids,{label:'Paiement',concurrency:6,claims:true,send:(id,claims)=>options.request('change_lead_paied',{lead_id:id,paied:slug==='paid'?'true':'false',payment_status:slug},claims)});}
      finally{busy(false);}
      finish(results,ok=>count(ok,'lead mis à jour','leads mis à jour')+' (« '+row.label+' »).');
    }
    function finish(results,summary){
      const failed=results.filter(result=>!result.success),ok=results.length-failed.length;
      select(failed.map(result=>result.id));settle(results);
      if(!ok){show(failed[0]?.error?.message||'Aucune modification confirmée.','error',failed);return;}
      show(summary(ok)+(failed.length?' '+count(failed.length,'échec','échecs')+' : '+(failed.length>1?'ces leads restent sélectionnés.':'ce lead reste sélectionné.'):''),failed.length?'warning':'success',failed);
    }
    function cancellationReason(total,label,scope){
      const reasons=config.cancelationReasons||[],field=node('label',null,'field'),input=node(reasons.length?'select':'input');
      field.append(node('span','Motif d’annulation'));input.name='cancelation_reason';input.required=true;
      if(reasons.length){input.append(new Option('Choisir un motif',''),...reasons.map(reason=>new Option(reason,reason)));}
      else{input.type='text';input.addEventListener('input',()=>input.dispatchEvent(new Event('change',{bubbles:true})));}
      field.append(input);const content=node('div',null,'bulk-reason');content.append(field);
      window.PrototypeControls?.enhance?.(content);
      return options.confirm({title:'Passer '+count(total,'lead','leads')+' sur « '+label+' » ?',message:scope,content,confirmLabel:'Appliquer',canConfirm:()=>input.value.trim()!==''})
        .then(approved=>{window.PrototypeControls?.release?.(content);return approved?input.value.trim():null;});
    }

    async function communicate(ids,channel,key){
      const pipeline=options.pipeline(),email=channel==='email';
      const label=email?(EMAILS[pipeline]||[]).find(([value])=>value===key)?.[1]:'Demande d’évaluation';if(!label)return;
      if(!await options.confirm({title:'Envoyer « '+label+' » par '+(email?'email':'WhatsApp')+' à '+count(ids.length,'lead sélectionné','leads sélectionnés')+' ?',message:'Seuls les leads éligibles seront contactés. Cette action ne peut pas être annulée.',confirmLabel:'Envoyer'}))return;
      const retryKey=channel+':'+key,previous=retries.get(retryKey)||new Map(),batch=randomId(),batchOf=id=>previous.get(id)||batch;
      retries.delete(retryKey);busy(true);
      let results;
      try{results=await perLead(ids,{label:email?'Emails':'WhatsApp',concurrency:email?3:2,send:id=>options.request('resend_lead_'+channel,{lead_id:id,[channel+'_action']:key,bulk_batch_id:batchOf(id)})});}
      finally{busy(false);}
      const accepted=results.filter(result=>result.success),skipped=results.filter(result=>!result.success&&result.error?.code==='action_unavailable');
      const failed=results.filter(result=>!result.success&&result.error?.code!=='action_unavailable'),ambiguous=failed.filter(result=>uncertain(result.error));
      if(ambiguous.length)retries.set(retryKey,new Map(ambiguous.map(result=>[result.id,batchOf(result.id)])));
      // Linked travellers can share one family delivery: count each effective lead once.
      const deliveries=new Map(),outboxes=new Set();
      accepted.forEach(result=>{
        const value=result.data||{},target=String(value.effective_lead_id||result.id),flags=deliveries.get(target)||[];
        flags.push(value.deduplicated===true);deliveries.set(target,flags);
        if(value.queued===true&&Number(value.outbox_id)>0)outboxes.add(Number(value.outbox_id));
      });
      let sent=0,grouped=0;deliveries.forEach(flags=>{if(flags.some(flag=>!flag)){sent++;grouped+=flags.length-1;}else grouped+=flags.length;});
      const details=[count(sent,'envoi accepté','envois acceptés')];
      if(email&&outboxes.size)details.push(outboxes.size+' en file d’envoi');
      if(grouped)details.push(count(grouped,'déjà traité ou regroupé','déjà traités ou regroupés'));
      if(skipped.length)details.push(count(skipped.length,'non éligible','non éligibles'));
      if(failed.length)details.push(count(failed.length,'échec','échecs'));
      const remaining=[...skipped,...failed];
      let message=(email?'Email':'WhatsApp')+' : '+details.join(', ')+'.';
      if(remaining.length)message+=' '+(remaining.length>1?remaining.length+' leads restent sélectionnés.':'1 lead reste sélectionné.');
      if(!accepted.length&&failed[0]?.error?.message)message+=' Motif : '+failed[0].error.message;
      if(ambiguous.length)message+=' Relancez le même envoi : les réponses incertaines seront rejouées avec le même identifiant, sans double envoi.';
      select(remaining.map(result=>result.id));
      show(message,failed.length?(accepted.length?'warning':'error'):skipped.length?'warning':'success',remaining);
    }

    async function recoverSheets(ids){
      if(ids.length>SHEETS_LIMIT){show('Sélectionnez au maximum '+SHEETS_LIMIT+' leads par récupération Google Sheets.','warning');return;}
      if(!await options.confirm({title:'Récupérer les lignes Google Sheets de '+count(ids.length,'lead','leads')+' ?',message:'Les cellules gérées par le CRM seront remplacées par les données enregistrées dans le CRM, même si elles ont été modifiées à la main. Les formules et les colonnes non gérées sont conservées ; les lignes absentes sont recréées. Aucun email ni événement publicitaire n’est renvoyé.',confirmLabel:'Récupérer'}))return;
      const batch=randomId();let stopped=false,done=0;busy(true);progress('Google Sheets',0,ids.length);
      // Progress reads only counters by batch; it never resends lead IDs or data.
      const poll=async()=>{
        while(!stopped){
          await wait(4000);if(stopped)return;
          try{const value=(await options.request('get_google_sheet_recovery_progress',{batch_id:batch}))?.progress;if(!stopped&&value?.total===ids.length&&Number.isInteger(value.completed)){done=Math.max(done,value.completed);progress('Google Sheets',done,ids.length);}}
          catch{/* A missing update never repeats the write. */}
        }
      };
      void poll();
      let rows;
      try{rows=(await options.request('recover_google_sheet_rows',{lead_ids:JSON.stringify(ids),batch_id:batch},null,{timeout:150000}))?.results;}
      catch(error){stopped=true;busy(false);show(uncertain(error)?'Réponse du lot incertaine. Des lignes peuvent déjà avoir été corrigées : vérifiez Google Sheets avant de réessayer.':error.message,'error');return;}
      stopped=true;busy(false);
      const byId=new Map((Array.isArray(rows)?rows:[]).map(row=>[String(row?.lead_id),row]));
      if(!Array.isArray(rows)||rows.length!==ids.length||ids.some(id=>typeof byId.get(id)?.success!=='boolean')){show('Réponse du lot incomplète. Vérifiez Google Sheets avant de réessayer.','error');return;}
      const failed=ids.filter(id=>!byId.get(id).success).map(id=>({id,error:{message:byId.get(id).message||'Récupération non confirmée.'}}));
      const ok=ids.length-failed.length,formulas=ids.reduce((total,id)=>total+(byId.get(id).success?Number(byId.get(id).formulas_preserved)||0:0),0);
      select(failed.map(item=>item.id));
      show('Google Sheets : '+count(ok,'ligne récupérée','lignes récupérées')+', '+count(formulas,'cellule avec formule conservée','cellules avec formule conservées')+'.'+(failed.length?' '+count(failed.length,'échec','échecs')+' : '+(failed.length>1?'ces leads restent sélectionnés.':'ce lead reste sélectionné.'):''),failed.length?(ok?'warning':'error'):'success',failed);
    }

    async function trashJob(ids,operation){
      if(ids.length>SHEETS_LIMIT){show('Sélectionnez au maximum '+SHEETS_LIMIT+' leads par action.','warning');return;}
      let scope='group';
      if(operation==='trash'){
        const rows=new Map((options.rows?.()||[]).map(row=>[String(row.id),row]));
        const primary=ids.some(id=>{const row=rows.get(id);return row&&Number(row.familyRootId)===Number(row.id)&&Number(row.familySize)>1;});
        if(primary){
          const choice=await options.confirm({title:ids.length>1?'Mettre les leads sélectionnés à la corbeille ?':'Mettre ce lead à la corbeille ?',message:ids.length>1?'La sélection contient un lead principal avec des voyageurs liés.':'Ce lead principal a des voyageurs liés.',
            choices:[{value:'single',label:ids.length>1?'La sélection uniquement':'Le lead principal uniquement'},{value:'group',label:'Avec les voyageurs liés',danger:true}]});
          if(!['single','group'].includes(choice))return;scope=choice;
        }else{
          if(!await options.confirm({title:'Mettre '+count(ids.length,'lead','leads')+' à la corbeille ?',message:'Ils pourront être restaurés depuis la corbeille.',confirmLabel:'Mettre à la corbeille',danger:true}))return;
          scope='single';
        }
      }else if(!await options.confirm({title:'Restaurer '+count(ids.length,'lead','leads')+' ?',message:'Les voyageurs liés à un lead principal sélectionné sont aussi restaurés.',confirmLabel:'Restaurer'}))return;
      const job=randomId(),label=operation==='trash'?'Corbeille':'Restauration',tasks=config.taskCenter===true?' (suivi dans « Mes tâches »)':'';
      busy(true);progress(label,0,ids.length);
      let snapshot,accepted=false;
      try{
        try{snapshot=await options.request('queue_lead_trash_job',{job_id:job,operation,action_scope:scope,lead_ids:JSON.stringify(ids)});accepted=true;}
        catch(error){
          if(!uncertain(error))throw error;
          // A lost receipt is resolved by reading this exact job, never by submitting it again.
          accepted=true;snapshot=await options.request('get_lead_trash_job',{job_id:job});
        }
        let errors=0;const deadline=Date.now()+16*60*1000;
        while(!snapshot.crm_finished&&Date.now()<deadline){
          progress(label,snapshot.crm_completed,snapshot.total);
          await wait(errors?Math.min(30000,2000*errors):1500);
          try{snapshot=await options.request('process_lead_trash_job',{job_id:job});errors=0;}
          catch(error){
            // Another runner (the queue or a second tab) owns this turn: read its progress instead.
            if(error.code==='job_busy'){try{snapshot=await options.request('get_lead_trash_job',{job_id:job});}catch{errors++;}}
            else if(['forbidden','job_missing'].includes(error.code)||++errors>=6)throw error;
          }
        }
      }catch(error){
        busy(false);
        if(accepted){settle([],ids);show('Le suivi est interrompu. L’action continue sur le serveur : ne la relancez pas'+tasks+'.','warning');}
        else show(error.message||'Action non confirmée.','error');
        return;
      }
      busy(false);
      if(!snapshot.crm_finished){settle([],ids);show('L’action continue sur le serveur'+tasks+'.','warning');return;}
      const results=Array.isArray(snapshot.results)?snapshot.results:[],failed=results.filter(result=>!result.success).map(result=>({id:String(result.id),error:result.error}));
      const ok=results.length-failed.length;
      select(failed.map(item=>item.id));settle([],snapshot.ids||ids);
      const sheets=ok?' Google Sheets se met à jour en arrière-plan'+tasks+'.':'';
      show((operation==='trash'?count(ok,'lead mis à la corbeille','leads mis à la corbeille'):count(ok,'lead restauré','leads restaurés'))+'.'+(failed.length?' '+count(failed.length,'échec','échecs')+'.':'')+sheets,failed.length?(ok?'warning':'error'):'success',failed);
    }

    async function run(choice){
      if(running)return;
      const ids=selection();if(!ids.length)return;
      const blocked=options.blocked?.(ids);if(blocked){show(blocked,'error');return;}
      clearFeedback();
      const [kind,value]=[choice.split(':')[0],choice.slice(choice.indexOf(':')+1)];
      try{
        if(kind==='status')await changeStatus(ids,value);
        else if(kind==='payment')await changePayment(ids,value);
        else if(kind==='email'||kind==='whatsapp')await communicate(ids,kind,value);
        else if(kind==='sheets')await recoverSheets(ids);
        else if(kind==='trash'||kind==='restore')await trashJob(ids,kind);
      }catch(error){busy(false);show(error?.message||'Action non confirmée.','error');}
    }

    actions.addEventListener('click',event=>{
      const control=event.target.closest('[data-bulk-action]');if(!control||control.disabled||running)return;
      const kind=control.dataset.bulkAction;
      if(kind==='restore'){void run('restore');return;}
      const [heading,label]=MENUS[kind];
      window.PrototypeRecords.openMenu(control,menuItems[kind](),choice=>void run(choice),{label,heading});
    });
    // The count is rewritten on every selection change: refresh the actions and drop a stale report.
    new MutationObserver(()=>{render();if(!running&&settledSelection!==null&&signature(selection())!==settledSelection)clearFeedback();else if(!feedback.hidden)requestAnimationFrame(place);})
      .observe(counter,{childList:true,characterData:true,subtree:true});
    new MutationObserver(()=>{if(!feedback.hidden)requestAnimationFrame(place);}).observe(bar,{attributes:true,attributeFilter:['hidden']});
    render();
    return {render,running:()=>running};
  }
  window.TriplanNextBulkActions={mount};
})();
