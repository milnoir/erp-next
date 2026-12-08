/* Triplan's contact collections (B2C, B2B, providers) for the contacts module's list (contacts-page.js, hook
   contactsPage): the server list get_contacts per segment. B2C shows the client status computed from trips (#518);
   B2B and provider contacts keep the production contact pipeline (#636). Loaded right before contacts-page.js. */

(() => {

  'use strict';

  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const settings=window.TriplanNextConfig||{},segment=['entreprise','prestataire'].includes(settings.route?.query?.segment)?settings.route.query.segment:'particulier',b2c=segment==='particulier',business=segment==='entreprise';

  const genders={m:'Homme',mr:'Homme',monsieur:'Homme',male:'Homme',homme:'Homme',f:'Femme',mme:'Femme',madame:'Femme',mlle:'Femme',mademoiselle:'Femme',female:'Femme',femme:'Femme'};

  const gender=value=>genders[String(value??'').trim().toLowerCase().replace(/\.$/,'')]||'Non renseigné';

  const amount=value=>Number(value||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' MAD',count=value=>Number(value||0).toLocaleString('fr-FR'),plural=(value,word)=>count(value)+' '+word+(Number(value)>1?'s':'');

  async function call(action,input={},signal){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action,nonce:config.nonce,contact_type:segment});if(b2c)body.set('client_stats','1');
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined&&value!==null&&value!=='')body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError')throw error;throw Error('Contacts indisponibles. Réessayez.');}
    if(!response.ok||result?.success!==true||!result.data||typeof result.data!=='object')throw Error(result?.data?.message||'Contacts indisponibles. Réessayez.');
    return {data:result.data,payload:Object.fromEntries(body)};
  }

  window.CrmNextHooks.provide('contactsPage',{
    segment,
    noun:{particulier:'contact B2C',entreprise:'contact B2B',prestataire:'contact prestataire'}[segment],
    key:b2c?'crm-next-contacts-b2c':'crm-next-contacts-'+segment,
    prefs:'nextContacts'+segment[0].toUpperCase()+segment.slice(1),
    statusField:b2c?'client_status':'status',
    statusOrderable:b2c,
    statuses:b2c?[['prospect','Prospect','#586a78'],['client','Client','#17613d'],['client_fidele','Client fidèle','#254fab']]:[['new','Nouveau','#586a78'],['interested','Intéressé','#80500d'],['client','Client','#17613d']],
    // The classic pipeline's « Email vérifié » and « Consentement » buckets; here they combine with the status.
    flags:[['email_verified','Email vérifié'],['marketing_consent','Consentement marketing']],
    // The contact pipeline shares `status` with the trash; the computed B2C status combines with it.
    exclusiveTrash:!b2c,
    status:row=>b2c?row.client_status||'prospect':row.status||'new',
    statusText:row=>b2c&&row.client_status_label,
    async list({start,length,search,filters,sort,status,flag,trash},signal){
      const input={datatable_mode:1,start,length,search,order_col:sort.col||sort.column||sort.key||sort.name,order_dir:sort.dir};
      if(b2c){input.status=trash?'trash':'';input.client_status=status;}else input.status=trash?'trash':status;
      if(flag)input[flag]=1;
      Object.entries(filters).forEach(([key,value])=>{if(value)input['col_filter_'+key]=value;});
      const {data,payload}=await call('get_contacts',input,signal);
      return {rows:data.data,total:data.recordsTotal,filtered:data.recordsFiltered,requestPayload:payload};
    },
    counts:async signal=>(await call('get_contacts_pipeline_counts',{},signal)).data.counts,
    cities:()=>call('get_contact_city_options').then(({data})=>(Array.isArray(data.cities)?data.cities:[]).filter(Boolean).map(city=>({value:String(city),label:String(city)}))),
    columns({column,text,figure,buckets,status,name,city}){
      const bookings=buckets(['0','1','2-5','5-10','10+']);
      const points=column('reward_points','Points',{className:'dt-right',...buckets(['0','1-500','500-5000','5000-10000','10000+']),render:(value,type)=>type==='display'?esc(count(value)):Number(value||0)});
      const lastBooking=column('last_lead_date','Dernière réservation',{filterable:true,filterConfig:{type:'date-range'}});
      if(!b2c)return [
        status,text('id','ID'),name,text('phone','Téléphone'),text('email','Email'),city,
        ...(business?[text('company','Société',{orderable:false,render:(value,type,row)=>type==='display'?'<span class="contact-company"><span class="table-primary">'+esc(value==null||value===''?'—':value)+'</span>'+(row.position?'<span class="table-secondary">'+esc(row.position)+'</span>':'')+'</span>':[value,row.position].filter(Boolean).join(' · ')})]:[]),
        points,figure('lead_count','Réservations',count,bookings),lastBooking
      ];
      return [
        status,
        text('id','ID'),
        name,
        column('gender','Genre',{orderable:false,render:(value,type)=>{const label=gender(value);return type==='display'?'<span class="gender-indicator--'+(label==='Femme'?'female':label==='Homme'?'male':'unknown')+'">'+label+'</span>':label;}}),
        column('age','Âge',{orderable:false,className:'dt-right'}),
        column('birthday','Anniversaire',{orderable:false,render:(value,type)=>type==='display'||type==='export'?(value?window.TriplanNextFormat.numericDate(value):type==='display'?'—':''):value||''}),
        text('phone','Téléphone'),
        text('email','Email'),
        city,
        figure('booking_count','Réservations',count,bookings),
        figure('trip_count','Voyages',count),
        figure('revenue','Chiffre d’affaires',amount),
        points,
        lastBooking,
        column('source','Source',{orderable:false})
      ];
    },
    reach:row=>[business?row.company:'',row.phone,row.email].filter(Boolean).join(' · ')||'—',
    facts:row=>b2c?plural(row.trip_count,'voyage')+' · '+amount(row.revenue):plural(row.lead_count,'réservation')+' · '+count(row.reward_points)+' pts',
    canCreate:()=>!!(window.TriplanNextConfig||{}).creationTypes?.contact,
    createDefaults:()=>({contact_types:[segment]}),
  });

})();
