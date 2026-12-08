/* Applicable providers of one product: activities (#643) and destinations (#644). The classic rule lives on each provider
   (triplan_prestataire_applicability): every box is written at once, under that provider's lock and version. */
(() => {
  'use strict';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
  // body: the element to fill. load() reads the rows; save(row,checked) writes one box; allowed() is checked before each write.
  // exception: the hint of a provider applicable everywhere except this product.
  function open(body,{load,save,allowed=()=>true,exception,onChange=()=>{}}){
    const state={rows:[],query:'',pending:0,loading:true,changed:false,off:false,last:null},controller=new AbortController();
    body.innerHTML='<div class="product-providers-editor"><p class="field-hint">Chaque case est enregistrée immédiatement sur le prestataire. <span data-provider-count></span></p><label class="field"><span class="sr-only">Rechercher un prestataire</span><input type="search" data-provider-search placeholder="Rechercher un prestataire ou un type…"></label><div class="product-provider-list" data-provider-list role="group" aria-label="Prestataires"><div class="destination-editor-loading" role="status">Chargement des prestataires…</div></div><p class="product-provider-status" data-provider-status role="status" aria-live="polite"></p></div>';
    const list=body.querySelector('[data-provider-list]'),status=body.querySelector('[data-provider-status]');
    const find=input=>state.rows.find(row=>String(row.id)===input.dataset.providerId);
    function lock(off=state.off){state.off=off;list.querySelectorAll('[data-provider-id]').forEach(node=>{node.disabled=off||Boolean(find(node)?.busy);});}
    function paint(){
      // A box is disabled while it saves, which drops its focus: give it back unless the user moved on.
      const active=document.activeElement,focused=list.contains(active)?active.dataset.providerId:!active||active===document.body?state.last:null,query=fold(state.query);
      const rows=state.rows.filter(row=>fold(row.name+' '+row.group).includes(query)),groups=[...new Set(rows.map(row=>row.group))];
      list.innerHTML=groups.length?groups.map(group=>'<fieldset><legend>'+esc(group)+'</legend>'+rows.filter(row=>row.group===group).map(row=>'<label class="product-provider-row"><input class="crm-checkbox" type="checkbox" data-provider-id="'+Number(row.id)+'"'+(row.checked?' checked':'')+'><span><strong>'+esc(row.name)+'</strong><small>'+(row.active===false?'Inactif · ':'')+(row.mode==='all'?(row.checked?'Applicable partout':esc(exception)):'Sélection de produits')+'</small></span></label>').join('')+'</fieldset>').join(''):'<span class="destination-empty">Aucun prestataire trouvé.</span>';
      body.querySelector('[data-provider-count]').textContent=state.rows.filter(row=>row.checked).length+' applicable(s) sur '+state.rows.length+'.';
      lock();if(focused)list.querySelector('[data-provider-id="'+focused+'"]')?.focus();
    }
    async function toggle(input){
      const row=find(input);
      if(!row||row.busy||state.off||!allowed()){input.checked=Boolean(row?.checked);return;}
      const checked=input.checked;row.busy=true;state.pending++;state.last=String(row.id);status.setAttribute('role','status');status.textContent='Enregistrement…';lock();onChange();
      try{Object.assign(row,await save(row,checked));state.changed=true;status.textContent='Applicabilité enregistrée.';}
      catch(failure){status.setAttribute('role','alert');status.textContent=failure.message;}
      finally{row.busy=false;state.pending--;if(!controller.signal.aborted){paint();onChange();}}
    }
    body.addEventListener('change',event=>{if(event.target.matches('[data-provider-id]'))void toggle(event.target);},{signal:controller.signal});
    body.addEventListener('input',event=>{if(event.target.matches('[data-provider-search]')){state.query=event.target.value;if(!state.loading)paint();}},{signal:controller.signal});
    const ready=(async()=>{
      try{state.rows=await load();if(controller.signal.aborted)return;state.loading=false;paint();body.querySelector('[data-provider-search]')?.focus({preventScroll:true});}
      catch(failure){if(!controller.signal.aborted){status.setAttribute('role','alert');status.textContent=failure.message;list.replaceChildren();}}
      finally{state.loading=false;if(!controller.signal.aborted)onChange();}
    })();
    return {ready,busy:()=>state.loading||state.pending>0,changed:()=>state.changed,lock,destroy(){controller.abort();}};
  }
  window.TriplanNextProductProviders={open};
})();
