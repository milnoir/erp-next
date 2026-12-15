/* « Codes promo » (#653): the classic /CRM/travel-promotions codes read and written through triplan_travel_promotions
   (TravelPromotionRequests), which validates and saves with the classic page's rules (TravelPromotionAdmin). Each code
   carries its version: a change or an archive sent with an older one answers 409. A write whose answer is lost is
   uncertain: the code stays locked until it is read again. Discounts are computed at booking time, on the server. */
(() => {
  'use strict';
  const ACTION='triplan_travel_promotions',STATES=['active','scheduled','inactive','expired','archived'];
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const FIELDS=['promotion_name','promotion_code','promotion_type','promotion_value','promotion_scope','promotion_start_date','promotion_end_date','promotion_usage_limit','promotion_first_order_only','promotion_card_only','promotion_active'];
  async function request(values,{signal,write=false}={}){
    try{return await window.TriplanNextActions.request(ACTION,values,undefined,{signal});}
    catch(error){
      if(!write){if(error.name==='AbortError')throw error;throw fail(error.message||'Codes promo indisponibles. Réessayez.',{status:error.status});}
      // A refusal (validation, version, access) is certain; a lost or failed answer may hide a saved change.
      if(error.confirmed)throw fail(error.message,{status:error.status,code:error.code});
      throw fail('Enregistrement non confirmé. Actualisez les codes avant de réessayer.',{uncertain:true,status:error.status});
    }
  }
  const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?String(value):'';
  function model(raw){
    const id=Number(raw?.id);
    if(!Number.isSafeInteger(id)||id<1||typeof raw.version!=='string'||!raw.version)throw fail('Un code promo reçu est invalide.');
    return {id,kind:'promotion',name:String(raw.name||'').trim()||'Code #'+id,code:String(raw.code||''),type:raw.type==='flat'?'flat':'percent',value:Number(raw.value)||0,
      scope:String(raw.scope||'both'),start_date:date(raw.start_date),end_date:date(raw.end_date),usage_limit:Math.max(0,Number(raw.usage_limit)||0),usage_count:Math.max(0,Number(raw.usage_count)||0),
      first_order_only:raw.first_order_only===true,card_only:raw.card_only===true,active:raw.active===true,archived:raw.archived===true,
      state:STATES.includes(raw.state)?raw.state:'inactive',legacy:raw.legacy===true,version:raw.version,detailsLoaded:true};
  }
  // A code opened (or its « Autres actions ») right after the list reuses it for ten seconds; a change forgets it.
  let recent=null;
  async function list({signal}={}){
    const data=await request({operation:'list'},{signal});
    if(!Array.isArray(data.records))throw fail('Codes promo indisponibles. Réessayez.');
    const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    const stats=object(data.stats),scopes=object(data.scopes);
    const result={records:data.records.map(model),scopes:Object.fromEntries(Object.entries(scopes).map(([key,label])=>[key,String(label)])),loyalty:data.loyalty===true,
      stats:{total:Number(stats.total)||0,active:Number(stats.active)||0,scheduled:Number(stats.scheduled)||0,used:Number(stats.used)||0}};
    recent={at:Date.now(),result};return result;
  }
  async function get(id,{signal}={}){
    id=Number(id);const records=(recent&&Date.now()-recent.at<10000?recent.result:await list({signal})).records,found=records.find(row=>row.id===id);
    if(!found)throw fail('Ce code promo n’est plus dans la liste.',{status:404});
    return found;
  }
  const scopes=()=>recent?.result.scopes||{};
  // The classic form's fields: a new code without id, a change with the version it was read with.
  async function save(values,record=null){
    const body={operation:'save'};for(const name of FIELDS)body[name]=String(values?.[name]??'');
    if(record){body.id=String(record.id);body.version=record.version;}
    recent=null;return model((await request(body,{write:true})).record);
  }
  async function archive(record){recent=null;return model((await request({operation:'archive',id:String(record.id),version:record.version},{write:true})).record);}
  window.TriplanNextTravelPromotions={list,get,save,archive,model,scopes,FIELDS};
})();
