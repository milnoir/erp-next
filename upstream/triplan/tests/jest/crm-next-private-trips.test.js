const fs=require('fs'),path=require('path');
const read=name=>fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next',name),'utf8');
const flush=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
const response=(data,status=200)=>({ok:status<400,status,headers:{get:()=>'{}'},json:async()=>({success:status<400,data})});
const youvipRow=(extra={})=>({id:301,start:'2026-12-20',end:'2026-12-24',short_title:'Merzouga',title:'Karim - Merzouga',kind:'youvip',place:'Merzouga',tripLead:55,tripLeadLabel:'Demande Alami',destination_id:0,post_status:'publish',status:'',lifecycle_status:'upcoming',sale_status:'unavailable',places:6,color:'#7c5cc4',transports:[],hebergements:[],guides:[],teamPlanning:{published:false,visible:true,canManage:true},...extra});
const businessRow=(extra={})=>youvipRow({id:302,short_title:'Marrakech',place:'Marrakech',kind:'business',tripLead:77,tripLeadLabel:'Demande Atlas Conseil',color:'#b45309',...extra});

describe('private trip edition data',()=>{
  let api;
  beforeEach(()=>{window.fetch=jest.fn();window.TriplanNextConfig={ajaxUrl:'/wp-admin/admin-ajax.php',nonce:'test',presenceNonce:'presence',canEditEditions:true};window.eval(read('edition-data.js'));api=window.TriplanNextEditions;});
  afterEach(()=>{delete window.TriplanNextEditions;delete window.PrototypeEditionData;});

  test('YouVIP and Business rows are private trips with their own label, table label and colour, never on sale',()=>{
    const trip=api.model(youvipRow());
    expect(trip).toMatchObject({kind:'youvip',privateTrip:true,kindLabel:'YouVIP',statusCategory:'youvip',statusLabel:'YouVIP',onSale:false,place:'Merzouga',tripLead:55,tripLeadLabel:'Demande Alami',trip:'Merzouga',tripLabel:'YouVIP - Merzouga'});
    expect(api.calendarPalette(trip).backgroundColor).toBe('#7c5cc4');
    expect(api.model(businessRow())).toMatchObject({kind:'business',privateTrip:true,statusCategory:'business',statusLabel:'Business',trip:'Marrakech',tripLabel:'Business - Marrakech',tripLead:77});
    expect(api.calendarPalette(api.model(businessRow())).backgroundColor).toBe('#b45309');
    expect(api.model(youvipRow({post_status:'trash'})).statusCategory).toBe('trash');
    expect(api.model(youvipRow({kind:'group_trip',short_title:'Atlas',status:'available',sale_status:'available'}))).toMatchObject({kind:'group_trip',privateTrip:false,statusCategory:'available',onSale:true,tripLabel:'Atlas'});
    expect(api.model(youvipRow({kind:'other'})).kind).toBe('group_trip');
    expect(Object.keys(api.tripKinds)).toEqual(['group_trip','youvip','business']);
    // The calendar end is exclusive for both kinds; the record shows the trip's last day (D-16, #1463).
    expect(api.model(youvipRow({end:'2026-12-25'}))).toMatchObject({end:'2026-12-25',lastDay:'2026-12-24'});
    expect(api.model(youvipRow({kind:'group_trip',start:'2027-01-07',end:'2027-01-10'}))).toMatchObject({start:'2027-01-07',end:'2027-01-10',lastDay:'2027-01-09'});
    expect(api.model(youvipRow({kind:'group_trip',start:'2027-01-07',end:'2027-01-08'})).lastDay).toBe('2027-01-07');
    expect(api.model(youvipRow({kind:'group_trip',start:'2027-01-07',end:''})).lastDay).toBe('2027-01-07');
  });

  test('details are saved as a scoped patch under the edition claim, and request defaults are read by lead',async()=>{
    window.fetch.mockResolvedValueOnce(response({context:{version:'v2'},editions:[businessRow({place:'Dakhla'})],revisions:{302:4}}));
    const claims={302:{token:'test-session-token-123456',revision:3}};
    const result=await api.savePrivate(302,{place:'Dakhla',date:'2026-12-20',end_date:'2026-12-27',places:'6'},{version:'v1',claims});
    const body=window.fetch.mock.calls[0][1].body;
    expect(body.get('operation')).toBe('private_save');expect(body.get('id')).toBe('302');
    expect(JSON.parse(body.get('input'))).toEqual({place:'Dakhla',date:'2026-12-20',end_date:'2026-12-27',places:'6',version:'v1'});
    expect(JSON.parse(body.get('_crm_presence'))).toEqual(claims);
    expect(result.editions[0]).toMatchObject({place:'Dakhla',kind:'business',privateTrip:true,revisions:{302:4}});
    window.fetch.mockResolvedValueOnce(response({kind:'business',trip:0,defaults:{kind:'business',place:'Atlas Conseil',lead:77}}));
    await api.privateDefaults(77);
    expect(Object.fromEntries(window.fetch.mock.calls[1][1].body)).toMatchObject({action:'triplan_next_edition',operation:'private_defaults',lead_id:'77'});
  });
});

describe('private trip edition record',()=>{
  beforeEach(()=>{window.TriplanNextFormat={date:day=>day,isoDate:day=>day};window.PrototypeRecords={...window.CrmNextRecords,empty:({title})=>'<p>'+title+'</p>'};window.eval(read('edition-data.js'));window.eval(read('editions.js'));});
  afterEach(()=>{delete window.TriplanNextEditions;delete window.PrototypeEditionData;});

  test.each([['group trip',{kind:'group_trip',start:'2027-01-07',end:'2027-01-10'},'2027-01-09'],['YouVIP trip',{start:'2027-01-07',end:'2027-01-12'},'2027-01-11']])('the %s header shows its last day, not the calendar end',(_label,extra,last)=>{
    document.body.innerHTML=window.PrototypeEditions.render(window.TriplanNextEditions.model(youvipRow(extra)));
    expect([...document.querySelectorAll('.edition-identity .edition-date-range time')].map(time=>time.getAttribute('datetime'))).toEqual(['2027-01-07',last]);
  });

  test.each([['YouVIP',youvipRow,'gem','Demande Alami',55],['Business',businessRow,'briefcase','Demande Atlas Conseil',77]])('shows the %s trip card instead of sale, pricing, booking form and travelers',(label,fixture,glyph,leadLabel,lead)=>{
    const html=window.PrototypeEditions.render({...window.TriplanNextEditions.model(fixture()),canEdit:true,canManage:true});
    document.body.innerHTML=html;
    const card=document.querySelector('[data-edition-block="private"]');
    expect(card.textContent).toContain('Voyage '+label);expect(card.textContent).toContain(leadLabel);
    expect(card.querySelector('[data-action="edition-private"]')).not.toBeNull();expect(card.querySelector('[data-lead="'+lead+'"]')).not.toBeNull();
    expect(document.querySelector('.edition-identity .avatar .fa-'+glyph)).not.toBeNull();
    expect(document.querySelector('.status-cell.'+fixture().kind).textContent).toBe(label);
    for(const selector of ['[data-edition-sale]','[data-edition-featured]','[data-edition-block="pricing"]','[data-edition-block="form"]','[data-edition-block="travelers"]','[data-destination]'])expect(document.querySelector(selector)).toBeNull();
    for(const block of ['team','transport','hebergement','guide','notes'])expect(document.querySelector('[data-edition-block="'+block+'"]')).not.toBeNull();
  });

  test('group-trip editions keep their sale and booking sections',()=>{
    document.body.innerHTML=window.PrototypeEditions.render({id:12,trip:'Atlas',date:'2026-12-12',end:'2026-12-14',canEdit:true,canManage:true,statusCategory:'unavailable',statusLabel:'Hors vente',destinationId:71,teamPlanning:{}});
    for(const selector of ['[data-edition-sale]','[data-edition-block="pricing"]','[data-edition-block="form"]','[data-edition-block="travelers"]'])expect(document.querySelector(selector)).not.toBeNull();
    expect(document.querySelector('[data-edition-block="private"]')).toBeNull();
  });
});

describe('private trip creation wizard',()=>{
  let segmentListeners;
  beforeAll(()=>{const add=jest.spyOn(document,'addEventListener');window.eval(read('vendor/segments.js'));segmentListeners=add.mock.calls.slice();add.mockRestore();});
  afterAll(()=>{for(const args of segmentListeners)document.removeEventListener(...args);delete window.TriplanSegments;});
  beforeEach(()=>{
    document.body.innerHTML='<button id="opener">Créer</button>';
    window.TriplanNextConfig={ajaxUrl:'/ajax',nonce:'nonce'};
    HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
    window.PrototypeControls={enhance:jest.fn(),release:jest.fn()};window.PrototypeMotion={animate:jest.fn()};
    window.fetch=jest.fn(async(_url,{body})=>response(body.get('operation')==='config'?{}:body.get('operation')==='lookup'?{items:[],more:false}:{id:301,type:'edition',message:'Fiche enregistrée.'}));
    window.eval(read('transport.js'));window.eval(read('create-wizards.js'));window.eval(read('record-types.js'));
  });
  afterEach(()=>{window.CrmCreate.destroy();});
  const input=name=>document.querySelector('.next-create-body [name="'+name+'"]');
  const set=(name,value)=>{const field=input(name);field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));};
  const payload=()=>JSON.parse(window.fetch.mock.calls.find(([,{body}])=>body.get('operation')==='create')[1].body.get('payload'));

  test.each([['youvip','Merzouga',55],['business','Atlas Conseil',77]])('a %s trip created from its request keeps its type and link, with the request values prefilled',async(kind,place,lead)=>{
    const created=jest.fn();
    const opened=window.CrmCreate.open('edition',{defaults:{kind,place,date:'2026-12-20',end_date:'2026-12-24',places:6,lead},onCreated:created});await flush();
    expect(document.querySelector('[name="kind"]')).toBeNull();expect(document.querySelector('.next-create-body').textContent).toContain('demande n° '+lead);
    expect(input('place').value).toBe(place);expect(input('end_date').value).toBe('2026-12-24');expect(input('destination')).toBeNull();expect(input('price')).toBeNull();
    document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();await opened;
    expect(payload()).toEqual({kind,place,date:'2026-12-20',end_date:'2026-12-24',places:6,lead});
    expect(created).toHaveBeenCalledWith(expect.objectContaining({id:301}));
  });

  test('an organiser can choose Business for a standalone trip, and reversed dates are refused before sending',async()=>{
    void window.CrmCreate.open('edition');await flush();
    expect(input('price')).not.toBeNull();
    expect([...document.querySelectorAll('[name="kind"]')].map(node=>node.value)).toEqual(['group_trip','youvip','business']);
    const business=document.querySelector('[name="kind"][value="business"]');business.checked=true;business.dispatchEvent(new Event('change',{bubbles:true}));await flush();
    expect(input('price')).toBeNull();expect(input('place').placeholder).toContain('séminaire');
    set('place','Dakhla');set('date','2026-12-20');set('end_date','2026-12-18');set('places','4');
    document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
    expect(document.querySelector('.next-create-error').textContent).toContain('date de fin');
    expect(window.fetch.mock.calls.some(([,{body}])=>body.get('operation')==='create')).toBe(false);
    set('end_date','2026-12-23');document.querySelector('.next-create-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
    expect(payload()).toEqual({kind:'business',place:'Dakhla',date:'2026-12-20',end_date:'2026-12-23',places:'4'});
  });
});
