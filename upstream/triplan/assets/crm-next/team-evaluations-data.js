/* « Évaluations équipe » (#648): the classic /CRM/team-evaluations requests, unchanged (TeamEvaluations::request(),
   triplan_team_evaluations). The list answers every evaluation still shown, with can_moderate (administrators); a record
   is read from that list. Moderation and deletion send the evaluation's version: an evaluation changed elsewhere answers
   409. A write whose answer is lost is uncertain: the record stays locked until it is read again. */
(() => {
  'use strict';
  const ACTION='triplan_team_evaluations',PHASES={sending:'Envoi à vérifier',accepted:'Accepté par WhatsApp',sent:'Envoyé',failed:'Échec à vérifier'};
  const fail=(message,details={})=>Object.assign(Error(message),details);
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  const array=value=>Array.isArray(value)?value:[];
  const validId=value=>{const id=Number(value);if(!Number.isSafeInteger(id)||id<1)throw fail('Évaluation invalide.');return id;};
  async function request(operation,input={},{signal,write=false}={}){
    const config=window.TriplanNextConfig||{},url=new URL(config.ajaxUrl||'',location.href);
    if(!config.ajaxUrl||!config.nonce||url.origin!==location.origin)throw fail('Session indisponible. Reconnectez-vous.');
    const body=new URLSearchParams({action:ACTION,operation,nonce:config.nonce});
    if(input.id)body.set('id',String(input.id));if(input.payload)body.set('payload',JSON.stringify(input.payload));
    let response,result;
    try{response=await fetch(url.href,{method:'POST',credentials:'same-origin',cache:'no-store',body,signal});result=await response.json();}
    catch(error){if(error.name==='AbortError'&&!write)throw error;throw fail(write?'Enregistrement non confirmé. Actualisez l’évaluation avant de réessayer.':'Évaluations équipe indisponibles. Réessayez.',write?{uncertain:true}:{});}
    if(!response.ok||result?.success!==true)throw fail(result?.data?.message||(write?'Enregistrement impossible. Réessayez.':'Évaluations équipe indisponibles. Réessayez.'),{status:response.status,...(write&&response.status>=500?{uncertain:true}:{})});
    if(!result.data||typeof result.data!=='object')throw fail('Réponse incomplète.',write?{uncertain:true}:{});
    return result.data;
  }
  // As the classic « WhatsApp » column: the reminder's phase, else the first message's.
  function delivery(row){
    if(row.state==='submitted')return 'Terminée';
    const message=object(row.messages).reminder||object(row.messages).first;
    return message?PHASES[message.phase]||'En attente':'En attente du modèle ou de l’heure d’envoi';
  }
  // WordPress titles arrive with HTML entities (« Atlas &#8211; … »); the views escape plain text.
  const plain=value=>{const node=document.createElement('textarea');node.innerHTML=String(value??'');return node.value;};
  function model(raw,canModerate=false){
    const id=validId(raw?.id);
    if(!['pending','submitted'].includes(raw.state)||typeof raw.version!=='string'||!raw.version)throw fail('Une évaluation reçue est invalide.');
    const row={id,kind:'team-evaluation',edition_id:Math.max(0,Number(raw.edition_id)||0),edition:plain(raw.edition||''),member:plain(raw.member||'Ancien membre'),user_id:Math.max(0,Number(raw.user_id)||0),
      version:raw.version,url:String(raw.url||''),state:raw.state,
      // The classic panel shows the enabled questions only.
      questions:array(object(raw.form).questions).filter(question=>question?.enabled&&question.name).map(question=>({name:String(question.name),label:String(question.label||question.name),type:String(question.type||'text'),scope:String(question.scope||'general')})),
      answers:object(raw.answers),provider_answers:object(raw.provider_answers),driver_answers:object(raw.driver_answers),scores:object(raw.scores),driver_scores:object(raw.driver_scores),
      providers:array(raw.providers).map(item=>({id:Number(item?.id)||0,name:plain(item?.name||'')})).filter(item=>Number.isSafeInteger(item.id)&&item.id>0),
      drivers:array(raw.drivers).map(item=>({key:String(item?.key||''),name:plain(item?.name||''),provider:plain(item?.provider||'')})).filter(item=>item.key),
      ignored:raw.ignored===true,ignored_providers:array(raw.ignored_providers).map(Number).filter(value=>Number.isSafeInteger(value)&&value>0),ignored_drivers:array(raw.ignored_drivers).map(String),
      submitted_at:Math.max(0,Number(raw.submitted_at)||0),messages:object(raw.messages),canModerate:canModerate===true};
    return {...row,name:row.member,delivery:delivery(row),detailsLoaded:true};
  }
  // A record opened (or its « Autres actions ») right after the list reuses it for ten seconds; a change forgets it.
  let recent=null;
  async function list({signal}={}){
    const data=await request('list',{},{signal});if(!Array.isArray(data.rows))throw fail('Évaluations équipe indisponibles. Réessayez.');
    const canModerate=data.can_moderate===true,result={rows:data.rows.map(row=>model(row,canModerate)),canModerate};recent={at:Date.now(),result};return result;
  }
  async function get(id,{signal}={}){
    id=validId(id);const rows=(recent&&Date.now()-recent.at<10000?recent.result:await list({signal})).rows,row=rows.find(item=>item.id===id);
    if(!row)throw fail('Cette évaluation n’est plus dans la liste.',{status:404});
    return row;
  }
  // The server keeps the answers; it only records what counts in the provider and driver scores.
  async function moderate(id,{ignored,ignored_providers,ignored_drivers,version}){
    const payload={ignored:ignored===true,ignored_providers:array(ignored_providers).map(Number),ignored_drivers:array(ignored_drivers).map(String),version:String(version||'')};
    recent=null;return model(await request('moderate',{id:validId(id),payload},{write:true}),true);
  }
  // A soft delete: its notes leave the scores, a blacklist request it made is kept. Deleting it again answers success.
  async function remove(id,version){recent=null;await request('delete',{id:validId(id),payload:{version:String(version||'')}},{write:true});return true;}
  window.TriplanNextTeamEvaluations={list,get,moderate,remove,model,delivery};
})();
