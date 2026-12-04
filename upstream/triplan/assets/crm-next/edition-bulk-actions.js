/* Edition list bulk actions (#640): the classic selection bar's team schedule, sale, team evaluation
   and trash tools. Schedule, sale and evaluation use the existing triplan_editions_bulk service: a
   server preview (at most 200 editions), then one signed write per ready row, so every rule stays on
   the server. Trash and restore keep the record's lease-guarded path. */
(() => {
  'use strict';
  const node=(tag,text,className)=>{const element=document.createElement(tag);if(text!=null)element.textContent=text;if(className)element.className=className;return element;};
  const glyph=name=>{const element=node('i',null,'fa-solid fa-'+name);element.setAttribute('aria-hidden','true');return element;};
  const count=(value,one,many)=>value+' '+(value>1?many:one);
  const editions=value=>count(value,'édition','éditions');
  const LIMIT=200;
  // Same actions and notes as the classic dialog (assets/js/admin/editions/bulk-actions.js).
  const ACTIONS={
    publish:{menu:'planning',label:'Publier le planning',icon:'paper-plane',confirm:'Publier',progress:'Planning',
      title:n=>'Publier le planning de '+editions(n)+' ?',note:'Les membres affectés verront leur planning. Les partages chauffeur déjà activés pourront être envoyés.',
      done:n=>'Planning publié pour '+editions(n)+'.'},
    unpublish:{menu:'planning',label:'Remettre en brouillon',icon:'eye-slash',confirm:'Remettre en brouillon',progress:'Planning',
      title:n=>'Remettre en brouillon le planning de '+editions(n)+' ?',note:'Les affectations seront masquées pour l’équipe. Les ventes et réservations continuent normalement.',
      done:n=>'Planning remis en brouillon pour '+editions(n)+'.'},
    on_sale:{menu:'sale',label:'Mettre en vente',icon:'toggle-on',confirm:'Mettre en vente',progress:'Vente',
      title:n=>'Mettre '+editions(n)+' en vente ?',note:n=>n>1?'Elles seront proposées aux clients avec leurs tarifs et places disponibles actuels.':'Elle sera proposée aux clients avec ses tarifs et places disponibles actuels.',
      done:n=>count(n,'édition mise en vente','éditions mises en vente')+'.'},
    off_sale:{menu:'sale',label:'Mettre hors vente',icon:'toggle-off',confirm:'Mettre hors vente',progress:'Vente',
      title:n=>'Mettre '+editions(n)+' hors vente ?',note:'Les nouvelles réservations en ligne seront fermées. Les réservations existantes sont conservées.',
      done:n=>count(n,'édition mise hors vente','éditions mises hors vente')+'.'},
    evaluation:{menu:'send',label:'WhatsApp · Évaluation équipe',brand:'whatsapp',confirm:'Envoyer',progress:'WhatsApp',
      title:n=>'Envoyer l’évaluation équipe par WhatsApp à '+count(n,'membre','membres')+' ?',note:'Seuls les membres éligibles sans réponse recevront le modèle WhatsApp configuré. Cette action ne peut pas être annulée.',
      done:n=>'Évaluation équipe : '+count(n,'envoi accepté','envois acceptés')+'.'},
  };
  // [bar label, menu heading, menu name]
  const MENUS={planning:['Planning','Planning de l’équipe','Planning des éditions sélectionnées'],sale:['Vente','Vente','Vente des éditions sélectionnées'],send:['Envoyer','Envoyer à l’équipe','Envoyer un message à l’équipe des éditions sélectionnées']};

  function mount(options){
    const bar=options.bar;if(!bar||bar.dataset.bulkActions!==undefined)return null;bar.dataset.bulkActions='';
    const config=()=>window.TriplanNextConfig||{};
    const send=(action,values)=>(options.request||window.TriplanNextActions.request)(action,values);
    const actions=node('div',null,'selection-actions');actions.setAttribute('role','group');actions.setAttribute('aria-label','Actions sur la sélection');
    bar.insertBefore(actions,bar.querySelector('.selection-tools'));
    const feedback=node('div',null,'selection-feedback');feedback.hidden=true;feedback.setAttribute('role','status');bar.after(feedback);
    let running=false,settledSelection=null,pending=null;
    const table=()=>options.table?.()||null;
    const selection=()=>[...new Set([...(table()?._triplanSelectedIds||[])].map(String))].filter(id=>/^[1-9]\d*$/.test(id)).map(Number);
    const signature=ids=>[...ids].sort((a,b)=>a-b).join(',');
    const rowOf=id=>options.get?.(id)||null;
    const labelOf=id=>{const row=rowOf(id);return row?(row.tripLabel||row.trip||'#'+id)+(row.date?' · '+(window.TriplanNextFormat?.date(row.date)||row.date):''):'#'+id;};
    // The server checks each role again; these only hide actions the user cannot run.
    const allowed={
      sell:()=>config().canEditEditions===true,
      plan:()=>config().canDeleteEditions===true,
      trash:()=>config().canDeleteEditions===true&&config().recordActions?.['edition.trash']!==false,
      restore:()=>config().canDeleteEditions===true&&config().recordActions?.['edition.restore']!==false,
    };
    const items=menu=>(menu==='planning'?allowed.plan():allowed.sell())?Object.entries(ACTIONS).filter(([,spec])=>spec.menu===menu)
      .map(([key,spec])=>({action:key,label:spec.label,...(spec.brand?{iconClass:'fa-brands fa-'+spec.brand}:{icon:spec.icon})})):[];

    function button(label,action,menu){
      const control=node('button',null,'selection-action');control.type='button';control.dataset.bulkAction=action;control.disabled=running;control.append(node('span',label));
      if(menu){control.setAttribute('aria-haspopup','menu');control.setAttribute('aria-expanded','false');control.append(glyph('chevron-down'));}
      return control;
    }
    function render(){
      const ids=selection(),controls=[];
      if(ids.length&&ids.every(id=>rowOf(id)?.trashed===true)){if(allowed.restore())controls.push(button('Restaurer','restore',false));}
      else{
        for(const menu of ['planning','sale','send'])if(items(menu).length)controls.push(button(MENUS[menu][0],menu,true));
        if(allowed.trash())controls.push(button('Corbeille','trash',false));
      }
      // The record actions menu is shared: keep the open trigger instead of replacing it under the menu.
      const current=[...actions.children].map(control=>control.dataset.bulkAction).join(),next=controls.map(control=>control.dataset.bulkAction).join();
      if(current!==next)actions.replaceChildren(...controls);
      actions.hidden=!controls.length;
      // A report about another selection is stale, except one that can still be resumed.
      if(!running&&!pending&&settledSelection!==null&&signature(ids)!==settledSelection)clearFeedback();
      else if(!feedback.hidden)requestAnimationFrame(place);
    }

    // The report sits above the floating bar while a selection remains.
    function place(){feedback.style.setProperty('--selection-offset',bar.hidden?'0px':bar.offsetHeight+8+'px');}
    function clearFeedback(){feedback.hidden=true;feedback.replaceChildren();feedback.className='selection-feedback';settledSelection=null;pending=null;}
    function progress(text){feedback.hidden=false;feedback.className='selection-feedback is-progress';feedback.replaceChildren(node('p',text));place();}
    function show(message,tone,rows=[],resume=false){
      const body=node('div'),close=node('button',null,'icon-button');
      body.append(node('p',message));
      if(rows.length){
        const details=node('details'),list=node('ul');details.append(node('summary','Voir le détail'));
        rows.forEach(row=>list.append(node('li',(row.label||labelOf(row.id))+(row.recipient?' · '+row.recipient:'')+' — '+(row.result||row.message||'Action non confirmée.'))));
        details.append(list);body.append(details);
      }
      if(resume){const again=node('button','Reprendre','button compact edition-bulk-resume');again.type='button';again.addEventListener('click',()=>void resumeRun());body.append(again);}
      close.type='button';close.setAttribute('aria-label','Fermer le message');close.title='Fermer';close.append(glyph('xmark'));close.addEventListener('click',clearFeedback);
      feedback.className='selection-feedback is-'+tone;feedback.replaceChildren(body,close);feedback.hidden=false;place();
      // The control that started the run may be gone (hidden bar, resumed report): keep keyboard focus here.
      if(!document.activeElement||document.activeElement===document.body)close.focus({preventScroll:true});
      settledSelection=signature(selection());
    }
    function select(ids){
      const dt=table();if(!dt)return;
      if(ids.length)window.setAdminDatatableBulkSelection?.(dt,ids.map(String));else window.clearAdminDatatableBulkSelection?.(dt);
    }
    function leaving(event){event.preventDefault();event.returnValue='';}
    function busy(state){
      running=state;options.busy?.(state);const dt=table();if(dt)dt._triplanBulkCommunicationRunning=state;
      bar.setAttribute('aria-busy',String(state));bar.querySelectorAll('button').forEach(control=>{control.disabled=state;});
      feedback.querySelectorAll('.edition-bulk-resume').forEach(control=>{control.disabled=state;});
      if(state)window.addEventListener('beforeunload',leaving);else window.removeEventListener('beforeunload',leaving);
    }
    function settle(ids){if(ids.length)void Promise.resolve(options.settled?.(ids)).catch(error=>console.error(error));}

    function previewList(key,rows,ready){
      const box=node('div',null,'edition-bulk-preview'),skipped=rows.length-ready,evaluation=key==='evaluation';
      box.append(node('p',(evaluation?count(ready,'message à envoyer','messages à envoyer'):count(ready,'édition à traiter','éditions à traiter'))
        +(skipped?' · '+(evaluation?count(skipped,'ignoré','ignorés'):count(skipped,'ignorée','ignorées')):'')));
      const list=node('ul');
      rows.forEach(row=>{
        const item=node('li',null,row.state==='ready'?'':'is-skipped'),name=node('strong',row.label||labelOf(row.id));
        item.append(name);if(row.recipient)item.append(node('span',row.recipient));item.append(node('small',row.message||''));list.append(item);
      });
      box.append(list);return box;
    }
    async function serverAction(key,ids,opener){
      const spec=ACTIONS[key];let rows;
      busy(true);progress('Vérification de '+editions(ids.length)+'…');
      try{rows=(await send('triplan_editions_bulk',{operation:'preview',bulk_action:key,edition_ids:JSON.stringify(ids)}))?.rows;}
      finally{busy(false);}
      rows=Array.isArray(rows)?rows:[];
      const ready=rows.filter(row=>row.state==='ready').length;
      if(!ready){show('Aucune édition sélectionnée ne permet cette action.','warning',rows);return;}
      clearFeedback();
      if(!await options.confirm({title:spec.title(ready),message:typeof spec.note==='function'?spec.note(ready):spec.note,content:previewList(key,rows,ready),confirmLabel:spec.confirm,opener}))return;
      pending={key,rows,done:new Map()};
      await execute();
    }
    // One signed write at a time, like the classic dialog. A refused write is that row's result;
    // a lost answer stops the run so « Reprendre » replays the same preview without repeating work.
    async function execute(){
      const job=pending,spec=ACTIONS[job.key],ready=job.rows.map((row,index)=>[row,index]).filter(([row])=>row.state==='ready');
      let interrupted=false;busy(true);
      try{
        for(const [row,index] of ready){
          if(job.done.has(index))continue;
          progress(spec.progress+' : '+job.done.size+'/'+ready.length+'…');
          try{const result=await send('triplan_editions_bulk',{operation:'execute',payload:row.payload,signature:row.signature});job.done.set(index,{phase:String(result?.phase||'done'),message:String(result?.message||'')});}
          catch(error){
            if(error?.confirmed===true){job.done.set(index,{phase:'failed',message:error.message});continue;}
            interrupted=true;break;
          }
        }
      }finally{busy(false);}
      report(job,interrupted);
    }
    function report(job,interrupted){
      const spec=ACTIONS[job.key],keep=new Set(),changed=new Set(),detail=[];
      let ok=0,skipped=0,uncertain=0,failed=0,processed=0,ready=0;
      job.rows.forEach((row,index)=>{
        if(row.state!=='ready'){skipped++;detail.push(row);return;}
        ready++;const result=job.done.get(index);
        if(!result){keep.add(Number(row.id));detail.push({...row,result:'Non traitée.'});return;}
        processed++;
        if(result.phase==='done'||result.phase==='accepted'){ok++;changed.add(Number(row.id));return;}
        if(result.phase==='skipped'){skipped++;detail.push({...row,result:result.message});return;}
        keep.add(Number(row.id));detail.push({...row,result:result.message});
        if(result.phase==='sending')uncertain++;else failed++;
      });
      const parts=[ok?spec.done(ok):job.key==='evaluation'?'Aucun envoi confirmé.':'Aucune modification confirmée.'];
      if(skipped)parts.push(job.key==='evaluation'?count(skipped,'ignoré','ignorés')+'.':count(skipped,'ignorée','ignorées')+'.');
      if(uncertain)parts.push(count(uncertain,'envoi à vérifier','envois à vérifier')+' dans les journaux WhatsApp.');
      if(failed)parts.push(count(failed,'échec','échecs')+'.');
      if(interrupted)parts.push('Connexion interrompue après '+processed+'/'+ready+'. Reprenez : les actions déjà faites ne seront pas répétées.');
      else if(keep.size)parts.push(keep.size>1?'Ces éditions restent sélectionnées.':'Cette édition reste sélectionnée.');
      if(!interrupted)pending=null;
      select([...keep]);settle([...changed]);
      show(parts.join(' '),interrupted||failed||uncertain?(ok?'warning':'error'):'success',detail,interrupted);
    }
    async function resumeRun(){
      if(running||!pending)return;
      try{await execute();}catch(error){busy(false);show(error?.message||'Action non confirmée.','error');}
    }

    async function trashAction(kind,ids,opener){
      const restore=kind==='restore',eligible=ids.filter(id=>{const row=rowOf(id);return row&&row.canDelete===true&&(restore?row.trashed===true:row.trashed!==true);});
      if(!eligible.length){show('Aucune édition sélectionnée ne permet cette action.','warning');return;}
      if(!await options.confirm({title:restore?'Restaurer '+editions(eligible.length)+' ?':'Mettre '+editions(eligible.length)+' à la corbeille ?',
        message:restore?(eligible.length>1?'Les éditions retrouveront leur état de publication d’origine. Le statut de vente enregistré sera conservé.':'L’édition retrouvera son état de publication d’origine. Le statut de vente enregistré sera conservé.')
          :eligible.length>1?'Elles pourront être restaurées depuis la corbeille.':'Elle pourra être restaurée depuis la corbeille.',
        confirmLabel:restore?'Restaurer':'Mettre à la corbeille',danger:!restore,opener}))return;
      const failed=[],done=[];let stopped=false;busy(true);
      try{
        for(const id of eligible){
          progress((restore?'Restauration':'Corbeille')+' : '+(done.length+failed.length)+'/'+eligible.length+'…');
          try{await (restore?options.restore(id):options.trash(id));done.push(id);}
          catch(error){failed.push({id,result:error?.message});if(error?.saved||error?.uncertain){stopped=true;break;}}
        }
      }finally{busy(false);}
      const left=eligible.filter(id=>!done.includes(id)&&!failed.some(row=>row.id===id)),skipped=ids.length-eligible.length;
      const parts=[done.length?(restore?count(done.length,'édition restaurée','éditions restaurées'):count(done.length,'édition mise à la corbeille','éditions mises à la corbeille'))+'.':'Aucune modification confirmée.'];
      if(skipped)parts.push(count(skipped,'non applicable','non applicables')+'.');
      if(failed.length)parts.push(count(failed.length,'échec','échecs')+'.');
      if(stopped)parts.push('Les autres actions ont été arrêtées : vérifiez l’édition concernée.');
      select([...failed.map(row=>row.id),...left]);settle(done);
      show(parts.join(' '),failed.length?(done.length?'warning':'error'):'success',[...failed,...left.map(id=>({id,result:'Non traitée.'}))]);
    }

    // The bar control reopens focus after the confirmation, as the menu item is gone by then.
    async function run(choice,opener){
      if(running)return;
      const ids=selection();if(!ids.length)return;
      if(ids.length>LIMIT){show('Sélectionnez au maximum '+LIMIT+' éditions par action.','warning');return;}
      const blocked=options.blocked?.(ids);if(blocked){show(blocked,'error');return;}
      clearFeedback();
      try{
        if(choice==='trash'||choice==='restore')await trashAction(choice,ids,opener);
        else if(ACTIONS[choice])await serverAction(choice,ids,opener);
      }catch(error){busy(false);show(error?.message||'Action non confirmée.','error');}
    }

    actions.addEventListener('click',event=>{
      const control=event.target.closest('[data-bulk-action]');if(!control||control.disabled||running)return;
      const kind=control.dataset.bulkAction;
      if(kind==='trash'||kind==='restore'){void run(kind,control);return;}
      const [,heading,label]=MENUS[kind];
      window.PrototypeRecords.openMenu(control,items(kind),choice=>void run(choice,control),{label,heading});
    });
    const observer=new MutationObserver(()=>{if(!feedback.hidden)requestAnimationFrame(place);});observer.observe(bar,{attributes:true,attributeFilter:['hidden']});
    render();
    return {render,running:()=>running,destroy(){observer.disconnect();window.removeEventListener('beforeunload',leaving);feedback.remove();actions.remove();delete bar.dataset.bulkActions;}};
  }
  window.TriplanNextEditionBulk={mount};
})();
