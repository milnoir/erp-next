/** « Terrain » (#830): offline outbox, nonce renewal, office change detection and trip screens. */
const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const json=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body,text:async()=>typeof body==='string'?body:JSON.stringify(body)});
const packet=(overrides={})=>({packet_version:3,
  edition:{id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09',prix:1190,statut:'terrain',budget_charges:15000,notes_orga:'Confirmer le surf'},
  participants:[{lead_id:9911,nom_complet:'Sara <b>Chihab</b>',type:'client',telephone:'+212701232787',ville_depart:'Casablanca',chambre:'Chambre 4',total_paye:500,reliquat_du:690,check_call:true,check_depart:false},
    {lead_id:9912,nom_complet:'Omar Guide',type:'staff',telephone:'',ville_depart:'Rabat',chambre:'',total_paye:0,reliquat_du:0,check_call:false,check_depart:false}],
  chambres:[{nom:'Chambre 4',type:'triple',capacite:3}],
  prestataires:[{engage_id:'318:edition_transport_list:0',role:'transport',nom:'Atlas Bus',contact:'Kamal',telephone:'0671012153',prix_negocie:900,unite_prix:'forfait',check_appel:false,lien_maps:null}],
  programme:[{jour:'Vendredi',heure:'17h30',etape:'Départ Rabat',remarque:null,lien_maps:'https://maps.example.test/rabat'},{jour:'Samedi',heure:'09h00',etape:'Surf',remarque:'Combinaisons fournies',lien_maps:'javascript:alert(1)'}],
  ...overrides});

/** Who sleeps where (#1167): the riad's rooms under Bâtiment A › Étage 1 then a suite, the camp's tent, a hotel without chosen rooms. */
const person=(lead_id,nom,user_id=null,role=null)=>({lead_id:user_id?null:lead_id,user_id,nom,role});
const roomingPacket=(overrides={})=>packet({rooming:{hebergements:[
  {id:8102,nom:'Riad <i>Dar</i>',groupes:[{id:500,parent:null,nom:'Bâtiment A',description:'Accueil au rez-de-chaussée'},{id:501,parent:500,nom:'Étage 1',description:'Ascenseur au fond'}],chambres:[
    {id:502,groupe:501,nom:'Chambre 101',description:'Vue jardin',places:2,occupants:[person(9911,'Sara <b>Chihab</b>'),person(0,'Youssef Amrani',17,'accompagnateur')]},
    {id:503,groupe:501,nom:'Chambre 102',description:'',places:3,occupants:[person(9913,'Nâdia Alaoui')]},
    {id:504,groupe:null,nom:'Suite',description:'',places:2,occupants:[]}]},
  {id:8103,nom:'Camp',groupes:[],chambres:[{id:701,groupe:null,nom:'Tente 1',description:'',places:1,occupants:[person(9911,'Sara <b>Chihab</b>')]}]},
  {id:8104,nom:'Hôtel',groupes:[],chambres:[]}],chambres_libres:[]},...overrides});
/** A dated programme (#832): day 2 has a step with consignes, a legacy « 12h30 » time and a step without time. */
const dated=()=>[
  {id:'s1',jour:'1',date:'2026-08-07',heure:'17:30',etape:'Départ Rabat',remarque:null,lien_maps:null,consignes:[{id:'c0',texte:'Compter les bagages',fait:false,fait_at:null}]},
  {id:'s2',jour:'2',date:'2026-08-08',heure:'09:00',etape:'Surf',remarque:'Combinaisons fournies',lien_maps:'https://maps.example.test/surf',consignes:[
    {id:'c1',texte:'Compter les combinaisons',fait:false,fait_at:null},{id:'c2',texte:'Crème solaire',fait:true,fait_at:'2026-08-08T08:40:00+01:00'}]},
  {id:'s3',jour:'2',date:'2026-08-08',heure:'12h30',etape:'Pique-nique',remarque:null,lien_maps:null,consignes:[]},
  {id:'s4',jour:'2',date:'2026-08-08',heure:'',etape:'Sieste',remarque:null,lien_maps:null,consignes:[]},
];
/** Payments in the packet (#833): Sara paid 500 online and 50 for drinks on the trip; Nâdia paid everything. */
const cashPacket=(overrides={})=>{
  const base=packet(overrides);
  base.participants[0].encaissements=[
    {id:'sys-tx-1',source:'systeme',type:'acompte',montant:500,mode:'payzone',note:null,recorded_at:'2026-07-01T10:00:00+01:00',annule:false,raison_annulation:null},
    {id:'e-old',source:'terrain',type:'extra',montant:50,mode:'espece',note:'Boissons',recorded_at:'2026-08-07T18:00:00+01:00',annule:false,raison_annulation:null}];
  base.participants[1].encaissements=[];
  base.participants.push({lead_id:9913,nom_complet:'Nâdia Alaoui',type:'client',telephone:'0612345678',ville_depart:'Casablanca',chambre:'',total_paye:1190,reliquat_du:0,check_call:false,check_depart:false,encaissements:[]});
  return base;
};
/** Activities (#834): Sara and Nâdia surfed together (one entry), Sara also did a quad; the guide prices per person. */
const activityPacket=(overrides={})=>{
  const base=cashPacket(overrides),row=(id,activite,prix,lot,at)=>({id,activite,prix,engage_id:null,lot,recorded_at:at,annule:false,raison_annulation:null});
  base.edition={...base.edition,activites_proposees:['Quad single','Surf','Balade à cheval']};
  base.prestataires=[...base.prestataires,{engage_id:'318:edition_guide_list:0',role:'guide',nom:'Imsouane Surf',contact:'Kamal',telephone:'',prix_negocie:120,unite_prix:'par personne',check_appel:false,lien_maps:null}];
  base.participants[0].activites=[row('a1','Surf',150,'lot-1','2026-08-08T10:00:00+01:00'),row('a3','Quad single',200,null,'2026-08-08T15:00:00+01:00')];
  base.participants[2].activites=[row('a2','Surf',150,'lot-1','2026-08-08T10:00:00+01:00')];
  return base;
};
/** Expenses (#835): a lunch with its receipt and a hotel night; the server totals them in `total_charges`. */
const expensePacket=(overrides={},rows)=>{
  const base=packet(overrides),row=(id,categorie,libelle,montant,extra={})=>({id,categorie,libelle,montant,engage_id:null,note:null,recu:null,recorded_at:'2026-08-07T13:00:00+01:00',annule:false,raison_annulation:null,...extra});
  base.charges=rows||[row('c-old','restauration','Déjeuner',450,{recu:{url:'https://staging.example/wp-content/uploads/recu-318-a.jpg',miniature:'https://staging.example/wp-content/uploads/recu-318-a-300x225.jpg'}})];
  base.edition={...base.edition,total_charges:base.charges.filter(item=>!item.annule).reduce((sum,item)=>sum+item.montant,0),...overrides.edition};
  return base;
};
/** Calls before the trip (#836): two buses of one transporteur (the second paid in full, #511) and a guide already called; Sara was called, Nâdia not yet. */
const prepPacket=(overrides={})=>{
  const base=cashPacket(overrides),bus=(index,deja_paye,reste_a_payer)=>({engage_id:'318:edition_transport_list:'+index,prestataire_id:900,role:'transport',nom:'Atlas Bus',contact:'Kamal',telephone:'0671012153',prix_negocie:4600,unite_prix:'forfait',check_appel:false,lien_maps:'https://maps.example.test/atlas',deja_paye,reste_a_payer});
  base.prestataires=[bus(0,1500,3100),bus(1,4600,0),{engage_id:'318:edition_guide_list:0',prestataire_id:901,role:'guide',nom:'Imsouane Surf',contact:'',telephone:'',prix_negocie:120,unite_prix:'par personne',check_appel:true,lien_maps:null,deja_paye:null,reste_a_payer:null}];
  return base;
};
/** The bilan in the packet (#837): Sara paid 500 and still owes 690; a lunch of 450 MAD was spent. */
const bilanPacket=(overrides={})=>{
  const base=expensePacket(overrides);
  base.bilan={statut:base.edition.statut,entrees:500,depenses:450,difference:50,nombre_depenses:1,categories:[{categorie:'restauration',libelle:'Restauration',montant:450,nombre:1}],
    reste_a_encaisser:690,clients_a_encaisser:1,clients:[{lead_id:9911,nom:'Sara <b>Chihab</b>',reste_du:690}],alertes:['reliquat_non_encaisse:9911'],soumis_at:'',decide_at:'',...overrides.bilan};
  return base;
};
/** A private YouVIP trip linked to a destination (#1500): its own place, dates and people, the destination's programme, kit and contacts, its team. */
const privatePacket=(overrides={})=>({packet_version:1,
  edition:{id:880,type:'youvip',modules:['preparation','programme','equipe'],destination:'Famille <b>Benali</b>',destination_court:'Famille <b>Benali</b>',reference:'Toubkal & Imlil',date_depart:'2026-08-07',date_retour:'2026-08-08',statut:'preparation',nb_personnes:6,notes_orga:'',organisateur:{id:3,nom:'Nadia Alaoui',telephone:'0611111111'}},
  equipe:[{id:17,nom:'Youssef Amrani',telephone:'0600000017',role:'accompagnateur'},{id:18,nom:'Soufian Idrissi',telephone:'0600000018',role:'reperage'}],
  participants:[],programme:dated().slice(0,2),contacts_importants:[{nom:'Gendarmerie royale',telephone:'0524000000',note:'',portee:'destination'}],
  preparation:{materiel:[{id:'m-aaaaaaaaaaaa',texte:'Frontale',source:'destination',fait:false,fait_at:null}],message_bienvenue:''},...overrides});
const privateRow={id:880,type:'youvip',modules:['preparation','programme','equipe'],destination:'Famille <b>Benali</b>',reference:'Toubkal & Imlil',date_depart:'2026-08-07',date_retour:'2026-08-08',statut:'preparation',nb_participants:0,nb_personnes:6,packet_version:1};
const expenseRow=(id,categorie,libelle,montant,extra={})=>({id,categorie,libelle,montant,engage_id:null,note:null,recu:null,recorded_at:'2026-08-07T13:00:00+01:00',annule:false,raison_annulation:null,...extra});
const photo=(name='IMG_1.jpg')=>new File(['photo'],name,{type:'image/jpeg'});
const choose=(input,file)=>{Object.defineProperty(input,'files',{value:file?[file]:[],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));};
let server,calls,online,uuids;
function sync(options={}){
  return window.TriplanFieldSync.create({userId:17,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa',nonceUrl:location.origin+'/wp-admin/admin-ajax.php?action=rest-nonce',
    fetch:async(url,init={})=>{calls.push({url:String(url),init});return server(String(url),init);},online:()=>online,locks:null,uuid:()=>'uuid-'+(++uuids),now:()=>new Date('2026-08-07T19:02:11'),...options});
}
beforeEach(()=>{
  localStorage.clear();calls=[];online=true;uuids=0;jest.useFakeTimers({doNotFake:['queueMicrotask']});
  window.eval(read('field-sync.js'));window.eval(read('field-app.js'));
  server=async()=>json(500,{});
});
afterEach(()=>{jest.useRealTimers();document.body.replaceChildren();});

describe('field sync',()=>{
  // The mobile shell (#1633) runs this file on its own origin; the CRM page never reaches another server.
  test('another server is refused, unless the shell names it with its own fetch',()=>{
    const restUrl='https://staging.example/wp-json/triplan/v1/',origin='https://staging.example';
    expect(()=>sync({restUrl})).toThrow('Session indisponible');
    expect(()=>sync({restUrl,origin,fetch:undefined})).toThrow('Session indisponible');
    expect(()=>sync({restUrl:'https://other.example/wp-json/triplan/v1/',origin})).toThrow('Session indisponible');
    expect(()=>sync({origin})).toThrow('Session indisponible');
    const data=sync({restUrl,origin});expect(data.state().pending).toBe(0);data.destroy();
  });

  test('a receipt kept by the shell is sent after a restart, then leaves its store',async()=>{
    const photos=new Map();online=false;let data=sync({photos});
    const entry=data.record(318,'charge',{categorie:'repas',libelle:'Dîner',montant:900});data.attachReceipt(318,entry.uuid,photo(),'IMG_1.jpg');await settle();
    data.destroy();expect([...photos.keys()]).toEqual([entry.uuid]);
    online=true;server=async url=>url.endsWith('/events')?json(200,{accepted:[entry.uuid],duplicates:[],rejected:[]}):json(200,{recu:{url:'https://x/recu.jpg'}});
    data=sync({photos});expect(data.state().pending).toBe(2);await data.flush();await settle();
    expect(calls.map(call=>call.url.split('/').pop())).toEqual(['events','charge-photo']);expect(photos.size).toBe(0);expect(data.state().pending).toBe(0);data.destroy();
  });

  test('an entry stays on the device while offline, then is sent once with its uuid and device time',async()=>{
    const data=sync();online=false;
    const event=data.record(318,'check_depart',{lead_id:9911,value:true});await settle();
    expect(calls).toHaveLength(0);expect(data.state()).toMatchObject({pending:1,online:false});
    expect(event.recorded_at).toMatch(/^2026-08-07T19:02:11[+-]\d{2}:\d{2}$/);
    expect(JSON.parse(localStorage.getItem('triplan-field:v1:17:outbox'))[0]).toMatchObject({uuid:'uuid-1',editionId:318,state:'pending'});
    online=true;server=async(url,init)=>{const body=JSON.parse(init.body);return json(200,{accepted:body.events.map(row=>row.uuid),duplicates:[],rejected:[],packet_version:4});};
    const states=[];data.subscribe(state=>states.push(state));
    window.dispatchEvent(new Event('online'));await settle();
    expect(calls).toHaveLength(1);
    const sent=JSON.parse(calls[0].init.body);
    expect(calls[0].url).toBe(location.origin+'/wp-json/triplan/v1/field/editions/318/events');
    expect(calls[0].init.headers['X-WP-Nonce']).toBe('aaaaaaaaaa');expect(calls[0].init.credentials).toBe('same-origin');
    expect(sent).toMatchObject({device_id:'uuid-2',app_version:'web',events:[{uuid:'uuid-1',type:'check_depart',payload:{lead_id:9911,value:true}}]});
    expect(data.state().pending).toBe(0);expect(states.at(-1).synced).toEqual([318]);
    data.destroy();
  });
  test('a lost response resends the same uuid; the server duplicate counts as sent',async()=>{
    const data=sync();server=async()=>{throw TypeError('Failed to fetch');};
    data.record(318,'check_depart',{lead_id:9911,value:true});await settle();
    expect(data.state()).toMatchObject({pending:1,online:false});
    server=async(url,init)=>json(200,{accepted:[],duplicates:JSON.parse(init.body).events.map(row=>row.uuid),rejected:[]});
    jest.advanceTimersByTime(5000);await settle();
    expect(calls.map(call=>JSON.parse(call.init.body).events[0].uuid)).toEqual(['uuid-1','uuid-1']);
    expect(data.state().pending).toBe(0);data.destroy();
  });
  test('an expired nonce is renewed once; a closed trip or rejected entry stays visible until dismissed',async()=>{
    let posts=0;
    server=async(url,init)=>{
      if(url.includes('rest-nonce'))return json(200,'bbbbbbbbbb');
      posts++;if(init.headers['X-WP-Nonce']==='aaaaaaaaaa')return json(403,{code:'rest_cookie_invalid_nonce'});
      return url.includes('/318/')?json(409,{error:'edition_cloturee',accepted:[],duplicates:[],rejected:[]}):json(200,{accepted:[],duplicates:[],rejected:[{uuid:'uuid-2',reason:'unknown_type'}]});
    };
    const data=sync();online=false;data.record(318,'check_depart',{lead_id:1,value:true});data.record(319,'mystery',{});online=true;
    await data.flush();
    expect(posts).toBe(3);expect(calls[2].init.headers['X-WP-Nonce']).toBe('bbbbbbbbbb');
    expect(data.pending(318)[0]).toMatchObject({state:'rejected',reason:'edition_cloturee'});
    expect(data.pending(319)[0]).toMatchObject({state:'rejected',reason:'unknown_type'});
    expect(data.state()).toMatchObject({pending:0,rejected:2});
    data.dismiss('uuid-1');expect(data.state().rejected).toBe(1);data.destroy();
  });
  test('a signed-out session keeps entries and reports it',async()=>{
    server=async url=>url.includes('rest-nonce')?json(400,'0'):json(403,{code:'rest_cookie_invalid_nonce'});
    const data=sync();data.record(318,'check_depart',{lead_id:1,value:true});await settle();
    expect(data.state()).toMatchObject({pending:1,session:true,error:''});data.destroy();
  });
  test('office changes ignore the accompagnateur\'s own checks and describe what moved',()=>{
    const before=packet(),after=packet();
    after.participants[0]={...after.participants[0],check_depart:true,check_call:false,chambre:'Chambre 1',reliquat_du:0};
    after.participants.push({lead_id:9913,nom_complet:'Nadia',type:'client'});after.participants.splice(1,1);
    after.prestataires[0]={...after.prestataires[0],check_appel:true};
    expect(window.TriplanFieldSync.diff(before,{...before,participants:before.participants.map(row=>({...row,check_depart:true})),prestataires:before.prestataires.map(row=>({...row,check_appel:true}))})).toEqual([]);
    expect(window.TriplanFieldSync.diff(before,after)).toEqual(['Chambre de Sara <b>Chihab</b> : Chambre 4 → Chambre 1',expect.stringMatching(/^Reste dû de Sara <b>Chihab<\/b> : 690 MAD → 0 MAD$/),'Voyageur ajouté : Nadia','Voyageur retiré : Omar Guide']);
    expect(window.TriplanFieldSync.diff(before,{...before,programme:[],edition:{...before.edition,notes_orga:'Nouveau'}})).toEqual(['Notes de l’organisateur mises à jour','Programme modifié']);
  });
  test('a private trip has no price to report; its people and team are office changes (#1500)',()=>{
    const before=privatePacket(),diff=window.TriplanFieldSync.diff;
    expect(diff(before,privatePacket())).toEqual([]);
    expect(diff(before,privatePacket({edition:{...before.edition,nb_personnes:8},equipe:before.equipe.slice(0,1)}))).toEqual(['Nombre de personnes : 6 → 8','Équipe du voyage modifiée']);
    // A group trip saved before #1500 gains its type and modules without a notice.
    expect(diff(packet(),packet({edition:{...packet().edition,type:'groupe',modules:['preparation']}}))).toEqual([]);
  });
  test('who sleeps where is an office change by hébergement; a trip saved before it reports nothing (#1167)',()=>{
    const diff=window.TriplanFieldSync.diff,after=roomingPacket();
    after.rooming.hebergements[1].chambres[0].occupants=[];after.rooming.hebergements[0].chambres[0].occupants[0].nom='Sara C.';
    expect(diff(roomingPacket(),after)).toEqual(['Chambres modifiées : Camp']);
    const free=occupants=>roomingPacket({rooming:{hebergements:[],chambres_libres:[{nom:'Chambre 4',places:2,occupants}]}});
    expect(diff(free([]),free([person(9911,'Sara')]))).toEqual(['Chambres modifiées']);
    expect(diff(packet(),roomingPacket())).toEqual([]);
  });
  test('a download marks the device up to date, even with nothing to send',async()=>{
    let clock=new Date('2026-08-07T19:02:11');
    server=async url=>url.endsWith('/packet')?json(200,packet()):json(200,[{id:318}]);
    const data=sync({now:()=>clock}),seen=jest.fn();data.subscribe(seen);
    expect(data.state().lastSync).toBeNull();
    await data.trips();expect(data.state().lastSync).toBe(clock.toISOString());
    clock=new Date('2026-08-07T20:15:00');await data.packet(318);
    expect(data.state().lastSync).toBe(clock.toISOString());expect(seen).toHaveBeenLastCalledWith(expect.objectContaining({lastSync:clock.toISOString()}));
    // A failed download keeps the last good time.
    server=async()=>json(500,{});clock=new Date('2026-08-07T21:00:00');await expect(data.packet(318)).rejects.toThrow();
    expect(data.state().lastSync).toBe(new Date('2026-08-07T20:15:00').toISOString());data.destroy();
  });
  test('an accepted check updates the saved trip until the next download (#831)',async()=>{
    server=async(url,init)=>url.endsWith('/packet')?json(200,packet()):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    data.record(318,'check_depart',{lead_id:9911,value:true});data.record(318,'check_call',{lead_id:9912,value:true});await data.flush();
    const people=data.cached(318).packet.participants;
    expect([people[0].check_depart,people[1].check_call]).toEqual([true,true]);expect(data.cached(318).changes).toEqual([]);data.destroy();
  });
  test('a tick is not an office change, and an accepted tick updates the saved trip (#832)',async()=>{
    const before=packet({programme:dated()}),after=packet({programme:dated()});
    after.programme[1].consignes[0]={...after.programme[1].consignes[0],fait:true,fait_at:'2026-08-08T09:05:00+01:00'};
    expect(window.TriplanFieldSync.diff(before,after)).toEqual([]);
    after.programme[1].consignes[0].texte='Compter et rincer';
    expect(window.TriplanFieldSync.diff(before,after)).toEqual(['Programme modifié']);
    server=async(url,init)=>url.endsWith('/packet')?json(200,packet({programme:dated()})):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    const event=data.record(318,'consigne',{consigne_id:'c1',value:true});data.record(318,'consigne',{consigne_id:'c2',value:false});await data.flush();
    const [c1,c2]=data.cached(318).packet.programme[1].consignes;
    expect(c1).toMatchObject({fait:true,fait_at:event.recorded_at});expect(c2).toMatchObject({fait:false,fait_at:null});
    expect(data.cached(318).changes).toEqual([]);data.destroy();
  });
  test('field cash is not an office change; an accepted entry and its cancellation update the saved trip (#833)',async()=>{
    const before=cashPacket(),field=cashPacket(),office=cashPacket();
    field.participants[0]={...field.participants[0],total_paye:1190,reliquat_du:0,encaissements:[...field.participants[0].encaissements,{id:'e1',source:'terrain',type:'reliquat',montant:690,mode:'espece',note:null,recorded_at:'2026-08-08T09:00:00+01:00',annule:false,raison_annulation:null}]};
    expect(window.TriplanFieldSync.diff(before,field)).toEqual([]);
    office.participants[0]={...office.participants[0],total_paye:1000,reliquat_du:190,encaissements:[...office.participants[0].encaissements,{id:'sys-tx-2',source:'systeme',type:'acompte',montant:500,mode:'virement',note:null,recorded_at:null,annule:false,raison_annulation:null}]};
    expect(window.TriplanFieldSync.diff(before,office)).toEqual([expect.stringMatching(/^Reste dû de Sara <b>Chihab<\/b> : 690 MAD → 190 MAD$/)]);
    server=async(url,init)=>url.endsWith('/packet')?json(200,cashPacket()):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    const entry=data.record(318,'encaissement',{lead_id:9911,montant:300,type:'reliquat',mode:'virement',compte:'taha'});data.record(318,'annulation',{target_uuid:'e-old',raison:'Doublon'});await data.flush();
    const sara=data.cached(318).packet.participants[0];
    expect(sara.encaissements.find(row=>row.id===entry.uuid)).toMatchObject({source:'terrain',montant:300,mode:'virement',compte:'taha',annule:false,recorded_at:entry.recorded_at});
    expect(sara.encaissements.find(row=>row.id==='e-old')).toMatchObject({annule:true,raison_annulation:'Doublon'});
    // The totals move as the server moves them (2026-12-08): the payment counts at once; the cancelled extra never counted for the trip.
    expect([sara.total_paye,sara.reliquat_du,sara.reste_total]).toEqual([800,390,390]);expect(data.cached(318).changes).toEqual([]);data.destroy();
  });
  test('activities are not an office change; several entries are kept at once and update the saved trip once accepted (#834)',async()=>{
    const before=activityPacket(),field=activityPacket();
    field.participants[0].activites=[...field.participants[0].activites,{id:'a9',activite:'Jet Sky',prix:300,engage_id:null,lot:'l9',recorded_at:'2026-08-08T16:00:00+01:00',annule:false,raison_annulation:null}];
    expect(window.TriplanFieldSync.diff(before,field)).toEqual([]);
    server=async(url,init)=>url.endsWith('/packet')?json(200,activityPacket()):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);online=false;
    const events=data.recordAll(318,[{type:'activite',payload:{lead_id:9911,activite:'Quad single',prix:200,prix_achat:120,lot:'l1'}},{type:'activite',payload:{lead_id:9913,activite:'Quad single',prix:200,lot:'l1'}}]);
    expect(events.map(row=>[row.type,row.state,row.recorded_at])).toEqual([['activite','pending',events[0].recorded_at],['activite','pending',events[0].recorded_at]]);
    expect(data.state().pending).toBe(2);expect(data.recordAll(318,[])).toEqual([]);
    data.record(318,'annulation',{target_uuid:'a1',raison:'Erreur de prix'});
    online=true;await data.flush();
    const people=data.cached(318).packet.participants,sara=people[0],nadia=people[2];
    expect(sara.activites.find(row=>row.id===events[0].uuid)).toMatchObject({activite:'Quad single',prix:200,prix_achat:120,lot:'l1',annule:false,recorded_at:events[0].recorded_at});
    expect(nadia.activites.find(row=>row.id===events[1].uuid)).toMatchObject({activite:'Quad single',prix:200,prix_achat:null});
    expect(sara.activites.find(row=>row.id==='a1')).toMatchObject({annule:true,raison_annulation:'Erreur de prix'});
    expect(data.cached(318).changes).toEqual([]);data.destroy();
  });
  test('expenses are not an office change; an accepted expense, its cancellation and its receipt update the saved trip (#835)',async()=>{
    const before=expensePacket(),field=expensePacket({},[...expensePacket().charges,expenseRow('c9','transport','Taxi',120)]);
    field.edition.total_charges=570;
    expect(window.TriplanFieldSync.diff(before,field)).toEqual([]);
    expect(window.TriplanFieldSync.diff(before,expensePacket({edition:{...packet().edition,budget_charges:18000}})).map(text=>text.replace(/\s/g,' '))).toEqual(['Budget des dépenses : 15 000 MAD → 18 000 MAD']);
    const recu={url:'https://staging.example/wp-content/uploads/recu-318-b.jpg',miniature:'https://staging.example/wp-content/uploads/recu-318-b-300x225.jpg'};
    server=async(url,init)=>url.endsWith('/packet')?json(200,expensePacket()):url.endsWith('/charge-photo')?json(200,{attachment_id:71,charge_uuid:init.body.get('charge_uuid'),recu}):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);online=false;calls.length=0;
    const entry=data.record(318,'charge',{categorie:'transport',libelle:'Taxi',montant:120});
    data.attachReceipt(318,entry.uuid,photo(),'IMG_1.jpg');data.record(318,'annulation',{target_uuid:'c-old',raison:'Doublon'});await settle();
    // The photo waits in this page with its expense; it counts as an entry waiting to be sent.
    expect(calls).toHaveLength(0);expect(data.state().pending).toBe(3);
    expect(data.receipts(318)).toEqual([{editionId:318,charge:entry.uuid,name:'IMG_1.jpg',state:'waiting',error:''}]);expect(data.receipts(319)).toEqual([]);
    online=true;await data.flush();
    // The expense goes first; its receipt follows as a form upload with the nonce and no JSON type.
    expect(calls.map(call=>call.url.split('/').pop())).toEqual(['events','charge-photo']);
    const upload=calls[1].init;
    expect(upload.method).toBe('POST');expect(upload.body).toBeInstanceOf(FormData);expect(upload.headers).toEqual({'X-WP-Nonce':'aaaaaaaaaa'});
    expect(upload.body.get('charge_uuid')).toBe(entry.uuid);expect(upload.body.get('photo').name).toBe('IMG_1.jpg');
    const saved=data.cached(318).packet;
    expect(saved.charges.find(row=>row.id===entry.uuid)).toMatchObject({categorie:'transport',libelle:'Taxi',montant:120,recu,annule:false,recorded_at:entry.recorded_at});
    expect(saved.charges.find(row=>row.id==='c-old')).toMatchObject({annule:true,raison_annulation:'Doublon'});
    // The amount spent moves as the server moves it (2026-12-08): the taxi counts, the cancelled lunch no longer does.
    expect(saved.edition.total_charges).toBe(120);expect(data.cached(318).changes).toEqual([]);
    expect(data.receipts()).toEqual([]);expect(data.state().pending).toBe(0);data.destroy();
  });
  test('a receipt follows its expense: dropped when the expense is refused or cancelled, kept when the network fails, replaceable when refused (#835)',async()=>{
    let photoReply=()=>json(200,{recu:null});
    server=async(url,init)=>{
      if(url.endsWith('/charge-photo'))return photoReply(init.body.get('charge_uuid'));
      const events=JSON.parse(init.body).events;
      return json(200,{accepted:events.filter(row=>row.payload.montant>0).map(row=>row.uuid),duplicates:[],rejected:events.filter(row=>!(row.payload.montant>0)).map(row=>({uuid:row.uuid,reason:'montant_invalide'}))});
    };
    const data=sync();online=false;
    const refused=data.record(318,'charge',{categorie:'autre',libelle:'Erreur',montant:0});data.attachReceipt(318,refused.uuid,photo());
    online=true;await data.flush();
    expect(calls.map(call=>call.url.split('/').pop())).toEqual(['events']);expect(data.receipts(318)).toEqual([]);
    data.dismiss(refused.uuid);calls.length=0;

    photoReply=()=>{throw TypeError('Failed to fetch');};
    const lunch=data.record(318,'charge',{categorie:'restauration',libelle:'Déjeuner',montant:300});data.attachReceipt(318,lunch.uuid,photo());await data.flush();await settle();
    expect(data.receipts(318)).toMatchObject([{charge:lunch.uuid,state:'waiting'}]);expect(data.state().pending).toBe(1);
    photoReply=()=>json(413,{code:'recu_trop_lourd',message:'Le reçu dépasse 10 Mo.'});
    jest.advanceTimersByTime(5000);await settle();await data.flush();
    expect(data.receipts(318)).toMatchObject([{charge:lunch.uuid,state:'failed',error:'Le reçu dépasse 10 Mo.'}]);expect(data.state().pending).toBe(0);
    photoReply=uuid=>json(200,{recu:{url:'https://staging.example/r.jpg',miniature:'https://staging.example/r.jpg'},charge_uuid:uuid});
    data.attachReceipt(318,lunch.uuid,photo('autre.jpg'));await data.flush();
    expect(data.receipts(318)).toEqual([]);expect(calls.at(-1).init.body.get('photo').name).toBe('autre.jpg');

    photoReply=()=>json(409,{code:'charge_annulee',message:'Cette dépense est annulée.'});
    data.attachReceipt(318,lunch.uuid,photo());await data.flush();
    expect(data.receipts(318)).toEqual([]);
    online=false;data.attachReceipt(318,'c-old',photo());data.dropReceipt('c-old');
    expect(data.receipts()).toEqual([]);data.destroy();
  });
  test('a provider called is not an office change and ticks every line of that provider; a new reste à payer is one (#836, #511)',async()=>{
    const before=prepPacket(),after=prepPacket();
    after.prestataires=after.prestataires.map(row=>({...row,check_appel:!row.check_appel}));
    expect(window.TriplanFieldSync.diff(before,after)).toEqual([]);
    // A trip saved on the device before #836 and #511 has no provider id nor balance: nothing to report.
    const saved=prepPacket();saved.prestataires=saved.prestataires.map(({prestataire_id,deja_paye,reste_a_payer,...row})=>row);
    expect(window.TriplanFieldSync.diff(saved,before)).toEqual([]);
    after.prestataires[0]={...after.prestataires[0],deja_paye:4600,reste_a_payer:0};
    expect(window.TriplanFieldSync.diff(before,after)).toEqual([expect.stringMatching(/^Reste à payer à Atlas Bus : 3\s100 MAD → 0 MAD$/)]);

    server=async(url,init)=>url.endsWith('/packet')?json(200,prepPacket()):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    data.record(318,'check_appel',{prestataire_id:900,role:'transport',value:true});data.record(318,'check_appel',{prestataire_id:901,role:'guide',value:false});await data.flush();
    expect(data.cached(318).packet.prestataires.map(row=>row.check_appel)).toEqual([true,true,false]);expect(data.cached(318).changes).toEqual([]);data.destroy();
  });
  test('an expense paid to a provider is not an office change; an office payment of the same amount still is',async()=>{
    // The server never takes the field's expenses off « reste à payer » (FieldCallsTest): only the office moves it.
    const charges=[];let paid=1500;
    server=async(url,init)=>{
      if(url.endsWith('/packet')){const reply=prepPacket();reply.charges=charges.map(row=>({...row}));reply.prestataires[0]={...reply.prestataires[0],deja_paye:paid,reste_a_payer:4600-paid};return json(200,reply);}
      const events=JSON.parse(init.body).events;
      for(const row of events){
        if(row.type==='charge')charges.push({id:row.uuid,note:null,recu:null,recorded_at:row.recorded_at,annule:false,raison_annulation:null,...row.payload});
        else for(const item of charges)if(item.id===row.payload.target_uuid)item.annule=true;
      }
      return json(200,{accepted:events.map(row=>row.uuid),duplicates:[],rejected:[]});
    };
    const data=sync();await data.packet(318);
    const pay=()=>data.record(318,'charge',{categorie:'transport',libelle:'Atlas Bus',montant:3100,engage_id:'318:edition_transport_list:0'});
    const first=pay();await data.flush();
    expect(data.cached(318).changes).toEqual([]);expect((await data.packet(318)).changes).toEqual([]);
    data.record(318,'annulation',{target_uuid:first.uuid,raison:'Doublon'});await data.flush();
    expect((await data.packet(318)).changes).toEqual([]);
    // The office enters « Déjà payé » for exactly what the guide noted: its own change, announced.
    pay();await data.flush();paid=4600;
    expect((await data.packet(318)).changes).toEqual([expect.stringMatching(/^Reste à payer à Atlas Bus : 3\s100 MAD → 0 MAD$/)]);data.destroy();
  });
  test('an accepted call of an activity provider updates the saved trip (2026-12-08)',async()=>{
    const withProvider=()=>({...prepPacket(),prestataires_activites:[{engage_id:'318:activite:950',prestataire_id:950,role:'activite',nom:'Atlas Quad',contact:'',telephone:'',lien_maps:null,activites:['Quad'],check_appel:false}]});
    server=async(url,init)=>url.endsWith('/packet')?json(200,withProvider()):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    data.record(318,'check_appel',{prestataire_id:950,role:'activite',value:true});await data.flush();
    expect(data.cached(318).packet.prestataires_activites[0].check_appel).toBe(true);
    expect(data.cached(318).packet.prestataires.map(row=>row.check_appel)).toEqual([false,false,true]);data.destroy();
  });
  test('a download with nothing to report moves the baseline, so a later office change shows (#836)',async()=>{
    // The trip was saved on the device before #836: its baseline has no provider balance.
    let reply=prepPacket();reply.prestataires=reply.prestataires.map(({prestataire_id,deja_paye,reste_a_payer,...row})=>row);
    server=async()=>json(200,reply);
    const data=sync();await data.packet(318);
    reply=prepPacket();expect((await data.packet(318)).changes).toEqual([]);
    expect(data.cached(318).seen.prestataires[0].reste_a_payer).toBe(3100);
    reply=prepPacket();reply.prestataires[0]={...reply.prestataires[0],deja_paye:4600,reste_a_payer:0};
    const paid=/^Reste à payer à Atlas Bus : 3\s100 MAD → 0 MAD$/;
    expect((await data.packet(318)).changes).toEqual([expect.stringMatching(paid)]);
    // A change not yet acknowledged keeps its baseline across downloads.
    expect((await data.packet(318)).changes).toEqual([expect.stringMatching(paid)]);
    data.acknowledge(318);expect((await data.packet(318)).changes).toEqual([]);data.destroy();
  });
  test('the bilan is submitted online once every entry of the trip is sent; only the office decisions are office changes (#837)',async()=>{
    const before=packet(),moved=statut=>({...before,edition:{...before.edition,statut}});
    expect(window.TriplanFieldSync.diff(before,moved('soumis'))).toEqual([]);
    expect(window.TriplanFieldSync.diff(moved('soumis'),moved('valide'))).toEqual(['Bilan validé par le bureau']);
    expect(window.TriplanFieldSync.diff(moved('valide'),moved('cloture'))).toEqual(['Voyage clôturé par le bureau : plus aucune saisie']);
    let refuse=false;
    server=async(url,init)=>url.endsWith('/soumettre')
      ?(refuse?json(409,{ok:false,error:'edition_validee',code:'edition_validee',message:'Le bureau a déjà validé ce bilan.',warnings:[]}):json(200,{ok:true,warnings:['reliquat_non_encaisse:9911']}))
      :json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();online=false;
    data.record(318,'charge',{categorie:'transport',libelle:'Taxi',montant:120});await settle();
    // An entry still on the phone would be missing from the bilan the office reads.
    await expect(data.submit(318)).rejects.toMatchObject({code:'saisies_en_attente',message:'Des saisies de ce voyage attendent encore l’envoi.'});
    expect(calls).toHaveLength(0);
    online=true;await data.flush();calls.length=0;
    await expect(data.submit(318)).resolves.toEqual({ok:true,warnings:['reliquat_non_encaisse:9911']});
    expect(calls.map(call=>[call.url.replace(location.origin,''),call.init.method,call.init.body])).toEqual([['/wp-json/triplan/v1/field/editions/318/soumettre','POST','{}']]);
    refuse=true;
    await expect(data.submit(318)).rejects.toMatchObject({status:409,code:'edition_validee',message:'Le bureau a déjà validé ce bilan.'});
    data.destroy();
  });
  test('kit ticks, traveller marks and departure places update the saved trip; the closure sends its amounts (#1057, #1059, #1063)',async()=>{
    const base=()=>{const value=packet();value.preparation={materiel:[{id:'m-aaaaaaaaaaaa',texte:'Trousse',source:'commun',fait:false,fait_at:null}],message_bienvenue:''};return value;};
    server=async(url,init)=>url.endsWith('/packet')?json(200,base()):url.endsWith('/soumettre')?json(200,{ok:true,warnings:[]}):json(200,{accepted:JSON.parse(init.body).events.map(row=>row.uuid),duplicates:[],rejected:[]});
    const data=sync();await data.packet(318);
    data.record(318,'check_materiel',{materiel_id:'m-aaaaaaaaaaaa',value:true});
    data.record(318,'etat',{lead_id:9911,value:'abandon'});
    data.record(318,'ville_depart',{lead_id:9911,value:'Rabat'});
    await data.flush();
    const copy=data.cached(318);
    expect(data.state().pending).toBe(0);
    expect(copy.packet.preparation.materiel[0]).toMatchObject({fait:true,fait_at:expect.any(String)});
    expect(copy.packet.participants[0]).toMatchObject({etat:'abandon',ville_depart:'Rabat'});
    // The field's own departure place is not an office change.
    expect(copy.changes).toEqual([]);
    calls.length=0;
    const body={prestataires:[{engage_id:'318:edition_transport_list:0',montant:900,commentaire:''}],commentaire:'RAS'};
    await expect(data.submit(318,body)).resolves.toEqual({ok:true,warnings:[]});
    expect(JSON.parse(calls.at(-1).init.body)).toEqual(body);
    data.destroy();
  });
  test('trips no longer assigned leave the device unless entries for them still wait',async()=>{
    server=async url=>url.endsWith('/packet')?json(200,packet()):json(200,[{id:318},{id:319}]);
    const data=sync();await data.trips();await data.packet(318);await data.packet(319);await data.packet(320);
    online=false;data.record(319,'check_depart',{lead_id:1,value:true});online=true;
    server=async()=>json(200,[]);await data.trips();
    expect(data.cached(318)).toBeNull();expect(data.cached(319)).not.toBeNull();expect(data.cached(320)).toBeNull();data.destroy();
  });
});

describe('field app screens',()=>{
  let host,controller,pushState,replaceState,notices=[];const mounted=[];
  const config=(query={})=>({user:{id:17,name:'Youssef Amrani'},assetVersion:'abc',route:{query},fieldApp:{enabled:true,restUrl:location.origin+'/wp-json/triplan/v1/',restNonce:'aaaaaaaaaa',nonceUrl:''}});
  async function mount(query,data=sync()){
    mounted.push(data);
    document.body.innerHTML='<main id="host"></main>';host=document.querySelector('main');pushState=jest.fn();replaceState=jest.fn();
    notices=[];controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:config(query),history:{pushState,replaceState},notice:message=>notices.push(message)});await controller.ready;await settle();return data;
  }
  // Each test's sync stops listening, so a later « online » event does not resend its outbox (#1374).
  afterEach(()=>{controller?.destroy();mounted.splice(0).forEach(data=>data.destroy());window.history.replaceState(null,'','/');});
  test('the module switched off shows an explicit state and calls nothing',async()=>{
    document.body.innerHTML='<main></main>';host=document.querySelector('main');
    controller=window.TriplanNextFieldApp.mount(host,{config:{user:{id:17},fieldApp:{enabled:false}}});
    expect(host.textContent).toContain('Module terrain désactivé');expect(calls).toHaveLength(0);
  });
  const submit=form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  const outbox=()=>JSON.parse(localStorage.getItem('triplan-field:v1:17:outbox')||'[]');
  const text=node=>node.textContent.replace(/\s/g,' ');
  const type=(node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));};
  const fieldMode=()=>document.documentElement.classList.contains('field-mode');
  test('trips are grouped by their dates and open into field mode: the trip’s header, five tabs and back to the CRM (#1056)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    server=async url=>url.endsWith('/packet')?json(200,packet()):json(200,[
      {id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09',statut:'terrain',nb_participants:2},
      {id:400,destination:'Toubkal <script>',date_depart:'2026-09-20',date_retour:'2026-09-22',statut:'preparation',nb_participants:12},
      {id:200,destination:'Merzouga',date_depart:'2026-05-01',date_retour:'2026-05-03',statut:'cloture',nb_participants:20}]);
    await mount();
    const sections=[...host.querySelectorAll('.field-section h3')].map(node=>node.textContent);
    expect(sections).toEqual(['En cours 1','À venir 1','Terminés 1']);
    expect(host.querySelector('script')).toBeNull();expect(host.textContent).toContain('Toubkal <script>');
    expect([fieldMode(),host.querySelector('[data-field-tabs]').hidden,host.querySelector('[data-field-fab]').hidden,host.querySelector('[data-field-close-open]').hidden]).toEqual([false,true,true,true]);
    host.querySelector('[data-field-open="318"]').click();await settle();
    const url=pushState.mock.calls[0][2];
    expect(url).toContain('edition_id=318');expect(url).toContain('vue=programme');
    // During the trip, field mode opens on the programme, under the trip's own header.
    expect(fieldMode()).toBe(true);
    expect(host.querySelector('[data-field-title]').textContent).toBe('Imsouane');
    expect(host.querySelector('[data-field-subtitle]').textContent).toMatch(/ · En cours$/);
    expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe('Retour au CRM');
    const tabs=[...host.querySelectorAll('[data-field-tab]')];
    // Icons only, each named for screen readers; the highlight sits under the tab opened.
    expect(tabs.map(node=>[node.textContent,node.getAttribute('aria-label')])).toEqual([['','Préparation'],['','Présences'],['','Programme'],['','Activités'],['','Paiements']]);
    expect(tabs.map(node=>node.getAttribute('aria-current'))).toEqual([null,null,'page',null,null]);
    const bar=host.querySelector('[data-field-tabs]');
    expect([bar.style.getPropertyValue('--field-tab'),bar.classList.contains('has-current')]).toEqual(['2',true]);
    expect([bar.hidden,host.querySelector('[data-field-fab]').hidden,host.querySelector('[data-field-close-open]').hidden]).toEqual([false,false,false]);
    // The expenses button is a bill; « Clôturer » is an icon; no refresh button.
    const fab=host.querySelector('[data-field-fab]');
    expect([fab.textContent,fab.getAttribute('aria-label'),!!fab.querySelector('.fa-money-bill-wave')]).toEqual(['','Dépenses',true]);
    expect([host.querySelector('[data-field-close-open]').textContent,host.querySelector('[data-field-close-open]').getAttribute('aria-label')]).toEqual(['','Clôturer le voyage']);
    expect(host.querySelector('[data-field-refresh]')).toBeNull();
    expect([...host.querySelectorAll('b')].some(node=>node.textContent==='Chihab')).toBe(false);
    const links=[...host.querySelectorAll('[data-field-block="programme"] a')].map(node=>node.getAttribute('href'));
    expect(links).toEqual(['https://maps.example.test/rabat']);
    // The rooms are in Présences › Chambres since #1167.
    expect(host.querySelector('[data-field-block="chambres"]')).toBeNull();
    expect(host.querySelector('[data-field-changes]')).toBeNull();
    // A tab keeps the trip's header; each traveller can be called.
    host.querySelector('[data-field-tab="checkin"]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=presences');
    expect(host.querySelector('[data-field-title]').textContent).toBe('Imsouane');
    expect(host.querySelector('[data-field-tab="checkin"]').getAttribute('aria-current')).toBe('page');expect(bar.style.getPropertyValue('--field-tab')).toBe('1');
    expect(host.querySelector('a[href="tel:+212701232787"]').getAttribute('aria-label')).toBe('Appeler Sara <b>Chihab</b>');
    expect(host.querySelector('[data-field-row="9912"]').textContent).toContain('Équipe');
    // The arrow goes back to the CRM: the trip list, with the CRM menu and header.
    host.querySelector('[data-field-back]').click();await settle();
    expect([fieldMode(),host.querySelector('[data-field-tabs]').hidden,host.querySelector('[data-field-title]').textContent]).toEqual([false,true,'Mes voyages']);
  });
  test('offline, the saved trip opens with its date; office changes wait for « J’ai vu »',async()=>{
    window.history.replaceState(null,'','/?edition_id=318&vue=programme');
    server=async()=>json(200,packet());const data=await mount({edition_id:'318'});
    expect(host.querySelector('.field-changes')).toBeNull();
    server=async()=>json(200,packet({programme:[]}));await controller.heartbeat();await settle();
    expect(host.querySelector('.field-changes').textContent).toContain('Programme modifié');
    host.querySelector('[data-field-seen]').click();expect(host.querySelector('.field-changes')).toBeNull();
    controller.destroy();server=async()=>{throw TypeError('offline');};online=false;
    await mount({edition_id:'318'},data);
    expect(host.querySelector('.field-freshness').textContent).toContain('Données enregistrées sur cet appareil');
    expect(host.querySelector('[data-field-block="programme"]').textContent).toContain('Programme non renseigné');
    expect(host.querySelector('[data-field-sync]').getAttribute('aria-label')).toContain('Hors ligne');
    expect(host.querySelector('[data-field-sync-text]').textContent).toBe('Hors ligne');
    window.history.replaceState(null,'','/');
  });
  test('présences › chambres: who sleeps where by hébergement and floor, each traveller ticked as in the list, also offline (#1167)',async()=>{
    const base=roomingPacket();base.participants.push({lead_id:9913,nom_complet:'Nâdia Alaoui',type:'client',telephone:'0612345678',ville_depart:'Rabat',chambre:'',total_paye:0,reliquat_du:0,check_call:false,check_depart:true});
    window.history.replaceState(null,'','/?edition_id=318&vue=presences');
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});const data=await mount({edition_id:'318'});
    const views=()=>[...host.querySelectorAll('[data-field-checkin-view]')].map(node=>[node.textContent.trim(),node.getAttribute('aria-pressed')]);
    const switches=()=>[...host.querySelectorAll('[data-field-rooming-hotel]')].map(node=>[node.textContent,node.getAttribute('aria-pressed')]);
    const rooms=()=>[...host.querySelectorAll('.field-room')].map(node=>[text(node.querySelector('h4')),...[...node.querySelectorAll('.field-room-person')].map(row=>[text(row.querySelector('strong')),row.querySelector('[data-field-check]')?.getAttribute('aria-pressed')??'équipe'])]);
    const count=()=>host.querySelector('[data-field-presence-count]').textContent;
    // The list first; the rooms are one tap away.
    expect(views()).toEqual([['Présences','true'],['Chambres','false']]);
    expect([host.querySelector('[data-field-room-hotels]').innerHTML,host.querySelectorAll('.field-room').length]).toEqual(['',0]);
    host.querySelector('[data-field-checkin-view="rooms"]').click();
    expect(views().map(row=>row[1])).toEqual(['false','true']);
    expect([host.querySelector('.field-search').hidden,host.querySelector('[data-field-places]').hidden,count()]).toEqual([true,true,'1 / 2 présents · équipe 0 / 1']);
    expect(switches()).toEqual([['Riad <i>Dar</i>','true'],['Camp','false'],['Hôtel','false']]);
    expect([...host.querySelectorAll('.field-room-group h3')].map(text)).toEqual(['Bâtiment A › Étage 1']);
    expect([...host.querySelectorAll('.field-rooming-note')].map(text)).toEqual(['Bâtiment A Accueil au rez-de-chaussée','Étage 1 Ascenseur au fond']);
    expect(rooms()).toEqual([
      ['Chambre 101 Complète · 0 / 1 présent',['Sara <b>Chihab</b>','false'],['Youssef Amrani Accompagnateur','équipe']],
      ['Chambre 102 2 places libres · 1 / 1 présent',['Nâdia Alaoui','true']],
      ['Suite Libre · 2 places']]);
    expect(text(host.querySelector('.field-room .field-room-note'))).toBe('Vue jardin');
    expect(host.querySelector('.field-room-person b,[data-field-rooming-hotel] i')).toBeNull();
    // A tick in a room works without network, as in the list.
    online=false;host.querySelector('.field-room [data-field-check="9911"]').click();await settle();
    expect(outbox()).toEqual([expect.objectContaining({type:'check_depart',payload:{lead_id:9911,value:true},state:'pending'})]);
    expect([rooms()[0],count()]).toEqual([['Chambre 101 Complète · 1 / 1 présent',['Sara <b>Chihab</b>','true'],['Youssef Amrani Accompagnateur','équipe']],'2 / 2 présents · équipe 0 / 1']);
    // The camp keeps the view; a hébergement without chosen rooms says so.
    host.querySelector('[data-field-rooming-hotel="8103"]').click();
    expect([switches().map(row=>row[1]),rooms(),host.querySelectorAll('.field-room-group h3').length]).toEqual([['false','true','false'],[['Tente 1 Complète · 1 / 1 présent',['Sara <b>Chihab</b>','true']]],0]);
    host.querySelector('[data-field-rooming-hotel="8104"]').click();
    expect(text(host.querySelector('[data-field-checkin-list]'))).toBe('Chambres pas encore choisies par l’organisateur.');
    // The saved trip without network: the rooms, with the tick still waiting.
    controller.destroy();server=async()=>{throw TypeError('offline');};
    await mount({edition_id:'318'},data);host.querySelector('[data-field-checkin-view="rooms"]').click();
    expect(host.querySelector('.field-freshness').textContent).toContain('Données enregistrées sur cet appareil');
    expect(rooms().map(row=>row[0])).toEqual(['Chambre 101 Complète · 1 / 1 présent','Chambre 102 2 places libres · 1 / 1 présent','Suite Libre · 2 places']);
    // Until a hébergement has chosen rooms, the free rooms; one hébergement shows its name; a trip without rooms has no switch.
    controller.destroy();localStorage.clear();online=true;
    server=async()=>json(200,roomingPacket({rooming:{hebergements:[{id:8104,nom:'Hôtel',groupes:[],chambres:[]}],chambres_libres:[{nom:'Chambre 4',places:3,occupants:[person(9911,'Sara <b>Chihab</b>')]}]}}));
    await mount({edition_id:'318'});host.querySelector('[data-field-checkin-view="rooms"]').click();
    expect([host.querySelector('[data-field-room-hotels]').innerHTML,rooms()]).toEqual(['',[['Chambre 4 2 places libres · 0 / 1 présent',['Sara <b>Chihab</b>','false']]]]);
    server=async()=>json(200,roomingPacket({rooming:{hebergements:[roomingPacket().rooming.hebergements[1]],chambres_libres:[]}}));await controller.heartbeat();await settle();
    expect([switches(),text(host.querySelector('.field-rooming-hotel')),rooms().length]).toEqual([[],' Camp',1]);
    controller.destroy();localStorage.clear();server=async()=>json(200,packet({chambres:[]}));await mount({edition_id:'318'});
    expect([host.querySelector('[data-field-checkin-views]').hidden,host.querySelectorAll('[data-field-check]').length]).toEqual([true,2]);
    window.history.replaceState(null,'','/');
  });
  test('a trip never opened online explains how to make it available',async()=>{
    server=async()=>{throw TypeError('offline');};online=false;await mount({edition_id:'999'});
    expect(host.textContent).toContain('Voyage non enregistré sur cet appareil');expect(host.querySelector('[data-field-retry]')).not.toBeNull();
  });
  test('a tab keeps its focus; each screen opened from the page takes the focus on its title; « Réessayer » keeps it in the app',async()=>{
    server=async url=>url.endsWith('/packet')?json(200,cashPacket()):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=paiements');
    await mount({edition_id:'318'});
    const title=host.querySelector('[data-field-title]');
    expect(title.getAttribute('tabindex')).toBe('-1');expect(document.activeElement).not.toBe(title);
    const tab=host.querySelector('[data-field-tab="checkin"]');tab.focus();tab.click();await settle();
    expect(document.activeElement).toBe(tab);
    host.querySelector('[data-field-tab="payments"]').click();await settle();
    const row=host.querySelector('[data-field-cash-list] [data-field-client="9911"]');row.focus();row.click();await settle();
    expect([document.activeElement,title.textContent]).toEqual([title,'Sara <b>Chihab</b>']);
    expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe('Retour aux paiements');
    host.querySelector('[data-field-back]').focus();host.querySelector('[data-field-back]').click();await settle();
    expect([document.activeElement,title.textContent]).toEqual([title,'Imsouane']);
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=paiements');
    title.blur();expect(document.activeElement).not.toBe(title);window.dispatchEvent(new PopStateEvent('popstate'));await settle();
    expect(document.activeElement).toBe(title);
    controller.destroy();window.history.replaceState(null,'','/');
    server=async()=>{throw TypeError('offline');};online=false;await mount({edition_id:'999'});
    const retry=host.querySelector('[data-field-retry]');retry.focus();retry.click();await settle();
    expect(document.activeElement).toBe(host.querySelector('[data-field-title]'));
  });
  test('waiting and refused entries show on their trip and in the status',async()=>{
    server=async()=>json(200,packet());const data=await mount({edition_id:'318'});
    online=false;data.record(318,'check_depart',{lead_id:9911,value:true});await settle();
    // What waits is only counted on the sync icon; the trip itself shows nothing until an entry is refused.
    expect(host.querySelector('[data-field-outbox]').textContent).toBe('');
    const status=host.querySelector('[data-field-sync]');
    expect([status.getAttribute('aria-label'),status.dataset.tone,status.querySelector('.field-sync-count').textContent]).toEqual(['Hors ligne · 1 saisie en attente','offline','1']);
    // A tap on it says where things stand.
    status.click();await settle();
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Hors ligne · 1 saisie en attente');
    online=true;server=async url=>url.endsWith('/events')?json(409,{accepted:[],duplicates:[],rejected:[]}):json(200,packet());
    await data.flush();await settle();
    expect(host.querySelector('.field-refused').textContent).toContain('voyage clôturé');
    host.querySelector('[data-field-dismiss]').click();
    expect(host.querySelector('.field-refused')).toBeNull();expect(data.state().rejected).toBe(0);
  });
  test('présences: a tap without network moves the traveller down, undo, departure place filters and search (#831, #1059)',async()=>{
    const base=packet();base.participants.push({lead_id:9913,nom_complet:'Nâdia Alaoui',type:'client',telephone:'0612345678',ville_depart:'Rabat',chambre:'',total_paye:0,reliquat_du:0,check_call:false,check_depart:true});
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=presences');
    const data=await mount({edition_id:'318'});
    const count=()=>host.querySelector('[data-field-presence-count]').textContent;
    const groups=()=>[...host.querySelectorAll('.field-check-group h3')].map(node=>node.textContent.trim());
    const order=()=>[...host.querySelectorAll('[data-field-check]')].map(node=>node.dataset.fieldCheck);
    expect(count()).toBe('1 / 2 présents · équipe 0 / 1');
    // To check first (the team after the clients), then present.
    expect(groups()).toEqual(['À pointer 2','Présents 1']);expect(order()).toEqual(['9911','9912','9913']);
    expect([...host.querySelectorAll('[data-field-place-filter]')].map(node=>node.textContent.trim())).toEqual(['Tous 2 à pointer','Casablanca 1 à pointer','Rabat 1 à pointer']);
    expect(host.querySelector('.whatsapp-action').getAttribute('href')).toBe('https://wa.me/212701232787');
    expect(host.querySelector('[data-field-check="9911"] .field-check-ring')).not.toBeNull();

    online=false;const check=host.querySelector('[data-field-check="9911"]');check.focus();check.click();await settle();
    expect(outbox()).toEqual([expect.objectContaining({type:'check_depart',payload:{lead_id:9911,value:true},state:'pending'})]);
    expect(groups()).toEqual(['À pointer 1','Présents 2']);expect(order()).toEqual(['9912','9913','9911']);
    // The checked row went down: the focus goes on to the next traveller to check.
    expect(document.activeElement.dataset.fieldCheck).toBe('9912');
    expect(host.querySelector('[data-field-check="9911"]').getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-field-row="9911"]').classList.contains('is-arrived')).toBe(true);
    expect(host.querySelector('[data-field-row="9911"]').textContent).not.toContain('En attente d’envoi');
    // The toast sits over the tabs, with « Annuler » and a ring that empties until it goes.
    const toastNode=host.querySelector('[data-field-toast]');
    expect(toastNode.classList.contains('is-open')).toBe(true);expect(toastNode.textContent).toContain('Présent : Sara <b>Chihab</b>');
    expect(toastNode.querySelector('.field-toast-ring').style.animationDuration).toBe('6000ms');
    expect(count()).toBe('2 / 2 présents · équipe 0 / 1');
    host.querySelector('[data-field-toast-undo]').click();
    expect(data.pending(318).map(entry=>entry.payload.value)).toEqual([true,false]);expect(order()).toEqual(['9911','9912','9913']);
    expect(toastNode.textContent).toContain('Pointage annulé.');
    jest.advanceTimersByTime(3600);expect(toastNode.classList.contains('is-open')).toBe(false);

    const search=host.querySelector('[data-field-search]'),find=value=>{type(search,value);return order();};
    expect(find('NADIA')).toEqual(['9913']);expect(find('0612 34')).toEqual(['9913']);expect(find('casa')).toEqual(['9911']);
    expect(find('zzz')).toEqual([]);expect(host.textContent).toContain('Aucun voyageur trouvé');
    find('');
    host.querySelector('[data-field-place-filter="Rabat"]').click();
    expect(order()).toEqual(['9912','9913']);expect(host.querySelector('[data-field-place-filter="Rabat"]').getAttribute('aria-pressed')).toBe('true');
    host.querySelector('[data-field-place-filter=""]').click();expect(order()).toHaveLength(3);

    online=true;server=async(url,init)=>url.endsWith('/events')?json(200,{accepted:JSON.parse(init.body).events.map(entry=>entry.uuid),duplicates:[],rejected:[]}):json(200,base);
    await data.flush();await settle();
    expect(data.state().pending).toBe(0);expect(data.cached(318).packet.participants.find(person=>person.lead_id===9911).check_depart).toBe(false);
    window.history.replaceState(null,'','/');
  });
  test('présences: a traveller swiped to the left shows « Ne répond pas », « Abandon » and the departure place, without network; gender, age and notes (#1059)',async()=>{
    const base=packet();base.edition.departs_proposes=['Casablanca','Rabat'];
    Object.assign(base.participants[0],{genre:'F',age:34,note_client:'Végétarienne <b>',remarques:'Reste à payer sur place'});
    Object.assign(base.participants[1],{genre:'M',age:null});
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=presences');
    const data=await mount({edition_id:'318'});
    const row=()=>host.querySelector('[data-field-row="9911"]'),open=id=>host.querySelector('[data-field-row="'+id+'"] .field-swipe').classList.contains('is-open');
    const pointer=(node,kind,x,y=100,pointerType='touch')=>{const event=new Event(kind,{bubbles:true,cancelable:true});Object.assign(event,{button:0,pointerId:1,pointerType,clientX:x,clientY:y});node.dispatchEvent(event);};
    const width=id=>Object.defineProperty(host.querySelector('[data-field-row="'+id+'"] .field-swipe-actions'),'offsetWidth',{value:156,configurable:true});
    // The gender as a colored icon and the age; the team member's age is unknown.
    const tag=row().querySelector('.field-person-tag');
    expect([tag.classList.contains('is-female'),!!tag.querySelector('.fa-venus'),text(tag)]).toEqual([true,true,'Femme, 34 ans']);
    const team=host.querySelector('[data-field-row="9912"] .field-person-tag');
    expect([team.classList.contains('is-male'),!!team.querySelector('.fa-mars'),text(team)]).toEqual([true,true,'Homme']);
    // The client's note and the office's remark behind a badge.
    const badge=()=>host.querySelector('[data-field-note="9911"]');
    expect(host.querySelector('[data-field-note="9912"]')).toBeNull();
    expect([badge().getAttribute('aria-expanded'),badge().getAttribute('aria-label')]).toEqual(['false','Note : Sara <b>Chihab</b>']);
    badge().click();
    expect([badge().getAttribute('aria-expanded'),badge().getAttribute('aria-controls')]).toEqual(['true','field-note-9911']);
    expect([...host.querySelectorAll('#field-note-9911 p')].map(text)).toEqual(['Note du clientVégétarienne <b>','Remarque du bureauReste à payer sur place']);
    badge().click();expect(host.querySelector('#field-note-9911')).toBeNull();

    // No « … » button: the options sit behind the row, each named for screen readers.
    expect(host.querySelector('[data-field-row-menu]')).toBeNull();
    expect([...row().querySelectorAll('[data-field-etat]')].map(node=>node.getAttribute('aria-label'))).toEqual(['Ne répond pas : Sara <b>Chihab</b>','Abandon : Sara <b>Chihab</b>']);
    expect([[...row().querySelectorAll('[data-field-place-select] option')].map(node=>node.value),row().querySelector('[data-field-place-select]').value]).toEqual([['Casablanca','Rabat'],'Casablanca']);
    // A vertical move scrolls; a swipe to the left opens the options and is not a tap.
    width(9911);const line=row().querySelector('.field-row-main');
    pointer(line,'pointerdown',200);pointer(line,'pointermove',204,140);pointer(line,'pointerup',204,140);
    expect(open(9911)).toBe(false);
    pointer(line,'pointerdown',200);pointer(line,'pointermove',100);
    expect(row().querySelector('[data-field-swipe]').style.transform).toBe('translateX(-100px)');
    pointer(line,'pointerup',100);
    expect(open(9911)).toBe(true);expect(row().querySelector('[data-field-swipe]').style.transform).toBe('');
    row().querySelector('[data-field-check]').click();await settle();expect(outbox()).toEqual([]);
    jest.advanceTimersByTime(400);
    // A sync meanwhile keeps the row open; a tap elsewhere closes it and does nothing else.
    data.record(318,'check_depart',{lead_id:9912,value:true});await settle();expect(open(9911)).toBe(true);
    const status=host.querySelector('[data-field-presence-count]');status.click();
    expect(open(9911)).toBe(false);
    online=false;
    // The keyboard reaches the options after the row: focusing one opens it.
    const chip=row().querySelector('[data-field-etat="abandon"]');chip.focus();expect(open(9911)).toBe(true);
    chip.click();await settle();
    expect(outbox().slice(1).map(entry=>[entry.type,entry.payload])).toEqual([['etat',{lead_id:9911,value:'abandon'}]]);
    expect(row().classList.contains('is-out')).toBe(true);expect(row().textContent).toContain('Abandon');expect(open(9911)).toBe(false);
    expect([...host.querySelectorAll('.field-check-group h3')].map(node=>node.textContent.trim())).toEqual(['Présents 1','Abandons 1']);
    expect(host.querySelector('[data-field-presence-count]').textContent).toBe('0 / 0 présents · 1 abandon · équipe 1 / 1');
    expect(document.activeElement).toBe(host.querySelector('[data-field-check="9911"]'));
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Abandon : Sara <b>Chihab</b>');
    // Present clears the mark: the traveller came. « Annuler » brings the mark back.
    host.querySelector('[data-field-check="9911"]').click();await settle();
    expect(outbox().slice(2).map(entry=>[entry.type,entry.payload])).toEqual([['check_depart',{lead_id:9911,value:true}],['etat',{lead_id:9911,value:''}]]);
    expect(row().classList.contains('is-out')).toBe(false);
    host.querySelector('[data-field-toast-undo]').click();
    // The mark comes back with its own time (#1338).
    expect(outbox().slice(4).map(entry=>[entry.type,entry.payload])).toEqual([['check_depart',{lead_id:9911,value:false}],['etat',{lead_id:9911,value:'abandon',depuis:outbox()[1].recorded_at}]]);
    expect(row().classList.contains('is-out')).toBe(true);expect(host.querySelector('[data-field-toast]').textContent).toContain('Pointage annulé.');
    // The departure place: picked among the edition's places, then undone.
    const select=()=>row().querySelector('[data-field-place-select]');
    select().focus();expect(open(9911)).toBe(true);
    select().value='Rabat';select().dispatchEvent(new Event('change',{bubbles:true}));await settle();
    expect(outbox().at(-1)).toMatchObject({type:'ville_depart',payload:{lead_id:9911,value:'Rabat'}});
    expect(open(9911)).toBe(false);expect(document.activeElement).toBe(host.querySelector('[data-field-check="9911"]'));
    expect(row().textContent).toContain('Rabat');expect(select().value).toBe('Rabat');
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Point de départ de Sara <b>Chihab</b> : Rabat.');
    host.querySelector('[data-field-toast-undo]').click();
    expect(outbox().at(-1)).toMatchObject({type:'ville_depart',payload:{lead_id:9911,value:'Casablanca'}});expect(select().value).toBe('Casablanca');
    // The team has no mark; Escape closes the options and gives the focus back.
    expect(host.querySelector('[data-field-row="9912"] [data-field-etat]')).toBeNull();
    const teamPlace=host.querySelector('[data-field-place-select="9912"]');teamPlace.focus();expect(open(9912)).toBe(true);
    teamPlace.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(open(9912)).toBe(false);expect(document.activeElement).toBe(host.querySelector('[data-field-check="9912"]'));
    // A finger swiping the page goes to the next tab; a mouse does not.
    pointer(status,'pointerdown',300,100,'mouse');pointer(status,'pointermove',150,100,'mouse');pointer(status,'pointerup',150,100,'mouse');
    expect(pushState.mock.calls.at(-1)?.[2]||'').not.toContain('vue=programme');
    jest.advanceTimersByTime(400);
    pointer(status,'pointerdown',300);pointer(status,'pointermove',150);pointer(status,'pointerup',150);await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=programme');
    expect(host.querySelector('[data-field-tab="trip"]').getAttribute('aria-current')).toBe('page');
    window.history.replaceState(null,'','/');
  });
  test('présences: « Ne répond pas » is its icon with the time since, ticking each second, kept from the server and through « Annuler » (#1338)',async()=>{
    jest.setSystemTime(new Date('2026-08-07T19:03:16+01:00'));
    const base=packet();base.participants.push({lead_id:9913,nom_complet:'Nâdia Alaoui',type:'client',telephone:'',ville_depart:'Rabat',chambre:'',total_paye:0,reliquat_du:0,check_call:false,check_depart:false,
      etat:'ne_repond_pas',etat_depuis:'2026-08-07T19:00:00+01:00'});
    base.participants[0].etat='abandon';base.participants[0].etat_depuis='2026-08-07T18:00:00+01:00';
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=presences');
    const data=await mount({edition_id:'318'});
    const badge=id=>host.querySelector('[data-field-row="'+id+'"] .field-row-main strong .badge:not(.neutral), [data-field-row="'+id+'"] .field-row-main strong .badge.neutral:not(:first-child)');
    const timer=id=>host.querySelector('[data-field-row="'+id+'"] [data-field-since]');
    // The server's time (19:00 local, the test clock 19:03:16): the icon, the time for screen readers, no visible words.
    const mark=host.querySelector('[data-field-row="9913"] .field-etat-badge');
    expect(!!mark.querySelector('.fa-phone-slash')).toBe(true);
    expect(mark.querySelector('.visually-hidden').textContent).toBe('Ne répond pas depuis ');
    expect(timer(9913).textContent).toBe('3:16');
    // « Abandon » keeps its words.
    expect(host.querySelector('[data-field-row="9911"] .field-etat-badge')).toBeNull();
    expect(host.querySelector('[data-field-row="9911"]').textContent).toContain('Abandon');
    // It ticks without repainting the row.
    const row=host.querySelector('[data-field-row="9913"]');
    jest.advanceTimersByTime(1000);expect(timer(9913).textContent).toBe('3:17');
    jest.advanceTimersByTime(60*60*1000);expect(timer(9913).textContent).toBe('1 h 03');
    expect(host.querySelector('[data-field-row="9913"]')).toBe(row);
    // Present clears the mark; « Annuler » brings it back with its first time, not the time of the undo.
    host.querySelector('[data-field-check="9913"]').click();await settle();
    expect(timer(9913)).toBeNull();
    host.querySelector('[data-field-toast-undo]').click();await settle();
    expect(outbox().at(-1)).toMatchObject({type:'etat',payload:{lead_id:9913,value:'ne_repond_pas',depuis:'2026-08-07T19:00:00+01:00'}});
    expect(timer(9913).dataset.fieldSince).toBe('2026-08-07T19:00:00+01:00');
    // Another tab stops the counters; Présences again starts them (back within the hour, where seconds show).
    jest.setSystemTime(new Date('2026-08-07T19:05:00+01:00'));
    host.querySelector('[data-field-tab="trip"]').click();await settle();
    jest.advanceTimersByTime(1000);
    const frozen=timer(9913)?.textContent;jest.advanceTimersByTime(5000);
    expect(timer(9913)?.textContent).toBe(frozen);
    host.querySelector('[data-field-tab="checkin"]').click();await settle();
    const before=timer(9913).textContent;jest.advanceTimersByTime(2000);
    expect(timer(9913).textContent).not.toBe(before);
    data.destroy();
  });

  test('the step under way comes first with its consignes; a tick works without network (#832)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:15:00'));
    let programme=dated();
    server=async url=>url.endsWith('/packet')?json(200,packet({programme})):json(500,{});
    const data=await mount({edition_id:'318'});
    const now=host.querySelector('[data-field-block="maintenant"]');
    expect(host.querySelector('.field-card').dataset.fieldBlock).toBe('maintenant');
    expect(now.querySelector('h3').textContent).toBe('Étape en cours');
    expect(now.querySelector('.field-now-step').textContent).toBe('Surf');
    expect(now.querySelector('.field-now-when').textContent).toMatch(/^09:00 · Jour 2 · /);
    expect(now.querySelector('.field-now-maps').getAttribute('href')).toBe('https://maps.example.test/surf');
    expect(now.querySelector('.field-now-next').textContent).toBe('Ensuite à 12h30 : Pique-nique');
    const current=host.querySelector('[data-field-block="programme"] [aria-current="step"]');
    expect(current.textContent).toContain('Surf');expect(current.querySelector('.field-now-badge').textContent).toBe('En cours');
    expect([...now.querySelectorAll('[data-field-consigne]')].map(node=>node.getAttribute('aria-pressed'))).toEqual(['false','true']);

    online=false;now.querySelector('[data-field-consigne="c1"]').click();await settle();
    expect(JSON.parse(localStorage.getItem('triplan-field:v1:17:outbox'))).toEqual([expect.objectContaining({type:'consigne',payload:{consigne_id:'c1',value:true},state:'pending'})]);
    const ticked=host.querySelector('[data-field-block="maintenant"] [data-field-consigne="c1"]');
    expect(document.activeElement).toBe(ticked);expect(ticked.getAttribute('aria-pressed')).toBe('true');expect(ticked.textContent).not.toContain('En attente d’envoi');
    expect(host.querySelector('[data-field-block="programme"] [data-field-consigne="c1"]').getAttribute('aria-pressed')).toBe('true');

    online=true;server=async(url,init)=>url.endsWith('/events')?json(200,{accepted:JSON.parse(init.body).events.map(entry=>entry.uuid),duplicates:[],rejected:[]}):json(200,packet({programme}));
    programme=dated();programme[1].consignes[0]={...programme[1].consignes[0],fait:true,fait_at:'2026-08-08T10:15:00+01:00'};
    await data.flush();await settle();
    expect(data.state().pending).toBe(0);expect(host.textContent).not.toContain('En attente d’envoi');
    expect(host.querySelector('[data-field-block="maintenant"] [data-field-consigne="c1"]').getAttribute('aria-pressed')).toBe('true');

    // The clock moves the highlight even when the trip itself did not change.
    jest.setSystemTime(new Date('2026-08-08T12:45:00'));await controller.heartbeat();await settle();
    expect(host.querySelector('[data-field-block="maintenant"] .field-now-step').textContent).toBe('Pique-nique');
    expect(host.querySelector('[data-field-block="maintenant"] .field-now-next').textContent).toBe('Ensuite : Sieste');
  });
  test('before the first step the departure day shows the next step; outside the trip nothing is highlighted (#832)',async()=>{
    window.history.replaceState(null,'','/?edition_id=318&vue=programme');
    jest.setSystemTime(new Date('2026-08-07T16:00:00'));
    server=async()=>json(200,packet({programme:dated()}));await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-block="maintenant"] h3').textContent).toBe('Prochaine étape');
    expect(host.querySelector('[aria-current="step"] .field-now-badge').textContent).toBe('Prochaine');
    controller.destroy();
    jest.setSystemTime(new Date('2026-08-10T09:00:00'));
    server=async()=>json(200,packet({programme:dated(),edition:{...packet().edition,statut:'cloture'}}));await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-block="maintenant"]')).toBeNull();expect(host.querySelector('[aria-current="step"]')).toBeNull();
    expect([...host.querySelectorAll('[data-field-consigne]')].every(node=>node.disabled)).toBe(true);
    expect([...host.querySelectorAll('.field-day h4')].map(node=>node.textContent)).toEqual([expect.stringMatching(/^Jour 1 · /),expect.stringMatching(/^Jour 2 · /)]);
    expect(host.querySelector('[data-field-subtitle]').textContent).toMatch(/ · Terminé$/);
    window.history.replaceState(null,'','/');
  });
  test('a closed trip shows its check-in read-only',async()=>{
    window.history.replaceState(null,'','/?edition_id=318&vue=presences');
    server=async()=>json(200,packet({edition:{...packet().edition,statut:'cloture'}}));await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-locked]').hidden).toBe(false);
    expect([...host.querySelectorAll('[data-field-check]')].every(node=>node.disabled)).toBe(true);expect(host.querySelector('.field-swipe-actions')).toBeNull();
    expect(host.querySelector('[data-field-close-open]').getAttribute('aria-label')).toBe('Voyage clôturé');
    window.history.replaceState(null,'','/');
  });
  test('paiements: who still owes first, then who paid everything; a WhatsApp reminder, « Tout payé » in one tap, the search and a client sheet (#833, #1062)',async()=>{
    const base=cashPacket();base.participants[0]={...base.participants[0],activites_total:200,activites_paye:0,activites_du:200};
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=paiements');
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-title]').textContent).toBe('Imsouane');
    expect(host.querySelector('[data-field-tab="payments"]').getAttribute('aria-current')).toBe('page');
    expect(text(host.querySelector('[data-field-cash-total]'))).toBe('890 MAD à encaisser · 1 voyageur');
    // The team never appears: it does not pay.
    const shown=()=>[...host.querySelectorAll('[data-field-cash-list] [data-field-client]')].map(node=>node.dataset.fieldClient);
    expect(shown()).toEqual(['9911','9913']);
    expect([...host.querySelectorAll('[data-field-cash-list] h3')].map(node=>node.textContent.trim())).toEqual(['À encaisser 1','Tout payé 1']);
    expect(text(host.querySelector('[data-field-client="9911"]'))).toContain('Reste 890 MAD · voyage 690 MAD · activités 200 MAD');
    expect(text(host.querySelector('[data-field-client="9913"]'))).toContain('Tout payé');
    // Who owes gets a WhatsApp reminder of what is left and « Tout payé »; who paid everything can be called.
    const sara=()=>host.querySelector('[data-field-client="9911"]').closest('li'),nadia=()=>host.querySelector('[data-field-client="9913"]').closest('li');
    expect(sara().querySelector('.whatsapp-action').getAttribute('href')).toBe('https://wa.me/212701232787?text='+encodeURIComponent('Bonjour Sara, il reste 890 MAD à régler pour votre voyage Imsouane. Vous pouvez le régler auprès de votre accompagnateur. Merci !'));
    expect(sara().querySelector('[data-field-paid-all]').getAttribute('aria-label')).toBe('Tout payé en espèces : Sara <b>Chihab</b> (890 MAD)');
    expect([nadia().querySelector('[data-field-paid-all],.whatsapp-action'),!!nadia().querySelector('a[href="tel:0612345678"]')]).toEqual([null,true]);
    const search=host.querySelector('[data-field-cash-search]');type(search,'sara');
    expect(shown()).toEqual(['9911']);
    host.querySelector('[data-field-client="9911"]').click();await settle();
    const url=pushState.mock.calls.at(-1)[2];
    expect(url).toContain('voyageur=9911');expect(url).not.toContain('vue=');
    expect(host.querySelector('[data-field-title]').textContent).toBe('Sara <b>Chihab</b>');
    expect(host.querySelector('[data-field-tab="payments"]').getAttribute('aria-current')).toBe('page');
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=paiements');
    expect(host.querySelector('[data-field-cash-search]').value).toBe('sara');
    // « Tout payé »: the trip first, then the activities, in cash, at once and without network; « Annuler » takes both back.
    online=false;const all=sara().querySelector('[data-field-paid-all]');all.focus();all.click();await settle();
    expect(outbox().map(row=>[row.type,row.payload])).toEqual([['encaissement',{lead_id:9911,mode:'espece',type:'reliquat',montant:690}],['encaissement',{lead_id:9911,mode:'espece',type:'activite',montant:200}]]);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Sara <b>Chihab</b> : 890 MAD encaissé · Espèces.');
    expect(text(host.querySelector('[data-field-client="9911"]'))).toContain('Tout payé');expect(document.activeElement).toBe(host.querySelector('[data-field-client="9911"]'));
    expect(host.querySelector('[data-field-cash-total]').textContent).toContain('Tout le monde a tout payé.');
    const paid=outbox().map(row=>row.uuid);
    host.querySelector('[data-field-toast-undo]').click();
    expect(outbox().slice(2).map(row=>[row.type,row.payload])).toEqual(paid.map(uuid=>['annulation',{target_uuid:uuid,raison:'Annulé à la saisie'}]));
    expect(text(host.querySelector('[data-field-client="9911"]'))).toContain('Reste 890 MAD');expect(host.querySelector('[data-field-toast]').textContent).toContain('Encaissement annulé.');
    window.history.replaceState(null,'','/');
  });
  test('paiements: a client sheet splits the trip and the activities, refuses an invalid amount and records a payment without network (#833, #1062)',async()=>{
    let fresh=cashPacket();fresh.participants[0]={...fresh.participants[0],activites_total:350,activites_paye:150,activites_du:200};fresh.comptes=[{id:'triplan',nom:'Triplan'},{id:'taha',nom:'Taha'}];
    server=async url=>url.endsWith('/packet')?json(200,fresh):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&voyageur=9911');
    const data=await mount({edition_id:'318'});
    const summary=host.querySelector('[data-field-client-summary]'),facts=()=>[...summary.querySelectorAll('dd')].map(text);
    expect([...summary.querySelectorAll('dt')].map(node=>node.textContent)).toEqual(['Reste voyage','Reste activités','Total dû']);
    expect(facts()).toEqual(['690 MAD','200 MAD','890 MAD']);
    expect(text(summary.querySelector('.field-cash-detail'))).toBe('Voyage payé : 500 MAD · Activités : 350 MAD, payé 150 MAD');
    // Newest first; an office payment cannot be cancelled from the field.
    const rows=()=>[...host.querySelectorAll('.field-payment')];
    expect(rows().map(row=>row.querySelector('strong').textContent)).toEqual(['50 MAD','500 MAD']);
    expect(rows()[0].textContent).toContain('Extra · Espèces · Terrain');expect(rows()[1].textContent).toContain('Acompte · En ligne · Bureau');
    expect(rows()[0].querySelector('[data-field-cancel]')).not.toBeNull();expect(rows()[1].querySelector('[data-field-cancel]')).toBeNull();

    const form=host.querySelector('[data-field-cash]'),amount=form.elements.montant,error=form.querySelector('.field-cash-error');
    amount.value='12 MAD';submit(form);
    expect(error.hidden).toBe(false);expect(error.textContent).toContain('Saisissez un montant');
    expect(amount.getAttribute('aria-invalid')).toBe('true');expect(document.activeElement).toBe(amount);expect(outbox()).toEqual([]);

    // What is owed fills the amount; no payment type to choose: the trip is paid first, then the activities.
    const fills=()=>[...host.querySelectorAll('[data-field-fill]')].map(text);
    expect(fills()).toEqual(['Reste dû : 890 MAD']);
    host.querySelector('[data-field-fill]').click();expect(amount.value).toBe('890');
    expect(form.querySelector('[name="type"]')).toBeNull();
    // Cash or a transfer only, cash first; a transfer asks where it went, as a lead's payments do.
    expect([...form.querySelectorAll('[name="mode"]')].map(input=>[input.value,input.checked,input.closest('label').textContent])).toEqual([['espece',true,'Espèces'],['virement',false,'Virement']]);
    const account=host.querySelector('[data-field-account]');
    expect([account.hidden,[...form.elements.compte.options].map(option=>option.textContent)]).toEqual([true,['Choisir le destinataire','Triplan','Taha']]);
    form.querySelector('[name="mode"][value="virement"]').click();
    expect(account.hidden).toBe(false);expect(document.activeElement).toBe(form.elements.compte);
    amount.value='700';submit(form);
    expect(error.textContent).toBe('Choisissez le destinataire du virement.');expect(form.elements.compte.getAttribute('aria-invalid')).toBe('true');expect(outbox()).toEqual([]);
    form.elements.compte.value='taha';form.elements.note.value='  Payé au bus ';
    online=false;submit(form);await settle();
    // 700 MAD: the trip's 690 MAD, then 10 MAD of activities.
    expect(outbox().map(row=>[row.type,row.payload,row.state])).toEqual([
      ['encaissement',{lead_id:9911,montant:690,type:'reliquat',mode:'virement',compte:'taha',note:'Payé au bus'},'pending'],
      ['encaissement',{lead_id:9911,montant:10,type:'activite',mode:'virement',compte:'taha',note:'Payé au bus'},'pending']]);
    expect(error.hidden).toBe(true);expect(amount.hasAttribute('aria-invalid')).toBe(false);
    expect([amount.value,form.elements.note.value,form.querySelector('[name="mode"]:checked').value,form.elements.compte.value,account.hidden]).toEqual(['','','espece','',true]);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Sara <b>Chihab</b> : 700 MAD encaissé · Virement → Taha.');
    expect(rows().map(row=>row.querySelector('strong').textContent)).toEqual(['690 MAD','10 MAD','50 MAD','500 MAD']);
    expect(rows()[0].textContent).toContain('Reste du voyage · Virement → Taha · Terrain');expect(rows()[1].textContent).toContain('Activité · Virement → Taha · Terrain');
    expect(rows()[0].textContent).not.toContain('En attente d’envoi');
    // The restes count the payment at once.
    expect(facts()).toEqual(['0 MAD','190 MAD','190 MAD']);
    expect(summary.textContent).not.toContain('en attente');
    expect(fills()).toEqual(['Reste dû : 190 MAD']);

    // A second tap right away is not a second payment; a later one is, beyond what is owed on the trip.
    amount.value='100';submit(form);expect(outbox()).toHaveLength(2);
    jest.advanceTimersByTime(1300);amount.value='1 200,5';submit(form);
    expect(outbox().slice(2).map(row=>row.payload)).toEqual([{lead_id:9911,montant:1010.5,type:'reliquat',mode:'espece'},{lead_id:9911,montant:190,type:'activite',mode:'espece'}]);
    expect(facts()).toEqual(['1 010,5 MAD','0 MAD','1 010,5 MAD']);

    fresh=cashPacket();fresh.participants[0]={...fresh.participants[0],total_paye:1190,reliquat_du:0,activites_total:350,activites_paye:350,activites_du:0};
    online=true;server=async(url,init)=>url.endsWith('/events')?json(200,{accepted:JSON.parse(init.body).events.map(entry=>entry.uuid),duplicates:[],rejected:[]}):json(200,fresh);
    await data.flush();await settle();
    expect(data.state().pending).toBe(0);
    expect(facts()).toEqual(['0 MAD','0 MAD','0 MAD']);
    window.history.replaceState(null,'','/');
  });
  test('cash: a field entry is cancelled with a reason that survives a sync; closed trips and the team cannot (#833)',async()=>{
    server=async url=>url.endsWith('/packet')?json(200,cashPacket()):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&voyageur=9911');
    const data=await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-title]').textContent).toBe('Sara <b>Chihab</b>');
    // The whole form comes into view (its buttons can sit under the phone dock), focus on the reason.
    const scrolled=[];Element.prototype.scrollIntoView=function(options){scrolled.push([this,options]);};
    host.querySelector('[data-field-cancel="e-old"]').click();
    const form=()=>host.querySelector('[data-field-cancel-form="e-old"]'),reason=()=>form().elements.raison;
    expect(document.activeElement).toBe(reason());
    expect(scrolled).toEqual([[form(),{block:'nearest'}]]);delete Element.prototype.scrollIntoView;
    submit(form());
    expect(form().querySelector('[data-field-cancel-error]').textContent).toBe('Indiquez la raison de l’annulation.');expect(outbox()).toEqual([]);
    form().querySelector('[data-field-reason="Doublon"]').click();expect(reason().value).toBe('Doublon');
    reason().value='Doublon (bus)';reason().dispatchEvent(new Event('input',{bubbles:true}));
    // Another entry recorded meanwhile repaints the payments: the typed reason and the focus stay.
    online=false;data.record(318,'check_depart',{lead_id:9913,value:true});await settle();
    expect(reason().value).toBe('Doublon (bus)');expect(document.activeElement).toBe(reason());
    submit(form());await settle();
    expect(outbox().at(-1)).toMatchObject({type:'annulation',payload:{target_uuid:'e-old',raison:'Doublon (bus)'}});
    const row=host.querySelector('.field-payment.is-void');
    expect(row.textContent).toContain('Annulé : Doublon (bus)');expect(row.textContent).not.toContain('en attente');
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Encaissement de 50 MAD annulé.');
    expect(host.querySelector('[data-field-cancel]')).toBeNull();expect(document.activeElement.id).toBe('field-cash-history');
    controller.destroy();localStorage.clear();

    server=async()=>json(200,cashPacket({edition:{...packet().edition,statut:'cloture'}}));
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-cash]').hidden).toBe(true);expect(host.querySelector('[data-field-cash-locked]').hidden).toBe(false);
    expect(host.querySelector('[data-field-cancel]')).toBeNull();
    controller.destroy();

    window.history.replaceState(null,'','/?edition_id=318&voyageur=9912');
    server=async()=>json(200,cashPacket());
    await mount({edition_id:'318'});
    expect(host.textContent).toContain('Membre de l’équipe : pas d’encaissement.');expect(host.querySelector('[data-field-cash]')).toBeNull();
    window.history.replaceState(null,'','/');
  });
  test('activities: the destination’s activities at their prices, several at once for several travellers without network, another one with its prices; the balances count them (#834, #1062)',async()=>{
    const fresh=activityPacket();fresh.participants[0].activites=[];fresh.participants[2].activites=[];
    fresh.edition.activites_catalogue=[{nom:'Surf',prix:150,prix_achat:100},{nom:'Quad single',prix:200,prix_achat:120},{nom:'Sans prix',prix:null,prix_achat:null}];
    server=async url=>url.endsWith('/packet')?json(200,fresh):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=activites');
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-title]').textContent).toBe('Imsouane');
    expect(host.querySelector('[data-field-tab="activities"]').getAttribute('aria-current')).toBe('page');
    expect(host.querySelector('[data-field-activity-mode="activity"]').getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-field-activity-by="person"]').hidden).toBe(true);
    // No price to type and no provider to choose: the destination sets each activity's prices.
    const form=host.querySelector('[data-field-activity]'),error=form.querySelector('.field-cash-error');
    expect(form.querySelector('[name="prix"],[name="engage_id"],[name="activite"]')).toBeNull();
    const toggle=()=>host.querySelector('[data-field-picker="activity"]'),options=()=>[...host.querySelectorAll('[data-field-option="activity"]')];
    const tick=key=>{const box=options().find(node=>node.value===key);box.checked=!box.checked;box.dispatchEvent(new Event('change',{bubbles:true}));};
    expect([toggle().getAttribute('aria-expanded'),host.querySelector('#field-picker-activity').hidden]).toEqual(['false',true]);
    // The team does not pay for activities: only clients can be ticked.
    const picks=()=>[...host.querySelectorAll('[data-field-pick]')];
    expect(picks().map(box=>box.value)).toEqual(['9913','9911']);
    submit(form);
    expect(error.textContent).toBe('Choisissez au moins une activité.');expect(document.activeElement).toBe(toggle());
    // A list that opens; an activity without a price is not offered.
    toggle().click();
    expect([toggle().getAttribute('aria-expanded'),host.querySelector('#field-picker-activity').hidden]).toEqual(['true',false]);
    expect(options().map(box=>[box.value,text(box.closest('label'))])).toEqual([['surf','Surf150 MAD par voyageur'],['quad single','Quad single200 MAD par voyageur']]);
    tick('surf');tick('quad single');
    expect(text(toggle())).toContain('Activités · 2');expect(text(toggle())).toContain('Surf, Quad single');
    // Escape closes the list and gives the focus back.
    options()[0].dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');expect(document.activeElement).toBe(toggle());
    // « Autre activité »: one the destination does not have, with what the traveller pays and what Triplan pays.
    toggle().click();host.querySelector('[data-field-new-open="activity"]').click();
    const part=name=>host.querySelector('[data-field-new="activity"][data-field-new-part="'+name+'"]'),enter=node=>node.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    expect(document.activeElement).toBe(part('name'));
    host.querySelector('[data-field-new-add="activity"]').click();
    expect(host.querySelector('.field-new-activity .field-cash-error').textContent).toBe('Indiquez l’activité, par exemple Quad.');
    expect(part('name').getAttribute('aria-invalid')).toBe('true');expect(document.activeElement).toBe(part('name'));
    type(part('name'),'Jet  ski ');expect(part('name').hasAttribute('aria-invalid')).toBe(false);
    enter(part('name'));expect(document.activeElement).toBe(part('prix'));
    type(part('prix'),'300,5');enter(part('prix'));expect(document.activeElement).toBe(part('achat'));
    enter(part('achat'));
    expect(host.querySelector('.field-new-activity .field-cash-error').textContent).toBe('Saisissez le prix d’achat par voyageur, par exemple 100 ou 0.');expect(document.activeElement).toBe(part('achat'));
    type(part('achat'),'200');enter(part('achat'));
    expect(options().map(box=>[box.value,box.checked])).toEqual([['surf',true],['quad single',true],['jet ski',true]]);
    expect(document.activeElement).toBe(host.querySelector('[data-field-new-open="activity"]'));
    submit(form);
    expect(error.textContent).toBe('Cochez au moins un voyageur.');expect(outbox()).toEqual([]);
    const search=host.querySelector('[data-field-pick-search]');type(search,'nad');
    expect(picks().map(box=>box.value)).toEqual(['9913']);
    picks()[0].click();
    expect(host.querySelector('[data-field-pick-count]').textContent).toBe('· 1 sélectionné');
    type(search,'');
    expect(picks().map(box=>box.checked)).toEqual([true,false]);
    const all=host.querySelector('[data-field-pick-all]');expect(all.textContent).toBe('Tout sélectionner');
    all.click();expect(picks().every(box=>box.checked)).toBe(true);expect(all.textContent).toBe('Tout désélectionner');
    expect(host.querySelector('[data-field-activity-submit]').textContent.trim()).toBe('Noter 3 activités pour 2 voyageurs');
    online=false;submit(form);await settle();
    // One entry per activity and traveller; each activity's travellers share a lot.
    const sent=outbox(),lots=[...new Set(sent.map(row=>row.payload.lot))];
    expect(lots).toHaveLength(3);lots.forEach(lot=>expect(lot).toMatch(/^uuid-\d+$/));
    expect(sent.map(row=>[row.type,row.payload])).toEqual([
      ['activite',{lead_id:9911,activite:'Surf',prix:150,prix_achat:100,lot:lots[0]}],['activite',{lead_id:9913,activite:'Surf',prix:150,prix_achat:100,lot:lots[0]}],
      ['activite',{lead_id:9911,activite:'Quad single',prix:200,prix_achat:120,lot:lots[1]}],['activite',{lead_id:9913,activite:'Quad single',prix:200,prix_achat:120,lot:lots[1]}],
      ['activite',{lead_id:9911,activite:'Jet ski',prix:300.5,prix_achat:200,lot:lots[2]}],['activite',{lead_id:9913,activite:'Jet ski',prix:300.5,prix_achat:200,lot:lots[2]}]]);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('3 activités notées pour 2 voyageurs : Surf, Quad single, Jet ski.');
    expect([picks().some(box=>box.checked),options().some(box=>box.checked),toggle().getAttribute('aria-expanded')]).toEqual([false,false,'false']);
    const entries=[...host.querySelectorAll('[data-field-lots] .field-payment')];
    expect(entries.map(entry=>entry.querySelector('strong').textContent)).toEqual(['Surf · 150 MAD','Quad single · 200 MAD','Jet ski · 300,5 MAD']);
    expect(entries[0].textContent).toContain('2 clients');expect(entries[0].textContent).toContain('Nâdia Alaoui, Sara <b>Chihab</b>');expect(entries[0].textContent).not.toContain('En attente d’envoi');
    // A second tap right away is not a second activity.
    tick('surf');picks()[0].click();submit(form);expect(outbox()).toHaveLength(6);
    // The payments count the activities at once in what each client owes (#1062); « Annuler » takes them back.
    host.querySelector('[data-field-tab="payments"]').click();await settle();
    expect(text(host.querySelector('[data-field-client="9911"]'))).toContain('Reste 1 340,5 MAD · voyage 690 MAD · activités 650,5 MAD');
    expect(text(host.querySelector('[data-field-client="9913"]'))).toContain('Reste 650,5 MAD · activités');
    expect(text(host.querySelector('[data-field-cash-total]'))).toBe('1 991 MAD à encaisser · 2 voyageurs');
    host.querySelector('[data-field-toast-undo]').click();
    expect(outbox().slice(6).map(row=>[row.type,row.payload.raison])).toEqual(sent.map(()=>['annulation','Annulé à la saisie']));
    expect(text(host.querySelector('[data-field-cash-total]'))).toBe('690 MAD à encaisser · 1 voyageur');
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Activités annulées.');
    window.history.replaceState(null,'','/');
  });
  test('activities by traveller: tick what one traveller did at the destination’s prices, and another one, without network (#1060)',async()=>{
    const base=activityPacket();base.edition.activites_catalogue=[{nom:'Quad single',prix:200,prix_achat:120},{nom:'Surf',prix:150,prix_achat:100},{nom:'Balade à cheval',prix:250,prix_achat:180}];
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=activites');
    const data=await mount({edition_id:'318'});
    host.querySelector('[data-field-activity-mode="person"]').click();
    expect(host.querySelector('[data-field-activity-mode="person"]').getAttribute('aria-pressed')).toBe('true');
    expect([host.querySelector('[data-field-activity-by="person"]').hidden,host.querySelector('[data-field-activity-by="activity"]').hidden]).toEqual([false,true]);
    const people=()=>[...host.querySelectorAll('[data-field-person-choose]')];
    expect(people().map(node=>node.dataset.fieldPersonChoose)).toEqual(['9913','9911']);
    expect(text(people()[1])).toContain('2 activités notées');expect(text(people()[0])).toContain('1 activité notée');
    type(host.querySelector('[data-field-person-search]'),'sara');
    expect(people().map(node=>node.dataset.fieldPersonChoose)).toEqual(['9911']);
    people()[0].click();
    expect(host.querySelector('.field-person-head strong').textContent).toBe('Sara <b>Chihab</b>');
    // The list is open on the destination's activities, with what the traveller already has.
    const toggle=()=>host.querySelector('[data-field-picker="person"]'),options=()=>[...host.querySelectorAll('[data-field-option="person"]')];
    const tick=key=>{const box=options().find(node=>node.value===key);box.checked=!box.checked;box.dispatchEvent(new Event('change',{bubbles:true}));};
    expect(toggle().getAttribute('aria-expanded')).toBe('true');expect(document.activeElement).toBe(toggle());
    expect(options().map(box=>text(box.closest('label')))).toEqual(['Quad single200 MAD par voyageur · déjà notée','Surf150 MAD par voyageur · déjà notée','Balade à cheval250 MAD par voyageur']);
    const form=()=>host.querySelector('[data-field-person-form]'),error=()=>form().querySelector('.field-cash-error');
    submit(form());expect(error().textContent).toBe('Cochez au moins une activité.');expect(outbox()).toEqual([]);expect(document.activeElement).toBe(toggle());
    tick('surf');tick('balade a cheval');expect(error().hidden).toBe(true);
    host.querySelector('[data-field-new-open="person"]').click();
    const part=name=>host.querySelector('[data-field-new="person"][data-field-new-part="'+name+'"]');
    type(part('name'),'Jet ski');type(part('prix'),'300,5');type(part('achat'),'200');
    // A sync meanwhile keeps the ticks and the activity being typed.
    online=false;data.record(318,'check_depart',{lead_id:9913,value:true});await settle();
    expect(options().filter(box=>box.checked).map(box=>box.value)).toEqual(['surf','balade a cheval']);
    expect([part('name').value,part('prix').value,part('achat').value]).toEqual(['Jet ski','300,5','200']);
    host.querySelector('[data-field-new-add="person"]').click();
    expect(options().filter(box=>box.checked).map(box=>box.value)).toEqual(['surf','balade a cheval','jet ski']);
    submit(form());await settle();
    expect(outbox().filter(entry=>entry.type==='activite').map(entry=>entry.payload)).toEqual([
      {lead_id:9911,activite:'Surf',prix:150,prix_achat:100},{lead_id:9911,activite:'Balade à cheval',prix:250,prix_achat:180},{lead_id:9911,activite:'Jet ski',prix:300.5,prix_achat:200}]);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('3 activités notées pour Sara <b>Chihab</b> : Surf, Balade à cheval, Jet ski.');
    expect(options().some(box=>box.checked)).toBe(false);
    expect(document.activeElement.dataset.fieldPersonKey).toBe('change');
    expect(text(host.querySelector('.field-person-head'))).toContain('5 activités notées');
    // A second tap right away is not a second set of activities.
    tick('surf');submit(form());expect(outbox().filter(entry=>entry.type==='activite')).toHaveLength(3);
    host.querySelector('[data-field-person-choose="0"]').click();
    expect(document.activeElement).toBe(host.querySelector('[data-field-person-search]'));
    window.history.replaceState(null,'','/');
  });
  test('activities: an entry is cancelled for all its clients or for one, with a reason; a client sheet notes theirs one by one; closed trips cannot (#834, #1060)',async()=>{
    server=async url=>url.endsWith('/packet')?json(200,activityPacket()):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=activites');
    const data=await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-title]').textContent).toBe('Imsouane');
    const lots=()=>[...host.querySelectorAll('[data-field-lots] .field-payment')];
    expect(lots().map(row=>row.querySelector('strong').textContent)).toEqual(['Quad single · 200 MAD','Surf · 150 MAD']);
    expect(lots()[1].textContent).toContain('Nâdia Alaoui, Sara <b>Chihab</b>');
    lots()[1].querySelector('[data-field-cancel]').click();
    const form=()=>host.querySelector('[data-field-cancel-form="lot-1"]');
    expect(document.activeElement).toBe(form().elements.raison);
    expect([...form().querySelectorAll('[data-field-reason]')].map(node=>node.textContent)).toEqual(['Doublon','Erreur de prix','Mauvais client','Activité non faite']);
    expect(form().querySelector('[type="submit"]').textContent).toBe('Annuler pour 2 clients');
    submit(form());expect(outbox()).toEqual([]);
    form().querySelector('[data-field-reason="Erreur de prix"]').click();
    online=false;submit(form());await settle();
    expect(outbox().map(row=>[row.type,row.payload.target_uuid,row.payload.raison])).toEqual([['annulation','a1','Erreur de prix'],['annulation','a2','Erreur de prix']]);
    expect(lots()[1].classList.contains('is-void')).toBe(true);
    expect(lots()[1].textContent).toContain('Annulée : Erreur de prix');expect(lots()[1].textContent).not.toContain('en attente');expect(lots()[1].querySelector('[data-field-cancel]')).toBeNull();
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Surf annulée pour 2 clients.');
    expect(document.activeElement.id).toBe('field-activity-lots');
    controller.destroy();

    window.history.replaceState(null,'','/?edition_id=318&voyageur=9911');
    await mount({edition_id:'318'},data);
    const items=()=>[...host.querySelectorAll('[data-field-client-activities] .field-payment')];
    expect(items().map(row=>row.querySelector('strong').textContent)).toEqual(['Quad single · 200 MAD','Annulée : Surf · 150 MAD']);
    expect(host.querySelector('.field-activity-total').textContent).toBe('Total des activités : 200 MAD');
    items()[0].querySelector('[data-field-cancel]').click();
    const one=host.querySelector('[data-field-cancel-form="a3"]');
    expect(one.querySelector('[type="submit"]').textContent).toBe('Annuler l’activité');
    one.elements.raison.value='Pas faite';submit(one);await settle();
    expect(outbox().at(-1)).toMatchObject({type:'annulation',payload:{target_uuid:'a3',raison:'Pas faite'}});
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Quad single annulée.');
    expect(document.activeElement.id).toBe('field-activity-history');expect(host.querySelector('.field-activity-total')).toBeNull();
    // « Noter une activité » from the sheet notes this client's activities one by one; back returns to the sheet.
    host.querySelector('[data-field-activities-open]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=activites');
    expect(host.querySelector('[data-field-activity-mode="person"]').getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[data-field-activity-by="activity"]').hidden).toBe(true);
    expect(host.querySelector('.field-person-head strong').textContent).toBe('Sara <b>Chihab</b>');
    expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe('Retour au voyageur');
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('voyageur=9911');
    controller.destroy();localStorage.clear();

    server=async()=>json(200,activityPacket({edition:{...packet().edition,statut:'cloture'}}));
    window.history.replaceState(null,'','/?edition_id=318&vue=activites');
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-activity]').hidden).toBe(true);expect(host.querySelector('[data-field-activity-locked]').hidden).toBe(false);
    host.querySelector('[data-field-activity-mode="person"]').click();
    expect([host.querySelector('[data-field-person-locked]').hidden,host.querySelector('[data-field-person]').hidden]).toEqual([false,true]);
    expect(lots()).toHaveLength(2);expect(host.querySelector('[data-field-cancel]')).toBeNull();
    window.history.replaceState(null,'','/');
  });
  test('expenses: the floating button opens them; the amount spent against the budget; step by step, what is still to pay or another expense, with its receipt, without network (#835, #1056)',async()=>{
    const base=expensePacket({},[expenseRow('c-old','restauration','Déjeuner',450,{recu:{url:'https://staging.example/wp-content/uploads/recu-318-a.jpg',miniature:'https://staging.example/wp-content/uploads/recu-318-a-300x225.jpg'}}),expenseRow('c-surf','activites','Surf',40)]);
    // The hotel was paid by the office: nothing left to pay there. The guide is due; Sara surfed at 100 MAD bought.
    base.prestataires=[...base.prestataires,
      {engage_id:'318:edition_hebergement_list:0',prestataire_id:902,role:'hebergement',nom:'Riad Imsouane',contact:'',telephone:'',prix_negocie:3000,unite_prix:'forfait',check_appel:false,lien_maps:null,deja_paye:3000,reste_a_payer:0},
      {engage_id:'318:edition_guide_list:0',prestataire_id:901,role:'guide',nom:'Imsouane Surf',contact:'',telephone:'',prix_negocie:120,unite_prix:'par personne',check_appel:false,lien_maps:null,deja_paye:0,reste_a_payer:240}];
    base.participants[0].activites=[{id:'a1',activite:'Surf',prix:150,prix_achat:100,engage_id:null,lot:null,recorded_at:'2026-08-08T10:00:00+01:00',annule:false,raison_annulation:null}];
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=programme');
    const data=await mount({edition_id:'318'});
    const fab=host.querySelector('[data-field-fab]');
    expect([fab.hidden,fab.getAttribute('aria-label')]).toEqual([false,'Dépenses']);
    fab.click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=depenses');
    expect(host.querySelector('[data-field-title]').textContent).toBe('Dépenses');expect(document.activeElement).toBe(host.querySelector('[data-field-title]'));
    expect(host.querySelector('[data-field-subtitle]').textContent).toMatch(/^Imsouane · /);
    expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe('Retour au voyage');
    // On the expenses, the floating button and the tab marks step aside.
    expect(fab.hidden).toBe(true);expect(host.querySelector('[data-field-tab][aria-current]')).toBeNull();
    const summary=host.querySelector('[data-field-expense-summary]');
    expect(text(summary)).toContain('490 MAD');expect(text(summary)).toContain('Reste 14 510 MAD sur 15 000 MAD');
    expect(summary.querySelector('.field-budget').dataset.tone).toBe('ok');expect(summary.querySelector('.field-budget-bar span').style.width).toBe('3%');
    expect([...host.querySelectorAll('.field-expense-categories li')].map(text)).toEqual(['Restauration450 MAD','Activités40 MAD']);
    // Step 1: what is still to pay (the bus, the guide, the surf at its buy price less what was noted), then another expense.
    const step=()=>text(host.querySelector('.field-steps [aria-current="step"]'));
    const lines=()=>[...host.querySelectorAll('[data-field-pay-line]')].map(node=>[node.dataset.fieldPayLine,text(node.querySelector('strong')),text(node.querySelector('.field-bilan-amount'))]);
    expect(step()).toBe('1Choisir');
    expect(lines()).toEqual([['line:318:edition_transport_list:0','Atlas Bus','900 MAD'],['line:318:edition_guide_list:0','Imsouane Surf','240 MAD'],['activite:surf','Surf','60 MAD']]);
    expect([...host.querySelectorAll('[data-field-expense-category]')].map(text)).toEqual(['Hébergement','Restauration','Transport','Pourboires','Activités','Charges extra']);
    expect(host.querySelector('[data-field-expense] [name="engage_id"],[name="categorie"]')).toBeNull();
    // Step 2 for a line: its name and what is left; the amount is filled in.
    host.querySelector('[data-field-pay-line="line:318:edition_transport_list:0"]').click();
    expect(step()).toBe('2Payer');expect(document.activeElement).toBe(host.querySelector('#field-expense-title'));
    expect(text(host.querySelector('.field-step-head'))).toBe('Atlas BusTransport · reste 900 MAD');
    let form=host.querySelector('[data-field-expense]');
    expect([form.elements.libelle,form.elements.montant.value]).toEqual([undefined,'900']);
    // The photo is shown before saving; « Retirer la photo » takes it back.
    const pick=host.querySelector('[data-field-receipt]'),preview=host.querySelector('[data-field-receipt-preview]');
    choose(pick,photo());
    expect(preview.hidden).toBe(false);expect(host.querySelector('[data-field-receipt-name]').textContent).toBe('IMG_1.jpg');expect(host.querySelector('[data-field-receipt-pick] span').textContent).toBe('Changer la photo');
    host.querySelector('[data-field-receipt-clear]').click();
    expect(preview.hidden).toBe(true);expect(host.querySelector('[data-field-receipt-pick] span').textContent).toBe('Photo du reçu (facultatif)');expect(document.activeElement).toBe(pick);
    choose(pick,photo('ticket.jpg'));form.elements.montant.value='500';form.elements.note.value='Acompte chauffeur';
    online=false;submit(form);await settle();
    expect(outbox().map(row=>[row.type,row.payload])).toEqual([['charge',{categorie:'transport',libelle:'Atlas Bus',montant:500,engage_id:'318:edition_transport_list:0',note:'Acompte chauffeur'}]]);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Atlas Bus : 500 MAD noté, avec le reçu.');
    expect(data.receipts(318)).toMatchObject([{charge:outbox()[0].uuid,name:'ticket.jpg',state:'waiting'}]);
    // Back to step 1: the bus has 400 MAD left; the total moved at once.
    expect(step()).toBe('1Choisir');expect(document.activeElement).toBe(host.querySelector('#field-expense-due'));
    expect(lines()[0]).toEqual(['line:318:edition_transport_list:0','Atlas Bus','400 MAD']);
    expect(text(summary)).toContain('990 MAD');expect(text(summary)).not.toContain('en attente');
    const rows=()=>[...host.querySelectorAll('[data-field-expense-rows] .field-payment')];
    expect(text(rows()[0].querySelector('strong'))).toBe('Atlas Bus · 500 MAD');
    expect(rows()[0].textContent).toContain('Transport · Atlas Bus');expect(rows()[0].textContent).toContain('Reçu en cours d’envoi');expect(rows()[0].textContent).not.toContain('En attente d’envoi');
    const link=rows()[1].querySelector('.field-receipt-link');
    expect(link.getAttribute('href')).toBe('https://staging.example/wp-content/uploads/recu-318-a.jpg');expect(link.getAttribute('target')).toBe('_blank');
    expect(link.querySelector('img').getAttribute('src')).toContain('300x225');
    // A receipt still on the page keeps the accompagnateur from leaving by mistake.
    const leave=new Event('beforeunload',{cancelable:true});window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);expect(controller.dirty()).toBe(true);
    // An activity's cost goes under « Activités » with its name; once paid, its line goes.
    jest.advanceTimersByTime(1300);
    host.querySelector('[data-field-pay-line="activite:surf"]').click();
    form=host.querySelector('[data-field-expense]');expect(form.elements.montant.value).toBe('60');
    submit(form);await settle();
    expect(outbox().at(-1).payload).toEqual({categorie:'activites',libelle:'Surf',montant:60});
    expect(lines().map(line=>line[0])).toEqual(['line:318:edition_transport_list:0','line:318:edition_guide_list:0']);
    // Another expense: its category, then what was paid; « Retour » goes back to the choice.
    host.querySelector('[data-field-expense-category="pourboires"]').click();
    expect(text(host.querySelector('.field-step-head'))).toBe('PourboiresCatégorie : Pourboires');
    host.querySelector('[data-field-expense-back]').click();
    expect(step()).toBe('1Choisir');expect(document.activeElement).toBe(host.querySelector('#field-expense-due'));
    jest.advanceTimersByTime(1300);
    host.querySelector('[data-field-expense-category="autre"]').click();
    form=host.querySelector('[data-field-expense]');const error=form.querySelector('.field-cash-error');
    expect(host.querySelector('#field-expense-title').textContent).toBe('Charges extra');expect(form.elements.montant.value).toBe('');
    submit(form);expect(error.textContent).toBe('Indiquez ce qui a été payé, par exemple Déjeuner du groupe.');expect(document.activeElement).toBe(form.elements.libelle);
    form.elements.libelle.value='Taxi  aéroport ';
    form.elements.libelle.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(form.elements.montant);
    form.elements.montant.value='douze';submit(form);
    expect(error.textContent).toContain('Saisissez un montant en MAD');expect(form.elements.montant.getAttribute('aria-invalid')).toBe('true');
    form.elements.montant.value='120,50';submit(form);await settle();
    expect(outbox().at(-1).payload).toEqual({categorie:'autre',libelle:'Taxi aéroport',montant:120.5});
    expect(rows().find(row=>row.textContent.includes('Taxi aéroport')).textContent).toContain('Charges extra');
    // « Annuler » on the toast cancels the expense just noted.
    host.querySelector('[data-field-toast-undo]').click();
    expect(outbox().at(-1)).toMatchObject({type:'annulation',payload:{target_uuid:outbox().at(-2).uuid,raison:'Annulé à la saisie'}});
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Dépense annulée.');
    // Back returns to the tab the expenses were opened from.
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=programme');expect(fab.hidden).toBe(false);
    window.history.replaceState(null,'','/');
  });
  test('expenses: a receipt added later, a cancellation with its reason, a budget overspent and a closed trip (#835)',async()=>{
    const rows=[expenseRow('c-old','restauration','Déjeuner',450),expenseRow('c-2','hebergement','Hôtel',15000,{recorded_at:'2026-08-08T09:00:00+01:00'})];
    server=async url=>url.endsWith('/packet')?json(200,expensePacket({},rows)):url.endsWith('/charge-photo')?json(413,{code:'recu_trop_lourd',message:'Le reçu dépasse 10 Mo.'}):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=depenses');
    const data=await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-title]').textContent).toBe('Dépenses');
    const summary=host.querySelector('[data-field-expense-summary]');
    expect(summary.querySelector('.field-budget').dataset.tone).toBe('over');expect(text(summary)).toContain('Budget dépassé de 450 MAD sur 15 000 MAD');
    expect([...summary.querySelectorAll('.field-expense-categories li')].map(text)).toEqual(['Hébergement15 000 MAD','Restauration450 MAD']);
    const items=()=>[...host.querySelectorAll('[data-field-expense-rows] .field-payment')];
    expect(items().map(row=>text(row.querySelector('strong')))).toEqual(['Hôtel · 15 000 MAD','Déjeuner · 450 MAD']);
    const add=items()[1].querySelector('[data-field-receipt-add]');
    expect(add.getAttribute('aria-label')).toBe('Ajouter le reçu : Déjeuner');
    add.click();choose(host.querySelector('[data-field-receipt-later]'),photo());await settle();await data.flush();await settle();
    // The server refused the photo: the reason shows, another photo can be chosen.
    expect(items()[1].textContent).toContain('Reçu non envoyé : Le reçu dépasse 10 Mo.');
    expect(items()[1].querySelector('[data-field-receipt-add]').textContent.trim()).toBe('Autre photo');
    items()[1].querySelector('[data-field-cancel]').click();
    const form=()=>host.querySelector('[data-field-cancel-form="c-old"]');
    expect(document.activeElement).toBe(form().elements.raison);
    expect([...form().querySelectorAll('[data-field-reason]')].map(node=>node.textContent)).toEqual(['Doublon','Erreur de montant','Mauvaise catégorie','Dépense non faite']);
    expect(form().querySelector('[type="submit"]').textContent).toBe('Annuler la dépense');
    submit(form());expect(outbox()).toEqual([]);
    form().querySelector('[data-field-reason="Doublon"]').click();
    online=false;submit(form());await settle();
    expect(outbox().map(row=>[row.type,row.payload])).toEqual([['annulation',{target_uuid:'c-old',raison:'Doublon'}]]);
    expect(data.receipts(318)).toEqual([]);
    expect(items()[1].classList.contains('is-void')).toBe(true);expect(items()[1].textContent).toContain('Annulée : Doublon');expect(items()[1].textContent).not.toContain('en attente');
    expect(items()[1].querySelector('[data-field-cancel],[data-field-receipt-add]')).toBeNull();
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Dépense de 450 MAD annulée.');
    expect(document.activeElement.id).toBe('field-expense-list');
    controller.destroy();localStorage.clear();

    server=async()=>json(200,expensePacket({edition:{...packet().edition,statut:'cloture',budget_charges:0}},rows));
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-expense],[data-field-pay-line],[data-field-expense-category]')).toBeNull();expect(host.querySelector('[data-field-expense-locked]').hidden).toBe(false);
    expect(text(host.querySelector('[data-field-expense-summary]'))).toContain('Pas de budget fixé par le bureau.');
    expect(host.querySelector('[data-field-cancel],[data-field-receipt-add]')).toBeNull();expect(items()[1].textContent).toContain('Sans reçu');
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=programme');expect(host.querySelector('[data-field-fab]').hidden).toBe(false);
    window.history.replaceState(null,'','/');
  });
  test('préparation before the trip: opens first, providers with what is left to pay the driver ticked without network; no client calls (#836, #511)',async()=>{
    jest.setSystemTime(new Date('2026-08-01T10:00:00'));
    server=async url=>url.endsWith('/packet')?json(200,prepPacket()):json(500,{});
    const data=await mount({edition_id:'318'});
    // Opened by its link before the trip: field mode takes the preparation once the trip is known.
    expect(host.querySelector('[data-field-tab="preparation"]').getAttribute('aria-current')).toBe('page');
    expect(host.querySelector('[data-field-subtitle]').textContent).toMatch(/ · À venir$/);
    expect(host.querySelector('[data-field-appel-count]').textContent).toBe('1 / 2');
    // The client calls are gone from the preparation (2026-12-08).
    expect(host.querySelector('[data-field-call],[data-field-call-list],[data-field-call-filter],[data-field-call-count]')).toBeNull();
    // One row per provider: the two buses share one call.
    const firms=[...host.querySelectorAll('[data-field-appel]')];
    expect(firms.map(node=>[node.dataset.fieldAppel,node.getAttribute('aria-pressed')])).toEqual([['transport:900','false'],['guide:901','true']]);
    const atlas=firms[0].closest('li');
    expect(atlas.textContent).toMatch(/Ligne 1 : 4\s600 MAD forfait.*Reste à payer au chauffeur : 3\s100 MAD.*Ligne 2 : 4\s600 MAD forfait.*Déjà réglé/);
    expect(atlas.querySelector('a[href="tel:0671012153"]')).not.toBeNull();expect(atlas.querySelector('a[href="https://maps.example.test/atlas"]')).not.toBeNull();

    online=false;host.querySelector('[data-field-appel="transport:900"]').click();await settle();
    expect(data.pending(318).at(-1)).toEqual(expect.objectContaining({type:'check_appel',payload:{prestataire_id:900,role:'transport',value:true}}));
    const tick=host.querySelector('[data-field-appel="transport:900"]');
    expect(tick.getAttribute('aria-pressed')).toBe('true');expect(document.activeElement).toBe(tick);expect(tick.closest('li').textContent).not.toContain('En attente d’envoi');
    expect(host.querySelector('[data-field-appel-count]').textContent).toBe('2 / 2');
    // A trip saved before #1057 has no kit yet: it says how to get it.
    expect(host.querySelector('[data-field-kit-list]').textContent).toBe('Actualisez ce voyage avec du réseau pour voir le matériel.');

    // The programme lists each transport line with what is left to pay the driver, as the server computed it.
    host.querySelector('[data-field-tab="trip"]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=programme');
    const lines=[...host.querySelectorAll('[data-field-block="prestataires"] li')].map(node=>node.textContent);
    expect(lines[0]).toMatch(/Reste à payer au chauffeur : 3\s100 MAD · déjà payé 1\s500 MAD/);
    expect(lines[1]).toContain('Déjà réglé');expect(lines[2]).not.toMatch(/Reste à payer|Déjà réglé/);
  });
  test('préparation: the kit to take ticks without network; the welcome message fills in the trip and copies (#1057)',async()=>{
    jest.setSystemTime(new Date('2026-08-01T10:00:00'));
    const base=prepPacket({programme:dated()});
    base.edition.destination_court='Imsouane';
    base.preparation={materiel:[{id:'m-aaaaaaaaaaaa',texte:'Trousse de secours',source:'commun',fait:false,fait_at:null},{id:'m-bbbbbbbbbbbb',texte:'Combinaisons <b>',source:'destination',fait:true,fait_at:'2026-07-31T10:00:00+01:00'}],
      message_bienvenue:'Bienvenue pour {destination} du {date_depart} au {date_retour} ! Je suis {accompagnateur}. RDV : {premier_rdv}. {inconnu}'};
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=preparation');
    await mount({edition_id:'318'});
    const kit=()=>[...host.querySelectorAll('[data-field-kit]')];
    expect(kit().map(node=>[node.textContent.trim(),node.getAttribute('aria-pressed')])).toEqual([['Trousse de secours','false'],['Combinaisons <b>','true']]);
    expect(host.querySelector('[data-field-kit-count]').textContent).toBe('1 / 2');
    online=false;kit()[0].click();await settle();
    expect(outbox()).toEqual([expect.objectContaining({type:'check_materiel',payload:{materiel_id:'m-aaaaaaaaaaaa',value:true},state:'pending'})]);
    expect(document.activeElement).toBe(host.querySelector('[data-field-kit="m-aaaaaaaaaaaa"]'));
    expect(kit()[0].getAttribute('aria-pressed')).toBe('true');expect(kit()[0].textContent).not.toContain('En attente d’envoi');
    expect(host.querySelector('[data-field-kit-count]').textContent).toBe('2 / 2');
    // The destination's message with this trip's details; an unknown variable stays as typed.
    const welcome=host.querySelector('.field-welcome-text');
    expect(welcome.textContent).toBe('Bienvenue pour Imsouane du vendredi 7 août au dimanche 9 août ! Je suis Youssef. RDV : vendredi 7 août · 17:30 · Départ Rabat. {inconnu}');
    const open=host.querySelector('[data-field-welcome] a');
    expect(open.getAttribute('href')).toBe('https://wa.me/?text='+encodeURIComponent(welcome.textContent));expect(open.getAttribute('target')).toBe('_blank');
    const clipboard=navigator.clipboard,writeText=jest.fn(async()=>{});navigator.clipboard={writeText};
    host.querySelector('[data-field-welcome-copy]').click();await settle();
    expect(writeText).toHaveBeenCalledWith(welcome.textContent);
    expect(host.querySelector('[data-field-toast]').textContent).toContain('Message copié.');
    navigator.clipboard=clipboard;
    controller.destroy();localStorage.clear();online=true;
    base.preparation={materiel:[],message_bienvenue:''};
    await mount({edition_id:'318'});
    expect(host.querySelector('.field-welcome-text')).toBeNull();
    expect(host.querySelector('[data-field-welcome]').textContent).toBe('Pas de message de bienvenue pour cette destination.');
    expect(host.querySelector('[data-field-kit-list]').textContent).toBe('Aucun matériel listé pour ce voyage.');
    window.history.replaceState(null,'','/');
  });
  test('préparation: a refused provider tick says why; a closed trip shows the calls read-only (#836)',async()=>{
    server=async(url,init)=>url.endsWith('/events')?json(200,{accepted:[],duplicates:[],rejected:JSON.parse(init.body).events.map(entry=>({uuid:entry.uuid,reason:'prestataire_hors_voyage'}))}):json(200,prepPacket());
    window.history.replaceState(null,'','/?edition_id=318&vue=preparation');
    const data=await mount({edition_id:'318'});
    host.querySelector('[data-field-appel="guide:901"]').click();await data.flush();await settle();
    expect(host.querySelector('[data-field-outbox]').textContent).toContain('Saisie refusée (prestataire retiré du voyage)');
    expect(host.querySelector('[data-field-appel="guide:901"]').getAttribute('aria-pressed')).toBe('true');
    controller.destroy();

    server=async()=>json(200,prepPacket({edition:{...packet().edition,statut:'cloture'}}));await mount({edition_id:'318'},sync());
    expect(host.querySelector('[data-field-prep-locked]').hidden).toBe(false);
    expect([...host.querySelectorAll('[data-field-appel]')].every(node=>node.disabled)).toBe(true);
    window.history.replaceState(null,'','/');
  });
  test('activity providers, the organiser and the important contacts (2026-12-08): called, paid and one tap away',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    const base=activityPacket();
    base.edition={...base.edition,organisateur:{id:12,nom:'Nadia Orga',telephone:'+212 611 22 33 44'},
      activites_catalogue:[{nom:'Quad',prix:350,prix_achat:200,prestataire_id:950,engage_id:'318:activite:950'},{nom:'Kayak',prix:150,prix_achat:90,prestataire_id:null,engage_id:null}]};
    base.prestataires_activites=[{engage_id:'318:activite:950',prestataire_id:950,role:'activite',nom:'Atlas Quad',contact:'Hassan',telephone:'0600000000',lien_maps:null,activites:['Quad'],check_appel:false}];
    base.contacts_importants=[{nom:'Gendarmerie d’Imsouane',telephone:'+212 5 28 00 00 00',note:'Poste du port',portee:'destination'},{nom:'Police',telephone:'19',note:'',portee:'commun'}];
    base.charges=[];
    server=async url=>url.endsWith('/packet')?json(200,base):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=programme');
    const data=await mount({edition_id:'318'});
    // The organiser's button sits above the bill button, with the trip's organiser and their phone.
    const organiser=host.querySelector('[data-field-organiser]');
    expect([organiser.hidden,organiser.getAttribute('href'),organiser.getAttribute('aria-label')]).toEqual([false,'tel:+212611223344','Appeler l’organisateur : Nadia Orga']);
    expect(host.querySelector('.field-app').classList.contains('has-organiser')).toBe(true);
    // Programme: the activity provider with its activities among the providers, then the important contacts.
    const quad=[...host.querySelectorAll('[data-field-block="prestataires"] li')].find(node=>node.textContent.includes('Atlas Quad'));
    expect(text(quad)).toContain('Activités · Hassan');expect(text(quad)).toContain('Quad');expect(quad.querySelector('a[href="tel:0600000000"]')).not.toBeNull();
    const contacts=host.querySelector('[data-field-block="contacts"]');
    expect(text(contacts.querySelector('h3'))).toBe('Contacts importants 2');
    expect([...contacts.querySelectorAll('li')].map(text)).toEqual(['Gendarmerie d’Imsouane+212 5 28 00 00 00 · Poste du port','Police19']);
    expect([...contacts.querySelectorAll('a')].map(node=>[node.getAttribute('href'),node.getAttribute('aria-label')])).toEqual([['tel:+212528000000','Appeler Gendarmerie d’Imsouane'],['tel:19','Appeler Police']]);

    // Activités: the provider shows with the activity and goes with each entry.
    host.querySelector('[data-field-tab="activities"]').click();await settle();
    host.querySelector('[data-field-picker="activity"]').click();
    const option=[...host.querySelectorAll('[data-field-option="activity"]')].find(node=>node.value==='quad');
    expect(text(option.closest('label'))).toBe('Quad350 MAD par voyageur · Atlas Quad');
    option.checked=true;option.dispatchEvent(new Event('change',{bubbles:true}));
    [...host.querySelectorAll('[data-field-pick]')].find(box=>box.value==='9911').click();
    online=false;submit(host.querySelector('[data-field-activity]'));await settle();
    expect(outbox().at(-1).payload).toEqual({lead_id:9911,activite:'Quad',prix:350,prix_achat:200,engage_id:'318:activite:950',lot:expect.any(String)});

    // Dépenses: the quad's buy price is to pay to its provider; the expense carries the provider.
    host.querySelector('[data-field-fab]').click();await settle();
    expect(organiser.hidden).toBe(true);
    const line=host.querySelector('[data-field-pay-line="activite:quad"]');
    expect([text(line.querySelector('strong')),text(line.querySelector('.field-row-main span')),text(line.querySelector('.field-bilan-amount'))]).toEqual(['Quad','Activité · 1 voyageur · Atlas Quad','200 MAD']);
    line.click();submit(host.querySelector('[data-field-expense]'));await settle();
    expect(data.pending(318).at(-1)).toEqual(expect.objectContaining({type:'charge',payload:{categorie:'activites',libelle:'Quad',montant:200,engage_id:'318:activite:950'}}));

    // Préparation: the activity provider is called like the others.
    host.querySelector('[data-field-back]').click();await settle();
    host.querySelector('[data-field-tab="preparation"]').click();await settle();
    const tick=host.querySelector('[data-field-appel="activite:950"]');
    expect(text(tick.closest('li'))).toContain('Atlas QuadActivités · HassanQuad');
    tick.click();await settle();
    expect(data.pending(318).at(-1)).toEqual(expect.objectContaining({type:'check_appel',payload:{prestataire_id:950,role:'activite',value:true}}));
    expect(host.querySelector('[data-field-appel="activite:950"]').getAttribute('aria-pressed')).toBe('true');
  });
  test('without a phone for the organiser, no call button',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    server=async url=>url.endsWith('/packet')?json(200,packet({edition:{...packet().edition,organisateur:null}})):json(500,{});
    window.history.replaceState(null,'','/?edition_id=318&vue=programme');
    await mount({edition_id:'318'});
    expect(host.querySelector('[data-field-fab]').hidden).toBe(false);expect(host.querySelector('[data-field-organiser]').hidden).toBe(true);
    expect(host.querySelector('.field-app').classList.contains('has-organiser')).toBe(false);
    expect(host.querySelector('[data-field-block="contacts"]').textContent).toContain('Aucun contact renseigné.');
  });
  test('closure: « Clôturer » opens once every traveller is present or in abandon and everything is collected, then sends what each provider was paid (#837, #1063)',async()=>{
    jest.setSystemTime(new Date('2026-08-10T09:00:00'));
    const posted=[];let submitted=null,soumettre=()=>json(503,{ok:false,code:'edition_occupee',message:'Saisies en cours d’enregistrement.',warnings:[]});
    const current=()=>{
      const base=bilanPacket(),sara=base.participants[0];sara.encaissements=[];
      for(const row of posted){
        if(row.type==='check_depart')sara.check_depart=!!row.payload.value;
        if(row.type==='encaissement'){sara.total_paye+=row.payload.montant;sara.reliquat_du-=row.payload.montant;sara.encaissements.push({id:row.uuid,source:'terrain',...row.payload,recorded_at:row.recorded_at,annule:false,raison_annulation:null});}
        if(row.type==='charge')base.charges.push({id:row.uuid,...row.payload,recu:null,recorded_at:row.recorded_at,annule:false,raison_annulation:null});
      }
      if(submitted){base.edition={...base.edition,statut:'soumis'};base.bilan={...base.bilan,statut:'soumis',soumis_at:'2026-08-10T09:05:00+01:00',confirmations:submitted.prestataires.map(row=>({...row,nom:'Atlas Bus'})),commentaire:submitted.commentaire};}
      return base;
    };
    server=async(url,init)=>{
      if(url.endsWith('/packet'))return json(200,current());
      if(url.endsWith('/soumettre'))return soumettre(JSON.parse(init.body));
      const events=JSON.parse(init.body).events;posted.push(...events);return json(200,{accepted:events.map(row=>row.uuid),duplicates:[],rejected:[]});
    };
    const data=await mount({edition_id:'318'}),close=()=>host.querySelector('[data-field-close-open]');
    // After the trip, field mode opens on the payments.
    expect(host.querySelector('[data-field-tab="payments"]').getAttribute('aria-current')).toBe('page');
    expect([close().hidden,close().getAttribute('aria-disabled'),close().getAttribute('aria-label')]).toEqual([false,'true','Clôturer le voyage']);
    close().click();await settle();
    expect(notices).toEqual(['Clôture impossible : 1 voyageur ni présent ni en abandon · 1 voyageur doit encore de l’argent.']);
    expect(pushState.mock.calls.some(call=>call[2].includes('vue=cloture'))).toBe(false);

    // Sara arrives and pays what she owes: the button opens the closure.
    host.querySelector('[data-field-tab="checkin"]').click();await settle();
    host.querySelector('[data-field-check="9911"]').click();await data.flush();await settle();await settle();
    expect(close().getAttribute('aria-disabled')).toBe('true');
    host.querySelector('[data-field-tab="payments"]').click();await settle();
    host.querySelector('[data-field-client="9911"]').click();await settle();
    host.querySelector('[data-field-fill]').click();submit(host.querySelector('[data-field-cash]'));await data.flush();await settle();await settle();
    expect([close().getAttribute('aria-disabled'),close().classList.contains('is-ready')]).toEqual(['false',true]);
    close().click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=cloture');
    expect(host.querySelector('[data-field-title]').textContent).toBe('Clôture du voyage');
    expect([host.querySelector('[data-field-fab]').hidden,close().getAttribute('aria-current')]).toEqual([true,'page']);
    expect([...host.querySelectorAll('.field-closure-checks li')].map(node=>node.textContent.trim())).toEqual(['Chaque voyageur est présent ou en abandon.','Tout est encaissé.','Toutes les saisies sont envoyées.']);
    expect([...host.querySelectorAll('[data-field-bilan-totals] dd')].map(text)).toEqual(['500 MAD','450 MAD','+50 MAD','690 MAD']);

    // One line per provider: what was paid on site, with a comment when it is 0.
    const key='318:edition_transport_list:0',amount=()=>host.querySelector('[data-field-closure-amount="'+key+'"]'),comment=()=>host.querySelector('[data-field-closure-comment="'+key+'"]');
    expect(text(host.querySelector('.field-closure-line'))).toContain('Atlas Bus');expect(text(host.querySelector('.field-closure-line'))).toContain('Transport · 900 MAD forfait');
    expect(amount().value).toBe('');
    const ask=()=>host.querySelector('[data-field-bilan-submit]'),error=()=>host.querySelector('[data-field-bilan-error]');
    ask().click();
    expect(error().textContent).toBe('Indiquez ce qui a été payé à Atlas Bus sur place, 0 si rien.');
    expect(document.activeElement).toBe(amount());expect(amount().getAttribute('aria-invalid')).toBe('true');
    type(amount(),'0');ask().click();
    expect(error().textContent).toBe('Expliquez en commentaire pourquoi rien n’a été payé à Atlas Bus.');expect(document.activeElement).toBe(comment());
    // « Prévu » fills the agreed price; what is typed survives a repaint.
    host.querySelector('[data-field-closure-fill="'+key+'"]').click();
    expect(amount().value).toBe('900');expect(document.activeElement).toBe(amount());
    type(comment(),'Payé au chauffeur');
    const note=host.querySelector('[data-field-closure-note]');type(note,'Retard de 30 min au retour.');
    online=false;window.dispatchEvent(new Event('offline'));await settle();
    expect([amount().value,comment().value,note.value]).toEqual(['900','Payé au chauffeur','Retard de 30 min au retour.']);
    expect(ask().disabled).toBe(true);expect(host.querySelector('#field-bilan-why').textContent.trim()).toBe('Hors ligne : la clôture demande le réseau.');
    online=true;window.dispatchEvent(new Event('online'));await settle();
    ask().click();await settle();
    const confirm=()=>host.querySelector('[data-field-bilan-confirm]');
    expect(host.querySelector('#field-bilan-ask').textContent).toContain('Clôturer ce voyage ?');expect(document.activeElement).toBe(confirm());
    host.querySelector('[data-field-bilan-cancel]').click();await settle();
    expect(confirm()).toBeNull();expect(document.activeElement).toBe(ask());
    ask().click();await settle();
    // The server is busy: the message shows and the accompagnateur tries again.
    confirm().click();await settle();await settle();
    expect(error().textContent).toBe('Service indisponible. Réessayez dans un instant.');expect(document.activeElement).toBe(confirm());
    soumettre=body=>{submitted=body;return json(200,{ok:true,warnings:[]});};
    confirm().click();await settle();await settle();await settle();
    // What was paid beyond the expenses already noted became that provider's expense, once, counted for the treasurer (#1374).
    expect(posted.filter(row=>row.type==='charge').map(row=>row.payload)).toEqual([{categorie:'transport',libelle:'Atlas Bus',montant:900,engage_id:key,note:'Clôture : Payé au chauffeur',cloture:true}]);
    expect(submitted).toEqual({prestataires:[{engage_id:key,montant:900,commentaire:'Payé au chauffeur'}],commentaire:'Retard de 30 min au retour.'});
    expect(text(host.querySelector('[data-field-bilan-status]'))).toBe(' Voyage clôturé : le bureau va vérifier.');
    expect(error().hidden).toBe(true);
    expect(close().getAttribute('aria-label')).toBe('Clôture envoyée');
    expect(host.querySelector('[data-field-bilan-send] .field-presence-left').textContent.trim()).toMatch(/^Clôture envoyée au bureau le \d{2}\/\d{2} à \d{2}:\d{2}$/);
    expect(ask().textContent.trim()).toBe('Clôturer à nouveau');expect(document.activeElement.id).toBe('field-bilan-send');
    // Closing is the accompagnateur's own act, not an office change.
    expect(data.cached(318).changes).toEqual([]);
    // Back returns to the tab the closure was opened from.
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=paiements');
    window.history.replaceState(null,'','/');
  });
  test('paiements: a payment the server holds but whose answer was lost shows and counts once (#1635)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    const posted=[];
    server=async(url,init={})=>{
      if(!url.endsWith('/packet')){for(const row of JSON.parse(init.body).events)if(!posted.some(item=>item.uuid===row.uuid))posted.push(row);throw new TypeError('answer lost');}
      const base=cashPacket();for(const row of posted){base.participants[0].reliquat_du-=row.payload.montant;base.participants[0].encaissements.push({id:row.uuid,source:'terrain',...row.payload,recorded_at:row.recorded_at,annule:false,raison_annulation:null});}
      return json(200,base);
    };
    window.history.replaceState(null,'','/?edition_id=318&vue=paiements');
    const data=await mount({edition_id:'318',vue:'paiements'});
    data.record(318,'encaissement',{lead_id:9911,montant:300,type:'reliquat',mode:'espece'});await data.flush();await data.packet(318);await settle();
    expect(outbox().map(row=>row.state)).toEqual(['pending']);
    host.querySelector('[data-field-client="9911"]').click();await settle();
    expect(host.querySelectorAll('[data-field-cash-history] li').length).toBe(3);
    expect(text(host.querySelector('[data-field-cash-history]')).match(/300 MAD/g).length).toBe(1);
    expect(text(host.querySelector('[data-field-fills]'))).toContain('Reste dû : 390 MAD');
    window.history.replaceState(null,'','/');
  });
  /** « Ma caisse » (#1374): Youssef (17) holds 4 000 MAD; Sara passed him 1 000 MAD; Nadia is the office. */
  const caisse=(overrides={})=>({utilisateur:{id:17,nom:'Youssef Amrani'},solde:4000,en_attente:{entrant:1000,sortant:0},voyages:[{edition_id:318,nom:'Imsouane',solde:250}],
    a_confirmer:[{id:'t-sara',type:'transfert',montant:1000,de:{id:22,nom:'Sara <b>Test</b>'},voyage:0,voyage_nom:'',note:'Pour le dîner',recorded_at:'2026-08-07T18:00:00+01:00'}],
    historique:{mouvements:[{id:'a1',source:'avance',type:'avance',montant:5000,statut:'confirme',caisse:'personnelle',voyage:0,voyage_nom:'',avec:{id:1,nom:'Nadia Admin'},libelle:'',note:'',recorded_at:'2026-08-01T09:00:00+01:00',confirme_at:'2026-08-01T09:05:00+01:00',raison_annulation:''},
      {id:'r0',source:'remise',type:'remise',montant:-1000,statut:'confirme',caisse:'personnelle',voyage:0,voyage_nom:'',avec:{id:1,nom:'Nadia Admin'},libelle:'',note:'',recorded_at:'2026-08-02T09:00:00+01:00',confirme_at:'2026-08-02T09:05:00+01:00',raison_annulation:''}],suivant:30},
    administrateurs:[{id:1,nom:'Nadia Admin'}],collegues:[{id:22,nom:'Sara <b>Test</b>'},{id:23,nom:'Omar Test'}],...overrides});
  test('Ma caisse: a hand-in the server holds but whose answer was lost shows once (#1635)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    const posted=[];
    server=async(url,init={})=>{
      if(url.includes('field/caisse/events')){for(const row of JSON.parse(init.body).events)if(!posted.some(item=>item.uuid===row.uuid))posted.push(row);throw new TypeError('answer lost');}
      if(!url.includes('field/caisse'))return json(200,[]);
      const base=caisse();base.historique.mouvements.unshift(...posted.map(row=>({id:row.uuid,source:'caisse',type:'remise',montant:-row.payload.montant,statut:'attente',caisse:'personnelle',voyage:0,voyage_nom:'',avec:{id:1,nom:'Nadia Admin'},libelle:'',note:'',recorded_at:row.recorded_at,confirme_at:'',raison_annulation:''})));
      return json(200,base);
    };
    const data=await mount();
    data.record(0,'remise',{administrateur_id:1,montant:400});await data.flush();
    host.querySelector('[data-field-cash-open]').click();await settle();await settle();
    expect(outbox().map(row=>row.state)).toEqual(['pending']);
    expect(text(host.querySelector('[data-field-cash-history]')).match(/400 MAD/g).length).toBe(1);
  });
  test('Ma caisse: the balance, a transfer to confirm, a hand-in to the office that waits for its confirmation, then more history (#1374)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    const posted=[],pages=[];
    server=async(url,init={})=>{
      if(url.includes('field/caisse/events')){const events=JSON.parse(init.body).events;posted.push(...events);return json(200,{accepted:events.map(row=>row.uuid),duplicates:[],rejected:[]});}
      if(url.includes('field/caisse')){pages.push(url);return json(200,url.includes('offset=30')?caisse({historique:{mouvements:[{id:'old',source:'depense',type:'depense',montant:-80,statut:'confirme',caisse:'voyage',voyage:200,voyage_nom:'Merzouga',avec:null,libelle:'Taxi',note:'',recorded_at:'2026-05-02T09:00:00+01:00',confirme_at:'',raison_annulation:''}],suivant:null}}):caisse());}
      return json(200,[{id:318,destination:'Imsouane',date_depart:'2026-08-07',date_retour:'2026-08-09',statut:'terrain',nb_participants:2}]);
    };
    const data=await mount();
    // The trip list opens « Ma caisse » with its balance and what waits for me.
    const entry=host.querySelector('[data-field-cash-open]');
    expect(text(entry)).toContain('Ma caisse');expect(text(entry)).toContain('Solde 4 000 MAD');expect(text(entry)).toContain('1 à confirmer');
    entry.click();await settle();await settle();
    expect(pushState.mock.calls.at(-1)[2]).toContain('vue=caisse');expect(pushState.mock.calls.at(-1)[2]).not.toContain('edition_id');
    expect(host.querySelector('[data-field-title]').textContent).toBe('Ma caisse');
    expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe('Retour à mes voyages');
    expect(text(host.querySelector('.field-cash-total'))).toBe('4 000 MAD');
    expect(text(host.querySelector('[data-field-cash-balance]'))).toContain('En attente de confirmation : +1 000 MAD');
    expect(text(host.querySelector('.field-cash-trips'))).toContain('Imsouane');
    expect(host.querySelector('b')).toBeNull();

    // Confirming asks first; then the step waits on this device and the line says so.
    host.querySelector('[data-field-cash-confirm="t-sara"]').click();
    expect(text(host.querySelector('#field-cash-ask-t-sara'))).toBe('Vous avez bien reçu 1 000 MAD ?');expect(document.activeElement).toBe(host.querySelector('[data-field-cash-yes="t-sara"]'));
    host.querySelector('[data-field-cash-no="t-sara"]').click();
    expect(host.querySelector('#field-cash-ask-t-sara')).toBeNull();expect(document.activeElement).toBe(host.querySelector('[data-field-cash-confirm="t-sara"]'));
    online=false;window.dispatchEvent(new Event('offline'));await settle();
    host.querySelector('[data-field-cash-confirm="t-sara"]').click();host.querySelector('[data-field-cash-yes="t-sara"]').click();await settle();
    expect(outbox().map(row=>[row.editionId,row.type,row.payload])).toEqual([[0,'transfert_confirme',{transfert_id:'t-sara'}]]);
    expect(text(host.querySelector('[data-field-cash-confirm]'))).toContain('Envoi en attente');

    // A hand-in to the office: an administrator and an amount, then a summary to confirm.
    host.querySelector('[data-field-cash-step="remise"]').click();
    const form=()=>host.querySelector('[data-field-give]'),error=()=>host.querySelector('#field-give-error');
    expect(document.activeElement).toBe(form().elements.personne);
    submit(form());
    expect(error().textContent).toBe('Choisissez l’administrateur qui reçoit l’argent.');expect(document.activeElement).toBe(form().elements.personne);
    form().elements.personne.value='1';form().elements.personne.dispatchEvent(new Event('change',{bubbles:true}));
    type(form().elements.montant,'3 000 MAD');submit(form());
    expect(error().textContent).toBe('Saisissez un montant en MAD, par exemple 1000 ou 1 000,50.');expect(form().elements.montant.getAttribute('aria-invalid')).toBe('true');
    // Typing survives a sync tick that repaints the form.
    form().elements.montant.focus();type(form().elements.montant,'3 000');
    window.dispatchEvent(new Event('offline'));await settle();
    expect([document.activeElement,form().elements.montant.value]).toEqual([form().elements.montant,'3 000']);
    type(form().elements.note,'Enveloppe');submit(form());
    expect(text(host.querySelector('#field-give-ask'))).toBe('Remettre 3 000 MAD à Nadia Admin ? Votre solde baisse quand Nadia Admin confirme la réception.');
    host.querySelector('[data-field-cash-edit]').click();
    expect([form().elements.personne.value,form().elements.montant.value,form().elements.note.value]).toEqual(['1','3 000','Enveloppe']);
    submit(form());host.querySelector('[data-field-cash-send]').click();await settle();
    expect(outbox().at(-1)).toMatchObject({editionId:0,type:'remise',payload:{administrateur_id:1,montant:3000,note:'Enveloppe'},state:'pending'});
    expect(document.activeElement).toBe(host.querySelector('[data-field-cash-step="remise"]'));
    const first=host.querySelector('.field-cash-history li');
    expect(text(first)).toContain('Remis à Nadia Admin');expect(text(first)).toContain('Envoi en attente');expect(text(first)).toContain('−3 000 MAD');

    // Back online, both steps go to the person's own route, then « Ma caisse » reloads.
    online=true;server.calls=0;window.dispatchEvent(new Event('online'));await data.flush();await settle();await settle();
    expect(calls.filter(call=>call.url.includes('field/caisse/events'))).toHaveLength(1);
    expect(posted.map(row=>row.type)).toEqual(['transfert_confirme','remise']);
    expect(outbox()).toEqual([]);

    // « Voir plus » adds the next page of history.
    host.querySelector('[data-field-cash-more]').click();await settle();await settle();
    expect(pages.at(-1)).toContain('offset=30');
    expect(text(host.querySelector('.field-cash-history'))).toContain('Dépense · Taxi');
    expect(host.querySelector('[data-field-cash-more]')).toBeNull();
    // Back returns to the trip list, and the browser's back reopens « Ma caisse ».
    host.querySelector('[data-field-back]').click();await settle();
    expect(pushState.mock.calls.at(-1)[2]).not.toContain('vue=');expect(host.querySelector('[data-field-cash-open]')).not.toBeNull();
    window.history.replaceState(null,'','/?vue=caisse');window.dispatchEvent(new PopStateEvent('popstate'));await settle();await settle();
    expect(host.querySelector('[data-field-title]').textContent).toBe('Ma caisse');
    window.history.replaceState(null,'','/');
  });
  test('a missing date shows nothing, never 1 January 1970: « Ma caisse » and a closure',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    const DATE=/\d\d\/\d\d à \d\d:\d\d/,undated=caisse();
    for(const row of [...undated.a_confirmer,...undated.historique.mouvements])row.recorded_at=null;
    server=async url=>json(200,url.includes('field/caisse')?undated:[]);
    await mount();host.querySelector('[data-field-cash-open]').click();await settle();await settle();
    const confirm=host.querySelector('.field-cash-item'),history=host.querySelector('[data-field-cash-history]');
    expect(text(confirm)).toContain('Pour le dîner');expect(text(confirm)).not.toMatch(DATE);
    expect(text(history)).toContain('Avance de Nadia Admin');expect(text(history)).not.toMatch(DATE);
    controller.destroy();
    server=async()=>json(200,bilanPacket({edition:{...packet().edition,statut:'valide'},bilan:{statut:'valide',soumis_at:'2026-08-08T08:00:00+01:00',decide_at:null}}));
    window.history.replaceState(null,'','/?edition_id=318&vue=cloture');
    await mount({edition_id:'318'});
    expect(text(host.querySelector('[data-field-bilan-send] .field-presence-left')).trim()).toBe('Validé par le bureau');
    window.history.replaceState(null,'','/');
  });
  test('Ma caisse: with the CRM’s shared dropdown, the person’s dropdown takes the focus and keeps it across a repaint (#1374)',async()=>{
    // Like controls.js: a select is hidden behind a dropdown button by a mutation observer.
    const enhance=root=>root.querySelectorAll?.('select:not(.choice-native-hidden)').forEach(select=>{select.classList.add('choice-native-hidden');select.style.display='none';const host=document.createElement('div');host.className='choice-control';host.innerHTML='<button type="button">'+select.options[select.selectedIndex]?.textContent+'</button>';select.after(host);});
    const observer=new MutationObserver(records=>records.forEach(record=>record.addedNodes.forEach(node=>node.nodeType===1&&enhance(node.parentElement||node))));
    server=async url=>url.includes('field/caisse')?json(200,caisse({a_confirmer:[]})):json(200,[]);
    window.history.replaceState(null,'','/?vue=caisse');
    observer.observe(document.body,{childList:true,subtree:true});
    try{
      await mount({vue:'caisse'});
      host.querySelector('[data-field-cash-step="transfert"]').click();await settle();
      const button=()=>host.querySelector('[data-field-give] .choice-control button');
      expect(document.activeElement).toBe(button());
      // Picking a colleague repaints the form at the next sync tick: the new dropdown keeps the focus.
      const select=host.querySelector('[data-field-give] select');select.value='23';select.dispatchEvent(new Event('change',{bubbles:true}));
      window.dispatchEvent(new Event('offline'));await settle();
      expect(button().textContent).toBe('Omar Test');expect(document.activeElement).toBe(button());
      // A refused form points at the dropdown too.
      submit(host.querySelector('[data-field-give]'));await settle();
      expect(host.querySelector('#field-give-error').textContent).toBe('Saisissez un montant en MAD, par exemple 1000 ou 1 000,50.');
    }finally{observer.disconnect();window.history.replaceState(null,'','/');}
  });
  test('Ma caisse: an office role without the module sees nothing and a refused step can be removed (#1374)',async()=>{
    server=async url=>url.includes('field/caisse')?json(403,{code:'rest_forbidden'}):json(200,[]);
    await mount();
    expect(host.querySelector('[data-field-cash-open]')).toBeNull();
    localStorage.setItem('triplan-field:v1:17:outbox',JSON.stringify([{uuid:'u9',editionId:0,type:'remise',payload:{administrateur_id:1,montant:100},recorded_at:'2026-08-07T18:00:00+01:00',state:'rejected',reason:'administrateur_invalide'}]));
    server=async url=>url.includes('field/caisse')?json(200,caisse({a_confirmer:[]})):json(200,[]);
    window.history.replaceState(null,'','/?vue=caisse');controller.destroy();await mount({vue:'caisse'});
    expect(text(host.querySelector('[data-field-cash-refused]'))).toContain('Remise de 100 MAD refusée (administrateur invalide)');
    expect(host.querySelector('[data-field-cash-part="confirm"]').hidden).toBe(true);
    host.querySelector('[data-field-dismiss="u9"]').click();
    expect(host.querySelector('[data-field-cash-refused]').textContent).toBe('');
    window.history.replaceState(null,'','/');
  });
  /** The trip's cash in its packet (#1374): Youssef (17) and Sara (22) lead it, Omar (23) is on repérage. */
  const treasuryPacket=(caisseOverrides={},overrides={})=>bilanPacket({...overrides,caisse:{tresorier:null,passation:null,soldes:[],blocages:['tresorier_manquant'],
    equipe:[{id:23,nom:'Omar Test',tresorerie:false},{id:22,nom:'Sara Test',tresorerie:true},{id:24,nom:'Leila <b>Test</b>',tresorerie:true},{id:17,nom:'Youssef Amrani',tresorerie:true}],...caisseOverrides}});
  test('treasury: an accompagnateur takes it, then hands it to a colleague who accepts; the closure waits for it (#1374, RH-24)',async()=>{
    jest.setSystemTime(new Date('2026-08-05T10:00:00'));
    let current=treasuryPacket();const posted=[];
    server=async(url,init={})=>{
      if(url.includes('field/caisse/events')){const events=JSON.parse(init.body).events;posted.push(...events);
        for(const row of events){if(row.type==='tresorerie_prise')current=treasuryPacket({tresorier:{id:17,nom:'Youssef Amrani'},blocages:[]});if(row.type==='tresorerie_passee')current=treasuryPacket({tresorier:{id:17,nom:'Youssef Amrani'},passation:{id:row.uuid,vers:{id:22,nom:'Sara Test'}},blocages:[]});}
        return json(200,{accepted:events.map(row=>row.uuid),duplicates:[],rejected:[]});}
      if(url.includes('field/caisse'))return json(200,caisse({a_confirmer:[]}));
      return json(200,current);
    };
    window.history.replaceState(null,'','/?edition_id=318&vue=preparation');
    const data=await mount({edition_id:'318'}),treasury=()=>host.querySelector('[data-field-treasury]');
    expect(text(treasury())).toContain('Personne ne tient la trésorerie : la clôture l’attend.');
    expect(host.querySelector('[data-field-close-open]').getAttribute('aria-disabled')).toBe('true');
    // Taken without network: it waits on this device and already counts here.
    online=false;window.dispatchEvent(new Event('offline'));await settle();
    host.querySelector('[data-field-treasury-take]').click();await settle();
    expect(outbox().at(-1)).toMatchObject({editionId:0,type:'tresorerie_prise',payload:{edition_id:318}});
    expect(text(treasury())).toContain('Vous tenez la trésorerie (envoi en attente).');
    expect(document.activeElement.id).toBe('field-prep-treasury');
    online=true;window.dispatchEvent(new Event('online'));await data.flush();await settle();await settle();
    expect(text(treasury())).toContain('Vous tenez la trésorerie.');
    // The handover offers only the trip's other accompagnateurs, not repérage.
    host.querySelector('[data-field-treasury-hand]').click();
    const select=host.querySelector('[data-field-handover-select]');
    expect([...select.options].map(option=>option.textContent)).toEqual(['Choisir…','Sara Test','Leila <b>Test</b>']);
    expect(document.activeElement).toBe(select);
    select.value='22';select.dispatchEvent(new Event('change',{bubbles:true}));submit(host.querySelector('[data-field-handover]'));await data.flush();await settle();await settle();
    expect(posted.map(row=>[row.type,row.payload])).toEqual([['tresorerie_prise',{edition_id:318}],['tresorerie_passee',{edition_id:318,destinataire_id:22}]]);
    expect(text(treasury())).toContain('Sara Test doit accepter la trésorerie.');
    expect(host.querySelector('[data-field-treasury-hand]')).toBeNull();
    expect(host.querySelector('b')).toBeNull();
    // A step the server refused stays in the card until removed.
    localStorage.setItem('triplan-field:v1:17:outbox',JSON.stringify([{uuid:'x1',editionId:0,type:'transfert',payload:{destinataire_id:22,montant:80,edition_id:318},recorded_at:'2026-08-05T11:00:00+01:00',state:'rejected',reason:'hors_voyage'}]));
    data.subscribe(()=>{});window.dispatchEvent(new Event('online'));await settle();
    host.querySelector('[data-field-tab="checkin"]').click();await settle();host.querySelector('[data-field-tab="preparation"]').click();await settle();
    expect(text(treasury())).toContain('Transfert de 80 MAD refusée (pas dans ce voyage)');
    host.querySelector('[data-field-dismiss="x1"]').click();await settle();
    expect(text(treasury())).not.toContain('refusée');
    window.history.replaceState(null,'','/');
  });
  test('treasury: a member hands trip cash to the treasurer, and « Clôturer » says who still holds some (#1374, RH-25)',async()=>{
    jest.setSystemTime(new Date('2026-08-10T09:00:00'));
    const base=treasuryPacket({tresorier:{id:22,nom:'Sara Test'},blocages:['solde_voyage:17','solde_voyage:24'],soldes:[{user_id:17,nom:'Youssef Amrani',solde:250,en_attente:0},{user_id:24,nom:'Leila <b>Test</b>',solde:-40,en_attente:0}]});
    base.participants[0].check_depart=true;base.participants[0].reliquat_du=0;base.bilan={...base.bilan,reste_a_encaisser:0,clients_a_encaisser:0,clients:[],alertes:[]};
    server=async url=>url.includes('field/caisse/events')?json(200,{accepted:[],duplicates:[],rejected:[]}):url.includes('field/caisse')?json(200,caisse({a_confirmer:[]})):json(200,base);
    window.history.replaceState(null,'','/?edition_id=318&vue=preparation');
    await mount({edition_id:'318'});
    const close=()=>host.querySelector('[data-field-close-open]');
    expect(close().getAttribute('aria-disabled')).toBe('true');
    close().click();await settle();
    expect(notices).toEqual(['Clôture impossible : 2 membres de l’équipe ont encore de l’argent du voyage.']);
    const treasury=()=>host.querySelector('[data-field-treasury]');
    expect(text(treasury())).toContain('Trésorier : Sara Test');expect(text(treasury())).toContain('Vous avez 250 MAD du voyage.');
    online=false;window.dispatchEvent(new Event('offline'));await settle();
    host.querySelector('[data-field-treasury-give]').click();
    expect(text(host.querySelector('#field-treasury-send'))).toBe('Remettre 250 MAD à Sara Test ? Cela compte quand Sara Test confirme.');
    host.querySelector('[data-field-treasury-yes]').click();await settle();
    expect(outbox().at(-1)).toMatchObject({editionId:0,type:'transfert',payload:{destinataire_id:22,montant:250,edition_id:318}});
    expect(text(treasury())).toContain('En attente de confirmation');expect(host.querySelector('[data-field-treasury-give]')).toBeNull();
    // The closure's checklist names who still holds trip cash.
    host.querySelector('[data-field-tab="payments"]').click();await settle();
    window.history.replaceState(null,'','/?edition_id=318&vue=cloture');controller.destroy();await mount({edition_id:'318'});
    const checks=[...host.querySelectorAll('.field-closure-checks li')].map(node=>node.textContent.trim());
    expect(checks).toContain('Trésorerie tenue par Sara Test.');
    expect(checks).toContain('Youssef Amrani (250 MAD), Leila <b>Test</b> (−40 MAD) : argent du voyage à régler avec le trésorier.Trésorerie');
    expect(checks).toContain('1 saisie attend l’envoi.');
    expect(host.querySelector('b')).toBeNull();
    window.history.replaceState(null,'','/');
  });
  test('closure decided by the office: read-only, with what was paid to each provider and the comment (#837, #1063)',async()=>{
    jest.setSystemTime(new Date('2026-08-08T10:00:00'));
    server=async()=>json(200,bilanPacket({edition:{...packet().edition,statut:'valide'},bilan:{statut:'valide',entrees:300,depenses:450,difference:-150,reste_a_encaisser:0,clients_a_encaisser:0,clients:[],alertes:[],soumis_at:'2026-08-08T08:00:00+01:00',decide_at:'2026-08-08T09:30:00+01:00',
      confirmations:[{engage_id:'318:edition_transport_list:0',nom:'Atlas <b>Bus</b>',montant:900,commentaire:'Payé au chauffeur'}],commentaire:'RAS'}}));
    window.history.replaceState(null,'','/?edition_id=318&vue=cloture');
    await mount({edition_id:'318'});
    const close=host.querySelector('[data-field-close-open]');
    expect([close.getAttribute('aria-label'),close.getAttribute('aria-disabled')]).toEqual(['Validé par le bureau','false']);
    expect(host.querySelector('[data-field-bilan-totals] dd.is-due').textContent.replace(/\s/g,' ')).toBe('−150 MAD');
    expect(host.querySelector('[data-field-bilan-submit],[data-field-bilan-confirm]')).toBeNull();
    expect(host.querySelector('.field-bilan-alerts')).toBeNull();
    expect(host.querySelector('#field-bilan-why').textContent.trim()).toBe('Le bureau a validé ce voyage.');
    expect(host.querySelector('[data-field-bilan-part="checks"]').hidden).toBe(true);
    const providers=host.querySelector('[data-field-bilan-providers]');
    expect(providers.querySelector('input')).toBeNull();expect(text(providers)).toContain('Atlas <b>Bus</b>');expect(text(providers)).toContain('Payé au chauffeur');expect(text(providers)).toContain('900 MAD');
    expect(host.querySelector('[data-field-closure-note-wrap]').hidden).toBe(true);expect(host.querySelector('[data-field-bilan-note-read]').textContent).toBe('RAS');
    window.history.replaceState(null,'','/');
  });
  test('a trip this device knows nothing about shows no tab until it loads: a private trip never flashes a group trip’s (#1635)',async()=>{
    jest.setSystemTime(new Date('2026-08-07T10:00:00'));
    let arrive;const slow=new Promise(resolve=>{arrive=resolve;});
    server=async url=>url.endsWith('/packet')?slow.then(()=>json(200,privatePacket())):json(500,{});
    const parts=()=>['[data-field-tabs]','[data-field-fab]','[data-field-close-open]'].map(selector=>host.querySelector(selector).hidden);
    const data=sync();document.body.innerHTML='<main id="host"></main>';host=document.querySelector('main');mounted.push(data);
    controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:config({edition_id:'880'}),history:{pushState:jest.fn(),replaceState:jest.fn()}});await settle();
    // Loading: the header and its back arrow, nothing a private trip may not have.
    expect([fieldMode(),host.querySelector('[data-field-back]').hidden,...parts()]).toEqual([true,false,true,true,true]);
    arrive();await controller.ready;await settle();
    expect(parts()).toEqual([false,true,true]);
    expect([...host.querySelectorAll('[data-field-tab]')].filter(node=>!node.hidden).map(node=>node.dataset.fieldTab)).toEqual(['preparation','trip']);
  });
  test.each([[false,'Retour au CRM',' (nouvel onglet)'],[true,'Retour à mes voyages',' (autre application)']])('the staff app’s own words (#1635): app %s',async(app,back,outside)=>{
    server=async url=>url.endsWith('/packet')?json(200,packet({preparation:{materiel:[],message_bienvenue:'Bonjour'}})):url.includes('/field/editions')?json(200,[{...packet().edition}]):json(500,{});
    const data=sync(),settings=config();if(app)settings.fieldApp.app=true;
    document.body.innerHTML='<main id="host"></main>';host=document.querySelector('main');mounted.push(data);
    controller=window.TriplanNextFieldApp.mount(host,{sync:data,config:settings,history:{pushState:jest.fn(),replaceState:jest.fn()}});await controller.ready;await settle();
    host.querySelector('[data-field-open="318"]').click();await settle();
    const seen=new Set(),leaving=()=>[...host.querySelectorAll('a[target="_blank"]')].forEach(link=>seen.add((link.getAttribute('aria-label')||link.textContent).match(/ \([^)]*\)$/)?.[0]));
    for(const tab of ['preparation','checkin','trip','payments']){host.querySelector('[data-field-tab="'+tab+'"]').click();await settle();leaving();expect(host.querySelector('[data-field-back]').getAttribute('aria-label')).toBe(back);}
    expect([...seen]).toEqual([outside]);
  });
  test('a private trip linked to a destination: its people, Préparation and Programme only, its team and a kit that ticks (#1500)',async()=>{
    jest.setSystemTime(new Date('2026-08-07T10:00:00'));
    server=async url=>url.endsWith('/packet')?json(200,privatePacket()):url.includes('/field/editions')?json(200,[privateRow]):json(500,{});
    await mount();
    const card=host.querySelector('[data-field-open="880"]');
    expect(text(card)).toContain('6 personnes');expect(text(card)).toContain('YouVIP');expect(text(card)).not.toContain('voyageur');
    card.click();await settle();
    expect(host.querySelector('[data-field-title]').textContent).toBe('Famille <b>Benali</b>');
    // Two tabs, the highlight under Programme; no expenses, closure, scanner or organiser button.
    const shown=[...host.querySelectorAll('[data-field-tab]')].filter(node=>!node.hidden).map(node=>node.dataset.fieldTab);
    const bar=host.querySelector('[data-field-tabs]');
    expect(shown).toEqual(['preparation','trip']);
    expect([bar.style.getPropertyValue('--field-tab-count'),bar.style.getPropertyValue('--field-tab')]).toEqual(['2','1']);
    expect(['[data-field-fab]','[data-field-close-open]','[data-field-scan-open]','[data-field-organiser]'].map(selector=>host.querySelector(selector).hidden)).toEqual([true,true,true,true]);
    expect(host.querySelector('.field-reference').textContent.trim()).toBe('Programme de Toubkal & Imlil');
    expect([...host.querySelectorAll('[data-field-block]')].map(node=>node.dataset.fieldBlock)).toEqual(['maintenant','programme','equipe','contacts']);
    const team=host.querySelector('[data-field-block="equipe"]');
    expect(team.querySelector('.field-people').textContent.trim()).toBe('6 personnes');
    expect([...team.querySelectorAll('li')].map(node=>[...node.querySelectorAll('strong,.field-row-main > span')].map(part=>part.textContent))).toEqual([['Youssef Amrani','Accompagnateur · vous'],['Soufian Idrissi','Repérage'],['Nadia Alaoui','Organisateur']]);
    expect([...team.querySelectorAll('a')].map(node=>node.getAttribute('href'))).toEqual(['tel:0600000018','tel:0611111111']);
    // Préparation: the kit only, ticked without network; no treasury, provider calls or welcome message, and « Ma caisse » is not read.
    const before=calls.length;host.querySelector('[data-field-tab="preparation"]').click();await settle();
    expect(host.querySelector('[data-field-treasury]')).toBeNull();expect(host.querySelector('[data-field-appel-list]')).toBeNull();expect(host.querySelector('[data-field-welcome]')).toBeNull();
    expect(calls.slice(before).some(call=>call.url.includes('/caisse'))).toBe(false);
    online=false;host.querySelector('[data-field-kit="m-aaaaaaaaaaaa"]').click();await settle();
    expect(outbox()).toEqual([expect.objectContaining({editionId:880,type:'check_materiel',payload:{materiel_id:'m-aaaaaaaaaaaa',value:true},state:'pending'})]);
    expect(host.querySelector('[data-field-kit-count]').textContent).toBe('1 / 1');
    // An old link to a screen the trip does not carry opens its programme.
    online=true;controller.destroy();
    window.history.replaceState(null,'','/?edition_id=880&vue=paiements');
    await mount({edition_id:'880',vue:'paiements'});
    expect(host.querySelector('[data-field-block="programme"]')).not.toBeNull();
    expect(host.querySelector('[data-field-tab="trip"]').getAttribute('aria-current')).toBe('page');
    expect(new URL(replaceState.mock.calls.at(-1)[2]).searchParams.get('vue')).toBe('programme');
    window.history.replaceState(null,'','/');
  });
});
