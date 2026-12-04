(() => {
  'use strict';
  let tableSequence=0;
  const normal = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr');
  const empty = () => ({mode:'all', targets:[], exclusions:[]});
  const clone = value => JSON.parse(JSON.stringify(value || empty()));
  const matches = (rules, target) => !rules || (rules.mode === 'all' ? !(rules.exclusions || []).includes(target) : (rules.targets || []).includes(target));
  function toggle(rules, target, checked) {
    const key = rules.mode === 'all' ? 'exclusions' : 'targets';
    rules[key] = (rules[key] || []).filter(id => id !== target);
    if (checked === (key === 'targets')) rules[key].push(target);
  }
  function scaffold(root) {
    root.classList.add('crm-applicability');
    for(const type of ['input','change'])root.addEventListener(type,event=>event.stopPropagation());
    root.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.type==='search')event.preventDefault();});
    root.innerHTML = '<div data-applicability-mode></div><nav class="crm-applicability-pipeline" aria-label="Filtres rapides d’applicabilité"></nav><div class="crm-applicability-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" placeholder="Rechercher…" aria-label="Rechercher dans l’applicabilité" data-applicability-search><button type="button" data-applicability-reload title="Actualiser la liste" aria-label="Actualiser la liste"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button></div><p class="crm-applicability-help" data-applicability-summary></p><div class="crm-applicability-list" data-applicability-list></div><p class="crm-applicability-feedback" role="status" aria-live="polite"></p>';
    return {list:root.querySelector('[data-applicability-list]'), search:root.querySelector('input'), mode:root.querySelector('[data-applicability-mode]'), pipeline:root.querySelector('.crm-applicability-pipeline'), summary:root.querySelector('[data-applicability-summary]'), status:root.querySelector('[role="status"]'), reload:root.querySelector('[data-applicability-reload]')};
  }
  function pipeline(ui, options, onSelect) {
    let selected=options[0].id;
    const controls=options.map(option=>{
      const button=document.createElement('button'),label=document.createElement('span'),count=document.createElement('span');
      button.type='button';button.dataset.applicabilityFilter=option.id;button.setAttribute('aria-pressed',String(option.id===selected));
      label.textContent=option.label;count.className='crm-applicability-pipeline__count';count.textContent='0';button.append(label,count);ui.pipeline.append(button);
      button.addEventListener('click',()=>{selected=option.id;onSelect();});
      return {option,button,count};
    });
    return rows=>{
      const searched=rows.filter(row=>normal(row.name+' '+row.group).includes(normal(ui.search.value)));
      controls.forEach(({option,button,count})=>{button.setAttribute('aria-pressed',String(option.id===selected));count.textContent=String(searched.filter(option.matches).length);});
      return searched.filter(options.find(option=>option.id===selected).matches);
    };
  }
  function listRows(ui, rows, checked, change, hint) {
    const focused = ui.list.contains(document.activeElement) ? document.activeElement.dataset.rowId : null;
    ui.list.replaceChildren();
    const filtered = rows.filter(row => normal(row.name+' '+row.group).includes(normal(ui.search.value)));
    const groups = [...new Set(filtered.map(row => row.group))];
    if (!groups.length) {const p=document.createElement('p');p.className='crm-applicability-empty';p.textContent='Aucun résultat. Changez de filtre ou modifiez la recherche.';ui.list.append(p);}
    groups.forEach(group => {
      const fieldset=document.createElement('fieldset'), legend=document.createElement('legend');
      legend.textContent=group;fieldset.append(legend);
      filtered.filter(row=>row.group===group).forEach(row => {
        const label=document.createElement('label'), input=document.createElement('input'), text=document.createElement('span'), title=document.createElement('strong'), detail=document.createElement('small');
        label.className='crm-applicability-row';input.dataset.rowId=String(row.id);input.type='checkbox';input.checked=checked(row);input.disabled=Boolean(row.busy||ui.list.closest('form[aria-busy="true"]'));title.textContent=row.name;detail.textContent=hint(row);text.append(title,detail);label.append(input,text);fieldset.append(label);
        input.addEventListener('change',()=>change(row,input.checked,input));
      });
      ui.list.append(fieldset);
    });
    if(focused) [...ui.list.querySelectorAll('input')].find(input=>input.dataset.rowId===focused)?.focus();
  }
  function provider(root, {value, request, onChange=()=>{}}) {
    const ui=scaffold(root); let rules=clone(value), rows=[], disposed=false, loading=false, loaded=false, table, headerObserver;
    const tableId='applicability-'+(++tableSequence), esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    ui.list.id=tableId+'-host';
    const tableShell=document.createElement('div'); tableShell.dataset.leadsWorkspace='';tableShell.className='crm-applicability-table crm-presta-table-block';
    const header=document.createElement('div');header.className='crm-presta-table-header';
    const top=document.createElement('div');top.className='crm-presta-table-configs';
    const controls=document.createElement('div');controls.className='crm-presta-table-controls';controls.id=tableId+'-controls';
    const bulk=document.createElement('div');bulk.dataset.workspaceBulkMenu='';bulk.hidden=true;
    ui.list.before(tableShell);tableShell.append(header,ui.list);header.append(top,bulk);top.append(ui.pipeline,controls);
    ui.search.closest('.crm-applicability-search').remove();ui.summary.remove();
    ui.reload.hidden=true;ui.status.after(ui.reload);
    ui.mode.innerHTML='<label class="crm-applicability-everywhere"><input type="checkbox" role="switch"><span><strong>Applicable partout</strong><small>Tous les produits, y compris les prochains.</small></span></label>';
    const all=ui.mode.querySelector('input');
    const filtered=pipeline(ui,[
      {id:'all',label:'Tout',matches:()=>true},
      {id:'destination',label:'Destinations',matches:row=>String(row.id).startsWith('destination:')},
      {id:'activity',label:'Activités',matches:row=>String(row.id).startsWith('activity:')},
      {id:'other',label:'Autre',matches:row=>!String(row.id).startsWith('destination:')&&!String(row.id).startsWith('activity:')}
    ],paint);
    function mountScroll(dt,element){
      if(dt._triplanChrome?.toolbar)controls.append(dt._triplanChrome.toolbar);
      headerObserver?.disconnect();
      const head=element?.querySelector('thead'),scroll=element?.closest('.dt-layout-cell');
      if(!head||!scroll)return;
      scroll.classList.add('crm-applicability-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Produits : applicabilité');
      const resize=()=>scroll.style.setProperty('--crm-applicability-head-height',head.getBoundingClientRect().height+'px');
      resize();if(window.ResizeObserver){headerObserver=new ResizeObserver(resize);headerObserver.observe(head);}
    }
    function paint(){
      all.checked=rules.mode==='all'&&!(rules.exclusions||[]).length;
      tableShell.hidden=all.checked;
      const known=new Set(rows.map(row=>row.id));
      const visible=rows.concat([...new Set([...(rules.targets||[]),...(rules.exclusions||[])])].filter(id=>!known.has(id)).map(id=>({id,name:'Produit indisponible · '+id,group:'Produits archivés'})));
      const data=filtered(visible).map(row=>({...row,applicable:matches(rules,row.id)?'Applicable':'Non applicable'}));
      if(all.checked){headerObserver?.disconnect();table?.destroy();table=null;return;}
      const apply=(ids,checked)=>{ids.forEach(id=>toggle(rules,String(id),checked));onChange();paint();};
      const config={key:tableId,tableId,mode:'local',container:tableShell,hostSelector:'#'+ui.list.id,columnDropdownContainer:tableShell,
        columnPrefsKey:'prestataireApplicabilityColsV2',localDataSort:true,rowIdPrefix:tableId+'-',data,fillContainer:true,toolbarControls:'search',toolbarHostSelector:'#'+controls.id,
        afterMount:mountScroll,
        bulkActions:[{label:'Définir comme applicable',icon:'fa-check',primary:'email',action:ids=>apply(ids,true)},{label:'Définir comme non applicable',icon:'fa-xmark',primary:'delete',action:ids=>apply(ids,false)}],
        columns:[{data:'name',name:'name',title:'Nom',reorderable:false,resizable:false,pinnable:false,toggleable:false,render:(value,mode)=>mode==='display'?esc(value):value},
          {data:'applicable',name:'applicable',title:'Applicable',fixedRight:true,reorderable:false,resizable:false,pinnable:false,toggleable:false,className:'crm-presta-fit-column',filterable:true,filterConfig:{type:'multi-select',options:[{value:'Applicable',label:'Applicable'},{value:'Non applicable',label:'Non applicable'}]},
            render:(value,mode,row)=>mode==='display'?`<button type="button" class="crm-applicability-switch ${matches(rules,row.id)?'is-on':''}" role="switch" aria-checked="${matches(rules,row.id)}" aria-label="Applicable : ${esc(row.name)}" data-applicability-toggle="${esc(row.id)}" data-admin-row-click-ignore="1"><span class="crm-applicability-switch__track" aria-hidden="true"></span><span>${esc(value)}</span></button>`:value}]};
      if(table)table.setData(data);else table=window.TriplanAdminDatatableFramework.mount(config);
    }
    ui.list.addEventListener('click',event=>{const button=event.target.closest('[data-applicability-toggle]');if(!button)return;const id=button.dataset.applicabilityToggle;toggle(rules,id,!matches(rules,id));onChange();paint();[...ui.list.querySelectorAll('[data-applicability-toggle]')].find(node=>node.dataset.applicabilityToggle===id)?.focus();});
    all.addEventListener('change',()=>{if(all.checked){rules.mode='all';rules.exclusions=[];}else{rules.targets=rows.filter(row=>matches(rules,row.id)).map(row=>row.id);rules.mode='selected';}onChange();paint();});
    ui.search.addEventListener('input',paint);
    async function load(){if(loading)return;loading=true;all.disabled=true;ui.reload.disabled=true;ui.status.setAttribute('role','status');ui.status.textContent='Chargement des produits…';try{const data=await request('triplan_prestataire_applicability',{operation:'catalog'});if(disposed)return;rows=data.rows||[];loaded=true;paint();ui.status.textContent='';ui.reload.hidden=true;}catch(error){if(!disposed){ui.status.textContent=error.message;ui.status.setAttribute('role','alert');ui.reload.hidden=false;}}finally{loading=false;all.disabled=!loaded;ui.reload.disabled=false;}}
    ui.reload.addEventListener('click',load);paint();void load();
    return {get:()=>clone(rules),set:value=>{rules=clone(value);paint();},destroy:()=>{disposed=true;headerObserver?.disconnect();table?.destroy();}};
  }
  function product(root, request) {
    const ui=scaffold(root);let rows=[],loading=false,pending=0;
    const target=root.dataset.productApplicability;
    ui.search.placeholder='Rechercher un prestataire ou un type…';
    const filtered=pipeline(ui,[
      {id:'all',label:'Tous',matches:()=>true},
      {id:'hebergement',label:'Hébergements',matches:row=>row.group==='Hébergement'},
      {id:'transport',label:'Transports',matches:row=>row.group==='Transport'},
      {id:'guide',label:'Guides',matches:row=>row.group==='Guides'}
    ],paint);
    function paint(){
      const visible=filtered(rows);
      ui.summary.textContent=visible.filter(row=>row.checked).length+' prestataire(s) applicable(s) · '+visible.length+' affiché(s)';
      listRows(ui,visible,row=>row.checked,async(row,checked,input)=>{
        const previous=row.checked;row.checked=checked;row.busy=true;input.disabled=true;pending++;ui.reload.disabled=true;ui.status.setAttribute('role','status');ui.status.textContent='Enregistrement…';
        try{Object.assign(row,await request('triplan_prestataire_applicability',{operation:'set',target,provider_id:row.id,checked:checked?'1':'0',version:row.version}));ui.status.textContent='Applicabilité enregistrée.';window.dispatchEvent(new CustomEvent('crm-applicability-changed'));}
        catch(error){row.checked=previous;ui.status.setAttribute('role','alert');ui.status.textContent=error.message;}
        finally{row.busy=false;pending--;ui.reload.disabled=pending>0;paint();}
      },row=>(row.active===false?'Inactif · ':'')+(row.mode==='all'?(row.checked?'Applicable partout':'Exception pour ce produit'):'Sélection de produits'));
    }
    ui.search.addEventListener('input',paint);
    async function load(){if(loading||pending)return;loading=true;ui.reload.disabled=true;ui.status.setAttribute('role','status');ui.status.textContent='Chargement des prestataires…';try{const data=await request('triplan_prestataire_applicability',{operation:'list',target});rows=data.rows||[];paint();ui.status.textContent='';}catch(error){ui.status.setAttribute('role','alert');ui.status.textContent=error.message;}finally{loading=false;ui.reload.disabled=false;}}
    ui.reload.addEventListener('click',load);void load();
    return {reload:load};
  }
  async function request(root, action, data){
    const body=new URLSearchParams({action,nonce:root.dataset.applicabilityNonce,...data});
    const response=await fetch(root.dataset.applicabilityUrl,{method:'POST',body});const result=await response.json();
    if(!response.ok||!result.success)throw new Error(result.data?.message||'Impossible d’enregistrer. Réessayez.');return result.data;
  }
  function init(){document.querySelectorAll('[data-product-applicability]').forEach(root=>{if(!root.dataset.applicabilityMounted){root.dataset.applicabilityMounted='1';product(root,(action,data)=>request(root,action,data));}});}
  window.TriplanApplicability={provider,product,matches};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
