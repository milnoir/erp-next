/* Link or unlink a lead from its record (#1697). */
const fs=require('fs');
const path=require('path');
const read=name=>fs.readFileSync(path.join(__dirname,'../../assets/crm-next',name),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const people=(...names)=>names.map(name=>({Nadia:{id:1,name:'Nadia'},Karim:{id:2,name:'Karim'},Salma:{id:3,name:'Salma'},Omar:{id:4,name:'Omar'},Lina:{id:5,name:'Lina <b>'},Yanis:{id:6,name:'Yanis'}})[name]);
const record=(extra={})=>({id:1,pipeline:'group',trashed:false,readOnly:false,familySize:3,familyRootId:1,familyNames:people('Nadia','Karim','Salma'),...extra});
const preview=(extra={})=>({operation:'link',choices:['link'],booking:people('Nadia','Karim','Salma','Omar'),left:[],candidates:[],new_main:0,warnings:[],money:null,changed_lead_ids:[1,4],version:'v1',...extra});
const funds=(extra={})=>({total:1500,leads:[{id:1,name:'Nadia',amount:1000},{id:2,name:'Karim',amount:500},{id:3,name:'Salma',amount:0}],blocked:'',online:false,...extra});
const claims={1:{token:'t',revision:4}};
let host,request,guardedAction,notify,controller;
const find=selector=>document.querySelector('dialog '+selector);
const button=name=>host.querySelector('[data-lead-link="'+name+'"]');
const pick=async(name,value)=>{const input=find('[data-link-'+name+'="'+value+'"]');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));await settle();};
const choose=async(field,value)=>{const select=find('[data-link-field="'+field+'"]');select.value=String(value);select.dispatchEvent(new Event('change',{bubbles:true}));await settle();};
const type=(selector,value)=>{const input=find(selector);input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
const submit=async()=>{find('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await settle();};
const mount=(extra={})=>{controller=window.TriplanNextLeadLinks.mount(host,record(extra),{request,guardedAction,notify});return controller;};
async function search(term='oma',leads=[{id:4,name:'Omar',trip:'Toubkal',payment_label:'En attente'}]){
  request.mockResolvedValueOnce({leads});type('[data-link-search]',term);await jest.advanceTimersByTimeAsync(250);await settle();
}

beforeEach(()=>{
  jest.useFakeTimers();document.body.innerHTML='<div data-host></div>';host=document.querySelector('[data-host]');
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;};
  request=jest.fn();notify=jest.fn();guardedAction=jest.fn(callback=>callback(claims));
  delete window.TriplanNextLeadLinks;window.eval(read('lead-links.js'));
});
afterEach(()=>{controller?.destroy();jest.useRealTimers();});

test('only a group or activity lead can be linked, and only a linked one unlinked',()=>{
  mount({familySize:1});expect(button('link').textContent).toContain('Lier un lead');expect(button('unlink')).toBeNull();
  controller.sync(record());expect(button('unlink').textContent).toContain('Délier');
  controller.sync(record({readOnly:true}));expect(button('link').disabled).toBe(true);
  for(const extra of [{pipeline:'product'},{pipeline:'vip'},{trashed:true}]){controller.sync(record(extra));expect(host.hidden).toBe(true);}
});

test('a lead is found on the same departure, previewed, then linked under the leases of every changed lead',async()=>{
  mount();button('link').click();
  expect(find('.refund-scope').textContent).toBe('Même départ uniquement.');expect(find('[data-link-confirm]').disabled).toBe(true);
  type('[data-link-search]','om');await jest.advanceTimersByTimeAsync(300);expect(request).not.toHaveBeenCalled();
  await search();
  expect(request.mock.calls[0].slice(0,2)).toEqual(['search_lead_links',{lead_id:1,search:'oma'}]);
  request.mockResolvedValueOnce(preview({changed_lead_ids:[1,4,9]}));await pick('target',4);
  expect(request.mock.calls[1].slice(0,2)).toEqual(['preview_lead_link',{operation:'',lead_id:1,target_lead_id:4,new_main_lead_id:''}]);
  expect(find('[data-link-preview]').textContent).toContain('Réservation : Nadia (référent), Karim, Salma, Omar.');
  expect(find('[data-link-confirm]').textContent.trim()).toBe('Lier');
  request.mockResolvedValueOnce({message:'Lead lié.'});await submit();
  expect(guardedAction).toHaveBeenCalledWith(expect.any(Function),{ids:[4,9]});
  expect(request.mock.calls[2]).toEqual(['change_lead_link',{operation:'link',lead_id:1,target_lead_id:4,new_main_lead_id:'',version:'v1',amounts:'',_crm_presence:JSON.stringify(claims)},undefined,'POST',{write:true}]);
  expect(notify).toHaveBeenCalledWith('Lead lié.');expect(document.querySelector('dialog')).toBeNull();expect(document.activeElement).toBe(button('link'));
});

test('a lead already linked elsewhere is announced and needs « Délier et lier »',async()=>{
  mount();button('link').click();await search('lin',[{id:5,name:'Lina <b>'}]);
  request.mockResolvedValueOnce(preview({left:people('Lina','Yanis'),warnings:['Lina a déjà payé.'],money:funds({total:300,leads:[{id:5,name:'Lina',amount:300},{id:6,name:'Yanis',amount:0}]})}));
  await pick('target',5);
  const notes=[...document.querySelectorAll('dialog .lead-link-note[data-tone="warning"]')].map(node=>node.textContent);
  expect(notes).toEqual(['Lina <b> est déjà lié à Yanis. Seul ce lead change de réservation.','Lina a déjà payé.']);
  expect(find('b')).toBeNull();expect(find('[data-link-confirm]').textContent.trim()).toBe('Délier et lier');
  expect(find('[data-link-money="keep"]').checked).toBe(true);
});

test('a lead alone joins the other booking by default and can bring the other lead instead',async()=>{
  mount({familySize:1,familyNames:people('Nadia')});button('link').click();await search();
  request.mockResolvedValueOnce(preview({operation:'join',choices:['join','link']}));await pick('target',4);
  expect(find('[data-link-operation="join"]').checked).toBe(true);expect(find('[data-link-confirm]').textContent.trim()).toBe('Lier');
  request.mockResolvedValueOnce(preview({choices:['join','link'],left:people('Omar','Yanis')}));await pick('operation','link');
  expect(request.mock.calls[2][1].operation).toBe('link');expect(find('[data-link-confirm]').textContent.trim()).toBe('Délier et lier');
});

test('unlinking one of three asks who leaves, and the main lead’s replacement',async()=>{
  mount();button('unlink').click();
  expect([...document.querySelectorAll('dialog [data-link-target]')].map(input=>input.dataset.linkTarget)).toEqual(['1','2','3']);
  request.mockResolvedValueOnce(preview({operation:'unlink',choices:[],booking:people('Karim','Salma'),left:people('Nadia','Karim','Salma'),candidates:people('Karim','Salma'),new_main:2}));
  await pick('target',1);
  expect(find('[data-link-field="newMain"]').value).toBe('2');expect(find('[data-link-preview]').textContent).toContain('Restent ensemble : Karim (référent), Salma.');
  request.mockResolvedValueOnce(preview({operation:'unlink',choices:[],booking:people('Salma','Karim'),left:people('Nadia','Karim','Salma'),candidates:people('Karim','Salma'),new_main:3,version:'v2'}));
  await choose('newMain',3);
  expect(request.mock.calls[1][1]).toEqual({operation:'unlink',lead_id:1,target_lead_id:1,new_main_lead_id:3});
  request.mockResolvedValueOnce({message:'Lead délié.'});await submit();
  expect(request.mock.calls[2][1]).toEqual(expect.objectContaining({operation:'unlink',new_main_lead_id:3,version:'v2',amounts:''}));
});

test('two linked leads separate without any question',async()=>{
  request.mockResolvedValueOnce(preview({operation:'unlink',choices:[],booking:people('Nadia'),left:people('Nadia','Karim')}));
  mount({familySize:2,familyNames:people('Nadia','Karim')});button('unlink').click();await settle();
  expect(request.mock.calls[0][1].target_lead_id).toBe(2);expect(find('[data-link-target]')).toBeNull();
  expect(find('[data-link-preview]').textContent).toContain('Karim et Nadia seront séparés.');
});

describe('money already received',()=>{
  const open=async money=>{
    mount();button('unlink').click();
    request.mockResolvedValueOnce(preview({operation:'unlink',choices:[],booking:people('Nadia','Salma'),left:people('Nadia','Karim','Salma'),changed_lead_ids:[1,2],money}));
    await pick('target',2);
  };
  const sent=()=>request.mock.calls.at(-1)[1].amounts;
  test('stays where it is unless the user moves it',async()=>{
    await open(funds());request.mockResolvedValueOnce({});await submit();
    expect(sent()).toBe('');expect(guardedAction.mock.calls[0][1]).toEqual({ids:[2]});
  });
  test('goes to one lead, and every lead whose money may move is leased',async()=>{
    await open(funds({online:true}));await pick('money','one');
    expect(find('[data-link-preview]').textContent).toContain('ne se rembourse plus en ligne');
    await choose('moneyLead',2);request.mockResolvedValueOnce({});await submit();
    expect(JSON.parse(sent())).toEqual({2:'1500.00'});expect(guardedAction.mock.calls[0][1]).toEqual({ids:[2,3]});
  });
  test('is divided only when the amounts make the exact total',async()=>{
    await open(funds());await pick('money','split');
    expect(find('[data-link-amount="1"]').value).toBe('1000,00');expect(find('[data-link-total]').textContent).toBe('Tout est réparti.');
    type('[data-link-amount="1"]','600,50');expect(find('[data-link-total]').textContent).toMatch(/Reste à répartir : 399,50/);
    await submit();expect(find('[data-link-error]').textContent).toContain('doit faire exactement');expect(guardedAction).not.toHaveBeenCalled();
    type('[data-link-amount="2"]','');await submit();expect(find('[data-link-error]').textContent).toContain('Saisissez chaque montant');
    type('[data-link-amount="2"]','599,50');type('[data-link-amount="3"]','300');request.mockResolvedValueOnce({});await submit();
    expect(JSON.parse(sent())).toEqual({1:'600.50',2:'599.50',3:'300.00'});
  });
  test('cannot move while an old payment is missing from the history',async()=>{
    await open(funds({blocked:'Un ancien paiement manque.'}));
    expect(find('[data-link-money]')).toBeNull();expect(find('[data-link-preview]').textContent).toContain('Un ancien paiement manque.');
    request.mockResolvedValueOnce({});await submit();expect(sent()).toBe('');
  });
});

test.each(['before','after'])('focus moves to « Lier un lead » once the last traveller is unlinked, record refreshed %s the dialog closes',async when=>{
  mount({familySize:2,familyNames:people('Nadia','Karim')});
  const refresh=()=>controller.sync(record({familySize:1,familyNames:people('Nadia')}));
  if(when==='before')guardedAction.mockImplementation(async callback=>{const result=await callback(claims);refresh();return result;});
  request.mockResolvedValueOnce(preview({operation:'unlink',booking:people('Nadia'),changed_lead_ids:[1,2]}));button('unlink').click();await settle();
  request.mockResolvedValueOnce({message:'Lead délié.'});await submit();
  if(when==='after')refresh();
  expect(button('unlink')).toBeNull();expect(document.activeElement).toBe(button('link'));
});

test('a refusal is shown in the dialog; a refused save keeps it open and nothing else is sent',async()=>{
  mount();button('link').click();await search();
  request.mockRejectedValueOnce(Object.assign(new Error('Un paiement en ligne est en cours.'),{status:422}));await pick('target',4);
  expect(find('[data-link-error]').textContent).toBe('Un paiement en ligne est en cours.');expect(find('[data-link-error]').hidden).toBe(false);expect(find('[data-link-confirm]').disabled).toBe(true);
  await submit();expect(guardedAction).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(preview());await pick('target',4);
  guardedAction.mockRejectedValueOnce(new Error('L’autre lead est ouvert ailleurs.'));await submit();
  expect(find('[data-link-error]').textContent).toBe('L’autre lead est ouvert ailleurs.');expect(find('[data-link-confirm]').disabled).toBe(false);expect(notify).not.toHaveBeenCalled();
});

test('the dialog cannot close while saving, and a late answer to an old choice is ignored',async()=>{
  mount();button('link').click();await search('oma',[{id:4,name:'Omar'},{id:5,name:'Lina'}]);
  let first;request.mockReturnValueOnce(new Promise(resolve=>{first=resolve;}));await pick('target',4);
  request.mockResolvedValueOnce(preview({version:'lina'}));await pick('target',5);first(preview({version:'omar'}));await settle();
  let finish;request.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));await submit();
  expect(request.mock.calls.at(-1)[1].version).toBe('lina');expect(controller.busy()).toBe(true);
  find('[data-link-action="close"]').click();document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}));expect(document.querySelector('dialog')).not.toBeNull();
  finish({message:'Lead lié.'});await settle();expect(document.querySelector('dialog')).toBeNull();expect(controller.busy()).toBe(false);
});
