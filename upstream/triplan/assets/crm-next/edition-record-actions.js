/* « Dupliquer » and « Annuler l’édition » from a CRM Next edition record (#642), as the classic edition panel
   (assets/js/admin/creation/panels.js and assets/js/admin/editions/cancellation.js). The requests are unchanged:
   triplan_create_object, where ObjectDuplication keeps the copy rules and CreationService its durable receipt, and
   triplan_cancel_edition, where EditionCancellation keeps the edition lock, the version check and the lead reorientation. */
(() => {
  'use strict';
  if(window.TriplanNextEditionRecordActions||!window.CrmCreate?.register||!window.TriplanNextEditions)return;
  const data=window.TriplanNextEditions,DUPLICATE='edition-duplicate';
  // French plural: 0 and 1 are singular.
  const count=(value,one,many)=>{const number=Number(value)||0;return number+' '+(number>1?many:one);};
  const element=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;};

  // The creation dialog keeps the busy state, the abandon confirmation and the request key: an unconfirmed answer is
  // retried with the same key, so the server's receipt returns the first copy instead of making a second one.
  window.CrmCreate.register(DUPLICATE,{
    title:'Dupliquer une édition',submit:'Dupliquer',
    defaults:()=>({duplicate_source:0,date:''}),
    load:(signal,values)=>data.duplicateSource(values.duplicate_source,{signal}),
    render({state,body,node,field}){
      const source=state.metadata;
      body.append(node('p','next-create-lookup-state','À partir de : '+source.title),
        node('p','next-create-lookup-state','Les informations enregistrées et le statut sont conservés. Les réservations, paiements, dépenses et historiques restent sur l’original.'+(source.featured?' L’original reste l’édition phare.':'')));
      const grid=node('div','field-grid');body.append(grid);
      // The date control hides its native input, where the browser cannot show its own message: payload() names the missing date.
      field(grid,'Nouvelle date de départ','date',{type:'date',required:true}).required=false;
    },
    payload({values,metadata}){
      if(!values.date)throw Error('Choisissez une date de départ.');
      if(values.date===metadata.date)throw Error('Choisissez une date différente de celle de l’original.');
      return {duplicate_source:Number(values.duplicate_source),date:values.date};
    },
    async create(payload,key){
      try{const result=await data.create(payload,{requestId:key});return {...result,message:'Édition dupliquée.'};}
      // A refusal changed nothing, except a 409: the creation lock was busy or a receipt needs checking. Keep the key.
      catch(error){if(error.name==='AbortError')throw error;throw Object.assign(error,{uncertain:error.uncertain===true||error.status===409});}
    }
  });
  const duplicate=(id,{returnFocus}={})=>window.CrmCreate.open(DUPLICATE,{defaults:{duplicate_source:Number(id)},returnFocus});

  function impact(preview){
    if(!Number(preview.leads))return 'Aucun lead n’est lié à cette édition.';
    if(!Number(preview.confirmed))return count(preview.leads,'lead lié','leads liés')+', aucun confirmé.';
    return count(preview.confirmed,'lead confirmé passera','leads confirmés passeront')+' à « En cours » sur '+count(preview.leads,'lead lié','leads liés')+'.';
  }
  // The preview counts the linked and confirmed leads and returns the version the cancellation must match. A cancellation
  // stopped part way (cancelled, not completed) is finished by the same request.
  async function cancel(id,{guardedAction,notify}){
    const preview=await data.cancelPreview(id);
    if(preview.completed){notify('Cette édition est déjà annulée.');return false;}
    const content=element('div','edition-cancel-notes');
    if(Number(preview.leads))content.append(element('p','','Le motif « Plan annulé » sera renseigné sur chaque lead lié. Les autres statuts et les paiements seront conservés.'));
    content.append(element('p','','La vente et le paiement seront fermés pour cette édition.'));
    const finishing=preview.canceled===true;
    if(!await window.CrmConfirm.open({title:finishing?'Terminer l’annulation ?':'Annuler cette édition ?',message:impact(preview),content,
      details:[{label:'Édition',value:String(preview.edition||'#'+id)}],cancelLabel:'Retour',confirmLabel:finishing?'Terminer l’annulation':'Annuler l’édition',danger:true}))return false;
    const result=await guardedAction(id,()=>data.cancel(id,{version:preview.version}));
    notify(result?.message||'Édition annulée.');
    return true;
  }

  window.TriplanNextEditionRecordActions={duplicate,cancel};
})();
