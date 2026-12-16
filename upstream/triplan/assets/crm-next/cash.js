/* « RH › Caisses » (#1373): one person's cash. The running balance and what waits for confirmation, the trip balances
   still open, the movements waiting for the person's own confirmation in the field app, and the history, newest first.
   Every amount is the server's. The advance dialog is shared with the list page: one uuid per entry, kept for a retry
   after an uncertain answer, when the values are locked so a retry can only repeat the same entry. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="fa-solid fa-'+name+'" aria-hidden="true"></i>';
  const button=(attribute,label,glyph)=>'<button type="button" class="icon-button" '+attribute+' aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(glyph)+'</button>';
  const TYPES={avance:'Avance',encaissement:'Encaissement en espèces',depense:'Dépense',remise:'Remise',transfert:'Transfert'};
  const STATUSES={attente:['pending','En attente'],confirme:['confirmed','Confirmé'],annule:['canceled','Annulé']};
  const money=value=>window.CrmNextI18n?.money?window.CrmNextI18n.money(Number(value)||0,{minimumFractionDigits:2,maximumFractionDigits:2}):(Number(value)||0).toFixed(2)+' MAD';
  const signed=value=>(value>0?'+':value<0?'−':'')+money(Math.abs(value));
  const day=value=>/^\d{4}-\d{2}-\d{2}/.test(value||'')?value.slice(0,10).split('-').reverse().join('/'):'';
  const when=value=>value&&/T\d{2}:\d{2}/.test(value)?day(value)+' '+value.slice(11,16):day(value);
  const facts=entries=>'<dl class="identity-read workspace-facts">'+entries.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>';
  const badge=(tone,label)=>'<span class="status-cell '+tone+'">'+esc(label)+'</span>';

  function movement(line){
    const [tone,label]=STATUSES[line.statut]||['',line.statut],who=line.avec?.nom?(line.montant<0?'à ':'de ')+line.avec.nom:'';
    const detail=[line.libelle,who,line.caisse==='voyage'?'Solde du voyage':'',line.voyage_nom].filter(Boolean).join(' · ');
    return '<li class="cash-line" data-cash-line="'+esc(line.id)+'"><div class="cash-line-main"><strong>'+esc(TYPES[line.type]||line.type)+'</strong><span>'+esc(detail||'—')+'</span>'
      +(line.note?'<span class="cash-note">'+esc(line.note)+'</span>':'')+(line.statut==='annule'&&line.raison_annulation?'<span class="cash-note">Annulé : '+esc(line.raison_annulation)+'</span>':'')
      +'</div><div class="cash-line-side"><span class="cash-amount'+(line.statut==='annule'?' is-void':line.montant<0?' is-out':' is-in')+'">'+esc(signed(line.montant))+'</span>'
      +'<span class="cash-when">'+esc(when(line.recorded_at))+'</span>'+(line.statut!=='confirme'?badge(tone,label):'')+'</div></li>';
  }
  function render(record){
    return '<div class="cash-workspace"><section class="card cash-identity"><div class="identity-top"><div><h2 id="record-name" tabindex="-1">'+esc(record.name)+'</h2><p data-cash-meta></p></div>'
      +'<span class="record-id"><span>#'+esc(record.id)+'</span>'+button('data-cash-copy','Copier l’identifiant','copy')+'</span></div><div data-cash-figures></div>'
      +'<div class="cash-actions"><button type="button" class="button primary" data-cash-advance>'+icon('plus')+'<span>Avance</span></button></div></section>'
      +'<div class="cash-details"><section class="card" data-cash-block="pending"><div class="card-heading"><h3>En attente de sa confirmation</h3><span class="cash-count" data-cash-pending-count></span></div><ul class="cash-lines" data-cash-pending></ul></section>'
      +'<section class="card" data-cash-block="trips"><div class="card-heading"><h3>Soldes de voyage</h3></div><ul class="cash-lines" data-cash-trips></ul></section>'
      +'<section class="card cash-history-card" data-cash-block="history"><div class="card-heading"><h3>Mouvements</h3></div><ul class="cash-lines" data-cash-history></ul>'
      +'<p class="cash-error" role="alert" hidden></p><button type="button" class="button cash-more" data-cash-more hidden>Voir plus</button></section></div></div>';
  }
  function mount(host,initial,options={}){
    let record=initial,lines=[...(initial.historique?.mouvements||[])],next=initial.historique?.suivant??null,loading=false,disposed=false;
    const data=options.data||window.TriplanNextCash,events=new AbortController(),q=selector=>host.querySelector(selector),notify=message=>options.notify?.(message);
    function header(){
      q('#record-name').textContent=record.name;
      q('[data-cash-meta]').textContent=[record.accompagnateur?'Accompagnateur':'',record.limite>0?'Plafond '+money(record.limite):'Aucun plafond'].filter(Boolean).join(' · ');
      const open=(record.voyages||[]).reduce((sum,trip)=>sum+trip.solde,0);
      q('[data-cash-figures]').innerHTML=facts([
        ['Solde',' <strong class="cash-balance">'+esc(money(record.solde))+'</strong>'+(record.au_dessus?' '+badge('unpaid','Au-dessus du plafond'):'')],
        ['À recevoir, en attente',esc(record.en_attente?.entrant?money(record.en_attente.entrant):'—')],
        ['À remettre, en attente',esc(record.en_attente?.sortant?money(record.en_attente.sortant):'—')],
        ['Soldes de voyage',esc((record.voyages||[]).length?money(open):'—')]]);
      q('[data-cash-advance]').hidden=record.accompagnateur!==true;
    }
    function blocks(){
      const pending=record.a_confirmer||[];q('[data-cash-pending-count]').textContent=pending.length?String(pending.length):'';
      q('[data-cash-pending]').innerHTML=pending.length?pending.map(item=>'<li class="cash-line"><div class="cash-line-main"><strong>'+esc(TYPES[item.type]||(item.type==='tresorier'?'Trésorerie du voyage':item.type))+'</strong><span>'+esc(['de '+(item.de?.nom||'—'),item.voyage_nom].filter(Boolean).join(' · '))+'</span>'+(item.note?'<span class="cash-note">'+esc(item.note)+'</span>':'')+'</div><div class="cash-line-side">'+(item.montant?'<span class="cash-amount is-in">'+esc(money(item.montant))+'</span>':'')+'<span class="cash-when">'+esc(when(item.recorded_at))+'</span></div></li>').join(''):'<li class="cash-empty">Rien en attente.</li>';
      q('[data-cash-trips]').innerHTML=(record.voyages||[]).length?record.voyages.map(trip=>'<li class="cash-line"><div class="cash-line-main"><strong>'+esc(trip.nom||('Voyage #'+trip.edition_id))+'</strong><span>À ramener à 0 par un transfert dans le voyage</span></div><div class="cash-line-side"><span class="cash-amount '+(trip.solde<0?'is-out':'is-in')+'">'+esc(signed(trip.solde))+'</span></div></li>').join(''):'<li class="cash-empty">Aucun solde de voyage ouvert.</li>';
    }
    function history(){
      q('[data-cash-history]').innerHTML=lines.length?lines.map(movement).join(''):'<li class="cash-empty">Aucun mouvement.</li>';
      const more=q('[data-cash-more]');more.hidden=next===null;more.disabled=loading;more.setAttribute('aria-busy',String(loading));more.textContent=loading?'Chargement…':'Voir plus';
    }
    function sync(fresh){record=fresh;lines=[...(fresh.historique?.mouvements||[])];next=fresh.historique?.suivant??null;header();blocks();history();}
    async function more(){
      if(loading||next===null)return;loading=true;history();const alert=q('.cash-error');alert.hidden=true;
      try{const page=await data.history(record.id,next);if(disposed)return;const known=new Set(lines.map(line=>line.id+':'+line.caisse+':'+line.montant));lines.push(...page.mouvements.filter(line=>!known.has(line.id+':'+line.caisse+':'+line.montant)));next=page.suivant??null;}
      catch(error){if(disposed)return;alert.hidden=false;alert.textContent=error.message||'Mouvements indisponibles.';}
      finally{loading=false;if(!disposed)history();}
    }
    // Rereads the person when no page is loading. A new movement restarts the history from its first page; otherwise
    // the pages already read stay open and only the figures (the limit is not in the version) are redrawn.
    async function heartbeat(){if(loading||disposed)return;const fresh=await data.get(record.id);if(disposed||loading)return;const changed=fresh.version!==record.version;if(changed)sync(fresh);else{record=fresh;header();blocks();}if(changed)await options.onReconciled?.(fresh);}
    const signal={signal:events.signal};
    host.addEventListener('click',event=>{
      const target=event.target.closest('button');if(!target)return;
      if(target.hasAttribute('data-cash-more'))void more();
      if(target.hasAttribute('data-cash-advance'))options.advance?.(record);
      if(target.hasAttribute('data-cash-copy'))window.PrototypeCopy?.write(target,String(record.id)).catch(()=>notify('Copie impossible.'));
    },signal);
    sync(record);
    return {sync,heartbeat,refresh:heartbeat,hasDraft:()=>false,busy:()=>loading,resume(){},
      destroy(){disposed=true;events.abort();window.PrototypeControls?.release(host);return true;}};
  }

  /* « Enregistrer une avance » (RH-18) in the shared dialog. `people`: the active accompagnateurs [{id,name}];
     `person`: the one to preselect. Resolves with the server's answer, or null when closed without saving. */
  function advanceDialog({people=[],person=null,modal,confirm,notify,data=window.TriplanNextCash}={}){
    return new Promise(resolve=>{
      const dialog=document.getElementById('modal'),form=document.createElement('form'),uuid=data.entry(),listeners=new AbortController();
      let busy=false,uncertain=false,saved=null,trips=0;
      const choices=people.slice().sort((a,b)=>a.name.localeCompare(b.name,'fr'));
      form.className='cash-form';form.noValidate=true;form.setAttribute('data-cash-advance-form','');
      form.innerHTML='<div class="field-grid"><label class="field">Accompagnateur<select name="user_id" required><option value="">Choisir</option>'+choices.map(item=>'<option value="'+esc(item.id)+'"'+(String(item.id)===String(person?.id)?' selected':'')+'>'+esc(item.name)+'</option>').join('')+'</select></label>'
        +'<label class="field">Montant (MAD)<input name="amount" inputmode="decimal" autocomplete="off" maxlength="12" required></label></div>'
        +'<label class="field cash-form-row">Voyage (facultatif)<select name="edition_id"><option value="">Aucun voyage</option></select></label>'
        +'<label class="field cash-form-row">Note (facultative)<textarea name="note" maxlength="300" rows="2"></textarea></label>'
        +'<p class="field-hint">L’avance compte dans le solde une fois sa réception confirmée dans l’application terrain.</p>'
        +'<p class="form-error" role="alert" hidden></p><div class="dialog-actions"><button type="button" class="button" data-cash-dismiss>Annuler</button><button type="submit" class="button primary" data-cash-save>Enregistrer l’avance</button></div>';
      const field=name=>form.elements[name],alert=form.querySelector('[role="alert"]'),dirty=()=>!saved&&(!!field('amount').value.trim()||!!field('note').value.trim()||field('user_id').value!==String(person?.id??''));
      function lock(){
        for(const name of ['user_id','amount','edition_id','note'])field(name).disabled=busy||uncertain;
        const save=form.querySelector('[data-cash-save]');save.disabled=busy;save.setAttribute('aria-busy',String(busy));save.textContent=busy?'Enregistrement…':uncertain?'Réessayer':'Enregistrer l’avance';
        window.PrototypeControls?.enhance(form);
      }
      async function loadTrips(){
        const ticket=++trips,select=field('edition_id'),id=field('user_id').value;window.PrototypeControls?.release(select.parentElement);
        select.innerHTML='<option value="">Aucun voyage</option>';
        if(id){try{const list=await data.trips(id);if(ticket!==trips)return;select.innerHTML+=list.map(trip=>'<option value="'+esc(trip.id)+'">'+esc(trip.nom+(trip.depart?' · '+day(trip.depart):''))+'</option>').join('');}catch(error){if(ticket===trips){alert.hidden=false;alert.textContent=error.message||'Voyages indisponibles.';}}}
        if(ticket===trips)window.PrototypeControls?.enhance(form);
      }
      async function close(force){if(busy)return;if(!force&&dirty()&&!await confirm?.({title:'Abandonner cette avance ?',message:'Les valeurs saisies seront perdues.',cancelLabel:'Continuer la saisie',confirmLabel:'Abandonner',danger:true}))return;listeners.abort();if(dialog.open)dialog.close();resolve(saved);}
      async function submit(){
        if(busy)return;alert.hidden=true;
        const amount=field('amount').value.trim().replace(/\s/g,''),problem=!field('user_id').value?'Choisissez un accompagnateur.':!/^\d+([.,]\d{1,2})?$/.test(amount)||Number(amount.replace(',','.'))<=0?'Saisissez un montant en MAD, par exemple 2000 ou 2000,50.':'';
        if(problem){alert.hidden=false;alert.textContent=problem;return;}
        busy=true;lock();
        try{saved=await data.advance({uuid,user_id:field('user_id').value,amount,edition_id:field('edition_id').value,note:field('note').value});busy=false;notify?.('Avance enregistrée. Elle comptera après la confirmation de '+saved.record.name+'.');await close(true);}
        catch(error){busy=false;if(error.retry||error.uncertain)uncertain=true;alert.hidden=false;alert.textContent=error.message||'Enregistrement impossible.';lock();}
      }
      form.addEventListener('submit',event=>{event.preventDefault();void submit();});
      form.addEventListener('change',event=>{if(event.target===field('user_id'))void loadTrips();});
      form.querySelector('[data-cash-dismiss]').addEventListener('click',()=>void close(false));
      // The shell's close button and Escape: keep an unsaved entry unless the user drops it.
      dialog.addEventListener('cancel',event=>{event.preventDefault();void close(false);},{signal:listeners.signal});
      dialog.addEventListener('click',event=>{if(event.target.closest('[data-action="close-modal"]')){event.preventDefault();event.stopImmediatePropagation();void close(false);}},{capture:true,signal:listeners.signal});
      dialog.addEventListener('close',()=>{if(!listeners.signal.aborted){listeners.abort();resolve(saved);}},{signal:listeners.signal});
      modal('Enregistrer une avance',form);lock();void loadTrips();
      (field('user_id').value?field('amount'):field('user_id')).focus({preventScroll:true});
    });
  }
  window.PrototypeCash={render,mount,advanceDialog,money,signed,day};
})();
