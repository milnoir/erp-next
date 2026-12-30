const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-data.js'),'utf8');
const row=extra=>({id:7,name:'Test destination',version:'version-1',revisions:{7:3},canManage:true,canEdit:true,status:'publish',price:'1200',advance:0,days:[],...extra});
const response=(data,status=200)=>({ok:status<400,status,json:async()=>({success:status<400,data})});
let api,fetchMock;
beforeEach(()=>{fetchMock=jest.fn();window.fetch=fetchMock;window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'normal',presenceNonce:'presence'};window.eval(source);api=window.TriplanNextDestinations;});
afterEach(()=>{delete window.TriplanNextDestinations;delete window.TriplanNextConfig;});
test('reads actual fields, zero amounts and unknowns without a fixture fallback',async()=>{
  fetchMock.mockResolvedValue(response({destination:row({price:'',notes:'Actual note',payment:{methods:['transfer']}})}));
  expect(await api.destination(7)).toMatchObject({price:null,advance:0,notes:'Actual note',payment:{methods:['transfer']},revisions:{7:3}});
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_destination',nonce:'normal',operation:'read',id:'7'});
});
test('invalid or unversioned records fail closed',()=>{
  for(const value of [null,{},row({id:0}),row({version:''}),row({revisions:{}})])expect(()=>api.model(value)).toThrow();
});
test('publication capability and edition counts remain canonical, with missing counts unknown',()=>{
  expect(api.model(row()).canPublish).toBe(false);expect(api.model(row()).editionCounts).toEqual({future:null,onSale:null,all:null});
  expect(api.model(row({canPublish:true,editionCounts:{future:0,onSale:'2',all:15}}))).toMatchObject({canPublish:true,editionCounts:{future:0,onSale:2,all:15}});
});
test('field mode catalogue and programme template are always lists (#1057)',()=>{
  const steps=[{id:'s-1',jour:'1',heure:'',etape:'Départ',remarque:'',lien_maps:'',consignes:[]}],activities=[{nom:'Kayak',prix:150.5,prix_achat:90}];
  expect(api.model(row({fieldActivities:activities,fieldProgramme:steps}))).toMatchObject({fieldActivities:activities,fieldProgramme:steps});
  expect(api.model(row({fieldActivities:null,fieldProgramme:'x'}))).toMatchObject({fieldActivities:[],fieldProgramme:[],fieldContacts:[],fieldProviders:[]});
  const contacts=[{nom:'Police',telephone:'19',note:''}],providers=[{id:900,label:'Atlas Quad',group:'Activités'}];
  expect(api.model(row({fieldContacts:contacts,fieldProviders:providers}))).toMatchObject({fieldContacts:contacts,fieldProviders:providers});
});
test('presence uses dedicated nonce and JSON arrays and forwards keepalive',async()=>{
  fetchMock.mockResolvedValue(response({records:{}}));await api.presence('poll',{ids:[7],renew:[7],token:'a-token'},{keepalive:true});
  const request=fetchMock.mock.calls[0][1];expect(request.keepalive).toBe(true);expect(Object.fromEntries(request.body)).toMatchObject({nonce:'presence',ids:'[7]',renew:'[7]',operation:'poll'});
});
test('scoped save includes only target claim and patch, returning actual saved revision',async()=>{
  fetchMock.mockResolvedValue(response({destination:row({version:'version-2',revisions:{7:4},shortTitle:'Changed'})}));
  const saved=await api.saveSection(7,'identity',{shortTitle:'Changed'},{version:'version-1',claims:{7:{token:'valid-token',revision:3},9:{token:'other',revision:2}}});
  const body=Object.fromEntries(fetchMock.mock.calls[0][1].body);expect(JSON.parse(body.patch)).toEqual({shortTitle:'Changed'});expect(JSON.parse(body._crm_presence)).toEqual({7:{token:'valid-token',revision:3}});expect(saved.revisions).toEqual({7:4});expect(body.version).toBe('version-1');
});
test('save cannot start without proof and never retries an ambiguous response',async()=>{
  await expect(api.saveSection(7,'content',{notes:'x'},{version:'v'})).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockRejectedValue(Error('connection lost'));
  await expect(api.saveSection(7,'content',{notes:'x'},{version:'v',claims:{7:{token:'a',revision:0}}})).rejects.toMatchObject({saved:true,uncertain:true});expect(fetchMock).toHaveBeenCalledTimes(1);
});
test('accepted but incomplete write stays uncertain; stale and authorization errors retain status',async()=>{
  const options={version:'v',claims:{7:{token:'a',revision:0}}};fetchMock.mockResolvedValueOnce(response({}));await expect(api.saveSection(7,'content',{notes:'x'},options)).rejects.toMatchObject({saved:true,uncertain:true});
  fetchMock.mockResolvedValueOnce(response({message:'Changed',code:'record_presence_conflict'},409));await expect(api.saveSection(7,'content',{notes:'x'},options)).rejects.toMatchObject({status:409,code:'record_presence_conflict'});
  fetchMock.mockResolvedValueOnce(response({message:'Denied'},403));await expect(api.destination(7)).rejects.toMatchObject({status:403,message:'Denied'});
});
test('environment boundary rejects an external API and aborted read is not a fake empty result',async()=>{
  window.TriplanNextConfig.ajaxUrl='https://foreign.example/ajax';await expect(api.destination(7)).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
  window.TriplanNextConfig.ajaxUrl='/wp-admin/admin-ajax.php';const error=Object.assign(Error('cancelled'),{name:'AbortError'});fetchMock.mockRejectedValue(error);await expect(api.destination(7)).rejects.toBe(error);
});
test('catalogue reads and usage are separate from guarded shared changes',async()=>{
  fetchMock.mockResolvedValueOnce(response({catalogue:{version:'cat-1',departures:[]}}));expect(await api.catalogue(7)).toEqual({version:'cat-1',departures:[]});
  fetchMock.mockResolvedValueOnce(response({count:2,items:[{id:8,title:'Other'}]}));expect((await api.catalogueUsage(7,'departures','Rabat')).count).toBe(2);
  const input={kind:'departures',operation:'update',key:'Rabat',label:'Rabat centre',version:'cat-1'};
  await expect(api.mutateCatalogue(7,input)).rejects.toThrow();expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockResolvedValueOnce(response({catalogue:{version:'cat-2',revisions:{7:4}}}));expect(await api.mutateCatalogue(7,input,{claims:{7:{token:'claim',revision:3},8:{token:'foreign',revision:1}}})).toEqual({version:'cat-2',revisions:{7:4}});
  const body=Object.fromEntries(fetchMock.mock.calls[2][1].body);expect(body.operation).toBe('catalogue_mutate');expect(JSON.parse(body.input)).toEqual(input);expect(JSON.parse(body._crm_presence)).toEqual({7:{token:'claim',revision:3}});
});
test('shared write ambiguity is not replayed; forbidden edits stay ordinary errors',async()=>{
  const input={kind:'faq',operation:'create',question:'Q',answer:'A',version:'cat'},options={claims:{7:{token:'claim',revision:0}}};
  fetchMock.mockResolvedValueOnce(response({message:'Read back required',uncertain:true},500));await expect(api.mutateCatalogue(7,input,options)).rejects.toMatchObject({uncertain:true,saved:true});
  fetchMock.mockResolvedValueOnce(response({message:'Admin only'},403));await expect(api.mutateCatalogue(7,input,options)).rejects.toMatchObject({status:403});expect(fetchMock).toHaveBeenCalledTimes(2);
});
test('accepted shared writes require a new revision receipt before another action is allowed',async()=>{
  const options={claims:{7:{token:'claim',revision:2}}};
  for(const catalogue of [undefined,{version:'v2'},{version:'v2',revisions:{7:2}}]){
    fetchMock.mockResolvedValueOnce(response({catalogue}));await expect(api.mutateCatalogue(7,{kind:'faq',operation:'create'},options)).rejects.toMatchObject({saved:true,uncertain:true});
  }
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
// #644: the PDF export reads the classic markup of one destination.
test('the PDF export reads the classic markup of one destination and refuses an empty answer',async()=>{
  expect(api.model(row()).canExportPdf).toBe(false);expect(api.model(row({canExportPdf:true})).canExportPdf).toBe(true);
  fetchMock.mockResolvedValueOnce(response({html:'<div data-destination-pdf-source></div>'}));
  expect(await api.pdf('7')).toBe('<div data-destination-pdf-source></div>');
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_next_destination',nonce:'normal',operation:'pdf',id:'7'});
  fetchMock.mockResolvedValueOnce(response({html:''}));await expect(api.pdf(7)).rejects.toThrow('Le contenu PDF de cette destination est indisponible.');
  fetchMock.mockResolvedValueOnce(response({message:'Export PDF indisponible pour cette destination.'},403));
  await expect(api.pdf(7)).rejects.toMatchObject({status:403,message:'Export PDF indisponible pour cette destination.'});
});
// #644: provider applicability keeps the classic per-provider request, aimed at this destination.
test('provider applicability lists and writes one box through the classic endpoint with the provider version',async()=>{
  expect(api.model(row()).canEditProviders).toBe(false);expect(api.model(row({canEditProviders:true})).canEditProviders).toBe(true);
  fetchMock.mockResolvedValueOnce(response({rows:[{id:8101,checked:true}]}));expect(await api.providers('7')).toEqual([{id:8101,checked:true}]);
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_prestataire_applicability',nonce:'normal',operation:'list',target:'destination:7'});
  fetchMock.mockResolvedValueOnce(response({rows:null}));expect(await api.providers(7)).toEqual([]);
  fetchMock.mockResolvedValueOnce(response({checked:false,mode:'all',version:'p2'}));
  expect(await api.setProvider(7,{id:8101,version:'p1'},false)).toEqual({checked:false,mode:'all',version:'p2'});
  expect(Object.fromEntries(fetchMock.mock.calls[2][1].body)).toEqual({action:'triplan_prestataire_applicability',nonce:'normal',operation:'set',target:'destination:7',provider_id:'8101',checked:'0',version:'p1'});
});
// #644: restore under the lease and version; duplicate through the classic creation requests.
test('restore needs the lease and the version, sends only its claim and reads back the restored destination',async()=>{
  await expect(api.restore(7,{version:'version-1'})).rejects.toMatchObject({status:409});await expect(api.restore(7,{claims:{7:{token:'claim',revision:3}}})).rejects.toMatchObject({status:409});expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce(response({destination:row({status:'private',version:'version-2',revisions:{7:4}})}));
  const restored=await api.restore(7,{version:'version-1',claims:{7:{token:'claim',revision:3},8:{token:'other',revision:1}}});
  const body=Object.fromEntries(fetchMock.mock.calls[0][1].body);expect(body).toMatchObject({action:'triplan_next_destination',operation:'restore',id:'7',version:'version-1'});expect(JSON.parse(body._crm_presence)).toEqual({7:{token:'claim',revision:3}});
  expect(restored).toMatchObject({status:'private',revisions:{7:4}});
  fetchMock.mockResolvedValueOnce(response({}));await expect(api.restore(7,{version:'version-2',claims:{7:{token:'claim',revision:4}}})).rejects.toMatchObject({saved:true,uncertain:true,message:'Restauration reçue, mais la destination doit être relue.'});
  fetchMock.mockResolvedValueOnce(response({message:'Déjà restaurée',code:'record_presence_conflict'},409));await expect(api.restore(7,{version:'version-2',claims:{7:{token:'claim',revision:4}}})).rejects.toMatchObject({status:409,code:'record_presence_conflict'});
});
test('the model keeps the duplicate and restore capabilities and only a status a restore can return to',()=>{
  expect(api.model(row({status:'trash',canRestore:true,restoreStatus:'private',canDuplicate:'yes'}))).toMatchObject({canRestore:true,restoreStatus:'private',canDuplicate:false});
  expect(api.model(row({canDuplicate:true,restoreStatus:'future'}))).toMatchObject({canDuplicate:true,canRestore:false,restoreStatus:''});
});
test('duplicate reads its source, keeps one request key and marks only a lost answer or a busy lock uncertain',async()=>{
  const payload={duplicate_source:7,title:'Copie',short_title:'Copie courte'},key='next-create-dup-1234567890';
  fetchMock.mockResolvedValueOnce(response({id:7,title:'Atlas',short_title:'A'}));expect((await api.duplicateSource(7)).title).toBe('Atlas');
  expect(Object.fromEntries(fetchMock.mock.calls[0][1].body)).toEqual({action:'triplan_creation_source',nonce:'normal',type:'destination',source:'7'});
  await expect(api.duplicate(payload,{requestId:'short'})).rejects.toThrow('identifiant');expect(fetchMock).toHaveBeenCalledTimes(1);
  fetchMock.mockResolvedValueOnce(response({id:12,type:'destination'}));expect(await api.duplicate(payload,{requestId:key})).toEqual({id:12,type:'destination'});
  const body=Object.fromEntries(fetchMock.mock.calls[1][1].body);expect(body).toMatchObject({action:'triplan_create_object',type:'destination',request_id:key});expect(JSON.parse(body.payload)).toEqual(payload);
  fetchMock.mockResolvedValueOnce(response({message:'Création en cours'},409));await expect(api.duplicate(payload,{requestId:key})).rejects.toMatchObject({status:409,uncertain:true});
  fetchMock.mockResolvedValueOnce(response({message:'Titre requis'},422));await expect(api.duplicate(payload,{requestId:key})).rejects.toMatchObject({status:422,uncertain:false,message:'Titre requis'});
  fetchMock.mockRejectedValueOnce(Error('connection lost'));await expect(api.duplicate(payload,{requestId:key})).rejects.toMatchObject({uncertain:true,message:'Duplication non confirmée. Réessayez la confirmation.'});
});
test('a customer video is sent as a form with its action in the address, so an oversize file still reaches its handler (#1851)',async()=>{
  fetchMock.mockResolvedValue(response({videos:[{id:'a',name:'un.mp4',common:true,cover:'',uses:0}],maxBytes:1048576}));
  const file=new File(['x'],'un.mp4',{type:'video/mp4'});
  expect(await api.videos('save',{id:'',video_file:file,common:1})).toEqual({videos:[{id:'a',name:'un.mp4',common:true,cover:'',uses:0}],maxBytes:1048576});
  const [url,request]=fetchMock.mock.calls[0];expect(String(url)).toBe('http://localhost/wp-admin/admin-ajax.php?action=triplan_next_client_videos');expect(request.body).toBeInstanceOf(FormData);
  expect(request.body.get('operation')).toBe('save');expect(request.body.get('nonce')).toBe('normal');expect(request.body.get('video_file').name).toBe('un.mp4');expect(request.body.get('common')).toBe('1');
  expect(api.model(row({clientVideos:null})).clientVideos).toEqual([]);expect(api.model(row()).clientVideoLibrary).toEqual([]);
});
