/* Contacts module (#1117): requests of the module's own contacts (crm_next_contacts, docs/crm-next-protocol.md). Reads
   are GET; a save, a creation, a trash or a restore is a write (an unknown outcome is reported as uncertain by the core
   transport). A record follows the core record editor's contact fields; its lease is the core presence. */
(() => {
  'use strict';
  const {t}=window.CrmNextI18n;
  const ACTION='crm_next_contacts',transport=window.CrmNextTransport;
  const text=value=>value==null?'':String(value),array=value=>Array.isArray(value)?value:[];
  const call=(operation,values,signal,method='GET',options={})=>transport.read(ACTION,{operation,...values},signal,method,options);
  const id=value=>{const number=Number(value);if(!Number.isSafeInteger(number)||number<=0)throw Error(t('Identifiant invalide.'));return number;};
  // The server's contact as the record editor's contact (record-editor.js fields) with its revisions.
  function model(row,revisions={}){
    if(!row||typeof row!=='object')throw Error(t('Le contact demandé est indisponible.'));
    const firstName=text(row.first_name),lastName=text(row.last_name);
    return {id:id(row.id),name:[firstName,lastName].filter(Boolean).join(' ')||t('Contact #{id}',{id:row.id}),firstName,lastName,
      genderCode:['M','F'].includes(row.gender)?row.gender:'',birthday:text(row.birthday),city:text(row.city),address:text(row.address),notes:text(row.notes),
      statusSlug:text(row.status),status:text(row.status_label||row.status),trashed:row.trashed===true,createdAt:text(row.created),
      contactPhones:array(row.contact_phones),contactEmails:array(row.contact_emails),channelsVersion:text(row.channels_version),
      email:text(row.email),phone:text(row.phone),phone_country_code:text(row.country_code),revisions};
  }
  const record=data=>model(data?.contact,data?.__revisions||{});
  // A write names the leases it holds (record-editor.js claims); a trash or restore from the list sends none.
  const presence=claims=>claims?JSON.stringify(Object.fromEntries(Object.entries(claims).map(([key,claim])=>[key,{token:String(claim.token),revision:Number(claim.revision)}]))):'';
  const PATCH={firstName:'first_name',lastName:'last_name',genderCode:'gender',birthday:'birthday',city:'city',address:'address',notes:'notes',statusSlug:'status'};
  window.CrmNextContactData={
    model,
    config:signal=>call('config',{},signal),
    /** One page of the list: {rows, total, filtered, requestPayload} for the contacts page (contactsPage.list). */
    async list({start=0,length=20,search='',filters={},sort={},status='',trash=false},signal){
      const values={start,length,search,status,trash:trash?1:0,order:sort.col||sort.column||sort.key||sort.name||'',dir:sort.dir||'',filters:JSON.stringify(filters||{})};
      const data=await call('list',values,signal);
      return {rows:array(data.rows),total:data.total,filtered:data.filtered,requestPayload:{action:ACTION,operation:'list',...values}};
    },
    counts:async signal=>(await call('counts',{},signal)).counts||null,
    contact:async(contactId,{signal}={})=>record(await call('read',{id:id(contactId)},signal)),
    /** Saves the changed fields under the record's lease (claims); the channels go with the version they were read at. */
    async updateContact(current,patch,{claims}={}){
      const values={};
      for(const [field,key] of Object.entries(PATCH))if(Object.hasOwn(patch,field))values[key]=text(patch[field]);
      if(Object.hasOwn(patch,'contactPhones')||Object.hasOwn(patch,'contactEmails')){
        if(!current.channelsVersion)throw Error(t('Rechargez le contact avant de modifier ses coordonnées.'));
        values.contact_phones=patch.contactPhones??current.contactPhones;values.contact_emails=patch.contactEmails??current.contactEmails;values.channels_version=current.channelsVersion;
      }
      return record(await call('save',{id:id(current.id),patch:JSON.stringify(values),_crm_presence:presence(claims)},undefined,'POST',{write:true}));
    },
    /** Creates a contact once per request key: {first_name, last_name, email, country_code, phone}. */
    create:async(values,requestKey)=>call('create',{payload:JSON.stringify(values),request_key:requestKey},undefined,'POST',{write:true}),
    trash:async(contactId,claims)=>record(await call('trash',{id:id(contactId),_crm_presence:presence(claims)},undefined,'POST',{write:true})),
    restore:async(contactId,claims)=>record(await call('restore',{id:id(contactId),_crm_presence:presence(claims)},undefined,'POST',{write:true})),
    presence:(...args)=>transport.presence(...args),
  };
})();
