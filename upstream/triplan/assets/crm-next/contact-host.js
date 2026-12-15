/* Contacts module (#1117, ERP Next phase 6): the contact record kind and the « Contacts » page (route contacts) over the
   module's request crm_next_contacts (contact-data.js). The record shows identity, phones and e-mail addresses and
   notes under the record's lease (contact-record.js, contact-channels.js); « Autres actions » trashes or restores it.
   An application with its own contacts registers its contact kind and contacts page after this file, which replaces
   both (Triplan's app.js), and describes its list in hook contactsPage (contacts-page.js). */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const host=window.CrmNextHost,W=window.CrmNextWorkspace,config=window.TriplanNextConfig||{},$=selector=>document.querySelector(selector);
  const page=config.route?.page,query=config.route?.query||{};
  let contactsTask,settings={statuses:[],canCreate:false},loaded=false,active=false,heartbeat=0;
  const statuses=()=>settings.statuses.map(row=>[row.value,row.label,row.color]);
  // The list's description (hook contactsPage) when the application gives none.
  function describe(){
    return {noun:t('contact'),key:'crm-next-contacts',prefs:'crmNextContacts',statusField:'status',statuses:statuses(),flags:[],export:false,
      list:(input,signal)=>window.CrmNextContactData.list(input,signal),counts:signal=>window.CrmNextContactData.counts(signal),
      columns:({column,text,status,name,city})=>[status,text('id',t('ID')),name,text('phone',t('Téléphone'),{orderable:false}),text('email',t('Email'),{orderable:false}),city,
        column('created',t('Créé le'),{render:(value,type)=>type==='display'||type==='export'?(value?window.TriplanNextFormat.numericDate(value):type==='display'?'—':''):value||''})],
      reach:row=>[row.phone,row.email].filter(Boolean).join(' · ')||'—',facts:row=>row.city||'—',canCreate:()=>settings.canCreate===true};
  }
  // « Créer un contact »: names, the primary e-mail address and phone; the record opens afterwards for the rest.
  function registerCreate(){
    window.CrmCreate?.register('contact',{title:t('Créer un contact'),
      defaults:()=>({first_name:'',last_name:'',email:'',country_code:(config.phoneCountries||[])[0]?.code||'',phone:''}),
      load:async()=>({}),
      render({body,node,field}){
        const grid=node('div','field-grid');body.append(grid);
        field(grid,t('Prénom'),'first_name',{required:true,maxlength:80,autocomplete:'off'});field(grid,t('Nom'),'last_name',{maxlength:80,autocomplete:'off'});
        field(grid,t('E-mail'),'email',{type:'email',maxlength:190,autocomplete:'off',wide:true});
        field(grid,t('Indicatif'),'country_code',{options:[{value:'',label:t('Aucun')},...(config.phoneCountries||[]).map(row=>({value:row.code,label:row.label||row.country+' ('+row.code+')'}))]});
        field(grid,t('Téléphone'),'phone',{type:'tel',maxlength:30,autocomplete:'off'});
      },
      payload({values}){
        const phone=String(values.phone||'').replace(/[\s().-]+/g,'');
        if(phone&&!values.country_code)throw Error(t('Choisissez l’indicatif du téléphone.'));
        return {first_name:values.first_name.trim(),last_name:values.last_name.trim(),email:values.email.trim(),country_code:phone?values.country_code:'',phone};
      },
      create:(payload,requestKey)=>window.CrmNextContactData.create(payload,requestKey)});
  }
  function ensureContacts(){
    return contactsTask ||= (async()=>{
      W.region('contacts','contacts-page');W.style('contacts.css');
      await W.script('contact-data.js');settings={...settings,...await window.CrmNextContactData.config()};settings.statuses=Array.isArray(settings.statuses)?settings.statuses:[];
      if(!window.CrmNextHooks.get('contactsPage'))window.CrmNextHooks.provide('contactsPage',describe());
      // What the record's lease edits (record-editor.js), unless the application describes its own contact.
      if(!window.CrmNextHooks.get('recordEditor:contact'))window.CrmNextHooks.provide('recordEditor:contact',{empty:{contactPhones:[],contactEmails:[]},save:'updateContact',
        fields:['firstName','lastName','statusSlug','genderCode','birthday','city','address','notes','contactPhones','contactEmails']});
      // The channel card (contact-channels.js) is static in an application shell that links it, as Triplan's does.
      if(!window.CrmNextContactChannels){W.style('contact-channels.css');await W.script('contact-channels.js');}
      for(const name of ['contact-record.js','contacts-page.js'])await W.script(name);
      registerCreate();loaded=true;
      window.PrototypeContactsPage.mount({open:id=>W.open(id,'contact'),modal:W.modal,notice:W.notify});
    })().catch(error=>{contactsTask=null;throw error;});
  }
  const reloadList=options=>{if(active)void window.PrototypeContactsPage?.reload(options);};
  // A saved, trashed or restored contact repaints its record and the list.
  function saved(key,fresh){W.records.set(key,{...fresh,detailsLoaded:true});W.render();W.chrome();reloadList({quiet:true});}
  host.kind('contact',{icon:'address-card',label:t('contact'),shape:'contactWorkspace',headerMenu:true,keep:true,
    ensure:ensureContacts,load:(id,...rest)=>window.CrmNextContactData.contact(Number(id),...rest),render:record=>window.CrmNextContactRecord.render(record),
    editor:()=>window.CrmNextContactData,
    mount(record,api){
      const key=api.key,options={getSession:()=>W.editors.get(key),readOnly:()=>!!(W.records.get(key)||record).trashed,statuses:statuses(),notify:W.notify,onSaved:fresh=>saved(key,fresh),onContactSaved:fresh=>saved(key,fresh),onChange:()=>W.sync()};
      for(const name of ['identity','notes'])api.attach(name,'[data-contact-'+name+']',placeholder=>window.CrmNextContactRecord.mount(placeholder,name,record,options),controller=>controller?.sync?.(record));
      api.attach('channels','[data-contact-channels]',placeholder=>window.CrmNextContactChannels.mount(placeholder,record,options),controller=>controller?.sync?.(record));
    },
    actions:record=>record?.trashed?[{action:'restore',label:t('Restaurer'),icon:'rotate-left'}]:[{action:'trash',label:t('Mettre à la corbeille'),icon:'trash-can',tone:'danger'}],
    async run({key,action}){
      const id=host.idOf(key),data=window.CrmNextContactData;
      if(action==='trash'&&!await window.CrmConfirm.open({title:t('Mettre ce contact à la corbeille ?'),message:t('Il disparaît de la liste ; vous pourrez le restaurer depuis la corbeille.'),confirmLabel:t('Mettre à la corbeille'),danger:true}))return;
      if(!['trash','restore'].includes(action))throw Error(t('Cette action n’est plus disponible.'));
      await W.guarded(key,claims=>data[action](id,claims),{refresh:true});
      saved(key,W.editors.get(key)?.record||await data.contact(id));W.notify(action==='trash'?t('Contact mis à la corbeille'):t('Contact restauré'));
    },
    create:{ready:()=>loaded,load:ensureContacts,target:['contacts','contact_id'],created:()=>reloadList()},
  });
  host.page('contacts',{match:()=>page==='contacts',list:t('contacts'),opens:route=>Number(route.contact_id)>0?'contact':null,mount:()=>{
    active=true;W.region('contacts','contacts-page');
    window.PrototypeLayout.prepare('contacts',{hasTabs:Number(query.contact_id)>0});$('.skip-link').href=location.href.split('#')[0]+'#contacts-page';$('.skip-link').textContent=t('Aller aux contacts');
    $('#global-search').placeholder=t('Rechercher un contact…');$('#global-search').setAttribute('aria-label',t('Rechercher dans les contacts'));
    const ready=async()=>{try{await ensureContacts();await window.PrototypeContactsPage.activate();const initial=Number(query.contact_id);if(initial>0&&!W.opened().includes('contact:'+initial))await W.open(initial,'contact');W.chrome();}catch(error){W.clearLoading();$('#contacts-page').innerHTML=W.empty({title:t('Contacts indisponibles'),detail:error.message,action:'retry-contacts-page',label:t('Réessayer')});}};
    document.addEventListener('click',event=>{if(event.target.closest('[data-action="retry-contacts-page"]')){contactsTask=null;void ready();}});void ready();
    window.PrototypeShell.setSearchProvider?.(async search=>{await ensureContacts();return window.PrototypeContactsPage.search(search);},id=>W.open(id,'contact'));
    window.TriplanNextEditor.watchHeartbeat?.(()=>{if(document.hidden||W.interacting()||Date.now()-heartbeat<30000)return;heartbeat=Date.now();return window.PrototypeContactsPage?.reload({quiet:true});});
  }});
  // The list's names open their record (data-contact); an application with its own contacts page opens them itself.
  W.extend({selected(selected,opened){if(active)window.PrototypeContactsPage?.selected(selected,opened);},
    click(target){if(!active||!target.hasAttribute('data-contact'))return false;const id=Number(target.dataset.contact);if(Number.isSafeInteger(id)&&id>0)Promise.resolve(W.open(id,'contact')).catch(error=>W.notify(error.message));return true;}});
})();
