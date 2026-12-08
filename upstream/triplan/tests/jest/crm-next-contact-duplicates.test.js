const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
const raw={id:7,first_name:'Nadia',last_name:'Test',email:'nadia@example.test',email_not_owner:false,status:'client',status_label:'Client',phone:'+212600000001',city:'Rabat',adress:'1 rue Test',birthday:'',gender:'F',blacklist:false,lead_count:2,reward_points:75};
const duplicate=(extra={})=>({id:9,first_name:'Nadia',last_name:'Test',email:'n.test@example.test',email_not_owner:false,status:'new',status_label:'Nouveau',phone:'+212600000001',city:'Casablanca',address:'',birthday:'16/04/1995',gender:'Femme',blacklist:false,lead_count:1,last_lead_date:'02/11/2026',reward_points:120,match_score:96.4,...extra});
const record=(extra={})=>({id:7,name:'Nadia Test',raw,leadCount:2,rewardPoints:75,readOnly:false,duplicates:[duplicate(),duplicate({id:11,email:'',city:'',status_label:'Client',status:'client',match_score:88,lead_count:0,last_lead_date:'',reward_points:0})],...extra});
let host,request,guarded,confirm,notify,changed,guard;

beforeEach(()=>{
  document.body.innerHTML='<section class="card" data-host hidden></section>';host=document.querySelector('[data-host]');
  window.TriplanNextConfig={canManageRecords:true};
  request=jest.fn(async action=>action==='merge_contact_duplicate'?{message:'Contacts fusionnes',contact_id:7,removed_contact_id:9}:{message:'La paire sera ignoree par la detection de doublons'});
  guarded=jest.fn(async callback=>callback({7:{token:'lease',revision:3}}));
  confirm=jest.fn(async()=>true);window.CrmConfirm={open:confirm};
  notify=jest.fn();changed=jest.fn(async()=>{});guard=jest.fn(()=>({open:false,blocked:''}));
  window.TriplanNextEditor={claims:jest.fn(async()=>({7:{token:'lease',revision:3},9:{token:'lease',revision:5}}))};
  delete window.TriplanNextContactDuplicates;window.eval(read('contact-duplicates.js'));
});
const mount=(value=record(),extra={})=>window.TriplanNextContactDuplicates.mount(host,value,{request,guardedAction:guarded,notify,onDuplicatesChanged:changed,duplicateGuard:guard,openContact:jest.fn(),...extra});

test('the card lists the classic duplicates and opens each one in its tab (#637)',()=>{
  const openContact=jest.fn();mount(record(),{openContact});
  expect(host.hidden).toBe(false);
  expect(host.querySelector('h3').textContent).toBe('Doublons possibles');
  expect(host.querySelector('[data-duplicates-count]').textContent).toBe('2');
  const first=host.querySelector('.duplicate-item');
  expect(first.querySelector('.duplicate-name').textContent).toBe('Nadia Test');
  expect(first.querySelector('.duplicate-id').textContent).toBe('#9');
  expect(first.querySelector('.duplicate-score').textContent).toBe('96 %');
  expect([...first.querySelectorAll(':scope > small')].map(node=>node.textContent)).toEqual(['Nouveau · n.test@example.test · +212600000001 · Casablanca','1 réservation · dernière le 02/11/2026 · 120 pts']);
  expect(host.querySelectorAll('.duplicate-item')[1].querySelector(':scope > small:last-of-type').textContent).toBe('0 réservation · 0 pts');
  first.querySelector('[data-duplicate-open]').click();
  expect(openContact).toHaveBeenCalledWith(9);
});

test('no duplicates or an unloaded history hide the card; users without merge rights only read',()=>{
  const controller=mount(record({duplicates:undefined}));
  expect(host.hidden).toBe(true);
  controller.sync(record({duplicates:[]}));expect(host.hidden).toBe(true);
  window.TriplanNextConfig={canManageRecords:false};
  controller.sync(record());
  expect(host.hidden).toBe(false);
  expect(host.querySelector('[data-duplicate-merge],[data-duplicate-unlink]')).toBeNull();
});

test('conflicts follow the classic rule: both sides filled and different',()=>{
  const conflicts=window.TriplanNextContactDuplicates.conflicts;
  expect(conflicts(raw,duplicate()).map(field=>[field.key,field.current,field.duplicate])).toEqual([
    ['email','nadia@example.test','n.test@example.test'],['status','Client','Nouveau'],['city','Rabat','Casablanca']]);
  // Empty sides, equal values in another case and the « adress » spelling are not conflicts; gender values are named.
  expect(conflicts(raw,duplicate({email:'NADIA@example.test',status:'client',city:'',address:'2 rue Test'})).map(field=>field.key)).toEqual(['address']);
  expect(conflicts({...raw,gender:'M'},duplicate({gender:'F',email:raw.email,status:'client',city:'Rabat'})).map(field=>[field.key,field.current,field.duplicate])).toEqual([['gender','Homme','Femme']]);
  expect(conflicts({...raw,gender:'female'},duplicate({gender:'Femme',email:raw.email,status:'client',city:'Rabat'}))).toEqual([]);
  // The email ownership marker travels with the address; a blacklist is compared as a flag.
  expect(conflicts(raw,duplicate({email:raw.email,email_not_owner:true,status:'client',city:'Rabat'})).map(field=>field.duplicate)).toEqual(['nadia@example.test — non-propriétaire de cet email']);
  expect(conflicts({...raw,blacklist:true,blacklist_reason:'A'},duplicate({email:raw.email,status:'client',city:'Rabat',blacklist:true,blacklist_reason:'B'})).map(field=>[field.key,field.current,field.duplicate])).toEqual([['blacklist_reason','A','B']]);
});

test('the merge keeps the current record by default and sends each choice with both leases',async()=>{
  guard.mockReturnValue({open:true,blocked:''});
  mount();
  host.querySelector('[data-duplicate-merge="9"]').click();
  const builder=host.querySelector('#'+host.querySelector('[data-duplicate-merge="9"]').getAttribute('aria-controls'));
  expect(host.querySelector('[data-duplicate-merge="9"]').getAttribute('aria-expanded')).toBe('true');
  expect([...builder.querySelectorAll('.merge-side strong')].map(node=>node.textContent)).toEqual(['Nadia Test','Nadia Test']);
  expect([...builder.querySelectorAll('.merge-side span')].map(node=>node.textContent)).toEqual(['2 réservations · 75 pts','1 réservation · 120 pts']);
  expect([...builder.querySelectorAll('legend')].map(node=>node.textContent)).toEqual(['Email','Statut','Ville']);
  expect([...builder.querySelectorAll('input:checked')].map(input=>input.value)).toEqual(['target','target','target']);
  const city=builder.querySelector('input[data-merge-field="city"][value="source"]');city.checked=true;city.dispatchEvent(new Event('change',{bubbles:true}));
  host.querySelector('[data-merge-submit="9"]').click();await settle();
  expect(guard).toHaveBeenCalledWith(9,{leads:true});
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Fusionner ces deux contacts ?',confirmLabel:'Fusionner',danger:true,
    details:[{label:'Fiche gardée',value:'#7 Nadia Test'},{label:'Doublon',value:'#9 Nadia Test'},{label:'Choix du doublon',value:'Ville'}]}));
  expect(guarded).toHaveBeenCalledWith(expect.any(Function),{refresh:true});
  expect(request).toHaveBeenCalledWith('merge_contact_duplicate',{contact_id:7,duplicate_id:9,choices:JSON.stringify({email:'target',status:'target',city:'source'})},{7:{token:'lease',revision:3},9:{token:'lease',revision:5}});
  expect(notify).toHaveBeenCalledWith('Contacts fusionnés.');
  expect(changed).toHaveBeenCalledWith({removed:9});
  expect([...host.querySelectorAll('.duplicate-id')].map(node=>node.textContent)).toEqual(['#11']);
});

test('a merge without conflicts says so; a declined confirmation writes nothing',async()=>{
  mount();
  host.querySelector('[data-duplicate-merge="11"]').click();
  expect(host.querySelector('.merge-builder').textContent).toContain('Aucun conflit à arbitrer. La fiche actuelle est gardée et récupère les informations manquantes du doublon.');
  confirm.mockResolvedValueOnce(false);
  host.querySelector('[data-merge-submit="11"]').click();await settle();
  expect(confirm.mock.calls[0][0].details[2]).toEqual({label:'Choix du doublon',value:'Aucun'});
  expect(guarded).not.toHaveBeenCalled();
  host.querySelector('[data-merge-cancel]').click();
  expect(host.querySelector('.merge-builder')).toBeNull();
  expect(document.activeElement).toBe(host.querySelector('[data-duplicate-merge="11"]'));
});

test('the dissociation asks first and sends only the open contact lease when the duplicate is closed',async()=>{
  mount();
  host.querySelector('[data-duplicate-unlink="11"]').click();await settle();
  expect(guard).toHaveBeenCalledWith(11,{leads:false});
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({title:'Dissocier ce doublon ?',confirmLabel:'Dissocier',details:[{label:'Doublon',value:'#11 Nadia Test'}]}));
  expect(window.TriplanNextEditor.claims).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith('unlink_contact_duplicate',{contact_id:7,duplicate_id:11},{7:{token:'lease',revision:3}});
  expect(notify).toHaveBeenCalledWith('Ce doublon ne sera plus proposé.');
  expect(changed).toHaveBeenCalledWith({removed:0});
  expect(host.querySelectorAll('.duplicate-item')).toHaveLength(1);
});

test('open drafts of the duplicate, a read-only record and refused writes stop the action with a message',async()=>{
  guard.mockReturnValueOnce({open:true,blocked:'Enregistrez ou annulez d’abord les modifications ouvertes du contact #9.'});
  const controller=mount();
  host.querySelector('[data-duplicate-unlink="9"]').click();await settle();
  expect(confirm).not.toHaveBeenCalled();
  expect(host.querySelector('[data-duplicates-feedback]').textContent).toBe('Enregistrez ou annulez d’abord les modifications ouvertes du contact #9.');

  controller.sync(record({readOnly:true}));
  host.querySelector('[data-duplicate-merge="9"]').click();
  expect(host.querySelector('[data-merge-submit="9"]').disabled).toBe(true);
  expect(host.querySelector('[data-duplicate-unlink="9"]').disabled).toBe(true);
  expect(host.querySelector('.merge-locked').textContent).toBe('Enregistrez ou reprenez la main sur cette fiche pour fusionner.');

  controller.sync(record());
  guarded.mockRejectedValueOnce(Object.assign(Error('<b>Test</b> modifie cette fiche.'),{status:409}));
  host.querySelector('[data-merge-submit="9"]').click();await settle();
  const feedback=host.querySelector('[data-duplicates-feedback]');
  expect(feedback.innerHTML).toBe('&lt;b&gt;Test&lt;/b&gt; modifie cette fiche.');
  expect(feedback.dataset.tone).toBe('error');
  expect(changed).not.toHaveBeenCalled();
  expect(host.querySelectorAll('.duplicate-item')).toHaveLength(2);
  expect(controller.busy()).toBe(false);
});

test('a merged or dissociated duplicate stays out of a stale list until the history drops it (#637)',async()=>{
  const controller=mount();
  // The record refresh re-renders with the list read before the write, while the history is still loading.
  changed.mockImplementation(async()=>controller.sync(record()));
  host.querySelector('[data-duplicate-unlink="11"]').click();await settle();
  expect([...host.querySelectorAll('.duplicate-id')].map(node=>node.textContent)).toEqual(['#9']);
  controller.sync(record());
  expect([...host.querySelectorAll('.duplicate-id')].map(node=>node.textContent)).toEqual(['#9']);
  controller.sync(record({duplicates:[duplicate()]}));
  // Once the server's list no longer has it, a later detection shows it again.
  controller.sync(record());
  expect([...host.querySelectorAll('.duplicate-id')].map(node=>node.textContent)).toEqual(['#9','#11']);
});

test('a record re-read keeps the last list until the history answers again',()=>{
  const controller=mount();
  controller.sync(record({duplicates:undefined}));
  expect(host.querySelectorAll('.duplicate-item')).toHaveLength(2);
  controller.sync(record({duplicates:[duplicate({id:12,first_name:'<img src=x>'})]}));
  expect(host.querySelector('.duplicate-name').innerHTML).toBe('&lt;img src=x&gt; Test');
  expect(controller.hasDraft()).toBe(false);
});
