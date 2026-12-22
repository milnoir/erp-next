/* « RH › Employés » (#1368, exits #1369): transport of the private employee files, through triplan_next_employees. The server checks
   the HR right (page rh.employees and action hr.files) on every operation and download; nothing here is stored in the
   browser. Each write names the file's version: a change made elsewhere in between is refused (409). An uncertain write
   is also `saved`: the record asks for a re-read before anything else. */
(() => {
  'use strict';
  const ACTION='triplan_next_employees';
  const session='Session indisponible. Reconnectez-vous.',unknown='Enregistrement non confirmé. Relisez la fiche avant de réessayer.';
  const userId=value=>{const text=String(value??'');if(!/^[1-9]\d*$/.test(text))throw Error('Fiche employé invalide.');return text;};
  async function request(operation,input,options={}){
    const write=!!options.write,lost=write?unknown:'Fiches employés indisponibles.';
    let values=input;
    if(input instanceof FormData)input.set('operation',operation);
    else{values={operation};Object.entries(input||{}).forEach(([key,value])=>{if(value!==undefined)values[key]=typeof value==='object'?JSON.stringify(value):value;});}
    try{return await window.CrmNextTransport.read(ACTION,values,options.signal,'POST',{write,object:true,messages:{session,origin:session,offline:lost,invalid:lost,uncertain:unknown,denied:'Accès aux fiches employés refusé.',failed:'Réponse indisponible.',incomplete:'Réponse incomplète.'}});}
    catch(error){if(error.uncertain)error.saved=true;throw error;}
  }
  function model(row){if(row?.kind!=='employee'||typeof row.version!=='string'||!row.version)throw Error('Fiche employé incomplète.');userId(row.id);return {...row,detailsLoaded:true};}
  // A write the server accepted but whose answer is unreadable: possibly saved.
  function written(result){try{return model(result);}catch(error){throw Object.assign(Error('Modification reçue. Relisez la fiche pour confirmer son état.'),{uncertain:true,saved:true,cause:error});}}
  async function list(options={}){const value=await request('list',{},options);if(!Array.isArray(value.rows)||!value.statuses||!value.contracts)throw Error('Liste des employés incomplète.');return value;}
  const get=async(id,options={})=>model(await request('read',{user_id:userId(id)},options));
  const save=async(id,section,values,version,options={})=>written(await request('save',{user_id:userId(id),section,values,version},{...options,write:true}));
  async function upload(id,kind,file,version,options={}){const form=new FormData();form.set('user_id',userId(id));form.set('document_kind',kind);form.set('version',version);form.set('file',file,file.name);return written(await request('upload',form,{...options,write:true}));}
  const remove=async(id,documentId,version,options={})=>written(await request('remove',{user_id:userId(id),document_id:documentId,version},{...options,write:true}));
  // Records, changes or (both empty) cancels the exit (#1369); a date already reached closes the account at once.
  const leave=async(id,date,reason,version,options={})=>written(await request('exit',{user_id:userId(id),exit_date:date,exit_reason:reason,version},{...options,write:true}));
  // The base salary from a day on (#1568): one already starting that day is replaced, the others stay as the history.
  const salary=async(id,from,amount,version,options={})=>written(await request('salary',{user_id:userId(id),from,amount,version},{...options,write:true}));
  const removeSalary=async(id,from,version,options={})=>written(await request('remove_salary',{user_id:userId(id),from,version},{...options,write:true}));
  window.TriplanNextEmployees={list,get,save,upload,remove,salary,removeSalary,exit:leave,model};
})();
