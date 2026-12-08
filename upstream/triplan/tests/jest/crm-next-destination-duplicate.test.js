/* « Dupliquer la destination » in CRM Next (#644): the classic dialog's new title and short title, sent through the
   unchanged triplan_creation_source and triplan_create_object requests by the shared creation dialog. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const reply=(data,status=200)=>({ok:status<400,status,json:async()=>(status<400?{success:true,data}:{success:false,data})});
let created,lose;
beforeEach(()=>{
  document.body.innerHTML='<button id="opener">Dupliquer</button>';document.querySelector('#opener').focus();
  window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'n'};
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
  window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeMotion={animate:jest.fn()};
  let keys=0;window.crypto.randomUUID=jest.fn(()=>'duplicate-key-'+String(++keys).padStart(8,'0'));
  created=[];lose=false;
  window.fetch=jest.fn(async(_url,{body})=>{
    const action=body.get('action');
    if(action==='triplan_creation_source')return reply({id:501,title:'Test — Atlas',short_title:'Atlas',date:'',featured:false});
    if(action==='triplan_create_object'){created.push({payload:JSON.parse(body.get('payload')),key:body.get('request_id'),type:body.get('type')});if(lose){lose=false;throw Error('connection lost');}return reply({id:600,type:'destination',message:'Destination créée.'});}
    return reply({message:'Inconnu'},422);
  });
  for(const name of ['create-wizards.js','destination-data.js','destinations.js'])window.eval(read(name));
  window.CrmCreate.configure({confirm:jest.fn(async()=>true),notify:jest.fn()});
});
afterEach(()=>{window.CrmCreate.destroy();delete window.CrmCreate;delete window.TriplanNextDestinations;delete window.PrototypeDestinations;delete window.fetch;});
const body=()=>document.querySelector('.next-create-body');
const submit=()=>document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));
const error=()=>document.querySelector('.next-create-error').textContent;
const value=name=>body().querySelector('[name="'+name+'"]').value;
const type=(name,text)=>{const item=body().querySelector('[name="'+name+'"]');item.value=text;item.dispatchEvent(new Event('input',{bubbles:true}));};

test('the dialog prefills both titles from the source and refuses a title left unchanged',async()=>{
  void window.CrmCreate.open('destination-duplicate',{defaults:{duplicate_source:501}});await flush();
  expect(document.querySelector('#next-create-title').textContent).toBe('Dupliquer la destination');
  expect(Object.fromEntries(fetch.mock.calls[0][1].body)).toMatchObject({action:'triplan_creation_source',type:'destination',source:'501'});
  expect(body().textContent).toContain('À partir de : Test — Atlas');expect(body().textContent).toContain('La fiche originale reste inchangée.');
  expect([value('title'),value('short_title')]).toEqual(['Test — Atlas (copie)','Atlas (copie)']);
  expect(document.querySelector('.next-create-form [type=submit]').textContent).toBe('Dupliquer');
  type('title','Test — Atlas');submit();await flush();expect(error()).toBe('Le nouveau titre doit être différent de l’original.');
  type('title','Test — Atlas printemps');type('short_title','Atlas ');submit();await flush();expect(error()).toBe('Le nouveau titre court doit être différent de l’original.');
  expect(created).toHaveLength(0);
});

test('an unconfirmed copy is retried with the same key and payload, then resolves the new destination',async()=>{
  const completion=window.CrmCreate.open('destination-duplicate',{defaults:{duplicate_source:501}});await flush();
  type('title','Test — Atlas printemps');type('short_title','Atlas printemps');lose=true;submit();await flush();
  expect(error()).toBe('Duplication non confirmée. Réessayez la confirmation.');expect(document.querySelector('.next-create-form [type=submit]').textContent).toBe('Réessayer la confirmation');
  type('title','Changé après la perte');submit();await flush();
  expect(created).toHaveLength(2);expect(created[1]).toEqual(created[0]);
  expect(created[0]).toEqual({type:'destination',key:'duplicate-key-00000001',payload:{duplicate_source:501,title:'Test — Atlas printemps',short_title:'Atlas printemps'}});
  await expect(completion).resolves.toMatchObject({id:600,message:'Destination dupliquée.'});
});
