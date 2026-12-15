const fs=require('fs');
const source=fs.readFileSync(require('path').resolve(__dirname,'../../assets/crm-next/edition-data.js'),'utf8');
const response=(data,revisions={},status=200)=>({ok:status<400,status,headers:{get:()=>JSON.stringify(revisions)},json:async()=>({success:status<400,data})});
const row=(extra={})=>({id:91,start:'2026-11-24',end:'2026-11-26',short_title:'Test édition',destination_id:7,post_status:'publish',status:'available',lifecycle_status:'upcoming',sale_status:'available',is_past:false,places:24,reservations:18,confirmed:11,available:13,available_insite:9,different_price:false,price:'',destination_price:1200,advance_override:0,singleSupplement:'',singleSupplementInherited:{amount:200,available:true},notes:'Test notes',featured:false,teamPlanning:{published:false,visible:true,canManage:true,version:'planning-v1'},teamAssignments:{accompagnateur:[4]},transports:[{ID:8,cost:'1500',capacity:17,teamIds:[4],shareDriver:false,driverShared:true}],hebergements:[],guides:[],payment_config_mode:'inherit',payment_methods:[],effective_payment_methods:['transfer'],bank_transfer_mode:'instant',customOptions:[],...extra});
const claims={91:{token:'test-session-token-123456',revision:3},92:{token:'test-session-token-123456',revision:5}};
let fetchMock,api;
beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'test',presenceNonce:'presence',canEditEditions:true,canDeleteEditions:true};window.eval(source);api=window.TriplanNextEditions;});
afterEach(()=>{delete window.TriplanNextEditions;delete window.PrototypeEditionData;delete window.TriplanNextConfig;});

test('canonical mapping retains server availability, money inheritance, resources and private planning',()=>{
  const record=api.model(row());
  expect(record).toMatchObject({id:91,capacity:24,reservations:18,confirmed:11,available:13,availableForSale:9,advanceOverride:0,price:'',differentPrice:false,statusCategory:'available',destinationAdvance:null});
  expect(record.transports[0]).toEqual(row().transports[0]);
  expect(record.payment_methods).toEqual([]);expect(record.effective_payment_methods).toEqual(['transfer']);
  expect(api.model({id:92})).toMatchObject({capacity:null,reservations:null,confirmed:null,available:null,availableForSale:null,destinationAdvance:null});
  expect(api.model({id:92})).toMatchObject({price:null,singleSupplement:null,newCount:null,notPaid:null,whatsapp_group:null});
  expect(api.model(record).editData).toEqual(record.editData);
  expect(api.model(row({teamPlanning:{visible:false},teamAssignments:{}})).teamAssignments).toEqual({});
});

test('canonical WhatsApp summary remains distinct from an invitation URL and optional counts preserve zero',()=>{
  const summary={manual_mode:true,state:'ready',ok:true,label:'Lien du groupe enregistré',group_id:'server-version'};
  const record=api.model(row({whatsapp_group:summary,new:0,not_paid:'0',price:0,singleSupplement:0}));
  expect(record.whatsapp_group).toEqual(summary);expect(record.whatsapp).toBeUndefined();
  expect(record).toMatchObject({newCount:0,notPaid:0,price:0,singleSupplement:0});
  expect(api.model(row({new:7,not_paid:'12'}))).toMatchObject({newCount:7,notPaid:12});
  expect(api.model(api.model(row({new:7,not_paid:'12'})))).toMatchObject({newCount:7,notPaid:12});
});

test('calendar lifecycle wins over destination color while on-sale remains separate',()=>{
  const finished=api.model(row({lifecycle_status:'ended',sale_status:null,is_past:true,color:'#112233'}));
  expect(finished).toMatchObject({statusCategory:'ended',saleStatus:null,onSale:false});
  expect(api.calendarPalette(finished).backgroundColor).toBe('#2c9564');
  expect(api.calendarPalette(api.model(row({lifecycle_status:'canceled',sale_status:null})) ).backgroundColor).toBe('#cf5148');
  expect(api.calendarPalette(row({color:'url(https://example.test)'})).backgroundColor).toBe('#1b98a2');
});

test('list requests only the selected inclusive server window and never invents global totals',async()=>{
  fetchMock.mockResolvedValue(response([row()]));
  const records=await api.list({start:'2026-11-01',end:'2026-11-30'});
  const [url,options]=fetchMock.mock.calls[0];
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({action:'get_editions_by_date_range',nonce:'test',start_date:'2026-11-01',end_date:'2026-11-30'});
  expect(options).toMatchObject({method:'GET',credentials:'same-origin',cache:'no-store'});expect(records).toHaveLength(1);
  await expect(api.list({start:'2026-11-30',end:'2026-11-01'})).rejects.toThrow('Période');
});

test('read captures exact revision using dedicated presence nonce without acquiring',async()=>{
  fetchMock.mockResolvedValue(response({edition:row(),revision:3}));
  const record=await api.edition(91);
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_record_presence',nonce:'presence',operation:'edition',object_id:'91'});
  expect(record.revisions).toEqual({91:3});
});

test('presence forwards arrays and keepalive without another lease engine',async()=>{
  fetchMock.mockResolvedValue(response({records:{}}));await api.presence('poll',{ids:[91],renew:[91],token:claims[91].token},{keepalive:true});
  expect(fetchMock.mock.calls[0][1]).toMatchObject({keepalive:true});
  expect(fetchMock.mock.calls[0][1].body.get('renew')).toBe('[91]');
});

test('vendor preload dispatch is bounded and contexts remain real',async()=>{
  fetchMock.mockResolvedValue(response({contexts:[{id:91,field:'team',version:'v1',value:{}}]}));
  expect((await api.request(0,'','preload',{ids:[91]})).contexts).toHaveLength(1);
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_edition_table_context',operation:'preload',input:'{"ids":[91]}'});
  await expect(api.preload(Array.from({length:13},(_,i)=>i+1))).rejects.toThrow('12');
});

test('team save requires every source lease and includes top-level edition_ids and exact version',async()=>{
  const input={version:'v1',action:'add',user:4,role:'accompagnateur',confirmed:true,editionIds:[92]};
  await expect(api.save(91,'team',input,{claims:{91:claims[91]}})).rejects.toMatchObject({status:409});expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValue(response({editions:[row()],context:{version:'v2'}},{91:4,92:6}));
  const result=await api.save(91,'team',input,{claims});
  const body=fetchMock.mock.calls[0][1].body;
  expect(JSON.parse(body.get('edition_ids'))).toEqual([91,92]);expect(JSON.parse(body.get('_crm_presence'))).toEqual(claims);expect(JSON.parse(body.get('input'))).toEqual(input);
  expect(result.editions[0].revisions).toEqual({91:4,92:6});
});

test('settings are a scoped patch and no legacy full-form mutation is invoked',async()=>{
  fetchMock.mockResolvedValue(response({editions:[row({featured:true})],context:{version:'v2'},revisions:{91:4}}));
  const result=await api.saveSettings(91,{featured:true},{version:'v1',claims});
  const body=fetchMock.mock.calls[0][1].body;
  expect(body.get('action')).toBe('triplan_next_edition');expect(JSON.parse(body.get('input'))).toEqual({featured:true,version:'v1'});
  expect(result.editions[0].revisions).toEqual({91:4});
});

test('planning publication uses staging ownership guard and preserves response revision',async()=>{
  fetchMock.mockResolvedValue(response({published:true,version:'p2',revisions:{91:4}}));
  expect(await api.publish(91,true,'p1',{claims})).toMatchObject({published:true,revisions:{91:4}});
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_next_edition',operation:'planning',published:'1',version:'p1'});
});

test('uncertain write cannot become empty success or silent replay; conflict code stays readable',async()=>{
  fetchMock.mockRejectedValueOnce(new TypeError('network'));
  await expect(api.save(91,'notes',{version:'v1',value:'new'},{claims})).rejects.toMatchObject({saved:true,uncertain:true});expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(response({message:'Version périmée',code:'record_presence_conflict'},{},409));
  await expect(api.save(91,'notes',{version:'v1',value:'new'},{claims})).rejects.toMatchObject({status:409,code:'record_presence_conflict',message:'Version périmée'});
});

test('lost session and foreign origin fail rather than showing an empty calendar',async()=>{
  fetchMock.mockResolvedValue(response({message:'Session expirée'},{},403));await expect(api.list()).rejects.toThrow('Session expirée');
  window.TriplanNextConfig.ajaxUrl='https://team.triplan.ma/wp-admin/admin-ajax.php';await expect(api.list()).rejects.toThrow('environnement');expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('creation keeps caller idempotency key, and traveler rows contain only available backend fields',async()=>{
  const requestId=api.newRequestId();fetchMock.mockResolvedValueOnce(response({id:91,ids:[91],type:'edition'}));
  await api.create({destination:7,date:'2026-11-24',places:24,price:'1200',mode:'single'},{requestId});
  expect(fetchMock.mock.calls[0][1].body.get('request_id')).toBe(requestId);
  fetchMock.mockResolvedValueOnce(response({leads:[{id:45,full_name:'Test voyageur'}]}));
  expect(await api.travelers(91)).toEqual({leads:[{id:45,name:'Test voyageur'}]});
  // Departure check-ins (#831) only when the field module reports them.
  fetchMock.mockResolvedValueOnce(response({leads:[{id:45,full_name:'Test voyageur',checked_in:true},{id:46,full_name:'Autre',checked_in:null}]}));
  expect(await api.travelers(91)).toEqual({leads:[{id:45,name:'Test voyageur',checkedIn:true},{id:46,name:'Autre'}]});
});

test('field programme (#832): the save needs the edition lease and its version, and sends the steps as one input',async()=>{
  fetchMock.mockResolvedValueOnce(response({steps:[],date_depart:'2026-12-12',version:'v-1'}));
  expect(await api.programmeContext(91)).toMatchObject({version:'v-1'});
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_next_edition',operation:'programme_context',id:'91'});
  const steps=[{id:'',jour:'1',heure:'06:30',etape:'Départ',remarque:'',lien_maps:'',consignes:[{id:'',texte:'Passeports'}]}];
  await expect(api.saveProgramme(91,steps,{version:'v-1',claims:{}})).rejects.toMatchObject({status:409});
  await expect(api.saveProgramme(91,steps,{claims})).rejects.toThrow('Rouvrez le programme');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(response({context:{steps,version:'v-2'},editions:[row()],revisions:{91:4}}));
  const result=await api.saveProgramme(91,steps,{version:'v-1',claims});
  const body=Object.fromEntries(fetchMock.mock.calls[1][1].body);
  expect(body).toMatchObject({action:'triplan_next_edition',operation:'programme_save',id:'91'});
  expect(JSON.parse(body.input)).toEqual({steps,version:'v-1'});expect(JSON.parse(body._crm_presence)).toEqual({91:claims[91]});
  expect(result.context.version).toBe('v-2');expect(result.editions[0].id).toBe(91);
});

test('edition rooms (#1165): one hébergement\'s choice is sent with its version under the edition lease',async()=>{
  fetchMock.mockResolvedValueOnce(response({travellers:5,providers:[{id:8102,version:'v-1',selected:[]}]}));
  expect((await api.rooms(91)).providers[0].id).toBe(8102);
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_next_edition',operation:'rooms',id:'91'});
  await expect(api.saveRooms(91,8102,[502],{claims})).rejects.toThrow('Relisez les chambres');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(response({context:{travellers:5,providers:[{id:8102,version:'v-2',selected:[502,503]}]},editions:[row()],revisions:{91:4}}));
  const result=await api.saveRooms(91,'8102',['503',502],{version:'v-1',claims});
  const body=Object.fromEntries(fetchMock.mock.calls[1][1].body);
  expect(body).toMatchObject({action:'triplan_next_edition',operation:'rooms_save',id:'91'});
  expect(JSON.parse(body.input)).toEqual({provider:8102,rooms:[503,502],version:'v-1'});expect(JSON.parse(body._crm_presence)).toEqual({91:claims[91]});
  expect(result.context.providers[0].version).toBe('v-2');expect(result.editions[0].id).toBe(91);
  // A reply without the fresh choice is saved but unconfirmed: never shown as the new choice.
  fetchMock.mockResolvedValueOnce(response({editions:[row()],revisions:{91:5}}));
  await expect(api.saveRooms(91,8102,[502],{version:'v-2',claims})).rejects.toMatchObject({saved:true,uncertain:true});
});

test('edition placement (#1166): one hébergement\'s rooms and people are sent with its version under the edition lease',async()=>{
  fetchMock.mockResolvedValueOnce(response({travellers:['lead:1'],people:[],providers:[{id:8102,version:'v-1',rooms:[]}],free:[]}));
  expect((await api.placement(91)).providers[0].id).toBe(8102);
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toMatchObject({action:'triplan_next_edition',operation:'placement',id:'91'});
  await expect(api.savePlacement(91,8102,[],{claims})).rejects.toThrow('Relisez le placement');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(response({context:{travellers:['lead:1'],people:[],providers:[{id:8102,version:'v-2',rooms:[]}],free:[]},editions:[row()],revisions:{91:4}}));
  const result=await api.savePlacement(91,'8102',[{room:'502',people:['lead:1','user:7']}],{version:'v-1',claims});
  const body=Object.fromEntries(fetchMock.mock.calls[1][1].body);
  expect(body).toMatchObject({action:'triplan_next_edition',operation:'placement_save',id:'91'});
  expect(JSON.parse(body.input)).toEqual({provider:8102,rooms:[{room:502,people:['lead:1','user:7']}],version:'v-1'});expect(JSON.parse(body._crm_presence)).toEqual({91:claims[91]});
  expect(result.context.providers[0].version).toBe('v-2');expect(result.editions[0].id).toBe(91);
  fetchMock.mockResolvedValueOnce(response({editions:[row()],revisions:{91:5}}));
  await expect(api.savePlacement(91,8102,[],{version:'v-2',claims})).rejects.toMatchObject({saved:true,uncertain:true});
});
