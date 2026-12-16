/* « RH › Caisses » (#1373): transport of the accompagnateur cash ledger, through triplan_next_cash. The server checks
   the cash right on every operation and computes every amount; nothing here is stored in the browser. Each write
   carries a uuid made once per entry (`entry()`) and sent again on a retry, so an uncertain write can be repeated
   safely: the server answers `duplicate` for an entry it already has, which is a success. */
(() => {
  'use strict';
  const ACTION='triplan_next_cash';
  const session='Session indisponible. Reconnectez-vous.',unknown='Enregistrement non confirmé. Réessayez : la même saisie ne sera pas comptée deux fois.';
  const userId=value=>{const text=String(value??'');if(!/^[1-9]\d*$/.test(text))throw Error('Caisse invalide.');return text;};
  const entry=()=>{const id=window.crypto?.randomUUID?.();if(id)return id;const bytes=window.crypto.getRandomValues(new Uint8Array(16));return [...bytes].map(byte=>byte.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-');};
  async function request(operation,input,options={}){
    const write=!!options.write,lost=write?unknown:'Caisses indisponibles.',values={operation};
    Object.entries(input||{}).forEach(([key,value])=>{if(value!==undefined&&value!==null)values[key]=String(value);});
    try{return await window.CrmNextTransport.read(ACTION,values,options.signal,'POST',{write,object:true,messages:{session,origin:session,offline:lost,invalid:lost,uncertain:unknown,denied:'Accès aux caisses refusé.',failed:'Réponse indisponible.',incomplete:'Réponse incomplète.'}});}
    catch(error){if(error.uncertain)error.retry=true;throw error;}
  }
  function model(row){if(row?.kind!=='cash'||typeof row.solde!=='number')throw Error('Caisse incomplète.');userId(row.id);return {...row,detailsLoaded:true};}
  function written(result){if(!['accepted','duplicate'].includes(result?.result))throw Object.assign(Error('Réponse incomplète. Réessayez : la même saisie ne sera pas comptée deux fois.'),{uncertain:true,retry:true});return result;}
  async function list(options={}){const value=await request('list',{},options);if(!Array.isArray(value.rows)||!Array.isArray(value.pending)||typeof value.limite!=='number')throw Error('Liste des caisses incomplète.');return value;}
  const get=async(id,options={})=>model(await request('read',{user_id:userId(id)},options));
  async function history(id,offset,options={}){const value=await request('history',{user_id:userId(id),offset:Math.max(0,Number(offset)||0)},options);if(!Array.isArray(value.mouvements))throw Error('Mouvements incomplets.');return value;}
  async function trips(id,options={}){const value=await request('trips',{user_id:userId(id)},options);if(!Array.isArray(value.voyages))throw Error('Voyages indisponibles.');return value.voyages;}
  async function advance(values,options={}){const result=written(await request('advance',{uuid:values.uuid,user_id:userId(values.user_id),amount:values.amount,edition_id:values.edition_id||0,note:values.note||''},{...options,write:true}));return {...result,record:model(result.record)};}
  const confirm=async(uuid,movement,options={})=>written(await request('confirm',{uuid,movement},{...options,write:true}));
  async function limit(value,options={}){const result=await request('limit',{limit:value},{...options,write:true});if(typeof result?.limite!=='number')throw Object.assign(Error('Plafond non confirmé. Relisez la page.'),{uncertain:true});return result;}
  window.TriplanNextCash={list,get,history,trips,advance,confirm,limit,entry,model};
})();
