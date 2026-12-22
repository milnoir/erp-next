/* Triplan's record types (#1187 part 5): what the shared core draws or runs for each Triplan record kind, given
   through the core's registries (docs/crm-next-core.md, « Record types »). Loaded right after create-wizards.js. */
(() => {
  'use strict';
  // Loading skeletons: the blocks each kind's workspace shows while its record loads. app.js names them in the kinds'
  // `shape`. `workspace` replaces the core's neutral one with the lead's, also shown for a kind without a shape.
  const skeleton=window.CrmNextSkeleton;
  if(skeleton?.shapes)Object.assign(skeleton.shapes,{
    workspace:()=>skeleton.workspace([[['Réservation','form'],['Paiements','summary'],['Notes','notes']],['Messages','messages','skeleton-workspace-messages']]),
    editionWorkspace:()=>skeleton.workspace([['Réservation','form'],['Équipe','messages'],['Transport','summary'],['Hébergement','summary'],['Guides','summary'],['Communication','messages']]),
    destinationWorkspace:()=>skeleton.workspace([['Identité','form'],['Tarifs','form'],['Programme','notes'],['Réservation','form']]),
    activityWorkspace:()=>skeleton.workspace([['Identité','form'],['Tarification','form'],['Options','summary'],['Contenu','notes']]),
    providerWorkspace:()=>skeleton.workspace([['Informations générales','form'],['Applicabilité','form'],['Tarifs et facturation','summary'],['Contacts liés','notes']]),
    evaluationWorkspace:()=>skeleton.workspace([['Contexte','form'],['Notes','form'],['Réponses','notes']])
  });

  // Tasks (task-page.js, tasks.js): the items of a capacity request are editions.
  window.CrmNextHooks.provide('taskItems',{column:'Éditions',count:({resolved,total})=>resolved+' / '+total+' éditions',title:'Demandes par édition'});

  // Record fields (record-editor.js, hook recordEditor:<kind>): what each kind's record lease edits and its rules.
  const hooks=window.CrmNextHooks;
  // The value of a field the server leaves out (else '').
  const empty={blacklisted:false,marketing:false,verified:false,types:[],contactPhones:[],contactEmails:[],additional:{},editionId:null};
  const blacklist=(patch,draft)=>{
    if((Object.hasOwn(patch,'blacklisted')||Object.hasOwn(patch,'blacklistReason'))&&draft.blacklisted&&!String(draft.blacklistReason||'').trim())throw Error('Le motif est obligatoire pour enregistrer cette mise sur liste noire.');
  };
  hooks.provide('recordEditor:lead',{
    fields:['trip','date','departure','editionId','singleStatus','activityId','option','statusSlug','paymentSlug','note','blacklisted','blacklistReason','cancelationReason','additional'],
    empty,save:'updateLead',
    // A lead's lease also holds its contact, whose blacklist status the lead shows. After a guarded action the lead's
    // own form values (editData) stay as the server read them.
    links:record=>Number(record.contactId)>0?[Number(record.contactId)]:[],
    linked:(record,api)=>Number(record.contactId)>0?api.contact(Number(record.contactId)):null,
    join(record,contact,action){
      record.blacklisted=contact.blacklisted;record.blacklistReason=contact.blacklistReason;
      if(!action&&record.editData){record.editData.blacklist=contact.blacklisted;record.editData.blacklist_reason=contact.blacklistReason;}
    },
    messages:{linkBusy:'Le contact lié est en cours de modification.',linkChanged:'Le contact lié a changé. Réconciliez la fiche avant de modifier.',
      relatedDraft:'L’autre lead est aussi ouvert dans cette page. Enregistrez, annulez ou actualisez ses modifications, puis réessayez.',
      relatedBusy:'L’autre lead est ouvert ailleurs. Fermez-le, ou demandez à la personne qui le modifie, puis réessayez.'},
    // Group trips load trips/departures; activities load activities and the chosen one's options (#626).
    options(record,api){
      const read=record.pipeline==='group'?api.reservationOptions:record.pipeline==='activity'?api.activityOptions:null;
      return typeof read==='function'?({draft,includeUnavailable,signal})=>read(record,{trip:draft.trip,activityId:draft.activityId,includeUnavailable,signal}):null;
    },
    reload:['trip'],
    changed(field,value,{record,draft,baseline,options}){
      if(field==='trip'){draft.date='';draft.editionId=null;draft.departure='';return {options:{...options,editions:[],departures:[]}};}
      if(field==='activityId'){draft.option='';return {options:{...options,activityOptions:[]}};}
      if(field==='date'&&record.pipeline==='group')draft.editionId=options.editions?.find(edition=>edition.date===value)?.id||(value===baseline.date&&draft.trip===baseline.trip?baseline.editionId:null);
    },
    validate(patch,{record,draft,baseline,options,optionsLoading,optionsError}){
      blacklist(patch,draft);
      if(record.pipeline==='group'&&['trip','date','editionId'].some(key=>Object.hasOwn(patch,key))){
        if(!draft.trip||!draft.date||!Number(draft.editionId))throw Error('Choisissez un voyage et une date de départ.');
        if(optionsLoading||optionsError)throw Error(optionsError||'Les départs sont encore en cours de chargement.');
        if(!options.editions?.some(edition=>Number(edition.id)===Number(draft.editionId)&&edition.date===draft.date))throw Error('Le départ sélectionné est indisponible. Actualisez les départs.');
      }
      // Same rule as LeadPanelData::prepare, checked first so a refused save does not lock the record (#628).
      if(Object.hasOwn(patch,'additional')&&['date_start','date_end'].some(key=>Object.hasOwn(patch.additional||{},key))){
        const start=String(draft.additional?.date_start||''),end=String(draft.additional?.date_end||'');
        if(start&&end&&end<start)throw Error('La date de retour doit suivre la date de départ.');
      }
      if(record.pipeline==='activity'&&['activityId','date','option'].some(key=>Object.hasOwn(patch,key))){
        if(!Number(draft.activityId)||!/^\d{4}-\d{2}-\d{2}$/.test(String(draft.date||'')))throw Error('Choisissez une activité et une date.');
        if(optionsLoading||optionsError)throw Error(optionsError||'Les options de l’activité sont encore en cours de chargement.');
        const kept=Number(draft.activityId)===Number(baseline.activityId)&&draft.option===baseline.option;
        if(options.activityOptions?.length&&!kept&&!options.activityOptions.some(choice=>choice.value===draft.option))throw Error('Choisissez une option de cette activité.');
      }
    },
    // Manual seat blocking (« Bloquer la place »): a separate confirmed write, never over unsaved changes.
    writes:{setSeatBlock:{readOnly:'Reprenez la main avant de modifier la place.',dirty:'Enregistrez ou annulez vos modifications avant de modifier la place.'}}
  });
  hooks.provide('recordEditor:contact',{
    fields:['firstName','lastName','contactPhones','contactEmails','email','phone_national','phone_country_code','genderCode','birthday','city','address','cin','zip','statusSlug','types','company','position','preferredNote','commercialNote','marketing','verified','blacklisted','blacklistReason','notes'],
    empty,save:'updateContact',
    // The history, duplicates and lead counts come with the contact's full read only.
    retain:['history','historyError','duplicates','duplicatesCount','leadCount','lastLeadDate'],
    validate(patch,{draft}){
      blacklist(patch,draft);
      if(['phone_national','phone_country_code'].some(key=>Object.hasOwn(patch,key))){
        if(!/^\+[1-9][0-9]{0,3}$/.test(draft.phone_country_code))throw Error('Choisissez un indicatif téléphonique valide.');
        const phone=String(draft.phone_national).replace(/[\s()-]+/g,'');
        if(phone&&!/^[0-9]{9,10}$/.test(phone))throw Error('Saisissez un numéro de téléphone de 9 à 10 chiffres, sans indicatif.');
      }
    }
  });
  // Editions, destinations, activities, evaluations and providers save each section through its own scoped editor:
  // their lease edits no field. A record its user may only consult is never leased.
  const consulted={readOnly:record=>record.canManage===false};
  for(const kind of ['destination','activity','evaluation','provider'])hooks.provide('recordEditor:'+kind,consulted);
  // A team or featured change can also write other editions (the action's ids).
  hooks.provide('recordEditor:edition',{...consulted,messages:{relatedInvalid:'Édition liée invalide.',relatedDraft:'Réconciliez les modifications de l’édition liée avant de poursuivre.',
    relatedBusy:'Une édition liée est en cours de modification par un autre utilisateur.',relatedVersion:'Version de l’édition liée indisponible.'}});

  // Creation forms (create-wizards.js, CrmCreate.register): Triplan's « Créer » dialogs, answered by CreationService
  // through the core's creation request, whose action Triplan names here (#1296). A module's form of the same kind
  // registered later replaces Triplan's.
  const create=window.CrmCreate;
  if(typeof create?.register!=='function')return;
  create.configure({action:'triplan_next_creation'});
  const contactLabel=id=>'Contact #'+id;
  create.register('lead',{title:'Créer un lead',
    defaults:()=>({kind:'group_trip',mode:'single',status:'new',travelers:[{contact_id:''}],_contacts:[]}),
    // The leads list's tab names, a contact chosen beforehand, and a second traveler for several travelers.
    prepare(values,input){
      const map={groupTrip:'group_trip',activities:'activity',products:'product',youVIP:'youvip',teamBuilding:'team_building'};values.kind=map[values.kind]||values.kind;
      if(input.contact_id)values.travelers=[{contact_id:input.contact_id}];if(values.mode==='multi'&&values.travelers.length<2)values.travelers.push({contact_id:''});
    },
    render({state,body,node,button,iconButton,field,modeRow,lookup,child,render}){
      const values=state.values,kinds=state.metadata.kinds;if(!kinds.some(row=>row.value===values.kind))values.kind=kinds[0]?.value||'';const selected=kinds.find(row=>row.value===values.kind),grid=node('div','field-grid');
      if(selected?.multi)modeRow('Voyageurs',[['single','Un voyageur'],['multi','Plusieurs voyageurs']],({values})=>{if(values.mode==='multi'&&values.travelers.length<2)values.travelers.push({contact_id:''});});body.append(grid);
      const pipeline=field(grid,'Pipeline','kind',{options:kinds});pipeline.addEventListener('change',()=>{values.status='new';if(!kinds.find(row=>row.value===values.kind)?.multi)values.mode='single';render();});
      const statuses=selected?.statuses||[];if(!statuses.some(row=>row.value===values.status))values.status=statuses[0]?.value||'';field(grid,'Statut initial','status',{options:statuses});
      const people=values.mode==='multi'?values.travelers:values.travelers.slice(0,1);people.forEach((person,index)=>{
        const row=node('section','next-create-person'),header=node('div','next-create-person-header');header.append(node('h3','',people.length>1?'Voyageur '+(index+1):'Contact'));
        if(people.length>2)header.append(iconButton('Retirer ce voyageur','fa-xmark',()=>{values.travelers.splice(index,1);values._contacts.splice(index,1);state.dirty=true;render();}));row.append(header);body.append(row);
        const chosen=values._contacts[index]||(person.contact_id?{id:Number(person.contact_id),label:contactLabel(person.contact_id)}:null);
        lookup(row,'Contact du voyageur '+(index+1),'contact',chosen,item=>{person.contact_id=item?.id||'';values._contacts[index]=item;state.dirty=true;},{placeholder:'Nom, téléphone ou email…',minLength:2});
        if(state.metadata.canCreateContact)row.append(button('Nouveau contact','text-button',()=>void child('contact',result=>{values.travelers[index].contact_id=result.id;values._contacts[index]=result.contact||{id:result.id,label:contactLabel(result.id)};state.dirty=true;})));
      });
      if(values.mode==='multi'&&people.length<35)body.append(button('Ajouter un voyageur','button',()=>{values.travelers.push({contact_id:''});state.dirty=true;render();}));
    },
    payload({values:v}){
      const travelers=(v.mode==='multi'?v.travelers:v.travelers.slice(0,1)).map(row=>({contact_id:Number(row.contact_id)}));
      if(travelers.some(row=>!row.contact_id)||new Set(travelers.map(row=>row.contact_id)).size!==travelers.length)throw new Error('Choisissez un contact différent pour chaque voyageur.');
      return {kind:v.kind,mode:v.mode,status:v.status,travelers};
    }});
  // A driver created from an edition's transport (#641): CreationService links it to the provider as Chauffeur.
  const driverOf=state=>Number(state.values.driver_provider_id)>0,DRIVER_DENIED='Votre accès ne permet pas de créer un contact prestataire.';
  create.register('contact',{title:state=>driverOf(state)?'Créer un chauffeur':'Créer un contact',
    defaults:()=>({first_name:'',last_name:'',email:'',gender:'',country_code:'+212',phone:'',birthday:'',contact_types:['particulier']}),
    render({state,body,node,field,choiceRow,setError}){
      const values=state.values,driver=driverOf(state),types=state.metadata.contactTypes;
      if(driver){values.contact_types=['prestataire'];body.append(node('p','next-create-lookup-state','Contact prestataire, lié au transporteur avec le rôle Chauffeur.'));if(!types.some(row=>row.value==='prestataire'))setError(DRIVER_DENIED);}
      else{values.contact_types=values.contact_types.filter(value=>types.some(row=>row.value===value));if(!values.contact_types.length&&types.length)values.contact_types=[types[0].value];
        choiceRow(body,'Type de contact','contact_types',types,true);}
      const grid=node('div','field-grid');body.append(grid);
      field(grid,'Prénom','first_name',{required:true,maxlength:200,autocomplete:'given-name'});field(grid,'Nom','last_name',{required:true,maxlength:200,autocomplete:'family-name'});field(grid,'E-mail','email',{type:'email',required:true,maxlength:200,autocomplete:'email',wide:true});
      field(grid,'Indicatif','country_code',{options:(window.TriplanNextConfig?.phoneCountries||[]).map(row=>({value:row.code,label:row.label||row.country+' ('+row.code+')'}))});field(grid,'Téléphone','phone',{type:'tel',required:driver,autocomplete:'tel-national',maxlength:30,placeholder:'0612345678'});
      field(grid,'Genre','gender',{options:[{value:'',label:'Non renseigné'},{value:'M',label:'Homme'},{value:'F',label:'Femme'}]});field(grid,'Date de naissance','birthday',{type:'date'});
    },
    payload(state){
      const v=state.values;if(!v.contact_types.length)throw new Error('Choisissez un type de contact.');if(v.phone&&!/^[0-9]{9,10}$/.test(v.phone.replace(/[\s()-]+/g,'')))throw new Error('Saisissez un numéro de 9 à 10 chiffres, sans indicatif.');
      const contact=Object.fromEntries(['first_name','last_name','email','gender','country_code','phone','birthday','contact_types'].map(key=>[key,v[key]]));
      if(driverOf(state)){if(!state.metadata.contactTypes.some(row=>row.value==='prestataire'))throw new Error(DRIVER_DENIED);if(!v.phone)throw new Error('Le téléphone du chauffeur est obligatoire.');Object.assign(contact,{contact_types:['prestataire'],driver_provider_id:Number(v.driver_provider_id)});}
      return contact;
    }});
  // Private YouVIP and Business trips (#512) use a free place and their own dates; a trip created from a request keeps its type.
  const privateKinds={youvip:{label:'YouVIP',placeholder:'Ex. Merzouga – famille Alami'},business:{label:'Business',placeholder:'Ex. Marrakech – séminaire Atlas Conseil'}};
  function privateTrip({state,body,node,field}){
    const values=state.values,grid=node('div','field-grid'),type=privateKinds[values.kind];
    if(values.lead)body.append(node('p','next-create-lookup-state','Voyage '+type.label+' lié à la demande n° '+values.lead+'.'));
    body.append(grid);field(grid,'Lieu','place',{required:true,maxlength:120,wide:true,placeholder:type.placeholder});
    field(grid,'Date de début','date',{type:'date',required:true});field(grid,'Date de fin','end_date',{type:'date',required:true});
    field(grid,'Nombre de personnes','places',{type:'number',required:true,min:0,max:1000,step:1});
  }
  create.register('edition',{title:'Créer une édition',
    defaults:()=>({kind:'group_trip',mode:'single',destination:'',date:'',start_date:'',end_date:'',dates:[],places:'0',price:'',place:'',lead:''}),
    render(context){
      const {state,body,node,button,field,choiceRow,modeRow,lookup,range,format,weekly,request,disposable,render,isActive}=context,values=state.values;
      if(!values.lead){const kinds=choiceRow(body,'Type de voyage','kind',[{value:'group_trip',label:'Voyage en groupe'},{value:'youvip',label:'YouVIP'},{value:'business',label:'Business'}]);body.prepend(kinds);kinds.addEventListener('change',()=>render());}
      if(privateKinds[values.kind]){privateTrip(context);return;}
      const group=node('div','field create-wide');modeRow('Départs',[['single','Un départ'],['multi','Plusieurs départs']]);group.append(node('span','','Destination *'));body.append(group);
      lookup(group,'Destination','destination',values.destination?{id:values.destination,label:values.destinationLabel||'Destination #'+values.destination}:null,item=>{values.destination=item?.id||'';values.destinationLabel=item?.label||'';state.calendar=null;state.dirty=true;values.dates=[];void loadCalendar();},{placeholder:'Rechercher une destination…'});
      const grid=node('div','field-grid'),calendarStatus=node('p','next-create-lookup-state'),preview=node('div','next-create-dates');calendarStatus.setAttribute('role','status');body.append(grid,calendarStatus,preview);
      const updatePreview=reset=>{preview.replaceChildren();if(values.mode!=='multi')return;const dates=weekly(values.start_date,values.end_date),existing=new Set(state.calendar?.existing_dates||[]);if(reset)values.dates=dates.filter(date=>!existing.has(date));else values.dates=values.dates.filter(date=>dates.includes(date)&&!existing.has(date));if(!dates.length)return;
        const details=node('details'),summary=node('summary'),list=node('div','next-create-dates-list');details.append(summary,list);preview.append(details);const update=()=>summary.textContent=values.dates.length+' édition(s) à créer · '+dates.filter(date=>existing.has(date)).length+' existante(s)';update();
        for(const date of dates){const label=node('label','next-create-choice'),input=node('input');input.type='checkbox';input.value=date;input.disabled=existing.has(date);input.checked=values.dates.includes(date);label.append(input,node('span','',input.disabled?format(date)+' · existe déjà':format(date)));list.append(label);input.addEventListener('change',()=>{values.dates=[...list.querySelectorAll('input:checked:not(:disabled)')].map(item=>item.value);state.dirty=true;update();});}
      };
      if(values.mode==='multi')range(grid,()=>updatePreview(true),{first:state.calendar?.first_date});else field(grid,'Date de départ','date',{type:'date',required:true,wide:true});
      field(grid,'Objectif','places',{type:'number',required:true,min:0,max:100000,step:1});field(grid,'Prix ('+window.CrmNextI18n.currency+')','price',{type:'number',required:true,min:0,step:'.01'});
      async function loadCalendar(){const destination=values.destination,ticket=++state.calendarTicket;state.calendar=null;calendarStatus.replaceChildren();if(!destination)return;calendarStatus.textContent='Chargement des départs existants…';const controller=new AbortController();disposable(()=>controller.abort());
        try{const result=await request('lookup',{kind:'calendar',parent:destination},controller.signal);if(!isActive()||ticket!==state.calendarTicket||String(values.destination)!==String(destination))return;state.calendar=result;calendarStatus.textContent='';updatePreview(true);}catch(error){if(!isActive()||ticket!==state.calendarTicket||error.name==='AbortError')return;calendarStatus.replaceChildren(node('span','',error.message),button('Réessayer','text-button',()=>void loadCalendar()));}}
      state.calendarTicket??=0;if(!state.calendar)void loadCalendar();else updatePreview(false);
    },
    payload(state){
      const v=state.values;
      if(privateKinds[v.kind]){if(v.date&&v.end_date&&v.end_date<v.date)throw new Error('La date de fin doit suivre la date de début.');return {kind:v.kind,place:v.place,date:v.date,end_date:v.end_date,places:v.places,...(v.lead?{lead:Number(v.lead)}:{})};}
      if(!v.destination)throw new Error('Choisissez une destination.');if(!state.calendar)throw new Error('Attendez le chargement des départs existants.');if(v.mode==='multi'&&!v.dates.length)throw new Error('Sélectionnez au moins une nouvelle édition.');
      return {destination:Number(v.destination),mode:v.mode,places:v.places,price:v.price,...(v.mode==='multi'?{start_date:v.start_date,end_date:v.end_date,dates:v.dates}:{date:v.date})};
    }});
  create.register('destination',{title:'Créer une destination'});
  // « Dupliquer » from an activity record (#643): ObjectDuplication copies the saved activity, as the classic dialog.
  const duplicateOf=state=>Number(state.values.duplicate_source)>0;
  create.register('activity',{title:state=>duplicateOf(state)?'Dupliquer l’activité':'Créer une activité',submit:state=>duplicateOf(state)?'Dupliquer':'',
    prepare(values){if(Number(values.duplicate_source)>0&&!values.title)values.title=String(values.source_title||'')+' (copie)';},
    render({state,body,node,field}){
      if(duplicateOf(state))body.append(node('p','next-create-lookup-state','À partir de : '+(state.values.source_title??'')),node('p','next-create-lookup-state','Les informations enregistrées et le statut sont conservés. La fiche originale reste inchangée.'));
      field(body,duplicateOf(state)?'Nouveau titre':'Titre','title',{required:true,maxlength:200,wide:true});
    },
    payload(state){
      const v=state.values;if(!duplicateOf(state))return {title:v.title};
      if(v.title.trim()===String(v.source_title||'').trim())throw new Error('Le nouveau titre doit être différent de l’original.');return {duplicate_source:Number(v.duplicate_source),title:v.title};
    }});
  // « Créer un prestataire » (#645): the classic required fields; the record then completes the dossier.
  create.register('provider',{title:'Créer un prestataire',defaults:()=>({name:'',type:'',city:''}),
    render({state,body,node,field,id}){
      const metadata=state.metadata,grid=node('div','field-grid');body.append(grid);
      field(grid,'Nom','name',{required:true,maxlength:200,wide:true});
      field(grid,'Type','type',{required:true,options:[{value:'',label:'Choisir un type'},...(metadata.providerTypes||[])]});
      const city=field(grid,'Lieu','city',{maxlength:150,autocomplete:'off'}),list=node('datalist');list.id='next-create-places-'+id();
      for(const place of metadata.places||[]){const option=node('option');option.value=place;list.append(option);}
      city.setAttribute('list',list.id);grid.append(list);
    },
    payload:({values:v})=>({name:v.name.trim(),type:v.type,city:v.city.replace(/\s+/g,' ').trim()})});
})();
