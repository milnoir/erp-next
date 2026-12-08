/* CRM Next initialization UI. CreationService owns validation, side effects and durable receipts. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const titles={lead:t('Créer un lead'),contact:t('Créer un contact'),edition:t('Créer une édition'),destination:t('Créer une destination'),activity:t('Créer une activité'),provider:t('Créer un prestataire')};
  // A module loaded on demand (the task composer, #655) brings its own form, metadata and create request
  // and keeps this dialog's abandon, busy and same-key retry behaviour. load(signal, values) reads the
  // opening values; an optional submit label replaces « Créer ». A registered form replaces a built-in one of
  // the same kind (the contacts module's own contacts, #1117).
  const adapters={};
  const config=()=>window.TriplanNextConfig||{},node=(tag,className,text)=>{const item=document.createElement(tag);if(className)item.className=className;if(text!==undefined)item.textContent=text;return item;};
  const id=()=>window.crypto?.randomUUID?.()||'crm-create-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const format=value=>value?value.split('-').reverse().join('/'):'',clone=value=>JSON.parse(JSON.stringify(value));
  // A driver created from an edition's transport (#641): CreationService links it to the provider as Chauffeur.
  const driverOf=state=>state.kind==='contact'&&Number(state.values.driver_provider_id)>0,DRIVER_DENIED=t('Votre accès ne permet pas de créer un contact prestataire.');
  // « Dupliquer » from an activity record (#643): ObjectDuplication copies the saved activity, as the classic dialog.
  const duplicateOf=state=>state.kind==='activity'&&Number(state.values.duplicate_source)>0;
  const weekly=(start,end)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(end||'')||end<start)return [];const a=new Date(start+'T12:00:00Z'),b=new Date(end+'T12:00:00Z'),rows=[];if(!Number.isFinite(+a)||!Number.isFinite(+b)||(b-a)/86400000>3653)return [];for(;a<=b;a.setUTCDate(a.getUTCDate()+7))rows.push(a.toISOString().slice(0,10));return rows;};
  let active=null,dialog,form,body,errorBox,submit,closeButton,cancelButton,rich,sequence=0,settings={};
  const notice=(message,type='error')=>settings.notify?settings.notify(message,type):document.dispatchEvent(new CustomEvent('prototype:notice',{detail:message}));
  async function confirm(title,message){const fn=settings.confirm||window.CrmConfirm?.open;return fn?!!await fn({title,message,confirmLabel:t('Abandonner'),danger:true}):false;}
  async function request(type,operation,values={},signal){
    const cfg=config();let response,result;
    try{response=await fetch(cfg.ajaxUrl,{method:'POST',credentials:'same-origin',signal,body:new URLSearchParams({action:'triplan_next_creation',nonce:cfg.nonce||'',type,operation,...values})});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Object.assign(new Error(t('Réponse indisponible. Réessayez la même demande.')),{uncertain:operation==='create',cause:error});}
    if(!response.ok||result.success!==true)throw Object.assign(new Error(result.data?.message||t('La demande a échoué.')),{status:response.status,uncertain:result.data?.uncertain===true||(operation==='create'&&![400,403,404,422].includes(response.status))});
    return result.data;
  }
  function button(label,className,handler){const item=node('button',className||'button',label);item.type='button';item.addEventListener('click',handler);return item;}
  function iconButton(label,icon,handler){const item=button('','icon-button',handler);item.setAttribute('aria-label',label);item.title=label;const iconNode=node('i','fa-solid '+icon);iconNode.setAttribute('aria-hidden','true');item.append(iconNode);return item;}
  function field(host,label,name,{type='text',required=false,options,value,wide=false,...attrs}={}){
    const wrap=node('label','field'+(wide?' create-wide':''));wrap.append(node('span','',label+(required?' *':'')));const input=node(options?'select':'input');input.name=name;input.setAttribute('aria-label',label);if(!options)input.type=type;
    for(const [key,val]of Object.entries(attrs))input.setAttribute(key,val);
    if(options)for(const option of options){const item=node('option','',option.label);item.value=option.value;input.append(item);}
    input.value=value??active.values[name]??'';input.required=required;wrap.append(input);host.append(wrap);
    const owner=active;input.addEventListener('change',()=>{owner.values[name]=input.value;owner.dirty=true;});input.addEventListener('input',()=>{owner.values[name]=input.value;owner.dirty=true;});return input;
  }
  function disposable(fn){active.cleanup.push(fn);}
  function teardown(){sequence++;if(!active)return;active.abort?.abort();active.cleanup.splice(0).forEach(fn=>fn());window.PrototypeControls?.release(body);}
  function setError(message){errorBox.textContent=message||'';errorBox.hidden=!message;}
  function setBusy(busy){
    if(!active)return;active.busy=busy;form.setAttribute('aria-busy',String(busy));body.inert=busy||active.uncertain;
    closeButton.disabled=busy;cancelButton.disabled=busy;submit.disabled=busy||active.loading||!active.metadata;submit.textContent=busy?t('Enregistrement…'):active.uncertain?t('Réessayer la confirmation'):adapters[active.kind]?.submit||(duplicateOf(active)?t('Dupliquer'):t('Créer'));
  }
  function initialize(){
    if(dialog)return;dialog=node('dialog','next-create-dialog');dialog.setAttribute('aria-labelledby','next-create-title');
    form=node('form','next-create-form');form.noValidate=true;const header=node('header','next-create-header');header.append(node('h2','',''));header.firstChild.id='next-create-title';closeButton=iconButton(t('Fermer'),'fa-xmark',()=>void close());header.append(closeButton);
    body=node('div','next-create-body');errorBox=node('p','next-create-error');errorBox.setAttribute('role','alert');errorBox.hidden=true;
    const footer=node('footer','next-create-footer');cancelButton=button(t('Annuler'),'button',()=>void close());submit=node('button','button primary',t('Créer'));submit.type='submit';footer.append(cancelButton,submit);form.append(header,body,errorBox,footer);dialog.append(form);document.body.append(dialog);
    form.addEventListener('submit',event=>{event.preventDefault();void save();});
    dialog.addEventListener('cancel',event=>{event.preventDefault();void close();});
    // Escape with a rich-text window open (TinyMCE) closes that window only: the key never reaches the dialog's close request.
    dialog.addEventListener('keydown',event=>{
      const open=event.key==='Escape'&&[...dialog.querySelectorAll(':scope>.mce-window')].at(-1);if(!open)return;
      event.preventDefault();if(!open.contains(event.target)){event.stopPropagation();open.querySelector('.mce-close')?.click();}
    },true);
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();});
    // A description editor (#655) opens its link window on <body>, which the modal dialog makes inert: keep it in the dialog.
    rich=new MutationObserver(records=>{if(!dialog?.open)return;for(const record of records)for(const added of record.addedNodes)if(added.nodeType===1&&(added.classList.contains('mce-container')||added.id==='mce-modal-block')){const focused=added.contains(document.activeElement)?document.activeElement:null;dialog.append(added);focused?.focus();}});
    rich.observe(document.body,{childList:true});
    dialog.addEventListener('close',()=>{if(active&&!dialog.open&&!active.busy)finish(null);});
  }
  function defaults(kind,input={}){
    const base={lead:{kind:'group_trip',mode:'single',status:'new',travelers:[{contact_id:''}],_contacts:[]},contact:{first_name:'',last_name:'',email:'',gender:'',country_code:'+212',phone:'',birthday:'',contact_types:['particulier']},edition:{kind:'group_trip',mode:'single',destination:'',date:'',start_date:'',end_date:'',dates:[],places:'0',price:'',place:'',lead:''},destination:{title:''},activity:{title:''},provider:{name:'',type:'',city:''}}[kind];
    const result={...(adapters[kind]?adapters[kind].defaults():base),...clone(input)};if(kind==='activity'&&Number(result.duplicate_source)>0&&!result.title)result.title=String(result.source_title||'')+' (copie)';if(kind==='lead'){const map={groupTrip:'group_trip',activities:'activity',products:'product',youVIP:'youvip',teamBuilding:'team_building'};result.kind=map[result.kind]||result.kind;if(input.contact_id)result.travelers=[{contact_id:input.contact_id}];if(result.mode==='multi'&&result.travelers.length<2)result.travelers.push({contact_id:''});}return result;
  }
  function createState(kind,options,parent){return {kind,options,parent,values:defaults(kind,options.defaults),metadata:null,cleanup:[],requestId:id(),dirty:false,busy:false,loading:false,uncertain:false,payload:null,resolve:null};}
  async function open(kind,options={}){
    if(!titles[kind]&&!adapters[kind])throw new Error(t('Type de création indisponible.'));
    while(active)if(!await close())return null;initialize();active=createState(kind,options,null);active.returnFocus=options.returnFocus||document.activeElement;
    const promise=new Promise(resolve=>{active.resolve=resolve;});await show();return promise;
  }
  async function show(){
    initialize();teardown();const state=active,ticket=sequence;dialog.querySelector('h2').textContent=driverOf(state)?t('Créer un chauffeur'):duplicateOf(state)?t('Dupliquer l’activité'):adapters[state.kind]?.title||titles[state.kind];body.replaceChildren();setError('');
    if(!dialog.open)dialog.showModal();state.loading=true;setBusy(false);const loading=node('div','next-create-loading',t('Chargement…'));loading.setAttribute('role','status');body.append(loading);
    if(!state.metadata){state.abort=new AbortController();try{state.metadata=adapters[state.kind]?await adapters[state.kind].load(state.abort.signal,state.values):await request(state.kind,'config',{},state.abort.signal);}catch(error){if(state!==active||ticket!==sequence||error.name==='AbortError')return;state.loading=false;body.replaceChildren(button(t('Réessayer'),'button',()=>void show()));setError(error.message);setBusy(false);return;}}
    if(state!==active||ticket!==sequence)return;state.loading=false;render();
    body.querySelector('input:not([type="hidden"]):not(.date-native),select,button')?.focus({preventScroll:true});
    window.PrototypeMotion?.animate(dialog,[{opacity:.6,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],{duration:180});
  }
  function render(keepMode=false){
    teardown();const state=active,mode=keepMode?state.modeGroup:null;
    for(const child of [...body.children])if(child!==mode)child.remove();if(!mode)state.modeGroup=null;setError('');
    if(adapters[state.kind])adapters[state.kind].render({state,body,dialog,node,button,iconButton,disposable,setError,field:(...args)=>field(...args),render:()=>{if(active===state&&!state.busy)render();}});
    else if(state.kind==='lead')lead();else if(state.kind==='contact')contact();else if(state.kind==='edition')edition();else if(state.kind==='provider')provider();
    else if(duplicateOf(state)){body.append(node('p','next-create-lookup-state',t('À partir de : {title}',{title:state.values.source_title})),node('p','next-create-lookup-state',t('Les informations enregistrées et le statut sont conservés. La fiche originale reste inchangée.')));field(body,t('Nouveau titre'),'title',{required:true,maxlength:200,wide:true});}
    else field(body,t('Titre'),'title',{required:true,maxlength:200,wide:true});
    window.PrototypeControls?.enhance(body);setBusy(false);
  }
  function choiceRow(host,label,name,items,multiple=false){
    const group=node('fieldset','next-create-choices');group.append(node('legend','',label));const state=active;
    for(const item of items){const wrap=node('label','next-create-choice'),input=node('input');input.type=multiple?'checkbox':'radio';input.name=name;input.value=item.value;input.checked=multiple?state.values[name].includes(item.value):state.values[name]===item.value;wrap.append(input,node('span','',item.label));group.append(wrap);
      input.addEventListener('change',()=>{state.dirty=true;state.values[name]=multiple?[...group.querySelectorAll('input:checked')].map(x=>x.value):input.value;});}
    host.append(group);return group;
  }
  function modeRow(label,items){
    const state=active,segments=window.TriplanSegments;
    if(!state.modeGroup){const template=document.createElement('template');template.innerHTML=segments.html(label,items,state.values.mode,{name:'mode',className:'next-create-mode'});state.modeGroup=template.content.firstElementChild;
      state.modeGroup.addEventListener('segmentchange',event=>{if(active!==state)return;state.values.mode=event.detail.value;state.dirty=true;if(state.kind==='lead'&&state.values.mode==='multi'&&state.values.travelers.length<2)state.values.travelers.push({contact_id:''});render(true);});}
    const group=state.modeGroup;if(group.parentNode!==body)body.append(group);segments.sync(group,state.values.mode);disposable(segments.mount(group));
  }
  function contact(){
    const state=active,values=state.values,driver=driverOf(state);
    if(driver){values.contact_types=['prestataire'];body.append(node('p','next-create-lookup-state',t('Contact prestataire, lié au transporteur avec le rôle Chauffeur.')));if(!state.metadata.contactTypes.some(row=>row.value==='prestataire'))setError(DRIVER_DENIED);}
    else{values.contact_types=values.contact_types.filter(value=>state.metadata.contactTypes.some(row=>row.value===value));if(!values.contact_types.length&&state.metadata.contactTypes.length)values.contact_types=[state.metadata.contactTypes[0].value];
      choiceRow(body,t('Type de contact'),'contact_types',state.metadata.contactTypes,true);}
    const grid=node('div','field-grid');body.append(grid);
    field(grid,t('Prénom'),'first_name',{required:true,maxlength:200,autocomplete:'given-name'});field(grid,t('Nom'),'last_name',{required:true,maxlength:200,autocomplete:'family-name'});field(grid,'E-mail','email',{type:'email',required:true,maxlength:200,autocomplete:'email',wide:true});
    field(grid,t('Indicatif'),'country_code',{options:(config().phoneCountries||[]).map(row=>({value:row.code,label:row.label||row.country+' ('+row.code+')'}))});field(grid,t('Téléphone'),'phone',{type:'tel',required:driver,autocomplete:'tel-national',maxlength:30,placeholder:'0612345678'});
    field(grid,t('Genre'),'gender',{options:[{value:'',label:t('Non renseigné')},{value:'M',label:t('Homme')},{value:'F',label:t('Femme')}]});field(grid,t('Date de naissance'),'birthday',{type:'date'});
  }
  // « Créer un prestataire » (#645): the classic required fields; the record then completes the dossier.
  function provider(){
    const metadata=active.metadata,grid=node('div','field-grid');body.append(grid);
    field(grid,t('Nom'),'name',{required:true,maxlength:200,wide:true});
    field(grid,t('Type'),'type',{required:true,options:[{value:'',label:t('Choisir un type')},...(metadata.providerTypes||[])]});
    const city=field(grid,t('Lieu'),'city',{maxlength:150,autocomplete:'off'}),list=node('datalist');list.id='next-create-places-'+id();
    for(const place of metadata.places||[]){const option=node('option');option.value=place;list.append(option);}
    city.setAttribute('list',list.id);grid.append(list);
  }
  function lookup(host,label,kind,chosen,onSelect){
    const state=active,scope=node('div','next-create-lookup'),selected=node('div','next-create-selected'),searchWrap=node('label','search'),search=node('input'),panel=node('div','next-create-results'),results=node('div','contact-link-results'),status=node('p','next-create-lookup-state'),more=button(t('Afficher plus'),'text-button',()=>void load(true));
    let controller,page=0,timer,ticket=0,disposed=false,rows=[],loadedQuery=null;
    search.type='search';search.autocomplete='off';search.placeholder=kind==='contact'?t('Nom, téléphone ou email…'):t('Rechercher une destination…');search.setAttribute('aria-label',t('Rechercher : {label}',{label}));search.setAttribute('aria-controls',panel.id='create-results-'+id());search.setAttribute('aria-expanded','false');
    const icon=node('i','fa-solid fa-magnifying-glass');icon.setAttribute('aria-hidden','true');searchWrap.append(icon,search);status.setAttribute('role','status');panel.append(status,results,more);scope.append(selected,searchWrap,panel);host.append(scope);panel.hidden=true;more.hidden=true;
    const detail=row=>{const identity=row.identity||{};return [identity.email,[identity.country_code,identity.phone].filter(Boolean).join(' ')].filter(Boolean).join(' · ');};
    const identity=row=>{const text=node('span');text.append(node('strong','',row.label));const secondary=detail(row);if(secondary)text.append(node('small','',secondary));return text;};
    const cancel=()=>{if(panel.getAttribute('aria-busy')==='true')loadedQuery=null;ticket++;controller?.abort();clearTimeout(timer);panel.removeAttribute('aria-busy');};
    const collapse=()=>{cancel();panel.hidden=true;search.setAttribute('aria-expanded','false');};
    function showSelection(){selected.replaceChildren();selected.hidden=!chosen;searchWrap.hidden=!!chosen;if(chosen)selected.append(identity(chosen),iconButton(t('Changer : {label}',{label}),'fa-xmark',()=>{choose(null);search.focus();}));}
    function choose(row){collapse();chosen=row;search.value='';rows=[];loadedQuery=null;page=0;showSelection();onSelect(row);if(row)selected.querySelector('button')?.focus({preventScroll:true});}
    function showResults(){results.replaceChildren();for(const row of rows){const option=button('','contact-link-option',()=>choose(row));option.dataset.lookupId=String(row.id);option.append(identity(row));results.append(option);}}
    async function load(append=false){
      const focusNext=append&&document.activeElement===more,previousCount=rows.length;if(focusNext)search.focus();
      cancel();if(disposed||chosen)return;const query=search.value.trim(),current=ticket,nextPage=append?page+1:1;panel.hidden=false;search.setAttribute('aria-expanded','true');more.hidden=true;
      if(!append){rows=[];results.replaceChildren();page=0;}if(kind==='contact'&&query.length<2){status.textContent=t('Saisissez au moins 2 caractères.');return;}
      controller=new AbortController();panel.setAttribute('aria-busy','true');status.textContent=t('Recherche…');
      try{const result=await request(state.kind,'lookup',{kind,search:query,page:nextPage},controller.signal);if(disposed||current!==ticket||active!==state)return;rows=append?[...rows,...result.items.filter(row=>!rows.some(old=>String(old.id)===String(row.id)))]:result.items;page=nextPage;loadedQuery=query;showResults();more.hidden=!result.more;status.textContent=rows.length?'':t('Aucun résultat.');if(focusNext&&document.activeElement===search)results.children[previousCount]?.focus({preventScroll:true});}
      catch(error){if(disposed||current!==ticket||active!==state||error.name==='AbortError')return;status.replaceChildren(node('span','',error.message),button(t('Réessayer'),'text-button',()=>{search.focus();void load(append);}));}
      finally{if(current===ticket)panel.removeAttribute('aria-busy');}
    }
    search.addEventListener('focus',()=>{if(panel.hidden){if(loadedQuery===search.value.trim()&&rows.length){panel.hidden=false;search.setAttribute('aria-expanded','true');}else void load();}});
    search.addEventListener('input',()=>{cancel();rows=[];results.replaceChildren();more.hidden=true;status.textContent='';loadedQuery=null;timer=setTimeout(()=>void load(),250);});
    scope.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){event.preventDefault();event.stopPropagation();search.focus();collapse();return;}
      if(event.target===search&&event.key==='Enter'){event.preventDefault();void load();return;}
      if(['ArrowDown','ArrowUp'].includes(event.key)){const options=[...results.querySelectorAll('button')];if(!options.length)return;event.preventDefault();const index=options.indexOf(event.target),next=event.key==='ArrowDown'?index+1:index-1;if(next<0)search.focus();else options[Math.min(next,options.length-1)]?.focus();}});
    // Keep the inline results in place through pointerdown/focusout. Hiding them
    // before the click is targeted can move Close or Cancel. Capture the click
    // afterward so outside controls measure their anchors after recentering.
    const outside=event=>{if(!event.composedPath().includes(scope))collapse();};dialog.addEventListener('click',outside,true);
    showSelection();disposable(()=>{disposed=true;cancel();dialog.removeEventListener('click',outside,true);});return scope;
  }
  function lead(){
    const state=active,values=state.values,kinds=state.metadata.kinds;if(!kinds.some(row=>row.value===values.kind))values.kind=kinds[0]?.value||'';const selected=kinds.find(row=>row.value===values.kind),grid=node('div','field-grid');
    if(selected?.multi)modeRow(t('Voyageurs'),[['single',t('Un voyageur')],['multi',t('Plusieurs voyageurs')]]);body.append(grid);
    const pipeline=field(grid,t('Pipeline'),'kind',{options:kinds});pipeline.addEventListener('change',()=>{values.status='new';if(!kinds.find(row=>row.value===values.kind)?.multi)values.mode='single';render();});
    const statuses=selected?.statuses||[];if(!statuses.some(row=>row.value===values.status))values.status=statuses[0]?.value||'';field(grid,t('Statut initial'),'status',{options:statuses});
    const people=values.mode==='multi'?values.travelers:values.travelers.slice(0,1);people.forEach((person,index)=>{
      const row=node('section','next-create-person'),header=node('div','next-create-person-header');header.append(node('h3','',people.length>1?t('Voyageur {number}',{number:index+1}):t('Contact')));
      if(people.length>2)header.append(iconButton(t('Retirer ce voyageur'),'fa-xmark',()=>{values.travelers.splice(index,1);values._contacts.splice(index,1);state.dirty=true;render();}));row.append(header);body.append(row);
      const chosen=values._contacts[index]||(person.contact_id?{id:Number(person.contact_id),label:t('Contact #{id}',{id:person.contact_id})}:null);
      lookup(row,t('Contact du voyageur {number}',{number:index+1}),'contact',chosen,item=>{person.contact_id=item?.id||'';values._contacts[index]=item;state.dirty=true;});
      if(state.metadata.canCreateContact)row.append(button(t('Nouveau contact'),'text-button',()=>void childContact(index)));
    });
    if(values.mode==='multi'&&people.length<35)body.append(button(t('Ajouter un voyageur'),'button',()=>{values.travelers.push({contact_id:''});state.dirty=true;render();}));
  }
  async function childContact(index){
    const parent=active;teardown();active=createState('contact',{},parent);active.resolve=result=>{if(result){parent.values.travelers[index].contact_id=result.id;parent.values._contacts[index]=result.contact||{id:result.id,label:t('Contact #{id}',{id:result.id})};parent.dirty=true;}};await show();
  }
  function range(host,onChange){
    const state=active,values=state.values,wrap=node('div','field create-wide'),label=node('span','',t('Période *')),trigger=button('','date-trigger',()=>{picker.isShowing?picker.hide():picker.show();});trigger.setAttribute('aria-label',t('Période'));trigger.setAttribute('aria-haspopup','dialog');wrap.append(label,trigger);host.append(wrap);
    const update=()=>{trigger.textContent=values.start_date&&values.end_date?format(values.start_date)+' – '+format(values.end_date):t('Choisir une période');const icon=node('i','fa-solid fa-calendar-days');icon.setAttribute('aria-hidden','true');trigger.append(icon);};update();
    const $=window.jQuery;$(trigger).daterangepicker({parentEl:dialog,showDropdowns:true,autoApply:false,autoUpdateInput:false,startDate:values.start_date||state.calendar?.first_date||window.moment(),endDate:values.end_date||values.start_date||state.calendar?.first_date||window.moment(),locale:{format:'YYYY-MM-DD',firstDay:1,applyLabel:t('Appliquer'),cancelLabel:t('Annuler'),daysOfWeek:[t('Di',null,'jour'),t('Lu',null,'jour'),t('Ma',null,'jour'),t('Me',null,'jour'),t('Je',null,'jour'),t('Ve',null,'jour'),t('Sa',null,'jour')],monthNames:[t('Janvier'),t('Février'),t('Mars'),t('Avril'),t('Mai'),t('Juin'),t('Juillet'),t('Août'),t('Septembre'),t('Octobre'),t('Novembre'),t('Décembre')]}});
    const picker=$(trigger).data('daterangepicker');$(trigger).off('click.daterangepicker focus.daterangepicker keydown.daterangepicker keyup.daterangepicker');
    const decorate=()=>{window.PrototypeCalendar?.decorate(picker);const panel=picker.container[0],rect=trigger.getBoundingClientRect();panel.setAttribute('role','dialog');panel.setAttribute('aria-label',t('Période'));panel.querySelectorAll('td.available').forEach(cell=>{cell.tabIndex=0;cell.setAttribute('role','button');});Object.assign(panel.style,{position:'fixed',left:Math.max(8,Math.min(rect.left,innerWidth-panel.offsetWidth-8))+'px',top:Math.max(8,Math.min(rect.bottom+4,innerHeight-panel.offsetHeight-8))+'px'});trigger.setAttribute('aria-expanded',String(picker.isShowing));};
    $(trigger).on('show.daterangepicker showCalendar.daterangepicker',decorate).on('hide.daterangepicker',()=>trigger.setAttribute('aria-expanded','false')).on('apply.daterangepicker',()=>{values.start_date=picker.startDate.format('YYYY-MM-DD');values.end_date=picker.endDate.format('YYYY-MM-DD');state.dirty=true;update();onChange();trigger.focus();});
    picker.container.on('keydown.nextcreate',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();picker.hide();trigger.focus();}
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&event.target.matches('td.available')){event.preventDefault();const cells=[...picker.container[0].querySelectorAll('td.available')],step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];cells[cells.indexOf(event.target)+step]?.focus();}
      if(['Enter',' '].includes(event.key)&&event.target.matches('td.available,th.prev,th.next')){event.preventDefault();$(event.target).trigger('mousedown').trigger('click');if(picker.isShowing)decorate();}
    });disposable(()=>{$(trigger).off();picker.remove();});
  }
  function edition(){
    const state=active,values=state.values;
    // Private YouVIP and Business trips (#512) use a free place and their own dates; a trip created from a request keeps its type.
    if(!values.lead){const kinds=choiceRow(body,t('Type de voyage'),'kind',[{value:'group_trip',label:t('Voyage en groupe')},{value:'youvip',label:'YouVIP'},{value:'business',label:t('Business')}]);body.prepend(kinds);kinds.addEventListener('change',()=>{if(active===state)render();});}
    if(privateKinds[values.kind]){privateTrip();return;}
    const group=node('div','field create-wide');modeRow(t('Départs'),[['single',t('Un départ')],['multi',t('Plusieurs départs')]]);group.append(node('span','',t('Destination *')));body.append(group);
    lookup(group,t('Destination'),'destination',values.destination?{id:values.destination,label:values.destinationLabel||t('Destination #{id}',{id:values.destination})}:null,item=>{values.destination=item?.id||'';values.destinationLabel=item?.label||'';state.calendar=null;state.dirty=true;values.dates=[];void loadCalendar();});
    const grid=node('div','field-grid'),calendarStatus=node('p','next-create-lookup-state'),preview=node('div','next-create-dates');calendarStatus.setAttribute('role','status');body.append(grid,calendarStatus,preview);
    const updatePreview=reset=>{preview.replaceChildren();if(values.mode!=='multi')return;const dates=weekly(values.start_date,values.end_date),existing=new Set(state.calendar?.existing_dates||[]);if(reset)values.dates=dates.filter(date=>!existing.has(date));else values.dates=values.dates.filter(date=>dates.includes(date)&&!existing.has(date));if(!dates.length)return;
      const details=node('details'),summary=node('summary'),list=node('div','next-create-dates-list');details.append(summary,list);preview.append(details);const update=()=>summary.textContent=t('{count} édition(s) à créer · {existing} existante(s)',{count:values.dates.length,existing:dates.filter(date=>existing.has(date)).length});update();
      for(const date of dates){const label=node('label','next-create-choice'),input=node('input');input.type='checkbox';input.value=date;input.disabled=existing.has(date);input.checked=values.dates.includes(date);label.append(input,node('span','',input.disabled?t('{date} · existe déjà',{date:format(date)}):format(date)));list.append(label);input.addEventListener('change',()=>{values.dates=[...list.querySelectorAll('input:checked:not(:disabled)')].map(item=>item.value);state.dirty=true;update();});}
    };
    if(values.mode==='multi')range(grid,()=>updatePreview(true));else field(grid,t('Date de départ'),'date',{type:'date',required:true,wide:true});
    field(grid,t('Objectif'),'places',{type:'number',required:true,min:0,max:100000,step:1});field(grid,t('Prix ({currency})',{currency:window.CrmNextI18n.currency}),'price',{type:'number',required:true,min:0,step:'.01'});
    async function loadCalendar(){const destination=values.destination,ticket=++state.calendarTicket;state.calendar=null;calendarStatus.replaceChildren();if(!destination)return;calendarStatus.textContent=t('Chargement des départs existants…');const controller=new AbortController();disposable(()=>controller.abort());
      try{const result=await request('edition','lookup',{kind:'calendar',parent:destination},controller.signal);if(active!==state||ticket!==state.calendarTicket||String(values.destination)!==String(destination))return;state.calendar=result;calendarStatus.textContent='';updatePreview(true);}catch(error){if(active!==state||ticket!==state.calendarTicket||error.name==='AbortError')return;calendarStatus.replaceChildren(node('span','',error.message),button(t('Réessayer'),'text-button',()=>void loadCalendar()));}}
    state.calendarTicket??=0;if(!state.calendar)void loadCalendar();else updatePreview(false);
  }
  const privateKinds={youvip:{label:'YouVIP',placeholder:t('Ex. Merzouga – famille Alami')},business:{label:t('Business'),placeholder:t('Ex. Marrakech – séminaire Atlas Conseil')}};
  function privateTrip(){
    const values=active.values,grid=node('div','field-grid'),type=privateKinds[values.kind];
    if(values.lead)body.append(node('p','next-create-lookup-state',t('Voyage {type} lié à la demande n° {id}.',{type:type.label,id:values.lead})));
    body.append(grid);field(grid,t('Lieu'),'place',{required:true,maxlength:120,wide:true,placeholder:type.placeholder});
    field(grid,t('Date de début'),'date',{type:'date',required:true});field(grid,t('Date de fin'),'end_date',{type:'date',required:true});
    field(grid,t('Nombre de personnes'),'places',{type:'number',required:true,min:0,max:1000,step:1});
  }
  function payload(){
    const state=active,v=state.values;
    if(adapters[state.kind])return adapters[state.kind].payload(state);
    if(state.kind==='destination')return {title:v.title};
    if(state.kind==='provider')return {name:v.name.trim(),type:v.type,city:v.city.replace(/\s+/g,' ').trim()};
    if(state.kind==='activity'){if(!duplicateOf(state))return {title:v.title};if(v.title.trim()===String(v.source_title||'').trim())throw new Error(t('Le nouveau titre doit être différent de l’original.'));return {duplicate_source:Number(v.duplicate_source),title:v.title};}
    if(state.kind==='contact'){if(!v.contact_types.length)throw new Error(t('Choisissez un type de contact.'));if(v.phone&&!/^[0-9]{9,10}$/.test(v.phone.replace(/[\s()-]+/g,'')))throw new Error(t('Saisissez un numéro de 9 à 10 chiffres, sans indicatif.'));const contact=Object.fromEntries(['first_name','last_name','email','gender','country_code','phone','birthday','contact_types'].map(key=>[key,v[key]]));
      if(driverOf(state)){if(!state.metadata.contactTypes.some(row=>row.value==='prestataire'))throw new Error(DRIVER_DENIED);if(!v.phone)throw new Error(t('Le téléphone du chauffeur est obligatoire.'));Object.assign(contact,{contact_types:['prestataire'],driver_provider_id:Number(v.driver_provider_id)});}
      return contact;}
    if(state.kind==='lead'){const travelers=(v.mode==='multi'?v.travelers:v.travelers.slice(0,1)).map(row=>({contact_id:Number(row.contact_id)}));if(travelers.some(row=>!row.contact_id)||new Set(travelers.map(row=>row.contact_id)).size!==travelers.length)throw new Error(t('Choisissez un contact différent pour chaque voyageur.'));return {kind:v.kind,mode:v.mode,status:v.status,travelers};}
    if(privateKinds[v.kind]){if(v.date&&v.end_date&&v.end_date<v.date)throw new Error(t('La date de fin doit suivre la date de début.'));return {kind:v.kind,place:v.place,date:v.date,end_date:v.end_date,places:v.places,...(v.lead?{lead:Number(v.lead)}:{})};}
    if(!v.destination)throw new Error(t('Choisissez une destination.'));if(!state.calendar)throw new Error(t('Attendez le chargement des départs existants.'));if(v.mode==='multi'&&!v.dates.length)throw new Error(t('Sélectionnez au moins une nouvelle édition.'));return {destination:Number(v.destination),mode:v.mode,places:v.places,price:v.price,...(v.mode==='multi'?{start_date:v.start_date,end_date:v.end_date,dates:v.dates}:{date:v.date})};
  }
  // The date picker and the choice lists hide the native control they replace, where the browser cannot show its message.
  // When no rendered field carries it, the dialog names the first invalid field and focuses the control standing for it.
  function unreported(){
    const rendered=item=>item.getClientRects().length>0,invalid=[...form.elements].filter(item=>item.willValidate&&!item.validity.valid),first=invalid[0];
    if(!first||invalid.some(rendered))return;
    const label=first.getAttribute('aria-label')||first.labels?.[0]?.childNodes[0]?.textContent.replace(/\s*\*$/,'').trim()||first.name;
    setError(first.validity.valueMissing?t('Complétez « {label} ».',{label}):t('Corrigez « {label} ».',{label}));
    [...(first.closest('label,.field')||first.parentElement).querySelectorAll('button,input,select,textarea')].find(item=>item!==first&&!item.disabled&&rendered(item))?.focus();
  }
  async function save(){
    const state=active;if(!state||state.busy||state.loading)return;setError('');
    if(!state.uncertain){if(!form.reportValidity()){unreported();return;}try{state.payload=clone(payload());}catch(error){setError(error.message);return;}}
    setBusy(true);
    try{const result=adapters[state.kind]?await adapters[state.kind].create(clone(state.payload),state.requestId):await request(state.kind,'create',{payload:JSON.stringify(state.payload),request_id:state.requestId});if(!Number.isSafeInteger(Number(result?.id))||Number(result.id)<1)throw Object.assign(new Error(t('Création non confirmée. Réessayez la confirmation.')),{uncertain:true});
      state.busy=false;state.uncertain=false;finish(result);
    }catch(error){if(active!==state)return;state.uncertain=error.uncertain===true;if(!state.uncertain){state.requestId=id();state.payload=null;}setError(error.message);setBusy(false);}
  }
  function finish(result){
    const state=active;if(!state)return;teardown();active=null;
    if(state.parent){state.resolve?.(result);active=state.parent;void show();return;}
    if(dialog.open)dialog.close();state.returnFocus?.isConnected&&state.returnFocus.focus({preventScroll:true});
    if(!result){state.resolve(null);return;}
    notice(result.message||t('Fiche créée.'),'success');
    Promise.resolve().then(()=>state.options.onCreated?.(result)).then(()=>state.resolve(result)).catch(error=>{notice(t('Fiche créée. {reason}',{reason:error.message||t('L’ouverture a échoué.')}));state.resolve({...result,followupError:error.message||t('Action suivante non confirmée.')});});
  }
  async function close(){
    if(!active)return true;if(active.busy)return false;
    if((active.dirty||active.uncertain)&&!await confirm(active.uncertain?t('Fermer la demande non confirmée ?'):t('Abandonner cette création ?'),active.uncertain?t('Une fiche peut déjà exister. Vérifiez le CRM avant une nouvelle création.'):t('Les champs saisis ne seront pas conservés.')))return false;
    finish(null);return true;
  }
  const unload=event=>{if(active&&(active.dirty||active.busy||active.uncertain)){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',unload);
  window.CrmCreate={open,close,configure:options=>{settings={...settings,...options};},register:(kind,adapter)=>{adapters[kind]=adapter;},hasPending:()=>!!active?.busy,hasDraft:()=>!!active&&(active.dirty||active.uncertain),isOpen:()=>!!active,weekly,destroy(){if(active){teardown();active.resolve?.(null);active=null;}rich?.disconnect();rich=null;dialog?.remove();dialog=null;window.removeEventListener('beforeunload',unload);}};
})();
