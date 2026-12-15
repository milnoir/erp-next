/* CRM Next initialization UI. The application's creation request owns validation, side effects and durable receipts. */
(() => {
  'use strict';
  const {t,tn}=window.CrmNextI18n;
  // Record types (#1187, docs/crm-next-core.md « Record types »): every creation form is registered with
  // register(kind, form), by the application (Triplan: record-types.js) or a module (the task composer #655, the
  // contacts module's contacts #1117). Every key is optional: title and submit (a text, or a function of the state),
  // defaults(input) and prepare(values, input) for the opening values, load(signal, values) for the form's metadata,
  // render(context), payload(state) and create(payload, requestKey). Without them a form asks a « Titre » and sends it
  // through the creation request below, whose action the application names with configure({action}) (Triplan:
  // record-types.js); without one, such a form shows a refusal and sends nothing (#1296). Every form keeps this
  // dialog's abandon, busy and same-key retry behaviour.
  const adapters={};
  const node=(tag,className,text)=>{const item=document.createElement(tag);if(className)item.className=className;if(text!==undefined)item.textContent=text;return item;};
  const id=()=>window.crypto?.randomUUID?.()||'crm-create-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const format=value=>value?value.split('-').reverse().join('/'):'',clone=value=>JSON.parse(JSON.stringify(value));
  // A form's title or submit label: a text, or a function of the state.
  const label=(value,state)=>typeof value==='function'?value(state):value;
  const weekly=(start,end)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(start||'')||!/^\d{4}-\d{2}-\d{2}$/.test(end||'')||end<start)return [];const a=new Date(start+'T12:00:00Z'),b=new Date(end+'T12:00:00Z'),rows=[];if(!Number.isFinite(+a)||!Number.isFinite(+b)||(b-a)/86400000>3653)return [];for(;a<=b;a.setUTCDate(a.getUTCDate()+7))rows.push(a.toISOString().slice(0,10));return rows;};
  let active=null,dialog,form,body,errorBox,submit,closeButton,cancelButton,rich,sequence=0,settings={};
  const notice=(message,type='error')=>settings.notify?settings.notify(message,type):document.dispatchEvent(new CustomEvent('prototype:notice',{detail:message}));
  async function confirm(title,message){const fn=settings.confirm||window.CrmConfirm?.open;return fn?!!await fn({title,message,confirmLabel:t('Abandonner'),danger:true}):false;}
  // A creation keeps its own rule (#1187): when its result is unknown it is `uncertain`, unless the server refused it
  // (400, 403, 404, 422), it was never sent (`confirmed`) or the caller aborted it.
  async function request(type,operation,values={},signal){
    const unavailable=t('Réponse indisponible. Réessayez la même demande.'),failed=t('La demande a échoué.');
    if(!settings.action)throw new Error(t('Requête de création indisponible.'));
    try{return await window.CrmNextTransport.read(settings.action,{type,operation,...values},signal,'POST',{messages:{offline:unavailable,invalid:unavailable,denied:failed,failed}});}
    catch(error){
      if(error.name==='AbortError')throw error;
      error.uncertain=error.status===undefined?operation==='create'&&!error.confirmed:error.data?.uncertain===true||(operation==='create'&&![400,403,404,422].includes(error.status));
      throw error;
    }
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
  function teardown(){sequence++;if(!active)return;active.abort?.abort();active.cleanup.splice(0).forEach(fn=>fn());window.CrmNextControls?.release(body);}
  function setError(message){errorBox.textContent=message||'';errorBox.hidden=!message;}
  function setBusy(busy){
    if(!active)return;active.busy=busy;form.setAttribute('aria-busy',String(busy));body.inert=busy||active.uncertain;
    closeButton.disabled=busy;cancelButton.disabled=busy;submit.disabled=busy||active.loading||!active.metadata;submit.textContent=busy?t('Enregistrement…'):active.uncertain?t('Réessayer la confirmation'):label(adapters[active.kind].submit,active)||t('Créer');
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
  // The opening values: the form's defaults, then the caller's, then the form's own adjustments.
  function defaults(kind,input={}){
    const adapter=adapters[kind],result={...(adapter.defaults?adapter.defaults(input):{title:''}),...clone(input)};adapter.prepare?.(result,input);return result;
  }
  function createState(kind,options,parent){return {kind,options,parent,values:defaults(kind,options.defaults),metadata:null,cleanup:[],requestId:id(),dirty:false,busy:false,loading:false,uncertain:false,payload:null,resolve:null};}
  async function open(kind,options={}){
    if(!adapters[kind])throw new Error(t('Type de création indisponible.'));
    while(active)if(!await close())return null;initialize();active=createState(kind,options,null);active.returnFocus=options.returnFocus||document.activeElement;
    const promise=new Promise(resolve=>{active.resolve=resolve;});await show();return promise;
  }
  async function show(){
    initialize();teardown();const state=active,ticket=sequence;const adapter=adapters[state.kind];dialog.querySelector('h2').textContent=label(adapter.title,state)||'';body.replaceChildren();setError('');
    if(!dialog.open)dialog.showModal();state.loading=true;setBusy(false);const loading=node('div','next-create-loading',t('Chargement…'));loading.setAttribute('role','status');body.append(loading);
    if(!state.metadata){state.abort=new AbortController();try{state.metadata=adapter.load?await adapter.load(state.abort.signal,state.values):await request(state.kind,'config',{},state.abort.signal);}catch(error){if(state!==active||ticket!==sequence||error.name==='AbortError')return;state.loading=false;body.replaceChildren(button(t('Réessayer'),'button',()=>void show()));setError(error.message);setBusy(false);return;}}
    if(state!==active||ticket!==sequence)return;state.loading=false;render();
    body.querySelector('input:not([type="hidden"]):not(.date-native),select,button')?.focus({preventScroll:true});
    window.CrmNextMotion?.animate(dialog,[{opacity:.6,transform:'translateY(8px) scale(.99)'},{opacity:1,transform:'none'}],{duration:180});
  }
  function render(keepMode=false){
    teardown();const state=active,mode=keepMode?state.modeGroup:null;
    for(const child of [...body.children])if(child!==mode)child.remove();if(!mode)state.modeGroup=null;setError('');
    const adapter=adapters[state.kind];
    if(adapter.render)adapter.render({state,body,dialog,node,button,iconButton,disposable,setError,field:(...args)=>field(...args),render:()=>{if(active===state&&!state.busy)render();},
      choiceRow,modeRow,lookup,range,child,format,weekly,id,isActive:()=>active===state,request:(operation,values,signal)=>request(state.kind,operation,values,signal)});
    else field(body,t('Titre'),'title',{required:true,maxlength:200,wide:true});
    window.CrmNextControls?.enhance(body);setBusy(false);
  }
  function choiceRow(host,label,name,items,multiple=false){
    const group=node('fieldset','next-create-choices');group.append(node('legend','',label));const state=active;
    for(const item of items){const wrap=node('label','next-create-choice'),input=node('input');input.type=multiple?'checkbox':'radio';input.name=name;input.value=item.value;input.checked=multiple?state.values[name].includes(item.value):state.values[name]===item.value;wrap.append(input,node('span','',item.label));group.append(wrap);
      input.addEventListener('change',()=>{state.dirty=true;state.values[name]=multiple?[...group.querySelectorAll('input:checked')].map(x=>x.value):input.value;});}
    host.append(group);return group;
  }
  // A segmented choice of values.mode, kept through the form's renders; onChange(state) runs before the render.
  function modeRow(label,items,onChange){
    const state=active,segments=window.CrmNextUiSegments;
    if(!state.modeGroup){const template=document.createElement('template');template.innerHTML=segments.html(label,items,state.values.mode,{name:'mode',className:'next-create-mode'});state.modeGroup=template.content.firstElementChild;
      state.modeGroup.addEventListener('segmentchange',event=>{if(active!==state)return;state.values.mode=event.detail.value;state.dirty=true;onChange?.(state);render(true);});}
    const group=state.modeGroup;if(group.parentNode!==body)body.append(group);segments.sync(group,state.values.mode);disposable(segments.mount(group));
  }
  // A search of the form's lookup operation (kind, search, page) answering {items: [{id, label, identity}], more}.
  // Options: placeholder, and minLength, the characters a search needs.
  function lookup(host,label,kind,chosen,onSelect,{placeholder=t('Rechercher…'),minLength=0}={}){
    const state=active,scope=node('div','next-create-lookup'),selected=node('div','next-create-selected'),searchWrap=node('label','search'),search=node('input'),panel=node('div','next-create-results'),results=node('div','contact-link-results'),status=node('p','next-create-lookup-state'),more=button(t('Afficher plus'),'text-button',()=>void load(true));
    let controller,page=0,timer,ticket=0,disposed=false,rows=[],loadedQuery=null;
    search.type='search';search.autocomplete='off';search.placeholder=placeholder;search.setAttribute('aria-label',t('Rechercher : {label}',{label}));search.setAttribute('aria-controls',panel.id='create-results-'+id());search.setAttribute('aria-expanded','false');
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
      if(!append){rows=[];results.replaceChildren();page=0;}if(query.length<minLength){status.textContent=tn(minLength,'Saisissez au moins {count} caractère.','Saisissez au moins {count} caractères.');return;}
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
  // A creation of another kind opened over this one; done(result) runs when it is created, then this form shows again.
  async function child(kind,done,options={}){
    const parent=active;teardown();active=createState(kind,options,parent);active.resolve=result=>{if(result)done(result);};await show();
  }
  // A period (values.start_date, values.end_date); first: the date the picker opens on when none is chosen.
  function range(host,onChange,{first}={}){
    const state=active,values=state.values,wrap=node('div','field create-wide'),label=node('span','',t('Période *')),trigger=button('','date-trigger',()=>{picker.isShowing?picker.hide():picker.show();});trigger.setAttribute('aria-label',t('Période'));trigger.setAttribute('aria-haspopup','dialog');wrap.append(label,trigger);host.append(wrap);
    const update=()=>{trigger.textContent=values.start_date&&values.end_date?format(values.start_date)+' – '+format(values.end_date):t('Choisir une période');const icon=node('i','fa-solid fa-calendar-days');icon.setAttribute('aria-hidden','true');trigger.append(icon);};update();
    const $=window.jQuery;$(trigger).daterangepicker({parentEl:dialog,showDropdowns:true,autoApply:false,autoUpdateInput:false,startDate:values.start_date||first||window.moment(),endDate:values.end_date||values.start_date||first||window.moment(),locale:{format:'YYYY-MM-DD',firstDay:1,applyLabel:t('Appliquer'),cancelLabel:t('Annuler'),daysOfWeek:[t('Di',null,'jour'),t('Lu',null,'jour'),t('Ma',null,'jour'),t('Me',null,'jour'),t('Je',null,'jour'),t('Ve',null,'jour'),t('Sa',null,'jour')],monthNames:[t('Janvier'),t('Février'),t('Mars'),t('Avril'),t('Mai'),t('Juin'),t('Juillet'),t('Août'),t('Septembre'),t('Octobre'),t('Novembre'),t('Décembre')]}});
    const picker=$(trigger).data('daterangepicker');$(trigger).off('click.daterangepicker focus.daterangepicker keydown.daterangepicker keyup.daterangepicker');
    const decorate=()=>{window.CrmNextCalendarPicker?.decorate(picker);const panel=picker.container[0],rect=trigger.getBoundingClientRect();panel.setAttribute('role','dialog');panel.setAttribute('aria-label',t('Période'));panel.querySelectorAll('td.available').forEach(cell=>{cell.tabIndex=0;cell.setAttribute('role','button');});Object.assign(panel.style,{position:'fixed',left:Math.max(8,Math.min(rect.left,innerWidth-panel.offsetWidth-8))+'px',top:Math.max(8,Math.min(rect.bottom+4,innerHeight-panel.offsetHeight-8))+'px'});trigger.setAttribute('aria-expanded',String(picker.isShowing));};
    $(trigger).on('show.daterangepicker showCalendar.daterangepicker',decorate).on('hide.daterangepicker',()=>trigger.setAttribute('aria-expanded','false')).on('apply.daterangepicker',()=>{values.start_date=picker.startDate.format('YYYY-MM-DD');values.end_date=picker.endDate.format('YYYY-MM-DD');state.dirty=true;update();onChange();trigger.focus();});
    picker.container.on('keydown.nextcreate',event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();picker.hide();trigger.focus();}
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)&&event.target.matches('td.available')){event.preventDefault();const cells=[...picker.container[0].querySelectorAll('td.available')],step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];cells[cells.indexOf(event.target)+step]?.focus();}
      if(['Enter',' '].includes(event.key)&&event.target.matches('td.available,th.prev,th.next')){event.preventDefault();$(event.target).trigger('mousedown').trigger('click');if(picker.isShowing)decorate();}
    });disposable(()=>{$(trigger).off();picker.remove();});
  }
  function payload(){
    const state=active,adapter=adapters[state.kind];
    return adapter.payload?adapter.payload(state):{title:state.values.title};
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
    try{const adapter=adapters[state.kind],result=adapter.create?await adapter.create(clone(state.payload),state.requestId):await request(state.kind,'create',{payload:JSON.stringify(state.payload),request_id:state.requestId});if(!Number.isSafeInteger(Number(result?.id))||Number(result.id)<1)throw Object.assign(new Error(t('Création non confirmée. Réessayez la confirmation.')),{uncertain:true});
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
