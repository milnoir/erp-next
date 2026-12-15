const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const identity=(extra={})=>({channel:'whatsapp',channel_label:'WhatsApp',address:'212600000961',display:'+212600000961',from_contact:true,choice:'',chosen:null,
  linked_by:'',linked_at:'',others:[{id:96103,name:'Yasmine Enfant'}],others_total:1,...extra});
const data=(items,extra={})=>({identities:items,shared:items.filter(item=>item.others_total>0).length,can_choose:true,...extra});
let host,openContact,transport,session;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';host=document.querySelector('[data-host]');
  openContact=jest.fn();session={draft:{}};
  transport=jest.fn();window.CrmNextTransport={read:transport};
  delete window.TriplanNextContactIdentities;window.eval(read('contact-identities.js'));
});
const mount=(value)=>window.TriplanNextContactIdentities.mount(host,{id:96102,...value},{openContact,getSession:()=>session});
const texts=selector=>[...host.querySelectorAll(selector)].map(node=>node.textContent.trim());
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));

test('the card lists the contact\'s shared addresses with the other contacts, and stays hidden when nothing is shared (#961)',()=>{
  const controller=mount({identities:data([identity(),{...identity(),channel:'email',channel_label:'Email',address:'nadia@example.com',display:'nadia@example.com',others:[],others_total:0}])});
  expect(host.hidden).toBe(false);
  expect(host.querySelector('h3').textContent).toBe('Identités 1');
  expect(texts('.identity-row .consent-channel')).toEqual(['WhatsApp+212600000961']);
  expect(texts('.identity-row .badge')).toEqual(['Partagé']);
  expect(texts('.identity-meta')).toEqual(['Aussi sur : Yasmine Enfant']);
  host.querySelector('[data-identity-contact="96103"]').click();
  expect(openContact).toHaveBeenCalledWith(96103);
  // More than five other contacts: the rest is counted.
  controller.sync({id:96102,identities:data([identity({others:[{id:1,name:'A'},{id:2,name:'B'}],others_total:9})])});
  expect(texts('.identity-meta')).toEqual(['Aussi sur : A, B et 7 autres']);
  // A record re-read without identities keeps the last ones; none shared: hidden.
  controller.sync({id:96102});
  expect(host.hidden).toBe(false);
  controller.sync({id:96102,identities:data([identity({others:[],others_total:0})])});
  expect(host.hidden).toBe(true);
  controller.sync({id:96102,identities:null});
  expect(host.hidden).toBe(true);
});

test('« Rattacher ici » makes this contact receive the shared address\'s messages, and can be undone (#961)',async()=>{
  transport.mockResolvedValueOnce(data([identity({choice:'here',linked_by:'Admin Triplan',linked_at:'2026-12-09T10:00:00+00:00'})]))
    .mockResolvedValueOnce(data([identity()]));
  const controller=mount({identities:data([identity()])});
  host.querySelector('[data-identity-link]').click();
  expect(controller.busy()).toBe(true);
  expect(host.querySelector('[data-identity-link]').disabled).toBe(true);
  await flush();
  expect(transport).toHaveBeenCalledWith('triplan_contact_identity',{operation:'link',contact_id:96102,channel:'whatsapp',address:'212600000961'},undefined,'POST',{write:true});
  expect(texts('.identity-row .badge')).toEqual(['Rattaché ici']);
  expect(texts('.identity-meta')).toEqual(['Aussi sur : Yasmine Enfant','Choisi par Admin Triplan le 09/12/2026']);
  expect(host.querySelector('[role="status"]').textContent).toBe('Rattaché à ce contact.');
  expect(document.activeElement).toBe(host.querySelector('[data-identity-unlink]'));
  expect(session.draft.identities.identities[0].choice).toBe('here');
  host.querySelector('[data-identity-unlink]').click();
  await flush();
  expect(transport.mock.calls[1][1].operation).toBe('unlink');
  expect(texts('.identity-row .badge')).toEqual(['Partagé']);
  expect(controller.busy()).toBe(false);
});

test('another contact\'s choice is shown; read-only records, other roles and failures (#961)',async()=>{
  const controller=mount({identities:data([identity({choice:'elsewhere',chosen:{id:96103,name:'Yasmine Enfant'}})])});
  expect(texts('.identity-row .badge')).toEqual(['Rattaché à Yasmine Enfant']);
  expect(host.querySelector('[data-identity-link]')).not.toBeNull();
  controller.sync({id:96102,readOnly:true,identities:data([identity()])});
  expect(host.querySelector('[data-identity-link]')).toBeNull();
  controller.sync({id:96102,identities:data([identity()],{can_choose:false})});
  expect(host.querySelector('[data-identity-link]')).toBeNull();
  controller.sync({id:96102,identities:data([identity()])});
  transport.mockRejectedValueOnce(new Error('Accès refusé ou session expirée. Rechargez la page.'));
  host.querySelector('[data-identity-link]').click();
  await flush();
  expect(texts('.identity-error')).toEqual(['Accès refusé ou session expirée. Rechargez la page.']);
  expect(texts('.identity-row .badge')).toEqual(['Partagé']);
});
