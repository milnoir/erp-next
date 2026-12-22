/**
 * The shared record editor (record-editor.js) with Triplan's record types (record-types.js, hook recordEditor:<kind>):
 * leads and their linked contact, contacts, editions and the other scoped kinds. Triplan-only; the core's own cases
 * with a neutral type are in crm-next-record-editor.test.js (#1187 part 5).
 */
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const source = read('record-editor.js');
beforeAll(()=>{
  // record-types.js also registers Triplan's loading skeletons (ui.js) and creation forms.
  window.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});
  for(const name of ['vendor/motion.js','ui.js','record-types.js'])window.eval(read(name));
});
const clone = value => JSON.parse(JSON.stringify(value));
const settle = async () => { for(let i=0;i<5;i++)await Promise.resolve(); };
let api,lead,contact,versions,blocked,opened;
beforeEach(()=>{
  jest.useFakeTimers();
  Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=> '12345678-1234-1234-1234-123456789012'});
  versions={42:3,8:6};blocked=new Set();opened=[];
  lead={id:42,contactId:8,pipeline:'group',name:'Amina Test',trip:'Atlas',date:'2026-12-01',editionId:22,departure:'Rabat',singleStatus:'requested',statusSlug:'pending',paymentSlug:'paid',note:'Original',blacklisted:false,blacklistReason:'',cancelationReason:'',messages:[{title:'Reçu'}],editData:{payment_status:'paid'},revisions:{42:3}};
  contact={id:8,firstName:'Amina',lastName:'Test',phone_national:'612345678',phone_country_code:'+212',blacklisted:false,blacklistReason:'',revisions:{8:6}};
  api={
    presence:jest.fn(async(operation,input)=>{
      const row=id=>({id,revision:versions[id],owned:!blocked.has(id),owner_id:blocked.has(id)?99:10,owner_name:blocked.has(id)?'Autre éditeur':'Moi',initials:'AE',expires_in:45});
      if(operation==='takeover')blocked.delete(input.object_id);
      return operation==='poll'?{records:Object.fromEntries(input.ids.map(id=>[id,row(id)]))}:{record:row(input.object_id)};
    }),
    lead:jest.fn(async()=>clone({...lead,revisions:{42:versions[42]}})),
    contact:jest.fn(async()=>clone({...contact,revisions:{8:versions[8]}})),
    reservationOptions:jest.fn(async()=>({trips:[{value:'Atlas',label:'Atlas'}],departures:[{value:'Rabat',label:'Rabat'}],editions:[{id:22,date:'2026-12-01',left:4}],singleStatuses:[]})),
    updateLead:jest.fn(async(record,patch)=>{lead={...lead,...patch};versions[42]++;versions[8]++;return clone({...lead,revisions:clone(versions)});}),
    updateContact:jest.fn(async(record,patch)=>{contact={...contact,...patch};versions[8]++;return clone({...contact,revisions:{8:versions[8]}});})
  };
  api.setSeatBlock=jest.fn(async(record,active)=>{lead.hold=active;versions[42]++;return clone({...lead,revisions:clone(versions)});});
  window.eval(source);
});
afterEach(async()=>{await Promise.all(opened.map(session=>session.release()));jest.useRealTimers();delete window.TriplanNextEditor;});
const create = (kind='lead',record=lead,onChange=jest.fn()) => {const session=window.TriplanNextEditor.create(kind,record,api,{onChange});opened.push(session);return session;};

test('evaluation readers never acquire a write lease and can refresh authoritative display data',async()=>{
  const record={id:42,name:'Evaluation',canManage:false,canEdit:false,revisions:{42:3},version:'v1'};
  api.evaluation=jest.fn(async()=>({...record,version:'v2'}));const session=create('evaluation',record);await session.load();
  expect(session.readOnly).toBe(true);expect(api.presence).not.toHaveBeenCalled();
  await session.refresh();expect(api.evaluation).toHaveBeenCalledWith(42);expect(session.draft.version).toBe('v2');
  expect(()=>session.set('score_globale',9)).toThrow();
});

test('evaluation moderation uses shared guarded lease revisions with no generic mutable fields',async()=>{
  const record={id:42,name:'Evaluation',canManage:true,canEdit:true,revisions:{42:3},version:'v1'};
  api.evaluation=jest.fn(async()=>({...record,version:'v'+versions[42],revisions:{42:versions[42]}}));
  const session=create('evaluation',record);await session.load();expect(session.readOnly).toBe(false);
  const action=jest.fn(async claims=>{expect(claims).toEqual({42:{token:expect.any(String),revision:3}});versions[42]++;return {...record,version:'v4',revisions:{42:4}};});
  await session.runAction(action);expect(session.draft.version).toBe('v4');expect(session.dirty()).toBe(false);
  expect(()=>session.set('score_globale',9)).toThrow();expect(api.updateLead).not.toHaveBeenCalled();expect(api.updateContact).not.toHaveBeenCalled();
});

test('lead draft preserves full display data and saves only its dirty fields with both record claims',async()=>{
  const session=create();await session.load();await settle();
  expect(session.readOnly).toBe(false);expect(session.draft.messages).toEqual(lead.messages);expect(session.draft.detailsLoaded).toBe(true);
  session.set('note','Suivi demain');expect(session.dirty()).toBe(true);
  await session.save();
  expect(api.updateLead).toHaveBeenCalledWith(expect.objectContaining({id:42}),{note:'Suivi demain'},{claims:{42:{token:expect.any(String),revision:3},8:{token:expect.any(String),revision:6}}});
  expect(session.dirty()).toBe(false);expect(session.draft.note).toBe('Suivi demain');
  session.set('departure','Casablanca');await session.save();
  expect(api.updateLead.mock.calls[1][2].claims[8].revision).toBe(7);
});

test('saving and cancelling one contact section preserves another section draft and renewed claims',async()=>{
  const session=create('contact',contact);await session.load();
  session.set('firstName','Identité modifiée');session.set('city','Rabat');
  session.set('contactEmails',[{id:'e1',label:'Bureau',email:'work@example.test',primary:true}]);
  await session.saveFields(['contactEmails']);
  expect(api.updateContact.mock.calls[0][1]).toEqual({contactEmails:[{id:'e1',label:'Bureau',email:'work@example.test',primary:true}]});
  expect(session.draft.firstName).toBe('Identité modifiée');expect(session.dirty(['firstName'])).toBe(true);
  expect(session.dirty(['contactEmails'])).toBe(false);
  session.cancelFields(['city']);expect(session.draft.city).toBe('');expect(session.draft.firstName).toBe('Identité modifiée');
  await session.saveFields(['firstName']);
  expect(api.updateContact.mock.calls[1][2].claims[8].revision).toBe(7);
  expect(session.dirty()).toBe(false);
});

test('an unfinished unrelated blacklist field does not prevent a scoped note save',async()=>{
  const session=create();await session.load();session.set('blacklisted',true);session.set('note','Note indépendante');
  await session.saveFields(['note']);
  expect(api.updateLead.mock.calls[0][1]).toEqual({note:'Note indépendante'});
  expect(session.draft.blacklisted).toBe(true);expect(session.dirty()).toBe(true);
  await expect(session.saveFields(['blacklisted','blacklistReason'])).rejects.toThrow('motif');
});

test('reservation save and cancel preserve unrelated drafts and their original server baseline',async()=>{
  const scope=['trip','date','departure','editionId','singleStatus'],session=create();await session.load();await settle();
  session.set('note','Brouillon indépendant');session.set('blacklisted',true);session.set('departure','Casablanca');session.set('singleStatus','confirmed');
  await session.saveFields(scope);
  expect(api.updateLead.mock.calls[0][1]).toEqual({departure:'Casablanca',singleStatus:'confirmed'});
  expect(session.dirty(scope)).toBe(false);expect(session.draft.note).toBe('Brouillon indépendant');expect(session.draft.blacklisted).toBe(true);
  await session.set('trip','Autre voyage');expect(session.draft).toMatchObject({date:'',editionId:null,departure:''});
  session.cancelFields(scope);await settle();
  expect(session.draft).toMatchObject({trip:'Atlas',date:'2026-12-01',editionId:22,departure:'Casablanca',singleStatus:'confirmed',note:'Brouillon indépendant',blacklisted:true});
  expect(session.dirty(scope)).toBe(false);expect(session.dirty()).toBe(true);expect(api.updateLead).toHaveBeenCalledTimes(1);
});

test('a second section save never adopts an in-flight result or loses its own draft',async()=>{
  const session=create('contact',contact);await session.load();session.set('firstName','Identité');session.set('city','Fès');
  let resolve;api.updateContact.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
  const first=session.saveFields(['firstName']);await settle();
  await expect(session.saveFields(['city'])).rejects.toThrow('déjà en cours');
  resolve({...contact,firstName:'Identité',revisions:{8:7}});await first;
  expect(session.draft.city).toBe('Fès');expect(session.dirty(['city'])).toBe(true);
});

test('foreign ownership blocks editing but reservation option reads and explicit takeover still work',async()=>{
  blocked.add(8);const session=create();await session.load();await settle();
  expect(session.state).toBe('blocked');expect(session.ownership.owner_name).toBe('Autre éditeur');
  expect(api.reservationOptions).toHaveBeenCalled();
  expect(()=>session.set('note','Blocked')).toThrow(/lecture|modification/);
  await session.takeover();expect(session.readOnly).toBe(false);
});

test('an uncertain business action remains read-only until an authoritative reload',async()=>{
  const session=create();await session.load();
  const action=jest.fn(async()=>{throw Object.assign(new Error('Confirmation de paiement manquante'),{uncertain:true});});
  await expect(session.runAction(action)).rejects.toThrow('Confirmation de paiement manquante');
  expect(session.state).toBe('uncertain');expect(session.readOnly).toBe(true);
  session.connectionError(new Error('Réseau indisponible'));expect(session.state).toBe('uncertain');
  await expect(session.runAction(action)).rejects.toThrow();expect(action).toHaveBeenCalledTimes(1);
  await session.load();expect(session.readOnly).toBe(false);
});

test('refresh preserves disjoint draft edits and exposes overlapping changes for an explicit choice',async()=>{
  const session=create();await session.load();session.set('note','Local');session.set('departure','Casablanca');
  lead.note='Serveur';lead.name='Amina Modifiée';versions[42]++;
  await session.load();
  expect(session.state).toBe('conflict');expect(session.draft).toMatchObject({note:'Local',departure:'Casablanca',name:'Amina Modifiée'});
  expect(session.conflicts).toEqual([{field:'note',base:'Original',local:'Local',server:'Serveur'}]);
  session.resolve('note','server');expect(session.readOnly).toBe(false);
  await session.save();expect(api.updateLead.mock.calls[0][1]).toEqual({departure:'Casablanca'});
});

test('repeated refresh never silently accepts an unresolved local conflict',async()=>{
  const session=create();await session.load();session.set('note','Local');lead.note='Serveur';versions[42]++;
  await session.load();await session.load();
  expect(session.state).toBe('conflict');expect(session.readOnly).toBe(true);
  expect(session.conflicts).toEqual([{field:'note',base:'Original',local:'Local',server:'Serveur'}]);
  await expect(session.save()).rejects.toThrow();expect(api.updateLead).not.toHaveBeenCalled();
  session.resolve('note','local');await session.save();expect(api.updateLead.mock.calls[0][1]).toEqual({note:'Local'});
});

test('changed server revision prevents the write and keeps the draft',async()=>{
  const session=create();await session.load();session.set('note','Local');versions[42]++;
  await expect(session.save()).rejects.toThrow(/changé/);
  expect(api.updateLead).not.toHaveBeenCalled();expect(session.state).toBe('stale');expect(session.draft.note).toBe('Local');
});

test('a confirmed save whose refresh failed cannot be replayed blindly',async()=>{
  const session=create();await session.load();session.set('note','Local');
  api.updateLead.mockRejectedValueOnce(Object.assign(Error('Enregistré, actualisation indisponible.'),{saved:true}));
  await expect(session.save()).rejects.toThrow('Enregistré');expect(session.state).toBe('uncertain');
  await expect(session.save()).rejects.toThrow('Enregistré');expect(api.updateLead).toHaveBeenCalledTimes(1);
});

test('changing voyage clears dependent values and ignores obsolete option responses',async()=>{
  const session=create();await session.load();await settle();
  let finishOld;api.reservationOptions.mockImplementationOnce(()=>new Promise(resolve=>{finishOld=resolve;})).mockResolvedValueOnce({editions:[{id:91,date:'2026-12-21'}],departures:[],trips:[]});
  const old=session.set('trip','Nord');expect(session.draft).toMatchObject({date:'',editionId:null,departure:''});
  await session.set('trip','Sud');finishOld({editions:[{id:90,date:'2026-12-20'}]});await old;
  expect(session.options.editions[0].id).toBe(91);session.set('date','2026-12-21');expect(session.draft.editionId).toBe(91);
});

test('closing a contact tab does not release a contact lease still needed by the open lead',async()=>{
  const first=create(),second=create('contact',contact);await first.load();await second.load();api.presence.mockClear();
  await second.release();expect(api.presence.mock.calls.filter(([op])=>op==='release')).toHaveLength(0);
  await first.release();expect(api.presence.mock.calls.filter(([op])=>op==='release').map(([,input])=>input.object_id).sort((a,b)=>a-b)).toEqual([8,42]);
});

test('immediate reopen waits for an already dispatched release before reacquiring',async()=>{
  const first=create('contact',contact);await first.load();
  const request=api.presence.getMockImplementation();let finishRelease;
  api.presence.mockImplementation((operation,input,options)=>operation==='release'?new Promise(resolve=>{finishRelease=()=>resolve({record:{id:input.object_id,owned:false,revision:versions[input.object_id]}});}):request(operation,input,options));
  const closed=first.release();await settle();expect(finishRelease).toBeDefined();api.presence.mockClear();
  const second=create('contact',contact),loaded=second.load();await settle();
  expect(api.presence).not.toHaveBeenCalled();expect(second.readOnly).toBe(true);
  finishRelease();await closed;await loaded;expect(second.readOnly).toBe(false);
  api.presence.mockImplementation(request);
});

test('closing during acquisition does not release a record now referenced by a reopened tab',async()=>{
  const request=api.presence.getMockImplementation();let finishAcquire;
  api.presence.mockImplementationOnce((operation,input)=>new Promise(resolve=>{finishAcquire=async()=>resolve(await request(operation,input));}));
  const first=create('contact',contact),oldLoad=first.load();await settle();
  const closed=first.release(),second=create('contact',contact),newLoad=second.load();
  await finishAcquire();await Promise.all([oldLoad,closed,newLoad]);
  expect(first.state).toBe('released');expect(second.readOnly).toBe(false);
  expect(api.presence.mock.calls.filter(([operation])=>operation==='release')).toHaveLength(0);
});

test('successful heartbeat does not request a render or disturb a draft while typing',async()=>{
  const changed=jest.fn(),session=create('lead',lead,changed);await session.load();await settle();session.set('note','Typing');changed.mockClear();
  jest.advanceTimersByTime(15000);await settle();
  expect(api.presence).toHaveBeenLastCalledWith('poll',expect.objectContaining({renew:[8,42]}));
  expect(changed).not.toHaveBeenCalled();expect(session.draft.note).toBe('Typing');
});

test('missing revisions fail closed and blacklist reason validation preserves the draft',async()=>{
  const session=create();api.lead.mockResolvedValueOnce({...lead,revisions:{}});await session.load();expect(session.readOnly).toBe(true);
  await session.load();session.set('blacklisted',true);
  await expect(session.save()).rejects.toThrow(/motif/);expect(api.updateLead).not.toHaveBeenCalled();expect(session.dirty()).toBe(true);
});

test('seat block is a separate clean-state action with fresh claims and a server-confirmed result',async()=>{
  const session=create();await session.load();session.set('note','Draft');
  await expect(session.write('setSeatBlock',true)).rejects.toThrow(/Enregistrez/);expect(api.setSeatBlock).not.toHaveBeenCalled();
  session.cancel();await session.write('setSeatBlock',true);
  expect(api.setSeatBlock).toHaveBeenCalledWith(expect.objectContaining({id:42}),true,{claims:{42:{token:expect.any(String),revision:3},8:{token:expect.any(String),revision:6}}});
  expect(session.draft.hold).toBe(true);expect(api.updateLead).not.toHaveBeenCalled();
});

test('uncertain seat-block refresh is not replayed',async()=>{
  const session=create();await session.load();api.setSeatBlock.mockRejectedValueOnce(Object.assign(Error('Actualisation requise.'),{saved:true}));
  await expect(session.write('setSeatBlock',true)).rejects.toThrow('Actualisation');expect(session.state).toBe('uncertain');
  await expect(session.write('setSeatBlock',true)).rejects.toThrow('Actualisation');expect(api.setSeatBlock).toHaveBeenCalledTimes(1);
});


test('guarded module writes check current claims and refresh both dependency versions',async()=>{
  const session=create();await session.load();
  const operation=jest.fn(async claims=>{expect(claims[42].revision).toBe(3);versions[42]++;lead.note='After action';return {affected_lead_ids:[42]};});
  await session.runAction(operation);
  expect(operation).toHaveBeenCalledTimes(1);expect(session.draft.note).toBe('After action');expect(session.dirty()).toBe(false);
  session.set('note','Unrelated draft');
  await expect(session.runAction(operation)).rejects.toThrow('Enregistrez');expect(operation).toHaveBeenCalledTimes(1);
});

test('a refused module write keeps the record editable; other failures still lock it',async()=>{
  const session=create();await session.load();
  const refused=jest.fn(async()=>{throw Object.assign(new Error('Formats acceptés : PDF, JPG, PNG, DOCX et XLSX.'),{status:422});});
  await expect(session.runAction(refused)).rejects.toThrow('Formats acceptés');
  expect(session.state).toBe('owned');expect(session.readOnly).toBe(false);expect(session.error).toBe('');
  const operation=jest.fn(async()=>({success:true}));await session.runAction(operation);expect(operation).toHaveBeenCalledTimes(1);
  await expect(session.runAction(async()=>{throw Object.assign(new Error('Serveur indisponible'),{status:500});})).rejects.toThrow();
  expect(session.state).toBe('offline');expect(session.readOnly).toBe(true);
});

test('accepted module operation with failed refresh blocks replay until a fresh read',async()=>{
  const session=create();await session.load();api.lead.mockRejectedValueOnce(Error('Network'));
  const operation=jest.fn(async()=>({success:true}));
  await expect(session.runAction(operation)).rejects.toMatchObject({saved:true});
  expect(session.state).toBe('uncertain');
  await expect(session.runAction(operation)).rejects.toThrow();expect(operation).toHaveBeenCalledTimes(1);
  await session.load();expect(session.readOnly).toBe(false);
});

test.each(['save','runAction','setSeatBlock'])('quiet response started before %s cannot overwrite the completed write',async(operation)=>{
  const session=create();await session.load();await settle();
  let finish;const stale=clone({...lead,revisions:{42:3}});api.lead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const refresh=session.refresh();await settle();
  if(operation==='save'){session.set('note','After write');await session.save();}
  else if(operation==='runAction')await session.runAction(async()=>{lead.note='After write';versions[42]++;return {};});
  else await session.write('setSeatBlock',true);
  const saved=clone(session.draft);finish(stale);expect(await refresh).toBe(false);
  expect(session.draft).toEqual(saved);expect(session.readOnly).toBe(false);expect(session.dirty()).toBe(false);
});

test('quiet unchanged reads do not reacquire ownership, reload options or request a repaint',async()=>{
  const changed=jest.fn(),session=create('lead',lead,changed);await session.load();await settle();changed.mockClear();api.presence.mockClear();api.reservationOptions.mockClear();
  expect(await session.refresh()).toBe(false);expect(changed).not.toHaveBeenCalled();expect(api.presence).not.toHaveBeenCalled();expect(api.reservationOptions).not.toHaveBeenCalled();
});

test('quiet refresh merges disjoint changes and retains overlapping draft conflicts',async()=>{
  const session=create();await session.load();await settle();session.set('note','Local note');session.set('departure','Casablanca');
  lead.note='Server note';lead.name='Server identity';versions[42]++;jest.advanceTimersByTime(15000);await settle();
  expect(await session.refresh()).toBe(true);expect(session.draft).toMatchObject({note:'Local note',departure:'Casablanca',name:'Server identity'});
  expect(session.conflicts).toEqual([{field:'note',base:'Original',local:'Local note',server:'Server note'}]);expect(session.dirty()).toBe(true);expect(session.readOnly).toBe(true);
  await session.refresh();expect(session.conflicts).toHaveLength(1);expect(api.updateLead).not.toHaveBeenCalled();
});

test('quiet refresh ignores a late read after release',async()=>{
  const changed=jest.fn(),session=create('lead',lead,changed);await session.load();await settle();let finish;api.lead.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const refresh=session.refresh();await settle();await session.release();changed.mockClear();finish({...clone(lead),note:'Late value'});expect(await refresh).toBe(false);expect(session.state).toBe('released');expect(session.draft.note).toBe('Original');expect(changed).not.toHaveBeenCalled();
});

test('a quiet server destination change reloads options for the merged destination',async()=>{
  const session=create();await session.load();await settle();api.reservationOptions.mockClear();lead.trip='Sahara';lead.date='2026-12-20';lead.editionId=55;
  await session.refresh();await settle();expect(session.draft.trip).toBe('Sahara');expect(api.reservationOptions).toHaveBeenCalledWith(expect.any(Object),expect.objectContaining({trip:'Sahara'}));
});

test('heartbeat callbacks run after ownership checks and one optional failure does not mark other sessions offline',async()=>{
  const broken=jest.fn(async()=>{throw Error('Auxiliary refresh failed');}),good=jest.fn();
  const first=window.TriplanNextEditor.create('lead',lead,api,{onHeartbeat:broken}),second=window.TriplanNextEditor.create('contact',contact,api,{onHeartbeat:good});opened.push(first,second);await first.load();await second.load();await settle();
  jest.advanceTimersByTime(15000);await settle();await settle();expect(broken).toHaveBeenCalledWith(first);expect(good).toHaveBeenCalledWith(second);expect(first.readOnly).toBe(false);expect(second.readOnly).toBe(false);expect(second.state).toBe('owned');
});

function editionApi(){
  versions[90]=2;versions[91]=4;
  api.edition=jest.fn(async id=>({id,canEdit:true,canManage:true,trip:'Atlas',revisions:{[id]:versions[id]}}));
  return {id:90,canEdit:true,canManage:true,revisions:{90:2}};
}
test('edition actions carry fresh claims for linked editions and release only temporary leases',async()=>{
  const row=editionApi(),first=create('edition',row),second=create('edition',{...row,id:91,revisions:{91:4}});
  await first.load();await second.load();api.presence.mockClear();
  const action=jest.fn(async claims=>{expect(claims).toEqual({90:{token:expect.any(String),revision:2},91:{token:expect.any(String),revision:4}});versions[90]++;versions[91]++;return {};});
  await first.runAction(action,{ids:[91,91]});
  expect(api.presence.mock.calls.filter(([operation])=>operation==='release')).toHaveLength(0);
  expect(first.record.revisions[90]).toBe(3);await second.refresh();expect(second.record.revisions[91]).toBe(5);
  await first.release();expect(api.presence.mock.calls.some(([op,value])=>op==='release'&&value.object_id===91)).toBe(false);
  expect(first.dirty()).toBe(false);expect(()=>second.set('price',200)).toThrow('Champ non modifiable');
});
test('foreign linked edition prevents a multi-edition write and cleans up its temporary claim',async()=>{
  const session=create('edition',editionApi());await session.load();blocked.add(91);api.presence.mockClear();const action=jest.fn();
  await expect(session.runAction(action,{ids:[91]})).rejects.toThrow('autre utilisateur');expect(action).not.toHaveBeenCalled();
  expect(api.presence.mock.calls.some(([op,value])=>op==='release'&&value.object_id===91)).toBe(true);
  expect(api.presence.mock.calls.some(([op])=>op==='takeover')).toBe(false);
});
// Nothing was sent, so the record stays editable and the action can be tried again (#1596).
test('a linked record held elsewhere refuses the action without locking the record',async()=>{
  const session=create('edition',editionApi());await session.load();blocked.add(91);const action=jest.fn(async()=>({}));
  await expect(session.runAction(action,{ids:[91]})).rejects.toThrow('autre utilisateur');expect(action).not.toHaveBeenCalled();
  expect(session.state).toBe('owned');expect(session.readOnly).toBe(false);expect(session.error).toBe('');
  blocked.delete(91);await session.runAction(action,{ids:[91]});expect(action).toHaveBeenCalledTimes(1);
});
test('a linked record open read-only in this page is asked for again, never reported as a draft',async()=>{
  const row=editionApi(),first=create('edition',row),second=create('edition',{...row,id:91,revisions:{91:4}});blocked.add(91);
  await first.load();await second.load();expect(second.state).toBe('blocked');const action=jest.fn(async()=>({}));
  await expect(first.runAction(action,{ids:[91]})).rejects.toThrow('autre utilisateur');
  expect(action).not.toHaveBeenCalled();expect(first.readOnly).toBe(false);
  blocked.delete(91);await first.runAction(action,{ids:[91]});expect(action).toHaveBeenCalledTimes(1);
});
test('a draft on the linked record in this page refuses the action without locking either record',async()=>{
  const first=create(),second=create('lead',{...lead,id:43,contactId:0});versions[43]=1;api.lead.mockImplementation(async id=>({...lead,id,contactId:id===43?0:lead.contactId,revisions:{[id]:versions[id]}}));
  await first.load();await second.load();second.set('note','Brouillon');const action=jest.fn();
  blocked.add(44);await expect(first.runAction(action,{ids:[44]})).rejects.toThrow('ouvert ailleurs');
  await expect(first.runAction(action,{ids:[43]})).rejects.toThrow('aussi ouvert dans cette page');
  expect(action).not.toHaveBeenCalled();expect(first.readOnly).toBe(false);expect(second.draft.note).toBe('Brouillon');expect(second.readOnly).toBe(false);
});
test('a lost connection while asking for the linked record still locks the record',async()=>{
  const session=create('edition',editionApi());await session.load();const action=jest.fn(),presence=api.presence.getMockImplementation();
  api.presence.mockImplementation(async(operation,input)=>{if(operation==='acquire'&&input.object_id===91)throw Error('Failed to fetch');return presence(operation,input);});
  await expect(session.runAction(action,{ids:[91]})).rejects.toThrow('Failed to fetch');expect(action).not.toHaveBeenCalled();
  expect(session.state).toBe('offline');expect(session.readOnly).toBe(true);
});
// A heartbeat poll read before this page's own save can be answered after it.
function latePoll(){
  let finish;
  api.presence.mockImplementationOnce(async(_operation,input)=>{
    const answer={records:Object.fromEntries(input.ids.map(id=>[id,{id,revision:versions[id],owned:true,owner_id:10,owner_name:'Moi',initials:'AE',expires_in:45}]))};
    await new Promise(resolve=>{finish=resolve;});return answer;
  });
  return ()=>finish();
}
test('a late heartbeat poll read before a save does not mark the saved edition as changed',async()=>{
  const session=create('edition',editionApi());await session.load();await settle();
  const finish=latePoll();jest.advanceTimersByTime(15000);await settle();
  await session.runAction(async()=>{versions[90]++;return {};});
  expect(session.record.revisions[90]).toBe(3);
  finish();await settle();await settle();
  expect(session.state).toBe('owned');expect(session.readOnly).toBe(false);expect(session.error).toBe('');
  const next=jest.fn(async claims=>{expect(claims[90].revision).toBe(3);versions[90]++;return {};});
  await session.runAction(next);expect(next).toHaveBeenCalledTimes(1);expect(session.record.revisions[90]).toBe(4);
});
test('after a late heartbeat poll, a change by another user is still detected',async()=>{
  const session=create('edition',editionApi());await session.load();await settle();
  const finish=latePoll();jest.advanceTimersByTime(15000);await settle();
  await session.runAction(async()=>{versions[90]++;return {};});finish();await settle();await settle();
  versions[90]++;jest.advanceTimersByTime(15000);await settle();await settle();
  expect(session.state).toBe('stale');expect(session.readOnly).toBe(true);
  const action=jest.fn();await expect(session.runAction(action)).rejects.toThrow(/changé/);expect(action).not.toHaveBeenCalled();
});
test('a trashed manageable edition can acquire ownership for restore, while a viewer cannot acquire',async()=>{
  const row=editionApi(),restore=create('edition',{...row,trashed:true,canEdit:false});await restore.load();expect(restore.readOnly).toBe(false);
  await restore.release();api.presence.mockClear();
  const view=create('edition',{...row,canEdit:false,canManage:false});await view.load();expect(view.state).toBe('forbidden');expect(api.presence).not.toHaveBeenCalled();
  versions[90]++;await view.refresh();expect(view.record.revisions[90]).toBe(3);expect(view.state).toBe('forbidden');
  await expect(view.runAction(jest.fn())).rejects.toThrow();
});
test('collection heartbeat works without open workspaces and stops when its watcher is removed',async()=>{
  const visible=jest.spyOn(document,'hidden','get').mockReturnValue(false),callback=jest.fn();
  const stop=window.TriplanNextEditor.watchHeartbeat(callback);jest.advanceTimersByTime(15000);await settle();expect(callback).toHaveBeenCalledTimes(1);expect(api.presence).not.toHaveBeenCalled();
  visible.mockReturnValue(true);jest.advanceTimersByTime(15000);await settle();expect(callback).toHaveBeenCalledTimes(1);
  stop();visible.mockReturnValue(false);jest.advanceTimersByTime(15000);await settle();expect(callback).toHaveBeenCalledTimes(1);visible.mockRestore();
});

test('an activity booking (#626) loads activity choices, resets the option on a new activity and refuses an unknown option',async()=>{
  lead={...lead,pipeline:'activity',trip:'PARAPENTE',activityId:501,option:'Tandem',date:'2026-07-28',editionId:0,singleStatus:''};
  api.activityOptions=jest.fn(async(_record,{activityId})=>({activities:[{value:'501',label:'PARAPENTE'},{value:'502',label:'SURF'}],activityOptions:activityId===502?[{value:'Initiation',label:'Initiation'}]:[{value:'Tandem',label:'Tandem'}]}));
  const session=create();await session.load();await settle();
  expect(api.reservationOptions).not.toHaveBeenCalled();
  expect(api.activityOptions).toHaveBeenLastCalledWith(expect.objectContaining({id:42}),expect.objectContaining({activityId:501}));
  await session.set('activityId',502);await settle();
  expect(session.draft.option).toBe('');expect(api.activityOptions).toHaveBeenLastCalledWith(expect.anything(),expect.objectContaining({activityId:502}));
  expect(session.options.activityOptions.map(row=>row.value)).toEqual(['Initiation']);
  await expect(session.saveFields(['activityId','option','date'])).rejects.toThrow('Choisissez une option de cette activité.');
  session.set('option','Initiation');session.set('date','2026-08-02');
  expect(session.draft.editionId).toBe(0);
  await session.saveFields(['activityId','option','date']);
  expect(api.updateLead).toHaveBeenLastCalledWith(expect.anything(),{activityId:502,option:'Initiation',date:'2026-08-02'},expect.anything());
});

test('YouVIP stay dates (#628) are checked before saving, so a wrong return date never locks the record',async()=>{
  lead={...lead,pipeline:'vip',trip:'',editionId:0,additional:{city:'Ouzoud',date_start:'2027-03-10',date_end:'2027-03-14',for:'Amis',people:'4'}};
  const session=create();await session.load();await settle();
  session.set('additional',{...session.draft.additional,date_end:'2027-03-08'});
  await expect(session.saveFields(['additional'])).rejects.toThrow('La date de retour doit suivre la date de départ.');
  expect(api.updateLead).not.toHaveBeenCalled();expect(session.readOnly).toBe(false);
  session.set('additional',{...session.draft.additional,city:'Imlil',date_end:'2027-03-16'});
  await session.saveFields(['additional']);
  expect(api.updateLead).toHaveBeenLastCalledWith(expect.anything(),{additional:expect.objectContaining({city:'Imlil',date_end:'2027-03-16'})},expect.anything());
});

test('bulk list actions get claims only for the leases this page holds (#630)',async()=>{
  expect(await window.TriplanNextEditor.claims()).toEqual({});
  expect(api.presence).not.toHaveBeenCalled();
  blocked.add(8);const session=create();await session.load();api.presence.mockClear();versions[42]=5;
  expect(await window.TriplanNextEditor.claims()).toEqual({42:{token:'12345678-1234-1234-1234-123456789012',revision:5}});
  expect(api.presence).toHaveBeenCalledWith('poll',{token:'12345678-1234-1234-1234-123456789012',ids:[42],renew:[42]});
});
