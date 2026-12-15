/* Live provider transport (#645): the classic Prestataires list projection, a read of every saved provider field and section saves. */
(() => {
  'use strict';
  const nativeFetch=window.fetch.bind(window);
  const array=value=>Array.isArray(value)?value:[];
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const id=value=>{const number=Number(value);if(!Number.isSafeInteger(number)||number<1)throw Error('Prestataire invalide.');return number;};
  // Stored amounts are decimal strings; an empty string means « not set » and 0 stays 0.
  const amount=value=>value==null||value===''||typeof value==='boolean'?null:Number.isFinite(Number(value))?Number(value):null;
  const text=value=>String(value??'');
  const failure=(message,extra={})=>Object.assign(Error(message),extra);
  async function request(action,input={},options={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw Error('Session indisponible. Reconnectez-vous.');
    // Attachments travel as multipart convention_files[], as in the classic panel.
    const files=array(options.files),body=files.length?new FormData():new URLSearchParams();body.set('action',action);body.set('nonce',options.nonce||config.nonce);
    Object.entries(input).forEach(([key,value])=>{if(value!==undefined)body.set(key,typeof value==='object'?JSON.stringify(value):String(value));});
    files.forEach(file=>body.append('convention_files[]',file,file.name));
    const unsure=options.write?{saved:true,uncertain:true}:{};
    let response,result;
    try{response=await nativeFetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal:options.signal});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!options.write)throw error;throw failure(options.write?'Enregistrement non confirmé. Relisez le prestataire avant de réessayer.':'Prestataire indisponible. Réessayez.',{cause:error,...unsure});}
    if(!response.ok||result?.success!==true)throw failure(result?.data?.message||'Accès refusé ou réponse indisponible.',{status:response.status,code:result?.data?.code,...(options.write&&(response.status>=500||result?.data?.uncertain||typeof result?.success!=='boolean')?unsure:{})});
    if(!result.data||typeof result.data!=='object')throw failure('Réponse incomplète.',unsure);
    return result.data;
  }
  const product=row=>({id:text(row?.id),name:text(row?.name),group:text(row?.group)});
  const score=value=>{const raw=object(value),number=amount(raw.value);return {value:number,editions:Math.max(0,Number(raw.editions)||0),responses:Math.max(0,Number(raw.responses)||0)};};
  function model(raw){
    if(!raw||typeof raw!=='object')throw Error('Prestataire incomplet.');
    const record=JSON.parse(JSON.stringify(raw)),key=id(record.id),revision=record.revisions?.[key];
    if(typeof record.version!=='string'||!record.version||revision==null||!Number.isSafeInteger(Number(revision)))throw Error('Version du prestataire indisponible.');
    const pricing=object(record.pricing),company=object(record.company),rules=object(record.applicability);
    return {...record,id:key,name:text(record.name)||'Prestataire n° '+key,type:text(record.type),typeLabel:text(record.typeLabel)||'Type à préciser',status:text(record.status),
      active:record.active!==false,city:text(record.city),email:text(record.email),phone:text(record.phone),invoice:record.invoice===true,notes:text(record.notes),
      score:score(record.score),commentsCount:Math.max(0,Number(record.commentsCount)||0),convention:text(record.convention),
      contacts:array(record.contacts).map(row=>({id:id(row?.id),role:text(row?.role),name:text(row?.name),email:text(row?.email),phone:text(row?.phone),driverScore:score(row?.driverScore)})),
      files:array(record.files).map(row=>({id:id(row?.id),name:text(row?.name),size:Math.max(0,Number(row?.size)||0),url:text(row?.url)})),
      applicability:{mode:rules.mode==='selected'?'selected':'all',targets:array(rules.targets).map(product),exclusions:array(rules.exclusions).map(product)},
      pricing:{type:['fixed','product','conditional'].includes(pricing.type)?pricing.type:'fixed',perPerson:pricing.perPerson===true,fixed:amount(pricing.fixed),default:amount(pricing.default),approximate:amount(pricing.approximate),
        maxCapacity:amount(pricing.maxCapacity),capacities:array(pricing.capacities).map(Number).filter(Number.isFinite),
        conditions:array(pricing.conditions).map(row=>({condition:text(row?.condition),price:amount(row?.price)})),
        products:array(pricing.products).map(row=>({...product(row),price:amount(row?.price)})),
        capacityPrices:array(pricing.capacityPrices).map(row=>({...product(row),prices:array(row?.prices).map(cell=>({capacity:Number(cell?.capacity),price:amount(cell?.price)})).filter(cell=>Number.isFinite(cell.capacity))}))},
      company:{enabled:company.enabled===true,...Object.fromEntries(['legalName','ice','address','rib','bank','rc','taxId','cnss'].map(name=>[name,text(company[name])]))},
      // Accommodations only: the room map with its own version (#1164); room-map.js normalizes its nodes.
      rooms:record.rooms&&typeof record.rooms==='object'?{version:text(record.rooms.version),nodes:array(record.rooms.nodes)}:null,
      canEdit:record.canEdit===true,canManage:record.canManage===true,canTrash:record.canTrash===true,revisions:{[key]:Number(revision)},
      // Stored rules and prices as the classic editors expect them (editors only).
      edit:record.edit&&typeof record.edit==='object'?{applicability:object(record.edit.applicability),pricing:object(record.edit.pricing)}:null,
      choices:{types:array(record.choices?.types).map(row=>({value:text(row?.value),label:text(row?.label)})).filter(row=>row.value),places:array(record.choices?.places).map(text).filter(Boolean),roles:array(record.choices?.roles).map(text).filter(Boolean)}};
  }
  async function provider(key,options={}){return model((await request('triplan_next_provider',{operation:'read',id:id(key)},options)).provider);}
  async function list(options={}){return request('triplan_next_provider_collection',{operation:'list'},options);}
  async function saveSection(key,section,patch,{version,claims,files=[],signal}={}){
    key=id(key);const claim=claims?.[key];
    if(!claim?.token||claim.revision==null||!Number.isSafeInteger(Number(claim.revision))||!version)throw failure('Reprenez la modification de ce prestataire.',{status:409});
    const result=await request('triplan_next_provider',{operation:'save',id:key,section,patch,version,_crm_presence:{[key]:claim}},{signal,write:true,files});
    try{return model(result.provider);}catch(error){throw failure('Enregistrement reçu, mais le prestataire doit être relu.',{saved:true,uncertain:true,cause:error});}
  }
  // Linked contacts: the classic panel search (name, e-mail or phone; 20 results).
  async function searchContacts(term,options={}){
    return array((await request('prestataire_search_contacts',{q:String(term||'')},options)).contacts).map(row=>({id:id(row?.contact_id),name:text(row?.name),email:text(row?.email),phone:text(row?.phone)}));
  }
  async function presence(operation,values={},options={}){
    const nonce=window.TriplanNextConfig?.presenceNonce;if(!nonce)throw Error('Session de modification indisponible. Reconnectez-vous.');
    return request('triplan_record_presence',{operation,...values},{...options,nonce});
  }
  // The product catalogue of the classic applicability endpoint, the only classic read the shared editors make.
  async function catalog(options={}){return request('triplan_prestataire_applicability',{operation:'catalog'},options);}
  window.TriplanNextProviders={provider,read:provider,list,presence,model,saveSection,searchContacts,catalog};
})();
