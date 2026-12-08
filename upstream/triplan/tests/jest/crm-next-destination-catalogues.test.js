const fs=require('fs'),path=require('path');
const source=fs.readFileSync(path.resolve(__dirname,'../../assets/crm-next/destination-catalogues.js'),'utf8');
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
let api,confirm,guarded,dialog,done;
beforeEach(()=>{
  document.body.innerHTML='<button id="anchor">Gestion</button>';document.querySelector('button').focus();
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;};
  window.TriplanRichEditor={init:jest.fn(),getContent:node=>node.innerHTML,setContent:(node,value)=>node.innerHTML=value};window.PrototypeControls={release:jest.fn()};
  api={catalogue:jest.fn().mockResolvedValue({version:'v1',canManage:true,departures:[{value:'Rabat',label:'Rabat'}],faq:[]}),catalogueUsage:jest.fn().mockResolvedValue({count:2,items:[{id:8,title:'Atlas'},{id:9,title:'Côte'}]}),mutateCatalogue:jest.fn().mockResolvedValue({version:'v2',canManage:true,departures:[{value:'Rabat',label:'Rabat centre'}],faq:[]})};
  confirm=jest.fn().mockResolvedValue(true);guarded=jest.fn((_id,callback)=>callback({7:{token:'actual-claim',revision:3}}));window.eval(source);
});
afterEach(()=>{document.body.replaceChildren();delete window.TriplanDestinationCatalogues;});
async function open(extra={}){done=window.TriplanDestinationCatalogues.open({id:7,kind:'departures',api,confirm,guardedAction:guarded,...extra});await tick();dialog=document.querySelector('dialog');return dialog;}
function submit(){dialog.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));}
test('global rename displays affected destinations, confirms and preserves immutable key and exact claim',async()=>{
  await open();dialog.querySelector('[data-catalogue-list] .text-button').click();const label=dialog.querySelector('[name=label]');label.value='Rabat centre';label.dispatchEvent(new Event('input',{bubbles:true}));submit();await tick();
  expect(confirm).toHaveBeenCalledWith('Enregistrer ce choix global ?',expect.stringContaining('2 destinations utilisent ce choix. Atlas, Côte.'));
  expect(api.mutateCatalogue).toHaveBeenCalledWith(7,{kind:'departures',operation:'update',key:'Rabat',label:'Rabat centre',version:'v1'},{claims:{7:{token:'actual-claim',revision:3}}});
  expect(dialog.textContent).toContain('Rabat centre');dialog.querySelector('[data-catalogue-close]').click();await expect(done).resolves.toMatchObject({version:'v2'});expect(document.activeElement.id).toBe('anchor');
});
test('cancelled scope confirmation does not issue a write or discard typed label',async()=>{
  await open();confirm.mockResolvedValue(false);const label=dialog.querySelector('[name=label]');label.value='New departure';label.dispatchEvent(new Event('input',{bubbles:true}));submit();await tick();expect(api.mutateCatalogue).not.toHaveBeenCalled();expect(label.value).toBe('New departure');expect(label.disabled).toBe(false);
});
test('uncertain shared save freezes the draft until explicit reread and never replays',async()=>{
  await open();api.mutateCatalogue.mockRejectedValue(Object.assign(Error('Receipt uncertain'),{uncertain:true,saved:true}));const label=dialog.querySelector('[name=label]');label.value='New departure';label.dispatchEvent(new Event('input',{bubbles:true}));submit();await tick();
  expect(label.disabled).toBe(true);expect(label.value).toBe('New departure');expect(dialog.querySelector('[data-catalogue-error]').textContent).toBe('Receipt uncertain');submit();await tick();expect(api.mutateCatalogue).toHaveBeenCalledTimes(1);
  dialog.querySelector('[data-catalogue-reload]').click();await tick();expect(api.catalogue).toHaveBeenCalledTimes(2);expect(label.disabled).toBe(false);expect(label.value).toBe('');
});
test('FAQ promotion creates an explicit new shared item without replaying its local identifier',async()=>{
  await open({kind:'faq',item:{question:'Documents ?',answer:'<p>Passeport</p>',globalId:'',promote:true}});submit();await tick();
  expect(api.mutateCatalogue).toHaveBeenCalledWith(7,{kind:'faq',operation:'create',question:'Documents ?',answer:'<p>Passeport</p>',version:'v1'},expect.any(Object));
  expect(dialog.querySelector('[data-wys-field]').dataset.richImages).toBe('false');
});
test('non-admin may read choices but cannot mutate the global catalogue',async()=>{
  api.catalogue.mockResolvedValue({version:'v1',canManage:false,departures:[{value:'Rabat',label:'Rabat'}]});await open();expect(dialog.querySelector('[name=label]').disabled).toBe(true);expect(dialog.querySelector('[data-catalogue-list] button').disabled).toBe(true);submit();await tick();expect(api.mutateCatalogue).not.toHaveBeenCalled();
});
